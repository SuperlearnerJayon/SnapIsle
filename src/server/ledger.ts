import { randomUUID } from 'node:crypto';
import type { CoinLedgerEntry } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';

export const ledgerSchema = `
  CREATE TABLE IF NOT EXISTS coinLedger (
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
  );
`;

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
    deltaAvailable: 100_000, deltaFrozen: 0, createdAt: now,
  });
}
