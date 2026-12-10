// Conversation storage of schema 5: the chat index, box reads and save plans.
/** @typedef {OpenRecord} RepoStoredSession  A conversation session as the app keeps it. */
/**
 * A session of a split box, whose `id` is a unique non-empty string.
 * @typedef {RepoStoredSession & {id: string}} RepoSession
 */
/**
 * A box the app shaped: an object whose sessions all carry their own unique string id. It is stored
 * split, one record per session.
 * @typedef {RepoBoxFields & {sessions: RepoSession[]}} RepoSplitBox
 */
/**
 * A conversation box in memory, keyed by character id. A box that is not a RepoSplitBox is stored whole,
 * as given. Never undefined: that is what tells a box write from a session write in a save plan.
 * @typedef {OpenRecord | null} RepoChatBox
 */
/** @typedef {Record<string, RepoChatBox | undefined>} RepoChats */
/**
 * Every field of a split box but `sessions`; `activeSid` names the session the box opens on.
 * @typedef {OpenRecord} RepoBoxFields
 */
/**
 * Index entry of a box stored whole. `media` is null only inside a save plan, until applySave fills it in
 * from the value it stores.
 * @typedef {Object} RepoWholeIndexEntry
 * @property {true} whole
 * @property {RepoMediaRefs | null} media
 * @property {boolean} runtime  Whether a session carries a worldBookRuntime.
 * @property {undefined} [fields]
 * @property {undefined} [sessions]
 */
/**
 * Index entry of a split box.
 * @typedef {Object} RepoSplitIndexEntry
 * @property {undefined} [whole]
 * @property {RepoBoxFields} fields
 * @property {string[]} sessions  Stored session order.
 * @property {Record<string, RepoMediaRefs>} media  Media of each stored session.
 * @property {string[]} runtime  Sessions that carry a worldBookRuntime.
 */
/**
 * Chat index box entry; `whole: true` marks a box stored whole, its absence a split box.
 * @typedef {RepoWholeIndexEntry | RepoSplitIndexEntry} RepoChatIndexEntry
 */
/**
 * @typedef {Object} RepoChatIndex
 * @property {number} version
 * @property {Record<string, RepoChatIndexEntry>} boxes
 */
/**
 * readBox of a box stored whole that the page already holds: nothing was read.
 * @typedef {Object} RepoBoxReadHeld
 * @property {true} complete
 * @property {undefined} [whole]
 * @property {null} box
 * @property {null} order
 * @property {[]} sessions
 */
/**
 * readBox of a box stored whole. `reset`: its stored worldBookRuntime was stripped on reading.
 * @typedef {Object} RepoBoxReadWhole
 * @property {true} complete
 * @property {true} whole
 * @property {RepoChatBox} box
 * @property {null} order
 * @property {null} sessions
 * @property {boolean} reset
 */
/**
 * readBox of a split box: the sessions read now, in stored order. `complete`: every stored session is
 * held after this read; `firstRead`: the page held none of the box before.
 * @typedef {Object} RepoBoxReadSplit
 * @property {boolean} complete
 * @property {undefined} [whole]
 * @property {boolean} firstRead
 * @property {RepoBoxFields} fields
 * @property {string[]} order  Stored session order.
 * @property {RepoSession[]} sessions
 */
/**
 * What readBox returns: `whole: true` marks a whole read; of the other two only a split read has a
 * non-null `order`.
 * @typedef {RepoBoxReadHeld | RepoBoxReadWhole | RepoBoxReadSplit} RepoBoxRead
 */
/** @typedef {RepoBoxReadWhole | RepoBoxReadSplit} RepoBoxReadFresh  A readBox result that read the box. */
/**
 * @typedef {Object} RepoBoxReadOptions
 * @property {boolean} [onlyActive]  Read only the session the box opens on.
 * @property {(session: RepoStoredSession) => void} [normalize]  Runs on each session before it is hashed.
 */
/**
 * What a recovery snapshot carries of the held state: charId -> held session ids, or true for a whole box.
 * @typedef {Record<string, true | string[]>} RepoHeldSnapshot
 */
/**
 * Planned write of one session of a split box.
 * @typedef {Object} RepoSessionWrite
 * @property {string} charId
 * @property {string} sid
 * @property {RepoSession} session
 * @property {string} hash
 * @property {undefined} [box]
 */
/**
 * Planned write of a box stored whole; set `box` tells it from a session write.
 * @typedef {Object} RepoBoxWrite
 * @property {string} charId
 * @property {RepoChatBox} box
 * @property {string} hash
 * @property {undefined} [sid]
 * @property {undefined} [session]
 */
