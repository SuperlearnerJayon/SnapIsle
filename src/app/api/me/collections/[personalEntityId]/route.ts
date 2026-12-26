import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { collectionPatch } from '@/server/http/requests';
import { updateCollection } from '@/server/island';

export function PATCH(request: NextRequest, { params }: { params: Promise<{ personalEntityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { personalEntityId } = await params;
    return updateCollection(store, userId, personalEntityId, await body(request, collectionPatch));
  });
}
