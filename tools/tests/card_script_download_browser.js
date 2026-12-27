'use strict';

// Only browser module requests go through this route. A second import rejected from the document's
// failed-module map never reaches it. Test the message frames already on the page, not replacements.
const assert = require('node:assert/strict');
const {openStreamPage} = require('./helpers/stream-page');
const origin = 'https://scripts.example.test';
const front = '<!DOCTYPE html><html><body><div id="lamp"></div><script>' +
  'waitGlobalInitialized("Beacon").then(() => document.querySelector("#lamp").textContent = Beacon.light);</script></body></html>';
const scripts = {
  '/common.js': `
    parent.probe.shared++;
    eventOn('count_lights', () => parent.probe.taps++);
    export const number = 42;
  `,
  '/working.js': `
    import './common.js';
    parent.probe.started++;
    eventOn(tavern_events.CHAT_CHANGED, () => parent.probe.opens++);
    const lamp = parent.document.createElement('button');
    lamp.className = 'test-lamp';
    parent.document.body.appendChild(lamp);
  `,
  '/main.js': `
    import {number} from "./common.js";
    import {light} from "./lamp.js";
    parent.probe.recovered.push(getScriptId());
    const toggle = document.createElement('button');
    toggle.textContent = '点亮灯塔';
    toggle.onclick = () => parent.probe.click = getScriptId();
    document.getElementById('extensionsMenu').appendChild(toggle);
    eventOn(tavern_events.CHAT_CHANGED, chat => {
      parent.probe.chat.push(chat);
      initializeGlobal("Beacon", {light, number});
    });
  `,
  '/lamp.js': 'export const light = "灯亮了";',
  '/broken.js': 'const illegal: boolean = false;',
  '/await.js': 'await new Promise(resolve => { if (parent.probe.resumed) resolve(); else parent.probe.resume = resolve; }); parent.probe.finished = true;',
  '/open.js': 'await new Promise(resolve => eventOn(tavern_events.CHAT_CHANGED, resolve)); parent.probe.finished = true;',
  '/direct.js': 'initializeGlobal("Beacon", {light: "灯亮了", number: 42});',
};
const row = (id, content) => ({id, name: id, type: 'script', enabled: true, content});
async function setup(scenario, rows, options = {}) {
  await scenario('带有两条卡片界面的对话', `
    const {char, session} = await reset();
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
    char.scriptsEnabled = true;
    char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: ${JSON.stringify(rows)}}};
    const front = ${JSON.stringify(front)};
    char.first_mes = front;
    session.greetingChosen = session.creatorNotesSeen = true;
    session.msgs = [{role: 'assistant', content: front, seq: 1, opening: true}, {role: 'user', content: '天黑了', seq: 2},
      {role: 'assistant', content: front, seq: 3}];
    session.nextMessageSeq = 4;
    if (${!!options.first}) { session.msgs.length = 1; session.nextMessageSeq = 2; }
    window.probe = {started: 0, shared: 0, opens: 0, taps: 0, recovered: [], chat: [], waits: [], notices: []};
    new MutationObserver(changes => changes.forEach(change => change.addedNodes.forEach(node => {
      if (/脚本|初始化|blob:|Failed to fetch/.test(node.textContent)) window.probe.notices.push(node.textContent);
    })))
      .observe($('toasts'), {childList: true});
    CARD_SCRIPT_RETRY_MS = [100, 150, 200];
    setOnline(${!options.offline});
    D.currentCharId = char.id;
    setGenerationState('idle');
    renderChat();
  `);
}
async function checkLamps(page) {
  await page.waitForFunction(() => {
    const frames = [...document.querySelectorAll('#chat iframe')];
    return frames.length === 2 && frames.every(frame => frame.contentDocument?.getElementById('lamp')?.textContent === '灯亮了');
  }, null, {timeout: 7000});
}

async function restart(page, hits) {
  await page.reload();
  await require('./helpers/app-ready').waitForAppReady(page);
  hits.length = 0;
}

