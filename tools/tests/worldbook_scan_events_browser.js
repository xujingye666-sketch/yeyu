'use strict';

// The three world book scan events as SillyTavern has them: when they fire, what they carry, that the scan waits for
// every listener and goes on with what they changed, that a preview shows what is sent, and that a script which
// generates inside a listener, as MVU's second model does, gets entries of its own.
const {openStreamPage} = require('./helpers/stream-page');

const script = `
  const seen = parent.scanSeen, plan = parent.scanPlan, types = SillyTavern.eventTypes, on = (name, listener) => eventOn(name, listener);
  let updating = false;
  const names = lore => lore.map(entry => entry.comment);
  on(types.WORLDINFO_ENTRIES_LOADED, async lore => {
    if (plan.slow) await new Promise(resolve => setTimeout(resolve, plan.slow));
    seen.push(['loaded', Object.fromEntries(Object.entries(lore).map(([key, list]) => [key, names(list)]))]);
    if (plan.deep) lore.globalLore.forEach(entry => { entry.extensions.custom = Object.assign(entry.extensions.custom || {}, {mark: '改'}); entry.key.push('改'); });
    if (plan.clear) Object.values(lore).forEach(list => list.splice(0));
    if (plan.mvu) for (const list of Object.values(lore))
      for (let at = list.length - 1; at >= 0; at--)
        if ((updating ? /\\[mvu_plot\\]/ : /\\[mvu_update\\]/).test(list[at].comment)) list.splice(at, 1);
    if (plan.edit) {
      const hill = lore.globalLore.find(entry => entry.comment === '山');
      hill.content = '改过的山';
      hill.key = ['/灯.?塔/'];
      lore.chatLore.push({uid: 900, world: '脚本书', key: [], keysecondary: [], comment: '新增', content: '脚本加的条目', constant: true, order: 1, position: 0});
    }
    if (plan.nested && !updating) {
      updating = true;
      try { seen.push(['nested', await TavernHelper.generate({user_input: '更新变量', should_silence: true})]); } finally { updating = false; }
    }
  });
  on(types.WORLDINFO_ENTRIES_LOADED, () => { if (plan.fail) throw new Error('监听器坏了'); });
  on(types.WORLDINFO_SCAN_DONE, async args => {
    seen.push(['scan', args.state.current, args.state.next, args.state.loopCount, names(args.new.all), names([...args.activated.entries.values()])]);
    if (plan.drop && (plan.endless || !args.state.next)) for (const [key, entry] of args.activated.entries) if (entry.comment === plan.drop) args.activated.entries.delete(key);
    if (plan.stopScan) args.state.next = 0;
    if (plan.deep) args.sortedEntries.forEach(entry => { if (entry.extensions.custom) entry.extensions.custom.mark = '又改'; });
    if (plan.again && args.state.loopCount === 1) {
      args.sortedEntries.find(entry => entry.comment === '关着').disable = false;
      args.state.next = 2;
    }
  });
  on(types.WORLD_INFO_ACTIVATED, entries => seen.push(['activated', names(entries), entries.map(entry => entry.content)]));
`;

