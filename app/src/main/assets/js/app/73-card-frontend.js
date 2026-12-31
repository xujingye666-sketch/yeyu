// ===== Same-origin card frontend host =====
// Executable card HTML runs in unsandboxed same-origin iframes aligned with TavernHelper.
// The frame receives host API functions directly and can also access the real parent window.
var CARD_FRONTEND_MARK_OPEN = 'FRONT',
  CARD_FRONTEND_MARK_CLOSE = '',
  CARD_FRONTEND_VOID = {
    area: 1,
    base: 1,
    br: 1,
    col: 1,
    embed: 1,
    hr: 1,
    img: 1,
    input: 1,
    link: 1,
    meta: 1,
    param: 1,
    source: 1,
    track: 1,
    wbr: 1,
  },
  CARD_FRONTEND_RAW_TEXT = { script: 1, style: 1, textarea: 1, title: 1 },
  // Stands in for a hidden block while the code around it is located.
  CARD_FRONTEND_VEIL = '\uE302',
  CARD_FRONTEND_IFRAME_EVENT_VALUES = {
    MESSAGE_IFRAME_RENDER_STARTED: 'message_iframe_render_started',
    MESSAGE_IFRAME_RENDER_ENDED: 'message_iframe_render_ended',
    GENERATION_REQUESTED: 'js_generation_requested',
    GENERATION_STARTED: 'js_generation_started',
    STREAM_TOKEN_RECEIVED_FULLY: 'js_stream_token_received_fully',
    STREAM_TOKEN_RECEIVED_INCREMENTALLY: 'js_stream_token_received_incrementally',
    GENERATION_ENDED: 'js_generation_ended',
  },
  CARD_FRONTEND_TAVERN_EVENT_VALUES = {
    APP_READY: 'app_ready',
    EXTRAS_CONNECTED: 'extras_connected',
    MESSAGE_SWIPED: 'message_swiped',
    MESSAGE_SENT: 'message_sent',
    MESSAGE_RECEIVED: 'message_received',
    MESSAGE_EDITED: 'message_edited',
    MESSAGE_DELETED: 'message_deleted',
    MESSAGE_UPDATED: 'message_updated',
    MESSAGE_FILE_EMBEDDED: 'message_file_embedded',
    TOOL_CALLS_PERFORMED: 'tool_calls_performed',
    TOOL_CALLS_RENDERED: 'tool_calls_rendered',
    MESSAGE_REASONING_EDITED: 'message_reasoning_edited',
    MESSAGE_REASONING_DELETED: 'message_reasoning_deleted',
    MESSAGE_SWIPE_DELETED: 'message_swipe_deleted',
    MORE_MESSAGES_LOADED: 'more_messages_loaded',
    IMPERSONATE_READY: 'impersonate_ready',
    CHAT_CHANGED: 'chat_id_changed',
    GENERATION_AFTER_COMMANDS: 'GENERATION_AFTER_COMMANDS',
    GENERATION_STARTED: 'generation_started',
    GENERATION_STOPPED: 'generation_stopped',
    GENERATION_ENDED: 'generation_ended',
    SD_PROMPT_PROCESSING: 'sd_prompt_processing',
    EXTENSIONS_FIRST_LOAD: 'extensions_first_load',
    EXTENSION_SETTINGS_LOADED: 'extension_settings_loaded',
    SETTINGS_LOADED: 'settings_loaded',
    SETTINGS_UPDATED: 'settings_updated',
    MOVABLE_PANELS_RESET: 'movable_panels_reset',
    SETTINGS_LOADED_BEFORE: 'settings_loaded_before',
    SETTINGS_LOADED_AFTER: 'settings_loaded_after',
    CHATCOMPLETION_SOURCE_CHANGED: 'chatcompletion_source_changed',
    CHATCOMPLETION_MODEL_CHANGED: 'chatcompletion_model_changed',
    OAI_PRESET_CHANGED_BEFORE: 'oai_preset_changed_before',
    OAI_PRESET_CHANGED_AFTER: 'oai_preset_changed_after',
    OAI_PRESET_EXPORT_READY: 'oai_preset_export_ready',
    OAI_PRESET_IMPORT_READY: 'oai_preset_import_ready',
    WORLDINFO_SETTINGS_UPDATED: 'worldinfo_settings_updated',
    WORLDINFO_UPDATED: 'worldinfo_updated',
    CHARACTER_EDITOR_OPENED: 'character_editor_opened',
    CHARACTER_EDITED: 'character_edited',
    CHARACTER_PAGE_LOADED: 'character_page_loaded',
    USER_MESSAGE_RENDERED: 'user_message_rendered',
    CHARACTER_MESSAGE_RENDERED: 'character_message_rendered',
    FORCE_SET_BACKGROUND: 'force_set_background',
    CHAT_DELETED: 'chat_deleted',
    CHAT_CREATED: 'chat_created',
    GENERATE_BEFORE_COMBINE_PROMPTS: 'generate_before_combine_prompts',
    GENERATE_AFTER_COMBINE_PROMPTS: 'generate_after_combine_prompts',
    GENERATE_AFTER_DATA: 'generate_after_data',
    WORLD_INFO_ACTIVATED: 'world_info_activated',
    TEXT_COMPLETION_SETTINGS_READY: 'text_completion_settings_ready',
    CHAT_COMPLETION_SETTINGS_READY: 'chat_completion_settings_ready',
    CHAT_COMPLETION_PROMPT_READY: 'chat_completion_prompt_ready',
    CHARACTER_FIRST_MESSAGE_SELECTED: 'character_first_message_selected',
    CHARACTER_DELETED: 'characterDeleted',
    CHARACTER_DUPLICATED: 'character_duplicated',
    CHARACTER_RENAMED: 'character_renamed',
    CHARACTER_RENAMED_IN_PAST_CHAT: 'character_renamed_in_past_chat',
    SMOOTH_STREAM_TOKEN_RECEIVED: 'stream_token_received',
    STREAM_TOKEN_RECEIVED: 'stream_token_received',
    STREAM_REASONING_DONE: 'stream_reasoning_done',
    FILE_ATTACHMENT_DELETED: 'file_attachment_deleted',
    WORLDINFO_FORCE_ACTIVATE: 'worldinfo_force_activate',
    OPEN_CHARACTER_LIBRARY: 'open_character_library',
    ONLINE_STATUS_CHANGED: 'online_status_changed',
    IMAGE_SWIPED: 'image_swiped',
    CONNECTION_PROFILE_LOADED: 'connection_profile_loaded',
    CONNECTION_PROFILE_CREATED: 'connection_profile_created',
    CONNECTION_PROFILE_DELETED: 'connection_profile_deleted',
    CONNECTION_PROFILE_UPDATED: 'connection_profile_updated',
    CHARACTER_MANAGEMENT_DROPDOWN: 'charManagementDropdown',
    SECRET_WRITTEN: 'secret_written',
    SECRET_DELETED: 'secret_deleted',
    SECRET_ROTATED: 'secret_rotated',
    SECRET_EDITED: 'secret_edited',
    PRESET_CHANGED: 'preset_changed',
    PRESET_DELETED: 'preset_deleted',
    PRESET_RENAMED: 'preset_renamed',
    PRESET_RENAMED_BEFORE: 'preset_renamed_before',
    MAIN_API_CHANGED: 'main_api_changed',
    WORLDINFO_ENTRIES_LOADED: 'worldinfo_entries_loaded',
    WORLDINFO_SCAN_DONE: 'worldinfo_scan_done',
    MEDIA_ATTACHMENT_DELETED: 'media_attachment_deleted',
    CHAT_LOADED: 'chatLoaded',
    PERSONA_CHANGED: 'persona_changed',
    PERSONA_CREATED: 'persona_created',
    PERSONA_UPDATED: 'persona_updated',
    PERSONA_RENAMED: 'persona_renamed',
    PERSONA_DELETED: 'persona_deleted',
    PERSONA_LOCK_CHANGED: 'persona_lock_changed',
    OAI_PRESET_SAVED: 'oai_preset_saved',
    POPUP_OPENED: 'popup_opened',
    POPUP_CLOSED: 'popup_closed',
    THEME_UPDATED: 'theme_updated',
    BACKGROUND_CHANGED: 'background_changed',
    EXPRESSION_UPDATED: 'expression_updated',
    TTS_JOB_STARTED: 'tts_job_started',
    TTS_AUDIO_READY: 'tts_audio_ready',
    TTS_JOB_COMPLETE: 'tts_job_complete',
  },
  CARD_FRONTEND_EVENTS = Object.keys(CARD_FRONTEND_IFRAME_EVENT_VALUES).concat(
    Object.keys(CARD_FRONTEND_TAVERN_EVENT_VALUES)
  ),
  // SillyTavern serves Font Awesome from its own document, and card scripts rely on that: they put
  // their stylesheet <link> inside a shadow root, where Chromium ignores @font-face, so the faces
  // have to come from the host document (index.html) and from every frame that runs card code.
  CARD_FRONTEND_FONT_AWESOME_URL = 'css/vendor/fontawesome-6.7.2/css/all.min.css',
  CARD_FRONTEND_BASE_CSS =
    'html,body{margin:0;padding:0;background:transparent;height:auto;max-height:none;}body{overflow-x:hidden;}img,video,canvas{max-width:100%;}.yeyu-frontend-image-failed,.yeyu-frontend-image-loading{box-sizing:border-box!important;display:flex!important;width:100%!important;max-width:100%!important;min-height:64px!important;align-items:center!important;justify-content:center!important;flex-direction:column!important;gap:7px!important;margin:6px 0!important;padding:9px!important;border:1px dashed #8d8d99!important;border-radius:7px!important;background:#1b1b22!important;color:#f2f2f5!important;font:13px/1.45 system-ui,sans-serif!important;text-align:center!important;overflow-wrap:anywhere!important;}img[data-yeyu-image-failed]{display:none!important;}.yeyu-frontend-image-failed-address{display:block!important;width:100%!important;color:#c8c8d2!important;font:11px/1.4 ui-monospace,monospace!important;overflow-wrap:anywhere!important;}.yeyu-frontend-image-retry{box-sizing:border-box!important;min-height:36px!important;padding:6px 14px!important;border:1px solid #9999aa!important;border-radius:6px!important;background:#30303b!important;color:#fff!important;font:600 13px/1 system-ui,sans-serif!important;cursor:pointer!important;}',
  // Font Awesome 6 comes first and the official template's Font Awesome 7 stays last: the 7 release
  // only declares the 7/5/4 families, so cards written against the 6 class names need the 6 faces
  // registered as well, while the template's own class rules keep winning.
  CARD_FRONTEND_MESSAGE_RESOURCES = [
    { kind: 'style', url: CARD_FRONTEND_FONT_AWESOME_URL },
    { kind: 'style', url: 'css/vendor/fontawesome-7.3.1/css/all.min.css' },
    { kind: 'script', url: 'js/vendor/tailwind-browser-4.1.12.global.js' },
    { kind: 'script', url: 'js/vendor/jquery-4.0.0.min.js' },
    { kind: 'script', url: 'js/vendor/jquery-ui-1.14.2.min.js' },
    { kind: 'style', url: 'css/vendor/jquery-ui-1.14.2/theme.css' },
    {
      kind: 'script',
      url: 'js/vendor/jquery-ui-touch-punch-0.2.3.min.js',
    },
    { kind: 'script', url: 'js/vendor/vue-3.5.41.runtime.global.prod.js' },
    { kind: 'script', url: 'js/vendor/vue-router-5.2.0.global.prod.js' },
  ],
  CARD_FRONTEND_PREDEFINE_RESOURCES = [{ kind: 'script', url: 'js/vendor/showdown-2.1.0.min.js' }],
  // How many message frontends may run at the same time. The newest card-bearing message is pinned
  // and does not take one of these slots. Kept low because heavy cards running side by side stutter
  // on the phone; 4 was confirmed on a real device as enough for reading back.
  CARD_FRONTEND_LIVE_LIMIT = 4,
  // Of those slots, this many always go to the frontends nearest the reading position, so scrolling
  // to a placeholder always starts it. The rest keep the most recently used frontends alive.
  CARD_FRONTEND_NEAR_KEEP = 3,
  // Height a placeholder reserves when the same content has never been measured at this width.
  CARD_FRONTEND_PLACEHOLDER_HEIGHT = 220,
  // Quiet time after the last chat scroll before frontends may start or be retired.
  CARD_FRONTEND_SCROLL_IDLE_MS = 150,
  // Ceiling on how long one starting frontend holds the queue before the next one starts.
  CARD_FRONTEND_MOUNT_STEP_MS = 400,
  // How long a rebuilt frontend may keep its predecessor on screen while it has not laid out yet.
  CARD_FRONTEND_REBUILD_HOLD_MS = 2000,
  // How long a frontend that started on a streaming reply waits for the scripts that receive the saved reply, so that
  // it is rebuilt once, on what they left. A script still busy by then no longer holds it.
  CARD_FRONTEND_RECEIVE_HOLD_MS = 3000,
  // Remembered heights and "recently used" marks are keyed per content and would otherwise grow for
  // the whole session; both are kept as bounded LRUs.
  CARD_FRONTEND_KEY_MEMORY_LIMIT = 500,
  _cardFrontendSource = new Map(),
  _cardFrontendLive = new Map(),
  _cardFrontendRetiring = new Map(),
  _cardFrontendStopped = Object.create(null),
  _cardFrontendHeights = new Map(),
  // Bumped whenever a remembered height actually changes, so a repaint can tell at a glance that a
  // placeholder already showing the current estimate needs no measuring and no writing at all.
  _cardFrontendHeightRevision = 0,
  _cardFrontendPendingShown = new WeakMap(),
  _cardFrontendUsed = new Map(),
  _cardFrontendUseSeq = 0,
  _cardFrontendScrolling = false,
  _cardFrontendScrollIdleTimer = 0,
  _cardFrontendMountingKey = '',
  _cardFrontendMountTimer = 0,
  _cardFrontendScheduleQueued = false,
  _cardFrontendSeq = 0,
  _cardFrontendBound = false,
  _cardFrontendPage = '',
  _cardFrontendCreatedPage = '',
  _cardFrontendLayoutObserver = null,
  _cardFrontendHostStyleObserver = null,
  _cardFrontendHostInlineStyleObserver = null,
  _cardScriptLibraryLive = null,
  _cardScriptLibraryStopped = Object.create(null),
  _cardScriptSendIntercept = null,
  _cardScriptSendInterceptSeq = 0,
  _cardScriptEventWaiters = new Map(),
  _cardScriptEventSeq = 0,
  _cardFrontendToasts = new Map(),
  _cardFrontendEventListeners = [],
  _cardFrontendEventRuns = new Map(),
  _cardFrontendEventRunSeq = 0,
  _cardFrontendMacroLikes = [],
  CARD_SCRIPT_LIBRARY_RESOURCES = [
    { kind: 'style', url: CARD_FRONTEND_FONT_AWESOME_URL },
    { kind: 'script', url: 'js/vendor/vue-3.5.41.runtime.global.prod.js' },
    { kind: 'script', url: 'js/vendor/vue-router-5.2.0.global.prod.js' },
    // shujuku v9.1 and existing library cards consume jQuery; keep TavernHelper's resident-frame
    // compatibility choice while message frontends remain pinned to the official jQuery 4 template.
    { kind: 'script', url: 'js/vendor/jquery-3.7.1.min.js' },
  ];

