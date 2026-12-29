// Scripts a world book carries: asked about once, run from the book, and what they changed in the world book settings
// put back after the app was closed under them.
'use strict';

const assert = require('assert');
const path = require('path');
const {createAssetServer, loadPlaywright, listenOnBrowserSafePort} = require('./source');
const {capturePageDiagnostics} = require('./helpers/page-diagnostics');
const {waitForAppReady} = require('./helpers/app-ready');

const SCRIPT = `
insertOrAssignVariables({ran: true}, {type: 'script', script_id: getScriptId()});
window.parent.__bookScript = {name: getScriptName(), book: getScriptWorldbookName()};
if (!window.parent.localStorage.getItem('quiet')) setLorebookSettings({scan_depth: 2, recursive: true});
`;
const script = (id, content, more) => ({type: 'script', enabled: true, name: '脚本' + id, id, content, info: '', button: {enabled: true, buttons: []}, data: {}, ...more});
const BOOK = {
  name: '带脚本的书',
  entries: {
    0: {uid: 0, key: ['灯塔'], keysecondary: [], comment: '普通条目', content: '灯塔正文', order: 100, position: 0, disable: false},
    1000001: {
      uid: 1000001, key: [], keysecondary: [], comment: '酒馆助手绑定数据（勿删）', content: '不用管它', vectorized: true, order: 1000000, position: 0, disable: true, probability: 0,
      extra: {tavern_helper: {scripts: [script('main', SCRIPT), {type: 'folder', enabled: false, name: '关着的文件夹', id: 'off', scripts: [script('hidden', 'window.parent.__hiddenRan = true;')]}]}},
    },
  },
};

