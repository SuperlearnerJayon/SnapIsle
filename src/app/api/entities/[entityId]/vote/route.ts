import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { voteRequest } from '@/server/http/requests';
import { vote } from '@/server/naming';

export function PUT(request: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { entityId } = await params;
    const input = await body(request, voteRequest);
    return vote(store, userId, entityId, input);
  });
}
