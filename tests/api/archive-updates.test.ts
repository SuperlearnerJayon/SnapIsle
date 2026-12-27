import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  ArchiveSubscription, EntityDetailResponse, ListMyCollectionsResponse, PublishContributionResponse,
  SaveToIslandResponse,
} from '../../src/contracts/types';
import type { PublicKeepsake } from '../../src/contracts/keepsake';
import { green, orange } from './support/photos';
import { DemoServer } from './support/server';

test('公开档案的订阅与照片权限', async t => {
  const server = new DemoServer('http://127.0.0.1:1');
  t.after(() => server.stop());
  server.seed();
  await server.start();
  const a = server.browser(), b = server.browser();
  await a.session();
  await b.session();
  const root = '/api/me/subscriptions';
  const endpoint = `${root}/E17`;
  const library = '/api/me/collections';
  const entity = '/api/entities/E17';
  const { memory, personalEntity } = await a.json<SaveToIslandResponse>(library, 'POST', {
    entityId: 'E17', originalImageDataUrl: green, intent: 'BRING_HOME', location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, idempotencyKey: 'first',
  });
  async function publish(idempotencyKey: string) {
    const own = await b.json<SaveToIslandResponse>(library, 'POST', {
      entityId: 'E17', originalImageDataUrl: orange, intent: 'BRING_HOME', location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, idempotencyKey,
    });
    return (await b.json<PublishContributionResponse>(`${entity}/contributions`, 'POST', {
      memoryId: own.memory.memoryId,
    })).contribution;
  }
  const revoke = (id: string) => b.json(`/api/contributions/${id}`, 'DELETE');
  await t.test('仅授权公开照片可捏，撤回后网格与贴图都失效，不扣币', async () => {
    const { contributionId } = await publish('toy');
    const path = `/api/contributions/${contributionId}/keepsake`;
    const coins = (await a.session()).coinsAvailable;
    const mesh = await a.json<PublicKeepsake>(path);
    assert.equal(mesh.contributionId, contributionId);
    assert.ok(mesh.positions.length && mesh.triangles.length);
    assert.ok(!('memoryId' in mesh));
    assert.ok(!mesh.surfaceUrl.includes('/me/memories/'));
    await a.image(mesh.surfaceUrl);
    await revoke(contributionId);
    await a.error(path, 404, 'NOT_FOUND');
    await a.error(mesh.surfaceUrl, 404, 'NOT_FOUND');
    assert.equal((await a.session()).coinsAvailable, coins);
  });

  await t.test('纸签只随本人实际查看前移，撤回重算，取消独立于收藏', async () => {
    const list = async () => (await a.json<{ items: ArchiveSubscription[] }>(root)).items;
    const count = async () => (await list())[0].unreadCount;
    const toggle = (subscribed: boolean) => a.json(endpoint, 'PUT', { subscribed });
    const read = (contributionId: string) => a.json(`${endpoint}/read`, 'POST', { contributionId });
    assert.deepEqual(await list(), []);
    const privateOnly = await a.json<SaveToIslandResponse>(library, 'POST', {
      entityId: null, originalImageDataUrl: green, intent: 'RECORD', idempotencyKey: 'private',
    });
    await a.error(`${root}/${privateOnly.personalEntity.personalEntityId}`, 404, 'NOT_FOUND', 'PUT', { subscribed: true });
    await toggle(true);
    assert.equal(await count(), 0);
    const first = await publish('one');
    const second = await publish('two');
    assert.equal(await count(), 2);
    assert.equal((await list())[0].latest?.contributionId, second.contributionId);
    const hints = async () => (await a.json<ListMyCollectionsResponse>(library)).items[0].pendingHints;
    const before = await hints();
    assert.ok(before.length);
    await toggle(true);
    assert.equal(await count(), 2);
    await read(first.contributionId);
    assert.equal(await count(), 1);
    assert.deepEqual(await hints(), before);
    await a.json(`/api/me/memories/${memory.memoryId}`);
    assert.equal(await count(), 1);
    const other = await b.json<EntityDetailResponse>('/api/entities/E18');
    await a.error(`${endpoint}/read`, 404, 'NOT_FOUND', 'POST', { contributionId: other.contributions[0].contributionId });
    await a.json(`${library}/${personalEntity.personalEntityId}`, 'PATCH', { collected: false });
    assert.equal(await count(), 1);
    await revoke(second.contributionId);
    assert.equal(await count(), 0);
    const third = await publish('three');
    await read(third.contributionId);
    await read(first.contributionId);
    assert.equal(await count(), 0);
    await toggle(false);
    assert.deepEqual(await list(), []);
    assert.deepEqual((await b.json<{items: ArchiveSubscription[]}>(root)).items, []);
  });
});
