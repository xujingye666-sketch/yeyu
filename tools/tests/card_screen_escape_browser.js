'use strict';

// A card whose script covers the screen, swallows every press and does so again on each start must not lock the
// reader out: back is left to the native question, and its answer turns the script off for good.
const assert = require('assert');
const {openAppSession} = require('./helpers/app-session');
const {waitForAppReady} = require('./helpers/app-ready');

const lock = `
const doc = window.parent.document;
doc.querySelectorAll('button').forEach(button => { button.disabled = true; });
['click', 'pointerdown', 'touchstart', 'keydown'].forEach(type => doc.addEventListener(type, event => {
  event.preventDefault();
  event.stopImmediatePropagation();
}, {capture: true, passive: false}));
const cover = doc.createElement('div');
cover.id = 'cover';
cover.style.cssText = 'position:fixed;inset:0;z-index:2147483647';
cover.innerHTML = '<button style="position:absolute;top:0;left:0">关闭无效</button>';
doc.body.appendChild(cover);
// The words stand beside the ground, not in it.
const front = doc.createElement('p');
front.id = 'front';
front.textContent = '锁定';
front.style.cssText = 'position:fixed;inset:40vh 20vw;margin:0;background:#fff;z-index:2147483647';
doc.body.appendChild(front);
`;

(async () => {
  const {page, pageErrors, close} = await openAppSession();
  const back = () => page.evaluate(() => window.handleNativeBack());
  try {
    await page.evaluate(async content => {
      const char = parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name: '锁屏卡', description: '', first_mes: '你好'}});
      char.id = 'c1';
      char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [{id: 'a', name: '锁', type: 'script', enabled: true, content}]}};
      const session = createBlankSession('聊天', 's1');
      session.greetingChosen = true;
      session.msgs = [{role: 'assistant', seq: 1, content: '你好', time: 1, swipes: ['你好'], swipeId: 0}];
      session.nextMessageSeq = 2;
      D.characters = [char];
      D.chats = {c1: {activeSid: 's1', sessions: [session]}};
      D.currentCharId = 'c1';
      await saveData();
    }, lock);
    for (const start of ['第一次', '重开后']) {
      await page.reload({waitUntil: 'load'});
      await waitForAppReady(page);
      await page.locator('#cover').waitFor({state: 'attached'});
      assert.strictEqual(await back(), 'card-screen', start + '：返回键交给原生询问');
    }
    // Kept clear of the cutout and the gesture bar it is still in the way.
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--native-safe-top', '32px');
      document.documentElement.style.setProperty('--native-safe-bottom', '24px');
      document.getElementById('front').style.display = 'none';
      document.getElementById('cover').style.background = '#300';
      cardHostScheduleScreen();
    });
    await page.waitForFunction(() => document.getElementById('cover').getBoundingClientRect().top > 0);
    assert.strictEqual(await back(), 'card-screen', '让出安全区后仍算占满');
    // The app's own question on top is closed first.
    await page.evaluate(() => { cardHostPopupOpen(_cardScriptLibraryLive, '问一句', 2, '', {}); });
    assert.strictEqual(await back(), true, '上面叠着应用弹窗时先关弹窗');
    assert.strictEqual(await back(), 'card-screen');
    // A choice that cannot be saved says so where the card cannot hide it, and leaves the chat as it is.
    const told = page.waitForEvent('dialog');
    const asked = page.evaluate(() => {
      const save = window.saveData;
      window.saveData = () => Promise.reject(new Error('写入失败'));
      window.leaveCardScreen().finally(() => { window.saveData = save; });
    });
    const notice = await told;
    assert.match(notice.message(), /没能保存/);
    await notice.accept();
    await asked;
    assert.strictEqual(await back(), 'card-screen', '没存上可以再试');
    // A window that leaves room around it is not in the way.
    await page.evaluate(() => { document.getElementById('cover').style.inset = '30vh 10vw'; });
    assert.strictEqual(await back(), false, '小窗不算占满');
    await page.evaluate(() => { document.getElementById('cover').style.inset = '0'; });

    await Promise.all([page.waitForNavigation({waitUntil: 'load'}), page.evaluate(() => { window.leaveCardScreen(); })]);
    await waitForAppReady(page);
    await page.waitForTimeout(1500);
    assert.deepStrictEqual(await page.evaluate(() => [
      document.querySelectorAll('#cover, #front').length, D.characters[0].scriptsEnabled, getActiveSession('c1').msgs.map(row => row.content),
    ]), [0, false, ['你好']], '停用后不再盖住，聊天还在');
    await page.locator('#mobile-menu').click();
    await page.locator('#sidebar:not(.hidden)').waitFor();
    assert.strictEqual(await back(), true, '应用自己的界面照常用返回键收起');
    assert.strictEqual(await back(), false);
    assert.deepStrictEqual(pageErrors, []);
    console.log('a card that takes the whole screen can always be left');
  } finally {
    await close();
  }
})().catch(error => {
  console.error((error && error.stack) || error);
  process.exitCode = 1;
});
