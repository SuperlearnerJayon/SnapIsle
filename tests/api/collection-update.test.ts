import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyCollectionUpdate, verifyQqGroup } from './island/update';
import { DemoServer } from './support/server';
test('私藏与群号 API', { timeout: 90_000 }, async t => {
  const server = new DemoServer('http://127.0.0.1:1');
  t.after(() => server.stop());
  server.seed();
  await server.start();
  await t.test('改名保留原片，私藏不能转到公共档案', () => verifyCollectionUpdate(server));
  await t.test('仅建档人可设置或撤销群号', () => verifyQqGroup(server));
  await t.test('独立生图与贴纸入口已下线', async () => {
    const client = server.browser();
    await client.session();
    assert.equal((await client.send('/api/ai/sticker', 'POST', {})).status, 404);
    assert.equal((await client.send('/api/me/stickers', 'GET')).status, 404);
  });
});
