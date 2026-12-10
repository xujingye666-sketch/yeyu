// IndexedDB connection, shared state and data helpers of the repository scripts.
/**
 * Registry the repository scripts share while loading: each installs its own member in load order, and
 * repository.js removes the registry once window.YeyuRepository is built.
 * @typedef {Object} RepoModules
 * @property {RepoDbModule} [db]
 * @property {RepoState} [state]
 * @property {RepoMediaModule} [media]
 * @property {RepoChatsModule} [chats]
 */
/**
 * What the page holds of one stored chat box (a state.chatLoad value). A box is in one of three
 * persistence states: unread (no chatLoad entry), held whole ('whole': stored as one record, read), or
 * held split (the Set of session ids read so far; the rest stay unread in storage).
 * @typedef {'whole' | Set<string>} RepoHeld
 */
/**
 * @typedef {Object} RepoState
 * @property {Map<string, string>} persistedMediaHashes  Stored media key -> hash.
 * @property {boolean} repositoryInitialized
 * @property {Partial<Record<RepoSection, string>>} lastHashes  Hash of each section as last saved.
 * @property {boolean} mediaCleanupPending
 * @property {Map<string, RepoHeld>} chatLoad  charId -> held state; absent means unread.
 * @property {Map<string, string>} sessionHashes
 * @property {Map<string, string>} boxHashes
 * @property {Map<string, Set<string>>} runtimeResets  '' stands for a box stored whole.
 * @property {RepoHeldSnapshot | 'complete' | null} pendingHeld
 * @property {string} [lastMetaMediaRefs]  Set by repository.js after the first load or save.
 */
/** @typedef {'meta' | 'characters' | 'personas' | 'worldbook' | 'sessions' | 'wheels'} RepoSection */
// App records the repository stores as given, apart from the media it detaches from characters and personas.
/** @typedef {OpenRecord} RepoCharacter */
/** @typedef {OpenRecord} RepoPersona */
/** @typedef {OpenRecord} RepoSettings */
/** @typedef {OpenRecord} RepoWorldBook */
/** @typedef {OpenRecord} RepoWheelScheme */
/**
 * The app_meta 'state' record.
 * @typedef {Object} RepoMeta
 * @property {number} schemaVersion
 * @property {string | null} currentCharId
 * @property {string | null} activePersonaId
 * @property {RepoSettings} settings
 * @property {number} [updatedAt]
 * @property {string} [commitState]  Anything but 'complete' marks an unfinished commit.
 */
/**
 * The app's library as save() takes it and load() returns it.
 * @typedef {Object} RepoLibrary
 * @property {RepoCharacter[]} characters
 * @property {string | null} currentCharId
 * @property {RepoChats} chats
 * @property {RepoWorldBook} worldBook
 * @property {RepoPersona[]} personas
 * @property {string | null} activePersonaId
 * @property {RepoSettings} settings
 * @property {RepoWheelScheme[]} wheelSchemes
 */
/**
 * The library split by store.
 * @typedef {Object} RepoParts
 * @property {RepoMeta} meta
 * @property {RepoCharacter[]} characters
 * @property {RepoPersona[]} personas
 * @property {RepoWorldBook} worldBook
 * @property {RepoChats} chats
 * @property {RepoWheelScheme[]} wheelSchemes
 */
/**
 * A stored streaming draft; `draftId` names it.
 * @typedef {OpenRecord} RepoStreamDraft
 */
/**
 * What hashValue serializes binary data as: its size, not its bytes.
 * @typedef {{binary: 'Uint8Array', length: number} | {binary: 'Blob', size: number, type: string}} RepoBinaryDescriptor
 */
