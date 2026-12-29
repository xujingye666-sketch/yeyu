'use strict';

// What card scripts hear around a generation, when and in which order, is what SillyTavern tells them
// (Generate, StreamingProcessor, stopGeneration, swipe and sendMessageAsUser in its public/script.js).
const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');

// Notes every event with what a script finds in the chat at that moment.
const listener = `
  parent.heard = [];
  const watched = ['MESSAGE_SENT', 'USER_MESSAGE_RENDERED', 'MESSAGE_SWIPED', 'GENERATION_STARTED', 'STREAM_TOKEN_RECEIVED', 'GENERATION_ENDED',
    'GENERATION_STOPPED', 'MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED', 'IMPERSONATE_READY'];
  watched.forEach(name => eventOn(tavern_events[name], (...args) => {
    const chat = SillyTavern.chat, last = chat[chat.length - 1], rows = parent.document.querySelectorAll('#chat > .mes');
    parent.heard.push({name, args, last: last && last.mes, length: chat.length, swipe: last && [last.swipe_id, last.swipes.length], vars: getVariables({type: 'message', message_id: -1}),
      shown: rows.length ? rows[rows.length - 1].querySelector('.mes_text')?.textContent.trim() : ''});
  }));
`;
const frontend = name => '```html\n<html><body><p>' + name + '</p><script>window.heard = []; ["CHARACTER_MESSAGE_RENDERED", "GENERATION_ENDED"].forEach(name => eventOn(tavern_events[name], id => window.heard.push(name + " " + id)));</script></body></html>\n```';

