import assert from 'node:assert/strict';
import type {
  AcceptActionRequest, ActionView, CancelActionRequest, CreateActionRequest,
  EntityDetailResponse, ListActionsResponse, ReplyActionRequest,
} from '../../../src/contracts/types';
import type { Browser } from '../support/browser';
import { orange } from '../support/photos';
import type { DemoServer } from '../support/server';

const actions = '/api/actions';
const archive = '/api/entities/E17';
const entity = `${archive}/actions`;
const mine = '/api/me/actions';

type Write = CreateActionRequest | ReplyActionRequest | AcceptActionRequest | CancelActionRequest;

function post(user: Browser, path: string, body: Write) {
  return user.json<ActionView>(path, 'POST', body);
}

async function conflict(user: Browser, path: string, body: Write) {
  const response = await user.send(path, 'POST', body);
  assert.equal(response.status, 409, `终态不允许再次操作：${path}`);
}

async function balance(user: Browser, available: number, frozen: number) {
  const { coinsAvailable, coinsFrozen } = await user.session();
  assert.deepEqual([coinsAvailable, coinsFrozen], [available, frozen], '可用余额与冻结余额');
}

async function findWish(user: Browser, path: string, id: string) {
  const { items } = await user.json<ListActionsResponse>(path);
  const matches = items.filter(view => view.action.actionId === id);
  assert.equal(matches.length, 1, `${path} 应恰好有一条心愿 ${id}`);
  return matches[0];
}

