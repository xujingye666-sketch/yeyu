'use strict';

// 侧栏先放当前对话在用的；世界书管理的关联字段、校验与保存；预设页开着时脚本改同一预设，两边的改动都留下。
const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {capturePageDiagnostics} = require('./helpers/page-diagnostics');
const {waitForAppReady} = require('./helpers/app-ready');

const assetsRoot = path.join(path.resolve(__dirname, '../..'), 'app/src/main/assets');
let browser;
let server;

(async () => {
  server = createAssetServer(assetsRoot);
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({viewport: {width: 411, height: 905}, hasTouch: true, isMobile: true});
  const {pageErrors, consoleErrors} = capturePageDiagnostics(page);
  page.setDefaultTimeout(8000);
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page);
  await page.evaluate(async () => {
    const char = (id, name, extra) => Object.assign({id, name, description: name + '的简介', tags: ['奇幻'], extensions: {}}, extra);
    D.characters = [char('a', '甲'), char('b', '乙', {favorite: true}), char('c', '丙')];
    D.currentCharId = 'c';
    D.chats = Object.fromEntries(['a', 'b', 'c'].map(id => {
      const session = Object.assign(createBlankSession('会话' + id, 's' + id), {greetingChosen: true});
      return [id, {sessions: [session], activeSid: session.id}];
    }));
    D.personas = [{id: 'p1', name: '默认人格', desc: '', boundCharIds: []}, {id: 'p2', name: '绑定人格', desc: '', boundCharIds: ['c']}];
    D.activePersonaId = 'p1';
    const book = (id, name, ids) => ({id, name, boundCharIds: ids, entries: [normalizeWBEntry({id: 'e' + id, name: name + '条目', keys: ['灯塔'], content: '正文'})]});
    D.worldBook.categories = [book('w1', '无关书', ['a']), book('w2', '全局书', []), book('w3', '角色书', ['c'])];
    D.worldBook.globalCategoryIds = ['w2'];
    const options = [1, 3].map((weight, index) => ({id: 'o' + index, label: '结果' + index, weight, note: '', stat_effects: []}));
    D.wheelSchemes = [{id: 'x', paletteColors: ['#A75B52', '#4A8D7B', '#9271AC'], document: {type: 'meme-auto-wheel-config', version: 1, title: '方案', description: '', start_wheel_id: 'w', stats: [],
      wheels: [{id: 'w', name: '起点', description: '', default_next_wheel_id: 'w', options}]}}];
    await saveData(['meta', 'characters', 'personas', 'worldbook', 'sessions', 'wheels']);
    updateChatUI();
    renderChat();
    renderWheelSchemeLibrary();
  });
  const names = selector => page.locator(selector).allTextContents();

  await page.locator('#mobile-menu').click();
  assert.deepStrictEqual(await names('#char-list .cname'), ['丙', '乙', '甲'], '当前角色在最前，其后收藏优先');
  assert.strictEqual(await page.locator('#char-list .is-lead .cmeta').textContent(), '会话c');
  await page.locator('#char-search').fill('甲');
  await page.waitForFunction(() => document.querySelectorAll('#char-list .char-item').length === 1);
  assert.strictEqual(await page.locator('#char-list .is-lead').count(), 0, '搜索时只列匹配的角色');
  await page.locator('#char-search').fill('');
  await page.waitForFunction(() => document.querySelectorAll('#char-list .char-item').length === 3);

  await page.locator('.sidebar-tabs [data-tab=personas]').click();
  assert.deepStrictEqual(await names('#persona-list :is(.char-list-label, .cname)'), ['当前对话在用', '绑定人格', '其他', '默认人格']);
  await page.locator('.sidebar-tabs [data-tab=wheels]').click();
  assert.match(await page.locator('.wheel-scheme-disc').evaluate(node => node.style.backgroundImage), /25%.*100%/, '缩影按结果的概率分格');
  await page.locator('.sidebar-tabs [data-tab=worldbook]').click();
  assert.deepStrictEqual(await names('#wb-sidebar-list :is(.char-list-label, .cname)'), ['当前对话在用', '全局书', '角色书', '其他', '无关书']);

  // 点哪本就展开哪本；进编辑器后标题、底栏跟着换。
  await page.locator('.wb-sidebar-category').filter({hasText: '角色书'}).click();
  assert.deepStrictEqual(await names('#wb-cat-list .wb-entry-name'), ['角色书条目']);
  const footer = () => page.locator('#wb-modal .modal-ft > button:visible').allTextContents();
  assert.deepStrictEqual(await footer(), ['清空世界书', '新建条目']);
  await page.locator('#wb-cat-list .wb-entry-main').click();
  assert.strictEqual(await page.locator('#wb-modal-title').textContent(), '编辑条目');
  assert.deepStrictEqual(await footer(), ['取消', '保存']);
  await page.evaluate(() => document.querySelectorAll('#wb-add details').forEach(node => { node.open = true; }));
  assert.strictEqual(await page.locator('#wb-depth').isVisible(), false, '不在聊天记录里就没有距离');
  await page.getByRole('radio', {name: '聊天记录中的指定位置'}).click();
  await page.locator('#wb-depth').fill('7');
  await page.locator('#wb-group').fill('天气');
  await page.locator('#wb-group-weight').fill('30');
  await page.getByRole('radio', {name: '常驻'}).click();
  await page.locator('#wb-modal .modal-ft > button:visible').last().click();
  await page.locator('#wb-add-status .status-line.ok').waitFor();
  assert.deepStrictEqual(await page.evaluate(() => {
    const entry = D.worldBook.categories[2].entries[0];
    return [entry.position, entry.depth, entry.group, entry.groupWeight];
  }), ['at_depth', 7, '天气', 30]);
  await page.locator('#wb-modal .modal-ft > button:visible').first().click();
  await page.locator('#wb-modal [data-wb-tab=settings]').click();

  // 藏着的字段填错了也要露出来说明；改对后能保存。
  assert.strictEqual(await page.locator('#wb-min-activations-depth-max').isVisible(), false);
  await page.evaluate(() => { $('wb-min-activations-depth-max').value = '-1'; });
  await page.locator('#wb-modal .modal-ft > button:visible').last().click();
  await page.locator('#wb-settings .field-error').waitFor();
  assert.strictEqual(await page.locator('#wb-min-activations-depth-max').isVisible(), true);
  await page.locator('#wb-min-activations-depth-max').fill('');
  // 没输完的数字不能当成留空存成不限。
  await page.locator('#wb-max-recursion-steps').pressSequentially('1e');
  await page.locator('#wb-modal .modal-ft > button:visible').last().click();
  await page.locator('#wb-settings .field-error').waitFor();
  await page.locator('#wb-max-recursion-steps').fill('');
  await page.locator('#wb-scan-depth').fill('12');
  await page.locator('#wb-modal .modal-ft > button:visible').last().click();
  await page.waitForFunction(() => D.worldBook.scan_depth === 12 && D.worldBook.max_recursion_steps === 0);

  // 分类设置：一项填错在弹窗内标错，不清空其他未保存改动；有改动关闭时提示，全对才保存并关闭。
  await page.evaluate(() => editWBCategorySettings('w3'));
  await page.locator('#wb-category-settings-modal.open').waitFor();
  await page.locator('#wb-category-settings-modal').getByRole('radiogroup', {name: '递归扫描'}).getByRole('radio', {name: '开启'}).click();
  await page.locator('#wb-category-scan-depth').fill('999');
  await page.locator('#wb-category-settings-save').click();
  await page.locator('#wb-category-settings-body .field-error').waitFor();
  assert.deepStrictEqual(await page.evaluate(() => ({
    open: $('wb-category-settings-modal').classList.contains('open'),
    invalid: $('wb-category-scan-depth').getAttribute('aria-invalid'),
    recursiveKept: $('wb-category-recursive').value,
    stored: D.worldBook.categories.find(row => row.id === 'w3').settings || null,
  })), {open: true, invalid: 'true', recursiveKept: 'true', stored: null}, '分类设置校验失败不得关闭弹窗或清空其他改动');
  await page.locator('#wb-category-settings-modal .modal-ft .btn.text').click();
  await page.locator('#app-prompt-title', {hasText: '放弃未保存的修改'}).waitFor();
  await page.evaluate(() => resolveAppPrompt(false));
  assert.strictEqual(await page.locator('#wb-category-settings-modal').evaluate(n => n.classList.contains('open')), true);
  await page.locator('#wb-category-scan-depth').fill('12');
  await page.locator('#wb-category-settings-save').click();
  await page.waitForFunction(() => !$('wb-category-settings-modal').classList.contains('open'));
  assert.deepStrictEqual(
    await page.evaluate(() => D.worldBook.categories.find(row => row.id === 'w3').settings),
    {scan_depth: 12, recursive: true},
    '分类设置改对后保存写入且不弹未保存确认'
  );
  await page.evaluate(() => closeModal('wb-modal'));

  // 会话自己指定的世界书也算在用；改会话名后卡面跟着变。
  assert.deepStrictEqual(await page.evaluate(() => {
    getActiveSession('c').tavernHelperChatLorebook = '无关书';
    getActiveSession('c').name = '新名字';
    renderSessions();
    renderSidebarLists();
    return [document.querySelector('#char-list .is-lead .cmeta').textContent, Array.from(document.querySelectorAll('#wb-sidebar-list .cname'), node => node.textContent)];
  }), ['新名字', ['无关书', '全局书', '角色书']]);

  // 预设页开着、还有没保存的改动时，脚本写了同一个预设：保存后两边都在。
  const presets = await page.evaluate(async () => {
    const raw = presetRawDefault();
    presetSettingsStore().chatCompletionPresets.push({name: '同改', preset: cloneData(raw)});
    switchAppPage('presets');
    completionPresetSyncDraftRows();
    pickPromptPreset('同改');
    $('pm-new-chat-prompt').value = '我改的';
    presetNamedRow('同改').preset.continue_nudge_prompt = '脚本改的';
    completionPresetSyncDraftRows('同改');
    const shown = $('pm-continue-nudge-prompt').value;
    // 写入没存成时只撤回脚本那部分，等待期间打的字留着。
    const before = presetNamedRow('同改').preset;
    presetNamedRow('同改').preset = Object.assign(cloneData(before), {continue_nudge_prompt: '没存成的'});
    const undo = completionPresetSyncDraftRows('同改');
    $('pm-new-chat-prompt').value += '，又加一句';
    presetNamedRow('同改').preset = before;
    undo();
    await savePromptManager();
    const saved = presetNamedRow('同改').preset;
    return [shown, saved.new_chat_prompt, saved.continue_nudge_prompt];
  });
  assert.deepStrictEqual(presets, ['脚本改的', '我改的，又加一句', '脚本改的']);

  assert.deepStrictEqual(pageErrors, []);
  assert.deepStrictEqual(consoleErrors, []);
  console.log('sidebar and world book passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) server.close();
});
