import assert from 'node:assert/strict';
import { calculatePopularity } from '../../../src/server/popularity';

export function verifyDecay() {
  const today = '2026-12-26T00:00:00.000Z';
  const daysAgo = (days: number) => new Date(Date.parse(today) - days * 86_400_000).toISOString();
  const old = { nameId: 'old', createdAt: daysAgo(730), votes: Array<string>(20).fill(daysAgo(730)) };
  const fresh = { nameId: 'fresh', createdAt: today, votes: Array<string>(8).fill(today) };
  const result = calculatePopularity([old, fresh], 'old', today);
  assert.equal(result.currentNameId, 'fresh');
  assert.ok(Math.abs(result.scores.old - 1.20278) < 0.001);
  assert.equal(result.scores.fresh, 8);

  // 两张半年前的票抵一张新票。反向传入，避免把数组顺序误当作提名顺序。
  const tie = [{ ...fresh, votes: [today] }, { ...old, votes: [daysAgo(180), daysAgo(180)] }];
  assert.equal(calculatePopularity(tie, 'fresh', today).currentNameId, 'fresh');
  assert.equal(calculatePopularity(tie, 'old', today).currentNameId, 'old');
  assert.equal(calculatePopularity(tie, null, today).currentNameId, 'old');
}
