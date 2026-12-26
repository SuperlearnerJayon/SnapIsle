import assert from 'node:assert/strict';
import type {
  CreateStickerRequest, EntityDetailResponse, ListMyCollectionsResponse, ListMyStickersResponse,
  MapResponse, SaveToIslandResponse, StickerResponse,
} from '../../../src/contracts/types';
import type { Browser } from '../support/browser';
import { orange } from '../support/photos';
import type { DemoServer } from '../support/server';
import type { ImageStub } from './upstream';

const create = '/api/ai/sticker';
const list = '/api/me/stickers';
const input: CreateStickerRequest = { entityId: 'E17', caption: '今天也要早睡', idempotencyKey: 'first' };

async function balance(user: Browser, available: number, frozen: number) {
  const { coinsAvailable, coinsFrozen } = await user.session();
  assert.deepEqual([coinsAvailable, coinsFrozen], [available, frozen]);
}

async function whileGenerating(user: Browser, stub: ImageStub, body: CreateStickerRequest, check: () => Promise<void>) {
  const gate = stub.holdNext();
  const pending = user.json<StickerResponse>(create, 'POST', body);
  try {
    await Promise.race([gate.entered, pending.then(() => assert.fail('生图桩尚未放行，请求已成功'))]);
    await check();
  } finally {
    gate.release();
    await Promise.allSettled([pending]);
  }
  return pending;
}

export async function verifySticker(server: DemoServer, stub: ImageStub) {
  const me = server.browser();
  const other = server.browser();
  const guest = server.browser();
  await guest.error(list, 401, 'UNAUTHORIZED');
  await guest.error(create, 401, 'UNAUTHORIZED', 'POST', input);
  await balance(me, 100, 0);
  await other.session();
  await me.error(create, 404, 'NOT_FOUND', 'POST', { ...input, entityId: 'missing', idempotencyKey: 'bad' });
  const saved = await me.json<SaveToIslandResponse>('/api/me/collections', 'POST', {
    intent: 'BRING_HOME', entityId: 'E17', privateName: '仅我可见的奶橘', note: '周三在实验室遇见',
    originalImageDataUrl: orange, idempotencyKey: 'photo',
    location: { source: 'GPS', lat: 31.23845, lng: 121.46789, zoneLabel: '私家阳台' },
  });
  const detail = () => other.json<EntityDetailResponse>('/api/entities/E17');
  const before = await detail();
  const publicMap = () => other.json<MapResponse>('/api/map?mode=PUBLIC');
  const beforeMap = await publicMap();
  assert.equal(stub.requests.length, 0);
  const sticker = await whileGenerating(me, stub, input, async () => {
    await balance(me, 90, 10);
    await me.error(create, 409, 'CONFLICT', 'POST', input);
    await balance(me, 90, 10);
    assert.deepEqual((await me.json<ListMyStickersResponse>(list)).items, []);
  });
  await balance(me, 90, 0);
  assert.ok(sticker.stickerId);
  assert.equal(sticker.entityId, input.entityId);
  assert.equal(sticker.caption, input.caption);
  assert.equal(sticker.scope, 'PRIVATE');
  assert.equal(sticker.coinsSpent, 10);
  assert.notEqual(sticker.media.originalUrl, sticker.media.thumbUrl);
  assert.notEqual(sticker.media.mediaId, saved.memory.media.mediaId);
  assert.deepEqual(await me.json<StickerResponse>(create, 'POST', input), sticker);
  for (const change of [{ caption: '换一句' }, { entityId: 'E18' }]) {
    await me.error(create, 409, 'CONFLICT', 'POST', { ...input, ...change });
  }
  assert.equal(stub.requests.length, 1);
  const { prompt } = JSON.parse(stub.requests[0]);
  for (const text of [before.entity.currentName, before.entity.summary, sticker.caption]) {
    assert.ok(prompt.includes(text), `生图提示缺少 ${text}`);
  }
  for (const text of [saved.personalEntity.privateName, saved.memory.note, saved.memory.media.mediaId,
    saved.memory.memoryId, saved.memory.ownerUserId, '私家阳台', '31.23845', '121.46789',
    orange.split(',')[1], 'data:image/']) {
    assert.ok(!stub.requests[0].includes(text), '生图请求混入私存数据');
  }
  const after = await detail();
  assert.equal(after.entity.publicPhotoCount, before.entity.publicPhotoCount);
  assert.deepEqual(after.entity.coverMedia, before.entity.coverMedia);
  assert.deepEqual(after.contributions, before.contributions);
  assert.ok(!JSON.stringify(after).includes(sticker.media.mediaId));
  assert.deepEqual(await publicMap(), beforeMap);
  const personalMap = await me.json<MapResponse>('/api/map?mode=PERSONAL');
  assert.deepEqual(personalMap.markers.map(marker => marker.photoMedia), [saved.memory.media]);
  const mine = await me.json<EntityDetailResponse>('/api/entities/E17');
  assert.deepEqual(mine.viewerPersonal?.memories, [saved.memory]);
  assert.deepEqual((await me.json<ListMyCollectionsResponse>('/api/me/collections')).items, [saved.personalEntity]);
  assert.deepEqual((await other.json<ListMyStickersResponse>(list)).items, []);
  const urls = [sticker.media.originalUrl, sticker.media.thumbUrl];
  const images = await Promise.all(urls.map(url => me.image(url)));
  for (const url of urls) {
    await other.error(url, 404, 'NOT_FOUND');
    await guest.error(url, 401, 'UNAUTHORIZED');
  }
  await server.stop();
  await server.start();
  assert.deepEqual((await me.json<ListMyStickersResponse>(list)).items, [sticker]);
  assert.deepEqual(await me.json<StickerResponse>(create, 'POST', input), sticker);
  await balance(me, 90, 0);
  assert.equal(stub.requests.length, 1);
  for (const [i, url] of urls.entries()) assert.deepEqual(await me.image(url), images[i]);
  const theirs = await other.json<StickerResponse>(create, 'POST', input);
  assert.notEqual(theirs.stickerId, sticker.stickerId);
  assert.deepEqual((await other.json<ListMyStickersResponse>(list)).items, [theirs]);
  await balance(other, 90, 0);
  assert.equal(stub.requests.length, 2);
}

