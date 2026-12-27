import { randomUUID } from 'node:crypto';
import type { PrivateModelResponse } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { requireModelQueue } from './mode';

type Row = Omit<PrivateModelResponse, 'spec'> & { spec: string | null; mediaId: string };

// 数据源和任务都绑定本人的私人物件，永远不使用公共建模与作品发布表。
export function privateModel({ db }: Store, user: string, id: string, start: boolean): PrivateModelResponse {
  const read = () => {
    const row = db.prepare<[string, string], Row>(`
      SELECT p.personalEntityId, m.mediaId, COALESCE(job.status,'IDLE') AS status, job.jobId, job.spec, job.errorCode
      FROM personalEntities p JOIN memories m ON m.memoryId=p.primaryMemoryId AND m.ownerUserId=p.ownerUserId
      LEFT JOIN privateModels job ON job.personalEntityId=p.personalEntityId
      WHERE p.ownerUserId=? AND p.personalEntityId=? AND p.entityId IS NULL`).get(user, id);
    if (!row) throw new DomainError('NOT_FOUND', '找不到这份私人档案');
    return row;
  };
  const result = (row: Row): PrivateModelResponse => ({
    personalEntityId: id, status: row.status, jobId: row.jobId, errorCode: row.errorCode,
    spec: row.spec === null ? null : JSON.parse(row.spec),
  });
  if (!start) return result(read());
  return db.transaction(() => {
    const row = read();
    if (row.status !== 'IDLE' && row.status !== 'FAILED') return result(row);
    requireModelQueue();
    db.prepare(`INSERT OR REPLACE INTO privateModels(personalEntityId,jobId,mediaId,status)
      VALUES (?,?,?,'PENDING')`).run(id, randomUUID(), row.mediaId);
    return result(read());
  }).immediate();
}
