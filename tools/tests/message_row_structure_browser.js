'use strict';

// What a card script finds on the message rows, and what becomes of what it puts there. Two scripts look at the page
// the way SillyTavern cards do: a bag bar in the script library dresses every row, a weather bar inside a message
// finds its own row from its frame. Checked over a long, partly loaded chat, streams, redraws, deletion and reopening.
const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');
const {waitForAppReady} = require('./helpers/app-ready');

// Both remember by a flag on the row that it has their button, as such scripts commonly do.
const bagScript = `
const doc = window.parent.document;
window.dress = () => $('#chat > .mes', doc).each((_, row) => {
  if (row.dataset.bag) return;
  row.dataset.bag = '1';
  $(row).addClass('bag-row');
  const id = Number(row.getAttribute('mesid')), mark = String(row.getAttribute('data-msg-seq'));
  $(row).find('.mes_buttons').first().append('<div class="mes_button bag-button fa-solid fa-bag-shopping" data-mark="' + mark + '"></div>');
  row.querySelector('.mes_text').insertAdjacentHTML('afterend', '<div class="bag-panel" data-mark="' + mark + '">背包 ' + id + '</div>');
  const badge = doc.createElement('span');
  badge.className = 'bag-badge';
  badge.dataset.mark = mark;
  row.append(badge);
  $(row).find('.mes_text').append('<i class="bag-inside"></i>');
});
const style = doc.createElement('style');
style.textContent = '#chat .mes_text { letter-spacing: 3px; }';
doc.head.append(style);
window.parent.__more = 0;
eventOn(tavern_events.MORE_MESSAGES_LOADED, () => { window.parent.__more++; dress(); });
[tavern_events.CHAT_CHANGED, tavern_events.STREAM_TOKEN_RECEIVED, tavern_events.CHARACTER_MESSAGE_RENDERED, tavern_events.USER_MESSAGE_RENDERED].forEach(name => eventOn(name, dress));
dress();
window.parent.__bagRuns = (window.parent.__bagRuns || 0) + 1;
`;
const weatherPage = `<html><body><p>天气栏</p><script>
const row = window.frameElement.closest('.mes'), $chat = $(window.parent.document).find('#chat');
if (!row.dataset.weather) {
  row.dataset.weather = '1';
  $(row).find('.extraMesButtons').append('<div class="mes_button weather-button">天气</div>');
}
window.seen = {
  direct: row.parentElement === $chat[0], mesid: Number(row.getAttribute('mesid')), current: getCurrentMessageId(),
  message: getChatMessages(getCurrentMessageId())[0].message, chat: SillyTavern.chat[Number(row.getAttribute('mesid'))].mes, name: row.getAttribute('ch_name'),
  text: retrieveDisplayedMessage(getCurrentMessageId()).text(), tag: retrieveDisplayedMessage(getCurrentMessageId())[0].className,
};
</script></body></html>`;
const weather = '```html\n' + weatherPage + '\n```';

