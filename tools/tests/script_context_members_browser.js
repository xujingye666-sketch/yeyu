'use strict';

// What a card script reaches through SillyTavern.getContext(), used the way SillyTavern scripts use it.
const assert = require('assert');
const {openAppSession} = require('./helpers/app-session');

const card = {spec: 'chara_card_v2', spec_version: '2.0', data: {name: '钟表匠', description: '修表。', first_mes: '进来吧。', tags: ['工匠'],
  extensions: {tavern_helper: {scripts: [{id: 'kit', name: '工具箱', type: 'script', enabled: true, content: `
const {SlashCommandParser, SlashCommand, SlashCommandNamedArgument, SlashCommandArgument, ARGUMENT_TYPE} = SillyTavern.getContext();
SlashCommandParser.addCommandObject(SlashCommand.fromProps({
  name: 'wind', aliases: ['wd'], helpString: '上发条', returns: '圈数',
  namedArgumentList: [SlashCommandNamedArgument.fromProps({name: 'by', description: '谁', typeList: [ARGUMENT_TYPE.STRING]})],
  unnamedArgumentList: [new SlashCommandArgument('圈数', ARGUMENT_TYPE.NUMBER, true)],
  callback: async (args, value) => (args.by || '我') + '上了' + value + '圈',
}));
SillyTavern.registerSlashCommand('echo', () => '卡片的回声');
window.kit = SillyTavern.getContext();
`}]}}}};

