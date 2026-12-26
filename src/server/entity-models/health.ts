import type { Store } from '@/server/db';

// Workers and SQLite share one host in this deployment. Expiry also covers PID reuse.
export function workerAvailable({ db }: Store) {
  const workers = db.prepare<[number], { pid: number }>(
    'SELECT pid FROM modelWorkers WHERE expiresAt > ?',
  ).all(Date.now());
  return workers.some(({ pid }) => {
    try { process.kill(pid, 0); return true; }
    catch (error) { return (error as NodeJS.ErrnoException).code !== 'ESRCH'; }
  });
}
