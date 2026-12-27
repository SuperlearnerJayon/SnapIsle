// 独立空库；触屏模拟、无 WebGL、桌面分别创建会话。
const { chromium } = require('playwright');
const register = require('./register.cjs');
const assert = require('node:assert/strict');
const sample = require('./sample.cjs');
const baseURL = process.env.TEST_ORIGIN;
assert.equal(new URL(baseURL).hostname, '127.0.0.1');
async function run(mode) {
  const fallback = mode === 'flat', touch = mode === 'touch';
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: [fallback ? '--disable-webgl' : '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({
    baseURL, hasTouch: touch, reducedMotion: 'reduce',
    viewport: touch ? { width: 360, height: 760 } : { width: 1140, height: 780 },
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const btn = name => page.getByRole('button', { name, exact: true });
  try {
    await register(page.request);
    const count = mode === 'desktop' ? 20 : 1;
    const image = 'data:image/webp;base64,' + (await sample('E19')).buffer.toString('base64');
    for (let i = 0; i < count; i++) {
      const response = await page.request.post('/api/me/collections', {
        failOnStatusCode: true,
        data: { originalImageDataUrl: image, privateName: '银杏' + i, entityId: null, note: '叶尖还青',
          intent: 'BRING_HOME', modelHint: 'object', idempotencyKey: 'tree-' + i },
      });
      const { personalEntity } = await response.json();
      assert.equal(personalEntity.onIsland, false);
      assert.equal((await page.request.patch('/api/me/collections/' + personalEntity.personalEntityId,
        { data: {onIsland: true} })).status(), 409);
    }
    await page.goto('/');
    await page.locator(fallback ? '.flat' : '.stage canvas[data-rendered]').waitFor();
    if (fallback) assert.equal(await btn('布置岛屿').count(), 0);
    else {
      const arrange = btn('布置岛屿');
      await arrange.waitFor();
      assert.equal(await arrange.innerText(), '布置');
      if (touch) await arrange.tap(); else await arrange.click();
      await btn('取消布置').click();
    }
    assert.equal(await page.locator('.flat button').count(), 0);
    assert.equal(await page.getByText(/^银杏/).count(), 0);
    await page.getByRole('link', {name:'档案馆'}).click();
    const row = page.locator('.archiveLeaf').filter({ hasText: /银杏[0-9]+/ });
    if (touch) await row.tap(); else await row.click();
    await btn('查看完整原片').waitFor();
    assert.equal(await btn('放上岛').count(), 0);
    assert.equal(await btn('生成 3D 模型').count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS', mode, count);
  } catch (e) {
    console.error(mode, errors, (await page.locator('body').innerText()).slice(-350));
    throw e;
  } finally { await browser.close(); }
}
(async () => {
  for (const mode of ['touch', 'flat', 'desktop']) await run(mode);
})().catch(e => { console.error(e); process.exitCode = 1; });