// A cancellable deadline for host work that waits on a frame or asynchronous rendering.
function cardFrontendAbortError(label) {
  var error = new Error(String(label || '卡片操作') + '已停止');
  error.name = 'AbortError';
  return error;
}
// A wait that a stop ends early.
function cardFrontendPause(ms, signal) {
  return cardFrontendAwaitWithTimeout(
    new Promise(function (resolve) {
      setTimeout(resolve, ms);
    }),
    { signal: signal, label: '等待卡片脚本' }
  );
}
function cardFrontendAwaitWithTimeout(promise, options) {
  options = options || {};
  var signal = options.signal,
    timeoutMs = Number(options.timeoutMs),
    label = String(options.label || '卡片操作');
  if (signal && signal.aborted) {
    Promise.resolve(promise).catch(function () {});
    return Promise.reject(cardFrontendAbortError(label));
  }
  return new Promise(function (resolve, reject) {
    var settled = false,
      timer = null;
    function finish(error, value) {
      if (settled) return;
      settled = true;
      if (timer != null) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve(value);
    }
    function onAbort() {
      finish(cardFrontendAbortError(label));
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    if (Number.isFinite(timeoutMs) && timeoutMs >= 0)
      timer = setTimeout(function () {
        var error = new Error(label + '等待超时（' + timeoutMs + ' ms）');
        error.name = 'TimeoutError';
        finish(error);
      }, timeoutMs);
    Promise.resolve(promise).then(
      function (value) {
        finish(null, value);
      },
      function (error) {
        finish(error);
      }
    );
  });
}

function cardFrontendEmptyScan() {
  return {
    count: 0,
    scripts: [],
    active: [],
    disabled: [],
    unsupported: [],
    remotes: [],
    runtimeRemotes: [],
    missing: [],
    usesParent: false,
    usesHostInput: false,
  };
}
function cardFrontendCopy(value) {
  if (value == null) return value;
  try {
    if (typeof structuredClone === 'function') return structuredClone(value);
  } catch {
    // Not structured-cloneable: fall back to the JSON copy below.
  }
  return JSON.parse(JSON.stringify(value));
}
function cardFrontendHash(value) {
  var text = String(value == null ? '' : value),
    hash = 2166136261;
  for (var i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
function cardFrontendIgnoresRuntimeError(value) {
  var message = value && typeof value === 'object' && value.message != null ? value.message : value;
  return (
    message === 'ResizeObserver loop completed with undelivered notifications' ||
    message === 'ResizeObserver loop limit exceeded'
  );
}
// The MVU vendor (YAML, Zod, Lodash) is evaluated from its bundled sources on first read of
// self.YeyuMvuVendor rather than at startup: every consumer reads that global synchronously, so a
// self-replacing accessor keeps them unchanged while sparing cards that never use MVU the cost.
function cardFrontendInstallLazyVendor() {
  var initial = self.YeyuMvuVendor;
  if (initial && initial.z && initial._ && typeof initial.parseYaml === 'function') return;
  function settle(value) {
    Object.defineProperty(self, 'YeyuMvuVendor', {
      value: value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  }
  Object.defineProperty(self, 'YeyuMvuVendor', {
    configurable: true,
    enumerable: true,
    get: function () {
      settle(initial);
      var yamlSource = String(self.__yeyuMvuRuntimeVendorSource || ''),
        workerSource = String(self.__yeyuMvuWorkerVendorSource || '');
      if ((!self.YeyuMvuVendor || typeof self.YeyuMvuVendor.parseYaml !== 'function') && yamlSource)
        (0, eval)(yamlSource);
      var yaml = self.YeyuMvuVendor || {};
      if ((!self.YeyuMvuVendor || !self.YeyuMvuVendor.z || !self.YeyuMvuVendor._) && workerSource) {
        (0, eval)(workerSource);
        self.YeyuMvuVendor.parseYaml = yaml.parseYaml;
        self.YeyuMvuVendor.stringifyYaml = yaml.stringifyYaml;
      }
      return self.YeyuMvuVendor;
    },
    set: function (value) {
      initial = value;
    },
  });
}
cardFrontendInstallLazyVendor();

// The blocks a reader never sees: the active reasoning template and HTML comments.
// `tail` hides the rest of the text when an active reasoning block has not closed yet.
// `fence` holds the Markdown fence rules: both delimiters start a line, and the closing run repeats the
// opening character at least as many times. A card frontend template regularly contains ``` inside its own
// JavaScript, so a mid-line run must not be read as the end of the block. `looseFence` also ends a block
// where a hidden block follows the closing run on its line; see cardFrontendNextFence.
function cardFrontendHiddenRules() {
  var markers = reasoningDisplayMarkers(),
    key = (markers ? markers.prefix : '') + '\u0000' + (markers ? markers.suffix : ''),
    cached = cardFrontendHiddenRules.cache;
  if (cached && cached.key === key) return cached;
  var rules = [{ open: '<!--', close: '-->', note: true, comment: true }];
  if (markers)
    rules.unshift({
      open: escapeRegexText(markers.prefix),
      close: escapeRegexText(markers.suffix),
      thinking: true,
      tail: true,
    });
  var open = rules
    .map(function (rule) {
      rule.opens = new RegExp(rule.open, 'iy');
      return rule.open;
    })
    .join('|');
  var fence =
    '^[ \\t]{0,3}(`{3,}|~{3,})([^\\r\\n]*)\\r?\\n(?:([\\s\\S]*?)\\r?\\n)?[ \\t]{0,3}\\1[`~]*[ \\t]*(?=\\r?\\n|$|' +
    CARD_FRONTEND_VEIL;
  cached = {
    key: key,
    rules: rules,
    open: new RegExp(open, 'gi'),
    fence: new RegExp(fence + ')', 'gim'),
    looseFence: new RegExp(fence + '|' + open + ')', 'gim'),
  };
  cardFrontendHiddenRules.cache = cached;
  return cached;
}
// The next complete code block from `from` on, or null. A closing run with a hidden block behind it on its line
// ends the block too, but inside an unfinished page it is still the page's own text.
function cardFrontendNextFence(text, from, rules) {
  function find(pattern) {
    pattern.lastIndex = from;
    var match = pattern.exec(text);
    if (!match) return null;
    var end = match.index + match[0].length,
      body = String(match[3] || ''),
      bodyStart = match.index + match[0].indexOf('\n') + 1;
    return {
      start: match.index,
      end: end,
      bodyStart: bodyStart,
      bodyEnd: bodyStart + body.length,
      frontend: cardFrontendFence(body),
      whole: /<\/(?:html|body)\s*>\s*$/i.test(body) || !(cardFrontendFence(body) || /^\s*html\b/i.test(match[2])),
    };
  }
  var strict = find(rules.fence),
    loose = find(rules.looseFence);
  if (!strict || !loose) return strict || loose;
  return loose.start < strict.start || (loose.end < strict.end && loose.whole) ? loose : strict;
}
function cardFrontendHiddenClose(text, from, rule) {
  var close = new RegExp(rule.close, 'gi');
  close.lastIndex = from;
  var match = close.exec(text);
  if (match) return { bodyEnd: match.index, end: close.lastIndex };
  return rule.tail ? { bodyEnd: text.length, end: text.length } : null;
}
// The hidden block that opens at `at`, or null.
function cardFrontendHiddenBlock(text, at, walk) {
  var rules = walk.rules.rules;
  for (var i = 0; i < rules.length; i++) {
    var rule = rules[i];
    rule.opens.lastIndex = at;
    var opener = rule.opens.exec(text);
    if (!opener) continue;
    var from = at + opener[0].length,
      ends = cardFrontendHiddenClose(text, from, rule);
    if (ends)
      return {
        start: at,
        bodyStart: from,
        bodyEnd: ends.bodyEnd,
        end: ends.end,
        thinking: !!rule.thinking,
        note: !!rule.note,
        comment: !!rule.comment,
        gap: '',
      };
  }
  return null;
}
function cardFrontendTagEnd(source, from) {
  var quote = '';
  for (var i = from; i < source.length; i++) {
    var character = source.charAt(i);
    if (quote) {
      if (character === quote) quote = '';
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === '>') return i + 1;
  }
  return source.length;
}
function cardFrontendNextTag(source, from) {
  var at = source.indexOf('<', from);
  while (at >= 0) {
    if (source.substr(at, 4) === '<!--') {
      var comment = source.indexOf('-->', at);
      return { kind: 'comment', start: at, end: comment < 0 ? source.length : comment + 3 };
    }
    if (source.substr(at, 2) === '<!') return { kind: 'declaration', start: at, end: cardFrontendTagEnd(source, at) };
    var closing = source.charAt(at + 1) === '/',
      name = /^([a-zA-Z][^\s/>]*)/.exec(source.substr(closing ? at + 2 : at + 1, 80));
    if (name)
      return {
        kind: closing ? 'close' : 'open',
        name: name[1].toLowerCase(),
        start: at,
        end: cardFrontendTagEnd(source, at),
      };
    at = source.indexOf('<', at + 1);
  }
  return null;
}
// Void elements and self-closed tags have no content to skip.
function cardFrontendSelfClosed(source, tag) {
  return !!CARD_FRONTEND_VOID[tag.name] || source.charAt(tag.end - 2) === '/';
}
// Where a raw text element (script, style, ...) ends, or -1 while its closing tag has not arrived.
function cardFrontendRawTextEnd(source, tag) {
  var hit = new RegExp('</' + tag.name + '\\s*>', 'i').exec(source.slice(tag.end));
  return hit ? tag.end + hit.index + hit[0].length : -1;
}
function cardFrontendElementEnd(source, tag) {
  var name = tag.name;
  if (cardFrontendSelfClosed(source, tag)) return tag.end;
  if (CARD_FRONTEND_RAW_TEXT[name]) {
    var end = cardFrontendRawTextEnd(source, tag);
    return end < 0 ? source.length : end;
  }
  var depth = 1,
    cursor = tag.end,
    token;
  while (depth > 0 && (token = cardFrontendNextTag(source, cursor))) {
    if (token.kind === 'open' && CARD_FRONTEND_RAW_TEXT[token.name] && token.name !== name) {
      cursor = cardFrontendElementEnd(source, token);
      continue;
    }
    if (token.kind === 'open' && token.name === name && !cardFrontendSelfClosed(source, token)) depth++;
    else if (token.kind === 'close' && token.name === name) {
      depth--;
      if (!depth) return token.end;
    }
    cursor = token.end;
  }
  // Never closed: an unmatched tag in ordinary prose must not take the rest of the message with it,
  // so the tag stands alone and everything after it is scanned as its own top level content.
  return tag.end;
}
// A run is executable when it contains a <script> element or an inline on* handler. Attributes are
// read inside real tag boundaries, so a quoted '>' in an attribute value cannot hide a handler and
// prose that merely spells "onload=" is not a feature.
function cardFrontendExecutable(value) {
  var source = String(value || ''),
    cursor = 0,
    token;
  while ((token = cardFrontendNextTag(source, cursor))) {
    if (token.kind === 'open') {
      if (token.name === 'script') return true;
      if (/\son[a-z]{2,20}\s*=/i.test(source.slice(token.start, token.end))) return true;
    }
    cursor = token.end;
  }
  return false;
}
function cardFrontendFence(value) {
  return ['html>', '<head>', '<body'].some(function (tag) {
    return String(value || '').indexOf(tag) >= 0;
  });
}
// A count, index or pixel size read from anything: non-numbers and negatives become 0, fractions round down.
function cardFrontendWholeNumber(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}
function cardFrontendClamp(value, min, max) {
  return Math.min(Math.max(Number(value) || 0, min), Math.max(min, max));
}
function cardFrontendMenuViewportOffset(rect, viewport) {
  var gap = 8,
    box = rect || {},
    view = viewport || {},
    left = Number(view.left) || 0,
    top = Number(view.top) || 0,
    x = Number(box.left) || 0,
    y = Number(box.top) || 0;
  return {
    x:
      cardFrontendClamp(
        x,
        left + gap,
        left + Math.max(1, Number(view.width) || 1) - gap - Math.max(0, Number(box.width) || 0)
      ) - x,
    y:
      cardFrontendClamp(
        y,
        top + gap,
        top + Math.max(1, Number(view.height) || 1) - gap - Math.max(0, Number(box.height) || 0)
      ) - y,
  };
}
function cardFrontendViewerZoom(startZoom, startDistance, distance) {
  return cardFrontendClamp(
    (Number(startZoom) || 1) * (Math.max(1, Number(distance) || 1) / Math.max(1, Number(startDistance) || 1)),
    1,
    4
  );
}
function cardFrontendGestureGeometry(payload, metrics, slot) {
  var scale = Math.max(0.0001, Number(metrics && metrics.scale) || 1),
    scrollLeft = Math.max(0, Number(slot && slot.scrollLeft) || 0),
    scrollTop = Math.max(0, Number(slot && slot.scrollTop) || 0);
  var x = payload && payload.pointX != null ? payload.pointX : payload && payload.centerX,
    y = payload && payload.pointY != null ? payload.pointY : payload && payload.centerY;
  return {
    x: (Number(x) || 0) * scale - scrollLeft,
    y: (Number(y) || 0) * scale - scrollTop,
    distance: Math.max(1, (Number(payload && payload.distance) || 1) * scale),
  };
}
// A frontend stands inside its message's .mes_text, whose text scripts read as the message. The words Yeyu puts
// around the frontend are therefore drawn from data-label by CSS and are no text of the page.
function cardFrontendLabel(text) {
  return ' data-label="' + escAttr(text) + '"';
}
function cardFrontendFullscreenActionsHtml(key, modes) {
  if (!key) return '';
  modes = modes || [
    ['手机版全屏', '按当前卡片的手机布局全屏打开'],
    ['电脑版全屏', '只把当前卡片按电脑版排版全屏打开'],
  ];
  var safe = escAttr(key);
  return (
    '<div class="msg-more yeyu-card-frontend-fullscreen-menu"><button type="button" class="btn sm msg-more-toggle yeyu-card-frontend-fullscreen-toggle" aria-expanded="false" title="全屏" aria-label="全屏">' +
    uiIcon('expand') +
    '</button><div class="msg-more-menu">' +
    '<button type="button" class="btn sm yeyu-card-frontend-fullscreen-action" data-frontend-key="' +
    safe +
    '" data-frontend-mode="phone" title="' +
    modes[0][1] +
    '"' +
    cardFrontendLabel(modes[0][0]) +
    '>' +
    uiIcon('expand') +
    '</button>' +
    '<button type="button" class="btn sm yeyu-card-frontend-fullscreen-action" data-frontend-key="' +
    safe +
    '" data-frontend-mode="desktop" title="' +
    modes[1][1] +
    '"' +
    cardFrontendLabel(modes[1][0]) +
    '>' +
    uiIcon('monitor') +
    '</button></div></div>'
  );
}
// The two things a reader can do with an interface, and the way back from the second.
function cardFrontendBarHtml(key, stop, back, modes) {
  return (
    cardFrontendFullscreenActionsHtml(key, modes) +
    '<button type="button" class="btn sm yeyu-card-frontend-stop" title="' +
    stop +
    '" aria-label="' +
    stop +
    '">' +
    uiIcon('stop') +
    '</button><button type="button" class="btn sm yeyu-card-frontend-reload" hidden' +
    cardFrontendLabel(back) +
    '>' +
    uiIcon('refresh') +
    '</button>'
  );
}
// Top level nodes of one text chunk. Prose separates runs; whitespace and comments do not.
function cardFrontendTopLevelNodes(source) {
  var nodes = [],
    cursor = 0,
    token;
  while ((token = cardFrontendNextTag(source, cursor))) {
    if (token.start > cursor)
      nodes.push({
        type: String(source.slice(cursor, token.start)).trim() ? 'text' : 'blank',
        start: cursor,
        end: token.start,
      });
    if (token.kind === 'open') {
      var end = cardFrontendElementEnd(source, token);
      nodes.push({ type: 'element', name: token.name, start: token.start, end: end });
      cursor = end;
    } else {
      nodes.push({
        type: token.kind === 'comment' || token.kind === 'declaration' ? 'blank' : 'text',
        start: token.start,
        end: token.end,
      });
      cursor = token.end;
    }
  }
  if (cursor < source.length)
    nodes.push({ type: String(source.slice(cursor)).trim() ? 'text' : 'blank', start: cursor, end: source.length });
  return nodes;
}
const CARD_FRONTEND_HTML_TAGS = new Set(
  (
    'a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col ' +
    'colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form ' +
    'h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark ' +
    'math menu meta meter nav noscript object ol optgroup option output p param picture pre progress q rp rt ruby ' +
    's samp script search section select slot small source span strong style sub summary sup svg table tbody td ' +
    'template textarea tfoot th thead time title tr track u ul var video wbr'
  ).split(' ')
);
// Unknown bare tags like <note> or <analysis> are prose wrappers, not part of an adjacent frontend.
// Standard HTML/SVG tags, custom elements (containing '-'), elements with attributes, or wrappers
// around layout/executable HTML stay eligible to join an adjacent frontend run.
function cardFrontendIsProseElement(node, markup, executable) {
  if (executable) return false;
  var name = node.name;
  if (CARD_FRONTEND_HTML_TAGS.has(name) || name.indexOf('-') >= 0) return false;
  var openTag = cardFrontendNextTag(markup, 0);
  if (openTag && /\s[a-z_:@][a-z0-9_.:-]*\s*=/i.test(markup.slice(openTag.start, openTag.end))) return false;
  if (
    /<\s*(?:style|script|div|section|article|table|form|button|input|canvas|svg|iframe|html|head|body)\b/i.test(
      markup.slice(openTag ? openTag.end : 0)
    )
  )
    return false;
  return true;
}
const CARD_FRONTEND_HTML_RESOURCE_TAGS = new Set(['script', 'style', 'link', 'meta']);
function cardFrontendRuns(source) {
  var nodes = cardFrontendTopLevelNodes(source),
    runs = [],
    current = null;
  function flush() {
    if (current && current.executable) runs.push({ start: current.start, end: current.end });
    current = null;
  }
  nodes.forEach(function (node) {
    if (node.type === 'text') {
      flush();
      return;
    }
    if (node.type === 'blank') return;
    var markup = source.slice(node.start, node.end),
      executable = cardFrontendExecutable(markup),
      isHtml = node.name === 'html',
      isResource = CARD_FRONTEND_HTML_RESOURCE_TAGS.has(node.name);
    if (cardFrontendIsProseElement(node, markup, executable)) {
      flush();
      return;
    }
    // A complete <html> document only merges with adjacent resource tags (<script>/<style>/<link>/<meta>);
    // a second <html> starts its own frontend and trailing prose tags like <p> stay outside it.
    if (current && current.hasHtml && !isResource) flush();
    if (isHtml && current && !current.resourceOnly) flush();
    if (!current) {
      current = {
        start: node.start,
        end: node.end,
        executable: false,
        hasHtml: isHtml,
        resourceOnly: isResource,
      };
    } else {
      current.end = node.end;
      if (isHtml) current.hasHtml = true;
      if (!isResource) current.resourceOnly = false;
    }
    if (executable) current.executable = true;
  });
  flush();
  return runs;
}
function cardFrontendWalk(text, unfinished, rules) {
  return {
    text: text,
    unfinished: unfinished,
    rules: rules,
    fence: undefined,
    fenceFrom: 0,
    tagFrom: 0,
    inCodeBlock: false,
  };
}
// Where the frontend code around `at` ends, or -1 when `at` lies outside any. `walk` moves on through the text
// with every call, so a whole scan reads it once.
function cardFrontendCodeEnd(walk, at) {
  var fence;
  while ((fence = cardFrontendWalkFence(walk)) && fence.end <= at) {
    walk.fenceFrom = fence.end;
    walk.tagFrom = Math.max(walk.tagFrom, fence.end);
    walk.fence = undefined;
  }
  walk.inCodeBlock = !!fence && fence.start < at;
  if (walk.inCodeBlock) return fence.frontend ? fence.end : -1;
  // Fences come first, so markup never reaches past the next one.
  var text = fence ? walk.text.slice(0, fence.start) : walk.text,
    token;
  while ((token = cardFrontendNextTag(text, walk.tagFrom)) && token.start < at) {
    var raw = cardFrontendRawCodeEnd(text, token, walk.unfinished);
    if (raw > at) return raw;
    if (raw < 0 && token.end > at && token.kind !== 'comment') return cardFrontendQuotedEnd(text, token, at);
    walk.tagFrom = Math.max(raw, token.end);
  }
  return -1;
}
// Where the raw text element opened by `token` ends, or -1 when it opens none. An unclosed script, and in a
// text that may break off an unclosed style, takes the rest; other unclosed ones are only mentioned.
function cardFrontendRawCodeEnd(text, token, unfinished) {
  if (token.kind !== 'open' || !CARD_FRONTEND_RAW_TEXT[token.name] || cardFrontendSelfClosed(text, token)) return -1;
  var end = cardFrontendRawTextEnd(text, token);
  if (end >= 0) return end;
  return token.name === 'script' || (unfinished && token.name === 'style') ? text.length : token.end;
}
// Inside a tag only a quoted attribute value is code; anything else is prose with a stray '<'.
function cardFrontendQuotedEnd(text, token, at) {
  var quoted = !/^(?:[^"']|"[^"]*"|'[^']*')*$/.test(text.slice(token.start, at));
  return quoted && text.charAt(token.end - 1) === '>' ? token.end : -1;
}
// The next code block that is complete, or, in a text that may break off, the frontend it breaks off in.
function cardFrontendWalkFence(walk) {
  if (walk.fence !== undefined) return walk.fence;
  walk.fence = cardFrontendNextFence(walk.text, walk.fenceFrom, walk.rules);
  var open = !walk.fence && walk.unfinished ? cardFrontendOpenFence(walk.text, walk.fenceFrom) : null;
  if (open && open.frontend) walk.fence = { start: open.start, end: walk.text.length, frontend: true };
  return walk.fence;
}
function cardFrontendVeil(walk, start, end, veil) {
  // What follows a block that began its line is at the start of that line once the block is gone.
  var line = walk.text.slice(walk.text.lastIndexOf('\n', start - 1) + 1, start);
  walk.text =
    walk.text.slice(0, start) + veil.repeat(end - start - 1) + (line.trim() ? veil : '\n') + walk.text.slice(end);
  walk.tagFrom = Math.max(walk.tagFrom, end);
  if (!walk.fence || walk.fence.start < end) walk.fence = undefined;
}
// The text with every hidden block that begins outside frontend code veiled, and where those blocks are.
// Whichever begins first runs to its own end: a page mentioned inside thinking is no page, and a thinking
// tag inside a script is code. Offsets stay those of the source.
function cardFrontendVeilHidden(source, unfinished, rules) {
  var opener = new RegExp(rules.open),
    walk = cardFrontendWalk(source, unfinished, rules),
    hidden = [],
    match;
  while ((match = opener.exec(source))) {
    var at = match.index,
      code = cardFrontendCodeEnd(walk, at),
      block = code > at ? null : cardFrontendHiddenBlock(source, at, walk);
    opener.lastIndex = block ? block.end : Math.max(code, at + 1);
    if (block) hidden.push(block);
    // The markup scan passes over a comment by itself; only a code block sign in or right behind it matters.
    var comment = match[0] === '<!--';
    if (block && comment && !/`{3}|~{3}/.test(source.slice(at, block.end + 6)))
      walk.tagFrom = Math.max(walk.tagFrom, block.end);
    else if (block) cardFrontendVeil(walk, at, block.end, comment ? ' ' : CARD_FRONTEND_VEIL);
    // The tag of a block that never closes is text, not an element around what follows.
    else if (code < 0 && !comment) cardFrontendVeil(walk, at, at + match[0].length, CARD_FRONTEND_VEIL);
  }
  return { text: walk.text, hidden: hidden };
}
// Every frontend in a text, in order, and the hidden blocks outside their code. `unfinished` says the text
// may break off inside a frontend, which then is the last segment. One repaint asks about the same text at every
// step, so the latest answers are kept; callers only read them.
var _cardFrontendLocated = new Map(),
  CARD_FRONTEND_LOCATED_LIMIT = 16;
function cardFrontendLocate(value, unfinished) {
  var source = String(value == null ? '' : value),
    rules = cardFrontendHiddenRules(),
    known = _cardFrontendLocated.get(source);
  if (known && known.rules === rules && known.unfinished === !!unfinished) return known.located;
  var located = cardFrontendLocateIn(source, unfinished, rules);
  _cardFrontendLocated.delete(source);
  _cardFrontendLocated.set(source, { rules: rules, unfinished: !!unfinished, located: located });
  if (_cardFrontendLocated.size > CARD_FRONTEND_LOCATED_LIMIT)
    _cardFrontendLocated.delete(_cardFrontendLocated.keys().next().value);
  return located;
}
function cardFrontendLocateIn(source, unfinished, rules) {
  var veiled = cardFrontendVeilHidden(source, unfinished === true, rules),
    tail = unfinished ? cardFrontendOpenTail(veiled.text, rules) : -1,
    text = tail >= 0 ? veiled.text.slice(0, tail) : veiled.text,
    segments = [],
    plain = [],
    cursor = 0,
    fence;
  while ((fence = cardFrontendNextFence(text, cursor, rules))) {
    if (fence.start > cursor) plain.push({ start: cursor, end: fence.start });
    if (fence.frontend)
      segments.push({
        start: fence.start,
        end: fence.end,
        html: source.slice(fence.bodyStart, fence.bodyEnd),
        fenced: true,
      });
    cursor = fence.end;
  }
  if (cursor < text.length) plain.push({ start: cursor, end: text.length });
  plain.forEach(function (part) {
    var chunk = text.slice(part.start, part.end);
    if (!cardFrontendExecutable(chunk)) return;
    cardFrontendRuns(chunk).forEach(function (run) {
      var start = part.start + run.start,
        end = part.start + run.end;
      segments.push({ start: start, end: end, html: source.slice(start, end) });
    });
  });
  segments.sort(function (left, right) {
    return left.start - right.start;
  });
  if (tail >= 0)
    segments.push({
      start: tail,
      end: source.length,
      fenced: /^[ \t]{0,3}(?:`{3}|~{3})/.test(source.slice(tail)),
      html: source.slice(tail),
      unfinished: true,
    });
  return { segments: segments, hidden: veiled.hidden };
}
function cardFrontendSegments(source) {
  return cardFrontendLocate(source).segments;
}
// The code block still open at the end of a text whose complete ones all end before `from`, or null. An
// unfinished ordinary code block stays an ordinary code block; only one that already reads as a card
// frontend, or that announced itself as html, is a frontend.
function cardFrontendOpenFence(text, from) {
  var tail = text.slice(from),
    opener = /(?:^|\n)[ \t]{0,3}(`{3,}|~{3,})([^\r\n]*)(?:\r?\n|$)/.exec(tail);
  if (!opener) return null;
  return {
    start: from + opener.index + (opener[0].charAt(0) === '\n' ? 1 : 0),
    frontend: cardFrontendFence(tail.slice(opener.index + opener[0].length)) || /^\s*html\b/i.test(opener[2]),
  };
}
// A reply that is still arriving, and a reply an interruption cut short, can end in the middle of a
// frontend: the fence never closed, or the outermost element never got its closing tag. Such a tail
// is not display markup. Showing it as prose leaks the card's source, and extracting it as a segment
// would hand every fragment a different content hash, so the key would change and the sandbox would
// be torn down and rebuilt on every repaint. This answers where that unfinished block starts, or -1
// when the text ends on finished content. Hidden blocks are veiled already.
function cardFrontendOpenTail(text, rules) {
  var tailOffset = 0,
    closed;
  while ((closed = cardFrontendNextFence(text, tailOffset, rules))) tailOffset = closed.end;
  var tail = text.slice(tailOffset),
    openFence = cardFrontendOpenFence(text, tailOffset);
  if (openFence) return openFence.frontend ? openFence.start : -1;
  var open = [],
    cursor = 0,
    token;
  while ((token = cardFrontendNextTag(tail, cursor))) {
    if (token.kind === 'open') {
      var end = token.end;
      if (!cardFrontendSelfClosed(tail, token)) {
        if (CARD_FRONTEND_RAW_TEXT[token.name]) end = cardFrontendRawTextEnd(tail, token);
        else open.push(token);
      }
      // A raw text element still waiting for its closing tag is the unfinished block itself.
      if (end < 0) {
        open.push(token);
        break;
      }
      cursor = end;
      continue;
    }
    if (token.kind === 'close')
      for (var depth = open.length - 1; depth >= 0; depth--)
        if (open[depth].name === token.name) {
          open.length = depth;
          break;
        }
    cursor = token.end;
  }
  if (!open.length) return -1;
  // Unbalanced prose is ordinary prose. Only a tail that already carries the features this module
  // runs — a script, a style, or an inline handler — is held back as an unfinished frontend.
  var partial = tail.slice(open[0].start);
  if (!cardFrontendExecutable(partial) && !/<\s*(?:script|style)\b/i.test(partial)) return -1;
  return tailOffset + open[0].start;
}
function cardFrontendOpenTailStart(source) {
  var last = cardFrontendLocate(source, true).segments.at(-1);
  return last && last.unfinished ? last.start : -1;
}
// The text without its hidden blocks. Tags spelled in frontend code are code and stay.
function cardFrontendDropHidden(value) {
  return cardFrontendCut(value, cardFrontendLocate(value).hidden);
}
// The text without the given ranges, in order and not overlapping: `filler`, or else the range's own gap, takes
// the place of each.
function cardFrontendCut(text, ranges, filler) {
  var output = '',
    cursor = 0;
  ranges.forEach(function (range) {
    output += text.slice(cursor, range.start) + (filler === undefined ? range.gap : filler);
    cursor = range.end;
  });
  return output + text.slice(cursor);
}
// The parts of a frontend that are interface code: everything except thinking and variable blocks written
// between the elements of bare markup.
function cardFrontendCodeRanges(segment, hidden) {
  var ranges = [],
    from = segment.start;
  function push(until) {
    if (until > from) ranges.push({ start: from, end: until });
  }
  hidden.forEach(function (block) {
    if (block.note || block.start < segment.start || block.start >= segment.end) return;
    push(block.start);
    from = block.end;
  });
  push(segment.end);
  return ranges;
}
// Rules written for prose must not rewrite card code, so frontends leave the text before such a rule
// runs: `text` carries short marks in their place. Afterwards restore() puts the exact code back, or take()
// hands each frontend over with the borders it had in the source. `unfinished` also holds a frontend the
// text breaks off in. `forThinking` holds what stands in hidden blocks too, so tags mentioned there neither
// open nor close any thinking.
function cardFrontendHold(value, unfinished, forThinking) {
  var source = String(value == null ? '' : value),
    located = cardFrontendLocate(source, unfinished),
    segments = located.segments,
    prefix = '\uE300',
    ranges = [],
    held = [],
    output = '',
    cursor = 0;
  while (source.indexOf(prefix) >= 0) prefix += '\uE300';
  segments.forEach(function (segment, index) {
    cardFrontendCodeRanges(segment, located.hidden).forEach(function (range) {
      ranges.push({ start: range.start, end: range.end, segment: index });
    });
  });
  if (forThinking)
    located.hidden.forEach(function (block) {
      var start = block.thinking ? block.bodyStart : block.start,
        end = block.thinking ? block.bodyEnd : block.end,
        inCode = ranges.some(function (range) {
          return range.segment >= 0 && block.start >= range.start && block.start < range.end;
        });
      if (!inCode && source.slice(start, end).trim()) ranges.push({ start: start, end: end, segment: -1 });
    });
  ranges.sort(function (left, right) {
    return left.start - right.start;
  });
  ranges.forEach(function (range) {
    output += source.slice(cursor, range.start) + prefix + held.length + '\uE301';
    held.push({ code: source.slice(range.start, range.end), segment: range.segment });
    cursor = range.end;
  });
  var mark = new RegExp(prefix + '(\\d+)\uE301', 'g');
  function restore(text) {
    if (!held.length) return text;
    return String(text).replace(mark, function (_, index) {
      return held[Number(index)].code;
    });
  }
  // place({ html, unfinished }, index) returns what stands for the frontend; index is its place in the source.
  function take(text, place) {
    var found = Array.from(String(text).matchAll(mark)),
      result = '',
      from = 0;
    for (var i = 0; i < found.length; i++) {
      var index = held[Number(found[i][1])].segment,
        start = found[i].index;
      while (found[i + 1] && held[Number(found[i + 1][1])].segment === index) i++;
      var end = found[i].index + found[i][0].length,
        segment = segments[index],
        html = segment.fenced ? segment.html : restore(text.slice(start, end));
      result += text.slice(from, start) + place({ html: html, unfinished: segment.unfinished === true }, index);
      from = end;
    }
    return result + text.slice(from);
  }
  return { text: output + source.slice(cursor), restore: restore, take: take };
}
// Only whole placeholders go: card code may use the same private characters as icon glyphs.
function cardFrontendStripMarkers(value) {
  var source = String(value == null ? '' : value),
    mark = new RegExp(CARD_FRONTEND_MARK_OPEN + '\\d+' + CARD_FRONTEND_MARK_CLOSE, 'g'),
    before;
  do {
    before = source;
    source = source.replace(mark, '');
  } while (source !== before);
  return source;
}
// md() calls this before the sanitiser runs, and only when a caller passed a frontendOwner; every
// other md() consumer keeps the exact display behaviour it had before this module existed.
// options.frontendHeld is the hold the text's clean-up already ran under.
function cardFrontendExtract(text, options) {
  // Only the two callers that know the text may break off mid frontend ask for the unfinished tail to
  // be held back: the live stream, and a message an interruption left incomplete.
  var pending =
      options && options.frontendStreaming ? 'streaming' : options && options.frontendIncomplete ? 'incomplete' : '',
    held = (options && options.frontendHeld) || cardFrontendHold(text, !!pending),
    // A message that already contains the private use placeholder characters would otherwise produce a
    // second node with the same key, so any pre-existing marker is removed before new ones are made.
    source = cardFrontendStripMarkers(options && options.frontendHeld ? text : held.text),
    owner = objectRecord(options && options.frontendOwner),
    frames = [];
  if (!owner || isRisuCharacter(cardFrontendCharacter(owner))) return { text: held.restore(source), frames: frames };
  var output = held.take(source, function (segment, index) {
    if (segment.unfinished) frames.push({ index: index, pending: pending, source: segment.html });
    else {
      var key = [
        String(owner.charId || ''),
        String(owner.sessionId || ''),
        owner.messageSeq ? 'seq:' + owner.messageSeq : 'index:' + owner.messageIndex,
        String(index),
        cardFrontendHash(segment.html),
      ].join('|');
      _cardFrontendSource.set(key, { html: segment.html, owner: owner });
      frames.push({ key: key, index: index });
    }
    return CARD_FRONTEND_MARK_OPEN + (frames.length - 1) + CARD_FRONTEND_MARK_CLOSE;
  });
  return { text: output, frames: frames };
}
// Whether a card may run its frontends, and which session it is in, is the same answer for every
// message of one render. The renderer already threads a per-render context object through
// messageHtml, so the answer is derived once there instead of once per rendered row.
function cardFrontendRenderScope(char, renderContext) {
  var context = renderContext && typeof renderContext === 'object' ? renderContext : null,
    scope = context && context.cardFrontendScope;
  if (scope && scope.char === char) return scope;
  scope = { char: char, ready: cardFrontendReady(char), session: cardFrontendSession(char) };
  if (context) context.cardFrontendScope = scope;
  return scope;
}
// One owner identifies one message slot; md() only extracts when a caller supplies it, so the
// streaming draft (which has no owner) keeps rendering through the sanitiser until the reply commits.
function cardFrontendOwner(char, messageIndex, renderContext) {
  var index = Math.floor(Number(messageIndex));
  if (!char || !Number.isFinite(index) || index < 0) return null;
  var scope = cardFrontendRenderScope(char, renderContext);
  // A card whose running components are disabled keeps the display it already had: the markup stays
  // in the sanitiser pipeline instead of being taken away for an iframe that will not start.
  if (!scope.ready) return null;
  var session = scope.session;
  var message = session && session.msgs && session.msgs[index];
  return {
    charId: String(char.id || ''),
    sessionId: String((session && session.id) || ''),
    messageIndex: index,
    messageSeq: Number(message && message.seq) || null,
  };
}
// The sequence number the session gives its next message.
function cardFrontendNextMessageSeq(session) {
  return heldMessageSeq(session) || ensureMessageSequences(session).nextMessageSeq;
}
// A new reply has no row in the session yet, so its owner is the slot it is about to take: the index
// after the last message, and the sequence number the session would allocate next. Predicting both
// makes the placeholder key identical before and after the commit, so the sandbox mounted while the
// fence was still streaming is the same sandbox the committed message shows.
function cardFrontendStreamOwner(char) {
  if (!char || !cardFrontendReady(char)) return null;
  var session = cardFrontendSession(char);
  if (!session || !Array.isArray(session.msgs)) return null;
  return {
    charId: String(char.id || ''),
    sessionId: String(session.id || ''),
    messageIndex: session.msgs.length,
    messageSeq: cardFrontendNextMessageSeq(session),
    // That sequence number is a prediction until the reply commits; see cardFrontendRequireCurrent.
    pendingCommit: true,
  };
}
function cardFrontendPendingHtml(frame) {
  var source = String((frame && frame.source) || '');
  if (frame.pending === 'streaming')
    return '<div class="yeyu-card-frontend-streaming" role="status"' + cardFrontendLabel('界面生成中…') + '></div>';
  return (
    '<details class="yeyu-card-frontend-truncated"><summary' +
    cardFrontendLabel('未完成的界面代码') +
    '></summary><pre><code>' +
    esc(source) +
    '</code></pre></details>'
  );
}
function cardFrontendPlaceholderHtml(frame) {
  if (!frame) return '';
  if (frame.pending) return cardFrontendPendingHtml(frame);
  return (
    '<div class="yeyu-card-frontend" data-frontend-key="' +
    escAttr(frame.key) +
    '">' +
    '<div class="yeyu-card-frontend-bar">' +
    cardFrontendBarHtml(frame.key, '停止', '重新载入') +
    '</div>' +
    '<div class="yeyu-card-frontend-slot"></div>' +
    '<p class="yeyu-card-frontend-note" hidden></p></div>'
  );
}

// ---- per card scan: what the card ships, what it needs, where it loads from ----
// Carrier sources are read straight from the card, never through cardScriptStack(): the stack asks
// this module whether the card ships a frontend, so going back through it would recurse.
// char.regexScripts and extensions.regex_scripts are two views of one list: the normalized live rows
// and the card's own extension block. Reading both would count every script twice, so the live rows
// win and the extension block only answers for a card whose import left regexScripts empty.
function cardFrontendRegexRows(char) {
  var live = Array.isArray(char && char.regexScripts) ? char.regexScripts : [],
    standard = cardScriptStandardExtensions(char),
    raw = Array.isArray(standard && standard.regex_scripts) ? standard.regex_scripts : [];
  return live.length ? live : raw;
}
function cardFrontendCarrierTexts(char) {
  if (isRisuCharacter(char)) return [];
  var rows = [],
    push = function (value) {
      var text = String(value == null ? '' : value);
      if (text) rows.push(text);
    };
  cardFrontendRegexRows(char).forEach(function (script) {
    var row = objectRecord(script);
    if (row) push(row.replaceString || row.replacement);
  });
  push(char && char.first_mes);
  (Array.isArray(char && char.alternate_greetings) ? char.alternate_greetings : []).forEach(push);
  return rows;
}
// Names the contracted API batches do not implement. The dependency report names them up front, and
// the resident runtime exposes explicit failures instead of pretending the operation succeeded.
var CARD_FRONTEND_UNBRIDGED = ['registerMvuSchema'];
function cardFrontendMissingApis(source) {
  var text = String(source || '');
  return CARD_FRONTEND_UNBRIDGED.filter(function (name) {
    // A name the card imports from its own module is the module's, not a host call.
    return (
      new RegExp('\\b' + name + '\\s*\\(').test(text) &&
      !new RegExp('\\bimport\\s*\\{[^}]*\\b' + name + '\\b[^}]*\\}\\s*from').test(text)
    );
  });
}
// The remote addresses a runtime's own resources load from; every bundled resource is local today.
function cardFrontendRuntimeRemotes(resources) {
  return resources
    .concat(CARD_FRONTEND_PREDEFINE_RESOURCES)
    .map(function (resource) {
      return resource.url;
    })
    .filter(function (url) {
      return /^https?:\/\//i.test(url);
    });
}
function cardFrontendScan(char) {
  if (isRisuCharacter(char)) return cardFrontendEmptyScan();
  var texts = cardFrontendCarrierTexts(char),
    count = 0,
    remotes = [],
    missing = [],
    usesParent = false,
    usesHostInput = false;
  texts.forEach(function (text) {
    cardFrontendSegments(text).forEach(function (segment) {
      count++;
      var html = segment.html,
        pattern = /\bhttps?:\/\/[^\s"'<>)}\]]+/gi,
        match;
      while ((match = pattern.exec(html))) {
        var address = match[0].replace(/[.,;:!?]+$/, '');
        if (remotes.indexOf(address) < 0) remotes.push(address);
      }
      var allowed =
        /(?:\bwindow\s*\.\s*)?\bparent\s*\.\s*document\s*\.\s*(?:getElementById\s*\(\s*(['"])(?:send_textarea|send_but)\1|querySelector(?:All)?\s*\(\s*(['"])(?:#send_textarea|textarea|#send_but)\2)\s*\)/gi;
      if (allowed.test(html)) usesHostInput = true;
      allowed.lastIndex = 0;
      var remaining = html
        .replace(allowed, '')
        .replace(
          /(?:\bwindow\s*\.\s*)?\bparent\s*\.\s*document\s*\.\s*(?:body|head|documentElement|createElement|createTextNode|addEventListener|removeEventListener)\b/gi,
          ''
        );
      if (/\bwindow\s*\.\s*parent\b|\bparent\s*\.\s*(?:document|window)\b/.test(remaining)) usesParent = true;
      cardFrontendMissingApis(html).forEach(function (name) {
        if (missing.indexOf(name) < 0) missing.push(name);
      });
    });
  });
  return {
    count: count,
    remotes: remotes,
    runtimeRemotes: count ? cardFrontendRuntimeRemotes(CARD_FRONTEND_MESSAGE_RESOURCES) : [],
    missing: missing,
    usesParent: usesParent,
    usesHostInput: usesHostInput,
  };
}
// Same address grammar as the dependency report's URL extractor in 31-card-dependencies.js: a
// template-literal `${...}` stays inside the address so both sides yield one identical string.
function cardScriptLibraryAddresses(content) {
  var found = [],
    match,
    pattern = /\bhttps?:\/\/(?:\$\{[^{}]*\}|[^\s"'`<>)}\]])+/gi;
  while ((match = pattern.exec(String(content || '')))) {
    var address = match[0].replace(/[.,;:!?]+$/, '');
    if (found.indexOf(address) < 0) found.push(address);
  }
  return found;
}
function cardScriptLibraryModuleAddresses(content) {
  var found = [],
    match,
    pattern = /\bimport\s*(?:\(\s*)?(?:[^'"\r\n;]*?\s+from\s*)?(['"])(https?:\/\/[^'"]+)\1\s*\)?/gim;
  while ((match = pattern.exec(String(content || '')))) if (found.indexOf(match[2]) < 0) found.push(match[2]);
  return found;
}
// What a script's source says about it. The library is looked over at every render, so the reading is kept per
// source text.
var _cardScriptLibraryTraits = new Map();
function cardScriptLibraryTraits(content) {
  var traits = _cardScriptLibraryTraits.get(content);
  if (!traits) {
    traits = {
      remotes: cardScriptLibraryAddresses(content),
      modules: cardScriptLibraryModuleAddresses(content),
      missing: cardFrontendMissingApis(content),
      hash: cardFrontendHash(content),
    };
    if (_cardScriptLibraryTraits.size >= 256) _cardScriptLibraryTraits.clear();
    _cardScriptLibraryTraits.set(content, traits);
  }
  return traits;
}
function cardScriptLibraryScan(char) {
  if (isRisuCharacter(char)) return cardFrontendEmptyScan();
  var rows = cardFrontendAllScriptRows(char),
    scripts = [],
    unsupported = [];
  rows.forEach(function (row) {
    if (!row.content.trim()) return;
    if (row.type !== 'script') {
      unsupported.push(row);
      return;
    }
    var traits = cardScriptLibraryTraits(row.content);
    scripts.push(Object.assign({}, row, { remotes: traits.remotes, modules: traits.modules, missing: traits.missing }));
  });
  scripts.sort(function (left, right) {
    var a = String(left.id || ''),
      b = String(right.id || '');
    return a < b ? -1 : a > b ? 1 : 0;
  });
  var active = scripts.filter(function (row) {
      return row.enabled;
    }),
    disabled = scripts.filter(function (row) {
      return !row.enabled;
    }),
    remotes = [],
    runtimeRemotes = active.length ? cardFrontendRuntimeRemotes(CARD_SCRIPT_LIBRARY_RESOURCES) : [];
  scripts.forEach(function (row) {
    row.remotes.forEach(function (address) {
      remotes.push({ name: row.name, address: address, source: row.source });
    });
  });
  runtimeRemotes.forEach(function (address) {
    remotes.push({ name: '脚本库运行环境', address: address, source: '夜欲脚本库运行环境' });
  });
  return {
    scripts: scripts,
    active: active,
    disabled: disabled,
    unsupported: unsupported,
    remotes: remotes,
    runtimeRemotes: runtimeRemotes,
  };
}
function cardScriptLibrarySignature(char) {
  var scan = cardScriptLibraryScan(char);
  return cardFrontendHash(
    JSON.stringify(
      scan.scripts.map(function (row) {
        return [row.id, row.name, row.type, row.enabled, cardScriptLibraryTraits(row.content).hash].concat(
          row.worldbook || []
        );
      })
    )
  );
}
function cardFrontendSignature(char) {
  var greetings = (Array.isArray(char && char.alternate_greetings) ? char.alternate_greetings : []).join('\u0000');
  return cardFrontendHash(String((char && char.first_mes) || '') + '\u0000' + greetings);
}
function cardFrontendReady(char) {
  return !!char && !isRisuCharacter(char) && char.scriptsEnabled !== false && !!cardScriptsEnabled(char);
}

// TavernHelper's extension_settings is application-global. Keep its established app settings branch;
// saveData owns the app-wide debounce/coalescing queue, so no iframe-owned dirty timer can disappear
// on a card/session switch.
function cardFrontendExtensionSettingsSnapshot() {
  var settings = D && objectRecord(D.settings),
    tree = settings && objectRecord(settings.tavernHelperExtensionSettings);
  return tree ? cardFrontendCopy(tree) : {};
}
function cardFrontendExtensionSettingsEqual(left, right) {
  if (left === right) return true;
  if (left instanceof RegExp && right instanceof RegExp)
    return left.source === right.source && left.flags === right.flags;
  if (Array.isArray(left) || Array.isArray(right))
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every(function (value, index) {
        return cardFrontendExtensionSettingsEqual(value, right[index]);
      })
    );
  var a = objectRecord(left),
    b = objectRecord(right);
  if (!a || !b) return false;
  var keys = Array.from(new Set(Object.keys(a).concat(Object.keys(b))));
  return keys.every(function (key) {
    return (
      Object.prototype.hasOwnProperty.call(a, key) === Object.prototype.hasOwnProperty.call(b, key) &&
      cardFrontendExtensionSettingsEqual(a[key], b[key])
    );
  });
}
function cardFrontendMergeExtensionSettings(base, next, current) {
  base = objectRecord(base) || {};
  next = objectRecord(next) || {};
  current = objectRecord(current) || {};
  Array.from(new Set(Object.keys(base).concat(Object.keys(next)))).forEach(function (key) {
    var had = Object.prototype.hasOwnProperty.call(base, key),
      has = Object.prototype.hasOwnProperty.call(next, key);
    if (had && !has) {
      delete current[key];
      return;
    }
    if (!has || (had && cardFrontendExtensionSettingsEqual(base[key], next[key]))) return;
    if (objectRecord(base[key]) && objectRecord(next[key]) && objectRecord(current[key]))
      cardFrontendMergeExtensionSettings(base[key], next[key], current[key]);
    else current[key] = cardFrontendCopy(next[key]);
  });
  return current;
}
function cardFrontendSyncAudioSettings() {
  var live = _cardScriptLibraryLive,
    settings = D && D.settings,
    root = settings && objectRecord(settings.tavernHelperExtensionSettings),
    helper = root && objectRecord(root.tavern_helper),
    canonical = helper && objectRecord(helper.audio);
  if (!live) return;
  function syncTree(tree) {
    tree = objectRecord(tree);
    if (!tree) return;
    var targetHelper = objectRecord(tree.tavern_helper);
    if (!canonical) {
      if (targetHelper) delete targetHelper.audio;
      return;
    }
    if (!targetHelper) targetHelper = tree.tavern_helper = {};
    var target = objectRecord(targetHelper.audio);
    if (!target) target = targetHelper.audio = {};
    Object.keys(target).forEach(function (key) {
      delete target[key];
    });
    Object.keys(canonical).forEach(function (key) {
      target[key] = cardFrontendCopy(canonical[key]);
    });
  }
  syncTree(live.extensionSettingsBase);
  var frame = live.frame && live.frame.contentWindow;
  try {
    if (frame) syncTree(frame.extension_settings);
  } catch {
    // The frame may already be torn down.
  }
}
function cardFrontendPersistExtensionSettings(live, value, urgent) {
  if (!live || live.kind !== 'library') throw new Error('酒馆助手设置只提供给常驻脚本库');
  if (!D || !objectRecord(D.settings)) throw new Error('设置尚未加载');
  var tree = objectRecord(value);
  if (!tree) throw new Error('酒馆助手设置必须是对象');
  var current = objectRecord(D.settings.tavernHelperExtensionSettings) || {};
  D.settings.tavernHelperExtensionSettings = cardFrontendMergeExtensionSettings(
    live.extensionSettingsBase,
    tree,
    current
  );
  live.extensionSettingsBase = cardFrontendCopy(tree);
  tavernAudioApplySettings('bgm');
  tavernAudioApplySettings('ambient');
  cardFrontendSyncAudioSettings();
  live.extensionSettingsRevision = (Number(live.extensionSettingsRevision) || 0) + 1;
  live.extensionSettingsDirty = true;
  return cardFrontendSaveExtensionSettings(live, urgent ? { urgent: true } : undefined);
}
// Saves the app settings and clears the dirty mark unless a newer edit arrived meanwhile.
function cardFrontendSaveExtensionSettings(live, options) {
  var revision = live.extensionSettingsRevision;
  return Promise.resolve(saveData('meta', options)).then(function () {
    if (live.extensionSettingsRevision === revision) live.extensionSettingsDirty = false;
    return true;
  });
}
function cardFrontendFlushExtensionSettings(live) {
  if (!live || !live.extensionSettingsDirty) return Promise.resolve(true);
  return cardFrontendSaveExtensionSettings(live, { urgent: true });
}
function cardFrontendSettingsSaveFailed(error) {
  toast('脚本设置保存失败：' + String((error && error.message) || error), 'err');
}

// ---- the data the frame is seeded with ----
function cardFrontendSession(char) {
  return char ? getActiveSession(char.id) : null;
}
function cardFrontendFindSession(char, sessionId) {
  var box = char && D && D.chats && D.chats[char.id];
  return (
    (box &&
      Array.isArray(box.sessions) &&
      box.sessions.find(function (row) {
        return row && String(row.id || '') === sessionId;
      })) ||
    null
  );
}
var CARD_FRONTEND_ST_MESSAGE_KEYS = {
  role: 1,
  content: 1,
  time: 1,
  seq: 1,
  reasoning: 1,
  original_content: 1,
  swipes: 1,
  swipeId: 1,
  name: 1,
  is_user: 1,
  is_system: 1,
  user: 1,
  mes: 1,
  message: 1,
  send_date: 1,
  swipe_id: 1,
  variables: 1,
  __yeyu_seq: 1,
  edited: 1,
  translated: 1,
  restored: 1,
  reverted: 1,
  hidden: 1,
  excludeFromMemory: 1,
  excludeFromWorldBook: 1,
  excludeFromUsage: 1,
  continued: 1,
  continueBase: 1,
  continueBaseState: 1,
  regenerated: 1,
  incomplete: 1,
  streamDraft: 1,
  isStreamDraft: 1,
  speaker: 1,
  speakerId: 1,
  opening: 1,
  openingIndex: 1,
  generationMeta: 1,
  swipeGenerationMeta: 1,
  swipeReasoning: 1,
  images: 1,
  swipeImages: 1,
  toolCalls: 1,
  swipeToolCalls: 1,
  yeyuMvu: 1,
  kind: 1,
  branchReturnSummary: 1,
  branchReturnCopy: 1,
  bridgeVersion: 1,
  mergeId: 1,
  originBranchSessionId: 1,
  originParentSessionId: 1,
  sourceHash: 1,
  mergeSourceHash: 1,
  revertReason: 1,
  originStartSeq: 1,
  originEndSeq: 1,
  branchPointSeq: 1,
  createdAt: 1,
  copySeq: 1,
  returnBrief: 1,
  returnMode: 1,
  previousMerge: 1,
  sourceRef: 1,
  cacheContext: 1,
  cacheContextVersion: 1,
  memoryRetrievalFingerprint: 1,
  vectorRetrievalFingerprint: 1,
  worldBookSnapshot: 1,
  worldBookMetrics: 1,
  worldBookInChat: 1,
  authorNoteContext: 1,
};
function cardFrontendSafeOwnKey(key) {
  return key !== '__proto__' && key !== 'prototype' && key !== 'constructor';
}
// A message field a script owns: one the SillyTavern message view neither derives nor maps from Yeyu's own.
function cardFrontendScriptOwnedKey(key) {
  return cardFrontendSafeOwnKey(key) && !CARD_FRONTEND_ST_MESSAGE_KEYS[key];
}
// `shared` leaves the stored values uncopied, for a receiver that copies the whole view itself.
function cardFrontendSillyTavernMessage(char, message, shared) {
  var row = {};
  Object.keys(message || {})
    .filter(cardFrontendScriptOwnedKey)
    .forEach(function (key) {
      row[key] = shared ? message[key] : cardFrontendCopy(message[key]);
    });
  Object.assign(row, messageTavernIdentity(char, message));
  row.mes = String((message && message.content) || '');
  row.send_date = Number(message && message.time) || 0;
  row.swipes = Array.isArray(message && message.swipes) ? message.swipes.map(String) : [row.mes];
  row.__yeyu_seq = cardFrontendWholeNumber(message && message.seq);
  if (message) {
    var extra = functionToolExtraView(
      message,
      row.swipe_id,
      hostWriteImageExtraView(message, row.swipe_id, Object.assign({}, objectRecord(row.extra)))
    );
    if (Object.keys(extra).length) row.extra = extra;
  }
  row.variables = row.swipes.map(function (_, index) {
    return shared ? hostWriteMessageDataView(message, index, char) : cardFrontendHostMessageData(message, index, char);
  });
  return row;
}
function cardFrontendSillyTavernContext(char, session, shared) {
  hostVariableSchemaSync();
  return {
    sillyTavernChat: (session && Array.isArray(session.msgs) ? session.msgs : []).map(function (message) {
      cardFrontendNoteSentVariables(message);
      return cardFrontendSillyTavernMessage(char, message, shared);
    }),
    sillyTavernChatId: String((session && session.id) || ''),
  };
}
function cardFrontendOwnedSession(live) {
  return cardFrontendFindSession(
    cardFrontendCharacter(live),
    String((live && live.owner && live.owner.sessionId) || '')
  );
}
// Whether a running instance belongs to this character's chat.
function cardFrontendLiveOwns(live, charId, sessionId) {
  return (
    !!live &&
    String(live.charId || '') === String(charId || '') &&
    String((live.owner && live.owner.sessionId) || '') === String(sessionId || '')
  );
}
function cardFrontendLiveIsCurrent(live) {
  var char = cardFrontendCharacter(live),
    session = char && cardFrontendSession(char);
  return !!(
    live &&
    live.state !== 'disposed' &&
    session &&
    cardFrontendLiveOwns(live, D && D.currentCharId, session.id)
  );
}
// Losing ownership is a refusal, not a failure: the instance simply no longer speaks for what is on
// screen. The tag lets the one caller for which that is an ordinary outcome — a frame's own
// bootstrap — tell it apart from a genuine error without repeating the ownership rules.
function cardFrontendStaleError(message) {
  var error = new Error(message);
  error.cardFrontendStale = true;
  return error;
}
function cardFrontendRequireCurrent(live) {
  if (live && live.cancelled) throw cardFrontendAbortError('卡片脚本');
  if (!cardFrontendLiveIsCurrent(live)) throw cardFrontendStaleError('角色或对话已切换，卡片操作已取消');
  var char = cardFrontendCharacter(live),
    session = cardFrontendOwnedSession(live);
  if (!char || !session) throw cardFrontendStaleError('卡片界面已失效，请重新打开对话');
  if (live.kind !== 'library' && live.owner.messageSeq) {
    var index = session.msgs.findIndex(function (message) {
      return message.seq === live.owner.messageSeq;
    });
    // A frontend mounted on the reply still being written names the sequence number that reply will
    // be given, which the session does not hold yet. Looking it up would read "deleted" and stand the
    // instance down on every repaint, so the draft keeps the slot its owner already names; the commit
    // puts the sequence number in place and the ordinary check takes over from there.
    if (index < 0) {
      if (live.owner.pendingCommit !== true) throw cardFrontendStaleError('这条消息已删除，卡片操作已取消');
      // Messages added while the reply is written go before it.
      live.owner.messageIndex = session.msgs.length;
    } else {
      live.owner.messageIndex = index;
      if (live.owner.pendingCommit === true) delete live.owner.pendingCommit;
    }
  }
  return { char: char, session: session };
}
// The script library reads the live chat and the SillyTavern globals; a message frame reads its own slot.
function cardFrontendConfig(char, session, owner, token, library) {
  var index = cardFrontendWholeNumber(owner && owner.messageIndex),
    rows = sessionMessagesShown(session),
    result = {
      token: token,
      liveContext: library === true,
      messageId: index,
      lastMessageId: Math.max(0, rows.length - 1),
      events: CARD_FRONTEND_EVENTS.slice(),
      iframeEventValues: cardFrontendCopy(CARD_FRONTEND_IFRAME_EVENT_VALUES),
      tavernEventValues: cardFrontendCopy(CARD_FRONTEND_TAVERN_EVENT_VALUES),
      viewportHeight: cardFrontendViewportHeight(),
    };
  if (library === true)
    Object.assign(
      result,
      { sillyTavern: true, extensionSettings: cardFrontendExtensionSettingsSnapshot() },
      cardFrontendSillyTavernContext(char, session)
    );
  return result;
}
function cardFrontendViewportHeight() {
  var host = cardFrontendChatHost(),
    available = host ? Math.floor(chatReadableHeight(host)) : 0,
    fallback = Math.floor(
      Number(window.innerHeight || (document.documentElement && document.documentElement.clientHeight)) || 1
    );
  return Math.max(1, available || fallback);
}
// The instance a frame speaks for, found by its token and its own window; retiring frames included.
function cardFrontendLiveForToken(token, source) {
  token = String(token || '');
  var owns = function (row) {
      return !!row && row.token === token && !!row.frame && row.frame.contentWindow === source;
    },
    retiring = _cardFrontendRetiring.get(token);
  return (
    Array.from(_cardFrontendLive.values()).find(owns) ||
    (owns(_cardScriptLibraryLive) ? _cardScriptLibraryLive : null) ||
    (retiring && owns(retiring.live) ? retiring.live : null)
  );
}
// The same, but only while the instance is not being torn down.
function cardFrontendActiveLive(token, source) {
  var live = cardFrontendLiveForToken(token, source);
  return live && !_cardFrontendRetiring.has(live.token) ? live : null;
}
function cardFrontendDirectConfig(token, source) {
  var live = cardFrontendDirectLive(token, source),
    context = cardFrontendRequireCurrent(live),
    library = live.kind === 'library',
    config = cardFrontendConfig(context.char, context.session, live.owner, live.token, library);
  if (!library && live.normalGeometry) config.viewportHeight = live.normalGeometry.viewportHeight;
  if (library) config.scripts = live.scripts || [];
  return config;
}
// Rows of SillyTavern.chat: all of them, or for a frame that keeps the saved ones itself only the reply still
// being written, when there is one on the page.
function cardFrontendDirectChatRows(token, source, pendingOnly) {
  var live = cardFrontendActiveLive(token, source);
  if (!live || !cardFrontendLiveIsCurrent(live)) return [];
  var context = cardFrontendRequireCurrent(live);
  cardFrontendMarkRead(live);
  return sessionMessagesShown(context.session)
    .filter(function (_, index) {
      return !pendingOnly || messageShownPending(context.session, index);
    })
    .map(function (message) {
      return cardFrontendSillyTavernMessage(context.char, message, true);
    });
}
// A frame asking whether it may still reach the host page needs the ownership verdict of a config
// read, not the config: for the script library that config carries the whole chat.
function cardFrontendDirectAlive(token, source) {
  if (_cardFrontendLeaving && _cardFrontendLeaving === token) return true;
  var live = cardFrontendActiveLive(token, source);
  if (!live) return false;
  try {
    cardFrontendRequireCurrent(live);
    return true;
  } catch {
    return false;
  }
}
// A frame document is mounted now and runs a task later, so the reader can change character or
// session in between: the instance the host handed the slot to is stale before its first line runs.
// That is the one moment where losing ownership is normal, so the bootstrap gets its own entry — it
// stands the instance down and starts nothing instead of reporting an error. Every other entry keeps
// throwing, so a card script that is already running can never reach across a switch.
function cardFrontendDirectStartup(token, source) {
  var live = cardFrontendActiveLive(token, source);
  if (!live) return null;
  if (live.kind === 'library') {
    if (live.started) {
      cardScriptLibraryReloaded(live);
      return null;
    }
    live.started = true;
  }
  try {
    var config = cardFrontendDirectConfig(token, source);
    if (live.kind !== 'library') {
      live.seenState = cardFrontendSeenState(live);
      live.seenIndex = live.owner.messageIndex;
      live.hasRead = false;
      live.missed = new Map();
    }
    return config;
  } catch (error) {
    if (!error || error.cardFrontendStale !== true) throw error;
    cardFrontendCancelStartup(live);
    return null;
  }
}
// What a message frontend can read about its own message when its scripts start. Empty while the reply is still
// being written: the message is not in the chat yet, so whatever the card read then was not its own.
function cardFrontendSeenState(live) {
  if (live.owner.pendingCommit === true) return '';
  var session = cardFrontendOwnedSession(live),
    message = session && session.msgs[live.owner.messageIndex];
  return message
    ? cardFrontendHash(
        JSON.stringify([
          live.owner.messageIndex,
          message.content,
          messageActiveSwipeIndex(message),
          hostWriteMessageDataView(message, null, cardFrontendCharacter(live)),
          session.stscriptVars || null,
        ])
      )
    : '';
}
// A frontend shows what it has read of the chat, and is out of date once that reads differently. One that never looked
// shows the same whatever is written there, so nothing it has loaded or been told since is thrown away for that.
function cardFrontendMarkRead(live) {
  if (live.kind === 'library' || live.hasRead || live.seenState === undefined) return;
  live.hasRead = true;
  live.seenState = cardFrontendSeenState(live);
}
var CARD_FRONTEND_STATE_READS = new Set([
  'getAllVariables',
  'mvuCall',
  'substitudeMacros',
  'formatAsDisplayedMessage',
  'retrieveDisplayedMessage',
]);
function cardFrontendNoteStateCall(live, name, args) {
  if (live.kind === 'library' || !live.missed) return;
  // Announced to scripts that are not there to answer yet.
  if ((name === 'eventEmit' || name === 'eventEmitAndWait') && !cardScriptLibraryReady()) {
    var event = cardFrontendEventName(args && args.name);
    live.missed.set('eventEmit ' + event, function () {
      return _cardFrontendEventListeners.some(function (row) {
        return row.name === event && row.live === _cardScriptLibraryLive;
      });
    });
  }
  if (live.hasRead) return;
  var type = String((args && (args.type || (args.option && args.option.type))) || 'chat');
  if (
    CARD_FRONTEND_STATE_READS.has(name) ||
    // Messages looked up for something the reader just did are part of that, not of what the page shows.
    (name === 'getChatMessages' && !live.actedAt) ||
    ((name === 'getVariables' || name === 'facadeVariable') && (type === 'chat' || type === 'message'))
  )
    cardFrontendMarkRead(live);
}
// A frontend reached for something of the script library or the app: `name` when it looked it up on the page itself.
function cardFrontendNoteRead(token, name) {
  var live = Array.from(_cardFrontendLive.values()).find(function (row) {
    return row.token === token;
  });
  if (!live || !live.missed) return;
  if (name !== undefined && (!(name in window) || cardScriptLibraryAwayWith(name))) {
    live.missed.set(name, function () {
      return name in window;
    });
    return;
  }
  // One that keeps looking has found it by itself.
  live.missed.delete(name);
  cardFrontendMarkRead(live);
}
function cardFrontendOutdated(live) {
  return (
    live.seenState !== cardFrontendSeenState(live) &&
    (live.hasRead || live.seenState === '' || live.seenIndex !== live.owner.messageIndex)
  );
}
var CARD_FRONTEND_LOOK_MS = 500;
// The library has started, or got to this chat: frontends that wanted something of it too early start again.
function cardFrontendRebuildMissed() {
  var missed = function (live) {
    return Array.from((live.missed || new Map()).values()).some(function (arrived) {
      return arrived();
    });
  };
  Array.from(_cardFrontendLive.values()).forEach(function (live) {
    if (missed(live)) cardFrontendRebuildWhenIdle(live, missed);
  });
}
function cardFrontendCancelStartup(live) {
  if (!live) return false;
  if (live.kind === 'library') return _cardScriptLibraryLive === live ? cardScriptLibraryDispose() : false;
  var key = String(live.key || '');
  if (_cardFrontendLive.get(key) !== live) return false;
  cardFrontendDispose(key);
  // Whatever the queue was holding for this frame is free again the moment it stands down.
  if (_cardFrontendMountingKey === key) cardFrontendReleaseMountGate(false);
  // The frame never laid anything out, so the block is still the placeholder box it was mounted at:
  // putting the placeholder back moves nothing and needs no layout compensation.
  if (live.node && live.node.isConnected) cardFrontendShowPending(live.node, key);
  return true;
}
function cardFrontendSurfaceHostApiError(live, name, error) {
  if (!live) return;
  var detail = String((error && error.message) || error || '未知错误'),
    key = String(name || '') + '\u0000' + detail;
  if (live.lastVisibleHostError === key) return;
  live.lastVisibleHostError = key;
  setTimeout(function () {
    if (live.lastVisibleHostError === key) live.lastVisibleHostError = '';
  }, 100);
  toast('卡片操作失败：' + detail, 'err');
}
// A synchronous host call answers synchronously (the frame's requestSync relies on it); either way a
// failure is shown to the reader as well as returned to the card.
function cardFrontendDirectCall(token, source, name, args, eventSource) {
  name = String(name || '');
  // A script puts back the world book settings it changed while its frame is torn down (MVU does), when the
  // instance no longer speaks for what is on screen. The settings are everyone's, so this one write still counts.
  var retiring = _cardFrontendRetiring.has(String(token || '')) && cardFrontendLiveForToken(token, source);
  if (retiring && name === 'setLorebookSettings') return hostWriteSetLorebookSettings(retiring, args && args.value);
  var live = cardFrontendDirectLive(token, source, eventSource);
  var called;
  cardFrontendNoteStateCall(live, name, args);
  try {
    called = cardFrontendCall(live, name, args);
  } catch (error) {
    cardFrontendSurfaceHostApiError(live, name, error);
    throw error;
  }
  if (!called || typeof called.then !== 'function') return called;
  return Promise.resolve(called).catch(function (error) {
    cardFrontendSurfaceHostApiError(live, name, error);
    throw error;
  });
}
// The active, still current instance behind a frame's host call; throws for a stale or foreign caller.
function cardFrontendDirectLive(token, source, eventSource) {
  var live = cardFrontendActiveLive(token, source);
  if (!live) throw new Error('卡片界面已失效，请重新打开对话');
  if (live.kind === 'library' && !cardFrontendLiveIsCurrent(live)) live.refused = true;
  cardFrontendRequireCurrent(live);
  cardFrontendEventSourceOptions(live, eventSource);
  return live;
}
// ---- read-only worldbook bridge (Tavern Helper shapes) ----
function cardFrontendWorldbookCategories() {
  return D && D.worldBook && Array.isArray(D.worldBook.categories)
    ? D.worldBook.categories.filter(function (row) {
        return row && typeof row === 'object';
      })
    : [];
}
function cardFrontendWorldbookName(category) {
  return String((category && category.name) || '');
}
function cardFrontendWorldbookCategory(name) {
  var wanted = String(name == null ? '' : name);
  var matches = cardFrontendWorldbookCategories().filter(function (category) {
    return cardFrontendWorldbookName(category) === wanted;
  });
  if (matches.length > 1) throw new Error("世界书名称 '" + wanted + "' 不唯一");
  return matches[0] || null;
}
function cardFrontendWorldbookLogic(value) {
  var text = String(value == null ? '' : value)
      .trim()
      .toLowerCase(),
    byNumber = { 0: 'and_any', 1: 'not_all', 2: 'not_any', 3: 'and_all' };
  return ['and_any', 'and_all', 'not_all', 'not_any'].indexOf(text) >= 0
    ? text
    : byNumber[Math.floor(Number(value))] || 'and_any';
}
function cardFrontendWorldbookPositive(value) {
  var number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}
// The three-state switches: unset stays `unset`, anything else reads as a strict true.
function cardFrontendWorldbookSwitch(value, unset) {
  return value == null ? unset : value === true;
}
function cardFrontendWorldbookType(entry) {
  return entry.constant === true ? 'constant' : entry.vectorized === true ? 'vectorized' : 'selective';
}
function cardFrontendWorldbookProbability(entry) {
  return Math.max(0, Math.min(100, Number(entry.probability == null ? 100 : entry.probability) || 0));
}
function cardFrontendWorldbookUid(entry, index, used) {
  var raw = entry && entry.id,
    number = Number(raw);
  if (!(Number.isSafeInteger(number) && number >= 0))
    number = parseInt(cardFrontendHash(raw == null ? 'entry:' + index : raw), 36);
  while (used[number]) number = (number + 1) >>> 0;
  used[number] = true;
  return number;
}
function cardFrontendWorldbookRows(category) {
  var used = Object.create(null);
  return (Array.isArray(category && category.entries) ? category.entries : [])
    .filter(function (entry) {
      return entry && typeof entry === 'object';
    })
    .map(function (entry, index) {
      var runtime = wbRuntimeEntry(entry, category);
      return { entry: runtime, stored: entry, index: index, uid: cardFrontendWorldbookUid(runtime, index, used) };
    });
}
function cardFrontendWorldbookPosition(entry) {
  var position = String((entry && entry.position) || 'after_char'),
    type = {
      before_char: 'before_character_definition',
      after_char: 'after_character_definition',
      em_top: 'before_example_messages',
      em_bottom: 'after_example_messages',
      an_top: 'before_author_note',
      an_bottom: 'after_author_note',
      at_depth: 'at_depth',
      outlet: 'outlet',
    }[position];
  if (position === 'character_card')
    type =
      String(entry.characterPosition || '') === 'before_desc'
        ? 'before_character_definition'
        : 'after_character_definition';
  if (position === 'before_user') type = 'at_depth';
  return {
    type: type || 'after_character_definition',
    role:
      position === 'before_user'
        ? 'user'
        : ['system', 'assistant', 'user'].indexOf(String((entry && entry.role) || '')) >= 0
          ? String(entry.role)
          : 'system',
    depth: wbDepth(entry && entry.depth),
    order: Number.isFinite(Number(entry && entry.order)) ? Number(entry.order) : 100,
  };
}
function cardFrontendWorldbookRegexKey(value) {
  var text = String(value == null ? '' : value),
    parsed = wbParseRegexKey(text);
  return parsed && parsed.valid ? new RegExp(parsed.pattern, parsed.flags) : text;
}
function cardFrontendWorldbookEntry(row) {
  var entry = row.entry || {},
    position = cardFrontendWorldbookPosition(entry),
    extra = entry._raw && objectRecord(entry._raw.extra) ? cardFrontendCopy(entry._raw.extra) : null,
    result = {
      uid: row.uid,
      name: String(entry.name || entry.comment || entry.id || ''),
      enabled: entry.enabled !== false,
      strategy: {
        type: cardFrontendWorldbookType(entry),
        keys: (entry.keys || []).map(cardFrontendWorldbookRegexKey),
        keys_secondary: {
          logic: cardFrontendWorldbookLogic(entry.selectiveLogic),
          keys: (entry.secondary_keys || []).map(cardFrontendWorldbookRegexKey),
        },
        scan_depth: entry.scanDepth == null ? 'same_as_global' : Math.max(0, Number(entry.scanDepth) || 0),
      },
      position: position,
      content: String(entry.content || ''),
      probability: cardFrontendWorldbookProbability(entry),
      recursion: {
        prevent_incoming: entry.excludeRecursion === true,
        prevent_outgoing: entry.preventRecursion === true,
        delay_until: cardFrontendWorldbookPositive(entry.delayUntilRecursion),
      },
      effect: {
        sticky: cardFrontendWorldbookPositive(entry.sticky),
        cooldown: cardFrontendWorldbookPositive(entry.cooldown),
        delay: cardFrontendWorldbookPositive(entry.delay),
      },
      addMemo: entry.addMemo !== false,
      matchPersonaDescription: entry.matchPersonaDescription === true,
      matchCharacterDescription: entry.matchCharacterDescription === true,
      matchCharacterPersonality: entry.matchCharacterPersonality === true,
      matchCharacterDepthPrompt: entry.matchCharacterDepthPrompt === true,
      matchScenario: entry.matchScenario === true,
      matchCreatorNotes: entry.matchCreatorNotes === true,
      group: String(entry.group || ''),
      groupOverride: entry.groupOverride === true,
      groupWeight: Math.max(1, Number(entry.groupWeight) || 100),
      caseSensitive: cardFrontendWorldbookSwitch(entry.caseSensitive, null),
      matchWholeWords: cardFrontendWorldbookSwitch(entry.matchWholeWords, null),
      useGroupScoring: cardFrontendWorldbookSwitch(entry.useGroupScoring, null),
      automationId: String(entry.automationId || ''),
      ignoreBudget: entry.ignoreBudget === true,
      outletName: String(entry.outletName || ''),
      triggers: Array.isArray(entry.triggers) ? entry.triggers.slice() : [],
      characterFilter: wbCharacterFilter(entry.characterFilter) || [],
    };
  if (extra) result.extra = extra;
  return result;
}
// TavernHelper toLorebookEntry builds only the public LorebookEntry fields; stored source
// fields stay in _raw and never leak into what scripts read or write back.
function cardFrontendLorebookEntry(row) {
  var entry = row.entry || {},
    position = cardFrontendWorldbookPosition(entry),
    atDepth = position.type === 'at_depth',
    keys = (entry.keys || []).map(String),
    filters = (entry.secondary_keys || []).map(String);
  return {
    uid: row.uid,
    display_index: Number.isFinite(Number(entry.displayIndex)) ? Number(entry.displayIndex) : row.index,
    comment: String(entry.comment != null ? entry.comment : entry.name || ''),
    enabled: entry.enabled !== false,
    type: cardFrontendWorldbookType(entry),
    position: atDepth ? 'at_depth_as_' + position.role : position.type,
    depth: atDepth ? position.depth : null,
    order: position.order,
    probability: cardFrontendWorldbookProbability(entry),
    key: keys.slice(),
    keys: keys,
    logic: cardFrontendWorldbookLogic(entry.selectiveLogic),
    filter: filters.slice(),
    filters: filters,
    scan_depth: entry.scanDepth == null ? 'same_as_global' : Math.max(0, Number(entry.scanDepth) || 0),
    case_sensitive: cardFrontendWorldbookSwitch(entry.caseSensitive, 'same_as_global'),
    match_whole_words: cardFrontendWorldbookSwitch(entry.matchWholeWords, 'same_as_global'),
    use_group_scoring: cardFrontendWorldbookSwitch(entry.useGroupScoring, 'same_as_global'),
    automation_id: String(entry.automationId || '') || null,
    exclude_recursion: entry.excludeRecursion === true,
    prevent_recursion: entry.preventRecursion === true,
    delay_until_recursion: entry.delayUntilRecursion == null ? false : entry.delayUntilRecursion,
    content: String(entry.content || ''),
    group: String(entry.group || ''),
    group_prioritized: entry.groupOverride === true,
    group_weight: Math.max(1, Number(entry.groupWeight) || 100),
    sticky: cardFrontendWorldbookPositive(entry.sticky),
    cooldown: cardFrontendWorldbookPositive(entry.cooldown),
    delay: cardFrontendWorldbookPositive(entry.delay),
  };
}
function cardFrontendSillyTavernWorldInfoEntry(row, category) {
  var entry = row.entry || {},
    raw = entry._raw && objectRecord(entry._raw) ? cardFrontendCopy(entry._raw) : {},
    sourcePosition = entry.sourcePosition,
    positionNumber = Number(sourcePosition),
    positions = {
      before_char: 0,
      after_char: 1,
      an_top: 2,
      an_bottom: 3,
      at_depth: 4,
      em_top: 5,
      em_bottom: 6,
      outlet: 7,
    };
  if (
    sourcePosition === '' ||
    sourcePosition == null ||
    !Number.isFinite(positionNumber) ||
    positionNumber < 0 ||
    positionNumber > 7
  )
    positionNumber = positions[String(entry.position || '')] ?? 1;
  var sourceRole = raw.role == null && objectRecord(raw.extensions) ? raw.extensions.role : raw.role,
    roleName = String(sourceRole == null ? entry.role || 'system' : sourceRole).toLowerCase(),
    role = roleName === 'user' || roleName === '1' ? 1 : roleName === 'assistant' || roleName === '2' ? 2 : 0,
    displayIndex = Number(raw.displayIndex ?? raw.display_index ?? entry.displayIndex ?? row.index),
    // The fields the entry and its extensions block both carry, each under its own name.
    excludeRecursion = entry.excludeRecursion === true,
    preventRecursion = entry.preventRecursion === true,
    delayUntilRecursion = entry.delayUntilRecursion || false,
    probability = Number(entry.probability ?? 100),
    useProbability = entry.useProbability !== false,
    depth = Number(entry.depth ?? 4),
    selectiveLogic = Number(entry.selectiveLogic ?? 0),
    group = String(entry.group || ''),
    groupOverride = entry.groupOverride === true,
    groupWeight = Number(entry.groupWeight ?? 100),
    scanDepth = entry.scanDepth == null ? null : Number(entry.scanDepth),
    caseSensitive = cardFrontendWorldbookSwitch(entry.caseSensitive, null),
    matchWholeWords = cardFrontendWorldbookSwitch(entry.matchWholeWords, null),
    useGroupScoring = cardFrontendWorldbookSwitch(entry.useGroupScoring, null),
    automationId = String(entry.automationId || ''),
    vectorized = entry.vectorized === true,
    sticky = Number(entry.sticky || 0),
    cooldown = Number(entry.cooldown || 0),
    delay = Number(entry.delay || 0);
  var extensions = Object.assign({}, objectRecord(raw.extensions) || {}, objectRecord(entry.extensions) || {}, {
    position: positionNumber,
    display_index: displayIndex,
    exclude_recursion: excludeRecursion,
    prevent_recursion: preventRecursion,
    delay_until_recursion: delayUntilRecursion,
    probability,
    useProbability,
    depth,
    selectiveLogic,
    group,
    group_override: groupOverride,
    group_weight: groupWeight,
    scan_depth: scanDepth,
    match_whole_words: matchWholeWords,
    use_group_scoring: useGroupScoring,
    case_sensitive: caseSensitive,
    automation_id: automationId,
    role,
    vectorized,
    sticky,
    cooldown,
    delay,
  });
  Object.assign(raw, {
    uid: row.uid,
    key: cardFrontendCopy(entry.keys || []),
    keysecondary: cardFrontendCopy(entry.secondary_keys || []),
    comment: String(entry.comment != null ? entry.comment : entry.name || ''),
    content: String(entry.content || ''),
    constant: entry.constant === true,
    vectorized,
    selective: entry.selective === true,
    selectiveLogic,
    addMemo: entry.addMemo !== false,
    order: Number(entry.order ?? 100),
    position: positionNumber,
    disable: entry.enabled === false,
    excludeRecursion,
    preventRecursion,
    delayUntilRecursion,
    probability,
    useProbability,
    depth,
    group,
    groupOverride,
    groupWeight,
    scanDepth,
    caseSensitive,
    matchWholeWords,
    useGroupScoring,
    automationId,
    role,
    sticky,
    cooldown,
    delay,
    displayIndex,
    world: cardFrontendWorldbookName(category),
    extensions,
    triggers: cardFrontendCopy(entry.triggers || []),
    characterFilter: wbCharacterFilter(entry.characterFilter) || [],
  });
  return raw;
}
function cardFrontendSillyTavernWorldInfo(category) {
  var entries = {};
  cardFrontendWorldbookRows(category).forEach(function (row) {
    entries[String(row.uid)] = cardFrontendSillyTavernWorldInfoEntry(row, category);
  });
  return { entries: entries };
}
function cardFrontendLorebookFilter(entries, option) {
  var filter = option && option.filter;
  if (!objectRecord(filter)) return entries;
  return entries.filter(function (entry) {
    return Object.keys(filter).every(function (field) {
      var actual = entry[field],
        expected = filter[field];
      if (Array.isArray(actual))
        return (Array.isArray(expected) ? expected : [expected]).every(function (value) {
          return actual.indexOf(value) >= 0;
        });
      if (typeof actual === 'string') return actual.indexOf(String(expected)) >= 0;
      return actual === expected;
    });
  });
}
function cardFrontendLorebookMerge(base, patch) {
  if (Array.isArray(patch)) {
    var list = Array.isArray(base) ? cardFrontendCopy(base) : [];
    Object.keys(patch).forEach(function (key) {
      list[key] = cardFrontendLorebookMerge(list[key], patch[key]);
    });
    return list;
  }
  if (objectRecord(patch)) {
    var out = objectRecord(base) ? cardFrontendCopy(base) : {};
    Object.keys(patch).forEach(function (key) {
      if (cardFrontendSafeOwnKey(key)) out[key] = cardFrontendLorebookMerge(out[key], patch[key]);
    });
    return out;
  }
  return cardFrontendCopy(patch);
}
function cardFrontendLorebookHas(value, key) {
  return !!value && Object.prototype.hasOwnProperty.call(value, key);
}
// A public position names the stored one; at_depth_as_<role> also carries the role, which the source
// keeps as an index in _raw.
function cardFrontendLorebookStorePosition(row, value) {
  var name = String(value == null ? '' : value),
    mapped = {
      before_character_definition: 'before_char',
      after_character_definition: 'after_char',
      before_example_messages: 'em_top',
      after_example_messages: 'em_bottom',
      before_author_note: 'an_top',
      after_author_note: 'an_bottom',
      outlet: 'outlet',
    }[name],
    role = /^at_depth_as_(user|assistant|system)$/.exec(name);
  row.position = role || name === 'at_depth' ? 'at_depth' : mapped || 'after_char';
  row.sourcePosition = WB_POSITION_BY_INDEX.indexOf(row.position);
  if (!role) return;
  var roleIndex = ['system', 'user', 'assistant'].indexOf(role[1]);
  row.role = role[1];
  row._raw.role = roleIndex;
  if (objectRecord(row._raw.extensions)) row._raw.extensions.role = roleIndex;
}
function cardFrontendLorebookStrings(value) {
  return (Array.isArray(value) ? value : value == null ? [] : [value]).map(String);
}
// Each public field and how it lands on the stored entry, in writing order (a new entry keeps that key
// order). A field with two names reads the first one the patch carries.
var CARD_FRONTEND_LOREBOOK_STORED_FIELDS = [
  ['display_index', (row, value) => (row.displayIndex = Number(value) || 0)],
  ['comment', (row, value) => (row.comment = String(value == null ? '' : value))],
  ['content', (row, value) => (row.content = String(value == null ? '' : value))],
  ['enabled', (row, value) => (row.enabled = value !== false)],
  [
    'type',
    (row, value) => {
      var type = String(value || 'selective');
      row.constant = type === 'constant';
      row.vectorized = type === 'vectorized';
    },
  ],
  ['position', cardFrontendLorebookStorePosition],
  ['depth', (row, value) => (row.depth = value == null ? 4 : Math.max(0, Number(value) || 0))],
  ['order', (row, value) => (row.order = Number.isFinite(Number(value)) ? Number(value) : 100)],
  ['probability', (row, value) => (row.probability = Math.max(0, Math.min(100, Number(value) || 0)))],
  [['keys', 'key'], (row, value) => (row.keys = cardFrontendLorebookStrings(value))],
  [
    ['filters', 'filter'],
    (row, value) => {
      row.secondary_keys = cardFrontendLorebookStrings(value);
      row.selective = row.secondary_keys.length > 0;
    },
  ],
  [
    'logic',
    (row, value) =>
      (row.selectiveLogic = { and_any: 0, not_all: 1, not_any: 2, and_all: 3 }[cardFrontendWorldbookLogic(value)]),
  ],
  ['scan_depth', (row, value) => (row.scanDepth = value === 'same_as_global' ? null : Math.max(0, Number(value) || 0))],
  ['case_sensitive', (row, value) => (row.caseSensitive = value === 'same_as_global' ? null : value === true)],
  ['match_whole_words', (row, value) => (row.matchWholeWords = value === 'same_as_global' ? null : value === true)],
  ['use_group_scoring', (row, value) => (row.useGroupScoring = value === 'same_as_global' ? null : value === true)],
  ['automation_id', (row, value) => (row.automationId = String(value || ''))],
  ['exclude_recursion', (row, value) => (row.excludeRecursion = value === true)],
  ['prevent_recursion', (row, value) => (row.preventRecursion = value === true)],
  ['delay_until_recursion', (row, value) => (row.delayUntilRecursion = value)],
  ['group', (row, value) => (row.group = String(value || ''))],
  ['group_prioritized', (row, value) => (row.groupOverride = value === true)],
  ['group_weight', (row, value) => (row.groupWeight = Math.max(1, Number(value) || 100))],
  ['sticky', (row, value) => (row.sticky = value == null ? 0 : Math.max(0, Number(value) || 0))],
  ['cooldown', (row, value) => (row.cooldown = value == null ? 0 : Math.max(0, Number(value) || 0))],
  ['delay', (row, value) => (row.delay = value == null ? 0 : Math.max(0, Number(value) || 0))],
];
// Writes a TavernHelper LorebookEntry onto a stored entry. Public fields land on the stored entry;
// only fields TavernHelper does not define are kept in _raw, beside the role it maps back to the
// source index. An existing entry keeps its stored id, so the uid scripts see does not move.
function cardFrontendLorebookStoredEntry(official, existing) {
  var row = objectRecord(existing) ? cardFrontendCopy(existing) : {},
    publicFields = cardFrontendLorebookDefaults(0, 0),
    unknown = {};
  Object.keys(official).forEach(function (key) {
    if (!cardFrontendLorebookHas(publicFields, key)) unknown[key] = official[key];
  });
  row._raw = cardFrontendLorebookMerge(objectRecord(row._raw) ? row._raw : {}, unknown);
  if (!wbEntryIdText(row.id)) row.id = String(cardFrontendWholeNumber(official.uid));
  CARD_FRONTEND_LOREBOOK_STORED_FIELDS.forEach(function (field) {
    var name = [].concat(field[0]).find(function (alias) {
      return cardFrontendLorebookHas(official, alias);
    });
    if (name) field[1](row, official[name]);
  });
  return row;
}
function cardFrontendLorebookDefaults(uid, index) {
  return {
    uid: uid,
    display_index: index,
    comment: '',
    enabled: true,
    type: 'selective',
    position: 'after_character_definition',
    depth: null,
    order: 100,
    probability: 100,
    key: [],
    keys: [],
    logic: 'and_any',
    filter: [],
    filters: [],
    scan_depth: 'same_as_global',
    case_sensitive: 'same_as_global',
    match_whole_words: 'same_as_global',
    use_group_scoring: 'same_as_global',
    automation_id: null,
    exclude_recursion: false,
    prevent_recursion: false,
    delay_until_recursion: false,
    content: '',
    group: '',
    group_prioritized: false,
    group_weight: 100,
    sticky: null,
    cooldown: null,
    delay: null,
  };
}
async function cardFrontendPersistLorebook(category, journal) {
  journal.seal();
  try {
    await persistWorldBookChange({ urgent: true });
  } catch (error) {
    journal.rollback();
    throw new Error('世界书写入保存失败，原内容已恢复：' + String((error && error.message) || error));
  }
  renderWBAll();
  renderWBSidebar();
  updateChatUI();
}
async function cardFrontendWriteLorebook(name, args) {
  var category = cardFrontendWorldbookCategory(args && args.name);
  if (!category) throw new Error("未能找到世界书 '" + String((args && args.name) || '') + "'");
  if (!Array.isArray(category.entries)) category.entries = [];
  var journal = createMutationJournal(),
    rows = cardFrontendWorldbookRows(category),
    operation = String(name || '');
  if (operation === 'createLorebookEntries') {
    var used = Object.create(null);
    rows.forEach(function (row) {
      used[row.uid] = true;
    });
    var newUids = [],
      inputs = Array.isArray(args && args.entries) ? args.entries : [];
    inputs.forEach(function (value) {
      var uid = 0;
      while (used[uid]) uid++;
      used[uid] = true;
      newUids.push(uid);
      var official = cardFrontendLorebookMerge(
        cardFrontendLorebookDefaults(uid, category.entries.length),
        objectRecord(value) ? value : {}
      );
      official.uid = uid;
      journal.splice(category.entries, category.entries.length, 0, [cardFrontendLorebookStoredEntry(official, null)]);
    });
    await cardFrontendPersistLorebook(category, journal);
    return { entries: cardFrontendWorldbookRows(category).map(cardFrontendLorebookEntry), new_uids: newUids };
  }
  if (operation === 'setLorebookEntries') {
    (Array.isArray(args && args.entries) ? args.entries : []).forEach(function (value) {
      var patch = objectRecord(value);
      if (!patch) return;
      var uid = Number(patch.uid),
        current = cardFrontendWorldbookRows(category).find(function (row) {
          return row.uid === uid;
        });
      if (!current) return;
      var publicEntry = cardFrontendLorebookEntry(current),
        merged = cardFrontendLorebookMerge(publicEntry, patch);
      if (cardFrontendLorebookHas(patch, 'keys') && !cardFrontendLorebookHas(patch, 'key'))
        merged.key = cardFrontendCopy(merged.keys);
      if (cardFrontendLorebookHas(patch, 'key')) merged.keys = cardFrontendCopy(merged.key);
      if (cardFrontendLorebookHas(patch, 'filters') && !cardFrontendLorebookHas(patch, 'filter'))
        merged.filter = cardFrontendCopy(merged.filters);
      if (cardFrontendLorebookHas(patch, 'filter')) merged.filters = cardFrontendCopy(merged.filter);
      merged.uid = current.uid;
      journal.replaceRecord(current.stored, cardFrontendLorebookStoredEntry(merged, current.stored));
    });
    await cardFrontendPersistLorebook(category, journal);
    return cardFrontendWorldbookRows(category).map(cardFrontendLorebookEntry);
  }
  var wanted = new Set((Array.isArray(args && args.uids) ? args.uids : []).map(Number)),
    deleted = false;
  cardFrontendWorldbookRows(category)
    .reverse()
    .forEach(function (row) {
      if (wanted.has(row.uid)) {
        journal.splice(category.entries, row.index, 1);
        deleted = true;
      }
    });
  await cardFrontendPersistLorebook(category, journal);
  return { entries: cardFrontendWorldbookRows(category).map(cardFrontendLorebookEntry), delete_occurred: deleted };
}
// The books a script library may read with loadWorldInfo: the selected global books and the character's books by the
// same rule as the public getCharLorebooks.
function cardFrontendAllowedLorebookNames(live) {
  var bound = hostWriteCharLorebooks(cardFrontendCharacter(live)),
    names = (hostWriteLorebookSettings().selected_global_lorebooks || [])
      .concat([bound.primary], bound.additional)
      .filter(Boolean);
  return Array.from(new Set(names.map(String)));
}

// ---- frame document ----
function cardFrontendReplaceVh(content) {
  var source = String(content || ''),
    unit = '(?:dvh|svh|lvh|vh)',
    convert = function (value) {
      return String(value).replace(new RegExp('(-?\\d+(?:\\.\\d+)?)' + unit + '\\b', 'gi'), function (match, amount) {
        var parsed = parseFloat(amount);
        if (!Number.isFinite(parsed)) return match;
        return parsed === 100 ? 'var(--TH-viewport-height)' : 'calc(var(--TH-viewport-height) * ' + parsed / 100 + ')';
      });
    };
  source = source.replace(
    new RegExp('((?:min-|max-)?height\\s*:\\s*)([^;{}]*?-?\\d+(?:\\.\\d+)?' + unit + ')(?=\\s*[;}]|!important)', 'gi'),
    function (_, prefix, value) {
      return prefix + convert(value);
    }
  );
  source = source.replace(/(style\s*=\s*(["']))([^"']*?)(\2)/gi, function (match, prefix, quote, value, suffix) {
    return /(?:min-|max-)?height\s*:/i.test(value)
      ? prefix +
          value.replace(
            new RegExp('((?:min-|max-)?height\\s*:\\s*)([^;]*?-?\\d+(?:\\.\\d+)?' + unit + ')', 'gi'),
            function (_, label, height) {
              return label + convert(height);
            }
          ) +
          suffix
      : match;
  });
  source = source.replace(
    /(\.style\.(?:height|minHeight|maxHeight)\s*=\s*(["']))([\s\S]*?)(\2)/gi,
    function (match, prefix, quote, value, suffix) {
      return new RegExp('-?\\d+(?:\\.\\d+)?' + unit + '\\b', 'i').test(value)
        ? prefix + convert(value) + suffix
        : match;
    }
  );
  source = source.replace(
    /(setProperty\s*\(\s*(["'])(?:height|min-height|max-height)\2\s*,\s*(["']))([\s\S]*?)(\3\s*\))/gi,
    function (match, prefix, quote1, quote2, value, suffix) {
      return new RegExp('-?\\d+(?:\\.\\d+)?' + unit + '\\b', 'i').test(value)
        ? prefix + convert(value) + suffix
        : match;
    }
  );
  return source;
}
function cardFrontendResourceTags(resources) {
  return (Array.isArray(resources) ? resources : [])
    .map(function (resource) {
      var failed = 'window.__yeyuDependencyError&&window.__yeyuDependencyError(' + JSON.stringify(resource.url) + ')';
      return resource.kind === 'style'
        ? '<link rel="stylesheet" href="' + resource.url + '" onerror="' + failed + '">'
        : '<script src="' + resource.url + '" onerror="' + failed + '"></' + 'script>';
    })
    .join('');
}
// Every frame runs the same runtime and differs only in its token. Handing the token over in a script of
// its own keeps the ~120 KB runtime source identical across frames, so the engine compiles it once instead
// of on every mount; the runtime takes the token and deletes it before any card code runs.
var _cardFrontendRuntimeScript = '';
function cardFrontendRuntimeTags(token) {
  if (!_cardFrontendRuntimeScript)
    _cardFrontendRuntimeScript =
      '<script>(' +
      cardFrontendFrameBody.toString() +
      ')((function(){var token=window.__yeyuFrameToken;delete window.__yeyuFrameToken;return token;})());</' +
      'script>';
  return (
    '<script>window.__yeyuFrameToken=' +
    JSON.stringify(String(token || '')) +
    ';</' +
    'script>' +
    _cardFrontendRuntimeScript
  );
}
// The frame's own rules come as a stylesheet link: panels copy every `head > style` of their frame to the chat page,
// and rules for this frame's html and body must not go along.
function cardFrontendOwnStyle(css) {
  return '<link rel="stylesheet" href="data:text/css;charset=utf-8,' + encodeURIComponent(css) + '">';
}
function cardFrontendDocument(html, token, viewportHeight) {
  var source = cardFrontendReplaceVh(html);
  viewportHeight = Math.max(1, Math.floor(Number(viewportHeight) || 1));
  var head =
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    cardFrontendOwnStyle(':root{--TH-viewport-height:' + viewportHeight + 'px;}' + CARD_FRONTEND_BASE_CSS) +
    cardFrontendRuntimeTags(token) +
    cardFrontendResourceTags(CARD_FRONTEND_PREDEFINE_RESOURCES.concat(CARD_FRONTEND_MESSAGE_RESOURCES)) +
    '<script>window.__yeyuCleanupDependenciesReady();</' +
    'script>';
  if (/<html[\s>]/i.test(source)) {
    if (/<head[\s>]/i.test(source))
      return source.replace(/<head\b[^>]*>/i, function (tag) {
        return tag + head;
      });
    return source.replace(/<html\b[^>]*>/i, function (tag) {
      return tag + '<head>' + head + '</head>';
    });
  }
  return '<!doctype html><html><head>' + head + '</head><body>' + source + '</body></html>';
}
function cardScriptLibraryDocument(token) {
  var libraryCss =
    'html,body{height:100%!important;min-height:100%!important;background:#101016!important;color:#f5f5f7!important;font:14px/1.5 system-ui,sans-serif!important;}body{box-sizing:border-box;padding:10px!important;overflow:auto!important;}#extensionsMenu{display:flex;flex-direction:column;gap:8px;min-height:44px}.extension_container,.list-group-item{box-sizing:border-box}.list-group-item{display:flex;align-items:center;gap:8px;min-height:44px;padding:10px 12px;border:1px solid #3b3b48;border-radius:9px;background:#22222b;color:#fff;cursor:pointer}dialog{box-sizing:border-box;width:100%;max-width:100%;height:100%;max-height:100%;margin:0;padding:42px 8px 8px;border:0;background:#121218;color:#fff}dialog::backdrop{background:#121218}.yeyu-library-dialog-close{position:fixed;z-index:20;top:7px;right:9px;min-height:34px;padding:5px 12px;border:1px solid #555565;border-radius:7px;background:#292934;color:#fff}';
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    cardFrontendOwnStyle(CARD_FRONTEND_BASE_CSS + libraryCss) +
    cardFrontendRuntimeTags(token) +
    cardFrontendResourceTags(CARD_FRONTEND_PREDEFINE_RESOURCES.concat(CARD_SCRIPT_LIBRARY_RESOURCES)) +
    '<script>window.__yeyuCleanupDependenciesReady();window.__yeyuStartLibraryRows();</' +
    'script></head><body><div id="extensionsMenu" aria-label="脚本库面板"></div></body></html>'
  );
}

// ---- lifecycle ----
function cardFrontendNote(node, text, kind) {
  var note = node && node.querySelector('.yeyu-card-frontend-note');
  if (!note) return;
  note.setAttribute('data-label', String(text || ''));
  note.hidden = !text;
  note.setAttribute('data-frontend-note', String(kind || 'info'));
}
function cardFrontendToggleButtons(node, running) {
  var stop = node && node.querySelector('.yeyu-card-frontend-stop'),
    reload = node && node.querySelector('.yeyu-card-frontend-reload'),
    fullscreen = node && node.querySelector('.yeyu-card-frontend-fullscreen-menu');
  if (fullscreen) fullscreen.hidden = !running;
  if (stop) stop.hidden = !running;
  if (reload) reload.hidden = running;
}
function cardFrontendFlushHeightWaiters(live) {
  var waiters = live && live.heightWaiters;
  if (!live) return;
  live.heightWaiters = [];
  if (!waiters) return;
  waiters.forEach(function (fn) {
    try {
      fn();
    } catch {
      // One failing callback must not stop the rest.
    }
  });
}
function cardFrontendFinalizeRetire(live, force) {
  var retiring = live && _cardFrontendRetiring.get(live.token),
    frame = live && live.frame,
    container = retiring && retiring.container;
  if (!retiring || !frame) return;
  var remove = function () {
    clearTimeout(retiring.timer);
    // Whatever a late callback added since the exit.
    cardFrontendForgetHostInstance(live);
    _cardFrontendRetiring.delete(live.token);
    if (live.kind === 'library') hostWriteReleaseScriptSettings(live.token, force === true);
    try {
      (container || live.canvas || frame).remove();
    } catch {
      // Best-effort teardown: the target may already be closed.
    }
  };
  if (force) {
    remove();
    return;
  }
  try {
    frame.addEventListener('load', remove, { once: true });
    frame.srcdoc = '<!doctype html><meta charset="utf-8">';
  } catch {
    remove();
  }
}
// The instance whose exit handlers are running now: it may still look up nodes on the host page.
var _cardFrontendLeaving = '';
function cardFrontendRetireFrame(live, container) {
  Array.from(live.eventsWaiting || []).forEach(function (answered) {
    answered();
  });
  if (live) live.state = 'disposed';
  var frame = live && live.frame;
  if (!frame) return;
  frame.hidden = true;
  frame.setAttribute('aria-hidden', 'true');
  _cardFrontendRetiring.set(live.token, {
    live: live,
    container: container || null,
    timer: setTimeout(function () {
      cardFrontendFinalizeRetire(live, true);
    }, 2000),
  });
  // The script's own exit handlers run first and still find what they added; the rest is taken back after them. A
  // replaced frame's successor is on the page already, so that frame no longer looks at it.
  _cardFrontendLeaving = _cardFrontendReplaced.has(live) ? '' : live.token;
  var sent = cardFrontendSend(live, 'shutdown', {});
  _cardFrontendLeaving = '';
  cardFrontendReleaseHostNodes(live.token);
  if (!sent) cardFrontendFinalizeRetire(live);
}
function cardFrontendHtmlHash(key) {
  var record = _cardFrontendSource.get(key);
  return record ? cardFrontendHash(record.html) : '';
}
// Map insertion order is the recency order: re-inserting on every read and write turns the height
// memory into a plain LRU, so a long session cannot keep one entry per message it ever rendered.
function cardFrontendTouchHeight(hash, record) {
  if (!hash || !record) return record || null;
  _cardFrontendHeights.delete(hash);
  _cardFrontendHeights.set(hash, record);
  while (_cardFrontendHeights.size > CARD_FRONTEND_KEY_MEMORY_LIMIT)
    _cardFrontendHeights.delete(_cardFrontendHeights.keys().next().value);
  return record;
}
// What the frame takes up in the chat, which its card may have set itself.
function cardFrontendTakenHeight(live) {
  return (!live.fullscreenMode && !live.fullscreenActive && live.frame.offsetHeight) || live.contentHeight;
}
function cardFrontendRememberHeight(key, height, width) {
  var hash = cardFrontendHtmlHash(key),
    measured = cardFrontendWholeNumber(height),
    measuredWidth = cardFrontendWholeNumber(width),
    hostWidth = cardFrontendHostWidth();
  if (hash && measured > 0 && measuredWidth > 0) {
    var before = _cardFrontendHeights.get(hash);
    if (!before || before.height !== measured || before.width !== measuredWidth || before.hostWidth !== hostWidth)
      _cardFrontendHeightRevision++;
    cardFrontendTouchHeight(hash, { height: measured, width: measuredWidth, hostWidth: hostWidth });
  }
  return measured;
}
// The remembered height of this content while it still fits: `field` names the remembered width compared
// with `width`, the frame's own ('width') or the chat's ('hostWidth'). A placeholder cannot be measured
// against the width its frame will get: with the frame gone the bubble shrinks to the hint text, so the
// slot reports a much narrower box and the remembered height never applied. The chat's own width is the
// same before and after mounting, so placeholders compare that one.
function cardFrontendReservedHeight(key, width, field) {
  var hash = cardFrontendHtmlHash(key),
    remembered = hash && _cardFrontendHeights.get(hash),
    currentWidth = cardFrontendWholeNumber(width);
  if (!remembered) return 0;
  cardFrontendTouchHeight(hash, remembered);
  return currentWidth > 0 && Math.abs(Number(remembered[field]) - currentWidth) <= 2
    ? cardFrontendWholeNumber(remembered.height)
    : 0;
}
function cardFrontendNormalMode() {
  return document.body && document.body.classList.contains('message-style-immersive') ? 'immersive' : 'bubble';
}
// Every mounted instance has its frame and block (the library's block is its panel shell); only message
// frames have a slot.
function cardFrontendMeasureNormalGeometry(live) {
  var frame = live.frame,
    node = live.node,
    availableHeight = cardFrontendViewportHeight(),
    frameHeight = Math.max(0, Number(frame.getBoundingClientRect().height) || Number(frame.offsetHeight) || 0),
    nodeHeight = Math.max(
      frameHeight,
      Number(node.getBoundingClientRect().height) || Number(node.offsetHeight) || frameHeight
    ),
    chromeHeight = Math.max(0, Math.ceil(nodeHeight - frameHeight)),
    width = Math.max(
      1,
      Math.floor(
        Number(frame.clientWidth) || Number(live.slot && live.slot.clientWidth) || Number(node.clientWidth) || 1
      )
    );
  return {
    mode: cardFrontendNormalMode(),
    width: width,
    availableHeight: availableHeight,
    chromeHeight: chromeHeight,
    viewportHeight: Math.max(1, availableHeight - chromeHeight),
  };
}
function cardFrontendApplyNormalGeometry(live, height, deliver) {
  if (!live || live.fullscreenActive || !live.frame) return { layoutChanged: false, geometryChanged: false };
  var incoming = cardFrontendWholeNumber(height);
  if (incoming > 0) live.contentHeight = incoming;
  var measured = cardFrontendMeasureNormalGeometry(live),
    contentHeight = cardFrontendWholeNumber(live.contentHeight),
    applied = Math.max(1, contentHeight || measured.viewportHeight),
    previous = cardFrontendWholeNumber(live.appliedHeight),
    before = live.normalGeometry,
    geometry = Object.assign(measured, {
      contentHeight: contentHeight,
      appliedHeight: applied,
    });
  live.frame.style.setProperty('--TH-viewport-height', measured.viewportHeight + 'px');
  if (applied !== previous) {
    // The snapshots only serve the frame's own compensation, which a live bottom follow replaces.
    var following = chatBottomFollowing();
    live.layoutViewport = following ? null : captureChatViewportLayout();
    live.layoutGrowth = following ? null : captureChatViewportBlock(live.node);
  }
  // Between reports the height a card gave its own frame stands. Taking it back resizes the frame, which has the card
  // set it again, without end.
  if (applied !== previous || (incoming > 0 && live.frame.style.height !== applied + 'px'))
    live.frame.style.height = applied + 'px';
  live.appliedHeight = applied;
  live.normalGeometry = geometry;
  var geometryChanged =
    !before ||
    before.mode !== geometry.mode ||
    before.width !== geometry.width ||
    before.viewportHeight !== geometry.viewportHeight;
  if (deliver && geometryChanged)
    cardFrontendSend(live, 'normalLayout', {
      mode: geometry.mode,
      viewportHeight: geometry.viewportHeight,
    });
  return { layoutChanged: applied !== previous, geometryChanged: geometryChanged };
}
function cardFrontendHostStyleSnapshot(live) {
  var host = cardFrontendChatHost(),
    node = live && live.node,
    rows = [],
    properties = [
      'display',
      'position',
      'box-sizing',
      'width',
      'min-width',
      'max-width',
      'inline-size',
      'min-inline-size',
      'max-inline-size',
      'padding-top',
      'padding-right',
      'padding-bottom',
      'padding-left',
      'margin-top',
      'margin-right',
      'margin-bottom',
      'margin-left',
      'overflow-x',
      'overflow-y',
      'contain',
      'clip-path',
      'mask-image',
      '-webkit-mask-image',
      'top',
      'right',
      'bottom',
      'left',
      'float',
      'flex-basis',
      'grid-column',
      'grid-row',
    ];
  if (!host || !node) return rows;
  for (var current = node; current; current = current.parentElement) {
    var style = getComputedStyle(current),
      values = {};
    properties.forEach(function (name) {
      values[name] = style.getPropertyValue(name);
    });
    rows.push({ node: current, inline: current.getAttribute('style'), values: values });
    if (current === host) break;
  }
  return rows;
}
function cardFrontendHostStyleChanged(snapshot) {
  return (snapshot || []).some(function (row) {
    if (!row.node || !row.node.isConnected) return true;
    var style = getComputedStyle(row.node);
    return Object.keys(row.values || {}).some(function (name) {
      return style.getPropertyValue(name) !== row.values[name];
    });
  });
}
function cardFrontendGuardHostStyle(styleNode) {
  if (
    !styleNode ||
    styleNode.nodeType !== 1 ||
    String(styleNode.tagName || '').toLowerCase() !== 'style' ||
    styleNode.disabled
  )
    return;
  var source = String(styleNode.textContent || '');
  if (!source) return;
  _cardFrontendLive.forEach(function (live) {
    if (
      styleNode.disabled ||
      !live ||
      live.fullscreenActive ||
      !live.frame ||
      !live.frame.id ||
      source.indexOf(live.frame.id) < 0
    )
      return;
    if (!cardFrontendHostStyleChanged(live.normalHostStyleSnapshot)) return;
    styleNode.disabled = true;
    styleNode.setAttribute('data-yeyu-host-geometry-blocked', '');
    cardFrontendApplyHostContainerStyles(live, false);
    cardFrontendRestoreInteraction(live);
  });
}
function cardFrontendInspectHostStyleMutation(mutation) {
  var target = mutation && mutation.target,
    node = target && target.nodeType === 1 ? target : target && target.parentElement;
  if (mutation && mutation.type === 'attributes' && mutation.attributeName === 'style') {
    _cardFrontendLive.forEach(function (live) {
      var state = live && live.interactionViewport,
        row = ((live && live.normalHostStyleSnapshot) || []).find(function (item) {
          return item.node === target;
        });
      if (!state || Date.now() > state.until || live.fullscreenActive || !row || !cardFrontendHostStyleChanged([row]))
        return;
      if (row.inline === null) target.removeAttribute('style');
      else target.setAttribute('style', row.inline);
      target.setAttribute('data-yeyu-host-geometry-blocked', '');
      cardFrontendApplyHostContainerStyles(live, false);
      cardFrontendRestoreInteraction(live);
    });
    return;
  }
  if (node && String(node.tagName || '').toLowerCase() === 'style') cardFrontendGuardHostStyle(node);
  Array.prototype.forEach.call((mutation && mutation.addedNodes) || [], function (added) {
    if (!added || added.nodeType !== 1) return;
    if (String(added.tagName || '').toLowerCase() === 'style') cardFrontendGuardHostStyle(added);
    if (added.querySelectorAll)
      Array.prototype.forEach.call(added.querySelectorAll('style'), cardFrontendGuardHostStyle);
  });
}
function cardFrontendClearInteraction(live) {
  var state = live && live.interactionViewport;
  if (!state) return;
  if (state.frameId) cancelAnimationFrame(state.frameId);
  if (state.timer) clearTimeout(state.timer);
  if (_cardFrontendHostInlineStyleObserver) _cardFrontendHostInlineStyleObserver.disconnect();
  live.interactionViewport = null;
}
function cardFrontendRestoreInteraction(live) {
  var state = live && live.interactionViewport;
  if (!state) return false;
  if (live.fullscreenActive) {
    cardFrontendClearInteraction(live);
    return false;
  }
  if (
    Date.now() > state.until ||
    !chatViewportTaskMatches(state.task) ||
    !state.host ||
    !state.anchorNode ||
    !state.anchorNode.isConnected
  ) {
    cardFrontendClearInteraction(live);
    return false;
  }
  if (state.frameId) cancelAnimationFrame(state.frameId);
  if (state.timer) clearTimeout(state.timer);
  state.frameId = 0;
  cardFrontendApplyHostContainerStyles(live, false);
  // At the bottom the follow decides what stays put.
  var following = chatBottomFollowRepin(),
    current = state.anchorNode.getBoundingClientRect(),
    delta = Number(current && current.top) - state.top;
  if (!following && Number.isFinite(delta) && Math.abs(delta) > 0.5)
    writeOwnedChatScrollTop(
      state.host,
      cardFrontendClamp(
        (Number(state.host.scrollTop) || 0) + delta,
        0,
        Math.max(0, state.host.scrollHeight - state.host.clientHeight)
      )
    );
  if (state.settles-- > 0)
    state.frameId = requestAnimationFrame(function () {
      cardFrontendRestoreInteraction(live);
    });
  state.timer = setTimeout(
    function () {
      cardFrontendClearInteraction(live);
    },
    Math.max(0, state.until - Date.now())
  );
  return true;
}
function cardFrontendBeginInteraction(live) {
  var host = cardFrontendChatHost(),
    node = live && live.node,
    now = Date.now(),
    current = live && live.interactionViewport;
  if (!live || live.fullscreenActive || live.fullscreenMode) {
    if (live) cardFrontendClearInteraction(live);
    return false;
  }
  if (!host || !node || !node.isConnected) return false;
  cardFrontendMarkUsed(live.key);
  cardFrontendApplyHostContainerStyles(live, false);
  if (current && now <= current.until && chatViewportTaskMatches(current.task)) {
    current.until = now + 1200;
    current.settles = 2;
    return true;
  }
  cardFrontendClearInteraction(live);
  live.normalHostStyleSnapshot = cardFrontendHostStyleSnapshot(live);
  if (_cardFrontendHostInlineStyleObserver) {
    _cardFrontendHostInlineStyleObserver.disconnect();
    live.normalHostStyleSnapshot.forEach(function (row) {
      _cardFrontendHostInlineStyleObserver.observe(row.node, {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ['style'],
      });
    });
  }
  var anchorNode = node.querySelector('.yeyu-card-frontend-bar') || node,
    rect = anchorNode.getBoundingClientRect();
  if (!chatBottomFollowing()) adoptChatViewportReading('card-frontend-interaction', captureChatReadingAnchor(true));
  // A frontend that has yet to report its height is still growing by itself.
  else if (live.heightReady)
    noteChatTouch(
      anchorNode,
      function () {
        return anchorNode.getBoundingClientRect().top;
      },
      function () {
        return live.appliedHeight;
      }
    );
  live.interactionViewport = {
    host: host,
    anchorNode: anchorNode,
    top: Number(rect && rect.top) || 0,
    until: now + 1200,
    frameId: 0,
    timer: 0,
    task: captureChatViewportTask(host),
    settles: 2,
  };
  return cardFrontendRestoreInteraction(live);
}
function cardFrontendNotifyLayout(live) {
  var host = cardFrontendChatHost();
  if (!host) return;
  if (live && live.interactionViewport && cardFrontendRestoreInteraction(live)) return;
  if (holdChatTouch()) return;
  // With a live bottom follow the correction is one repin, skipped when the list is already there,
  // instead of the unconditional follow-mode write below (the snapshots would defer to it anyway).
  if (chatBottomFollowRepin()) return;
  var owner = getChatViewportState();
  if (owner && owner.mode === 'follow') {
    writeOwnedChatScrollTop(host, Math.max(0, host.scrollHeight - host.clientHeight));
    return;
  }
  if (!compensateChatViewportGrowth(live && live.layoutGrowth)) restoreChatViewportLayout(live && live.layoutViewport);
  if (live) {
    live.layoutViewport = null;
    live.layoutGrowth = null;
  }
}
function cardFrontendFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}
function cardFrontendSetOwnedStyle(node, name, value, priority) {
  if (!node || !node.style) return;
  if (value === null) {
    if (node.style.getPropertyValue(name) || node.style.getPropertyPriority(name)) node.style.removeProperty(name);
    return;
  }
  priority = priority || '';
  if (node.style.getPropertyValue(name) !== value || node.style.getPropertyPriority(name) !== priority)
    node.style.setProperty(name, value, priority);
}
// cardFrontendSetOwnedStyle skips a box the frontend does not have (the library has no slot or canvas).
function cardFrontendApplyHostContainerStyles(live, fullscreen, exitingFullscreen) {
  if (!live) return;
  if (!fullscreen && !exitingFullscreen && (live.fullscreenActive || live.fullscreenMode)) return;
  if (!fullscreen) {
    cardFrontendSetOwnedStyle(cardFrontendChatHost(), 'overflow-y', 'auto', 'important');
    cardFrontendSetOwnedStyle(live.slot, 'width', null);
    cardFrontendSetOwnedStyle(live.slot, 'overflow', null);
    cardFrontendSetOwnedStyle(live.slot, 'max-width', '100%', 'important');
    cardFrontendSetOwnedStyle(live.canvas, 'width', null);
    cardFrontendSetOwnedStyle(live.canvas, 'height', null);
    cardFrontendSetOwnedStyle(live.canvas, 'overflow', null);
    cardFrontendSetOwnedStyle(live.canvas, 'max-width', '100%', 'important');
    cardFrontendSetOwnedStyle(live.canvas, 'margin', '0', 'important');
    cardFrontendSetOwnedStyle(live.canvas, 'position', 'static', 'important');
    cardFrontendSetOwnedStyle(live.frame, 'width', null);
    cardFrontendSetOwnedStyle(live.frame, 'max-width', '100%', 'important');
    return;
  }
  cardFrontendSetOwnedStyle(live.slot, 'width', '100%', 'important');
  cardFrontendSetOwnedStyle(live.slot, 'max-width', '100%', 'important');
  cardFrontendSetOwnedStyle(live.slot, 'overflow', 'hidden', 'important');
  cardFrontendSetOwnedStyle(live.canvas, 'width', '100%', 'important');
  cardFrontendSetOwnedStyle(live.canvas, 'max-width', 'none', 'important');
  cardFrontendSetOwnedStyle(live.canvas, 'height', '100%', 'important');
  cardFrontendSetOwnedStyle(live.canvas, 'position', 'relative', 'important');
  cardFrontendSetOwnedStyle(live.canvas, 'overflow', 'auto', 'important');
  cardFrontendSetOwnedStyle(live.frame, 'max-width', 'none', 'important');
}
function cardFrontendFullscreenMetrics(mode, zoom, reportedContentSize) {
  var view = window.visualViewport,
    width = Math.max(1, Math.floor(Number((view && view.width) || window.innerWidth) || 1)),
    height = Math.max(1, Math.floor(Number((view && view.height) || window.innerHeight) || 1)),
    logicalWidth = mode === 'desktop' ? 1080 : width,
    fitScale = mode === 'desktop' ? width / logicalWidth : 1,
    logicalViewportHeight = Math.max(1, height / fitScale),
    content = objectRecord(reportedContentSize) || {};
  return cardFrontendZoomMetrics(
    {
      width: width,
      height: height,
      logicalWidth: logicalWidth,
      logicalViewportHeight: logicalViewportHeight,
      contentWidth: Math.max(logicalWidth, Number(content.width) || 0),
      contentHeight: Math.max(logicalViewportHeight, Number(content.height) || 0),
      fitScale: fitScale,
    },
    mode === 'desktop' ? cardFrontendClamp(Number(zoom) || 1, 1, 4) : 1
  );
}
// The rendered sizes follow from the logical ones at a zoom.
function cardFrontendZoomMetrics(metrics, zoom) {
  var scale = metrics.fitScale * zoom;
  return Object.assign(metrics, {
    scale: scale,
    zoom: zoom,
    renderedViewportWidth: metrics.logicalWidth * scale,
    renderedViewportHeight: metrics.logicalViewportHeight * scale,
    renderedContentWidth: metrics.contentWidth * scale,
    renderedContentHeight: metrics.contentHeight * scale,
  });
}
function cardFrontendFullscreenViewer(live) {
  return (
    live.fullscreenViewer ||
    (live.fullscreenViewer = { zoom: 1, metrics: null, resizeTimer: 0, gesture: false, pendingResize: false })
  );
}
function cardFrontendFullscreenLayoutPayload(mode, metrics, zoom) {
  return {
    active: true,
    mode: mode,
    logicalWidth: metrics && metrics.logicalWidth,
    logicalViewportHeight: metrics && metrics.logicalViewportHeight,
    fitScale: metrics && metrics.fitScale,
    scale: metrics && metrics.scale,
    zoom: zoom,
  };
}
// Custom properties the fullscreen stylesheet sizes the slot by, with the metric each one carries.
var CARD_FRONTEND_FULLSCREEN_PROPERTIES = [
  ['--yeyu-frontend-logical-width', 'logicalWidth', 'px'],
  ['--yeyu-frontend-logical-viewport-height', 'logicalViewportHeight', 'px'],
  ['--yeyu-frontend-rendered-viewport-width', 'renderedViewportWidth', 'px'],
  ['--yeyu-frontend-rendered-viewport-height', 'renderedViewportHeight', 'px'],
  ['--yeyu-frontend-rendered-content-width', 'renderedContentWidth', 'px'],
  ['--yeyu-frontend-rendered-content-height', 'renderedContentHeight', 'px'],
  ['--yeyu-frontend-scale', 'scale', ''],
];
function cardFrontendNativeFullscreenMode(mode) {
  try {
    var bridge = window.AndroidBridge;
    if (bridge && typeof bridge.setCardFrontendFullscreenMode === 'function')
      bridge.setCardFrontendFullscreenMode(mode === 'desktop' || mode === 'phone' ? mode : '');
  } catch {
    // Native bridge missing on this build: the call is optional.
  }
}
// Only message frames have a slot, and every one of them has its frame.
function cardFrontendApplyFullscreenLayout(live, options) {
  if (!live || !live.slot || !live.fullscreenMode) return false;
  options = options || {};
  var mode = live.fullscreenMode === 'desktop' ? 'desktop' : 'phone',
    slot = live.slot,
    scroller = live.canvas || slot,
    viewer = cardFrontendFullscreenViewer(live),
    old = viewer.metrics,
    metrics =
      options.zoomOnly && old
        ? cardFrontendZoomMetrics(Object.assign({}, old), cardFrontendClamp(viewer.zoom, 1, 4))
        : cardFrontendFullscreenMetrics(mode, viewer.zoom, live.fullscreenContentSize),
    focus = options.focus || null;
  if (
    old &&
    !options.force &&
    old.width === metrics.width &&
    old.height === metrics.height &&
    old.zoom === metrics.zoom
  )
    return false;
  if (old && !focus && options.preserve !== false)
    focus = {
      x: scroller.clientWidth / 2,
      y: scroller.clientHeight / 2,
      logicalX: (scroller.scrollLeft + scroller.clientWidth / 2) / old.scale,
      logicalY: (scroller.scrollTop + scroller.clientHeight / 2) / old.scale,
    };
  slot.setAttribute('data-yeyu-fullscreen-active', '');
  slot.setAttribute('data-yeyu-fullscreen-layout', mode);
  cardFrontendApplyHostContainerStyles(live, true);
  CARD_FRONTEND_FULLSCREEN_PROPERTIES.forEach(function (property) {
    slot.style.setProperty(property[0], metrics[property[1]] + property[2]);
  });
  viewer.metrics = metrics;
  viewer.zoom = metrics.zoom;
  if (focus) {
    scroller.scrollLeft = focus.logicalX * metrics.scale - focus.x;
    scroller.scrollTop = focus.logicalY * metrics.scale - focus.y;
  }
  live.frame.setAttribute('scrolling', 'auto');
  live.frame.style.setProperty('--TH-viewport-height', metrics.logicalViewportHeight + 'px');
  live.frame.style.setProperty('width', metrics.logicalWidth + 'px', 'important');
  cardFrontendSyncFullscreenViewport(live);
  if (options.notify !== false)
    cardFrontendSend(live, 'fullscreenLayout', cardFrontendFullscreenLayoutPayload(mode, metrics, metrics.zoom));
  return true;
}
function cardFrontendSyncFullscreenViewport(live) {
  var viewer = live && live.fullscreenViewer,
    metrics = viewer && viewer.metrics,
    scroller = live && (live.canvas || live.slot),
    frame = live && live.frame;
  if (!metrics || !scroller || !frame || live.fullscreenMode !== 'desktop') return false;
  var contentTravel = Math.max(0, (metrics.contentHeight - metrics.logicalViewportHeight) * metrics.scale),
    contentOffset = cardFrontendClamp(scroller.scrollTop, 0, contentTravel);
  frame.style.top = contentOffset + 'px';
  cardFrontendSend(live, 'fullscreenViewport', { top: contentOffset / metrics.scale });
  return true;
}
function cardFrontendScheduleFullscreenLayout(live) {
  var viewer = live && live.fullscreenViewer;
  if (!viewer) return;
  if (viewer.gesture) {
    viewer.pendingResize = true;
    return;
  }
  if (viewer.resizeTimer) clearTimeout(viewer.resizeTimer);
  viewer.resizeTimer = setTimeout(function () {
    viewer.resizeTimer = 0;
    if (viewer.gesture) {
      viewer.pendingResize = true;
      return;
    }
    if (live.fullscreenActive) cardFrontendApplyFullscreenLayout(live, { preserve: true });
  }, 140);
}
function cardFrontendFullscreenGesture(live, payload) {
  if (!live || live.fullscreenMode !== 'desktop' || !live.fullscreenActive) return false;
  payload = payload || {};
  var viewer = cardFrontendFullscreenViewer(live),
    scroller = live.canvas || live.slot,
    phase = String(payload.phase || ''),
    kind = String(payload.kind || '');
  if (phase === 'start' && viewer.resizeTimer) {
    clearTimeout(viewer.resizeTimer);
    viewer.resizeTimer = 0;
    viewer.pendingResize = true;
  }
  if (phase === 'start' && kind === 'pinch') {
    var metrics = viewer.metrics;
    if (!metrics) return false;
    var start = cardFrontendGestureGeometry(payload, metrics, scroller),
      x = cardFrontendClamp(start.x, 0, scroller.clientWidth),
      y = cardFrontendClamp(start.y, 0, scroller.clientHeight);
    viewer.gesture = {
      kind: 'pinch',
      distance: start.distance,
      zoom: viewer.zoom,
      focus: {
        x: x,
        y: y,
        logicalX: (scroller.scrollLeft + x) / metrics.scale,
        logicalY: (scroller.scrollTop + y) / metrics.scale,
      },
    };
    return true;
  }
  if (phase === 'start' && kind === 'pan') {
    viewer.gesture = { kind: 'pan' };
    return true;
  }
  if (phase === 'move' && kind === 'pinch' && viewer.gesture && viewer.gesture.kind === 'pinch') {
    var pinch = viewer.gesture,
      current = cardFrontendGestureGeometry(payload, viewer.metrics, scroller),
      focus = {
        x: cardFrontendClamp(current.x, 0, scroller.clientWidth),
        y: cardFrontendClamp(current.y, 0, scroller.clientHeight),
        logicalX: pinch.focus.logicalX,
        logicalY: pinch.focus.logicalY,
      };
    viewer.zoom = cardFrontendViewerZoom(pinch.zoom, pinch.distance, current.distance);
    cardFrontendApplyFullscreenLayout(live, { force: true, focus: focus, notify: false, zoomOnly: true });
    return true;
  }
  if (phase === 'pan' && viewer.gesture && viewer.gesture.kind === 'pan') {
    var deltaX = Number(payload.deltaX) || 0,
      deltaY = Number(payload.deltaY) || 0;
    if (deltaX) scroller.scrollLeft += deltaX;
    if (deltaY) scroller.scrollTop += deltaY;
    cardFrontendSyncFullscreenViewport(live);
    return true;
  }
  if (phase === 'end') {
    viewer.gesture = false;
    cardFrontendSend(
      live,
      'fullscreenLayout',
      cardFrontendFullscreenLayoutPayload('desktop', viewer.metrics, viewer.zoom)
    );
    if (viewer.pendingResize) {
      viewer.pendingResize = false;
      cardFrontendScheduleFullscreenLayout(live);
    }
    return true;
  }
  return false;
}
// Where the chat stands before something in it goes fullscreen.
function cardFrontendKeepFullscreenHostScroll(live) {
  if (live.fullscreenHostScrollTimer) clearTimeout(live.fullscreenHostScrollTimer);
  live.fullscreenHostScrollTimer = 0;
  var host = cardFrontendChatHost();
  live.fullscreenHostScrollTop = Number(host && host.scrollTop) || 0;
  live.fullscreenFollowed = chatBottomFollowing() ? getChatViewportState().contextId : 0;
  adoptChatViewportReading('card-fullscreen', captureChatReadingAnchor(true));
  live.fullscreenViewport = captureChatViewportLayout();
}
function cardFrontendRestoreFullscreenHostScroll(live, finish) {
  if (!live || live.fullscreenHostScrollTop == null || !cardFrontendChatHost()) return false;
  if (!Number.isFinite(Number(live.fullscreenHostScrollTop))) return false;
  // Fullscreen is no scroll of the chat: what was followed before it is followed after it, unless the reader or a
  // navigation has taken the viewport since.
  var owner = getChatViewportState();
  if (live.fullscreenFollowed === owner.contextId && owner.reason === 'card-fullscreen') resumeChatBottomFollow();
  live.fullscreenFollowed = 0;
  var apply = function () {
    restoreChatViewportLayout(live.fullscreenViewport);
  };
  apply();
  if (finish) {
    if (live.fullscreenHostScrollTimer) clearTimeout(live.fullscreenHostScrollTimer);
    requestAnimationFrame(apply);
    live.fullscreenHostScrollTimer = setTimeout(function () {
      live.fullscreenHostScrollTimer = 0;
      if (live.fullscreenHostScrollTop == null) return;
      apply();
      live.fullscreenHostScrollTop = null;
    }, 320);
  }
  return true;
}
function cardFrontendResetFullscreen(live) {
  if (!live) return;
  var slot = live.slot,
    hadMode = !!live.fullscreenMode,
    viewer = live.fullscreenViewer;
  if (viewer && viewer.resizeTimer) clearTimeout(viewer.resizeTimer);
  if (slot) {
    slot.removeAttribute('data-yeyu-fullscreen-active');
    slot.removeAttribute('data-yeyu-fullscreen-layout');
    CARD_FRONTEND_FULLSCREEN_PROPERTIES.forEach(function (property) {
      slot.style.removeProperty(property[0]);
    });
    slot.scrollLeft = 0;
    slot.scrollTop = 0;
  }
  if (live.canvas) {
    live.canvas.scrollLeft = 0;
    live.canvas.scrollTop = 0;
  }
  if (live.frame) {
    live.frame.setAttribute('scrolling', 'auto');
    live.frame.style.removeProperty('width');
    live.frame.style.removeProperty('top');
  }
  cardFrontendApplyHostContainerStyles(live, false, true);
  live.fullscreenRequestId = (Number(live.fullscreenRequestId) || 0) + 1;
  live.fullscreenRequestPending = false;
  live.fullscreenMode = '';
  live.fullscreenActive = false;
  live.fullscreenContentSize = { width: 0, height: 0 };
  live.fullscreenViewer = null;
  if (hadMode) cardFrontendNativeFullscreenMode('');
  cardFrontendSend(live, 'fullscreenLayout', { active: false });
  if (hadMode) {
    // The card may have sized its frame for the fullscreen it leaves.
    var normal = cardFrontendApplyNormalGeometry(live, live.contentHeight, true);
    if (normal.layoutChanged) cardFrontendNotifyLayout(live);
    live.normalHostStyleSnapshot = cardFrontendHostStyleSnapshot(live);
    cardFrontendRestoreFullscreenHostScroll(live, true);
  }
}
function cardFrontendCloseFullscreen(live) {
  if (!live) return;
  var active = cardFrontendFullscreenElement();
  if (active && active === live.slot) {
    var exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (typeof exit === 'function') Promise.resolve(exit.call(document)).catch(function () {});
  }
  cardFrontendResetFullscreen(live);
}
function cardFrontendSyncFullscreen() {
  var active = cardFrontendFullscreenElement();
  _cardFrontendLive.forEach(function (live) {
    if (active && active === live.slot && live.fullscreenMode) {
      live.fullscreenRequestPending = false;
      live.fullscreenActive = true;
      cardFrontendApplyFullscreenLayout(live, { force: true });
    } else if (live.fullscreenActive && !live.fullscreenRequestPending) cardFrontendResetFullscreen(live);
  });
}
function cardFrontendResizeFullscreen() {
  _cardFrontendLive.forEach(function (live) {
    if (live.fullscreenActive) {
      cardFrontendScheduleFullscreenLayout(live);
      return;
    }
    var normal = cardFrontendApplyNormalGeometry(live, 0, true);
    if (normal.layoutChanged) cardFrontendNotifyLayout(live);
    if (!live.interactionViewport) live.normalHostStyleSnapshot = cardFrontendHostStyleSnapshot(live);
    cardFrontendRestoreFullscreenHostScroll(live, window.innerHeight >= window.innerWidth);
  });
}
function openCardFrontendFullscreen(key, mode) {
  var live = _cardFrontendLive.get(String(key || '')),
    record = live && _cardFrontendSource.get(live.key),
    slot = live && live.slot;
  var request = slot && (slot.requestFullscreen || slot.webkitRequestFullscreen),
    refusal =
      !live || !record || !slot || !slot.isConnected
        ? '这段卡片前端还没有准备好'
        : cardFrontendFullscreenElement()
          ? '请先退出当前全屏'
          : typeof request !== 'function'
            ? '当前手机系统不支持卡片全屏显示'
            : '';
  if (refusal) {
    toast(refusal, 'err');
    return false;
  }
  cardFrontendClearInteraction(live);
  cardFrontendMarkUsed(live.key);
  var requestId = (Number(live.fullscreenRequestId) || 0) + 1;
  cardFrontendKeepFullscreenHostScroll(live);
  live.fullscreenRequestId = requestId;
  live.fullscreenRequestPending = true;
  live.fullscreenMode = mode === 'desktop' ? 'desktop' : 'phone';
  live.fullscreenActive = true;
  // The layout below starts a fresh viewer at zoom 1.
  live.fullscreenViewer = null;
  cardFrontendNativeFullscreenMode(live.fullscreenMode);
  cardFrontendApplyFullscreenLayout(live, { force: true, preserve: false });
  Promise.resolve(request.call(slot)).then(
    function () {
      if (live.fullscreenRequestId !== requestId) return;
      live.fullscreenRequestPending = false;
      cardFrontendSyncFullscreen();
    },
    function (error) {
      if (live.fullscreenRequestId !== requestId) return;
      cardFrontendResetFullscreen(live);
      toast('无法进入卡片全屏：' + String((error && error.message) || error), 'err');
    }
  );
  return true;
}
// `keepFrame` leaves the frame itself to the caller, who retires it later.
function cardFrontendDispose(key, keepFrame) {
  var live = _cardFrontendLive.get(key);
  if (!live) return false;
  _cardFrontendLive.delete(key);
  if (live.releaseHold) live.releaseHold();
  clearTimeout(live.receiveTimer);
  clearTimeout(live.rebuildTimer);
  if (live.fullscreenHostScrollTimer) clearTimeout(live.fullscreenHostScrollTimer);
  cardFrontendClearInteraction(live);
  if (_cardFrontendLayoutObserver && live.node)
    try {
      _cardFrontendLayoutObserver.unobserve(live.node);
    } catch {
      // Best-effort teardown: the target may already be closed.
    }
  cardFrontendCloseFullscreen(live);
  cardFrontendClearToasts(live);
  cardHostPopupDropFor(live);
  cardHostCommandDropFor(live);
  functionToolsDropFor(live);
  stopCardFrontendGenerationsForLive(live, false);
  cardFrontendClearOwnerRegistrations(live);
  cardFrontendFlushHeightWaiters(live);
  if (keepFrame !== true) cardFrontendRetireFrame(live, live.canvas);
  // Disposing a frame resizes the block under the reader without any gesture, so a live bottom follow is
  // told where the list stands now rather than judging the scroll that follows against older numbers.
  chatBottomFollowRepin();
  return true;
}
function cardScriptLibraryDispose() {
  var live = _cardScriptLibraryLive;
  if (!live) return false;
  _cardScriptLibraryLive = null;
  clearTimeout(live.leaveTimer);
  clearCardScriptDownloads(live);
  if (live.readyResolve) {
    live.readyResolve(null);
    live.readyResolve = null;
  }
  _cardScriptEventWaiters.forEach(function (waiter, eventId) {
    if (waiter.live !== live) return;
    _cardScriptEventWaiters.delete(eventId);
    waiter.reject(new Error('脚本库已停止'));
  });
  cardScriptSendInterceptDispose(live);
  cardFrontendClearToasts(live);
  cardHostPopupDropFor(live);
  cardHostCommandDropFor(live);
  functionToolsDropFor(live);
  cardFrontendFlushExtensionSettings(live).catch(cardFrontendSettingsSaveFailed);
  stopCardFrontendGenerationsForLive(live, false);
  cardFrontendClearOwnerRegistrations(live);
  cardFrontendRetireFrame(live, live.shell || null);
  if (live.char) renderCardScriptStatus(live.char);
  return true;
}
function cardScriptLibraryOwner(char) {
  var session = cardFrontendSession(char),
    rows = session && Array.isArray(session.msgs) ? session.msgs : [];
  return session && !sessionAwaitsGreeting(session)
    ? {
        charId: String((char && char.id) || ''),
        sessionId: String(session.id || ''),
        messageIndex: Math.max(0, rows.length - 1),
      }
    : null;
}
function cardScriptLibraryMount(char, scan, page) {
  if (!document.body) return null;
  var owner = cardScriptLibraryOwner(char);
  if (!owner) return null;
  var token = 'l' + ++_cardFrontendSeq + '_' + cardFrontendHash(page + ':' + _cardFrontendSeq),
    shell = document.createElement('section'),
    frame = document.createElement('iframe'),
    firstScript = scan.active[0] || {};
  shell.className = 'yeyu-script-library-shell';
  shell.id = 'yeyu-script-library-panel';
  shell.setAttribute('role', 'dialog');
  shell.setAttribute('aria-modal', 'true');
  shell.setAttribute('aria-labelledby', 'yeyu-script-library-title');
  shell.hidden = true;
  shell.innerHTML =
    '<header><div class="yeyu-script-library-heading"><strong id="yeyu-script-library-title">卡片脚本库</strong><span>' +
    scan.active
      .map(function (row) {
        return esc(row.name);
      })
      .join('、') +
    '</span></div><button type="button" class="modal-close yeyu-script-library-close" aria-label="关闭脚本库"><svg class="ui-icon" aria-hidden="true"><use href="#i-close" xlink:href="#i-close"></use></svg></button></header>';
  frame.className = 'yeyu-script-library-frame';
  frame.setAttribute('title', '卡片脚本库');
  frame.id = frame.name = 'TH-script--' + String(firstScript.name || '夜欲') + '--' + String(firstScript.id || token);
  shell.appendChild(frame);
  document.body.appendChild(shell);
  var scripts = (scan.active || []).map(function (row) {
      return {
        id: String(row.id || ''),
        name: String(row.name || ''),
        info: String(row.info || ''),
        worldbook: row.worldbook || null,
        button: cardFrontendCopy(row.button) || {},
        content: mvuResidentScriptSource(char, row),
        modules: Array.isArray(row.modules) ? row.modules.slice() : [],
      };
    }),
    readyResolve,
    readyPromise = new Promise(function (resolve) {
      readyResolve = resolve;
    }),
    live = {
      kind: 'library',
      key: page,
      node: shell,
      shell: shell,
      frame: frame,
      token: token,
      owner: owner,
      charId: String(char.id || ''),
      char: char,
      scripts: scripts,
      state: 'loading',
      lastError: '',
      scriptFailures: [],
      readyPromise: readyPromise,
      readyResolve: readyResolve,
      extensionSettingsBase: cardFrontendExtensionSettingsSnapshot(),
      opening: cardFrontendChatOpenedEvents(char, cardFrontendSession(char)),
      sillyTavernPending: [],
      // Listeners and opening events of its chat still being handled, and calls of its own that wait their turn.
      eventRuns: 0,
      turnsWaiting: 0,
      // Until when it may finish up after its chat was left, 0 while it is in its chat.
      leaveUntil: 0,
      leaveTimer: 0,
      // A script was refused a call because the chat it worked for is no longer open.
      refused: false,
      // Commands its scripts are running.
      commands: 0,
    };
  _cardScriptLibraryLive = live;

  frame.srcdoc = cardScriptLibraryDocument(token);
  shell.querySelector('.yeyu-script-library-close').addEventListener('click', closeCurrentCardScriptLibrary);
  renderCardScriptStatus(char);
  return live;
}
function refreshCardScriptLibraryContext(char, session, preserveChat) {
  var live = _cardScriptLibraryLive,
    target = char || cardFrontendCharacter(live),
    active = session || cardFrontendSession(target);
  if (!target || !active || !cardFrontendLiveOwns(live, target.id, active.id)) return false;
  var rows = Array.isArray(active.msgs) ? active.msgs : [],
    current = Math.max(0, rows.length - 1),
    preserve = preserveChat === true,
    payload = { messageId: current, lastMessageId: current };
  if (!preserve) Object.assign(payload, cardFrontendSillyTavernContext(target, active, true));
  payload.preserveChat = preserve;
  return cardFrontendSend(live, 'context', payload);
}
function cardScriptSendInterceptAbortError(message) {
  var error = new Error(message || '已取消');
  error.name = 'AbortError';
  return error;
}
function cardScriptSendInterceptClose(record) {
  if (!record) return false;
  if (record.controller && record.abortListener)
    record.controller.signal.removeEventListener('abort', record.abortListener);
  if (_cardScriptSendIntercept === record) _cardScriptSendIntercept = null;
  record.closed = true;
  return true;
}
function cardScriptSendInterceptSession(record) {
  var char = record && cardFrontendCharacter(record.live),
    session = cardFrontendFindSession(char, String((record && record.sessionId) || ''));
  return char && session ? { char: char, session: session } : null;
}
function cardScriptSendInterceptCurrent(record) {
  var pair = cardScriptSendInterceptSession(record);
  return !!(
    pair &&
    record.live === _cardScriptLibraryLive &&
    record.live.state === 'ready' &&
    cardFrontendLiveOwns(record.live, record.charId, record.sessionId) &&
    cardScriptSendInterceptGranted(pair.char)
  );
}
// The round's user message while it is exactly as the intercept found it: still the last row, with the
// same sequence number and text.
function cardScriptSendInterceptMessage(record) {
  var pair = cardScriptSendInterceptSession(record),
    rows = pair.session.msgs || [],
    message = rows[record.messageIndex];
  return record.messageIndex === rows.length - 1 &&
    message &&
    message.role === 'user' &&
    Number(message.seq) === record.messageSeq &&
    String(message.content || '') === record.originalContent
    ? { char: pair.char, rows: rows, message: message }
    : null;
}
function cardScriptSendInterceptReject(record, error) {
  if (record && typeof record.reject === 'function') record.reject(error);
}
function cardScriptSendInterceptCancel(live) {
  var record = _cardScriptSendIntercept;
  if (!record || record.closed || (live && record.live !== live)) return false;
  record.cancelled = true;
  CardFrontendGenerationCycle.stop(record.live);
  if (_generationState !== 'idle' && _generationState !== 'stopping' && _generationState !== 'committing')
    setGenerationState('stopping');
  if (record.controller && !record.controller.signal.aborted) record.controller.abort();
  return true;
}
function cardScriptSendInterceptHostStop() {
  var record = _cardScriptSendIntercept;
  if (!record || record.closed) return false;
  record.cancelled = true;
  CardFrontendGenerationCycle.stop(record.live);
  cardScriptSendInterceptReject(record, cardScriptSendInterceptAbortError('已由你停止'));
  cardScriptSendInterceptClose(record);
  if (record.controller && !record.controller.signal.aborted) record.controller.abort();
  return true;
}
function cardScriptSendInterceptDispose(live) {
  var record = _cardScriptSendIntercept;
  if (!record || record.closed || (live && record.live !== live)) return false;
  cardScriptSendInterceptCancel(record.live);
  cardScriptSendInterceptReject(record, cardScriptSendInterceptAbortError('脚本库已停止'));
  return cardScriptSendInterceptClose(record);
}
async function cardScriptSendInterceptApply(record, incoming) {
  if (
    record.closed ||
    record.cancelled ||
    record.deleted ||
    record.writeUsed ||
    !Number.isInteger(record.messageIndex) ||
    record.messageIndex < 0
  )
    return false;
  if (!cardScriptSendInterceptCurrent(record)) throw new Error('发送拦截运行实例或所属对话已变化');
  var source = Array.isArray(incoming) ? incoming[record.messageIndex] : null;
  if (record.preSave === true) {
    if (!source || Number(source.__yeyu_seq) !== 0) throw new Error('本轮待发送消息身份已变化，脚本改写被拒绝');
    record.writeUsed = true;
    record.nextContent = String(source.mes == null ? '' : source.mes);
    return record.nextContent !== record.originalContent;
  }
  var found = cardScriptSendInterceptMessage(record);
  if (!found || !source || Number(source.__yeyu_seq) !== record.messageSeq)
    throw new Error('本轮用户消息身份已变化，脚本改写被拒绝');
  record.writeUsed = true;
  var next = String(source.mes == null ? '' : source.mes);
  if (next === record.originalContent) return false;
  found.message.content = next;
  try {
    await saveData('sessions', { urgent: true });
  } catch (error) {
    found.message.content = record.originalContent;
    throw new Error('发送拦截正文保存失败，已恢复原文：' + String((error && error.message) || error));
  }
  renderChat();
  return true;
}
function cardScriptSendInterceptResult(live, payload) {
  var record = _cardScriptSendIntercept,
    eventId = String((payload && payload.eventId) || '');
  if (!record || record.closed || record.live !== live || record.eventId !== eventId) return false;
  Promise.resolve()
    .then(function () {
      return cardScriptSendInterceptApply(record, payload && payload.chat);
    })
    .then(
      function () {
        record.resolve(record.preSave ? { content: record.nextContent, deleted: record.deleted === true } : true);
      },
      function (error) {
        cardScriptSendInterceptReject(record, error);
      }
    )
    .finally(function () {
      cardScriptSendInterceptClose(record);
    });
  return true;
}
async function cardScriptSendInterceptDelete(live) {
  var record = _cardScriptSendIntercept;
  if (!record || record.closed || record.live !== live) throw new Error('deleteLastMessage 只在当前发送拦截窗口内可用');
  if (!cardScriptSendInterceptCurrent(record)) throw new Error('发送拦截运行实例或所属对话已变化');
  if (record.deleted) throw new Error('本轮用户消息已经删除');
  if (record.preSave === true) {
    record.deleted = true;
    return true;
  }
  if (!Number.isInteger(record.messageIndex) || record.messageIndex < 0)
    throw new Error('当前生成没有可删除的本轮用户消息');
  var found = cardScriptSendInterceptMessage(record);
  if (!found) throw new Error('只能删除本轮刚提交且尚未变化的用户消息');
  found.rows.splice(record.messageIndex, 1);
  record.deleted = true;
  try {
    await saveData('sessions', { urgent: true });
  } catch (error) {
    found.rows.splice(record.messageIndex, 0, found.message);
    record.deleted = false;
    throw new Error('本轮用户消息删除保存失败，已恢复：' + String((error && error.message) || error));
  }
  renderChat();
  updateTokensBar(found.char);
  return true;
}
// ===== One generation round's ST events =====
// ST Generate announces GENERATION_STARTED, runs the before-generation commands, then GENERATION_AFTER_COMMANDS,
// which a script library granted the send intercept hears first and may answer by rewriting the user's text. Each is
// announced once per round, whichever entry reaches it; once the reply is committed and the round has ended, the
// library's chat is refreshed. The round remembers what it already did, so the entries (82) and the commit (68) only
// say which stage they reached.
var _cardFrontendRounds = new WeakMap();
function cardFrontendRound(target) {
  var round = _cardFrontendRounds.get(target);
  if (!round) {
    round = {
      // Past the wait for the variable scripts: from here on the chat is what the reply answers.
      underWay: false,
      swiped: false,
      started: false,
      beforeGeneration: false,
      intercepted: false,
      afterCommands: false,
      committedIndex: null,
    };
    _cardFrontendRounds.set(target, round);
  }
  return round;
}
// The stages before the prompt is assembled. stage.signal reads the generation's current signal; stage.check runs
// after each awaited stage. Card events reach scripts only for interactive generations. A send hands its text as
// stage.pendingContent: the intercept may rewrite it before it is saved, and the quick replies' before-generation
// scripts then run once for the whole send. A request without a send runs them for each request. Returns the
// intercept's result, whose `deleted` means the send was withdrawn and nothing follows.
async function cardFrontendRoundBeforePrompt(target, stage) {
  var round = cardFrontendRound(target),
    send = typeof stage.pendingContent === 'string',
    eventOptions = function () {
      return { signal: stage.signal(), session: generationSessionForTarget(target) };
    },
    args = [stage.type, {}, false];
  if (stage.interactive) {
    await cardScriptLibraryAwaitVariables(target, stage.signal());
    stage.check();
    round.underWay = true;
  }
  // ST announces a new swipe before Generate('swipe') starts; the candidate is stored on commit.
  if (stage.interactive && target.mode === 'swipe' && !round.swiped) {
    round.swiped = true;
    openPendingSwipe(
      generationSessionForTarget(target),
      resolveGenerationTargetMessage(target, generationSessionForTarget(target))
    );
    await cardFrontendAwaitBroadcastEvent(
      CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_SWIPED,
      [target.messageIndex],
      eventOptions()
    );
    stage.check();
  }
  if (stage.interactive && !round.started) {
    round.started = true;
    await cardFrontendAwaitBroadcastEvent(CARD_FRONTEND_TAVERN_EVENT_VALUES.GENERATION_STARTED, args, eventOptions());
    stage.check();
  }
  if (!round.beforeGeneration) {
    if (send) round.beforeGeneration = true;
    await qrPerformAuto('executeBeforeGeneration', {
      current: function () {
        return !cardFrontendEventElsewhere({ session: generationSessionForTarget(target) });
      },
    });
    stage.check();
  }
  var intercepted = null;
  if (stage.interactive && !round.intercepted) {
    round.intercepted = true;
    intercepted = send
      ? await cardScriptLibraryGenerationAfterCommands(target, null, stage.pendingContent)
      : await cardScriptLibraryGenerationAfterCommands(target, stage.submittedMessage || null);
    stage.check();
    if (intercepted && intercepted.deleted === true) return intercepted;
  }
  if (stage.interactive && !round.afterCommands) {
    round.afterCommands = true;
    await cardFrontendAwaitBroadcastEvent(
      CARD_FRONTEND_TAVERN_EVENT_VALUES.GENERATION_AFTER_COMMANDS,
      args,
      eventOptions()
    );
    stage.check();
  }
  return intercepted;
}
// Before the commands are through SillyTavern has not put its stop button up, so there is no generation to end yet.
function cardFrontendRoundPreparing(target) {
  var round = _cardFrontendRounds.get(target);
  return !!round && (round.swiped || round.started) && !round.afterCommands;
}
function cardFrontendRoundReplyCommitted(target, index) {
  cardFrontendRound(target).committedIndex = index;
}
// A new epoch of the round, or a reply a script deleted while its events ran, leaves no committed reply.
function cardFrontendRoundForgetReply(target) {
  var round = _cardFrontendRounds.get(target);
  if (round) round.committedIndex = null;
}
function cardFrontendRoundHasReply(target) {
  return _cardFrontendRounds.get(target)?.committedIndex != null;
}
// The user message an intercept may rewrite: a send's text before it is saved, the submitted row (which
// must be the chat's last row and the user's), or none for a request without a send.
function cardScriptSendInterceptSubject(rows, submittedMessage, pendingContent) {
  if (typeof pendingContent === 'string')
    return { messageIndex: rows.length, messageSeq: 0, originalContent: String(pendingContent), preSave: true };
  if (!submittedMessage) return { messageIndex: -1, messageSeq: 0, originalContent: '', preSave: false };
  var index = rows.indexOf(submittedMessage);
  if (index !== rows.length - 1 || index < 0 || submittedMessage.role !== 'user')
    throw new Error('本轮用户消息身份无效，发送拦截未执行');
  return {
    messageIndex: index,
    messageSeq: Number(submittedMessage.seq) || 0,
    originalContent: String(submittedMessage.content || ''),
    preSave: false,
  };
}
async function cardScriptLibraryGenerationAfterCommands(target, submittedMessage, pendingContent) {
  if (target && isRisuCharacter(cardFrontendCharacter(target))) return false;
  await completionPresetAwaitRuntime();
  var live = _cardScriptLibraryLive;
  var readyController = abortController && abortController.signal ? abortController : null;
  if (live && live.state !== 'ready')
    if (!(await cardScriptLibraryAwaitReady(live, { signal: readyController && readyController.signal }))) return false;
  var char = live && cardFrontendCharacter(live),
    session = char && cardFrontendSession(char),
    mode = String((target && target.mode) || '');
  if (!session || ['new', 'regenerate', 'continue'].indexOf(mode) < 0 || !cardScriptSendInterceptGranted(char))
    return false;
  if (!cardFrontendLiveOwns(live, target.charId, target.sessionId)) return false;
  if (_cardScriptSendIntercept) throw new Error('已有发送拦截事件正在处理');
  var rows = session.msgs || [],
    subject = cardScriptSendInterceptSubject(rows, submittedMessage, pendingContent);
  // Read again: the generation may have replaced its controller while the library was starting.
  var controller = abortController && abortController.signal ? abortController : null;
  if (!controller) throw new Error('发送拦截缺少当前生成控制器');
  var record = Object.assign(
    {
      eventId: 'i' + ++_cardScriptSendInterceptSeq,
      live: live,
      target: target,
      charId: String(target.charId || ''),
      sessionId: String(target.sessionId || ''),
    },
    subject,
    {
      nextContent: subject.originalContent,
      controller: controller,
      cancelled: false,
      deleted: false,
      writeUsed: false,
      closed: false,
      resolve: null,
      reject: null,
      abortListener: null,
    }
  );
  var waiting = new Promise(function (resolve, reject) {
    record.resolve = resolve;
    record.reject = reject;
  });
  record.abortListener = function () {
    record.cancelled = true;
    cardScriptSendInterceptReject(record, cardScriptSendInterceptAbortError('已由你停止'));
  };
  controller.signal.addEventListener('abort', record.abortListener, { once: true });
  _cardScriptSendIntercept = record;
  // A text not saved yet is shown to the library as the chat's newest row, with no sequence number.
  refreshCardScriptLibraryContext(
    char,
    subject.preSave
      ? Object.assign({}, session, {
          msgs: rows.concat([{ role: 'user', content: subject.originalContent, time: Date.now(), seq: 0 }]),
        })
      : session
  );
  var sent = cardFrontendSend(live, 'sillyTavernEvent', {
    name: CARD_FRONTEND_TAVERN_EVENT_VALUES.GENERATION_AFTER_COMMANDS,
    args: [mode === 'new' ? 'normal' : mode, {}, false],
    eventId: record.eventId,
  });
  if (!sent) {
    cardScriptSendInterceptClose(record);
    return false;
  }
  cardFrontendRound(target).afterCommands = true;
  try {
    return await cardFrontendAwaitEvent(
      live,
      function () {
        return waiting;
      },
      {
        signal: controller.signal,
        label: '发送拦截事件 ' + CARD_FRONTEND_TAVERN_EVENT_VALUES.GENERATION_AFTER_COMMANDS,
      }
    );
  } finally {
    cardScriptSendInterceptClose(record);
  }
}
function cardScriptLibrarySillyTavernEmit(name, args) {
  var live = _cardScriptLibraryLive,
    event = { name: String(name || ''), args: Array.isArray(args) ? args : [] };
  if (!live || isRisuCharacter(cardFrontendCharacter(live))) return false;
  if (live.state !== 'ready') {
    (live.sillyTavernPending = live.sillyTavernPending || []).push(event);
    return true;
  }
  return cardFrontendSend(live, 'sillyTavernEvent', event);
}
function cardScriptLibraryAwaitReady(live, options) {
  live = live || _cardScriptLibraryLive;
  if (!live) return Promise.resolve(null);
  options = options || {};
  // Ready is ready for the open chat. The one to get there may be a library started in its place.
  if (live === _cardScriptLibraryLive && live.leaveUntil && !cardScriptLibraryOwner(getChar()))
    return Promise.resolve(null);
  if (live === _cardScriptLibraryLive && live.leaveUntil)
    return cardScriptLibraryAwaitChat(options.signal).then(function () {
      return cardScriptLibraryAwaitReady(null, options);
    });
  if (live.state === 'ready') return Promise.resolve(live);
  return cardFrontendAwaitWithTimeout(live.readyPromise, {
    signal: options.signal,
    timeoutMs: options.timeoutMs,
    label: '脚本库就绪',
  }).then(function (ready) {
    if (ready !== live || live !== _cardScriptLibraryLive || live.state !== 'ready')
      throw new Error('脚本库在载入期间已停止');
    return live;
  });
}
async function cardScriptLibrarySillyTavernEmitAsync(name, args, live, options) {
  live = live || _cardScriptLibraryLive;
  if (!live || isRisuCharacter(cardFrontendCharacter(live))) return false;
  options = options || {};
  live = await cardScriptLibraryAwaitReady(live, options);
  if (!live) return false;
  // A library which is already ready resolves without touching the signal, so a stopped
  // generation must be caught here instead of delivering one more event to the card.
  if (options.signal && options.signal.aborted) throw cardFrontendAbortError('脚本库事件 ' + String(name || ''));
  var eventId = 'e' + ++_cardScriptEventSeq,
    waiting = new Promise(function (resolve, reject) {
      // eventId plus the dispatching frame already identify the receipt; no other owner
      // fields take part in routing it back.
      _cardScriptEventWaiters.set(eventId, { live: live, resolve: resolve, reject: reject });
    });
  if (
    !cardFrontendSend(live, 'sillyTavernEvent', {
      name: String(name || ''),
      args: Array.isArray(args) ? args : [],
      eventId: eventId,
    })
  ) {
    _cardScriptEventWaiters.delete(eventId);
    return false;
  }
  try {
    await cardFrontendAwaitEvent(
      live,
      function () {
        return waiting;
      },
      {
        signal: options.signal,
        timeoutMs: options.timeoutMs,
        label: '脚本库事件 ' + String(name || ''),
      }
    );
  } catch (error) {
    if (options.signal && options.signal.aborted) cardFrontendCancelEventOwner(live);
    throw error;
  } finally {
    _cardScriptEventWaiters.delete(eventId);
  }
  return true;
}
// MESSAGE_RECEIVED reaches every listener of the chat the reply was committed to. A resident library
// of that chat first sees the reply in its SillyTavern.chat and, while it is still starting, is waited
// for so its scripts hear the event too.
async function cardFrontendMessageReceived(target, options) {
  var index = target && target.index;
  if (!Number.isInteger(index) || index < 0) return false;
  var char = getChar(),
    session = char && cardFrontendSession(char);
  if (
    !session ||
    isRisuCharacter(char) ||
    String(char.id || '') !== String(target.charId || '') ||
    String(session.id || '') !== String(target.sessionId || '')
  )
    return false;
  var reply = session.msgs[index];
  if (_cardScriptLibraryLive) {
    try {
      await cardScriptLibraryAwaitReady(_cardScriptLibraryLive, options);
    } catch (error) {
      if (options && options.signal && options.signal.aborted) throw error;
    }
    if (cardFrontendLiveOwns(_cardScriptLibraryLive, char.id, session.id))
      refreshCardScriptLibraryContext(char, session);
  }
  await cardReplyAnnounce(char, session, reply, generationTypeForTarget(target), options);
  return true;
}
// ===== Replies whose variables are still to be worked out =====
// MVU works out a reply's variables when it hears MESSAGE_RECEIVED, and it hears of the open chat only. So a reply of
// such a card is saved with `receiptPending` in its generation metadata, and keeps it until the scripts are done with
// it. One saved while another chat was open, or left right after it was saved, is announced when its chat is open again
// and the library has settled there; until then nothing is sent in that chat. MVU counts on from the message before, so
// a reply it hears of twice ends up with the same variables.
// MVU takes no notice of a second MESSAGE_RECEIVED within three seconds of the last.
var CARD_REPLY_GAP_MS = 3200,
  // How often a script has written the variables of a message.
  _cardReplyWrites = new WeakMap(),
  // Replies the scripts are dealing with, and until when a message a script sends waits for them. None of them is
  // announced a second time meanwhile.
  _cardRepliesHeard = new WeakMap();
function cardReplyPending(message) {
  var meta = message && message.role === 'assistant' ? message.generationMeta : null;
  return (meta && meta.receiptPending) || '';
}
// The metadata to save with a reply of this card.
function cardReplyPendingMeta(char, meta, type) {
  if (!mvuEnabled(char) || mvuRuntimeOwner(char) !== 'bundle') return meta;
  return Object.assign({}, meta, { receiptPending: type });
}
function noteCardReplyWrite(message) {
  _cardReplyWrites.set(message, (_cardReplyWrites.get(message) || 0) + 1);
}
function cardReplyInChat(live, owner) {
  return live === _cardScriptLibraryLive && live.owner === owner && cardScriptLibraryInChat();
}
// Resolves once every listener has answered; `settled` in turn when the scripts are done with the reply.
async function cardReplyAnnounce(char, session, message, type, options) {
  var heard = _cardRepliesHeard.get(message);
  if (heard) {
    await heard.told;
    return { settled: heard.settled };
  }
  var live = _cardScriptLibraryLive,
    pending = cardReplyPending(message),
    // Without the library there the reply stays pending; frontends in the chat hear of it all the same.
    counted =
      !!pending && !!live && live.state === 'ready' && cardFrontendLiveOwns(live, char.id, session.id)
        ? live.owner
        : null,
    tell = async function () {
      var index = session.msgs.indexOf(message);
      if (index < 0) return;
      await cardFrontendAwaitBroadcastEvent(
        CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_RECEIVED,
        [index, type],
        Object.assign({}, options, { session: session })
      );
    };
  if (!counted) {
    await tell();
    return { settled: Promise.resolve(false) };
  }
  // Another swipe shown meanwhile is another reply: this one stays pending until it is shown again.
  var swipe = messageActiveSwipeIndex(message),
    writes = _cardReplyWrites.get(message) || 0,
    here = function () {
      return (
        cardReplyInChat(live, counted) &&
        session.msgs.includes(message) &&
        messageActiveSwipeIndex(message) === swipe &&
        !!cardReplyPending(message)
      );
    };
  heard = { until: Date.now() + CARD_REPLY_GAP_MS + CARD_SCRIPT_TURN_MS };
  _cardRepliesHeard.set(message, heard);
  heard.told = (async function () {
    while (here() && Date.now() < (live.receivedAt || 0) + CARD_REPLY_GAP_MS)
      await cardFrontendPause(CARD_SCRIPT_CHECK_MS, options && options.signal);
    heard.telling = here();
    if (heard.telling) await tell();
  })();
  heard.settled = heard.told
    .then(function () {
      return cardReplySettle(live, message, writes, here);
    })
    .finally(function () {
      _cardRepliesHeard.delete(message);
    });
  // Whoever announced it hears of a failure from `told`.
  heard.settled.catch(function () {});
  await heard.told;
  return { settled: heard.settled };
}
// Resolves true once the scripts are done with the reply, which then is pending no more; false when they were cut off.
async function cardReplySettle(live, message, writes, here) {
  var quietSince = Date.now();
  while (here()) {
    // A script may ask a model first, so without variables only a while of quiet tells that none are coming.
    if ((_cardReplyWrites.get(message) || 0) !== writes) {
      if (!cardScriptLibraryAtWork(live)) return cardReplySettled(message);
    } else if (cardScriptLibraryBusy(live)) quietSince = Date.now();
    else if (Date.now() - quietSince >= CARD_SCRIPT_QUIET_MS) return cardReplySettled(message);
    await cardFrontendPause(CARD_SCRIPT_SETTLE_CHECK_MS);
  }
  return false;
}
function cardReplySettled(message) {
  delete message.generationMeta.receiptPending;
  if (!Object.keys(message.generationMeta).length) delete message.generationMeta;
  Promise.resolve(saveData('sessions')).catch(cardFrontendSettingsSaveFailed);
  return true;
}
// The replies at the end of a chat that no script has dealt with yet. Behind a reply that has been dealt with there is
// nothing to make up for: what came after has been counted already. Messages that scripts added behind one that is
// left come along, for they may hold its variables.
function cardRepliesLeft(session) {
  var left = [],
    added = [];
  for (var index = session.msgs.length - 1; index > 0; index--) {
    var message = session.msgs[index];
    if (!message || message.role !== 'assistant' || message.opening === true) continue;
    if (cardReplyPending(message)) {
      left = [message].concat(added, left);
      added = [];
    } else if (message.generationMeta) break;
    else added.unshift(message);
  }
  return left;
}
function cardMessageState(message) {
  var record = mvuMessageRecord(message, messageActiveSwipeIndex(message));
  return JSON.stringify(objectRecord(record && record.state) || null);
}
// On opening a chat MVU gives its newest message the variables it finds, so one that was added holds those from before
// the reply that is left. It is worked out again after that reply, unless a script gave it variables of its own.
function cardRepliesMarkAdded(session, left) {
  var stale = 'null';
  for (var index = session.msgs.indexOf(left[0]) - 1; index >= 0 && stale === 'null'; index--)
    stale = cardMessageState(session.msgs[index]);
  // The reader's messages are not worked out again; without the old ones, the next reply counts on from this one.
  session.msgs.slice(session.msgs.indexOf(left[0])).forEach(function (message) {
    if (message.role === 'user' && stale !== 'null' && cardMessageState(message) === stale) delete message.yeyuMvu;
  });
  return left.filter(function (message) {
    if (cardReplyPending(message)) return true;
    if (!['null', stale].includes(cardMessageState(message))) return false;
    message.generationMeta = { receiptPending: 'normal' };
    return true;
  });
}
function cardRepliesUnderWay(session) {
  return cardRepliesLeft(session).filter(function (message) {
    return _cardRepliesHeard.has(message);
  });
}
function cardRepliesCatchUp(live) {
  if (!live || live.replies || live.downloads || !cardScriptLibraryInChat() || live.settledOwner !== live.owner) return;
  var owner = live.owner,
    char = cardFrontendCharacter(live),
    session = char && cardFrontendSession(char),
    left = session
      ? cardRepliesLeft(session).filter(function (message) {
          return !_cardRepliesHeard.has(message);
        })
      : [];
  if (!left.some(cardReplyPending)) return;
  left = cardRepliesMarkAdded(session, left);
  live.replies = (async function () {
    for (var message of left) {
      var type = cardReplyPending(message);
      if (!type) continue;
      if (!cardReplyInChat(live, owner)) return;
      var announced = await cardReplyAnnounce(char, session, message, type),
        index = session.msgs.indexOf(message);
      if (index >= 0 && cardReplyInChat(live, owner))
        await cardFrontendAwaitBroadcastEvent(
          CARD_FRONTEND_TAVERN_EVENT_VALUES.CHARACTER_MESSAGE_RENDERED,
          [index, type],
          { session: session }
        );
      await announced.settled;
    }
  })()
    .catch(function (error) {
      cardFrontendReportEventError(live, error, CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_RECEIVED);
    })
    .finally(function () {
      live.replies = null;
    });
}
// Another swipe is not shown while the scripts work on this one: they write to the one that is shown.
async function cardReplyAwaitWritten(message) {
  var heard = _cardRepliesHeard.get(message);
  if (!heard || !heard.telling || (_cardScriptLibraryLive && _cardScriptLibraryLive.commands)) return;
  var done = false;
  heard.settled
    .catch(function () {})
    .then(function () {
      done = true;
    });
  while (
    !done &&
    (Date.now() < heard.until || (_cardScriptLibraryLive && cardScriptLibraryBusy(_cardScriptLibraryLive)))
  )
    await cardFrontendPause(CARD_SCRIPT_CHECK_MS);
}
// Whether a message has to wait for them: the reader's for as long as the scripts are at it, which the reader may call
// off. A script that sends one itself while it is dealing with a reply waits for nobody but itself, so there is an end
// to that.
function cardRepliesHold() {
  var live = _cardScriptLibraryLive;
  cardRepliesCatchUp(live);
  if (!live || !cardScriptLibraryInChat()) return false;
  var session = cardFrontendOwnedSession(live),
    underWay = session ? cardRepliesUnderWay(session) : [];
  // Between two replies that are made up for, none is under way for a moment.
  if (!underWay.length) return !!live.replies && !live.commands;
  return (
    (!live.commands && cardScriptLibraryBusy(live)) ||
    underWay.some(function (message) {
      return Date.now() < _cardRepliesHeard.get(message).until;
    })
  );
}
function cardScriptLibraryGenerationCommitted(target) {
  var round = _cardFrontendRounds.get(target),
    index = round?.committedIndex;
  if (!Number.isInteger(index) || index < 0) return false;
  round.committedIndex = null;
  var live = _cardScriptLibraryLive;
  if (!cardFrontendLiveOwns(live, target.charId, target.sessionId)) return false;
  var char = cardFrontendCharacter(live),
    session = char && cardFrontendSession(char);
  if (!char || isRisuCharacter(char) || !session) return false;
  return refreshCardScriptLibraryContext(char, session);
}
// One library runs for a card's set of scripts, whichever of its chats is open.
function cardScriptLibraryPage(char, signature) {
  return char ? [String(char.id || ''), signature].join('|') : '';
}
// ===== The library and the open chat =====
// As under TavernHelper, scripts run per card: another chat of the card only announces CHAT_CHANGED to them. But
// what a script began in the chat before must never end up in the next one, and once a script is suspended nothing
// tells which chat the call it makes next belongs to. So the library moves on only while no script has anything
// under way. Until then its calls are refused; a script that was refused one is left half done, and a library that
// does not come to rest might be next, so either starts afresh in the new chat.
var CARD_SCRIPT_LEAVE_MS = 1000,
  CARD_SCRIPT_CHECK_MS = 20,
  CARD_SCRIPT_PULSE_MS = 10000;
// Whether a timer that has kept repeating since `began` is the script's own pulse and not a job that will end.
function cardScriptPulse(began) {
  return Date.now() - began >= CARD_SCRIPT_PULSE_MS;
}
function cardScriptLibraryInChat() {
  var live = _cardScriptLibraryLive;
  return !live || (!live.leaveUntil && cardFrontendLiveIsCurrent(live));
}
function cardScriptLibraryReady() {
  return !!_cardScriptLibraryLive && _cardScriptLibraryLive.state === 'ready' && cardScriptLibraryInChat();
}
// Between two chats what the library has put on the page still answers for the one left.
function cardScriptLibraryAwayWith(name) {
  var frame = !cardScriptLibraryInChat() && _cardScriptLibraryLive.frame.contentWindow;
  return !!frame && typeof frame.__yeyuPublished === 'function' && frame.__yeyuPublished(name);
}
function cardScriptLibraryBusy(live) {
  return live.eventRuns > 0 || cardFrontendUnfinishedWork(live) > 0;
}
// Brings a running library to the open chat; `owner` is null while that chat still waits for its greeting. Returns
// false when the library cannot go on.
function cardScriptLibraryFollow(live, char, owner) {
  if (live.refused) return false;
  if (owner && cardFrontendLiveOwns(live, owner.charId, owner.sessionId)) {
    // Back before it had got away: the chat has been opened anew all the same, and what is under way belongs there.
    if (live.leaveUntil) cardScriptLibraryEnter(live, char, owner);
    else refreshCardScriptLibraryContext(char, cardFrontendSession(char));
    return true;
  }
  if (!live.leaveUntil) cardScriptLibraryLeave(live);
  var left = live.leaveUntil - Date.now(),
    busy = cardScriptLibraryBusy(live);
  // What cannot be over in time is not waited for.
  if (busy && (left < 0 || cardFrontendUnfinishedWork(live) > cardFrontendUnfinishedWork(live, left))) return false;
  if (!busy && owner) {
    cardScriptLibraryEnter(live, char, owner);
    return true;
  }
  clearTimeout(live.leaveTimer);
  if (busy)
    live.leaveTimer = setTimeout(function () {
      if (live !== _cardScriptLibraryLive || !live.leaveUntil) return;
      syncCardScriptLibrary(getChar());
      cardFrontendCreationAnnounced();
    }, CARD_SCRIPT_CHECK_MS);
  return true;
}
// What the chat left behind on screen or in progress stays with it.
function cardScriptLibraryLeave(live) {
  live.leaveUntil = Date.now() + CARD_SCRIPT_LEAVE_MS;
  cardScriptSendInterceptDispose(live);
  stopCardFrontendGenerationsForLive(live, false);
  cardFrontendClearToasts(live);
  cardHostPopupDropFor(live);
}
function cardScriptLibraryEnter(live, char, owner) {
  var session = cardFrontendSession(char);
  hostPromptReleaseOwner(live);
  live.owner = owner;
  live.settling = null;
  live.recovering = !!(live.downloads && live.downloads.busy);
  live.opening = cardFrontendChatOpenedEvents(char, session);
  _cardFrontendEventListeners.forEach(function (row) {
    if (row.live === live) row.opened = row.late = false;
  });
  refreshCardScriptLibraryContext(char, session);
  clearTimeout(live.leaveTimer);
  live.leaveUntil = 0;
  scheduleCardScriptDownloads();
  if (live.state === 'ready') cardScriptLibraryOpenEvents(live, live);
}
// MVU reads a message's variables, works them out and writes them back to whichever candidate is shown by then. Showing
// another greeting in between would give that one the variables of the greeting left, so it takes its turn when no
// script is at work. Returns null when that is now, or else the promise of `run` once it is. A call made by a library
// script waits for the others only, not for the listener it may itself be part of.
var CARD_SCRIPT_TURN_MS = 5000,
  CARD_SCRIPT_TURN_TIMER_MS = 1000,
  // Turns being waited for, and until when a message waits for them: what a script does on hearing of the new
  // greeting is part of the turn, and may itself be a message.
  _cardScriptLibraryTurns = 0,
  _cardScriptLibraryTurnsUntil = 0;
function cardScriptLibraryTurn(caller, run) {
  var live = _cardScriptLibraryLive,
    own = !!live && caller === live,
    until = Date.now() + CARD_SCRIPT_TURN_MS,
    waits = function () {
      return (
        live === _cardScriptLibraryLive &&
        cardScriptLibraryInChat() &&
        (own ? cardScriptLibraryTasks(live) > live.turnsWaiting : cardScriptLibraryAtWork(live))
      );
    };
  if (!live || mvuRuntimeOwner(live.char) !== 'bundle' || !waits()) return null;
  return (async function () {
    _cardScriptLibraryTurns++;
    _cardScriptLibraryTurnsUntil = until + CARD_SCRIPT_TURN_TIMER_MS;
    if (own) live.turnsWaiting++;
    try {
      while (Date.now() < until && waits()) await cardFrontendPause(CARD_SCRIPT_CHECK_MS);
      // Whatever is still at it could write long after, so it goes, and the scripts start again on the new greeting.
      if (!own && waits()) cardScriptLibraryRestart(live);
      return await run();
    } finally {
      if (own) live.turnsWaiting--;
      _cardScriptLibraryTurns--;
    }
  })();
}
// What scripts are about to finish. A request that has been open for long is not about the chat's variables.
function cardScriptLibraryTasks(live) {
  return cardFrontendUnfinishedWork(live, CARD_SCRIPT_TURN_TIMER_MS, CARD_SCRIPT_TURN_MS);
}
function cardScriptLibraryAtWork(live) {
  return live.eventRuns > 0 || cardScriptLibraryTasks(live) > 0;
}
// A script reloaded the library's page, as many do on CHAT_CHANGED. All of them start again in a new library, which
// hears of the chat as it stands. CHAT_CHANGED itself has been announced: hearing it once more would only have the
// script reload again.
function cardScriptLibraryReloaded(live) {
  Promise.resolve().then(function () {
    if (live !== _cardScriptLibraryLive) return;
    var char = cardFrontendCharacter(live),
      left = !cardScriptLibraryInChat();
    if (char !== getChar() || left) return cardScriptLibraryDispose() && syncCardScriptLibrary(getChar());
    var fresh = cardScriptLibraryRestart(live);
    if (!fresh) return;
    fresh.opening = fresh.opening.filter(function (event) {
      return event.name !== CARD_FRONTEND_TAVERN_EVENT_VALUES.CHAT_CHANGED;
    });
  });
}
// A message has been sent but still waits, so that a greeting picked before it can take its turn.
function cardFrontendSendHeld() {
  return _generationState === 'preparing' && !!generationTarget && !cardFrontendRound(generationTarget).underWay;
}
// Resolves once the library works for the open chat; at once when it does, or when there is none. A chat that has no
// greeting yet has none either: its first message is what brings the library there.
async function cardScriptLibraryAwaitChat(signal) {
  while (_cardScriptLibraryLive && _cardScriptLibraryLive.leaveUntil && cardScriptLibraryOwner(getChar()))
    await cardFrontendPause(CARD_SCRIPT_CHECK_MS, signal);
}
// MVU takes a greeting's variables only while the greeting is all there is in the chat; later it falls back on the
// card's empty defaults, for good. So a message waits until the variable scripts have dealt with the chat as it was
// opened. Cards without such scripts send as before.
var CARD_SCRIPT_SETTLE_MS = 20000,
  CARD_SCRIPT_QUIET_MS = 1500,
  CARD_SCRIPT_SETTLE_CHECK_MS = 50;
function cardScriptLibrarySettled(live) {
  if (live.settledOwner === live.owner || live.state === 'failed') return true;
  var written = hostWriteIsMvuDataReady(cardFrontendOwnedSession(live)),
    now = Date.now();
  if (live.state !== 'ready' || !cardScriptLibraryInChat() || (live.downloads && !written)) {
    live.settling = null;
    return false;
  }
  var settling = (live.settling = live.settling || { until: now + CARD_SCRIPT_SETTLE_MS, quietSince: now });
  if (written && !settling.written) {
    settling.written = true;
    settling.until = Math.min(settling.until, now + CARD_SCRIPT_TURN_MS);
  }
  // Until they are written, whatever is still under way may be what leads to them.
  if (written ? cardScriptLibraryAtWork(live) : cardScriptLibraryBusy(live)) settling.quietSince = now;
  // With no variables and no script at work, none are coming: the variable script is switched off or has failed. One
  // that is at work for this long is not busy with the opening any more.
  else if (written || now - settling.quietSince >= CARD_SCRIPT_QUIET_MS) live.settledOwner = live.owner;
  if (now >= settling.until) live.settledOwner = live.owner;
  return live.settledOwner === live.owner;
}
// Noted as soon as it is so: a script that sends a message itself is at work until the reply is there, and must not
// be waited for then.
function cardScriptLibraryWatchSettle(live) {
  var owner = live.owner;
  if (mvuRuntimeOwner(live.char) !== 'bundle') return;
  (function look() {
    if (live !== _cardScriptLibraryLive || live.owner !== owner || live.downloads || live.leaveUntil) return;
    if (cardScriptLibrarySettled(live)) cardRepliesCatchUp(live);
    else setTimeout(look, CARD_SCRIPT_SETTLE_CHECK_MS);
  })();
}
function cardScriptLibraryUnsettled(char) {
  return (
    !!_cardScriptLibraryLive && !!cardScriptLibraryOwner(char) && !cardScriptLibrarySettled(_cardScriptLibraryLive)
  );
}
function cardScriptOnlyOpening(session) {
  return session.msgs.length === 1 && session.msgs[0].opening === true;
}
// The reader has tapped something in the opening and its page is still carrying that out: perhaps a greeting is picked.
function cardScriptOpeningPicked(target, session) {
  return (
    target.mode === 'new' &&
    cardScriptOnlyOpening(session) &&
    Array.from(_cardFrontendLive.values()).some(cardFrontendAtWork)
  );
}
// A message that a command or a card's page adds, as an option tapped in the opening does, waits for the variables of
// the opening just the same. One of a library script does not: the scripts may be busy with nothing else.
async function cardScriptLibraryAwaitOpening(session, signal) {
  var char = getChar(),
    from = Date.now(),
    told = false,
    open = function () {
      return getChar() === char && getActiveSession(char.id) === session;
    };
  if (!char || !cardScriptOnlyOpening(session) || mvuRuntimeOwner(char) !== 'bundle') return;
  while (open() && cardScriptLibraryUnsettled(char) && !_cardScriptLibraryLive.commands) {
    if (!told && Date.now() - from > 500) {
      told = true;
      toast('正在等卡片脚本启动', 'info');
    }
    await cardScriptLibraryAskDownloads(_cardScriptLibraryLive);
    await cardFrontendPause(CARD_SCRIPT_SETTLE_CHECK_MS, signal);
  }
  if (!open()) throw cardFrontendAbortError('发送');
}
// A greeting picked before the message was sent comes first. Leaving the chat meanwhile calls the message off, for the
// scripts leave with the reader; its text stays in the composer.
async function cardScriptLibraryAwaitVariables(target, signal) {
  var char = cardFrontendCharacter(target),
    session = generationSessionForTarget(target),
    until = Date.now() + CARD_SCRIPT_TURN_MS,
    open = function () {
      return getChar() === char && getActiveSession(char.id) === session;
    },
    waits = function () {
      if (_cardScriptLibraryTurns && Date.now() < _cardScriptLibraryTurnsUntil) return true;
      if (mvuRuntimeOwner(char) !== 'bundle') return false;
      return (
        cardScriptLibraryUnsettled(char) ||
        cardRepliesHold() ||
        (Date.now() < until && cardScriptOpeningPicked(target, session))
      );
    };
  if (!char || !open()) return;
  try {
    await cardScriptLibraryAwaitChat(signal);
    while (open() && waits()) {
      noteGenerationWait('正在等卡片脚本启动');
      if (_cardScriptLibraryLive) await cardScriptLibraryAskDownloads(_cardScriptLibraryLive);
      await cardFrontendPause(CARD_SCRIPT_SETTLE_CHECK_MS, signal);
    }
  } finally {
    noteGenerationWait('');
  }
  if (open()) return;
  toast('已经换到别的对话，刚才' + (target.mode === 'new' ? '的消息没有发出' : '的生成没有开始'), 'info');
  throw cardFrontendAbortError('发送');
}
// Once retrying has been given up and there are still no variables, the reader decides.
async function cardScriptLibraryAskDownloads(live) {
  var job = live.downloads;
  if (!job || !job.notice || hostWriteIsMvuDataReady(cardFrontendOwnedSession(live))) return;
  // Those that did arrive may be about to write them.
  job.askAt = job.askAt || Date.now() + CARD_SCRIPT_TURN_MS;
  if (Date.now() < job.askAt && cardScriptLibraryAtWork(live)) return;
  var choice = await appChooseAction(
    '卡片的变量脚本没下载下来。现在发送，状态栏可能一直是空的。',
    '脚本没下载下来',
    '重新下载',
    '照样发送'
  );
  if (!choice) throw cardFrontendAbortError('发送');
  if (choice === 'alternative') live.settledOwner = live.owner;
  else if (live === _cardScriptLibraryLive) cardScriptLibraryRestart(live);
}
// After a change to which books are in use, or to a book: a book taken out of use stops its scripts, a new one asks. A
// running library that this does not concern is left alone.
var _cardScriptLibrarySyncTimer = 0;
function scheduleCardScriptLibrarySync() {
  if (_cardScriptLibrarySyncTimer) return;
  _cardScriptLibrarySyncTimer = setTimeout(function () {
    _cardScriptLibrarySyncTimer = 0;
    var char = getChar(),
      live = _cardScriptLibraryLive;
    if (!char) return;
    if (!live || live.key !== cardScriptLibraryPage(char, cardScriptLibrarySignature(char)))
      syncCardScriptLibrary(char);
    else askWorldBookScripts();
  }, 100);
}
function syncCardScriptLibrary(char) {
  var target = char || getChar(),
    scan = target ? cardScriptLibraryScan(target) : { active: [] },
    signature = target ? cardScriptLibrarySignature(target) : '',
    owner = target && cardScriptLibraryOwner(target),
    page = cardScriptLibraryPage(target, signature),
    live = _cardScriptLibraryLive;
  if (owner && cardFrontendReady(target)) askWorldBookScripts();
  if (
    !target ||
    !scan.active.length ||
    !cardFrontendReady(target) ||
    _cardScriptLibraryStopped[String(target.id || '')] === signature
  ) {
    cardScriptLibraryDispose();
    return null;
  }
  if (live && live.key === page && live.frame.isConnected && cardScriptLibraryFollow(live, target, owner))
    return owner ? live : null;
  cardScriptLibraryDispose();
  return owner ? cardScriptLibraryMount(target, scan, page) : null;
}
function openCurrentCardScriptLibrary() {
  var live = syncCardScriptLibrary(getChar());
  if (!live) {
    toast(
      cardScriptLibraryStatus().kind === 'awaiting-greeting'
        ? '选定开场白后脚本库才会启动'
        : '这张卡没有可打开的常驻脚本，或卡片脚本尚未开启',
      'info'
    );
    return false;
  }
  showModalSurface(live.shell.id);
  live.frame.focus();
  return true;
}
registerModalClose('yeyu-script-library-panel', {
  close: function () {
    return closeCurrentCardScriptLibrary();
  },
});
function closeCurrentCardScriptLibrary() {
  if (!_cardScriptLibraryLive) return false;
  hideModalSurface(_cardScriptLibraryLive.shell.id);
  return true;
}
function stopCardScriptLibrary(char) {
  var target = char || getChar();
  if (!target) return false;
  _cardScriptLibraryStopped[String(target.id || '')] = cardScriptLibrarySignature(target);
  return _cardScriptLibraryLive && _cardScriptLibraryLive.charId === String(target.id || '')
    ? cardScriptLibraryDispose()
    : false;
}
function resumeCardScriptLibrary(char) {
  var target = char || getChar();
  if (!target) return false;
  delete _cardScriptLibraryStopped[String(target.id || '')];
  return !!syncCardScriptLibrary(target);
}
// One dead script is recorded against its own row. The library keeps its state, so the scripts that
// are still running answer generation events and a send is never held back by a neighbour's failure.
function cardScriptLibraryRecordScriptFailure(live, id, name, message) {
  if (!live) return false;
  var scriptId = String(id || '');
  if (!scriptId) return false;
  var rows = Array.isArray(live.scriptFailures) ? live.scriptFailures : (live.scriptFailures = []),
    known = (live.scripts || []).find(function (row) {
      return String((row && row.id) || '') === scriptId;
    }),
    label = String(name || (known && known.name) || '未命名脚本'),
    text = String(message || '脚本运行出错'),
    existing = rows.find(function (row) {
      return String(row.id || '') === scriptId;
    });
  if (existing && existing.message === text) return false;
  if (existing) {
    existing.name = label;
    existing.message = text;
  } else rows.push({ id: scriptId, name: label, message: text });
  return true;
}
// A missing download is not a failed library: a send must be able to use all the scripts that
// already started. Only the original chat may resume this batch; neither rendering nor sending
// resets its budget. The frame owns the rows themselves.
var CARD_SCRIPT_RETRY_MS = [1000, 2000, 4000, 8000];
function clearCardScriptDownloads(live) {
  var job = live.downloads;
  if (!job) return;
  clearTimeout(job.timer);
  if (job.notice) job.notice.abort();
  live.downloads = null;
}
function cardScriptDownloadsActive(live) {
  return (
    live === _cardScriptLibraryLive &&
    !document.hidden &&
    document.visibilityState !== 'hidden' &&
    cardFrontendLiveIsCurrent(live)
  );
}
// A manual retry is a new library, not another import into a running group. Retiring the
// old one cancels any generation it owns, so finish the current reply and its events first.
function retryCardScriptDownloads(live) {
  live = live || _cardScriptLibraryLive;
  var job = live && live.downloads;
  if (!job || !job.notice || job.busy || job.restart || !cardScriptDownloadsActive(live)) return;
  job.restart = true;
  job.notice.abort();
  clearTimeout(job.timer);
  if (cardEventGenerationActive()) {
    renderCardScriptStatus(live.char);
    toast('回复结束后会重新下载脚本', 'info');
    return;
  }
  resumeCardScriptRestart();
}
function resumeCardScriptRestart() {
  var live = _cardScriptLibraryLive,
    job = live && live.downloads;
  if (!job || !job.restart) return;
  // The generation's own finally runs before its caller receives the reply.
  clearTimeout(job.timer);
  job.timer = setTimeout(function () {
    if (job !== live.downloads || !cardScriptDownloadsActive(live) || cardEventGenerationActive()) return;
    cardScriptLibraryRestart(live);
  }, 0);
}
function cardScriptLibraryRestart(live) {
  cardScriptLibraryDispose();
  var fresh = syncCardScriptLibrary(live.char);
  if (fresh) fresh.restarted = true;
  return fresh;
}
function scheduleCardScriptDownloads(event) {
  var live = _cardScriptLibraryLive,
    job = live && live.downloads;
  if (!job || job.busy) return;
  if (job.restart) return resumeCardScriptRestart();
  clearTimeout(job.timer);
  if (!cardScriptDownloadsActive(live)) return;
  var offline = navigator.onLine === false;
  if (job.pending && (!offline || !job.offlineTried)) {
    var due = offline ? job.offlineNoticeAt : job.due;
    if (!offline && event && event.type === 'online') due = Date.now() + CARD_SCRIPT_RETRY_MS[0];
    job.timer = setTimeout(
      function () {
        if (job !== live.downloads || !cardScriptDownloadsActive(live)) return;
        if (offline !== (navigator.onLine === false)) return scheduleCardScriptDownloads();
        job.busy = true;
        live.recovering = true;
        if (offline) job.offlineTried = true;
        else job.attempt++;
        renderCardScriptStatus(live.char);
        cardFrontendSend(live, 'retryDownloads', {
          last: offline || job.attempt >= CARD_SCRIPT_RETRY_MS.length,
          offline: offline,
        });
      },
      Math.max(0, due - Date.now())
    );
    return;
  }
  if (job.notice) return;
  job.notice = new AbortController();
  toast('卡片需要的脚本没下载下来', 'err', {
    label: '重新下载',
    signal: job.notice.signal,
    run: function () {
      retryCardScriptDownloads(live);
    },
  });
  renderCardScriptStatus(live.char);
}
function cardScriptLibraryLoadResult(live, payload) {
  var failures = Array.isArray(payload.failures) ? payload.failures : [],
    failed =
      failures.some(function (row) {
        return row.download;
      }) ||
      (live.downloads && live.downloads.failed);
  failures.forEach(function (row) {
    if (cardScriptLibraryRecordScriptFailure(live, row.id, row.name, row.message) && !failed)
      toast('脚本库「' + row.name + '」加载失败：' + row.message, 'err');
  });
  if (!payload.downloads && !failed) clearCardScriptDownloads(live);
  else {
    var job =
      live.downloads ||
      (live.downloads = {
        attempt: 0,
        offlineNoticeAt:
          Date.now() +
          CARD_SCRIPT_RETRY_MS.reduce(function (total, delay) {
            return total + delay;
          }, 0),
      });
    job.busy = false;
    job.pending = !!payload.downloads;
    job.failed = failed;
    job.due = Date.now() + (CARD_SCRIPT_RETRY_MS[job.attempt] || 0);
    scheduleCardScriptDownloads();
  }
  renderCardScriptStatus(live.char);
}
// A resumed script, including one waiting for a global in the original frame, may register listeners
// during the first opening or during a later listener's callback. Each registration belongs to one
// delivery only. Re-read the current chat; do not replay messages sent while the network was out.
// `only` is the library when no frontend is to hear them: it has moved here from another chat or was restarted. `late`
// delivers to what registered after the opening was announced.
async function cardScriptLibraryOpenEvents(live, only, late) {
  var context = cardFrontendRequireCurrent(live),
    owner = live.owner,
    events = late ? cardFrontendChatOpenedEvents(context.char, context.session) : live.opening;
  live.eventRuns++;
  try {
    // The chat is drawn before any of them is heard, as in ST.
    await null;
    for (var event of events) {
      // Once the chat has been left the rest is of no interest, also when it has been opened again since.
      if (live !== _cardScriptLibraryLive || live.owner !== owner || !cardScriptLibraryInChat()) return;
      if (!late) event.started = true;
      try {
        await cardFrontendDispatchEvent(event.name, event.args, {
          opening: live,
          live: only || null,
          late: !!late,
        });
      } catch (error) {
        if (live === _cardScriptLibraryLive) cardFrontendReportEventError(live, error, event.name);
      }
    }
    cardFrontendRebuildMissed();
  } finally {
    live.eventRuns--;
    if (live === _cardScriptLibraryLive) cardScriptLibraryWatchSettle(live);
  }
}
function cardScriptLibraryCatchUp(live) {
  if (live.state !== 'ready' || live.catchUpQueued) return;
  live.catchUpQueued = true;
  live.catchUp = Promise.resolve(live.catchUp).then(function () {
    live.catchUpQueued = false;
    if (live === _cardScriptLibraryLive && cardFrontendLiveIsCurrent(live))
      return cardScriptLibraryOpenEvents(live, live, true);
  });
}
function cardScriptDownloadStatus(live, failures) {
  var job = live.downloads,
    retry = !!job.notice && !job.busy && !job.restart;
  return {
    kind: retry ? 'failed' : 'loading',
    label: job.restart ? '回复结束后重新下载' : retry ? '有脚本没下载下来' : '正在重试下载',
    downloading: true,
    retry: retry,
    failures: failures,
    error: live.lastError,
  };
}
function cardScriptLibraryStatus(char) {
  var target = char || getChar(),
    scan = target ? cardScriptLibraryScan(target) : { active: [] };
  if (!scan.active.length) return { kind: 'none', label: '没有启用的脚本库' };
  if (!cardFrontendReady(target)) return { kind: 'disabled', label: '卡片脚本未开启' };
  if (_cardScriptLibraryStopped[String(target.id || '')] === cardScriptLibrarySignature(target))
    return { kind: 'stopped', label: '已停止，可重新开启' };
  if (!cardScriptLibraryOwner(target)) return { kind: 'awaiting-greeting', label: '选定开场白后启动' };
  var live =
    _cardScriptLibraryLive && _cardScriptLibraryLive.charId === String(target.id || '') ? _cardScriptLibraryLive : null;
  if (!live) return { kind: 'idle', label: '等待进入当前对话' };
  var failures = (Array.isArray(live.scriptFailures) ? live.scriptFailures : []).map(function (row) {
    return { id: String(row.id || ''), name: String(row.name || ''), message: String(row.message || '') };
  });
  if (live.downloads) return cardScriptDownloadStatus(live, failures);
  return {
    kind: live.state,
    label:
      (live.state === 'ready' ? '常驻运行中' : live.state === 'failed' ? '启动失败' : '正在载入') +
      (failures.length ? '（' + failures.length + ' 段脚本失败）' : ''),
    error: live.lastError,
    failures: failures,
  };
}
// ---- visibility scheduling ----
// Only the frontends around the reading position run. Everything else keeps an equal-height
// placeholder that starts on its own once the reader scrolls near it.
function cardFrontendChatHost() {
  return document.getElementById('chat');
}
function cardFrontendMarkUsed(key) {
  var id = String(key || '');
  if (!id) return 0;
  _cardFrontendUsed.delete(id);
  _cardFrontendUsed.set(id, ++_cardFrontendUseSeq);
  while (_cardFrontendUsed.size > CARD_FRONTEND_KEY_MEMORY_LIMIT)
    _cardFrontendUsed.delete(_cardFrontendUsed.keys().next().value);
  return _cardFrontendUseSeq;
}
// The message row closest to the middle of the chat viewport, found by bisection so a long chat
// costs a handful of geometry reads instead of one per placeholder.
function cardFrontendCenterMessageIndex(host) {
  var rows = host ? host.querySelectorAll('.msg[mesid]') : null;
  if (!rows || !rows.length) return null;
  var hostRect = host.getBoundingClientRect(),
    center = hostRect.top + hostRect.height / 2,
    low = 0,
    high = rows.length - 1,
    best = 0;
  while (low <= high) {
    var middle = (low + high) >> 1,
      rect = rows[middle].getBoundingClientRect();
    best = middle;
    if (center < rect.top) high = middle - 1;
    else if (center > rect.bottom) low = middle + 1;
    else break;
  }
  return cardFrontendWholeNumber(rows[best].getAttribute('mesid'));
}
function cardFrontendCandidates(host) {
  var center = cardFrontendCenterMessageIndex(host),
    rows = [];
  if (!host) return rows;
  Array.prototype.forEach.call(host.querySelectorAll('.yeyu-card-frontend[data-frontend-key]'), function (node, order) {
    var key = String(node.getAttribute('data-frontend-key') || '');
    // A frontend the reader stopped by hand stays stopped and is never picked up by the scheduler.
    if (!key || _cardFrontendStopped[key]) return;
    var row = node.closest('.mes'),
      index = cardFrontendWholeNumber(row && row.getAttribute('mesid')),
      live = _cardFrontendLive.get(key);
    rows.push({
      key: key,
      node: node,
      index: index,
      order: order,
      distance: center == null ? order : Math.abs(index - center),
      usedAt: Number(_cardFrontendUsed.get(key)) || 0,
      live: live && live.node === node && live.frame && live.frame.isConnected ? live : null,
    });
  });
  return rows;
}
// Desirability order: the nearest frontends first, then the ones the reader used most recently.
function cardFrontendKeepOrder(rows) {
  var byDistance = rows.slice().sort(function (left, right) {
      return left.distance - right.distance || right.usedAt - left.usedAt || left.order - right.order;
    }),
    near = byDistance.slice(0, CARD_FRONTEND_NEAR_KEEP),
    taken = new Set(
      near.map(function (row) {
        return row.key;
      })
    ),
    rest = byDistance
      .filter(function (row) {
        return !taken.has(row.key);
      })
      .sort(function (left, right) {
        return right.usedAt - left.usedAt || left.distance - right.distance || left.order - right.order;
      });
  return near.concat(rest);
}
function cardFrontendNodeOnScreen(node) {
  var host = cardFrontendChatHost();
  if (!host || !node || !node.isConnected) return false;
  var hostRect = host.getBoundingClientRect(),
    rect = node.getBoundingClientRect();
  return rect.bottom > hostRect.top && rect.top < hostRect.bottom;
}
// Retiring a frontend loses whatever it was doing, so the ones the reader can see, is touching, has
// opened full screen, or that are waiting on their own generation keep running whatever the ranking
// says. They still occupy a slot, so the limit stays a real ceiling.
function cardFrontendRetirable(row) {
  var live = row && row.live;
  if (!live) return false;
  if (live.fullscreenActive || live.fullscreenMode || live.fullscreenRequestPending) return false;
  if (live.interactionViewport) return false;
  if (
    _cardFrontendGenerations &&
    Array.from(_cardFrontendGenerations.values()).some(function (run) {
      return run && run.live === live;
    })
  )
    return false;
  return !cardFrontendNodeOnScreen(row.node);
}
function cardFrontendClearPending(node) {
  if (!node) return;
  _cardFrontendPendingShown.delete(node);
  node.removeAttribute('data-frontend-pending');
  var hint = node.querySelector('.yeyu-card-frontend-pending');
  if (hint) hint.remove();
}
function cardFrontendHostWidth() {
  var host = cardFrontendChatHost();
  return host ? cardFrontendWholeNumber(host.clientWidth) : 0;
}
// True when this node is already showing the placeholder it would be given again: same slot, same
// height memory and same chat width. Answering from bookkeeping keeps a repaint from measuring and
// rewriting every placeholder of a long chat.
function cardFrontendPendingUpToDate(node, key, hostWidth) {
  var shown = _cardFrontendPendingShown.get(node);
  return !!(
    shown &&
    shown.key === key &&
    shown.revision === _cardFrontendHeightRevision &&
    shown.hostWidth === hostWidth &&
    node.hasAttribute('data-frontend-pending') &&
    node.querySelector('.yeyu-card-frontend-pending')
  );
}
// `hostWidth` lets a caller about to show many placeholders read the chat width once instead of once
// per placeholder; leaving it out reads it here.
function cardFrontendShowPending(node, key, hostWidth) {
  var slot = node && node.querySelector('.yeyu-card-frontend-slot');
  if (!slot) return 0;
  node.setAttribute('data-frontend-pending', '');
  cardFrontendNote(node, '', 'info');
  cardFrontendToggleButtons(node, true);
  var hint = slot.querySelector('.yeyu-card-frontend-pending');
  if (!hint) {
    hint = document.createElement('p');
    hint.className = 'yeyu-card-frontend-pending';
    hint.setAttribute('data-label', '卡片内容 · 滚动到此处时自动加载');
    slot.replaceChildren(hint);
  }
  var measured = hostWidth === undefined ? cardFrontendHostWidth() : cardFrontendWholeNumber(hostWidth),
    remembered = cardFrontendReservedHeight(key, measured, 'hostWidth'),
    height = remembered > 0 ? remembered : CARD_FRONTEND_PLACEHOLDER_HEIGHT;
  if (hint.style.height !== height + 'px') hint.style.height = height + 'px';
  _cardFrontendPendingShown.set(node, { key: key, revision: _cardFrontendHeightRevision, hostWidth: measured });
  return height;
}
// The placeholder takes the height the frame had, so the rows below it do not move. Only a frontend
// whose remembered height no longer matches needs the reading position put back.
function cardFrontendRetire(row) {
  var live = row && row.live;
  if (!live) return false;
  // The whole message is what the rows below sit on, not just the frame box: a running frontend also
  // carries its note line and whatever it put on its message, which the placeholder does not. Comparing
  // frame heights alone let that difference move the chat with no compensation at all.
  var block = (row.node && row.node.closest('.mes')) || row.node,
    before = block && block.isConnected ? block.getBoundingClientRect().height : 0,
    layout = before > 0 ? captureChatViewportLayout() : null,
    growth = captureChatViewportBlock(block);
  // Only a height the frame actually reported is worth remembering; the box a frame that never
  // laid out was holding is the placeholder estimate, not its content.
  if (live.heightReady)
    cardFrontendRememberHeight(
      row.key,
      cardFrontendTakenHeight(live),
      live.normalGeometry && live.normalGeometry.width
    );
  cardFrontendDispose(row.key);
  if (_cardFrontendMountingKey === row.key) cardFrontendReleaseMountGate(false);
  cardFrontendShowPending(row.node, row.key);
  var after = block && block.isConnected ? block.getBoundingClientRect().height : 0;
  if (layout && Math.abs(after - before) >= 1 && !compensateChatViewportGrowth(growth))
    restoreChatViewportLayout(layout);
  return true;
}
function cardFrontendStart(char, row) {
  if (!row || !row.node || !row.node.isConnected) return false;
  holdChatReading(function () {
    cardFrontendMount(char, row.node, row.key);
  });
  var live = _cardFrontendLive.get(row.key);
  if (!live) return false;
  cardFrontendMarkUsed(row.key);
  return true;
}
function cardFrontendReleaseMountGate(reschedule) {
  if (_cardFrontendMountTimer) clearTimeout(_cardFrontendMountTimer);
  _cardFrontendMountTimer = 0;
  _cardFrontendMountingKey = '';
  if (reschedule !== false) cardFrontendScheduleFrames();
}
function cardFrontendHoldMountGate(key) {
  _cardFrontendMountingKey = String(key || '');
  if (_cardFrontendMountTimer) clearTimeout(_cardFrontendMountTimer);
  _cardFrontendMountTimer = setTimeout(function () {
    _cardFrontendMountTimer = 0;
    _cardFrontendMountingKey = '';
    cardFrontendScheduleFrames();
  }, CARD_FRONTEND_MOUNT_STEP_MS);
}
function cardFrontendScheduleFrames() {
  if (_cardFrontendScheduleQueued) return;
  _cardFrontendScheduleQueued = true;
  requestAnimationFrame(function () {
    _cardFrontendScheduleQueued = false;
    cardFrontendRunScheduler(null);
  });
}
function cardFrontendNoteChatScroll() {
  _cardFrontendScrolling = true;
  if (_cardFrontendScrollIdleTimer) clearTimeout(_cardFrontendScrollIdleTimer);
  _cardFrontendScrollIdleTimer = setTimeout(function () {
    _cardFrontendScrollIdleTimer = 0;
    _cardFrontendScrolling = false;
    cardFrontendRunScheduler(null);
  }, CARD_FRONTEND_SCROLL_IDLE_MS);
}
// One pass: keep the newest card running, retire what fell outside the limit, then start the single
// best missing frontend. Starting one at a time is what keeps a burst of frames off the main thread;
// the next one follows as soon as this one reports its height or the step budget expires.
function cardFrontendRunScheduler(char, pinnedOnly) {
  var host = cardFrontendChatHost();
  if (!host) return;
  var target = char || getChar();
  if (!target || isRisuCharacter(target)) return;
  var rows = cardFrontendCandidates(host);
  if (!rows.length) return;
  var pinnedIndex = rows[rows.length - 1].index,
    pinned = [],
    rest = [];
  rows.forEach(function (row) {
    (row.index === pinnedIndex ? pinned : rest).push(row);
  });
  pinned.forEach(function (row) {
    if (!row.live && cardFrontendStart(target, row)) cardFrontendHoldMountGate(row.key);
  });
  // While a frontend is still starting, the rows below it have not taken their final places yet —
  // and the render that produced them has not finished restoring the reading position either. Both
  // make distances provisional, so nothing is started or retired on that geometry.
  if (pinnedOnly || _cardFrontendScrolling) return;
  if (_cardFrontendMountingKey && _cardFrontendLive.has(_cardFrontendMountingKey)) return;
  var keep = cardFrontendKeepOrder(rest),
    allowed = new Set(
      keep.slice(0, CARD_FRONTEND_LIVE_LIMIT).map(function (row) {
        return row.key;
      })
    );
  rest.forEach(function (row) {
    if (allowed.has(row.key) || !cardFrontendRetirable(row)) return;
    cardFrontendRetire(row);
    row.live = null;
  });
  var next = keep.slice(0, CARD_FRONTEND_LIVE_LIMIT).find(function (row) {
    return !row.live;
  });
  if (next && cardFrontendStart(target, next)) cardFrontendHoldMountGate(next.key);
}
// Runs a message's frontends again in place, as TavernHelper does whenever their message is rendered, updated or
// swiped: a card reads its message once, at start, and the frame survives every repaint of an unchanged block.
// `force` is for an explicit request; otherwise only a frontend that shows something out of date is rebuilt, and one
// waiting for its reply to be received not before that. One that has not started yet will read the current state by
// itself.
function cardFrontendRebuildMessage(messageIndex, force) {
  var char = getChar(),
    session = char && cardFrontendSession(char);
  if (!session) return;
  Array.from(_cardFrontendLive.values()).forEach(function (live) {
    if (
      live.seenState === undefined ||
      live.owner.messageIndex !== messageIndex ||
      !cardFrontendLiveOwns(live, char.id, session.id) ||
      (!force && (live.receiveTimer || !cardFrontendOutdated(live)))
    )
      return;
    cardFrontendRebuildWhenIdle(
      live,
      force
        ? function () {
            return true;
          }
        : cardFrontendOutdated
    );
  });
}
// Starting a page over between a finger going down and coming up, or while the page carries out what the reader just
// asked of it, would drop that halfway.
var CARD_FRONTEND_PRESS_HOLD_MS = 700,
  CARD_FRONTEND_ACTION_HOLD_MS = 10000;
function cardFrontendAtWork(live) {
  var now = Date.now();
  return (
    now < live.pressedUntil ||
    (now < live.actedAt + CARD_FRONTEND_ACTION_HOLD_MS && cardFrontendUnfinishedWork(live, 1000) > 0)
  );
}
function cardFrontendUnfinishedWork(live, withinMs, patienceMs) {
  var frame = live.frame && live.frame.contentWindow,
    count = frame && frame.__yeyuUnfinishedWork;
  return typeof count === 'function' ? count(withinMs, patienceMs) : 0;
}
// `due` tells whether it is still to be rebuilt once it is idle.
function cardFrontendRebuildWhenIdle(live, due) {
  clearTimeout(live.rebuildTimer);
  live.rebuildTimer = 0;
  if (!cardFrontendAtWork(live)) return cardFrontendRebuild(getChar(), live);
  live.rebuildTimer = setTimeout(function () {
    live.rebuildTimer = 0;
    if (_cardFrontendLive.get(live.key) !== live || !cardFrontendLiveIsCurrent(live)) return;
    if (due(live)) cardFrontendRebuildWhenIdle(live, due);
  }, 50);
}
// A frontend that started while its reply was still streaming read a message that was not in the chat yet, so it starts
// again on the saved one. The scripts that hear MESSAGE_RECEIVED usually write to that message first (MVU its
// variables), so it waits for them.
function cardFrontendAwaitReceive(live) {
  if (live.receiveTimer) return;
  live.receiveTimer = setTimeout(function () {
    live.receiveTimer = 0;
    var char = getChar();
    if (_cardFrontendLive.get(live.key) === live && cardFrontendLiveIsCurrent(live)) cardFrontendRebuild(char, live);
  }, CARD_FRONTEND_RECEIVE_HOLD_MS);
}
// Every script has received the reply; the render announced next rebuilds what waited.
function cardFrontendReplyReceived(messageIndex) {
  _cardFrontendLive.forEach(function (live) {
    if (!live.receiveTimer || live.owner.messageIndex !== messageIndex) return;
    clearTimeout(live.receiveTimer);
    live.receiveTimer = 0;
  });
}
// The old frame stays on screen, inert, above its successor until that has laid out, so neither an empty box nor
// a jump shows in between.
function cardFrontendRebuild(char, live) {
  if (!live.node.isConnected || !cardFrontendReady(char)) return;
  holdChatReading(function () {
    cardFrontendReplaceInstance(char, live);
  });
}
function cardFrontendReplaceInstance(char, live) {
  var key = live.key;
  if (live.heightReady)
    cardFrontendRememberHeight(key, cardFrontendTakenHeight(live), live.normalGeometry && live.normalGeometry.width);
  cardFrontendDispose(key, true);
  // The old frame unloads only after its successor has started, which must not find what the old one left.
  _cardFrontendReplaced.add(live);
  cardFrontendReleaseHostNodes(live.token);
  [
    ['position', 'absolute'],
    ['inset', '0'],
    ['z-index', '1'],
  ].forEach(function (style) {
    live.canvas.style.setProperty(style[0], style[1], 'important');
  });
  var targets = cardFrontendTapTargets(live);
  live.frame.style.setProperty('pointer-events', 'none', 'important');
  live.canvas.addEventListener('pointerdown', function () {
    live.pressedUntil = Date.now() + CARD_FRONTEND_PRESS_HOLD_MS;
  });
  live.canvas.addEventListener('pointercancel', function () {
    live.pressedUntil = 0;
  });
  live.canvas.addEventListener('click', function (event) {
    live.pressedUntil = 0;
    cardFrontendCarryTap(live, targets, event);
  });
  cardFrontendMount(char, live.node, key, live.canvas);
  var next = _cardFrontendLive.get(key),
    timer = 0;
  cardFrontendSetOwnedStyle(live.slot, 'position', 'relative');
  cardFrontendSetOwnedStyle(next.canvas, 'opacity', '0');
  next.releaseHold = function () {
    clearTimeout(timer);
    if (_cardFrontendLive.get(key) === next && Date.now() < live.pressedUntil) {
      timer = setTimeout(next.releaseHold, 50);
      return;
    }
    next.releaseHold = null;
    cardFrontendSetOwnedStyle(next.canvas, 'opacity', null);
    cardFrontendSetOwnedStyle(next.slot, 'position', null);
    cardFrontendRetireFrame(live, live.canvas);
  };
  timer = setTimeout(next.releaseHold, CARD_FRONTEND_REBUILD_HOLD_MS);
}
// The new frame shows once its document is there with its scripts run: drawn any earlier, a tap would reach a page that
// does not answer yet.
function cardFrontendShowSuccessor(live) {
  var page = live.frame.contentDocument;
  if (!page || page.readyState !== 'loading') return live.releaseHold();
  page.addEventListener(
    'DOMContentLoaded',
    function () {
      if (live.releaseHold) live.releaseHold();
    },
    { once: true }
  );
}
// A tap that falls on the old frame is meant for its successor: what lay under the finger is looked for there, at the
// same place and with the same words, until it has been drawn. Frameworks listen on any element, so it is the innermost
// one that counts, and the click rises from there.
var CARD_FRONTEND_TAP_MS = 3000;
function cardFrontendTapTargets(live) {
  var page = live.frame.contentDocument;
  return Array.from(page ? page.querySelectorAll('body *') : [], function (node) {
    return { node: node, box: node.getBoundingClientRect() };
  });
}
// `targets` are those of the old frame when it was replaced: it may be gone by the time the tap arrives.
function cardFrontendCarryTap(live, targets, event) {
  var frame = live.slot.getBoundingClientRect(),
    x = event.clientX - frame.left,
    y = event.clientY - frame.top,
    under = function (rows) {
      return rows
        .filter(function (row) {
          var box = row.box;
          return (
            box.left <= x && x < box.right && box.top <= y && y < box.bottom && typeof row.node.click === 'function'
          );
        })
        .map(function (row) {
          return row.node;
        });
    },
    words = function (node) {
      return node.nodeName + node.textContent;
    },
    meant = under(targets).map(words),
    until = Date.now() + CARD_FRONTEND_TAP_MS,
    look = function () {
      var next = _cardFrontendLive.get(live.key);
      if (!next || live.carried !== event || Date.now() > until) return;
      var page = next.frame.contentDocument,
        node =
          page &&
          page.readyState !== 'loading' &&
          under(cardFrontendTapTargets(next)).findLast(function (node) {
            var style = page.defaultView.getComputedStyle(node);
            return style.pointerEvents !== 'none' && style.visibility === 'visible';
          });
      if (!node || !meant.includes(words(node)) || node.closest(':disabled') || cardFrontendUnfinishedWork(next, 0)) {
        setTimeout(look, 50);
        return;
      }
      next.actedAt = Date.now();
      node.click();
    };
  // Only the last tap counts.
  live.carried = event;
  look();
}
// `held` is the canvas of the instance this one replaces, left in the slot until the new one shows.
function cardFrontendMount(char, node, key, held) {
  var record = _cardFrontendSource.get(key),
    slot = node.querySelector('.yeyu-card-frontend-slot');
  if (!slot) return;
  cardFrontendClearPending(node);
  if (!record) {
    cardFrontendNote(node, '这段卡片前端的内容已经失效，重新打开对话后会重新生成。', 'err');
    cardFrontendToggleButtons(node, false);
    return;
  }
  if (!cardFrontendReady(char)) {
    slot.replaceChildren();
    cardFrontendNote(node, '卡片前端未运行：请在「对话工具 → 卡片设置」里开启这张卡的脚本。', 'info');
    cardFrontendToggleButtons(node, false);
    return;
  }
  var token = 'f' + ++_cardFrontendSeq + '_' + cardFrontendHash(key + ':' + _cardFrontendSeq),
    canvas = document.createElement('div'),
    range = document.createElement('div'),
    frame = document.createElement('iframe');
  canvas.className = 'yeyu-card-frontend-canvas';
  range.className = 'yeyu-card-frontend-scroll-range';
  frame.className = 'yeyu-card-frontend-frame';
  frame.setAttribute('scrolling', 'auto');
  frame.setAttribute('title', '卡片前端');
  frame.id = frame.name =
    'TH-message--' + cardFrontendWholeNumber(record.owner && record.owner.messageIndex) + '--' + _cardFrontendSeq;
  frame.style.height = '1px';
  canvas.appendChild(range);
  canvas.appendChild(frame);
  // Moving a frame reloads it, so a held canvas is never re-inserted.
  if (held) held.before(canvas);
  else slot.replaceChildren(canvas);
  var mounted = {
    key: key,
    node: node,
    slot: slot,
    canvas: canvas,
    scrollRange: range,
    frame: frame,
    token: token,
    owner: record.owner,
    charId: String((char && char.id) || ''),
    // Whether a height to lay it out by is known, remembered ones included, and whether it has shown its content.
    heightReady: false,
    drawn: false,
    contentHeight: 0,
    appliedHeight: 1,
    normalGeometry: null,
    normalHostStyleSnapshot: null,
    interactionViewport: null,
    heightWaiters: [],
    fullscreenMode: '',
    fullscreenActive: false,
    fullscreenContentSize: { width: 0, height: 0 },
    fullscreenHostScrollTop: null,
    fullscreenHostScrollTimer: 0,
    fullscreenRequestId: 0,
    fullscreenRequestPending: false,
    receiveTimer: 0,
    rebuildTimer: 0,
    // When the reader last touched it, and until when a press still under way is waited for.
    actedAt: 0,
    pressedUntil: 0,
  };
  _cardFrontendLive.set(key, mounted);
  cardFrontendApplyHostContainerStyles(mounted, false);
  var width = cardFrontendMeasureNormalGeometry(mounted).width,
    reserved = cardFrontendReservedHeight(key, width, 'width');
  // Start from the box the placeholder already occupied — the remembered height, or the same modest
  // estimate — so mounting does not push the rows below it around before the real height arrives.
  mounted.contentHeight = reserved > 0 ? reserved : CARD_FRONTEND_PLACEHOLDER_HEIGHT;
  mounted.heightReady = reserved > 0;
  cardFrontendApplyNormalGeometry(mounted, 0, false);
  mounted.normalHostStyleSnapshot = cardFrontendHostStyleSnapshot(mounted);
  canvas.addEventListener(
    'scroll',
    function () {
      var live = _cardFrontendLive.get(key);
      if (live) cardFrontendSyncFullscreenViewport(live);
    },
    { passive: true }
  );
  if (_cardFrontendLayoutObserver)
    try {
      _cardFrontendLayoutObserver.observe(node);
    } catch {
      // Detached or unsupported node: it simply is not observed.
    }

  cardFrontendNote(node, '', 'info');
  cardFrontendToggleButtons(node, true);
  frame.srcdoc = cardFrontendDocument(record.html, token, mounted.normalGeometry.viewportHeight);
  // Swapping the placeholder box for a frame moves the list, and the scroll that follows arrives a
  // task later — by then the content is back to its old size, so a bottom follow comparing against
  // the position it wrote before the swap would read the browser's own clamp as the reader taking
  // over. Re-pinning writes the bottom again and re-notes the numbers the next scroll is judged by.
  chatBottomFollowRepin();
}
function syncCardFrontends(char) {
  var target = char || getChar();
  if (syncCardFrontendSlots(target)) syncCardScriptLibrary(target);
  cardFrontendCreationAnnounced();
}
// The render that opened a newly created chat has announced it, to the script library once that has got there.
function cardFrontendCreationAnnounced() {
  if (cardScriptLibraryInChat()) _cardFrontendCreatedPage = '';
}
// Reconciles the message frontends on the page and nothing else. A stream repaint calls this alone:
// the reply is not in the chat until it commits, so pushing the chat to the script library on every
// paint would hand it the same state again; the commit's own render brings the library up to date.
// Returns whether the card runs SillyTavern frontends at all.
function syncCardFrontendSlots(char) {
  cardFrontendBind();
  var target = char || getChar(),
    host = cardFrontendChatHost(),
    nodes = host ? Array.prototype.slice.call(host.querySelectorAll('.yeyu-card-frontend[data-frontend-key]')) : [],
    present = Object.create(null),
    pending = [];
  if (isRisuCharacter(target)) {
    releaseCardFrontends();
    return false;
  }
  // Whether this card may run frontends, which session it is in and how wide the chat is are the
  // same for every slot on the page. Asking per slot made one repaint of a long chat repeat the
  // card's whole script scan once per placeholder.
  var ready = cardFrontendReady(target),
    session = cardFrontendSession(target),
    hostWidth = cardFrontendHostWidth();
  nodes.forEach(function (node) {
    var key = String(node.getAttribute('data-frontend-key') || '');
    if (!key) return;
    present[key] = true;
    var live = _cardFrontendLive.get(key);
    if (live && live.node === node && live.frame && live.frame.isConnected) {
      var source = _cardFrontendSource.get(key);
      if (source) live.owner = source.owner;
      if (live.owner.pendingCommit === true) live.owner.messageIndex = session.msgs.length;
      live.frame.id = live.frame.name = live.frame.id.replace(
        /^TH-message--\d+--/,
        'TH-message--' + live.owner.messageIndex + '--'
      );
      // Started on a reply that was still streaming, which has now become this message.
      if (live.seenState === '' && live.owner.pendingCommit !== true) cardFrontendAwaitReceive(live);
      cardFrontendSend(live, 'context', cardFrontendConfig(target, session, live.owner, live.token));
      return;
    }
    if (live) cardFrontendDispose(key);
    if (_cardFrontendStopped[key]) {
      cardFrontendShowStopped(node);
      return;
    }
    // A frontend with no content or a card whose components are off says so in place; everything
    // else waits for the scheduler, which decides what runs around the reading position.
    if (!_cardFrontendSource.get(key) || !ready) cardFrontendMount(target, node, key);
    else if (!cardFrontendPendingUpToDate(node, key, hostWidth)) pending.push({ node: node, key: key });
  });
  pending.forEach(function (row) {
    cardFrontendShowPending(row.node, row.key, hostWidth);
  });
  Array.from(_cardFrontendLive.keys()).forEach(function (key) {
    if (!present[key]) cardFrontendDispose(key);
  });
  Array.from(_cardFrontendSource.keys()).forEach(function (key) {
    if (!present[key]) _cardFrontendSource.delete(key);
  });
  var page = cardFrontendChatPage(target, session);
  if (page !== _cardFrontendPage) {
    generationPromptInvalidateNetwork();
    _cardFrontendPage = page;
    // The script library hears of the chat once it has got there (cardScriptLibraryEnter).
    var owners = cardFrontendListeningOwners();
    owners.delete(_cardScriptLibraryLive);
    cardFrontendEmitInOrder(cardFrontendChatOpenedEvents(target, session), owners);
  }
  // The newest card keeps running through every repaint. The rest is decided one frame later, once
  // this render's reading position has been restored and the distances are the real ones.
  cardFrontendRunScheduler(target, true);
  cardFrontendScheduleFrames();
  return true;
}
// After messages from `start` on, or only `messageIndexes`, were written and drawn again: a frontend whose own message
// reads differently now is rebuilt in place, the others run on. `force` rebuilds them all.
function cardFrontendRebuildWritten(start, messageIndexes, force) {
  var indexes = Array.from(_cardFrontendLive.values(), function (live) {
    return live.owner.messageIndex;
  });
  new Set(indexes).forEach(function (index) {
    if (messageIndexes ? messageIndexes.includes(index) : index >= start) cardFrontendRebuildMessage(index, force);
  });
}
function cardFrontendShowStopped(node) {
  cardFrontendClearPending(node);
  cardFrontendNote(node, '这段卡片前端已停止。', 'info');
  cardFrontendToggleButtons(node, false);
}
function stopCardFrontend(key) {
  var live = _cardFrontendLive.get(key),
    node =
      (live && live.node) ||
      Array.prototype.find.call(document.querySelectorAll('.yeyu-card-frontend'), function (row) {
        return row.getAttribute('data-frontend-key') === String(key);
      });
  _cardFrontendStopped[key] = true;
  cardFrontendDispose(key);
  if (node) cardFrontendShowStopped(node);
  return true;
}
function resumeCardFrontend(key) {
  delete _cardFrontendStopped[key];
  // Reloading by hand is the strongest "I am using this one" there is: it must not be the first
  // frontend the limit gives up.
  cardFrontendMarkUsed(key);
  syncCardFrontends(getChar());
  return true;
}
function releaseCardFrontends(charId) {
  var keep = String(charId || ''),
    released = 0;
  Array.from(_cardFrontendLive.keys()).forEach(function (key) {
    var live = _cardFrontendLive.get(key);
    if (live && keep && live.charId === keep) return;
    if (cardFrontendDispose(key)) released++;
  });
  // A stop decision belongs to the frontend that is on screen; keys for other characters would
  // otherwise pile up and make a later identical block start out stopped.
  Object.keys(_cardFrontendStopped).forEach(function (key) {
    if (!keep || key.indexOf(keep + '|') !== 0) delete _cardFrontendStopped[key];
  });
  if (!keep) _cardFrontendSource.clear();
  if (_cardScriptLibraryLive && (!keep || _cardScriptLibraryLive.charId !== keep)) cardScriptLibraryDispose();
  return released;
}
function stopAllCardFrontends(char) {
  var keep = String((char && char.id) || ''),
    stopped = 0;
  Array.from(_cardFrontendLive.keys()).forEach(function (key) {
    var live = _cardFrontendLive.get(key);
    if (!live || (keep && live.charId !== keep)) return;
    stopCardFrontend(key);
    stopped++;
  });
  return stopped;
}
function cardFrontendEventName(name) {
  var key = String(name == null ? '' : name);
  return CARD_FRONTEND_IFRAME_EVENT_VALUES[key] || CARD_FRONTEND_TAVERN_EVENT_VALUES[key] || key;
}
function cardFrontendEventArguments(name, args) {
  var key = cardFrontendEventName(name),
    values = Array.isArray(args) ? args : [],
    integerEvents = [
      CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_SWIPED,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_SENT,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_RECEIVED,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_EDITED,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_UPDATED,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.USER_MESSAGE_RENDERED,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.CHARACTER_MESSAGE_RENDERED,
    ];
  if (integerEvents.indexOf(key) < 0) return { key: key, args: values };
  var index = parseInt(values[0], 10);
  if (!Number.isInteger(index)) return null;
  var normalized = values.slice();
  normalized[0] = index;
  return { key: key, args: normalized };
}
function cardFrontendRegisterEvent(live, name, handler, once, position) {
  var key = cardFrontendEventName(name);
  if (!key || typeof handler !== 'function') throw new Error('事件监听需要事件名和函数');
  var matches = function (row) {
      return row.live === live && row.name === key && row.handler === handler;
    },
    existing = _cardFrontendEventListeners.some(matches);
  if (position === 'first' || position === 'last')
    _cardFrontendEventListeners = _cardFrontendEventListeners.filter(function (row) {
      return !matches(row);
    });
  else if (existing) return false;
  // A global can become ready inside CHAT_CHANGED. A listener registered then missed
  // CHAT_CHANGED, but may still be in time for the greeting's MESSAGE_RECEIVED.
  var late =
    !!live.recovering ||
    (live.opening || []).some(function (event) {
      return event.started && event.name === key;
    });
  var record = { live: live, name: key, handler: handler, once: once === true, late: late };
  if (position === 'first') _cardFrontendEventListeners.unshift(record);
  else _cardFrontendEventListeners.push(record);
  hostChangeWatch(key);
  // The app has long been ready when a card runs. SillyTavern calls who asks that late at once.
  if (key === CARD_FRONTEND_TAVERN_EVENT_VALUES.APP_READY) {
    if (record.once) cardFrontendRemoveEvent(live, key, handler);
    cardFrontendRunFor(live, handler);
  }
  return true;
}
function cardFrontendEventHeard(name) {
  return _cardFrontendEventListeners.some(function (row) {
    return row.name === name;
  });
}
function cardFrontendRemoveEvent(live, name, handler) {
  var key = cardFrontendEventName(name),
    before = _cardFrontendEventListeners.length;
  _cardFrontendEventListeners = _cardFrontendEventListeners.filter(function (row) {
    return !(row.live === live && row.name === key && row.handler === handler);
  });
  hostChangesUnwatch();
  return before !== _cardFrontendEventListeners.length;
}
function cardFrontendClearEvent(live, name) {
  var key = cardFrontendEventName(name);
  _cardFrontendEventListeners = _cardFrontendEventListeners.filter(function (row) {
    return row.live !== live || row.name !== key;
  });
  hostChangesUnwatch();
}
function cardFrontendClearListener(live, handler) {
  _cardFrontendEventListeners = _cardFrontendEventListeners.filter(function (row) {
    return row.live !== live || row.handler !== handler;
  });
  hostChangesUnwatch();
}
function cardFrontendClearOwnerRegistrations(live) {
  hostPromptReleaseOwner(live);
  _cardFrontendEventListeners = _cardFrontendEventListeners.filter(function (row) {
    return row.live !== live;
  });
  hostChangesUnwatch();
  _cardFrontendEventRuns.forEach(function (entry, source) {
    if (entry.live === live) _cardFrontendEventRuns.delete(source);
  });
  _cardFrontendMacroLikes = _cardFrontendMacroLikes.filter(function (row) {
    return row.live !== live;
  });
}
function cardFrontendReportEventError(live, error, name, showToast) {
  console.error(error);
  if (!live) return;
  var message = '事件 ' + String(name || '') + ' 处理失败：' + String((error && error.message) || error || '未知错误');
  if (live.kind === 'library') {
    var changed = live.lastError !== message;
    live.lastError = message;
    renderCardScriptStatus(cardFrontendCharacter(live));
    if (showToast !== false && (changed || showToast === true)) toast('卡片脚本运行失败：' + message, 'err');
  } else if (live.node) cardFrontendNote(live.node, '卡片前端报错：' + message, 'err');
}
function cardFrontendCancelEventOwner(live) {
  if (!live || live.cancelled) return;
  // Async JavaScript continuations cannot be individually revoked. Retire their host identity
  // so an old callback cannot acquire the next run's write authority after it resumes.
  live.cancelled = true;
  if (live.kind === 'library' && _cardScriptLibraryLive === live) cardScriptLibraryDispose();
  else if (_cardFrontendLive.get(live.key) === live) cardFrontendRetire({ live: live, key: live.key, node: live.node });
  else {
    cardFrontendClearOwnerRegistrations(live);
    live.state = 'disposed';
  }
  Promise.resolve().then(function () {
    var target = getChar(),
      session = cardFrontendSession(target);
    if (!session || !cardFrontendLiveOwns(live, target.id, session.id)) return;
    if (live.kind === 'library') syncCardScriptLibrary(target);
    else cardFrontendScheduleFrames();
  });
}
// TavernHelper puts a message's frontend up when the message has been rendered, and takes the old one down first. So no
// frontend hears its own message being rendered, nor anything while a new candidate is written in its place.
function cardFrontendMissesEvent(live, event) {
  if (live.kind === 'library' || !live.owner) return false;
  var seq = Number(live.owner.messageSeq),
    session = cardFrontendOwnedSession(live),
    isOwn = function (message) {
      return !!message && Number(message.seq) === seq;
    };
  if (_pendingSwipe && _pendingSwipe.session === session && isOwn(_pendingSwipe.message)) return true;
  return (
    [
      CARD_FRONTEND_TAVERN_EVENT_VALUES.USER_MESSAGE_RENDERED,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.CHARACTER_MESSAGE_RENDERED,
    ].includes(event.key) &&
    !!session &&
    isOwn(session.msgs[event.args[0]])
  );
}
// ---- dry-run listeners (ST Generate(..., dryRun)) ----
// The Prompt Manager preview announces generation events with dryRun=true. While a listener handles one, the host
// keeps its data and screen as they are: writes through the host API are dropped, model calls, STScript and network
// requests answer with a placeholder, toasts stay hidden. What the script does itself under the dryRun flag is its
// own business, as in ST. The guard lasts until the listener's own promise settles or the preview ends (its signal
// aborts), whichever comes first; a generation cancels a running preview before it announces anything (62).
var _cardFrontendDryRuns = new Map(),
  CARD_FRONTEND_DRY_RUN_READS = new Set([
    'facadeValue',
    'mvuCall',
    'loadWorldInfo',
    'retrieveDisplayedMessage',
    'formatAsDisplayedMessage',
    'formatAsTavernRegexedString',
    'substitudeMacros',
    'applyMacroLikes',
    'eventRegister',
    'eventRemove',
    'eventClearEvent',
    'eventClearListener',
    'eventClearAll',
  ]);
function cardFrontendDryRun(live, notes, callback, signal) {
  var entry = _cardFrontendDryRuns.get(live) || { depth: 0, notes: notes };
  entry.depth++;
  if (notes) {
    entry.notes = notes;
    generationPromptNoteScriptRan(notes);
  }
  _cardFrontendDryRuns.set(live, entry);
  var released = false,
    release = function () {
      if (released) return;
      released = true;
      if (signal) signal.removeEventListener('abort', release);
      if (--entry.depth <= 0 && _cardFrontendDryRuns.get(live) === entry) _cardFrontendDryRuns.delete(live);
    },
    result;
  if (signal) signal.addEventListener('abort', release, { once: true });
  try {
    result = callback();
  } catch (error) {
    release();
    throw error;
  }
  Promise.resolve(result).then(release, release);
  return result;
}
function cardFrontendDryRunNote(entry, text) {
  if (entry.notes && !entry.notes.includes(text)) entry.notes.push(text);
  return text;
}
// The replacement for a host call made during a dry run, or null when the call only reads and goes ahead.
function cardFrontendDryRunCall(live, name, args) {
  var entry = _cardFrontendDryRuns.get(live);
  if (!entry) return null;
  if (name === 'generate' || name === 'generateRaw' || (name === 'facadeAction' && args && args.name === 'generate'))
    return { value: Promise.resolve(cardFrontendDryRunNote(entry, '[预览未执行：卡片脚本模型调用]')) };
  if (name === 'triggerSlash')
    return { value: Promise.resolve(cardFrontendDryRunNote(entry, '[预览未执行：卡片脚本 STScript]')) };
  if (name === 'executeSlash')
    return {
      value: Promise.resolve({ interrupt: true, pipe: cardFrontendDryRunNote(entry, '[预览未执行：卡片脚本 STScript]') }),
    };
  if (name === 'getModelList') {
    cardFrontendDryRunNote(entry, '[预览未执行：卡片脚本联网请求]');
    return { value: Promise.resolve([]) };
  }
  if (
    CARD_FRONTEND_DRY_RUN_READS.has(name) ||
    (/^(?:get|is|has)[A-Z]/.test(name) && !/^getOrCreate/.test(name)) ||
    (name === 'facadeVariable' && args && (args.op === 'get' || args.op === 'has'))
  )
    return null;
  cardFrontendDryRunNote(entry, '卡片脚本在预览中发起的写入已丢弃，发送时照常写入。');
  return { value: undefined };
}
function cardFrontendInDryRun(live) {
  return _cardFrontendDryRuns.has(live);
}
async function cardFrontendAwaitEvent(live, callback, options) {
  var source = options.stscriptRun && options.stscriptRun.abort,
    parentSignal = options.signal,
    controller = source ? new AbortController() : null,
    forwardAbort = function () {
      controller.abort();
    };
  if (controller) {
    if (source.signal.aborted || (parentSignal && parentSignal.aborted)) controller.abort();
    source.onAbort(forwardAbort);
    if (parentSignal) parentSignal.addEventListener('abort', forwardAbort, { once: true });
    options = Object.assign({}, options, { signal: controller.signal });
  }
  var signal = options.signal,
    cancel = function () {
      if (!source) cardFrontendCancelEventOwner(live);
    };
  try {
    if (signal && signal.aborted) throw cardFrontendAbortError(options.label);
    if (signal) signal.addEventListener('abort', cancel, { once: true });
    return await cardFrontendAwaitWithTimeout(
      callback(signal, options.eventCancel || (controller && forwardAbort)),
      options
    );
  } finally {
    if (signal) signal.removeEventListener('abort', cancel);
    if (source) source.offAbort(forwardAbort);
    if (controller && parentSignal) parentSignal.removeEventListener('abort', forwardAbort);
  }
}
// The answer of a listener. Nothing goes on in a page once it has been taken down, so one that was still at work then
// would never answer; it is taken as done.
function cardFrontendEventAnswer(live, run) {
  var library = live.kind === 'library',
    waiting = (live.eventsWaiting = live.eventsWaiting || new Set());
  if (library) live.eventRuns++;
  return new Promise(function (resolve, reject) {
    var ended = function () {
      waiting.delete(resolve);
      if (library) live.eventRuns--;
    };
    waiting.add(resolve);
    run.then(ended, ended);
    run.then(resolve, reject);
  });
}
async function cardFrontendInvokeEventListener(row, args, options) {
  var run = options.stscriptRun,
    frame = row.live && row.live.frame && row.live.frame.contentWindow,
    invoke = frame && frame.__yeyuInvokeEventListener;
  if (!run || typeof invoke !== 'function')
    return cardFrontendRunFor(row.live, function () {
      return row.handler.apply(null, args);
    });
  var source = 'e' + ++_cardFrontendEventRunSeq,
    signal = options.signal;
  if (signal.aborted) throw cardFrontendAbortError('事件监听器');
  _cardFrontendEventRuns.set(source, { live: row.live, run: run, signal: signal, cancel: options.eventCancel });
  var release = function () {
    _cardFrontendEventRuns.delete(source);
  };
  signal.addEventListener('abort', release, { once: true });
  try {
    return await cardFrontendRunFor(row.live, function () {
      return invoke(row.handler, args, source, true, signal);
    });
  } finally {
    signal.removeEventListener('abort', release);
    release();
  }
}
// A card announcing one of these itself asks for the redraw, so it is not limited to changed messages.
function cardFrontendRebuildForEvent(event, force) {
  if (
    [
      CARD_FRONTEND_TAVERN_EVENT_VALUES.USER_MESSAGE_RENDERED,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.CHARACTER_MESSAGE_RENDERED,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_UPDATED,
      CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_SWIPED,
    ].includes(event.key)
  )
    cardFrontendRebuildMessage(event.args[0], force);
}
// The one event SillyTavern itself acts on when a script emits it.
function cardFrontendHandleOwnEvent(event) {
  if (event.key === CARD_FRONTEND_TAVERN_EVENT_VALUES.WORLDINFO_FORCE_ACTIVATE) worldBookForceActivate(event.args[0]);
  // A script has put a global in place after the chat was announced. Frontends that keep looking get to it first.
  if (/^global_.+_initialized$/.test(event.key) && cardScriptLibraryReady())
    setTimeout(cardFrontendRebuildMissed, CARD_FRONTEND_LOOK_MS);
}
// An event about `options.session` is not for the scripts of another chat that has been opened since.
function cardFrontendEventElsewhere(options) {
  if (!options.session) return false;
  var char = getChar();
  return !char || getActiveSession(char.id) !== options.session;
}
async function cardFrontendDispatchEvent(name, args, options) {
  options = options || {};
  if (options.stscriptRun && !options.signal)
    return stscriptWithRequestController({ _abortController: options.stscriptRun.abort }, function (controller) {
      return cardFrontendDispatchEvent(name, args, Object.assign({}, options, { signal: controller.signal }));
    });
  var normalized = !isRisuCharacter(getChar()) && cardFrontendEventArguments(name, args);
  if (!normalized || cardFrontendEventElsewhere(options)) return Array.isArray(args) ? args : [];
  cardFrontendHandleOwnEvent(normalized);
  if (options.dryRun !== true) cardFrontendRebuildForEvent(normalized, options.rebuildFrames);
  var away = cardScriptLibraryInChat() ? null : _cardScriptLibraryLive;
  var rows = _cardFrontendEventListeners.filter(function (row) {
    return (
      row.name === normalized.key &&
      row.live !== away &&
      (options.opening !== row.live || (!row.opened && row.late === !!options.late)) &&
      (!options.owners || options.owners.has(row.live)) &&
      !cardFrontendMissesEvent(row.live, normalized)
    );
  });
  // The library may be in another chat by the time an earlier listener is done.
  var library = _cardScriptLibraryLive,
    owner = library && library.owner;
  // A dry run leaves the listeners as registered and their owners running: a cancelled preview only stops waiting.
  var dryRun = options.dryRun === true,
    reported = false,
    deadline = options.totalTimeoutMs == null ? Infinity : Date.now() + Number(options.totalTimeoutMs);
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (options.signal && options.signal.aborted) throw cardFrontendAbortError('事件 ' + normalized.key);
    if (Date.now() >= deadline || cardFrontendEventElsewhere(options)) break;
    if (row.live === library && (library.owner !== owner || !cardScriptLibraryInChat())) continue;
    if (options.opening === row.live) row.opened = true;
    if (row.once && !dryRun) cardFrontendRemoveEvent(row.live, row.name, row.handler);
    // An earlier listener may take its time, so MVU hears of it no earlier than this.
    if (row.live === library && !dryRun && row.name === CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_RECEIVED)
      library.receivedAt = Date.now();
    var handle = function (signal, cancel) {
        return cardFrontendEventAnswer(
          row.live,
          cardFrontendInvokeEventListener(
            row,
            normalized.args,
            signal ? Object.assign({}, options, { signal: signal, eventCancel: cancel }) : options
          )
        );
      },
      waitOptions = {
        signal: options.signal,
        stscriptRun: options.stscriptRun,
        eventCancel: options.eventCancel,
        timeoutMs: Math.min(options.timeoutMs == null ? Infinity : Number(options.timeoutMs), deadline - Date.now()),
        label: '事件 ' + normalized.key + ' 监听器',
      };
    try {
      if (dryRun)
        await cardFrontendAwaitWithTimeout(
          cardFrontendDryRun(row.live, options.previewNotes, handle, options.signal),
          waitOptions
        );
      else await cardFrontendAwaitEvent(row.live, handle, waitOptions);
    } catch (error) {
      if (
        (options.signal && options.signal.aborted) ||
        (options.stscriptRun && options.stscriptRun.abort.signal.aborted)
      ) {
        if (!dryRun && !options.stscriptRun) cardFrontendCancelEventOwner(row.live);
        throw error;
      }
      if (dryRun) {
        console.error(error);
        if (options.previewNotes)
          cardFrontendDryRunNote(
            { notes: options.previewNotes },
            '卡片脚本处理预览事件 ' + normalized.key + ' 出错：' + String((error && error.message) || error)
          );
        continue;
      }
      cardFrontendReportEventError(row.live, error, normalized.key, !reported);
      reported = true;
    }
  }
  return normalized.args;
}
function cardFrontendDispatchSyncEvent(name, args, options) {
  options = options || {};
  var normalized = !isRisuCharacter(getChar()) && cardFrontendEventArguments(name, args);
  if (!normalized) return;
  cardFrontendHandleOwnEvent(normalized);
  cardFrontendRebuildForEvent(normalized, options.rebuildFrames);
  var away = cardScriptLibraryInChat() ? null : _cardScriptLibraryLive;
  var rows = _cardFrontendEventListeners.filter(function (row) {
    return row.name === normalized.key && row.live !== away && !cardFrontendMissesEvent(row.live, normalized);
  });
  rows.forEach(function (row) {
    if (options.signal && options.signal.aborted) throw cardFrontendAbortError('事件 ' + normalized.key);
    if (row.once) cardFrontendRemoveEvent(row.live, row.name, row.handler);
    try {
      if (options.stscriptRun) {
        // Sync emission starts every listener immediately; their continuations still belong to
        // the emitting chain and lose their host identity if that chain is stopped.
        cardFrontendAwaitEvent(
          row.live,
          function (signal, cancel) {
            return cardFrontendInvokeEventListener(
              row,
              normalized.args,
              Object.assign({}, options, { signal: signal, eventCancel: cancel })
            );
          },
          { signal: options.signal, stscriptRun: options.stscriptRun, label: '事件 ' + normalized.key + ' 监听器' }
        ).catch(function (error) {
          if (!(options.signal && options.signal.aborted) && !options.stscriptRun.abort.signal.aborted)
            cardFrontendReportEventError(row.live, error, normalized.key);
        });
        return;
      }
      cardFrontendRunFor(row.live, function () {
        row.handler.apply(null, normalized.args);
      });
    } catch (error) {
      cardFrontendReportEventError(row.live, error, normalized.key);
    }
  });
}
function cardFrontendRegisterMacroLike(live, regex, replace) {
  var isRegex = regex instanceof RegExp || Object.prototype.toString.call(regex) === '[object RegExp]';
  if (!isRegex || typeof replace !== 'function') throw new Error('registerMacroLike 需要 RegExp 和替换函数');
  if (
    _cardFrontendMacroLikes.some(function (row) {
      return row.regex.source === regex.source;
    })
  )
    return false;
  _cardFrontendMacroLikes.push({ live: live, regex: regex, replace: replace });
  return true;
}
function cardFrontendUnregisterMacroLike(regex) {
  var source = regex && typeof regex.source === 'string' ? regex.source : String(regex || ''),
    index = _cardFrontendMacroLikes.findIndex(function (row) {
      return row.regex.source === source;
    });
  if (index < 0) return false;
  _cardFrontendMacroLikes.splice(index, 1);
  return true;
}
function cardFrontendApplyMacroLikes(value, context) {
  var text = String(value == null ? '' : value);
  if (isRisuCharacter(getChar())) return text;
  _cardFrontendMacroLikes.slice().forEach(function (row) {
    text = text.replace(row.regex, function () {
      var args = Array.from(arguments);
      return row.replace.apply(null, [context && typeof context === 'object' ? context : {}].concat(args));
    });
  });
  return text;
}
function cardFrontendChatPage(char, session) {
  return String((char && char.id) || '') + '|' + String((session && session.id) || '');
}
// ST puts a new chat's greeting in when the chat is first opened and then announces CHAT_CREATED. The
// entries that start a conversation with its greeting mark it here, before the render that opens it.
function markCardFrontendChatCreated(char, session) {
  _cardFrontendCreatedPage = cardFrontendChatPage(char, session);
}
// A chat opens as in ST getChatResult: CHAT_CHANGED, CHAT_CREATED for a chat just started with its
// greeting, then, while that greeting is the only message, MESSAGE_RECEIVED and
// CHARACTER_MESSAGE_RENDERED for it as 'first_message', and CHAT_LOADED last.
function cardFrontendChatOpenedEvents(char, session) {
  var events = [
      { name: CARD_FRONTEND_TAVERN_EVENT_VALUES.CHAT_CHANGED, args: [String((session && session.id) || '')] },
    ],
    rows = session && Array.isArray(session.msgs) ? session.msgs : [];
  if (session && _cardFrontendCreatedPage === cardFrontendChatPage(char, session))
    events.push({ name: CARD_FRONTEND_TAVERN_EVENT_VALUES.CHAT_CREATED, args: [] });
  if (rows.length === 1 && rows[0] && rows[0].opening === true) events = events.concat(cardFrontendFirstMessageEvents());
  return events.concat({
    name: CARD_FRONTEND_TAVERN_EVENT_VALUES.CHAT_LOADED,
    args: [{ detail: { id: D.characters.indexOf(char), character: hostEntityRawCharacter(char) } }],
  });
}
function cardFrontendFirstMessageEvents() {
  return [
    { name: CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_RECEIVED, args: [0, 'first_message'] },
    { name: CARD_FRONTEND_TAVERN_EVENT_VALUES.CHARACTER_MESSAGE_RENDERED, args: [0, 'first_message'] },
  ];
}
function cardFrontendListeningOwners() {
  return new Set(
    _cardFrontendEventListeners.map(function (row) {
      return row.live;
    })
  );
}
// ST awaits each event of such a sequence before the next. The sequence goes to the frames listening
// when it starts, and its first event reaches them at once; a library or frame that loads meanwhile
// hears it from its own catch-up instead (the library's pending replay, a frame's own render).
// Nothing waits on the returned promise before painting.
function cardFrontendEmitInOrder(events, owners) {
  var listening = owners || cardFrontendListeningOwners(),
    char = getChar(),
    options = { owners: listening, session: char && getActiveSession(char.id) };
  function emit(event) {
    return Promise.resolve(cardFrontendDispatchEvent(event.name, event.args, options)).catch(function (error) {
      cardFrontendReportEventError(null, error, event.name);
    });
  }
  return events.slice(1).reduce(
    function (previous, event) {
      return previous.then(function () {
        return emit(event);
      });
    },
    events.length ? emit(events[0]) : Promise.resolve()
  );
}
// Announces a greeting that a character write put into the open chat (an empty chat took one, or a card script
// rewrote an unedited one) in the order of ST's createOrEditCharacter: MESSAGE_RECEIVED before the chat is
// redrawn, CHARACTER_MESSAGE_RENDERED after it.
function cardFrontendRedrawGreeting(redraw) {
  var owners = cardFrontendListeningOwners(),
    events = cardFrontendFirstMessageEvents(),
    char = getChar(),
    session = char && getActiveSession(char.id),
    received = cardFrontendEmitInOrder(events.slice(0, 1), owners);
  redraw();
  return received.then(function () {
    if (!cardFrontendEventElsewhere({ session: session })) return cardFrontendEmitInOrder(events.slice(1), owners);
  });
}
// Main-chat STREAM_TOKEN_RECEIVED carries the text accumulated so far, as in ST. Chunks are coalesced
// and the next dispatch starts only after the previous listeners returned, so a slow card listener
// never holds up reading or painting the stream. finish sends the last streamed text without waiting
// for the interval and resolves once no dispatch is running any more: ST awaits every chunk before it
// saves the reply, so MESSAGE_RECEIVED waits for it. A reply that arrived as one JSON body sends nothing.
function cardFrontendStreamTokenRelay(intervalMs) {
  var mergePiece = null,
    pendingPiece = null,
    pendingBoundary = null,
    latest = null,
    sent = '',
    busy = false,
    closed = false,
    timer = 0,
    lastAt = 0,
    delivered = null,
    resolveDelivered = null;
  function settle() {
    if (resolveDelivered && !busy) resolveDelivered();
  }
  function clearTimer() {
    clearTimeout(timer);
    timer = 0;
  }
  function send() {
    timer = 0;
    if (closed || busy) return;
    var text = pendingBoundary;
    if (text !== null) pendingBoundary = null;
    else {
      if (latest === null) return;
      text = mergePiece ? mergePiece(latest) : latest;
      latest = null;
    }
    if (text === sent) {
      schedule();
      return;
    }
    busy = true;
    sent = text;
    lastAt = Date.now();
    Promise.resolve(cardFrontendDispatchEvent(CARD_FRONTEND_TAVERN_EVENT_VALUES.STREAM_TOKEN_RECEIVED, [sent]))
      .catch(function (error) {
        cardFrontendReportEventError(null, error, CARD_FRONTEND_TAVERN_EVENT_VALUES.STREAM_TOKEN_RECEIVED);
      })
      .then(function () {
        busy = false;
        schedule();
        settle();
      });
  }
  function schedule() {
    if (closed || busy || timer || (pendingBoundary === null && latest === null)) return;
    if (delivered) send();
    else timer = setTimeout(send, Math.max(0, lastAt + intervalMs - Date.now()));
  }
  return {
    continueFrom: function (base, join = (left, right) => left + right) {
      base = String(base ?? '');
      mergePiece = (piece) => join(base, piece);
      pendingBoundary = latest;
      latest = null;
    },
    discardSegment: function () {
      pendingPiece = null;
      latest = null;
      if (pendingBoundary === null) clearTimer();
    },
    push: function (text) {
      text = String(text ?? '');
      if (mergePiece) {
        // The next SSE frame can reject the preceding text. Keep the newest snapshot
        // retractable even if the dispatch timer fires before that frame arrives.
        var previous = pendingPiece;
        pendingPiece = text;
        if (previous === null) return;
        latest = previous;
      } else latest = text;
      schedule();
    },
    finish: function () {
      if (pendingPiece !== null) {
        latest = pendingPiece;
        pendingPiece = null;
      }
      clearTimer();
      delivered =
        delivered ||
        new Promise(function (resolve) {
          resolveDelivered = resolve;
        });
      schedule();
      settle();
      return delivered;
    },
    close: function () {
      closed = true;
      clearTimer();
    },
  };
}
function cardFrontendEventListened(name) {
  return _cardFrontendEventListeners.some(function (row) {
    return row.name === name;
  });
}
function cardFrontendAwaitBroadcastEvent(name, args, options) {
  return cardFrontendDispatchEvent(name, args, options);
}
function cardFrontendBroadcastEvent(name, args) {
  var key = cardFrontendEventName(name),
    count = _cardFrontendEventListeners.filter(function (row) {
      return row.name === key;
    }).length;
  Promise.resolve(cardFrontendDispatchEvent(key, args)).catch(function (error) {
    cardFrontendReportEventError(null, error, key);
  });
  return count;
}

// ---- same-origin direct runtime ----
function cardFrontendSend(live, type, payload) {
  if (!live || isRisuCharacter(cardFrontendCharacter(live)) || !live.frame || !live.frame.contentWindow) return false;
  try {
    var deliver = live.frame.contentWindow.__yeyuHostDeliver;
    if (typeof deliver !== 'function') return false;
    deliver(type, payload);
    return true;
  } catch {
    return false;
  }
}
var CardFrontendGenerationCycle = {
  stop: function (live) {
    if (!live) return false;
    live.generationCycleStopped = true;
    return true;
  },
  resume: function () {
    _cardFrontendLive.forEach(function (live) {
      delete live.generationCycleStopped;
    });
    if (_cardScriptLibraryLive) delete _cardScriptLibraryLive.generationCycleStopped;
  },
  stopped: function (live) {
    return !!(live && live.generationCycleStopped);
  },
  stopFromToast: function (live, action) {
    if (!live || !action) return false;
    var label = String(action.textContent || '').trim();
    if (!/^(?:终止|停止|取消|中止)$/.test(label)) return false;
    return stopCardFrontendGenerationsForLive(live, false) === true;
  },
};
function cardFrontendCharacter(live) {
  var id = String((live && live.charId) || '');
  if (!D || !Array.isArray(D.characters)) return null;
  return (
    D.characters.find(function (row) {
      return row && String(row.id || '') === id;
    }) || null
  );
}
// chat[].variables shows each candidate's own data, so what a script changed there goes back to that candidate. The
// script works on the copy it was last sent: a candidate the host has written to or replaced since keeps the host's.
var _cardFrontendSentVariables = new WeakMap();
function cardFrontendVariableMarks(message) {
  var candidates = hostWriteMessageCandidates(message, null, false);
  return (Array.isArray(message.swipes) ? message.swipes : ['']).map(function (text, index) {
    var candidate = objectRecord(candidates[index]) || {};
    return [text, candidate.state, candidate.variables];
  });
}
function cardFrontendNoteSentVariables(message) {
  _cardFrontendSentVariables.set(message, cardFrontendVariableMarks(message));
}
function cardFrontendSaveRowVariables(char, message, source, journal) {
  var sent = _cardFrontendSentVariables.get(message) || [],
    changed = false;
  cardFrontendVariableMarks(message).forEach(function (mark, index) {
    var next = Array.isArray(source.variables) ? objectRecord(source.variables[index]) : null,
      known = sent[index];
    if (
      !next ||
      !known ||
      mark.some(function (value, at) {
        return value !== known[at];
      }) ||
      JSON.stringify(next) === JSON.stringify(hostWriteMessageDataView(message, index, char))
    )
      return;
    journal.capture(message, ['yeyuMvu'], true);
    hostWriteSetMessageData(message, index, next, char);
    changed = true;
  });
  if (changed) cardFrontendNoteSentVariables(message);
}
async function cardFrontendSaveSillyTavernChat(live, args) {
  if (!live || live.kind !== 'library') throw new Error('SillyTavern.saveChat 只提供给常驻脚本库');
  var char = cardFrontendCharacter(live),
    session = cardFrontendOwnedSession(live),
    incoming = Array.isArray(args && args.chat) ? args.chat : null;
  if (!char || !session || !incoming || incoming.length !== session.msgs.length)
    throw new Error('对话已变化，本次脚本消息字段未保存');
  var journal = createMutationJournal();
  try {
    session.msgs.forEach(function (message, index) {
      var source = objectRecord(incoming[index]);
      if (!source || cardFrontendWholeNumber(source.__yeyu_seq) !== cardFrontendWholeNumber(message.seq))
        throw new Error('消息身份已变化');
      if (messageSwipeHeld(session, message)) return;
      journal.capture(
        message,
        Array.from(new Set(Object.keys(message).concat(Object.keys(source)))).filter(cardFrontendScriptOwnedKey),
        true
      );
      var previousExtra = message.extra;
      Object.keys(message)
        .filter(cardFrontendScriptOwnedKey)
        .forEach(function (key) {
          delete message[key];
        });
      Object.keys(source)
        .filter(cardFrontendScriptOwnedKey)
        .forEach(function (key) {
          message[key] = cardFrontendCopy(source[key]);
        });
      // chat[] 视图里投影进 extra.media 的夜欲图片不随 saveChat 写回。
      if (objectRecord(message.extra)) hostWriteWithoutImageMedia(message.extra, previousExtra);
      cardFrontendSaveRowVariables(char, message, source, journal);
    });
    journal.seal();
    await refreshMvuAfterMutation(char, session, { mutation: journal });
    await saveData('sessions', { urgent: true });
  } catch (error) {
    journal.rollback();
    session.msgs.forEach(cardFrontendNoteSentVariables);
    clearMvuSessionRuntime(char.id, session.id);
    throw new Error('脚本消息字段保存失败，原对话已恢复：' + String((error && error.message) || error));
  }
  refreshCardScriptLibraryContext(char, session);
  return true;
}
function cardFrontendSelectOpeningMessage(live, args) {
  var session = cardFrontendRequireCurrent(live).session,
    index = hostWriteScriptMessageIndex(session, args && args.messageId, true),
    message = index == null ? null : session.msgs[index],
    option = (args && args.option) || {},
    target = Math.floor(Number(option.swipe_id)),
    swipes = message && Array.isArray(message.swipes) ? message.swipes : [];
  if (
    !message ||
    message.opening !== true ||
    target < 0 ||
    target >= swipes.length ||
    String((args && args.message) || '') !== String(swipes[target] || '')
  )
    throw new Error('setChatMessage 只允许选择第一条开场消息的既有候选');
  var active = cardFrontendWholeNumber(message.swipeId == null ? message.openingIndex : message.swipeId);
  if (active === target) return true;
  return Promise.resolve(
    switchOpeningGreeting(index, target - active, { targetIndex: target, hostFacade: true, live: live })
  ).then(function (ok) {
    if (!ok) throw new Error('开场白候选没有切换');
    return true;
  });
}
function cardFrontendSubstitudeMacros(char, session, value, messageId) {
  if (typeof replaceCharacterMacros !== 'function') return String(value == null ? '' : value);
  var persona = typeof getActivePersona === 'function' ? getActivePersona(char && char.id) : null,
    state =
      typeof bindCharacterMacroSession === 'function'
        ? bindCharacterMacroSession(createCharacterMacroState(), session, { commit: false })
        : createCharacterMacroState();
  state.messages = session && Array.isArray(session.msgs) ? session.msgs : [];
  state.messageId = Math.max(0, state.messages.length - 1);
  state.helperMessageId = messageId;
  state.lastMessageId = state.messageId;
  state.input = typeof $ === 'function' && $('send_textarea') ? $('send_textarea').value : '';
  return replaceCharacterMacros(
    String(value == null ? '' : value),
    char,
    String((persona && persona.name) || '用户'),
    state
  );
}
function cardFrontendEventSourceOptions(live, source) {
  source = String(source || '');
  if (!source) return {};
  var event = _cardFrontendEventRuns.get(source);
  // A listener can outlive a synchronous emitter's completed run. That completion releases
  // nesting authority, while its source and cancellation remain valid until the listener ends.
  if (
    !event ||
    event.live !== live ||
    (event.run !== _qrTop && event.run.state !== 'completed') ||
    event.run.abort.signal.aborted ||
    event.signal.aborted
  )
    throw cardFrontendAbortError('事件调用');
  return { stscriptRun: event.run, signal: event.signal, eventCancel: event.cancel };
}
async function cardFrontendRunSlash(live, args, context) {
  var event = cardFrontendEventSourceOptions(live, args && args.eventSource);
  if (live.kind === 'library') live.commands++;
  try {
    return await executeStscriptFromCardFrontend(
      String(args && args.command != null ? args.command : ''),
      live.owner,
      event,
      args && args.how
    );
  } finally {
    // A library's chat may have changed under the command, whichever way it ends.
    if (live.kind === 'library') {
      live.commands--;
      refreshCardScriptLibraryContext(context.char, context.session);
    }
  }
}
// The host calls the bridge answers itself once the dry-run guard, the ownership check and the shared host
// write contract (74) have had their turn. `context` is the owner's { char, session }. Handlers answer
// synchronously wherever the call is synchronous: the frame's requestSync reads the value directly.
var CARD_FRONTEND_CALLS = {
  saveSettings: (live, args) => cardFrontendPersistExtensionSettings(live, args && args.extensionSettings, true),
  saveChat: (live, args) => cardFrontendSaveSillyTavernChat(live, args),
  setChatMessage: (live, args) => cardFrontendSelectOpeningMessage(live, args),
  requestFullscreen: (live) => openCardFrontendFullscreen(live.key, 'desktop'),
  exitFullscreen: (live) => {
    cardFrontendCloseFullscreen(live);
    return true;
  },
  eventRegister: (live, args) =>
    cardFrontendRegisterEvent(live, args && args.name, args && args.handler, args && args.once, args && args.position),
  eventRemove: (live, args) => cardFrontendRemoveEvent(live, args && args.name, args && args.handler),
  eventClearEvent: (live, args) => cardFrontendClearEvent(live, args && args.name),
  eventClearListener: (live, args) => cardFrontendClearListener(live, args && args.handler),
  eventClearAll: (live) => {
    _cardFrontendEventListeners = _cardFrontendEventListeners.filter(function (row) {
      return row.live !== live;
    });
    hostChangesUnwatch();
  },
  clearOwnerRegistrations: (live) => cardFrontendClearOwnerRegistrations(live),
  eventEmit: (live, args) =>
    cardFrontendAwaitBroadcastEvent(
      args && args.name,
      args && args.args,
      Object.assign(cardFrontendEventSourceOptions(live, args && args.eventSource), { rebuildFrames: true })
    ).then(function () {}),
  eventEmitAndWait: (live, args) =>
    cardFrontendDispatchSyncEvent(
      args && args.name,
      args && args.args,
      Object.assign(cardFrontendEventSourceOptions(live, args && args.eventSource), { rebuildFrames: true })
    ),
  substitudeMacros: (live, args, context) =>
    cardFrontendSubstitudeMacros(context.char, context.session, args && args.value, args && args.messageId),
  registerMacroLike: (live, args) => cardFrontendRegisterMacroLike(live, args && args.regex, args && args.replace),
  unregisterMacroLike: (live, args) => cardFrontendUnregisterMacroLike(args && args.regex),
  applyMacroLikes: (live, args) => cardFrontendApplyMacroLikes(args && args.value, args && args.context),
  playAudio: (live, args) => playAudio.apply(window, cardFrontendAudioValues(args)),
  pauseAudio: (live, args) => pauseAudio.apply(window, cardFrontendAudioValues(args)),
  getAudioList: (live, args) => getAudioList.apply(window, cardFrontendAudioValues(args)),
  replaceAudioList: (live, args) => replaceAudioList.apply(window, cardFrontendAudioValues(args)),
  appendAudioList: (live, args) => appendAudioList.apply(window, cardFrontendAudioValues(args)),
  getAudioSettings: (live, args) => getAudioSettings.apply(window, cardFrontendAudioValues(args)),
  setAudioSettings: (live, args) => setAudioSettings.apply(window, cardFrontendAudioValues(args)),
  getCurrentAudio: (live, args) => getCurrentAudio.apply(window, cardFrontendAudioValues(args)),
  setAudioPlaying: (live, args) => tavernAudioSetPlaying.apply(window, cardFrontendAudioValues(args)),
  triggerSlash: (live, args, context) =>
    cardFrontendRunSlash(live, args, context).then(function (value) {
      return String(value == null ? '' : value);
    }),
  executeSlash: (live, args, context) => cardFrontendRunSlash(live, args, context),
  stopGeneration: (live) => {
    var intercepted = cardScriptSendInterceptCancel(live);
    // As in SillyTavern the reply being received stops too; one already received is saved all the same.
    if (!intercepted && generationTarget && _generationState !== 'committing') {
      stopGeneration();
      return true;
    }
    announceGenerationStopped();
    return intercepted || cancelCardFrontendGeneration(live) === true;
  },
  stopGenerationById: (live, args) => stopCardFrontendGenerationById(args && args.generationId),
  stopAllGeneration: () => stopAllCardFrontendGenerations(),
  getModelList: (live, args) => cardFrontendGetModelList(args && args.config),
  getProxyPresetNames: () => cardFrontendGetProxyPresetNames(),
  deleteLastMessage: (live) => cardScriptSendInterceptDelete(live),
  generate: (live, args) => executeCardFrontendGeneration(args && args.config, live, false),
  generateRaw: (live, args) => executeCardFrontendGeneration(args && args.config, live, true),
  loadWorldInfo: (live, args) => {
    var name = String((args && args.name) || '');
    if (live.kind === 'library' && cardFrontendAllowedLorebookNames(live).indexOf(name) < 0)
      throw new Error('常驻脚本库只能读取当前启用的全局世界书或角色绑定世界书');
    var category = cardFrontendWorldbookCategory(args && args.name);
    if (!category) throw new Error("未能找到世界书 '" + name + "'");
    return cardFrontendSillyTavernWorldInfo(category);
  },
};
function cardFrontendAudioValues(args) {
  return Array.isArray(args && args.values) ? args.values : [];
}
function cardFrontendCall(live, name, args) {
  var dryRun = cardFrontendDryRunCall(live, name, args);
  if (dryRun) return dryRun.value;
  var context = cardFrontendRequireCurrent(live),
    hostWrite = cardFrontendHostWriteCall(live, name, args);
  if (hostWrite && hostWrite.handled === true) return hostWrite.value;
  if (!Object.prototype.hasOwnProperty.call(CARD_FRONTEND_CALLS, name))
    throw new Error('夜欲卡片前端桥本期没有实现 ' + String(name));
  return CARD_FRONTEND_CALLS[name](live, args, context);
}
function cardFrontendToastKey(live, id) {
  return String((live && live.token) || '') + '|' + String(id || '');
}
function cardFrontendToastNumber(value, fallback) {
  var number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}
function cardFrontendToastReleaseMedia(root) {
  if (!root || !root.querySelectorAll) return;
  Array.from(root.querySelectorAll('img,audio,video,source')).forEach(function (media) {
    if ((media.tagName === 'AUDIO' || media.tagName === 'VIDEO') && typeof media.pause === 'function') {
      try {
        media.pause();
      } catch {
        // The media element rejects this in its current state; nothing more to do.
      }
    }
    media.removeAttribute('src');
    media.removeAttribute('srcset');
    media.removeAttribute('poster');
    if ((media.tagName === 'AUDIO' || media.tagName === 'VIDEO') && typeof media.load === 'function') {
      try {
        media.load();
      } catch {
        // The media element rejects this in its current state; nothing more to do.
      }
    }
  });
}
function cardFrontendToastFinish(record) {
  if (!record || record.closed) return false;
  record.closed = true;
  if (record.timer) clearTimeout(record.timer);
  if (record.removeTimer) clearTimeout(record.removeTimer);
  cardFrontendToastReleaseMedia(record.node);
  record.node.classList.add('is-leaving');
  record.removeTimer = setTimeout(function () {
    if (record.node) record.node.remove();
  }, 300);
  _cardFrontendToasts.delete(record.key);
  cardFrontendToastCallback(record.options && record.options.onHidden, record.proxy, []);
  return true;
}
// A card's notification callback that throws must not break the notification; the error still surfaces.
function cardFrontendToastCallback(callback, proxy, args) {
  if (typeof callback !== 'function') return;
  try {
    callback.apply(proxy, args);
  } catch (error) {
    setTimeout(function () {
      throw error;
    }, 0);
  }
}
function cardFrontendToastSchedule(record, delay) {
  if (!record || record.closed || delay <= 0) return;
  if (record.timer) clearTimeout(record.timer);
  record.remaining = delay;
  record.startedAt = Date.now();
  record.timer = setTimeout(function () {
    cardFrontendToastFinish(record);
  }, delay);
}
function cardFrontendToastBody(message, escapeHtml) {
  var body = document.createElement('div');
  body.className = 'card-frontend-toast-message';
  if (escapeHtml === true) {
    body.textContent = message;
    return body;
  }
  var prepared = RichDisplay.prepare(message, 'toast');
  body.classList.add('yeyu-rich-content', prepared.scopeClass);
  if (prepared.hasMarkup) body.appendChild(prepared.fragment);
  else body.textContent = prepared.text;
  return body;
}
// RichDisplay promotes card inline styles to !important so host CSS cannot restyle card bodies.
// Inside a notification the app theme wins instead: background and text colours are stripped from
// the display copy (the script's own mirror keeps nothing visual anyway), layout styles stay.
function cardFrontendToastNeutralizeStyles(root) {
  if (!root || !root.querySelectorAll) return root;
  Array.from(root.querySelectorAll('[color],[bgcolor]')).forEach(function (el) {
    el.removeAttribute('color');
    el.removeAttribute('bgcolor');
  });
  Array.from(root.querySelectorAll('[style]')).forEach(function (el) {
    var style = el.style,
      doomed = [];
    for (var i = 0; i < style.length; i++) {
      var name = style[i];
      if (name.indexOf('background') === 0 || name === 'color' || name === 'text-shadow' || name === 'box-shadow')
        doomed.push(name);
    }
    doomed.forEach(function (name) {
      style.removeProperty(name);
    });
    if (!el.getAttribute('style')) el.removeAttribute('style');
  });
  return root;
}
function cardFrontendToastShow(live, payload) {
  payload = payload || {};
  var container = document.getElementById('toasts'),
    message = String(payload.message || ''),
    options = objectRecord(payload.options) || {},
    level = String(payload.level || 'info');
  if (!container) {
    toast(message, level === 'success' ? 'ok' : level === 'error' ? 'err' : 'info');
    return null;
  }
  var id = String(payload.id || ''),
    key = cardFrontendToastKey(live, id);
  if (['info', 'success', 'warning', 'error'].indexOf(level) < 0) level = 'info';
  var node = document.createElement('section'),
    content = document.createElement('div'),
    title = String(payload.title || ''),
    body = cardFrontendToastNeutralizeStyles(cardFrontendToastBody(message, options.escapeHtml === true)),
    close = null,
    progress = null,
    timeOut = cardFrontendToastNumber(options.timeOut, 2800),
    extended = cardFrontendToastNumber(options.extendedTimeOut, 0),
    record = {
      key: key,
      id: id,
      live: live,
      node: node,
      timer: null,
      removeTimer: null,
      remaining: timeOut,
      startedAt: 0,
      closed: false,
      options: options,
    };
  node.className = 'toast card-frontend-toast level-' + level;
  node.setAttribute('role', level === 'error' || level === 'warning' ? 'alert' : 'status');
  node.setAttribute('data-yeyu-toast-id', id);
  content.className = 'card-frontend-toast-content';
  if (title) {
    var heading = document.createElement('div');
    heading.className = 'card-frontend-toast-title';
    heading.textContent = title;
    content.appendChild(heading);
  }
  Array.from(body.querySelectorAll('button')).forEach(function (button) {
    button.type = 'button';
  });
  content.appendChild(body);
  node.appendChild(content);
  if (options.closeButton === true) {
    close = document.createElement('button');
    close.type = 'button';
    close.className = 'card-frontend-toast-close';
    close.setAttribute('aria-label', '关闭通知');
    close.innerHTML = uiIcon('close');
    node.appendChild(close);
  }
  if (options.progressBar === true && timeOut > 0) {
    progress = document.createElement('div');
    progress.className = 'card-frontend-toast-progress';
    progress.style.setProperty('--yeyu-toast-duration', timeOut + 'ms');
    node.appendChild(progress);
  }
  node.addEventListener('click', function (event) {
    if (close && event.target === close) {
      event.preventDefault();
      event.stopPropagation();
      cardFrontendToastFinish(record);
      return;
    }
    cardFrontendToastCallback(options.onclick, record.proxy, [event]);
    if (options.tapToDismiss === true) cardFrontendToastFinish(record);
  });
  node.addEventListener('pointerenter', function () {
    if (record.closed || !record.timer) return;
    record.remaining = Math.max(0, record.remaining - (Date.now() - record.startedAt));
    clearTimeout(record.timer);
    record.timer = null;
    node.classList.add('is-paused');
  });
  node.addEventListener('pointerleave', function () {
    if (record.closed) return;
    node.classList.remove('is-paused');
    var delay = extended > 0 ? extended : record.remaining;
    if (delay > 0) cardFrontendToastSchedule(record, delay);
  });
  if (options.newestOnTop === true && container.firstChild) container.insertBefore(node, container.firstChild);
  else container.appendChild(node);
  record.proxy = cardFrontendToastProxy(record);
  _cardFrontendToasts.set(key, record);
  if (timeOut > 0) cardFrontendToastSchedule(record, timeOut);
  cardFrontendToastCallback(options.onShown, record.proxy, []);
  return record.proxy;
}
// What toastr hands back: the jQuery-like subset of its notification element that card scripts use.
function cardFrontendToastProxy(record) {
  var node = record.node;
  return {
    0: node,
    length: 1,
    __yeyuToastId: record.id,
    find: function (selector) {
      var nodes = Array.from(node.querySelectorAll(String(selector || '')));
      nodes.on = function (name, handler) {
        var event = String(name || '').split('.')[0];
        nodes.forEach(function (item) {
          item.addEventListener(event, handler);
        });
        return nodes;
      };
      nodes.off = function () {
        return nodes;
      };
      nodes.remove = function () {
        nodes.forEach(function (item) {
          item.remove();
        });
        return nodes;
      };
      return nodes;
    },
    remove: function () {
      cardFrontendToastFinish(record);
    },
  };
}
function cardFrontendToastClear(live, id) {
  var wanted = String(id || ''),
    cleared = 0;
  Array.from(_cardFrontendToasts.values()).forEach(function (record) {
    if (record.live !== live || (wanted && record.id !== wanted)) return;
    if (cardFrontendToastFinish(record)) cleared++;
  });
  return cleared;
}
function cardFrontendClearToasts(live) {
  return cardFrontendToastClear(live, '');
}
// Seven positional parameters: the frame body's toastr calls this directly with them.
function cardFrontendDirectToast(token, source, level, message, title, options, eventSource) {
  // A script's notice about a chat that has been left is of no use in the one open now.
  if (!cardScriptLibraryInChat() && cardFrontendActiveLive(token, source) === _cardScriptLibraryLive) return null;
  var live = cardFrontendDirectLive(token, source, eventSource);
  if (cardFrontendInDryRun(live)) return null;
  return cardFrontendToastShow(live, {
    id: 't' + ++_cardFrontendSeq,
    level: level,
    message: message,
    title: title,
    options: options,
  });
}
// Resolves with the reader's answer; stays pending when the instance goes first.
function cardFrontendDirectPopup(token, source, request) {
  var live = cardFrontendDirectLive(token, source);
  if (cardFrontendInDryRun(live)) return null;
  return cardHostPopupOpen(live, request.content, request.type, request.value, request.options).promise;
}
function cardFrontendDirectToastClear(token, source, id, eventSource) {
  var live = cardFrontendLiveForToken(token, source);
  if (live) cardFrontendEventSourceOptions(live, eventSource);
  return live && cardFrontendLiveIsCurrent(live) ? cardFrontendToastClear(live, id) : 0;
}
function cardFrontendDirectNotify(token, source, type, payload, eventSource) {
  var live = cardFrontendLiveForToken(token, source),
    retiring = live && _cardFrontendRetiring.get(live.token);
  if (!live) return;
  cardFrontendEventSourceOptions(live, eventSource);
  payload = payload || {};
  type = String(type || '');
  if (type === 'shutdownComplete') {
    cardFrontendFinalizeRetire(live);
    return;
  }
  if (type === 'sillyTavernEventResult') return cardFrontendEventReceipt(live, payload, retiring);
  if (retiring) return;
  if (!cardFrontendLiveIsCurrent(live) && !(live === _cardScriptLibraryLive && CARD_SCRIPT_LIBRARY_NOTICES.has(type)))
    return false;
  if (Object.prototype.hasOwnProperty.call(CARD_FRONTEND_NOTICES, type))
    return CARD_FRONTEND_NOTICES[type](live, payload);
}
// What the library reports about itself and the settings scripts share, whichever chat is open.
var CARD_SCRIPT_LIBRARY_NOTICES = new Set([
  'libraryReady',
  'libraryRetried',
  'libraryRowSettled',
  'libraryFailed',
  'settings',
]);
// A library's answer to an awaited ST event. The event may itself switch the active conversation: its
// originating frame, captured when dispatched, owns the reply regardless of the current UI, so the eventId
// plus that frame already determine where this receipt belongs. Without a waiter it is the answer of the
// send intercept, which only a current instance may give.
function cardFrontendEventReceipt(live, payload, retiring) {
  var eventId = String(payload.eventId || ''),
    waiter = _cardScriptEventWaiters.get(eventId);
  if (waiter) {
    if (waiter.live !== live) return false;
    _cardScriptEventWaiters.delete(eventId);
    waiter.resolve(payload);
    return;
  }
  if (retiring || !cardFrontendLiveIsCurrent(live)) return false;
  cardScriptSendInterceptResult(live, payload);
}
// What a current frame reports, by type. The frame reads `false` as "not delivered", so a handler returns
// nothing unless its answer is part of the protocol.
var CARD_FRONTEND_NOTICES = {
  libraryReady: function (live, payload) {
    if (live.kind !== 'library') return;
    live.state = 'ready';
    cardScriptLibraryLoadResult(live, payload);
    if (live.readyResolve) {
      live.readyResolve(live);
      live.readyResolve = null;
    }
    // Nothing to announce while its chat is not the open one; that follows when it gets to one.
    if (!cardScriptLibraryInChat()) return;
    var context = cardFrontendRequireCurrent(live);
    refreshCardScriptLibraryContext(context.char, context.session);
    var queued = (live.sillyTavernPending || []).slice();
    live.sillyTavernPending = [];
    // One at a time, each awaited as ST awaits it, so the chat's opening events keep their order.
    queued.reduce(
      function (previous, event) {
        return previous.then(function () {
          if (live !== _cardScriptLibraryLive) return;
          return cardScriptLibrarySillyTavernEmitAsync(event.name, event.args, live).catch(function (error) {
            if (live === _cardScriptLibraryLive) cardFrontendReportEventError(live, error, event.name);
          });
        });
      },
      cardScriptLibraryOpenEvents(live, live.restarted ? live : null)
    );
  },
  libraryRetried: function (live, payload) {
    if (live.kind !== 'library' || !live.downloads || !live.downloads.busy) return;
    cardScriptLibraryLoadResult(live, payload);
    if (payload.resumed) cardScriptLibraryCatchUp(live);
  },
  libraryRowSettled: function (live) {
    if (live.kind === 'library') cardScriptLibraryCatchUp(live);
  },
  libraryFailed: function (live, payload) {
    if (live.kind !== 'library') return;
    live.state = 'failed';
    live.lastError = String(payload.message || '脚本库启动失败');
    renderCardScriptStatus(cardFrontendCharacter(live));
    toast('卡片脚本库启动失败：' + live.lastError, 'err');
  },
  height: function (live, payload) {
    var height = cardFrontendWholeNumber(payload.height);
    if (live.fullscreenActive) return;
    cardFrontendApplyHostContainerStyles(live, false);
    // A freshly remounted frame can report 0 before its document paints. That must not undo the
    // reserved box or the chat layout collapses again.
    if (height <= 0) return;
    var normal = cardFrontendApplyNormalGeometry(live, height, true),
      following = normal.layoutChanged && chatBottomFollowing();
    live.heightReady = live.drawn = true;
    cardFrontendRememberHeight(live.key, height, live.normalGeometry && live.normalGeometry.width);
    if (normal.layoutChanged && !following) cardFrontendNotifyLayout(live);
    // Whoever was waiting for this frame's height — the render that opened the chat, a generation
    // following the bottom — is placing the reading position for this round and has the last word
    // over the frame's own compensation, which was sampled before the height arrived.
    cardFrontendFlushHeightWaiters(live);
    // A live bottom follow outranks them as well. Pinning before them meant pinning again after
    // them; going last writes the newest message once and skips the write when it is already there.
    if (following) cardFrontendNotifyLayout(live);
    if (live.releaseHold) cardFrontendShowSuccessor(live);
    // Its text is back, whatever the height: a reader who was in it gets their place again.
    if (lostChatReading()) applyChatReadingAnchor(lostChatReading());
    // The frontend that was holding the start queue has laid out; the next one may begin.
    if (_cardFrontendMountingKey === live.key) cardFrontendReleaseMountGate(true);
  },
  fullscreenScroll: function (live, payload) {
    var delta = Number(payload.delta) || 0;
    if (!live.fullscreenActive || !delta) return;
    (live.canvas || live.slot).scrollTop += delta;
    cardFrontendSyncFullscreenViewport(live);
  },
  // A finger scrolls from inside the frame: the same as one on the chat itself, whose touches the host hears.
  scrollGesture: function (live, payload) {
    if (live.kind === 'library' || live.fullscreenActive) return;
    cardFrontendClearInteraction(live);
    noteChatViewportUserIntent({ type: 'touchmove', pull: Number(payload.pull) || 0 });
  },
  fullscreenContentSize: function (live, payload) {
    var contentSize = {
        width: Math.max(1, Number(payload.width) || 0),
        height: Math.max(1, Number(payload.height) || 0),
      },
      previousSize = objectRecord(live.fullscreenContentSize) || {};
    if (
      live.fullscreenActive &&
      live.fullscreenMode === 'desktop' &&
      (Math.abs(contentSize.width - (Number(previousSize.width) || 0)) >= 1 ||
        Math.abs(contentSize.height - (Number(previousSize.height) || 0)) >= 1)
    ) {
      live.fullscreenContentSize = contentSize;
      cardFrontendApplyFullscreenLayout(live, { force: true, preserve: true });
    }
  },
  fullscreenGesture: function (live, payload) {
    cardFrontendFullscreenGesture(live, payload);
  },
  error: function (live, payload) {
    if (cardFrontendIgnoresRuntimeError(payload.message)) return;
    if (live.kind !== 'library') {
      cardFrontendNote(live.node, '卡片前端报错：' + String(payload.message || ''), 'err');
      return;
    }
    var message = String(payload.message || '脚本库运行出错'),
      failedScript = String(payload.scriptId || ''),
      changed;
    if (failedScript) changed = cardScriptLibraryRecordScriptFailure(live, failedScript, payload.scriptName, message);
    else if (live.state === 'loading') {
      // Nothing has reported ready yet, so no script is known to be running and the ready promise
      // has nothing left to resolve it: a send must fail here instead of waiting for a frame that
      // never started.
      changed = live.state !== 'failed' || live.lastError !== message;
      live.state = 'failed';
      live.lastError = message;
    } else {
      // The library is demonstrably running; an error nothing can be pinned on stays a warning so
      // the scripts that are alive keep answering generation events.
      changed = live.lastError !== message;
      live.lastError = message;
    }
    renderCardScriptStatus(cardFrontendCharacter(live));
    if (changed) toast('卡片脚本运行失败：' + message, 'err');
  },
  userAction: function (live, payload) {
    live.actedAt = Date.now();
    live.pressedUntil = payload.press ? live.actedAt + CARD_FRONTEND_PRESS_HOLD_MS : 0;
    cardFrontendBeginInteraction(live);
    CardFrontendGenerationCycle.resume();
  },
  settings: function (live, payload) {
    if (cardFrontendInDryRun(live)) {
      cardFrontendDryRunCall(live, 'settings');
      return;
    }
    Promise.resolve()
      .then(function () {
        return cardFrontendPersistExtensionSettings(live, payload.extensionSettings, false);
      })
      .catch(cardFrontendSettingsSaveFailed);
  },
};
function cardFrontendToggleFullscreenMenu(button, event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  var root = button && button.closest && button.closest('.msg-more');
  if (!root) return false;
  var open = !root.classList.contains('open');
  closeMessageMore(root);
  root.classList.toggle('open', open);
  button.setAttribute('aria-expanded', open ? 'true' : 'false');
  var menu = root.querySelector('.msg-more-menu');
  if (menu) {
    menu.style.removeProperty('transform');
    if (open) {
      var rect = menu.getBoundingClientRect(),
        view = window.visualViewport,
        offset = cardFrontendMenuViewportOffset(rect, {
          left: Number(view && view.offsetLeft) || 0,
          top: Number(view && view.offsetTop) || 0,
          width: Number((view && view.width) || window.innerWidth) || 1,
          height: Number((view && view.height) || window.innerHeight) || 1,
        });
      menu.style.transform = 'translate3d(' + offset.x + 'px,' + offset.y + 'px,0)';
    }
  }
  return open;
}
function cardFrontendBind() {
  if (_cardFrontendBound) return;
  _cardFrontendBound = true;
  document.addEventListener('fullscreenchange', cardFrontendSyncFullscreen);
  document.addEventListener('webkitfullscreenchange', cardFrontendSyncFullscreen);
  document.addEventListener('visibilitychange', scheduleCardScriptDownloads);
  window.addEventListener('online', scheduleCardScriptDownloads);
  var resizeFrame = 0,
    scheduleResize = function () {
      if (resizeFrame) return;
      resizeFrame = requestAnimationFrame(function () {
        resizeFrame = 0;
        cardFrontendResizeFullscreen();
        cardFrontendScheduleFrames();
      });
    },
    inspectStyles = function (rows) {
      rows.forEach(cardFrontendInspectHostStyleMutation);
    },
    // A trusted gesture anywhere ends every frame's interaction hold and lets stopped generations resume.
    userGesture = function (event) {
      if (event.isTrusted === false) return;
      _cardFrontendLive.forEach(cardFrontendClearInteraction);
      CardFrontendGenerationCycle.resume();
    };
  // Scroll does not bubble, and the chat host is replaced when the page is rebuilt, so the capture
  // phase on the document is what reliably reports every chat scroll.
  document.addEventListener(
    'scroll',
    function (event) {
      var node = event && event.target;
      if (node && node.id === 'chat') cardFrontendNoteChatScroll();
    },
    true
  );
  if (typeof ResizeObserver === 'function') {
    _cardFrontendLayoutObserver = new ResizeObserver(scheduleResize);
    var host = cardFrontendChatHost();
    if (host) _cardFrontendLayoutObserver.observe(host);
  }
  if (typeof MutationObserver === 'function' && document.documentElement) {
    _cardFrontendHostStyleObserver = new MutationObserver(inspectStyles);
    _cardFrontendHostStyleObserver.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    _cardFrontendHostInlineStyleObserver = new MutationObserver(inspectStyles);
  }
  window.addEventListener('resize', scheduleResize);
  if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function')
    window.visualViewport.addEventListener('resize', scheduleResize);
  document.addEventListener('pointerdown', userGesture, true);
  document.addEventListener('keydown', userGesture, true);
  document.addEventListener('click', function (event) {
    var button =
      event.target && event.target.closest
        ? event.target.closest(
            '.yeyu-card-frontend-stop,.yeyu-card-frontend-reload,.yeyu-card-frontend-fullscreen-toggle,.yeyu-card-frontend-fullscreen-action'
          )
        : null;
    if (!button) return;
    if (button.classList.contains('yeyu-card-frontend-fullscreen-toggle')) {
      cardFrontendToggleFullscreenMenu(button, event);
      return;
    }
    if (button.classList.contains('yeyu-card-frontend-fullscreen-action')) {
      event.preventDefault();
      var menu = button.closest('.msg-more');
      if (menu) {
        menu.classList.remove('open');
        var toggle = menu.querySelector('.msg-more-toggle');
        if (toggle) toggle.setAttribute('aria-expanded', 'false');
      }
      closeMessageMore();
      if (button.closest('.yeyu-card-panel-bar')) cardHostPressPanel(button);
      else openCardFrontendFullscreen(button.getAttribute('data-frontend-key'), button.getAttribute('data-frontend-mode'));
      return;
    }
    if (button.closest('.yeyu-card-panel-bar')) {
      cardHostPressPanel(button);
      return;
    }
    var node = button.closest('.yeyu-card-frontend'),
      key = node && String(node.getAttribute('data-frontend-key') || '');
    if (!key) return;
    event.preventDefault();
    if (button.classList.contains('yeyu-card-frontend-stop')) {
      stopCardFrontend(key);
      toast('已停止这段卡片前端', 'ok');
      return;
    }
    resumeCardFrontend(key);
  });
}
