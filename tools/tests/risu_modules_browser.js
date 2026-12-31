'use strict';

// Risu modules the user imports by themselves: every file form, both switches, what a module adds to a Risu card and
// leaves alone in a Tavern card, the access its scripts get, its pictures in storage, and the recycle bin.
const assert = require('node:assert/strict');
const { archive, risum, image, background } = require('../fixtures/charx_fixture');
const { openAppSession } = require('./helpers/app-session');
const { waitForAppReady } = require('./helpers/app-ready');

const ROUTE = '/risu-modules-mock/v1';
const lua = `
  function onButtonClick(id, data) setChatVar(id, 'pressed', data) end
  listenEdit('editDisplay', function(id, value) return value .. '|LUA' end)
  probe = async(function(id)
    local books = getLoreBooks(id, '气象站'); setChatVar(id, 'lore', books[1] and books[1].content or 'none')
    local answer = LLM(id, {{role = 'user', content = 'ASK'}})
    setChatVar(id, 'low', answer and answer.success and answer.result or 'denied')
  end)
`;
const moduleData = {
  name: '气象模块',
  description: '给卡片加上天气。',
  id: 'from-file',
  namespace: 'weather',
  mcp: { url: 'https://mcp.example.test' },
  unknownField: { keep: [1, 2] },
  lowLevelAccess: true,
  hideIcon: true,
  backgroundEmbedding: '<style>.weather{color:rgb(1,2,3)}</style>',
  customModuleToggle: 'rain=下雨\nwind=风力=select=无风,大风',
  lorebook: [
    { key: '', secondkey: '', comment: '气象站', content: 'MODULE_LORE', mode: 'constant', alwaysActive: true, insertorder: 1, selective: false },
  ],
  regex: [
    { comment: '出', type: 'editdisplay', in: 'SKY', out: '<img class="sky" src="{{raw::cloud}}">#{{module_enabled::weather}}#{{moduleassetlist::weather}}#{{assetlist}}' },
    { comment: '请', type: 'editprocess', in: 'WORD', out: 'MODULE_WORD' },
  ],
  trigger: [
    { type: 'manual', comment: '看天', conditions: [], effect: [{ type: 'setvar', var: 'looked', operator: '=', value: '{{module_enabled::weather}}' }] },
    { type: 'manual', comment: 'probe', conditions: [], effect: [{ type: 'triggerlua', code: lua }] },
  ],
  assets: [['cloud', '', 'png'], ['shared', '', 'png']],
};
const card = (name, risuai) => ({
  spec: 'chara_card_v3', spec_version: '3.0',
  data: { name, description: name + '的设定', first_mes: 'SKY', assets: [], extensions: risuai ? { risuai } : {} },
});
const file = (name, buffer) => ({ name, mimeType: 'application/octet-stream', buffer });

