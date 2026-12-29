'use strict';

// Conversations are stored one record per session (schema 5), next to an index; one whose sessions have no ids of
// their own is stored whole. Startup reads only the open conversation and the rest on demand; a save writes only
// the sessions that changed and never treats a conversation it has not read as empty or deleted, nor
// retires media such a conversation still uses; a recovery snapshot taken while only part of the library was
// read restores without touching the rest.
const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {Library} = require('./tavern_server');
const {waitForAppReady} = require('./helpers/app-ready');
const {storedRows, fillStore} = require('./helpers/library');

const KEEPER = 'keeper', RISU = 'risu', PLAIN = 'plain', ORPHAN = 'gone-character';
const sessionKey = (char, session) => JSON.stringify(['session', char, session]);

// A library with every shape of conversation: branches that share an image and an attachment, a Risu inlay, a
// conversation whose character is gone and one whose session has no id. Returns the last two as they were given.
async function seedLibrary({KEEPER, RISU, PLAIN, ORPHAN}) {
  const picture = colour => {
    const canvas = Object.assign(document.createElement('canvas'), {width: 1, height: 1}), context = canvas.getContext('2d');
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    return new Promise(resolve => canvas.toBlob(resolve));
  };
  const card = (id, name) => Object.assign(parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name, description: name + '的设定。', first_mes: '灯塔的门开了。'}}), {id});
  const chat = (id, name, lines, more) => Object.assign(createBlankSession(name, id), {greetingChosen: true, creatorNotesSeen: true, nextMessageSeq: lines.length + 1,
    msgs: lines.map((content, index) => ({seq: index + 1, role: index % 2 ? 'user' : 'assistant', content, time: 1700000000000 + index}))}, more);
  const main = chat('main', '主线', ['灯塔的门开了。', '还有船吗？', '等雨停。', '我能留下吗？', '阁楼还空着。'], {tavernHelperMetadata: {},
    dataBankAttachments: [{id: 'chat-file', url: 'yeyu-attachment:chat-file', name: '会话资料.txt', text: '会话资料正文'}]});
  main.msgs[2].images = [{id: 'shared-image', mime: 'image/png', blob: await picture('#c33')}];
  main.msgs[4].images = [{id: 'main-only-image', mime: 'image/png', blob: await picture('#33c')}];
  const second = chat('second', '第二个对话', ['第二个对话开场。', '你好。']);
  const inlay = chat('risu-session', 'Risu 对话', ['你好 {{inlay::risu-inlay}}'],
    {risu: {chatVars: {flag: '1'}, inlays: {'risu-inlay': {id: 'risu-inlay', mime: 'image/png', blob: await picture('#3c3')}}}});
  const alone = {
    orphan: {activeSid: 'orphan-session', sessions: [chat('orphan-session', '孤儿对话', ['孤儿消息'])]},
    plain: {activeSid: null, sessions: [{name: '无编号的对话', msgs: [{seq: 1, role: 'user', content: '没有 id'}], odd: true}]},
  };
  const library = Object.assign(defaults(), {
    characters: [card(KEEPER, '守夜人'), card(RISU, 'Risu 角色'), card(PLAIN, '无编号角色')],
    currentCharId: KEEPER,
    chats: {[KEEPER]: {activeSid: 'main', futureBoxField: 'box', sessions: [main, second]}, [RISU]: {activeSid: 'risu-session', sessions: [inlay]},
      [PLAIN]: structuredClone(alone.plain), [ORPHAN]: structuredClone(alone.orphan)},
  });
  library.worldBook.categories = [{id: 'book', name: '灯塔志', boundCharIds: [KEEPER], entries: []}];
  await flushPendingSave();
  const sections = ['meta', 'characters', 'personas', 'worldbook', 'sessions', 'wheels'];
  await YeyuRepository.save(library, {sections});
  // Branched off after the third message, once its media is stored: both go by the same records from here on.
  const branch = Object.assign(structuredClone(main), {id: 'branch', name: '主线 · 支线 1', parentSessionId: 'main'});
  branch.msgs.splice(3);
  library.chats[KEEPER].sessions.splice(1, 0, branch);
  await YeyuRepository.save(library, {sections});
  return alone;
}

