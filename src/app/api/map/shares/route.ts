import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { createMapShareRequest } from '@/server/map/requests';
import { createMapShare } from '@/server/map/shares';

export function POST(request: NextRequest) {
  return withUser(request, async (store, userId) => {
    const input = await body(request, createMapShareRequest);
    return createMapShare(store, userId, input);
  });
}
