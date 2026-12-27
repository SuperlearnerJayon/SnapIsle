import assert from 'node:assert/strict';
import test from 'node:test';
import { originalWorld, type World } from '../../src/contracts/world';
import { modeledIsland } from './models/ready';

test('每件摆件分别记住活动方式', async t => {
  const { server, a, id } = await modeledIsland(t);
  const world = '/api/me/world';
  const collections = '/api/me/collections';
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
