// window.YeyuRepository: the app's storage API, built from the repository modules.
/**
 * A save that found nothing to write.
 * @typedef {Object} RepoSaveSkipped
 * @property {[]} dirty
 * @property {0} media
 * @property {[]} clearedDrafts
 * @property {undefined} [removed]
 * @property {undefined} [cleanupError]
 * @property {undefined} [maintenancePending]
 */
/**
 * A save that wrote.
 * @typedef {Object} RepoSaveWritten
 * @property {RepoSection[]} dirty
 * @property {number} media  Media records written.
 * @property {string[]} clearedDrafts
 * @property {number} removed  Orphan media records removed.
 * @property {string} cleanupError  Set when the media cleanup failed; the next save retries it.
 * @property {boolean} maintenancePending
 */
/**
 * What save() resolves to. No tag: a written save always carries `maintenancePending`, a skipped one never
 * does (`dirty` can be empty in both). No caller reads it yet.
 * @typedef {RepoSaveSkipped | RepoSaveWritten} RepoSaveResult
 */
/**
 * @typedef {Object} RepoSaveOptions
 * @property {string[]} [sections]  Sections known to have changed; others are found by hashing.
 * @property {unknown} [clearStreamDraftIds]  Draft ids (one or a list) to delete with this save.
 * @property {RepoBinChange} [recycle]  What moves into or out of the recycle bin with this save.
 * @property {() => Partial<RepoSaveOptions>} [take]  Says the above when the save reads the library, which may be long
 *   after the call. From then until the transaction has been given it all, nothing else runs.
 */
/**
 * @typedef {Object} RepoChatBoxReadOptions
 * @property {(session: RepoStoredSession) => void} [normalizeSession]
 * @property {(result: RepoBoxReadFresh) => void} [attach]  Runs before the read sessions count as held.
 */
/** @typedef {{key: string, vector: number[], updatedAt: number}} RepoVectorRecord */
/**
 * A media read queued for the startup snapshot: `values[i]` is the stored value of `refs[i]`.
 * @typedef {Object} RepoSnapshotMedia
 * @property {{target: RepoMediaHolder, field: string, key: IDBValidKey}[]} refs
 * @property {unknown[]} values
 */
/**
 * @typedef {Object} RepoStructuredRead
 * @property {RepoMeta} meta
 * @property {RepoChatIndex} index
 * @property {RepoChats | RepoBoxRead | null} chatResult  Every box with allChats, else the open box's read.
 * @property {string} currentId
 * @property {IDBValidKey[]} mediaKeys
 * @property {RepoBinItem[]} recycled
 * @property {RepoLibrary} data
 * @property {number} updatedAt
 */
/**
 * @typedef {Object} RepoInspectReport
 * @property {number} schema
 * @property {number} mediaCount
 * @property {number} referencedCount
 * @property {number} missingCount
 * @property {number} orphanCount
 * @property {unknown[]} missing  The first missing media keys.
 */
/**
 * @typedef {Object} RepoApi
 * @property {string} DB_NAME
 * @property {number} SCHEMA
 * @property {RepoDbModule['open']} open
 * @property {(options?: {normalizeSession?: (session: RepoStoredSession) => void}) => Promise<{data: RepoLibrary, source: 'schema5', updatedAt: number} | null>} load
 * @property {() => Promise<{data: RepoLibrary, updatedAt: number} | null>} readAll
 * @property {(charId: unknown, options?: RepoChatBoxReadOptions) => Promise<boolean>} loadChatBox
 * @property {(charId: unknown) => 'held' | 'partial' | 'stored'} chatBoxStatus
 * @property {() => string[]} storedChatIds
 * @property {(charId: unknown) => string | undefined} storedActiveSessionId
 * @property {(charId: unknown) => number} storedSessionCount
 * @property {(charId: unknown) => void} releaseChatBox
 * @property {() => RepoHeldSnapshot | 'complete'} heldChatState
 * @property {(held: RepoHeldSnapshot | 'complete', data: Partial<RepoLibrary> | null | undefined) => void} adoptHeldChatState
 * @property {(data: Partial<RepoLibrary>, options?: RepoSaveOptions) => Promise<RepoSaveResult>} save
 * @property {(draft: unknown) => Promise<RepoStreamDraft>} saveStreamDraft
 * @property {(readable?: (draft: RepoStreamDraft) => boolean) => Promise<{drafts: RepoStreamDraft[], unreadable: IDBValidKey[]}>} loadStreamDrafts
 * @property {(draftId: unknown) => Promise<boolean>} deleteStreamDraft
 * @property {(keys: IDBValidKey[] | null | undefined) => Promise<boolean>} deleteStreamDraftRecords
 * @property {(key: IDBValidKey | null | undefined) => Promise<Blob | null>} loadMediaBlob
 * @property {(key: IDBValidKey | null | undefined) => Promise<string>} loadMediaValue
 * @property {(data: Partial<RepoLibrary>) => Promise<RepoInspectReport>} inspect
 * @property {() => Promise<RepoBinItem[]>} loadRecycleBin  Latest first.
 * @property {(id: string) => Promise<RepoBinContent | null>} loadRecycled
 * @property {(ids: string[]) => Promise<number>} purgeRecycleBin  Deletes for good, with the media nothing else uses.
 * @property {(keys: string[] | null | undefined) => Promise<RepoVectorRecord[]>} loadVectorCache
 * @property {(records: RepoVectorRecord[] | null | undefined) => Promise<number>} saveVectorCache
 * @property {(prefixes: string[] | null | undefined) => Promise<number>} deleteVectorCachePrefixes
 * @property {RepoMediaModule['recoveryCopy']} recoveryCopy
 * @property {RepoDbModule['changedSections']} changedSections
 * @property {RepoDbModule['hashValue']} hashValue
 * @property {RepoDbModule['createValueSnapshot']} createValueSnapshot
 * @property {RepoDbModule['matchesValueSnapshot']} matchesValueSnapshot
 * @property {RepoMediaModule['detachMedia']} detachMedia
 * @property {RepoMediaModule['referencedMedia']} referencedMedia
 * @property {RepoMediaModule['storedImageFields']} storedImageFields
 */
