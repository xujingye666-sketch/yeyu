'use strict';

// A card whose scripts are packed: nothing in the card's text tells which one brings MVU, or from where. It has to
// work by what the scripts do, as it does in SillyTavern, where each script has a frame of its own.
const assert = require('assert');
const {openAppSession} = require('./helpers/app-session');

// What the packed import loads: it asks at once who it is, then brings Mvu, as MVU's own bundle does.
const bundle = `
const id = getScriptId();
appendInexistentScriptButtons([{name: '重算', visible: true}]);
await new Promise(resolve => setTimeout(resolve, 80));
window.parent.Mvu = {getMvuData: getVariables, replaceMvuData: replaceVariables};
window.parent.__brought = [id, getScriptId()];
eventEmit('global_Mvu_initialized');
`;
const packed = `new Function('u', 'return (0, eval)("import(" + JSON.stringify(u) + ")")')(atob('${Buffer.from('https://packed.invalid/lib/bundle.js').toString('base64')}'));`;
// Looks whether Mvu is there and waits when it is not; keeps hold of the first message while writing to it.
const panel = `
window.early = [typeof Mvu, typeof registerMvuSchema];
(async () => {
  await waitGlobalInitialized('Mvu');
  const first = SillyTavern.getContext().chat[0];
  await insertOrAssignVariables({stat_data: {灯油: 3}}, {type: 'message', message_id: 0});
  await new Promise(resolve => setTimeout(resolve, 150));
  const now = SillyTavern.getContext().chat[0];
  window.kept = [now === first, first.variables[0].stat_data.灯油, typeof Mvu];
})();
`;
// Packed as well, and asking for its module only once the others have long started.
const late = `setTimeout(() => new Function('u', 'return import(u)')(atob('${Buffer.from('https://packed.invalid/lib/late.js').toString('base64')}')), 300);`;
const card = {spec: 'chara_card_v2', spec_version: '2.0', data: {name: '守塔人', description: '守塔。', first_mes: '灯还亮着。',
  extensions: {tavern_helper: {scripts: [
    {id: 'mvu', name: '变量', type: 'script', enabled: true, content: packed},
    {id: 'late', name: '迟到', type: 'script', enabled: true, content: late},
    {id: 'panel', name: '面板', type: 'script', enabled: true, content: panel},
    {id: 'last', name: '末尾', type: 'script', enabled: true, content: "window.last = new Function('return 1')();"},
  ]}}}};

(async () => {
  const app = await openAppSession({timeout: 15000}), {page} = app;
  try {
    await page.context().route('https://packed.invalid/**', async route => {
      await new Promise(resolve => setTimeout(resolve, 250));
      await route.fulfill({status: 200, contentType: 'application/javascript; charset=utf-8', headers: {'access-control-allow-origin': '*'}, body: route.request().url().endsWith('late.js') ? 'window.parent.__late = getScriptId();' : bundle});
    });
    const {id} = await app.importCard({name: '守塔人.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(card))});
    await app.enterCharacter(id);
    const frame = value => page.evaluate(value => _cardScriptLibraryLive.frame.contentWindow[value], value);
    await page.waitForFunction(() => window.__brought);
    // The variables a waiting script counts on are the first message's; MVU's own opening writes them.
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.insertOrAssignVariables({stat_data: {灯油: 1}}, {type: 'message', message_id: 0}));
    await page.waitForFunction(() => _cardScriptLibraryLive.frame.contentWindow.kept);
    assert.deepStrictEqual(await page.evaluate(() => window.__brought), ['mvu', 'mvu'], '藏在运行时里的加载也认得出是哪个脚本的');
    await page.waitForFunction(() => window.__late);
    assert.strictEqual(await page.evaluate(() => window.__late), 'late', '晚些才发起的加载也归发起它的脚本');
    assert.deepStrictEqual(await frame('early'), ['undefined', 'undefined'], 'MVU 还没来时如实说没有');
    assert.strictEqual(await page.evaluate(() => mvuRuntimeOwner(getChar())), 'bundle');
    assert.deepStrictEqual(await frame('kept'), [true, 3, 'object'], '写变量后手里的那条消息还是同一条');
    assert.deepStrictEqual(await page.evaluate(() => _cardScriptLibraryLive.scriptFailures), []);
    assert.strictEqual(await page.evaluate(() => _cardScriptLibraryLive.lastError || ''), '');
    assert.deepStrictEqual(app.pageErrors, []);
  } finally {
    await app.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
