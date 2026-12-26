import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { readSubscription } from '@/server/archive/subscriptions';
import { body, withUser } from '@/server/http';

const read = z.object({ contributionId: z.string().trim().min(1) }).strict();

export function POST(request: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { entityId } = await params;
    const { contributionId } = await body(request, read);
    return readSubscription(store, userId, entityId, contributionId);
  });
}
