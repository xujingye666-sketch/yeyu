'use strict';

// Provider capability negotiation through the loaded app: what a provider rejects is remembered for the
// request only (never in the settings, never probed ahead), thinking-off is retried through the four
// dialects before failing visibly, and a rejected json_schema falls back to json_object in the transport.
const {runStreamPage} = require('./helpers/stream-page');

runStreamPage(async scenario => {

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
    await assert.rejects(() => fetchCompatibleCompletion(route, disabledBody(route.model)), /不支持关闭思考/);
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
    await assert.rejects(() => fetchCompatibleCompletion(disableRoute, disableBody), /不支持关闭思考/);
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
    await assert.rejects(() => callDeepSeek([{role: 'user', content: 'test'}], target, mainChatOptions({route: 'chat'})), /不支持关闭思考/);
    assert.strictEqual(bodies.length, 4, '对话主循环必须轮完四种关闭写法并显式失败');
  `);
  console.log(JSON.stringify({requestScoped: true, noPersistentRecord: true, noProbeRequest: true, thinkingDisableDialects: true, chatDisableFailureVisible: true, jsonSchemaDowngrade: true}));
});
