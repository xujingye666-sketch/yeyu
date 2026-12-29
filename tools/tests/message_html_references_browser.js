'use strict';

// Card markup in messages reaches the elements of other messages by id and by group, as in SillyTavern, but never the
// app's own; what it opens above the app goes with the back key, and a file control asks through the system's picker.
const assert = require('assert');
const {openAppSession} = require('./helpers/app-session');
const {waitForAppReady} = require('./helpers/app-ready');

const picture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAA8CAIAAAAiz+n/AAAAZ0lEQVR42u3QMQkAAAwDsEqv9LkoOwJRkKRlQYFo0YgWLVqBaNGIFi3agmjRiBYtGtGiES1aNKJFI1q0aESLRrRo0YgWjWjRohEtGtGiRSNaNKJFi0a0aESLFo1o0YgWLRrRohH9ywG/IyGlEqtnkwAAAABJRU5ErkJggg==';
const first = `<style>#remark{color:rgb(1, 2, 3)}</style>
<p id="remark">第一条的说明</p><i id="radios"></i>
<input type="checkbox" id="agree"><input type="radio" name="tab" value="a">甲
<details name="log" open><summary>上一段</summary>内容</details>
<div id="bag" popover>背包：钥匙</div>
<dialog id="note"><form><button>收起</button></form>一封信</dialog>
<map name="scene"><area shape="rect" coords="0,0,60,60" href="#remark" alt="说明"></map>`;
const second = `<label for="agree">同意第一条</label><label for="send_textarea">写字</label>
<input type="radio" name="tab" value="b">乙
<details name="log"><summary>下一段</summary>内容</details>
<button popovertarget="bag">打开背包</button><button popovertarget="chat-tools-panel">打开工具</button>
<button command="show-modal" commandfor="note">看信</button>
<img src="${picture}" width="120" height="60" usemap="#scene" alt="场景">
<input type="file" accept=".txt" aria-label="选文件">`;

