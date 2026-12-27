import assert from 'node:assert/strict';
import test from 'node:test';
import { publicArchive, sharedEntity } from './archive/contributions';
import { anotherEncounter, recoverOriginal } from './island/collections';
import { verifyDecay } from './naming/popularity';
import { voteAndRename } from './naming/vote';
import { identify, identifyStream } from './recognition/identify';
import { startVisionStub } from './recognition/model';
import { DemoServer } from './support/server';

test('AUR 半衰期、跨年换名和同分保留现名', verifyDecay);

test('拍拍岛首轮 API 联调', { timeout: 60_000 }, async t => {
  const model = await startVisionStub();
  t.after(() => model.close());
  const server = new DemoServer(model.url);
  t.after(() => server.stop());
  server.seed();
  await server.start();
  await t.test('空岛无需定位也能带回，重启服务后仍能找回同一张原片', () => recoverOriginal(server));
  await t.test('同物复用主收藏再记一次，两只同色猫各有自己的收藏', () => anotherEncounter(server));
  await t.test('甲私存、乙公开与撤回，旧公开链接失效，双方私照完好', () => sharedEntity(server));
  assert.equal(model.requests.length, 0, '私存、公开已有照片均不触发识图');
  await t.test('拒绝纯软件建档，真实钟楼撤回末图后保留无图档案', () => publicArchive(server));
  await t.test('一人一档案每周一票：撤回、重启、并发和换名均不能刷票，私名不变', () => voteAndRename(server));
  for (const body of model.requests) {
    assert.match(body, /SNAPISLE_FINGERPRINT/);
    assert.equal(JSON.parse(body).model, 'gpt-6.3-astra');
    assert.match(body, /data:image\/webp;base64,/);
    assert.doesNotMatch(body, /data:image\/png;base64,/, '后台抽取不能发送私人原片');
  }
  await t.test('相似猫交给人选，超时和解析失败均不等于未命中', () => identify(server, model));
});

test('Astra 流式识图：中文分片、响应中断、读取超时和整包 JSON', { timeout: 30_000 }, async t => {
  const model = await startVisionStub('stream');
  t.after(() => model.close());
  const server = new DemoServer(model.url);
  t.after(() => server.stop());
  server.seed();
  await server.start();
  await identifyStream(server, model);
});