let browser, server;
(async () => {
  const library = new Library();
  server = createAssetServer(path.resolve(__dirname, '../../app/src/main/assets'), {library});
  const port = await listenOnBrowserSafePort(server);
  const origin = `http://127.0.0.1:${port}`;
  browser = await loadPlaywright().chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const stored = () => storedRows(library);
  const storedSessions = () => new Map(stored().sessions);
  const mediaKeys = () => library.keys('media');
  const readChats = () => page.evaluate(async () => JSON.parse(JSON.stringify((await YeyuRepository.readAll()).data.chats)));

  // ① One record per conversation and an index; a box whose session has no id is one record.
  await page.goto(origin + '/index.html');
  await waitForAppReady(page);
  const alone = await page.evaluate(seedLibrary, {KEEPER, RISU, PLAIN, ORPHAN});
  assert.deepStrictEqual(library.keys('sessions'), [JSON.stringify(['box', PLAIN]), sessionKey(ORPHAN, 'orphan-session'), sessionKey(KEEPER, 'branch'),
    sessionKey(KEEPER, 'main'), sessionKey(KEEPER, 'second'), sessionKey(RISU, 'risu-session'), 'index'], '每个会话一条记录，会话缺编号的角色盒整盒保存');
  const whole = await readChats();
  assert.deepStrictEqual([whole[ORPHAN], whole[PLAIN]], [alone.orphan, alone.plain], '孤儿角色与无编号会话原样保存');
  assert.deepStrictEqual([whole[KEEPER].futureBoxField, whole[KEEPER].sessions.map(row => row.id)], ['box', ['main', 'branch', 'second']]);

  // ② Startup reads only the open conversation; the rest of its character follows, other characters on demand.
  await page.reload();
  await waitForAppReady(page);
  const opened = await page.evaluate(() => {
    let unreadError = '';
    try { getActiveSession('risu'); } catch (error) { unreadError = error.message; }
    return {
      current: getChar().id, session: getActiveSession(getChar().id).id,
      held: getSessions(getChar().id).sessions.map(row => row.id),
      risu: YeyuRepository.chatBoxStatus('risu'), unreadError,
      inMemory: Object.keys(D.chats).sort(),
    };
  });
  assert.deepStrictEqual(opened.held, ['main', 'branch', 'second'], '打开角色的全部会话按存储顺序读入');
  assert.strictEqual(opened.risu, 'stored', '其他角色的对话未读入');
  assert.match(opened.unreadError, /还没有读取完成/, '未读入的对话不得被当作空对话');
  assert.deepStrictEqual(opened.inMemory, [KEEPER], '启动只持有打开的角色');

  // ③ Writing one conversation writes only its record (and the index); no media store write.
  await page.evaluate(() => flushPendingSave());
  const quiet = stored();
  await page.evaluate(async () => {
    const session = getSessions('keeper').sessions.find(row => row.id === 'second');
    session.msgs[1].content = '改过的一句。';
    await saveData('sessions', {urgent: true});
  });
  const edited = stored();
  const quietSessions = new Map(quiet.sessions);
  const changed = edited.sessions.filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(quietSessions.get(key))).map(([key]) => key);
  assert.deepStrictEqual(changed.filter(key => key !== 'index'), [sessionKey(KEEPER, 'second')], '单会话保存只写该会话（及索引）');
  assert.deepStrictEqual(edited.media, quiet.media, '普通保存不动媒体');

  // ④ Removing a branch keeps the image and attachment it shared with its parent; removing the last
  // reference retires the bytes; media of conversations not read (the Risu inlay) stays.
  await page.evaluate(async () => {
    const box = getSessions('keeper');
    box.sessions.splice(box.sessions.findIndex(row => row.id === 'branch'), 1);
    await saveData('sessions', {urgent: true});
  });
  assert.ok(!storedSessions().has(sessionKey(KEEPER, 'branch')), '已读入且删除的会话记录被删除');
  assert.deepStrictEqual(mediaKeys(), ['attachment:keeper~003amain:chat-file', 'inlay:risu-inlay:image', 'message-image:main-only-image:image', 'message-image:shared-image:image'], '仍被引用的媒体保留');
  await page.evaluate(async () => {
    const main = getSessions('keeper').sessions.find(row => row.id === 'main');
    main.msgs.find(row => row.seq === 5).images = [];
    await saveData('sessions', {urgent: true});
  });
  assert.deepStrictEqual(mediaKeys(), ['attachment:keeper~003amain:chat-file', 'inlay:risu-inlay:image', 'message-image:shared-image:image'],
    '最后一个引用移除后媒体回收，未读入会话与他会话的媒体不被回收');

  // ⑤ A save never overwrites a conversation it has not read, even if memory claims one: the invented box
  // is not written, the save still succeeds (no recovery snapshot), and the stored conversation stays.
  const refused = await page.evaluate(async () => {
    D.chats.risu = {activeSid: 'fake', sessions: [createBlankSession('伪造', 'fake')]};
    getSessions('keeper').sessions.find(row => row.id === 'main').msgs[0].schema5Touched = true;
    await saveData('sessions', {urgent: true});
    return {snapshot: localStorage.getItem(FALLBACK_KEY), mode: _storageHealth.lastSaveMode};
  });
  assert.deepStrictEqual(refused, {snapshot: null, mode: '已保存'}, '未读入角色的伪造对话盒不写入，也不让保存失败');
  assert.deepStrictEqual(storedSessions().get(sessionKey(RISU, 'risu-session')), whole[RISU].sessions[0]);
  assert.ok(!storedSessions().has(sessionKey(RISU, 'fake')));

  // ⑥ The primary write fails and the recovery snapshot keeps what this page held. After a restart the
  // snapshot is written back: its edit lands, the deleted branch stays deleted, unread characters stay intact.
  let makeRoom = fillStore(library, 'sessions');
  await page.evaluate(async () => {
    getSessions('keeper').sessions.find(row => row.id === 'second').msgs[1].content = '只在快照里的一句。';
    await saveData('sessions', {urgent: true});
  });
  makeRoom();
  const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem(FALLBACK_KEY)));
  assert.deepStrictEqual(Object.keys(snapshot.chatHeld).sort(), [KEEPER], '快照记下它持有哪些对话');
  await page.reload();
  await waitForAppReady(page);
  await page.evaluate(() => flushPendingSave());
  assert.strictEqual(await page.evaluate(() => localStorage.getItem(FALLBACK_KEY)), null, '快照补写成功后清除');
  const restored = await readChats();
  assert.strictEqual(restored[KEEPER].sessions.find(row => row.id === 'second').msgs[1].content, '只在快照里的一句。');
  assert.deepStrictEqual(restored[KEEPER].sessions.map(row => row.id), ['main', 'second']);
  for (const id of [RISU, ORPHAN, PLAIN]) assert.deepStrictEqual(restored[id], whole[id], '快照未持有的角色对话保持原样：' + id);

  // ⑦ Entering another character reads its conversations then; its inlay still resolves.
  const entered = await page.evaluate(async () => {
    await selectCharacter('risu');
    const session = getActiveSession('risu');
    const blob = await YeyuRepository.loadMediaBlob(session.risu.inlays['risu-inlay'].mediaKey);
    return {status: YeyuRepository.chatBoxStatus('risu'), session: session.id, inlay: blob && blob.type};
  });
  assert.deepStrictEqual(entered, {status: 'held', session: 'risu-session', inlay: 'image/png'});

  // ⑧ The library cannot be read at startup: the snapshot shows read-only, and only after the user confirms
  // overwriting does it write back, still leaving the characters it never held as they were.
  makeRoom = fillStore(library, 'sessions');
  await page.evaluate(async () => {
    getActiveSession('risu').msgs[0].schema5Edit = '只读期快照';
    await saveData('sessions', {urgent: true});
  });
  makeRoom();
  await context.addInitScript(() => {
    let repository;
    Object.defineProperty(window, 'YeyuRepository', {configurable: true, get: () => repository, set: value => {
      repository = value;
      if (!sessionStorage.getItem('schema5-readable')) value.load = async () => { throw new Error('fixture unreadable library'); };
    }});
  });
  await page.reload();
  await waitForAppReady(page);
  const readOnly = await page.evaluate(async () => {
    const state = {readOnly: _storageHealth.readOnlyFallback, risuEdit: getActiveSession('risu').msgs[0].schema5Edit};
    appConfirm = async () => true;
    // A retry that fails before the stored index can be read keeps what the snapshot says it holds, or the
    // next start would skip its conversations as unread.
    const held = () => JSON.stringify(JSON.parse(localStorage.getItem(FALLBACK_KEY)).chatHeld);
    const heldBefore = held(), {library} = window.YeyuTavern, {read} = library;
    library.read = async reads => {
      if (reads.some(row => row.store === 'sessions')) throw new Error('fixture unreadable');
      return read(reads);
    };
    try {
      await retryPendingPrimarySave();
    } finally {
      library.read = read;
    }
    state.failedRetry = {readOnly: _storageHealth.readOnlyFallback, heldKept: heldBefore !== '{}' && held() === heldBefore};
    await retryPendingPrimarySave();
    sessionStorage.setItem('schema5-readable', '1');
    return state;
  });
  const overwritten = await readChats();
  assert.strictEqual(readOnly.readOnly, true, '主库读取失败时只读展示快照');
  assert.strictEqual(readOnly.risuEdit, '只读期快照');
  assert.deepStrictEqual(readOnly.failedRetry, {readOnly: true, heldKept: true}, '重试失败后快照仍记着它持有哪些对话');
  assert.strictEqual(overwritten[RISU].sessions[0].msgs[0].schema5Edit, '只读期快照', '确认覆盖后快照写回');
  assert.deepStrictEqual(overwritten[KEEPER].sessions.map(row => row.id), ['main', 'second'], '快照持有的角色按快照写回');
  assert.deepStrictEqual(overwritten[PLAIN], whole[PLAIN], '快照未持有的角色对话不被覆盖');

  // ⑨ Writes that touch every conversation read the unread ones first: renaming a quick reply set and a world
  // book retargets bindings stored in a character this page has not read.
  await page.evaluate(async () => {
    sessionStorage.setItem('schema5-readable', '1');
    await selectCharacter('keeper');
    const box = getSessions('keeper');
    box.sessions.find(row => row.id === 'main').quickReply = {setNames: ['旧集合']};
    box.sessions.find(row => row.id === 'second').tavernHelperChatLorebook = '灯塔志';
    await saveData('sessions', {urgent: true});
    await qrUpsertSet(qrNormalizeSet({name: '旧集合', qrList: [{id: 1, label: '一', message: '/echo 一'}]}));
    await selectCharacter('risu');
    await flushPendingSave();
  });
  await page.reload();
  await waitForAppReady(page);
  const renamed = await page.evaluate(async () => {
    const unread = YeyuRepository.chatBoxStatus('keeper');
    await qrRenameSet('旧集合', '新集合');
    await hostWriteRenameWorldbook('灯塔志', '灯塔新志');
    const data = (await YeyuRepository.readAll()).data, sessions = data.chats.keeper.sessions;
    return {unread, set: sessions.find(row => row.id === 'main').quickReply.setNames,
      book: sessions.find(row => row.id === 'second').tavernHelperChatLorebook};
  });
  assert.deepStrictEqual(renamed, {unread: 'stored', set: ['新集合'], book: '灯塔新志'}, '跨对话写入覆盖未读入角色的对话');

  // ⑩ A draft whose character is not read at startup is judged against its stored conversation, not deleted
  // as orphaned: it is saved into the reply it belongs to.
  await page.evaluate(async () => {
    const session = (await YeyuRepository.readAll()).data.chats.keeper.sessions.find(row => row.id === 'second');
    const draft = makeStreamDraftCheckpoint({charId: 'keeper', sessionId: 'second', mode: 'new'}, session,
      {text: '未读入角色的草稿正文。'});
    await persistStreamDraftRecord(draft);
    await flushPendingSave();
  });
  await page.reload();
  await waitForAppReady(page);
  const drafted = await page.evaluate(async () => {
    await new Promise(resolve => setTimeout(resolve, 300));
    await flushPendingSave();
    const data = (await YeyuRepository.readAll()).data;
    return {current: D.currentCharId, saved: JSON.stringify(data.chats.keeper.sessions.find(row => row.id === 'second').msgs).includes('未读入角色的草稿正文。')};
  });
  assert.deepStrictEqual(drafted, {current: RISU, saved: true}, '未读入角色的草稿按所属对话保存，不被当作孤儿删除');

  // ⑪ A read box that memory loses while its character still exists (a rolled-back copy of D.chats) is not
  // a deletion: the save keeps its records and the box is read again on demand.
  const lost = await page.evaluate(async () => {
    await ensureChatBoxes(['keeper']);
    const before = (await YeyuRepository.readAll()).data.chats.keeper.sessions.length;
    const chats = Object.assign({}, D.chats);
    delete chats.keeper;
    D.chats = chats;
    const unreadAtOnce = chatBoxUnread('keeper');
    await saveData(['sessions'], {urgent: true});
    const after = (await YeyuRepository.readAll()).data.chats.keeper;
    const unread = chatBoxUnread('keeper');
    await ensureChatBoxes(['keeper']);
    return {before, unreadAtOnce, after: after ? after.sessions.length : 0, unread, reread: (D.chats.keeper || {sessions: []}).sessions.length};
  });
  assert.ok(lost.before > 0, '对照角色有已存对话');
  assert.deepStrictEqual(lost, {before: lost.before, unreadAtOnce: true, after: lost.before, unread: true, reread: lost.before}, '内存丢失的已读对话立即改回未读，不被当作删除，可重新读回');

  // ⑫ An undefined box in the saved chats is neither written nor taken for a deletion.
  const undefinedBox = await page.evaluate(async () => {
    const before = (await YeyuRepository.readAll()).data.chats.keeper.sessions.length;
    let error = '';
    try {
      await YeyuRepository.save(Object.assign({}, D, {chats: Object.assign({}, D.chats, {keeper: undefined})}), {sections: ['sessions']});
    } catch (caught) {
      error = caught.constructor.name + ':' + caught.message;
    }
    const after = (await YeyuRepository.readAll()).data.chats.keeper;
    return {error, kept: !!after && after.sessions.length === before};
  });
  assert.deepStrictEqual(undefinedBox, {error: '', kept: true}, '空值对话盒不得让保存抛错，也不得删掉已存对话');
  console.log(JSON.stringify({startup: 'open conversation only', save: 'changed session only', media: 'shared and unread kept', refusal: true, snapshot: 'partial restore', readOnly: 'confirmed overwrite', unreadWrites: true, unreadDraft: true, lostBoxKept: true}));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close().catch(() => {});
  if (server) server.close();
});
