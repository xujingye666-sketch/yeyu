'use strict';

// An interface a card script draws straight into a message has the bar a card frontend has: fullscreen, with the
// script's windows above it, and close, which lasts through redraws. Badges, rewritten prose and what floats have
// none; the bar follows an interface its script fills, hides or moves; and nothing is left when the script exits.
const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');

const script = `
const doc = window.parent.document, row = () => doc.querySelector('#chat .mes[data-msg-seq="2"]');
const add = (into, html) => { const box = doc.createElement('div'); box.innerHTML = html; const node = box.firstChild; into.append(node); return node; };
window.draw = () => {
  row().querySelectorAll('.panel').forEach(node => node.remove());
  add(row().querySelector('.mes_block'), '<section class="panel" style="height:300px;background:#fff"><button class="inside">开窗</button></section>')
    .querySelector('button').onclick = () => window.openWindow('late');
};
window.openWindow = name => add(doc.body, '<div class="window ' + name + '" style="position:fixed;inset:30% 10%;z-index:9;background:#7ac">窗口</div>');
window.start = () => {
  const block = row().querySelector('.mes_block');
  add(block, '<div class="tag-row"><button>小按钮</button></div>');
  add(block, '<div class="words" style="height:300px"></div>').attachShadow({mode: 'open'}).innerHTML = '<p>只有文字</p>';
  add(block, '<div class="floating" style="position:absolute;inset:0;height:400px;pointer-events:none"><button>浮层</button></div>');
  $('#chat .mes[data-msg-seq="1"] .mes_text', doc).html('<div class="prose" style="height:400px">改写成长段的正文，<a href="#">链接</a><details open><summary>折叠</summary>内容</details></div>');
  window.later = add(block, '<div class="later"></div>');
  // Placed from inside its shadow tree.
  const early = doc.createElement('div');
  early.className = 'window early';
  early.attachShadow({mode: 'open'}).innerHTML = '<style>:host { position: fixed; inset: 30% 10%; z-index: 9; background: #7ac; }</style>窗口';
  // Another script's stays where it is.
  window.parent.$('<div class="foreign" data-yeyu-frontend-owner="yeyu-other">别的脚本</div>').appendTo(doc.body);
  doc.body.append(early, doc.createElementNS('http://www.w3.org/2000/svg', 'svg'));
  draw();
};
window.into = box => add(box, '<section class="framed" style="height:200px"><button>框里</button></section>');
window.ready = true;
`;

