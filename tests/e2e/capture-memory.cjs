// 仅对独立、未播种的本机服务运行：TEST_ORIGIN=http://127.0.0.1:3237 node tests/e2e/capture-memory.cjs
const { chromium } = require('playwright');
const register = require('./register.cjs');
const assert = require('node:assert/strict');
const sample = require('./sample.cjs');
const base = process.env.TEST_ORIGIN;
if (!base || new URL(base).hostname !== '127.0.0.1') throw Error('TEST_ORIGIN 必须指向独立的本机空库服务');

const memories = '/api/me/memories';
const collections = '/api/me/collections';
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
    await register(page.request);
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
    step = '空库拒绝定位，可校对拍摄坐标，修改后清除旧选点';
    await page.getByRole('button', { name: /^在附近遇见/ }).click();
    await page.getByLabel('从相册选一张').setInputFiles(await sample('E19'));
    await button('使用当前位置').click();
    await page.getByRole('alert').filter({ hasText: '没有获取到位置' }).waitFor();
    await button('地图选点').click();
    const coords = page.getByRole('searchbox', { name: /坐标/ });
    const confirm = button('确认拍摄地点');
    await coords.fill('30.5362，114.3641');
    await page.getByRole('button', { name: /^定位到/ }).click();
    assert.ok(await confirm.isEnabled());
    await coords.fill('91, 114.3641');
    assert.ok(await confirm.isDisabled());
    assert.equal(await page.getByRole('button', { name: /^定位到/ }).count(), 0);
    await coords.fill('30.5362, 114.3641');
    await coords.press('Enter');
    // 公开照片确认地点后即可发起比对，私藏流程依旧禁止发起识图请求。
    await page.route('**/api/ai/identify', route => route.fulfill({ status:502,
      json: { code:'IDENTIFY_PARSE_FAILED', message:'测试定位完成' } }), { times:1 });
    await confirm.click();
    await page.getByText('这次没看清').waitFor();
    await page.goto('/capture');
    step = '拒绝相机与定位权限后，从相册选图';
    await page.getByRole('button', { name: /^只留给自己/ }).click();
    assert.equal(await button('使用当前位置').count(), 0);
    await button('拍一张').click();
    await page.getByText('相机暂不可用').waitFor();
    step = '从相册选择照片并检查预览';
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('从相册选择').click()]);
    await chooser.setFiles(await sample('E19'));
    await button('只存入拍摄记录').waitFor();
    const photo = page.getByRole('img', { name: '私藏原片预览' });
    const notes = page.getByRole('textbox', { name: '我的爱称' });
    await photo.evaluate(img => img.decode());
    const mobile = await photo.boundingBox();
    assert.ok(mobile.y + mobile.height <= (await notes.boundingBox()).y, '窄屏先看照片，再填写手记');
    await page.setViewportSize({ width: 1440, height: 900 });
    const wide = await photo.boundingBox();
    assert.ok(wide.width > mobile.width && wide.x + wide.width <= (await notes.boundingBox()).x, '宽屏照片应放大，表单在照片右侧');
    const save = await button('只存入拍摄记录').boundingBox();
    assert.ok(save.y + save.height <= 900, '宽屏两个保存选项应同时可见');
    await page.setViewportSize({ width: 390, height: 844 });
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/preview.png', animations: 'disabled' });
    const category = /分类|类别|岛上外观|实体类型|^(猫|狗|树|小店|建筑)$/;
    assert.equal(await page.getByLabel(category).count(), 0, '不应出现类别选择控件');
    assert.equal(await page.getByText(category).filter({ visible: true }).count(), 0, '不应提示选择类别');
    assert.deepEqual(errors, []);

    step = '抠图失败后保留裁片，手动点选不再调用 AI';
    const crops = [];
    await page.route('**/api/ai/outline', route => {
      crops.push(route.request().postDataJSON().cropImageDataUrl);
      return route.fulfill({ status: 502, json: { code: 'IDENTIFY_PARSE_FAILED', message: '描边结果无法解析' } });
    });
    if (await button('AI 抠图').count()) {
      await button('AI 抠图').click();
      await button('AI 描边').click();
      await button('重试 AI 描边').waitFor();
      assert.equal(crops.length, 1);
      await button('重试 AI 描边').click();
      await button('手动描边').waitFor();
      assert.equal(crops.length, 2);
      assert.ok(crops[0] && crops[0] === crops[1]);
      await button('手动描边').click();
    } else {
      await button('手动抠图').click();
      await button('手动描边').click();
    }
    const calls = crops.length;
    const canvas = button('勾画轮廓');
    const box = await canvas.boundingBox();
    assert.ok(Math.abs(box.width / box.height - 4 / 3) < .01, '640×480 的选区要在描边时保留完整比例');
    for (const [x, y] of [[.2, .1], [.8, .1], [.5, .9]]) {
      await canvas.click({ position: { x: x * box.width, y: y * box.height } });
    }
    await button('用这个轮廓').click();
    await button('重新抠图').waitFor();
    assert.equal(crops.length, calls);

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
    const { memory, personalEntity } = await write('只存入拍摄记录', 'POST', collections);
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
    await page.waitForURL(url => url.pathname === '/memory/' + memory.memoryId);
    await button('查看完整原片').waitFor();

    await page.goto('/capture');
    await page.getByRole('region', { name: '最近的相遇' }).getByRole('link').first().click();
    await page.waitForURL(url => url.pathname === '/memory/' + memory.memoryId);
    await button('查看完整原片').waitFor();

    async function review(name) {
      step = `刷新 /archive 后回看「${name}」原片`;
      await page.goto('/archive?tab=history');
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
    assert.equal(await button('放上岛').count(), 0);
    await button('3D 造型').click();
    await button('生成 3D 模型').waitFor();
    await button('关闭').click();
    assert.equal(await page.getByRole('button', { name: /分享|订阅|公开|起新名|心愿|留言/ }).count(), 0);
    const blocked = await page.request.patch(collections + '/' + id, { data: { onIsland: true } });
    assert.equal(blocked.status(), 409);
    step = '修改私名';
    await button('改爱称').click();
    await page.getByLabel('我的爱称').fill(renamed);
    assert.equal((await update('保存私名', true, false)).privateName, renamed);
    page.once('dialog', (dialog) => dialog.accept());
    await update('取消收藏', false, false);
    await review(renamed);

    step = '另一会话不可读取相遇、原片或缩略图';
    const other = await browser.newContext({ baseURL: base });
    await register(other.request);
    const list = await other.request.get(memories, { failOnStatusCode: true });
    assert.deepEqual((await list.json()).items, []);
    for (const path of [`${memories}/${memory.memoryId}`, memory.media.originalUrl, memory.media.thumbUrl]) {
      assert.equal((await other.request.get(path)).status(), 404, path);
    }
    assert.deepEqual(errors, []);
    console.log('通过：空库免定位私存、相遇回看、无模型禁止摆放、改名、取消及跨会话隔离');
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
