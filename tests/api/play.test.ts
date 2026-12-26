import assert from 'node:assert/strict';
import test from 'node:test';
import { DemoServer } from './support/server';
import { collect } from './models/http';
import type { FlashMeet } from '../../src/contracts/flash';
import { originalWorld, type World } from '../../src/contracts/world';

test('免费闪聚去重、达标、退出与私有布局', async (t) => {
  const server = new DemoServer('http://127.0.0.1:1');
  t.after(() => server.stop());
  server.seed();
  await server.start();
  const a = server.browser(),
    b = server.browser(),
    flash = '/api/flash-meets',
    layout = '/api/me/world';
  await a.error(flash, 401, 'UNAUTHORIZED');
  await a.session();
  await b.session();
  const cmd = {
    op: 'create',
    title: '日落合影',
    place: '南门',
    entityId: 'E17',
    minutes: 30,
    goal: 2,
    key: 'first',
  };
  const first = await a.json<FlashMeet>(flash, 'POST', cmd);
  const { id } = first;
  assert.equal(first.count, 1);
  assert.equal(first.state, 'OPEN');
  assert.deepEqual(await a.json(flash, 'POST', cmd), first);
  const join = () => b.json<FlashMeet>(flash, 'POST', { id, op: 'join' });
  const both = await Promise.all([join(), join()]);
  assert.ok(both.every((m) => m.count === 2 && m.joined && !m.mine && m.state === 'READY'));
  assert.equal((await a.json<FlashMeet[]>(flash + '?entityId=E17'))[0].state, 'READY');
  await b.error(flash, 403, 'FORBIDDEN', 'POST', { id, op: 'cancel' });
  assert.equal((await b.json<FlashMeet>(flash, 'POST', { id, op: 'leave' })).state, 'OPEN');
  await a.json(flash, 'POST', { id, op: 'cancel' });
  await b.error(flash, 409, 'INVALID_STATE_TRANSITION', 'POST', { id, op: 'join' });
  assert.deepEqual(await b.json(flash), []);
  assert.equal((await a.session()).coinsAvailable, 100);
  const { personalEntity } = await collect(a, 'E17', 'save');
  const world: World = {
    version: 0,
    islands: [...originalWorld.islands, { id: 'cat', name: '猫岛', theme: 'pets' }],
    places: [{ id: personalEntity.personalEntityId, island: 'cat', x: 3, z: 4 }],
  };
  await b.error(layout, 404, 'NOT_FOUND', 'PUT', world);
  await a.error(layout, 400, 'VALIDATION_ERROR', 'PUT', {
    ...world,
    places: [{ ...world.places[0], x: 32 }],
  });
  const saved = await a.json<World>(layout, 'PUT', world);
  assert.equal(saved.version, 1);
  await a.error(layout, 409, 'CONFLICT', 'PUT', world);
  await server.stop();
  await server.start();
  assert.deepEqual(await a.json(layout), saved);
  assert.deepEqual(await b.json(layout), originalWorld);
});