(async () => {
  const {page, scenario, close} = await openStreamPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const run = name => page.evaluate(name => _cardScriptLibraryLive.frame.contentWindow[name](), name);
  const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50)))));
  const bars = () => page.evaluate(() => Array.from(document.querySelectorAll('.yeyu-card-panel-bar'), bar => bar.nextElementSibling && bar.nextElementSibling.className));
  const top = () => page.evaluate(() => {
    const row = document.querySelector('#chat .mes[data-msg-seq="2"]');
    return Math.round(row.getBoundingClientRect().top);
  });
  const bar = page.locator('.yeyu-card-panel-bar').first();
  // The name of what the reader sees in the middle of the screen.
  const seen = () => page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2).className);
  const place = name => page.evaluate(name => {
    const node = document.querySelector('.window.' + name), rect = node.getBoundingClientRect(), look = getComputedStyle(node);
    return [rect.left, rect.top, rect.width, rect.height, look.backgroundColor, look.color, look.padding, look.borderWidth, look.overflow].map(value => typeof value === 'number' ? Math.round(value) : value);
  }, name);
  const fullscreen = async mode => {
    await bar.locator('.yeyu-card-frontend-fullscreen-toggle').click();
    // The press itself may have scrolled the list.
    await settle();
    const item = bar.locator('[data-frontend-mode="' + mode + '"]'), before = await top();
    await item.evaluate(node => node.click());
    await page.waitForFunction(() => document.fullscreenElement && document.querySelector('.panel:popover-open') && document.querySelector('.window.early:popover-open'), null, {timeout: 5000});
    return before;
  };
  const leave = async () => {
    await page.evaluate(() => document.exitFullscreen());
    await page.waitForFunction(() => !document.fullscreenElement && !document.querySelector('[data-yeyu-panel]'), null, {timeout: 5000});
    // The chat's place is settled again a moment later.
    await page.waitForTimeout(400);
  };
  try {
    await page.evaluate(content => { window.__content = content; }, script);
    await scenario('脚本画在消息里的界面', `
      const {char, session} = await reset({visible: false});
      char.scriptsEnabled = true;
      char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [{id: 'a', name: '甲', type: 'script', enabled: true, content: __content}]}};
      session.greetingChosen = true;
      session.msgs = [1, 2, 3].map(seq => ({role: 'assistant', seq, content: '第 ' + seq + ' 条', time: seq, swipes: ['第 ' + seq + ' 条'], swipeId: 0}));
      session.nextMessageSeq = 4;
      setGenerationState('idle');
      switchAppPage('chat');
      await selectCharacter('c1');
    `);
    await page.waitForFunction(() => _cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready' && _cardScriptLibraryLive.frame.contentWindow.ready, null, {timeout: 10000});
    await run('start');
    await settle();
    assert.deepStrictEqual(await bars(), ['panel'], '只有真正的界面有按钮条');
    await page.evaluate(() => { _cardScriptLibraryLive.frame.contentWindow.later.innerHTML = '<div style="height:200px"><input></div>'; });
    await settle();
    assert.deepStrictEqual((await bars()).sort(), ['later', 'panel'], '后来才填内容的也有');
    await page.evaluate(() => { _cardScriptLibraryLive.frame.contentWindow.later.style.display = 'none'; });
    await settle();
    assert.strictEqual(await page.locator('.yeyu-card-panel-bar:visible').count(), 1, '脚本自己藏起来时，按钮条跟着藏');
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.later.remove());
    await settle();
    assert.deepStrictEqual(await bars(), ['panel'], '脚本删掉时，按钮条跟着走');
    assert.strictEqual(await page.evaluate(() => document.querySelector('.yeyu-card-panel-bar').textContent), '', '按钮条不给消息添文字');
    assert.strictEqual(await page.evaluate(() => _cardHostPanelsDue), 0, '没有变化就不再核对');

    // Filled without a change of size, shrunk to a badge, taken out and put back a moment later, moved elsewhere.
    const later = change => page.evaluate(change => { new Function('node', change)(_cardScriptLibraryLive.frame.contentWindow.later); }, change);
    await later('node.style.cssText = "height:200px"; node.innerHTML = ""; document.querySelector(".panel").after(node);');
    await settle();
    assert.deepStrictEqual(await bars(), ['panel']);
    await later('node.innerHTML = "<button>后补的</button>";');
    await settle();
    assert.deepStrictEqual(await bars(), ['panel', 'later'], '大小没变、后补控件也有');
    await later('node.style.height = "28px"; node.textContent = "徽章";');
    await settle();
    assert.deepStrictEqual(await bars(), ['panel'], '缩成徽章就没有了');
    await later('node.remove(); node.style.height = "200px"; node.innerHTML = "<button>又回来</button>";');
    await settle();
    await later('document.querySelector(".panel").after(node);');
    await settle();
    assert.deepStrictEqual(await bars(), ['panel', 'later'], '拿走再放回也有');
    await later('document.querySelector(".tag-row").before(node);');
    await settle();
    assert.deepStrictEqual(await bars(), ['later', 'panel'], '换了位置，按钮条跟过去');
    await later('node.remove();');
    await settle();

    // Inside a frame the card's own markup draws: the bar stands above it, and closing takes it along.
    await page.evaluate(() => {
      const box = window.__box = document.createElement('div');
      box.className = 'frame';
      box.style.cssText = 'padding:14px;border:2px solid';
      document.querySelector('#chat .mes[data-msg-seq="3"] .mes_text').replaceChildren(box);
      _cardScriptLibraryLive.frame.contentWindow.into(box);
    });
    await settle();
    assert.deepStrictEqual(await bars(), ['panel', 'frame'], '按钮条在卡片画的外框上面');
    await page.evaluate(() => {
      const columns = document.createElement('div');
      columns.style.display = 'flex';
      columns.append(Object.assign(document.createElement('div'), {textContent: '左栏'}));
      window.__box.after(columns);
      window.__columns = columns;
      _cardScriptLibraryLive.frame.contentWindow.into(columns).style.flex = '1';
    });
    await settle();
    assert.deepStrictEqual(await bars(), ['panel', 'frame'], '并排的放不下按钮条');
    assert.strictEqual(await page.evaluate(() => _cardHostPanelsDue), 0, '放不下也不反复试');
    await page.evaluate(() => { window.__columns.style.display = 'block'; });
    await settle();
    assert.deepStrictEqual(await bars(), ['panel', 'frame', 'framed'], '后来独占一行就有了');
    await page.evaluate(() => window.__columns.remove());
    // The words of a shadow tree get a button later; its host keeps its size.
    await page.evaluate(() => document.querySelector('.words').shadowRoot.append(document.createElement('button')));
    await settle();
    assert.deepStrictEqual((await bars()).sort(), ['frame', 'panel', 'words'], '影子树里后补控件也有');
    await page.evaluate(() => document.querySelector('.words').remove());
    await settle();

    await bar.scrollIntoViewIfNeeded();
    await settle();
    const placed = await place('early');
    for (const mode of ['phone', 'desktop']) {
      const before = await fullscreen(mode);
      assert(/^window early/.test(await seen()), '脚本原有的窗口露在全屏界面上面');
      assert.deepStrictEqual(await place('early'), placed, '进全屏不改窗口的位置和样子');
      assert.strictEqual(await page.locator('.foreign[popover]').count(), 0, '别的脚本的窗口不跟上来');
      await page.evaluate(() => { document.querySelector('.window.early').style.display = 'none'; });
      assert.strictEqual(await seen(), 'panel');
      await page.locator('.inside').click();
      assert(/^window late/.test(await seen()), '全屏里新开的窗口也在上面');
      assert.strictEqual(await page.evaluate(() => { const box = document.querySelector('.window.late').getBoundingClientRect(); return Math.round(box.left / innerWidth * 10); }), 1, '窗口的位置照脚本自己的样式');
      await page.evaluate(() => document.querySelector('.panel').style.setProperty('color', 'rgb(200, 0, 0)'));
      await leave();
      assert.strictEqual(await page.locator('[popover][data-yeyu-frontend-owner]').count(), 0);
      assert.deepStrictEqual(await page.evaluate(() => [document.querySelector('.window.early').getAttribute('style'), document.querySelector('.panel').getAttribute('style')]), ['display: none;', 'height: 300px; background: rgb(255, 255, 255); color: rgb(200, 0, 0);'], '退出后只留脚本自己写的样式');
      await page.evaluate(() => document.querySelector('.panel').style.removeProperty('color'));
      assert(Math.abs(await top() - before) <= 1, '退出全屏回到原来的位置');
      await page.evaluate(() => { document.querySelector('.window.late').remove(); document.querySelector('.window.early').style.display = ''; });
    }
    // What its script hides, or takes out and puts back, no longer fills the screen.
    for (const change of ['panel.style.display = "none"', 'panel.style.visibility = "hidden"', 'const next = panel.nextSibling, parent = panel.parentNode; panel.remove(); parent.insertBefore(panel, next)']) {
      await fullscreen('phone');
      await page.evaluate(change => new Function('panel', change)(document.querySelector('.panel')), change);
      await page.waitForFunction(() => !document.fullscreenElement && !document.querySelector('[data-yeyu-panel], [popover][data-yeyu-frontend-owner]'), null, {timeout: 5000});
      await page.evaluate(() => { document.querySelector('.panel').style.display = document.querySelector('.panel').style.visibility = ''; });
      await settle();
      assert.deepStrictEqual(await bars(), ['panel', 'frame'], '之后按钮条还在');
    }
    await page.evaluate(() => document.querySelector('.window.early').remove());

    await bar.locator('.yeyu-card-frontend-stop').click();
    const closed = () => page.evaluate(() => [document.querySelector('.panel').offsetHeight, Array.from(document.querySelector('.yeyu-card-panel-bar').querySelectorAll('.btn'), node => node.offsetHeight > 0 && node.className.split(' ').pop()).filter(Boolean)]);
    assert.deepStrictEqual(await closed(), [0, ['yeyu-card-frontend-reload']], '关闭后只剩重新打开');
    assert(await page.evaluate(() => document.querySelector('.yeyu-card-frontend-reload').getBoundingClientRect().right < innerWidth / 2), '重新打开在左边，不被右下角的悬浮按钮压住');
    await page.evaluate(() => renderChat());
    await settle();
    assert.deepStrictEqual(await closed(), [0, ['yeyu-card-frontend-reload']], '重画消息后仍关着');
    await run('draw');
    await settle();
    assert.deepStrictEqual(await closed(), [0, ['yeyu-card-frontend-reload']], '脚本重画自己的界面后仍关着');
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.yeyu-card-panel-bar').length), await page.locator('.framed').count() + 1);
    await bar.locator('.yeyu-card-frontend-reload').click();
    assert.strictEqual((await closed())[0], 300, '重新打开');

    // The script's exit from fullscreen takes everything along.
    await page.evaluate(() => {
      const box = window.__box = document.createElement('div');
      box.className = 'frame';
      document.querySelector('#chat .mes[data-msg-seq="3"] .mes_text').replaceChildren(box);
      _cardScriptLibraryLive.frame.contentWindow.into(box);
    });
    await run('start');
    await settle();
    await page.locator('.yeyu-card-panel-bar').last().locator('.yeyu-card-frontend-stop').click();
    assert.strictEqual(await page.evaluate(() => window.__box.offsetHeight), 0, '关闭时外框一起收起');
    // Another of its kind drawn before a closed one stands open, and a frame that gets words of its own is seen again.
    await page.evaluate(() => {
      const other = document.createElement('div');
      window.__box.before(other);
      _cardScriptLibraryLive.frame.contentWindow.into(other);
    });
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => Array.from(document.querySelectorAll('.framed'), node => node.offsetHeight)), [200, 0], '新画的同类界面不受牵连');
    await page.evaluate(() => {
      window.__box.prepend('外框里的正文');
      window.__box.querySelector('.framed').dataset.changed = '1';
    });
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => [window.__box.offsetHeight > 0, window.__box.querySelector('.framed').offsetHeight]), [true, 0], '外框里有了正文就只收起界面');
    await bar.scrollIntoViewIfNeeded();
    await fullscreen('phone');
    await page.evaluate(() => stopCardScriptLibrary());
    await page.waitForFunction(() => !document.fullscreenElement && !document.querySelector('.panel, .window, .yeyu-card-panel-bar, [data-yeyu-panel]'), null, {timeout: 5000});
    assert.deepStrictEqual(errors, []);
    console.log('interfaces scripts draw into messages can go fullscreen and be closed');
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
