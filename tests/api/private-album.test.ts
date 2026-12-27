import assert from 'node:assert/strict';
import test from 'node:test';
import type { ListMyCollectionsResponse, MemoryDetail, SaveToIslandResponse } from '../../src/contracts/types';
import { bounds, outlineBounds } from '../../src/features/capture/image';
import { traceSubject } from '../../src/server/recognition/skills';
import { outline as storedOutline } from '../../src/server/media/outline';
import { archive } from './models/http';
import { startVisionStub } from './recognition/model';
import { blue, orange } from './support/photos';
import { DemoServer } from './support/server';

const path = '/api/me/collections';
const outline = [[50, 50], [940, 60], [510, 950]];

test('描边能选中整张横竖图，缩小后贴边不越界；附近比对仍取正方形', () => {
  const full = { x: 0.5, y: 0.5, scale: 1 };
  for (const [width, height] of [[112, 199], [640, 480], [800, 800]]) {
    assert.deepEqual(outlineBounds(width, height, full), { x: 0, y: 0, width, height });
    assert.equal(bounds(width, height, full).side, Math.min(width, height));
  }
  assert.deepEqual(outlineBounds(100, 200, { x: 1, y: 1, scale: .25 }),
    { x: 50, y: 150, width: 50, height: 50 });
  assert.deepEqual(outlineBounds(200, 100, { x: 0, y: 0, scale: .75 }),
    { x: 0, y: 0, width: 150, height: 100 });
});

test('密集 AI 轮廓保留两侧和末端拐角，留出手动加点空间；用户提交仍严格限长', () => {
  const dense = [[0, 0], ...Array.from({ length: 103 }, (_, i) => [5 + i * 9, 0]),
    [1000, 0], [1000, 1000], [0, 1000]];
  const { outline: points } = traceSubject.schema.parse({ outline: dense });
  assert.ok(points.length <= 64);
  for (const corner of [[0, 0], [1000, 0], [1000, 1000], [0, 1000]]) {
    assert.ok(points.some(([x, y]) => corner[0] === x && corner[1] === y));
  }
  assert.ok(storedOutline.safeParse(points).success);
  assert.ok(!storedOutline.safeParse(dense).success);
  assert.ok(!traceSubject.schema.safeParse({ outline: [...dense, [-1, 0]] }).success);
});

