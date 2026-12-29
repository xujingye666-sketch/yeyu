'use strict';
// Renders random CBS templates with RisuAI's engine (@panpka/rapidcbs) and with core/risu-cbs.js, and compares the
// text and the chat variables they leave. The generator writes what cards write; it leaves out what
// docs/RISU_REFERENCE.md lists as different from upstream, erasing macros, functions defined inside other tags, and
// fractional powers, whose last digit the two maths libraries round differently.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const [packageRoot, count = '60000', firstSeed = '1'] = process.argv.slice(2);
if (!packageRoot) throw new Error('Pass the unpacked @panpka/rapidcbs package directory.');
const root = path.resolve(__dirname, '../..');

const NOW = 1700000123456;
const character = {
  name: 'Bob',
  nickname: 'Bobby',
  firstMessage: 'Welcome {{user}}!',
  personality: 'Kind to {{user}} {{#func own}}own{{/func}}',
  description: 'Desc of {{char}} {{getvar::a}}',
  scenario: 'Cafe {{call::own}} {{#when::1}}w{{/when}}',
  exampleDialogue: '{{user}}: hi',
};
const texts = {
  userName: 'Alice',
  charName: 'Bobby',
  persona: 'Persona for {{user}}',
  mainPrompt: 'Main {{char}}',
  globalNote: 'Note',
  authorNote: 'Author {{user}}',
  greetingIndex: '-1',
  greeting: character.firstMessage,
  personality: character.personality,
  description: character.description,
  scenario: character.scenario,
  exampleMsg: character.exampleDialogue,
};
const messages = [
  { role: 'user', data: 'Hello {{char}}', time: 1700000000000 },
  { role: 'char', data: 'Hi {{user}}', time: 1700000060000 },
  { role: 'user', data: 'x {{getvar::a}}', time: 1700000100000 },
];
const defaults = { a: '1', b: 'text', c: '[1,2,3]', n: '5' };
const globals = { toggle_t: '1', g: 'glob' };
let written = {};
const readChat = (name) => written[name] ?? defaults[name];
const readGlobal = (name) => globals[name];

const host = {
  getText: (key) => texts[key],
  getBool: () => false,
  getListLen: (key) => (key.startsWith('message') ? messages.length : 0),
  getListItem: (key, at) =>
    key === 'messages' ? JSON.stringify(messages[at]) : messages[at]?.[key === 'messageTexts' ? 'data' : 'role'],
  setChatVar: (key, value) => void (written[key] = String(value)),
  getChatVar: readChat,
  getGlobalVar: readGlobal,
  getCurrIndex: () => 2,
  getLastMsg: (role, end) => messages.slice(0, end).findLastIndex((message) => message.role === role),
  getMsgTime: (at) => messages[at]?.time,
  isModuleEnabled: () => false,
  getModuleAsset: () => undefined,
  getModuleAssetLen: () => undefined,
  now: () => NOW,
  random: () => 0.37,
};

// ---- templates ----
let state = 0;
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (list) => list[Math.floor(random() * list.length)];
const chance = (share) => random() < share;
const words = (text) => text.split(' ');
const VARS = words('a b c n z');
const NUMBERS = [...words('0 1 2 3 -1 2.5 10 abc true false null'), ''];
const TEXTS = ['hi', '山路', 'a b', 'Hello', '1', '0', 'true', ' pad ', 'A', 'x,y'];
const LISTS = ['[1,2,3]', '["a","b"]', '[]', 'a§b§c', '["1","",{"k":"v"} ]', '[[1,2],[3]]', 'not json'];
const PLAIN = words(
  'user char role lastmessage lastmessageid previouscharchat previoususerchat chatindex firstmsgindex isfirstmsg blank ' +
    'br bo bc decbo decbc cbr personality description scenario persona mainprompt globalnote authornote ' +
    'exampledialogue unixtime isodate isotime history userhistory charhistory history::role messageunixtimearray'
);
const PAIRS = words('greater less greaterequal lessequal equal notequal remaind and or fixnum');
const SINGLES = words(
  'floor round ceil abs not tonumber tohex fromhex length lower upper capitalize reverse trim unicodeencode unicodedecode'
);
const LIST_EDITS = words('arraypush arraysplice makearray filter sum max min average all any join split');
const SUMS = ['1+2', '2*3-1', '$a+1', '@g', '(1+2)*3', '2^3^2', '1/0', '5%3', '1<2&&0', '!1', '$n>=5||0'];
const DATES = ['1700000000000', '0', '1600000000000', 'abc', '1700000000'];

