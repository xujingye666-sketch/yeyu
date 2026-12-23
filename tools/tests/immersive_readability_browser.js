'use strict';

// Immersive text on a picture has to read against the pixels really drawn next to it. Prose, names and times stand on
// the picture with a dark halo, so what counts is the ring along their strokes; what cards colour themselves has none
// and is held to 4.5:1 on its backing, in the page and in the frame of a Risu message. The picture itself is only
// turned down: evenly, no further than a white one needs, and hardly at all when it is dark. Blur 0, bubbles and card
// blocks with a ground of their own stay as they are.
const assert = require('assert');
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
async function readTexts(page) {
  const texts = await page.evaluate(() => {
    const docs = [[document, document.getElementById('chat'), 0, 0]].concat([...document.querySelectorAll('.risu-display-frame')].map(frame => {
      const at = frame.getBoundingClientRect();
      return [frame.contentDocument, frame.contentDocument.body, at.left, at.top];
    }));
    const pen = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
    const rgba = colour => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); const p = pen.getImageData(0, 0, 1, 1).data; return [p[0], p[1], p[2], p[3] / 255]; };
    const top = document.getElementById('chat').getBoundingClientRect();
    return docs.flatMap(([doc, root, dx, dy]) => {
      const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT), found = [];
      for (let node; (node = walker.nextNode());) {
        const element = node.parentElement;
        if (!node.data.trim() || element.closest('style,svg,.risu-display-source,.yeyu-card-frontend,details:not([open]) > :not(summary)')) continue;
        const computed = getComputedStyle(element);
        let opacity = 1;
        for (let at = element; at; at = at.parentElement) opacity *= Number(getComputedStyle(at).opacity);
        const range = doc.createRange();
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].map(rect => [rect.left + dx, rect.top + dy, rect.width, rect.height])
          .filter(rect => rect[2] > 3 && rect[1] >= top.top && rect[1] + rect[3] <= top.bottom);
        if (rects.length && computed.visibility === 'visible' && opacity > 0.05) {
          const ink = rgba(computed.webkitTextFillColor);
          found.push({text: node.data.trim().slice(0, 12), ink: ink.slice(0, 3), alpha: ink[3] * opacity, halo: computed.textShadow !== 'none', rects});
        }
      }
      return found;
    });
  });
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
    const prose = [], low = [];
    texts.forEach(row => row.rects.forEach(([left, top, width, height]) => {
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

(async () => {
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
      bar: [...document.querySelectorAll('#chat .yeyu-card-frontend-bar :is(.yeyu-card-frontend-label, .yeyu-card-frontend-fullscreen-toggle, .yeyu-card-frontend-stop)')].map(look),
      solid: look([...root.querySelectorAll('div')].find(element => element.textContent === '自带实底的卡片')),
      title: look(root.querySelector('summary')),
      code: getComputedStyle(root.querySelector('details[open] pre')).fontWeight,
      glow: look([...root.querySelectorAll('div')].find(element => element.textContent.startsWith('带光晕的框')))[2],
      marked: root.ownerDocument.querySelectorAll('[data-yeyu-card-block],[data-yeyu-ink],[data-yeyu-mono]').length,
    };
  });
  // Mean colour of the picture as shown, near its top and near its bottom edge.
  const edges = async () => {
    await page.evaluate(() => {
      const style = Object.assign(document.createElement('style'), {id: 'picture-only', textContent: 'body *{visibility:hidden!important;transition:none!important}.bg-layer{visibility:visible!important}'});
      document.head.append(style);
    });
    const shot = (await page.screenshot({scale: 'css'})).toString('base64');
    return page.evaluate(async shot => {
      document.getElementById('picture-only').remove();
      const image = new Image();
      image.src = 'data:image/png;base64,' + shot;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), {width: image.width, height: image.height}), pen = canvas.getContext('2d');
      pen.drawImage(image, 0, 0);
      return [20, image.height - 20].map(y => Array.from(pen.getImageData(image.width / 2 | 0, y, 1, 1).data.slice(0, 3)));
    }, shot);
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
      assert.strictEqual(seen.bar.length, risu ? 0 : 3);
      seen.bar.forEach(([ink, halo]) => assert(halo !== 'none' && ink.match(/\d+/g).slice(0, 3).every(value => value > 200), `${name}：前端块顶栏在图上用浅色字与暗影，实得 ${ink} ${halo}`));
      assert.deepStrictEqual(seen.solid, ['rgb(91, 70, 54)', 'none', 'none'], `${name}：自带实底的卡片内容保持原配色，不带沉浸阴影`);
      assert.strictEqual(seen.title[1], 'none', `${name}：卡片自定样式的内容不带沉浸阴影`);
      assert.strictEqual(seen.code, '400', `${name}：等宽内容不加粗，中英文粗细一致`);
      assert.match(seen.glow, /rgb\(255, 213, 79\).*inset/, `${name}：垫底时保留卡片自己的光晕`);
      const [off, on] = await turnOn();
      assert.notStrictEqual(off, 'rgb(90, 95, 115)', `${name}：未选中的暗色标签已提亮`);
      assert.strictEqual(on, 'rgb(32, 24, 10)', `${name}：选中后有了实底，立即恢复卡片自己的配色`);
    }
    // The picture keeps its colours and is turned down evenly: white to 0.7, a dark one by a light dim only.
    for (const [name, colour, least, most] of [['白图', '#ffffff', 0.69, 0.72], ['蓝图', '#3b6ea5', 0.75, 0.82], ['暗图', '#241c2e', 0.75, 0.82]]) {
      await show([colour]);
      const given = colour.match(/\w\w/g).map(value => parseInt(value, 16));
      (await edges()).forEach(seen => seen.forEach((value, at) => assert(value >= given[at] * least - 2 && value <= given[at] * most + 2,
        `${name}：整张图按 ${least}–${most} 保色压暗，实得 ${seen}`)));
    }
    await show(['#ffffff'], {immersiveBackgroundBlur: 0});
    assert.deepStrictEqual(await edges(), [[255, 255, 255], [255, 255, 255]], '模糊为 0 时显示原图');
    await show(bright, {messageStyle: 'bubble'});
    const bubble = await state();
    assert.deepStrictEqual([bubble.title[0], bubble.title[2]], ['rgb(122, 127, 147)', 'none'], '气泡模式保持卡片原样');
    await show(bright);
    await page.evaluate(() => { D.settings.messageStyle = 'bubble'; applyMessageStyle(); });
    assert.strictEqual((await state()).marked, 0, '离开沉浸模式后不留标记');
  } finally {
    await close();
  }
  console.log('immersive text reads on bright, busy and dark pictures, in the page and in Risu frames');
})().catch(error => {
  console.error(error.stack || error);
  process.exit(1);
});
