import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { listMemories } from '@/server/island';

export function GET(request: NextRequest) {
  return withUser(request, listMemories);
}