export async function verifyWishes(server: DemoServer) {
  const a = server.browser(), b = server.browser(), c = server.browser();
  const [owner, photographer, other] = await Promise.all([a.session(), b.session(), c.session()]);
  const request: CreateActionRequest = {
    entityId: 'E17', kind: 'WISH', title: '南门的纸箱还干吗？', description: '下雨了，想看看猫窝。',
    coinAmount: 20, idempotencyKey: 'rain',
  };
  const { action } = await post(a, actions, request);
  const id = action.actionId;
  assert.equal(action.creatorUserId, owner.userId);
  assert.equal(action.status, 'OPEN');
  assert.equal((await post(a, actions, request)).action.actionId, id, '重复发布应返回同一单');
  await balance(a, 99_980, 20);

  await a.error(actions, 409, 'INSUFFICIENT_COINS', 'POST', { ...request, coinAmount: 99_981, idempotencyKey: 'over' });
  assert.deepEqual((await a.json<ListActionsResponse>(mine)).items.map(v => v.action.actionId), [id]);
  await balance(a, 99_980, 20);

  const path = `${actions}/${id}`;
  const replies = `${path}/replies`;
  await a.error(replies, 403, 'FORBIDDEN', 'POST', { text: '自己回信', idempotencyKey: 'self' });
  const before = await c.json<EntityDetailResponse>(archive);
  const image = { imageDataUrl: orange, idempotencyKey: 'photo' };
  const first = await post(b, replies, image);
  assert.equal(first.action.status, 'IN_PROGRESS');
  const [photo] = first.replies;
  assert.equal(photo.responderUserId, photographer.userId);
  assert.equal(photo.text, '');
  assert.ok(photo.media);
  assert.deepEqual((await post(b, replies, image)).replies.map(r => r.replyId), [photo.replyId]);
  assert.deepEqual((await findWish(c, entity, id)).replies, [], '旁观者看不到回信');
  assert.deepEqual((await c.json<ListActionsResponse>(mine)).items, [], '浏览不算参与');
  const urls = [photo.media.originalUrl, photo.media.thumbUrl];
  async function checkPhotoAccess() {
    for (const url of urls) {
      await a.image(url);
      await b.image(url);
      await c.error(url, 404, 'NOT_FOUND');
    }
  }
  await checkPhotoAccess();

  const text = '刚路过，纸箱在屋檐下。';
  const second = await post(c, replies, { text, idempotencyKey: 'note' });
  assert.deepEqual(second.replies.map(r => r.text), [text], '丙只能看到自己的回信');
  const [note] = second.replies;
  assert.equal(note.responderUserId, other.userId);
  assert.deepEqual((await findWish(b, entity, id)).replies.map(r => r.replyId), [photo.replyId]);
  const inbox = await findWish(a, entity, id);
  assert.deepEqual(inbox.replies.map(r => r.replyId).sort(), [photo.replyId, note.replyId].sort());
  assert.equal(inbox.replies.find(r => r.replyId === photo.replyId)?.media?.mediaId, photo.media.mediaId);

  const accept = `${path}/accept`;
  const choice = { replyId: photo.replyId, idempotencyKey: 'pick' };
  await b.error(accept, 403, 'FORBIDDEN', 'POST', choice);
  await c.error(`${path}/cancel`, 403, 'FORBIDDEN', 'POST', { idempotencyKey: 'stop' });
  await balance(a, 99_980, 20);
  await balance(b, 100_000, 0);
  assert.equal((await post(a, accept, choice)).action.status, 'COMPLETED');
  await balance(a, 99_980, 0);
  await balance(b, 100_020, 0);
  const retry = await post(a, accept, { ...choice, idempotencyKey: 'retry' });
  assert.equal(retry.action.status, 'COMPLETED');
  await conflict(a, accept, { replyId: note.replyId, idempotencyKey: 'change' });
  await conflict(a, `${path}/cancel`, { idempotencyKey: 'late' });
  await balance(a, 99_980, 0);
  await balance(b, 100_020, 0);
  await balance(c, 100_000, 0);
  const done = await findWish(a, mine, id);
  assert.equal(done.action.status, 'COMPLETED');
  assert.deepEqual(done.replies.filter(r => r.accepted).map(r => r.replyId), [photo.replyId]);
  assert.equal((await findWish(b, mine, id)).action.status, 'COMPLETED');
  assert.deepEqual((await findWish(c, mine, id)).replies.map(r => r.replyId), [note.replyId]);
  await checkPhotoAccess();
  const after = await c.json<EntityDetailResponse>(archive);
  assert.equal(after.entity.publicPhotoCount, before.entity.publicPhotoCount, '验收不自动公开回图');

  // 丙用相同发布键独立发愿，收到回信后仍可取消，退款只发生一次。
  const next = await post(c, actions, { ...request, title: '猫咪回来了吗？' });
  const nextId = next.action.actionId;
  assert.notEqual(nextId, id);
  await balance(c, 99_980, 20);
  const nextPath = `${actions}/${nextId}`;
  const reply = await post(b, `${nextPath}/replies`, { text: '回来了。', idempotencyKey: 'back' });
  await c.error(`${nextPath}/accept`, 404, 'NOT_FOUND', 'POST', choice);
  await balance(c, 99_980, 20);
  const cancel = { idempotencyKey: 'refund' };
  assert.equal((await post(c, `${nextPath}/cancel`, cancel)).action.status, 'CANCELLED');
  await post(c, `${nextPath}/cancel`, cancel);
  await conflict(c, `${nextPath}/accept`, { replyId: reply.replies[0].replyId, idempotencyKey: 'late-pick' });
  await conflict(b, `${nextPath}/replies`, { text: '又出门了。', idempotencyKey: 'late-note' });
  await balance(c, 100_000, 0);
  await balance(b, 100_020, 0);
  for (const user of [b, c]) assert.equal((await findWish(user, mine, nextId)).action.status, 'CANCELLED');

  const free = await post(b, actions, { ...request, coinAmount: 0, idempotencyKey: 'free' });
  assert.equal(free.action.coinAmount, 0);
  const freePath = `${actions}/${free.action.actionId}`;
  const message = await post(c, `${freePath}/replies`, { text: '在树下。', idempotencyKey: 'free-note' });
  const accepted = await post(b, `${freePath}/accept`, {
    replyId: message.replies[0].replyId, idempotencyKey: 'free-accept',
  });
  assert.equal(accepted.action.status, 'COMPLETED');
  await balance(b, 100_020, 0);
  await balance(c, 100_000, 0);
}
