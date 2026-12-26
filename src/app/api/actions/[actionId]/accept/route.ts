import type { NextRequest } from 'next/server';
import { acceptAction } from '@/server/actions';
import { acceptActionRequest, parseRouteId } from '@/server/actions/requests';
import { body, withUser } from '@/server/http';

export function POST(request: NextRequest, { params }: { params: Promise<{ actionId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { actionId } = await params;
    const id = parseRouteId(actionId, 'actionId');
    const input = await body(request, acceptActionRequest);
    return acceptAction(store, userId, id, input);
  });
}