(async () => {
  const app = await openAppSession({ viewport: { width: 390, height: 844 } });
  const { page } = app, requests = [];
  try {
    await page.route('**' + ROUTE + '/**', async route => {
      const body = route.request().postDataJSON();
      requests.push(body);
      await route.fulfill(body.stream
        ? { status: 200, contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ choices: [{ delta: { content: 'SKY' }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n' }
        : { status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: 'MODEL_SAID' }, finish_reason: 'stop' }] }) });
    });
    const risu = await app.importCard(file('risu.json', Buffer.from(JSON.stringify(card('守望员', { toggles: 'own=自带选项' })))), { resetData: true });
    const second = await app.importCard(file('risu2.json', Buffer.from(JSON.stringify(card('接线员', {})))));
    const tavern = await app.importCard(file('st.json', Buffer.from(JSON.stringify(card('酒馆角色', null)))));
    await page.evaluate(async route => {
      Object.assign(activeProviderForSettings(D.settings), { apiUrl: location.origin + route, apiKey: 'k', model: 'mock', reasoningEffort: 'off' });
      Object.assign(D.settings, { useMemory: false, embeddingEnabled: false, styleAuditEnabled: false, maxContextTokens: 0 });
      await saveData('meta', { urgent: true });
    }, ROUTE);
    await app.enterCharacter(risu.id);

    // ----- Import from the settings page. -----
    await page.evaluate(() => { openModal('settings-modal'); openSettingsSection('modules', true); });
    const importModule = async (picked, answer) => {
      const before = await page.evaluate(() => D.risuModules.length);
      await page.locator('#risu-module-file').setInputFiles(picked);
      if (answer) await page.locator(answer).click();
      await page.waitForFunction(count => D.risuModules.length > count, before);
      return page.evaluate(() => { const row = D.risuModules.at(-1); return { id: row.id, enabled: row.enabled, module: row.module, assets: row.media_assets.map(a => [a.name, a.status]) }; });
    };
    const imported = await importModule(file('气象.risum', risum(moduleData, [image, background])), '#app-prompt-ok');
    assert.notEqual(imported.id, 'from-file', '导入换新 id');
    assert.equal(imported.module.id, imported.id);
    assert.equal('mcp' in imported.module, false, '导入去掉 mcp');
    assert.deepEqual(imported.module.unknownField, { keep: [1, 2] }, '未知字段原样保留');
    assert.equal(imported.module.lowLevelAccess, true, '允许后保留低层级访问');
    assert.equal(imported.enabled, false, '导入后默认不生效');
    assert.deepEqual(imported.assets, [['cloud', 'ready'], ['shared', 'ready']]);

    const refused = await importModule(file('扁平.json', Buffer.from(JSON.stringify({ type: 'risuModule', ...moduleData, name: '扁平模块', namespace: 'flat',
      assets: [['inline', 'data:image/png;base64,' + image.toString('base64'), 'png'], ['gone', 'assets/abc.png', 'png']] }))), '#app-prompt-alt');
    assert.equal(refused.module.lowLevelAccess, false, '不允许时照样导入但没有权限');
    assert.deepEqual(refused.assets, [['inline', 'ready'], ['gone', 'unavailable']]);

    const charx = card('旧塔模块', { moduleNamespace: 'tower', hideChatIcon: true, backgroundHTML: '<i>B</i>', toggles: 'bell=钟' });
    charx.data.creator_notes = '来自 CharX';
    charx.data.first_mes = '';
    charx.data.assets = [{ type: 'x-risu-asset', name: 'bell', uri: 'embeded://assets/bell.png', ext: 'png' }];
    const converted = await importModule(file('旧塔.charx', archive({ 'card.json': JSON.stringify(charx), 'assets/bell.png': image,
      'module.risum': risum({ name: '旧塔模块', id: 'x', extra: 7, lorebook: [{ key: '塔', comment: '塔', content: 'TOWER', mode: 'normal', alwaysActive: false, insertorder: 2 }], regex: [{ type: 'editdisplay', in: 'A', out: 'B' }], trigger: [] }) })));
    assert.deepEqual([converted.module.name, converted.module.namespace, converted.module.hideIcon, converted.module.backgroundEmbedding,
      converted.module.customModuleToggle, converted.module.description, converted.module.extra], ['旧塔模块', 'tower', true, '<i>B</i>', 'bell=钟', '来自 CharX', 7]);
    assert.deepEqual(converted.module.lorebook.map(row => row.content), ['TOWER', '@@indicator character_desc\n\n旧塔模块的设定'], '卡片正文按上游变成带标记的世界书条目');
    assert.equal(converted.module.regex.length, 1);
    assert(converted.assets.some(row => row[0] === 'bell' && row[1] === 'ready'));

    // A file that is no module changes nothing.
    await page.locator('#risu-module-file').setInputFiles(file('坏.json', Buffer.from('{"type":"preset","name":"x"}')));
    await page.waitForFunction(() => !document.getElementById('risu-module-file').value);
    assert.equal(await page.evaluate(() => D.risuModules.length), 3);
    // Giving up on the access question imports nothing.
    await page.locator('#risu-module-file').setInputFiles(file('取消.risum', risum(moduleData, [])));
    await page.locator('#app-prompt-modal .modal-ft button', { hasText: '取消' }).click();
    await page.waitForFunction(() => !document.getElementById('risu-module-file').value);
    assert.equal(await page.evaluate(() => D.risuModules.length), 3);

    // ----- What it adds. -----
    const state = charId => page.evaluate(async id => {
      const char = characterById(id), session = getActiveSession(id), sources = risuCardSources(char), options = risuCardDisplayOptions(char);
      await risuDisplayAssetContext(char);
      return {
        regex: sources.regex.length, triggers: sources.triggers.map(row => row.comment), hide: options.hideChatIcon,
        toggles: risuCardToggleItems(char).map(row => row.key), background: risuModuleText(char, 'backgroundEmbedding'),
        cbs: isRisuCharacter(char) ? await risuRenderCBSInWorker('{{module_enabled::weather}}{{moduleassetlist::weather}}{{assetlist}}{{lorebook}}', char, session) : '',
      };
    }, charId);
    const off = { regex: 0, triggers: [], hide: false, toggles: ['own'], background: '', cbs: '0[][]' };
    assert.deepEqual(await state(risu.id), off, '没打开的模块不生效');
    const cardSwitch = page.locator('#risu-module-list .regex-script-row', { hasText: '气象模块' }).locator('.switch-row');
    await cardSwitch.click();
    await page.waitForFunction(() => D.risuModules[0].enabled);
    const on = await state(risu.id);
    assert.deepEqual([on.regex, on.triggers, on.hide, on.toggles], [2, ['看天', 'probe'], true, ['rain', 'wind', 'own']]);
    assert.match(on.background, /rgb\(1,2,3\)/);
    assert(on.cbs.startsWith('1["cloud","shared"][]') && on.cbs.includes('MODULE_LORE'), on.cbs);
    assert.deepEqual((await state(second.id)).toggles, ['rain', 'wind'], '对所有 Risu 卡生效');
    assert.deepEqual((await state(tavern.id)).triggers, [], '酒馆卡不受影响');

    // On screen: the module's display regex, its picture and its Lua hook, on the opening already shown.
    await page.evaluate(() => closeModal('settings-modal'));
    const shown = () => page.evaluate(() => {
      const frame = document.querySelector('#chat .risu-display-host iframe'), doc = frame && frame.contentDocument;
      return doc && doc.body ? doc.body.innerHTML : '';
    });
    const waitShown = async text => {
      for (let i = 0; i < 200; i++) { const now = await shown(); if (now.includes(text)) return now; await page.waitForTimeout(50); }
      throw new Error('画面没有出现 ' + text + '：' + await shown());
    };
    const html = await waitShown('|LUA');
    assert.match(html, /<img[^>]+src="blob:/, html);
    assert(html.replace(/<[^>]+>/g, '').includes('#1#["cloud","shared"]#[]'), html);
    assert(html.includes('|LUA'), html);

    // In a request, and through a button with the module's own access although the card has none.
    await app.sendMessage('WORD');
    const sent = JSON.stringify(requests.at(-1).messages);
    assert(sent.includes('MODULE_WORD') && sent.includes('MODULE_LORE'), sent);
    const variables = () => page.evaluate(() => getActiveSession(D.currentCharId).risu.scriptstate);
    await page.evaluate(() => runRisuManualTrigger('看天'));
    assert.equal((await variables()).$looked, '1');
    await page.evaluate(() => runRisuButtonTrigger('BELL'));
    assert.equal((await variables()).$pressed, 'BELL');
    await page.evaluate(() => runRisuManualTrigger('probe'));
    assert.deepEqual([(await variables()).$lore, (await variables()).$low], ['MODULE_LORE', 'MODEL_SAID'], '模块脚本能读模块世界书，也能按模块权限调用模型');
    const access = await page.evaluate(() => risuTriggersWithAccess(getChar()).map(row => row.lowLevelAccess));
    assert.deepEqual(access, [true, true], '模块触发器按模块自己的权限');
    await page.evaluate(async () => { characterById(D.currentCharId).extensions.risuai.triggerscript = [{ type: 'manual', comment: 'own', effect: [], lowLevelAccess: true }]; });
    assert.deepEqual(await page.evaluate(() => risuTriggersWithAccess(getChar()).map(row => row.lowLevelAccess)), [false, true, true], '卡自己的触发器仍按卡的权限');

    // ----- One card only, from its options; the switch for all wins. -----
    await page.evaluate(() => setRisuModuleEnabled(D.risuModules[0].id, false));
    await page.evaluate(() => openRisuOptions());
    const own = page.locator('#risu-options-body input[data-risu-module]').first();
    assert.equal(await own.isChecked(), false);
    await page.locator('#risu-options-body .switch-row', { hasText: '气象模块' }).click();
    await page.waitForFunction(() => document.querySelector('#risu-options-body [data-risu-toggle="rain"]'));
    assert.deepEqual((await state(second.id)).triggers, [], '只给这张卡开时另一张不受影响');
    assert.equal((await state(risu.id)).triggers.length, 3);
    assert.equal(await page.locator('#risu-options-body [data-risu-manual="看天"]').count(), 1);
    await page.evaluate(() => { D.risuModules[1].enabled = true; });
    assert.equal((await state(risu.id)).triggers.length, 5, '多个模块同时生效');
    await page.evaluate(() => { D.risuModules[1].enabled = false; closeModal('risu-options-modal'); });

    // A file can hold anything where a list of entries belongs: what is none is passed over and stays in the module.
    const broken = { type: 'risuModule', name: '残缺', trigger: [null, 'x', {}, { type: 'manual', comment: '残缺按钮' }, { type: 'start' }], regex: [null, 3, {}],
      lorebook: [null, 'x', {}], assets: [null, ['a']], customModuleToggle: 5, backgroundEmbedding: { a: 1 } };
    await page.evaluate(() => { openModal('settings-modal'); openSettingsSection('modules', true); });
    await page.locator('#risu-module-file').setInputFiles(file('残缺.json', Buffer.from(JSON.stringify(broken))));
    await page.waitForFunction(() => D.risuModules.length === 4);
    assert.deepEqual(await page.evaluate(() => D.risuModules[3].module.trigger), broken.trigger);
    await page.evaluate(async () => { closeModal('settings-modal'); await setRisuModuleEnabled(D.risuModules[3].id, true); });
    await app.sendMessage('有残缺模块时');
    assert.equal(await page.evaluate(() => getMsgs(D.currentCharId).at(-1).content), 'SKY');
    await page.evaluate(() => openRisuOptions());
    assert.equal(await page.locator('#risu-options-body [data-risu-manual="残缺按钮"]').count(), 1);
    await page.evaluate(async () => { closeModal('risu-options-modal'); await setRisuModuleEnabled(D.risuModules[3].id, false); });

    // While a reply is being written nothing changes.
    await page.evaluate(async () => {
      setGenerationState('streaming');
      await setRisuModuleEnabled(D.risuModules[1].id, true);
      await deleteRisuModule(D.risuModules[1].id);
      setGenerationState('idle');
    });
    assert.deepEqual(await page.evaluate(() => [D.risuModules.length, D.risuModules[1].enabled]), [4, false]);

    // ----- Delete, media kept while it waits, restore with its card, purge. -----
    const key = await page.evaluate(async () => { await flushPendingSave(); return D.risuModules[0].media_assets[0].mediaKey; });
    assert(key, '素材已落库');
    await page.evaluate(() => { openModal('settings-modal'); openSettingsSection('modules', true); });
    await page.locator('#risu-module-list .regex-script-row', { hasText: '气象模块' }).getByText('删除').click();
    await page.locator('#app-prompt-ok').click();
    await page.waitForFunction(() => D.risuModules.length === 3);
    assert.deepEqual((await state(risu.id)).toggles, ['own']);
    await page.reload();
    await waitForAppReady(page);
    assert.equal(await page.evaluate(async k => !!(await YeyuRepository.loadMediaBlob(k)), key), true, '回收站里的模块保住素材');
    await page.evaluate(async () => {
      const item = (await YeyuRepository.loadRecycleBin()).find(row => row.type === 'module');
      await restoreRecycled(item.id);
    });
    assert.deepEqual(await page.evaluate(() => D.risuModules.map(row => row.module.name)), ['气象模块', '扁平模块', '旧塔模块', '残缺'], '恢复到原来的次序');
    assert.equal((await state(risu.id)).triggers.length, 3, '恢复后仍归原来那张卡');
    await page.reload();
    await waitForAppReady(page);
    const inspected = await page.evaluate(() => YeyuRepository.inspect(D));
    assert.deepEqual([inspected.missingCount, inspected.orphanCount], [0, 0]);
    await page.evaluate(async () => {
      window.appConfirm = async () => true;
      await deleteRisuModule(D.risuModules.find(row => row.module.name === '气象模块').id);
      await emptyRecycleBin();
    });
    assert.equal(await page.evaluate(async k => !!(await YeyuRepository.loadMediaBlob(k)), key), false, '彻底删除后素材一起清掉');
    assert.deepEqual(app.pageErrors, []);
    console.log('Risu modules: three file forms, both switches, card content, access, recycle bin and media');
  } finally {
    await app.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
