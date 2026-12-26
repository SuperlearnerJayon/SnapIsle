import { randomUUID } from 'node:crypto';
import type {
  AcceptActionRequest, ActionReply, ActionView, CancelActionRequest, CoinLedgerReason,
  CreateActionRequest, EntityAction, ListActionsResponse, ReplyActionRequest,
} from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { moveCoins } from '@/server/ledger';
import { mediaUrls, prepareReplyImage, withSavedMedia } from '@/server/media';

const actionSelect = `
  SELECT a.actionId, a.entityId, a.kind, a.creatorUserId, u.nickname AS creatorNickname,
    a.title, a.description, a.status, a.coinAmount, a.currentProgress, a.targetThreshold, a.expiresAt, a.createdAt
  FROM entity_actions a JOIN users u ON u.userId = a.creatorUserId
`;

function requireEntity({ db }: Store, entityId: string): void {
  if (!db.prepare('SELECT 1 FROM entities WHERE entityId = ?').get(entityId)) {
    throw new DomainError('NOT_FOUND', '找不到这个公共档案');
  }
}

function getAction({ db }: Store, actionId: string): EntityAction {
  const action = db.prepare<[string], EntityAction>(`${actionSelect} WHERE a.actionId = ?`).get(actionId);
  if (!action) throw new DomainError('NOT_FOUND', '找不到这个行动');
  return action;
}

type ReplyRow = Omit<ActionReply, 'media' | 'accepted'> & { mediaId: string | null; accepted: number };

function view({ db }: Store, userId: string, action: EntityAction): ActionView {
  const replies = db.prepare<{ actionId: string; userId: string; creatorUserId: string }, ReplyRow>(`
    SELECT r.replyId, r.actionId, r.responderUserId, u.nickname AS responderNickname,
      r.text, r.mediaId, r.accepted, r.createdAt
    FROM action_replies r JOIN users u ON u.userId = r.responderUserId
    WHERE r.actionId = @actionId AND (@userId = @creatorUserId OR r.responderUserId = @userId)
    ORDER BY r.createdAt, r.rowid
  `).all({ actionId: action.actionId, userId, creatorUserId: action.creatorUserId }).map(({ mediaId, accepted, ...reply }) => ({
    ...reply, accepted: accepted === 1, media: mediaId ? mediaUrls(mediaId) : null,
  }));
  return { action, replies };
}

export function listEntityActions(store: Store, userId: string, entityId: string): ListActionsResponse {
  requireEntity(store, entityId);
  const actions = store.db.prepare<[string], EntityAction>(`
    ${actionSelect} WHERE a.entityId = ? ORDER BY a.createdAt DESC, a.rowid DESC
  `).all(entityId);
  return { items: actions.map(action => view(store, userId, action)) };
}

export function listMyActions(store: Store, userId: string): ListActionsResponse {
  const actions = store.db.prepare<[string], EntityAction>(`
    ${actionSelect} JOIN action_participants p ON p.actionId = a.actionId
    WHERE p.userId = ? ORDER BY a.createdAt DESC, a.rowid DESC
  `).all(userId);
  return { items: actions.map(action => view(store, userId, action)) };
}

function addParticipant(store: Store, actionId: string, userId: string, role: 'CREATOR' | 'RESPONDER', now: string) {
  store.db.prepare(`
    INSERT INTO action_participants (participantId, actionId, userId, role, createdAt) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(actionId, userId) DO NOTHING
  `).run(randomUUID(), actionId, userId, role, now);
}

type ActionMovement = Extract<CoinLedgerReason, 'ACTION_FREEZE' | 'ACTION_SETTLE' | 'ACTION_REFUND'>;

function recordCoins(
  store: Store, actionId: string, userId: string, reason: ActionMovement, idempotencyKey: string,
  deltaAvailable: number, deltaFrozen: number, now: string,
): void {
  if (deltaAvailable === 0 && deltaFrozen === 0) return;
  moveCoins(store, { userId, businessRefId: actionId, reason, idempotencyKey, deltaAvailable, deltaFrozen, createdAt: now });
}