(function (g) {
  'use strict';
  // Required: the check below throws unless every module is installed.
  var modules = /** @type {Required<RepoModules>} */ (g.YeyuRepositoryModules),
    db = modules && modules.db,
    media = modules && modules.media,
    chats = modules && modules.chats,
    bin = modules && modules.bin,
    state = modules && modules.state;
  if (!db || !media || !chats || !bin || !state) throw new Error('repository 模块加载顺序无效');
  var SCHEMA = db.SCHEMA,
    STORES = db.STORES,
    open = db.open,
    transaction = db.transaction,
    connection = db.connection,
    request = db.request,
    asError = db.asError,
    transactionDone = db.transactionDone;
  var split = db.split,
    compose = db.compose,
    hashValue = db.hashValue,
    createValueSnapshot = db.createValueSnapshot,
    matchesValueSnapshot = db.matchesValueSnapshot,
    changedSections = db.changedSections,
    normalizeStreamDraftIds = db.normalizeStreamDraftIds;
  var streamDraftStorageKey = db.streamDraftStorageKey,
    resetRepositoryState = db.resetRepositoryState,
    STREAM_DRAFT_PREFIX = db.STREAM_DRAFT_PREFIX,
    cloneStreamDraftRecord = db.cloneStreamDraftRecord;
  var blobToDataUrl = media.blobToDataUrl,
    detachMedia = media.detachMedia,
    applyMediaUpdates = media.applyMediaUpdates;
  var collectPersistedMediaHashes = media.collectPersistedMediaHashes;
  var referencedMedia = media.referencedMedia,
    cleanupMediaBestEffort = media.cleanupMediaBestEffort;
  /** @param {unknown} value */
  function withoutRetiredDraftFields(value) {
    var copy = cloneStreamDraftRecord(value);
    delete copy.reasoning;
    return copy;
  }
  // Runs one piece of work on the shared connection; `failure` turns any error into a user-facing one.
  /**
   * @template T
   * @param {string | string[]} stores
   * @param {IDBTransactionMode} mode
   * @param {(tx: IDBTransaction) => Promise<T>} work
   * @param {string} [failure]
   * @returns {Promise<T>}
   */
  async function withStores(stores, mode, work, failure) {
    try {
      var tx = await transaction(stores, mode);
      return await work(tx);
    } catch (error) {
      throw failure ? asError(error, failure) : error;
    }
  }
  // Loads, box reads and saves run one at a time, so what a save plans against is never half read.
  /** @type {Promise<unknown>} */
  var exclusiveQueue = Promise.resolve();
  /**
   * @template T
   * @param {() => Promise<T>} work
   * @returns {Promise<T>}
   */
  function exclusive(work) {
    var run = exclusiveQueue.then(work);
    exclusiveQueue = run.catch(function () {});
    return run;
  }
  // The last chat index this page read or wrote; only for status questions, saves read the stored one.
  /** @type {RepoChatIndex | null} */
  var knownIndex = null;
  /** @type {RepoApi['saveStreamDraft']} */
  async function saveStreamDraft(draft) {
    var copy = withoutRetiredDraftFields(draft);
    return withStores(
      'app_meta',
      'readwrite',
      async function (tx) {
        tx.objectStore('app_meta').put(copy, streamDraftStorageKey(copy.draftId));
        await transactionDone(tx);
        return copy;
      },
      '流式草稿保存失败'
    );
  }
  // A record that cannot be copied, or that the app's readable check rejects, stays stored untouched
  // and is reported by its storage key, so the app can warn and delete it only when the user asks.
  /** @type {RepoApi['loadStreamDrafts']} */
  async function loadStreamDrafts(readable) {
    return withStores(
      'app_meta',
      'readonly',
      async function (tx) {
        // 只读：启动可能正处于数据库读取失败的只读期；退役字段留到下一次保存或删除草稿时去掉。
        var store = tx.objectStore('app_meta'),
          pair = await Promise.all([request(store.getAllKeys()), request(store.getAll())]),
          keys = pair[0] || [],
          values = pair[1] || [],
          /** @type {RepoStreamDraft[]} */
          drafts = [],
          /** @type {IDBValidKey[]} */
          unreadable = [];
        for (var i = 0; i < keys.length; i++) {
          if (String(keys[i]).indexOf(STREAM_DRAFT_PREFIX) !== 0) continue;
          var draft = null;
          try {
            draft = withoutRetiredDraftFields(values[i]);
          } catch {
            // Unreadable draft: reported as unreadable below.
          }
          if (draft && (!readable || readable(draft))) drafts.push(draft);
          else unreadable.push(keys[i]);
        }
        await transactionDone(tx);
        return { drafts: drafts, unreadable: unreadable };
      },
      '流式草稿读取失败'
    );
  }
  /** @type {RepoApi['deleteStreamDraft']} */
  async function deleteStreamDraft(draftId) {
    return deleteStreamDraftRecords([streamDraftStorageKey(draftId)]);
  }
  // Removes stored draft records by storage key; keys outside the draft namespace are ignored.
  /** @type {RepoApi['deleteStreamDraftRecords']} */
  function deleteStreamDraftRecords(keys) {
    var own = (keys || []).filter(function (key) {
      return String(key).indexOf(STREAM_DRAFT_PREFIX) === 0;
    });
    if (!own.length) return Promise.resolve(false);
    return withStores(
      'app_meta',
      'readwrite',
      async function (tx) {
        var store = tx.objectStore('app_meta');
        own.forEach(function (key) {
          store.delete(key);
        });
        await transactionDone(tx);
        return true;
      },
      '流式草稿删除失败'
    );
  }
  /** @param {unknown[]} values */
  function assertStructuredParts(values) {
    var invalid = [];
    if (!Array.isArray(values[0])) invalid.push('角色卡');
    if (!Array.isArray(values[1])) invalid.push('用户人格');
    if (!values[2] || typeof values[2] !== 'object' || Array.isArray(values[2])) invalid.push('世界书');
    if (!chats.validIndex(values[3])) invalid.push('对话');
    if (!Array.isArray(values[4])) invalid.push('转盘方案');
    if (invalid.length)
      throw new Error('本地' + invalid.join('、') + '数据不完整或已损坏，请保留应用数据并重新尝试读取');
  }
  /**
   * @param {IDBTransaction} tx
   * @param {RepoCharacter[]} characters
   * @param {RepoPersona[]} personas
   * @param {string | null} currentCharId
   * @returns {Promise<RepoSnapshotMedia>}
   */
  function queueSnapshotMediaReads(tx, characters, personas, currentCharId) {
    /** @type {RepoSnapshotMedia['refs']} */
    var refs = [];
    (characters || []).forEach(function (x) {
      if (x && x._media)
        Object.keys(x._media).forEach(function (f) {
          if (f === 'avatar_image' || (f === 'background_image' && x.id === currentCharId))
            refs.push({ target: x, field: f, key: x._media[f] });
        });
    });
    (personas || []).forEach(function (x) {
      if (x && x._media)
        Object.keys(x._media).forEach(function (f) {
          refs.push({ target: x, field: f, key: x._media[f] });
        });
    });
    return Promise.all(
      refs.map(function (ref) {
        return request(tx.objectStore('media').get(ref.key));
      })
    ).then(function (values) {
      return { refs: refs, values: values };
    });
  }
  /** @param {RepoSnapshotMedia} snapshot */
  function applySnapshotMedia(snapshot) {
    ((snapshot && snapshot.values) || []).forEach(function (blob, index) {
      if (
        !(
          blob &&
          typeof (/** @type {Partial<Blob>} */ (blob).arrayBuffer) === 'function' &&
          typeof (/** @type {Partial<Blob>} */ (blob).size) === 'number'
        )
      )
        return;
      var ref = snapshot.refs[index];
      if (!ref || !ref.target) return;
      ref.target._mediaBlobs = ref.target._mediaBlobs || {};
      ref.target._mediaBlobs[ref.field] = blob;
    });
  }
  /** @param {RepoMeta} meta */
  function metaCommitIncomplete(meta) {
    return !!(meta && Object.prototype.hasOwnProperty.call(meta, 'commitState') && meta.commitState !== 'complete');
  }
  // Reads everything but conversations, plus — when `currentOnly` — the open character's active session.
  // With `allChats` every stored conversation is read instead (a read-only view of the whole library).
  /**
   * @param {{allChats?: boolean, normalizeSession?: (session: RepoStoredSession) => void}} options
   * @returns {Promise<RepoStructuredRead | null>}
   */
  async function readStructured(options) {
    var tx = await transaction(
        ['app_meta', 'characters', 'personas', 'worldbook', 'sessions', 'wheel_schemes', 'media', bin.STORE],
        'readonly'
      ),
      done = transactionDone(tx);
    done.catch(function () {});
    var missing = STORES.filter(function (s) {
      return !tx.db.objectStoreNames.contains(s);
    });
    if (missing.length) throw new Error('本地数据存储不完整，请保留应用数据并重新尝试读取');
    var all = await Promise.all([
        request(tx.objectStore('app_meta').get('state')),
        request(tx.objectStore('characters').get('all')),
        request(tx.objectStore('personas').get('all')),
        request(tx.objectStore('worldbook').get('state')),
        chats.readIndex(tx),
        request(tx.objectStore('wheel_schemes').get('all')),
        request(tx.objectStore('media').getAllKeys()),
        request(tx.objectStore('sessions').count()),
        bin.readItems(tx),
      ]),
      /** @type {RepoMeta | undefined} */
      meta = all[0],
      values = all.slice(1, 6);
    if (!meta) {
      await done;
      if (
        values.some(function (value) {
          return value !== undefined;
        }) ||
        all[6].length ||
        all[7]
      )
        throw new Error(
          '本地数据的存储索引缺失，但角色、对话或其他内容仍然存在。为避免覆盖原数据，请保留应用数据并重新尝试读取'
        );
      return null;
    }
    if (values[4] === undefined) values[4] = [];
    if (meta.schemaVersion !== SCHEMA || metaCommitIncomplete(meta)) {
      await done;
      throw new Error('本地数据上次保存未完整完成，请保留应用数据并重新尝试读取');
    }
    assertStructuredParts(values);
    /** @type {RepoChatIndex} */
    var index = values[3],
      snapshotRead = queueSnapshotMediaReads(tx, values[0], values[1], meta.currentCharId),
      currentId = meta.currentCharId == null ? '' : String(meta.currentCharId),
      chatsRead = options.allChats
        ? chats.readAllBoxes(tx, index)
        : index.boxes[currentId]
          ? chats.readBox(tx, index, currentId, { onlyActive: true, normalize: options.normalizeSession })
          : Promise.resolve(null);
    var snapshot = await snapshotRead,
      chatResult = await chatsRead;
    await done;
    applySnapshotMedia(snapshot);
    // allChats reads every box; otherwise chatResult is the open box's read.
    /** @type {RepoChats} */
    var loadedChats = {};
    if (options.allChats) loadedChats = /** @type {RepoChats} */ (chatResult);
    else if (chatResult) {
      loadedChats[currentId] = /** @type {RepoBoxRead} */ (chatResult).whole
        ? /** @type {RepoBoxReadWhole} */ (chatResult).box
        : Object.assign({}, /** @type {RepoBoxReadSplit} */ (chatResult).fields, {
            sessions: /** @type {RepoBoxReadSplit} */ (chatResult).sessions,
          });
    }
    return {
      meta: meta,
      index: index,
      chatResult: chatResult,
      currentId: currentId,
      mediaKeys: all[6],
      recycled: all[8],
      data: compose({
        meta: meta,
        characters: values[0],
        personas: values[1],
        worldBook: values[2],
        chats: loadedChats,
        wheelSchemes: values[4],
      }),
      updatedAt: Math.max(0, Number(meta.updatedAt) || 0),
    };
  }
  // Startup read: everything but conversations, and of those only the open character's active session.
  // `normalizeSession` runs on every session handed out before it counts as stored.
  /** @type {RepoApi['load']} */
  function load(options) {
    options = options || {};
    return exclusive(async function () {
      try {
        resetRepositoryState();
        knownIndex = null;
        var structured = await readStructured({ normalizeSession: options.normalizeSession });
        if (!structured) return null;
        knownIndex = structured.index;
        state.indexPersisted = true;
        // Read without allChats from a reset held state, so never all boxes nor a held whole box.
        if (structured.chatResult)
          chats.markRead(structured.currentId, /** @type {RepoBoxRead} */ (structured.chatResult));
        collectPersistedMediaHashes(structured.mediaKeys, {
          meta: structured.meta,
          characters: structured.data.characters,
          personas: structured.data.personas,
          chatIndex: structured.index,
          recycled: structured.recycled,
        });
        // Capture baselines directly from the loaded data so strings stay shared with memory (no second
        // IDB deserialization) and the very first reply after startup skips unchanged partitions.
        var loadedParts = split(structured.data);
        state.sectionSnapshots = {
          meta: createValueSnapshot(loadedParts.meta),
          characters: createValueSnapshot(loadedParts.characters, media.sectionSnapshotAdapter('characters')),
          personas: createValueSnapshot(loadedParts.personas, media.sectionSnapshotAdapter('personas')),
          worldbook: createValueSnapshot(loadedParts.worldBook),
          wheels: createValueSnapshot(loadedParts.wheelSchemes),
        };
        state.lastMetaMediaRefs = metaMediaRefs(structured.meta);
        state.repositoryInitialized = true;
        return { data: structured.data, source: 'schema5', updatedAt: structured.updatedAt };
      } catch (error) {
        resetRepositoryState();
        knownIndex = null;
        throw asError(error, 'IndexedDB 读取失败');
      }
    });
  }
  // The whole stored library, conversations included, without changing what the page holds.
  /** @type {RepoApi['readAll']} */
  function readAll() {
    return exclusive(async function () {
      var structured = await readStructured({ allChats: true });
      return structured ? { data: structured.data, updatedAt: structured.updatedAt } : null;
    });
  }
  // Reads the stored sessions of one character the page does not hold yet. `attach(result)` runs before
  // they count as held: {whole: true, box} for a box stored whole, otherwise {fields, order, sessions}
  // with `order` the stored session order. Returns false when there was nothing to read.
  /** @type {RepoApi['loadChatBox']} */
  function loadChatBox(charId, options) {
    options = options || {};
    var id = String(charId == null ? '' : charId);
    return exclusive(async function () {
      var tx = await transaction('sessions', 'readonly'),
        done = transactionDone(tx);
      done.catch(function () {});
      var index = await chats.readIndex(tx);
      if (!chats.validIndex(index)) {
        await done;
        throw new Error('本地对话索引缺失，请保留应用数据并重新尝试读取');
      }
      var result = await chats.readBox(tx, index, id, { normalize: options.normalizeSession });
      await done;
      knownIndex = index;
      state.indexPersisted = true;
      if (!result || (!result.whole && !result.sessions.length && result.complete && state.chatLoad.has(id)))
        return false;
      // A held whole box reads as whole unset, no sessions, complete, and is held: it returned above.
      if (options.attach) options.attach(/** @type {RepoBoxReadFresh} */ (result));
      chats.markRead(id, result);
      return true;
    });
  }
  // 'held' (all stored sessions are in memory, or none are stored), 'partial', 'stored' (none read yet).
  /** @type {RepoApi['chatBoxStatus']} */
  function chatBoxStatus(charId) {
    return chats.boxStatus(knownIndex, String(charId == null ? '' : charId));
  }
  // A stored box of a live character that memory has lost is released at once, before anything could
  // stand an empty box in for it.
  /** @type {RepoApi['releaseChatBox']} */
  function releaseChatBox(charId) {
    var id = String(charId == null ? '' : charId);
    if (knownIndex && knownIndex.boxes[id]) chats.release(knownIndex, id);
  }
  /** @type {RepoApi['storedChatIds']} */
  function storedChatIds() {
    return Object.keys((knownIndex && knownIndex.boxes) || {});
  }
  // The active session id a stored box names, whether or not the page has read it.
  /** @type {RepoApi['storedActiveSessionId']} */
  function storedActiveSessionId(charId) {
    var entry = knownIndex && knownIndex.boxes[String(charId == null ? '' : charId)];
    return entry && entry.fields ? entry.fields.activeSid : undefined;
  }
  /** @type {RepoApi['storedSessionCount']} */
  function storedSessionCount(charId) {
    var entry = knownIndex && knownIndex.boxes[String(charId == null ? '' : charId)];
    return (entry && entry.sessions && entry.sessions.length) || 0;
  }
  /** @type {RepoApi['heldChatState']} */
  function heldChatState() {
    return chats.heldState();
  }
  // A recovery snapshot's chats replace what the page holds: `held` is the snapshot's held state, or
  // 'complete' for a snapshot that carried every conversation.
  /** @type {RepoApi['adoptHeldChatState']} */
  function adoptHeldChatState(held, data) {
    chats.adoptHeldState(held, knownIndex, data && data.chats);
    state.sectionSnapshots = {};
  }
  /** @returns {Promise<RepoChatIndex>} */
  async function storedIndex() {
    if (!knownIndex) {
      var tx = await transaction('sessions', 'readonly'),
        pair = await Promise.all([chats.readIndex(tx), request(tx.objectStore('sessions').count())]),
        index = pair[0];
      if (index !== undefined && !chats.validIndex(index)) throw new Error('本地对话索引已损坏，未写入任何数据');
      // Without an index, stored conversation records would be invisible to this save and to media cleanup.
      if (index === undefined && pair[1]) throw new Error('本地对话索引缺失，未写入任何数据');
      knownIndex = index || chats.emptyIndex();
      state.indexPersisted = index !== undefined;
    }
    return knownIndex;
  }
  /** @param {RepoMeta} meta */
  function metaMediaRefs(meta) {
    var settings = meta && meta.settings;
    return hashValue(
      (settings && Array.isArray(settings.dataBankAttachments) ? settings.dataBankAttachments : []).map(function (row) {
        return row && row.mediaKey;
      })
    );
  }
  // The stored value of each planned chat write, with its media detached.
  /**
   * @param {RepoSavePlan} plan
   * @returns {RepoDetachWrite[]}
   */
  function plannedSessionWrites(plan) {
    /** @type {RepoDetachWrite[]} */
    var writes = [];
    plan.writes.forEach(function (write) {
      if (write.box === undefined) writes.push({ charId: write.charId, session: write.session });
      else if (write.box && Array.isArray(write.box.sessions))
        write.box.sessions.forEach(function (session) {
          writes.push({ charId: write.charId, session: session });
        });
    });
    return writes;
  }
  /**
   * @param {RepoSavePlan} plan
   * @param {RepoDetached['sessions']} detachedSessions
   * @returns {(RepoChatBox | undefined)[]}
   */
  function plannedValues(plan, detachedSessions) {
    var cursor = 0;
    return plan.writes.map(function (write) {
      if (write.box === undefined) return detachedSessions[cursor++];
      if (!write.box || !Array.isArray(write.box.sessions)) return write.box;
      var sessions = write.box.sessions.map(function () {
        return detachedSessions[cursor++];
      });
      return Object.assign({}, write.box, { sessions: sessions });
    });
  }
  /**
   * Writes dirty non-session stores into `tx` and returns the snapshots to commit on transactionDone.
   * @param {IDBTransaction} tx
   * @param {RepoSection[]} dirty
   * @param {RepoParts} parts
   * @param {RepoDetached} detached
   * @returns {Partial<Record<RepoSection, RepoValueSnapshot>>}
   */
  function writeDirtySections(tx, dirty, parts, detached) {
    /** @type {Partial<Record<RepoSection, RepoValueSnapshot>>} */
    var pendingSnapshots = { meta: createValueSnapshot(detached.meta) };
    tx.objectStore('app_meta').put(Object.assign({}, detached.meta, { updatedAt: Date.now() }), 'state');
    if (dirty.includes('characters')) {
      pendingSnapshots.characters = createValueSnapshot(detached.characters);
      tx.objectStore('characters').put(detached.characters, 'all');
    }
    if (dirty.includes('personas')) {
      pendingSnapshots.personas = createValueSnapshot(detached.personas);
      tx.objectStore('personas').put(detached.personas, 'all');
    }
    if (dirty.includes('worldbook')) {
      pendingSnapshots.worldbook = createValueSnapshot(parts.worldBook);
      tx.objectStore('worldbook').put(parts.worldBook, 'state');
    }
    if (dirty.includes('wheels')) {
      pendingSnapshots.wheels = createValueSnapshot(parts.wheelSchemes);
      tx.objectStore('wheel_schemes').put(parts.wheelSchemes, 'all');
    }
    return pendingSnapshots;
  }
  // An index that cannot be read stops only a save that writes conversations.
  /** @returns {Promise<{value: RepoChatIndex | null, error: unknown}>} */
  function indexForSave() {
    return storedIndex().then(
      function (value) {
        return { value: value, error: null };
      },
      function (error) {
        return { value: null, error: error };
      }
    );
  }
  // Null when the browser has closed the connection meanwhile.
  /** @param {IDBDatabase} idb @param {string[]} stores */
  function openForSave(idb, stores) {
    try {
      return idb.transaction(stores, 'readwrite');
    } catch {
      return null;
    }
  }
  // Deletes the media a save has left without a reference.
  /** @param {RepoMeta} meta @param {RepoSection[]} dirty @param {boolean} chatMediaChanged */
  async function cleanupAfterSave(meta, dirty, chatMediaChanged) {
    var metaRefs = metaMediaRefs(meta),
      needsCleanup =
        state.mediaCleanupPending ||
        chatMediaChanged ||
        dirty.includes('characters') ||
        dirty.includes('personas') ||
        metaRefs !== state.lastMetaMediaRefs;
    state.lastMetaMediaRefs = metaRefs;
    var cleanup = needsCleanup ? await cleanupMediaBestEffort() : { removed: 0, cleanupError: '' };
    state.mediaCleanupPending = !!cleanup.cleanupError;
    return cleanup;
  }
  /** @type {RepoApi['save']} */
  function save(data, options) {
    var given = options || {};
    return exclusive(async function () {
      /** @type {IDBTransaction | null} */
      var tx = null;
      try {
        var idb = await connection(),
          index = await indexForSave();
        // A change that lands between two of the steps below would be stored without what belongs to it.
        options = given.take ? Object.assign(given, given.take()) : given;
        var p = split(data),
          dirty = changedSections(p, options.sections),
          clearStreamDraftIds = normalizeStreamDraftIds(options.clearStreamDraftIds),
          recycle = bin.plan(options.recycle);
        if (!dirty.length && !clearStreamDraftIds.length && !recycle && !state.mediaCleanupPending)
          return { dirty: [], media: 0, clearedDrafts: [] };
        // Saves are the only writer of the chat index and run one at a time, so the index this page last
        // read or wrote is the stored one.
        var liveCharIds = new Set(
            (Array.isArray(data.characters) ? data.characters : []).map(function (char) {
              return String(char && char.id);
            })
          ),
          plan = null;
        if (dirty.includes('sessions')) {
          if (!index.value) throw index.error;
          plan = chats.planSave(p.chats, index.value, liveCharIds);
        }
        if (
          state.repositoryInitialized &&
          state.indexPersisted &&
          plan &&
          !plan.writes.length &&
          !plan.deletes.length &&
          !plan.indexChanged
        ) {
          dirty = dirty.filter(function (section) {
            return section !== 'sessions';
          });
          if (!dirty.length && !clearStreamDraftIds.length && !recycle && !state.mediaCleanupPending) {
            if (plan.released.length) chats.commitSave(plan);
            return { dirty: [], media: 0, clearedDrafts: [] };
          }
        }
        var detached = detachMedia(p, dirty, plan ? plannedSessionWrites(plan) : []),
          mediaRecords = Object.assign({}, recycle && recycle.media, detached.media),
          mediaKeys = Object.keys(mediaRecords),
          stores = ['app_meta'].concat(
            dirty
              .filter(function (x) {
                return x !== 'meta';
              })
              .map(function (x) {
                return x === 'wheels' ? 'wheel_schemes' : x;
              })
          );
        if (mediaKeys.length) stores.push('media');
        if (recycle) stores.push(bin.STORE);
        tx = openForSave(idb, stores) || (await transaction(stores, 'readwrite'));
        var pendingSnapshots = writeDirtySections(tx, dirty, p, detached),
          metaStore = tx.objectStore('app_meta');
        mediaKeys.forEach(function (k) {
          // Opened above.
          /** @type {IDBTransaction} */ (tx).objectStore('media').put(mediaRecords[k], k);
        });
        if (recycle) bin.apply(tx, recycle);
        clearStreamDraftIds.forEach(function (id) {
          metaStore.delete(streamDraftStorageKey(id));
        });
        var chatMediaChanged =
          plan && dirty.includes('sessions')
            ? await chats.applySave(tx, plan, plannedValues(plan, detached.sessions))
            : false;
        await transactionDone(tx);
        state.repositoryInitialized = true;
        var hashes = Object.assign({}, recycle && recycle.hashes, detached.hashes);
        Object.keys(hashes).forEach(function (k) {
          state.persistedMediaHashes.set(k, hashes[k]);
        });
        applyMediaUpdates(detached.updates.concat(recycle ? recycle.updates : []));
        Object.keys(pendingSnapshots).forEach(function (k) {
          var section = /** @type {RepoSection} */ (k);
          state.sectionSnapshots[section] = pendingSnapshots[section];
        });
        if (plan) {
          chats.commitSave(plan);
          if (dirty.includes('sessions')) {
            knownIndex = plan.index;
            state.indexPersisted = true;
          }
        }
        var cleanup = await cleanupAfterSave(detached.meta, dirty, !!chatMediaChanged);
        return {
          dirty: dirty,
          media: mediaKeys.length,
          clearedDrafts: clearStreamDraftIds,
          removed: cleanup.removed,
          cleanupError: cleanup.cleanupError,
          maintenancePending: state.mediaCleanupPending,
        };
      } catch (error) {
        if (tx) {
          try {
            tx.abort();
          } catch {
            // Best-effort teardown: the target may already be closed.
          }
        }
        state.sectionSnapshots = {};
        state.sessionSnapshots.clear();
        state.boxSnapshots.clear();
        throw asError(error, 'IndexedDB 保存失败');
      }
    });
  }
  /** @type {RepoApi['loadRecycleBin']} */
  function loadRecycleBin() {
    return withStores(
      bin.STORE,
      'readonly',
      async function (tx) {
        return (await bin.readItems(tx)).sort(function (a, b) {
          return b.deletedAt - a.deletedAt;
        });
      },
      '回收站读取失败'
    );
  }
  /** @type {RepoApi['loadRecycled']} */
  function loadRecycled(id) {
    return withStores(
      bin.STORE,
      'readonly',
      async function (tx) {
        return (await bin.readContent(tx, String(id))) || null;
      },
      '回收站读取失败'
    );
  }
  /** @type {RepoApi['purgeRecycleBin']} */
  function purgeRecycleBin(ids) {
    var plan = bin.plan({ remove: ids });
    if (!plan) return Promise.resolve(0);
    return exclusive(function () {
      return withStores(
        bin.STORE,
        'readwrite',
        async function (tx) {
          bin.apply(tx, /** @type {RepoBinPlan} */ (plan));
          await transactionDone(tx);
          var cleanup = await cleanupMediaBestEffort();
          if (cleanup.cleanupError) state.mediaCleanupPending = true;
          return cleanup.removed;
        },
        '回收站清理失败'
      );
    });
  }
  /** @type {RepoApi['loadMediaBlob']} */
  function loadMediaBlob(key) {
    if (!key) return Promise.resolve(null);
    return withStores('media', 'readonly', async function (tx) {
      var blob = await request(tx.objectStore('media').get(key));
      if (!(blob instanceof Blob)) return null;
      var storedHash = state.persistedMediaHashes.get(String(key));
      if (storedHash) media.markPersistedBlob(blob, key, storedHash);
      return blob;
    });
  }
  /** @type {RepoApi['loadMediaValue']} */
  async function loadMediaValue(key) {
    var blob = await loadMediaBlob(key);
    return blob ? await blobToDataUrl(blob) : '';
  }
  /** @type {RepoApi['inspect']} */
  function inspect(data) {
    return withStores(['media', 'sessions', bin.STORE], 'readonly', async function (tx) {
      var done = transactionDone(tx);
      done.catch(function () {});
      var pair = await Promise.all([
          request(tx.objectStore('media').getAllKeys()),
          chats.readIndex(tx),
          bin.readItems(tx),
        ]),
        keys = pair[0];
      await done;
      var parts = Object.assign(split(data), {
          chatIndex: chats.validIndex(pair[1]) ? pair[1] : null,
          recycled: pair[2],
        }),
        refs = referencedMedia(parts),
        keySet = new Set(keys.map(String)),
        missing = Array.from(refs).filter(function (k) {
          return !keySet.has(String(k));
        }),
        orphan = keys.filter(function (k) {
          return !refs.has(k) && !refs.has(String(k));
        });
      return {
        schema: SCHEMA,
        mediaCount: keys.length,
        referencedCount: refs.size,
        missingCount: missing.length,
        orphanCount: orphan.length,
        missing: missing.slice(0, 20),
      };
    });
  }
  /**
   * @param {{key?: unknown, vector?: unknown, updatedAt?: unknown} | null | undefined} value
   * @returns {RepoVectorRecord | null}
   */
  function normalizeVectorCacheRecord(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    var key = String(value.key || '').trim(),
      vector = Array.isArray(value.vector) ? value.vector.map(Number) : [];
    if (!key || !vector.length || !vector.every(Number.isFinite)) return null;
    return { key: key, vector: vector, updatedAt: Math.max(0, Number(value.updatedAt) || Date.now()) };
  }
  /** @type {RepoApi['loadVectorCache']} */
  function loadVectorCache(keys) {
    keys = Array.from(
      new Set(
        (Array.isArray(keys) ? keys : []).map(String).filter(function (key) {
          return !!key;
        })
      )
    );
    if (!keys.length) return Promise.resolve([]);
    return withStores('vector_cache', 'readonly', async function (tx) {
      var done = transactionDone(tx),
        store = tx.objectStore('vector_cache');
      done.catch(function () {});
      var rows = await Promise.all(
        keys.map(function (key) {
          return request(store.get(key));
        })
      );
      await done;
      // filter(Boolean) drops the rows normalizing rejected.
      return /** @type {RepoVectorRecord[]} */ (rows.map(normalizeVectorCacheRecord).filter(Boolean));
    });
  }
  /** @type {RepoApi['saveVectorCache']} */
  function saveVectorCache(records) {
    // filter(Boolean) drops the records normalizing rejected.
    records = /** @type {RepoVectorRecord[]} */ (
      (Array.isArray(records) ? records : []).map(normalizeVectorCacheRecord).filter(Boolean)
    );
    if (!records.length) return Promise.resolve(0);
    return withStores('vector_cache', 'readwrite', async function (tx) {
      var store = tx.objectStore('vector_cache');
      records.forEach(function (row) {
        store.put(row, row.key);
      });
      await transactionDone(tx);
      return records.length;
    });
  }
  /** @type {RepoApi['deleteVectorCachePrefixes']} */
  function deleteVectorCachePrefixes(prefixes) {
    prefixes = (Array.isArray(prefixes) ? prefixes : []).map(String).filter(Boolean);
    if (!prefixes.length) return Promise.resolve(0);
    return withStores('vector_cache', 'readwrite', async function (tx) {
      var done = transactionDone(tx),
        store = tx.objectStore('vector_cache'),
        keys = await request(store.getAllKeys()),
        removed = 0;
      keys.forEach(function (key) {
        if (
          prefixes.some(function (prefix) {
            return String(key).startsWith(prefix);
          })
        ) {
          store.delete(key);
          removed++;
        }
      });
      await done;
      return removed;
    });
  }
  g.YeyuRepository = {
    DB_NAME: db.DB_NAME,
    SCHEMA: SCHEMA,
    open: open,
    load: load,
    readAll: readAll,
    loadChatBox: loadChatBox,
    chatBoxStatus: chatBoxStatus,
    storedChatIds: storedChatIds,
    storedActiveSessionId: storedActiveSessionId,
    storedSessionCount: storedSessionCount,
    releaseChatBox: releaseChatBox,
    heldChatState: heldChatState,
    adoptHeldChatState: adoptHeldChatState,
    save: save,
    saveStreamDraft: saveStreamDraft,
    loadStreamDrafts: loadStreamDrafts,
    deleteStreamDraft: deleteStreamDraft,
    deleteStreamDraftRecords: deleteStreamDraftRecords,
    loadMediaBlob: loadMediaBlob,
    loadMediaValue: loadMediaValue,
    inspect: inspect,
    loadRecycleBin: loadRecycleBin,
    loadRecycled: loadRecycled,
    purgeRecycleBin: purgeRecycleBin,
    loadVectorCache: loadVectorCache,
    saveVectorCache: saveVectorCache,
    deleteVectorCachePrefixes: deleteVectorCachePrefixes,
    recoveryCopy: media.recoveryCopy,
    changedSections: changedSections,
    hashValue: hashValue,
    createValueSnapshot: createValueSnapshot,
    matchesValueSnapshot: matchesValueSnapshot,
    detachMedia: detachMedia,
    referencedMedia: referencedMedia,
    storedImageFields: media.storedImageFields,
  };
  try {
    delete g.YeyuRepositoryModules;
  } catch {
    g.YeyuRepositoryModules = undefined;
  }
})(typeof window !== 'undefined' ? window : globalThis);
