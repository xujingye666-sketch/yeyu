'use strict';

// Replacing a character with a new copy of its card pairs each of the new card's books with the book the
// previous import left behind: by the name in the card file, then the Chinese name, then the category name,
// and only on a single unambiguous match. A paired book keeps its category, name and user-added entries;
// the card's book pointer follows the category that replaced the book it names.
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
    saveData = async () => {};
    const book = (name, extra) => Object.assign({name, entries: [{keys: ['钥匙'], content: name + ' 正文'}, {keys: ['门'], content: name + ' 另一条'}]}, extra || {});
    function cardJson(data) {
      return {spec: 'chara_card_v2', spec_version: '2.0', data: Object.assign({name: '替换角色', description: '合成', first_mes: '开场'}, data)};
    }
    async function importFresh(data) {
      D.characters = [];
      D.chats = {};
      D.worldBook = {categories: [], globalCategoryIds: [], activeCategoryId: ''};
      const card = initializeCardForImport(parseCard(cardJson(data)));
      await commitPreparedCharacterCards([card]);
      return D.characters[0];
    }
    async function replace(previous, data) {
      const card = initializeCardForImport(parseCard(cardJson(data)));
      card.name = previous.name;
      await commitPreparedCharacterCards([card], {replaceId: previous.id});
      const char = D.characters.find(row => row.id === previous.id);
      return {
        world: (char.extensions && char.extensions.world) || '',
        books: D.worldBook.categories.map(row => ({
          name: row.name,
          owned: row.ownerCharId === previous.id,
          bound: (row.boundCharIds || []).length,
          entries: row.entries.length,
          userEntries: row.entries.filter(entry => entry._rawSource !== 'character_card').length,
        })),
        synced: ((char.importMeta.worldBookImportReport || {}).synced || []).map(row => [row.name, row.replaced, row.imported, row.kept]),
        active: (D.worldBook.categories.find(row => row.id === D.worldBook.activeCategoryId) || {}).name || '',
      };
    }
    function addUserEntry(category) {
      category.entries.push(normalizeWBEntry({keys: ['自加'], content: '用户自己加的条目'}));
      normalizeWorldBookCategoryEntryIds(category);
    }
    const out = {};

    // The name in the card file pairs a book the user renamed; the pointer follows the kept name.
    let char = await importFresh({character_book: book('Lore'), extensions: {world: 'Lore'}});
    D.worldBook.categories[0].name = '我的书';
    char.extensions.world = '我的书';
    addUserEntry(D.worldBook.categories[0]);
    out.byRawName = await replace(char, {character_book: book('Lore', {entries: [{keys: ['新'], content: '新正文'}]}), extensions: {world: 'Lore'}});

    // Older imports kept no file name: the Chinese name pairs next.
    char = await importFresh({character_book: book('Lore', {localized_name: '传说之书'})});
    delete D.worldBook.categories[0].sourceMeta;
    D.worldBook.categories[0].name = '改过的名字';
    out.byLocalizedName = await replace(char, {character_book: book('Lore', {localized_name: '传说之书'})});

    // With neither, the category name pairs last.
    char = await importFresh({character_book: book('Lore')});
    delete D.worldBook.categories[0].sourceMeta;
    out.byName = await replace(char, {character_book: book('Lore')});

    // A different file name rules a book out even when the category name matches.
    char = await importFresh({character_book: book('Lore')});
    D.worldBook.categories[0].sourceMeta.rawName = 'Other';
    out.rawNameConflict = await replace(char, {character_book: book('Lore')});

    // Two equally good candidates pair neither.
    char = await importFresh({character_book: book('Lore', {localized_name: '传说之书'})});
    delete D.worldBook.categories[0].sourceMeta;
    D.worldBook.categories[0].name = '甲';
    D.worldBook.categories.push(Object.assign(copyJsonData(D.worldBook.categories[0]), {id: 'cat_twin', name: '乙'}));
    out.ambiguous = await replace(char, {character_book: book('Lore', {localized_name: '传说之书'})});

    // A card without its own book keeps its pointer unless the book it names was replaced, then follows it.
    char = await importFresh({extensions: {world: 'Extra', yeyu: {boundWorldBooks: [book('Extra')]}}});
    D.worldBook.categories[0].name = '附加';
    out.additionalPointer = await replace(char, {extensions: {world: 'Extra', yeyu: {boundWorldBooks: [book('Extra')]}}});
    char = await importFresh({extensions: {world: 'Elsewhere', yeyu: {boundWorldBooks: [book('Extra')]}}});
    out.pointerElsewhere = await replace(char, {extensions: {world: 'Elsewhere', yeyu: {boundWorldBooks: [book('Extra')]}}});

    // An ownerless book counts as this character's only when it is bound to this character alone.
    char = await importFresh({character_book: book('Lore')});
    delete D.worldBook.categories[0].ownerCharId;
    out.ownerlessSingle = await replace(char, {character_book: book('Lore')});
    char = await importFresh({character_book: book('Lore')});
    delete D.worldBook.categories[0].ownerCharId;
    D.worldBook.categories[0].boundCharIds.push('someone-else');
    out.ownerlessShared = await replace(char, {character_book: book('Lore')});
    return out;
  });

  assert.deepStrictEqual(result.byRawName, {
    world: '我的书',
    books: [{name: '我的书', owned: true, bound: 1, entries: 2, userEntries: 1}],
    synced: [['我的书', 2, 1, 1]],
    active: '我的书',
  }, '按卡内原名配对改名后的随卡书，保留用户条目，指针跟随保留的名字');
  assert.deepStrictEqual(result.byLocalizedName.books.map(row => row.name), ['改过的名字'], '没有原名时按中文名配对');
  assert.strictEqual(result.byLocalizedName.world, '改过的名字');
  assert.deepStrictEqual(result.byName.books.map(row => row.name), ['Lore'], '原名与中文名都没有时按分类名配对');
  assert.deepStrictEqual(result.byName.synced, [['Lore', 2, 2, 0]]);
  assert.deepStrictEqual(result.rawNameConflict, {
    world: 'Lore #2',
    books: [{name: 'Lore', owned: true, bound: 1, entries: 2, userEntries: 0}, {name: 'Lore #2', owned: true, bound: 1, entries: 2, userEntries: 0}],
    synced: [],
    active: 'Lore #2',
  }, '卡内原名不同时即使分类名相同也不配对');
  assert.deepStrictEqual(result.ambiguous.books.map(row => row.name), ['甲', '乙', '传说之书'], '候选不唯一时不配对');
  assert.strictEqual(result.ambiguous.world, '传说之书');
  assert.deepStrictEqual(result.additionalPointer.books.map(row => row.name), ['附加']);
  assert.strictEqual(result.additionalPointer.world, '附加', '没有主随卡书时，指针跟随替换了它所指那本书的分类');
  assert.strictEqual(result.pointerElsewhere.world, 'Elsewhere', '指针指向别处时保持原样');
  assert.deepStrictEqual(result.ownerlessSingle.books.map(row => [row.name, row.owned]), [['Lore', true]], '只绑定本角色的无主随卡书参与配对并归属本角色');
  assert.deepStrictEqual(result.ownerlessShared.books.map(row => [row.name, row.owned]), [['Lore', false], ['Lore #2', true]], '绑定多个角色的无主随卡书不参与配对');
  assert.deepStrictEqual(pageErrors, []);
  console.log('card replace import pairing passed');
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
