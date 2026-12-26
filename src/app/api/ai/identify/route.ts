import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { identifyRequest } from '@/server/http/requests';
import { identify } from '@/server/recognition';
import { identifyAvailable } from '@/server/recognition/model';

export function GET(request: NextRequest) {
  return withUser(request, () => ({ available: identifyAvailable() }));
}

export function POST(request: NextRequest) {
  return withUser(request, async (store) => {
    const input = await body(request, identifyRequest);
    return identify(store, input);
  });
}
