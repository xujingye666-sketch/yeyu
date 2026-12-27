'use strict';

// Immersive text on a picture has to read against the pixels really drawn next to it. Prose, names and times stand on
// the picture with a dark halo, so what counts is the ring along their strokes; what cards colour themselves has none
// and is held to 4.5:1 on its backing, in the page and in the frame of a Risu message. The picture itself keeps its own
// light: only the message being read stands on a shade, the others step back, and a card on screen lifts the light
// everywhere. What opens over the picture is dark glass whose text reads on any picture, in either theme. Blur 0, bubbles and card blocks with a ground of their own stay as they are.
const assert = require('assert');
const {execFile} = require('child_process');
const {promisify} = require('util');
const {openStreamPage} = require('./helpers/stream-page');

const CARD = `<style>.log{margin:8px 0;border-radius:8px;background:rgba(128,128,160,.06);font-size:12px}.log summary{padding:6px;color:#7a7f93;font-weight:700}
.log pre{margin:0;padding:8px;font-family:Consolas,monospace;font-size:11px;white-space:pre-wrap}.solid{background:#fdf6e3;color:#5b4636;padding:8px}
.tab{color:#5a5f73}.tab[data-state=on]{background:#ffd54f;color:#20180a}.glow{box-shadow:0 0 6px rgb(255,213,79);padding:6px}@page :first{color:red}</style>`;
const REPLY = `她点了点头，“早上好。”（小声）**这一句加粗**
<details class="log"><summary>变量更新记录</summary><pre>收起的内容</pre></details>
<details class="log" open><summary>变量更新记录 log</summary><pre>{"value":2} 中文 English</pre></details>
<div class="solid">自带实底的卡片</div>
<div style="border:1px solid #888;padding:6px">只有边框的框</div>
<p>正文里的<span style="color:#8a2b2b">深红字</span>和<span style="color:#ffd54f">亮黄字</span>。</p>
<div class="glow">带光晕的框 <span class="tab" data-tab="1">标签</span></div>
<div class="log" style="opacity:.6">半透明的说明</div>`;

const FRONTEND = '\n\n```html\n<!doctype html><html><body>界面<script>document.title = 1</script></body></html>\n```';
const SCALE = 3;

