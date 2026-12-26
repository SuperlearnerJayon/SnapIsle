import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { ApiError, ApiErrorCode, SessionResponse } from '@/contracts/types';
import { getStore, type Store } from '@/server/db';
import { DomainError } from '@/server/errors';
import { enterIsland, findUser } from '@/server/session';

const cookie = 'snapisle_session';
const statusCode: Record<ApiErrorCode, number> = {
  UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION_ERROR: 400,
  NON_PHYSICAL_ENTITY: 422, IDENTIFY_TIMEOUT: 504, IDENTIFY_PARSE_FAILED: 502, IDENTIFY_INCONCLUSIVE: 409,
  IDENTIFY_UNAVAILABLE: 503, MODEL_UNAVAILABLE: 503,
  INSUFFICIENT_COINS: 409, ALREADY_SETTLED: 409, INVALID_STATE_TRANSITION: 409,
  STICKER_FAILED: 502, STICKER_UNAVAILABLE: 503, STICKER_TIMEOUT: 504,
  CONFLICT: 409, INTERNAL_ERROR: 500,
};

export async function body<T>(request: NextRequest, schema: z.ZodType<T>): Promise<T> {
  const value: unknown = await request.json().catch(() => {
    throw new DomainError('VALIDATION_ERROR', '请求正文必须是 JSON');
  });
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const field = parsed.error.issues[0].path.join('.') || '请求正文';
    throw new DomainError('VALIDATION_ERROR', `${field} 格式不正确`);
  }
  return parsed.data;
}

async function respond<T>(action: () => T | Promise<T>): Promise<Response> {
  let response: Response;
  try {
    const result = await action();
    response = result instanceof Response ? result : NextResponse.json(result);
  } catch (error) {
    const { code, message, details } = error instanceof DomainError
      ? error : new DomainError('INTERNAL_ERROR', '服务暂时不可用，请稍后重试');
    response = NextResponse.json<ApiError>({ code, message, details }, { status: statusCode[code] });
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export function startSession(request: NextRequest) {
  return respond(() => {
    const { user, sessionId } = enterIsland(getStore(), request.cookies.get(cookie)?.value);
    const response = NextResponse.json<SessionResponse>({ user });
    response.cookies.set(cookie, sessionId, {
      httpOnly: true, sameSite: 'lax', path: '/', maxAge: 365 * 24 * 3600,
      secure: request.nextUrl.protocol === 'https:',
    });
    return response;
  });
}

export function withUser<T>(request: NextRequest, action: (store: Store, userId: string) => T | Promise<T>) {
  return respond(() => {
    const store = getStore();
    const user = findUser(store, request.cookies.get(cookie)?.value);
    if (!user) throw new DomainError('UNAUTHORIZED', '请先进入小岛');
    return action(store, user.userId);
  });
}
