import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { withUser, body } from '@/server/http';
import { visit, common } from '@/server/harbor/visit';
import { follow } from '@/server/harbor/port';

type Context = { params: Promise<{ host: string }> };
export function GET(req: NextRequest, { params }: Context) {
  return withUser(req, async (s, user) => {
    const { host } = await params;
    return req.nextUrl.searchParams.has('common') ? common(s, user, host) : visit(s, user, host);
  });
}
export function PUT(req: NextRequest, { params }: Context) {
  return withUser(req, async (s, user) => {
    const { following } = await body(req, z.object({ following: z.boolean() }));
    return follow(s, user, (await params).host, following);
  });
}
