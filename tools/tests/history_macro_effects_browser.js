'use strict';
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
  const proof = await page.evaluate(async () => {
    D = defaults(); D.settings.useMemory = false;
    const char = {id: 'history-effects', name: '原名', extensions: {}, regexScripts: []};
    const session = createBlankSession('历史宏', 'history-effects-session');
    D.characters = [char]; D.currentCharId = char.id;
    D.chats = {[char.id]: {activeSid: session.id, sessions: [session]}};
    const raw = '{{.shorthand++}}{{incvar}}scoped{{/incvar}}{{addvar::counter::1}}{{addglobalvar::globalCounter::1}}值={{getvar::counter}}，{{char}}{{//}}OPAQUE{{incvar::inComment}}{{unclosed {{/if}}{{////}}{{// 行内 {{incvar::inline}} }}{{if 0}}{{//}}{{incvar::skipped}}{{///}}{{/if}}';
    const message = await saveMsg('user', raw);
    buildMessages(char, session.msgs, session, {commit: false});
    buildMessages(char, session.msgs, session, {commit: false});
    const previewUntouched = !session.stscriptVars && message.pendingMacroEffects != null;
    buildMessages(char, session.msgs, session, {commit: true});
    buildMessages(char, session.msgs, session, {commit: true});
    const once = session.stscriptVars.counter;
    if (session.stscriptVars.shorthand !== 1 || session.stscriptVars.scoped !== 1) throw new Error('速写和成对宏的写入必须恰好生效一次：' + JSON.stringify(session.stscriptVars));
    const globalOnce = D.settings.stscript.globalVars.globalCounter;
    session.stscriptVars.counter = 7; char.name = '新名';
    const dynamic = buildMessages(char, session.msgs, session, {commit: true}).messages;
    if (session.stscriptVars.inComment !== 1 || session.stscriptVars.inline !== 1 || session.stscriptVars.skipped != null ||
      dynamic.some(row => /OPAQUE|行内|unclosed|\{\{/.test(row.content)))
      throw new Error('注释里的写变量宏须恰好生效一次，注释本身不输出：' + JSON.stringify(session.stscriptVars));
    callDeepSeek = async () => ({content: '{{addvar::counter::10}}新回复', reasoning: '', finishReason: 'stop'});
    const sent = await doSendMessage('下一轮');
    if (generationTarget && generationTarget.postCommitTask) await generationTarget.postCommitTask;
    buildMessages(char, session.msgs, session, {commit: true});
    const afterReply = session.stscriptVars.counter;
    callDeepSeek = async () => ({content: '{{addvar::counter::100}}续写', reasoning: '', finishReason: 'stop'});
    const continued = await continueGeneration();
    if (generationTarget && generationTarget.postCommitTask) await generationTarget.postCommitTask;
    buildMessages(char, session.msgs, session, {commit: true});
    buildMessages(char, session.msgs, session, {commit: true});
    const afterContinue = session.stscriptVars.counter;
    session.msgs.push({role: 'assistant', seq: allocateMessageSeq(session), content: '{{addvar::counter::1000}}导入的已有历史'});
    buildMessages(char, session.msgs, session, {commit: true});
    const importedNotReplayed = session.stscriptVars.counter === afterContinue;
    const openingSession = createBlankSession('开场白', 'opening-effects');
    D.chats[char.id].sessions.push(openingSession);
    D.chats[char.id].activeSid = openingSession.id;
    const opening = appendOpeningGreeting(char, openingSession, '{{addvar::counter::3}}值={{getvar::counter}}', 0);
    buildMessages(char, openingSession.msgs, openingSession, {commit: true});
    openingSession.stscriptVars.counter = 8;
    const openingDisplay = messageDisplayParts(char, opening).content;
    buildMessages(char, openingSession.msgs, openingSession, {commit: true});
    const openingValue = openingSession.stscriptVars.counter;
    D.chats[char.id].activeSid = session.id;
    await hostWriteCreateChatMessages({charId: char.id, kind: 'library', owner: {sessionId: session.id}}, {
      messages: [{role: 'user', message: '{{addvar::hostCounter::2}}脚本新增消息'}], option: {refresh: 'none'},
    });
    buildMessages(char, session.msgs, session, {commit: true});
    buildMessages(char, session.msgs, session, {commit: true});
    const hostCounter = session.stscriptVars.hostCounter;
    // One store per chat: what a quick reply sets, the next request's macros read.
    let request = [];
    callDeepSeek = async messages => { request = messages; return {content: '好', reasoning: '', finishReason: 'stop'}; };
    await qrExecuteEntry({name: '变量'}, {id: 1, label: '写变量', message: '/setvar key=qrMood 新值'}, {});
    await doSendMessage('心情={{getvar::qrMood}}');
    if (generationTarget && generationTarget.postCommitTask) await generationTarget.postCommitTask;
    const quickReplyRead = request.some(row => String(row.content).includes('心情=新值'));
    // A send whose macros leave every variable as it was saves nothing for them.
    const saves = [], originalSave = saveData;
    session.stscriptVars.steady = '1';
    const steady = {role: 'system', position: 'in_chat', depth: 0, content: '{{setvar::steady::0}}{{setvar::steady::1}}'};
    saveData = async sections => { saves.push(sections); };
    buildMessages(char, session.msgs, session, {commit: true, scriptInjects: [steady]});
    const steadySaves = saves.length;
    buildMessages(char, session.msgs, session, {commit: true, scriptInjects: [Object.assign({}, steady, {content: '{{setvar::steady::2}}'})]});
    const changedSaves = saves.length;
    saveData = originalSave;
    // Values card scripts store are read as SillyTavern 1.19 prints them.
    Object.assign(session.stscriptVars, {obj: {a: 1}, list: [1, 2], yes: true, no: false, nil: null, num: 0, padded: '007'});
    const typed = replaceCharacterMacros('{{getvar::obj}}|{{getvar::list}}|{{getvar::yes}}|{{getvar::no}}|{{getvar::nil}}|{{getvar::num}}|{{getvar::padded}}|{{getvar::none}}',
      char, '用户', bindCharacterMacroSession(createCharacterMacroState(), session, {commit: false}));
    // Saved by a version that kept the macros' variables apart.
    openingSession.macroVars = {counter: '99', macroOnly: 'kept'};
    await saveData('sessions', {urgent: true});
    await flushPendingSave();
    return {quickReplyRead, steadySaves, changedSaves, typed, previewUntouched, once, globalOnce, dynamic, sent, continued, afterReply, afterContinue, importedNotReplayed, openingDisplay, openingValue, hostCounter, raw: message.content};
  });
  assert.strictEqual(proof.previewUntouched, true);
  assert.strictEqual(proof.once, 1);
  assert.strictEqual(proof.globalOnce, 1);
  assert.ok(proof.dynamic.some(row => row.content.includes('值=7，新名')));
  assert.strictEqual(proof.sent, true);
  assert.strictEqual(proof.continued, true);
  assert.strictEqual(proof.afterReply, 17);
  assert.strictEqual(proof.afterContinue, 117, '继续回复只处理新增部分，旧前缀不得再次加 10');
  assert.ok(proof.raw.includes('{{addvar::counter::1}}'));
  assert.strictEqual(proof.importedNotReplayed, true);
  assert.strictEqual(proof.openingDisplay, '值=8');
  assert.strictEqual(proof.openingValue, 8);
  assert.strictEqual(proof.hostCounter, 2);
  assert.strictEqual(proof.quickReplyRead, true, 'QR /setvar 的值须进入下一次请求的 {{getvar}}');
  assert.deepStrictEqual([proof.steadySaves, proof.changedSaves], [0, 1], '变量最终没变时构建不得触发保存');
  assert.strictEqual(proof.typed, '{"a":1}|[1,2]|1|0|0|0|7|');
  await page.reload();
  await waitForAppReady(page);
  const reloaded = await page.evaluate(() => {
    const char = getChar(), session = getActiveSession(char.id);
    buildMessages(char, session.msgs, session, {commit: true});
    return {value: session.stscriptVars.counter, global: D.settings.stscript.globalVars.globalCounter};
  });
  assert.deepStrictEqual(reloaded, {value: 117, global: 1});
  const merged = await page.evaluate(async () => {
    const char = getChar(), stored = async () => (await YeyuRepository.readAll()).data.chats[char.id].sessions
      .find(row => row.id === 'opening-effects');
    await ensureChatBoxes([char.id]);
    await saveData('sessions', {urgent: true});
    const untouched = !!(await stored()).macroVars;
    const session = D.chats[char.id].sessions.find(row => row.id === 'opening-effects'), once = JSON.stringify(session);
    sanitizeLoadedSession(session);
    const idempotent = JSON.stringify(session) === once;
    session.name = '改名';
    await saveData('sessions', {urgent: true});
    const disk = await stored();
    return {untouched, idempotent, vars: session.stscriptVars, dropped: !('macroVars' in session),
      disk: [disk.stscriptVars, 'macroVars' in disk]};
  });
  const mergedVars = {counter: 8, macroOnly: 'kept'};
  assert.deepStrictEqual(merged, {untouched: true, idempotent: true, vars: mergedVars, dropped: true, disk: [mergedVars, false]},
    '旧存档的宏变量并入唯一一份，同名以脚本变量为准，读取本身不写盘');
  // The prompt's own texts — the preset's main and post-history slots, the card's system prompt, post-history
  // instructions and examples — write once per send, and a preview writes nothing.
  const promptWrites = await page.evaluate(() => {
    const raw = presetRawDefault();
    raw.prompts.forEach(prompt => {
      if (prompt.identifier === 'main') prompt.content = '{{incvar::presetMain}}';
      if (prompt.identifier === 'jailbreak') prompt.content = '{{incvar::presetPost}}';
    });
    const char = {id: 'prompt-writes', name: '提示词', extensions: {}, regexScripts: [],
      system_prompt: '{{original}}{{incvar::cardSystem}}', post_history_instructions: '{{original}}{{incvar::cardPost}}',
      mes_example: '<START>\n{{char}}: 示例{{incvar::example}}'};
    const session = createBlankSession('提示词宏', 'prompt-writes-session');
    session.msgs = [{role: 'user', content: '你好', seq: 1}];
    const options = commit => ({commit, completionPresetRaw: raw});
    buildMessages(char, session.msgs, session, options(false));
    const preview = session.stscriptVars || null;
    buildMessages(char, session.msgs, session, options(true));
    // A scanned script prompt reads its own writes when the scan renders it, and writes once where it is sent.
    const scanSession = createBlankSession('扫描宏', 'scan-writes-session');
    scanSession.msgs = [{role: 'user', content: '你好', seq: 1}];
    const worldBook = D.worldBook;
    D.worldBook = {scan_depth: 2, token_budget: 0, recursive: false, globalCategoryIds: ['scan-writes'], categories: [{id: 'scan-writes',
      settings: normalizeWBSettings({scan_depth: 2}), entries: [normalizeWBEntry({id: 'scan-hit', enabled: true, probability: 100,
        useProbability: true, key: ['SCAN_WRITTEN_KEY'], position: 'after_char', content: 'SCAN_WRITTEN_LORE'}),
      normalizeWBEntry({id: 'scan-chained', enabled: true, probability: 100, useProbability: true, key: ['SCAN_CHAINED_KEY'],
        position: 'after_char', content: 'SCAN_CHAINED_LORE'})]}]};
    const injects = [{position: 'in_chat', depth: 0, role: 'system', should_scan: true,
      content: '{{incvar::scanCount}}{{setvar::scanKey::SCAN_WRITTEN_KEY}}{{getvar::scanKey}}'},
    {position: 'in_chat', depth: 0, role: 'system', should_scan: true, content: '{{setvar::chainKey::SCAN_CHAINED_KEY}}'},
    {position: 'in_chat', depth: 0, role: 'system', should_scan: true, content: '{{getvar::chainKey}}'}];
    const scanned = buildMessages(char, scanSession.msgs, scanSession, {commit: true, completionPresetRaw: raw, scriptInjects: injects}).messages;
    D.worldBook = worldBook;
    return {preview, sent: session.stscriptVars, scanHit: scanned.some(row => String(row.content).includes('SCAN_WRITTEN_LORE'))
      && scanned.some(row => String(row.content).includes('SCAN_CHAINED_LORE')),
      scanWrites: {scanCount: scanSession.stscriptVars.scanCount, scanKey: scanSession.stscriptVars.scanKey}};
  });
  assert.deepStrictEqual(promptWrites, {preview: null,
    sent: {presetMain: 1, cardSystem: 1, presetPost: 1, cardPost: 1, example: 1},
    scanHit: true, scanWrites: {scanCount: 1, scanKey: 'SCAN_WRITTEN_KEY'}}, '提示词正文的写变量宏每次发送只生效一次，预览不写入；扫描读得到自身写入');
  console.log(JSON.stringify({historyWritesOnce: true, dynamicReads: true, rawPreserved: true, continuationOnlyNewEffects: true, reloadDoesNotReplay: true}));
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
