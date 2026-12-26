import assert from 'node:assert/strict';
import test from 'node:test';
import type { SaveToIslandResponse } from '../../src/contracts/types';
import { originalWorld, type World } from '../../src/contracts/world';
import { SHARED_ENTITY_FIXTURE } from '../../src/contracts/examples/shared-entity';
import { slotsFor } from '../../src/features/island/scene/model';
import { green } from './support/photos';
import { DemoServer } from './support/server';

for (const modelHint of ['object', 'cat'] as const) {
  test(`同岛 20 件 ${modelHint} 均能找到自己的照片`, () => {
    const first = SHARED_ENTITY_FIXTURE.alphaIslandCollections.items[0];
    const items = Array.from({ length: 20 }, (_, i) => ({
      ...first, entityId: null, modelHint,
      personalEntityId: `thing-${i}`, primaryMemoryId: `shot-${i}`,
      placement: { ...first.placement, slotIndex: i },
    }));
    for (const order of [items, [...items].reverse()]) {
      const displayed = slotsFor(order);
      assert.equal(displayed.length, items.length);
      assert.deepEqual(new Map(displayed.map(s => [s.id, s.memory])),
        new Map(items.map(p => [p.personalEntityId, p.primaryMemoryId])));
    }
  });
}

test('岛上旋转、收起再放和并发修改', async t => {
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
  const place = { id, x: 2, z: 1, rotationY: 1.25, island: 'home' };
  const payload = { ...originalWorld, places: [place] };
  const first = await a.json<World>(world, 'PUT', payload);
  assert.deepEqual(first.places, [place]);
  await a.error(world, 409, 'CONFLICT', 'PUT', payload);
  for (const change of [{ rotationY: 7 }, { x: 90 }]) {
    await a.error(world, 400, 'VALIDATION_ERROR', 'PUT', { ...first, places: [{ ...place, ...change }] });
  }
  assert.deepEqual(await a.json(world), first);
  await a.json(`${collections}/${id}`, 'PATCH', { onIsland: false });
  const islands = [...first.islands, { id: 'flowers', name: '花房', theme: 'garden' }];
  const stored = await a.json<World>(world, 'PUT', { ...first, islands, places: [] });
  assert.deepEqual(stored.places, [place]);
  await a.json(`${collections}/${id}`, 'PATCH', { onIsland: true });
  await server.stop();
  await server.start();
  assert.deepEqual(await a.json(world), stored);
});