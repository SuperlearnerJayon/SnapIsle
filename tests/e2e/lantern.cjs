// Run against an isolated production instance seeded with test:story.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const sample = require('./sample.cjs');
const baseURL = process.env.TEST_ORIGIN;
if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw Error('Use isolated local story fixtures');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch:true, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const button = name => page.getByRole('button', { name, exact:true });
    const send = async (path, method, data) => (await page.request.fetch('/api' + path, { method, data, failOnStatusCode:true })).json();
    await require('./register.cjs')(page.request);
    for (const id of ['E19', 'E20']) {
      const { personalEntity } = await send('/entities/' + id + '/keep', 'PUT');
      await send('/me/collections/' + personalEntity.personalEntityId, 'PATCH', { onIsland:true });
    }
    const photo = await sample('E17');
    await send('/me/collections', 'POST', {
      intent:'BRING_HOME', entityId:null, privateName:'午后', takenAt:'2025-03-01T12:00:00Z',
      originalImageDataUrl:'data:image/webp;base64,' + photo.buffer.toString('base64'),
      idempotencyKey:'lantern-private-photo',
    });
    await page.goto('/');
    const canvas = await page.waitForSelector('.stage canvas[data-rendered]');
    await page.mouse.move(203, 490);
    await page.mouse.wheel(0, -180);
    await button('布置岛屿').click();
    await button('保存布局').click();
    await button('布置岛屿').waitFor();
    assert.ok(await canvas.evaluate(el => el.isConnected), 'Saving should preserve the WebGL scene');
    await page.goto('/archive?shelf=public');
    const title = page.locator('.openBook h2');
    const before = await title.innerText();
    await button('下一页').click();
    await page.waitForFunction(name => document.querySelector('.openBook h2')?.textContent !== name, before);
    const spread = await page.locator('.openBook').elementHandle();
    await button('目录检索').click();
    await page.getByRole('dialog', { name:'绘本目录' }).waitFor();
    assert.ok(await spread.evaluate(el => el.isConnected));
    await page.keyboard.press('Escape');
    assert.ok(await spread.evaluate(el => el.isConnected));
    await button('目录检索').click();
    await page.getByLabel('搜索档案').fill(before);
    await page.locator('.indexRows button').first().click();
    await page.waitForFunction(name => document.querySelector('.openBook h2')?.textContent === name, before);
    await page.emulateMedia({ reducedMotion:'no-preference' });
    await page.mouse.move(171, 312);
    await page.mouse.wheel(0, 105);
    await page.waitForFunction(() => Math.abs(document.querySelector('.storyStream').getBoundingClientRect().top - 10) < 1);
    await page.locator('.storyTitle').waitFor();
    assert.equal(new URL(page.url()).pathname, '/archive');
    await page.locator('.commentTrail').click();
    await page.getByLabel('留句话').fill('今天我也路过这里。');
    await button('发送评论').click();
    await page.locator('.voiceList').getByText('今天我也路过这里。').waitFor();
    await button('关闭').click();
    await page.evaluate(() => document.querySelector('.storyStream').scrollIntoView());
    await page.mouse.wheel(0, -105);
    await page.waitForFunction(() => scrollY === 0);
    await page.emulateMedia({ reducedMotion:'reduce' });
    await button('只留给自己').click();
    await page.waitForFunction(() => document.querySelector('.openBook h2')?.textContent === '午后');
    await page.locator('.readMore').click();
    await page.locator('.privateJournal .storyZoom').waitFor();
    assert.equal(await page.locator('.privateJournal .commentTrail').count(), 0);
    await button('写手记').click();
    await page.getByLabel('记忆', {exact:true}).fill('午后，树影落在了窗台。');
    await button('保存手记').click();
    await page.locator('.openBook .rightLeaf p').filter({hasText:'午后，树影落在了窗台。'}).waitFor();
    await page.getByRole('link', {name:'再拍一张'}).click();
    await page.getByLabel('从相册选一张').setInputFiles(photo);
    await button('添加到这份档案').click();
    await page.locator('.privateJournal .storyTrack').waitFor();
    await button('上一张').click();
    await page.locator('.privateNote p').filter({hasText:'午后，树影落在了窗台。'}).waitFor();
    await button('今昔对照').click();
    await page.getByLabel('拖动对照两张照片').waitFor();
    await button('收起对照').click();
    await button('下一张').click();
    await button('写手记').waitFor();
    await page.goto('/map');
    await page.locator('.photoPin').first().click();
    await page.locator('.mapPeek').waitFor();
    assert.equal(new URL(page.url()).pathname, '/map');
    await page.locator('.peekGo').click();
    await page.locator('.storyTitle').waitFor();
    await page.goto('/e/E19');
    await button('捏一捏').click();
    const toy = page.locator('.squeeze canvas');
    await toy.waitFor();
    await page.emulateMedia({ reducedMotion:'no-preference' });
    const rect = await toy.boundingBox();
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, delta) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: delta ? [ { id:1, x:x-delta, y }, { id:2, x:x+delta, y } ] : [],
    });
    await touch('touchStart', 85);
    await touch('touchMove', 30);
    await touch('touchEnd');
    await page.locator('.heartMote').first().waitFor({ state:'attached' });
    await page.locator('.squeezeFX i').first().waitFor({ state:'detached' });
    await button('返回照片').click();
    await page.goto('/me');
    await button('编辑资料').click();
    await page.getByLabel('上传头像').setInputFiles(photo);
    await page.locator('.avatarPick img').waitFor();
    await page.getByLabel('昵称').fill('海风');
    await button('保存').click();
    await page.locator('.profileSky header > span img').waitFor();
    await page.locator('.profileSky h1').filter({hasText:'海风'}).waitFor();
    await page.reload();
    assert.equal(await page.locator('.profileSky h1').innerText(), '海风');
    await page.goto('/capture');
    await page.locator('.optics').waitFor();
    await page.locator('.choiceTickets').waitFor();
    assert.equal(await page.locator('input[type=file]').count(), 0);
    const lens = await page.locator('.optics').elementHandle();
    // A locator click may scroll the button to the viewport center while content is animating.
    // Touch the actual button without moving the page so we can check the lens in screen coordinates.
    const tapMode = async name => {
      const el = button(name);
      await el.waitFor();
      const r = await el.boundingBox();
      await page.touchscreen.tap(r.x + r.width/2, r.y + r.height/2);
    };
    const bounds = await lens.boundingBox();
    await tapMode('在附近遇见');
    await page.getByRole('heading', { name:'公共档案' }).waitFor();
    assert.deepEqual(await lens.boundingBox(), bounds);
    assert.equal(await page.locator('input[type=file]').count(), 0);
    await page.context().setGeolocation({ latitude:30.5362, longitude:114.3641 });
    await page.context().grantPermissions(['geolocation', 'camera']);
    await button('使用当前位置').click();
    await button('更换拍摄地点').click();
    await button('使用当前位置').click();
    await button('拍一张').click();
    await page.locator('.shotFinder[data-ready=true]').waitFor();
    await button('关闭相机').click();
    await page.waitForFunction(() => !document.querySelector('video').srcObject);
    await button('返回').click();
    await page.waitForFunction(() => !document.querySelector('.lensSeat').getAnimations().length);
    await tapMode('只留给自己');
    await page.getByRole('heading', { name:'私人档案' }).waitFor();
    assert.deepEqual(await lens.boundingBox(), bounds);
    await page.locator('input[type=file]').last().setInputFiles(photo);
    await page.locator('.pocketDraft').waitFor();
    assert.deepEqual(errors, []);
    console.log('Island save, index, scroll snap, comments, private photos, map preview, pinch, profile and capture passed.');
  } finally { await browser.close(); }
})();
