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
    intent: 'BRING_HOME', entityId: 'E18', location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, originalImageDataUrl: blue, privateName: '我的棉袜', idempotencyKey: 'private',
  });
  const path = '/api/entities/E18';
  const vote = (body: VoteEntityNameRequest) => first.json<VoteEntityNameResponse>(`${path}/vote`, 'PUT', body);
  const newName = '雪地小靴子';
  const proposed = await vote({ newName });
  const proposedName = proposed.names.find(n => n.name === newName);
  const other = proposed.names.find(n => n.name !== newName);
  assert.ok(proposedName && other);
  assert.equal(proposed.currentName, newName);
  assert.equal(proposed.crownHistory.at(-1)?.nameId, proposedName.nameId);
  const observer = await second.json<EntityDetailResponse>(path);
  assert.equal(observer.nextVoteAt, null);
  assert.ok(proposed.nextVoteAt);
  const observed = observer.names.find(n => n.nameId === proposedName.nameId);
  assert.ok(observed && !observed.viewerVoted);
  const same = await vote({ nameId: proposedName.nameId });
  const repeated = same.names.find(n => n.nameId === proposedName.nameId);
  assert.ok(repeated);
  assert.equal(repeated.totalLikes, proposedName.totalLikes);
  assert.equal(same.nextVoteAt, proposed.nextVoteAt);
  assert.ok(repeated.popularityScore <= observed.popularityScore, '重复投票不能刷新票龄');
  assert.deepEqual(same.crownHistory, proposed.crownHistory);
  const matched = await second.json<VoteEntityNameResponse>(`${path}/vote`, 'PUT', {
    newName,
  });
  assert.equal(matched.names.filter(n => n.name === newName).length, 1);
  await first.error(`${path}/vote`, 429, 'VOTE_COOLDOWN', 'PUT', { nameId: other.nameId });
  await first.error(`${path}/vote`, 429, 'VOTE_COOLDOWN', 'PUT', { newName: '冷却中的提名' });
  const withdrawn = await vote({});
  assert.equal(withdrawn.names.some(n => n.viewerVoted), false);
  assert.equal(withdrawn.nextVoteAt, proposed.nextVoteAt);
  await server.stop();
  await server.start();
  await first.error(`${path}/vote`, 429, 'VOTE_COOLDOWN', 'PUT', { newName });
  await first.error(`${path}/vote`, 429, 'VOTE_COOLDOWN', 'PUT', { nameId: proposedName.nameId });
  const detail = await first.json<EntityDetailResponse>(path);
  assert.equal(detail.nextVoteAt, proposed.nextVoteAt);
  assert.equal(detail.names.some(n => n.name === '冷却中的提名'), false);
  assert.equal(detail.names.find(n => n.name === newName)?.totalLikes, proposedName.totalLikes + 1);
  assert.equal(detail.entity.currentName, newName);
  assert.equal(detail.viewerPersonal?.personalEntity.privateName, personalEntity.privateName);

  // 换一份档案可以立即投；同一人同时提交两个名字只收下一票。
  const another = '/api/entities/E19';
  const races = await Promise.all(['秋风', '金扇子'].map(name =>
    first.send(`${another}/vote`, 'PUT', { newName: name })));
  assert.deepEqual(races.map(r => r.status).sort(), [200, 429]);
  const winner = await first.json<EntityDetailResponse>(another);
  assert.equal(winner.names.filter(n => n.viewerVoted).length, 1);
  assert.equal(winner.names.filter(n => ['秋风', '金扇子'].includes(n.name)).length, 1);
}
