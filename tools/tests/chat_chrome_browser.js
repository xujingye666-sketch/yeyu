'use strict';

// 聊天外壳：往回翻时让位、往下或到底回来，只认读者的手势；工具都收在「我的操作」里；沉浸模式的楼层刻度可拖动跳转。
const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');

(async () => {
  const {page, scenario, close} = await openStreamPage({viewport: {width: 411, height: 905}, hasTouch: true, isMobile: true});
  const seed = last => scenario('载入', `
    const {session} = await reset({visible: true});
    session.greetingChosen = true;
    session.msgs = Array.from({length: 40}, (_, i) => ({role: i % 2 ? 'assistant' : 'user', seq: i + 1, time: 1700000000000 + i, content: '第' + (i + 1) + '句。' + '山路上的晚风。'.repeat(8)}));
    if (${JSON.stringify(last)} === 'user') session.msgs.pop();
    session.nextMessageSeq = 41;
    D.settings.maxContextTokens = 4000;
    setGenerationState('idle');
    updateChatUI();
    renderChat();
    setChatScrollBoundary(true);
    await wait(300);
  `);
  const scroll = (delta, gesture = true) => page.evaluate(async ([delta, gesture]) => {
    const ct = document.getElementById('chat');
    for (let i = 0; i < 6; i++) {
      if (gesture) ct.dispatchEvent(new Event('touchmove', {bubbles: true}));
      ct.scrollTop += delta / 6;
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    await new Promise(resolve => setTimeout(resolve, 450));
    const shown = id => { const box = document.getElementById(id).getBoundingClientRect(); return box.bottom > 1 && box.top < innerHeight - 1; };
    return {away: document.body.classList.contains('chat-chrome-away'), header: shown('chat-header'), nav: shown('bottom-nav'), input: shown('send_textarea')};
  }, [delta, gesture]);
  const there = {away: false, header: true, nav: true, input: true}, gone = {away: true, header: false, nav: false, input: true};
  try {
    await seed();
    assert.deepStrictEqual(await scroll(-600, false), there, '程序滚动不收起外壳');
    assert.deepStrictEqual(await scroll(-300), gone, '往回翻时顶栏与底栏让开，输入框留着');
    assert.deepStrictEqual(await scroll(120), there, '往下翻即回来');
    await scroll(-300);
    assert.deepStrictEqual(await scroll(99999), there, '到底时都在');
    await scroll(-300);
    // Writing or opening the menu brings the shell back by itself, with no scroll to help.
    const away = () => page.evaluate(() => document.body.classList.contains('chat-chrome-away'));
    await page.locator('#send_textarea').click();
    assert.strictEqual(await away(), false, '回翻后点输入框，外壳立即归位');
    await page.locator('#send_textarea').blur();
    await scroll(200);
    await scroll(-300);
    assert.deepStrictEqual(
      await page.evaluate(() => ({
        hasBadge: !!document.querySelector('#options_button .composer-self-badge'),
        hintBefore: $('options_button').classList.contains('is-hint'),
      })),
      {hasBadge: true, hintBefore: true},
      '未点开过「我的操作」时，头像角标常驻并带一次性呼吸提示'
    );
    await page.locator('#options_button').click();
    assert.strictEqual(await away(), false, '回翻后打开菜单，外壳立即归位');
    assert.deepStrictEqual(
      await page.evaluate(() => {
        syncComposerSelf();
        return {
          hintAfter: $('options_button').classList.contains('is-hint'),
          seen: localStorage.getItem('yeyu_composer_menu_seen'),
        };
      }),
      {hintAfter: false, seen: '1'},
      '首次点开「我的操作」后停止一次性呼吸提示且不再复现'
    );
    await page.evaluate(() => closeComposerMenu());
    // A block that begins under the header and grows does not push what is being read below it.
    const pushed = await page.evaluate(() => {
      const ct = $('chat'), block = ct.querySelector('[mesid="35"]'), next = ct.querySelector('[mesid="36"]');
      setChatChromeAway(false);
      adoptChatViewportReading('test');
      ct.scrollTop = block.offsetTop - 20;
      const at = next.getBoundingClientRect().top, before = captureChatViewportBlock(block);
      ct.style.overflowAnchor = 'none';
      block.style.paddingBottom = '160px';
      compensateChatViewportGrowth(before);
      const moved = Math.round(next.getBoundingClientRect().top - at);
      block.style.paddingBottom = ct.style.overflowAnchor = '';
      return moved;
    });
    assert.strictEqual(pushed, 0, '起点被顶栏盖住的内容长高时，正在读的位置不动');
    await scroll(99999);

    // Everything the old toolbar did is still a tap or two away.
    await page.locator('#options_button').click();
    assert.deepStrictEqual(await page.locator('#options .chat-menu-item').allInnerTexts(), ['替我写一条', '用【】控制走向', '切换人格', '自动朗读']);
    assert.match(await page.locator('#tokens-text').innerText(), /约 \d+ \/ 4000/);
    assert.strictEqual(await page.evaluate(() => { const ring = document.getElementById('context-ring'); return ring.classList.contains('is-on') && Number(ring.style.getPropertyValue('--used')) > 0; }), true, '发送键外环显示上下文用量');
    await page.locator('#options .chat-menu-item', {hasText: '【】'}).click();
    assert.deepStrictEqual(await page.evaluate(() => [$('send_textarea').value, $('send_textarea').selectionStart, $('options').hidden || $('options').classList.contains('ui-leaving')]), ['【】', 1, true]);
    await page.evaluate(() => { $('send_textarea').value = ''; $('send_textarea').blur(); toggleComposerMenu(); });
    assert.strictEqual(await page.evaluate(() => handleNativeBack()), true, '返回键先收起菜单');
    assert.strictEqual(await page.evaluate(() => $('options_button').getAttribute('aria-expanded')), 'false');
    assert.strictEqual(await page.locator('#reply-actions').isVisible(), true);
    // A message still waiting for its reply can be answered from here, without being sent again.
    await seed('user');
    assert.deepStrictEqual(await page.evaluate(() => ['option_regenerate', 'option_continue', 'composer-image-btn'].map(id => $(id).hidden ? '' : $(id).innerText.trim() || 'icon')), ['生成回复', '', 'icon']);
    await scenario('补回复', `window.fetch = async () => body([chunk('她回过头来。'), sse({choices: [{delta: {}, finish_reason: 'stop'}]}), done]);`);
    await page.locator('#option_regenerate').click();
    await page.waitForFunction(() => _generationState === 'idle' && getMsgs(getChar().id).length === 40);
    assert.deepStrictEqual(await page.evaluate(() => { const msgs = getMsgs(getChar().id); return [msgs[38].role, msgs[39].role, msgs[39].content, msgs.filter(row => row.content === msgs[38].content).length]; }), ['user', 'assistant', '她回过头来。', 1]);
    assert.strictEqual(await page.locator('#option_regenerate').innerText(), '重新生成');

    // Immersive: nothing but the lines, someone else's name when it is someone else, and a rail to travel along.
    await seed();
    const lines = await page.evaluate(async () => {
      D.settings.messageStyle = 'immersive';
      getActiveSession(D.currentCharId).msgs[37].name = '旅店老板';
      applyMessageStyle();
      renderChat();
      setChatScrollBoundary(true);
      await new Promise(resolve => setTimeout(resolve, 200));
      const shown = node => !!node && node.getClientRects().length > 0, row = index => document.querySelector(`#chat [mesid="${index}"]`);
      const before = [36, 37].map(index => shown(row(index).querySelector('.msg-immersive-head'))), time = shown(row(39).querySelector('.msg-bubble-meta'));
      toggleMessageActions(39);
      return {before, time, opened: shown(row(39).querySelector('.msg-bubble-meta'))};
    });
    assert.deepStrictEqual(lines, {before: [false, true], time: false, opened: true}, '只标出别的说话人，点开消息才显示时间');
    await page.evaluate(() => toggleMessageActions(39));
    await scroll(-400);
    assert.strictEqual(await page.evaluate(() => $('chat-rail').classList.contains('is-on')), true, '翻动时出现楼层刻度');
    const ticks = await page.locator('.chat-rail-ticks').boundingBox();
    const place = share => [ticks.x + ticks.width / 2, ticks.y + ticks.height * share];
    await page.mouse.move(...place(0.9));
    await page.mouse.down();
    await page.mouse.move(...place(10 / 39), {steps: 4});
    await page.waitForTimeout(80);
    const held = await page.evaluate(() => [$('chat-rail').querySelector('output').textContent, getVisibleMessageIndex()]);
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.strictEqual(held[0], '第 11 条');
    assert(held[1] > 20, '松手前对话不动');
    assert.strictEqual(await page.evaluate(() => getVisibleMessageIndex()), 10, '松手后跳到手指下的那条');

    // Turning to another page the picture stays where it is under a ground that comes up over it, and a turn that is
    // changed halfway leaves nothing of itself behind.
    const turned = await page.evaluate(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms)), left = node => Math.round(node.getBoundingClientRect().left);
      const ground = () => $('page-ground').getClientRects().length ? Number(getComputedStyle($('page-ground')).opacity) : null;
      // Moments of the turn are set, not waited for.
      const moving = () => document.getAnimations().filter(motion => motion.timeline === document.timeline);
      const at = ms => moving().forEach(motion => { motion.pause(); motion.currentTime = ms; });
      switchAppPage('settings');
      at(0);
      const starting = {ground: ground() < 0.1, page: left($('settings-modal')) > 300};
      at(70);
      const half = {ground: ground() > 0 && ground() < 1, picture: [...document.querySelectorAll('.bg-layer')].map(left), chat: left($('app')) < 0, page: getComputedStyle(document.querySelector('.settings-home')).backgroundImage};
      // Changing course goes on from what is on screen, in place and in strength.
      const shown = () => ['app', 'prompt-manager-modal', 'memory-manager-modal', 'settings-modal'].map(id => { const style = getComputedStyle($(id)); return style.display === 'none' || style.visibility === 'hidden' ? null : [parseFloat(style.translate) || 0, Number(style.opacity)]; });
      const breaks = [];
      for (const [page, ms] of [['presets', 70], ['memory', 60], ['chat', 0]]) {
        const before = shown();
        switchAppPage(page);
        shown().forEach((now, i) => now && before[i] && breaks.push(Math.abs(now[0] - before[i][0]) > 12, Math.abs(now[1] - before[i][1]) > 0.06));
        if (ms) at(ms);
      }
      moving().forEach(motion => motion.play());
      half.steady = breaks.length >= 6 && !breaks.includes(true);
      await wait(500);
      const back = {ground: ground(), chat: [left($('app')), $('app').inert, getComputedStyle($('app')).opacity], open: document.querySelectorAll('.app-page.open, .app-page.ui-leaving').length, turning: document.body.classList.contains('pages-turning')};
      switchAppPage('settings');
      await wait(500);
      const there = {ground: ground(), page: left($('settings-modal')), solid: getComputedStyle(document.querySelector('#settings-modal > .modal')).backgroundImage !== 'none'};
      switchAppPage('chat');
      return {starting, half, back, there};
    });
    assert.deepStrictEqual(turned, {
      starting: {ground: true, page: true},
      half: {ground: true, picture: [0, 0], chat: true, page: 'none', steady: true},
      back: {ground: null, chat: [0, false, '1'], open: 0, turning: false},
      there: {ground: null, page: 0, solid: true},
    });
  } finally {
    await close();
  }
  console.log('chat chrome yields to reading, keeps every tool, and the floor rail travels');
})().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
