import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import type { Store } from '@/server/db';
import { readThumbnail } from '@/server/media';
import { generateModel, type ModelSettings, type Outcome } from './provider';

const concurrency = 2;
const queues = ['entityModels', 'privateModels'] as const;
type Job = { kind: typeof queues[number]; jobId: string; mediaId: string };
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
      for (const table of queues) {
        db.prepare(`UPDATE ${table} SET status = 'PENDING' WHERE jobId = ? AND status = 'GENERATING'`).run(jobId);
      }
    }
    if (active >= concurrency) return;
    const job = db.prepare<[], Job>(
      "SELECT jobId, mediaId, kind FROM authorizedJobs WHERE status='PENDING' ORDER BY sequence LIMIT 1",
    ).get();
    if (!job) return;
    db.prepare(`UPDATE ${job.kind} SET status='GENERATING' WHERE jobId=?`).run(job.jobId);
    const token = randomUUID();
    db.prepare('INSERT INTO modelClaims(jobId, token, pid, expiresAt) VALUES (?, ?, ?, ?)')
      .run(job.jobId, token, process.pid, Date.now() + timeoutMs + 10_000);
    return { ...job, token };
  }).immediate();
}

function finish({ db }: Store, { jobId, mediaId, token, kind }: Claim, outcome: Outcome) {
  db.transaction(() => {
    const released = db.prepare('DELETE FROM modelClaims WHERE jobId = ? AND token = ?').run(jobId, token);
    if (!released.changes) return;
    const ready = 'spec' in outcome;
    db.prepare(`UPDATE ${kind} SET status = ?, spec = ?, errorCode = ?
      WHERE jobId = ? AND mediaId = ? AND status = 'GENERATING'
      AND jobId IN (SELECT jobId FROM authorizedJobs)`)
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
    const source = store.db.prepare(`SELECT 1 FROM authorizedJobs m JOIN modelClaims k USING(jobId)
      WHERE k.token = ? AND m.mediaId = ? AND m.status = 'GENERATING'`);
    const authorized = () => !!source.get(job.token, job.mediaId);
    finish(store, job, await generateModel(settings, thumbnail, authorized));
  }
}

export function runModelWorker(store: Store, settings: ModelSettings) {
  return Promise.all(Array.from({ length: concurrency }, () => consume(store, settings)));
}
