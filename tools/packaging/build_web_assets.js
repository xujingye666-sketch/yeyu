'use strict';

// Builds the WebView assets that ship in the APK from app/src/main/assets, which stays the source of truth.
// The classic scripts index.html lists are merged in order into js/yeyu-core.js: first-party files minified
// with their top-level names kept (globals, inline handlers and `.toString()`-serialized functions resolve as
// in the source tree), vendor files verbatim with their license text. The first-party stylesheets it lists
// from css/ are minified and merged in order into css/yeyu-core.css, beside them, so their relative URLs
// resolve as before; vendor stylesheets stay where they are. Every other file is copied byte for byte, so
// path-loaded scripts and workers keep their URLs. The output depends only on the source tree and
// the pinned esbuild; the build refuses trees whose merge would change behaviour.
//
//   node tools/packaging/build_web_assets.js --out <dir> [--source <assets dir>]
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { parseScript, visitNodes } = require('../qa/classic_globals');
const { collectProtectedPrompts } = require('../qa/protected_prompts');

const ROOT = path.resolve(__dirname, '../..');
const SOURCE_ASSETS = path.join(ROOT, 'app/src/main/assets');
const CORE_BUNDLE = 'js/yeyu-core.js';
const CORE_STYLES = 'css/yeyu-core.css';
const SCRIPT_TAG = /<script defer src="(js\/[^"]+\.js)"><\/script>\n/g;
// Only stylesheets directly in css/ are first-party; css/vendor/ is not matched.
const STYLE_TAG = /<link rel="stylesheet" href="(css\/[^/"]+\.css)">\n/g;
// `esnext` keeps the source syntax as written: nothing is lowered, so no helper is injected.
const MINIFY = { minify: true, target: 'esnext', charset: 'utf8', legalComments: 'inline' };
// Stylesheets lose whitespace and comments only: syntax minification would rewrite custom property text
// that scripts read (`120ms` -> `.12s`) and fold rules into selector lists that scripts look up by selectorText.
const STYLE_MINIFY = { ...MINIFY, minify: false, minifyWhitespace: true, loader: 'css' };

// The output is only reproducible with the esbuild the lock file pins.
function checkPinnedEsbuild() {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const pinned = lock.packages && lock.packages['node_modules/esbuild'] && lock.packages['node_modules/esbuild'].version;
  if (pinned !== esbuild.version) throw new Error(`已安装 esbuild ${esbuild.version}，锁文件要求 ${pinned}；请先运行 npm ci`);
}

// The tags `pattern` matches must form one contiguous block, which the merged file's tag replaces.
function readTagList(html, pattern, kind) {
  const tags = [...html.matchAll(pattern)];
  if (!tags.length) throw new Error(`index.html 没有${kind}清单`);
  const block = tags.map((match) => match[0]).join('');
  if (!html.includes(block)) throw new Error(`index.html 的${kind}必须连续排列`);
  return { block, files: tags.map((match) => match[1]) };
}

function declaredGlobalNames(sourceCode) {
  return sourceCode.scopeManager.globalScope.variables.filter((variable) => variable.defs.length).map((variable) => variable.name);
}

// An immediately invoked function, `(function () {})()` or `(function () {}).call(this)`, runs its body at load.
function runsAtLoad(fn) {
  const parent = fn.parent;
  if (!parent) return false;
  if (parent.type === 'CallExpression' && parent.callee === fn) return true;
  return (
    parent.type === 'MemberExpression' &&
    parent.object === fn &&
    ['call', 'apply'].includes(parent.property.name) &&
    parent.parent.type === 'CallExpression' &&
    parent.parent.callee === parent
  );
}

// Merging separate classic scripts into one changes three things: a file-level 'use strict' would cover
// every later file, a later file's functions are hoisted, and its let/const/class sit in the temporal dead
// zone instead of being absent. Only load-time `typeof` probes can observe the last two.
function mergeHazards(file, sourceCode) {
  const errors = [];
  const loadTypeofs = [];
  const first = sourceCode.ast.body[0];
  if (first && first.type === 'ExpressionStatement' && first.directive === 'use strict')
    errors.push(`${file}: 文件级 'use strict' 合并后会作用到其后所有文件，请移入 IIFE`);
  visitNodes(sourceCode, sourceCode.ast, (node) => {
    if (/Function/.test(node.type)) return runsAtLoad(node);
    if (node.type === 'ClassBody') return false;
    if (node.type === 'UnaryExpression' && node.operator === 'typeof' && node.argument.type === 'Identifier')
      loadTypeofs.push({ name: node.argument.name, line: node.loc.start.line });
  });
  return { errors, loadTypeofs };
}

