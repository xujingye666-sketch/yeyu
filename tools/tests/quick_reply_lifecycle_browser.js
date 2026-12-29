'use strict';

const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {capturePageDiagnostics} = require('./helpers/page-diagnostics');
const {waitForAppReady} = require('./helpers/app-ready');
const {pageAssertSource} = require('./helpers/page-assert');

const root = path.resolve(__dirname, '../..');
const assetsRoot = path.join(root, 'app/src/main/assets');
let browser;
let server;

(async () => {
  server = createAssetServer(assetsRoot);
  const port = await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 1});
  await context.route('https://testingcf.jsdelivr.net/**', route => route.fulfill({
    status: 200,
    contentType: route.request().resourceType() === 'stylesheet' ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8',
    body: route.request().url().includes('showdown') ? 'window.showdown={Converter:function(){}};' : '',
  }));
  await context.route('https://code.jquery.com/jquery-3.7.1.min.js', route => route.fulfill({
    status: 200, contentType: 'application/javascript; charset=utf-8', body: '',
  }));
  const page = await context.newPage();
  await page.addInitScript(pageAssertSource);
  page.setDefaultTimeout(30000);
  const {pageErrors} = capturePageDiagnostics(page, {captureConsole: false});
  await page.goto(`http://127.0.0.1:${port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page);

  await page.evaluate(async () => {
    D = defaults();
    D.settings.stscript = {globalVars: {}};
    const char = parseCard({name: 'Quick Reply Lifecycle', first_mes: 'opening'});
    char.id = 'quick-reply-lifecycle';
    char.scriptsEnabled = true;
    char.extensions.tavern_helper = {scripts: [{type: 'script', id: 'quick-reply-library', name: 'Lifecycle Library',
      enabled: true, content: 'window.__quickReplyLibraryReady = true;'}]};
    const other = parseCard({name: 'Other Character', first_mes: 'opening'});
    other.id = 'quick-reply-other';
    const session = Object.assign(createBlankSession('Quick Reply Session', 'quick-reply-session'), {greetingChosen: true});
    session.msgs = [{role: 'user', seq: 1, content: 'Existing message'}];
    session.nextMessageSeq = 2;
    const otherSession = Object.assign(createBlankSession('Other Session', 'quick-reply-other-session'), {greetingChosen: true});
    D.characters = [char, other];
    D.currentCharId = '';
    D.chats = {
      [char.id]: {activeSid: session.id, sessions: [session]},
      [other.id]: {activeSid: otherSession.id, sessions: [otherSession]},
    };
    await saveData(['meta', 'characters', 'sessions'], {urgent: true});
    await selectCharacter(char.id);

    await qrUpsertSet(qrNormalizeSet({name: '生命周期', qrList: [
      {id: 1, label: '重复', message: '/setglobalvar key=clicked 1'},
      {id: 2, label: '重复', message: '/setglobalvar key=clicked 2'},
    ]}), false);
    if (qrState().globalSetNames.length || qrVisibleButtons().length)
      throw new Error('unbound sets must not appear in the quick reply bar');
    await qrBind('character', '生命周期', true);
    if (!qrBoundSets().some(set => set.name === '生命周期')) throw new Error('bound set missing from active character');
    await selectCharacter(other.id);
    if (qrBoundSets().some(set => set.name === '生命周期')) throw new Error('character binding leaked to another character');
    await selectCharacter(char.id);
    await qrBind('global', '生命周期', true);
    await qrBind('chat', '生命周期', true);
    renderQuickReplyBar();
    renderQuickReplyManager();
  });
  await page.locator('#qr--bar .quick-reply-chip').nth(1).waitFor({state: 'visible'});
  await page.locator('#qr--bar .quick-reply-chip').nth(1).tap();
  await page.waitForFunction(() => D.settings.stscript.globalVars.clicked === '2');
  await page.evaluate(() => _qrChain);
  await page.getByRole('button', {name: '设置'}).click();
  await page.getByRole('tab', {name: '扩展'}).click();
  await page.locator('[data-section=qr]').click();

  await page.evaluate(() => qrManagerDeleteEntry('生命周期', '重复'));
  assert.deepStrictEqual(await page.evaluate(() => qrFindSet('生命周期').qrList.map(item => item.id)), [1, 2],
    'a duplicate label must not be treated as an entry id');
  await page.locator('#qr-manager .qr-entry-row[data-qr-entry="1"] button').first().click();
  await page.waitForFunction(() => D.settings.stscript.globalVars.clicked === '1');
  await page.evaluate(() => _qrChain);
  await page.locator('#qr-manager .qr-entry-row[data-qr-entry="2"] button').first().click();
  await page.waitForFunction(() => D.settings.stscript.globalVars.clicked === '2');
  await page.evaluate(() => _qrChain);

  const duplicateRow = page.locator('#qr-manager .qr-entry-row[data-qr-entry="2"]');
  await duplicateRow.getByRole('button', {name: '编辑'}).click();
  await page.locator('#qr-edit-label').fill('第二条');
  await page.locator('#qr-entry-modal').getByRole('button', {name: '保存条目'}).click();
  await page.waitForFunction(() => qrEntryById(qrFindSet('生命周期'), 2).label === '第二条');
  await page.evaluate(() => _qrCommitChain);
  await page.waitForFunction(() => document.querySelector('#qr-manager .qr-entry-row[data-qr-entry="2"] strong')?.textContent === '第二条');
  assert.deepStrictEqual(await page.locator('#qr-manager .qr-entry-row strong').allTextContents(), ['重复', '第二条']);
  // Saving redraws the list; focus must return to the rebuilt edit button rather than falling to BODY.
  assert.strictEqual(
    await page.evaluate(() => !!document.activeElement?.matches('#qr-manager .qr-entry-row[data-qr-entry="2"] [data-qr-action="edit"]')),
    true,
    'saving an entry must restore focus to its rebuilt edit button'
  );

  // Unsaved edits in #qr-entry-modal prompt on cancel, close X, overlay and native back; saving closes without asking.
  await page.locator('#qr-manager .qr-entry-row[data-qr-entry="2"]').getByRole('button', {name: '编辑'}).click();
  await page.locator('#qr-edit-message').fill('/echo 未保存改动');
  for (const dismiss of ['cancel', 'close', 'overlay', 'back']) {
    if (dismiss === 'cancel') await page.locator('#qr-entry-modal .modal-ft .btn.text').click();
    else if (dismiss === 'close') await page.locator('#qr-entry-modal .modal-close').click();
    else if (dismiss === 'overlay') await page.evaluate(() => $('qr-entry-modal').dispatchEvent(new MouseEvent('click', {bubbles: true})));
    else await page.evaluate(() => handleNativeBack());
    await page.locator('#app-prompt-title', {hasText: '放弃未保存的修改'}).waitFor();
    if (dismiss !== 'back') {
      await page.evaluate(() => resolveAppPrompt(false));
      assert.strictEqual(await page.locator('#qr-entry-modal').evaluate(n => n.classList.contains('open')), true, dismiss + ' cancel must keep editor open');
    } else {
      await page.locator('#app-prompt-ok').click();
      await page.waitForFunction(() => !$('qr-entry-modal').classList.contains('open'));
    }
  }
  assert.strictEqual(await page.evaluate(() => qrEntryById(qrFindSet('生命周期'), 2).message), '/setglobalvar key=clicked 2',
    'discarding unsaved entry edits must leave stored entry unchanged');

  // While entry A is saving, dismissal and opening entry B are blocked, and form fields were snapshotted before commit.
  const saveRace = await page.evaluate(async () => {
    qrManagerEdit('生命周期', '2');
    $('qr-edit-label').value = '快照标签';
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const realSave = saveData;
    let entered = false;
    window.saveData = async (...args) => {
      entered = true;
      await gate;
      return realSave(...args);
    };
    const saving = qrManagerSaveEdit('生命周期', '2');
    while (!entered) await new Promise(resolve => setTimeout(resolve, 0));
    const during = {
      inFlight: modalSaveInFlight('qr-entry-modal'),
      closeBlocked: closeModal('qr-entry-modal') === false,
      formLocked: !!$('qr-edit-label').closest('[inert]'),
      dismissKeptOpen: (dismissModalLayer('qr-entry-modal'), $('qr-entry-modal').classList.contains('open')),
    };
    qrManagerEdit('生命周期', '1');
    during.openBBlocked = $('qr-edit-label').value === '快照标签';
    $('qr-edit-label').value = '排队后篡改';
    release();
    try { await saving; } finally { window.saveData = realSave; }
    return {
      during,
      savedLabel: qrEntryById(qrFindSet('生命周期'), 2).label,
      closed: !$('qr-entry-modal').classList.contains('open'),
      otherLabel: qrEntryById(qrFindSet('生命周期'), 1).label,
    };
  });
  assert.deepStrictEqual(saveRace, {
    during: {inFlight: true, closeBlocked: true, formLocked: true, dismissKeptOpen: true, openBBlocked: true},
    savedLabel: '快照标签',
    closed: true,
    otherLabel: '重复',
  }, 'entry save must snapshot form values upfront and guard the modal while in flight');
  await page.evaluate(() => qrCommit(['meta'], () => { qrEntryById(qrFindSet('生命周期'), 2).label = '第二条'; }));

  await page.locator('#qr-manager .qr-entry-row[data-qr-entry="2"] button').nth(2).click();
  await page.locator('#app-prompt-ok').click();
  await page.waitForFunction(() => qrFindSet('生命周期').qrList.length === 1);
  await page.evaluate(() => _qrCommitChain);
  await page.waitForFunction(() => document.querySelectorAll('#qr-manager .qr-entry-row').length === 1
    && !document.querySelector('#qr-manager .qr-entry-row[data-qr-entry="2"]'));
  assert.deepStrictEqual(await page.evaluate(() => qrFindSet('生命周期').qrList.map(item => item.id)), [1],
    'duplicate-label deletion must target the selected item id');

  await page.evaluate(async () => {
    const set = qrNormalizeSet({name: '自动队列', qrList: [
      {id: 1, label: '先执行', message: '/delay 100 | /setglobalvar key=queue first', executeOnAi: true},
      {id: 2, label: '后执行', message: '/getglobalvar key=queue | /setglobalvar key=observed {{pipe}}', executeOnAi: true},
    ]});
    await qrUpsertSet(set, true);
    await qrPerformAuto('executeOnAi');
  });
  assert.strictEqual(await page.evaluate(() => D.settings.stscript.globalVars.observed), 'first',
    'automatic entries must run serially and observe earlier writes');

  await page.evaluate(async () => {
    await qrUpsertSet(qrNormalizeSet({name: '可停止', qrList: [
      {id: 1, label: '迟到写入', message: '/delay 4000 | /setglobalvar key=afterStop leaked', executeOnAi: true},
    ]}), true);
    window.__quickReplyPending = qrPerformAuto('executeOnAi').then(() => false, error => qrIsAbortError(error));
  });
  await page.waitForFunction(() => _qrRun && _qrRun.set === '可停止');
  await page.locator('#qr-manager').getByRole('button', {name: '停止脚本'}).click();
  assert.strictEqual(await page.evaluate(() => window.__quickReplyPending), true, 'stop must propagate cancellation to the auto-execution caller');
  assert.strictEqual(await page.evaluate(() => D.settings.stscript.globalVars.afterStop), undefined,
    'stopping the running automatic entry must prevent its delayed write');
  assert.strictEqual(await page.evaluate(async () => {
    const set = qrNormalizeSet({name: '停止后恢复', qrList: [
      {id: 1, label: '继续运行', message: '/setglobalvar key=recovered yes | /pass resumed'},
    ]});
    await qrUpsertSet(set, false);
    return await qrExecuteEntry(qrFindSet(set.name), set.qrList[0], {});
  }), 'resumed', 'stopping a run must leave the queue ready for the next entry');
  assert.strictEqual(await page.evaluate(() => D.settings.stscript.globalVars.recovered), 'yes');

  // An entry that ends itself with /abort keeps what it set and leaves the rest of the round alone.
  assert.deepStrictEqual(await page.evaluate(async () => {
    const set = qrFindSet('自动队列'), before = set.qrList;
    qrState().globalSetNames = ['自动队列'];
    set.qrList = [
      {id: 1, label: '守卫', message: '/setglobalvar key=guard 1 | /abort', executeOnAi: true},
      {id: 2, label: '计数', message: '/setglobalvar key=turn 1', executeOnAi: true},
    ];
    await qrPerformAuto('executeOnAi');
    set.qrList = before;
    qrState().globalSetNames = ['生命周期', '自动队列', '可停止'];
    const stored = (await YeyuRepository.readAll()).data.settings.stscript.globalVars;
    return [stored.guard, stored.turn];
  }), ['1', '1']);

  // Two buttons tapped in a row share one run: leaving the chat after the first ended still stops the second.
  assert.deepStrictEqual(await page.evaluate(async () => {
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const char = getChar().id, set = {name: '连点'};
    const first = qrExecuteEntry(set, {id: 1, label: '先', message: '/delay 200'}, {});
    await pause(50);
    const second = qrExecuteEntry(set, {id: 2, label: '后', message: '/delay 60000 | /sys 迟到'}, {}).catch(() => 'stopped');
    await first;
    const shown = _qrRun && _qrRun.label;
    await selectCharacter('quick-reply-other');
    const result = [shown, await second, getActiveSession('quick-reply-other').msgs.length];
    // A script that opens a conversation itself goes on in that one.
    await qrExecuteEntry(set, {id: 3, label: '导航', message: '/newchat | /sys 新对话'}, {});
    const box = D.chats['quick-reply-other'];
    result.push(box.sessions[0].msgs.length, box.sessions.at(-1).msgs.at(-1).content);
    await selectCharacter(char);
    return result;
  }), ['后', 'stopped', 0, 0, '新对话']);

  // A script that opens a Risu character ends there with one notice: nothing after it touches that chat.
  assert.deepStrictEqual(await page.evaluate(async () => {
    const char = getChar().id, risu = parseCard({name: 'Risu 角色', first_mes: 'opening', extensions: {risuai: {}}});
    risu.id = 'quick-reply-risu';
    const session = Object.assign(createBlankSession('Risu', 'quick-reply-risu-session'), {greetingChosen: true});
    session.msgs = [{role: 'user', seq: 1, content: '保留'}]; session.nextMessageSeq = 2;
    D.characters.push(risu); D.chats[risu.id] = {activeSid: session.id, sessions: [session]};
    await saveData(['characters', 'sessions'], {urgent: true});
    const notices = [], show = toast, input = document.getElementById('send_textarea'), results = [];
    window.toast = function (text, kind) { notices.push([text, kind]); return show.apply(this, arguments); };
    const script = '/setglobalvar key=beforeRisu 1 | /go Risu 角色 | /cut 0 | /send 泄漏 | /setglobalvar key=afterRisu 1';
    try {
      input.value = script;
      await executeStscriptFromChat(script);
      results.push(input.value, D.currentCharId, session.msgs.map(row => row.content), session.stscriptVars === undefined);
      await selectCharacter(char);
      // The same from an automatic entry inside a run, whose controller is only a part of it.
      const set = qrFindSet('自动队列'), before = set.qrList;
      set.qrList = [{id: 1, label: '自动导航', message: '/go Risu 角色 | /send 泄漏', executeOnAi: true}];
      await qrRunTop(() => qrPerformAuto('executeOnAi'));
      set.qrList = before;
      results.push(session.msgs.length, notices);
    } finally { window.toast = show; input.value = ''; }
    await selectCharacter(char);
    D.characters = D.characters.filter(row => row !== risu); delete D.chats[risu.id];
    await saveData(['characters', 'sessions'], {urgent: true});
    const globals = D.settings.stscript.globalVars;
    return results.concat(globals.beforeRisu, globals.afterRisu === undefined);
  }), ['', 'quick-reply-risu', ['保留'], true, 1, Array(2).fill(['Risu 角色不运行 STScript，脚本到此结束', 'info']), '1', true]);

  // A command whose target came out empty changes nothing.
  assert.deepStrictEqual(await page.evaluate(async () => {
    const session = getActiveSession(getChar().id), set = {name: '空参数'}, characters = D.characters.length;
    const run = message => qrExecuteEntry(set, {id: 1, label: '空', message}, {});
    const before = JSON.stringify(session.msgs), results = [];
    for (const message of ['/cut', '/getvar unset | /cut', '/cut {{getvar::unset}}', '/char-delete silent=true char={{getvar::unset}}',
      '/persona-delete silent=true persona={{getvar::unset}}', '/delswipe {{getvar::unset}}'])
      results.push(await run(message));
    return [results, JSON.stringify(session.msgs) === before, D.characters.length === characters];
  }), [['', '', '', 'false', 'false', ''], true, true]);

  // Scripts that end together still have their variables saved before the run is over, and a failure is told.
  assert.deepStrictEqual(await page.evaluate(async () => {
    const set = {name: '同时结束'}, session = getActiveSession(getChar().id);
    const together = async name => {
      let release;
      const gate = new Promise(resolve => { release = resolve; }), delay = window.stscriptDelay;
      window.stscriptDelay = () => gate;
      try {
        const start = id => qrExecuteEntry(set, {id, label: String(id), message: `/delay 1 | /setvar key=${name}${id} ${id}`}, {});
        const runs = [start(1)];
        while (!_qrTop) await new Promise(resolve => setTimeout(resolve, 0));
        runs.push(start(2));
        await new Promise(resolve => setTimeout(resolve, 50));
        release();
        await Promise.all(runs);
        await qrAwaitIdle();
      } finally { window.stscriptDelay = delay; }
    };
    await together('both');
    const disk = (await YeyuRepository.readAll()).data.chats[getChar().id].sessions.find(row => row.id === session.id).stscriptVars;
    const saved = [disk.both1, disk.both2, _stscriptVarDirty];
    const save = saveData, show = toast, notices = [];
    window.saveData = async () => { throw new Error('写不进去'); };
    window.toast = text => notices.push(text);
    try { await together('lost'); } finally { window.saveData = save; window.toast = show; }
    const lost = Object.keys(session.stscriptVars).filter(key => key.startsWith('lost')).length;
    delete session.stscriptVars;
    await saveData('sessions', {urgent: true});
    return saved.concat(lost, notices, _qrTop);
  }), ['1', '2', null, 0, '脚本变量保存失败：写不进去', null]);

  // Stopping the run closes the input dialog of an automatic entry inside it, as a stop and not as a failure.
  const stopped = page.evaluate(async () => {
    const set = qrFindSet('自动队列'), before = set.qrList, show = toast, notices = [];
    set.qrList = [{id: 1, label: '询问', message: '/input 请输入内容 | /setglobalvar key=afterInput 1', executeOnAi: true}];
    window.toast = text => notices.push(text);
    try { await qrRunTop(() => qrPerformAuto('executeOnAi')); }
    finally { set.qrList = before; window.toast = show; }
    return [notices, D.settings.stscript.globalVars.afterInput === undefined, !!appPromptResolver];
  });
  await page.locator('#app-prompt-message', {hasText: '请输入内容'}).waitFor();
  await page.evaluate(() => stopStscriptRun());
  assert.deepStrictEqual(await stopped, [['已由你停止'], true, false]);

  // A card listener awaited by a message an automatic entry sends may run Slash commands itself, and stopping
  // only that part of the run stops them.
  await page.waitForFunction(() => _cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready'
    && _cardScriptLibraryLive.frame.contentWindow.__quickReplyLibraryReady === true);
  assert.deepStrictEqual(await page.evaluate(async () => {
    const set = qrFindSet('自动队列'), before = set.qrList, session = getActiveSession(getChar().id), sent = session.msgs.length;
    const frame = _cardScriptLibraryLive.frame.contentWindow;
    frame.eval(`window.__sentTrace = [];
      window.__onSent = async () => {
        try { __sentTrace.push(await triggerSlash(window.__sentCommand)); } catch (error) { __sentTrace.push('stopped'); }
      };
      eventOn(tavern_events.MESSAGE_SENT, window.__onSent);`);
    set.qrList = [{id: 1, label: '发送', message: '/send 测试', executeOnAi: true}];
    const limit = work => Promise.race([work, new Promise(resolve => setTimeout(() => resolve('hung'), 5000))]);
    const results = [];
    frame.__sentCommand = '/pass OK';
    results.push(await limit(qrRunTop(() => qrPerformAuto('executeOnAi')).then(() => 'done')));
    frame.__sentCommand = '/delay 60000';
    const stop = new AbortController();
    const outer = qrRunTop(async abort => {
      await qrPerformAuto('executeOnAi', {signal: stop.signal}).catch(() => {});
      return abort.signal.aborted;
    });
    while (!_cardFrontendEventRuns.size) await new Promise(resolve => setTimeout(resolve, 0));
    setTimeout(() => stop.abort(), 100);
    results.push(await limit(outer), await limit(qrAwaitIdle().then(() => 'idle')), frame.__sentTrace);
    frame.eval('eventRemoveListener(tavern_events.MESSAGE_SENT, window.__onSent)');
    set.qrList = before;
    session.msgs.splice(sent);
    await saveData('sessions', {urgent: true});
    renderChat();
    return results;
  }), ['done', false, 'idle', ['OK', 'stopped']]);

  // A slash script started directly from a card frontend (with _qrAbort active but _qrRun null) must still expose
  // both stop controls (#send_but and #qr-run-row) and clear them once stopped.
  const cardFrontendStop = await page.evaluate(async () => {
    const frame = _cardScriptLibraryLive.frame.contentWindow;
    const running = frame.eval("triggerSlash('/delay 5000')").catch(() => 'stopped');
    while (!_qrAbort) await new Promise(resolve => setTimeout(resolve, 0));
    const active = {
      hasLabel: !!_qrRun,
      barVisible: !$('stscript-run-status').hidden,
      rowVisible: !$('qr-run-row').hidden,
      sendStopMode: $('send_but').classList.contains('stop-mode'),
    };
    $('send_but').click();
    const outcome = await running;
    await qrAwaitIdle();
    const idle = {
      barHidden: $('stscript-run-status').hidden,
      rowHidden: $('qr-run-row').hidden,
      sendStopMode: $('send_but').classList.contains('stop-mode'),
    };
    return {active, outcome, idle};
  });
  assert.deepStrictEqual(cardFrontendStop, {
    active: {hasLabel: false, barVisible: true, rowVisible: true, sendStopMode: true},
    outcome: 'stopped',
    idle: {barHidden: true, rowHidden: true, sendStopMode: false},
  }, 'card-frontend slash runs must show and clear both manual stop controls without _qrRun');

  // Changing a set redraws the manager without losing what is typed in the open entry, and a name in use is
  // only taken over after asking.
  await page.locator('#qr-manager .qr-set-row', {hasText: '生命周期'}).click();
  await page.locator('#qr-manager .qr-entry-row[data-qr-entry="1"]').getByRole('button', {name: '编辑'}).click();
  await page.locator('#qr-edit-message').fill('/echo 未保存');
  await page.evaluate(() => qrManagerBind('chat', true));
  assert.strictEqual(await page.locator('#qr-edit-message').inputValue(), '/echo 未保存');
  await page.evaluate(() => { window.__createSet = qrManagerCreate(); });
  await page.locator('#app-prompt-input').fill('生命周期');
  await page.locator('#app-prompt-ok').click();
  await page.locator('#app-prompt-title', {hasText: '覆盖集合'}).waitFor();
  await page.evaluate(async () => { resolveAppPrompt(false); await window.__createSet; });
  assert.strictEqual(await page.evaluate(() => qrFindSet('生命周期').qrList.length), 1);

  await page.waitForFunction(() => _cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready'
    && _cardScriptLibraryLive.frame.contentWindow.__quickReplyLibraryReady === true);
  const persistenceEvidence = await page.evaluate(async () => {
    const check = window.assert;
    const char = getChar(), session = getActiveSession(char.id), box = D.chats[char.id];
    const set = qrFindSet('生命周期');
    const run = message => qrExecuteEntry(set, {id: 99, label: 'Persistence Probe', message}, {});
    await run('/setvar key=keep 1');
    await flushPendingSave();
    const messagesBefore = JSON.stringify(session.msgs);

    // Both real storage boundaries must fail: the library alone can fall back to the recovery snapshot.
    async function rejectSessionSave(work) {
      const persistedBefore = (await YeyuRepository.readAll()).data;
      const {library} = window.YeyuTavern, {commit} = library, originalSetItem = Storage.prototype.setItem;
      let primaryFailures = 0, recoveryFailures = 0;
      try {
        library.commit = async changes => {
          if (changes.some(row => row.op === 'put' && row.store === 'sessions')) {
            primaryFailures++;
            throw new DOMException('lifecycle library storage failure', 'QuotaExceededError');
          }
          return commit(changes);
        };
        Storage.prototype.setItem = function(key) {
          if (key === FALLBACK_KEY) {
            recoveryFailures++;
            throw new DOMException('lifecycle recovery snapshot failure', 'QuotaExceededError');
          }
          return originalSetItem.apply(this, arguments);
        };
        await check.rejects(work, /本地存储写入失败/);
      } finally {
        library.commit = commit;
        Storage.prototype.setItem = originalSetItem;
      }
      check.ok(primaryFailures > 0 && recoveryFailures > 0, 'both storage faults must be exercised');
      check.deepStrictEqual((await YeyuRepository.readAll()).data, persistedBefore, 'failed save must leave all persisted master data intact');
      check.ok(D.chats[char.id] === box && getActiveSession(char.id) === session, 'failed save must preserve the active session owner');
      check.strictEqual(JSON.stringify(session.msgs), messagesBefore, 'failed save must preserve existing messages');
      return {primaryFailures, recoveryFailures};
    }
    const variables = await rejectSessionSave(() => run('/setvar key=lost 9'));
    check.strictEqual(session.stscriptVars.keep, '1', 'failed variable save must preserve committed variables');
    check.ok(!Object.prototype.hasOwnProperty.call(session.stscriptVars, 'lost'), 'failed variable save must undo the new variable');

    const bindingsBefore = structuredClone(session.quickReply);
    const binding = await rejectSessionSave(() => qrBind('chat', '停止后恢复', true));
    check.deepStrictEqual(session.quickReply, bindingsBefore, 'failed chat binding must restore all previous bindings');

    // The resident library refresh reads every message's variables for its SillyTavern.chat.
    // Arm the fault only after the sessions commit completes, so the variable really reaches storage first.
    const message = session.msgs[0];
    check.ok(message, 'the library refresh needs an existing message to project');
    message.yeyuMvu = {version: 1, activeIndex: 0, candidates: [{variables: {refreshFaultProbe: true}}]};
    await saveData('sessions', {urgent: true});
    const committedBefore = (await YeyuRepository.readAll()).data;
    const {library} = window.YeyuTavern, {commit} = library, originalView = hostWriteMessageDataView;
    let committed = false, refreshFailures = 0;
    try {
      library.commit = async changes => {
        await commit(changes);
        if (changes.some(row => row.op === 'put' && row.store === 'sessions')) committed = true;
      };
      hostWriteMessageDataView = function() {
        const data = originalView.apply(this, arguments);
        if (committed && data.refreshFaultProbe === true) {
          refreshFailures++;
          throw new DOMException('lifecycle context refresh failure', 'DataCloneError');
        }
        return data;
      };
      await check.rejects(() => run('/setvar key=saved yes'), /lifecycle context refresh failure/);
    } finally {
      library.commit = commit;
      hostWriteMessageDataView = originalView;
    }
    check.ok(committed && refreshFailures === 1, 'refresh fault must occur once after a real sessions commit');
    check.deepStrictEqual(session.stscriptVars, {keep: '1', saved: 'yes'}, 'refresh failure must retain committed variables');
    committedBefore.chats[char.id].sessions.find(row => row.id === session.id).stscriptVars.saved = 'yes';
    check.deepStrictEqual((await YeyuRepository.readAll()).data, committedBefore, 'refresh failure must retain the persisted write and all previous data');
    return {variables, binding, committed, refreshFailures};
  });

  await page.evaluate(() => flushPendingSave());
  await page.reload({waitUntil: 'load'});
  await waitForAppReady(page);
  assert.deepStrictEqual(await page.evaluate(() => ({
    setNames: D.settings.quickReply.sets.map(set => set.name),
    entry: qrFindSet('生命周期').qrList.map(item => [item.id, item.label]),
    globalBinding: D.settings.quickReply.globalSetNames,
    chatBinding: qrChatConfig().setNames,
    characterBinding: D.settings.quickReply.characterLinks['quick-reply-lifecycle'],
    observed: D.settings.stscript.globalVars.observed,
    variables: getActiveSession(getChar().id).stscriptVars,
  })), {
    setNames: ['生命周期', '自动队列', '可停止', '停止后恢复'],
    entry: [[1, '重复']],
    globalBinding: ['生命周期', '自动队列', '可停止'],
    chatBinding: ['生命周期'],
    characterBinding: ['生命周期'],
    observed: 'first',
    variables: {keep: '1', saved: 'yes'},
  });
  assert.deepStrictEqual(pageErrors, []);
  console.log('quick reply lifecycle browser tests passed: ' + JSON.stringify(persistenceEvidence));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
