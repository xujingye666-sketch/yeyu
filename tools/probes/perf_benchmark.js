'use strict';

// Reproducible load and render benchmark. One run measures one asset tree (the source tree, a built tree or a
// baseline worktree) over the same deterministic library; `compare` turns two run reports into a before/after
// table. Scope and limits are documented in the probe table of docs/RELEASE_CHECKLIST.md.
//
//   node tools/probes/perf_benchmark.js run --assets <assets dir> --label <name> [--seed-assets <assets dir>]
//        --card <heavy ST card.png> --card <Risu card.png> [--runs 5] [--cpu 4] [--out <dir>]
//   node tools/probes/perf_benchmark.js compare <before.json> <after.json> [--markdown <file>]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {loadPlaywright, listenOnBrowserSafePort} = require('../tests/source');

const ROOT = path.resolve(__dirname, '../..');
const PIXEL_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.wav': 'audio/wav', '.woff2': 'font/woff2',
  '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8'};

function parseArgs(argv) {
  const out = {_: [], card: []};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const key = arg.slice(2), value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error('缺少参数值：' + arg);
    i++;
    if (key === 'card') out.card.push(value);
    else out[key] = value;
  }
  return out;
}

// One origin for every tree a run serves, so IndexedDB written by the seeding tree is the database the measured
// tree opens (IndexedDB is per origin). The served root is switched between phases, never the port.
function createSwitchableServer() {
  const http = require('http');
  const server = http.createServer((request, response) => {
    const relative = decodeURIComponent(String(request.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.resolve(server.root, relative), inside = path.relative(server.root, file);
    if (inside.startsWith('..') || path.isAbsolute(inside) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      response.writeHead(404, {'Cache-Control': 'no-store'}).end();
      return;
    }
    response.writeHead(200, {'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
    fs.createReadStream(file).pipe(response);
  });
  return server;
}

// Installed before every document: records the first frame showing the chat (or the empty app) and the moment
// startup's own readiness flag turns true, both on the navigation clock.
function installStartupClock() {
  const clock = window.__benchClock = {firstPaint: null, ready: null};
  const tick = () => {
    try {
      const loaded = typeof D === 'object' && D !== null && Array.isArray(D.characters);
      if (loaded && clock.firstPaint === null) {
        const host = document.getElementById('chat-messages');
        const hasChar = D.currentCharId && D.characters.some(row => row && row.id === D.currentCharId);
        if (!hasChar || (host && host.querySelector('[data-msg-idx]'))) clock.firstPaint = performance.now();
      }
      if (loaded && clock.ready === null && typeof _streamDraftsLoaded !== 'undefined' && _streamDraftsLoaded === true)
        clock.ready = performance.now();
    } catch (_) {}
    if (clock.firstPaint === null || clock.ready === null) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Same readiness notion as the chat render probe: nothing left to mount, transform or execute for the open chat.
async function awaitIdle(timeoutMs) {
  const snapshot = () => {
    const host = document.getElementById('chat-messages');
    const frames = typeof _cardFrontendLive === 'undefined' ? [] : [..._cardFrontendLive.values()].filter(row => row && row.frame && row.frame.isConnected);
    const lazy = typeof _cardFrontendMountingKey !== 'undefined';
    const busy = lazy && ((!!_cardFrontendMountingKey && _cardFrontendLive.has(_cardFrontendMountingKey)) || !!_cardFrontendScheduleQueued || !!_cardFrontendScrolling);
    const lib = typeof _cardScriptLibraryLive === 'undefined' || !_cardScriptLibraryLive ? 'none' : String(_cardScriptLibraryLive.state || '');
    const risuHosts = host ? host.querySelectorAll('.risu-display-host').length : 0;
    const risuReady = host ? host.querySelectorAll('.risu-display-host[data-risu-ready]').length : 0;
    return !busy && !frames.some(row => !row.heightReady) &&
      !frames.some(row => ((row.frame.contentDocument || {}).readyState || 'loading') === 'loading') &&
      (typeof _cardScriptTextPending === 'undefined' || !_cardScriptTextPending.size) &&
      (lib === 'none' || lib === 'ready') && risuHosts === risuReady &&
      (typeof _risuExecutions === 'undefined' || !_risuExecutions.size) &&
      (typeof _risuExecutionQueues === 'undefined' || !_risuExecutionQueues.size);
  };
  const started = performance.now(), deadline = started + timeoutMs;
  let stable = 0;
  while (stable < 2 && performance.now() < deadline) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    stable = snapshot() ? stable + 1 : 0;
  }
  return {ready: stable >= 2, at: performance.now()};
}

// Deterministic synthetic library: 40 characters (2 of them imported real cards), 150 sessions, the longest
// 500 messages. Built only from functions both the baseline and current code expose.
async function seedLibrary(spec) {
  let state = 0x9e3779b9;
  const rand = () => {
    state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
  const words = ['夜色', '灯塔', '雨声', '旅人', '守夜人', '潮汐', '石阶', '旧信', '铜铃', '炉火', '远方的船', '海风', '低语', '回廊', '星图',
    '她抬起眼', '他沉默了片刻', '窗外的雪', '指尖发凉', '心跳很快', '“你来了。”', '“别走。”', '慢慢地', '轻声说', '笑了笑', '，', '。', '……'];
  const text = (min, max) => {
    const target = min + Math.floor(rand() * (max - min));
    let out = '';
    while (out.length < target) out += words[Math.floor(rand() * words.length)];
    return out;
  };
  const makeSession = (name, id, count, greeting) => {
    const session = createBlankSession(name, id);
    session.greetingChosen = true;
    for (let i = 0; i < count; i++) {
      const role = i % 2 === 0 ? 'assistant' : 'user';
      const content = i === 0 && greeting ? greeting : role === 'assistant' ? (greeting && i % 4 === 0 ? greeting : text(180, 1200)) : text(10, 120);
      const msg = {role, content, time: 1700000000000 + i * 60000};
      if (role === 'assistant' && rand() < 0.3) { msg.swipes = [content, text(180, 900)]; msg.swipeId = 0; }
      session.msgs.push(msg);
    }
    ensureMessageSequences(session);
    return session;
  };
  const imported = D.characters.slice();
  const chars = [];
  for (let i = 0; i < 40 - imported.length; i++) {
    const char = parseCard({spec: 'chara_card_v2', spec_version: '2.0', data: {name: '合成角色' + (i + 1), description: text(400, 2000),
      personality: text(50, 300), scenario: text(100, 600), first_mes: text(200, 800), alternate_greetings: [text(200, 600)],
      mes_example: text(100, 600), extensions: {benchFixture: {index: i}}}});
    char.id = 'bench-char-' + (i + 1);
    char.avatar_image = spec.avatar;
    chars.push(char);
  }
  D.characters = imported.concat(chars);
  D.chats = {};
  // Session lengths: the current character owns the 500-message session; the rest fill to 150 sessions.
  const plan = [];
  plan.push({charId: 'bench-char-1', counts: [500, 120, 30]});
  plan.push({charId: 'bench-char-2', counts: [200, 60]});
  imported.forEach(char => plan.push({charId: char.id, counts: [80], greeting: true}));
  let remaining = 150 - plan.reduce((n, row) => n + row.counts.length, 0);
  for (let i = 2; i < chars.length && remaining > 0; i++) {
    const n = Math.min(remaining, 1 + Math.floor(rand() * 5));
    const counts = Array.from({length: n}, () => 5 + Math.floor(rand() * 245));
    plan.push({charId: chars[i].id, counts});
    remaining -= n;
  }
  for (let i = 2; remaining > 0; i = 2 + ((i - 1) % (chars.length - 2))) {
    plan.find(row => row.charId === chars[i].id).counts.push(5 + Math.floor(rand() * 100));
    remaining--;
  }
  let sessionCount = 0, messageCount = 0;
  for (const row of plan) {
    const char = D.characters.find(c => c.id === row.charId);
    const greeting = row.greeting ? (getGreetings(char)[0] || char.first_mes || '') : '';
    const sessions = row.counts.map((count, index) => makeSession('对话 ' + (index + 1), row.charId + '-s' + (index + 1), count, greeting));
    D.chats[row.charId] = {activeSid: sessions[0].id, sessions};
    sessionCount += sessions.length;
    messageCount += row.counts.reduce((a, b) => a + b, 0);
  }
  D.currentCharId = 'bench-char-1';
  await saveData(['meta', 'characters', 'personas', 'worldbook', 'sessions', 'wheels'], {urgent: true});
  if (typeof flushPendingSave === 'function') await flushPendingSave();
  return {characters: D.characters.length, sessions: sessionCount, messages: messageCount,
    importedCharacterIds: imported.map(char => char.id)};
}

async function importCard(page, file) {
  await page.evaluate(() => { openModal('import-modal'); resetImport(); });
  await page.locator('#file-input').setInputFiles(file);
  await page.waitForFunction(() => !_importProgressActive && pending.length === 1, null, {timeout: 600000});
  return page.evaluate(async () => {
    const before = new Set(D.characters.map(row => row.id));
    const original = {confirm: appConfirm, toast};
    appConfirm = async () => true;
    toast = () => {};
    try {
      setPendingImportMode(0, 'direct');
      await confirmImport();
    } finally {
      appConfirm = original.confirm;
      toast = original.toast;
    }
    closeModal('import-modal');
    const added = D.characters.find(row => !before.has(row.id));
    return {id: added.id, risu: typeof isRisuCharacter === 'function' && isRisuCharacter(added)};
  });
}

function stats(values) {
  const sorted = values.filter(v => typeof v === 'number').sort((a, b) => a - b), n = sorted.length;
  return {samples: values.map(v => (typeof v === 'number' ? Math.round(v) : v)), medianMs: n ? Math.round((sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2) : null};
}

async function openApp(page, url) {
  await page.goto(url, {waitUntil: 'commit'});
  await page.waitForFunction(() => window.__benchClock && window.__benchClock.firstPaint !== null && window.__benchClock.ready !== null,
    null, {timeout: 600000, polling: 50});
  return page.evaluate(async () => {
    const idle = await awaitIdleInPage(120000);
    const resources = performance.getEntriesByType('resource').filter(row => /\.(js|css)(\?|$)/.test(row.name));
    return {firstPaintMs: window.__benchClock.firstPaint, readyMs: window.__benchClock.ready, idleMs: idle.ready ? idle.at : null,
      scripts: resources.filter(row => /\.js(\?|$)/.test(row.name)).length,
      stylesheets: resources.filter(row => /\.css(\?|$)/.test(row.name)).length,
      decodedBytes: resources.reduce((n, row) => n + (row.decodedBodySize || 0), 0)};
  });
}

// Times one product entry (character or session switch): until its first chat render for the target and until
// the chat is idle. renderChat is wrapped only to read the clock; arguments and return value pass through.
async function timeSwitch(page, kind, target) {
  return page.evaluate(async ({kind, target}) => {
    const original = renderChat;
    let rendered = null;
    const t0 = performance.now();
    renderChat = function () {
      const result = original.apply(this, arguments);
      const char = getChar();
      const live = kind === 'character' ? char && char.id === target : char && getActiveSession(char.id).id === target;
      if (rendered === null && live) rendered = performance.now();
      return result;
    };
    try {
      if (kind === 'character') await selectCharacter(target);
      else await switchSession(target);
    } finally {
      renderChat = original;
    }
    const resolved = performance.now();
    const idle = await awaitIdleInPage(120000);
    return {renderedMs: rendered === null ? null : rendered - t0, resolvedMs: resolved - t0, idleMs: idle.ready ? idle.at - t0 : null};
  }, {kind, target});
}

async function timeMessageSave(page, round) {
  return page.evaluate(async round => {
    const char = getChar(), session = getActiveSession(char.id), msg = session.msgs[session.msgs.length - 1];
    msg.content = String(msg.content).replace(/（基准修订 \d+）$/, '') + '（基准修订 ' + round + '）';
    const t0 = performance.now();
    await saveData('sessions', {urgent: true});
    return {saveMs: performance.now() - t0};
  }, round);
}

async function run(args) {
  const assets = path.resolve(args.assets || '');
  if (!args.assets || !fs.existsSync(path.join(assets, 'index.html'))) throw new Error('--assets 须指向含 index.html 的资源目录');
  if (args.card.length < 1) throw new Error('至少用 --card 提供一张重前端原卡（可再给一张 Risu 卡）');
  const seedAssets = path.resolve(args['seed-assets'] || assets);
  const runs = Math.max(1, Number(args.runs) || 5), cpu = Math.max(1, Number(args.cpu) || 4);
  const label = String(args.label || path.basename(path.dirname(path.dirname(path.dirname(assets)))));
  const outDir = path.resolve(args.out || path.join(ROOT, '.tmp/perf-benchmark'));
  fs.mkdirSync(outDir, {recursive: true});

  const server = createSwitchableServer();
  server.root = seedAssets;
  const port = await listenOnBrowserSafePort(server);
  const url = `http://127.0.0.1:${port}/index.html`;
  const browser = await loadPlaywright().chromium.launch();
  const context = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  await context.addInitScript(installStartupClock);
  await context.addInitScript(`window.awaitIdleInPage = ${awaitIdle.toString()};`);
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(String(error && error.message || error).slice(0, 300)));
  page.setDefaultTimeout(600000);
  const cdp = await context.newCDPSession(page);
  const throttle = rate => cdp.send('Emulation.setCPUThrottlingRate', {rate});
  const report = {label, assets: path.relative(ROOT, assets) || '.', seedAssets: path.relative(ROOT, seedAssets) || '.', cpuThrottle: cpu, runs,
    cards: args.card.map(file => ({file: path.basename(file), sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')})),
    environment: {chromium: browser.version(), node: process.version, platform: process.platform}, metrics: {}, pageErrors};
  try {
    // Empty database cold start, on the measured tree.
    server.root = assets;
    await throttle(cpu);
    const empty = [];
    for (let i = 0; i < runs; i++) empty.push(await openApp(page, url));
    report.metrics.emptyColdStart = {firstPaint: stats(empty.map(r => r.firstPaintMs)), ready: stats(empty.map(r => r.readyMs)),
      scripts: empty[0].scripts, stylesheets: empty[0].stylesheets, decodedBytes: empty[0].decodedBytes};

    // Seed the library with the seeding tree (the baseline writes schema v4), unthrottled.
    await throttle(1);
    await page.goto(url.replace('index.html', 'bench-blank'), {waitUntil: 'commit'});
    await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase('TavernAI');
      request.onsuccess = resolve; request.onerror = () => reject(request.error); request.onblocked = resolve;
    }));
    server.root = seedAssets;
    await openApp(page, url);
    const cardIds = [];
    for (const file of args.card) cardIds.push(await importCard(page, file));
    report.library = await page.evaluate(seedLibrary, {avatar: PIXEL_PNG});

    // First open of the measured tree over the seeded library: includes any one-off data upgrade.
    server.root = assets;
    await throttle(cpu);
    report.metrics.firstOpenAfterSeed = await openApp(page, url);

    const cold = [];
    for (let i = 0; i < runs; i++) cold.push(await openApp(page, url));
    report.metrics.loadedColdStart = {firstPaint: stats(cold.map(r => r.firstPaintMs)), ready: stats(cold.map(r => r.readyMs)),
      idle: stats(cold.map(r => r.idleMs)), scripts: cold[0].scripts, stylesheets: cold[0].stylesheets, decodedBytes: cold[0].decodedBytes};

    const switches = [];
    for (let i = 0; i < runs; i++) switches.push(await timeSwitch(page, 'character', i % 2 === 0 ? 'bench-char-2' : 'bench-char-1'));
    if (runs % 2 === 1) await timeSwitch(page, 'character', 'bench-char-1');
    report.metrics.switchCharacter = {rendered: stats(switches.map(r => r.renderedMs)), resolved: stats(switches.map(r => r.resolvedMs)),
      idle: stats(switches.map(r => r.idleMs))};

    const sessions = [];
    for (let i = 0; i < runs; i++) sessions.push(await timeSwitch(page, 'session', i % 2 === 0 ? 'bench-char-1-s2' : 'bench-char-1-s1'));
    if (runs % 2 === 1) await timeSwitch(page, 'session', 'bench-char-1-s1');
    report.metrics.switchSession = {rendered: stats(sessions.map(r => r.renderedMs)), resolved: stats(sessions.map(r => r.resolvedMs)),
      idle: stats(sessions.map(r => r.idleMs))};

    const saves = [];
    for (let i = 0; i < runs; i++) saves.push(await timeMessageSave(page, i + 1));
    report.metrics.saveSingleMessage = {save: stats(saves.map(r => r.saveMs))};
    // The same save once every conversation is in memory (after a write that reads them all).
    await page.evaluate(() => (typeof ensureAllChatBoxes === 'function' ? ensureAllChatBoxes() : null));
    const heldSaves = [];
    for (let i = 0; i < runs; i++) heldSaves.push(await timeMessageSave(page, runs + i + 1));
    report.metrics.saveSingleMessageAllHeld = {save: stats(heldSaves.map(r => r.saveMs))};

    for (const card of cardIds) {
      const key = card.risu ? 'risuCard' : 'heavyCard';
      const rows = [];
      for (let i = 0; i < runs; i++) {
        rows.push(await timeSwitch(page, 'character', card.id));
        await timeSwitch(page, 'character', 'bench-char-1');
      }
      report.metrics[key + 'Switch'] = {rendered: stats(rows.map(r => r.renderedMs)), idle: stats(rows.map(r => r.idleMs))};
      await timeSwitch(page, 'character', card.id);
      const opens = [];
      for (let i = 0; i < runs; i++) opens.push(await openApp(page, url));
      report.metrics[key + 'ColdStart'] = {firstPaint: stats(opens.map(r => r.firstPaintMs)), idle: stats(opens.map(r => r.idleMs))};
      await timeSwitch(page, 'character', 'bench-char-1');
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  const file = path.join(outDir, label + '.json');
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.metrics, null, 2));
  console.log('报告：' + path.relative(ROOT, file) + (pageErrors.length ? `（页面异常 ${pageErrors.length} 条，见报告）` : ''));
}

const ROWS = [
  ['空库冷启动 · 首屏', 'emptyColdStart', 'firstPaint'], ['空库冷启动 · 就绪', 'emptyColdStart', 'ready'],
  ['高负载冷启动 · 首屏可见', 'loadedColdStart', 'firstPaint'], ['高负载冷启动 · 就绪', 'loadedColdStart', 'ready'],
  ['高负载冷启动 · 空闲', 'loadedColdStart', 'idle'],
  ['切角色 · 首次渲染', 'switchCharacter', 'rendered'], ['切角色 · 完成', 'switchCharacter', 'resolved'],
  ['切会话 · 首次渲染', 'switchSession', 'rendered'], ['切会话 · 完成', 'switchSession', 'resolved'],
  ['单条消息保存', 'saveSingleMessage', 'save'], ['单条消息保存 · 全部对话已读入', 'saveSingleMessageAllHeld', 'save'],
  ['重前端卡 · 切入渲染', 'heavyCardSwitch', 'rendered'], ['重前端卡 · 切入就绪', 'heavyCardSwitch', 'idle'],
  ['重前端卡 · 冷启动首屏', 'heavyCardColdStart', 'firstPaint'], ['重前端卡 · 冷启动就绪', 'heavyCardColdStart', 'idle'],
  ['Risu 卡 · 切入渲染', 'risuCardSwitch', 'rendered'], ['Risu 卡 · 切入就绪', 'risuCardSwitch', 'idle'],
  ['Risu 卡 · 冷启动首屏', 'risuCardColdStart', 'firstPaint'], ['Risu 卡 · 冷启动就绪', 'risuCardColdStart', 'idle'],
];

function compare(args) {
  const [beforeFile, afterFile] = args._.slice(1);
  if (!beforeFile || !afterFile) throw new Error('用法：compare <before.json> <after.json>');
  const before = JSON.parse(fs.readFileSync(beforeFile, 'utf8')), after = JSON.parse(fs.readFileSync(afterFile, 'utf8'));
  // A ratio only means something when both trees ran under the same conditions on the same data.
  const conditions = r => JSON.stringify({cpu: r.cpuThrottle, runs: r.runs, chromium: r.environment?.chromium,
    cards: (r.cards || []).map(card => card.sha256), library: r.library && {...r.library, importedCharacterIds: undefined}});
  if (conditions(before) !== conditions(after)) throw new Error(`两份报告的测量条件不同，不能计算倍率：\n${conditions(before)}\n${conditions(after)}`);
  const lines = [`| 场景 | ${before.label}（中位 ms） | ${after.label}（中位 ms） | 加速倍率 |`, '| --- | ---: | ---: | ---: |'];
  for (const [name, metric, field] of ROWS) {
    const a = before.metrics[metric]?.[field]?.medianMs, b = after.metrics[metric]?.[field]?.medianMs;
    if (a == null && b == null) continue;
    const ratio = a != null && b != null && b > 0 ? (a / b).toFixed(1) + '×' : '—';
    lines.push(`| ${name} | ${a ?? '—'} | ${b ?? '—'} | ${ratio} |`);
  }
  const res = (r, m) => `${r.metrics[m]?.scripts ?? '—'} JS / ${r.metrics[m]?.stylesheets ?? '—'} CSS / ${r.metrics[m]?.decodedBytes != null ? (r.metrics[m].decodedBytes / 1024).toFixed(0) + ' KB' : '—'}`;
  lines.push(`| 冷启动加载的脚本与样式 | ${res(before, 'loadedColdStart')} | ${res(after, 'loadedColdStart')} | |`);
  lines.push('', `一次性数据升级（首次打开 ${after.label}）：首屏 ${Math.round(after.metrics.firstOpenAfterSeed?.firstPaintMs) || '—'} ms，就绪 ${Math.round(after.metrics.firstOpenAfterSeed?.readyMs) || '—'} ms。`,
    `CPU 降速 ${after.cpuThrottle}×，每项 ${after.runs} 次取中位；库：${after.library?.characters} 角色 / ${after.library?.sessions} 会话 / ${after.library?.messages} 条消息。`);
  const text = lines.join('\n');
  if (args.markdown) fs.writeFileSync(args.markdown, text + '\n');
  console.log(text);
}

const args = parseArgs(process.argv.slice(2));
(args._[0] === 'compare' ? Promise.resolve().then(() => compare(args)) : args._[0] === 'run' ? run(args) : Promise.reject(new Error('用法：run|compare，详见文件头')))
  .catch(error => {
    console.error(error && error.stack || error);
    process.exitCode = 1;
  });
