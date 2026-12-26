import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Browser } from './browser';
import Database from 'better-sqlite3';

/** 使用真实生产构建，独占临时数据库和端口。重启时只换进程。 */
export class DemoServer {
  private child?: ChildProcess;
  private worker?: ChildProcess;
  private origin = '';
  private readonly env: NodeJS.ProcessEnv;

  constructor(modelUrl: string, provider: 'deepseek' | 'openai' = 'deepseek', slowModel?: string) {
    const dir = mkdtempSync(join(tmpdir(), 'snapisle-api-'));
    this.env = {
      ...process.env,
      NODE_ENV: 'production',
      SNAPISLE_DB_PATH: join(dir, 'api.sqlite'),
      SNAPISLE_UPLOAD_DIR: join(dir, 'uploads'),
      SNAPISLE_IDENTIFY_PROVIDER: provider,
      OPENAI_VISION_MODEL: 'stub',
      SNAPISLE_IDENTIFY_TIMEOUT_MS: '1000', DEEPSEEK_VISION_MODEL: 'stub',
      SNAPISLE_SUGGEST_TIMEOUT_MS: '650', DEEPSEEK_TEXT_MODEL: 'stub-text',
      DEEPSEEK_BASE_URL: modelUrl, OPENAI_BASE_URL: modelUrl,
      DEEPSEEK_API_KEY: 'local-test', OPENAI_API_KEY: 'local-test',
      ...(slowModel && {
        SNAPISLE_MODEL3D_PROVIDER: 'deepseek', SNAPISLE_MODEL3D_MODEL: slowModel,
        SNAPISLE_MODEL3D_TIMEOUT_MS: '45000',
      }),
    };
  }

  configureImageStub(url: string, timeoutMs: number) {
    this.env.IMAGE_API_BASE_URL = url;
    this.env.IMAGE_API_KEY = 'local-image-test';
    this.env.OPENAI_IMAGE_MODEL = 'stub-image';
    this.env.SNAPISLE_STICKER_TIMEOUT_MS = String(timeoutMs);
  }

  disableCloudServices() {
    for (const name of ['DEEPSEEK_API_KEY', 'OPENAI_API_KEY', 'IMAGE_API_KEY', 'IMAGE_API_BASE_URL',
      'SNAPISLE_MODEL3D_PROVIDER', 'SNAPISLE_MODEL3D_MODEL']) delete this.env[name];
  }

  useLegacyStickerSchema() {
    const db = new Database(this.env.SNAPISLE_DB_PATH!);
    try { db.exec('ALTER TABLE stickers DROP COLUMN errorReason'); }
    finally { db.close(); }
  }

  browser() {
    return new Browser(() => this.origin);
  }

  startWorker() {
    if (this.worker) throw new Error('模型 worker 已启动');
    this.worker = spawn(process.execPath, ['--import', 'tsx', 'scripts/model-worker.ts'], {
      env: this.env, stdio: 'inherit',
    });
  }

  async interruptWorker() {
    const child = this.worker;
    this.worker = undefined;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill('SIGKILL');
    await exited;
  }

  seed() {
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/seed.ts'], { env: this.env, stdio: 'inherit' });
  }

  async start() {
    const child = spawn(process.execPath, [
      require.resolve('next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', '0',
    ], { env: this.env, stdio: ['ignore', 'pipe', 'inherit'] });
    this.child = child;
    let output = '';
    for await (const chunk of child.stdout.iterator({ destroyOnReturn: false })) {
      output += chunk;
      const url = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url && output.includes('Ready in')) {
        this.origin = url;
        child.stdout.resume();
        return;
      }
    }
    throw new Error(`服务启动失败，请先运行 pnpm build。${output}`);
  }

  async stop() {
    await this.interruptWorker();
    const child = this.child;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await exited;
  }
}
