// IndexedDB connection, shared state and data helpers of the repository scripts.
/**
 * Registry the repository scripts share while loading: each installs its own member in load order, and
 * repository.js removes the registry once window.YeyuRepository is built.
 * @typedef {Object} RepoModules
 * @property {RepoDbModule} [db]
 * @property {RepoState} [state]
 * @property {RepoMediaModule} [media]
 * @property {RepoChatsModule} [chats]
 * @property {RepoBinModule} [bin]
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
 * @property {boolean} indexPersisted
 * @property {Partial<Record<RepoSection, RepoValueSnapshot>>} sectionSnapshots  Persisted snapshots of sections.
 * @property {boolean} mediaCleanupPending
 * @property {Map<string, RepoHeld>} chatLoad  charId -> held state; absent means unread.
 * @property {Map<string, RepoValueSnapshot>} sessionSnapshots
 * @property {Map<string, RepoValueSnapshot>} boxSnapshots
 * @property {RepoHeldSnapshot | 'complete' | null} pendingHeld
 * @property {string} [lastMetaMediaRefs]  Set by repository.js after the first load or save.
 */
/** @typedef {unknown[]} RepoValueSnapshot  Flat structural snapshot sharing string references. */
/**
 * Optional persistence-view adapter for snapshots of live objects.
 * @typedef {Object} RepoSnapshotAdapter
 * @property {(owner: OpenRecord, key: string, value: unknown, kind: string) => boolean} [omitKey]
 * @property {(owner: OpenRecord, key: string, value: unknown, kind: string) => unknown} [mapValue]
 * @property {(parentKind: string, key: string | number) => string} [childKind]
 */
/**
 * Internal cursor/cycle context allocated once per snapshot comparison.
 * @typedef {Object} RepoMatchCtx
 * @property {RepoValueSnapshot} snap
 * @property {object[]} stack
 * @property {RepoSnapshotAdapter | undefined} adapter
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
 * @property {() => Promise<IDBDatabase>} connection  The page's connection, opened if need be.
 * @property {(data: Partial<RepoLibrary> | null | undefined) => RepoParts} split
 * @property {(parts: Partial<RepoParts> | null | undefined) => RepoLibrary} compose
 * @property {(v: unknown) => string} hashValue
 * @property {(bytes: Uint8Array) => string} hashBytes
 * @property {(v: unknown, adapter?: RepoSnapshotAdapter) => RepoValueSnapshot} createValueSnapshot
 * @property {(v: unknown, snapshot: RepoValueSnapshot | null | undefined, options?: RepoSnapshotAdapter) => boolean} matchesValueSnapshot
 * @property {(parts: RepoParts, requested: string[] | undefined) => RepoSection[]} changedSections
 */
