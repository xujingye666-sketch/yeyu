'use strict';

// Claude's prompt cache over real conversations in the loaded app. The fake provider keeps the cache the way the
// official one documents it (written only at a mark, found at most 20 blocks back, one hour, minimum length) and
// charges its prices, so each way of chatting is judged by what it costs next to the same requests without marks.
const {openStreamPage} = require('./helpers/stream-page');

const claude = `
  const PRICE = {write: 2, read: 0.1};
  const claude = window.claude = {
    entries: {}, calls: [], refuse: null, forgetful: false,
    tokens: text => Math.ceil(text.length * 0.7),
    strip: value => JSON.parse(JSON.stringify(value, (key, item) => key === 'cache_control' ? undefined : item)),
    serve(request) {
      const blocks = [...(request.system || []).map(part => ['system', part]), ...request.messages.flatMap(turn => turn.content.map(part => [turn.role, part]))];
      const settings = JSON.stringify([request.model, request.thinking, request.output_config]);
      let text = settings, size = 0;
      const prefix = blocks.map(([role, part]) => {
        text += '|' + role + JSON.stringify(claude.strip(part));
        size += claude.tokens(String(part.text || ''));
        return {key: text, size, mark: part.cache_control};
      });
      const now = Date.now(), marks = prefix.map((row, i) => row.mark ? i : -1).filter(i => i >= 0);
      assert.ok(marks.length <= 4, '一次请求最多 4 处标记');
      for (const i of marks) {
        assert.deepStrictEqual(prefix[i].mark, {type: 'ephemeral', ttl: '1h'});
        assert.ok(String(blocks[i][1].text).trim(), '空白块不能带标记');
      }
      let read = 0;
      for (const mark of marks) for (let i = mark; i >= 0 && i > mark - 20; i--)
        if (now - (claude.entries[prefix[i].key] || 0) < 3600000) { read = Math.max(read, prefix[i].size); claude.entries[prefix[i].key] = now; break; }
      const last = marks.length ? prefix[marks.at(-1)].size : 0, stored = last >= 512;
      if (stored && !claude.forgetful) for (const i of marks) claude.entries[prefix[i].key] = now;
      if (!stored) read = 0;
      const write = stored ? Math.max(0, last - read) : 0;
      // What the preset adds after the newest message is new text every turn; the share is of everything before it.
      const added = request.messages.at(-1).content.slice(1).reduce((sum, part) => sum + claude.tokens(String(part.text || '')), 0);
      return {total: size, share: read / (size - added), read, write, marks: marks.length, cost: size - read - write + read * PRICE.read + write * PRICE.write};
    },
  };
  const event = (type, data) => encoder.encode('event: ' + type + '\\ndata: ' + JSON.stringify({type, ...data}) + '\\n\\n');
  window.fetch = async (url, options) => {
    const request = JSON.parse(options.body);
    const refusal = claude.refuse && claude.refuse(request);
    if (refusal) { claude.calls.push({request, refused: true}); return refusal; }
    const bill = claude.serve(request);
    claude.calls.push({request, ...bill});
    const usage = {input_tokens: bill.total - bill.read - bill.write, cache_read_input_tokens: bill.read, cache_creation_input_tokens: bill.write, output_tokens: 1};
    const text = '她点了点头，把灯往前递了递，说起第' + claude.calls.length + '夜的风。'.repeat(20);
    if (!request.stream) return new Response(JSON.stringify({content: [{type: 'text', text}], stop_reason: 'end_turn', usage}), {headers: {'content-type': 'application/json'}});
    return body([event('message_start', {message: {usage}}), event('content_block_start', {index: 0, content_block: {type: 'text', text: ''}}),
      event('content_block_delta', {index: 0, delta: {type: 'text_delta', text}}), event('message_delta', {delta: {stop_reason: 'end_turn'}, usage: {output_tokens: 9}}), event('message_stop', {})]);
  };
  const start = async (options = {}) => {
    await reset({visible: true});
    localStorage.removeItem('yeyu_prompt_cache_v1');
    const char = D.characters[0], session = D.chats.c1.sessions[0];
    char.description = (options.front || '') + '守夜人住在灯塔里，熟悉每一条海路。'.repeat(300);
    session.msgs = [{role: 'assistant', seq: 1, content: '你好，旅人。', opening: true, time: 1}];
    session.greetingChosen = true; session.creatorNotesSeen = true; session.nextMessageSeq = 2;
    Object.assign(D.settings.providers[0], {protocol: 'anthropic', apiUrl: options.apiUrl || 'https://claude.example.test/v1', model: 'claude-opus-4-6'});
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, reasoningEffort: 'off', maxTokens: 0, maxContextTokens: options.context || 0});
    claude.entries = {}; claude.calls = []; claude.refuse = null; claude.forgetful = false;
    setGenerationState('idle');
    renderChat();
    return {char, session};
  };
  let line = 0;
  const say = async () => {
    const count = claude.calls.length;
    $('send_textarea').value = '第' + ++line + '次：我跟上去，问她后来怎么样了。' + '海浪拍着石阶。'.repeat(10);
    assert.strictEqual(await sendMessage(), true, '发送失败');
    assert.ok(claude.calls.length > count);
    return claude.calls.at(-1);
  };
  const chat = async turns => { for (let i = 0; i < turns; i++) await say(); };
  const spent = (calls = claude.calls) => ({cost: calls.reduce((sum, call) => sum + (call.cost || 0), 0), plain: calls.reduce((sum, call) => sum + (call.total || 0), 0)});
  const ratio = calls => { const sum = spent(calls); return sum.cost / sum.plain; };
`;