// Contrast of the text on screen, one value for each piece of 16 CSS pixels: `prose` for what carries the halo, from
// the ring of about 1.2 pixels along its strokes, and `low`, the pieces without one that miss 4.5:1 on their ground.
async function readTexts(page, from = 'chat') {
  const texts = await page.evaluate(from => {
    const docs = [[document, document.getElementById(from), 0, 0]].concat([...document.querySelectorAll('.risu-display-frame')].map(frame => {
      const at = frame.getBoundingClientRect();
      return [frame.contentDocument, frame.contentDocument.body, at.left, at.top];
    }));
    const pen = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
    const rgba = colour => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); const p = pen.getImageData(0, 0, 1, 1).data; return [p[0], p[1], p[2], p[3] / 255]; };
    // Only what stands clear of the floating header and composer is there to be read.
    const chat = document.getElementById('chat'), box = chat.getBoundingClientRect(), padding = getComputedStyle(chat);
    const top = {top: box.top + parseFloat(padding.scrollPaddingTop) + 8, bottom: box.bottom - parseFloat(padding.scrollPaddingBottom) - 26};
    // A drawer's other tabs wait beside it, out of sight.
    const sides = document.getElementById(from).getBoundingClientRect();
    return docs.flatMap(([doc, root, dx, dy]) => {
      const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT), found = [];
      for (let node; (node = walker.nextNode());) {
        const element = node.parentElement;
        if (!node.data.trim() || element.closest('style,svg,.risu-display-source,.yeyu-card-frontend,details:not([open]) > :not(summary)')) continue;
        const computed = getComputedStyle(element);
        let opacity = 1, faded = false;
        for (let at = element; at; at = at.parentElement) { opacity *= Number(getComputedStyle(at).opacity); faded = opacity < 1; }
        const range = doc.createRange();
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].map(rect => [rect.left + dx, rect.top + dy, rect.width, rect.height])
          .filter(rect => rect[2] > 3 && rect[1] >= top.top && rect[1] + rect[3] <= top.bottom && rect[0] >= sides.left - 1 && rect[0] + rect[2] <= sides.right + 1);
        if (rects.length && computed.visibility === 'visible' && opacity > 0.05) {
          const ink = rgba(computed.webkitTextFillColor);
          found.push({text: node.data.trim().slice(0, 12), ink: ink.slice(0, 3), alpha: ink[3] * opacity, faded, halo: computed.textShadow !== 'none', rects});
        }
      }
      return found;
    });
  }, from);
  const withText = (await page.screenshot()).toString('base64');
  await page.evaluate(() => [document, ...[...document.querySelectorAll('.risu-display-frame')].map(frame => frame.contentDocument)].forEach(doc => {
    doc.head.append(Object.assign(doc.createElement('style'), {id: 'without-text', textContent:
      ':root:root:root:root:root:root *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}'}));
  }));
  const withoutText = (await page.screenshot()).toString('base64');
  return page.evaluate(async ({withText, withoutText, texts, SCALE}) => {
    [document, ...[...document.querySelectorAll('.risu-display-frame')].map(frame => frame.contentDocument)].forEach(doc => doc.getElementById('without-text').remove());
    const load = async shot => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + shot;
      await image.decode();
      const pen = Object.assign(document.createElement('canvas'), {width: image.width, height: image.height}).getContext('2d', {willReadFrequently: true});
      pen.drawImage(image, 0, 0);
      return pen;
    };
    const drawn = await load(withText), bare = await load(withoutText);
    const linear = value => (value /= 255) <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    const luminance = (data, at = 0) => 0.2126 * linear(data[at]) + 0.7152 * linear(data[at + 1]) + 0.0722 * linear(data[at + 2]);
    const contrast = (left, right) => (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
    const onGround = ({ink, alpha}, x, y, width, height) => {
      const data = bare.getImageData(x, y, width, height).data,
        ground = [0, 1, 2].map(channel => data.filter((_, at) => at % 4 === channel).reduce((sum, value) => sum + value, 0) / (data.length / 4));
      return contrast(luminance(ground.map((value, at) => ink[at] * alpha + value * (1 - alpha))), luminance(ground));
    };
    const ring = [];
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) ring.push([dx, dy, Math.hypot(dx, dy)]);
    ring.sort((left, right) => left[2] - right[2]);
    const alongStrokes = ({ink}, x, y, width, height) => {
      const data = drawn.getImageData(x, y, width, height).data, bright = luminance(ink), light = [], near = [];
      for (let at = 0; at < width * height; at++) light.push(luminance(data, at * 4));
      const stroke = (px, py) => px >= 0 && py >= 0 && px < width && py < height && light[py * width + px] > bright * 0.75;
      for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
        const hit = ring.find(([dx, dy]) => stroke(px + dx, py + dy));
        // The antialiased edge itself belongs to the stroke.
        if (hit && hit[2] > SCALE / 2 && hit[2] <= 1.2 * SCALE + 0.2) near.push(light[py * width + px]);
      }
      return near.length < 40 ? null : contrast(bright, near.reduce((sum, value) => sum + value, 0) / near.length);
    };
    // A faded element lets the picture through its text and its backing alike, so its text is read off the screen: the
    // solid core of its strokes along the whole line against the line's ground.
    const asDrawn = (x, y, width, height) => {
      const shown = drawn.getImageData(x, y, width, height).data, ground = bare.getImageData(x, y, width, height).data, strokes = [];
      for (let at = 0; at < shown.length; at += 4) strokes.push(contrast(luminance(shown, at), luminance(ground, at)));
      return strokes.sort((left, right) => right - left)[8];
    };
    const prose = [], low = [];
    texts.forEach(row => row.rects.forEach(([left, top, width, height]) => {
      if (row.faded && !row.halo) {
        const value = asDrawn(...[left, top, width, height].map(size => Math.max(1, Math.round(size * SCALE))));
        if (value < 4.5) low.push([row.text, value]);
        return;
      }
      for (let x = left; x < left + width - 2; x += 16) {
        const box = [x, top, Math.min(16, left + width - x), height].map(value => Math.max(1, Math.round(value * SCALE)));
        const value = (row.halo ? alongStrokes : onGround)(row, ...box);
        if (value !== null && row.halo) prose.push(value);
        else if (value !== null && value < 4.5) low.push([row.text, value]);
      }
    }));
    prose.sort((left, right) => left - right);
    return {count: texts.length, median: prose[prose.length >> 1], fifth: prose[Math.floor(prose.length * 0.05)], low};
  }, {withText, withoutText, texts, SCALE});
}

