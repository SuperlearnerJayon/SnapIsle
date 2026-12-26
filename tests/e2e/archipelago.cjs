// Disposable seeded server only. Starts a free flash meet and changes the island layout.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.TEST_ORIGIN;
if (!base || new URL(base).hostname !== '127.0.0.1') throw Error('Use disposable loopback server');
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--enable-unsafe-swiftshader'],
  });
  const errors = [];
  const tab = async () => {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, baseURL: base });
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };
  const a = await tab(),
    b = await tab();
  const btn = (p, name) => p.getByRole('button', { name, exact: true });
  const shot = async (p, id) => {
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + id + '.png' });
  };
  const pause = async (p = a) => p.waitForTimeout(1350);
  try {
    await a.addInitScript(()=>{if(!localStorage.getItem('snap:island-lighting')) localStorage.setItem('snap:island-lighting','day')});
    await a.goto('/map');
    await a.locator('.mapFlash').click();
    await a.locator('.flashChoice').filter({ hasText: '南门' }).first().click();
    await btn(a.locator('dialog'), '发起邀约').click();
    await a.getByPlaceholder('一起拍一张日落合影').fill('一起等橘猫下课');
    await a.locator('form input').nth(1).fill('南门路灯下');
    await a.getByRole('spinbutton').fill('2');
    await btn(a, '立即发起').click();
    await a.getByText('1/2 人 · 差 1 人').waitFor();
    await btn(a, '关闭').click();
    await btn(a, '收起').click();
    await btn(a, '地图切换夜晚').click();
    await a.locator('.liveLabel').first().waitFor();
    await pause();
    await shot(a, 'night');
    await b.goto('/map?entity=E17');
    await b.locator('.peekFlash').click();
    await btn(b, '我也想').click();
    await b.getByText('2/2 人 · 已成局').waitFor();
    await shot(b, 'meet');
    await a.locator('.liveLabel').filter({ hasText: '已成局' }).waitFor();
    await btn(b, '退出邀约').click();
    await b.getByText('1/2 人 · 差 1 人').waitFor();
    console.log('PASS create via map, join, live update, leave');
    await a.goto('/capture');
    await a.getByText('今天，想带谁回家？').waitFor();
    await a.waitForTimeout(400);
    await a.locator('input[aria-label="从相册选一张"]').setInputFiles('scripts/fixtures/E18.webp');
    await btn(a, '公共查找').click();
    const identified = process.env.TEST_VISION && a.waitForResponse((r) => r.url().endsWith('/api/ai/identify'));
    await a.getByLabel('片区提示').fill('武汉大学');
    if (identified) {
      const res = await identified;
      assert.equal(res.request().postDataJSON().areaHint, '武汉大学');
      assert.equal(res.status(), 200);
    }
    await a.getByText('是你遇见的它吗？').waitFor();
    await btn(a, '就是它').first().click();
    await a.getByLabel('我的爱称').fill('花卷');
    await btn(a, '带你回家').click();
    const tag = a.getByRole('dialog', { name: '花卷的相遇名牌' });
    await tag.waitFor();
    await tag.press('ArrowRight');
    await tag.getByText('相遇手记').waitFor();
    await tag.getByRole('link',{name:'查看档案'}).click();
    assert.equal(await btn(a,'照片与工具').count(),0);
    await btn(a,'捏捏乐').waitFor();
    await a.getByText('管理私人档案').click();
    await a.locator('dialog .personalActions h2').waitFor();
    if (process.env.TEST_VISION) {
      await btn(a, '生成专属 3D 外观').click();
      await a.getByText('专属 3D 外观已就绪').waitFor();
      console.log('PASS vision and asynchronous 3D worker (local upstream)');
    }
    await btn(a, '关闭').click();
    await a.goto('/');
    await a.locator('.stage canvas').waitFor();
    await btn(a, '切换光照').click();
    await btn(a, '晴日').click();
    assert.equal(await btn(a, '切换光照').getAttribute('data-light'), 'day');
    await btn(a, '我的群岛').click();
    await btn(a, '新建主题岛').click();
    await btn(a, '宠物岛').click();
    await a.getByLabel('岛名').fill('毛球湾');
    await btn(a, '建岛并前往').click();
    await a.getByText('从其他岛搬来收藏').click();
    await a.locator('.isleGrid button').first().click();
    await btn(a, '保存').click();
    await btn(a, '布置岛屿').click();
    await pause();
    await shot(a, 'layout');
    await a.mouse.move(177, 425);
    await a.mouse.down();
    await a.mouse.move(222, 431, { steps: 7 });
    await a.mouse.up();
    const layout = a.waitForResponse(
      (r) => r.url().endsWith('/api/me/world') && r.request().method() === 'PUT',
    );
    await btn(a, '保存布局').click();
    const saved = await (await layout).json();
    console.log('layout', saved.places[0].x, saved.places[0].z);
    await a.reload();
    await a.locator('.stage canvas').waitFor();
    await pause();
    await shot(a, 'pets');
    assert.match(await a.locator('.islandSelect').innerText(), /毛球湾/);
    await btn(a, '群岛全景').click();
    await pause();
    await shot(a, 'bridge');
    await btn(a, '过桥去我的岛').click();
    await a.locator('.islandSelect').filter({ hasText: '我的岛' }).waitFor();
    await a.locator('.stage canvas[data-rendered]').waitFor();
    assert.match(await a.locator('.islandSelect').innerText(), /我的岛/);
    assert.ok(saved.places[0].x > 1);
    await shot(a, 'home');
    assert.deepEqual(errors, []);
    console.log('PASS recognition, move, drag, reload and cross the bridge');
  } catch (e) {
    console.log('errors', errors);
    console.log((await a.locator('body').innerText()).slice(0, 420));
    await shot(a, 'failed-world');
    throw e;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
