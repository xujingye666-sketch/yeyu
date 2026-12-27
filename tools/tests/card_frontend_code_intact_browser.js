'use strict';

// A card interface runs the code its display regex or greeting wrote, character for character, while the reply
// streams, once it is saved and after the app reopens. The clean-up meant for prose only touches the text around it.
const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');
const {waitForAppReady} = require('./helpers/app-ready');

// A weather bar whose script holds everything the prose rules look for, and reports what it computed.
const weatherPage = `<html><body><p id="weather"></p><note>页内备注</note>
<!-- 页内注释 -->
<script>
const comments = /<!--[\\s\\S]*?(?:-->|$)/g;
const update = '<UpdateVariable>'.length;
const think = '<think>雨</think>晴'.replace(/<think>[\\s\\S]*?<\\/think>/g, '');
const user = '晴', char = '雨';
const row = {user}, other = { char };
const text = \`一



二\`;
const list = '【剧情目标】';
document.getElementById('weather').textContent = [
  'a<!--b-->c'.replace(comments, ''), update, think, row.user, other.char, text.length, list.length,
  document.querySelector('note').textContent, document.body.innerHTML.includes('<!-- 页内注释 -->'),
].join('|');
</script></body></html>`;
const expected = 'ac|16|晴|晴|雨|6|6|页内备注|true';
const forms = {
  '反引号代码块': '```html\n' + weatherPage + '\n```',
  '波浪线代码块': '~~~html\n' + weatherPage + '\n~~~',
  '直接写网页': weatherPage,
};
const prose = '开头 {{user}}<!-- 作者注释 --><note>作者备注</note>\n[天气]\n中段<think>泄漏思考</think>\n' +
  '<UpdateVariable>_.set("天气", 1);</UpdateVariable>\n结尾';

