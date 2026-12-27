// Disposable, seeded production server only. Creates two private photos and a free E18 meet.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright');
const register = require('./register.cjs');
const { getSharp } = require('next/dist/server/image-optimizer');

const baseURL = process.env.TEST_ORIGIN;
if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') {
  throw Error('Set TEST_ORIGIN to a disposable seeded loopback server');
}
const flash = '/api/flash-meets';
const button = (root, name) => root.getByRole('button', { name, exact: true });
const selected = '.photoPin[aria-pressed="true"]';

async function json(response) {
  assert.ok(response.ok(), `${response.status()} ${response.url()}`);
  return response.json();
}

async function setup(page) {
  const { user } = await json(await page.request.post('/api/session'));
  const { markers } = await json(await page.request.get('/api/map?mode=PUBLIC'));
  const wide = markers.find(p => p.entityId === 'E17');
  const tall = markers.find(p => p.entityId === 'E18');
  assert.ok(wide && tall, 'Expected public E17 and E18; run the seed before this suite');

  // Both seed photos are landscape. Use a genuine portrait crop as a private footprint.
  const photo = await page.request.get(tall.photoMedia.originalUrl);
  assert.ok(photo.ok());
  const crop = await getSharp(1)(await photo.body()).resize(220, 360, { fit: 'cover' }).webp().toBuffer();
  const { memory, personalEntity } = await json(await page.request.post('/api/me/collections', {
    data: {
      entityId: 'E18', intent: 'RECORD', privateName: '竖幅相遇', idempotencyKey: randomUUID(),
      originalImageDataUrl: `data:image/webp;base64,${crop.toString('base64')}`,
      location: { lat: tall.lat, lng: tall.lng, zoneLabel: tall.zoneLabel, source: 'MANUAL_ZONE' },
    },
  }));
  // 仅记录不进入足迹；主动收藏后，同一竖幅私照才应出现在个人地图。
  const personalMap = async () => (await json(await page.request.get('/api/map?mode=PERSONAL'))).markers;
  assert.deepEqual(await personalMap(), []);
  const saved = await json(await page.request.patch('/api/me/collections/' + personalEntity.personalEntityId, {
    data: { collected: true },
  }));
  assert.equal(saved.personalEntity.onIsland, false);
  assert.deepEqual((await personalMap()).map(p => p.photoMedia.thumbUrl), [memory.media.thumbUrl]);
  return { user, wide, portrait: memory.media.thumbUrl };
}

async function checkFrame(page, src, portrait) {
  const pin = page.locator(selected);
  const photo = pin.locator('.pinCrop img');
  await photo.waitFor();
  assert.equal(await photo.getAttribute('src'), src);
  // Measure rendered edges, including Leaflet's CSS and the selected marker's scale.
  const frame = await photo.evaluate(async img => {
    await img.decode();
    const crop = img.parentElement;
    const outer = img.closest('button');
    const box = el => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return [left, top, right, bottom];
    };
    return {
      image: box(img), crop: box(crop), outer: box(outer),
      width: img.naturalWidth, height: img.naturalHeight,
      fit: getComputedStyle(img).objectFit, overflow: getComputedStyle(crop).overflow,
      radius: parseFloat(getComputedStyle(crop).borderTopLeftRadius),
      background: getComputedStyle(outer).backgroundColor,
    };
  });
  assert.ok(portrait ? frame.height > frame.width : frame.width > frame.height, 'Unexpected photo ratio');
  assert.equal(frame.fit, 'cover');
  assert.match(frame.overflow, /^(hidden|clip)$/);
  assert.ok(frame.radius > 0);
  assert.equal(frame.background, 'rgb(255, 255, 255)');
  const edges = frame.crop.map((edge, i) => (edge - frame.outer[i]) * (i < 2 ? 1 : -1));
  assert.ok(Math.min(...edges) >= 2 && Math.max(...edges) - Math.min(...edges) < 1, `White rim: ${edges}`);
  assert.ok(frame.image.every((edge, i) => Math.abs(edge - frame.crop[i]) < 1), `Overflow: ${src}`);
  const { width, height } = page.viewportSize();
  assert.ok(frame.outer[0] >= 0 && frame.outer[1] >= 0 && frame.outer[2] <= width && frame.outer[3] <= height,
    'Selected pin outside viewport');
  return frame.crop[2] - frame.crop[0];
}

async function choose(page, src, id) {
  assert.equal(await button(page, '照片列表').count(), 0);
  const pin = page.locator('.photoPin').filter({ has: page.locator('img[src="' + src + '"]') });
  await pin.waitFor();
  await pin.click();
  const choice = page.locator('.flashChoice').filter({ has: page.locator('img[src="' + src + '"]') });
  if (await choice.count()) await choice.click();
  await page.waitForURL('**/e/' + id + '?from=map');
  await page.getByRole('link', { name: '返回', exact: true }).click();
  await pin.waitFor();
}

