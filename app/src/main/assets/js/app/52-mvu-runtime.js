// ===== MVU state ownership: card bundle or local Zod replay fallback =====
// Behavioral baseline: MagVarUpdate beta@0a730cd4 and its message/swipe-bound state model.
// A bundle and a Zod registration may coexist as card scripts, but only the bundle writes state.
var MVU_STATE_VERSION = 1,
  MVU_SCHEMA_IMPORT_RE =
    /^\s*import\s+[^\r\n]*?\s+from\s+(['"])(https:\/\/testingcf\.jsdelivr\.net\/gh\/StageDog\/tavern_resource\/dist\/util\/mvu_zod\.js)\1\s*;?\s*$/gm,
  MVU_REMOTE_IMPORT_RE = /\bimport\s*(?:\(\s*)?(?:[^'"\r\n;]*?\s+from\s*)?(['"])(https?:\/\/[^'"]+)\1\s*\)?/gim,
  MVU_ZOD_CALL_RE = /\bregisterMvuSchema\s*\(/,
  _mvuWorkers = Object.create(null),
  _mvuWorkerSeq = 0,
  _mvuRuntime = Object.create(null),
  // A preview's runtime state, kept on the cloned session it was built for.
  _mvuPreviewRuntime = new WeakMap(),
  _mvuRuns = Object.create(null);

function mvuHash(value) {
  var text = String(value == null ? '' : value),
    hash = 2166136261;
  for (var i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
function mvuScriptRows(char) {
  if (isRisuCharacter(char)) return [];
  return cardScriptTavernHelperRows(char).filter(function (row) {
    return row.enabled;
  });
}
function mvuRemoteImportAddresses(source) {
  var rows = [],
    text = String(source || ''),
    masked = mvuTypescriptCodeMask(text),
    match;
  MVU_REMOTE_IMPORT_RE.lastIndex = 0;
  while ((match = MVU_REMOTE_IMPORT_RE.exec(text))) {
    if (masked.slice(match.index, match.index + 6) !== 'import') continue;
    var address = String(match[2] || '');
    if (address && rows.indexOf(address) < 0) rows.push(address);
  }
  return rows;
}
function mvuBundleAddress(address) {
  try {
    var path = new URL(String(address || '')).pathname;
    return (
      /\/MagicalAstrogy\/MagVarUpdate(?:@[^/]+)?\/(?:artifact|dist)\/bundle(?:\.min)?\.js$/i.test(path) ||
      /\/NLKASHEI\/MVU-offline(?:@[^/]+)?\/mvu_bundle_full(?:\.min)?\.js$/i.test(path)
    );
  } catch {
    return false;
  }
}
// Every MVU macro asks who owns the state, and reading that off a source scans it several times over, so the
// answer is kept per source text.
var _mvuScriptTraits = new Map();
function mvuScriptTraits(content) {
  var traits = _mvuScriptTraits.get(content);
  if (!traits) {
    traits = {
      bundle: mvuRemoteImportAddresses(content).some(mvuBundleAddress),
      schema: mvuHasSchemaRegistration(content),
      hash: '',
    };
    if (_mvuScriptTraits.size >= 256) _mvuScriptTraits.clear();
    _mvuScriptTraits.set(content, traits);
  }
  return traits;
}
function mvuScriptHash(content) {
  var traits = mvuScriptTraits(content);
  return traits.hash || (traits.hash = mvuHash(content));
}
// Both script sets and the owner from one pass over the card's script library.
function mvuScriptSets(char) {
  var rows = mvuScriptRows(char),
    bundle = rows.filter(function (row) {
      return mvuScriptTraits(row.content).bundle;
    }),
    declared = rows.filter(function (row) {
      return mvuScriptTraits(row.content).schema;
    });
  return {
    bundle: bundle,
    declared: declared,
    owner: bundle.length || mvuBroughtByScript(char) ? 'bundle' : declared.length ? 'local' : '',
  };
}
// A bundle need not show in the card's text, which may be packed: the script that put Mvu on the page has it.
function mvuBroughtByScript(char) {
  var live = _cardScriptLibraryLive,
    frame = live && char && live.charId === char.id && live.frame && live.frame.contentWindow;
  return !!(frame && frame.__yeyuPublished && window.Mvu && frame.__yeyuPublished('Mvu'));
}
function mvuBundleScripts(char) {
  return mvuScriptSets(char).bundle;
}
function mvuDeclaredSchemaScripts(char) {
  return mvuScriptSets(char).declared;
}
// A card-owned bundle is the real host API consumer. Only a schema card without any bundle falls
// back to the local replay engine, so the two implementations can never write the same state.
function mvuSchemaScripts(char) {
  var sets = mvuScriptSets(char);
  return sets.owner === 'local' ? sets.declared : [];
}
function mvuProtocolScripts(char) {
  return mvuSchemaScripts(char);
}
function mvuRuntimeOwner(char) {
  return mvuScriptSets(char).owner;
}
function mvuSchemaScriptSignature(char) {
  var sets = mvuScriptSets(char);
  return (
    sets.owner +
    ':' +
    sets.bundle
      .concat(sets.declared)
      .map(function (row) {
        return row.id + ':' + mvuScriptHash(row.content);
      })
      .join('|')
  );
}
function mvuHasSchema(char) {
  return mvuRuntimeOwner(char) !== '';
}
function mvuEnabled(char) {
  return !!(char && mvuHasSchema(char) && char.scriptsEnabled !== false);
}
function mvuCanRun(char) {
  return mvuEnabled(char) && mvuRuntimeOwner(char) === 'local';
}
function mvuSchemaSourceCompiles(source) {
  try {
    var probe = String(source || '')
      .replace(/\bimport\s+(?:(?:[^'"\r\n;]+?\s+from\s+)?(['"])[^'"\r\n]+\1)\s*;?/gm, '')
      .replace(/^\s*export\s+default\s+/gm, '')
      .replace(/^\s*export\s+(?=(?:const|let|var|function|class|async\s+function)\b)/gm, '')
      .replace(/^\s*export\s*\{[^}]*\}\s*;?\s*$/gm, '');
    if (/^\s*(?:import|export)\b/m.test(probe)) return false;
    new Function(
      'registerMvuSchema',
      'z',
      '_',
      '$',
      'fetch',
      'XMLHttpRequest',
      'WebSocket',
      'EventSource',
      'importScripts',
      'postMessage',
      'close',
      'self',
      'globalThis',
      'window',
      'document',
      'AndroidBridge',
      '"use strict";\n' + probe + '\n'
    );
    return true;
  } catch (error) {
    if (error && error.name === 'SyntaxError') return false;
    throw error;
  }
}
// Type erasure only edits lexical code. Quoted text, templates, comments, and regex literals stay byte-for-byte intact.
function mvuTypescriptCodeMask(source) {
  var text = String(source || ''),
    masked = text.split(''),
    templates = [];
  function blank(start, end) {
    for (var at = start; at < end; at++) if (masked[at] !== '\r' && masked[at] !== '\n') masked[at] = ' ';
  }
  function regexCanStart(index) {
    var at = index - 1;
    while (at >= 0 && /\s/.test(text[at])) at--;
    if (at < 0) return true;
    var previous = text[at];
    if (/[([{=,:;!?&|+\-*%^~<>]/.test(previous)) return true;
    if (!/[A-Za-z_$]/.test(previous)) return false;
    var end = at + 1;
    while (at >= 0 && /[\w$]/.test(text[at])) at--;
    return /^(?:return|case|throw|else|do|typeof|instanceof|in|of|yield|await|void|delete)$/.test(
      text.slice(at + 1, end)
    );
  }
  function templateEnd(start) {
    for (var end = start + 1; end < text.length; end++) {
      if (text[end] === '\\') {
        end++;
        continue;
      }
      if (text[end] === '`') {
        blank(start, end + 1);
        return end;
      }
      if (text[end] === '$' && text[end + 1] === '{') {
        blank(start, end + 2);
        templates.push(0);
        return end + 1;
      }
    }
    blank(start, text.length);
    return text.length;
  }
  // Inside a template substitution, braces only nest until the `}` that resumes the template text,
  // whose end is returned; -1 means the brace changed nothing else.
  function substitutionBraceEnd(index, char) {
    if (templates.length && char === '{') templates[templates.length - 1]++;
    if (!templates.length || char !== '}') return -1;
    if (templates[templates.length - 1] > 0) {
      templates[templates.length - 1]--;
      return -1;
    }
    templates.pop();
    return templateEnd(index);
  }
  // An unterminated quote stops at the line end; a trailing backslash may step one past the text.
  function quotedEnd(index, quote) {
    var end = index + 1;
    for (; end < text.length; end++) {
      if (text[end] === '\\') {
        end++;
        continue;
      }
      if (text[end] === quote) {
        end++;
        break;
      }
      if (text[end] === '\r' || text[end] === '\n') break;
    }
    return end;
  }
  function lineCommentEnd(index) {
    var line = index + 2;
    while (line < text.length && text[line] !== '\r' && text[line] !== '\n') line++;
    return line;
  }
  function blockCommentEnd(index) {
    var block = text.indexOf('*/', index + 2);
    return block < 0 ? text.length : block + 2;
  }
  // A slash with no closing slash before an unescaped line break is division, not a regex literal: -1.
  function regexEnd(index) {
    var cursor = index + 1,
      inClass = false;
    for (; cursor < text.length; cursor++) {
      if (text[cursor] === '\\') {
        cursor++;
        continue;
      }
      if (text[cursor] === '[') inClass = true;
      else if (text[cursor] === ']') inClass = false;
      else if (text[cursor] === '/' && !inClass) {
        cursor++;
        while (cursor < text.length && /[A-Za-z]/.test(text[cursor])) cursor++;
        return cursor;
      } else if (text[cursor] === '\r' || text[cursor] === '\n') break;
    }
    return -1;
  }
  // The exclusive end of the quoted text, comment or regex literal starting at `index`, or -1 for code.
  function literalEnd(index, char, next) {
    if (char === '"' || char === "'") return quotedEnd(index, char);
    if (char !== '/') return -1;
    if (next === '/') return lineCommentEnd(index);
    if (next === '*') return blockCommentEnd(index);
    if (next !== '=' && regexCanStart(index)) return regexEnd(index);
    return -1;
  }
  for (var index = 0; index < text.length; index++) {
    var char = text[index],
      next = text[index + 1];
    if (char === '`') {
      index = templateEnd(index);
      continue;
    }
    var resumed = substitutionBraceEnd(index, char);
    if (resumed >= 0) {
      index = resumed;
      continue;
    }
    var end = literalEnd(index, char, next);
    if (end < 0) continue;
    blank(index, end);
    index = end - 1;
  }
  return masked.join('');
}
function mvuHasSchemaRegistration(source) {
  return MVU_ZOD_CALL_RE.test(mvuTypescriptCodeMask(source));
}
function mvuEraseTypescriptTypeImports(source) {
  var text = String(source || ''),
    masked = mvuTypescriptCodeMask(text),
    pattern = /^\s*import\s+type\b[^\r\n]*(?:\r?\n|$)/gm,
    ranges = [],
    match;
  while ((match = pattern.exec(masked))) ranges.push([match.index, match.index + match[0].length]);
  for (var index = ranges.length - 1; index >= 0; index--)
    text = text.slice(0, ranges[index][0]) + text.slice(ranges[index][1]);
  return text;
}
function mvuEraseTypescriptParameters(source) {
  var text = String(source || ''),
    masked = mvuTypescriptCodeMask(text),
    ranges = [],
    containers = [/(\()([^()\r\n]*)(\)\s*=>)/g, /(\bfunction(?:\s+[A-Za-z_$][\w$]*)?\s*\()([^()\r\n]*)(\))/g];
  containers.forEach(function (container) {
    var match;
    container.lastIndex = 0;
    while ((match = container.exec(masked))) {
      var start = match.index + match[1].length,
        inside = match[2],
        parameter = /(^|,)(\s*[A-Za-z_$][\w$]*\s*):\s*[A-Za-z_$][\w$]*(?:\s*<[^>\r\n]+>)?(?:\s*\[\])?(?=\s*(?:,|$|=))/g,
        item;
      while ((item = parameter.exec(inside)))
        ranges.push([start + item.index + item[1].length + item[2].length, start + item.index + item[0].length]);
    }
  });
  ranges.sort(function (left, right) {
    return right[0] - left[0];
  });
  for (var index = 0; index < ranges.length; index++)
    text = text.slice(0, ranges[index][0]) + text.slice(ranges[index][1]);
  return text;
}
function mvuEraseTypescriptAssertions(source) {
  var text = String(source || ''),
    masked = mvuTypescriptCodeMask(text),
    pattern = /\s+as\s+[A-Za-z_$][\w$]*(?:\s*<[^;=\r\n{}]+>)?(?=\s*[,;\r\n})])/g,
    ranges = [],
    match;
  while ((match = pattern.exec(masked))) {
    var statementStart = masked.lastIndexOf(';', match.index - 1) + 1,
      prefix = masked.slice(statementStart, match.index);
    if (/^\s*(?:import|export)\b/.test(prefix)) continue;
    ranges.push([match.index, match.index + match[0].length]);
  }
  for (var index = ranges.length - 1; index >= 0; index--)
    text = text.slice(0, ranges[index][0]) + text.slice(ranges[index][1]);
  return text;
}
function mvuEraseSupportedTypescript(source) {
  var text = String(source || '');
  if (!/^\s*import\s+type\b/m.test(mvuTypescriptCodeMask(text)) && mvuSchemaSourceCompiles(text)) return text;
  var erased = mvuEraseTypescriptTypeImports(text);
  erased = mvuEraseTypescriptParameters(erased);
  erased = mvuEraseTypescriptAssertions(erased);
  return erased !== text && mvuSchemaSourceCompiles(erased) ? erased : text;
}
function mvuResidentScriptSource(char, row) {
  var source = String((row && row.content) || '');
  return mvuRuntimeOwner(char) === 'bundle' && mvuScriptTraits(source).schema
    ? mvuEraseSupportedTypescript(source)
    : source;
}
function mvuPrepareSchemaSource(char) {
  var scripts = mvuSchemaScripts(char);
  if (scripts.length !== 1)
    throw new Error(scripts.length ? '当前卡片声明了多个 MVU 结构脚本' : '没有找到 MVU 结构脚本');
  var source = scripts[0].content,
    masked = mvuTypescriptCodeMask(source),
    matched = 0;
  source = source.replace(MVU_SCHEMA_IMPORT_RE, function (statement, quote, address, offset) {
    var start = offset + statement.indexOf('import');
    if (masked.slice(start, start + 6) !== 'import') return statement;
    matched++;
    return '';
  });
  if (!matched) throw new Error('MVU 结构脚本没有使用受支持的本地映射入口');
  if (/\bimport\b/.test(mvuTypescriptCodeMask(source))) throw new Error('MVU 结构脚本还依赖其他远程模块');
  source = source
    .replace(/^\s*export\s+(?=(?:const|let|var|function|class|async\s+function)\b)/gm, '')
    .replace(/^\s*export\s*\{[^}]*\}\s*;?\s*$/gm, '');
  if (/^\s*export\b/m.test(source)) throw new Error('MVU 结构脚本包含不支持的模块导出');
  source = mvuEraseSupportedTypescript(source);
  return { source: source, signature: mvuHash(scripts[0].content) };
}
function mvuWorkerKey(char) {
  return String((char && char.id) || '');
}
function mvuSandboxWorker(source) {
  if (typeof document === 'undefined' || !document.body || typeof mvuSandboxFrameBody !== 'function')
    throw new Error('MVU 隔离运行区不可用');
  var frame = document.createElement('iframe'),
    token = 'mvu_' + ++_mvuWorkerSeq + '_' + mvuHash(Date.now() + ':' + Math.random()),
    ready = false,
    queue = [],
    closed = false,
    proxy = { onmessage: null, onerror: null, onmessageerror: null };
  frame.hidden = true;
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.srcdoc =
    "<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' data:; worker-src data:; child-src data:; connect-src 'none'; img-src 'none'; media-src 'none'; object-src 'none'\"><script>(" +
    mvuSandboxFrameBody.toString() +
    ')();<\/script>';
  function send(message) {
    if (closed) return;
    if (!ready) {
      queue.push(message);
      return;
    }
    frame.contentWindow.postMessage(message, '*');
  }
  function receive(event) {
    if (closed || event.source !== frame.contentWindow) return;
    var message = event.data || {};
    if (String(message.token || '') !== token) return;
    if (message.kind === 'message' && typeof proxy.onmessage === 'function') proxy.onmessage({ data: message.payload });
    else if (message.kind === 'error' && typeof proxy.onerror === 'function')
      proxy.onerror({ message: String(message.message || 'MVU Worker 异常') });
    else if (message.kind === 'messageerror' && typeof proxy.onmessageerror === 'function') proxy.onmessageerror();
  }
  window.addEventListener('message', receive);
  frame.onload = function () {
    if (closed) return;
    ready = true;
    var pending = queue;
    queue = [];
    pending.forEach(send);
  };
  document.body.appendChild(frame);
  send({ kind: 'create', token: token, source: String(source || '') });
  proxy.postMessage = function (message) {
    send({ kind: 'call', token: token, payload: message });
  };
  proxy.terminate = function () {
    if (closed) return;
    send({ kind: 'terminate', token: token });
    closed = true;
    queue = [];
    window.removeEventListener('message', receive);
    frame.remove();
  };
  return proxy;
}
function mvuWorkerHandle(char) {
  var key = mvuWorkerKey(char),
    handle = _mvuWorkers[key];
  if (handle && handle.worker) return handle;
  handle = {
    key: key,
    worker: null,
    url: '',
    pending: new Map(),
    schemaSignature: '',
    generation: ((handle && handle.generation) || 0) + 1,
  };
  var generation = handle.generation,
    worker,
    url = '',
    vendorSource = String(self.__yeyuMvuWorkerVendorSource || '');
  if (!vendorSource || typeof mvuWorkerBody !== 'function') throw new Error('MVU Worker 本地组件未加载');
  try {
    worker = mvuSandboxWorker(vendorSource + '\n(' + mvuWorkerBody.toString() + ')();');
  } catch (error) {
    throw new Error('MVU Worker 启动失败：' + String((error && error.message) || error));
  }
  handle.worker = worker;
  handle.url = url;
  worker.onmessage = function (event) {
    if (handle.generation !== generation) return;
    var message = event.data || {},
      pending = handle.pending.get(message.callId);
    if (!pending) return;
    if (message.type === 'started') {
      pending.timer = setTimeout(function () {
        mvuInvalidateWorker(handle, new Error('MVU 计算超时并已终止'));
      }, 15000);
      return;
    }
    clearTimeout(pending.timer);
    handle.pending.delete(message.callId);
    if (message.type === 'done') pending.resolve(message.value);
    else {
      var detail =
          message.error && typeof message.error === 'object'
            ? message.error
            : { message: String(message.error || 'MVU Worker 失败') },
        failure = new Error(String(detail.message || 'MVU Worker 失败'));
      failure.mvuIssues = Array.isArray(detail.issues) ? detail.issues : [];
      pending.reject(failure);
    }
  };
  worker.onerror = function (event) {
    var error = new Error('MVU Worker 异常：' + String((event && event.message) || '未知错误'));
    mvuInvalidateWorker(handle, error);
  };
  worker.onmessageerror = function () {
    mvuInvalidateWorker(handle, new Error('MVU Worker 返回了无法读取的数据'));
  };
  _mvuWorkers[key] = handle;
  return handle;
}
function mvuInvalidateWorker(handle, error) {
  if (!handle) return false;
  var worker = handle.worker,
    url = handle.url;
  handle.worker = null;
  handle.url = '';
  handle.schemaSignature = '';
  handle.generation++;
  if (worker)
    try {
      worker.terminate();
    } catch {
      // Best-effort teardown: the target may already be closed.
    }
  if (url)
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Already revoked; nothing left to release.
    }
  handle.pending.forEach(function (pending) {
    clearTimeout(pending.timer);
    pending.reject(error || new Error('MVU 已被停止'));
  });
  handle.pending.clear();
  return !!worker;
}
function terminateMvuWorker(char) {
  var key = mvuWorkerKey(char),
    handle = _mvuWorkers[key],
    stopped = handle ? mvuInvalidateWorker(handle, new Error('MVU 已被手动停止')) : false;
  delete _mvuWorkers[key];
  return stopped;
}
function releaseMvuWorkersExcept(charId) {
  var keep = String(charId || ''),
    released = [];
  Object.keys(_mvuWorkers).forEach(function (key) {
    if (key !== keep) {
      if (mvuInvalidateWorker(_mvuWorkers[key], new Error('角色已切换'))) released.push(key);
      delete _mvuWorkers[key];
    }
  });
  return released;
}
async function mvuCall(char, message, options) {
  options = options || {};
  if (options.signal && options.signal.aborted) throw cardFrontendAbortError('MVU 变量刷新');
  var handle = mvuWorkerHandle(char),
    callId = 'm' + ++_mvuWorkerSeq,
    generation = handle.generation,
    controller = new AbortController(),
    parentSignal = options.signal,
    abort = function () {
      controller.abort();
    },
    release =
      typeof registerTransientRequestController === 'function' ? registerTransientRequestController(controller) : null;
  if (parentSignal) parentSignal.addEventListener('abort', abort, { once: true });
  var waiting = new Promise(function (resolve, reject) {
    handle.pending.set(callId, { resolve: resolve, reject: reject, generation: generation });
    try {
      handle.worker.postMessage(Object.assign({}, message, { callId: callId }));
    } catch (error) {
      handle.pending.delete(callId);
      reject(error);
    }
  });
  try {
    return await cardFrontendAwaitWithTimeout(waiting, {
      signal: controller.signal,
      timeoutMs: options.timeoutMs,
      label: 'MVU 变量刷新',
    });
  } catch (error) {
    if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) mvuInvalidateWorker(handle, error);
    throw error;
  } finally {
    var pending = handle.pending.get(callId);
    if (pending) clearTimeout(pending.timer);
    if (parentSignal) parentSignal.removeEventListener('abort', abort);
    if (release) release();
    handle.pending.delete(callId);
  }
}
async function mvuEnsureSchema(char, options) {
  var plan = mvuPrepareSchemaSource(char),
    handle = mvuWorkerHandle(char);
  if (handle.schemaSignature === plan.signature) return plan.signature;
  await mvuCall(char, { type: 'init', source: plan.source }, options);
  if (!handle.worker) throw new Error('MVU 已被停止');
  handle.schemaSignature = plan.signature;
  return plan.signature;
}
function mvuYamlValue(source) {
  var vendor = typeof self !== 'undefined' && self.YeyuMvuVendor;
  if (!vendor || typeof vendor.parseYaml !== 'function') throw new Error('YAML 解析组件未加载');
  var parsed = vendor.parseYaml(String(source || ''));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('变量初始值必须是 YAML 对象');
  return Object.prototype.hasOwnProperty.call(parsed, 'stat_data') ? parsed.stat_data : parsed;
}
function mvuInitEntry(char) {
  var entries = typeof getAllWBEntries === 'function' ? getAllWBEntries(char && char.id) : [];
  return (
    entries.find(function (entry) {
      return /\[\s*initvar\s*\]/i.test(String((entry && entry.comment) || (entry && entry.name) || ''));
    }) || null
  );
}
function mvuOpeningInitSource(value) {
  var match = /<\s*initvar\b[^>]*>([\s\S]*?)<\s*\/\s*initvar\s*>/i.exec(String(value || ''));
  return match ? String(match[1] || '').trim() : '';
}
function mvuInitialSource(char) {
  var entry = mvuInitEntry(char),
    content = String((entry && entry.content) || '')
      .replace(/^\s*\[\s*initvar\s*\]\s*/i, '')
      .trim();
  return content || '{}';
}
// The variable updates of a reply: each JSONPatch outside the thinking, wrapped in UpdateVariable or not. Nothing
// counts after thinking that never closes. An UpdateVariable without a patch is reported.
function mvuUpdateBlocks(value) {
  var source = String(value || ''),
    blocks = [],
    updates = [],
    tag = /<\s*(\/?)\s*(think|thinking|analysis|analyze|reasoning|thought|json_?patch|UpdateVariable)\b[^>]*>/gi,
    match;
  while ((match = tag.exec(source))) {
    var name = match[2].toLowerCase(),
      from = tag.lastIndex;
    if (name === 'updatevariable') {
      if (!match[1]) updates.push(blocks.length);
      else if (updates.length && updates.pop() === blocks.length)
        blocks.push({ error: 'UpdateVariable 中缺少 JSONPatch' });
    } else if (match[1]) continue;
    else if (/^json/.test(name)) {
      var span = mvuPatchSpan(source, from);
      if (!span) continue;
      blocks.push(mvuPatchBlock(source.slice(span.start, span.close)));
      tag.lastIndex = span.end;
    } else {
      var end = YeyuPure.reasoningBlockEnd(source, from, name);
      if (end < 0) break;
      tag.lastIndex = end;
    }
  }
  return blocks;
}
// Where the patch opened before `from` holds its operations and ends, or null when none closes. Tags inside a string or
// comment do not count, unless an unbalanced quote then leaves no closing tag. A patch opened again before it closes was
// started over: the last one counts.
function mvuPatchSpan(source, from) {
  function find(token) {
    var start = from,
      match;
    token.lastIndex = from;
    while ((match = token.exec(source))) {
      if (match[1] === '') start = token.lastIndex;
      else if (match[1]) return { start: start, close: match.index, end: token.lastIndex };
    }
    return null;
  }
  return (
    find(
      /"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|<\s*(\/?)\s*json_?patch\b[^>]*>/gi
    ) || find(/<\s*(\/?)\s*json_?patch\b[^>]*>/gi)
  );
}
// Models write JSON loosely: trailing commas, comments and single quotes are repaired.
function mvuPatchBlock(body) {
  var text = body
    .trim()
    .replace(/^```(?:json5?)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    var operations;
    try {
      operations = JSON.parse(text);
    } catch {
      operations = JSON.parse(JSONRepair.jsonrepair(text));
    }
    if (!Array.isArray(operations)) throw new Error('JSONPatch 必须是数组');
    return { operations: operations };
  } catch (error) {
    return { error: 'JSONPatch 无法解析：' + String((error && error.message) || error) };
  }
}
function mvuCandidateTexts(message) {
  var swipes =
      message && Array.isArray(message.swipes) && message.swipes.length
        ? message.swipes.map(function (value) {
            return String(value || '');
          })
        : [String((message && message.content) || '')],
    active = message && Number.isInteger(Number(message.swipeId)) ? Number(message.swipeId) : 0;
  if (active < 0 || active >= swipes.length) active = 0;
  if (swipes[active] !== String((message && message.content) || ''))
    swipes[active] = String((message && message.content) || '');
  return {
    texts: swipes.map(function (text, index) {
      var metas = message && Array.isArray(message.swipeGenerationMeta) ? message.swipeGenerationMeta : [];
      return mvuToldText(text, index === active ? message && message.generationMeta : metas[index]);
    }),
    active: active,
  };
}
// What a new candidate or a continuation brought before it broke off changes no variables. `untold` in its generation
// metadata says how much of the text came before, and of which text that holds.
function mvuUntoldMark(text, from) {
  return from + ':' + mvuHash(text);
}
function mvuToldText(text, meta) {
  var mark = /^(\d+):(.+)$/.exec((meta && meta.untold) || '');
  return mark && mark[2] === mvuHash(text) ? text.slice(0, Number(mark[1])) : text;
}
// `sourceHash` says where a candidate's state comes from. A replay signs the schema, previous state and text it
// computed from. A state a card gave before any replay reached the candidate is signed as given for that text.
// Saves up to 1.2.0 hold a bare hash of the text, which vouches for neither.
var MVU_REPLAYED_PREFIX = 'replay:',
  MVU_GIVEN_PREFIX = 'given:';
function mvuSignGivenState(candidate, previousState, text) {
  if (
    String(candidate.sourceHash || '').startsWith(MVU_REPLAYED_PREFIX) ||
    JSON.stringify(candidate.state) === JSON.stringify(previousState)
  )
    return;
  candidate.sourceHash = MVU_GIVEN_PREFIX + mvuHash(text);
}
// The card of a conversation is replaced by another version: its variables stay as they are and go on from there. Worked
// out anew they would start from the new card's initial values.
function mvuKeepStates(session, journal) {
  ((session && session.msgs) || []).forEach(function (message) {
    var record = objectRecord(message && message.yeyuMvu);
    if (!record || !Array.isArray(record.candidates)) return;
    var texts = mvuCandidateTexts(message).texts;
    journal.capture(message, ['yeyuMvu'], true);
    message.yeyuMvu = Object.assign({}, record, {
      candidates: record.candidates.map(function (candidate, index) {
        return objectRecord(candidate) && objectRecord(candidate.state) && index < texts.length
          ? Object.assign({}, candidate, { sourceHash: MVU_GIVEN_PREFIX + mvuHash(texts[index]) })
          : candidate;
      }),
    });
  });
}
function mvuRebuiltCandidate(stored, computed) {
  var candidate = objectRecord(stored) ? cloneJsonValue(stored) : {};
  return Object.assign(candidate, computed);
}
function mvuMessageRecord(message, index) {
  var record = message && objectRecord(message.yeyuMvu),
    candidates = record && Array.isArray(record.candidates) ? record.candidates : [],
    at = Math.max(
      0,
      Math.min(
        candidates.length - 1,
        Number.isInteger(Number(index)) ? Number(index) : Number(record && record.activeIndex) || 0
      )
    );
  return candidates[at] || null;
}
function mvuRuntimeKey(char, session) {
  return String((char && char.id) || '') + '|' + String((session && session.id) || '');
}
function clearMvuSessionRuntime(charId, sessionIds) {
  (Array.isArray(sessionIds) ? sessionIds : [sessionIds]).forEach(function (id) {
    var key = String(charId || '') + '|' + String(id || '');
    delete _mvuRuntime[key];
    _mvuRuns[key] = (Number(_mvuRuns[key]) || 0) + 1;
  });
}
function clearMvuCharacterRuntime(charId) {
  var id = String(charId || ''),
    worker = _mvuWorkers[id];
  if (worker) mvuInvalidateWorker(worker, new Error('角色已删除'));
  delete _mvuWorkers[id];
  Object.keys(_mvuRuntime).forEach(function (key) {
    if (key.indexOf(id + '|') === 0) {
      delete _mvuRuntime[key];
      _mvuRuns[key] = (Number(_mvuRuns[key]) || 0) + 1;
    }
  });
}
function stopMvuRuntime(char, session) {
  var stopped = terminateMvuWorker(char),
    key = mvuRuntimeKey(char, session);
  _mvuRuns[key] = (Number(_mvuRuns[key]) || 0) + 1;
  if (stopped)
    _mvuRuntime[key] = {
      kind: 'stopped',
      label: 'MVU 已手动停止',
      state: mvuSelectedStoredState(session) || {},
      error: '重新构建或再次发送时会创建新的运行区',
    };
  if (typeof renderMvuRuntimeStatus === 'function') renderMvuRuntimeStatus(char, session);
  return stopped;
}
function syncMvuMessageActiveSwipe(message) {
  if (!message || message.role !== 'assistant' || !Array.isArray(message.swipes) || !message.swipes.length)
    return false;
  var active = Math.max(
      0,
      Math.min(message.swipes.length - 1, Number.isInteger(Number(message.swipeId)) ? Number(message.swipeId) : 0)
    ),
    content = String(message.content || ''),
    changed = message.swipes[active] !== content;
  message.swipes[active] = content;
  message.swipeId = active;
  return changed;
}
function mvuSelectedStoredCandidate(session) {
  var rows = session && Array.isArray(session.msgs) ? session.msgs : [];
  for (var i = rows.length - 1; i >= 0; i--) {
    var message = rows[i];
    if (!message || message.role !== 'assistant') continue;
    var choice = mvuCandidateTexts(message),
      record = mvuMessageRecord(message, choice.active);
    if (record && record.state && typeof record.state === 'object') return record;
  }
  return null;
}
function mvuSelectedStoredState(session) {
  var record = mvuSelectedStoredCandidate(session);
  return record ? cloneJsonValue(record.state) : null;
}
function mvuCurrentState(char, session) {
  if (isRisuCharacter(char)) return {};
  var runtime = _mvuPreviewRuntime.get(session) || _mvuRuntime[mvuRuntimeKey(char, session)];
  return cloneJsonValue((runtime && runtime.state) || mvuSelectedStoredState(session) || {});
}
// Bundle-written records may carry the official `display_data` / `delta_data` containers on the
// candidate that produced them, so macros read them from the selected record.
function mvuMacroContainers(char, session) {
  if (isRisuCharacter(char)) return { stat_data: {}, display_data: {}, delta_data: {} };
  var record = mvuSelectedStoredCandidate(session);
  return {
    stat_data: mvuCurrentState(char, session),
    display_data: cloneJsonValue((record && record.display) || {}),
    delta_data: cloneJsonValue((record && record.delta) || {}),
  };
}
function mvuRuntimeStatus(char, session) {
  if (!char || !mvuHasSchema(char)) return { kind: 'none', label: '这张卡片没有 MVU 变量协议' };
  if (char.scriptsEnabled === false) return { kind: 'disabled', label: 'MVU 已关闭' };
  if (mvuRuntimeOwner(char) === 'bundle')
    return { kind: 'external', label: 'MVU 由卡片 bundle 运行', state: mvuSelectedStoredState(session) || {} };
  var runtime = _mvuRuntime[mvuRuntimeKey(char, session)];
  if (!runtime) return { kind: 'idle', label: '尚未构建变量状态', state: mvuSelectedStoredState(session) || {} };
  return runtime;
}
async function mvuApplyCandidate(char, base, text, options) {
  var state = cloneJsonValue(base),
    blocks = mvuUpdateBlocks(text),
    errors = [];
  for (var i = 0; i < blocks.length; i++) {
    if (blocks[i].error) {
      errors.push(blocks[i].error);
      continue;
    }
    try {
      state = await mvuCall(char, { type: 'apply', base: state, operations: blocks[i].operations }, options);
    } catch (error) {
      if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) throw error;
      errors.push(String((error && error.message) || error));
    }
  }
  return { state: state, error: errors.join('；'), updates: blocks.length };
}
// A preview (options.preview) replays onto cloned messages and keeps its state on that cloned session; the live
// runtime, its run token and the status display stay as they are.
var rebuildMvuSession = (function () {
  // A live run takes a new token for its session, so a stop or a later run supersedes it; a preview only
  // remembers the current one.
  function startRun(char, session, preview) {
    var key = mvuRuntimeKey(char, session),
      token = preview ? _mvuRuns[key] : (Number(_mvuRuns[key]) || 0) + 1;
    if (!preview) _mvuRuns[key] = token;
    return { preview: preview, key: key, token: token, started: false, failure: null, handle: null, generation: 0 };
  }
  // Results are written only while the run still owns its token and the very worker it started on.
  function runIsCurrent(run, char) {
    return (
      _mvuRuns[run.key] === run.token &&
      !!run.handle &&
      _mvuWorkers[mvuWorkerKey(char)] === run.handle &&
      !!run.handle.worker &&
      run.handle.generation === run.generation
    );
  }
  function replayRows(session, messages) {
    return Array.isArray(messages) ? messages : (session && session.msgs) || [];
  }
  function skipsReplay(message) {
    return (
      !message ||
      message.role !== 'assistant' ||
      message.reverted === true ||
      message.kind === 'branch-return' ||
      message.kind === 'branch-return-revert' ||
      message.branchReturnSummary === true ||
      message.branchReturnCopy === true
    );
  }
  function storedCandidates(message) {
    return message && message.yeyuMvu && Array.isArray(message.yeyuMvu.candidates) ? message.yeyuMvu.candidates : [];
  }
  // Cancellation ends the whole rebuild; any other failure only rejects this opening candidate.
  function openingFailure(error) {
    if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) throw error;
    return String((error && error.message) || error);
  }
  function noteError(replay, error) {
    replay.errorCount++;
    if (!replay.firstError) replay.firstError = error;
  }
  // A stored state stands while its signature still matches. What a card wrote into it since then stands too, and
  // is what the following messages build on.
  function storedStateStands(stored, sourceHash, text) {
    if (!objectRecord(stored) || !objectRecord(stored.state)) return false;
    return (
      stored.sourceHash === sourceHash ||
      (!!Object.keys(stored.state).length && stored.sourceHash === MVU_GIVEN_PREFIX + mvuHash(text))
    );
  }
  async function replayCandidate(char, message, text, base, options) {
    var openingSource = message.opening === true ? mvuOpeningInitSource(text) : '';
    if (openingSource)
      try {
        base = await mvuCall(char, { type: 'validate', value: mvuYamlValue(openingSource) }, options);
      } catch (error) {
        return { state: cloneJsonValue(base), error: '开场变量无效：' + openingFailure(error), updates: 0 };
      }
    return await mvuApplyCandidate(char, base, text, options);
  }
  async function replayMessage(char, replay, message, options) {
    var choices = mvuCandidateTexts(message),
      stored = storedCandidates(message),
      prefix = replay.schemaSignature + '\u0000' + mvuHash(JSON.stringify(replay.carry)) + '\u0000',
      candidates = [];
    for (var c = 0; c < choices.texts.length; c++) {
      var text = choices.texts[c],
        sourceHash = MVU_REPLAYED_PREFIX + mvuHash(prefix + text),
        result =
          options.reason !== 'manual' && storedStateStands(stored[c], sourceHash, text)
            ? { error: String(stored[c].error || '') }
            : await replayCandidate(char, message, text, replay.carry, options);
      if (result.error) noteError(replay, result.error);
      candidates.push(mvuRebuiltCandidate(stored[c], Object.assign({ sourceHash: sourceHash }, result)));
    }
    stageMessage(replay, message, {
      version: MVU_STATE_VERSION,
      schemaSignature: replay.schemaSignature,
      activeIndex: choices.active,
      candidates: candidates,
    });
  }
  // The next message replays from the state of this message's active candidate.
  function stageMessage(replay, message, record) {
    replay.staged.push({
      message: message,
      record: record,
      changed: JSON.stringify(message.yeyuMvu || null) !== JSON.stringify(record),
    });
    replay.carry = record.candidates[record.activeIndex].state;
    replay.processed++;
  }
  function commitStaged(staged, options) {
    var changed = false;
    staged.forEach(function (row) {
      if (row.changed) {
        if (options.mutation) options.mutation.capture(row.message, ['yeyuMvu'], true);
        row.message.yeyuMvu = row.record;
        changed = true;
      }
    });
    if (options.mutation) options.mutation.seal();
    return changed;
  }
  function readyStatus(replay) {
    return {
      kind: replay.errorCount ? 'warning' : 'ready',
      label: replay.errorCount ? '变量已构建，部分更新未采用' : 'MVU 变量已就绪',
      state: cloneJsonValue(replay.carry),
      error: replay.errorCount
        ? replay.errorCount + ' 条消息含无效变量更新' + (replay.firstError ? '：' + replay.firstError : '')
        : '',
      errorCount: replay.errorCount,
      errorDetail: replay.firstError,
      processedMessages: replay.processed,
      schemaSignature: replay.schemaSignature,
      dialect: 'zod',
      updatedAt: Date.now(),
    };
  }
  function publishLiveStatus(run, char, session, status) {
    _mvuRuntime[run.key] = status;
    if (typeof refreshCardScriptLibraryContext === 'function') refreshCardScriptLibraryContext(char, session);
    if (typeof renderMvuRuntimeStatus === 'function') renderMvuRuntimeStatus(char, session);
  }
  // Only a live run that still owns its token and worker reports a failure; a stopped or superseded one stays silent.
  function recordFailure(run, char, session, error) {
    if (
      !run.preview &&
      _mvuRuns[run.key] === run.token &&
      (!run.handle || (run.handle.worker && run.handle.generation === run.generation))
    ) {
      var failed = {
        kind: 'failed',
        label: 'MVU 变量构建失败',
        state: mvuSelectedStoredState(session) || {},
        error: String((error && error.message) || error),
        errorCount: 1,
        updatedAt: Date.now(),
      };
      _mvuRuntime[run.key] = failed;
      if (typeof renderMvuRuntimeStatus === 'function') renderMvuRuntimeStatus(char, session);
    }
  }
  // Records are written only after every message has replayed and the run is still current, so a run stopped or
  // failed during replay leaves none behind.
  return async function rebuildMvuSession(char, session, messages, options) {
    options = options || {};
    if (!mvuCanRun(char)) return { changed: false, status: mvuRuntimeStatus(char, session) };
    var run = startRun(char, session, options.preview === true);
    try {
      if (!run.preview && typeof markCardScriptRunning === 'function') {
        markCardScriptRunning(char, 'MVU 变量');
        run.started = true;
      }
      run.handle = mvuWorkerHandle(char);
      run.generation = run.handle.generation;
      var schemaSignature = await mvuEnsureSchema(char, options),
        carry = await mvuCall(char, { type: 'validate', value: mvuYamlValue(mvuInitialSource(char)) }, options);
      var rows = replayRows(session, messages),
        replay = {
          schemaSignature: schemaSignature,
          carry: carry,
          errorCount: 0,
          firstError: '',
          processed: 0,
          staged: [],
        };
      for (var i = 0; i < rows.length; i++)
        if (!skipsReplay(rows[i])) await replayMessage(char, replay, rows[i], options);
      if (!runIsCurrent(run, char)) throw new Error('MVU 已被停止');
      var changed = commitStaged(replay.staged, options),
        status = readyStatus(replay);
      if (run.preview) _mvuPreviewRuntime.set(session, status);
      else publishLiveStatus(run, char, session, status);
      return { changed: changed, status: status };
    } catch (error) {
      run.failure = error;
      recordFailure(run, char, session, error);
      throw error;
    } finally {
      if (run.started && typeof markCardScriptFinished === 'function') markCardScriptFinished(char, run.failure);
    }
  };
})();
async function prepareMvuForPrompt(char, session, messages, options) {
  return await rebuildMvuSession(char, session, messages, Object.assign({ reason: 'prompt' }, options));
}
async function refreshMvuAfterMutation(char, session, options) {
  if (!char || !session || !mvuCanRun(char)) return false;
  try {
    return (await rebuildMvuSession(char, session, session.msgs || [], Object.assign({ reason: 'mutation' }, options)))
      .changed;
  } catch (error) {
    if (options && options.signal && error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
      throw error;
    return false;
  }
}
async function rebuildCurrentMvuSession() {
  var char = typeof getChar === 'function' ? getChar() : null,
    session = char && typeof getActiveSession === 'function' ? getActiveSession(char.id) : null;
  if (!char || !session) return false;
  var mutation = createMutationJournal(),
    committed = false;
  try {
    var result = await rebuildMvuSession(char, session, session.msgs || [], { reason: 'manual', mutation: mutation });
    if (result.changed) await saveData('sessions', { urgent: true });
    committed = true;
    if (getChar() === char && getActiveSession(char.id) === session) {
      if (typeof renderChat === 'function') renderChat();
      if (typeof renderMvuRuntimeStatus === 'function') renderMvuRuntimeStatus(char, session);
    }
    toast('MVU 变量已重新构建', 'ok');
    return true;
  } catch (error) {
    if (!committed) {
      mutation.rollback();
      clearMvuSessionRuntime(char.id, session.id);
    }
    toast('MVU 变量构建失败：' + String((error && error.message) || error), 'err');
    return false;
  }
}
function mvuHiddenClone(value) {
  if (Array.isArray(value)) return value.map(mvuHiddenClone);
  if (!value || typeof value !== 'object') return value;
  var out = {};
  Object.keys(value).forEach(function (key) {
    if (key.charAt(0) !== '$') out[key] = mvuHiddenClone(value[key]);
  });
  return out;
}
function mvuReadStatePath(state, path) {
  var normalized = String(path || '').replace(
      /\[(?:"([^"]*)"|'([^']*)'|(\d+))\]/g,
      function (_, doubleKey, singleKey, index) {
        return '.' + String(doubleKey == null ? (singleKey == null ? index : singleKey) : doubleKey);
      }
    ),
    parts = normalized.split(/[.:]+/).filter(Boolean),
    value = state;
  for (var i = 0; i < parts.length; i++) {
    var key = parts[i];
    if (
      key.charAt(0) === '$' ||
      key === '__proto__' ||
      key === 'prototype' ||
      key === 'constructor' ||
      value == null ||
      typeof value !== 'object' ||
      !Object.prototype.hasOwnProperty.call(value, key)
    )
      return undefined;
    value = value[key];
  }
  return value;
}
function mvuRenderVariable(target) {
  if (target === undefined) return '';
  var vendor = self.YeyuMvuVendor;
  return vendor && typeof vendor.stringifyYaml === 'function'
    ? vendor.stringifyYaml(mvuHiddenClone(target), { indent: 2, lineWidth: 0 }).trim()
    : JSON.stringify(mvuHiddenClone(target), null, 2);
}
function formatTavernHelperVariable(value, quoted) {
  if (value === undefined) return '';
  value = mvuHiddenClone(value);
  if (typeof value === 'string') return value;
  return self.YeyuMvuVendor.stringifyYaml(
    value,
    quoted
      ? {
          blockQuote: 'literal',
          defaultKeyType: 'PLAIN',
          defaultStringType: 'QUOTE_DOUBLE',
        }
      : { blockQuote: 'literal' }
  ).trimEnd();
}
function mvuMacroSession(char, macroState) {
  return (
    (macroState && macroState.session) ||
    (char && typeof getActiveSession === 'function' ? getActiveSession(char.id) : null)
  );
}
function mvuFormatVariable(path, char, macroState) {
  var state = mvuCurrentState(char, mvuMacroSession(char, macroState)),
    target = state,
    raw = String(path || '').trim();
  if (raw && raw !== 'stat_data') {
    raw = raw.replace(/^stat_data(?:\.|::)?/, '');
    target = raw ? mvuReadStatePath(state, raw) : state;
  }
  return mvuRenderVariable(target);
}
// TavernHelper's message-variable macro addresses the three official containers, and a bare path
// keeps meaning `stat_data`.
function mvuMessageVariable(path, char, macroState) {
  var containers = mvuMacroContainers(char, mvuMacroSession(char, macroState)),
    raw = String(path || '').trim(),
    root = /^(stat_data|display_data|delta_data)(?![\w$])/.exec(raw),
    name = root ? root[1] : 'stat_data',
    rest = (root ? raw.slice(root[1].length).replace(/^(?:\.|::)/, '') : raw).trim();
  return mvuRenderVariable(rest ? mvuReadStatePath(containers[name], rest) : containers[name]);
}
function replaceMvuVariableMacros(value, char, macroState) {
  var text = String(value || '');
  if (!mvuEnabled(char)) return text;
  return text
    .replace(/\{\{\s*format_message_variable\s*::([\s\S]*?)\}\}/gi, function (_, path) {
      return mvuFormatVariable(path, char, macroState);
    })
    .replace(/\{\{\s*get_message_variable\s*::([\s\S]*?)\}\}/gi, function (_, path) {
      return mvuMessageVariable(path, char, macroState);
    });
}
