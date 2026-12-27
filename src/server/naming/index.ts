import { randomUUID } from 'node:crypto';
import type {
  EntityDetailResponse,
  EntityName,
  NameCrownHistoryEntry,
  VoteEntityNameRequest,
  VoteEntityNameResponse,
} from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { calculatePopularity } from '@/server/popularity';

export const namingSchema: string = `
  CREATE TABLE IF NOT EXISTS entityNames (
    nameId TEXT PRIMARY KEY,
    entityId TEXT NOT NULL REFERENCES entities(entityId),
    name TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    totalLikes INTEGER NOT NULL DEFAULT 0,
    UNIQUE (entityId, name),
    UNIQUE (entityId, nameId)
  );
  CREATE TABLE IF NOT EXISTS nameVotes (
    entityId TEXT NOT NULL,
    userId TEXT NOT NULL REFERENCES users(userId),
    nameId TEXT NOT NULL,
    votedAt TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    PRIMARY KEY (entityId, userId),
    FOREIGN KEY (entityId, nameId) REFERENCES entityNames(entityId, nameId)
  );
  CREATE TABLE IF NOT EXISTS nameCrowns (
    crownId INTEGER PRIMARY KEY,
    entityId TEXT NOT NULL,
    nameId TEXT NOT NULL,
    crownedAt TEXT NOT NULL,
    FOREIGN KEY (entityId, nameId) REFERENCES entityNames(entityId, nameId)
  );
  CREATE INDEX IF NOT EXISTS nameCrownsByEntity ON nameCrowns(entityId, crownId);
`;

function addName({ db }: Store, entityId: string, name: string, now: string): string {
  const nameId = randomUUID();
  db.prepare('INSERT INTO entityNames (entityId, nameId, name, createdAt) VALUES (?, ?, ?, ?)')
    .run(entityId, nameId, name, now);
  return nameId;
}

function recordCrown({ db }: Store, entityId: string, nameId: string, now: string): void {
  db.prepare('INSERT INTO nameCrowns (entityId, nameId, crownedAt) VALUES (?, ?, ?)')
    .run(entityId, nameId, now);
}

/** 在建档事务内调用，初始大名直接登顶，不代建档人投票。 */
export function initializeName(store: Store, entityId: string, name: string, now: string): void {
  const nameId = addName(store, entityId, name, now);
  recordCrown(store, entityId, nameId, now);
}

function readCurrentName({ db }: Store, entityId: string): string {
  const entity = db.prepare<[string], { currentName: string }>(
    'SELECT currentName FROM entities WHERE entityId = ?',
  ).get(entityId);
  if (!entity) throw new DomainError('NOT_FOUND', '公共档案不存在');
  return entity.currentName;
}

type NameRow = Pick<EntityName, 'nameId' | 'name' | 'createdAt' | 'totalLikes'>;
type RankedName = Omit<EntityName, 'crownedAt'>;

function rankNames(
  { db }: Store, entityId: string, userId: string, currentName: string, now: string,
): RankedName[] {
  const rows = db.prepare<[string], NameRow>(`
    SELECT nameId, name, createdAt, totalLikes FROM entityNames
    WHERE entityId = ? ORDER BY createdAt, rowid
  `).all(entityId);
  const candidates = rows.map(row => ({ ...row, votes: new Array<string>() }));
  const byId = new Map(candidates.map(n => [n.nameId, n]));
  const votes = db.prepare<[string], { nameId: string; userId: string; votedAt: string }>(
    'SELECT nameId, userId, votedAt FROM nameVotes WHERE entityId = ? AND active = 1',
  ).all(entityId);
  for (const vote of votes) byId.get(vote.nameId)!.votes.push(vote.votedAt);

  const previousId = rows.find(n => n.name === currentName)?.nameId ?? null;
  const viewerChoice = votes.find(v => v.userId === userId)?.nameId;
  const { currentNameId, scores } = calculatePopularity(candidates, previousId, now);
  return rows.map(row => ({
    ...row,
    entityId,
    popularityScore: scores[row.nameId],
    isCurrentTitle: row.nameId === currentNameId,
    viewerVoted: row.nameId === viewerChoice,
  })).sort((a, b) => Number(b.isCurrentTitle) - Number(a.isCurrentTitle) || b.popularityScore - a.popularityScore);
}

const week = 7 * 24 * 60 * 60 * 1000;

