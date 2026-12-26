import type { NextRequest } from 'next/server';
import { createAction } from '@/server/actions';
import { createActionRequest } from '@/server/actions/requests';
import { body, withUser } from '@/server/http';

export function POST(request: NextRequest) {
  return withUser(request, async (store, userId) => {
    const input = await body(request, createActionRequest);
    return createAction(store, userId, input);
  });
}
