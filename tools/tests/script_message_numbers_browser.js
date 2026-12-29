'use strict';

// A script reads the reply still being written as the last message, so every call that takes a message number must
// count it too: what a number reads is what it writes. Calls naming that reply do nothing and never land on a saved
// message; the script library and a frontend inside the reply go through the same list.
const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');

const card = '```html\n<html><body><p>天气</p><script>try { window.mine = {id: getCurrentMessageId(), vars: getVariables({type: "message", message_id: getCurrentMessageId()}), mvu: Mvu.getCurrentMvuData()}; } catch (error) { window.mine = String(error); }</script></body></html>\n```';
// Runs inside a frame; `id` names the reply being written.
const calls = `async (id) => {
  const message = {type: 'message', message_id: id}, seen = {};
  seen.read = getChatMessages(id).map(row => [row.message_id, row.role, row.message]);
  seen.variables = [getVariables(message), Mvu.getMvuData(message)];
  replaceVariables({bad: 1}, message);
  updateVariablesWith(value => ({...value, bad: 2}), message);
  await updateVariablesWith(async value => ({...value, bad: 3}), message);
  insertOrAssignVariables({bad: 4}, message);
  insertVariables({bad: 5}, message);
  deleteVariable('kept', message);
  Mvu.replaceMvuData({stat_data: {bad: 6}}, message);
  await setChatMessages([{message_id: id, message: '坏', data: {bad: 7}, swipes: ['坏']}]);
  await setChatMessages([{message_id: id, message: '坏'}], {refresh: 'all'});
  await setChatMessage('坏', id);
  await deleteChatMessages([id]);
  await TavernHelper.refreshOneMessage(id);
  seen.format = TavernHelper.formatAsDisplayedMessage('**粗**', {message_id: id});
  seen.all = [getAllVariables().kept, EjsTemplate.allVariables(id).kept];
  const context = await EjsTemplate.prepareContext({}, id);
  context.setMessageVar('bad', 8);
  context.setMessageVar('bad', 9, {withMsg: {id}});
  await EjsTemplate.evalTemplate('<% setvar("bad", 10, {scope: "message"}) %>', context);
  await EjsTemplate.saveVariables(context);
  seen.context = context.getMessageVar('kept');
  await SillyTavern.deleteMessage(id);
  await SillyTavern.deleteMessage(id, 0);
  await SillyTavern.swipe.right(null, {forceMesId: id});
  return seen;
}`;

