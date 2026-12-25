// Side-effect-free text, markup, colour and translation helpers shared by the app and the regex Worker.
/**
 * A JSON object or array of stored user data (settings, presets), read and written key by key.
 * @typedef {OpenRecord} PureJsonNode
 */
/**
 * A source object to merge onto `target` over `base`, or the marker that its subtree is done.
 * @typedef {{ target: PureJsonNode, base: PureJsonNode, source: PureJsonNode, exit?: undefined }
 *   | { exit: true, source: PureJsonNode, target?: undefined, base?: undefined }} PureMergeFrame
 */
/** @typedef {{ found: true, complete: boolean, value: string, fieldName: string }} PureJsonFieldHit */
/**
 * `complete` is false while the string value is still cut off by the end of the stream.
 * @typedef {PureJsonFieldHit | { found: false, complete: false, value: '' }} PureJsonFieldResult
 */
/**
 * A decoded JSON string; `end` follows its closing quote, or is where decoding stopped when the text
 * cuts it off.
 * @typedef {{ complete: boolean, value: string, end: number }} PureJsonString
 */
/**
 * An object member: `value` holds a string value and is null for any other kind. `end` follows the
 * value, or is -1 when the text ends inside it.
 * @typedef {{ key: string, value: PureJsonString | null, end: number }} PureJsonMember
 */
/** @typedef {'' | 'source-placeholder' | 'hidden-trigger' | 'natural-fence'} PureSlotKind */
/**
 * A fragment that protectTranslationMarkup hid behind `token`.
 * @typedef {{ token: string, value: string, kind: PureSlotKind }} PureTranslationSlot
 */
/**
 * Shared by the calls for the spans of one request.
 * @typedef {Object} PureProtectOptions
 * @property {PureTranslationSlot[]} [slots]
 * @property {{ value: number }} [nextIndex]  The next free slot number.
 * @property {RegExp[]} [patterns]  Host control strings to hide; a spent pattern without `g` is removed.
 */
/** @typedef {{ source: string, slots: PureTranslationSlot[] }} PureProtectedText */
/** @typedef {{ text: string, missing: PureTranslationSlot[] }} PureRestoredText */
/** @typedef {{ done: true } | { data: unknown } | { invalid: string }} PureSseEvent */
/** @typedef {{ keepCodeBodies?: boolean, keepImageLabels?: boolean }} PureReadableOptions */
/** @typedef {{ width?: string, height?: string, radius?: string }} PureImagePresentation */
/**
 * An image written in message text as Markdown or `<img>`.
 * @typedef {Object} PureImageRef
 * @property {number} start
 * @property {number} end  The markup's offsets in the text.
 * @property {string} alt
 * @property {string} url
 * @property {string} width
 * @property {string} height
 * @property {string} radius
 * @property {string} kind
 */
/** @typedef {{ original: string, cleaned: string, removed: string[], changed: boolean }} PureCleanedNotes */
/**
 * Alpha-weighted averages over the visible pixels; null when no pixel is visible.
 * `peak` is the brightest spot about one character wide, null when the picture's width is unknown.
 * @typedef {{ luminance: number | null, tone: number | null, lightRatio: number, peak?: string | null }} PureImageMetrics
 */
/** @typedef {Pick<PureImageMetrics, 'tone' | 'lightRatio'>} PureThemeMetrics */
/** @typedef {'light' | 'dark'} PureThemeMode */
/** @typedef {{ L: number, a: number, b: number }} PureOklab */
/** @typedef {{ L: number, C: number, H: number }} PureOklch */
/** @typedef {{ weight: number, strongWeight: number, variants: Map<string, number> }} PureColorBucket */
/**
 * The most common exact colour of one quantized bucket.
 * @typedef {Object} PurePalettePoint
 * @property {number} r
 * @property {number} g
 * @property {number} b
 * @property {string} hex
 * @property {PureOklab} lab
 * @property {number} L
 * @property {number} chroma
 * @property {number} hue
 * @property {number} saturation
 * @property {number} weight
 * @property {number} strongWeight
 */
/**
 * @typedef {Object} PurePaletteCluster
 * @property {string} hex
 * @property {number} weight
 * @property {number} strongWeight
 * @property {number} share
 * @property {number} support
 * @property {number} L
 * @property {number} chroma
 * @property {number} hue
 * @property {number} saturation
 * @property {boolean} strong
 * @property {PureOklab} lab
 */
/** @typedef {PurePaletteCluster & { score: number }} PureScoredCluster */
/**
 * @typedef {Object} PurePaletteClusterSummary
 * @property {string} hex
 * @property {number} share
 * @property {number} support
 * @property {number} chroma
 * @property {number} saturation
 * @property {number} hue
 * @property {boolean} strong
 * @property {number} score
 */
/**
 * @typedef {Object} PurePalette
 * @property {string[]} colors
 * @property {string[]} sourceColors
 * @property {string[]} semanticColors
 * @property {string[]} field  The colours of the four screen quadrants.
 * @property {PureImageMetrics} metrics
 * @property {boolean} neutral
 * @property {'neutral' | 'chromatic' | 'pastel'} colorSource
 * @property {boolean} lowChromaIgnored
 * @property {PurePaletteClusterSummary[]} clusters
 * @property {number} sampleCount
 * @property {number} paletteConfidence
 * @property {number} algorithmVersion
 */
/** @typedef {{ hex?: unknown }} PureHexRow */
/** @typedef {{ content: string, reasoning: string }} PureReasoningSplit */
/**
 * @typedef {Object} PureParticipant
 * @property {string} id
 * @property {string} canonicalName
 * @property {string} originalName
 * @property {string[]} aliases
 * @property {number} confidence  0 to 1.
 * @property {string[]} sources
 */
/** @typedef {{ key?: string, name: string, score: number, sources: string[] }} PureParticipantRow */
/** @typedef {'code' | 'bracket' | 'paren' | 'quote' | 'bold' | 'narration'} PureMarkType */
/**
 * A run of message text: plain, or one marked span with its markers. An `open` span's closing
 * marker has not streamed in yet.
 * @typedef {{ type: 'plain', text: string, open?: undefined, marker?: undefined }
 *   | { type: PureMarkType, text: string, open: boolean, marker: string }} PureSegment
 */
/** @typedef {{ end: number, type: PureMarkType, marker: string, open?: true }} PureSegmentPair */
/** @typedef {{ start: number, end: number }} PureRange */
/**
 * One source line; an opaque line never starts a block.
 * @typedef {{ text: string, opaque: boolean }} PureMarkdownLine
 */
/** @typedef {{ indent: number, ordered: boolean, number: number | null, text: string }} PureListMarker */
/** @typedef {{ text: string, lists: PureMarkdownList[] }} PureMarkdownListItem */
/** @typedef {{ type: 'list', ordered: boolean, start: number | null, items: PureMarkdownListItem[] }} PureMarkdownList */
/** @typedef {'' | 'left' | 'center' | 'right'} PureTableAlign */
/** @typedef {{ type: 'table', align: PureTableAlign[], head: string[], rows: string[][] }} PureMarkdownTable */
/**
 * @typedef {{ type: 'text', text: string } | { type: 'rule' } | { type: 'heading', level: number, text: string }
 *   | PureMarkdownTable | { type: 'quote', blocks: PureMarkdownBlock[] } | PureMarkdownList} PureMarkdownBlock
 */
/** @typedef {{ includeOpen?: boolean, leadInline?: boolean, trailInline?: boolean }} PureMarkdownBlockOptions */
/** @typedef {{ raw: string, label: string, url: string }} PureMarkdownLink */
/**
 * `text` has every link replaced by a private-use slot holding its index in `links`.
 * @typedef {{ text: string, links: PureMarkdownLink[] }} PureLinkedText
 */
/**
 * @typedef {Object} PureApi
 * @property {(raw: unknown, fieldName: string | string[]) => PureJsonFieldResult} extractJsonStringField
 *   With a list of names, the first one that has a value wins.
 * @property {(source: unknown, options?: PureProtectOptions) => PureProtectedText} protectTranslationMarkup
 * @property {(index: number) => string} translationPartToken
 * @property {(text: unknown, count: number) => string[] | null} splitTranslationParts
 * @property {(value: unknown, slots: PureTranslationSlot[] | null | undefined) => PureRestoredText} restoreTranslationMarkup
 * @property {(value: unknown, original: unknown) => boolean} translationPlaceholderResidue
 * @property {(value: unknown) => string} translationComparableText
 * @property {(base: unknown, src: unknown) => PureJsonNode} deepMerge
 * @property {(text: unknown) => number} estTokens
 * @property {(text: string | null | undefined, maxTokens: number | string) => string} trimToTokenBudget
 * @property {(text: unknown) => string} sanitizeText
 * @property {(buffer: unknown) => { events: PureSseEvent[], rest: string }} parseSSEBuffer
 * @property {(logic: unknown, results: unknown[] | null | undefined) => boolean} worldBookSelectiveMatch
 * @property {(seed: unknown) => number} stablePercent  0 to 99.99.
 * @property {(text: unknown) => number} visibleCharacterCount
 * @property {(text: unknown, options?: PureReadableOptions) => string} readableMessageText
 * @property {(text: unknown, keyword: unknown, limit?: number) => string} matchSnippetHtml
 * @property {(value: unknown) => string} decodeAttrText
 * @property {(value: unknown) => string} escapeHtmlAttr
 * @property {(value: unknown) => string} inlineJsArg
 * @property {Readonly<Record<string, string>>} mediaTypes  MIME type of every media extension cards may use.
 * @property {(text: unknown) => string} trimToStartSentence  The text after its first sentence.
 * @property {(text: unknown) => string} trimToEndSentence  The text up to the end of its last whole sentence.
 * @property {(value: unknown, allowBlob?: boolean) => string} safeImageSource
 * @property {(value: unknown) => string} remoteImageUrl
 * @property {(width: unknown, height: unknown, radius: unknown) => PureImagePresentation} safeImagePresentation
 * @property {(text: unknown) => PureImageRef[]} extractImageRefs
 * @property {(text: unknown) => PureCleanedNotes} cleanCreatorNotes
 * @property {(value: unknown) => string} safeColor
 * @property {(data: ArrayLike<number> | null | undefined) => PureImageMetrics} analyzeImagePixels  RGBA bytes.
 * @property {(data: ArrayLike<number> | null | undefined, width: number) => PurePalette} analyzePerceptualPalette
 * @property {(clusters: PureHexRow[] | null | undefined) => string[]} buildSemanticPalette
 * @property {(hues: unknown, minGap?: number, maxShift?: number) => number[]} spreadHues
 * @property {(hue: number) => string} identityColor
 * @property {(id: unknown, occupiedHues: unknown) => number} identityHue
 * @property {(hex: unknown) => number | null} colorHue
 * @property {(value: unknown) => PureReasoningSplit} splitReasoningContent
 * @property {(text: string, from: number, name: string, anyName?: boolean) => number} reasoningBlockEnd
 * @property {(text: string) => { start: number, end: number } | null} reasoningAnswerMarker
 * @property {(r: number, g: number, b: number) => PureOklch} rgbToOklch
 * @property {(L: number, C: number, H: number) => string} oklchToHex
 * @property {(foreground: string, background: string) => number} contrastRatio
 * @property {(mode: string | null | undefined, metrics: PureThemeMetrics | number | null | undefined) => PureThemeMode} resolveThemeMode
 * @property {<T extends { name?: unknown }>(sessions: T[] | null | undefined, query: unknown) => T[]} filterSessions
 * @property {(value: object | null | undefined) => PureJsonNode} redactExportCredentials  A scrubbed JSON copy.
 * @property {(values: unknown, max: number) => string[]} uniqueTextList  Every entry when max is not positive.
 * @property {(value: unknown) => boolean} hasCjk
 * @property {(card: OpenRecord | null | undefined) => PureParticipant[]} extractParticipantRegistry
 * @property {(text: string, includeOpen?: boolean) => PureSegment[]} semanticSegments
 * @property {(text: string | null | undefined, options?: PureMarkdownBlockOptions) => PureMarkdownBlock[]} markdownBlocks
 * @property {(text: string | null | undefined, includeOpen?: boolean) => PureLinkedText} markdownLinks
 */
