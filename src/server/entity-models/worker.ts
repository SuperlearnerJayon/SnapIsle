import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import type { Store } from '@/server/db';
import { readThumbnail } from '@/server/media';
import { generateModel, type ModelSettings, type Outcome } from './provider';

const concurrency = 2;
type Job = { jobId: string; mediaId: string };
type Claim = Job & { token: string };

function processGone(pid: number) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH';
  }
}

/** 单机 worker 共用名额。重启时立即回收已退出进程的任务；PID 被复用时由请求超时加宽限期兜底。 */
function claim({ db }: Store, timeoutMs: number): Claim | undefined {
  return db.transaction(() => {
    const claims = db.prepare<[], { jobId: string; pid: number; expiresAt: number }>(
      'SELECT jobId, pid, expiresAt FROM modelClaims',
    ).all();
    let active = 0;
    for (const { jobId, pid, expiresAt } of claims) {
      if (expiresAt > Date.now() && !processGone(pid)) {
        active++;
        continue;
      }
      db.prepare('DELETE FROM modelClaims WHERE jobId = ?').run(jobId);
      db.prepare("UPDATE entityModels SET status = 'PENDING' WHERE jobId = ? AND status = 'GENERATING'").run(jobId);
    }
    if (active >= concurrency) return;
    const job = db.prepare<[], Job>(`UPDATE entityModels SET status = 'GENERATING'
      WHERE rowid = (SELECT rowid FROM entityModels WHERE status = 'PENDING' ORDER BY rowid LIMIT 1)
      RETURNING jobId, mediaId`).get();
    if (!job) return;
    const token = randomUUID();
    db.prepare('INSERT INTO modelClaims(jobId, token, pid, expiresAt) VALUES (?, ?, ?, ?)')
      .run(job.jobId, token, process.pid, Date.now() + timeoutMs + 10_000);
    return { ...job, token };
  }).immediate();
}

function finish({ db }: Store, { jobId, mediaId, token }: Claim, outcome: Outcome) {
  db.transaction(() => {
    const released = db.prepare('DELETE FROM modelClaims WHERE jobId = ? AND token = ?').run(jobId, token);
    if (!released.changes) return;
    const ready = 'spec' in outcome;
    db.prepare(`UPDATE entityModels SET status = ?, spec = ?, errorCode = ?
      WHERE jobId = ? AND mediaId = ? AND status = 'GENERATING'
      AND EXISTS (SELECT 1 FROM contributions c WHERE c.entityId = entityModels.entityId
        AND c.mediaId = entityModels.mediaId AND c.status = 'ACTIVE')`)
      .run(ready ? 'READY' : 'FAILED', ready ? JSON.stringify(outcome.spec) : null,
        ready ? null : outcome.errorCode, jobId, mediaId);
  }).immediate();
}

async function consume(store: Store, settings: ModelSettings) {
  for (;;) {
    const job = claim(store, settings.timeoutMs);
    if (!job) {
      await wait(250);
      continue;
    }
    let thumbnail: Buffer;
    try {
      thumbnail = readThumbnail(store, job.mediaId);
    } catch {
      finish(store, job, { errorCode: 'MODEL_SOURCE_FAILED' });
      continue;
    }
    const active = store.db.prepare(`SELECT 1 FROM entityModels m JOIN modelClaims k USING(jobId)
      JOIN contributions c ON c.mediaId = m.mediaId AND c.entityId = m.entityId
      WHERE k.token = ? AND m.mediaId = ? AND c.status = 'ACTIVE'`).get(job.token, job.mediaId);
    if (!active) {
      finish(store, job, { errorCode: 'MODEL_SOURCE_FAILED' });
      continue;
    }
    finish(store, job, await generateModel(settings, thumbnail));
  }
}

export function runModelWorker(store: Store, settings: ModelSettings) {
  const workerId = randomUUID();
  const heartbeat = () => {
    store.db.transaction(() => {
      store.db.prepare('DELETE FROM modelWorkers WHERE expiresAt <= ?').run(Date.now());
      store.db.prepare('INSERT OR REPLACE INTO modelWorkers(workerId, pid, expiresAt) VALUES (?, ?, ?)')
        .run(workerId, process.pid, Date.now() + 10_000);
    }).immediate();
  };
  heartbeat();
  const timer = setInterval(heartbeat, 2000);
  timer.unref();
  return Promise.all(Array.from({ length: concurrency }, () => consume(store, settings))).finally(() => {
    clearInterval(timer);
    store.db.prepare('DELETE FROM modelWorkers WHERE workerId = ?').run(workerId);
  });
}
