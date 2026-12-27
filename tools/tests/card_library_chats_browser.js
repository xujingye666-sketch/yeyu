'use strict';

// A card's scripts keep running while the reader moves between its chats, and nothing they began in one chat reaches
// another: not the writes, events, generations, prompts or notices that a script gets to only after the chat was left.
const assert = require('node:assert/strict');
const {openStreamPage} = require('./helpers/stream-page');

const origin = 'https://scripts.example.test';
// What a script does some time after an event, by what it waited for. None of the promises is awaited by the listener,
// so nothing but the wait itself connects the end with its beginning.
const worker = `
  parent.probe.runs++;
  const log = parent.probe.log, own = 'S' + parent.probe.runs;
  const leave = () => {
    const note = SillyTavern.getCurrentChatId();
    replaceVariables({left: own}, {type: 'chat'});
    replaceVariables({stat_data: {left: own}}, {type: 'message', message_id: 0});
    setChatMessages([{message_id: 0, message: '值守痕迹 ' + own}]);
    injectPrompts([{id: 'left', position: 'in_chat', depth: 0, role: 'system', content: '值守痕迹 ' + own}]);
    toastr.info('值守痕迹 ' + own);
    eventEmit('left_behind', own);
    generateRaw({user_input: '值守痕迹 ' + own, should_silence: true}).catch(() => {});
    log.push('留下了 ' + note);
  };
  const waits = {
    定时器: () => new Promise(resolve => setTimeout(resolve, 150)),
    联网: () => fetch('${origin}/slow').then(response => response.json()),
    等放行: () => fetch('${origin}/held'),
    请求: () => new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.onload = resolve;
      request.open('GET', '${origin}/slow');
      request.send();
    }),
    应用接口: async () => { for (let count = 0; count < 12; count++) await updateWorldbookWith('值守手册', entries => entries.concat({name: '第' + count + '条', content: ''})); },
    画面: async () => { for (let count = 0; count < 3; count++) await new Promise(resolve => requestAnimationFrame(resolve)); await fetch('${origin}/slow'); },
    数据库: () => new Promise((resolve, reject) => {
      const open = indexedDB.open('值守日志', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('rows', {autoIncrement: true});
      open.onsuccess = () => {
        const work = open.result.transaction('rows', 'readwrite'), rows = work.objectStore('rows');
        for (let count = 0; count < 60; count++) rows.add({count});
        let seen = 0;
        rows.openCursor().onsuccess = event => event.target.result && ++seen < 40 && event.target.result.continue();
        work.oncomplete = () => { open.result.close(); resolve(); };
      };
    }),
    宿主定时器: () => new Promise(resolve => parent.setTimeout(resolve, 150)),
    连等几次: async () => { for (let count = 0; count < 7; count++) await new Promise(resolve => setTimeout(resolve, 50)); },
    轮询: () => new Promise(resolve => {
      let count = 0;
      const timer = setInterval(() => { if (++count === 7) { clearInterval(timer); resolve(); } }, 50);
    }),
    等全局对象: () => {
      parent.probe.signal = () => { parent.Signal = {}; };
      delete parent.Signal;
      return waitGlobalInitialized('Signal');
    },
    很久: () => new Promise(resolve => setTimeout(resolve, 2500)),
  };
  eventOn('begin', kind => { waits[kind]().then(leave); });
  for (const name of ['CHAT_CHANGED', 'CHAT_CREATED', 'MESSAGE_RECEIVED', 'MESSAGE_SENT', 'CHARACTER_MESSAGE_RENDERED', 'STREAM_TOKEN_RECEIVED',
    'GENERATION_STARTED', 'GENERATION_AFTER_COMMANDS', 'GENERATION_ENDED', 'CHAT_COMPLETION_PROMPT_READY', 'CHAT_COMPLETION_SETTINGS_READY'])
    eventOn(tavern_events[name], first => { parent.probe.events.push([name, typeof first === 'string' && name === 'CHAT_CHANGED' ? first : SillyTavern.getCurrentChatId()]); });
`;
const pulses = `
  // A script's own pulse, once as an interval and once as a timer that sets itself again; each beat reads the chat.
  setInterval(() => { getChatMessages(0); parent.probe.beats.interval++; }, 30);
  (function beat() { getChatMessages(0); parent.probe.beats.timer++; setTimeout(beat, 30); })();
`;

