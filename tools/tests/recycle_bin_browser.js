'use strict';

// What the user deletes goes to the recycle bin in the save that takes it out of the library, survives a restart and
// media cleanup there, and comes back whole: a character with its conversations, pictures, books, bindings, voice and
// regex scripts, a conversation with its branches. Nothing that is there already is overwritten.
const assert = require('node:assert/strict');
const {openStreamPage} = require('./helpers/stream-page');
const {waitForAppReady} = require('./helpers/app-ready');

const install = async page => {
  await page.evaluate(async () => {
    const picture = colour => {
      const canvas = Object.assign(document.createElement('canvas'), {width: 8, height: 8}), context = canvas.getContext('2d');
      context.fillStyle = colour;
      context.fillRect(0, 0, 8, 8);
      return canvas.toDataURL();
    };
    const blob = async colour => (await fetch(picture(colour))).blob();
    const card = (id, name) => Object.assign(parseCard({spec: 'chara_card_v2', spec_version: '2.0',
      data: {name, description: name + '的设定。', first_mes: name + '开口了。'}}), {id});
    const chat = (id, name, more) => Object.assign(createBlankSession(name, id), {greetingChosen: true, creatorNotesSeen: true}, more);
    const talk = (session, lines) => {
      session.msgs = lines.map((content, index) => ({role: index % 2 ? 'user' : 'assistant', seq: index + 1, time: 1700000000000 + index, content,
        ...(index ? {} : {opening: true})}));
      session.nextMessageSeq = lines.length + 1;
      return session;
    };
    D = defaults();
    const lamp = card('lamp', '守灯人'), other = card('other', '船长');
    lamp.avatar_image = picture('#c33');
    lamp.background_image = picture('#33c');
    lamp.media_assets = [{id: 'stage', name: 'stage', type: 'icon', kind: 'gallery', mime: 'image/png', data_url: picture('#3c3')}];
    lamp.extensions = {world: '灯塔手册'};
    const main = talk(chat('main', '第一夜'), ['夜里。', '点灯。', '灯亮了。']),
      branch = talk(chat('branch', '岔路', {parentSessionId: 'main', branchedAt: 2}), ['夜里。', '点灯。', '灯灭了。']),
      point = talk(chat('point', '存档', {parentSessionId: 'main', checkpoint: true}), ['夜里。', '点灯。']);
    main.msgs[2].images = [{id: 'shot', mime: 'image/png', blob: await blob('#cc3')}];
    main.msgs[1].checkpointSessionId = 'point';
    main.msgs[1].checkpointName = '存档';
    main.memoryStore.facts = main.memoryStore.facts || [];
    main.stscriptVars = {灯油: 73};
    D.characters = [lamp, other];
    D.currentCharId = 'lamp';
    D.chats = {lamp: {activeSid: 'main', sessions: [main, branch, point]}, other: {activeSid: 'o1', sessions: [talk(chat('o1', '船上'), ['起锚。', '走。'])]}};
    D.worldBook.categories = [
      {id: 'own', name: '灯塔手册', color: '#888888', sourceType: 'character_card', ownerCharId: 'lamp', boundCharIds: ['lamp'], entries: [{id: 'e1', keys: ['灯'], content: '铜灯。'}]},
      {id: 'sea', name: '海图', color: '#888888', boundCharIds: ['lamp', 'other'], entries: [{id: 'e2', keys: ['海'], content: '暗礁。'}]},
    ];
    D.worldBook.globalCategoryIds = ['sea'];
    D.personas = [{id: 'me', name: '我', description: '', avatar_image: '', boundCharIds: ['lamp'], lorebook: '海图'}];
    D.settings.speech = Object.assign({}, D.settings.speech, {characters: {lamp: {speed: 1.2}}});
    D.settings.regexScripts = normalizeRegexScriptList([{id: 'r1', scriptName: '灯', findRegex: '/灯/g', replaceString: '灯火', ownerCharacterId: 'lamp'}]);
    D.settings.chatCompletionPresets = [{name: '夜航', preset: presetRawDefault()}, {name: '白昼', preset: presetRawDefault()}];
    await saveData();
  });
};
// The library as it would be stored, without what only depends on the moment.
const library = page => page.evaluate(async () => {
  await ensureAllChatBoxes();
  // What the app fills in on its own as it reads and shows things is in both sides of a comparison.
  sanitizeLoadedData(D);
  await saveData();
  const {data} = await YeyuRepository.readAll();
  const byId = rows => Object.fromEntries(rows.map(row => [row.id, row]));
  data.settings = {speech: data.settings.speech.characters, regex: data.settings.regexScripts, presets: byId(data.settings.chatCompletionPresets.map(row => ({id: row.name, ...row})))};
  data.characters.concat(data.personas).forEach(row => { delete row._mediaBlobs; });
  data.characters = byId(data.characters);
  for (const book of data.worldBook.categories) book.boundCharIds.sort();
  data.worldBook = {books: byId(data.worldBook.categories), global: data.worldBook.globalCategoryIds};
  for (const box of Object.values(data.chats)) {
    for (const session of box.sessions) delete session.tavernHelperMetadata;
    box.sessions = byId(box.sessions);
  }
  delete data.currentCharId;
  return JSON.parse(JSON.stringify(data));
});
const bin = page => page.evaluate(async () => (await YeyuRepository.loadRecycleBin()).map(item => [item.type, item.name, item.id]));
const media = page => page.evaluate(async () => {
  const {mediaCount, missingCount, orphanCount} = await YeyuRepository.inspect(D);
  return {mediaCount, missingCount, orphanCount};
});
const answer = async (page, action, ...answers) => {
  const done = page.evaluate(action);
  done.catch(() => {});
  for (const button of answers) {
    await page.locator('#app-prompt-modal.open').waitFor();
    if (typeof button === 'function') await button();
    await page.locator('#app-prompt-ok').click();
    await page.waitForTimeout(50);
  }
  return done;
};
const clear = async (page, id) => {
  await page.evaluate(id => { window.clearing = clearChat(id); }, id);
  await page.locator('#app-prompt-modal.open').waitFor();
  await page.locator('#app-prompt-ok').click();
  await page.getByRole('button', {name: '开始对话', exact: true}).click();
  await page.evaluate(() => window.clearing);
};
const reload = async page => {
  await page.evaluate(() => flushPendingSave());
  await page.reload();
  await waitForAppReady(page);
};
const restore = (page, name) => page.evaluate(async name => {
  document.getElementById('toasts').replaceChildren();
  await restoreRecycled((await YeyuRepository.loadRecycleBin()).find(item => item.name === name).id);
  return document.getElementById('toasts').innerText;
}, name);

