import { z } from 'zod';
import type { EntityThreeModelSpec } from '@/contracts/types';
import { readOpenAIStream } from '@/server/recognition/stream';
import { geometryPrompt, parseGeometry } from './geometry';

const text = z.string().trim().min(1);
const config = z.object({
  provider: z.enum(['openai', 'deepseek']), model: text,
  timeoutMs: z.coerce.number().int().positive().max(2_147_483_647).default(180_000),
  baseUrl: text.url(), key: text,
});
export type ModelSettings = z.infer<typeof config>;

export function modelSettings(env: NodeJS.ProcessEnv): ModelSettings {
  const provider = env.SNAPISLE_MODEL3D_PROVIDER;
  const result = config.safeParse({
    provider, model: env.SNAPISLE_MODEL3D_MODEL, timeoutMs: env.SNAPISLE_MODEL3D_TIMEOUT_MS,
    ...(provider === 'openai' ? {
      baseUrl: env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1', key: env.OPENAI_API_KEY,
    } : {
      baseUrl: env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com/v1', key: env.DEEPSEEK_API_KEY,
    }),
  });
  if (!result.success) throw new Error(`3D 模型配置无效：${result.error.issues[0].path.join('.')}`);
  return result.data;
}

const completion = z.object({ choices: z.array(z.object({ message: z.object({ content: text }) })).min(1) });
export type Outcome = { spec: EntityThreeModelSpec } | {
  errorCode: 'MODEL_TIMEOUT' | 'MODEL_PARSE_FAILED' | 'MODEL_REQUEST_FAILED' | 'MODEL_SOURCE_FAILED';
};

export async function generateModel(settings: ModelSettings, thumbnail: Buffer): Promise<Outcome> {
  const { baseUrl, key, model, provider, timeoutMs } = settings;
  const signal = AbortSignal.timeout(timeoutMs);
  const url = `data:image/webp;base64,${thumbnail.toString('base64')}`;
  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model, ...(provider === 'openai' ? { stream: true } : {}),
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: geometryPrompt },
          { role: 'user', content: [{ type: 'image_url', image_url: { url } }] },
        ],
      }),
    });
  } catch {
    return { errorCode: signal.aborted ? 'MODEL_TIMEOUT' : 'MODEL_REQUEST_FAILED' };
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    return { errorCode: [408, 504].includes(response.status) ? 'MODEL_TIMEOUT' : 'MODEL_REQUEST_FAILED' };
  }
  try {
    const stream = response.headers.get('content-type')?.toLowerCase().startsWith('text/event-stream');
    const content = provider === 'openai' && stream
      ? await readOpenAIStream(response.body)
      : completion.parse(await response.json()).choices[0].message.content;
    return { spec: parseGeometry(JSON.parse(content)) };
  } catch {
    return { errorCode: signal.aborted ? 'MODEL_TIMEOUT' : 'MODEL_PARSE_FAILED' };
  }
}