(async () => {
  const server = createAssetServer(path.resolve(__dirname, '../../app/src/main/assets'));
  const port = await listenOnBrowserSafePort(server);
  const browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  page.setDefaultTimeout(20000);
  const {pageErrors} = capturePageDiagnostics(page, {captureConsole: false});
  await page.goto(`http://127.0.0.1:${port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page);
  await page.evaluate(async () => {
    const char = parseCard({name: '没有脚本的卡', description: '测试', first_mes: '开场'});
    char.id = 'plain-card';
    D.characters = [char];
    D.currentCharId = char.id;
    D.chats = {[char.id]: {sessions: [{id: 'chat', msgs: [{seq: 1, role: 'assistant', content: '开场'}], nextMessageSeq: 2, greetingChosen: true, memoryStore: makeEmptyMemoryStore()}], activeSid: 'chat'}};
    Object.assign(D.worldBook, {scan_depth: 7, recursive: false});
    await saveData(['meta', 'characters', 'worldbook', 'sessions'], {urgent: true});
    renderChat();
  });

  // Importing the book makes it active, so the question comes; the answer is kept and nothing ran before it.
  const prompt = () => page.waitForFunction(() => $('app-prompt-modal').classList.contains('open') && $('app-prompt-title').textContent);
  await page.evaluate(async book => { importWBJSON(book, '测试'); await confirmWBImport(); }, BOOK);
  assert.ok(!(await page.evaluate(() => _lastImportReports.worldbook)).includes('识别但不应用'), '存放脚本的条目不算没生效的内容');
  await prompt();
  const asked = await page.evaluate(() => ({title: $('app-prompt-title').textContent, text: $('app-prompt-message').textContent, live: !!_cardScriptLibraryLive, stored: D.worldBook.categories[0].scriptAnswer}));
  assert.strictEqual(asked.title, '运行世界书里的脚本？');
  assert.match(asked.text, /「带脚本的书」带有 2 个脚本：脚本main、脚本hidden/);
  assert.deepStrictEqual([asked.live, asked.stored], [false, undefined], '用户回答前脚本不得运行');
  // A dialog that takes its place is no answer; the question comes back.
  await page.evaluate(() => { appConfirm('别的事', '别的确认'); });
  await page.evaluate(() => resolveAppPrompt(false));
  await page.waitForFunction(() => $('app-prompt-modal').classList.contains('open') && $('app-prompt-title').textContent === '运行世界书里的脚本？');
  assert.strictEqual(await page.evaluate(() => D.worldBook.categories[0].scriptAnswer), undefined);
  await page.evaluate(() => resolveAppPrompt(false));
  await page.waitForFunction(() => worldBookScriptAnswer(D.worldBook.categories[0]) === false && !_worldBookScriptAsk);
  assert.deepStrictEqual(await page.evaluate(() => [!!syncCardScriptLibrary(), worldBooksAwaitingScriptAnswer(getChar()).length, !!window.__bookScript]), [false, 0, false], '拒绝后不运行也不再问');

  // It can be switched on in the book's settings.
  await page.evaluate(() => { editWBCategorySettings(D.worldBook.categories[0].id); $('wb-category-scripts').value = 'true'; $('wb-category-settings-save').click(); });
  const running = () => page.waitForFunction(() => window.__bookScript && _cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready');
  await running();
  const settings = () => page.evaluate(() => [D.worldBook.scan_depth, D.worldBook.recursive]);
  assert.deepStrictEqual(await page.evaluate(() => [window.__bookScript, !!window.__hiddenRan]), [{name: '脚本main', book: '带脚本的书'}, false], '脚本知道自己在哪本书里，关着的文件夹不运行');
  assert.deepStrictEqual(await page.evaluate(() => {
    const entry = D.worldBook.categories[0].entries.find(row => row._raw && row._raw.extra);
    return [entry._raw.extra.tavern_helper.scripts[0].data, getAllWBEntries(getChar().id).filter(row => row.enabled !== false).map(row => row.content)];
  }), [{ran: true}, ['灯塔正文']], '脚本变量存回书里，绑定条目不生效');
  assert.deepStrictEqual(await settings(), [2, true]);

  // Closing the app gives the script no chance to put the settings back; the next start does it, once more before the
  // same script runs again.
  await page.evaluate(() => saveData('worldbook', {urgent: true}));
  await page.reload({waitUntil: 'load'});
  await waitForAppReady(page);
  await running();
  assert.deepStrictEqual(await page.evaluate(() => Object.entries(D.worldBook.scriptSettings).map(([key, change]) => [key, change.before, change.after])), [['scan_depth', 7, 2], ['recursive', false, true]], '再次改动时记住的仍是用户原来的设置');
  await page.evaluate(async () => {
    localStorage.setItem('quiet', '1');
    D.worldBook.scan_depth = 9; // The user's own change while the script runs.
    await saveData('worldbook', {urgent: true});
  });
  await page.reload({waitUntil: 'load'});
  await waitForAppReady(page);
  await running();
  assert.deepStrictEqual(await settings(), [9, false], '划掉应用后下次启动必须还原，用户自己改过的除外');
  assert.strictEqual(await page.evaluate(() => 'scriptSettings' in D.worldBook), false);

  // What a script leaves behind when it ends normally is meant to stay.
  await page.evaluate(() => { hostWriteSetLorebookSettings(_cardScriptLibraryLive, {scan_depth: 4}); });
  assert.strictEqual(await page.evaluate(() => D.worldBook.scriptSettings.scan_depth.before), 9);
  assert.deepStrictEqual(await page.evaluate(() => {
    // A library on its way out shares the page with the next one: each keeps its own records, and neither the next
    // library's setting nor the user's is put back by the one that leaves.
    const book = D.worldBook, saved = JSON.stringify([book.scan_depth, book.recursive, book.scriptSettings]);
    const old = {kind: 'library', token: 'old'}, next = {kind: 'library', token: 'next'};
    delete book.scriptSettings;
    Object.assign(book, {scan_depth: 7, recursive: false, include_names: true});
    hostWriteSetLorebookSettings(old, {scan_depth: 2, include_names: false});
    hostWriteSetLorebookSettings(next, {recursive: true});
    book.include_names = 'user';
    _cardFrontendRetiring.set('old', {live: old});
    hostWriteSetLorebookSettings(old, {scan_depth: 7, recursive: false, include_names: true});
    _cardFrontendRetiring.delete('old');
    hostWriteReleaseScriptSettings('old');
    const out = [book.scan_depth, book.recursive, book.include_names, Object.keys(book.scriptSettings), book.scriptSettings.recursive.before];
    delete book.include_names;
    [book.scan_depth, book.recursive, book.scriptSettings] = JSON.parse(saved);
    return out;
  }), [7, true, 'user', ['recursive'], false]);

  // Other code under an allowed book asks again, and nothing of it runs before the answer.
  await page.evaluate(async () => {
    window.__bookScript = null;
    const rows = await window.document.querySelector('.yeyu-script-library-frame').contentWindow.getWorldbook('带脚本的书');
    rows.find(row => row.extra).extra.tavern_helper.scripts[0].content += '\nwindow.parent.__changed = true;';
    await hostWriteCreateWorldbook('带脚本的书', rows, true, {});
  });
  await prompt();
  assert.deepStrictEqual(await page.evaluate(() => [!!_cardScriptLibraryLive, !!window.__changed]), [false, false], '书里的脚本被换掉后必须重新询问');
  await page.evaluate(() => resolveAppPrompt(true));
  await page.waitForFunction(() => window.__changed && _cardScriptLibraryLive.state === 'ready');
  // A switched-off script does not stand in for a running one with its id.
  assert.deepStrictEqual(await page.evaluate(() => {
    getChar().extensions = {tavern_helper: {scripts: [{type: 'script', id: 'main', name: '同名', enabled: false, content: 'x', button: {}, data: {}}]}};
    const found = [cardScriptLibraryScan(getChar()).active.map(row => row.worldbook), hostWriteFindScript(getChar(), 'main', '').worldbook];
    getChar().extensions = {};
    return found;
  }), [['带脚本的书'], '带脚本的书']);
  // A book a card script imports keeps its scripts and starts without an answer.
  assert.deepStrictEqual(await page.evaluate(async book => {
    const frame = document.querySelector('.yeyu-script-library-frame').contentWindow;
    await frame.importRawWorldbook('脚本导入的书', JSON.stringify(book));
    const made = D.worldBook.categories.find(row => row.name === '脚本导入的书');
    return [worldBookScriptNames(made), worldBookScriptAnswer(made)];
  }, BOOK), [['脚本main', '脚本hidden'], null]);
  await page.evaluate(() => { hostWriteSetLorebookSettings(_cardScriptLibraryLive, {scan_depth: 4}); });
  await page.evaluate(() => hostWriteRebindGlobalWorldbooks([]));
  await page.waitForFunction(() => !_cardScriptLibraryLive && !_cardFrontendRetiring.size);
  assert.deepStrictEqual(await page.evaluate(() => [D.worldBook.scan_depth, 'scriptSettings' in D.worldBook]), [4, false], '不再使用这本书时脚本停止，正常退场不回退它留下的设置');

  assert.deepStrictEqual(pageErrors, []);
  await browser.close();
  server.close();
})().catch(error => { console.error(String((error && error.stack) || error)); process.exit(1); });
