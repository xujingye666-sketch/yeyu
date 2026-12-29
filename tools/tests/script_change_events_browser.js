'use strict';

// What a card script hears about changes in the app outside messages: every event under SillyTavern's name and
// arguments, whichever way the change was made, and nothing for a change that was not saved.
const assert = require('assert');
const {openAppSession} = require('./helpers/app-session');

const script = `
window.heard = [];
const names = ['PERSONA_CREATED', 'PERSONA_CHANGED', 'PERSONA_RENAMED', 'PERSONA_UPDATED', 'PERSONA_DELETED', 'CHARACTER_EDITED', 'CHARACTER_DELETED',
  'WORLDINFO_UPDATED', 'CHAT_DELETED', 'CHATCOMPLETION_MODEL_CHANGED', 'THEME_UPDATED', 'POPUP_OPENED', 'POPUP_CLOSED', 'TTS_JOB_STARTED', 'TTS_AUDIO_READY', 'TTS_JOB_COMPLETE', 'CHAT_LOADED'];
for (const name of names) SillyTavern.eventSource.on(SillyTavern.eventTypes[name], (...args) => window.heard.push([name, ...args]));
window.ready = 0;
SillyTavern.eventSource.on(SillyTavern.eventTypes.APP_READY, () => { window.ready++; });
SillyTavern.eventSource.once(SillyTavern.eventTypes.APP_READY, () => { window.ready++; });
`;
const card = {spec: 'chara_card_v2', spec_version: '2.0', data: {name: '守塔人', description: '守塔。', first_mes: '灯还亮着。',
  extensions: {tavern_helper: {scripts: [{id: 'lamp', name: '灯', type: 'script', enabled: true, content: script}]}}}};

