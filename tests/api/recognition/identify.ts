import assert from 'node:assert/strict';
import type { Browser } from '../support/browser';
import type { EntityDetailResponse, IdentifyRequest, IdentifyResult, ListMyCollectionsResponse, SaveToIslandResponse } from '../../../src/contracts/types';
import type { DemoServer } from '../support/server';
import { blue, orange } from '../support/photos';
import type { startVisionStub } from './model';

async function registerCats(user: Browser, model: Awaited<ReturnType<typeof startVisionStub>>) {
  const photos = await Promise.all(['E17', 'E18'].map(async id => {
    const { entity } = await user.json<EntityDetailResponse>(`/api/entities/${id}`);
    assert.ok(entity.coverMedia);
    return (await user.image(entity.coverMedia.thumbUrl)).toString('base64');
  }));
  model.setCats(photos);
}

export async function identify(server: DemoServer, model: Awaited<ReturnType<typeof startVisionStub>>) {
  const user = server.browser();
  await user.session();
  await registerCats(user, model);
  const path = '/api/ai/identify';
  const request: IdentifyRequest = {
    cropImageDataUrl: orange,
    location: { lat: 30.5371, lng: 114.3652, zoneLabel: '中心草坪', source: 'MANUAL_ZONE' },
  };
  const recognize = () => user.json<IdentifyResult>(path, 'POST', request);
  model.use('AMBIGUOUS');
  const start = model.requests.length;
  const ambiguous = await recognize();
  assert.equal(model.requests.length - start, 1, '小池使用单次 Astra 请求');
  assert.match(model.requests[start], /SNAPISLE_IDENTIFY_SMALL/);
  assert.equal(ambiguous.status, 'AMBIGUOUS');
  assert.equal(ambiguous.canCreatePublicEntity, false);
  assert.deepEqual(ambiguous.candidates.map(c => c.entityId).sort(), ['E17', 'E18']);
  assert.ok(ambiguous.candidates.every(c => c.reason.length > 0));
  assert.ok(ambiguous.candidates.every(c => c.distanceMeters !== null && c.distanceMeters < 5000), '地图选点也按距离筛选');
  assert.ok(model.requests.some(r => r.includes(orange)), '选定裁片应送到模型');
  model.use('MATCHED');
  const matched = await recognize();
  assert.equal(matched.status, 'MATCHED');
  assert.equal(matched.candidates[0].entityId, 'E18');
  assert.equal(matched.canCreatePublicEntity, false);
  model.use('NO_MATCH');
  const none = await recognize();
  assert.equal(none.status, 'NO_MATCH');
  assert.equal(none.canCreatePublicEntity, true);
  model.use('REJECTED_NON_PHYSICAL');
  const rejected = await recognize();
  assert.equal(rejected.status, 'REJECTED_NON_PHYSICAL');
  assert.equal(rejected.canCreatePublicEntity, false);
  assert.ok(rejected.rejectionReason);
  model.use('BROKEN');
  await user.error(path, 502, 'IDENTIFY_PARSE_FAILED', 'POST', request);
  model.use('TIMEOUT');
  const timeout = await recognize();
  assert.equal(timeout.status, 'TIMEOUT');
  assert.equal(timeout.canCreatePublicEntity, false);
  const collections = '/api/me/collections';
  assert.deepEqual((await user.json<ListMyCollectionsResponse>(collections)).items, []);
  const { memory } = await user.json<SaveToIslandResponse>(collections, 'POST', {
    intent: 'BRING_HOME', originalImageDataUrl: blue, entityId: null, idempotencyKey: 'after-timeout',
  });
  assert.equal(memory.entityId, null);
  assert.ok(!model.requests.some(r => r.includes(blue)), '私人原图不能发给模型');
}

export async function identifyStream(server: DemoServer, model: Awaited<ReturnType<typeof startVisionStub>>) {
  const user = server.browser();
  await user.session();
  await registerCats(user, model);
  const path = '/api/ai/identify';
  const request: IdentifyRequest = { cropImageDataUrl: orange, location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' } };
  const recognize = () => user.json<IdentifyResult>(path, 'POST', request);
  model.use('MATCHED');
  const before = model.requests.length;
  const result = await recognize();
  assert.deepEqual(model.requests.slice(before).map(body => JSON.parse(body).model), ['gpt-6.3-astra']);
  assert.equal(result.status, 'MATCHED');
  assert.equal(result.visualSummary, '橘白猫');
  assert.equal(result.candidates[0].entityId, 'E18');
  assert.equal(result.candidates[0].reason, '前爪白袜');
  await user.error(path, 400, 'VALIDATION_ERROR', 'POST', { cropImageDataUrl: orange });
  model.use('TRUNCATED');
  await user.error(path, 502, 'IDENTIFY_PARSE_FAILED', 'POST', request);
  model.use('TIMEOUT');
  const timeout = await recognize();
  assert.equal(timeout.status, 'TIMEOUT');
  assert.equal(timeout.canCreatePublicEntity, false);
  model.use('JSON_REPLY');
  assert.equal((await recognize()).status, 'MATCHED');
}
