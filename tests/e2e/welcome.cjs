// Run only against an isolated loopback instance with a disposable database.
const { chromium } = require('playwright');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const baseURL = process.env.TEST_ORIGIN;
if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw Error('Use an isolated local server');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  try {
    const context = await browser.newContext({ baseURL, viewport: { width:375, height:667 }, reducedMotion:'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const button = name => page.getByRole('button', { name, exact:true });
    const user = page.getByLabel('账号', { exact:true });
    const pass = page.getByLabel('密码', { exact:true });
    const name = '岛主' + randomUUID().slice(0, 8);
    const password = randomUUID();
    await page.goto('/capture');
    await button('注册账号').waitFor();
    for (const [width,height] of [[320,568],[390,844],[1280,800],[375,667]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector('.switchAccount').getBoundingClientRect().bottom <= innerHeight));
    }
    await button('切换光照').click();
    await button('星夜').click();
    await page.locator('html[data-sky=night]').waitFor();
    await user.fill(name);
    await pass.fill('abc');
    await button('显示密码').click();
    assert.equal(await pass.getAttribute('type'), 'text');
    await button('注册账号').click();
    assert.equal(await user.inputValue(), name);
    assert.equal(await pass.inputValue(), '');
    assert.equal(await pass.getAttribute('type'), 'password');
    await pass.fill('abc');
    await button('注册并登录').click();
    await page.getByRole('alert').filter({ hasText:'至少 6 位' }).waitFor();
    await pass.fill(password);
    await button('注册并登录').click();
    await button('在附近遇见').waitFor();
    assert.equal(new URL(page.url()).pathname, '/capture');
    await page.locator('html[data-sky=night]').waitFor();
    const other = await page.context().newPage();
    await other.goto('/capture');
    await other.locator('.optics').waitFor();
    await page.goto('/me');
    await button('退出登录').click();
    await button('确认退出').click();
    await button('登录').waitFor();
    await other.locator('.loginForm').waitFor();
    await user.fill(name);
    await pass.fill(randomUUID());
    await button('登录').click();
    await page.getByRole('alert').waitFor();
    await pass.fill(password);
    await button('登录').click();
    await button('退出登录').waitFor();
    await other.locator('.optics').waitFor();
    assert.equal(new URL(page.url()).pathname, '/me');
    assert.deepEqual(errors, []);
    console.log('Registration, layout, theme, password toggle, login recovery, logout and session sync passed.');
  } finally { await browser.close(); }
})();
