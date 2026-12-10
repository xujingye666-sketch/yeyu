/**
 * A lorebook row in RisuAI's loreBook shape.
 * @typedef {Object} RisuLorebookEntry
 * @property {string} key  Comma-separated keywords.
 * @property {string} secondkey
 * @property {number} insertorder
 * @property {string} comment
 * @property {string} content  Decorator lines followed by the prompt.
 * @property {string} mode  'normal', 'folder', 'child', ...
 * @property {boolean} alwaysActive
 * @property {boolean} selective
 * @property {OpenRecord} extentions  Upstream's spelling; kept as stored.
 * @property {unknown} activationPercent
 * @property {unknown} loreCache
 * @property {boolean} useRegex
 * @property {unknown} bookVersion
 * @property {unknown} id  A child row activates through the row with the same id.
 * @property {unknown} folder
 */
/**
 * @typedef {Object} RisuLorebookSettings
 * @property {number} scanDepth
 * @property {number} tokenBudget  0 is unlimited.
 * @property {boolean} recursiveScanning
 * @property {boolean} fullWordMatching
 */
/** @typedef {{scanDepth?: unknown, tokenBudget?: unknown, recursiveScanning?: unknown, fullWordMatching?: unknown}} RisuLorebookSettingsInput */
/**
 * @typedef {Object} RisuLorebookCharacterBook
 * @property {RisuLorebookEntry[]} entries
 * @property {RisuLorebookSettings | null} settings  Null unless the book sets all of its scan settings.
 */
/**
 * A chat message in RisuAI's official shape.
 * @typedef {Object} RisuLorebookMessage
 * @property {string} [role]  'user' or 'char'.
 * @property {unknown} [data]  Read when present, else content.
 * @property {unknown} [content]
 * @property {string} [name]
 * @property {string} [saying]  The speaking character's id.
 */
/**
 * @typedef {Object} RisuLorebookResolveOptions
 * @property {(OpenRecord | null)[]} [entries]
 * @property {RisuLorebookMessage[]} [messages]
 * @property {RisuLorebookSettingsInput | null} [settings]
 * @property {number} [chatLength]  Defaults to the message count plus one.
 * @property {number} [greetingIndex]
 * @property {(text: string) => unknown} [render]
 * @property {(text: string) => unknown} [tokenize]
 * @property {() => number} [random]
 * @property {(key: string) => unknown} [getChatVar]
 * @property {(key: string, value: string) => void} [setChatVar]
 * @property {string} [userName]
 * @property {string} [characterName]
 * @property {Record<string, string>} [characterNames]  By character id.
 */
/**
 * @typedef {Object} RisuLorebookInject
 * @property {'append' | 'prepend' | 'replace'} operation
 * @property {string} location  The target entry's source (inject_lore) or prompt location (inject_at).
 * @property {string} param  The text replace looks for.
 * @property {boolean} lore  Targets another active entry rather than a prompt location.
 */
/**
 * @typedef {Object} RisuLorebookActive
 * @property {number} depth
 * @property {string} pos  '', 'depth', 'reverse_depth', 'pt_<name>' or a description slot.
 * @property {string} prompt
 * @property {string} role
 * @property {number} order
 * @property {number} tokens
 * @property {number} priority
 * @property {string} source
 * @property {RisuLorebookInject | null} inject
 * @property {number} index  In the resolved entry list.
 * @property {string} [renderedPrompt]  Set by the regex worker when asked to render actives.
 */
/** @typedef {RisuLorebookActive & {inject: RisuLorebookInject}} RisuLorebookInjectingActive */
/**
 * @typedef {Object} RisuLorebookMatch
 * @property {string} prompt
 * @property {string} source
 * @property {string} activated  The key that matched.
 */
/**
 * @typedef {Object} RisuLorebookResolved
 * @property {RisuLorebookActive[]} actives
 * @property {RisuLorebookMatch[]} matchLog
 * @property {string[]} disabledUiPrompts
 * @property {number} usedTokens
 * @property {number[]} activatedIndexes
 */
/**
 * @typedef {Object} RisuLorebookCapabilities
 * @property {readonly string[]} sources
 * @property {readonly string[]} decorators
 * @property {readonly string[]} docOnlyNoOpDecorators
 * @property {readonly string[]} unsupportedDecorators
 * @property {string} tokenizer
 */
