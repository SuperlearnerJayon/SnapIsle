// 隔离生产服务；从真实屏幕像素核对三种光照，并覆盖三岛初始化和点桥。
const { chromium } = require('playwright');
const { getSharp } = require('next/dist/server/image-optimizer');
const assert = require('node:assert/strict');
const baseURL = process.env.TEST_ORIGIN;
assert.equal(new URL(baseURL).hostname, '127.0.0.1');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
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
    for (const name of ['宠物岛', '植物岛']) {
      await button('我的群岛').tap();
      await button('新建主题岛').tap();
      await button(name).tap();
      await button('建岛并前往').tap();
      await page.locator('.islandSelect').filter({ hasText: name }).waitFor();
      await ready();
    }
    await button('群岛全景').tap();
    await button('过桥去我的岛').waitFor();
    await button('过桥去宠物岛').waitFor();
    await photograph('triangle');
    // 此视口中左上岛屿通向主岛；直接点画布，防止只修好了按钮。
    await page.touchscreen.tap(82, 327);
    if (process.env.SHOTS) {
      // 越过桥头后截取途中画面，验收镜头是否跟随及水面是否连续。
      await page.waitForTimeout(1500);
      await page.screenshot({ path: process.env.SHOTS + '/crossing.png' });
    }
    await page.locator('.islandSelect').filter({ hasText: '我的岛' }).waitFor({ timeout: 10000 });
    await ready();
    await photograph('arrival');
    assert.deepEqual(errors, []);
    console.log('PASS 三岛同屏、点击三维目标过桥');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
