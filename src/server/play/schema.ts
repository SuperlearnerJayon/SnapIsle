export const playSchema = `
CREATE TABLE IF NOT EXISTS islandLayouts (
 owner TEXT PRIMARY KEY REFERENCES users(userId), version INTEGER NOT NULL, layout TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS flashMeets (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(userId),
 entityId TEXT NOT NULL REFERENCES entities(entityId), title TEXT NOT NULL, place TEXT NOT NULL,
 goal INTEGER NOT NULL, until INTEGER NOT NULL, cancelled INTEGER DEFAULT 0 NOT NULL,
 requestKey TEXT NOT NULL, UNIQUE(owner,requestKey)
);
CREATE INDEX IF NOT EXISTS flashByTime ON flashMeets(until,entityId);
CREATE TABLE IF NOT EXISTS flashMembers (
 meet TEXT NOT NULL REFERENCES flashMeets(id), user TEXT NOT NULL REFERENCES users(userId),
 PRIMARY KEY(meet,user)
);
`;
