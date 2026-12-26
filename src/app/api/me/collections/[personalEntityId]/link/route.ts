import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { collectionLink } from '@/server/http/requests';
import { linkCollection } from '@/server/island';

export function POST(request: NextRequest, { params }: { params: Promise<{ personalEntityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { personalEntityId } = await params;
    return linkCollection(store, userId, personalEntityId, await body(request, collectionLink));
  });
}
