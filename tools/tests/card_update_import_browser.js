'use strict';

// Importing a newer copy of a card updates the character it belongs to: the conversations, their variables and
// branches, bindings and what the user added go on under the new card, and the old card waits in the recycle bin. The
// preview says who is updated, never guesses between two of one name, and a cancelled or failed import changes nothing.
const assert = require('node:assert/strict');
const {openStreamPage} = require('./helpers/stream-page');
const {waitForAppReady} = require('./helpers/app-ready');
const mvu = require('./helpers/mvu-stand-in');

const card = (version, more = {}) => ({spec: 'chara_card_v2', spec_version: '2.0', data: {
  name: '灯塔', description: version + '的设定', first_mes: `${version}开场。\n<initvar>{"灯油": 80, "天气": "大风"}</initvar>`, character_version: version,
  character_book: {name: '灯塔手册' + version, entries: [{keys: ['灯'], content: version + '的灯'}]},
  extensions: {world: '灯塔手册' + version, regex_scripts: [{id: 'r', scriptName: version, findRegex: '/甲/g', replaceString: '乙', placement: [2]}],
    tavern_helper: {variables: {初始: version, 音量: 5}, scripts: [{id: 'mvu', name: 'MVU ' + version, type: 'script', enabled: true, content: `import "${mvu.address}"; // ${version}`}]}},
  ...more}});

const stage = (page, ...cards) => page.evaluate(async cards => {
  // Several cards come in one JSON file.
  const [{json, colour}] = cards;
  let file = new File([JSON.stringify(cards.map(row => row.json))], '合集.json', {type: 'application/json'});
  if (colour) {
    const canvas = Object.assign(document.createElement('canvas'), {width: 8, height: 8}), context = canvas.getContext('2d');
    context.fillStyle = colour;
    context.fillRect(0, 0, 8, 8);
    const png = new Uint8Array(await (await new Promise(resolve => canvas.toBlob(resolve))).arrayBuffer());
    // The card goes in a text chunk right after the header: length, type, content, and a checksum nobody reads.
    const text = new TextEncoder().encode('tEXtchara\0' + btoa(unescape(encodeURIComponent(JSON.stringify(json))))), length = new DataView(new ArrayBuffer(4));
    length.setUint32(0, text.length - 4);
    file = new File([png.slice(0, 33), length.buffer, text, new Uint8Array(4), png.slice(33)], '卡.png', {type: 'image/png'});
  }
  openModal('import-modal');
  await handleFileImport({target: {files: [file], value: ''}});
}, cards.map(row => (row.json ? row : {json: row})));
const choices = page => page.locator('.import-update-choice').evaluateAll(rows => rows.map(row => [...row.querySelectorAll('label')].map(label =>
  (label.querySelector('input').checked ? '●' : '○') + label.querySelector('strong').textContent)));
const confirm = page => page.locator('.import-confirm').click();
const imported = page => page.waitForFunction(() => !pending.length && !document.getElementById('import-modal').classList.contains('open'));
const library = page => page.evaluate(async () => {
  await ensureAllChatBoxes();
  for (const box of Object.values(D.chats)) for (const session of box.sessions) delete session.tavernHelperMetadata;
  return JSON.parse(JSON.stringify([D.characters.map(({_mediaBlobs, _mediaDisplay, ...char}) => ({...char, avatar_image: '', background_image: ''})), D.chats, D.worldBook, D.personas, (await YeyuRepository.loadRecycleBin()).length]));
});

