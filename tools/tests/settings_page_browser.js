'use strict';

// 设置页：控件改值、未保存计数、取消与保存、返回键逐层退出、主题先看后存、换模型、无效输入定位。
const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {capturePageDiagnostics} = require('./helpers/page-diagnostics');
const {waitForAppReady} = require('./helpers/app-ready');
const {fillSetting, openSettings, saveBar, showSetting} = require('./helpers/settings-page');

const assetsRoot = path.join(path.resolve(__dirname, '../..'), 'app/src/main/assets');
let browser;
let server;

(async () => {
  server = createAssetServer(assetsRoot);
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({viewport: {width: 411, height: 905}, hasTouch: true, isMobile: true});
  const {pageErrors, consoleErrors} = capturePageDiagnostics(page);
  page.setDefaultTimeout(8000);
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page);
  await page.evaluate(async () => {
    D.settings.providers = ['a', 'b'].map(id => ({id, name: '供应商' + id, protocol: 'openai', apiUrl: `https://${id}.example.test/v1`,
      apiKey: 'synthetic', model: id + '-main', models: [id + '-main', id + '-other']}));
    Object.assign(D.settings, {activeProviderId: 'a', reasoningEffort: 'medium', themeMode: 'dark'});
    await saveData('meta');
  });
  const value = id => page.evaluate(key => document.getElementById(key).value, id);
  const count = () => saveBar(page).locator('.save-bar-note').textContent();
  const open = () => saveBar(page).evaluate(node => node.classList.contains('is-open'));
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  await page.locator('#bottom-nav [data-page=settings]').click();
  await page.waitForFunction(() => !_uiMotions.size);
  await settle();
  assert.strictEqual(await open(), false, '刚打开时没有未保存的修改');

  // 手指横滑翻到下一类；拖滑条不翻页。
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y: 700}]});
  await touch('touchStart', 340);
  for (let x = 320; x >= 80; x -= 20) await touch('touchMove', x);
  await touch('touchEnd');
  await page.waitForFunction(() => !_uiMotions.size);
  assert.deepStrictEqual(await page.evaluate(() => [pageDeck('settings-modal').index(), document.querySelector('#settings-modal .page-strip').children[1].getBoundingClientRect().left]), [1, 0]);
  await page.evaluate(() => pageDeck('settings-modal').show(0, true));
  // 只来得及上报一次移动的轻扫也翻一页；第二根手指按下又松开不打断拖动。
  const flicked = await page.evaluate(() => {
    const strip = document.querySelector('#settings-modal .page-strip'), deck = pageDeck('settings-modal');
    const send = (type, id, x) => strip.dispatchEvent(new PointerEvent(type, {pointerId: id, isPrimary: id === 1, pointerType: 'touch', clientX: x, clientY: 700, bubbles: true}));
    strip.setPointerCapture = () => {};
    send('pointerdown', 1, 300); send('pointermove', 1, 270); send('pointerup', 1, 270);
    const after = deck.index();
    deck.show(0, true);
    send('pointerdown', 1, 300); send('pointermove', 1, 250); send('pointerdown', 2, 100); send('pointerup', 2, 100); send('pointermove', 1, 60);
    const held = Math.abs(strip.getBoundingClientRect().left) > innerWidth / 2;
    send('pointerup', 1, 60);
    delete strip.setPointerCapture;
    const end = deck.index();
    deck.show(0, true);
    return [after, held, end];
  });
  assert.deepStrictEqual(flicked, [1, true, 1]);

  // 档位条：点选与拖动都写回原控件；改回原值后保存条收起。
  const effort = page.getByRole('radiogroup', {name: '思考强度'});
  await effort.getByRole('radio', {name: '低', exact: true}).click();
  assert.deepStrictEqual([await value('s-reasoning-effort'), await count()], ['low', '1 项未保存']);
  const box = await effort.boundingBox(), step = box.width / 6, y = box.y + box.height / 2;
  await page.mouse.move(box.x + step * 2.5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + step * 4, y, {steps: 5});
  await page.mouse.move(box.x + step * 5.5, y, {steps: 5});
  await page.mouse.up();
  assert.strictEqual(await value('s-reasoning-effort'), 'max');
  await effort.getByRole('radio', {name: '中', exact: true}).click();
  await settle();
  assert.strictEqual(await open(), false, '改回原值就没有要保存的');

  // 滑条与数字框是同一个值；固定档位的最后一档是不限。
  await openSettings(page, 'params');
  assert.strictEqual(await page.locator('#st-params').getByText('采样', {exact: true}).count(), 0);
  await page.getByRole('slider', {name: '回复长度上限'}).fill('3');
  await page.getByRole('slider', {name: '上下文上限'}).fill('3');
  assert.deepStrictEqual([await value('s-max-tokens'), await value('s-max-context')], ['4096', '64000']);
  await page.locator('#s-max-context').fill('70000');
  assert.strictEqual(await page.getByRole('slider', {name: '上下文上限'}).inputValue(), '4');
  await settle();
  assert.strictEqual(await count(), '2 项未保存');

  // 返回键先退出分区，再离开设置页；草稿都还在，再进来仍提示未保存。
  await page.evaluate(() => handleNativeBack());
  assert.deepStrictEqual(await page.evaluate(() => [currentAppPage(), !!openSettingsSectionNode()]), ['settings', false]);
  assert.strictEqual(await page.locator('[data-section=params] .nav-row-value').textContent(), '上下文 7 万');
  await page.evaluate(() => handleNativeBack());
  assert.strictEqual(await page.evaluate(() => currentAppPage()), 'chat');
  await page.locator('#bottom-nav [data-page=settings]').click();
  assert.deepStrictEqual([await value('s-max-tokens'), await count()], ['4096', '2 项未保存']);
  await saveBar(page).locator('.primary').click();
  await page.waitForFunction(() => D.settings.maxContextTokens === 70000 && D.settings.maxTokens === 4096);
  await page.waitForFunction(() => !document.querySelector('#settings-modal .save-bar').classList.contains('is-open'));

  // 主题立刻能看到，离开或取消就回到已保存的。
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  await showSetting(page, 's-theme-mode');
  await page.getByRole('radiogroup', {name: '主题'}).getByRole('radio', {name: '浅色'}).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await page.evaluate(() => switchAppPage('chat'));
  assert.strictEqual(await theme(), 'dark', '没保存的主题不带出设置页');
  await page.evaluate(() => switchAppPage('settings'));
  assert.strictEqual(await theme(), 'light');
  await saveBar(page).locator('.text').click();
  assert.deepStrictEqual([await theme(), await value('s-theme-mode'), await page.evaluate(() => D.settings.themeMode)], ['dark', 'dark', 'dark']);

  // 换到另一家供应商的模型，两项一起换；两家原有的配置都不动。
  await page.evaluate(() => pageDeck('settings-modal').show(0, true));
  await page.locator('.lead-name:has(#settings-model-name)').click();
  await page.getByRole('radio', {name: 'b-other'}).click();
  assert.strictEqual(await page.locator('#settings-model-name').textContent(), 'b-other');
  await saveBar(page).locator('.primary').click();
  await page.waitForFunction(() => D.settings.activeProviderId === 'b');
  assert.deepStrictEqual(await page.evaluate(() => D.settings.providers.map(row => [row.model, row.apiUrl])),
    [['a-main', 'https://a.example.test/v1'], ['b-other', 'https://b.example.test/v1']]);

  // 任务模型改了名称和模型：行内跟着变，换供应商不冲掉，写入失败仍算未保存，写入期间的改动留到下次保存。
  await page.waitForFunction(() => !document.querySelector('#settings-modal .save-bar').classList.contains('is-open'));
  await fillSetting(page, 's-model-preset-name', '新方案');
  const kept = await page.evaluate(async () => {
    const row = document.querySelector('#s-model-routes [data-route]'), model = row.querySelector('.model-route-model');
    model.value = Array.from(model.options, option => option.value).filter(Boolean)[0];
    model.dispatchEvent(new Event('change', {bubbles: true}));
    const shown = row.querySelector('.field-row-value').textContent === model.value;
    pickModel('a', 'a-other');
    const name = $('s-model-preset-name').value, real = saveData, buttons = document.querySelectorAll('#settings-modal .save-bar .btn');
    saveData = async () => { throw new Error('synthetic'); };
    await saveSettings();
    const failed = document.querySelector('.save-bar-note').textContent;
    let locked;
    saveData = async (...args) => { locked = Array.from(buttons, button => button.disabled); $('s-model').value = 'typed-late'; return real(...args); };
    await saveSettings();
    saveData = real;
    return {shown, name, failed, locked, stored: D.settings.providers[0].model, late: $('s-model').value,
      left: document.querySelector('.save-bar-note').textContent, free: !buttons[0].disabled};
  });
  assert.deepStrictEqual(kept, {shown: true, name: '新方案', failed: '4 项未保存', locked: [true, true], stored: 'a-other', late: 'typed-late', left: '1 项未保存', free: true});
  await saveBar(page).locator('.text').click();

  // 保存被拒时直接翻到出错的那一项。
  await fillSetting(page, 'speech-global-field-speed', '9');
  await openSettings(page, 'params');
  await page.evaluate(() => { $('speech-global-field-apiKey').value = 'synthetic'; });
  await saveBar(page).locator('.primary').click();
  await page.waitForFunction(() => !openSettingsSectionNode() && pageDeck('settings-modal').index() === 1);
  await saveBar(page).locator('.text').click();
  await page.waitForFunction(() => !document.querySelector('#settings-modal .save-bar').classList.contains('is-open'));
  await fillSetting(page, 's-embedding-api-url', 'ftp://not-allowed');
  await page.evaluate(() => closeSettingsSection());
  await saveBar(page).locator('.primary').click();
  await page.locator('#s-embedding-api-url').waitFor({state: 'visible'});
  assert.strictEqual(await page.evaluate(() => D.settings.embeddingApiUrl || ''), '');

  // 记忆页与预设页：有改动才出现保存栏，取消留在本页并还原，保存后收起。
  for (const [name, modal, field, tab, next, stored] of [
    ['memory', 'memory-manager-modal', 'mm-auto-summary-every', '整理设置', '45', () => D.settings.autoSummaryEvery],
    ['presets', 'prompt-manager-modal', 'pm-temperature', '管理', '1.2', () => activeCompletionPresetRaw().temperature],
    ['presets', 'prompt-manager-modal', 'pm-an-freq', '注记', '7', () => D.settings.anFreq],
    ['presets', 'prompt-manager-modal', 'pm-start-reply-with', '辅助', '她说', () => D.settings.startReplyWith],
  ]) {
    const bar = page.locator('#' + modal + ' .save-bar'), shown = () => bar.evaluate(node => node.classList.contains('is-open'));
    await page.evaluate(key => switchAppPage(key), name);
    await page.waitForFunction(() => !_uiMotions.size);
    await settle();
    assert.strictEqual(await shown(), false, name + ' 刚打开时没有未保存的修改');
    await page.locator('#' + modal).getByRole('tab', {name: tab}).click();
    await page.evaluate(id => { const row = $(id).closest('details'); if (row) row.open = true; }, field);
    const before = await value(field);
    await page.locator('#' + field).fill(next);
    await page.locator('#' + field).blur();
    await bar.locator('.text').click();
    assert.deepStrictEqual([await value(field), await page.evaluate(() => currentAppPage())], [before, name]);
    await page.waitForFunction(id => !document.querySelector('#' + id + ' .save-bar').classList.contains('is-open'), modal);
    await page.locator('#' + field).fill(next);
    await page.locator('#' + field).blur();
    await bar.locator('.primary').click();
    await page.waitForFunction(id => !document.querySelector('#' + id + ' .save-bar').classList.contains('is-open'), modal);
    assert.strictEqual(String(await page.evaluate(stored)), next);
  }

  // A range in a card script's panel shows how far it is set, however the value came there and with motion switched off.
  for (const reducedMotion of ['no-preference', 'reduce']) {
    await page.emulateMedia({reducedMotion});
    const played = await page.evaluate(async () => {
      const input = Object.assign(document.createElement('input'), {type: 'range', min: 0, max: 100, value: 25});
      input.style.width = '200px';
      $('extensions_settings').append(input);
      switchAppPage('settings');
      showSettingsLeafOf($('rm_extensions_block').firstElementChild);
      const read = async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50))));
        return Math.round(parseFloat(getComputedStyle(input).getPropertyValue('--played')));
      };
      const first = await read();
      input.value = 75;
      const next = await read();
      input.remove();
      return [first, next];
    });
    assert(Math.abs(played[0] - 25) <= 5 && Math.abs(played[1] - 75) <= 5, reducedMotion + '：' + played);
  }

  assert.deepStrictEqual(pageErrors, []);
  assert.deepStrictEqual(consoleErrors, []);
  console.log('Settings page regression passed');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
