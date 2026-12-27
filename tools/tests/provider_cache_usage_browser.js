'use strict';

// Drive the actual send → native stream or JSON decoder → context panel. A missing hit count
// means different things on Gemini and on a provider that does not report cache usage at all.
const {runStreamPage} = require('./helpers/stream-page');

runStreamPage(async scenario => {
  await scenario('上下文面板区分缓存未命中和供应商没报数', `
    const {char} = await reset({visible: true});
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false, reasoningEffort: 'off'});
    setGenerationState('idle');
    const panel = $('tokens-cache');
    const send = async (protocol, response, expected, stream = false) => {
      Object.assign(D.settings.providers[0], {protocol, model: protocol === 'gemini' ? 'gemini-2.5-flash' : 'test-model'});
      D.settings.streamOutput = stream;
      let request;
      window.fetch = async (_url, options) => {
        request = JSON.parse(options.body);
        return stream ? body(response.map(sse)) : new Response(JSON.stringify(response), {headers: {'content-type': 'application/json'}});
      };
      $('send_textarea').value = '看看海面。';
      assert.strictEqual(await sendMessage(), true);
      if (protocol !== 'anthropic') assert.ok(!JSON.stringify(request).includes('cache_control'));
      await updateTokensBar(char);
      assert.strictEqual(panel.hidden, expected === null, protocol + ' ' + expected);
      assert.strictEqual(panel.textContent, expected === null ? '' : '本轮供应商缓存命中 ' + expected + ' Token');
    };
    const usage = {promptTokenCount: 987, candidatesTokenCount: 13, totalTokenCount: 1000};
    const gemini = usageMetadata => ({candidates: [{content: {parts: [{text: '灯亮了。'}]}, finishReason: 'STOP'}], usageMetadata});
    for (const stream of [false, true]) {
      const reply = meta => stream ? [gemini(meta)] : gemini(meta);
      await send('gemini', reply({...usage, cachedContentTokenCount: 711}), 711, stream);
      await send('gemini', reply(usage), 0, stream);
      await send('gemini', reply({...usage, cachedContentTokenCount: 0}), 0, stream);
      await send('gemini', reply({}), null, stream);
      await send('gemini', reply(undefined), null, stream);
    }
    await send('gemini', [
      {candidates: [{content: {parts: [{text: '起风了。'}]}}], usageMetadata: {promptTokenCount: 987, cachedContentTokenCount: 600}},
      gemini({candidatesTokenCount: 13, totalTokenCount: 1000}),
    ], 600, true);
    assert.strictEqual(D.settings.lastRequestUsage.prompt, 987);
    await send('openai', {choices: [{message: {content: '海面很静。'}, finish_reason: 'stop'}], usage: {prompt_tokens: 400}}, null);
    const claude = {content: [{type: 'text', text: '一艘船进港了。'}], stop_reason: 'end_turn', usage: {input_tokens: 400, output_tokens: 11}};
    await send('anthropic', claude, null);
    await send('anthropic', {...claude, usage: {...claude.usage, cache_read_input_tokens: 0}}, 0);
  `);
  console.log('供应商缓存命中面板：流式与非流式、未命中、跨帧用量、切换供应商通过');
});