(async () => {
  const {page, scenario, close} = await openStreamPage();
  // What the reader sees: the text with the interface as one sign, its code, and what it computed. Read in one
  // step, because the frame is rebuilt once when the reply commits.
  const shown = label => page.waitForFunction(selector => {
    const slot = document.querySelector(selector), holder = slot && slot.querySelector('.yeyu-card-frontend'),
      frame = holder && holder.querySelector('iframe.yeyu-card-frontend-frame'),
      node = frame && frame.contentDocument && frame.contentDocument.getElementById('weather');
    if (!node || !node.textContent) return null;
    const copy = slot.cloneNode(true);
    copy.querySelectorAll('.yeyu-card-frontend').forEach(part => part.replaceWith('◆'));
    return {
      body: copy.textContent.replace(/\s+/g, ''),
      code: _cardFrontendSource.get(holder.dataset.frontendKey).html,
      frame: node.textContent,
    };
  }, '#chat .msg.char[data-msg-seq="2"] .mes_text', {timeout: 10000})
    .then(handle => handle.jsonValue(), error => { error.message = label + '：界面没有运行 ' + error.message; throw error; });
  try {
    for (const [name, replacement] of Object.entries(forms)) {
      await page.evaluate(value => { window.__case = value; }, {replacement, prose});
      await scenario(name, `
        const {char, session} = await reset({visible: true});
        D.personas = [{id: 'p1', name: '测试用户', desc: ''}];
        D.activePersonaId = 'p1';
        Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
        char.regexScripts = [normalizeRegexScriptRecord({id: 'weather', scriptName: '天气栏', findRegex: '/\\\\[天气\\\\]/g', replaceString: __case.replacement, placement: [2], markdownOnly: true})];
        invalidateRegexScriptRuntimeCache();
        session.msgs.push({role: 'assistant', content: '旧回复', swipes: ['旧回复'], swipeId: 0, time: 2, seq: 2});
        session.nextMessageSeq = 3;
        renderChat();
        const slot = () => document.querySelector('#chat [data-msg-seq="2"] .mes_text');
        const run = async steps => {
          window.fetch = async () => body(steps);
          setGenerationState('idle');
          assert.strictEqual(await regenerateLast(), true);
        };
        // The model writes a page itself: until it is whole the reader sees no code.
        let partial = null;
        await run([
          chunk('预告\\n\\n' + __case.replacement.slice(0, __case.replacement.indexOf('const user'))), {delay: 500},
          () => { partial = {text: slot().textContent, waiting: !!slot().querySelector('.yeyu-card-frontend-streaming[data-label="界面生成中…"]')}; },
          chunk(__case.replacement.slice(__case.replacement.indexOf('const user'))), done,
        ]);
        assert.ok(partial.waiting && partial.text.trim() === '预告', '未写完的界面只显示占位，占位不算正文：' + JSON.stringify(partial));
        window.__running = run([
          chunk(__case.prose), {delay: 2500}, done,
        ]);
      `);
      await page.waitForFunction(() => /中段/.test(document.querySelector('#chat [data-msg-seq="2"] .mes_text').textContent));
      const expectedView = {body: '开头{{user}}作者备注◆中段_.set("天气",1);结尾', code: weatherPage, frame: expected};
      assert.deepStrictEqual(await shown(name + '·流式'), expectedView, name + '：流式过程');
      assert.strictEqual(await page.evaluate(() => _generationState === 'idle'), false, name + '：流式检查必须发生在回复完成之前');
      await page.evaluate(async () => { await window.__running; });
      assert.deepStrictEqual(await shown(name + '·完成'), expectedView, name + '：回复完成');
      const stored = await page.evaluate(async () => {
        await saveData('all'); await flushPendingSave();
        const message = getActiveSession('c1').msgs[1], hits = word => chatSearchResults(getChar(), getActiveSession('c1').msgs, word).length;
        return {content: message.content, reasoning: message.reasoning || '', hits: [hits('结尾'), hits('作者注释'), hits('作者备注'), hits('const'), hits('set("天气"')]};
      });
      assert.deepStrictEqual(stored, {content: prose, reasoning: '泄漏思考', hits: [1, 0, 1, 0, 1]}, name + '：原文不变，搜索只命中看得到的文字');
      await page.reload({waitUntil: 'load'});
      await waitForAppReady(page);
      await page.evaluate(() => { switchAppPage('chat'); renderChat(); });
      assert.deepStrictEqual(await shown(name + '·重开'), expectedView, name + '：重新打开');
    }

    // Two pages with a hidden note between them stay two, and a page that broke off inside a script goes on as code.
    await page.evaluate(value => { window.__page = value; }, weatherPage);
    await scenario('多段与续写', `
      const {session} = await reset({visible: true});
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false, showThinking: true});
      const row = () => document.querySelector('#chat [data-msg-seq="2"]');
      const codes = () => Array.from(row().querySelectorAll('.yeyu-card-frontend[data-frontend-key]'), node => _cardFrontendSource.get(node.dataset.frontendKey).html);
      const weather = value => '<div><script>const weather = "' + value + '";</' + 'script></div>';
      const run = async (entry, steps) => {
        window.fetch = async () => body(steps);
        setGenerationState('idle');
        assert.strictEqual(await entry(), true);
      };
      const put = (content, extra) => {
        session.msgs = [session.msgs[0], {role: 'assistant', content, swipes: [content], swipeId: 0, time: 2, seq: 2, ...extra}];
        session.nextMessageSeq = 3;
        renderChat();
      };
      put(weather('晴') + '\\n中段<think>夹带思考</think>\\n' + weather('雨') + '<!-- 注释 -->');
      assert.deepStrictEqual(codes(), [weather('晴'), weather('雨')], '夹着隐藏内容的两段界面各自独立、逐字不变');
      assert.ok(!/注释|夹带思考/.test(row().querySelector('.mes_text').textContent), '隐藏内容照旧不显示');

      // Adjacent <script> after </html> stays in the same frontend run so it can access DOM inside <html>,
      // while a bare prose wrapper like <note> adjacent to a fragment frontend stays outside as searchable prose.
      const htmlPlusScript = '<html><body><div id="box"></div></body></html><script>document.getElementById("box").textContent="ok";</' + 'script>';
      put(htmlPlusScript);
      assert.deepStrictEqual(codes(), [htmlPlusScript], '紧邻 </html> 的 <script> 仍归同一前端执行段');
      const twoHtml = '<html><body><script>1</' + 'script></body></html><html><body><script>2</' + 'script></body></html>';
      put(twoHtml);
      assert.deepStrictEqual(codes(), ['<html><body><script>1</' + 'script></body></html>', '<html><body><script>2</' + 'script></body></html>'], '连续两个完整 <html> 文档保持各自独立执行段');
      const htmlPlusProse = '<html><body><script>1</' + 'script></body></html><p>story</p>';
      put(htmlPlusProse);
      assert.deepStrictEqual(codes(), ['<html><body><script>1</' + 'script></body></html>'], '紧邻 </html> 的普通 <p> 不被吞入前端');
      assert.ok(row().querySelector('.mes_text').textContent.includes('story'), '紧邻 </html> 的普通 <p> 留在正文中显示');
      const notePlusFrag = '<note>纸条</note><div id="box"></div><script>window.__frag=1;</' + 'script>';
      put(notePlusFrag);
      assert.deepStrictEqual(codes(), ['<div id="box"></div><script>window.__frag=1;</' + 'script>'], '紧邻片段式前端的 <note> 不被吞入前端');
      assert.ok(row().querySelector('.mes_text').textContent.includes('纸条'), '<note> 里的字留在正文中显示');
      const noteHits = await chatSearchResults(getChar(), session.msgs, '纸条');
      assert.strictEqual(noteHits.length, 1, '紧邻片段式前端的 <note> 可被搜索命中');

      const fence = String.fromCharCode(96).repeat(3);
      for (const [open, close] of [[fence + 'html\\n', '\\n' + fence], ['~~~html\\n', '\\n~~~'], ['', '']]) {
        const head = '<html><body><script>\\nconst a = "晴。', rest = '<think>雨</think>{user}";\\n\\n\\n</' + 'script></body></html>';
        put('正文\\n\\n' + open + head, {generationMeta: {incomplete: true, interruptionReason: 'network'}});
        let streamed = null, thinking = '';
        await run(continueGeneration, [chunk(rest + close), {delay: 600}, () => { streamed = codes(); thinking = row().querySelector('.stream-reasoning-slot').textContent; }, chunk('\\n结尾'), done]);
        assert.deepStrictEqual(streamed, [head + rest], '续写补完的界面在流式中逐字拼接：' + open);
        assert.deepStrictEqual(codes(), [head + rest], '续写补完的界面在完成后逐字拼接：' + open);
        assert.deepStrictEqual([thinking, session.msgs[1].reasoning || ''], ['', ''], '代码里的标签不算思考：' + open);
        assert.strictEqual(session.msgs[1].content, '正文\\n\\n' + open + head + rest + close + '\\n结尾', '原文原样拼接');
      }

      // A brand-new reply, not only a rewritten one.
      session.msgs = [session.msgs[0]];
      session.nextMessageSeq = 2;
      renderChat();
      $('send_textarea').value = '天气怎么样';
      window.fetch = async () => body([chunk('正文\\n' + __page), done]);
      setGenerationState('idle');
      await sendMessage();
      for (let i = 0; i < 200 && !(_generationState === 'idle' && session.msgs[session.msgs.length - 1].role === 'assistant'); i++) await wait(50);
      const reply = session.msgs[session.msgs.length - 1];
      assert.strictEqual(reply.role, 'assistant');
      const frame = document.querySelector('#chat [data-msg-seq="' + reply.seq + '"] .yeyu-card-frontend[data-frontend-key]');
      assert.strictEqual(_cardFrontendSource.get(frame.dataset.frontendKey).html, __page, '新回复里的界面逐字不变');
    `);
  } finally {
    await close();
  }
})().catch(error => { console.error(error && error.stack || error); process.exitCode = 1; });
