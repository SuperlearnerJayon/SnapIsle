import type { NextRequest } from 'next/server';
import { replyToAction } from '@/server/actions';
import { parseRouteId, replyActionRequest } from '@/server/actions/requests';
import { body, withUser } from '@/server/http';

export function POST(request: NextRequest, { params }: { params: Promise<{ actionId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { actionId } = await params;
    const id = parseRouteId(actionId, 'actionId');
    const input = await body(request, replyActionRequest);
    return replyToAction(store, userId, id, input);
  });
}
