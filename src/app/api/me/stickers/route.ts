import type { NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { listMyStickers } from '@/server/stickers';

export function GET(request: NextRequest) {
  return withUser(request, listMyStickers);
}
