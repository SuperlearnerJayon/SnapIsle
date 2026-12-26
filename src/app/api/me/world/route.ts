import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { getWorld, saveWorld, layout } from '@/server/play/world';
export function GET(req: NextRequest) {
  return withUser(req, getWorld);
}
export function PUT(req: NextRequest) {
  return withUser(req, async (s, u) => saveWorld(s, u, await body(req, layout)));
}
