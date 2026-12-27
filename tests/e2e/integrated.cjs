// Run with Playwright available against an isolated, seeded production service.
const { chromium } = require('playwright');
const register = require('./register.cjs');
const assert = require('node:assert/strict');
const base = process.env.TEST_ORIGIN;
if (!base || new URL(base).hostname !== '127.0.0.1')
  throw Error('Set TEST_ORIGIN to the disposable loopback test service');
const button = (p, name) => p.getByRole('button', { name, exact: true });
const screenshot = async (p, id) => {
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + id + '.png' });
};
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--enable-unsafe-swiftshader'],
  });
  let page;
  try {
    const errors = [];
    async function tab() {
      const p = await b.newPage({
        viewport: { width: 390, height: 844 }, baseURL: base,
        permissions: ['geolocation'], geolocation: { latitude: 30.5362, longitude: 114.3641 },
      });
      await register(p.request);
      p.setDefaultTimeout(25000);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('response', (r) => {
        if (r.url().startsWith(base + '/api/') && r.status() >= 400)
          console.log('HTTP', r.status(), r.url().split('?')[0]);
      });
      return p;
    }
    const a = await tab(),
      c = await tab();
    async function bring(p, label, file) {
      page = p;
      await p.goto('/capture');
      await p.getByRole('button', { name: /^在附近遇见/ }).click();
      await button(p, '使用当前位置').click();
      const [chooser] = await Promise.all([p.waitForEvent('filechooser'), button(p, '从相册选择').click()]);
      await chooser.setFiles(await require('./sample.cjs')(file));
      await button(p, '更多选项').click();
      await button(p, '从公共档案手选').click();
      await p.locator('.picker button').filter({ hasText: '南门' }).first().click();
      await p.locator('.shotNoteToggle').click();
      await p.getByLabel('我的爱称').fill(label);
      await p.getByLabel('记忆', { exact: true }).fill('私人备注' + label);
      const open = p.getByRole('button', {name:/^收藏并打开「/});
      await open.waitFor();
      const saved = p.waitForResponse(r => r.url().endsWith('/api/me/collections') && r.request().method() === 'POST');
      await open.click();
      const item = await (await saved).json();
      assert.equal(item.personalEntity.entityId, 'E17');
      assert.equal(item.personalEntity.onIsland, false);
      assert.equal(item.memory.location.source, 'GPS');
      await p.waitForURL('**/e/E17**');
      await button(p, '3D 造型').waitFor();
      assert.equal(await button(p, '放上岛').count(), 0);
      await p.getByRole('region', { name: '留言', exact: true }).waitFor();
      assert.equal(await p.getByText('私人备注' + label).isVisible(), false);
      await button(p, '我的').click();
      await p.getByText('私人备注' + label).waitFor();
      return item.memory;
    }
    const ma = await bring(a, '南门小猫', 'E17');
    const mb = await bring(c, '小橘', 'E18');
    for (const path of [
      ma.media.originalUrl,
      '/api/me/memories/' + ma.memoryId + '/keepsake',
      '/api/me/memories/' + ma.memoryId + '/keepsake?part=surface',
      '/api/me/memories/' + ma.memoryId + '/keepsake?part=model',
    ]) {
      assert.equal((await c.request.get(path)).status(), 404);
    }
    console.log('PASS private collection, cross-session media protection');
    await button(c, '分享一张').click();
    await c.getByPlaceholder('给看到它的人留一句话').fill('新窝还在');
    const published = c.waitForResponse(
      (r) => r.url().endsWith('/contributions') && r.request().method() === 'POST',
    );
    await button(c, '确认分享照片').click();
    const post = (await (await published).json()).contribution;
    page = a;
    await a.reload();
    await a.getByText('新窝还在').waitFor();
    assert.equal(await a.getByText('私人备注小橘').count(), 0);
    await screenshot(a, 'archive');
    page = c;
    c.on('dialog', (d) => d.accept());
    await button(c, '我的').click();
    await button(c, '撤回这张公开照片').click();
    await c.getByText(/照片已从公共档案撤回/).waitFor();
    assert.equal((await a.request.get(post.media.originalUrl)).status(), 404);
    assert.equal((await c.request.get(mb.media.originalUrl)).status(), 200);
    console.log('PASS publish, revoke, private original survives');
    page = a;
    await a.getByRole('button', { name: /^留言/ }).click();
    await button(a, '写评论').click();
    await a.getByLabel('留句话').fill('还好你还在');
    await button(a, '发送评论').click();
    // The textarea still contains the draft until the server confirms and the archive reloads.
    await a.locator('.comment p, .storyVoice').filter({ hasText: '还好你还在' }).waitFor();
    await button(a, '起新名').click();
    await a.getByLabel('新名字').fill('煎蛋');
    await button(a, '投票').click();
    await a.locator('.nameChoice[aria-pressed=true]').filter({ hasText: '煎蛋' }).waitFor();
    const notice = a.getByRole('status').filter({ hasText: '名字记下啦' });
    await notice.waitFor();
    for (const width of [390, 2000]) {
      await a.setViewportSize({ width, height: 844 });
      const box = await notice.boundingBox();
      assert.ok(box && box.width < 200 && box.y + box.height < 844, '短反馈只占内容宽度并留出底部间距');
      assert.ok(Math.abs(box.x + box.width / 2 - width / 2) < 10, '反馈在视口底部居中');
    }
    await notice.waitFor({ state: 'hidden', timeout: 5000 });
    await a.setViewportSize({ width: 390, height: 844 });
    const heart = a.locator('.petNames .nameChoice').filter({ hasText: '煎蛋' });
    assert.ok(await heart.isDisabled());
    const nextVote = await a.locator('.voteTime time').getAttribute('datetime');
    assert.ok(nextVote);
    await button(a, '收回爱心').click();
    await button(a, '收回爱心').waitFor({ state: 'detached' });
    await a.reload();
    await heart.waitFor();
    assert.ok(await heart.isDisabled());
    assert.equal(await heart.getAttribute('aria-pressed'), 'false');
    assert.equal(await heart.locator('b').textContent(), '1');
    assert.equal(await a.locator('.voteTime time').getAttribute('datetime'), nextVote);
    await button(a, '全部名字').click();
    assert.equal(await a.locator('.moreNames button:enabled').count(), 0);
    await button(a, '关闭').click();
    await button(a, '心愿').click();
    await button(a, '许个心愿').click();
    await a.getByPlaceholder('心愿标题').fill('帮我看一眼');
    await a.getByPlaceholder('希望路过的人帮你做什么？').fill('它还好吗');
    await a.locator('dialog input[type=number]').fill('20');
    await button(a, '发布心愿').click();
    await a.getByText('可用 99980 · 冻结 20').waitFor();
    page = c;
    await c.reload();
    await button(c, '心愿').click();
    const wish = c.locator('.wish').filter({ hasText: '帮我看一眼' });
    await wish.getByText('给 TA 回信').click();
    await c.getByPlaceholder('想告诉 TA 什么？').fill('睡得很香');
    await c.getByLabel('上传回图').setInputFiles(await require('./sample.cjs')('E18'));
    await c.getByText('移除照片').waitFor();
    await button(c, '发送回信').click();
    await c.locator('.letter').getByText('睡得很香').waitFor();
    page = a;
    await button(a, '刷新心愿').click();
    await a.getByText('睡得很香').waitFor();
    a.on('dialog', (d) => d.accept());
    await button(a, '采纳并结算').click();
    await a.getByText('可用 99980 · 冻结 0').waitFor();
    await c.goto('/me');
    await c.locator('.coinBalance dd').filter({hasText: /^100,020$/}).waitFor();
    assert.deepEqual(await c.locator('.coinBalance dd').allTextContents(), ['100,020','0']);
    assert.equal(await c.locator('.wish,.memoryCard,.personalActions').count(), 0);
    await screenshot(c, 'account');
    console.log('PASS comment, vote, private image reply, 99980/0 & 100,020/0');
    async function shareUI(p) {
      page = p;
      await p.goto('/map');
      await p.locator('.photoPin').first().waitFor();
      await p.getByRole('tab', { name: '共同收藏' }).click();
      const choice = p.locator('dialog input[type=checkbox]').first();
      await choice.waitFor();
      await screenshot(p, 'map-dialog');
      assert.equal(await button(p,'生成 30 分钟分享码').count(), 0);
      assert.equal(await button(p,'撤销我的分享码').count(), 0);
      await choice.check();
    }
    await shareUI(a);
    await button(a, '生成 30 分钟分享码').click();
    const code = await a.getByLabel('我的分享码').inputValue();
    await shareUI(c);
    await c.getByPlaceholder('输入对方的分享码').fill(code);
    await button(c, '查看重叠').click();
    await c.locator('.overlapping').waitFor();
    await c.waitForTimeout(600);
    await screenshot(c, 'overlap');
    await button(a, '关闭').click();
    await a.getByRole('tab', { name: '共同收藏' }).click();
    await button(a, '撤销我的分享码').click();
    await a.getByText('已撤销当前分享码').waitFor();
    assert.equal(
      (
        await c.request.get('/api/map?mode=OVERLAP&entityId=E17', { headers: { 'X-Map-Share': code } })
      ).status(),
      404,
    );
    console.log('PASS map intersection and revocation');
    assert.deepEqual(errors, []);
  } catch (e) {
    if (page) {
      console.log(page.url().split('?')[0], (await page.locator('body').innerText()).slice(-380));
      await screenshot(page, 'fail');
    }
    throw e;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
