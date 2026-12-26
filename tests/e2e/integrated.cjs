// Run with Playwright available against an isolated, seeded production service.
const { chromium } = require('playwright');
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
      await p.getByText('今天，想带谁回家？').waitFor();
      await p.waitForTimeout(450);
      await p.locator('input[aria-label="从相册选一张"]').setInputFiles(file);
      await button(p, '公共查找').click();
      await button(p, '使用当前位置').click();
      await p.getByText(/当前位置 · 30.53620/).waitFor();
      await button(p, '从公共档案手选').click();
      await p.locator('.picker button').filter({ hasText: '南门' }).first().click();
      await button(p, '就是它').click();
      await p.getByLabel('我的爱称').fill(label);
      await p.getByLabel('记忆', { exact: true }).fill('私人备注' + label);
      const saved = p.waitForResponse(
        (r) => r.url().endsWith('/api/me/collections') && r.request().method() === 'POST',
      );
      await button(p, '带你回家').click();
      const item = await (await saved).json();
      assert.equal(item.personalEntity.entityId, 'E17');
      assert.equal(item.memory.location.source, 'GPS');
      const tag = p.getByRole('dialog', { name: label + '的相遇名牌' });
      await tag.waitFor();
      await tag.getByRole('link', { name:'查看档案' }).click();
      await button(p, '捏捏乐').waitFor();
      await p.getByText('管理私人档案').click();
      await p.locator('dialog .personalActions h2').filter({ hasText: label }).waitFor();

      await button(p, '捏捏乐').click();
      const toy = p.locator('.squeeze canvas');
      await toy.waitFor();
      const box = await toy.boundingBox();
      await p.mouse.move(box.x + box.width * 0.42, box.y + box.height * 0.5);
      await p.mouse.down();
      await p.mouse.move(box.x + box.width * 0.74, box.y + box.height * 0.44, { steps: 4 });
      await p.waitForTimeout(300);
      await screenshot(p, 'squeeze');
      await p.mouse.up();
      await p.waitForTimeout(600);
      await screenshot(p, 'return');
      await button(p, '看原片').click();
      await p.getByText('看看它的后来').click();
      await p.locator('.calendar').waitFor();
      return item.memory;
    }
    const ma = await bring(a, '南门小猫', 'public/demo/gate.webp');
    const mb = await bring(c, '小橘', 'public/demo/snow.webp');
    for (const path of [
      ma.media.originalUrl,
      '/api/me/memories/' + ma.memoryId + '/keepsake',
      '/api/me/memories/' + ma.memoryId + '/keepsake?part=surface',
      '/api/me/memories/' + ma.memoryId + '/keepsake?part=model',
    ]) {
      assert.equal((await c.request.get(path)).status(), 404);
    }
    console.log('PASS private collection, 3D touch, cross-session media protection');
    assert.equal(await button(c, '照片与工具').count(),0);
    await button(c, '分享一张').click();
    await c.getByPlaceholder('给看到它的人留一句话').fill('新窝还在');
    const published = c.waitForResponse(
      (r) => r.url().endsWith('/contributions') && r.request().method() === 'POST',
    );
    await button(c, '确认分享照片').click();
    const post = (await (await published).json()).contribution;
    page = a;
    await a.goto('/');
    await a.locator('.hint').waitFor();
    await a.locator('.hint').click();
    await a.getByRole('link',{name:'查看档案'}).click();
    await a.getByText('新窝还在').waitFor();
    assert.equal(new URL(a.url()).searchParams.get('contribution'),post.contributionId);
    assert.equal(await a.getByText('私人备注小橘').count(), 0);
    await screenshot(a, 'archive');
    page = c;
    c.on('dialog', (d) => d.accept());
    await button(c, '撤回这张公开照片').click();
    await c.getByText(/照片已从公共档案撤回/).waitFor();
    assert.equal((await a.request.get(post.media.originalUrl)).status(), 404);
    assert.equal((await c.request.get(mb.media.originalUrl)).status(), 200);
    console.log('PASS publish, hints, revoke, private original survives');
    page = a;
    await button(a, '全部评论').click();
    await a.getByLabel('留句话').fill('还好你还在');
    await button(a, '发送评论').click();
    // The textarea still contains the draft until the server confirms and the archive reloads.
    await a.locator('.voices article p').filter({ hasText: '还好你还在' }).waitFor();
    await button(a,'关闭').click();
    await button(a,'我来取名').click();
    await a.getByLabel('新名字').fill('煎蛋');
    await button(a, '送一颗心').click();
    await a.locator('.almanac button[aria-pressed=true]').filter({hasText:/人喜欢这个名字|煎蛋/}).waitFor();
    await button(a,'许个心愿').click();
    await a.getByPlaceholder('心愿标题').fill('帮我看一眼');
    await a.getByPlaceholder('希望路过的人帮你做什么？').fill('它还好吗');
    await a.getByRole('spinbutton').fill('20');
    const creating = a.waitForResponse(r=>r.url().endsWith('/api/actions') && r.request().method()==='POST');
    await button(a,'发布心愿').click();
    const wish=(await (await creating).json()).action;
    await a.getByText('心愿已发布').waitFor();
    const imageDataUrl='data:image/webp;base64,'+require('node:fs').readFileSync('public/demo/snow.webp').toString('base64');
    await c.request.post('/api/actions/'+wish.actionId+'/replies',{failOnStatusCode:true,data:{text:'睡得很香',imageDataUrl,idempotencyKey:'reply'}});
    page = a;
    await a.goto('/me');
    await a.getByText('睡得很香').waitFor();
    a.on('dialog', (d) => d.accept());
    await button(a, '采纳并结算').click();
    await a.getByText('可用 80 · 冻结 0').waitFor();
    await c.goto('/me');
    await c.getByText('可用 120 · 冻结 0').waitFor();
    console.log('PASS comment, vote, private image reply, 80/0 & 120/0');
    async function shareUI(p) {
      page = p;
      await p.goto('/map');
      await p.locator('.photoPin').first().waitFor();
      await p.getByRole('tab', { name: '重叠的偏爱' }).click();
      await p.locator('dialog input[type=checkbox]').first().check();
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
    await button(a, '撤销我的分享码').click();
    await a.getByText('已撤销当前分享码').waitFor();
    assert.equal(
      (
        await c.request.get('/api/map?mode=OVERLAP&entityId=E17', { headers: { 'X-Map-Share': code } })
      ).status(),
      404,
    );
    console.log('PASS map intersection and 204 revocation');
    page = a;
    const photos = [];
    for (const [id, kind] of [
      ['E18', 'cat'],
      ['E19', 'tree'],
      ['E20', 'cafe'],
      ['E21', 'dog'],
      [null, 'building'],
      [null, 'object'],
    ]) {
      const url =
        'data:image/webp;base64,' +
        require('fs')
          .readFileSync('scripts/fixtures/' + (id || 'E19') + '.webp')
          .toString('base64');
      const saved = await a.request.post('/api/me/collections', {
        data: {
          intent: 'BRING_HOME', originalImageDataUrl: url, entityId: id, modelHint: kind,
          privateName: '纪念物-' + kind, idempotencyKey: 'extra-' + kind,
        },
      });
      assert.equal(saved.status(), 200);
      photos.push(await saved.json());
    }
    await a.goto('/');
    await a.locator('.stage canvas').waitFor();
    await a.waitForTimeout(700);
    for (const { personalEntity, memory } of photos) {
      await button(a, '我的群岛').click();
      const row = a.getByRole('region', { name: '岛上目录' }).getByRole('button', { name: new RegExp(personalEntity.privateName) });
      assert.match(await row.innerText(), /查看相遇/);
      await row.click();
      const tag = a.getByRole('dialog', { name: personalEntity.privateName + '的相遇名牌' });
      await tag.waitFor();
      assert.equal(await tag.locator('img').first().getAttribute('src'), memory.media.thumbUrl);
      assert.equal((await c.request.get(memory.media.originalUrl)).status(), 404);
      await a.keyboard.press('Escape');
      await tag.waitFor({ state: 'hidden' });
    }
    await screenshot(a, 'island');
    for (const [label, mode] of [['星夜', 'night'], ['晴日', 'day']]) {
      await button(a, '切换光照').click();
      await button(a, label).click();
      assert.equal(await button(a, '切换光照').getAttribute('data-light'), mode);
    }
    console.log('PASS individual island photos, access checks and day/night scene');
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