(async () => {
  const {page, scenario, close} = await openStreamPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const start = msgs => scenario('准备', `
    const {char, session} = await reset({visible: false});
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
    char.scriptsEnabled = true;
    char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [{id: 'n', name: '记录', type: 'script', enabled: true, content: ${JSON.stringify(listener)}}]}};
    session.greetingChosen = true;
    session.msgs = ${JSON.stringify(msgs)}.map((row, index) => Object.assign({seq: index + 1, time: 1}, row, row.role === 'assistant' ? {swipes: row.swipes || [row.content], swipeId: 0} : {}));
    session.nextMessageSeq = session.msgs.length + 1;
    D.currentCharId = 'c1';
    setGenerationState('idle');
    if (typeof cardScriptLibraryDispose === 'function') cardScriptLibraryDispose();
    renderChat();
    // How the provider answers: 'stream' waits before its second half, 'json' comes whole, 'break' and 'fail' go wrong.
    window.answer = 'stream';
    window.fetch = async () => {
      if (answer === 'fail') return new Response('{"error":{"message":"坏了"}}', {status: 400, headers: {'content-type': 'application/json'}});
      if (answer === 'json') return new Response(JSON.stringify({choices: [{message: {content: '整段回复'}, finish_reason: 'stop'}]}), {headers: {'content-type': 'application/json'}});
      const how = answer, gate = new Promise(resolve => { window.finish = resolve; });
      return new Response(new ReadableStream({async start(controller) {
        controller.enqueue(chunk('前半'));
        await gate;
        if (how === 'close') return controller.close();
        if (how === 'break') return controller.error(new TypeError('network'));
        controller.enqueue(chunk('后半'));
        controller.enqueue(done);
        controller.close();
      }}), {headers: {'content-type': 'text/event-stream'}});
    };
  `).then(() => page.waitForFunction(() => _cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready' && window.heard));
  // Runs one action from the chat page; `midway` acts once the first half is on screen.
  const run = async (answer, action, midway = () => window.finish()) => {
    await page.evaluate(([answer, action]) => {
      window.answer = answer;
      window.heard.length = 0;
      window.running = (0, eval)(action)();
    }, [answer, String(action)]);
    if (['stream', 'break', 'close'].includes(answer)) {
      await page.waitForFunction(() => window.heard.some(row => row.name === 'STREAM_TOKEN_RECEIVED') && document.querySelector('#chat .stream-active-bubble'));
      await page.evaluate(midway);
    }
    return page.evaluate(async () => {
      await window.running;
      const session = getActiveSession('c1');
      for (let i = 0; i < 400 && (_generationState !== 'idle' || generationCardEventTailPending(session)); i++) await new Promise(resolve => setTimeout(resolve, 10));
      return window.heard;
    });
  };
  const names = heard => heard.map(row => row.name).filter(name => name !== 'STREAM_TOKEN_RECEIVED');
  const find = (heard, name) => heard.find(row => row.name === name);
  const send = () => { document.getElementById('send_textarea').value = '新消息'; return sendMessage(); };
  const swipe = () => generateMessageSwipe(1);
  const stored = () => page.evaluate(() => getActiveSession('c1').msgs.map(row => [row.content, row.swipes || null, row.swipeId || 0]));
  const talk = [{role: 'user', content: '你好'}, {role: 'assistant', content: '旧回复'}];
  try {
    await start(talk);
    let heard = await run('stream', send);
    assert.deepStrictEqual(names(heard), ['GENERATION_STARTED', 'MESSAGE_SENT', 'USER_MESSAGE_RENDERED', 'GENERATION_ENDED', 'MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED'], '流式：结束在收到之前');
    assert.deepStrictEqual([find(heard, 'MESSAGE_SENT'), find(heard, 'USER_MESSAGE_RENDERED')].map(row => [row.args, row.last, row.shown]), [[[2], '新消息', '旧回复'], [[2], '新消息', '新消息']], '用户消息先通知、后显示');
    assert.deepStrictEqual([find(heard, 'GENERATION_ENDED').args, find(heard, 'GENERATION_ENDED').last], [[4], '前半后半'], '结束时回复已在聊天里');

    heard = await run('json', send);
    assert.deepStrictEqual(names(heard).slice(-3), ['MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED', 'GENERATION_ENDED'], '整段返回：结束在最后');

    heard = await run('stream', send, () => stopGeneration());
    assert.deepStrictEqual(names(heard).slice(-4), ['GENERATION_ENDED', 'GENERATION_STOPPED', 'MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED'], '停止：结束、停止、收到');
    assert.deepStrictEqual([find(heard, 'GENERATION_ENDED').args, find(heard, 'GENERATION_ENDED').last], [[8], '前半'], '停止时算上正在写的回复');

    heard = await run('break', send, () => window.finish());
    assert.deepStrictEqual(names(heard).slice(-3), ['GENERATION_ENDED', 'MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED'], '断线：结束只有一次，在收到之前');

    // A script stops the reply being received like the reader does, what arrived stays.
    for (const stop of [() => { window.stopped = _cardScriptLibraryLive.frame.contentWindow.SillyTavern.stopGeneration(); }, () => { window.stopped = _cardScriptLibraryLive.frame.contentWindow.SillyTavern.getContext().stopGeneration(); }]) {
      heard = await run('stream', send, stop);
      assert.deepStrictEqual(names(heard).slice(-4), ['GENERATION_ENDED', 'GENERATION_STOPPED', 'MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED'], '脚本停止与用户停止同序');
      assert.deepStrictEqual([await page.evaluate(() => window.stopped), (await stored()).at(-1)[0]], [true, '前半']);
    }

    // So does a new candidate or a continuation: stopping it is not losing the connection.
    for (const [action, text] of [[swipe, '前半'], [() => continueGeneration(), '旧回复前半']]) {
      await start(talk);
      heard = await run('stream', action, () => stopGeneration());
      assert.deepStrictEqual(names(heard).slice(-4), ['GENERATION_ENDED', 'GENERATION_STOPPED', 'MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED'], '停下的候选和续写照样通知');
      assert.strictEqual((await stored())[1][0], text);
    }

    // Nothing to stop: it is announced all the same, by the page, by a script and by the command.
    for (const stop of [() => stopGeneration(), () => _cardScriptLibraryLive.frame.contentWindow.SillyTavern.stopGeneration(), () => _cardScriptLibraryLive.frame.contentWindow.triggerSlash('/stop').catch(() => {})])
      assert.deepStrictEqual(names(await run('', stop)), ['GENERATION_STOPPED'], '空闲时停止也通知');

    // A reply that comes whole is shown once the scripts are done with it, never as it came.
    const watchPage = () => page.evaluate(() => {
      window.seen = [];
      window.dealing = false;
      window.release = null;
      const chat = document.getElementById('chat'), look = () => {
        const rows = chat.querySelectorAll(':scope > .mes'), last = rows[rows.length - 1];
        window.seen.push([last.querySelector('.mes_text').textContent.trim(), chat.querySelectorAll('.stream-pending-dots').length]);
      };
      if (window.watch) window.watch.disconnect();
      window.watch = new MutationObserver(look);
      window.watch.observe(chat, {childList: true, subtree: true, characterData: true});
      const script = _cardScriptLibraryLive.frame.contentWindow;
      script.eventOn('message_received', async id => {
        const text = script.getChatMessages(id)[0].message;
        window.dealing = true;
        await script.setChatMessages([{message_id: id, message: text.replace('整段回复', '改好的')}], {refresh: 'affected'});
        await script.refreshOneMessage(id);
        await new Promise(resolve => { window.release = resolve; setTimeout(resolve, window.hold ? 20000 : 150); });
        window.dealing = false;
      });
    });
    const shownNow = () => page.evaluate(() => [...document.querySelectorAll('#chat > .mes .mes_text')].at(-1).textContent.trim());
    const whole = {send: [send, '改好的'], swipe: [swipe, '改好的'], regenerate: [() => regenerateLast(), '改好的'], continue: [() => continueGeneration(), '旧回复改好的']};
    for (const [mode, [action, text]] of Object.entries(whole)) {
      await start(talk);
      await watchPage();
      heard = await run('json', action);
      assert.deepStrictEqual(names(heard).slice(-3), ['MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED', 'GENERATION_ENDED'], mode);
      assert.ok(!find(heard, 'MESSAGE_RECEIVED').shown.includes('整段'), mode + '：收到时还没显示');
      assert.deepStrictEqual([find(heard, 'CHARACTER_MESSAGE_RENDERED').shown, await shownNow()], [text, text], mode);
      const seen = await page.evaluate(() => window.seen);
      assert.ok(seen.every(row => !row[0].includes('整段')), mode + '：没闪出没处理的原文 ' + JSON.stringify(seen));
      const first = seen.findIndex(row => row[0] === text);
      assert.ok(seen.slice(first).every(row => row[0] === text && !row[1]), mode + '：显示后不再退回等待 ' + JSON.stringify(seen));
      if (mode !== 'continue') assert.ok(seen.some(row => row[1]) , mode + '：等着的时候有三个点');
      assert.strictEqual((await stored()).at(-1)[0], text);
    }

    // While it is waited for, a stop shows it as it is; leaving and coming back shows it too, and nothing gets lost.
    const holding = async action => {
      await start(talk);
      await watchPage();
      await page.evaluate(([action]) => { window.hold = true; window.answer = 'json'; window.heard.length = 0; window.told = window.heard; window.running = (0, eval)(action)(); }, [String(action)]);
      await page.waitForFunction(() => window.dealing && window.release);
      await page.evaluate(() => window.running);
      await page.waitForTimeout(100);
    };
    const settled = () => page.evaluate(async () => {
      for (let i = 0; i < 400 && (_generationState !== 'idle' || generationCardEventTailPending(getActiveSession('c1'))); i++) await new Promise(resolve => setTimeout(resolve, 10));
      window.hold = false;
      return [document.querySelectorAll('.stream-pending-dots').length, window.told.map(row => row.name).slice(-3)];
    });
    for (const [mode, [action, text]] of Object.entries(whole)) {
      await holding(action);
      assert.ok(!(await shownNow()).includes('改好的'), mode + '：脚本没做完就不显示');
      assert.deepStrictEqual(await page.evaluate(() => [document.querySelectorAll('#chat .stream-pending-dots').length, generationWorkPending()]), [mode === 'continue' ? 0 : 1, true], mode + '：看得出还在等，也停得下来');
      await page.evaluate(() => stopGeneration());
      assert.deepStrictEqual(await settled(), [0, ['MESSAGE_RECEIVED', 'GENERATION_ENDED', 'GENERATION_STOPPED']], mode);
      assert.deepStrictEqual([await shownNow(), (await stored()).at(-1)[0]], [text, text], mode + '：停下就显示');
    }
    // The status line speaks for a continuation, whose earlier text stays as it is.
    await holding(whole.continue[0]);
    assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('typing').classList.contains('show'), document.getElementById('generation-status-text').textContent]), [true, '正在处理回复']);
    await page.evaluate(() => window.release());
    await settled();
    assert.strictEqual(await page.evaluate(() => document.getElementById('typing').classList.contains('show')), false);
    // A redraw while it is being saved does not show it, a failing save gives everything back, and scripts may take messages away.
    await start(talk);
    await page.evaluate(() => { const save = saveStreamDraftHandoff; saveStreamDraftHandoff = async (...args) => { saveStreamDraftHandoff = save; renderChat(); window.early = document.getElementById('chat').textContent.includes('整段回复'); return save(...args); }; });
    heard = await run('json', send);
    assert.deepStrictEqual([await page.evaluate(() => window.early), find(heard, 'MESSAGE_RECEIVED').shown, await shownNow()], [false, '新消息', '整段回复'], '保存时重画也不提前显示');
    // Nor does coming back to the conversation while it is being saved.
    for (const mode of ['send', 'swipe', 'continue']) {
      await start(talk);
      await page.evaluate(() => {
        const other = createBlankSession('另一段', 's2'), save = saveStreamDraftHandoff;
        other.msgs = [{role: 'user', seq: 1, content: '另一段的话', time: 1}];
        other.nextMessageSeq = 2; other.greetingChosen = true;
        D.chats.c1.sessions.push(other);
        const home = getActiveSession('c1').id;
        saveStreamDraftHandoff = async (...args) => {
          saveStreamDraftHandoff = save;
          await switchSession('s2');
          await switchSession(home);
          window.early = document.getElementById('chat').textContent.includes('整段回复');
          return save(...args);
        };
      });
      await run('json', whole[mode][0]);
      assert.deepStrictEqual([await page.evaluate(() => window.early), await shownNow(), await page.evaluate(() => document.querySelectorAll('.stream-pending-dots').length)], [false, mode === 'continue' ? '旧回复整段回复' : '整段回复', 0], mode);
    }
    await start(talk);
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.eventOn('message_received', () => _cardScriptLibraryLive.frame.contentWindow.parent.eval("_cardScriptLibraryLive.frame.contentWindow.deleteChatMessages([0])")));
    heard = await run('json', swipe);
    assert.deepStrictEqual([find(heard, 'CHARACTER_MESSAGE_RENDERED').args[0], find(heard, 'CHARACTER_MESSAGE_RENDERED').shown], [0, '整段回复'], '前面的消息删掉了，显示的还是这一条');
    await start(talk);
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.eventOn('message_received', id => _cardScriptLibraryLive.frame.contentWindow.deleteChatMessages([id])));
    heard = await run('json', send);
    assert.deepStrictEqual([await shownNow(), (await stored()).length, await page.evaluate(() => document.querySelectorAll('.stream-pending-dots').length)], ['新消息', 3, 0], '脚本删掉的回复不再出现');
    // Stopping from a script leaves the reply that has already come alone.
    await holding(send);
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.SillyTavern.stopGeneration());
    assert.ok(!(await shownNow()).includes('改好的'));
    await page.evaluate(() => window.release());
    assert.deepStrictEqual(await settled(), [0, ['GENERATION_STOPPED', 'CHARACTER_MESSAGE_RENDERED', 'GENERATION_ENDED']]);
    // The next message waits for the scripts and leaves the reply before it in place.
    await holding(send);
    await page.evaluate(() => { document.getElementById('send_textarea').value = '接着说'; window.running = sendMessage(); });
    await page.waitForTimeout(100);
    assert.deepStrictEqual(await page.evaluate(() => [document.querySelectorAll('#chat .stream-pending-dots').length, getActiveSession('c1').msgs.length]), [1, 4]);
    await page.evaluate(async () => { window.hold = false; window.release(); await window.running; });
    await settled();
    assert.deepStrictEqual(await page.evaluate(() => [...document.querySelectorAll('#chat > .mes .mes_text')].map(node => node.textContent.trim())), ['你好', '旧回复', '新消息', '改好的', '接着说', '改好的']);
    for (const mode of ['send', 'swipe']) {
      await holding(whole[mode][0]);
      await page.evaluate(async () => {
        const other = createBlankSession('另一段', 's2');
        other.msgs = [{role: 'user', seq: 1, content: '另一段的话', time: 1}];
        other.nextMessageSeq = 2; other.greetingChosen = true;
        D.chats.c1.sessions.push(other);
        window.home = getActiveSession('c1').id;
        await switchSession('s2');
      });
      assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('chat').innerText.includes('改好的'), document.querySelectorAll('.stream-pending-dots').length, getActiveSession('c1').msgs.length]), [false, 0, 1], '没有进别的对话');
      await page.evaluate(() => { window.release(); return switchSession(window.home); });
      assert.deepStrictEqual([(await settled())[0], await shownNow(), (await stored()).at(-1)[0]], [0, '改好的', '改好的'], '回来就看得到');
    }

    // Broken off, a new candidate or a continuation is not reported; finished afterwards, it is.
    for (const [mode, action, kept, full] of [['swipe', swipe, '前半', '前半整段回复'], ['continue', () => continueGeneration(), '旧回复前半', '旧回复前半整段回复']]) {
      await start(talk);
      heard = await run('break', action);
      assert.deepStrictEqual(names(heard).slice(-2), ['GENERATION_STARTED', 'GENERATION_ENDED'], mode + '：断线不通知收到');
      assert.deepStrictEqual([(await stored())[1][0], await shownNow()], [kept, kept], mode + '：半截还在');
      heard = await run('json', () => continueGeneration());
      assert.deepStrictEqual(names(heard).slice(-3), ['MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED', 'GENERATION_ENDED']);
      assert.deepStrictEqual([find(heard, 'MESSAGE_RECEIVED').last, (await stored())[1][0]], [full, full], mode + '：续写完照常通知');
    }
    for (const action of [swipe, () => continueGeneration()]) {
      await start(talk);
      assert.deepStrictEqual(names(await run('close', action)).slice(-3), ['GENERATION_ENDED', 'MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED'], '没有结束标记就关闭的流照样通知');
    }
    // Variables the app works out itself stay as they were too, also after the user has gone on, and count the whole text once it is there.
    await start(talk);
    const score = () => page.evaluate(async () => {
      const session = getActiveSession('c1');
      await rebuildMvuSession(getChar(), session, session.msgs);
      return session.msgs.filter(row => row.role === 'assistant').map(row => { const it = mvuMessageRecord(row, row.swipeId); return it.error || it.state.score; });
    });
    await page.evaluate(() => {
      const char = getChar();
      char.extensions.tavern_helper.scripts = [{id: 's', name: '结构', type: 'script', enabled: true, content: "import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js';\nexport const Schema = z.object({score: z.coerce.number().prefault(1)});\n$(() => registerMvuSchema(Schema));"}];
      const update = value => '<UpdateVariable><JSONPatch>[{"op":"replace","path":"/score","value":' + value + '}]</JSONPatch></UpdateVariable>';
      window.mvuCan = mvuCanRun(char);
      window.fetch = async () => {
        const how = window.answer;
        return new Response(new ReadableStream({async start(controller) {
          const say = choice => controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({choices: [choice]}) + '\n\n'));
          say({delta: {content: update(window.next)}, finish_reason: null});
          await new Promise(resolve => setTimeout(resolve, 200));
          if (how === 'break') return controller.error(new TypeError('network'));
          say({delta: {}, finish_reason: 'stop'});
          controller.close();
        }}), {headers: {'content-type': 'text/event-stream'}});
      };
    });
    assert.strictEqual(await page.evaluate(() => window.mvuCan), true);
    const answerWith = (next, answer, action) => page.evaluate(async ([next, answer, action]) => {
      Object.assign(window, {next, answer});
      await (0, eval)(action)();
      for (let i = 0; i < 400 && (_generationState !== 'idle' || generationCardEventTailPending(getActiveSession('c1'))); i++) await new Promise(resolve => setTimeout(resolve, 10));
    }, [next, answer, String(action)]);
    const scores = [];
    for (const [next, answer, action] of [[5, 'whole', () => continueGeneration()], [6, 'break', () => continueGeneration()], [7, 'whole', () => continueGeneration()], [9, 'break', swipe], [3, 'break', send], [8, 'whole', () => continueGeneration()]]) {
      await answerWith(next, answer, action);
      scores.push(await score());
    }
    assert.deepStrictEqual(scores, [[5], [5], [7], [1], [1, 3], [1, 8]], '断线停在旧值，写完按全文算');
    await start(talk);
    heard = await run('break', () => regenerateLast());
    assert.deepStrictEqual(names(heard).slice(-3), ['GENERATION_ENDED', 'MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED'], '重新生成断线照样通知');

    // A new candidate: scripts find it, empty, from the moment it is announced; what they write to it does not land on the old one.
    await start([talk[0], {role: 'assistant', content: '旧回复', swipes: ['旧回复', '另一个']}]);
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.replaceVariables({kept: 1}, {type: 'message', message_id: 1}));
    const before = await stored();
    heard = await run('stream', swipe, async () => {
      const script = _cardScriptLibraryLive.frame.contentWindow, option = {type: 'message', message_id: 1};
      script.replaceVariables({bad: 1}, option);
      script.replaceVariables({bad: 3}, {type: 'message'});
      script.SillyTavern.chat[1] = {...script.SillyTavern.chat[1], extra: {bad: 4}};
      await script.setChatMessages([{message_id: 1, message: '坏', data: {bad: 2}}]);
      window.midway = [script.getChatMessages(1, {include_swipes: true})[0], script.getChatMessages(-1)[0].message, script.getAllVariables().kept, script.SillyTavern.chat[1].mes, await script.SillyTavern.saveChat(),
        JSON.stringify(getActiveSession('c1').msgs[1].swipes), JSON.stringify(hostWriteMessageDataView(getActiveSession('c1').msgs[1], 0, getChar()))];
      await script.rotateChatMessages(0, 1, 2, {refresh: 'none'});
      await script.createChatMessages([{role: 'user', message: '插话'}], {refresh: 'none'});
      await script.deleteChatMessages([2]);
      window.finish();
    });
    assert.deepStrictEqual(names(heard), ['MESSAGE_SWIPED', 'GENERATION_STARTED', 'GENERATION_ENDED', 'MESSAGE_RECEIVED', 'CHARACTER_MESSAGE_RENDERED']);
    assert.deepStrictEqual([heard[0].args, heard[0].swipe, heard[0].last, heard[0].vars], [[1], [2, 2], '旧回复', {}], '候选号已指向还没有的那一个，变量为空');
    assert.deepStrictEqual(find(heard, 'MESSAGE_RECEIVED').swipe, [2, 3]);
    const midway = await page.evaluate(() => window.midway);
    assert.deepStrictEqual([midway[0].swipe_id, midway[0].swipes, midway[0].swipes_data[0], midway[1], midway[2] || null, midway[3]], [2, ['旧回复', '另一个'], {kept: 1}, '前半', null, '前半']);
    assert.deepStrictEqual(midway.slice(4), [true, '["旧回复","另一个"]', '{"kept":1}'], '写给新候选的不会落到旧候选上');
    assert.deepStrictEqual((await stored()).slice(1), [['插话', null, 0], ['前半后半', ['旧回复', '另一个', '前半后半'], 2]], '新候选仍是最后一条，插入的在它前面');
    assert.strictEqual(await page.evaluate(() => JSON.stringify(getActiveSession('c1').msgs).includes('bad')), false);

    // Until it is saved a script cannot change it either, so taking it back leaves nothing behind.
    await start(talk);
    await page.evaluate(() => {
      const save = saveStreamDraftHandoff;
      saveStreamDraftHandoff = async () => {
        saveStreamDraftHandoff = save;
        const script = _cardScriptLibraryLive.frame.contentWindow;
        window.heard.length = 0;
        await script.refreshOneMessage(1);
        window.early = window.heard.map(row => row.name);
        script.updateVariablesWith(() => ({bad: 5}), {type: 'message', message_id: 'latest'});
        script.replaceVariables({bad: 1}, {type: 'message', message_id: 1});
        await script.setChatMessages([{message_id: 1, message: '坏'}]);
        throw new Error('磁盘已满');
      };
    });
    await run('stream', swipe);
    assert.deepStrictEqual(await page.evaluate(() => window.early), [], '没存好就不通知显示');
    assert.deepStrictEqual((await stored())[1], ['旧回复', ['旧回复'], 0]);
    assert.strictEqual(await page.evaluate(() => JSON.stringify(getActiveSession('c1').msgs).includes('bad')), false);

    // Stopped while its scripts still hear of the swipe, no generation has begun that could end.
    await start(talk);
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.eventOn('message_swiped', () => stopGeneration()));
    await page.evaluate(() => { window.told = window.heard; }); // the stop starts the script anew, which clears its own list
    await run('', swipe);
    assert.deepStrictEqual(names(await page.evaluate(() => window.told)), ['MESSAGE_SWIPED', 'GENERATION_STOPPED']);

    // A candidate that never came leaves the old one, for the scripts as well.
    for (const [answer, midway] of [['fail'], ['json', null]]) {
      await start([talk[0], talk[1]]);
      if (answer === 'json') await page.evaluate(() => { const save = saveData; saveData = async (...args) => { if (getActiveSession('c1').msgs.some(row => row.content === '整段回复')) { saveData = save; throw new Error('磁盘已满'); } return save(...args); }; });
      heard = await run(answer, swipe, midway || undefined);
      assert.deepStrictEqual(names(heard).slice(-1), ['GENERATION_ENDED']);
      assert.deepStrictEqual((await stored())[1], ['旧回复', ['旧回复'], 0]);
      assert.deepStrictEqual(await page.evaluate(() => { const row = _cardScriptLibraryLive.frame.contentWindow.SillyTavern.chat; return [row.length, row[1].mes, row[1].swipe_id]; }), [2, '旧回复', 0], '没写成的候选：脚本看到的还是原来那个');
    }
    assert.strictEqual(before.length, 2);

    // Regenerating keeps the old reply until the new one is there, and says nothing of a deletion.
    await start(talk);
    heard = await run('fail', () => regenerateLast());
    assert.deepStrictEqual(names(heard), ['GENERATION_STARTED', 'GENERATION_ENDED']);
    assert.deepStrictEqual((await stored())[1], ['旧回复', ['旧回复'], 0], '重新生成失败，原回复还在');

    // A message's own frontend is put up once it has been rendered, so it hears of the others only.
    await start([talk[0], {role: 'assistant', content: frontend('甲')}]);
    const frame = index => `document.querySelector('#chat > .mes[mesid="${index}"] iframe.yeyu-card-frontend-frame')?.contentWindow?.heard`;
    await page.waitForFunction(frame(1));
    await page.waitForTimeout(200);
    assert.deepStrictEqual(await page.evaluate(frame(1)), [], '前端启动时不会收到自己那条的显示通知');
    await page.evaluate(() => cardFrontendAwaitBroadcastEvent('character_message_rendered', [1]));
    assert.deepStrictEqual(await page.evaluate(frame(1)), []);
    await run('stream', send);
    assert.deepStrictEqual(await page.evaluate(frame(1)), ['GENERATION_ENDED 4', 'CHARACTER_MESSAGE_RENDERED 3'], '别的消息显示了照样通知');
    assert.deepStrictEqual(errors, []);
    console.log('generation events reach card scripts when and in the order SillyTavern sends them');
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
