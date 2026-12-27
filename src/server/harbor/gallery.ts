import { randomUUID } from 'node:crypto';
import type { Creation, Islander, PublicPiece } from '@/contracts/harbor';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { mediaUrls } from '@/server/media';
import { getWorld } from '@/server/play/world';

type WorkRow = Islander & Omit<PublicPiece, 'cover'> & { mediaId: string; publishedAt: string | null; following: number };
export function creations(store: Store, user: string): Creation[] {
  const imports = new Set(getWorld(store,user).places.map(p => p.id));
  const rows = store.db.prepare<[string,string], WorkRow>(`
    SELECT u.userId, u.nickname, u.avatarColor, m.entityId, e.currentName AS title, r.mediaId, e.modelHint AS kind,
      COALESCE('work:' || a.edition, m.jobId) AS id, a.publishedAt,
      EXISTS(SELECT 1 FROM islandFollows WHERE viewer=? AND host=a.creator) AS following
    FROM modelAuthors a JOIN users u ON u.userId=a.creator JOIN entityModels m USING(jobId)
      JOIN entities e USING(entityId) JOIN publicReferences r USING(entityId)
    WHERE m.status='READY' AND m.spec IS NOT NULL AND (a.creator=? OR a.edition IS NOT NULL)
    ORDER BY a.publishedAt DESC, a.rowid DESC`).all(user, user);
  return rows.map(({ userId, nickname, avatarColor, mediaId, following, ...piece }) => ({
    ...piece, cover: mediaUrls(mediaId).thumbUrl, creator: { userId, nickname, avatarColor },
    mine: userId === user, following: !!following, imported: imports.has(piece.id),
  }));
}

export function publish(store: Store, user: string, entity: string, enabled: boolean) {
  // 撤下即失效，重新发布也不恢复此前导入的副本。
  const result = store.db.prepare(`UPDATE modelAuthors SET
    edition=CASE WHEN @enabled THEN COALESCE(edition,@edition) END,
    publishedAt=CASE WHEN @enabled THEN COALESCE(publishedAt,@now) END
    WHERE creator=@user AND jobId IN (SELECT jobId FROM entityModels JOIN publicReferences USING(entityId)
      WHERE entityId=@entity AND status='READY' AND spec IS NOT NULL)`).run({
    user, entity, enabled: Number(enabled), edition: randomUUID(), now: new Date().toISOString(),
  });
  if (!result.changes) throw new DomainError('FORBIDDEN', '只能发布自己发起并已完成的模型');
  return creations(store, user);
}
