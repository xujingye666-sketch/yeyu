'use strict';

// A reply that is finished while the reader is elsewhere, or left the moment it is finished, still has its variables
// worked out: once, in its own chat, when that chat is open again, and before anything is sent there. MVU takes no
// notice of a second reply within three seconds of the last, which must not cost one its variables, and it may take long.
const assert = require('node:assert/strict');
const {openStreamPage} = require('./helpers/stream-page');
const {waitForAppReady} = require('./helpers/app-ready');
const mvu = require('./helpers/mvu-stand-in');

const opening = '夜里，灯塔亮着。\n<initvar>{"灯油": 80, "天气": "大风"}</initvar>';
const lamp = '```html\n<!DOCTYPE html><html><body><p class="oil"></p><script>waitGlobalInitialized("Mvu").then(() => {' +
  'document.querySelector(".oil").textContent = "灯油" + (getVariables({type: "message", message_id: getCurrentMessageId()}).stat_data || {}).灯油;});</script></body></html>\n```';
const text = '灯影晃了晃。<JSONPatch>[{"op":"delta","path":"/灯油","value":-7}]</JSONPatch>\n' + lamp;

const scenariosOf = ({app, until, values, worked, ready, go, send, writing, finish, reload, away, updates}) => ({
  async 生成中切到同卡的另一段再切回() {
    await away();
    assert.deepEqual(await values('a'), [80, '无'], '离开期间不算');
    await go('a');
    await worked('a', [80, 73], '切回后补算');
    await send(false);
    await worked('a', [80, 73, 66], '接着聊从新值算');
    // It may have been left before its own opening was dealt with.
    await go('b');
    await ready('b');
    assert.deepEqual(await values('b'), [80], '没有写进另一段');
  },
  async 切走后在另一段也聊了() {
    await away();
    await ready('b');
    await send(false);
    await worked('b', [80, 73], '另一段照常');
    await go('a');
    await send(false);
    await worked('a', [80, 73, 66], '马上发送也先补算上一条');
    await worked('b', [80, 73], '另一段不变');
  },
  async 写完立刻切走() {
    await ready('a');
    await send(false);
    await until(() => getSessions('c1').sessions[0].msgs.length === 3, '回复保存');
    await go('b');
    await ready('b');
    await go('a');
    await worked('a', [80, 73], '切回后');
    await worked('b', [80], '另一段不变');
  },
  async 切到别的角色() {
    await away(() => app.evaluate(() => selectCharacter('c2')));
    await app.evaluate(() => selectCharacter('c1'));
    await worked('a', [80, 73], '回到角色后');
  },
  async 后台写完后重启() {
    await away();
    await reload();
    assert.equal(await app.evaluate(() => getActiveSession('c1').id), 'b');
    await go('a');
    await worked('a', [80, 73], '重启后回到那段对话');
    await reload();
    await worked('a', [80, 73], '算过的重启后不再算');
    await send(false);
    await worked('a', [80, 73, 66], '接着聊');
  },
  async 两段对话都没算完() {
    await away();
    await ready('b');
    await send(true);
    await writing();
    await go('a');
    await finish();
    await worked('a', [80, 73], '甲');
    await go('b');
    await worked('b', [80, 73], '乙');
    await worked('a', [80, 73], '甲不变');
  },
  async 新候选写完时不在() {
    await ready('a');
    await send(false);
    await worked('a', [80, 73], '先有一条');
    await send(true, 'generateMessageSwipe(2)');
    await writing();
    await go('b');
    await finish();
    await go('a');
    await worked('a', [80, 73], '新候选从前一条的值算起');
    assert.equal(await app.evaluate(() => getActiveSession('c1').msgs[2].swipes.length), 2);
    await app.evaluate(() => switchMessageSwipe(2, -1));
    await worked('a', [80, 73], '旧候选还是自己的值');
  },
  async 连着很快地回复() {
    await ready('a');
    await send(false);
    await worked('a', [80, 73], '第一条');
    await send(false);
    await worked('a', [80, 73, 66], '紧跟着的第二条没有漏掉');
    assert.equal(await updates(), 4, '发出的和收到的各算一次');
  },
});
// What scripts and the reader may do while the variables are being worked out.
const crossingScenariosOf = ({app, until, worked, ready, go, send, writing, finish, away, times, startCatchUp, updates}) => ({
  async 前面的监听器很慢() {
    await times({slow: 1300});
    await ready('a');
    await send(false);
    await until(() => getActiveSession('c1').msgs.length === 3 && _generationState === 'idle', '第一条写完');
    await send(false);
    await worked('a', [80, 73, 66], '从变量脚本听到的时候起算间隔');
  },
  async 脚本不说什么时候算完() {
    await times({loose: true, gap: 1600});
    await ready('a');
    await send(false);
    await until(() => window.mvuLog.includes('read') && _generationState === 'idle', '开始算第一条');
    await send(false);
    await worked('a', [80, 73, 66], '下一条等上一条算完');
  },
  async 补算要很久() {
    await away();
    await startCatchUp(9000);
    await send(false);
    await app.waitForTimeout(8600);
    assert.equal(await app.evaluate(() => getActiveSession('c1').msgs.length), 3, '下一条还在等');
    await times({gap: 150});
    await worked('a', [80, 73, 66], '等补算完再发');
  },
  async 脚本在后面加了一条() {
    await away();
    await app.evaluate(async () => {
      const session = getSessions('c1').sessions.find(row => row.id === 'a');
      session.msgs.push({role: 'assistant', seq: allocateMessageSeq(session), content: '后记。', time: 1});
      await saveData('sessions');
    });
    await go('a');
    await until(() => getActiveSession('c1').msgs.every(row => !row.generationMeta?.receiptPending), '后记前面的那条补算');
    await send(false);
    await worked('a', [80, 73, 73, 66], '接着聊从补算后的值算');
  },
  async 脚本在后面加了用户的话() {
    await away();
    await app.evaluate(async () => {
      const session = getSessions('c1').sessions.find(row => row.id === 'a');
      session.msgs.push({role: 'user', seq: allocateMessageSeq(session), content: '自言自语。', time: 1});
      await saveData('sessions');
    });
    await go('a');
    await until(() => getActiveSession('c1').msgs.every(row => !row.generationMeta?.receiptPending), '前面的那条补算');
    await send(false);
    await worked('a', [80, 73, 66], '接着聊从补算后的值算');
  },
  async 正在补算时换候选() {
    await ready('a');
    await send(false);
    await worked('a', [80, 73], '先有一条');
    await send(true, 'generateMessageSwipe(2)');
    await writing();
    await go('b');
    await finish();
    await startCatchUp(900);
    await app.evaluate(() => { getActiveSession('c1').msgs[2].yeyuMvu.candidates[0].state.天气 = '记号'; return switchMessageSwipe(2, -1); });
    assert.deepEqual(await app.evaluate(() => { const row = getActiveSession('c1').msgs[2]; return [row.swipeId, row.yeyuMvu.candidates.map(item => item.state.天气)]; }),
      [0, ['记号', '大风']], '写进正在算的那个候选，再换过去');
  },
  async 正在补算时删候选() {
    await ready('a');
    await send(false);
    await worked('a', [80, 73], '先有一条');
    await send(true, 'generateMessageSwipe(2)');
    await writing();
    await go('b');
    await finish();
    await startCatchUp(900);
    await app.evaluate(() => { getActiveSession('c1').msgs[2].yeyuMvu.candidates[0].state.天气 = '记号'; return deleteMessageSwipeCandidate(1, {messageIndex: 2}); });
    await app.waitForTimeout(1300);
    assert.deepEqual(await app.evaluate(() => getActiveSession('c1').msgs[2].yeyuMvu.candidates.map(item => item.state.天气)), ['记号'], '剩下的候选不变');
  },
  async 等着补算时换了候选() {
    await ready('a');
    await send(false);
    await worked('a', [80, 73], '先有一条');
    await send(true, 'generateMessageSwipe(2)');
    await writing();
    await go('b');
    await finish();
    // Start the gap before returning: a pending announcement may already be delivering the event.
    await ready('b');
    await app.evaluate(() => { window.mvuLog.length = 0; _cardScriptLibraryLive.receivedAt = Date.now(); });
    await go('a');
    await until(() => {
      const heard = _cardRepliesHeard.get(getActiveSession('c1').msgs[2]);
      return _cardScriptLibraryLive.settledOwner === _cardScriptLibraryLive.owner && heard && !heard.telling;
    }, '在等间隔');
    await app.evaluate(() => switchMessageSwipe(2, -1));
    await app.waitForTimeout(3600);
    assert.equal(await updates(), 0, '旧候选不再算');
    await app.evaluate(() => switchMessageSwipe(2, 1));
    await until(() => !getActiveSession('c1').msgs[2].generationMeta?.receiptPending, '换回新候选后补算');
    await worked('a', [80, 73], '新候选');
  },
});

