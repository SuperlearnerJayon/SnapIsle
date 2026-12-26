import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import type { CreatePublicEntityRequest, CreateActionRequest, VoteEntityNameRequest } from '../src/contracts/types';

const examples = [
  { id: 'E17', name: '门卫', model: 'cat', zone: '南门红砖台阶', lat: 30.5362, lng: 114.3641,
    summary: '南门的橘白猫，尾巴有环纹，蜷在纸箱里睡觉', takenAt: '2024-06-18T09:30:00.000Z' },
  { id: 'E18', name: '图书馆监考官', model: 'cat', zone: '图书馆北侧草坪', lat: 30.5378, lng: 114.3656,
    summary: '台阶上的橘白猫，前爪有白袜，胸口有白毛', takenAt: '2026-10-24T06:45:00.000Z' },
  { id: 'E19', name: '老银杏', model: 'tree', zone: '银杏大道三号', lat: 30.5385, lng: 114.3648,
    summary: '石阶旁的老银杏，树冠向右伸到拱门上方', takenAt: '2026-11-18T07:00:00.000Z' },
  { id: 'E20', name: '花窗咖啡馆', model: 'cafe', zone: '街角花店旁', lat: 30.5367, lng: 114.3662,
    summary: '门前开满粉色花朵的咖啡店，红白条纹遮阳篷下摆着木桌椅', takenAt: '2026-04-16T02:10:00.000Z' },
  { id: 'E21', name: '草坪小队长', model: 'dog', zone: '西侧大草坪', lat: 30.5372, lng: 114.3638,
    summary: '棕白相间的小狗，鼻梁上有一道白毛，跑起来耳朵会飞起来', takenAt: '2026-09-21T08:35:00.000Z' },
] as const;

class ImportError extends Error {}
const id = z.string().min(1);

async function main() {
  const { values } = parseArgs({ options: { 'base-url': { type: 'string' } } });
  const base = values['base-url'];
  if (!base || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(base) || !URL.canParse(base)) {
    throw new ImportError('用法：pnpm exec tsx scripts/import-demo.ts --base-url http://127.0.0.1:3000');
  }
  const photos = await Promise.all(examples.map(({ id }) => readFile(join(__dirname, 'fixtures', `${id}.webp`), 'base64')));
  const session = await fetch(`${base}/api/session`, { method: 'POST', redirect: 'error' });
  const cookie = session.headers.getSetCookie().find(value => value.startsWith('snapisle_session='))?.split(';')[0];
  if (!session.ok || !cookie) throw new ImportError(`无法建立匿名会话（HTTP ${session.status}）`);

  const request = async (method: 'GET' | 'POST' | 'PUT', path: string, body?: object): Promise<unknown> => {
    const response = await fetch(`${base}/api/${path}`, {
      method, redirect: 'error', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!response.ok) throw new ImportError(`${method} ${path} 失败（HTTP ${response.status}）`);
    return response.json();
  };
  const map = z.object({ mode: z.literal('PUBLIC'), markers: z.array(z.unknown()) })
    .parse(await request('GET', 'map?mode=PUBLIC'));
  if (map.markers.length) throw new ImportError('公共地图已有标记，拒绝重复导入。');

  for (const [index, item] of examples.entries()) {
    const { name, model, zone, lat, lng, summary, takenAt } = item;
    const result = await request('POST', 'entities', {
      creationReason: 'NO_MATCH', initialPublicName: name, modelHint: model, summary, takenAt,
      location: { source: 'MANUAL_ZONE', zoneLabel: zone, lat, lng },
      originalImageDataUrl: `data:image/webp;base64,${photos[index]}`, idempotencyKey: randomUUID(),
    } satisfies CreatePublicEntityRequest);
    const { entity: { entityId } } = z.object({ entity: z.object({ entityId: id }) }).parse(result);
    console.log(`${item.id}.webp（${name}）→ entityId=${entityId}`);
    if (item.id !== 'E17') continue;

    const path = `entities/${encodeURIComponent(entityId)}`;
    await request('POST', `${path}/comments`, { body: '它今天又把纸箱当枕头了' });
    const wish = await request('POST', 'actions', {
      entityId, kind: 'WISH', title: '【示例心愿】南门的纸箱还干吗？',
      description: '路过南门时，帮我看看门卫的纸箱有没有被雨淋湿吧。',
      coinAmount: 0, idempotencyKey: randomUUID(),
    } satisfies CreateActionRequest);
    const { action } = z.object({ action: z.object({ actionId: id }) }).parse(wish);
    console.log(`E17 心愿 → actionId=${action.actionId}`);
    await request('PUT', `${path}/vote`, { newName: '烤肠税征收员' } satisfies VoteEntityNameRequest);
  }
  console.log('已导入 5 份公开档案、1 条评论、1 个免费心愿和 1 票。');
}

main().catch((error: unknown) => {
  console.error(error instanceof ImportError ? error.message : '导入中断，请检查素材、服务连接和响应格式。');
  process.exitCode = 1;
});
