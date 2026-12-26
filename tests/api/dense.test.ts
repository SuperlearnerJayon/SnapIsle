import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { CreatePublicEntityResponse, IdentifyResult, ListMyCollectionsResponse } from '../../src/contracts/types';
import { DemoServer } from './support/server';
import { startModel, type Scenario } from './dense/model';
import { checkThumb, crop, inspect, photo, type Picture } from './dense/photos';

const school = '珞珈大学';
const center = { lat: 30.5371, lng: 114.3652, zoneLabel: school, source: 'GPS' };
const stages = ['fingerprint', 'shortlist', 'rank'];

async function campus(t: TestContext, count: number, marked?: number) {
  const model = await startModel(marked);
  t.after(() => model.close());
  const server = new DemoServer(model.url);
  t.after(() => server.stop());
  await server.start(); // 每组独占空库，避免种子图占用格子。
  const owner = server.browser();
  const viewer = server.browser();
  await owner.session();
  await viewer.session();
  const cats: CreatePublicEntityResponse[] = [];
  const thumbs = new Map<number, Picture>();
  for (let i = 0; i < count; i++) {
    const cat = await owner.json<CreatePublicEntityResponse>('/api/entities', 'POST', {
      creationReason: 'NO_MATCH', initialPublicName: `橘猫${i}`, summary: '珞珈大学的橘猫', modelHint: 'cat',
      location: { ...center, lat: center.lat + (i === marked ? 0.04 : i * 0.0001) },
      idempotencyKey: `campus-cat-${i}`, originalImageDataUrl: await photo(i),
    });
    cats.push(cat);
    const thumb = await inspect(await viewer.image(cat.contribution.media.thumbUrl));
    assert.equal(thumb.id, i);
    thumbs.set(i, thumb);
  }
  const deadline = Date.now() + 5000;
  while (model.archived.size < count && Date.now() < deadline) {
    model.verify();
    await delay(25);
  }
  model.verify();
  assert.equal(model.archived.size, count, '建档后应自动提取每张公开图的特征');
  for (const image of model.archived.values()) checkThumb(image, thumbs);
  const cropImageDataUrl = await photo(crop);
  async function identify(scenario: Scenario, hints: object = { areaHint: school }) {
    model.use(scenario);
    const response = await viewer.send('/api/ai/identify', 'POST', { cropImageDataUrl, ...hints });
    model.verify();
    return response;
  }
  async function revoke(id: number) {
    await owner.json(`/api/contributions/${cats[id].contribution.contributionId}`, 'DELETE');
    await viewer.error(cats[id].contribution.media.thumbUrl, 404, 'NOT_FOUND');
  }
  return { cats, thumbs, viewer, identify, revoke, calls: model.calls };
}

async function expectError(response: Response, status: number, code: string) {
  const body = await response.json();
  assert.equal(response.status, status);
  assert.equal(body.code, code);
  assert.notEqual(body.canCreatePublicEntity, true);
}

test('百猫：唯一鼻斑仅见于自动提取，最远且粗排漏选仍保留精排席位', { timeout: 120_000 }, async t => {
  const marked = 0;
  const { cats, thumbs, calls, identify, viewer } = await campus(t, 100, marked);
  const scenario: Scenario = {
    shortlist(cells) {
      assert.ok(cells.includes(marked), '唯一标记猫必须进入拼图');
      return cells.flatMap((id, i) => id > 0 && id < cats.length ? [i + 1] : []).slice(0, 4);
    },
    rank(images) {
      for (const { image } of images) checkThumb(image, thumbs);
      const target = images.find(p => p.image.id === marked);
      assert.ok(target, '粗排漏选不应丢掉唯一标记');
      return { status: 'MATCHED', candidates: [{ number: target.number, confidence: 0.99, reason: '鼻尖黑斑一致' }] };
    },
  };
  for (const hints of [{ location: center }, { areaHint: school }]) {
    const response = await identify(scenario, hints);
    assert.deepEqual(calls, stages);
    assert.equal(response.status, 200);
    const result: IdentifyResult = await response.json();
    assert.equal(result.status, 'MATCHED');
    assert.equal(result.canCreatePublicEntity, false);
    const [first] = result.candidates;
    assert.equal(first.entityId, cats[marked].entity.entityId);
    if (hints.location) assert.ok(first.distanceMeters !== null && first.distanceMeters > 3000);
    else assert.ok(result.candidates.every(c => c.distanceMeters === null));
  }
  assert.deepEqual((await viewer.json<ListMyCollectionsResponse>('/api/me/collections')).items, []);
});

