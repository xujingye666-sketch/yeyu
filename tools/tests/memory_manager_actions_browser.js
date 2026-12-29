'use strict';

// Memory manager mutations through the real UI: entry archive/restore/delete/add, summary edit and the
// pre-write review, each with the save-failure rollback that keeps the stored memory untouched.
const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {waitForAppReady} = require('./helpers/app-ready');
const {capturePageDiagnostics} = require('./helpers/page-diagnostics');

const root = path.resolve(__dirname, '../..');
const assets = path.join(root, 'app/src/main/assets');
let browser;
let server;

(async () => {
  server = createAssetServer(assets);
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const {pageErrors, consoleErrors} = capturePageDiagnostics(page, {
    ignoreConsoleError: message => message.text().startsWith('保存失败，使用恢复快照 QuotaExceededError:'),
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page, {timeout: 15000});

  await page.evaluate(async () => {
    D = defaults();
    D.settings.useMemory = true;
    D.settings.autoSummaryEvery = 10;
    D.settings.recentMsgLimit = 0;
    const char = {id: 'mm-char', name: '米拉', description: '', first_mes: '', mes_example: '', extensions: {}};
    const msgs = [];
    for (let seq = 1; seq <= 12; seq++) msgs.push({seq, role: seq % 2 ? 'user' : 'assistant', content: `第${seq}条原文`});
    const session = {id: 'mm-session', name: '记忆验证', msgs, memoryStore: makeEmptyMemoryStore()};
    D.characters = [char];
    D.currentCharId = char.id;
    D.chats = {[char.id]: {sessions: [session], activeSid: session.id}};
    const store = ensureSessionMemoryStore(session);
    const entry = (id, content) => memoryV5NormalizeLongTerm({
      id, type: 'key_event', content, subject: '米拉', object: '月门', origin: 'summary',
      sourceStartSeq: 1, sourceEndSeq: 2, importance: 4, confidence: .9
    }, session.id);
    store.longTermEntries = [entry('keep', '米拉在月门前立下约定'), entry('gone', '米拉丢失了旧地图')];
    store.historySummary = memoryV5NormalizeHistorySummary({sourceStartSeq: 1, sourceEndSeq: 2, sourceHash: 'h', text: '原历史摘要'}, session.id);
    store.processedThroughSeq = 2;
    memoryV5InvalidateIndex(store);
    await saveData(['meta', 'characters', 'sessions'], {urgent: true});
    window.__storedMemoryBefore = JSON.stringify((await YeyuRepository.readAll()).data.chats[char.id].sessions[0].memoryStore);
    window.__saveFailure = null;
    const {library} = window.YeyuTavern, {commit} = library, realSetItem = Storage.prototype.setItem;
    library.commit = async changes => {
      if (window.__saveFailure && changes.some(row => row.op === 'put' && row.store === 'sessions')) throw new DOMException(window.__saveFailure, 'QuotaExceededError');
      return commit(changes);
    };
    Storage.prototype.setItem = function(key, value) {
      if (window.__saveFailure && key === FALLBACK_KEY) throw new DOMException(window.__saveFailure, 'QuotaExceededError');
      return realSetItem.call(this, key, value);
    };
    renderMemoryManagerState(char, session);
    openModal('memory-manager-modal');
  });

  const state = () => page.evaluate(() => {
    const store = ensureSessionMemoryStore(getActiveSession('mm-char'));
    return {
      entries: store.longTermEntries.map(row => ({id: row.id, status: row.status, active: row.active, content: row.content, origin: row.origin})),
      summary: store.historySummary && store.historySummary.text,
      summaryEnd: store.historySummary && store.historySummary.sourceEndSeq,
      toasts: [...document.querySelectorAll('#toasts .toast')].map(node => node.textContent)
    };
  });
  // Every entry unfolded: its actions sit in the row's body.
  const row = text => page.locator('#mm-memory-structured .memory-row', {hasText: text});
  await page.evaluate(() => {
    const box = document.getElementById('mm-memory-structured'), unfold = () => box.querySelectorAll('.memory-row:not([open])').forEach(node => { node.open = true; });
    new MutationObserver(unfold).observe(box, {childList: true});
    unfold();
  });
  const toastShown = text => page.waitForFunction(expected => [...document.querySelectorAll('#toasts .toast')].some(node => node.textContent.includes(expected)), text);
  const rememberToasts = () => page.evaluate(() => {
    window.__memorySeenToasts = new WeakSet(document.querySelectorAll('#toasts .toast'));
  });
  const freshToastShown = text => page.waitForFunction(expected => [...document.querySelectorAll('#toasts .toast')].some(node => !window.__memorySeenToasts.has(node) && node.textContent.includes(expected)), text);
  const failSaves = reason => page.evaluate(value => { window.__saveFailure = value; }, reason);
  const confirmPrompt = async () => {
    await page.waitForFunction(() => document.getElementById('app-prompt-modal').classList.contains('open'));
    await page.locator('#app-prompt-ok').tap();
  };

  // A failing save leaves every stored entry as it was.
  await failSaves('磁盘已满');
  await rememberToasts();
  await row('米拉在月门前立下约定').getByRole('button', {name: '停用'}).tap();
  await freshToastShown('保存失败，原记忆已恢复：本地存储写入失败');
  await rememberToasts();
  await row('米拉丢失了旧地图').getByRole('button', {name: '删除'}).tap();
  await confirmPrompt();
  await freshToastShown('保存失败，原记忆已恢复：本地存储写入失败');
  await rememberToasts();
  await page.locator('#mm-memory-structured').getByRole('button', {name: '新增辅助记忆'}).tap();
  await page.fill('#app-prompt-textarea', '米拉记住了洛安的名字');
  await page.locator('#app-prompt-ok').tap();
  await page.waitForFunction(() => document.getElementById('app-prompt-choice') && !document.getElementById('app-prompt-choice').hidden);
  await page.locator('#app-prompt-ok').tap();
  await freshToastShown('保存失败，原记忆已恢复：本地存储写入失败');
  let current = await state();
  assert.deepStrictEqual(current.entries.map(item => [item.id, item.status, item.active]), [['keep', 'active', true], ['gone', 'active', true]], '保存失败时停用、删除和新增都必须回到原条目');
  assert.strictEqual(await page.evaluate(async () => JSON.stringify((await YeyuRepository.readAll()).data.chats['mm-char'].sessions[0].memoryStore) === window.__storedMemoryBefore), true, '失败未改变已保存记忆');

  // Successful saves: archive, restore, delete and add a manual entry.
  await failSaves(null);
  await row('米拉在月门前立下约定').getByRole('button', {name: '停用'}).tap();
  await toastShown('辅助记忆已停用');
  current = await state();
  assert.strictEqual(current.entries.find(item => item.id === 'keep').status, 'archived');
  await page.locator('#mm-memory-structured .memory-inactive > summary').tap();
  await row('米拉在月门前立下约定').getByRole('button', {name: '恢复使用'}).tap();
  await toastShown('辅助记忆已恢复使用');
  current = await state();
  assert.deepStrictEqual(current.entries.find(item => item.id === 'keep'), {id: 'keep', status: 'active', active: true, content: '米拉在月门前立下约定', origin: 'summary'});
  await row('米拉丢失了旧地图').getByRole('button', {name: '删除'}).tap();
  await confirmPrompt();
  await page.waitForFunction(() => !document.querySelector('#mm-memory-structured').textContent.includes('米拉丢失了旧地图'));
  await page.locator('#mm-memory-structured').getByRole('button', {name: '新增辅助记忆'}).tap();
  await page.fill('#app-prompt-textarea', '米拉记住了洛安的名字');
  await page.locator('#app-prompt-ok').tap();
  await page.waitForFunction(() => document.getElementById('app-prompt-choice') && !document.getElementById('app-prompt-choice').hidden);
  await page.locator('#app-prompt-ok').tap();
  await toastShown('辅助记忆已添加');
  current = await state();
  assert.deepStrictEqual(current.entries.map(item => [item.content, item.origin]), [['米拉在月门前立下约定', 'summary'], ['米拉记住了洛安的名字', 'manual']]);

  // Only what plainly says how much money or how many things someone has right now is held back; entries retired by
  // the wider rule of older versions are back in use, while what the user has decided stays.
  const judged = await page.evaluate(async () => {
    const session = getActiveSession('mm-char'), seqs = {sourceStartSeq: 1, sourceEndSeq: 2, importance: 4, confidence: .9};
    const kept = ['她心里有一个不能说的秘密', '两人约定：她有一件事永远不问', '他有一个女儿叫小雨', '阿岚有一次在雨夜救过她', '她的等级观念很重', '他目前有两个孩子', '她目前有一颗善良的心', '他现在有一支支持他的队伍', '他现在有一把力气'];
    const held = ['目前背包里有三瓶药水', '余额还剩 200 金币', '现在，他有三把钥匙'];
    const stored = (content, extra) => Object.assign({id: 'old-' + memoryV5FNV(content), type: 'key_event', content, origin: 'summary',
      sourceHash: 'h', sourceSessionId: session.id, status: 'stale', active: false, staleReason: 'volatile_snapshot'}, seqs, extra);
    const before = session.memoryStore;
    session.memoryStore = Object.assign(makeEmptyMemoryStore(), {longTermEntries: kept.concat(held).map(text => stored(text)).concat([
      stored('她有一枚旧戒指', {userMaintained: true}),
      stored('她有一只白猫', {status: 'archived', staleReason: '', userMaintained: true}),
      stored('她有一间画室', {staleReason: 'source_changed'}),
    ])});
    await saveData('sessions', {urgent: true});
    D.chats['mm-char'] = (await YeyuRepository.readAll()).data.chats['mm-char'];
    const reopened = getActiveSession('mm-char');
    const status = Object.fromEntries(ensureSessionMemoryStore(reopened).longTermEntries.map(row => [row.content, row.status]));
    const sent = memoryContextForSession(reopened, kept.join(' '), 0, getChar());
    const fresh = kept.concat(held).filter(content => memoryV5DurableCandidate(Object.assign({content}, seqs)));
    reopened.memoryStore = before;
    await saveData('sessions', {urgent: true});
    return {kept, held, status, sent, fresh};
  });
  assert.deepStrictEqual(judged.fresh, judged.kept, '新整理的条目只拦下写明现在有多少钱或物品的');
  judged.kept.forEach(text => assert.strictEqual(judged.status[text], 'active', '误停用的恢复：' + text));
  assert.ok(judged.sent.includes('他有一个女儿叫小雨'), '恢复的条目重新带入回复');
  judged.held.forEach(text => assert.strictEqual(judged.status[text], 'stale', '仍停用：' + text));
  assert.deepStrictEqual(['她有一枚旧戒指', '她有一只白猫', '她有一间画室'].map(text => judged.status[text]), ['stale', 'archived', 'stale'], '用户的选择与来源变化不受影响');

  // Repeated manual facts remain separately addressable through edit/delete, including a failed edit.
  await rememberToasts();
  await page.locator('#mm-memory-structured').getByRole('button', {name: '新增辅助记忆'}).tap();
  await page.fill('#app-prompt-textarea', '米拉记住了洛安的名字');
  await page.locator('#app-prompt-ok').tap();
  await page.waitForFunction(() => document.getElementById('app-prompt-choice') && !document.getElementById('app-prompt-choice').hidden);
  await page.locator('#app-prompt-ok').tap();
  await freshToastShown('辅助记忆已添加');
  current = await state();
  assert.strictEqual(new Set(current.entries.map(item => item.id)).size, 3, '重复正文不得共用对象身份');
  const duplicateId = current.entries[2].id;
  await page.locator(`#mm-memory-structured button[onclick*="${duplicateId}"]`).getByText('编辑', {exact: true}).tap();
  await page.fill('#me-content', '米拉记住了洛安的约定');
  const storedBeforeFailedEdit = await page.evaluate(async () => JSON.stringify((await YeyuRepository.readAll()).data.chats['mm-char'].sessions[0].memoryStore));
  await failSaves('条目修改失败');
  await rememberToasts();
  await page.locator('#memory-entry-modal .modal-ft .primary').tap();
  await freshToastShown('保存失败，原记忆已恢复：本地存储写入失败');
  assert.strictEqual((await state()).entries.filter(item => item.content === '米拉记住了洛安的名字').length, 2);
  assert.strictEqual(await row('米拉记住了洛安的名字').count(), 2, '本次失败提交结束后列表也恢复原正文');
  assert.strictEqual(await page.evaluate(async () => JSON.stringify((await YeyuRepository.readAll()).data.chats['mm-char'].sessions[0].memoryStore)), storedBeforeFailedEdit, '失败编辑不得改变刚完成保存的两条记忆');
  await failSaves(null);
  await page.locator('#memory-entry-modal .modal-ft .primary').tap();
  await page.waitForFunction(() => !document.getElementById('memory-entry-modal').classList.contains('open'));
  assert.deepStrictEqual((await state()).entries.slice(1).map(item => item.content), ['米拉记住了洛安的名字', '米拉记住了洛安的约定']);
  await row('米拉记住了洛安的约定').getByRole('button', {name: '删除'}).tap();
  await confirmPrompt();
  await page.waitForFunction(() => !document.querySelector('#mm-memory-structured').textContent.includes('米拉记住了洛安的约定'));
  assert.strictEqual((await state()).entries.filter(item => item.content === '米拉记住了洛安的名字').length, 1, '删除第二条不得误删第一条');

  // Summary editor: a failed save restores the old summary, a successful one replaces it.
  await page.evaluate(() => {
    closeModal('memory-manager-modal');
    openModal('memory-manager-modal');
  });
  await page.locator('#mm-memory-structured').getByRole('button', {name: '编辑'}).first().tap();
  await page.waitForFunction(() => document.getElementById('memory-summary-modal').classList.contains('open'));
  await page.fill('#ms-summary-text', '改写后的历史摘要');
  await failSaves('写入被拒绝');
  await page.locator('#memory-summary-modal .modal-ft .primary').tap();
  await toastShown('保存失败，原摘要已恢复：本地存储写入失败');
  assert.strictEqual((await state()).summary, '原历史摘要');
  await failSaves(null);
  await page.locator('#memory-summary-modal .modal-ft .primary').tap();
  await page.waitForFunction(() => !document.getElementById('memory-summary-modal').classList.contains('open'));
  assert.strictEqual((await state()).summary, '改写后的历史摘要');
  await page.evaluate(() => closeModal('memory-manager-modal'));

  // Review before writing: only ticked changes are written, a failed save restores the old memory,
  // and a conversation edited meanwhile drops the result.
  const review = () => page.evaluate(async () => {
    requestStructuredJson = async (_prompt, input) => {
      const parsed = JSON.parse(input);
      if (parsed.schema_version === 'memory_lifecycle_v2')
        return {operations: parsed.candidates.map(item => ({candidate_index: item.candidate_index, action: 'add', target_id: ''}))};
      return {
        history_outline: '二人早已相识。',
        recent_history_summary: '米拉与洛安在月门前会合。',
        long_term_entries: [
          {type: 'key_event', content: '米拉与洛安在月门前会合', subject: '米拉', object: '洛安', importance: 4},
          {type: 'relationship_change', content: '洛安开始信任米拉', subject: '洛安', object: '米拉', importance: 4}
        ]
      };
    };
    const char = getChar(), sess = getActiveSession(char.id), plan = memoryV5CompressionPlan(sess, 10);
    const result = await summarizeMessagesToMemory(char, plan.source, false, 0, sess.id, {review: true, sourceName: 'manual'});
    if (!result.review) return {pending: false, opened: false, error: result.error};
    return {pending: result.pending === true, opened: openMemoryReview(result.review)};
  });
  assert.deepStrictEqual(await review(), {pending: true, opened: true});
  await page.waitForFunction(() => document.getElementById('memory-review-modal').classList.contains('open'));
  assert.strictEqual(await page.locator('#memory-review-body .memory-review-pick').count(), 2);
  await page.locator('#memory-review-body .memory-review-item', {hasText: '洛安开始信任米拉'}).locator('input').uncheck();
  await failSaves('存储空间不足');
  await page.locator('#memory-review-modal .modal-ft .primary').tap();
  await toastShown('写入失败，摘要和辅助记忆未改变：本地存储写入失败');
  current = await state();
  assert.strictEqual(current.summary, '改写后的历史摘要');
  assert.strictEqual(current.entries.length, 2, '写入失败后辅助记忆保持原样');
  assert.strictEqual(await page.evaluate(() => document.getElementById('memory-review-modal').classList.contains('open')), true, '写入失败时预览保留，可再次确认');
  await failSaves(null);
  await page.locator('#memory-review-modal .modal-ft .primary').tap();
  await toastShown('较早对话已整理');
  current = await state();
  assert.strictEqual(current.summary, '久远剧情概览：二人早已相识。 近期较早剧情：米拉与洛安在月门前会合。');
  assert.deepStrictEqual(current.entries.map(item => item.content), ['米拉在月门前立下约定', '米拉记住了洛安的名字', '米拉与洛安在月门前会合'], '取消勾选的变更不写入');

  await page.evaluate(() => { getActiveSession('mm-char').memoryStore.historySummary = null; });
  assert.deepStrictEqual(await review(), {pending: true, opened: true});
  await page.evaluate(() => { getActiveSession('mm-char').msgs[3].content = '已被改写的原文'; });
  await page.locator('#memory-review-modal .modal-ft .primary').tap();
  await toastShown('这段对话在确认前已改变，本次整理结果已丢弃');
  assert.strictEqual(await page.evaluate(() => document.getElementById('memory-review-modal').classList.contains('open')), false);
  assert.strictEqual((await state()).entries.length, 3, '预览失效后不写入任何变更');

  // Direct-write path (/summarize style): stale source skips writing, save failure rolls back,
  // while late cancellation during persistence preserves the already-applied store.
  const directWrite = await page.evaluate(async () => {
    const char = getChar(), sess = getActiveSession(char.id), plan = memoryV5CompressionPlan(sess, 10);
    const storeBefore = sess.memoryStore;
    const prevReq = requestStructuredJson;
    let mutateOnRequest = false;
    requestStructuredJson = async () => {
      if (mutateOnRequest) sess.msgs[3].content = '直写途中被修改';
      return {history_outline: '旧概览。', recent_history_summary: '直写后的近期摘要。', long_term_entries: []};
    };
    try {
      mutateOnRequest = true;
      const staleRes = await summarizeMessagesToMemory(char, plan.source, false, 0, sess.id, {review: false, sourceName: 'manual'});
      const staleKept = sess.memoryStore === storeBefore && sess.memoryStore.historySummary === null;
      sess.msgs[3].content = '已被改写的原文';

      mutateOnRequest = false;
      window.__saveFailure = '直写落盘失败';
      const failedRes = await summarizeMessagesToMemory(char, plan.source, false, 0, sess.id, {review: false, sourceName: 'manual'});
      const failedRolledBack = sess.memoryStore === storeBefore && sess.memoryStore.historySummary === null;
      window.__saveFailure = null;

      const controller = new AbortController();
      const realSave = saveData;
      saveData = async () => {
        controller.abort();
        throw new Error('保存阶段迟到取消');
      };
      let lateRes;
      try {
        lateRes = await summarizeMessagesToMemory(char, plan.source, false, 0, sess.id, {review: false, controller, sourceName: 'manual'});
      } finally {
        saveData = realSave;
      }
      const latePreserved = sess.memoryStore !== storeBefore && sess.memoryStore.historySummary.text === '久远剧情概览：旧概览。 近期较早剧情：直写后的近期摘要。';
      sess.memoryStore = storeBefore;
      await saveData('sessions', {urgent: true});
      return {
        staleRes: {processed: staleRes.processed, stale: staleRes.stale === true, staleKept},
        failedRes: {processed: failedRes.processed, cancelled: failedRes.cancelled === true, failedRolledBack},
        lateRes: {processed: lateRes.processed, cancelled: lateRes.cancelled === true, latePreserved},
      };
    } finally {
      requestStructuredJson = prevReq;
    }
  });
  assert.deepStrictEqual(directWrite.staleRes, {processed: false, stale: true, staleKept: true});
  assert.deepStrictEqual(directWrite.failedRes, {processed: false, cancelled: false, failedRolledBack: true});
  assert.deepStrictEqual(directWrite.lateRes, {processed: false, cancelled: true, latePreserved: true});

  // Data safety: legacy duplicate IDs retain every body/reference, and automatic capacity only
  // evicts proven unmaintained derivatives. Manual edits and disabled entries survive save/load.
  const capacity = await page.evaluate(async () => {
    const sess = createBlankSession('容量保护', 'capacity-session');
    const entry = (id, extra = {}) => memoryV5NormalizeLongTerm(Object.assign({
      id, type: 'key_event', content: `共同约定${id}`, importance: 5, origin: 'summary', userMaintained: false,
    }, extra), sess.id);
    sess.memoryStore.longTermEntries = [entry('duplicate'), entry('duplicate', {content: '另一条正文'}), entry('link', {relatedIds: ['duplicate'], supersededBy: 'duplicate'})];
    const normalized = ensureSessionMemoryStore(sess), ids = normalized.longTermEntries.map(item => item.id);
    const identity = {ids, bodies: normalized.longTermEntries.map(item => item.content), links: normalized.longTermEntries[2].relatedIds, supersededBy: normalized.longTermEntries[2].supersededBy};
    const normalizedBefore = JSON.stringify(normalized);
    ensureSessionMemoryStore(sess);
    identity.stable = JSON.stringify(sess.memoryStore) === normalizedBefore;
    const protectedEntries = [
      entry('manual', {origin: 'manual', importance: 1, userMaintained: true}),
      entry('edited', {importance: 1, userMaintained: true}),
      entry('disabled', {importance: 1, status: 'archived', active: false, userMaintained: true}),
      entry('unknown', {importance: 1, userMaintained: undefined}),
    ];
    sess.memoryStore.longTermEntries = protectedEntries.concat(Array.from({length: 1001}, (_, i) => entry(`auto${i}`)));
    memoryV5ApplyBatch(sess.memoryStore, {
      historySummary: memoryV5NormalizeHistorySummary({text: '容量保护摘要', sourceStartSeq: 1, sourceEndSeq: 1}, sess.id), entries: [],
    });
    D.chats['mm-char'].sessions.push(sess);
    await saveData('sessions', {urgent: true});
    const loaded = (await YeyuRepository.readAll()).data.chats['mm-char'].sessions.find(item => item.id === sess.id).memoryStore;
    return {identity, protectedRows: loaded.longTermEntries.filter(item => protectedEntries.some(row => row.id === item.id)).map(item => ({id: item.id, status: item.status, userMaintained: item.userMaintained})), derivedCount: loaded.longTermEntries.filter(item => item.origin === 'summary' && item.userMaintained === false).length};
  });
  assert.strictEqual(new Set(capacity.identity.ids).size, 3);
  assert.deepStrictEqual(capacity.identity.bodies, ['共同约定duplicate', '另一条正文', '共同约定link']);
  assert.deepStrictEqual(capacity.identity.links, capacity.identity.ids.slice(0, 2));
  assert.strictEqual(capacity.identity.supersededBy, capacity.identity.ids[0]);
  assert.strictEqual(capacity.identity.stable, true);
  assert.deepStrictEqual(capacity.protectedRows, [
    {id: 'manual', status: 'active', userMaintained: true}, {id: 'edited', status: 'active', userMaintained: true},
    {id: 'disabled', status: 'archived', userMaintained: true}, {id: 'unknown', status: 'active', userMaintained: undefined},
  ]);
  assert.strictEqual(capacity.derivedCount, 1000);

  // Rewriting a reply retires what was summarised from it and leaves what the user typed in; a long reply
  // reaches the model whole, and only a message larger than a whole batch is shortened and named.
  const longReplies = await page.evaluate(async () => {
    const char = getChar(), sess = createBlankSession('长回复', 'long-session');
    const reply = seq => '甲'.repeat(2600) + `【第${seq}条中段】` + '乙'.repeat(2400);
    sess.msgs = Array.from({length: 40}, (_, i) => ({seq: i + 1, role: i % 2 ? 'assistant' : 'user', content: reply(i + 1)}));
    sess.nextMessageSeq = 41;
    D.chats[char.id].sessions.push(sess);
    const entry = (id, origin) => memoryV5NormalizeLongTerm({id, type: 'key_event', content: `约定${id}`, origin, sourceStartSeq: 40, sourceEndSeq: 40, sourceHash: 'h'}, sess.id);
    ensureSessionMemoryStore(sess).longTermEntries = [entry('typed', 'manual'), entry('derived', 'summary')];
    rollbackMemoryDependencies(char.id, sess, sess.msgs[39]);
    const kept = sess.memoryStore.longTermEntries.map(row => [row.id, row.status]);
    const inputs = [], realRequest = requestStructuredJson;
    requestStructuredJson = async (_prompt, input) => {
      inputs.push(JSON.parse(input).new_messages);
      return {history_outline: '', recent_history_summary: '长回复摘要', long_term_entries: []};
    };
    const summarize = async () => {
      const plan = memoryV5CompressionPlan(sess, 40);
      const {review} = await summarizeMessagesToMemory(char, plan.source, false, 0, sess.id, {review: true});
      return {size: plan.source.length, html: memoryReviewBodyHtml(review, sess.memoryStore)};
    };
    try {
      const first = await summarize();
      const whole = inputs[0].every((row, i) => row.content === memoryV5MessageContent(sess.msgs[i]) && row.content.includes(`【第${i + 1}条中段】`));
      sess.msgs[0].content = '巨'.repeat(MEMORY_V5_SOURCE_MAX_CHARS + 1);
      const second = await summarize();
      // A finished side story is summarised with the message it hangs on: the pair waits together when it does not fit.
      const text = (seq, length) => ({seq, role: 'user', content: '字'.repeat(length)});
      sess.msgs = [text(1, MEMORY_V5_SOURCE_MAX_CHARS - 36000), text(2, 35900),
        {seq: 6, role: 'user', kind: 'branch-return', branchReturnSummary: true, returnMode: 'completed_side_story', branchPointSeq: 2, content: '支'.repeat(500)},
        text(3, 10), text(4, 10), text(5, 10)];
      const anchored = memoryV5CompressionPlan(sess, 40, {...D.settings, recentMsgLimit: 2});
      const paired = {anchor: memoryV5MessageHistorySeq(sess, sess.msgs[2]), batch: anchored && anchored.source.map(row => row.seq)};
      return {kept, paired, first: first.size, firstNotice: first.html.includes('只读了开头和结尾'), whole, second: second.size, secondNotice: second.html.includes('第 1 条消息太长')};
    } finally {
      requestStructuredJson = realRequest;
    }
  });
  assert.deepStrictEqual(longReplies, {
    kept: [['typed', 'active'], ['derived', 'stale']],
    paired: {anchor: 2, batch: [1]},
    first: 19, firstNotice: false, whole: true, second: 1, secondNotice: true,
  });

  assert.deepStrictEqual(pageErrors, [], `页面脚本错误：${pageErrors.join('\n')}`);
  assert.deepStrictEqual(consoleErrors, [], `控制台错误：${consoleErrors.join('\n')}`);
  console.log(JSON.stringify({memoryManagerActions: true, saveFailureRollback: true, uniqueIdentities: true, protectedCapacity: true, reviewWrite: true, realPage: true}));
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
