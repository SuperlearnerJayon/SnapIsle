export const stickerSchema = `
  CREATE TABLE IF NOT EXISTS stickers (
    stickerId TEXT PRIMARY KEY,
    ownerUserId TEXT NOT NULL REFERENCES users(userId),
    idempotencyKey TEXT NOT NULL,
    entityId TEXT NOT NULL REFERENCES entities(entityId),
    caption TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    mediaId TEXT UNIQUE REFERENCES media(mediaId),
    errorCode TEXT CHECK (errorCode IN ('STICKER_FAILED','STICKER_UNAVAILABLE','STICKER_TIMEOUT')),
    errorReason TEXT,
    CHECK (mediaId IS NULL OR errorCode IS NULL),
    UNIQUE (ownerUserId, idempotencyKey)
  );
  CREATE INDEX IF NOT EXISTS pendingStickerDeadline ON stickers(ownerUserId, expiresAt)
    WHERE mediaId IS NULL AND errorCode IS NULL;
`;
