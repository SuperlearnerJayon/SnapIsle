import assert from 'node:assert/strict';
import type {
  EntityDetailResponse, SaveToIslandResponse, VoteEntityNameRequest, VoteEntityNameResponse,
} from '../../../src/contracts/types';
import type { DemoServer } from '../support/server';
import { blue } from '../support/photos';

export async function voteAndRename(server: DemoServer) {
  const first = server.browser();
  const second = server.browser();
  await first.session();
  await second.session();
  const { personalEntity } = await first.json<SaveToIslandResponse>('/api/me/collections', 'POST', {
    entityId: 'E18', originalImageDataUrl: blue, privateName: '我的棉袜', idempotencyKey: 'private',
  });
  const path = '/api/entities/E18';
  const vote = (body: VoteEntityNameRequest) => first.json<VoteEntityNameResponse>(`${path}/vote`, 'PUT', body);
  const newName = '雪地小靴子';
  const proposed = await vote({ newName, nameSource: 'ASSISTED' });
  assert.equal(proposed.matchedHeart, false);
  const proposedName = proposed.names.find(n => n.name === newName);
  const other = proposed.names.find(n => n.name !== newName);
  assert.ok(proposedName && other);
  assert.equal(proposed.currentName, newName);
  assert.equal(proposed.crownHistory.at(-1)?.nameId, proposedName.nameId);
  const observer = await second.json<EntityDetailResponse>(path);
  const observed = observer.names.find(n => n.nameId === proposedName.nameId);
  assert.ok(observed && !observed.viewerVoted);
  const same = await vote({ nameId: proposedName.nameId });
  const repeated = same.names.find(n => n.nameId === proposedName.nameId);
  assert.ok(repeated);
  assert.equal(repeated.totalLikes, proposedName.totalLikes);
  assert.ok(repeated.popularityScore <= observed.popularityScore, '重复投票不能刷新票龄');
  assert.deepEqual(same.crownHistory, proposed.crownHistory);
  const matched = await second.json<VoteEntityNameResponse>(`${path}/vote`, 'PUT', {
    newName, nameSource: 'INDEPENDENT',
  });
  assert.equal(matched.matchedHeart, true);
  assert.equal(matched.names.filter(n => n.name === newName).length, 1);
  const changed = await vote({ nameId: other.nameId });
  assert.deepEqual(changed.names.filter(n => n.viewerVoted).map(n => n.nameId), [other.nameId]);
  assert.equal((await vote({})).names.some(n => n.viewerVoted), false);
  const detail = await first.json<EntityDetailResponse>(path);
  assert.equal(detail.entity.currentName, newName);
  assert.equal(detail.viewerPersonal?.personalEntity.privateName, personalEntity.privateName);
}
