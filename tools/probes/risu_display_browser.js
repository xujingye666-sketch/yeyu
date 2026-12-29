'use strict';
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  createAssetServer,
  listenOnBrowserSafePort,
  loadPlaywright,
} = require('../tests/source');
const root = path.resolve(__dirname, '../..');
const {resolveCardPaths} = require('./real_cards');
const {waitForAppReady} = require('../tests/helpers/app-ready');
const {importCardFile} = require('../tests/helpers/app-session');
const files = resolveCardPaths(process.argv.slice(2), '用法：node tools/probes/risu_display_browser.js <原卡路径> [原卡路径...]');
const screenshotDir = path.join(root, '.tmp', 'risu-display');
fs.mkdirSync(screenshotDir, { recursive: true });
let server, browser;
async function importCard(page, file) {
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  await waitForAppReady(page);
  await importCardFile(page, file, { viaButton: true, timeout: 180000 });
  await page.evaluate(() => {
    const char = D.characters[0],
      session = getActiveSession(char.id);
    D.currentCharId = char.id;
    session.greetingChosen = true;
    session.creatorNotesSeen = true;
    if (!session.msgs.length && char.first_mes) appendOpeningGreeting(char, session, char.first_mes, 0);
    switchAppPage('chat');
    updateChatUI();
    renderChat();
  });
}

// How a reply looks on screen. A card that brings its own styles is drawn in an isolated frame.
async function readReply(page, index) {
  const row = page.locator('.msg[mesid="' + index + '"]'),
    frame = row.locator('iframe.risu-display-frame');
  await row.waitFor();
  await row.evaluate((node) => {
    const chat = document.getElementById('chat');
    chat.scrollTop += node.getBoundingClientRect().top - chat.getBoundingClientRect().top;
  });
  const framed = await frame.waitFor({ timeout: 5000 }).then(
    () => true,
    () => false
  );
  if (framed)
    await page.waitForFunction(async (index) => {
      const selector = '.msg[mesid="' + index + '"] iframe.risu-display-frame',
        frame = document.querySelector(selector);
      if (!frame || frame.contentDocument?.readyState !== 'complete' || frame.getBoundingClientRect().height < 1)
        return false;
      await new Promise((resolve) => setTimeout(resolve, 600));
      return (
        frame.isConnected && frame === document.querySelector(selector) && frame.getBoundingClientRect().height > 0
      );
    }, index);
  return page.evaluate(async (index) => {
    const row = document.querySelector('.msg[mesid="' + index + '"]'),
      frame = row.querySelector('iframe.risu-display-frame'),
      body = frame ? frame.contentDocument.body : row.querySelector('.msg-bubble'),
      stored = new Set((await risuDisplayAssetContext(getChar())).assets.map((entry) => entry.url)),
      loads = (url) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img.naturalWidth > 0);
          img.onerror = () => resolve(false);
          img.src = url;
        });
    const pictures = await Promise.all([
      ...[...body.querySelectorAll('img')]
        .filter((img) => stored.has(img.src))
        .map((img) => img.decode().then(() => img.naturalWidth > 0, () => false)),
      ...[...body.querySelectorAll('[style]')]
        .map((node) => (getComputedStyle(node).backgroundImage.match(/url\("?([^")]+)/) || [])[1])
        .filter((url) => stored.has(url))
        .map(loads),
    ]);
    const chat = document.getElementById('chat'),
      top = chat.scrollTop;
    chat.scrollTop = chat.scrollHeight;
    const scrollsToEnd = chat.scrollTop + chat.clientHeight >= chat.scrollHeight - 2;
    chat.scrollTop = top;
    return {
      framed: !!frame,
      height: Math.round((frame || body).getBoundingClientRect().height),
      script: !!(frame && frame.contentDocument.querySelector('script')),
      pictures: pictures.length,
      picturesLoaded: pictures.every(Boolean),
      scrollsToEnd,
    };
  }, index);
}