(async () => {
  const {page, scenario, close} = await openStreamPage();
  // One consistent look at the page from the scripts' side; throws on the first row that is off.
  const audit = label => page.evaluate(label => {
    const session = getActiveSession('c1'), chat = document.querySelector('#chat'), rows = Array.from(chat.querySelectorAll('.mes'));
    const tavern = _cardScriptLibraryLive.frame.contentWindow.SillyTavern.chat;
    const say = (ok, what, row) => assert.ok(ok, label + '：' + what + (row ? ' @' + row.getAttribute('mesid') + ' ' + row.outerHTML.slice(0, 1500) : ''));
    say(rows.length > 0 && rows.every(row => row.parentElement === chat), '消息行都是 #chat 的直接子元素');
    say(rows.filter(row => row.classList.contains('last_mes')).length === 1 && rows.at(-1).classList.contains('last_mes'), '最后一条唯一');
    rows.forEach((row, at) => {
      const id = Number(row.getAttribute('mesid')), message = session.msgs[id], live = row.id === 'stream-msg';
      say(id === session.msgs.length + (live ? 0 : -1) - (rows.length - 1 - at) + (live || !rows.at(-1).id ? 0 : 1), '序号连续并对到末尾', row);
      if (!live) say(Number(row.getAttribute('data-msg-seq')) === message.seq, '序号就是整段会话里的位置', row);
      {
        const view = tavern[id];
        if (live) {
          const script = _cardScriptLibraryLive.frame.contentWindow, read = script.getChatMessages(id)[0];
          say(tavern.length === id + 1 && script.getLastMessageId() === id && read.message_id === id, '正在写的回复是脚本眼里的最后一条', row);
          say(read.role === 'assistant' && read.message === view.mes && view.mes !== '' && !session.msgs.some(item => item.content === view.mes), '按序号读到的是它自己到目前为止的原文', row);
        }
        for (const [name, value] of [['is_user', view.is_user], ['is_system', view.is_system], ['ch_name', view.name], ['swipeid', view.swipe_id]])
          say(row.getAttribute(name) === String(value), name + ' 与 SillyTavern.chat 一致', row);
      }
      say(row.querySelectorAll('.mes_text').length === 1 && row.querySelectorAll('.mes_buttons').length === 1, '正文容器与按钮位置各一个', row);
      const names = row.querySelectorAll('.ch_name .name_text');
      say(names.length === 1 && names[0].textContent === row.getAttribute('ch_name'), '.ch_name .name_text 就是说话人的名字', row);
      for (const name of ['bag-button', 'bag-panel', 'bag-badge']) {
        const found = row.querySelectorAll('.' + name);
        say(found.length === 1, name + ' 只有一个，实际 ' + found.length, row);
        say(found[0].dataset.mark === row.getAttribute('data-msg-seq'), name + ' 还在原来那条消息上', row);
      }
      const frame = row.querySelector('iframe.yeyu-card-frontend-frame'), weather = row.querySelectorAll('.weather-button').length;
      say(frame && frame.contentWindow && frame.contentWindow.seen ? weather === 1 && !!row.dataset.weather : weather === 0, '运行中的界面在自己那一行有一个按钮，实际 ' + weather, row);
      say(row.classList.contains('bag-row'), '脚本加的类名留着', row);
      say(!Array.from(row.querySelectorAll('button')).some(node => node.hasAttribute('data-yeyu-frontend-owner')), '应用自己的按钮不会算到脚本头上', row);
      say(new Set(Array.from(row.querySelectorAll('.mes_buttons > button'), node => node.textContent)).size === row.querySelectorAll('.mes_buttons > button').length, '操作栏按钮不重复', row);
    });
    return rows.length;
  }, label);
  const settle = () => page.waitForFunction(() => {
    const live = _cardScriptLibraryLive;
    return live && live.state === 'ready' && _generationState === 'idle' && window.__bagRuns &&
      Array.from(document.querySelectorAll('#chat > .mes')).every(row => row.querySelector('.bag-button'));
  });
  const weatherSeen = seq => page.waitForFunction(seq => {
    const frame = document.querySelector('#chat [data-msg-seq="' + seq + '"] iframe.yeyu-card-frontend-frame');
    return frame && frame.contentWindow && frame.contentWindow.seen || null;
  }, seq).then(handle => handle.jsonValue());

  try {
    await page.evaluate(value => { window.__case = value; }, {bagScript, weather});
    await scenario('准备', `
      const {char, session} = await reset({visible: false});
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false, showThinking: true});
      char.scriptsEnabled = true;
      char.regexScripts = [{id: 'w', scriptName: '天气', findRegex: '\\\\[天气\\\\]', replaceString: __case.weather, placement: [2], markdownOnly: true, disabled: false}];
      char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [{id: 'bag', name: '背包栏', type: 'script', enabled: true, content: __case.bagScript}]}};
      session.greetingChosen = true;
      session.msgs = Array.from({length: 120}, (_, i) => ({
        role: i % 2 ? 'assistant' : 'user', seq: i + 1, content: '第' + i + '条', time: 1700000000000 + i * 60000,
        ...(i % 2 ? {swipes: ['第' + i + '条'], swipeId: 0} : {}),
      }));
      Object.assign(session.msgs[101], {role: 'system', kind: 'stscript-system', content: '旁白', swipes: undefined});
      Object.assign(session.msgs[117], {content: '早上[天气]好', swipes: ['早上[天气]好', '另一句'], reasoning: '想了想'});
      Object.assign(session.msgs[94], {extra: {media: [{type: 'image', url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}]}});
      Object.assign(session.msgs[97], {role: 'system', kind: 'branch-return', bridgeVersion: 3, branchReturnSummary: '支线摘要', swipes: undefined});
      Object.assign(session.msgs[99], {role: 'system', kind: 'branch-return-revert', content: '撤销说明', swipes: undefined});
      Object.assign(session.msgs[103], {role: 'system', kind: GENERATED_IMAGE_MESSAGE_KIND, content: '图片说明', swipes: undefined});
      session.nextMessageSeq = 121;
      const other = createBlankSession('另一段', 's2');
      other.greetingChosen = true;
      other.msgs = [{role: 'user', seq: 1, content: '别处', time: 1}, {role: 'assistant', seq: 2, content: '别处的回复', time: 2, swipes: ['别处的回复'], swipeId: 0}];
      other.nextMessageSeq = 3;
      D.chats.c1.sessions.push(other);
      D.currentCharId = 'c1';
      setGenerationState('idle');
      renderChat();
      await saveData(['meta', 'characters', 'sessions'], {urgent: true});
      window.stream = steps => { window.fetch = async () => body(steps); };
      Object.assign(window, {streamChunk: chunk, streamDone: done});
    `);
    await settle();
    assert.strictEqual(await audit('只加载末尾 30 条'), 30);

    // The message's own frontend: it finds its row, and the text it reads is the message without Yeyu's own words.
    const seen = await weatherSeen(118);
    assert.deepStrictEqual({...seen, tag: undefined}, {
      direct: true, mesid: 117, current: 117, message: '早上[天气]好', chat: '早上[天气]好', name: '草稿角色', text: '早上好', tag: undefined,
    }, '消息里的前端认得出自己的消息、读得到正文');
    assert.ok(seen.tag.split(' ').includes('mes_text'));
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('#chat .mes_text')).letterSpacing), '3px', '脚本加到宿主页的样式生效');

    // Redraws keep what stands around .mes_text and replace what stands in it.
    await page.evaluate(() => {
      window.__frame = document.querySelector('#chat [data-msg-seq="118"] iframe');
      window.__panel = document.querySelector('#chat [data-msg-seq="120"] .bag-panel');
      getActiveSession('c1').msgs[119].content = '改过的最后一条';
      getActiveSession('c1').msgs[119].swipes = ['改过的最后一条'];
      renderChat();
      renderChat();
    });
    // The display regexes of the changed text run in a worker.
    await page.waitForFunction(() => document.querySelector('#chat [data-msg-seq="120"] .mes_text').textContent === '改过的最后一条', null, {timeout: 5000});
    await audit('整页重绘');
    assert.deepStrictEqual(await page.evaluate(() => [
      window.__panel.isConnected, document.querySelector('#chat [data-msg-seq="118"] iframe') === window.__frame,
      document.querySelectorAll('#chat [data-msg-seq="120"] .bag-inside').length,
      document.querySelector('#chat [data-msg-seq="120"] .mes_text').textContent,
    ]), [true, true, 0, '改过的最后一条'], '节点原样留下，运行中的界面不重建，正文里的随正文换掉');

    // A message a script changes is announced once it is redrawn, so the script can put back what stood in its text;
    // the frontend in it starts once.
    assert.deepStrictEqual(await page.evaluate(async () => {
      const script = _cardScriptLibraryLive.frame.contentWindow, heard = [], mounted = new Set();
      const standing = new Set(document.querySelectorAll('#chat [data-msg-seq="118"] iframe'));
      const names = [script.tavern_events.USER_MESSAGE_RENDERED, script.tavern_events.CHARACTER_MESSAGE_RENDERED];
      const listeners = names.map(name => script.eventOn(name, id => {
        heard.push([name, id, document.querySelector('#chat > .mes[mesid="' + id + '"] .mes_text').textContent]);
      }));
      const note = () => document.querySelectorAll('#chat [data-msg-seq="118"] iframe').forEach(frame => { if (!standing.has(frame)) mounted.add(frame); });
      const watch = new MutationObserver(note);
      watch.observe(document.querySelector('#chat'), {childList: true, subtree: true});
      await script.setChatMessages([{message_id: 117, message: '晚上[天气]好'}, {message_id: 118, message: '用户改过'}]);
      await script.setChatMessage('用户又改过', 118);
      await script.setChatMessages([{message_id: 118, message: '全部重绘'}], {refresh: 'all'});
      await script.setChatMessages([{message_id: 118, message: '安静地改'}], {refresh: 'none'});
      await script.setChatMessages([{message_id: 117, message: '早上[天气]好'}], {refresh: 'none'});
      listeners.forEach(item => item.stop());
      await new Promise(resolve => setTimeout(resolve, 600));
      watch.disconnect();
      renderChat();
      return [heard.map(row => row.slice(0, 2)), heard[2][2], mounted.size];
    }), [[['character_message_rendered', 117], ['user_message_rendered', 118], ['user_message_rendered', 118], ['user_message_rendered', 118]], '用户又改过', 2], '刷新后逐条通知，每次刷新界面只重建一次');
    await settle();
    await weatherSeen(118);

    // Earlier messages: one event, after which the script dresses the rows that appeared.
    await page.evaluate(() => loadOlderHistory());
    await page.waitForFunction(() => window.__more === 1);
    await settle();
    assert.strictEqual(await audit('加载更早消息'), 80);

    // A new reply has its place from its first paint on, through a redraw and a message inserted before it, to the save.
    await page.evaluate(() => {
      window.__first = null;
      const chat = document.querySelector('#chat');
      new MutationObserver(() => {
        const row = document.getElementById('stream-msg');
        if (row && !window.__first) window.__first = {mesid: row.getAttribute('mesid'), at: String(getActiveSession('c1').msgs.length), user: row.getAttribute('is_user'), last: row.classList.contains('last_mes')};
      }).observe(chat, {childList: true});
      let go;
      window.__go = () => go();
      const gate = new Promise(resolve => { go = resolve; });
      const enc = window.streamChunk;
      window.fetch = async () => new Response(new ReadableStream({async start(controller) {
        controller.enqueue(enc('新回复第一句。[天气]'));
        await gate;
        controller.enqueue(enc('第二句。'));
        controller.enqueue(window.streamDone);
        controller.close();
      }}), {headers: {'content-type': 'text/event-stream'}});
      document.getElementById('send_textarea').value = '你好';
      window.__sending = sendMessage();
    });
    await page.waitForFunction(() => document.querySelector('#stream-msg .bag-button') && document.querySelector('#stream-msg .mes_text').textContent.includes('第一句'));
    const first = await page.evaluate(() => window.__first);
    assert.deepStrictEqual(first, {mesid: first.at, at: first.at, user: 'false', last: true}, '流式新回复从第一次显示起就有序号');
    await audit('流式中');
    await page.evaluate(() => { window.__row = document.getElementById('stream-msg'); renderChat(); });
    assert.ok(await page.evaluate(() => document.getElementById('stream-msg') === window.__row), '流式中整页重绘不换掉正在写的那一行');
    await audit('流式中整页重绘');
    const streamFrame = () => page.waitForFunction(() => {
      const frame = window.__row.querySelector('iframe.yeyu-card-frontend-frame'), script = frame && frame.contentWindow;
      return script && script.seen && {same: (window.__streamFrame = window.__streamFrame || frame) === frame, seen: script.seen.mesid === script.seen.current,
        now: script.getCurrentMessageId(), last: script.getLastMessageId(), text: script.getChatMessages(script.getCurrentMessageId())[0].message};
    }).then(handle => handle.jsonValue());
    const place = Number(first.mesid);
    assert.deepStrictEqual(await streamFrame(), {same: true, seen: true, now: place, last: place, text: '新回复第一句。[天气]'}, '正在写的回复里的界面认得出自己');
    await page.evaluate(async () => {
      await saveMsg('system', '插播', {kind: 'stscript-system'});
      _cardScriptLibraryLive.frame.contentWindow.dress();
      const tavern = _cardScriptLibraryLive.frame.contentWindow.SillyTavern;
      if (tavern.chat.length !== getActiveSession('c1').msgs.length + 1) throw new Error('正在写的回复不在 chat 里');
      await tavern.saveChat();
    });
    await audit('流式中追加一条');
    assert.deepStrictEqual(await streamFrame(), {same: true, seen: true, now: place + 1, last: place + 1, text: '新回复第一句。[天气]'}, '追加后界面不重建，序号跟着变');
    assert.ok(await page.evaluate(() => document.getElementById('stream-msg') === window.__row && window.__row.previousElementSibling.textContent.includes('插播')), '追加的消息排在正在写的回复前面');
    await page.evaluate(() => { window.__go(); return window.__sending; });
    await settle();
    await audit('回复提交');
    assert.deepStrictEqual(await page.evaluate(() => [
      window.__row.isConnected, window.__row.id, getActiveSession('c1').msgs.at(-1).content,
      window.__row.querySelector('.bag-button').parentElement.contains(window.__row.querySelector('[data-speech-index]')),
    ]), [true, '', '新回复第一句。[天气]第二句。', true], '提交后还是同一行，脚本按钮与操作按钮在一起');

    // A stopped reply is saved with what arrived, in the row it was written in.
    await page.evaluate(() => {
      window.fetch = async (url, options) => new Response(new ReadableStream({start(controller) {
        controller.enqueue(window.streamChunk('说到一半。'));
        options.signal.addEventListener('abort', () => controller.error(options.signal.reason));
      }}), {headers: {'content-type': 'text/event-stream'}});
      document.getElementById('send_textarea').value = '再说说';
      window.__sending = sendMessage();
    });
    await page.waitForFunction(() => document.querySelector('#stream-msg .bag-button') && document.querySelector('#stream-msg .mes_text').textContent.includes('一半'));
    await page.evaluate(() => { window.__row = document.getElementById('stream-msg'); stopGeneration(); return window.__sending; });
    await page.waitForFunction(() => _generationState === 'idle');
    assert.deepStrictEqual(await page.evaluate(() => [window.__row.isConnected, window.__row.id, getActiveSession('c1').msgs.at(-1).content, document.querySelectorAll('#stream-msg').length]),
      [true, '', '说到一半。', 0], '停止后保存在原来那一行');
    await audit('停止生成');

    // The entries that write onto the same message.
    for (const [name, entry, swipe] of [['重新生成', 'regenerateLast', '1'], ['续写', 'continueGeneration', '1']]) {
      await page.evaluate(async ({name, entry}) => {
        window.stream([window.streamChunk(name + '的一句。'), {delay: 300}, () => { window.__mid = document.querySelector('#chat .last_mes .bag-panel') !== null; }, window.streamChunk('完。'), window.streamDone]);
        if (await window[entry]() !== true) throw new Error(name + '没有完成');
      }, {name, entry});
      await settle();
      await audit(name);
      assert.deepStrictEqual(await page.evaluate(() => [window.__mid, document.querySelector('#chat .last_mes').getAttribute('swipeid')]), [true, swipe], name + '：流式期间也在，候选号随消息更新');
    }
    await page.evaluate(() => switchMessageSwipe(getActiveSession('c1').msgs.length - 1, -1));
    await settle();
    await audit('切换候选');
    assert.strictEqual(await page.evaluate(() => document.querySelector('#chat .last_mes').getAttribute('swipeid')), '0');

    // Deleting a message in the middle and inserting one move the numbers, not what stands on the rows.
    await page.evaluate(() => { window.__delete = deleteMessage(100); });
    await page.waitForFunction(() => $('app-prompt-modal').classList.contains('open'));
    await page.evaluate(() => { resolveAppPrompt(true); return window.__delete; });
    await settle();
    await audit('删除中间一条');
    await page.waitForFunction(() => document.querySelector('#chat [data-msg-seq="118"]').getAttribute('mesid') === '116');
    assert.strictEqual((await page.evaluate(() => document.querySelector('#chat [data-msg-seq="118"] iframe').contentWindow.getCurrentMessageId())), 116, '界面自己的序号跟着变');
    await page.evaluate(async () => {
      const script = _cardScriptLibraryLive.frame.contentWindow;
      await script.createChatMessages([{role: 'user', message: '插进来的一条'}], {insert_before: 110});
      script.dress();
    });
    await settle();
    await audit('插入一条');

    // A stopped frontend takes its button with it; started again it puts one back.
    const weatherButtons = () => page.evaluate(() => document.querySelectorAll('#chat [data-msg-seq="118"] .weather-button').length);
    await page.evaluate(() => jumpToMessage(getActiveSession('c1').msgs.findIndex(row => row.seq === 118)));
    await weatherSeen(118);
    assert.strictEqual(await weatherButtons(), 1);
    await page.evaluate(() => stopCardFrontend(document.querySelector('#chat [data-msg-seq="118"] .yeyu-card-frontend').dataset.frontendKey));
    assert.strictEqual(await weatherButtons(), 0, '界面停止后它加的按钮清掉');
    await audit('停止界面不影响常驻脚本');
    await page.evaluate(() => resumeCardFrontend(document.querySelector('#chat [data-msg-seq="118"] .yeyu-card-frontend').dataset.frontendKey));
    await weatherSeen(118);
    await page.evaluate(() => cardFrontendRebuildMessage(getActiveSession('c1').msgs.findIndex(row => row.seq === 118), true));
    await page.waitForFunction(() => document.querySelectorAll('#chat [data-msg-seq="118"] iframe').length === 1);
    assert.strictEqual(await weatherButtons(), 1, '界面原地重建后仍只有一个按钮');

    // A node belongs to the script that ran when it appeared, not to whichever looked at the page last.
    await page.evaluate(async () => {
      const library = _cardScriptLibraryLive.frame.contentWindow, frame = document.querySelector('#chat [data-msg-seq="118"] iframe').contentWindow;
      const row = document.querySelector('#chat [data-msg-seq="118"]');
      await new Promise(resolve => library.setTimeout(() => {
        frame.eval('window.frameElement');
        library.setTimeout(() => { row.insertAdjacentHTML('beforeend', '<i class="bag-late"></i>'); resolve(); }, 0);
      }, 0));
      frame.setTimeout(() => row.insertAdjacentHTML('beforeend', '<i class="weather-late"></i>'), 0);
      // The weather bar's clock ticks between the change the bag bar watches for and what it adds then.
      const watched = document.createElement('p');
      new library.MutationObserver(() => row.insertAdjacentHTML('beforeend', '<i class="bag-late"></i>')).observe(watched, {attributes: true});
      await new Promise(resolve => frame.setTimeout(() => { frame.eval('window.frameElement'); watched.title = '变了'; resolve(); }, 0));
      await new Promise(resolve => setTimeout(resolve, 20));
    });
    await page.waitForFunction(() => document.querySelector('#chat .weather-late'));
    await page.evaluate(() => stopCardFrontend(document.querySelector('#chat [data-msg-seq="118"] .yeyu-card-frontend').dataset.frontendKey));
    assert.deepStrictEqual(await page.evaluate(() => [document.querySelectorAll('#chat .bag-late').length, document.querySelectorAll('#chat .weather-late').length]), [2, 0], '一个脚本退出只带走自己的节点');
    await page.evaluate(() => resumeCardFrontend(document.querySelector('#chat [data-msg-seq="118"] .yeyu-card-frontend').dataset.frontendKey));
    await weatherSeen(118);

    // What a script wrapped stays the row's one such part, and stays when the wrapper goes with its script. Bare text
    // it put on a row is kept and taken back like any other node.
    await page.evaluate(() => {
      const script = _cardScriptLibraryLive.frame.contentWindow, doc = script.parent.document;
      for (const part of ['.mes_text', '.msg-bubble', '.mes_buttons', '.mes_block']) script.$('#chat .last_mes ' + part, doc).wrap('<div class="bag-wrap"></div>');
      script.$('#chat .last_mes .mes_block', doc).append('天气晴');
      renderChat();
      const row = document.querySelector('#chat .last_mes');
      for (const swipe of [1, 0]) { row.setAttribute('swipeid', swipe); renderChat(); }
    });
    await audit('包住正文、气泡、操作栏和整块');
    assert.deepStrictEqual(await page.evaluate(() => {
      const row = document.querySelector('#chat .last_mes'), open = () => row.classList.contains('actions-open');
      row.querySelector('.bag-panel').click();
      const button = open();
      row.querySelector('.mes_text').click();
      return [button, open()];
    }), [false, true], '点脚本加的栏不动操作栏，点它包住的正文照常打开');
    assert.deepStrictEqual(await page.evaluate(() => {
      const row = document.querySelector('#chat .last_mes');
      return ['.mes_block', '.msg-bubble', '.mes_media_wrapper', '.bag-wrap'].map(name => row.querySelectorAll(name).length).concat(row.textContent.split('天气晴').length - 1);
    }), [1, 1, 1, 4, 1], '重绘后每个部件仍只有一份，脚本写的文字也在');
    assert.deepStrictEqual(await page.evaluate(() => {
      const row = document.querySelector('#chat .last_mes'), text = row.querySelector('.bag-wrap .mes_text').textContent;
      stopCardScriptLibrary(getChar());
      const after = row.querySelectorAll('.mes_text');
      return [text !== '', after.length, after[0].textContent === text, document.querySelectorAll('#chat .bag-wrap, #chat .bag-button, #chat [data-bag], #chat .bag-row').length, row.textContent.includes('天气晴'),
        row.querySelectorAll('.mes_block > .msg-bubble').length, row.querySelectorAll('.mes_block > .mes_buttons').length];
    }), [true, 1, true, 0, false, 1, 1], '脚本停止后正文还在，按钮和标记都清掉');
    await page.evaluate(() => resumeCardScriptLibrary(getChar()));
    await settle();
    await audit('脚本停止后重新开启');

    // Another conversation and back: nothing carries over, and the restarted script dresses the page again.
    await page.evaluate(() => switchSession('s2'));
    await settle();
    assert.strictEqual(await audit('另一段对话'), 2);
    await page.evaluate(() => switchSession('s1'));
    await settle();
    await audit('切回来');

    // The first reply of a conversation without any message is a row like the others.
    await page.evaluate(async () => {
      const session = createBlankSession('空的', 's3');
      session.greetingChosen = true;
      D.chats.c1.sessions.push(session);
      await switchSession('s3');
      const run = {char: getChar(), session: getActiveSession('c1')};
      setGenerationState('streaming');
      openStreamReply(run.session);
      const row = document.createElement('div');
      row.id = 'stream-msg';
      row.className = 'mes msg char';
      document.getElementById('chat-end-sentinel').before(row);
      window.__emptyRow = row;
      renderChat();
    });
    assert.deepStrictEqual(await page.evaluate(() => {
      const kept = document.getElementById('stream-msg') === window.__emptyRow, row = window.__emptyRow;
      const seen = [kept, row.getAttribute('mesid'), row.classList.contains('last_mes')];
      removeStreamRow();
      closeStreamReply();
      setGenerationState('idle');
      return seen;
    }), [true, '0', true], '空对话整页重绘不换掉正在写的第一条回复');
    await page.evaluate(() => switchSession('s1'));
    await settle();

    // A message is in the conversation before it is saved, so a redraw can come first; it still gets one row.
    await page.evaluate(async () => {
      const own = saveData;
      saveData = async (...args) => { renderChat(); return own(...args); };
      try { await saveMsg('user', '保存时重绘'); } finally { saveData = own; }
      _cardScriptLibraryLive.frame.contentWindow.dress();
    });
    await settle();
    await audit('保存期间重绘');

    await page.evaluate(() => saveData(['meta', 'characters', 'sessions'], {urgent: true}));
    await page.reload({waitUntil: 'load'});
    await waitForAppReady(page);
    await settle();
    await audit('重新打开应用');

    // The script's exit takes back all it put on the page.
    await page.evaluate(() => { releaseCardFrontends(''); });
    assert.deepStrictEqual(await page.evaluate(() => [
      document.querySelectorAll('[data-yeyu-frontend-owner], .bag-button, .bag-panel, .bag-badge, .weather-button').length,
      getComputedStyle(document.querySelector('#chat .mes_text')).letterSpacing,
    ]), [0, 'normal'], '脚本退出后节点与样式都清掉');
    console.log('message rows carry SillyTavern structure and keep script nodes through every redraw');
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
