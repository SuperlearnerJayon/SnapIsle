import { randomUUID } from 'node:crypto';
import type {
  Contribution, Memory, PublishContributionRequest, PublishContributionResponse, RevokeContributionResponse,
} from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { getMemory } from '@/server/island';
import { mediaUrls, publicCopy, readMedia, saveMedia, type PreparedImage } from '@/server/media';

type Row = Omit<Contribution, 'media'> & { mediaId: string };
const select = `SELECT c.contributionId, c.entityId, c.authorUserId, u.nickname AS authorNickname,
  c.mediaId, c.caption, c.takenAt, c.createdAt, c.status
  FROM contributions c JOIN users u ON u.userId = c.authorUserId`;

function toContribution({ mediaId, ...fields }: Row): Contribution {
  return { ...fields, media: mediaUrls(mediaId) };
}

export function activeContributions({ db }: Store, entityId: string): Contribution[] {
  return db.prepare<[string], Row>(`${select} WHERE c.entityId = ? AND c.status = 'ACTIVE'
    ORDER BY c.takenAt DESC, c.rowid DESC`).all(entityId).map(toContribution);
}

export function contributionById({ db }: Store, id: string): Contribution {
  const row = db.prepare<[string], Row>(`${select} WHERE c.contributionId = ?`).get(id);
  if (!row) throw new DomainError('NOT_FOUND', '找不到这条公开记录');
  return toContribution(row);
}

/** 调用方已在事务中，建档与后续公开共用同一写入口。 */
export function contribute(store: Store, memory: Memory, photo: PreparedImage, caption: string, now: string) {
  const { db } = store;
  const id = randomUUID();
  const { mediaId } = saveMedia(store, photo);
  db.prepare(`INSERT INTO contributions
    (contributionId, entityId, memoryId, authorUserId, mediaId, caption, takenAt, createdAt, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`).run(
    id, memory.entityId, memory.memoryId, memory.ownerUserId, mediaId, caption, memory.takenAt, now,
  );
  db.prepare('UPDATE entities SET updatedAt = ? WHERE entityId = ?').run(now, memory.entityId);
  return contributionById(store, id);
}

export async function publish(
  store: Store, userId: string, entityId: string, request: PublishContributionRequest,
): Promise<PublishContributionResponse> {
  const { memory } = getMemory(store, userId, request.memoryId);
  if (memory.entityId !== entityId) throw new DomainError('NOT_FOUND', '这段记忆不属于该档案');
  const mediaId = memory.media.mediaId;
  const { mime, bytes } = readMedia(store, userId, mediaId, 'original');
  const thumbnail = readMedia(store, userId, mediaId, 'thumb').bytes;
  const photo = await publicCopy({ mime, original: bytes, thumbnail });
  return store.db.transaction(() => {
    const { activeContributionId } = getMemory(store, userId, request.memoryId).memory;
    if (activeContributionId) throw new DomainError('CONFLICT', '这张照片已经公开');
    const contribution = contribute(store, memory, photo, request.caption ?? '', new Date().toISOString());
    return { contribution };
  }).immediate();
}

export function revoke({ db }: Store, userId: string, id: string): RevokeContributionResponse {
  return db.transaction(() => {
    const row = db.prepare<[string, string], { entityId: string }>(`
      UPDATE contributions SET status = 'REVOKED'
      WHERE contributionId = ? AND authorUserId = ? AND status = 'ACTIVE'
      RETURNING entityId`).get(id, userId);
    if (!row) throw new DomainError('NOT_FOUND', '找不到可撤回的公开记录');
    db.prepare('UPDATE entities SET updatedAt = ? WHERE entityId = ?').run(new Date().toISOString(), row.entityId);
    return { contributionId: id, status: 'REVOKED', memoryPreserved: true } as const;
  }).immediate();
}
