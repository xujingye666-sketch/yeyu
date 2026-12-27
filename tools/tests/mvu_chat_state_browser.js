'use strict';

// A card whose variables are kept by MVU with a mvu_zod.js structure, played through the app's own clear, send and
// regenerate. The MVU served here keeps the three rules of MagVarUpdate that decide the outcome: it initializes a
// chat once per chat id, it builds on the newest earlier record holding both stat_data and schema, and with
// mvu_zod.js `schema` is a text.
const assert = require('node:assert/strict');
const {openStreamPage} = require('./helpers/stream-page');
const {waitForAppReady} = require('./helpers/app-ready');

const address = 'https://scripts.example.test/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js';
const mvu = `
  const read = id => getVariables({type: 'message', message_id: id});
  const before = id => {
    for (let at = id - 1; at >= 0; at--) {
      const data = read(at);
      if (data.stat_data !== undefined && data.schema !== undefined) return structuredClone(data);
    }
  };
  const record = oil => ({initialized_lorebooks: {灯塔书: []}, stat_data: {灯油: oil}, schema: '没有用别管这个'});
  const update = async id => {
    const data = before(id || 1);
    if (!data) return;
    const block = /<JSONPatch>([^]*?)<\\/JSONPatch>/.exec(getChatMessages(id)[0].message);
    for (const step of block ? JSON.parse(block[1]) : [])
      data.stat_data.灯油 = step.op === 'delta' ? data.stat_data.灯油 + step.value : step.value;
    await updateVariablesWith(old => Object.assign(old, data), {type: 'message', message_id: id});
  };
  let opened;
  const open = async id => {
    if (id === opened) return;
    opened = id;
    if (!SillyTavern.chat.length || before(getLastMessageId() + 1)) return;
    const [greeting] = getChatMessages(0, {include_swipes: true});
    await setChatMessages([{message_id: 0, swipes_data: greeting.swipes.map(() => record(80))}]);
  };
  eventOn(tavern_events.CHAT_CHANGED, open);
  eventOn(tavern_events.MESSAGE_SENT, update);
  eventOn(tavern_events.MESSAGE_RECEIVED, update);
  await open(SillyTavern.getCurrentChatId());
  initializeGlobal('Mvu', {});
`;
const frontend = body => '```html\n<!DOCTYPE html><html><body>' + body + '</body></html>\n```';
const menu = frontend('<button onclick="setChatMessages([{message_id: 0, swipe_id: 1}])">灯塔开局</button>');
const lamp = '夜里，灯塔亮着。\n' + frontend(`<p class="oil"></p><script>
  waitGlobalInitialized('Mvu').then(() => setInterval(() => {
    const data = getVariables({type: 'message', message_id: getCurrentMessageId()}).stat_data;
    document.querySelector('.oil').textContent = '灯油：' + (data ? data.灯油 : '');
  }, 50));
</script>`);

