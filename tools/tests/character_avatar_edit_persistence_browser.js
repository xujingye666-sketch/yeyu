'use strict';

// An avatar that is stored but cannot be read for a moment is not an avatar the user removed. Opening the editor
// while the media read fails, then saving only a new name once reads work again, must keep the stored avatar
// through media cleanup and a reload. Nor does saving the card touch the greeting of a chat already open on it.
const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {waitForAppReady} = require('./helpers/app-ready');

const PIXEL_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let browser, server;
(async () => {
  server = createAssetServer(path.resolve(__dirname, '../../app/src/main/assets'));
  const port = await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(20000);
  const open = async () => {
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await waitForAppReady(page);
  };
  const storedState = () => page.evaluate(async () => {
    const char = D.characters[0];
    return {name: char.name, mediaKey: (char._media || {}).avatar_image || '', avatar: await loadStoredMediaDataUrl(char, 'avatar_image'),
      blobKeys: await new Promise((resolve, reject) => {
        const request = indexedDB.open(YeyuRepository.DB_NAME || 'TavernAI');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const keys = request.result.transaction('media', 'readonly').objectStore('media').getAllKeys();
          keys.onsuccess = () => { request.result.close(); resolve(keys.result); };
          keys.onerror = () => reject(keys.error);
        };
      })};
  });

  await open();
  await page.evaluate(async avatar => {
    D = defaults();
    const char = parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name: '头像守夜人', description: '守着灯塔。', first_mes: '灯塔的门开了。'}});
    char.id = 'avatar-edit-card';
    char.avatar_image = avatar;
    D.characters = [char];
    D.currentCharId = char.id;
    D.chats = {[char.id]: {activeSid: null, sessions: []}};
    await saveData(['meta', 'characters', 'personas', 'worldbook', 'sessions'], {urgent: true});
  }, PIXEL_PNG);

  await open();
  const before = await storedState();
  assert.ok(before.mediaKey && before.blobKeys.includes(before.mediaKey), '头像应存成媒体 Blob');
  assert.strictEqual(before.avatar, PIXEL_PNG, '重载后头像应能读出');

  // Open the editor while one media read fails, then reads recover and only the name changes.
  const editor = await page.evaluate(async () => {
    const original = YeyuRepository.loadMediaValue;
    let failed = false;
    YeyuRepository.loadMediaValue = async function () {
      if (!failed) { failed = true; throw new Error('fixture media read failed'); }
      return original.apply(this, arguments);
    };
    try { await editCharacter('avatar-edit-card'); } finally { YeyuRepository.loadMediaValue = original; }
    $('c-name').value = '改名守夜人';
    await commitCharacterEditor();
    await saveData(['characters'], {urgent: true});
    return {failed, avatarField: $('c-avatar-data').value};
  });
  assert.ok(editor.failed, '夹具应让打开编辑器时的头像读取失败一次');
  assert.strictEqual(editor.avatarField, '', '读取失败时编辑器不显示头像');

  const afterSave = await storedState();
  assert.strictEqual(afterSave.name, '改名守夜人');
  assert.strictEqual(afterSave.mediaKey, before.mediaKey, '只改名保存不得丢掉头像媒体引用');
  assert.ok(afterSave.blobKeys.includes(before.mediaKey), '媒体清理后头像 Blob 必须仍在');

  await open();
  const reloaded = await storedState();
  assert.strictEqual(reloaded.name, '改名守夜人');
  assert.strictEqual(reloaded.avatar, PIXEL_PNG, '重载应用后原头像仍在');

  const greetings = await page.evaluate(async () => {
    const char = D.characters[0];
    Object.assign(char, {alternate_greetings: ['第二种开场']});
    const session = getActiveSession(char.id);
    session.msgs = [];
    appendOpeningGreeting(char, session, '第二种开场', 1);
    const saveTags = async tags => {
      await editCharacter(char.id);
      $('c-tags').value = tags;
      await commitCharacterEditor();
      return getActiveSession(char.id).msgs.map(message => message.content);
    };
    const chosen = await saveTags('灯塔，海');
    editMessage(0);
    $('edit-msg-content').value = '亲手改写的开场';
    appConfirm = async () => true;
    await saveEditMessage();
    return {chosen, edited: await saveTags('灯塔'), tags: D.characters[0].tags};
  });
  assert.deepStrictEqual(greetings.chosen, ['第二种开场'], '编辑角色不得把已选开场换回第一条');
  assert.deepStrictEqual(greetings.edited, ['亲手改写的开场'], '编辑角色不得覆盖改写过的开场');
  await open();
  assert.strictEqual(await page.evaluate(() => getActiveSession(D.characters[0].id).msgs[0].content), '亲手改写的开场');
  console.log('saving the character editor keeps the stored avatar and the open greeting');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close().catch(() => {});
  if (server) server.close();
});
