export const harborSchema = `
  CREATE TABLE IF NOT EXISTS closedIslands (
    owner TEXT PRIMARY KEY REFERENCES users(userId)
  );
  CREATE TABLE IF NOT EXISTS islandFollows (
    viewer TEXT NOT NULL REFERENCES users(userId),
    host TEXT NOT NULL REFERENCES users(userId),
    PRIMARY KEY(viewer,host), CHECK(viewer<>host)
  );
  CREATE TABLE IF NOT EXISTS modelAuthors (
    jobId TEXT PRIMARY KEY REFERENCES entityModels(jobId) ON DELETE CASCADE,
    creator TEXT NOT NULL REFERENCES users(userId),
    edition TEXT UNIQUE, publishedAt TEXT
  );
  CREATE VIEW IF NOT EXISTS publishedModels AS
    SELECT 'work:' || a.edition AS id, m.entityId, a.creator, a.publishedAt
    FROM modelAuthors a JOIN entityModels m USING(jobId) JOIN publicReferences r USING(entityId)
    WHERE a.edition IS NOT NULL AND m.status='READY' AND m.spec IS NOT NULL;
`;
