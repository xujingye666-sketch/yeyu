'use strict';

// A completed side story's return card sits in history right after its branch point, whatever its own
// sequence number is. Rewriting or deleting it from a card script or a command must therefore invalidate
// the summary and long-term memory that cover the branch point, as the chat UI would.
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
    toast = () => {};
    const char = parseCard({name: '回归卡角色', description: '合成', first_mes: '开场'});
    char.id = 'return-card-char';
    D.characters = [char];
    D.currentCharId = char.id;
    D.settings.useMemory = true;

    // Main line 1..20, the completed side story's card anchored at 20 (its own seq is 40), then main line 21..25.
    // With `twoCards`, that card is reverted and a second, still valid card (seq 41) on the same anchor follows it.
    function prepare(twoCards) {
      const sess = createBlankSession('主线', 'return-card-session');
      for (let seq = 1; seq <= 20; seq += 1) sess.msgs.push({seq, role: seq % 2 ? 'user' : 'assistant', content: '主线 ' + seq});
      sess.msgs.push({
        seq: 40,
        role: 'user',
        kind: 'branch-return',
        branchReturnSummary: true,
        returnMode: 'completed_side_story',
        branchPointSeq: 20,
        bridgeVersion: 3,
        content: '[支线回归摘要]\n支线已经完结。',
      });
      if (twoCards) {
        sess.msgs[20].reverted = true;
        sess.msgs.push({...sess.msgs[20], seq: 41, reverted: false, content: '[支线回归摘要]\n第二条支线也已完结。'});
      }
      for (let seq = 21; seq <= 25; seq += 1) sess.msgs.push({seq, role: seq % 2 ? 'user' : 'assistant', content: '主线 ' + seq});
      sess.nextMessageSeq = 42;
      sess.greetingChosen = true;
      D.chats = {[char.id]: {sessions: [sess], activeSid: sess.id}};
      const store = ensureSessionMemoryStore(sess);
      store.historySummary = memoryV5NormalizeHistorySummary({sourceStartSeq: 1, sourceEndSeq: 20, sourceHash: 'h', text: '覆盖到分支点的摘要'}, sess.id);
      store.longTermEntries = [memoryV5NormalizeLongTerm({
        id: 'covering', type: 'key_event', content: '分支点之前的事件', subject: '主角', object: '支线', origin: 'summary',
        sourceStartSeq: 1, sourceEndSeq: 20, importance: 4, confidence: 0.9,
      }, sess.id)];
      store.processedThroughSeq = 20;
      memoryV5InvalidateIndex(store);
      renderChat();
      return sess;
    }
    function memoryState(sess) {
      const store = ensureSessionMemoryStore(sess);
      return {summary: !!memoryV5ActiveSummary(store), entry: store.longTermEntries[0].status};
    }
    const cardIndex = 20;
    const out = {};

    let sess = prepare();
    await hostWriteSetChatMessages(hostEntityStscriptLive(), {updates: [{message_id: cardIndex, message: '改写后的回归卡'}], option: {refresh: 'none'}});
    out.scriptEdit = {written: sess.msgs[cardIndex].content === '改写后的回归卡', ...memoryState(sess)};

    sess = prepare();
    await hostWriteDeleteChatMessages(hostEntityStscriptLive(), {messageIds: [cardIndex], option: {refresh: 'none'}});
    out.scriptDelete = {deleted: !sess.msgs.some(row => row.seq === 40), ...memoryState(sess)};

    sess = prepare();
    await executeStscript('/del 6', {handleParserErrors: false, handleExecutionErrors: false});
    out.commandDelete = {deleted: sess.msgs.length === 20, ...memoryState(sess)};

    // A reverted card is left out of memory, so rewriting it leaves memory alone.
    sess = prepare();
    sess.msgs[cardIndex].reverted = true;
    await hostWriteSetChatMessages(hostEntityStscriptLive(), {updates: [{message_id: cardIndex, message: '改写已撤销的回归卡'}], option: {refresh: 'none'}});
    out.revertedEdit = memoryState(sess);

    // An ordinary message after the branch point is not covered by the summary, so it leaves memory alone.
    sess = prepare();
    await hostWriteSetChatMessages(hostEntityStscriptLive(), {updates: [{message_id: cardIndex + 2, message: '改写后的主线'}], option: {refresh: 'none'}});
    out.laterEdit = memoryState(sess);

    // Two cards on one anchor: rewriting the reverted one leaves the valid one where it was in history.
    sess = prepare(true);
    await hostWriteSetChatMessages(hostEntityStscriptLive(), {updates: [{message_id: cardIndex, message: '改写已撤销的回归卡'}], option: {refresh: 'none'}});
    out.twoCardsRevertedEdit = {kept: sess.msgs[cardIndex + 1].content.includes('第二条'), ...memoryState(sess)};
    sess = prepare(true);
    await hostWriteDeleteChatMessages(hostEntityStscriptLive(), {messageIds: [cardIndex], option: {refresh: 'none'}});
    out.twoCardsRevertedDelete = {kept: sess.msgs[cardIndex].seq === 41, ...memoryState(sess)};
    sess = prepare(true);
    await hostWriteSetChatMessages(hostEntityStscriptLive(), {updates: [{message_id: cardIndex + 1, message: '改写仍有效的回归卡'}], option: {refresh: 'none'}});
    out.twoCardsValidEdit = memoryState(sess);
    sess = prepare(true);
    await hostWriteDeleteChatMessages(hostEntityStscriptLive(), {messageIds: [cardIndex + 1], option: {refresh: 'none'}});
    out.twoCardsValidDelete = memoryState(sess);
    // A message put between the anchor and the valid card takes that card off the branch point.
    sess = prepare(true);
    await hostWriteCreateChatMessages(hostEntityStscriptLive(), {messages: [{role: 'user', message: '插在两张卡之间'}], option: {insert_before: cardIndex + 1, refresh: 'none'}});
    out.twoCardsInsertBetween = {inserted: sess.msgs[cardIndex + 1].content === '插在两张卡之间', ...memoryState(sess)};
    return out;
  });

  assert.deepStrictEqual(result.scriptEdit, {written: true, summary: false, entry: 'stale'}, '卡片脚本改写回归卡后，覆盖分支点的摘要与长期记忆必须失效');
  assert.deepStrictEqual(result.scriptDelete, {deleted: true, summary: false, entry: 'stale'}, '卡片脚本删除回归卡后，覆盖分支点的摘要与长期记忆必须失效');
  assert.deepStrictEqual(result.commandDelete, {deleted: true, summary: false, entry: 'stale'}, '/del 删除回归卡后，覆盖分支点的摘要与长期记忆必须失效');
  assert.deepStrictEqual(result.revertedEdit, {summary: true, entry: 'active'}, '改写已撤销、不进记忆的回归卡不应让记忆失效');
  assert.deepStrictEqual(result.laterEdit, {summary: true, entry: 'active'}, '改写分支点之后的普通消息不应让覆盖分支点的记忆失效');
  assert.deepStrictEqual(result.twoCardsRevertedEdit, {kept: true, summary: true, entry: 'active'}, '只改写已撤销的回归卡、其后仍有效的回归卡原样不动时，记忆不应失效');
  assert.deepStrictEqual(result.twoCardsRevertedDelete, {kept: true, summary: true, entry: 'active'}, '只删除已撤销的回归卡、其后仍有效的回归卡原样不动时，记忆不应失效');
  assert.deepStrictEqual(result.twoCardsValidEdit, {summary: false, entry: 'stale'}, '改写仍有效的回归卡后，覆盖分支点的记忆必须失效');
  assert.deepStrictEqual(result.twoCardsValidDelete, {summary: false, entry: 'stale'}, '删除仍有效的回归卡后，覆盖分支点的记忆必须失效');
  assert.deepStrictEqual(result.twoCardsInsertBetween, {inserted: true, summary: false, entry: 'stale'}, '插入消息使回归卡离开分支点后，覆盖分支点的记忆必须失效');
  assert.deepStrictEqual(pageErrors, []);
  console.log('branch return rewrite invalidates memory passed');
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
