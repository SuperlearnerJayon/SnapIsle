import assert from 'node:assert/strict';
import type {
  CreatePublicEntityResponse, EntityDetailResponse, MapMode, MapResponse, MapShareResponse,
  PublishContributionResponse, SaveToIslandRequest, SaveToIslandResponse,
} from '../../../src/contracts/types';
import type { Browser } from '../support/browser';
import { blue, green, orange } from '../support/photos';
import type { DemoServer } from '../support/server';

const shares = '/api/map/shares';
const overlap = '/api/map?mode=OVERLAP';
const home = { lat: 31.23845, lng: 121.46789, zoneLabel: '我的阳台', source: 'GPS' } as const;
const nearHome = '&bbox=121.46,31.23,121.47,31.24';

function save(
  who: Browser, entityId: string | null, idempotencyKey: string, extra: Partial<SaveToIslandRequest> = {},
) {
  return who.json<SaveToIslandResponse>('/api/me/collections', 'POST', {
    location: entityId ? { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' } : null,
    intent: 'BRING_HOME', entityId, idempotencyKey, originalImageDataUrl: orange, ...extra,
  });
}

async function markers(who: Browser, mode: MapMode, query = '', code?: string) {
  const response = await who.send(`/api/map?mode=${mode}${query}`, 'GET', undefined,
    code ? { 'X-Map-Share': code } : undefined);
  assert.equal(response.status, 200, mode);
  const map: MapResponse = await response.json();
  assert.equal(map.mode, mode);
  for (const point of map.markers) {
    assert.ok(point.markerId);
    assert.equal(point.isOverlapShared, mode === 'OVERLAP');
    if (mode !== 'PERSONAL') assert.equal(point.personalEntityId, null);
  }
  return map.markers;
}

async function share(who: Browser, entityIds: string[]) {
  const start = Date.now();
  const { shareCode, expiresAt } = await who.json<MapShareResponse>(shares, 'POST', { entityIds });
  assert.ok(shareCode);
  const issued = Date.parse(expiresAt) - 30 * 60_000;
  assert.ok(issued >= start - 1000 && issued <= Date.now(), '分享码有效期为 30 分钟');
  return shareCode;
}

async function shareError(who: Browser, code: string, query: string, status: 400 | 404) {
  const response = await who.send(overlap + query, 'GET', undefined, { 'X-Map-Share': code });
  assert.equal(response.status, status);
  assert.equal((await response.json()).code, status === 400 ? 'VALIDATION_ERROR' : 'NOT_FOUND');
}

export async function verifyMap(server: DemoServer) {
  const a = server.browser();
  const b = server.browser();
  for (const mode of ['PERSONAL', 'PUBLIC']) {
    await a.error(`/api/map?mode=${mode}`, 401, 'UNAUTHORIZED');
  }
  assert.notEqual((await a.session()).userId, (await b.session()).userId);
  for (const query of ['mode=OTHER', 'mode=PUBLIC&bbox=1,2,3', 'mode=PERSONAL&bbox=121,31,120,32']) {
    await a.error(`/api/map?${query}`, 400, 'VALIDATION_ERROR');
  }

  // 同一收藏只取最近有位置的遇见；纯私人物件无地图点位。
  await save(a, 'E17', 'old', { location: { ...home, lat: 30.521, lng:114.365 }, takenAt: '2024-01-01T00:00:00Z' });
  const cat = await save(a, 'E17', 'new', {
    location: { lat: 30.5463, lng: 114.3619, zoneLabel: '我停留的草坪', source: 'GPS' }, takenAt: '2024-02-01T00:00:00Z', originalImageDataUrl: blue, privateName: '阳台来客',
  });
  const mine = await save(a, null, 'mine', { originalImageDataUrl: green });
  await save(a, null, 'missing');
  await save(a, 'E19', 'tree');
  await save(a, 'E20', 'cafe');
  const personal = await markers(a, 'PERSONAL');
  assert.equal(personal.length, 3);
  assert.ok(!personal.some(p => p.personalEntityId === mine.personalEntity.personalEntityId));
  for (const { personalEntity, memory } of [cat]) {
    const point = personal.find(p => p.personalEntityId === personalEntity.personalEntityId);
    assert.ok(point);
    assert.equal(point.entityId, memory.entityId);
    assert.equal(point.title, personalEntity.privateName);
    assert.deepEqual(point.photoMedia, memory.media);
    assert.deepEqual([point.lat, point.lng, point.zoneLabel], [30.5463, 114.3619, '我停留的草坪']);
  }
  assert.deepEqual(await markers(a, 'PERSONAL', '&bbox=114.36,30.52,114.37,30.53'), [], '先选照片，再裁剪');
  assert.deepEqual(await markers(b, 'PERSONAL'), []);
  assert.deepEqual(await markers(b, 'PUBLIC', nearHome), []);

  // E18 甲没选，E19 乙没收藏，E20 乙没选。重复选 E17 也只有一个点。
  const other = await save(b, 'E17', 'other', { privateName: '乙的猫' });
  await save(b, 'E18', 'grass');
  await save(b, 'E20', 'cafe');
  await b.error(shares, 400, 'VALIDATION_ERROR', 'POST', { entityIds: ['E17', 'E19'] });
  const code = await share(a, ['E17', 'E19', 'E20']);
  const selected = '&entityId=E18&entityId=E17&entityId=E19&entityId=E17';
  const guest = await server.browser().send(overlap + selected, 'GET', undefined, { 'X-Map-Share': code });
  assert.equal(guest.status, 401);
  await b.error(overlap + selected, 400, 'VALIDATION_ERROR');
  await shareError(b, code, '', 400);
  await shareError(a, code, selected, 400);
  assert.deepEqual(await markers(b, 'OVERLAP', '&entityId=E18&entityId=E19', code), []);
  assert.deepEqual(await markers(b, 'OVERLAP', selected + nearHome, code), []);
  const { entity } = await b.json<EntityDetailResponse>('/api/entities/E17');
  const common = await markers(b, 'OVERLAP', selected, code);
  assert.equal(common.length, 1);
  const visible = (await markers(b, 'PUBLIC')).find(p => p.entityId === 'E17');
  assert.ok(visible);
  for (const point of [visible, common[0]]) {
    assert.equal(point.entityId, 'E17');
    assert.equal(point.title, entity.currentName);
    assert.deepEqual(point.photoMedia, entity.coverMedia);
    assert.deepEqual({ lat: point.lat, lng: point.lng, zoneLabel: point.zoneLabel }, entity.publicLocation);
    for (const { memory } of [cat, other]) {
      for (const id of [memory.personalEntityId, memory.memoryId, memory.media.mediaId]) {
        assert.ok(!JSON.stringify(point).includes(id), '公共点位泄漏私人标识');
      }
    }
  }

  // 两张公开照依次撤回，公共和交集同步换图、撤点，私人原片仍在。
  const tower = await a.json<CreatePublicEntityResponse>('/api/entities', 'POST', {
    creationReason: 'NO_MATCH', initialPublicName: '河畔钟楼', summary: '河边红砖钟楼',
    location: home, originalImageDataUrl: green, takenAt: '2024-04-01T00:00:00Z', idempotencyKey: 'tower',
  });
  const id = tower.entity.entityId;
  const { memory } = await save(b, id, 'tower', { location: home, takenAt: '2024-05-01T00:00:00Z' });
  const { contribution } = await b.json<PublishContributionResponse>(`/api/entities/${id}/contributions`, 'POST', {
    memoryId: memory.memoryId,
  });
  const replacement = await share(a, [id]);
  await shareError(b, code, selected, 404);
  const query = `&entityId=${id}`;
  async function covers(expected: string[]) {
    const publicPoints = await markers(b, 'PUBLIC', nearHome);
    const shared = await markers(b, 'OVERLAP', query + nearHome, replacement);
    for (const points of [publicPoints, shared]) {
      assert.deepEqual(points.map(p => p.photoMedia.mediaId), expected);
    }
  }
  await covers([contribution.media.mediaId]);
  await b.json(`/api/contributions/${contribution.contributionId}`, 'DELETE');
  await covers([tower.contribution.media.mediaId]);
  await a.json(`/api/contributions/${tower.contribution.contributionId}`, 'DELETE');
  await covers([]);
  const retained = await markers(a, 'PERSONAL', nearHome);
  assert.ok(retained.some(p => p.photoMedia.mediaId === tower.memory.media.mediaId));
  assert.equal((await a.send(`${shares}/current`, 'DELETE')).status, 204);
  await shareError(b, replacement, query, 404);
}
