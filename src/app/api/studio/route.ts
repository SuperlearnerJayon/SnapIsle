import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { withUser, body } from '@/server/http';
import { creations, publish } from '@/server/harbor/gallery';

export function GET(req: NextRequest) {
  return withUser(req, creations);
}
export function PUT(req: NextRequest) {
  return withUser(req, async (s, user) => {
    const input = await body(req, z.object({ entityId: z.string().min(1).max(100), published: z.boolean() }));
    return publish(s, user, input.entityId, input.published);
  });
}