export async function verifyOverspend(server: DemoServer, stub: ImageStub) {
  const me = server.browser();
  await balance(me, 100, 0);
  const start = stub.requests.length;
  const request = (n: number): CreateStickerRequest => ({ entityId: 'E17', idempotencyKey: `spend-${n}` });
  for (let i = 1; i <= 9; i++) await me.json(create, 'POST', request(i));
  await balance(me, 10, 0);
  await whileGenerating(me, stub, request(10), async () => {
    await balance(me, 0, 10);
    await me.error(create, 409, 'INSUFFICIENT_COINS', 'POST', request(11));
  });
  await me.error(create, 409, 'INSUFFICIENT_COINS', 'POST', request(12));
  await balance(me, 0, 0);
  assert.equal(stub.requests.length - start, 10);
  assert.equal((await me.json<ListMyStickersResponse>(list)).items.length, 10);
}

export async function verifyRefunds(server: DemoServer, stub: ImageStub) {
  const me = server.browser();
  await balance(me, 100, 0);
  for (const [mode, status, code] of [
    ['failure', 502, 'STICKER_FAILED'], ['quota', 503, 'STICKER_UNAVAILABLE'], ['timeout', 504, 'STICKER_TIMEOUT'],
    ['rate', 503, 'STICKER_UNAVAILABLE'], ['unavailable', 503, 'STICKER_UNAVAILABLE'],
  ] as const) {
    const body: CreateStickerRequest = { ...input, idempotencyKey: mode };
    const start = stub.requests.length;
    stub.use(mode);
    await me.error(create, status, code, 'POST', body);
    if (code === 'STICKER_UNAVAILABLE') {
      const replay = await me.send(create, 'POST', body);
      assert.equal((await replay.json()).details.reason,
        mode === 'quota' ? 'QUOTA' : mode === 'rate' ? 'RATE_LIMITED' : 'UPSTREAM');
    }
    await balance(me, 100, 0);
    stub.use('success');
    await me.error(create, status, code, 'POST', body);
    assert.equal(stub.requests.length - start, 1);
    await balance(me, 100, 0);
    assert.deepEqual((await me.json<ListMyStickersResponse>(list)).items, []);
  }
}
