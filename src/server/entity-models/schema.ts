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

  -- 撤图会删除任务，但在途请求仍占用并发名额，直到该次认领结束或过期。
  CREATE TABLE IF NOT EXISTS modelClaims (
    jobId TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, pid INTEGER NOT NULL, expiresAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS modelWorkers (
    workerId TEXT PRIMARY KEY, pid INTEGER NOT NULL, expiresAt INTEGER NOT NULL
  );
`;
