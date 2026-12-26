import { z } from 'zod';
import { DomainError } from '@/server/errors';
import { prepareImageBytes, type PreparedImage } from '@/server/media';

const messages = {
  STICKER_UNAVAILABLE: '生图服务暂不可用或额度不足，已退还 Coins',
  STICKER_TIMEOUT: '生成贴纸超时，已退还 Coins',
  STICKER_FAILED: '生成贴纸失败，已退还 Coins',
};
export type StickerFailure = keyof typeof messages;
const unavailableReasons = {
  NOT_CONFIGURED: '生图服务尚未配置，请联系维护者；本次不扣币',
  QUOTA: '生图服务额度不足，请等待额度恢复；本次不扣币',
  RATE_LIMITED: '生图请求较多，请稍后再试；本次不扣币',
  UPSTREAM: '生图服务暂不可用，请稍后再试；本次不扣币',
};
export type StickerUnavailableReason = keyof typeof unavailableReasons;
export function stickerError(code: StickerFailure, reason?: string | null) {
  const known = reason && Object.hasOwn(unavailableReasons, reason) ? reason as StickerUnavailableReason : undefined;
  return new DomainError(code, code === 'STICKER_UNAVAILABLE' && known ? unavailableReasons[known] : messages[code],
    known ? { reason: known } : undefined);
}

const timeout = z.coerce.number().int().positive().max(2_147_483_647).default(60_000);
const config = z.object({
  baseUrl: z.string().trim().url(), key: z.string().trim().min(1), model: z.string().trim().min(1),
  timeoutMs: timeout,
});
const output = z.object({ data: z.array(z.object({ b64_json: z.string().min(1).base64() })).min(1) });
const providerError = z.object({ error: z.object({ code: z.string().optional(), type: z.string().optional() }) });

export interface StickerSubject { currentName: string; summary: string; caption: string }

export function stickerTimeoutMs(env: NodeJS.ProcessEnv): number {
  const parsed = timeout.safeParse(env.SNAPISLE_STICKER_TIMEOUT_MS);
  return parsed.success ? parsed.data : 60_000;
}

export async function generateSticker(
  { currentName, summary, caption }: StickerSubject, env: NodeJS.ProcessEnv = process.env,
): Promise<PreparedImage> {
  const settings = config.safeParse({
    baseUrl: env.IMAGE_API_BASE_URL, key: env.IMAGE_API_KEY, model: env.OPENAI_IMAGE_MODEL,
    timeoutMs: env.SNAPISLE_STICKER_TIMEOUT_MS,
  });
  if (!settings.success) throw stickerError('STICKER_UNAVAILABLE', 'NOT_CONFIGURED');
  const { baseUrl, key, model, timeoutMs } = settings.data;
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const prompt = `生成一张可爱的方形表情贴纸，主体突出，仅在提供配文时添加配文。素材：${JSON.stringify({ currentName, summary, caption })}`;
    const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/images/generations`, {
      method: 'POST', signal, redirect: 'error', cache: 'no-store',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, n: 1, prompt }),
    }).catch(() => { throw stickerError('STICKER_UNAVAILABLE', 'UPSTREAM'); });
    const payload: unknown = await response.json().catch(() => null);
    signal.throwIfAborted();
    if (response.status === 408 || response.status === 504) throw stickerError('STICKER_TIMEOUT');
    const error = providerError.safeParse(payload);
    const quota = error.success && [error.data.error.code, error.data.error.type]
      .some(value => value && /quota|insufficient_balance|billing_hard_limit_reached/.test(value));
    if (quota || response.status === 402) throw stickerError('STICKER_UNAVAILABLE', 'QUOTA');
    if (response.status === 429) throw stickerError('STICKER_UNAVAILABLE', 'RATE_LIMITED');
    if ([401, 403, 503].includes(response.status)) throw stickerError('STICKER_UNAVAILABLE', 'UPSTREAM');
    if (!response.ok || error.success) throw stickerError('STICKER_FAILED');
    const bytes = Buffer.from(output.parse(payload).data[0].b64_json, 'base64');
    return await prepareImageBytes(bytes);
  } catch (error) {
    if (signal.aborted) throw stickerError('STICKER_TIMEOUT');
    if (error instanceof DomainError && error.code !== 'VALIDATION_ERROR') throw error;
    throw stickerError('STICKER_FAILED');
  }
}