(async () => {
  const {page, scenario, close} = await openStreamPage({viewport: {width: 412, height: 900}});
  await page.route('https://scripts.example.test/**', route =>
    route.fulfill({contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body: mvu}));
  const install = () => scenario('灯塔卡', `
    const {char, session} = await reset();
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
    char.scriptsEnabled = true;
    char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [
      {id: 'mvu', name: 'MVU', type: 'script', enabled: true, content: ${JSON.stringify(`import "${address}"`)}}]}};
    char.first_mes = ${JSON.stringify(menu)};
    char.alternate_greetings = [${JSON.stringify(lamp)}];
    session.greetingChosen = session.creatorNotesSeen = true;
    session.msgs = [];
    appendOpeningGreeting(char, session, char.first_mes, 0);
    markCardFrontendChatCreated(char, session);
    D.currentCharId = char.id;
    await saveData(['meta', 'characters', 'sessions'], {urgent: true});
    setGenerationState('idle');
    renderChat();
    updateChatUI();
  `);
  // A redrawn frontend stays on screen until its replacement has painted, so two may stand there for a moment.
  const shown = (selector, text) => page.waitForFunction(([selector, text]) => {
    const frames = [...document.querySelectorAll('#chat iframe')], node = frames.length === 1 && frames[0].contentDocument?.querySelector(selector);
    return node && node.textContent === text;
  }, [selector, text], {timeout: 8000});
  // Clicked in the task that finds it: a pointer aimed from here could land while the frontend is being redrawn.
  const choose = () => page.waitForFunction(() => {
    const button = document.querySelector('#chat iframe')?.contentDocument?.querySelector('button');
    if (button) button.click();
    return !!button;
  }, null, {timeout: 8000});
  const oil = async (value, note) => {
    try { await shown('.oil', '灯油：' + value); }
    catch { assert.fail(note + '，状态栏显示：' + await page.evaluate(() => [...document.querySelectorAll('#chat iframe')].map(frame => frame.contentDocument?.body.innerText).join('|'))); }
  };
  // Clears through the menu's own entry, the confirmation and the greeting picker.
  const clear = async greeting => {
    await page.evaluate(() => { window.clearing = clearChat(); });
    await page.locator('#app-prompt-ok').click();
    await page.locator('#greeting-list > *').nth(greeting).click();
    await page.locator('#greeting-modal .modal-ft button.primary').click();
    await page.evaluate(() => window.clearing);
  };
  const values = () => page.evaluate(() => getActiveSession('c1').msgs.map(message =>
    message.role === 'assistant' ? cardFrontendHostMessageData(message, null, getChar()).stat_data?.灯油 : null).filter(value => value !== null));
  // Replies sent back to back are announced CARD_REPLY_GAP_MS apart, so one may take over three seconds to be counted.
  const settled = async (expected, note) => {
    for (let wait = 0; wait < 200 && JSON.stringify(await values()) !== JSON.stringify(expected); wait++) await page.waitForTimeout(50);
    assert.deepEqual(await values(), expected, note);
  };
  const reply = (steps, action) => scenario('回复', `
    window.fetch = async () => body([chunk(${JSON.stringify('灯影晃了晃。<JSONPatch>' + JSON.stringify(steps) + '</JSONPatch>')}), done]);
    $('send_textarea').value = '继续';
    assert.strictEqual(await ${action || 'sendMessage()'}, true, '没有完成');
  `);
  const delta = value => [{op: 'delta', path: '/灯油', value}];
  try {
    await install();
    await settled([80], '首次进入');
    await choose();
    await oil(80, '首次进入');
    await reply(delta(-7));
    await settled([80, 73], '玩过一轮');

    for (const round of ['清空后', '连续再清空后']) {
      const id = await page.evaluate(() => getActiveSession('c1').id);
      await clear(0);
      await choose();
      await oil(80, round + '用卡片自己的选单');
      assert.notEqual(await page.evaluate(() => getActiveSession('c1').id), id);
    }
    await clear(1);
    await oil(80, '清空后用应用的开场白选择框');
    assert.deepEqual(await page.evaluate(() => getSessions('c1').sessions.map(row => [row.name, row.msgs.length])), [['草稿', 1]]);

    await page.reload();
    await waitForAppReady(page);
    await oil(80, '清空后重启应用');
    await reply(delta(-7));
    await settled([80, 73]);
    await reply(delta(-7));
    await settled([80, 73, 66], '增减必须逐轮累加');
    await reply([{op: 'replace', path: '/灯油', value: 30}]);
    await reply(delta(-7));
    await settled([80, 73, 66, 30, 23], '直接赋值后从新值继续增减');
    await reply(delta(-1), 'regenerateLast()');
    await settled([80, 73, 66, 30, 29], '重新生成从前一条的值算起');

    // What 1.2.1 to 1.2.5 r3 left on the device: no schema, and every record computed from the opening's 80.
    await page.evaluate(async () => {
      const session = getActiveSession('c1');
      session.msgs.forEach((message, index) => {
        const candidate = message.yeyuMvu.candidates[message.swipeId || 0];
        delete candidate.schema;
        candidate.state = {灯油: message.role === 'user' || !index ? 80 : 60 + index};
      });
      await saveData('sessions', {urgent: true});
    });
    await page.reload();
    await waitForAppReady(page);
    await settled([80, 62, 64, 66, 68]);
    await reply(delta(-7), 'regenerateLast()');
    await settled([80, 62, 64, 66, 59], '旧聊天重新生成从前一条回复的值算起');
    await reply(delta(-7));
    await settled([80, 62, 64, 66, 59, 52], '旧聊天从最近一条回复的值接着算');
    assert.deepEqual(await page.evaluate(() => {
      const message = {role: 'assistant', content: '', seq: 1}, write = data => {
        hostWriteApplyMessagePatch(message, {data}, getChar());
        return cardFrontendHostMessageData(message, 0, getChar());
      };
      const record = {initialized_lorebooks: {}, stat_data: {灯油: 1}};
      return [write({...record, schema: '文字', display_data: '说明', delta_data: null}), write(record), write(null)];
    }), [{initialized_lorebooks: {}, stat_data: {灯油: 1}, schema: '文字', display_data: '说明', delta_data: null},
      {initialized_lorebooks: {}, stat_data: {灯油: 1}}, {}], '脚本写什么就读到什么，主动去掉的 schema 不补回');
    console.log('MVU 聊天变量：清空后重新初始化（卡片选单、选择框、连续清空、重启）、增减累加、赋值混用、重新生成、旧聊天续算通过');
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
