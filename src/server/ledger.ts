import { randomUUID } from 'node:crypto';
import type { CoinLedgerEntry } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';

const ledgerColumns = `
  entryId TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(userId),
  businessRefId TEXT NOT NULL,
  idempotencyKey TEXT NOT NULL,
  reason TEXT NOT NULL,
  deltaAvailable INTEGER NOT NULL,
  deltaFrozen INTEGER NOT NULL,
  platformFee INTEGER NOT NULL DEFAULT 0,
  balanceAvailableAfter INTEGER NOT NULL,
  balanceFrozenAfter INTEGER NOT NULL,
  createdAt TEXT NOT NULL,
  UNIQUE(businessRefId, reason, userId)
`;

/** 与其余建表一起迁移，任何失败都会保留原表与余额。 */
export function migrateLedger(db: Store['db']): void {
  const columns = db.prepare<[], { name: string }>('PRAGMA table_info(coinLedger)').all();
  if (columns.length === 0) {
    db.exec(`CREATE TABLE coinLedger (${ledgerColumns})`);
  } else if (!columns.some(column => column.name === 'entryId')) {
    // 第一轮仅有注册送币，从原分录还原历史快照，不改 users 的当前余额。
    db.exec(`
      CREATE TABLE coinLedger_next (${ledgerColumns});
      INSERT INTO coinLedger_next (entryId, userId, businessRefId, idempotencyKey, reason,
        deltaAvailable, deltaFrozen, balanceAvailableAfter, balanceFrozenAfter, createdAt)
      SELECT 'legacy:' || idempotencyKey, userId, userId, idempotencyKey, reason, deltaAvailable, 0,
        sum(deltaAvailable) OVER (PARTITION BY userId ORDER BY createdAt, rowid), 0, createdAt
      FROM coinLedger;
      DROP TABLE coinLedger;
      ALTER TABLE coinLedger_next RENAME TO coinLedger;
    `);
  }
}

type Movement = Omit<CoinLedgerEntry, 'entryId' | 'platformFee' | 'balanceAvailableAfter' | 'balanceFrozenAfter'>;

/** 调用方在同一个事务中写业务状态和相关的全部分录。 */
export function moveCoins({ db }: Store, movement: Movement): void {
  const balances = db.prepare<Movement, Pick<CoinLedgerEntry, 'balanceAvailableAfter' | 'balanceFrozenAfter'>>(`
    UPDATE users SET coinsAvailable = coinsAvailable + @deltaAvailable, coinsFrozen = coinsFrozen + @deltaFrozen
    WHERE userId = @userId AND coinsAvailable + @deltaAvailable >= 0 AND coinsFrozen + @deltaFrozen >= 0
    RETURNING coinsAvailable AS balanceAvailableAfter, coinsFrozen AS balanceFrozenAfter
  `).get(movement);
  if (!balances) throw new DomainError('INSUFFICIENT_COINS', 'Coins 余额不足');
  db.prepare(`
    INSERT INTO coinLedger (entryId, userId, businessRefId, idempotencyKey, reason, deltaAvailable, deltaFrozen,
      balanceAvailableAfter, balanceFrozenAfter, createdAt)
    VALUES (@entryId, @userId, @businessRefId, @idempotencyKey, @reason, @deltaAvailable, @deltaFrozen,
      @balanceAvailableAfter, @balanceFrozenAfter, @createdAt)
  `).run({ ...movement, ...balances, entryId: randomUUID() });
}

export function grantSignupBonus(store: Store, userId: string, now: string): void {
  moveCoins(store, {
    userId, businessRefId: userId, idempotencyKey: `SIGNUP_BONUS:${userId}`, reason: 'SIGNUP_BONUS',
    deltaAvailable: 100, deltaFrozen: 0, createdAt: now,
  });
}
