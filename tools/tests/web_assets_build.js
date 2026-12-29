'use strict';

// The packaged web assets: rebuilt output is byte-identical, ships one merged script and one merged
// first-party stylesheet in place of the source lists, keeps every path-loaded script, vendor stylesheet and
// other asset as-is, and the build refuses sources whose merge or minification would change behaviour.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { CORE_BUNDLE, CORE_STYLES, SOURCE_ASSETS, buildWebAssets } = require('../packaging/build_web_assets');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'yeyu-web-assets-'));

function listFiles(root) {
  const out = [];
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(file);
      else out.push(path.relative(root, file).split(path.sep).join('/'));
    }
  };
  visit(root);
  return out.sort();
}

function writeTree(root, files) {
  for (const [relative, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), text);
  }
}

function syntheticTree(name, scripts, styles = { 'css/a.css': 'a{color:red}' }, styleTags = Object.keys(styles)) {
  const root = path.join(scratch, name);
  const links = styleTags.map((file) => `<link rel="stylesheet" href="${file}">\n`).join('');
  const tags = Object.keys(scripts).map((file) => `<script defer src="${file}"></script>\n`).join('');
  writeTree(root, { 'index.html': `<!DOCTYPE html><html><head>\n${links}${tags}</head><body></body></html>\n`, ...styles, ...scripts });
  return root;
}

const OWN_STYLES = ['tokens', 'base', 'components', 'responsive', 'native', 'workflows', 'ui', 'extensions', 'chat', 'risu'].map((name) => `css/${name}.css`);
const VENDOR_STYLES = 'css/vendor/fontawesome-6.7.2/css/all.min.css';

