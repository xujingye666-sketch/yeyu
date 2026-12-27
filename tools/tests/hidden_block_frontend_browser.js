'use strict';

// Thinking, variable updates, author notes and comments often mention web page markup, unclosed as often as not.
// Whatever stands in such a block, the reader still gets the body and the card interface around it, while the
// reply streams, when it broke off and once it is saved, and no body text ends up in the saved thinking.
const {openStreamPage} = require('./helpers/stream-page');

const cases = () => {
  const fence = '`'.repeat(3),
    script = "<script>const tags = '<think>雨</think><note>' + '<UpdateVariable>'.length + '<!-- 晴 -->';</" + 'script>',
    page = '<html><body><p>天气栏</p>' + script + '</body></html>',
    bare = '<div class="bar"><p>天气栏</p>' + script + '</div>';
  return {
    // name: [opening, closing, whether it is thinking]
    blocks: {
      think: ['<think>', '</think>', true],
      template: ['【思考】', '【思考完】', true],
      comment: ['<!--', '-->'],
    },
    inner: {
      script: '要写 <script> 标签',
      style: '要写 <style> 标签',
      html: '先开头\n' + fence + 'html\n<div>',
      bareFence: '先开头\n' + fence + '\n内容',
    },
    // name: [text, what the reader sees with an interface as ◆, the interfaces' code]
    bodies: {
      prose: ['正文甲。\n正文乙。', '正文甲。正文乙。', []],
      fenced: ['正文甲。\n' + fence + 'html\n' + page + '\n' + fence + '\n正文乙。', '正文甲。◆正文乙。', [page]],
      bare: ['正文甲。\n' + bare + '\n正文乙。', '正文甲。◆正文乙。', [bare]],
    },
  };
};

// [message, what the reader sees with an interface as ◆, the interfaces' code, the thinking]
const edge = (() => {
  const page = '<html><body><script>let s="<think>雨</think>"</' + 'script></body></html>',
    split = '<html><body><textarea>\n~~~<!-- 雨 -->\n</textarea><script>1</' + 'script></body></html>';
  return [
    ['~~~html\n' + split + '\n~~~', '◆', [split], ''],
    ['~~~html\n' + page + '\n~~~\n<note>备注</note>\n正文\n~~~html\n' + page + '\n~~~', '◆备注正文◆', [page, page], ''],
    ['<think>想</think>~~~html\n' + page + '\n~~~\n<UpdateVariable>变量文本</UpdateVariable>', '◆变量文本', [page], '想'],
    ['前半<thinking>非模板</thinking><analysis>分析字</analysis>[think]方括号[/think]<provider_meta>元信息</provider_meta>后半', '前半非模板分析字[think]方括号[/think]元信息后半', [], ''],
  ];
})();
const setup = `
  const {blocks, inner, bodies} = __cases;
  const {char, session} = await reset({visible: true});
  Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false, showThinking: true});
  const useTemplate = block => {
    const [prefix, suffix] = block === 'template' ? blocks.template : blocks.think;
    D.settings.reasoningTemplates = [{id: 'test', name: 'test', prefix, suffix, separator: '\\n\\n'}];
    D.settings.activeReasoningTemplateId = 'test';
  };
  const pairs = Object.keys(blocks).flatMap(block => Object.keys(inner).map(text => [block, text]));
  const view = () => {
    const slot = document.querySelector('#chat [data-msg-seq="2"] .mes_text') ||
        document.querySelector('#chat [data-msg-seq="2"] .msg-bubble'),
      copy = slot.cloneNode(true), codes = [];
    copy.querySelectorAll('.think-block').forEach(node => node.remove());
    copy.querySelectorAll('.yeyu-card-frontend[data-frontend-key]').forEach(node => {
      codes.push(_cardFrontendSource.get(node.dataset.frontendKey).html);
      node.replaceWith('◆');
    });
    return JSON.stringify([copy.textContent.replace(/\\s+/g, ''), codes]);
  };
  const put = (content, extra) => {
    session.msgs = [session.msgs[0], {role: 'assistant', content, swipes: [content], swipeId: 0, time: 2, seq: 2, ...extra}];
    session.nextMessageSeq = 3;
    renderChat();
  };
`;