// Whatever else a message holds, its prose is drawn larger in the light than outside it, every line in its own place
// on the page. An opening too short to scroll is lit as a whole.
async function readSizes(page) {
  const lines = ['她把灯笼举高了一点，光落在石阶上，照出一层薄薄的青苔。山风从谷底翻上来，带着潮湿的草木气。', '“你听见了吗？”', '“是巡山的人。”他压低声音，“别出声。”'];
  const tale = (count, gap = '\n\n') => Array.from({length: count}, (_, i) => lines[i % 3]).join(gap);
  for (const [name, content, whole] of [
    ['带状态栏', tale(24) + '\n\n<div style="border:1px solid #888;padding:6px">状态栏</div>'],
    ['带折叠块', '<details><summary>摘要</summary>略</details>\n\n' + tale(24)],
    ['彩色对白', tale(24).replace(/“(.*?)”/g, '<span style="color:#ffd54f">“$1”</span>')],
    ['卡片自带样式表', '<style>.log{border:1px solid gray}.bar{position:absolute;top:0}.log > b{color:red}</style>' + tale(24).split('\n\n').map(line => `<p>${line}</p>`).join('') + '<div class="log"><b>日志</b></div><span class="bar">状态</span>'],
    ['标签包裹', `<content>\n${tale(24)}\n</content>`],
    ['段间不空行', tale(36, '\n')],
    ['标题与列表', '## 第一章\n\n' + tale(6) + '\n\n- 灯笼\n- 铃铛\n\n> 没有人。\n\n' + tale(18)],
    ['一整段', lines.join('').repeat(12), true],
    ['短开场白', tale(2), true],
  ]) {
    const seen = await page.evaluate(async ([content, whole]) => {
      const ct = document.getElementById('chat'), session = getActiveSession(getChar().id), kept = session.msgs, near = new Set(), far = new Set(), rows = [];
      session.msgs = [{role: 'assistant', seq: 1, content, time: 1700000000000}];
      renderChat();
      // The redraw first puts the page back where it was.
      await new Promise(resolve => setTimeout(resolve, 150));
      ct.scrollTop = (ct.scrollHeight - ct.clientHeight) / 2;
      await new Promise(resolve => setTimeout(resolve, 700));
      const view = ct.getBoundingClientRect(), walk = document.createTreeWalker(ct.querySelector('.mes_text'), NodeFilter.SHOW_TEXT);
      for (let node; (node = walk.nextNode());) {
        const passage = node.parentElement.closest('.passage'), range = document.createRange();
        if (!passage) continue;
        range.selectNodeContents(node);
        const boxes = [...range.getClientRects()].filter(box => box.width > 2 && box.bottom > view.top && box.top < view.bottom);
        if (!boxes.length) continue;
        rows.push(...boxes.map(box => [box.top, box.bottom, box.left, box.right]));
        const place = passage.getBoundingClientRect(), at = (place.top + place.bottom) / 2 / innerHeight, size = parseFloat(getComputedStyle(node.parentElement).fontSize) * (Number(getComputedStyle(passage).scale) || 1);
        if (whole || (at > 0.3 && at < 0.6)) near.add(size.toFixed(1));
        else if (at < 0.1 || at > 0.8) far.add(size.toFixed(1));
      }
      rows.sort((left, right) => left[0] - right[0]);
      session.msgs = kept;
      return {near: [...near], far: [...far], paragraphs: ct.querySelectorAll('.passage').length, outside: rows.filter(row => row[2] < 4 || row[3] > innerWidth - 4).length,
        met: rows.filter((row, i) => rows.slice(i + 1).some(next => next[0] - row[0] > 6 && next[0] < row[1] - 1)).length};
    }, [content, !!whole]);
    assert(seen.near.length === 1 && Number(seen.near[0]) > 15.9 && (whole || (seen.far.length === 1 && Math.abs(seen.far[0] - 15) < 0.1)), `${name}：亮处的字放大，暗处照旧：` + JSON.stringify(seen));
    assert(seen.met === 0 && seen.outside === 0 && (whole || seen.paragraphs > 20), `${name}：放大后不重叠、不出界，分段不丢：` + JSON.stringify(seen));
  }
}

// Passages leave alone what a card finds by its place in the message or draws itself, and an image keeps its node while
// the reply around it is written.
async function readCardMarkup(page) {
  assert.deepStrictEqual(await page.evaluate(() => {
    const box = document.getElementById('chat').appendChild(document.createElement('div')), live = document.createElement('div');
    const drawn = (text, pick) => {
      box.innerHTML = md(text, {role: 'assistant'});
      const style = getComputedStyle([...box.querySelectorAll('*')].find(node => node.textContent === pick));
      return [style.display, style.color];
    };
    const inPassage = pick => !![...box.querySelectorAll('*')].find(node => node.textContent === pick).closest('.passage');
    const image = more => {
      const next = document.createElement('div');
      next.innerHTML = md('![图](https://example.test/a.png)' + more, {role: 'assistant', preserveImages: true, closeOpenMarkers: true});
      reconcileStreamChildren(live, [...next.childNodes]);
      return live.querySelector('.card-inline-image, img');
    };
    const seen = {
      child: drawn('<style>body > .badge{display:none}</style>她说<span class="badge">隐藏</span>。', '隐藏')[0],
      sibling: drawn('<style>.tab ~ .panel{color:rgb(1, 2, 3)}</style><span class="tab">开关</span>说\n\n<div class="panel">面板</div>', '面板')[1],
      own: (drawn('<span style="display:block;padding:18px">状态栏</span>\n她说<span style="color:red">你好</span>。', '状态栏'), [inPassage('状态栏'), inPassage('你好')]),
      kept: new Set([image(''), image('她说了一句话'), image('她说了一句话' + '山路上的晚风。'.repeat(60))]).size,
    };
    box.remove();
    return seen;
  }), {child: 'none', sibling: 'rgb(1, 2, 3)', own: [false, true], kept: 1}, '卡片按位置匹配的样式、自绘的块与流式中的图片不受分段影响');
}