(async () => {
  const {page: app, scenario, close} = await openStreamPage({viewport: {width: 412, height: 900}});
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await app.route(origin + '/**', async route => {
    if (route.request().url().endsWith('/held')) await held;
    else await new Promise(resolve => setTimeout(resolve, 200));
    return route.fulfill({contentType: 'application/json', headers: {'access-control-allow-origin': '*'}, body: '{}'}).catch(() => {});
  });
  const install = (script, second, pulseMs = 10000) => scenario('灯塔卡', `
    window.CARD_SCRIPT_PULSE_MS = ${pulseMs};
    delete window.Signal;
    const {char, session} = await reset();
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
    D.worldBook.categories = [{id: 'w1', name: '值守手册', enabled: true, entries: []}];
    char.scriptsEnabled = true;
    char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [
      {id: 'one', name: '值守', type: 'script', enabled: true, content: ${JSON.stringify(script)}}]}};
    char.first_mes = '灯亮着。';
    char.alternate_greetings = ${JSON.stringify(second ? [second] : [])};
    const chat = (id, name, index = 0) => {
      const row = createBlankSession(name, id);
      row.msgs = [];
      appendOpeningGreeting(char, row, index ? char.alternate_greetings[0] : char.first_mes, index);
      row.greetingChosen = row.creatorNotesSeen = true;
      return row;
    };
    D.chats = {c1: {activeSid: 'a', sessions: [chat('a', '甲'), chat('b', '乙', ${second ? 1 : 0}), chat('c', '丙')]}};
    window.fetch = async (url, options) => {
      if (String(url).includes('api.example.test')) window.probe.requests.push(String(options.body));
      return body([chunk('雾散了。'), {delay: window.replyDelay || 0}, done]);
    };
    await saveData(['meta', 'characters', 'sessions'], {urgent: true});
    setGenerationState('idle');
    // Only now, for the scenario before may have been drawn once more until here.
    cardScriptLibraryDispose();
    window.probe = {runs: 0, log: [], events: [], beats: {interval: 0, timer: 0}, requests: [], notices: []};
    if (!window.watching) {
      window.watching = new MutationObserver(changes => changes.forEach(change => change.addedNodes.forEach(node => window.probe.notices.push(node.textContent))));
      window.watching.observe(document.body, {childList: true, subtree: true});
    }
    D.currentCharId = char.id;
    renderChat();
  `);
  const until = (check, note, arg) => app.waitForFunction(check, arg, {timeout: 8000, polling: 20}).catch(() => { throw new Error('没等到：' + note); });
  const running = chat => until(chat => _cardScriptLibraryLive?.state === 'ready' && cardScriptLibraryInChat() &&
    _cardScriptLibraryLive.owner.sessionId === chat && !cardScriptLibraryBusy(_cardScriptLibraryLive), '脚本库在' + chat, chat);
  const go = chat => app.evaluate(chat => switchSession(chat), chat);
  const probe = () => app.evaluate(() => window.probe);
  // Everything a script could have left in a chat.
  const chatOf = id => app.evaluate(id => {
    const session = getSessions('c1').sessions.find(row => row.id === id);
    return JSON.stringify([session.msgs.map(row => [row.content, row.yeyuMvu || null]), session.stscriptVars || null, session.tavernHelperMetadata || null]);
  }, id);
  const opened = events => events.filter(([name]) => /^(CHAT_CHANGED|CHAT_CREATED|MESSAGE_RECEIVED)$/.test(name)).map(([name, chat]) => name + ' ' + chat);

  try {
    // One library for all chats of the card, told of each as SillyTavern would.
    await install(worker + pulses, undefined, 300);
    await app.waitForTimeout(400);
    await running('a');
    for (const chat of ['b', 'a', 'c']) {
      await go(chat);
      await running(chat);
    }
    let seen = await probe();
    assert.equal(seen.runs, 1, '换对话不重跑脚本');
    assert.deepEqual(opened(seen.events), ['a', 'b', 'a', 'c'].flatMap(chat => ['CHAT_CHANGED ' + chat, 'MESSAGE_RECEIVED ' + chat]));
    const beats = seen.beats;
    await until(beats => window.probe.beats.interval > beats.interval + 3 && window.probe.beats.timer > beats.timer + 3, '定时循环还在走', beats);

    // Work under way in one chat stays out of the next, whatever it is waiting for.
    for (const kind of ['定时器', '宿主定时器', '联网', '请求', '应用接口', '数据库', '画面', '连等几次', '轮询', '等全局对象', '很久']) {
      for (const back of [false, true]) {
        const name = kind + (back ? '，切走又切回再切走' : '');
        await install(worker);
        await running('a');
        const before = await chatOf('b');
        await app.evaluate(kind => { cardFrontendBroadcastEvent('begin', [kind]); }, kind);
        await go('b');
        if (back) {
          await go('a');
          await go('b');
        }
        await app.waitForTimeout(100);
        await app.evaluate(() => window.probe.signal?.());
        await app.waitForTimeout(kind === '很久' ? 2700 : 600);
        await running('b');
        assert.equal(await chatOf('b'), before, name + '：不改到新对话');
        seen = await probe();
        // Back in its own chat in between, it may have been finished there.
        if (!back || !seen.log.length)
          assert.deepEqual([seen.log, seen.requests, seen.notices.filter(text => text.includes('值守痕迹'))], [[], [], []], name + '：不往下做，不发请求，不弹提示');
        assert.ok(seen.log.every(text => text === '留下了 a'), name + '：' + seen.log);
        const finished = seen.log.length;
        assert.equal(await app.evaluate(() => hostPromptEntries(getChar(), getActiveSession('c1')).length), 0, name + '：不留提示词');
        // The scripts answer in the chat that is open now.
        await app.evaluate(() => cardFrontendBroadcastEvent('begin', ['定时器']));
        await until(count => window.probe.log.length === count, name + '：在新对话里照常工作', finished + 1);
        assert.equal((await probe()).log.at(-1), '留下了 b');
      }
    }

    // An event that an earlier listener holds up does not go on to the library once that is in another chat.
    await install(worker + 'eventOn("held", () => { replaceVariables({left: "held"}, {type: "chat"}); parent.probe.log.push("held"); });');
    await running('a');
    const quiet = await chatOf('b');
    await app.evaluate(() => {
      _cardFrontendEventListeners.unshift({live: {kind: 'message', token: ''}, name: 'held', handler: () => new Promise(resolve => { window.letGo = resolve; }), late: false});
      cardFrontendBroadcastEvent('held', []);
    });
    await go('b');
    await running('b');
    await app.evaluate(() => { _cardFrontendEventListeners.shift(); window.letGo(); });
    await app.waitForTimeout(200);
    assert.deepEqual([(await probe()).log, await chatOf('b')], [[], quiet], '排着队的旧事件不进新对话');

    // Neither do the later events and automatic quick replies of a message whose chat is left while it is being sent.
    await install(worker + 'eventOn(tavern_events.MESSAGE_SENT, () => new Promise(resolve => { parent.probe.resume = resolve; }));');
    await running('a');
    await app.evaluate(async () => {
      await qrUpsertSet(qrNormalizeSet({name: '记一笔', qrList: [{id: 1, label: '记', message: '/setvar key=sent yes', executeOnUser: true}]}));
      qrState().globalSetNames.push('记一笔');
      window.probe.events.length = 0;
      $('send_textarea').value = '起雾了吗';
      sendMessage();
    });
    await until(() => window.probe.resume, '消息已发出，脚本还在处理');
    const calm = await chatOf('b');
    await go('b');
    await running('b');
    await app.evaluate(() => { window.probe.events.length = 0; window.probe.resume?.(); });
    await until(() => _generationState === 'idle', '脚本退场后不再等它的答复');
    assert.equal(await app.evaluate(() => getSessions('c1').sessions[0].msgs[1].content), '起雾了吗');
    await app.waitForTimeout(200);
    assert.deepEqual([(await probe()).events.filter(([name]) => !/^CHAT_CHANGED|^MESSAGE_RECEIVED|RENDERED/.test(name)), await chatOf('b')], [[], calm], '发到一半离开的对话不惊动正在看的');
    await app.evaluate(() => { qrState().globalSetNames.length = 0; });

    // Requests that fail at once and timers cancelled as the other kind are over; a script that has just started is idle.
    await install(`parent.probe.runs++;
      try { new XMLHttpRequest().send(); } catch { parent.probe.log.push('没打开'); }
      clearInterval(setTimeout(() => {}, 5000));
      clearTimeout(setInterval(() => {}, 5000));
      clearTimeout(String(setTimeout(() => {}, 5000)));`);
    await until(() => window.probe.log.length === 1 && _cardScriptLibraryLive?.state === 'ready', '脚本库就绪');
    await app.waitForTimeout(50);
    await go('b');
    await running('b');
    assert.equal((await probe()).runs, 1, '没有事在做的脚本不重跑');

    // A chat created while the library is held up elsewhere is still announced to it as new.
    await install(worker, '天亮了。');
    await running('a');
    await app.evaluate(() => { window.probe.events.length = 0; window.opening = addSession(); });
    await app.locator('#app-prompt-ok').click();
    await app.locator('#greeting-list > *').first().click();
    await app.evaluate(() => cardFrontendBroadcastEvent('begin', ['请求']));
    await app.locator('#greeting-modal .modal-ft button.primary').click();
    await app.evaluate(() => window.opening);
    await until(() => window.probe.events.some(([name]) => name === 'MESSAGE_RECEIVED'), '新对话的开场事件');
    assert.deepEqual(opened((await probe()).events).map(text => text.split(' ')[0]), ['CHAT_CHANGED', 'CHAT_CREATED', 'MESSAGE_RECEIVED'], '新建的对话');

    // A chat still without a greeting has no library; what is sent there does not wait for one.
    await install(worker);
    await running('a');
    await app.evaluate(() => {
      const row = createBlankSession('丁', 'd');
      Object.assign(row, {msgs: [], greetingChosen: false, creatorNotesSeen: true});
      getSessions('c1').sessions.push(row);
    });
    await go('d');
    assert.equal(await app.evaluate(() => cardScriptLibrarySillyTavernEmitAsync('oai_preset_changed_before', [{}])), false);
    await app.evaluate(() => { $('send_textarea').value = '有人吗'; sendMessage(); });
    await until(() => getSessions('c1').sessions.at(-1).msgs.length === 2 && _generationState === 'idle', '没有开场白的对话也能发送');

    // Back in the chat before the library had left it: the work goes on where it belongs, and the chat is announced again.
    await install(worker);
    await running('a');
    await app.evaluate(() => { window.CARD_SCRIPT_LEAVE_MS = 20000; cardFrontendBroadcastEvent('begin', ['等放行']); });
    await go('b');
    await go('a');
    release();
    await until(() => window.probe.log.length === 1, '切走马上切回，原来的工作做完');
    seen = await probe();
    assert.deepEqual([seen.runs, seen.log, opened(seen.events)], [1, ['留下了 a'], ['a', 'a'].flatMap(chat => ['CHAT_CHANGED ' + chat, 'MESSAGE_RECEIVED ' + chat])]);
    await app.evaluate(() => { window.CARD_SCRIPT_LEAVE_MS = 1000; });

    // A frontend that turns to the library's objects while that is still held up in the chat before, waiting or not.
    for (const kind of ['定时器', '很久']) {
      await install(worker + 'parent.Beacon = {chat: () => (getChatMessages(0), SillyTavern.getCurrentChatId())};',
        '```html\n<!DOCTYPE html><html><body><p class="direct"></p><p class="waited"></p><script>' +
        'waitGlobalInitialized("Beacon").then(() => { document.querySelector(".waited").textContent = Beacon.chat(); });' +
        'document.querySelector(".direct").textContent = parent.Beacon.chat();</script></body></html>\n```');
      await running('a');
      await app.evaluate(kind => cardFrontendBroadcastEvent('begin', [kind]), kind);
      await go('b');
      await until(() => {
        const page = document.querySelector('#chat iframe')?.contentDocument;
        return ['.direct', '.waited'].every(selector => page?.querySelector(selector)?.textContent === 'b');
      }, kind + '：新对话的前端用得上脚本库');
    }

    // A reply that goes on in the background is announced to nobody in the chat that is open.
    await install(worker);
    await running('a');
    await go('b');
    await running('b');
    await go('a');
    await running('a');
    await app.evaluate(() => { window.replyDelay = 900; $('send_textarea').value = '起雾了吗'; sendMessage(); });
    await until(() => window.probe.events.some(([name]) => name === 'STREAM_TOKEN_RECEIVED'), '回复开始');
    await go('b');
    await running('b');
    await app.evaluate(() => { window.probe.events.length = 0; });
    const b = await chatOf('b');
    await until(() => getSessions('c1').sessions[0].msgs.length === 3 && _generationState === 'idle', '后台回复写完');
    await app.waitForTimeout(500);
    assert.deepEqual((await probe()).events, [], '后台回复的事件不进正在看的对话');
    assert.equal(await chatOf('b'), b);
    await go('a');
    await running('a');
    assert.equal(await app.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.SillyTavern.chat.length), 3);

    // Scripts that reload their page when the chat changes, telling the new chat apart or not.
    for (const [note, listener] of [
      ['比较对话再刷新', `let chat = SillyTavern.getCurrentChatId(); eventOn(tavern_events.CHAT_CHANGED, id => { if (id !== chat) { chat = id; location.reload(); } });`],
      ['每次都刷新', 'eventOn(tavern_events.CHAT_CHANGED, () => location.reload());'],
    ]) {
      await install(worker + listener);
      await app.waitForTimeout(500);
      await running('a');
      const first = (await probe()).runs;
      await go('b');
      await app.waitForTimeout(700);
      await running('b');
      seen = await probe();
      assert.equal(seen.runs, first + 1, note + '：换一次对话只重来一次');
      assert.ok(first <= 2, note);
      await app.evaluate(() => cardFrontendBroadcastEvent('begin', ['定时器']));
      await until(() => window.probe.log.length === 1, note + '：刷新后照常工作');
    }

    // Another set of scripts, and scripts switched off, end the library as before.
    await install(worker);
    await running('a');
    await app.evaluate(() => { getChar().extensions.tavern_helper.scripts[0].content += '\n// 改过'; syncCardScriptLibrary(getChar()); });
    await until(() => window.probe.runs === 2, '改脚本后重启');
    await app.evaluate(() => { getChar().scriptsEnabled = false; syncCardScriptLibrary(getChar()); });
    assert.equal(await app.evaluate(() => _cardScriptLibraryLive), null);
    console.log('脚本常驻：同卡换对话不重跑、未完成的工作不进新对话、后台回复不串事件、自行刷新、改脚本与关开关，均通过');
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
