import type { NextRequest } from 'next/server';
import { z } from 'zod';
import type { AiSuggestRequest } from '@/contracts/types';
import { body, withUser } from '@/server/http';
import { suggest } from '@/server/suggest';

const suggestRequest: z.ZodType<AiSuggestRequest> = z.object({
  kind: z.enum(['NAME', 'WISH']),
  visualSummary: z.string().trim().min(1),
  entityName: z.string().trim().min(1).optional(),
});

export function POST(request: NextRequest) {
  return withUser(request, async () => {
    const input = await body(request, suggestRequest);
    return suggest(input, process.env);
  });
}
