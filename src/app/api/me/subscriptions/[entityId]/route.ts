import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { setSubscription } from '@/server/archive/subscriptions';
import { body, withUser } from '@/server/http';

const subscription = z.object({ subscribed: z.boolean() }).strict();

export function PUT(request: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { entityId } = await params;
    const { subscribed } = await body(request, subscription);
    return setSubscription(store, userId, entityId, subscribed);
  });
}
