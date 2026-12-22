'use strict';

// Keeps the lint and type gates from being bypassed: runs after `eslint` in `npm run lint` and enforces
// tools/qa/lint_policy.js.
//
// - Every linted file resolves every policy rule exactly as the policy states (no override block may
//   loosen or drop one), unused disable directives are errors, and the npm scripts are the policy's.
// - No inline `eslint` configuration or disable comments; a `/* global */` comment may only name
//   something another file really provides. No @ts suppressions and no `any` in type-checked files.
// - eslint-suppressions.json only holds the structural rules, and no file's count ever grows: every
//   recorded version on the first-parent history, and the working tree, is compared with the one before.
//   A renamed file keeps at most the counts of the file it came from.
// - Every script sits under a lint target or a directory the policy names as unlinted, and every
//   classic-script global is used somewhere.
// - tsconfig.json keeps the policy's typed files and every strict option.
const fs = require('node:fs');
const path = require('node:path');
const { execFile, execFileSync } = require('node:child_process');
const { isDeepStrictEqual, promisify } = require('node:util');
const { ESLint } = require('eslint');
const globals = require('globals');
const { parseScript } = require('./classic_globals');
const policy = require('./lint_policy');

const ROOT = path.resolve(__dirname, '../..');
const SUPPRESSIONS = 'eslint-suppressions.json';
const SCRIPT = /\.[cm]?js$/;
// UMD wrappers probe module, require or process from browser scripts behind `typeof`.
const ENVIRONMENT_GLOBALS = { ...globals.builtin, ...globals.browser, ...globals.worker, ...globals.node };
const INLINE_ESLINT = /^\s*eslint(?:-disable|-enable|-env)?(?:\s|$)|^\s*eslint-disable-(?:next-)?line\b/;
const INLINE_GLOBAL = /^\s*globals?\s+([\s\S]*?)(?:\s--\s[\s\S]*)?$/;
const TS_DIRECTIVE = /@ts-(?:ignore|expect-error|nocheck)\b/;
const STRICT_FAMILY = [
  'noImplicitAny',
  'noImplicitThis',
  'strictNullChecks',
  'strictFunctionTypes',
  'strictBindCallApply',
  'strictPropertyInitialization',
  'strictBuiltinIteratorReturn',
  'useUnknownInCatchVariables',
  'alwaysStrict',
];

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
const gitAsync = async (...args) =>
  (await promisify(execFile)('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })).stdout;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const errors = [];

// The comment and unused-global checks both walk the classic scripts; parse each file once.
const parsed = new Map();
function parseOnce(text, file) {
  if (!parsed.has(file)) parsed.set(file, parseScript(text, file));
  return parsed.get(file);
}
const under = (file, dirs) => dirs.some((dir) => file === dir || file.startsWith(`${dir}/`));

function trackedFiles() {
  const listed = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0');
  return listed.filter((file) => file && fs.existsSync(path.join(ROOT, file)));
}

// Words of every tracked text file, vendor included, counted per file.
function wordIndex(files) {
  const index = new Map();
  for (const file of files) {
    if (!/\.(?:js|html|java|json)$/.test(file) || file === SUPPRESSIONS) continue;
    for (const word of new Set(read(file).match(/[\w$]+/g) || [])) {
      const paths = index.get(word);
      if (paths) paths.push(file);
      else index.set(word, [file]);
    }
  }
  return index;
}

// JSDoc type expressions that TypeScript reads as `any`.
function looseJsdocType(comment) {
  // Line prefixes of a multi-line block (` * `) are not part of any type.
  return (comment.replace(/^[ \t]*\*/gm, '').match(/\{[^{}]*\}/g) || []).some((braces) => {
    // String literal types may spell any word, `"any"` included.
    const type = braces.slice(1, -1).replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
    return /\bany\b/.test(type) || /(?:^|[<(,|:[])\s*[*?]\s*(?:\[\s*\]\s*)*(?:$|[>),|\]])/.test(type);
  });
}

// Names of a `/* global a, b:writable c */` comment, separated by commas or whitespace as ESLint reads them.
function declaredGlobals(comment) {
  const declared = comment.type === 'Block' && comment.value.match(INLINE_GLOBAL);
  if (!declared) return [];
  return declared[1]
    .replace(/\s*:\s*/g, ':')
    .split(/[\s,]+/)
    .map((part) => part.split(':')[0])
    .filter(Boolean);
}

// Whether `text` can make `name` global: an unindented top-level declaration or assignment, or a property
// assignment such as `root.name =` or `parent.name =`. A name declared inside a function never qualifies.
function definesName(text, name) {
  const escaped = name.replace(/\$/g, '\\$');
  return new RegExp(
    `^(?:(?:var|let|const|(?:async\\s+)?function\\*?|class)\\s+${escaped}(?![\\w$])|${escaped}\\s*=(?!=))|` +
      `\\.${escaped}\\s*=(?!=)`,
    'm'
  ).test(text);
}

// A declared global is real when the runtime provides it, another file makes it global (a vendor export
// or a page global), or this file does, as test fixtures do.
function providedGlobal(name, file, words, text) {
  if (Object.hasOwn(ENVIRONMENT_GLOBALS, name)) return true;
  if ((words.get(name) || []).some((other) => other !== file && definesName(read(other), name))) return true;
  return definesName(text, name);
}

function checkComments(files, typed, words) {
  for (const file of files) {
    const text = read(file);
    const checkJs = typed.has(file);
    for (const comment of parseOnce(text, file).getAllComments()) {
      const where = `${file}:${comment.loc.start.line}`;
      if (INLINE_ESLINT.test(comment.value))
        errors.push(`${where} 禁止行内 ESLint 配置或豁免注释；例外请改 tools/qa/lint_policy.js 并写明理由`);
      for (const name of declaredGlobals(comment))
        if (!providedGlobal(name, file, words, text))
          errors.push(`${where} /* global ${name} */ 既不由其他文件提供，也未在本文件赋值，不能用来掩盖未定义引用`);
      if (!checkJs) continue;
      if (TS_DIRECTIVE.test(comment.value)) errors.push(`${where} 类型检查文件禁止 @ts 豁免指令`);
      if (comment.type === 'Block' && comment.value.startsWith('*') && looseJsdocType(comment.value))
        errors.push(`${where} JSDoc 类型不得使用 any、* 或 ?；开放 JSON 用 OpenRecord`);
    }
  }
}

async function checkConfig(eslint, files) {
  // The policy alone, resolved by ESLint, is what every file must get.
  const expected = (
    await new ESLint({ cwd: ROOT, overrideConfigFile: true, overrideConfig: [{ rules: policy.rules }] })
      .calculateConfigForFile(path.join(ROOT, 'eslint.config.js'))
  ).rules;
  const rules = Object.keys(policy.rules);
  for (const file of files) {
    const config = await eslint.calculateConfigForFile(path.join(ROOT, file));
    // ESLint's isPathIgnored uses this same missing-config result.
    if (config === undefined) {
      errors.push(`${file} 被 ESLint 忽略；自有脚本必须进入检查`);
      continue;
    }
    if (config.linterOptions?.reportUnusedDisableDirectives !== 2)
      errors.push(`${file}: reportUnusedDisableDirectives 必须为 error`);
    // A processor decides what source the rules see, so it could hand them nothing.
    if (config.processor) errors.push(`${file}: 不得配置 processor`);
    const actual = config.rules || {};
    for (const rule of rules)
      if (!isDeepStrictEqual(actual[rule], expected[rule]))
        errors.push(`${file}: 规则 ${rule} 被改成 ${JSON.stringify(actual[rule])}，须与 lint_policy.js 一致`);
  }
}

function checkScripts() {
  const scripts = JSON.parse(read('package.json')).scripts || {};
  for (const [name, command] of Object.entries(policy.scripts))
    if (scripts[name] !== command) errors.push(`package.json: ${name} 脚本必须是「${command}」`);
}

function checkCoverage(scripts) {
  for (const file of scripts)
    if (!under(file, policy.lintTargets) && !under(file, policy.unlintedScripts))
      errors.push(`${file} 不在 lint_policy.js 的检查目录内`);
}

async function suppressionAt(revision) {
  try {
    return JSON.parse(await gitAsync('show', `${revision}:${SUPPRESSIONS}`));
  } catch {
    return {};
  }
}

// Paths renamed between two trees, new path -> old paths. NUL-separated output keeps non-ASCII paths raw.
async function renames(...range) {
  const moved = new Map(),
    fields = (await gitAsync('diff', '-M', '--name-status', '-z', ...range)).split('\0');
  for (let index = 0; fields[index]; ) {
    const status = fields[index];
    if (status[0] === 'R') moved.set(fields[index + 2], [fields[index + 1]]);
    index += /^[RC]/.test(status) ? 3 : 2;
  }
  return moved;
}

// A file moved in the working tree but not yet staged is untracked, so git cannot pair it: it may take
// over the counts of any baselined file that is gone from disk.
function unstagedRenames(previous, current, moved) {
  const gone = Object.keys(previous).filter((file) => !fs.existsSync(path.join(ROOT, file)));
  if (!gone.length) return moved;
  const untracked = new Set(git('ls-files', '-z', '--others', '--exclude-standard').split('\0'));
  for (const file of Object.keys(current)) if (!moved.has(file) && untracked.has(file)) moved.set(file, gone);
  return moved;
}

function validateSuppressions(label, rows) {
  for (const [file, rules] of Object.entries(rows))
    for (const [rule, entry] of Object.entries(rules))
      if (!Number.isInteger(entry?.count) || entry.count < 0) errors.push(`${label}: ${file} 的 ${rule} 计数不是非负整数`);
}

function ruleTotals(suppressions) {
  const totals = {};
  for (const rules of Object.values(suppressions))
    for (const [rule, { count }] of Object.entries(rules)) totals[rule] = (totals[rule] || 0) + count;
  return totals;
}

function compareSuppressions(label, before, after, moved) {
  const countIn = (rows, file, rule) => (rows[file] && rows[file][rule] ? rows[file][rule].count : 0);
  for (const [file, rules] of Object.entries(after)) {
    for (const [rule, { count }] of Object.entries(rules)) {
      const previous = Math.max(
        countIn(before, file, rule),
        ...(moved.get(file) || []).map((source) => countIn(before, source, rule))
      );
      if (count > previous) errors.push(`${label}: ${file} 的 ${rule} 基线由 ${previous} 增至 ${count}；基线只降不升`);
    }
  }
  const totalsBefore = ruleTotals(before);
  for (const [rule, total] of Object.entries(ruleTotals(after))) {
    const previous = totalsBefore[rule] || 0;
    if (total > previous) errors.push(`${label}: ${rule} 基线总数由 ${previous} 增至 ${total}`);
  }
}

// Reads history a few commits at a time; each entry only depends on its own commit and the one before.
async function suppressionHistory(commits) {
  const history = [];
  for (let start = 0; start < commits.length; start += 6) {
    const batch = commits.slice(start, start + 6).map(async (commit, offset) => {
      const parent = commits[start + offset - 1];
      const [rows, moved] = await Promise.all([suppressionAt(commit), parent ? renames(parent, commit) : new Map()]);
      return { commit, rows, moved };
    });
    history.push(...(await Promise.all(batch)));
  }
  return history;
}

async function checkSuppressions() {
  const current = fs.existsSync(path.join(ROOT, SUPPRESSIONS)) ? JSON.parse(read(SUPPRESSIONS)) : {};
  for (const [file, rules] of Object.entries(current))
    for (const rule of Object.keys(rules))
      if (!policy.structureRuleIds.includes(rule)) errors.push(`${SUPPRESSIONS}: ${file} 的 ${rule} 属零容忍规则，不得进入基线`);
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') {
    errors.push('浅克隆缺少基线历史，无法核对 eslint-suppressions.json 只降不升；请完整拉取历史');
    return;
  }
  // The first version is the frozen baseline; from then on each version is checked against the last.
  const commits = git('log', '--first-parent', '--reverse', '--format=%H', '--', SUPPRESSIONS).split('\n').filter(Boolean);
  let previous = null;
  for (const { commit, rows, moved } of await suppressionHistory(commits)) {
    validateSuppressions(`提交 ${commit.slice(0, 8)}`, rows);
    if (previous) compareSuppressions(`提交 ${commit.slice(0, 8)}`, previous, rows, moved);
    previous = rows;
  }
  validateSuppressions('工作区', current);
  if (previous)
    compareSuppressions('工作区', previous, current, unstagedRenames(previous, current, await renames(commits.at(-1))));
}

// Classic scripts share one global scope, so no-unused-vars cannot see a top-level name that no other
// file uses. Inline handlers and HTML strings name functions as text, so any other occurrence counts.
function checkClassicGlobals(words) {
  const html = read('app/src/main/assets/index.html');
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="(js\/(?:core|app)\/[^"]+\.js)"/g)].map(
    (match) => `app/src/main/assets/${match[1]}`
  );
  for (const file of scripts) {
    const text = read(file),
      sourceCode = parseOnce(text, file),
      ownWords = new Map();
    for (const word of text.match(/[\w$]+/g) || []) ownWords.set(word, (ownWords.get(word) || 0) + 1);
    for (const variable of sourceCode.scopeManager.globalScope.variables) {
      if (!variable.defs.length) continue;
      // A use as code, a mention in this file's own strings (inline handlers), or any other file.
      const used =
        variable.references.some((reference) => !reference.init) ||
        ownWords.get(variable.name) > 1 ||
        (words.get(variable.name) || []).some((other) => other !== file && !other.includes('/vendor/'));
      if (!used)
        errors.push(`${file}:${variable.identifiers[0].loc.start.line} 经典脚本全局 ${variable.name} 无人使用`);
    }
  }
}

