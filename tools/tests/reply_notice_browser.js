'use strict';

// What the page tells the native shell about the main conversation's reply, and the switch in settings that shows
// whether a reminder would really appear. The shell is a stub that reads nativeReplyStatus() when poked, as
// MainActivity does; the notifications themselves are checked by tools/probes/android_background_reply_probe.js.
/* global assert, shell, answer, good, broken, cutOff, filtered, hanging, limited, outcome, say */
const {openAppSession, sseBody} = require('./helpers/app-session');
const {pageAssertSource} = require('./helpers/page-assert');

(async () => {
  const app = await openAppSession({initScripts: [pageAssertSource, () => {
    const shell = window.shell = {allowed: false, seen: [], asks: []};
    window.AndroidBridge = {onReplyStatusChanged() {
      queueMicrotask(() => {
        const status = window.nativeReplyStatus();
        if (!status) return;
        const mark = status.run + status.state;
        if (mark !== shell.mark) shell.seen.push(status.state);
        shell.mark = mark;
        shell.last = status;
        if (status.ask) shell.asks.push(status.ask);
        else window.setReplyNoticeAllowed(shell.allowed);
      });
    }};
  }]});
  const {page} = app;
  try {
    await page.evaluate(async ok => {
      window.okBody = ok;
      const char = parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name: '守夜人', description: '守灯塔。', first_mes: '你好。'}});
      char.id = 'c1';
      const session = createBlankSession('一', 's1'), other = createBlankSession('二', 's2');
      session.msgs = [{role: 'assistant', seq: 1, content: '你好。', opening: true, time: 1}];
      session.nextMessageSeq = 2;
      [session, other].forEach(row => { row.greetingChosen = true; row.creatorNotesSeen = true; });
      D.characters = [char]; D.currentCharId = 'c1'; D.chats = {c1: {activeSid: 's1', sessions: [session, other]}};
      Object.assign(D.settings.providers[0], {apiUrl: 'https://api.example.test/v1', apiKey: 'key', model: 'test-model'});
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, autoContinueOnTruncation: false});
      GENERATION_RETRY_DELAYS_MS = [1, 1, 1];
      await saveData();
      switchAppPage('chat'); updateChatUI(); renderChat();
      window.answer = (...replies) => {
        let i = 0;
        window.fetch = async (url, options) => replies[Math.min(i++, replies.length - 1)](options);
      };
      window.good = () => new Response(ok, {headers: {'content-type': 'text/event-stream'}});
      window.broken = () => new Response('{"error":{"message":"暂时不可用"}}', {status: 503});
      const frame = value => 'data: ' + JSON.stringify(value) + '\n\n';
      window.cutOff = () => new Response(frame({choices: [{delta: {content: '写到一半'}}]}), {headers: {'content-type': 'text/event-stream'}});
      window.filtered = () => new Response(frame({choices: [{delta: {content: '写到一半'}}]}) + frame({choices: [{delta: {}, finish_reason: 'content_filter'}]}) + 'data: [DONE]\n\n', {headers: {'content-type': 'text/event-stream'}});
      window.limited = () => new Response(frame({choices: [{delta: {content: '写到上限'}, finish_reason: 'length'}]}) + 'data: [DONE]\n\n', {headers: {'content-type': 'text/event-stream'}});
      window.hanging = options => new Response(new ReadableStream({start(controller) {
        controller.enqueue(new TextEncoder().encode(frame({choices: [{delta: {content: '写着'}}]})));
        options.signal.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')));
      }}), {headers: {'content-type': 'text/event-stream'}});
      window.outcome = async work => { shell.seen = []; await work(); await new Promise(resolve => setTimeout(resolve, 30)); return shell.seen.join(','); };
      window.say = () => { document.getElementById('send_textarea').value = '继续'; return sendMessage(); };
    }, sseBody(['她点了点头。']));

    await page.evaluate(async () => {
      answer(good);
      assert.strictEqual(await outcome(say), 'working,saved');
      assert.deepStrictEqual(shell.last, {run: 1, state: 'saved', charId: 'c1', sessionId: 's1', notify: true, ask: ''}, '只给状态与编号，不给名字和正文');
      assert.deepStrictEqual(shell.asks, ['first'], '第一次发消息时请外壳询问权限');
      assert.strictEqual(await outcome(regenerateLast), 'working,saved');
      assert.strictEqual(await outcome(() => generateMessageSwipe(D.chats.c1.sessions[0].msgs.length - 1)), 'working,saved');
      assert.strictEqual(await outcome(continueGeneration), 'working,saved');
      answer(broken, broken, good);
      assert.strictEqual(await outcome(say), 'working,saved', '自动重试仍是同一次回复');
      answer(broken);
      assert.strictEqual(await outcome(say), 'working,failed');
      answer(cutOff);
      assert.strictEqual(await outcome(say), 'working,failed', '断在一半、只存下部分的回复没有写完');
      answer(filtered);
      assert.strictEqual(await outcome(say), 'working,failed', '被供应商拦下的回复没有写完');
      answer(limited);
      assert.strictEqual(await outcome(say), 'working,failed', '到长度上限停下的回复没有写完');
      D.settings.autoContinueOnTruncation = true;
      answer(limited, good);
      assert.strictEqual(await outcome(say), 'working,saved');
      answer(limited, limited);
      assert.strictEqual(await outcome(say), 'working,failed', '补写又到上限仍没有写完');
      answer(cutOff, good);
      assert.strictEqual(await outcome(say), 'working,saved', '补写接上后算写好');
      D.settings.autoContinueOnTruncation = false;
      answer(hanging);
      assert.strictEqual(await outcome(async () => {
        const sending = say();
        await new Promise(resolve => setTimeout(resolve, 600));
        stopGeneration();
        await sending;
      }), 'working,idle', '自己停下的不算失败');
      answer(good);
      const session = D.chats.c1.sessions[0];
      assert.strictEqual(await outcome(() => callDeepSeek([{role: 'user', content: '翻译'}], {charId: 'c1', sessionId: 's1'}, {transient: true, route: 'translation'})), '', '一次性请求与通知无关');
      assert.strictEqual(await outcome(async () => {
        const frame = document.body.appendChild(document.createElement('iframe'));
        frame.contentWindow.eval("parent.syncReplyStatus(); try { parent.nativeReplyStatus = () => ({run: 9, state: 'saved', ask: ''}); } catch {} parent.AndroidBridge.onReplyStatusChanged();");
        frame.remove();
      }), '', '卡片脚本叫醒外壳、改写读取入口都造不出新状态');
      await saveData();
      D.chats.c1.activeSid = 's2';
      switchAppPage('settings');
      await window.openReplyConversation('c1', session.id);
      assert.strictEqual(getActiveSession('c1').id, 's1');
      assert.strictEqual(currentAppPage(), 'chat');
      await window.openReplyConversation('gone', 'gone');
    });

    await page.evaluate(async () => {
      const input = document.getElementById('s-reply-notice'), wait = () => new Promise(resolve => setTimeout(resolve, 30)),
        unsaved = () => countSettingsChanges(capturedProviderDraft());
      switchAppPage('settings');
      await wait();
      assert.strictEqual(input.checked, false, '系统没给权限时显示为关');
      assert.strictEqual(unsaved(), 0);
      await saveSettings();
      assert.strictEqual(D.settings.replyNotice, true, '别处的保存不把系统的拒绝当成用户的选择');
      shell.asks = [];
      input.click();
      await wait();
      assert.deepStrictEqual([input.checked, shell.asks.join()], [false, 'switch'], '打开时交给外壳去要权限，没要到仍是关');
      shell.allowed = true;
      window.setReplyNoticeAllowed(true);
      assert.deepStrictEqual([input.checked, unsaved()], [true, 0], '给了权限就显示为开，不算未保存');
      input.click();
      assert.strictEqual(unsaved(), 1);
      await saveSettings();
      assert.strictEqual(D.settings.replyNotice, false);
      assert.strictEqual(window.nativeReplyStatus().notify, false);
      window.setReplyNoticeAllowed(false);
      input.click();
      await wait();
      window.setReplyNoticeAllowed(true);
      assert.deepStrictEqual([input.checked, unsaved()], [true, 1], '原先关着的，要到权限后按用户刚才的意思打开');
      await saveSettings();
      assert.strictEqual(D.settings.replyNotice, true);

      input.click();
      window.setReplyNoticeAllowed(false);
      assert.strictEqual(unsaved(), 1, '系统收走权限不抹掉还没保存的改动');
      switchAppPage('chat');
      switchAppPage('settings');
      await wait();
      await saveSettings();
      assert.strictEqual(D.settings.replyNotice, false, '还没保存时权限被收走，保存的仍是用户的选择');
      input.click();
      await wait();
      window.setReplyNoticeAllowed(false);
      window.setReplyNoticeAllowed(true);
      assert.deepStrictEqual([input.checked, unsaved()], [false, 0], '拒绝后这次打开就结束，日后放行不会自己打开');
    });
    if (app.pageErrors.length) throw new Error(app.pageErrors.join('\n'));
    console.log(JSON.stringify({replyStates: true, permissionAskedOnce: true, switchShowsTruth: true}));
  } finally {
    await app.close();
  }
})().catch(error => {
  console.error((error && error.stack) || error);
  process.exitCode = 1;
});
