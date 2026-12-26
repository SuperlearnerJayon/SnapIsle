import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { listFlash, updateFlash, command } from '@/server/play/flash';
export function GET(req: NextRequest) {
  return withUser(req, (s, u) => listFlash(s, u, req.nextUrl.searchParams.get('entityId')));
}
export function POST(req: NextRequest) {
  return withUser(req, async (s, u) => updateFlash(s, u, await body(req, command)));
}