// The type gate may grow but never drop the policy's files, relax strictness, or fall back to `any`
// (only the documented OpenRecord alias in globals.d.ts names it).
function typedFiles() {
  const config = JSON.parse(read('tsconfig.json'));
  const options = config.compilerOptions || {};
  if (config.extends) errors.push('tsconfig.json: 不得用 extends 继承其他配置');
  for (const flag of ['strict', 'checkJs', 'noEmit', 'noImplicitReturns', 'noFallthroughCasesInSwitch'])
    if (options[flag] !== true) errors.push(`tsconfig.json: ${flag} 必须为 true`);
  for (const flag of STRICT_FAMILY)
    if (flag in options && options[flag] !== true) errors.push(`tsconfig.json: 不得关闭 ${flag}`);
  for (const flag of ['skipLibCheck', 'noCheck'])
    if (options[flag]) errors.push(`tsconfig.json: 不得开启 ${flag}`);
  const files = config.files || [];
  for (const file of policy.typedFiles)
    if (!files.includes(file)) errors.push(`tsconfig.json: ${file} 必须保留在类型检查范围内`);
  for (const file of files.filter((name) => name.endsWith('.d.ts'))) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '));
    code.split('\n').forEach((line, index) => {
      const statement = line.replace(/\/\/.*$/, '');
      if (/\bany\b/.test(statement) && !/^type OpenRecord = /.test(statement))
        errors.push(`${file}:${index + 1} 类型声明不得使用 any；开放 JSON 用 OpenRecord`);
    });
  }
  return new Set(files.filter((file) => file.endsWith('.js')));
}

async function main() {
  const files = trackedFiles();
  const scripts = files.filter((file) => SCRIPT.test(file));
  const linted = scripts.filter((file) => under(file, policy.lintTargets));
  const words = wordIndex(files);
  checkComments(linted, typedFiles(), words);
  await checkConfig(new ESLint({ cwd: ROOT }), linted);
  checkScripts();
  checkCoverage(scripts);
  await checkSuppressions();
  checkClassicGlobals(words);
  if (errors.length) {
    console.error(`lint guard failed:\n${errors.map((error) => `- ${error}`).join('\n')}`);
    process.exitCode = 1;
    return;
  }
  console.log(`lint guard passed (${linted.length} files)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
