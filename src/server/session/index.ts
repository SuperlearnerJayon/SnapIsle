import { randomUUID } from 'node:crypto';
import type { User } from '@/contracts/types';
import type { Store } from '@/server/db';
import { grantSignupBonus } from '@/server/ledger';

export function findUser({ db }: Store, sessionId: string | undefined): User | undefined {
  if (!sessionId) return;
  return db.prepare<[string], User>(`
    SELECT userId, nickname, avatarColor, coinsAvailable, coinsFrozen, createdAt
    FROM users WHERE sessionId = ?`).get(sessionId);
}

export function enterIsland(store: Store, sessionId?: string) {
  const existing = findUser(store, sessionId);
  if (existing && sessionId) {
    return { user: existing, sessionId };
  }
  const token = randomUUID();
  const userId = randomUUID();
  const now = new Date().toISOString();
  return store.db.transaction(() => {
    store.db.prepare(`INSERT INTO users(userId, sessionId, nickname, avatarColor, createdAt)
      VALUES (?, ?, ?, ?, ?)`).run(userId, token, `岛民${userId.slice(0, 4)}`, '#64876A', now);
    grantSignupBonus(store, userId, now);
    return { user: findUser(store, token)!, sessionId: token };
  })();
}
