import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { qqGroupPatch } from '@/server/http/requests';
import { updateQqGroup } from '@/server/archive';

export function PATCH(request: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { entityId } = await params;
    return updateQqGroup(store, userId, entityId, await body(request, qqGroupPatch));
  });
}
