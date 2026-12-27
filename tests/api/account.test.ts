import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { SaveToIslandResponse, SessionResponse } from '../../src/contracts/types';
import { orange } from './support/photos';
import { DemoServer } from './support/server';

const endpoint = '/api/session/account';

test('未登录不能使用业务；注册后跨设备登录，退出只注销本机且不生成新身份', async t => {
  const app = new DemoServer('http://127.0.0.1:1');
  t.after(() => app.stop());
  await app.start();
  const a = app.browser(), b = app.browser();
  const locked = async () => {
    await b.error('/api/session', 401, 'UNAUTHORIZED', 'POST');
    await b.error('/api/me/collections', 401, 'UNAUTHORIZED');
    await b.error('/api/map?mode=PUBLIC', 401, 'UNAUTHORIZED');
    await b.error('/api/ai/identify', 401, 'UNAUTHORIZED', 'POST', {});
  };
  await locked();
  const credentials = { username: '晚霞_Day', password: randomUUID() };
  const register = { action: 'register', ...credentials };
  const login = { action: 'login', ...credentials };
  await a.error(endpoint, 400, 'VALIDATION_ERROR', 'POST', { ...register, password: '123' });
  const { user } = await a.json<SessionResponse>(endpoint, 'POST', register);
  assert.equal(user.username, credentials.username);
  assert.equal(user.coinsAvailable, 100_000);
  const { memory } = await a.json<SaveToIslandResponse>('/api/me/collections', 'POST', {
    entityId: null, intent: 'BRING_HOME', originalImageDataUrl: orange, takenAt: new Date().toISOString(),
    privateName: '收音机', idempotencyKey: randomUUID(),
  });
  const photo = memory.media.originalUrl;
  await b.error(endpoint, 409, 'CONFLICT', 'POST', { ...register, username: '晚霞_day' });
  await b.error(endpoint, 401, 'UNAUTHORIZED', 'POST', { ...login, password: randomUUID() });
  await b.error(photo, 401, 'UNAUTHORIZED');
  await app.stop();
  await app.start();
  assert.deepEqual(await a.session(), user);
  assert.deepEqual((await b.json<SessionResponse>(endpoint, 'POST', login)).user, user);
  await b.image(photo);
  assert.equal((await b.send(endpoint, 'POST', { action: 'logout' })).status, 204);
  await locked();
  await b.error(photo, 401, 'UNAUTHORIZED');
  await a.image(photo);
  assert.deepEqual((await b.json<SessionResponse>(endpoint, 'POST', login)).user, user);
  await b.image(photo);
});
