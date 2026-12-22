'use strict';

const assert = require('assert');
const path = require('path');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('./source');
const {capturePageDiagnostics} = require("./helpers/page-diagnostics");

const {waitForAppReady} = require('./helpers/app-ready');
const root = path.resolve(__dirname, '../..');
const assetsRoot = path.join(root, 'app/src/main/assets');
let browser;
let server;

(async () => {
  server = createAssetServer(assetsRoot);
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const {pageErrors, consoleErrors} = capturePageDiagnostics(page);
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page);
  await page.evaluate(() => {
    openModal('settings-modal');
    switchSettingsTab('routes', document.querySelector('#settings-modal .settings-tabs button[onclick="switchSettingsTab(\'routes\',this)"]'));
  });
  const originalRouteName = await page.locator('#s-model-preset-name').inputValue();
  await page.locator('#s-model-preset-name').fill('取消的任务模型方案');
  await page.locator('#settings-modal .modal-ft .btn.text').click();
  await page.evaluate(() => {
    openModal('settings-modal');
    switchSettingsTab('routes', document.querySelector('#settings-modal .settings-tabs button[onclick="switchSettingsTab(\'routes\',this)"]'));
  });
  assert.strictEqual(await page.locator('#s-model-preset-name').inputValue(), originalRouteName, '取消不保存任务模型草稿');
  await page.locator('#s-model-preset-name').fill('已保存的任务模型方案');
  await page.locator('#settings-modal .modal-ft .btn.primary').click();
  assert.strictEqual(await page.evaluate(() => activeModelPresetForSettings(D.settings).name), '已保存的任务模型方案');

  await page.evaluate(() => {
    openModal('settings-modal');
    switchSettingsTab('retrieval', document.querySelector('#settings-modal .settings-tabs button[onclick="switchSettingsTab(\'retrieval\',this)"]'));
  });
  const originalEmbeddingUrl = await page.locator('#s-embedding-api-url').inputValue();
  await page.locator('#s-embedding-api-url').fill('https://cancelled.example.test/v1');
  await page.locator('#settings-modal .modal-ft .btn.text').click();
  await page.evaluate(() => {
    openModal('settings-modal');
    switchSettingsTab('retrieval', document.querySelector('#settings-modal .settings-tabs button[onclick="switchSettingsTab(\'retrieval\',this)"]'));
  });
  assert.strictEqual(await page.locator('#s-embedding-api-url').inputValue(), originalEmbeddingUrl, '取消不保存语义检索草稿');

  await page.locator('label[for="s-embedding-enabled"]').click();
  await page.locator('label[for="s-vector-chats-enabled"]').click();
  await page.locator('#s-embedding-api-url').fill('https://open.bigmodel.cn/api/paas/v4');
  await page.locator('#s-embedding-api-key').fill('synthetic-key');
  await page.locator('#s-embedding-model').fill('embedding-3');
  await page.locator('#s-embedding-dimensions').fill('1024');
  await page.locator('#settings-modal .modal-ft .btn.primary').click();
  const saved = await page.evaluate(() => ({
    enabled: D.settings.embeddingEnabled,
    chatsEnabled: D.settings.vectorChatsEnabled,
    worldbookEnabled: D.worldBook.vector_enabled,
    apiUrl: D.settings.embeddingApiUrl,
    apiKey: D.settings.embeddingApiKey,
    model: D.settings.embeddingModel,
    dimensions: D.settings.embeddingDimensions,
  }));
  assert.deepStrictEqual(saved, {enabled: true, chatsEnabled: false, worldbookEnabled: true, apiUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKey: 'synthetic-key', model: 'embedding-3', dimensions: 1024});


  await page.evaluate(async () => {
    const character = {
      id: 'vector-self-built-character',
      name: '合成角色',
      localizedName: '合成角色',
      extensions: {},
      importMeta: {},
    };
    D.characters = [character];
    D.currentCharId = character.id;
    D.worldBook = {
      scan_depth: 20,
      token_budget: 2048,
      recursive: false,
      activeCategoryId: 'vector-self-built-category',
      globalCategoryIds: ['vector-self-built-category'],
      categories: [{
        id: 'vector-self-built-category',
        name: '自建世界书',
        entries: [],
        boundCharIds: [character.id],
      }],
    };
    openModal('wb-modal');
    await openWBEditor('vector-self-built-category');
    const control = document.getElementById('wb-trigger-mode');
    if (!control) throw new Error('世界书编辑器缺少触发策略三态选择');
    const modes = Array.from(control.options).map((option) => option.value);
    if (modes.join(',') !== 'keyword,constant,vector') throw new Error('触发策略必须是常驻、关键词、向量三选一');
    document.getElementById('wb-content').value = '港口的医生住在灯塔下';
    control.value = 'vector';
    await saveWBEntry();
    const category = D.worldBook.categories[0];
    if (category.entries.length !== 1 || category.entries[0].vectorized !== true) {
      throw new Error('勾选向量条目后必须保存 vectorized=true');
    }
    const entryId = category.entries[0].id;
    editWBEntry(category.id, 0);
    document.getElementById('wb-keys').value = '医生';
    control.value = 'keyword';
    await saveWBEntry();
    if (category.entries[0].vectorized !== false) throw new Error('取消向量条目后必须保存 vectorized=false');
    editWBEntry(category.id, 0);
    document.getElementById('wb-keys').value = '';
    control.value = 'vector';
    await saveWBEntry();
    const savedEntry = category.entries[0];
    if (savedEntry.id !== entryId || savedEntry.vectorized !== true || savedEntry.keys.length !== 0) {
      throw new Error('重新启用纯向量条目时必须保留条目身份并清空关键词');
    }
    // Keywords split on either comma, a regex keyword keeps its own; decorators typed first act as imported ones do.
    editWBEntry(category.id, 0);
    document.getElementById('wb-keys').value = '魔法，龙族, /甲，乙/';
    document.getElementById('wb-content').value = '@@activate\n@@depth 2\n灯塔已经熄灭';
    control.value = 'keyword';
    await saveWBEntry();
    const typed = category.entries[0];
    const form = [typed.keys, typed.content, typed.forceActivate, typed.position, typed.depth, document.getElementById('wb-content').value];
    if (JSON.stringify(form) !== JSON.stringify([['魔法', '龙族', '/甲，乙/'], '灯塔已经熄灭', true, 'at_depth', 2, '灯塔已经熄灭']))
      throw new Error('编辑器保存的关键词或指令不对：' + JSON.stringify(form));
    await saveWBEntry();
    if (category.entries[0].forceActivate !== true || category.entries[0].depth !== 2) throw new Error('再次保存必须保留已生效的指令');
  });
  // A blank embedding model is stored, shown and kept blank and marked unconfigured; saving other settings
  // does not fill it in.
  const blankModel = await page.evaluate(async () => {
    openModal('settings-modal');
    $('s-embedding-model').value = '';
    await saveSettings();
    closeModal('settings-modal');
    openModal('settings-modal');
    const shown = {value: $('s-embedding-model').value, placeholder: $('s-embedding-model').placeholder};
    $('s-embedding-dimensions').value = '512';
    await saveSettings();
    return {stored: D.settings.embeddingModel, shown, afterOtherSave: D.settings.embeddingModel};
  });
  assert.strictEqual(blankModel.stored, '');
  assert.strictEqual(blankModel.shown.value, '', '留空的嵌入模型须显示为空');
  assert.ok(blankModel.shown.placeholder.includes('未配置'), '留空的嵌入模型须标明未配置');
  assert.strictEqual(blankModel.afterOtherSave, '', '保存别的设置不得把留空的嵌入模型改写');

  // Model detections that overlap, or run while a route's provider changes, each land on the open draft and are saved.
  const detections = await page.evaluate(async () => {
    closeModal('settings-modal');
    D.settings.providers = [
      {id: 'detect-a', name: '检测甲', protocol: 'openai', apiUrl: 'https://detect-a.example.test/v1', apiKey: 'synthetic-a', model: ''},
      {id: 'detect-b', name: '检测乙', protocol: 'openai', apiUrl: 'https://detect-b.example.test/v1', apiKey: 'synthetic-b', model: ''},
    ];
    D.settings.activeProviderId = 'detect-a';
    const [routeA, routeB] = MODEL_ROUTE_DEFINITIONS.filter(def => def.key !== 'chat').map(def => def.key);
    D.settings.modelPresets = [{id: 'detect-routes', name: '检测路由', routes: {[routeA]: {providerId: 'detect-a'}, [routeB]: {providerId: 'detect-b'}}}];
    D.settings.activeModelPresetId = 'detect-routes';
    await saveData('meta', {urgent: true});
    const gates = {}, realFetch = window.fetch;
    window.fetch = (url, options) => {
      const host = new URL(String(url)).hostname;
      if (!host.endsWith('.example.test')) return realFetch(url, options);
      return new Promise(resolve => { gates[host] = resolve; });
    };
    const answer = (host, ids) => gates[host](new Response(JSON.stringify({data: ids.map(id => ({id}))}), {status: 200}));
    const until = check => new Promise(resolve => { const tick = () => check() ? resolve() : setTimeout(tick, 10); tick(); });
    try {
      openModal('settings-modal');
      switchSettingsTab('routes', document.querySelector('#settings-modal .settings-tabs button[onclick="switchSettingsTab(\'routes\',this)"]'));
      const first = detectRouteModels(routeA), second = detectRouteModels(routeB);
      await until(() => gates['detect-a.example.test'] && gates['detect-b.example.test']);
      answer('detect-b.example.test', ['model-b']);
      await second;
      answer('detect-a.example.test', ['model-a']);
      await first;
      const draftModels = id => providerFormSettings().providers.find(row => row.id === id).models;
      const overlapping = {a: draftModels('detect-a'), b: draftModels('detect-b'),
        routeOptions: Array.from($('s-route-' + routeA + '-model').options).map(option => option.value).filter(Boolean)};
      delete gates['detect-a.example.test'];
      const main = detectApiModels();
      await until(() => gates['detect-a.example.test']);
      $('s-route-' + routeB + '-provider').value = 'detect-a';
      changeRouteProvider(routeB);
      answer('detect-a.example.test', ['model-a', 'model-a2']);
      await main;
      const duringRouteChange = draftModels('detect-a');
      // The pick list belongs to the provider and type it was detected for.
      const picks = () => $('api-model-results').querySelectorAll('.api-model-option').length;
      const listed = [picks()];
      $('s-provider-select').value = 'detect-b';
      selectProviderForEditing();
      listed.push(picks());
      $('s-provider-select').value = 'detect-a';
      selectProviderForEditing();
      showDetectedModels(['model-a']);
      $('s-provider-protocol').value = 'anthropic';
      changeProviderProtocol();
      listed.push(picks());
      $('s-provider-protocol').value = 'openai';
      changeProviderProtocol();
      // A detection still running when a new provider is added never reports into the new one.
      delete gates['detect-a.example.test'];
      const abandoned = detectApiModels();
      await until(() => gates['detect-a.example.test']);
      const realInput = window.appInput;
      window.appInput = async () => '新供应商';
      await addApiProvider();
      window.appInput = realInput;
      answer('detect-a.example.test', ['model-a']);
      await abandoned;
      const added = editingProviderRecord();
      const addedMeanwhile = {name: added.name, models: added.models, picks: picks(), status: $('api-test-status').textContent, a: draftModels('detect-a')};
      window.appConfirm = async () => true;
      await deleteApiProvider();
      $('s-provider-select').value = 'detect-a';
      selectProviderForEditing();
      await saveSettings();
      const saved = D.settings.providers.map(row => [row.id, row.models]);
      // A detection that asked the old address does not land once the provider points elsewhere.
      delete gates['detect-a.example.test'];
      const late = detectRouteModels(routeA);
      await until(() => gates['detect-a.example.test']);
      $('s-api-url').value = 'https://detect-a-moved.example.test/v1';
      answer('detect-a.example.test', ['stale-model']);
      await late;
      const stale = {models: draftModels('detect-a'), status: $('s-route-' + routeA + '-status').className.includes('err')};
      // Deleting a provider takes its model out of every route scheme with it, not only the open one.
      const draft = providerFormSettings();
      draft.modelPresets.push({id: 'other-routes', name: '另一套', routes: {[routeA]: {providerId: 'detect-a', model: 'model-a', reasoningEffort: 'low'}}});
      window.appConfirm = async () => true;
      await deleteApiProvider();
      const afterDelete = providerFormSettings().modelPresets.map(row => row.routes[routeA] || null);
      return {overlapping, duringRouteChange, listed, addedMeanwhile, saved, stale, afterDelete};
    } finally {
      window.fetch = realFetch;
    }
  });
  assert.deepStrictEqual(detections.overlapping, {a: ['model-a'], b: ['model-b'], routeOptions: ['model-a']}, '先发起、后完成的检测结果须落在当前草稿');
  assert.deepStrictEqual(detections.duringRouteChange, ['model-a', 'model-a2'], '检测期间改路由选择不得丢掉检测结果');
  assert.deepStrictEqual(detections.listed, [2, 0, 0], '切换供应商或接口类型后不得还能点选上一家的模型');
  assert.deepStrictEqual(detections.addedMeanwhile, {name: '新供应商', models: [], picks: 0, status: '', a: ['model-a', 'model-a2']}, '检测期间新增供应商，迟到结果不得出现在新供应商上');
  assert.deepStrictEqual(detections.afterDelete, [null, {reasoningEffort: 'low'}], '删除供应商后各套路由不得残留它的模型名');
  assert.deepStrictEqual(detections.saved, [['detect-a', ['model-a', 'model-a2']], ['detect-b', ['model-b']]], '检测到的模型须能保存');
  assert.deepStrictEqual(detections.stale, {models: ['model-a', 'model-a2'], status: true}, '问旧地址的检测结果不得覆盖已改地址的供应商');

  assert.deepStrictEqual(pageErrors, []);
  assert.deepStrictEqual(consoleErrors, []);
  console.log('vector settings and worldbook edits preserve saved values');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
