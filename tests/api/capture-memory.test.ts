import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  ListMyCollectionsResponse, ListMyMemoriesResponse, MapResponse, MapShareResponse,
  SaveToIslandResponse, UpdateCollectionResponse, VoteEntityNameResponse,
} from '../../src/contracts/types';
import { orange, green } from './support/photos';
import { DemoServer } from './support/server';

const collections = '/api/me/collections';
const history = '/api/me/memories';

test('相遇、收藏和摆放分别管理', async t => {
  const server = new DemoServer('http://127.0.0.1:1');
  t.after(() => server.stop());
  server.seed();
  await server.start();
  const a = server.browser(), b = server.browser();
  await a.session();
  await b.session();
  const photo = { entityId: null, originalImageDataUrl: orange, idempotencyKey: 'first', intent: 'RECORD' };
  const memories = () => a.json<ListMyMemoriesResponse>(history);
  const saved = () => a.json<ListMyCollectionsResponse>(collections);

  await t.test('仅记录免定位，重试不重复，回看不泄露照片', async () => {
    const { personalEntity: p, memory } = await a.json<SaveToIslandResponse>(collections, 'POST', photo);
    const again = await a.json<SaveToIslandResponse>(collections, 'POST', photo);
    assert.equal(again.memory.memoryId, memory.memoryId);
    assert.equal(memory.location, null);
    const model = collections + '/' + p.personalEntityId + '/model';
    await a.error(model, 409, 'CONFLICT', 'POST');
    assert.equal((await a.json<{ status: string }>(model)).status, 'IDLE');
    assert.deepEqual((await saved()).items, []);
    assert.equal(p.collected, false);
    assert.equal(p.onIsland, false);
    assert.deepEqual((await memories()).items.map(i => i.memory.memoryId), [memory.memoryId]);
    assert.deepEqual((await b.json<ListMyMemoriesResponse>(history)).items, []);
    await a.image(memory.media.originalUrl);
    assert.equal((await b.send(memory.media.originalUrl, 'GET')).status, 404);
    const path = collections + '/' + p.personalEntityId;
    await b.error(path, 404, 'NOT_FOUND', 'PATCH', { onIsland: true });
    await a.error(path, 400, 'VALIDATION_ERROR', 'PATCH', { collected: false, onIsland: true });
    const patch = async (body: object) => (await a.json<UpdateCollectionResponse>(path, 'PATCH', body)).personalEntity;
    const collected = await patch({ collected: true });
    assert.ok(collected.collected && !collected.onIsland);
    await a.error(path, 409, 'CONFLICT', 'PATCH', { onIsland: true });
    const stored = await patch({ onIsland: false });
    assert.ok(stored.collected && !stored.onIsland);
    const gone = await patch({ collected: false });
    assert.ok(!gone.collected && !gone.onIsland);
    assert.deepEqual((await saved()).items, []);
    assert.equal((await memories()).items[0].memory.memoryId, memory.memoryId);
  });

  await t.test('再遇保留私名和收起状态，取消收藏使旧码失去该交集', async () => {
    const first = { intent: 'BRING_HOME', entityId: 'E17', location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, originalImageDataUrl: orange, idempotencyKey: 'cat', privateName: '屋檐' };
    const { personalEntity: p, memory } = await a.json<SaveToIslandResponse>(collections, 'POST', first);
    await b.json(collections, 'POST', first);
    const path = collections + '/' + p.personalEntityId;
    await a.json(path, 'PATCH', { onIsland: false });
    const next = await a.json<SaveToIslandResponse>(collections, 'POST', {
      ...photo, entityId: 'E17', location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, privateName: '新称呼', originalImageDataUrl: green, idempotencyKey: 'again',
    });
    assert.equal(next.personalEntity.personalEntityId, p.personalEntityId);
    assert.equal(next.personalEntity.privateName, '屋檐');
    assert.equal(next.personalEntity.onIsland, false);
    assert.equal(next.personalEntity.collected, true);
    const { shareCode } = await a.json<MapShareResponse>('/api/map/shares', 'POST', { entityIds: ['E17'] });
    const overlap = () => b.send('/api/map?mode=OVERLAP&entityId=E17', 'GET', undefined, { 'X-Map-Share': shareCode });
    assert.equal(((await (await overlap()).json()) as MapResponse).markers.length, 1);
    await a.json(path, 'PATCH', { collected: false });
    const after = await overlap();
    if (after.status !== 404) {
      assert.equal(after.status, 200);
      assert.deepEqual(((await after.json()) as MapResponse).markers, []);
    }
    await server.stop();
    await server.start();
    const rows = (await memories()).items.filter(i => i.personalEntity.personalEntityId === p.personalEntityId);
    assert.deepEqual(rows.map(i => i.memory.memoryId), [next.memory.memoryId, memory.memoryId]);
    assert.ok(rows.every(i => !i.personalEntity.collected && !i.personalEntity.onIsland));
    await a.image(memory.media.originalUrl);
  });

  await t.test('无效保存意图被拒绝', async () => {
    await a.error(collections, 400, 'VALIDATION_ERROR', 'POST', {
      entityId: null, originalImageDataUrl: orange, idempotencyKey: 'missing',
    });
    await a.error(collections, 400, 'VALIDATION_ERROR', 'POST', { ...photo, intent: 'PUBLIC', idempotencyKey: 'bad' });
  });

  await t.test('公共查找不能提交无效坐标', async () => {
    await a.error('/api/ai/identify', 400, 'VALIDATION_ERROR', 'POST', {
      cropImageDataUrl: orange, location: { lat: 100, lng: 114, zoneLabel: '中心草坪', source: 'GPS' },
    });
  });

  await t.test('公共投票只返回名称、排名、历史和本人下次可投时间', async () => {
    const vote = await b.json<VoteEntityNameResponse>('/api/entities/E17/vote', 'PUT', { newName: '风铃' });
    assert.deepEqual(Object.keys(vote).sort(), ['crownHistory', 'currentName', 'entityId', 'names', 'nextVoteAt']);
  });
});
