import { z } from 'zod';
import { DomainError } from '@/server/errors';

const chunk = z.object({
  choices: z.array(z.object({
    delta: z.object({ content: z.string().nullish() }),
    finish_reason: z.string().nullish(),
  })),
});

async function* events(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        pending += decoder.decode();
        if (pending) yield pending;
        return;
      }
      pending += decoder.decode(value, { stream: true });
      // 一个空行结束一帧，CRLF 算作一次换行。
      const frames = pending.split(/(?:\r\n|\r(?!\n)|\n){2}/);
      pending = frames.pop() ?? '';
      yield* frames;
    }
  } finally {
    // 收到 [DONE] 后可以结束读取，即使上游暂未关闭连接。
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function readOpenAIStream(body: ReadableStream<Uint8Array> | null): Promise<string> {
  try {
    if (!body) throw new SyntaxError('SSE 响应缺少响应体');
    const fragments: string[] = [];
    let stopped = false;
    for await (const frame of events(body)) {
      const data = frame.split(/\r\n?|\n/)
        .filter(line => line === 'data' || line.startsWith('data:'))
        .map(line => line.slice(5).replace(/^ /, ''))
        .join('\n');
      if (!data) continue;
      if (data.trim() === '[DONE]') return fragments.join('');

      const { choices: [choice] } = chunk.parse(JSON.parse(data));
      if (!choice) continue; // 用量帧没有 choice。
      if (choice.delta.content != null) fragments.push(choice.delta.content);
      if (choice.finish_reason === 'stop') stopped = true;
      else if (choice.finish_reason != null) throw new SyntaxError('模型未正常结束');
    }
    if (!stopped) throw new SyntaxError('SSE 响应缺少结束帧');
    return fragments.join('');
  } catch {
    throw new DomainError('IDENTIFY_PARSE_FAILED', '识图流式响应不完整或格式无效');
  }
}