async function run(names) {
  const {page: app, scenario, close} = await openStreamPage({viewport: {width: 412, height: 900}});
  await app.route('https://scripts.example.test/**', route =>
    route.fulfill({contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body: mvu.source}).catch(() => {}));
  // The provider answers when the test lets it.
  await app.addInitScript(() => {
    window.mvuLog = [];
    window.mvuTimes = {boot: 60, gap: 150, throttle: 3000};
  });
  const provider = () => app.evaluate(text => {
    const encoder = new TextEncoder(), send = (controller, value) => controller.enqueue(encoder.encode('data: ' + value + '\n\n'));
    window.fetch = async () => new Response(new ReadableStream({
      async start(controller) {
        send(controller, JSON.stringify({choices: [{delta: {content: text}}]}));
        if (window.hold) await new Promise(resolve => { window.finish = resolve; });
        send(controller, '{"choices":[{"delta":{},"finish_reason":"stop"}]}');
        send(controller, '[DONE]');
        controller.close();
      },
    }), {headers: {'content-type': 'text/event-stream'}});
  }, text);
  const install = () => scenario('灯塔卡', `
    const {char} = await reset();
    window.mvuLog = [];
    window.mvuTimes = {boot: 60, gap: 150, throttle: 3000};
    window.hold = false;
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
    char.scriptsEnabled = true;
    char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [
      {id: 'slow', name: '慢', type: 'script', enabled: true, content: 'eventOn(tavern_events.MESSAGE_RECEIVED, () => new Promise(resolve => setTimeout(resolve, parent.mvuTimes.slow || 0)));'},
      {id: 'mvu', name: 'MVU', type: 'script', enabled: true, content: ${JSON.stringify(`import "${mvu.address}"`)}}]}};
    char.first_mes = ${JSON.stringify(opening)};
    const plain = parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name: '旁人', description: '路过。', first_mes: '你好。'}});
    plain.id = 'c2';
    const chat = (owner, id, name) => {
      const row = createBlankSession(name, id);
      row.msgs = [];
      appendOpeningGreeting(owner, row, owner.first_mes, 0);
      row.greetingChosen = row.creatorNotesSeen = true;
      return row;
    };
    D.characters = [char, plain];
    D.chats = {c1: {activeSid: 'a', sessions: [chat(char, 'a', '甲'), chat(char, 'b', '乙')]}, c2: {activeSid: 'x', sessions: [chat(plain, 'x', '丙')]}};
    await saveData(['meta', 'characters', 'sessions'], {urgent: true});
    setGenerationState('idle');
    cardScriptLibraryDispose();
    D.currentCharId = 'c1';
    renderChat();
    updateChatUI();
  `).then(provider);
  const until = (check, note, arg) => app.waitForFunction(check, arg, {timeout: 15000, polling: 20})
    .catch(async () => { throw new Error('没等到：' + note + ' ' + JSON.stringify(await state())); });
  const values = id => app.evaluate(id => getSessions('c1').sessions.find(row => row.id === id).msgs.filter(row => row.role === 'assistant').map(row => {
    const data = row.yeyuMvu?.candidates?.[messageActiveSwipeIndex(row)]?.state;
    return data ? data.灯油 : '无';
  }), id);
  const state = async () => ({a: await values('a'), b: await values('b'), log: await app.evaluate(() => window.mvuLog)});
  const worked = async (id, expected, note) => {
    await until(([id, expected]) => JSON.stringify(getSessions('c1').sessions.find(row => row.id === id).msgs.filter(row => row.role === 'assistant')
      .map(row => row.yeyuMvu?.candidates?.[messageActiveSwipeIndex(row)]?.state?.灯油 ?? '无')) === JSON.stringify(expected) &&
      getSessions('c1').sessions.find(row => row.id === id).msgs.every(row => !row.generationMeta?.receiptPending), note, [id, expected]);
    // What was worked out stays, and only the newest message shows it.
    await app.waitForTimeout(400);
    assert.deepEqual(await values(id), expected, note);
    if (await app.evaluate(id => getActiveSession(D.currentCharId).id === id, id))
      await until(value => [...document.querySelectorAll('#chat iframe')].some(frame => frame.contentDocument?.querySelector('.oil')?.textContent === '灯油' + value),
        note + '，状态栏', expected.at(-1));
  };
  const ready = id => until(id => _cardScriptLibraryLive?.state === 'ready' && cardScriptLibraryInChat() && _cardScriptLibraryLive.settledOwner === _cardScriptLibraryLive.owner &&
    getActiveSession(D.currentCharId).id === id, '脚本库在' + id, id);
  const go = id => app.evaluate(id => switchSession(id), id);
  const send = (hold, action = 'sendMessage()') => app.evaluate(([hold, action]) => {
    window.hold = hold;
    window.finish = null;
    document.getElementById('send_textarea').value = '继续';
    window.sending = (0, eval)(action);
  }, [hold, action]);
  const writing = () => until(() => !!window.finish, '回复写到一半');
  const finish = async () => { await app.evaluate(() => { window.finish(); return window.sending; }); };
  const reload = async () => {
    await app.evaluate(() => flushPendingSave());
    await app.reload();
    await waitForAppReady(app);
    await provider();
  };
  const away = async (to = () => go('b')) => { await ready('a'); await send(true); await writing(); await to(); await finish(); };

  const times = change => app.evaluate(change => { Object.assign(window.mvuTimes, change); }, change);
  const startCatchUp = async gap => {
    // Let b finish its greeting first: that read is not the reply in a. A reused script keeps the original array.
    await ready('b');
    await app.evaluate(gap => { window.mvuTimes.gap = gap; window.mvuLog.length = 0; }, gap);
    await go('a');
    await until(() => window.mvuLog.includes('read') && _cardRepliesHeard.get(getActiveSession('c1').msgs[2])?.telling, '开始补算');
  };
  const updates = () => app.evaluate(() => window.mvuLog.filter(row => row === 'written').length);
  const tools = {app, until, values, worked, ready, go, send, writing, finish, reload, away, times, startCatchUp, updates}, scenarios = {...scenariosOf(tools), ...crossingScenariosOf(tools)};
  try {
    for (const name of names || Object.keys(scenarios)) {
      await install();
      await scenarios[name]().catch(error => { error.message = name + '：' + error.message; throw error; });
    }
  } finally {
    await close();
  }
}

const halves = [['生成中切到同卡的另一段再切回', '写完立刻切走', '切到别的角色'], ['切走后在另一段也聊了', '两段对话都没算完'], ['后台写完后重启', '新候选写完时不在', '连着很快地回复'],
  ['前面的监听器很慢', '脚本不说什么时候算完', '脚本在后面加了一条', '脚本在后面加了用户的话'], ['补算要很久'], ['等着补算时换了候选', '正在补算时换候选', '正在补算时删候选']];
Promise.all((process.argv[2] ? [process.argv.slice(2)] : halves).map(names => run(names))).then(() => {
  console.log('variables of a reply finished out of sight are worked out once, in its own chat');
}).catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