const argument = (depth) =>
  depth <= 0 || chance(0.5) ? pick([pick(NUMBERS), pick(TEXTS), pick(LISTS), pick(VARS)]) : text(depth - 1, 2);
const number = (depth) => (depth <= 0 || chance(0.6) ? pick(NUMBERS) : macro(depth - 1));
const condition = (depth) => pick([number(depth), `{{equal::{{getvar::a}}::${pick(['1', '2'])}}}`, '{{getvar::a}}']);
const padding = () => pick(['', '', '\n', ' ', '\n\n  ']);
function macro(depth) {
  return pick([
    () => `{{getvar::${pick(VARS)}}}`,
    () => `{{setvar::${pick(VARS)}::${argument(depth)}}}`,
    () => `{{addvar::${pick(['a', 'n', 'z'])}::${pick(['1', '2', '-3'])}}}`,
    () => `{{setdefaultvar::${pick(VARS)}::${pick(TEXTS)}}}`,
    () => `{{settempvar::${pick(['x', 'y'])}::${argument(depth)}}}`,
    () => `{{tempvar::${pick(['x', 'y'])}}}`,
    () => `{{getglobalvar::${pick(['g', 'toggle_t', 'none'])}}}`,
    () => `{{${pick(PLAIN)}}}`,
    () => `{{${pick(PAIRS)}::${number(depth)}::${number(depth)}}}`,
    () => `{{pow::${pick(['2', '3', 'abc'])}::${pick(['0', '2', '10'])}}}`,
    () => `{{${pick(SINGLES)}::${argument(depth)}}}`,
    () => `{{? ${pick([...SUMS, number(depth) + '+1'])}}}`,
    () => `{{calc::${pick(['1+2*3', '$n-1', '4/2'])}}}`,
    () => `{{arraylength::${pick(LISTS)}}}`,
    () => `{{arrayelement::${pick(LISTS)}::${pick(['0', '1', '-1', '9'])}}}`,
    () => `{{element::${pick(['{"k":"v","m":1}', '["a","b"]', '[1,2]'])}::${pick(['k', '0', 'm'])}}}`,
    () => `{{${pick(LIST_EDITS)}::${pick(LISTS)}::${pick(['0', '1', 'unique', ',', '-'])}::${pick(['1', 'z'])}}}`,
    () => `{{replace::${argument(depth)}::${pick(['a', 'l', ' '])}::${pick(['_', ''])}}}`,
    () => `{{${pick(['contains', 'startswith', 'endswith'])}::${argument(depth)}::${pick(['a', 'h'])}}}`,
    () => `{{${pick(['date', 'time'])}::${pick(['YYYY-MM-DD', 'HH:mm:ss', 'YYYY'])}::${pick(DATES)}}}`,
    () => pick(['{{randint::1::9}}', '{{range::[1,4]}}', '{{dictelement::{"a":"q"}::a}}', '{{random::p::q}}']),
    () => `{{call::${pick(['f', 'h'])}::${argument(depth)}}}`,
    () => (chance(0.1) ? `{{return::${pick(TEXTS)}}}` : '{{makedict::a=1::b=2}}'),
  ])();
}
function whenHeader(depth) {
  const test = () => condition(depth - 1);
  return pick([
    () => ` ${test()}`,
    () => `::${test()}`,
    () => `::not::${test()}`,
    () => `::${test()}::${pick(['and', 'or', 'is', 'isnot'])}::${test()}`,
    () => `::${pick(NUMBERS)}::${pick(['>', '<', '>=', '<='])}::${pick(NUMBERS)}`,
    () => `::${pick(VARS)}::${pick(['vis', 'visnot'])}::${pick(['1', 'text'])}`,
    () => `::t::${pick(['tis', 'tisnot'])}::1`,
    () => pick(['::toggle::t', '::var::a']),
    () => `::${pick(['keep', 'legacy'])}::${test()}`,
  ])();
}
function block(depth) {
  const body = () => padding() + text(depth - 1, 3) + padding();
  return pick([
    ...Array(5).fill(() => `{{#when${whenHeader(depth)}}}${body()}${chance(0.5) ? '{{:else}}' + body() : ''}{{/when}}`),
    ...Array(2).fill(() => `{{#if ${condition(depth)}}}${body()}{{/if}}`),
    () => `{{#if_pure ${condition(depth)}}}${body()}{{/if_pure}}`,
    ...Array(2).fill(
      () =>
        `{{#each ${chance(0.2) ? '::keep ' : ''}${pick(LISTS)} as i${depth}}}` +
        `${padding()}{{slot::i${depth}}}${text(depth - 1, 2)}{{/each}}`
    ),
() =>
      depth < 3
        ? macro(depth)
        : `{{#func ${pick(['f', 'h'])}}}${pick(['', '{{arg::1}}'])}${text(depth - 1, 2)}{{/func}}`,
    () => `{{#${pick(['pure', 'puredisplay', 'escape'])}}}${padding()}${macro(0)}${pick(TEXTS)}{{/}}`,
    () => `{{#code}}${text(depth - 1, 2)}\\n{{/}}`,
  ])();
}
function text(depth, most) {
  let out = '';
  for (let left = 1 + Math.floor(random() * most); left > 0; left--)
    out += chance(0.35) ? pick(TEXTS) : depth <= 0 || chance(0.65) ? macro(depth) : block(depth);
  return out;
}

