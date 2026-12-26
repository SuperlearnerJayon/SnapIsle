// 仅对独立、未播种的本机服务运行：TEST_ORIGIN=http://127.0.0.1:3237 node tests/e2e/capture-memory.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const base = process.env.TEST_ORIGIN;
if (!base || new URL(base).hostname !== '127.0.0.1') throw Error('TEST_ORIGIN 必须指向独立的本机空库服务');

const memories = '/api/me/memories';
const collections = '/api/me/collections';
const photo = join(__dirname, '../../scripts/fixtures/E19.webp');
const renamed = '窗边的银杏';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--enable-unsafe-swiftshader'],
  });
  let step = '检查空库';
  try {
    const page = await browser.newPage({ baseURL: base, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(12000);
    const button = (name) => page.getByRole('button', { name, exact: true });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route((url) => /^\/api\/ai\/identify\/?$/.test(url.pathname), (route) => {
      errors.push(`${step}：未经授权请求识图`);
      return route.abort();
    });
    const get = async (path) => (await page.request.get(path, { failOnStatusCode: true })).json();
    await page.request.post('/api/session', { failOnStatusCode: true });
    assert.deepEqual((await get('/api/map?mode=PUBLIC')).markers, [], '请使用未播种的独立空库');
    assert.deepEqual((await get(memories)).items, []);

    step = '拒绝相机与定位权限后，从相册选图';
    await page.context().grantPermissions([], { origin: base });
    await page.goto('/capture');
    for (const name of ['camera', 'geolocation']) {
      const state = await page.evaluate(async (name) => {
        return (await navigator.permissions.query({ name })).state;
      }, name);
      assert.equal(state, 'denied', name);
    }
    await button('拍一张').click();
    await page.getByText('相机暂不可用').waitFor();
    step = '从相册选择照片并检查预览';
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('从相册选择').click()]);
    await chooser.setFiles(photo);
    await button('只记住这次').waitFor();
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/preview.png', animations: 'disabled' });
    const category = /分类|类别|岛上外观|实体类型|^(猫|狗|树|小店|建筑)$/;
    assert.equal(await page.getByLabel(category).count(), 0, '不应出现类别选择控件');
    assert.equal(await page.getByText(category).filter({ visible: true }).count(), 0, '不应提示选择类别');
    assert.deepEqual(errors, []);

    async function write(action, method, path) {
      step = action;
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === method && new URL(r.url()).pathname === path),
        button(action).click(),
      ]);
      assert.ok(response.ok(), `${action}：${method} ${path} 返回 ${response.status()}`);
      assert.deepEqual(errors, []);
      return response.json();
    }
    const { memory, personalEntity } = await write('只记住这次', 'POST', collections);
    assert.equal(memory.location, null);
    assert.equal(memory.entityId, null);
    assert.equal(memory.activeContributionId, null);
    const id = personalEntity.personalEntityId;
    async function check(item, collected, onIsland) {
      assert.equal(item.personalEntityId, id);
      assert.equal(item.primaryMemoryId, memory.memoryId);
      assert.equal(item.collected, collected);
      assert.equal(item.onIsland, onIsland);
      const { items } = await get(collections);
      assert.deepEqual(items.map((i) => i.personalEntityId), collected ? [id] : []);
      if (collected) assert.equal(items[0].onIsland, onIsland);
    }
    await check(personalEntity, false, false);
    await page.waitForURL(url => url.pathname === '/me' && url.searchParams.get('memory') === memory.memoryId);
    await button('查看完整原片').waitFor();

    async function review(name) {
      step = `刷新 /me 后回看「${name}」原片`;
      await page.goto('/me');
      const entry = page.locator('.encounterRow').filter({ hasText: name });
      await entry.waitFor();
      await page.reload();
      await entry.click();
      const image = button('查看完整原片').getByRole('img', { name, exact: true });
      await image.waitFor();
      await image.evaluate((img) => img.decode());
      assert.equal(await image.getAttribute('src'), memory.media.originalUrl);
      const { items } = await get(memories);
      assert.deepEqual(items.map((i) => i.memory.memoryId), [memory.memoryId]);
      assert.equal(items[0].personalEntity.privateName, name);
      await check(items[0].personalEntity, false, false);
    }
    await review(personalEntity.privateName);
    const update = async (action, collected, onIsland) => {
      const { personalEntity: item } = await write(action, 'PATCH', `${collections}/${id}`);
      await check(item, collected, onIsland);
      return item;
    };
    await update('加入收藏', true, false);
    const placed = await update('放上岛', true, true);
    await update('收起', true, false);
    const restored = await update('放上岛', true, true);
    assert.deepEqual(restored.placement, placed.placement, '再次上岛应保留原位置');
    step = '修改私名';
    await page.getByLabel('我的爱称').fill(renamed);
    assert.equal((await update('保存私名', true, true)).privateName, renamed);
    page.once('dialog', (dialog) => dialog.accept());
    await update('取消收藏', false, false);
    await review(renamed);

    step = '另一会话不可读取相遇、原片或缩略图';
    const other = await browser.newContext({ baseURL: base });
    await other.request.post('/api/session', { failOnStatusCode: true });
    const list = await other.request.get(memories, { failOnStatusCode: true });
    assert.deepEqual((await list.json()).items, []);
    for (const path of [`${memories}/${memory.memoryId}`, memory.media.originalUrl, memory.media.thumbUrl]) {
      assert.equal((await other.request.get(path)).status(), 404, path);
    }
    assert.deepEqual(errors, []);
    console.log('通过：空库免定位私存、相遇回看、收藏与摆放、改名、取消及跨会话隔离');
  } catch (error) {
    console.error(`失败动作：${step}`);
    throw error;
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
