'use strict';

const {runStreamPage} = require('./helpers/stream-page');

runStreamPage(async scenario => {
  await scenario('分区保存按实际内容和键顺序判定变化', `
    const {char, session} = await reset({visible: true});
    const save = sections => saveData(sections, {urgent: true, checkWorldBookChanged: true});
    session.stscriptVars = {a: 1, b: 2};
    char.extensions = {a: 1, b: 2};
    const asset = {id: 'sample', bytes: new Uint8Array([1, 2])};
    char.media_assets = [asset];
    await save(null);
    const library = YeyuTavern.library, commit = library.commit;
    const writes = [];
    library.commit = async changes => {
      writes.push(...changes.filter(row => row.op === 'put').map(row => row.store));
      return commit(changes);
    };
    try {
      const revision = _worldBookRevision;
      for (const section of ['sessions', 'characters', 'worldbook', 'personas', 'wheels']) {
        D.settings.saveMarker = section;
        await save(section);
        assert.strictEqual((await YeyuRepository.readAll()).data.settings.saveMarker, section);
        assert.strictEqual(writes.splice(0).join(), 'app_meta');
      }
      assert.strictEqual(_worldBookRevision, revision);
      session.stscriptVars = {b: 2, a: 1};
      char.extensions = {b: 2, a: 1};
      await save(['sessions', 'characters']);
      const ordered = (await YeyuRepository.readAll()).data;
      assert.strictEqual(Object.keys(ordered.chats.c1.sessions[0].stscriptVars).join(), 'b,a');
      assert.strictEqual(Object.keys(ordered.characters[0].extensions).join(), 'b,a');

      char.extensions.a = 3;
      D.worldBook.scan_depth = 31;
      await save(['characters', 'worldbook']);
      assert.strictEqual(_worldBookRevision, revision + 1);
      assert.strictEqual((await YeyuRepository.readAll()).data.characters[0].extensions.a, 3);
      asset.bytes = new Uint8Array([2, 1]);
      await save('characters');
      writes.length = 0;
      await save(null);
      assert.strictEqual(writes.join(), '');
      const stored = (await YeyuRepository.readAll()).data;
      assert.strictEqual(stored.characters[0].extensions.a, 3);
      assert.strictEqual(stored.worldBook.scan_depth, 31);
      const blob = await YeyuRepository.loadMediaBlob(stored.characters[0].media_assets[0].mediaKey);
      assert.strictEqual(new Uint8Array(await blob.arrayBuffer()).join(), '2,1');
    } finally {
      library.commit = commit;
    }
  `);
});
