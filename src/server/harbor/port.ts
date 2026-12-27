import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import type { Harbor, Sailor, Statement } from '@/contracts/harbor';

const sailors = `SELECT u.userId, u.nickname, u.avatarColor,
  NOT EXISTS(SELECT 1 FROM closedIslands WHERE owner=u.userId) AS open,
  EXISTS(SELECT 1 FROM islandFollows WHERE viewer=? AND host=u.userId) AS following
  FROM users u`;
type Row = Omit<Sailor, 'open' | 'following'> & { open: number; following: number };
const profile = (row: Row): Sailor => ({ ...row, open: !!row.open, following: !!row.following });

export function sailor({ db }: Store, viewer: string, host: string) {
  const row = db.prepare<[string,string], Row>(`${sailors} WHERE u.userId=?`).get(viewer, host);
  if (!row) throw new DomainError('NOT_FOUND', '没有找到这位岛主');
  return profile(row);
}

export function harbor(store: Store, user: string): Harbor {
  const { db } = store;
  return {
    open: sailor(store, user, user).open,
    friends: db.prepare<[string,string], Row>(`${sailors} JOIN islandFollows f ON f.host=u.userId
      WHERE f.viewer=? ORDER BY f.rowid DESC`).all(user, user).map(profile),
    entries: db.prepare<[string], Statement>(`SELECT entryId, reason, deltaAvailable, deltaFrozen, createdAt
      FROM coinLedger WHERE userId=? ORDER BY rowid DESC`).all(user),
  };
}

export function setOpen(store: Store, user: string, open: boolean) {
  store.db.prepare(open ? 'DELETE FROM closedIslands WHERE owner=?' :
    'INSERT OR IGNORE INTO closedIslands(owner) VALUES (?)').run(user);
  return { open };
}

export function follow(store: Store, viewer: string, host: string, enabled: boolean) {
  if (viewer === host) throw new DomainError('VALIDATION_ERROR', '不能关注自己');
  return store.db.transaction(() => {
    sailor(store, viewer, host);
    store.db.prepare(enabled ? 'INSERT OR IGNORE INTO islandFollows(viewer,host) VALUES (?,?)' :
      'DELETE FROM islandFollows WHERE viewer=? AND host=?').run(viewer,host);
    return sailor(store, viewer, host);
  }).immediate();
}