// Narration, dialogue, annotations and the reader's directives are told apart at a glance on every kind of picture, and
// dialogue takes a colour that is seen in it, not a small stray patch. Palettes as sampled: [colour, share, hue support].
async function readTones(page) {
  const palettes = {
    暖肤与红: [['#ebcab7', 0.135, 0.904], ['#d7b3a7', 0.149, 0.903], ['#7c232f', 0.12, 0.154], ['#80675d', 0.071, 0.904]],
    橙与暗红: [['#cc9567', 0.117, 0.491], ['#4f181e', 0.253, 0.316], ['#a27b5c', 0.114, 0.86], ['#e7cc9e', 0.073, 0.606]],
    青蓝: [['#49a2c7', 0.168, 0.348], ['#afd1d3', 0.16, 0.55], ['#5b746f', 0.052, 0.399]],
    粉底小块绿: [['#db9fb3', 0.14, 0.272], ['#b97791', 0.091, 0.275], ['#f1dccb', 0.301, 0.356], ['#c0b8cf', 0.052, 0.085], ['#c2f4ae', 0.021, 0.021]],
    橙褐: [['#84401f', 0.196, 0.405], ['#d27e4e', 0.045, 0.431], ['#a08b64', 0.187, 0.869]],
    单一蓝: [['#4a7bc7', 0.504, 1], ['#315798', 0.243, 1]],
    灰: [],
  };
  const seen = await page.evaluate(palettes => {
    document.documentElement.setAttribute('data-background', 'image');
    const tone = role => document.documentElement.style.getPropertyValue('--tone-' + role), wrong = [], hues = {};
    for (const [name, rows] of Object.entries(palettes)) {
      const clusters = rows.map(([hex, share, support]) => ({hex, share, support})), colors = rows.slice(0, 3).map(row => row[0]);
      _currentBackgroundMetrics = {luminance: 0.35, peak: '#d8d8d8'};
      _backgroundPalette = {colors, semanticColors: YeyuPure.buildSemanticPalette(clusters), clusters, field: [], neutral: !rows.length};
      for (const [mode, messageStyle, themeMode] of [['沉浸', 'immersive', 'dark'], ['气泡深色', 'bubble', 'dark'], ['气泡浅色', 'bubble', 'light']]) {
        Object.assign(D.settings, {messageStyle, themeMode, immersiveBackgroundBlur: 50});
        applyMessageStyle();
        applyConfiguredTheme();
        const [narration, quote, paren, bracket] = ['narration', 'quote', 'paren', 'bracket'].map(tone), gap = readingToneDistance,
          apart = Math.min(gap(narration, quote), gap(narration, paren), gap(quote, paren)), directive = Math.min(...[narration, quote, paren].map(other => gap(other, bracket)));
        if (apart < 0.1 || directive < 0.08) wrong.push([name, mode, apart.toFixed(3), directive.toFixed(3)].join(' '));
        if (mode === '气泡浅色' && (hexOklch(quote).L < 0.36 || Math.min(...[narration, quote, paren, bracket].map(ink => YeyuPure.contrastRatio(ink, '#b5b5bd'))) < 4.5)) wrong.push(name + ' 浅色对白近黑或对比不足 ' + quote);
        hues[name] = hexOklch(quote).H;
      }
    }
    return {wrong, pink: Math.min(Math.abs(hues.粉底小块绿 - 355), 360 - Math.abs(hues.粉底小块绿 - 355))};
  }, palettes);
  assert.deepStrictEqual(seen.wrong, [], '四类字两两分得清');
  assert(seen.pink < 15, '整张粉色的卡面，对白取粉色而不是零星的绿');
}