(function (g) {
  'use strict';
  // Only __proto__ would rewire the merged object's prototype; constructor/prototype are ordinary data keys.
  var BLOCKED_KEY = '__proto__';
  /** @param {{ size?: unknown, arrayBuffer?: unknown, slice?: unknown }} value  Any object. */
  function isMediaBlob(value) {
    return !!(
      value &&
      typeof value === 'object' &&
      typeof value.size === 'number' &&
      typeof value.arrayBuffer === 'function' &&
      typeof value.slice === 'function'
    );
  }
  /**
   * @param {unknown} value
   * @returns {value is PureJsonNode}
   */
  function mergeObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) && !isMediaBlob(value);
  }
  /**
   * @param {unknown} value
   * @returns {PureJsonNode}
   */
  function copyMergeBase(value) {
    var /** @type {PureJsonNode} */ out = {};
    if (!mergeObject(value)) return out;
    Object.keys(value).forEach(function (key) {
      if (key !== BLOCKED_KEY) out[key] = value[key];
    });
    return out;
  }
  /** @type {PureApi['deepMerge']} */
  function deepMerge(base, src) {
    var result = copyMergeBase(base);
    if (!mergeObject(src)) return result;
    var /** @type {WeakSet<PureJsonNode>} */ active = new WeakSet(),
      /** @type {PureMergeFrame[]} */ stack = [{ target: result, base: mergeObject(base) ? base : {}, source: src }];
    while (stack.length) {
      // The loop condition guarantees a frame.
      var frame = /** @type {PureMergeFrame} */ (stack.pop());
      if (frame.exit) {
        active.delete(frame.source);
        continue;
      }
      if (active.has(frame.source)) throw new Error('数据包含循环对象引用，无法安全合并');
      active.add(frame.source);
      stack.push({ exit: true, source: frame.source });
      var keys = Object.keys(frame.source);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        if (key === BLOCKED_KEY) continue;
        var value = frame.source[key],
          baseValue = Object.prototype.hasOwnProperty.call(frame.base, key) ? frame.base[key] : undefined;
        if (mergeObject(value)) {
          var childBase = mergeObject(baseValue) ? baseValue : {},
            child = copyMergeBase(childBase);
          frame.target[key] = child;
          stack.push({ target: child, base: childBase, source: value });
        } else frame.target[key] = value;
      }
    }
    return result;
  }
  // The regex Worker receives this function as source text, so everything it uses lives inside it.
  /** @type {PureApi['estTokens']} */
  function estTokens(text) {
    // Inclusive [low, high] code point pairs.
    var cjk = [0x3400, 0x9fff, 0xf900, 0xfaff, 0x20000, 0x2fa1f, 0x3040, 0x30ff, 0x1100, 0x11ff, 0xac00, 0xd7af],
      word = [0x30, 0x39, 0x41, 0x5a, 0x61, 0x7a, 0xc0, 0x24f],
      wideSymbols = [0x2000, 0x2bff, 0x3000, 0x303f, 0xfe00, 0xfe0f, 0xff00, 0xffef],
      chars = Array.from(String(text || '')),
      total = 0;
    /**
     * @param {number} code
     * @param {number[]} ranges
     */
    function within(code, ranges) {
      for (var i = 0; i < ranges.length; i += 2) if (code >= ranges[i] && code <= ranges[i + 1]) return true;
      return false;
    }
    chars.forEach(function (char) {
      // Array.from splits a string into non-empty code points.
      var code = /** @type {number} */ (char.codePointAt(0));
      if (within(code, cjk)) total += 0.6;
      else if (within(code, word)) total += 0.25;
      else if (/\s/.test(char)) total += 0.05;
      // Measured against DeepSeek-V3 and o200k: ASCII punctuation in HTML, CSS and JSON costs about 0.7
      // a token, CJK and general punctuation, symbols and BMP emoji about one, and astral emoji more.
      else if (code <= 0x7f) total += 0.7;
      else if (code > 0xffff) total += 2;
      else if (within(code, wideSymbols)) total += 1;
      else total += 0.6;
    });
    return Math.ceil(total);
  }
  /** @type {PureApi['trimToTokenBudget']} */
  function trimToTokenBudget(text, maxTokens) {
    text = String(text || '');
    // parseInt reads a number through its string form.
    maxTokens = parseInt(/** @type {string} */ (maxTokens)) || 0;
    if (maxTokens <= 0 || estTokens(text) <= maxTokens) return text;
    var chars = Array.from(text),
      suffix = '…',
      low = 0,
      high = chars.length,
      best = '';
    while (low <= high) {
      var mid = Math.floor((low + high) / 2),
        candidate = chars.slice(0, mid).join('') + suffix;
      if (estTokens(candidate) <= maxTokens) {
        best = candidate;
        low = mid + 1;
      } else high = mid - 1;
    }
    return best || suffix;
  }
  /** @type {PureApi['sanitizeText']} */
  function sanitizeText(text) {
    return String(text == null ? '' : text);
  }
  /** @type {PureApi['parseSSEBuffer']} */
  function parseSSEBuffer(buffer) {
    var /** @type {PureSseEvent[]} */ events = [],
      parts = String(buffer || '').split(/\r?\n\r?\n/),
      rest = parts.pop() || '';
    parts.forEach(function (block) {
      var data = block
        .split(/\r?\n/)
        .filter(function (x) {
          return /^data:/.test(x);
        })
        .map(function (x) {
          return x.slice(5).replace(/^ /, '');
        })
        .join('\n');
      if (!data) return;
      if (data === '[DONE]') events.push({ done: true });
      else {
        try {
          events.push({ data: JSON.parse(data) });
        } catch {
          events.push({ invalid: data });
        }
      }
    });
    return { events: events, rest: rest };
  }
  /** @type {PureApi['worldBookSelectiveMatch']} */
  function worldBookSelectiveMatch(logic, results) {
    results = Array.isArray(results) ? results.map(Boolean) : [];
    if (!results.length) return true;
    var value = String(logic == null ? 0 : logic)
      .toLowerCase()
      .replace(/[\s_-]+/g, '');
    if (value === '1' || value === 'notall') return !results.every(Boolean);
    if (value === '2' || value === 'notany') return !results.some(Boolean);
    if (value === '3' || value === 'andall' || value === 'all') return results.every(Boolean);
    return results.some(Boolean);
  }
  /** @type {PureApi['stablePercent']} */
  function stablePercent(seed) {
    var s = String(seed || ''),
      h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 10000) / 100;
  }
  // The part of a message a reader actually reads. The visible-character budget and message search
  // share stripping rules, with the existing generation budget retaining code bodies and image labels.
  /** @type {PureApi['readableMessageText']} */
  function readableMessageText(text, options) {
    var value = String(text || '');
    if (!options || options.keepCodeBodies !== true)
      value = value
        .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '\n')
        // Markdown fence rules: both delimiters own a line and the closing run repeats the opening
        // character, so a ``` written inside the block's own code does not end it early.
        .replace(
          /^[ \t]{0,3}(`{3,}|~{3,})[^\r\n]*(?:[\s\S]*?\r?\n[ \t]{0,3}\1[`~]*[ \t]*(?=\r?\n|$)|[\s\S]*$)/gm,
          '\n'
        );
    return (
      value
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        // Markdown image labels become <img alt>; they are not body text while the image renders.
        // Removing the whole token also keeps asset names and addresses out of message search. A
        // caption written beside the image (including figcaption text) remains in the normal flow.
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, options && options.keepImageLabels === true ? '$1' : '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        // Only a real fence line is dropped; a run of backticks inside a retained code body is text.
        .replace(/^[ \t]{0,3}(?:`{3,}|~{3,})[^\r\n]*\r?\n?/gm, '')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/^\s{0,3}(?:#{1,6}|>|[-+])\s?/gm, '')
        .replace(/[\*_~]/g, '')
        .replace(/<[^>]+>/g, '')
    );
  }
  /** @type {PureApi['visibleCharacterCount']} */
  function visibleCharacterCount(text) {
    return Array.from(readableMessageText(text, { keepCodeBodies: true, keepImageLabels: true }).replace(/\s+/gu, ''))
      .length;
  }
  /**
   * @param {string} text
   * @param {number} at
   */
  function snippetCut(text, at) {
    var code = text.charCodeAt(at);
    // Cutting between a surrogate pair would leave half a character in the snippet.
    return code >= 0xdc00 && code <= 0xdfff ? at + 1 : at;
  }
  /**
   * @param {string} source
   * @param {string} needle
   * @returns {{ at: number, end: number } | null}
   */
  function snippetMatch(source, needle) {
    if (!needle) return null;
    var foldedSource = source.toLowerCase(),
      foldedNeedle = needle.toLowerCase();
    // Lowercasing that keeps every code unit in place lets folded offsets index the original text.
    if (foldedSource.length === source.length && foldedNeedle.length === needle.length) {
      var at = foldedSource.indexOf(foldedNeedle);
      return at < 0 ? null : { at: at, end: at + needle.length };
    }
    var found = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').exec(source);
    return found ? { at: found.index, end: found.index + found[0].length } : null;
  }
  /** @type {PureApi['matchSnippetHtml']} */
  function matchSnippetHtml(text, keyword, limit) {
    var source = String(text == null ? '' : text)
        .replace(/\s+/g, ' ')
        .trim(),
      needle = String(keyword == null ? '' : keyword),
      budget = Math.max(24, Math.floor(Number(limit) || 100)),
      match = snippetMatch(source, needle);
    if (!match) {
      var plainEnd = snippetCut(source, Math.min(source.length, budget));
      return escapeHtmlAttr(source.slice(0, plainEnd)) + (plainEnd < source.length ? '…' : '');
    }
    var at = match.at,
      matchEnd = match.end,
      rest = Math.max(0, budget - (matchEnd - at)),
      after = Math.min(source.length - matchEnd, Math.floor(rest / 2)),
      before = Math.min(at, rest - after),
      start = snippetCut(source, at - before),
      end = snippetCut(source, matchEnd + Math.min(source.length - matchEnd, rest - before));
    return (
      (start > 0 ? '…' : '') +
      escapeHtmlAttr(source.slice(start, at)) +
      '<mark>' +
      escapeHtmlAttr(source.slice(at, matchEnd)) +
      '</mark>' +
      escapeHtmlAttr(source.slice(matchEnd, end)) +
      (end < source.length ? '…' : '')
    );
  }
  /** @type {PureApi['escapeHtmlAttr']} */
  function escapeHtmlAttr(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  /** @type {PureApi['inlineJsArg']} */
  function inlineJsArg(value) {
    return escapeHtmlAttr(
      JSON.stringify(String(value == null ? '' : value))
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
    );
  }
  // The one list of media formats a card, CHARX archive or expression pack may carry. The first extension
  // listed for a type is the one an asset of that type is saved under.
  /** @type {PureApi['mediaTypes']} */
  var MEDIA_TYPES = Object.freeze({
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      apng: 'image/apng',
      bmp: 'image/bmp',
      jfif: 'image/jpeg',
      avif: 'image/avif',
      mp4: 'video/mp4',
      webm: 'video/webm',
      avi: 'video/x-msvideo',
      m4p: 'video/mp4',
      m4v: 'video/x-m4v',
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      ogg: 'audio/ogg',
    }),
    IMAGE_DATA_URL = new RegExp(
      '^data:(?:' +
        Object.values(MEDIA_TYPES)
          .filter(function (mime) {
            return mime.startsWith('image/');
          })
          .concat('image/jpg')
          .join('|') +
        ');base64,[a-zA-Z0-9+/=\\s]+$',
      'i'
    );
  /** @type {PureApi['safeImageSource']} */
  function safeImageSource(value, allowBlob) {
    var src = String(value || '').trim();
    if (!src) return '';
    if (allowBlob && /^blob:[^\s]+$/i.test(src)) return src;
    if (/^file:\/\/\/android_asset\/[a-zA-Z0-9_./-]+$/i.test(src) && src.indexOf('..') < 0) return src;
    if (IMAGE_DATA_URL.test(src)) return src;
    return '';
  }
  /** @type {PureApi['remoteImageUrl']} */
  function remoteImageUrl(value) {
    var src = String(value || '').trim();
    return /^https?:\/\/[^\s<>"']+$/i.test(src) ? src : '';
  }
  /**
   * A length in pixels as markup (`40`) or a style (`40px`) gives it; '' for anything else.
   * @param {string} value
   */
  function pixels(value) {
    var match = value.match(/^(\d{1,4})(?:\.\d+)?(?:px)?$/i);
    return match && Number(match[1]) ? Number(match[1]) + 'px' : '';
  }
  /** @type {PureApi['safeImagePresentation']} */
  function safeImagePresentation(width, height, radius) {
    var w = String(width == null ? '' : width).trim(),
      r = String(radius == null ? '' : radius).trim(),
      /** @type {PureImagePresentation} */ out = {};
    var wm = w.match(/^(\d{1,3})(?:\.\d+)?%$/);
    if (wm) out.width = Math.max(10, Math.min(100, Number(wm[1]))) + '%';
    else out.width = pixels(w);
    out.height = pixels(String(height == null ? '' : height).trim());
    var rm = r.match(/^(\d{1,2})(?:\.\d+)?px$/i);
    if (rm) out.radius = Math.max(0, Math.min(24, Number(rm[1]))) + 'px';
    return out;
  }
  /** @type {PureApi['decodeAttrText']} */
  function decodeAttrText(value) {
    return String(value || '')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>');
  }
  /** @param {unknown} value */
  function imageRefUrl(value) {
    var raw = decodeAttrText(value).trim();
    if (!raw) return '';
    var compact = raw.replace(/\s+/g, '');
    if (remoteImageUrl(compact) || /^(?:data|blob|file):/i.test(compact)) return compact;
    return raw;
  }
  /**
   * The raw value of attribute `name` in the attribute text of an HTML tag; '' when it is absent.
   * @param {string} attrs
   * @param {string} name
   */
  function htmlAttr(attrs, name) {
    var match = attrs.match(new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
    return match ? match[1] || match[2] || match[3] || '' : '';
  }
  /** @type {PureApi['extractImageRefs']} */
  function extractImageRefs(text) {
    var source = String(text || ''),
      /** @type {PureImageRef[]} */ refs = [];
    // Markdown images start with `!` and tags with `<`, and one pattern's matches never overlap, so
    // no two refs share a range.
    /**
     * @param {RegExpExecArray} match
     * @param {string} alt
     * @param {string} url
     * @param {PureImagePresentation} [shown]
     */
    function add(match, alt, url, shown) {
      url = imageRefUrl(url);
      if (!url) return;
      var p = shown || {};
      refs.push({
        start: match.index,
        end: match.index + match[0].length,
        alt: decodeAttrText(alt).trim(),
        url: url,
        width: p.width || '',
        height: p.height || '',
        radius: p.radius || '',
        kind: 'inline',
      });
    }
    var md = /!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+["']([^"']*)["'])?\s*\)/g,
      m;
    while ((m = md.exec(source))) add(m, m[1], m[2]);
    var html = /<img\b([^>]*?)>/gi;
    while ((m = html.exec(source))) {
      var attrs = m[1],
        style = htmlAttr(attrs, 'style'),
        radius = attrs.match(/\bborder-radius\s*:\s*([^;"']+)/i);
      add(
        m,
        htmlAttr(attrs, 'alt'),
        htmlAttr(attrs, 'src'),
        safeImagePresentation(
          (style.match(/(?:^|;)\s*width\s*:\s*([^;!]+)/i) || [])[1] || htmlAttr(attrs, 'width'),
          (style.match(/(?:^|;)\s*height\s*:\s*([^;!]+)/i) || [])[1] || htmlAttr(attrs, 'height'),
          (style.match(/(?:^|;)\s*border-radius\s*:\s*([^;]+)/i) || [])[1] || (radius ? radius[1] : '')
        )
      );
    }
    return refs.sort(function (a, b) {
      return a.start - b.start;
    });
  }
  /** @type {PureApi['cleanCreatorNotes']} */
  function cleanCreatorNotes(text) {
    var source = sanitizeText(text || ''),
      /** @type {string[]} */ removed = [];
    source = source.replace(/<!--[\s\S]*?-->/g, function () {
      removed.push('comment');
      return '';
    });
    source = source.replace(
      /<\s*(script|style|link|svg|noscript|iframe|object|embed)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      function (_, tag) {
        removed.push(String(tag).toLowerCase());
        return '';
      }
    );
    source = source.replace(/<\s*(script|style|link|svg|noscript|iframe|object|embed)\b[^>]*\/?>/gi, function (_, tag) {
      removed.push(String(tag).toLowerCase());
      return '';
    });
    source = source.replace(/<img\b([^>]*)>/gi, function (_, attrs) {
      var alt = decodeAttrText(htmlAttr(attrs, 'alt')),
        src = decodeAttrText(htmlAttr(attrs, 'src')).trim();
      if (remoteImageUrl(src)) {
        var styleText = htmlAttr(attrs, 'style'),
          width = (styleText.match(/(?:^|;)\s*width\s*:\s*([0-9]{1,3}(?:\.\d+)?%)/i) || [])[1] || '',
          radius = (styleText.match(/(?:^|;)\s*border-radius\s*:\s*([0-9]{1,2}(?:\.\d+)?px)/i) || [])[1] || '';
        return (
          '<img src="' +
          escapeHtmlAttr(src) +
          '" alt="' +
          escapeHtmlAttr(alt || '图片') +
          '"' +
          (width ? ' width="' + escapeHtmlAttr(width) + '"' : '') +
          (radius ? ' style="border-radius:' + escapeHtmlAttr(radius) + '"' : '') +
          '>'
        );
      }
      return alt ? '[图片：' + alt + ']' : '[图片]';
    });
    source = source
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(
        /<\/(?:p|div|li|h[1-6]|tr|blockquote|ul|ol|table|thead|tbody|section|article|header|footer|center|figure|figcaption)\s*>/gi,
        '\n'
      )
      .replace(
        /<\/?(?:p|div|span|li|h[1-6]|tr|blockquote|ul|ol|table|thead|tbody|section|article|header|footer|center|figure|figcaption)\b[^>]*>/gi,
        ''
      );
    source = source.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    source = source
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return {
      original: String(text || ''),
      cleaned: source,
      removed: Array.from(new Set(removed)),
      changed: source !== String(text || ''),
    };
  }
  /** @type {PureApi['safeColor']} */
  function safeColor(value) {
    var s = String(value || '').trim();
    return /^#[0-9a-f]{6}$/i.test(s) ? s : '#6366f1';
  }
  /**
   * The mean colour of the brightest 3×3 pixels; in the analysis size that is about one character on the screen.
   * Transparent parts count as black, the night base shows through them.
   * @param {ArrayLike<number>} data
   * @param {number} width
   * @returns {string | null}
   */
  function brightestSpot(data, width) {
    var height = width > 2 ? Math.floor(data.length / 4 / width) : 0,
      best = -1,
      /** @type {number[]} */ colour = [];
    for (var y = 1; y < height - 1; y++)
      for (var x = 1; x < width - 1; x++) {
        var sum = [0, 0, 0];
        for (var dy = -1; dy <= 1; dy++)
          for (var dx = -1; dx <= 1; dx++) {
            var at = ((y + dy) * width + x + dx) * 4,
              share = data[at + 3] / 255 / 9;
            sum[0] += data[at] * share;
            sum[1] += data[at + 1] * share;
            sum[2] += data[at + 2] * share;
          }
        var light = 0.2126 * srgbLinear(sum[0]) + 0.7152 * srgbLinear(sum[1]) + 0.0722 * srgbLinear(sum[2]);
        if (light > best) {
          best = light;
          colour = sum;
        }
      }
    if (best < 0) return null;
    return (
      '#' +
      colour
        .map(function (v) {
          return Math.round(v).toString(16).padStart(2, '0');
        })
        .join('')
    );
  }
  /** @type {PureApi['analyzeImagePixels']} */
  function analyzeImagePixels(data) {
    var linearTotal = 0,
      toneTotal = 0,
      lightWeight = 0,
      weight = 0;
    if (!data || typeof data.length !== 'number') return { luminance: null, tone: null, lightRatio: 0 };
    /** @param {number} v */
    function linear(v) {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    for (var i = 0; i + 3 < data.length; i += 4) {
      var a = data[i + 3] / 255;
      if (a < 0.08) continue;
      var r = data[i],
        g = data[i + 1],
        b = data[i + 2],
        y = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b),
        tone = Math.sqrt(0.299 * r * r + 0.587 * g * g + 0.114 * b * b) / 255;
      linearTotal += y * a;
      toneTotal += tone * a;
      if (tone >= 0.62) lightWeight += a;
      weight += a;
    }
    return {
      luminance: weight ? linearTotal / weight : null,
      tone: weight ? toneTotal / weight : null,
      lightRatio: weight ? lightWeight / weight : 0,
    };
  }
  /** @param {number} v */
  function srgbLinear(v) {
    v = Math.max(0, Math.min(255, Number(v) || 0)) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }
  /** @param {number} v */
  function linearSrgb(v) {
    v = Number(v) || 0;
    return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055);
  }
  /**
   * @param {number} r
   * @param {number} g
   * @param {number} b
   * @returns {PureOklab}
   */
  function rgbToOklab(r, g, b) {
    r = srgbLinear(r);
    g = srgbLinear(g);
    b = srgbLinear(b);
    var l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
      m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
      s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
      l3 = Math.cbrt(l),
      m3 = Math.cbrt(m),
      s3 = Math.cbrt(s);
    return {
      L: 0.2104542553 * l3 + 0.7936177853 * m3 - 0.0040720468 * s3,
      a: 1.9779984951 * l3 - 2.4285922053 * m3 + 0.4505937099 * s3,
      b: 0.0259040371 * l3 + 0.7827717662 * m3 - 0.8086757662 * s3,
    };
  }
  /** @param {PureOklab} lab */
  function oklabToLinearRgb(lab) {
    var L = Number(lab && lab.L) || 0,
      A = Number(lab && lab.a) || 0,
      B = Number(lab && lab.b) || 0,
      l = L + 0.3963377774 * A + 0.2158037573 * B,
      m = L - 0.1055613458 * A - 0.0638541728 * B,
      s = L - 0.0894841775 * A - 1.291485548 * B,
      l3 = l * l * l,
      m3 = m * m * m,
      s3 = s * s * s;
    return [
      4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
      -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
      -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
    ];
  }
  /**
   * @param {PureOklab} a
   * @param {PureOklab} b
   */
  function oklabDistance(a, b) {
    var dl = a.L - b.L,
      da = a.a - b.a,
      db = a.b - b.b;
    return Math.sqrt(dl * dl + da * da + db * db);
  }
  /** @type {PureApi['rgbToOklch']} */
  function rgbToOklch(r, g, b) {
    var lab = rgbToOklab(r, g, b),
      chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b),
      hue = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
    return { L: lab.L, C: chroma, H: (hue + 360) % 360 };
  }
  /**
   * @param {number} L
   * @param {number} C
   * @param {number} H
   */
  function oklchToLinearRgb(L, C, H) {
    var rad = ((Number(H) || 0) * Math.PI) / 180;
    return oklabToLinearRgb({
      L: Number(L) || 0,
      a: Math.cos(rad) * (Number(C) || 0),
      b: Math.sin(rad) * (Number(C) || 0),
    });
  }
  /**
   * @param {number} r
   * @param {number} g
   * @param {number} b
   */
  function rgbHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map(function (v) {
          return Math.max(0, Math.min(255, Math.round(v)))
            .toString(16)
            .padStart(2, '0');
        })
        .join('')
    );
  }
  /** @type {PureApi['oklchToHex']} */
  function oklchToHex(L, C, H) {
    var chroma = Math.max(0, Number(C) || 0),
      /** @type {number[]} */ raw = [];
    for (var i = 0; i < 18; i++) {
      raw = oklchToLinearRgb(L, chroma, H);
      if (
        raw.every(function (v) {
          return v >= 0 && v <= 1;
        })
      )
        return rgbHex(linearSrgb(raw[0]), linearSrgb(raw[1]), linearSrgb(raw[2]));
      chroma *= 0.86;
    }
    return rgbHex(
      linearSrgb(Math.max(0, Math.min(1, raw[0]))),
      linearSrgb(Math.max(0, Math.min(1, raw[1]))),
      linearSrgb(Math.max(0, Math.min(1, raw[2])))
    );
  }
  /** @param {string} hex */
  function colorLuminance(hex) {
    var m = String(hex || '').match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (!m) return 0;
    return (
      0.2126 * srgbLinear(parseInt(m[1], 16)) +
      0.7152 * srgbLinear(parseInt(m[2], 16)) +
      0.0722 * srgbLinear(parseInt(m[3], 16))
    );
  }
  /** @type {PureApi['contrastRatio']} */
  function contrastRatio(foreground, background) {
    var a = colorLuminance(foreground),
      b = colorLuminance(background),
      hi = Math.max(a, b),
      lo = Math.min(a, b);
    return (hi + 0.05) / (lo + 0.05);
  }
  /**
   * @param {PureImageMetrics} metrics
   * @param {number} algorithmVersion
   * @returns {PurePalette}
   */
  function paletteFallback(metrics, algorithmVersion) {
    return {
      colors: [],
      sourceColors: [],
      semanticColors: [],
      field: [],
      metrics: metrics,
      neutral: true,
      colorSource: 'neutral',
      lowChromaIgnored: true,
      clusters: [],
      sampleCount: 0,
      paletteConfidence: 0,
      algorithmVersion: algorithmVersion,
    };
  }
  /**
   * @param {number} r
   * @param {number} g
   * @param {number} b
   */
  function rgbSaturation(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    var max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      l = (max + min) / 2;
    if (max === min) return 0;
    var d = max - min;
    return l > 0.5 ? d / (2 - max - min) : d / (max + min);
  }
  /**
   * @param {number} a
   * @param {number} b
   */
  function hueDistanceDegrees(a, b) {
    var d = Math.abs(Number(a) - Number(b)) % 360;
    return Math.min(d, 360 - d);
  }
  // Each hue keeps its value when it sits at least minGap from the hues placed before it; otherwise it
  // moves to the nearest hue within maxShift of its own that clears them, so a palette whose clusters
  // share one hue fans out around it and stays in that hue family. When nothing within reach clears,
  // it takes the reachable hue farthest from the placed ones. Earlier entries have priority.
  /** @type {PureApi['spreadHues']} */
  function spreadHues(hues, minGap, maxShift) {
    var gap = Math.max(0, Math.min(90, Number(minGap) || 0)),
      reach = Math.max(0, Math.min(180, maxShift === undefined ? 180 : Number(maxShift) || 0)),
      /** @type {number[]} */ placed = [];
    /** @param {number} hue */
    function nearestPlaced(hue) {
      return placed.reduce(function (nearest, other) {
        return Math.min(nearest, hueDistanceDegrees(hue, other));
      }, 180);
    }
    (Array.isArray(hues) ? hues : []).forEach(function (value) {
      var own = Number.isFinite(Number(value)) ? (Number(value) + 360) % 360 : placed[0] || 0,
        best = own,
        bestDistance = nearestPlaced(own);
      for (var step = 1; bestDistance < gap && step <= reach; step++) {
        [(own + step) % 360, (own - step + 360) % 360].forEach(function (hue) {
          var distance = nearestPlaced(hue);
          if (bestDistance < gap && distance > bestDistance) {
            best = hue;
            bestDistance = distance;
          }
        });
      }
      placed.push(best);
    });
    return placed;
  }
  // An identity colour names an item (a wheel scheme) apart from its neighbours. Only its hue carries
  // meaning: lightness and chroma are fixed, and the theme pipeline pins every role's own lightness.
  var IDENTITY_HUE_GAP = 30;
  /** @type {PureApi['identityColor']} */
  function identityColor(hue) {
    return oklchToHex(0.62, 0.16, (((Number(hue) || 0) % 360) + 360) % 360);
  }
  // The OKLCH hue of a #rrggbb colour, or null when the text is not one.
  /** @type {PureApi['colorHue']} */
  function colorHue(hex) {
    var match = String(hex || '').match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    return match ? rgbToOklch(parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)).H : null;
  }
  // Picks the hue for a new item once; the caller stores it, so it never moves afterwards. The first
  // item takes a hue hashed from its id. Later ones sit exactly IDENTITY_HUE_GAP beside an occupied hue
  // (the free spot nearest the hashed hue), so items pack tightly and twelve automatic hues fit around
  // the circle; when no spot is free the item takes the middle of the widest remaining arc.
  /** @type {PureApi['identityHue']} */
  function identityHue(id, occupiedHues) {
    var occupied = (Array.isArray(occupiedHues) ? occupiedHues : [])
      .filter(function (hue) {
        return typeof hue === 'number' && isFinite(hue);
      })
      .map(normalizedHue)
      .sort(function (a, b) {
        return a - b;
      });
    /** @param {number} hue */
    function normalizedHue(hue) {
      return (Math.round((((hue % 360) + 360) % 360) * 10) / 10) % 360;
    }
    var own = normalizedHue(stablePercent(String(id || '')) * 3.6);
    if (!occupied.length) return own;
    var best = /** @type {number | null} */ (null);
    occupied.forEach(function (hue) {
      [hue - IDENTITY_HUE_GAP, hue + IDENTITY_HUE_GAP].forEach(function (candidate) {
        candidate = normalizedHue(candidate);
        var clear = occupied.every(function (other) {
          return hueDistanceDegrees(candidate, other) >= IDENTITY_HUE_GAP - 0.05;
        });
        if (clear && (best === null || hueDistanceDegrees(candidate, own) < hueDistanceDegrees(best, own)))
          best = candidate;
      });
    });
    if (best !== null) return best;
    var widest = 0;
    occupied.forEach(function (hue, index) {
      var next = index + 1 < occupied.length ? occupied[index + 1] : occupied[0] + 360;
      if (next - hue > widest) {
        widest = next - hue;
        best = normalizedHue(hue + widest / 2);
      }
    });
    // The pass above always assigns: the arc that wraps past 360 is never empty.
    return /** @type {number} */ (/** @type {number | null} */ (best));
  }
  // Four screen quadrants (top-left, top-right, bottom-left, bottom-right) each take the palette
  // cluster that is most present there, so page ambience keeps the background's colour layout.
  /**
   * @param {ArrayLike<number>} data
   * @param {number} width
   * @param {PurePaletteCluster[]} clusters
   * @param {string} fallback
   */
  function paletteField(data, width, clusters, fallback) {
    var height = width > 1 ? Math.floor(data.length / 4 / width) : 0;
    if (!clusters.length || height < 2) return [fallback, fallback, fallback, fallback];
    var scores = [0, 1, 2, 3].map(function () {
        return clusters.map(function () {
          return 0;
        });
      }),
      totals = [0, 0, 0, 0],
      pixels = [0, 0, 0, 0];
    for (var i = 0; i + 3 < data.length; i += 4) {
      if (data[i + 3] < 191) continue;
      var pixel = i / 4,
        zone = (Math.floor(pixel / width) < height / 2 ? 0 : 2) + (pixel % width < width / 2 ? 0 : 1),
        lab = rgbToOklab(data[i], data[i + 1], data[i + 2]),
        chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
      pixels[zone]++;
      if (lab.L < 0.1 || lab.L > 0.94 || chroma < 0.03) continue;
      var nearest = 0,
        distance = Infinity;
      clusters.forEach(function (cluster, ci) {
        var d = oklabDistance(lab, cluster.lab);
        if (d < distance) {
          distance = d;
          nearest = ci;
        }
      });
      var presence = 0.35 + Math.min(1, chroma / 0.18);
      scores[zone][nearest] += presence;
      totals[zone] += presence;
    }
    var /** @type {number[]} */ used = [];
    return scores.map(function (row, zone) {
      if (totals[zone] <= pixels[zone] * 0.03) return fallback;
      var order = row
          .map(function (score, ci) {
            return { score: score, ci: ci };
          })
          .sort(function (a, b) {
            return b.score - a.score;
          }),
        // A clearly present colour not shown elsewhere yet wins over repeating the same one.
        fresh = order.find(function (row) {
          return used.indexOf(row.ci) < 0 && row.score >= order[0].score * 0.6;
        }),
        pick = (fresh || order[0]).ci;
      used.push(pick);
      return clusters[pick].hex;
    });
  }
  /**
   * Pools the opaque pixels into quantized colour buckets, each represented by its most common exact
   * colour. `opaqueWeight` counts every opaque pixel; only mid-tone tinted ones become points.
   * @param {ArrayLike<number>} data
   * @returns {{ opaqueWeight: number, points: PurePalettePoint[] }}
   */
  function palettePoints(data) {
    var opaqueWeight = 0,
      /** @type {Map<string, PureColorBucket>} */ histogram = new Map(),
      /** @type {PurePalettePoint[]} */ points = [];
    for (var i = 0; i + 3 < data.length; i += 4) {
      var alpha = data[i + 3] / 255;
      if (alpha < 0.75) continue;
      opaqueWeight += alpha;
      var r = data[i],
        g = data[i + 1],
        b = data[i + 2],
        lch = rgbToOklch(r, g, b),
        saturation = rgbSaturation(r, g, b);
      // Extreme light and dark pixels make poor control colours. Low-chroma pixels such as pale pink or
      // misty blue still count as hue evidence; they are chosen only when a whole region backs the hue.
      if (lch.L < 0.1 || lch.L > 0.94 || lch.C < 0.018 || saturation < 0.1) continue;
      var key = (r >> 3) + '|' + (g >> 3) + '|' + (b >> 3),
        row = histogram.get(key);
      if (!row) {
        row = { weight: 0, strongWeight: 0, variants: new Map() };
        histogram.set(key, row);
      }
      row.weight += alpha;
      if (lch.C >= 0.075 && saturation >= 0.3) row.strongWeight += alpha;
      var exact = rgbHex(r, g, b),
        count = row.variants.get(exact) || 0;
      row.variants.set(exact, count + alpha);
    }
    histogram.forEach(function (row) {
      var bestHex = '',
        bestWeight = -1;
      row.variants.forEach(function (weight, hex) {
        if (weight > bestWeight) {
          bestHex = hex;
          bestWeight = weight;
        }
      });
      var r = parseInt(bestHex.slice(1, 3), 16),
        g = parseInt(bestHex.slice(3, 5), 16),
        b = parseInt(bestHex.slice(5, 7), 16),
        lch = rgbToOklch(r, g, b);
      points.push({
        r: r,
        g: g,
        b: b,
        hex: bestHex,
        lab: rgbToOklab(r, g, b),
        L: lch.L,
        chroma: lch.C,
        hue: lch.H,
        saturation: rgbSaturation(r, g, b),
        weight: row.weight,
        strongWeight: row.strongWeight,
      });
    });
    return { opaqueWeight: opaqueWeight, points: points };
  }
  /**
   * Weighted k-means in Oklab. The first seed is the heaviest vivid point; each further seed is the
   * point that adds the most weighted squared distance to the seeds so far.
   * @param {PurePalettePoint[]} points  Not empty.
   * @returns {{ centroids: PureOklab[], assignment: number[] }}  `assignment` maps each point to its centroid.
   */
  function paletteKMeans(points) {
    var k = Math.min(
        8,
        Math.max(points.length >= 4 ? 4 : points.length >= 2 ? 2 : 1, Math.round(Math.sqrt(points.length / 8)))
      ),
      // points is not empty, so the reduce always picks one.
      first = /** @type {{ p: PurePalettePoint, score: number }} */ (
        points.reduce(function (best, p) {
          var score = p.weight * (0.7 + 0.3 * Math.min(1, p.chroma / 0.24));
          return !best || score > best.score ? { p: p, score: score } : best;
        }, /** @type {{ p: PurePalettePoint, score: number } | null} */ (null))
      ).p,
      /** @type {PureOklab[]} */ centroids = [{ L: first.lab.L, a: first.lab.a, b: first.lab.b }],
      /** @type {number[]} */ assignment = new Array(points.length);
    while (centroids.length < k) {
      var pick = /** @type {PurePalettePoint | null} */ (null),
        pickScore = -1;
      points.forEach(function (p) {
        var nearest = Math.min.apply(
            null,
            centroids.map(function (c) {
              return oklabDistance(p.lab, c);
            })
          ),
          score = nearest * nearest * p.weight;
        if (score > pickScore) {
          pick = p;
          pickScore = score;
        }
      });
      if (!pick || pickScore < 0.00002) break;
      centroids.push({ L: pick.lab.L, a: pick.lab.a, b: pick.lab.b });
    }
    for (var turn = 0; turn < 10; turn++) {
      var sums = centroids.map(function () {
        return { L: 0, a: 0, b: 0, w: 0 };
      });
      points.forEach(function (p, pi) {
        var best = 0,
          dist = Infinity;
        centroids.forEach(function (c, ci) {
          var d = oklabDistance(p.lab, c);
          if (d < dist) {
            dist = d;
            best = ci;
          }
        });
        assignment[pi] = best;
        var sum = sums[best];
        sum.L += p.lab.L * p.weight;
        sum.a += p.lab.a * p.weight;
        sum.b += p.lab.b * p.weight;
        sum.w += p.weight;
      });
      centroids = centroids.map(function (c, ci) {
        var sum = sums[ci];
        return sum.w ? { L: sum.L / sum.w, a: sum.a / sum.w, b: sum.b / sum.w } : c;
      });
    }
    return { centroids: centroids, assignment: assignment };
  }
  /**
   * Each k-means cluster, coloured by the member nearest its centroid. `support` is the share of the
   * image whose hue backs the cluster's hue.
   * @param {PurePalettePoint[]} points  Not empty.
   * @param {number} opaqueWeight
   * @returns {PurePaletteCluster[]}
   */
  function paletteClusters(points, opaqueWeight) {
    var grouping = paletteKMeans(points);
    /**
     * @param {number} hue
     * @param {number} radius
     */
    function hueSupport(hue, radius) {
      return (
        points.reduce(function (sum, p) {
          return sum + (hueDistanceDegrees(hue, p.hue) <= radius ? p.weight : 0);
        }, 0) / opaqueWeight
      );
    }
    // filter(Boolean) drops the centroids that kept no member.
    return /** @type {PurePaletteCluster[]} */ (
      grouping.centroids
        .map(function (c, ci) {
          var members = points.filter(function (_, pi) {
              return grouping.assignment[pi] === ci;
            }),
            weight = members.reduce(function (n, p) {
              return n + p.weight;
            }, 0),
            strongWeight = members.reduce(function (n, p) {
              return n + p.strongWeight;
            }, 0),
            rep = members.reduce(function (best, p) {
              var d = oklabDistance(p.lab, c);
              return !best || d < best.d ? { p: p, d: d } : best;
            }, /** @type {{ p: PurePalettePoint, d: number } | null} */ (null));
          if (!rep) return null;
          var lch = rgbToOklch(rep.p.r, rep.p.g, rep.p.b),
            narrowSupport = hueSupport(lch.H, 15),
            saturation = rgbSaturation(rep.p.r, rep.p.g, rep.p.b),
            strong = lch.C >= 0.075 && saturation >= 0.3 && narrowSupport > 0.012;
          return {
            hex: rep.p.hex,
            weight: weight,
            strongWeight: strongWeight,
            share: weight / opaqueWeight,
            support: strong ? narrowSupport : hueSupport(lch.H, 45),
            L: lch.L,
            chroma: lch.C,
            hue: lch.H,
            saturation: saturation,
            strong: strong,
            lab: rep.p.lab,
          };
        })
        .filter(Boolean)
    );
  }
  /**
   * The clusters present enough to colour a theme, scored and best first.
   * @param {PurePaletteCluster[]} clusters
   * @returns {PureScoredCluster[]}
   */
  function rankPaletteCandidates(clusters) {
    // Every candidate gets its score just below, before anything reads it.
    var candidates = /** @type {PureScoredCluster[]} */ (
      clusters.filter(function (c) {
        return c.strong
          ? c.share >= 0.01 && c.support >= 0.015
          : c.share >= 0.025 && c.support >= 0.035 && c.chroma >= 0.025 && c.saturation >= 0.12;
      })
    );
    candidates.forEach(function (c) {
      var population = Math.min(1, c.support / 0.25) * 0.52 + Math.min(1, c.share / 0.12) * 0.18,
        chroma = Math.min(1, c.chroma / 0.18) * 0.3;
      c.score = population + chroma + (c.strong ? 0.04 : 0);
    });
    return candidates.sort(function (a, b) {
      return b.score - a.score || b.support - a.support || b.share - a.share;
    });
  }
  /**
   * The theme's colour roles. `primary` is the best strong candidate (or the best one); `secondary`
   * pairs with it on score, hue diversity and distance, and is `primary` itself when every other
   * candidate is too close. `rows` lists every candidate: the primary and secondary, then up to four
   * in all by distance from those already listed, then the rest by score.
   * @param {PureScoredCluster[]} candidates  Not empty, best first.
   * @returns {{ primary: PureScoredCluster, secondary: PureScoredCluster, rows: PureScoredCluster[] }}
   */
  function paletteRoles(candidates) {
    var strongCandidates = candidates.filter(function (c) {
        return c.strong;
      }),
      primary = (strongCandidates.length ? strongCandidates : candidates)[0],
      secondary = primary,
      pairScore = -1;
    candidates.forEach(function (candidate) {
      if (candidate === primary) return;
      var hueGap = hueDistanceDegrees(primary.hue, candidate.hue),
        distance = oklabDistance(primary.lab, candidate.lab);
      if (distance < 0.035) return;
      var diversity = Math.min(1, hueGap / 85),
        harmony = hueGap > 165 ? 0.72 : hueGap > 120 ? 0.86 : 1,
        score = candidate.score * 0.52 + diversity * 0.28 + Math.min(1, distance / 0.24) * 0.14 + harmony * 0.06;
      if (score > pairScore) {
        secondary = candidate;
        pairScore = score;
      }
    });
    var rows = secondary === primary ? [primary] : [primary, secondary];
    while (rows.length < Math.min(4, candidates.length)) {
      var next = /** @type {PureScoredCluster | null} */ (null),
        nextScore = -1;
      candidates.forEach(function (candidate) {
        if (rows.indexOf(candidate) >= 0) return;
        var nearest = Math.min.apply(
            null,
            rows.map(function (selected) {
              return oklabDistance(candidate.lab, selected.lab);
            })
          ),
          hueNearest = Math.min.apply(
            null,
            rows.map(function (selected) {
              return hueDistanceDegrees(candidate.hue, selected.hue);
            })
          ),
          score = candidate.score * 0.46 + Math.min(1, nearest / 0.22) * 0.3 + Math.min(1, hueNearest / 90) * 0.24;
        if (score > nextScore) {
          next = candidate;
          nextScore = score;
        }
      });
      if (!next) break;
      rows.push(next);
    }
    candidates.forEach(function (c) {
      if (rows.indexOf(c) < 0) rows.push(c);
    });
    return { primary: primary, secondary: secondary, rows: rows };
  }
  /** @type {PureApi['analyzePerceptualPalette']} */
  function analyzePerceptualPalette(data, width) {
    var algorithmVersion = 1500,
      metrics = analyzeImagePixels(data);
    if (!data || typeof data.length !== 'number') return paletteFallback(metrics, algorithmVersion);
    metrics.peak = brightestSpot(data, Number(width) || 0);
    var sample = palettePoints(data),
      opaqueWeight = sample.opaqueWeight,
      points = sample.points;
    if (!opaqueWeight || !points.length) return paletteFallback(metrics, algorithmVersion);
    var chromaticWeight = points.reduce(function (sum, p) {
      return sum + p.weight;
    }, 0);
    if (chromaticWeight / opaqueWeight < 0.035) return paletteFallback(metrics, algorithmVersion);
    var candidates = rankPaletteCandidates(paletteClusters(points, opaqueWeight));
    if (!candidates.length) return paletteFallback(metrics, algorithmVersion);
    var roles = paletteRoles(candidates),
      primary = roles.primary,
      sourceColors = [primary.hex, roles.secondary.hex, (roles.rows[2] || roles.secondary).hex],
      /** @type {PurePalette['colorSource']} */ sourceType = primary.strong ? 'chromatic' : 'pastel';
    return {
      colors: sourceColors.slice(),
      sourceColors: sourceColors,
      semanticColors: buildSemanticPalette(roles.rows),
      field: paletteField(data, Number(width) || 0, candidates, primary.hex),
      metrics: metrics,
      neutral: false,
      colorSource: sourceType,
      lowChromaIgnored: sourceType === 'chromatic',
      sampleCount: Math.round(opaqueWeight),
      paletteConfidence: Math.round(Math.min(1, primary.score) * 1000) / 1000,
      algorithmVersion: algorithmVersion,
      clusters: candidates.map(function (c) {
        return {
          hex: c.hex,
          share: Math.round(c.share * 1000) / 1000,
          support: Math.round(c.support * 1000) / 1000,
          chroma: Math.round(c.chroma * 1000) / 1000,
          saturation: Math.round(c.saturation * 1000) / 1000,
          hue: Math.round(c.hue * 10) / 10,
          strong: c.strong,
          score: Math.round(c.score * 1000) / 1000,
        };
      }),
    };
  }
  /** @type {PureApi['buildSemanticPalette']} */
  function buildSemanticPalette(clusters) {
    var rows = Array.isArray(clusters)
      ? clusters.filter(function (c) {
          return c && /^#[0-9a-f]{6}$/i.test(String(c.hex || ''));
        })
      : [];
    if (!rows.length) return [];
    var base = rows[0],
      levels = [0.68, 0.62, 0.56, 0.74],
      out = [];
    for (var i = 0; i < 4; i++) {
      var source = rows[i] || rows[i % Math.min(2, rows.length)] || base;
      var lch = rgbToOklch(
        parseInt(String(source.hex).slice(1, 3), 16),
        parseInt(String(source.hex).slice(3, 5), 16),
        parseInt(String(source.hex).slice(5, 7), 16)
      );
      // 语义文字需要鲜明，但色相必须来自图片中已确认的真实色簇。
      out.push(oklchToHex(levels[i], Math.max(0.13, Math.min(0.28, lch.C * 1.18)), lch.H));
    }
    return out;
  }
  // SillyTavern trimToStartSentence: the text after its first sentence, or all of it when no sentence ends in it. The
  // first character never ends one.
  /** @type {PureApi['trimToStartSentence']} */
  function trimToStartSentence(text) {
    var input = String(text == null ? '' : text),
      end = /(?:[.!?。！？]+["'*”’」)）\]】]*|\n)\s*/g;
    end.lastIndex = 1;
    return end.test(input) ? input.slice(end.lastIndex) : input;
  }
  // SillyTavern trimToEndSentence: the text up to the end of its last whole sentence.
  /** @type {PureApi['trimToEndSentence']} */
  function trimToEndSentence(text) {
    var input = String(text == null ? '' : text),
      characters = Array.from(input);
    for (var i = characters.length - 1; i >= 0; i--) {
      var emoji = /\p{Emoji_Presentation}|\p{Extended_Pictographic}/u.test(characters[i]);
      if (!emoji && !'.!?*")}`]$。！？”）】’」_'.includes(characters[i])) continue;
      return characters
        .slice(0, !emoji && i > 0 && /\s/.test(characters[i - 1]) ? i : i + 1)
        .join('')
        .trimEnd();
    }
    return input.trimEnd();
  }
  // Where the reasoning block ends whose opening tag `<name>` stops at `from`, or -1 when it never closes. A closing tag
  // ends the nearest open block of its name and those left open inside it; one that names no open block ends this one
  // only when nothing else does, and only as <thinking>…</think> unless `anyName` lets every name stand in. A tag quoted in backticks is only mentioned; a lone pair of
  // backticks quotes nothing but the tag itself.
  /** @type {PureApi['reasoningBlockEnd']} */
  function reasoningBlockEnd(text, from, name, anyName) {
    var open = [name.toLowerCase()],
      stray = -1,
      token = /(`+)[^\r\n]*?\1(?!`)|<\s*(\/?)\s*(think|thinking|analysis|analyze|reasoning|thought)\b[^>]*>/gi,
      match;
    token.lastIndex = from;
    while ((match = token.exec(text))) {
      if (match[1]) {
        var code = match[0].slice(match[1].length, -match[1].length),
          tag = /<\s*(\/?)\s*(?:think|thinking|analysis|analyze|reasoning|thought)\b[^>]*>/i.exec(code);
        if (tag && tag[0] !== code && (match[1].length === 1 || tag[1]))
          token.lastIndex = match.index + match[1].length;
        continue;
      }
      var tagName = String(match[3]).toLowerCase();
      if (!match[2]) open.push(tagName);
      else if (open.lastIndexOf(tagName) >= 0) open.length = open.lastIndexOf(tagName);
      else if (stray < 0 && (anyName || (/^think/.test(tagName) && /^think/i.test(name)))) stray = token.lastIndex;
      if (!open.length) return token.lastIndex;
    }
    return stray;
  }
  // Where a written-out final answer ("最终答案：") begins in thinking that never closes, or null.
  /** @type {PureApi['reasoningAnswerMarker']} */
  function reasoningAnswerMarker(text) {
    var match =
      /(?:^|\n)\s*(?:最终答案|最终结果|最终回复|最终输出|final\s*(?:answer|response)|answer|output|response)\s*[:：]\s*/i.exec(
        text
      );
    return match ? { start: match.index, end: match.index + match[0].length } : null;
  }
  /** @type {PureApi['splitReasoningContent']} */
  function splitReasoningContent(value) {
    var content = sanitizeText(value || ''),
      /** @type {string[]} */ reasoning = [],
      /** @type {string[]} */ held = [];
    // MVU `<UpdateVariable>` may contain `<Analysis>`. That is protocol, not model thinking, so it
    // stays in the message body for the variable engine and is stripped later by the display path.
    /** @param {RegExp} pattern */
    function hold(pattern) {
      content = content.replace(pattern, function (block) {
        held.push(block);
        return '\uE012' + held.length + '\uE013';
      });
    }
    // Only a block outside the thinking is a real update: a draft or a mention inside it is thinking.
    var updateOrThinking =
        /<\s*(UpdateVariable)\b[^>]*>[\s\S]*?<\s*\/\s*UpdateVariable\s*>|<\s*(think|thinking|analysis|reasoning|thought)\b[^>]*>/gi,
      settled = '',
      at = 0;
    for (var found; (found = updateOrThinking.exec(content)); ) {
      var end = found[1]
        ? updateOrThinking.lastIndex
        : reasoningBlockEnd(content, updateOrThinking.lastIndex, found[2], true);
      if (end < 0) break;
      settled += content.slice(at, found.index);
      if (found[1]) {
        held.push(found[0]);
        settled += '\uE012' + held.length + '\uE013';
      } else {
        var thinking = content.slice(updateOrThinking.lastIndex, content.lastIndexOf('<', end - 1)).trim();
        if (thinking) reasoning.push(thinking);
      }
      updateOrThinking.lastIndex = at = end;
    }
    content = settled + content.slice(at);
    hold(/<\s*UpdateVariable\b[^>]*>[\s\S]*?<\s*\/\s*UpdateVariable\s*>/gi);
    hold(/<\s*UpdateVariable\b[^>]*>[\s\S]*$/i);
    /** @param {RegExp} pattern */
    function take(pattern) {
      content = content.replace(pattern, function (_, body) {
        body = String(body || '').trim();
        if (body) reasoning.push(body);
        return '';
      });
    }
    take(/<\|(?:thinking|analysis|reasoning|thought)\|>([\s\S]*?)<\|end_(?:thinking|analysis|reasoning|thought)\|>/gi);
    take(
      /\[(?:think|thinking|analysis|reasoning|thought)\]([\s\S]*?)\[\/(?:think|thinking|analysis|reasoning|thought)\]/gi
    );
    var open = /<\s*(?:think|thinking|analysis|reasoning|thought)\b[^>]*>/i.exec(content);
    if (open) {
      var before = content.slice(0, open.index),
        rest = content.slice(open.index + open[0].length),
        marker = reasoningAnswerMarker(rest);
      if (marker) {
        var thought = rest.slice(0, marker.start).trim();
        if (thought) reasoning.push(thought);
        content = before + rest.slice(marker.end);
      } else {
        var pending = rest.trim();
        if (pending) reasoning.push(pending);
        content = before;
      }
    }
    content = content
      .replace(/<\s*\/\s*(?:think|thinking|analysis|reasoning|thought)\s*>/gi, '')
      .replace(/\uE012(\d+)\uE013/g, function (_, index) {
        return held[Number(index) - 1] || '';
      })
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return {
      content: content,
      reasoning: reasoning
        .join('\n\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    };
  }
  /** @type {PureApi['resolveThemeMode']} */
  function resolveThemeMode(mode, metrics) {
    mode = String(mode || 'auto');
    if (mode === 'light' || mode === 'dark') return mode;
    if (typeof metrics === 'number') metrics = { tone: metrics, lightRatio: 0 };
    if (!metrics || typeof metrics.tone !== 'number' || !Number.isFinite(metrics.tone)) return 'dark';
    if (metrics.tone >= 0.5 || metrics.lightRatio >= 0.52) return 'light';
    return 'dark';
  }
  /** @type {PureApi['filterSessions']} */
  function filterSessions(sessions, query) {
    var q = String(query || '')
      .trim()
      .toLowerCase();
    return (Array.isArray(sessions) ? sessions : []).filter(function (item) {
      return (
        !q ||
        String((item && item.name) || '')
          .toLowerCase()
          .indexOf(q) >= 0
      );
    });
  }
  /** @type {PureApi['redactExportCredentials']} */
  function redactExportCredentials(value) {
    var copy = JSON.parse(JSON.stringify(value || {}));
    var sensitiveFields = [
      'apiKey',
      'apiKeys',
      'embeddingApiKey',
      'grokSubscriptionAuth',
      'accessToken',
      'refreshToken',
      'access_token',
      'refresh_token',
      'id_token',
      'reverse_proxy',
      'proxy_password',
      'custom_include_headers',
    ];
    /**
     * @param {PureJsonNode} node
     * @returns {boolean} Whether a field was removed.
     */
    function scrub(node) {
      if (!node || typeof node !== 'object') return false;
      var changed = false;
      Object.keys(node).forEach(function (key) {
        if (sensitiveFields.includes(key)) {
          delete node[key];
          changed = true;
          return;
        }
        var child = node[key];
        if (typeof child === 'string') {
          if (!/^\s*[\[{]/.test(child)) return;
          var parsed;
          try {
            parsed = JSON.parse(child);
          } catch {
            return;
          }
          if (parsed && typeof parsed === 'object' && scrub(parsed)) {
            node[key] = JSON.stringify(parsed);
            changed = true;
          }
        } else if (child && typeof child === 'object' && scrub(child)) changed = true;
      });
      return changed;
    }
    scrub(copy);
    return copy;
  }
  /** @type {PureApi['uniqueTextList']} */
  function uniqueTextList(values, max) {
    var /** @type {string[]} */ out = [],
      /** @type {Record<string, boolean>} */ seen = {};
    (Array.isArray(values) ? values : []).forEach(function (value) {
      var text = sanitizeText(value)
        .replace(/^[\s"“”'‘’【】（）()\[\]]+|[\s"“”'‘’【】（）()\[\]]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      var key = text.toLowerCase();
      if (!text || text.length > 48 || seen[key]) return;
      seen[key] = true;
      out.push(text);
    });
    return max > 0 ? out.slice(0, max) : out;
  }
  /** @type {PureApi['hasCjk']} */
  function hasCjk(value) {
    return /[\u3400-\u9fff]/.test(String(value || ''));
  }
  /**
   * @param {string} name
   * @param {number} index
   */
  function participantId(name, index) {
    var base = String(name || 'participant')
      .toLowerCase()
      .replace(/[^a-z0-9\u3400-\u9fff]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    return 'p_' + (base || index || 'x');
  }
  var PARTICIPANT_TITLE_SIGNALS =
      /(?:\b(?:rpg|gm|game\s*master|world|simulator|simulation|version|mode|controller|lorebook)\b|角色扮演|游戏主持|世界|模拟器|模拟|版本|模式|控制器|设定集)/i,
    // Lorebooks often carry state fields such as 阵营 (faction) or 位置 (location): data keys, not speakers.
    PARTICIPANT_STATE_LABELS =
      /^(?:姓名|名字|年龄|性别|种族|职业|阵营|弹幕|背包|位置|魔法|身体状况|声望|符卡|日元|威胁等级|重要|name|age|gender|sex|race|species|occupation|class|alignment|danmaku|inventory|location|magic|physical status|reputation|spell cards|yen|threat level|important|stats?|status)$/i,
    PARTICIPANT_ROLE_WORDS = /^(?:用户|旁白|系统|助手|角色|user|you|narrator|system|assistant|character|char)$/i,
    // Names from these sources count without speaking anywhere in the card.
    PARTICIPANT_DECLARED_SOURCES = [
      'title',
      'card',
      'alias',
      'participants',
      'worldbook-participant',
      'worldbook-role',
    ];
  /**
   * The labels of the `Name: line` dialogue lines in `value`. A line counts when its body opens with a
   * quote, bracket or asterisk, or in example dialogue when it has at least two characters.
   * @param {unknown} value
   * @param {string} source
   * @returns {string[]}
   */
  function speakerLabels(value, source) {
    var /** @type {string[]} */ labels = [];
    String(value || '')
      .split(/\r?\n/)
      .forEach(function (line) {
        var m = line.match(/^\s*([^\n:：]{1,36})\s*[:：]\s*(.*)$/);
        if (!m) return;
        var body = m[2].trim();
        if (body && (/^["“'‘（(＊*]/.test(body) || (source === 'example' && body.length >= 2)))
          labels.push(m[1].trim());
      });
    return labels;
  }
  /** @param {unknown} value */
  function speakerKey(value) {
    return String(value || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }
  /** @param {OpenRecord} card */
  function cardAlternateGreetings(card) {
    return Array.isArray(card.alternate_greetings) ? card.alternate_greetings.slice(0, 8) : [];
  }
  /**
   * The names the card declares in `participants`, entries without one left out.
   * @param {OpenRecord} card
   * @returns {string[]}
   */
  function cardDeclaredParticipants(card) {
    return (Array.isArray(card.participants) ? card.participants : [])
      .map(function (value) {
        return typeof value === 'string' ? value : value && (value.name || value.canonicalName || value.id);
      })
      .filter(Boolean);
  }
  /**
   * Speaker keys of every name the card shows speaking in its example dialogue and greetings, or
   * declares as a participant.
   * @param {OpenRecord} card
   * @returns {string[]}
   */
  function speakerEvidence(card) {
    var /** @type {string[]} */ labels = speakerLabels(card.mes_example, 'example').concat(
        speakerLabels(card.first_mes, 'greeting')
      );
    cardAlternateGreetings(card).forEach(function (value) {
      labels = labels.concat(speakerLabels(value, 'alternate'));
    });
    return labels.concat(cardDeclaredParticipants(card)).map(speakerKey);
  }
  /**
   * @param {string[]} evidence  Speaker keys from speakerEvidence.
   * @param {string} name
   */
  function hasSpeakerEvidence(evidence, name) {
    return evidence.indexOf(speakerKey(name)) >= 0;
  }
  /**
   * The names a card title lists. Slash-separated parts count only when each looks like a name and
   * speaks elsewhere in the card, since a slash also separates a title from its version or mode.
   * @param {string} rawTitle
   * @param {string[]} evidence  Speaker keys from speakerEvidence.
   */
  function participantTitleParts(rawTitle, evidence) {
    var slashParts = uniqueTextList(rawTitle.split(/\s*\/\s*/), 12);
    if (
      rawTitle.indexOf('/') >= 0 &&
      slashParts.length >= 2 &&
      slashParts.length <= 8 &&
      slashParts.every(function (part) {
        var text = String(part || '').trim();
        return (
          !!text &&
          text.length <= 32 &&
          !PARTICIPANT_TITLE_SIGNALS.test(text) &&
          !/^(?:[a-z]?\d+(?:\.\d+)*|[A-Z0-9_.-]{1,8})$/.test(text) &&
          !/^(?:https?|file|data|blob|storage|sdcard|cards?|users?|home|mnt)$/i.test(text) &&
          /[A-Za-z\u3400-\u9fff]/.test(text) &&
          hasSpeakerEvidence(evidence, part)
        );
      })
    )
      return slashParts;
    return uniqueTextList(rawTitle.split(/\s*(?:[&＋+、]|\band\b|\bwith\b|和|与)\s*/i), 12);
  }
  /** @type {PureApi['extractParticipantRegistry']} */
  function extractParticipantRegistry(card) {
    card = card || {};
    var primary = String(card.localizedName || card.name || '角色').trim() || '角色',
      aliases = uniqueTextList([card.name, card.localizedName].concat(card.nameAliases || []), 20),
      rawTitle = String(card.name || '').trim(),
      evidence = speakerEvidence(card),
      titleParts = participantTitleParts(rawTitle, evidence),
      ensemble = titleParts.length >= 2 && titleParts.length <= 8,
      titleIsController = PARTICIPANT_TITLE_SIGNALS.test(rawTitle),
      // Prototype-free, so a name like `constructor` is counted like any other.
      /** @type {Record<string, number>} */ scores = Object.create(null),
      /** @type {Record<string, { name: string, sources: string[] }>} */ sources = Object.create(null);
    /**
     * @param {string | null | undefined} name
     * @param {number} weight
     * @param {string} source
     */
    function add(name, weight, source) {
      name = String(name || '')
        .replace(/\{\{(?:char|user)\}\}/gi, function (x) {
          return /user/i.test(x) ? '' : ensemble ? '' : primary;
        })
        .replace(/^[\s#*\-]+|[\s#*\-]+$/g, '')
        .trim();
      if (
        !name ||
        (PARTICIPANT_DECLARED_SOURCES.indexOf(source) < 0 && !hasSpeakerEvidence(evidence, name)) ||
        PARTICIPANT_STATE_LABELS.test(name) ||
        PARTICIPANT_ROLE_WORDS.test(name) ||
        name.length > 40
      )
        return;
      var key = name.toLowerCase();
      scores[key] = (scores[key] || 0) + weight;
      sources[key] = sources[key] || { name: name, sources: [] };
      sources[key].sources.push(source);
    }
    /**
     * @param {unknown} value
     * @param {number} weight
     * @param {string} source
     */
    function addSpeakerLabels(value, weight, source) {
      speakerLabels(value, source).forEach(function (label) {
        add(label, weight, source);
      });
    }
    if (ensemble)
      titleParts.forEach(function (x) {
        add(x, 6, 'title');
      });
    else if (!titleIsController) {
      add(primary, 8, 'card');
      aliases.forEach(function (x) {
        add(x, 2, 'alias');
      });
    }
    // Only example dialogue, greetings and declared speaker fields create members, so lorebook state
    // keys are never mistaken for NPCs.
    addSpeakerLabels(card.mes_example, 5, 'example');
    addSpeakerLabels(card.first_mes, 4, 'greeting');
    cardAlternateGreetings(card).forEach(function (value) {
      addSpeakerLabels(value, 2, 'alternate');
    });
    [card.description, card.personality, card.scenario, card.system_prompt, card.post_history_instructions].forEach(
      function (value) {
        addSpeakerLabels(value, 2, 'card-text');
      }
    );
    cardDeclaredParticipants(card).forEach(function (name) {
      add(name, 5, 'participants');
    });
    var book = card.character_book,
      bookEntries = book && book.entries;
    bookEntries = Array.isArray(bookEntries)
      ? bookEntries
      : bookEntries && typeof bookEntries === 'object'
        ? Object.values(bookEntries)
        : [];
    bookEntries.forEach(function (/** @type {OpenRecord | null} */ entry) {
      if (!entry || typeof entry !== 'object') return;
      var explicit = entry.participants || entry.characters || entry.speakers || entry.character_names;
      (Array.isArray(explicit) ? explicit : [explicit]).filter(Boolean).forEach(function (value) {
        add(typeof value === 'string' ? value : value && value.name, 4, 'worldbook-participant');
      });
      if (entry.role || entry.speaker) add(entry.role || entry.speaker, 4, 'worldbook-role');
      addSpeakerLabels(entry.content, 2, 'worldbook');
    });
    /** @type {PureParticipantRow[]} */
    var rows = Object.keys(scores)
      .map(function (key) {
        return {
          key: key,
          name: sources[key].name,
          score: scores[key],
          sources: uniqueTextList(sources[key].sources, 8),
        };
      })
      .filter(function (row) {
        return (!ensemble && !titleIsController && row.name === primary) || row.score >= 4;
      })
      .sort(function (a, b) {
        return b.score - a.score || a.name.localeCompare(b.name);
      })
      .slice(0, 16);
    if (!rows.length && !titleIsController) rows = [{ name: primary, score: 8, sources: ['card'] }];
    var /** @type {Record<string, boolean>} */ used = {};
    return rows.map(function (row, i) {
      var id = participantId(row.name, i + 1),
        n = 2;
      while (used[id]) id = participantId(row.name, i + 1) + '_' + n++;
      used[id] = true;
      var rowAliases = uniqueTextList([row.name].concat(!ensemble && row.name === primary ? aliases : []), 20);
      return {
        id: id,
        canonicalName: row.name,
        originalName: row.name,
        aliases: rowAliases,
        confidence: Math.min(1, row.score / 8),
        sources: row.sources,
      };
    });
  }
  var MAX_SEMANTIC_SEGMENTS = 8192,
    /** @type {[string, string, PureMarkType][]} */
    SEMANTIC_BRACKETS = [
      ['【', '】', 'bracket'],
      ['（', '）', 'paren'],
      ['(', ')', 'paren'],
      ['[', ']', 'paren'],
      ['“', '”', 'quote'],
      ['「', '」', 'quote'],
      ['『', '』', 'quote'],
    ];
  /**
   * @param {string} text
   * @param {number} at
   */
  function escapedAt(text, at) {
    var slashes = 0;
    for (var back = at - 1; back >= 0 && text[back] === '\\'; back--) slashes++;
    return slashes % 2 === 1;
  }
  /**
   * Cuts `text` into plain runs and the marked spans that start where `spanAt` finds one.
   * @param {string} text
   * @param {(at: number) => PureSegmentPair | undefined} spanAt
   * @returns {PureSegment[]}
   */
  function cutSegments(text, spanAt) {
    var /** @type {PureSegment[]} */ out = [],
      plain = '',
      i = 0;
    function flush() {
      if (plain) {
        out.push({ type: 'plain', text: plain });
        plain = '';
      }
    }
    while (i < text.length) {
      if (out.length >= MAX_SEMANTIC_SEGMENTS) {
        plain += text.slice(i);
        break;
      }
      var pair = spanAt(i);
      if (pair) {
        flush();
        out.push({ type: pair.type, text: text.slice(i, pair.end), open: pair.open === true, marker: pair.marker });
        i = pair.end;
        continue;
      }
      plain += text[i++];
    }
    flush();
    return out;
  }
  // `includeOpen` is the streaming reader's view: a code fence or emphasis marker whose partner has
  // not arrived yet is treated as if it closed at the end of the text, so the prefix already reads as
  // the block it is going to be instead of flashing its raw marker. Only the display asks for this;
  // the text that is checkpointed, saved and committed never passes through here.
  /** @type {PureApi['semanticSegments']} */
  function semanticSegments(text, includeOpen) {
    text = String(text || '');
    var /** @type {Record<string, PureSegmentPair>} */ pairs = Object.create(null),
      /** @type {Record<string, PureSegmentPair>} */ opens = Object.create(null),
      pairCount = 0,
      paragraphStarts = [0],
      paragraphBreak = /\r?\n[ \t]*\r?\n/g,
      paragraphMatch,
      /** @type {PureRange[]} */ codeRanges = [];
    while ((paragraphMatch = paragraphBreak.exec(text)))
      paragraphStarts.push(paragraphMatch.index + paragraphMatch[0].length);
    /** @param {number} at */
    function spanAt(at) {
      return pairs[at] || opens[at];
    }
    /**
     * @param {number} start
     * @param {number} end
     * @param {PureMarkType} type
     * @param {string} marker
     */
    function addPair(start, end, type, marker) {
      if (pairCount >= MAX_SEMANTIC_SEGMENTS || start < 0 || end <= start || pairs[start]) return;
      pairs[start] = { end: end, type: type, marker: marker };
      pairCount++;
    }
    // A marker with nothing after it yet stays unclosed: a bare trailing marker is less jarring than
    // an empty code block or empty emphasis.
    /**
     * @param {number} start
     * @param {PureMarkType} type
     * @param {string} marker
     */
    function addOpen(start, type, marker) {
      if (!includeOpen || start < 0 || start + String(marker).length >= text.length || pairs[start] || opens[start])
        return;
      opens[start] = { end: text.length, type: type, marker: marker, open: true };
    }
    /**
     * A marker that is not part of a longer run of the same character.
     * @param {string} marker
     */
    function single(marker) {
      /** @param {number} at */
      return function (at) {
        return text[at - 1] !== marker && text[at + 1] !== marker;
      };
    }
    /**
     * @param {string} token
     * @param {PureMarkType} type
     * @param {((at: number) => boolean) | null} [accept]
     * @param {boolean} [isolateParagraphs]
     * @param {boolean} [closeWhenOpen]
     */
    function pairSymmetric(token, type, accept, isolateParagraphs, closeWhenOpen) {
      if (pairCount >= MAX_SEMANTIC_SEGMENTS) return;
      var open = -1,
        openParagraph = 0,
        paragraph = 0,
        codeIndex = 0,
        nextParagraphStart = 1,
        length = token.length;
      for (var at = 0; at + length <= text.length && pairCount < MAX_SEMANTIC_SEGMENTS; at++) {
        while (codeIndex < codeRanges.length && at >= codeRanges[codeIndex].end) codeIndex++;
        if (codeIndex < codeRanges.length && at >= codeRanges[codeIndex].start) {
          open = -1;
          at = codeRanges[codeIndex].end - 1;
          continue;
        }
        if (isolateParagraphs)
          while (nextParagraphStart < paragraphStarts.length && at >= paragraphStarts[nextParagraphStart]) {
            paragraph++;
            nextParagraphStart++;
          }
        if (text.slice(at, at + length) !== token || escapedAt(text, at) || (accept && !accept(at))) continue;
        if (open < 0) {
          open = at;
          openParagraph = paragraph;
        } else if (!isolateParagraphs || openParagraph === paragraph) {
          addPair(open, at + length, type, token);
          open = -1;
        } else {
          open = at;
          openParagraph = paragraph;
        }
        at += length - 1;
      }
      if (closeWhenOpen) addOpen(open, type, token);
    }
    /**
     * @param {string} openToken
     * @param {string} closeToken
     * @param {PureMarkType} type
     */
    function pairAsymmetric(openToken, closeToken, type) {
      if (pairCount >= MAX_SEMANTIC_SEGMENTS) return;
      var stack = [],
        codeIndex = 0,
        openLength = openToken.length,
        closeLength = closeToken.length;
      for (var at = 0; at < text.length && pairCount < MAX_SEMANTIC_SEGMENTS; at++) {
        while (codeIndex < codeRanges.length && at >= codeRanges[codeIndex].end) codeIndex++;
        if (codeIndex < codeRanges.length && at >= codeRanges[codeIndex].start) {
          stack = [];
          at = codeRanges[codeIndex].end - 1;
          continue;
        }
        if (text.slice(at, at + openLength) === openToken && !escapedAt(text, at)) {
          stack.push(at);
          at += openLength - 1;
          continue;
        }
        if (text.slice(at, at + closeLength) === closeToken && !escapedAt(text, at) && stack.length) {
          // The stack was just checked to be non-empty.
          addPair(/** @type {number} */ (stack.pop()), at + closeLength, type, openToken);
          at += closeLength - 1;
        }
      }
    }
    function collectCodeRanges() {
      codeRanges = [];
      Object.keys(pairs)
        .concat(Object.keys(opens))
        .sort(function (a, b) {
          return Number(a) - Number(b);
        })
        .forEach(function (start) {
          var pair = spanAt(Number(start)),
            last = codeRanges[codeRanges.length - 1];
          if (last && Number(start) <= last.end) last.end = Math.max(last.end, pair.end);
          else codeRanges.push({ start: Number(start), end: pair.end });
        });
    }
    pairSymmetric('```', 'code', null, false, true);
    collectCodeRanges();
    pairSymmetric('`', 'code', single('`'), true, true);
    // Code is opaque to every text marker. An outer marker spanning code stays literal,
    // so links and semantic markers inside code can never escape their protected range.
    collectCodeRanges();
    SEMANTIC_BRACKETS.forEach(function (bracket) {
      pairAsymmetric(bracket[0], bracket[1], bracket[2]);
    });
    pairSymmetric('"', 'quote');
    pairSymmetric('**', 'bold', null, true, true);
    pairSymmetric('*', 'narration', single('*'), true, true);
    return cutSegments(text, spanAt);
  }
  // Block Markdown for message text: GFM tables, ATX headings, lists, block quotes and rules, checked
  // against ST's showdown setup. Lines touched by code (a fence, or inline code spanning lines) and a
  // line shared with an HTML element stay ordinary text, and the text inside every block still goes
  // through semanticSegments. Narrower than showdown on purpose: `#` needs a space, a line followed by
  // `---` is text plus a rule (no setext heading), no indented code, no lazy continuation lines.
  var MD_RULE = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/,
    MD_HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/,
    MD_LIST_ITEM = /^([ \t]*)([-*+]|\d{1,9}\.)[ \t]+(\S.*)$/,
    MD_QUOTE = /^ {0,3}> ?(.*)$/,
    MD_TABLE_DELIMITER = /^:?-{2,}:?$/,
    MD_BLOCK_HINT = /^(?: {0,3}(?:#{1,6}[ \t]|>|[-*+][ \t]|\d{1,9}\.[ \t]|[-*_][ \t]*[-*_][ \t]*[-*_])|.*\|)/m;
  /** @param {string} space */
  function markdownIndent(space) {
    return String(space || '').replace(/\t/g, '    ').length;
  }
  /** @param {string} line */
  function markdownTableCells(line) {
    var source = String(line).trim(),
      cells = [],
      cell = '',
      code = false;
    if (source[0] === '|') source = source.slice(1);
    if (source[source.length - 1] === '|' && source[source.length - 2] !== '\\') source = source.slice(0, -1);
    for (var at = 0; at < source.length; at++) {
      var char = source[at];
      if (char === '\\' && source[at + 1] === '|') {
        cell += '|';
        at++;
      } else if (char === '|' && !code) {
        cells.push(cell.trim());
        cell = '';
      } else {
        if (char === '`') code = !code;
        cell += char;
      }
    }
    cells.push(cell.trim());
    return cells;
  }
  /**
   * @param {PureMarkdownLine[]} lines
   * @param {number} start
   * @returns {{ block: PureMarkdownTable, end: number } | null}
   */
  function markdownTable(lines, start) {
    var head = lines[start],
      delimiter = lines[start + 1];
    if (!delimiter || head.opaque || delimiter.opaque || head.text.indexOf('|') < 0 || delimiter.text.indexOf('|') < 0)
      return null;
    var styles = markdownTableCells(delimiter.text),
      headers = markdownTableCells(head.text);
    if (
      headers.length < styles.length ||
      !styles.every(function (cell) {
        return MD_TABLE_DELIMITER.test(cell);
      })
    )
      return null;
    var align = headers.map(function (_, index) {
        var style = styles[index] || '';
        if (/^:.*:$/.test(style)) return 'center';
        if (/:$/.test(style)) return 'right';
        return /^:/.test(style) ? 'left' : '';
      }),
      rows = [],
      at = start + 2;
    while (at < lines.length && !lines[at].opaque && lines[at].text.trim() && lines[at].text.indexOf('|') >= 0) {
      // A row keeps only the cells it wrote (at most the header width); the renderer fills the rest, and a
      // streaming row's last written cell is the one still being typed.
      rows.push(markdownTableCells(lines[at].text).slice(0, headers.length));
      at++;
    }
    return { block: { type: 'table', align: align, head: headers, rows: rows }, end: at };
  }
  /**
   * @param {PureMarkdownLine} line
   * @returns {PureListMarker | null}
   */
  function markdownListMarker(line) {
    var match = !line.opaque && !MD_RULE.test(line.text) && line.text.match(MD_LIST_ITEM);
    if (!match) return null;
    var number = /\d/.test(match[2]) ? parseInt(match[2], 10) : null;
    return { indent: markdownIndent(match[1]), ordered: number !== null, number: number, text: match[3] };
  }
  // An ordered list keeps its first number as `start` (null for bullets); showdown writes it out when it is not 1.
  /**
   * @param {PureMarkdownLine[]} lines
   * @param {number} start  A list item line.
   * @returns {{ list: PureMarkdownList, end: number }}
   */
  function markdownList(lines, start) {
    // Callers start a list only at a line that is a list item.
    var first = /** @type {PureListMarker} */ (markdownListMarker(lines[start])),
      /** @type {PureMarkdownList} */ list = { type: 'list', ordered: first.ordered, start: first.number, items: [] },
      /** @type {PureMarkdownListItem | null} */ item = null,
      at = start;
    while (at < lines.length && !lines[at].opaque) {
      var line = lines[at],
        marker = markdownListMarker(line);
      if (marker) {
        if (marker.indent < first.indent) break;
        if (item && marker.indent >= first.indent + 2) {
          var nested = markdownList(lines, at);
          item.lists.push(nested.list);
          at = nested.end;
          continue;
        }
        if (marker.ordered !== first.ordered) break;
        item = { text: marker.text, lists: [] };
        list.items.push(item);
        at++;
      } else if (!line.text.trim()) {
        // Blank lines between items keep one list; anything else after a blank line ends it.
        var ahead = at + 1;
        while (ahead < lines.length && !lines[ahead].opaque && !lines[ahead].text.trim()) ahead++;
        var following = ahead < lines.length ? markdownListMarker(lines[ahead]) : null;
        if (
          !following ||
          following.indent < first.indent ||
          (following.indent < first.indent + 2 && following.ordered !== first.ordered)
        )
          break;
        at = ahead;
      } else if (
        item &&
        // A run of zero or more blanks matches every line.
        markdownIndent(/** @type {RegExpMatchArray} */ (line.text.match(/^[ \t]*/))[0]) >= first.indent + 2
      ) {
        item.text += '\n' + line.text.trim();
        at++;
      } else break;
    }
    return { list: list, end: at };
  }
  /**
   * @param {PureMarkdownLine[]} lines
   * @returns {PureMarkdownBlock[]}
   */
  function markdownBlockList(lines) {
    var /** @type {PureMarkdownBlock[]} */ blocks = [],
      /** @type {string[]} */ paragraph = [];
    function flush() {
      if (paragraph.length) blocks.push({ type: 'text', text: paragraph.join('\n') });
      paragraph = [];
    }
    for (var at = 0; at < lines.length; ) {
      var line = lines[at],
        match;
      if (!line.opaque) {
        if (MD_RULE.test(line.text)) {
          flush();
          blocks.push({ type: 'rule' });
          at++;
          continue;
        }
        if ((match = line.text.match(MD_HEADING)) && match[2].trim()) {
          flush();
          blocks.push({ type: 'heading', level: match[1].length, text: match[2] });
          at++;
          continue;
        }
        var table = markdownTable(lines, at);
        if (table) {
          flush();
          blocks.push(table.block);
          at = table.end;
          continue;
        }
        if (MD_QUOTE.test(line.text)) {
          var quoted = [];
          while (at < lines.length && !lines[at].opaque && (match = lines[at].text.match(MD_QUOTE))) {
            quoted.push({ text: match[1], opaque: false });
            at++;
          }
          flush();
          blocks.push({ type: 'quote', blocks: markdownBlockList(quoted) });
          continue;
        }
        var marker = markdownListMarker(line);
        if (marker && marker.indent <= 3) {
          var list = markdownList(lines, at);
          flush();
          blocks.push(list.list);
          at = list.end;
          continue;
        }
      }
      paragraph.push(line.text);
      at++;
    }
    flush();
    // A block element already breaks the line, so blank lines beside it would only add gaps.
    return blocks
      .map(
        /** @returns {PureMarkdownBlock} */ function (block, index) {
          if (block.type !== 'text') return block;
          var text = block.text;
          if (index > 0) text = text.replace(/^(?:[ \t]*\r?\n)+/, '');
          if (index < blocks.length - 1) text = text.replace(/(?:\r?\n[ \t]*)+$/, '');
          return { type: 'text', text: text };
        }
      )
      .filter(function (block) {
        return block.type !== 'text' || block.text !== '';
      });
  }
  /**
   * @param {string} text
   * @param {boolean} includeOpen
   * @param {boolean} multilineOnly
   */
  function semanticCodeRanges(text, includeOpen, multilineOnly) {
    var /** @type {[number, number][]} */ ranges = [],
      offset = 0;
    semanticSegments(text, includeOpen).forEach(function (segment) {
      if (segment.type === 'code' && (!multilineOnly || /\n/.test(segment.text)))
        ranges.push([offset, offset + segment.text.length]);
      offset += segment.text.length;
    });
    return ranges;
  }
  /**
   * @param {[number, number][]} ranges
   * @param {number} start
   * @param {number} end
   */
  function overlapsRange(ranges, start, end) {
    return ranges.some(function (range) {
      return range[0] < end && range[1] > start;
    });
  }
  // options.includeOpen follows semanticSegments; options.leadInline / trailInline mark a first or last
  // line that shares its source line with an inline HTML element, which never starts a block.
  /** @type {PureApi['markdownBlocks']} */
  function markdownBlocks(text, options) {
    text = String(text || '');
    options = options || {};
    if (!MD_BLOCK_HINT.test(text)) return [{ type: 'text', text: text }];
    var codeRanges = semanticCodeRanges(text, options.includeOpen === true, true),
      starts = [0],
      breaks = /\r?\n/g,
      found;
    while ((found = breaks.exec(text))) starts.push(found.index + found[0].length);
    var lines = starts.map(function (start, index) {
      var end = index + 1 < starts.length ? starts[index + 1] : text.length;
      return {
        text: text.slice(start, end).replace(/\r?\n$/, ''),
        opaque:
          (index === 0 && options.leadInline === true) ||
          (index === starts.length - 1 && options.trailInline === true) ||
          overlapsRange(codeRanges, start, end),
      };
    });
    return markdownBlockList(lines);
  }
  // Links outside code become slots before semantic scanning, so URL punctuation is opaque.
  // `![alt](src)` is left to the image path.
  /** @type {PureApi['markdownLinks']} */
  function markdownLinks(text, includeOpen) {
    text = String(text || '');
    if (text.indexOf('](') < 0 && !/https?:\/\//i.test(text)) return { text: text, links: [] };
    var /** @type {PureMarkdownLink[]} */ links = [],
      codeRanges = semanticCodeRanges(text, includeOpen === true, false),
      output = text.replace(
        /(!?)\[([^[\]\n]+)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?:[ \t]+"[^"\n]*")?\)/g,
        function (raw, image, label, url, at) {
          if (image || overlapsRange(codeRanges, at, at + raw.length)) return raw;
          links.push({ raw: raw, label: label, url: url });
          return '' + (links.length - 1) + '';
        }
      );
    // Recompute ranges after Markdown slots changed offsets. Private-use characters delimit
    // protected links, images and reasoning fragments rather than belonging to a naked URL.
    codeRanges = semanticCodeRanges(output, includeOpen === true, false);
    var /** @type {PureRange[]} */ emphasisEnds = [];
    /**
     * @param {string} source
     * @param {number} base
     * @param {number} depth
     */
    function collectEmphasisEnds(source, base, depth) {
      if (depth > 16) return;
      var offset = base;
      semanticSegments(source, false).forEach(function (segment) {
        var markerLength = String(segment.marker || '').length;
        if (segment.type === 'bold' || segment.type === 'narration')
          emphasisEnds.push({ start: offset, end: offset + segment.text.length - markerLength });
        if (segment.type === 'quote' || segment.type === 'paren' || segment.type === 'bracket')
          collectEmphasisEnds(segment.text.slice(markerLength, -markerLength), offset + markerLength, depth + 1);
        offset += segment.text.length;
      });
    }
    collectEmphasisEnds(output, 0, 0);
    output = output.replace(/\bhttps?:\/\/[^\s<>"'`-]+/gi, function (raw, at) {
      if (overlapsRange(codeRanges, at, at + raw.length)) return raw;
      var url = raw,
        suffix = '',
        /** @type {Record<string, string | undefined>} */ closing = { ')': '(', ']': '[', '}': '{' };
      var emphasis = emphasisEnds.find(function (range) {
        return at >= range.start && at < range.end && at + raw.length > range.end;
      });
      if (emphasis) {
        suffix = url.slice(emphasis.end - at);
        url = url.slice(0, emphasis.end - at);
      }
      if (/~~$/.test(url) && (output.slice(0, at).match(/~~/g) || []).length % 2 === 1) {
        suffix = '~~' + suffix;
        url = url.slice(0, -2);
      }
      while (url && /[.,!?;:，。！？；：、)\]}>）】》」』”]$/.test(url)) {
        var last = url.slice(-1),
          open = closing[last];
        if (open && url.split(open).length >= url.split(last).length) break;
        suffix = last + suffix;
        url = url.slice(0, -1);
      }
      if (!url) return raw;
      links.push({ raw: url, label: url, url: url });
      return '' + (links.length - 1) + '' + suffix;
    });
    return { text: output, links: links };
  }
  // `options.slots` lets several calls share one token counter, so fragments protected in different
  // parts of the same request never collide. `options.patterns` protects host-supplied control
  // strings that the reader never sees; the array is shared the same way and a pattern without `g` is
  // removed from it once it has matched, so one message spends it once.
  /** @type {PureApi['protectTranslationMarkup']} */
  function protectTranslationMarkup(source, options) {
    options = options || {};
    var slots = Array.isArray(options.slots) ? options.slots : [],
      text = String(source || ''),
      nextIndex =
        options.nextIndex && typeof options.nextIndex === 'object' ? options.nextIndex : { value: slots.length };
    /**
     * @param {unknown} value
     * @param {PureSlotKind} [kind]
     */
    function keep(value, kind) {
      var token = '__YEYU_KEEP_' + nextIndex.value++ + '__';
      slots.push({ token: token, value: String(value || ''), kind: kind || '' });
      return token;
    }
    text.replace(/__YEYU_(?:KEEP|PART)_(\d+)__/gi, function (_, index) {
      nextIndex.value = Math.max(nextIndex.value, Number(index) + 1);
      return _;
    });
    // Placeholder-looking source text is user data. Hide it behind a non-colliding slot before any
    // generated separator is introduced, otherwise a literal PART token can split the provider reply
    // and a literal KEEP token nested in a macro can be mistaken for one of our inner slots.
    text = text.replace(/__YEYU_(?:KEEP|PART)_\d+__/gi, function (value) {
      return keep(value, 'source-placeholder');
    });
    /** @param {string} body */
    function naturalLanguageCodeBlock(body) {
      var value = String(body || ''),
        dialogue = /\[\s*\d{1,2}:\d{2}(?:\s*[AP]M)?\s*\]|\]\s*(?:to|给|对|->)\s*\[/im.test(value),
        label = /^\s*[^\r\n:：]{1,40}\s*[:：]\s+\S/m.test(value),
        program =
          /^\s*(?:#include|import\s|export\s|function\s|const\s|let\s|var\s|class\s|SELECT\s|<\/?[a-z])/im.test(
            value
          ) || /[{};]\s*(?:$|\r?$)/m.test(value);
      return dialogue || label || !program;
    }
    var patterns = Array.isArray(options.patterns) ? options.patterns : [];
    for (var patternIndex = 0; patternIndex < patterns.length; patternIndex++) {
      var pattern = patterns[patternIndex];
      try {
        // The same pattern object serves every span of one message, so its lastIndex must not carry
        // over from the previous span.
        pattern.lastIndex = 0;
        var beforePattern = text;
        text = text.replace(pattern, function (value) {
          return keep(value, 'hidden-trigger');
        });
        // A display script without `g` rewrites one hit in the whole message. Once it has been spent
        // here, the spans that follow must leave their own hits to the translator.
        if (!pattern.global && text !== beforePattern) {
          patterns.splice(patternIndex, 1);
          patternIndex--;
        }
      } catch {
        // A pattern that throws protects nothing; the span stays translatable.
      }
    }
    text = text.replace(/```([^\r\n]*)\r?\n([\s\S]*?)\r?\n```/g, function (value, language, body) {
      if (!naturalLanguageCodeBlock(body)) return keep(value);
      return keep('```' + String(language || '') + '\n', 'natural-fence') + body + keep('\n```', 'natural-fence');
    });
    text = text.replace(/```[\s\S]*?```/g, function (value) {
      return keep(value);
    });
    text = text.replace(/<\s*(?:audio|video|a)\b[^>]*>[\s\S]*?<\s*\/\s*(?:audio|video|a)\s*>/gi, function (value) {
      return keep(value);
    });
    text = text.replace(/<\s*(?:img|audio|video)\b[^>]*\/?>/gi, function (value) {
      return keep(value);
    });
    text = text.replace(/!?\[[^\]\r\n]*\]\(\s*[\s\S]*?\)/g, function (value) {
      return keep(value);
    });
    text = text.replace(/<[^>\r\n]+>/g, function (value) {
      return keep(value);
    });
    // `}` ends a URL here: macros carry their address inline (`{{audio::https://…}}`), and swallowing
    // the closing pair would leave the macro scan below without a delimiter to find.
    text = text.replace(/https?:\/\/[^\s<>'"）)】}]+/gi, function (value) {
      return keep(value);
    });
    // Macro delimiters nest, so the closing pair is matched by scanning depth rather than by a regex.
    var cursor = 0,
      scanned = '';
    while (cursor < text.length) {
      var open = text.indexOf('{{', cursor);
      if (open < 0) break;
      var depth = 1,
        at = open + 2,
        close = -1;
      while (at < text.length - 1) {
        if (text.slice(at, at + 2) === '{{') {
          depth++;
          at += 2;
          continue;
        }
        if (text.slice(at, at + 2) === '}}') {
          depth--;
          at += 2;
          if (!depth) close = at;
          if (!depth) break;
          continue;
        }
        at++;
      }
      if (close < 0) {
        // An unpaired `{{` loses only its own protection. Giving up on the rest of the text here left
        // every macro after it exposed to the model.
        scanned += text.slice(cursor, open + 2);
        cursor = open + 2;
        continue;
      }
      scanned += text.slice(cursor, open) + keep(text.slice(open, close));
      cursor = close;
    }
    text = scanned + text.slice(cursor);
    return { source: text, slots: slots };
  }
  // The translation placeholders form one format: `__YEYU_KEEP_N__` stands for a protected fragment and
  // `__YEYU_PART_N__` separates the spans of one request. Models sometimes respace or rehyphenate them,
  // so a reply is also read in that loose spelling. protectTranslationMarkup is serialized into the regex
  // Worker by itself and therefore spells the strict form inline; the read-back below is main-thread only.
  // `kind` and `index` are regex sources, so callers can pass a capture group in place of a number.
  /**
   * @param {string} kind
   * @param {number | string} index
   * @param {boolean} [loose]
   */
  function translationTokenSource(kind, index, loose) {
    return loose ? '__\\s*YEYU[ _-]*' + kind + '[ _-]*' + index + '\\s*__' : '__YEYU_' + kind + '_' + index + '__';
  }
  /** @type {PureApi['translationPartToken']} */
  function translationPartToken(index) {
    return translationTokenSource('PART', index);
  }
  // The reply must come back with exactly the separators it was given, in order: a missing or
  // reordered one would make every following span land in the wrong place in the message.
  /** @type {PureApi['splitTranslationParts']} */
  function splitTranslationParts(text, count) {
    var value = String(text == null ? '' : text);
    if (count <= 1) return [value];
    /** @param {boolean} loose */
    function attempt(loose) {
      var pattern = new RegExp(translationTokenSource('PART', '(\\d+)', loose), loose ? 'gi' : 'g'),
        parts = [],
        cursor = 0,
        match;
      while ((match = pattern.exec(value))) {
        parts.push(value.slice(cursor, match.index));
        cursor = match.index + match[0].length;
        if (Number(match[1]) !== parts.length) return null;
      }
      parts.push(value.slice(cursor));
      return parts.length === count ? parts : null;
    }
    return attempt(false) || attempt(true);
  }
  // Protected regions nest: a fragment that a later rule swallowed whole always took its number after
  // the fragments already protected inside it, so the containing slot is always the higher number.
  // Restoring from the highest number down therefore puts every container back before the tokens it
  // contains are looked for. Walking the other way reported those inner tokens as missing, appended
  // them to the end of the message and left them spelled out literally inside the container.
  // `missing` reports the slots whose token the reply dropped, in the order they were protected.
  // The replacer is a function because protected fragments are raw source: $&, $$, $` and $' inside
  // them must be written back literally instead of being expanded.
  /** @param {PureTranslationSlot} slot */
  function translationSlotLiteral(slot) {
    return function () {
      return slot.value;
    };
  }
  /** @type {PureApi['restoreTranslationMarkup']} */
  function restoreTranslationMarkup(value, slots) {
    var text = String(value || ''),
      rows = Array.isArray(slots) ? slots : [],
      missing = [];
    for (var i = rows.length - 1; i >= 0; i--) {
      var slot = rows[i],
        index = Number((/(\d+)/.exec(slot.token) || [])[1]),
        strict = new RegExp(translationTokenSource('KEEP', index), 'g'),
        loose = new RegExp(translationTokenSource('KEEP', index, true), 'gi'),
        literal = translationSlotLiteral(slot);
      if (strict.test(text)) text = text.replace(strict, literal);
      else if (loose.test(text)) text = text.replace(loose, literal);
      else {
        missing.push(slot);
        text += (text && !/\n$/.test(text) ? '\n' : '') + slot.value;
      }
    }
    missing.reverse();
    return { text: text, missing: missing };
  }
  // Whatever is written back must contain no placeholder of ours. A reply that moved a token into
  // another span, invented a separator or dropped one leaves exactly this residue behind, and the
  // loose spellings are covered because the restore accepts them too.
  /** @type {PureApi['translationPlaceholderResidue']} */
  function translationPlaceholderResidue(value, original) {
    /** @param {unknown} source */
    function counts(source) {
      var /** @type {Record<string, number>} */ result = Object.create(null),
        pattern = new RegExp(translationTokenSource('(KEEP|PART)', '(\\d+)', true), 'gi'),
        match;
      while ((match = pattern.exec(String(source || '')))) {
        var key = String(match[1]).toUpperCase() + ':' + Number(match[2]);
        result[key] = (result[key] || 0) + 1;
      }
      return result;
    }
    var actual = counts(value),
      allowed = counts(original);
    return Object.keys(actual).some(function (key) {
      return actual[key] > (allowed[key] || 0);
    });
  }
  /** @type {PureApi['translationComparableText']} */
  function translationComparableText(value) {
    return String(value || '')
      .replace(new RegExp(translationTokenSource('KEEP', '\\d+'), 'g'), '')
      .replace(/<[^>]+>/g, '')
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\s+/g, '');
  }
  // A tolerant reader for complete or truncated JSON text. Positions are indexes into the text.
  /** @type {Record<string, string | undefined>} */
  var JSON_ESCAPES = {
    '"': '"',
    '\\': '\\',
    '/': '/',
    b: '\b',
    f: '\f',
    n: '\n',
    r: '\r',
    t: '\t',
  };
  /**
   * @param {string} text
   * @param {number} pos
   */
  function jsonSpaceEnd(text, pos) {
    while (pos < text.length && (text[pos] === ' ' || text[pos] === '\t' || text[pos] === '\r' || text[pos] === '\n'))
      pos++;
    return pos;
  }
  /**
   * Decodes the escape sequence whose backslash is at `pos`; null while the end of the text cuts it
   * off. A leading surrogate also waits until the text shows whether its trailing half follows, so a
   * stream never emits half a pair.
   * @param {string} text
   * @param {number} pos
   * @returns {{ value: string, end: number } | null}
   */
  function jsonEscape(text, pos) {
    var len = text.length;
    if (pos + 1 >= len) return null;
    var esc = text[pos + 1];
    if (esc !== 'u') {
      var mapped = JSON_ESCAPES[esc];
      return { value: mapped !== undefined ? mapped : esc, end: pos + 2 };
    }
    if (pos + 6 > len) return null;
    var hex = text.slice(pos + 2, pos + 6);
    if (!/^[0-9a-fA-F]{4}$/.test(hex)) return { value: 'u', end: pos + 2 };
    var code = parseInt(hex, 16),
      end = pos + 6;
    if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      (end >= len || (text[end] === '\\' && (end + 1 >= len || (text[end + 1] === 'u' && end + 6 > len))))
    )
      return null;
    return { value: String.fromCharCode(code), end: end };
  }
  /**
   * Decodes the string that opens at `pos`; null when no string opens there.
   * @param {string} text
   * @param {number} pos
   * @returns {PureJsonString | null}
   */
  function readJsonString(text, pos) {
    if (text[pos] !== '"') return null;
    var out = '';
    pos++;
    while (pos < text.length) {
      var ch = text[pos];
      if (ch === '"') return { complete: true, value: out, end: pos + 1 };
      if (ch !== '\\') {
        out += ch;
        pos++;
        continue;
      }
      var escape = jsonEscape(text, pos);
      if (!escape) break;
      out += escape.value;
      pos = escape.end;
    }
    return { complete: false, value: out, end: pos };
  }
  /**
   * The position just past the non-string value at `pos`, or -1 when the text ends inside it. Brackets
   * are matched past nested strings; a scalar runs to the next delimiter.
   * @param {string} text
   * @param {number} pos
   */
  function skipJsonValue(text, pos) {
    if (text[pos] === '{' || text[pos] === '[') {
      var depth = 0;
      while (pos < text.length) {
        var cur = text[pos];
        if (cur === '"') {
          var nested = readJsonString(text, pos);
          if (!nested || !nested.complete) return -1;
          pos = nested.end;
          continue;
        }
        if (cur === '{' || cur === '[') depth++;
        else if (cur === '}' || cur === ']') {
          depth--;
          if (!depth) return pos + 1;
        }
        pos++;
      }
      return -1;
    }
    while (pos < text.length && !/[,\}\]\s]/.test(text[pos])) pos++;
    return pos < text.length ? pos : -1;
  }
  /**
   * Reads the `"key": value` member at `pos`; null when no complete key and colon start there.
   * @param {string} text
   * @param {number} pos
   * @returns {PureJsonMember | null}
   */
  function readJsonMember(text, pos) {
    var key = readJsonString(text, pos);
    if (!key || !key.complete) return null;
    pos = jsonSpaceEnd(text, key.end);
    if (text[pos] !== ':') return null;
    pos = jsonSpaceEnd(text, pos + 1);
    var value = readJsonString(text, pos),
      end = value ? (value.complete ? value.end : -1) : skipJsonValue(text, pos);
    return { key: key.value, value: value, end: end };
  }
  // An empty value defers to the next name in the list unless it is still streaming in.
  /** @param {PureJsonFieldHit} hit */
  function usableJsonHit(hit) {
    return hit.value !== '' || !hit.complete;
  }
  // Incrementally decode one top-level string field (or first matching key in a list) from a complete or
  // truncated JSON object. Incomplete escapes and trailing high surrogates wait for the next chunk.
  /** @type {PureApi['extractJsonStringField']} */
  function extractJsonStringField(raw, fieldName) {
    var text = String(raw == null ? '' : raw),
      singleTarget = !Array.isArray(fieldName),
      // fieldName is an array whenever singleTarget is false.
      targets = singleTarget ? [String(fieldName || '')] : /** @type {string[]} */ (fieldName).map(String),
      /** @type {Record<string, PureJsonFieldHit>} */ matches = Object.create(null),
      pos = jsonSpaceEnd(text, 0);
    if (text[pos] !== '{') return { found: false, complete: false, value: '' };
    pos = jsonSpaceEnd(text, pos + 1);
    while (pos < text.length && text[pos] !== '}') {
      var member = readJsonMember(text, pos);
      if (!member) break;
      if (targets.indexOf(member.key) >= 0) {
        if (member.value) {
          /** @type {PureJsonFieldHit} */
          var hit = { found: true, complete: member.value.complete, value: member.value.value, fieldName: member.key };
          // With a list, the first name wins as soon as it has text; a later name must wait for the end.
          if (singleTarget || (member.key === targets[0] && usableJsonHit(hit))) return hit;
          matches[member.key] = hit;
        } else if (singleTarget) break;
      }
      if (member.end < 0) break;
      pos = jsonSpaceEnd(text, member.end);
      if (text[pos] === ',') pos = jsonSpaceEnd(text, pos + 1);
    }
    for (var i = 0; i < targets.length; i++) {
      var candidate = matches[targets[i]];
      if (candidate && usableJsonHit(candidate)) return candidate;
    }
    return { found: false, complete: false, value: '' };
  }
  g.YeyuPure = {
    extractJsonStringField: extractJsonStringField,
    protectTranslationMarkup: protectTranslationMarkup,
    translationPartToken: translationPartToken,
    splitTranslationParts: splitTranslationParts,
    restoreTranslationMarkup: restoreTranslationMarkup,
    translationPlaceholderResidue: translationPlaceholderResidue,
    translationComparableText: translationComparableText,
    deepMerge: deepMerge,
    estTokens: estTokens,
    trimToTokenBudget: trimToTokenBudget,
    sanitizeText: sanitizeText,
    parseSSEBuffer: parseSSEBuffer,
    worldBookSelectiveMatch: worldBookSelectiveMatch,
    stablePercent: stablePercent,
    visibleCharacterCount: visibleCharacterCount,
    readableMessageText: readableMessageText,
    matchSnippetHtml: matchSnippetHtml,
    decodeAttrText: decodeAttrText,
    escapeHtmlAttr: escapeHtmlAttr,
    inlineJsArg: inlineJsArg,
    mediaTypes: MEDIA_TYPES,
    trimToStartSentence: trimToStartSentence,
    trimToEndSentence: trimToEndSentence,
    safeImageSource: safeImageSource,
    remoteImageUrl: remoteImageUrl,
    safeImagePresentation: safeImagePresentation,
    extractImageRefs: extractImageRefs,
    cleanCreatorNotes: cleanCreatorNotes,
    safeColor: safeColor,
    analyzeImagePixels: analyzeImagePixels,
    analyzePerceptualPalette: analyzePerceptualPalette,
    buildSemanticPalette: buildSemanticPalette,
    spreadHues: spreadHues,
    identityColor: identityColor,
    identityHue: identityHue,
    colorHue: colorHue,
    splitReasoningContent: splitReasoningContent,
    reasoningBlockEnd: reasoningBlockEnd,
    reasoningAnswerMarker: reasoningAnswerMarker,
    rgbToOklch: rgbToOklch,
    oklchToHex: oklchToHex,
    contrastRatio: contrastRatio,
    resolveThemeMode: resolveThemeMode,
    filterSessions: filterSessions,
    redactExportCredentials: redactExportCredentials,
    uniqueTextList: uniqueTextList,
    hasCjk: hasCjk,
    extractParticipantRegistry: extractParticipantRegistry,
    semanticSegments: semanticSegments,
    markdownBlocks: markdownBlocks,
    markdownLinks: markdownLinks,
  };
})(typeof window !== 'undefined' ? window : globalThis);