test('续拍只追加到指定私藏；改轮廓、手记与拍摄时间保留原片和私密边界', async t => {
  const app = new DemoServer('http://127.0.0.1:1');
  t.after(() => app.stop());
  await app.start();
  const a = app.browser(), b = app.browser();
  await a.session();
  await b.session();
  const initial = { entityId: null, intent: 'BRING_HOME', originalImageDataUrl: orange,
    takenAt: '2026-02-02T03:00:00.000Z', privateName: '旧耳机', idempotencyKey: 'album' };
  const { personalEntity: item, memory: first } = await a.json<SaveToIslandResponse>(path, 'POST', initial);
  const url = '/api/me/memories/' + first.memoryId;
  const get = () => a.json<MemoryDetail>(url);
  const original = await a.image(first.media.originalUrl);
  const thumb = await a.image(first.media.thumbUrl);
  const extra = { entityId: null, intent: 'RECORD', originalImageDataUrl: blue, note: '刚换了耳罩',
    takenAt: '2025-06-18T05:00:00.000Z', privateTarget: item.personalEntityId, idempotencyKey: 'again', outline };
  await b.error(path, 404, 'NOT_FOUND', 'POST', extra);
  await a.error(path, 400, 'VALIDATION_ERROR', 'POST', { ...extra, privateName: '另起一个' });
  const second = await a.json<SaveToIslandResponse>(path, 'POST', extra);
  assert.equal(second.memory.location, null);
  assert.equal(second.personalEntity.privateName, initial.privateName);
  assert.ok(second.personalEntity.collected && second.reusedPersonalEntity);
  assert.equal(second.personalEntity.primaryMemoryId, first.memoryId);
  assert.equal((await a.json<SaveToIslandResponse>(path, 'POST', extra)).memory.memoryId, second.memory.memoryId);
  await a.error(path, 409, 'CONFLICT', 'POST', { ...initial, idempotencyKey: extra.idempotencyKey });
  assert.deepEqual((await get()).privatePhotos?.map(p => [p.memoryId, p.outline]), [[second.memory.memoryId, outline], [first.memoryId, undefined]]);
  const edit = { note: '陪我上学的第一天', outline, takenAt: '2024-09-01T08:30:00.000Z' };
  await b.error(url, 404, 'NOT_FOUND', 'PATCH', edit);
  await a.error(url, 400, 'VALIDATION_ERROR', 'PATCH', { ...edit, entityId: 'E17' });
  await a.error(url, 400, 'VALIDATION_ERROR', 'PATCH', { outline: [[0, 0], [1, 1], [2, 2]] });
  const edited = await a.json<MemoryDetail>(url, 'PATCH', edit);
  assert.equal(edited.memory.note, edit.note);
  assert.deepEqual(edited.privatePhotos?.map(p => p.memoryId), [first.memoryId, second.memory.memoryId]);
  assert.equal(edited.personalEntity.coverMedia?.thumbUrl, edited.memory.media.thumbUrl);
  assert.notDeepEqual(await a.image(edited.memory.media.thumbUrl), thumb);
  assert.deepEqual(await a.image(edited.memory.media.originalUrl), original);
  await b.error(edited.memory.media.thumbUrl, 404, 'NOT_FOUND');
  await b.error(second.memory.media.originalUrl, 404, 'NOT_FOUND');
  assert.equal((await a.json<ListMyCollectionsResponse>(path)).items.length, 1);
  await app.stop();
  await app.start();
  assert.deepEqual(await get(), edited);
  const reset = await a.json<MemoryDetail>(url, 'PATCH', { outline: null });
  assert.equal(reset.memory.note, edit.note);
  assert.equal(reset.privatePhotos?.[0].outline, undefined);
  assert.deepEqual(await a.image(reset.memory.media.thumbUrl), thumb);
  const shared = await archive(a, 'other');
  await a.error(path, 404, 'NOT_FOUND', 'POST', { ...extra, idempotencyKey: 'wrong', privateTarget: shared.personalEntity.personalEntityId });
  await a.error('/api/me/memories/' + shared.personalEntity.primaryMemoryId, 404, 'NOT_FOUND', 'PATCH', edit);
});

test('描边与私藏看图起名都走 gpt-6.3-astra，起名仅发送缩略图', async t => {
  const upstream = await startVisionStub();
  t.after(() => upstream.close());
  const app = new DemoServer(upstream.url);
  t.after(() => app.stop());
  await app.start();
  const client = app.browser();
  await client.session();
  const trace = '/api/ai/outline', names = '/api/ai/private-names';
  await client.error(names, 400, 'VALIDATION_ERROR', 'POST', { thumbnail: blue, note: '私密手记' });
  assert.deepEqual(await client.json(trace, 'POST', { cropImageDataUrl: orange }), { outline });
  const result = await client.json<{ suggestions: string[] }>(names, 'POST', { thumbnail: blue });
  assert.equal(new Set(result.suggestions).size, 3);
  assert.equal(upstream.requests.length, 2);
  const [crop, title] = upstream.requests.map(s => JSON.parse(s));
  assert.equal(crop.model, 'gpt-6.3-astra');
  assert.equal(crop.stream, true);
  assert.equal(crop.messages[1].content[0].image_url.url, orange);
  assert.equal(title.model, 'gpt-6.3-astra');
  assert.equal(title.stream, true);
  assert.equal(title.messages[1].content.length, 1);
  assert.match(title.messages[1].content[0].image_url.url, /^data:image\/webp;base64,/);
  upstream.use('BROKEN');
  await client.error(trace, 502, 'IDENTIFY_PARSE_FAILED', 'POST', { cropImageDataUrl: orange });
  assert.equal(upstream.requests.length, 3);
});

