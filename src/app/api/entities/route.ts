import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { createRequest } from '@/server/http/requests';
import { createEntity } from '@/server/archive';

export function POST(request: NextRequest) {
  return withUser(request, async (store, userId) => {
    const input = await body(request, createRequest);
    return createEntity(store, userId, input);
  });
}
