// ===== Fixed prompt and character card layers =====
var CHARACTER_MACRO_MAX_INPUT = 1000000,
  CHARACTER_MACRO_MAX_DEPTH = 32,
  CHARACTER_MACRO_MAX_BLOCKS = 4096;
// objectRecord's test, kept here because tools/probes/data_bank_reference.js runs this file on its own.
function characterMacroRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}
function createCharacterMacroState(random, vars) {
  return {
    random: typeof random === 'function' ? random : Math.random,
    picks: new Map(),
    vars: characterMacroRecord(vars) || {},
    globalVars: {},
    messages: [],
    dirtySections: new Set(),
  };
}
function characterMacroEnsureStores(state) {
  if (!characterMacroRecord(state.vars)) state.vars = {};
  if (!characterMacroRecord(state.globalVars)) state.globalVars = {};
}
function bindCharacterMacroSession(state, session, options) {
  // ST keeps global variables in the settings; only a committing evaluation may create that store.
  function settingsGlobals(commit) {
    if (typeof D === 'undefined' || !D || !D.settings) return null;
    var stscript = characterMacroRecord(D.settings.stscript);
    if (commit && !stscript) stscript = D.settings.stscript = {};
    if (commit && !characterMacroRecord(stscript.globalVars)) stscript.globalVars = {};
    return (stscript && characterMacroRecord(stscript.globalVars)) || {};
  }
  options = options && typeof options === 'object' ? options : {};
  state = state && typeof state === 'object' ? state : createCharacterMacroState();
  characterMacroEnsureStores(state);
  if (!state.dirtySections || typeof state.dirtySections.add !== 'function') state.dirtySections = new Set();
  var commit = options.commit !== false,
    local = (session && characterMacroRecord(session.stscriptVars)) || state.vars,
    global = characterMacroRecord(options.globalVars) || settingsGlobals(commit) || state.globalVars;
  // Macros replace whole variables and never edit a value in place, so a shallow copy isolates a dry evaluation.
  state.vars = commit ? local : Object.assign({}, local);
  state.globalVars = commit ? global : Object.assign({}, global);
  state.commit = commit;
  if (session && typeof session === 'object') {
    state.runtimeSession = session;
    state.session = session;
  }
  return state;
}
function characterMacroStateForChar(char, random) {
  if (typeof isRisuCharacter === 'function' && isRisuCharacter(char))
    return createRisuMacroState(char, getActiveSession(char.id), { random: random });
  return bindCharacterMacroSession(
    createCharacterMacroState(random),
    char && typeof getActiveSession === 'function' ? getActiveSession(char.id) : null,
    { commit: false }
  );
}
function characterMacroChoices(value) {
  var rows = [],
    current = '',
    escaped = false;
  String(value || '')
    .split('')
    .forEach(function (ch) {
      if (escaped) {
        current += ch;
        escaped = false;
      } else if (ch === '\\') escaped = true;
      else if (ch === ',') {
        rows.push(current.trim());
        current = '';
      } else current += ch;
    });
  if (escaped) current += '\\';
  rows.push(current.trim());
  return rows;
}
function characterHasCardSettings(char) {
  var stack = typeof cardScriptStack === 'function' ? cardScriptStack(char) : null;
  return !!(stack && stack.hasContent);
}
// An imported card always has a report, even an empty one. Characters that never kept a raw card
// still get the entry when their normalised extensions or script stack can be attributed.
function characterHasCardDependencyReport(char) {
  if (!char || typeof char !== 'object') return false;
  if (char.importMeta && char.importMeta.rawCard && typeof char.importMeta.rawCard === 'object') return true;
  if (typeof cardScriptStack === 'function') {
    var stack = cardScriptStack(char);
    if (stack && stack.hasContent) return true;
  }
  return typeof analyzeCardDependencies === 'function' && analyzeCardDependencies(char).items.length > 0;
}
function characterCanOpenCardSettings(char) {
  return (
    (typeof characterHasCardSettings === 'function' && characterHasCardSettings(char)) ||
    characterHasCardDependencyReport(char)
  );
}
function stripCharacterComments(value) {
  return String(value == null ? '' : value)
    .replace(/\{\{\/\/\}\}[\s\S]*?\{\{\/{3,}\}\}/g, '')
    .replace(/\{\{\s*\/\/[\s\S]*?\}\}|\{\{comment\s*(?:::|:|\s+)[\s\S]*?\}\}/gi, '');
}
var CHARACTER_OFFICIAL_SUPPORTED_MACROS = (function () {
  var names =
      'hasextension char user bot group charifnotgroup groupnotmuted notchar random pick roll reverse comment setvar getvar getvarindex getvarkey setvarindex setvarkey getglobalvarindex getglobalvarkey setglobalvarindex setglobalvarkey lastexpression defaultexpression availableexpressions addvar incvar decvar hasvar varexists deletevar flushvar setglobalvar getglobalvar addglobalvar incglobalvar decglobalvar hasglobalvar globalvarexists deleteglobalvar flushglobalvar if else outlet space newline trim noop input useravatarpath charavatarpath charprompt charinstruction charjailbreak chardescription description charpersonality personality charscenario scenario persona mesexamples mesexamplesraw chardepthprompt charcreatornotes creatornotes charfirstmessage greeting charversion version char_version model original ismobile maxprompt maxprompttokens maxcontext maxcontexttokens maxresponse maxresponsetokens lastgenerationtype lastmessage lastmessageid lastusermessage lastcharmessage firstincludedmessageid firstdisplayedmessageid lastswipeid currentswipeid allchatrange time date weekday isotime isodate datetimeformat idleduration idle_duration time_utc timediff format_message_variable format_message_variable_quoted format_chat_variable format_chat_variable_quoted format_character_variable format_character_variable_quoted format_preset_variable format_preset_variable_quoted format_global_variable format_global_variable_quoted get_message_variable'.split(
        ' '
      ),
    out = {};
  names.forEach(function (name) {
    out[name] = 1;
  });
  return out;
})();
var CHARACTER_OFFICIAL_UNAVAILABLE_MACROS = (function () {
  var groups = { banned: 'text-gen 禁词表' },
    instruct =
      'instructstorystringprefix instructstorystringsuffix instructinput instructuserprefix instructusersuffix instructoutput instructassistantprefix instructseparator instructassistantsuffix instructsystemprefix instructsystemsuffix instructfirstoutput instructfirstoutputprefix instructfirstassistantprefix instructlastoutput instructlastoutputprefix instructlastassistantprefix instructstop instructuserfiller instructsysteminstructionprefix instructfirstinput instructfirstuserprefix instructlastinput instructlastuserprefix systemprompt defaultsystemprompt instructsystem instructsystemprompt exampleseparator chatseparator chatstart'.split(
        ' '
      );
  instruct.forEach(function (name) {
    groups[name] = 'instruct/文本补全预设';
  });
  return groups;
})();
function characterMacroOfficialStatus(name) {
  name = String(name || '')
    .replace(/^[#/:]+/, '')
    .toLowerCase();
  if (CHARACTER_OFFICIAL_SUPPORTED_MACROS[name]) return 'supported';
  if (CHARACTER_OFFICIAL_UNAVAILABLE_MACROS[name]) return 'unavailable';
  return 'custom';
}
// Official status is always decided by the bare name, because {{reverse:...}}, {{setvar::a::b}} and
// {{outlet::x}} are official forms that carry parameters after the colon. Unrecognised macros are
// counted under the full written form instead: {{ERA:$ALLDATA}} and {{ERA:$STAT}} are different
// third-party markers, and reporting both as "era" hides what the card actually wrote.
function characterMacroClassifiedCounts(value) {
  var custom = {},
    unavailable = {},
    text = String(value || ''),
    re = /\{\{\s*(?:\/\/|([#/:]*[A-Za-z_][\w]*)((?:::?)[^{}]*)?|(\?))/g,
    match,
    name,
    raw,
    args,
    status;
  function count(table, key) {
    table[key] = (table[key] || 0) + 1;
  }
  while ((match = re.exec(text))) {
    if (match[0].indexOf('{{//') === 0 || match[0].indexOf('{{ //') === 0) continue;
    raw = String(match[1] || match[3] || '');
    args = String(match[2] || '').replace(/\s+$/, '');
    name = raw.replace(/^[#/:]+/, '').toLowerCase();
    if (!name || name === '?' || name === 'else') continue;
    if (name === 'if' && !/^[/:]/.test(raw)) {
      var ifToken = (text.slice(match.index).match(/^\{\{\s*#?if[\s\S]*?\}\}/i) || [])[0] || '';
      if (!/^\{\{\s*#?if(?:\s*::|\s+)\S[\s\S]*?\}\}$/i.test(ifToken)) {
        count(custom, 'if');
        continue;
      }
    }
    status = characterMacroOfficialStatus(name);
    if (status === 'supported') continue;
    if (status === 'unavailable') count(unavailable, name);
    else count(custom, raw.replace(/^[#/:]+/, '') + args);
  }
  return { custom: custom, unavailable: unavailable };
}
// One variable macro call. The body arrives with its nested macros already resolved, so a value
// such as {{setvar::a::{{getvar::b}}}} stores b's value instead of a fragment cut at the inner "}}".
var characterMacroVariable = (function () {
  // Runs before every write of a committing evaluation. The value a variable had first is kept, so finalize saves
  // only what ended up different: presets commonly reset and rebuild the same variables on every send.
  function beginWrite(call) {
    var state = call.state;
    if (state.commit === false) return;
    if (!call.isGlobal && state.session) state.session.stscriptVars = call.store;
    var writes = state.variableWrites || (state.variableWrites = new Map()),
      key = call.section + '|' + call.name;
    if (!writes.has(key))
      writes.set(key, {
        section: call.section,
        store: call.store,
        name: call.name,
        had: call.has,
        value: call.store[call.name],
      });
  }
  function setStored(call, value) {
    beginWrite(call);
    call.store[call.name] = value;
  }
  // A variable as text, after SillyTavern's getLocalVariable and MacroEngine.normalizeMacroResult.
  function text(value) {
    value = stscriptVariableValue(value);
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
  function read(call) {
    return call.name && call.has ? text(call.store[call.name]) : '';
  }
  function add(call, value) {
    if (!call.name) return '';
    beginWrite(call);
    return text(stscriptAddStore(call.store, call.name, value));
  }
  function itemKey(index) {
    var numeric = Number(index);
    return Number.isNaN(numeric) ? index : numeric;
  }
  function readItem(call) {
    var result = call.store[call.name];
    try {
      result = JSON.parse(result);
      result = result[itemKey(call.args[0] ?? '')];
      if (typeof result === 'object') result = JSON.stringify(result);
    } catch {
      // Not indexable JSON: return the raw stored value.
    }
    return text(result);
  }
  function writeItem(call) {
    if (!call.name) throw new Error('变量名不能为空');
    try {
      var parsed = JSON.parse(call.store[call.name] ?? 'null'),
        key = itemKey(call.args[0] ?? '');
      if (parsed === null) parsed = typeof key === 'number' ? [] : {};
      parsed[key] = stscriptConvertType(call.scoped ?? call.args.slice(1).join('::').trim());
      setStored(call, JSON.stringify(parsed));
    } catch {
      // Not indexable JSON: leave the variable unchanged.
    }
    return '';
  }
  function exists(call) {
    return String(!!call.name && call.has);
  }
  function remove(call) {
    if (call.name && call.has) {
      beginWrite(call);
      delete call.store[call.name];
    }
    return '';
  }
  // Verbs with "global" removed: {{incglobalvar}} runs incvar on the global store.
  var verbs = {
    getvar: read,
    setvar: function (call) {
      if (call.name) setStored(call, call.value);
      return '';
    },
    addvar: function (call) {
      add(call, call.value);
      return '';
    },
    incvar: function (call) {
      return add(call, 1);
    },
    decvar: function (call) {
      return add(call, -1);
    },
    hasvar: exists,
    varexists: exists,
    deletevar: remove,
    flushvar: remove,
    getvarindex: readItem,
    getvarkey: readItem,
    setvarindex: writeItem,
    setvarkey: writeItem,
  };
  // Under state.suppressWrites these change nothing; inc and dec still show the current value.
  var writes = { setvar: 1, addvar: 1, incvar: 1, decvar: 1, deletevar: 1, flushvar: 1, setvarindex: 1, setvarkey: 1 };
  // `scoped` is the last argument written between {{setvar::x}} and {{/setvar}}, already trimmed as it should be.
  return function characterMacroVariable(kind, body, state, scoped) {
    var lower = String(kind).toLowerCase(),
      verb = lower.replace('global', ''),
      isGlobal = verb !== lower,
      store = isGlobal ? state.globalVars || {} : state.vars,
      args = String(body || '').split('::'),
      name = String(args.shift() || '').trim(),
      call = {
        state: state,
        store: store,
        isGlobal: isGlobal,
        section: isGlobal ? 'meta' : 'sessions',
        name: name,
        args: args,
        scoped: scoped,
        value: scoped ?? args.join('::').trim(),
        has: Object.prototype.hasOwnProperty.call(store, name),
      };
    if (state.suppressWrites && writes[verb]) return verb === 'incvar' || verb === 'decvar' ? read(call) : '';
    return (verbs[verb] || read)(call);
  };
})();
// {{.name}} / {{$name}} and their operators, after SillyTavern MacroCstWalker executeVariableOperation. The value is
// evaluated only by the operators that need it.
var characterMacroShorthand = (function () {
  var pattern =
    /^\{\{\s*([.$])\s*([a-z](?:[\w-]*\w)?)\s*(?:(\+\+|--|\?\?=|\?\?|\|\|=|\|\||-=|==|!=|>=|>|<=|<|\+=|=)([\s\S]*)|)\}\}$/i;
  var comparisons = {
    '==': function (left, right) {
      return left === right;
    },
    '!=': function (left, right) {
      return left !== right;
    },
    '>': function (left, right) {
      return Number(left) > Number(right);
    },
    '>=': function (left, right) {
      return Number(left) >= Number(right);
    },
    '<': function (left, right) {
      return Number(left) < Number(right);
    },
    '<=': function (left, right) {
      return Number(left) <= Number(right);
    },
  };
  // Returns the macro's text, or null when the token is not a shorthand.
  return function characterMacroShorthand(token, ctx, depth, offset) {
    var match = pattern.exec(token);
    if (!match) return null;
    var name = match[2],
      operator = match[3] || '',
      suffix = match[1] === '$' ? 'globalvar' : 'var';
    function run(verb, value) {
      return characterMacroVariable(verb + suffix, name, ctx.state, value);
    }
    if (operator === '++' || operator === '--') return match[4].trim() ? null : run(operator === '++' ? 'inc' : 'dec');
    if (!operator) return run('get');
    function value() {
      return evaluateCharacterMacroText(match[4], ctx, depth + 1, offset + token.length - 2 - match[4].length).trim();
    }
    if (comparisons[operator]) return String(comparisons[operator](run('get'), value()));
    if (operator === '=' || operator === '+=') return run(operator === '=' ? 'set' : 'add', value());
    if (operator === '-=') {
      var amount = Number(value());
      return Number.isNaN(amount) ? '' : run('add', -amount);
    }
    var current = run('get'),
      keep = operator.charAt(0) === '?' ? run('has') === 'true' : !characterMacroFalsy(current);
    if (keep) return current;
    var fallback = value();
    if (operator.endsWith('=')) run('set', fallback);
    return fallback;
  };
})();
var CHARACTER_MACRO_WRITE =
  /\{\{\s*(?:#?\s*(?:set|add|inc|dec|delete|flush)(?:global)?var(?:index|key)?(?:\s|:|\}\})|[.$]\s*[a-z][\w-]*\s*(?:\+\+|--|[+-]?=(?!=)|\?\?=|\|\|=))/i;
function markMessageMacroEffects(char, message, from) {
  if (!message) return;
  if (typeof isRisuCharacter === 'function' && isRisuCharacter(char)) {
    var raw = String(message.content || ''),
      prior = message.risu,
      offset = Math.max(0, Number(from) || 0);
    if (offset && prior && prior.source === raw.slice(0, offset)) {
      var risuPrefix = typeof prior.template === 'string' ? prior.template : prior.text;
      if (typeof risuPrefix === 'string') {
        var combined = risuPrefix + raw.slice(offset);
        message.risu = Object.assign({}, prior, { source: raw, text: combined, template: combined });
        offset = risuPrefix.length;
      }
    }
    message.pendingMacroEffects = { from: offset };
    return;
  }
  var text = String(message.content || ''),
    start = Math.max(0, Number(from) || 0),
    prefix = text.slice(0, start),
    opening = prefix.lastIndexOf('{{');
  if (opening > prefix.lastIndexOf('}}')) start = opening;
  if (!CHARACTER_MACRO_WRITE.test(text.slice(start))) return;
  if (message.pendingMacroEffects) start = Math.min(start, Number(message.pendingMacroEffects.from) || 0);
  message.pendingMacroEffects = { from: start };
}
function characterMacroDate(state) {
  var source = typeof state.now === 'function' ? state.now() : state.now,
    stamp = source && typeof source.getTime === 'function' ? source.getTime() : source,
    date = new Date(stamp == null ? Date.now() : stamp);
  return Number.isFinite(date.getTime()) ? date : new Date();
}
function characterMacroLocale(state) {
  return String((state && state.locale) || (typeof navigator !== 'undefined' && navigator.language) || 'zh-CN');
}
var characterMacroMomentFormat = (function () {
  // moment's localized formats, rendered by Intl in the requested locale.
  var localized = {
    LT: { hour: 'numeric', minute: '2-digit' },
    LTS: { hour: 'numeric', minute: '2-digit', second: '2-digit' },
    L: { year: 'numeric', month: '2-digit', day: '2-digit' },
    LL: { year: 'numeric', month: 'long', day: 'numeric' },
    LLL: { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' },
    LLLL: { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' },
  };
  function pad(value, size) {
    return String(Math.abs(Math.trunc(Number(value) || 0))).padStart(size || 2, '0');
  }
  function intl(date, locale, useUtc, options) {
    options = Object.assign({}, options, { timeZone: useUtc ? 'UTC' : undefined });
    try {
      return new Intl.DateTimeFormat(locale, options).format(date);
    } catch {
      return new Intl.DateTimeFormat('en-US', options).format(date);
    }
  }
  function tokenValues(date, locale, useUtc) {
    var get = function (local, utc) {
        return useUtc ? date[utc]() : date[local]();
      },
      text = function (options) {
        return intl(date, locale, useUtc, options);
      },
      year = get('getFullYear', 'getUTCFullYear'),
      month = get('getMonth', 'getUTCMonth'),
      day = get('getDate', 'getUTCDate'),
      hour = get('getHours', 'getUTCHours'),
      minute = get('getMinutes', 'getUTCMinutes'),
      second = get('getSeconds', 'getUTCSeconds'),
      ms = get('getMilliseconds', 'getUTCMilliseconds'),
      zone = -date.getTimezoneOffset(),
      zoneSign = zone < 0 ? '-' : '+',
      zoneHours = pad(Math.floor(Math.abs(zone) / 60), 2),
      zoneMinutes = pad(Math.abs(zone) % 60, 2);
    return {
      YYYY: String(year).padStart(4, '0'),
      YY: pad(year % 100, 2),
      M: String(month + 1),
      MM: pad(month + 1, 2),
      MMM: text({ month: 'short' }),
      MMMM: text({ month: 'long' }),
      D: String(day),
      DD: pad(day, 2),
      Do: String(day),
      d: String(get('getDay', 'getUTCDay')),
      dd: text({ weekday: 'narrow' }),
      ddd: text({ weekday: 'short' }),
      dddd: text({ weekday: 'long' }),
      H: String(hour),
      HH: pad(hour, 2),
      h: String(hour % 12 || 12),
      hh: pad(hour % 12 || 12, 2),
      k: String(hour || 24),
      kk: pad(hour || 24, 2),
      m: String(minute),
      mm: pad(minute, 2),
      s: String(second),
      ss: pad(second, 2),
      S: String(Math.floor(ms / 100)),
      SS: pad(Math.floor(ms / 10), 2),
      SSS: pad(ms, 3),
      A: hour < 12 ? 'AM' : 'PM',
      a: hour < 12 ? 'am' : 'pm',
      Z: zoneSign + zoneHours + ':' + zoneMinutes,
      ZZ: zoneSign + zoneHours + zoneMinutes,
      X: String(Math.floor(date.getTime() / 1000)),
      x: String(date.getTime()),
      Q: String(Math.floor(month / 3) + 1),
    };
  }
  return function characterMacroMomentFormat(date, format, locale, useUtc) {
    format = String(format == null ? '' : format);
    if (Object.prototype.hasOwnProperty.call(localized, format)) return intl(date, locale, useUtc, localized[format]);
    var tokens = tokenValues(date, locale, useUtc);
    return format.replace(
      /\[[^\]]*\]|\\.|YYYY|MMMM|MMM|MM|M|dddd|ddd|dd|Do|DD|D|YY|HH|H|hh|h|kk|k|mm|m|ss|s|SSS|SS|S|ZZ|Z|X|x|Q|A|a|d/g,
      function (token) {
        if (token.charAt(0) === '[') return token.slice(1, -1);
        if (token.charAt(0) === '\\') return token.slice(1);
        return Object.prototype.hasOwnProperty.call(tokens, token) ? tokens[token] : token;
      }
    );
  };
})();
// ST formats {{time::UTC±N}} with moment().utc().utcOffset(N), and moment reads |N| < 16 as hours.
function characterMacroUtcOffsetDate(date, offset) {
  var amount = Number(offset) || 0;
  return new Date(date.getTime() + amount * (Math.abs(amount) < 16 ? 3600000 : 60000));
}
function characterMacroHumanDuration(milliseconds, withSuffix, locale) {
  var ms = Number(milliseconds) || 0,
    abs = Math.abs(ms),
    unit = 'second',
    amount = Math.round(abs / 1000);
  if (abs >= 36e5 * 22) {
    unit = 'day';
    amount = Math.round(abs / 864e5);
  } else if (abs >= 45 * 6e4) {
    unit = 'hour';
    amount = Math.round(abs / 36e5);
  } else if (abs >= 45e3) {
    unit = 'minute';
    amount = Math.round(abs / 6e4);
  }
  amount = Math.max(0, amount);
  if (withSuffix) {
    try {
      return new Intl.RelativeTimeFormat(locale, { numeric: 'always' }).format(ms < 0 ? -amount : amount, unit);
    } catch {
      // Locale or unit unsupported by Intl: use the fallback wording below.
    }
  }
  var zh = /^zh\b/i.test(locale),
    labels = zh
      ? { second: '秒', minute: '分钟', hour: '小时', day: '天' }
      : {
          second: amount === 1 ? 'second' : 'seconds',
          minute: amount === 1 ? 'minute' : 'minutes',
          hour: amount === 1 ? 'hour' : 'hours',
          day: amount === 1 ? 'day' : 'days',
        };
  return zh ? String(amount) + labels[unit] : String(amount) + ' ' + labels[unit];
}
function characterMacroMessageRows(state) {
  return Array.isArray(state && state.messages) ? state.messages : [];
}
var characterMacroMessageValue = (function () {
  function swipeIndex(row) {
    return row && typeof row === 'object' ? Number(row.swipeId != null ? row.swipeId : row.swipe_id) : NaN;
  }
  // A null or non-object slot in the message list is not a message.
  function lastIndex(rows, filter, includePendingSwipe) {
    for (var i = rows.length - 1; i >= 0; i--) {
      var row = rows[i];
      if (!row || typeof row !== 'object') continue;
      var swipes = Array.isArray(row.swipes) ? row.swipes : null,
        swipe = swipeIndex(row);
      if (!includePendingSwipe && swipes && Number.isFinite(swipe) && swipe >= swipes.length) continue;
      if (!filter || filter(row)) return i;
    }
    return -1;
  }
  // The newest row, including a swipe that is still being generated.
  function newestRow(rows) {
    var index = lastIndex(rows, null, true);
    return index < 0 ? undefined : rows[index];
  }
  function lastContent(role) {
    var filter = role
      ? function (row) {
          return row.role === role && !row.is_system;
        }
      : null;
    return function (rows) {
      var index = lastIndex(rows, filter, false);
      return index < 0 ? '' : String(rows[index].content || rows[index].mes || '');
    };
  }
  function firstId(key) {
    return function (rows, state) {
      return rows.length ? String(Number.isInteger(Number(state[key])) ? Number(state[key]) : 0) : '';
    };
  }
  var readers = {
    lastmessage: lastContent(null),
    lastmessageid: function (rows) {
      var index = lastIndex(rows, null, false);
      return index < 0 ? '' : String(index);
    },
    lastusermessage: lastContent('user'),
    lastcharmessage: lastContent('assistant'),
    firstincludedmessageid: firstId('firstIncludedMessageId'),
    firstdisplayedmessageid: firstId('firstDisplayedMessageId'),
    allchatrange: function (rows) {
      return rows.length ? '0-' + String(rows.length - 1) : '';
    },
    lastswipeid: function (rows) {
      var row = newestRow(rows),
        swipes = row && row.swipes;
      return Array.isArray(swipes) ? String(swipes.length) : '';
    },
    currentswipeid: function (rows) {
      var swipe = swipeIndex(newestRow(rows));
      return Number.isFinite(swipe) ? String(swipe + 1) : '';
    },
  };
  return function characterMacroMessageValue(name, state) {
    var reader = readers[String(name || '').toLowerCase()] || readers.currentswipeid;
    return reader(characterMacroMessageRows(state), state);
  };
})();
function characterMacroIdleDuration(state, date, locale) {
  var rows = characterMacroMessageRows(state),
    takeNext = false,
    last = null;
  for (var i = rows.length - 1; i >= 0; i--) {
    var row = rows[i];
    if (!row || row.role === 'system' || row.is_system) continue;
    if (row.role === 'user' && takeNext) {
      last = row;
      break;
    }
    takeNext = true;
  }
  var stamp = last && Number(last.time != null ? last.time : last.send_date);
  return Number.isFinite(stamp) ? characterMacroHumanDuration(date.getTime() - stamp, false, locale) : 'just now';
}
// Avatars are stored as Blobs after the first save, so templates read the same display source the chat uses.
function promptAvatarSrc(owner, char) {
  var target =
    owner === 'user' ? (typeof getActivePersona === 'function' ? getActivePersona(char && char.id) : null) : char;
  if (!target) return '';
  return String(
    typeof displayImageSrc === 'function' ? displayImageSrc(target, 'avatar_image') : target.avatar_image || ''
  );
}
// Card macros and the card value each one reads. Card text is macro-expanded where it is inserted.
var CHARACTER_MACRO_CARD_FIELDS = {
  text: {
    charprompt: 'prompt',
    charinstruction: 'instruction',
    charjailbreak: 'instruction',
    chardescription: 'description',
    description: 'description',
    charpersonality: 'personality',
    personality: 'personality',
    charscenario: 'scenario',
    scenario: 'scenario',
    persona: 'persona',
    mesexamplesraw: 'examples',
    mesexamples: 'examples',
    chardepthprompt: 'depthPrompt',
    charcreatornotes: 'creatorNotes',
    creatornotes: 'creatorNotes',
  },
  plain: {
    charversion: 'version',
    version: 'version',
    char_version: 'version',
    model: 'model',
    original: 'original',
    ismobile: 'isMobile',
  },
};
function characterMacroGreetings(char) {
  return typeof getGreetings === 'function'
    ? getGreetings(char)
    : [char && char.first_mes].concat(Array.isArray(char && char.alternate_greetings) ? char.alternate_greetings : []);
}
var characterMacroCardValues = (function () {
  function depthPrompt(card) {
    var depth =
      (card.extensions && (card.extensions.depth_prompt || card.extensions.depthPrompt)) ||
      (card.importMeta && card.importMeta.depthPrompt);
    return typeof depth === 'string' ? depth : depth && (depth.prompt || depth.content || depth.text || depth.value);
  }
  function model(state) {
    if (state.model != null || typeof resolveApiRoute !== 'function') return state.model;
    try {
      return (resolveApiRoute('chat') || {}).model;
    } catch {
      // No usable chat route: the model stays unknown.
      return state.model;
    }
  }
  return function characterMacroCardValues(char, state) {
    var card = char || {},
      persona = typeof getActivePersona === 'function' ? getActivePersona(char && char.id) : null,
      values = {
        prompt: card.system_prompt,
        instruction: card.post_history_instructions,
        description: card.description,
        personality: card.personality,
        scenario: card.scenario,
        persona: persona && persona.desc,
        examples: card.mes_example,
        depthPrompt: depthPrompt(card),
        creatorNotes: card.creator_notes || card.creatorcomment,
        version: card.character_version || card.version,
        model: model(state),
        original: state.original,
      };
    Object.keys(values).forEach(function (key) {
      values[key] = String(values[key] || '');
    });
    values.isMobile = String(state.isMobile != null ? state.isMobile : true);
    return values;
  };
})();
function characterMacroGenerationType(state) {
  var type = String((state && state.generationType) || '');
  return type === 'new' ? 'normal' : type;
}
function characterMacroTokenValue(name, state) {
  var settings = (typeof D !== 'undefined' && D && D.settings) || {},
    context = Number(state.maxContextTokens != null ? state.maxContextTokens : settings.maxContextTokens) || 0,
    response = Number(state.maxResponseTokens != null ? state.maxResponseTokens : settings.maxTokens) || 0,
    lower = String(name || '').toLowerCase();
  if (lower === 'maxcontext' || lower === 'maxcontexttokens') return String(context);
  if (lower === 'maxresponse' || lower === 'maxresponsetokens') return String(response);
  return String(Math.max(0, context - response));
}
// ===== ST text macro evaluation =====
// SillyTavern 1.19 evaluates macros as a tree in document order: every argument is resolved before
// its macro runs, {{if}} keeps both branches unresolved until one is chosen, an unknown macro keeps
// its braces around the resolved inner text, and a macro's result is never scanned again.
// Like ST's lexer (PlaintextOpenBrace), a "{" directly before "{{" is plain text, so {{{char}}} is {name}.
function characterMacroPlainBrace(source, i) {
  return source.charAt(i + 1) === '{' && source.charAt(i + 2) === '{';
}
function characterMacroNextStart(source, from) {
  var start = source.indexOf('{{', from);
  while (start >= 0 && characterMacroPlainBrace(source, start)) start++;
  return start;
}
// Pairs every macro opening with its closing in one pass, keyed by the opening's offset; an opening
// left out never closes. `closings` names the scopes closed somewhere in the text. Scanning each opening separately made unclosed "{{" runs quadratic.
// `comments` holds what each scoped comment encloses; braces and tags in there pair among themselves only.
function characterMacroTokenEnds(source) {
  var ends = {},
    open = [],
    comments = characterMacroComments(source);
  source = comments.outside;
  for (var i = 0; i < source.length - 1; i++) {
    var pair = source.charAt(i) + source.charAt(i + 1);
    if (pair === '{{' && characterMacroPlainBrace(source, i)) continue;
    if (pair === '{{') {
      open.push(i);
      i++;
    } else if (pair === '}}') {
      if (open.length) ends[open.pop()] = i + 2;
      i++;
    }
  }
  ends.closings = new Set();
  for (var match of source.matchAll(/\{\{\s*\/\s*([a-z][\w-]*)\s*\}\}/gi)) ends.closings.add(match[1].toLowerCase());
  ends.comments = comments.found;
  return ends;
}
// Scoped comments, {{//}}…{{///}}, by the offset they open at, and the text with what they enclose blanked out.
function characterMacroComments(source) {
  var found = {},
    outside = '',
    cursor = 0,
    opened = [],
    pairs = [];
  for (var tag of source.matchAll(/\{\{\s*\/\/(\/*)\s*\}\}/g)) {
    if (!tag[1]) opened.push(tag);
    else if (opened.length) pairs.push({ opening: opened.pop(), closing: tag });
  }
  pairs
    .sort(function (a, b) {
      return a.opening.index - b.opening.index;
    })
    .forEach(function (pair) {
      var from = pair.opening.index + pair.opening[0].length,
        to = pair.closing.index;
      // One inside another is found when that one is evaluated.
      if (from <= cursor) return;
      found[pair.opening.index] = { text: source.slice(from, to), at: from, end: to + pair.closing[0].length };
      outside += source.slice(cursor, from) + ' '.repeat(to - from);
      cursor = to;
    });
  return { found: found, outside: outside + source.slice(cursor) };
}
// Splits on "::" outside nested macros, so a condition like {{getvar::x}} stays one argument.
function characterMacroTopLevelArgs(text) {
  var args = [],
    depth = 0,
    from = 0;
  for (var i = 0; i < text.length - 1; i++) {
    var pair = text.charAt(i) + text.charAt(i + 1);
    if (pair === '{{') {
      depth++;
      i++;
    } else if (pair === '}}') {
      depth = Math.max(0, depth - 1);
      i++;
    } else if (pair === '::' && !depth) {
      args.push(text.slice(from, i));
      from = i + 2;
      i++;
    }
  }
  args.push(text.slice(from));
  return args;
}
// {{if cond}} / {{#if::cond}} open a block; {{if::cond::content}} is the complete inline form.
function characterMacroIfOpening(token) {
  var match = /^\{\{\s*(#?)if(::|\s+)([\s\S]*)\}\}$/i.exec(token);
  if (!match) return null;
  var args = match[2] === '::' ? characterMacroTopLevelArgs(match[3]) : [match[3]];
  if (!String(args[0]).trim()) return null;
  return { preserve: !!match[1], condition: args[0], inline: args.length > 1 ? args.slice(1).join('::') : null };
}
// The official macros whose last argument may be written as a scope, {{setvar::x}}…{{/setvar}}, with how many
// arguments the opening tag holds; with more it is already complete.
var CHARACTER_MACRO_SCOPES = {
  trim: 0,
  comment: 0,
  reverse: 0,
  roll: 0,
  space: 0,
  newline: 0,
  time: 0,
  datetimeformat: 0,
  hasextension: 0,
  timediff: 1,
};
['var', 'globalvar'].forEach(function (suffix) {
  ['get', 'inc', 'dec', 'has', 'delete', 'flush'].forEach(function (verb) {
    CHARACTER_MACRO_SCOPES[verb + suffix] = 0;
  });
  CHARACTER_MACRO_SCOPES[suffix + 'exists'] = 0;
  CHARACTER_MACRO_SCOPES['set' + suffix] = CHARACTER_MACRO_SCOPES['add' + suffix] = 1;
  ['index', 'key'].forEach(function (item) {
    CHARACTER_MACRO_SCOPES['get' + suffix + item] = 1;
    CHARACTER_MACRO_SCOPES['set' + suffix + item] = 2;
  });
});
// The parts of a token that opens such a scope, or null.
function characterMacroScopeOpening(token) {
  var match = /^\{\{\s*(#?)\s*([a-z][\w-]*)(?:\s*::|\s*:|\s+(?=\S)|\s*(?=\}\}$))([\s\S]*)\}\}$/i.exec(token),
    name = match && match[2].toLowerCase();
  if (!match || !Object.prototype.hasOwnProperty.call(CHARACTER_MACRO_SCOPES, name)) return null;
  var body = match[3],
    count = body.trim() ? characterMacroTopLevelArgs(body).length : 0;
  return count === CHARACTER_MACRO_SCOPES[name]
    ? { name: name, preserve: !!match[1], body: body, bodyAt: token.length - 2 - body.length }
    : null;
}
function characterMacroClosingName(token) {
  var match = /^\{\{\s*\/\s*([a-z][\w-]*)\s*\}\}$/i.exec(token);
  return match ? match[1].toLowerCase() : '';
}
function characterMacroScopeRole(token, kind) {
  if (characterMacroClosingName(token) === kind) return 'close';
  if (kind === 'if') {
    if (/^\{\{\s*else\s*\}\}$/i.test(token)) return 'else';
    var condition = characterMacroIfOpening(token);
    return condition && condition.inline == null ? 'open' : '';
  }
  var opening = characterMacroScopeOpening(token);
  return opening && opening.name === kind ? 'open' : '';
}
// SillyTavern trimScopedContent: the first written line's indentation comes off every line, then the ends are trimmed.
function characterMacroTrimScope(text) {
  var lines = text.split('\n'),
    first = lines.find(function (line) {
      return line.trim() !== '';
    }),
    indent = first ? first.match(/^[ \t]*/)[0].length : 0;
  if (!indent) return text.trim();
  return lines
    .map(function (line) {
      return line.match(/^[ \t]*/)[0].length >= indent ? line.slice(indent) : line.trimStart();
    })
    .join('\n')
    .trim();
}
function characterMacroFalsy(value) {
  return value === '' || ['off', 'false', '0'].includes(value.trim().toLowerCase());
}
// Finds the closing tag of a scoped macro at this nesting level, plus the first top-level {{else}}.
function characterMacroScopedBlock(source, ends, from, kind) {
  var nesting = 1,
    alternate = null,
    cursor = from,
    start;
  while ((start = characterMacroNextStart(source, cursor)) >= 0) {
    var end = ends[start];
    if (end === undefined) {
      cursor = start + 2;
      continue;
    }
    var role = characterMacroScopeRole(source.slice(start, end), kind);
    if (role === 'open') nesting++;
    else if (role === 'close' && !--nesting) return { alternate: alternate, close: start, end: end };
    else if (role === 'else' && nesting === 1 && !alternate) alternate = { start: start, end: end };
    cursor = end;
  }
  return null;
}
// `offset` (here and below) is where the text being evaluated starts in the top-level source; {{pick}} seeds on it.
function characterMacroCondition(raw, ctx, depth, offset) {
  var state = ctx.state,
    condition = String(raw || '').trim(),
    invert = false;
  if (condition.charAt(0) === '!') {
    invert = true;
    condition = condition.slice(1).trim();
  }
  if (/^[.$][^\s=<>!|?+]+$/.test(condition))
    condition = characterMacroVariable(
      condition.charAt(0) === '.' ? 'getvar' : 'getglobalvar',
      condition.slice(1),
      state
    );
  else if (/^[A-Za-z_][\w]*$/.test(condition) && characterMacroOfficialStatus(condition) === 'supported')
    condition = evaluateCharacterMacroText('{{' + condition + '}}', ctx, depth, offset - 2);
  else condition = evaluateCharacterMacroText(condition, ctx, depth, offset);
  var pass = !characterMacroFalsy(condition);
  return invert ? !pass : pass;
}
// `branches` holds where the condition starts and each branch's text with its own offset.
function characterMacroIf(opening, branches, ctx, depth) {
  var pass = characterMacroCondition(opening.condition, ctx, depth + 1, branches.conditionAt),
    chosen = pass ? branches.then : branches.else,
    result = chosen.text == null ? '' : evaluateCharacterMacroText(chosen.text, ctx, depth + 1, chosen.at);
  return opening.preserve ? result : characterMacroTrimScope(result);
}
// Applies a macro whose last argument was written between its tags.
function characterMacroApplyScope(opening, content, ctx, depth, offset) {
  var head = evaluateCharacterMacroText(opening.body, ctx, depth + 1, offset + opening.bodyAt),
    value = evaluateCharacterMacroText(content, ctx, depth + 1, opening.contentAt);
  if (opening.name === 'comment') return '';
  if (!opening.preserve) value = characterMacroTrimScope(value);
  if (opening.name === 'trim') return value.trim();
  if (!/var/.test(opening.name))
    return characterMacroResolved(
      '{{' + opening.name + '::' + (head ? head + '::' : '') + value + '}}',
      ctx,
      depth,
      offset
    );
  var result = CHARACTER_MACRO_SCOPES[opening.name]
    ? characterMacroVariable(opening.name, head, ctx.state, value)
    : characterMacroVariable(opening.name, value, ctx.state);
  return ctx.postProcess ? ctx.postProcess(result) : result;
}
// Evaluates one scoped macro whose opening token ends at `end`; returns null when it has no closing tag.
function characterMacroScoped(source, ends, token, end, ctx, depth, offset) {
  var condition = characterMacroIfOpening(token),
    opening = condition ? (condition.inline == null ? condition : null) : characterMacroScopeOpening(token),
    kind = condition ? 'if' : opening && opening.name;
  if (!opening || !ends.closings.has(kind)) return null;
  if (ctx.budget.blocks++ >= CHARACTER_MACRO_MAX_BLOCKS || source.length > CHARACTER_MACRO_MAX_INPUT) return null;
  var block = characterMacroScopedBlock(source, ends, end, kind);
  if (!block) return null;
  if (kind !== 'if') {
    opening.contentAt = offset + end;
    return {
      end: block.end,
      text: characterMacroApplyScope(opening, source.slice(end, block.close), ctx, depth, offset + end - token.length),
    };
  }
  var alternate = block.alternate;
  return {
    end: block.end,
    text: characterMacroIf(
      opening,
      {
        conditionAt: offset + end - token.length + token.indexOf(opening.condition),
        then: { text: source.slice(end, alternate ? alternate.start : block.close), at: offset + end },
        else: {
          text: alternate ? source.slice(alternate.end, block.close) : null,
          at: alternate ? offset + alternate.end : 0,
        },
      },
      ctx,
      depth
    ),
  };
}
function evaluateCharacterMacroText(source, ctx, depth, offset) {
  source = String(source == null ? '' : source);
  offset = offset || 0;
  if (depth > CHARACTER_MACRO_MAX_DEPTH || source.indexOf('{{') < 0) return source;
  var ends = characterMacroTokenEnds(source),
    out = '',
    cursor = 0,
    start;
  while ((start = characterMacroNextStart(source, cursor)) >= 0) {
    var end = ends[start];
    if (end === undefined) {
      out += source.slice(cursor, start + 2);
      cursor = start + 2;
      continue;
    }
    var comment = ends.comments[start];
    if (comment) {
      // A comment prints nothing, but the macros it holds run.
      out += source.slice(cursor, start);
      evaluateCharacterMacroText(comment.text, ctx, depth + 1, offset + comment.at);
      cursor = comment.end;
      continue;
    }
    var token = source.slice(start, end),
      scoped = characterMacroScoped(source, ends, token, end, ctx, depth, offset);
    out += source.slice(cursor, start);
    if (scoped) {
      out += scoped.text;
      cursor = scoped.end;
      continue;
    }
    var expanded = evaluateCharacterMacroToken(token, ctx, depth, offset + start);
    if (/^\{\{\s*format_(?:message|chat|character|preset|global)_variable(?:_quoted)?\s*::/i.test(token))
      expanded = expanded.replace(/\n/g, '\n' + ' '.repeat(out.length - out.lastIndexOf('\n') - 1));
    out += expanded;
    cursor = end;
  }
  return out + source.slice(cursor);
}
function evaluateCharacterMacroToken(token, ctx, depth, offset) {
  var comment = /^\{\{\s*(?:\/\/|comment\s*(?:::|:|\s))/i.exec(token);
  if (comment) {
    evaluateCharacterMacroText(token.slice(comment[0].length, -2), ctx, depth + 1, offset + comment[0].length);
    return '';
  }
  var opening = characterMacroIfOpening(token);
  if (opening && opening.inline != null) {
    var inline = opening.inline + '{{/if}}',
      branches = characterMacroScopedBlock(inline, characterMacroTokenEnds(inline), 0, 'if'),
      alternate = branches && branches.alternate,
      inlineAt = offset + token.length - 2 - opening.inline.length;
    return characterMacroIf(
      opening,
      {
        conditionAt: offset + token.indexOf(opening.condition),
        then: { text: alternate ? opening.inline.slice(0, alternate.start) : opening.inline, at: inlineAt },
        else: {
          text: alternate ? opening.inline.slice(alternate.end) : null,
          at: alternate ? inlineAt + alternate.end : 0,
        },
      },
      ctx,
      depth
    );
  }
  var shorthand = characterMacroShorthand(token, ctx, depth, offset);
  if (shorthand != null) return shorthand;
  return characterMacroResolved(
    '{{' + evaluateCharacterMacroText(token.slice(2, -2), ctx, depth + 1, offset + 2) + '}}',
    ctx,
    depth,
    offset
  );
}
// Runs a macro whose arguments are resolved; whitespace just inside its braces is not part of it.
function characterMacroResolved(resolved, ctx, depth, offset) {
  var written = '{{' + resolved.slice(2, -2).trim() + '}}';
  for (var i = 0; i < CHARACTER_MACRO_HANDLERS.length; i++) {
    var match = CHARACTER_MACRO_HANDLERS[i][0].exec(written);
    if (match) {
      var value = CHARACTER_MACRO_HANDLERS[i][1](match, ctx, depth, offset);
      return value == null ? resolved : ctx.postProcess ? ctx.postProcess(String(value)) : String(value);
    }
  }
  return resolved;
}
function characterMacroContextDate(ctx) {
  if (!ctx.date) ctx.date = characterMacroDate(ctx.state);
  return ctx.date;
}
function characterMacroContextLocale(ctx) {
  if (!ctx.locale) ctx.locale = characterMacroLocale(ctx.state);
  return ctx.locale;
}
function characterMacroContextCard(ctx) {
  if (!ctx.card) ctx.card = characterMacroCardValues(ctx.char, ctx.state);
  return ctx.card;
}
// Card text fields reach ST macros already macro-substituted, but without card-field macros inside
// them (baseChatReplace with replaceCharacterCard off), so a field cannot recurse into itself.
function characterMacroCardText(value, ctx, depth) {
  if (ctx.cardFieldsOff) return '';
  return evaluateCharacterMacroText(
    value,
    Object.assign({}, ctx, { cardFieldsOff: true, postProcess: null, contentHash: characterMacroHash(value) }),
    depth + 1,
    0
  );
}
function characterMacroHash(text) {
  var value = String(text == null ? '' : text),
    hash = 2166136261;
  for (var n = 0; n < value.length; n++) hash = Math.imul(hash ^ value.charCodeAt(n), 16777619);
  return hash >>> 0;
}
// Like ST core-macros {{pick}}, a pick is stable per chat, source text and position in it, so equal
// picks at different places choose independently; which item wins need not match ST.
function characterMacroPickChoice(kind, body, state, position) {
  var source = String(body || ''),
    choices =
      source.indexOf('::') >= 0
        ? source.split('::').map(function (item) {
            return item.trim();
          })
        : characterMacroChoices(source);
  if (!choices.length) return '';
  var key = kind + ':' + position + ':' + ((state.session && state.session.pickRerollSeed) || 0),
    index;
  if (kind === 'pick' && state.picks.has(key)) index = state.picks.get(key);
  else {
    index = Math.min(
      choices.length - 1,
      Math.floor(Math.max(0, Math.min(0.9999999999999999, Number(state.random()) || 0)) * choices.length)
    );
    if (kind === 'pick') {
      if (state.session && state.session.id)
        index = characterMacroHash(String(state.session.id) + ':' + key) % choices.length;
      state.picks.set(key, index);
    }
  }
  return choices[index] || '';
}
function characterMacroRoll(count, sides, sign, bonus, state) {
  var n = count == null || count === '' ? 1 : Number(count),
    m = Number(sides);
  if (!Number.isSafeInteger(n) || n < 1 || !Number.isSafeInteger(m) || m < 1) return '';
  var total = 0;
  for (var i = 0; i < n; i++)
    total += 1 + Math.floor(Math.max(0, Math.min(0.9999999999999999, Number(state.random()) || 0)) * m);
  if (sign && bonus != null && bonus !== '') {
    var add = Number(bonus);
    if (Number.isSafeInteger(add)) total += sign === '-' ? -add : add;
  }
  return String(total);
}
var CHARACTER_HOST_EXTENSION_NAMES = [
  'tavern helper',
  'tavernhelper',
  'tavern_helper',
  'js-slash-runner',
  '酒馆助手',
  'st-prompt-template',
  'prompt template',
  '提示词模板',
];
// Tavern Helper's format_*_variable scopes.
var characterMacroHelperVariable = (function () {
  function extensionVariables(container) {
    return hostWriteContainerVariables(hostWriteExtensionContainer(container, false), false) || {};
  }
  var scopes = {
    // The evaluation's own store when it is bound to this chat, so a dry evaluation sees its earlier writes too.
    chat: function (ctx, session) {
      var bound = session && ctx.state.session === session && ctx.state.ecosystem !== 'risu';
      return (bound ? ctx.state.vars : session && session.stscriptVars) || {};
    },
    global: function (ctx) {
      return ctx.state.globalVars;
    },
    character: function (ctx) {
      return extensionVariables(ctx.char && ctx.char.extensions);
    },
    preset: function () {
      return extensionVariables((activeCompletionPresetRaw() || {}).extensions);
    },
  };
  // The chosen message's variables, or by default the newest message that has any (MVU: its containers).
  function messageVariables(ctx, session, mvu) {
    var rows = session.msgs || [],
      explicit = ctx.state.helperMessageId != null,
      selected = explicit ? hostWriteMessageTargetIndex(ctx.state.helperMessageId, rows.length) : rows.length - 1;
    if (mvu && !explicit) return mvuMacroContainers(ctx.char, session);
    for (var i = selected == null ? -1 : selected; i >= 0; i--) {
      var data = cardFrontendHostMessageData(rows[i], messageActiveSwipeIndex(rows[i]), ctx.char);
      if (explicit || (data && Object.keys(data).length)) return data;
    }
    return {};
  }
  // Preserve the local MVU bare-path shorthand in existing cards.
  function mvuStatePath(path) {
    path = path.trim();
    return /^(?:stat_data|display_data|delta_data)(?:\.|\[|$)/.test(path)
      ? path
      : 'stat_data' + (path ? '.' + path : '');
  }
  return function characterMacroHelperVariable(type, path, ctx) {
    var session = ctx.state.session || (ctx.char && getActiveSession(ctx.char.id)),
      variables;
    if (type === 'message' && session) {
      var mvu = mvuEnabled(ctx.char);
      variables = messageVariables(ctx, session, mvu);
      if (mvu) return mvuReadStatePath(variables, mvuStatePath(path));
    } else variables = scopes[type] ? scopes[type](ctx, session) : {};
    var vendor = self.YeyuMvuVendor;
    return vendor._.get(variables, vendor._.unescape(path), null);
  };
})();
// One entry per official macro form: [pattern over the whole resolved token, handler(match, ctx, depth)].
// A handler returning null leaves the token as written.
var CHARACTER_MACRO_HANDLERS = [
  [
    /^\{\{format_(message|chat|character|preset|global)_variable(_quoted)?\s*::([\s\S]*?)\}\}$/i,
    function (m, ctx) {
      return formatTavernHelperVariable(characterMacroHelperVariable(m[1].toLowerCase(), m[3], ctx), !!m[2]);
    },
  ],
  [
    /^\{\{((?:get|set)(?:global)?var(?:index|key))\s*(?:::?|\s)([\s\S]*)\}\}$/i,
    function (m, ctx) {
      return characterMacroVariable(m[1], m[2], ctx.state);
    },
  ],
  [
    /^\{\{(lastExpression|defaultExpression|availableExpressions)(?:::(.*))?\}\}$/i,
    function (m, ctx) {
      return expressionMacroValue(m[1], m[2], ctx.char, ctx.state.session);
    },
  ],
  [
    /^\{\{(setvar|getvar|addvar|incvar|decvar|hasvar|varexists|deletevar|flushvar|setglobalvar|getglobalvar|addglobalvar|incglobalvar|decglobalvar|hasglobalvar|globalvarexists|deleteglobalvar|flushglobalvar)\s*(?:::?|\s)([\s\S]*)\}\}$/i,
    function (m, ctx) {
      return characterMacroVariable(m[1], m[2], ctx.state);
    },
  ],
  [
    /^\{\{(space|newline)(?:\s*(?:::?|\s)\s*(\d+))?\}\}$/i,
    function (m) {
      return (m[1].toLowerCase() === 'space' ? ' ' : '\n').repeat(Math.max(0, m[2] == null ? 1 : Number(m[2])));
    },
  ],
  [
    /^\{\{(?:noop|else)\}\}$/i,
    function () {
      return '';
    },
  ],
  [
    /^\{\{input\}\}$/i,
    function (m, ctx) {
      if (ctx.state.input != null) return String(ctx.state.input);
      var input = typeof $ === 'function' ? $('send_textarea') : null;
      return String((input && input.value) || '');
    },
  ],
  [
    /^\{\{(userAvatarPath|charAvatarPath)\}\}$/i,
    function (m, ctx) {
      return promptAvatarSrc(m[1].toLowerCase() === 'useravatarpath' ? 'user' : 'char', ctx.char);
    },
  ],
  [
    new RegExp(
      '^\\{\\{(' +
        Object.keys(CHARACTER_MACRO_CARD_FIELDS.text).concat(Object.keys(CHARACTER_MACRO_CARD_FIELDS.plain)).join('|') +
        ')\\}\\}$',
      'i'
    ),
    function (m, ctx, depth) {
      var name = m[1].toLowerCase(),
        card = characterMacroContextCard(ctx),
        text = CHARACTER_MACRO_CARD_FIELDS.text[name];
      return text ? characterMacroCardText(card[text], ctx, depth) : card[CHARACTER_MACRO_CARD_FIELDS.plain[name]];
    },
  ],
  [
    /^\{\{(charfirstmessage|greeting)(?:\s*::\s*(\d+))?\}\}$/i,
    function (m, ctx, depth) {
      var greetings = characterMacroGreetings(ctx.char);
      return characterMacroCardText(String(greetings[Math.max(0, Number(m[2]) || 0)] || ''), ctx, depth);
    },
  ],
  [
    /^\{\{(lastmessage|lastmessageid|lastusermessage|lastcharmessage|firstincludedmessageid|firstdisplayedmessageid|lastswipeid|currentswipeid|allchatrange)\}\}$/i,
    function (m, ctx) {
      return characterMacroMessageValue(m[1], ctx.state);
    },
  ],
  [
    /^\{\{(maxprompt|maxprompttokens|maxcontext|maxcontexttokens|maxresponse|maxresponsetokens)\}\}$/i,
    function (m, ctx) {
      return characterMacroTokenValue(m[1], ctx.state);
    },
  ],
  [
    /^\{\{lastgenerationtype\}\}$/i,
    function (m, ctx) {
      return characterMacroGenerationType(ctx.state);
    },
  ],
  [
    /^\{\{(time|date|weekday|isotime|isodate)\}\}$/i,
    function (m, ctx) {
      var format = { time: 'LT', date: 'LL', weekday: 'dddd', isotime: 'HH:mm', isodate: 'YYYY-MM-DD' }[
        m[1].toLowerCase()
      ];
      return characterMacroMomentFormat(
        characterMacroContextDate(ctx),
        format,
        characterMacroContextLocale(ctx),
        false
      );
    },
  ],
  [
    /^\{\{datetimeformat\s*(?:::?|\s)\s*([^{}]+)\}\}$/i,
    function (m, ctx) {
      return characterMacroMomentFormat(characterMacroContextDate(ctx), m[1], characterMacroContextLocale(ctx), false);
    },
  ],
  [
    /^\{\{time\s*(?:::?|\s)\s*UTC([-+]\d+)\}\}$/i,
    function (m, ctx) {
      return characterMacroMomentFormat(
        characterMacroUtcOffsetDate(characterMacroContextDate(ctx), m[1]),
        'LT',
        characterMacroContextLocale(ctx),
        true
      );
    },
  ],
  [
    /^\{\{(?:idleduration|idle_duration)\}\}$/i,
    function (m, ctx) {
      return characterMacroIdleDuration(ctx.state, characterMacroContextDate(ctx), characterMacroContextLocale(ctx));
    },
  ],
  [
    /^\{\{timediff\s*::([\s\S]*?)::([\s\S]*)\}\}$/i,
    function (m, ctx) {
      var a = new Date(String(m[1]).trim()),
        b = new Date(String(m[2]).trim());
      return Number.isFinite(a.getTime()) && Number.isFinite(b.getTime())
        ? characterMacroHumanDuration(a.getTime() - b.getTime(), true, characterMacroContextLocale(ctx))
        : null;
    },
  ],
  [
    /^\{\{reverse\s*(?:::?|\s)\s*([\s\S]*)\}\}$/i,
    function (m) {
      return Array.from(m[1]).reverse().join('');
    },
  ],
  [
    /^\{\{hasextension(?:(?:::?|\s+)\s*([^{}]*?))?\s*\}\}$/i,
    function (m) {
      return String(
        CHARACTER_HOST_EXTENSION_NAMES.indexOf(
          String(m[1])
            .trim()
            .replace(/^third-party\//i, '')
            .toLowerCase()
        ) >= 0
      );
    },
  ],
  [
    /^\{\{roll\s*:{0,2}\s*(\d[\s\S]*|d\d[\s\S]*|(?<=[\s:])[\s\S]+)\}\}$/i,
    function (m, ctx) {
      var formula = /^(?:(\d*)\s*d)?(\d+)\s*(?:([+-])\s*(\d+))?$/i.exec(m[1].trim());
      return formula ? characterMacroRoll(formula[1], formula[2], formula[3], formula[4], ctx.state) : '';
    },
  ],
  [
    // A chat has one character, so SillyTavern's group names are that character and notChar is the user.
    /^\{\{(char|user|bot|group|charIfNotGroup|groupNotMuted|notChar)\}\}$/i,
    function (m, ctx) {
      return ['user', 'notchar'].includes(m[1].toLowerCase()) ? ctx.userName : ctx.charName;
    },
  ],
  [
    /^\{\{get_message_variable\s*::/i,
    function (m, ctx) {
      return typeof replaceMvuVariableMacros === 'function'
        ? replaceMvuVariableMacros(m.input, ctx.char, ctx.state)
        : null;
    },
  ],
  [
    /^\{\{(random|pick)\s*(?:::|:|\s+)([\s\S]*)\}\}$/i,
    function (m, ctx, depth, offset) {
      return characterMacroPickChoice(m[1].toLowerCase(), m[2], ctx.state, ctx.contentHash + ':' + offset);
    },
  ],
];
function finalizeCharacterMacroState(state) {
  if (state && state.ecosystem === 'risu') return finalizeRisuMacroState(state);
  if (!state || state.commit === false || !state.dirtySections) return;
  (state.variableWrites || new Map()).forEach(function (write) {
    var has = Object.prototype.hasOwnProperty.call(write.store, write.name);
    if (has !== write.had || write.store[write.name] !== write.value) state.dirtySections.add(write.section);
  });
  state.variableWrites = null;
  if (!state.dirtySections.size) return;
  if (typeof saveData === 'function') {
    var sections = Array.from(state.dirtySections);
    state.dirtySections.clear();
    var pending = saveData(sections);
    if (pending && typeof pending.catch === 'function')
      pending.catch(function (error) {
        console.warn('文本宏变量保存失败', error);
      });
  }
}
function characterMacroUnsupportedCounts(value) {
  return characterMacroClassifiedCounts(value).custom;
}
// What every macro of one evaluation shares: the names {{user}} and {{char}} resolve to, the scoped-block budget
// and the value post-processor.
function characterMacroContext(char, userName, state, options) {
  return {
    char: char,
    state: state,
    userName: String(
      userName || ((typeof getActivePersona === 'function' && getActivePersona(char && char.id)) || {}).name || '用户'
    ),
    charName:
      typeof characterPromptName === 'function'
        ? characterPromptName(char)
        : String((char && char.nickname) || '').trim() ||
          String((char && char.name) || '').trim() ||
          canonicalCharacterName(char),
    budget: { blocks: 0 },
    postProcess: options && typeof options.postProcess === 'function' ? options.postProcess : null,
  };
}
// options.postProcess mirrors ST's env.functions.postProcess: it rewrites each resolved macro value,
// never the text around it (regex ESCAPED mode escapes only what a macro inserted).
function replaceCharacterMacros(value, char, userName, state, options) {
  if (typeof isRisuCharacter === 'function' && isRisuCharacter(char))
    return risuRenderCBSInWorker(
      value,
      char,
      (state && (state.runtimeSession || state.session)) || getActiveSession(char.id),
      {
        state: state,
        userName: userName,
      }
    );
  state = state && typeof state === 'object' ? state : createCharacterMacroState();
  if (typeof state.random !== 'function') state.random = Math.random;
  if (!state.picks || typeof state.picks.get !== 'function') state.picks = new Map();
  characterMacroEnsureStores(state);
  var ctx = characterMacroContext(char, userName, state, options),
    // ST's pre-processors turn the legacy {{time_UTC±N}} and <USER>/<BOT>/<CHAR>/<GROUP> forms into macros.
    text = String(value || '')
      .replace(/\{\{time_(UTC[-+]\d+)\}\}/gi, '{{time::$1}}')
      .replace(/<(char|bot|user|group|charIfNotGroup)>/gi, function (_, name) {
        return name.toLowerCase() === 'user' ? '{{user}}' : '{{char}}';
      });
  ctx.contentHash = characterMacroHash(text);
  // ST post-processors, once everything else is resolved: \{ \} escapes drop their backslash, and a bare
  // {{trim}} removes the newlines around it.
  return evaluateCharacterMacroText(text, ctx, 0)
    .replace(/\\([{}])/g, '$1')
    .replace(/(?:\r?\n)*\{\{\s*trim\s*\}\}(?:\r?\n)*/gi, '');
}
function buildCharacterCorePrompt(char, userName, macroState, worldBookItems, renderedSections) {
  if (!char) return '';
  ensureCharacterIntelligence(char);
  var parts = [],
    positionRows = { before_desc: [], after_desc: [], personality: [], scenario: [] };
  (Array.isArray(worldBookItems) ? worldBookItems : []).forEach(function (item) {
    var position = String((item && item.characterPosition) || '');
    if (positionRows[position] && item && item.content) positionRows[position].push(String(item.content));
  });
  function addWorldBookPosition(position) {
    if (positionRows[position].length) parts.push(positionRows[position].join('\n'));
  }
  var risu = typeof isRisuCharacter === 'function' && isRisuCharacter(char);
  renderedSections = renderedSections && typeof renderedSections === 'object' ? renderedSections : null;
  var desc = renderedSections
    ? String(renderedSections.description || '')
    : promptClean(replaceCharacterMacros(char.description, char, userName, macroState));
  var personality = renderedSections
    ? String(renderedSections.personality || '')
    : promptClean(replaceCharacterMacros(char.personality, char, userName, macroState));
  var scenario = renderedSections
    ? String(renderedSections.scenario || '')
    : promptClean(replaceCharacterMacros(char.scenario, char, userName, macroState));
  addWorldBookPosition('before_desc');
  if (desc) parts.push(desc);
  addWorldBookPosition('after_desc');
  if (personality) {
    parts.push(risu ? 'Description of ' + characterPromptName(char) + ': ' + personality : personality);
    addWorldBookPosition('personality');
  }
  if (scenario) {
    parts.push(risu ? 'Circumstances and context of the dialogue: ' + scenario : scenario);
    addWorldBookPosition('scenario');
  }
  return parts.join(risu ? '\n\n' : '\n');
}
// A character card's system_prompt / post_history_instructions replaces the preset text as in SillyTavern;
// the first {{original}} inserts that text and any later one is empty.
function resolveCardPromptTemplate(original, override) {
  var base = String(original || ''),
    cardText = promptClean(override || '').trim(),
    inserted = false;
  if (!cardText) return base;
  return cardText
    .replace(/\{\{original\}\}/gi, function () {
      if (inserted) return '';
      inserted = true;
      return base;
    })
    .trim();
}
