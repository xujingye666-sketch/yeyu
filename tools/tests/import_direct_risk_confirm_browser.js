'use strict';

// Direct import leaves foreign trigger words without Chinese aliases unreachable from Chinese chat, so
// the character card and world book imports both ask first. Only the items set to direct import with
// such words are listed; with none the import goes ahead unasked, and cancelling keeps the preview.
// A foreign word beside a Chinese one that already triggers the entry is no risk; kanji alone are not Chinese.
const assert = require('assert');
const path = require('path');
const {listenOnBrowserSafePort, loadPlaywright, createAssetServer} = require('./source');
const {capturePageDiagnostics} = require('./helpers/page-diagnostics');
const {waitForAppReady} = require('./helpers/app-ready');

const root = path.resolve(__dirname, '../..');
let browser;
let server;

(async () => {
  server = createAssetServer(path.join(root, 'app/src/main/assets'));
  const port = await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const {pageErrors} = capturePageDiagnostics(page, {captureConsole: false});
  await page.goto(`http://127.0.0.1:${port}/index.html`, {waitUntil: 'load'});
  await waitForAppReady(page, {timeout: 15000});

  const result = await page.evaluate(async () => {
    toast = () => {};
    const asked = [];
    let answer = false;
    window.appConfirm = async (message, title, ok) => { asked.push({message, title, ok}); return answer; };
    const englishBook = (name, count) => ({name, entries: Array.from({length: count}, (_, index) => ({name: `${name} ${index}`, keys: [`${name} key ${index}`], content: 'English lore'}))});
    const englishCard = (name, count) => ({spec: 'chara_card_v2', spec_version: '2.0', data: {name, description: 'English card', character_book: englishBook(name + ' Lore', count)}});
    const chineseCard = {spec: 'chara_card_v2', spec_version: '2.0', data: {name: '中文角色', description: '中文内容', character_book: {name: '中文书', entries: [{name: '地点', keys: ['神社'], content: '中文正文'}]}}};
    const out = {};

    // One Chinese-named entry per case, read back from what the import preview tells the reader.
    const previewOf = async (entry) => {
      const card = {spec: 'chara_card_v2', spec_version: '2.0', data: {name: '判断角色', description: '中文内容',
        character_book: {name: '判断书', entries: [{name: '条目', content: '灵梦住在神社里，平时负责打扫。', ...entry}]}}};
      loadCharacterCardJsonIntoImportPreview(JSON.stringify(card), '粘贴 JSON');
      const text = $('import-preview').textContent, risk = /直接导入时 (\d+) 个外语触发词/.exec(text);
      stageStandaloneWorldBookImport({entries: [{name: '条目', content: '灵梦住在神社里，平时负责打扫。', ...entry}]}, '判断书.json');
      const book = auditStandaloneWorldBookImportLocalization(_pendingWorldBookImports[0]);
      resetPendingWorldBookImport(true);
      const row = {risk: risk ? Number(risk[1]) : 0, mode: pendingImportMode(pending[0]), book: importTriggerRisk(book)};
      resetImport();
      return [row.risk, row.mode, row.book].join('/');
    };
    const japanese = '博麗神社の巫女である。空を飛ぶ能力を持ち、妖怪を退治している。';
    openModal('import-modal');
    out.judged = {
      chineseBesideForeign: await previewOf({keys: ['灵梦', 'れいむ', 'Reimu']}),
      chineseRegex: await previewOf({keys: ['/(灵梦|Reimu)/i', 'Hakurei']}),
      chineseAlias: await previewOf({keys: ['Reimu', 'Hakurei'], extensions: {yeyu: {key_alias_map: {Reimu: ['灵梦']}}}}),
      nameless: await previewOf({name: '', keys: ['Reimu', '灵梦']}),
      foreignOnly: await previewOf({keys: ['れいむ', 'Reimu']}),
      kanjiWithKana: await previewOf({keys: ['魔法使い', 'wizard'], content: japanese}),
      kanjiInJapanese: await previewOf({keys: ['結界', '勇者', 'けっかい'], content: japanese}),
      kanjiInEnglish: await previewOf({keys: ['霊夢', 'Reimu'], content: 'The shrine maiden of the border.'}),
      namesInEnglish: await Promise.all(['林玥', ...Array.from('喆珺堃翀祎瑄婳芃璟'), '髙木', '山﨑', '森鷗外', '一之瀨'].map((name) => previewOf({keys: [name, 'Lin'], content: 'const shop = open();'}))),
      oldFormsInJapanese: await previewOf({keys: ['森鷗外', 'weather'], content: japanese}),
      chineseInJapanese: await previewOf({keys: ['灵梦', 'れいむ'], content: japanese}),
      regexNeedsForeign: await previewOf({keys: ['/Reimu(灵梦)/i', 'Hakurei']}),
      regexWithLookahead: await previewOf({keys: ['/(灵梦|Reimu)(?!测试)/i', 'Hakurei']}),
      regexSequence: await previewOf({keys: ['/灵梦.*神社/', 'Hakurei']}),
      japaneseAlias: await previewOf({keys: ['wizard', 'mage'], extensions: {yeyu: {key_alias_map: {wizard: ['魔法使い']}}}}),
      excludingRegex: await previewOf({keys: ['/Reimu(?!灵梦)/', 'Hakurei']}),
      secondaryAny: await previewOf({keys: ['灵梦'], secondary_keys: ['夜晚', 'night'], selective: true}),
      secondaryAnyForeign: await previewOf({keys: ['灵梦'], secondary_keys: ['night', 'moon'], selective: true}),
      secondaryAll: await previewOf({keys: ['灵梦'], secondary_keys: ['夜晚', 'night'], selective: true, extensions: {selectiveLogic: 3}}),
      secondaryAllLooseAlias: await previewOf({keys: ['灵梦'], secondary_keys: ['夜晚', 'moon'], selective: true, selectiveLogic: 3, secondaryKeyAliases: ['月亮']}),
      secondaryNotAny: await previewOf({keys: ['灵梦'], secondary_keys: ['夜晚', 'night'], selective: true, selectiveLogic: 2}),
      secondaryNotAll: await previewOf({keys: ['灵梦'], secondary_keys: ['夜晚', 'night'], selective: true, selectiveLogic: 1}),
      secondaryUnused: await previewOf({keys: ['灵梦'], secondary_keys: ['night'], selective: false}),
    };
    closeModal('import-modal');

    // Character cards: two risky direct cards around a risky card set to AI and a Chinese direct card.
    openModal('import-modal');
    loadCharacterCardJsonIntoImportPreview(JSON.stringify([englishCard('Alpha', 2), englishCard('Beta', 3), chineseCard, englishCard('Delta', 1)]), '粘贴 JSON');
    [0, 2, 3].forEach(index => setPendingImportMode(index, 'direct'));
    setPendingImportMode(1, 'ai');
    const charactersBefore = D.characters.length;
    await confirmImport();
    out.cardCancel = {
      asked: asked.splice(0),
      pending: pending.map(card => card.name),
      modes: pending.map(card => pendingImportMode(card)),
      previewKept: !!document.querySelector('#import-preview .import-confirm'),
      imported: D.characters.length - charactersBefore,
    };
    loadCharacterCardJsonIntoImportPreview(JSON.stringify(chineseCard), '粘贴 JSON');
    setPendingImportMode(0, 'direct');
    await confirmImport();
    out.cardSafe = {asked: asked.splice(0), imported: D.characters.length - charactersBefore};
    // Going ahead in the dialog imports the risky card as it is.
    answer = true;
    loadCharacterCardJsonIntoImportPreview(JSON.stringify(englishCard('Echo', 1)), '粘贴 JSON');
    setPendingImportMode(0, 'direct');
    await confirmImport();
    out.cardAccepted = {asked: asked.splice(0).length, imported: D.characters.length - charactersBefore, kept: D.characters.some(row => row.name === 'Echo')};
    answer = false;

    // Once the save has begun the import can no longer be cancelled, and loosely typed fields arrive as text.
    const save = saveData;
    let duringSave = null;
    const cancelDuringSave = async function () {
      const cancel = $('import-progress-cancel');
      cancel.click();
      duringSave = {disabled: cancel.disabled, cancelled: _importLocalizationCancelled};
      return save.apply(this, arguments);
    };
    saveData = cancelDuringSave;
    loadCharacterCardJsonIntoImportPreview(JSON.stringify({name: '宽松字段', description: 5, tags: ['奇幻', 2024, null]}), '粘贴 JSON');
    setPendingImportMode(0, 'direct');
    await confirmImport();
    saveData = save;
    const loose = D.characters.find(row => row.name === '宽松字段');
    out.duringSave = duringSave;
    out.looseFields = {description: loose.description, tags: loose.tags, listed: $('char-list').textContent.includes('宽松字段')};
    closeModal('import-modal');

    // World books: six risky categories set to direct, one risky set to AI, one Chinese set to direct.
    const categories = [1, 2, 3, 4, 5, 6].map(count => englishBook('Book ' + count, count));
    categories.splice(1, 0, englishBook('Book AI', 4));
    const chineseBook = {name: '中文分类', entries: [{name: '地点', keys: ['神社'], content: '中文正文'}]};
    categories.push(chineseBook);
    stageStandaloneWorldBookImport({categories}, '粘贴 JSON');
    setAllPendingWorldBookImportModes('direct');
    setPendingWorldBookImportMode(1, 'ai');
    const booksBefore = (D.worldBook.categories || []).length;
    await confirmWBImport();
    out.bookCancel = {
      asked: asked.splice(0),
      pending: _pendingWorldBookImports.map(group => group.name),
      modes: _pendingWorldBookImports.map(group => pendingWorldBookImportMode(group)),
      status: $('wb-import-status').textContent,
      imported: (D.worldBook.categories || []).length - booksBefore,
    };
    stageStandaloneWorldBookImport({categories: [chineseBook]}, '粘贴 JSON');
    setAllPendingWorldBookImportModes('direct');
    duringSave = null;
    saveData = cancelDuringSave;
    await confirmWBImport();
    saveData = save;
    out.bookDuringSave = duringSave;
    out.bookSafe = {asked: asked.splice(0), imported: (D.worldBook.categories || []).length - booksBefore};
    answer = true;
    stageStandaloneWorldBookImport({categories: [englishBook('Book Go', 2)]}, '粘贴 JSON');
    setAllPendingWorldBookImportModes('direct');
    await confirmWBImport();
    out.bookAccepted = {asked: asked.splice(0).length, imported: (D.worldBook.categories || []).length - booksBefore};
    return out;
  });

  assert.deepStrictEqual(result.judged, {
    chineseBesideForeign: '0/direct/0', chineseRegex: '0/direct/0', chineseAlias: '0/direct/0', nameless: '0/direct/0',
    foreignOnly: '2/ai/2', kanjiWithKana: '1/ai/1', kanjiInJapanese: '1/ai/1', kanjiInEnglish: '1/ai/1',
    namesInEnglish: [...Array(10).fill('0/direct/0'), '1/ai/1', '1/ai/1', '1/ai/1', '1/ai/1'],
    oldFormsInJapanese: '1/ai/1', chineseInJapanese: '0/direct/0', excludingRegex: '1/ai/1', regexNeedsForeign: '1/ai/1', regexWithLookahead: '0/direct/0',
    regexSequence: '0/direct/0', japaneseAlias: '1/ai/1',
    secondaryAny: '0/direct/0', secondaryAnyForeign: '2/ai/2', secondaryAll: '1/ai/1',
    secondaryAllLooseAlias: '1/ai/1', secondaryNotAny: '0/direct/0', secondaryNotAll: '1/ai/1', secondaryUnused: '0/direct/0',
  }, '已有中文触发词的条目不报风险、不推荐汉化；只有外语触发词或仍缺中文条件的照旧提示');
  assert.deepStrictEqual(result.cardCancel, {
    asked: [{
      message: '以下角色卡的英文触发词可能无法被中文对话触发：\n\n「Alpha」：2 个触发词缺少中文别名\n「Delta」：1 个触发词缺少中文别名\n\n直接导入不调用 AI、不修改原内容；也可以返回预览改选“AI 汉化后导入”。',
      title: '直接导入风险',
      ok: '仍然直接导入',
    }],
    pending: ['Alpha', 'Beta', '中文角色', 'Delta'],
    modes: ['direct', 'ai', 'direct', 'direct'],
    previewKept: true,
    imported: 0,
  }, '角色卡直接导入风险：只列选了直接导入且有风险的卡，取消后回到预览');
  assert.deepStrictEqual(result.cardSafe, {asked: [], imported: 1}, '没有风险的角色卡直接导入不应询问');
  assert.deepStrictEqual(result.cardAccepted, {asked: 1, imported: 2, kept: true}, '确认风险后角色卡应照原样直接导入');
  assert.deepStrictEqual(result.duringSave, {disabled: true, cancelled: false}, '开始保存后取消按钮必须停用');
  assert.deepStrictEqual(result.bookDuringSave, {disabled: true, cancelled: false}, '世界书开始保存后取消按钮必须停用');
  assert.deepStrictEqual(result.looseFields, {description: '5', tags: ['奇幻', '2024'], listed: true}, '非文本字段转成文本，角色列表照常刷新');
  assert.deepStrictEqual(result.bookCancel, {
    asked: [{
      message: '以下分类仍有 21 个外语触发词缺少中文别名：\n• Book 1：1 个\n• Book 2：2 个\n• Book 3：3 个\n• Book 4：4 个\n• Book 5：5 个\n另有 1 个分类。\n\n继续会按原文直接导入，不调用 AI；选择「取消」可回到预览改为 AI 汉化。',
      title: '直接导入风险提示',
      ok: '继续导入',
    }],
    pending: ['Book 1', 'Book AI', 'Book 2', 'Book 3', 'Book 4', 'Book 5', 'Book 6', '中文分类'],
    modes: ['direct', 'ai', 'direct', 'direct', 'direct', 'direct', 'direct', 'direct'],
    status: '已返回预览，尚未导入任何世界书',
    imported: 0,
  }, '世界书直接导入风险：总数、前五项与剩余分类数，取消后回到预览');
  assert.deepStrictEqual(result.bookSafe, {asked: [], imported: 1}, '没有风险的世界书直接导入不应询问');
  assert.deepStrictEqual(result.bookAccepted, {asked: 1, imported: 2}, '确认风险后世界书应照原样直接导入');
  assert.deepStrictEqual(pageErrors, []);
  console.log('direct import risk confirmation passed');
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