try {
  const first = path.join(scratch, 'first');
  const second = path.join(scratch, 'second');
  buildWebAssets({ source: SOURCE_ASSETS, out: first });
  buildWebAssets({ source: SOURCE_ASSETS, out: second });
  const files = listFiles(first);
  assert.deepEqual(listFiles(second), files);
  for (const file of files)
    assert.ok(fs.readFileSync(path.join(first, file)).equals(fs.readFileSync(path.join(second, file))), `rebuild differs: ${file}`);

  const html = fs.readFileSync(path.join(first, 'index.html'), 'utf8');
  assert.deepEqual([...html.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map((match) => match[1]), [CORE_BUNDLE]);
  assert.ok(!files.some((file) => file.startsWith('js/app/')), 'merged app scripts must not ship separately');
  for (const file of ['js/core/risu-lua-worker.js', 'js/workers/risu-regex-worker.js', 'js/vendor/wasmoon-1.16.0.js', 'js/vendor/pdf-4.7.76.js'])
    assert.ok(files.includes(file), `path-loaded script missing: ${file}`);
  for (const file of files.filter((name) => !['index.html', CORE_BUNDLE, CORE_STYLES].includes(name)))
    assert.ok(fs.readFileSync(path.join(first, file)).equals(fs.readFileSync(path.join(SOURCE_ASSETS, file))), `copied asset changed: ${file}`);

  // The source lists the vendor sheet, then the first-party sheets in cascade order; the package keeps the vendor
  // sheet and puts the merged sheet where the first-party ones were.
  const sourceHtml = fs.readFileSync(path.join(SOURCE_ASSETS, 'index.html'), 'utf8');
  const stylesheetLinks = (text) => [...text.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((match) => match[1]);
  assert.deepEqual(stylesheetLinks(sourceHtml), [VENDOR_STYLES, ...OWN_STYLES]);
  assert.deepEqual(stylesheetLinks(html), [VENDOR_STYLES, CORE_STYLES]);
  assert.ok(files.includes(CORE_STYLES) && !OWN_STYLES.some((file) => files.includes(file)), 'merged stylesheets must not ship separately');
  assert.ok(files.includes('css/vendor/source-han-serif-2.003R/YeyuSerifSC-Bold.subset.woff2'), 'fonts the merged sheet loads ship');
  const styles = fs.readFileSync(path.join(first, CORE_STYLES), 'utf8');
  const markers = ['--bg-base:', 'url(vendor/source-han-serif-2.003R/YeyuSerifSC-SemiBold.subset.woff2)', 'url(#empty-home-moon-fill)', '.risu-display-host{'];
  const positions = markers.map((marker) => styles.indexOf(marker));
  assert.ok(positions.every((position) => position >= 0), `merged sheet lost a rule: ${markers[positions.indexOf(-1)]}`);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'merged sheet keeps the source order');
  // Scripts read token text and look rules up by selectorText, so values and rules stay as written.
  const motionFast = fs.readFileSync(path.join(SOURCE_ASSETS, 'css/tokens.css'), 'utf8').match(/--motion-fast:\s*([^;]+);/);
  assert.ok(motionFast && styles.includes(`--motion-fast:${motionFast[1].trim()};`), 'custom property text stays verbatim');
  assert.match(styles, /(^|\})\.yeyu-card-media-missing\{/, 'media fallback rule keeps its own selector');
  const sourceBytes = OWN_STYLES.reduce((sum, file) => sum + fs.statSync(path.join(SOURCE_ASSETS, file)).size, 0);
  assert.ok(Buffer.byteLength(styles) < sourceBytes, 'merged sheet is minified');
  const bundle = fs.readFileSync(path.join(first, CORE_BUNDLE), 'utf8');
  assert.ok(bundle.includes('see rpack-SOURCE.txt and rpack-AGPL-3.0.txt'), 'vendor license notes must stay in the bundle');
  assert.ok(bundle.includes(fs.readFileSync(path.join(SOURCE_ASSETS, 'js/vendor/mvu-worker-vendor-source-1.0.0.js'), 'utf8')), 'vendor files are merged verbatim');

  const merged = buildWebAssets({
    source: syntheticTree(
      'ok',
      {
        'js/app/a.js': 'function laterCaller() { return laterValue + helperName(); }\n// trailing comment',
        'js/app/b.js': '(function () { var longLocalName = 2; window.helperName = function () { return longLocalName; }; })()',
        'js/app/c.js': "let laterValue = 1; var frameSheet = 'css/b.css';",
      },
      { 'css/a.css': 'a::before { content: "@import" }', 'css/b.css': 'b { color: blue }' }
    ),
    out: path.join(scratch, 'ok-out'),
  });
  assert.equal(merged.files, 3);
  assert.deepEqual(listFiles(path.join(scratch, 'ok-out', 'css')), ['b.css', 'yeyu-core.css'], 'a stylesheet a script loads by path still ships');
  const mergedCode = fs.readFileSync(path.join(scratch, 'ok-out', CORE_BUNDLE), 'utf8');
  assert.match(mergedCode, /function laterCaller\(\)/);
  assert.doesNotMatch(mergedCode, /longLocalName/);
  const context = {};
  require('node:vm').runInNewContext(`var window = this;\n${mergedCode};\nresult = laterCaller();`, context);
  assert.equal(context.result, 3);

  const refusals = [
    [{ 'js/app/a.js': "'use strict';\nvar x = 1;" }, /文件级 'use strict'/],
    [{ 'js/app/a.js': "var hasLater = typeof laterThing !== 'undefined';", 'js/app/b.js': 'const laterThing = 1;' }, /typeof laterThing/],
    [{ 'js/core/a.js': "(function (root) { root.ready = typeof laterFn === 'function'; })(this);", 'js/app/b.js': 'function laterFn() {}' }, /typeof laterFn/],
    [{ 'js/app/a.js': '(function () { function body() {} window.src = body.toString(); })();' }, /被序列化的函数 body/],
  ];
  refusals.forEach(([scripts, message], index) => {
    assert.throws(() => buildWebAssets({ source: syntheticTree(`bad-${index}`, scripts), out: path.join(scratch, `bad-${index}-out`) }), message);
  });
  const script = { 'js/app/a.js': 'var x = 1;' };
  const styleRefusals = [
    [{ 'css/a.css': 'a{color:red}', 'css/b.css': '@import url("c.css");\nb{color:blue}' }, undefined, /@import/],
    [{ 'css/a.css': 'a{color:red}', 'css/b.css': '@charset "utf-8";\nb{color:blue}' }, undefined, /@charset/],
    [{ 'css/a.css': 'a{color:red' }, undefined, /css\/a\.css/],
    [{ 'css/a.css': ":root { --font-serif: 'Yeyu Serif', serif; }" }, undefined, /CSS 变量的取值/],
    [{ 'css/a.css': 'a{}', 'css/b.css': 'b{}', 'css/vendor/v.css': 'v{}' }, ['css/a.css', 'css/vendor/v.css', 'css/b.css'], /自有样式表必须连续排列/],
    [{}, [], /没有自有样式表清单/],
  ];
  styleRefusals.forEach(([styles, tags, message], index) => {
    const source = syntheticTree(`bad-style-${index}`, script, styles, tags);
    assert.throws(() => buildWebAssets({ source, out: path.join(scratch, `bad-style-${index}-out`) }), message);
  });
  console.log('web assets build: deterministic, merged, refusals hold');
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
