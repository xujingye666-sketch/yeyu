'use strict';

// Replacing a character with a new copy of its card pairs each of the new card's books with the book the
// previous import left behind: by the name in the card file, then the Chinese name, then the category name,
// and only on a single unambiguous match. A paired book keeps its category, name and user-added entries;
// the card's book pointer follows the category that holds the book it names. New and duplicated characters
// get books of their own, whatever names are already taken.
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

  await page.evaluate(() => {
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
      await commitPreparedCharacterCards([card], {replaceIds: [previous.id]});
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
    const effective = target => { D.currentCharId = target.id; return getEffectiveWBCategories(target.id).map(row => row.name); };
    window.fixture = {book, cardJson, importFresh, replace, addUserEntry, effective};
  });

  const result = await page.evaluate(async () => {
    const {book, importFresh, replace, addUserEntry} = window.fixture;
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

  Object.assign(result, await page.evaluate(async () => {
    const {book, cardJson, importFresh, replace, addUserEntry, effective} = window.fixture;
    const out = {};

    // A second card with the same book name reads its own book only, never the first card's by name.
    let char = await importFresh({character_book: book('Lore'), extensions: {world: 'Lore'}});
    await commitPreparedCharacterCards([initializeCardForImport(parseCard(cardJson({character_book: book('Lore'), extensions: {world: 'Lore'}})))]);
    const second = D.characters[1];
    out.sameNameFresh = [effective(char), effective(second)];
    // 1.2.0 left the second card's pointer on the first card's book. Every reader takes it as the card's own
    // book, the stored pointer stays, and a book bound to the character on purpose is kept.
    second.extensions.world = 'Lore';
    out.legacyPointer = {books: effective(second), lorebooks: hostWriteCharLorebooks(second), first: effective(char), stored: second.extensions.world};
    await duplicateCharacter(second.id);
    const legacyCopy = D.characters[2];
    out.legacyCopy = {books: effective(legacyCopy), world: legacyCopy.extensions.world};
    await deleteCharacterData(legacyCopy.id, {deleteOwnedBooks: true});
    D.worldBook.categories[0].boundCharIds.push(second.id);
    out.legacyShared = {books: effective(second), primary: hostWriteCharLorebooks(second).primary};
    D.worldBook.categories[0].boundCharIds.pop();
    // A replace-import then stores the right pointer.
    await replace(second, {character_book: book('Lore'), extensions: {world: 'Lore'}});
    out.sameNameRecovered = effective(D.characters[1]);

    // Taking a card's book out of use drops the card's own link to it too; binding it again brings both back.
    char = await importFresh({character_book: book('Lore'), extensions: {world: 'Lore', other: 1}});
    const originalCard = JSON.stringify(char.importMeta.rawCard);
    const setScope = async (mode, save) => {
      const keep = saveData;
      if (save) saveData = save;
      const done = bindCategory(D.worldBook.categories[0].id);
      document.querySelector(`input[name="wb-bind-mode"][value="${mode}"]`).click();
      if (mode === 'selected') document.querySelector('#wb-bind-character-list input').checked = true;
      $('app-prompt-ok').click();
      await done;
      saveData = keep;
      return [effective(char).length, char.extensions.world || ''];
    };
    out.bookScopes = [
      await setScope('none', async () => { throw new Error('fixture save failed'); }),
      await setScope('none'),
      await setScope('selected'),
      char.extensions.other,
      JSON.stringify(char.importMeta.rawCard) === originalCard,
    ];
    // A duplicated character owns copies of the card books, so it outlives the original's.
    char = await importFresh({character_book: book('Lore'), extensions: {world: 'Lore'}});
    addUserEntry(D.worldBook.categories[0]);
    // One the original has stopped using is copied without being switched on.
    const [cardBook] = D.worldBook.categories;
    Object.assign(cardBook, {boundCharIds: []});
    delete char.extensions.world;
    await duplicateCharacter(char.id);
    out.duplicateUnused = {books: effective(D.characters[1]), owned: D.worldBook.categories.filter(row => row.ownerCharId === D.characters[1].id).length};
    await deleteCharacterData(D.characters[1].id, {deleteOwnedBooks: true});
    Object.assign(cardBook, {boundCharIds: [char.id]});
    char.extensions.world = 'Lore';
    saveData = async () => { throw new Error('fixture save failed'); };
    await duplicateCharacter(char.id);
    out.duplicateRolledBack = [D.characters.length, D.worldBook.categories.length, Object.keys(D.chats).length];
    saveData = async () => {};
    await duplicateCharacter(char.id);
    const copy = D.characters[1];
    await deleteCharacterData(char.id, {deleteOwnedBooks: true});
    out.duplicateBooks = {books: effective(copy), entries: getAllWBEntries(copy.id).length, world: copy.extensions.world};
    return out;
  }));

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
  assert.deepStrictEqual(result.sameNameFresh, [['Lore'], ['Lore #2']], '同名书的两张卡各用自己的书，不得按名字串到对方');
  assert.deepStrictEqual(result.legacyPointer, {books: ['Lore #2'], lorebooks: {primary: 'Lore #2', additional: []}, first: ['Lore'], stored: 'Lore'}, '1.2.0 存档里指向别人同名书的指针按自己的书读取，存档不改写');
  assert.deepStrictEqual(result.legacyCopy, {books: ['Lore #2（副本）'], world: 'Lore #2（副本）'}, '复制旧存档角色时副本指向自己的书');
  assert.deepStrictEqual(result.legacyShared, {books: ['Lore', 'Lore #2'], primary: 'Lore'}, '用户主动绑定的别人的书保持原样');
  assert.deepStrictEqual(result.duplicateUnused, {books: [], owned: 1}, '原角色停用的随卡书，副本拥有自己的一份且同样停用');
  assert.deepStrictEqual(result.sameNameRecovered, ['Lore #2'], '旧指针在替换导入后恢复到自己的书');
  assert.deepStrictEqual(result.bookScopes, [[1, 'Lore'], [0, ''], [1, 'Lore'], 1, true], '暂不生效必须真的停用随卡书，重新绑定恢复，保存失败撤销');
  assert.deepStrictEqual(result.duplicateRolledBack, [1, 1, 1], '复制保存失败时角色、对话与世界书一起撤销');
  assert.deepStrictEqual(result.duplicateBooks, {books: ['Lore（副本）'], entries: 3, world: 'Lore（副本）'}, '副本拥有自己的随卡书，删除原角色后仍在');
  assert.deepStrictEqual(pageErrors, []);
  console.log('card replace import pairing passed');
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
}).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});
