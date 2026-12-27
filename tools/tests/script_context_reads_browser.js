'use strict';

// Card scripts call getContext() at every event, so taking one must not copy any card or preset; the card a script
// then reads is complete, current, its own to change, and costs nothing for the other characters. Counted by reads,
// not by time.
const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');

(async () => {
  const {page, scenario, close} = await openStreamPage();
  try {
    await scenario('准备', `
      const {char, session} = await reset({visible: false});
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
      char.scriptsEnabled = true;
      char.extensions = {yeyu: {componentImportMode: 'full'}, tavern_helper: {scripts: [{id: 'n', name: '读取', type: 'script', enabled: true, content: 'window.started = true;'}]}};
      session.greetingChosen = true;
      session.msgs = [{role: 'user', seq: 1, content: '第一句', time: 1}, {role: 'assistant', seq: 2, content: '回复', time: 2}];
      session.nextMessageSeq = 3;
      const other = parseCard({spec: 'chara_card_v3', spec_version: '3.0', name: '另一张卡', extra_top: {kept: [1]}, data: {
        name: '另一张卡', description: '旧描述', first_mes: '开场', extra_data: {kept: true},
        character_book: {entries: [{id: 1, keys: ['钥匙'], content: '世界书正文'}]},
        extensions: {custom: {nested: ['原值']}, regex_scripts: [{id: 'r', scriptName: '规则', findRegex: '/a/g', replaceString: 'b', placement: [2], disabled: false}]},
      }});
      other.id = 'other';
      D.characters = [char, other];
      D.currentCharId = 'c1';
      setGenerationState('idle');
      await saveData(['meta', 'characters', 'sessions']);
      renderChat();
    `);
    await page.waitForFunction(() => _cardScriptLibraryLive?.state === 'ready', null, {timeout: 10000});
    const result = await page.evaluate(() => {
      const reads = {own: 0, other: 0, preset: 0}, [char, other] = D.characters,
        st = _cardScriptLibraryLive.frame.contentWindow.SillyTavern,
        watch = (owner, key, name) => {
          let value = owner[key];
          Object.defineProperty(owner, key, {enumerable: true, configurable: true, get: () => { reads[name]++; return value; }, set: next => { value = next; }});
        },
        taken = () => { const now = {...reads}; reads.own = reads.other = reads.preset = 0; return now; },
        out = {};
      ['extensions', 'importMeta', 'regexScripts', 'character_book'].forEach(key => { watch(char, key, 'own'); watch(other, key, 'other'); });
      D.settings.chatCompletionPresetInUse = {prompts: [{identifier: 'main', content: '主提示'}], prompt_order: []};
      watch(D.settings.chatCompletionPresetInUse, 'prompts', 'preset');

      const before = st.getContext();
      for (let i = 0; i < 20; i++) st.getContext();
      out.light = [before.characters.length, before.characterId, before.chatId, before.chat.map(row => row.mes), before.name2, typeof before.maxContext, Array.isArray(before.worldNames)];
      out.contextReads = taken();
      out.names = before.characters.map(row => [row.name, row.avatar, row.description]);
      const entry = before.characters[1], body = entry.data;
      out.sameEntry = before.characters[1] === entry && entry.data === body;
      out.nameKeys = Object.keys(before.characters[1]);

      taken();
      const data = before.characters[1].data;
      out.ownReadsForOther = taken().own;
      out.data = structuredClone([data.character_book.entries[0].content, data.extra_data, data.extensions.custom, data.extensions.regex_scripts.map(row => row.scriptName)]);
      out.top = structuredClone([before.characters[1].spec, before.characters[1].extra_top]);
      out.json = JSON.parse(JSON.stringify(before.characters[1]));
      out.spread = Object.keys({...before}).join() === Object.keys(before).join() && Object.keys(before).join() === Object.keys(st.getContext()).join();

      // What a script changes stays with that script.
      data.extensions.custom.nested.push('脚本改动');
      data.character_book.entries[0].content = '脚本改动';
      before.characters[1].name = '脚本改名';
      before.characters[1].extra_top.kept.push(2);
      before.characters.pop();
      const again = st.getContext();
      out.isolated = [again.characters.length, again.characters[1].name, again.characters[1].data.extensions.custom.nested, again.characters[1].data.character_book.entries[0].content, again.characters[1].extra_top, other.extensions.custom.nested, st.characters[1].name];

      // Copying an entry nothing was read from yet gives all of it, in the same order.
      const plain = JSON.parse(JSON.stringify(st.getContext().characters[1]));
      out.copies = [structuredClone(st.getContext().characters[1]), {...st.getContext().characters[1]}, Object.assign({}, st.getContext().characters[1])]
        .map(copy => JSON.stringify(copy) === JSON.stringify(plain));
      out.keys = Object.keys(plain);

      // A new reading has the new values.
      other.description = '新描述';
      other.extensions = {custom: {nested: ['新值']}};
      out.fresh = [st.characters[1].description, st.getContext().characters[1].data.extensions.custom.nested];
      return out;
    });
    assert.deepStrictEqual(result.contextReads, {own: 0, other: 0, preset: 0}, 'taking a context and its light fields reads no card or preset body');
    assert.deepStrictEqual(result.light.slice(0, 2), [2, 0]);
    assert.deepStrictEqual(result.light[3], ['第一句', '回复']);
    assert.deepStrictEqual(result.light.slice(5), ['number', true]);
    assert.deepStrictEqual(result.names[1], ['另一张卡', 'other', '旧描述'], 'the plain texts of every character are there');
    assert.strictEqual(result.sameEntry, true, 'one context hands out the same objects each time');
    assert.deepStrictEqual(result.copies, [true, true, true]);
    assert.deepStrictEqual(result.keys, result.nameKeys);
    assert.deepStrictEqual(result.keys, ['spec', 'spec_version', 'name', 'extra_top', 'data', 'avatar', 'description', 'first_mes', 'personality', 'scenario', 'mes_example', 'creatorcomment', 'chat']);
    assert.strictEqual(result.ownReadsForOther, 0, 'reading one card does not touch the others');
    assert.deepStrictEqual(result.data, ['世界书正文', {kept: true}, {nested: ['原值']}, ['规则']]);
    assert.deepStrictEqual(result.top, ['chara_card_v3', {kept: [1]}]);
    assert.deepStrictEqual([result.json.data.extensions.custom, result.json.data.description, result.json.extra_top], [{nested: ['原值']}, '旧描述', {kept: [1]}]);
    assert.strictEqual(result.spread, true, 'the fields and their order are the same every time');
    assert.deepStrictEqual(result.isolated, [2, '另一张卡', ['原值'], '世界书正文', {kept: [1]}, ['原值'], '另一张卡'], 'changes stay with the script');
    assert.deepStrictEqual(result.fresh, ['新描述', ['新值']]);

    // The context taken before a switch keeps naming the old chat, which is how scripts notice the switch. Its message
    // list is the one list there is, as in SillyTavern, and holds the chat that is open.
    const switched = await page.evaluate(async () => {
      const st = () => _cardScriptLibraryLive.frame.contentWindow.SillyTavern, before = st().getContext(), chat = before.chat;
      const session = createBlankSession('另一段对话', 'second');
      session.greetingChosen = true;
      session.msgs = [{role: 'user', seq: 1, content: '另一段', time: 1}];
      session.nextMessageSeq = 2;
      getSessions(getChar().id).sessions.push(session);
      await switchSession('second');
      await cardScriptLibraryAwaitReady(_cardScriptLibraryLive);
      const after = st().getContext();
      return {ids: [before.chatId === after.chatId, after.chatId], chats: [chat[0].mes, after.chat[0].mes], cards: before.characters[1].data.name};
    });
    assert.deepStrictEqual(switched, {ids: [false, 'second'], chats: ['另一段', '另一段'], cards: '另一张卡'});
  } finally {
    await close();
  }
  console.log('taking a script context copies no card; reading one copies that card alone');
})().catch(error => {
  console.error(error.stack || error);
  process.exit(1);
});
