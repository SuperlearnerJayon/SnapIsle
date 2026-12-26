export const actionSchema = `
  CREATE TABLE IF NOT EXISTS entity_actions (
    actionId TEXT PRIMARY KEY,
    entityId TEXT NOT NULL REFERENCES entities(entityId),
    creatorUserId TEXT NOT NULL REFERENCES users(userId),
    kind TEXT NOT NULL CHECK (kind IN ('WISH', 'FLASH_MEET', 'CROWDFUND')),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'PENDING_FULFILLMENT', 'CANCELLED')),
    coinAmount INTEGER NOT NULL CHECK (coinAmount >= 0),
    currentProgress INTEGER NOT NULL DEFAULT 0,
    targetThreshold INTEGER NOT NULL DEFAULT 0,
    expiresAt TEXT,
    createdAt TEXT NOT NULL,
    creationKey TEXT NOT NULL,
    cancellationKey TEXT,
    UNIQUE(creatorUserId, creationKey)
  );
  CREATE INDEX IF NOT EXISTS actions_entity ON entity_actions(entityId, createdAt);

  CREATE TABLE IF NOT EXISTS action_participants (
    participantId TEXT PRIMARY KEY,
    actionId TEXT NOT NULL REFERENCES entity_actions(actionId),
    userId TEXT NOT NULL REFERENCES users(userId),
    role TEXT NOT NULL CHECK (role IN ('CREATOR', 'RESPONDER', 'JOINER', 'BACKER')),
    coinsCommitted INTEGER NOT NULL DEFAULT 0 CHECK (coinsCommitted >= 0),
    createdAt TEXT NOT NULL,
    UNIQUE(actionId, userId)
  );
  CREATE INDEX IF NOT EXISTS participants_user ON action_participants(userId, actionId);

  CREATE TABLE IF NOT EXISTS action_replies (
    replyId TEXT PRIMARY KEY,
    actionId TEXT NOT NULL REFERENCES entity_actions(actionId),
    responderUserId TEXT NOT NULL REFERENCES users(userId),
    text TEXT NOT NULL,
    mediaId TEXT REFERENCES media(mediaId),
    accepted INTEGER NOT NULL DEFAULT 0 CHECK (accepted IN (0, 1)),
    createdAt TEXT NOT NULL,
    replyKey TEXT NOT NULL,
    UNIQUE(actionId, responderUserId, replyKey)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS action_accepted_reply ON action_replies(actionId) WHERE accepted = 1;
  CREATE UNIQUE INDEX IF NOT EXISTS action_reply_media ON action_replies(mediaId) WHERE mediaId IS NOT NULL;
`;
