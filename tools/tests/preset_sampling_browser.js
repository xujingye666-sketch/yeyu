'use strict';

const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');
const {waitForAppReady} = require('./helpers/app-ready');

async function upgrade(page, scenario) {
  // Seed the 1.2.7 settings and both copies of an untouched preset through the real repository.
  const original = await page.evaluate(async () => {
    const raw = {...presetRawDefault(), temperature: '0.80', top_p: 1, seed: 77, future: {keep: true}};
    Object.assign(D.settings.providers[0], {apiUrl: 'https://api.example.test/v1', apiKey: 'test', model: 'test-model'});
    Object.assign(D.settings, {
      temperature: 1.6, top_p: 0.81, frequency_penalty: 1.2, presence_penalty: 1.2,
      reasoningEffort: 'off', maxTokens: 4567, maxContextTokens: 64000, futureSetting: 'keep',
      chatCompletionPresets: [{name: '旧预设', preset: raw}], activeChatCompletionPresetName: '旧预设',
      chatCompletionPresetInUse: structuredClone(raw),
    });
    await saveData('meta', {urgent: true});
    return raw;
  });
  await page.reload();
  await waitForAppReady(page);
  const settings = await page.evaluate(async () => {
    await flushPendingSave();
    return (await YeyuRepository.readAll()).data.settings;
  });
  for (const key of ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty']) assert.ok(!(key in settings), key);
  assert.deepStrictEqual(settings.chatCompletionPresets[0].preset, original);
  assert.deepStrictEqual(settings.chatCompletionPresetInUse, original);
  assert.deepStrictEqual([settings.maxTokens, settings.maxContextTokens, settings.futureSetting], [4567, 64000, 'keep']);
  await scenario('升级后的整理、修复、汉化、翻译和聊天', `
    const real = window.fetch, sent = [];
    const replies = ['bad', '{"summary":"摘要"}', '{"labels":[]}', '{"labels":[{"id":"n","zh":"汉化名称"}]}', '译文', '回答'];
    window.fetch = async (_url, options) => {
      sent.push(JSON.parse(options.body));
      return Response.json({choices: [{message: {content: replies.shift()}, finish_reason: 'stop'}]});
    };
    try {
      const summary = await requestStructuredJson('任务', '消息', {schema: memoryV5SummaryPayloadValid});
      assert.strictEqual(summary.summary, '摘要');
      const result = await requestImportLocalization({kind: 'names', labels: [{id: 'n', text: 'Example'}]}, new AbortController(), 'card');
      assert.strictEqual(result.labels[0].zh, '汉化名称');
      await translateCreatorNoteChunks(resolveApiRoute('translation'), ['note'], new AbortController().signal);
      await callDeepSeek([{role: 'user', content: '你好'}], null, {transient: true, nonStream: true});
    } finally { window.fetch = real; }
    assert.strictEqual(sent.length, 6);
    for (const request of sent.slice(0, -1))
      assert.ok(!['temperature', 'top_p', 'frequency_penalty', 'presence_penalty'].some(key => key in request));
    const chat = sent.at(-1);
    assert.strictEqual(chat.temperature, 0.8);
    assert.ok(!['top_p', 'frequency_penalty', 'presence_penalty', 'seed'].some(key => key in chat));
  `);
}

async function manager(page, scenario) {
  const modal = page.locator('#prompt-manager-modal');
  const save = async () => {
    await modal.locator('.save-bar.is-open .primary').click();
    await modal.locator('.save-bar.is-open').waitFor({state: 'hidden'});
  };
  const pick = async name => {
    await modal.locator('#pm-preset-name').click();
    await page.locator('#preset-picker-list').getByRole('radio', {name, exact: true}).click();
  };
  await page.evaluate(() => switchAppPage('presets'));
  await pick('夜欲默认');
  await modal.getByRole('slider', {name: '随机程度'}).fill('1.2');
  assert.strictEqual(await modal.locator('#pm-temperature').inputValue(), '1.2');
  await save();
  await scenario('默认只调参数，脚本写入和模拟版本更新都不冻结编排', `
    const original = presetRawDefault;
    assert.strictEqual(D.settings.chatCompletionPresetInUse, null);
    assert.strictEqual(getPreset('in_use').settings.temperature, 1.2);
    $('pm-presence-penalty').value = '0.7';
    await setPreset('in_use', {settings: {top_p: 0.6}});
    assert.strictEqual($('pm-top-p').value, '0.6');
    assert.strictEqual($('pm-presence-penalty').value, '0.7');
    assert.strictEqual(D.settings.chatCompletionPresetInUse, null);
    const save = saveData;
    saveData = async () => { throw new Error('disk full'); };
    try {
      await assert.rejects(() => setPreset('in_use', {settings: {top_p: 0.45}}), /disk full/);
    } finally { saveData = save; }
    assert.strictEqual(getPreset('in_use').settings.top_p, 0.6);
    assert.strictEqual($('pm-top-p').value, '0.6');
    assert.strictEqual($('pm-presence-penalty').value, '0.7');
    try {
      presetRawDefault = () => ({...original(), new_chat_prompt: 'future'});
      const current = activeCompletionPresetRaw();
      assert.strictEqual(current.new_chat_prompt, 'future');
      assert.strictEqual(current.temperature, 1.2);
      assert.strictEqual(current.top_p, 0.6);
    } finally { presetRawDefault = original; }
  `);
  await pick('旧预设');
  await save();
  await page.reload();
  await waitForAppReady(page);
  await page.evaluate(() => switchAppPage('presets'));
  await pick('夜欲默认');
  assert.strictEqual(await modal.locator('#pm-presence-penalty').inputValue(), '0.7');
  await modal.locator('#pm-reset-preset').click();
  await page.locator('#app-prompt-ok').click();
  await save();
  assert.deepStrictEqual(await page.evaluate(() => [D.settings.chatCompletionPresetInUse, activeCompletionPresetRaw().temperature,
    activeCompletionPresetRaw().top_p, activeCompletionPresetRaw().presence_penalty]), [null, undefined, undefined, undefined]);

  for (const [name, values] of [['甲', {temperature: 0, top_p: 0.65, frequency_penalty: -0.3, presence_penalty: 0.4}],
    ['乙', {temperature: '1.00', top_p: 1, frequency_penalty: 0, presence_penalty: 0}]]) {
    const raw = {prompts: [], prompt_order: [{character_id: 100001, order: []}], ...values,
      stream_openai: true, openai_max_context: 88, openai_max_tokens: 99, reasoning_effort: 'low',
      seed: 12, top_k: 9, min_p: 0.3, top_a: 0.1, repetition_penalty: 1.3,
      future: {keep: true}, proxy_password: 'not-exported'};
    await page.locator('#prompt-preset-file').setInputFiles({name: name + '.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(raw))});
    await page.waitForFunction(want => $('pm-preset-name').textContent === want, name);
  }
  await save();
  for (const effort of ['auto', 'high', 'off']) {
    for (const name of ['甲', '乙']) {
      await pick(name);
      assert.strictEqual(await modal.locator('#pm-temperature').inputValue(), name === '甲' ? '0' : '1');
      await save();
      await checkChat(page, name, effort);
    }
  }
  await pick('甲');
  await modal.locator('#pm-frequency-penalty').fill('');
  await modal.getByRole('button', {name: '复制', exact: true}).click();
  await page.locator('#app-prompt-input').fill('副本');
  await page.locator('#app-prompt-ok').click();
  await modal.locator('#pm-temperature').fill('0.9');
  await page.evaluate(() => { window.AndroidBridge = {saveFile(text) { window.__exported = JSON.parse(text); return 'OK'; }}; });
  await modal.locator('#pm-export-preset').click();
  const exported = await page.evaluate(() => { delete window.AndroidBridge; return window.__exported; });
  assert.strictEqual(exported.temperature, 0.9);
  assert.strictEqual(exported.top_p, 0.65);
  assert.ok(!('frequency_penalty' in exported) && !('proxy_password' in exported));
  assert.deepStrictEqual([exported.future.keep, exported.top_k, exported.seed], [true, 9, 12]);
  await save();
  await page.reload();
  await waitForAppReady(page);
  assert.deepStrictEqual(await page.evaluate(() => [getLoadedPresetName(), getPreset('in_use').settings.temperature,
    getPreset('甲').settings.temperature, getPreset('乙').settings.top_p, activeCompletionPresetRaw().frequency_penalty]),
    ['副本', 0.9, 0, 1, undefined]);
}

async function checkChat(page, name, effort) {
  const sent = await page.evaluate(async level => {
    const real = window.fetch;
    let sent;
    D.settings.reasoningEffort = level;
    window.fetch = async (_url, options) => {
      sent = JSON.parse(options.body);
      return Response.json({choices: [{message: {content: '回答'}, finish_reason: 'stop'}]});
    };
    try {
      await callDeepSeek([{role: 'user', content: '继续'}], null, {transient: true, nonStream: true});
      return sent;
    } finally { window.fetch = real; }
  }, effort);
  const sample = ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'top_k', 'top_a', 'min_p', 'seed', 'repetition_penalty'];
  assert.deepStrictEqual(Object.fromEntries(Object.entries(sent).filter(([key]) => sample.includes(key))),
    name === '甲' ? {temperature: 0, top_p: 0.65, frequency_penalty: -0.3, presence_penalty: 0.4} : {});
  assert.strictEqual(sent.max_tokens, 4567);
  assert.strictEqual(sent.stream, false);
  assert.strictEqual(sent.thinking?.type, {high: 'enabled', off: 'disabled'}[effort]);
  assert.strictEqual(sent.reasoning_effort, effort === 'high' ? 'high' : undefined);
}

(async () => {
  const {page, scenario, close} = await openStreamPage({reducedMotion: 'reduce'});
  try {
    page.setDefaultTimeout(6000);
    await upgrade(page, scenario);
    await manager(page, scenario);
    await scenario('预设切换时的脚本采样写入不被管理器的旧快照覆盖', `
      const emit = cardScriptLibrarySillyTavernEmitAsync;
      try {
        for (const outgoingName of ['', '旧', '改名']) {
          const from = outgoingName ? '旧' : '';
          const old = {...presetRawDefault(), temperature: 0.2};
          const next = {...presetRawDefault(), temperature: 0.35};
          Object.assign(D.settings, {activeChatCompletionPresetName: from,
            chatCompletionPresetInUse: from ? structuredClone(old) : null,
            chatCompletionPresetDefaultSampling: {temperature: 0.2},
            chatCompletionPresets: [{name: '旧', preset: old}, {name: '新', preset: next}]});
          loadPromptManager();
          if (outgoingName !== from) {
            completionPresetDraftRow().name = outgoingName;
            _completionPresetDraftActive = outgoingName;
          }
          $('pm-frequency-penalty').value = '-0.45';
          switchPromptPreset('新');
          cardScriptLibrarySillyTavernEmitAsync = async (name, [payload]) => {
            if (name !== 'oai_preset_changed_before') return;
            await setPreset('in_use', {settings: {temperature: 0.82}});
            await setPreset('新', {settings: {top_p: 0.65, temperature: 0.55}});
            payload.preset.temperature = 0.7;
          };
          await savePromptManager();
          const disk = (await YeyuRepository.readAll()).data.settings;
          if (from) assert.strictEqual(disk.chatCompletionPresets[0].name, outgoingName);
          const outgoing = from ? disk.chatCompletionPresets[0].preset : disk.chatCompletionPresetDefaultSampling;
          assert.deepStrictEqual([outgoing.temperature, outgoing.frequency_penalty], [0.82, -0.45]);
          assert.deepStrictEqual(disk.chatCompletionPresets[1].preset, {...next, temperature: 0.7, top_p: 0.65});
          assert.deepStrictEqual(disk.chatCompletionPresetInUse, disk.chatCompletionPresets[1].preset);
          assert.strictEqual($('pm-temperature').value, '0.7');
          assert.strictEqual(completionPresetDraftChanged(), false);
        }
        _completionPresetDraftActive = '';
        completionPresetRenderFields();
        $('pm-temperature').value = '0.5';
        cardScriptLibrarySillyTavernEmitAsync = async (name, [payload]) => {
          if (name !== 'oai_preset_changed_before') return;
          payload.preset.temperature = 0.72;
        };
        await savePromptManager();
        assert.strictEqual(D.settings.chatCompletionPresetInUse, null);
        assert.strictEqual(D.settings.chatCompletionPresetDefaultSampling.temperature, 0.72);
        assert.strictEqual($('pm-temperature').value, '0.72');
        assert.strictEqual(completionPresetDraftChanged(), false);
        cardScriptLibrarySillyTavernEmitAsync = async (name, [payload]) => {
          if (name !== 'oai_preset_changed_before') return;
          payload.preset.temperature = 0.8;
          $('pm-temperature').value = '0.9';
          await setPreset('in_use', {settings: {temperature: 0.82}});
        };
        await savePromptManager();
        assert.strictEqual(D.settings.chatCompletionPresetDefaultSampling.temperature, 0.8);
        assert.strictEqual($('pm-temperature').value, '0.9');
        assert.strictEqual(completionPresetDraftChanged(), true);
        cardScriptLibrarySillyTavernEmitAsync = async (name, [payload]) => {
          if (name === 'oai_preset_changed_before') payload.preset.temperature = 0.73;
        };
        assert.strictEqual(await loadPreset('改名'), true);
        loadPromptManager();
        assert.strictEqual(getPreset('in_use').settings.temperature, 0.73);
        assert.strictEqual(getPreset('改名').settings.temperature, 0.73);
        assert.strictEqual($('pm-temperature').value, '0.73');
        assert.strictEqual(completionPresetDraftChanged(), false);
      } finally { cardScriptLibrarySillyTavernEmitAsync = emit; }
    `);
    await scenario('助手只改采样不重写稀疏编排，兼容只有在线别名的旧预设', `
      const raw = {temp_openai: 0.33, prompts: [{identifier: 'test', content: 'test', extra: 8}],
        prompt_order: [{character_id: 100001, order: [{identifier: 'test', extra: 'keep'}]}]};
      D.settings.chatCompletionPresets.push({name: '在线', preset: structuredClone(raw)});
      assert.strictEqual(completionPresetEventRuntimeSettings(raw).temp_openai, 0.33);
      assert.strictEqual(getPreset('在线').settings.temperature, 0.33);
      await setPreset('在线', {settings: {top_p: 0.7}});
      assert.deepStrictEqual(presetNamedRow('在线').preset, {...raw, top_p: 0.7});
      const sparse = {...raw, top_k: 64, top_k_openai: 3, min_p: '0.5', min_p_openai: 0.1,
        prompts: [...raw.prompts, {content: '无标识', extra: 42, unknown: '不要改'}]};
      D.settings.activeChatCompletionPresetName = '在线';
      D.settings.chatCompletionPresetInUse = structuredClone(sparse);
      presetNamedRow('在线').preset = structuredClone(sparse);
      await updatePresetWith('in_use', view => { view.settings.temperature = 0.25; return view; });
      const expected = {...sparse, temp_openai: 0.25, temperature: 0.25};
      assert.deepStrictEqual(activeCompletionPresetRaw(), expected);
      assert.deepStrictEqual(presetNamedRow('在线').preset, expected);
      for (const name of ['in_use', '在线']) {
        const view = getPreset(name);
        view.settings.temperature += 0.1;
        await replacePreset(name, view);
        const temperature = view.settings.temperature;
        assert.deepStrictEqual(activeCompletionPresetRaw(), {...sparse, temp_openai: temperature, temperature});
        assert.deepStrictEqual(presetNamedRow('在线').preset, activeCompletionPresetRaw());
      }
    `);
    await scenario('卡片实际读写预设、局部覆盖和普通发送', `
      const {char, session} = await reset({visible: true});
      setGenerationState('idle');
      D.settings.streamOutput = false;
      D.settings.reasoningEffort = 'high';
      const preset = {...presetRawDefault(), temperature: 0.45, temp_openai: 1, frequency_penalty: 0.4, top_p: 0.75};
      Object.assign(D.settings, {
        activeChatCompletionPresetName: '当前',
        chatCompletionPresetInUse: structuredClone(preset),
        chatCompletionPresets: [{name: '当前', preset}, {name: '临时', preset: {...preset, temperature: 0.25}}],
      });
      char.scriptsEnabled = true;
      char.extensions.tavern_helper = {scripts: [{type: 'script', enabled: true, id: 'sample-test', name: 'test',
        content: 'window.setSampling = () => TavernHelper.setPreset("in_use", {settings:{temperature:0.85, presence_penalty:-0.6}});'}]};
      await saveData(['meta', 'characters', 'sessions'], {urgent: true});
      updateChatUI();
      const live = await cardScriptLibraryAwaitReady(syncCardScriptLibrary(char));
      const frame = live.frame.contentWindow, helper = frame.TavernHelper;
      assert.strictEqual(helper.getPreset('in_use').settings.temperature, 0.45);
      await frame.setSampling();
      assert.strictEqual(helper.getPreset('in_use').settings.temperature, 0.85);
      assert.strictEqual(helper.getPreset('当前').settings.temperature, 0.85);
      assert.strictEqual(activeCompletionPresetRaw().temp_openai, 0.85);
      const real = window.fetch, sent = [];
      window.fetch = async (url, options) => {
        if (!String(url).endsWith('/chat/completions')) return real(url, options);
        sent.push(JSON.parse(options.body));
        return Response.json({choices: [{message: {content: '收到'}, finish_reason: 'stop'}]});
      };
      try {
        await helper.generateRaw({ordered_prompts: ['user_input'], user_input: '脚本', should_silence: true,
          custom_api: {temperature: 'same_as_preset', top_p: 'unset', frequency_penalty: 0, presence_penalty: -0.7}});
        await helper.generateRaw({ordered_prompts: ['user_input'], user_input: '字符串', should_silence: true,
          custom_api: {temperature: '1.0', top_p: '1', frequency_penalty: '0', presence_penalty: '0.0'}});
        await helper.generateRaw({ordered_prompts: ['user_input'], user_input: '显式覆盖', should_silence: true,
          custom_api: {temperature: 1, top_p: '  ', frequency_penalty: null, presence_penalty: 'unset',
            custom_include_body: {temperature: 0.95, presence_penalty: 0.3}}});
        await helper.generate({preset_name: '临时', user_input: '临时', should_silence: true});
        await doSendMessage('接着聊');
        await _generationPostCommitTasks.get(session);
      } finally { window.fetch = real; }
      assert.deepStrictEqual(sent.map(row => [row.temperature, row.top_p, row.frequency_penalty, row.presence_penalty]),
        [[0.85, undefined, undefined, -0.7], [undefined, undefined, undefined, undefined],
          [0.95, undefined, 0.4, undefined], [0.25, 0.75, 0.4, undefined], [0.85, 0.75, 0.4, -0.6]]);
      assert.strictEqual(session.msgs.at(-1).content, '收到');
    `);
    console.log('sampling: upgrade, repairs, dynamic default, two presets × three thinking modes, copy, export and reload passed');
  } finally { await close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
