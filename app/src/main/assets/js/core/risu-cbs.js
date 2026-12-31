// RisuAI CBS: parser and synchronous evaluator. installYeyuRisuCBS is serialized into the Risu Workers, so
// everything it uses lives inside it; the typedefs below are for the type check only.
/** @typedef {{type: 'text', value: string, start: number, end: number, raw?: undefined}} RisuCBSTextNode */
/** @typedef {{type: 'macro', tag: string, raw: string, start: number, end: number}} RisuCBSMacroNode */
/** @typedef {{type: 'broken', tag: string, raw: string, start: number, end: number}} RisuCBSBrokenNode  A block left unclosed. */
/**
 * @typedef {Object} RisuCBSBlockNode
 * @property {'block'} type
 * @property {string} kind  One of the BLOCKS openers.
 * @property {string} tag
 * @property {RisuCBSNode[]} body
 * @property {RisuCBSNode[]} alternate  After {{:else}}; empty without one.
 * @property {string} raw
 * @property {string} bodyRaw
 * @property {string} alternateRaw
 * @property {number} start
 * @property {number} end
 * @property {number} bodyStart
 * @property {number} bodyEnd
 * @property {number} alternateStart  -1 without {{:else}}.
 * @property {number} alternateEnd
 */
/**
 * A parsed template node; offsets index the text the caller passed in.
 * @typedef {RisuCBSTextNode | RisuCBSMacroNode | RisuCBSBrokenNode | RisuCBSBlockNode} RisuCBSNode
 */
/** @typedef {{nodes: RisuCBSNode[], pos: number, stop: string, stopStart: number}} RisuCBSParseResult */
/** @typedef {{open: number, end: number, tag: string, kind: string, first: RisuCBSParseResult | null}} RisuCBSParsePending */
/**
 * One open level of the parser: the root, a block body (`allowStop` is its kind) or an {{:else}} branch (true).
 * @typedef {{nodes: RisuCBSNode[], cursor: number, textStart: number, allowStop: string | boolean, pending: RisuCBSParsePending | null}} RisuCBSParseFrame
 */
/** @typedef {'body' | 'alternate' | 'both' | 'none' | 'raw'} RisuCBSBranch */
/** @typedef {{start: number, end: number, kind: string, branch: RisuCBSBranch}} RisuCBSBranchRow */
/** @typedef {{code: string, message: string, macro: string, position: number}} RisuCBSErrorDetail */
/** @typedef {{data: string, args: string[]}} RisuCBSFunction  A {{#func}} definition. */
/** @typedef {Date | number | string} RisuCBSClock */
/**
 * What a caller hands evaluate: host values, readers and writers, and optional traces. Absent fields fall
 * back to defaults or to resolveHostMacro.
 * @typedef {Object} RisuCBSContext
 * @property {number} [_cbsDepth]  How many function calls this evaluation is inside; absent for the caller's own.
 * @property {Record<string, RisuCBSFunction>} [_cbsFunctions]
 * @property {RisuHistoryTraceRow[] | null} [outputTrace]  Filled with what each source node rendered.
 * @property {RisuCBSBranchRow[]} [branchTrace]  Filled with the branch each root block adopted.
 * @property {number} [historyEffectStart]  Variable writes before this offset are skipped.
 * @property {Record<string, string>} [tempVariables]
 * @property {(detail: RisuCBSErrorDetail) => void} [onError]
 * @property {boolean} [strict]  Errors throw instead of leaving the macro text.
 * @property {(name: string) => unknown} [getChatVar]
 * @property {(name: string, value: string) => void} [setChatVar]
 * @property {Record<string, unknown>} [chatVariables]  Used without getChatVar/setChatVar; keys may carry `$`.
 * @property {(name: string) => unknown} [getGlobalVar]
 * @property {Record<string, unknown>} [globalVariables]
 * @property {boolean} [runVar]  Allows setvar/addvar/setdefaultvar.
 * @property {boolean} [rmVar]  Skips variable writes.
 * @property {OpenRecord[]} [messages]
 * @property {number} [chatIndex]
 * @property {number} [messageCount]
 * @property {OpenRecord} [character]
 * @property {string} [characterName]
 * @property {string} [characterId]
 * @property {string} [chatId]
 * @property {string} [userName]
 * @property {number} [firstMessageIndex]
 * @property {boolean} [firstMessage]  The text is the opening message.
 * @property {string} [role]
 * @property {unknown} [triggerId]
 * @property {string} [persona]
 * @property {string} [mainPrompt]
 * @property {string} [jailbreak]
 * @property {string} [globalNote]
 * @property {string} [authorNote]
 * @property {string} [model]
 * @property {string} [auxModel]
 * @property {boolean} [jailbreakEnabled]
 * @property {number} [maxContext]
 * @property {boolean} [prefillSupported]
 * @property {number} [screenWidth]
 * @property {number} [screenHeight]
 * @property {Record<string, unknown>} [metadata]
 * @property {string} [risuCompatibilityVersion]
 * @property {string} [language]
 * @property {string} [browserLanguage]
 * @property {string} [risuLogoUrl]
 * @property {OpenRecord[]} [modules]
 * @property {unknown} [lorebooks]
 * @property {() => unknown} [getLorebooks]
 * @property {unknown[]} [emotions]
 * @property {unknown[]} [assets]
 * @property {unknown[]} [characterDisplayAssets]
 * @property {unknown} [emotionMap]
 * @property {unknown} [assetMap]
 * @property {unknown} [sourceMap]
 * @property {number | string} [assetWidth]  In rem; -1 for none.
 * @property {boolean} [resolveAssets]  Renders asset macros outside display mode too.
 * @property {(name: string, asset: string, args: string[]) => unknown} [resolveAsset]
 * @property {(name: string, args: string[], meta: {raw: string, displaying: boolean, mode: string}) => unknown} [resolveHostMacro]
 *   Synchronous; undefined or null leaves the macro to its error.
 * @property {boolean} [displaying]
 * @property {string} [mode]  'display' renders for display; 'back' also renders bg.
 * @property {boolean} [tokenizeAccurate]  Stable stand-ins for time and random values.
 * @property {() => unknown} [random]
 * @property {RisuCBSClock | (() => RisuCBSClock)} [now]
 * @property {() => void} [onClockRead]
 */
/**
 * @typedef {Object} RisuCBSState
 * @property {Record<string, string>} temp
 * @property {boolean} returned
 * @property {string} returnValue
 * @property {Record<string, RisuCBSFunction>} functions
 * @property {Array<{output: string}>} outputFrames  The output of each node list being evaluated, innermost last.
 */
/**
 * What macro handlers read from the evaluation running them.
 * @typedef {Object} RisuCBSEvaluation
 * @property {RisuCBSContext} context
 * @property {RisuCBSState} state
 * @property {(code: string, message: string, node: RisuCBSNode) => string} fail
 * @property {(name: unknown) => string} getChatVar
 * @property {(name: unknown, value: unknown) => void} setChatVar
 * @property {(name: unknown) => string} getGlobalVar
 * @property {(role: string) => string} prior
 * @property {() => string} opening  The opening message in use.
 * @property {(rows: OpenRecord[], depth: number) => string} jsonHistory
 * @property {(value: unknown, depth: number) => string} hostText
 * @property {(name: string, args: string[], node: RisuCBSMacroNode) => string} hostValue
 * @property {() => Date} currentDate
 * @property {(format: unknown, timestamp: number) => string} dateTimeFormat
 * @property {() => boolean} historyWritable
 */
/** @typedef {{raw: string, name: string, args: string[]}} RisuCBSTag  A tag after nested evaluation, split. */
/**
 * @typedef {Object} RisuCBSMacroCall
 * @property {string} name  Normalized.
 * @property {RisuCBSTag} parsed
 * @property {RisuCBSMacroNode} node
 * @property {number} depth
 * @property {OpenRecord} chara
 * @property {OpenRecord[]} rows  The messages.
 */
/** @typedef {(a: string[], x: RisuCBSEvaluation, m: RisuCBSMacroCall) => string} RisuCBSMacro */
/** @typedef {{start: number, end: number, earlierStart: number, earlierEnd: number}} RisuCBSVisibleSpan */
/** @typedef {{segments: Array<{start: number, end: number} | null>, blocks: RisuCBSBlockNode[]}} RisuCBSLevel */
/**
 * @typedef {Object} RisuCBSApi
 * @property {string} inlayTokenSource  Regex source matching an inlay token.
 * @property {(text: unknown, context?: RisuCBSContext) => string} evaluate
 * @property {(text: unknown) => RisuCBSNode[]} parse
 * @property {(text: unknown) => boolean} hasMacros
 * @property {(text: unknown, context: RisuCBSContext | null | undefined, earlier?: unknown) => RisuCBSVisibleSpan[] | null} visibleSpans
 * @property {(nodes: RisuCBSNode[] | null | undefined) => number} templateBlockCount
 * @property {(messageCount: number, identity: string) => number} pickHashRand
 * @property {(expression: unknown, getChatVariable?: (name: string) => string, getGlobalVariable?: (name: string) => string) => number | undefined} calculate
 *   The value of a `$chat` and `@global` variable expression.
 * @property {new (code: string, message: string, detail?: RisuCBSErrorDetail | null) => Error & {code: string, detail: RisuCBSErrorDetail | null}} Error
 * @property {OpenRecord} capabilities
 */