/** 撤回只取消热度，不抹掉最近一次投票的时间。 */
function ballot({ db }: Store, entityId: string, userId: string, now: string) {
  const row = db.prepare<[string, string], { nameId: string; votedAt: string; active: number }>(
    'SELECT nameId, votedAt, active FROM nameVotes WHERE entityId = ? AND userId = ?',
  ).get(entityId, userId);
  const until = row ? Date.parse(row.votedAt) + week : 0;
  return {
    choice: row?.active ? row.nameId : null,
    nextVoteAt: until > Date.parse(now) ? new Date(until).toISOString() : null,
  };
}

type Naming = Pick<EntityDetailResponse, 'names' | 'crownHistory' | 'nextVoteAt'>;

function withHistory({ db }: Store, entityId: string, ranked: RankedName[], nextVoteAt: string | null): Naming {
  // 每次只追加登顶事件。用下一次登顶时间结束上一任，同一毫秒内也保留顺序。
  const crownHistory = db.prepare<[string], NameCrownHistoryEntry>(`
    SELECT c.nameId, n.name, c.crownedAt,
           LEAD(c.crownedAt) OVER (ORDER BY c.crownId) AS supersededAt
    FROM nameCrowns c JOIN entityNames n ON n.nameId = c.nameId
    WHERE c.entityId = ? ORDER BY c.crownId
  `).all(entityId);
  const lastCrown = new Map(crownHistory.map(c => [c.nameId, c.crownedAt]));
  const names = ranked.map(n => ({ ...n, crownedAt: lastCrown.get(n.nameId) ?? null }));
  return { names, crownHistory, nextVoteAt };
}

export function getNaming(store: Store, entityId: string, userId: string, now: string): Naming {
  const currentName = readCurrentName(store, entityId);
  return withHistory(store, entityId, rankNames(store, entityId, userId, currentName, now),
    ballot(store, entityId, userId, now).nextVoteAt);
}

function resolveNameId(
  store: Store, entityId: string, input: VoteEntityNameRequest, now: string,
): string | null {
  if (input.newName != null) {
    const existing = store.db.prepare<[string, string], { nameId: string }>(
      'SELECT nameId FROM entityNames WHERE entityId = ? AND name = ?',
    ).get(entityId, input.newName);
    return existing?.nameId ?? addName(store, entityId, input.newName, now);
  }
  if (input.nameId != null && !store.db.prepare(
    'SELECT 1 FROM entityNames WHERE entityId = ? AND nameId = ?',
  ).get(entityId, input.nameId)) {
    throw new DomainError('NOT_FOUND', '该档案中没有这个名字');
  }
  return input.nameId ?? null;
}

export function vote(
  store: Store, userId: string, entityId: string, input: VoteEntityNameRequest,
): VoteEntityNameResponse {
  const { db } = store;
  return db.transaction(() => {
    const now = new Date().toISOString();
    const previousName = readCurrentName(store, entityId);
    const { choice, nextVoteAt } = ballot(store, entityId, userId, now);
    const nameId = resolveNameId(store, entityId, input, now);
    if (nameId === null) {
      db.prepare('UPDATE nameVotes SET active = 0 WHERE entityId = ? AND userId = ?').run(entityId, userId);
    } else if (nextVoteAt) {
      // 同名重送按幂等成功处理；其他名字（含新提名）随事务一起回滚。
      if (nameId !== choice) {
        throw new DomainError('VOTE_COOLDOWN', '每个档案每 7 天可投一次，撤回后也需要等到下次。', { nextVoteAt });
      }
    } else {
      db.prepare(`
        INSERT INTO nameVotes (entityId, userId, nameId, votedAt) VALUES (?, ?, ?, ?)
        ON CONFLICT (entityId, userId) DO UPDATE SET nameId = excluded.nameId, votedAt = excluded.votedAt, active = 1
      `).run(entityId, userId, nameId, now);
      db.prepare('UPDATE entityNames SET totalLikes = totalLikes + 1 WHERE nameId = ?').run(nameId);
    }

    const ranked = rankNames(store, entityId, userId, previousName, now);
    const winner = ranked[0];
    if (winner.name !== previousName) {
      recordCrown(store, entityId, winner.nameId, now);
      db.prepare('UPDATE entities SET currentName = ?, updatedAt = ? WHERE entityId = ?')
        .run(winner.name, now, entityId);
    }
    return { entityId, currentName: winner.name,
      ...withHistory(store, entityId, ranked, ballot(store, entityId, userId, now).nextVoteAt) };
  }).immediate();
}
