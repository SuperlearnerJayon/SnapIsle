import { isAbsolute, resolve, dirname, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { illustration } from './illustration';
import type { IslandModelHint } from '../../src/contracts/types';
import { createAction } from '../../src/server/actions';
import { createEntity } from '../../src/server/archive';
import { createComment } from '../../src/server/archive/comments';
import { getStore } from '../../src/server/db';
import { vote } from '../../src/server/naming';
import { saveVisualFeatures, type VisualFeatures } from '../../src/server/recognition/features';

const examples = [
  { id: 'E17', name: '门卫', model: 'cat', zone: '南门红砖台阶', lat: 30.5362, lng: 114.3641,
    summary: '南门的橘白猫，左耳有小缺口，喜欢在纸箱里睡觉', takenAt: '2024-06-18T09:30:00.000Z' },
  { id: 'E18', name: '图书馆监考官', model: 'cat', zone: '图书馆北侧草坪', lat: 30.5378, lng: 114.3656,
    summary: '台阶上的橘白猫，前爪有白袜，胸口有白毛', takenAt: '2026-10-24T06:45:00.000Z' },
  { id: 'E19', name: '老银杏', model: 'tree', zone: '银杏大道三号', lat: 30.5385, lng: 114.3648,
    summary: '石阶旁的老银杏，树冠向右伸到拱门上方', takenAt: '2026-11-18T07:00:00.000Z' },
  { id: 'E20', name: '花窗咖啡馆', model: 'cafe', zone: '街角花店旁', lat: 30.5367, lng: 114.3662,
    summary: '门前开满粉色花朵的咖啡店，红白条纹遮阳篷下摆着木桌椅', takenAt: '2026-04-16T02:10:00.000Z' },
  { id: 'E21', name: '草坪小队长', model: 'dog', zone: '西侧大草坪', lat: 30.5372, lng: 114.3638,
    summary: '棕白相间的小狗，鼻梁上有一道白毛，跑起来耳朵会飞起来', takenAt: '2026-09-21T08:35:00.000Z' },
] satisfies { id: string; name: string; model: IslandModelHint; zone: string; lat: number; lng: number;
  summary: string; takenAt: string }[];

const demoFeatures: Record<string, VisualFeatures> = {
  E17: { category: '猫', colors: ['橘色', '白色'], patterns: ['橘色环纹尾'], marks: [],
    context: ['纸箱'], mobility: 'MOVABLE' },
  E18: { category: '猫', colors: ['橘色', '白色'], patterns: [], marks: ['白胸', '白前爪'],
    context: [], mobility: 'MOVABLE' },
  E19: { category: '树', colors: [], patterns: [], marks: ['树冠伸到拱门上方'],
    context: ['拱门', '石阶'], mobility: 'FIXED' },
  E20: { category: '咖啡店', colors: [], patterns: ['红白条纹'], marks: ['红白条纹遮阳篷'],
    context: ['花盆', '木桌椅'], mobility: 'FIXED' },
  E21: { category: '狗', colors: ['棕色', '白色'], patterns: [], marks: ['鼻梁一道白毛'],
    context: ['草坪'], mobility: 'MOVABLE' },
};

export async function seed() {
  const { SNAPISLE_DB_PATH: dbPath, SNAPISLE_UPLOAD_DIR: uploads } = process.env;
  const root = dbPath && relative(tmpdir(), dirname(resolve(dbPath)));
  if (!dbPath || !uploads || !root || root.startsWith('..') || isAbsolute(root) ||
      dirname(resolve(uploads)) !== dirname(resolve(dbPath))) {
    throw new Error('测试数据只允许写入单独的临时目录。请明确指定临时数据库及同目录下的上传文件夹。');
  }
  const store = getStore();
  const { db } = store;
  const author = 'demo-keeper';
  db.prepare(`INSERT INTO users (userId, nickname, avatarColor, createdAt) VALUES (?, ?, ?, ?)
              ON CONFLICT(userId) DO NOTHING`).run(author, '路过的学长', '#D67A5D', examples[0].takenAt);
  for (const { id, name, model, zone, lat, lng, summary, takenAt } of examples) {
    if (db.prepare('SELECT 1 FROM entities WHERE entityId = ?').get(id)) continue;
    const photo = await illustration(id);
    await createEntity(store, author, {
      creationReason: 'NO_MATCH', initialPublicName: name, modelHint: model, summary, takenAt,
      location: { source: 'MANUAL_ZONE', zoneLabel: zone, lat, lng },
      originalImageDataUrl: `data:image/webp;base64,${photo.toString('base64')}`, idempotencyKey: id,
    }, id);
    if (id === 'E17') vote(store, author, id, { newName: '烤肠税征收员' });
  }
  // 也补齐旧演示库；只索引原建档来源，不把这些线索贴到后人公开的照片上。
  const originalContribution = db.prepare<[string, string], { contributionId: string }>(`
    SELECT c.contributionId FROM contributions c JOIN memories m ON m.memoryId = c.memoryId
    WHERE c.authorUserId = ? AND m.idempotencyKey = ? ORDER BY c.rowid LIMIT 1
  `);
  for (const [entityId, features] of Object.entries(demoFeatures)) {
    const source = originalContribution.get(author, 'create:' + entityId);
    if (source) saveVisualFeatures(store, source.contributionId, features);
  }
  createComment(store, author, 'E17', { body: '它今天又把纸箱当枕头了' }, 'demo-comment-E17');
  createAction(store, author, {
    entityId: 'E17', kind: 'WISH', title: '【示例心愿】南门的纸箱还干吗？',
    description: '路过南门时，帮我看看门卫的纸箱有没有被雨淋湿吧。',
    coinAmount: 0, idempotencyKey: 'demo-wish-E17',
  });
  console.log('演示档案已就绪：E17 南门橘白猫、E18 图书馆橘白猫、E19 老银杏、E20 花窗咖啡馆、E21 草坪小队长。');
}

if (require.main === module) {
  seed().catch(error => { console.error(error); process.exitCode = 1; });
}