/**
 * @typedef {Object} RisuLorebookApi
 * @property {(entry: OpenRecord | null | undefined) => RisuLorebookEntry} normalizeEntry
 * @property {(book: OpenRecord | null | undefined) => RisuLorebookCharacterBook} normalizeCharacterBook
 * @property {(settings: RisuLorebookSettingsInput | null | undefined) => RisuLorebookSettings} normalizeSettings
 * @property {(value: unknown, callback: (name: string, args: string[]) => boolean | undefined) => string} parseDecorators
 * @property {(options: RisuLorebookResolveOptions) => RisuLorebookResolved} resolve
 * @property {(value: unknown, location: string, resolved: RisuLorebookResolved | null | undefined) => string} applyInjection
 * @property {(value: unknown, resolved: RisuLorebookResolved | null | undefined, maxDepth?: unknown) => string} applyPosition  maxDepth defaults to 5.
 * @property {RisuLorebookCapabilities} capabilities
 */

/**
 * One resolve call's inputs, with callbacks defaulted, and what it accumulates.
 * @typedef {Object} RisuLorebookResolveContext
 * @property {RisuLorebookResolveOptions} options
 * @property {RisuLorebookEntry[]} fullLore
 * @property {RisuLorebookMessage[]} messages
 * @property {RisuLorebookSettings} settings
 * @property {number} chatLength
 * @property {number} greetingIndex
 * @property {(text: string) => unknown} render
 * @property {(text: string) => unknown} tokenize
 * @property {() => number} random
 * @property {(key: string) => unknown} getChatVar
 * @property {(key: string, value: string) => void} setChatVar
 * @property {{prompt: string, data: string, source: string}[]} recursivePrompt
 * @property {RisuLorebookMatch[]} matchLog
 * @property {RisuLorebookActive[]} actives
 * @property {number[]} activatedIndexes
 * @property {string[]} disabledUiPrompts
 */
/**
 * What one entry's decorators decide during a matching pass.
 * @typedef {Object} RisuLorebookEvaluation
 * @property {RisuLorebookEntry} lore
 * @property {boolean} activated
 * @property {boolean} keepActivateAfterMatch
 * @property {boolean} dontActivateAfterMatch
 * @property {string} pos
 * @property {RisuLorebookInject | null} inject
 * @property {number} depth
 * @property {number} scanDepth
 * @property {number} order
 * @property {number} priority
 * @property {'none' | 'activate' | 'deactivate'} forceState
 * @property {string} role
 * @property {{keys: string[], negative: boolean, all?: boolean}[]} searchQueries
 * @property {boolean} fullWordMatching
 * @property {boolean} dontSearchWhenRecursive
 * @property {boolean | 'global'} itemRecursive
 */
/** @typedef {{source: string, prompt: string, data: string}} RisuLorebookSearchRow */
/**
 * Applies one decorator; false means it was not understood, which enables the triple-@ fallback row after it.
 * @typedef {(state: RisuLorebookEvaluation, args: string[], context: RisuLorebookResolveContext) => boolean} RisuLorebookDecorator
 */
/**
 * A converted SillyTavern entry while its extension fields become decorator lines.
 * @typedef {{content: string, selective: boolean, secondary: string[]}} RisuLorebookBookRow
 */

