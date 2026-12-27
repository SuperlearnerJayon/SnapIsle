import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { withUser, body } from '@/server/http';
import { harbor, setOpen } from '@/server/harbor/port';

export function GET(req: NextRequest) {
  return withUser(req, harbor);
}
export function PUT(req: NextRequest) {
  return withUser(req, async (s, user) => setOpen(s, user, (await body(req, z.object({ open: z.boolean() }))).open));
}