(async () => {
  const {scenario, close} = await openStreamPage({viewport: {width: 412, height: 900}});
  try {
    await scenario('事件', `
      window.scanSeen = [];
      window.scanPlan = {};
      const {char, session} = await reset({visible: true});
      setGenerationState('idle');
      const book = (id, name, entries, more) => ({id, name, entries: entries.map(entry => normalizeWBEntry({position: 0, order: 100, ...entry})), ...more});
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false, streamOutput: false});
      D.worldBook.categories = [
        book('g', '全局书', [
          {uid: 1, comment: '塔', key: ['灯塔'], content: '塔的设定，靠近{{user}}的港口', order: 90},
          {uid: 2, comment: '港口', key: ['港口'], content: '港口的设定', order: 80},
          {uid: 3, comment: '山', key: ['山路'], content: '山的设定', order: 70},
          {uid: 4, comment: '关着', key: ['灯塔'], content: '关着的设定', order: 60, disable: true},
          {uid: 5, comment: '[mvu_plot]剧情', constant: true, content: '剧情条目'},
          {uid: 6, comment: '[mvu_update]规则', constant: true, content: '变量条目'},
        ]),
        book('c', '角色书', [{uid: 1, comment: '人', constant: true, content: '人的设定'}], {boundCharIds: ['c1']}),
      ];
      D.worldBook.globalCategoryIds = ['g'];
      D.worldBook.recursive = true;
      char.scriptsEnabled = true;
      session.greetingChosen = session.creatorNotesSeen = true;
      const requests = [], library = async () => {
        char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [
          {id: 'scan', name: '扫描', type: 'script', enabled: true, content: ${JSON.stringify(script)}}]}};
        syncCardScriptLibrary(char);
        for (let wait = 0; wait < 400 && !(_cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready'); wait++) await new Promise(r => setTimeout(r, 25));
        assert.strictEqual(_cardScriptLibraryLive.state, 'ready');
      };
      window.fetch = async (url, init) => {
        requests.push(JSON.parse(init.body).messages.map(row => row.content).join('\\n'));
        return new Response(JSON.stringify({choices: [{message: {content: '回复' + requests.length}, finish_reason: 'stop'}]}), {headers: {'content-type': 'application/json'}});
      };
      const lines = text => ['塔的设定', '港口的设定', '山的设定', '改过的山', '关着的设定', '剧情条目', '变量条目', '人的设定', '脚本加的条目'].filter(part => text.includes(part));
      const send = async (text, next) => {
        Object.keys(scanPlan).forEach(key => delete scanPlan[key]);
        Object.assign(scanPlan, next);
        scanSeen.length = requests.length = 0;
        session.msgs = [];
        assert.strictEqual(await doSendMessage(text), true);
        return {sent: requests.map(lines), seen: scanSeen.slice()};
      };
      const all = ['塔的设定', '港口的设定', '剧情条目', '变量条目', '人的设定'];

      // Without a listener the build answers at once, and with listeners that change nothing the prompt is the same.
      let result = await send('走向灯塔');
      const plain = requests[0];
      assert.deepStrictEqual([result.sent, result.seen], [[all], []]);
      const built = buildMessages(char, session.msgs, session, {});
      assert.ok(Array.isArray(built.messages), '没有监听器时提示词仍同步得出');
      await library();
      result = await send('走向灯塔');
      assert.strictEqual(requests[0], plain, '监听器不改动时提示词逐字一致');
      assert.deepStrictEqual(result.seen, [
        ['loaded', {globalLore: ['塔', '港口', '山', '关着', '[mvu_plot]剧情', '[mvu_update]规则'], characterLore: ['人'], chatLore: [], personaLore: []}],
        ['scan', 1, 2, 1, ['人', '[mvu_plot]剧情', '[mvu_update]规则', '塔'], ['人', '[mvu_plot]剧情', '[mvu_update]规则', '塔']],
        ['scan', 2, 2, 2, ['港口'], ['人', '[mvu_plot]剧情', '[mvu_update]规则', '塔', '港口']],
        ['scan', 2, 0, 3, [], ['人', '[mvu_plot]剧情', '[mvu_update]规则', '塔', '港口']],
        ['activated', ['人', '[mvu_plot]剧情', '[mvu_update]规则', '塔', '港口'],
          ['人的设定', '剧情条目', '变量条目', '塔的设定，靠近' + displayName('user') + '的港口', '港口的设定']],
      ]);

      // What a listener changes in the lists counts: content, a regex key only the Worker can answer, an entry of its own.
      const stored = JSON.stringify(D.worldBook.categories);
      result = await send('走向灯塔', {edit: true, slow: 30});
      assert.deepStrictEqual(result.sent, [['塔的设定', '港口的设定', '改过的山', '剧情条目', '变量条目', '人的设定', '脚本加的条目']]);
      assert.strictEqual(JSON.stringify(D.worldBook.categories), stored, '改动只在这一次扫描里');

      // What it writes deep inside an entry stays out of the library too.
      D.worldBook.categories[0].entries[0].extensions = {custom: {mark: '原样'}};
      const deep = JSON.stringify(D.worldBook.categories);
      await send('走向灯塔', {deep: true});
      assert.strictEqual(JSON.stringify(D.worldBook.categories), deep);

      // An entry left out of one scan keeps its timers for the next.
      const ruled = D.worldBook.categories[0].entries[5];
      ruled.sticky = 5;
      await send('走向灯塔', {mvu: false});
      const timers = () => Object.keys((session.worldBookRuntime || {}).sticky || {}).length;
      const before = timers();
      assert.ok(before > 0, '持续激活已记下');
      Object.assign(scanPlan, {mvu: true});
      await doSendMessage('再走');
      assert.strictEqual(timers(), before, '暂时排除的条目保留计时');
      delete ruled.sticky;

      // No entries at all, in the library or left by a listener.
      assert.deepStrictEqual((await send('走向灯塔', {clear: true})).sent, [[]]);
      const books = D.worldBook.categories;
      D.worldBook.categories = [];
      assert.deepStrictEqual((await send('走向灯塔')).sent, [[]]);
      D.worldBook.categories = books;

      // The preview shows what the send that follows it sends, and tells no script that anything was activated.
      Object.assign(scanPlan, {edit: true});
      scanSeen.length = requests.length = 0;
      const preview = await assembleGenerationPrompt(char, session, session.msgs.slice(0, 1),
        bindGenerationTargetOwnership({charId: 'c1', sessionId: 's1', mode: 'regenerate', messageIndex: 1, messageSeq: session.msgs[1].seq}, session), {preview: true, interactive: true});
      assert.strictEqual(scanSeen.some(row => row[0] === 'activated'), false);
      assert.strictEqual(await regenerateLast(), true);
      assert.strictEqual(requests[0], preview.messages.map(row => row.content).join('\\n'), '预览与实发一致');

      // During the loops: an activated entry taken out, the scan ended early, or kept going over a changed entry.
      assert.deepStrictEqual((await send('走向灯塔', {drop: '塔'})).sent, [['港口的设定', '剧情条目', '变量条目', '人的设定']]);
      assert.deepStrictEqual((await send('走向灯塔', {stopScan: true})).sent, [['塔的设定', '剧情条目', '变量条目', '人的设定']]);
      assert.deepStrictEqual((await send('走向灯塔', {again: true})).sent, [['塔的设定', '港口的设定', '关着的设定', '剧情条目', '变量条目', '人的设定']]);

      // A listener that fails is reported; the send and the other listeners go on.
      assert.deepStrictEqual((await send('走向灯塔', {fail: true})).sent, [all]);

      // MVU's way: the story's request and the one that updates variables each leave the other's entries out, and the
      // second is made from inside a listener of the first.
      result = await send('走向灯塔', {mvu: true, nested: true});
      assert.deepStrictEqual(result.sent.map(sent => sent.filter(part => part.endsWith('条目'))), [['变量条目'], ['剧情条目']]);
      assert.ok(requests[1].includes('走向灯塔') && !requests[1].includes('更新变量'), '嵌套生成不影响等着它的那一次');
      assert.deepStrictEqual(result.seen.find(row => row[0] === 'nested'), ['nested', '回复1']);

      // Stopping ends the send at once, whether a listener takes its time or keeps the scan going for ever.
      for (const next of [{slow: 60000}, {drop: '塔', endless: true}]) {
        Object.assign(scanPlan, {mvu: false, nested: false, slow: 0}, next);
        requests.length = 0;
        session.msgs = [];
        const sending = doSendMessage('走向灯塔');
        while (_generationState === 'idle') await wait(10);
        await wait(150);
        const from = performance.now();
        stopGeneration();
        await sending;
        assert.ok(performance.now() - from < 1000 && _generationState === 'idle' && !requests.length, '停止键立刻有效：' + JSON.stringify(next));
      }
    `);
    console.log('world book scan events: order, payload, changes, preview parity, nested generation, failure and stop');
  } finally {
    await close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
