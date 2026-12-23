'use strict';

const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');

const {waitForAppReady} = require('./helpers/app-ready');
const root = path.resolve(__dirname, '../..');
let server, browser;
(async () => {
  server = createAssetServer(path.join(root, 'app/src/main/assets'));
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page);
  // Stopping mid-stream must leave a live card-frontend first message untouched.
  const result = await page.evaluate(async () => {
    async function until(predicate, label) {
      const deadline = Date.now() + 8000;
      while (!predicate()) {
        if (Date.now() > deadline) throw new Error(label);
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }
    D = defaults();
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false,
      maxContextTokens: 0, maxTokens: 0});
    const char = parseCard({name: 'Streaming card stop', first_mes: 'opening'});
    char.id = 'message-stream-stop';
    char.scriptsEnabled = true;
    char.extensions = {yeyu: {componentImportMode: 'full'}};
    const session = createBlankSession('Streaming card stop', 'message-stream-stop-session');
    const source = '<div id="stream-card">live card<script>window.cardReady=true;<\/script></div>';
    session.msgs = [{role: 'assistant', content: source, seq: 1, time: 1}];
    session.nextMessageSeq = 2;
    D.characters = [char];
    D.currentCharId = char.id;
    D.chats = {[char.id]: {sessions: [session], activeSid: session.id}};
    await saveData(['meta', 'characters', 'sessions'], {urgent: true});
    switchAppPage('chat');
    updateChatUI();
    renderChat();
    await until(() => Array.from(_cardFrontendLive.values()).some(row => row.owner && row.owner.messageIndex === 0),
      'initial message card missing');
    const partial = '这段流式正文尚未完成';
    let streaming = false;
    ensureProviderSettings(D.settings);
    Object.assign(activeProviderForSettings(D.settings), {apiUrl: 'https://model.example.test/v1',
      apiKey: 'synthetic-key', model: 'fixture', reasoningEffort: 'off', promptPostProcessing: 'none'});
    callDeepSeek = async (messages, target, options) => {
      const response = new Response(new ReadableStream({start(controller) {
        controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({choices: [{delta: {content: partial}}]}) + '\n\n'));
        abortController.signal.addEventListener('abort',
          () => controller.error(new DOMException('Stopped', 'AbortError')), {once: true});
        streaming = true;
      }}), {headers: {'content-type': 'text/event-stream'}});
      return streamResponse(response, target, options);
    };
    const sending = doSendMessage('请继续');
    await until(() => streaming && document.getElementById('stream-msg')?.textContent.includes(partial), 'partial stream missing');
    stopGeneration();
    await sending;
    return {original: session.msgs[0].content === source};
  });
  assert.deepStrictEqual(result, {original: true}, '流式中停止不得改动首条活卡片前端消息');
  // A card reads its message once, when it starts. One that started while the reply was still streaming read the
  // text so far and starts again on the committed message; so does one whose reply is swiped, although its
  // own markup is the same for both candidates.
  const reread = await page.evaluate(async () => {
    async function until(predicate, label) {
      const deadline = Date.now() + 8000;
      while (!predicate()) {
        if (Date.now() > deadline) throw new Error(label);
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }
    const char = getChar(), session = getActiveSession(char.id), index = session.msgs.length + 1;
    char.regexScripts = [normalizeRegexScriptRecord({id: 'bar', scriptName: 'bar', findRegex: '<bar>', placement: [2],
      markdownOnly: true, replaceString: '```html\n<html><body><p id="hp"></p><script>document.getElementById("hp").textContent=' +
        '(getChatMessages(getCurrentMessageId())[0].message.match(/hp=(\\d+(?: 尾部)?)/)||[])[1]||"none";<\/script></body></html>\n```'})];
    invalidateRegexScriptRuntimeCache();
    const live = () => Array.from(_cardFrontendLive.values()).find(row => row.owner.messageIndex === index);
    const shown = () => live()?.frame.contentDocument?.getElementById('hp')?.textContent;
    let early = '';
    callDeepSeek = async (messages, target, options) => streamResponse(new Response(new ReadableStream({async start(controller) {
      const send = text => controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({choices: [{delta: {content: text}}]}) + '\n\n'));
      send('<bar>\nhp=42');
      await until(shown, 'streaming frontend missing');
      early = shown();
      send(' 尾部');
      controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
      controller.close();
    }}), {headers: {'content-type': 'text/event-stream'}}), target, options);
    await doSendMessage('打开状态栏');
    await until(() => shown() === '42 尾部', 'the committed frontend must read its own message, shown ' + shown());
    const message = session.msgs[index];
    message.swipes = [message.content, '<bar>\nhp=7'];
    message.swipeId = 0;
    const node = live().node, heights = new Set();
    let blank = 0, sampling = true;
    (function sample() {
      heights.add(Math.round(node.getBoundingClientRect().height));
      if (!Array.from(node.querySelectorAll('iframe')).some(frame => getComputedStyle(frame.parentNode).opacity === '1' &&
        frame.contentDocument?.getElementById('hp')?.textContent)) blank++;
      if (sampling) requestAnimationFrame(sample);
    })();
    cardFrontendRebuildMessage(index, true);
    await until(() => live() && !live().releaseHold && shown() === '42 尾部', 'rebuilt frontend missing');
    sampling = false;
    await switchMessageSwipe(index, 1);
    await until(() => shown() === '7', 'the swiped frontend must read its candidate, shown ' + shown());
    char.regexScripts = [];
    invalidateRegexScriptRuntimeCache();
    return {early, heights: heights.size, blank};
  });
  assert.deepStrictEqual(reread, {early: '42', heights: 1, blank: 0}, '卡片前端重建时既不闪空也不改变高度');
  // A card script that writes its variables into the reply once it is received (as MVU does) costs the reply's frontend
  // one start more, after which it reads what was written; frontends of other messages stay, and a reader at the end
  // is still at the end when everything has settled.
  const written = await page.evaluate(async () => {
    async function until(predicate, label) {
      const deadline = Date.now() + 8000;
      while (!predicate()) {
        if (Date.now() > deadline) throw new Error(label);
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }
    const char = getChar(), session = getActiveSession(char.id);
    window.__starts = [];
    char.regexScripts = [normalizeRegexScriptRecord({id: 'panel', scriptName: 'panel', findRegex: '<panel>', placement: [2],
      markdownOnly: true, replaceString: '```html\n<html><body style="margin:0"><div id="v" style="height:900px"></div><script>' +
        'const id=getCurrentMessageId();parent.__starts.push(id);document.getElementById("v").textContent=' +
        'String(getVariables({type:"message",message_id:id}).written);<\/script></body></html>\n```'})];
    invalidateRegexScriptRuntimeCache();
    char.extensions.tavern_helper = {scripts: [{id: 'writer', name: '写变量', type: 'script', enabled: true, content:
      'eventOn(tavern_events.MESSAGE_RECEIVED, async id => { const row = getChatMessages(id)[0]; await new Promise(r => setTimeout(r, 120));' +
      'replaceVariables({written: 1}, {type: "message", message_id: id}); await setChatMessages([{message_id: id, message: row.message + "\\n\\n<done/>"}], {refresh: "affected"}); });'}]};
    const rows = Array.from({length: 4}, (_, at) => [{role: 'user', content: '问' + at}, {role: 'assistant', content: '<panel>\n' + ('答' + at + '，一段正文。').repeat(60)}]).flat();
    session.msgs = rows.map((row, at) => ({...row, seq: at + 1, time: 1}));
    session.nextMessageSeq = rows.length + 1;
    resumeCardScriptLibrary(char);
    renderChat();
    jumpChatToNewContent();
    await until(() => _cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready', 'script library missing');
    const quiet = async () => {
      let seen = '', since = Date.now();
      await until(() => {
        const now = [$('chat').scrollHeight, _cardFrontendLive.size, _cardFrontendRetiring.size, _generationState, window.__starts.length].join();
        if (now !== seen) { seen = now; since = Date.now(); }
        return Date.now() - since > 700 && _generationState === 'idle';
      }, 'chat did not settle');
    };
    await quiet();
    const turns = [];
    for (let turn = 0; turn < 3; turn++) {
      window.__starts = [];
      const index = session.msgs.length + 1;
      callDeepSeek = async (messages, target, options) => streamResponse(new Response(new ReadableStream({async start(controller) {
        const send = text => controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({choices: [{delta: {content: text}}]}) + '\n\n'));
        send('<panel>\n新的回复。');
        await until(() => window.__starts.length, 'streaming frontend missing');
        send('接着写完。'.repeat(80));
        controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        controller.close();
      }}), {headers: {'content-type': 'text/event-stream'}}), target, options);
      await doSendMessage('再来');
      await quiet();
      const live = Array.from(_cardFrontendLive.values()).find(row => row.owner.messageIndex === index), chat = $('chat');
      turns.push({
        starts: window.__starts.filter(id => id === index).length, others: window.__starts.filter(id => id !== index).length,
        shown: live.frame.contentDocument.getElementById('v').textContent, gap: Math.round(chat.scrollHeight - chat.scrollTop - chat.clientHeight) <= 1,
      });
    }
    char.regexScripts = [];
    invalidateRegexScriptRuntimeCache();
    stopCardScriptLibrary(char);
    return turns;
  });
  assert.deepStrictEqual(written, Array(3).fill({starts: 2, others: 0, shown: '1', gap: true}),
    '脚本写回只让新回复的前端多启动一次并读到写好的变量，别的不动，视口停在最新');
  // A stream that stops sending (a half-open connection) is not cut off: after a minute without data the
  // status bar says so and points at the stop button, and new data takes the notice away again (#221).
  const stalled = await page.evaluate(async () => {
    async function until(predicate, label) {
      const deadline = Date.now() + 8000;
      while (!predicate()) {
        if (Date.now() > deadline) throw new Error(label);
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    }
    let push, requestSignal;
    const encoder = new TextEncoder(), realNow = Date.now;
    callDeepSeek = async (messages, target, options) => {
      requestSignal = abortController.signal;
      setGenerationState('streaming');
      const response = new Response(new ReadableStream({start(controller) {
        push = text => controller.enqueue(encoder.encode('data: ' + JSON.stringify({choices: [{delta: {content: text}}]}) + '\n\n'));
        push('半开连接前的正文。');
        requestSignal.addEventListener('abort', () => controller.error(new DOMException('Stopped', 'AbortError')), {once: true});
      }}), {headers: {'content-type': 'text/event-stream'}});
      return streamResponse(response, target, options);
    };
    const status = () => document.getElementById('generation-status-text').textContent,
      barShown = () => document.getElementById('typing').classList.contains('show');
    const sending = doSendMessage('等一个半开连接');
    await until(() => document.getElementById('stream-msg')?.textContent.includes('半开连接前'), 'stream missing');
    const before = {status: status(), bar: barShown()};
    try {
      Date.now = () => realNow() + 65000;
      await until(() => /已 6\d 秒没收到数据，可点停止/.test(status()), 'stall notice missing');
      const during = {bar: barShown(), state: _generationState, aborted: requestSignal.aborted};
      Date.now = realNow;
      push('又来了一段。');
      await until(() => !/没收到数据/.test(status()), 'stall notice not cleared');
      const after = {bar: barShown(), state: _generationState};
      stopGeneration();
      await sending;
      return {before, during, after};
    } finally {
      Date.now = realNow;
    }
  });
  assert.deepStrictEqual(stalled, {
    before: {status: '正在生成', bar: false},
    during: {bar: true, state: 'streaming', aborted: false},
    after: {bar: false, state: 'streaming'},
  }, '流式长时间没有新数据时只提示可停止，不中断请求');
  const afterAi = await page.evaluate(async () => {
    const session = getActiveSession(getChar().id), first = session.msgs[0], before = session.msgs.length;
    activeCompletionPresetRaw = () => ({prompt_order: [{character_id: 100000, xiaobai_ext: {scheduledTasks: [
      {id: 'after-ai-cut', name: 'after-ai-cut', triggerTiming: 'after_ai', interval: 1, commands: '/cut 0'}
    ]}}]});
    D.settings.presetEmbeddedTasksEnabled = true;
    (presetTaskRuntime || initPresetTaskRuntime()).refresh();
    const cut = STSCRIPT_COMMANDS.cut.callback, observed = [];
    STSCRIPT_COMMANDS.cut.callback = function(...args) {
      observed.push({role: session.msgs.at(-1).role, content: session.msgs.at(-1).content});
      return cut.apply(this, args);
    };
    callDeepSeek = async () => ({content: 'normal reply', display: 'normal reply', reasoning: '', usage: null, finishReason: 'stop'});
    const sent = await doSendMessage('trigger after-AI task');
    const task = _generationPostCommitTasks.get(session);
    if (task) await task;
    STSCRIPT_COMMANDS.cut.callback = cut;
    return {sent, removed: !session.msgs.includes(first), delta: session.msgs.length - before,
      reply: session.msgs.at(-1).content, observed};
  });
  assert.deepStrictEqual(afterAi, {sent: true, removed: true, delta: 1, reply: 'normal reply',
    observed: [{role: 'assistant', content: 'normal reply'}]},
    'after_ai preset task must run after a normal generated reply');
  assert.deepStrictEqual(errors, []);
  console.log('generation stop and post-commit tasks passed');
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