/** @typedef {[string, string | null]} RepoRuntimeReset  [charId, sid]; a null sid is a box stored whole. */
/**
 * What a save writes against the stored index (see planSave).
 * @typedef {Object} RepoSavePlan
 * @property {RepoChatIndex} index  The index to store.
 * @property {(RepoSessionWrite | RepoBoxWrite)[]} writes
 * @property {string[][]} deletes  Record keys.
 * @property {RepoRuntimeReset[]} resets  Unheld records whose stored worldBookRuntime goes.
 * @property {Map<string, RepoHeld>} held  What the page holds once the save commits.
 * @property {string[]} released  Boxes to forget, so they are read again.
 * @property {Map<string, string>} boxHashes
 * @property {boolean} mediaChanged
 */
/**
 * @typedef {Object} RepoChatsModule
 * @property {() => RepoChatIndex} emptyIndex
 * @property {(value: unknown) => value is RepoChatIndex} validIndex
 * @property {(tx: IDBTransaction) => Promise<RepoChatIndex | undefined>} readIndex
 * @property {(tx: IDBTransaction, index: RepoChatIndex, charId: string, options?: RepoBoxReadOptions) => Promise<RepoBoxRead | null>} readBox
 * @property {(tx: IDBTransaction, index: RepoChatIndex) => Promise<RepoChats>} readAllBoxes
 * @property {(charId: string, result: RepoBoxRead | null) => void} markRead
 * @property {(index: RepoChatIndex | null, charId: string) => void} release
 * @property {(index: RepoChatIndex | null, charId: string) => 'held' | 'partial' | 'stored'} boxStatus
 * @property {(chats: RepoChats, index: RepoChatIndex, liveCharIds?: Set<string>) => RepoSavePlan} planSave
 * @property {(tx: IDBTransaction, plan: RepoSavePlan, detached: (RepoChatBox | undefined)[]) => Promise<boolean>} applySave
 * @property {(plan: RepoSavePlan) => void} commitSave
 * @property {(index: RepoChatIndex | null, charId: string) => boolean} markRuntimeResets
 * @property {() => RepoHeldSnapshot} heldState
 * @property {(held: RepoHeldSnapshot | 'complete', index: RepoChatIndex | null, chats: RepoChats | null | undefined) => void} adoptHeldState
 * @property {(tx: IDBTransaction) => void} migrateFromWholeRecord
 */
