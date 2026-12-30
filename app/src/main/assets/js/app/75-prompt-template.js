/* global YeyuFaker */
// Loaded on demand from js/vendor/faker-9.7.0.js.
// ===== ST-Prompt-Template compatibility runtime =====
var PROMPT_TEMPLATE_DECORATORS = new Set([
  'activate',
  'dont_activate',
  'message_formatting',
  'generate_before',
  'generate_after',
  'render_before',
  'render_after',
  'dont_preload',
  'initial_variables',
  'always_enabled',
  'only_preload',
  'preload',
  'iframe',
  'preprocessing',
  'if',
  'private',
]);
var PROMPT_TEMPLATE_DEFAULT_FEATURES = {
  enabled: true,
  generate: true,
  generate_loader: true,
  render: true,
  render_loader: true,
  preload_worldinfo: true,
  raw_message_evaluation: true,
  preload_only: true,
  compile_workers: false,
  sandbox: false,
  code_editor: false,
  inject_loader: false,
};
var PROMPT_TEMPLATE_DEFAULT_CHAR_DEFINE =
  '<% if (name) { %><<%- name %>>\n<% if (system_prompt) { %>System: <%- system_prompt %>\n<% } %>name: <%- name %>\n<% if (personality) { %>personality: <%- personality %>\n<% } %><% if (description) { %>description: <%- description %>\n<% } %><% if (message_example) { %>example:\n<%- message_example %>\n<% } %><% if (depth_prompt) { %>System: <%- depth_prompt %>\n<% } %></<%- name %>><% } %>';
var _promptTemplateFeatures = Object.assign({}, PROMPT_TEMPLATE_DEFAULT_FEATURES),
  _promptTemplateDefines = {},
  _promptTemplatePublicTransactions = new WeakMap(),
  _promptTemplatePreviewNotes = new WeakMap(),
  _promptTemplatePublicPending = new Set(),
  _promptTemplateInitialByOwner = new Map(),
  _promptTemplateStickyInjections = new Map(),
  _promptTemplateRenderCache = new WeakMap(),
  _promptTemplateRenderBooks = new WeakMap(),
  _promptTemplateRenderNotice = new Set();
var _promptTemplateFakerLoad = null,
  _promptTemplateRegexOwner = '',
  _promptTemplateRegexRevision = 0,
  _promptTemplateRegexes = { basic: new Map(), generate: new Map(), message: new Map() };

async function promptTemplateLoadFaker() {
  if (typeof YeyuFaker === 'object') return YeyuFaker;
  if (!_promptTemplateFakerLoad)
    _promptTemplateFakerLoad = new Promise(function (resolve) {
      var script = document.createElement('script');
      script.src = 'js/vendor/faker-9.7.0.js';
      script.onload = function () {
        resolve(typeof YeyuFaker === 'object' ? YeyuFaker : undefined);
      };
      script.onerror = function () {
        script.remove();
        _promptTemplateFakerLoad = null;
        resolve(undefined);
      };
      document.head.appendChild(script);
    });
  return _promptTemplateFakerLoad;
}
function promptTemplateSelectRegexOwner(char, session) {
  var key = promptTemplateOwnerKey(char, session);
  if (_promptTemplateRegexOwner !== key) {
    _promptTemplateRegexOwner = key;
    promptTemplateDeactivateRegex({ basic: true, generate: true, message: true }, Infinity);
    _promptTemplateRenderCache = new WeakMap();
  }
}
// Removing a basic rule changes the regex scripts every phase reads, so their caches go with it; removing
// none leaves those caches valid.
function promptTemplateDeactivateRegex(selector, count) {
  var basicRemoved = false;
  Object.keys(_promptTemplateRegexes).forEach(function (kind) {
    if (!selector[kind] && !selector.uuid) return;
    _promptTemplateRegexes[kind].forEach(function (row, id, map) {
      if (selector.uuid && id !== selector.uuid) return;
      row.sticky -= count == null ? 1 : count;
      if (kind === 'basic' || row.sticky <= 0) {
        map.delete(id);
        if (kind === 'basic') basicRemoved = true;
        if (kind === 'message') _promptTemplateRegexRevision++;
      }
    });
  });
  if (basicRemoved && typeof invalidateRegexScriptRuntimeCache === 'function') invalidateRegexScriptRuntimeCache();
}
// A preview transaction keeps its generate and message rules in private copies, so the chat display and the next
// real send never see them. Basic rules stay in the shared table because the prompt build reads them through the
// regex script rows; they only affect sending, and the preview restores that table when it ends.
function promptTemplatePreviewRegexes() {
  return {
    basic: _promptTemplateRegexes.basic,
    generate: new Map(_promptTemplateRegexes.generate),
    message: new Map(_promptTemplateRegexes.message),
  };
}
function promptTemplateRegexTable(transaction) {
  return (transaction && transaction.regexes) || _promptTemplateRegexes;
}
function promptTemplateRegexChanged(existing, row) {
  return (
    !existing ||
    Object.keys(row).some(function (key) {
      if (key === 'sticky') return false;
      if (key === 'search' && promptTemplateRegex(row[key]) && promptTemplateRegex(existing[key]))
        return row[key].source !== existing[key].source || row[key].flags !== existing[key].flags;
      if (key === 'replace' && typeof row[key] === 'function' && typeof existing[key] === 'function')
        return String(row[key]) !== String(existing[key]);
      return !Object.is(row[key], existing[key]);
    })
  );
}
// A basic rule is a regex script row; its quirks (the findRegex form, worldinfo defaulting to whether the rule
// existed, maxDepth read from minDepth) are upstream's.
function promptTemplateBasicRegexRow(id, pattern, replace, opts, existing) {
  return {
    id: id,
    scriptName: '\u200b' + id,
    findRegex: promptTemplateRegex(pattern)
      ? existing
        ? '/' + pattern.source + '/' + pattern.flags
        : pattern.source
      : pattern,
    replaceString: replace,
    trimStrings: [],
    placement: [
      (opts.user ?? true) ? 1 : 0,
      (opts.assistant ?? true) ? 2 : 0,
      (opts.worldinfo ?? !!existing) ? 5 : 0,
      (opts.reasoning ?? true) ? 6 : 0,
    ].filter(Boolean),
    disabled: false,
    markdownOnly: false,
    promptOnly: true,
    runOnEdit: false,
    substituteRegex: 0,
    minDepth: existing ? existing.minDepth : (opts.minDepth ?? NaN),
    maxDepth: existing ? existing.maxDepth : (opts.minDepth ?? NaN),
  };
}
function promptTemplateActivateRegex(pattern, replace, options, table) {
  if (typeof pattern !== 'string' && !promptTemplateRegex(pattern)) throw new TypeError('动态正则需要字符串或 RegExp');
  table = table || _promptTemplateRegexes;
  var opts = options || {},
    id = opts.uuid || String(pattern) + '@' + String(replace);
  if (opts.basic || (opts.basic == null && opts.message == null && opts.generate == null)) {
    if (typeof replace !== 'string') throw new Error('Basic mode regexes must have a string replace value.');
    table.basic.set(id, promptTemplateBasicRegexRow(id, pattern, replace, opts, table.basic.get(id)));
    if (typeof invalidateRegexScriptRuntimeCache === 'function') invalidateRegexScriptRuntimeCache();
  }
  ['generate', 'message'].forEach(function (kind) {
    if (!opts[kind]) return;
    var existing = table[kind].get(id),
      row = {
        search: pattern,
        replace: replace,
        user: opts.user ?? true,
        assistant: opts.assistant ?? true,
        system: opts.system ?? true,
        reasoning: opts.reasoning ?? false,
        worldinfo: opts.worldinfo ?? false,
        order: opts.order ?? 100,
        sticky: opts.sticky ?? 0,
        minDepth: opts.minDepth ?? NaN,
        maxDepth: opts.minDepth ?? NaN,
        before: opts.before ?? (opts.after ?? opts.html) == null,
        after: opts.after ?? false,
        html: opts.html ?? false,
      };
    table[kind].set(id, row);
    if (kind === 'message' && table === _promptTemplateRegexes && promptTemplateRegexChanged(existing, row))
      _promptTemplateRegexRevision++;
  });
}
function promptTemplateRegexMatches(row, kind, flags) {
  if (
    ['user', 'assistant', 'system'].some(function (role) {
      return (kind === 'message' ? flags[role] : flags.role === role) && row[role] === false;
    })
  )
    return false;
  if (
    (kind === 'message' ? ['worldinfo', 'reasoning', 'before', 'after', 'html'] : ['worldinfo']).some(function (key) {
      return flags[key] && !row[key];
    })
  )
    return false;
  if (
    kind === 'message' &&
    Number.isSafeInteger(flags.depth) &&
    ((row.minDepth >= -1 && flags.depth < row.minDepth) || (row.maxDepth >= 0 && flags.depth > row.maxDepth))
  )
    return false;
  return true;
}
function promptTemplateApplyRegex(transaction, context, text, kind, flags) {
  flags = flags || {};
  var value = String(text == null ? '' : text);
  Array.from(promptTemplateRegexTable(transaction)[kind].values())
    .sort(function (a, b) {
      return a.order - b.order;
    })
    .forEach(function (row) {
      if (!promptTemplateRegexMatches(row, kind, flags)) return;
      value = value.replace(row.search, typeof row.replace === 'function' ? row.replace.bind(context) : row.replace);
    });
  return value;
}
function promptTemplateUpdateStatistics(transaction, text, type) {
  var prefix = type === 'send' ? 'LAST_SEND_' : 'LAST_RECEIVE_';
  text = String(text || '');
  promptTemplateSetVariable(transaction, prefix + 'CHARS', text.length, { scope: 'global' });
  promptTemplateSetVariable(transaction, prefix + 'TOKENS', estTokens(text), { scope: 'global' });
}

