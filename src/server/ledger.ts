import type { CoinLedgerReason } from '@/contracts/types';
import type { Store } from '@/server/db';

/** 仅在建号事务中调用。首轮只有注册送币。 */
export function grantSignupBonus({ db }: Store, userId: string, now: string): void {
  const reason: CoinLedgerReason = 'SIGNUP_BONUS';
  const amount = 100;
  db.prepare(`INSERT INTO coinLedger (userId, idempotencyKey, reason, deltaAvailable, createdAt)
              VALUES (?, ?, ?, ?, ?)`).run(userId, `${reason}:${userId}`, reason, amount, now);
  db.prepare('UPDATE users SET coinsAvailable = coinsAvailable + ? WHERE userId = ?').run(amount, userId);
}
