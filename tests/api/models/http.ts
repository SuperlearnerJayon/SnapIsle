import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import type {
  CreatePublicEntityResponse, EntityDetailResponse, EntityModelResponse,
  ListMyCollectionsResponse, PersonalEntity, SaveToIslandResponse,
} from '../../../src/contracts/types';
import type { Browser } from '../support/browser';
import { blue, green } from '../support/photos';

export function archive(owner: Browser, key: string) {
  return owner.json<CreatePublicEntityResponse>('/api/entities', 'POST', {
    creationReason: 'NO_MATCH', initialPublicName: '校门钟楼', summary: '北校门入口的石砌钟楼',
    location: { lat: 30.5371, lng: 114.3652, source: 'MANUAL_ZONE', zoneLabel: '北校门' },
    originalImageDataUrl: green, idempotencyKey: key,
  });
}

export function collect(user: Browser, entityId: string, key: string) {
  return user.json<SaveToIslandResponse>('/api/me/collections', 'POST', {
    intent: 'BRING_HOME', entityId, originalImageDataUrl: blue, privateName: '私人蓝钟', note: '私人纪念日', idempotencyKey: key,
  });
}

export const path = (id: string) => `/api/entities/${id}/model`;

export async function model(user: Browser, id: string, postStatus?: 200 | 202) {
  const response = await user.send(path(id), postStatus ? 'POST' : 'GET');
  assert.equal(response.status, postStatus ?? 200, path(id));
  const value: EntityModelResponse = await response.json();
  const queued = value.status === 'PENDING' || value.status === 'GENERATING';
  assert.deepEqual(Object.keys(value).sort(), ['entityId', 'errorCode', 'jobId', 'spec', 'status',
    ...(queued ? ['workerAvailable'] : [])]);
  if (queued) assert.equal(typeof value.workerAvailable, 'boolean');
  assert.equal(value.entityId, id);
  if (postStatus === 202) assert.ok(['PENDING', 'GENERATING'].includes(value.status));
  if (value.status === 'PENDING' || value.status === 'GENERATING') {
    assert.ok(typeof value.jobId === 'string' && value.jobId.length);
  }
  if (value.status === 'READY') assert.ok(value.spec);
  else assert.equal(value.spec, null);
  if (value.status === 'FAILED') assert.ok(value.errorCode);
  else assert.equal(value.errorCode, null);
  return value;
}

export async function until(user: Browser, id: string, status: 'READY' | 'FAILED') {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const state = await model(user, id);
    if (state.status === status) return state;
    assert.ok(['PENDING', 'GENERATING'].includes(state.status) && Date.now() < deadline,
      `${id} 等待 ${status}，实际 ${state.status} ${state.errorCode ?? ''}`);
    await delay(40);
  }
}

export async function summary(user: Browser, id: string, before: PersonalEntity, status: EntityModelResponse['status']) {
  const detail = await user.json<EntityDetailResponse>(`/api/entities/${id}`);
  const list = await user.json<ListMyCollectionsResponse>('/api/me/collections');
  const card = list.items.find(item => item.entityId === id);
  assert.ok(card);
  assert.equal(detail.entity.modelStatus, status);
  assert.equal(card.modelStatus, status);
  assert.doesNotMatch(JSON.stringify([detail, list]), /"primitives"\s*:/);
  for (const field of ['personalEntityId', 'primaryMemoryId', 'placement'] as const) {
    assert.deepEqual(card[field], before[field]);
  }
}
