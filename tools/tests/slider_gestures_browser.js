'use strict';

// Send real touch sequences. Dispatching a JS pointer event alone skips Chromium's early range edit.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {openStreamPage} = require('./helpers/stream-page');
const {openSettings} = require('./helpers/settings-page');

async function exercise(page, cdp, id, bare = false) {
  const field = page.locator('#' + id);
  const area = bare ? field : page.locator('.seek-track:has(#' + id + '), [data-slider-for="' + id + '"]');
  const range = bare ? field : area.getByRole('slider');
  const initial = await field.inputValue();
  const saved = await range.inputValue();
  const unmodified = () => area.evaluate(node => {
    const panel = node.closest('.modal-overlay, .card-bgm-panel');
    return !panel.querySelector('.save-bar.is-open') && !node.dataset.edited;
  });
  await field.evaluate(node => {
    const slider = node.closest('.seek-track') || node.closest('.slider-field')?.querySelector('.slider') || node;
    for (const event of ['input', 'change']) node.addEventListener(event, () => { slider.dataset.edited = event; });
  });
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: x == null ? [] : [{x, y}]});
  async function swipe(from, dx, dy) {
    const start = await area.evaluate((el, center) => {
      const panel = el.closest('.modal-body, .card-bgm-panel');
      if (center) el.scrollIntoView({block: 'center', behavior: 'instant'});
      else panel.scrollTop = 0;
      return panel.scrollTop;
    }, bare);
    const box = await area.boundingBox(), x = box.x + from * box.width, y = box.y + box.height / 2;
    await touch('touchStart', x, y);
    if (dy) assert.strictEqual(await field.inputValue(), initial, id + ' 落指不立即改值');
    if (dx || dy) for (let i = 1; i <= 6; i++) await touch('touchMove', x + dx * i / 6, y + dy * i / 6);
    await touch('touchEnd');
    if (dy) await page.waitForFunction(({id, start}) =>
      document.getElementById(id).closest('.modal-body, .card-bgm-panel').scrollTop > start, {id, start});
  }
  for (const dx of [0, -45]) {
    await swipe(0.78, dx, -96);
    assert.strictEqual(await field.inputValue(), initial);
    assert.strictEqual(await range.inputValue(), saved);
    assert.ok(await unmodified(), id + ' 竖划或斜划只滚动，不触发未保存');
  }
  await swipe(0.12, 185, 0);
  assert.notStrictEqual(await range.inputValue(), saved, id + ' 横拖必须改变滑条值');
  assert.strictEqual(await area.getAttribute('data-edited'), 'change', id + ' 横拖抬手提交');
  await swipe(0.005, 0, 0);
  const min = Number(await range.getAttribute('min')), max = Number(await range.getAttribute('max'));
  assert.ok(Number(await range.inputValue()) <= min + (max - min) / 100, id + ' 点按定位');
  await range.press('Home');
  await range.press('ArrowRight');
  assert.strictEqual(Number(await range.inputValue()), min + Number(await range.getAttribute('step') || 1));
  if (await field.getAttribute('type') === 'number')
    assert.strictEqual(await range.getAttribute('aria-valuetext'), await field.inputValue());
}

(async () => {
  const {page, scenario, close} = await openStreamPage({viewport: {width: 360, height: 560}, reducedMotion: 'reduce'});
  try {
    page.setDefaultTimeout(5000);
    const cdp = await page.context().newCDPSession(page);
    await scenario('音频进度条', `
      await reset({visible: true});
      setGenerationState('idle');
      updateChatUI();
      Object.assign(tavernAudioRuntime('bgm'), {src: 'test', audio: {duration: 240, currentTime: 12, paused: true}});
      _cardBgmPanelOpen = true;
      refreshCardBgmPanel();
    `);
    await exercise(page, cdp, 'card-bgm-progress');
    await page.evaluate(() => closeCardBgmPanel());
    await page.evaluate(html => {
      switchAppPage('settings');
      pageDeck('settings-modal').show(3, true);
      const host = $('extensions_settings2');
      host.innerHTML = html;
      host.querySelectorAll('.inline-drawer-toggle').forEach(node => node.click());
    }, fs.readFileSync(path.join(__dirname, '../fixtures/extension_panel.html'), 'utf8'));
    await exercise(page, cdp, 'chart-depth', true);
    assert.strictEqual(await page.evaluate(() => pageDeck('settings-modal').index()), 3, '拖扩展滑条不翻页');
    await openSettings(page, 'params');
    await exercise(page, cdp, 's-max-tokens');
    await page.evaluate(() => { switchAppPage('presets'); pageDeck('prompt-manager-modal').show(2, true); });
    await exercise(page, cdp, 'pm-an-freq');
    await page.evaluate(() => { switchAppPage('memory'); pageDeck('memory-manager-modal').show(1, true); });
    await exercise(page, cdp, 'mm-recent-msg-limit');
    await page.evaluate(() => { switchAppPage('chat'); openModal('wb-modal'); openWBSection('settings'); });
    await exercise(page, cdp, 'wb-scan-depth');
    console.log('slider gestures: audio, settings, presets, memory and worldbook passed');
  } finally {
    await close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
