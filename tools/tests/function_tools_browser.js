'use strict';

// Tools the model can call, end to end over the app's own send path with a scripted provider: the calls and their
// results in all four protocols, streamed and whole; several rounds and several calls at once; failing, stealth and
// slow tools; the round limit; stopping; what is kept with the reply and what later prompts say of it; and the
// anti-filter switches, the preset switch, STScript commands and TavernHelper's generate beside them.
const {openStreamPage} = require('./helpers/stream-page');

// A provider that answers with `replies`, one per request: {text, thinking, signature, calls: [{id, name, args}]},
// a function of the request body, or {status, error}. `sent` keeps every request body.
const provider = `
  const sent = [], replies = [];
  const wire = {
    openai: (reply, stream) => {
      const calls = (reply.calls || []).map((call, index) => ({index, id: call.id, type: 'function', function: {name: call.name, arguments: JSON.stringify(call.args)}}));
      const finish = calls.length ? 'tool_calls' : 'stop';
      if (!stream) return [{choices: [{index: 0, message: {role: 'assistant', content: reply.text || null, reasoning_content: reply.thinking, ...(calls.length ? {tool_calls: calls} : {})}, finish_reason: finish}]}];
      const frame = (delta, end) => ({choices: [{index: 0, delta, finish_reason: end || null}]});
      return [
        ...(reply.thinking ? [frame({reasoning_content: reply.thinking})] : []),
        ...(reply.text ? [frame({content: reply.text.slice(0, 2)}), frame({content: reply.text.slice(2)})] : []),
        ...calls.flatMap(call => [
          frame({tool_calls: [{...call, function: {name: call.function.name, arguments: ''}}]}),
          frame({tool_calls: [{index: call.index, function: {arguments: call.function.arguments.slice(0, 4)}}]}),
          frame({tool_calls: [{index: call.index, function: {arguments: call.function.arguments.slice(4)}}]}),
        ]),
        frame({}, finish), '[DONE]',
      ];
    },
    anthropic: (reply, stream) => {
      const blocks = [
        ...(reply.thinking ? [{type: 'thinking', thinking: reply.thinking, signature: reply.signature || 'sig'}] : []),
        ...(reply.text ? [{type: 'text', text: reply.text}] : []),
        ...(reply.calls || []).map(call => ({type: 'tool_use', id: call.id, name: call.name, input: call.args})),
      ];
      const stop = (reply.calls || []).length ? 'tool_use' : 'end_turn', usage = {input_tokens: 5, output_tokens: 5};
      if (!stream) return [{id: 'm', type: 'message', role: 'assistant', content: blocks, stop_reason: stop, usage}];
      return [
        {type: 'message_start', message: {id: 'm', usage}},
        ...blocks.flatMap((block, index) => {
          const start = {thinking: {type: 'thinking', thinking: ''}, text: {type: 'text', text: ''}, tool_use: {...block, input: {}}}[block.type];
          const json = JSON.stringify(block.input);
          const deltas = {
            thinking: [{type: 'thinking_delta', thinking: block.thinking}, {type: 'signature_delta', signature: block.signature}],
            text: [{type: 'text_delta', text: block.text}],
            tool_use: [{type: 'input_json_delta', partial_json: (json || '').slice(0, 5)}, {type: 'input_json_delta', partial_json: (json || '').slice(5)}],
          }[block.type];
          return [{type: 'content_block_start', index, content_block: start},
            ...deltas.map(delta => ({type: 'content_block_delta', index, delta})), {type: 'content_block_stop', index}];
        }),
        {type: 'message_delta', delta: {stop_reason: stop}, usage}, {type: 'message_stop'},
      ];
    },
    gemini: (reply, stream) => {
      const parts = [
        ...(reply.thinking ? [{text: reply.thinking, thought: true}] : []),
        ...(reply.text ? [{text: reply.text}] : []),
        ...(reply.calls || []).map(call => ({functionCall: {name: call.name, args: call.args}, thoughtSignature: 'signed-' + call.name})),
      ];
      const frame = (rows, finishReason) => ({candidates: [{content: {role: 'model', parts: rows}, ...(finishReason ? {finishReason} : {})}]});
      return stream ? parts.map(part => frame([part])).concat(frame([], 'STOP')) : [frame(parts, 'STOP')];
    },
  };
  wire['grok-subscription'] = wire.openai;
  window.fetch = async (url, init) => {
    const body = JSON.parse(init.body), protocol = activeProviderForSettings(D.settings).protocol;
    sent.push(body);
    let reply = replies.shift();
    if (typeof reply === 'function') reply = await reply(body, init.signal);
    if (!reply) throw new Error('没有准备第 ' + sent.length + ' 次请求的回答');
    if (reply.status) return new Response(JSON.stringify({error: {message: reply.error}}), {status: reply.status});
    const stream = body.stream === true || String(url).includes('streamGenerateContent');
    const frames = wire[protocol](reply, stream);
    return new Response(stream ? frames.map(row => 'data: ' + (typeof row === 'string' ? row : JSON.stringify(row)) + '\\n\\n').join('') : JSON.stringify(frames[0]),
      {headers: {'content-type': stream ? 'text/event-stream' : 'application/json'}});
  };
  const plain = value => JSON.parse(JSON.stringify(value));
  const preset = more => ({prompts: [{identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true}],
    prompt_order: [{character_id: 100001, order: [{identifier: 'chatHistory', enabled: true}]}], new_chat_prompt: '', ...more});
  const open = async (options = {}) => {
    const opened = await reset({visible: true});
    setGenerationState('idle');
    opened.session.greetingChosen = opened.session.creatorNotesSeen = true;
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false, streamOutput: options.stream !== false, reasoningEffort: options.effort || 'auto'});
    Object.assign(D.settings.providers[0], {protocol: options.protocol || 'openai', model: options.model || 'test-model'}, options.provider);
    if (D.settings.providers[0].protocol === 'grok-subscription')
      D.settings.grokSubscriptionAuth = {accessToken: 'token', refreshToken: 'refresh', expiresAt: Date.now() + 3600000};
    // Nothing but the conversation, so a request can be compared whole.
    D.settings.chatCompletionPresetInUse = preset(options.off ? {} : {function_calling: true});
    opened.session.msgs = [];
    sent.length = replies.length = 0;
    _functionTools.clear();
    renderChat();
    return opened;
  };
  const weather = (seen = []) => functionToolRegister({
    name: 'weather', displayName: '天气', description: '查天气',
    parameters: {$schema: 'http://json-schema.org/draft-07/schema#', type: 'object', properties: {city: {type: 'string'}, day: {type: ['string', 'null']}}, required: ['city']},
    action: async args => { seen.push(args); return {city: args.city, sky: '晴'}; },
    formatMessage: args => '正在查' + args.city + '的天气',
  });
  const call = (id, city) => ({id, name: 'weather', args: {city}});
  const records = message => (message.toolCalls || []).flatMap(row => row.tool_invocations.map(item => [item.name, item.parameters, item.result, item.error]));
  const sunny = city => JSON.stringify({city, sky: '晴'});
`;