(function (g) {
  'use strict';
  // Conversation storage of schema 5. The `sessions` store holds one record per session and an index
  // record naming, per character, the box fields (everything but `sessions`), the session order, the
  // media each stored session references and which sessions carry a worldBookRuntime. A box whose
  // sessions are not all objects with their own unique string id is stored whole, as given.
  //
  // The page holds only the boxes and sessions it has read (state.chatLoad). A save writes the held
  // sessions that changed, deletes a session only when it was held and is now gone, deletes a box only
  // when it was held and is now gone, and never touches what it has not read.
  // Required: the check below throws unless db, media and state are installed.
  var modules = /** @type {Required<RepoModules>} */ (g.YeyuRepositoryModules),
    db = modules && modules.db,
    media = modules && modules.media,
    state = modules && modules.state;
  if (!db || !media || !state) throw new Error('repository-chats.js 须在 repository-db.js 与 repository-media.js 之后加载');
  var INDEX_KEY = 'index',
    INDEX_VERSION = 1,
    request = db.request,
    hashValue = db.hashValue;

  /**
   * @param {string} charId
   * @param {string} sid
   */
  function sessionKey(charId, sid) {
    return ['session', String(charId), String(sid)];
  }
  /** @param {string} charId */
  function boxKey(charId) {
    return ['box', String(charId)];
  }
  /**
   * @param {string} charId
   * @param {string} sid
   */
  function hashKey(charId, sid) {
    return String(charId) + '\u0000' + String(sid);
  }
  /**
   * @param {unknown} value
   * @returns {value is OpenRecord}
   */
  function plainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }
  /**
   * @param {unknown} box
   * @returns {box is RepoSplitBox}
   */
  function splittable(box) {
    if (!plainObject(box) || !Array.isArray(box.sessions)) return false;
    var sessions = box.sessions,
      seen = new Set();
    if (Object.keys(sessions).length !== sessions.length) return false;
    for (var i = 0; i < sessions.length; i++) {
      var session = sessions[i];
      if (!plainObject(session) || typeof session.id !== 'string' || !session.id || seen.has(session.id)) return false;
      seen.add(session.id);
    }
    return true;
  }
  /**
   * @param {RepoSplitBox} box
   * @returns {RepoBoxFields}
   */
  function boxFields(box) {
    /** @type {RepoBoxFields} */
    var fields = {};
    Object.keys(box).forEach(function (key) {
      if (key !== 'sessions') fields[key] = box[key];
    });
    return fields;
  }
  /**
   * @param {unknown} box
   * @returns {RepoMediaRefs}
   */
  function wholeBoxMedia(box) {
    /** @type {RepoMediaRefs} */
    var refs = {};
    (plainObject(box) && Array.isArray(box.sessions) ? box.sessions : []).forEach(function (session) {
      Object.assign(refs, media.sessionMediaRefs(session));
    });
    return refs;
  }
  /** @param {unknown} box */
  function wholeBoxHasRuntime(box) {
    return (plainObject(box) && Array.isArray(box.sessions) ? box.sessions : []).some(function (session) {
      return plainObject(session) && session.worldBookRuntime !== undefined;
    });
  }
  /** @type {RepoChatsModule['emptyIndex']} */
  function emptyIndex() {
    return { version: INDEX_VERSION, boxes: {} };
  }
  /** @type {RepoChatsModule['validIndex']} */
  function validIndex(value) {
    return plainObject(value) && plainObject(value.boxes);
  }
  /**
   * @param {RepoChatIndex} index
   * @returns {RepoChatIndex}
   */
  function copyIndex(index) {
    return { version: INDEX_VERSION, boxes: Object.assign({}, index.boxes) };
  }
  // Index entry and records of one box as it would be stored.
  /**
   * @param {string} charId
   * @param {RepoChatBox} box
   * @returns {{entry: RepoChatIndexEntry, records: [string[], unknown][]}}
   */
  function storedBox(charId, box) {
    if (!splittable(box))
      return {
        entry: { whole: true, media: wholeBoxMedia(box), runtime: wholeBoxHasRuntime(box) },
        records: [[boxKey(charId), box]],
      };
    /** @type {RepoSplitIndexEntry} */
    var entry = { fields: boxFields(box), sessions: [], media: {}, runtime: [] },
      /** @type {[string[], unknown][]} */
      records = [];
    box.sessions.forEach(function (session) {
      entry.sessions.push(session.id);
      entry.media[session.id] = media.sessionMediaRefs(session);
      if (session.worldBookRuntime !== undefined) entry.runtime.push(session.id);
      records.push([sessionKey(charId, session.id), session]);
    });
    return { entry: entry, records: records };
  }
  /**
   * @param {RepoSplitIndexEntry} entry
   * @param {RepoSession[]} sessions
   * @returns {RepoSplitBox}
   */
  function boxFromRecords(entry, sessions) {
    return Object.assign({}, entry.fields, { sessions: sessions });
  }

  // Structural equality of stored values: binary data by bytes, Maps and Sets by entries. Blobs compare
  // by size and type only, since their bytes cannot be read inside the upgrade transaction.
  // Past the tag check `b` is read with the type `a` was narrowed to.
  /**
   * @param {unknown} a
   * @param {unknown} b
   * @returns {boolean}
   */
  function sameStoredValue(a, b) {
    if (a === b) return true;
    var tag = Object.prototype.toString.call(a);
    if (tag !== Object.prototype.toString.call(b)) return false;
    if (typeof Blob !== 'undefined' && a instanceof Blob)
      return a.size === /** @type {Blob} */ (b).size && a.type === /** @type {Blob} */ (b).type;
    if (a instanceof ArrayBuffer)
      return sameStoredValue(new Uint8Array(a), new Uint8Array(/** @type {ArrayBuffer} */ (b)));
    if (a instanceof Map)
      return (
        a.size === /** @type {Map<unknown, unknown>} */ (b).size &&
        Array.from(a).every(function (pair) {
          if (/** @type {Map<unknown, unknown>} */ (b).has(pair[0]))
            return sameStoredValue(pair[1], /** @type {Map<unknown, unknown>} */ (b).get(pair[0]));
          return Array.from(/** @type {Map<unknown, unknown>} */ (b)).some(function (other) {
            return sameStoredValue(pair[0], other[0]) && sameStoredValue(pair[1], other[1]);
          });
        })
      );
    if (a instanceof Set)
      return (
        a.size === /** @type {Set<unknown>} */ (b).size &&
        Array.from(a).every(function (value) {
          return (
            /** @type {Set<unknown>} */ (b).has(value) ||
            Array.from(/** @type {Set<unknown>} */ (b)).some(function (other) {
              return sameStoredValue(value, other);
            })
          );
        })
      );
    if (a instanceof RegExp)
      return a.source === /** @type {RegExp} */ (b).source && a.flags === /** @type {RegExp} */ (b).flags;
    if (ArrayBuffer.isView(a)) {
      if (!ArrayBuffer.isView(b) || a.constructor !== b.constructor || a.byteLength !== b.byteLength) return false;
      var left = new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
        right = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
      for (var i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
      return true;
    }
    if (a instanceof Date) return b instanceof Date && a.getTime() === b.getTime();
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return Number.isNaN(a) && Number.isNaN(b);
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    var keysA = Object.keys(a),
      keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (var k = 0; k < keysA.length; k++) {
      var key = keysA[k];
      if (
        !Object.prototype.hasOwnProperty.call(b, key) ||
        !sameStoredValue(
          /** @type {Record<string, unknown>} */ (a)[key],
          /** @type {Record<string, unknown>} */ (b)[key]
        )
      )
        return false;
    }
    return true;
  }

  /**
   * @param {IDBObjectStore} store
   * @param {string} charId
   * @param {string[]} sessionIds
   * @returns {Promise<RepoSession[]>}
   */
  function readSessionRecords(store, charId, sessionIds) {
    return Promise.all(
      sessionIds.map(function (sid) {
        return request(store.get(sessionKey(charId, sid)));
      })
    ).then(function (sessions) {
      if (sessions.includes(undefined)) throw new Error('本地对话记录缺失，请保留应用数据并重新尝试读取');
      return sessions;
    });
  }

  // Reads every box of `index` within `tx` and composes the chats object the index describes.
  /** @type {RepoChatsModule['readAllBoxes']} */
  async function readAllBoxes(tx, index) {
    var store = tx.objectStore('sessions'),
      /** @type {RepoChats} */
      chats = {},
      ids = Object.keys(index.boxes);
    var boxes = await Promise.all(
      ids.map(function (charId) {
        var entry = index.boxes[charId];
        if (entry && entry.whole) return request(store.get(boxKey(charId)));
        var sessionIds = entry && Array.isArray(entry.sessions) ? entry.sessions : [];
        return readSessionRecords(store, charId, sessionIds).then(function (sessions) {
          // Not whole, so split.
          return boxFromRecords(/** @type {RepoSplitIndexEntry} */ (entry), sessions);
        });
      })
    );
    ids.forEach(function (charId, i) {
      chats[charId] = boxes[i];
    });
    return chats;
  }

  // Schema 4 -> 5, inside the version-change transaction: split `sessions/all`, read the result back and
  // abort unless it composes to exactly the original conversations, then retire the whole record.
  /** @type {RepoChatsModule['migrateFromWholeRecord']} */
  function migrateFromWholeRecord(tx) {
    var sessions = tx.objectStore('sessions'),
      meta = tx.objectStore('app_meta');
    /** @param {unknown} error */
    function abort(error) {
      console.error('对话数据升级失败，保留原数据', error);
      try {
        tx.abort();
      } catch {
        // Best-effort teardown: the target may already be closed.
      }
    }
    Promise.all([request(sessions.get('all')), request(meta.get('state'))])
      .then(async function (values) {
        /** @type {unknown} */
        var all = values[0],
          /** @type {RepoMeta | undefined} */
          stateRecord = values[1];
        if (all === undefined) return;
        if (!plainObject(all)) throw new Error('旧版对话数据不是对象');
        var index = emptyIndex();
        Object.keys(all).forEach(function (charId) {
          // A plain object: checked above.
          var stored = storedBox(charId, /** @type {OpenRecord} */ (all)[charId]);
          index.boxes[charId] = stored.entry;
          stored.records.forEach(function (record) {
            sessions.put(record[1], record[0]);
          });
        });
        sessions.put(index, INDEX_KEY);
        var readBack = await readIndex(tx),
          // Written just above in this transaction.
          composed = await readAllBoxes(tx, /** @type {RepoChatIndex} */ (readBack));
        if (!sameStoredValue(composed, all) || !sameStoredValue(readBack, index))
          throw new Error('升级后的对话与原数据不一致');
        sessions.delete('all');
        if (stateRecord && stateRecord.schemaVersion === 4)
          meta.put(Object.assign({}, stateRecord, { schemaVersion: db.SCHEMA }), 'state');
      })
      .catch(abort);
  }

  /** @type {RepoChatsModule['readIndex']} */
  function readIndex(tx) {
    return request(tx.objectStore('sessions').get(INDEX_KEY));
  }

  // The session a stored box opens on: its active id when that is stored, otherwise its first session.
  /**
   * @param {RepoSplitIndexEntry} entry
   * @returns {string | undefined}
   */
  function activeStoredSession(entry) {
    var order = Array.isArray(entry.sessions) ? entry.sessions : [];
    return entry.fields && order.indexOf(entry.fields.activeSid) >= 0 ? entry.fields.activeSid : order[0];
  }

  // Reads one box within `tx`. With `onlyActive` only its active session is read (the first stored one
  // when the active id is not stored); otherwise every stored session not yet held. `normalize` runs on
  // each session before it is hashed, so the hash is of what the page will hold.
  /** @type {RepoChatsModule['readBox']} */
  async function readBox(tx, index, charId, options) {
    options = options || {};
    var entry = index.boxes[charId],
      store = tx.objectStore('sessions'),
      held = state.chatLoad.get(charId);
    if (!entry) return null;
    if (entry.whole) {
      if (held === 'whole') return { complete: true, box: null, order: null, sessions: [] };
      var box = await request(store.get(boxKey(charId))),
        reset = state.runtimeResets.has(charId);
      if (box === undefined) throw new Error('本地对话记录缺失，请保留应用数据并重新尝试读取');
      if (plainObject(box) && Array.isArray(box.sessions))
        box.sessions.forEach(function (session) {
          if (!plainObject(session)) return;
          if (reset) delete session.worldBookRuntime;
          // A box is stored whole because its sessions are not app-shaped; one that cannot be normalized
          // stays as stored rather than making the whole character unreadable.
          try {
            if (options.normalize) options.normalize(session);
          } catch (error) {
            console.warn('对话「' + charId + '」中有无法整理的会话，按原样保留', error);
          }
        });
      return { complete: true, whole: true, box: box, order: null, sessions: null, reset: reset };
    }
    var order = Array.isArray(entry.sessions) ? entry.sessions.slice() : [],
      heldSet = held instanceof Set ? held : new Set(),
      wanted = order.filter(function (sid) {
        return !heldSet.has(sid);
      });
    if (options.onlyActive && wanted.length) {
      var active = activeStoredSession(entry);
      // The box has stored sessions here, so it opens on one.
      wanted = heldSet.has(active) ? [] : [/** @type {string} */ (active)];
    }
    var sessions = await readSessionRecords(store, charId, wanted),
      resets = state.runtimeResets.get(charId);
    sessions.forEach(function (session) {
      if (resets && resets.has(session.id)) delete session.worldBookRuntime;
      if (options.normalize) options.normalize(session);
    });
    return {
      complete: heldSet.size + wanted.length >= order.length,
      firstRead: !(held instanceof Set),
      fields: entry.fields || {},
      order: order,
      sessions: sessions,
    };
  }
  // Records what `readBox` handed out, after the caller attached it. A held whole box read nothing.
  /** @type {RepoChatsModule['markRead']} */
  function markRead(charId, result) {
    if (!result || (!result.whole && !result.order)) return;
    if (result.whole) {
      state.chatLoad.set(charId, 'whole');
      state.boxHashes.set(charId, result.reset ? '' : 'whole:' + hashValue(result.box));
      return;
    }
    var held = state.chatLoad.get(charId);
    if (!(held instanceof Set)) {
      held = new Set();
      state.chatLoad.set(charId, held);
      state.boxHashes.set(charId, hashValue(result.fields));
    }
    var resets = state.runtimeResets.get(charId);
    result.sessions.forEach(function (session) {
      /** @type {Set<string>} */ (held).add(session.id);
      // A session read while its runtime reset is pending was stripped on reading; it is written as read.
      state.sessionHashes.set(hashKey(charId, session.id), resets && resets.has(session.id) ? '' : hashValue(session));
    });
  }

  /** @type {RepoChatsModule['boxStatus']} */
  function boxStatus(index, charId) {
    var held = state.chatLoad.get(charId),
      entry = index && index.boxes[charId];
    if (!entry || held === 'whole') return 'held';
    if (!(held instanceof Set)) return 'stored';
    // A Set is held only for a split box.
    return /** @type {RepoSplitIndexEntry} */ (entry).sessions.every(function (sid) {
      return /** @type {Set<string>} */ (held).has(sid);
    })
      ? 'held'
      : 'partial';
  }

  // Memory order of the held sessions, with each unheld stored session kept right after the stored
  // session it followed (at the front when it led).
  /**
   * @param {string[]} storedOrder
   * @param {Set<string>} heldSet
   * @param {string[]} memoryIds
   * @returns {string[]}
   */
  function mergedOrder(storedOrder, heldSet, memoryIds) {
    var present = new Set(memoryIds),
      /** @type {string[]} */
      out = [],
      /** @type {Map<string, string[]>} */
      after = new Map(),
      /** @type {string | null} */
      previous = null;
    storedOrder.forEach(function (sid) {
      if (!heldSet.has(sid)) {
        if (previous === null) out.push(sid);
        else {
          if (!after.has(previous)) after.set(previous, []);
          /** @type {string[]} */ (after.get(previous)).push(sid);
        }
      } else if (present.has(sid)) previous = sid;
    });
    memoryIds.forEach(function (sid) {
      out.push(sid);
      (after.get(sid) || []).forEach(function (unheld) {
        out.push(unheld);
      });
    });
    return out;
  }
  /**
   * @param {string[]} a
   * @param {string[]} b
   */
  function sameList(a, b) {
    return (
      a.length === b.length &&
      a.every(function (value, i) {
        return value === b[i];
      })
    );
  }

  // Works out what a save of `chats` (the boxes in memory) writes against the stored `index`.
  // Returns {index, writes: [{charId, sid, session, hash} | {charId, box, hash}], deletes: [key],
  // resets: [[charId, sid]], held: Map charId -> Set | 'whole', released: [charId], mediaChanged}.
  // `liveCharIds` are the characters that exist: a held box of one of them that memory no longer has
  // was lost (a rolled-back object graph), not deleted, so it is released for re-reading instead.
  /** @type {RepoChatsModule['planSave']} */
  function planSave(chats, index, liveCharIds) {
    // A recovery snapshot adopted while the stored index was unreadable is resolved against it now.
    if (state.pendingHeld) {
      adoptHeldState(state.pendingHeld, index, chats);
      state.pendingHeld = null;
    }
    var next = copyIndex(index),
      /** @type {RepoSavePlan['writes']} */
      writes = [],
      /** @type {string[][]} */
      deletes = [],
      /** @type {RepoRuntimeReset[]} */
      resets = [],
      /** @type {Map<string, RepoHeld>} */
      held = new Map(),
      /** @type {string[]} */
      released = [],
      /** @type {Map<string, string>} */
      boxHashes = new Map(),
      mediaChanged = false;
    Object.keys(chats || {}).forEach(function (charId) {
      var box = chats[charId],
        entry = index.boxes[charId],
        load = state.chatLoad.get(charId);
      // A box for a character whose stored conversations were never read is not this page's to write.
      if (entry && !load) {
        console.error('对话「' + charId + '」尚未读取，未写入内存里的对话盒');
        return;
      }
      // An undefined box has nothing to store and is not a deletion either: what is stored stays.
      if (box === undefined) {
        console.error('对话「' + charId + '」的对话盒为空值，未写入');
        return;
      }
      if (!splittable(box)) {
        var wholeHash = 'whole:' + hashValue(box);
        if (entry && entry.whole && state.boxHashes.get(charId) === wholeHash) {
          held.set(charId, 'whole');
          return;
        }
        if (entry && !entry.whole)
          entry.sessions.forEach(function (sid) {
            deletes.push(sessionKey(charId, sid));
          });
        writes.push({ charId: charId, box: box, hash: wholeHash });
        next.boxes[charId] = { whole: true, media: null, runtime: wholeBoxHasRuntime(box) };
        held.set(charId, 'whole');
        boxHashes.set(charId, wholeHash);
        mediaChanged = true;
        return;
      }
      // `entry` is split wherever `wasWhole` is false.
      var wasWhole = !!(entry && entry.whole),
        storedOrder = entry && !wasWhole ? /** @type {RepoSplitIndexEntry} */ (entry).sessions : [],
        heldSet = load instanceof Set ? load : new Set(),
        memoryIds = box.sessions.map(function (session) {
          return session.id;
        }),
        present = new Set(memoryIds),
        fields = boxFields(box),
        fieldsHash = hashValue(fields),
        order = mergedOrder(storedOrder, heldSet, memoryIds),
        /** @type {RepoSplitIndexEntry} */
        nextEntry = {
          fields: fields,
          sessions: order,
          media: Object.assign({}, entry && !wasWhole ? /** @type {RepoSplitIndexEntry} */ (entry).media : {}),
          runtime: (entry && !wasWhole && Array.isArray(entry.runtime) ? entry.runtime : []).slice(),
        },
        changed = wasWhole || !entry || fieldsHash !== state.boxHashes.get(charId) || !sameList(order, storedOrder);
      if (wasWhole) deletes.push(boxKey(charId));
      storedOrder.forEach(function (sid) {
        if (heldSet.has(sid) && !present.has(sid)) {
          deletes.push(sessionKey(charId, sid));
          if (Object.keys(nextEntry.media[sid] || {}).length) mediaChanged = true;
          delete nextEntry.media[sid];
          nextEntry.runtime = nextEntry.runtime.filter(function (id) {
            return id !== sid;
          });
          changed = true;
        }
      });
      var pending = state.runtimeResets.get(charId);
      box.sessions.forEach(function (session) {
        if (!heldSet.has(session.id) && storedOrder.indexOf(session.id) >= 0) {
          console.error('会话「' + session.id + '」尚未读取，未写入内存里的同名会话');
          return;
        }
        var hash = hashValue(session),
          known = state.sessionHashes.get(hashKey(charId, session.id));
        if (!wasWhole && heldSet.has(session.id) && known === hash) return;
        writes.push({ charId: charId, sid: session.id, session: session, hash: hash });
        changed = true;
      });
      if (pending)
        pending.forEach(function (sid) {
          if (!heldSet.has(sid) && storedOrder.indexOf(sid) >= 0) {
            resets.push([charId, sid]);
            nextEntry.runtime = nextEntry.runtime.filter(function (id) {
              return id !== sid;
            });
            changed = true;
          }
        });
      if (!changed) {
        held.set(charId, heldSet);
        return;
      }
      next.boxes[charId] = nextEntry;
      held.set(
        charId,
        new Set(
          memoryIds.filter(function (sid) {
            return heldSet.has(sid) || storedOrder.indexOf(sid) < 0;
          })
        )
      );
      boxHashes.set(charId, fieldsHash);
    });
    // A held box that is gone was deleted by the page: every stored record of it goes, read or not.
    state.chatLoad.forEach(function (_, charId) {
      if (Object.prototype.hasOwnProperty.call(chats || {}, charId)) return;
      var entry = index.boxes[charId];
      if (!entry) return;
      if (liveCharIds && liveCharIds.has(charId)) {
        console.error('角色仍存在但内存缺少其已读对话，已保留存储并改为重新读取', charId);
        released.push(charId);
        return;
      }
      if (entry.whole) deletes.push(boxKey(charId));
      else
        entry.sessions.forEach(function (sid) {
          deletes.push(sessionKey(charId, sid));
        });
      if (entry.whole ? Object.keys(entry.media || {}).length : Object.values(entry.media || {}).some(function (refs) {
        return Object.keys(refs || {}).length;
      }))
        mediaChanged = true;
      delete next.boxes[charId];
    });
    // Unheld boxes with a pending runtime reset are stripped as well.
    state.runtimeResets.forEach(function (sids, charId) {
      if (Object.prototype.hasOwnProperty.call(chats || {}, charId)) return;
      var entry = next.boxes[charId];
      if (!entry || state.chatLoad.has(charId)) return;
      if (entry.whole) {
        if (entry.runtime) {
          resets.push([charId, null]);
          next.boxes[charId] = Object.assign({}, entry, { runtime: false });
        }
        return;
      }
      var stripped = entry.runtime.filter(function (sid) {
        if (!sids.has(sid)) return true;
        resets.push([charId, sid]);
        return false;
      });
      if (stripped.length !== entry.runtime.length) next.boxes[charId] = Object.assign({}, entry, { runtime: stripped });
    });
    return {
      index: next,
      writes: writes,
      deletes: deletes,
      resets: resets,
      held: held,
      released: released,
      boxHashes: boxHashes,
      mediaChanged: mediaChanged,
    };
  }

  // Puts the planned records within `tx`; `detached` holds each write's stored value in plan order.
  // Media maps of written sessions come from their stored value. Returns whether any media map changed.
  /** @type {RepoChatsModule['applySave']} */
  async function applySave(tx, plan, detached) {
    var store = tx.objectStore('sessions'),
      mediaChanged = plan.mediaChanged;
    plan.writes.forEach(function (write, i) {
      var value = detached[i],
        entry = plan.index.boxes[write.charId];
      if (write.box !== undefined) {
        entry.media = wholeBoxMedia(value);
        store.put(value, boxKey(write.charId));
        mediaChanged = true;
        return;
      }
      // A session write belongs to a split box.
      var refs = media.sessionMediaRefs(value);
      if (hashValue(refs) !== hashValue(/** @type {RepoSplitIndexEntry} */ (entry).media[write.sid] || {}))
        mediaChanged = true;
      /** @type {RepoSplitIndexEntry} */ (entry).media[write.sid] = refs;
      entry.runtime = /** @type {RepoSplitIndexEntry} */ (entry).runtime.filter(function (sid) {
        return sid !== write.sid;
      });
      if (value && value.worldBookRuntime !== undefined)
        /** @type {RepoSplitIndexEntry} */ (entry).runtime.push(write.sid);
      store.put(value, sessionKey(write.charId, write.sid));
    });
    plan.deletes.forEach(function (key) {
      store.delete(key);
    });
    await Promise.all(
      plan.resets.map(function (pair) {
        var key = pair[1] === null ? boxKey(pair[0]) : sessionKey(pair[0], pair[1]);
        return request(store.get(key)).then(function (value) {
          if (!plainObject(value)) return;
          if (pair[1] === null)
            (Array.isArray(value.sessions) ? value.sessions : []).forEach(function (session) {
              if (plainObject(session)) delete session.worldBookRuntime;
            });
          else delete value.worldBookRuntime;
          store.put(value, key);
        });
      })
    );
    store.put(plan.index, INDEX_KEY);
    return mediaChanged;
  }
  // Forgets that the page holds a stored box, so it counts as unread and is read again on demand.
  /** @type {RepoChatsModule['release']} */
  function release(index, charId) {
    var entry = index && index.boxes[charId];
    state.chatLoad.delete(charId);
    state.boxHashes.delete(charId);
    ((entry && entry.sessions) || []).forEach(function (sid) {
      state.sessionHashes.delete(hashKey(charId, sid));
    });
  }

  // After the transaction committed: what was written is now what the page holds as stored.
  /** @type {RepoChatsModule['commitSave']} */
  function commitSave(plan) {
    plan.writes.forEach(function (write) {
      if (write.box === undefined) state.sessionHashes.set(hashKey(write.charId, write.sid), write.hash);
    });
    plan.boxHashes.forEach(function (hash, charId) {
      state.boxHashes.set(charId, hash);
    });
    state.chatLoad.forEach(function (_, charId) {
      if (!plan.held.has(charId) && !plan.index.boxes[charId]) {
        state.chatLoad.delete(charId);
        state.boxHashes.delete(charId);
      }
    });
    plan.held.forEach(function (held, charId) {
      state.chatLoad.set(charId, held);
    });
    plan.released.forEach(function (charId) {
      release(plan.index, charId);
    });
    plan.resets.forEach(function (pair) {
      var sids = state.runtimeResets.get(pair[0]);
      if (!sids) return;
      if (pair[1] === null) state.runtimeResets.delete(pair[0]);
      else {
        sids.delete(pair[1]);
        if (!sids.size) state.runtimeResets.delete(pair[0]);
      }
    });
    // Resets of sessions that became held are carried by the session write itself.
    state.runtimeResets.forEach(function (sids, charId) {
      var held = state.chatLoad.get(charId);
      if (held === 'whole') state.runtimeResets.delete(charId);
      else if (held instanceof Set) {
        sids.forEach(function (sid) {
          if (/** @type {Set<string>} */ (held).has(sid)) sids.delete(sid);
        });
        if (!sids.size) state.runtimeResets.delete(charId);
      }
    });
  }

  // Marks the stored worldBookRuntime of every unheld session (of `charId`, or of all characters) for
  // removal at the next save. Returns whether any was marked.
  // Marks stored world-book runtime for removal with the next save: of every unheld session, or with
  // `charId` of that character's active session (the one its box opens on).
  /** @type {RepoChatsModule['markRuntimeResets']} */
  function markRuntimeResets(index, charId) {
    var marked = false;
    Object.keys((index && index.boxes) || {}).forEach(function (id) {
      if (charId && id !== String(charId)) return;
      // Only ids of index.boxes get here.
      var entry = /** @type {RepoChatIndex} */ (index).boxes[id],
        held = state.chatLoad.get(id),
        active = charId && !entry.whole ? activeStoredSession(entry) : null;
      if (held === 'whole') return;
      var sids = entry.whole ? (entry.runtime && !held ? [null] : []) : (entry.runtime || []).filter(function (sid) {
        return !(held instanceof Set && held.has(sid)) && (!active || sid === active);
      });
      if (!sids.length) return;
      if (!state.runtimeResets.has(id)) state.runtimeResets.set(id, new Set());
      sids.forEach(function (sid) {
        /** @type {Set<string>} */ (state.runtimeResets.get(id)).add(sid === null ? '' : sid);
      });
      marked = true;
    });
    return marked;
  }

  // What the page holds, in a form a recovery snapshot can carry: charId -> held session ids, or true
  // for a whole box. A snapshot without it was taken when the page held everything.
  /** @type {RepoChatsModule['heldState']} */
  function heldState() {
    /** @type {RepoHeldSnapshot} */
    var out = {};
    state.chatLoad.forEach(function (held, charId) {
      out[charId] = held === 'whole' ? true : Array.from(held);
    });
    return out;
  }
  // Takes over what a recovery snapshot held, so the next save treats its chats as the page's own.
  // Hashes are forgotten: every held session is written again. `complete` holds every stored box.
  /** @type {RepoChatsModule['adoptHeldState']} */
  function adoptHeldState(held, index, chats) {
    if (!index) {
      state.pendingHeld = held;
      return;
    }
    state.chatLoad.clear();
    state.sessionHashes.clear();
    state.boxHashes.clear();
    if (held === 'complete') {
      Object.keys((index && index.boxes) || {}).forEach(function (charId) {
        var entry = index.boxes[charId];
        state.chatLoad.set(charId, entry.whole ? 'whole' : new Set(entry.sessions));
      });
      Object.keys(chats || {}).forEach(function (charId) {
        if (!state.chatLoad.has(charId)) state.chatLoad.set(charId, new Set());
      });
      return;
    }
    Object.keys(held || {}).forEach(function (charId) {
      state.chatLoad.set(charId, held[charId] === true ? 'whole' : new Set((held[charId] || []).map(String)));
    });
  }

  modules.chats = {
    emptyIndex: emptyIndex,
    validIndex: validIndex,
    readIndex: readIndex,
    readBox: readBox,
    readAllBoxes: readAllBoxes,
    markRead: markRead,
    release: release,
    boxStatus: boxStatus,
    planSave: planSave,
    applySave: applySave,
    commitSave: commitSave,
    markRuntimeResets: markRuntimeResets,
    heldState: heldState,
    adoptHeldState: adoptHeldState,
    migrateFromWholeRecord: migrateFromWholeRecord,
  };
})(typeof window !== 'undefined' ? window : globalThis);
