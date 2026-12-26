import { after, type NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { createRequest } from '@/server/http/requests';
import { enrichPublicContribution } from '@/server/recognition/enrichment';
import { createEntity } from '@/server/archive';

export function POST(request: NextRequest) {
  return withUser(request, async (store, userId) => {
    const input = await body(request, createRequest);
    const result = await createEntity(store, userId, input);
    after(() => enrichPublicContribution(store, result.contribution.contributionId));
    return result;
  });
}
