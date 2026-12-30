'use strict';

// 预算与输出上限的默认语义：全新数据一律不限（0），界面留空与 0 同义，
// 已保存过的旧数值不被改写，输出上限为 0 时请求不携带 max_tokens。

const assert = require('assert');
const path = require('path');
const { createAssetServer, listenOnBrowserSafePort, loadPlaywright } = require('./source');
const { capturePageDiagnostics } = require('./helpers/page-diagnostics');

const {waitForAppReady} = require('./helpers/app-ready');
const root = path.resolve(__dirname, '../..');
const assets = path.join(root, 'app/src/main/assets');

let browser;
let server;

(async () => {
  server = createAssetServer(assets);
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const { pageErrors } = capturePageDiagnostics(page, { captureConsole: false });
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  await page.goto(url, { waitUntil: 'load' });
  await waitForAppReady(page, { timeout: 15000 });

  // 1. 全新数据：七项预算/输出上限全部为不限。
  const shipped = await page.evaluate(() => {
    D = defaults();
    return {
      worldBookTokenBudget: D.worldBook.token_budget,
      worldBookBudgetPercent: worldBookSettings().budgetPercent,
      worldBookBudgetCap: worldBookSettings().budgetCap,
      memoryRetrievalTokenBudget: D.settings.memoryRetrievalTokenBudget,
      summaryTokenLimit: D.settings.summaryTokenLimit,
      styleAuditMaxTokens: taskMaxTokens('styleAuditMaxTokens'),
      wheelSchemeMaxTokens: taskMaxTokens('wheelSchemeMaxTokens'),
      risuCardFallback: YeyuRisuLorebook.normalizeSettings({}).tokenBudget,
      risuCardDefault: risuLorebookDefaultSettings({ character_book: null }).tokenBudget,
    };
  });
  assert.deepStrictEqual(shipped, {
    worldBookTokenBudget: 0,
    worldBookBudgetPercent: 0,
    worldBookBudgetCap: 0,
    memoryRetrievalTokenBudget: 0,
    summaryTokenLimit: 0,
    styleAuditMaxTokens: 0,
    wheelSchemeMaxTokens: 0,
    risuCardFallback: 0,
    risuCardDefault: 0,
  }, '全新数据下七项预算/输出上限都必须是不限（0）');

  // 2. 已保存的旧数值不迁移：重载后仍是原值。
  await page.evaluate(async () => {
    D = defaults();
    D.worldBook.token_budget = 2048;
    D.worldBook.budget_percent = 25;
    Object.assign(D.settings, {
      summaryTokenLimit: 8192,
      memoryRetrievalTokenBudget: 1200,
      styleAuditMaxTokens: 512,
      wheelSchemeMaxTokens: 8192,
    });
    await saveData(['meta', 'characters', 'personas', 'worldbook', 'sessions', 'wheels'], { urgent: true });
  });
  await page.reload({ waitUntil: 'load' });
  await waitForAppReady(page, { timeout: 15000 });
  const preserved = await page.evaluate(() => ({
    worldBookTokenBudget: D.worldBook.token_budget,
    worldBookBudgetPercent: worldBookSettings().budgetPercent,
    memoryRetrievalTokenBudget: D.settings.memoryRetrievalTokenBudget,
    summaryTokenLimit: D.settings.summaryTokenLimit,
    styleAuditMaxTokens: taskMaxTokens('styleAuditMaxTokens'),
    wheelSchemeMaxTokens: taskMaxTokens('wheelSchemeMaxTokens'),
  }));
  assert.deepStrictEqual(preserved, {
    worldBookTokenBudget: 2048,
    worldBookBudgetPercent: 25,
    memoryRetrievalTokenBudget: 1200,
    summaryTokenLimit: 8192,
    styleAuditMaxTokens: 512,
    wheelSchemeMaxTokens: 8192,
  }, '升级不得改写用户已保存的预算与输出上限');

  // 3. 界面留空或填 0 都必须能保存成不限，并在重载后保持。
  await page.evaluate(async () => {
    openWBSection('settings');
    loadWBSettings();
    document.getElementById('wb-budget-percent').value = '';
    document.getElementById('wb-token-budget').value = '0';
    await saveWBSettings();

    loadMemoryManager();
    document.getElementById('mm-summary-token-limit').value = '';
    document.getElementById('mm-memory-token-budget').value = '0';
    await saveMemoryManager();

    loadSettingsForm();
    document.getElementById('s-style-audit-max-tokens').value = '';
    await saveSettings();

    openWheelSchemeManager();
    document.getElementById('wheel-scheme-max-tokens').value = '0';
    await saveWheelSchemeManager();
  });
  await page.reload({ waitUntil: 'load' });
  await waitForAppReady(page, { timeout: 15000 });
  const savedZero = await page.evaluate(() => {
    openWBSection('settings');
    loadWBSettings();
    loadMemoryManager();
    loadSettingsForm();
    openWheelSchemeManager();
    return {
      stored: {
        worldBookTokenBudget: D.worldBook.token_budget,
        worldBookBudgetPercent: D.worldBook.budget_percent,
        memoryRetrievalTokenBudget: D.settings.memoryRetrievalTokenBudget,
        summaryTokenLimit: D.settings.summaryTokenLimit,
        styleAuditMaxTokens: D.settings.styleAuditMaxTokens,
        wheelSchemeMaxTokens: D.settings.wheelSchemeMaxTokens,
      },
      shown: [
        'wb-token-budget', 'wb-budget-percent', 'mm-memory-token-budget',
        'mm-summary-token-limit', 's-style-audit-max-tokens', 'wheel-scheme-max-tokens',
      ].map(id => document.getElementById(id).value),
    };
  });
  assert.deepStrictEqual(savedZero.stored, {
    worldBookTokenBudget: 0,
    worldBookBudgetPercent: 0,
    memoryRetrievalTokenBudget: 0,
    summaryTokenLimit: 0,
    styleAuditMaxTokens: 0,
    wheelSchemeMaxTokens: 0,
  }, '留空或填 0 必须能保存为不限');
  assert.deepStrictEqual(savedZero.shown, ['', '', '', '', '', ''], '保存后的不限在界面上留空，由占位文字说明');

  // 4. 输出上限为 0 时辅助任务请求不得携带 max_tokens；填写正数仍按该值发送。
  const structured = await page.evaluate(async () => {
    const realFetch = window.fetch;
    const bodies = [];
    window.fetch = async (_url, options) => {
      bodies.push(JSON.parse(options.body));
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"probe":true}' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };
    try {
      ensureProviderSettings(D.settings);
      activeProviderForSettings(D.settings).apiKey = 'structured-probe-key';
      activeProviderForSettings(D.settings).model = 'structured-probe-model';
      D.settings.maxTokens = 2048;
      const run = async () => requestStructuredJson('系统', '用户', {
        route: 'memorySummary',
        schema: value => !!(value && value.probe === true),
        maxTokens: memoryV5SummaryMaxTokens(),
        ignoreUserMaxTokens: true,
      });
      D.settings.summaryTokenLimit = 0;
      await run();
      D.settings.summaryTokenLimit = 16384;
      await run();
      return bodies.map(body => (Object.prototype.hasOwnProperty.call(body, 'max_tokens') ? body.max_tokens : null));
    } finally {
      window.fetch = realFetch;
    }
  });
  assert.deepStrictEqual(structured, [null, 16384], '整理输出上限为 0 时请求不得带 max_tokens，正数时必须按该值发送');

  // 5. 摘要写到上限被截断时，提示要说出真实的入口和设置名；核对新旧辅助记忆的那次请求用同一个上限，调大才有用。
  const truncated = await page.evaluate(async () => {
    const realFetch = window.fetch;
    const bodies = [];
    const reply = (content, finish) =>
      new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: finish }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    try {
      window.fetch = async () => reply('{"history_outline":"', 'length');
      const messages = [];
      for (const limit of [0, 4096, 65536]) {
        D.settings.summaryTokenLimit = limit;
        await requestStructuredJson('系统', '用户', {
          route: 'memorySummary',
          schema: () => true,
          maxTokens: memoryV5SummaryMaxTokens(),
          ignoreUserMaxTokens: true,
        }).catch(error => messages.push(error.message));
      }
      window.fetch = async (_url, options) => {
        bodies.push(JSON.parse(options.body));
        return reply('{"operations":[{"candidate_index":0,"action":"add","target_id":""}]}', 'stop');
      };
      D.settings.summaryTokenLimit = 16384;
      const entry = content =>
        memoryV5NormalizeLongTerm(
          { type: 'relationship_change', subject: '林舟', object: '沈月', content, importance: 4, origin: 'summary' },
          'probe',
          { start: 1, end: 2, hash: 'probe' }
        );
      const store = { longTermEntries: [entry('林舟与沈月在灯塔下争吵后和解')] };
      await memoryV5ResolveLifecycleOperations(store, [entry('林舟与沈月在灯塔下再次争吵后分开')], new AbortController(), D.settings);
      return { messages, limits: bodies.map(body => body.max_tokens) };
    } finally {
      window.fetch = realFetch;
    }
  });
  assert.strictEqual(truncated.messages.length, 3, '摘要被截断必须报错');
  truncated.messages.slice(0, 2).forEach(message => {
    assert.ok(message.includes('「记忆 → 整理设置」') && message.includes('「摘要长度上限」'), '截断提示必须写明去哪里调哪一项：' + message);
  });
  assert.ok(truncated.messages[0].includes('32768') && truncated.messages[1].includes('4096'), '没设上限与设了上限要分开说明');
  assert.ok(!truncated.messages[2].includes('调大') && truncated.messages[2].includes('「设置 → 任务模型」'), '已经是最大时不能再叫人调大');
  assert.deepStrictEqual(
    await page.evaluate(() =>
      [401, 404, 429, 503].map(status =>
        styleAuditFailureReason(Object.assign(new Error(providerHttpErrorText(status)), { status }))
      )
    ).then(reasons => reasons.map(reason => reason.includes('网络'))),
    [false, false, false, false],
    '接口报错不能说成网络异常'
  );
  assert.deepStrictEqual(truncated.limits, [16384], '核对辅助记忆的请求必须沿用用户设的上限');

  // The settings page takes every default from defaults(): a missing value shows it, and the
  // parameter page's reset restores it. Rows that show the stored value as is stay out of the missing case.
  const registry = await page.evaluate(() => {
    const storedAsIs = ['s-embedding-model', 's-show-thinking', 's-inner-os'];
    const shown = settings => {
      D = defaults();
      D.settings = settings;
      ensureProviderSettings(D.settings);
      renderSettingsForm();
      const values = {};
      SETTINGS_PAGE_FIELDS.forEach(row => {
        if (row.key && row.kind !== 'prompt') values[row.id] = $(row.id).type === 'checkbox' ? $(row.id).checked : $(row.id).value;
      });
      return values;
    };
    const shipped = shown(defaults().settings);
    const missing = defaults().settings;
    SETTINGS_PAGE_FIELDS.forEach(row => { if (row.key && !storedAsIs.includes(row.id)) delete missing[row.key]; });
    const absent = shown(missing);
    storedAsIs.forEach(id => { delete absent[id]; });
    SETTINGS_PAGE_FIELDS.forEach(row => { if (row.parameter) $(row.id).value = '7'; });
    resetParameterSettings();
    const reset = {};
    SETTINGS_PAGE_FIELDS.forEach(row => { if (row.parameter) reset[row.id] = $(row.id).value; });
    const parameterShipped = {};
    Object.keys(reset).forEach(id => { parameterShipped[id] = shipped[id]; });
    const absentFromDefaults = SETTINGS_PAGE_FIELDS.filter(row => row.key && row.kind !== 'prompt' && !(row.key in defaults().settings)).map(row => row.key);
    return {shipped, absent, reset, parameterShipped, absentFromDefaults};
  });
  Object.keys(registry.absent).forEach(id => assert.strictEqual(registry.absent[id], registry.shipped[id], id + ' 缺键时须显示 defaults() 的值'));
  assert.deepStrictEqual(registry.reset, registry.parameterShipped, '恢复参数页默认值须回到 defaults()');
  assert.deepStrictEqual(registry.absentFromDefaults, ['autoContinueOnTruncation'], '只有截断补写开关不在 defaults() 里，缺键按关闭');
  assert.strictEqual(registry.shipped['s-auto-continue-truncation'], false);

  assert.deepStrictEqual(pageErrors, [], '真实页面不得出现脚本错误');
  console.log(JSON.stringify({
    tokenBudgetUnlimitedDefaults: true,
    shippedDefaults: shipped,
    storedValuesPreserved: preserved,
    blankAndZeroSaved: savedZero.stored,
    structuredMaxTokens: structured,
  }));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close().catch(() => {});
  if (server) await new Promise(resolve => server.close(resolve));
});
