import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  ActionView, CreatePublicEntityResponse, EntityDetailResponse, IdentifyResult, ListMyCollectionsResponse,
  ListMyStickersResponse, MapResponse, MapShareResponse, PublishContributionResponse, SaveToIslandResponse,
  StickerResponse, VoteEntityNameResponse,
} from '../../src/contracts/types';
import type { Keepsake } from '../../src/contracts/keepsake';
import type { IslandModel } from '../../src/shared/island-model';
import { startModels } from './empty/models';
import { model, until } from './models/http';
import { slowModel } from './models/stub';
import { startImageStub } from './stickers/upstream';
import { green, orange } from './support/photos';
import { DemoServer } from './support/server';

test('空库：两人从初见钟楼到分享、履约、生成模型与贴纸，重启后读回', { timeout: 90_000 }, async t => {
  const models = await startModels();
  t.after(() => models.close());
  const images = await startImageStub();
  t.after(() => images.close());
  const server = new DemoServer(models.url, 'deepseek', slowModel);
  t.after(() => server.stop());
  server.configureImageStub(images.url, 8_000);
  await server.start();
  const owner = server.browser(), visitor = server.browser();
  const a = await owner.session(), b = await visitor.session();
  assert.notEqual(a.userId, b.userId);
  const collections = '/api/me/collections';
  for (const user of [owner, visitor]) {
    assert.deepEqual((await user.json<ListMyCollectionsResponse>(collections)).items, []);
  }
  assert.deepEqual((await owner.json<MapResponse>('/api/map?mode=PUBLIC')).markers, []);

  const location = { lat: 30.5371, lng: 114.3652, source: 'GPS', zoneLabel: '北门' };
  const result = await owner.json<IdentifyResult>('/api/ai/identify', 'POST', { cropImageDataUrl: green, location });
  assert.equal(result.status, 'NO_MATCH');
  assert.equal(result.canCreatePublicEntity, true);
  assert.deepEqual(result.candidates, []);
  const { entity, memory: towerMemory } = await owner.json<CreatePublicEntityResponse>('/api/entities', 'POST', {
    creationReason: result.status, initialPublicName: '北门钟楼', summary: result.visualSummary,
    modelHint: result.suggestedModelHint, location, originalImageDataUrl: green, idempotencyKey: 'tower',
  });
  const { entityId } = entity;
  const path = '/api/entities/' + entityId;
  const detail = () => owner.json<EntityDetailResponse>(path);
  const { personalEntity, memory } = await visitor.json<SaveToIslandResponse>(collections, 'POST', {
    entityId: null, privateName: '初见', originalImageDataUrl: orange, location, idempotencyKey: 'sunset',
  });
  assert.equal(memory.entityId, null);
  // 钟楼走建筑模板；未选类别的私人照片展示本人纪念章。
  const template = '/api/me/memories/' + towerMemory.memoryId + '/keepsake?part=model';
  assert.ok((await owner.json<IslandModel>(template)).parts.length > 0);
  await visitor.error(template, 404, 'NOT_FOUND');
  const fallback = '/api/me/memories/' + memory.memoryId + '/keepsake';
  const keepsake = await visitor.json<Keepsake>(fallback);
  assert.equal(keepsake.memoryId, memory.memoryId);
  assert.ok(keepsake.positions.length && keepsake.triangles.length);
  await visitor.image(keepsake.surfaceUrl);
  await owner.error(fallback, 404, 'NOT_FOUND');
  await owner.error(keepsake.surfaceUrl, 404, 'NOT_FOUND');
  const card = collections + '/' + personalEntity.personalEntityId;
  const privateName = '我的晚钟';
  await visitor.json(card + '/link', 'POST', { entityId, idempotencyKey: 'confirm' });
  await visitor.json(card, 'PATCH', { privateName });
  assert.equal((await detail()).entity.publicPhotoCount, 1);
  const { contribution } = await visitor.json<PublishContributionResponse>(path + '/contributions', 'POST', {
    memoryId: memory.memoryId,
  });
  assert.equal((await detail()).entity.publicPhotoCount, 2);
  await visitor.json('/api/contributions/' + contribution.contributionId, 'DELETE');
  await owner.error(contribution.media.thumbUrl, 404, 'NOT_FOUND');

  const newName = '夕照钟楼';
  const vote = await visitor.json<VoteEntityNameResponse>(path + '/vote', 'PUT', { newName, nameSource: 'INDEPENDENT' });
  const proposed = vote.names.find(n => n.name === newName);
  assert.ok(proposed);
  await owner.json(path + '/vote', 'PUT', { nameId: proposed.nameId });
  const body = '晚霞映在表盘上';
  await visitor.json(path + '/comments', 'POST', { body });
  await owner.json(path + '/qq-group', 'PATCH', { qqGroupNumber: '123456' });
  const { shareCode } = await owner.json<MapShareResponse>('/api/map/shares', 'POST', { entityIds: [entityId] });
  const overlap = await visitor.send('/api/map?mode=OVERLAP&entityId=' + entityId, 'GET', undefined, { 'X-Map-Share': shareCode });
  assert.equal(overlap.status, 200);
  const map: MapResponse = await overlap.json();
  assert.deepEqual(map.markers.map(point => point.entityId), [entityId]);

  const { action } = await owner.json<ActionView>('/api/actions', 'POST', {
    entityId, kind: 'WISH', title: '钟还准吗？', description: '想知道现在的时间。', coinAmount: 20, idempotencyKey: 'time',
  });
  const wish = '/api/actions/' + action.actionId;
  const { replies } = await visitor.json<ActionView>(wish + '/replies', 'POST', { text: '刚对过表，很准。', idempotencyKey: 'answer' });
  const accepted = await owner.json<ActionView>(wish + '/accept', 'POST', { replyId: replies[0].replyId, idempotencyKey: 'accept' });
  assert.equal(accepted.action.status, 'COMPLETED');
  assert.equal((await visitor.session()).coinsAvailable, b.coinsAvailable + 20);

  assert.equal((await model(visitor, entityId, 202)).status, 'PENDING');
  server.startWorker();
  const ready = await until(owner, entityId, 'READY');
  assert.equal((await detail()).entity.modelStatus, 'READY');
  assert.equal((await visitor.json<ListMyCollectionsResponse>(collections)).items[0].modelStatus, 'READY');
  const sticker = await visitor.json<StickerResponse>('/api/ai/sticker', 'POST', {
    entityId, caption: '准时见', idempotencyKey: 'clock',
  });
  assert.equal(sticker.scope, 'PRIVATE');
  assert.equal(images.requests.length, 1);

  await server.stop();
  await server.start();
  const payer = await owner.session(), payee = await visitor.session();
  assert.deepEqual([payer.coinsAvailable, payer.coinsFrozen], [a.coinsAvailable - 20, 0]);
  assert.deepEqual([payee.coinsAvailable, payee.coinsFrozen], [b.coinsAvailable + 20 - 10, 0]);
  const restored = await visitor.json<EntityDetailResponse>(path);
  assert.equal(restored.entity.currentName, newName);
  assert.equal(restored.entity.qqGroupNumber, '123456');
  assert.equal(restored.entity.publicPhotoCount, 1);
  assert.equal(restored.viewerPersonal?.personalEntity.privateName, privateName);
  assert.equal(restored.viewerPersonal?.personalEntity.primaryMemoryId, memory.memoryId);
  assert.deepEqual((await detail()).comments.map(c => c.body), [body]);
  await visitor.image(memory.media.originalUrl);
  assert.deepEqual(await model(visitor, entityId), ready);
  assert.deepEqual((await visitor.json<ListMyStickersResponse>('/api/me/stickers')).items, [sticker]);
  await visitor.image(sticker.media.originalUrl);
  await owner.error(sticker.media.originalUrl, 404, 'NOT_FOUND');
});
