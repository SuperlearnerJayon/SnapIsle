import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { crop, inspect, type Picture } from './photos';

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
type Message = { role: string; content: string | Part[] };
type Ranked = { number: number; image: Picture };
export interface Scenario {
  shortlist(cells: number[]): number[] | Promise<number[]>;
  rank(images: Ranked[]): object | Promise<object>;
}

export async function startModel(marked?: number) {
  const archived = new Map<number, Picture>();
  const calls: string[] = [];
  let scenario: Scenario | undefined;
  let failure: unknown;

  async function respond(messages: Message[]) {
    const task = messages[0].content;
    assert.equal(messages[0].role, 'system');
    assert.ok(typeof task === 'string');
    const parts = messages.flatMap(m => Array.isArray(m.content) ? m.content : []);
    const photos = await Promise.all(parts.flatMap((part, i) => {
      if (part.type !== 'image_url') return [];
      const url = part.image_url.url;
      assert.match(url, /^data:image\/[^;]+;base64,/);
      return [inspect(Buffer.from(url.split(',')[1], 'base64')).then(image => ({ image, before: parts[i - 1] }))];
    }));
    if (task.startsWith('SNAPISLE_FINGERPRINT')) {
      assert.equal(photos.length, 1);
      const image = photos[0].image;
      if (image.id === crop) calls.push('fingerprint');
      else archived.set(image.id, image);
      const unique = marked !== undefined && (image.id === marked || image.id === crop);
      return {
        visualSummary: unique ? '鼻尖有黑斑的橘猫' : '橘猫', suggestedModelHint: 'cat',
        features: { category: '猫', colors: ['橘色'], patterns: [], marks: unique ? ['鼻尖黑斑'] : [],
          context: ['珞珈大学'], mobility: 'MOVABLE' },
      };
    }
    assert.ok(scenario);
    const references = photos.filter(p => p.image.id !== crop);
    assert.equal(photos.length - references.length, 1, '每轮必须带查询裁片');
    if (task.startsWith('SNAPISLE_SHORTLIST')) {
      calls.push('shortlist');
      assert.ok(references.length === 1 || references.length === 2);
      return { numbers: await scenario.shortlist(references.flatMap(p => p.image.cells)) };
    }
    assert.ok(task.startsWith('SNAPISLE_RANK'));
    calls.push('rank');
    assert.ok(references.length > 0 && references.length <= 5);
    const ranked = references.map(({ image, before }) => {
      assert.equal(before?.type, 'text');
      const { number } = JSON.parse(before.text);
      assert.ok(Number.isInteger(number));
      return { number, image };
    });
    assert.deepEqual(ranked.map(p => p.number).sort(), ranked.map((_, i) => i + 1));
    return scenario.rank(ranked);
  }

  const server = createServer(async (req, res) => {
    try {
      let body = '';
      for await (const chunk of req) body += chunk;
      const { messages, model, stream } = JSON.parse(body);
      assert.equal(model, 'gpt-6.3-astra');
      assert.equal(stream, true);
      const content = JSON.stringify(await respond(messages));
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content } }] }));
    } catch (error) {
      failure ??= error;
      res.writeHead(400).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return {
    url: `http://127.0.0.1:${address.port}/v1`, archived, calls,
    use(next: Scenario) { calls.length = 0; scenario = next; },
    verify() { if (failure) throw failure; },
    close() { server.close(); server.closeAllConnections(); },
  };
}