async function withPage(work) {
  const {page, scenario, close} = await openStreamPage();
  try {
    await page.evaluate(value => { window.__cases = value; }, cases());
    await work(page, scenario);
  } finally {
    await close();
  }
}

async function savedReplies(page, scenario) {
  // Saved replies, whole and broken off: every block, content, body and place.
  await scenario('保存的消息', setup + `
    const wrong = [];
    for (const [block, text] of pairs) for (const [name, [body, seen, codes]] of Object.entries(bodies)) {
      useTemplate(block);
      const hidden = blocks[block][0] + inner[text] + blocks[block][1];
      for (const [place, content] of [['前', hidden + '\\n' + body], ['同行', hidden + body], ['后', body + '\\n' + hidden]])
        for (const incomplete of [false, true]) {
          put(content, incomplete ? {generationMeta: {incomplete: true, interruptionReason: 'network'}} : {});
          const got = view(), thought = assistantMessageParts(session.msgs[1]).reasoning,
            expected = blocks[block][2] ? inner[text] : '';
          if (got !== JSON.stringify([seen, codes]) || thought !== expected)
            wrong.push([block, text, name, place, incomplete ? '中断' : '完成', got, thought].join(' / '));
        }
    }
    // Message search and the picture prompt read the same body.
    for (const block of Object.keys(blocks)) {
      useTemplate(block);
      put(blocks[block][0] + inner.script + blocks[block][1] + '\\n' + bodies.bare[0]);
      const hits = word => chatSearchResults(char, session.msgs, word).length;
      if (hits('正文乙') !== 1 || hits('要写')) wrong.push(block + ' / 搜索');
      if (imagePromptMessageText(char, session.msgs[1]) !== '正文甲。 正文乙。') wrong.push(block + ' / 出图取材 / ' + imagePromptMessageText(char, session.msgs[1]));
    }
    assert.deepStrictEqual(wrong, []);
  `);

  // Text the reader keeps apart stays apart, and what a page spells is the page's.
  await page.evaluate(value => { window.__edge = value; }, edge);
  await scenario('边界', setup + `
    useTemplate('think');
    for (const [content, seen, codes, thought] of __edge) {
      put(content);
      assert.deepStrictEqual([view(), assistantMessageParts(session.msgs[1]).reasoning], [JSON.stringify([seen, codes]), thought], content);
    }
    put('前文<note>备注字</note>后文');
    assert.strictEqual(chatSearchResults(char, session.msgs, '备注字').length, 1, '<note> 里的正文可被搜索命中');
    assert.strictEqual(imagePromptMessageText(char, session.msgs[1]), '前文备注字后文', '出图取材与屏幕一致保留 <note> 文字');

    // Incomplete reasoning template (empty prefix or suffix) must not fall back to default <think>.
    D.settings.reasoningTemplates = [{id: 'empty', name: 'empty', prefix: '', suffix: '</think>', separator: '\\n\\n'}];
    D.settings.activeReasoningTemplateId = 'empty';
    put('<think>不该拆走</think>正文');
    assert.deepStrictEqual(assistantMessageParts(session.msgs[1]), {content: '<think>不该拆走</think>正文', reasoning: ''}, '标记不完整时不拆分默认思考标签');
    assert.ok(document.querySelector('#chat [data-msg-seq="2"] .mes_text').textContent.includes('不该拆走'), '标记不完整时原文字照常显示');
    useTemplate('think');

    // Card display regex hiding <UpdateVariable> aligns search, /imagine raw_last and translation; copying takes the stored text, as in ST.
    char.regexScripts = [
      {
        id: 'hide-mvu',
        scriptName: '隐藏变量',
        findRegex: '/<UpdateVariable>[\\\\s\\\\S]*?<\\\\/UpdateVariable>/gi',
        replaceString: '',
        placement: [2],
        markdownOnly: true,
        disabled: false,
      },
      {
        id: 'comment-var',
        scriptName: '注释隐藏变量',
        findRegex: '/<var>[\\\\s\\\\S]*?<\\\\/var>/gi',
        replaceString: '<!--$0-->',
        placement: [2],
        markdownOnly: true,
        disabled: false,
      },
    ];
    put('<think>私密思考</think>\\n开头<UpdateVariable>HIDDEN123</UpdateVariable>结尾<!-- 隐藏注释 -->');
    // Unready floor preview read before display regex settles must not poison search cache.
    const floorEnv = chatSearchEnvironment(char, session);
    chatSearchReadableText(char, session, session.msgs[1], floorEnv, {depth: 0});
    const searchHidden = await chatSearchResults(char, session.msgs, 'HIDDEN123');
    const searchVisible = await chatSearchResults(char, session.msgs, '开头结尾');
    assert.strictEqual(searchHidden.length, 0, '卡片显示正则隐藏的变量块不进入搜索（含先读楼层预览后搜）');
    assert.strictEqual(searchVisible.length, 1, '显示正则保留的正文可被搜索命中');
    const rawLast = await prepareImagePromptMessageText(char, session, session.msgs[1], 0);
    assert.strictEqual(rawLast, '开头结尾', '/imagine raw_last 不含卡片显示正则隐藏的变量块');
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText: async text => { copied = text; }}});
    copyMessage(1);
    assert.strictEqual(copied, session.msgs[1].content, '复制的是消息原文');
    put('<think>私密思考</think>正文甲<var>SECRET</var>正文乙');
    const plan = await buildMessageTranslationPlan(session.msgs[1], char, session);
    const patterns = translationHiddenPatterns(char, session.msgs[1], session);
    const sent = plan.runs.map(run => YeyuPure.protectTranslationMarkup(run.source, {patterns: patterns.slice()}).source).join('\\n');
    assert.ok(!sent.includes('SECRET') && !sent.includes('私密思考') && sent.includes('正文甲') && sent.includes('正文乙'), '思考与显示时隐藏的变量不送入翻译：' + sent);
    // A card's regex may backtrack without end; planning a translation must not run it on the page.
    char.regexScripts = [{id: 'slow', scriptName: '慢正则', findRegex: '/<hide>(\\\\w+\\\\s?)*<\\\\/hide>/g', replaceString: '', placement: [2], markdownOnly: true, disabled: false}];
    session.msgs[1].content = '<think>想</think>正文<hide>' + 'a'.repeat(60) + '!';
    assert.strictEqual(translationHiddenPatterns(char, session.msgs[1], session).length, 2);
    assert.strictEqual((await buildMessageTranslationPlan(session.msgs[1], char, session)).runs.length, 1);
    char.regexScripts = [];
  `);
}

