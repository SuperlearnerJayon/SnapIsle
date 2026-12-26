import test from 'node:test';
import { verifyCollectionUpdate, verifyQqGroup } from './island/update';
import { verifyOverspend, verifyRefunds, verifySticker } from './stickers';
import { startImageStub } from './stickers/upstream';
import { DemoServer } from './support/server';

test('补认、群号与私有贴纸 API', { timeout: 90_000 }, async t => {
  const stub = await startImageStub();
  t.after(() => stub.close());
  const server = new DemoServer(stub.otherUrl);
  t.after(() => server.stop());
  server.configureImageStub(stub.url, 8_000);
  server.seed();
  await server.start();
  await t.test('补认与改名保留原片，冲突整笔回滚', () => verifyCollectionUpdate(server));
  await t.test('仅建档人可设置或撤销群号', () => verifyQqGroup(server));
  await t.test('冻结、并发冲突、重放、媒体隔离与重启恢复', () => verifySticker(server, stub));
  await t.test('冻结的最后十币不能再花', () => verifyOverspend(server, stub));
  await server.stop();
  server.configureImageStub(stub.url, 1_000);
  await server.start();
  await t.test('失败、无额度和超时均退款，终态重试不再请求', () => verifyRefunds(server, stub));
});
