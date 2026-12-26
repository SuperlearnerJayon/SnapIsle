import type { NextRequest } from 'next/server';
import { z } from 'zod';
import type { CreateCommentRequest } from '@/contracts/types';
import { createComment } from '@/server/archive/comments';
import { body, withUser } from '@/server/http';

const commentRequest: z.ZodType<CreateCommentRequest> = z.object({
  body: z.string().trim().min(1),
});

export function POST(request: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { entityId } = await params;
    const input = await body(request, commentRequest);
    return createComment(store, userId, entityId, input);
  });
}