function laterDeclarationProbes(analyses) {
  const declaredAt = new Map();
  analyses.forEach(({ globals }, index) => globals.forEach((name) => declaredAt.set(name, index)));
  return analyses.flatMap(({ file, loadTypeofs }, index) =>
    loadTypeofs
      .filter(({ name }) => declaredAt.get(name) > index)
      .map(({ name, line }) => `${file}:${line}: 加载时 typeof ${name} 会探测到后续文件的声明，合并后结果改变`)
  );
}

// Serialized functions run in another realm and reach each other by their declared names, so a function
// declaration that is serialized (directly, or from an array mapped through `.toString()`) must be global,
// where minification keeps names. Variables merely holding a function are fine: the body is self-contained.
function serializedFunctionHazards(file, sourceCode) {
  const errors = [];
  const resolved = new Map(
    sourceCode.scopeManager.scopes.flatMap((scope) => scope.references).map((reference) => [reference.identifier, reference.resolved])
  );
  const check = (identifier) => {
    const variable = resolved.get(identifier);
    if (variable && variable.scope.type !== 'global' && variable.defs.some((def) => def.type === 'FunctionName'))
      errors.push(`${file}:${identifier.loc.start.line}: 被序列化的函数 ${identifier.name} 不是全局声明，压缩会改名`);
  };
  const callsToString = (node) => {
    let found = false;
    visitNodes(sourceCode, node, (child) => {
      if (child.type === 'MemberExpression' && !child.computed && child.property.name === 'toString') found = true;
    });
    return found;
  };
  visitNodes(sourceCode, sourceCode.ast, (node) => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression' || node.callee.computed) return;
    const { object, property } = node.callee;
    if (property.name === 'toString' && object.type === 'Identifier') check(object);
    if (property.name === 'map' && object.type === 'ArrayExpression' && node.arguments.some(callsToString))
      object.elements.filter((element) => element && element.type === 'Identifier').forEach(check);
  });
  return errors;
}

function minifyFirstParty(file, code, options = MINIFY) {
  const result = esbuild.transformSync(code, { ...options, sourcefile: file });
  if (result.warnings.length) throw new Error(`${file}: ${result.warnings.map((warning) => warning.text).join('; ')}`);
  return result.code;
}

function customProperties(css) {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:([^;{}]*)/g)].map((match) => `${match[1]}:${match[2].trim()}`);
}

// In one merged sheet a later file's @import or @charset is no longer at the top, so the browser drops it.
// Scripts read custom properties as text, so their values must survive minification exactly.
function minifyStylesheet(file, code) {
  const minified = minifyFirstParty(file, code, STYLE_MINIFY);
  const atRule = minified.match(/(?:^|[;}])\s*@(import|charset)\b/i);
  if (atRule) throw new Error(`${file}: 合并后 @${atRule[1]} 不再位于样式表开头，浏览器会忽略它`);
  const before = customProperties(code);
  const after = customProperties(minified);
  const changed = after.find((declaration, index) => declaration !== before[index]);
  if (changed !== undefined || after.length !== before.length)
    throw new Error(`${file}: 压缩改变了 CSS 变量的取值${changed ? `：${changed}` : ''}`);
  return minified;
}

function isVendor(file) {
  return file.startsWith('js/vendor/');
}

// Everything the build needs from one first-party file, so its syntax tree can be released at once.
function analyzeScript(file, code) {
  const sourceCode = parseScript(code, file);
  const { errors, loadTypeofs } = mergeHazards(file, sourceCode);
  errors.push(...serializedFunctionHazards(file, sourceCode));
  return { file, code, globals: declaredGlobalNames(sourceCode), loadTypeofs, errors };
}

function topLevelNamesKept({ file, globals }, minifiedCode) {
  const kept = declaredGlobalNames(parseScript(minifiedCode, file)).sort().join(',');
  return kept === [...globals].sort().join(',') ? [] : [`${file}: 压缩改变了顶层声明名`];
}

function checkProtectedPrompts(source, minified) {
  // Only the repository's own assets carry the protected prompts; other trees are build fixtures.
  if (fs.realpathSync(source) !== fs.realpathSync(SOURCE_ASSETS)) return [];
  const overrides = {};
  for (const [file, code] of minified) if (file.startsWith('js/app/')) overrides[`app/src/main/assets/${file}`] = code;
  const original = collectProtectedPrompts(ROOT);
  const built = collectProtectedPrompts(ROOT, overrides);
  const errors = [...built.errors];
  for (const kind of ['constants', 'assistant']) {
    const left = original[kind];
    const right = built[kind];
    if (left.size !== right.size || [...left].some(([key, value]) => right.get(key) !== value))
      errors.push(`压缩改变了受保护默认 Prompt（${kind}）`);
  }
  return errors;
}