// The same through a real reply: the body shows as soon as the block closes, before the reply ends.
async function streamedReplies(kind, scenario) {
  await scenario('流式回复·' + kind, setup + `
    const kind = '${kind}', [reply, seen, codes] = bodies[kind], wrong = [];
    put('旧回复');
    for (const [block, text] of pairs) {
      useTemplate(block);
      const [open, end, thinking] = blocks[block], label = [block, text, kind].join(' / ');
      let stream;
      window.fetch = async () => new Response(new ReadableStream({start(controller) { stream = controller; }}),
        {headers: {'content-type': 'text/event-stream'}});
      setGenerationState('idle');
      const running = regenerateLast();
      for (let n = 0; n < 400 && !stream; n++) await wait(5);
      stream.enqueue(chunk(open + inner[text]));
      await wait(20);
      stream.enqueue(chunk(end + '\\n' + reply));
      const expected = JSON.stringify([seen, codes]);
      for (let n = 0; n < 60 && view() !== expected; n++) await wait(10);
      if (view() !== expected) wrong.push(label + ' / 流式 / ' + view());
      if (_generationState === 'idle') wrong.push(label + ' / 流式检查时回复已经结束');
      stream.enqueue(done);
      stream.close();
      await running;
      const message = session.msgs[1];
      if (view() !== expected) wrong.push(label + ' / 完成 / ' + view());
      if (message.content !== open + inner[text] + end + '\\n' + reply) wrong.push(label + ' / 原文变了');
      if ((message.reasoning || '') !== (thinking ? inner[text] : '')) wrong.push(label + ' / 思考记录 / ' + message.reasoning);
    }
    assert.deepStrictEqual(wrong, []);
  `);
}

Promise.all([
  withPage(savedReplies),
  ...Object.keys(cases().bodies).map(kind => withPage((page, scenario) => streamedReplies(kind, scenario))),
]).catch(error => { console.error(error && error.stack || error); process.exitCode = 1; });
