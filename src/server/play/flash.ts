import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import type { FlashCommand, FlashMeet } from '@/contracts/flash';
const id = z.string().min(1).max(100);
export const command = z.union([
  z.object({
    op: z.literal('create'),
    entityId: id,
    title: z.string().trim().min(1).max(48),
    place: z.string().trim().min(1).max(60),
    goal: z.number().int().min(2).max(30),
    minutes: z.number().int().min(5).max(180),
    key: id,
  }),
  z.object({ op: z.enum(['join', 'leave', 'cancel']), id }),
]);
type Row = Omit<FlashMeet, 'joined' | 'mine' | 'state'> & {
  owner: string;
  cancelled: number;
  joined: number;
};
const query = `SELECT f.id,f.entityId,f.title,f.place,f.goal,f.until,f.owner,f.cancelled,
 (SELECT COUNT(*) FROM flashMembers WHERE meet=f.id) AS count,
 EXISTS(SELECT 1 FROM flashMembers WHERE meet=f.id AND user=?) AS joined
 FROM flashMeets f JOIN publicReferences e ON e.entityId=f.entityId `;
function view(row: Row, user: string, now: number): FlashMeet {
  const { owner, cancelled, joined, ...data } = row;
  return {
    ...data,
    mine: owner === user,
    joined: !!joined,
    state: cancelled ? 'CANCELLED' : row.until <= now ? 'EXPIRED' : row.count >= row.goal ? 'READY' : 'OPEN',
  };
}
export function listFlash({ db }: Store, user: string, entity: string | null) {
  const now = Date.now();
  const rows = db
    .prepare(
      query +
        `WHERE (? IS NULL OR f.entityId=?) AND
 ((f.until>? AND f.cancelled=0) OR (joined=1 AND f.until>?))
 ORDER BY f.cancelled, f.until<=?, f.until`,
    )
    .all(user, entity, entity, now, now - 3600000, now) as Row[];
  return rows.map((r) => view(r, user, now));
}
export function updateFlash({ db }: Store, user: string, cmd: FlashCommand) {
  return db
    .transaction(() => {
      const now = Date.now();
      const read = (id: string) => {
        const row = db.prepare(query + 'WHERE f.id=?').get(user, id) as Row | undefined;
        if (!row) throw new DomainError('NOT_FOUND', '找不到闪聚或实体已下线');
        return view(row, user, now);
      };
      const join = db.prepare('INSERT OR IGNORE INTO flashMembers(meet,user) VALUES (?,?)');
      if (cmd.op === 'create') {
        const existing = db
          .prepare('SELECT id FROM flashMeets WHERE owner=? AND requestKey=?')
          .get(user, cmd.key) as { id: string } | undefined;
        if (existing) return read(existing.id);
        if (!db.prepare('SELECT 1 FROM publicReferences WHERE entityId=?').get(cmd.entityId))
          throw new DomainError('NOT_FOUND', '仅有公开照片的实体可发起闪聚');
        if (
          db
            .prepare('SELECT 1 FROM flashMeets WHERE owner=? AND entityId=? AND until>? AND cancelled=0')
            .get(user, cmd.entityId, now)
        )
          throw new DomainError('CONFLICT', '你在这里已有一场闪聚');
        const id = randomUUID();
        db.prepare(
          'INSERT INTO flashMeets(id,owner,entityId,title,place,goal,until,requestKey) VALUES(?,?,?,?,?,?,?,?)',
        ).run(id, user, cmd.entityId, cmd.title, cmd.place, cmd.goal, now + cmd.minutes * 60000, cmd.key);
        join.run(id, user);
        return read(id);
      }
      const meet = read(cmd.id);
      if (cmd.op === 'cancel' && !meet.mine) throw new DomainError('FORBIDDEN', '只有发起人可以取消');
      if (cmd.op === 'cancel' && meet.state === 'CANCELLED') return meet;
      if (meet.state === 'EXPIRED' || meet.state === 'CANCELLED')
        throw new DomainError('INVALID_STATE_TRANSITION', '这场闪聚已经结束');
      if (cmd.op === 'cancel') db.prepare('UPDATE flashMeets SET cancelled=1 WHERE id=?').run(cmd.id);
      if (cmd.op === 'join') join.run(cmd.id, user);
      if (cmd.op === 'leave') {
        if (meet.mine) throw new DomainError('INVALID_STATE_TRANSITION', '发起人请使用取消闪聚');
        db.prepare('DELETE FROM flashMembers WHERE meet=? AND user=?').run(cmd.id, user);
      }
      return read(cmd.id);
    })
    .immediate();
}
