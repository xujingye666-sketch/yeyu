// The recycle bin's store: what the user deleted, kept apart from the live library until it is restored or purged.
/**
 * What the list needs of one deleted thing, with every medium its content references.
 * @typedef {OpenRecord & {id: string, deletedAt: number, media: RepoMediaRefs}} RepoBinItem
 */
/**
 * The deleted content itself. Characters, modules and conversations are stored as the live library stores them.
 * @typedef {OpenRecord & {characters?: RepoCharacter[], risuModules?: RepoRisuModule[], chats?: RepoChats}} RepoBinContent
 */
/** @typedef {{item: OpenRecord & {id: string, deletedAt: number}, content: RepoBinContent}} RepoBinPut */
/**
 * @typedef {Object} RepoBinChange
 * @property {RepoBinPut[]} [put]
 * @property {string[]} [remove]
 */
/**
 * @typedef {Object} RepoBinPlan
 * @property {{item: RepoBinItem, content: RepoBinContent}[]} puts
 * @property {string[]} removes
 * @property {Record<string, Blob>} media
 * @property {Record<string, string>} hashes
 * @property {RepoMediaUpdate[]} updates
 */
/**
 * @typedef {Object} RepoBinModule
 * @property {string} STORE
 * @property {(change: RepoBinChange | null | undefined) => RepoBinPlan | null} plan
 * @property {(tx: RepoTx, plan: RepoBinPlan) => void} apply
 * @property {(tx: RepoTx) => Promise<RepoBinItem[]>} readItems
 * @property {(tx: RepoTx, id: string) => Promise<RepoBinContent | undefined>} readContent
 */
(function (g) {
  'use strict';
  // Required: the check below throws unless db and media are installed.
  var modules = /** @type {Required<RepoModules>} */ (g.YeyuRepositoryModules),
    db = modules && modules.db,
    media = modules && modules.media;
  if (!db || !media) throw new Error('repository-bin.js 须在 repository-db.js 与 repository-media.js 之后加载');
  // Two records a thing, so that the list never reads what was deleted.
  var STORE = 'recycle_bin';
  /** @param {string} id */
  function itemKey(id) {
    return ['item', id];
  }
  /** @param {string} id */
  function contentKey(id) {
    return ['content', id];
  }
  /**
   * @param {RepoBinPut} put
   * @param {RepoBinPlan} plan
   */
  function planPut(put, plan) {
    var content = Object.assign({}, put.content),
      /** @type {RepoMediaRefs} */
      refs = {},
      /** @type {RepoDetachWrite[]} */
      writes = [];
    Object.keys(content.chats || {}).forEach(function (charId) {
      var box = /** @type {RepoChats} */ (content.chats)[charId];
      if (!box || !Array.isArray(box.sessions)) return;
      /** @type {RepoStoredSession[]} */ (box.sessions).forEach(function (session) {
        writes.push({ charId: charId, session: session });
      });
    });
    var detached = media.detachMedia(
        db.split({ characters: content.characters, risuModules: content.risuModules }),
        ['characters', 'risuModules'],
        writes
      ),
      cursor = 0;
    [detached.characters, detached.risuModules].flat().forEach(function (owner) {
      media.eachOwnerMedia(owner, function (key, hash) {
        refs[key] = hash;
      });
    });
    detached.sessions.forEach(function (session) {
      Object.assign(refs, media.sessionMediaRefs(session));
    });
    if (content.characters) content.characters = detached.characters;
    if (content.risuModules) content.risuModules = detached.risuModules;
    if (content.chats) {
      /** @type {RepoChats} */
      var chats = {};
      Object.keys(content.chats).forEach(function (charId) {
        var box = /** @type {RepoChats} */ (content.chats)[charId];
        if (!box || !Array.isArray(box.sessions)) {
          chats[charId] = box;
          return;
        }
        chats[charId] = Object.assign({}, box, {
          sessions: box.sessions.map(function () {
            return detached.sessions[cursor++];
          }),
        });
      });
      content.chats = chats;
    }
    Object.assign(plan.media, detached.media);
    Object.assign(plan.hashes, detached.hashes);
    plan.updates = plan.updates.concat(detached.updates);
    plan.puts.push({ item: Object.assign({}, put.item, { media: refs }), content: content });
  }
  // Works out before the transaction opens what a save changes here; null when it changes nothing.
  /** @type {RepoBinModule['plan']} */
  function plan(change) {
    var puts = (change && change.put) || [],
      removes = ((change && change.remove) || []).map(String);
    if (!puts.length && !removes.length) return null;
    /** @type {RepoBinPlan} */
    var out = { puts: [], removes: removes, media: {}, hashes: {}, updates: [] };
    puts.forEach(function (put) {
      planPut(put, out);
    });
    return out;
  }
  /** @type {RepoBinModule['apply']} */
  function apply(tx, planned) {
    var store = tx.objectStore(STORE);
    planned.puts.forEach(function (put) {
      store.put(put.content, contentKey(put.item.id));
      store.put(put.item, itemKey(put.item.id));
    });
    planned.removes.forEach(function (id) {
      store.delete(contentKey(id));
      store.delete(itemKey(id));
    });
  }
  /** @type {RepoBinModule['readItems']} */
  function readItems(tx) {
    return tx
      .objectStore(STORE)
      .getAll('["item",')
      .then(function (rows) {
        return rows.map(function (row) {
          return row[1];
        });
      });
  }
  /** @type {RepoBinModule['readContent']} */
  function readContent(tx, id) {
    return tx.objectStore(STORE).get(contentKey(id));
  }
  modules.bin = { STORE: STORE, plan: plan, apply: apply, readItems: readItems, readContent: readContent };
})(typeof window !== 'undefined' ? window : globalThis);
