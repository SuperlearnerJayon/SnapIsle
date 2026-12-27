import { z } from 'zod';
import { DomainError } from '@/server/errors';

const imageConfig = z.object({
  baseUrl: z.string().url(),
  key: z.string().trim().min(1),
  timeoutMs: z.coerce.number().int().positive().max(2_147_483_647),
});

/** 所有图片只发往同一 OpenAI 兼容接口。纯文本建议有独立配置。 */
export function imageModelSettings(env: NodeJS.ProcessEnv, timeoutMs: string | number) {
  const result = imageConfig.safeParse({
    baseUrl: env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
    key: env.OPENAI_API_KEY,
    timeoutMs,
  });
  if (!result.success) {
    throw new DomainError('INTERNAL_ERROR', `图像模型配置无效：${result.error.issues[0].path.join('.')}`);
  }
  return { ...result.data, model: 'gpt-6.3-astra' as const };
}

export type ImageModelSettings = ReturnType<typeof imageModelSettings>;
