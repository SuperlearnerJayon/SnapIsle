import type { NextRequest } from 'next/server';
import { listSubscriptions } from '@/server/archive/subscriptions';
import { withUser } from '@/server/http';

export function GET(request: NextRequest) {
  return withUser(request, listSubscriptions);
}