/** @param {typeof globalThis} g */
function installYeyuRisuCBS(g) {
  'use strict';

  // RisuAI parser/CBS semantics, rewritten as a synchronous,
  // dependency-free evaluator. Runtime integration supplies all mutable state.
  var BLOCKS = Object.freeze([
    '#when',
    '#if',
    '#if_pure',
    '#each',
    '#pure',
    '#puredisplay',
    '#escape',
    '#func',
    '#code',
  ]);
  // Upstream inlay tokens use lowercase names and a nonempty ID on one line.
  var INLAY_NAMES = ['inlay', 'inlayed', 'inlayeddata'];
  var INLAY_TOKEN_BODY = '(' + INLAY_NAMES.join('|') + ')::(.+?)';
  var INLAY_TAG = new RegExp('^' + INLAY_TOKEN_BODY + '$');
  var DEFERRED = Object.freeze(
    ['asset', 'emotion', 'audio', 'bg', 'bgm', 'video', 'video-img', 'image', 'img', 'path', 'raw'].concat(
      INLAY_NAMES,
      'source'
    )
  );
  var HOST_CONTEXT = Object.freeze([
    'model',
    'axmodel',
    'jbtoggled',
    'maxcontext',
    'risu',
    'lorebook',
    'chardisplayasset',
    'moduleenabled',
    'moduleassetlist',
    'metadata',
    'prefillsupported',
    'screenwidth',
    'screenheight',
  ]);
  // How deep function calls may nest; upstream bounds only the depth too, at what its own stack allows.
  var CALL_DEPTH = 200;
  // An #each header that keeps its body's whitespace.
  var EACH_KEEP = /^\s*#each\s*::keep\s/;
  var DOC_ONLY = Object.freeze(['position']);
  var /** @type {readonly string[]} */ UNSUPPORTED = Object.freeze([]);
  var /** @type {readonly string[]} */ UNSUPPORTED_PARSER = Object.freeze([]);
  var SUPPORTED_OFFICIAL = Object.freeze([
    '?',
    '//',
    ':else',
    '#each',
    '#escape',
    '#if',
    '#if_pure',
    '#pure',
    '#puredisplay',
    '#when',
    'abs',
    'addvar',
    'all',
    'and',
    'any',
    'arrayassert',
    'arrayelement',
    'arraylength',
    'arraypop',
    'arraypush',
    'arrayshift',
    'arraysplice',
    'assetlist',
    'authornote',
    'average',
    'bc',
    'blank',
    'bo',
    'br',
    'calc',
    'capitalize',
    'cbr',
    'ceil',
    'char',
    'charhistory',
    'chatindex',
    'contains',
    'decbc',
    'decbo',
    'description',
    'dictelement',
    'displayescapedanglebracketclose',
    'displayescapedanglebracketopen',
    'displayescapedbracketclose',
    'displayescapedbracketopen',
    'displayescapedcolon',
    'displayescapedsemicolon',
    'element',
    'emotionlist',
    'endswith',
    'equal',
    'exampledialogue',
    'filter',
    'firstmsgindex',
    'fixnum',
    'floor',
    'fromhex',
    'getglobalvar',
    'getvar',
    'globalnote',
    'greater',
    'greaterequal',
    'history',
    'isfirstmsg',
    'jb',
    'join',
    'lastmessage',
    'lastmessageid',
    'length',
    'less',
    'lessequal',
    'lower',
    'mainprompt',
    'makearray',
    'makedict',
    'max',
    'min',
    'not',
    'notequal',
    'objectassert',
    'or',
    'persona',
    'personality',
    'pick',
    'pow',
    'previouscharchat',
    'previouschatlog',
    'previoususerchat',
    'randint',
    'random',
    'range',
    'remaind',
    'replace',
    'return',
    'reverse',
    'role',
    'round',
    'scenario',
    'setdefaultvar',
    'settempvar',
    'setvar',
    'slot',
    'split',
    'spread',
    'startswith',
    'sum',
    'tempvar',
    'tohex',
    'tonumber',
    'trim',
    'u',
    'ue',
    'unicodedecode',
    'unicodeencode',
    'upper',
    'user',
    'userhistory',
    'trigger_id',
    'messagetime',
    'messagedate',
    'messageunixtimearray',
    'unixtime',
    'date',
    'time',
    'isotime',
    'isodate',
    'messageidleduration',
    'idleduration',
    'model',
    'axmodel',
    'jbtoggled',
    'maxcontext',
    'button',
    'risu',
    'file',
    'chardisplayasset',
    'lorebook',
    'moduleenabled',
    'moduleassetlist',
    'metadata',
    'prefillsupported',
    'screenwidth',
    'screenheight',
    'hash',
    'dice',
    'roll',
    'rollp',
    'iserror',
    'xor',
    'xordecrypt',
    'crypt',
    'hiddenkey',
    'comment',
    'tex',
    'ruby',
    'codeblock',
    'bkspc',
    'erase',
    'declare',
    '__',
  ]);

  /**
   * @param {string} code
   * @param {string} message
   * @param {RisuCBSErrorDetail | null} [detail]
   */
  function RisuCBSError(code, message, detail) {
    this.name = 'RisuCBSError';
    this.code = code;
    this.message = message;
    this.detail = detail || null;
    if (Error.captureStackTrace) Error.captureStackTrace(this, RisuCBSError);
  }
  RisuCBSError.prototype = Object.create(Error.prototype);
  RisuCBSError.prototype.constructor = RisuCBSError;

  /** @param {unknown} value */
  function normalizeName(value) {
    return String(value || '')
      .toLocaleLowerCase()
      .replace(/[\s_-]/g, '');
  }

  /**
   * The entry of `list` whose normalized form is `normalized`, or ''.
   * @param {readonly string[]} list
   * @param {string} normalized
   */
  function named(list, normalized) {
    for (var i = 0; i < list.length; i++) if (normalizeName(list[i]) === normalized) return list[i];
    return '';
  }

  /**
   * @param {unknown} obj
   * @param {PropertyKey} key
   * @returns {obj is Record<PropertyKey, unknown>}
   */
  function own(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  }

  // Escape macros emit private-use placeholders so nested macro arguments never split on them;
  // the outermost evaluation restores the display characters, like upstream risuUnescape.
  var ESCAPE_TEXT = ['{', '}', '(', ')', '&lt;', '&gt;', ':', ';'];
  /** @param {string} text */
  function escaped(text) {
    return String.fromCharCode(0xe9b8 + ESCAPE_TEXT.indexOf(text));
  }
  /** @param {string} text */
  function escapeBrackets(text) {
    return text.replace(/[{}()]/g, escaped);
  }
  /** @param {string} text */
  function unescapeText(text) {
    return text.replace(/[\ue9b8-\ue9bf]/g, function (/** @type {string} */ placeholder) {
      return ESCAPE_TEXT[placeholder.charCodeAt(0) - 0xe9b8];
    });
  }

  /** @param {unknown} value */
  function valueString(value) {
    if (value === undefined || value === null) return 'null';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  /**
   * A JSON array, or else the text split on §.
   * @param {unknown} value
   * @returns {unknown[]}
   */
  function parseArray(value) {
    try {
      var parsed = JSON.parse(String(value));
      return Array.isArray(parsed) ? parsed : String(value).split('\u00a7');
    } catch {
      return String(value).split('\u00a7');
    }
  }

  /**
   * @param {unknown} value
   * @returns {Record<string, unknown>}
   */
  function parseDict(value) {
    try {
      var parsed = JSON.parse(String(value));
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  /** @param {readonly unknown[]} values */
  function makeArray(values) {
    return JSON.stringify(
      values.map(function (value) {
        return typeof value === 'string' ? value.replace(/::/g, '\\u003A\\u003A') : value;
      })
    );
  }

  /** @param {unknown} value */
  function utf8Bytes(value) {
    var encoded = unescape(encodeURIComponent(String(value))),
      out = new Uint8Array(encoded.length);
    for (var i = 0; i < encoded.length; i++) out[i] = encoded.charCodeAt(i);
    return out;
  }

  /** @param {ArrayLike<number>} bytes */
  function utf8Text(bytes) {
    var binary = '';
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    try {
      return decodeURIComponent(escape(binary));
    } catch {
      return binary;
    }
  }

  var BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  /** @param {ArrayLike<number>} bytes */
  function base64Encode(bytes) {
    var output = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var a = bytes[i],
        b = i + 1 < bytes.length ? bytes[i + 1] : 0,
        c = i + 2 < bytes.length ? bytes[i + 2] : 0,
        value = (a << 16) | (b << 8) | c;
      output += BASE64.charAt((value >>> 18) & 63);
      output += BASE64.charAt((value >>> 12) & 63);
      output += i + 1 < bytes.length ? BASE64.charAt((value >>> 6) & 63) : '=';
      output += i + 2 < bytes.length ? BASE64.charAt(value & 63) : '=';
    }
    return output;
  }

  /** @param {unknown} value */
  function base64Decode(value) {
    var input = String(value || '').replace(/[^A-Za-z0-9+/=]/g, ''),
      output = [];
    for (var i = 0; i < input.length; i += 4) {
      var a = BASE64.indexOf(input.charAt(i)),
        b = BASE64.indexOf(input.charAt(i + 1)),
        c = input.charAt(i + 2) === '=' ? -1 : BASE64.indexOf(input.charAt(i + 2)),
        d = input.charAt(i + 3) === '=' ? -1 : BASE64.indexOf(input.charAt(i + 3));
      if (a < 0 || b < 0) break;
      output.push((a << 2) | (b >>> 4));
      if (c >= 0) output.push(((b & 15) << 4) | (c >>> 2));
      if (d >= 0) output.push(((c & 3) << 6) | d);
    }
    return new Uint8Array(output);
  }

  /** @param {number} milliseconds */
  function durationText(milliseconds) {
    var seconds = Math.floor(milliseconds / 1000),
      minutes = Math.floor(seconds / 60),
      hours = Math.floor(minutes / 60);
    return String(hours) + ':' + String(minutes % 60).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  }

  /** @param {string} value */
  function normalizeCode(value) {
    return String(value)
      .trim()
      .replaceAll('\n', '')
      .replaceAll('\t', '')
      .replace(/\\u([0-9A-Fa-f]{4})/g, function (/** @type {string} */ _, /** @type {string} */ hex) {
        return String.fromCharCode(parseInt(hex, 16));
      })
      .replace(/\\(.)/g, function (/** @type {string} */ _, /** @type {string} */ escaped) {
        switch (escaped) {
          case 'n':
            return '\n';
          case 'r':
            return '\r';
          case 't':
            return '\t';
          case 'b':
            return '\b';
          case 'f':
            return '\f';
          case 'v':
            return '\v';
          case 'a':
            // The fixed upstream source uses JavaScript's legacy `\a`
            // spelling, whose runtime value is the literal letter "a".
            return 'a';
          case 'x':
            return '\x00';
          default:
            return escaped;
        }
      });
  }

  /** @param {string} value */
  function trimLegacy(value) {
    return String(value)
      .trim()
      .split('\n')
      .map(function (line) {
        return line.trimStart();
      })
      .join('\n')
      .trim();
  }

  // The text of an #each body as upstream repeats it: trimmed, and no line indented. It is trimmed as written, before
  // anything in it is rendered, so line breaks and spaces that macros put there stay.
  /** @param {RisuCBSNode[]} nodes */
  function trimRepeated(nodes) {
    /** @param {string} text */
    function unindent(text) {
      return text.replace(/\n[^\S\n]+/g, '\n');
    }
    (function unindentAll(/** @type {RisuCBSNode[]} */ level) {
      level.forEach(function (node) {
        if (node.type === 'text') node.value = unindent(node.value);
        else node.tag = unindent(node.tag);
        if (node.type !== 'block') return;
        node.bodyRaw = unindent(node.bodyRaw);
        unindentAll(node.body);
        unindentAll(node.alternate);
      });
    })(nodes);
    var first = nodes[0],
      last = nodes[nodes.length - 1];
    if (first && first.type === 'text') first.value = first.value.trimStart();
    if (last && last.type === 'text') last.value = last.value.trimEnd();
  }

  // Pairs every "{{" with its "}}" in one pass, like upstream's parser stack (parser.svelte.ts:1673-1813):
  // delimiter pairs only, not JavaScript strings or JSON objects. An opening left without a partner
  // is absent from the map; the parser keeps it as plain text and evaluates the macros after it.
  /**
   * @param {string} source
   * @returns {Map<number, number>}
   */
  function tagEnds(source) {
    var ends = new Map(),
      openings = [];
    for (var i = 0; i < source.length - 1; i++) {
      if (source.charAt(i) === '{' && source.charAt(i + 1) === '{') {
        openings.push(i);
        i++;
      } else if (source.charAt(i) === '}' && source.charAt(i + 1) === '}') {
        if (openings.length) ends.set(openings.pop(), i + 2);
        i++;
      }
    }
    return ends;
  }

  // Upstream risuChatParser rewrites <user>, <char> and <bot> (any case) as macros before parsing
  // (parser.svelte.ts:1666), so they also count as CBS syntax for callers that skip plain text.
  var ROLE_TAG = /<(user|char|bot)>/gi;
  /** @param {unknown} text */
  function hasMacros(text) {
    var value = String(text === undefined || text === null ? '' : text);
    return value.indexOf('{{') >= 0 || /<(?:user|char|bot)>/i.test(value);
  }

  // Each rewrite grows the text by two characters; maps a rewritten offset back onto the caller's
  // text, and offsets inside a rewritten tag onto the matching position of the original tag.
  /**
   * @param {Array<{at: number, length: number}>} rewrites
   * @returns {(at: number) => number}
   */
  function originOffsets(rewrites) {
    return function (at) {
      var low = 0,
        high = rewrites.length;
      while (low < high) {
        var middle = (low + high) >> 1;
        if (rewrites[middle].at + 2 * middle < at) low = middle + 1;
        else high = middle;
      }
      if (!low) return at;
      var last = rewrites[low - 1],
        rewrittenStart = last.at + 2 * (low - 1);
      if (at >= rewrittenStart + last.length + 2) return at - 2 * low;
      return last.at + Math.min(last.length, Math.max(0, at - rewrittenStart - 1));
    };
  }

  /**
   * @param {RisuCBSNode[]} nodes
   * @param {(at: number) => number} origin
   */
  function remapOffsets(nodes, origin) {
    nodes.forEach(function (node) {
      node.start = origin(node.start);
      node.end = origin(node.end);
      if (node.type !== 'block') return;
      node.bodyStart = origin(node.bodyStart);
      node.bodyEnd = origin(node.bodyEnd);
      if (node.alternateStart >= 0) {
        node.alternateStart = origin(node.alternateStart);
        node.alternateEnd = origin(node.alternateEnd);
      }
      remapOffsets(node.body, origin);
      remapOffsets(node.alternate, origin);
    });
  }

  // The tree evaluate runs: role tags rewritten as upstream does, while node offsets index the
  // caller's text so output, branch and history traces still line up with it. Raw node strings
  // keep the rewritten form, which is what upstream's #pure and unknown macros return.
  /**
   * @param {unknown} text
   * @returns {RisuCBSNode[]}
   */
  function parseSource(text) {
    var /** @type {Array<{at: number, length: number}>} */ rewrites = [],
      source = String(text).replace(
        ROLE_TAG,
        function (/** @type {string} */ match, /** @type {string} */ name, /** @type {number} */ offset) {
          rewrites.push({ at: offset, length: match.length });
          return '{{' + name + '}}';
        }
      ),
      nodes = parseTemplate(source);
    if (rewrites.length) remapOffsets(nodes, originOffsets(rewrites));
    return nodes;
  }

  /**
   * The BLOCKS opener `tag` starts, or ''.
   * @param {string} tag
   */
  function blockKind(tag) {
    var clean = tag.trim();
    if (clean === '#func' || clean.indexOf('#func::') === 0) return '';
    if (clean.startsWith('#code') && clean !== '#code') return '';
    for (var i = 0; i < BLOCKS.length; i++) {
      if (clean === BLOCKS[i] || clean.indexOf(BLOCKS[i] + ' ') === 0 || clean.indexOf(BLOCKS[i] + '::') === 0)
        return BLOCKS[i];
    }
    return '';
  }

  /**
   * @param {string} source
   * @returns {RisuCBSNode[]}
   */
  function parseTemplate(source) {
    /**
     * @param {number} start
     * @param {string | boolean} allowStop
     * @returns {RisuCBSParseFrame}
     */
    function frame(start, allowStop) {
      return { nodes: [], cursor: start, textStart: start, allowStop: allowStop, pending: null };
    }
    var stack = [frame(0, false)],
      ends = tagEnds(source);
    /**
     * @param {RisuCBSParseFrame} current
     * @param {number} end
     */
    function pushText(current, end) {
      if (end > current.textStart)
        current.nodes.push({
          type: 'text',
          value: source.slice(current.textStart, end),
          start: current.textStart,
          end: end,
        });
    }
    /**
     * Closes the innermost level with `result`; the root's nodes once the root closes, else null.
     * @param {RisuCBSParseResult} result
     * @returns {RisuCBSNode[] | null}
     */
    function complete(result) {
      stack.pop();
      if (!stack.length) return result.nodes;
      var parent = stack[stack.length - 1],
        pending = /** @type {RisuCBSParsePending} */ (parent.pending); // A level only opens under a pending block.
      if (!pending.first) {
        pending.first = result;
        if (result.stop === ':else') {
          stack.push(frame(result.pos, true));
          return null;
        }
      }
      var first = /** @type {RisuCBSParseResult} */ (pending.first),
        alternate = result === first ? null : result;
      if (!result.stop || result.stop.charAt(0) !== '/') {
        parent.nodes.push({
          type: 'broken',
          raw: source.slice(pending.open, result.pos),
          tag: pending.tag,
          start: pending.open,
          end: result.pos,
        });
      } else {
        if (pending.kind === '#each' && !EACH_KEEP.test(pending.tag)) trimRepeated(first.nodes);
        parent.nodes.push({
          type: 'block',
          kind: pending.kind,
          tag: pending.tag,
          body: first.nodes,
          alternate: alternate ? alternate.nodes : [],
          raw: source.slice(pending.open, result.pos),
          bodyRaw: source.slice(pending.end, first.stopStart),
          alternateRaw: alternate ? source.slice(first.pos, alternate.stopStart) : '',
          start: pending.open,
          end: result.pos,
          bodyStart: pending.end,
          bodyEnd: first.stopStart,
          alternateStart: alternate ? first.pos : -1,
          alternateEnd: alternate ? alternate.stopStart : -1,
        });
      }
      parent.cursor = parent.textStart = result.pos;
      parent.pending = null;
      return null;
    }
    while (stack.length) {
      var current = stack[stack.length - 1],
        open = source.indexOf('{{', current.cursor),
        result;
      if (open < 0) {
        pushText(current, source.length);
        result = complete({ nodes: current.nodes, pos: source.length, stop: '', stopStart: source.length });
        if (result) return result;
        continue;
      }
      var end = ends.get(open);
      if (end === undefined) {
        // An unclosed "{{" stays in the surrounding text node.
        current.cursor = open + 2;
        continue;
      }
      var tag = source.slice(open + 2, end - 2),
        trimmed = tag.trim();
      pushText(current, open);
      if (
        current.allowStop &&
        ((trimmed === ':else' &&
          !['#pure', '#puredisplay', '#escape', '#func'].includes(/** @type {string} */ (current.allowStop))) ||
          (trimmed.charAt(0) === '/' && trimmed.indexOf('//') !== 0))
      ) {
        result = complete({ nodes: current.nodes, pos: end, stop: trimmed, stopStart: open });
        if (result) return result;
        continue;
      }
      var kind = blockKind(tag);
      if (kind) {
        current.pending = { open: open, end: end, tag: tag, kind: kind, first: null };
        stack.push(frame(end, kind));
      } else {
        current.nodes.push({ type: 'macro', tag: tag, raw: source.slice(open, end), start: open, end: end });
        current.cursor = current.textStart = end;
      }
    }
    return [];
  }

  /**
   * @param {number} messageCount
   * @param {string} identity
   */
  function pickRandom(messageCount, identity) {
    // util.ts pickHashRand: four cumulative string hashes seed sfc32, then
    // advance by the current chat's message count modulo 1000.
    var hash = 5515;
    function seed() {
      for (var i = 0; i < identity.length; i++) hash = (hash << 5) + hash + identity.charCodeAt(i);
      return hash;
    }
    var a = seed(),
      b = seed(),
      c = seed(),
      d = seed();
    function next() {
      a |= 0;
      b |= 0;
      c |= 0;
      d |= 0;
      var t = (((a + b) | 0) + d) | 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      c = (c + t) | 0;
      return (t >>> 0) / 4294967296;
    }
    for (var i = 0; i < messageCount % 1000; i++) next();
    return next();
  }

  // A lookup table for names that come from templates, so names such as `constructor` find nothing.
  // A key may list several space-separated names for one entry.
  /**
   * @template T
   * @param {Record<string, T>} entries
   * @returns {Record<string, T>}
   */
  function aliasTable(entries) {
    var /** @type {Record<string, T>} */ result = Object.create(null);
    Object.keys(entries).forEach(function (names) {
      names.split(' ').forEach(function (name) {
        result[name] = entries[names];
      });
    });
    return result;
  }

  /** @type {Record<string, {precedence: number, associativity: 'Left' | 'Right'}>} */
  var MATH_OPERATORS = {
    '+': { precedence: 2, associativity: 'Left' },
    '-': { precedence: 2, associativity: 'Left' },
    '*': { precedence: 3, associativity: 'Left' },
    '/': { precedence: 3, associativity: 'Left' },
    '^': { precedence: 4, associativity: 'Left' },
    '%': { precedence: 3, associativity: 'Left' },
    '<': { precedence: 1, associativity: 'Left' },
    '>': { precedence: 1, associativity: 'Left' },
    '|': { precedence: 1, associativity: 'Left' },
    '&': { precedence: 1, associativity: 'Left' },
    '≤': { precedence: 1, associativity: 'Left' },
    '≥': { precedence: 1, associativity: 'Left' },
    '=': { precedence: 1, associativity: 'Left' },
    '≠': { precedence: 1, associativity: 'Left' },
    '!': { precedence: 5, associativity: 'Right' },
  };
  var MATH_OPERATOR_KEYS = Object.keys(MATH_OPERATORS);
  // `!` pops both operands like the others and negates the right one.
  /** @type {Record<string, (a: number, b: number) => number>} */
  var MATH_APPLY = aliasTable({
    '+': (a, b) => a + b,
    '-': (a, b) => a - b,
    '*': (a, b) => a * b,
    '/': (a, b) => a / b,
    '^': (a, b) => a ** b,
    '%': (a, b) => a % b,
    '<': (a, b) => (a < b ? 1 : 0),
    '>': (a, b) => (a > b ? 1 : 0),
    '|': (a, b) => a || b,
    '&': (a, b) => a && b,
    '≤': (a, b) => (a <= b ? 1 : 0),
    '≥': (a, b) => (a >= b ? 1 : 0),
    '=': (a, b) => (a === b ? 1 : 0),
    '≠': (a, b) => (a !== b ? 1 : 0),
    '!': (a, b) => (b ? 0 : 1),
  });

  // Fixed Risu process/infunctions.ts calcString semantics, shared with the v2Calculate trigger effect.
  // This intentionally preserves its permissive tokenization and left-associative exponentiation.
  /**
   * @param {unknown} expression
   * @param {((name: string) => string) | undefined} getChatVariable
   * @param {((name: string) => string) | undefined} getGlobalVariable
   * @returns {number | undefined}  Undefined only when | or & meets a missing operand.
   */
  function calculate(expression, getChatVariable, getGlobalVariable) {
    /** @param {string} input */
    function toRPN(input) {
      var output = '',
        /** @type {string[]} */ operatorStack = [],
        /** @type {string[]} */ tokens = [],
        lastToken = '';
      input = input.replace(/\s+/g, '');
      for (var i = 0; i < input.length; i++) {
        var character = input[i];
        if (character === '-' && (i === 0 || MATH_OPERATOR_KEYS.indexOf(input[i - 1]) >= 0 || input[i - 1] === '(')) {
          lastToken += character;
        } else if (MATH_OPERATOR_KEYS.indexOf(character) >= 0) {
          tokens.push(lastToken !== '' ? lastToken : '0');
          lastToken = '';
          tokens.push(character);
        } else lastToken += character;
      }
      tokens.push(lastToken !== '' ? lastToken : '0');
      tokens.forEach(function (token) {
        var operator = MATH_OPERATORS[token];
        if (parseFloat(token) || token === '0') output += token + ' ';
        else if (MATH_OPERATOR_KEYS.indexOf(token) >= 0) {
          while (
            operatorStack.length > 0 &&
            ((operator.associativity === 'Left' &&
              operator.precedence <= MATH_OPERATORS[operatorStack[operatorStack.length - 1]].precedence) ||
              (operator.associativity === 'Right' &&
                operator.precedence < MATH_OPERATORS[operatorStack[operatorStack.length - 1]].precedence))
          )
            output += operatorStack.pop() + ' ';
          operatorStack.push(token);
        }
      });
      while (operatorStack.length > 0) output += operatorStack.pop() + ' ';
      return output.trim();
    }

    /** @param {string} input */
    function calculateRPN(input) {
      var /** @type {Array<number | undefined>} */ stack = [];
      input.split(' ').forEach(function (token) {
        if (parseFloat(token) || token === '0') stack.push(parseFloat(token));
        else {
          // An operand missing on a malformed expression reads as undefined: arithmetic yields NaN, while | and &
          // can yield it.
          var b = /** @type {number} */ (stack.pop()),
            a = /** @type {number} */ (stack.pop());
          if (MATH_APPLY[token]) stack.push(MATH_APPLY[token](a, b));
        }
      });
      return stack.length === 0 ? 0 : stack.pop();
    }

    /**
     * @param {((name: string) => string) | undefined} read
     * @param {string} name
     */
    function variableNumber(read, name) {
      var parsed = parseFloat(typeof read === 'function' ? read(name) : 'null');
      return Number.isNaN(parsed) ? '0' : parsed.toString();
    }

    /** @param {string} input */
    function execute(input) {
      input = String(input)
        .replace(/\$([a-zA-Z0-9_]+)/g, function (/** @type {string} */ _, /** @type {string} */ name) {
          return variableNumber(getChatVariable, name);
        })
        .replace(/\@([a-zA-Z0-9_]+)/g, function (/** @type {string} */ _, /** @type {string} */ name) {
          return variableNumber(getGlobalVariable, name);
        })
        .replace(/&&/g, '&')
        .replace(/\|\|/g, '|')
        .replace(/<=/g, '≤')
        .replace(/>=/g, '≥')
        .replace(/==/g, '=')
        .replace(/!=/g, '≠')
        .replace(/null/gi, '0');
      return calculateRPN(toRPN(input));
    }

    var depthText = [''],
      source = String(expression || '');
    for (var i = 0; i < source.length; i++) {
      if (source[i] === '(') depthText.push('');
      else if (source[i] === ')' && depthText.length > 1) {
        var result = execute(/** @type {string} */ (depthText.pop())); // Popped while two levels remain.
        depthText[depthText.length - 1] += result;
      } else depthText[depthText.length - 1] += source[i];
    }
    return execute(depthText.join(''));
  }

  /** @param {OpenRecord | null | undefined} row */
  function messageData(row) {
    return row && row.data !== undefined
      ? String(row.data)
      : row && row.content !== undefined
        ? String(row.content)
        : '';
  }

  /**
   * The asset `name` (case-blind) from a name map, else from an asset list of [name, url, type] rows or {name}.
   * @param {unknown} map
   * @param {unknown} list
   * @param {string} name
   * @returns {unknown}
   */
  function findAsset(map, list, name) {
    var lower = String(name).toLocaleLowerCase(),
      value,
      i;
    if (map && typeof map === 'object' && !Array.isArray(map)) {
      value = own(map, name) ? map[name] : own(map, lower) ? map[lower] : undefined;
      if (value !== undefined) return value;
    }
    if (!Array.isArray(list)) return undefined;
    for (i = 0; i < list.length; i++) {
      value = list[i];
      if (Array.isArray(value) && String(value[0]).toLocaleLowerCase() === lower)
        return { name: value[0], url: value[1], type: value[2] };
      if (value && typeof value === 'object' && String(value.name || '').toLocaleLowerCase() === lower) return value;
    }
    return undefined;
  }

  /**
   * @param {unknown} entry
   * @returns {unknown}
   */
  function assetUrl(entry) {
    if (entry === undefined || entry === null) return undefined;
    if (typeof entry === 'string') return entry;
    // A non-null value here; primitives read as undefined.
    return /** @type {OpenRecord} */ (entry).url !== undefined
      ? /** @type {OpenRecord} */ (entry).url
      : /** @type {OpenRecord} */ (entry).value !== undefined
        ? /** @type {OpenRecord} */ (entry).value
        : /** @type {OpenRecord} */ (entry).src;
  }

  /**
   * @param {string} url
   * @param {string} width
   */
  function imageTag(url, width) {
    return '<img src="' + url + '" alt="' + url + '" style="' + width + ' "/>';
  }

  // The HTML each asset macro renders for an asset `url`; `width` is the style prefix, `mime` the asset's type. Only
  // bg reads the evaluation context, and only its mode.
  /** @type {Record<string, (url: string, width: string, mime: string, context: RisuCBSContext, name: string) => string>} */
  var ASSET_HTML = aliasTable({
    'raw path source': (url) => url,
    'emotion img': (url, width) => imageTag(url, width),
    image: (url, width) =>
      '<div class="risu-inlay-image"><img src="' + url + '" alt="' + url + '" style="' + width + '"/></div>\n',
    video: (url) => '<video controls autoplay loop><source src="' + url + '" type="video/mp4"></video>\n',
    videoimg: (url) => '<video autoplay muted loop><source src="' + url + '" type="video/mp4"></video>\n',
    audio: (url) => '<audio controls autoplay loop><source src="' + url + '" type="audio/mpeg"></audio>\n',
    bgm: (url) => '<div risu-ctrl="bgm___auto___' + url + '" style="display:none;"></div>\n',
    bg: (url, width, mime, context) =>
      context.mode === 'back'
        ? '<div style="width:100%;height:100%;background: linear-gradient(rgba(0, 0, 0, 0.8), rgba(0, 0, 0, 0.8)),url(' +
          url +
          '); background-size: cover;"></div>'
        : '',
    asset: (url, width, mime) =>
      /video|mp4|webm|avi|m4p|m4v/i.test(mime)
        ? '<video autoplay muted loop><source src="' + url + '" type="video/mp4"></video>\n'
        : imageTag(url, width) + '\n',
    'inlay inlayed inlayeddata': function (url, width, mime, context, name) {
      var media = /audio/i.test(mime)
        ? '<audio controls><source src="' + url + '" type="audio/mpeg"></audio>'
        : /video/i.test(mime)
          ? '<video controls><source src="' + url + '" type="video/mp4"></video>'
          : '<img src="' + url + '"/>';
      return name === 'inlay' ? media : '<div class="risu-inlay-image">' + media + '</div>\n\n';
    },
  });

  /** @param {unknown} value */
  function flag(value) {
    return value ? '1' : '0';
  }

  // Names of an asset list whose rows are [name, …] arrays, {name} objects or plain values.
  /** @param {unknown[] | undefined} list */
  function listNames(list) {
    return makeArray(
      (list || []).map(function (x) {
        return Array.isArray(x)
          ? x[0]
          : x && /** @type {OpenRecord} */ (x).name !== undefined
            ? /** @type {OpenRecord} */ (x).name
            : x;
      })
    );
  }

  /** @param {RisuCBSContext} context */
  function randomValue(context) {
    return typeof context.random === 'function' ? Number(context.random()) : Math.random();
  }

  // The chat-stable pick for this chat; rollp adds `offset` to the message count (with `+`, as upstream).
  /**
   * @param {RisuCBSEvaluation} x
   * @param {RisuCBSMacroCall} m
   * @param {number} [offset]
   */
  function chatPick(x, m, offset) {
    var context = x.context,
      count = context.messageCount === undefined ? m.rows.length : context.messageCount;
    return pickRandom(
      offset === undefined ? count : count + offset,
      String(context.characterId || '') + String(context.chatId || '')
    );
  }

  // Host text such as a description, parsed again as upstream does.
  /**
   * @param {RisuCBSEvaluation} x
   * @param {RisuCBSMacroCall} m
   * @param {unknown} value
   */
  function embed(x, m, value) {
    return x.hostText(value || '', m.depth);
  }

  // A macro answered from a context field, or by the host when the field is absent.
  /**
   * @param {'model' | 'auxModel' | 'maxContext' | 'screenWidth' | 'screenHeight'} field
   * @returns {RisuCBSMacro}
   */
  function hostField(field) {
    return function (a, x, m) {
      return x.context[field] === undefined ? x.hostValue(m.name, a, m.node) : String(x.context[field]);
    };
  }

  /**
   * @param {(arr: unknown[], a: string[]) => unknown} edit
   * @returns {RisuCBSMacro}
   */
  function arrayEdit(edit) {
    return function (a) {
      var arr = parseArray(a[0]);
      edit(arr, a);
      return makeArray(arr);
    };
  }

  /** @param {Uint8Array} bytes */
  function xorBytes(bytes) {
    for (var i = 0; i < bytes.length; i++) bytes[i] ^= 255;
    return bytes;
  }

  /** @type {RisuCBSMacro} */
  function messageIdleDuration(a, x, m) {
    var context = x.context,
      rows = m.rows;
    if (context.tokenizeAccurate) return '00:00:00';
    // An integer index from here on.
    if (!Number.isInteger(context.chatIndex) || /** @type {number} */ (context.chatIndex) < 0)
      return '[Cannot get time]';
    var /** @type {OpenRecord | undefined} */ latestUser,
      /** @type {OpenRecord | undefined} */ previousUser,
      messagePointer = /** @type {number} */ (context.chatIndex);
    while (messagePointer >= 0) {
      if (rows[messagePointer] && rows[messagePointer].role === 'user') {
        if (!latestUser) latestUser = rows[messagePointer];
        else {
          previousUser = rows[messagePointer];
          break;
        }
      }
      messagePointer--;
    }
    if (!latestUser) return '[No user message found]';
    if (!previousUser) return '[No previous user message found]';
    if (!latestUser.time) return '[Cannot get time, message was sent in older version]';
    if (!previousUser.time) return '[Cannot get time, previous message was sent in older version]';
    return durationText(latestUser.time - previousUser.time);
  }

  // Metadata keys the context answers by field: [keys, field, read].
  /** @type {Array<[string[], 'maxContext' | 'risuCompatibilityVersion' | 'language' | 'browserLanguage', (value: unknown) => string]>} */
  var METADATA_FIELDS = [
    [['maxcontext'], 'maxContext', String],
    [['version'], 'risuCompatibilityVersion', String],
    [['majorversion', 'majorver', 'major'], 'risuCompatibilityVersion', (value) => String(value).split('.')[0]],
    [['language', 'locale', 'lang'], 'language', String],
    [['browserlanguage', 'browserlocale', 'browserlang'], 'browserLanguage', String],
  ];
  var METADATA_HOST_KEYS = [
    'mobile',
    'local',
    'node',
    'modelshortname',
    'modelname',
    'modelinternalid',
    'modelformat',
    'modelprovider',
    'modeltokenizer',
    'risutype',
  ];

  /** @type {RisuCBSMacro} */
  function metadataValue(a, x, m) {
    var context = x.context,
      metadataKey = String(a[0] || '').toLocaleLowerCase(),
      metadata = context.metadata || {};
    if (own(metadata, metadataKey)) return String(metadata[metadataKey]);
    if (metadataKey === 'imateapot') return '🫖';
    for (var i = 0; i < METADATA_FIELDS.length; i++) {
      var row = METADATA_FIELDS[i];
      if (row[0].indexOf(metadataKey) >= 0 && context[row[1]] !== undefined) return row[2](context[row[1]]);
    }
    if (METADATA_HOST_KEYS.indexOf(metadataKey) >= 0) return x.hostValue(m.name, a, m.node);
    return 'Error: ' + a[0] + ' is not a valid metadata key.';
  }

  /** @type {RisuCBSMacro} */
  function writeVariable(a, x, m) {
    var context = x.context;
    if (context.rmVar || !x.historyWritable()) return '';
    if (!context.runVar)
      return x.fail('WRITE_DISABLED', 'Risu CBS variable write requires context.runVar: ' + m.name, m.node);
    if (m.name === 'setvar') x.setChatVar(a[0], a[1]);
    else if (m.name === 'addvar') x.setChatVar(a[0], String(Number(x.getChatVar(a[0])) + Number(a[1])));
    else {
      var current = x.getChatVar(a[0]);
      if (!current || current === 'null') x.setChatVar(a[0], a[1]);
    }
    return '';
  }

  /** @type {RisuCBSMacro} */
  function pickFrom(a, x, m) {
    var random = m.name === 'pick' ? chatPick(x, m) : randomValue(x.context);
    if (!a.length) return String(random);
    var arr =
      a.length > 1
        ? a
        : a[0].startsWith('[') && a[0].endsWith(']')
          ? parseArray(a[0])
          : a[0].replace(/\\,/g, '§X').split(/:|,/);
    var picked = arr[x.context.tokenizeAccurate ? 0 : Math.floor(random * arr.length)];
    return typeof picked === 'string' ? picked.replace(/§X/g, ',') : JSON.stringify(picked) || '';
  }

  /** @type {RisuCBSMacro} */
  function rollDice(a, x, m) {
    if (!a.length) return '1';
    var diceNotation = String(a[0]).split('d'),
      diceCount = 1,
      diceSides = 6,
      diceTotal = 0;
    if (diceNotation.length === 2) {
      diceCount = Number(diceNotation[0] || 1);
      diceSides = Number(diceNotation[1] || 6);
    } else if (diceNotation.length === 1) diceSides = Number(diceNotation[0]);
    if (isNaN(diceCount) || isNaN(diceSides) || diceCount < 1 || diceSides < 1) return 'NaN';
    for (var i = 0; i < diceCount; i++) {
      var rand = m.name === 'rollp' || m.name === 'rollpick' ? chatPick(x, m, i * 15) : randomValue(x.context);
      diceTotal += Math.floor(rand * diceSides) + 1;
    }
    return String(diceTotal);
  }

  // Cuts the output so far back to the start of its last word (bkspc) or past its last sentence end (erase).
  /**
   * @param {RisuCBSEvaluation} x
   * @param {boolean} sentence
   */
  function eraseOutput(x, sentence) {
    var frame = x.state.outputFrames[x.state.outputFrames.length - 1];
    if (!frame || !frame.output) return '';
    var text = frame.output.trimEnd(),
      i = text.length - 1,
      found = false;
    for (; i >= 0; i--) {
      var ch = text.charAt(i);
      if (sentence ? ch === '.' || ch === '!' || ch === '?' || ch === '\n' : ch === ' ' || ch === '\n' || ch === '\t') {
        found = true;
        break;
      }
      if (i === 0) break;
    }
    if (i === -1) i = 0;
    else if (found) i++;
    frame.output = text.substring(0, i).trimEnd();
    return '';
  }

  // Inline macros by normalized name: (args, evaluation, macro call) => text. The evaluation `x` gives the
  // context, state and the evaluation's own readers; the call `m` gives name, node, depth, messages and
  // character.
  /** @type {Record<string, RisuCBSMacro>} */
  var MACROS = aliasTable({
    'char bot': (a, x, m) => String(x.context.characterName || m.chara.nickname || m.chara.name || ''),
    user: (a, x) => String(x.context.userName || ''),
    triggerid: (a, x) =>
      x.context.triggerId === undefined || x.context.triggerId === null ? 'null' : String(x.context.triggerId),
    'messagetime messagedate': function (a, x, m) {
      var context = x.context;
      if (context.tokenizeAccurate) return '00:00:00';
      if (!Number.isInteger(context.chatIndex) || /** @type {number} */ (context.chatIndex) < 0)
        return '[Cannot get time]';
      var row = m.rows[/** @type {number} */ (context.chatIndex)];
      if (!row || !row.time) return '[Cannot get time, message was sent in older version]';
      return m.name === 'messagetime'
        ? new Date(row.time).toLocaleTimeString()
        : new Date(row.time).toLocaleDateString();
    },
    messageunixtimearray: (a, x, m) =>
      makeArray(
        m.rows.map(function (message) {
          return String((message && message.time) || 0);
        })
      ),
    unixtime: (a, x) => (x.currentDate().getTime() / 1000).toFixed(0),
    'time date datetimeformat': function (a, x, m) {
      if (!a.length) {
        var now = x.currentDate();
        return m.name === 'time'
          ? now.getHours() + ':' + now.getMinutes() + ':' + now.getSeconds()
          : now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
      }
      return x.dateTimeFormat(a[0], Number(a[1]) || 0);
    },
    isotime: function (a, x) {
      var now = x.currentDate();
      return now.getUTCHours() + ':' + now.getUTCMinutes() + ':' + now.getUTCSeconds();
    },
    isodate: function (a, x) {
      var now = x.currentDate();
      return now.getUTCFullYear() + '-' + (now.getUTCMonth() + 1) + '-' + now.getUTCDate();
    },
    messageidleduration: messageIdleDuration,
    idleduration: function (a, x, m) {
      if (x.context.tokenizeAccurate) return '00:00:00';
      if (!m.rows.length) return '00:00:00';
      var last = m.rows[m.rows.length - 1];
      if (!last.time) return '[Cannot get time, message was sent in older version]';
      return durationText(x.currentDate().getTime() - last.time);
    },
    'personality charpersona': (a, x, m) => embed(x, m, m.chara.personality),
    'description chardesc': (a, x, m) => embed(x, m, m.chara.description || m.chara.desc),
    scenario: (a, x, m) => embed(x, m, m.chara.scenario),
    'exampledialogue examplemessage': (a, x, m) =>
      embed(x, m, m.chara.exampleDialogue || m.chara.exampleMessage || m.chara.mes_example),
    'persona userpersona': (a, x, m) => embed(x, m, x.context.persona),
    'mainprompt systemprompt': (a, x, m) => embed(x, m, x.context.mainPrompt),
    'jb jailbreak': (a, x, m) => embed(x, m, x.context.jailbreak),
    'globalnote systemnote ujb': (a, x, m) => embed(x, m, x.context.globalNote),
    authornote: (a, x, m) => embed(x, m, x.context.authorNote),
    model: hostField('model'),
    axmodel: hostField('auxModel'),
    jbtoggled: (a, x, m) =>
      x.context.jailbreakEnabled === undefined ? x.hostValue(m.name, a, m.node) : flag(x.context.jailbreakEnabled),
    maxcontext: hostField('maxContext'),
    chatindex: (a, x) => String(x.context.chatIndex === undefined ? -1 : x.context.chatIndex),
    'firstmsgindex firstmessageindex': (a, x) =>
      String(x.context.firstMessageIndex === undefined ? -1 : x.context.firstMessageIndex),
    'blank none hiddenkey': () => '',
    'br newline': () => '\n',
    'cbr cnl cnewline': (a, x, m) => (a.length ? m.parsed.raw.repeat(Number(a[0]) < 1 ? 1 : Number(a[0])) : '\\n'),
    'decbo displayescapedcurlybracketopen': () => escaped('{'),
    'decbc displayescapedcurlybracketclose': () => escaped('}'),
    'bo ddecbo doubledisplayescapedcurlybracketopen': () => escaped('{').repeat(2),
    'bc ddecbc doubledisplayescapedcurlybracketclose': () => escaped('}').repeat(2),
    'displayescapedbracketopen debo': () => escaped('('),
    'displayescapedbracketclose debc': () => escaped(')'),
    'displayescapedanglebracketopen deabo <': () => escaped('&lt;'),
    'displayescapedanglebracketclose deabc >': () => escaped('&gt;'),
    'displayescapedcolon dec': () => escaped(':'),
    displayescapedsemicolon: () => escaped(';'),
    '; : ( )': (a, x, m) => escaped(m.name),
    role: (a, x, m) =>
      String(
        x.context.role ||
          (x.context.firstMessage ? 'char' : (m.rows[/** @type {number} */ (x.context.chatIndex)] || {}).role) ||
          'null'
      ),
    'isfirstmsg isfirstmessage': (a, x) => flag(x.context.firstMessage),
    'previouscharchat lastcharmessage': (a, x) => x.prior('char'),
    'previoususerchat lastusermessage': (a, x) => x.prior('user'),
    lastmessage: (a, x, m) => (m.rows.length ? messageData(m.rows[m.rows.length - 1]) : ''),
    'lastmessageid lastmessageindex': (a, x, m) => String(m.rows.length - 1),
    previouschatlog: (a, x, m) => (m.rows[Number(a[0])] ? messageData(m.rows[Number(a[0])]) : 'Out of range'),
    // Without arguments the opening message comes first; with any, the rows are plain text.
    'history messages': (a, x, m) =>
      a.length
        ? makeArray(m.rows.map((row) => (a.includes('role') ? String(row.role || '') + ': ' : '') + messageData(row)))
        : x.jsonHistory([/** @type {OpenRecord} */ ({ role: 'char', data: x.opening() })].concat(m.rows), m.depth),
    'userhistory usermessages': (a, x, m) =>
      x.jsonHistory(
        m.rows.filter((row) => row.role === 'user'),
        m.depth
      ),
    'charhistory charmessages': (a, x, m) =>
      x.jsonHistory(
        m.rows.filter((row) => row.role === 'char'),
        m.depth
      ),
    emotionlist: (a, x) => listNames(x.context.emotions),
    assetlist: (a, x) =>
      listNames(
        (x.context.assets || []).filter(function (asset) {
          return !(asset && /** @type {OpenRecord} */ (asset).module);
        })
      ),
    chardisplayasset: (a, x, m) =>
      Array.isArray(x.context.characterDisplayAssets)
        ? listNames(x.context.characterDisplayAssets)
        : x.hostValue(m.name, a, m.node),
    'lorebook worldinfo': function (a, x, m) {
      var context = x.context,
        lorebooks = typeof context.getLorebooks === 'function' ? context.getLorebooks() : context.lorebooks;
      if (!Array.isArray(lorebooks)) return x.hostValue('lorebook', a, m.node);
      return makeArray(
        lorebooks.map(function (entry) {
          return JSON.stringify(entry);
        })
      );
    },
    moduleenabled: function (a, x, m) {
      if (!Array.isArray(x.context.modules)) return x.hostValue(m.name, a, m.node);
      return flag(
        x.context.modules.some(function (module) {
          return module && module.namespace === a[0];
        })
      );
    },
    moduleassetlist: function (a, x, m) {
      if (!Array.isArray(x.context.modules)) return x.hostValue(m.name, a, m.node);
      var module = x.context.modules.find(function (row) {
        return row && row.namespace === a[0];
      });
      return module ? listNames(module.assets) : '';
    },
    'prefillsupported prefill': function (a, x, m) {
      var context = x.context;
      if (context.prefillSupported !== undefined) return flag(context.prefillSupported);
      if (context.model !== undefined) return flag(String(context.model).startsWith('claude'));
      return x.hostValue('prefillsupported', a, m.node);
    },
    screenwidth: hostField('screenWidth'),
    screenheight: hostField('screenHeight'),
    metadata: metadataValue,
    button: (a) => '<button class="button-default" risu-trigger="' + a[1] + '">' + a[0] + '</button>',
    risu: function (a, x, m) {
      if (x.context.risuLogoUrl === undefined) return x.hostValue(m.name, a, m.node);
      var size = a[0] || '45';
      return '<img src="' + String(x.context.risuLogoUrl) + '" style="height:' + size + 'px;width:' + size + 'px" />';
    },
    file: (a, x) =>
      x.context.displaying === true || x.context.mode === 'display'
        ? '<br><div class="risu-file">' + a[0] + '</div><br>'
        : utf8Text(base64Decode(a[1])),
    'tempvar gettempvar': (a, x) => (own(x.state.temp, a[0]) ? String(x.state.temp[a[0]]) : ''),
    settempvar: function (a, x) {
      x.state.temp[a[0]] = a[1];
      return '';
    },
    return: function (a, x) {
      x.state.returned = true;
      x.state.returnValue = a[0] === undefined ? 'null' : a[0];
      return '';
    },
    getvar: (a, x) => x.getChatVar(a[0]),
    getglobalvar: (a, x) => x.getGlobalVar(a[0]),
    'setvar addvar setdefaultvar': writeVariable,
    calc: function (a, x) {
      try {
        return String(calculate(a[0], x.getChatVar, x.getGlobalVar));
      } catch {
        return '0';
      }
    },
    equal: (a) => flag(a[0] === a[1]),
    notequal: (a) => flag(a[0] !== a[1]),
    greater: (a) => flag(Number(a[0]) > Number(a[1])),
    less: (a) => flag(Number(a[0]) < Number(a[1])),
    greaterequal: (a) => flag(Number(a[0]) >= Number(a[1])),
    lessequal: (a) => flag(Number(a[0]) <= Number(a[1])),
    and: (a) => flag(a[0] === '1' && a[1] === '1'),
    or: (a) => flag(a[0] === '1' || a[1] === '1'),
    not: (a) => (a[0] === '1' ? '0' : '1'),
    startswith: (a) => flag(String(a[0]).startsWith(a[1])),
    endswith: (a) => flag(String(a[0]).endsWith(a[1])),
    contains: (a) => flag(String(a[0]).includes(a[1])),
    replace: (a) => String(a[0]).replaceAll(String(a[1]), a[2]),
    split: (a) => makeArray(String(a[0]).split(a[1])),
    join: (a) => parseArray(a[0]).join(a[1]),
    spread: (a) => parseArray(a[0]).join('::'),
    trim: (a) => String(a[0]).trim(),
    length: (a) => String(String(a[0]).length),
    arraylength: (a) => String(parseArray(a[0]).length),
    lower: (a) => String(a[0]).toLocaleLowerCase(),
    upper: (a) => String(a[0]).toLocaleUpperCase(),
    capitalize: (a) => String(a[0]).charAt(0).toUpperCase() + String(a[0]).slice(1),
    reverse: (a) =>
      Array.from(String(a[0] || ''))
        .reverse()
        .join(''),
    unicodeencode: (a) => String(String(a[0]).charCodeAt(a[1] ? Number(a[1]) : 0)),
    unicodedecode: (a) => String.fromCharCode(Number(a[0])),
    'u ue unicodedecodefromhex unicodeencodefromhex': (a) => String.fromCharCode(parseInt(a[0], 16)),
    round: (a) => String(Math.round(Number(a[0]))),
    floor: (a) => String(Math.floor(Number(a[0]))),
    ceil: (a) => String(Math.ceil(Number(a[0]))),
    abs: (a) => String(Math.abs(Number(a[0]))),
    remaind: (a) => String(Number(a[0]) % Number(a[1])),
    pow: (a) => String(Math.pow(Number(a[0]), Number(a[1]))),
    tonumber: (a) =>
      Array.from(String(a[0]))
        .filter(function (x) {
          return !isNaN(Number(x)) || x === '.';
        })
        .join(''),
    'fixnum fixnumber': (a) => Number(a[0]).toFixed(Number(a[1])),
    fromhex: (a) => String(Number.parseInt(a[0], 16)),
    // Without a radix, so 0x is read as upstream reads it.
    tohex: (a) => Number.parseInt(a[0]).toString(16),
    'makearray array a': (a) => makeArray(a),
    'makedict dict d makeobject object o': function (a) {
      var /** @type {Record<string, string>} */ obj = {};
      a.forEach(function (entry) {
        var eq = entry.indexOf('=');
        if (eq >= 0) obj[entry.slice(0, eq)] = entry.slice(eq + 1);
      });
      return JSON.stringify(obj);
    },
    arrayelement: (a) => valueString(parseArray(a[0]).at(Number(a[1]))),
    'dictelement objectelement': (a) => valueString(parseDict(a[0])[a[1]]),
    'element ele': function (a) {
      var val = a[0];
      for (var i = 1; i < a.length; i++) {
        try {
          val = JSON.parse(val)[a[i]];
        } catch {
          return 'null';
        }
        if (!val) return 'null';
      }
      return valueString(val);
    },
    arrayshift: arrayEdit((arr) => arr.shift()),
    arraypop: arrayEdit((arr) => arr.pop()),
    arraypush: arrayEdit((arr, a) => arr.push(a[1])),
    arraysplice: arrayEdit((arr, a) => arr.splice(Number(a[1]), Number(a[2]), a[3])),
    arrayassert: arrayEdit(function (arr, a) {
      var i = Number(a[1]);
      if (i >= arr.length) arr[i] = a[2];
    }),
    'objectassert dictassert': function (a) {
      var obj = parseDict(a[0]);
      if (!obj[a[1]]) obj[a[1]] = a[2];
      return JSON.stringify(obj);
    },
    filter: function (a) {
      var arr = parseArray(a[0]),
        mode = ['all', 'nonempty', 'unique'].indexOf(a[1]);
      if (mode < 0) mode = 0;
      return makeArray(
        arr.filter(function (x, index) {
          return mode === 0 ? x !== '' && index === arr.indexOf(x) : mode === 1 ? x !== '' : index === arr.indexOf(x);
        })
      );
    },
    all: (a) =>
      flag(
        (a.length > 1 ? a : parseArray(a[0])).every(function (x) {
          return x === '1';
        })
      ),
    any: (a) =>
      flag(
        (a.length > 1 ? a : parseArray(a[0])).some(function (x) {
          return x === '1';
        })
      ),
    'min max sum average': function (a, x, m) {
      var arr = /** @type {number[]} */ (
        (a.length > 1 ? a : parseArray(a[0])).map(function (/** @type {unknown} */ value) {
          value = Number(value);
          return isNaN(/** @type {number} */ (value)) ? 0 : value;
        })
      );
      if (m.name === 'min') return String(Math.min.apply(Math, arr));
      if (m.name === 'max') return String(Math.max.apply(Math, arr));
      var total = arr.reduce(function (sum, value) {
        return sum + value;
      }, 0);
      return String(m.name === 'average' ? total / arr.length : total);
    },
    range: function (a) {
      var nums = parseArray(a[0]),
        start = nums.length > 1 ? Number(nums[0]) : 0,
        end = nums.length > 1 ? Number(nums[1]) : Number(nums[0]),
        stride = nums.length > 2 ? Number(nums[2]) : 1,
        arr = [];
      if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(stride) || stride <= 0) return '[]';
      for (var i = start; i < end; i += stride) arr.push(String(i));
      return makeArray(arr);
    },
    'random pick': pickFrom,
    randint: function (a, x) {
      var min = Number(a[0]),
        max = Number(a[1]),
        rand = randomValue(x.context);
      return isNaN(min) || isNaN(max) ? 'NaN' : String(Math.floor(rand * (max - min + 1)) + min);
    },
    hash: (a) => String((pickRandom(0, String(a[0])) * 10000000 + 1).toFixed(0)).padStart(7, '0'),
    dice: function (a, x) {
      var diceNotation = String(a[0]).split('d'),
        diceCount = Number(diceNotation[0]),
        diceSides = Number(diceNotation[1]),
        diceTotal = 0;
      if (isNaN(diceCount) || isNaN(diceSides)) return 'NaN';
      for (var i = 0; i < diceCount; i++) diceTotal += Math.floor(randomValue(x.context) * diceSides) + 1;
      return String(diceTotal);
    },
    'roll rollp rollpick': rollDice,
    iserror: (a) => flag(String(a[0]).toLocaleLowerCase().startsWith('error:')),
    'xor xorencrypt xorencode xore': (a) => base64Encode(xorBytes(utf8Bytes(a[0]))),
    'xordecrypt xordecode xord': (a) => utf8Text(xorBytes(base64Decode(a[0]))),
    'crypt crypto caesar encrypt decrypt': function (a) {
      var shift = a[1] ? Number(a[1]) : 32768,
        crypted = '';
      if (isNaN(shift)) shift = 32768;
      for (var i = 0; i < String(a[0]).length; i++) {
        var shiftedCode = String(a[0]).charCodeAt(i) + shift;
        if (shiftedCode > 65535) shiftedCode -= 65536;
        crypted += String.fromCharCode(shiftedCode);
      }
      return crypted;
    },
    comment: (a, x) =>
      x.context.displaying === true || x.context.mode === 'display'
        ? '<div class="risu-comment">' + a[0] + '</div>'
        : '',
    'tex latex katex': (a) => '$$' + a[0] + '$$',
    'ruby furigana': (a) => '<ruby>' + a[0] + '<rp> (</rp><rt>' + a[1] + '</rt><rp>) </rp></ruby>',
    codeblock: function (a) {
      var code = String(a[a.length - 1])
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return a.length > 1
        ? '<pre-hljs-placeholder lang="' + a[0] + '">' + code + '</pre-hljs-placeholder>'
        : '<pre><code>' + code + '</code></pre>';
    },
    bkspc: (a, x) => eraseOutput(x, false),
    erase: (a, x) => eraseOutput(x, true),
    declare: function (a, x) {
      x.state.temp['__declared_' + a[0] + '__'] = '1';
      return '';
    },
    // `__` normalizes to the empty name.
    '': (a, x, m) =>
      m.parsed.raw.split(/::|:/)[0] === '__'
        ? ''
        : x.fail('UNKNOWN_MACRO', 'Unknown Risu CBS macro: ' + m.node.tag.trim(), m.node),
    position: (a, x, m) => m.node.raw,
  });

  /** @param {unknown} text */
  function truthy(text) {
    return text === 'true' || text === '1';
  }

  // #when operators that combine the condition with the operand before them.
  /** @type {Record<string, (left: string | undefined, right: string, x: RisuCBSEvaluation) => boolean>} */
  var WHEN_BINARY = aliasTable({
    and: (left, right) => truthy(left) && truthy(right),
    or: (left, right) => truthy(left) || truthy(right),
    is: (left, right) => left === right,
    isnot: (left, right) => left !== right,
    vis: (left, right, x) => x.getChatVar(left) === right,
    visnot: (left, right, x) => x.getChatVar(left) !== right,
    tis: (left, right, x) => x.getGlobalVar('toggle_' + left) === right,
    tisnot: (left, right, x) => x.getGlobalVar('toggle_' + left) !== right,
    '>': (left, right) => parseFloat(/** @type {string} */ (left)) > parseFloat(right),
    '<': (left, right) => parseFloat(/** @type {string} */ (left)) < parseFloat(right),
    '>=': (left, right) => parseFloat(/** @type {string} */ (left)) >= parseFloat(right),
    '<=': (left, right) => parseFloat(/** @type {string} */ (left)) <= parseFloat(right),
  });
  // #when operators on the condition alone; an unknown operator reads the condition's truth.
  /** @type {Record<string, (condition: string, x: RisuCBSEvaluation) => boolean>} */
  var WHEN_UNARY = aliasTable({
    not: (condition) => !truthy(condition),
    var: (condition, x) => truthy(x.getChatVar(condition)),
    toggle: (condition, x) => truthy(x.getGlobalVar('toggle_' + condition)),
  });

  // Evaluates a #when header right to left; `keep` and `legacy` set the whitespace mode.
  /**
   * @param {string} resolved
   * @param {RisuCBSEvaluation} x
   * @returns {{truthy: boolean, mode: string}}
   */
  function whenState(resolved, x) {
    var /** @type {string[]} */ statement,
      mode = 'normal';
    if (resolved.indexOf('#when ') === 0) return { truthy: truthy(resolved.split(' ', 2)[1]), mode: mode };
    statement = resolved.split('::').slice(1);
    if (statement.length === 1) return { truthy: truthy(statement[0]), mode: mode };
    while (statement.length > 1) {
      // The loop keeps at least two entries, so both pops yield one.
      var condition = /** @type {string} */ (statement.pop()),
        operator = /** @type {string} */ (statement.pop());
      if (operator === 'keep' || operator === 'legacy') {
        mode = operator;
        statement.push(condition);
      } else if (WHEN_BINARY[operator]) statement.push(flag(WHEN_BINARY[operator](statement.pop(), condition, x)));
      else statement.push(flag((WHEN_UNARY[operator] || truthy)(condition, x)));
    }
    return { truthy: truthy(statement[0]), mode: mode };
  }

  // The verbatim body of #pure, #puredisplay and #escape.
  /** @param {RisuCBSBlockNode} node */
  function rawBlock(node) {
    if (node.kind === '#pure') return node.bodyRaw.trim();
    if (node.kind === '#puredisplay') return node.bodyRaw.trim().replaceAll('{{', '\\{\\{').replaceAll('}}', '\\}\\}');
    return escapeBrackets(node.tag.trim().indexOf('::keep') >= 0 ? node.bodyRaw : node.bodyRaw.trim());
  }

  // Applies #when's whitespace mode to the adopted branch's text: text on one line stays as it is, an {{:else}} alone on
  // its line takes that line with it, and blank lines at either end go unless the mode keeps them.
  /**
   * @param {RisuCBSBlockNode} node
   * @param {{truthy: boolean, mode: string}} condition
   * @param {string} text
   */
  function whenText(node, condition, text) {
    if (condition.mode === 'legacy') return trimLegacy(text);
    var lines = text.split('\n');
    if (lines.length < 2) return text;
    if (node.alternateStart >= 0) {
      if (condition.truthy && !lines[lines.length - 1].trim()) lines.pop();
      else if (!condition.truthy && !lines[0].trim()) lines.shift();
    }
    if (condition.mode !== 'keep') {
      while (lines.length && !lines[0].trim()) lines.shift();
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    }
    return lines.join('\n');
  }

  // The error that ends the whole evaluation, or null when only the macro that raised it fails. The JavaScript stack can
  // run out before CALL_DEPTH when each call sits in many blocks; a regular expression then fails to compile, so the
  // message is searched without one.
  /**
   * @param {unknown} error
   * @returns {RisuCBSError | null}
   */
  function fatalError(error) {
    if (error instanceof RisuCBSError) return error;
    var message = String((error && /** @type {Error} */ (error).message) || '');
    return message.indexOf('call stack') >= 0 || message.indexOf('Stack overflow') >= 0 ? callDepthError() : null;
  }
  function callDepthError() {
    return new RisuCBSError('CALL_DEPTH', 'ERROR: Call stack limit reached');
  }

  /**
   * Makes the whole text one row of the trace.
   * @param {RisuHistoryTraceRow[]} trace
   * @param {string} source
   * @param {string} text
   */
  function traceWhole(trace, source, text) {
    trace.length = 0;
    trace.push({ source: source, text: text, macro: true, start: 0, end: source.length, children: [] });
  }

  /**
   * @param {unknown} text
   * @param {RisuCBSContext} [context]
   * @returns {string}
   */
  function evaluate(text, context) {
    context = context || {};
    try {
      return evaluateText(text, context);
    } catch (error) {
      var fatal = fatalError(error);
      if (!fatal || fatal.code !== 'CALL_DEPTH' || context.strict) throw fatal || error;
      // Functions that never stop calling one another leave nothing of the text worth showing. Variables written
      // before stay written, as upstream.
      if (typeof context.onError === 'function')
        context.onError({ code: fatal.code, message: fatal.message, macro: '', position: 0 });
      if (Array.isArray(context.outputTrace)) traceWhole(context.outputTrace, String(text), fatal.message);
      return fatal.message;
    }
  }

  /**
   * @param {unknown} text
   * @param {RisuCBSContext} context
   * @returns {string}
   */
  function evaluateText(text, context) {
    var callDepth = context._cbsDepth || 0,
      outputTrace = Array.isArray(context.outputTrace) && !callDepth ? context.outputTrace : null,
      /** @type {RisuHistoryTraceRow | null} */ traceParent = null,
      tracedNodes = outputTrace || Number.isFinite(context.historyEffectStart) ? new Set() : null,
      historyWriteAllowed = true;
    /** @type {RisuCBSState} */
    var state = {
      temp: Object.assign(Object.create(null), context.tempVariables || {}),
      returned: false,
      returnValue: 'null',
      functions: context._cbsFunctions || Object.create(null),
      outputFrames: [],
    };

    // Optional branch tracing. Only blocks of the root source tree are reported, so callers can map
    // a record back to an offset in the text they passed in; trees re-parsed by evalEmbedded, host
    // macros or function calls have no such offsets and stay out of the trace.
    var branchTrace = Array.isArray(context.branchTrace) ? context.branchTrace : null,
      /** @type {Set<RisuCBSNode> | null} */ rootBlocks = null;
    /**
     * @param {RisuCBSBlockNode} node
     * @param {RisuCBSBranch} branch
     */
    function traceBranch(node, branch) {
      if (!branchTrace || !(/** @type {Set<RisuCBSNode>} */ (rootBlocks).has(node))) return; // Set along with branchTrace.
      branchTrace.push({ start: node.start, end: node.end, kind: node.kind, branch: branch });
    }

    /**
     * Reports an error; the macro keeps its text unless the context is strict.
     * @param {string} code
     * @param {string} message
     * @param {RisuCBSNode} node
     * @returns {string}
     */
    function fail(code, message, node) {
      var detail = { code: code, message: message, macro: (node && node.raw) || '', position: node && node.start };
      if (typeof context.onError === 'function') context.onError(detail);
      if (context.strict) throw new RisuCBSError(code, message, detail);
      return (node && node.raw) || '';
    }

    /** @param {unknown} name */
    function getChatVar(name) {
      var value;
      if (typeof context.getChatVar === 'function') value = context.getChatVar(String(name));
      else if (own(context.chatVariables, String(name))) value = context.chatVariables[String(name)];
      else if (own(context.chatVariables, '$' + String(name))) value = context.chatVariables['$' + String(name)];
      return value === undefined || value === null ? 'null' : String(value);
    }
    /**
     * @param {unknown} name
     * @param {unknown} value
     */
    function setChatVar(name, value) {
      if (typeof context.setChatVar === 'function') context.setChatVar(String(name), String(value));
      else if (context.chatVariables) context.chatVariables['$' + String(name)] = String(value);
    }
    /** @param {unknown} name */
    function getGlobalVar(name) {
      var value;
      if (typeof context.getGlobalVar === 'function') value = context.getGlobalVar(String(name));
      else if (own(context.globalVariables, String(name))) value = context.globalVariables[String(name)];
      return value === undefined || value === null ? 'null' : String(value);
    }

    /** @returns {OpenRecord[]} */
    function messages() {
      return Array.isArray(context.messages) ? context.messages : [];
    }
    /**
     * The last message of `role` before the current one; for char, the greeting when there is none.
     * @param {string} role
     */
    function prior(role) {
      var rows = messages(),
        from =
          Number.isInteger(context.chatIndex) && /** @type {number} */ (context.chatIndex) >= 0
            ? /** @type {number} */ (context.chatIndex) - 1
            : rows.length - 1;
      for (var i = from; i >= 0; i--) if (rows[i] && rows[i].role === role) return messageData(rows[i]);
      return role === 'char' ? opening() : '';
    }
    function opening() {
      var chara = context.character || {},
        fm = Number(context.firstMessageIndex);
      if (fm >= 0) return String((chara.alternateGreetings || chara.alternate_greetings || [])[fm] || '');
      return String(chara.firstMessage || chara.first_mes || '');
    }
    /**
     * Messages as JSON rows, their text rendered. What they write to variables they wrote when they were sent.
     * @param {OpenRecord[]} rows
     * @param {number} depth
     */
    function jsonHistory(rows, depth) {
      var writable = historyWriteAllowed;
      if (context.runVar) historyWriteAllowed = false;
      try {
        return makeArray(
          rows.map(function (row) {
            return JSON.stringify(Object.assign({}, row, { data: hostText(messageData(row), depth) }));
          })
        );
      } finally {
        historyWriteAllowed = writable;
      }
    }

    // Tags and host text such as descriptions or history rows, which upstream passes through
    // risuChatParser again.
    /**
     * @param {unknown} value
     * @param {number} depth
     * @returns {string}
     */
    function evalEmbedded(value, depth) {
      if (!hasMacros(value)) return String(value);
      return evalNodes(parseSource(value), depth + 1);
    }
    // Text of the card's or the chat's own inside this one. Functions it defines end with it.
    /**
     * @param {unknown} value
     * @param {number} depth
     */
    function hostText(value, depth) {
      var functions = state.functions;
      state.functions = Object.assign(Object.create(null), functions);
      try {
        return evalEmbedded(String(value), depth);
      } finally {
        state.functions = functions;
      }
    }

    /**
     * @param {string} tag
     * @param {number} depth
     * @returns {RisuCBSTag}
     */
    function splitTag(tag, depth) {
      var resolved = evalEmbedded(tag, depth),
        colon = resolved.indexOf(':'),
        parts;
      if (colon !== -1 && resolved.charAt(colon + 1) === ':') parts = resolved.split('::');
      else parts = resolved.split(':');
      return { raw: resolved, name: normalizeName(parts[0]), args: parts.slice(1) };
    }

    /**
     * @param {string} name
     * @param {string[]} args
     * @param {RisuCBSMacroNode} node
     * @returns {string}
     */
    function hostValue(name, args, node) {
      if (typeof context.resolveHostMacro === 'function') {
        try {
          var value = context.resolveHostMacro(name, args.slice(), {
            raw: node.raw,
            displaying: context.displaying === true || context.mode === 'display',
            mode: context.mode || '',
          });
          if (value && typeof (/** @type {OpenRecord} */ (value).then) === 'function')
            return fail('ASYNC_HOST_UNSUPPORTED', 'Risu CBS host context must be synchronous: ' + name, node);
          if (value !== undefined && value !== null) return String(value);
        } catch {
          return fail('HOST_CONTEXT_ERROR', 'Risu CBS host context failed: ' + name, node);
        }
      }
      return fail('HOST_CONTEXT_REQUIRED', 'Risu CBS macro requires host context: ' + name, node);
    }

    /** @returns {Date} */
    function currentDate() {
      if (typeof context.onClockRead === 'function') context.onClockRead();
      var source = typeof context.now === 'function' ? context.now() : context.now;
      if (source === undefined || source === null) return new Date();
      return source instanceof Date ? new Date(source.getTime()) : new Date(source);
    }

    /**
     * @param {unknown} format
     * @param {number} timestamp  Milliseconds; 0 for now.
     */
    function dateTimeFormat(format, timestamp) {
      var date = timestamp === undefined || timestamp === null || timestamp === 0 ? currentDate() : new Date(timestamp);
      var main = String(format || '');
      if (!main) return '';
      if (main.charAt(0) === ':') main = main.slice(1);
      if (main.length > 300) return '';
      return main
        .replace(/YYYY/g, String(date.getFullYear()))
        .replace(/YY/g, String(date.getFullYear()).slice(2))
        .replace(/MMMM/g, new Intl.DateTimeFormat('en', { month: 'long' }).format(date))
        .replace(/MMM/g, new Intl.DateTimeFormat('en', { month: 'short' }).format(date))
        .replace(/MM/g, String(date.getMonth() + 1).padStart(2, '0'))
        .replace(
          /DDDD/g,
          String(Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000))
        )
        .replace(/DD/g, String(date.getDate()).padStart(2, '0'))
        .replace(/dddd/g, new Intl.DateTimeFormat('en', { weekday: 'long' }).format(date))
        .replace(/ddd/g, new Intl.DateTimeFormat('en', { weekday: 'short' }).format(date))
        .replace(/HH/g, String(date.getHours()).padStart(2, '0'))
        .replace(/hh/g, String(date.getHours() % 12 || 12).padStart(2, '0'))
        .replace(/mm/g, String(date.getMinutes()).padStart(2, '0'))
        .replace(/ss/g, String(date.getSeconds()).padStart(2, '0'))
        .replace(/X/g, String(Math.floor(date.getTime() / 1000)))
        .replace(/x/g, String(date.getTime()))
        .replace(/A/g, date.getHours() >= 12 ? 'PM' : 'AM');
    }

    /**
     * @param {string} name  Normalized.
     * @param {unknown} entry
     * @returns {string | undefined}
     */
    function renderAsset(name, entry) {
      var url = assetUrl(entry),
        width =
          context.assetWidth === undefined || Number(context.assetWidth) === -1
            ? ''
            : 'max-width:' + context.assetWidth + 'rem;',
        // Primitives read as undefined fields.
        mime = String(
          (entry &&
            (/** @type {OpenRecord} */ (entry).mime ||
              /** @type {OpenRecord} */ (entry).mimeType ||
              /** @type {OpenRecord} */ (entry).type)) ||
            ''
        );
      if (url === undefined || url === null || !ASSET_HTML[name]) return undefined;
      return ASSET_HTML[name](String(url), width, mime, context, name);
    }

    /**
     * An asset macro: what the host resolves, else the asset from the context in display mode, else the tag.
     * @param {RisuCBSMacroNode} node
     * @param {string} name  The DEFERRED spelling.
     * @param {RisuCBSTag} split
     * @returns {string}
     */
    function deferred(node, name, split) {
      var normalized = normalizeName(name),
        assetName = split.args[0] || '',
        entry;
      if (typeof context.resolveAsset === 'function') {
        try {
          var resolved = context.resolveAsset(name === 'raw' ? 'path' : name, assetName, split.args.slice(1));
          if (resolved !== undefined && resolved !== null) {
            if (resolved && typeof (/** @type {OpenRecord} */ (resolved).then) === 'function')
              return fail('ASYNC_ASSET_UNSUPPORTED', 'Risu CBS asset context must be synchronous: ' + name, node);
            if (typeof resolved !== 'object') return String(resolved);
            var rendered = renderAsset(normalized, resolved);
            if (rendered !== undefined) return rendered;
          }
        } catch {
          return fail('ASSET_CONTEXT_ERROR', 'Risu CBS asset context failed: ' + name, node);
        }
      }
      if (
        context.resolveAssets !== true &&
        context.displaying !== true &&
        context.mode !== 'display' &&
        context.mode !== 'back'
      )
        return '{{' + split.raw + '}}';
      if (normalized === 'emotion') entry = findAsset(context.emotionMap, context.emotions, assetName);
      else if (normalized === 'source') entry = findAsset(context.sourceMap, [], assetName);
      else entry = findAsset(context.assetMap, context.assets, assetName);
      resolved = renderAsset(normalized, entry);
      if (resolved !== undefined) return /** @type {string} */ (resolved);
      return '';
    }

    /**
     * {{call::name::args}}: the {{#func}} body with {{arg::i}} filled in, evaluated with this one's functions.
     * @param {RisuCBSMacroNode} node
     * @param {string} raw
     */
    function callFunction(node, raw) {
      var callArgs = raw.split('::').slice(1),
        definition = state.functions[callArgs[0]];
      if (!definition) return node.raw;
      if (callDepth >= CALL_DEPTH) throw callDepthError();
      var functionText = definition.data;
      for (var argumentIndex = 0; argumentIndex < callArgs.length; argumentIndex++)
        functionText = functionText.replaceAll('{{arg::' + argumentIndex + '}}', callArgs[argumentIndex]);
      return evaluateText(
        functionText,
        Object.assign({}, context, {
          _cbsFunctions: state.functions,
          _cbsDepth: callDepth + 1,
          tempVariables: undefined,
          historyEffectStart: undefined,
          rmVar: context.rmVar || !historyWriteAllowed,
        })
      );
    }

    /**
     * @param {RisuCBSMacroNode} node
     * @param {number} depth
     * @returns {string}
     */
    function inline(node, depth) {
      if (node.tag.indexOf('? ') === 0) {
        var expression = evalEmbedded(node.tag.slice(2), depth);
        try {
          return String(calculate(expression, getChatVar, getGlobalVar));
        } catch {
          return '0';
        }
      }
      var parsed = splitTag(node.tag, depth),
        name = parsed.name;
      // A {{return}} inside the tag ends the text before the macro runs.
      if (state.returned) return '';
      // Whatever leaves this macro standing leaves it as upstream does, with the macros inside it rendered.
      if ('{{' + parsed.raw + '}}' !== node.raw) node = Object.assign({}, node, { raw: '{{' + parsed.raw + '}}' });
      // // is doc_only in the fixed upstream registry. The parser preserves
      // its text (after nested CBS evaluation); it is not a closing tag.
      if (parsed.raw.trimStart().indexOf('//') === 0) return '{{' + parsed.raw + '}}';
      // :each is a registered doc-only alias; upstream's block matcher only
      // opens #each, so this spelling remains literal after nested evaluation.
      if (parsed.raw === ':each' || parsed.raw.startsWith(':each::') || parsed.raw.startsWith(':each '))
        return '{{' + parsed.raw + '}}';
      if (parsed.raw.indexOf('call::') === 0) return callFunction(node, parsed.raw);
      var deferredName = named(DEFERRED, name);
      if (INLAY_NAMES.includes(deferredName) && !INLAY_TAG.test(parsed.raw)) return '{{' + parsed.raw + '}}';
      if (deferredName) return deferred(node, deferredName, parsed);
      if (named(UNSUPPORTED, name) || named(UNSUPPORTED_PARSER, name) || node.tag.trim().indexOf('call::') === 0)
        return fail('UNSUPPORTED_MACRO', 'Unsupported Risu CBS macro: ' + node.tag.trim(), node);
      if (!MACROS[name]) return fail('UNKNOWN_MACRO', 'Unknown Risu CBS macro: ' + node.tag.trim(), node);
      return runMacro({
        name: name,
        parsed: parsed,
        node: node,
        depth: depth,
        chara: context.character || {},
        rows: messages(),
      });
    }

    /**
     * @param {RisuCBSMacroCall} call
     * @returns {string}
     */
    function runMacro(call) {
      try {
        return MACROS[call.name](call.parsed.args, x, call);
      } catch (error) {
        var fatal = fatalError(error);
        if (fatal) throw fatal;
        return fail('EVALUATION_ERROR', String((error && /** @type {Error} */ (error).message) || error), call.node);
      }
    }

    /**
     * @param {RisuCBSBlockNode} node
     * @param {number} depth
     * @returns {string}
     */
    function block(node, depth) {
      var kind = node.kind;
      if (kind === '#pure' || kind === '#puredisplay' || kind === '#escape') {
        traceBranch(node, 'raw');
        return rawBlock(node);
      }
      if (kind === '#code') return normalizeCode(evalNodes(node.body, depth + 1));
      if (kind === '#func') {
        var definitionParts = node.tag.trim().split(' ');
        if (definitionParts.length > 1)
          state.functions[definitionParts[1]] = { data: node.bodyRaw.trim(), args: definitionParts.slice(2) };
        return '';
      }
      if (kind === '#if' || kind === '#if_pure') {
        var stateText = evalEmbedded(node.tag, depth).split(' ', 2)[1],
          ifTruthy = stateText === '1' || stateText === 'true';
        traceBranch(node, ifTruthy ? 'body' : 'alternate');
        var ifOut = evalNodes(ifTruthy ? node.body : node.alternate, depth + 1);
        return kind === '#if_pure' ? ifOut : trimLegacy(ifOut);
      }
      if (kind === '#when') return whenBlock(node, depth);
      if (kind === '#each') return eachBlock(node, depth);
      return fail('UNSUPPORTED_BLOCK', 'Unsupported Risu CBS block: ' + node.tag.trim(), node);
    }

    /**
     * @param {RisuCBSBlockNode} node
     * @param {number} depth
     */
    function whenBlock(node, depth) {
      var condition = whenState(evalEmbedded(node.tag, depth), x);
      if (condition.mode === 'legacy' && node.alternateStart >= 0) {
        traceBranch(node, condition.truthy ? 'both' : 'none');
        return condition.truthy
          ? trimLegacy(evalNodes(node.body, depth + 1) + '{{:else}}' + evalNodes(node.alternate, depth + 1))
          : '';
      }
      traceBranch(node, condition.truthy ? 'body' : 'alternate');
      return whenText(node, condition, evalNodes(condition.truthy ? node.body : node.alternate, depth + 1));
    }

    /**
     * @param {RisuCBSBlockNode} node
     * @param {number} depth
     */
    function eachBlock(node, depth) {
      // The list, then the name its items go by, with or without `as` between them.
      var header = evalEmbedded(node.tag, depth)
          .trim()
          .slice(5)
          .trim()
          .replace(/^::keep\s+/, '')
          .replace(/^as\s+/, ''),
        as = header.lastIndexOf(' as '),
        cut = as >= 0 ? as : header.lastIndexOf(' ');
      if (cut < 0) return '';
      var slotKey = '__slot_' + header.slice(cut + (as >= 0 ? 4 : 1)).trim(),
        loopArray = parseArray(header.slice(0, cut));
      if (loopArray.length) traceBranch(node, 'body');
      var output = '';
      for (var j = 0; j < loopArray.length; j++) {
        var old = own(state.temp, slotKey) ? state.temp[slotKey] : undefined,
          had = own(state.temp, slotKey);
        state.temp[slotKey] = valueString(loopArray[j]);
        output += evalNodes(node.body, depth + 1);
        if (had) state.temp[slotKey] = /** @type {string} */ (old);
        else delete state.temp[slotKey];
        if (state.returned) break;
      }
      return output;
    }

    /**
     * @param {RisuCBSMacroNode} node
     * @param {number} depth
     */
    function macroText(node, depth) {
      var tagParts = node.tag.split(/::|:/);
      if (normalizeName(tagParts[0]) !== 'slot') return inline(node, depth);
      var slotKey = '__slot_' + (tagParts[1] || 'slot');
      return own(state.temp, slotKey) ? state.temp[slotKey] : node.raw;
    }

    /**
     * @param {RisuCBSNode} node
     * @param {number} depth
     * @returns {string}
     */
    function nodeText(node, depth) {
      if (node.type === 'text') return node.value;
      if (node.type === 'macro') return macroText(node, depth);
      if (node.type === 'block') return block(node, depth);
      return fail('UNCLOSED_BLOCK', 'Unclosed Risu CBS block: ' + node.tag.trim(), node);
    }

    /**
     * @param {RisuCBSNode[]} nodes
     * @param {number} depth
     */
    function evalNodes(nodes, depth) {
      var frame = { output: '' };
      state.outputFrames.push(frame);
      for (var i = 0; i < nodes.length && !state.returned; i++) evalNode(frame, nodes[i], depth);
      state.outputFrames.pop();
      return frame.output;
    }

    // Appends one node's text to `frame`. Macros such as bkspc rewrite the frame while they run, so the
    // node's text is computed before it is appended.
    /**
     * @param {{output: string}} frame
     * @param {RisuCBSNode} node
     * @param {number} depth
     */
    function evalNode(frame, node, depth) {
      var traced = !!tracedNodes && tracedNodes.has(node),
        traceStart = frame.output.length,
        previousTrace = traceParent,
        previousHistoryWrite = historyWriteAllowed,
        traceNode =
          outputTrace && traced
            ? {
                source: sourceText.slice(node.start, node.end),
                text: '',
                macro: node.type !== 'text',
                start: node.start,
                end: node.end,
                children: [],
              }
            : null;
      if (traced && Number.isFinite(context.historyEffectStart))
        historyWriteAllowed = node.end > /** @type {number} */ (context.historyEffectStart);
      if (traceNode) {
        (traceParent ? traceParent.children : /** @type {RisuHistoryTraceRow[]} */ (outputTrace)).push(traceNode);
        traceParent = traceNode;
      }
      try {
        var nodeOutput = nodeText(node, depth);
        frame.output += nodeOutput;
      } catch (error) {
        var fatal = fatalError(error);
        if (fatal) throw fatal;
        frame.output += fail(
          'EVALUATION_ERROR',
          String((error && /** @type {Error} */ (error).message) || error),
          node
        );
      } finally {
        historyWriteAllowed = previousHistoryWrite;
        if (traceNode) {
          traceNode.text = frame.output.slice(traceStart);
          traceParent = previousTrace;
        }
      }
    }

    // Every block of the tree (for branch tracing), or every node (for output and history tracing).
    /**
     * @param {RisuCBSNode[]} nodes
     * @param {Set<RisuCBSNode>} into
     * @param {boolean} blocksOnly
     */
    function collectNodes(nodes, into, blocksOnly) {
      var pending = nodes.slice();
      while (pending.length) {
        // Read as a block: only blocks have a body.
        var node = /** @type {RisuCBSBlockNode} */ (pending.pop());
        if (blocksOnly && node.type !== 'block') continue;
        into.add(node);
        if (!node.body) continue;
        for (var i = 0; i < node.body.length; i++) pending.push(node.body[i]);
        for (var j = 0; j < node.alternate.length; j++) pending.push(node.alternate[j]);
      }
    }

    // The evaluation's readers, as the macro table sees them.
    /** @type {RisuCBSEvaluation} */
    var x = {
      context: context,
      state: state,
      fail: fail,
      getChatVar: getChatVar,
      setChatVar: setChatVar,
      getGlobalVar: getGlobalVar,
      prior: prior,
      opening: opening,
      jsonHistory: jsonHistory,
      hostText: hostText,
      hostValue: hostValue,
      currentDate: currentDate,
      dateTimeFormat: dateTimeFormat,
      historyWritable: function () {
        return historyWriteAllowed;
      },
    };

    var sourceText = String(text === undefined || text === null ? '' : text),
      rootNodes = parseSource(sourceText);
    if (branchTrace) collectNodes(rootNodes, (rootBlocks = new Set()), true);
    if (tracedNodes) collectNodes(rootNodes, tracedNodes, false);
    var result = evalNodes(rootNodes, 1);
    if (state.returned && outputTrace) traceWhole(outputTrace, sourceText, state.returnValue);
    var output = state.returned ? state.returnValue : result;
    // What a function returns stays escaped until the outermost evaluation.
    if (callDepth) return output;
    if (outputTrace)
      (function restore(/** @type {RisuHistoryTraceRow[]} */ rows) {
        rows.forEach(function (row) {
          row.text = unescapeText(String(row.text));
          restore(row.children);
        });
      })(outputTrace);
    return unescapeText(String(output));
  }

  var supported = Object.freeze({
    blocks: BLOCKS.slice(),
    variables: [
      'tempvar',
      'gettempvar',
      'settempvar',
      'return',
      'getvar',
      'getglobalvar',
      'setvar',
      'addvar',
      'setdefaultvar',
      'slot',
    ],
    conditions: ['#when keep/legacy/not/and/or/is/isnot/>/>=/</<=/var/toggle/vis/visnot/tis/tisnot', '#if', '#if_pure'],
    strings: [
      'startswith',
      'endswith',
      'contains',
      'replace',
      'split',
      'join',
      'spread',
      'trim',
      'length',
      'lower',
      'upper',
      'capitalize',
      'reverse',
      'unicodeencode',
      'unicodedecode',
      'u',
      'ue',
    ],
    arrays: [
      'arraylength',
      'arrayelement',
      'dictelement',
      'objectelement',
      'element',
      'arrayshift',
      'arraypop',
      'arraypush',
      'arraysplice',
      'arrayassert',
      'objectassert',
      'makearray',
      'makedict',
      'filter',
      'range',
    ],
    math: [
      'calc',
      '?',
      'equal',
      'notequal',
      'greater',
      'less',
      'greaterequal',
      'lessequal',
      'and',
      'or',
      'not',
      'round',
      'floor',
      'ceil',
      'abs',
      'remaind',
      'pow',
      'tonumber',
      'fixnum',
      'all',
      'any',
      'min',
      'max',
      'sum',
      'average',
      'fromhex',
      'tohex',
    ],
    context: [
      'char',
      'user',
      'role',
      'isfirstmsg',
      'personality',
      'description',
      'scenario',
      'exampledialogue',
      'persona',
      'mainprompt',
      'jb',
      'globalnote',
      'authornote',
      'chatindex',
      'firstmsgindex',
      'previouscharchat',
      'previoususerchat',
      'lastmessage',
      'lastmessageid',
      'previouschatlog',
      'history',
      'userhistory',
      'charhistory',
      'emotionlist',
      'assetlist',
    ],
    injectedRandomness: ['random', 'randint'],
    stableSelection: ['pick'],
    escapes: ['br', 'cbr', 'decbo', 'decbc', 'bo', 'bc', ';', ':', '(', ')', '<', '>'],
  });

  /** @param {RisuCBSNode[] | null | undefined} nodes */
  function templateBlockCount(nodes) {
    var total = 0;
    (nodes || []).forEach(function (node) {
      if (node.type !== 'block') return;
      total += 1 + templateBlockCount(node.body) + templateBlockCount(node.alternate);
    });
    return total;
  }
  /**
   * One level of a tree: its blocks, and the runs of other nodes before, between and after them.
   * @param {RisuCBSNode[] | null | undefined} nodes
   * @returns {RisuCBSLevel}
   */
  function templateLevel(nodes) {
    var /** @type {Array<{start: number, end: number} | null>} */ segments = [],
      /** @type {RisuCBSBlockNode[]} */ blocks = [],
      /** @type {{start: number, end: number} | null} */ current = null;
    (nodes || []).forEach(function (node) {
      if (node.type === 'block') {
        segments.push(current);
        current = null;
        blocks.push(node);
        return;
      }
      if (current) current.end = node.end;
      else current = { start: node.start, end: node.end };
    });
    segments.push(current);
    return { segments: segments, blocks: blocks };
  }
  // Which spans of a Risu template the reader actually sees under the current options. The adopted
  // branch of every block comes from a real evaluation, never from a second condition parser, so
  // tempvar/setvar order and host macros decide it exactly as the displayed text does. When an
  // earlier text is supplied, its identically shaped tree is walked in lockstep so each visible span
  // can be paired with the same span before it was rewritten.
  /** @type {RisuCBSApi['visibleSpans']} */
  function visibleSpans(text, context, earlier) {
    if (!text || !hasMacros(text)) return null;
    var source = String(text),
      tree = parseSource(source);
    if (!templateBlockCount(tree)) return null;
    var /** @type {RisuCBSBranchRow[]} */ trace = [];
    try {
      evaluateText(source, Object.assign({}, context || {}, { branchTrace: trace }));
    } catch (error) {
      var fatal = fatalError(error);
      // The reader sees the error, and nothing of the text.
      if (fatal && fatal.code === 'CALL_DEPTH') return [];
      throw error;
    }
    var /** @type {Record<string, RisuCBSBranch>} */ adopted = Object.create(null);
    trace.forEach(function (row) {
      // A block inside a loop may take a different branch each time round.
      var key = row.start + ':' + row.end,
        before = adopted[key];
      if (!before || before === 'none') adopted[key] = row.branch;
      else if (row.branch !== 'none' && row.branch !== before) adopted[key] = 'both';
    });
    var earlierText = typeof earlier === 'string' ? earlier : '',
      earlierTree = earlierText && earlierText !== source ? parseSource(earlierText) : null,
      /** @type {RisuCBSVisibleSpan[]} */ spans = [];
    /**
     * @param {{start: number, end: number}} span
     * @param {{start: number, end: number} | null} other
     */
    function pair(span, other) {
      return {
        start: span.start,
        end: span.end,
        earlierStart: other ? other.start : -1,
        earlierEnd: other ? other.end : -1,
      };
    }
    /**
     * @param {RisuCBSNode[]} nodes
     * @param {RisuCBSNode[] | null} otherNodes
     */
    function walk(nodes, otherNodes) {
      var level = templateLevel(nodes),
        otherLevel = otherNodes ? templateLevel(otherNodes) : null,
        aligned = !!otherLevel && otherLevel.blocks.length === level.blocks.length;
      for (var i = 0; i < level.segments.length; i++) {
        if (level.segments[i])
          spans.push(
            pair(
              /** @type {{start: number, end: number}} */ (level.segments[i]),
              aligned ? /** @type {RisuCBSLevel} */ (otherLevel).segments[i] : null
            )
          );
        if (i >= level.blocks.length) continue;
        var block = level.blocks[i];
        // otherLevel is set whenever aligned is true.
        walkBlock(
          block,
          aligned && /** @type {RisuCBSLevel} */ (otherLevel).blocks[i].kind === block.kind
            ? /** @type {RisuCBSLevel} */ (otherLevel).blocks[i]
            : null
        );
      }
    }
    /**
     * The visible parts of `block` under the branch the evaluation adopted; `other` is its earlier twin.
     * @param {RisuCBSBlockNode} block
     * @param {RisuCBSBlockNode | null} other
     */
    function walkBlock(block, other) {
      var branch = adopted[block.start + ':' + block.end];
      if (!branch || branch === 'none') return;
      if (branch === 'raw') {
        if (block.bodyEnd > block.bodyStart)
          spans.push(
            pair(
              { start: block.bodyStart, end: block.bodyEnd },
              other && other.bodyEnd > other.bodyStart ? { start: other.bodyStart, end: other.bodyEnd } : null
            )
          );
        return;
      }
      if (branch === 'body' || branch === 'both') walk(block.body, other ? other.body : null);
      if (branch === 'alternate' || branch === 'both') walk(block.alternate, other ? other.alternate : null);
    }
    walk(tree, earlierTree);
    return spans;
  }
  g.YeyuRisuCBS = Object.freeze({
    inlayTokenSource: '\\{\\{' + INLAY_TOKEN_BODY + '\\}\\}',
    // evaluate reads a missing context as empty.
    evaluate: /** @type {RisuCBSApi['evaluate']} */ (evaluate),
    parse: parseSource,
    hasMacros: hasMacros,
    visibleSpans: visibleSpans,
    templateBlockCount: templateBlockCount,
    pickHashRand: pickRandom,
    calculate: calculate,
    Error: RisuCBSError,
    capabilities: Object.freeze({
      supported: supported,
      supportedOfficialMacros: SUPPORTED_OFFICIAL.slice(),
      deferredOfficialMacros: DEFERRED.filter(function (name) {
        return name !== 'raw';
      }),
      deferredDisplayMacros: DEFERRED.slice(),
      hostContextMacros: HOST_CONTEXT.slice(),
      docOnlyOfficialMacros: DOC_ONLY.slice(),
      unsupportedOfficialMacros: UNSUPPORTED.slice(),
      supportedParserConstructs: ['#func', 'call', '#code'],
      unsupportedParserConstructs: UNSUPPORTED_PARSER.slice(),
    }),
  });
}

installYeyuRisuCBS(typeof window !== 'undefined' ? window : globalThis);
(typeof window !== 'undefined' ? window : globalThis).YeyuRisuCBSInstaller = installYeyuRisuCBS;
