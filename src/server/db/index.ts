import { playSchema } from '@/server/play/schema';
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { entityModelSchema } from '@/server/entity-models/schema';
import { stickerSchema } from '@/server/stickers/schema';
import { islandSchema } from '@/server/island';
import { namingSchema } from '@/server/naming';
import { archiveSchema, contributionSchema } from '@/server/archive/schema';
import { subscriptionSchema } from '@/server/archive/subscriptions';
import { actionSchema } from '@/server/actions/schema';
import { commentSchema } from '@/server/archive/comments';
import { ledgerSchema } from '@/server/ledger';
import { mapSchema } from '@/server/map/schema';

export interface Store {
  db: Database.Database;
  uploadDir: string;
}

export function storagePaths() {
  return {
    dbPath: resolve(process.env.SNAPISLE_DB_PATH || '.local/snapisle.sqlite'),
    uploadDir: resolve(process.env.SNAPISLE_UPLOAD_DIR || '.local/uploads'),
  };
}

function openStore(): Store {
  const { dbPath, uploadDir } = storagePaths();
  mkdirSync(dirname(dbPath), { recursive: true });
  mkdirSync(uploadDir, { recursive: true, mode: 0o700 });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        userId TEXT PRIMARY KEY, sessionId TEXT UNIQUE, nickname TEXT NOT NULL,
        avatarColor TEXT NOT NULL, createdAt TEXT NOT NULL,
        coinsAvailable INTEGER NOT NULL DEFAULT 0 CHECK (coinsAvailable >= 0),
        coinsFrozen INTEGER NOT NULL DEFAULT 0 CHECK (coinsFrozen >= 0)
      );
      CREATE TABLE IF NOT EXISTS media (mediaId TEXT PRIMARY KEY, mime TEXT NOT NULL);
    `);
    db.exec(archiveSchema);
    db.exec(islandSchema);
    db.exec(stickerSchema);
    // Additive migration for existing demo stores; retain all media and ledger rows.
    const stickerColumns = db.prepare('PRAGMA table_info(stickers)').all() as { name: string }[];
    if (!stickerColumns.some(column => column.name === 'errorReason')) db.exec('ALTER TABLE stickers ADD COLUMN errorReason TEXT');
    db.exec(contributionSchema);
    db.exec(entityModelSchema);
    db.exec(subscriptionSchema);
    db.exec(namingSchema);
    db.exec(commentSchema);
    db.exec(actionSchema);
    db.exec(mapSchema);
    db.exec(playSchema);
    db.exec(ledgerSchema);
  }).immediate();
  return { db, uploadDir };
}

// 按需打开，Next 构建和导入类型时不初始化演示库。
let store: Store | undefined;
export function getStore(): Store {
  return (store ??= openStore());
}
