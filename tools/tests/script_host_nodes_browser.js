'use strict';

// Whatever a card script adds to the host page, in whatever way, goes when the script exits: stopped by hand, or left
// behind by switching character. Its own exit handler still finds what it added, and neither the app's nodes nor
// another script's are touched. While there, its frames stop drawing when out of sight, and a surface filling the
// screen gives way at the edges.
const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');

// Every way to put a node on the page; each adds one element with class "left" (and its own data-way).
const ways = `
const doc = window.parent.document, head = doc.head, body = doc.body, html = way => '<div class="left" data-way="' + way + '">浮层</div>';
const style = way => '<style class="left" data-way="' + way + '">#chat .mes_text { letter-spacing: 5px; }</style>';
window.add = () => {
  $(style('jq-html-appendTo')).appendTo(head);
  $(html('jq-html-body')).appendTo(body);
  $(body).append(html('jq-append-string'));
  $(body).prepend(html('jq-prepend-string'));
  $('#typing', doc).first().after(html('jq-after-string'));
  $(html('jq-insertBefore')).insertBefore($('#chat', doc));
  window.parent.$(html('parent-jq')).appendTo('body');
  head.insertAdjacentHTML('beforeend', style('insertAdjacentHTML'));
  doc.querySelector('#chat').insertAdjacentHTML('beforebegin', html('insertAdjacentHTML-beside'));
  body.insertAdjacentElement('beforeend', $(html('insertAdjacentElement'))[0]);
  const made = doc.createElement('style');
  made.className = 'left';
  made.textContent = '#chat .mes_text { letter-spacing: 5px; }';
  head.appendChild(made);
  const holder = document.createElement('div');
  holder.innerHTML = html('innerHTML-child');
  body.append(holder.firstChild);
  const template = document.createElement('template');
  template.innerHTML = html('template');
  body.append(template.content);
  body.append(new DOMParser().parseFromString(html('parser'), 'text/html').body.firstChild);
  const bar = doc.querySelector('#typing');
  bar.innerHTML += html('innerHTML-rewrite');
  $('#typing', doc).wrap('<section class="left" data-way="wrap"></section>');
  $('#send_but', doc).detach().appendTo($('<span class="left" data-way="moved"></span>').insertAfter(doc.querySelector('#send_textarea')));
  body.append('脚本文字');
  const range = doc.createRange();
  range.selectNodeContents(body);
  range.collapse(false);
  range.insertNode($(html('range'))[0]);
  $('#chat .mes_text', doc).html('<p>改写的正文</p>');
  // An app node passing through a box built in the frame, one taken out and put back, its HTML changed in part.
  const box = document.createElement('div');
  box.className = 'left';
  box.append(doc.querySelector('#chat-anchor-panel'));
  body.append(box);
  const slot = doc.querySelector('#quick-reply-bar').parentNode, taken = Array.from(slot.childNodes);
  slot.replaceChildren();
  slot.append(...taken);
  const status = doc.querySelector('#typing');
  status.innerHTML = status.innerHTML.replace('正在生成', '请稍候').replace('</span></div>', '</span>' + html('innerHTML-nested') + '</div>');
  const around = doc.createElement('b'), words = doc.createRange();
  around.className = 'left';
  words.selectNodeContents(doc.querySelector('#empty-home-title'));
  words.surroundContents(around);
  const sheet = new window.parent.CSSStyleSheet();
  sheet.replaceSync('#chat .mes_text { word-spacing: 3px; }');
  doc.adoptedStyleSheets.push(sheet);
  const own = Array.from(doc.styleSheets).find(item => item.ownerNode.tagName === 'LINK' && item.href.startsWith(location.origin === 'null' ? window.parent.location.origin : location.origin));
  own.insertRule('#chat .mes_text { text-indent: 7px; }', own.cssRules.length);
  new Function('body', 'html', 'body.insertAdjacentHTML("beforeend", html)')(body, html('new-function'));
};
add();
// Vue draws a change on its own, with none of the card's code on the stack.
const {createApp, h, ref, Teleport} = Vue, shown = ref(false);
createApp({render: () => h(Teleport, {to: body}, shown.value ? [h('div', {class: 'left', 'data-way': 'vue'}, '浮层')] : [])}).mount(document.createElement('div'));
setTimeout(() => { shown.value = true; }, 0);
(async () => { await 1; body.insertAdjacentHTML('beforeend', html('after-await')); window.late = true; })();
Promise.resolve($(html('native-callback'))[0]).then(body.appendChild.bind(body));
setTimeout(() => $(html('timer')).appendTo(body), 0);
`;
// What it writes on the parent window is taken back with it, so the handler reports into a list of the page's.
const cleanup = `
window.addEventListener('pagehide', () => {
  const found = doc.querySelectorAll('.left').length, style = !!doc.querySelector('[data-way="insertAdjacentHTML"]');
  window.parent.__cleanup.push([found > 0, style, $('.left', doc).length === found]);
  $('style.left', doc).remove();
});
`;

