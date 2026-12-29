'use strict';

// The page against a service of its own, as in the app (docs/TAVERN_SERVICE.md): requests to other sites go out through
// it and come back as fetch gives them, and of two open pages only the last one opened writes the library.
const assert = require('assert');
const http = require('http');
const path = require('path');
const { listenOnBrowserSafePort, loadPlaywright, createAssetServer } = require('./source');
const { openTavernService } = require('./tavern_server');
const { waitForAppReady } = require('./helpers/app-ready');

const root = path.resolve(__dirname, '../..');
const seen = [];
let hungUp = 0;

// A site that says nothing about who may read it: the browser alone would keep its answers from the page.
const site = http.createServer(async (request, response) => {
  const parts = [];
  for await (const part of request) parts.push(part);
  seen.push({ url: request.url, method: request.method, headers: request.headers, body: Buffer.concat(parts) });
  if (request.url === '/moved') return response.writeHead(302, { Location: '/json' }).end();
  if (request.url === '/refused') return response.writeHead(429, { 'Retry-After': '7' }).end('太快了');
  if (request.url === '/slow') {
    response.on('close', () => hungUp++);
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write('data: 一\n\n');
    return setTimeout(() => response.write('data: 二\n\n'), 400);
  }
  response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
});

(async () => {
  const assets = createAssetServer(path.join(root, 'app/src/main/assets'));
  const origin = 'http://127.0.0.1:' + (await listenOnBrowserSafePort(assets));
  const other = 'http://127.0.0.1:' + (await listenOnBrowserSafePort(site));
  const service = await openTavernService({ page: origin });
  const browser = await loadPlaywright().chromium.launch();
  const phone = await browser.newContext(), computer = await browser.newContext();
  const open = async (context) => {
    const page = await context.newPage();
    await page.addInitScript((access) => { if (window === top) window.__tavern = access; }, service.admit());
    await page.goto(origin + '/index.html');
    await waitForAppReady(page);
    return page;
  };
  try {
    const page = await open(phone);
    assert.strictEqual(await page.evaluate(() => typeof window.__tavern), 'undefined', 'no script finds the key on the page');

    const answers = await page.evaluate(async (other) => {
      const posted = await fetch(other + '/json', { method: 'POST', headers: { Authorization: 'Bearer k', 'X-Kind': 'a' }, body: new Uint8Array([0, 255, 10]) });
      const moved = await fetch(other + '/moved');
      const refused = await fetch(new Request(other + '/refused'));
      const failed = await fetch('http://127.0.0.1:9/').catch((error) => error.name);
      return {
        posted: [posted.status, posted.ok, posted.headers.get('content-type'), await posted.json()],
        moved: [moved.url, (await moved.json()).ok],
        refused: [refused.status, refused.ok, refused.headers.get('retry-after'), await refused.text()],
        failed,
        own: (await fetch('index.html')).status,
        missing: (await fetch('not-there')).status,
      };
    }, other);
    assert.deepStrictEqual(answers.posted, [200, true, 'application/json', { ok: true }]);
    assert.deepStrictEqual(answers.moved, [other + '/json', true], 'a redirect ends at the address it led to');
    assert.deepStrictEqual(answers.refused, [429, false, '7', '太快了'], 'a refusal comes with its status, headers and words');
    assert.strictEqual(answers.failed, 'TypeError', 'no answer fails the way fetch fails');
    assert.strictEqual(answers.own, 200);
    assert.strictEqual(answers.missing, 404);
    const post = seen.find((row) => row.method === 'POST');
    assert.deepStrictEqual([...post.body], [0, 255, 10], 'the bytes arrive as they were');
    assert.strictEqual(post.headers['x-kind'], 'a');
    assert(post.headers['user-agent'].includes('Chrome'), 'the page sends its own name');
    assert(!('x-yeyu-key' in post.headers), 'the key stays between page and service');

    const stream = await page.evaluate(async (other) => {
      const stop = new AbortController(), response = await fetch(other + '/slow', { signal: stop.signal });
      const reader = response.body.getReader(), text = new TextDecoder(), at = [], said = [];
      for (let i = 0; i < 2; i++) { said.push(text.decode((await reader.read()).value)); at.push(performance.now()); }
      stop.abort();
      return { said, apart: at[1] - at[0], after: await reader.read().then(() => 'read', (error) => error.name) };
    }, other);
    assert.deepStrictEqual(stream.said, ['data: 一\n\n', 'data: 二\n\n']);
    assert(stream.apart > 200, 'each part is handed on when it comes');
    assert.strictEqual(stream.after, 'AbortError');
    for (let i = 0; i < 40 && !hungUp; i++) await page.waitForTimeout(50);
    assert.strictEqual(hungUp, 1, 'stopping hangs up on the other side');

    // Two pages: the older one stops, loses nothing of the newer, and goes on when asked to.
    await page.evaluate(async () => { D.settings.probe = '先开的页面'; await saveData('meta', { urgent: true }); });
    const later = await open(computer);
    assert.strictEqual(await later.evaluate(() => D.settings.probe), '先开的页面');
    await later.evaluate(async () => { D.settings.probe = '后开的页面'; await saveData('meta', { urgent: true }); });
    const refusedSave = await page.evaluate(async () => {
      D.settings.probe = '不该留下的';
      const outcome = await saveData('meta', { urgent: true }).then(() => 'saved', () => 'refused');
      const again = await saveData('meta', { urgent: true }).then(() => 'saved', () => 'refused');
      return [outcome, again, localStorage.getItem(FALLBACK_KEY)];
    });
    assert.deepStrictEqual(refusedSave, ['refused', 'refused', null], 'a page without the seat keeps no snapshot that would later win');
    await page.getByRole('heading', { name: '这个页面已经停用' }).waitFor();
    await page.addInitScript((access) => { if (window === top) window.__tavern = access; }, service.admit());
    await page.getByRole('button', { name: '重新载入' }).click();
    await page.waitForFunction(() => typeof D === 'object' && D && D.settings && D.settings.probe === '后开的页面');
    assert.strictEqual(await page.locator('#seat-taken-screen').count(), 0);
    assert.strictEqual(await later.evaluate(() => { D.settings.probe = '也不该留下'; return saveData('meta', { urgent: true }).then(() => 'saved', () => 'refused'); }), 'refused');

    // Side by side they also share the recovery snapshot. Cut off from the library the older one cannot be told that it
    // lost its seat, and must still neither put its data there nor clear away what the newer one had to keep there.
    const shared = await browser.newContext(), before = await open(shared), after = await open(shared);
    const cutOff = (route) => route.abort();
    await after.evaluate(async () => { D.settings.probe = '新页面存下的'; await saveData('meta', { urgent: true }); });
    await before.route('**/library/commit', cutOff);
    assert.deepStrictEqual(await before.evaluate(async () => {
      D.settings.probe = '旧页面的';
      return [await saveData('meta', { urgent: true }).then(() => 'saved', () => 'refused'), localStorage.getItem(FALLBACK_KEY)];
    }), ['refused', null]);
    await before.getByRole('heading', { name: '这个页面已经停用' }).waitFor();
    await after.route('**/library/commit', cutOff);
    await after.evaluate(async () => { D.settings.probe = '只在快照里的'; await saveData('meta', { urgent: true }); });
    await before.evaluate(() => removeFallbackSnapshot());
    const last = await open(shared);
    assert.strictEqual(await last.evaluate(() => D.settings.probe), '只在快照里的');
  } finally {
    await browser.close();
    await service.close();
    [assets, site].forEach((server) => { server.closeAllConnections(); server.close(); });
  }
  console.log(JSON.stringify({ relay: true, seat: true }));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
