import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { AccountRequest } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { findUser, registerUser, requireUser } from './index';

export const accountSchema = `
  CREATE TABLE IF NOT EXISTS accounts (
    userId TEXT PRIMARY KEY REFERENCES users(userId),
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    salt BLOB NOT NULL, digest BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS accountSessions (
    sessionId TEXT PRIMARY KEY,
    userId TEXT NOT NULL REFERENCES accounts(userId)
  );
`;

const derive = promisify(scrypt);
type Account = { userId: string; salt: Buffer; digest: Buffer };

export function logout({ db }: Store, token: string | undefined) {
  if (token) db.prepare('DELETE FROM accountSessions WHERE sessionId = ?').run(token);
}

export async function signIn(store: Store, token: string | undefined, command: Exclude<AccountRequest, { action: 'logout' }>) {
  if (findUser(store, token)) throw new DomainError('CONFLICT', '已登录，请先退出当前账号。');
  const { db } = store;
  const { username, password, action } = command;
  const account = db.prepare<[string], Account>('SELECT userId, salt, digest FROM accounts WHERE username = ?').get(username);
  const salt = account?.salt ?? randomBytes(16);
  const digest = await derive(password, salt, 32) as Buffer;
  return db.transaction(() => {
    let userId: string;
    if (action === 'login') {
      if (!account || !timingSafeEqual(digest, account.digest)) {
        throw new DomainError('UNAUTHORIZED', '账号或密码不正确。');
      }
      userId = account.userId;
    } else {
      userId = registerUser(store, token);
      const added = db.prepare(`INSERT INTO accounts(userId, username, salt, digest)
        VALUES (?, ?, ?, ?) ON CONFLICT(username) DO NOTHING`).run(userId, username, salt, digest);
      if (!added.changes) throw new DomainError('CONFLICT', '这个账号已经有人用了，换一个试试。');
    }
    const sessionId = randomUUID();
    db.prepare('INSERT INTO accountSessions(sessionId, userId) VALUES (?, ?)').run(sessionId, userId);
    return { user: requireUser(store, sessionId), sessionId };
  }).immediate();
}
