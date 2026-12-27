// 使用播种的隔离库、vision-stub.cjs 和真实模型 worker。
const { chromium } = require('playwright');
const register = require('./register.cjs');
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
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, baseURL: base, reducedMotion: 'reduce',
      permissions: ['geolocation'], geolocation: { latitude: 30.5362, longitude: 114.3641 } });
    await register(p.request);
    p.setDefaultTimeout(20000);
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };
  const a = await tab();
  const btn = name => a.getByRole('button', { name, exact:true });
  const shot = async id => {
    if (process.env.SHOTS) await a.screenshot({ path: process.env.SHOTS + '/' + id + '.png' });
  };
  async function drag(x, y, toX, toY) {
    await a.mouse.move(x, y);
    await a.mouse.down();
    await a.mouse.move(toX, toY, { steps: 7 });
    await a.mouse.up();
  }
  const world = '/api/me/world';
  async function saveLayout() {
    const layout = a.waitForResponse(r => r.url().endsWith(world) && r.request().method() === 'PUT');
    await btn('保存布局').click();
    const result = await layout;
    assert.equal(result.status(), 200);
    return result.json();
  }
  const current = async () => (await a.request.get(world)).json();
  const canvas = a.locator('.stage canvas[data-rendered]');
  try {
    await a.goto('/capture');
    await a.getByRole('button', {name:/^在附近遇见/}).click();
    await btn('使用当前位置').click();
    const [chooser] = await Promise.all([a.waitForEvent('filechooser'), btn('从相册选择').click()]);
    await shot('lens');
    const identified = a.waitForResponse(r => r.url().endsWith('/api/ai/identify'));
    await chooser.setFiles(await require('./sample.cjs')('E18'));
    const res = await identified;
    const sent = res.request().postDataJSON();
    assert.deepEqual(Object.keys(sent).sort(), ['cropImageDataUrl', 'location']);
    assert.equal(sent.location.source, 'GPS');
    assert.equal(await a.getByRole('textbox').count(), 0);
    assert.deepEqual((await (await a.request.get('/api/me/memories')).json()).items, []);
    assert.equal(res.status(), 200);
    const confirm = btn('认识 TA');
    await confirm.waitFor();
    const box = await confirm.boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= 844, '确认实体应在首屏');
    await shot('match');
    await confirm.click();
    await btn('3D 造型').click();
    await btn('生成 3D 模型').waitFor();
    const entity = new URL(a.url()).pathname;
    assert.match(entity, /^\/e\//);
    assert.equal(await btn('放上岛').count(), 0);
    await shot('before-model');
    await btn('生成 3D 模型').click();
    const place = a.getByRole('dialog').getByRole('button', {name:'放上岛'});
    await place.waitFor();
    await shot('ready');
    await place.click();
    await canvas.waitFor();
    await shot('landed');
    await a.mouse.click(195, 426);
    // 点模型后先出现实体名牌，只有确认查看才进入档案。
    await btn('查看档案').click();
    await btn('从岛上收起').waitFor();
    assert.equal(new URL(a.url()).pathname, entity);
    await a.getByRole('link', { name:'返回' }).click();
    await canvas.waitFor();
    await btn('布置岛屿').click();
    await btn('保存布局').waitFor();
    await shot('layout');
    // 同一张画布：模型、山顶松树、东岸小屋。
    await drag(176, 426, 222, 431);
    await drag(74, 355, 139, 392);
    await drag(328, 416, 256, 446);
    await shot('moved');
    const saved = await saveLayout();
    const poses = saved.islands[0].presets;
    assert.equal(saved.places.length, 1);
    assert.ok(poses.some(p => p.kind === 'pine' && p.x > -7 && p.x < -4), JSON.stringify(poses));
    assert.ok(poses.some(p => p.kind === 'cottage' && p.x > 5 && p.x < 7), JSON.stringify(poses));
    assert.ok(saved.places[0].x > 1, JSON.stringify(saved.places[0]));
    await a.reload();
    await canvas.waitFor();
    assert.deepEqual(await current(), saved);
    await btn('布置岛屿').click();
    const updated = await a.request.put(world, { data: saved, failOnStatusCode: true });
    const latest = await updated.json();
    const conflict = a.waitForResponse(r => r.url().endsWith(world) && r.status() === 409);
    await btn('保存布局').click();
    await conflict;
    await a.getByText(/另一处已更新/).waitFor();
    assert.deepEqual(await current(), latest);
    await btn('布置岛屿').click();
    await btn('取消布置').click();
    assert.deepEqual(await current(), latest);
    await a.goto(entity);
    await btn('从岛上收起').click();
    await btn('放上岛').waitFor();
    await a.goto('/');
    await canvas.waitFor();
    await btn('布置岛屿').click();
    await btn('保存布局').waitFor();
    await shot('empty-layout');
    await drag(256, 446, 142, 455);
    await btn('取消布置').click();
    assert.deepEqual(await current(), latest);
    await btn('布置岛屿').click();
    await btn('保存布局').waitFor();
    await a.mouse.click(256, 446);
    await a.mouse.click(139, 400);
    const rotated = await saveLayout();
    for (const pose of poses) {
      const next = rotated.islands[0].presets.find(p => p.kind === pose.kind && p.index === pose.index);
      assert.deepEqual([next.x, next.z], [pose.x, pose.z]);
      assert.ok(Math.abs(next.rotationY - pose.rotationY - Math.PI / 4) < 1e-6, JSON.stringify(next));
    }
    assert.deepEqual(await current(), rotated);
    assert.deepEqual(errors, []);
    console.log('通过：本地识图与建模桩、真实异步任务、从档案上岛、点击模型回档案、拖动保存、冲突与收起');
  } catch (e) {
    console.log(errors, (await a.locator('body').innerText()).slice(0,420));
    await shot('failed-world');
    throw e;
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