test('二十只同分橘猫：拼图、精排编号、保守结论与授权', { timeout: 90_000 }, async t => {
  const { identify, calls, revoke, cats, thumbs } = await campus(t, 20);
  const numbers = [19, 2, 17, 11];
  let selected: number[] = [];
  function shortlist(cells: number[]) {
    assert.equal(cells.length, 32, '一次粗排应有两张 4×4 拼图');
    assert.deepEqual(new Set(cells.slice(0, 20)), new Set(thumbs.keys()), '前二十格应覆盖所有不同的猫');
    assert.ok(cells.slice(20).every(id => !thumbs.has(id)), '尾部空格不能重复填图');
    selected = numbers.map(n => cells[n - 1]);
    return numbers;
  }
  await t.test('跨两张拼图提名，独立图按本轮编号回映；同校同色仍待确认', async () => {
    const response = await identify({ shortlist, rank(images) {
      for (const { image } of images) checkThumb(image, thumbs);
      const ids = new Set(images.map(p => p.image.id));
      assert.equal(ids.size, images.length);
      assert.ok(selected.every(id => ids.has(id)), '粗排选中的四张独立图均须进入精排');
      const candidates = selected.slice(0, 2).map((id, i) => {
        const entry = images.find(p => p.image.id === id);
        assert.ok(entry);
        return { number: entry.number, confidence: 0.65 - i * 0.05, reason: '同为橘色，鼻尖细节不清' };
      });
      return { status: 'AMBIGUOUS', candidates };
    } }, { areaHint: school });
    assert.deepEqual(calls, stages);
    assert.equal(response.status, 200);
    const result: IdentifyResult = await response.json();
    assert.equal(result.status, 'AMBIGUOUS');
    assert.equal(result.canCreatePublicEntity, false);
    assert.deepEqual(new Set(result.candidates.map(c => c.entityId)), new Set(selected.slice(0, 2).map(id => cats[id].entity.entityId)));
    assert.ok(result.candidates.every(c => c.reason.trim() && c.distanceMeters === null));
  });
  for (const bad of [[1, 33], [2, 2], [1, 21], [], [1, 2, 3, 4, 5]]) {
    await t.test(`拒绝粗排名单 ${JSON.stringify(bad)}，不发精排`, async () => {
      const response = await identify({ shortlist: () => bad, rank: () => assert.fail('错误编号仍进精排') });
      await expectError(response, 502, 'IDENTIFY_PARSE_FAILED');
      assert.deepEqual(calls, stages.slice(0, 2));
    });
  }
  await t.test('精排不得复用拼图格号', async () => {
    const response = await identify({ shortlist, rank: () => ({ status: 'MATCHED',
      candidates: [{ number: 19, confidence: 0.99, reason: '毛色一致' }] }) });
    await expectError(response, 502, 'IDENTIFY_PARSE_FAILED');
    assert.deepEqual(calls, stages);
  });
  await t.test('精排无法判断不开放建档', async () => {
    const response = await identify({ shortlist, rank: () => ({ status: 'INCONCLUSIVE', candidates: [] }) });
    await expectError(response, 409, 'IDENTIFY_INCONCLUSIVE');
    assert.deepEqual(calls, stages);
  });
  await t.test('仅同色同校，精排自报高置信也不能认定同一只', async () => {
    const response = await identify({ shortlist, rank: () => ({ status: 'MATCHED',
      candidates: [{ number: 1, confidence: 0.99, reason: '同校的橘猫' }] }) });
    assert.deepEqual(calls, stages);
    assert.equal(response.status, 200);
    const result: IdentifyResult = await response.json();
    assert.equal(result.status, 'AMBIGUOUS');
    assert.ok(result.candidates.length);
    assert.equal(result.canCreatePublicEntity, false);
  });
  await t.test('仅同色同校，模型给出 NO_MATCH 也不能直接放行建档', async () => {
    const response = await identify({ shortlist, rank: () => ({ status: 'NO_MATCH', candidates: [] }) });
    assert.deepEqual(calls, stages);
    if (response.status === 409) return expectError(response, 409, 'IDENTIFY_INCONCLUSIVE');
    assert.equal(response.status, 200);
    const result: IdentifyResult = await response.json();
    assert.equal(result.status, 'AMBIGUOUS');
    assert.ok(result.candidates.length);
    assert.equal(result.canCreatePublicEntity, false);
  });
  await t.test('粗排返回前撤回被选中的图，精排不能再发', async () => {
    const response = await identify({ async shortlist(cells) {
      shortlist(cells);
      await revoke(selected[0]);
      return numbers;
    }, rank: () => assert.fail('撤回后仍向精排发送参照') });
    await expectError(response, 409, 'CONFLICT');
    assert.deepEqual(calls, stages.slice(0, 2));
  });
  await t.test('精排期间撤图，不能把失效结果返回用户', async () => {
    const response = await identify({ shortlist: () => [1, 2], async rank(images) {
      await revoke(images[0].image.id);
      return { status: 'AMBIGUOUS', candidates: images.map(({ number }) => ({ number, confidence: 0.6, reason: '橘色' })) };
    } });
    await expectError(response, 409, 'CONFLICT');
    assert.deepEqual(calls, stages);
  });
});
