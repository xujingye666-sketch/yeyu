// The page's side of the tavern service (docs/TAVERN_SERVICE.md): it keeps the library and reaches the network for the page.
/**
 * What the service writes into the page it hands out. Without it (development, tests) the library sits under
 * the page's own address and requests go out from the browser itself.
 * @typedef {{library: string, relay: string[], key: string, seat: string}} TavernAccess
 */
/** @typedef {{store: string, key: string}} TavernReadOne */
/** @typedef {{store: string, prefix: string}} TavernReadPrefix */
/** @typedef {{store: string, keys: true}} TavernReadKeys */
/** @typedef {{store: string, count: true}} TavernReadCount */
/** @typedef {TavernReadOne | TavernReadPrefix | TavernReadKeys | TavernReadCount} TavernRead */
/**
 * A change of the library. A JSON value comes as its text, made when the change was asked for.
 * @typedef {{op: 'put', store: string, key: string, json: string} | {op: 'put', store: string, key: string, blob: Blob} | {op: 'delete', store: string, key: string}} TavernChange
 */
/** @typedef {{kind: 'json' | 'blob' | 'none', key?: string, mime?: string, size?: number}} TavernRecordHead */
/** @typedef {TavernRecordHead & {rows?: TavernRecordHead[], keys?: string[], count?: number}} TavernReadHead */
/** @typedef {(start: number, end: number, mime?: string) => Blob} TavernSlice */
/**
 * @typedef {Object} TavernLibrary
 * @property {(reads: TavernRead[]) => Promise<unknown[]>} read  One value a record, [key, value] pairs a prefix, a list
 *   of keys or a number; everything read is of one moment. A record that is not there is undefined.
 * @property {(changes: TavernChange[]) => Promise<void>} commit  Keeps all of the changes, or none.
 */
