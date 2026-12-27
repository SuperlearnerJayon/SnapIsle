import { DomainError } from '@/server/errors';

export function workerMode() {
  const mode = process.env.SNAPISLE_MODEL3D_WORKER ?? 'auto';
  if (mode === 'external') return mode;
  if (mode !== 'auto') throw new Error('SNAPISLE_MODEL3D_WORKER 只支持 auto 或 external');
  return process.env.SNAPISLE_MODEL3D_PROVIDER ? 'auto' : 'disabled';
}

export function requireModelQueue() {
  if (workerMode() === 'disabled') {
    throw new DomainError('CONFLICT', '这台服务器还没配置 3D 建模。配置完成后可以再试，照片已保留。');
  }
}
