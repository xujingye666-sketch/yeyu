'use strict';
// Imported cards, world books and presets can carry values that once broke the page or a generation: world book
// keys, their Chinese alias maps and inclusion groups named like Object.prototype members, speakers named
// `constructor`, a null row in a preset's prompt order or an order without the global row, a non-string first_mes,
// and a null slot in the message list. Each now behaves like ordinary data.
const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {waitForAppReady} = require('./helpers/app-ready');

let browser, server;
(async () => {
  server = createAssetServer(path.resolve(__dirname, '../../app/src/main/assets'));
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  await waitForAppReady(page);

  const worldBook = await page.evaluate(() => {
    const char = {id: 'guard-char', name: 'Guard', description: '', personality: '', scenario: '', first_mes: '',
      mes_example: '', system_prompt: '', post_history_instructions: '', extensions: {}, regexScripts: []};
    D.characters = [char]; D.currentCharId = char.id; D.chats = {};
    const entry = (id, fields) => normalizeWBEntry(Object.assign({id, name: id, enabled: true, position: 'before_char'}, fields));
    D.worldBook = Object.assign(D.worldBook, {scan_depth: 20, token_budget: 0, recursive: false, globalCategoryIds: ['guard-book'],
      categories: [{id: 'guard-book', name: 'Guard book', settings: null, boundCharIds: null, entries: [
        entry('proto-key', {keys: ['constructor'], secondary_keys: ['toString'], selective: true, content: 'LORE_PROTO_KEY'}),
        entry('proto-alias', {keys: ['__proto__', 'hasOwnProperty'], content: 'LORE_PROTO_ALIAS'}),
        entry('proto-group-a', {keys: ['castle'], group: 'constructor', groupOverride: true, order: 200, content: 'LORE_GROUP_WINNER'}),
        entry('proto-group-b', {keys: ['castle'], group: 'constructor', order: 100, content: 'LORE_GROUP_LOSER'}),
      ]}]});
    const msgs = [{role: 'user', content: 'constructor toString __proto__ castle'}];
    const result = resolveWorldBook(msgs.map((row) => ({text: row.content})), char.id, {id: 'guard-session', msgs});
    return result.beforeCharItems.map((item) => item.content).sort();
  });
  assert.deepStrictEqual(worldBook, ['LORE_GROUP_WINNER', 'LORE_PROTO_ALIAS', 'LORE_PROTO_KEY'],
    '原型属性名的关键词、次关键词与包容组须正常激活，不得中断');

  // The same keys through import, the manager's index warm-up, localization write-back and the editor's alias
  // prune, both on live maps and after a JSON round trip turns them into plain objects again.
  const aliases = await page.evaluate(async () => {
    const PROTO = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'];
    const raw = JSON.parse(JSON.stringify({entries: {0: {uid: 0, comment: '', content: 'LORE', key: PROTO,
      keysecondary: ['valueOf', '__proto__'], selective: true}}}));
    const staged = stageStandaloneWorldBookImport(raw, 'proto-book.json');
    const audit = auditStandaloneWorldBookImportLocalization(_pendingWorldBookImports[0]);
    resetPendingWorldBookImport(true);
    // Committed imports keep alias rows keyed like prototype members, from a book file and from a card's book.
    const aliasedEntry = () => JSON.parse('{"name":"原型条目","keys":["__proto__","constructor"],"content":"LORE",' +
      '"extensions":{"yeyu":{"key_alias_map":{"__proto__":["原型"],"constructor":["构造"]}}}}');
    const committedBook = buildStandaloneWorldBookCategory(parseStandaloneWorldBookImportGroups({entries: [aliasedEntry()]})[0],
      'direct', []).category.entries[0];
    await commitPreparedCharacterCards([parseCard({name: '原型角色', character_book: {name: '原型卡书', entries: [aliasedEntry()]}})]);
    const cardEntry = D.worldBook.categories.find((row) => row.name === '原型卡书').entries[0];

    const entry = normalizeWBEntry({id: 'proto-loc', name: '原型条目', keys: PROTO, secondary_keys: ['valueOf', '__proto__'],
      selective: true, content: 'LORE'});
    const missing = {primary: missingEntryLocalizationTerms(entry, false), secondary: missingEntryLocalizationTerms(entry, true)};
    const cat = {id: 'proto-cat', name: 'Proto', entries: [entry]};
    const task = buildEntryTasks(cat, 'group', [entry], 'Proto')[0];
    const zh = {constructor: '构造', toString: '转文本', valueOf: '取值', hasOwnProperty: '自有属性', ['__proto__']: '原型'};
    applyEntryLocalizationTask(task, {terms: task.terms.map((term) => ({id: term.id, zh: zh[term.source]}))});
    const own = (map) => Object.keys(map).sort().map((key) => key + '=' + map[key].join('/'));
    const stored = JSON.parse(JSON.stringify(entry));

    D.worldBook.categories = [{id: 'proto-cat', name: '原型书', entries: [JSON.parse(JSON.stringify(normalizeWBEntry({
      id: 'proto-ready', keys: PROTO, keyAliasMap: JSON.parse('{"__proto__":["原型"],"constructor":["构造"]}')}))),
      normalizeWBEntry({id: 'proto-pending', keys: PROTO})]}];
    const warm = scheduleWBCategoryPrewarm(D.worldBook.categories[0]);
    for (let i = 0; i < 100 && !warm.ready; i++) await new Promise((resolve) => setTimeout(resolve, 20));

    const pruned = wbPruneKeyAliases(['原型', '构造', '自由'], JSON.parse('{"__proto__":["原型"],"constructor":["构造"]}'),
      ['__proto__', 'constructor'], ['__proto__']);
    return {
      staged, primaryMissing: audit.primaryMissing, missing,
      committed: {book: own(committedBook.keyAliasMap), card: own(cardEntry.keyAliasMap),
        needsWork: [committedBook, cardEntry].map((row) => entryLocalizationNeedsWork(row))},
      written: {primary: own(entry.keyAliasMap), secondary: own(entry.secondaryKeyAliasMap), status: entry.localizationStatus},
      storedNeedsWork: entryLocalizationNeedsWork(stored), reloaded: own(normalizeWBEntry(stored).keyAliasMap),
      warm: {ready: warm.ready, pending: warm.localizationPending},
      pruned: {aliases: pruned.aliases, map: own(pruned.map)},
    };
  });
  const protoRows = ['__proto__=原型', 'constructor=构造', 'hasOwnProperty=自有属性', 'toString=转文本', 'valueOf=取值'];
  assert.deepStrictEqual(aliases, {
    staged: 1, primaryMissing: 5,
    committed: {book: ['__proto__=原型', 'constructor=构造'], card: ['__proto__=原型', 'constructor=构造'], needsWork: [false, false]},
    missing: {primary: ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__'], secondary: ['valueOf', '__proto__']},
    written: {primary: protoRows, secondary: ['__proto__=原型', 'valueOf=取值'], status: 'complete'},
    storedNeedsWork: false, reloaded: protoRows,
    warm: {ready: true, pending: 1},
    pruned: {aliases: ['原型', '自由'], map: ['__proto__=原型']},
  }, '原型属性名的关键词须能导入、预热索引、回写与裁剪汉化别名，往返存储后仍按普通键读取');

  const participants = await page.evaluate(() => YeyuPure.extractParticipantRegistry({name: 'constructor',
    mes_example: '__proto__: "hi"\ntoString: "yo"\nconstructor: "hey"'}).map((row) => row.canonicalName).sort());
  assert.deepStrictEqual(participants, ['__proto__', 'constructor', 'toString'], '原型属性名的角色与说话人须正常登记');

  const preset = await page.evaluate(() => {
    const nullRow = completionPresetDefaultRaw();
    presetOrderRow(nullRow).order.splice(1, 0, null);
    D.settings.chatCompletionPresets = [{name: 'Null row', preset: nullRow}];
    D.settings.activeChatCompletionPresetName = 'Null row';
    switchAppPage('presets');
    loadPromptManager();
    switchCompletionPresetTab('order');
    const rows = document.querySelectorAll('#pm-prompt-list .preset-prompt-row').length;
    // Only the character-specific order: turning off an impersonate-only entry has no global row to update.
    const noGlobal = completionPresetDefaultRaw();
    noGlobal.prompt_order = noGlobal.prompt_order.map((row) => Object.assign({}, row, {character_id: 100000}));
    const prompt = {identifier: 'guard-impersonate', injection_trigger: ['impersonate']};
    completionPresetToggleRawImpersonate(noGlobal, prompt, false);
    return {rows, triggers: prompt.injection_trigger};
  });
  assert.ok(preset.rows > 0, '含 null 顺序项的预设须能打开并列出条目');
  assert.deepStrictEqual(preset.triggers, ['normal', 'continue', 'swipe', 'regenerate', 'quiet'],
    '缺少全局顺序行时关闭代写须照常改写触发类型');

  const macros = await page.evaluate(() => {
    const char = {id: 'guard-macro', name: 'N', description: 'DESC', first_mes: 5, alternate_greetings: ['ALT']};
    const state = createCharacterMacroState();
    state.messages = [{role: 'user', content: 'HELLO'}, null];
    return {
      card: replaceCharacterMacros('{{description}}|{{greeting}}', char, 'U', createCharacterMacroState()),
      greetings: getGreetings(char),
      last: replaceCharacterMacros('{{lastMessage}}|{{lastMessageId}}|{{currentSwipeId}}', char, 'U', state),
    };
  });
  assert.deepStrictEqual(macros, {card: 'DESC|ALT', greetings: ['ALT'], last: 'HELLO|0|'},
    '非字符串开场白与消息列表里的空位不得让宏抛错或读错');
  console.log(JSON.stringify({prototypeKeysActivate: true, prototypeAliasMaps: true, prototypeSpeakers: true, presetOrderRowsGuarded: true, macrosGuarded: true}));
})().catch(error => { console.error(error && error.stack || error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  if (server) server.close();
});
