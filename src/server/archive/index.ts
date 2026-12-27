import { checkPhoto } from '@/server/recognition/check-photo';
import { randomUUID } from 'node:crypto';
import type {
  CreatePublicEntityRequest, CreatePublicEntityResponse, Entity, EntityDetailResponse,
  UpdateQqGroupRequest, UpdateQqGroupResponse,
} from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { getMemory, getViewerPersonal, savePrepared } from '@/server/island';
import { mediaUrls, prepareImage, publicCopy } from '@/server/media';
import { getNaming, initializeName } from '@/server/naming';
import { listComments } from './comments';
import { activeContributions, contribute, contributionById } from './contributions';
import { checkSubject, searchKeywords } from './subject';

export { publish, revoke } from './contributions';

type ArchiveRow = Omit<Entity, 'coverMedia' | 'publicLocation'> &
  Entity['publicLocation'] & { mediaId: string | null };

function getEntity({ db }: Store, entityId: string): Entity {
  const row = db.prepare<[string], ArchiveRow>(`
    SELECT ec.*, e.createdAt, e.updatedAt, e.qqGroupNumber,
      COALESCE((SELECT status FROM entityModels WHERE entityId = e.entityId), 'IDLE') AS modelStatus,
      (SELECT count(*) FROM contributions WHERE entityId = e.entityId AND status = 'ACTIVE') AS publicPhotoCount,
      (SELECT count(*) FROM personalEntities WHERE entityId = e.entityId AND collected = 1) AS keeperCount
    FROM entityCovers ec JOIN entities e ON e.entityId = ec.entityId WHERE ec.entityId = ?`).get(entityId);
  if (!row) throw new DomainError('NOT_FOUND', '找不到这个公共档案');
  const { mediaId, lat, lng, zoneLabel, ...fields } = row;
  return {
    ...fields, publicLocation: { lat, lng, zoneLabel },
    coverMedia: mediaId ? mediaUrls(mediaId) : null,
  };
}

export function updateQqGroup(
  { db }: Store, userId: string, entityId: string, { qqGroupNumber }: UpdateQqGroupRequest,
): UpdateQqGroupResponse {
  const result = db.prepare(`UPDATE entities SET qqGroupNumber = ?, updatedAt = ?
    WHERE entityId = ? AND creatorUserId = ?`).run(qqGroupNumber, new Date().toISOString(), entityId, userId);
  if (!result.changes) {
    if (!db.prepare('SELECT 1 FROM entities WHERE entityId = ?').get(entityId)) {
      throw new DomainError('NOT_FOUND', '找不到这个公共档案');
    }
    throw new DomainError('FORBIDDEN', '仅建档人可修改 QQ 群号');
  }
  return { qqGroupNumber };
}

export function entityDetail(store: Store, userId: string, entityId: string): EntityDetailResponse {
  return {
    entity: getEntity(store, entityId),
    canEditQqGroup: !!store.db.prepare('SELECT 1 FROM entities WHERE entityId = ? AND creatorUserId = ?')
      .get(entityId, userId),
    ...getNaming(store, entityId, userId, new Date().toISOString()),
    contributions: activeContributions(store, entityId),
    viewerPersonal: getViewerPersonal(store, userId, entityId),
    comments: listComments(store, entityId),
  };
}

/** 重试返回首次建档的记录；即使首图已被撤回，也不重新公开。 */
function existingCreation(store: Store, userId: string, key: string): CreatePublicEntityResponse | undefined {
  const row = store.db.prepare<[string, string], { entityId: string; memoryId: string; contributionId: string }>(`
    SELECT e.entityId, c.memoryId, c.contributionId FROM entities e
    JOIN contributions c ON c.entityId = e.entityId
    WHERE e.creatorUserId = ? AND e.creationKey = ? ORDER BY c.rowid LIMIT 1`).get(userId, key);
  if (!row) return;
  return {
    entity: getEntity(store, row.entityId), ...getMemory(store, userId, row.memoryId),
    contribution: contributionById(store, row.contributionId),
  };
}

export async function createEntity(
  store: Store, userId: string, input: CreatePublicEntityRequest, entityId: string = randomUUID(),
): Promise<CreatePublicEntityResponse> {
  const { db } = store;
  const { initialPublicName: name, summary, location, idempotencyKey } = input;
  const existing = existingCreation(store, userId, idempotencyKey);
  if (existing) return existing;
  checkSubject(input);
  const photo = await prepareImage(input.originalImageDataUrl, input.outline);
  await checkPhoto(photo.thumbnail, 'public', !!input.outline);
  const copy = await publicCopy(photo);
  return db.transaction(() => {
    // 图片解码期间，同一个操作可能已经在另一个请求中完成。
    const retried = existingCreation(store, userId, idempotencyKey);
    if (retried) return retried;
    const now = new Date().toISOString();
    // 公共表只保存约百米粒度；本人拍摄点只写入私人记忆。
    db.prepare(`INSERT INTO entities
      (entityId, currentName, summary, modelHint, lat, lng, zoneLabel, createdAt, updatedAt, creatorUserId, creationKey)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      entityId, name, summary, input.modelHint ?? 'object', Number(location.lat.toFixed(3)),
      Number(location.lng.toFixed(3)), location.zoneLabel, now, now, userId, idempotencyKey,
    );
    db.prepare('INSERT INTO entitySearch(entityId, keywords) VALUES (?, ?)').run(entityId, searchKeywords(input));
    initializeName(store, entityId, name, now);
    const { personalEntity, memory } = savePrepared(store, userId, {
      ...input, entityId, intent: 'BRING_HOME', idempotencyKey: `create:${entityId}`,
    }, photo, now);
    const contribution = contribute(store, memory, copy, '', now);
    return {
      entity: getEntity(store, entityId), personalEntity, contribution,
      memory: { ...memory, activeContributionId: contribution.contributionId },
    };
  }).immediate();
}
