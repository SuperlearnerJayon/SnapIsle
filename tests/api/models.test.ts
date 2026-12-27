import assert from 'node:assert/strict';
import test from 'node:test';
import { modelSettings } from '../../src/server/entity-models/provider';
import { draft, invalid, verifyGeometry } from './models/geometry';
import { archive, collect, model, path, summary, until } from './models/http';
import { startSlowModel } from './models/stub';
import { DemoServer } from './support/server';

test('公共与私藏造型共用高性能型号，不受旧部署中残留的模型名影响', () => {
  const settings = modelSettings({ NODE_ENV: 'test', SNAPISLE_MODEL3D_PROVIDER: 'openai', OPENAI_API_KEY: 'local-test',
    SNAPISLE_MODEL3D_MODEL: 'old-model' });
  assert.equal(settings.model, 'gpt-6.3-astra');
});

test('异步实体外观：生产 HTTP 与独立 worker', { timeout: 120_000 }, async t => {
  const slow = await startSlowModel();
  t.after(() => slow.close());
  const server = new DemoServer(slow.url, { models: true });
  t.after(() => server.stop());
  server.seed();
  await server.start('external');
  const owner = server.browser();
  const viewer = server.browser();
  await owner.session();
  await viewer.session();
  const first = await archive(owner, 'tower');
  const id = first.entity.entityId;
  const guest = server.browser();
  for (const method of ['GET', 'POST']) {
    await guest.error(path(id), 401, 'UNAUTHORIZED', method);
    await owner.error(path('E999999'), 404, 'NOT_FOUND', method);
  }
  await viewer.error(path(id), 403, 'FORBIDDEN', 'POST');
  assert.equal((await model(owner, id)).status, 'IDLE');
  const saved = await collect(viewer, id, 'collector');
  const thumb = await viewer.image(first.contribution.media.thumbUrl);

  // 不启动 worker，证明 POST 只入队，GET 不认领。
  const jobs = await Promise.all([viewer, owner, viewer, owner].map(user => model(user, id, 202)));
  const pending = await model(owner, id);
  assert.equal(pending.status, 'PENDING');
  for (const job of jobs) assert.equal(job.jobId, pending.jobId);
  assert.equal(slow.count, 0);
  server.startWorker();
  const held = await slow.next();
  const images = held.body.match(/data:image\/[^;]+;base64,[A-Za-z0-9+/=]+/g) ?? [];
  assert.equal(images.length, 1);
  assert.ok(images[0].endsWith(',' + thumb.toString('base64')), '只向慢模型发送有效公开缩略图');
  for (const secret of ['私人蓝钟', '私人纪念日', saved.memory.memoryId, saved.memory.media.mediaId,
    saved.personalEntity.personalEntityId, saved.personalEntity.ownerUserId]) {
    assert.ok(!held.body.includes(secret), '慢模型请求泄漏私人信息');
  }
  assert.equal((await model(viewer, id)).status, 'GENERATING');
  assert.equal((await model(owner, id, 202)).jobId, pending.jobId);
  // 慢响应尚未释放，另一个真实写请求必须能完成。
  await collect(viewer, 'E17', 'while-generating');
  await summary(viewer, id, saved.personalEntity, 'GENERATING');
  held.reply('{"version":1,"primitives":[');
  assert.equal((await until(owner, id, 'FAILED')).errorCode, 'MODEL_PARSE_FAILED');
  assert.equal(slow.count, 1, 'JSON 截断后不再请求模型修复');
  for (const [index, bad] of invalid.entries()) {
    await model(viewer, id, 202);
    (await slow.next()).reply(bad);
    assert.equal((await until(viewer, id, 'FAILED')).errorCode, 'MODEL_PARSE_FAILED');
    assert.equal(slow.count, index + 2, '几何校验失败后等用户重试');
  }
  await model(viewer, id, 202);
  (await slow.next()).reply(draft);
  const ready = await until(owner, id, 'READY');
  assert.ok(ready.spec);
  verifyGeometry(ready.spec);
  await summary(viewer, id, saved.personalEntity, 'READY');
  assert.deepEqual(await model(viewer, id, 200), ready);
  assert.equal(slow.count, invalid.length + 2);
  await owner.json(`/api/contributions/${first.contribution.contributionId}`, 'DELETE');
  assert.equal((await model(viewer, id)).spec, null);
  await viewer.error(path(id), 409, 'CONFLICT', 'POST');
  await viewer.image(saved.memory.media.originalUrl);

  // 在途撤回后，用下一批任务的真实进度作为晚到响应的处理屏障。
  const late = await archive(owner, 'withdraw');
  const lateId = late.entity.entityId;
  await model(owner, lateId, 202);
  const obsolete = await slow.next();
  await owner.json(`/api/contributions/${late.contribution.contributionId}`, 'DELETE');
  await owner.error(path(lateId), 409, 'CONFLICT', 'POST');
  obsolete.reply(invalid[0]);

  const batch = ['E17', 'E20', 'E18'];
  const before = slow.count;
  await Promise.all(batch.map(entity => collect(owner, entity, `save-${entity}`)));
  await Promise.all(batch.map(entity => model(owner, entity, 202)));
  const a = await slow.next();
  const b = await slow.next();
  const states = await Promise.all(batch.map(entity => model(owner, entity)));
  assert.deepEqual(states.map(state => state.status).sort(), ['GENERATING', 'GENERATING', 'PENDING']);
  assert.equal((await model(owner, lateId)).spec, null);
  a.reply(draft);
  const c = await slow.next();
  b.reply(draft);
  c.reply(draft);
  await Promise.all(batch.map(entity => until(owner, entity, 'READY')));
  assert.equal(slow.count - before, batch.length);
  assert.equal(slow.peak, 2);
  assert.equal((await model(owner, lateId)).spec, null);

  // 确认请求已到达慢服务再强停，排除正常退出主动回写状态的影响。
  const interrupted = (await archive(owner, 'interrupt')).entity.entityId;
  await model(owner, interrupted, 202);
  await slow.next();
  assert.equal((await model(owner, interrupted)).status, 'GENERATING');
  await server.interruptWorker();
  const waiting = (await archive(owner, 'waiting')).entity.entityId;
  assert.equal((await model(owner, waiting, 202)).status, 'PENDING');
  server.startWorker();
  (await slow.next()).reply(draft);
  (await slow.next()).reply(draft);
  await Promise.all([interrupted, waiting].map(entity => until(owner, entity, 'READY')));
  assert.equal((await model(owner, lateId)).spec, null);
  assert.equal((await model(owner, id)).spec, null);
});
