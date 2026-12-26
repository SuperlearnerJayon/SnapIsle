import { randomUUID } from 'node:crypto';
import type {
  LinkCollectionRequest, LinkCollectionResponse, UpdateCollectionRequest, UpdateCollectionResponse,
  EntityDetailResponse, GeoPoint, GetMemoryResponse, IslandModelHint, IslandPlacement,
  ListMyCollectionsResponse, Memory, PersonalEntity, SaveToIslandRequest, SaveToIslandResponse,
} from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { mediaUrls, prepareImage, saveMedia, type PreparedImage } from '@/server/media';

export const islandSchema: string = `
  CREATE TABLE IF NOT EXISTS personalEntities (
    personalEntityId TEXT PRIMARY KEY,
    ownerUserId TEXT NOT NULL REFERENCES users(userId),
    entityId TEXT REFERENCES entities(entityId),
    privateName TEXT NOT NULL,
    primaryMemoryId TEXT NOT NULL REFERENCES memories(memoryId) DEFERRABLE INITIALLY DEFERRED,
    modelHint TEXT NOT NULL,
    slotIndex INTEGER NOT NULL,
    seenContributionRowId INTEGER NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    UNIQUE (ownerUserId, entityId),
    UNIQUE (ownerUserId, slotIndex),
    UNIQUE (personalEntityId, ownerUserId)
  );
  CREATE TABLE IF NOT EXISTS memories (
    memoryId TEXT PRIMARY KEY,
    personalEntityId TEXT NOT NULL,
    ownerUserId TEXT NOT NULL,
    mediaId TEXT NOT NULL REFERENCES media(mediaId),
    note TEXT NOT NULL,
    takenAt TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    lat REAL, lng REAL, zoneLabel TEXT, source TEXT,
    idempotencyKey TEXT NOT NULL,
    FOREIGN KEY (personalEntityId, ownerUserId) REFERENCES personalEntities(personalEntityId, ownerUserId),
    UNIQUE (ownerUserId, idempotencyKey)
  );
  CREATE INDEX IF NOT EXISTS memoriesByMedia ON memories(mediaId, ownerUserId);
  CREATE INDEX IF NOT EXISTS memoriesByCollection ON memories(personalEntityId);
`;

type CardRow = Omit<PersonalEntity, 'coverMedia' | 'placement' | 'pendingHints'> & {
  coverMediaId: string;
  slotIndex: number;
  newPhotoRowId: number | null;
  newPhotoAt: string | null;
};

// 按发布顺序标记已读，排除收藏前的种子照，同时能区分同一毫秒发布的照片。
const cards = `
  SELECT p.personalEntityId, p.ownerUserId, p.entityId, p.privateName, p.primaryMemoryId,
         COALESCE((SELECT status FROM entityModels WHERE entityId = p.entityId), 'IDLE') AS modelStatus,
         p.modelHint, p.slotIndex, p.createdAt, p.updatedAt, m.mediaId AS coverMediaId,
         e.currentName AS publicCurrentName, c.rowid AS newPhotoRowId, c.createdAt AS newPhotoAt
  FROM personalEntities p
  JOIN memories m ON m.memoryId = p.primaryMemoryId AND m.ownerUserId = p.ownerUserId
  LEFT JOIN entities e ON e.entityId = p.entityId
  LEFT JOIN contributions c ON c.rowid = (
    SELECT MAX(rowid) FROM contributions
    WHERE entityId = p.entityId AND authorUserId <> p.ownerUserId AND status = 'ACTIVE'
      AND rowid > p.seenContributionRowId
  )
  WHERE p.ownerUserId = ?`;

function placement(slotIndex: number): IslandPlacement {
  // 固定槽位沿黄金角展开，重拍或刷新不会挪动已有收藏。
  const angle = slotIndex * Math.PI * (3 - Math.sqrt(5));
  const radius = Math.sqrt(slotIndex + 1);
  return { slotIndex, x: radius * Math.cos(angle), z: radius * Math.sin(angle), rotationY: -angle };
}

function toCard(row: CardRow): PersonalEntity {
  const { coverMediaId, slotIndex, newPhotoRowId, newPhotoAt, ...card } = row;
  return {
    ...card,
    coverMedia: mediaUrls(coverMediaId),
    placement: placement(slotIndex),
    pendingHints: newPhotoRowId === null || newPhotoAt === null ? [] : [
      { kind: 'NEW_PUBLIC_PHOTO', label: '有人分享了它的新照片', createdAt: newPhotoAt },
    ],
  };
}

