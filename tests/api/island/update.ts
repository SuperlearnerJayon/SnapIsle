import assert from 'node:assert/strict';
import type {
  ApiError, LinkCollectionRequest, LinkCollectionResponse,
  CreatePublicEntityRequest, CreatePublicEntityResponse, EntityDetailResponse, GetMemoryResponse,
  ListMyCollectionsResponse, SaveToIslandResponse, UpdateCollectionRequest, UpdateCollectionResponse,
  UpdateQqGroupRequest, UpdateQqGroupResponse,
} from '../../../src/contracts/types';
import { green, orange } from '../support/photos';
import type { DemoServer } from '../support/server';

const collections = '/api/me/collections';

export async function verifyCollectionUpdate(server: DemoServer) {
  const me = server.browser();
  const other = server.browser();
  await me.session();
  await other.session();
  const save = (key: string) => me.json<SaveToIslandResponse>(collections, 'POST', {
    intent: 'BRING_HOME', entityId: null, privateName: '初见', originalImageDataUrl: orange, idempotencyKey: key,
  });
  const { personalEntity: card, memory } = await save('first');
  const path = `${collections}/${card.personalEntityId}`;
  const patch = (body: UpdateCollectionRequest) => me.json<UpdateCollectionResponse>(path, 'PATCH', body);
  const detail = () => other.json<EntityDetailResponse>('/api/entities/E17');
  const before = await detail();
  await server.browser().error(path, 401, 'UNAUTHORIZED', 'PATCH', { privateName: '访客' });
  const linkPath = `${path}/link`;
  const request: LinkCollectionRequest = { entityId: 'E17', idempotencyKey: 'confirm' };
  const link = () => me.json<LinkCollectionResponse>(linkPath, 'POST', request);
  await server.browser().error(linkPath, 401, 'UNAUTHORIZED', 'POST', request);
  await other.error(linkPath, 404, 'NOT_FOUND', 'POST', request);
  await other.error(path, 404, 'NOT_FOUND', 'PATCH', { privateName: '越权' });
  await me.error(path, 400, 'VALIDATION_ERROR', 'PATCH', {});
  await me.error(path, 400, 'VALIDATION_ERROR', 'PATCH', { entityId: 'E17', privateName: '作废' });
  await me.error(linkPath, 400, 'VALIDATION_ERROR', 'POST', { entityId: 'E17' });
  await me.error(linkPath, 404, 'NOT_FOUND', 'POST', { entityId: 'missing', idempotencyKey: 'miss' });
  assert.deepEqual((await me.json<ListMyCollectionsResponse>(collections)).items, [card]);

  const privateName = '我窗台边的小橘';
  const renamed = await patch({ privateName });
  assert.equal(renamed.personalEntity.privateName, privateName);
  assert.equal(renamed.personalEntity.entityId, null);
  const { personalEntity: linked } = await link();
  assert.equal(linked.entityId, 'E17');
  assert.equal(linked.privateName, privateName);
  assert.equal(linked.personalEntityId, card.personalEntityId);
  assert.equal(linked.primaryMemoryId, memory.memoryId);
  assert.deepEqual(linked.placement, card.placement);
  assert.equal((await link()).personalEntity.personalEntityId, card.personalEntityId);
  const duplicate = await save('second');
  await me.error(linkPath, 409, 'CONFLICT', 'POST', { entityId: 'E18', idempotencyKey: 'change' });
  const conflict = await me.send(`${collections}/${duplicate.personalEntity.personalEntityId}/link`, 'POST', {
    entityId: 'E17', idempotencyKey: 'duplicate',
  });
  assert.equal(conflict.status, 409);
  const error: ApiError = await conflict.json();
  assert.equal(error.code, 'CONFLICT');
  assert.deepEqual(error.details, { existingPersonalEntityId: card.personalEntityId });
  const { items } = await me.json<ListMyCollectionsResponse>(collections);
  assert.equal(items.length, 2);
  for (const expected of [linked, duplicate.personalEntity]) {
    const actual = items.find(item => item.personalEntityId === expected.personalEntityId);
    assert.ok(actual);
    assert.equal(actual.privateName, expected.privateName);
    assert.equal(actual.entityId, expected.entityId);
    assert.deepEqual(actual.placement, expected.placement);
    assert.equal(actual.primaryMemoryId, expected.primaryMemoryId);
    const result = await me.json<GetMemoryResponse>(`/api/me/memories/${expected.primaryMemoryId}`);
    assert.equal(result.memory.entityId, expected.entityId);
    assert.equal(result.memory.activeContributionId, null);
    assert.deepEqual(result.memory.media, expected.coverMedia);
  }
  assert.deepEqual(await me.image(memory.media.originalUrl), Buffer.from(orange.split(',')[1], 'base64'));
  await other.error(memory.media.originalUrl, 404, 'NOT_FOUND');
  await other.error(memory.media.thumbUrl, 404, 'NOT_FOUND');
  const after = await detail();
  assert.equal(after.entity.currentName, before.entity.currentName);
  assert.equal(after.entity.publicPhotoCount, before.entity.publicPhotoCount);
  assert.deepEqual(after.contributions, before.contributions);
  assert.ok(!JSON.stringify(after).includes(privateName));
}

export async function verifyQqGroup(server: DemoServer) {
  const creator = server.browser();
  const keeper = server.browser();
  await creator.session();
  await keeper.session();
  const request: CreatePublicEntityRequest = {
    creationReason: 'NO_MATCH', initialPublicName: '南门石狮', summary: '南门右侧的石狮子',
    location: { lat: 30.5371, lng: 114.3652, source: 'MANUAL_ZONE', zoneLabel: '南门' },
    originalImageDataUrl: green, idempotencyKey: 'lion',
  };
  const { entity } = await creator.json<CreatePublicEntityResponse>('/api/entities', 'POST', request);
  const detail = `/api/entities/${entity.entityId}`;
  const path = `${detail}/qq-group`;
  await keeper.json(collections, 'POST', {
    intent: 'BRING_HOME', entityId: entity.entityId, originalImageDataUrl: orange, idempotencyKey: 'keeper',
  });
  assert.equal((await creator.json<EntityDetailResponse>(detail)).canEditQqGroup, true);
  assert.equal((await keeper.json<EntityDetailResponse>(detail)).canEditQqGroup, false);
  async function update(body: UpdateQqGroupRequest) {
    assert.deepEqual(await creator.json<UpdateQqGroupResponse>(path, 'PATCH', body), body);
    assert.equal((await keeper.json<EntityDetailResponse>(detail)).entity.qqGroupNumber, body.qqGroupNumber);
  }
  await server.browser().error(path, 401, 'UNAUTHORIZED', 'PATCH', { qqGroupNumber: '12345' });
  await update({ qqGroupNumber: '01234' });
  for (const qqGroupNumber of ['1234', '1234567890123', '12a45', 12345, '']) {
    await creator.error(path, 400, 'VALIDATION_ERROR', 'PATCH', { qqGroupNumber });
  }
  for (const qqGroupNumber of ['54321', null]) {
    await keeper.error(path, 403, 'FORBIDDEN', 'PATCH', { qqGroupNumber });
  }
  assert.equal((await keeper.json<EntityDetailResponse>(detail)).entity.qqGroupNumber, '01234');
  await update({ qqGroupNumber: '123456789012' });
  await update({ qqGroupNumber: null });
}
