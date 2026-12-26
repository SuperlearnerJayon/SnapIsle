import type { NextRequest } from 'next/server';
import { listMyActions } from '@/server/actions';
import { withUser } from '@/server/http';

export function GET(request: NextRequest) {
  return withUser(request, listMyActions);
}
