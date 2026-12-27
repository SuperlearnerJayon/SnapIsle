import assert from 'node:assert/strict';
import type {
  CreatePublicEntityRequest, CreatePublicEntityResponse, EntityDetailResponse, GetMemoryResponse,
  ListMyCollectionsResponse, MediaUrls, PublishContributionResponse, RevokeContributionResponse,
  SaveToIslandResponse,
} from '../../../src/contracts/types';
import type { Browser } from '../support/browser';
import type { DemoServer } from '../support/server';
import { blue, green, orange } from '../support/photos';

async function inaccessible(viewer: Browser, media: MediaUrls) {
  await viewer.error(media.originalUrl, 404, 'NOT_FOUND');
  await viewer.error(media.thumbUrl, 404, 'NOT_FOUND');
}

export async function sharedEntity(server: DemoServer) {
  const a = server.browser();
  const b = server.browser();
  assert.notEqual((await a.session()).userId, (await b.session()).userId);
  const first = await a.json<SaveToIslandResponse>('/api/me/collections', 'POST', {
    intent: 'BRING_HOME', entityId: 'E17', location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, originalImageDataUrl: orange, privateName: '石墩上的小阿橘',
    note: '只有我知道的毕业纪念', takenAt: '2024-06-18T09:30:00.000Z', idempotencyKey: 'graduation',
  });
  const second = await b.json<SaveToIslandResponse>('/api/me/collections', 'POST', {
    intent: 'BRING_HOME', entityId: 'E17', location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, originalImageDataUrl: blue, note: '私人雪天笔记', idempotencyKey: 'snow',
  });
  const m1 = first.memory;
  const m2 = second.memory;
  const detailPath = '/api/entities/E17';
  await b.error(`/api/me/memories/${m1.memoryId}`, 404, 'NOT_FOUND');
  await inaccessible(b, m1.media);
  const { contribution } = await b.json<PublishContributionResponse>(`${detailPath}/contributions`, 'POST', {
    memoryId: m2.memoryId, caption: '雪天的新猫窝',
  });
  assert.notEqual(contribution.media.mediaId, m2.media.mediaId);
  const id = contribution.contributionId;
  const { items, otherPhotos } = await a.json<ListMyCollectionsResponse>('/api/me/collections');
  const paired = otherPhotos.find(row => row.entityId === 'E17');
  assert.equal(paired?.media.mediaId, contribution.media.mediaId);
  assert.equal(paired?.caption, contribution.caption);
  assert.ok(!JSON.stringify(otherPhotos).includes(m2.note));
  assert.ok(items.find(card => card.entityId === 'E17')?.pendingHints.some(h => h.kind === 'NEW_PUBLIC_PHOTO'));
  const alpha = await a.json<EntityDetailResponse>(detailPath);
  assert.equal(alpha.viewerPersonal?.personalEntity.privateName, '石墩上的小阿橘');
  const refreshed = await a.json<ListMyCollectionsResponse>('/api/me/collections');
  assert.equal(refreshed.items.find(card => card.entityId === 'E17')?.pendingHints
    .some(h => h.kind === 'NEW_PUBLIC_PHOTO'), false, '看过新照片后应消除提示');
  assert.ok(alpha.contributions.some(c => c.contributionId === id && c.status === 'ACTIVE'));
  assert.ok(!JSON.stringify(alpha).includes('私人雪天笔记'));
  const beta = await b.json<EntityDetailResponse>(detailPath);
  assert.equal(beta.viewerPersonal?.memories.find(m => m.memoryId === m2.memoryId)?.activeContributionId, id);
  const visible = JSON.stringify(beta);
  // 「门卫」也可能是公共历史名；专用私名和原片标识才能测出泄漏。
  for (const value of ['石墩上的小阿橘', m1.note, m1.media.mediaId, m1.memoryId, m1.personalEntityId]) {
    assert.ok(!visible.includes(JSON.stringify(value)), '乙的响应混入甲的私人字段');
  }
  await a.image(contribution.media.originalUrl);
  await a.image(contribution.media.thumbUrl);
  await inaccessible(a, m2.media);

  const result = await b.json<RevokeContributionResponse>(`/api/contributions/${id}`, 'DELETE');
  assert.equal(result.status, 'REVOKED');
  assert.equal(result.memoryPreserved, true);
  await inaccessible(a, contribution.media);
  const album = await a.json<ListMyCollectionsResponse>('/api/me/collections');
  assert.ok(!album.otherPhotos.some(row => row.media.mediaId === contribution.media.mediaId));
  const after = await a.json<EntityDetailResponse>(detailPath);
  assert.ok(!after.contributions.some(c => c.contributionId === id));
  assert.ok(after.entity.coverMedia && after.entity.coverMedia.mediaId !== contribution.media.mediaId);
  for (const [owner, original] of [[a, m1], [b, m2]] as const) {
    const { memory } = await owner.json<GetMemoryResponse>(`/api/me/memories/${original.memoryId}`);
    assert.equal(memory.activeContributionId, null);
    assert.equal(memory.media.mediaId, original.media.mediaId);
    await owner.image(original.media.originalUrl);
  }
}

export async function publicArchive(server: DemoServer) {
  const user = server.browser();
  await user.session();
  const request: CreatePublicEntityRequest = {
    creationReason: 'NO_MATCH', initialPublicName: '校门钟楼', summary: '北校门入口的石砌钟楼',
    location: { lat: 30.5371, lng: 114.3652, source: 'MANUAL_ZONE', zoneLabel: '北校门' },
    originalImageDataUrl: green, idempotencyKey: 'tower',
  };
  await user.error('/api/entities', 422, 'NON_PHYSICAL_ENTITY', 'POST', {
    ...request, initialPublicName: 'ChatGPT', summary: '网页上的 AI 聊天软件', idempotencyKey: 'software',
  });
  await user.error('/api/entities', 400, 'VALIDATION_ERROR', 'POST', { ...request, location: null });
  await user.error('/api/entities', 400, 'VALIDATION_ERROR', 'POST', { ...request, creationReason: 'TIMEOUT' });
  const created = await user.json<CreatePublicEntityResponse>('/api/entities', 'POST', request);
  const again = await user.json<CreatePublicEntityResponse>('/api/entities', 'POST', request);
  assert.equal(again.entity.entityId, created.entity.entityId);
  assert.equal(again.contribution.contributionId, created.contribution.contributionId);
  assert.equal(created.entity.publicPhotoCount, 1);
  assert.equal(created.entity.coverMedia?.mediaId, created.contribution.media.mediaId);
  const other = server.browser();
  await other.session();
  const path = `/api/entities/${created.entity.entityId}`;
  const before = await other.json<EntityDetailResponse>(path);
  assert.equal(before.viewerPersonal, null);
  await other.image(created.contribution.media.originalUrl);
  await user.json(`/api/contributions/${created.contribution.contributionId}`, 'DELETE');
  await inaccessible(other, created.contribution.media);
  const after = await other.json<EntityDetailResponse>(path);
  assert.equal(after.entity.coverMedia, null);
  assert.equal(after.entity.publicPhotoCount, 0);
  assert.deepEqual(after.contributions, []);
  assert.deepEqual(after.crownHistory, before.crownHistory);
  const retry = await user.json<CreatePublicEntityResponse>('/api/entities', 'POST', request);
  assert.equal(retry.contribution.contributionId, created.contribution.contributionId);
  assert.equal(retry.contribution.status, 'REVOKED', '迟到的建档重试不能重新公开已撤回的照片');
  await inaccessible(other, created.contribution.media);
  await user.image(created.memory.media.originalUrl);
}
