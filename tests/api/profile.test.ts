import assert from 'node:assert/strict';
import test from 'node:test';
import { getSharp } from '../../src/server/media';
import { DemoServer } from './support/server';

test('account profile edits are scoped, atomic and remove replaced portraits', async t => {
  const server = new DemoServer('');
  t.after(() => server.stop());
  await server.start();
  const owner = server.browser(), visitor = server.browser();
  const path = '/api/me/profile';
  await owner.error(path, 401, 'UNAUTHORIZED', 'PATCH', {});
  const before = await owner.session();
  const second = await visitor.session();
  for (const data of [{nickname:'  '}, {nickname:'test', userId:second.userId},
    {nickname:'test', avatar:'data:image/jpeg;base64,YWJj'}]) {
    await owner.error(path, 400, 'VALIDATION_ERROR', 'PATCH', data);
  }
  assert.equal((await owner.session()).nickname, before.nickname);
  const jpeg = await getSharp(1)({create:{width:12,height:18,channels:3,background:'red'}}).jpeg().toBuffer();
  await owner.json(path, 'PATCH', {nickname:' 白露 ',avatar:'data:image/jpeg;base64,'+jpeg.toString('base64')});
  const saved = await owner.session();
  assert.equal(saved.nickname, '白露');
  assert.equal((await visitor.session()).nickname, second.nickname);
  assert.ok(saved.avatarUrl);
  const media = await visitor.send(saved.avatarUrl, 'GET');
  assert.equal(media.headers.get('Content-Type'), 'image/webp');
  assert.equal((await getSharp(1)(Buffer.from(await media.arrayBuffer())).metadata()).width, 256);
  await owner.json(path, 'PATCH', {nickname:'微雨'});
  assert.equal((await owner.session()).avatarUrl, saved.avatarUrl);
  await owner.json(path, 'PATCH', {nickname:'微雨', avatar:null});
  assert.equal((await owner.session()).avatarUrl, null);
  await visitor.error(saved.avatarUrl, 404, 'NOT_FOUND');
});