/** @typedef {{library: TavernLibrary}} TavernApi */
(function (g) {
  'use strict';
  /** @type {TavernAccess | null} */
  var access = g.__tavern || null;
  try {
    delete g.__tavern;
  } catch {
    g.__tavern = undefined;
  }
  // Kept from before any script could put its own in the page's place: the library must not depend on one.
  var browserFetch = g.fetch.bind(g),
    turn = 0;

  /** @param {string} text */
  function toBase64Url(text) {
    var bytes = new TextEncoder().encode(text),
      raw = '';
    bytes.forEach(function (byte) {
      raw += String.fromCharCode(byte);
    });
    return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  /** @param {string} text */
  function fromBase64Url(text) {
    var raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(
      Uint8Array.from(raw, function (char) {
        return char.charCodeAt(0);
      })
    );
  }
  // What the service says went wrong, as an error whose name its callers can go by.
  /** @param {Response} response */
  async function refusal(response) {
    /** @type {{error?: string, message?: string}} */
    var said = {};
    try {
      said = await response.json();
    } catch {
      // No explanation came along: the status has to do.
    }
    var error = new Error(said.message || '夜欲的本机服务没有正常应答（' + response.status + '）');
    error.name = { full: 'QuotaExceededError', seat: 'TavernSeatError' }[said.error || ''] || 'TavernError';
    if (said.error === 'seat') g.dispatchEvent(new Event('tavern-seat-taken'));
    return error;
  }

  // A pack: four bytes with the length of a JSON head, the head, then the bytes of everything in it that has a size.
  /** @param {TavernChange[]} changes */
  function pack(changes) {
    /** @type {Blob[]} */
    var bodies = [];
    var head = changes.map(function (change) {
      if (change.op === 'delete') return change;
      var json = 'json' in change,
        body = 'json' in change ? new Blob([change.json]) : change.blob;
      bodies.push(body);
      return {
        op: 'put',
        store: change.store,
        key: change.key,
        kind: json ? 'json' : 'blob',
        mime: json ? '' : body.type,
        size: body.size,
      };
    });
    var text = new TextEncoder().encode(JSON.stringify(head)),
      length = new DataView(new ArrayBuffer(4));
    length.setUint32(0, text.length);
    return new Blob([/** @type {BlobPart} */ (length.buffer), text, ...bodies]);
  }
  /** @param {TavernRecordHead} head @param {Blob} bytes */
  async function recordValue(head, bytes) {
    return head.kind === 'json' ? JSON.parse(await bytes.text()) : bytes;
  }
  /** @param {Blob} body */
  async function unpack(body) {
    var length = new DataView(await body.slice(0, 4).arrayBuffer()).getUint32(0),
      at = 4 + length,
      /** @type {TavernReadHead[]} */
      heads = JSON.parse(await body.slice(4, at).text());
    /** @param {TavernRecordHead} head */
    function next(head) {
      if (head.kind === 'none') return undefined;
      var start = at;
      at += Number(head.size) || 0;
      return recordValue(head, body.slice(start, at, head.mime || ''));
    }
    return Promise.all(
      heads.map(function (head) {
        if (head.keys) return head.keys;
        if (head.count !== undefined) return head.count;
        if (!head.rows) return next(head);
        return Promise.all(
          head.rows.map(async function (row) {
            return [row.key, await next(row)];
          })
        );
      })
    );
  }
  /** @param {string} path @param {BodyInit} body */
  async function ask(path, body) {
    /** @type {Response} */
    var response;
    try {
      response = await browserFetch((access ? access.library : '') + '/library/' + path, {
        method: 'POST',
        headers: access ? { 'X-Yeyu-Key': access.key, 'X-Yeyu-Seat': access.seat } : {},
        body: body,
      });
    } catch (error) {
      throw new Error('夜欲的本机服务没有应答，请重新打开应用', { cause: error });
    }
    if (!response.ok) throw await refusal(response);
    return response;
  }
  /** @type {TavernLibrary} */
  var library = {
    read: async function (reads) {
      return unpack(await (await ask('read', JSON.stringify(reads))).blob());
    },
    commit: async function (changes) {
      await ask('commit', pack(changes));
    },
  };

  // A web page may not read what other sites answer, so the service makes the request and hands the answer on as it
  // comes in. The page's own fetch is this one, for the app and for whatever a card script wraps around it; inside a
  // card's frame fetch stays the browser's, as in SillyTavern.
  /** @param {TavernAccess} given @param {Request} request */
  async function relay(given, request) {
    var sent = {
        url: request.url,
        method: request.method,
        headers: Array.from(request.headers),
        redirect: request.redirect,
      },
      body = /^(?:GET|HEAD)$/.test(request.method) ? null : await request.blob();
    // The browser keeps at most six connections to one address, and a long reply holds its own to the end.
    var address = given.relay[turn++ % given.relay.length];
    var response = await browserFetch(address + '/relay', {
      method: 'POST',
      headers: { 'X-Yeyu-Key': given.key, 'X-Yeyu-Request': toBase64Url(JSON.stringify(sent)) },
      body: body,
      signal: request.signal,
    });
    // As fetch does, a request that got no answer fails with a TypeError.
    if (!response.ok) throw new TypeError((await refusal(response)).message);
    /** @type {{status: number, statusText: string, url: string, headers: [string, string][]}} */
    var head = JSON.parse(fromBase64Url(response.headers.get('X-Yeyu-Response') || '')),
      empty = [101, 204, 205, 304].includes(head.status);
    var answer = new Response(empty ? null : response.body, {
      status: head.status,
      statusText: head.statusText,
      headers: head.headers,
    });
    Object.defineProperty(answer, 'url', { value: head.url });
    return answer;
  }
  /** @param {TavernAccess} given @returns {typeof fetch} */
  function tavernFetch(given) {
    return async function fetch(input, init) {
      var request = new Request(input, init);
      if (!/^https?:/i.test(request.url)) return browserFetch(input, init);
      if (new URL(request.url).origin !== g.location.origin) return relay(given, request);
      var own = await browserFetch(request.clone());
      if (own.status !== 404) return own;
      // The page has the address of the port without listening on it, so a model service of the phone may be there.
      return relay(given, request).catch(function (error) {
        if (request.signal.aborted) throw error;
        return own;
      });
    };
  }
  if (access && access.relay.length) g.fetch = tavernFetch(access);
  g.YeyuTavern = { library: library };
})(typeof window !== 'undefined' ? window : globalThis);