test('抠图后的实物检查只发送主体缩略图；公仔可私藏，虚拟内容和看不清的图不自动放行', async t => {
  const upstream = await startVisionStub('stream');
  t.after(() => upstream.close());
  const text = await startVisionStub();
  t.after(() => text.close());
  const app = new DemoServer(upstream.url, { checkSubject: true, textUrl: text.url });
  t.after(() => app.stop());
  await app.start();
  const client = app.browser();
  await client.session();
  const shot = { entityId: null, intent: 'BRING_HOME', originalImageDataUrl: orange, outline,
    idempotencyKey: 'figure', note: '手记仅自己可见' };
  const saved = await client.json<SaveToIslandResponse>(path, 'POST', shot);
  assert.equal(saved.personalEntity.privateName, '卡通摆件');
  assert.equal(saved.memory.entityId, null);
  const thumbnail = await client.image(saved.memory.media.thumbUrl);
  const { model, messages } = JSON.parse(upstream.requests[0]);
  assert.equal(model, 'gpt-6.3-astra');
  assert.match(messages[0].content, /背景已移除|已去背/);
  assert.equal(messages[1].content.length, 1);
  assert.equal(messages[1].content[0].image_url.url, 'data:image/webp;base64,' + thumbnail.toString('base64'));
  assert.ok(!upstream.requests[0].includes(orange) && !upstream.requests[0].includes(shot.note));
  await client.json(path, 'POST', shot);
  assert.equal(upstream.requests.length, 1, '幂等重放不重复检查');
  await client.error('/api/entities', 422, 'NON_PHYSICAL_ENTITY', 'POST', {
    creationReason: 'NO_MATCH', initialPublicName: '公仔', summary: '手持的小摆件', originalImageDataUrl: orange,
    location: { lat: 30.5371, lng: 114.3652, source: 'GPS', zoneLabel: '北门' }, idempotencyKey: 'public-figure',
  });
  assert.doesNotMatch(JSON.parse(upstream.requests[1]).messages[0].content, /背景已移除|已去背/);
  upstream.use('REJECTED_NON_PHYSICAL');
  await client.error(path, 422, 'NON_PHYSICAL_ENTITY', 'POST', { ...shot, idempotencyKey: 'screen' });
  upstream.use('INCONCLUSIVE');
  await client.error(path, 409, 'IDENTIFY_INCONCLUSIVE', 'POST', { ...shot, idempotencyKey: 'blurry' });
  upstream.use('BROKEN');
  await client.error(path, 502, 'IDENTIFY_PARSE_FAILED', 'POST', { ...shot, idempotencyKey: 'broken' });
  assert.equal(upstream.requests.length, 5, '响应无效时不自动补问');
  assert.equal(text.requests.length, 0, '不把图片交给文本服务');
  assert.equal((await client.json<ListMyCollectionsResponse>(path)).items.length, 1);
});

test('只配置文本模型时不发送任何图像，私藏仍可保存', async t => {
  const text = await startVisionStub();
  t.after(() => text.close());
  const app = new DemoServer(text.url, { vision: false, checkSubject: true });
  t.after(() => app.stop());
  await app.start();
  const client = app.browser();
  await client.session();
  await client.json(path, 'POST', { entityId: null, intent: 'BRING_HOME', originalImageDataUrl: blue,
    privateName: '蓝色摆件', idempotencyKey: 'offline' });
  await client.error('/api/ai/private-names', 500, 'INTERNAL_ERROR', 'POST', { thumbnail: blue });
  await client.error('/api/ai/identify', 500, 'INTERNAL_ERROR', 'POST', { cropImageDataUrl: blue,
    location: { lat: 30.5371, lng: 114.3652, source: 'GPS', zoneLabel: '北门' } });
  assert.equal(text.requests.length, 0);
});
