import assert from 'node:assert/strict';
import type {
  GetMemoryResponse, ListMyCollectionsResponse, SaveToIslandRequest, SaveToIslandResponse,
} from '../../../src/contracts/types';
import type { DemoServer } from '../support/server';
import { blue, orange } from '../support/photos';

const collections = '/api/me/collections';

export async function recoverOriginal(server: DemoServer) {
  const me = server.browser();
  await me.error(collections, 401, 'UNAUTHORIZED');
  const { userId, coinsAvailable, coinsFrozen } = await me.session();
  assert.equal(coinsAvailable, 100_000);
  assert.equal(coinsFrozen, 0);
  const empty = await me.json<ListMyCollectionsResponse>(collections);
  assert.deepEqual(empty.items, []);
  assert.deepEqual(empty.otherPhotos, []);

  const request: SaveToIslandRequest = {
    intent: 'BRING_HOME', entityId: null, originalImageDataUrl: orange, idempotencyKey: 'first',
  };
  const saved = await me.json<SaveToIslandResponse>(collections, 'POST', request);
  const retry = await me.json<SaveToIslandResponse>(collections, 'POST', request);
  assert.equal(retry.memory.memoryId, saved.memory.memoryId);
  assert.equal(saved.memory.activeContributionId, null);
  assert.equal(saved.personalEntity.entityId, null);
  assert.equal(saved.memory.entityId, null);
  assert.equal(saved.memory.location, null);
  const other = await me.json<SaveToIslandResponse>(collections, 'POST', {
    ...request, originalImageDataUrl: blue, idempotencyKey: 'second',
  });
  assert.notEqual(other.personalEntity.personalEntityId, saved.personalEntity.personalEntityId);

  await server.stop();
  await server.start();
  const returned = await me.session();
  assert.equal(returned.userId, userId);
  assert.equal(returned.coinsAvailable, 100_000, '重新进岛不能重复领币');
  const { items } = await me.json<ListMyCollectionsResponse>(collections);
  assert.equal(items.length, 2);
  const card = items.find(item => item.personalEntityId === saved.personalEntity.personalEntityId);
  assert.ok(card);
  assert.equal(card.primaryMemoryId, saved.memory.memoryId);
  const { memory } = await me.json<GetMemoryResponse>(`/api/me/memories/${card.primaryMemoryId}`);
  assert.equal(memory.personalEntityId, card.personalEntityId);
  assert.deepEqual(await me.image(memory.media.originalUrl), Buffer.from(orange.split(',')[1], 'base64'));
  await me.image(memory.media.thumbUrl);
}

export async function anotherEncounter(server: DemoServer) {
  const user = server.browser();
  await user.session();
  const first: SaveToIslandRequest = {
    intent: 'BRING_HOME', entityId: 'E17', location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, privateName: '南门那只', originalImageDataUrl: orange, idempotencyKey: 'first',
  };
  const { personalEntity: card } = await user.json<SaveToIslandResponse>(collections, 'POST', first);
  const again = await user.json<SaveToIslandResponse>(collections, 'POST', {
    intent: 'BRING_HOME', entityId: 'E17', location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, originalImageDataUrl: blue, idempotencyKey: 'again',
  });
  assert.equal(again.reusedPersonalEntity, true);
  assert.equal(again.personalEntity.personalEntityId, card.personalEntityId);
  assert.equal(again.personalEntity.privateName, first.privateName);
  assert.equal(again.personalEntity.primaryMemoryId, card.primaryMemoryId);
  assert.notEqual(again.memory.memoryId, card.primaryMemoryId);
  const other = await user.json<SaveToIslandResponse>(collections, 'POST', {
    ...first, entityId: 'E18', idempotencyKey: 'another-cat',
  });
  assert.notEqual(other.personalEntity.personalEntityId, card.personalEntityId);
  const { items } = await user.json<ListMyCollectionsResponse>(collections);
  assert.deepEqual(items.map(item => item.entityId).sort(), ['E17', 'E18']);
}
