import Database from 'better-sqlite3';
import { lstatSync, mkdirSync, mkdtempSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { storagePaths } from '../src/server/db';
import { seed } from './seed';

const local = resolve(__dirname, '../.local');
const database = 'snapisle.sqlite';

function inspect(path: string) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry?.isSymbolicLink()) throw new Error(`拒绝重置符号链接：${path}`);
  return entry;
}

/** 只处理默认位置、库中登记的原片和缩略图。不要递归搬走整个 uploads。 */
function demoFiles(): string[] {
  const { dbPath, uploadDir } = storagePaths();
  if (process.argv.length > 2 || dbPath !== join(local, database) || uploadDir !== join(local, 'uploads')) {
    throw new Error('reset:demo 仅支持默认 .local/snapisle.sqlite 和 .local/uploads，不接受自定义路径或参数');
  }
  inspect(local);
  inspect(uploadDir);
  const existing = inspect(dbPath);
  const sidecars = ['-wal', '-shm', '-journal'].map(suffix => dbPath + suffix);
  for (const path of sidecars) inspect(path);
  if (!existing) {
    if (sidecars.some(inspect)) throw new Error('仅发现 SQLite 辅助文件，请先恢复演示库');
    return [];
  }
  if (!existing.isFile() || existing.nlink !== 1) throw new Error('默认库必须是独立的普通文件');

  const files = [database];
  const db = new Database(dbPath, { fileMustExist: true, timeout: 500 });
  try {
    // 先以共享模式读取表结构，确保 SQLite 接管上次运行遗留的 WAL 和共享内存文件。
    const photos = db.prepare<[], { mediaId: string }>('SELECT mediaId FROM media');
    // 重置前应停止 Next 服务；独占访问后关闭最后的连接，让 SQLite 将 WAL 并回主库。
    db.pragma('locking_mode = EXCLUSIVE');
    db.exec('BEGIN EXCLUSIVE');
    for (const { mediaId } of photos.all()) {
      if (!/^[0-9a-f-]{36}$/i.test(mediaId)) throw new Error('演示库的媒体编号异常，已停止');
      for (const suffix of ['.original', '.thumb.webp']) {
        const file = join('uploads', mediaId + suffix);
        const stat = inspect(join(local, file));
        if (stat && !stat.isFile()) throw new Error(`照片不是普通文件：${file}`);
        if (stat) files.push(file);
      }
    }
  } finally {
    db.close();
  }
  if (sidecars.some(inspect)) throw new Error('演示库仍有未关闭的辅助文件，请停服后重试');
  return files;
}

async function reset() {
  const files = demoFiles();
  if (files.length) {
    const backup = mkdtempSync(join(local, 'backup-'));
    mkdirSync(join(backup, 'uploads'), { mode: 0o700 });
    const moved: string[] = [];
    try {
      for (const file of files) {
        renameSync(join(local, file), join(backup, file));
        moved.push(file);
      }
    } catch (error) {
      for (const file of moved.reverse()) renameSync(join(backup, file), join(local, file));
      throw error;
    }
    console.log(`原演示数据已备份：${backup}`);
    console.log('恢复时请停服，移走新库，再将备份中的数据库和 uploads 下的照片按原相对路径放回 .local。');
  }
  await seed();
}

reset().catch(error => {
  console.error('演示重置失败，请确认服务已停止。', error.message);
  process.exitCode = 1;
});
