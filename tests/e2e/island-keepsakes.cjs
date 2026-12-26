// 独立空库；触屏模拟、无 WebGL、桌面分别创建会话。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const baseURL = process.env.TEST_ORIGIN;
assert.equal(new URL(baseURL).hostname, '127.0.0.1');
const image = 'data:image/webp;base64,' + readFileSync('scripts/fixtures/E19.webp').toString('base64');
const world = '/api/me/world';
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
    await page.request.post('/api/session', { failOnStatusCode: true });
    const count = mode === 'desktop' ? 20 : 1;
    const saved = [];
    for (let i = 0; i < count; i++) {
      const response = await page.request.post('/api/me/collections', {
        failOnStatusCode: true,
        data: { originalImageDataUrl: image, privateName: '银杏' + i, entityId: null, note: '叶尖还青',
          intent: 'BRING_HOME', modelHint: 'object', idempotencyKey: 'tree-' + i },
      });
      saved.push(await response.json());
    }
    await page.goto('/');
    const checkOriginal = async memory => {
      const photo = btn('查看完整原片').getByRole('img');
      await photo.waitFor();
      assert.equal(await photo.getAttribute('src'), memory.media.originalUrl);
    };
    if (fallback) {
      await page.locator('.flat button').first().click();
      await checkOriginal(saved[0].memory);
    } else {
      await page.locator('.stage canvas').waitFor();
      const directory = page.getByRole('region', { name: '岛上目录' });
      await btn('我的群岛').click();
      await directory.waitFor();
      assert.equal(await directory.getByText('查看相遇', { exact: true }).count(), count);
      for (const [i, { personalEntity, memory }] of saved.entries()) {
        if (i) await btn('我的群岛').click();
        const row = directory.getByText(personalEntity.privateName, { exact: true });
        if (touch) await row.tap(); else await row.click();
        const tag = page.getByRole('dialog', { name: personalEntity.privateName + '的相遇名牌' });
        await tag.waitFor();
        assert.equal(await tag.locator('img').first().getAttribute('src'), memory.media.thumbUrl);
        if (!i) {
          if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + mode + '-tag.png' });
          // Wait for the projection to follow the camera before comparing the anchored position.
          await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))));
          const box = await tag.boundingBox();
          const { width, height } = page.viewportSize();
          assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height);
          const x = box.x + box.width * 0.8, y = box.y + box.height * 0.43;
          if (touch) {
            const cdp = await page.context().newCDPSession(page);
            const slide = (type, dx) => cdp.send('Input.dispatchTouchEvent', {
              type, touchPoints: type === 'touchEnd' ? [] : [{ x: x - dx, y }],
            });
            await slide('touchStart', 0);
            await slide('touchMove', box.width * 0.58);
            await slide('touchEnd', 0);
            await cdp.detach();
          } else {
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x - box.width * 0.58, y, { steps: 6 });
            await page.mouse.up();
          }
          await tag.locator('[aria-hidden=false] h2').filter({hasText:'相遇手记'}).waitFor();
          await tag.getByText('叶尖还青').waitFor();
          const after = await tag.boundingBox();
          assert.ok(Math.abs(after.x - box.x) < 3 && Math.abs(after.y - box.y) < 3);
          await tag.press('ArrowLeft');
          // A pinch can start on the nameplate and end over the island.
          if (touch) {
            const cdp=await page.context().newCDPSession(page);
            const pinch=(type,offset)=>cdp.send('Input.dispatchTouchEvent',{
              type,touchPoints:type==='touchEnd'?[]:[{id:1,x:150,y},{id:2,x:180,y:y+offset}],
            });
            await pinch('touchStart',285);
            await pinch('touchMove',140);
            await pinch('touchEnd',0);
            await cdp.detach();
          }else{
            await page.mouse.move(x,y);
            await page.mouse.wheel(0,440);
          }
          await page.waitForFunction(top=>{
            const el=document.querySelector('[data-memory-tag]');
            return el && Math.abs(el.getBoundingClientRect().top-top)>1;
          },after.y,{timeout:5000});
          const zoomed=await tag.boundingBox();
          assert.equal(zoomed.width,box.width);
          assert.equal(zoomed.height,box.height);
          await tag.getByRole('link',{name:'查看档案'}).click();
          await btn('捏捏乐').waitFor();
          assert.equal(await btn('许个心愿').count(),0);
          assert.equal(await page.locator('.filmImage img').getAttribute('src'),memory.media.originalUrl);
          await page.getByRole('link',{name:'返回'}).click();
          await page.locator('.stage canvas').waitFor();
        } else {
          await page.keyboard.press('Escape');
        }
        await tag.waitFor({ state: 'hidden' });
      }
      if (!touch) {
        const current = async () => (await page.request.get(world)).json();
        await btn('布置岛屿').click();
        const updated = await page.request.put(world, { data: await current(), failOnStatusCode: true });
        const latest = await updated.json();
        const conflict = page.waitForResponse(r => r.url().endsWith(world) && r.status() === 409);
        await btn('保存布局').click();
        await conflict;
        await page.getByText(/另一处已更新/).waitFor();
        assert.deepEqual(await current(), latest);
        await btn('布置岛屿').click();
        await btn('取消布置').click();
        assert.deepEqual(await current(), latest);
      }
    }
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
