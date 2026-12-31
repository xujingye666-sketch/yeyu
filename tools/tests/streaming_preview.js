'use strict';

// A streamed reply through the loaded app: the preview bubble repaints as text arrives and finishes on the
// final display, a reply prefix survives the stream, and a committed stream writes back to the same message
// (continue appends, regenerate replaces, reasoning stays out of the body).
const {runStreamPage} = require('./helpers/stream-page');

runStreamPage(async scenario => {

  await scenario('流式预览逐步刷新', `
    const {target} = await reset({visible: true});
    D.personas = [{id: 'p1', name: '测试用户', desc: ''}];
    D.activePersonaId = 'p1';
    const slotText = () => {
      const slot = document.querySelector('#chat .stream-active-bubble .mes_text');
      return slot ? slot.textContent : null;
    };
    // 每次内容槽文字变化记一笔，等价于逐次可见的刷新。
    const seen = [];
    const root = document.getElementById('chat');
    const observer = new MutationObserver(() => {
      const text = slotText();
      if (text !== null && seen[seen.length - 1] !== text) seen.push(text);
    });
    observer.observe(root, {childList: true, subtree: true, characterData: true});
    let paintedBeforeSecondChunk = null;
    const result = await streamResponse(body([
      chunk('你好，'),
      () => { paintedBeforeSecondChunk = slotText(); },
      {delay: 400}, chunk('{{us'), {delay: 400}, chunk('er}}'), {delay: 400}, chunk('。'), done,
    ]), target, mainChatOptions());
    await wait(50);
    observer.disconnect();
    assert.strictEqual(paintedBeforeSecondChunk, '你好，', '首个正文 chunk 到达后应立即刷新临时气泡');
    assert.ok(seen.length >= 3, '正常 SSE 应产生多次流式 DOM 更新：' + JSON.stringify(seen));
    assert.ok(seen.at(-1).includes('{{user}}') && !seen.at(-1).includes('测试用户'), '非开场白消息显示不替换 {{user}}，与酒馆一致：' + JSON.stringify(seen));
    assert.strictEqual(result.display, '你好，{{user}}。', '最终显示文本应与流式累计结果一致');
  `);

  await scenario('下划线斜体', `
    const {session} = await reset({visible: true});
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false});
    session.msgs.push({role: 'assistant', content: '原回复', swipes: ['原回复'], swipeId: 0, time: 2, seq: 2});
    session.nextMessageSeq = 3;
    renderChat();
    const text = '他_看着_你说“_真的_吗”，_走\\n了。\\nsnake_case_name \`_码_\` _他说“好”然后_';
    const shown = () => document.querySelector('#chat [data-msg-seq="2"] .mes_text');
    const slant = () => [...shown().querySelectorAll('em')].map(node => {
      assert.strictEqual(getComputedStyle(node).fontStyle, 'italic');
      return node.textContent;
    });
    let open = null;
    window.fetch = async () => body([chunk('他_看着'), {delay: 200}, () => { open = slant(); }, chunk(text.slice(4)), done]);
    setGenerationState('idle');
    assert.strictEqual(await regenerateLast(), true);
    const expected = ['看着', '真的', '他说', '“好”', '然后'], written = shown().innerHTML;
    assert.deepStrictEqual(open, ['看着'], '还没收尾的斜体先按斜体显示');
    assert.deepStrictEqual(slant(), expected);
    assert.ok(shown().textContent.includes('snake_case_name _码_') && shown().textContent.includes('_走了。'), '词中间、代码里和跨行的下划线原样显示');
    _markdownBodyCache.clear();
    document.getElementById('chat').replaceChildren();
    renderChat();
    assert.strictEqual(shown().innerHTML, written, '重绘后一致');
  `);

  await scenario('回复开头', `
    const {target} = await reset({visible: true});
    const result = await streamResponse(body([chunk('流式正文'), done]), {...target}, mainChatOptions({responsePrefix: '固定开头：'}));
    assert.strictEqual(result.content, '固定开头：流式正文', '真实流式结果必须带回请求时使用的回复开头');
    assert.strictEqual(result.display, '固定开头：流式正文', '流式显示必须包含回复开头');
    const prefixed = await streamResponse(body([chunk('固定'), chunk('开头：供应商正文'), done]), {...target}, mainChatOptions({responsePrefix: '固定开头：'}));
    assert.strictEqual(prefixed.content, '固定开头：供应商正文', '供应商跨分片返回已有前缀时不得重复拼接');
    assert.strictEqual(prefixed.display, prefixed.content);
  `);

  await scenario('思考计时', `
    D.settings.showThinking = true;
    const card = () => document.querySelector('#chat .stream-active-bubble .stream-reasoning-slot > details.think-block');
    const head = () => { const block = card(); return block ? block.querySelector('.think-head').textContent : null; };
    const reason = text => sse({choices: [{delta: {reasoning_content: text}}]});
    const seen = [];
    // The ticker and the freeze both run on timers, so a loaded machine may tick once more or freeze late: the
    // checks follow the reported reasoningMs instead of fixed seconds.
    const ticks = () => seen.filter(text => text.startsWith('思考中'));
    const frozen = ms => '已思考 ' + Math.round(ms / 1000) + ' 秒';
    const counted = () => ticks().every((text, i) => text === '思考中' + i + ' 秒');
    const watch = () => setInterval(() => { const text = head(); if (text && seen[seen.length - 1] !== text) seen.push(text); }, 50);
    // Reasoning deltas: the timer runs while the model thinks, a repaint keeps the reader's choice, the first body text freezes it.
    const {target} = await reset({visible: true});
    let ticker = watch();
    let began = performance.now();
    const streamed = await streamResponse(body([
      reason('第一步'), {delay: 1300},
      () => { card().open = true; }, reason('第二步'), {delay: 1100},
      chunk('正文'), {delay: 1200}, chunk('结尾'), done,
    ]), target, mainChatOptions());
    let total = performance.now() - began;
    clearInterval(ticker);
    assert.ok(ticks().length >= 3 && counted(), '思考中计时每秒刷新：' + JSON.stringify(seen));
    assert.strictEqual(seen.at(-1), frozen(streamed.reasoningMs), '正文到达时定格：' + JSON.stringify(seen));
    assert.strictEqual(card().open, true, '重绘回读读者展开的思考块');
    // Frozen at the first body text, not at the end: the body streams another 1.2 s after it.
    assert.ok(streamed.reasoningMs >= 2000 && streamed.reasoningMs <= total - 1000, streamed.reasoningMs + ' / ' + total);
    assert.strictEqual(streamed.reasoningCollapsed, false);
    // Inline think tags: the opening tag starts the timer, body text after the closing tag freezes it; untouched cards stay collapsed.
    seen.length = 0;
    const inline = await reset({visible: true});
    ticker = watch();
    began = performance.now();
    const tagged = await streamResponse(body([
      chunk('<think>内联思考'), {delay: 1200}, chunk('</think>'), {delay: 600}, chunk('正文'), {delay: 1200}, chunk('结尾'), done,
    ]), inline.target, mainChatOptions());
    total = performance.now() - began;
    clearInterval(ticker);
    assert.ok(ticks().length >= 2 && counted() && seen.length === ticks().length + 1, '内联思考同一把尺子：' + JSON.stringify(seen));
    assert.strictEqual(seen.at(-1), frozen(tagged.reasoningMs), '内联思考在闭合标签后的正文定格：' + JSON.stringify(seen));
    assert.ok(tagged.reasoningMs >= 1700 && tagged.reasoningMs <= total - 1000, tagged.reasoningMs + ' / ' + total);
    assert.strictEqual(tagged.reasoningCollapsed, true);
    assert.strictEqual(card().open, false);
  `);

  // Through the real generation entries: the coordinator commits the streamed result back onto the same message.
  await scenario('提交回同一条消息', `
    const {session} = await reset({visible: true});
    session.msgs.push({role: 'assistant', content: '原回复', swipes: ['原回复'], swipeId: 0, time: 2, seq: 2});
    session.nextMessageSeq = 3;
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
    renderChat();
    const reply = steps => { window.fetch = async () => body(steps); };
    const run = async entry => { setGenerationState('idle'); assert.strictEqual(await entry(), true); };
    reply([chunk('后续'), done]);
    await run(continueGeneration);
    assert.strictEqual(session.msgs[1].content, '原回复后续', '续写必须接在原消息正文之后');
    assert.strictEqual(joinContinuationText('原回复。', '后续内容。'), '原回复。\\n\\n后续内容。', '原文已成句时续写另起段落');
    reply([chunk('新回复'), done]);
    await run(regenerateLast);
    assert.strictEqual(session.msgs[1].content, '新回复', '重新生成必须替换原消息正文');
    reply([sse({choices: [{delta: {reasoning_content: '内部分析', content: '纯正文'}}]}), done]);
    await run(regenerateLast);
    assert.strictEqual(session.msgs[1].content, '纯正文', 'reasoning_content 不得混入正文');
    assert.strictEqual(session.msgs[1].reasoning, '内部分析', 'reasoning_content 必须存入思考字段');
    assert.strictEqual(session.msgs.length, 2, '三次写回都落在同一条消息上');
    assert.ok(document.querySelector('#chat [data-msg-seq="2"] .msg-bubble').textContent.includes('纯正文'), '提交后聊天里显示的是最终正文');
  `);
  // The message keeps its media throughout: a continuation keeps attachments and images, a regeneration the
  // attachments on the whole message.
  await scenario('流式与提交期间保留消息媒体', `
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const counts = () => {
      const row = document.querySelector('#chat [data-msg-seq="2"]');
      return row ? [row.querySelectorAll('.message-attachment').length, row.querySelectorAll('.message-image').length] : null;
    };
    const cursorState = () => {
      const text = document.querySelector('#chat [data-msg-seq="2"] .mes_text');
      const slot = text && text.parentElement;
      const cursor = slot && slot.querySelector('.stream-cursor');
      const media = slot && slot.querySelector('.message-attachment, .message-image-slot');
      return {
        inLastBodyBlock: !!(cursor && text.lastElementChild.contains(cursor)),
        insideMedia: !!(cursor && cursor.closest('.message-image-slot')),
        beforeMedia: !!(cursor && media && (cursor.compareDocumentPosition(media) & Node.DOCUMENT_POSITION_FOLLOWING)),
        hasEmptyImageSlot: !!(slot && Array.from(slot.querySelectorAll('.message-image-slot')).some(node => !node.querySelector('.message-images, .message-image-status'))),
      };
    };
    const runEntry = async (entry, withMedia = true) => {
      const {session} = await reset({visible: true});
      const msg = {role: 'assistant', content: '原回复。', swipes: ['原回复。'], swipeId: 0, time: 2, seq: 2};
      if (withMedia) {
        msg.extra = {media: [{type: 'image', url: png}]};
        msg.images = [{id: 'img1', mediaKey: 'missing-image', prompt: '配图'}];
      }
      session.msgs.push(msg);
      session.nextMessageSeq = 3;
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
      renderChat();
      const points = {before: counts()};
      const realCommit = commitGeneratedResponse;
      commitGeneratedResponse = async (...args) => {
        const result = await realCommit(...args);
        points.committed = counts();
        return result;
      };
      try {
        window.fetch = async () => body([chunk('新的'), {delay: 400}, () => { points.streaming = counts(); points.cursor = cursorState(); }, chunk('一段。'), done]);
        setGenerationState('idle');
        assert.strictEqual(await entry(), true);
      } finally {
        commitGeneratedResponse = realCommit;
      }
      await wait(200);
      points.final = counts();
      return points;
    };
    const plain = await runEntry(continueGeneration, false);
    assert.deepStrictEqual(plain.cursor, {inLastBodyBlock: true, insideMedia: false, beforeMedia: false, hasEmptyImageSlot: false}, '无媒体续写光标必须落在正文末段且不产生空配图槽');
    const cont = await runEntry(continueGeneration, true);
    assert.deepStrictEqual({before: cont.before, streaming: cont.streaming, committed: cont.committed, final: cont.final}, {before: [1, 1], streaming: [1, 1], committed: [1, 1], final: [1, 1]}, '续写全程保留附件与配图');
    assert.deepStrictEqual(cont.cursor, {inLastBodyBlock: true, insideMedia: false, beforeMedia: true, hasEmptyImageSlot: false}, '带媒体续写光标必须紧跟正文且在媒体之前');
    const regen = await runEntry(regenerateLast, true);
    assert.deepStrictEqual({before: regen.before, streaming: regen.streaming, committed: regen.committed, final: regen.final}, {before: [1, 1], streaming: [1, 0], committed: [1, 0], final: [1, 0]}, '重新生成保留整条消息上的附件');
    assert.deepStrictEqual(regen.cursor, {inLastBodyBlock: true, insideMedia: false, beforeMedia: true, hasEmptyImageSlot: false}, '带附件重新生成光标必须紧跟正文且在附件之前');

    // Multi-image continuation starting on slide 2: switching slides mid-stream is not snapped back by later paints.
    const {session: multiSession} = await reset({visible: true});
    multiSession.msgs.push({
      role: 'assistant', content: '原回复。', swipes: ['原回复。'], swipeId: 0, time: 2, seq: 2,
      images: [
        {id: 'img1', mediaKey: 'missing-1', prompt: '图1', width: 300, height: 200},
        {id: 'img2', mediaKey: 'missing-2', prompt: '图2', width: 300, height: 200},
        {id: 'img3', mediaKey: 'missing-3', prompt: '图3', width: 300, height: 200},
      ],
    });
    multiSession.nextMessageSeq = 3;
    Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false});
    const slideKey = messageImageSlideKey(multiSession, multiSession.msgs[1]);
    _messageImageSlides.set(slideKey, 1);
    switchAppPage('chat');
    updateChatUI();
    renderChat();
    await wait(100);
    const trackBefore = document.querySelector('#chat [data-msg-seq="2"] .message-image-track');
    const slideWidth = trackBefore.clientWidth;
    assert.ok(slideWidth > 0, '配图轨道应有可见宽度');
    let midStreamSlide = null;
    window.fetch = async () => body([
      chunk('第一段。'), {delay: 200},
      () => { document.querySelector('#chat [data-msg-seq="2"] .message-image-next').click(); },
      {delay: 30}, chunk('\\n\\n第二段。'), {delay: 200}, chunk('\\n\\n第三段。'), {delay: 400},
      () => {
        const track = document.querySelector('#chat [data-msg-seq="2"] .message-image-track');
        midStreamSlide = {
          sameNode: track === trackBefore,
          scrollLeft: Math.round(track.scrollLeft),
          expected: slideWidth * 2,
          slide: _messageImageSlides.get(slideKey),
          count: document.querySelector('#chat [data-msg-seq="2"] .message-image-count')?.textContent,
        };
      },
      done,
    ]);
    setGenerationState('idle');
    assert.strictEqual(await continueGeneration(), true);
    assert.strictEqual(midStreamSlide.sameNode, true, '流式重绘不得重建配图轨道');
    assert.strictEqual(midStreamSlide.slide, 2, '流式期间翻到下一张配图不得被后续绘制弹回：' + JSON.stringify(midStreamSlide));
    assert.strictEqual(midStreamSlide.count, '3 / 3');
    assert.ok(Math.abs(midStreamSlide.scrollLeft - midStreamSlide.expected) <= 2, '滚动位置应停在目标配图：' + JSON.stringify(midStreamSlide));
  `);
  console.log('streaming preview repaints, keeps the reply prefix and commits to the same message');
});
