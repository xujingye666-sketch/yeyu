'use strict';

// Conversations are stored one record per session (schema 5). A library v1.1.2 wrote in schema 4 upgrades
// without losing a byte; startup reads only the open conversation and the rest on demand; a save writes only
// the sessions that changed and never treats a conversation it has not read as empty or deleted, nor
// retires media such a conversation still uses; a recovery snapshot taken while only part of the library was
// read restores without touching the rest. The fixture is raw schema 4 stores written by the v1.1.2 code.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {waitForAppReady} = require('./helpers/app-ready');
const fixture = require('../fixtures/schema4_library.json');

const ST = 'schema4-st', RISU = 'schema4-risu', PLAIN = 'schema4-plain';

// In the page: base64 rows back to Blobs and bytes, and stores dumped the same way for comparison.
function pageHelpers() {
  window.__decode = value => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if ('$blob' in value) return new Blob([Uint8Array.from(atob(value.$blob), c => c.charCodeAt(0))], {type: value.type});
      if ('$bytes' in value) return Uint8Array.from(atob(value.$bytes), c => c.charCodeAt(0));
      const out = {};
      for (const key of Object.keys(value)) out[key] = window.__decode(value[key]);
      return out;
    }
    return Array.isArray(value) ? value.map(window.__decode) : value;
  };
  window.__encode = async value => {
    if (value instanceof Blob) return {$blob: btoa(String.fromCharCode(...new Uint8Array(await value.arrayBuffer()))), type: value.type};
    if (value instanceof Uint8Array) return {$bytes: btoa(String.fromCharCode(...value))};
    if (Array.isArray(value)) return Promise.all(value.map(window.__encode));
    if (value && typeof value === 'object') {
      const out = {};
      for (const key of Object.keys(value).sort()) out[key] = await window.__encode(value[key]);
      return out;
    }
    return value;
  };
  window.__dump = async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('TavernAI');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const stores = {};
      for (const name of Array.from(db.objectStoreNames).sort()) {
        stores[name] = await new Promise((resolve, reject) => {
          const tx = db.transaction(name, 'readonly'), store = tx.objectStore(name);
          const keys = store.getAllKeys(), values = store.getAll();
          tx.oncomplete = () => resolve(keys.result.map((key, index) => [key, values.result[index]]));
          tx.onerror = () => reject(tx.error);
        });
        stores[name] = await window.__encode(stores[name]);
      }
      return {version: db.version, stores};
    } finally {
      db.close();
    }
  };
}

function rows(stores, name) {
  return new Map(stores[name].map(([key, value]) => [JSON.stringify(key), value]));
}
function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])]));
  return value;
}