/** @param {typeof globalThis} root */
function installYeyuRisuLorebook(root) {
  'use strict';

  /**
   * @template T
   * @param {T} value
   * @returns {T}
   */
  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  /**
   * @param {unknown} object
   * @param {string} key
   */
  function own(object, key) {
    return !!object && Object.prototype.hasOwnProperty.call(object, key);
  }

  /**
   * @param {unknown} value
   * @param {number} fallback
   */
  function number(value, fallback) {
    var parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  /**
   * @param {unknown} value
   * @returns {string[]}  Card keys are strings by spec; elements are not checked.
   */
  function keyList(value) {
    return Array.isArray(value) ? value.slice() : [];
  }

  /** @param {unknown} value */
  function hashText(value) {
    return root.YeyuRisuCBS.pickHashRand(5555, String(value == null ? '' : value)).toString();
  }

  // Fixed @risuai/ccardlib 0.4.2 decorator.parse semantics. The callback's
  // false result enables the following @@@ fallback, including across rows.
  /** @type {RisuLorebookApi['parseDecorators']} */
  function parseDecorators(value, callback) {
    var lines = String(value == null ? '' : value)
        .trim()
        .split('\n'),
      fallback = false;
    for (var index = 0; index < lines.length; index++) {
      var line = lines[index].trim();
      if (line === '@@@end') line = '@@end';
      if (!line.startsWith('@@')) return lines.slice(index).join('\n').trim();
      if (line.startsWith('@@@') && !fallback) continue;
      var split = line.indexOf(' ');
      if (split < 0) split = line.length;
      var name = line.slice(line.startsWith('@@@') ? 3 : 2, split),
        args = line
          .slice(split)
          .split(',')
          .map(function (item) {
            return item.trim();
          })
          .filter(Boolean);
      fallback = name !== '' && callback(name, args) === false;
    }
    return '';
  }

  /** @type {RisuLorebookApi['normalizeEntry']} */
  function normalizeRisuEntry(entry) {
    entry = entry && typeof entry === 'object' ? clone(entry) : {};
    return {
      key: String(entry.key == null ? '' : entry.key),
      secondkey: String(entry.secondkey == null ? '' : entry.secondkey),
      insertorder: number(entry.insertorder, 100),
      comment: String(entry.comment == null ? '' : entry.comment),
      content: String(entry.content == null ? '' : entry.content),
      mode: String(entry.mode || 'normal'),
      alwaysActive: entry.alwaysActive === true,
      selective: entry.selective === true,
      extentions: clone(entry.extentions || {}),
      activationPercent: own(entry, 'activationPercent') ? entry.activationPercent : undefined,
      loreCache: clone(entry.loreCache || null),
      useRegex: entry.useRegex === true,
      bookVersion: entry.bookVersion,
      id: entry.id,
      folder: entry.folder,
    };
  }

  // convertCharbook turns these SillyTavern extension fields into decorator lines, each consuming the
  // fields it read. Every step prepends, so a later step's lines come first.
  /** @type {((extensions: OpenRecord, row: RisuLorebookBookRow) => void)[]} */
  var BOOK_EXTENSION_STEPS = [
    function (extensions, row) {
      if (!extensions.useProbability || extensions.probability === undefined || extensions.probability === 100) return;
      row.content = '@@probability ' + extensions.probability + '\n' + row.content;
      delete extensions.useProbability;
      delete extensions.probability;
    },
    function (extensions, row) {
      if (extensions.position !== 4 || typeof extensions.depth !== 'number' || typeof extensions.role !== 'number')
        return;
      var role = ['system', 'user', 'assistant'][extensions.role] || 'system';
      row.content = '@@depth ' + extensions.depth + '\n@@role ' + role + '\n' + row.content;
      delete extensions.position;
      delete extensions.depth;
      delete extensions.role;
    },
    // selectiveLogic stays in the extensions, as upstream leaves it.
    function (extensions, row) {
      var logic = extensions.selectiveLogic;
      if (typeof logic !== 'number' || !row.secondary.length) return;
      if (logic === 1) {
        row.selective = false;
        row.content = '@@exclude_keys_all ' + row.secondary.join(',') + '\n' + row.content;
      } else if (logic === 2 || logic === 3) {
        row.selective = false;
        var directive = logic === 2 ? '@@exclude_keys ' : '@@additional_keys ';
        row.secondary.forEach(function (key) {
          row.content = directive + key + '\n' + row.content;
        });
      }
    },
    function (extensions, row) {
      if (typeof extensions.delay !== 'number' || extensions.delay <= 0) return;
      row.content = '@@activate_only_after ' + extensions.delay + '\n' + row.content;
      delete extensions.delay;
    },
    function (extensions, row) {
      if (extensions.match_whole_words !== true && extensions.match_whole_words !== false) return;
      row.content = (extensions.match_whole_words ? '@@match_full_word\n' : '@@match_partial_word\n') + row.content;
      delete extensions.match_whole_words;
    },
  ];

  /** @param {OpenRecord | null} source */
  function convertBookEntry(source) {
    source = source && typeof source === 'object' ? source : {};
    var extensions = clone(source.extensions || {}),
      content = String(source.content == null ? '' : source.content),
      keys = keyList(source.keys),
      /** @type {RisuLorebookBookRow} */
      row = {
        content: content,
        secondary: keyList(source.secondary_keys),
        selective: source.selective === true,
      },
      useRegex = source.use_regex === true && typeof keys[0] === 'string' && keys[0].startsWith('/');
    BOOK_EXTENSION_STEPS.forEach(function (step) {
      step(extensions, row);
    });
    return normalizeRisuEntry({
      key: keys.join(', '),
      secondkey: row.secondary.join(', '),
      insertorder: number(source.insertion_order, 0),
      comment: source.name ?? source.comment ?? '',
      content: row.content,
      mode: source.mode || 'normal',
      alwaysActive: source.constant === true,
      selective: row.selective,
      extentions: Object.assign({}, extensions, { risu_case_sensitive: source.case_sensitive }),
      activationPercent: extensions.risu_activationPercent,
      loreCache: extensions.risu_loreCache || null,
      useRegex: useRegex,
      folder: source.folder,
    });
  }

  // Mirrors characterCards.ts convertCharbook without mutating the preserved card.
  /** @type {RisuLorebookApi['normalizeCharacterBook']} */
  function normalizeCharacterBook(book) {
    book = book && typeof book === 'object' ? book : {};
    var entries = Array.isArray(book.entries)
      ? book.entries
      : book.entries && typeof book.entries === 'object'
        ? Object.keys(book.entries).map(function (key) {
            return book.entries[key];
          })
        : [];
    /** @type {RisuLorebookEntry[]} */
    var result = [];
    entries.forEach(function (/** @type {OpenRecord | null} */ source) {
      result.push(convertBookEntry(source));
    });
    var hasSettings = book.recursive_scanning != null && book.scan_depth != null && book.token_budget != null;
    return {
      entries: result,
      settings: hasSettings
        ? {
            scanDepth: number(book.scan_depth, 5),
            tokenBudget: number(book.token_budget, 0),
            recursiveScanning: book.recursive_scanning === true,
            fullWordMatching: !!(book.extensions && book.extensions.risu_fullWordMatching),
          }
        : null,
    };
  }

  // tokenBudget 为 0 表示不限，缺省即不限。
  /** @type {RisuLorebookApi['normalizeSettings']} */
  function normalizeSettings(settings) {
    settings = settings || {};
    return {
      scanDepth: number(settings.scanDepth, 5),
      tokenBudget: number(settings.tokenBudget, 0),
      recursiveScanning: settings.recursiveScanning == null ? true : settings.recursiveScanning === true,
      fullWordMatching: settings.fullWordMatching === true,
    };
  }

  /**
   * The host's callback named `key`, or the fallback, called without a receiver as upstream calls it.
   * @template {Function} F
   * @param {RisuLorebookResolveOptions} options
   * @param {'render' | 'tokenize' | 'random' | 'getChatVar' | 'setChatVar'} key
   * @param {F} fallback
   * @returns {F}
   */
  function callbackOr(options, key, fallback) {
    var callback = typeof options[key] === 'function' ? options[key] : fallback;
    return /** @type {F} */ (
      /** @type {unknown} */ (
        function () {
          return Reflect.apply(callback, undefined, arguments);
        }
      )
    );
  }

  /**
   * @param {RisuLorebookResolveOptions} options
   * @returns {RisuLorebookResolveContext}
   */
  function resolveContext(options) {
    // Keep folders in the indexed source just as the fixed upstream does. They
    // normally cannot activate, but child entries refer to the original order.
    var fullLore = (options.entries || []).map(normalizeRisuEntry),
      messages = Array.isArray(options.messages) ? options.messages : [];
    return {
      options: options,
      fullLore: fullLore,
      messages: messages,
      settings: normalizeSettings(options.settings),
      chatLength: number(options.chatLength, messages.length + 1),
      greetingIndex: number(options.greetingIndex, 0),
      render: callbackOr(options, 'render', String),
      tokenize: callbackOr(options, 'tokenize', function (/** @type {unknown} */ text) {
        return Math.ceil(String(text || '').length * 0.4);
      }),
      random: callbackOr(options, 'random', Math.random),
      getChatVar: callbackOr(options, 'getChatVar', function () {
        return /** @type {unknown} */ (undefined);
      }),
      setChatVar: callbackOr(options, 'setChatVar', function () {}),
      recursivePrompt: [],
      matchLog: [],
      actives: [],
      activatedIndexes: [],
      disabledUiPrompts: [],
    };
  }

  /** @param {RisuLorebookMessage} message */
  function messageData(message) {
    if (message && own(message, 'data')) return String(message.data == null ? '' : message.data);
    return String((message && message.content) || '');
  }

  /**
   * @param {RisuLorebookResolveOptions} options
   * @param {RisuLorebookMessage} message
   */
  function speakerName(options, message) {
    if (message.role === 'user') return options.userName || '';
    return (
      message.name ??
      // A missing saying looks up the key 'undefined', which no character id uses.
      (options.characterNames || {})[/** @type {string} */ (message.saying)] ??
      options.characterName ??
      ''
    );
  }

  /**
   * The scanned messages, then (unless the entry opts out) the prompts of recursively activated entries.
   * @param {RisuLorebookResolveContext} context
   * @param {RisuLorebookEvaluation} state
   * @returns {RisuLorebookSearchRow[]}
   */
  function searchRows(context, state) {
    var messages = context.messages,
      rows = messages.slice(messages.length - state.scanDepth).map(function (message, index) {
        return {
          source: 'message ' + index + ' by ' + (message.role === 'user' ? 'user' : 'char'),
          prompt: '\x01{{' + speakerName(context.options, message) + '}}:' + messageData(message) + '\x01',
          data: messageData(message),
        };
      });
    if (state.dontSearchWhenRecursive) return rows;
    return rows.concat(
      context.recursivePrompt.map(function (message) {
        return { source: 'lorebook ' + message.source, prompt: message.prompt, data: message.data };
      })
    );
  }

  /**
   * @param {RisuLorebookResolveContext} context
   * @param {string[]} keys
   * @param {RisuLorebookSearchRow[]} rows
   */
  function regexKeysMatch(context, keys, rows) {
    var regexes = [];
    for (var regexString of keys) {
      var parsed = /^\/([\s\S]*)\/([dgimsuvy]*)$/.exec(regexString);
      if (!parsed) return false;
      try {
        regexes.push({ regex: new RegExp(parsed[1], parsed[2]), source: regexString });
      } catch {
        return false;
      }
    }
    for (var row of rows) {
      for (var item of regexes) {
        item.regex.lastIndex = 0;
        if (!item.regex.test(row.data)) continue;
        context.matchLog.push({ prompt: row.prompt, source: row.source, activated: item.source });
        return true;
      }
    }
    return false;
  }

  /** @param {string} text */
  function searchText(text) {
    return text
      .toLocaleLowerCase()
      .replace(/\{\{\/\/(.+?)\}\}/g, '')
      .replace(/\{\{comment:(.+?)\}\}/g, '');
  }

  /**
   * Any key matching activates; in all-mode every key must match every row, and matches are logged either way.
   * @param {RisuLorebookResolveContext} context
   * @param {string[]} keys
   * @param {RisuLorebookSearchRow[]} rows
   * @param {{fullWordMatching: boolean, all: boolean}} mode
   */
  function plainKeysMatch(context, keys, rows, mode) {
    var allModeMatched = true;
    for (var row of rows) {
      var data = searchText(row.data),
        haystack = mode.fullWordMatching ? data.split(' ') : data.replace(/ /g, '');
      for (var key of keys) {
        var needle = key.toLocaleLowerCase();
        if (!mode.fullWordMatching) needle = needle.replace(/ /g, '');
        if (haystack.includes(needle)) {
          context.matchLog.push({ prompt: searchText(row.prompt), source: row.source, activated: key });
          if (!mode.all) return true;
        } else if (mode.all) allModeMatched = false;
      }
    }
    return mode.all && allModeMatched;
  }

  /**
   * @param {RisuLorebookResolveContext} context
   * @param {RisuLorebookEvaluation} state
   * @param {{keys: string[], all?: boolean}} query
   */
  function searchMatch(context, state, query) {
    var rows = searchRows(context, state),
      keys = (query.keys || [])
        .map(function (key) {
          return String(key).trim();
        })
        .filter(Boolean);
    if (state.lore.useRegex) return regexKeysMatch(context, keys, rows);
    return plainKeysMatch(context, keys, rows, { fullWordMatching: state.fullWordMatching, all: query.all === true });
  }

  /**
   * @param {string} prefix
   * @param {RisuLorebookEntry} lore
   */
  function chatVarKey(prefix, lore) {
    return prefix + (lore.id ?? hashText(lore.content));
  }

  /**
   * A decorator whose first argument must be an integer.
   * @param {(state: RisuLorebookEvaluation, value: number, context: RisuLorebookResolveContext) => void} apply
   * @returns {RisuLorebookDecorator}
   */
  function integerDecorator(apply) {
    return function (state, args, context) {
      var value = parseInt(args[0]);
      if (Number.isNaN(value)) return false;
      apply(state, value, context);
      return true;
    };
  }

  /**
   * A decorator that accepts any arguments, so it never enables the triple-@ fallback row.
   * @param {(state: RisuLorebookEvaluation, args: string[], context: RisuLorebookResolveContext) => void} apply
   * @returns {RisuLorebookDecorator}
   */
  function alwaysApplies(apply) {
    return function (state, args, context) {
      apply(state, args, context);
      return true;
    };
  }

  /**
   * @param {string} name
   * @returns {RisuLorebookDecorator}
   */
  function depthDecorator(name) {
    return integerDecorator(function (state, value) {
      state.depth = value;
      state.pos = name;
    });
  }

  /**
   * keep_ and dont_activate_after_match force their state once the chat remembers an earlier match;
   * until then they ask to remember this one. Both still enable the triple-@ fallback row.
   * @param {string} prefix
   * @param {'activate' | 'deactivate'} forced
   * @param {'keepActivateAfterMatch' | 'dontActivateAfterMatch'} pending
   * @returns {RisuLorebookDecorator}
   */
  function afterMatchDecorator(prefix, forced, pending) {
    return function (state, _args, context) {
      if (context.getChatVar(chatVarKey(prefix, state.lore)) === 'true') state.forceState = forced;
      else state[pending] = true;
      return false;
    };
  }

  /**
   * @param {boolean} negative
   * @param {boolean} [all]
   * @returns {RisuLorebookDecorator}
   */
  function keysDecorator(negative, all) {
    return alwaysApplies(function (state, args) {
      state.searchQueries.push(
        all ? { keys: args, negative: negative, all: true } : { keys: args, negative: negative }
      );
    });
  }

  /**
   * @param {boolean} targetsLore
   * @returns {RisuLorebookDecorator}
   */
  function injectTargetDecorator(targetsLore) {
    return alwaysApplies(function (state, args) {
      state.inject = state.inject || { operation: 'append', location: '', param: '', lore: targetsLore };
      state.inject.location = args.join(' ');
      state.inject.lore = targetsLore;
    });
  }

  /**
   * @param {'replace' | 'prepend'} operation
   * @returns {RisuLorebookDecorator}
   */
  function injectOperationDecorator(operation) {
    return alwaysApplies(function (state, args) {
      state.inject = state.inject || { operation: 'append', location: '', param: '', lore: false };
      state.inject.operation = operation;
      state.inject.param = args.join(' ');
    });
  }

  // Upstream recognizes these but gives them no effect; like an unknown name, they enable the fallback row.
  /** @type {RisuLorebookDecorator} */
  function fallsThrough() {
    return false;
  }

  var KEEP_AFTER_MATCH_PREFIX = '__internal_ka_',
    DEACTIVATE_AFTER_MATCH_PREFIX = '__internal_da_';

  /** @type {Record<string, RisuLorebookDecorator>} */
  var DECORATORS = {
    end: alwaysApplies(function (state) {
      state.pos = 'depth';
      state.depth = 0;
    }),
    activate_only_after: integerDecorator(function (state, value, context) {
      if (context.chatLength < value) state.activated = false;
    }),
    activate_only_every: integerDecorator(function (state, value, context) {
      if (context.chatLength % value !== 0) state.activated = false;
    }),
    keep_activate_after_match: afterMatchDecorator(KEEP_AFTER_MATCH_PREFIX, 'activate', 'keepActivateAfterMatch'),
    dont_activate_after_match: afterMatchDecorator(
      DEACTIVATE_AFTER_MATCH_PREFIX,
      'deactivate',
      'dontActivateAfterMatch'
    ),
    depth: depthDecorator('depth'),
    reverse_depth: depthDecorator('reverse_depth'),
    instruct_depth: fallsThrough,
    reverse_instruct_depth: fallsThrough,
    instruct_scan_depth: fallsThrough,
    role: function (state, args) {
      if (!['user', 'assistant', 'system'].includes(args[0])) return false;
      state.role = args[0];
      return true;
    },
    // NaN is kept, as upstream does.
    scan_depth: alwaysApplies(function (state, args) {
      state.scanDepth = parseInt(args[0]);
    }),
    is_greeting: integerDecorator(function (state, value, context) {
      if (context.greetingIndex !== value) state.activated = false;
    }),
    position: function (state, args) {
      var slot = String(args[0] || '');
      if (!slot.startsWith('pt_') && !['after_desc', 'before_desc', 'personality', 'scenario'].includes(args[0]))
        return false;
      state.pos = args[0];
      return true;
    },
    inject_lore: injectTargetDecorator(true),
    inject_at: injectTargetDecorator(false),
    inject_replace: injectOperationDecorator('replace'),
    inject_prepend: injectOperationDecorator('prepend'),
    ignore_on_max_context: alwaysApplies(function (state) {
      state.priority = -1000;
    }),
    additional_keys: keysDecorator(false),
    exclude_keys: keysDecorator(true),
    exclude_keys_all: keysDecorator(true, true),
    match_full_word: alwaysApplies(function (state) {
      state.fullWordMatching = true;
    }),
    match_partial_word: alwaysApplies(function (state) {
      state.fullWordMatching = false;
    }),
    is_user_icon: fallsThrough,
    activate: alwaysApplies(function (state) {
      state.forceState = 'activate';
    }),
    dont_activate: alwaysApplies(function (state) {
      state.forceState = 'deactivate';
    }),
    disable_ui_prompt: function (state, args, context) {
      if (!['post_history_instructions', 'system_prompt'].includes(args[0])) return false;
      context.disabledUiPrompts.push(args[0]);
      return true;
    },
    probability: alwaysApplies(function (state, args, context) {
      if (context.random() * 100 > parseInt(args[0])) state.activated = false;
    }),
    // NaN is kept, as upstream does.
    priority: alwaysApplies(function (state, args) {
      state.priority = parseInt(args[0]);
    }),
    unrecursive: alwaysApplies(function (state) {
      state.itemRecursive = false;
    }),
    recursive: alwaysApplies(function (state) {
      state.itemRecursive = true;
    }),
    no_recursive_search: alwaysApplies(function (state) {
      state.dontSearchWhenRecursive = true;
    }),
  };

  /**
   * @param {RisuLorebookSettings} settings
   * @param {RisuLorebookEntry} lore
   * @returns {RisuLorebookEvaluation}
   */
  function evaluation(settings, lore) {
    return {
      lore: lore,
      activated: true,
      keepActivateAfterMatch: false,
      dontActivateAfterMatch: false,
      pos: '',
      inject: null,
      depth: 0,
      scanDepth: settings.scanDepth,
      order: lore.insertorder,
      priority: lore.insertorder,
      forceState: 'none',
      role: 'system',
      searchQueries: [],
      fullWordMatching: settings.fullWordMatching,
      dontSearchWhenRecursive: false,
      itemRecursive: 'global',
    };
  }

  /**
   * A child row borrows the first earlier row with its id, while that row is not active yet. The borrowed
   * fields stay on the row for later passes.
   * @param {RisuLorebookResolveContext} context
   * @param {number} index
   */
  function adoptParent(context, index) {
    var lore = context.fullLore[index];
    for (var parentIndex = 0; parentIndex < index; parentIndex++) {
      var parent = context.fullLore[parentIndex];
      if (parent.id !== lore.id) continue;
      if (context.activatedIndexes.includes(parentIndex)) return false;
      lore.comment = parent.comment;
      lore.content = parent.content;
      lore.alwaysActive = true;
      return true;
    }
    return false;
  }

  /**
   * @param {RisuLorebookResolveContext} context
   * @param {RisuLorebookEvaluation} state
   */
  function keysMatch(context, state) {
    var lore = state.lore;
    state.searchQueries.push({ keys: lore.key.split(','), negative: false });
    if (lore.secondkey && lore.selective)
      state.searchQueries.push({ keys: lore.secondkey.split(','), negative: false });
    return state.searchQueries.every(function (query) {
      return searchMatch(context, state, query) !== query.negative;
    });
  }

  /**
   * Records an activated entry; true when its prompt joins recursive scanning, which asks for another pass.
   * @param {RisuLorebookResolveContext} context
   * @param {RisuLorebookEvaluation} state
   * @param {string} content
   * @param {number} index
   */
  function recordActive(context, state, content, index) {
    var lore = state.lore,
      source = lore.comment || 'lorebook ' + index,
      renderedForTokens = String(context.render(content));
    context.actives.push({
      depth: state.depth,
      pos: state.pos,
      prompt: content,
      role: state.role,
      order: state.order,
      tokens: number(context.tokenize(renderedForTokens), 0),
      priority: state.priority,
      source: source,
      inject: state.inject,
      index: index,
    });
    context.activatedIndexes.push(index);
    if (state.keepActivateAfterMatch) context.setChatVar(chatVarKey(KEEP_AFTER_MATCH_PREFIX, lore), 'true');
    if (state.dontActivateAfterMatch) context.setChatVar(chatVarKey(DEACTIVATE_AFTER_MATCH_PREFIX, lore), 'true');
    var recursive = state.itemRecursive === 'global' ? context.settings.recursiveScanning : state.itemRecursive;
    if (recursive) context.recursivePrompt.push({ prompt: content, data: content, source: source });
    return recursive;
  }

  /**
   * Evaluates one entry in a matching pass; true when it activated and asks for another pass.
   * @param {RisuLorebookResolveContext} context
   * @param {number} index
   */
  function activateEntry(context, index) {
    var lore = context.fullLore[index];
    if (context.activatedIndexes.includes(index)) return false;
    if (!lore.alwaysActive && !lore.key) return false;
    var state = evaluation(context.settings, lore);
    if (lore.mode === 'child') state.activated = adoptParent(context, index);
    var content = parseDecorators(lore.content, function (name, args) {
      return own(DECORATORS, name) && DECORATORS[name](state, args, context);
    });
    // Official skips keyword matching for inactive, forced and always-active entries.
    if (state.activated && state.forceState === 'none' && !lore.alwaysActive)
      state.activated = keysMatch(context, state);
    if (state.forceState !== 'none') state.activated = state.forceState === 'activate';
    return state.activated && recordActive(context, state, content, index);
  }

  /**
   * Keeps the highest priorities within the budget, in descending order.
   * @param {RisuLorebookActive[]} actives
   * @param {number} tokenBudget
   */
  function withinBudget(actives, tokenBudget) {
    var usedTokens = 0,
      kept = actives
        .sort(function (a, b) {
          return b.priority - a.priority;
        })
        .filter(function (active) {
          if (tokenBudget <= 0 || usedTokens + active.tokens <= tokenBudget) {
            usedTokens += active.tokens;
            return true;
          }
          return false;
        })
        .sort(function (a, b) {
          return b.order - a.order;
        });
    return { kept: kept, usedTokens: usedTokens };
  }

  /**
   * inject_lore rows leave the list and edit the active entry they name.
   * @param {RisuLorebookActive[]} actives
   */
  function injectIntoLore(actives) {
    // The filter keeps only rows whose inject is set.
    var loreInjections = /** @type {RisuLorebookInjectingActive[]} */ (
        actives.filter(function (active) {
          return active.inject && active.inject.lore;
        })
      ),
      rest = actives.filter(function (active) {
        return !(active.inject && active.inject.lore);
      });
    loreInjections.forEach(function (injection) {
      var target = rest.find(function (active) {
        return active.source === injection.inject.location;
      });
      if (!target) return;
      if (injection.inject.operation === 'append') target.prompt += ' ' + injection.prompt;
      else if (injection.inject.operation === 'prepend') target.prompt = injection.prompt + ' ' + target.prompt;
      else target.prompt = target.prompt.replace(injection.inject.param, injection.prompt);
    });
    return rest;
  }

  /** @type {RisuLorebookApi['resolve']} */
  function resolve(options) {
    var context = resolveContext(options || {}),
      matching;
    do {
      matching = false;
      for (var index = 0; index < context.fullLore.length; index++) {
        if (activateEntry(context, index)) matching = true;
      }
    } while (matching);
    var budget = withinBudget(context.actives, context.settings.tokenBudget);
    return {
      actives: injectIntoLore(budget.kept).reverse(),
      matchLog: context.matchLog,
      disabledUiPrompts: Array.from(new Set(context.disabledUiPrompts)),
      usedTokens: budget.usedTokens,
      activatedIndexes: context.activatedIndexes.slice(),
    };
  }

  /** @type {RisuLorebookApi['applyInjection']} */
  function applyInjection(value, location, resolved) {
    var text = String(value == null ? '' : value),
      // The filter keeps only rows whose inject is set.
      rows = /** @type {RisuLorebookInjectingActive[]} */ (
        ((resolved && resolved.actives) || []).filter(function (active) {
          return active.inject && !active.inject.lore && active.inject.location === location;
        })
      );
    rows.forEach(function (active) {
      if (active.inject.operation === 'append') text += ' ' + active.prompt;
      else if (active.inject.operation === 'prepend') text = active.prompt + ' ' + text;
      else text = text.replace(active.inject.param, active.prompt);
    });
    return text;
  }

  /** @type {RisuLorebookApi['applyPosition']} */
  function applyPosition(value, resolved, maxDepth) {
    var text = String(value == null ? '' : value),
      pattern = /\{\{position::(.+?)\}\}/g,
      depth = Math.max(1, number(maxDepth, 5));
    for (var index = 0; index < depth && pattern.test(text); index++) {
      pattern.lastIndex = 0;
      text = text.replace(pattern, function (_, name) {
        return ((resolved && resolved.actives) || [])
          .filter(function (active) {
            return active.pos === 'pt_' + name;
          })
          .map(function (active) {
            return active.prompt;
          })
          .join('\n');
      });
      pattern.lastIndex = 0;
    }
    return text.replace(pattern, '');
  }

  root.YeyuRisuLorebook = Object.freeze({
    normalizeEntry: normalizeRisuEntry,
    normalizeCharacterBook: normalizeCharacterBook,
    normalizeSettings: normalizeSettings,
    parseDecorators: parseDecorators,
    resolve: resolve,
    applyInjection: applyInjection,
    applyPosition: applyPosition,
    capabilities: Object.freeze({
      sources: Object.freeze(['character_book', 'module.risum', 'session.risu.localLore']),
      decorators: Object.freeze([
        'end',
        'activate_only_after',
        'activate_only_every',
        'keep_activate_after_match',
        'dont_activate_after_match',
        'depth',
        'reverse_depth',
        'instruct_depth',
        'reverse_instruct_depth',
        'instruct_scan_depth',
        'role',
        'scan_depth',
        'is_greeting',
        'position',
        'inject_lore',
        'inject_at',
        'inject_replace',
        'inject_prepend',
        'ignore_on_max_context',
        'additional_keys',
        'exclude_keys',
        'exclude_keys_all',
        'match_full_word',
        'match_partial_word',
        'is_user_icon',
        'activate',
        'dont_activate',
        'disable_ui_prompt',
        'probability',
        'priority',
        'unrecursive',
        'recursive',
        'no_recursive_search',
      ]),
      // The fixed upstream recognizes these rows but deliberately gives them no
      // runtime behavior (instruct mode does not exist; is_user_icon is TODO).
      docOnlyNoOpDecorators: Object.freeze([
        'instruct_depth',
        'reverse_instruct_depth',
        'instruct_scan_depth',
        'is_user_icon',
      ]),
      unsupportedDecorators: Object.freeze([]),
      tokenizer: 'host callback; app integration uses its existing estimator',
    }),
  });
}
installYeyuRisuLorebook(typeof window !== 'undefined' ? window : globalThis);
(typeof window !== 'undefined' ? window : globalThis).YeyuRisuLorebookInstaller = installYeyuRisuLorebook;
