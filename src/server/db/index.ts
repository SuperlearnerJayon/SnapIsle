import { harborSchema } from '@/server/harbor/schema';
import { playSchema } from '@/server/play/schema';
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { entityModelSchema } from '@/server/entity-models/schema';
import { islandSchema } from '@/server/island';
import { namingSchema } from '@/server/naming';
import { archiveSchema, contributionSchema } from '@/server/archive/schema';
import { subscriptionSchema } from '@/server/archive/subscriptions';
import { actionSchema } from '@/server/actions/schema';
import { commentSchema } from '@/server/archive/comments';
import { ledgerSchema } from '@/server/ledger';
import { mapSchema } from '@/server/map/schema';
import { accountSchema } from '@/server/session/account';

export interface Store {
  db: Database.Database;
  uploadDir: string;
}

export function storagePaths() {
  // 早期库要求每份收藏都绑定原片。新库允许直接收藏公共档案，保留原有数据目录。
  return {
    dbPath: resolve(process.env.SNAPISLE_DB_PATH || '.local/live/snapisle.sqlite'),
    uploadDir: resolve(process.env.SNAPISLE_UPLOAD_DIR || '.local/live/uploads'),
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
      CREATE TABLE IF NOT EXISTS portraits (
        owner TEXT PRIMARY KEY REFERENCES users(userId), portraitId TEXT UNIQUE NOT NULL, image BLOB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS media (mediaId TEXT PRIMARY KEY, mime TEXT NOT NULL);
    `);
    db.exec(accountSchema);
    db.exec(archiveSchema);
    db.exec(islandSchema);
    db.exec(contributionSchema);
    db.exec(entityModelSchema);
    db.exec(subscriptionSchema);
    db.exec(namingSchema);
    // 已经投出的有效票保留原时间和归属，首次打开旧库时补上撤回标志。
    if (!db.prepare("SELECT 1 FROM pragma_table_info('nameVotes') WHERE name='active'").get()) {
      db.exec('ALTER TABLE nameVotes ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))');
    }
    db.exec(commentSchema);
    db.exec(actionSchema);
    db.exec(mapSchema);
    db.exec(playSchema);
    db.exec(harborSchema);
    db.exec(ledgerSchema);
  }).immediate();
  return { db, uploadDir };
}

// 按需打开，Next 构建和导入类型时不初始化演示库。
let store: Store | undefined;
export function getStore(): Store {
  return (store ??= openStore());
}
