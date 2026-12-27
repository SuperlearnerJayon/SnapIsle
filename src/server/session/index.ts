import { randomUUID } from 'node:crypto';
import type { SessionResponse } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { grantSignupBonus } from '@/server/ledger';

export const sessionCookie = 'snapisle_session';

/** 只有已登录的账号会话能访问页面和业务接口。旧游客标识仅可用于注册时认领原记录。 */
export function findUser({ db }: Store, sessionId: string | undefined) {
  if (!sessionId) return;
  return db.prepare<[string], SessionResponse['user']>(`
    SELECT userId, nickname, avatarColor, coinsAvailable, coinsFrozen, createdAt, username,
      (SELECT '/api/portraits/' || portraitId FROM portraits WHERE owner = users.userId) AS avatarUrl
    FROM accountSessions AS s JOIN accounts USING (userId) JOIN users USING (userId)
    WHERE s.sessionId = ?
  `).get(sessionId);
}

export function requireUser(store: Store, sessionId: string | undefined) {
  const user = findUser(store, sessionId);
  if (!user) throw new DomainError('UNAUTHORIZED', '请先登录。');
  return user;
}

/** 注册事务内调用。访问页面、刷新会话、退出均不会创建用户或发放余额。 */
export function registerUser(store: Store, previous: string | undefined) {
  if (previous) {
    const existing = store.db.prepare<[string], { userId: string }>(`
      UPDATE users SET sessionId = NULL WHERE sessionId = ? AND userId NOT IN (SELECT userId FROM accounts)
      RETURNING userId`).get(previous);
    if (existing) return existing.userId;
  }
  const userId = randomUUID();
  const now = new Date().toISOString();
  store.db.prepare(`INSERT INTO users(userId, nickname, avatarColor, createdAt)
    VALUES (?, ?, ?, ?)`).run(userId, `岛民${userId.slice(0, 4)}`, '#64876A', now);
  grantSignupBonus(store, userId, now);
  return userId;
}