// 仅打开原片或公共档案时消除该收藏的提示，列表刷新、私存和幂等重试都保留提示。
function openCard(store: Store, row: CardRow): PersonalEntity {
  if (row.newPhotoRowId !== null) {
    store.db.prepare(`
      UPDATE personalEntities SET seenContributionRowId = MAX(seenContributionRowId, ?)
      WHERE ownerUserId = ? AND personalEntityId = ?
    `).run(row.newPhotoRowId, row.ownerUserId, row.personalEntityId);
  }
  return { ...toCard(row), pendingHints: [] };
}

export function listCollections(store: Store, userId: string): ListMyCollectionsResponse {
  const rows = store.db.prepare<[string], CardRow>(`${cards} ORDER BY p.slotIndex`).all(userId);
  return { items: rows.map(toCard), guestVisitor: null };
}

function ownedCard({ db }: Store, userId: string, personalEntityId: string): CardRow {
  const row = db.prepare<[string, string], CardRow>(`${cards} AND p.personalEntityId = ?`).get(userId, personalEntityId);
  if (!row) throw new DomainError('NOT_FOUND', '找不到这份收藏');
  return row;
}

export function updateCollection(
  store: Store, userId: string, personalEntityId: string, { privateName }: UpdateCollectionRequest,
): UpdateCollectionResponse {
  const { db } = store;
  return db.transaction(() => {
    const card = ownedCard(store, userId, personalEntityId);
    if (privateName === card.privateName) return { personalEntity: toCard(card) };
    db.prepare(`UPDATE personalEntities SET privateName = ?, updatedAt = ?
      WHERE ownerUserId = ? AND personalEntityId = ?`).run(privateName, new Date().toISOString(), userId, personalEntityId);
    return { personalEntity: toCard(ownedCard(store, userId, personalEntityId)) };
  }).immediate();
}

export function linkCollection(
  store: Store, userId: string, personalEntityId: string, { entityId }: LinkCollectionRequest,
): LinkCollectionResponse {
  const { db } = store;
  return db.transaction(() => {
    const card = ownedCard(store, userId, personalEntityId);
    // 关联只能从空值设为一个固定目标，因此同目标的重试不需要另存请求键。
    if (card.entityId === entityId) return { personalEntity: toCard(card) };
    if (!db.prepare('SELECT 1 FROM entities WHERE entityId = ?').get(entityId)) {
      throw new DomainError('NOT_FOUND', '找不到关联的公共档案');
    }
    const existing = db.prepare<[string, string], Pick<CardRow, 'personalEntityId'>>(`
      SELECT personalEntityId FROM personalEntities WHERE ownerUserId = ? AND entityId = ?
    `).get(userId, entityId);
    if (existing) {
      throw new DomainError('CONFLICT', '这个档案已有主收藏', { existingPersonalEntityId: existing.personalEntityId });
    }
    if (card.entityId !== null) throw new DomainError('CONFLICT', '已关联的收藏不能换绑');
    db.prepare(`UPDATE personalEntities SET entityId = ?, updatedAt = ?,
      seenContributionRowId = (SELECT COALESCE(MAX(rowid), 0) FROM contributions)
      WHERE ownerUserId = ? AND personalEntityId = ?`).run(entityId, new Date().toISOString(), userId, personalEntityId);
    return { personalEntity: toCard(ownedCard(store, userId, personalEntityId)) };
  }).immediate();
}

type MemoryRow = Omit<Memory, 'media' | 'location'> & { mediaId: string } & (
  GeoPoint | { lat: null; lng: null; zoneLabel: null; source: null }
);

const memories = `
  SELECT m.memoryId, m.personalEntityId, m.ownerUserId, p.entityId, m.mediaId,
         m.note, m.takenAt, m.createdAt, m.lat, m.lng, m.zoneLabel, m.source,
         (SELECT contributionId FROM contributions
          WHERE memoryId = m.memoryId AND authorUserId = m.ownerUserId AND status = 'ACTIVE'
          ORDER BY rowid DESC LIMIT 1) AS activeContributionId
  FROM memories m JOIN personalEntities p ON p.personalEntityId = m.personalEntityId
  WHERE m.ownerUserId = ?`;

function toMemory(row: MemoryRow): Memory {
  const { mediaId, lat, lng, zoneLabel, source, ...memory } = row;
  return {
    ...memory,
    media: mediaUrls(mediaId),
    location: source === null ? null : { lat, lng, zoneLabel, source },
  };
}

function readEncounter(store: Store, userId: string, memoryId: string) {
  const row = store.db.prepare<[string, string], MemoryRow>(`${memories} AND m.memoryId = ?`)
    .get(userId, memoryId);
  if (!row) throw new DomainError('NOT_FOUND', '找不到这次遇见');
  const card = store.db.prepare<[string, string], CardRow>(`${cards} AND p.personalEntityId = ?`)
    .get(userId, row.personalEntityId);
  if (!card) throw new DomainError('INTERNAL_ERROR', '这次遇见缺少对应的主收藏');
  return { memory: toMemory(row), card };
}

