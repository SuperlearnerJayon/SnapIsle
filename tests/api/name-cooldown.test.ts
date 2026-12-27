import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { getNaming, initializeName, namingSchema, vote } from '../../src/server/naming';

test('满 7×24 小时可以续投或换名，始终只有一张有效票', t => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  const store = { db, uploadDir: '' };
  db.exec(`
    CREATE TABLE users(userId TEXT PRIMARY KEY);
    CREATE TABLE entities(entityId TEXT PRIMARY KEY, currentName TEXT, updatedAt TEXT);
    INSERT INTO users VALUES ('u');
    INSERT INTO entities VALUES ('e', '小桥', NULL);
    ${namingSchema}
  `);
  const now = '2026-12-27T16:45:12.345Z';
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(now) });
  initializeName(store, 'e', '小桥', now);
  const first = vote(store, 'u', 'e', { newName: '小桥' });
  assert.equal(first.nextVoteAt, '2027-01-03T16:45:12.345Z');
  t.mock.timers.tick(604_799_999);
  assert.throws(() => vote(store, 'u', 'e', { newName: '石桥' }), { code: 'VOTE_COOLDOWN' });
  const duplicate = vote(store, 'u', 'e', { newName: '小桥' });
  assert.equal(duplicate.names[0].totalLikes, 1);
  assert.equal(duplicate.nextVoteAt, first.nextVoteAt);
  t.mock.timers.tick(1);
  assert.equal(getNaming(store, 'e', 'u', new Date().toISOString()).nextVoteAt, null);
  const renewed = vote(store, 'u', 'e', { nameId: first.names[0].nameId });
  assert.equal(renewed.names[0].totalLikes, 2);
  assert.equal(renewed.names[0].popularityScore, 1);
  t.mock.timers.tick(604_800_000);
  const switched = vote(store, 'u', 'e', { newName: '石桥' });
  assert.equal(switched.currentName, '石桥');
  assert.deepEqual(switched.names.map(n => [n.viewerVoted, n.popularityScore]), [[true, 1], [false, 0]]);
});
