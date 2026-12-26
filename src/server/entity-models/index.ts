import { randomUUID } from 'node:crypto';
import type { EntityModelResponse } from '@/contracts/types';
import type { Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { modelSettings } from './provider';
import { workerAvailable } from './health';

type ModelRow = Omit<EntityModelResponse, 'spec'> & { spec: string | null };

export function getModel(store: Store, entityId: string): EntityModelResponse {
  const { db } = store;
  const row = db.prepare<[string], ModelRow>(`
    SELECT e.entityId, COALESCE(m.status, 'IDLE') AS status, m.jobId, m.spec, m.errorCode
    FROM entities e LEFT JOIN entityModels m USING(entityId) WHERE e.entityId = ?`).get(entityId);
  if (!row) throw new DomainError('NOT_FOUND', '找不到这个公共档案');
  return { ...row, spec: row.spec === null ? null : JSON.parse(row.spec),
    ...(['PENDING', 'GENERATING'].includes(row.status) ? { workerAvailable: workerAvailable(store) } : {}),
  };
}

export function requestModel(store: Store, userId: string, entityId: string): EntityModelResponse {
  const { db } = store;
  return db.transaction(() => {
    const current = getModel(store, entityId);
    const allowed = db.prepare(`SELECT 1 FROM entities WHERE entityId = ? AND creatorUserId = ?
      UNION ALL SELECT 1 FROM personalEntities WHERE entityId = ? AND ownerUserId = ? AND collected = 1`)
      .get(entityId, userId, entityId, userId);
    if (!allowed) throw new DomainError('FORBIDDEN', '仅建档人或收藏者可以申请生成模型');
    if (current.status !== 'IDLE' && current.status !== 'FAILED') return current;

    const source = db.prepare<[string], { mediaId: string }>(
      'SELECT mediaId FROM publicReferences WHERE entityId = ?',
    ).get(entityId);
    if (!source) throw new DomainError('CONFLICT', '请先公开一张照片');
    try { modelSettings(process.env); }
    catch { throw new DomainError('MODEL_UNAVAILABLE', '建模服务尚未配置，本次未加入队列。可以继续使用照片外观。'); }
    db.prepare(`INSERT OR REPLACE INTO entityModels(entityId, jobId, mediaId, status)
      VALUES (?, ?, ?, 'PENDING')`).run(entityId, randomUUID(), source.mediaId);
    return getModel(store, entityId);
  }).immediate();
}
