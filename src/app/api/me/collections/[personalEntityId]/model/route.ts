import { NextResponse, type NextRequest } from 'next/server';
import { withUser } from '@/server/http';
import { privateModel } from '@/server/entity-models/private';

type Context = { params: Promise<{ personalEntityId: string }> };

export function GET(request: NextRequest, { params }: Context) {
  return withUser(request, async (store, user) => privateModel(store, user, (await params).personalEntityId, false));
}

export function POST(request: NextRequest, { params }: Context) {
  return withUser(request, async (store, user) => {
    const result = privateModel(store, user, (await params).personalEntityId, true);
    return NextResponse.json(result, { status: result.status === 'READY' ? 200 : 202 });
  });
}