(async () => {
  const {page, scenario, close} = await openStreamPage();
  const hits = [];
  let missing = 2;
  await page.route(origin + '/**', route => {
    const file = route.request().url().slice(origin.length);
    hits.push(file);
    if ((file === '/lamp.js' || file === '/direct.js') && missing-- > 0) return route.abort();
    const body = scripts[file];
    return route.fulfill({status: body ? 200 : 404, contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body: body || ''});
  });
  try {
    const working = row('one', 'import "' + origin + '/working.js"'),
      main = row('two', 'import "' + origin + '/main.js"'),
      waits = row('three', 'await waitGlobalInitialized("Beacon"); eventOn(tavern_events.CHAT_CHANGED, () => parent.probe.waits.push([getScriptId(), Beacon.number]));');
    await setup(scenario, [working, main, waits]);
    await checkLamps(page);
    await page.waitForFunction(() => window.probe.waits.length > 0);
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.eventEmit('count_lights'));
    // The failed graph is checked first. Even with caching disabled, the successful retry
    // must use the linked graph, not risk a second transfer between checking and execution.
    assert.equal(hits.filter(file => file === '/lamp.js').length, 3);
    assert.equal(hits.filter(file => file === '/working.js').length, 2);
    assert.deepEqual(await page.evaluate(() => window.probe), {
      started: 1, shared: 1, opens: 1, taps: 1, recovered: ['two'], chat: ['s1'], waits: [['three', 42]], notices: [],
    });
    assert.equal(await page.locator('.test-lamp').count(), 1);
    await page.evaluate(() => openCurrentCardScriptLibrary());
    await page.frameLocator('.yeyu-script-library-frame').frameLocator('iframe').getByText('点亮灯塔').click({timeout: 4000});
    assert.equal(await page.evaluate(() => window.probe.click), 'two');

    await restart(page, hits);
    await setup(scenario, [working, main, waits]);
    await checkLamps(page);
    await page.waitForFunction(() => window.probe.waits.length === 1, null, {timeout: 3000});
    assert.deepEqual(await page.evaluate(() => window.probe.waits), [['three', 42]]);
    assert.deepEqual(hits.slice().sort(), ['/common.js', '/lamp.js', '/main.js', '/working.js'], '正常载入只请求一次');

    await restart(page, hits);
    await setup(scenario, [row('one', 'import "' + origin + '/broken.js"'), row('two', 'import("' + origin + '/missing.js") // 下载'),
      row('z-dependent', 'parent.probe.beforeWait = parent.Beacon.light; await waitGlobalInitialized("Beacon");'),
      row('zzz', 'parent.probe.after = true;')]);
    const button = page.getByRole('button', {name: '重新下载', exact: true});
    await button.waitFor({timeout: 5000});
    await page.waitForTimeout(350);
    assert.deepEqual(hits, ['/broken.js', '/missing.js'], '语法错误和明确的 404 都不自动重试');
    assert.equal(await page.evaluate(() => window.probe.after), true, '独立脚本不能因前一条 404 永远停住');
    assert.equal(await page.evaluate(() => window.probe.beforeWait), undefined);
    const notices = await page.evaluate(() => window.probe.notices);
    assert.equal(notices.filter(text => text.includes('没下载下来')).length, 1);
    assert.ok(!/blob:|Failed to fetch|仍在等待/.test(notices.join('')));
    scripts['/missing.js'] = 'initializeGlobal("Beacon", {light: "灯亮了"});';
    await button.click();
    await checkLamps(page);
    await page.waitForFunction(() => window.probe.beforeWait === '灯亮了', null, {timeout: 4000});
    assert.deepEqual(hits, ['/broken.js', '/missing.js', '/broken.js', '/missing.js'], '手动重试整套重新载入');
    assert.deepEqual(await page.evaluate(() => _cardScriptLibraryLive.scriptFailures.map(row => row.id)), ['one']);

    // The first, optional script is permanently gone. The remaining two share a module.
    // In the new library a second disconnection must consume only its own retry budget.
    // WebView 124 reports an ES module as "other", not the desktop browser's "script".
    await page.addInitScript(() => {
      const proto = PerformanceResourceTiming.prototype;
      const original = Object.getOwnPropertyDescriptor(proto, 'initiatorType').get;
      Object.defineProperty(proto, 'initiatorType', {configurable: true, get() {
        return this.name.endsWith('/gone.js') ? 'other' : original.call(this);
      }});
    });
    await restart(page, hits);
    const gone = row('00-gone', 'import "' + origin + '/gone.js"');
    await setup(scenario, [gone, working, main]);
    await checkLamps(page);
    await button.waitFor({timeout: 4000});
    assert.equal(hits.filter(file => file === '/gone.js').length, 1);
    assert.deepEqual(await page.evaluate(() => _cardScriptLibraryLive.scriptFailures.map(row => row.id)), ['00-gone']);
    assert.equal(await page.locator('.test-lamp').count(), 1);
    assert.equal(await page.evaluate(() => window.probe.shared), 1);
    await page.evaluate(() => {
      window.probe.frames = [...document.querySelectorAll('#chat iframe')];
      window.probe.old = _cardScriptLibraryLive.frame;
      document.querySelector('#send_textarea').value = '等会儿再发';
    });
    scripts['/gone.js'] = 'parent.probe.restored = (parent.probe.restored || 0) + 1;';
    missing = 1;
    await button.evaluate(node => { node.click(); node.click(); });
    await page.waitForFunction(() => window.probe.chat.length === 2, null, {timeout: 5000});
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.eventEmit('count_lights'));
    assert.equal(hits.filter(file => file === '/lamp.js').length, 3);
    assert.deepEqual(await page.evaluate(() => ({
      starts: window.probe.started, shared: window.probe.shared, opens: window.probe.opens, taps: window.probe.taps, restored: window.probe.restored,
      old: window.probe.old.isConnected, preserved: window.probe.frames.every(frame => frame.isConnected),
      ready: _cardScriptLibraryLive.state, errors: _cardScriptLibraryLive.scriptFailures, notices: window.probe.notices.length,
    })), {
      starts: 2, shared: 2, opens: 2, taps: 1, restored: 1, old: false, preserved: true,
      ready: 'ready', errors: [], notices: 1,
    });
    assert.equal(await page.inputValue('#send_textarea'), '等会儿再发');
    assert.equal(await page.locator('.test-lamp').count(), 1);
    assert.equal(await page.locator('.yeyu-script-library-frame').count(), 1);


    await restart(page, hits);
    missing = 1;
    await setup(scenario, [main], {offline: true});
    await page.waitForFunction(() => _cardScriptLibraryLive?.state === 'ready' && document.querySelectorAll('#chat iframe').length === 2);
    await page.evaluate(() => {
      document.querySelector('#send_textarea').value = '还没发出去';
      window.probe.frames = [...document.querySelectorAll('#chat iframe')];
      Object.defineProperty(document, 'hidden', {configurable: true, value: true});
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(navigator, 'onLine', {configurable: true, value: true});
      window.dispatchEvent(new Event('online'));
    });
    await page.waitForTimeout(600);
    assert.deepEqual(hits.slice().sort(), ['/common.js', '/lamp.js', '/main.js']);
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await checkLamps(page);
    assert.deepEqual(await page.evaluate(() => window.probe.notices), []);
    assert.equal(await page.inputValue('#send_textarea'), '还没发出去');
    assert.equal(await page.evaluate(() => window.probe.frames.length === 2 && window.probe.frames.every(frame => frame.isConnected)), true);
    assert.deepEqual(hits.slice().sort(), ['/common.js', '/common.js', '/lamp.js', '/lamp.js', '/main.js', '/main.js']);

    await restart(page, hits);
    missing = 1;
    await setup(scenario, [row('one', 'import "' + origin + '/direct.js"'),
      row('two', 'parent.probe.number = parent.Beacon.number;'),
      row('z-local', 'parent.probe.local = (parent.probe.local || 0) + 1;')], {offline: true});
    await button.waitFor({timeout: 4000});
    assert.equal(await page.evaluate(() => window.probe.local), 1, '持续离线不能一直压住本地脚本');
    assert.equal(hits.filter(file => file === '/direct.js').length, 1, '离线时不重复下载');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', {configurable: true, value: true});
      window.dispatchEvent(new Event('online'));
    });
    await checkLamps(page);
    assert.equal(await page.evaluate(() => window.probe.local), 1);
    assert.equal(await page.evaluate(() => window.probe.number), 42, '等前置脚本下载后再读它提供的值');
    assert.deepEqual(await page.evaluate(() => _cardScriptLibraryLive.scriptFailures), []);
    assert.equal(await button.count(), 0);

    await restart(page, hits);
    missing = 1;
    await setup(scenario, [row('one', '/* 单独导入 */ await import("' + origin + '/direct.js") /* 注释 */; // 初始化'),
      row('two', 'parent.probe.number = parent.Beacon.number;')]);
    await checkLamps(page);
    assert.equal(await page.evaluate(() => window.probe.number), 42);
    assert.deepEqual(hits, ['/direct.js', '/direct.js']);

    await restart(page, hits);
    await setup(scenario, [row('one', 'import("' + origin + '/await.js")'),
      row('two', 'parent.probe.resumed = true; parent.probe.resume?.();')]);
    await page.waitForFunction(() => window.probe.finished && _cardScriptLibraryLive.state === 'ready', null, {timeout: 4000});

    await restart(page, hits);
    await setup(scenario, [row('one', 'import("' + origin + '/open.js") // 等开场')]);
    await page.waitForFunction(() => window.probe.finished, null, {timeout: 4000});

    await restart(page, hits);
    await setup(scenario, [
      row('one', 'eventOn(tavern_events.CHAT_CHANGED, () => eventOn(tavern_events.MESSAGE_RECEIVED, () => initializeGlobal("Beacon", {number: 42})));'),
      row('two', 'await waitGlobalInitialized("Beacon"); parent.probe.number = Beacon.number;'),
    ], {first: true});
    await page.waitForFunction(() => window.probe.number === 42, null, {timeout: 4000});

    await restart(page, hits);
    await setup(scenario, [row('one', 'import("' + origin + '/direct.js"); // 注释\u2028parent.probe.line = 2;')]);
    await page.waitForFunction(() => window.probe.line === 2, null, {timeout: 4000});

    await restart(page, hits);
    missing = 1;
    await setup(scenario, [
      row('01-slow', 'eventOn(tavern_events.CHAT_CHANGED, () => new Promise(resolve => parent.probe.resume = resolve));'),
      row('02-later', 'import "' + origin + '/direct.js";' +
        'eventOn(tavern_events.CHAT_CHANGED, () => parent.probe.chat.push("open"));' +
        'eventOn(tavern_events.MESSAGE_RECEIVED, () => parent.probe.chat.push("message"));' +
        'eventOn(tavern_events.CHARACTER_MESSAGE_RENDERED, () => parent.probe.chat.push("render"));'),
    ], {first: true});
    await page.waitForFunction(() => window.probe.chat.length === 3 && window.probe.resume, null, {timeout: 5000});
    await page.evaluate(() => window.probe.resume());
    await page.waitForTimeout(200);
    assert.deepEqual(await page.evaluate(() => window.probe.chat), ['open', 'message', 'render']);

    await restart(page, hits);
    missing = 4;
    await setup(scenario, [working, main, waits]);
    await button.waitFor({timeout: 5000});
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(350);
    assert.equal(hits.filter(file => file === '/lamp.js').length, 4, '重试用完不能再补载');
    assert.deepEqual(await page.evaluate(() => [window.probe.started, window.probe.shared, window.probe.opens, window.probe.recovered.length]), [1, 1, 1, 0]);
    assert.deepEqual(await page.evaluate(() => _cardScriptLibraryLive.scriptFailures.map(row => row.id)), ['two']);
    await scenario('生成期间连点重新下载，完整保存后只重建一次', `
      window.fetch = async () => new Response(new ReadableStream({start(controller) {
        controller.enqueue(chunk('上半句，'));
        window.finishReply = () => {
          controller.enqueue(chunk('下半句。'));
          controller.enqueue(done);
          controller.close();
        };
      }}), {headers: {'content-type': 'text/event-stream'}});
      $('send_textarea').value = '请继续';
      window.reply = sendMessage();
    `);
    await page.waitForFunction(() => !!window.finishReply, null, {timeout: 5000});
    await button.evaluate(node => { node.click(); node.click(); });
    assert.equal(await page.evaluate(() => _cardScriptLibraryLive.downloads.restart), true);
    assert.equal(await page.evaluate(() => { window.finishReply(); return window.reply; }), true);
    await checkLamps(page);
    await page.waitForFunction(() => window.probe.waits.length === 1, null, {timeout: 3000});
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.eventEmit('count_lights'));
    assert.deepEqual(await page.evaluate(() => [getMsgs('c1').at(-1).content, window.probe.started, window.probe.shared, window.probe.opens, window.probe.taps]),
      ['上半句，下半句。', 2, 2, 2, 1]);
    assert.equal(await page.locator('.test-lamp').count(), 1);
    console.log('卡片脚本下载：共用依赖、永久 404、断网后重连、连点整套重载、单次按钮与事件、语法错误、后台、草稿与生成中回复通过');
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