(async () => {
  const reference = await import(pathToFileURL(path.resolve(packageRoot, 'dist/index.js')).href);
  await reference.initPanpkaRcbs(fs.readFileSync(path.resolve(packageRoot, 'dist/rcbs.wasm')), host);
  const local = {};
  const source = fs.readFileSync(path.join(root, 'app/src/main/assets/js/core/risu-cbs.js'), 'utf8');
  new Function('target', source + ';installYeyuRisuCBS(target);')(local);
  const outcome = (render) => {
    written = {};
    return { text: render(), variables: { ...written } };
  };
  const expected = (template, runVar) =>
    outcome(() => {
      try {
        const text = reference.rcbsChatParser(template, { runVar, budget: { depth: 1000, alloc: 1 << 20 } });
        // risuUnescape, which upstream applies where the text is shown or sent.
        return text.replace(/[\uE9B8-\uE9BF]/g, (mark) => '{}()<>:;'[mark.charCodeAt(0) - 0xe9b8]);
      } catch (error) {
        // parser.svelte.ts answers this way.
        if (String(error.message).includes('depth budget')) return 'ERROR: Call stack limit reached';
        if (String(error.message).includes('alloc budget')) return null;
        throw error;
      }
    });
  const actual = (template, runVar) =>
    outcome(() =>
      local.YeyuRisuCBS.evaluate(template, {
        runVar,
        getChatVar: readChat,
        setChatVar: host.setChatVar,
        getGlobalVar: readGlobal,
        messages,
        chatIndex: 2,
        character,
        characterName: 'Bobby',
        userName: 'Alice',
        firstMessageIndex: -1,
        persona: texts.persona,
        mainPrompt: texts.mainPrompt,
        globalNote: texts.globalNote,
        authorNote: texts.authorNote,
        now: NOW,
        random: host.random,
      })
    );
  state = Number(firstSeed);
  const started = Date.now();
  let compared = 0,
    differing = 0;
  for (let index = 0; index < Number(count); index++) {
    const template = text(3, 4),
      runVar = index % 2 === 0,
      wanted = expected(template, runVar);
    if (wanted.text === null) continue;
    compared++;
    const got = actual(template, runVar);
    try {
      assert.deepStrictEqual(got, wanted);
    } catch {
      if (++differing <= 10) console.log(JSON.stringify({ template, runVar, wanted, got }));
    }
  }
  console.log(JSON.stringify({ compared, differing, seconds: (Date.now() - started) / 1000 }));
  process.exitCode = differing ? 1 : 0;
})();