export function getMemory(store: Store, userId: string, memoryId: string): GetMemoryResponse {
  const { memory, card } = readEncounter(store, userId, memoryId);
  return { memory, personalEntity: openCard(store, card) };
}

export function getViewerPersonal(
  store: Store, userId: string, entityId: string,
): EntityDetailResponse['viewerPersonal'] {
  const card = store.db.prepare<[string, string], CardRow>(`${cards} AND p.entityId = ?`)
    .get(userId, entityId);
  if (!card) return null;
  const rows = store.db.prepare<[string, string], MemoryRow>(`
    ${memories} AND m.personalEntityId = ? ORDER BY julianday(m.takenAt) DESC, m.rowid DESC
  `).all(userId, card.personalEntityId);
  return { personalEntity: openCard(store, card), memories: rows.map(toMemory) };
}

function saveCard(store: Store, userId: string, input: SaveToIslandRequest, memoryId: string, now: string) {
  const entity = input.entityId === null ? null : store.db
    .prepare<[string], { currentName: string; modelHint: IslandModelHint }>(
      'SELECT currentName, modelHint FROM entities WHERE entityId = ?',
    ).get(input.entityId);
  if (entity === undefined) throw new DomainError('NOT_FOUND', '找不到关联的公共档案');

  // SQLite 唯一约束允许多个 NULL：未关联时每张照片单独上岛，已关联时保留首张原片和槽位。
  const values = {
    personalEntityId: randomUUID(), ownerUserId: userId, entityId: input.entityId, memoryId, now,
    privateName: input.privateName ?? null, defaultName: entity?.currentName ?? '我的收藏',
    modelHint: input.modelHint ?? entity?.modelHint ?? 'object',
  };
  const card = store.db.prepare<typeof values, { personalEntityId: string }>(`
    INSERT INTO personalEntities (
      personalEntityId, ownerUserId, entityId, privateName, primaryMemoryId, modelHint,
      slotIndex, seenContributionRowId, createdAt, updatedAt
    ) VALUES (
      @personalEntityId, @ownerUserId, @entityId, COALESCE(@privateName, @defaultName), @memoryId, @modelHint,
      (SELECT COALESCE(MAX(slotIndex), -1) + 1 FROM personalEntities WHERE ownerUserId = @ownerUserId),
      (SELECT COALESCE(MAX(rowid), 0) FROM contributions), @now, @now
    )
    ON CONFLICT(ownerUserId, entityId) DO UPDATE SET
      privateName = COALESCE(@privateName, privateName), updatedAt = excluded.updatedAt
    RETURNING personalEntityId
  `).get(values);
  if (!card) throw new DomainError('INTERNAL_ERROR', '主收藏保存失败');
  return card.personalEntityId;
}

/** 调用方持有同步写事务。建档时传独立的内部幂等键，公开副本由档案模块创建。 */
export function savePrepared(
  store: Store, userId: string, input: SaveToIslandRequest, photo: PreparedImage, now: string,
): SaveToIslandResponse {
  const existing = store.db.prepare<[string, string], { memoryId: string }>(`
    SELECT memoryId FROM memories WHERE ownerUserId = ? AND idempotencyKey = ?
  `).get(userId, input.idempotencyKey);
  const memoryId = existing?.memoryId ?? randomUUID();
  if (!existing) {
    const personalEntityId = saveCard(store, userId, input, memoryId, now);
    const { mediaId } = saveMedia(store, photo);
    const { location } = input;
    store.db.prepare(`
      INSERT INTO memories (memoryId, personalEntityId, ownerUserId, mediaId, note, takenAt,
                            createdAt, lat, lng, zoneLabel, source, idempotencyKey)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      memoryId, personalEntityId, userId, mediaId, input.note ?? '', input.takenAt ?? now, now,
      location?.lat ?? null, location?.lng ?? null, location?.zoneLabel ?? null,
      location?.source ?? null, input.idempotencyKey,
    );
  }
  const { memory, card } = readEncounter(store, userId, memoryId);
  return { personalEntity: toCard(card), memory, reusedPersonalEntity: card.primaryMemoryId !== memoryId };
}

export async function saveToIsland(
  store: Store, userId: string, input: SaveToIslandRequest,
): Promise<SaveToIslandResponse> {
  const photo = await prepareImage(input.originalImageDataUrl);
  return store.db.transaction(() => savePrepared(store, userId, input, photo, new Date().toISOString())).immediate();
}