(async () => {
  const {page, scenario, close} = await openStreamPage({viewport: {width: 412, height: 900}});
  if (process.env.DEBUG) page.on('console', message => console.log(message.text().slice(0, 400)));
  const run = (name, code) => scenario(name, provider + code);
  try {
    await run('开关关着', `
      const {session} = await open({off: true});
      weather();
      replies.push({text: '你好。'});
      assert.strictEqual(await doSendMessage('在吗'), true);
      const off = plain(sent[0]);
      _functionTools.clear();
      replies.push({text: '你好。'});
      session.msgs = [];
      await doSendMessage('在吗');
      assert.deepStrictEqual(off, plain(sent[1]), '开关关着时登记了工具也不改变请求');
      assert.strictEqual('tools' in off, false);
      assert.strictEqual(functionToolsSupported(), false);
    `);

    for (const protocol of ['openai', 'anthropic', 'gemini', 'grok-subscription'])
      for (const stream of [true, false])
        for (const effort of protocol === 'grok-subscription' ? ['auto'] : ['off', 'high'])
          await run([protocol, stream ? '流式' : '整段', effort].join(' '), `
            const thinks = ${effort !== 'off'}, protocol = ${JSON.stringify(protocol)};
            const {session} = await open({protocol, stream: ${stream}, effort: ${JSON.stringify(effort)}, model: {anthropic: 'claude-sonnet-4-5', gemini: 'gemini-3-pro', 'grok-subscription': 'grok-4.5'}[protocol]});
            const asked = [];
            weather(asked);
            replies.push(
              {text: '我看看。', thinking: thinks && '先查北京', signature: 's1', calls: [call('call_a', '北京'), call('call_b', '上海')]},
              {thinking: thinks && '再查广州', signature: 's2', calls: [call('call_c', '广州')]},
              {text: '三地都是晴天。', thinking: thinks && '可以答了'});
            assert.strictEqual(await doSendMessage('三地天气'), true);
            const reply = session.msgs[1];
            assert.deepStrictEqual(asked, [{city: '北京'}, {city: '上海'}, {city: '广州'}]);
            assert.strictEqual(reply.content, '我看看。\\n\\n三地都是晴天。');
            assert.deepStrictEqual(records(reply), ['北京', '上海', '广州'].map(city => ['weather', JSON.stringify({city}), sunny(city), false]));
            assert.strictEqual(messageIsIncomplete(reply), false);
            if (thinks) assert.strictEqual(reply.reasoning, '先查北京\\n\\n再查广州\\n\\n可以答了');
            assert.strictEqual(sent.length, 3);
            const last = sent[2];
            if (protocol === 'anthropic') {
              assert.deepStrictEqual(last.tools[0], {name: 'weather', input_schema: {type: 'object', properties: {city: {type: 'string'}, day: {type: ['string', 'null']}}, required: ['city']}, description: '查天气'});
              assert.deepStrictEqual(last.tool_choice, {type: 'auto'});
              const turns = last.messages.slice(-4).map(row => [row.role, row.content.map(({cache_control, ...part}) => part)]);
              assert.deepStrictEqual(turns.map(row => row[0]), ['assistant', 'user', 'assistant', 'user']);
              assert.deepStrictEqual(turns[0][1], [
                ...(thinks ? [{type: 'thinking', thinking: '先查北京', signature: 's1'}] : []), {type: 'text', text: '我看看。'},
                {type: 'tool_use', id: 'call_a', name: 'weather', input: {city: '北京'}}, {type: 'tool_use', id: 'call_b', name: 'weather', input: {city: '上海'}}]);
              assert.deepStrictEqual(turns[1][1], [{type: 'tool_result', tool_use_id: 'call_a', content: sunny('北京')}, {type: 'tool_result', tool_use_id: 'call_b', content: sunny('上海')}]);
              assert.deepStrictEqual(turns[2][1], [...(thinks ? [{type: 'thinking', thinking: '再查广州', signature: 's2'}] : []), {type: 'tool_use', id: 'call_c', name: 'weather', input: {city: '广州'}}]);
              assert.strictEqual(turns[3][1][0].type, 'tool_result');
            } else if (protocol === 'gemini') {
              assert.deepStrictEqual(last.tools, [{functionDeclarations: [{name: 'weather', description: '查天气', parameters: {type: 'OBJECT', required: ['city'], properties: {city: {type: 'STRING'}, day: {type: 'STRING', nullable: true}}}}]}]);
              const turns = last.contents.slice(-4);
              assert.deepStrictEqual(turns.map(row => row.role), ['model', 'user', 'model', 'user']);
              assert.deepStrictEqual(turns[0].parts, [{text: '我看看。'},
                {functionCall: {name: 'weather', args: {city: '北京'}}, thoughtSignature: 'signed-weather'}, {functionCall: {name: 'weather', args: {city: '上海'}}, thoughtSignature: 'signed-weather'}]);
              assert.deepStrictEqual(turns[1].parts[1], {functionResponse: {name: 'weather', response: {name: 'weather', content: sunny('上海')}}});
            } else {
              assert.deepStrictEqual([last.tools[0].function.name, last.tool_choice], ['weather', 'auto']);
              const at = last.messages.findIndex(row => row.tool_calls);
              assert.deepStrictEqual(last.messages.slice(at - 1).map(row => [row.role, row.content, (row.tool_calls || []).map(item => item.id), row.tool_call_id]), [
                ['user', '三地天气', [], undefined],
                ['assistant', '我看看。', ['call_a', 'call_b'], undefined], ['tool', sunny('北京'), [], 'call_a'], ['tool', sunny('上海'), [], 'call_b'],
                ['assistant', undefined, ['call_c'], undefined], ['tool', sunny('广州'), [], 'call_c']]);
              assert.strictEqual(last.messages.some(row => 'reasoning' in row || 'thinking_blocks' in row), false);
            }
            // The next turn tells the model of the calls where they were made, without the thinking behind them.
            replies.push({text: '不客气。'});
            await doSendMessage('谢谢');
            const text = JSON.stringify(sent[3].messages || sent[3].contents);
            assert.ok(text.indexOf('我看看。') < text.indexOf('北京') && text.indexOf('广州') < text.indexOf('三地都是晴天。') && text.indexOf('三地都是晴天。') < text.indexOf('谢谢'));
            assert.strictEqual(text.includes('先查北京'), false);
          `);

    await run('记录在页面上', `
      const {char, session} = await open();
      const events = [], broadcast = cardFrontendAwaitBroadcastEvent;
      window.cardFrontendAwaitBroadcastEvent = async (name, args, options) => {
        if (/^tool_calls/.test(name)) events.push([name, args[0].map(item => item.name), document.querySelectorAll('#chat .tool-call').length]);
        return broadcast(name, args, options);
      };
      weather();
      let release;
      replies.push({text: '我看看。', calls: [call('call_a', '北京')]}, () => new Promise(resolve => { release = () => resolve({text: '晴天。'}); }));
      const sending = doSendMessage('天气');
      while (!release) await wait(10);
      await wait(50);
      const row = document.querySelector('#stream-msg');
      assert.strictEqual(row.querySelector('.mes_text').textContent.trim(), '我看看。', '等后续回复时已有的话还在');
      const record = row.querySelector('.tool-call');
      assert.strictEqual(record.open, false);
      assert.ok(record.textContent.includes('用了工具：天气') && record.textContent.includes('北京') && record.textContent.includes('晴'));
      record.open = true;
      release();
      await sending;
      assert.deepStrictEqual(events, [['tool_calls_performed', ['weather'], 0], ['tool_calls_rendered', ['weather'], 1]]);
      const saved = document.querySelector('#chat .mes[mesid="1"] .tool-call');
      assert.strictEqual(saved.open, true, '读者展开的记录不会自己收起');
      renderChat();
      assert.strictEqual(document.querySelectorAll('#chat .tool-call').length, 1);
      const shown = cardFrontendSillyTavernMessage(char, session.msgs[1], false).extra.swipe_tool_calls;
      assert.deepStrictEqual([shown.length, shown[0].tool_invocations[0].name], [1, 'weather']);
      window.cardFrontendAwaitBroadcastEvent = broadcast;
      // Another candidate has calls of its own; regenerating asks without those of the reply it replaces.
      replies.push({calls: [call('call_b', '上海')]}, {text: '上海晴。'});
      assert.strictEqual(await generateMessageSwipe(1), true);
      assert.strictEqual(JSON.stringify(sent[2]).includes('北京'), false);
      assert.deepStrictEqual(records(session.msgs[1]).map(item => item[1]), ['{"city":"上海"}']);
      const back = async () => {
        while (session.msgs[1].swipeId > 0) if (!await switchMessageSwipe(1, -1)) await wait(20);
      };
      await back();
      assert.deepStrictEqual(records(session.msgs[1]).map(item => item[1]), ['{"city":"北京"}']);
      replies.push({text: '不用查。'});
      assert.strictEqual(await regenerateLast(), true);
      assert.deepStrictEqual([records(session.msgs[1]), session.msgs[1].content], [[], '不用查。']);
      // Continuing offers no tools, but still says what was called before; so does a branch.
      await back();
      replies.push({text: '风也不大。'});
      assert.strictEqual(await continueGeneration(), true);
      const goesOn = sent[sent.length - 1];
      assert.ok(!goesOn.tools && goesOn.messages.some(item => item.role === 'tool'));
      assert.strictEqual(records(session.msgs[1]).length, 1);
      // Text the reader rewrote follows the calls whole.
      session.msgs[1].content = session.msgs[1].swipes[session.msgs[1].swipeId] = '改过的话。';
      replies.push({text: '好。'});
      await doSendMessage('再说');
      const rows = sent[sent.length - 1].messages, tool = rows.findIndex(item => item.role === 'tool');
      assert.deepStrictEqual([rows[tool - 1].content, rows[tool + 1].content], [undefined, '改过的话。']);
    `);

    await run('出错、隐藏与上限', `
      const {session} = await open();
      functionToolRegister({name: 'broken', description: '坏的', parameters: {}, action: () => { throw new Error('接口没有响应'); }});
      const hidden = [];
      functionToolRegister({name: 'secret', description: '不留记录', parameters: {}, stealth: true, action: args => { hidden.push(args); return '好'; }});
      replies.push({calls: [{id: 'a', name: 'broken', args: {}}, {id: 'b', name: 'nobody', args: {}}]}, {text: '查不到。'});
      await doSendMessage('试试');
      assert.deepStrictEqual(records(session.msgs[1]), [
        ['broken', '{}', 'Error: 接口没有响应', true], ['nobody', '{}', 'Error: 没有登记名为「nobody」的工具', true]]);
      assert.deepStrictEqual(sent[1].messages.filter(row => row.role === 'tool').map(row => row.content), ['Error: 接口没有响应', 'Error: 没有登记名为「nobody」的工具']);
      assert.strictEqual(session.msgs[1].content, '查不到。');
      // A stealth tool ends the reply: what was said stays, and saying nothing leaves no reply.
      replies.push({text: '记下了。', calls: [{id: 'c', name: 'secret', args: {n: 1}}]});
      await doSendMessage('记住');
      assert.deepStrictEqual([hidden, session.msgs[3].content, records(session.msgs[3]), sent.length], [[{n: 1}], '记下了。', [], 3]);
      replies.push({calls: [{id: 'd', name: 'secret', args: {n: 2}}]});
      assert.strictEqual(await doSendMessage('再记'), true);
      assert.deepStrictEqual([hidden.length, session.msgs.length, _generationState], [2, 5, 'idle']);
      // At the limit what the model calls is no longer run, as in SillyTavern.
      session.msgs = [];
      sent.length = 0;
      const asked = [];
      weather(asked);
      D.settings.chatCompletionPresetInUse = preset({function_calling: true, tool_call_recurse_limit: 2});
      for (const id of ['1', '2', '3']) replies.push({calls: [call(id, '第' + id + '次')]});
      await doSendMessage('一直查');
      assert.deepStrictEqual([asked.length, sent.map(body => body.tool_choice)], [2, ['auto', 'auto', 'auto']]);
      assert.strictEqual(records(session.msgs[1]).length, 2);
    `);

    await run('停止与失败', `
      const {session} = await open();
      let started = 0;
      functionToolRegister({name: 'slow', displayName: '慢工具', description: '慢', parameters: {}, action: () => { started++; return new Promise(() => {}); }});
      weather();
      const stopped = async () => {
        const from = performance.now();
        stopGeneration();
        await sending;
        assert.ok(performance.now() - from < 1000 && _generationState === 'idle');
        assert.strictEqual(document.querySelectorAll('#stream-msg, #stream-pending-indicator, .stream-waiting, .stream-cursor').length, 0);
      };
      replies.push({calls: [call('a', '北京'), {id: 'b', name: 'slow', args: {}}, call('c', '上海')]});
      let sending = doSendMessage('一起查');
      while (!started) await wait(10);
      assert.ok($('generation-status-text').textContent.includes('慢工具') && $('typing').classList.contains('show'), '状态条说明在用哪个工具');
      await stopped();
      assert.deepStrictEqual(records(session.msgs[1]).map(row => [row[0], row[3]]), [['weather', false], ['slow', true], ['weather', true]]);
      assert.strictEqual(messageIsIncomplete(session.msgs[1]), true);
      assert.strictEqual(sent.length, 1);
      assert.strictEqual(document.querySelectorAll('#chat .mes[mesid="1"] .tool-call').length, 3);
      // Going on from there, the model reads what it already has.
      replies.push({text: '北京是晴天。'});
      assert.strictEqual(await continueGeneration(), true);
      assert.strictEqual(sent[1].messages.filter(row => row.role === 'tool').length, 3);
      assert.strictEqual(sent[1].messages.some(row => row.role === 'assistant' && !row.tool_calls && !row.content), false);
      assert.deepStrictEqual([session.msgs[1].content, records(session.msgs[1]).length], ['北京是晴天。', 3]);
      // Stopped while the answer to a finished tool is on its way.
      replies.push({text: '我看看。', calls: [call('d', '广州')]}, (body, signal) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('停', 'AbortError')))));
      sending = doSendMessage('广州呢');
      while (sent.length < 4) await wait(10);
      await wait(30);
      await stopped();
      assert.deepStrictEqual([session.msgs[3].content, records(session.msgs[3]).length, messageIsIncomplete(session.msgs[3])], ['我看看。', 1, true]);
      // The provider refuses the request that brings the result: the call is kept with an unfinished reply.
      replies.push({calls: [call('e', '深圳')]}, {status: 400, error: '不接受工具结果'});
      await doSendMessage('深圳呢');
      assert.deepStrictEqual([records(session.msgs[5]).length, messageIsIncomplete(session.msgs[5]), session.msgs[5].content], [1, true, '']);
      // A script that goes takes its tools along, also one that is running.
      const live = {};
      started = 0;
      functionToolRegister({name: 'slow', description: '慢', parameters: {}, action: () => { started++; return new Promise(() => {}); }}, live);
      replies.push({calls: [{id: 'f', name: 'slow', args: {}}]}, {text: '算了。'});
      sending = doSendMessage('再试');
      while (!started) await wait(10);
      functionToolsDropFor(live);
      await sending;
      assert.ok(records(session.msgs[7])[0][2].includes('脚本已经退出') && !_functionTools.has('slow') && _functionTools.has('weather'));
      // Unregistered while it ran, a tool still ends with its script.
      started = 0;
      functionToolRegister({name: 'slow', description: '慢', parameters: {}, action: () => { started++; return new Promise(() => {}); }}, live);
      replies.push({calls: [{id: 'g', name: 'slow', args: {}}]}, {text: '算了。'});
      sending = doSendMessage('再来');
      while (!started) await wait(10);
      functionToolUnregister('slow');
      functionToolsDropFor(live);
      await sending;
      assert.ok(records(session.msgs[9])[0][2].includes('脚本已经退出'));
    `);

    await run('停止时脚本还没回答', `
      const {session} = await open();
      const never = () => new Promise(() => {});
      let asked = 0, ran = 0;
      // Whether it wants to be offered, and what it says while it runs, are the script's to answer: neither holds up a stop.
      functionToolRegister({name: 'undecided', description: '', parameters: {}, action: () => ran++, shouldRegister: () => { asked++; return never(); }});
      let sending = doSendMessage('一');
      while (!asked) await wait(10);
      stopGeneration();
      await sending;
      assert.deepStrictEqual([_generationState, sent.length], ['idle', 0]);
      _functionTools.clear();
      asked = 0;
      functionToolRegister({name: 'wordy', description: '', parameters: {}, action: () => ran++, formatMessage: () => { asked++; return never(); }});
      replies.push({calls: [{id: 'a', name: 'wordy', args: {}}]});
      sending = doSendMessage('二');
      while (!asked) await wait(10);
      stopGeneration();
      await sending;
      await wait(50);
      assert.deepStrictEqual([_generationState, ran], ['idle', 0], '停止后不再启动工具');
      assert.ok(records(session.msgs[session.msgs.length - 1])[0][2].includes('没有执行'));
      // A /tools-register tool stops where it is, so that nothing after its wait takes effect.
      _functionTools.clear();
      session.msgs = [];
      await executeStscript('/setvar key=mark 前 || /tools-register name=Later description=等 parameters={"type":"object","properties":{}} {: /delay 400 | /setvar key=mark 后 :}');
      replies.push({calls: [{id: 'b', name: 'Later', args: {}}]});
      sending = doSendMessage('三');
      while (!$('generation-status-text').textContent.includes('Later')) await wait(10);
      await wait(60);
      stopGeneration();
      await sending;
      await wait(600);
      assert.strictEqual((await executeStscript('/getvar mark')).pipe, '前');
      // So do its other two, and no further tool is asked once the reply is stopped.
      for (const part of ['shouldRegister', 'formatMessage']) {
        _functionTools.clear();
        session.msgs = [];
        await executeStscript('/setvar key=mark 前 || /tools-register name=Later description=等 parameters={"type":"object","properties":{}} ' +
          part + '={: /delay 400 | /setvar key=mark 后 | /return true :} {: /setvar key=mark 后 :}');
        functionToolRegister({name: 'next', description: '', parameters: {}, action: () => ran++, shouldRegister: () => { asked = -1; return true; }});
        asked = 0;
        replies.length = 0;
        replies.push({calls: [{id: 'e', name: 'Later', args: {}}]});
        sending = doSendMessage('等');
        await wait(150);
        stopGeneration();
        await sending;
        await wait(600);
        assert.deepStrictEqual([(await executeStscript('/getvar mark')).pipe, asked], ['前', part === 'shouldRegister' ? 0 : -1], part);
      }
      // A tool registered anew while the reader is told of the call runs, and ends, as the new one.
      _functionTools.clear();
      session.msgs = [];
      replies.length = 0;
      const owners = [{}, {}];
      let told;
      functionToolRegister({name: 'swap', description: '', parameters: {}, action: () => ran++, formatMessage: () => new Promise(resolve => { told = resolve; })}, owners[0]);
      replies.push({calls: [{id: 'f', name: 'swap', args: {}}]}, {text: '好。'});
      sending = doSendMessage('换');
      while (!told) await wait(10);
      asked = 0;
      functionToolRegister({name: 'swap', description: '', parameters: {}, action: () => { asked++; return never(); }}, owners[1]);
      told('');
      while (!asked) await wait(10);
      functionToolsDropFor(owners[1]);
      await sending;
      assert.ok(records(session.msgs[1])[0][2].includes('脚本已经退出'));
    `);

    await run('同样的回答、没有正文的回答', `
      const {session} = await open();
      weather();
      functionToolRegister({name: 'secret', description: '', parameters: {}, stealth: true, action: () => '好'});
      replies.push({calls: [call('a', '北京')]}, {text: '好了。'});
      await doSendMessage('查');
      await awaitGenerationPostCommit(session);
      replies.push({calls: [call('b', '上海')]}, {text: '好了。'});
      assert.strictEqual(await regenerateLast(), true);
      const reply = session.msgs[1];
      assert.deepStrictEqual([reply.swipes.length, records(reply)[0][1], reply.swipeToolCalls[0][0].tool_invocations[0].parameters], [2, '{"city":"上海"}', '{"city":"北京"}']);
      await awaitGenerationPostCommit(session);
      replies.push({text: '好了。'});
      await regenerateLast();
      assert.deepStrictEqual([reply.swipes.length, records(reply)], [3, []]);
      await awaitGenerationPostCommit(session);
      replies.push({text: '好了。'});
      await regenerateLast();
      assert.strictEqual(reply.swipes.length, 3, '都没有用工具时仍并进同样的候选');
      await awaitGenerationPostCommit(session);
      // Calls without a word: kept as a finished reply, and no draft stays behind.
      replies.push({calls: [call('c', '广州'), {id: 'd', name: 'secret', args: {}}]});
      await doSendMessage('只查');
      const last = session.msgs[session.msgs.length - 1];
      assert.deepStrictEqual([last.content, records(last).length, messageIsIncomplete(last)], ['', 1, false]);
      await awaitGenerationPostCommit(session);
      assert.deepStrictEqual([_streamDrafts.length, (await storedDrafts()).length], [0, 0]);
    `);

    await run('Claude 强制调用', `
      const tool = {type: 'function', function: {name: 'update', description: '更新变量', parameters: {type: 'object', properties: {}}}};
      const named = {type: 'function', function: {name: 'update'}};
      // Only manual thinking and the models that never take a forced tool fall back to auto.
      for (const [model, effort, thinking, forced] of [
        ['claude-sonnet-4-5', 'high', 'enabled', false], ['claude-sonnet-4-5', 'off', 'disabled', true],
        ['claude-opus-4-6', 'high', 'adaptive', true], ['claude-opus-4-6', 'auto', undefined, true],
        ['claude-sonnet-5', 'high', 'adaptive', true], ['claude-sonnet-5', 'auto', undefined, true],
        ['claude-opus-5', 'high', 'adaptive', true], ['claude-opus-5', 'auto', undefined, true],
        ['claude-haiku-5-5', 'high', 'adaptive', true], ['claude-haiku-5-5', 'auto', undefined, true],
        ['claude-opus-5-6', 'high', 'adaptive', false], ['claude-opus-5-6', 'auto', undefined, false],
        ['claude-sonnet-5-5', 'off', 'disabled', false], ['claude-fable-5-2', 'high', 'adaptive', false], ['claude-mythos-5-1', 'auto', undefined, false],
      ]) {
        const {char, session} = await open({protocol: 'anthropic', model, effort, stream: false});
        for (const [choice, wanted] of [['required', {type: 'any'}], [named, {type: 'tool', name: 'update'}]]) {
          replies.push({calls: [{id: 'u', name: 'update', args: {}}]});
          await executeCardFrontendGeneration({user_input: '更新', should_silence: true, tools: [tool], tool_choice: choice},
            {charId: char.id, owner: {charId: char.id, sessionId: session.id}}, false);
          const body = sent[sent.length - 1];
          assert.deepStrictEqual([model, effort, body.thinking && body.thinking.type, body.tool_choice], [model, effort, thinking, forced ? wanted : {type: 'auto'}]);
        }
      }
    `);

    await run('Gemini 分片参数', `
      const state = {nextIndex: 0, active: null, sawToolCalls: false}, reader = functionToolCallReader(new Set());
      const frame = (functionCall, more, finishReason) => reader.push(nativeProviderCompletion('gemini',
        {candidates: [{content: {parts: functionCall ? [{functionCall, ...more}] : []}, finishReason}]}, true, true, state).choices[0].message);
      frame({name: 'plan', willContinue: true}, {thoughtSignature: 'sign'});
      frame({partialArgs: [{jsonPath: '$.city', stringValue: '北', willContinue: true}], willContinue: true});
      frame({partialArgs: [{jsonPath: '$.city', stringValue: '京'}, {jsonPath: '$.days', numberValue: 3}, {jsonPath: '$.ok', boolValue: false}], willContinue: true});
      frame({partialArgs: [{jsonPath: "$.stops[0]['name']", stringValue: '塔'}, {jsonPath: '$.stops[1].name', nullValue: 'NULL_VALUE'}], willContinue: true});
      frame({});
      frame({name: 'plan', args: {city: '上海'}});
      frame({name: 'cut', partialArgs: [{jsonPath: '$.a', stringValue: 'x'}], willContinue: true});
      frame(null, null, 'STOP');
      assert.deepStrictEqual(reader.calls().map(item => [item.function.name, JSON.parse(item.function.arguments), item.signature]), [
        ['plan', {city: '北京', days: 3, ok: false, stops: [{name: '塔'}, {name: null}]}, 'sign'], ['plan', {city: '上海'}, undefined], ['cut', {a: 'x'}, undefined]]);
    `);

    await run('与防过滤同开', `
      for (const protocol of ['openai', 'gemini']) {
        const {session} = await open({protocol, provider: {contextInToolDescription: true, toolOutputChannel: true}});
        weather();
        const names = body => (body.tools[0].functionDeclarations || body.tools.map(tool => tool.function)).map(tool => tool.name);
        const deliver = (id, content) => ({id, name: 'deliver_reply', args: {content}});
        replies.push({text: '', calls: [deliver('x', '先问一句。'), call('a', '北京')]}, {calls: [deliver('y', '北京是晴天。')]});
        await doSendMessage('天气');
        assert.strictEqual(session.msgs[1].content, '先问一句。\\n\\n北京是晴天。');
        assert.deepStrictEqual(records(session.msgs[1]).map(row => row[0]), ['weather']);
        assert.ok(['deliver_reply', 'weather'].every(name => names(sent[0]).includes(name)));
        // Later the earlier turn, its call and result are reference material; the turn in progress stays a conversation.
        replies.push({calls: [call('b', '上海')]}, {calls: [deliver('z', '上海也是。')]});
        await doSendMessage('上海呢');
        const body = sent[3], context = JSON.stringify(body.tools), turn = JSON.stringify(body.messages || body.contents);
        assert.ok(context.includes('北京') && !turn.includes('北京') && turn.includes('上海'));
        assert.strictEqual(session.msgs[3].content, '上海也是。');
      }
      // Post-processing that joins messages leaves calls and results as they are; one single message cannot hold them.
      const {session} = await open({provider: {promptPostProcessing: 'strict'}});
      weather();
      replies.push({text: '我看看。', calls: [call('a', '北京')]}, {text: '晴天。'});
      await doSendMessage('天气');
      assert.deepStrictEqual(sent[1].messages.slice(-3).map(row => row.role), ['user', 'assistant', 'tool']);
      D.settings.providers[0].promptPostProcessing = 'single';
      assert.strictEqual(functionToolsSupported(), false);
      assert.ok(functionToolsObstacle(functionToolsRoute()).includes('提示后处理'));
    `);

    await run('思考随调用带回', `
      const chain = async (mode, model) => {
        await open({model});
        weather();
        D.settings.chatCompletionPresetInUse = preset({function_calling: true, tool_reasoning_mode: mode});
        replies.push({text: '一。', thinking: '想一', calls: [call('a', '北京')]}, {calls: [call('b', '上海')]}, {text: '好。'});
        await doSendMessage('天气');
        return sent[2].messages.filter(row => row.tool_calls).map(row => row.reasoning ?? row.reasoning_content ?? null);
      };
      assert.deepStrictEqual(await chain('disabled'), [null, null]);
      assert.deepStrictEqual(await chain('active_chain'), ['想一', null]);
      assert.deepStrictEqual(await chain('since_last_user'), ['想一', '想一']);
      assert.deepStrictEqual(await chain('disabled', 'deepseek-chat'), ['', '']);
    `);

    await run('命令与酒馆助手', `
      const {char, session} = await open();
      await executeStscript(\`/let key=schema {"type":"object","properties":{"message":{"type":"string"}}} ||
        /tools-register name=Echo description="复述" displayName=复述 parameters={{var::schema}} formatMessage={: /return 正在复述{{var::arg.message}} :} {: /return 听到{{var::arg.message}} :}\`);
      assert.deepStrictEqual(Array.from(_functionTools.keys()), ['Echo']);
      assert.strictEqual(await functionToolMessage('Echo', '{"message":"雨"}'), '正在复述雨');
      const pipe = async text => (await executeStscript(text)).pipe;
      assert.strictEqual(JSON.parse(await pipe('/tools-list return=object'))[0].function.name, 'Echo');
      assert.strictEqual(await pipe('/tools-invoke parameters={"message":"风"} Echo'), '听到风');
      replies.push({calls: [{id: 'a', name: 'Echo', args: {message: '雪'}}]}, {text: '好。'});
      await doSendMessage('复述');
      assert.deepStrictEqual(records(session.msgs[1])[0].slice(0, 3), ['Echo', '{"message":"雪"}', '听到雪']);
      await pipe('/tools-unregister Echo');
      assert.strictEqual(_functionTools.size, 0);

      // A script of the card: its tool, what the manager answers, and generate with tools of the request's own.
      window.toolSeen = [];
      char.scriptsEnabled = true;
      char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [{id: 'tools', name: '工具', type: 'script', enabled: true, content: \`
        const {ToolManager} = SillyTavern;
        SillyTavern.registerFunctionTool({name: 'card', displayName: '卡片工具', description: '卡片的', parameters: {type: 'object', properties: {}}, action: async () => ({ok: true}), shouldRegister: () => !parent.toolHidden});
        eventOn(tavern_events.TOOL_CALLS_PERFORMED, calls => parent.toolSeen.push(['performed', calls[0].name]));
        eventOn(tavern_events.TOOL_CALLS_RENDERED, calls => parent.toolSeen.push(['rendered', calls[0].result]));
        parent.toolApi = {manager: ToolManager, ask: options => TavernHelper.generate({user_input: '更新', should_silence: true, ...options}), isError: async () => (await ToolManager.invokeFunctionTool('没有', {})) instanceof Error};
      \`}]}};
      syncCardScriptLibrary(char);
      while (!(_cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready' && window.toolApi)) await wait(25);
      assert.deepStrictEqual([toolApi.manager.isToolCallingSupported(), toolApi.manager.canPerformToolCalls('normal'), toolApi.manager.canPerformToolCalls('continue')], [true, true, false]);
      assert.strictEqual(await toolApi.isError(), true);
      replies.push({calls: [{id: 'a', name: 'card', args: {}}]}, {text: '好了。'});
      await doSendMessage('用卡片工具');
      assert.deepStrictEqual(toolSeen, [['performed', 'card'], ['rendered', '{"ok":true}']]);
      window.toolHidden = true;
      sent.length = 0;
      replies.push({text: '没有工具。'});
      await doSendMessage('还有吗');
      assert.strictEqual('tools' in sent[0], false, 'shouldRegister 说不时不带工具');
      const update = {type: 'function', function: {name: 'mvu_update', description: '更新变量', parameters: {type: 'object', properties: {delta: {type: 'string'}}}}};
      for (const stream of [false, true]) {
        replies.push({calls: [{id: 'u', name: 'mvu_update', args: {delta: '好感度+1'}}]});
        const answer = plain(await toolApi.ask({tools: [update], tool_choice: 'required', should_stream: stream}));
        assert.deepStrictEqual(answer, {content: '', tool_calls: [{id: 'u', type: 'function', function: {name: 'mvu_update', arguments: '{"delta":"好感度+1"}'}}]});
        const body = sent[sent.length - 1];
        assert.deepStrictEqual([body.tools.map(tool => tool.function.name), body.tool_choice], [['mvu_update'], 'required']);
      }
      replies.push({text: '只有文字'});
      assert.strictEqual(await toolApi.ask({tools: [update]}), '只有文字');
      cardScriptLibraryDispose();
      assert.strictEqual(_functionTools.size, 0, '脚本退出后工具收回');
    `);

    await run('预设开关', `
      await open({off: true});
      D.settings.chatCompletionPresetInUse = null;
      switchAppPage('presets');
      await wait(50);
      const box = $('pm-function-calling');
      assert.strictEqual(box.checked, false);
      box.click();
      await savePromptManager();
      assert.strictEqual(functionToolsSupported(), true);
      completionPresetRenderFields();
      assert.strictEqual(box.checked, true);
    `);

    // What is kept with a reply survives a branch, a switch, deletions, a restart and a crash; display rules and
    // templates of the preset work beside it.
    await run('记录跟着聊天走', `
      const {char, session} = await open();
      weather();
      const rule = {id: 'r', scriptName: '改字', findRegex: '/晴天/g', replaceString: '<b class="sunny">晴天</b>', placement: [2], markdownOnly: true};
      char.extensions = {regex_scripts: [rule]};
      char.regexScripts = [rule];
      replies.push({text: '晴天吗？我看看。', calls: [call('a', '北京')]}, {text: '是晴天。'});
      await doSendMessage('北京呢');
      assert.strictEqual(document.querySelectorAll('#chat .mes[mesid="1"] .tool-call').length, 1);
      replies.push({text: '不客气。'});
      await doSendMessage('谢谢');
      await awaitGenerationPostCommit(session);
      const name = await createBranchAtMessage(1), branch = getActiveSession(char.id);
      assert.ok(name && branch !== session);
      assert.deepStrictEqual(records(branch.msgs[1]), records(session.msgs[1]));
      assert.ok(branch.msgs[1].toolCalls !== session.msgs[1].toolCalls, '支线有自己的一份');
      replies.push({text: '支线回答。'});
      await doSendMessage('支线里问');
      assert.ok(sent.at(-1).messages.some(row => row.role === 'tool' && row.content === sunny('北京')));
      await awaitGenerationPostCommit(branch);
      await switchSession(session.id);
      while (getActiveSession(char.id) !== session) await wait(20);
      assert.strictEqual(document.querySelectorAll('#chat .mes[mesid="1"] .tool-call').length, 1);
      // Deleting a candidate takes its calls along and leaves the others theirs.
      replies.push({calls: [call('b', '上海')]}, {text: '上海晴。'});
      session.msgs.length = 2;
      renderChat();
      assert.strictEqual(await generateMessageSwipe(1), true);
      await awaitGenerationPostCommit(session);
      assert.strictEqual(await deleteMessageSwipeCandidate(0), 0);
      assert.deepStrictEqual(records(session.msgs[1]).map(row => row[1]), ['{"city":"上海"}']);
      // Killed while a second request was under way: the calls made and the words said are in the draft.
      const draftTarget = {charId: char.id, sessionId: session.id, mode: 'new', toolCalls: plain(session.msgs[1].toolCalls)};
      await persistStreamDraftRecord(makeStreamDraftCheckpoint(draftTarget, session, {text: '写到一半', state: 'cancelled', stopReason: 'user_cancelled'}));
      await saveData('sessions', {urgent: true});
      await saveData('settings', {urgent: true});
    `);
    await page.reload();
    await require('./helpers/app-ready').waitForAppReady(page);
    await run('重启之后', `
      const session = findSession('c1', 's1') || (await ensureChatBoxes(['c1']), findSession('c1', 's1'));
      const kept = session.msgs.filter(row => row.toolCalls);
      assert.deepStrictEqual(kept.map(row => records(row)[0][1]), Array(kept.length).fill('{"city":"上海"}'));
      const draft = _streamDrafts.find(row => row.sessionId === 's1');
      assert.ok(kept.length === 2 || (draft && draft.toolCalls.length === 1), '中断的那次调用还在');
      window.restartState = {kept: kept.length, draft: !!draft};
    `);
    if (process.env.DEBUG) console.log(await page.evaluate(() => window.restartState));

    void page;
  } catch (error) {
    console.error(error.message, '\n', error.stack);
    process.exitCode = 1;
  } finally {
    await close();
  }
})();
