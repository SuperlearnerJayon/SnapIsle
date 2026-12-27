import { getStore } from '@/server/db';
import { modelSettings } from './provider';
import { workerMode } from './mode';
import { runModelWorker } from './worker';

export function startModelQueue() {
  if (workerMode() !== 'auto') return;
  const settings = modelSettings(process.env);
  // 与 Web 共用环境、存储和进程生命周期。等待队列结束会阻塞 Next 启动。
  void runModelWorker(getStore(), settings).catch(() => {
    console.error('3D 建模队列意外退出，请检查数据库并重启服务。');
    process.exit(1);
  });
  console.info('3D 建模队列已随 Web 服务启动。');
}