const scenarios = {
  async 角色(page) {
    const before = await library(page), pictures = await media(page);
    assert.deepEqual([pictures.mediaCount, pictures.missingCount, pictures.orphanCount], [4, 0, 0]);
    await answer(page, () => deleteCharacter('lamp'), true);
    const without = await library(page);
    assert.deepEqual([Object.keys(without.characters), Object.keys(without.chats), Object.keys(without.worldBook.books), without.settings.regex.length, without.settings.speech],
      [['other'], ['other'], ['sea'], 0, {}]);
    assert.deepEqual((await bin(page)).map(row => row.slice(0, 2)), [['character', '守灯人']]);
    // A later save cleans up media; so does a start.
    await page.evaluate(() => saveData(['characters', 'sessions']));
    await reload(page);
    assert.deepEqual(await media(page), pictures, '回收站里的图片不被清理');
    assert.match(await restore(page, '守灯人'), /已恢复/);
    await reload(page);
    assert.deepEqual(await library(page), {...before, worldBook: {books: before.worldBook.books, global: ['sea']}}, '恢复后与删除前一致');
    assert.deepEqual([await media(page), await bin(page)], [pictures, []]);
    await page.evaluate(() => selectCharacter('lamp'));
    assert.ok(await page.evaluate(() => YeyuRepository.loadMediaBlob(getActiveSession('lamp').msgs[2].images[0].mediaKey).then(blob => blob.size)) > 0);
  },
  async 清空时后台保存(page) {
    const pictures = await media(page);
    await page.evaluate(() => {
      window.mvuCanRun = () => true;
      window.refreshMvuAfterMutation = async () => {
        await saveData('sessions', {urgent: true});
        const box = (await YeyuRepository.readAll()).data.chats.lamp;
        window.duringClear = [box.sessions.map(row => row.id), (await YeyuRepository.loadRecycleBin()).length];
        return false;
      };
    });
    await clear(page, 'main');
    assert.deepEqual(await page.evaluate(() => window.duringClear), [['main', 'branch', 'point'], 0]);
    await reload(page);
    await restore(page, '第一夜');
    assert.deepEqual(await media(page), pictures);
    assert.ok(await page.evaluate(async () => {
      const image = D.chats.lamp.sessions.find(row => row.id === 'main').msgs[2].images[0];
      return (await YeyuRepository.loadMediaBlob(image.mediaKey)).size > 0;
    }));
  },
  async 同名草稿(page) {
    await page.evaluate(async () => {
      openModal('prompt-manager-modal');
      loadPromptManager();
      _completionPresetDraftActive = '夜航';
      completionPresetRenderFields();
      window.appInput = async () => '夜航2';
      await renamePromptPreset();
      window.appInput = async () => '夜航';
      await createPromptPreset();
    });
    await answer(page, () => deletePromptPreset(), true);
    await page.evaluate(() => savePromptManager());
    assert.ok((await library(page)).settings.presets['夜航2']);
    assert.deepEqual(await bin(page), []);
  },
  async 脚本另存同名预设(page) {
    for (const rename of [false, true]) {
      const name = rename ? '夜航2' : '晨雾';
      await page.evaluate(async ({name, rename}) => {
        openModal('prompt-manager-modal');
        loadPromptManager();
        _completionPresetDraftActive = '夜航';
        completionPresetRenderFields();
        window.appInput = async () => name;
        if (rename) await renamePromptPreset();
        else await createPromptPreset();
        await createPreset(name);
      }, {name, rename});
      await answer(page, () => deletePromptPreset(), true);
      await page.evaluate(() => savePromptManager());
      await reload(page);
      assert.ok((await library(page)).settings.presets[name]);
      assert.deepEqual((await bin(page)).map(row => row[1]), rename ? ['夜航'] : []);
    }
  },
  async 整盒读取(page) {
    for (const box of [{legacy: true}, {sessions: {legacy: true}}]) {
      await page.evaluate(async box => {
        await ensureChatBoxes(['other']);
        D.chats.other = box;
        await saveData('sessions');
      }, box);
      await reload(page);
      await page.evaluate(() => deleteCharacterData('other'));
      await restore(page, '船长');
      assert.deepEqual(await page.evaluate(() => D.chats.other), box);
    }
  },
  async 对话(page) {
    const before = await library(page);
    await answer(page, () => deleteSession('point'), true);
    assert.equal(await page.evaluate(() => getSessions('lamp').sessions[0].msgs[1].checkpointSessionId), undefined);
    await restore(page, '存档');
    assert.deepEqual((await library(page)).chats, before.chats, '支线关系和存档标记都回来');
    // Cleared: the conversation as it was, with its branches; the emptied one stays beside it.
    await clear(page, 'main');
    const cleared = await page.evaluate(() => getSessions('lamp').sessions.map(row => [row.id === 'main', row.msgs.length]));
    assert.deepEqual(cleared, [[false, 1]], '清空后只剩开场白');
    await reload(page);
    await restore(page, '第一夜');
    const restored = (await library(page)).chats.lamp.sessions;
    for (const id of ['main', 'branch', 'point']) assert.deepEqual(restored[id], before.chats.lamp.sessions[id], id);
    assert.equal(Object.keys(restored).length, 4);
    // Nobody wrote in the emptied one: nothing to keep.
    const empty = Object.keys(restored).find(id => !before.chats.lamp.sessions[id]);
    await page.evaluate(id => { window.deleting = deleteSession(id); }, empty);
    await page.locator('#app-prompt-modal.open').waitFor();
    assert.doesNotMatch(await page.locator('#app-prompt-message').innerText(), /回收站|撤销/);
    await page.locator('#app-prompt-ok').click();
    await page.evaluate(() => window.deleting);
    assert.deepEqual(await bin(page), []);
    // Its character is in the bin too: both come back.
    await answer(page, () => deleteSession('branch'), true);
    await answer(page, () => deleteCharacter('lamp'), true);
    await page.evaluate(() => { window.restoring = YeyuRepository.loadRecycleBin().then(items => restoreRecycled(items.find(item => item.type === 'chat').id)); });
    await page.locator('#app-prompt-modal.open').waitFor();
    await page.locator('#app-prompt-ok').click();
    await page.evaluate(() => window.restoring);
    assert.deepEqual((await library(page)).chats, before.chats);
    // Its character is gone for good: the reader picks where it goes.
    await page.evaluate(() => selectCharacter('lamp'));
    await clear(page, 'main');
    await answer(page, () => deleteCharacter('lamp'), true);
    await page.evaluate(async () => YeyuRepository.purgeRecycleBin((await YeyuRepository.loadRecycleBin()).filter(item => item.type === 'character').map(item => item.id)));
    await answer(page, async () => restoreRecycled((await YeyuRepository.loadRecycleBin())[0].id), () => page.locator('#app-prompt-choice label', {hasText: '船长'}).click());
    assert.deepEqual(Object.keys((await library(page)).chats.other.sessions).sort(), ['branch', 'main', 'o1', 'point']);
  },
  async 世界书与预设(page) {
    const before = await library(page);
    await answer(page, () => deleteWBCategory('sea'), true);
    assert.equal(await page.evaluate(() => D.personas[0].lorebook), undefined);
    await restore(page, '海图');
    assert.deepEqual(await library(page), before, '绑定、全局开关和人格的书都回来');
    await answer(page, () => deleteWBCategory('sea'), true);
    await page.evaluate(() => hostWriteCreateWorldbook('海图', [], false));
    assert.match(await restore(page, '海图'), /已有同名世界书/);
    assert.deepEqual(await page.evaluate(() => D.worldBook.categories.map(row => [row.name, row.entries.length])), [['灯塔手册', 1], ['海图', 0], ['海图 #2', 1]]);
    await page.evaluate(() => hostWriteDeleteWorldbook('海图'));
    assert.deepEqual(await bin(page), [], '脚本删的不收');
    // A preset goes when the manager is saved, not before.
    await page.evaluate(() => { openModal('prompt-manager-modal'); loadPromptManager(); _completionPresetDraftActive = '夜航'; completionPresetRenderFields(); });
    await answer(page, () => deletePromptPreset(), true);
    assert.deepEqual(await bin(page), []);
    await page.evaluate(() => savePromptManager());
    assert.deepEqual((await bin(page)).map(row => row.slice(0, 2)), [['preset', '夜航']]);
    await page.evaluate(() => createPreset('夜航'));
    assert.match(await restore(page, '夜航'), /已有同名预设/);
    const presets = (await library(page)).settings.presets;
    assert.deepEqual(Object.keys(presets), ['白昼', '夜航', '夜航（恢复）']);
    assert.deepEqual(presets['夜航（恢复）'].preset, before.settings.presets['夜航'].preset);
  },
  async 存储失败与到期(page) {
    const before = await library(page);
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (window.full && this.name === 'recycle_bin') throw new DOMException('full', 'QuotaExceededError');
        return put.call(this, value, key);
      };
      window.full = true;
    });
    await answer(page, () => deleteCharacter('lamp'), true);
    await answer(page, () => deleteSession('point'), true);
    await clear(page, 'main');
    await page.evaluate(() => { window.full = false; });
    assert.deepEqual([await library(page), await bin(page)], [before, []], '放不进回收站就不删');
    await answer(page, () => deleteCharacter('lamp'), true);
    // 29 days stay, 30 go with their pictures.
    const age = days => page.evaluate(async days => {
      const db = await YeyuRepository.open();
      const item = (await YeyuRepository.loadRecycleBin())[0];
      await new Promise(resolve => { db.transaction('recycle_bin', 'readwrite').objectStore('recycle_bin').put({...item, deletedAt: Date.now() - days * 864e5}, ['item', item.id]).onsuccess = resolve; });
      db.close();
      return (await purgeExpiredRecycleBin()).length;
    }, days);
    assert.equal(await age(29), 1);
    assert.equal((await media(page)).mediaCount, 4);
    assert.equal(await age(30), 0);
    assert.deepEqual(await media(page), {mediaCount: 0, missingCount: 0, orphanCount: 0}, '到期后图片释放');
  },
  // A save that is under way reads the library only later: with a deletion it takes what goes into the bin along.
  async 保存撞上删除(page) {
    const before = await library(page), pictures = await media(page);
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (window.full && (this.name === 'recycle_bin' || window.full === 'all')) throw new DOMException('full', 'QuotaExceededError');
        return put.call(this, value, key);
      };
    });
    for (const full of ['bin', 'all']) {
      const outcome = await page.evaluate(async full => {
        window.full = full;
        D.settings.probe = full;
        const plain = saveData('meta', {urgent: true}).catch(() => {});
        // The recovery snapshot of the first save is being written by the time of the second deletion.
        const failed = await deleteCharacterData('lamp', {deleteOwnedBooks: true}).then(() => false, () => true);
        await plain;
        const snapshot = localStorage.getItem(FALLBACK_KEY);
        return [failed, snapshot ? snapshot.includes('守灯人') : null, D.characters.length];
      }, full);
      assert.deepEqual([outcome[0], outcome[2]], [true, 2], full + '：删除被拒绝，内存里还在');
      assert.notEqual(outcome[1], false, full + '：恢复快照里没有少了这个角色');
      await page.evaluate(async () => { window.full = false; delete D.settings.probe; await saveData(); });
      assert.deepEqual([await library(page), await media(page), await bin(page)], [before, pictures, []], full + '：图片和内容都在');
    }
    // Whatever moment of the first save the deletion meets, it is either stored whole or refused.
    for (let turns = 0; turns < 24; turns += 1) {
      const kept = await page.evaluate(async turns => {
        const save = YeyuRepository.save;
        YeyuRepository.save = async (data, options) => { options.take(); throw new Error('写不进'); };
        const plain = saveData('meta', {urgent: true}).catch(() => {});
        for (let turn = 0; turn < turns; turn += 1) await null;
        const failed = await deleteCharacterData('lamp', {deleteOwnedBooks: true}).then(() => false, () => true);
        await plain;
        const whole = localStorage.getItem(FALLBACK_KEY)?.includes('守灯人') !== false;
        YeyuRepository.save = save;
        await saveData();
        return failed && whole && D.characters.length === 2;
      }, turns);
      assert.ok(kept, '在第 ' + turns + ' 步撞上');
    }
    assert.deepEqual([await library(page), await media(page), await bin(page)], [before, pictures, []]);
    await page.evaluate(() => Promise.all([saveData('meta', {urgent: true}), deleteCharacterData('lamp', {deleteOwnedBooks: true})]));
    assert.deepEqual([(await bin(page)).length, (await media(page)).missingCount, (await media(page)).mediaCount], [1, 0, pictures.mediaCount]);
  },
  // A card that an update replaced comes back beside the character, never in its place.
  async 旧版卡先恢复(page) {
    await page.evaluate(async () => {
      const [lamp] = D.characters;
      D.worldBook.globalCategoryIds.push('own');
      D.worldBook.categories[0].boundCharIds.push('other');
      const next = Object.assign(parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name: '守灯人', description: '新版', first_mes: '新。',
        character_book: {name: '灯塔手册', entries: [{keys: ['灯'], content: '新灯。'}]}}}));
      carryCharacterState(lamp, next, {});
      await commitPreparedCharacterCards([next], {replaceIds: ['lamp'], byUser: true});
      await deleteCharacterData('lamp', {deleteOwnedBooks: true});
    });
    const restore = version => page.evaluate(async version =>
      restoreRecycled((await YeyuRepository.loadRecycleBin()).find(row => row.type === 'character' && row.version === version).id), version);
    await restore(true);
    await restore(false);
    const result = await page.evaluate(() => {
      const now = characterById('lamp'), old = D.characters.find(row => row.id !== 'lamp' && row.name === '守灯人'), book = id => D.worldBook.categories.find(row => row.ownerCharId === id);
      return [now.description, D.chats.lamp.sessions.length, D.personas[0].boundCharIds, D.chats[old.id].sessions.length,
        book(old.id).boundCharIds.map(id => id === old.id), D.worldBook.globalCategoryIds.includes(book(old.id).id), D.worldBook.globalCategoryIds.includes(book('lamp').id)];
    });
    assert.deepEqual(result, ['新版', 3, ['lamp'], 0, [true], false, true]);
  },
  // What comes back keeps to its own books and conversations when others have taken their names.
  async 名字被占用后恢复(page) {
    await page.evaluate(async () => {
      D.chats.lamp.sessions[0].tavernHelperChatLorebook = '灯塔手册';
      await saveData();
      await deleteCharacterData('lamp', {deleteOwnedBooks: true});
      D.worldBook.categories.push({id: 'taken', name: '灯塔手册', color: '#888888', boundCharIds: [], entries: []});
      await saveData();
      await restoreRecycled((await YeyuRepository.loadRecycleBin())[0].id);
    });
    assert.deepEqual(await page.evaluate(() => [D.characters.find(row => row.id === 'lamp').extensions.world, D.chats.lamp.sessions.find(row => row.id === 'main').tavernHelperChatLorebook]
      .map(name => D.worldBook.categories.find(row => row.name === name).id)), ['own', 'own']);
    // All books cleared, a new one takes a name, the old one comes back: who used it uses neither by mistake.
    await page.evaluate(async () => {
      window.appConfirm = async () => true;
      await clearWB();
    });
    assert.deepEqual(await page.evaluate(() => [D.personas[0].lorebook || '', D.chats.lamp.sessions.find(row => row.id === 'main').tavernHelperChatLorebook || '']), ['', '']);
    await page.evaluate(async () => {
      D.worldBook.categories.push({id: 'sea2', name: '海图', color: '#888888', boundCharIds: [], entries: []});
      await saveData();
      await restoreRecycled((await YeyuRepository.loadRecycleBin()).find(row => row.name === '海图').id);
    });
    assert.equal(await page.evaluate(() => D.worldBook.categories.find(row => row.name === D.personas[0].lorebook).id), 'sea');
    // A conversation whose id is taken: its checkpoint link leads to the checkpoint that came back with it.
    await page.evaluate(async () => {
      D.currentCharId = 'lamp';
      const spare = Object.assign(createBlankSession('别的', 'spare'), {greetingChosen: true, msgs: [{role: 'user', seq: 1, content: '无关'}]});
      D.chats.lamp.sessions.push(spare);
      await deleteSession('main');
      spare.id = D.chats.lamp.activeSid = 'point';
      await saveData();
      await restoreRecycled((await YeyuRepository.loadRecycleBin()).find(row => row.type === 'chat').id);
    });
    assert.deepEqual(await page.evaluate(() => {
      const {sessions} = D.chats.lamp, main = sessions.find(row => row.name === '第一夜'), point = sessions.find(row => row.name === '存档');
      return [point.id === 'point', main.msgs[1].checkpointSessionId === point.id, point.parentSessionId === main.id];
    }), [false, true, true]);
  },
  async 旧版数据库(page) {
    const before = await library(page), pictures = await media(page);
    // The database as the version before the recycle bin left it. The page lets go of its own when another replaces it.
    await page.evaluate(async () => {
      const wait = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const db = await YeyuRepository.open(), names = [...db.objectStoreNames].filter(name => name !== 'recycle_bin'), kept = {};
      for (const name of names) {
        const store = db.transaction(name).objectStore(name);
        kept[name] = await Promise.all([wait(store.getAllKeys()), wait(store.getAll())]);
      }
      db.close();
      window.saveData = async () => {};
      await wait(indexedDB.deleteDatabase(YeyuRepository.DB_NAME));
      const request = indexedDB.open(YeyuRepository.DB_NAME, 5);
      request.onupgradeneeded = () => names.forEach(name => {
        const store = request.result.createObjectStore(name);
        kept[name][0].forEach((key, index) => store.put(kept[name][1][index], key));
      });
      (await wait(request)).close();
    });
    await page.reload();
    await waitForAppReady(page);
    assert.deepEqual([await library(page), await media(page), await bin(page)], [before, pictures, []], '升级后逐项不丢');
    await answer(page, () => deleteCharacter('lamp'), true);
    assert.equal((await bin(page)).length, 1);
  },
};

async function run(name) {
  const {page, close} = await openStreamPage({viewport: {width: 412, height: 900}});
  page.setDefaultTimeout(8000);
  try {
    await install(page);
    await reload(page);
    await scenarios[name](page);
  } catch (error) {
    error.message = name + '：' + error.message;
    throw error;
  } finally {
    await close();
  }
}
Promise.all(Object.keys(scenarios).filter(name => !process.argv[2] || name === process.argv[2]).map(run)).then(() => {
  console.log('what the user deletes waits in the recycle bin and comes back whole');
}).catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
