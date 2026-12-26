import { NextResponse, type NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { getModel, requestModel } from '@/server/entity-models';

type Context = { params: Promise<{ entityId: string }> };

export function GET(request: NextRequest, { params }: Context) {
  return withUser(request, async store => getModel(store, (await params).entityId));
}

export function POST(request: NextRequest, { params }: Context) {
  return withUser(request, async (store, userId) => {
    const result = requestModel(store, userId, (await params).entityId);
    return NextResponse.json(result, { status: result.status === 'READY' ? 200 : 202 });
  });
}
