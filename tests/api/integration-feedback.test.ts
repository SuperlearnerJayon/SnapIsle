import assert from 'node:assert/strict';
import test from 'node:test';
import type { EntityModelResponse, ListMyMemoriesResponse, MapResponse, SaveToIslandResponse } from '../../src/contracts/types';
import { validEncounterDate } from '../../src/shared/encounter-date';
import { orange } from './support/photos';
import { DemoServer } from './support/server';

test('相遇日期按提交时区校验今天、下界、闰日与未来', () => {
  const now = Date.parse('2026-12-27T01:00:00Z');
  assert.ok(validEncounterDate('2026-12-27T12:00:00+08:00', now), '允许今天当地中午');
  assert.ok(validEncounterDate('2026-12-26T12:00:00-12:00', now));
  assert.ok(!validEncounterDate('2026-12-28T00:00:00+08:00', now));
  assert.ok(!validEncounterDate('2026-12-27T00:00:00-12:00', now));
  assert.ok(validEncounterDate('1900-01-01T00:00:00+14:00', now));
  assert.ok(!validEncounterDate('0001-12-27T12:00:00Z', now));
  assert.ok(!validEncounterDate('2026-12-27T00:00:00+15:00', now));
  assert.ok(validEncounterDate('2024-02-29T12:00:00+08:00', now));
});

test('联调反馈：无云服务时不误排队、日期边界与贴纸退款重放', { timeout: 45_000 }, async t => {
  const server = new DemoServer('http://127.0.0.1:1');
  server.disableCloudServices();
  t.after(() => server.stop());
  server.seed();
  server.useLegacyStickerSchema();
  await server.start();
  const a = server.browser(), b = server.browser();
  await a.session(); await b.session();
  assert.equal((await a.json<{ markers: unknown[] }>('/api/map?mode=PUBLIC')).markers.length, 5,
    '旧库升级后保留已有公共档案');
  const save = { entityId: null, intent: 'RECORD', originalImageDataUrl: orange, idempotencyKey: 'default' };

  await t.test('服务端拒绝错误日期，保留有效旧照且默认名不宣称已收藏', async () => {
    for (const takenAt of ['0001-12-27T12:00:00Z', '1899-12-31T12:00:00Z',
      '2099-01-01T12:00:00Z', '2023-02-29T12:00:00Z']) {
      await a.error('/api/me/collections', 400, 'VALIDATION_ERROR', 'POST', { ...save, takenAt, idempotencyKey: takenAt });
    }
    assert.deepEqual((await a.json<ListMyMemoriesResponse>('/api/me/memories')).items, []);
    const result = await a.json<SaveToIslandResponse>('/api/me/collections', 'POST', {
      ...save, takenAt: '2024-02-29T12:00:00+08:00',
    });
    assert.equal(result.memory.takenAt, '2024-02-29T04:00:00.000Z');
    assert.equal(result.personalEntity.privateName, '未命名相遇');
    assert.ok(!result.personalEntity.collected && !result.personalEntity.onIsland);
    await b.error(result.memory.media.originalUrl, 404, 'NOT_FOUND');
  });

  await t.test('识图未配置返回可执行提示，不暴露配置字段', async () => {
    assert.deepEqual(await a.json('/api/ai/identify'), { available: false });
    const response = await a.send('/api/ai/identify', 'POST', { cropImageDataUrl: orange, areaHint: '测试片区' });
    assert.equal(response.status, 503);
    const error = await response.json();
    assert.equal(error.code, 'IDENTIFY_UNAVAILABLE');
    assert.match(error.message, /本机比对|手动查找/);
    assert.doesNotMatch(error.message, /key|API_KEY|baseUrl/i);
    await a.error('/api/ai/identify', 400, 'VALIDATION_ERROR', 'POST', { cropImageDataUrl: orange });
  });

  await t.test('缺少建模配置时不创建永久等待任务', async () => {
    await a.json('/api/me/collections', 'POST', { ...save, intent: 'BRING_HOME', entityId: 'E19', idempotencyKey: 'model' });
    await b.error('/api/entities/E19/model', 403, 'FORBIDDEN', 'POST');
    await a.error('/api/entities/E19/model', 503, 'MODEL_UNAVAILABLE', 'POST');
    const model = await a.json<EntityModelResponse>('/api/entities/E19/model');
    assert.equal(model.status, 'IDLE');
    assert.equal(model.jobId, null);
  });

  await t.test('带地点的只记住相遇可在本人足迹回看，不依赖收藏', async () => {
    const result = await a.json<SaveToIslandResponse>('/api/me/collections', 'POST', {
      ...save, idempotencyKey: 'private-point',
      location: { lat: 30.5, lng: 114.3, source: 'MANUAL_ZONE', zoneLabel: '测试地点' },
    });
    const own = await a.json<MapResponse>('/api/map?mode=PERSONAL');
    assert.deepEqual(own.markers.map(marker => marker.photoMedia), [result.memory.media]);
    assert.equal(result.personalEntity.collected, false);
    assert.deepEqual((await b.json<MapResponse>('/api/map?mode=PERSONAL')).markers, []);
    assert.ok(!(await b.json<MapResponse>('/api/map?mode=PUBLIC')).markers
      .some(marker => marker.photoMedia.mediaId === result.memory.media.mediaId));
    const path = '/api/me/collections/' + result.personalEntity.personalEntityId;
    await a.json(path, 'PATCH', { onIsland: true });
    await a.json(path, 'PATCH', { collected: false });
    assert.deepEqual((await a.json<MapResponse>('/api/map?mode=PERSONAL')).markers, own.markers);
  });

  await t.test('未配置生图与额度错误可区分，原请求退款后不再冻结', async () => {
    const body = { entityId: 'E19', idempotencyKey: 'unconfigured' };
    let first: unknown;
    for (let i = 0; i < 2; i++) {
      const response = await a.send('/api/ai/sticker', 'POST', body);
      assert.equal(response.status, 503);
      const error = await response.json();
      assert.equal(error.code, 'STICKER_UNAVAILABLE');
      assert.equal(error.details.reason, 'NOT_CONFIGURED');
      assert.match(error.message, /尚未配置/);
      if (i === 0) first = error; else assert.deepEqual(error, first);
      const user = await a.session();
      assert.deepEqual([user.coinsAvailable, user.coinsFrozen], [100, 0]);
      if (i === 0) { await server.stop(); await server.start(); }
    }
  });

  await t.test('闪聚人数边界受服务端保护', async () => {
    const cmd = { op: 'create', entityId: 'E19', title: '隔离回归', place: '非真实活动', minutes: 30, key: 'invalid' };
    for (const goal of [0, 1, -1, 1.5, 31, null]) {
      await a.error('/api/flash-meets', 400, 'VALIDATION_ERROR', 'POST', { ...cmd, goal });
    }
    assert.deepEqual(await a.json('/api/flash-meets'), []);
  });
});
