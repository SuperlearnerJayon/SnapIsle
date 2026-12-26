import type { NextRequest } from 'next/server';
import { listEntityActions } from '@/server/actions';
import { parseRouteId } from '@/server/actions/requests';
import { withUser } from '@/server/http';

export function GET(request: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { entityId } = await params;
    return listEntityActions(store, userId, parseRouteId(entityId, 'entityId'));
  });
}
