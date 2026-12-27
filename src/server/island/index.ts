import { checkPhoto } from '@/server/recognition/check-photo';
import { nearbyMeters, distanceMeters } from '@/contracts/nearby';
import { randomUUID } from 'node:crypto';
import type {
  EditPrivatePhoto, MemoryDetail, UpdateCollectionRequest, UpdateCollectionResponse,
  EntityDetailResponse, GeoPoint, GetMemoryResponse, IslandModelHint, IslandPlacement,
  CollectionPhoto, ListMyCollectionsResponse, ListMyMemoriesResponse, Memory, PersonalEntity, SaveToIslandRequest, SaveToIslandResponse,
} from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { mediaUrls, prepareImage, prepareImageBytes, readMedia, saveMedia, subjectThumbnail, withSavedMedia, type PreparedImage } from '@/server/media';
import { outline } from '@/server/media/outline';

export const islandSchema: string = `
  CREATE TABLE IF NOT EXISTS personalEntities (
    personalEntityId TEXT PRIMARY KEY,
    ownerUserId TEXT NOT NULL REFERENCES users(userId),
    entityId TEXT REFERENCES entities(entityId),
    privateName TEXT NOT NULL,
    primaryMemoryId TEXT REFERENCES memories(memoryId) DEFERRABLE INITIALLY DEFERRED,
    modelHint TEXT NOT NULL,
    collected INTEGER NOT NULL CHECK (collected IN (0, 1)),
    onIsland INTEGER NOT NULL CHECK (onIsland IN (0, 1) AND onIsland <= collected),
    slotIndex INTEGER NOT NULL,
    seenContributionRowId INTEGER NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    CHECK (primaryMemoryId IS NOT NULL OR entityId IS NOT NULL),
    UNIQUE (ownerUserId, entityId),
    UNIQUE (ownerUserId, slotIndex),
    UNIQUE (personalEntityId, ownerUserId)
  );
  CREATE TRIGGER IF NOT EXISTS immutableArchive BEFORE UPDATE OF entityId ON personalEntities
    WHEN NEW.entityId IS NOT OLD.entityId
    BEGIN SELECT RAISE(ABORT, '不可变更档案归属'); END;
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
  -- 首次保存的缩略图在文件中。后续更改与手记一起提交，永不覆盖原片。
  CREATE TABLE IF NOT EXISTS privatePreviews (
    mediaId TEXT PRIMARY KEY REFERENCES media(mediaId),
    outline TEXT, bytes BLOB, revision INTEGER NOT NULL DEFAULT 1
  );
`;

type CardRow = Omit<PersonalEntity, 'coverMedia' | 'placement' | 'pendingHints' | 'collected' | 'onIsland'> & {
  collected: 0 | 1;
  onIsland: 0 | 1;
  coverMediaId: string | null;
  coverRevision: number | null;
  slotIndex: number;
  newPhotoRowId: number | null;
  newPhotoAt: string | null;
};