(async () => {
  const app = await openAppSession({timeout: 15000}), {page} = app;
  const script = (run, arg) => page.evaluate(([source, arg]) => new Function('ctx', 'arg', 'return (' + source + ')(ctx, arg)')(
    _cardScriptLibraryLive.frame.contentWindow.kit, arg), [run.toString(), arg]);
  try {
    const {id} = await app.importCard({name: '钟表匠.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(card))});
    await app.enterCharacter(id);
    await page.waitForFunction(() => _cardScriptLibraryLive?.frame.contentWindow.kit);

    // A registered command runs from anywhere, under its aliases, and covers a built-in one while the card is here.
    assert.deepStrictEqual(await script(async ctx => {
      const run = ctx.executeSlashCommandsWithOptions, bad = await run('/nothing-here', {handleParserErrors: true});
      return [(await run('/wind by=师傅 3')).pipe, (await run('/wd 2 | /echo')).pipe, bad.isError, /nothing-here/.test(bad.errorMessage)];
    }), ['师傅上了3圈', '卡片的回声', true, true]);

    // What a line writes is saved when it answers; its options reach it, and a caller's own controller stops it.
    assert.deepStrictEqual(await script(async ctx => {
      const steps = [], stop = new AbortController();
      await ctx.executeSlashCommands('/setvar key=oil 12 | /wind 1', true, null, false, null, null, (done, total) => steps.push(done + '/' + total));
      setTimeout(() => stop.abort(), 40);
      const stopped = await ctx.executeSlashCommandsWithOptions('/delay 5000 | /wind 9', {abortController: stop});
      return [steps.length > 0, parent._stscriptVarDirty && parent._stscriptVarDirty.sessions, stopped.isAborted, await ctx.executeSlashCommandsWithOptions('')];
    }), [true, null, true, null]);
    // The controller is let go of afterwards, and stopping is told apart from failing.
    assert.deepStrictEqual(await script(async ctx => {
      const own = {signal: {aborted: false}, abort() { this.signal.aborted = true; }}, given = own.abort;
      await ctx.executeSlashCommandsWithOptions('/wind 1', {abortController: own});
      const kept = own.abort === given, stop = new AbortController();
      setTimeout(() => stop.abort(), 30);
      const stopped = await ctx.executeSlashCommandsWithOptions('/delay 4000', {abortController: stop, handleExecutionErrors: true});
      const failed = await ctx.executeSlashCommandsWithOptions('/run 没有这个', {handleExecutionErrors: true});
      return [kept, stopped.isAborted, stopped.isError, failed.isAborted, failed.isError];
    }), [true, true, false, false, true]);

    // A preview of the prompt changes nothing, whatever a listener does meanwhile.
    assert.deepStrictEqual(await page.evaluate(async () => {
      const live = _cardScriptLibraryLive, ctx = live.frame.contentWindow.kit;
      ctx.accountStorage.setItem('kept', 'yes');
      const done = await cardFrontendDryRun(live, [], async () => {
        const line = await ctx.executeSlashCommandsWithOptions('/setinput 预览');
        ctx.accountStorage.setItem('kept', 'no'); ctx.chatInput.send('预览');
        return [typeof line.pipe, await new ctx.Popup('预览', 1).show()];
      });
      return [done, $('send_textarea').value, ctx.accountStorage.getItem('kept'), document.querySelectorAll('dialog[open]').length];
    }), [['string', null], '', 'yes', 0]);

    // One list for both ways to open a popup, and nothing of the app's own on it.
    const generic = script(async ctx => { ctx.callGenericPopup('一起算', ctx.POPUP_TYPE.TEXT); return [ctx.Popup.util.isPopupOpen(), ctx.Popup.util.popups.length, 'owner' in ctx.Popup.util.popups[0]]; });
    assert.deepStrictEqual(await generic, [true, 1, false]);
    await page.locator('dialog[open] .btn.primary').click();
    await page.waitForFunction(() => !_cardHostPopups.size);

    // A popup made as an object: its dialog can be dressed before it is shown.
    const answer = script(async ctx => {
      const popup = new ctx.Popup('<b class="face">几点了</b>', ctx.POPUP_TYPE.INPUT, '十点', {onClosing: made => made === popup});
      popup.dlg.dataset.dressed = 'yes';
      const value = await popup.show();
      return [value, ctx.Popup.util.lastResult.value, ctx.Popup.util.isPopupOpen()];
    });
    const dialog = page.locator('dialog[data-dressed="yes"]');
    await dialog.locator('.face').waitFor();
    await dialog.locator('input').fill('十一点');
    await dialog.locator('.btn.primary').click();
    assert.deepStrictEqual(await answer, ['十一点', '十一点', false]);
    const confirm = script(ctx => ctx.Popup.show.confirm('关店', '要关吗？'));
    await page.locator('dialog h3', {hasText: '关店'}).waitFor();
    await page.locator('dialog .btn.text').click();
    assert.strictEqual(await confirm, 0);

    // Quiet and raw generation reach the model with what was asked and leave the conversation alone.
    const sent = [];
    await page.route('**/context-mock/**', route => {
      sent.push(route.request().postDataJSON());
      return route.fulfill({contentType: 'application/json', body: JSON.stringify({choices: [{message: {content: '滴答'}, finish_reason: 'stop'}]})});
    });
    await page.evaluate(() => {
      Object.assign(activeProviderForSettings(D.settings), {apiUrl: location.origin + '/context-mock/v1', apiKey: 'k', model: 'clock-model'});
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false});
    });
    assert.deepStrictEqual(await script(async ctx => [
      await ctx.generateQuietPrompt({quietPrompt: '说说这块表', responseLength: 77}),
      await ctx.generateRaw({prompt: '只说一个字', systemPrompt: '你是钟'}), ctx.isGenerating(), ctx.chat.length,
    ]), ['滴答', '滴答', false, 1]);
    assert.strictEqual(sent.length, 2);
    assert.ok(sent[0].max_tokens === 77 && sent[0].messages.some(row => row.role === 'system' && row.content.includes('说说这块表')), '静默提示词按系统消息送出');
    assert.deepStrictEqual(sent[1].messages.map(row => [row.role, row.content]), [['system', '你是钟'], ['user', '只说一个字']]);

    // Small helpers.
    const small = await script(async ctx => {
      ctx.addLocaleData(ctx.getCurrentLocale(), {'${0} clocks': '${0} 只钟'});
      ctx.addLocaleData(ctx.getCurrentLocale(), {'${0} clocks': '后来的不算'});
      const thought = ctx.parseReasoningFromString('[r]想[/r]说', {}, {prefix: '[r]', suffix: '[/r]'});
      if (thought.reasoning !== '想' || thought.content !== '说' || await ctx.getTokenCountAsync('', 10) !== 0) throw new Error('思考或计数不对');
      ctx.accountStorage.setItem('seen', 5);
      const heard = [], once = value => heard.push(value);
      ctx.eventSource.once('clock_ticks', once);
      await ctx.eventSource.emit('clock_ticks', 1);
      await ctx.eventSource.emit('clock_ticks', 2);
      let runs = 0;
      const worker = new ctx.ModuleWorkerWrapper(async () => { runs++; await new Promise(resolve => setTimeout(resolve, 20)); });
      await Promise.all([worker.update(), worker.update()]);
      return {t: ctx.t`${3} clocks`, plain: ctx.translate('none'), stored: ctx.accountStorage.getItem('seen'), heard, runs, tags: ctx.tags,
        mine: ctx.tagMap[ctx.characters[ctx.characterId].avatar], tokens: await ctx.getTokenCountAsync('十二点') > 0, groups: ctx.groups.length, group: ctx.groupId,
        time: /^\d{4}-\d\d-\d\d@\d\dh\d\dm\d\ds\d{3}ms$/.test(ctx.humanizedDateTime()), tools: ctx.isToolCallingSupported(), online: ctx.getContext().onlineStatus};
    });
    assert.deepStrictEqual(small, {t: '3 只钟', plain: 'none', stored: '5', heard: [1], runs: 1, tags: [{id: '工匠', name: '工匠'}], mine: ['工匠'],
      tokens: true, groups: 0, group: null, time: true, tools: false, online: 'clock-model'});

    // The card takes its commands along, out of a line under way too, and a popup it had made stays shut.
    await page.evaluate(() => {
      const ctx = _cardScriptLibraryLive.frame.contentWindow.kit, popup = new ctx.Popup('迟到', 1);
      window.__line = ctx.executeSlashCommandsWithOptions('/delay 200 | /wind 5').then(row => row.pipe, error => String(error.message || error));
      window.__reopen = () => { if (popup.open) popup.open(); return popup.show(); };
    });
    await page.waitForTimeout(60);
    assert.deepStrictEqual(await page.evaluate(() => {
      cardScriptLibraryDispose();
      return ['wind', 'wd'].map(name => name in STSCRIPT_COMMANDS).concat(STSCRIPT_COMMANDS.echo.source !== 'card');
    }), [false, false, true]);
    assert.match(await page.evaluate(() => window.__line), /已经退出|失效|停止/);
    assert.strictEqual(await page.evaluate(() => { try { window.__reopen(); return '开了'; } catch { return document.querySelectorAll('dialog[open]').length; } }), 0);
    assert.deepStrictEqual(app.pageErrors, []);
  } finally {
    await app.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
