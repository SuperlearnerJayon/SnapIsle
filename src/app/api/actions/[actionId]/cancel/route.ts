import type { NextRequest } from 'next/server';
import { cancelAction } from '@/server/actions';
import { cancelActionRequest, parseRouteId } from '@/server/actions/requests';
import { body, withUser } from '@/server/http';

export function POST(request: NextRequest, { params }: { params: Promise<{ actionId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { actionId } = await params;
    const id = parseRouteId(actionId, 'actionId');
    const input = await body(request, cancelActionRequest);
    return cancelAction(store, userId, id, input);
  });
}
