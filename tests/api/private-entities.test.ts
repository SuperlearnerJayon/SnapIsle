import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { MapResponse, PrivateModelResponse, SaveToIslandResponse } from '../../src/contracts/types';
import type { GuestIsland } from '../../src/contracts/harbor';
import { originalWorld } from '../../src/contracts/world';
import { draft } from './models/geometry';
import { startSlowModel } from './models/stub';
import { orange } from './support/photos';
import { DemoServer } from './support/server';

test('耳机只属于我：免定位、模型、布置、串门和公开操作相互隔离', { timeout: 45000 }, async t => {
  const stub = await startSlowModel();
  t.after(() => stub.close());
  const server = new DemoServer(stub.url, { models: true });
  t.after(() => server.stop());
  server.seed();
  await server.start('external');
  const owner = server.browser(), visitor = server.browser();
  const alice = await owner.session();
  await visitor.session();
  const path = '/api/me/collections';
  const photo = { intent: 'BRING_HOME', entityId: null, originalImageDataUrl: orange, privateName: '蓝牙耳机',
    note: '卧室抽屉', idempotencyKey: 'headset' };
  const location = { lat: 30.536, lng: 114.364, zoneLabel: '校门', source: 'GPS' };
  for (const body of [{ ...photo, location }, { ...photo, entityId: 'E17' },
    { ...photo, entityId: 'E17', location: { ...location, source: 'NONE' } },
    { ...photo, entityId: 'E17', location: { ...location, lat: 35 } }]) {
    await owner.error(path, 400, 'VALIDATION_ERROR', 'POST', body);
  }
  for (const hints of [{}, { areaHint: '校园' }, { location: { ...location, source: 'NONE' } }]) {
    await owner.error('/api/ai/identify', 400, 'VALIDATION_ERROR', 'POST', { ...hints, cropImageDataUrl: orange });
  }
  const { personalEntity: item, memory } = await owner.json<SaveToIslandResponse>(path, 'POST', photo);
  const id = item.personalEntityId, card = path + '/' + id, model = card + '/model';
  assert.equal(memory.location, null);
  assert.equal(memory.entityId, null);
  await owner.error(path, 409, 'CONFLICT', 'POST', { ...photo, location, entityId: 'E17' });
  await owner.error('/api/entities/E17/contributions', 404, 'NOT_FOUND', 'POST', { memoryId: memory.memoryId });
  await owner.error('/api/entities/' + id, 404, 'NOT_FOUND');
  await owner.error('/api/entities/' + id + '/model', 404, 'NOT_FOUND', 'POST');
  await visitor.error(memory.media.originalUrl, 404, 'NOT_FOUND');
  for (const method of ['GET', 'POST'] as const) await visitor.error(model, 404, 'NOT_FOUND', method);
  const read = () => owner.json<PrivateModelResponse>(model);
  assert.equal((await read()).status, 'IDLE');
  const pending = await owner.json<PrivateModelResponse>(model, 'POST');
  const edit = '/api/me/memories/' + memory.memoryId;
  await owner.error(edit, 409, 'CONFLICT', 'PATCH', { outline: [[0,0],[200,0],[0,200]] });
  assert.equal((await owner.json<PrivateModelResponse>(model, 'POST')).jobId, pending.jobId);
  // 仅启动 Web，自动接走上次没有独立 worker 时积压的私藏任务。
  await server.stop();
  await server.start();
  const call = await stub.next();
  await owner.error(edit, 409, 'CONFLICT', 'PATCH', { outline: null });
  assert.equal((await read()).jobId, pending.jobId);
  for (const secret of [photo.note, photo.privateName, alice.userId, id, memory.memoryId]) assert.ok(!call.body.includes(secret));
  assert.ok(call.body.includes((await owner.image(memory.media.thumbUrl)).toString('base64')));
  call.reply(draft);
  for (let i = 0; i < 100 && (await read()).status !== 'READY'; i++) await delay(35);
  const ready = await read();
  assert.ok(ready.spec && ready.personalEntityId === id);
  assert.equal(stub.count, 1);
  await owner.json(edit, 'PATCH', { outline: [[0,0],[200,0],[0,200]] });
  assert.deepEqual(await read(), ready);
  await visitor.error(model, 404, 'NOT_FOUND');
  await owner.json(card, 'PATCH', { onIsland: true });
  const world = { ...originalWorld, places: [{ id, island: 'home', x: 3, z: 4 }] };
  await owner.json('/api/me/world', 'PUT', world);
  await server.stop();
  await server.start();
  assert.deepEqual(await read(), ready);
  assert.deepEqual((await owner.json<typeof world>('/api/me/world')).places, world.places);
  const guest = await visitor.json<GuestIsland>('/api/visits/' + alice.userId);
  assert.deepEqual(guest.items, []);
  assert.deepEqual(guest.world.places, []);
  assert.deepEqual(await owner.json('/api/studio'), []);
  await owner.error('/api/studio', 403, 'FORBIDDEN', 'PUT', { entityId: id, published: true });
  assert.deepEqual((await owner.json<MapResponse>('/api/map?mode=PERSONAL')).markers, []);
});