(async () => {
  const {page, scenario, close} = await openStreamPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const ready = () => page.waitForFunction(() => {
    const live = _cardScriptLibraryLive;
    return live && live.state === 'ready' && live.frame.contentWindow.late && document.querySelector('[data-way="timer"]') && document.querySelector('[data-way="vue"]');
  });
  // The page as the app draws it: markup outside the chat, and how the message text looks.
  const look = () => page.evaluate(() => {
    const text = document.querySelector('#chat .mes_text');
    return {
      left: document.querySelectorAll('.left, [data-yeyu-frontend-owner]').length, words: document.body.innerText.includes('脚本文字'),
      spacing: getComputedStyle(text).letterSpacing, words2: [getComputedStyle(text).wordSpacing, getComputedStyle(text).textIndent],
      app: ['chat-anchor-panel', 'quick-reply-bar', 'send_textarea', 'generation-status-text'].map(id => document.getElementById(id) && document.getElementById(id).parentElement.id), title: document.querySelector('#empty-home-title').innerHTML, head: Array.from(document.head.children, node => node.tagName + (node.id || node.getAttribute('src') || node.getAttribute('href') || '')),
      bar: document.querySelector('#typing').outerHTML, composer: document.querySelector('#send_but').parentElement.className,
    };
  });
  try {
    await page.evaluate(value => { window.__code = value; }, {ways, cleanup});
    for (const [name, content] of [['不带自带清理', ways], ['带自带清理', ways + cleanup]]) {
      await page.evaluate(content => { window.__content = content; window.__cleanup = []; }, content);
      await scenario(name, `
        const {char, session} = await reset({visible: false});
        const plain = parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name: '普通卡', description: '无脚本', first_mes: ''}});
        plain.id = 'c2';
        D.characters.push(plain);
        const other = createBlankSession('普通', 'p1');
        other.greetingChosen = true;
        other.msgs = [{role: 'assistant', seq: 1, content: '普通卡的回复', time: 1, swipes: ['普通卡的回复'], swipeId: 0}];
        other.nextMessageSeq = 2;
        D.chats.c2 = {activeSid: 'p1', sessions: [other]};
        char.scriptsEnabled = true;
        char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [{id: 'a', name: '甲', type: 'script', enabled: true, content: __content}]}};
        session.greetingChosen = true;
        setGenerationState('idle');
        switchAppPage('chat');
        await selectCharacter('c2');
      `);
      const clean = await look();
      assert.deepStrictEqual([clean.left, clean.spacing], [0, 'normal']);
      for (const exit of ['停止脚本', '切换角色', '切换会话']) {
        const label = name + '，' + exit;
        await page.evaluate(() => { window.__cleanup = []; resumeCardScriptLibrary(D.characters[0]); return selectCharacter('c1'); });
        await ready();
        const during = await page.evaluate(() => [
          Array.from(document.querySelectorAll('.left')).filter(node => !node.hasAttribute('data-yeyu-frontend-owner')).map(node => node.dataset.way),
          getComputedStyle(document.querySelector('#chat .mes_text')).letterSpacing, getComputedStyle(document.querySelector('#chat .mes_text')).textIndent, getComputedStyle(document.querySelector('#chat .mes_text')).wordSpacing, document.body.innerText.includes('脚本文字'),
        ]);
        assert.deepStrictEqual(during, [[], '5px', '7px', '3px', true], label + '：每个节点都记得是谁加的，样式照常生效');
        // Reloading the scripts takes the old ones' nodes away before the new ones add theirs.
        const count = await page.evaluate(() => { const count = document.querySelectorAll('.left').length; window.__old = document.querySelector('[data-way="timer"]'); _cardScriptLibraryLive.frame.contentWindow.location.reload(); return count; });
        await page.waitForFunction(() => !window.__old.isConnected);
        await ready();
        assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.left').length), count, label + '：重新载入后不重复');
        assert.strictEqual(await page.evaluate(() => document.querySelector('#chat .mes_text').textContent), '改写的正文');
        await page.evaluate(() => { window.__cleanup = []; });
        if (exit === '停止脚本') {
          await page.evaluate(() => stopCardScriptLibrary(getChar()));
          assert.strictEqual(await page.evaluate(() => document.querySelector('#chat .mes_text').textContent), '请继续', label + '：被脚本改写的正文恢复');
          assert.deepStrictEqual({...await look(), bar: clean.bar}, clean, label + '：页面回到原样');
        }
        if (exit === '切换会话') {
          // The scripts and what they put on the page stay, but for the one within a title that the app writes anew; the
          // other chat's message is as it was written.
          await page.evaluate(async () => {
            const other = createBlankSession('另一段', 's2');
            other.greetingChosen = true;
            other.msgs = [{role: 'assistant', seq: 1, content: '另一段的回复', time: 1}];
            other.nextMessageSeq = 2;
            D.chats.c1.sessions.push(other);
            window.__old = document.querySelector('[data-way="timer"]');
            await switchSession('s2');
          });
          await page.waitForFunction(() => cardScriptLibraryInChat() && _cardScriptLibraryLive.owner.sessionId === 's2');
          assert.deepStrictEqual(await page.evaluate(() => [window.__old.isConnected, document.querySelectorAll('.left').length, document.querySelector('#chat .mes_text').textContent]),
            [true, count - 1, '另一段的回复'], label + '：脚本加的东西还在，只有一份');
          await page.evaluate(() => { D.chats.c1.sessions.pop(); D.chats.c1.activeSid = 's1'; });
        }
        await page.evaluate(() => selectCharacter('c2'));
        assert.deepStrictEqual({...await look(), bar: clean.bar}, clean, label + '：普通卡的页面与没有脚本时一致');
        if (content !== ways) assert.deepStrictEqual(await page.evaluate(() => window.__cleanup[0]), [true, true, true], label + '：脚本自己的清理找得到自己加的东西');
      }
    }

    // Two frames: a message's frontend exits, the library's nodes stay; what the app adds while a script calls it is
    // the app's; a callback that fires after the exit leaves nothing behind.
    await scenario('两个脚本', `
      const char = D.characters[0], session = getActiveSession('c1');
      char.extensions.tavern_helper.scripts[0].content = 'const doc = window.parent.document; $("<div class=\\\\"library\\\\">常驻</div>").appendTo(doc.body); const page = doc.body; window.later = async (gate, make) => { await gate; make(page); }; window.ready = true;';
      char.regexScripts = [{id: 'w', scriptName: '天气', findRegex: '\\\\[天气\\\\]', replaceString: __front, placement: [2], markdownOnly: true, disabled: false}];
      session.msgs = [{role: 'assistant', seq: 1, content: '早[天气]', time: 1, swipes: ['早[天气]'], swipeId: 0}];
      resumeCardScriptLibrary(char);
      await selectCharacter('c1');
    `.replace('__front', JSON.stringify('```html\n<html><body><p>天气</p><script>const doc = window.parent.document; $(\'<div class="panel-front">界面</div>\').appendTo(doc.body); toastr.info("宿主提示"); window.parent.toast("应用提示", "info"); window.addEventListener("pagehide", () => setTimeout(() => doc.body.insertAdjacentHTML("beforeend", "<div class=\\"panel-front\\">迟到</div>"), 0)); const page = doc.body; window.later = async (gate, make) => { await gate; make(page); }; window.ready = true;</script></body></html>\n```')));
    await page.waitForFunction(() => {
      const frame = document.querySelector('#chat iframe.yeyu-card-frontend-frame');
      return document.querySelector('.library') && frame && frame.contentWindow && frame.contentWindow.ready;
    });
    assert.deepStrictEqual(await page.evaluate(() => [document.querySelectorAll('.panel-front').length, Array.from(document.querySelectorAll('#toasts > *')).filter(node => node.hasAttribute('data-yeyu-frontend-owner')).length, document.querySelectorAll('#toasts > *').length > 0]), [1, 0, true], '应用自己的提示不算脚本的');
    // Each script holds on to the page's body and adds to it after a wait, while the other one looked at the page last;
    // each also adds to the other's node.
    const alternate = () => page.evaluate(async () => {
      const script = _cardScriptLibraryLive.frame.contentWindow, front = document.querySelector('#chat iframe.yeyu-card-frontend-frame').contentWindow;
      const pair = [[script, front, 'by-library', '.panel-front'], [front, script, 'by-front', '.library']];
      for (const [own, other, name, inside] of pair) {
        const run = own.eval('(name, inside) => later(Promise.resolve(), page => { page.insertAdjacentHTML("beforeend", "<i class=\\"" + name + "\\"></i>"); page.querySelector(inside).insertAdjacentHTML("beforeend", "<i class=\\"" + name + "\\"></i>"); })')(name, inside);
        void other.parent.document.body;
        await run;
      }
      return pair.map(row => document.querySelectorAll('.' + row[2]).length);
    });
    const left = () => page.evaluate(() => ['.panel-front', '.by-front', '.library', '.by-library'].map(name => document.querySelectorAll(name).length));
    assert.deepStrictEqual(await alternate(), [2, 2]);
    // Rebuilt in place, the old frame is still there while the new one starts: what it adds then is still its own.
    await page.evaluate(async () => {
      const old = document.querySelector('#chat iframe.yeyu-card-frontend-frame'), run = old.contentWindow.eval('later(Promise.resolve(), page => page.insertAdjacentHTML("beforeend", "<i class=\\"by-front\\"></i>"))');
      cardFrontendRebuildMessage(0, true);
      await run;
    });
    assert.strictEqual((await left())[1], 1);
    await page.waitForFunction(() => {
      const frames = document.querySelectorAll('#chat iframe.yeyu-card-frontend-frame');
      return !_cardFrontendRetiring.size && !_cardFrontendReplaced.size && frames.length === 1 && frames[0].contentWindow.ready;
    });
    assert.deepStrictEqual(await left(), [1, 0, 1, 2], '重建后旧界面的节点清掉，新界面与常驻脚本的都在');
    assert.deepStrictEqual(await alternate(), [4, 2]);
    await page.evaluate(() => stopCardScriptLibrary(getChar()));
    assert.deepStrictEqual(await left(), [1, 2, 0, 0], '常驻脚本退出不带走界面的节点');
    await page.evaluate(() => resumeCardScriptLibrary(getChar()));
    await page.waitForFunction(() => _cardScriptLibraryLive && _cardScriptLibraryLive.frame.contentWindow.ready);
    await alternate();
    await page.evaluate(() => stopCardFrontend(document.querySelector('#chat .yeyu-card-frontend').dataset.frontendKey));
    await page.waitForFunction(() => !_cardFrontendRetiring.size);
    assert.deepStrictEqual(await left(), [0, 0, 1, 2], '界面退出不带走常驻脚本和应用的节点，迟到的回调也不留下东西');

    // A script's own fullscreen: a dialog over everything, turned by a quarter in portrait, with a frame that draws.
    await page.evaluate(() => { document.documentElement.style.setProperty('--native-safe-top', '40px'); document.documentElement.style.setProperty('--native-safe-bottom', '16px'); });
    await scenario('自建全屏', `
      const char = D.characters[0];
      char.extensions.tavern_helper.scripts[0].content = __stage;
      resumeCardScriptLibrary(char);
    `.replace('__stage', JSON.stringify(`
      const doc = window.parent.document, screen = doc.createElement('dialog'), stage = doc.createElement('div'), frame = doc.createElement('iframe');
      screen.className = 'own-screen';
      screen.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:#123';
      stage.style.cssText = 'position:absolute;left:100%;top:0;width:100vh;height:100vw;transform-origin:0 0;transform:rotate(90deg)';
      frame.style.cssText = 'width:100%;height:100%;border:0';
      frame.srcdoc = '<body style="margin:0;background:#456"><button style="position:fixed;left:0;top:0">左上</button><button style="position:fixed;right:0;bottom:0">右下</button><script>window.drawn=0;(function draw(){window.drawn++;requestAnimationFrame(draw)})()<\\/script>';
      stage.append(frame);
      screen.append(stage);
      doc.body.append(screen);
      window.bare = html => {
        const bare = doc.createElement('iframe');
        bare.className = 'bare';
        bare.style.cssText = 'position:fixed;left:50%;top:50%;width:100vw;height:100vh;translate:-50% -50%;border:0;z-index:9999';
        bare.srcdoc = html;
        doc.body.append(bare);
      };
    `)));
    await page.waitForFunction(() => document.querySelector('.own-screen iframe')?.contentWindow.drawn);
    const own = name => page.evaluate(name => document.querySelector('.own-screen')[name](), name);
    const drawnIn = time => page.evaluate(async time => {
      const win = document.querySelector('.own-screen iframe').contentWindow, before = win.drawn;
      let frames = 0, on = true;
      (function count() { if (on) { frames++; requestAnimationFrame(count); } })();
      await new Promise(resolve => setTimeout(resolve, time));
      on = false;
      return [win.drawn - before, frames];
    }, time);
    const margins = () => page.evaluate(() => {
      const rect = document.querySelector('.own-screen iframe').getBoundingClientRect();
      return [rect.left, rect.top, innerWidth - rect.right, innerHeight - rect.bottom].map(Math.round);
    });
    for (const round of ['第一次打开', '再次打开']) {
      await own('showModal');
      await page.waitForTimeout(200);
      // Seen in landscape: both sides clear of the wider of cutout and gesture area, the lower edge of the gesture bar.
      assert.deepStrictEqual(await margins(), [16, 40, 0, 40], round + '：自建全屏让出边缘');
      const [drawn, frames] = await drawnIn(300);
      assert(drawn > 5 && drawn <= frames + 1, round + '：看得见时每帧画一次，不丢不重，实得 ' + drawn + ' / ' + frames);
      await own('close');
      await page.waitForTimeout(100);
      assert.strictEqual((await drawnIn(300))[0], 0, round + '后关闭：看不见就不画');
      assert.strictEqual(await page.evaluate(() => document.querySelector('.own-screen').style.cssText.includes('translate')), false, '关闭后样式还原');
    }
    // `visibility` alone is announced by no event; set on the frame itself, too.
    await own('showModal');
    await page.evaluate(() => { document.querySelector('.own-screen iframe').style.visibility = 'hidden'; });
    await page.waitForTimeout(100);
    assert.strictEqual((await drawnIn(300))[0], 0, '用 visibility 藏起来也不画');
    await page.evaluate(() => { document.querySelector('.own-screen iframe').style.visibility = ''; });
    await page.waitForTimeout(500);
    assert((await drawnIn(300))[0] > 5, '用 visibility 显示回来接着画');
    // The app's own dialog over it leaves it in place.
    await page.evaluate(() => { window.__over = cardHostPopupOpen(_cardScriptLibraryLive, '问一句', 2, '', {}); });
    await page.evaluate(() => cardHostScheduleScreen());
    await page.waitForTimeout(200);
    assert.deepStrictEqual(await margins(), [16, 40, 0, 40], '上面叠了弹窗时不动');
    await page.evaluate(() => { window.__over.close(); });
    await own('close');
    // A bare frame over the screen, placed by percentages.
    await page.evaluate(() => {
      _cardScriptLibraryLive.frame.contentWindow.bare('<body style="margin:0;background:#456">界面</body>');
    });
    await page.waitForTimeout(500);
    assert.deepStrictEqual(await page.evaluate(() => { const rect = document.querySelector('.bare').getBoundingClientRect(); return [rect.left, rect.top, innerWidth - rect.right, innerHeight - rect.bottom].map(Math.round); }), [0, 40, 0, 16], '直接铺满的内嵌页竖着看时让出上下');
    // The safe area may settle after the screen is up.
    await page.evaluate(() => document.documentElement.style.setProperty('--native-safe-top', '50px'));
    await page.waitForTimeout(150);
    assert.strictEqual(await page.evaluate(() => Math.round(document.querySelector('.bare').getBoundingClientRect().top)), 50);
    await page.evaluate(() => { document.documentElement.style.setProperty('--native-safe-top', '40px'); document.querySelector('.bare').remove(); });
    await page.waitForTimeout(100);
    // A small window and a veil that lets the chat through keep their place.
    for (const style of ['width:60vw;height:40vh;margin:auto', 'background:rgba(0,0,0,.5)']) {
      const before = await page.evaluate(style => { const screen = document.querySelector('.own-screen'); screen.firstChild.hidden = true; screen.firstChild.style.display = 'none'; screen.style.cssText += ';' + style; screen.showModal(); const rect = screen.getBoundingClientRect(); return [rect.x, rect.y, rect.width, rect.height]; }, style);
      await page.waitForTimeout(100);
      assert.deepStrictEqual(await page.evaluate(() => { const rect = document.querySelector('.own-screen').getBoundingClientRect(); return [rect.x, rect.y, rect.width, rect.height]; }), before, '小窗和半透明遮罩不动');
      await own('close');
    }
    assert.deepStrictEqual(errors, []);
    console.log('card scripts leave nothing on the host page when they exit');
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