async function probeCard(page, file) {
  const errors = [],
    sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  let modelReply = '';
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.route('**/risu-display-model/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body:
        'data: ' +
        JSON.stringify({ choices: [{ delta: { content: modelReply }, finish_reason: null }] }) +
        '\n\ndata: ' +
        JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }) +
        '\n\ndata: [DONE]\n\n',
    })
  );
  await importCard(page, file);
  const inventory = await page.evaluate(async () => {
    const char = getChar(),
      session = getActiveSession(char.id),
      sources = risuCardSources(char),
      context = await risuDisplayAssetContext(char);
    const actual = char.media_assets
      .filter((asset) => asset.assetType === 'x-risu-asset' || asset.assetType === 'emotion')
      .filter((asset) => asset.status !== 'unavailable');
    const first = context.assets[0] || context.emotionEntries[0] || null;
    let macro = '';
    if (first)
      macro = (
        await risuDisplaySource(
          '{{' + (first.type === 'emotion' ? 'emotion' : 'raw') + '::' + first.name + '}}',
          char,
          {}
        )
      ).text;
    const safeManual = sources.triggers
      .filter(
        (row) =>
          row &&
          row.type === 'manual' &&
          (!Array.isArray(row.effect) ||
            !row.effect.length ||
            row.effect.every(
              (effect) =>
                !effect ||
                (!String(effect.code || '').trim() && (!effect.type || /^(?:v2Header|triggerlua)$/i.test(effect.type)))
            ))
      )
      .map((row) => ({ name: String(row.comment || row.name || ''), id: row.id == null ? '' : String(row.id) }))
      .filter((row) => row.name);
    const card = sources.card || {};
    const backgroundResolved = card.backgroundHTML
      ? await risuDisplaySource(card.backgroundHTML, char, { background: true })
      : { text: '' };
    const backgroundVisible = risuSplitFrameStyles(backgroundResolved.text)
      .body.replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<!doctype[^>]*>/gi, '')
      .replace(/<\/?(?:html|head|body)\b[^>]*>/gi, '')
      .trim();
    const message = session.msgs[0];
    const renderProbe = (text) =>
      risuWithExecution(char, session, { readOnly: true, displayVars: true }, (execution) =>
        risuProcessScriptContext(execution, text, 'editdisplay', {
          message,
          chatIndex: Math.max(0, execution.messages.length - 1),
          role: 'assistant',
        })
      );
    const showsAsset = (html) => /<img\b/i.test(html) && context.assets.some((entry) => html.includes(entry.url));
    let probeInput = message ? String(message.content || '') : '',
      actualDisplay = await renderProbe(probeInput);
    // An opening rarely shows a stored picture, so ask the card's own display rules for a line that does.
    if (!showsAsset(actualDisplay))
      outer: for (const entry of context.assets.slice(0, 5))
        for (const name of [entry.name, String(entry.name).replace(/\.[^.]+$/, '')]) {
          const candidates = [
            '<img="' + name + '">',
            ...sources.regex
              .filter((row) => row.type === 'editdisplay')
              .map((row) =>
                String(row.in)
                  .replace(/\(\.[*+]\??\)/g, '\0')
                  .replace(/[()^$]/g, '')
                  .replace(/\\([^a-z])/gi, '$1')
                  .replace(/\0/g, () => name)
              ),
          ];
          for (const candidate of candidates) {
            const rendered = await renderProbe(candidate);
            if (showsAsset(rendered)) {
              probeInput = candidate;
              actualDisplay = rendered;
              break outer;
            }
          }
        }
    return {
      risu: isRisuCharacter(char),
      assets: context.assets.length,
      emotions: context.emotions.length,
      actual: actual.length,
      first: first && { name: first.name, url: first.url, type: first.type },
      macro,
      background: !!card.backgroundHTML,
      backgroundVisible: !!backgroundVisible,
      fields: {
        viewScreen: card.viewScreen || 'none',
        inlayViewScreen: card.inlayViewScreen === true,
        hideChatIcon: card.hideChatIcon === true,
        largePortrait: card.largePortrait === true,
        prebuiltAssetCommand: !!card.prebuiltAssetCommand,
        prebuiltAssetStyle: card.prebuiltAssetStyle || '',
        prebuiltAssetExclude: Array.isArray(card.prebuiltAssetExclude) ? card.prebuiltAssetExclude.length : 0,
      },
      safeManual,
      probeInput,
      actualDisplay,
      showsAsset: showsAsset(actualDisplay),
      regexCount: sources.regex.length,
      editDisplayRegexes: sources.regex.filter((row) => row.type === 'editdisplay').length,
    };
  });
  assert(inventory.risu, 'card was not classified as Risu');
  assert.equal(inventory.assets + inventory.emotions, inventory.actual, 'real card assets did not all resolve');
  if (inventory.first) {
    if (inventory.first.type === 'emotion')
      assert(inventory.macro.includes(inventory.first.url), 'real emotion macro did not render its stored image');
    else assert.equal(inventory.macro, inventory.first.url, 'real asset raw macro changed its URL');
  }
  let emotionEvidence = null;
  if (inventory.emotions && inventory.fields.viewScreen === 'emotion' && !inventory.fields.inlayViewScreen) {
    emotionEvidence = await page.evaluate(async () => {
      const char = getChar(),
        session = getActiveSession(char.id),
        context = await risuDisplayAssetContext(char),
        entry = context.emotionEntries[0];
      await risuApplyEmotionEffects(char, session, { type: 'emotion', name: entry.name, asset: entry.url });
      const img = document.querySelector('#risu-emotion-stage img');
      if (img && !img.complete)
        await new Promise((resolve) => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
      return {
        name: entry.name,
        src: img && img.src,
        loaded: !!(img && img.naturalWidth > 0),
        visible: !!(img && img.getBoundingClientRect().height > 0),
      };
    });
    assert(emotionEvidence.loaded && emotionEvidence.visible, 'real emotion card did not display a stored image');
  }
  if (inventory.backgroundVisible) {
    await page.waitForFunction(() => {
      const frame = document.querySelector('.risu-background-frame'),
        chat = document.querySelector('#chat');
      return frame && Math.abs(frame.getBoundingClientRect().height - chat.getBoundingClientRect().height) < 1;
    });
    const background = await page.evaluate(() => {
      const frame = document.querySelector('.risu-background-frame');
      return {
        sandbox: frame.getAttribute('sandbox'),
        script: frame.contentDocument && !!frame.contentDocument.querySelector('script'),
        srcdoc: frame.srcdoc.length,
      };
    });
    assert.equal(background.sandbox, 'allow-same-origin');
    assert(!background.script && background.srcdoc > 100, 'real background was not inert');
  }
  // Send for real: the reply is the card's own text, so its own rules decide how it looks.
  modelReply = inventory.probeInput || '测试回复';
  await page.evaluate(() => {
    ensureProviderSettings(D.settings);
    Object.assign(activeProviderForSettings(D.settings), {
      apiUrl: location.origin + '/risu-display-model/v1',
      apiKey: 'synthetic-local',
      model: 'risu-display-probe',
      reasoningEffort: 'off',
      promptPostProcessing: 'none',
    });
    Object.assign(D.settings, {
      useMemory: false,
      embeddingEnabled: false,
      styleAuditEnabled: false,
      maxContextTokens: 0,
    });
  });
  const messageCount = await page.evaluate(() => getActiveSession(getChar().id).msgs.length);
  await page.locator('#send_textarea').fill('继续演出');
  await page.locator('#send_but').click();
  try {
    await page.waitForFunction(
      (before) => {
        const rows = getActiveSession(getChar().id).msgs;
        return _generationState === 'idle' && rows.length > before && rows[rows.length - 1].role === 'assistant';
      },
      messageCount,
      { timeout: 60000 }
    );
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      state: _generationState,
      roles: getActiveSession(getChar().id).msgs.map((row) => row.role),
      disabled: document.getElementById('send_but').disabled,
      toastCount: document.querySelectorAll('#toasts>*').length,
    }));
    throw new Error('real chat send did not finish: ' + JSON.stringify(diagnostic), { cause: error });
  }
  const index = await page.evaluate(() => getActiveSession(getChar().id).msgs.length - 1);
  const checkReply = (reply, when) => {
    assert(reply.height > 20 && !reply.script, 'real card reply was lost or executable ' + when + ': ' + JSON.stringify(reply));
    assert(
      reply.picturesLoaded && (reply.pictures || !inventory.showsAsset),
      'real card reply did not show its stored picture ' + when + ': ' + JSON.stringify(reply)
    );
    assert(reply.scrollsToEnd, 'real card reply blocked outer chat scrolling ' + when);
  };
  const sent = await readReply(page, index);
  checkReply(sent, 'after sending');
  if (sent.framed) {
    const schemes = await page.evaluate(async (index) => {
      const seen = [];
      for (const theme of ['light', 'dark']) {
        applyTheme(theme);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const frame = document.querySelector('.msg[mesid="' + index + '"] iframe.risu-display-frame');
        seen.push(frame.contentDocument.querySelector('meta[name="color-scheme"]').content);
      }
      return seen;
    }, index);
    assert.deepStrictEqual(schemes, ['light', 'dark'], 'isolated frame did not follow the app theme');
  }
  let actualManual = null;
  if (inventory.safeManual.length) {
    await page.locator('#extensionsMenuButton').click();
    await page.locator('#risu-options-btn').click();
    const manualButton = page.locator('[data-risu-manual]').filter({ hasText: inventory.safeManual[0].name }).first();
    await manualButton.click();
    await page.waitForFunction(
      () => _generationState === 'idle' && document.querySelector('[data-risu-manual]:disabled') === null
    );
    actualManual = await page.evaluate(
      (manual) => ({
        name: manual.name,
        id: manual.id,
        generation: _generationState,
        throughOptions: document.getElementById('risu-options-modal').classList.contains('open'),
      }),
      inventory.safeManual[0]
    );
    assert.equal(actualManual.generation, 'idle', 'empty original manual trigger did not return to idle');
    await page.locator('#risu-options-modal .modal-close').click();
  }
  await page.reload();
  await waitForAppReady(page);
  const reloaded = await readReply(page, index);
  checkReply(reloaded, 'after reload');
  assert.equal(reloaded.framed, sent.framed, 'real card reply changed how it is drawn after reload');
  const screenshot = path.join(screenshotDir, sha256.slice(0, 8) + '.png');
  await page.screenshot({ path: screenshot });
  assert.deepStrictEqual(errors, []);
  return {
    file: path.basename(file),
    sha256,
    assets: inventory.assets,
    emotions: inventory.emotions,
    background: inventory.background,
    fields: inventory.fields,
    emotionEvidence,
    sent,
    reloaded,
    actualManual,
    screenshot,
    displayHash: crypto.createHash('sha256').update(inventory.actualDisplay).digest('hex'),
    editDisplayRegexes: inventory.editDisplayRegexes,
    originalReadOnly: true,
    provider: 'local synthetic SSE',
    viewport: '450x974',
    remoteResources: 'blocked',
  };
}
(async () => {
  server = createAssetServer(path.join(root, 'app/src/main/assets'));
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  for (const file of files) {
    const context = await browser.newContext({ viewport: { width: 450, height: 974 } }),
      page = await context.newPage();
    page.setDefaultTimeout(180000);
    await page.route('**/*', (route) =>
      new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()
    );
    try {
      console.log(JSON.stringify(await probeCard(page, file)));
    } finally {
      await context.close();
    }
  }
})()
  .catch((error) => {
    console.error(error.stack || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (browser) await browser.close();
    if (server) await new Promise((resolve) => server.close(resolve));
  });
