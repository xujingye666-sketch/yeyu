'use strict';

// Shared browser driver for tests, probes and one-off scripts: opens the app, imports cards through
// the real file picker, settles entry modals (creator notes, greeting picker, Risu onboarding), and
// sends a message until its reply is committed and saved.
const path = require('path');
const { createAssetServer, listenOnBrowserSafePort, loadPlaywright } = require('../source');
const { waitForAppReady } = require('./app-ready');

const DEFAULT_ASSETS = path.resolve(__dirname, '../../../app/src/main/assets');
const DEFAULT_VIEWPORT = { width: 390, height: 844 };

function sseBody(chunks) {
  const parts = (Array.isArray(chunks) ? chunks : [String(chunks || '')]).map((chunk) =>
    'data: ' + JSON.stringify({ choices: [{ delta: { content: String(chunk) }, finish_reason: null }] }) + '\n\n'
  );
  parts.push('data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + '\n\n');
  parts.push('data: [DONE]\n\n');
  return parts.join('');
}

async function openAppSession(options = {}) {
  const assets = options.assets ? path.resolve(options.assets) : DEFAULT_ASSETS;
  const server = createAssetServer(assets, { onRequest: options.onRequest, cacheable: options.cacheable });
  let browser = null;
  const pageErrors = [];
  const close = async () => {
    if (browser) await browser.close().catch(() => {});
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
  try {
    const port = await listenOnBrowserSafePort(server);
    const origin = `http://127.0.0.1:${port}`;
    const url = `${origin}/index.html`;
    browser = await loadPlaywright().chromium.launch(options.launchOptions);
    const contextOptions = Object.assign({ viewport: options.viewport || DEFAULT_VIEWPORT }, options.contextOptions);
    const context = await browser.newContext(contextOptions);
    for (const script of options.initScripts || []) await context.addInitScript(script);
    const page = await context.newPage();
    page.setDefaultTimeout(options.timeout || 60000);
    page.on('pageerror', (error) => {
      const text = String((error && error.message) || error);
      pageErrors.push(text);
      if (typeof options.onPageError === 'function') options.onPageError(error, text);
    });
    if (options.navigate !== false) {
      await page.goto(url, { waitUntil: 'load' });
      await waitForAppReady(page, { timeout: options.readyTimeout || options.timeout || 60000 });
    }
    const api = {
      server,
      browser,
      context,
      page,
      origin,
      url,
      pageErrors,
      close,
      stageImportCard: (file, opts) => stageImportCard(page, file, opts),
      importCard: (file, opts) => importCardFile(page, file, opts),
      enterCharacter: (target, opts) => enterCharacter(page, target, opts),
      dismissEntryModals: (opts) => dismissEntryModals(page, opts),
      sendMessage: (text, opts) => sendMessageAndWaitSaved(page, text, opts),
      waitIdle: (timeoutMs) => waitForChatIdle(page, timeoutMs),
    };
    return api;
  } catch (error) {
    await close();
    throw error;
  }
}

async function stageImportCard(page, fileOrPayload, options = {}) {
  const expectedCount = Math.max(1, Number(options.expectedCount) || 1);
  const timeout = options.timeout || 120000;
  await page.evaluate((resetData) => {
    if (resetData) {
      const fresh = defaults();
      Object.keys(D).forEach((key) => delete D[key]);
      Object.assign(D, fresh);
    }
    if ($('import-modal').classList.contains('open')) closeModal('import-modal');
    resetImport();
    openModal('import-modal');
  }, options.resetData === true);
  await page.locator('#file-input').waitFor({ state: 'attached', timeout });
  await page.locator('#file-input').setInputFiles(fileOrPayload);
  await page.waitForFunction(
    (count) => !_importProgressActive && pending.length >= count,
    expectedCount,
    { timeout }
  );
}

async function importCardFile(page, fileOrPayload, options = {}) {
  const timeout = options.timeout || 120000;
  const beforeIds = await page.evaluate(() => D.characters.map((row) => row.id));
  await stageImportCard(page, fileOrPayload, options);
  const staged = typeof options.afterStage === 'function' ? await options.afterStage(page) : null;
  const mode = options.mode || 'direct';
  const componentMode = options.componentMode || '';
  const autoConfirm = options.autoConfirm !== false;
  const viaButton = options.viaButton === true;
  if (viaButton) {
    await page.evaluate(({ mode, componentMode, autoConfirm }) => {
      setPendingImportMode(0, mode);
      if (componentMode && typeof setPendingComponentMode === 'function') setPendingComponentMode(0, componentMode);
      if (autoConfirm) {
        window.__yeyuSavedConfirm = window.appConfirm;
        window.appConfirm = async () => true;
      }
    }, { mode, componentMode, autoConfirm });
    try {
      await page.locator('#import-preview button.primary, #import-preview .import-confirm').first().click();
      await page.waitForFunction(
        (prev) => !_importProgressActive && D.characters.length > prev,
        beforeIds.length,
        { timeout }
      );
    } finally {
      if (autoConfirm) {
        await page.evaluate(() => {
          if (window.__yeyuSavedConfirm) {
            window.appConfirm = window.__yeyuSavedConfirm;
            delete window.__yeyuSavedConfirm;
          }
        });
      }
    }
  } else {
    await page.evaluate(async ({ mode, componentMode, autoConfirm }) => {
      const savedConfirm = window.appConfirm;
      const savedToast = window.toast;
      if (autoConfirm) window.appConfirm = async () => true;
      window.toast = () => {};
      try {
        setPendingImportMode(0, mode);
        if (componentMode && typeof setPendingComponentMode === 'function') setPendingComponentMode(0, componentMode);
        await confirmImport();
      } finally {
        window.appConfirm = savedConfirm;
        window.toast = savedToast;
      }
    }, { mode, componentMode, autoConfirm });
  }
  if (options.closeModal !== false) {
    await page.evaluate(() => {
      if ($('import-modal').classList.contains('open')) closeModal('import-modal');
    });
  }
  const added = await page.evaluate((prevIds) => {
    const known = new Set(prevIds);
    const card = D.characters.find((row) => !known.has(row.id)) || D.characters[D.characters.length - 1];
    if (!card) throw new Error('导入完成后未找到新角色');
    return {
      id: card.id,
      name: typeof canonicalCharacterName === 'function' ? canonicalCharacterName(card) : card.name,
      risu: typeof isRisuCharacter === 'function' && isRisuCharacter(card),
    };
  }, beforeIds);
  return Object.assign(added, staged ? { staged } : null);
}

async function dismissOpenEntryModalOnce(page, { greetingIndex, onboarding, timeout }) {
  const open = await page.evaluate(() => ({
    creatorNotes: !!document.querySelector('#creator-notes-modal.open'),
    greeting: !!document.querySelector('#greeting-modal.open'),
    onboarding: !!document.querySelector('#risu-onboarding-modal.open'),
  }));
  if (open.creatorNotes) {
    await page.locator('#creator-notes-confirm').click();
    await page.waitForFunction(() => !document.querySelector('#creator-notes-modal.open'), null, { timeout });
    return 'creator-notes';
  }
  if (open.greeting) {
    if (greetingIndex > 0) {
      const items = page.locator('#greeting-list [role="radio"], #greeting-list .greeting-item');
      if ((await items.count()) > greetingIndex) await items.nth(greetingIndex).click();
    }
    await page.locator('#greeting-modal .btn.primary').click();
    await page.waitForFunction(() => !document.querySelector('#greeting-modal.open'), null, { timeout });
    return 'greeting';
  }
  if (open.onboarding && onboarding !== 'keep') {
    const selector = onboarding === 'later' ? '#risu-onboarding-modal .risu-onboarding-later' : '#risu-onboarding-modal .btn.text';
    const target = onboarding === 'later'
      ? page.locator(selector).first()
      : page.locator(selector, { hasText: '跳过' }).first();
    if (await target.count()) await target.click();
    else await page.locator('#risu-onboarding-modal .modal-close').click();
    await page.waitForFunction(() => !document.querySelector('#risu-onboarding-modal.open'), null, { timeout });
    return 'risu-onboarding';
  }
  return '';
}

async function dismissEntryModals(page, options = {}) {
  const greetingIndex = Math.max(0, Number(options.greetingIndex) || 0);
  const onboarding = options.onboarding || 'skip';
  const timeout = options.timeout || 30000;
  const quietMs = Math.max(80, Number(options.quietMs) || 250);
  const until = typeof options.until === 'function' ? options.until : null;
  const deadline = Number(options.deadline) || Date.now() + timeout;
  let lastActionAt = Date.now();
  let settledAt = until ? (until() ? Date.now() : 0) : Date.now();
  const dismissed = [];

  while (Date.now() < deadline) {
    const remaining = Math.max(1000, deadline - Date.now());
    const handled = await dismissOpenEntryModalOnce(page, { greetingIndex, onboarding, timeout: remaining });
    if (handled) {
      dismissed.push(handled);
      lastActionAt = Date.now();
      continue;
    }
    if (until) {
      if (!until()) {
        settledAt = 0;
        await page.waitForTimeout(40);
        continue;
      }
      if (!settledAt) settledAt = Date.now();
      if (Date.now() - Math.max(lastActionAt, settledAt) >= quietMs) return dismissed;
    } else if (Date.now() - lastActionAt >= quietMs) {
      return dismissed;
    }
    await page.waitForTimeout(40);
  }
  if (until && !until()) throw new Error('进入角色等待弹框或切卡超时');
  return dismissed;
}

async function enterCharacter(page, charIdOrName, options = {}) {
  const timeout = options.timeout || 60000;
  const deadline = Date.now() + timeout;
  const charId = await page.evaluate((target) => {
    const match = D.characters.find((row) =>
      row.id === target || row.name === target || (typeof canonicalCharacterName === 'function' && canonicalCharacterName(row) === target)
    );
    if (!match) throw new Error('未找到角色：' + String(target));
    return match.id;
  }, charIdOrName);

  // selectCharacter awaits entry modals before finishing, so keep dismissing until it settles plus a short quiet window.
  let selectSettled = false;
  let selectError = null;
  const selectPromise = page.evaluate((id) => {
    switchAppPage('chat');
    return Promise.resolve(selectCharacter(id));
  }, charId).then(
    () => { selectSettled = true; },
    (error) => {
      selectSettled = true;
      selectError = error;
    }
  );
  const dismissed = await dismissEntryModals(page, Object.assign({}, options, {
    timeout,
    deadline,
    quietMs: options.quietMs || 150,
    until: () => selectSettled,
  }));
  await selectPromise;
  if (selectError) throw selectError;
  await page.waitForFunction(
    (id) => D.currentCharId === id && !!getActiveSession(id),
    charId,
    { timeout: Math.max(1000, deadline - Date.now()) }
  );
  if (options.waitIdle !== false) await waitForChatIdle(page, Math.max(1000, deadline - Date.now()));
  return { charId, dismissed };
}

async function waitForChatIdle(page, timeoutMs = 60000) {
  return page.evaluate(async (limit) => {
    const framesReady = () => {
      const frames = typeof _cardFrontendLive === 'undefined' ? [] : [..._cardFrontendLive.values()].filter((row) => row && row.frame && row.frame.isConnected);
      const lazy = typeof _cardFrontendMountingKey !== 'undefined';
      const busy = lazy && ((!!_cardFrontendMountingKey && _cardFrontendLive.has(_cardFrontendMountingKey)) || !!_cardFrontendScheduleQueued || !!_cardFrontendScrolling);
      return !busy && !frames.some((row) => !row.heightReady || ((row.frame.contentDocument || {}).readyState || 'loading') === 'loading');
    };
    const scriptsReady = () => {
      const host = document.querySelector('#chat, #chat-messages');
      const lib = typeof _cardScriptLibraryLive === 'undefined' || !_cardScriptLibraryLive ? 'none' : String(_cardScriptLibraryLive.state || '');
      const risuHosts = host ? host.querySelectorAll('.risu-display-host').length : 0;
      const risuReady = host ? host.querySelectorAll('.risu-display-host[data-risu-ready]').length : 0;
      return (typeof _cardScriptTextPending === 'undefined' || !_cardScriptTextPending.size) &&
        (lib === 'none' || lib === 'ready') &&
        risuHosts === risuReady &&
        (typeof _risuExecutions === 'undefined' || !_risuExecutions.size) &&
        (typeof _risuExecutionQueues === 'undefined' || !_risuExecutionQueues.size);
    };
    const deadline = performance.now() + limit;
    let stable = 0;
    while (stable < 2 && performance.now() < deadline) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      stable = framesReady() && scriptsReady() ? stable + 1 : 0;
    }
    return stable >= 2;
  }, timeoutMs);
}

async function configureMockProvider(page, options = {}) {
  const routePath = options.routePath || '/yeyu-app-session-mock/v1';
  const disableAuxiliary = options.disableAuxiliary !== false;
  await page.evaluate(async ({ routePath, disableAuxiliary }) => {
    ensureProviderSettings(D.settings);
    Object.assign(activeProviderForSettings(D.settings), {
      apiUrl: location.origin + routePath,
      apiKey: 'synthetic-local-test',
      model: 'synthetic-local-model',
      promptPostProcessing: 'none',
      reasoningEffort: 'off',
    });
    if (disableAuxiliary) {
      Object.assign(D.settings, {
        useMemory: false,
        embeddingEnabled: false,
        styleAuditEnabled: false,
        maxContextTokens: 0,
      });
    }
    await saveData('meta', { urgent: true });
    if (typeof flushPendingSave === 'function') await flushPendingSave();
  }, { routePath, disableAuxiliary });
  return routePath;
}

async function sendMessageAndWaitSaved(page, text, options = {}) {
  const timeout = options.timeout || 120000;
  let unroute = null;
  let capturedRequest = null;

  if (options.mockReply !== undefined || Array.isArray(options.streamChunks)) {
    const routePath = await configureMockProvider(page, options);
    const body = sseBody(Array.isArray(options.streamChunks) ? options.streamChunks : [options.mockReply]);
    const pattern = '**' + routePath + '/**';
    const handler = async (route) => {
      capturedRequest = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body });
    };
    await page.route(pattern, handler);
    unroute = () => page.unroute(pattern, handler);
  }

  try {
    const beforeCount = await page.evaluate(() => {
      const char = getChar();
      const session = char ? getActiveSession(char.id) : null;
      return session && Array.isArray(session.msgs) ? session.msgs.length : 0;
    });

    await page.locator('#send_textarea').fill(String(text));
    await page.locator('#send_but').click();

    await page.waitForFunction(
      (prev) => {
        const char = getChar();
        const session = char ? getActiveSession(char.id) : null;
        if (!session || _generationState !== 'idle') return false;
        const msgs = session.msgs || [];
        return msgs.length > prev && msgs[msgs.length - 1] && msgs[msgs.length - 1].role === 'assistant';
      },
      beforeCount,
      { timeout }
    );

    const saved = await page.evaluate(async (waitPostCommit) => {
      const char = getChar();
      const session = getActiveSession(char.id);
      if (waitPostCommit && typeof _generationPostCommitTasks !== 'undefined') {
        const task = _generationPostCommitTasks.get(session);
        if (task) await task;
      }
      if (typeof flushPendingSave === 'function') await flushPendingSave();
      const last = session.msgs[session.msgs.length - 1];
      return {
        charId: char.id,
        sessionId: session.id,
        messageCount: session.msgs.length,
        replySeq: last ? last.seq : 0,
        replyContent: last ? String(last.content || '') : '',
      };
    }, options.waitPostCommit === true);

    if (options.waitIdle === true) await waitForChatIdle(page, timeout);
    return Object.assign(saved, { request: capturedRequest });
  } finally {
    if (unroute) await unroute().catch(() => {});
  }
}

module.exports = {
  openAppSession,
  stageImportCard,
  importCardFile,
  dismissEntryModals,
  enterCharacter,
  waitForChatIdle,
  configureMockProvider,
  sendMessageAndWaitSaved,
  sseBody,
};
