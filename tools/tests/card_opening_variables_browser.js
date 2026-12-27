'use strict';

// A card whose first greeting is a page to choose from: whatever is chosen, tapped or sent, and however early, the
// status bar and every message have the variables of the greeting that was chosen, one tap is enough, and the page is
// not opened anew behind the reader's back.
const assert = require('node:assert/strict');
const {openStreamPage} = require('./helpers/stream-page');
const mvu = require('./helpers/mvu-stand-in');

const origin = 'https://scripts.example.test';
const page = (body, head = '') => '```html\n<!DOCTYPE html><html><head>' + head + '</head><body>' + body + '</body></html>\n```';
const plain = page('<button onclick="setChatMessages([{message_id: 0, swipe_id: 1}])">夜班</button>');
// Tapping it changes the world book, fetches a file and only then shows the greeting. It also shows a variable, so it
// is drawn again when those change.
// Its choice is no button, as frameworks have it.
const guide = page(`<div class="mode">夜班</div><p id="oil"></p><script>
  document.getElementById('oil').textContent = JSON.stringify(getAllVariables().stat_data || null);
  let busy = false;
  async function start() {
    if (busy) return;
    busy = true;
    await updateWorldbookWith('值守手册', entries => entries.map(entry => ({...entry, enabled: true})));
    await (await fetch('${origin}/note.json')).json();
    await setChatMessages([{message_id: 0, swipe_id: 1}]);
  }
  document.querySelector('.mode').addEventListener('click', start);
</script><div style="position:fixed;inset:0;pointer-events:none"></div>`, `<script src="${origin}/slow.js"></script>`);
// Fetches itself, then its data one file after another, and builds what there is to choose from when all are there.
const remote = title => page(`<script>
  fetch('${origin}/page.html').then(response => response.text()).then(html => {
    document.open();
    document.write('<title>${title}</title>' + html);
    document.close();
  });
</script>`);
const remoteHtml = `<html><body style="min-height:300px"><p>远处的灯塔</p><div id="shelf"></div><script>
  // Titled so, the page shows something of the variables as well, and its choice takes a while to carry out.
  const reads = document.title === 'reads';
  if (reads) getAllVariables();
  const start = async () => { if (reads) await (await fetch('${origin}/note.json')).json(); await setChatMessages([{message_id: 0, swipe_id: 1}]); };
  (async () => {
    for (let index = 0; index < 12; index++) await (await fetch('${origin}/data/' + index)).json();
    document.getElementById('shelf').innerHTML = '<button class="choice" onclick="this.className += &quot; picked&quot;">灯芯</button>' +
      '<button class="start" onclick="start()">开始</button>';
  })();
</script></body></html>`;
// An option in it sends a message, by command or as cards do since they can.
const opening = '夜里，灯塔亮着。\n<initvar>{"灯油": 80, "天气": "大风"}</initvar>\n' + page(`<p class="oil"></p>
<button class="command" onclick="triggerSlash('/send 看看灯|/trigger')">看灯</button>
<button class="create" onclick="createChatMessages([{role: 'user', message: '看看海'}]).then(() => triggerSlash('/trigger'))">看海</button><script>
  waitGlobalInitialized('Mvu').then(() => {
    const data = getAllVariables().stat_data;
    document.querySelector('.oil').textContent = data.天气 + ' ' + data.灯油;
  });
</script>`);

