import { randomUUID } from 'node:crypto';
import type { CreateStickerRequest, ListMyStickersResponse, StickerResponse } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { moveCoins } from '@/server/ledger';
import { mediaUrls, withSavedMedia } from '@/server/media';
import { generateSticker, stickerError, stickerTimeoutMs, type StickerFailure, type StickerSubject } from './model';

const price = 10;
type Sticker = Pick<StickerResponse, 'stickerId' | 'entityId' | 'caption' | 'createdAt'>;
type Saved = Sticker & { mediaId: string };
type Attempt = Sticker & { mediaId: string | null; errorCode: StickerFailure | null; errorReason: string | null };
type Reservation = { userId: string; businessRefId: string; idempotencyKey: string };

function toResponse({ stickerId, entityId, caption, createdAt, mediaId }: Saved): StickerResponse {
  return { stickerId, entityId, caption, createdAt, scope: 'PRIVATE', coinsSpent: price, media: mediaUrls(mediaId) };
}

// 调用方持有写事务；只有未结算的冻结可退款。
function refund(store: Store, ledger: Reservation, code: StickerFailure, reason?: string): void {
  const result = store.db.prepare(`UPDATE stickers SET errorCode = ?, errorReason = ? WHERE stickerId = ?
    AND mediaId IS NULL AND errorCode IS NULL`).run(code, reason ?? null, ledger.businessRefId);
  if (!result.changes) return;
  moveCoins(store, {
    ...ledger, reason: 'STICKER_REFUND', deltaAvailable: price, deltaFrozen: -price, createdAt: new Date().toISOString(),
  });
}

/** 在重试或刷新余额时回收进程中断后逾期的冻结；绝不重新生图。 */
export function recoverExpiredStickers(store: Store, userId: string): boolean {
  const { db } = store;
  return db.transaction(() => {
    const expired = db.prepare<[string, number], Reservation>(`
      SELECT ownerUserId AS userId, stickerId AS businessRefId, idempotencyKey FROM stickers
      WHERE ownerUserId = ? AND expiresAt <= ? AND mediaId IS NULL AND errorCode IS NULL
    `).all(userId, Date.now());
    for (const ledger of expired) refund(store, ledger, 'STICKER_TIMEOUT');
    return expired.length > 0;
  }).immediate();
}

export function listMyStickers({ db }: Store, userId: string): ListMyStickersResponse {
  const rows = db.prepare<[string], Saved>(`
    SELECT stickerId, entityId, caption, createdAt, mediaId FROM stickers
    WHERE ownerUserId = ? AND mediaId IS NOT NULL ORDER BY rowid DESC
  `).all(userId);
  return { items: rows.map(toResponse) };
}

// mediaId 与 errorCode 均为空表示已冻结；无论成功还是退款，同一键只进入一次终态。
function reserve(store: Store, userId: string, input: CreateStickerRequest) {
  const { db } = store;
  const { entityId, caption = '', idempotencyKey } = input;
  return db.transaction(() => {
    const prior = db.prepare<[string, string], Attempt>(`
      SELECT stickerId, entityId, caption, createdAt, mediaId, errorCode, errorReason FROM stickers
      WHERE ownerUserId = ? AND idempotencyKey = ?
    `).get(userId, idempotencyKey);
    if (prior) {
      if (prior.entityId !== entityId || prior.caption !== caption) throw new DomainError('CONFLICT', '同一键不能更换生图参数');
      if (prior.errorCode) throw stickerError(prior.errorCode, prior.errorReason);
      if (!prior.mediaId) throw new DomainError('CONFLICT', '贴纸正在生成中');
      return { replay: toResponse({ ...prior, mediaId: prior.mediaId }) };
    }
    const entity = db.prepare<[string], Omit<StickerSubject, 'caption'>>(
      'SELECT currentName, summary FROM entities WHERE entityId = ?',
    ).get(entityId);
    if (!entity) throw new DomainError('NOT_FOUND', '找不到这个公共档案');
    const now = Date.now();
    const sticker = { stickerId: randomUUID(), entityId, caption, createdAt: new Date(now).toISOString() };
    const expiresAt = now + stickerTimeoutMs(process.env) + 10_000; // 生图超时后预留媒体写入的宽限期。
    db.prepare(`INSERT INTO stickers (stickerId, ownerUserId, idempotencyKey, entityId, caption, createdAt, expiresAt)
      VALUES (@stickerId, @userId, @idempotencyKey, @entityId, @caption, @createdAt, @expiresAt)`)
      .run({ ...sticker, userId, idempotencyKey, expiresAt });
    const ledger = { userId, businessRefId: sticker.stickerId, idempotencyKey };
    moveCoins(store, {
      ...ledger, reason: 'STICKER_FREEZE', deltaAvailable: -price, deltaFrozen: price, createdAt: sticker.createdAt,
    });
    return { sticker, ledger, expiresAt, subject: { ...entity, caption } };
  }).immediate();
}

export async function createSticker(store: Store, userId: string, input: CreateStickerRequest): Promise<StickerResponse> {
  recoverExpiredStickers(store, userId);
  const reserved = reserve(store, userId, input);
  if (reserved.replay) return reserved.replay;
  const { sticker, ledger, subject, expiresAt } = reserved;
  try {
    const photo = await generateSticker(subject);
    return withSavedMedia(store, photo, save => {
      if (Date.now() >= expiresAt) throw stickerError('STICKER_TIMEOUT');
      const mediaId = save();
      if (!mediaId) throw stickerError('STICKER_FAILED');
      store.db.prepare('UPDATE stickers SET mediaId = ? WHERE stickerId = ?').run(mediaId, sticker.stickerId);
      moveCoins(store, {
        ...ledger, reason: 'STICKER_GENERATE', deltaAvailable: 0, deltaFrozen: -price, createdAt: new Date().toISOString(),
      });
      return toResponse({ ...sticker, mediaId });
    });
  } catch (error) {
    const code = error instanceof DomainError && (error.code === 'STICKER_TIMEOUT' || error.code === 'STICKER_UNAVAILABLE')
      ? error.code : 'STICKER_FAILED';
    const terminalCode = Date.now() >= expiresAt ? 'STICKER_TIMEOUT' : code;
    const reason = terminalCode === 'STICKER_UNAVAILABLE' && error instanceof DomainError
      && typeof error.details?.reason === 'string' ? error.details.reason : undefined;
    store.db.transaction(() => refund(store, ledger, terminalCode, reason)).immediate();
    throw stickerError(terminalCode, reason);
  }
}
