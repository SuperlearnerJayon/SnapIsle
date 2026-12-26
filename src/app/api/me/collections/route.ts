import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { saveRequest } from '@/server/http/requests';
import { listCollections, saveToIsland } from '@/server/island';

export function GET(request: NextRequest) {
  return withUser(request, listCollections);
}

export function POST(request: NextRequest) {
  return withUser(request, async (store, userId) => {
    const input = await body(request, saveRequest);
    return saveToIsland(store, userId, input);
  });
}
