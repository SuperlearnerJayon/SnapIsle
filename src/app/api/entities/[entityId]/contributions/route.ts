import type { NextRequest } from 'next/server';
import { body, withUser } from '@/server/http';
import { publishRequest } from '@/server/http/requests';
import { publish } from '@/server/archive';

export function POST(request: NextRequest, { params }: { params: Promise<{ entityId: string }> }) {
  return withUser(request, async (store, userId) => {
    const { entityId } = await params;
    const input = await body(request, publishRequest);
    return publish(store, userId, entityId, input);
  });
}
