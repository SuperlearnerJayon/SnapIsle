import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { identifyRequest } from '@/server/http/requests';
import { identify } from '@/server/recognition';

export function POST(request: NextRequest) {
  return withUser(request, async (store) => {
    const input = await body(request, identifyRequest);
    return identify(store, input);
  });
}
