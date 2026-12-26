const HALF_LIFE_MS = 180 * 24 * 60 * 60 * 1000;

function scoreVotes(votes: string[], nowMs: number): number {
  // 补偿求和，避免同一批票因读取顺序不同出现累加误差。
  let score = 0;
  let correction = 0;
  for (const votedAt of votes) {
    const weight = 2 ** ((Date.parse(votedAt) - nowMs) / HALF_LIFE_MS);
    const delta = weight - correction;
    const next = score + delta;
    correction = (next - score) - delta;
    score = next;
  }
  return score;
}

/** 候选非空，votes 仅含有效票；提名、投票与计算时间均为 ISO 时间。 */
export function calculatePopularity(
  names: { nameId: string; createdAt: string; votes: string[] }[],
  currentNameId: string | null,
  now: string,
): { currentNameId: string; scores: Record<string, number> } {
  const nowMs = Date.parse(now);
  const scores = Object.fromEntries(
    names.map(({ nameId, votes }) => [nameId, scoreVotes(votes, nowMs)]),
  );
  const highest = names.reduce((max, n) => Math.max(max, scores[n.nameId]), 0);
  // 例如相差一个半衰期的两张旧票与一张新票，指数运算后末位可能不同。
  const tolerance = highest * Number.EPSILON * 16;
  const tied = names.filter(n => highest - scores[n.nameId] <= tolerance);
  const winner = tied.find(n => n.nameId === currentNameId) ?? tied.reduce((first, n) =>
    Date.parse(n.createdAt) < Date.parse(first.createdAt) ? n : first,
  );
  return { currentNameId: winner.nameId, scores };
}
