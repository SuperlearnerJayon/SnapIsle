// 仅在独立 seed 生产服务上运行：TEST_ORIGIN=http://127.0.0.1:3237 node tests/e2e/archive-map.cjs
const { chromium } = require('playwright');
const register = require('./register.cjs');
const assert = require('node:assert/strict');
const sample = require('./sample.cjs');
const baseURL = process.env.TEST_ORIGIN;
if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw Error('TEST_ORIGIN 必须指向独立的本机 seed 服务');

const entity = '/api/entities/E17';
const subscriptions = '/api/me/subscriptions';
const json = async (client, path, method = 'GET', data) =>
  (await client.fetch(path, { method, data, failOnStatusCode: true })).json();
const session = async client => (await json(client, '/api/session', 'POST')).user;
async function save(client, entityId, privateName, year, fixture = entityId) {
  const { buffer: photo } = await sample(fixture);
  return json(client, '/api/me/collections', 'POST', {
    entityId, privateName, location: { lat: 30.5362, lng: 114.3641, zoneLabel: '校门', source: 'GPS' }, intent: 'BRING_HOME', idempotencyKey: `${entityId}-${year}`,
    takenAt: `${year}-04-12T08:00:00.000Z`, originalImageDataUrl: `data:image/webp;base64,${photo.toString('base64')}`,
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--enable-unsafe-swiftshader'] });
  let step = '两个独立会话，同一档案不同私名';
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const a = page.request, b = (await browser.newContext({ baseURL })).request;
    const viewer = await register(a);
    assert.notEqual(viewer.userId, (await register(b)).userId);
    const seed = await json(a, entity);
    const mine = await save(a, 'E17', '南门小橘', 2025);
    await save(a, 'E18', '书架白袜', 2023);
    const theirs = await save(b, 'E17', '乙的纸箱客', 2020, 'E18');
    assert.equal((await json(a, entity)).viewerPersonal.personalEntity.privateName, '南门小橘');
    assert.equal((await json(b, entity)).viewerPersonal.personalEntity.privateName, '乙的纸箱客');
    const publish = async (memory, caption) => (await json(b, `${entity}/contributions`, 'POST', {
      memoryId: memory.memoryId, caption,
    })).contribution;
    const unread = async () => (await json(a, subscriptions)).items.find(i => i.entityId === 'E17').unreadCount;
    const button = name => page.getByRole('button', { name, exact: true });
    const link = name => page.getByRole('link', { name, exact: true });
    const nav = page.getByRole('navigation', { name: '主导航' });
    const labels = ['我的空间', '地图', '拍一拍', '档案馆', '我的'];
    async function visit(name, path) {
      step = `导航：${name}`;
      await nav.getByRole('link', { name, exact: true }).click();
      await page.waitForURL(url => url.pathname === path);
      await nav.getByRole('link', { name, exact: true }).and(nav.locator('[aria-current="page"]')).waitFor();
      assert.deepEqual((await nav.getByRole('link').allTextContents()).map(text => text.trim()), labels);
      const box = await nav.boundingBox();
      assert.ok(box);
      const surface = await nav.locator('.dockSurface').boundingBox();
      assert.deepEqual(surface, box, '可见导航和点击区域应始终对齐');
      const gap = page.viewportSize().height - box.y - box.height;
      assert.ok(gap > 0 && box.x > 0 && box.x + box.width < page.viewportSize().width, `${name} 底部间距 ${gap}`);
    }
    const shot = async name => {
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png', animations: 'disabled' });
    };
    await page.goto('/me');
    await visit('我的空间', '/');
    await visit('拍一拍', '/capture');
    await page.getByRole('button', { name: /^在附近遇见/ }).waitFor();
    await page.getByRole('button', { name: /^只留给自己/ }).waitFor();
    await nav.waitFor();
    await shot('camera');
    await visit('我的', '/me');
    await page.getByRole('heading', { name: 'Coins' }).waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(), /私有贴纸|心愿回信|相遇记录|我的珍藏/);
    await shot('me');
    await visit('地图', '/map');
    step = '地图点位打开实体档案并返回';
    assert.equal(await button('照片列表').count(), 0);
    const pin = page.locator('.photoPin').filter({ has: page.locator('img[src="' + seed.entity.coverMedia.thumbUrl + '"]') });
    await page.locator('.photoPin').first().waitFor();
    await shot('map');
    if (await pin.count()) await pin.first().click();
    else await page.locator('.photoPin:has(i)').first().click();
    const cluster = page.locator('.flashChoice').filter({ hasText: seed.entity.currentName });
    if (await cluster.count()) await cluster.first().click();
    await page.waitForURL(url => url.pathname === '/e/E17' && url.searchParams.get('from') === 'map');
    await button('订阅后来').waitFor();
    await link('返回').click();
    await page.locator('.photoPin').first().waitFor();

    await visit('档案馆', '/archive');
    step = '翻页、按私名跳转、按拍摄日期倒序查看相遇';
    const book = page.getByRole('region', { name: '我的收藏照片展' });
    const leaf = book.locator('.archiveLeaf img');
    const firstName = await leaf.getAttribute('alt');
    assert.equal(firstName, '南门小橘');
    await shot('book');
    await button('下一页').click();
    await book.getByText('2 / 2').waitFor();
    assert.equal(await leaf.getAttribute('alt'), '书架白袜');
    await button('上一页').click();
    await book.getByRole('img', { name: firstName }).waitFor();
    await button('拍摄记录').click();
    const history = page.getByRole('region', { name: '相遇记录' }).getByRole('button');
    await history.first().waitFor();
    assert.match(await history.first().innerText(), /南门小橘/);
    assert.match(await history.last().innerText(), /书架白袜/);
    await button('我的收藏').click();
    await button('目录检索').click();
    await book.getByRole('searchbox', { name: '搜索档案' }).fill('小橘');
    await book.getByText('书架白袜', { exact: true }).waitFor({ state: 'hidden' });
    await book.getByRole('button', { name: /南门小橘/ }).click();
    await book.getByRole('img', { name: '南门小橘' }).waitFor();
    const bookURL = page.url();
    step = '收藏不自动订阅，主动订阅后回到刚才的照片展页';
    await book.locator('.archiveLeaf').click();
    await button('订阅后来').waitFor();
    assert.deepEqual((await json(a, subscriptions)).items, []);
    await button('订阅后来').click();
    await button('取消订阅').waitFor();
    assert.equal((await json(a, subscriptions)).items[0].unreadCount, 0);
    await link('返回').click();
    await page.waitForURL(bookURL);
    await book.getByRole('img', { name: '南门小橘' }).waitFor();

    step = '乙发布旧照，读取私图和纸签不清未读';
    const old = await publish(theirs.memory, '旧纸箱里的午觉');
    await json(a, `/api/me/memories/${mine.memory.memoryId}`);
    await page.reload();
    await page.locator('button[aria-label="最新动态"][data-new=true]').click();
    const slip = page.getByRole('region', { name: '订阅纸签' }).getByRole('link');
    await slip.getByText(old.caption).waitFor();
    await slip.getByText('1 条未读').waitFor();
    assert.equal(await unread(), 1);
    // 纸签出现后又有一条发布；目标既不是最后发布的，也不是拍摄日期最新的。
    const next = await publish((await save(b, 'E17', '乙的纸箱客', 2021)).memory, '第二年又见它');
    await slip.click();
    await page.waitForURL(url => url.pathname === '/e/E17' && url.searchParams.get('from') === 'archive'
      && url.searchParams.get('contribution') === old.contributionId);
    const story = page.getByRole('region', { name: '公开照片时间线' });
    await story.getByText(old.caption).waitFor();
    await page.getByText('2 张未读', { exact: true }).waitFor();
    assert.equal(await button('查看完整公开照片').getByRole('img').getAttribute('src'), old.media.originalUrl);
    assert.doesNotMatch(await page.locator('body').innerText(), /乙的纸箱客/);
    step = '今昔对照显示乙的旧照与另一时刻的公开照片';
    await button('今昔对照').click();
    const pair = story.getByLabel('两次相遇').getByRole('img');
    await pair.nth(1).waitFor();
    assert.deepEqual(await pair.evaluateAll(images => Promise.all(images.map(async img => {
      await img.decode();
      return img.getAttribute('src');
    }))),
      [old.media.originalUrl, seed.contributions[0].media.originalUrl]);
    await button('收起对照').click();

    step = '免费揉捏公开照片，不请求生成或使用私人网格';
    const mesh = `/api/contributions/${old.contributionId}/keepsake`;
    const requests = [];
    const track = request => {
      const { pathname, search } = new URL(request.url());
      requests.push(pathname + search);
    };
    page.on('request', track);
    await button('捏一捏').click();
    const canvas = button('按住揉捏纪念章');
    await canvas.waitFor();
    const box = await canvas.boundingBox();
    assert.ok(box && box.width > 0 && box.height > 0);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6, { steps: 6 });
    await page.mouse.up();
    await button('返回照片').click();
    page.off('request', track);
    assert.ok(requests.includes(mesh) && requests.includes(`${mesh}?part=surface`));
    assert.deepEqual(requests.filter(path => /^\/api\/(ai\/|me\/memories\/.*\/keepsake)/.test(path)), []);
    assert.equal((await session(a)).coinsAvailable, viewer.coinsAvailable);

    step = '只确认看到的一张，返回纸签后仍有一张未读';
    assert.equal(await unread(), 2);
    await button('确认已读至此').click();
    await page.getByText('1 张未读', { exact: true }).waitFor();
    assert.equal(await unread(), 1);
    await link('返回').click();
    await slip.getByText(next.caption).waitFor();
    await slip.getByText('1 条未读').waitFor();
    step = '撤回重算，公开图和网格失效，原片仅本人能读';
    for (const c of [next, old]) await json(b, `/api/contributions/${c.contributionId}`, 'DELETE');
    await button('刷新档案馆').click();
    await slip.filter({ hasText: '暂无新动态' }).waitFor();
    assert.equal(await unread(), 0);
    assert.deepEqual((await json(b, subscriptions)).items, []);
    for (const path of [mesh, `${mesh}?part=surface`, old.media.originalUrl, old.media.thumbUrl,
      `/api/me/memories/${theirs.memory.memoryId}`, theirs.memory.media.originalUrl, theirs.memory.media.thumbUrl]) {
      assert.equal((await a.get(path)).status(), 404, path);
    }
    assert.equal((await b.get(theirs.memory.media.originalUrl)).status(), 200);
    assert.equal((await a.get(mine.memory.media.originalUrl)).status(), 200);
    assert.equal((await b.get(mine.memory.media.originalUrl)).status(), 404);
    await page.goto('/e/E17?from=archive');
    await button('取消订阅').click();
    await button('订阅后来').waitFor();
    assert.deepEqual((await json(a, subscriptions)).items, []);
    assert.deepEqual(errors, []);
    console.log('通过：五栏、地图返回、照片展检索、订阅与纸签、今昔对照、免费捏捏、已读、撤回及私照隔离');
  } catch (error) {
    console.error(`失败动作：${step}`);
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