// 按发布顺序标记已读，排除收藏前的种子照，同时能区分同一毫秒发布的照片。
const cards = `
  SELECT p.personalEntityId, p.ownerUserId, p.entityId, p.privateName, p.primaryMemoryId,
         COALESCE((SELECT status FROM collectionModels WHERE personalEntityId = p.personalEntityId), 'IDLE') AS modelStatus,
         p.modelHint, p.collected, p.onIsland, p.slotIndex, p.createdAt, p.updatedAt, COALESCE(m.mediaId, r.mediaId) AS coverMediaId,
         preview.revision AS coverRevision, e.currentName AS publicCurrentName, c.rowid AS newPhotoRowId, c.createdAt AS newPhotoAt
  FROM personalEntities p
  LEFT JOIN publicReferences r ON r.entityId=p.entityId AND p.primaryMemoryId IS NULL
  LEFT JOIN memories m ON m.memoryId = p.primaryMemoryId AND m.ownerUserId = p.ownerUserId
  LEFT JOIN privatePreviews preview ON preview.mediaId = m.mediaId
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
  const { collected, onIsland, coverMediaId, coverRevision, slotIndex, newPhotoRowId, newPhotoAt, ...card } = row;
  return {
    ...card,
    collected: collected === 1,
    onIsland: onIsland === 1 && card.modelStatus === 'READY',
    coverMedia: coverMediaId ? mediaUrls(coverMediaId, coverRevision) : null,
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
  const rows = store.db.prepare<[string], CardRow>(`${cards} AND p.collected = 1 ORDER BY p.slotIndex`).all(userId);
  // 只使用可撤回的公开副本。原片配最近一张，只有公共封面的配最早一张，不清除未读。
  const photos = store.db.prepare<[string], Omit<CollectionPhoto, 'media'> & { mediaId: string }>(`
    SELECT c.entityId, c.takenAt, u.nickname AS authorNickname, c.caption, c.mediaId
    FROM personalEntities p
    JOIN contributions c ON c.rowid = CASE WHEN p.primaryMemoryId IS NULL THEN (
      SELECT x.rowid FROM contributions x
      WHERE x.entityId = p.entityId AND x.authorUserId <> p.ownerUserId AND x.status = 'ACTIVE'
      ORDER BY x.takenAt, x.rowid LIMIT 1
    ) ELSE (
      SELECT x.rowid FROM contributions x
      WHERE x.entityId = p.entityId AND x.authorUserId <> p.ownerUserId AND x.status = 'ACTIVE'
      ORDER BY x.takenAt DESC, x.rowid DESC LIMIT 1
    ) END
    JOIN users u ON u.userId = c.authorUserId
    WHERE p.ownerUserId = ? AND p.collected = 1
  `).all(userId);
  return { items: rows.map(toCard),
    otherPhotos: photos.map(({ mediaId, ...photo }) => ({ ...photo, media: mediaUrls(mediaId) })),
  };
}

function ownedCard({ db }: Store, userId: string, personalEntityId: string): CardRow {
  const row = db.prepare<[string, string], CardRow>(`${cards} AND p.personalEntityId = ?`).get(userId, personalEntityId);
  if (!row) throw new DomainError('NOT_FOUND', '找不到这份收藏');
  return row;
}

export function updateCollection(
  store: Store, userId: string, personalEntityId: string, input: UpdateCollectionRequest,
): UpdateCollectionResponse {
  const { db } = store;
  return db.transaction(() => {
    const card = ownedCard(store, userId, personalEntityId);
    if (input.onIsland && card.modelStatus !== 'READY') {
      throw new DomainError('CONFLICT', '请先在实体档案生成 3D 模型。');
    }
    const privateName = input.privateName ?? card.privateName;
    const collected = Number(input.collected ?? (input.onIsland === true || card.collected === 1));
    const onIsland = Number(collected === 1 && (input.onIsland ?? card.onIsland === 1));
    if (privateName === card.privateName && collected === card.collected && onIsland === card.onIsland) {
      return { personalEntity: toCard(card) };
    }
    db.prepare(`UPDATE personalEntities SET privateName = ?, collected = ?, onIsland = ?, updatedAt = ?
      WHERE ownerUserId = ? AND personalEntityId = ?`)
      .run(privateName, collected, onIsland, new Date().toISOString(), userId, personalEntityId);
    return { personalEntity: toCard(ownedCard(store, userId, personalEntityId)) };
  }).immediate();
}

type MemoryRow = Omit<Memory, 'media' | 'location'> & { mediaId: string; revision: number | null; contour: string | null } & (
  GeoPoint | { lat: null; lng: null; zoneLabel: null; source: null }
);

const memories = `
  SELECT m.memoryId, m.personalEntityId, m.ownerUserId, p.entityId, m.mediaId,
         m.note, m.takenAt, m.createdAt, m.lat, m.lng, m.zoneLabel, m.source, preview.revision, preview.outline AS contour,
         (SELECT contributionId FROM contributions
          WHERE memoryId = m.memoryId AND authorUserId = m.ownerUserId AND status = 'ACTIVE'
          ORDER BY rowid DESC LIMIT 1) AS activeContributionId
  FROM memories m JOIN personalEntities p ON p.personalEntityId = m.personalEntityId
  LEFT JOIN privatePreviews preview ON preview.mediaId = m.mediaId
  WHERE m.ownerUserId = ?`;

function toMemory(row: MemoryRow): Memory {
  const { mediaId, revision, contour: _contour, lat, lng, zoneLabel, source, ...memory } = row;
  return {
    ...memory,
    media: mediaUrls(mediaId, revision),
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

export function memoryDetail(store: Store, userId: string, memoryId: string): MemoryDetail {
  const entry = getMemory(store, userId, memoryId);
  if (entry.personalEntity.entityId !== null) return entry;
  const photos = store.db.prepare<[string, string], MemoryRow>(`
    ${memories} AND m.personalEntityId = ? ORDER BY julianday(m.takenAt), m.rowid
  `).all(userId, entry.personalEntity.personalEntityId);
  return { ...entry, privatePhotos: photos.map(row => ({
    ...toMemory(row), ...(row.contour && { outline: outline.parse(JSON.parse(row.contour)) }),
  })) };
}

export async function updatePrivatePhoto(store: Store, userId: string, id: string, input: EditPrivatePhoto) {
  const { memory } = readEncounter(store, userId, id);
  if (memory.entityId !== null) throw new DomainError('NOT_FOUND', '找不到这张私人照片');
  const mediaId = memory.media.mediaId;
  let bytes: Buffer | undefined;
  if (input.outline !== undefined) {
    const original = readMedia(store, userId, mediaId, 'original').bytes;
    bytes = input.outline ? await subjectThumbnail(original, input.outline) : (await prepareImageBytes(original)).thumbnail;
  }
  return store.db.transaction(() => {
    if (bytes) {
      // 建模任务只读取封面。避免排队后变更已经确认的出站图片。
      const card = ownedCard(store, userId, memory.personalEntityId);
      if (id === card.primaryMemoryId && (card.modelStatus === 'PENDING' || card.modelStatus === 'GENERATING')) {
        throw new DomainError('CONFLICT', '正在用这张照片做造型，完成后再改轮廓。');
      }
      store.db.prepare(`INSERT INTO privatePreviews(mediaId, outline, bytes) VALUES (?, ?, ?)
        ON CONFLICT(mediaId) DO UPDATE SET bytes=excluded.bytes, outline=excluded.outline, revision=revision+1`)
        .run(mediaId, input.outline ? JSON.stringify(input.outline) : null, bytes);
    }
    store.db.prepare(`UPDATE memories SET note=COALESCE(?, note), takenAt=COALESCE(?, takenAt)
      WHERE memoryId=? AND ownerUserId=?`).run(input.note ?? null, input.takenAt ?? null, id, userId);
    store.db.prepare('UPDATE personalEntities SET updatedAt=? WHERE personalEntityId=? AND ownerUserId=?')
      .run(new Date().toISOString(), memory.personalEntityId, userId);
    return memoryDetail(store, userId, id);
  }).immediate();
}

export function listMemories({ db }: Store, userId: string): ListMyMemoriesResponse {
  return db.transaction(() => {
    const cardRows = db.prepare<[string], CardRow>(cards).all(userId);
    const byId = new Map(cardRows.map(row => [row.personalEntityId, toCard(row)]));
    const rows = db.prepare<[string], MemoryRow>(`${memories} ORDER BY m.rowid DESC`).all(userId);
    const items = rows.map(row => {
      const personalEntity = byId.get(row.personalEntityId);
      if (!personalEntity) throw new DomainError('INTERNAL_ERROR', '这次遇见缺少对应的个人条目');
      return { memory: toMemory(row), personalEntity };
    });
    return { items };
  })();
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

/** 只收藏公共档案，引用仍公开的封面。不会把别人的照片复制成自己的拍摄记录。 */
export function keepPublic(store: Store, userId: string, entityId: string): UpdateCollectionResponse {
  const { db } = store;
  return db.transaction(() => {
    if (!db.prepare('SELECT 1 FROM publicReferences WHERE entityId=?').get(entityId)) {
      throw new DomainError('NOT_FOUND', '这个档案还没有可收藏的公开照片。');
    }
    const id = saveCard(store, userId, { entityId, intent: 'BRING_HOME' }, null, new Date().toISOString());
    return { personalEntity: toCard(ownedCard(store, userId, id)) };
  }).immediate();
}

type CardInput = Pick<SaveToIslandRequest, 'entityId' | 'intent' | 'modelHint' | 'privateName' | 'location'>;
function saveCard(store: Store, userId: string, input: CardInput, memoryId: string | null, now: string) {
  const entity = input.entityId === null ? null : store.db
    .prepare<[string], { currentName: string; modelHint: IslandModelHint; lat: number; lng: number }>(
      'SELECT currentName, modelHint, lat, lng FROM entities WHERE entityId = ?',
    ).get(input.entityId);
  if (entity === undefined) throw new DomainError('NOT_FOUND', '找不到关联的公共档案');

  if (entity && input.location && distanceMeters(entity, input.location) > nearbyMeters) {
    throw new DomainError('VALIDATION_ERROR', '拍摄点离档案太远，请确认相遇地点。');
  }

  // 私人物件拥有独立身份；公共实体再遇保留已有私名、首张原片和槽位。
  const values = {
    personalEntityId: randomUUID(), ownerUserId: userId, entityId: input.entityId, memoryId, now,
    privateName: input.privateName ?? null, defaultName: entity?.currentName ?? '我的收藏',
    modelHint: input.modelHint ?? entity?.modelHint ?? 'object', broughtHome: Number(input.intent === 'BRING_HOME'),
  };
  const card = store.db.prepare<typeof values, { personalEntityId: string }>(`
    INSERT INTO personalEntities (
      personalEntityId, ownerUserId, entityId, privateName, primaryMemoryId, modelHint,
      collected, onIsland, slotIndex, seenContributionRowId, createdAt, updatedAt
    ) VALUES (
      @personalEntityId, @ownerUserId, @entityId, COALESCE(@privateName, @defaultName), @memoryId, @modelHint,
      @broughtHome, 0,
      (SELECT COALESCE(MAX(slotIndex), -1) + 1 FROM personalEntities WHERE ownerUserId = @ownerUserId),
      (SELECT COALESCE(MAX(rowid), 0) FROM contributions), @now, @now
    )
    ON CONFLICT(ownerUserId, entityId) DO UPDATE SET
      primaryMemoryId = COALESCE(primaryMemoryId, excluded.primaryMemoryId),
      collected = MAX(collected, excluded.collected),
      updatedAt = excluded.updatedAt
    RETURNING personalEntityId
  `).get(values);
  if (!card) throw new DomainError('INTERNAL_ERROR', '主收藏保存失败');
  return card.personalEntityId;
}

function savedMemoryId(store: Store, userId: string, input: SaveToIslandRequest): string | undefined {
  const row = store.db.prepare<[string, string], Pick<Memory, 'memoryId' | 'entityId' | 'personalEntityId'> & { primaryMemoryId: string }>(
    'SELECT memoryId, entityId, personalEntityId, primaryMemoryId FROM memories JOIN personalEntities USING(personalEntityId, ownerUserId) WHERE ownerUserId=? AND idempotencyKey=?',
  ).get(userId, input.idempotencyKey);
  const target = row && row.entityId === null && row.primaryMemoryId !== row.memoryId ? row.personalEntityId : undefined;
  if (row && (row.entityId !== input.entityId || target !== input.privateTarget)) {
    throw new DomainError('CONFLICT', '这次操作已经用于另一份档案。');
  }
  return row?.memoryId;
}

function savedResponse(store: Store, userId: string, memoryId: string): SaveToIslandResponse {
  const { memory, card } = readEncounter(store, userId, memoryId);
  return { personalEntity: toCard(card), memory, reusedPersonalEntity: card.primaryMemoryId !== memoryId };
}

/** 调用方持有同步写事务，且只在首次接受此操作时保存媒体。 */
function saveEncounter(
  store: Store, userId: string, input: SaveToIslandRequest, now: string, save: () => string,
): SaveToIslandResponse {
  const existing = savedMemoryId(store, userId, input);
  if (existing) return savedResponse(store, userId, existing);
  const memoryId = randomUUID();
  const personalEntityId = input.privateTarget ?? saveCard(store, userId, input, memoryId, now);
  if (input.privateTarget) {
    const result = store.db.prepare(`UPDATE personalEntities SET updatedAt=?, collected=MAX(collected, ?)
      WHERE personalEntityId=? AND ownerUserId=? AND entityId IS NULL`)
      .run(now, Number(input.intent === 'BRING_HOME'), personalEntityId, userId);
    if (!result.changes) throw new DomainError('NOT_FOUND', '找不到这份私人档案');
  }
  const mediaId = save();
  if (input.entityId === null && input.outline) {
    store.db.prepare('INSERT INTO privatePreviews(mediaId, outline) VALUES (?, ?)').run(mediaId, JSON.stringify(input.outline));
  }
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
  return savedResponse(store, userId, memoryId);
}

/** 建档时使用独立的内部幂等键，公开副本由档案模块创建。 */
export function savePrepared(
  store: Store, userId: string, input: SaveToIslandRequest, photo: PreparedImage, now: string,
): SaveToIslandResponse {
  return saveEncounter(store, userId, input, now, () => saveMedia(store, photo).mediaId);
}

export async function saveToIsland(
  store: Store, userId: string, input: SaveToIslandRequest,
): Promise<SaveToIslandResponse> {
  const existing = savedMemoryId(store, userId, input);
  if (existing) return savedResponse(store, userId, existing);
  if (input.privateTarget && ownedCard(store, userId, input.privateTarget).entityId !== null) {
    throw new DomainError('NOT_FOUND', '找不到这份私人档案');
  }
  const photo = await prepareImage(input.originalImageDataUrl, input.outline);
  const subject = await checkPhoto(photo.thumbnail, input.entityId === null ? 'private' : 'public', !!input.outline);
  const entry = input.entityId === null && !input.privateTarget && !input.privateName && subject ? { ...input, privateName: subject } : input;
  return withSavedMedia(store, photo, save => saveEncounter(store, userId, entry, new Date().toISOString(), () => {
    const mediaId = save();
    if (!mediaId) throw new DomainError('INTERNAL_ERROR', '相遇照片保存失败');
    return mediaId;
  }));
}
