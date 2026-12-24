'use strict';

// 阅读导航：点一下就展开，列表是干净正文；逐条走、拖动、搜索结果间跳转都不收起，还能回到出发的那条。全应用不露浏览器滚动条。
const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {capturePageDiagnostics} = require('./helpers/page-diagnostics');
const {waitForAppReady} = require('./helpers/app-ready');

const assetsRoot = path.join(path.resolve(__dirname, '../..'), 'app/src/main/assets');
const TOTAL = 140;
let browser;
let server;

(async () => {
  server = createAssetServer(assetsRoot);
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({viewport: {width: 411, height: 905}, hasTouch: true, isMobile: true});
  const {pageErrors, consoleErrors} = capturePageDiagnostics(page);
  page.setDefaultTimeout(8000);
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page);
  await page.evaluate(async (total) => {
    D.characters = [{id: 'c', name: '守塔人', description: '', tags: [], extensions: {}}];
    D.currentCharId = 'c';
    const session = Object.assign(createBlankSession('会话', 's'), {greetingChosen: true});
    for (let i = 1; i <= total; i++) {
      const word = i === 20 || i === 100 ? '灯塔' : '山路';
      session.msgs.push({role: i % 2 ? 'assistant' : 'user', content: `<maintext>第${i}句，${word}。</maintext>`, seq: i, time: i});
    }
    D.chats = {c: {sessions: [session], activeSid: 's'}};
    updateChatUI();
    renderChat();
    setChatScrollBoundary(true);
  }, TOTAL);
  await page.waitForTimeout(300);
  const state = () => page.evaluate(() => ({
    open: _chatNavigation.open,
    place: $('chat-anchor-place').textContent,
    current: _chatNavigation.index,
    folded: $('chat-anchor-panel').classList.contains('is-folded'),
    seen: (el => !!el && el.getBoundingClientRect().bottom > 0 && el.getBoundingClientRect().top < innerHeight)(document.querySelector(`#chat [mesid="${_chatNavigation.index}"]`)),
  }));
  const settle = () => page.waitForFunction(() => !_uiMotions.size).then(() => page.waitForTimeout(350));

  await page.locator('#chat-navigation-reveal').click();
  await settle();
  const opened = await state(), origin = opened.current;
  assert.deepStrictEqual([opened.open, opened.folded, opened.place], [true, false, `第 ${origin + 1} 条，共 ${TOTAL} 条`]);
  const row = page.locator('#chat-anchor-list .is-current');
  await page.waitForFunction(() => document.querySelector('#chat-anchor-list .is-current span').textContent);
  assert.strictEqual(await row.locator('span').textContent(), `第${origin + 1}句，山路。`, '列表不露标签');
  assert.strictEqual(await page.locator('#chat-anchor-list [data-floor]').count(), TOTAL, '没加载出来的消息也在列表里');

  await page.locator('[aria-label="上一条"]').click();
  await page.locator('[aria-label="上一条"]').click();
  await settle();
  const stepped = await state();
  assert.deepStrictEqual([stepped.open, stepped.folded, stepped.current, stepped.seen], [true, true, origin - 2, true], '连着走不收起，列表让开');
  await page.locator('#chat-anchor-return').click();
  assert.strictEqual((await state()).current, origin, '回到出发的那条');

  const box = await page.locator('#chat-anchor-bars').boundingBox(), y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.9, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, y, {steps: 4});
  const held = await page.evaluate(() => [$('chat-anchor-place').textContent, _chatNavigation.index]);
  assert.ok(held[0].startsWith('第 36 条') && held[1] === origin, '拖动时只预览：' + held);
  await page.mouse.up();
  await settle();
  const dragged = await state();
  assert.deepStrictEqual([dragged.current, dragged.seen], [35, true], '松手才跳，未加载的消息会先加载');

  await page.locator('#chat-anchor-search').fill('灯塔');
  await page.waitForFunction(() => $('chat-anchor-place').textContent === '找到 2 条');
  await page.locator('[aria-label="下一条"]').click();
  assert.deepStrictEqual([(await state()).current, (await state()).place], [99, '找到的第 2 条，共 2 条'], '搜索时在结果之间走');
  await page.locator('#chat-anchor-search').click();
  await settle();
  await page.locator('#chat-anchor-list [data-floor="19"]').click();
  await settle();
  assert.strictEqual((await state()).open, false, '选中一条就收起');
  assert.ok(await page.evaluate(() => document.querySelector('#chat [mesid="19"]').getBoundingClientRect().top < innerHeight));

  // 正翻着列表时对话重绘，列表停在原处；换了对话就收起。
  await page.locator('[aria-label="清空关键词"]').click({force: true, timeout: 500}).catch(() => {});
  await page.locator('#chat-navigation-reveal').click();
  await page.evaluate(() => { if ($('chat-anchor-search').value) clearChatSearchKeyword(); });
  await settle();
  const topFloor = () => page.evaluate(() => { const list = $('chat-anchor-list'); return Array.from(list.children).find(row => row.offsetTop + row.offsetHeight > list.scrollTop + 1).dataset.floor; });
  await page.evaluate(() => { $('chat-anchor-list').scrollTop = 3000; });
  await page.waitForTimeout(250);
  const browsing = await topFloor();
  await page.evaluate(() => updateChatAnchors());
  await page.waitForTimeout(350);
  assert.strictEqual(await topFloor(), browsing, '重绘不拉走正在浏览的位置');

  // 高过一屏的消息从第一行读起，且不被留在上方的浮层压住。
  await page.evaluate(() => { getActiveSession('c').msgs[60].content = '很长的一段。\n\n'.repeat(120); renderChat(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => goToChatFloor(60));
  await settle();
  const clear = await page.evaluate(() => document.querySelector('#chat [mesid="60"]').getBoundingClientRect().top - $('chat-anchor-panel').getBoundingClientRect().bottom);
  assert.ok(clear >= -2 && clear < 80, '首行露在浮层下面：' + clear);

  // 输入后马上关掉，不在背后搜索。
  await page.locator('#chat-anchor-search').fill('山路');
  const searched = await page.evaluate(async () => {
    const original = chatSearchResults;
    let calls = 0;
    chatSearchResults = (...args) => { calls++; return original(...args); };
    closeChatNavigation();
    await new Promise(resolve => setTimeout(resolve, 260));
    chatSearchResults = original;
    return calls;
  });
  assert.strictEqual(searched, 0);
  await page.evaluate(() => {
    clearChatSearchKeyword();
    toggleChatNavigation();
    const other = Object.assign(createBlankSession('另一段', 's2'), {greetingChosen: true, msgs: [{role: 'user', content: '你好', seq: 1, time: 1}]});
    D.chats.c.sessions.push(other);
    D.chats.c.activeSid = 's2';
    renderChat();
  });
  assert.strictEqual((await state()).open, false, '换了对话就收起');

  // 数字框清空不算改值，越界的收回范围内；不可用的档位点不动。
  const fields = await page.evaluate(() => {
    const volume = $('card-bgm-volume'), out = [];
    const type = (value, name) => { volume.value = value; volume.dispatchEvent(new Event(name, {bubbles: true})); out.push([getAudioSettings('bgm').volume, getAudioSettings('bgm').muted, volume.value]); };
    type('40', 'input');
    type('', 'input');
    type('', 'change');
    type('300', 'change');
    const select = document.createElement('select');
    select.innerHTML = '<option>甲</option><option disabled>乙</option><option>丙</option>';
    select.dataset.control = 'segment';
    document.body.append(select);
    syncVisualControls(document.body);
    const steps = select.nextElementSibling.querySelectorAll('button');
    steps[1].click();
    const kept = select.selectedIndex;
    steps[0].dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
    const passed = select.selectedIndex;
    select.nextElementSibling.remove();
    select.remove();
    return {out, kept, passed};
  });
  assert.deepStrictEqual(fields, {out: [[40, false, '40'], [40, false, ''], [40, false, '40'], [100, false, '100']], kept: 0, passed: 2});

  const bars = await page.evaluate(() => Array.from(document.querySelectorAll('body *')).filter(el => getComputedStyle(el).scrollbarWidth !== 'none').length);
  assert.strictEqual(bars, 0, '没有元素露出浏览器滚动条');
  assert.deepStrictEqual([pageErrors, consoleErrors], [[], []]);
  console.log('reading navigation passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) server.close();
});
