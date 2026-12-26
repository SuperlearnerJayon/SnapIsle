import type { ArchiveSubscription } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { contributionById } from './contributions';

export const subscriptionSchema = `
  CREATE TABLE IF NOT EXISTS archiveSubscriptions (
    userId TEXT NOT NULL REFERENCES users(userId),
    entityId TEXT NOT NULL REFERENCES entities(entityId),
    readThroughRowId INTEGER NOT NULL,
    PRIMARY KEY (userId, entityId)
  );
`;

type SubscriptionRow = Omit<ArchiveSubscription, 'latest'> & { latestId: string | null };
const laterPhoto = `c.entityId = s.entityId AND c.status = 'ACTIVE' AND c.authorUserId <> s.userId`;
const unreadCount = `(SELECT count(*) FROM contributions c
  WHERE ${laterPhoto} AND c.rowid > s.readThroughRowId)`;

export function listSubscriptions(store: Store, userId: string): { items: ArchiveSubscription[] } {
  const { db } = store;
  return db.transaction(() => {
    const rows = db.prepare<[string], SubscriptionRow>(`
      SELECT s.entityId, e.currentName, ${unreadCount} AS unreadCount, latest.contributionId AS latestId
      FROM archiveSubscriptions s JOIN entities e ON e.entityId = s.entityId
      LEFT JOIN contributions latest ON latest.rowid = (
        SELECT MAX(c.rowid) FROM contributions c WHERE ${laterPhoto}
      )
      WHERE s.userId = ? ORDER BY latest.rowid DESC, s.entityId`).all(userId);
    return {
      items: rows.map(({ latestId, ...item }) => ({
        ...item,
        latest: latestId === null ? null : contributionById(store, latestId),
      })),
    };
  })();
}

export function setSubscription({ db }: Store, userId: string, entityId: string, subscribed: boolean) {
  return db.transaction(() => {
    if (!db.prepare('SELECT 1 FROM entities WHERE entityId = ?').get(entityId))
      throw new DomainError('NOT_FOUND', '找不到这个公共档案');
    if (subscribed) {
      db.prepare(`INSERT INTO archiveSubscriptions (userId, entityId, readThroughRowId)
        SELECT ?, ?, COALESCE(MAX(rowid), 0) FROM contributions WHERE entityId = ?
        ON CONFLICT (userId, entityId) DO NOTHING`).run(userId, entityId, entityId);
    } else {
      db.prepare('DELETE FROM archiveSubscriptions WHERE userId = ? AND entityId = ?').run(userId, entityId);
    }
    return { subscribed };
  }).immediate();
}

export function readSubscription({ db }: Store, userId: string, entityId: string, contributionId: string) {
  return db.transaction(() => {
    // 只确认客户端已展示的贡献，不将同时抵达的新照片一起消掉。
    const updated = db.prepare(`UPDATE archiveSubscriptions AS s
      SET readThroughRowId = MAX(s.readThroughRowId, c.rowid) FROM contributions c
      WHERE s.userId = ? AND s.entityId = ? AND c.contributionId = ? AND ${laterPhoto}`)
      .run(userId, entityId, contributionId);
    if (!updated.changes) throw new DomainError('NOT_FOUND', '找不到可确认的公开更新');
    return db.prepare<[string, string], { unreadCount: number }>(`
      SELECT ${unreadCount} AS unreadCount FROM archiveSubscriptions s
      WHERE s.userId = ? AND s.entityId = ?`).get(userId, entityId)!;
  }).immediate();
}