async function mapTour(page, label) {
  const { user, wide, portrait } = await setup(page);
  await page.goto('/map', { waitUntil: 'domcontentloaded' });
  await page.locator('.photoPin').first().waitFor();
  await button(page, '切换光照').click();
  await button(page, '晴日').click();
  await choose(page, wide.photoMedia.thumbUrl, 'E17');
  const wideSize = await checkFrame(page, wide.photoMedia.thumbUrl, false);
  await page.getByRole('tab', { name: '我的足迹' }).click();
  await choose(page, portrait, 'E18');
  const tallSize = await checkFrame(page, portrait, true);
  assert.ok(Math.abs(wideSize - tallSize) < 1, 'Photo frame changed size with orientation');

  const pin = page.locator(selected);
  const day = await pin.evaluate(el => getComputedStyle(el).boxShadow);
  await button(page, '切换光照').click();
  await button(page, '星夜').click();
  await page.locator('html[data-sky="night"] .mapPage.afterDark').waitFor();
  await page.waitForFunction(selector => {
    const tiles = document.querySelector('.leaflet-tile-pane');
    const current = document.querySelector(selector);
    return tiles && current && getComputedStyle(tiles).filter !== 'none' &&
      getComputedStyle(current).boxShadow !== 'none';
  }, selected);
  assert.notEqual(await pin.evaluate(el => getComputedStyle(el).boxShadow), day);
  const before = await pin.boundingBox();
  await pin.click();
  await page.waitForURL('**/e/E18?from=map');
  await button(page, '心愿').click();
  assert.equal(await page.locator('.flashPanel').count(), 0);
  await page.getByRole('link', { name: '返回', exact: true }).click();
  await page.waitForURL('**/map');
  await page.getByRole('tab', { name: '我的足迹', selected: true }).waitFor();
  await page.locator('html[data-sky="night"] .mapPage.afterDark').waitFor();
  await page.locator(`.photoPin img[src="${portrait}"]`).waitFor();
  await pin.waitFor();
  const after = await pin.boundingBox();
  assert.ok(Math.abs(before.x - after.x) < 2 && Math.abs(before.y - after.y) < 2, 'Map moved on return');
  console.log(`PASS ${label}: landscape/portrait, night, pin → E18 → footprint`);
  return user;
}

async function meet(host, guest) {
  async function openMeet(page) {
    await page.getByRole('tab', { name: '附近发现' }).click();
    await page.getByRole('button', { name: /^附近闪聚/ }).click();
    await page.locator('.meetSheet .flashChoice').filter({ hasText: '图书馆监考官' }).click();
    await page.locator('.flashPanel').waitFor();
  }
  const title = `图书馆草坪见 · ${randomUUID().slice(0, 8)}`;
  await guest.getByRole('tab', {name:'附近发现'}).click();
  await openMeet(host);
  const panel = host.locator('.flashPanel');
  await button(panel, '发起闪聚').click();
  await panel.getByLabel('想一起做什么？').fill(title);
  await panel.getByLabel('在哪儿碰面？').fill('图书馆北侧草坪');
  await panel.getByRole('spinbutton').fill('2');
  const [response] = await Promise.all([
    host.waitForResponse(r => new URL(r.url()).pathname === flash && r.request().method() === 'POST'),
    button(panel, '立即发起').click(),
  ]);
  const created = await json(response);
  assert.equal(created.entityId, 'E18');
  assert.equal(created.title, title);
  assert.equal(created.count, 1);
  const row = page => page.locator('.flashPanel article').filter({ hasText: title });
  const status = (page, text) => row(page).getByText(text, { exact: true }).waitFor();
  const both = text => Promise.all([status(host, text), status(guest, text)]);
  const one = '1/2 人 · 差 1 人';
  const two = '2/2 人 · 已成局';
  const peek = guest.locator('.photoPin.activeMeet');
  await peek.filter({ hasText: '差 1 人' }).waitFor();
  await openMeet(guest);
  await both(one);
  await button(row(guest), '我也想').click();
  await both(two);

  const join = () => guest.request.post(flash, { data: { op: 'join', id: created.id } });
  const repeated = await json(await join());
  assert.deepEqual([repeated.id, repeated.count, repeated.state, repeated.joined], [created.id, 2, 'READY', true]);
  // Reopen to force a server read instead of asserting the pre-replay DOM a second time.
  await guest.reload();
  await openMeet(guest);
  await both(two);
  await button(row(guest), '退出闪聚').click();
  await both(one);
  // 真实点击会触发浏览器确认框，默认关闭等同于放弃取消。
  host.once('dialog', dialog => dialog.accept());
  await button(row(host), '取消闪聚').click();
  await status(host, '1/2 人 · 已取消');
  const rejected = await join();
  assert.equal(rejected.status(), 409);
  assert.equal((await rejected.json()).code, 'INVALID_STATE_TRANSITION');
  // 退出后不再是参与者；取消记录只保留在仍参与的人一侧。
  await row(guest).waitFor({ state: 'detached' });
  const final = await json(await host.request.get(`${flash}?entityId=E18`));
  const saved = final.find(m => m.id === created.id);
  assert.deepEqual([saved?.state, saved?.count], ['CANCELLED', 1]);
  console.log('PASS E18: map flash panel, 1 → 2 → replay 2 → 1, cancellation rejects late join');
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--enable-unsafe-swiftshader'],
  });
  const errors = [];
  const tab = async (width, height, mobile) => {
    const page = await browser.newPage({
      baseURL, viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
    });
    await register(page.request);
    page.setDefaultTimeout(22000); // allow two 8-second polling cycles
    page.on('pageerror', error => errors.push(error.message));
    return page;
  };
  try {
    const host = await tab(360, 780, true);
    const guest = await tab(1280, 800, false);
    const a = await mapTour(host, 'mobile');
    const b = await mapTour(guest, 'desktop');
    assert.notEqual(a.userId, b.userId, 'Expected independent sessions');
    await meet(host, guest);
    for (const [page, before] of [[host, a], [guest, b]]) {
      const { user } = await json(await page.request.post('/api/session'));
      assert.equal(user.userId, before.userId);
      assert.equal(user.coinsAvailable, before.coinsAvailable, 'A free meet changed the balance');
      assert.equal(user.coinsFrozen, before.coinsFrozen, 'A free meet froze Coins');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
