// 用隔离服务中的相似照片验证人工分支；不依赖云端或设备定位。
const { chromium } = require('playwright');
const register = require('./register.cjs');
const assert = require('node:assert/strict');
const sample = require('./sample.cjs');
const baseURL = process.env.TEST_ORIGIN;
assert.equal(new URL(baseURL).hostname, '127.0.0.1');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  const p = await browser.newPage({ baseURL, viewport: {width:390,height:844}, hasTouch:true,
    geolocation:{latitude:30.5362,longitude:114.3641}, permissions:['geolocation'] });
  p.setDefaultTimeout(10000);
  const button = name => p.getByRole('button', { name, exact:true });
  const shot = async name => {
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS+'/'+name+'.png', animations:'disabled' });
  };
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  async function checkFrame() {
    // 展开动画会同时缩放照片和相框，必须在同一帧读取两者的尺寸。
    const { frame, rect, ratio } = await p.getByAltText('这次拍到的照片').evaluate(img => ({
      frame: img.closest('.developing').getBoundingClientRect().toJSON(),
      rect: img.getBoundingClientRect().toJSON(),
      ratio: img.naturalWidth / img.naturalHeight,
    }));
    assert.ok(frame.width > 0 && frame.height > 0);
    assert.ok(Math.abs(frame.width - frame.height * ratio) < 1, '取景框应贴合原片比例');
    assert.ok(Math.abs(rect.width - frame.width) < 1 && Math.abs(rect.height - frame.height) < 1);
  }
  const nearby = async () => {
    await p.getByRole('button', { name: /^在附近遇见/ }).tap();
    assert.equal(await button('使用当前位置').count(), 0);
    await button('拍一张').waitFor();
  };
  async function select(checkSearching = false) {
    await nearby();
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'),button('从相册选择').tap()]);
    if (checkSearching) {
      // 暂停本机比对，确保能检查真实等待画面，再放行同一次请求。
      const gate = Promise.withResolvers();
      await p.route(/\/api\/map\?mode=PUBLIC$/, async route => {
        await gate.promise;
        await route.continue();
      }, { times: 1 });
      try {
        await chooser.setFiles(await sample('E18'));
        await button('使用当前位置').tap();
        await p.getByText('有人遇见过 TA 吗？').waitFor();
        await p.getByAltText('这次拍到的照片').evaluate(img => img.decode());
        await checkFrame();
        await p.setViewportSize({ width: 1440, height: 900 });
        await checkFrame();
        await shot('looking-wide');
      } finally { gate.resolve(); }
    } else {
      await chooser.setFiles(await sample('E18'));
      await button('使用当前位置').tap();
    }
    await p.getByText('是 TA 吗？').waitFor();
    await button('是').waitFor();
    assert.equal(await p.getByRole('dialog').count(), 0);
    assert.equal(await p.getByRole('textbox').count(),0);
    assert.equal(await button('使用当前位置').count(),0);
  }
  try {
    await register(p.request);
    await p.goto('/capture');
    await p.locator('.choiceTickets').waitFor();
    await shot('lens');
    await select(true);
    await checkFrame();
    await shot('near-wide');
    await p.setViewportSize({ width: 390, height: 844 });
    await checkFrame();
    await shot('near');
    await button('不是，拍拍别的').tap();
    await button('从相册选择').waitFor();
    assert.deepEqual((await (await p.request.get('/api/me/memories')).json()).items,[]);
    await p.goto('/capture');
    const identified = p.getByRole('region', {name:'最近的相遇'});
    await identified.getByRole('link', {name:/图书馆监考官/}).click();
    await p.waitForURL('**/e/E18?from=capture');
    await p.goto('/capture');
    await select();
    await button('不是，为 TA 创建档案').tap();
    await p.getByLabel('公开名称').waitFor();
    assert.equal(await button('确认公开这张照片').count(),0);
    await p.getByLabel('公开名称').fill('旺财');
    await button('确认公开这张照片').waitFor();
    const dialog = p.getByRole('dialog', {name:'公开建档'});
    const box = await dialog.boundingBox();
    assert.ok(Math.abs(box.y + box.height / 2 - 422) < 2);
    await shot('publish');
    await button('关闭').tap();
    await button('是').waitFor();
    assert.deepEqual((await (await p.request.get('/api/me/memories')).json()).items,[]);
    await button('更多选项').tap();
    await p.getByRole('button', { name: /写下我的爱称/ }).tap();
    await p.getByLabel('相遇日期').fill('2023-06-17');
    await button('回到识别结果').tap();
    const saved = p.waitForResponse(r => r.url().endsWith('/api/me/collections') && r.request().method() === 'POST');
    await button('是').tap();
    const body = await (await saved).json();
    assert.equal(body.personalEntity.entityId,'E18');
    assert.equal(body.memory.location.source, 'GPS');
    const taken = new Date(body.memory.takenAt);
    assert.deepEqual([taken.getFullYear(), taken.getMonth() + 1, taken.getDate()], [2023, 6, 17]);
    assert.equal(body.memory.activeContributionId,null);
    await p.waitForURL('**/e/E18?**');
    await p.goto('/capture');
    await button('拍摄历史').click();
    const first = identified.getByRole('link').first();
    assert.ok((await first.getAttribute('href')).includes(body.memory.memoryId));
    await shot('saved');
    await first.click();
    await p.waitForURL('**/e/E18?**');
    await p.goto('/capture');
    await button('识别历史').click();
    await identified.getByRole('link', {name:/图书馆监考官/}).waitFor();
    await shot('recent');
    const other = await browser.newPage({baseURL});
    await register(other.request);
    await other.goto('/capture');
    await other.getByRole('button', {name:/^在附近遇见/}).waitFor();
    assert.deepEqual((await (await other.request.get('/api/me/memories')).json()).items, []);
    assert.equal(await other.getByRole('region', {name:'最近的相遇'}).count(), 0);
    await other.close();
    await select();
    await button('不是，为 TA 创建档案').tap();
    await p.getByLabel('公开名称').fill('小橘');
    const created = p.waitForResponse(r => r.url().endsWith('/api/entities') && r.request().method() === 'POST');
    await button('确认公开这张照片').tap();
    const response = await created;
    assert.equal(response.request().postDataJSON().creationReason,'REJECTED_CANDIDATES');
    assert.equal((await response.json()).entity.currentName,'小橘');
    assert.deepEqual(errors,[]);
    console.log('PASS 自动本机查找、近似确认、重拍、两种历史回看、居中弹窗、取消无写入、明确确认公开才创建');
  } catch (error) {
    console.log(errors,(await p.locator('body').innerText()).slice(0,360));
    await shot('failure');
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
