'use strict';
// A notice that sends the user somewhere (「设置 → 参数」) has to name what the pages really show: every step of
// every path written in the app must be a page, tab, button or field name on screen.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const espree = require('espree');

const assets = path.resolve(__dirname, '../../app/src/main/assets');

const clean = text => text.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/\s+/g, ' ').trim();
const html = fs.readFileSync(path.join(assets, 'index.html'), 'utf8');
const names = new Set();
for (const match of html.matchAll(/>([^<>]+)</g)) names.add(clean(match[1]));
for (const match of html.matchAll(/aria-label="([^"]+)"/g)) names.add(clean(match[1]));

const literals = [];
const appDir = path.join(assets, 'js', 'app');
for (const name of fs.readdirSync(appDir).filter(file => file.endsWith('.js'))) {
  const source = fs.readFileSync(path.join(appDir, name), 'utf8');
  for (const token of espree.tokenize(source, { ecmaVersion: 'latest', loc: true })) {
    if (token.type !== 'String' && token.type !== 'Template') continue;
    literals.push({ where: name + ':' + token.loc.start.line, text: token.value });
    // Labels the scripts draw themselves, such as the tasks under 任务模型.
    names.add(clean(token.value.replace(/^['"`]|['"`]$/g, '')));
    for (const match of token.value.matchAll(/>([^<>]+)</g)) names.add(clean(match[1]));
  }
}
html.split('\n').forEach((line, index) => literals.push({ where: 'index.html:' + (index + 1), text: line }));

// The first step of a path has to open onto the second, and a field a notice sends the user to has to be on that page.
const between = (from, to) => {
  const start = html.indexOf(from);
  assert.ok(start >= 0 && html.indexOf(to, start) > start, '页面结构变了，找不到 ' + from);
  return html.slice(start, html.indexOf(to, start));
};
const labels = (part, pattern) => Array.from(part.matchAll(pattern), match => clean(match[1]));
const settings = between('id="settings-modal"', 'id="st-api"'),
  memory = between('id="memory-manager-modal"', 'id="memory-entry-modal"');
const openings = {
  设置: labels(settings, /<strong>([^<]+)</g).concat(labels(settings, /role="tabpanel" aria-label="([^"]+)"/g)),
  记忆: labels(memory, /role="tabpanel" aria-label="([^"]+)"/g),
};
const params = between('id="st-params"', 'id="st-routes"');
for (const [part, field] of [
  [params, '上下文上限'],
  [params, '回复长度上限'],
  [params, '文风检查上限'],
  [memory.slice(memory.indexOf('aria-label="整理设置"')), '摘要长度上限'],
  [between('id="st-image"', 'id="st-speech"'), '提示词处理方式'],
  [between('id="wheel-manager-modal"', 'id="wb-modal"'), '人物志长度上限'],
  [settings.slice(settings.indexOf('aria-label="内容"')), '朗读范围'],
])
  assert.ok(part.includes('>' + field + '<') || part.includes('aria-label="' + field + '"'), '提示指向的页面上没有「' + field + '」');

let paths = 0;
const unknown = [];
for (const { where, text } of literals)
  for (const match of text.matchAll(/「([^「」]*→[^「」]*)」/g)) {
    paths++;
    for (const step of match[1].split('→').map(part => part.trim()))
      if (!names.has(step)) unknown.push(where + ' 「' + match[1] + '」：没有「' + step + '」');
    const [page, step] = match[1].split('→').map(part => part.trim());
    if (openings[page] && !openings[page].includes(step))
      unknown.push(where + ' 「' + match[1] + '」：「' + step + '」不在「' + page + '」里');
  }
assert.ok(paths > 20, '没有扫到提示里的页面路径，检查本身失效');
assert.deepStrictEqual(unknown, [], '提示指向了页面上不存在的名字');
// A path written any other way escapes the check above.
const loose = literals.filter(({ text }) => /(?:设置|预设|记忆|转盘|世界书)(?:管理)? ?(?:→|>|») ?[一-龥]/.test(text.replace(/「[^「」]*」/g, '')));
assert.deepStrictEqual(loose.map(row => row.where), [], '页面路径统一写成「设置 → 参数」');
console.log('notice paths: ' + paths + ' checked');
