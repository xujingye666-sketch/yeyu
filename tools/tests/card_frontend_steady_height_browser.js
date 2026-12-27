'use strict';

// Nothing on screen moves by itself: a card that sizes its own frame settles with the application on one height,
// and the end of a streaming reply takes the same room while the tag of a hidden block arrives in pieces.
const {openStreamPage} = require('./helpers/stream-page');

const until = `
  const until = async (check, what) => {
    for (let n = 0; n < 400; n++) {
      if (check()) return;
      await wait(20);
    }
    throw new Error('没有等到：' + what);
  };
  const live = () => [..._cardFrontendLive.values()].find(item => item.kind !== 'library' && item.drawn && item.frame.isConnected);
`;

(async () => {
  const {scenario, close} = await openStreamPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  try {
    await scenario('卡片自己定高', until + `
      const {session} = await reset({visible: true});
      setGenerationState('idle');
      switchAppPage('chat');
      updateChatUI();
      // [what the card adds to its content's height, the content's height]: fractions round both ways.
      for (const [extra, tall] of [[0, 200.375], [0, 200.75], [20, 200.375]]) {
        const label = [extra, tall].join(' + ');
        const code = '<html><body style="margin:0"><div style="height:' + tall + 'px">状态栏</div><script>' +
          'const fit = () => { frameElement.style.height = document.body.scrollHeight + ' + extra + ' + "px"; };' +
          'addEventListener("resize", fit); new ResizeObserver(fit).observe(document.body);</' + 'script></body></html>';
        const content = '正文。\\n' + '\`'.repeat(3) + 'html\\n' + code + '\\n' + '\`'.repeat(3);
        session.msgs = [session.msgs[0], {role: 'assistant', content, swipes: [content], swipeId: 0, time: 2, seq: 2}];
        session.nextMessageSeq = 3;
        renderChat();
        await until(live, '前端启动');
        const item = live(), frame = item.frame;
        // The content changes height once more, as when a late font or an opened panel does it.
        frame.contentDocument.querySelector('div').style.height = tall + 40 + 'px';
        const own = Math.round(tall + 40) + extra;
        await until(() => item.contentHeight === own - extra && frame.style.height === own + 'px', '卡片要的高度 ' + label);
        // The card hears of its last change of size once more and writes the same height; after that it rests.
        await wait(120);
        let writes = 0;
        const watch = new MutationObserver(records => { writes += records.length; });
        watch.observe(frame, {attributes: true, attributeFilter: ['style']});
        await wait(500);
        watch.disconnect();
        assert.strictEqual(writes, 0, '静置时高度仍在被改写：' + label);
        const node = item.node;
        cardFrontendRetire({live: item, node, key: item.key});
        assert.strictEqual(node.querySelector('.yeyu-card-frontend-pending').style.height, own + 'px', '收回后占位的高度变了：' + label);
        session.msgs.pop();
        renderChat();
      }
    `);
    await scenario('流式末尾的半截标签', until + `
      await reset({visible: true});
      switchAppPage('chat');
      updateChatUI();
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false, showThinking: false});
      let stream;
      window.fetch = async () => new Response(new ReadableStream({start(controller) { stream = controller; }}),
        {headers: {'content-type': 'text/event-stream'}});
      setGenerationState('idle');
      const running = regenerateLast();
      await until(() => stream, '请求发出');
      const fence = '\`'.repeat(3), heights = [], cursor = () => document.querySelector('#chat .stream-cursor');
      let painted = null;
      for (const text of ['正文。\\n' + fence + 'html\\n<html><body style="margin:0"><p>天气栏</p></body></html>\\n' + fence, '\\n', '<thi', 'nk>', '思考中']) {
        stream.enqueue(chunk(text));
        // Every paint puts a new cursor.
        await until(() => cursor() && cursor() !== painted && live(), '画出 ' + text);
        painted = cursor();
        heights.push(painted.closest('.mes').offsetHeight);
      }
      stream.enqueue(done);
      stream.close();
      await running;
      assert.deepStrictEqual(heights, heights.map(() => heights[0]));
    `);
  } finally {
    await close();
  }
})().catch(error => { console.error(error && error.stack || error); process.exitCode = 1; });