(async () => {
  const {page: app, scenario, close} = await openStreamPage({viewport: {width: 412, height: 900}});
  const requests = [], held = {};
  // A file named in `held` is answered once its promise resolves.
  await app.route(origin + '/**', async route => {
    const file = route.request().url().slice(origin.length);
    requests.push(file);
    if (file === held.abort) return route.abort();
    await held[file];
    if (file.startsWith('/data/')) await new Promise(resolve => setTimeout(resolve, 60));
    if (file === '/slow.js') await new Promise(resolve => setTimeout(resolve, 150));
    const [type, body] = file === mvu.address.slice(origin.length) ? ['text/javascript', mvu.source] :
      file === '/page.html' ? ['text/html', remoteHtml] : file === '/slow.js' ? ['text/javascript', ''] : ['application/json', '{}'];
    return route.fulfill({contentType: type, headers: {'access-control-allow-origin': '*'}, body}).catch(() => {});
  });
  const install = (first, times, script = `import "${mvu.address}"`) => scenario('灯塔卡', `
    const {char, session} = await reset();
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
    D.worldBook.categories = [{id: 'w1', name: '值守手册', enabled: true, entries: [{id: 'e1', name: '夜班', content: '夜班规程', enabled: false}]}];
    char.scriptsEnabled = true;
    char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [
      {id: 'mvu', name: 'MVU', type: 'script', enabled: true, content: ${JSON.stringify(script)}}]}};
    char.first_mes = ${JSON.stringify(first)};
    char.alternate_greetings = [${JSON.stringify(opening)}];
    session.greetingChosen = session.creatorNotesSeen = true;
    session.msgs = [];
    appendOpeningGreeting(char, session, char.first_mes, 0);
    markCardFrontendChatCreated(char, session);
    await saveData(['meta', 'characters', 'sessions'], {urgent: true});
    setGenerationState('idle');
    // Only now, for the scenario before may have been drawn once more until here.
    cardScriptLibraryDispose();
    window.mvuLog = [];
    window.mvuTimes = ${JSON.stringify(times)};
    D.currentCharId = char.id;
    renderChat();
    updateChatUI();
  `);
  const until = (check, note, arg) => app.waitForFunction(check, arg, {timeout: 12000, polling: 20}).catch(() => { throw new Error('没等到：' + note); });
  const logged = step => until(step => window.mvuLog.includes(step), 'MVU ' + step, step);
  // Where a finger would find the element, whichever frame happens to show it.
  const at = async selector => {
    const spot = await (await app.waitForFunction(selector => {
      for (const frame of document.querySelectorAll('#chat iframe')) {
        const node = frame.contentDocument?.querySelector(selector), box = node?.getBoundingClientRect(), outer = frame.getBoundingClientRect();
        if (box?.height) return {x: outer.left + box.left + box.width / 2, y: outer.top + box.top + box.height / 2};
      }
      return null;
    }, selector, {timeout: 12000, polling: 20})).jsonValue();
    return () => app.mouse.click(spot.x, spot.y);
  };
  const values = () => app.evaluate(() => getActiveSession('c1').msgs.map(message => {
    const data = cardFrontendHostMessageData(message, null, getChar()).stat_data;
    return message.role[0] + (data ? data.灯油 : '无');
  }).join(' '));
  // The variables of a reply are worked out after it has been saved.
  const holds = async (expected, note) => {
    for (let wait = 0; wait < 100 && await values() !== expected; wait++) await app.waitForTimeout(50);
    assert.equal(await values(), expected, note);
  };
  const oil = text => until(text => [...document.querySelectorAll('#chat iframe')].some(frame =>
    frame.contentDocument?.querySelector('.oil')?.textContent === text), '状态栏「' + text + '」', text);
  const written = () => until(() => (getActiveSession('c1').msgs[0].yeyuMvu?.candidates || []).length === 2, '变量写好');
  const chosen = () => until(() => getActiveSession('c1').msgs[0].swipeId === 1, '点一次就换到正式开场');
  const fresh = async entry => {
    await app.evaluate(entry => { window.opening = window[entry](); }, entry);
    await app.locator('#app-prompt-ok').click();
    await app.locator('#greeting-list > *').first().click();
    await app.locator('#greeting-modal .modal-ft button.primary').click();
    await app.evaluate(() => window.opening);
  };
  const answer = () => scenario('回复', `window.fetchCount = 0;
    window.fetch = async () => (window.fetchCount++, body([chunk('添了些油。<JSONPatch>[{"value": -7}]</JSONPatch>'), done]));`);
  const send = async () => {
    await app.locator('#send_textarea').fill('继续');
    await app.locator('#send_but').click();
  };
  const replied = count => until(count => _generationState === 'idle' && getActiveSession('c1').msgs.length === count, '回复', count);

  try {
    // Sent before the scripts have started: the message waits for them instead of getting there first.
    await answer();
    await install(plain, {boot: 1500, gap: 20});
    await (await at('button'))();
    await chosen();
    await send();
    await until(() => $('typing').classList.contains('show') && $('generation-status-text').textContent === '正在等卡片脚本启动', '界面显示在等');
    assert.equal(await values(), 'a无', '等的时候消息还没进聊天');
    await replied(3);
    await holds('a80 u80 a73', '首次进入，脚本没启动完就发');
    await oil('大风 80');
    for (const [entry, note] of [['clearChat', '清空'], ['addSession', '新建']]) {
      await fresh(entry);
      await (await at('button'))();
      await chosen();
      await send();
      await replied(3);
      await holds('a80 u80 a73', note + '后马上选、马上发');
      await oil('大风 80');
    }

    // So does one that an option of the opening sends, and one sent while the choice is still being carried out.
    for (const way of ['.command', '.create']) {
      await install(opening, {boot: 1200, gap: 20});
      await (await at(way))();
      await replied(3);
      await holds('a80 u80 a73', '开场里的选项 ' + way);
    }
    let release;
    held['/note.json'] = new Promise(resolve => { release = resolve; });
    await install(guide, {boot: 0, gap: 20});
    await written();
    await app.waitForTimeout(400);
    await (await at('.mode'))();
    await send();
    await app.waitForTimeout(400);
    assert.equal(await app.evaluate(() => getActiveSession('c1').msgs.length), 1, '选的开场还没换好，消息先等着');
    release();
    await replied(3);
    await holds('a80 u80 a73', '点了模式还没换好就发');
    // However long the scripts take to start.
    await app.evaluate(() => { window.fetchCount = 0; });
    await install(plain, {boot: 4000, gap: 20});
    await (await at('button'))();
    await chosen();
    await send();
    await replied(3);
    await holds('a80 u80 a73', '脚本四秒才启动');

    // Waiting can be called off; the text stays in the composer and nothing was sent.
    await install(guide, {boot: 1500, gap: 20});
    await app.waitForTimeout(100);
    await send();
    await until(() => $('generation-status-text').textContent === '正在等卡片脚本启动', '界面显示在等');
    await app.waitForTimeout(450);
    await app.locator('#send_but').click();
    await until(() => _generationState === 'idle', '取消等待');
    assert.deepEqual(await app.evaluate(() => [getActiveSession('c1').msgs.length, $('send_textarea').value, window.fetchCount]), [1, '继续', 1]);

    // So does leaving the chat: the message ends up in neither.
    await install(guide, {boot: 1500, gap: 20});
    await app.evaluate(async () => {
      const row = createBlankSession('别处', 's2');
      Object.assign(row, {greetingChosen: true, creatorNotesSeen: true});
      appendOpeningGreeting(getChar(), row, getChar().first_mes, 0);
      getSessions('c1').sessions.push(row);
    });
    await send();
    await until(() => $('generation-status-text').textContent === '正在等卡片脚本启动', '界面显示在等');
    await app.evaluate(() => switchSession('s2'));
    await until(() => _generationState === 'idle', '换对话取消等待');
    await app.getByText('刚才的消息没有发出').waitFor({timeout: 3000});
    await app.waitForTimeout(300);
    assert.deepEqual(await app.evaluate(() => [getSessions('c1').sessions.map(row => row.msgs.length), $('send_textarea').value, window.fetchCount]), [[1, 1], '继续', 1]);

    // A greeting picked right before sending comes first.
    await install(plain, {boot: 0, gap: 600});
    await logged('read');
    await app.evaluate(() => { switchOpeningGreeting(0, 1); $('send_textarea').value = '继续'; sendMessage(); });
    await replied(3);
    await holds('a80 u80 a73', '点箭头后立即发送');

    // A download that never comes: the reader decides.
    const file = mvu.address.slice(origin.length);
    held.abort = file;
    await app.evaluate(() => { window.CARD_SCRIPT_RETRY_MS = [50, 50]; });
    await install(opening, {boot: 1, gap: 20});
    await send();
    await app.getByText('现在发送，状态栏可能一直是空的').waitFor({timeout: 8000});
    held.abort = '';
    await app.locator('#app-prompt-ok').click();
    await replied(3);
    await holds('a80 u80 a73', '重新下载后再发出');
    // Frontends that looked for the scripts once, when they had not arrived, start again when they have.
    held.abort = file;
    await app.evaluate(() => { window.CARD_SCRIPT_RETRY_MS = [400, 50]; });
    await install(opening.replace("waitGlobalInitialized('Mvu').then(() => {", '(() => { if (!parent.Mvu) return;').replace(/\}\);\n<\/script>/, '})();\n</script>'), {boot: 1, gap: 20});
    await until(() => [...document.querySelectorAll('#chat iframe')].some(frame => frame.contentDocument?.querySelector('.oil')) && _cardScriptLibraryLive.downloads, '第一次没下载成功');
    held.abort = '';
    await oil('大风 80');

    held.abort = file;
    await app.evaluate(() => { window.CARD_SCRIPT_RETRY_MS = [50, 50]; });
    await install(opening, {boot: 1, gap: 20});
    await send();
    await app.getByRole('button', {name: '照样发送'}).click({timeout: 8000});
    await replied(3);
    assert.equal(await values(), 'a无 u无 a无');
    held.abort = '';

    // A card without variable scripts sends at once, whatever its scripts are still doing.
    await install(opening, {}, 'new Promise(resolve => setTimeout(resolve, 6000));');
    await until(() => _cardScriptLibraryLive?.state === 'ready', '脚本库就绪');
    const before = Date.now();
    await send();
    await replied(3);
    assert.ok(Date.now() - before < 3000, '没有变量脚本的卡不等');

    // The variables are written while what the tap started is still under way: it is carried through.
    held['/note.json'] = new Promise(resolve => { release = resolve; });
    await install(guide, {boot: 300, gap: 20});
    await (await at('.mode'))();
    await logged('evaluated');
    await written();
    await app.waitForTimeout(500);
    release();
    await chosen();
    await oil('大风 80');
    // And a tap while the page is being drawn again reaches the new one.
    await install(guide, {boot: 300, gap: 20});
    const tap = await at('.mode');
    await until(() => document.querySelectorAll('#chat iframe').length === 2, '引导页重画');
    await tap();
    await chosen();
    await oil('大风 80');

    // A page that shows nothing of the chat is left alone, loading or already in use.
    requests.length = 0;
    await install(remote('plain'), {boot: 200, gap: 20});
    await (await at('.choice'))();
    await written();
    await app.waitForTimeout(400);
    assert.equal(await app.evaluate(() => document.querySelector('#chat iframe').contentDocument.querySelectorAll('.picked').length), 1, '已选的还在');
    assert.deepEqual([requests.filter(name => name === '/page.html').length, requests.filter(name => name.startsWith('/data/')).length], [1, 12], '页面和数据只取一次');
    await (await at('.start'))();
    await chosen();
    await oil('大风 80');
    // One that does show something of it still carries out what was asked of it first.
    held['/note.json'] = new Promise(resolve => { release = resolve; });
    let arrive;
    held[file] = new Promise(resolve => { arrive = resolve; });
    await install(remote('reads'), {boot: 0, gap: 20});
    await (await at('.start'))();
    arrive();
    await logged('written');
    await app.waitForTimeout(300);
    release();
    await chosen();
    await oil('大风 80');

    // Another greeting is shown between MVU reading the variables of the first and writing them back.
    for (const [via, times] of [['引导页', {gap: 400}], ['候选箭头', {gap: 400}], ['候选箭头', {gap: 600, loose: true}], ['候选箭头', {gap: 600, loose: true, polls: 6}], ['候选箭头', {gap: 1500, cap: 500}]]) {
      await app.evaluate(cap => { window.CARD_SCRIPT_TURN_MS = cap; }, times.cap || 5000);
      await install(plain, {boot: 0, ...times});
      await logged('read');
      await app.evaluate(via => {
        if (via === '候选箭头') return void switchOpeningGreeting(0, 1);
        document.querySelector('#chat iframe').contentWindow.setChatMessages([{message_id: 0, swipe_id: 1}]);
      }, via);
      await chosen();
      await app.waitForTimeout(times.gap + 300);
      await holds('a80', via + '在读和写之间换开场白 ' + JSON.stringify(times));
      await oil('大风 80');
    }
    console.log('开场变量：没启动完就发、清空与新建后马上选和发、取消等待、下载失败的选择、点击不丢、联网引导页不重开、换开场白撞上写回，均通过');
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
