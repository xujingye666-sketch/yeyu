'use strict';
// A Risu card's onboarding: what it asks, when it asks, and what its answers leave in the conversation.
const assert = require('assert');
const path = require('path');
const { createAssetServer, listenOnBrowserSafePort, loadPlaywright } = require('./source');
const { waitForAppReady } = require('./helpers/app-ready');
const MODAL = '#risu-onboarding-modal';
const FORM = {
  enabled: true, mode: 'form', title: '入职问卷', description: '先认识一下。',
  questions: [
    { id: '1', title: '身份', type: 'single', varName: 'role', required: true, options: [{ label: '邮差', value: 'courier' }, { label: '旅人', value: '' }] },
    { id: '2', title: '', type: 'multiple', varName: 'gear', required: true, options: [{ label: '斗篷', value: 'cloak' }, { label: '灯', value: 'lamp' }] },
    { id: '3', title: '称呼', type: 'text', varName: 'name', options: [] },
    { id: '4', title: '没有变量的题', type: 'text', varName: '', required: true, options: [] },
  ],
};
const PAGE = {
  enabled: true, mode: 'html', title: '登船', fullCustomHTML: true, floatingButton: true,
  floatingButtonHTML: '<b>{{getvar::seat}}号</b>',
  html: `<style>.selected{color:red}</style>
{{#when::step::vis::two}}<h1>第二步</h1><button risu-change-var-name="seat" risu-change-var-value="7" risu-onboarding-action="done">上船</button>
{{:else}}<h1>第一步</h1><i risu-change-var-name="likes" risu-change-var-value="书" risu-change-var-mode="toggle">书</i>
<i risu-change-var-name="likes" risu-change-var-value="茶" risu-change-var-mode="toggle">茶</i>
<input type="checkbox" risu-change-var-name="wake"><input type="text" risu-change-var-name="guest">
<select risu-change-var-name="cabin"><option value="a">甲舱</option><option value="b">乙舱</option></select>
<button risu-change-var-name="step" risu-change-var-value="two">下一步</button>{{/when}}<img src="x" onerror="window.leaked=1">`,
};
const card = (name, onboarding) => ({
  spec: 'chara_card_v3', spec_version: '3.0',
  data: { name, description: 'D', first_mes: '你好，{{getvar::role}}{{getvar::seat}}。', extensions: { risuai: { defaultVariables: 'role=courier\ncabin=b', onboarding } } },
});
let server, browser;
(async () => {
  server = createAssetServer(path.resolve(__dirname, '../../app/src/main/assets'));
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({ viewport: { width: 450, height: 974 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  await waitForAppReady(page);
  const risu = () => page.evaluate(() => getActiveSession(D.currentCharId).risu || {});
  const settled = () => page.waitForFunction(() => getActiveSession(D.currentCharId).risu?.onboardingDone === true);
  const shown = (selector) => page.locator(selector).isVisible();
  // Imports a card and goes the way a user does: into its first conversation, past the greeting.
  async function begin(name, onboarding) {
    await page.evaluate(() => { openModal('import-modal'); resetImport(); });
    await page.locator('#file-input').setInputFiles({ name: name + '.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(card(name, onboarding))) });
    await page.waitForFunction(() => pending.length === 1 && !_importProgressActive);
    await page.evaluate(() => { setPendingImportMode(0, 'direct'); appConfirm = async () => true; });
    await page.locator('#import-preview button.primary').click();
    await page.waitForFunction((wanted) => D.characters.some((char) => char.name === wanted), name);
    await page.evaluate((wanted) => { closeModal('import-modal'); switchAppPage('chat'); selectCharacter(D.characters.find((char) => char.name === wanted).id); }, name);
    await page.locator('#greeting-modal .btn.primary').click();
    await page.waitForFunction(() => getActiveSession(D.currentCharId).msgs.length === 1);
  }

  await begin('没有引导', undefined);
  await page.waitForTimeout(300);
  assert.deepStrictEqual([await shown(MODAL), await shown('#risu-onboarding-bar'), await page.locator('#risu-onboarding-item').getAttribute('hidden')], [false, false, ''], '没有引导的卡不出现任何入口');

  await begin('问卷卡', FORM);
  await page.waitForSelector(MODAL + '.open');
  const choice = (label) => page.locator(MODAL + ' .choice-option', { hasText: label });
  assert.deepStrictEqual(await page.locator(MODAL + ' .ui-group-title').evaluateAll((rows) => rows.map((row) => row.firstChild.data)), ['身份', 'gear', '称呼'], '没有变量名的题不显示，没有标题的显示变量名');
  assert.deepStrictEqual(await page.locator(MODAL + ' [aria-checked="true"]').allTextContents(), ['邮差'], '卡片默认值预先选中');
  await page.locator(MODAL + ' .btn.primary').click();
  assert.deepStrictEqual(await page.locator(MODAL + ' .onboarding-missing:visible').allTextContents(), ['至少选一个'], '必答题没答时留在原处指出是哪一题');
  await choice('旅人').click();
  await choice('灯').click();
  await page.locator(MODAL + ' .modal-close').click();
  assert.deepStrictEqual([await risu(), await shown('#risu-onboarding-bar')], [{}, true], '没做完就关掉不写任何答案，提示条还在');
  await page.locator('#risu-onboarding-bar').click();
  assert.deepStrictEqual(await page.locator(MODAL + ' [aria-checked="true"]').allTextContents(), ['旅人', '灯'], '重新打开时已选的还在');
  await choice('斗篷').click();
  await page.locator(MODAL + ' input').fill('小雨');
  await page.locator(MODAL + ' .btn.primary').click();
  await settled();
  assert.deepStrictEqual((await risu()).scriptstate, { $role: '旅人', $gear: '["lamp","cloak"]', $name: '小雨' });
  await page.waitForFunction(() => document.getElementById('chat').textContent.includes('你好，旅人'));
  assert.strictEqual(await shown('#risu-onboarding-bar'), false);
  await page.reload();
  await waitForAppReady(page);
  assert.strictEqual((await risu()).onboardingDone, true, '答案和完成状态随对话保存');
  await page.evaluate(() => { setGenerationState('streaming'); openRisuOnboarding(); });
  assert.strictEqual(await shown(MODAL), false, '回复写到一半时不能改答案');
  await page.evaluate(() => { setGenerationState('idle'); openRisuOnboarding(); });
  await choice('邮差').click();
  await page.locator(MODAL + ' .modal-close').click();
  await page.evaluate(() => { appConfirm = async () => true; clearChat(); });
  await page.locator('#greeting-modal .btn.primary').click();
  await page.waitForSelector(MODAL + '.open');
  assert.deepStrictEqual(await page.locator(MODAL + ' [aria-checked="true"]').allTextContents(), ['邮差'], '清空后从卡片默认值重新问起');
  await choice('灯').click();
  await page.evaluate(() => { window.realSave = saveData; saveData = async () => { throw new Error('磁盘写满'); }; });
  await page.locator(MODAL + ' .btn.primary').click();
  await page.waitForFunction(() => document.getElementById('toasts').textContent.includes('磁盘写满'));
  await page.evaluate(() => { saveData = window.realSave; });
  assert.deepStrictEqual([await risu(), await shown('#risu-onboarding-bar')], [{}, true], '没存上就不算完成');
  await page.locator('#risu-onboarding-bar').click();
  assert.deepStrictEqual(await page.locator(MODAL + ' [aria-checked="true"]').allTextContents(), ['邮差', '灯'], '没存上的答案还在');
  await page.locator(MODAL + ' .btn.text', { hasText: '跳过' }).click();
  await settled();
  assert.deepStrictEqual(await risu(), { onboardingDone: true }, '清空后重新问起，跳过不写答案');

  await begin('整页卡', PAGE);
  const frame = page.frameLocator('iframe.risu-onboarding-page');
  const variable = (name, value) => page.waitForFunction(([key, wanted]) => getActiveSession(D.currentCharId).risu?.scriptstate?.['$' + key] === wanted, [name, value]);
  await frame.locator('i', { hasText: '茶' }).click();
  await variable('likes', '["茶"]');
  await frame.locator('i', { hasText: '书' }).click();
  await variable('likes', '["茶","书"]');
  await frame.locator('i', { hasText: '茶' }).click();
  await variable('likes', '["书"]');
  assert.deepStrictEqual(await frame.locator('.selected').allTextContents(), ['书']);
  assert.strictEqual(await frame.locator('select').inputValue(), 'b', '控件显示变量当前的值');
  await frame.locator('input[type=checkbox]').check();
  await variable('wake', '1');
  await frame.locator('input[type=checkbox]').uncheck();
  await variable('wake', '0');
  assert.strictEqual(await shown(MODAL + ' .modal-ft'), true, '页面自己没有出口时给出应用的按钮');
  await frame.locator('input[type=text]').fill('小雨');
  await page.evaluate(() => closeModal('risu-onboarding-modal'));
  await variable('guest', '小雨');
  assert.deepStrictEqual([(await risu()).onboardingDone, await shown('#risu-onboarding-bar')], [undefined, true], '关掉页面保留已写的值，但不算完成');
  await page.waitForSelector('#risu-onboarding-float iframe');
  await page.locator('#risu-onboarding-float').click();
  await frame.locator('button', { hasText: '下一步' }).click();
  await frame.locator('h1', { hasText: '第二步' }).waitFor();
  assert.strictEqual(await shown(MODAL + ' .modal-ft'), false, '页面自带完成按钮时不再重复');
  await frame.locator('button', { hasText: '上船' }).click();
  await settled();
  await variable('seat', '7');
  await page.frameLocator('#risu-onboarding-float iframe').locator('b', { hasText: '7号' }).waitFor();
  assert.deepStrictEqual(await page.evaluate(() => {
    const message = risuPrepareFrameHtml('<b risu-change-var-name="a" risu-onboarding-action="done">x</b>', 'assistant');
    return [/risu-(?:change|onboarding)/.test(message), window.leaked];
  }), [false, undefined], '只有引导页能写变量，消息里的同名属性一律去掉');
  await page.waitForFunction(() => !document.querySelector('iframe.risu-onboarding-page'), undefined, { timeout: 5000 });
  assert.deepStrictEqual(await page.evaluate(() => {
    const text = (html) => { const box = document.createElement('div'); box.innerHTML = risuPrepareFrameHtml(html, 'assistant'); return [box.querySelectorAll('br').length, /<\/button>\s+<button/.test(box.innerHTML)]; };
    return [text('<div>图</div>\n\n\n正文'), text('<div>一</div>\n<div>二</div>'), text('<button>甲</button> <button>乙</button>')];
  }), [[1, false], [0, false], [0, true]], '块元素旁的空行只留一行，行内控件之间的空格还在');
  await page.evaluate(async () => { appConfirm = async () => true; for (const id of D.characters.map((char) => char.id)) await deleteCharacter(id); });
  await page.waitForFunction(() => !D.characters.length);
  assert.deepStrictEqual([await shown('#risu-onboarding-float'), await shown('#risu-onboarding-bar')], [false, false], '没有角色时不留下卡片的按钮');
  assert.deepStrictEqual(errors, []);
  console.log('risu onboarding: form, page, bar, button and reload');
})()
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(async () => {
    if (browser) await browser.close();
    if (server) await new Promise((resolve) => server.close(resolve));
  });
