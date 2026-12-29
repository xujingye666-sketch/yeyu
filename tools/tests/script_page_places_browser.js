'use strict';

// Where SillyTavern scripts put their own controls and what they press, reached the way they do it: with the $ a
// resident script is given, which works on the chat page.
const assert = require('assert');
const {openAppSession} = require('./helpers/app-session');

const script = `
$(() => {
  const panel = $('<div class="inline-drawer lamp-panel"><div class="inline-drawer-toggle inline-drawer-header"><b>灯塔设置</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content"><label class="checkbox_label"><input type="checkbox"><span>常亮</span></label></div></div>');
  $('#extensions_settings2').append(panel);
  // Panels bring their styles along the way MVU does: every style of their own frame, into the page's head.
  $(document.head).append('<style>.lamp-panel{letter-spacing:3px}</style>');
  $('<div>').attr('script_id', 'lamp').append($('head > style', document).clone()).appendTo('head');
  $('#extensionsMenu').append('<div class="list-group-item lamp-item">点灯</div>');
  $('#rightSendForm').prepend('<div class="fa-solid fa-lightbulb lamp-button" title="灯"></div>');
  $('.lamp-button').on('click', () => $('#send_textarea').val('点灯'));
  $('#chat .mes_text').first().append('<div class="lamp-mount" style="container-type:inline-size;width:100%"><b>灯</b></div>');
  window.registered = $('#tavern_helper').find('div[data-script-id="lamp"]').length;
});
`;
const card = {spec: 'chara_card_v2', spec_version: '2.0', data: {name: '守塔人', description: '守塔。', first_mes: '灯还亮着。',
  extensions: {tavern_helper: {scripts: [{id: 'lamp', name: '灯', type: 'script', enabled: true, content: script}]}}}};

(async () => {
  const app = await openAppSession({timeout: 15000}), {page} = app;
  const counts = () => page.evaluate(() => ['.lamp-panel', '.lamp-item', '.lamp-button', '[data-script-id="lamp"]'].map(name => document.querySelectorAll(name).length));
  try {
    await page.evaluate(() => { switchAppPage('settings'); showSettingsLeafOf($('rm_extensions_block').firstElementChild); });
    assert.strictEqual(await page.getByText('卡片脚本', {exact: true}).last().isVisible(), false, '没有脚本放东西时，设置里看不到这一栏');
    const {id} = await app.importCard({name: '守塔人.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(card))});
    await app.enterCharacter(id);
    await page.waitForFunction(() => document.querySelector('.lamp-button'));
    assert.deepStrictEqual(await counts(), [1, 1, 1, 1]);
    assert.strictEqual(await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.registered), 1, '脚本查得到自己在运行');

    const [mount, block] = await Promise.all(['.lamp-mount', '#chat .last_mes .mes_block'].map(name => page.locator(name).boundingBox()));
    assert.ok(mount.width > block.width * 0.8, '放进消息里的界面占满整行，不被短正文压窄');

    assert.deepStrictEqual(await page.evaluate(() => [getComputedStyle(document.querySelector('.lamp-panel')).letterSpacing,
      document.querySelectorAll('head [script_id] style').length]), ['3px', 1], '面板的样式跟着到设置页，脚本框自己的基础样式留在框里');

    // Its button stands beside the send button and works; its menu item stands among the tools.
    await page.locator('.lamp-button').click();
    assert.strictEqual(await page.locator('#send_textarea').inputValue(), '点灯');
    const [lamp, send] = await Promise.all(['.lamp-button', '#send_but'].map(name => page.locator(name).boundingBox()));
    assert.ok(lamp.x + lamp.width <= send.x + 1 && lamp.y < send.y + send.height && lamp.y + lamp.height > send.y, '按钮和发送键在同一行');
    await page.locator('#extensionsMenuButton').click();
    assert.ok(await page.locator('.lamp-item').isVisible());
    await page.locator('#extensionsMenuButton').click();

    // The settings panel opens and closes, and does not count as an unsaved change of the app's own settings.
    await page.evaluate(() => { switchAppPage('settings'); showSettingsLeafOf($('rm_extensions_block').firstElementChild); });
    const option = page.locator('.lamp-panel input');
    assert.strictEqual(await option.isVisible(), false);
    await page.locator('.lamp-panel .inline-drawer-toggle').click();
    await option.click();
    await page.waitForTimeout(150);
    assert.strictEqual(await page.locator('#settings-modal .save-bar').isVisible(), false);
    await page.locator('.lamp-panel .inline-drawer-toggle').click();
    assert.strictEqual(await option.isVisible(), false);

    // The message's own controls answer to SillyTavern's names.
    await page.evaluate(() => switchAppPage('chat'));
    await app.sendMessage('点灯', {mockReply: '灯亮了。'});
    const press = name => page.evaluate(name => document.querySelector('#chat .last_mes ' + name).click(), name);
    await press('.mes_hide');
    await page.waitForFunction(() => getActiveSession(getChar().id).msgs.at(-1).hidden === true);
    await press('.mes_unhide');
    await page.waitForFunction(() => !getActiveSession(getChar().id).msgs.at(-1).hidden);
    await press('.mes_edit');
    await page.waitForFunction(() => $('edit-msg-modal').classList.contains('open') && $('edit-msg-content').value === '灯亮了。');
    await page.evaluate(() => closeModal('edit-msg-modal'));

    // Scripts read from #mes_stop whether a reply is being written, and stop it there.
    assert.strictEqual(await page.evaluate(() => getComputedStyle($('mes_stop')).display), 'none');
    await page.evaluate(() => {
      window.fetch = (url, options) => new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason)));
      $('send_textarea').value = '再点一盏';
      window.__sending = sendMessage();
    });
    await page.waitForFunction(() => getComputedStyle($('mes_stop')).display !== 'none');
    await page.evaluate(() => { $('mes_stop').click(); return window.__sending; });
    await page.waitForFunction(() => _generationState === 'idle' && getComputedStyle($('mes_stop')).display === 'none');

    await page.evaluate(() => cardScriptLibraryDispose());
    await page.waitForFunction(() => !document.querySelector('.lamp-button'));
    assert.deepStrictEqual([...await counts(), await page.locator('head [script_id]').count()], [0, 0, 0, 0, 0], '脚本退出时把自己放的都带走');
    assert.deepStrictEqual(app.pageErrors, []);
  } finally {
    await app.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
