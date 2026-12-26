export const mapSchema = `
  CREATE TABLE IF NOT EXISTS mapShares (
    ownerUserId TEXT PRIMARY KEY REFERENCES users(userId),
    shareCode TEXT NOT NULL UNIQUE,
    expiresAt INTEGER NOT NULL,
    entityIds TEXT NOT NULL
  );
`;