(async () => {
  const {page, pageErrors, close} = await openAppSession({timeout: 15000});
  const back = () => page.evaluate(() => window.handleNativeBack());
  const mes = index => page.locator(`#chat > .mes[mesid="${index}"]`);
  try {
    await page.evaluate(async replies => {
      const char = parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name: '界面卡', description: '', first_mes: '你好'}});
      char.id = 'c1';
      const session = createBlankSession('聊天', 's1');
      session.greetingChosen = true;
      session.msgs = replies.map((content, index) => ({role: 'assistant', seq: index + 1, content, time: 1, swipes: [content], swipeId: 0}));
      session.nextMessageSeq = replies.length + 1;
      D.characters = [char];
      D.chats = {c1: {activeSid: 's1', sessions: [session]}};
      D.currentCharId = 'c1';
      await saveData();
    }, [first, second]);
    await page.reload({waitUntil: 'load'});
    await waitForAppReady(page);
    const open = () => page.evaluate(() => [...document.querySelectorAll('#chat :is(:popover-open, dialog:modal)')].map(node => node.textContent.trim()));
    const showsActions = () => page.evaluate(() => !!document.querySelector('#chat .msg.actions-open'));

    await mes(1).getByText('同意第一条').click();
    assert.strictEqual(await mes(0).locator('input[type=checkbox]').isChecked(), true, 'label 找到前一条消息里的勾选框');
    await mes(1).getByText('写字').click();
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), '', 'label 不碰应用的输入框');
    assert.strictEqual(await mes(0).locator('#yeyu-card-id-remark').evaluate(node => getComputedStyle(node).color), 'rgb(1, 2, 3)', '按 id 写的样式仍然生效');

    await mes(0).locator('input[type=radio]').check();
    await mes(1).locator('input[type=radio]').check();
    assert.strictEqual(await mes(0).locator('input[type=radio]').isChecked(), false, '同名单选跨消息只能选一个');
    await mes(1).getByText('下一段').click();
    await page.waitForFunction(() => !document.querySelector('#chat > .mes[mesid="0"] details').open);

    await mes(1).getByText('打开工具').click();
    assert.strictEqual(await page.evaluate(() => document.getElementById('chat-tools-panel').hidden), true, '按钮打不开应用自己的面板');
    await mes(1).getByText('打开背包').click();
    assert.deepStrictEqual(await open(), ['背包：钥匙']);
    assert.ok(await mes(0).locator('[popover]').evaluate(node => { const box = node.getBoundingClientRect(); return Math.abs(box.left + box.right - innerWidth) < 2 && Math.abs(box.top + box.bottom - innerHeight) < 2; }), '弹出层在屏幕中间');
    await mes(0).getByText('背包：钥匙').click();
    assert.strictEqual(await showsActions(), false, '点弹出层里面不展开消息操作栏');
    assert.strictEqual(await back(), true);
    assert.deepStrictEqual(await open(), [], '返回键先关弹出层');
    await mes(1).getByText('看信').click();
    assert.strictEqual((await open()).length, 1);
    await page.keyboard.press('Escape');
    assert.deepStrictEqual(await open(), []);
    await mes(1).getByText('看信').click();
    assert.strictEqual(await back(), true);
    assert.deepStrictEqual(await open(), [], '返回键关掉卡片的对话框');
    assert.strictEqual(await back(), false, '没有弹出层时返回键照旧');

    const spot = await mes(1).locator('img[usemap]').evaluate(image => {
      const box = image.getBoundingClientRect(), hit = x => document.elementFromPoint(box.left + x, box.top + 30).tagName;
      return [hit(20), hit(100), image.useMap];
    });
    assert.deepStrictEqual(spot, ['AREA', 'IMG', '#yeyu-card-id-scene'], '图片热区用得上前一条消息里的 map');

    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), mes(1).locator('input[type=file]').click()]);
    await chooser.setFiles({name: '便条.txt', mimeType: 'text/plain', buffer: Buffer.from('只给这一个')});
    assert.strictEqual(await mes(1).locator('input[type=file]').evaluate(async input => input.files.length + input.files[0].name + await input.files[0].text()), '1便条.txt只给这一个');

    // The last opened is closed first, whatever its place in the chat; a dialog that shows nothing still blocks the page.
    await page.evaluate(() => {
      const layers = ['bag', 'note'].map(id => document.getElementById('yeyu-card-id-' + id));
      layers[1].style.display = 'none';
      layers[1].showModal();
      layers[1].close();
      layers[0].popover = 'manual';
      window.layers = layers;
    });
    const isOpen = () => page.evaluate(() => window.layers.map(node => node.matches(':popover-open, dialog:modal')));
    await page.evaluate(() => { window.layers[1].showModal(); window.layers[0].showPopover(); });
    assert.deepStrictEqual([await isOpen(), await back(), await isOpen(), await back(), await isOpen()], [[true, true], true, [false, true], true, [false, false]]);

    // The app's own radio buttons keep their choice whatever a message calls its own.
    assert.deepStrictEqual(await page.evaluate(() => {
      const own = document.body.appendChild(document.createElement('div'));
      own.innerHTML = '<input type="radio" name="tab" checked>';
      const [here, there] = document.querySelectorAll('#chat input[type=radio]');
      here.click();
      const result = [own.firstChild.checked, here.checked, there.checked];
      own.remove();
      there.click();
      return result;
    }), [true, true, false]);

    // Shown elsewhere, the same markup has nothing to do with the messages.
    const notes = await page.evaluate(markup => {
      const host = document.body.appendChild(document.createElement('div'));
      host.innerHTML = md(markup, {role: 'assistant', place: 'notes'});
      const radio = host.querySelector('input[type=radio]');
      radio.click();
      host.querySelector('.yeyu-rich-content').insertAdjacentHTML('beforeend', '<div popover>说明</div>');
      const layer = host.querySelector('[popover]');
      layer.showPopover();
      window.handleNativeBack();
      const closed = !layer.matches(':popover-open');
      const map = host.appendChild(document.createElement('div'));
      map.innerHTML = md('<map name="scene"></map>', {role: 'assistant', place: 'notes'});
      const image = host.querySelector('img').useMap === '#' + map.querySelector('map').name && map.querySelector('map').name !== document.querySelector('#chat map').name;
      const result = [host.querySelector('label').control, closed && image, radio.checked, document.querySelector('#chat > .mes[mesid="1"] input[type=radio]').checked];
      host.remove();
      return result;
    }, second);
    assert.deepStrictEqual(notes, [null, true, true, true], '作者说明等处的卡片内容不与消息互相影响');
    assert.deepStrictEqual(pageErrors, []);
    console.log(JSON.stringify({messageHtmlReferences: true}));
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
