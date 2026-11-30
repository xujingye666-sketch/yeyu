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
    const raw = '{{addvar::counter::1}}{{addglobalvar::globalCounter::1}}值={{getvar::counter}}，{{char}}{{//}}OPAQUE{{setvar::commentLeak::1}}{{/if}}{{////}}';
    const message = await saveMsg('user', raw);
    buildMessages(char, session.msgs, session, {commit: false});
    buildMessages(char, session.msgs, session, {commit: false});
    const previewUntouched = !session.macroVars && message.pendingMacroEffects != null;
    buildMessages(char, session.msgs, session, {commit: true});
    buildMessages(char, session.msgs, session, {commit: true});
    const once = session.macroVars.counter;
    const globalOnce = D.settings.stscript.globalVars.globalCounter;
    session.macroVars.counter = 7; char.name = '新名';
    const dynamic = buildMessages(char, session.msgs, session, {commit: true}).messages;
    if (session.macroVars.commentLeak != null || dynamic.some(row => row.content.includes('OPAQUE')))
      throw new Error('作用域注释正文或内部宏副作用泄漏');
    callDeepSeek = async () => ({content: '{{addvar::counter::10}}新回复', reasoning: '', finishReason: 'stop'});
    const sent = await doSendMessage('下一轮');
    if (generationTarget && generationTarget.postCommitTask) await generationTarget.postCommitTask;
    buildMessages(char, session.msgs, session, {commit: true});
    const afterReply = session.macroVars.counter;
    callDeepSeek = async () => ({content: '{{addvar::counter::100}}续写', reasoning: '', finishReason: 'stop'});
    const continued = await continueGeneration();
    if (generationTarget && generationTarget.postCommitTask) await generationTarget.postCommitTask;
    buildMessages(char, session.msgs, session, {commit: true});
    buildMessages(char, session.msgs, session, {commit: true});
    const afterContinue = session.macroVars.counter;
    session.msgs.push({role: 'assistant', seq: allocateMessageSeq(session), content: '{{addvar::counter::1000}}导入的已有历史'});
    buildMessages(char, session.msgs, session, {commit: true});
    const importedNotReplayed = session.macroVars.counter === afterContinue;
    const openingSession = createBlankSession('开场白', 'opening-effects');
    D.chats[char.id].sessions.push(openingSession);
    D.chats[char.id].activeSid = openingSession.id;
    const opening = appendOpeningGreeting(char, openingSession, '{{addvar::counter::3}}值={{getvar::counter}}', 0);
    buildMessages(char, openingSession.msgs, openingSession, {commit: true});
    openingSession.macroVars.counter = 8;
    const openingDisplay = messageDisplayParts(char, opening).content;
    buildMessages(char, openingSession.msgs, openingSession, {commit: true});
    const openingValue = openingSession.macroVars.counter;
    D.chats[char.id].activeSid = session.id;
    await hostWriteCreateChatMessages({charId: char.id, kind: 'library', owner: {sessionId: session.id}}, {
      messages: [{role: 'user', message: '{{addvar::hostCounter::2}}脚本新增消息'}], option: {refresh: 'none'},
    });
    buildMessages(char, session.msgs, session, {commit: true});
    buildMessages(char, session.msgs, session, {commit: true});
    const hostCounter = session.macroVars.hostCounter;
    await flushPendingSave();
    return {previewUntouched, once, globalOnce, dynamic, sent, continued, afterReply, afterContinue, importedNotReplayed, openingDisplay, openingValue, hostCounter, raw: message.content};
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
  await page.reload();
  await waitForAppReady(page);
  const reloaded = await page.evaluate(() => {
    const char = getChar(), session = getActiveSession(char.id);
    buildMessages(char, session.msgs, session, {commit: true});
    return {value: session.macroVars.counter, global: D.settings.stscript.globalVars.globalCounter};
  });
  assert.deepStrictEqual(reloaded, {value: 117, global: 1});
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
    const preview = session.macroVars || null;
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
    return {preview, sent: session.macroVars, scanHit: scanned.some(row => String(row.content).includes('SCAN_WRITTEN_LORE'))
      && scanned.some(row => String(row.content).includes('SCAN_CHAINED_LORE')),
      scanWrites: {scanCount: scanSession.macroVars.scanCount, scanKey: scanSession.macroVars.scanKey}};
  });
  assert.deepStrictEqual(promptWrites, {preview: null,
    sent: {presetMain: 1, cardSystem: 1, presetPost: 1, cardPost: 1, example: 1},
    scanHit: true, scanWrites: {scanCount: 1, scanKey: 'SCAN_WRITTEN_KEY'}}, '提示词正文的写变量宏每次发送只生效一次，预览不写入；扫描读得到自身写入');
  console.log(JSON.stringify({historyWritesOnce: true, dynamicReads: true, rawPreserved: true, continuationOnlyNewEffects: true, reloadDoesNotReplay: true}));
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