(async () => {
  const opened = await openStreamPage(), report = {};
  const scenario = async (name, code) => {
    await opened.scenario(name, claude + 'window.measured = null;' + code);
    report[name] = await opened.page.evaluate(() => window.measured ?? true);
  };
  try {
    await scenario('连聊', `
      await start();
      await chat(10);
      const calls = claude.calls;
      assert.strictEqual(calls.length, 10);
      calls.slice(1).forEach((call, i) => assert.ok(call.read > 0, '第 ' + (i + 2) + ' 轮应命中'));
      calls.slice(3).forEach(call => assert.ok(call.share > 0.7, '稳定前文应命中：' + call.read + '/' + call.total));
      assert.ok(ratio() < 0.5, '连聊十轮应明显省钱：' + ratio());
      window.measured = ratio();
    `);

    await scenario('重新生成、右滑、续写、改旧消息', `
      const {session} = await start();
      await chat(5);
      let mark = claude.calls.length;
      assert.strictEqual(await regenerateLast(), true);
      assert.strictEqual(await generateMessageSwipe(session.msgs.length - 1), true);
      assert.strictEqual(await continueGeneration(), true);
      claude.calls.slice(mark).forEach(call => {
        assert.ok(call.share > 0.7, '同一轮重来应命中：' + call.read + '/' + call.total);
        assert.strictEqual(call.write, 0, '同一轮重来不该再付写入');
      });
      await chat(2);
      session.msgs[3].content = '（改过的旧消息）' + session.msgs[3].content;
      mark = claude.calls.length;
      await chat(6);
      const after = claude.calls.slice(mark);
      assert.ok(after[0].read > 0, '改动之前的部分仍应命中');
      assert.ok(after.at(-1).share > 0.7, '改过之后重新缓存');
      session.msgs.splice(2, 2);
      await chat(4);
      assert.ok(claude.calls.at(-1).share > 0.6, '删过之后重新缓存');
      assert.ok(ratio() < 0.6, ratio());
      window.measured = ratio();
    `);

    await scenario('两个对话来回切', `
      const {char} = await start();
      await chat(4);
      const other = createBlankSession('另一个', 's2');
      other.msgs = [{role: 'assistant', seq: 1, content: '另一段开场。', opening: true, time: 1}];
      other.greetingChosen = true; other.creatorNotesSeen = true; other.nextMessageSeq = 2;
      D.chats[char.id].sessions.push(other);
      D.chats[char.id].activeSid = 's2';
      await chat(4);
      D.chats[char.id].activeSid = 's1';
      const back = await say();
      assert.ok(back.share > 0.6, '切回来应接着命中：' + back.read + '/' + back.total);
      window.measured = ratio();
    `);

    await scenario('前文每轮都变', `
      await start({front: '{{random::' + Array.from({length: 60}, (_, i) => '暗号' + i).join('::') + '}}'});
      await chat(12);
      const calls = claude.calls, writes = calls.filter(call => call.write > 0);
      assert.ok(new Set(calls.map(call => JSON.stringify(call.request.system))).size > 6, '夹具必须让前文每轮不同');
      const sum = spent();
      assert.ok(sum.cost <= sum.plain + calls[0].total, '最多亏掉一次写入：' + sum.cost + ' / ' + sum.plain);
      assert.ok(writes.filter(call => call.write > call.total * 0.4).length <= 2, '不得每轮重复写入');
      window.measured = ratio();
    `);

    await scenario('超限后每轮裁旧消息', `
      await start({context: 7500});
      D.settings.maxTokens = 1000;
      await chat(16);
      const calls = claude.calls, late = calls.slice(-7);
      assert.ok(new Set(late.map(call => JSON.stringify(call.request.messages.slice(0, 5)))).size > 4, '夹具必须在裁剪');
      assert.ok(late.every(call => call.write === 0 && call.read > 0), '裁剪期间不得重复写入，角色设定仍应命中');
      assert.ok(ratio() < 0.6, ratio());
      window.measured = [ratio(), ratio(late)];
    `);

    // Every description is new text, so nothing behind it is ever worth storing.
    await scenario('前文每轮都变，又遇裁剪或反复重来', `
      const {char, session} = await start({context: 7500});
      D.settings.maxTokens = 1000;
      const renew = () => { char.description = '第' + claude.calls.length + '版。' + char.description.replace(/^第\\d+版。/, ''); };
      const extra = () => { const sum = spent(); return (sum.cost - sum.plain) / claude.calls[0].total; };
      for (let i = 0; i < 20; i++) { renew(); await say(); }
      assert.ok(extra() < 1, '裁剪加随机前文，最多亏掉一次写入：' + claude.calls.map(call => call.write));
      const trimmed = extra();
      await start();
      await say();
      for (let i = 0; i < 7; i++) {
        D.characters[0].description = '第' + i + '次。' + D.characters[0].description.replace(/^第\\d+次。/, '');
        const live = getActiveSession('c1');
        assert.strictEqual(await (i % 2 ? regenerateLast() : generateMessageSwipe(live.msgs.length - 1)), true);
      }
      assert.ok(extra() < 1, '反复右滑最多亏掉一次写入：' + claude.calls.map(call => call.write));
      window.measured = [trimmed, extra()];
    `);

    await scenario('手机存储写不进时', `
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
      try {
        await start();
        await chat(5);
        assert.ok(claude.calls.at(-1).share > 0.7, '本次运行内仍记得住：' + claude.calls.map(call => call.write));
      } finally { Storage.prototype.setItem = save; }
      await say();
    `);

    await scenario('隔几小时才聊一句', `
      await start();
      const now = Date.now;
      let hours = 0;
      Date.now = () => now() + hours * 3600000;
      try {
        for (; hours < 16; hours += 2) await say();
        assert.strictEqual(claude.calls.filter(call => call.write > 0).length, 1, '读不到的缓存只付一次写入：' + claude.calls.map(call => call.write));
        await chat(3);
        assert.ok(claude.calls.at(-1).share > 0.7, '接着连聊又会缓存');
      } finally { Date.now = now; }
    `);

    await scenario('思考开与关', `
      await start();
      await chat(3);
      D.settings.reasoningEffort = 'high';
      await chat(4);
      assert.ok(claude.calls.at(-1).request.thinking.type !== 'disabled');
      assert.ok(claude.calls.at(-1).share > 0.6);
      D.settings.reasoningEffort = 'off';
      assert.ok((await say()).read > 0, '关回去应找到先前的缓存');
      window.measured = ratio();
    `);

    await scenario('隔了一小时以上', `
      await start();
      await chat(4);
      const now = Date.now;
      Date.now = () => now() + 2 * 3600000;
      try {
        const late = await say();
        assert.strictEqual(late.read, 0);
        assert.ok(late.write > 0, '过期后重新写入');
        const next = await say();
        assert.ok(next.share > 0.7);
      } finally { Date.now = now; }
      window.measured = ratio();
    `);

    await scenario('中转站拒收缓存字段', `
      const refusals = [
        ['https://named.example.test/v1', 'messages.0.content.0.cache_control: Extra inputs are not permitted'],
        ['https://plain.example.test/v1', '参数错误'],
      ];
      for (const [apiUrl, message] of refusals) {
        await start({apiUrl});
        claude.refuse = request => JSON.stringify(request).includes('cache_control')
          ? new Response(JSON.stringify({error: {message}}), {status: 400}) : null;
        const toasts = [], show = toast;
        toast = (text, kind) => { toasts.push([text, kind]); };
        try { await chat(3); } finally { toast = show; }
        assert.deepStrictEqual(claude.calls.map(call => !!call.refused), [true, false, false, false], '只重发一次，之后不再带');
        assert.deepStrictEqual(claude.calls[1].request, claude.strip(claude.calls[0].request), '除标记外请求一字不变');
        assert.ok(!toasts.some(row => row[1] === 'err'), '用户不该看到报错：' + JSON.stringify(toasts));
      }
      // A refusal the marks did not cause reaches the user as written and is not held against them.
      await start({apiUrl: 'https://broke.example.test/v1'});
      claude.refuse = () => new Response('{"error":{"message":"credit balance is too low"}}', {status: 400});
      $('send_textarea').value = '你在吗';
      assert.strictEqual(await sendMessage(), false);
      assert.strictEqual(claude.calls.length, 2);
      claude.refuse = null;
      assert.ok((await say()).marks > 0, '与标记无关的拒绝之后仍然缓存');
    `);

    await scenario('中转站只收写入钱从不命中', `
      await start({apiUrl: 'https://pool.example.test/v1'});
      claude.forgetful = true;
      await chat(9);
      assert.ok(claude.calls.slice(4).every(call => call.marks === 0), '连续不命中后停止标记：' + claude.calls.map(call => call.marks));
    `);

    await scenario('一次性请求不带标记也不影响主对话', `
      const {session} = await start();
      await chat(3);
      const kept = localStorage.getItem('yeyu_prompt_cache_v1'), count = claude.calls.length;
      await callDeepSeek([{role: 'system', content: '翻译'.repeat(900)}, {role: 'user', content: '海'}], {charId: 'c1', sessionId: 's1', mode: 'new'}, {transient: true, route: 'translation'});
      await callDeepSeek([{role: 'system', content: '脚本'.repeat(900)}, {role: 'user', content: '海'}], {charId: 'c1', sessionId: 's1', mode: 'card-frontend'}, {transient: true, route: 'chat'});
      assert.strictEqual(claude.calls.length, count + 2);
      assert.ok(!JSON.stringify(claude.calls.slice(count).map(call => call.request)).includes('cache_control'));
      assert.strictEqual(localStorage.getItem('yeyu_prompt_cache_v1'), kept);
      assert.ok((await say()).read > 0);
      assert.ok(!localStorage.getItem('yeyu_prompt_cache_v1').includes('海'), '只存指纹，不存文字');
      await flushPendingSave();
      window.keptEntries = claude.entries;
    `);

    const entries = await opened.page.evaluate(() => window.keptEntries);
    await opened.page.reload({waitUntil: 'load'});
    await require('./helpers/app-ready').waitForAppReady(opened.page);
    await opened.page.evaluate(value => { window.keptEntries = value; }, entries);
    await scenario('重启应用后接着命中', `
      D.currentCharId = 'c1';
      await ensureChatBoxes('c1');
      claude.entries = window.keptEntries;
      setGenerationState('idle');
      renderChat();
      const call = await say();
      assert.ok(call.share > 0.6, '重启后应接着命中：' + call.read + '/' + call.total);
    `);

    await scenario('关键词前的固定设定', `
      // Observe the actual conversion on both sides of the cache planner. Only adjacent splits
      // inside the same system part are allowed; the messages and all other fields must match.
      const mark = AnthropicPromptCache.mark;
      AnthropicPromptCache.mark = (route, wire, request) => {
        const before = claude.strip(wire);
        const plan = mark(route, wire, request);
        const after = claude.strip(wire), pieces = after.system.slice();
        after.system = before.system.map(original => {
          let text = '';
          do {
            const piece = pieces.shift();
            assert.strictEqual(piece.type, 'text');
            text += piece.text;
          } while (text.length < original.text.length);
          return {type: 'text', text};
        });
        assert.strictEqual(pieces.length, 0);
        assert.deepStrictEqual(after, before, '正文、空白、角色或顺序有变');
        return plan;
      };
      const fixed = '海图与潮汐的说明。';
      const entry = (order, content, key) => normalizeWBEntry({id: 'book-' + order, order, content,
        keys: key ? [key] : [], constant: !key, enabled: true, position: 'before_char', scanDepth: 2, excludeRecursion: true});
      const ask = async text => {
        $('send_textarea').value = text + '，后来又怎么样了？' + '波浪拍打礁石。'.repeat(18);
        assert.strictEqual(await sendMessage(), true);
        return claude.calls.at(-1);
      };
      const system = call => call.request.system.map(part => part.text).join('');
      try {
        for (const at of [0, 350, 700]) {
          const {char, session} = await start({context: at === 700 ? 8500 : 0});
          char.description = '看守灯塔的人。';
          if (at === 700) D.settings.maxTokens = 1000;
          const entries = [entry(30, '风铃的来历。'.repeat(120), '风铃'), entry(40, '船锚的故事。'.repeat(70), '船锚')];
          if (at) entries.push(entry(10, fixed.repeat(at)));
          if (at < 700) entries.push(entry(50, fixed.repeat(700 - at)));
          D.worldBook.categories = [{id: 'book', name: '海图', settings: null, boundCharIds: [char.id], entries}];
          D.worldBook.token_budget = 0;
          const first = await ask('风铃');
          const end = system(first).indexOf('风铃的来历');
          assert.ok(end >= fixed.length * at && system(first).includes(fixed.repeat(at) + (at ? '\\n' : '') + '风铃的来历'));
          const prefix = claude.tokens(system(first).slice(0, end - (at ? 1 : 0)));
          for (const message of ['有船', '船锚', '风铃', '有船', '风铃', '船锚', '风铃船锚', '有船', '船锚', '风铃', '有船']) {
            const call = await ask(message);
            assert.strictEqual(system(call).includes('风铃的来历'), message.includes('风铃'));
            assert.strictEqual(system(call).includes('船锚的故事'), message.includes('船锚'));
            if (at) assert.ok(call.read >= prefix, '关键词之前的固定设定仍应命中：' + call.read + '/' + prefix);
          }
          if (!at) assert.ok(claude.calls[1].read <= prefix + 5, '不能把变化之后的文字算成命中');
          assert.ok(claude.calls.slice(1).every(call => call.write === 0), '设定交替时不重复写入');
          if (at !== 700) continue;
          assert.ok(claude.calls.at(-1).request.messages.length < session.msgs.length, '夹具必须在裁剪');
          assert.strictEqual(await regenerateLast(), true);
          assert.strictEqual(await generateMessageSwipe(session.msgs.length - 1), true);
          assert.ok(claude.calls.slice(-2).every(call => call.read >= prefix && !call.write));
          D.settings.reasoningEffort = 'high';
          assert.strictEqual((await ask('船锚')).read, 0);
          assert.ok((await ask('有船')).read >= prefix);
          D.settings.reasoningEffort = 'off';
          assert.ok((await ask('风铃')).read >= prefix);
          assert.ok(!localStorage.getItem('yeyu_prompt_cache_v1').includes(fixed));
          await flushPendingSave();
          window.keptEntries = claude.entries;
          window.minRead = prefix;
        }
      } finally { AnthropicPromptCache.mark = mark; }
    `);

    const book = await opened.page.evaluate(() => ({entries: window.keptEntries, min: window.minRead}));
    await opened.page.reload({waitUntil: 'load'});
    await require('./helpers/app-ready').waitForAppReady(opened.page);
    await opened.page.evaluate(value => { window.bookCache = value; }, book);
    await scenario('重启后关键词消失', `
      D.currentCharId = 'c1';
      await ensureChatBoxes('c1');
      claude.entries = window.bookCache.entries;
      setGenerationState('idle');
      renderChat();
      const call = await say();
      assert.ok(call.request.system.some(part => part.text.includes('海图与潮汐的说明。')));
      assert.ok(!call.request.system.some(part => part.text.includes('风铃的来历')));
      assert.ok(call.read >= window.bookCache.min && !call.write, '重启后接着读固定设定，不再付写入');
    `);

    await scenario('从多行设定中找出断点，长缓存仍在使用时短缓存过期', `
      const route = {apiUrl: 'https://lore.example.test/v1', model: 'claude-opus-4-6'};
      const fixed = Array.from({length: 45}, (_, i) => i + '潮声'.repeat(45)).join('\\r\\n \\n');
      const probe = (conversation, text, kind = 'turn') => {
        const wire = {model: route.model, system: [{type: 'text', text}],
          messages: [{role: 'user', content: [{type: 'text', text: '你好。'}]}]};
        const plan = AnthropicPromptCache.mark(route, wire, {conversation, kind});
        assert.strictEqual(wire.system.map(part => part.text).join(''), text);
        assert.ok(wire.system.length <= 3, '只在实际需要的地方分块');
        const bill = claude.serve(wire);
        plan.accepted();
        plan.served({cache_read_input_tokens: bill.read, cache_creation_input_tokens: bill.write});
        return bill;
      };
      for (let i = 0; i < 8; i++) {
        // The longest line changes each time. Only an observed, shorter break can keep the fixed text.
        const bill = probe('varying', fixed + '\\n' + '波浪'.repeat(2500) + i);
        if (i > 1) assert.ok(bill.read >= claude.tokens(fixed) && !bill.write);
      }
      // A shorter break learned on turn two must not split the longer stored version on turn three.
      for (let i = 0; i < 8; i++) {
        const bill = probe('alternating', '前'.repeat(1800) + (i % 2 ? '' : '\\n风铃') + '\\n' + '后'.repeat(15000));
        if (i > 1) assert.ok(bill.read >= (i % 2 ? 1260 : 11760) && !bill.write, '应按匹配到的最长缓存恢复分块');
        assert.strictEqual(probe('continue', i + fixed, 'other').write, 0, '续写与代拟只读已有缓存');
      }
      const now = Date.now;
      try {
        for (let minute = 0; minute <= 80; minute += 10) {
          Date.now = () => now() + minute * 60000;
          const bill = probe('stable', '灯塔'.repeat(2500) + '\\n风铃。');
          if (minute) assert.ok(bill.read >= 3500 && !bill.write, '已读长缓存不能因旧断点过期而重写');
        }
      } finally { Date.now = now; }
    `);
    console.log(JSON.stringify(report));
  } finally {
    await opened.close();
  }
})().catch(error => {
  console.error((error && error.stack) || error);
  process.exitCode = 1;
});
