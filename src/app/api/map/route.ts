import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { getMap } from '@/server/map';
import { readMapQuery } from '@/server/map/requests';

export function GET(request: NextRequest) {
  return withUser(request, (store, userId) => {
    const query = readMapQuery(request.nextUrl.searchParams);
    const shareCode = request.headers.get('X-Map-Share')?.trim();
    return getMap(store, userId, query, shareCode);
  });
}