function promptTemplateRegex(value) {
  return Object.prototype.toString.call(value) === '[object RegExp]';
}
function promptTemplateMatches(value, wanted) {
  value = String(value || '');
  if (promptTemplateRegex(wanted)) {
    wanted.lastIndex = 0;
    return wanted.test(value);
  }
  return value === String(wanted) || value.match(String(wanted));
}
function promptTemplateSafeKey(value) {
  return value !== '__proto__' && value !== 'prototype' && value !== 'constructor';
}
// Variable paths follow lodash castPath/stringToPath, which upstream reaches through _.get/_.set/_.unset.
var PROMPT_TEMPLATE_PATH_SEGMENT =
    /[^.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g,
  PROMPT_TEMPLATE_DEEP_PATH = /\.|\[(?:[^[\]]*|(["'])(?:(?!\1)[^\\]|\\.)*?\1)\]/;
function promptTemplatePath(value, object) {
  if (Array.isArray(value)) return value.map(String);
  if (value == null) return [];
  if (typeof value !== 'string') return [String(value)];
  if (
    !PROMPT_TEMPLATE_DEEP_PATH.test(value) ||
    (object != null && Object.prototype.hasOwnProperty.call(Object(object), value))
  )
    return [value];
  var parts = value.charAt(0) === '.' ? [''] : [];
  value.replace(PROMPT_TEMPLATE_PATH_SEGMENT, function (match, number, quote, quoted) {
    parts.push(quote ? quoted.replace(/\\(\\)?/g, '$1') : number || match);
  });
  return parts;
}
function promptTemplateIndexKey(value) {
  return /^(?:0|[1-9]\d*)$/.test(value);
}
function promptTemplateGet(object, path) {
  var parts = promptTemplatePath(path, object),
    value = object;
  for (var i = 0; i < parts.length; i++) {
    if (value == null) return undefined;
    value = value[parts[i]];
  }
  return value;
}
function promptTemplateSet(object, path, value) {
  var parts = promptTemplatePath(path, object);
  if (!parts.length) return value;
  if (!parts.every(promptTemplateSafeKey)) return object;
  var owner = object;
  for (var i = 0; i < parts.length - 1; i++) {
    var key = parts[i];
    if (!objectRecord(owner[key]) && !Array.isArray(owner[key]))
      owner[key] = promptTemplateIndexKey(parts[i + 1]) ? [] : {};
    owner = owner[key];
  }
  owner[parts[parts.length - 1]] = value;
  return object;
}
// Like _.unset: array elements become holes so later indexes keep their slots.
function promptTemplateDelete(object, path) {
  var parts = promptTemplatePath(path, object);
  if (!parts.length || !parts.every(promptTemplateSafeKey)) return;
  var owner = parts.length > 1 ? promptTemplateGet(object, parts.slice(0, -1)) : object;
  if (owner != null && typeof owner === 'object') delete owner[parts[parts.length - 1]];
}
function promptTemplateMerge(base, patch) {
  if (Array.isArray(patch)) return cloneData(patch);
  if (!objectRecord(patch)) return cloneData(patch);
  var out = objectRecord(base) ? cloneData(base) : {};
  Object.keys(patch).forEach(function (key) {
    if (promptTemplateSafeKey(key)) out[key] = promptTemplateMerge(out[key], patch[key]);
  });
  return out;
}
function promptTemplateMergeContext(target, patch) {
  if (!target || !objectRecord(patch)) return target;
  Object.keys(patch).forEach(function (key) {
    if (!promptTemplateSafeKey(key)) return;
    var value = patch[key];
    if (objectRecord(value) && objectRecord(target[key])) promptTemplateMergeContext(target[key], value);
    else
      try {
        target[key] = cloneData(value);
      } catch {
        target[key] = value;
      }
  });
  return target;
}
function promptTemplateParseJSON(value) {
  return JSON.parse(JSONRepair.jsonrepair(value));
}
function promptTemplateOptionalJSON(value) {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}
function promptTemplateJsonPatch(document, operations) {
  var out = cloneData(document);
  function pathOf(pointer) {
    if (typeof pointer !== 'string') throw new Error('Path must be a string.');
    if (pointer === '') return [];
    if (!pointer.startsWith('/')) throw new Error('Invalid JSON Pointer: must start with "/".');
    return pointer
      .slice(1)
      .split('/')
      .map(function (part) {
        return part.replace(/~1/g, '/').replace(/~0/g, '~');
      });
  }
  function unset(path) {
    var parent = path.length > 1 ? promptTemplateGet(out, path.slice(0, -1)) : out;
    return !parent || !path.length || delete parent[path[path.length - 1]];
  }
  function warn(message) {
    if (typeof toast === 'function') toast(message, 'err');
  }
  for (var row of operations) {
    var path = pathOf(row.path),
      from = row.from ? pathOf(row.from) : undefined;
    if (['set', 'assign', 'add', 'replace'].includes(row.op)) {
      if (path[path.length - 1] === '-') {
        var parent = path.length > 1 ? promptTemplateGet(out, path.slice(0, -1)) : undefined;
        if (Array.isArray(parent)) parent.push(row.value);
        else warn('JSON Patch 追加目标不是数组：' + row.path);
      } else promptTemplateSet(out, path, row.value);
    } else if (row.op === 'remove') {
      if (!unset(path)) promptTemplateToast().warning('JSON Patch 无法删除路径：' + row.path);
    } else if (row.op === 'copy' || row.op === 'move') {
      var value = from ? promptTemplateGet(out, from) : undefined;
      if (value === undefined) {
        warn('JSON Patch 来源不存在：' + row.from);
        continue;
      }
      if (row.op === 'move') unset(from);
      promptTemplateSet(out, path, value);
    } else if (row.op === 'test') {
      var actual = path.length ? promptTemplateGet(out, path) : undefined;
      if (!promptTemplateJsonEqual(actual, row.value)) {
        warn('JSON Patch 测试失败：' + row.path);
        return document;
      }
    } else warn('JSON Patch 不支持的操作：' + row.op);
  }
  return out;
}
function promptTemplateJsonEqual(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  var keys = Object.keys(left);
  return (
    Array.isArray(left) === Array.isArray(right) &&
    keys.length === Object.keys(right).length &&
    keys.every(function (key) {
      return Object.prototype.hasOwnProperty.call(right, key) && promptTemplateJsonEqual(left[key], right[key]);
    })
  );
}
function promptTemplateLines(entry) {
  return Array.isArray(entry && entry.decoratorLines) ? entry.decoratorLines.map(String) : [];
}
var PROMPT_TEMPLATE_PHASE_KINDS = ['generate_before', 'generate_after', 'render_before', 'render_after'],
  _promptTemplateEntryMetaCache = typeof WeakMap === 'function' ? new WeakMap() : null;
function promptTemplateSameDecoratorLines(lines, snapshot) {
  if (!Array.isArray(lines)) return snapshot === null;
  if (!snapshot || lines.length !== snapshot.length) return false;
  for (var i = 0; i < lines.length; i++) if (lines[i] !== snapshot[i]) return false;
  return true;
}
function promptTemplateParseDecorators(rawLines) {
  var decorators = new Map();
  if (!rawLines) return decorators;
  for (var i = 0; i < rawLines.length; i++) {
    var match = String(rawLines[i]).trim().match(/^@@([a-z_]+)(?:\s+([\s\S]*))?$/i);
    if (!match) continue;
    var name = String(match[1]).toLowerCase();
    if (PROMPT_TEMPLATE_DECORATORS.has(name) && !decorators.has(name))
      decorators.set(name, String(match[2] || '').trim());
  }
  return decorators;
}
function promptTemplateClassifyKind(commentUpper, decorators) {
  if (decorators.has('initial_variables') || commentUpper.startsWith('[INITIALVARIABLES]')) return 'initial_variables';
  if (commentUpper.startsWith('@INJECT')) return 'inject';
  if (decorators.has('only_preload')) return 'only_preload';
  var phaseMatch = /^\[(?:GENERATE:(\d+)|(GENERATE|RENDER)):(BEFORE|AFTER)\]/.exec(commentUpper);
  if (phaseMatch)
    return (phaseMatch[1] ? 'index_' : phaseMatch[2].toLowerCase() + '_') + phaseMatch[3].toLowerCase();
  var decorated = PROMPT_TEMPLATE_PHASE_KINDS.find(function (kind) {
    return decorators.has(kind);
  });
  if (decorated) return decorated;
  return /\[INITIALVARIABLES\]|@INJECT|\[GENERATE:|\[RENDER:/.test(commentUpper) ? 'special' : '';
}
function promptTemplateComputeEntryMeta(entry) {
  var rawLines = Array.isArray(entry && entry.decoratorLines) ? entry.decoratorLines : null,
    decoratorSnapshot = rawLines ? rawLines.slice() : null,
    decorators = promptTemplateParseDecorators(rawLines),
    commentUpper = String((entry && entry.comment) || (entry && entry.name) || '')
      .trim()
      .toUpperCase(),
    specialKind = promptTemplateClassifyKind(commentUpper, decorators),
    enabledResult = decorators.has('always_enabled')
      ? true
      : specialKind
        ? entry && entry.enabled === false
        : !!(entry && entry.enabled);
  return {
    enabled: entry ? entry.enabled : undefined,
    comment: entry ? entry.comment : undefined,
    name: entry ? entry.name : undefined,
    decoratorSnapshot: decoratorSnapshot,
    decorators: decorators,
    commentUpper: commentUpper,
    specialKind: specialKind,
    enabledResult: enabledResult,
  };
}
function promptTemplateEntryMeta(entry) {
  if (!entry || typeof entry !== 'object') return promptTemplateComputeEntryMeta(entry);
  var cached = _promptTemplateEntryMetaCache ? _promptTemplateEntryMetaCache.get(entry) : null;
  if (
    cached &&
    cached.enabled === entry.enabled &&
    cached.comment === entry.comment &&
    cached.name === entry.name &&
    promptTemplateSameDecoratorLines(entry.decoratorLines, cached.decoratorSnapshot)
  )
    return cached;
  var computed = promptTemplateComputeEntryMeta(entry);
  if (_promptTemplateEntryMetaCache) _promptTemplateEntryMetaCache.set(entry, computed);
  return computed;
}
function promptTemplateHasDecorator(entry, name) {
  return promptTemplateEntryMeta(entry).decorators.has(String(name || '').toLowerCase());
}
function promptTemplateDecoratorValue(entry, name) {
  return promptTemplateEntryMeta(entry).decorators.get(String(name || '').toLowerCase()) || '';
}
// Titles match case-insensitively (a superset of upstream). Phases select titles by prefix like evaluate.ts
// startsWith; any title containing a special tag stays special like worldinfo.ts isSpecialEntry includes.
function promptTemplateEntryComment(entry) {
  return promptTemplateEntryMeta(entry).commentUpper;
}
function promptTemplateCommentIncludes(entry, tag) {
  return promptTemplateEntryComment(entry).includes(String(tag).toUpperCase());
}
function promptTemplateSpecialKind(entry) {
  return promptTemplateEntryMeta(entry).specialKind;
}
function promptTemplateEntryEnabled(entry) {
  return promptTemplateEntryMeta(entry).enabledResult;
}
function promptTemplateEntryLabel(entry) {
  return (
    String((entry && entry._catName) || '') +
    '.' +
    String((entry && entry.comment) || (entry && entry.name) || (entry && entry.id) || '')
  );
}

function promptTemplateCurrent() {
  var char = getChar(),
    session = char ? getActiveSession(char.id) : null;
  return { char: char, session: session };
}
function promptTemplateMessageIndex(session, value) {
  var length = session && Array.isArray(session.msgs) ? session.msgs.length : 0,
    index = value == null ? length - 1 : Number(value);
  if (!Number.isFinite(index)) index = length - 1;
  if (index < 0) index = length + index;
  return Math.max(0, Math.min(Math.max(0, length - 1), Math.floor(index)));
}
function promptTemplateLive(char, session, messageId) {
  var current = promptTemplateCurrent();
  // Borrowed-character generation still owns variables in the active chat.
  if (current.char && current.session === session) char = current.char;
  return {
    charId: String((char && char.id) || ''),
    owner: {
      sessionId: String((session && session.id) || ''),
      messageIndex: promptTemplateMessageIndex(session, messageId),
    },
  };
}
function promptTemplateOwnerKey(char, session) {
  return String((char && char.id) || '') + '|' + String((session && session.id) || '');
}
// Initial variables hold while the books in effect are the ones they were read from.
function promptTemplateInitialSource(char, session) {
  return _worldBookRevision + JSON.stringify(promptTemplateEnabledLoreBooks(char, session));
}
function promptTemplateUpdateInitialOwner(transaction, source) {
  if (transaction.cancelled) return;
  var key = promptTemplateOwnerKey(transaction.char, transaction.session),
    next = cloneData(transaction.initial) || {},
    current = _promptTemplateInitialByOwner.get(key);
  if (current) {
    promptTemplateSyncVariableView(current.value, next);
    current.source = source;
  } else _promptTemplateInitialByOwner.set(key, { value: next, source: source });
}
// The last initial variables read for a chat; `current` asks only for ones its books still back.
function promptTemplateOwnerInitial(char, session, current) {
  var row = _promptTemplateInitialByOwner.get(promptTemplateOwnerKey(char, session));
  return row && (!current || row.source === promptTemplateInitialSource(char, session)) ? row.value : null;
}
function promptTemplateInjectionSnapshot(char, session) {
  var stored = _promptTemplateStickyInjections.get(promptTemplateOwnerKey(char, session)),
    out = new Map();
  if (stored)
    stored.forEach(function (rows, key) {
      out.set(
        key,
        new Map(
          Array.from(rows.entries()).map(function (pair) {
            return [pair[0], cloneData(pair[1])];
          })
        )
      );
    });
  return out;
}
function promptTemplateScopeRead(live, type, option) {
  try {
    return hostWriteGetVariables(live, Object.assign({ type: type }, option || {}));
  } catch {
    return {};
  }
}
// A message with no variables of its own starts from the ones stored on the message before it.
function promptTemplatePreviousMessageVariables(char, session, messageId) {
  var index = promptTemplateMessageIndex(session, messageId);
  return promptTemplateScopeRead(promptTemplateLive(char, session, index), 'message', { message_id: index });
}
function promptTemplateFindVariables(transaction, key, messageId) {
  var length = transaction.session && Array.isArray(transaction.session.msgs) ? transaction.session.msgs.length : 0,
    end = messageId == null ? length : Number(messageId);
  if (!Number.isFinite(end)) end = length;
  if (end < 0) end = length + end;
  end = Math.max(0, Math.min(length, Math.floor(end)));
  for (var at = end - 1; at >= 0; at--) {
    var value = promptTemplateScopeRead(transaction.live, 'message', { message_id: at });
    if (key == null || promptTemplateGet(value, key) != null) return cloneData(value);
  }
  return cloneData(transaction.initial);
}
function promptTemplateCreateTransaction(char, session, messageId, env, swipeId) {
  var index = promptTemplateMessageIndex(session, messageId),
    live = promptTemplateLive(char, session, index),
    messageRow = (session && session.msgs && session.msgs[index]) || {},
    selectedSwipe =
      swipeId == null
        ? Math.max(0, Number(messageRow.swipeId ?? messageRow.swipe_id) || 0)
        : Math.max(0, Number(swipeId) || 0),
    global = promptTemplateScopeRead(live, 'global'),
    local = promptTemplateScopeRead(live, 'chat'),
    canonicalMessage = promptTemplateScopeRead(live, 'message', { message_id: index, swipe_id: selectedSwipe }),
    message = canonicalMessage,
    dirty = new Set();
  if (!Object.keys(message).length && index > 0) {
    message = promptTemplatePreviousMessageVariables(char, session, index - 1);
    if (Object.keys(message).length) dirty.add('message');
  }
  return {
    char: char,
    session: session,
    messageId: index,
    messageSwipeId: selectedSwipe,
    live: live,
    env: env || {},
    isDryRun: !!(env && (env.isDryRun || env.dryRun)),
    preview: !!(env && env.preview),
    regexes: env && env.preview ? promptTemplatePreviewRegexes() : null,
    scopes: { global: global, local: local, message: message },
    bases: {
      global: cloneData(global),
      local: cloneData(local),
      message: cloneData(canonicalMessage),
    },
    initial: {},
    cache: {},
    cacheDeletes: [],
    cacheReset: false,
    variablesView: null,
    variablesViewBase: null,
    messageTargets: new Map(),
    dirty: dirty,
    injections: promptTemplateInjectionSnapshot(char, session),
    deferInjected: false,
    injectedReads: [],
    activated: [],
    forcedEntries: new Map(),
    processed: new Map(),
    activeEvaluations: 0,
    inactiveWaiters: [],
    savePromise: null,
    stscriptRunToken: null,
    scriptNumbers: false,
    messagePending: false,
    closed: false,
  };
}
// A bare string in an options slot names the option it sets.
var PROMPT_TEMPLATE_OPTION_WORDS = {
  old: 'results',
  new: 'results',
  fullcache: 'results',
  nx: 'flags',
  xx: 'flags',
  nxs: 'flags',
  xxs: 'flags',
  n: 'flags',
  cache: 'scope',
  global: 'scope',
  local: 'scope',
  message: 'scope',
  initial: 'scope',
};
function promptTemplateOptionWord(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PROMPT_TEMPLATE_OPTION_WORDS, value)
    ? PROMPT_TEMPLATE_OPTION_WORDS[value]
    : '';
}
function promptTemplateVariableOptions(options) {
  var word = promptTemplateOptionWord(options);
  if (word === 'scope') return { scope: options, inscope: options, outscope: options };
  if (word) return { [word]: options };
  if (typeof options === 'boolean') return { dryRun: options };
  return Object.assign({}, objectRecord(options) || {});
}
// Variable writes merge by appending arrays and deep-merging objects; any other value replaces.
function promptTemplateMergeValue(old, value) {
  if (Array.isArray(value)) return (Array.isArray(old) ? cloneData(old) : []).concat(cloneData(value));
  return objectRecord(value) ? promptTemplateMerge(objectRecord(old) || {}, value) : value;
}
// nx/xx test the composed cache and nxs/xxs the target scope; any other flag sets no condition (null).
function promptTemplateWriteCondition(flags, hasCache, hasScoped) {
  if (flags === 'nx' || flags === 'xx') return (flags === 'nx') !== hasCache;
  if (flags === 'nxs' || flags === 'xxs') return (flags === 'nxs') !== hasScoped;
  return null;
}
function promptTemplateComposeVariables(transaction) {
  var out = promptTemplateMerge(
    promptTemplateMerge(promptTemplateMerge(transaction.scopes.global, transaction.initial), transaction.scopes.local),
    transaction.scopes.message
  );
  if (transaction.cacheReset) out = {};
  transaction.cacheDeletes.forEach(function (path) {
    promptTemplateDelete(out, path);
  });
  return promptTemplateMerge(out, transaction.cache);
}
function promptTemplateCaptureVariableView(transaction, base, next, path) {
  if (promptTemplateSame(base, next)) return;
  path = path || [];
  if (Array.isArray(base) || Array.isArray(next) || !objectRecord(base) || !objectRecord(next)) {
    if (path.length) promptTemplateCacheSet(transaction, path, next);
    else {
      transaction.cacheReset = true;
      transaction.cache = cloneData(next) || {};
      transaction.cacheDeletes = [];
    }
    return;
  }
  var keys = new Set(Object.keys(base).concat(Object.keys(next)));
  keys.forEach(function (key) {
    var child = path.concat(key);
    if (!Object.prototype.hasOwnProperty.call(next, key)) promptTemplateCacheDelete(transaction, child);
    else if (!Object.prototype.hasOwnProperty.call(base, key)) promptTemplateCacheSet(transaction, child, next[key]);
    else promptTemplateCaptureVariableView(transaction, base[key], next[key], child);
  });
}
function promptTemplateSyncVariableView(target, source) {
  Object.keys(target).forEach(function (key) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) delete target[key];
  });
  Object.keys(source).forEach(function (key) {
    target[key] = cloneData(source[key]);
  });
}
function promptTemplateRefreshVariables(transaction) {
  if (transaction.variablesView && transaction.variablesViewBase)
    promptTemplateCaptureVariableView(transaction, transaction.variablesViewBase, transaction.variablesView, []);
  var out = promptTemplateComposeVariables(transaction);
  if (transaction.variablesView) {
    promptTemplateSyncVariableView(transaction.variablesView, out);
    transaction.variablesViewBase = cloneData(out);
    return transaction.variablesView;
  }
  return out;
}
function promptTemplateVariablesView(transaction) {
  if (!transaction.variablesView) {
    transaction.variablesView = promptTemplateComposeVariables(transaction);
    transaction.variablesViewBase = cloneData(transaction.variablesView);
  }
  return transaction.variablesView;
}
// The newest message whose role matches (a role filter searches the whole chat, otherwise the search starts at the
// transaction's message) and, for reads, that holds variables.
function promptTemplateLastMessageWith(transaction, rows, filter, getter) {
  for (var at = filter.role === undefined ? transaction.messageId : rows.length - 1; at >= 0; at--) {
    var role = String((rows[at] && rows[at].role) || 'assistant');
    if (filter.role !== undefined && filter.role !== 'any' && role !== filter.role) continue;
    if (
      getter &&
      !Object.keys(promptTemplateScopeRead(transaction.live, 'message', { message_id: at, swipe_id: filter.swipe_id }))
        .length
    )
      continue;
    return at;
  }
  return undefined;
}
function promptTemplateMessageFilter(transaction, filter, getter) {
  filter = objectRecord(filter) || {};
  var rows = transaction.session && Array.isArray(transaction.session.msgs) ? transaction.session.msgs : [],
    index;
  if (filter.id !== undefined) {
    index = transaction.scriptNumbers ? hostWriteScriptMessageIndex(transaction.session, filter.id) : Number(filter.id);
    if (!transaction.scriptNumbers && index < 0) index = rows.length + index;
  } else if (filter.role !== undefined || getter)
    index = promptTemplateLastMessageWith(transaction, rows, filter, getter);
  else index = transaction.messagePending ? null : transaction.messageId;
  if (!Number.isInteger(index) || index < 0 || index >= rows.length) return null;
  var message = rows[index] || {},
    swipe = filter.swipe_id == null ? messageActiveSwipeIndex(message) : Math.floor(Number(filter.swipe_id) || 0),
    length = Array.isArray(message.swipes) ? message.swipes.length : 1;
  if (swipe < 0) swipe = length + swipe;
  return { id: index, swipe: Math.max(0, swipe) };
}
function promptTemplateMessageRecord(transaction, filter, getter) {
  var target = promptTemplateMessageFilter(transaction, filter, getter);
  if (!target) return null;
  var key = target.id + '|' + target.swipe,
    row = transaction.messageTargets.get(key);
  if (!row) {
    var value = promptTemplateScopeRead(transaction.live, 'message', { message_id: target.id, swipe_id: target.swipe });
    row = { messageId: target.id, swipeId: target.swipe, scope: value, base: cloneData(value), dirty: false };
    transaction.messageTargets.set(key, row);
  }
  return row;
}
function promptTemplateScope(transaction, scope, options, getter) {
  scope = String(scope || 'cache').toLowerCase();
  if (scope === 'chat') scope = 'local';
  if (scope === 'cache') return promptTemplateRefreshVariables(transaction);
  if (scope === 'initial') return transaction.initial;
  if (scope === 'message' && options && options.withMsg) {
    var record = promptTemplateMessageRecord(transaction, options.withMsg, getter);
    return record ? record.scope : {};
  }
  return transaction.scopes[scope] || promptTemplateRefreshVariables(transaction);
}
// Cache paths are arrays already resolved against the composed variables, as upstream resolves them on cacheVars.
function promptTemplateCacheSet(transaction, path, value) {
  if (path == null) {
    transaction.cacheReset = true;
    transaction.cache = objectRecord(value) || Array.isArray(value) ? cloneData(value) : {};
    transaction.cacheDeletes = [];
    return;
  }
  promptTemplateSet(transaction.cache, path, cloneData(value));
  var id = JSON.stringify(path);
  transaction.cacheDeletes = transaction.cacheDeletes.filter(function (deleted) {
    return JSON.stringify(deleted) !== id;
  });
}
function promptTemplateCacheDelete(transaction, path) {
  if (path == null) {
    transaction.cacheReset = true;
    transaction.cache = {};
    transaction.cacheDeletes = [];
    return;
  }
  promptTemplateDelete(transaction.cache, path);
  transaction.cacheDeletes.push(path);
}
function promptTemplateCacheStore(transaction, path, value) {
  if (value === undefined) promptTemplateCacheDelete(transaction, path);
  else promptTemplateCacheSet(transaction, path, value);
}
function promptTemplateMarkVariableDirty(transaction, scope, options) {
  if (transaction.cancelled) return;
  if (scope === 'message' && options && options.withMsg) {
    var record = promptTemplateMessageRecord(transaction, options.withMsg, false);
    if (record) {
      record.dirty = true;
      _promptTemplatePublicPending.add(transaction);
    }
    return;
  }
  if (['global', 'local', 'message'].includes(scope)) {
    transaction.dirty.add(scope);
    _promptTemplatePublicPending.add(transaction);
  }
}
function promptTemplateGetVariable(transaction, key, options) {
  options = promptTemplateVariableOptions(options);
  if (options.noCache) promptTemplateRefreshCanonical(transaction, true);
  var store = promptTemplateScope(transaction, options.scope, options, true),
    value = key == null ? store : promptTemplateGet(store, key);
  if (options.index !== undefined && options.index !== '')
    value = promptTemplateGet(
      typeof value === 'string' ? (promptTemplateOptionalJSON(value) ?? value) : value,
      options.index
    );
  var fallback = Object.prototype.hasOwnProperty.call(options, 'defaults') ? options.defaults : options.default_value,
    resolved = value === undefined ? fallback : value,
    scope = String(options.scope || 'cache').toLowerCase();
  if (
    !options.clone &&
    resolved &&
    typeof resolved === 'object' &&
    ['global', 'local', 'chat', 'message'].includes(scope)
  )
    promptTemplateMarkVariableDirty(transaction, scope === 'chat' ? 'local' : scope, options);
  return options.clone ? cloneData(resolved) : resolved;
}
function promptTemplateSetVariable(transaction, key, value, options) {
  options = promptTemplateVariableOptions(options);
  if (transaction.isDryRun && !transaction.preview && options.dryRun !== true) return undefined;
  if (options.noCache) promptTemplateRefreshCanonical(transaction, true);
  var scope = String(options.scope || 'message').toLowerCase(),
    results = options.results || options.result;
  if (scope === 'chat') scope = 'local';
  if (!['global', 'local', 'message', 'cache', 'initial'].includes(scope))
    throw new Error('不支持的 Prompt Template 变量作用域：' + scope);
  var cache = promptTemplateRefreshVariables(transaction),
    cachePath = key == null ? null : promptTemplatePath(key, cache),
    cacheRoot = key == null ? cache : promptTemplateGet(cache, cachePath),
    scopedRoot = promptTemplateGetVariable(
      transaction,
      key,
      Object.assign({}, options, { scope: scope, index: undefined, noCache: false, clone: true })
    ),
    write = promptTemplateVariableWrite(cacheRoot, scopedRoot, cloneData(value), options, key == null);
  if (!write) return undefined;
  if (scope !== 'cache') promptTemplateStoreVariable(transaction, scope, key, write.storedNext, options);
  promptTemplateCacheStore(transaction, cachePath, write.cacheNext);
  var result = results === 'old' ? cloneData(write.old) : results === 'fullcache' ? null : cloneData(write.next),
    full = promptTemplateRefreshVariables(transaction);
  return results === 'fullcache' ? full : result;
}
// An indexed write edits a copy of its root (a JSON string root is parsed); a root that is no container starts
// over as an array for a numeric index and as an object otherwise.
function promptTemplateIndexedRoot(root, index) {
  var data = typeof root === 'string' ? (promptTemplateOptionalJSON(root) ?? {}) : cloneData(root);
  return objectRecord(data) || Array.isArray(data) ? data : /^\d+$/.test(String(index)) ? [] : {};
}
// What a set writes into the composed cache and into its target scope, or null when its flags refuse the write.
// A whole-store write (no key) merges an object value into both roots.
function promptTemplateVariableWrite(cacheRoot, scopedRoot, next, options, whole) {
  var indexed = options.index !== undefined && options.index !== '',
    cacheData = indexed ? promptTemplateIndexedRoot(cacheRoot, options.index) : cacheRoot,
    scopeData = indexed ? promptTemplateIndexedRoot(scopedRoot, options.index) : scopedRoot,
    old = indexed ? promptTemplateGet(cacheData, options.index) : cacheRoot,
    hasCache = whole && !indexed ? Object.keys(cacheRoot).length > 0 : old !== undefined,
    hasScoped = (indexed ? promptTemplateGet(scopeData, options.index) : scopedRoot) !== undefined,
    flags = String(options.flags || '').toLowerCase();
  if (promptTemplateWriteCondition(flags, hasCache, hasScoped) === false) return null;
  if (options.merge) next = promptTemplateMergeValue(old, next);
  if (indexed) {
    [cacheData, scopeData].forEach(function (data) {
      if (next === undefined) promptTemplateDelete(data, options.index);
      else promptTemplateSet(data, options.index, next);
    });
    return {
      old: old,
      next: next,
      cacheNext: typeof cacheRoot === 'string' ? JSON.stringify(cacheData) : cacheData,
      storedNext: typeof scopedRoot === 'string' ? JSON.stringify(scopeData) : scopeData,
    };
  }
  if (whole && next !== undefined)
    return {
      old: old,
      next: next,
      cacheNext: Object.assign({}, objectRecord(cacheRoot) || {}, objectRecord(next) || {}),
      storedNext: Object.assign({}, objectRecord(scopedRoot) || {}, objectRecord(next) || {}),
    };
  return { old: old, next: next, cacheNext: next, storedNext: next };
}
function promptTemplateStoreVariable(transaction, scope, key, value, options) {
  var store = promptTemplateScope(transaction, scope, options, false),
    root = value === undefined ? {} : value;
  if (key != null) {
    if (value === undefined) promptTemplateDelete(store, key);
    else promptTemplateSet(store, key, value);
  } else if (scope === 'initial') transaction.initial = root;
  else if (scope === 'message' && options.withMsg) {
    var record = promptTemplateMessageRecord(transaction, options.withMsg, false);
    if (record) record.scope = root;
  } else transaction.scopes[scope] = root;
  promptTemplateMarkVariableDirty(transaction, scope, options);
}
function promptTemplateDeleteVariable(transaction, key, index, options) {
  if (options === undefined && objectRecord(index)) {
    options = index;
    index = undefined;
  }
  options = promptTemplateVariableOptions(options);
  var old = promptTemplateGetVariable(transaction, key, options);
  if (index == null) return promptTemplateSetVariable(transaction, key, undefined, options);
  var next = cloneData(old);
  if (Array.isArray(next)) {
    var at = next.indexOf(index);
    if (at < 0) return undefined;
    next.splice(at, 1);
  } else if (objectRecord(next)) delete next[String(index)];
  else if (typeof next === 'string' && typeof index === 'string') {
    var found = next.indexOf(index);
    if (found < 0) return undefined;
    next = next.slice(0, found) + next.slice(found + index.length);
  } else return undefined;
  return promptTemplateSetVariable(transaction, key, next, options);
}
function promptTemplateInsertVariable(transaction, key, value, index, options) {
  options = promptTemplateVariableOptions(options);
  var current = promptTemplateGetVariable(transaction, key, options),
    target = cloneData(current);
  if (Array.isArray(target)) {
    var at = index == null ? target.length : Number(index);
    if (at < 0) at = target.length + at;
    target.splice(Math.max(0, Math.min(target.length, at)), 0, value);
  } else if (objectRecord(target) && index != null) {
    var exists = Object.prototype.hasOwnProperty.call(target, String(index)),
      flags = String(options.flags || '');
    if ((flags.includes('nx') && exists) || (flags.includes('xx') && !exists)) return undefined;
    target[String(index)] = value;
  } else if (typeof target === 'string') {
    var place = index == null ? target.length : Number(index);
    if (typeof index === 'string') {
      place = target.indexOf(index);
      if (place < 0) return undefined;
    }
    if (place < 0) place = target.length + place;
    target = target.slice(0, place) + String(value) + target.slice(place);
  } else return undefined;
  return promptTemplateSetVariable(transaction, key, target, options);
}
function promptTemplateChangeVariable(transaction, key, value, options, direction) {
  options = promptTemplateVariableOptions(options);
  var inscope = options.inscope || options.scope || 'cache',
    outscope = options.outscope || options.scope || 'message',
    flags = String(options.flags || 'n'),
    raw = promptTemplateGetVariable(transaction, key, {
      scope: inscope,
      index: options.index,
      withMsg: options.withMsg,
      noCache: options.noCache,
    }),
    cacheExists = promptTemplateGetVariable(transaction, key, { scope: 'cache' }) !== undefined;
  // Unlike a set, a change refuses flags that are not conditions.
  if (flags && flags !== 'n' && promptTemplateWriteCondition(flags, cacheExists, raw !== undefined) !== true)
    return undefined;
  var next = Number(raw === undefined ? (options.defaults ?? 0) : raw) || 0;
  next += direction * (value === undefined ? 1 : Number(value) || 0);
  if (options.min != null) next = Math.max(next, Number(options.min));
  if (options.max != null) next = Math.min(next, Number(options.max));
  return promptTemplateSetVariable(transaction, key, next, {
    scope: outscope,
    index: options.index,
    withMsg: options.withMsg,
    results: options.results,
    dryRun: options.dryRun,
    flags: 'n',
  });
}
function promptTemplateSame(left, right) {
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return left === right;
  }
}
function promptTemplateApplyDelta(base, next, latest) {
  if (promptTemplateSame(base, next)) return cloneData(latest);
  if (!objectRecord(base) || !objectRecord(next)) return cloneData(next);
  var out = objectRecord(latest) ? cloneData(latest) : {},
    keys = new Set(Object.keys(base).concat(Object.keys(next)));
  keys.forEach(function (key) {
    if (!promptTemplateSafeKey(key)) return;
    if (!Object.prototype.hasOwnProperty.call(next, key)) {
      delete out[key];
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(base, key)) {
      out[key] = cloneData(next[key]);
      return;
    }
    if (!promptTemplateSame(base[key], next[key])) out[key] = promptTemplateApplyDelta(base[key], next[key], out[key]);
  });
  return out;
}
// The stored variable scope a transaction scope reads and writes.
function promptTemplateScopeTarget(transaction, scope) {
  var target = { type: scope === 'local' ? 'chat' : scope };
  if (scope === 'message') {
    target.message_id = transaction.messageId;
    target.swipe_id = transaction.messageSwipeId;
  }
  return target;
}
function promptTemplateCanonicalScope(transaction, scope) {
  var target = promptTemplateScopeTarget(transaction, scope),
    value = promptTemplateScopeRead(transaction.live, target.type, target);
  if (scope === 'message' && !Object.keys(value).length && transaction.messageId > 0)
    value = promptTemplatePreviousMessageVariables(transaction.char, transaction.session, transaction.messageId - 1);
  return value;
}
function promptTemplateRefreshCanonical(transaction, preserveDirty) {
  ['global', 'local', 'message'].forEach(function (scope) {
    var latest = promptTemplateCanonicalScope(transaction, scope),
      value =
        preserveDirty && transaction.dirty.has(scope)
          ? promptTemplateApplyDelta(transaction.bases[scope], transaction.scopes[scope], latest)
          : latest;
    transaction.scopes[scope] = value;
    transaction.bases[scope] = cloneData(latest);
  });
  transaction.messageTargets.forEach(function (row) {
    var latest = promptTemplateScopeRead(transaction.live, 'message', {
        message_id: row.messageId,
        swipe_id: row.swipeId,
      }),
      value = preserveDirty && row.dirty ? promptTemplateApplyDelta(row.base, row.scope, latest) : latest;
    row.scope = value;
    row.base = cloneData(latest);
  });
}
// The transaction copied the chat and global variables before the prompt was built; its templates run after the
// build's macros and read what those wrote. Names a template already wrote keep the template's value. A build that
// commits nothing hands over its own copies, which reach this transaction only.
function promptTemplateAdoptMacroVariables(run) {
  var transaction = run.transaction,
    state = run.macroState;
  run.macroState = null;
  if (!state) return;
  [
    ['global', state.globalVars],
    ['local', state.vars],
  ].forEach(function (row) {
    var scope = row[0],
      latest = state.commit === false ? row[1] : promptTemplateCanonicalScope(transaction, scope);
    transaction.scopes[scope] = promptTemplateApplyDelta(transaction.bases[scope], transaction.scopes[scope], latest);
    transaction.bases[scope] = cloneData(latest);
  });
}
function promptTemplateCanonicalSnapshot(transaction) {
  return {
    global: cloneData(transaction.scopes.global),
    local: cloneData(transaction.scopes.local),
    message: cloneData(transaction.scopes.message),
  };
}
function promptTemplateRebaseAfterExternal(transaction, before) {
  promptTemplateRefreshCanonical(transaction);
  ['global', 'local', 'message'].forEach(function (scope) {
    var previous = before[scope] || {},
      latest = transaction.scopes[scope] || {},
      keys = new Set(Object.keys(previous).concat(Object.keys(latest)));
    keys.forEach(function (key) {
      if (promptTemplateSame(previous[key], latest[key])) return;
      if (latest[key] === undefined) promptTemplateCacheDelete(transaction, [key]);
      else promptTemplateCacheSet(transaction, [key], latest[key]);
    });
  });
  if (transaction.variablesView) {
    var current = promptTemplateComposeVariables(transaction);
    promptTemplateSyncVariableView(transaction.variablesView, current);
    transaction.variablesViewBase = cloneData(current);
  }
}
async function promptTemplateFlush(transaction, close) {
  if (!transaction || transaction.closed) return;
  if (transaction.preview) {
    if (close) {
      transaction.closed = true;
      if (transaction.releaseSignal) transaction.releaseSignal();
      _promptTemplatePublicPending.delete(transaction);
    }
    return;
  }
  // The reply being written holds no variables; what was set for it goes nowhere.
  var dirty = Array.from(transaction.dirty).filter(function (scope) {
      return scope !== 'message' || !transaction.messagePending;
    }),
    dirtyTargets = Array.from(transaction.messageTargets.values()).filter(function (row) {
      return row.dirty;
    }),
    writes = [],
    write = function (merged, target) {
      writes.push(Promise.resolve(hostWriteReplaceVariables(transaction.live, merged, target)));
    };
  dirty.forEach(function (scope) {
    var latest = promptTemplateCanonicalScope(transaction, scope),
      merged = promptTemplateApplyDelta(transaction.bases[scope], transaction.scopes[scope], latest);
    transaction.scopes[scope] = merged;
    write(merged, promptTemplateScopeTarget(transaction, scope));
  });
  dirtyTargets.forEach(function (row) {
    var target = { type: 'message', message_id: row.messageId, swipe_id: row.swipeId },
      merged = promptTemplateApplyDelta(
        row.base,
        row.scope,
        promptTemplateScopeRead(transaction.live, 'message', target)
      );
    row.scope = merged;
    write(merged, target);
  });
  await Promise.all(writes);
  if (transaction.cancelled) return;
  if (writes.length) {
    var sections = [];
    if (transaction.dirty.has('global')) sections.push('meta');
    if (transaction.dirty.has('local') || transaction.dirty.has('message') || dirtyTargets.length)
      sections.push('sessions');
    if (sections.length) await saveData(sections.length === 1 ? sections[0] : sections, { urgent: true });
  }
  transaction.dirty.clear();
  dirtyTargets.forEach(function (row) {
    row.dirty = false;
  });
  promptTemplateRefreshCanonical(transaction);
  if (close) {
    transaction.closed = true;
    if (transaction.releaseSignal) transaction.releaseSignal();
  }
  if (close || transaction.activeEvaluations === 0) _promptTemplatePublicPending.delete(transaction);
}
function promptTemplateCancelTransaction(transaction) {
  if (!transaction || transaction.cancelled) return;
  transaction.cancelled = true;
  promptTemplateRollbackInjections(transaction);
  transaction.closed = true;
  transaction.live.cancelled = true;
  if (transaction.releaseSignal) transaction.releaseSignal();
  transaction.dirty.clear();
  transaction.messageTargets.forEach(function (row) {
    row.dirty = false;
  });
  _promptTemplatePublicPending.delete(transaction);
  transaction.inactiveWaiters.splice(0).forEach(function (resolve) {
    resolve();
  });
}
function promptTemplateBindSignal(transaction, signal) {
  if (!signal) return;
  transaction.signal = signal;
  var cancel = function () {
    promptTemplateCancelTransaction(transaction);
  };
  if (signal.aborted) cancel();
  else {
    signal.addEventListener('abort', cancel, { once: true });
    transaction.releaseSignal = function () {
      signal.removeEventListener('abort', cancel);
    };
  }
}
async function promptTemplateWithTransactionLock(transaction, callback) {
  if (!transaction || transaction.closed) return;
  while (transaction.savePromise) await transaction.savePromise;
  if (transaction.closed) return;
  var wrapped,
    operation = Promise.resolve().then(callback);
  wrapped = operation.finally(function () {
    if (transaction.savePromise === wrapped) transaction.savePromise = null;
  });
  transaction.savePromise = wrapped;
  return wrapped;
}
async function promptTemplateSaveTransaction(transaction, close) {
  return promptTemplateWithTransactionLock(transaction, function () {
    return promptTemplateFlush(transaction, close);
  });
}
async function promptTemplateCommit(transaction) {
  return promptTemplateSaveTransaction(transaction, true);
}
async function promptTemplateSavePublicWhenInactive(transaction) {
  while (transaction && !transaction.cancelled && transaction.activeEvaluations > 0)
    await new Promise(function (resolve) {
      transaction.inactiveWaiters.push(resolve);
    });
  return promptTemplateSaveTransaction(transaction, false);
}
async function promptTemplateTrackedEvaluation(transaction, callback) {
  if (!transaction) return callback();
  if (transaction.cancelled) throw cardFrontendAbortError('EJS 模板');
  while (transaction.savePromise) await transaction.savePromise;
  if (transaction.closed) return callback();
  _promptTemplatePublicPending.add(transaction);
  transaction.activeEvaluations++;
  try {
    return await callback();
  } finally {
    transaction.activeEvaluations = Math.max(0, transaction.activeEvaluations - 1);
    if (transaction.activeEvaluations === 0) {
      var waiters = transaction.inactiveWaiters.splice(0);
      waiters.forEach(function (resolve) {
        resolve();
      });
      var hasDirty =
        transaction.dirty.size ||
        Array.from(transaction.messageTargets.values()).some(function (row) {
          return row.dirty;
        });
      if (!hasDirty) _promptTemplatePublicPending.delete(transaction);
    }
  }
}

// toastr's levels on the host toast.
function promptTemplateToast() {
  var out = {};
  [
    ['success', 'ok'],
    ['error', 'err'],
    ['warning', 'info'],
    ['info', 'info'],
  ].forEach(function (pair) {
    out[pair[0]] = function (value) {
      if (typeof toast === 'function') toast(String(value || ''), pair[1]);
    };
  });
  return out;
}
function promptTemplateFindCharacter(current, name) {
  var rows = typeof D !== 'undefined' && D && Array.isArray(D.characters) ? D.characters.filter(Boolean) : [];
  if (name == null || name === '' || name === 'current') return current || null;
  if (typeof name === 'number') return rows[name] || null;
  return (
    rows.find(function (row) {
      return String((row && row.id) || '') === String(name) || promptTemplateMatches(row && row.name, name);
    }) || null
  );
}
function promptTemplateCharacterData(char, name) {
  var found = arguments.length > 1 ? promptTemplateFindCharacter(char, name) : char;
  return found ? cloneData(found) : null;
}
function promptTemplateCharacterDefine(char) {
  if (!char) return null;
  var example = String(char.mes_example || char.message_example || '').trim();
  if (example.startsWith('<START>')) example = example.slice(7).trim();
  example = example.replace('<START>', '```\n```');
  if (example && example.includes('```')) example += '\n```';
  return {
    name: String(char.name || ''),
    description: String(char.description || ''),
    personality: String(char.personality || ''),
    scenario: String(char.scenario || ''),
    first_message: String(char.first_mes || char.first_message || ''),
    message_example: example,
    creator_notes: String(char.creator_notes || ''),
    creatorcomment: String(char.creatorcomment || ''),
    system_prompt: String(char.system_prompt || ''),
    post_history_instructions: String(char.post_history_instructions || ''),
    alternate_greetings: cloneData(char.alternate_greetings || []),
    depth_prompt: cloneData(char.depth_prompt),
    creator: String(char.creator || ''),
  };
}
function promptTemplateWorldBook() {
  return (typeof D !== 'undefined' && D && D.worldBook) || {};
}
function promptTemplateWorldInfoData(char, name) {
  var worldBook = promptTemplateWorldBook(),
    categories = Array.isArray(worldBook.categories) ? worldBook.categories : [],
    rows = [];
  categories.forEach(function (category) {
    if (name !== undefined && (name === '' || String((category && category.name) || '') !== String(name))) return;
    ((category && category.entries) || []).forEach(function (entry) {
      rows.push(wbRuntimeEntry(entry, category));
    });
  });
  return rows;
}
function promptTemplateOfficialUid(entry) {
  var uid = Number(entry && entry.id);
  if (Number.isFinite(uid)) return uid;
  var value =
      String((entry && entry._catId) || (entry && entry._catName) || '') + '|' + String((entry && entry.id) || ''),
    hash = 2166136261;
  for (var i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return hash >>> 0;
}
function promptTemplateOfficialPosition(entry) {
  var raw = entry && entry.sourcePosition,
    n = Number(raw);
  if (raw !== '' && raw != null && Number.isFinite(n) && n >= 0 && n <= 7) return n;
  var positions = {
    before_char: 0,
    after_char: 1,
    an_top: 2,
    an_bottom: 3,
    at_depth: 4,
    em_top: 5,
    em_bottom: 6,
    outlet: 7,
  };
  return positions[String((entry && entry.position) || '')] ?? 1;
}
function promptTemplateOfficialRole(entry) {
  var raw = entry && entry._raw,
    source = raw && raw.role;
  if (source == null && raw && raw.extensions) source = raw.extensions.role;
  if (source == null) return null;
  var role = String(source).toLowerCase();
  return role === 'user' || role === '1' ? 1 : role === 'assistant' || role === '2' ? 2 : 0;
}
// The entry settings SillyTavern also mirrors into extensions, in extensions order.
function promptTemplateWorldInfoSettings(entry, raw) {
  return {
    position: promptTemplateOfficialPosition(entry),
    excludeRecursion: !!entry.excludeRecursion,
    displayIndex: Number(raw.displayIndex ?? raw.display_index ?? entry.displayIndex ?? 0),
    probability: Number(entry.probability ?? 100),
    useProbability: entry.useProbability !== false,
    depth: Number(entry.depth ?? 4),
    selectiveLogic: Number(entry.selectiveLogic ?? 0),
    group: String(entry.group || ''),
    groupOverride: !!entry.groupOverride,
    groupWeight: Number(entry.groupWeight ?? 100),
    preventRecursion: !!entry.preventRecursion,
    delayUntilRecursion: entry.delayUntilRecursion || false,
    scanDepth: entry.scanDepth == null ? null : Number(entry.scanDepth),
    matchWholeWords: entry.matchWholeWords == null ? null : !!entry.matchWholeWords,
    useGroupScoring: entry.useGroupScoring == null ? null : !!entry.useGroupScoring,
    caseSensitive: entry.caseSensitive == null ? null : !!entry.caseSensitive,
    automationId: String(entry.automationId || ''),
    role: promptTemplateOfficialRole(entry),
    vectorized: !!entry.vectorized,
    sticky: Number(entry.sticky || 0),
    cooldown: Number(entry.cooldown || 0),
    delay: Number(entry.delay || 0),
    matchPersonaDescription: !!entry.matchPersonaDescription,
    matchCharacterDescription: !!entry.matchCharacterDescription,
    matchCharacterPersonality: !!entry.matchCharacterPersonality,
    matchCharacterDepthPrompt: !!entry.matchCharacterDepthPrompt,
    matchScenario: !!entry.matchScenario,
    matchCreatorNotes: !!entry.matchCreatorNotes,
    ignoreBudget: !!entry.ignoreBudget,
  };
}
// Extensions spell the settings in snake_case, except the three upstream keeps in camelCase.
function promptTemplateWorldInfoExtensionKey(field) {
  return /^(?:useProbability|selectiveLogic|ignoreBudget)$/.test(field)
    ? field
    : field.replace(/[A-Z]/g, function (letter) {
        return '_' + letter.toLowerCase();
      });
}
function promptTemplateWorldInfoOfficial(entry) {
  entry = entry || {};
  var raw = objectRecord(entry._raw) || {},
    settings = promptTemplateWorldInfoSettings(entry, raw),
    extensions = Object.assign({}, objectRecord(entry.extensions) || {});
  Object.keys(settings).forEach(function (field) {
    extensions[promptTemplateWorldInfoExtensionKey(field)] = settings[field];
  });
  return {
    uid: promptTemplateOfficialUid(entry),
    key: cloneData(entry.keys || []),
    keysecondary: cloneData(entry.secondary_keys || []),
    comment: String(entry.comment || entry.name || ''),
    content: String(entry.content || ''),
    constant: !!entry.constant,
    vectorized: settings.vectorized,
    selective: !!entry.selective,
    selectiveLogic: settings.selectiveLogic,
    addMemo: !!entry.addMemo,
    order: Number(entry.order ?? 100),
    position: settings.position,
    disable: !entry.enabled,
    excludeRecursion: settings.excludeRecursion,
    preventRecursion: settings.preventRecursion,
    delayUntilRecursion: settings.delayUntilRecursion,
    probability: settings.probability,
    useProbability: settings.useProbability,
    depth: settings.depth,
    group: settings.group,
    groupOverride: settings.groupOverride,
    groupWeight: settings.groupWeight,
    scanDepth: settings.scanDepth,
    caseSensitive: settings.caseSensitive,
    matchWholeWords: settings.matchWholeWords,
    useGroupScoring: settings.useGroupScoring,
    automationId: settings.automationId,
    role: settings.role,
    sticky: settings.sticky,
    cooldown: settings.cooldown,
    delay: settings.delay,
    displayIndex: settings.displayIndex,
    world: String(entry._catName || ''),
    decorators: promptTemplateLines(entry).map(function (line) {
      return String(line).trim();
    }),
    extensions: extensions,
    hash: raw.hash,
    triggers: cloneData(entry.triggers || []),
    characterFilter: wbCharacterFilter(entry.characterFilter) || [],
    characterFilterNames: wbCharacterFilterNames(entry.characterFilter, 'character'),
    characterFilterTags: wbCharacterFilterNames(entry.characterFilter, 'tag'),
    characterFilterExclude: wbCharacterFilterExcludes(entry.characterFilter),
    matchPersonaDescription: settings.matchPersonaDescription,
    matchCharacterDescription: settings.matchCharacterDescription,
    matchCharacterPersonality: settings.matchCharacterPersonality,
    matchCharacterDepthPrompt: settings.matchCharacterDepthPrompt,
    matchScenario: settings.matchScenario,
    matchCreatorNotes: settings.matchCreatorNotes,
    ignoreBudget: settings.ignoreBudget,
  };
}
function promptTemplatePersonaWorld(char) {
  var persona = getActivePersona(char && char.id);
  return String(
    (persona && ((persona.extensions && persona.extensions.world) || persona.world || persona.lorebook)) || ''
  );
}
function promptTemplateDefaultWorldInfoName(char, session) {
  return (
    characterPrimaryBookName(char) ||
    promptTemplatePersonaWorld(char) ||
    String((session && session.tavernHelperChatLorebook) || '')
  );
}
function promptTemplateWorldEntry(char, book, name, session) {
  var explicit = name != null,
    wanted = explicit ? name : book,
    wantedBook = explicit ? book : undefined,
    defaultBook = String(wantedBook || promptTemplateDefaultWorldInfoName(char, session) || ''),
    rows = promptTemplateWorldInfoData(char, defaultBook),
    match = function (row, allowUid) {
      return (
        (allowUid && promptTemplateOfficialUid(row) === wanted) ||
        promptTemplateMatches(row.comment || row.name, wanted)
      );
    },
    found = rows.find(function (row) {
      return match(row, true);
    });
  if (found || (explicit && wantedBook)) return found || null;
  if (typeof wanted === 'number') return null;
  var enabled = promptTemplateEnabledLoreBooks(char, session);
  for (var i = 0; i < enabled.length; i++) {
    if (enabled[i] === defaultBook) continue;
    found = promptTemplateWorldInfoData(char, enabled[i]).find(function (row) {
      return match(row, false);
    });
    if (found) return found;
  }
  return null;
}
function promptTemplatePresetPrompt(name) {
  var raw = completionPresetRawForGeneration('in_use'),
    row =
      raw && Array.isArray(raw.prompts)
        ? raw.prompts.find(function (value) {
            return promptTemplateMatches((value && value.identifier) || (value && value.name), name);
          })
        : null;
  return row ? String(row.content || '') : '';
}
function promptTemplateQuickReplyData(char, session, name) {
  var state = (typeof D !== 'undefined' && D && D.settings && objectRecord(D.settings.quickReply)) || {},
    sets = Array.isArray(state.sets) ? state.sets : [],
    names = (Array.isArray(state.globalSetNames) ? state.globalSetNames : []).concat(
      session && session.quickReply && Array.isArray(session.quickReply.setNames) ? session.quickReply.setNames : [],
      state.characterLinks && Array.isArray(state.characterLinks[char && char.id]) ? state.characterLinks[char.id] : []
    ),
    seen = new Set(),
    links = [];
  names.forEach(function (value) {
    value = String(value || '');
    if (seen.has(value)) return;
    seen.add(value);
    var set = sets.find(function (row) {
      return String((row && row.name) || '') === value;
    });
    if (set) links.push({ set: cloneData(set), isVisible: true });
  });
  if (name === undefined) return links;
  return (
    links.find(function (link) {
      return promptTemplateMatches(link.set && link.set.name, name);
    }) || null
  );
}
// sources holds upstream's positional (chara, global, persona, charaExtra, chat, onlyExisting) switches; only an
// explicit false turns one off.
function promptTemplateEnabledLoreBooks(char, session, sources) {
  var [chara, global, persona, charaExtra, chat, onlyExisting] = [0, 1, 2, 3, 4, 5].map(function (at) {
      return !sources || sources[at] !== false;
    }),
    worldBook = promptTemplateWorldBook(),
    categories = Array.isArray(worldBook.categories) ? worldBook.categories : [],
    names = [],
    push = function (value) {
      value = String(value || '');
      if (value && !names.includes(value)) names.push(value);
    },
    primary = characterPrimaryBookName(char),
    globalIds = new Set((worldBook.globalCategoryIds || []).map(String));
  if (chara) push(primary);
  if (global)
    categories.forEach(function (row) {
      if (globalIds.has(String((row && row.id) || ''))) push(row.name);
    });
  if (persona) push(promptTemplatePersonaWorld(char));
  if (charaExtra)
    categories.forEach(function (row) {
      if (
        ((row && row.boundCharIds) || []).map(String).includes(String((char && char.id) || '')) &&
        String(row.name || '') !== primary &&
        !globalIds.has(String(row.id || ''))
      )
        push(row.name);
    });
  if (chat) push(session && session.tavernHelperChatLorebook);
  return onlyExisting
    ? names.filter(function (name) {
        return categories.some(function (row) {
          return String((row && row.name) || '') === name;
        });
      })
    : names;
}
function promptTemplateEnabledWorldInfoEntries(char, session, sources) {
  var names = promptTemplateEnabledLoreBooks(char, session, sources);
  return promptTemplateWorldInfoData(char).filter(function (entry) {
    return names.includes(String(entry._catName || ''));
  });
}
function promptTemplateWorldEntryKey(entry) {
  return String((entry && entry._catId) || (entry && entry._catName) || '') + '|' + String((entry && entry.id) || '');
}
function promptTemplateSelectionEntry(original) {
  return Object.assign({}, original, {
    keys: original.keys || original.key || [],
    secondary_keys: original.secondary_keys || original.keysecondary || [],
    enabled: original.disable == null ? original.enabled : !original.disable,
    decoratorLines: original.decoratorLines || original.decorators || [],
    position: original.position,
    role: original.role,
  });
}
function promptTemplateWorldKeyMatch(source, key, entry, char, random) {
  key = String(promptTemplateMacroResult(key, char, random) || '').trim();
  if (!key) return false;
  var parsed = wbParseRegexPattern(key);
  if (parsed && parsed.valid) {
    parsed.regex.lastIndex = 0;
    return parsed.regex.test(source);
  }
  var sensitive =
      entry.caseSensitive == null ? !!promptTemplateWorldBook().case_sensitive : entry.caseSensitive === true,
    haystack = sensitive ? String(source) : String(source).toLowerCase(),
    needle = sensitive ? String(key) : String(key).toLowerCase(),
    whole =
      entry.matchWholeWords == null ? !!promptTemplateWorldBook().match_whole_words : entry.matchWholeWords === true;
  if (!whole) return haystack.includes(needle);
  if (/\s/.test(needle)) return haystack.includes(needle);
  return new RegExp('(?:^|\\W)(' + escapeRegexText(String(needle)) + ')(?:$|\\W)').test(haystack);
}
function promptTemplateWorldInfoDepth(entry, top) {
  var position = typeof entry.position === 'number' ? entry.position : promptTemplateOfficialPosition(entry),
    offsets = { 0: 4, 1: 3, 5: 2, 6: 1 },
    depth = Number(entry.depth ?? 4);
  if (position === 4) return depth;
  if (position === 2 || position === 3)
    return Math.max(0, Number(typeof D !== 'undefined' && D && D.settings && D.settings.anDepth) || 0) + depth;
  return offsets[position] == null ? depth : offsets[position] + top;
}
// Sorts in place, deepest insertion first, then by order and newest uid.
function promptTemplateSortWorldInfo(entries) {
  var top = Math.max(
    0,
    ...entries.map(function (entry) {
      return (typeof entry.position === 'number' ? entry.position : promptTemplateOfficialPosition(entry)) === 4
        ? Number(entry.depth || 0)
        : 0;
    })
  );
  return entries.sort(function (a, b) {
    return (
      promptTemplateWorldInfoDepth(b, top) - promptTemplateWorldInfoDepth(a, top) ||
      Number(a.order ?? 100) - Number(b.order ?? 100) ||
      Number(b.uid ?? promptTemplateOfficialUid(b)) - Number(a.uid ?? promptTemplateOfficialUid(a))
    );
  });
}
function promptTemplateWorldInfoScore(source, entry, char) {
  var primary = (entry.keys || []).filter(function (key) {
      return promptTemplateWorldKeyMatch(source, key, entry, char);
    }).length,
    secondary = (entry.secondary_keys || []).filter(function (key) {
      return promptTemplateWorldKeyMatch(source, key, entry, char);
    }).length;
  if (!(entry.keys || []).length) return 0;
  if ((entry.secondary_keys || []).length && Number(entry.selectiveLogic || 0) === 0) return primary + secondary;
  if ((entry.secondary_keys || []).length && Number(entry.selectiveLogic || 0) === 3)
    return secondary === (entry.secondary_keys || []).length ? primary + secondary : primary;
  return primary;
}
function promptTemplateEntryMeetsCondition(entry, condition) {
  return (
    (condition.constant == null || entry.constant === condition.constant) &&
    (condition.disabled == null || !entry.enabled === condition.disabled) &&
    (condition.vectorized == null || !!entry.vectorized === condition.vectorized)
  );
}
// The probability roll comes first and draws from random; key macros draw next.
function promptTemplateEntryActivates(entry, source, condition, char, random) {
  if (!promptTemplateEntryMeetsCondition(entry, condition)) return false;
  if (entry.useProbability && Number(entry.probability) < Math.floor(random() * 100) + 1) return false;
  if (entry.constant || promptTemplateHasDecorator(entry, 'activate')) return true;
  if (promptTemplateHasDecorator(entry, 'dont_activate') || promptTemplateHasDecorator(entry, 'only_preload'))
    return false;
  var primary = (entry.keys || []).map(function (key) {
    return promptTemplateWorldKeyMatch(source, key, entry, char, random);
  });
  if (!primary.some(Boolean)) return false;
  var secondary = entry.secondary_keys || [];
  if (!entry.selective || !secondary.length) return true;
  var matches = secondary.map(function (key) {
      return promptTemplateWorldKeyMatch(source, key, entry, char, random);
    }),
    logic = Number(entry.selectiveLogic || 0);
  if (logic === 0) return matches.some(Boolean);
  if (logic === 1) return !matches.every(Boolean);
  return logic === 2 ? !matches.some(Boolean) : matches.every(Boolean);
}
// One inclusion group keeps one entry: the lowest order when an entry overrides, else the best key score when
// scoring applies, else a weighted roll among the plain entries (which may keep none).
function promptTemplateGroupWinner(rows, source, char, random) {
  if (rows.length === 1) return rows[0];
  if (
    rows.some(function (row) {
      return row.groupOverride;
    })
  ) {
    var orders = rows.map(function (row) {
        return Number(row.order ?? 100);
      }),
      top = Math.min.apply(Math, orders);
    if (top) return rows[orders.indexOf(top)];
  }
  var globalScoring = !!promptTemplateWorldBook().use_group_scoring;
  if (
    rows.some(function (row) {
      return row.useGroupScoring ?? globalScoring;
    })
  ) {
    var scores = rows.map(function (row) {
        return promptTemplateWorldInfoScore(source, promptTemplateSelectionEntry(row), char);
      }),
      best = Math.max.apply(Math, scores);
    if (best) return rows[scores.indexOf(best)];
  }
  var weighted = rows.filter(function (row) {
      return !row.groupOverride && !row.useGroupScoring;
    }),
    total = weighted.reduce(function (sum, row) {
      return sum + Number(row.groupWeight ?? 100);
    }, 0),
    roll = Math.floor(random() * Math.max(1, total)) + 1;
  for (var i = 0; i < weighted.length; i++) {
    roll -= Number(weighted[i].groupWeight ?? 100);
    if (roll <= 0) return weighted[i];
  }
  return null;
}
function promptTemplateSelectActivatedEntries(char, entries, text, condition, random) {
  random = typeof random === 'function' ? random : Math.random;
  condition = objectRecord(condition) || {};
  var source = Array.isArray(text) ? text.map(String).join('\n\n') : String(text == null ? '' : text),
    groups = new Map(),
    selected = [];
  // Every entry's activation test runs before any group is read.
  (Array.isArray(entries) ? entries : [])
    .filter(function (original) {
      return promptTemplateEntryActivates(promptTemplateSelectionEntry(original), source, condition, char, random);
    })
    .forEach(function (original) {
      var group = String(original.group || '');
      if (!group) selected.push(original);
      else if (groups.has(group)) groups.get(group).push(original);
      else groups.set(group, [original]);
    });
  groups.forEach(function (rows) {
    var winner = promptTemplateGroupWinner(rows, source, char, random);
    if (winner) selected.push(winner);
  });
  return promptTemplateSortWorldInfo(selected);
}
function promptTemplateSelectActivated(transaction, text, condition, entries) {
  return promptTemplateSelectActivatedEntries(
    transaction.char,
    entries || promptTemplateEnabledWorldInfoEntries(transaction.char, transaction.session),
    text == null
      ? (transaction.session.msgs || []).map(function (row) {
          return String((row && row.content) || '');
        })
      : text,
    condition,
    transaction.env.random
  );
}
function promptTemplateActivateEntry(transaction, world, uid, force) {
  if (typeof uid === 'boolean' || uid === undefined) {
    force = typeof uid === 'boolean' ? uid : force;
    uid = world;
    world = undefined;
  }
  var entry = promptTemplateWorldEntry(transaction.char, world, uid, transaction.session);
  if (!entry) return null;
  transaction.forcedEntries.set(promptTemplateWorldEntryKey(entry), { entry: cloneData(entry), force: force === true });
  promptTemplateRecordActivated(transaction, entry);
  return cloneData(entry);
}
function promptTemplateRecordActivated(transaction, entry) {
  var key = promptTemplateWorldEntryKey(entry);
  if (
    !transaction.activated.some(function (row) {
      return promptTemplateWorldEntryKey(row) === key;
    })
  )
    transaction.activated.push(cloneData(entry));
}
function promptTemplateActivateByKeywords(transaction, text, condition) {
  condition = objectRecord(condition) || {};
  var rows = promptTemplateSelectActivated(transaction, text, condition);
  rows.forEach(function (entry) {
    promptTemplateActivateEntry(
      transaction,
      entry._catName,
      promptTemplateOfficialUid(entry),
      condition.force === true
    );
  });
  return rows.map(cloneData);
}
function promptTemplateMessageRole(message) {
  var role = String((message && message.role) || '');
  return role === 'user' || role === 'assistant' || role === 'system' ? role : 'system';
}
// `scopes` are a transaction's variables, so text it evaluates reads what its templates wrote before the save.
function promptTemplateMacroResult(value, char, random, scopes) {
  var state = characterMacroStateForChar(char);
  if (state && typeof random === 'function') state.random = random;
  if (state && scopes && state.ecosystem !== 'risu') {
    state.vars = Object.assign({}, scopes.local);
    state.globalVars = Object.assign({}, scopes.global);
  }
  return replaceCharacterMacros(String(value == null ? '' : value), char, displayName('user'), state);
}
function promptTemplateChatText(char, session, message, index) {
  if (!message) return '';
  var content = message.content;
  if (Array.isArray(content))
    content = content
      .filter(function (part) {
        return part && part.type === 'text';
      })
      .map(function (part) {
        return String(part.text || '');
      })
      .join('\n');
  var value = applyRegexScriptsToText(
    String(content == null ? '' : content),
    promptTemplateMessageRole(message),
    'send',
    char,
    { depth: Math.max(0, (session.msgs || []).length - index - 1) }
  ).text;
  value = replaceCharacterMacros(value, char, displayName('user'), characterMacroStateForChar(char));
  return String(value == null ? '' : value);
}
// The chat's messages with their indexes, keeping only one role when role is given.
function promptTemplateRoleMessages(session, role) {
  return (session && Array.isArray(session.msgs) ? session.msgs : [])
    .map(function (message, index) {
      return { message: message, index: index };
    })
    .filter(function (row) {
      return !role || promptTemplateMessageRole(row.message) === role;
    });
}
// Upstream's overloads: (count), (count, role) and (start, end, role); a negative count takes the newest messages.
function promptTemplateChatMessages(char, session, startOrCount, endOrRole, role) {
  var count = arguments.length < 3 ? promptTemplateRoleMessages(session).length : startOrCount,
    selected = [];
  if (endOrRole == null || typeof endOrRole === 'string') {
    var rows = promptTemplateRoleMessages(session, endOrRole);
    if (count > 0) selected = rows.slice(0, count);
    else if (count < 0) selected = rows.slice(count);
  } else if (typeof endOrRole === 'number' && (count > 0 || count < 0))
    selected = promptTemplateRoleMessages(session, role).slice(count, endOrRole);
  return selected.map(function (row) {
    return promptTemplateChatText(char, session, row.message, row.index);
  });
}
function promptTemplateChatMessage(char, session, index, role) {
  var messages = promptTemplateRoleMessages(session, role),
    row = messages[index > -1 ? index : messages.length + index];
  return row ? promptTemplateChatText(char, session, row.message, row.index) : '';
}
function promptTemplateMatchChatMessages(char, session, pattern, options) {
  options = objectRecord(options) || {};
  var messages = promptTemplateChatMessages(char, session, options.start ?? -2, options.end, options.role),
    patterns = Array.isArray(pattern) ? pattern : [pattern];
  return messages.some(function (message) {
    return patterns[options.and === true ? 'every' : 'some'](function (value) {
      return message.match(value) != null;
    });
  });
}
function promptTemplateInjectionUid(key, prompt) {
  var value = String(key || '') + '#' + String(prompt || ''),
    hash = 0xdeadbeef;
  for (var i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 2654435761);
  return String(hash >>> 0);
}
function promptTemplateInject(transaction, key, prompt, options) {
  key = String(key || '');
  if (!transaction.injections.has(key)) transaction.injections.set(key, new Map());
  var uid = String(options.uid || promptTemplateInjectionUid(key, prompt)),
    row = {
      prompt: String(prompt || ''),
      order: options.order == null ? 100 : Number(options.order) || 0,
      sticky: Math.max(0, Number(options.sticky) || 0),
      uid: uid,
    },
    ownerKey = promptTemplateOwnerKey(transaction.char, transaction.session);
  transaction.injections.get(key).set(uid, row);
  if (transaction.preview) return;
  if (!_promptTemplateStickyInjections.has(ownerKey)) _promptTemplateStickyInjections.set(ownerKey, new Map());
  var owner = _promptTemplateStickyInjections.get(ownerKey);
  if (!owner.has(key)) owner.set(key, new Map());
  if (!transaction.injectionWrites) {
    transaction.injectionWrites = [];
    // Generation may already have committed its variables while the request still waits.
    if (transaction.signal)
      transaction.signal.addEventListener(
        'abort',
        function () {
          promptTemplateCancelTransaction(transaction);
        },
        { once: true }
      );
  }
  var stored = owner.get(key),
    written = cloneData(row);
  transaction.injectionWrites.push({
    owner: owner,
    key: key,
    stored: stored,
    uid: uid,
    previous: stored.get(uid),
    written: written,
  });
  stored.set(uid, written);
}
function promptTemplateRollbackInjections(transaction) {
  var ownerKey = promptTemplateOwnerKey(transaction.char, transaction.session);
  (transaction.injectionWrites || [])
    .slice()
    .reverse()
    .forEach(function (write) {
      if (write.stored.get(write.uid) !== write.written) return;
      if (write.previous) write.stored.set(write.uid, write.previous);
      else write.stored.delete(write.uid);
      if (!write.stored.size) write.owner.delete(write.key);
      if (!write.owner.size && _promptTemplateStickyInjections.get(ownerKey) === write.owner)
        _promptTemplateStickyInjections.delete(ownerKey);
    });
  transaction.injectionWrites = [];
}
function promptTemplateDeactivateInjections(transaction) {
  if (transaction.preview) return;
  if (transaction.injectionsReleased || transaction.cancelled) return;
  transaction.injectionsReleased = true;
  var ownerKey = promptTemplateOwnerKey(transaction.char, transaction.session),
    owner = _promptTemplateStickyInjections.get(ownerKey);
  if (!owner) return;
  transaction.injections.forEach(function (rows, key) {
    var stored = owner.get(key);
    if (!stored) return;
    rows.forEach(function (_, uid) {
      var row = stored.get(uid);
      if (!row) return;
      row.sticky = Number(row.sticky || 0) - 1;
      if (row.sticky < 0) stored.delete(uid);
    });
    if (!stored.size) owner.delete(key);
  });
  if (!owner.size) _promptTemplateStickyInjections.delete(ownerKey);
}
// While a request is generated, reading an injection leaves a placeholder by default, so what a later template injects
// under the key is still included; promptTemplateApplyInjected fills it in at the end.
function promptTemplateInjected(transaction, key, postprocess, outlet) {
  key = String(key || '');
  if (outlet === undefined ? transaction.deferInjected : outlet === true) {
    if (!(Array.isArray(postprocess) && postprocess.length)) return '{{outletPromptsInjected:' + key + '}}';
    transaction.injectedReads.push({ key: key, postprocess: postprocess.slice() });
    return '{{outletPromptsInjectedPP:' + (transaction.injectedReads.length - 1) + '}}';
  }
  var map = transaction.injections.get(key);
  if (!map) return '';
  var value = Array.from(map.values())
    .sort(function (a, b) {
      return a.order - b.order;
    })
    .map(function (row) {
      return row.prompt;
    })
    .join('\n');
  (Array.isArray(postprocess) ? postprocess : []).forEach(function (row) {
    if (row && row.search !== undefined) value = value.replace(row.search, row.replace == null ? '' : row.replace);
  });
  return value;
}
// `open` holds the keys being filled in: an injection that reads its own key finds nothing there.
function promptTemplateApplyInjected(transaction, value, open) {
  open = open || [];
  return String(value == null ? '' : value).replace(
    /\{\{outletPromptsInjected(PP)?:(.+?)\}\}/g,
    function (_, read, key) {
      var row = read ? transaction.injectedReads[Number(key)] : { key: key };
      return row && !open.includes(row.key)
        ? promptTemplateApplyInjected(
            transaction,
            promptTemplateInjected(transaction, row.key, row.postprocess, false),
            open.concat(row.key)
          )
        : '';
    }
  );
}
async function promptTemplateExecuteRun(command, owner, abort, nested) {
  stscriptBeginRun({ nested: nested, owner: owner });
  try {
    var result = await stscriptRunAndFlush(function () {
      return executeStscript(String(command || ''), {
        abortController: abort,
        handleParserErrors: false,
        handleExecutionErrors: false,
        source: 'prompt-template',
      });
    });
    return String(result && result.pipe !== undefined ? result.pipe : result == null ? '' : result);
  } finally {
    stscriptEndRun();
  }
}
// Host STScript remains a dry-run placeholder; card network effects run normally.
function promptTemplatePreviewSkipped(transaction, label) {
  var marker = '[预览未执行：EJS ' + label + ']',
    notes = transaction.env.previewNotes;
  if (notes && !notes.includes(marker)) notes.push(marker);
  return marker;
}
// Resolves to the request's replay key, or to null when it has none; returns null for a request that cannot be
// keyed: one built from a Request object, carrying its own signal, or with a body that is not finite.
function promptTemplateNetworkRequestKey(request, input, observed) {
  if (!(typeof input === 'string' || input instanceof URL) || observed.signal) return null;
  var body = observed.body;
  try {
    var bodyKey = null;
    if (request.body) {
      if (typeof body === 'string') bodyKey = body;
      else if (!(body instanceof URLSearchParams || body instanceof ArrayBuffer || ArrayBuffer.isView(body)))
        return null;
    }
    var fields = [
        request.url,
        request.method,
        Array.from(request.headers),
        request.mode,
        request.credentials,
        request.cache,
        request.redirect,
        request.referrer,
        request.referrerPolicy,
        request.integrity,
        request.keepalive,
      ],
      key =
        request.body && typeof body !== 'string'
          ? request
              .clone()
              .arrayBuffer()
              .then(function (bytes) {
                return JSON.stringify(fields.concat([Array.from(new Uint8Array(bytes))]));
              })
          : Promise.resolve(JSON.stringify(fields.concat([bodyKey])));
    return key.catch(function () {
      return null;
    });
  } catch {
    // A signature failure must never retry the caller's already-normalized parameters.
    return null;
  }
}
function promptTemplateAnySignal(signals) {
  if (signals.length < 2) return signals[0];
  var controller = new AbortController();
  signals.forEach(function (source) {
    if (source.aborted) controller.abort(source.reason);
    else
      source.addEventListener(
        'abort',
        function () {
          controller.abort(source.reason);
        },
        { once: true }
      );
  });
  return controller.signal;
}
// Only finite responses that nobody has read are kept for replay.
function promptTemplateReplayableResponse(response) {
  return (
    response.type !== 'opaque' &&
    response.type !== 'opaqueredirect' &&
    !response.bodyUsed &&
    !(response.body && response.body.locked) &&
    !/event-stream|ndjson|json-seq/i.test(response.headers.get('content-type') || '')
  );
}
// The fetch EJS locals see: it follows the transaction's abort signal and, inside a network run, replays the
// responses its preview captured while the requests keep matching slot by slot. A request occupies its own
// sequence slot, even when two calls have identical arguments. Only clonable, finite response bodies are replayed.
// Native clones retain URL/status/headers and body errors; neither capture nor replay drains the response before
// handing it to the template.
function promptTemplateNetworkFetch(transaction, run, nativeFetch) {
  function replayCheck(cached, keyPromise) {
    // Finite upload signatures may finish out of order. Compare slots in invocation order so a
    // mismatch also prevents later slots from replaying, without serializing native requests.
    run.replayCheck = (run.replayCheck || Promise.resolve()).then(async function () {
      var key = keyPromise ? await keyPromise : null,
        reusable = run.replay && run.active && !transaction.cancelled && cached && key !== null && cached.key === key;
      if (!reusable) run.replay = false;
      return reusable;
    });
    return run.replayCheck;
  }
  function capture(slot, keyPromise, response, signal) {
    if (!run.active || transaction.cancelled || !promptTemplateReplayableResponse(response)) return;
    var captured = response.clone();
    Promise.all([keyPromise, captured.body ? captured.clone().arrayBuffer() : null]).then(
      function (values) {
        if (values[0] !== null && run.active && !transaction.cancelled && !(signal && signal.aborted))
          run.entries[slot] = { key: values[0], response: captured };
      },
      function () {
        /* A failed body is delivered by the native response, never cached as a success. */
      }
    );
  }
  // Let the native dictionary conversion read each caller property once, including inherited/non-enumerable
  // fields and one-shot HeadersInit. The observer only remembers values for replay eligibility.
  function observe(init, observed) {
    if (init == null || (typeof init !== 'object' && typeof init !== 'function')) return init;
    return new Proxy(init, {
      get: function (target, name) {
        var value = Reflect.get(target, name, target);
        if (name === 'body' || name === 'signal') observed[name] = value;
        return value;
      },
    });
  }
  return async function (input, init) {
    if (transaction.cancelled || (transaction.signal && transaction.signal.aborted))
      throw cardFrontendAbortError('EJS 模板');
    var observed = {},
      request = new Request(input, run ? observe(init, observed) : init),
      slot = run ? run.cursor++ : -1,
      keyPromise = run ? promptTemplateNetworkRequestKey(request, input, observed) : null,
      signal = promptTemplateAnySignal([transaction.signal, request.signal].filter(Boolean));
    if (signal && signal.aborted) throw signal.reason;
    if (run && run.replay) {
      var cached = run.source[slot],
        match = replayCheck(cached, keyPromise);
      if (cached && keyPromise) {
        var reusable = await match;
        if (transaction.cancelled) throw cardFrontendAbortError('EJS 模板');
        if (signal && signal.aborted) throw signal.reason;
        if (reusable) {
          var replay = cached.response.clone();
          run.entries[slot] = cached;
          return replay;
        }
      }
    }
    // New requests start in this task; finite-body signature capture runs alongside the native request.
    var response = await nativeFetch(request, signal ? { signal: signal } : undefined);
    if (run && keyPromise) capture(slot, keyPromise, response, signal);
    return response;
  };
}
// Constructed XHR, WebSocket and EventSource resources close when the transaction aborts.
function promptTemplateAbortableConstructor(transaction, name, Native) {
  return new Proxy(Native, {
    construct: function (target, args, newTarget) {
      if (transaction.cancelled) throw cardFrontendAbortError('EJS 模板');
      var resource = Reflect.construct(target, args, newTarget),
        signal = transaction.signal;
      if (!signal) return resource;
      var cancel = function () {
          if (name === 'XMLHttpRequest') resource.abort();
          else resource.close();
        },
        release = function () {
          // A load handler may already have started the next XHR before the old loadend fires.
          if (name === 'XMLHttpRequest' && resource.readyState !== 0 && resource.readyState !== 4) return;
          signal.removeEventListener('abort', cancel);
        };
      if (signal.aborted) cancel();
      else signal.addEventListener('abort', cancel, { once: true });
      if (typeof resource.addEventListener !== 'function') return resource;
      if (name === 'XMLHttpRequest') {
        // XHR instances can start another request after loadend removed the previous listener.
        resource.addEventListener('loadstart', function () {
          if (signal.aborted) cancel();
          else signal.addEventListener('abort', cancel, { once: true });
        });
        resource.addEventListener('loadend', release);
      } else resource.addEventListener('close', release, { once: true });
      return resource;
    },
  });
}
function promptTemplateNetwork(transaction) {
  var host = globalThis,
    run = transaction.env.networkRun && transaction.env.networkRun.key !== null ? transaction.env.networkRun : null,
    shadows = {};
  if (typeof host.fetch === 'function')
    shadows.fetch = promptTemplateNetworkFetch(transaction, run, host.fetch.bind(host));
  ['XMLHttpRequest', 'WebSocket', 'EventSource'].forEach(function (name) {
    if (typeof host[name] === 'function')
      shadows[name] = promptTemplateAbortableConstructor(transaction, name, host[name]);
  });
  // This facade is local to EJS locals. Host fetch, modules, DOM resources and navigation are untouched.
  var facade = new Proxy(host, {
    get: function (target, key) {
      if (key === 'window' || key === 'globalThis' || key === 'self') return facade;
      if (Object.prototype.hasOwnProperty.call(shadows, key)) return shadows[key];
      var value = Reflect.get(target, key, target);
      if (value === host) return facade;
      // Window methods require their original receiver; constructors retain native identity and static fields.
      return typeof value === 'function' && !value.prototype ? value.bind(target) : value;
    },
  });
  shadows.window = shadows.globalThis = shadows.self = facade;
  return shadows;
}
async function promptTemplateExecute(command, transaction) {
  if (transaction.preview) return promptTemplatePreviewSkipped(transaction, '中的 STScript');
  return promptTemplateWithTransactionLock(transaction, async function () {
    await promptTemplateFlush(transaction, false);
    var before = promptTemplateCanonicalSnapshot(transaction),
      owner = {
        charId: String((transaction.char && transaction.char.id) || ''),
        sessionId: String((transaction.session && transaction.session.id) || ''),
      },
      currentRun = typeof _qrTop === 'object' ? _qrTop : null,
      sameRun = transaction.stscriptRunToken && transaction.stscriptRunToken === currentRun;
    try {
      if (sameRun && typeof _stscriptVarNest === 'number' && _stscriptVarNest > 0)
        return await promptTemplateExecuteRun(command, owner, currentRun.abort, true);
      return await qrRunTop(
        function (runAbort, runOwner) {
          return promptTemplateExecuteRun(command, runOwner, runAbort, false);
        },
        new StscriptAbortController(),
        owner
      );
    } finally {
      promptTemplateRebaseAfterExternal(transaction, before);
    }
  });
}
function promptTemplateScopedEjsTemplate(transaction) {
  var facade = Object.create(EjsTemplate);
  Object.keys(EjsTemplate).forEach(function (key) {
    if (typeof EjsTemplate[key] !== 'function') return;
    facade[key] = function () {
      if (transaction.cancelled) throw cardFrontendAbortError('EJS 模板');
      return EjsTemplate[key].apply(this, arguments);
    };
  });
  facade.saveVariables = async function (context) {
    var target = (context && _promptTemplatePublicTransactions.get(context)) || transaction;
    return promptTemplateSaveTransaction(target, false);
  };
  // Explicit contexts and evalTemplate's implicit context keep the parent's owner and network lifetime.
  facade.prepareContext = function (env, messageId) {
    if (transaction.cancelled) throw cardFrontendAbortError('EJS 模板');
    var next = Object.assign({}, objectRecord(env) || {}, {
      signal: transaction.signal,
      networkRun: transaction.env.networkRun,
    });
    if (transaction.preview) {
      next.preview = true;
      next.previewNotes = transaction.env.previewNotes;
    }
    return promptTemplatePrepareContextFor(transaction.char, transaction.session, next, messageId, {
      scriptNumbers: transaction.scriptNumbers,
    });
  };
  facade.evalTemplate = async function (content, data, options) {
    if (transaction.cancelled) throw cardFrontendAbortError('EJS 模板');
    return EjsTemplate.evalTemplate(content, data == null ? await facade.prepareContext() : data, options);
  };
  if (transaction.preview) {
    // A preview cannot change template features.
    facade.setFeatures = facade.resetFeatures = function () {
      return promptTemplateFeatureSnapshot();
    };
  }
  return facade;
}
// A context's env copy, with a stored world info entry in SillyTavern's shape.
function promptTemplateContextEnv(env) {
  var next = Object.assign({}, env || {});
  if (next.world_info && next.world_info._catName) next.world_info = promptTemplateWorldInfoOfficial(next.world_info);
  return next;
}
async function promptTemplateContext(transaction, env) {
  if (!transaction.contextPromise) {
    transaction.contextPromise = promptTemplateCreateContext(transaction, env);
    return transaction.contextPromise;
  }
  var context = await transaction.contextPromise,
    next = promptTemplateContextEnv(env);
  Object.keys(next).forEach(function (key) {
    if (typeof context[key] !== 'function') context[key] = next[key];
  });
  return context;
}
// Host-owned effects refuse to run once the transaction is cancelled.
function promptTemplateGuarded(transaction, operation) {
  return function () {
    if (transaction.cancelled) throw cardFrontendAbortError('EJS 模板');
    return operation.apply(this, arguments);
  };
}
var PROMPT_TEMPLATE_GUARDED_FUNCTIONS = [
  'activewi',
  'activateWorldInfo',
  'activateWorldInfoByKeywords',
  'activateRegex',
  'injectPrompt',
  'setVariableSchema',
  'execute',
  'define',
  'patchVariables',
];
function promptTemplateScopedOptions(options, field, scope) {
  return scope ? Object.assign(promptTemplateVariableOptions(options), { [field]: scope }) : options;
}
function promptTemplateChangeBinder(direction) {
  return function (transaction, scope) {
    return function (key, value, options) {
      var scoped = promptTemplateScopedOptions(options, 'outscope', scope);
      return promptTemplateChangeVariable(transaction, key, value === undefined ? 1 : value, scoped, direction);
    };
  };
}
// Each family has an unscoped function that passes its options through and Local/Global/Message forms that pin the
// scope (inc/dec pin the output scope). Every family but get writes, so its functions are guarded.
var PROMPT_TEMPLATE_VARIABLE_FAMILIES = {
  set: {
    name: 'setvar',
    prefix: 'set',
    bind: function (transaction, scope) {
      return function (key, value, options) {
        return promptTemplateSetVariable(transaction, key, value, promptTemplateScopedOptions(options, 'scope', scope));
      };
    },
  },
  get: {
    name: 'getvar',
    prefix: 'get',
    read: true,
    bind: function (transaction, scope) {
      return function (key, options) {
        return promptTemplateGetVariable(transaction, key, promptTemplateScopedOptions(options, 'scope', scope));
      };
    },
  },
  inc: { name: 'incvar', prefix: 'inc', bind: promptTemplateChangeBinder(1) },
  dec: { name: 'decvar', prefix: 'dec', bind: promptTemplateChangeBinder(-1) },
  del: {
    name: 'delvar',
    prefix: 'del',
    bind: function (transaction, scope) {
      return function (key, index, options) {
        // The scoped forms also read a boolean or an option word in the index slot as the options.
        if (
          scope &&
          options === undefined &&
          (objectRecord(index) || typeof index === 'boolean' || promptTemplateOptionWord(index))
        ) {
          options = index;
          index = undefined;
        }
        return promptTemplateDeleteVariable(
          transaction,
          key,
          index,
          promptTemplateScopedOptions(options, 'scope', scope)
        );
      };
    },
  },
  ins: {
    name: 'insvar',
    prefix: 'insert',
    bind: function (transaction, scope) {
      return function (key, value, index, options) {
        var scoped = promptTemplateScopedOptions(options, 'scope', scope);
        return promptTemplateInsertVariable(transaction, key, value, index, scoped);
      };
    },
  },
};
function promptTemplateVariableApi(transaction, families) {
  var api = {};
  families.forEach(function (name) {
    var family = PROMPT_TEMPLATE_VARIABLE_FAMILIES[name];
    [undefined, 'local', 'global', 'message'].forEach(function (scope) {
      var operation = family.bind(transaction, scope),
        key = scope ? family.prefix + scope.charAt(0).toUpperCase() + scope.slice(1) + 'Var' : family.name;
      api[key] = family.read ? operation : promptTemplateGuarded(transaction, operation);
    });
  });
  return api;
}
// Template includes run on the caller's context as tracked evaluations, with their data merged in first.
function promptTemplateInclude(transaction, context, data, render) {
  return promptTemplateTrackedEvaluation(transaction, async function () {
    promptTemplateMergeContext(context, data || {});
    return render();
  });
}
function promptTemplateIncludeApi(transaction, context, char, session) {
  var getWorldInfo = async function (book, entry, data) {
      if (objectRecord(entry) && !promptTemplateRegex(entry)) {
        data = entry;
        entry = book;
        book = undefined;
      }
      var row = promptTemplateWorldEntry(char, book, entry, session);
      if (!row) return '';
      return promptTemplateInclude(transaction, context, data, function () {
        promptTemplateMergeContext(context, { world_info: promptTemplateWorldInfoOfficial(row) });
        var source = String(row.content || '');
        source = promptTemplateMacroResult(
          applyRegexScriptsToText(source, 'worldbook', 'send', char).text,
          char,
          transaction.env.random,
          transaction.scopes
        );
        return promptTemplateEval(source, context, { when: promptTemplateEntryLabel(row) });
      });
    },
    getChara = async function (name, template, data) {
      var found = promptTemplateFindCharacter(char, name);
      if (!found) return '';
      if (objectRecord(template)) {
        data = template;
        template = PROMPT_TEMPLATE_DEFAULT_CHAR_DEFINE;
      }
      return promptTemplateInclude(transaction, context, data, async function () {
        promptTemplateMergeContext(context, promptTemplateCharacterDefine(found));
        promptTemplateMergeContext(context, { chara_name: String(found.name || '') });
        var value = await promptTemplateEval(
          String(template == null ? PROMPT_TEMPLATE_DEFAULT_CHAR_DEFINE : template),
          context,
          { when: String(found.name || name || '') }
        );
        if (isRisuCharacter(found)) {
          if (!chatBoxHeld(found.id)) await ensureChatBoxes([found.id]);
          var sourceSession = getActiveSession(found.id);
          return risuRenderCBSInWorker(value, found, session, {
            contextSession: sourceSession,
            state: createRisuMacroState(found, sourceSession),
            userName: displayName('user'),
          });
        }
        return replaceCharacterMacros(value, found, displayName('user'));
      });
    },
    getPresetPrompt = async function (name, data) {
      return promptTemplateInclude(transaction, context, data, async function () {
        promptTemplateMergeContext(context, { prompt_name: name });
        return promptTemplateMacroResult(
          await promptTemplateEval(promptTemplatePresetPrompt(name), context, { when: String(name || '') }),
          char,
          transaction.env.random,
          transaction.scopes
        );
      });
    },
    getQuickReply = async function (name, label, data) {
      var link = promptTemplateQuickReplyData(char, session, name),
        set = link && link.set,
        reply =
          set && Array.isArray(set.qrList)
            ? set.qrList.find(function (row) {
                return promptTemplateMatches(row.label || row.id, label);
              })
            : null;
      if (!reply) return '';
      return promptTemplateInclude(transaction, context, data, async function () {
        promptTemplateMergeContext(context, { qr_name: name, qr_label: label });
        return promptTemplateMacroResult(
          await promptTemplateEval(String(reply.message || reply.text || ''), context, {
            when: String(name || '') + '.' + String(label || ''),
          }),
          char,
          transaction.env.random,
          transaction.scopes
        );
      });
    };
  return {
    getWorldInfo: getWorldInfo,
    getwi: getWorldInfo,
    getChara: getChara,
    getchar: getChara,
    getchr: getChara,
    getPresetPrompt: getPresetPrompt,
    getpreset: getPresetPrompt,
    getprp: getPresetPrompt,
    getQuickReply: getQuickReply,
    getqr: getQuickReply,
  };
}
// The context's host functions for characters, world info, chat history, dynamic regex and prompt injection.
function promptTemplateHostApi(transaction, context, char, session) {
  var activateWorldInfo = async function (world, uid, force) {
    var row = promptTemplateActivateEntry(transaction, world, uid, force);
    return row ? promptTemplateWorldInfoOfficial(row) : null;
  };
  return {
    getCharaData: function (name) {
      return promptTemplateCharacterData(promptTemplateFindCharacter(char, name));
    },
    getCharData: function (name) {
      return context.getCharaData(name);
    },
    getWorldInfoData: async function (name) {
      return promptTemplateSortWorldInfo(
        promptTemplateWorldInfoData(
          char,
          name === undefined ? promptTemplateDefaultWorldInfoName(char, session) : name
        ).map(promptTemplateWorldInfoOfficial)
      );
    },
    getQuickReplyData: function (name) {
      return promptTemplateQuickReplyData(char, session, name);
    },
    getWorldInfoActivatedData: async function (name, keyword, condition) {
      return promptTemplateSelectActivated(
        transaction,
        keyword,
        condition,
        promptTemplateWorldInfoData(char, name)
      ).map(promptTemplateWorldInfoOfficial);
    },
    getEnabledWorldInfoEntries: async function (...sources) {
      return promptTemplateSortWorldInfo(
        promptTemplateEnabledWorldInfoEntries(char, session, sources).map(promptTemplateWorldInfoOfficial)
      );
    },
    selectActivatedEntries: function (entries, keyword, condition) {
      return promptTemplateSelectActivatedEntries(char, entries, keyword, condition, transaction.env.random);
    },
    activewi: activateWorldInfo,
    activateWorldInfo: activateWorldInfo,
    getChatMessage: function (id, role) {
      return promptTemplateChatMessage(char, session, Number(id) || 0, role);
    },
    getChatMessages: function (startOrCount, endOrRole, role) {
      return arguments.length
        ? promptTemplateChatMessages(char, session, startOrCount, endOrRole, role)
        : promptTemplateChatMessages(char, session);
    },
    activateRegex: function (pattern, replace, options) {
      var previous = _promptTemplateRegexRevision;
      promptTemplateActivateRegex(pattern, replace, options, promptTemplateRegexTable(transaction));
      if (transaction.renderRevision === previous) transaction.renderRevision = _promptTemplateRegexRevision;
    },
    injectPrompt: function (key, prompt, order, sticky, uid) {
      promptTemplateInject(transaction, key, prompt, { order: order, sticky: sticky, uid: uid });
    },
    getPromptsInjected: function (key, postprocess, outlet) {
      return promptTemplateInjected(transaction, key, postprocess, outlet);
    },
    activateWorldInfoByKeywords: async function (text, condition) {
      return promptTemplateActivateByKeywords(transaction, text, condition).map(promptTemplateWorldInfoOfficial);
    },
    getEnabledLoreBooks: function (...sources) {
      return promptTemplateEnabledLoreBooks(char, session, sources);
    },
    hasPromptsInjected: function (key) {
      return transaction.injections.has(String(key || ''));
    },
    matchChatMessages: function (pattern, options) {
      return promptTemplateMatchChatMessages(char, session, pattern, options);
    },
    jsonPatch: promptTemplateJsonPatch,
    parseJSON: promptTemplateParseJSON,
    setVariableSchema: function (schema) {
      transaction.variableSchema = schema;
      return schema;
    },
  };
}
// Variable tools; evalTemplate sits among them to keep upstream's context key order.
function promptTemplateVariableTools(transaction, context, char, session) {
  return {
    patchVariables: function (key, change, options) {
      options = promptTemplateVariableOptions(options);
      var operations = typeof change === 'string' ? promptTemplateParseJSON(change) : change;
      if (!Array.isArray(operations)) throw new Error('JSON Patch 必须是操作数组');
      var next = promptTemplateJsonPatch(promptTemplateGetVariable(transaction, key, options), operations);
      return promptTemplateSetVariable(transaction, key, next, options);
    },
    applyVarYamlAnnotate: function (key) {
      var value =
        key == null ? promptTemplateRefreshVariables(transaction) : promptTemplateGetVariable(transaction, key);
      return promptTemplateYaml().stringifyYaml(value);
    },
    evalTemplate: async function (content, data, options) {
      return promptTemplateInclude(transaction, context, data, async function () {
        return promptTemplateMacroResult(
          await promptTemplateEval(content, context, { options: options || {} }),
          char,
          transaction.env.random,
          transaction.scopes
        );
      });
    },
    findVariables: function (key, messageId) {
      return promptTemplateFindVariables(transaction, key, messageId == null ? session.msgs.length : messageId);
    },
  };
}
function promptTemplateLastRoleIndex(session, role) {
  for (var i = session.msgs.length - 1; i >= 0; i--) if (session.msgs[i] && session.msgs[i].role === role) return i;
  return -1;
}
async function promptTemplateCreateContext(transaction, env) {
  if (!transaction.preview) promptTemplateSelectRegexOwner(transaction.char, transaction.session);
  var char = transaction.char || {},
    session = transaction.session || {},
    user = displayName('user'),
    assistant = canonicalCharacterName(char),
    context = promptTemplateContextEnv(env);
  // Object.assign reads each getter once, after faker has loaded; context keys keep upstream's order.
  Object.assign(
    context,
    {
      _: typeof YeyuMvuVendor === 'object' ? YeyuMvuVendor._ : window._,
      $: window.jQuery || window.$,
      z: typeof YeyuMvuVendor === 'object' ? YeyuMvuVendor.z : window.z,
      toastr: transaction.preview
        ? { success: function () {}, error: function () {}, warning: function () {}, info: function () {} }
        : promptTemplateToast(),
      console: console,
    },
    promptTemplateHostApi(transaction, context, char, session),
    {
      get variables() {
        return promptTemplateVariablesView(transaction);
      },
      execute: function (command) {
        return promptTemplateExecute(command, transaction);
      },
      get SillyTavern() {
        return cardFrontendSillyTavernContext(char, session);
      },
      faker: await promptTemplateLoadFaker(),
      userName: user,
      assistantName: assistant,
      charName: assistant,
      chatId: String(session.id || ''),
      characterId: String(char.id || ''),
      charAvatar: promptAvatarSrc('char', char),
      userAvatar: promptAvatarSrc('user', char),
      charLoreBook: characterPrimaryBookName(char),
      userLoreBook: promptTemplatePersonaWorld(char),
      chatLoreBook: String(session.tavernHelperChatLorebook || ''),
      get lastUserMessageId() {
        return promptTemplateLastRoleIndex(session, 'user');
      },
      get lastUserMessage() {
        var id = context.lastUserMessageId;
        return id >= 0 ? String(session.msgs[id].content || '') : '';
      },
      get lastCharMessageId() {
        return promptTemplateLastRoleIndex(session, 'assistant');
      },
      get lastCharMessage() {
        var id = context.lastCharMessageId;
        return id >= 0 ? String(session.msgs[id].content || '') : '';
      },
      get lastMessageId() {
        return session.msgs.length - 1;
      },
      get model() {
        return String(resolveApiRoute('chat', { settings: transaction.env.promptSettings }).model || '');
      },
    }
  );
  Object.assign(
    context,
    promptTemplateIncludeApi(transaction, context, char, session),
    {
      // A preview's definitions stay on its own context.
      define: function (name, value, merge) {
        var defines = transaction.preview ? context : _promptTemplateDefines,
          old = promptTemplateGet(defines, name);
        if (merge) value = promptTemplateMergeValue(old, value);
        if (!transaction.preview) promptTemplateSet(_promptTemplateDefines, name, value);
        promptTemplateSet(context, name, value);
        return old;
      },
    },
    promptTemplateNetwork(transaction),
    promptTemplateVariableApi(transaction, ['set', 'get', 'inc', 'dec']),
    promptTemplateVariableTools(transaction, context, char, session),
    promptTemplateVariableApi(transaction, ['del', 'ins']),
    { EjsTemplate: promptTemplateScopedEjsTemplate(transaction) }
  );
  // Guard only host-owned effects; library placeholders and user definitions rely on identity.
  PROMPT_TEMPLATE_GUARDED_FUNCTIONS.forEach(function (key) {
    context[key] = promptTemplateGuarded(transaction, context[key]);
  });
  // A generation's templates draw Math.random() from its round, so a preview and the send it shows compute the same
  // values. Only template code sees this Math; the page's own Math is untouched.
  if (typeof transaction.env.random === 'function')
    context.Math = Object.create(Math, { random: { value: transaction.env.random } });
  if (transaction.preview && transaction.env.previewNotes)
    _promptTemplatePreviewNotes.set(context, transaction.env.previewNotes);
  Object.keys(_promptTemplateDefines).forEach(function (key) {
    context[key] = _promptTemplateDefines[key];
  });
  await cardFrontendAwaitBroadcastEvent(
    'prompt_template_prepare',
    [context],
    transaction.preview
      ? { signal: transaction.signal, dryRun: true, previewNotes: transaction.env.previewNotes }
      : { signal: transaction.signal }
  );
  return context;
}

function promptTemplateCompileOptions(options) {
  options = objectRecord(options) || {};
  var nested = objectRecord(options.options) || {},
    escapeFunction =
      typeof options.escaper === 'function'
        ? options.escaper
        : function (markup) {
            return String(markup == null ? '' : markup);
          };
  return Object.assign(
    {
      async: true,
      client: true,
      _with: true,
      localsName: 'locals',
      outputFunctionName: 'print',
      escape: escapeFunction,
      includer: function (path) {
        return { filename: path, template: '' };
      },
    },
    nested
  );
}
async function promptTemplateCompile(content, options, data) {
  if (typeof ejs !== 'object' || !ejs || typeof ejs.compile !== 'function') throw new Error('EJS 3.1.9 未加载');
  return ejs.compile(String(content == null ? '' : content), promptTemplateCompileOptions(options), data || {});
}
async function promptTemplateEval(content, data, options) {
  if (typeof content !== 'string' || (content.indexOf('<%') < 0 && content.indexOf('&lt;%') < 0)) return content;
  if (data) generationPromptNoteScriptRan(_promptTemplatePreviewNotes.get(data));
  var compile = await promptTemplateCompile(content, options, data),
    result = await compile.call(data || {}, data || {});
  return result == null ? '' : String(result);
}
function promptTemplateSyntaxErrorInfo(content, count) {
  try {
    if (typeof ejs !== 'object' || !ejs) throw new Error('EJS 3.1.9 未加载');
    ejs.compile(String(content || ''), promptTemplateCompileOptions({}));
    return '';
  } catch (error) {
    var lines = String(content || '').split('\n'),
      match = String((error && error.message) || error).match(/:(\d+)\s*$/m),
      line = match ? Number(match[1]) : 1,
      span = Math.max(1, Number(count) || 4),
      from = Math.max(0, line - span),
      to = Math.min(lines.length, line + span);
    return (
      String((error && error.message) || error) +
      '\n' +
      lines
        .slice(from, to)
        .map(function (value, index) {
          return (from + index + 1 === line ? '> ' : '  ') + (from + index + 1) + ' | ' + value;
        })
        .join('\n')
    );
  }
}

// The main page has no YAML global; the MVU vendor loaded at startup carries the YAML implementation.
function promptTemplateYaml() {
  if (typeof YeyuMvuVendor !== 'object' || !YeyuMvuVendor || typeof YeyuMvuVendor.parseYaml !== 'function')
    throw new Error('变量读取组件未加载，请重新打开应用');
  return YeyuMvuVendor;
}
function promptTemplateInitialVariablesError(entry, reason, error) {
  var message = '初始变量条目「' + promptTemplateEntryLabel(entry) + '」' + reason + '，已跳过';
  console.error('[Prompt Template] ' + message, error || '');
  promptTemplateToast().error(message);
}
async function promptTemplateLoadInitialEntries(transaction, entries, env) {
  var booksRead = promptTemplateInitialSource(transaction.char, transaction.session);
  transaction.initial = {};
  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i],
      kind = promptTemplateSpecialKind(entry);
    if (kind !== 'initial_variables' || !promptTemplateEntryEnabled(entry)) continue;
    var context = await promptTemplateContext(transaction, Object.assign({}, env, { world_info: entry })),
      source = await promptTemplateEval(
        promptTemplateMacroResult(
          String(entry.content || ''),
          transaction.char,
          transaction.env.random,
          transaction.scopes
        ),
        context,
        { when: promptTemplateEntryLabel(entry) }
      ),
      value = promptTemplateOptionalJSON(source);
    if (value === undefined)
      try {
        value = promptTemplateYaml().parseYaml(source);
      } catch (error) {
        promptTemplateInitialVariablesError(entry, '无法按 JSON 或 YAML 解析', error);
        continue;
      }
    if (!objectRecord(value)) {
      promptTemplateInitialVariablesError(entry, '内容必须是对象');
      continue;
    }
    transaction.initial = promptTemplateMerge(transaction.initial, value);
  }
  if (!transaction.preview) promptTemplateUpdateInitialOwner(transaction, booksRead);
}
// An @@if decorator gates its entry; a condition that fails or throws skips it. The context may still be
// pending: awaiting it inside the guard skips the entry when building it fails.
async function promptTemplateConditionHolds(entry, condition, context) {
  try {
    return (
      String(
        await promptTemplateEval('<%- !!(' + condition + ') %>', await context, {
          when: promptTemplateEntryLabel(entry) + '.if',
        })
      ).trim() === 'true'
    );
  } catch {
    return false;
  }
}
// Preprocessing evaluates the entry's content and keys once, before world info activation reads them.
async function promptTemplatePreprocessEntry(transaction, row, processed, context) {
  var label = promptTemplateEntryLabel(row);
  processed.content = await promptTemplateEval(
    promptTemplateApplyRegex(
      transaction,
      context,
      promptTemplateWorldInfoSource(transaction, row, context),
      'generate'
    ),
    context,
    { when: label }
  );
  for (var field of ['keys', 'secondary_keys']) {
    processed[field] = [];
    for (var key of row[field] || [])
      processed[field].push(
        await promptTemplateEval(
          promptTemplateApplyRegex(transaction, context, String(key || ''), 'generate'),
          context,
          {
            when: label + '.' + field,
          }
        )
      );
  }
}
// Records whether the entry may take part in this generation and the form world info activation sees.
async function promptTemplatePrepareEntry(transaction, row) {
  var enabled = promptTemplateEntryEnabled(row),
    kind = promptTemplateSpecialKind(row),
    context = await promptTemplateContext(transaction, {
      runType: 'generate',
      world_info: row,
      generateType: transaction.env.generationType || transaction.env.generateType || '',
    }),
    condition = !kind ? promptTemplateDecoratorValue(row, 'if') : '',
    allowed = enabled && condition ? await promptTemplateConditionHolds(row, condition, context) : true,
    plain = enabled && allowed && !kind,
    processed = Object.assign({}, row);
  if (
    plain &&
    (promptTemplateHasDecorator(row, 'preprocessing') || promptTemplateCommentIncludes(row, '[Preprocessing]'))
  )
    await promptTemplatePreprocessEntry(transaction, row, processed, context);
  else if (plain && promptTemplateHasDecorator(row, 'private'))
    processed.content = '<% await (async()=>{%>' + String(row.content || '') + '<%})(); %>';
  transaction.processed.set(promptTemplateWorldEntryKey(row), { allowed: allowed, entry: processed });
  if (
    plain &&
    (row.forceActivate || promptTemplateHasDecorator(row, 'activate')) &&
    !promptTemplateHasDecorator(row, 'dont_activate')
  )
    promptTemplateActivateEntry(transaction, row._catName, promptTemplateOfficialUid(row), true);
}
// Evaluates the preload entries in list order and returns their joined output.
async function promptTemplatePreloadEntries(transaction, entries, env) {
  var output = '';
  for (var entry of entries) {
    var hit = transaction.processed.get(promptTemplateWorldEntryKey(entry)),
      current = (hit && hit.entry) || entry,
      kind = promptTemplateSpecialKind(current),
      wanted =
        !promptTemplateHasDecorator(current, 'dont_preload') &&
        (promptTemplateHasDecorator(current, 'preload') ||
          kind === 'only_preload' ||
          (!_promptTemplateFeatures.preload_only && !kind));
    if (!hit || !hit.allowed || !wanted || !promptTemplateEntryEnabled(current)) continue;
    var value = await promptTemplateEval(
      promptTemplateMacroResult(
        String(current.content || ''),
        transaction.char,
        transaction.env.random,
        transaction.scopes
      ),
      await promptTemplateContext(transaction, Object.assign({}, env, { world_info: current })),
      { when: promptTemplateEntryLabel(current) }
    );
    if (value != null) output += value;
  }
  return output;
}
// A dry-run preparation evaluates as SillyTavern's prompt-preparation pass; a real run preloads.
function promptTemplatePreloadEnv(transaction, preparation) {
  return preparation
    ? {
        runType: 'preparation',
        message_id: undefined,
        swipe_id: undefined,
        is_last: undefined,
        is_user: undefined,
        is_system: undefined,
        name: undefined,
        isDryRun: true,
        generateType: '',
      }
    : { runType: 'preload', generateType: transaction.env.generationType || transaction.env.generateType || '' };
}
async function promptTemplatePrepareEntries(transaction) {
  if (isRisuCharacter(transaction.char)) {
    transaction.entries = [];
    transaction.initial = {};
    return [];
  }
  var entries = promptTemplateEnabledWorldInfoEntries(transaction.char, transaction.session),
    preparation = transaction.isDryRun && !transaction.preview,
    preloadEnv = promptTemplatePreloadEnv(transaction, preparation),
    resetEnv = Object.assign({}, preloadEnv, { world_info: undefined });
  transaction.entries = entries;
  var ownerInitial = promptTemplateOwnerInitial(transaction.char, transaction.session, true);
  if (preparation || !ownerInitial) await promptTemplateLoadInitialEntries(transaction, entries, preloadEnv);
  else transaction.initial = cloneData(ownerInitial);
  for (var row of entries) {
    if (preparation)
      transaction.processed.set(promptTemplateWorldEntryKey(row), { allowed: true, entry: Object.assign({}, row) });
    else await promptTemplatePrepareEntry(transaction, row);
  }
  if (transaction.contextPromise) await promptTemplateContext(transaction, resetEnv);
  var prompts = '';
  if (preparation && _promptTemplateFeatures.generate_loader)
    prompts += await promptTemplateEvalEntries(transaction, 'generate_before', preloadEnv, '', '');
  if (_promptTemplateFeatures.preload_worldinfo) {
    var preloaded = await promptTemplatePreloadEntries(transaction, entries, preloadEnv);
    if (preparation) prompts += preloaded;
  }
  if (preparation) {
    var define = promptTemplateCharacterDefine(transaction.char);
    if (define && (define.description || define.scenario))
      prompts += await promptTemplateEval(
        promptTemplateMacroResult(
          String(define.description || '') + '\n---\n' + String(define.scenario || ''),
          transaction.char,
          transaction.env.random,
          transaction.scopes
        ),
        await promptTemplateContext(transaction, preloadEnv),
        { when: 'preparation.character' }
      );
    if (_promptTemplateFeatures.generate_loader)
      await promptTemplateEvalEntries(transaction, 'generate_after', preloadEnv, prompts, '');
  }
  if (transaction.contextPromise) await promptTemplateContext(transaction, resetEnv);
}
function promptTemplateWorldInfoRuntimeEntry(entry, run) {
  if (!_promptTemplateFeatures.enabled) return entry;
  var kind = promptTemplateSpecialKind(entry);
  if (kind) return null;
  if (promptTemplateHasDecorator(entry, 'only_preload')) return null;
  var transaction = run && run.transaction,
    hit = transaction && transaction.processed.get(promptTemplateWorldEntryKey(entry));
  if (hit && !hit.allowed) return null;
  var next = hit ? hit.entry : entry,
    forced = transaction && transaction.forcedEntries.get(promptTemplateWorldEntryKey(entry));
  if (promptTemplateHasDecorator(next, 'always_enabled')) next = Object.assign({}, next, { enabled: true });
  return forced ? promptTemplateForcedEntry(next, forced.force) : next;
}
// A forced activation always fires; force also lifts the entry out of its group, timing and budget rules.
function promptTemplateForcedEntry(entry, force) {
  return Object.assign({}, entry, {
    enabled: true,
    forceActivate: true,
    dontActivate: false,
    constant: force ? true : entry.constant,
    probability: 100,
    useProbability: false,
    ignoreBudget: force || entry.ignoreBudget,
    group: force ? '' : entry.group,
    triggers: force ? [] : entry.triggers,
    cooldown: force ? 0 : entry.cooldown,
    delay: force ? 0 : entry.delay,
    sticky: force ? 0 : entry.sticky,
    delayUntilRecursion: force ? false : entry.delayUntilRecursion,
    vectorized: force ? false : entry.vectorized,
  });
}
function promptTemplateForcedWorldInfoEntries(run) {
  var transaction = run && run.transaction;
  if (!transaction) return [];
  return Array.from(transaction.forcedEntries.values()).map(function (row) {
    return cloneData(row.entry);
  });
}
// Message phases ('before'/'after') take the [GENERATE:i:*] entries of env.message_id; other phases take the
// entries of their kind whose decorator carries no value.
function promptTemplatePhaseEntries(transaction, kind, messageId) {
  var source = transaction.entries || [],
    isIndex = kind === 'before' || kind === 'after',
    prefix = isIndex ? '[GENERATE:' + messageId + ':' + kind.toUpperCase() + ']' : '',
    out = [];
  for (var i = 0; i < source.length; i++) {
    var hit = transaction.processed.get(promptTemplateWorldEntryKey(source[i]));
    if (!hit || !hit.allowed || !hit.entry) continue;
    var entry = hit.entry,
      meta = promptTemplateEntryMeta(entry);
    if (!meta.specialKind || !meta.enabledResult) continue;
    if (isIndex) {
      if (meta.commentUpper.startsWith(prefix)) out.push(entry);
    } else if (meta.specialKind === kind && !meta.decorators.get(kind)) {
      out.push(entry);
    }
  }
  return out;
}
function promptTemplateWorldInfoSource(transaction, entry, env) {
  return applyRegexScriptsToText(
    promptTemplateMacroResult(
      String(entry.content || ''),
      transaction.char,
      transaction.env.random,
      transaction.scopes
    ),
    'worldbook',
    env && env.runType === 'render' ? 'display' : 'send',
    transaction.char
  ).text;
}
// Evaluates a phase's entries that content activates and returns their joined output; buffer is the generation
// text so far, exposed to them as generateBuffer.
async function promptTemplateEvalEntries(transaction, kind, env, content, buffer) {
  var output = '',
    entries = promptTemplateSelectActivatedEntries(
      transaction.char,
      promptTemplatePhaseEntries(transaction, kind, env.message_id),
      String(content == null ? '' : content),
      { vectorized: false },
      transaction.env.random
    );
  for (var entry of entries) {
    var entryEnv = Object.assign({}, env, { world_info: entry, generateBuffer: String(buffer == null ? '' : buffer) }),
      condition = promptTemplateDecoratorValue(entry, 'if');
    if (
      condition &&
      !(await promptTemplateConditionHolds(entry, condition, promptTemplateContext(transaction, entryEnv)))
    )
      continue;
    var context = await promptTemplateContext(transaction, entryEnv),
      value = await promptTemplateEval(
        promptTemplateApplyRegex(
          transaction,
          context,
          promptTemplateWorldInfoSource(transaction, entry, env),
          kind.startsWith('render') ? 'message' : 'generate',
          { worldinfo: true, html: true }
        ),
        context,
        { when: promptTemplateEntryLabel(entry) }
      );
    if (value != null) output += value;
    promptTemplateRecordActivated(transaction, entry);
  }
  if (transaction.contextPromise)
    await promptTemplateContext(transaction, Object.assign({}, env, { world_info: undefined }));
  return output;
}
function promptTemplateWrapContent(content, before, after) {
  if (!Array.isArray(content))
    return String(before || '') + String(content == null ? '' : content) + String(after || '');
  var parts = content.map(function (part) {
      return objectRecord(part) ? Object.assign({}, part) : part;
    }),
    textIndexes = [];
  parts.forEach(function (part, index) {
    if (part && part.type === 'text') textIndexes.push(index);
  });
  if (!textIndexes.length) {
    if (before) parts.unshift({ type: 'text', text: before });
    if (after) parts.push({ type: 'text', text: after });
    return parts;
  }
  var first = textIndexes[0],
    last = textIndexes[textIndexes.length - 1];
  if (before) parts[first].text = before + String(parts[first].text || '');
  if (after) parts[last].text = String(parts[last].text || '') + after;
  return parts;
}
async function promptTemplatePrepareGeneration(char, session, messageId, env, stscriptRunToken) {
  if (!env || !env.preview) {
    promptTemplateSelectRegexOwner(char, session);
    promptTemplateDeactivateRegex({ message: true });
  }
  if (isRisuCharacter(char)) return { transaction: null, skipProcessing: true, ecosystem: 'risu' };
  var transaction = promptTemplateCreateTransaction(char, session, messageId, env),
    run = {
      transaction: transaction,
      skipProcessing:
        !_promptTemplateFeatures.enabled ||
        (!_promptTemplateFeatures.generate && !_promptTemplateFeatures.generate_loader),
    };
  transaction.stscriptRunToken = stscriptRunToken || null;
  promptTemplateBindSignal(transaction, env && env.signal);
  if (!_promptTemplateFeatures.enabled) return run;
  try {
    await promptTemplatePrepareEntries(transaction);
    return run;
  } catch (error) {
    promptTemplateCancelTransaction(transaction);
    throw error;
  }
}
// One chat message: its [GENERATE:i:BEFORE] output is prepended to every text part, each part is evaluated raw and
// followed by its [GENERATE:i:AFTER] output. Returns the generation buffer with this message added.
async function promptTemplateGenerateMessage(transaction, row, env, collect) {
  var before = _promptTemplateFeatures.generate_loader
      ? await promptTemplateEvalEntries(transaction, 'before', env, '', collect)
      : '',
    content = row.content,
    context = await promptTemplateContext(transaction, env),
    multipart = Array.isArray(content),
    parts = [];
  for (var part of multipart ? content : [content]) {
    if (multipart && (!part || part.type !== 'text')) {
      parts.push(part);
      continue;
    }
    var text = multipart ? part.text : part,
      prompt =
        _promptTemplateFeatures.generate && _promptTemplateFeatures.raw_message_evaluation
          ? await promptTemplateEval(
              promptTemplateApplyRegex(transaction, context, text, 'generate', { role: row.role }),
              context,
              { when: 'generate.' + env.message_id }
            )
          : multipart
            ? String(text || '')
            : String(text == null ? '' : text),
      after = _promptTemplateFeatures.generate_loader
        ? await promptTemplateEvalEntries(transaction, 'after', env, prompt, collect + before + prompt)
        : '';
    parts.push(multipart ? Object.assign({}, part, { text: before + prompt + after }) : before + prompt + after);
    collect += before + prompt + after;
  }
  row.content = multipart ? parts : parts[0];
  return collect;
}
async function promptTemplateProcessGenerationMessages(run, messages) {
  var transaction = run && run.transaction;
  if (!transaction) return messages;
  if (run.skipProcessing) {
    await promptTemplateCommit(transaction);
    return messages;
  }
  if (!transaction.preview) promptTemplateDeactivateRegex({ basic: true });
  promptTemplateAdoptMacroVariables(run);
  transaction.deferInjected = true;
  try {
    var out = (Array.isArray(messages) ? messages : []).map(function (row) {
        return Object.assign({}, row);
      }),
      globalEnv = { runType: 'generate', generateData: { chat: out } },
      overallBefore = _promptTemplateFeatures.generate_loader
        ? await promptTemplateEvalEntries(transaction, 'generate_before', globalEnv, '', '')
        : '',
      collect = overallBefore;
    for (var i = 0; i < out.length; i++)
      collect = await promptTemplateGenerateMessage(
        transaction,
        out[i],
        { runType: 'generate', message_id: i, role: out[i].role, generateData: { chat: out } },
        collect
      );
    await promptTemplateContext(
      transaction,
      Object.assign({}, globalEnv, { message_id: undefined, role: undefined, world_info: undefined })
    );
    var overallAfter = _promptTemplateFeatures.generate_loader
      ? await promptTemplateEvalEntries(transaction, 'generate_after', globalEnv, collect, overallBefore + collect)
      : '';
    transaction.deferInjected = false;
    if (overallBefore && out.length) out[0].content = promptTemplateWrapContent(out[0].content, overallBefore, '');
    if (overallAfter && out.length)
      out[out.length - 1].content = promptTemplateWrapContent(out[out.length - 1].content, '', overallAfter);
    out.forEach(function (row) {
      if (Array.isArray(row.content))
        row.content = row.content.map(function (part) {
          return part && part.type === 'text'
            ? Object.assign({}, part, { text: promptTemplateApplyInjected(transaction, part.text) })
            : part;
        });
      else row.content = promptTemplateApplyInjected(transaction, row.content);
    });
    promptTemplateDeactivateInjections(transaction);
    if (!transaction.preview) {
      promptTemplateDeactivateRegex({ generate: true, basic: true });
      promptTemplateUpdateStatistics(transaction, collect, 'send');
    }
    await promptTemplateCommit(transaction);
    return out;
  } catch (error) {
    // Injections already released by the success path stay released.
    promptTemplateDeactivateInjections(transaction);
    if (!transaction.preview) promptTemplateDeactivateRegex({ generate: true, basic: true });
    await promptTemplateCommit(transaction);
    throw error;
  }
}

function promptTemplateRenderEnv(session, message, index, role) {
  return {
    runType: 'render',
    message_id: index,
    swipe_id: Math.max(0, Number(message && message.swipeId) || 0),
    is_last: index === session.msgs.length - 1,
    is_user: role === 'user',
    is_system: role === 'system',
    name: String((message && message.name) || ''),
  };
}
function promptTemplateHasHtmlRegex(flags) {
  return Array.from(_promptTemplateRegexes.message.values()).some(function (rule) {
    return promptTemplateRegexMatches(rule, 'message', flags);
  });
}
async function promptTemplateEvaluateRender(text, role, char, message, options) {
  if (isRisuCharacter(char)) return String(text == null ? '' : text);
  var current = promptTemplateCurrent(),
    session = current.char && String(current.char.id) === String(char && char.id) ? current.session : null;
  if (!session) return '';
  var renderState = options && options.renderState,
    index = session.msgs.indexOf(message),
    transaction = promptTemplateCreateTransaction(char, session, index < 0 ? session.msgs.length - 1 : index, {
      runType: 'render',
    });
  transaction.renderRevision = _promptTemplateRegexRevision;
  if (renderState) renderState.transaction = transaction;
  promptTemplateBindSignal(transaction, options && options.signal);
  try {
    await promptTemplatePrepareEntries(transaction);
    var env = promptTemplateRenderEnv(session, message, index, role),
      before = _promptTemplateFeatures.render_loader
        ? await promptTemplateEvalEntries(transaction, 'render_before', env, '', '')
        : '',
      context = await promptTemplateContext(transaction, env),
      regexFlags = {
        user: role === 'user',
        assistant: role === 'assistant',
        system: role === 'system',
        depth: session.msgs.length - index - 1,
      },
      value = _promptTemplateFeatures.render
        ? await promptTemplateEval(
            promptTemplateApplyRegex(
              transaction,
              context,
              text,
              'message',
              Object.assign({ before: true }, regexFlags)
            ),
            context,
            { when: 'render.' + index }
          )
        : String(text || ''),
      htmlFlags = Object.assign({ html: true }, regexFlags);
    // HTML-phase rules run later on the rendered markup (promptTemplateDisplayHtml), which also adds RENDER:AFTER.
    if (renderState && promptTemplateHasHtmlRegex(htmlFlags)) {
      Object.assign(renderState, {
        transaction: transaction,
        context: context,
        env: env,
        before: before,
        flags: htmlFlags,
        index: index,
      });
      await promptTemplateSaveTransaction(transaction, false);
      return value;
    }
    var after = _promptTemplateFeatures.render_loader
      ? await promptTemplateEvalEntries(transaction, 'render_after', env, value, '')
      : '';
    await promptTemplateCommit(transaction);
    return before + value + after;
  } catch (error) {
    await promptTemplateCommit(transaction);
    throw error;
  } finally {
    if (renderState) renderState.revision = transaction.renderRevision;
  }
}
function promptTemplateRenderKey(source, role, message) {
  return String(role || '') + '|' + String((message && message.swipeId) || 0) + '|' + source;
}
// Every displayed message asks whether the character's books hold an enabled [RENDER:*] entry.
// The answer depends only on each book's stored entries, so it is remembered per book until a
// world book save or a replaced entry list; the books in effect are resolved on every call, so
// chat, persona and character bindings take effect immediately.
function promptTemplateBookHasRender(category) {
  var entries = Array.isArray(category && category.entries) ? category.entries : [],
    revision = _worldBookRevision,
    row = _promptTemplateRenderBooks.get(category);
  if (!row || row.revision !== revision || row.entries !== entries) {
    row = {
      revision: revision,
      entries: entries,
      value: entries.some(function (entry) {
        var kind = promptTemplateSpecialKind(entry);
        return (kind === 'render_before' || kind === 'render_after') && promptTemplateEntryEnabled(entry);
      }),
    };
    _promptTemplateRenderBooks.set(category, row);
  }
  return row.value;
}
function promptTemplateHasRenderEntries(char) {
  return !!(
    char &&
    effectiveWBCategorySources(char.id).some(function (row) {
      return row.category && typeof row.category === 'object' && promptTemplateBookHasRender(row.category);
    })
  );
}
function promptTemplateRenderReady(options) {
  if (!options || options.notifyRender !== false) renderChat();
}
// Each distinct failure is announced once per page.
function promptTemplateRenderFailed(error) {
  var notice = String((error && error.message) || error);
  if (_promptTemplateRenderNotice.has(notice)) return;
  _promptTemplateRenderNotice.add(notice);
  if (typeof toast === 'function') toast('EJS 模板运行失败：' + notice, 'err');
}
// Display rendering is asynchronous: the first call starts the evaluation and shows nothing, and the finished
// value appears on the re-render that completion requests.
function promptTemplateDisplayText(text, role, char, message, options) {
  var source = String(text == null ? '' : text);
  if (isRisuCharacter(char)) return source;
  var current = promptTemplateCurrent();
  if (current.char && current.session) promptTemplateSelectRegexOwner(current.char, current.session);
  var hasTemplate = source.indexOf('<%') >= 0;
  if (!_promptTemplateFeatures.enabled || !_promptTemplateFeatures.render) return hasTemplate ? '' : source;
  var hasRender = promptTemplateHasRenderEntries(char);
  if (!hasTemplate && !hasRender && !_promptTemplateRegexes.message.size) return source;
  if ((options && options.streamPreview) || !message) return '';
  var cache = _promptTemplateRenderCache.get(message) || new Map(),
    key = promptTemplateRenderKey(source, role, message),
    row = cache.get(key);
  if (typeof message === 'object') _promptTemplateRenderCache.set(message, cache);
  if (row && row.revision === _promptTemplateRegexRevision) return row.state === 'error' ? '' : row.value;
  row = { state: 'pending', value: '', revision: _promptTemplateRegexRevision, renderState: {} };
  cache.set(key, row);
  row.promise = promptTemplateEvaluateRender(
    source,
    role,
    char,
    message,
    Object.assign({}, options, { renderState: row.renderState })
  )
    .then(function (value) {
      if (row.renderState.transaction && row.renderState.transaction.cancelled) return;
      row.state = 'ready';
      row.value = value;
      row.revision = row.renderState.revision;
      promptTemplateRenderReady(options);
    })
    .catch(function (error) {
      row.state = 'error';
      if (row.renderState.transaction && row.renderState.transaction.cancelled) return;
      promptTemplateRenderFailed(error);
    });
  return row.value;
}
function promptTemplateDisplayHtml(html, source, role, char, message, options) {
  if (isRisuCharacter(char)) return html;
  if (
    !_promptTemplateFeatures.enabled ||
    !_promptTemplateFeatures.render ||
    !message ||
    (options && options.streamPreview)
  )
    return html;
  var cache = _promptTemplateRenderCache.get(message),
    textKey = promptTemplateRenderKey(String(source == null ? '' : source), role, message),
    textRow = cache && cache.get(textKey),
    state = textRow && textRow.renderState;
  if (!state || !state.transaction || !state.flags || !promptTemplateHasHtmlRegex(state.flags)) return html;
  if (textRow.state !== 'ready' || textRow.revision !== _promptTemplateRegexRevision) return '';
  var key = 'html|' + textKey + '|' + html,
    row = cache.get(key);
  if (row && row.revision === _promptTemplateRegexRevision) return row.value;
  row = { state: 'pending', value: '', revision: _promptTemplateRegexRevision };
  cache.set(key, row);
  row.promise = (state.htmlPromise || Promise.resolve())
    .then(async function () {
      var value = await promptTemplateEval(
          promptTemplateApplyRegex(state.transaction, state.context, html, 'message', state.flags),
          state.context,
          { when: 'render.html.' + state.index }
        ),
        after = _promptTemplateFeatures.render_loader
          ? await promptTemplateEvalEntries(state.transaction, 'render_after', state.env, value, '')
          : '';
      await promptTemplateSaveTransaction(state.transaction, false);
      if (state.transaction.cancelled) return;
      row.value = state.before + value + after;
      row.state = 'ready';
      row.revision = state.transaction.renderRevision;
      textRow.revision = state.transaction.renderRevision;
      promptTemplateRenderReady(options);
    })
    .catch(async function (error) {
      row.state = 'error';
      if (state.transaction.cancelled) return;
      await promptTemplateSaveTransaction(state.transaction, false);
      promptTemplateRenderFailed(error);
    });
  state.htmlPromise = row.promise;
  return row.value;
}
async function promptTemplateAwaitRender(message, render, options) {
  options = options || {};
  var timeoutMs = options.timeoutMs == null ? Infinity : Number(options.timeoutMs),
    started = Date.now();
  function cancel() {
    var cache = _promptTemplateRenderCache.get(message);
    if (cache)
      cache.forEach(function (row, key) {
        var transaction = row.renderState && row.renderState.transaction;
        if (transaction) promptTemplateCancelTransaction(transaction);
        if (row.state === 'pending' || transaction) cache.delete(key);
      });
  }
  if (options.signal) options.signal.addEventListener('abort', cancel, { once: true });
  try {
    while (true) {
      if (options.signal && options.signal.aborted) throw cardFrontendAbortError('EJS 显示渲染');
      var value = render(),
        cache = _promptTemplateRenderCache.get(message),
        pending = cache
          ? Array.from(cache.values()).filter(function (row) {
              return row.state === 'pending';
            })
          : [];
      pending.forEach(function (row) {
        var transaction = row.renderState && row.renderState.transaction;
        if (transaction && options.signal && transaction.signal !== options.signal)
          promptTemplateBindSignal(transaction, options.signal);
      });
      if (!pending.length) return value;
      if (Date.now() - started >= timeoutMs) {
        var timeout = new Error('EJS 界面加载超时（' + timeoutMs + ' ms）');
        timeout.name = 'TimeoutError';
        throw timeout;
      }
      await cardFrontendAwaitWithTimeout(
        Promise.all(
          pending.map(function (row) {
            return row.promise;
          })
        ),
        { signal: options.signal, timeoutMs: Math.max(0, timeoutMs - (Date.now() - started)), label: 'EJS 显示渲染' }
      );
    }
  } catch (error) {
    if (error && error.name === 'AbortError') cancel();
    throw error;
  } finally {
    if (options.signal) options.signal.removeEventListener('abort', cancel);
  }
}
async function promptTemplateRecordReceive(char, session, message, waitOptions) {
  waitOptions = waitOptions || {};
  if (!_promptTemplateFeatures.enabled || !message || isRisuCharacter(char)) return;
  var current = promptTemplateCurrent();
  if (current.char !== char || current.session !== session) return;
  var index = session.msgs.indexOf(message),
    role = message.role,
    source = role === 'assistant' ? assistantMessageParts(message).content : String(message.content || ''),
    marked = source,
    options = { depth: regexScriptMessageDepths(session.msgs)[index], notifyRender: false },
    text = await promptTemplateAwaitRender(
      message,
      function () {
        return promptTemplateDisplayText(marked, role, char, message, options);
      },
      waitOptions
    );
  await cardFrontendAwaitWithTimeout(
    prepareRegexScriptTexts(
      char,
      [{ text: text, role: role, phase: 'display', message: message, index: index, depth: options.depth }],
      { signal: waitOptions.signal }
    ),
    { signal: waitOptions.signal, label: '接收消息显示正则' }
  );
  var markdownOptions = {
      role: role,
      preserveImages: true,
      mediaAssets: char.media_assets || [],
      mediaOwnerId: char.id,
    },
    html = await promptTemplateAwaitRender(
      message,
      function () {
        if (role === 'assistant') return assistantStructuredDisplayHtml(source, char, message, options, markdownOptions);
        var body =
          role === 'system'
            ? esc(text)
            : md(cleanDisplayText(regexScriptDisplayText(text, role, char, message, options), role), markdownOptions);
        return promptTemplateDisplayHtml(body, marked, role, char, message, options);
      },
      waitOptions
    ),
    element = document.createElement('div');
  if ((waitOptions.signal && waitOptions.signal.aborted) || (waitOptions.current && !waitOptions.current()))
    throw cardFrontendAbortError('接收消息统计');
  element.innerHTML = html;
  var transaction = promptTemplateCreateTransaction(char, session, index, {});
  promptTemplateUpdateStatistics(transaction, element.textContent, 'receive');
  await promptTemplateCommit(transaction);
}
async function promptTemplateRefreshWorldInfo() {
  _promptTemplateRenderCache = new WeakMap();
  var current = promptTemplateCurrent();
  if (current.char && isRisuCharacter(current.char)) {
    promptTemplateSelectRegexOwner(current.char, current.session);
    renderChat();
    return true;
  }
  if (current.char && current.session) {
    var transaction = promptTemplateCreateTransaction(current.char, current.session, current.session.msgs.length - 1, {
      runType: 'preparation',
      isDryRun: true,
    });
    await promptTemplatePrepareEntries(transaction);
    await promptTemplateCommit(transaction);
  }
  if (current.char) renderChat();
  return true;
}

// Upstream feature switches a card may set; each also answers to its *_enabled name.
var PROMPT_TEMPLATE_FEATURE_SWITCHES = [
  'generate',
  'generate_loader',
  'render',
  'render_loader',
  'preload_worldinfo',
  'raw_message_evaluation',
];
// Settings this host fixes; a card may restate them but not change them.
var PROMPT_TEMPLATE_FIXED_FEATURES = {
  with_context_disabled: false,
  debug_enabled: false,
  autosave_enabled: false,
  code_blocks_enabled: true,
  filter_message_enabled: true,
  inject_loader: false,
  inject_loader_enabled: false,
  invert_enabled: true,
  depth_limit: -1,
  compile_workers: false,
  sandbox: false,
};
function promptTemplateFeatureSnapshot() {
  var snapshot = Object.assign({}, _promptTemplateFeatures);
  PROMPT_TEMPLATE_FEATURE_SWITCHES.forEach(function (name) {
    snapshot[name + '_enabled'] = _promptTemplateFeatures[name];
  });
  return Object.assign(snapshot, PROMPT_TEMPLATE_FIXED_FEATURES);
}
function promptTemplateSetFeatures(value) {
  value = objectRecord(value) || {};
  var aliases = { enabled: 'enabled', preload_only: 'preload_only' },
    required = { enabled: true, generate: true, raw_message_evaluation: true },
    fixed = PROMPT_TEMPLATE_FIXED_FEATURES,
    unsupported = { code_editor: true, cache_enabled: true, cache_size: true, cache_hasher: true };
  PROMPT_TEMPLATE_FEATURE_SWITCHES.forEach(function (name) {
    aliases[name] = aliases[name + '_enabled'] = name;
  });
  Object.keys(value).forEach(function (key) {
    if (aliases[key]) {
      var target = aliases[key];
      if (required[target] && value[key] === false)
        throw new Error('Prompt Template 生成求值不可关闭，否则会把裸 EJS 发送给模型：' + key);
      _promptTemplateFeatures[target] = value[key];
      return;
    }
    if (Object.prototype.hasOwnProperty.call(fixed, key)) {
      if (value[key] !== fixed[key])
        throw new Error(
          '夜欲原生提示词模板的 ' +
            key +
            ' 固定为 ' +
            JSON.stringify(fixed[key]) +
            '，不能由卡片面板改为 ' +
            JSON.stringify(value[key])
        );
      return;
    }
    if (unsupported[key]) {
      if (value[key]) throw new Error('夜欲原生提示词模板不支持：' + key);
      return;
    }
    throw new Error('未知 Prompt Template 功能：' + key);
  });
  return promptTemplateFeatureSnapshot();
}
// `origin.scriptNumbers`: the message numbers given are a card script's, which count the reply being written;
// `origin.stscriptRunToken`: the STScript run the context belongs to.
async function promptTemplatePrepareContextFor(char, session, env, messageId, origin) {
  env = objectRecord(env) || {};
  if (!char || !session) throw new Error('当前没有可用对话');
  if (isRisuCharacter(char)) throw new Error('Risu 卡片不运行 ST Prompt Template / EJS');
  var scriptNumbers = !!(origin && origin.scriptNumbers),
    pending =
      scriptNumbers &&
      messageId != null &&
      hostWriteScriptMessageIndex(session, messageId) === HOST_WRITE_PENDING_MESSAGE,
    transaction = promptTemplateCreateTransaction(
      char,
      session,
      scriptNumbers ? promptTemplateScriptMessageId(session, messageId) : messageId,
      env
    ),
    initial = promptTemplateOwnerInitial(char, session, true);
  transaction.scriptNumbers = scriptNumbers;
  transaction.messagePending = pending;
  transaction.stscriptRunToken = (origin && origin.stscriptRunToken) || null;
  promptTemplateBindSignal(transaction, env.signal);
  if (initial) transaction.initial = cloneData(initial);
  else {
    var entries = promptTemplateEnabledWorldInfoEntries(char, session);
    transaction.entries = entries;
    await promptTemplateLoadInitialEntries(transaction, entries, { runType: 'preload', generateType: '' });
  }
  var context = await promptTemplateContext(transaction, env);
  _promptTemplatePublicTransactions.set(context, transaction);
  return context;
}
// A place counted from the end counts the reply being written, as every other message number a script passes; the
// variables up to that reply are those up to the last saved message.
function promptTemplateScriptMessageId(session, messageId) {
  var id = Number(messageId) < 0 ? sessionMessagesShown(session).length + Number(messageId) : messageId;
  return id != null && id < session.msgs.length && messageShownPending(session, id) ? id - 1 : id;
}
var EjsTemplate = {
  evalTemplate: async function (content, data, options) {
    if (data == null) data = await EjsTemplate.prepareContext();
    var transaction = _promptTemplatePublicTransactions.get(data);
    return promptTemplateTrackedEvaluation(transaction, function () {
      return promptTemplateEval(content, data, { options: options || {} });
    });
  },
  prepareContext: async function (env, messageId) {
    var current = promptTemplateCurrent();
    return promptTemplatePrepareContextFor(current.char, current.session, env, messageId, {
      scriptNumbers: true,
    });
  },
  getSyntaxErrorInfo: promptTemplateSyntaxErrorInfo,
  setFeatures: promptTemplateSetFeatures,
  allVariables: function (messageId, swipeId) {
    var current = promptTemplateCurrent();
    if (!current.char || !current.session) return {};
    var end = promptTemplateScriptMessageId(current.session, messageId),
      transaction = promptTemplateCreateTransaction(current.char, current.session, end, {}, swipeId);
    transaction.initial = cloneData(promptTemplateOwnerInitial(current.char, current.session) || {});
    return promptTemplateVariablesView(transaction);
  },
  saveVariables: async function (context) {
    var transaction = context && _promptTemplatePublicTransactions.get(context);
    if (transaction) return promptTemplateSaveTransaction(transaction, false);
    var pending = Array.from(_promptTemplatePublicPending);
    if (pending.length) return Promise.all(pending.map(promptTemplateSavePublicWhenInactive));
  },
  resetFeatures: function () {
    _promptTemplateFeatures = Object.assign({}, PROMPT_TEMPLATE_DEFAULT_FEATURES);
    return promptTemplateFeatureSnapshot();
  },
  refreshWorldInfo: promptTemplateRefreshWorldInfo,
  parseJSON: promptTemplateParseJSON,
  jsonPatch: promptTemplateJsonPatch,
  getFeatures: promptTemplateFeatureSnapshot,
  compileTemplate: promptTemplateCompile,
  finalization:
    typeof FinalizationRegistry === 'function'
      ? new FinalizationRegistry(function (sandbox) {
          if (sandbox && typeof sandbox.destroyIframe === 'function') sandbox.destroyIframe();
        })
      : null,
};
Object.defineProperty(EjsTemplate, 'defines', {
  enumerable: true,
  get: function () {
    return _promptTemplateDefines;
  },
});
Object.defineProperty(EjsTemplate, 'initialVariables', {
  enumerable: true,
  get: function () {
    var current = promptTemplateCurrent();
    return (current.char && current.session && promptTemplateOwnerInitial(current.char, current.session)) || {};
  },
});
window.EjsTemplate = EjsTemplate;

if (typeof stscriptAddCommand === 'function') {
  stscriptAddCommand({
    name: 'ejs',
    namedArgumentList: [{ name: 'ctx' }, { name: 'block' }],
    callback: async function (args, value) {
      var char = stscriptChar(),
        session = stscriptSess(),
        extra = args && args.ctx ? promptTemplateParseJSON(args.ctx) || {} : {},
        context = await promptTemplatePrepareContextFor(
          char,
          session,
          Object.assign({ runType: 'command' }, extra),
          undefined,
          { stscriptRunToken: typeof _qrTop === 'object' ? _qrTop : null }
        ),
        source = Array.isArray(value) ? value.join(' ') : String(value || '');
      if (args && args.block) source = '<%= ' + source + ' %>';
      try {
        return await promptTemplateEval(source, context, { when: '/ejs' });
      } finally {
        await promptTemplateCommit(_promptTemplatePublicTransactions.get(context));
      }
    },
  });
  stscriptAddCommand({
    name: 'ejs-refresh',
    callback: async function () {
      await promptTemplateRefreshWorldInfo();
      return '';
    },
  });
}
