import { getStore } from '../src/server/db';
import { modelSettings } from '../src/server/entity-models/provider';
import { runModelWorker } from '../src/server/entity-models/worker';

const settings = modelSettings(process.env);
runModelWorker(getStore(), settings).catch(() => {
  console.error('模型队列异常退出，请检查数据库并重启 worker');
  process.exit(1);
});
