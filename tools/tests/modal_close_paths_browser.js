'use strict';

// Every way out of a dialog (its close button, Escape, the overlay, the native back key) must leave its
// owner's state the same way, and a dialog whose task is still running must stay open on all of them.
const assert = require('assert');
const path = require('path');
const {listenOnBrowserSafePort, loadPlaywright, createAssetServer} = require('./source');
const {capturePageDiagnostics} = require('./helpers/page-diagnostics');
const {waitForAppReady} = require('./helpers/app-ready');

const root = path.resolve(__dirname, '../..');
let browser;
let server;

(async () => {
  server = createAssetServer(path.join(root, 'app/src/main/assets'));
  const port = await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const {pageErrors} = capturePageDiagnostics(page, {captureConsole: false});
  await page.goto(`http://127.0.0.1:${port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page, {timeout: 15000});

  const result = await page.evaluate(async () => {
    saveData = async () => {};
    toast = () => {};
    const char = parseCard({name: '关闭路径角色', description: '合成', first_mes: '开场', creator_notes: '作者注记'});
    char.id = 'modal-close-char';
    const sess = createBlankSession('关闭路径会话', 'modal-close-session');
    sess.greetingChosen = true;
    D.characters = [char];
    D.currentCharId = char.id;
    D.chats = {[char.id]: {sessions: [sess], activeSid: sess.id}};
    renderChat();

    const tick = () => new Promise(resolve => setTimeout(resolve, 0));
    const isOpen = id => !!document.getElementById(id)?.classList.contains('open');
    function dismiss(id, how) {
      if (how === 'esc') document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
      else if (how === 'overlay') document.getElementById(id).dispatchEvent(new MouseEvent('click', {bubbles: true}));
      else if (how === 'back') handleNativeBack();
      else document.querySelector('#' + id + ' .modal-close').click();
    }
    function spy(name) {
      const real = window[name], calls = [];
      window[name] = function () {
        calls.push(Array.from(arguments));
        return real.apply(this, arguments);
      };
      calls.restore = () => { window[name] = real; };
      return calls;
    }
    const dismissPaths = ['esc', 'overlay', 'back'];
    const paths = ['button', ...dismissPaths];
    const out = {};

    // Speech settings: every exit stops playback and drops the per-character editor.
    const speechStops = spy('stopSpeech');
    out.speech = [];
    for (const how of paths) {
      openSpeechSettings();
      const before = speechStops.length;
      dismiss('speech-settings-modal', how);
      out.speech.push({how, open: isOpen('speech-settings-modal'), editor: _speechEditor, stops: speechStops.length - before});
    }
    speechStops.restore();

    // Confirmations and inputs: every exit cancels the pending answer and resets the danger tone.
    out.prompt = [];
    for (const how of dismissPaths) {
      const confirm = appConfirm('删除这个？', '确认', '删除', {danger: true, alternative: '另一个'});
      dismiss('app-prompt-modal', how);
      const confirmed = await confirm;
      const input = appInput('输入', '默认');
      dismiss('app-prompt-modal', how);
      const typed = await input;
      out.prompt.push({how, confirmed, typed, danger: appPromptDanger, alternative: appPromptAlternative, open: isOpen('app-prompt-modal')});
    }

    // Script dialogs: dismissal resolves null and removes the dialog without leaving the chat page.
    out.scriptDialog = [];
    for (const how of paths) {
      const answer = scriptDialog('脚本对话框', '内容', [{label: '确定', value: true}]);
      await tick();
      const id = document.querySelector('.modal-overlay.open .script-dialog').closest('.modal-overlay').id;
      dismiss(id, how);
      out.scriptDialog.push({how, value: await answer, removed: !document.getElementById(id), page: currentAppPage()});
    }

    // Running tasks hold their dialog open; while one runs, Escape and back are held whatever is on top.
    function blockedCase(id, start, stop) {
      start();
      openModal(id);
      const rows = [];
      for (const how of dismissPaths) {
        dismiss(id, how);
        rows.push({how, open: isOpen(id)});
      }
      const closeResult = closeModal(id);
      openModal('speech-settings-modal');
      document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
      const topAfterEsc = isOpen('speech-settings-modal');
      handleNativeBack();
      const topAfterBack = isOpen('speech-settings-modal');
      hideModalSurface('speech-settings-modal');
      stop();
      const closedAfter = closeModal(id);
      return {rows, closeResult, topAfterEsc, topAfterBack, closedAfter, open: isOpen(id)};
    }
    out.memoryProgress = blockedCase('memory-progress-modal', () => { _memoryJobActive = true; }, () => { _memoryJobActive = false; });
    out.importProgress = blockedCase('import-progress-modal', () => { _importProgressActive = true; }, () => { _importProgressActive = false; });
    let notesSettled = null;
    out.creatorNotes = blockedCase(
      'creator-notes-modal',
      () => { showCreatorNotesBeforeChat(char).then(value => { notesSettled = value; }); },
      () => { const resolve = creatorNotesResolver; creatorNotesResolver = null; resolve(false); }
    );
    await tick();
    out.creatorNotes.settled = notesSettled;

    // Confirming a memory batch keeps only its own dialog open; it does not hold Escape for a dialog above it.
    _pendingMemoryReview = {marker: true};
    openModal('memory-review-modal');
    _memoryReviewConfirming = true;
    dismiss('memory-review-modal', 'esc');
    const reviewOpenWhileConfirming = isOpen('memory-review-modal');
    const reviewCloseWhileConfirming = closeModal('memory-review-modal');
    const confirmAbove = appConfirm('上层确认', '确认');
    dismiss('app-prompt-modal', 'esc');
    const confirmAboveResult = await confirmAbove;
    _memoryReviewConfirming = false;
    const keptWhileConfirming = !!_pendingMemoryReview;
    out.memoryReview = {reviewOpenWhileConfirming, reviewCloseWhileConfirming, confirmAboveResult, keptWhileConfirming, paths: []};
    for (const how of dismissPaths) {
      _pendingMemoryReview = {marker: true};
      openModal('memory-review-modal');
      dismiss('memory-review-modal', how);
      out.memoryReview.paths.push({how, open: isOpen('memory-review-modal'), pending: _pendingMemoryReview});
    }

    // The import dialog drops what was waiting to be imported on every exit.
    out.importModal = [];
    for (const how of paths) {
      openModal('import-modal');
      pending = [parseCard({name: '待导入', first_mes: 'x'})];
      dismiss('import-modal', how);
      out.importModal.push({how, open: isOpen('import-modal'), pending: pending.length});
    }

    // A new prompt entry that was never saved does not outlive its editor.
    out.promptEntry = [];
    for (const how of dismissPaths) {
      _completionPresetPromptPending = {identifier: 'pending'};
      openModal('prompt-entry-modal');
      dismiss('prompt-entry-modal', how);
      out.promptEntry.push({how, open: isOpen('prompt-entry-modal'), pending: _completionPresetPromptPending});
    }

    // The world book dialog resets its view only after it has been hidden.
    const resets = [];
    const realReset = resetWBModalView;
    resetWBModalView = function () { resets.push(isOpen('wb-modal')); return realReset.apply(this, arguments); };
    out.wb = [];
    for (const how of dismissPaths) {
      openModal('wb-modal');
      const before = resets.length;
      dismiss('wb-modal', how);
      out.wb.push({how, open: isOpen('wb-modal'), resets: resets.slice(before)});
    }
    resetWBModalView = realReset;

    // Dialogs whose owner closes them itself.
    const wheelCloses = spy('closeWheelSchemeSpin');
    out.wheel = [];
    for (const how of dismissPaths) {
      openModal('wheel-scheme-spin-modal');
      const before = wheelCloses.length;
      dismiss('wheel-scheme-spin-modal', how);
      out.wheel.push({how, open: isOpen('wheel-scheme-spin-modal'), closes: wheelCloses.length - before});
    }
    wheelCloses.restore();
    const libraryCloses = spy('closeCurrentCardScriptLibrary');
    closeModal('yeyu-script-library-panel');
    out.libraryCloses = libraryCloses.length;
    libraryCloses.restore();
    const mergeCancels = spy('cancelBranchMergePreview');
    out.branchMerge = [];
    for (const how of dismissPaths) {
      showModalSurface('branch-merge-modal');
      const before = mergeCancels.length;
      dismiss('branch-merge-modal', how);
      out.branchMerge.push({how, cancels: mergeCancels.length - before});
      hideModalSurface('branch-merge-modal');
    }
    mergeCancels.restore();

    // Settings page: its cancel discards the draft; back and Escape only leave the page and keep it.
    const discards = spy('discardProviderDraft');
    out.settings = {};
    switchAppPage('settings');
    closeModal('settings-modal');
    out.settings.cancel = {page: currentAppPage(), discards: discards.length, loaded: document.getElementById('settings-modal').dataset.loaded || ''};
    for (const how of ['esc', 'back']) {
      switchAppPage('settings');
      const before = discards.length;
      if (how === 'esc') document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
      else handleNativeBack();
      out.settings[how] = {page: currentAppPage(), discards: discards.length - before, loaded: document.getElementById('settings-modal').dataset.loaded || ''};
    }
    discards.restore();
    return out;
  });

  result.speech.forEach(row => assert.deepStrictEqual(row, {how: row.how, open: false, editor: null, stops: 1}, '语音设置每条关闭路径都要停止朗读并丢弃编辑器：' + row.how));
  result.prompt.forEach(row => assert.deepStrictEqual(row, {how: row.how, confirmed: false, typed: null, danger: false, alternative: '', open: false}, '确认框与输入框每条关闭路径都按取消处理并重置危险样式：' + row.how));
  result.scriptDialog.forEach(row => assert.deepStrictEqual(row, {how: row.how, value: null, removed: true, page: 'chat'}, '脚本对话框关闭得到 null 并移除自身：' + row.how));
  for (const key of ['memoryProgress', 'importProgress', 'creatorNotes']) {
    const row = result[key];
    assert.ok(row.rows.every(item => item.open), key + ' 任务进行中时 Esc、遮罩和返回键都不能关闭：' + JSON.stringify(row.rows));
    assert.strictEqual(row.closeResult, false, key + ' 任务进行中 closeModal 必须拒绝');
    assert.strictEqual(row.topAfterEsc, true, key + ' 任务进行中 Esc 不得关闭最上层的其他弹窗');
    assert.strictEqual(row.topAfterBack, true, key + ' 任务进行中返回键不得关闭最上层的其他弹窗');
    assert.strictEqual(row.closedAfter, true, key + ' 任务结束后可以关闭');
    assert.strictEqual(row.open, false);
  }
  assert.strictEqual(result.creatorNotes.settled, false);
  assert.deepStrictEqual(
    {...result.memoryReview, paths: undefined},
    {reviewOpenWhileConfirming: true, reviewCloseWhileConfirming: false, confirmAboveResult: false, keptWhileConfirming: true, paths: undefined},
    '记忆批次确认中只拦住自身，不拦上层弹窗的 Esc'
  );
  result.memoryReview.paths.forEach(row => assert.deepStrictEqual(row, {how: row.how, open: false, pending: null}, '关闭记忆批次预览按丢弃处理：' + row.how));
  result.importModal.forEach(row => assert.deepStrictEqual(row, {how: row.how, open: false, pending: 0}, '关闭导入弹窗清空待导入：' + row.how));
  result.promptEntry.forEach(row => assert.deepStrictEqual(row, {how: row.how, open: false, pending: null}, '关闭提示词编辑清掉暂存条目：' + row.how));
  result.wb.forEach(row => assert.deepStrictEqual(row, {how: row.how, open: false, resets: [false]}, '世界书弹窗关闭后才重置视图：' + row.how));
  result.wheel.forEach(row => assert.deepStrictEqual(row, {how: row.how, open: false, closes: 1}, '转盘弹窗交给转盘自己关闭：' + row.how));
  assert.strictEqual(result.libraryCloses, 1, '脚本库面板交给卡片前端关闭');
  result.branchMerge.forEach(row => assert.strictEqual(row.cancels, 1, '支线合并预览的关闭按取消处理：' + row.how));
  assert.deepStrictEqual(result.settings.cancel, {page: 'chat', discards: 1, loaded: ''}, '设置页取消丢弃草稿并回到对话');
  for (const how of ['esc', 'back']) assert.deepStrictEqual(result.settings[how], {page: 'chat', discards: 0, loaded: 'true'}, '设置页按 ' + how + ' 离开保留草稿');
  assert.deepStrictEqual(pageErrors, []);
  console.log('modal close paths passed');
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