(function (g) {
  'use strict';
  var modules = g.YeyuRepositoryModules || (g.YeyuRepositoryModules = {});
  var DB_NAME = 'TavernAI',
    // The recycle bin came with version 6 as a store of its own; the records of schema 5 did not change with it.
    DB_VERSION = 6,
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
    'recycle_bin',
  ];
  var STREAM_DRAFT_PREFIX = 'stream_draft_v1:';
  /** @type {RepoState} */
  var state =
    modules.state ||
    (modules.state = {
      persistedMediaHashes: new Map(),
      repositoryInitialized: false,
      indexPersisted: false,
      sectionSnapshots: {},
      mediaCleanupPending: false,
      // Which stored chat boxes this page holds in memory: charId -> Set of session ids, or 'whole'.
      chatLoad: new Map(),
      // Snapshot of each held session (charId + NUL + sid) and box (charId) as last read or written.
      sessionSnapshots: new Map(),
      boxSnapshots: new Map(),
      // A recovery snapshot's held state waiting for the stored index (see repository-chats adoptHeldState).
      pendingHeld: null,
    });
  /** @type {RepoDbModule['resetRepositoryState']} */
  function resetRepositoryState() {
    state.persistedMediaHashes.clear();
    state.repositoryInitialized = false;
    state.indexPersisted = false;
    state.sectionSnapshots = {};
    state.mediaCleanupPending = false;
    state.chatLoad.clear();
    state.sessionSnapshots.clear();
    state.boxSnapshots.clear();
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
  /** @type {RepoDbModule['connection']} */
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
  // Flat structural snapshot: packs container tags, key names and leaf primitives into one Array so
  // large unchanged strings stay shared by reference (O(1) equality, no JSON serialization, tiny heap).
  var SNAP_OBJ = {},
    SNAP_ARR = {},
    SNAP_ARR_PROPS = {},
    SNAP_HOLE = {},
    SNAP_DATE = {},
    SNAP_REGEXP = {},
    SNAP_BLOB = {},
    SNAP_BYTES = {},
    SNAP_MAP = {},
    SNAP_SET = {},
    SNAP_CYCLE = {};
  var hasOwn = Object.prototype.hasOwnProperty;
  /**
   * @param {unknown} a
   * @param {unknown} b
   */
  function samePrimitive(a, b) {
    return Object.is(a, b);
  }
  /** @param {Uint8Array} bytes */
  function hashBytes(bytes) {
    var h1 = 2166136261,
      h2 = 2654435769;
    for (var i = 0; i < bytes.length; i++) {
      var b = bytes[i];
      h1 ^= b;
      h1 = Math.imul(h1, 16777619);
      h2 ^= b;
      h2 = Math.imul(h2, 2246822519);
      h2 = (h2 << 13) | (h2 >>> 19);
    }
    return (h1 >>> 0).toString(36) + '.' + (h2 >>> 0).toString(36) + ':' + bytes.length;
  }
  /**
   * @param {ArrayBuffer | ArrayBufferView} value
   * @returns {Uint8Array}
   */
  function bytesView(value) {
    return value instanceof ArrayBuffer
      ? new Uint8Array(value)
      : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  /**
   * Own enumerable non-index keys attached to an Array, or null for normal arrays.
   * @param {unknown[]} arr
   * @param {number} indexCount
   * @returns {string[] | null}
   */
  function arrayExtraKeys(arr, indexCount) {
    var keys = Object.keys(arr);
    if (keys.length === indexCount) return null;
    var len = arr.length,
      /** @type {string[]} */
      extra = [];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i],
        idx = Number(k);
      if (!(idx < len && String(idx >>> 0) === k)) extra.push(k);
    }
    return extra.length ? extra : null;
  }
  /**
   * @param {unknown[]} arr
   * @param {string[]} extra
   * @param {RepoValueSnapshot} out
   * @param {object[]} stack
   */
  function encodeArrayExtras(arr, extra, out, stack) {
    var record = /** @type {OpenRecord} */ (/** @type {unknown} */ (arr));
    out.push(extra.length);
    for (var i = 0; i < extra.length; i++) {
      out.push(extra[i]);
      encodeFast(record[extra[i]], out, stack);
    }
  }
  /**
   * @param {unknown[]} value
   * @param {RepoValueSnapshot} out
   * @param {object[]} stack
   */
  function encodeArrayFast(value, out, stack) {
    var tagIndex = out.length,
      indexCount = 0;
    out.push(SNAP_ARR, value.length);
    for (var i = 0; i < value.length; i++) {
      if (!hasOwn.call(value, i)) out.push(SNAP_HOLE);
      else {
        indexCount++;
        encodeFast(value[i], out, stack);
      }
    }
    var extra = arrayExtraKeys(value, indexCount);
    if (extra) {
      out[tagIndex] = SNAP_ARR_PROPS;
      encodeArrayExtras(value, extra, out, stack);
    }
  }
  /**
   * @param {unknown} value
   * @param {RepoValueSnapshot} out
   * @param {object[]} stack
   */
  function encodeSpecialObject(value, out, stack) {
    if (value instanceof Date) {
      out.push(SNAP_DATE, value.getTime());
      return true;
    }
    if (value instanceof RegExp) {
      out.push(SNAP_REGEXP, value.source, value.flags);
      return true;
    }
    if (typeof Blob !== 'undefined' && value instanceof Blob) {
      out.push(SNAP_BLOB, value, value.size, value.type);
      return true;
    }
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
      var view = bytesView(value);
      out.push(SNAP_BYTES, value.constructor, view.byteLength, hashBytes(view));
      return true;
    }
    if (value instanceof Map) {
      out.push(SNAP_MAP, value.size);
      value.forEach(function (entryValue, entryKey) {
        encodeFast(entryKey, out, stack);
        encodeFast(entryValue, out, stack);
      });
      return true;
    }
    if (value instanceof Set) {
      out.push(SNAP_SET, value.size);
      value.forEach(function (entryValue) {
        encodeFast(entryValue, out, stack);
      });
      return true;
    }
    return false;
  }
  /**
   * @param {OpenRecord} obj
   * @param {RepoValueSnapshot} out
   * @param {object[]} stack
   */
  function encodePlainObjectFast(obj, out, stack) {
    var countIndex = out.length + 1,
      written = 0;
    out.push(SNAP_OBJ, 0);
    for (var key in obj) {
      if (!hasOwn.call(obj, key)) continue;
      out.push(key);
      encodeFast(obj[key], out, stack);
      written++;
    }
    out[countIndex] = written;
  }
  /**
   * @param {unknown} value
   * @param {RepoValueSnapshot} out
   * @param {object[]} stack
   */
  function encodeFast(value, out, stack) {
    if (value === null || typeof value !== 'object') {
      out.push(value);
      return;
    }
    var cycleIndex = stack.indexOf(value);
    if (cycleIndex >= 0) {
      out.push(SNAP_CYCLE, stack.length - cycleIndex);
      return;
    }
    stack.push(value);
    if (Array.isArray(value)) encodeArrayFast(value, out, stack);
    else if (!encodeSpecialObject(value, out, stack))
      encodePlainObjectFast(/** @type {OpenRecord} */ (value), out, stack);
    stack.pop();
  }
  /**
   * @param {unknown[]} value
   * @param {RepoValueSnapshot} out
   * @param {RepoSnapshotAdapter} adapter
   * @param {string} kind
   * @param {object[]} stack
   */
  function encodeArrayAdapted(value, out, adapter, kind, stack) {
    var tagIndex = out.length,
      indexCount = 0,
      itemKind = adapter.childKind ? adapter.childKind(kind, 0) : '';
    out.push(SNAP_ARR, value.length);
    for (var i = 0; i < value.length; i++) {
      if (!hasOwn.call(value, i)) out.push(SNAP_HOLE);
      else {
        indexCount++;
        if (itemKind) encodeAdapted(value[i], out, adapter, itemKind, stack);
        else encodeFast(value[i], out, stack);
      }
    }
    var extra = arrayExtraKeys(value, indexCount);
    if (extra) {
      out[tagIndex] = SNAP_ARR_PROPS;
      encodeArrayExtras(value, extra, out, stack);
    }
  }
  /**
   * @param {OpenRecord} obj
   * @param {RepoValueSnapshot} out
   * @param {RepoSnapshotAdapter} adapter
   * @param {string} kind
   * @param {object[]} stack
   */
  function encodePlainObjectAdapted(obj, out, adapter, kind, stack) {
    var countIndex = out.length + 1,
      written = 0;
    out.push(SNAP_OBJ, 0);
    for (var key in obj) {
      if (!hasOwn.call(obj, key)) continue;
      var val = obj[key];
      if (adapter.omitKey && adapter.omitKey(obj, key, val, kind)) continue;
      if (adapter.mapValue) val = adapter.mapValue(obj, key, val, kind);
      var childKind = adapter.childKind ? adapter.childKind(kind, key) : '';
      out.push(key);
      if (childKind) encodeAdapted(val, out, adapter, childKind, stack);
      else encodeFast(val, out, stack);
      written++;
    }
    out[countIndex] = written;
  }
  /**
   * @param {unknown} value
   * @param {RepoValueSnapshot} out
   * @param {RepoSnapshotAdapter} adapter
   * @param {string} kind
   * @param {object[]} stack
   */
  function encodeAdapted(value, out, adapter, kind, stack) {
    if (!kind || value === null || typeof value !== 'object') {
      encodeFast(value, out, stack);
      return;
    }
    var cycleIndex = stack.indexOf(value);
    if (cycleIndex >= 0) {
      out.push(SNAP_CYCLE, stack.length - cycleIndex);
      return;
    }
    stack.push(value);
    if (Array.isArray(value)) encodeArrayAdapted(value, out, adapter, kind, stack);
    else if (!encodeSpecialObject(value, out, stack))
      encodePlainObjectAdapted(/** @type {OpenRecord} */ (value), out, adapter, kind, stack);
    stack.pop();
  }
  /**
   * @param {Map<unknown, unknown> | Set<unknown>} value
   * @param {number} cursor
   * @param {RepoMatchCtx} ctx
   * @returns {number}
   */
  function matchCollectionObject(value, cursor, ctx) {
    var snap = ctx.snap,
      tag = snap[cursor];
    if (value instanceof Map) {
      if (tag !== SNAP_MAP || snap[cursor + 1] !== value.size) return -1;
      var next = cursor + 2;
      value.forEach(function (entryValue, entryKey) {
        if (next < 0) return;
        next = matchFast(entryKey, next, ctx);
        if (next >= 0) next = matchFast(entryValue, next, ctx);
      });
      return next;
    }
    if (tag !== SNAP_SET || snap[cursor + 1] !== value.size) return -1;
    var setNext = cursor + 2;
    value.forEach(function (entryValue) {
      if (setNext < 0) return;
      setNext = matchFast(entryValue, setNext, ctx);
    });
    return setNext;
  }
  /**
   * @param {unknown} value
   * @param {RepoValueSnapshot} snap
   * @param {number} cursor
   * @returns {number}
   */
  function matchBinaryObject(value, snap, cursor) {
    var tag = snap[cursor];
    if (typeof Blob !== 'undefined' && value instanceof Blob)
      return tag === SNAP_BLOB &&
        snap[cursor + 1] === value &&
        snap[cursor + 2] === value.size &&
        snap[cursor + 3] === value.type
        ? cursor + 4
        : -1;
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
      if (tag !== SNAP_BYTES || snap[cursor + 1] !== value.constructor) return -1;
      var view = bytesView(value);
      return snap[cursor + 2] === view.byteLength && snap[cursor + 3] === hashBytes(view) ? cursor + 4 : -1;
    }
    return -2;
  }
  /**
   * @param {unknown} value
   * @param {number} cursor
   * @param {RepoMatchCtx} ctx
   * @returns {number}  Next cursor, -1 on mismatch, -2 if not a special object.
   */
  function matchSpecialObject(value, cursor, ctx) {
    var snap = ctx.snap,
      tag = snap[cursor];
    if (value instanceof Date)
      return tag === SNAP_DATE && samePrimitive(snap[cursor + 1], value.getTime()) ? cursor + 2 : -1;
    if (value instanceof RegExp)
      return tag === SNAP_REGEXP && snap[cursor + 1] === value.source && snap[cursor + 2] === value.flags
        ? cursor + 3
        : -1;
    var binary = matchBinaryObject(value, snap, cursor);
    if (binary !== -2) return binary;
    if (value instanceof Map || value instanceof Set) return matchCollectionObject(value, cursor, ctx);
    return -2;
  }
  /**
   * @param {unknown[]} arr
   * @param {string[]} extra
   * @param {number} cursor
   * @param {RepoMatchCtx} ctx
   * @returns {number}
   */
  function matchArrayExtras(arr, extra, cursor, ctx) {
    var snap = ctx.snap,
      expectedCount = /** @type {number} */ (snap[cursor]);
    if (expectedCount !== extra.length) return -1;
    var record = /** @type {OpenRecord} */ (/** @type {unknown} */ (arr)),
      next = cursor + 1;
    for (var i = 0; i < extra.length; i++) {
      var key = extra[i];
      if (snap[next] !== key) return -1;
      next = matchFast(record[key], next + 1, ctx);
      if (next < 0) return -1;
    }
    return next;
  }
  /**
   * @param {OpenRecord} obj
   * @param {number} cursor
   * @param {RepoMatchCtx} ctx
   * @returns {number}
   */
  function matchPlainObjectFast(obj, cursor, ctx) {
    var snap = ctx.snap;
    if (snap[cursor] !== SNAP_OBJ) return -1;
    var expectedCount = /** @type {number} */ (snap[cursor + 1]),
      next = cursor + 2,
      matched = 0;
    for (var key in obj) {
      if (!hasOwn.call(obj, key)) continue;
      if (matched >= expectedCount) return -1;
      if (snap[next] !== key) return -1;
      next = matchFast(obj[key], next + 1, ctx);
      if (next < 0) return -1;
      matched++;
    }
    return matched === expectedCount ? next : -1;
  }
  /**
   * @param {unknown[]} value
   * @param {number} cursor
   * @param {RepoMatchCtx} ctx
   * @returns {number}
   */
  function matchArrayFast(value, cursor, ctx) {
    var snap = ctx.snap,
      tag = snap[cursor];
    if ((tag !== SNAP_ARR && tag !== SNAP_ARR_PROPS) || snap[cursor + 1] !== value.length) return -1;
    var next = cursor + 2,
      indexCount = 0;
    for (var i = 0; i < value.length; i++) {
      if (!hasOwn.call(value, i)) {
        if (snap[next] !== SNAP_HOLE) return -1;
        next++;
        continue;
      }
      indexCount++;
      next = matchFast(value[i], next, ctx);
      if (next < 0) return -1;
    }
    var extra = arrayExtraKeys(value, indexCount);
    if (tag === SNAP_ARR) return extra ? -1 : next;
    return extra ? matchArrayExtras(value, extra, next, ctx) : -1;
  }
  /**
   * @param {unknown} value
   * @param {number} cursor
   * @param {RepoMatchCtx} ctx
   * @returns {number}
   */
  function matchFast(value, cursor, ctx) {
    var snap = ctx.snap;
    if (cursor < 0 || cursor >= snap.length) return -1;
    if (value === null || typeof value !== 'object') {
      if (!samePrimitive(snap[cursor], value)) return -1;
      // Adopt the live string reference once matched so subsequent compares are O(1) pointer hits.
      if (typeof value === 'string') snap[cursor] = value;
      return cursor + 1;
    }
    var stack = ctx.stack,
      cycleIndex = stack.indexOf(value);
    if (cycleIndex >= 0)
      return snap[cursor] === SNAP_CYCLE && snap[cursor + 1] === stack.length - cycleIndex ? cursor + 2 : -1;
    stack.push(value);
    var result;
    if (Array.isArray(value)) result = matchArrayFast(value, cursor, ctx);
    else {
      var special = matchSpecialObject(value, cursor, ctx);
      result = special !== -2 ? special : matchPlainObjectFast(/** @type {OpenRecord} */ (value), cursor, ctx);
    }
    stack.pop();
    return result;
  }
  /**
   * @param {unknown[]} value
   * @param {number} cursor
   * @param {string} kind
   * @param {RepoMatchCtx} ctx
   * @returns {number}
   */
  function matchArrayAdapted(value, cursor, kind, ctx) {
    var snap = ctx.snap,
      tag = snap[cursor],
      adapter = /** @type {RepoSnapshotAdapter} */ (ctx.adapter);
    if ((tag !== SNAP_ARR && tag !== SNAP_ARR_PROPS) || snap[cursor + 1] !== value.length) return -1;
    var next = cursor + 2,
      indexCount = 0,
      itemKind = adapter.childKind ? adapter.childKind(kind, 0) : '';
    for (var i = 0; i < value.length; i++) {
      if (!hasOwn.call(value, i)) {
        if (snap[next] !== SNAP_HOLE) return -1;
        next++;
        continue;
      }
      indexCount++;
      next = itemKind ? matchAdapted(value[i], next, itemKind, ctx) : matchFast(value[i], next, ctx);
      if (next < 0) return -1;
    }
    var extra = arrayExtraKeys(value, indexCount);
    if (tag === SNAP_ARR) return extra ? -1 : next;
    return extra ? matchArrayExtras(value, extra, next, ctx) : -1;
  }
  /**
   * @param {OpenRecord} obj
   * @param {number} cursor
   * @param {string} kind
   * @param {RepoMatchCtx} ctx
   * @returns {number}
   */
  function matchPlainObjectAdapted(obj, cursor, kind, ctx) {
    var snap = ctx.snap,
      adapter = /** @type {RepoSnapshotAdapter} */ (ctx.adapter);
    if (snap[cursor] !== SNAP_OBJ) return -1;
    var expectedCount = /** @type {number} */ (snap[cursor + 1]),
      next = cursor + 2,
      matched = 0;
    for (var key in obj) {
      if (!hasOwn.call(obj, key)) continue;
      var val = obj[key];
      if (adapter.omitKey && adapter.omitKey(obj, key, val, kind)) continue;
      if (matched >= expectedCount) return -1;
      if (snap[next] !== key) return -1;
      if (adapter.mapValue) val = adapter.mapValue(obj, key, val, kind);
      var childKind = adapter.childKind ? adapter.childKind(kind, key) : '';
      next = childKind ? matchAdapted(val, next + 1, childKind, ctx) : matchFast(val, next + 1, ctx);
      if (next < 0) return -1;
      matched++;
    }
    return matched === expectedCount ? next : -1;
  }
  /**
   * @param {unknown} value
   * @param {number} cursor
   * @param {string} kind
   * @param {RepoMatchCtx} ctx
   * @returns {number}
   */
  function matchAdapted(value, cursor, kind, ctx) {
    if (!kind || value === null || typeof value !== 'object') return matchFast(value, cursor, ctx);
    var snap = ctx.snap;
    if (cursor < 0 || cursor >= snap.length) return -1;
    var stack = ctx.stack,
      cycleIndex = stack.indexOf(value);
    if (cycleIndex >= 0)
      return snap[cursor] === SNAP_CYCLE && snap[cursor + 1] === stack.length - cycleIndex ? cursor + 2 : -1;
    stack.push(value);
    var result;
    if (Array.isArray(value)) result = matchArrayAdapted(value, cursor, kind, ctx);
    else {
      var special = matchSpecialObject(value, cursor, ctx);
      result = special !== -2 ? special : matchPlainObjectAdapted(/** @type {OpenRecord} */ (value), cursor, kind, ctx);
    }
    stack.pop();
    return result;
  }
  /** @type {RepoDbModule['createValueSnapshot']} */
  function createValueSnapshot(v, adapter) {
    /** @type {RepoValueSnapshot} */
    var out = [],
      /** @type {object[]} */
      stack = [],
      isAdapted = !!(adapter && (adapter.omitKey || adapter.mapValue || adapter.childKind));
    if (isAdapted && adapter) encodeAdapted(v, out, adapter, 'root', stack);
    else encodeFast(v, out, stack);
    return out;
  }
  /** @type {RepoDbModule['matchesValueSnapshot']} */
  function matchesValueSnapshot(v, snapshot, options) {
    if (!Array.isArray(snapshot)) return false;
    var isAdapted = !!(options && (options.omitKey || options.mapValue || options.childKind)),
      /** @type {RepoMatchCtx} */
      ctx = {
        snap: snapshot,
        stack: [],
        adapter: isAdapted ? options : undefined,
      };
    var end = isAdapted ? matchAdapted(v, 0, 'root', ctx) : matchFast(v, 0, ctx);
    return end === snapshot.length;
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
  /**
   * @param {RepoSection} section
   * @returns {RepoSnapshotAdapter | undefined}
   */
  function snapshotAdapterForSection(section) {
    return modules.media && typeof modules.media.sectionSnapshotAdapter === 'function'
      ? modules.media.sectionSnapshotAdapter(section)
      : undefined;
  }
  /**
   * @param {RepoSection} section
   * @param {unknown} value
   */
  function sectionMatchesStored(section, value) {
    var known = state.sectionSnapshots[section];
    if (!known) return false;
    return matchesValueSnapshot(value, known, snapshotAdapterForSection(section));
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
      requestedKeys = normalizeSections(requested),
      candidates =
        state.repositoryInitialized && requestedKeys.length
          ? requestedKeys
          : /** @type {RepoSection[]} */ (Object.keys(values));
    // Full saves carry meta even for a single section. A worldbook-only probe has no meta.
    if (parts.meta && !candidates.includes('meta')) candidates.push('meta');
    return candidates.filter(function (k) {
      if (k === 'sessions') return true;
      return !sectionMatchesStored(k, values[k]);
    });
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
    connection: connection,
    split: split,
    compose: compose,
    hashValue: hashValue,
    hashBytes: hashBytes,
    createValueSnapshot: createValueSnapshot,
    matchesValueSnapshot: matchesValueSnapshot,
    changedSections: changedSections,
  };
})(typeof window !== 'undefined' ? window : globalThis);
