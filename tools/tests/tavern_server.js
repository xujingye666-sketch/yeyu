'use strict';

// The tavern service (docs/TAVERN_SERVICE.md) for tests and development: the same protocol as the app's own, with the
// library in memory. A test's page has it under its own address; `openTavernService` stands it up the way the phone
// does, on ports of its own behind a key.
const http = require('http');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const STORES = ['app_meta', 'characters', 'personas', 'worldbook', 'sessions', 'wheel_schemes', 'risu_modules', 'media', 'vector_cache', 'recycle_bin'];

class TavernError extends Error {
  constructor(status, kind, message) {
    super(message);
    this.status = status;
    this.kind = kind;
  }
}

function pack(heads, bodies) {
  const head = Buffer.from(JSON.stringify(heads)), length = Buffer.alloc(4);
  length.writeUInt32BE(head.length);
  return Buffer.concat([length, head, ...bodies]);
}
function unpack(body) {
  const length = body.length >= 4 ? body.readUInt32BE(0) : -1;
  if (length < 0 || body.length < 4 + length) throw new TavernError(400, 'bad', '数据包不完整');
  const heads = JSON.parse(body.subarray(4, 4 + length).toString('utf8'));
  let at = 4 + length;
  const bodies = heads.map((head) => {
    const bare = head.op === 'delete' && head.size === undefined, size = bare ? 0 : head.size;
    if (typeof head.key !== 'string' || (!bare && (head.op !== 'put' || !['json', 'blob'].includes(head.kind))) ||
      !['undefined', 'string'].includes(typeof head.mime) || !Number.isSafeInteger(size) || size < 0 || size > body.length - at) throw new TavernError(400, 'bad', '不认识的改动');
    at += size;
    return body.subarray(at - size, at);
  });
  if (at !== body.length) throw new TavernError(400, 'bad', '数据包长度对不上');
  return { heads, bodies };
}

class Library {
  constructor() {
    this.stores = new Map(STORES.map((name) => [name, new Map()]));
  }
  store(name) {
    const store = this.stores.get(name);
    if (!store) throw new TavernError(400, 'bad', '没有这个分组：' + name);
    return store;
  }
  keys(name) {
    return Array.from(this.store(name).keys()).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  }
  read(asked) {
    const bodies = [];
    const record = (store, key) => {
      const row = store.get(key);
      if (!row) return { kind: 'none' };
      bodies.push(row.bytes);
      return { kind: row.kind, mime: row.mime, size: row.bytes.length };
    };
    const heads = asked.map((one) => {
      const store = this.store(one.store);
      if (one.keys) return { keys: this.keys(one.store) };
      if (one.count) return { count: store.size };
      if (one.prefix === undefined) return record(store, one.key);
      return { rows: this.keys(one.store).filter((key) => key.startsWith(one.prefix)).map((key) => ({ key, ...record(store, key) })) };
    });
    return pack(heads, bodies);
  }
  commit(body) {
    const { heads, bodies } = unpack(body);
    heads.forEach((change) => this.store(change.store));
    heads.forEach((change, index) => {
      if (change.op === 'delete') this.store(change.store).delete(change.key);
      else this.store(change.store).set(change.key, { kind: change.kind, mime: change.mime, bytes: Buffer.from(bodies[index]) });
    });
  }
}

async function bodyOf(request) {
  const parts = [];
  for await (const part of request) parts.push(part);
  return Buffer.concat(parts);
}
function answerError(response, error) {
  if (response.headersSent) return response.destroy();
  response.writeHead(error.status || 500, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify({ error: error.kind || 'io', message: error.message }));
}

// True when the request was one for the library.
async function serveLibrary(library, request, response, seat) {
  const path = String(request.url).split('?')[0];
  if (request.method !== 'POST' || !path.startsWith('/library/')) return false;
  try {
    const body = await bodyOf(request);
    if (path === '/library/read') {
      response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(library.read(JSON.parse(body.toString('utf8'))));
    } else if (path === '/library/commit') {
      if (seat && request.headers['x-yeyu-seat'] !== seat()) throw new TavernError(409, 'seat', '夜欲已经在别处打开');
      library.commit(body);
      response.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
    } else throw new TavernError(404, 'bad', '没有这个入口');
  } catch (error) {
    answerError(response, error);
  }
  return true;
}

