import test from 'node:test';
import { verifyWishes } from './actions/wishes';
import { verifyMap } from './map/markers';
import { startSuggestionStub, verifyComments, verifySuggestions } from './suggestions';
import { DemoServer } from './support/server';

test('实拍地图与心愿 API', { timeout: 60_000 }, async t => {
  const model = await startSuggestionStub();
  t.after(() => model.close());
  const server = new DemoServer(model.url);
  t.after(() => server.stop());
  server.seed();
  server.seed();
  await server.start();
  await t.test('示例幂等补齐，评论仅写入指定实体', () => verifyComments(server));
  await t.test('按授权求交集，公开末图撤回后只留私人点位', () => verifyMap(server));
  await t.test('私密回信、悬赏结算与取消退回', () => verifyWishes(server));
  await t.test('按需给三条建议，服务失败仍可手写', () => verifySuggestions(server, model));
});
