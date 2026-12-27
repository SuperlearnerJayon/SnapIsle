import { randomUUID } from 'node:crypto';
import type { CreateMapShareRequest, MapShareResponse } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';

const shareTtlMs = 30 * 60 * 1000;

export function createMapShare(
  { db }: Store, userId: string, input: CreateMapShareRequest,
): MapShareResponse {
  const entityIds = JSON.stringify([...new Set(input.entityIds)]);
  return db.transaction(() => {
    const unowned = db.prepare(`
      SELECT 1 FROM json_each(?) selected
      WHERE NOT EXISTS (
        SELECT 1 FROM personalEntities p WHERE p.ownerUserId = ? AND p.entityId = selected.value AND p.collected = 1
      ) LIMIT 1
    `).get(entityIds, userId);
    if (unowned) throw new DomainError('VALIDATION_ERROR', 'entityIds 只能包含本人已收藏的公共实体');

    const shareCode = randomUUID();
    const expiresAt = Date.now() + shareTtlMs;
    db.prepare(`
      INSERT INTO mapShares (ownerUserId, shareCode, expiresAt, entityIds) VALUES (?, ?, ?, ?)
      ON CONFLICT (ownerUserId) DO UPDATE SET
        shareCode = excluded.shareCode, expiresAt = excluded.expiresAt, entityIds = excluded.entityIds
    `).run(userId, shareCode, expiresAt, entityIds);
    return { shareCode, expiresAt: new Date(expiresAt).toISOString() };
  }).immediate();
}

// 重新打开面板时只查询有效期，不返回分享码和选择范围。
export function mapShareExpiry({ db }: Store, userId: string): string | null {
  const row = db.prepare<[string, number], { expiresAt: number }>(
    'SELECT expiresAt FROM mapShares WHERE ownerUserId = ? AND expiresAt > ?',
  ).get(userId, Date.now());
  return row ? new Date(row.expiresAt).toISOString() : null;
}

export function revokeMapShare({ db }: Store, userId: string): void {
  db.prepare('DELETE FROM mapShares WHERE ownerUserId = ?').run(userId);
}

type Share = { ownerUserId: string; expiresAt: number; entityIds: string };

export function readMapShare({ db }: Store, userId: string, shareCode: string): Share {
  const share = db.prepare<[string], Share>(`
    SELECT ownerUserId, expiresAt, entityIds FROM mapShares WHERE shareCode = ?
  `).get(shareCode);
  if (!share || share.expiresAt <= Date.now()) {
    throw new DomainError('NOT_FOUND', '分享码不存在或已失效');
  }
  if (share.ownerUserId === userId) throw new DomainError('VALIDATION_ERROR', '不能使用自己的分享码');
  return share;
}
