import assert from 'node:assert/strict';
import test from 'node:test';
import type { SaveToIslandResponse } from '../../src/contracts/types';
import { originalWorld, type World } from '../../src/contracts/world';
import { green } from './support/photos';
import { DemoServer } from './support/server';

test('每件摆件分别记住活动方式', async t => {
  const server = new DemoServer('http://127.0.0.1:1');
  t.after(() => server.stop());
  await server.start();
  const a = server.browser();
  await a.session();
  const world = '/api/me/world';
  const collections = '/api/me/collections';
  const { personalEntity } = await a.json<SaveToIslandResponse>(collections, 'POST', {
    entityId: null, intent: 'BRING_HOME', originalImageDataUrl: green, idempotencyKey: 'thing',
  });
  const id = personalEntity.personalEntityId;
  const place = { id, x: 2, z: 1, behavior: 'NEARBY' as const, rotationY: 1.25, island: 'home' };
  const payload = { ...originalWorld, places: [place] };
  const first = await a.json<World>(world, 'PUT', payload);
  assert.deepEqual(first.places, [place]);
  await a.error(world, 400, 'VALIDATION_ERROR', 'PUT', {
    ...first, places: [{ ...place, behavior: 'UNKNOWN' }],
  });
  const still = { ...place, behavior: 'STILL' as const };
  await a.json(world, 'PUT', { ...first, places: [still] });
  assert.deepEqual((await a.json<World>(world)).places, [still]);
});
