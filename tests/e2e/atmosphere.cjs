const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const baseURL = process.env.TEST_ORIGIN;
assert.equal(new URL(baseURL).hostname, '127.0.0.1');
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN, args: ['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto('/');
    await page.locator('.stage canvas').waitFor();
    const button = name => page.getByRole('button', { name, exact: true });
    await button('切换光照').click({timeout:4500});
    for (const name of ['跟随时间', '晴日', '落日', '星夜']) await button(name).waitFor();
    await button('落日').tap();
    await page.reload();
    await page.locator('.stage canvas').waitFor();
    await button('切换光照').tap();
    assert.equal(await button('落日').getAttribute('aria-pressed'), 'true');
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1});