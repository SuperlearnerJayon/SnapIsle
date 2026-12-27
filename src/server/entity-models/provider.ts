import { z } from 'zod';
import type { EntityThreeModelSpec } from '@/contracts/types';
import { readOpenAIStream } from '@/server/recognition/stream';
import { imageModelSettings, type ImageModelSettings } from '@/server/models';
import { geometryPrompt, parseGeometry } from './geometry';

const text = z.string().trim().min(1);
export type ModelSettings = ImageModelSettings;

export function modelSettings(env: NodeJS.ProcessEnv): ModelSettings {
  if (env.SNAPISLE_MODEL3D_PROVIDER !== 'openai') {
    throw new Error('请设置 SNAPISLE_MODEL3D_PROVIDER=openai 启用建模');
  }
  return imageModelSettings(env, env.SNAPISLE_MODEL3D_TIMEOUT_MS ?? 180_000);
}

const completion = z.object({ choices: z.array(z.object({ message: z.object({ content: text }) })).min(1) });
export type Outcome = { spec: EntityThreeModelSpec } | {
  errorCode: 'MODEL_TIMEOUT' | 'MODEL_PARSE_FAILED' | 'MODEL_REQUEST_FAILED' | 'MODEL_SOURCE_FAILED';
};

/** 发图前核验来源。无效的响应直接结束任务，重试由用户发起。 */
export async function generateModel(settings: ModelSettings, thumbnail: Buffer, authorized: () => boolean): Promise<Outcome> {
  if (!authorized()) return { errorCode: 'MODEL_SOURCE_FAILED' };
  const { baseUrl, key, model, timeoutMs } = settings;
  const signal = AbortSignal.timeout(timeoutMs);
  const url = `data:image/webp;base64,${thumbnail.toString('base64')}`;
  const messages = [
    { role: 'system', content: geometryPrompt },
    { role: 'user', content: [{ type: 'image_url', image_url: { url } }] },
  ];
  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, stream: true,
        response_format: { type: 'json_object' }, messages }),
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
    const content = stream ? await readOpenAIStream(response.body)
      : completion.parse(await response.json()).choices[0].message.content;
    return { spec: parseGeometry(JSON.parse(content)) };
  } catch {
    return { errorCode: signal.aborted ? 'MODEL_TIMEOUT' : 'MODEL_PARSE_FAILED' };
  }
}
