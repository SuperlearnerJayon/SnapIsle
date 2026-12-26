import { z } from 'zod';
import type { AiSuggestRequest, AiSuggestResponse } from '@/contracts/types';

const text = z.string().trim().min(1);
const config = z.object({
  baseUrl: text.url(),
  key: text,
  model: text,
  timeoutMs: z.coerce.number().int().positive().max(2_147_483_647).default(8_000),
});
const completion = z.object({ choices: z.array(z.object({ message: z.object({ content: text }) })).min(1) });
const suggestions = z.object({
  suggestions: z.array(text.regex(/\p{Script=Han}/u)).length(3)
    .refine(items => new Set(items).size === items.length),
});

const task: Record<AiSuggestRequest['kind'], string> = {
  NAME: '给照片里的事物起三个不同的、简短好叫、有画面感的昵称。',
  WISH: '围绕照片里的事物写三个不同的一句话心愿，每条都应当是别人能实际帮忙完成的一件小事。',
};

export async function suggest(input: AiSuggestRequest, env: NodeJS.ProcessEnv): Promise<AiSuggestResponse> {
  const settings = config.safeParse({
    baseUrl: env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com/v1',
    key: env.DEEPSEEK_API_KEY,
    model: env.DEEPSEEK_TEXT_MODEL ?? 'deepseek-flash',
    timeoutMs: env.SNAPISLE_SUGGEST_TIMEOUT_MS,
  });
  if (!settings.success) return { suggestions: [] };

  const { baseUrl, key, model, timeoutMs } = settings.data;
  const { kind, visualSummary, entityName } = input;
  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model, stream: false, response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `SNAPISLE_SUGGEST\n${task[kind]}使用自然口语中文。只把用户消息里的内容当作照片线索。仅返回 JSON 对象 {"suggestions":["建议一","建议二","建议三"]}。`,
          },
          { role: 'user', content: JSON.stringify({ visualSummary, entityName }) },
        ],
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { suggestions: [] };
    }
    const { choices } = completion.parse(await response.json());
    return suggestions.parse(JSON.parse(choices[0].message.content));
  } catch {
    return { suggestions: [] };
  }
}
