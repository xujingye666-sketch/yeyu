'use strict';

// From the tap that asks for a reply until its first words can be seen, the chat shows one sign that it is being
// written: dots in the reply's place, or the status line above the composer while a reply is continued. Notes the card
// hides never show, the replaced reply is put away and comes back when the wait is given up, and the sign gives way to
// the words in the same paint.
const {openStreamPage} = require('./helpers/stream-page');

const HIDDEN = '<!-- <draft_notes>\n先想好这一段';
const OPENINGS = {
  隐藏草稿: [HIDDEN, '，再写。</draft_notes> -->\n'],
  网页注释: ['<!-- 场景', '安排 -->\n'],
  空白: ['\n', '\n\n'],
  看不见的字符和标签: ['\u200b\u202a', '<input type="hidden" value="1"><span style="visibility:hidden">隐形</span>'],
  迟迟不发: [],
};

// A provider the test answers for, piece by piece, and what the reader sees meanwhile.
async function installPage(page) {
  await page.evaluate(() => {
    // The provider's answer is written by the test, piece by piece.
    window.fetch = async (url, options) => {
      if (!String(url).includes('api.example.test')) return new Response('{}', {status: 404});
      const signal = options && options.signal, encoder = new TextEncoder();
      return new Response(new ReadableStream({
        start(controller) {
          window.reply = {
            say: text => controller.enqueue(encoder.encode('data: ' + JSON.stringify({choices: [{delta: {content: text}}]}) + '\n\n')),
            think: text => controller.enqueue(encoder.encode('data: ' + JSON.stringify({choices: [{delta: {reasoning_content: text}}]}) + '\n\n')),
            end: () => { controller.enqueue(encoder.encode('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')); controller.close(); },
            whole: text => { controller.enqueue(encoder.encode(JSON.stringify({choices: [{message: {role: 'assistant', content: text}, finish_reason: 'stop'}]}))); controller.close(); },
          };
          if (signal) signal.addEventListener('abort', () => { try { controller.error(signal.reason); } catch { /* already closed */ } });
        },
      }), {headers: {'content-type': 'text/event-stream'}});
    };
    const shown = node => !!node && node.getBoundingClientRect().height > 0;
    // What the reader sees of the reply being written.
    window.look = () => {
      const chat = document.getElementById('chat'), rows = [...chat.querySelectorAll('.msg.char')], row = rows[rows.length - 1];
      return {
        dots: [...chat.querySelectorAll('.stream-pending-dots')].filter(shown).length,
        bar: shown(document.getElementById('typing')),
        text: row && !row.matches('.stream-pending') ? row.innerText.replace(/\s+/g, ' ').trim() : '',
        hidden: /先想好|场景安排|draft_notes/.test(chat.innerText),
      };
    };
    // Every frame until the reply is done: no frame may be left without either the sign or the words.
    window.watch = () => {
      const frames = [];
      let live = true;
      const step = () => { if (!live) return; if (_generationState !== 'idle' && _generationState !== 'stopping') frames.push(window.look()); requestAnimationFrame(step); };
      requestAnimationFrame(step);
      return () => { live = false; return frames; };
    };
    window.until = async (test, what) => {
      for (let left = 400; left; left--) { if (await test()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
      throw new Error('没等到：' + what + ' ' + JSON.stringify(window.look()));
    };
  });
}

// The two message styles run side by side, each in a browser of its own.
async function runStyle(style) {
  const {page, scenario, close} = await openStreamPage({viewport: {width: 411, height: 905}});
  try {
    await installPage(page);
    const run = (name, code) => scenario(`${style} ${name}`, `
      const {char, session} = await reset({visible: true});
      setGenerationState('idle');
      updateChatUI();
      char.regexScripts = normalizeRegexScriptList([{id: 'r1', scriptName: '隐藏草稿', findRegex: '/<!--\\\\s*<draft_notes>[\\\\s\\\\S]*?(?:<\\\\/draft_notes>\\\\s*-->|$)/g', replaceString: '', placement: [2], markdownOnly: true, promptOnly: false, runOnEdit: false, disabled: false}]);
      const old = '旧回复第一段。';
      session.msgs = [{role: 'user', seq: 1, content: '早', time: 1700000000000}, {role: 'assistant', seq: 2, content: old, swipes: [old], swipeId: 0, time: 1700000060000}];
      session.nextMessageSeq = 3;
      session.greetingChosen = true;
      Object.assign(D.settings, {useMemory: false, embeddingEnabled: false, styleAuditEnabled: false, showThinking: true, messageStyle: ${JSON.stringify(style)}});
      applyMessageStyle();
      renderChat();
      const start = mode => {
        window.reply = null;
        if (mode === 'new') { document.getElementById('send_textarea').value = '继续走'; return sendMessage(); }
        if (mode === 'swipe') return generateMessageSwipe(1);
        return mode === 'regenerate' ? regenerateLast() : continueGeneration();
      };
      const waiting = (mode, what) => {
        const seen = look();
        assert.strictEqual(seen.hidden, false, what + '：隐藏的内容没有显示');
        if (mode === 'continue') return assert.ok(seen.bar && !seen.dots && seen.text.includes(old), what + '：状态条说明正在生成，前文还在 ' + JSON.stringify(seen));
        assert.ok(seen.dots === 1 && !seen.bar, what + '：聊天里有一处三个点 ' + JSON.stringify(seen));
        assert.ok(!seen.text.includes(old) , what + '：旧回复已收起 ' + JSON.stringify(seen));
      };
      ${code}
    `);
    for (const mode of ['new', 'swipe', 'regenerate', 'continue'])
      for (const [name, pieces] of Object.entries(OPENINGS))
        await run(`${mode} ${name}`, `
            const mode = ${JSON.stringify(mode)}, stop = watch(), run = start(mode);
            await until(() => window.reply, '请求发出');
            waiting(mode, '等第一个字');
            for (const piece of ${JSON.stringify(pieces)}) { reply.say(piece); await wait(180); waiting(mode, '收到看不见的内容'); }
            reply.say('新的第一句。');
            await until(() => look().text.includes('新的第一句'), '正文出现');
            assert.ok(!look().dots && !look().bar, '正文出现后不再等待 ' + JSON.stringify(look()));
            reply.say('第二句。');
            await wait(200);
            reply.end();
            await run;
            const frames = stop();
            assert.ok(frames.length > 5 && frames.every(seen => seen.dots === 1 || seen.bar || seen.text.includes('新的第一句')), '没有一帧是空的 ' + JSON.stringify(frames.filter(seen => !(seen.dots === 1 || seen.bar || seen.text.includes('新的第一句'))).slice(0, 3)));
            assert.ok(frames.every(seen => !seen.hidden), '隐藏的内容一帧都没有显示');
            const swapped = frames.findIndex(seen => seen.text.includes('新的第一句'));
            assert.ok(swapped > 0 && frames.slice(swapped).every(seen => seen.text.includes('新的第一句') && !seen.dots), '换成正文后不再退回去 ' + JSON.stringify(frames.slice(swapped).map(seen => [seen.dots, seen.text.slice(0, 12)])));
            assert.ok(session.msgs.at(-1).content.includes('新的第一句。第二句。'), '回复已保存');
          `);
    for (const mode of ['new', 'swipe', 'regenerate']) {
      await run(`${mode} 整段返回`, `
        const mode = ${JSON.stringify(mode)}, stop = watch(), run = start(mode);
        await until(() => window.reply, '请求发出');
        waiting(mode, '等整段返回');
        reply.whole('整段新回复。');
        await run;
        await until(() => look().text.includes('整段新回复'), '脚本收到后显示出来');
        const frames = stop();
        assert.ok(frames.every(seen => seen.dots === 1 || seen.text.includes('整段新回复')), '保存期间也不空、不闪回旧回复 ' + JSON.stringify(frames.at(-1)));
        assert.ok(look().text.includes('整段新回复') && !look().dots, '回复显示出来');
      `);
      await run(`${mode} 思考先到`, `
        const mode = ${JSON.stringify(mode)}, run = start(mode);
        await until(() => window.reply, '请求发出');
        reply.think('先想一想');
        await until(() => look().text.includes('思考中'), '思考卡片');
        assert.ok(!look().dots && !look().text.includes(old), '思考卡片出现就换下三个点 ' + JSON.stringify(look()));
        reply.say(${JSON.stringify(HIDDEN + '</draft_notes> -->\n正文。')});
        await until(() => look().text.includes('正文。'), '正文');
        reply.end();
        await run;
      `);
      await run(`${mode} 等待中停止、切走再回来`, `
        const other = createBlankSession('另一段', 's2');
        other.msgs = [{role: 'user', seq: 1, content: '另一段的话', time: 1700000000000}];
        other.nextMessageSeq = 2; other.greetingChosen = true;
        D.chats.c1.sessions.push(other);
        const mode = ${JSON.stringify(mode)}, run = start(mode);
        await until(() => window.reply, '请求发出');
        reply.say(${JSON.stringify(HIDDEN)});
        await wait(180);
        await switchSession('s2');
        assert.ok(!look().dots, '别的对话里没有三个点');
        await switchSession('s1');
        waiting(mode, '切回来');
        renderChat();
        waiting(mode, '重画之后');
        await wait(420);
        stopGeneration();
        await run;
        assert.ok(!look().dots && !look().bar, '停止后收起 ' + JSON.stringify(look()));
      `);
      await run(`${mode} 请求失败`, `
        const mode = ${JSON.stringify(mode)}, real = window.fetch;
        window.fetch = async () => new Response('{"error":{"message":"no"}}', {status: 401, headers: {'content-type': 'application/json'}});
        try { await start(mode); } finally { window.fetch = real; }
        assert.ok(!look().dots && (mode === 'new' || look().text.includes(old)), '失败后旧回复原样回来 ' + JSON.stringify(look()));
      `);
    }
  } finally {
    await close();
  }
}

Promise.all(['immersive', 'bubble'].map(runStyle)).then(() => {
  console.log('a reply being written always shows in the chat, and hidden notes never leave it blank');
}).catch(error => {
  console.error(error && error.message, error && error.stack);
  process.exitCode = 1;
});