/**
 * @typedef {Object} RepoDbModule
 * @property {string} DB_NAME
 * @property {number} DB_VERSION
 * @property {number} SCHEMA
 * @property {string[]} STORES
 * @property {string} STREAM_DRAFT_PREFIX
 * @property {() => void} resetRepositoryState
 * @property {<T>(req: IDBRequest<T>) => Promise<T>} request
 * @property {(error: unknown, fallback?: string) => Error} asError
 * @property {(draftId: unknown) => string} streamDraftStorageKey
 * @property {(ids: unknown) => string[]} normalizeStreamDraftIds
 * @property {(value: unknown) => RepoStreamDraft} cloneStreamDraftRecord
 * @property {(tx: IDBTransaction) => Promise<void>} transactionDone
 * @property {() => Promise<IDBDatabase>} open
 * @property {(stores: string | string[], mode: IDBTransactionMode) => Promise<IDBTransaction>} transaction
 * @property {(data: Partial<RepoLibrary> | null | undefined) => RepoParts} split
 * @property {(parts: Partial<RepoParts> | null | undefined) => RepoLibrary} compose
 * @property {(v: unknown) => string} hashValue
 * @property {(parts: RepoParts, requested: string[] | undefined) => RepoSection[]} changedSections
 */
(function (g) {
  'use strict';
  var modules = g.YeyuRepositoryModules || (g.YeyuRepositoryModules = {});
  var DB_NAME = 'TavernAI',
    DB_VERSION = 5,
    SCHEMA = 5;
  var STORES = [
    'app_meta',
    'characters',
    'personas',
    'worldbook',
    'sessions',
    'wheel_schemes',
    'media',
    'vector_cache',
  ];
  var STREAM_DRAFT_PREFIX = 'stream_draft_v1:';
  /** @type {RepoState} */
  var state =
    modules.state ||
    (modules.state = {
      persistedMediaHashes: new Map(),
      repositoryInitialized: false,
      lastHashes: {},
      mediaCleanupPending: false,
      // Which stored chat boxes this page holds in memory: charId -> Set of session ids, or 'whole'.
      chatLoad: new Map(),
      // Hash of each held session (charId + NUL + sid) and box (charId) as last read or written.
      sessionHashes: new Map(),
      boxHashes: new Map(),
      // Unheld sessions whose stored worldBookRuntime the next save strips: charId -> Set of sids.
      runtimeResets: new Map(),
      // A recovery snapshot's held state waiting for the stored index (see repository-chats adoptHeldState).
      pendingHeld: null,
    });
  /** @type {RepoDbModule['resetRepositoryState']} */
  function resetRepositoryState() {
    state.persistedMediaHashes.clear();
    state.repositoryInitialized = false;
    state.lastHashes = {};
    state.mediaCleanupPending = false;
    state.chatLoad.clear();
    state.sessionHashes.clear();
    state.boxHashes.clear();
    state.runtimeResets.clear();
    state.pendingHeld = null;
  }
  /** @type {RepoDbModule['request']} */
  function request(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(asError(req.error, '本地存储操作失败'));
      };
    });
  }
  // DOMException 原文是英文，在此翻成面向用户的中文；原始异常保留在 cause 供排障。
  /** @type {RepoDbModule['asError']} */
  function asError(error, fallback) {
    var isDomException = typeof DOMException !== 'undefined' && error instanceof DOMException;
    if (error instanceof Error && !isDomException) return error;
    // Any thrown value, read like an Error.
    var name = String((error && /** @type {Partial<Error>} */ (error).name) || ''),
      label = '';
    if (name === 'QuotaExceededError') label = '本地存储空间不足，请清理设备空间后重试';
    else if (name === 'AbortError') label = '本地存储操作被中断';
    else if (isDomException) label = '本地存储操作失败（' + name + '）';
    var out = new Error(
      label ||
        String((error && /** @type {Partial<Error>} */ (error).message) || error || fallback || '本地存储操作失败')
    );
    if (name) out.name = name;
    try {
      out.cause = error;
    } catch {
      // Read-only cause on this engine: the label alone is enough.
    }
    return out;
  }
  /** @type {RepoDbModule['streamDraftStorageKey']} */
  function streamDraftStorageKey(draftId) {
    var id = String(draftId || '').trim();
    if (!id || id.length > 160) throw new Error('流式草稿标识无效');
    return STREAM_DRAFT_PREFIX + id;
  }
  /** @type {RepoDbModule['normalizeStreamDraftIds']} */
  function normalizeStreamDraftIds(ids) {
    var seen = new Set(),
      /** @type {string[]} */
      out = [];
    (Array.isArray(ids) ? ids : [ids]).forEach(function (value) {
      var id = String(value || '').trim();
      if (!id || id.length > 160 || seen.has(id)) return;
      seen.add(id);
      out.push(id);
    });
    return out;
  }
  /** @type {RepoDbModule['cloneStreamDraftRecord']} */
  function cloneStreamDraftRecord(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('流式草稿记录无效');
    var text = JSON.stringify(value);
    if (!text || text.length > 1250000) throw new Error('流式草稿记录超过安全上限');
    var copy = JSON.parse(text);
    if (!copy || typeof copy !== 'object' || Array.isArray(copy) || !copy.draftId) throw new Error('流式草稿记录无效');
    return copy;
  }
  /** @type {RepoDbModule['transactionDone']} */
  function transactionDone(tx) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      function fail() {
        if (settled) return;
        settled = true;
        reject(asError(tx.error, 'transaction aborted'));
      }
      tx.oncomplete = function () {
        if (settled) return;
        settled = true;
        resolve();
      };
      tx.onerror = fail;
      tx.onabort = fail;
    });
  }
  /** @type {RepoDbModule['open']} */
  function open() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      var blocked = false;
      req.onblocked = function () {
        blocked = true;
        reject(new Error('本地数据库升级被其他页面占用，请关闭其他页面后重新尝试'));
      };
      req.onupgradeneeded = function (event) {
        resetRepositoryState();
        var db = req.result;
        STORES.forEach(function (name) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        });
        // Schema 4 kept every conversation in one record; it is split per session inside this same
        // version-change transaction, so a failed or unverified split aborts and leaves schema 4 untouched.
        // Every repository script has loaded before open() runs; an upgrade always has its transaction.
        if (event.oldVersion >= 1 && event.oldVersion < 5)
          /** @type {Required<RepoModules>} */ (modules).chats.migrateFromWholeRecord(
            /** @type {IDBTransaction} */ (req.transaction)
          );
      };
      req.onsuccess = function () {
        if (blocked) {
          req.result.close();
          return;
        }
        req.result.onversionchange = function () {
          req.result.close();
        };
        resolve(req.result);
      };
      req.onerror = function () {
        reject(asError(req.error, 'IndexedDB 打开失败'));
      };
    });
  }
  // One connection serves the page; it is reopened only after the browser closes it (another page's
  // upgrade or deletion, or the system reclaiming it).
  /** @type {Promise<IDBDatabase> | null} */
  var connecting = null;
  function connection() {
    if (!connecting) {
      function forget() {
        if (connecting === pending) connecting = null;
      }
      var pending = open().then(
        function (idb) {
          idb.addEventListener('versionchange', forget);
          idb.addEventListener('close', forget);
          return idb;
        },
        function (error) {
          forget();
          throw error;
        }
      );
      connecting = pending;
    }
    return connecting;
  }
  // Starts a transaction on the shared connection, reopening once if the browser had closed it.
  /** @type {RepoDbModule['transaction']} */
  async function transaction(stores, mode) {
    var idb = await connection();
    try {
      return idb.transaction(stores, mode);
    } catch (error) {
      if (!error || /** @type {Partial<Error>} */ (error).name !== 'InvalidStateError') throw error;
      try {
        idb.close();
      } catch {
        // Best-effort teardown: the target may already be closed.
      }
      connecting = null;
      return (await connection()).transaction(stores, mode);
    }
  }
  /** @type {RepoDbModule['split']} */
  function split(data) {
    data = data || {};
    var characters = Array.isArray(data.characters) ? data.characters : [],
      chats = data.chats || {};
    return {
      meta: {
        schemaVersion: SCHEMA,
        currentCharId: data.currentCharId || null,
        activePersonaId: data.activePersonaId || null,
        settings: data.settings || {},
      },
      characters: characters,
      personas: Array.isArray(data.personas) ? data.personas : [],
      worldBook: data.worldBook || {},
      chats: chats,
      wheelSchemes: Array.isArray(data.wheelSchemes) ? data.wheelSchemes : [],
    };
  }
  /** @type {RepoDbModule['compose']} */
  function compose(parts) {
    parts = parts || {};
    return {
      characters: parts.characters || [],
      currentCharId: (parts.meta && parts.meta.currentCharId) || null,
      chats: parts.chats || {},
      worldBook: parts.worldBook || {},
      personas: parts.personas || [],
      activePersonaId: (parts.meta && parts.meta.activePersonaId) || null,
      settings: (parts.meta && parts.meta.settings) || {},
      wheelSchemes: Array.isArray(parts.wheelSchemes) ? parts.wheelSchemes : [],
    };
  }
  /** @type {RepoDbModule['hashValue']} */
  function hashValue(v) {
    var s = JSON.stringify(v, function (key, value) {
        if (value instanceof Uint8Array)
          return /** @type {RepoBinaryDescriptor} */ ({ binary: 'Uint8Array', length: value.byteLength });
        if (typeof Blob !== 'undefined' && value instanceof Blob)
          return /** @type {RepoBinaryDescriptor} */ ({ binary: 'Blob', size: value.size, type: value.type });
        return value;
      }),
      h1 = 2166136261,
      h2 = 2654435769;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 16777619);
      h2 ^= c;
      h2 = Math.imul(h2, 2246822519);
      h2 = (h2 << 13) | (h2 >>> 19);
    }
    return (h1 >>> 0).toString(36) + '.' + (h2 >>> 0).toString(36) + ':' + s.length;
  }
  /**
   * @param {string[] | undefined} sections
   * @returns {RepoSection[]}
   */
  function normalizeSections(sections) {
    if (!Array.isArray(sections)) return [];
    /** @type {Record<string, number>} */
    var allowed = { meta: 1, characters: 1, personas: 1, worldbook: 1, sessions: 1, wheels: 1 };
    // Only section names pass the filter.
    return /** @type {RepoSection[]} */ (
      Array.from(
        new Set(
          sections.filter(function (k) {
            return allowed[k];
          })
        )
      )
    );
  }
  /** @type {RepoDbModule['changedSections']} */
  function changedSections(parts, requested) {
    var values = {
        meta: parts.meta,
        characters: parts.characters,
        personas: parts.personas,
        worldbook: parts.worldBook,
        sessions: parts.chats,
        wheels: parts.wheelSchemes,
      },
      requestedKeys = normalizeSections(requested);
    if (state.repositoryInitialized && requestedKeys.length) return requestedKeys;
    /** @type {RepoSection[]} */
    var dirty = [],
      keys = /** @type {RepoSection[]} */ (Object.keys(values));
    keys.forEach(function (k) {
      var h = hashValue(values[k]);
      if (state.lastHashes[k] !== h) {
        dirty.push(k);
        state.lastHashes[k] = h;
      }
    });
    return dirty;
  }
  modules.db = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    SCHEMA: SCHEMA,
    STORES: STORES,
    STREAM_DRAFT_PREFIX: STREAM_DRAFT_PREFIX,
    resetRepositoryState: resetRepositoryState,
    request: request,
    asError: asError,
    streamDraftStorageKey: streamDraftStorageKey,
    normalizeStreamDraftIds: normalizeStreamDraftIds,
    cloneStreamDraftRecord: cloneStreamDraftRecord,
    transactionDone: transactionDone,
    open: open,
    transaction: transaction,
    split: split,
    compose: compose,
    hashValue: hashValue,
    changedSections: changedSections,
  };
})(typeof window !== 'undefined' ? window : globalThis);