function copyTree(source, out, skip) {
  for (const entry of fs.readdirSync(source, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const from = path.join(source, entry.name);
    const to = path.join(out, entry.name);
    if (entry.isDirectory()) {
      copyTree(from, to, skip);
    } else if (!skip(from)) {
      fs.mkdirSync(out, { recursive: true });
      fs.copyFileSync(from, to);
    }
  }
}

function buildWebAssets({ source = SOURCE_ASSETS, out }) {
  if (!out) throw new Error('缺少输出目录 --out');
  checkPinnedEsbuild();
  const sourceRoot = path.resolve(source);
  const outRoot = path.resolve(out);
  if (outRoot === sourceRoot || outRoot.startsWith(sourceRoot + path.sep)) throw new Error('输出目录不能位于源资源目录内');
  const html = fs.readFileSync(path.join(sourceRoot, 'index.html'), 'utf8');
  const { block, files } = readTagList(html, SCRIPT_TAG, ' defer 脚本');
  const styles = readTagList(html, STYLE_TAG, '自有样式表');
  const scripts = files.map((file) => {
    const code = fs.readFileSync(path.join(sourceRoot, file), 'utf8');
    return isVendor(file) ? { file, code } : analyzeScript(file, code);
  });
  const firstParty = scripts.filter((script) => script.globals);
  const errors = [...firstParty.flatMap((script) => script.errors), ...laterDeclarationProbes(firstParty)];
  if (errors.length) throw new Error(errors.join('\n'));

  const minified = new Map(firstParty.map(({ file, code }) => [file, minifyFirstParty(file, code)]));
  errors.push(
    ...firstParty.flatMap((script) => topLevelNamesKept(script, minified.get(script.file))),
    ...checkProtectedPrompts(sourceRoot, minified)
  );
  if (errors.length) throw new Error(errors.join('\n'));
  // A newline after each file ends any trailing line comment; `;` keeps an unterminated last statement
  // of one file from joining the next file's leading parenthesis.
  const bundle = scripts.map(({ file, code }) => `${minified.get(file) ?? code}\n;`).join('\n') + '\n';
  const stylesheet = styles.files
    .map((file) => minifyStylesheet(file, fs.readFileSync(path.join(sourceRoot, file), 'utf8')))
    .join('\n');

  fs.rmSync(outRoot, { recursive: true, force: true });
  // A merged file stays on disk only when some script loads it by path.
  const pathLoaded = pathLoadedFiles(sourceRoot);
  const merged = new Set([...files, ...styles.files].map((file) => path.join(sourceRoot, file)));
  copyTree(sourceRoot, outRoot, (file) => merged.has(file) && !pathLoaded.has(file));
  for (const [file, text] of [[CORE_BUNDLE, bundle], [CORE_STYLES, stylesheet]]) {
    fs.mkdirSync(path.dirname(path.join(outRoot, file)), { recursive: true });
    fs.writeFileSync(path.join(outRoot, file), text);
  }
  const packagedHtml = html
    .replace(block, `<script defer src="${CORE_BUNDLE}"></script>\n`)
    .replace(styles.block, `<link rel="stylesheet" href="${CORE_STYLES}">\n`);
  fs.writeFileSync(path.join(outRoot, 'index.html'), packagedHtml);
  return {
    files: files.length,
    bundleBytes: Buffer.byteLength(bundle),
    styles: styles.files.length,
    stylesBytes: Buffer.byteLength(stylesheet),
  };
}

// Paths written in script source as 'core/x.js', 'vendor/x.js', 'workers/x.js' (optionally with a leading
// 'js/') or 'css/x.css'.
function pathLoadedFiles(sourceRoot) {
  const found = new Set();
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.name.endsWith('.js') && !file.includes(`${path.sep}vendor${path.sep}`)) {
        const code = fs.readFileSync(file, 'utf8');
        for (const match of code.matchAll(/['"`](?:js\/)?((?:core|app|vendor|workers)\/[\w.-]+\.js)['"`]/g))
          found.add(path.join(sourceRoot, 'js', match[1]));
        for (const match of code.matchAll(/['"`](css\/[\w.-]+\.css)['"`]/g)) found.add(path.join(sourceRoot, match[1]));
      }
    }
  };
  visit(path.join(sourceRoot, 'js'));
  return found;
}

module.exports = { CORE_BUNDLE, CORE_STYLES, SOURCE_ASSETS, buildWebAssets };

if (require.main === module) {
  const args = process.argv.slice(2);
  const option = (name) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
  };
  try {
    const summary = buildWebAssets({ source: option('--source') || SOURCE_ASSETS, out: option('--out') });
    console.log(`web assets built: ${summary.files} scripts -> ${CORE_BUNDLE} (${summary.bundleBytes} bytes)`);
    console.log(`web assets built: ${summary.styles} stylesheets -> ${CORE_STYLES} (${summary.stylesBytes} bytes)`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