(async () => {
  const app = await openAppSession({timeout: 15000}), {page} = app;
  // What was heard since the last look, once `count` events came.
  const heard = async (count, view = row => row) => {
    await page.waitForFunction(count => _cardScriptLibraryLive.frame.contentWindow.heard.length >= count, count);
    await page.waitForTimeout(60);
    const rows = await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.heard.splice(0).map(row => row.map(value => {
      if (value instanceof Blob) return 'blob';
      if (value && value.dlg) return 'popup';
      return JSON.parse(JSON.stringify(value, (key, inner) => inner instanceof Blob ? 'blob' : inner));
    })));
    return rows.map(view);
  };
  try {
    const {id} = await app.importCard({name: '守塔人.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(card))});
    await app.enterCharacter(id);
    await page.waitForFunction(() => _cardScriptLibraryLive?.frame.contentWindow.heard?.some(row => row[0] === 'CHAT_LOADED'));
    assert.strictEqual(await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.ready), 2, '应用早已就绪，晚来的也立刻听到');
    const [loaded] = await heard(1);
    assert.strictEqual(loaded[1].detail.character.name, '守塔人');

    // The page's own editor makes a persona; it becomes the one in use.
    const persona = await page.evaluate(async () => {
      resetPersonaModal(); $('p-name').value = '阿灯'; $('p-desc').value = '来访者';
      await commitPersonaEditor(); return D.personas[0].id;
    });
    assert.deepStrictEqual(await heard(2), [
      ['PERSONA_CREATED', {avatarId: persona, name: '阿灯', description: '来访者', title: ''}], ['PERSONA_CHANGED', persona]]);
    await page.evaluate(async () => { $('p-name').value = '老灯'; $('p-desc').value = '老友'; await commitPersonaEditor(); });
    assert.deepStrictEqual(await heard(2), [['PERSONA_RENAMED', {avatarId: persona, oldName: '阿灯', newName: '老灯'}], ['PERSONA_UPDATED', persona]]);

    // What a save did not write is not told, though it stands in memory.
    await page.evaluate(async () => { D.personas[0].desc = '还没存'; await saveData('sessions'); });
    await page.waitForTimeout(120);
    assert.deepStrictEqual(await heard(0), []);
    await page.evaluate(() => saveData('personas'));
    assert.deepStrictEqual(await heard(1), [['PERSONA_UPDATED', persona]]);

    // A change taken back because it could not be saved is not told.
    await page.evaluate(async () => {
      $('p-name').value = '不该听到';
      const save = saveData; saveData = () => Promise.reject(new Error('磁盘已满'));
      await commitPersonaEditor(); saveData = save;
      await saveData('personas');
    });
    await page.waitForTimeout(150);
    assert.deepStrictEqual(await heard(0), []);

    // What is told is what the save wrote, not what has changed again since; a preset goes without its proxy's password.
    const told = await page.evaluate(async () => {
      const frame = _cardScriptLibraryLive.frame.contentWindow, on = frame.SillyTavern.eventSource, types = frame.SillyTavern.eventTypes, got = [];
      const edited = value => got.push(value.detail.character.description), saved = value => got.push(JSON.stringify(value)), settings = () => got.push('settings');
      const wait = () => new Promise(done => setTimeout(done, 30));
      on.on(types.CHARACTER_EDITED, edited);
      getChar().description = '甲'; await saveData('characters'); getChar().description = '乙'; await wait();
      getChar().description = '甲'; await saveData('characters'); await wait();
      on.removeListener(types.CHARACTER_EDITED, edited);
      on.on(types.SETTINGS_UPDATED, settings); await saveData('meta'); await wait(); on.removeListener(types.SETTINGS_UPDATED, settings);
      const {row} = completionPresetImportRaw('钟', {prompts: [], prompt_order: []}); await saveData('meta');
      on.on(types.OAI_PRESET_SAVED, saved);
      row.preset.proxy_password = 'hush'; row.preset.custom_include_headers = 'Authorization: hush'; row.preset.temperature = 0.31;
      await saveData('meta'); await wait(); on.removeListener(types.OAI_PRESET_SAVED, saved);
      // Heard again after a pause, it starts from what stands then.
      row.preset.temperature = 0.5; on.on(types.OAI_PRESET_SAVED, saved); await saveData('meta'); await wait(); on.removeListener(types.OAI_PRESET_SAVED, saved);
      return got;
    });
    assert.deepStrictEqual(told.slice(0, -1), ['甲']);
    assert.ok(told.at(-1).includes('0.31') && !told.at(-1).includes('hush') && told.length === 2, told.at(-1).slice(0, 200));
    await heard(0);

    // The character's text, a book written by a script, the model and a chat.
    await page.evaluate(async () => { getChar().description = '守着旧塔。'; await saveData('characters'); });
    assert.deepStrictEqual(await heard(1, row => [row[0], row[1].detail.id, row[1].detail.character.description]), [['CHARACTER_EDITED', 0, '守着旧塔。']]);
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.createWorldbook('灯塔志', [{name: '灯', content: '长明。'}]));
    const book = (await heard(1)).at(-1);
    assert.deepStrictEqual([book[0], book[1], Object.values(book[2].entries).map(entry => entry.content)], ['WORLDINFO_UPDATED', '灯塔志', ['长明。']]);
    await page.evaluate(() => {
      const {providerId} = resolveApiRoute('chat');
      D.settings.providers.find(row => row.id === providerId).model = 'lamp-model';
      return saveData('meta');
    });
    assert.deepStrictEqual(await heard(1), [['CHATCOMPLETION_MODEL_CHANGED', 'lamp-model']]);
    const gone = await page.evaluate(async () => {
      const box = D.chats[getChar().id], extra = createBlankSession('多余', 'extra');
      box.sessions.push(extra); await saveData('sessions'); await new Promise(done => setTimeout(done, 30));
      box.sessions.pop(); await saveData('sessions'); return extra.id;
    });
    assert.deepStrictEqual(await heard(1), [['CHAT_DELETED', gone]]);

    // Theme, a popup of the script's own, and reading aloud, which tells nothing of the account it uses.
    await page.evaluate(() => applyTheme(_themeState === 'light' ? 'dark' : 'light'));
    assert.deepStrictEqual(await heard(1), [['THEME_UPDATED']]);
    await page.evaluate(() => { _cardScriptLibraryLive.frame.contentWindow.SillyTavern.callGenericPopup('你好', 1); });
    await page.locator('dialog[open]').waitFor();
    assert.deepStrictEqual(await heard(1), [['POPUP_OPENED', 'popup']]);
    await page.evaluate(() => Array.from(_cardHostPopups)[0].completeAffirmative());
    assert.deepStrictEqual(await heard(1), [['POPUP_CLOSED', 'popup']]);
    await page.evaluate(() => {
      speechFetchAudio = async () => new Blob(['x'], {type: 'audio/mpeg'});
      window.Audio = function () { return {play: async () => {}, pause() {}}; };
      return speechPlay('灯亮了', getChar(), getActiveSession(getChar().id).msgs[0]);
    });
    const spoken = await heard(3);
    assert.deepStrictEqual(spoken.map(row => [row[0], row[1].messageId, row[1].characterName]),
      ['TTS_JOB_STARTED', 'TTS_AUDIO_READY', 'TTS_JOB_COMPLETE'].map(name => [name, 0, '守塔人']));
    assert.deepStrictEqual(Object.keys(spoken[0][1]).sort(), ['characterName', 'messageId', 'text', 'voiceId']);
    assert.strictEqual(typeof spoken[0][1].voiceId, 'string');

    // With nobody left to hear, nothing is compared any more.
    await page.evaluate(() => { cardScriptLibraryDispose(); return saveData(['meta', 'personas', 'characters', 'sessions', 'worldbook']); });
    await page.waitForFunction(() => _hostChangeSeen.size === 0);
    assert.deepStrictEqual(app.pageErrors, []);
  } finally {
    await app.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
