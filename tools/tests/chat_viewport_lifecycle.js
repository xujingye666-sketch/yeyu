/* global __retained, __replaced, __touches, __finger:writable, __at, __reply:writable, __gap:writable, __spot:writable, __finish:writable, __read:writable, __near:writable, __half:writable, __lines:writable -- Browser fixtures assigned on window/globalThis in this file. */
'use strict';
const assert = require('assert');
const path = require('path');
const { createAssetServer, listenOnBrowserSafePort, loadPlaywright } = require('./source');
const { capturePageDiagnostics } = require('./helpers/page-diagnostics');

const {waitForAppReady} = require('./helpers/app-ready');
(async () => {
  const server = createAssetServer(path.resolve(__dirname, '../../app/src/main/assets'));
  const port = await listenOnBrowserSafePort(server);
  const browser = await loadPlaywright().chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await context.route('https://**', (r) =>
      r.fulfill({ status: 200, body: '', contentType: 'application/javascript' })
    );
    await context.route('**/chat/completions', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      await route.fulfill({
        contentType: 'text/event-stream',
        body:
          'data: ' +
          JSON.stringify({
            choices: [
              {
                delta: {
                  content:
                    '```html\n<!doctype html><html><body>生成的脚本前端<script>window.instance=Math.random();<\/script></body></html>\n```',
                },
              },
            ],
          }) +
          '\n\ndata: [DONE]\n\n',
      });
    });
    const page = await context.newPage();
    const { pageErrors, consoleErrors } = capturePageDiagnostics(page, { ignoreFavicon: true });
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await waitForAppReady(page);
    await page.evaluate((origin) => {
      const char = parseCard({ name: '视口测试', first_mes: '' });
      char.id = 'viewport-main';
      char.scriptsEnabled = true;
      char.extensions = { yeyu: { componentImportMode: 'full' } };
      const session = createBlankSession('测试', 'viewport-session');
      session.greetingChosen = true;
      const html =
        '<!doctype html><html><body style="margin:0"><p>可复用的消息前端</p><input aria-label="原控件"><div style="height:350px"></div><script>window.instance=Math.random();<\/script></body></html>';
      session.msgs = Array.from({ length: 12 }, (_, i) => ({
        role: 'assistant',
        content: i === 3 || i === 8 ? '```html\n' + html + '\n```' : ('普通消息 ' + i + '。').repeat(45),
        seq: i + 1,
        time: 1,
      }));
      session.nextMessageSeq = 13;
      session.msgs[3].content = '前面的说明甲\n' + session.msgs[3].content;
      session.msgs[3].swipes = ['另一候选', session.msgs[3].content];
      session.msgs[3].swipeId = 1;
      D.characters = [char];
      D.chats = { [char.id]: { sessions: [session], activeSid: session.id } };
      D.currentCharId = char.id;
      ensureProviderSettings(D.settings);
      const provider = activeProviderForSettings(D.settings);
      provider.apiUrl = origin;
      provider.apiKey = 'test-key';
      provider.model = 'test-model';
      D.settings.useMemory = false;
      updateChatUI();
      renderChat();
    }, `http://127.0.0.1:${port}`);
    await page.waitForFunction(
      () =>
        _cardFrontendLive.size === 2 &&
        Array.from(_cardFrontendLive.values()).every((l) => l.frame.contentWindow.instance)
    );
    // Frames no longer start in DOM order: the newest card-bearing message is pinned and starts
    // first. Read them back by message seq so the comparisons stay about content, not start order.
    const snapshot = () =>
      page.evaluate(() =>
        Array.from(_cardFrontendLive.values())
          .filter((l) => l.owner.messageSeq <= 12)
          .sort((a, b) => a.owner.messageSeq - b.owner.messageSeq)
          .map((l) => ({
            seq: l.owner.messageSeq,
            index: l.owner.messageIndex,
            instance: l.frame.contentWindow.instance,
            current: l.frame.contentWindow.getCurrentMessageId(),
            swipe: l.frame.contentWindow.getChatMessages()[0].swipe_id,
            value: l.frame.contentDocument.querySelector('input')?.value,
          }))
      );
    await page.evaluate(() => {
      for (const l of _cardFrontendLive.values())
        l.frame.contentDocument.querySelector('input').value = '保留-' + l.owner.messageSeq;
    });
    const before = await snapshot();
    await page.evaluate(() => {
      const message = getMsgs(getChar().id)[3];
      message.content = message.content.replace('前面的说明甲', '不同的说明乙');
      message.swipes[message.swipeId] = message.content;
      renderChat();
    });
    assert.deepStrictEqual(await snapshot(), before, '前端周围说明文字变化不能重建内容未变的前端');
    await page.evaluate(() => {
      getMsgs(getChar().id).forEach((m) => (m.time = Date.now() - 120000));
      renderChat();
    });
    assert.deepStrictEqual(await snapshot(), before, '时间标签改变不能让消息容器重建旧前端');
    // What a card puts in a frame of its own is kept the same way, whatever text around it changes or goes.
    assert.deepStrictEqual(
      await page.evaluate(async () => {
        const host = document.createElement('div'),
          part = (text, name) => `<p class="part">${text}${name ? `<iframe name="${name}" srcdoc="<i>${name}</i>"></iframe>` : ''}</p>`,
          fragment = (html) => document.createRange().createContextualFragment(html).childNodes,
          settle = () => new Promise((resolve) => setTimeout(resolve, 150)),
          kept = [];
        document.body.append(host);
        host.innerHTML = part('开场白说完了') + part('雨停了', 'one') + part('灯亮了', 'two');
        await settle();
        for (const frame of host.querySelectorAll('iframe')) frame.contentWindow.mark = frame.name;
        const marks = () => [...host.querySelectorAll('iframe')].map((frame) => frame.name + ':' + (frame.contentWindow.mark || '重载'));
        for (const next of [
          part('换了一句开场') + part('雨停了，风还在', 'one') + part('灯亮了', 'two'),
          part('雨停了，风还在', 'one') + part('灯亮了', 'two'),
        ]) {
          reconcileStreamChildren(host, fragment(next));
          await settle();
          kept.push([host.textContent, ...marks()]);
        }
        host.remove();
        return kept;
      }),
      [
        ['换了一句开场雨停了，风还在灯亮了', 'one:one', 'two:two'],
        ['雨停了，风还在灯亮了', 'one:one', 'two:two'],
      ],
      '卡片内嵌页面周围的文字变化或消失时，页面本身不重新加载'
    );
    await page.locator('#user-input').fill('发送入口回归');
    await page.locator('#composer-action-btn').click();
    await page.waitForFunction(() => _generationState !== 'idle');
    assert.deepStrictEqual(await snapshot(), before, '发送/生成开始不可重载旧前端');
    await page.waitForFunction(() => _generationState === 'idle' && getMsgs(D.currentCharId).length === 14);
    assert.deepStrictEqual(await snapshot(), before, '生成提交不可重载旧前端');
    await page.waitForFunction(() =>
      // Started while the reply was streaming, it starts once more on the saved message.
      [..._cardFrontendLive.values()].some((l) => l.owner.messageSeq === 14 && l.seenState && !l.receiveTimer && l.frame.contentWindow.instance)
    );
    const committed = await page.evaluate(
      () => [..._cardFrontendLive.values()].find((l) => l.owner.messageSeq === 14).frame.contentWindow.instance
    );
    await page.evaluate(() => renderChat());
    await page.waitForTimeout(100);
    assert.equal(
      await page.evaluate(
        () => [..._cardFrontendLive.values()].find((l) => l.owner.messageSeq === 14).frame.contentWindow.instance
      ),
      committed,
      '流式提交与正常重绘必须使用相同结构，不得二次初始化新前端'
    );
    await page.evaluate(() => {
      void deleteMessage(0);
    });
    await page.locator('#app-prompt-ok').click();
    await page.waitForFunction(() => getMsgs(D.currentCharId).length === 13);
    await page.waitForTimeout(150);
    const deleted = await snapshot();
    assert.deepStrictEqual(
      deleted.map(({ index, current, ...row }) => row),
      before.map(({ index, current, ...row }) => row),
      '删除前面的消息必须保留旧文档和控件值'
    );
    for (let i = 0; i < deleted.length; i++)
      assert(
        deleted[i].index === before[i].index - 1 && deleted[i].current === deleted[i].index,
        '保活实例楼层必须同步'
      );
    const variableOwner = await page.evaluate(() => {
      const live = [..._cardFrontendLive.values()]
          .filter((l) => l.owner.messageSeq <= 12)
          .sort((a, b) => a.owner.messageSeq - b.owner.messageSeq)[0],
        api = live.frame.contentWindow;
      const option = { type: 'message', message_id: api.getCurrentMessageId() };
      api.replaceVariables({ stat_data: { owned: live.owner.messageSeq } }, option);
      const current = api.getChatMessages()[0];
      return {
        index: current.message_id,
        swipe: current.swipe_id,
        writtenCandidate: getMsgs(getChar().id)[live.owner.messageIndex].yeyuMvu.candidates.findIndex(
          (c) => c.state?.owned
        ),
        variables: api.getVariables(option),
        owners: getMsgs(getChar().id)
          .filter((m) => m.yeyuMvu?.candidates?.some((c) => c.state?.owned))
          .map((m) => m.seq),
      };
    });
    assert.equal(variableOwner.index, deleted[0].index, '默认历史读取必须指向更新后的当前楼层');
    assert.equal(variableOwner.variables.stat_data.owned, deleted[0].seq);
    assert.equal(variableOwner.swipe, 1, '楼层变化后当前 swipe 保持原候选');
    assert.equal(variableOwner.writtenCandidate, 1, '变量写回当前 swipe 候选');
    assert.deepStrictEqual(variableOwner.owners, [deleted[0].seq], '保活前端变量只能写回原消息实体');
    await page.evaluate(() => {
      const ordered = Array.from(_cardFrontendLive.values()).sort(
          (a, b) => a.owner.messageSeq - b.owner.messageSeq
        ),
        l = ordered[0];
      window.__retained = ordered.at(-1).frame.contentWindow.instance;
      window.__replaced = l.frame.contentWindow.instance;
      cardFrontendRebuildWritten(l.owner.messageIndex, [l.owner.messageIndex], true);
    });
    await page.waitForTimeout(250);
    assert.deepStrictEqual(
      await page.evaluate(() => {
        const running = Array.from(_cardFrontendLive.values(), (l) => l.frame.contentWindow.instance);
        return [running.includes(__retained), running.includes(__replaced)];
      }),
      [true, false],
      '目标刷新只重建那一条，保留无关实例'
    );
    // A finger on a frontend scrolls the chat as one on plain text does: by the browser, nothing taken from it.
    await page.evaluate(() => {
      const live = [..._cardFrontendLive.values()].sort((a, b) => a.owner.messageSeq - b.owner.messageSeq)[0],
        inside = live.frame.contentWindow;
      window.__touches = [];
      inside.document.body.style.height = '900px';
      inside.addEventListener('touchmove', (event) => __touches.push(event.defaultPrevented), { passive: true });
      jumpToMessage(live.owner.messageIndex);
      window.__finger = live.frame;
    });
    await page.waitForTimeout(700);
    const cdp = await context.newCDPSession(page);
    const swipe = async (from, to) => {
      const start = await page.evaluate(() => $('chat').scrollTop);
      const send = (type, y) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y == null ? [] : [{ x: 190, y }] });
      await send('touchStart', from);
      for (let i = 1; i <= 12; i++) {
        await page.waitForTimeout(10);
        await send('touchMove', from + ((to - from) * i) / 12);
      }
      await send('touchEnd');
      await page.waitForTimeout(500);
      return page.evaluate((start) => $('chat').scrollTop - start, start);
    };
    assert(
      await page.evaluate(() => document.elementFromPoint(190, 300) === __finger && document.elementFromPoint(190, 600) === __finger),
      '手指落在前端里'
    );
    const moved = await swipe(600, 300);
    assert(moved >= 270, '前端上竖滑带动聊天，实得 ' + moved);
    const touches = await page.evaluate(() => __touches);
    assert(touches.length && !touches.includes(true), '前端上的竖滑交给浏览器，不被接管');
    // Following the end stops as soon as a finger pulls the chat back, on a frontend too.
    await page.evaluate(() => jumpChatToNewContent());
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => _chatViewportOwner.mode), 'follow');
    await page.evaluate(() => {
      __finger = [..._cardFrontendLive.values()].sort((a, b) => b.owner.messageSeq - a.owner.messageSeq)[0].frame;
      const rect = __finger.getBoundingClientRect();
      window.__at = Math.round(rect.top + Math.min(20, rect.height / 2));
    });
    const at = await page.evaluate(() => __at);
    assert(await page.evaluate(() => document.elementFromPoint(190, __at) === __finger), '最新一条的前端在屏幕上');
    await swipe(at, at + 200);
    assert.equal(await page.evaluate(() => chatBottomFollowing()), false, '在前端上往回划就停止跟随');
    // Whether the newest message is followed depends on where the list really went, whatever a finger is on. Only the
    // two newest replies carry the panel here, so each new one shortens what stands above it, as status bars do.
    await page.evaluate(() => {
      const char = getChar(), session = getActiveSession(char.id);
      const panel = '<html><body style="margin:0"><details><summary style="height:40px">状态栏</summary><div style="height:700px"></div></details><div style="height:420px"></div></body></html>';
      char.regexScripts = [normalizeRegexScriptRecord({ id: 'panel', scriptName: 'panel', findRegex: '<panel>', placement: [2],
        markdownOnly: true, maxDepth: 2, replaceString: '```html\n' + panel + '\n```' })];
      invalidateRegexScriptRuntimeCache();
      // One panel, high above the end or right above the lines the reply stops at halfway.
      window.__reply = (at, near) => {
        const lines = (count, text) => Array.from({ length: count }, (_, i) => `<p>${text}第 ${at}-${i} 句。</p>`).join('\n\n'),
          story = lines(6, '窗外的雨声慢慢小了下去，她合上书望着远处的灯。');
        return (near ? [story, '<panel>'] : ['<panel>', story]).concat(lines(12, '走廊里传来脚步声，很快又远了。')).join('\n\n');
      };
      session.msgs = Array.from({ length: 4 }, (_, at) => [{ role: 'user', content: '问' + at }, { role: 'assistant', content: __reply(at) }])
        .flat().map((row, at) => ({ ...row, seq: at + 101, time: 1 }));
      session.nextMessageSeq = 200;
      window.__gap = () => { const chat = $('chat'); return Math.round(chat.scrollHeight - chat.scrollTop - chat.clientHeight); };
      // Where a finger comes down on a running frontend or on plain text, nearest to the middle of the chat.
      window.__spot = (kind) => {
        const box = $('chat').getBoundingClientRect(), middle = box.top + box.height / 2;
        for (let off = 0; off < box.height / 2 - 40; off += 6)
          for (const y of [middle + off, middle - off]) {
            const hit = document.elementFromPoint(190, y);
            if (hit && (kind === '前端' ? hit.tagName === 'IFRAME' : hit.matches('.mes_text p, .mes_text p *'))) return Math.round(y);
          }
        return null;
      };
      callDeepSeek = async (messages, target, options) => {
        const text = __reply(getMsgs(D.currentCharId).length, window.__near), half = window.__half ? __half(text) : text.lastIndexOf('-3 句') + 9, encoder = new TextEncoder();
        const gate = new Promise((resolve) => (window.__finish = resolve));
        setGenerationState('streaming');
        return streamResponse(new Response(new ReadableStream({ async start(controller) {
          const send = (part) => controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { content: part } }] }) + '\n\n'));
          send(text.slice(0, half));
          await gate;
          for (let at = half; at < text.length; at += 60) { send(text.slice(at, at + 60)); await new Promise((r) => setTimeout(r, 20)); }
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        } }), { headers: { 'content-type': 'text/event-stream' } }), target, options);
      };
      renderChat();
      setChatScrollBoundary(true);
    });
    const settle = () => page.waitForFunction(() => {
      const now = [$('chat').scrollHeight, $('chat').scrollTop, _cardFrontendLive.size, _generationState].join();
      if (window.__seen !== now) { window.__seen = now; window.__since = Date.now(); }
      return Date.now() - window.__since > 700 && _generationState === 'idle';
    });
    const gap = () => page.evaluate(() => __gap());
    const beginReply = async () => {
      await page.evaluate(() => void doSendMessage('继续'));
      await page.waitForFunction(() => _generationState === 'streaming' && document.querySelectorAll('#stream-msg iframe').length > 0 && document.querySelector('#stream-msg').textContent.includes('远了。第') && __gap() <= 1);
      await page.waitForTimeout(200);
    };
    const finger = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y == null ? [] : [{ x: 190, y }] });
    const spot = async (kind) => {
      const y = await page.evaluate((kind) => __spot(kind), kind);
      assert(y, kind + '须在屏幕上');
      return y;
    };
    // Where the line taken note of in __read is on the screen now.
    const readAt = () => page.evaluate(() => {
      const p = [...document.querySelectorAll('#chat .mes_text p')].find((p) => p.textContent === __read.text);
      return Math.round(p.getBoundingClientRect().top);
    });
    await settle();
    for (const kind of ['普通文字', '前端']) {
      await page.evaluate((near) => { window.__near = near; }, kind === '前端');
      await beginReply();
      const y = await spot(kind);
      await finger('touchStart', y);
      await finger('touchEnd');
      await swipe(y, y - 60);
      await page.evaluate(() => __finish());
      await settle();
      assert(await gap() <= 1, `生成中点按、贴底蹭动${kind}后仍跟到最新，实得离底 ${await gap()}`);

      await beginReply();
      const from = await spot(kind);
      await finger('touchStart', from);
      // Past the browser's own slop, then slowly: a pixel or two at a time leaves the end as surely as a fling.
      await finger('touchMove', from + 16);
      for (let step = 1; step <= 24; step++) { await finger('touchMove', from + 16 + step); await page.waitForTimeout(16); }
      const held = await page.evaluate(() => {
        const line = [...document.querySelectorAll('#stream-msg p')].at(-1);
        window.__read = { text: line.textContent, top: line.getBoundingClientRect().top };
        return [chatBottomFollowing(), Math.round(__read.top)];
      });
      await page.evaluate(() => __finish());
      await page.waitForTimeout(150);
      const later = await readAt();
      assert(!held[0] && Math.abs(later - held[1]) <= 2, `手指按着往上翻时不被拽回，实得 ${held[1]} → ${later}`);
      await finger('touchEnd');
      await settle();
      assert(await gap() > 1, '只往上翻一点再松手也不被拉回最新');
      for (let turn = 0; turn < 20 && (await gap()) > 1; turn++) {
        // Whichever is on screen when the wanted one is not.
        const y = await page.evaluate((kind) => __spot(kind) || __spot('普通文字') || __spot('前端'), kind);
        await swipe(y, y - 300);
      }
      // At the end because the list became shorter: pulling further down says as much, although nothing moves.
      await page.evaluate(() => { noteChatViewportUserIntent(); $('chat').scrollTop -= 200; });
      await page.waitForTimeout(700);
      await page.evaluate(() => { const row = [...document.querySelectorAll('#chat .mes_text')].at(-1); row.style.maxHeight = row.offsetHeight - 260 + 'px'; row.style.overflow = 'hidden'; });
      await page.waitForTimeout(100);
      const low = await page.evaluate((kind) => __spot(kind) || __spot('普通文字') || __spot('前端'), kind);
      await swipe(low, low - 120);
      await page.evaluate(() => { [...document.querySelectorAll('#chat .mes_text')].at(-1).style.maxHeight = ''; });
      await page.waitForTimeout(200);
      assert(await gap() <= 1, `列表变短而到底后再往下划，恢复跟随，实得离底 ${await gap()}`);
      // Settled and idle: being back at the bottom holds it again when something still grows.
      await page.evaluate(() => { [...document.querySelectorAll('#chat .mes_text')].at(-1).append(Object.assign(document.createElement('div'), { style: 'height:500px' })); });
      await page.waitForTimeout(200);
      assert(await gap() <= 1, `自己划回底部后恢复跟随，实得离底 ${await gap()}`);
    }
    // Reading further up while the reply is finished, frontends are rebuilt and an older reply loses its panels.
    await page.evaluate(() => { renderChat(); setChatScrollBoundary(true); });
    await settle();
    await beginReply();
    for (let turn = 0; turn < 12; turn++) {
      const y = await page.evaluate(() => { const box = $('chat').getBoundingClientRect(); return Math.round(box.top + 60); });
      await finger('touchStart', y);
      for (let step = 1; step <= 10; step++) await finger('touchMove', y + step * 40);
      await finger('touchEnd');
      await page.waitForTimeout(80);
      if (await page.evaluate(() => {
        const last = [...document.querySelectorAll('#chat > .mes[mesid]')].filter((row) => row.id !== 'stream-msg').at(-2), top = $('chat').getBoundingClientRect().top;
        window.__read = [...last.querySelectorAll('.mes_text p')].find((p) => p.getBoundingClientRect().top > top + 20 && p.getBoundingClientRect().top < top + 420);
        if (__read) __read = { text: __read.textContent, top: __read.getBoundingClientRect().top };
        return !!__read;
      })) break;
    }
    await page.waitForTimeout(700);
    const before2 = await readAt();
    await page.evaluate(() => __finish());
    await settle();
    assert(Math.abs((await readAt()) - before2) <= 2, `往上翻着读的那段留在原处，实得 ${before2} → ${await readAt()}`);
    // The paragraph goes missing for a while: the message must not be pulled to its start, and the text comes back.
    const missing = await page.evaluate(() => {
      const row = [...document.querySelectorAll('#chat .mes_text p')].find((p) => p.textContent === __read.text).closest('.mes'),
        text = row.querySelector('.mes_text'), start = () => Math.round(row.getBoundingClientRect().top - $('chat').getBoundingClientRect().top);
      const was = start(), anchor = captureChatReadingAnchor(true), kept = [...text.children];
      const pending = Object.assign(document.createElement('div'), { className: 'yeyu-card-frontend' });
      pending.style.height = text.offsetHeight + 'px';
      text.replaceChildren(pending);
      applyChatReadingAnchor(anchor);
      const during = start(), again = captureChatReadingAnchor(true);
      text.replaceChildren(...kept);
      applyChatReadingAnchor(again);
      return { was, during, after: start() };
    });
    assert(missing.was < 0 && Math.abs(missing.during - missing.was) <= 2 && Math.abs(missing.after - missing.was) <= 2,
      '段落暂时找不到时消息留在原处，回来后归位，实得 ' + JSON.stringify(missing));
    // Reading in the reply being written when its text is taken over by a frontend with a head of its own, and when the
    // frontend it is in gets wrapped, which starts it anew in a WebView without moveBefore.
    await page.evaluate(() => { delete Element.prototype.moveBefore; });
    for (const kind of ['正文被换进前端', '所在前端被外层包住']) {
      await page.evaluate((wraps) => {
        const char = getChar(), page = '<html><body style="margin:0"><div style="height:360px"></div>$1</body></html>';
        const script = (id, findRegex, replaceString) => normalizeRegexScriptRecord({ id, scriptName: id, findRegex, placement: [2], markdownOnly: true, replaceString });
        char.regexScripts = [script('story', '/<story>([\\s\\S]*?)<\\/story>/g', '```html\n' + page + '\n```'),
          script('outer', '/<outer>([\\s\\S]*?)<\\/outer>/g', '<section><div>\n\n$1\n\n</div></section>')];
        invalidateRegexScriptRuntimeCache();
        window.__reply = (at) => (wraps ? '<outer>\n\n' : '') + '<story>' + Array.from({ length: 40 }, (_, i) => `<p>走廊里传来脚步声，很快又远了。第 ${at}-${i} 句。</p>`).join('') + '</story>\n\n' +
          '<p>她合上了书。</p>'.repeat(8) + (wraps ? '\n\n</outer>' : '');
        window.__half = (text) => text.indexOf(wraps ? '</outer>' : '</story>');
        // The paragraphs of the newest reply, inside its frontend once it has one.
        window.__lines = () => {
          const row = [...document.querySelectorAll('#chat .msg.char')].at(-1), frame = [...row.querySelectorAll('iframe')].at(-1);
          return [...(frame?.contentDocument || row).querySelectorAll('p')].map((p) => ({ text: p.textContent, box: p.getBoundingClientRect(), shift: frame ? frame.getBoundingClientRect().top : 0 }))
            .filter((line) => line.text.includes('脚步声')).map((line) => ({ text: line.text, top: line.box.top + line.shift, bottom: line.box.bottom + line.shift }));
        };
        renderChat();
        setChatScrollBoundary(true);
      }, kind !== '正文被换进前端');
      await settle();
      await page.evaluate(() => void doSendMessage('继续'));
      await page.waitForFunction(() => _generationState === 'streaming' && document.querySelector('#stream-msg') && __lines().some((line) => line.text.includes('-39 句')) && __gap() <= 1);
      await page.waitForTimeout(300);
      await swipe(300, 600);
      // The first line on the screen: further down the frontend's own spacing counts.
      await page.evaluate(() => { const top = $('chat').getBoundingClientRect().top; window.__read = __lines().find((line) => line.bottom > top); });
      await page.evaluate(() => __finish());
      await settle();
      const off = await page.evaluate(() => { const line = __lines().find((line) => line.text === __read.text); return line ? Math.round(line.top - __read.top) : null; });
      assert(off !== null && Math.abs(off) <= 2, `${kind}后，正在读的那行仍在原处，实得偏移 ${off}`);
    }
    // With nothing being written, what the reader unfolds at the bottom opens under the finger.
    for (const kind of ['前端', '普通文字', 'Risu 消息帧']) {
      await page.evaluate(async (kind) => {
        const char = getChar(), session = getActiveSession(char.id), fold = '<details><summary>折叠内容</summary><div style="height:900px">内容</div></details>';
        const frontend = '```html\n<html><body style="margin:0">' + fold + '</body></html>\n```';
        char.regexScripts = [];
        invalidateRegexScriptRuntimeCache();
        char.extensions = kind === 'Risu 消息帧' ? { risuai: { customScripts: [{ type: 'editdisplay', in: 'PANEL', out: fold }] } } : { yeyu: { componentImportMode: 'full' } };
        session.msgs = Array.from({ length: 6 }, (_, at) => ({ role: at % 2 ? 'assistant' : 'user', seq: 301 + at, time: 1,
          content: at === 5 ? { 前端: frontend, 普通文字: fold, 'Risu 消息帧': 'PANEL' }[kind] : '正文。'.repeat(150) }));
        session.nextMessageSeq = 400;
        renderChat();
        setChatScrollBoundary(true);
      }, kind);
      await settle();
      await page.waitForFunction(() => [...document.querySelectorAll('#chat .mes')].at(-1).querySelector('details, iframe'));
      const at = () => page.evaluate(() => {
        const row = [...document.querySelectorAll('#chat .mes')].at(-1), frame = row.querySelector('iframe.risu-display-frame, .yeyu-card-frontend iframe'),
          summary = (frame ? frame.contentDocument : row).querySelector('summary'), box = summary.getBoundingClientRect();
        const outer = frame ? frame.getBoundingClientRect() : { left: 0, top: 0 };
        return { x: Math.round(outer.left + box.left + 30), y: Math.round(outer.top + box.top + box.height / 2) };
      });
      const spot = await at(), height = await page.evaluate(() => $('chat').scrollHeight);
      assert(await page.evaluate(() => __gap() <= 1 && chatBottomFollowing()), kind + '：打开前停在底部');
      await page.mouse.click(spot.x, spot.y);
      await page.waitForFunction((height) => $('chat').scrollHeight > height + 800, height);
      await settle();
      const opened = await at();
      assert(Math.abs(opened.y - spot.y) <= 2, `${kind}：点开的位置不动，实得 ${spot.y} → ${opened.y}`);
    }
    assert.deepStrictEqual({ pageErrors, consoleErrors }, { pageErrors: [], consoleErrors: [] }, '页面与控制台不得报错');
    console.log(JSON.stringify({sendAndGeneration: 'preserved', deleteBefore: 'preserved and reindexed', explicitRefresh: 'targeted'}));
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