export function createAction(store: Store, userId: string, input: CreateActionRequest): ActionView {
  const { db } = store;
  const { entityId, kind, title, description, coinAmount, idempotencyKey } = input;
  return db.transaction(() => {
    const existing = db.prepare<[string, string], EntityAction>(`
      ${actionSelect} WHERE a.creatorUserId = ? AND a.creationKey = ?
    `).get(userId, idempotencyKey);
    if (existing) return view(store, userId, existing);
    requireEntity(store, entityId);
    const actionId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO entity_actions (actionId, entityId, creatorUserId, kind, title, description,
        status, coinAmount, createdAt, creationKey)
      VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)
    `).run(actionId, entityId, userId, kind, title, description, coinAmount, now, idempotencyKey);
    recordCoins(store, actionId, userId, 'ACTION_FREEZE', idempotencyKey, -coinAmount, coinAmount, now);
    addParticipant(store, actionId, userId, 'CREATOR', now);
    return view(store, userId, getAction(store, actionId));
  }).immediate();
}

function requireActive(action: EntityAction): void {
  if (action.status !== 'OPEN' && action.status !== 'IN_PROGRESS') {
    throw new DomainError('INVALID_STATE_TRANSITION', '这个心愿已结束');
  }
}

function ownedAction(store: Store, userId: string, actionId: string): EntityAction {
  const action = getAction(store, actionId);
  if (action.creatorUserId !== userId) throw new DomainError('FORBIDDEN', '只有发起人可以操作');
  return action;
}

/** 图片解码前后都检查是否重试，以及是否仍能回信。 */
function previousReply(store: Store, userId: string, action: EntityAction, idempotencyKey: string): boolean {
  if (action.creatorUserId === userId) throw new DomainError('FORBIDDEN', '不能给自己的心愿回信');
  const existing = store.db.prepare('SELECT 1 FROM action_replies WHERE actionId = ? AND responderUserId = ? AND replyKey = ?')
    .get(action.actionId, userId, idempotencyKey);
  if (existing) return true;
  requireActive(action);
  return false;
}

export async function replyToAction(
  store: Store, userId: string, actionId: string, input: ReplyActionRequest,
): Promise<ActionView> {
  const { db } = store;
  const { text, imageDataUrl, idempotencyKey } = input;
  const action = getAction(store, actionId);
  if (previousReply(store, userId, action, idempotencyKey)) return view(store, userId, action);
  const photo = imageDataUrl ? await prepareReplyImage(imageDataUrl) : undefined;
  return withSavedMedia(store, photo, save => {
    const current = getAction(store, actionId);
    if (previousReply(store, userId, current, idempotencyKey)) return view(store, userId, current);
    const now = new Date().toISOString();
    const mediaId = save();
    db.prepare(`
      INSERT INTO action_replies (replyId, actionId, responderUserId, text, mediaId, createdAt, replyKey)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), actionId, userId, text ?? '', mediaId, now, idempotencyKey);
    addParticipant(store, actionId, userId, 'RESPONDER', now);
    db.prepare("UPDATE entity_actions SET status = 'IN_PROGRESS' WHERE actionId = ? AND status = 'OPEN'").run(actionId);
    return view(store, userId, getAction(store, actionId));
  });
}

export function acceptAction(store: Store, userId: string, actionId: string, input: AcceptActionRequest): ActionView {
  const { db } = store;
  const { replyId, idempotencyKey } = input;
  return db.transaction(() => {
    const action = ownedAction(store, userId, actionId);
    if (action.status === 'COMPLETED') {
      if (db.prepare('SELECT 1 FROM action_replies WHERE actionId = ? AND replyId = ? AND accepted = 1').get(actionId, replyId)) {
        return view(store, userId, action);
      }
      throw new DomainError('ALREADY_SETTLED', '这个心愿已验收');
    }
    requireActive(action);
    const reply = db.prepare<[string, string], { responderUserId: string }>(`
      SELECT responderUserId FROM action_replies WHERE actionId = ? AND replyId = ?
    `).get(actionId, replyId);
    if (!reply) throw new DomainError('NOT_FOUND', '找不到这条心愿回信');
    const now = new Date().toISOString();
    const { coinAmount } = action;
    recordCoins(store, actionId, userId, 'ACTION_SETTLE', idempotencyKey, 0, -coinAmount, now);
    recordCoins(store, actionId, reply.responderUserId, 'ACTION_SETTLE', idempotencyKey, coinAmount, 0, now);
    db.prepare('UPDATE action_replies SET accepted = 1 WHERE replyId = ?').run(replyId);
    db.prepare("UPDATE entity_actions SET status = 'COMPLETED' WHERE actionId = ?").run(actionId);
    return view(store, userId, getAction(store, actionId));
  }).immediate();
}

export function cancelAction(store: Store, userId: string, actionId: string, input: CancelActionRequest): ActionView {
  const { db } = store;
  const { idempotencyKey } = input;
  return db.transaction(() => {
    const action = ownedAction(store, userId, actionId);
    if (action.status === 'CANCELLED' && db.prepare(`
      SELECT 1 FROM entity_actions WHERE actionId = ? AND cancellationKey = ?
    `).get(actionId, idempotencyKey)) return view(store, userId, action);
    if (action.status === 'COMPLETED') throw new DomainError('ALREADY_SETTLED', '这个心愿已验收');
    requireActive(action);
    const { coinAmount } = action;
    recordCoins(store, actionId, userId, 'ACTION_REFUND', idempotencyKey, coinAmount, -coinAmount, new Date().toISOString());
    db.prepare("UPDATE entity_actions SET status = 'CANCELLED', cancellationKey = ? WHERE actionId = ?").run(idempotencyKey, actionId);
    return view(store, userId, getAction(store, actionId));
  }).immediate();
}