let browser, server;
(async () => {
  server = createAssetServer(path.resolve(__dirname, '../../app/src/main/assets'));
  const port = await listenOnBrowserSafePort(server);
  const origin = `http://127.0.0.1:${port}`;
  browser = await loadPlaywright().chromium.launch();
  const context = await browser.newContext();
  await context.addInitScript(pageHelpers);
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const stored = () => page.evaluate(() => window.__dump());

  // The schema 4 database exactly as v1.1.2 left it.
  await page.goto(origin + '/schema4-seed');
  await page.evaluate(async source => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('TavernAI', 4);
      request.onupgradeneeded = () => Object.keys(source).forEach(name => request.result.createObjectStore(name));
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction(Object.keys(source), 'readwrite');
        Object.entries(source).forEach(([name, list]) => list.forEach(([key, value]) => tx.objectStore(name).put(window.__decode(value), key)));
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
  }, fixture.stores);
  const before = await stored();
  assert.strictEqual(before.version, 4);

  // ⓪ An upgrade whose read-back does not match aborts: the database stays exactly the schema 4 one.
  const abortPage = await context.newPage();
  await abortPage.goto(origin + '/schema4-seed');
  for (const file of ['repository-db', 'repository-media', 'repository-chats', 'repository-bin', 'repository']) {
    let source = fs.readFileSync(path.join(__dirname, `../../app/src/main/assets/js/core/${file}.js`), 'utf8');
    if (file === 'repository-chats') {
      assert.ok(source.includes('function sameStoredValue(a, b) {'), '迁移回读比对函数存在');
      source = source.replace('function sameStoredValue(a, b) {', 'function sameStoredValue(a, b) {\n    return false;');
    }
    await abortPage.addScriptTag({content: source});
  }
  const aborted = await abortPage.evaluate(() => YeyuRepository.readAll().then(() => 'opened', error => String(error && error.message || error)));
  assert.notStrictEqual(aborted, 'opened', '回读不一致时升级必须失败');
  await abortPage.close();
  assert.deepStrictEqual(await stored(), before, '中止的升级不改动 schema 4 数据库');

  // ① The upgrade alone, through the repository and before any app code runs: every store but the
  // conversations is untouched, the meta record only changes its schema number, and the conversations
  // compose back to exactly the old whole record.
  // The repository files from the source tree: a packaged build merges them into its bundle.
  for (const file of ['repository-db', 'repository-media', 'repository-chats', 'repository-bin', 'repository'])
    await page.addScriptTag({content: fs.readFileSync(path.join(__dirname, `../../app/src/main/assets/js/core/${file}.js`), 'utf8')});
  const composed = await page.evaluate(async () => window.__encode((await YeyuRepository.readAll()).data.chats));
  const upgraded = await stored();
  assert.strictEqual(upgraded.version, 6, '数据库升级到最新版本');
  for (const name of ['characters', 'personas', 'worldbook', 'wheel_schemes', 'media', 'vector_cache'])
    assert.deepStrictEqual(upgraded.stores[name], before.stores[name], `升级不得改动 ${name}`);
  const metaBefore = rows(before.stores, 'app_meta'), metaAfter = rows(upgraded.stores, 'app_meta');
  assert.deepStrictEqual([...metaAfter.keys()], [...metaBefore.keys()], '草稿记录原样保留');
  for (const [key, value] of metaBefore) {
    const expected = key === '"state"' ? {...value, schemaVersion: 5} : value;
    assert.deepStrictEqual(metaAfter.get(key), expected, 'app_meta 只改 schema 编号：' + key);
  }
  const wholeRecord = rows(before.stores, 'sessions').get('"all"');
  assert.deepStrictEqual(sorted(composed), sorted(wholeRecord), '升级后的对话逐字段等于旧整包记录（含孤儿角色盒与无编号会话）');
  const sessionKeys = upgraded.stores.sessions.map(([key]) => JSON.stringify(key)).sort();
  assert.ok(!sessionKeys.includes('"all"') && sessionKeys.includes('"index"'), '旧整包记录退役，索引写入');
  assert.ok(sessionKeys.includes(JSON.stringify(['session', ST, 'schema4-branch'])), '每个会话一条记录');
  assert.ok(sessionKeys.includes(JSON.stringify(['box', PLAIN])), '会话缺编号的角色盒整盒保存');

  // ② Startup reads only the open conversation; the rest of its character follows, other characters on demand.
  await page.goto(origin + '/index.html');
  await waitForAppReady(page);
  const opened = await page.evaluate(() => {
    let unreadError = '';
    try { getActiveSession('schema4-risu'); } catch (error) { unreadError = error.message; }
    return {
      current: getChar().id, session: getActiveSession(getChar().id).id,
      held: getSessions(getChar().id).sessions.map(row => row.id),
      risu: YeyuRepository.chatBoxStatus('schema4-risu'), unreadError,
      inMemory: Object.keys(D.chats).sort(),
    };
  });
  assert.deepStrictEqual(opened.held, ['schema4-main', 'schema4-branch', 'schema4-second'], '打开角色的全部会话按存储顺序读入');
  assert.strictEqual(opened.risu, 'stored', '其他角色的对话未读入');
  assert.match(opened.unreadError, /还没有读取完成/, '未读入的对话不得被当作空对话');
  assert.deepStrictEqual(opened.inMemory, [ST], '启动只持有打开的角色');

  // ③ Writing one conversation writes only its record (and the index); no media store write.
  await page.evaluate(() => flushPendingSave());
  const quiet = await stored();
  await page.evaluate(async () => {
    const session = getSessions('schema4-st').sessions.find(row => row.id === 'schema4-second');
    session.msgs[1].content = '改过的一句。';
    await saveData('sessions', {urgent: true});
  });
  const edited = await stored();
  const quietSessions = rows(quiet.stores, 'sessions'), editedSessions = rows(edited.stores, 'sessions');
  const changed = [...editedSessions.keys()].filter(key => JSON.stringify(editedSessions.get(key)) !== JSON.stringify(quietSessions.get(key)));
  assert.deepStrictEqual(changed.filter(key => key !== JSON.stringify('index')), [JSON.stringify(['session', ST, 'schema4-second'])], '单会话保存只写该会话（及索引）');
  assert.deepStrictEqual(edited.stores.media, quiet.stores.media, '普通保存不动媒体');

  // ④ Removing a branch keeps the image and attachment it shared with its parent; removing the last
  // reference retires the bytes; media of conversations not read (the Risu inlay) stays.
  await page.evaluate(async () => {
    const box = getSessions('schema4-st');
    box.sessions.splice(box.sessions.findIndex(row => row.id === 'schema4-branch'), 1);
    await saveData('sessions', {urgent: true});
  });
  let media = (await stored()).stores.media.map(([key]) => key);
  assert.ok(!(await stored()).stores.sessions.some(([key]) => JSON.stringify(key) === JSON.stringify(['session', ST, 'schema4-branch'])), '已读入且删除的会话记录被删除');
  for (const key of ['message-image:shared-image:image', 'attachment:schema4-st~003aschema4-main:chat-file', 'inlay:risu-inlay:image'])
    assert.ok(media.includes(key), '仍被引用的媒体保留：' + key);
  await page.evaluate(async () => {
    const main = getSessions('schema4-st').sessions.find(row => row.id === 'schema4-main');
    main.msgs.find(row => row.seq === 5).images = [];
    await saveData('sessions', {urgent: true});
  });
  media = (await stored()).stores.media.map(([key]) => key);
  assert.ok(!media.includes('message-image:main-only-image:image'), '最后一个引用移除后媒体回收');
  assert.ok(media.includes('inlay:risu-inlay:image') && media.includes('message-image:shared-image:image'), '未读入会话与他会话的媒体不被回收');

  // ⑤ A save never overwrites a conversation it has not read, even if memory claims one: the invented box
  // is not written, the save still succeeds (no recovery snapshot), and the stored conversation stays.
  const refused = await page.evaluate(async () => {
    D.chats['schema4-risu'] = {activeSid: 'fake', sessions: [createBlankSession('伪造', 'fake')]};
    getSessions('schema4-st').sessions.find(row => row.id === 'schema4-main').msgs[0].schema5Touched = true;
    await saveData('sessions', {urgent: true});
    return {snapshot: localStorage.getItem(FALLBACK_KEY), mode: _storageHealth.lastSaveMode};
  });
  assert.deepStrictEqual(refused, {snapshot: null, mode: 'IndexedDB 正常保存'}, '未读入角色的伪造对话盒不写入，也不让保存失败');
  const risuRecord = JSON.stringify(['session', RISU, 'schema4-risu-session']);
  assert.deepStrictEqual(rows((await stored()).stores, 'sessions').get(risuRecord), rows(before.stores, 'sessions').get('"all"')[RISU].sessions[0]);
  assert.ok(!(await stored()).stores.sessions.some(([key]) => JSON.stringify(key) === JSON.stringify(['session', RISU, 'fake'])));

  // ⑥ The primary write fails and the recovery snapshot keeps what this page held. After a restart the
  // snapshot is written back: its edit lands, the deleted branch stays deleted, unread characters stay intact.
  await page.evaluate(async () => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      if (this.name === 'sessions') throw new DOMException('fixture full', 'QuotaExceededError');
      return put.apply(this, arguments);
    };
    try {
      getSessions('schema4-st').sessions.find(row => row.id === 'schema4-second').msgs[1].content = '只在快照里的一句。';
      await saveData('sessions', {urgent: true});
    } finally {
      IDBObjectStore.prototype.put = put;
    }
  });
  const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem(FALLBACK_KEY)));
  assert.deepStrictEqual(Object.keys(snapshot.chatHeld).sort(), [ST], '快照记下它持有哪些对话');
  await page.reload();
  await waitForAppReady(page);
  await page.evaluate(() => flushPendingSave());
  const restored = await page.evaluate(async () => {
    const data = (await YeyuRepository.readAll()).data;
    return {
      snapshotGone: localStorage.getItem(FALLBACK_KEY) === null,
      second: data.chats['schema4-st'].sessions.find(row => row.id === 'schema4-second').msgs[1].content,
      st: data.chats['schema4-st'].sessions.map(row => row.id),
      risu: await window.__encode(data.chats['schema4-risu']),
      orphan: await window.__encode(data.chats['schema4-deleted-character']),
      plain: await window.__encode(data.chats['schema4-plain']),
    };
  });
  assert.strictEqual(restored.snapshotGone, true, '快照补写成功后清除');
  assert.strictEqual(restored.second, '只在快照里的一句。');
  assert.deepStrictEqual(restored.st, ['schema4-main', 'schema4-second']);
  for (const id of [RISU, 'schema4-deleted-character', PLAIN])
    assert.deepStrictEqual(sorted(restored[id === RISU ? 'risu' : id === PLAIN ? 'plain' : 'orphan']), sorted(wholeRecord[id]), '快照未持有的角色对话保持原样：' + id);

  // ⑦ Entering another character reads its conversations then; its inlay still resolves.
  const entered = await page.evaluate(async () => {
    await selectCharacter('schema4-risu');
    const session = getActiveSession('schema4-risu');
    const blob = await YeyuRepository.loadMediaBlob(session.risu.inlays['risu-inlay'].mediaKey);
    return {status: YeyuRepository.chatBoxStatus('schema4-risu'), session: session.id, inlayBytes: blob && blob.size};
  });
  assert.deepStrictEqual(entered, {status: 'held', session: 'schema4-risu-session', inlayBytes: 68});

  // ⑧ The database cannot be read at startup: the snapshot shows read-only, and only after the user confirms
  // overwriting does it write back, still leaving the characters it never held as they were.
  await page.evaluate(async () => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      if (this.name === 'sessions') throw new DOMException('fixture full', 'QuotaExceededError');
      return put.apply(this, arguments);
    };
    try {
      getActiveSession('schema4-risu').msgs[0].schema5Edit = '只读期快照';
      await saveData('sessions', {urgent: true});
    } finally {
      IDBObjectStore.prototype.put = put;
    }
  });
  await context.addInitScript(() => {
    let repository;
    Object.defineProperty(window, 'YeyuRepository', {configurable: true, get: () => repository, set: value => {
      repository = value;
      if (!sessionStorage.getItem('schema5-readable')) value.load = async () => { throw new Error('fixture unreadable database'); };
    }});
  });
  await page.reload();
  await waitForAppReady(page);
  const readOnly = await page.evaluate(async () => {
    const state = {readOnly: _storageHealth.readOnlyFallback, risuEdit: getActiveSession('schema4-risu').msgs[0].schema5Edit};
    appConfirm = async () => true;
    // A retry that fails before the stored index can be read keeps what the snapshot says it holds, or the
    // next start would skip its conversations as unread.
    const held = () => JSON.stringify(JSON.parse(localStorage.getItem(FALLBACK_KEY)).chatHeld);
    const heldBefore = held(), get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function () {
      if (this.name === 'sessions') throw new DOMException('fixture unreadable', 'UnknownError');
      return get.apply(this, arguments);
    };
    try {
      await retryPendingPrimarySave();
    } finally {
      IDBObjectStore.prototype.get = get;
    }
    state.failedRetry = {readOnly: _storageHealth.readOnlyFallback, heldKept: heldBefore !== '{}' && held() === heldBefore};
    await retryPendingPrimarySave();
    sessionStorage.setItem('schema5-readable', '1');
    const data = (await YeyuRepository.readAll()).data;
    return Object.assign(state, {
      written: data.chats['schema4-risu'].sessions[0].msgs[0].schema5Edit,
      plain: await window.__encode(data.chats['schema4-plain']),
      st: data.chats['schema4-st'].sessions.map(row => row.id),
    });
  });
  assert.strictEqual(readOnly.readOnly, true, '主库读取失败时只读展示快照');
  assert.strictEqual(readOnly.risuEdit, '只读期快照');
  assert.deepStrictEqual(readOnly.failedRetry, {readOnly: true, heldKept: true}, '重试失败后快照仍记着它持有哪些对话');
  assert.strictEqual(readOnly.written, '只读期快照', '确认覆盖后快照写回');
  assert.deepStrictEqual(readOnly.st, ['schema4-main', 'schema4-second'], '快照持有的角色按快照写回');
  assert.deepStrictEqual(sorted(readOnly.plain), sorted(wholeRecord[PLAIN]), '快照未持有的角色对话不被覆盖');

  // ⑨ Writes that touch every conversation read the unread ones first: renaming a quick reply set and a world
  // book retargets bindings stored in a character this page has not read.
  await page.evaluate(async () => {
    sessionStorage.setItem('schema5-readable', '1');
    await selectCharacter('schema4-st');
    const box = getSessions('schema4-st');
    box.sessions.find(row => row.id === 'schema4-main').quickReply = {setNames: ['旧集合']};
    box.sessions.find(row => row.id === 'schema4-second').tavernHelperChatLorebook = '灯塔志';
    await saveData('sessions', {urgent: true});
    await qrUpsertSet(qrNormalizeSet({name: '旧集合', qrList: [{id: 1, label: '一', message: '/echo 一'}]}));
    await selectCharacter('schema4-risu');
    await flushPendingSave();
  });
  await page.reload();
  await waitForAppReady(page);
  const renamed = await page.evaluate(async () => {
    const unread = YeyuRepository.chatBoxStatus('schema4-st');
    await qrRenameSet('旧集合', '新集合');
    await hostWriteRenameWorldbook('灯塔志', '灯塔新志');
    const data = (await YeyuRepository.readAll()).data, sessions = data.chats['schema4-st'].sessions;
    return {unread, set: sessions.find(row => row.id === 'schema4-main').quickReply.setNames,
      book: sessions.find(row => row.id === 'schema4-second').tavernHelperChatLorebook};
  });
  assert.deepStrictEqual(renamed, {unread: 'stored', set: ['新集合'], book: '灯塔新志'}, '跨对话写入覆盖未读入角色的对话');

  // ⑩ A draft whose character is not read at startup is judged against its stored conversation, not deleted
  // as orphaned: it is saved into the reply it belongs to.
  await page.evaluate(async () => {
    const session = (await YeyuRepository.readAll()).data.chats['schema4-st'].sessions.find(row => row.id === 'schema4-second');
    const draft = makeStreamDraftCheckpoint({charId: 'schema4-st', sessionId: 'schema4-second', mode: 'new'}, session,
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
    return {current: D.currentCharId, saved: JSON.stringify(data.chats['schema4-st'].sessions.find(row => row.id === 'schema4-second').msgs).includes('未读入角色的草稿正文。')};
  });
  assert.deepStrictEqual(drafted, {current: RISU, saved: true}, '未读入角色的草稿按所属对话保存，不被当作孤儿删除');

  // ⑪ A read box that memory loses while its character still exists (a rolled-back copy of D.chats) is not
  // a deletion: the save keeps its records and the box is read again on demand.
  const lost = await page.evaluate(async () => {
    await ensureChatBoxes(['schema4-st']);
    const before = (await YeyuRepository.readAll()).data.chats['schema4-st'].sessions.length;
    const chats = Object.assign({}, D.chats);
    delete chats['schema4-st'];
    D.chats = chats;
    const unreadAtOnce = chatBoxUnread('schema4-st');
    await saveData(['sessions'], {urgent: true});
    const after = (await YeyuRepository.readAll()).data.chats['schema4-st'];
    const unread = chatBoxUnread('schema4-st');
    await ensureChatBoxes(['schema4-st']);
    return {before, unreadAtOnce, after: after ? after.sessions.length : 0, unread, reread: (D.chats['schema4-st'] || {sessions: []}).sessions.length};
  });
  assert.ok(lost.before > 0, '对照角色有已存对话');
  assert.deepStrictEqual(lost, {before: lost.before, unreadAtOnce: true, after: lost.before, unread: true, reread: lost.before}, '内存丢失的已读对话立即改回未读，不被当作删除，可重新读回');

  // ⑫ An undefined box in the saved chats is neither written nor taken for a deletion.
  const undefinedBox = await page.evaluate(async () => {
    const before = (await YeyuRepository.readAll()).data.chats['schema4-st'].sessions.length;
    let error = '';
    try {
      await YeyuRepository.save(Object.assign({}, D, {chats: Object.assign({}, D.chats, {'schema4-st': undefined})}), {sections: ['sessions']});
    } catch (caught) {
      error = caught.constructor.name + ':' + caught.message;
    }
    const after = (await YeyuRepository.readAll()).data.chats['schema4-st'];
    return {error, kept: !!after && after.sessions.length === before};
  });
  assert.deepStrictEqual(undefinedBox, {error: '', kept: true}, '空值对话盒不得让保存抛错，也不得删掉已存对话');
  console.log(JSON.stringify({upgrade: 'lossless', startup: 'open conversation only', save: 'changed session only', media: 'shared and unread kept', refusal: true, snapshot: 'partial restore', readOnly: 'confirmed overwrite', unreadWrites: true, unreadDraft: true, lostBoxKept: true}));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close().catch(() => {});
  if (server) server.close();
});
