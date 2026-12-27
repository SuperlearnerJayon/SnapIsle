export const entityModelSchema = `
  CREATE TABLE IF NOT EXISTS entityModels (
    entityId TEXT PRIMARY KEY REFERENCES entities(entityId),
    jobId TEXT UNIQUE NOT NULL,
    mediaId TEXT NOT NULL REFERENCES contributions(mediaId),
    status TEXT NOT NULL CHECK(status IN ('PENDING','GENERATING','READY','FAILED')),
    spec TEXT, errorCode TEXT
  );
  CREATE TRIGGER IF NOT EXISTS revokeEntityModel AFTER UPDATE OF status ON contributions
    WHEN NEW.status = 'REVOKED'
    BEGIN DELETE FROM entityModels WHERE mediaId = OLD.mediaId; END;

  CREATE TRIGGER IF NOT EXISTS removeIslandModel AFTER DELETE ON entityModels
    BEGIN UPDATE personalEntities SET onIsland = 0 WHERE entityId = OLD.entityId; END;

  CREATE TABLE IF NOT EXISTS privateModels (
    personalEntityId TEXT PRIMARY KEY REFERENCES personalEntities(personalEntityId),
    jobId TEXT UNIQUE NOT NULL,
    mediaId TEXT NOT NULL REFERENCES media(mediaId),
    status TEXT NOT NULL CHECK(status IN ('PENDING','GENERATING','READY','FAILED')),
    spec TEXT, errorCode TEXT
  );
  CREATE VIEW IF NOT EXISTS collectionModels AS
    SELECT p.personalEntityId, m.status FROM personalEntities p JOIN entityModels m USING(entityId)
      WHERE m.status <> 'READY' OR m.spec IS NOT NULL
    UNION ALL
    SELECT p.personalEntityId, m.status FROM personalEntities p JOIN privateModels m USING(personalEntityId)
      WHERE p.entityId IS NULL AND (m.status <> 'READY' OR m.spec IS NOT NULL);

  -- 仅工作进程使用，授权来源在发起请求前和写入结果前各检查一次。
  CREATE VIEW IF NOT EXISTS authorizedJobs AS
    SELECT m.jobId, m.mediaId, m.status, m.rowid AS sequence, 'entityModels' AS kind
    FROM entityModels m JOIN contributions c ON c.mediaId=m.mediaId AND c.entityId=m.entityId
    WHERE c.status='ACTIVE'
    UNION ALL
    SELECT j.jobId, j.mediaId, j.status, j.rowid, 'privateModels'
    FROM privateModels j JOIN personalEntities p USING(personalEntityId)
    JOIN memories m ON m.memoryId=p.primaryMemoryId AND m.ownerUserId=p.ownerUserId AND m.mediaId=j.mediaId
    WHERE p.entityId IS NULL;
  -- 撤图会删除任务，但在途请求仍占用并发名额，直到该次认领结束或过期。
  CREATE TABLE IF NOT EXISTS modelClaims (
    jobId TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, pid INTEGER NOT NULL, expiresAt INTEGER NOT NULL
  );
`;
