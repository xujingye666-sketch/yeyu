'use strict';

// Provider capability negotiation through the loaded app: what a provider rejects is remembered for the
// request only (never in the settings, never probed ahead), thinking-off is retried through the four
// dialects before failing visibly, and a rejected json_schema falls back to json_object in the transport.
const {runStreamPage} = require('./helpers/stream-page');

runStreamPage(async scenario => {

  await scenario('HTTP 成功但首帧或整份文档拒绝采样，只在尚无输出时重发', `
    const {target} = await reset();
    const preset = {temperature: 0.8, top_p: 0.6, frequency_penalty: -0.3, presence_penalty: 0.2};
    D.settings.chatCompletionPresetInUse = structuredClone(preset);
    const messages = [{role: 'user', content: 'test'}];
    const refusal = {error: {code: 400, message: 'temperature and top_p are not supported'}};
    const named = {error: {code: 'unsupported_parameter', message: 'Unsupported parameter: top_p'}};
    const sibling = {status: 422, error: 'Invalid value', param: 'top_p'};
    for (const transient of [false, true]) {
      for (const stream of [false, true]) {
        for (const failure of [refusal, named, sibling]) {
          const sent = [];
          let prepared = 0;
          _refusedSampling.clear();
          window.fetch = async (_url, options) => {
            sent.push(JSON.parse(options.body));
            if (sent.length === 1) return stream ? body([sse(failure), done]) : Response.json(failure);
            return stream ? body([chunk('好'), done]) : Response.json({choices: [{message: {content: '好'}, finish_reason: 'stop'}]});
          };
          const opts = {nonStream: !stream, beforeRequest() { prepared++; }};
          const reply = await callDeepSeek(messages, target, transient ? {...opts, transient} : mainChatOptions(opts));
          assert.strictEqual(reply.content, '好');
          assert.strictEqual(prepared, 1, '卡片的发送前回调不重复触发');
          const expected = {...sent[0]};
          delete expected.top_p;
          if (failure === refusal) delete expected.temperature;
          assert.deepStrictEqual(sent, [sent[0], expected]);
        }
      }
      for (const first of [chunk('已输出'), sse({choices: [{delta: {reasoning_content: '推理'}}]})]) {
        let count = 0;
        window.fetch = async () => { count++; return body([first, sse(refusal), done]); };
        const error = await callDeepSeek(messages, target, transient ? {transient} : mainChatOptions()).catch(e => e);
        assert.strictEqual(error.noRetry, true);
        assert.strictEqual(count, 1, '已有输出时不重放请求');
      }
      for (const error of [{code: 429, message: 'quota exceeded (temperature)'}, {message: 'invalid messages'}]) {
        let count = 0;
        window.fetch = async () => { count++; return body([sse({error}), done]); };
        await assert.rejects(() => callDeepSeek(messages, target, transient ? {transient} : mainChatOptions()));
        assert.strictEqual(count, 1);
      }
    }
    assert.deepStrictEqual(D.settings.chatCompletionPresetInUse, preset);
  `);

  await scenario('只去掉被拒的采样参数，重发不动思考、格式和预设', `
    const {target} = await reset();
    const preset = {temperature: 0.8, top_p: 0.6, frequency_penalty: -0.3, presence_penalty: 0.2};
    D.settings.chatCompletionPresetInUse = structuredClone(preset);
    D.settings.reasoningEffort = 'high';
    const messages = [{role: 'user', content: 'test'}], sent = [];
    for (const stream of [false, true]) {
      for (const multi of [false, true]) {
        sent.length = 0;
        _refusedSampling.clear();
        window.fetch = async (_url, options) => {
          const request = JSON.parse(options.body);
          sent.push(request);
          if (sent.length === 1) return multi
            ? Response.json({error: {message: 'temperature and top_p are not supported while thinking'}}, {status: 400})
            : Response.json({detail: [{loc: ['body', 'temperature'], msg: 'extra field', input: request}]}, {status: 422});
          return stream ? body([chunk('好'), done]) : Response.json({choices: [{message: {content: '好'}, finish_reason: 'stop'}]});
        };
        const result = await callDeepSeek(messages, target, mainChatOptions({nonStream: !stream}));
        assert.strictEqual(result.content, '好');
        assert.strictEqual(sent.length, 2);
        assert.strictEqual(sent[0].temperature, 0.8);
        assert.strictEqual(sent[0].top_p, 0.6);
        assert.strictEqual(sent[0].stream, stream);
        assert.strictEqual(sent[0].reasoning_effort, 'high');
        const expected = {...sent[0]};
        delete expected.temperature;
        if (multi) delete expected.top_p;
        assert.deepStrictEqual(sent[1], expected);
      }
    }
    sent.length = 0;
    _refusedSampling.clear();
    window.fetch = async (_url, options) => {
      const request = JSON.parse(options.body);
      sent.push(request);
      if (sent.length === 1) return Response.json({error: 'invalid value', param: 'temperature'}, {status: 400});
      return Response.json({choices: [{message: {content: '{}'}, finish_reason: 'stop'}]});
    };
    await callDeepSeek(messages, target, {nonStream: true, transient: true, noRetry: true, jsonSchema: {name: 'only', value: {type: 'object'}}});
    assert.deepStrictEqual(sent[0].response_format, sent[1].response_format);
    assert.strictEqual(sent[1].temperature, undefined);
    assert.deepStrictEqual(D.settings.chatCompletionPresetInUse, preset);
    for (const effort of ['off', 'high', 'auto']) {
      D.settings.reasoningEffort = effort;
      for (const nonStream of [true, false]) {
        sent.length = 0;
        window.fetch = async (_url, options) => {
          sent.push(JSON.parse(options.body));
          const wire = sent.at(-1);
          const error = {message: 'invalid messages. Request body: ' + JSON.stringify(wire),
            metadata: {payload: wire, parameters: wire, raw: JSON.stringify(wire)}};
          return Response.json({error, body: nonStream ? JSON.stringify(wire) : wire}, {status: 400});
        };
        await assert.rejects(() => callDeepSeek(messages, target, mainChatOptions({nonStream})), /invalid messages/);
        assert.strictEqual(sent.length, 1, '请求回显不是对采样、流式、思考或长度的拒绝');
      }
    }
  `);

  await scenario('嵌套字段错误和替代建议只移除真正被拒的项', `
    await reset();
    for (const [refusal, remove] of [
      [{errors: {body: {top_p: ['Unknown field.']}}}, ['top_p']],
      [{errors: {body: {top_p: ['Unknown field.'], model: 'Not supported'}}}, ['top_p']],
      [{error: {body: {error: {message: 'unsupported', param: 'temperature'}}}}, ['temperature']],
      [{error: {message: 'Unsupported parameter: top_p. Use temperature instead.'}}, ['top_p']],
      [{error: {message: 'Unsupported parameter: top_p. Use temperature=0.5 instead.', param: 'top_p'}}, ['top_p']],
      [{error: {message: 'Unsupported parameter. Supported parameters: temperature', param: 'top_p'}}, ['top_p']],
      [{error: {message: 'Unsupported field: image; supported fields: temperature, top_p.'}}, []],
      [{error: {message: 'Unsupported parameters', parameters: ['temperature', 'top_p']}}, ['temperature', 'top_p']],
    ]) {
      const sent = [], route = resolveApiRoute('chat');
      window.fetch = async (_url, options) => {
        sent.push(JSON.parse(options.body));
        return sent.length === 1 ? Response.json(refusal, {status: 422}) : Response.json({});
      };
      const request = {model: route.model, messages: [{role: 'user', content: 'test'}], temperature: 0.8, top_p: 0.6};
      const result = fetchCompatibleCompletion(route, request);
      if (remove.length) {
        await result;
        const expected = {...sent[0]};
        remove.forEach(key => { delete expected[key]; });
        assert.deepStrictEqual(sent, [sent[0], expected]);
      } else {
        await assert.rejects(() => result, /Unsupported field: image/);
        assert.strictEqual(sent.length, 1);
      }
    }
  `);

  await scenario('重发成功后同样条件的请求不再先被拒一次，条件一变就重新带上', `
    const {target} = await reset();
    const preset = {temperature: 0.8, top_p: 0.6};
    D.settings.chatCompletionPresetInUse = structuredClone(preset);
    const messages = [{role: 'user', content: 'test'}];
    let sent = [], refuse = wire => 'temperature' in wire && 'top_p' in wire, answer = '好';
    const respond = options => {
      const wire = JSON.parse(options.body);
      sent.push(wire);
      return refuse(wire)
        ? Response.json({error: {message: 'temperature and top_p cannot both be specified'}}, {status: 400})
        : Response.json({choices: [{message: {content: answer}, finish_reason: 'stop'}]});
    };
    window.fetch = async (_url, options) => respond(options);
    ensureProviderSettings(D.settings);
    resolveApiRoute('chat');
    const grok = fetchGrokSubscription, saved = () => JSON.stringify(D.settings.providers) + JSON.stringify(D.settings.chatCompletionPresetInUse), before = saved();
    fetchGrokSubscription = async (_path, options) => respond(options);
    const send = async (overrides) => {
      sent = [];
      await callDeepSeek(messages, target, mainChatOptions({nonStream: true, ...overrides})).catch(() => null);
      return sent.map(wire => [wire.temperature, wire.top_p]);
    };
    const both = [0.8, 0.6], none = [undefined, undefined];
    try {
      assert.deepStrictEqual(await send(), [both, none]);
      assert.deepStrictEqual(await send(), [none], '同样条件直接不带');
      assert.strictEqual(saved(), before, '不写进设置和预设');
      const route = resolveApiRoute('chat');
      for (const change of [{model: 'another'}, {apiUrl: 'https://other.example/v1'}])
        assert.deepStrictEqual(await send({routeOverride: {...route, ...change}}), [both, none]);
      D.settings.reasoningEffort = 'high';
      assert.deepStrictEqual(await send(), [both, none], '换思考强度后重新带上');
      D.settings.reasoningEffort = 'auto';
      D.settings.chatCompletionPresetInUse = {temperature: 0.7, top_p: 0.6};
      assert.deepStrictEqual(await send(), [[0.7, 0.6], none], '换数值后重新带上');
      D.settings.chatCompletionPresetInUse = {temperature: 0.8, top_p: 1};
      assert.deepStrictEqual(await send(), [[0.8, undefined]], '清空其中一项后另一项照常发送');
      D.settings.chatCompletionPresetInUse = structuredClone(preset);
      _refusedSampling.clear();
      const failing = answer;
      answer = '';
      assert.deepStrictEqual(await send(), [both, none]);
      answer = failing;
      assert.deepStrictEqual(await send(), [both, none], '去掉后仍没拿到回复就不记');
      D.settings.providers[0].protocol = 'grok-subscription';
      grokSubscriptionAuth = () => ({accessToken: 'token'});
      assert.deepStrictEqual(await send(), [both, none]);
      assert.deepStrictEqual(await send(), [none]);
    } finally { fetchGrokSubscription = grok; }
  `);

  await scenario('Gemini 流式请求收到整份 JSON 错误时也能重发', `
    const {target} = await reset();
    const route = {...resolveApiRoute('chat'), model: 'gemini-2.5-flash', protocol: 'gemini'};
    D.settings.chatCompletionPresetInUse = {...presetRawDefault(), temperature: 0.8, top_p: 0.6};
    const sent = [];
    window.fetch = async (_url, options) => {
      sent.push(JSON.parse(options.body).generationConfig);
      if (sent.length === 1)
        return Response.json({error: {code: 400, message: 'Unsupported parameter: temperature and top_p'}});
      return body([sse({candidates: [{content: {role: 'model', parts: [{text: '好'}]}, finishReason: 'STOP'}]})]);
    };
    const result = await callDeepSeek([{role: 'user', content: 'test'}], target, mainChatOptions({routeOverride: route}));
    assert.strictEqual(result.content, '好');
    assert.deepStrictEqual(sent.map(x => [x.temperature, x.topP]), [[0.8, 0.6], [undefined, undefined]]);
  `);

  await scenario('Gemini 原生和 Grok 订阅也按本次请求去掉被拒的采样', `
    await reset();
    const sent = [];
    const respond = options => {
      const wire = JSON.parse(options.body);
      sent.push(wire.generationConfig || wire);
      if (sent.length === 1) return Response.json({error: 'topP, frequencyPenalty not supported'}, {status: 400});
      return Response.json({});
    };
    window.fetch = async (_url, options) => respond(options);
    const grok = fetchGrokSubscription;
    fetchGrokSubscription = async (_path, options) => respond(options);
    try {
      for (const protocol of ['gemini', 'grok-subscription']) {
        sent.length = 0;
        const route = {...resolveApiRoute('chat'), protocol};
        const request = {model: 'test', messages: [{role: 'user', content: 'text'}], temperature: 0.4, top_p: 0.5, frequency_penalty: 0.7};
        const response = await fetchCompatibleCompletion(route, request);
        await response.text();
        assert.strictEqual(sent.length, 2);
        assert.strictEqual(sent[1].temperature, 0.4);
        for (const key of ['top_p', 'topP', 'frequency_penalty', 'frequencyPenalty']) assert.ok(!(key in sent[1]));
      }
    } finally { fetchGrokSubscription = grok; }
  `);

  await scenario('供应商不接受强制调用工具时改由模型决定，重发一次', `
    const {char, session} = await reset({visible: true});
    setGenerationState('idle');
    const tool = {type: 'function', function: {name: 'update', description: '更新变量', parameters: {type: 'object', properties: {}}}};
    const named = {type: 'function', function: {name: 'update'}};
    const called = {choices: [{message: {content: '', tool_calls: [{id: 'u', type: 'function', function: {name: 'update', arguments: '{}'}}]}, finish_reason: 'tool_calls'}]};
    const claude = {error: 'tool_choice: type "tool" and "any" are not supported for this model.'};
    let sent = [], answers = [];
    const respond = options => { sent.push(JSON.parse(options.body)); return answers.shift()(); };
    const refuse = (error, status = 400) => () => Response.json(error, {status}), accept = () => Response.json(called);
    window.fetch = async (_url, options) => respond(options);
    const grok = fetchGrokSubscription;
    fetchGrokSubscription = async (_path, options) => respond(options);
    const ask = async (choice, ...next) => {
      sent = [];
      answers = next;
      const result = await executeCardFrontendGeneration({user_input: '更新', should_silence: true, tools: [tool], tool_choice: choice},
        {charId: char.id, owner: {charId: char.id, sessionId: session.id}}, false).catch(error => error);
      return [sent.map(wire => wire.tool_choice), result instanceof Error ? result.message : result.tool_calls[0].function.name];
    };
    try {
      for (const protocol of ['openai', 'grok-subscription']) {
        ensureProviderSettings(D.settings);
        D.settings.providers[0].protocol = protocol;
        if (protocol !== 'openai') D.settings.grokSubscriptionAuth = {accessToken: 'token', refreshToken: 'refresh', expiresAt: Date.now() + 3600000};
        for (const choice of ['required', named]) {
          assert.deepStrictEqual(await ask(choice, refuse(claude), accept), [[choice, 'auto'], 'update']);
          const {tool_choice: first, ...before} = sent[0], {tool_choice: second, ...after} = sent[1];
          assert.deepStrictEqual(after, before, '重发只改 tool_choice');
        }
      }
      D.settings.providers[0].protocol = 'openai';
      assert.deepStrictEqual(await ask('required', refuse(claude, 200), accept), [['required', 'auto'], 'update'], '错误写在正文里也能重发');
      assert.deepStrictEqual(await ask('required', accept), [['required'], 'update'], '接受强制时照常发送');
      for (const [choice, error] of [
        ['auto', claude],
        ['required', {error: 'Unknown parameter: tools. Supported parameters: messages, tool_choice'}],
        ['required', {error: 'Unsupported parameter: seed. Supported parameters include: messages, tool_choice'}],
        ['required', {error: 'context length exceeded'}],
      ]) {
        const [choices, message] = await ask(choice, refuse(error));
        assert.deepStrictEqual([choices, message.includes(error.error)], [[choice], true], '没有强制、没点名时原样报错');
      }
      const [choices, message] = await ask('required', refuse(claude), refuse(claude));
      assert.deepStrictEqual([choices, message.includes('tool_choice')], [['required', 'auto'], true], '仍被拒绝时报错，不再重发');
      D.settings.chatCompletionPresetInUse = {...presetRawDefault(), temperature: 0.8};
      assert.deepStrictEqual(await ask('required', refuse({error: 'Unsupported parameters: temperature, tool_choice'}), accept), [['required', 'auto'], 'update']);
      assert.deepStrictEqual(sent.map(wire => wire.temperature), [0.8, undefined], '采样和强制一起被拒时一次改完');
      // Claude's own API: these models are sent auto from the start, so a refusal leaves nothing to change.
      Object.assign(D.settings.providers[0], {protocol: 'anthropic', model: 'claude-sonnet-5-6'});
      const [native] = await ask('required', refuse({error: {message: 'tool_choice: Extra inputs are not permitted'}}));
      assert.deepStrictEqual(native, [{type: 'auto'}]);
      // A call that has begun to arrive is output: the request is not sent again.
      Object.assign(D.settings.providers[0], {protocol: 'openai', model: 'test-model'});
      const piece = {choices: [{delta: {tool_calls: [{index: 0, id: 'u', type: 'function', function: {name: 'update', arguments: '{'}}]}}]};
      for (const transient of [true, false]) {
        let count = 0;
        window.fetch = async () => { count++; return body([sse(piece), sse({error: {code: 400, message: claude.error}}), done]); };
        const options = {functionTools: {tools: [tool], choice: 'required'}};
        const error = await callDeepSeek([{role: 'user', content: '更新'}], {charId: char.id, sessionId: session.id, mode: 'new'},
          transient ? {...options, transient} : mainChatOptions(options)).catch(e => e);
        assert.deepStrictEqual([count, error.noRetry], [1, true], '调用已开始到达时不重放');
      }
    } finally { fetchGrokSubscription = grok; }
  `);

  await scenario('Gemini 仅在明确拒绝末尾 model 时补 user，旧模型续写不变', `
    await reset();
    for (const protocol of ['gemini', 'openai']) {
      for (const refuses of [true, false]) {
        const route = {...resolveApiRoute('chat'), protocol, model: refuses ? 'gemini-4-argon' : 'gemini-2.5-flash'};
        const messages = [{role: 'user', content: 'start'}, {role: 'assistant', content: 'PREFILL'}];
        const before = JSON.stringify(messages), calls = [];
        window.fetch = async (_url, options) => {
          const request = JSON.parse(options.body); calls.push(request);
          const turns = protocol === 'gemini' ? request.contents : request.messages;
          if (refuses && turns.at(-1).role === (protocol === 'gemini' ? 'model' : 'assistant'))
            return new Response(JSON.stringify({error: {message: 'Requests ending with a model turn are not supported.'}}), {status: 400});
          return new Response(JSON.stringify(protocol === 'gemini' ?
            {candidates: [{content: {parts: [{text: 'done'}]}, finishReason: 'STOP'}]} :
            {choices: [{message: {content: 'done'}, finish_reason: 'stop'}]}), {headers: {'content-type': 'application/json'}});
        };
        await fetchCompatibleCompletion(route, {model: route.model, messages, stream: false});
        assert.strictEqual(calls.length, refuses ? 2 : 1);
        assert.strictEqual(JSON.stringify(messages), before);
        const turns = protocol === 'gemini' ? calls.at(-1).contents : calls.at(-1).messages;
        assert.strictEqual(turns.length, refuses ? 3 : 2);
        const prefill = turns[1];
        assert.strictEqual(protocol === 'gemini' ? prefill.parts[0].text : prefill.content, 'PREFILL');
        assert.strictEqual(prefill.role, protocol === 'gemini' ? 'model' : 'assistant');
        if (refuses)
          assert.strictEqual(
            protocol === 'gemini' ? turns.at(-1).parts[0].text : turns.at(-1).content,
            '请继续上一条回复。'
          );
      }
    }
  `);

  await scenario('Gemini 补 user 的重试保留思考意图', `
    await reset();
    const modelTurn = () => new Response(JSON.stringify({error: {message: 'Requests ending with a model turn are not supported.'}}), {status: 400});
    const dialect = sent => sent.thinking ? 'thinking' : sent.reasoning_effort ? 'reasoning_effort' : 'enable_thinking' in sent ? 'enable_thinking' : 'reasoning' in sent ? 'reasoning' : 'none';
    const disabledBody = model => {
      const body = {model, messages: [{role: 'user', content: 'start'}, {role: 'assistant', content: 'PREFILL'}]};
      setProviderThinkingMode(body, 'disabled');
      return applyDisabledThinkingDialect(body, {capabilities: {}});
    };
    const bodies = [];
    window.fetch = async (_url, options) => {
      const sent = JSON.parse(options.body);
      bodies.push(sent);
      if (sent.messages.at(-1).role === 'assistant') return modelTurn();
      return new Response(JSON.stringify({error: {message: 'Unknown parameter: ' + dialect(sent)}}), {status: 400});
    };
    const route = {providerId: 'p', apiUrl: 'https://api.example/v1', apiKey: 'secret', protocol: 'openai', model: 'gemini-4-argon', capabilities: {}};
    await assert.rejects(() => fetchCompatibleCompletion(route, disabledBody(route.model)), /关不掉思考/);
    assert.deepStrictEqual(bodies.map(dialect), ['thinking', 'thinking', 'reasoning_effort', 'enable_thinking', 'reasoning'], '补 user 之后仍须逐种协商关闭写法，全被拒时显式失败');
    assert.ok(bodies.slice(1).every(sent => sent.messages.at(-1).role === 'user'));

    const accepted = [];
    window.fetch = async (_url, options) => {
      const sent = JSON.parse(options.body);
      accepted.push(sent);
      if (sent.messages.at(-1).role === 'assistant') return modelTurn();
      return sent.thinking ? new Response('{"error":{"message":"Unknown parameter: thinking"}}', {status: 400}) : new Response('{}', {status: 200});
    };
    await fetchCompatibleCompletion({...route, capabilities: {}}, disabledBody(route.model));
    assert.deepStrictEqual(accepted.map(dialect), ['thinking', 'thinking', 'reasoning_effort']);
    assert.strictEqual(accepted.at(-1).reasoning_effort, 'none');

    const native = [];
    window.fetch = async (_url, options) => {
      const sent = JSON.parse(options.body);
      native.push(sent);
      if (sent.contents.at(-1).role === 'model') return modelTurn();
      return new Response(JSON.stringify({candidates: [{content: {parts: [{text: 'done'}]}, finishReason: 'STOP'}]}), {headers: {'content-type': 'application/json'}});
    };
    const nativeRoute = {...resolveApiRoute('chat'), protocol: 'gemini', model: 'gemini-3-flash-preview'};
    const minimumBody = {model: nativeRoute.model, messages: [{role: 'user', content: 'start'}, {role: 'assistant', content: 'PREFILL'}], stream: false};
    applyThinkingForRoute(minimumBody, nativeRoute, {disableThinking: true});
    await fetchCompatibleCompletion(nativeRoute, minimumBody);
    assert.strictEqual(native.length, 2);
    assert.ok(native[0].generationConfig.thinkingConfig, '夹具必须产生原生最低档');
    assert.deepStrictEqual(native[1].generationConfig.thinkingConfig, native[0].generationConfig.thinkingConfig, '原生最低档经过补 user 重试后仍是最低档');
  `);

  await scenario('能力只属于当次请求', `
    await reset();
    const stored = {
      providers: [{id: 'stored', name: 'Stored', apiUrl: 'https://stored.example/v1', apiKey: 'key', model: 'model', models: [], enabled: true, capabilities: {}, capabilityCache: {version: 1, entries: {legacy: {unsupported: true}}}}],
      activeProviderId: 'stored',
      modelPresets: [{id: 'preset', name: 'Preset', routes: {}}], activeModelPresetId: 'preset',
      styleAuditEnabled: false, worldBookLocalizationBatchSize: 80,
    };
    assert.strictEqual(ensureProviderSettings(stored), true, '供应商运行时能力不得进入持久设置');
    assert.ok(!('capabilities' in stored.providers[0]));
    assert.ok(!('capabilityCache' in stored.providers[0]));

    Object.assign(D.settings, {
      providers: [{id: 'p', name: 'P', apiUrl: 'https://api.example/v1', apiKey: 'secret', model: 'model-a', enabled: true}],
      activeProviderId: 'p', modelPresets: [{id: 'preset', routes: {}}], activeModelPresetId: 'preset',
    });
    const route = resolveApiRoute('chat');
    assert.deepStrictEqual(route.capabilities, {});
    const schemaDefinition = {name: 'fixture_schema', schema: {type: 'object', properties: {value: {type: 'string'}}, required: ['value'], additionalProperties: false}};
    let structuredBody = {};
    applyStructuredResponseFormat(structuredBody, route, schemaDefinition);
    assert.strictEqual(structuredBody.response_format.type, 'json_schema');
    assert.strictEqual(rejectedProviderCapability(415, '{"error":{"message":"json_schema is not supported"}}', structuredBody), 'native_json_schema');
    structuredBody = {};
    applyStructuredResponseFormat(structuredBody, {capabilities: {native_json_schema: false}}, schemaDefinition);
    assert.deepStrictEqual(structuredBody.response_format, {type: 'json_object'});
    assert.strictEqual(rejectProviderCapability(route, 'streamOptions'), true);
    assert.strictEqual(route.capabilities.streamOptions, false);
    const streamBody = {stream_options: {include_usage: true}};
    applyProviderCapabilities(streamBody, route);
    assert.strictEqual(streamBody.stream_options, undefined);
    const provider = D.settings.providers[0];
    assert.ok(!provider.capabilityCache);
    assert.ok(!provider.capabilities);
    assert.deepStrictEqual(resolveApiRoute('chat').capabilities, {}, '新请求不得继承上次协商结果');
  `);

  await scenario('关闭思考轮换四种写法', `
    await reset();
    const rejectedName = sent => sent.thinking ? 'thinking' : sent.reasoning_effort ? 'reasoning_effort' : 'enable_thinking' in sent ? 'enable_thinking' : 'reasoning';
    const refuse = (name) => new Response(JSON.stringify({error: {message: '未知参数 ' + name}}), {status: 400});
    const bodies = [];
    window.fetch = async (_url, options) => {
      const sent = JSON.parse(options.body);
      bodies.push(sent);
      return refuse(rejectedName(sent));
    };
    const disableRoute = {providerId: 'p', apiUrl: 'https://api.example/v1', apiKey: 'secret', model: 'model-disable', capabilities: {}};
    const disableBody = {model: disableRoute.model, messages: [{role: 'user', content: 'test'}]};
    setProviderThinkingMode(disableBody, 'disabled');
    applyDisabledThinkingDialect(disableBody, disableRoute);
    await assert.rejects(() => fetchCompatibleCompletion(disableRoute, disableBody), /关不掉思考/);
    assert.strictEqual(bodies.length, 4, '关闭思考必须轮完四种兼容写法后才判定失败');
    assert.deepStrictEqual(bodies.map(rejectedName), ['thinking', 'reasoning_effort', 'enable_thinking', 'reasoning']);
    assert.ok(bodies.every(sent => sent.__yeyuThinkingMode === undefined), '内部协商标记不得发给供应商');
    for (const key of ['thinkingDisable.thinking', 'thinkingDisable.reasoningEffort', 'thinkingDisable.enableThinking', 'thinkingDisable.reasoning'])
      assert.strictEqual(disableRoute.capabilities[key], false, '缺少当次请求的方言拒绝状态：' + key);

    const accepted = [];
    window.fetch = async (_url, options) => {
      accepted.push(JSON.parse(options.body));
      return accepted.length === 1 ? new Response('{"error":{"message":"unknown parameter thinking"}}', {status: 400}) : new Response('{}', {status: 200});
    };
    const compatibleRoute = {providerId: 'p', apiUrl: 'https://api.example/v1', apiKey: 'secret', model: 'model-compatible', capabilities: {}};
    const compatibleBody = {model: compatibleRoute.model, messages: [{role: 'user', content: 'test'}]};
    setProviderThinkingMode(compatibleBody, 'disabled');
    applyDisabledThinkingDialect(compatibleBody, compatibleRoute);
    await fetchCompatibleCompletion(compatibleRoute, compatibleBody);
    assert.ok(accepted[0].thinking && accepted[1].reasoning_effort === 'none', '第一种写法被拒后必须继续尝试下一种');
    assert.strictEqual(compatibleRoute.capabilities['thinkingDisable.thinking'], false);
    assert.notStrictEqual(compatibleRoute.capabilities['thinkingDisable.reasoningEffort'], false);
  `);

  await scenario('max_tokens 被点名拒绝后改名重试', `
    await reset();
    const send = async refusal => {
      const bodies = [];
      window.fetch = async (_url, options) => {
        bodies.push(JSON.parse(options.body));
        return 'max_tokens' in bodies.at(-1) ? new Response(JSON.stringify({error: {message: refusal}}), {status: 400}) : new Response('{}', {status: 200});
      };
      const route = {providerId: 'p', apiUrl: 'https://api.example/v1', apiKey: 'secret', model: 'gpt-5', capabilities: {}};
      const body = {model: route.model, messages: [{role: 'user', content: 'test'}], max_tokens: 4096, temperature: 0.7};
      const error = await fetchCompatibleCompletion(route, body).then(() => null, failure => failure);
      return {bodies, error};
    };
    const renamed = await send("Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.");
    assert.strictEqual(renamed.error, null);
    assert.strictEqual(renamed.bodies.length, 2);
    assert.strictEqual(renamed.bodies[1].max_completion_tokens, 4096);
    assert.strictEqual(renamed.bodies[1].temperature, 0.7);
    const tooLarge = await send('max_tokens is too large: 4096. This model supports at most 2048 completion tokens.');
    assert.strictEqual(tooLarge.bodies.length, 1, '只是数值超限时不改名重试');
    assert.match(tooLarge.error.message, /too large/);

    const asked = [];
    window.fetch = async (_url, options) => {
      asked.push(JSON.parse(options.body));
      return 'max_tokens' in asked.at(-1)
        ? new Response(JSON.stringify({error: {message: "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead."}}), {status: 400})
        : body([chunk('{"value":"ok"}'), sse({choices: [{delta: {}, finish_reason: 'stop'}]}), done]);
    };
    const jsonSchema = {name: 'card', value: {type: 'object'}};
    await callDeepSeek([{role: 'user', content: 'test'}], null, {transient: true, noRetry: true, maxTokens: 512, jsonSchema});
    assert.strictEqual(asked.length, 2, '不参与协商的请求也要改名重试');
    assert.strictEqual(asked[1].max_completion_tokens, 512);
    assert.deepStrictEqual(asked[1].response_format, asked[0].response_format, '改名不得动卡片的 schema');
  `);

  await scenario('json_schema 被拒后降级', `
    await reset();
    const schemaDefinition = {name: 'fixture_schema', schema: {type: 'object', properties: {value: {type: 'string'}}, required: ['value'], additionalProperties: false}};
    const bodies = [];
    window.fetch = async (_url, options) => {
      bodies.push(JSON.parse(options.body));
      return bodies.length === 1 ? new Response('{"error":{"message":"json_schema is not supported"}}', {status: 400}) : new Response('{}', {status: 200});
    };
    const route = resolveApiRoute('chat');
    const requestBody = {model: route.model, messages: [{role: 'user', content: 'test'}]};
    applyStructuredResponseFormat(requestBody, route, schemaDefinition);
    await fetchCompatibleCompletion(route, requestBody);
    assert.deepStrictEqual(bodies.map(sent => sent.response_format.type), ['json_schema', 'json_object'], 'HTTP 明确拒绝 json_schema 后必须在统一传输层降级重试');
    assert.strictEqual(route.capabilities.native_json_schema, false, '当次请求应记录已拒绝能力');
    assert.ok(!D.settings.providers[0].capabilityCache, '协商结果不得写入设置');
    assert.deepStrictEqual(resolveApiRoute('chat').capabilities, {}, '新请求不得继承协商结果');
  `);

  await scenario('对话主循环显式失败', `
    const {target} = await reset();
    D.settings.reasoningEffort = 'off';
    D.settings.maxTokens = 0;
    const bodies = [];
    window.fetch = async (_url, options) => {
      const sent = JSON.parse(options.body);
      bodies.push(sent);
      const name = sent.thinking ? 'thinking' : sent.reasoning_effort ? 'reasoning_effort' : 'enable_thinking' in sent ? 'enable_thinking' : 'reasoning';
      return new Response('{"error":{"message":"unsupported parameter ' + name + '"}}', {status: 400});
    };
    await assert.rejects(() => callDeepSeek([{role: 'user', content: 'test'}], target, mainChatOptions({route: 'chat'})), /关不掉思考/);
    assert.strictEqual(bodies.length, 4, '对话主循环必须轮完四种关闭写法并显式失败');
  `);
  console.log(JSON.stringify({requestScoped: true, noPersistentRecord: true, noProbeRequest: true, thinkingDisableDialects: true, chatDisableFailureVisible: true, jsonSchemaDowngrade: true}));
});