const HELD_BACK = new Set(['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'set-cookie', 'keep-alive']);
const base64url = (text) => Buffer.from(text).toString('base64url');

const CREDENTIALS = ['authorization', 'proxy-authorization', 'cookie', 'x-api-key', 'x-goog-api-key', 'api-key'];
async function follow(asked, options, ownPorts) {
  for (let url = asked.url, hops = 0; ; hops++) {
    const target = new URL(url);
    if (!/^https?:$/.test(target.protocol)) throw new TavernError(400, 'bad', '只能连 http 与 https');
    if (/^(localhost|127\.|0\.0\.0\.0|\[::1?\])/.test(target.hostname) && ownPorts().includes(target.port))
      throw new TavernError(400, 'bad', '不能连服务自己');
    const answer = await fetch(url, { ...options, redirect: 'manual' }), to = answer.headers.get('location');
    if (![301, 302, 303, 307, 308].includes(answer.status) || !to || asked.redirect === 'manual') return answer;
    if (asked.redirect === 'error' || hops >= 20) throw new Error('重定向次数过多');
    const next = new URL(to, url);
    if (next.origin !== target.origin) CREDENTIALS.forEach((name) => options.headers.delete(name));
    if ((answer.status === 303 && options.method !== 'HEAD') || (answer.status < 303 && options.method === 'POST')) {
      options = { ...options, method: 'GET', body: undefined };
      ['content-type', 'content-language', 'content-location'].forEach((name) => options.headers.delete(name));
    }
    url = next.href;
  }
}

async function serveRelay(request, response, ownPorts) {
  let asked;
  const stop = new AbortController();
  response.on('close', () => stop.abort());
  try {
    asked = JSON.parse(Buffer.from(String(request.headers['x-yeyu-request'] || ''), 'base64url').toString('utf8'));
    const body = await bodyOf(request), bare = /^(GET|HEAD)$/.test(asked.method);
    const answer = await follow(asked, {
      method: asked.method,
      headers: new Headers([...asked.headers, ['user-agent', String(request.headers['user-agent'] || '')]]),
      body: bare ? undefined : body,
      signal: stop.signal,
    }, ownPorts);
    const headers = Array.from(answer.headers).filter(([name]) => !HELD_BACK.has(name));
    response.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Yeyu-Response': base64url(JSON.stringify({ status: answer.status, statusText: answer.statusText, url: answer.url, headers })),
    });
    response.flushHeaders();
    if (answer.body) await pipeline(Readable.fromWeb(answer.body), response);
    else response.end();
  } catch (error) {
    const code = String((error.cause && error.cause.code) || '');
    const kind = error.kind || (code === 'ENOTFOUND' ? 'dns' : code.startsWith('ECONN') ? 'connect' : /CERT|SSL|TLS/.test(code) ? 'tls' : 'io');
    if (!stop.signal.aborted) answerError(response, new TavernError(error.status || 502, kind, error.message));
  }
}

// The service on ports of its own, as the app stands it up. `page` is the only origin it answers.
async function openTavernService({ page, library = new Library(), relays = 2 } = {}) {
  const key = crypto.randomBytes(24).toString('base64url');
  let seat = '';
  const guarded = (serve) => http.createServer((request, response) => {
    if (request.headers.origin !== page || request.headers.host !== '127.0.0.1:' + request.socket.localPort)
      return response.writeHead(403).end();
    response.setHeader('Access-Control-Allow-Origin', page);
    response.setHeader('Access-Control-Expose-Headers', 'X-Yeyu-Response');
    if (request.method === 'OPTIONS') {
      return response.writeHead(204, {
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'X-Yeyu-Key, X-Yeyu-Seat, X-Yeyu-Request, Content-Type',
        'Access-Control-Allow-Private-Network': 'true',
        'Access-Control-Max-Age': '7200',
      }).end();
    }
    if (request.headers['x-yeyu-key'] !== key) return response.writeHead(403).end();
    return serve(request, response);
  });
  // source.js loads this file, so its helper is looked up only when a service is stood up.
  const { listenOnBrowserSafePort } = require('./source');
  const listen = async (server) => 'http://127.0.0.1:' + (await listenOnBrowserSafePort(server));
  const shelf = guarded((request, response) => serveLibrary(library, request, response, () => seat));
  const ownPorts = () => [shelf, ...lines].map((server) => String(server.address().port));
  const lines = Array.from({ length: relays }, () => guarded((request, response) => serveRelay(request, response, ownPorts)));
  const access = { library: await listen(shelf), relay: await Promise.all(lines.map(listen)), key };
  return {
    library,
    // What the service writes into a page it hands out; the page before it loses its seat.
    admit() {
      seat = crypto.randomBytes(9).toString('base64url');
      return { ...access, seat };
    },
    close: () => Promise.all([shelf, ...lines].map((server) => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    })),
  };
}

module.exports = { Library, serveLibrary, openTavernService, pack, unpack, STORES };
