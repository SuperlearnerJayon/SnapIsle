import { visualFeatureSchema } from '@/server/recognition/features';

export const archiveSchema = `
  CREATE TABLE IF NOT EXISTS entities (
    entityId TEXT PRIMARY KEY, currentName TEXT NOT NULL, summary TEXT NOT NULL,
    modelHint TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, zoneLabel TEXT NOT NULL,
    qqGroupNumber TEXT,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    creatorUserId TEXT NOT NULL REFERENCES users(userId), creationKey TEXT NOT NULL,
    UNIQUE (creatorUserId, creationKey)
  );
  CREATE VIRTUAL TABLE IF NOT EXISTS entitySearch USING fts5(entityId UNINDEXED, keywords);
`;

/** 封面只由有效贡献决定；详情、识图和岛上访客共享同一选择规则。 */
export const contributionSchema = `
  CREATE TABLE IF NOT EXISTS contributions (
    contributionId TEXT PRIMARY KEY, entityId TEXT NOT NULL REFERENCES entities(entityId),
    memoryId TEXT NOT NULL REFERENCES memories(memoryId), authorUserId TEXT NOT NULL REFERENCES users(userId),
    mediaId TEXT NOT NULL UNIQUE REFERENCES media(mediaId), caption TEXT NOT NULL,
    takenAt TEXT NOT NULL, createdAt TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('ACTIVE','REVOKED'))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS activeMemory ON contributions(memoryId) WHERE status = 'ACTIVE';
  CREATE INDEX IF NOT EXISTS entityPhotos ON contributions(entityId, status, takenAt DESC);
  CREATE VIEW IF NOT EXISTS entityCovers AS
    SELECT e.entityId, e.currentName, e.summary, e.lat, e.lng, e.zoneLabel,
      (SELECT c.mediaId FROM contributions c WHERE c.entityId = e.entityId AND c.status = 'ACTIVE'
       ORDER BY c.takenAt DESC, c.rowid DESC LIMIT 1) AS mediaId
    FROM entities e;
  CREATE VIEW IF NOT EXISTS publicReferences AS SELECT * FROM entityCovers WHERE mediaId IS NOT NULL;
  ${visualFeatureSchema}
`;