// Two independent halves, run side by side in a process of their own: `text` reads every surface on every picture, `light` follows the light.
(async () => {
  const half = process.argv[2];
  if (!half) {
    await Promise.all(['text', 'light'].map(name => promisify(execFile)(process.execPath, [__filename, name])));
    console.log('immersive text reads on bright, busy and dark pictures, in the page and in Risu frames');
    return;
  }
  const {page, scenario, close} = await openStreamPage({viewport: {width: 411, height: 905}, deviceScaleFactor: SCALE});
  const show = (picture, settings, risu) => scenario('显示', `
    const {char, session} = await reset({visible: true});
    const canvas = Object.assign(document.createElement('canvas'), {width: 60, height: 130}), pen = canvas.getContext('2d'), inks = ${JSON.stringify(picture)};
    for (let y = 0; y < 13; y++) for (let x = 0; x < 6; x++) { pen.fillStyle = inks[(x * 5 + y * 3) % inks.length]; pen.fillRect(x * 10, y * 10, 10, 10); }
    char.background_image = canvas.toDataURL();
    char.importMeta = {...char.importMeta, backgroundExplicit: true};
    if (${!!risu}) char.extensions = {risuai: {customScripts: [{type: 'editdisplay', in: 'PANEL', out: ${JSON.stringify(CARD + REPLY)}}]}};
    session.greetingChosen = true;
    session.msgs = [
      {role: 'user', seq: 1, content: '我把窗帘拉开，“从哪里开始？”（小声）', time: 1700000000000},
      {role: 'assistant', seq: 2, content: ${JSON.stringify(risu ? 'PANEL' : CARD + REPLY + FRONTEND)}, time: 1700000060000},
    ];
    session.nextMessageSeq = 3;
    Object.assign(D.settings, {messageStyle: 'immersive', immersiveBackgroundBlur: 50, themeMode: 'dark'}, ${JSON.stringify(settings || {})});
    setGenerationState('idle');
    applyMessageStyle();
    updateChatUI();
    renderChat();
    await applyCharBackground(char);
    if (${!!risu}) while (!document.querySelector('.risu-display-host[data-risu-ready] .risu-display-frame')) await wait(20);
    document.getElementById('chat').scrollTop = 0;
    await wait(500);
  `);
  const state = () => page.evaluate(() => {
    const frame = document.querySelector('.risu-display-frame'), root = frame ? frame.contentDocument.getElementById('risu-root') : document.querySelector('#chat .msg.char .yeyu-rich-content');
    const look = element => { const style = getComputedStyle(element); return [style.webkitTextFillColor, style.textShadow, style.boxShadow]; };
    return {
      bar: [...document.querySelectorAll('#chat .yeyu-card-frontend-bar :is(.yeyu-card-frontend-fullscreen-toggle, .yeyu-card-frontend-stop) > .ui-icon')].map(icon => [getComputedStyle(icon).color, getComputedStyle(icon).filter]),
      solid: look([...root.querySelectorAll('div')].find(element => element.textContent === '自带实底的卡片')),
      title: look(root.querySelector('summary')),
      code: getComputedStyle(root.querySelector('details[open] pre')).fontWeight,
      glow: look([...root.querySelectorAll('div')].find(element => element.textContent.startsWith('带光晕的框')))[2],
      marked: root.ownerDocument.querySelectorAll('[data-yeyu-card-block],[data-yeyu-ink],[data-yeyu-mono]').length,
    };
  });
  // Colour of the picture as shown at two heights.
  const edges = async (heights = [0.2, 0.97]) => {
    await page.evaluate(() => {
      const style = Object.assign(document.createElement('style'), {id: 'picture-only', textContent: 'body *{visibility:hidden!important;transition:none!important}.bg-layer{visibility:visible!important}'});
      document.head.append(style);
    });
    const shot = (await page.screenshot({scale: 'css'})).toString('base64');
    return page.evaluate(async ([shot, heights]) => {
      document.getElementById('picture-only').remove();
      const image = new Image();
      image.src = 'data:image/png;base64,' + shot;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), {width: image.width, height: image.height}), pen = canvas.getContext('2d');
      pen.drawImage(image, 0, 0);
      return heights.map(share => Array.from(pen.getImageData(image.width / 2 | 0, image.height * share | 0, 1, 1).data.slice(0, 3)));
    }, [shot, heights]);
  };
  // A card turns a tab on by an attribute its own styles read.
  const turnOn = () => page.evaluate(async () => {
    const frame = document.querySelector('.risu-display-frame'), doc = frame ? frame.contentDocument : document;
    const tab = [...doc.querySelectorAll('span')].find(element => element.textContent === '标签'), before = getComputedStyle(tab).webkitTextFillColor;
    tab.setAttribute('data-state', 'on');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return [before, getComputedStyle(tab).webkitTextFillColor];
  });
  try {
    // A bright scene: white clouds, sky, blossom and hills. In the all but white one there is nothing darker.
    const bright = ['#ffffff', '#7ba7d6', '#e58fb0', '#5f8f86', '#f0d3b8', '#4e7a45'], pale = ['#fdfbf7', '#e8f0fa', '#f7e6da'], busy = ['#ffffff', '#101018', '#e8c37a', '#3b6ea5', '#b03a48'], dark = ['#0c0e16', '#1c2233', '#241c2e'];
    if (half === 'text') {
      for (const [name, picture, settings, risu] of [
        ['亮图', bright], ['亮图浅色主题', bright, {themeMode: 'light'}], ['近白图', pale], ['花图', busy], ['暗图', dark],
        ['Risu 近白图', pale, null, true], ['Risu 花图浅色主题', busy, {themeMode: 'light'}, true],
      ]) {
        await show(picture, settings, risu);
        const {count, median, fifth, low} = await readTexts(page), seen = await state();
        assert(count >= 14, `${name}：须量到用户与角色正文、名字、时间和卡片内容，实得 ${count} 处`);
        const middle = picture === pale ? 3.2 : 4.5;
        assert(median >= middle && fifth >= 2.3, `${name}：笔画边一圈的对比度中位须到 ${middle}、最低 5% 须到 2.3，实得 ${median.toFixed(2)}、${fifth.toFixed(2)}`);
        assert.deepStrictEqual(low, [], `${name}：卡片自己上色的文字对垫底须达到 4.5:1`);
        assert.strictEqual(seen.bar.length, risu ? 0 : 2);
        seen.bar.forEach(([ink, halo]) => assert(halo !== 'none' && ink.match(/\d+/g).slice(0, 3).every(value => value > 200), `${name}：前端块的图标在图上是浅色并带暗影，实得 ${ink} ${halo}`));
        assert.deepStrictEqual(seen.solid, ['rgb(91, 70, 54)', 'none', 'none'], `${name}：自带实底的卡片内容保持原配色，不带沉浸阴影`);
        assert.strictEqual(seen.title[1], 'none', `${name}：卡片自定样式的内容不带沉浸阴影`);
        assert.strictEqual(seen.code, '400', `${name}：等宽内容不加粗，中英文粗细一致`);
        assert.match(seen.glow, /rgb\(255, 213, 79\).*inset/, `${name}：垫底时保留卡片自己的光晕`);
        const [off, on] = await turnOn();
        assert.notStrictEqual(off, 'rgb(90, 95, 115)', `${name}：未选中的暗色标签已提亮`);
        assert.strictEqual(on, 'rgb(32, 24, 10)', `${name}：选中后有了实底，立即恢复卡片自己的配色`);
      }
      for (const [name, picture] of [['近白图', pale], ['花图', busy], ['暗图', dark]]) {
        await show(picture, {themeMode: 'light'});
        for (const [surface, open, shut] of [['chat-tools-panel', 'toggleChatTools()', 'closeChatTools(false)'], ['sidebar', 'setSidebarOpen(true)', 'setSidebarOpen(false)'], ['app-prompt-modal', "void appConfirm('清空后不能恢复。', '清空当前对话？', '清空')", 'handleNativeBack()']]) {
          await page.evaluate(open);
          await page.waitForTimeout(450);
          const {count, low} = await readTexts(page, surface);
          assert(count >= 2 && !low.length, `${name}：${surface} 的文字须达到 4.5:1，实得 ${count} 处 ${JSON.stringify(low)}`);
          await page.evaluate(shut);
          await page.waitForTimeout(350);
        }
      }
      return;
    }
    // The picture keeps its own light; only the foot of the page, under the composer, sinks into shade.
    for (const [name, colour] of [['白图', '#ffffff'], ['蓝图', '#3b6ea5'], ['暗图', '#241c2e']]) {
      await show([colour]);
      const given = colour.match(/\w\w/g).map(value => parseInt(value, 16)), [upper, foot] = await edges();
      upper.forEach((value, at) => assert(Math.abs(value - given[at]) <= 8, `${name}：画面不压暗，实得 ${upper}`));
      foot.forEach((value, at) => assert(value < given[at] * 0.6 + 2, `${name}：底部沉入暗处，实得 ${foot}`));
    }
    // About half a screen is lit around the message being read, and what is lit stands nearer; the light moves with the
    // reader. A card on screen or an open message is lit itself and leaves the light around it as it was.
    await page.evaluate(() => {
      const char = getChar(), session = getActiveSession(char.id);
      session.msgs = Array.from({length: 14}, (_, i) => ({role: i % 2 ? 'assistant' : 'user', seq: i + 1, time: 1700000000000 + i, content: `第${i + 1}句。` + '山路上的晚风。'.repeat(12)}));
      session.nextMessageSeq = 15;
      renderChat();
    });
    // Prose is parted at every line break, and a mark that spans lines holds in each part.
    assert.deepStrictEqual(await page.evaluate(() => {
      const box = document.createElement('div');
      box.innerHTML = md('开头。\n~~删去一\n\n删去二~~', {role: 'assistant'});
      return [...box.children].map(node => [node.className, node.textContent, node.querySelector('del')?.textContent || '']);
    }), [['passage', '开头。', ''], ['passage', '删去一', '删去一'], ['passage', '删去二', '删去二']], '跨行的删除线在每一段都在');
    const light = top => page.evaluate(async top => {
      const ct = document.getElementById('chat');
      ct.scrollTop = top < 0 ? ct.scrollHeight : top;
      await new Promise(resolve => setTimeout(resolve, 700));
      const rows = [...ct.querySelectorAll(':scope > .msg')], lit = rows.filter(node => Number(getComputedStyle(node).opacity) === 1);
      const nearer = rows.filter(node => [...node.querySelectorAll('.passage')].every(part => getComputedStyle(part).scale === '1')), share = lit.reduce((sum, node) => sum + node.offsetHeight, 0) / chatReadableHeight(ct);
      return {lit: lit.map(node => Number(node.getAttribute('mesid'))), nearer: nearer.map(node => Number(node.getAttribute('mesid'))), share, all: lit.length === rows.length};
    }, top);
    const last = await light(-1), first = await light(0), middle = await light(700);
    // Once the light has settled nothing keeps a drawing surface of its own: an animation of opacity or scale would, over or not.
    assert.deepStrictEqual(await page.evaluate(() => document.getElementById('chat').getAnimations({subtree: true})
      .filter(motion => motion.effect.getKeyframes().some(frame => 'opacity' in frame || 'scale' in frame)).map(motion => motion.id)), [], '灯光停稳后不留透明度或缩放动画');
    assert(last.nearer.includes(13) && first.nearer.includes(0), '停在两端时最末与最前一条在亮处：' + JSON.stringify([last, first]));
    [last, first, middle].forEach(seen => {
      assert.deepStrictEqual(seen.nearer, seen.lit, '亮到哪就放大到哪：' + JSON.stringify(seen));
      assert(!seen.all && seen.share > 0.3 && seen.share < 0.75, '短消息约亮半屏：' + JSON.stringify(seen));
    });
    assert(!middle.lit.includes(0) && !middle.lit.includes(13), '点亮的位置随阅读移动：' + JSON.stringify(middle));
    // A message longer than the screen is lit all through, and its passages stand nearer but for the ends. Scrolling
    // through it writes nothing to the page, which is what keeps it smooth, and a redraw does not put the light out.
    // A reply still being written is left at its size until it is whole.
    const long = await page.evaluate(async () => {
      const ct = document.getElementById('chat'), main = document.getElementById('sheld'), session = getActiveSession(getChar().id), row = () => ct.querySelector('[mesid="5"]');
      const kept = session.msgs[5].content, frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      session.msgs[5].content = Array(24).fill('山路上的晚风。'.repeat(8)).join('\n\n');
      renderChat();
      ct.scrollTop = row().offsetTop + 900;
      await new Promise(resolve => setTimeout(resolve, 700));
      const box = ct.getBoundingClientRect(), passages = [...row().querySelectorAll('.passage')].map(node => ({at: (node.getBoundingClientRect().top + node.offsetHeight / 2 - box.top) / box.height, near: getComputedStyle(node).scale === '1'})).filter(node => node.at > 0 && node.at < 1);
      const seen = {opacity: getComputedStyle(row()).opacity, others: getComputedStyle(ct.querySelector('[mesid="3"]')).opacity, nearer: passages.filter(node => node.near).map(node => node.at), farther: passages.filter(node => !node.near).map(node => node.at)};
      let writes = 0;
      const count = records => { writes += records.filter(record => !record.target.closest('#chat-rail')).length; }, watch = new MutationObserver(count);
      watch.observe(main, {subtree: true, attributes: true, childList: true});
      for (let i = 0; i < 20; i++) { ct.scrollTop += 12; await frame(); }
      await frame();
      count(watch.takeRecords());
      watch.disconnect();
      row().replaceWith(row().cloneNode(true));
      await frame();
      await frame();
      const redrawn = getComputedStyle(row()).opacity;
      const near = () => [...ct.querySelectorAll('[mesid="13"] .passage')].filter(node => getComputedStyle(node).scale === '1').length;
      const bubble = ct.querySelector('[mesid="13"] .msg-bubble');
      bubble.classList.add('stream-active-bubble');
      ct.scrollTop = ct.scrollHeight;
      await new Promise(resolve => setTimeout(resolve, 700));
      const whole = [near()];
      bubble.classList.remove('stream-active-bubble');
      await new Promise(resolve => setTimeout(resolve, 500));
      whole.push(near());
      session.msgs[5].content = kept;
      renderChat();
      return {...seen, writes, redrawn, whole};
    });
    assert([long.opacity === '1', Number(long.others) < 0.6, long.nearer.length > 2, long.nearer.some(at => at < 0.35), long.nearer.some(at => at > 0.6), long.farther.length, long.farther.every(at => at < 0.2 || at > 0.75)].every(Boolean), '长消息整条点亮，两端以内的段落一起放大：' + JSON.stringify(long));
    assert.deepStrictEqual([long.writes, long.redrawn, long.whole], [0, '1', [0, 1]], '在长消息里滚动不改页面，重绘后仍然亮着，回复写完才放大：' + JSON.stringify(long));
    await readSizes(page);
    await readCardMarkup(page);
    await page.evaluate(() => renderChat());
    // With portraits on stage the list starts lower on the page, and the shade goes with it.
    const stage = await page.evaluate(async () => {
      const node = document.getElementById('expression-stage');
      node.hidden = false;
      await new Promise(resolve => setTimeout(resolve, 300));
      const tops = ['reading-shade', 'chat'].map(id => document.getElementById(id).offsetTop);
      node.hidden = true;
      await new Promise(resolve => setTimeout(resolve, 300));
      return tops;
    });
    assert(stage[0] === stage[1] && stage[1] > 60, '立绘在场时暗影与正文对齐：' + stage);
    const beside = (id, content) => page.evaluate(async ([id, content]) => {
      const ct = document.getElementById('chat'), session = getActiveSession(getChar().id), look = () => ({
        span: document.getElementById('reading-shade').dataset.span, dim: [...ct.querySelectorAll(':scope > .msg')].filter(node => Number(getComputedStyle(node).opacity) < 0.6).length});
      if (content) session.msgs[id].content += content;
      else toggleMessageActions(id);
      if (content) renderChat();
      const row = ct.querySelector(`[mesid="${id}"]`);
      ct.scrollTop = row.offsetTop + row.offsetHeight + 40;
      await new Promise(resolve => setTimeout(resolve, 700));
      const away = look();
      // Scrolled back until just the end of it shows at the top.
      ct.scrollTop = row.offsetTop + row.offsetHeight - 60;
      await new Promise(resolve => setTimeout(resolve, 700));
      return {away, shown: look(), opacity: getComputedStyle(row).opacity};
    }, [id, content]);
    for (const [name, seen] of [['点开的消息', await beside(4)], ['卡片前端', await beside(7, FRONTEND)]])
      assert(seen.opacity === '1' && seen.shown.span !== 'all' && seen.shown.span === seen.away.span && seen.shown.dim > 0, `${name}滑进屏幕时自己点亮，周围的明暗照旧：` + JSON.stringify(seen));
    // A picture that arrives after the conversation is drawn turns the light on without a scroll.
    assert.deepStrictEqual(await page.evaluate(async () => {
      const dim = () => Number(getComputedStyle(document.querySelector('#chat [mesid="0"]')).opacity) < 0.6;
      getActiveSession(getChar().id).msgs[7].content = getActiveSession(getChar().id).msgs[13].content = '她停下脚步。';
      renderChat();
      document.getElementById('chat').scrollTop = document.getElementById('chat').scrollHeight;
      markBackgroundPresence(false);
      await new Promise(resolve => setTimeout(resolve, 500));
      const without = dim();
      markBackgroundPresence(true);
      await new Promise(resolve => setTimeout(resolve, 700));
      return {without, dimmed: dim(), lit: getComputedStyle(document.querySelector('#chat [mesid="13"]')).opacity};
    }), {without: false, dimmed: true, lit: '1'}, '背景晚到时点亮随之就位');
    // Prose is larger on a picture, and the page keeps the reader's place when one comes or goes.
    const moved = await page.evaluate(async () => {
      const ct = document.getElementById('chat'), session = getActiveSession(getChar().id), settled = () => new Promise(resolve => setTimeout(resolve, 700));
      session.msgs.forEach(message => { message.content = '山路上的晚风。'.repeat(150); });
      renderChat();
      ct.scrollTop = ct.scrollHeight / 2;
      await settled();
      // The character under the eye, which is where the reader is in a paragraph of any length.
      const mark = document.caretRangeFromPoint(140, chatReadingLine(ct));
      mark.setEnd(mark.startContainer, mark.startOffset + 1);
      const at = () => { const box = mark.getBoundingClientRect(); return (box.top + box.bottom) / 2; }, before = at(), seen = [];
      for (const present of [false, true]) { markBackgroundPresence(present); await settled(); seen.push(Math.abs(at() - before)); }
      return seen;
    });
    assert(moved.every(distance => distance < 3), '背景出现或消失时读到的那个字留在原处：' + moved);
    await show(['#ffffff'], {immersiveBackgroundBlur: 0});
    assert.deepStrictEqual(await edges([0.02, 0.97]), [[255, 255, 255], [255, 255, 255]], '模糊为 0 时显示原图');
    await show(bright, {messageStyle: 'bubble'});
    const bubble = await state();
    assert.deepStrictEqual([bubble.title[0], bubble.title[2]], ['rgb(122, 127, 147)', 'none'], '气泡模式保持卡片原样');
    await show(bright);
    await page.evaluate(() => { D.settings.messageStyle = 'bubble'; applyMessageStyle(); });
    assert.strictEqual((await state()).marked, 0, '离开沉浸模式后不留标记');
    await readTones(page);
  } finally {
    await close();
  }
})().catch(error => {
  console.error(error.stack || error);
  process.exit(1);
});