(async () => {
  const {page, scenario, close} = await openStreamPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const saved = () => page.evaluate(() => JSON.stringify(getActiveSession('c1').msgs));
  const numbers = () => page.evaluate(() => {
    const script = _cardScriptLibraryLive.frame.contentWindow, frame = document.querySelector('#stream-msg iframe').contentWindow;
    return [script.getLastMessageId(), script.getChatMessages(-1)[0].message_id, Number(document.querySelector('#stream-msg').getAttribute('mesid')), frame.getCurrentMessageId()];
  });
  try {
    await page.evaluate(card => { window.__card = card; }, card);
    await scenario('准备', `
      const {char, session} = await reset({visible: false});
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
      char.scriptsEnabled = true;
      char.regexScripts = [{id: 'w', scriptName: '天气', findRegex: '\\\\[天气\\\\]', replaceString: __card, placement: [2], markdownOnly: true, disabled: false}];
      char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [{id: 'n', name: '序号', type: 'script', enabled: true, content: 'window.parent.Mvu = {getMvuData: getVariables, replaceMvuData: replaceVariables}; window.started = true;'}]}};
      session.greetingChosen = true;
      session.msgs = [
        {role: 'user', seq: 1, content: '用户第一句', time: 1},
        {role: 'assistant', seq: 2, content: '上一条回复', time: 2, swipes: ['上一条回复', '另一个候选'], swipeId: 0},
      ];
      session.nextMessageSeq = 3;
      D.currentCharId = 'c1';
      setGenerationState('idle');
      renderChat();
      window.__toasts = [];
      const show = toast;
      toast = (text, kind) => { if (kind === 'err' || /正在生成/.test(text)) __toasts.push(text); return show(text, kind); };
      let go;
      window.__go = () => go();
      const gate = new Promise(resolve => { go = resolve; });
      window.fetch = async () => new Response(new ReadableStream({async start(controller) {
        controller.enqueue(chunk('写到一半。[天气]'));
        await gate;
        controller.enqueue(chunk('写完了。'));
        controller.enqueue(done);
        controller.close();
      }}), {headers: {'content-type': 'text/event-stream'}});
    `);
    await page.waitForFunction(() => _cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready');
    await page.evaluate(() => {
      document.getElementById('send_textarea').value = '用户第二句';
      window.__sending = sendMessage();
    });
    await page.waitForFunction(() => {
      const frame = document.querySelector('#stream-msg iframe.yeyu-card-frontend-frame');
      return frame && frame.contentWindow && frame.contentWindow.mine;
    });
    assert.deepStrictEqual(await page.evaluate(() => document.querySelector('#stream-msg iframe').contentWindow.mine), {id: 3, vars: {}, mvu: {}}, '界面启动时按自己的序号读变量，得到空对象');
    assert.deepStrictEqual(await numbers(), [3, 3, 3, 3]);
    await page.evaluate(() => _cardScriptLibraryLive.frame.contentWindow.replaceVariables({kept: '用户的变量'}, {type: 'message', message_id: 2}));

    // The reply being written, by its number and from the end, from both kinds of frame.
    const before = await saved();
    for (const [who, frame] of [['常驻脚本', '_cardScriptLibraryLive.frame'], ['消息内前端', 'document.querySelector("#stream-msg iframe")']])
      for (const id of [3, -1]) {
        const seen = await page.evaluate(`${frame}.contentWindow.eval(${JSON.stringify('(' + calls + ')')})(${id})`);
        assert.deepStrictEqual(seen, {
          read: [[3, 'assistant', '写到一半。[天气]']], variables: [{}, {}],
          format: '<span class="passage"><span class="tone-bold">粗</span></span>', all: ['用户的变量', '用户的变量'], context: '用户的变量',
        }, who + ' ' + id);
        assert.strictEqual(await saved(), before, who + ' ' + id + '：已存的消息、变量与条数都没变');
      }
    // What a number from the end reads is what it writes, for the saved messages too.
    assert.deepStrictEqual(await page.evaluate(async () => {
      const script = _cardScriptLibraryLive.frame.contentWindow, session = getActiveSession('c1'), read = script.getChatMessages(-2)[0];
      await script.setChatMessages([{message_id: -2, message: read.message + '（改）'}]);
      script.updateVariablesWith(value => ({...value, more: 1}), {type: 'message', message_id: -2});
      return [read.message_id, session.msgs.map(row => row.content), script.getVariables({type: 'message', message_id: 2}), script.EjsTemplate.allVariables(-3).kept === undefined, script.substitudeMacros('{{lastMessageId}}')];
    }), [2, ['用户第一句', '上一条回复', '用户第二句（改）'], {kept: '用户的变量', more: 1}, true, '2'], '倒数的序号读写同一条；宏仍只认已存的消息');
    // While an updater waits, a message put before the reply takes its number: neither that message nor the saved one
    // counted from the end gets what was meant for another.
    assert.deepStrictEqual(await page.evaluate(async () => {
      const script = _cardScriptLibraryLive.frame.contentWindow, session = getActiveSession('c1');
      let go;
      const wait = new Promise(resolve => { go = resolve; });
      const update = id => script.updateVariablesWith(async value => { await wait; return {...value, held: id}; }, {type: 'message', message_id: id});
      const updates = [update(3), update(-1), update(-3)];
      await script.createChatMessages([{role: 'system', message: '插队', data: {own: 1}}], {insert_before: 3});
      go();
      await Promise.all(updates);
      const seen = [0, 1, 2, 3].map(id => script.getVariables({type: 'message', message_id: id}));
      await script.deleteChatMessages([3]);
      script.replaceVariables({}, {type: 'message', message_id: 1});
      return [seen.map(row => row.held || 0), seen[3].own, script.formatAsTavernRegexedString('{{lastMessageId}}', 'ai_output', 'display', {depth: 0}), session.msgs.length];
    }), [[0, -3, 0, 0], 1, '2', 3], '等待期间插入消息，变量仍写给原来那条');
    // Places between messages: the reply being written stays last.
    assert.deepStrictEqual(await page.evaluate(async () => {
      const script = _cardScriptLibraryLive.frame.contentWindow, session = getActiveSession('c1'), order = [];
      const note = () => order.push(session.msgs.map(row => row.content.slice(0, 5)).join(' '));
      await script.createChatMessages([{role: 'system', message: '旁白甲'}], {insert_before: -1});
      note();
      await script.createChatMessages([{role: 'system', message: '旁白乙'}], {insert_at: -2});
      note();
      await script.createChatMessages([{role: 'system', message: '旁白丙'}]);
      note();
      await script.createChatMessages([{role: 'system', message: '旁白丁'}], {insert_before: 1});
      note();
      await script.deleteChatMessages([1]);
      await script.rotateChatMessages(-4, -2, -1);
      note();
      await script.rotateChatMessages(3, 5, script.getLastMessageId() + 1);
      note();
      await script.deleteChatMessages([-4, -3, -2, -1]);
      note();
      return order;
    }), [
      '用户第一句 上一条回复 用户第二句 旁白甲', '用户第一句 上一条回复 用户第二句 旁白乙 旁白甲', '用户第一句 上一条回复 用户第二句 旁白乙 旁白甲 旁白丙',
      '用户第一句 旁白丁 上一条回复 用户第二句 旁白乙 旁白甲 旁白丙',
      '用户第一句 上一条回复 用户第二句 旁白丙 旁白乙 旁白甲', '用户第一句 上一条回复 用户第二句 旁白甲 旁白丙 旁白乙', '用户第一句 上一条回复 用户第二句',
    ]);
    assert.deepStrictEqual(await numbers(), [3, 3, 3, 3], '插入、旋转、删除后序号仍一致');

    await page.evaluate(() => { window.__go(); return window.__sending; });
    await page.waitForFunction(() => _generationState === 'idle');
    assert.deepStrictEqual(await page.evaluate(() => {
      const script = _cardScriptLibraryLive.frame.contentWindow, session = getActiveSession('c1');
      return [session.msgs.map(row => row.content), script.getChatMessages(-1)[0].message, script.getVariables({type: 'message', message_id: -1}).bad === undefined, window.__toasts];
    }), [['用户第一句', '上一条回复', '用户第二句（改）', '写到一半。[天气]写完了。'], '写到一半。[天气]写完了。', true, []], '回复提交后内容完整，期间没有报错');
    assert.deepStrictEqual(errors, []);
    console.log('message numbers read and write the same message while a reply is being written');
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