const scenarios = {
  // The whole of it on one character that has everything a user can add.
  async 更新后接着聊(page) {
    await page.route('https://scripts.example.test/**', route =>
      route.fulfill({contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body: mvu.source}).catch(() => {}));
    const provide = () => page.evaluate(() => {
      const encoder = new TextEncoder();
      window.fetch = async () => new Response(new ReadableStream({start(controller) {
        for (const value of [JSON.stringify({choices: [{delta: {content: '灯影晃了晃。<JSONPatch>[{"op":"delta","path":"/灯油","value":-7}]</JSONPatch>'}}]}), '{"choices":[{"delta":{},"finish_reason":"stop"}]}', '[DONE]'])
          controller.enqueue(encoder.encode('data: ' + value + '\n\n'));
        controller.close();
      }}), {headers: {'content-type': 'text/event-stream'}});
    });
    const oil = () => page.evaluate(() => getActiveSession(D.currentCharId).msgs.filter(row => row.role === 'assistant')
      .map(row => row.yeyuMvu?.candidates?.[messageActiveSwipeIndex(row)]?.state?.灯油 ?? '无'));
    const until = async expected => {
      await page.waitForFunction(expected => JSON.stringify(getActiveSession(D.currentCharId).msgs.filter(row => row.role === 'assistant')
        .map(row => row.yeyuMvu?.candidates?.[messageActiveSwipeIndex(row)]?.state?.灯油 ?? '无')) === JSON.stringify(expected), expected, {timeout: 12000})
        .catch(async () => assert.deepEqual(await oil(), expected));
    };
    const send = () => page.evaluate(() => { document.getElementById('send_textarea').value = '继续'; return sendMessage(); });
    await page.evaluate(() => {
      window.mvuLog = [];
      window.mvuTimes = {boot: 60, gap: 60, throttle: 0};
      Object.assign(D.settings.providers[0], {apiUrl: 'https://api.example.test/v1', apiKey: 'key', model: 'test-model'});
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
    });
    await stage(page, {json: card('一版'), colour: '#c33'});
    assert.deepEqual(await choices(page), [], '还没有角色时不问');
    await confirm(page);
    await imported(page);
    await page.evaluate(async () => {
      const [char] = D.characters, session = createBlankSession('第一夜', 'main');
      appendOpeningGreeting(char, session, char.first_mes, 0);
      session.greetingChosen = session.creatorNotesSeen = true;
      D.chats[char.id] = {activeSid: 'main', sessions: [session]};
      D.currentCharId = char.id;
      char.creatorNotesShownAt = 1;
      cardScriptLibraryDispose();
      await saveData();
      renderChat();
      updateChatUI();
    });
    await provide();
    await until([80]);
    await send();
    await until([80, 73]);
    // What the user did since: own pictures, an edited description, an entry and a persona of their own, a branch.
    const before = await page.evaluate(async () => {
      const [char] = D.characters, box = D.chats[char.id], branch = structuredClone(box.sessions[0]);
      const picture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      Object.assign(char, {description: '我改过的设定', avatar_image: picture, background_image: picture, favorite: true});
      delete char._media;
      delete char._mediaHash;
      delete char._mediaBlobs;
      Object.assign(char.importMeta, {avatarUserReplaced: true, backgroundUserReplaced: true, backgroundExplicit: true});
      char.extensions.tavern_helper.variables.音量 = 9;
      Object.assign(branch, {id: 'branch', name: '岔路', parentSessionId: 'main'});
      box.sessions.push(branch);
      const book = D.worldBook.categories[0];
      book.entries.push(normalizeWBEntry({keys: ['我'], content: '我加的条目'}));
      normalizeWorldBookCategoryEntryIds(book);
      D.personas = [{id: 'me', name: '我', description: '', avatar_image: '', boundCharIds: [char.id], lorebook: book.name}];
      D.settings.speech = Object.assign({}, D.settings.speech, {characters: {[char.id]: {speed: 1.2}}});
      await saveData();
      return {id: char.id, avatar: char._media.avatar_image, chats: JSON.stringify(box.sessions.map(row => row.msgs.map(msg => [msg.content, msg.yeyuMvu?.candidates?.map(row => row?.state)])))};
    });
    await stage(page, {json: card('二版'), colour: '#33c'});
    assert.deepEqual(await choices(page), [['●更新「灯塔」', '○另存为新角色']]);
    assert.equal(await page.locator('.import-confirm').innerText(), '更新 1 个角色');
    await confirm(page);
    await imported(page);
    const after = await page.evaluate(() => {
      const [char] = D.characters, box = D.chats[char.id];
      return {count: D.characters.length, id: char.id, description: char.description, greeting: char.first_mes.slice(0, 2), regex: char.regexScripts.map(row => row.name),
        script: char.extensions.tavern_helper.scripts[0].name, variables: char.extensions.tavern_helper.variables, raw: char.importMeta.rawCard.data.extensions.tavern_helper.variables,
        avatar: char._media.avatar_image, favorite: char.favorite, world: char.extensions.world,
        books: D.worldBook.categories.map(row => [row.name, row.boundCharIds, row.entries.map(entry => entry.content)]), persona: [D.personas[0].boundCharIds, D.personas[0].lorebook],
        voice: D.settings.speech.characters, chats: JSON.stringify(box.sessions.map(row => row.msgs.map(msg => [msg.content, msg.yeyuMvu?.candidates?.map(row => row?.state)]))), parent: box.sessions[1].parentSessionId};
    });
    assert.deepEqual(after, {count: 1, id: before.id, description: '二版的设定', greeting: '二版', regex: ['二版'], script: 'MVU 二版', variables: {初始: '二版', 音量: 9}, raw: {初始: '二版', 音量: 5},
      avatar: before.avatar, favorite: true, world: '灯塔手册二版', books: [['灯塔手册二版', [before.id], ['二版的灯', '我加的条目']]], persona: [[before.id], '灯塔手册二版'],
      voice: {[before.id]: {speed: 1.2}}, chats: before.chats, parent: 'main'});
    await send();
    await until([80, 73, 66]);
    // The old card comes back as a character of its own and touches nothing of the updated one.
    await page.evaluate(() => flushPendingSave());
    await page.reload();
    await waitForAppReady(page);
    const updated = await library(page);
    await page.evaluate(async () => restoreRecycled((await YeyuRepository.loadRecycleBin())[0].id));
    const [characters, chats, worldBook, personas, left] = await library(page), [, old] = characters;
    assert.deepEqual([characters[0], chats[before.id], personas, left], [updated[0][0], updated[1][before.id], updated[3], 0]);
    assert.deepEqual([characters.length, old.id === before.id, old.description, old.extensions.world, chats[old.id].sessions.length], [2, false, '我改过的设定', '灯塔手册一版', 0]);
    assert.deepEqual(worldBook.categories.map(row => [row.name, row.ownerCharId, row.boundCharIds]), [['灯塔手册二版', before.id, [before.id]], ['灯塔手册一版', old.id, [old.id]]]);
    assert.equal(await page.evaluate(async () => (await YeyuRepository.inspect(D)).missingCount), 0);
  },
  // What the preview has shown is what happens, however the library changes meanwhile, and a card without a book takes
  // the old card's entries out of use.
  async 预览与原角色(page) {
    await page.evaluate(async () => {
      const picture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      // Made in the app, so it never came from a card.
      D.characters = [{id: 'own', name: '灯塔', description: '自己写的', first_mes: '在。', avatar_image: picture, nameAliases: ['老灯'], extensions: {}}, {id: 'twin', name: '灯塔', description: '另一个', first_mes: '在。', extensions: {}}];
      D.currentCharId = 'own';
      await saveData();
      window.ownAvatar = D.characters[0]._media.avatar_image;
    });
    await stage(page, card('一版'));
    assert.deepEqual(await choices(page), [['○更新已有角色', '●另存为新角色']]);
    await page.evaluate(() => deleteCharacterData('twin'));
    assert.equal(await page.locator('.import-confirm').innerText(), '确认导入 1 个角色');
    await confirm(page);
    await imported(page);
    assert.deepEqual(await page.evaluate(() => D.characters.map(row => row.description)), ['自己写的', '一版的设定'], '预览说另存就另存');
    await page.evaluate(() => deleteCharacterData(D.characters[1].id));
    await stage(page, {json: card('二版'), colour: '#33c'});
    assert.deepEqual(await choices(page), [['●更新「灯塔」', '○另存为新角色']]);
    await confirm(page);
    await imported(page);
    assert.deepEqual(await page.evaluate(() => [D.characters[0].description, D.characters[0]._media.avatar_image === window.ownAvatar, D.characters[0].nameAliases.includes('老灯')]), ['二版的设定', true, true]);
    await page.evaluate(async () => {
      const book = D.worldBook.categories.find(row => row.ownerCharId === 'own');
      book.entries.push(normalizeWBEntry({keys: ['我'], content: '我加的条目'}));
      normalizeWorldBookCategoryEntryIds(book);
      await saveData();
    });
    await stage(page, {json: card('三版', {character_book: undefined, extensions: {}}), colour: '#3c3'});
    await confirm(page);
    await imported(page);
    assert.deepEqual(await page.evaluate(() => [D.worldBook.categories.filter(row => worldBookCategoryBoundCharIds(row).includes('own')).map(row => row.entries.map(entry => entry.content)), D.characters[0]._media.avatar_image === window.ownAvatar]),
      [[['我加的条目']], true], '新卡不带书，旧卡的条目不再起作用');
    // Without entries of the reader's own the book goes, and nothing takes up its name by mistake.
    await page.evaluate(async () => {
      const [book] = D.worldBook.categories.filter(row => worldBookCategoryBoundCharIds(row).includes('own'));
      book.entries = [Object.assign(normalizeWBEntry({keys: ['灯'], content: '旧'}), {_rawSource: 'character_card'})];
      getSessions('own').sessions[0].tavernHelperChatLorebook = book.name;
      D.chats.own.sessions[0].msgs.push({role: 'user', seq: 9, content: '在吗'});
      window.bookName = book.name;
      await saveData();
    });
    await stage(page, card('三版半', {character_book: undefined, extensions: {}}));
    await confirm(page);
    await imported(page);
    assert.deepEqual(await page.evaluate(() => [D.worldBook.categories.some(row => row.name === window.bookName), D.chats.own.sessions[0].tavernHelperChatLorebook || '']), [false, '']);
    // Its target gone, a card is not saved as something the reader has not seen.
    await stage(page, card('四版'));
    await page.evaluate(() => deleteCharacterData('own'));
    await confirm(page);
    await page.waitForFunction(() => /已经不在了/.test(document.getElementById('toasts').innerText));
    assert.equal(await page.evaluate(() => D.characters.length), 0);
    // Many cards at once are settled in one go.
    assert.ok(await page.evaluate(async () => {
      D.characters = Array.from({length: 40}, (_, index) => ({id: 'n' + index, name: '灯' + index, description: '', first_mes: '在。', extensions: {}}));
      pending = D.characters.map(row => parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name: row.name, description: '新', first_mes: '在。'}}));
      const from = performance.now();
      settlePendingUpdateTargets();
      return pending.every((row, index) => pendingUpdateTarget(row)?.id === 'n' + index) && performance.now() - from < 500;
    }));
  },
  // A card with a variable schema but without MVU itself has its variables worked out by the app.
  async 只带变量结构的卡(page) {
    const structured = (version, oil, more = '') => card(version, {first_mes: '开场。',
      character_book: {name: '灯塔手册', entries: [{keys: [], comment: '[initvar]', content: '灯油: ' + oil, enabled: false}]},
      extensions: {tavern_helper: {scripts: [{id: 's', name: '结构', type: 'script', enabled: true, content:
        `import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js';\n` +
        `export const Schema = z.object({灯油: z.coerce.number().prefault(0)${more}});\n$(() => { registerMvuSchema(Schema); });`}]}}});
    const reply = () => page.evaluate(async () => {
      const [char] = D.characters, [session] = getSessions(char.id).sessions;
      session.msgs.push({role: 'user', seq: allocateMessageSeq(session), content: '走'}, {role: 'assistant', seq: allocateMessageSeq(session),
        content: '嗯<UpdateVariable><JSONPatch>[{"op":"delta","path":"/灯油","value":-7}]</JSONPatch></UpdateVariable>'});
      await refreshMvuAfterMutation(char, session);
      await saveData();
      return session.msgs.filter(row => row.role === 'assistant').map(row => row.yeyuMvu.candidates[0].state);
    });
    await stage(page, structured('一版', 80));
    await page.locator('input[name="import-mode-0"][value="direct"]').check();
    await confirm(page);
    await imported(page);
    await page.evaluate(async () => {
      const [char] = D.characters, [session] = getSessions(char.id).sessions;
      D.currentCharId = char.id;
      session.greetingChosen = true;
      if (!session.msgs.length) appendOpeningGreeting(char, session, char.first_mes, 0);
      await saveData();
    });
    assert.deepEqual(await reply(), [{灯油: 80}, {灯油: 73}]);
    await stage(page, structured('二版', 500, ', 风力: z.coerce.number().prefault(3)'));
    await page.locator('input[name="import-mode-0"][value="direct"]').check();
    await confirm(page);
    await imported(page);
    assert.deepEqual(await reply(), [{灯油: 80}, {灯油: 73}, {灯油: 66, 风力: 3}], '旧聊天从原来的值接着算');
  },
  async 选谁更新(page) {
    await stage(page, card('一版'), card('一版', {name: '港口', character_book: undefined}));
    await confirm(page);
    await imported(page);
    // One copy each of two cards: each finds its own, and a third of the same name is left alone.
    await stage(page, card('二版'), card('二版', {name: '港口', character_book: undefined}), card('三版'));
    assert.deepEqual(await choices(page), [['●更新「灯塔」', '○另存为新角色'], ['●更新「港口」', '○另存为新角色'], ['○更新已有角色', '●另存为新角色']]);
    assert.equal(await page.locator('.import-confirm').innerText(), '更新 2 个角色，新建 1 个');
    await confirm(page);
    await imported(page);
    assert.deepEqual(await page.evaluate(() => D.characters.map(row => [row.name, row.character_version])), [['灯塔', '二版'], ['港口', '二版'], ['灯塔', '三版']]);
    // Two of one name now: a card of that name is new unless the reader says which.
    const [first, , third] = await page.evaluate(() => D.characters.map(row => row.id));
    await stage(page, card('四版'));
    assert.deepEqual(await choices(page), [['○更新已有角色', '●另存为新角色']]);
    await page.locator('input[name="update-mode-0"][value="update"]').click();
    await page.locator('#app-prompt-modal.open').waitFor();
    assert.equal(await page.locator('#app-prompt-choice label').count(), 3);
    await page.locator('#app-prompt-choice input[value="' + third + '"]').click();
    await page.locator('#app-prompt-ok').click();
    await page.locator('.import-update-choice button').waitFor();
    await confirm(page);
    await imported(page);
    assert.deepEqual(await page.evaluate(() => D.characters.map(row => [row.name, row.character_version])), [['灯塔', '二版'], ['港口', '二版'], ['灯塔', '四版']]);
    // A card under a new name, updated by hand, takes the name and still answers to the old one.
    await stage(page, card('五版', {name: '旧灯塔'}));
    await page.locator('input[name="update-mode-0"][value="update"]').click();
    await page.locator('#app-prompt-choice input[value="' + first + '"]').click();
    await page.locator('#app-prompt-ok').click();
    await page.locator('.import-update-choice button').waitFor();
    await confirm(page);
    await imported(page);
    assert.deepEqual(await page.evaluate(id => { const row = characterById(id); return [row.name, row.character_version, row.nameAliases.includes('灯塔')]; }, first), ['旧灯塔', '五版', true]);
    // Saved as a new one on request.
    await stage(page, card('六版', {name: '港口', character_book: undefined}));
    await page.locator('input[name="update-mode-0"][value="new"]').click();
    await confirm(page);
    await imported(page);
    assert.equal(await page.evaluate(() => D.characters.length), 4);
  },
  async 取消与失败不动原角色(page) {
    await stage(page, {json: card('一版'), colour: '#c33'});
    await confirm(page);
    await imported(page);
    await page.evaluate(async () => {
      const [char] = D.characters;
      D.currentCharId = char.id;
      D.personas = [{id: 'me', name: '我', description: '', avatar_image: '', boundCharIds: [char.id], lorebook: D.worldBook.categories[0].name}];
      getSessions(char.id).sessions[0].msgs.push({role: 'user', seq: 1, content: '点灯。'});
      getSessions(char.id);
      renderChat();
      await saveData();
    });
    const before = await library(page);
    await stage(page, {json: card('二版'), colour: '#33c'});
    await page.evaluate(() => closeModal('import-modal'));
    assert.deepEqual(await library(page), before);
    await stage(page, {json: card('二版'), colour: '#33c'});
    await page.evaluate(() => {
      const {library} = window.YeyuTavern, {commit} = library;
      library.commit = async changes => {
        if (window.full && changes.some(row => row.op === 'put' && row.store === 'worldbook')) throw new DOMException('full', 'QuotaExceededError');
        return commit(changes);
      };
      window.full = true;
    });
    await confirm(page);
    await page.waitForFunction(() => /保存失败/.test(document.getElementById('toasts').innerText));
    assert.deepEqual(await library(page), before, '内存里原样');
    await page.evaluate(() => { window.full = false; });
    await page.reload();
    await waitForAppReady(page);
    assert.deepEqual(await library(page), before, '重启后原样');
  },
};

async function run(name) {
  const {page, close} = await openStreamPage({viewport: {width: 412, height: 900}});
  page.setDefaultTimeout(8000);
  try {
    await page.evaluate(async () => { D = defaults(); await saveData(); });
    await scenarios[name](page);
  } catch (error) {
    error.message = name + '：' + error.message;
    throw error;
  } finally {
    await close();
  }
}
Promise.all(Object.keys(scenarios).filter(name => !process.argv[2] || name === process.argv[2]).map(run)).then(() => {
  console.log('a newer card updates its character and leaves the conversations in place');
}).catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
