// 隔离生产服务；从真实屏幕像素核对三种光照，并覆盖码头靠近及乘船。
const { chromium } = require('playwright');
const register = require('./register.cjs');
const { getSharp } = require('next/dist/server/image-optimizer');
const assert = require('node:assert/strict');
const baseURL = process.env.TEST_ORIGIN;
assert.equal(new URL(baseURL).hostname, '127.0.0.1');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
    await register(page.request);
    page.setDefaultTimeout(14000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    const button = name => page.getByRole('button', { name, exact: true });
    const stage = page.locator('.stage canvas[data-rendered]');
    const ready = async () => {
      await stage.waitFor();
      assert.equal(await page.locator('.flat').count(), 0);
      assert.ok(await stage.evaluate(canvas => {
        const gl = canvas.getContext('webgl2');
        return gl && !gl.isContextLost() && gl.drawingBufferWidth > 0;
      }));
    };
    async function photograph(name) {
      // 等待镜头、环境光的渐变稳定；采样区域避开顶栏、导航和浮动按钮。
      await page.waitForTimeout(1600);
      const png = await page.screenshot(process.env.SHOTS ? { path: process.env.SHOTS + '/' + name + '.png' } : {});
      const crop = await getSharp(1)(png).extract({ left: 30, top: 170, width: 275, height: 460 }).png().toBuffer();
      const { channels } = await getSharp(1)(crop).stats();
      assert.ok(channels.some(c => c.stdev > 20), name + ' 场景缺少明暗层次');
      return channels.map(c => Math.round(c.mean));
    }
    await page.goto('/');
    await ready();
    await button('切换光照').tap();
    for (const name of ['跟随时间', '晴日', '落日', '星夜']) await button(name).waitFor();
    await button('晴日').tap();
    const day = await photograph('day');
    await button('切换光照').tap();
    await button('星夜').tap();
    const night = await photograph('night');
    assert.ok(day[1] > night[1] + 30, '星夜应明显变暗');
    await button('切换光照').tap();
    await button('落日').tap();
    const sunset = await photograph('sunset');
    assert.ok(sunset[0] > night[0] + 20 && sunset[1] < day[1] - 10, '落日应有独立暖色调');
    await page.reload();
    await ready();
    await button('切换光照').tap();
    assert.equal(await button('落日').getAttribute('aria-pressed'), 'true');
    await button('落日').tap();
    const restored = await photograph('restored');
    assert.ok(sunset.slice(0, 3).every((v, i) => Math.abs(v - restored[i]) < 14));
    console.log('PASS WebGL2、晴日/落日/星夜与刷新读回 RGB', day, sunset, night, restored);
    assert.equal(await button('我的群岛').count(), 0);
    assert.equal(await button('群岛全景').count(), 0);
    assert.equal(await page.locator('.islandHint').count(), 0);
    const island = page.locator('h1.islandName');
    const marker = button('前往其他岛屿');
    const sail = async (useMarker = false) => {
      await ready();
      await marker.waitFor();
      if (useMarker) await marker.tap();
      else await page.touchscreen.tap(75, 612);
      assert.equal(await page.getByRole('dialog').count(), 0);
      try { await page.locator('canvas[data-at-pier="true"]').waitFor(); }
      finally { await photograph('pier'); }
      if (useMarker) await marker.tap();
      else await page.touchscreen.tap(188, 516);
      await page.getByRole('dialog', { name:'前往其他岛屿' }).waitFor();
      await marker.waitFor({ state: 'hidden' });
    };
    for (const name of ['宠物岛', '植物岛']) {
      await sail(name === '宠物岛');
      await button('新建主题岛').tap();
      await button(name).tap();
      await button('建岛并前往').tap();
      await island.filter({ hasText: name }).waitFor();
      await ready();
      await photograph(name);
    }
    await sail(true);
    await button('我的岛').waitFor();
    await button('宠物岛').waitFor();
    assert.equal(await button('植物岛').count(), 0);
    await photograph('sailing');
    const routes = await page.getByRole('dialog').boundingBox();
    assert.ok(Math.abs(routes.y + routes.height / 2 - 422) < 2, '航线应居中');
    await button('我的岛').tap();
    await island.filter({ hasText:'我的岛' }).waitFor();
    await ready();
    await photograph('arrival');
    for (const name of ['宠物岛', '植物岛']) {
      await page.locator('.stage').getByText(name, { exact: true }).waitFor();
    }
    await page.mouse.move(190, 270);
    await page.mouse.down();
    await page.mouse.move(320, 580, { steps: 5 });
    await page.mouse.up();
    await page.mouse.wheel(0, 500);
    await photograph('overhead');
    assert.deepEqual(errors, []);
    console.log('PASS 远处点船走到码头、近处点船建岛或切换、当前岛不在列表');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
