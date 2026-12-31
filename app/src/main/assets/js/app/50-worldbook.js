// ===== World book normalization and runtime matching =====
function wbHas(v) {
  return v !== undefined && v !== null && v !== '';
}
function wbNumber(v, def) {
  var n = parseInt(v);
  return Number.isFinite(n) ? n : def;
}
function wbClamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}
function normalizeWBSettings(source) {
  source = source || {};
  var has = function (k) {
      return wbHas(source[k]);
    },
    scan = has('scan_depth') ? source.scan_depth : has('scanDepth') ? source.scanDepth : null,
    budget = has('token_budget') ? source.token_budget : has('tokenBudget') ? source.tokenBudget : null,
    recursive = has('recursive_scanning') ? source.recursive_scanning : has('recursive') ? source.recursive : null,
    sensitive = has('case_sensitive') ? source.case_sensitive : has('caseSensitive') ? source.caseSensitive : null;
  return {
    scan_depth: scan != null && wbNumber(scan, 0) > 0 ? wbNumber(scan, 0) : null,
    token_budget: budget != null ? Math.max(0, wbNumber(budget, 0)) : null,
    recursive: recursive != null ? wbBool(recursive, false) : null,
    caseSensitive: sensitive != null ? wbBool(sensitive, false) : null,
    raw: source.settings && typeof source.settings === 'object' ? Object.assign({}, source.settings) : {},
  };
}
function wbBool(v, def) {
  if (v === undefined || v === null) return !!def;
  if (typeof v === 'string') return !/^(false|0|no|off)$/i.test(v.trim());
  return !!v;
}
function wbKeyList(v) {
  if (Array.isArray(v))
    return v
      .map(function (k) {
        return String(k).trim();
      })
      .filter(Boolean);
  if (typeof v === 'string')
    return v
      .split(',')
      .map(function (k) {
        return k.trim();
      })
      .filter(Boolean);
  return [];
}
// Who an entry applies to, as SillyTavern 1.20 stores it: `{type, name, state}` items, or null for everyone. Reads the
// older `{names, tags, isExclude}` object with SillyTavern's own migration, and a plain list of character names.
var WB_FILTER_TYPES = ['character', 'tag', 'persona'],
  WB_FILTER_STATES = ['oneOf', 'required', 'excluded'];
function wbCharacterFilter(filter) {
  var items = [],
    seen = new Set();
  function add(type, name, state) {
    name = String(name == null ? '' : name).trim();
    var key = JSON.stringify([type, name, state]);
    if (!name || !WB_FILTER_TYPES.includes(type) || seen.has(key)) return;
    seen.add(key);
    items.push({ type: type, name: name, state: state });
  }
  if (Array.isArray(filter))
    filter.forEach(function (item) {
      if (!objectRecord(item)) add('character', item, 'oneOf');
      else
        add(
          item.type,
          item.name,
          WB_FILTER_STATES.includes(item.state) ? item.state : item.exclude ? 'excluded' : 'oneOf'
        );
    });
  else if (filter) {
    var names = wbKeyList(filter.names),
      excluded = wbBool(filter.isExclude, false);
    names.forEach(function (name) {
      add('character', name, excluded ? 'excluded' : 'oneOf');
    });
    // Names and tags together had to match both.
    wbKeyList(filter.tags).forEach(function (tag) {
      add('tag', tag, excluded ? 'excluded' : names.length ? 'required' : 'oneOf');
    });
  }
  return items.length ? items : null;
}
function wbCharacterFilterNames(filter, type) {
  return (wbCharacterFilter(filter) || [])
    .filter(function (item) {
      return item.type === type;
    })
    .map(function (item) {
      return item.name;
    })
    .filter(function (name, index, names) {
      return names.indexOf(name) === index;
    });
}
function wbCharacterFilterExcludes(filter) {
  var items = wbCharacterFilter(filter);
  return (
    !!items &&
    items.every(function (item) {
      return item.state === 'excluded';
    })
  );
}
function wbEntryGroupNames(entry) {
  var seen = new Set();
  return String((entry && entry.group) || '')
    .split(/,\s*/)
    .map(function (name) {
      return name.trim();
    })
    .filter(function (name) {
      if (!name || seen.has(name)) return false;
      seen.add(name);
      return true;
    });
}
// SillyTavern numbers entries from uid 0, so 0 is a real identity and is kept as '0'.
function wbEntryIdText(value) {
  if (value === undefined || value === null || value === '' || value === false) return '';
  if (typeof value === 'number' && !Number.isFinite(value)) return '';
  var text = typeof value === 'string' ? value : String(value);
  return text.trim() ? text : '';
}
function normalizeWorldBookCategoryEntryIds(category) {
  var seen = new Set(),
    changed = false;
  (category && Array.isArray(category.entries) ? category.entries : []).forEach(function (entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    var next = wbEntryIdText(entry.id);
    while (!next || seen.has(next)) next = wbEntryIdText(uid());
    seen.add(next);
    if (entry.id !== next) {
      entry.id = next;
      changed = true;
    }
  });
  return changed;
}
// Official SillyTavern world_info_position order; 'before_user' stays a Yeyu-only slot.
var WB_POSITION_BY_INDEX = [
  'before_char',
  'after_char',
  'an_top',
  'an_bottom',
  'at_depth',
  'em_top',
  'em_bottom',
  'outlet',
];
var WB_POSITIONS = WB_POSITION_BY_INDEX.concat(['before_user']);
// SillyTavern DEFAULT_DEPTH: an in-chat entry without a usable depth sits four messages up. The
// default is filled where entries are read and never written back over a stored value.
var WB_DEFAULT_DEPTH = 4;
function wbDepth(value) {
  var depth = wbNumber(value, NaN);
  return Number.isFinite(depth) ? Math.max(0, depth) : WB_DEFAULT_DEPTH;
}
var WB_GENERATION_TRIGGERS = ['normal', 'continue', 'impersonate', 'swipe', 'regenerate', 'quiet'];
function wbGenerationTriggerList(value) {
  var list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [],
    seen = {},
    out = [];
  list.forEach(function (item) {
    var name = String(item == null ? '' : item)
      .trim()
      .toLowerCase();
    if (!name || seen[name] || WB_GENERATION_TRIGGERS.indexOf(name) < 0) return;
    seen[name] = true;
    out.push(name);
  });
  return out;
}
// Yeyu只有 new / continue / auto / regenerate 四种生成入口，其余官方生成类型没有本地来源。
function wbGenerationTypeForMode(mode) {
  var name = String(mode || '')
    .trim()
    .toLowerCase();
  if (name === 'continue' || name === 'auto') return 'continue';
  if (name === 'regenerate') return 'regenerate';
  return 'normal';
}
function wbPosition(v) {
  if (typeof v === 'string') {
    var p = v.trim().toLowerCase();
    if (p === 'in_chat') return 'at_depth';
    if (WB_POSITIONS.includes(p)) return p;
    if (/^before/i.test(p)) return 'before_char';
    if (/^after/i.test(p)) return 'after_char';
  }
  var n = parseInt(v);
  if (Number.isFinite(n)) return WB_POSITION_BY_INDEX[n] || 'after_char';
  return 'after_char';
}
function wbEscapeRegex(value) {
  return String(value || '').replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
}
function wbRegexKey(value) {
  var key = String(value || '').trim();
  return key.charAt(0) === '/' ? key : '';
}
// Same grammar as SillyTavern parseRegexFromString: /pattern/flags, delimiters escaped, JS flags only.
function wbParseRegexPattern(raw) {
  var match = String(raw || '').match(/^\/([\w\W]+?)\/([gimsuy]*)$/);
  if (!match) return { valid: false, reason: '格式应为 /pattern/flags' };
  var pattern = match[1],
    flags = match[2];
  if (pattern.match(/(^|[^\\])\//)) return { valid: false, reason: '正则中的 / 需要写成 \\/' };
  pattern = pattern.replace(/\\\//g, '/');
  try {
    return { valid: true, pattern: pattern, flags: flags, regex: new RegExp(pattern, flags) };
  } catch {
    return { valid: false, reason: '正则语法无效' };
  }
}
function wbParseRegexKey(value) {
  var key = wbRegexKey(value);
  if (!key) return null;
  return wbParseRegexPattern(key);
}
function wbParseRegexValue(value, _caseSens, forceRegex) {
  if (!forceRegex) return wbParseRegexKey(value);
  var raw = String(value || '').trim();
  if (!raw) return { valid: false, reason: '模式不能为空' };
  if (raw.charAt(0) === '/' && /^\/([\w\W]+?)\/([gimsuy]*)$/.test(raw)) return wbParseRegexPattern(raw);
  try {
    return { valid: true, pattern: raw, flags: '', regex: new RegExp(raw) };
  } catch {
    return { valid: false, reason: '正则语法无效' };
  }
}
// Forced-regex mode (every key is a bare pattern and only the first one counts) is kept only for
// entries already stored with Yeyu's own useRegex flag. The card-spec use_regex field is never
// read: SillyTavern writes use_regex:true on every export and ignores it on import, matching each
// key as /pattern/flags or as plain text. Matching, the import audit and localization all ask this.
function wbEntryForcesRegex(e) {
  return !!e && wbHas(e.useRegex) && wbBool(e.useRegex, false);
}
// SillyTavern convertCharacterBook: a numeric extensions.position is the real slot; the top-level
// card-spec position only says before or after the character.
function wbEntryPositionSource(e, ext) {
  var extPosition = ext && ext.position;
  if (typeof extPosition === 'number' || (typeof extPosition === 'string' && /^\s*\d+\s*$/.test(extPosition)))
    return extPosition;
  if (wbHas(e.position)) return e.position;
  // An entry of a SillyTavern world info file, which names its keys `key`, defaults to before the character; a
  // card's own book entry defaults to after it.
  return !wbHas(extPosition) && e.key !== undefined && e.keys === undefined ? 0 : extPosition;
}
// The single judgment for what a world book key matches with. SillyTavern parseRegexFromString
// returns null for anything that is not /pattern/flags, and matchKeys then matches the key as
// ordinary text, so a key that merely starts with "/" is never an error. Only an explicit
// use_regex field has no text fallback, which is the one case that can report an invalid pattern.
function wbKeyMatchPlan(value, caseSens, forceRegex) {
  if (forceRegex) {
    var forced = wbParseRegexValue(value, caseSens, true);
    if (forced && forced.valid) return { mode: 'regex', parsed: forced };
    return { mode: 'invalid', reason: (forced && forced.reason) || '正则格式无效' };
  }
  var parsed = wbParseRegexKey(value);
  if (parsed && parsed.valid) return { mode: 'regex', parsed: parsed };
  return { mode: 'literal' };
}
function wbRegexSafetyForKeys(keys, caseSens, forceRegex) {
  var unsafe = [];
  (keys || []).forEach(function (value) {
    var plan = wbKeyMatchPlan(value, caseSens, forceRegex);
    if (plan.mode === 'invalid') unsafe.push({ key: String(value || ''), reason: plan.reason });
  });
  return { valid: unsafe.length === 0, unsafe: unsafe };
}
function wbRegexGuardSkip(guard, entryId, reason) {
  if (!guard) return;
  guard.skipped[String(entryId || '')] = reason;
}
// Every content decorator SillyTavern knows: how its value parses (undefined rejects the line), the
// parsed field it fills, and the entry field an @@@ fallback row overrides at generation time. A rule
// without an entry field is never a runtime fallback; placement is the position such a fallback forces.
var WB_DECORATOR_RULES = (function () {
  function integer(min) {
    return function (value) {
      var number = Number(value);
      return Number.isInteger(number) && number >= min ? number : undefined;
    };
  }
  function oneOf(names) {
    return function (value) {
      var name = value.toLowerCase();
      return names.includes(name) ? name : undefined;
    };
  }
  function bare(value) {
    return value ? undefined : true;
  }
  function keyList(value) {
    var list = wbKeyList(value);
    return list.length ? list : undefined;
  }
  function text(value) {
    return value || undefined;
  }
  var nonNegativeInteger = integer(0),
    depthRule = { parse: nonNegativeInteger, placement: 'at_depth' };
  return new Map([
    ['depth', Object.assign({ field: 'depth', entryField: 'decoratorDepth' }, depthRule)],
    ['instruct_depth', Object.assign({ field: 'instructDepth', entryField: 'instructDepth' }, depthRule)],
    ['reverse_depth', Object.assign({ field: 'reverseDepth', entryField: 'reverseDepth' }, depthRule)],
    [
      'reverse_instruct_depth',
      Object.assign({ field: 'reverseInstructDepth', entryField: 'reverseInstructDepth' }, depthRule),
    ],
    ['role', { parse: oneOf(['system', 'user', 'assistant']), field: 'role', entryField: 'role' }],
    [
      'position',
      {
        parse: oneOf(['before_desc', 'after_desc', 'personality', 'scenario']),
        field: 'position',
        entryField: 'characterPosition',
        placement: 'character_card',
      },
    ],
    ['scan_depth', { parse: nonNegativeInteger, field: 'scanDepth', entryField: 'scanDepth' }],
    ['instruct_scan_depth', { parse: nonNegativeInteger, field: 'instructScanDepth', entryField: 'instructScanDepth' }],
    ['activate_only_after', { parse: nonNegativeInteger, field: 'activateOnlyAfter', entryField: 'activateOnlyAfter' }],
    ['activate_only_every', { parse: integer(1), field: 'activateOnlyEvery', entryField: 'activateOnlyEvery' }],
    [
      'keep_activate_after_match',
      { parse: bare, field: 'keepActivateAfterMatch', entryField: 'keepActivateAfterMatch' },
    ],
    [
      'dont_activate_after_match',
      { parse: bare, field: 'dontActivateAfterMatch', entryField: 'dontActivateAfterMatch' },
    ],
    [
      'additional_keys',
      { parse: keyList, field: 'additionalKeyGroups', entryField: 'additionalKeyGroups', repeatable: true },
    ],
    ['exclude_keys', { parse: keyList, field: 'excludeKeys', entryField: 'excludeKeys' }],
    ['ignore_on_max_context', { parse: bare, field: 'ignoreOnMaxContext', entryField: 'ignoreOnMaxContext' }],
    ['is_greeting', { parse: nonNegativeInteger, field: 'greetingIndex', entryField: 'greetingIndex' }],
    // SillyTavern records the icon name yet keeps trying the group's fallbacks.
    ['is_user_icon', { parse: text, field: 'userIcon', keepsLooking: true }],
    ['disable_ui_prompt', { parse: oneOf(['post_history_instructions', 'system_prompt']), field: 'disableUiPrompt' }],
    ['activate', { parse: bare, field: 'activate', entryField: 'forceActivate' }],
    ['dont_activate', { parse: bare, field: 'dontActivate', entryField: 'dontActivate' }],
  ]);
})();
function parseWorldBookDecorators(value) {
  var lines = String(value || '')
      .replace(/\r\n?/g, '\n')
      .split('\n'),
    prefix = [],
    groups = [],
    current = null,
    index = 0;
  for (; index < lines.length; index++) {
    var line = lines[index],
      trimmed = line.trim();
    if (!trimmed && !current) {
      prefix.push(line);
      continue;
    }
    var match = trimmed.match(/^(@@@?)([a-z_]+)(?:\s+([\s\S]*))?$/i);
    if (!match) break;
    prefix.push(line);
    var row = {
      name: String(match[2] || '').toLowerCase(),
      value: String(match[3] || '').trim(),
      fallback: match[1] === '@@@',
    };
    if (row.fallback && current) current.push(row);
    else {
      current = [row];
      groups.push(current);
    }
  }
  while (index < lines.length && !lines[index].trim()) index++;
  var out = {
      content: lines.slice(index).join('\n').trim(),
      lines: prefix.filter(function (line) {
        return !!line.trim();
      }),
      depth: null,
      instructDepth: null,
      reverseDepth: null,
      reverseInstructDepth: null,
      role: '',
      position: '',
      positionFallbackRows: [],
      greetingFallbackRows: [],
      scanDepth: null,
      instructScanDepth: null,
      activateOnlyAfter: null,
      activateOnlyEvery: null,
      keepActivateAfterMatch: false,
      dontActivateAfterMatch: false,
      additionalKeyGroups: [],
      excludeKeys: [],
      ignoreOnMaxContext: false,
      greetingIndex: null,
      userIcon: '',
      disableUiPrompt: '',
      activate: false,
      dontActivate: false,
    },
    seen = {};
  function apply(row) {
    var rule = WB_DECORATOR_RULES.get(row.name),
      parsed = rule && rule.parse(row.value);
    if (parsed === undefined) return false;
    if (rule.repeatable) out[rule.field].push(parsed);
    else out[rule.field] = parsed;
    return !rule.keepsLooking;
  }
  function fallbackRows(group) {
    return group.slice(1, 6).map(function (row) {
      return { name: row.name, value: row.value };
    });
  }
  groups.forEach(function (group) {
    if (group[0].name === 'position' && !out.positionFallbackRows.length)
      out.positionFallbackRows = fallbackRows(group);
    if (group[0].name === 'is_greeting' && !out.greetingFallbackRows.length)
      out.greetingFallbackRows = fallbackRows(group);
    for (var candidateIndex = 0; candidateIndex < Math.min(6, group.length); candidateIndex++) {
      var row = group[candidateIndex],
        multiple = row.name === 'additional_keys';
      if (seen[row.name] && !multiple) break;
      if (apply(row)) {
        if (!multiple) seen[row.name] = true;
        break;
      }
    }
  });
  if (out.activate) out.dontActivate = false;
  return out;
}
// Writes parsed decorators into an entry whose other fields are set: a placement decorator wins over the stored
// field, and every field that only decorators fill is replaced.
function applyWorldBookDecorators(entry, decorators) {
  if (decorators.position) entry.position = 'character_card';
  else if (
    [decorators.depth, decorators.instructDepth, decorators.reverseDepth, decorators.reverseInstructDepth].some(
      function (depth) {
        return depth != null;
      }
    )
  )
    entry.position = 'at_depth';
  if (decorators.depth != null) entry.depth = decorators.depth;
  if (decorators.scanDepth != null) entry.scanDepth = decorators.scanDepth;
  if (decorators.role) entry.role = decorators.role;
  return Object.assign(entry, {
    decoratorDepth: decorators.depth,
    instructDepth: decorators.instructDepth,
    reverseDepth: decorators.reverseDepth,
    reverseInstructDepth: decorators.reverseInstructDepth,
    characterPosition: decorators.position,
    characterPositionFallbacks: decorators.positionFallbackRows,
    instructScanDepth: decorators.instructScanDepth,
    activateOnlyAfter: decorators.activateOnlyAfter,
    activateOnlyEvery: decorators.activateOnlyEvery,
    keepActivateAfterMatch: decorators.keepActivateAfterMatch,
    dontActivateAfterMatch: decorators.dontActivateAfterMatch,
    additionalKeyGroups: decorators.additionalKeyGroups,
    excludeKeys: decorators.excludeKeys,
    ignoreOnMaxContext: decorators.ignoreOnMaxContext,
    greetingIndex: decorators.greetingIndex,
    greetingFallbacks: decorators.greetingFallbackRows,
    userIconDecorator: decorators.userIcon,
    disableUiPrompt: decorators.disableUiPrompt,
    forceActivate: decorators.activate,
    dontActivate: decorators.dontActivate,
    decoratorLines: decorators.lines,
  });
}
// Resolves an entry's @@@ fallback rows for what this generation lacks: a character card section the
// prompt has no slot for, or a greeting when the chat did not open on one. The first row that applies
// wins; a greeting row never applies without an active greeting.
// environment: { positionSupported(position) -> boolean, hasGreeting: boolean }
function wbResolveDecoratorFallbacks(entry, environment) {
  function fallbackEntry(base, row) {
    var rule = WB_DECORATOR_RULES.get(String((row && row.name) || '')),
      value = rule && rule.entryField ? rule.parse(String((row && row.value) || '')) : undefined;
    if (value === undefined || (rule.placement === 'character_card' && !environment.positionSupported(value)))
      return null;
    var next = Object.assign({}, base);
    if (rule.placement) next.position = rule.placement;
    next[rule.entryField] = rule.repeatable ? (next[rule.entryField] || []).concat([value]) : value;
    return next;
  }
  function firstFallback(base, rows) {
    for (var index = 0; index < rows.length; index++) {
      var row = rows[index],
        resolved = fallbackEntry(base, row);
      if (resolved && !(row.name === 'is_greeting' && !environment.hasGreeting)) return resolved;
    }
    return base;
  }
  var next = entry,
    primary = String((next && next.characterPosition) || '');
  if (primary && !environment.positionSupported(primary))
    next = firstFallback(
      Object.assign({}, next, {
        position: wbPosition(next.sourcePosition),
        characterPosition: '',
        characterPositionFallbacks: [],
      }),
      Array.isArray(next.characterPositionFallbacks) ? next.characterPositionFallbacks : []
    );
  if (next.greetingIndex != null && !environment.hasGreeting)
    next = firstFallback(
      Object.assign({}, next, { greetingIndex: null, greetingFallbacks: [] }),
      Array.isArray(next.greetingFallbacks) ? next.greetingFallbacks : []
    );
  return next;
}
function wbConstantFlag(e) {
  e = e || {};
  return wbBool(wbHas(e.constant) ? e.constant : wbHas(e.always_active) ? e.always_active : e.alwaysActive, false);
}
function wbFirstNonEmptyKeyList(values) {
  for (var i = 0; i < values.length; i++) {
    var list = wbKeyList(values[i]);
    if (list.length) return list;
  }
  return [];
}
// Where an entry's trigger words and their Chinese aliases may live, in the order every reader
// accepts them: normalization here, and import localization before an entry is normalized.
function wbEntryTriggerKeys(e, secondary) {
  e = e || {};
  return wbFirstNonEmptyKeyList(
    secondary
      ? [e.secondary_keys, e.secondary, e.keysecondary, e.secondaryKeys, e.filters]
      : [e.keys, e.key, e.keywords, e.primary_keys]
  );
}
// Whether the secondary keys take part in matching, and how their hits combine.
function wbEntrySelective(e) {
  return wbBool(wbHas(e.selective) ? e.selective : wbEntryTriggerKeys(e, true).length > 0, false);
}
function wbEntrySelectiveLogic(e) {
  var ext = e.extensions && typeof e.extensions === 'object' ? e.extensions : {};
  return [e.selectiveLogic, e.selective_logic].find(wbHas) ?? ext.selectiveLogic;
}
function wbEntryTriggerAliases(e, secondary) {
  e = e || {};
  var ext = e.extensions && typeof e.extensions === 'object' ? e.extensions : {},
    yeyuExt = ext.yeyu && typeof ext.yeyu === 'object' && !Array.isArray(ext.yeyu) ? ext.yeyu : {},
    sources = [e, ext, yeyuExt],
    listKeys = secondary ? ['secondaryKeyAliases', 'secondary_key_aliases'] : ['keyAliases', 'key_aliases'],
    mapKeys = secondary ? ['secondaryKeyAliasMap', 'secondary_key_alias_map'] : ['keyAliasMap', 'key_alias_map'],
    lists = [],
    map = null;
  sources.forEach(function (source) {
    listKeys.forEach(function (key) {
      lists.push(source[key]);
    });
    mapKeys.forEach(function (key) {
      if (!map && source[key]) map = source[key];
    });
  });
  return { aliases: wbFirstNonEmptyKeyList(lists), map: map || {} };
}
var normalizeWBEntry = (function () {
  // Where SillyTavern world info, card V2 character_book and older Yeyu exports keep each field, in
  // the priority order they agree on; "ext." reads the entry's extensions.
  var SOURCES = {
    name: ['name', 'title'],
    localizedName: ['localizedName', 'localized_name'],
    content: ['content', 'text', 'value', 'entry', 'prompt'],
    fromChar: ['_fromChar'],
    localizationStatus: ['localizationStatus', 'localization_status'],
    order: ['order', 'insertion_order', 'priority'],
    insertionOrder: ['insertion_order', 'order', 'priority'],
    depth: ['depth', 'insertion_depth', 'ext.depth'],
    scanDepth: ['scanDepth', 'scan_depth', 'ext.scanDepth', 'ext.scan_depth'],
    probability: ['probability', 'chance', 'ext.probability'],
    caseSensitive: ['case_sensitive', 'caseSensitive', 'ext.case_sensitive'],
    excludeRecursion: ['excludeRecursion', 'exclude_recursion', 'ext.exclude_recursion'],
    characterFilterNames: ['characterFilterNames', 'character_filter_names', 'ext.character_filter_names'],
    characterFilterTags: ['characterFilterTags', 'character_filter_tags', 'ext.character_filter_tags'],
    characterFilterExclude: ['characterFilterExclude', 'character_filter_exclude', 'ext.character_filter_exclude'],
    triggers: ['triggers', 'ext.triggers'],
    ignoreBudget: ['ignoreBudget', 'ignore_budget', 'ext.ignore_budget', 'ext.ignoreBudget'],
    matchPersonaDescription: ['matchPersonaDescription', 'match_persona_description', 'ext.match_persona_description'],
    matchCharacterDescription: [
      'matchCharacterDescription',
      'match_character_description',
      'ext.match_character_description',
    ],
    matchCharacterPersonality: [
      'matchCharacterPersonality',
      'match_character_personality',
      'ext.match_character_personality',
    ],
    matchCharacterDepthPrompt: [
      'matchCharacterDepthPrompt',
      'match_character_depth_prompt',
      'ext.match_character_depth_prompt',
    ],
    matchScenario: ['matchScenario', 'match_scenario', 'ext.match_scenario'],
    matchCreatorNotes: ['matchCreatorNotes', 'match_creator_notes', 'ext.match_creator_notes'],
    useGroupScoring: ['useGroupScoring', 'use_group_scoring', 'ext.use_group_scoring'],
    outletName: ['outletName', 'outlet_name', 'ext.outlet_name'],
    automationId: ['automationId', 'automation_id', 'ext.automation_id'],
    sticky: ['sticky', 'sticky_depth', 'ext.sticky'],
    cooldown: ['cooldown', 'cooldown_turns', 'ext.cooldown'],
    delay: ['delay', 'ext.delay'],
    delayUntilRecursion: ['delayUntilRecursion', 'delay_until_recursion', 'ext.delay_until_recursion'],
    preventRecursion: ['preventRecursion', 'prevent_recursion', 'ext.prevent_recursion'],
    matchWholeWords: ['matchWholeWords', 'match_whole_words', 'ext.match_whole_words', 'ext.matchWholeWords'],
    groupOverride: ['group_override', 'groupOverride', 'ext.group_override'],
    groupWeight: ['group_weight', 'groupWeight', 'ext.group_weight'],
    vectorized: ['vectorized', 'ext.vectorized'],
  };
  function sourceReader(e) {
    var ext = e.extensions && typeof e.extensions === 'object' ? e.extensions : {};
    function at(path) {
      return path.indexOf('ext.') === 0 ? ext[path.slice(4)] : e[path];
    }
    // The first source whose value passes accept, read in order and no further.
    function find(name, accept) {
      var paths = SOURCES[name];
      for (var i = 0; i < paths.length; i++) {
        var value = at(paths[i]);
        if (accept(value)) return value;
      }
      return undefined;
    }
    function first(name) {
      return find(name, wbHas);
    }
    return {
      ext: ext,
      // The first stored value, or undefined when no source holds one.
      first: first,
      // Like first, but with nothing stored it keeps the last source's own empty value, the way
      // SillyTavern's a ? a : b ? b : c chains read it ('' then counts as true for a flag).
      orLast: function (name) {
        var paths = SOURCES[name],
          found = first(name);
        return found === undefined ? at(paths[paths.length - 1]) : found;
      },
      flag: function (name) {
        return wbBool(first(name), false);
      },
      // A flag that stays null when unset, so the world book setting decides.
      optionalFlag: function (name) {
        var value = first(name);
        return value === undefined ? null : wbBool(value, false);
      },
      // Display text where any falsy value counts as missing.
      text: function (name) {
        return (
          find(name, function (value) {
            return !!value;
          }) || ''
        );
      },
    };
  }
  function triggerKeySet(e, secondary) {
    var aliasSource = wbEntryTriggerAliases(e, secondary),
      rawMap = aliasSource.map,
      aliasMap = Object.create(null);
    if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap))
      Object.keys(rawMap).forEach(function (key) {
        var aliases = wbKeyList(rawMap[key]);
        if (aliases.length) aliasMap[String(key)] = aliases;
      });
    return { keys: wbEntryTriggerKeys(e, secondary), aliases: aliasSource.aliases, aliasMap: aliasMap };
  }
  function characterFilter(e, read) {
    var ext = read.ext,
      stored = e.characterFilter || e.character_filter || ext.character_filter || ext.characterFilter || null,
      legacy = Array.isArray(stored) ? { names: [], tags: [] } : stored || {},
      flat = wbCharacterFilter({
        names: wbKeyList(legacy.names).concat(wbKeyList(read.first('characterFilterNames'))),
        tags: wbKeyList(legacy.tags).concat(wbKeyList(read.first('characterFilterTags'))),
        isExclude: wbHas(legacy.isExclude) ? legacy.isExclude : read.first('characterFilterExclude'),
      });
    return wbCharacterFilter((Array.isArray(stored) ? stored : []).concat(flat || []));
  }
  // The role an in-chat entry speaks as; a @@role decorator wins over the stored field.
  function insertionRole(e, ext) {
    var role = String(wbHas(e.role) ? e.role : ext.role || '').toLowerCase();
    return role === 'user' || role === '1' ? 'user' : role === 'assistant' || role === '2' ? 'assistant' : 'system';
  }
  return function normalizeWBEntry(e) {
    e = e || {};
    var read = sourceReader(e),
      ext = read.ext,
      primary = triggerKeySet(e, false),
      secondary = triggerKeySet(e, true),
      useProbability = e.useProbability !== false && e.use_probability !== false && ext.useProbability !== false,
      probability = useProbability ? wbClamp(wbNumber(read.first('probability'), 100), 0, 100) : 100,
      comment = e.comment != null ? String(e.comment) : e.notes != null ? String(e.notes) : '',
      decorators = parseWorldBookDecorators(read.text('content')),
      constant = wbConstantFlag(e),
      // A fresh id is drawn only after the conversions that can reject the entry, as it always was.
      id = wbEntryIdText(e.id) || wbEntryIdText(e.uid) || uid(),
      scanDepth = read.first('scanDepth'),
      entry = {
        id: id,
        name: read.text('name'),
        localizedName: read.text('localizedName'),
        keys: primary.keys,
        keyAliases: primary.aliases,
        keyAliasMap: primary.aliasMap,
        content: decorators.content,
        comment: comment,
        enabled: e.enabled !== false && e.disable !== true && e.disabled !== true && e.active !== false,
        constant: constant,
        selective: wbEntrySelective(e),
        secondary_keys: secondary.keys,
        secondaryKeyAliases: secondary.aliases,
        secondaryKeyAliasMap: secondary.aliasMap,
        position: wbPosition(wbEntryPositionSource(e, ext)),
        order: wbNumber(read.first('order'), 100),
        depth: wbDepth(read.first('depth')),
        scanDepth: scanDepth === undefined ? null : Math.max(0, wbNumber(scanDepth, 0)),
        probability: probability,
        useProbability: useProbability,
        selectiveLogic: wbEntrySelectiveLogic(e),
        excludeRecursion: wbBool(read.orLast('excludeRecursion'), false),
        caseSensitive: read.optionalFlag('caseSensitive'),
        characterFilter: characterFilter(e, read),
        // Official generation-type filter. Non generation-type values are dropped from the
        // filter but stay untouched in extensions and _raw, matching the official arrayFilter.
        triggers: wbGenerationTriggerList(read.first('triggers')),
        ignoreBudget: read.flag('ignoreBudget'),
        matchPersonaDescription: read.flag('matchPersonaDescription'),
        matchCharacterDescription: read.flag('matchCharacterDescription'),
        matchCharacterPersonality: read.flag('matchCharacterPersonality'),
        matchCharacterDepthPrompt: read.flag('matchCharacterDepthPrompt'),
        matchScenario: read.flag('matchScenario'),
        matchCreatorNotes: read.flag('matchCreatorNotes'),
        useGroupScoring: read.optionalFlag('useGroupScoring'),
        outletName: String(read.first('outletName') || '').trim(),
        automationId: String(read.first('automationId') || '').trim(),
        addMemo: wbBool(e.addMemo, false),
        insertionOrder: wbNumber(read.first('insertionOrder'), 100),
        sticky: Math.max(0, wbNumber(read.first('sticky'), 0)),
        cooldown: Math.max(0, wbNumber(read.first('cooldown'), 0)),
        delay: Math.max(0, wbNumber(read.first('delay'), 0)),
        delayUntilRecursion: read.orLast('delayUntilRecursion'),
        preventRecursion: wbBool(read.orLast('preventRecursion'), false),
        matchWholeWords: read.optionalFlag('matchWholeWords'),
        group: String(wbHas(e.group) ? e.group : ext.group || '').trim(),
        groupOverride: wbBool(read.orLast('groupOverride'), false),
        groupWeight: Math.max(1, wbNumber(read.first('groupWeight'), 100)),
        role: insertionRole(e, ext),
        useRegex: wbEntryForcesRegex(e),
        // Trigger strategy is a three-way choice: constant, keyword or vector. Data that
        // carries both flags keeps the constant meaning, so the entry never stops being
        // delivered when embedding retrieval is unavailable.
        vectorized: !constant && wbBool(read.orLast('vectorized'), false),
        sourcePosition: wbEntryPositionSource(e, ext),
        extensions: ext,
        _fromChar: read.text('fromChar'),
        _raw: e._raw || e,
        localizationStatus: read.text('localizationStatus'),
      };
    return applyWorldBookDecorators(entry, decorators);
  };
})();
// Official world info settings with SillyTavern defaults.
var WB_INSERTION_STRATEGIES = ['evenly', 'character_first', 'global_first'];
function worldBookSettings() {
  var wb = (typeof D !== 'undefined' && D && D.worldBook) || {},
    strategy = String(wb.insertion_strategy || '')
      .trim()
      .toLowerCase();
  return {
    scanDepth: Math.max(0, wbNumber(wb.scan_depth, 20)),
    // 比例与固定上限都以 0 表示不限，默认不给世界书设上限。
    budgetPercent: wbClamp(wbNumber(wb.budget_percent, 0), 0, 100),
    budgetCap: Math.max(0, wbNumber(wb.token_budget, 0)),
    includeNames: wb.include_names !== false,
    recursive: wb.recursive === true,
    caseSensitive: wb.case_sensitive === true,
    matchWholeWords: wb.match_whole_words === true,
    useGroupScoring: wb.use_group_scoring === true,
    minActivations: Math.max(0, wbNumber(wb.min_activations, 0)),
    minActivationsDepthMax: Math.max(0, wbNumber(wb.min_activations_depth_max, 0)),
    maxRecursionSteps: Math.max(0, wbNumber(wb.max_recursion_steps, 0)),
    insertionStrategy: WB_INSERTION_STRATEGIES.includes(strategy) ? strategy : 'character_first',
    vectorEnabled: wb.vector_enabled !== false,
    vectorQueryMessages: Math.max(1, wbNumber(wb.vector_query_messages, 6)),
    vectorMaxEntries: Math.max(1, wbNumber(wb.vector_max_entries, 5)),
    vectorScoreThreshold: (function () {
      var value = wbHas(wb.vector_score_threshold) ? Number(wb.vector_score_threshold) : NaN;
      return wbClamp(Number.isFinite(value) ? value : 0.25, 0, 1);
    })(),
  };
}
function wbCategoryScope(cat) {
  return Array.isArray(cat && cat.boundCharIds) && cat.boundCharIds.map(String).filter(Boolean).length
    ? 'character'
    : 'global';
}
// The name of the character's main book. A card names it as its own file does, and imports up to 1.2.0 kept
// that name even when another character's card book already held it. Such a pointer means the
// character's own book, as long as exactly one of its books in use has that name in the card file; a
// book the user bound to the character, and every other case, keeps the pointer as stored.
function characterPrimaryBookName(char) {
  var pointer = String((char && char.extensions && char.extensions.world) || ''),
    categories = (D.worldBook && D.worldBook.categories) || [],
    id = String((char && char.id) || ''),
    named =
      pointer &&
      categories.find(function (cat) {
        return cat && String(cat.name || '') === pointer;
      });
  if (!named || named.sourceType !== 'character_card') return pointer;
  var bound = worldBookCategoryBoundCharIds(named),
    owner = String(named.ownerCharId || (bound.length === 1 ? bound[0] : ''));
  if (!owner || owner === id || bound.includes(id)) return pointer;
  var globalIds = D.worldBook.globalCategoryIds || [],
    own = replacedCharacterBooks(D.worldBook, char).filter(function (cat) {
      return (
        (worldBookCategoryBoundCharIds(cat).includes(id) || globalIds.includes(cat.id)) &&
        characterBookRawName(cat, char) === pointer
      );
    });
  return own.length === 1 ? String(own[0].name || '') : pointer;
}
// The categories in effect for a character, each with the lore list it joins in SillyTavern
// getSortedEntries: a book in the global selection is global; otherwise the chat book, then the
// persona book, then the character's bound or primary books.
function effectiveWBCategorySources(charId) {
  var id = String(charId || ''),
    globalIds = new Set(D.worldBook.globalCategoryIds || []),
    char = typeof getChar === 'function' ? getChar() : null;
  if (String((char && char.id) || '') !== id) char = null;
  var primary = characterPrimaryBookName(char),
    box = D.chats && D.chats[id],
    session =
      box && Array.isArray(box.sessions)
        ? box.sessions.find(function (row) {
            return String((row && row.id) || '') === String(box.activeSid || '');
          }) || box.sessions[0]
        : null,
    chatBook = String((session && session.tavernHelperChatLorebook) || ''),
    persona = typeof getActivePersona === 'function' ? getActivePersona(id) : null,
    personaBook = String((persona && persona.lorebook) || '');
  var rows = [];
  (D.worldBook.categories || []).forEach(function (cat) {
    var bound = Array.isArray(cat && cat.boundCharIds) ? cat.boundCharIds.map(String).filter(Boolean) : [],
      name = String((cat && cat.name) || ''),
      scope = globalIds.has(cat.id)
        ? 'global'
        : chatBook && name === chatBook
          ? 'chat'
          : personaBook && name === personaBook
            ? 'persona'
            : bound.includes(id) || (primary && name === primary)
              ? 'character'
              : '';
    if (scope) rows.push({ category: cat, scope: scope });
  });
  return rows;
}
function getEffectiveWBCategories(charId) {
  return effectiveWBCategorySources(charId).map(function (row) {
    return row.category;
  });
}
// Fills official defaults for entries saved before a field existed. Never re-parses
// decorators and never rewrites stored content.
function wbRuntimeEntry(entry, cat, scope) {
  var e = Object.assign({}, entry);
  e._catId = cat.id;
  e._catName = cat.name;
  e._catSettings = cat.settings || null;
  e._catScope = scope || wbCategoryScope(cat);
  e.position = wbPosition(wbHas(e.position) ? e.position : 'after_char');
  e.triggers = wbGenerationTriggerList(e.triggers);
  e.constant = e.constant === true;
  e.vectorized = !e.constant && e.vectorized === true;
  e.ignoreBudget = e.ignoreBudget === true;
  e.matchPersonaDescription = e.matchPersonaDescription === true;
  e.matchCharacterDescription = e.matchCharacterDescription === true;
  e.matchCharacterPersonality = e.matchCharacterPersonality === true;
  e.matchCharacterDepthPrompt = e.matchCharacterDepthPrompt === true;
  e.matchScenario = e.matchScenario === true;
  e.matchCreatorNotes = e.matchCreatorNotes === true;
  e.useGroupScoring = e.useGroupScoring == null ? null : e.useGroupScoring === true;
  e.matchWholeWords = e.matchWholeWords == null ? null : e.matchWholeWords === true;
  e.outletName = String(e.outletName || '').trim();
  e.automationId = String(e.automationId || '').trim();
  e.groupWeight = Math.max(1, wbNumber(e.groupWeight, 100));
  e.characterFilter = wbCharacterFilter(e.characterFilter);
  // Snapshot the source identity before vector and prompt environment overrides.
  if (wbEntryHasTimedEffect(e)) e.__wbHash = wbEntryHash(e);
  return e;
}
function getAllWBEntries(charId) {
  var entries = [];
  var vectorsEnabled = worldBookSettings().vectorEnabled;
  effectiveWBCategorySources(charId).forEach(function (row) {
    (row.category.entries || []).forEach(function (e) {
      var runtimeEntry = wbRuntimeEntry(e, row.category, row.scope);
      if (!vectorsEnabled) runtimeEntry.vectorized = false;
      entries.push(runtimeEntry);
    });
  });
  return entries;
}
function wbActivationStatus(entry) {
  var reason = entry && entry.__wbReason;
  return reason === 'sticky'
    ? 'sticky'
    : reason === 'recursive'
      ? 'recursive'
      : reason === 'vector'
        ? 'vector-hit'
        : 'activated';
}
function wbEntryRuntimeKey(entry) {
  return JSON.stringify([String((entry && entry._catId) || ''), String((entry && entry.id) || '')]);
}
// Entries a script asked to activate through the WORLDINFO_FORCE_ACTIVATE event, by runtime key: the text the
// script gave it instead of the stored one, or null. They count for the next request sent and are then forgotten.
var _wbForcedByScript = new Map();
function worldBookForceActivate(entries) {
  Array.from(entries || []).forEach(function (wanted) {
    var category = wanted && hostWriteWorldbookCategory(wanted.world, false),
      row =
        category &&
        cardFrontendWorldbookRows(category).find(function (item) {
          return String(item.uid) === String(wanted.uid);
        });
    if (row)
      _wbForcedByScript.set(
        wbEntryRuntimeKey(row.entry),
        typeof wanted.content === 'string' && ![row.entry.content, row.stored.content].includes(wanted.content)
          ? wanted.content
          : null
      );
  });
}
function worldBookForgetForced() {
  _wbForcedByScript.clear();
}
// One generation attempt draws from one freshly seeded generator. The send scope belongs in
// the identity because session, message count and generation mode are all identical across
// consecutive regenerations of the same message: without it the second and third "regenerate"
// would replay the first one's seed instead of drawing again. Inside one attempt the scope
// holds still, so the dry run, the Worker top-up pass and the committed build share one roll.
var _wbRoundRandomBySession = typeof WeakMap === 'function' ? new WeakMap() : null;
function wbSeededRandom(seed) {
  var state = seed >>> 0 || 1;
  return function () {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}
function worldBookRoundRandom(session, identity) {
  var key =
    String(identity || '') + '|' + (typeof regexScriptScopeId === 'function' ? regexScriptScopeId(null, 'send') : '');
  if (!session || !_wbRoundRandomBySession) return wbSeededRandom(Math.floor(Math.random() * 4294967295));
  var row = _wbRoundRandomBySession.get(session);
  if (!row || row.identity !== key) {
    row = { identity: key, seed: Math.floor(Math.random() * 4294967295) };
    _wbRoundRandomBySession.set(session, row);
  }
  return wbSeededRandom(row.seed);
}
function wbHash32(value) {
  var text = String(value || ''),
    hash = 2166136261;
  for (var index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
// Timed-effect identity. Any stored field change invalidates the effect, matching the way
// SillyTavern hashes the whole entry; runtime-only underscore fields stay out of it. Only entries
// with a sticky, cooldown or delay, or an after-match decorator, own a record, so only they carry the hash.
function wbEntryHasTimedEffect(entry) {
  return (
    !!entry &&
    (entry.keepActivateAfterMatch === true ||
      entry.dontActivateAfterMatch === true ||
      ['sticky', 'cooldown', 'delay'].some(function (type) {
        return wbNumber(entry[type], 0) > 0;
      }))
  );
}
function wbEntryHash(entry) {
  var copy = {};
  Object.keys(entry || {}).forEach(function (key) {
    if (key.charAt(0) !== '_') copy[key] = entry[key];
  });
  return wbHash32(JSON.stringify(copy));
}
function worldBookTimedEffectTarget(file, uid) {
  var wanted = String(file == null ? '' : file),
    category = ((D && D.worldBook && D.worldBook.categories) || []).find(function (row) {
      return row && String(row.name || '') === wanted;
    });
  if (!category) return null;
  var row = cardFrontendWorldbookRows(category).find(function (row) {
    return String(row.uid) === String(uid);
  });
  if (!row) return null;
  var entry = row.entry;
  return {
    category: category,
    entry: entry,
    key: wbEntryRuntimeKey(entry),
    hash: entry.__wbHash,
  };
}
// SillyTavern counts the chat it sends: hidden messages stay out of timed effects, /sys lines count.
function worldBookTimedEffectMessageCount(session) {
  return ((session && session.msgs) || []).filter(promptHistoryMessage).length;
}
function worldBookTimedEffectMetadata(file, uid, effect, session) {
  var type = String(effect || '')
      .trim()
      .toLowerCase(),
    target = worldBookTimedEffectTarget(file, uid),
    runtime = session && session.worldBookRuntime,
    count = worldBookTimedEffectMessageCount(session);
  if (!target || !['sticky', 'cooldown', 'delay'].includes(type)) return null;
  if (type === 'delay') {
    var duration = Math.max(0, Number(target.entry.delay) || 0);
    return duration > count ? { hash: target.hash, start: 0, end: duration, protected: true } : null;
  }
  var row = runtime && runtime[type] && runtime[type][target.key];
  return row && String(row.hash) === String(target.hash) ? row : null;
}
async function worldBookSetTimedEffect(file, uid, effect, state, session) {
  var type = String(effect || '')
      .trim()
      .toLowerCase(),
    target = worldBookTimedEffectTarget(file, uid);
  if (!target || !session || !['sticky', 'cooldown'].includes(type)) return false;
  var duration = Math.max(0, Number(target.entry[type]) || 0);
  if (!duration) return false;
  var before = session.worldBookRuntime ? JSON.parse(JSON.stringify(session.worldBookRuntime)) : null,
    runtime = session.worldBookRuntime || (session.worldBookRuntime = {}),
    count = worldBookTimedEffectMessageCount(session);
  ['sticky', 'cooldown', 'matched'].forEach(function (name) {
    if (!runtime[name] || typeof runtime[name] !== 'object' || Array.isArray(runtime[name])) runtime[name] = {};
  });
  delete runtime[type][target.key];
  if (state)
    runtime[type][target.key] = {
      hash: target.hash,
      start: count,
      end: count + duration,
      protected: false,
    };
  try {
    if (typeof saveData === 'function') await saveData('sessions', { urgent: true });
  } catch (error) {
    if (before) session.worldBookRuntime = before;
    else delete session.worldBookRuntime;
    throw error;
  }
  return true;
}
// The character's tag list, or null when there is no tag data to filter by (SillyTavern skips the
// tag filter when the character has no tag map entry).
function worldBookCharacterTags(charId) {
  var char = (typeof D !== 'undefined' && D && Array.isArray(D.characters) ? D.characters : []).find(function (row) {
      return row && String(row.id) === String(charId);
    }),
    tags = char && [char.tags, char.tagList, char.data && char.data.tags].find(wbHas);
  return wbKeyList(tags);
}
// Shared scan window: depth slicing, message boundary, extra sources, injections and the
// recursion buffer, following the official WorldInfoBuffer.
function wbScanBuffer(messages, globalScanData, settings) {
  var depthBuffer = (Array.isArray(messages) ? messages : [])
      .map(function (text) {
        return String(text || '').trim();
      })
      .reverse(),
    recurse = [],
    inject = [],
    skew = 0,
    MATCHER = String.fromCharCode(1),
    JOINER = '\n' + String.fromCharCode(1),
    MAX_SCAN_DEPTH = 1000,
    // Extra scan sources an entry opts into: [entry flag, globalScanData field], in SillyTavern's order.
    GLOBAL_SOURCES = [
      ['matchPersonaDescription', 'personaDescription'],
      ['matchCharacterDescription', 'characterDescription'],
      ['matchCharacterPersonality', 'characterPersonality'],
      ['matchCharacterDepthPrompt', 'characterDepthPrompt'],
      ['matchScenario', 'scenario'],
      ['matchCreatorNotes', 'creatorNotes'],
    ];
  return {
    messageCount: depthBuffer.length,
    addRecurse: function (text) {
      recurse.push(text);
    },
    addInject: function (text) {
      inject.push(text);
    },
    hasRecurse: function () {
      return recurse.length > 0;
    },
    advanceScan: function () {
      skew++;
    },
    getDepth: function () {
      return settings.scanDepth + skew;
    },
    get: function (entry, scanState) {
      var catDepth =
          entry && entry._catSettings && entry._catSettings.scan_depth != null
            ? Number(entry._catSettings.scan_depth)
            : null,
        depth =
          entry && entry.scanDepth != null
            ? Number(entry.scanDepth)
            : catDepth > 0
              ? catDepth + skew
              : settings.scanDepth + skew;
      if (!(depth > 0)) return '';
      if (depth > MAX_SCAN_DEPTH) depth = MAX_SCAN_DEPTH;
      var result = MATCHER + depthBuffer.slice(0, depth).join(JOINER);
      GLOBAL_SOURCES.forEach(function (source) {
        if (entry[source[0]] && globalScanData[source[1]]) result += JOINER + globalScanData[source[1]];
      });
      if (inject.length) result += JOINER + inject.join(JOINER);
      if (recurse.length && scanState !== 3) result += JOINER + recurse.join(JOINER);
      return result;
    },
  };
}
// ---- Terminable regex-key oracle -------------------------------------------------
// Regex keys run in the existing terminable card-script regex Worker. The synchronous
// resolver only reads answers that are already computed; misses are filled by
// prepareWorldBookRegexKeys before the committed build, so a pathological pattern spins the
// Worker rather than the WebView, and stopping generation terminates it.
var _wbRegexKeyResults = new Map(),
  _wbRegexKeyMisses = new Map(),
  _wbRegexKeyErrors = new Map();
function wbRegexKeyCacheKey(pattern, flags, text) {
  return JSON.stringify([pattern, flags, text]);
}
function resetWorldBookRegexKeyScope() {
  _wbRegexKeyResults.clear();
  _wbRegexKeyMisses.clear();
  _wbRegexKeyErrors.clear();
}
function worldBookRegexKeyMisses() {
  var rows = Array.from(_wbRegexKeyMisses.values());
  _wbRegexKeyMisses.clear();
  return rows;
}
function wbRegexKeyLookup(parsed, text, regexGuard, entryId) {
  var cacheKey = wbRegexKeyCacheKey(parsed.pattern, parsed.flags, text);
  if (_wbRegexKeyErrors.has(cacheKey)) {
    wbRegexGuardSkip(regexGuard, entryId, _wbRegexKeyErrors.get(cacheKey));
    return false;
  }
  if (_wbRegexKeyResults.has(cacheKey)) return _wbRegexKeyResults.get(cacheKey) === true;
  _wbRegexKeyMisses.set(cacheKey, { cacheKey: cacheKey, pattern: parsed.pattern, flags: parsed.flags, input: text });
  wbRegexGuardSkip(regexGuard, entryId, '正则关键词还没有算完，本轮按未命中处理');
  return false;
}
var prepareWorldBookRegexKeys = (function () {
  function abortError() {
    var error = new Error('已取消');
    error.name = 'AbortError';
    return error;
  }
  function throwIfAborted(signal) {
    if (signal && signal.aborted) throw abortError();
  }
  // Records a failed row and says whether the remaining rows must stop. These rows run one at a time,
  // so the queue never holds more than this call and every row would pay its own RPC budget. A
  // Worker-level fault is the environment, not this pattern: the remaining rows would only buy the same
  // answer M budgets later, so they are recorded unanswered here and the loop stops. A regex-level
  // fault belongs to this pattern alone and leaves the rest of the rows to run. Either way the send
  // continues with these keys treated as misses.
  function recordFailure(rows, index, row, error) {
    var note = '正则关键词已被停止或执行失败：' + String((error && error.message) || error);
    _wbRegexKeyErrors.set(row.cacheKey, note);
    if (!error || error.cardScriptCode !== 'worker') return false;
    for (var rest = index + 1; rest < rows.length; rest++) _wbRegexKeyErrors.set(rows[rest].cacheKey, note);
    return true;
  }
  return async function prepareWorldBookRegexKeys(char, rows, options) {
    if (!Array.isArray(rows) || !rows.length) return 0;
    // Without the Worker there is no way to answer a regex key. Returning here would leave the
    // caller rediscovering the same misses forever, so fail the generation with a readable cause.
    if (
      typeof callScriptWorker !== 'function' ||
      typeof scriptWorkerHandle !== 'function' ||
      typeof cardRegexWorkerName !== 'function'
    )
      throw new Error('当前环境无法安全运行正则关键词，本次生成已停止');
    options = options || {};
    var signal = options.signal || (options.controller && options.controller.signal) || null,
      workerName = cardRegexWorkerName(char),
      handle = scriptWorkerHandle(workerName),
      done = 0,
      onAbort = function () {
        if (typeof terminateScriptWorker === 'function') terminateScriptWorker(workerName);
      };
    throwIfAborted(signal);
    if (signal && typeof signal.addEventListener === 'function')
      signal.addEventListener('abort', onAbort, { once: true });
    try {
      for (var index = 0; index < rows.length; index++) {
        throwIfAborted(signal);
        var row = rows[index];
        try {
          var value = await callScriptWorker(handle, {
            type: 'regexTest',
            pattern: String(row.pattern),
            flags: String(row.flags || ''),
            input: String(row.input || ''),
          });
          throwIfAborted(signal);
          _wbRegexKeyResults.set(row.cacheKey, value === true);
          done++;
        } catch (error) {
          throwIfAborted(signal);
          if (recordFailure(rows, index, row, error)) break;
        }
      }
      return done;
    } finally {
      if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onAbort);
    }
  };
})();
// ---- Official key matching -------------------------------------------------------
// One entry's keys against one scan text, the way SillyTavern matchKeys reads them: case and whole-word
// options resolve per entry, a regex key overrides both and answers from the Worker oracle, and an
// invalid forced pattern is noted in regexGuard. renderKey, when given, rewrites each key list first.
function wbEntryKeyMatcher(e, text, settings, regexGuard, renderKey) {
  var sensitive = wbEntryCaseSensitive(e, settings),
    wholeWords = wbEntryWholeWords(e, settings),
    runtimeKey = wbEntryRuntimeKey(e),
    aliasKeys = null;
  // The alias-widened key lists, read once before any key is rendered; group scoring never reads them.
  function keyLists() {
    if (aliasKeys) return aliasKeys;
    var primaryKeys = e.keys || [],
      primaryAliases = e.keyAliases || [],
      primaryFor = wbAliasResolver(primaryKeys, e.keyAliasMap, primaryAliases),
      primaryMapped = primaryKeys.reduce(function (all, key) {
        return all.concat(primaryFor(key));
      }, []),
      secondary = e.secondary_keys || [];
    aliasKeys = {
      // A forced-regex entry matches its raw keys only.
      primary: e.useRegex ? primaryKeys : primaryKeys.concat(primaryAliases, primaryMapped),
      secondary: secondary,
      secondaryFor: wbAliasResolver(secondary, e.secondaryKeyAliasMap, e.secondaryKeyAliases || []),
    };
    return aliasKeys;
  }
  function keyMatches(value, forceRegex, source, folded) {
    var key = String(value || ''),
      lowered = sensitive ? key : key.toLowerCase(),
      plan = wbKeyMatchPlan(key, sensitive, forceRegex);
    if (plan.mode === 'invalid') {
      // Only an explicit regex field stays skipped, so only that branch records a guard note;
      // a literal fallback is not a skipped regex.
      wbRegexGuardSkip(regexGuard, runtimeKey, plan.reason);
      return false;
    }
    if (plan.mode === 'regex') return wbRegexKeyLookup(plan.parsed, source, regexGuard, runtimeKey);
    if (!wholeWords || lowered.split(/\s+/).length > 1) return folded.includes(lowered);
    return new RegExp('(?:^|\\W)(' + wbEscapeRegex(lowered) + ')(?:$|\\W)').test(folded);
  }
  // Whether any of these keys matches; a forced-regex entry only ever reads its first key. A key whose macros
  // render to nothing matches nothing, since every text contains the empty string.
  function matches(keys, forceRegex) {
    var list = (keys || []).map(function (key) {
        return String((renderKey ? renderKey(key) : key) || '').trim();
      }),
      source = String(text || ''),
      folded = sensitive ? source : source.toLowerCase(),
      candidates = forceRegex ? list.slice(0, 1) : list;
    for (const key of candidates) if (key && keyMatches(key, forceRegex, source, folded)) return true;
    return false;
  }
  return {
    matches: matches,
    primary: function () {
      var primary = keyLists().primary;
      return primary.length > 0 && matches(primary, e.useRegex);
    },
    // The selective secondary-key logic; true when the entry does not use it.
    secondary: function () {
      var lists = keyLists();
      if (e.useRegex || !e.selective || !lists.secondary.length) return true;
      var results = lists.secondary.map(function (key) {
        return matches([key].concat(lists.secondaryFor(key)), false);
      });
      return window.YeyuPure.worldBookSelectiveMatch(e.selectiveLogic, results);
    },
  };
}
// Keys and group names come from imported books, so lookups use prototype-free maps: a key named
// `constructor` or `__proto__` is just a key.
function wbAliasResolver(sources, map, legacy) {
  var byKey = Object.create(null),
    unique = [],
    seen = Object.create(null);
  if (map && typeof map === 'object' && !Array.isArray(map))
    Object.keys(map).forEach(function (key) {
      var values = wbKeyList(map[key]);
      if (values.length) {
        byKey[String(key)] = (byKey[String(key)] || []).concat(values);
        byKey[String(key).trim().toLowerCase()] = (byKey[String(key).trim().toLowerCase()] || []).concat(values);
      }
    });
  (sources || []).forEach(function (source) {
    var folded = String(source).trim().toLowerCase();
    if (!seen[folded]) {
      seen[folded] = true;
      unique.push(String(source));
    }
  });
  var legacyList = wbKeyList(legacy),
    positional = legacyList.length >= unique.length;
  return function (source) {
    var exact = String(source),
      folded = exact.trim().toLowerCase(),
      values = (byKey[exact] || []).concat(byKey[folded] || []);
    if (!values.length && positional) {
      var index = unique.findIndex(function (item) {
        return item.trim().toLowerCase() === folded;
      });
      if (index >= 0) values = [legacyList[index]];
    }
    return Array.from(new Set(values));
  };
}
// After an edit removes keys, the aliases their keyAliasMap rows brought in (AI localization writes
// both the map and the flat list) go with them. Free aliases that no map row names stay, and so does
// an alias that a remaining key still maps to.
function wbPruneKeyAliases(aliases, map, previousKeys, nextKeys) {
  var fold = function (key) {
      return String(key).trim().toLowerCase();
    },
    next = new Set(wbKeyList(nextKeys).map(fold)),
    removed = new Set(
      wbKeyList(previousKeys)
        .map(fold)
        .filter(function (key) {
          return !next.has(key);
        })
    ),
    keptMap = Object.create(null),
    dropped = new Set(),
    kept = new Set();
  Object.keys(map && typeof map === 'object' && !Array.isArray(map) ? map : {}).forEach(function (key) {
    var values = wbKeyList(map[key]);
    if (removed.has(fold(key)))
      values.forEach(function (value) {
        dropped.add(value);
      });
    else {
      keptMap[key] = map[key];
      values.forEach(function (value) {
        kept.add(value);
      });
    }
  });
  return {
    aliases: wbKeyList(aliases).filter(function (alias) {
      return !dropped.has(alias) || kept.has(alias);
    }),
    map: keptMap,
  };
}
// The one official character filter (SillyTavern evaluateCharacterFilter): no excluded item may match, every required
// one must, and one of the rest, if there are any. Main activation and every prompt helper that consumes entries share
// it, so no path can inject an entry the current character is filtered out of.
function wbEntryPassesCharacterFilter(e, charId) {
  var filter = wbCharacterFilter(e && e.characterFilter);
  if (!filter) return true;
  var persona = getActivePersona(charId),
    active = {
      character: [String(charId), String(getCharName(charId) || '')],
      tag: worldBookCharacterTags(charId),
      persona: persona ? [String(persona.id), String(persona.name || '')] : [],
    };
  function matches(item) {
    return active[item.type].includes(item.name);
  }
  function inState(state) {
    return filter.filter(function (item) {
      return item.state === state;
    });
  }
  var oneOf = inState('oneOf');
  return (
    !inState('excluded').some(matches) && inState('required').every(matches) && (!oneOf.length || oneOf.some(matches))
  );
}
function wbEntryCaseSensitive(e, settings) {
  return e.caseSensitive == null
    ? e._catSettings && e._catSettings.caseSensitive != null
      ? e._catSettings.caseSensitive === true
      : settings.caseSensitive
    : e.caseSensitive === true;
}
function wbEntryWholeWords(e, settings) {
  return e.matchWholeWords == null ? settings.matchWholeWords : e.matchWholeWords === true;
}
function wbEntryMatchesText(e, text, charId, regexGuard) {
  if (!wbEntryPassesCharacterFilter(e, charId)) return false;
  var matcher = wbEntryKeyMatcher(e, text, worldBookSettings(), regexGuard, null);
  return matcher.primary() && matcher.secondary();
}
function worldBookNameGlossaryForMessages(messages, charId, maxPairs) {
  if (typeof D === 'undefined' || !D || !D.worldBook) return '';
  var rows = (Array.isArray(messages) ? messages : []).map(function (row) {
      return typeof row === 'string' ? row : String((row && row.content) || (row && row.text) || '');
    }),
    limit = Math.max(1, Math.min(48, Number(maxPairs) || 48)),
    guard = { skipped: Object.create(null) },
    matched = [];
  function score(entry, text) {
    var sensitive = wbEntryCaseSensitive(entry, worldBookSettings()),
      source = sensitive ? String(text || '') : String(text || '').toLowerCase(),
      primary = (entry.keys || []).concat(entry.keyAliases || []),
      secondary = (entry.secondary_keys || []).concat(entry.secondaryKeyAliases || []),
      total = 1;
    primary.concat(secondary).forEach(function (value, index) {
      var key = String(value || '');
      if (!key || key.charAt(0) === '/') return;
      var hit = source.indexOf(sensitive ? key : key.toLowerCase()) >= 0;
      if (hit) total += (index < primary.length ? 20 : 8) + Math.min(20, key.length);
    });
    return total;
  }
  getAllWBEntries(charId).forEach(function (entry, index) {
    if (!entry || !entry.enabled || entry.constant || !wbEntryPassesCharacterFilter(entry, charId)) return;
    var depth =
        entry._catSettings && Number(entry._catSettings.scan_depth) > 0
          ? Number(entry._catSettings.scan_depth)
          : Number(D.worldBook.scan_depth) || 20,
      text = rows.slice(-Math.max(1, depth)).join('\n');
    if (wbEntryMatchesText(entry, text, charId, guard))
      matched.push({ entry: entry, index: index, score: score(entry, text) });
  });
  matched.sort(function (a, b) {
    return b.score - a.score || wbNumber(a.entry.order, 100) - wbNumber(b.entry.order, 100) || a.index - b.index;
  });
  var pairs = [],
    seen = {};
  function add(original, localized) {
    original = String(original || '').trim();
    localized = String(localized || '').trim();
    var key = (original + '\u0000' + localized).toLowerCase();
    if (
      !original ||
      !localized ||
      original === localized ||
      !/[\u3400-\u9fff]/.test(localized) ||
      seen[key] ||
      pairs.length >= limit
    )
      return;
    seen[key] = 1;
    pairs.push(original + ' = ' + localized);
  }
  matched.some(function (row) {
    var entry = row.entry;
    add(entry.name, entry.localizedName);
    [
      [entry.keyAliasMap, entry.keys],
      [entry.secondaryKeyAliasMap, entry.secondary_keys],
    ].forEach(function (group) {
      var map = group[0];
      if (!map || typeof map !== 'object' || Array.isArray(map)) return;
      Object.keys(map).forEach(function (original) {
        wbKeyList(map[original]).forEach(function (localized) {
          add(original, localized);
        });
      });
    });
    return pairs.length >= limit;
  });
  return pairs.join('\n');
}
// ---- Official activation engine (SillyTavern checkWorldInfo) ----------------
var resolveWorldBook = (function () {
  // The item list each resolved position fills. at_depth and outlet rows are placed on their own; any other
  // position reads as after_char.
  var SLOT_LISTS = new Map([
      ['before_char', 'beforeCharItems'],
      ['after_char', 'afterCharItems'],
      ['character_card', 'beforeCharItems'],
      ['em_top', 'emTopItems'],
      ['em_bottom', 'emBottomItems'],
      ['an_top', 'anTopItems'],
      ['an_bottom', 'anBottomItems'],
      ['before_user', 'beforeUserItems'],
    ]),
    RUNTIME_GROUPS = ['sticky', 'cooldown', 'matched'];
  function tailByTokenLimit(value, limit) {
    var source = String(value || ''),
      budget = Math.max(0, Number(limit) || 0);
    if (!budget) return '';
    if (estTokens(source) <= budget) return source;
    var low = 0,
      high = source.length;
    while (low < high) {
      var middle = Math.floor((low + high) / 2);
      if (estTokens(source.slice(middle)) > budget) low = middle + 1;
      else high = middle;
    }
    return source.slice(low);
  }
  function messageDepthForTokenDepth(messages, depth) {
    var target = Math.max(0, Number(depth) || 0);
    if (!target) return 0;
    var used = 0,
      count = 0;
    for (var index = (messages || []).length - 1; index >= 0; index--) {
      used += estTokens(messages[index]);
      count++;
      if (used >= target) break;
    }
    return count;
  }
  function emptyResult() {
    return {
      beforeCharItems: [],
      afterCharItems: [],
      inChat: new Map(),
      beforeUserItems: [],
      anTopItems: [],
      anBottomItems: [],
      emTopItems: [],
      emBottomItems: [],
      outletItems: [],
      disabledUiPrompts: [],
      count: 0,
      matchedCount: 0,
      activatedCount: 0,
      droppedCount: 0,
      injectedTokens: 0,
      maxContextReached: false,
      details: [],
    };
  }
  function runtimeDetail(entry, status, extra) {
    return Object.assign(
      {
        id: entry.id,
        runtimeKey: wbEntryRuntimeKey(entry),
        categoryId: String(entry._catId || ''),
        name: entry.name || entry.comment || entry.id,
        status: status,
      },
      extra || {}
    );
  }
  function sortByOrder(a, b) {
    return wbNumber(b.order, 100) - wbNumber(a.order, 100);
  }
  function delayLevel(e) {
    return e.delayUntilRecursion === true ? 1 : Math.max(0, wbNumber(e.delayUntilRecursion, 0));
  }
  function recursiveScanText(value) {
    var text = String(value || '');
    return typeof stripCharacterComments === 'function'
      ? stripCharacterComments(text)
      : text.replace(/\{\{\/\/[\s\S]*?\}\}|\{\{comment\s*:[\s\S]*?\}\}/gi, '');
  }
  function resolvedEntryPosition(e) {
    return e.characterPosition
      ? { position: 'character_card', characterPosition: e.characterPosition }
      : { position: e.position, characterPosition: '' };
  }

  // ---- Run setup ----
  // The chat the scan reads: the scan window as text rows, plus the counts timed effects and decorators gate on.
  // `messages` is the history this generation sends; while regenerating, the session still holds the old reply.
  function readTimeline(recentText, charId, session, messages) {
    var rawScanMessages = Array.isArray(recentText) ? recentText : null,
      scanMessages = rawScanMessages
        ? rawScanMessages.map(function (x) {
            return typeof x === 'string' ? x : String((x && x.text) || '');
          })
        : null,
      sessionMessages = session && Array.isArray(session.msgs) ? session.msgs : rawScanMessages || [],
      countedMessages = Array.isArray(messages) ? messages : sessionMessages,
      timeline = {
        scanMessages: scanMessages,
        // Callers may pass either a message list or one pre-joined block of text.
        scanText: scanMessages ? scanMessages.join('\n') : recentText || '',
        assistantTurn: countedMessages.filter(function (x) {
          return x && x.role === 'assistant' && promptHistoryMessage(x);
        }).length,
        messageCount: worldBookTimedEffectMessageCount({ msgs: countedMessages }),
        activeGreetingIndex: null,
      },
      openingMessage = sessionMessages.find(function (x) {
        return x && x.opening === true && Number.isInteger(Number(x.openingIndex));
      });
    if (openingMessage)
      timeline.activeGreetingIndex = greetingCardIndex(
        (D.characters || []).find(function (row) {
          return row && String(row.id) === String(charId);
        }),
        Number(openingMessage.openingIndex)
      );
    return timeline;
  }
  // The persisted runtime this resolve reads; a dry run works on a copy, a committed one writes back.
  function runtimeStores(session, commitRuntime) {
    var source =
      session && session.worldBookRuntime
        ? session.worldBookRuntime
        : commitRuntime && session
          ? (session.worldBookRuntime = {})
          : null;
    return { source: source, working: source ? (commitRuntime ? source : JSON.parse(JSON.stringify(source))) : null };
  }
  function roundRandom(run, session) {
    var options = run.options,
      source =
        typeof options.randomSource === 'function'
          ? options.randomSource
          : worldBookRoundRandom(
              session,
              [
                String((session && session.id) || run.charId),
                run.messageCount,
                String(options.generationType || ''),
              ].join('|')
            );
    return function () {
      return source();
    };
  }
  function scanBufferFor(run, globalScanData) {
    var scanBuffer = wbScanBuffer(
      run.scanMessages || (run.scanText ? [run.scanText] : []),
      globalScanData,
      run.settings
    );
    if (String(globalScanData.authorNote || '').trim()) scanBuffer.addInject(String(globalScanData.authorNote));
    (run.options.scanInjections || []).forEach(function (text) {
      if (String(text || '').trim()) scanBuffer.addInject(String(text));
    });
    return scanBuffer;
  }
  // The card's user_icon assets and the one in use, for @@is_user_icon.
  function userIconState(charId) {
    var char =
        (typeof D !== 'undefined' && D && Array.isArray(D.characters) ? D.characters : []).find(function (row) {
          return row && String(row.id) === String(charId);
        }) || null,
      names = [],
      add = function (item) {
        var type = String((item && (item.type || item.assetType)) || '').toLowerCase(),
          name = String((item && item.name) || '').trim();
        if (type === 'user_icon' && name && names.indexOf(name) < 0) names.push(name);
      };
    ((char && char.assets) || []).forEach(add);
    ((char && char.media_assets) || []).forEach(add);
    if (!names.length) return { available: names, active: '' };
    var selected = String((char && char.activeUserIcon) || '').trim();
    if (selected && names.indexOf(selected) >= 0) return { available: names, active: selected };
    var main = names.find(function (name) {
      return name.toLowerCase() === 'main';
    });
    return { available: names, active: main || names[0] };
  }
  function contentRenderer(options) {
    var scanContentByKey = new Map(),
      renderedContentByKey = new Map();
    function scan(entry) {
      var key = wbEntryRuntimeKey(entry);
      if (!scanContentByKey.has(key))
        scanContentByKey.set(
          key,
          typeof options.renderScanText === 'function'
            ? String(options.renderScanText(entry.content) || '')
            : String(entry.content || '')
        );
      return scanContentByKey.get(key);
    }
    return {
      // The content as the recursion scan reads it.
      scan: scan,
      // The content as it is injected and counted against budgets.
      rendered: function (entry) {
        var key = wbEntryRuntimeKey(entry);
        if (renderedContentByKey.has(key)) return renderedContentByKey.get(key);
        var content =
          typeof options.renderContent === 'function'
            ? String(options.renderContent(scan(entry), entry) || '')
            : scan(entry);
        renderedContentByKey.set(key, content);
        return content;
      },
      forget: function (entry) {
        var key = wbEntryRuntimeKey(entry);
        scanContentByKey.delete(key);
        renderedContentByKey.delete(key);
      },
    };
  }
  // Fills a run with everything a non-empty book needs, reading options and settings in the order the
  // resolve has always read them.
  function startRun(run, recentText, session) {
    var options = run.options;
    Object.assign(run, readTimeline(recentText, run.charId, session, options.messages));
    var stores = runtimeStores(session, run.commitRuntime);
    run.sourceRuntime = stores.source;
    run.runtime = stores.working;
    run.details = [];
    run.regexGuard = { skipped: Object.create(null) };
    run.settings = worldBookSettings();
    var globalScanData =
      options.globalScanData && typeof options.globalScanData === 'object' ? options.globalScanData : {};
    run.generationType = wbGenerationTypeForMode(options.generationType);
    run.random = roundRandom(run, session);
    run.scanBuffer = scanBufferFor(run, globalScanData);
    run.userIcons = userIconState(run.charId);
    var sections =
      options.characterSections && typeof options.characterSections === 'object' ? options.characterSections : null;
    run.decoratorEnvironment = {
      positionSupported: function (position) {
        return !((position === 'personality' || position === 'scenario') && sections && sections[position] !== true);
      },
      hasGreeting: run.activeGreetingIndex != null,
    };
    run.renderKey = function (key) {
      return typeof options.renderScanText === 'function' ? options.renderScanText(key) : key;
    };
    run.content = contentRenderer(options);
  }
  // Each candidate once, with its fallback decorators and prompt-template overrides applied.
  function environmentEntries(run, candidates) {
    var seen = new Set();
    return candidates
      .filter(function (entry) {
        var key = wbEntryRuntimeKey(entry);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map(function (entry) {
        var next = wbResolveDecoratorFallbacks(entry, run.decoratorEnvironment);
        if (typeof promptTemplateWorldInfoRuntimeEntry === 'function')
          next = promptTemplateWorldInfoRuntimeEntry(next, run.options.promptTemplateRun);
        if (next && entry.__wbHash != null) next = Object.assign({}, next, { __wbHash: entry.__wbHash });
        return next;
      })
      .filter(Boolean);
  }
  // SillyTavern getSortedEntries: chat lore, then persona lore, then character and global lore by
  // the insertion strategy, each list by descending order.
  function sortedLore(entries, strategy) {
    var loreOf = function (scope) {
        return entries
          .filter(function (e) {
            return (e._catScope || 'global') === scope;
          })
          .sort(sortByOrder);
      },
      characterLore = loreOf('character'),
      globalLore = loreOf('global'),
      sorted;
    if (strategy === 'evenly') sorted = globalLore.concat(characterLore).sort(sortByOrder);
    else if (strategy === 'global_first') sorted = globalLore.concat(characterLore);
    else sorted = characterLore.concat(globalLore);
    return loreOf('chat').concat(loreOf('persona'), sorted);
  }
  // budget 为 0 表示本次不限世界书用量：比例要求上下文上限已设定，比例为 0 时同样不限。
  function tokenBudget(settings, maxContext) {
    var contextTokens = Math.max(0, Number(maxContext) || 0),
      budget =
        contextTokens > 0 && settings.budgetPercent > 0
          ? Math.round((settings.budgetPercent * contextTokens) / 100) || 1
          : 0;
    if (settings.budgetCap > 0 && (budget === 0 || budget > settings.budgetCap)) budget = settings.budgetCap;
    return budget;
  }

  // ---- Timed effects ----
  // SillyTavern WorldInfoTimedEffects over the runtime store: which entries are sticky, cooling down or
  // delayed this round, and the records a committed round writes back.
  function timedEffects(run, entries) {
    var store = run.runtime,
      messageCount = run.messageCount,
      buffer = { sticky: [], cooldown: [], delay: [] },
      entryByHash = new Map(),
      hashByKey = new Map();
    if (store)
      RUNTIME_GROUPS.forEach(function (type) {
        if (!store[type] || typeof store[type] !== 'object' || Array.isArray(store[type])) store[type] = {};
      });
    entries.forEach(function (e) {
      if (e.__wbHash == null && wbEntryHasTimedEffect(e)) e.__wbHash = wbEntryHash(e);
      if (e.__wbHash != null) entryByHash.set(String(e.__wbHash), e);
      hashByKey.set(wbEntryRuntimeKey(e), String(e.__wbHash ?? ''));
    });
    // An entry that changed since its record was made starts over. The record of an entry out of effect stays, so
    // the entry finds it again when its book returns.
    function outdated(key, hash) {
      return hashByKey.has(key) && hashByKey.get(key) !== String(hash);
    }
    function record(type, e, isProtected) {
      return {
        hash: e.__wbHash,
        start: messageCount,
        end: messageCount + Math.max(0, wbNumber(e[type], 0)),
        protected: !!isProtected,
      };
    }
    function sweep(type, onEnded) {
      if (!store) return;
      Object.keys(store[type]).forEach(function (key) {
        var value = store[type][key];
        if (!value || typeof value !== 'object' || outdated(key, value.hash)) {
          delete store[type][key];
          return;
        }
        var entry = entryByHash.get(String(value.hash));
        if (messageCount <= Number(value.start) && !value.protected) {
          delete store[type][key];
          return;
        }
        if (!entry) {
          if (messageCount >= Number(value.end)) delete store[type][key];
          return;
        }
        if (!Math.max(0, wbNumber(entry[type], 0))) {
          delete store[type][key];
          return;
        }
        if (messageCount >= Number(value.end)) {
          delete store[type][key];
          if (onEnded) onEnded(entry);
          return;
        }
        buffer[type].push(entry);
      });
    }
    // A chat cut back to the entry's first match, or that round sent again, has not matched it yet.
    if (store)
      Object.keys(store.matched).forEach(function (key) {
        var row = store.matched[key];
        // Records made before they carried a hash take the entry as it is now.
        if (row && row.hash == null && hashByKey.get(key)) row.hash = Number(hashByKey.get(key));
        if (!row || messageCount <= Number(row.at) || outdated(key, row.hash)) delete store.matched[key];
      });
    // An ended sticky starts its cooldown, which the cooldown sweep then sees.
    sweep('sticky', function (e) {
      if (!store || !Math.max(0, wbNumber(e.cooldown, 0))) return;
      store.cooldown[wbEntryRuntimeKey(e)] = record('cooldown', e, true);
      buffer.cooldown.push(e);
    });
    sweep('cooldown', null);
    entries.forEach(function (e) {
      if (Math.max(0, wbNumber(e.delay, 0)) > 0 && messageCount < Math.max(0, wbNumber(e.delay, 0)))
        buffer.delay.push(e);
    });
    return {
      isActive: function (type, e) {
        return buffer[type].some(function (row) {
          return row.__wbHash === e.__wbHash;
        });
      },
      matchedState: function (runtimeKey) {
        return store ? store.matched[runtimeKey] : null;
      },
      // Marks an entry that activated this round as matched, for the after-match decorators.
      commitMatched: function (e) {
        var runtimeKey = wbEntryRuntimeKey(e);
        if (!run.commitRuntime || !store || e.__wbHash == null || !run.newlyActivated.has(runtimeKey)) return;
        var row = store.matched[runtimeKey] || (store.matched[runtimeKey] = {});
        if (row.matched === true) return;
        row.matched = true;
        row.at = messageCount;
        row.hash = e.__wbHash;
      },
      // Starts sticky and cooldown records for activated entries that have none yet.
      commitActivated: function (activated) {
        if (!store) return;
        activated.forEach(function (e) {
          ['sticky', 'cooldown'].forEach(function (type) {
            if (!Math.max(0, wbNumber(e[type], 0))) return;
            var key = wbEntryRuntimeKey(e);
            if (!store[type][key]) store[type][key] = record(type, e, false);
          });
        });
      },
    };
  }

  // ---- Per-entry checks ----
  function entryScanText(run, e, scanState) {
    var text = run.scanBuffer.get(e, scanState);
    return e.instructScanDepth != null ? tailByTokenLimit(text, e.instructScanDepth) : text;
  }
  function matchesEntry(run, e, text) {
    if (!wbEntryPassesCharacterFilter(e, run.charId)) return false;
    var matcher = wbEntryKeyMatcher(e, text, run.settings, run.regexGuard, run.renderKey);
    if (!matcher.primary()) return false;
    if (!e.useRegex && e.excludeKeys && e.excludeKeys.length && matcher.matches(e.excludeKeys, false)) return false;
    if (
      (e.additionalKeyGroups || []).some(function (group) {
        return !matcher.matches(group, e.useRegex);
      })
    )
      return false;
    return matcher.secondary();
  }
  // SillyTavern group scoring: how many primary keys (and, with AND_ANY or AND_ALL, secondary keys)
  // match. Aliases and key rendering stay out of the score.
  function entryScore(run, e, text) {
    var matcher = wbEntryKeyMatcher(e, text, run.settings, run.regexGuard, null),
      primary = e.keys || [],
      secondary = e.secondary_keys || [],
      primaryScore = 0,
      secondaryScore = 0;
    if (!primary.length) return 0;
    primary.forEach(function (k) {
      if (matcher.matches([k], e.useRegex)) primaryScore++;
    });
    if (!secondary.length) return primaryScore;
    secondary.forEach(function (k) {
      if (matcher.matches([k], false)) secondaryScore++;
    });
    var logic = wbNumber(e.selectiveLogic, 0);
    if (logic === 0) return primaryScore + secondaryScore;
    if (logic === 3) return secondaryScore === secondary.length ? primaryScore + secondaryScore : primaryScore;
    return primaryScore;
  }
  function passesDecoratorGates(run, e, state) {
    if (e.activateOnlyAfter != null && run.assistantTurn < e.activateOnlyAfter) return false;
    if (e.activateOnlyEvery != null && run.assistantTurn % e.activateOnlyEvery !== 0) return false;
    if (e.greetingIndex != null && run.activeGreetingIndex != null && run.activeGreetingIndex !== e.greetingIndex)
      return false;
    if (e.userIconDecorator && run.userIcons.available.length && run.userIcons.active !== e.userIconDecorator)
      return false;
    if (e.ignoreOnMaxContext && run.options.maxContextReached === true) return false;
    if (e.dontActivateAfterMatch && state && state.matched === true) return false;
    return true;
  }
  // Scan state 2 is a recursion step: delayed-until-recursion entries wait for their level, and
  // excluded or non-recursive books sit it out.
  function passesRecursionGates(run, entry, scanState, isSticky, held) {
    if (scanState !== 2) return !(entry.delayUntilRecursion && !isSticky && !held);
    if (entry.delayUntilRecursion && delayLevel(entry) > run.currentDelayLevel && !isSticky) return false;
    if (run.recursionEnabled && entry.excludeRecursion && !isSticky) return false;
    return !(entry._catSettings && entry._catSettings.recursive === false);
  }
  // Whether the entry may activate in this scan at all: null when it may not, otherwise its sticky
  // and held (@@keep_activate_after_match) state.
  function entryGate(run, entry, runtimeKey, scanState) {
    if (run.failedProbability.has(entry) || run.activatedMap.has(runtimeKey) || !entry.enabled) return null;
    if (entry.triggers.length && entry.triggers.indexOf(run.generationType) < 0) {
      run.details.push(runtimeDetail(entry, 'trigger-filtered', { trigger: run.generationType }));
      return null;
    }
    if (!wbEntryPassesCharacterFilter(entry, run.charId)) return null;
    var matchedState = run.timed.matchedState(runtimeKey),
      matched = !!matchedState && matchedState.matched === true,
      held = entry.keepActivateAfterMatch && matched,
      isSticky = run.timed.isActive('sticky', entry);
    if (run.timed.isActive('delay', entry)) {
      run.details.push(runtimeDetail(entry, 'delayed'));
      return null;
    }
    if (run.timed.isActive('cooldown', entry) && !isSticky) {
      run.details.push(runtimeDetail(entry, 'cooldown'));
      return null;
    }
    if (entry.dontActivateAfterMatch && matched) return null;
    if (!held && !passesDecoratorGates(run, entry, matchedState)) return null;
    if (!passesRecursionGates(run, entry, scanState, isSticky, held)) return null;
    return { isSticky: isSticky, held: held };
  }
  // Why the entry activates in this scan, or null when it does not.
  function activationReason(run, entry, runtimeKey, scanState) {
    var gate = entryGate(run, entry, runtimeKey, scanState);
    if (!gate) return null;
    if (entry.forceActivate) return 'forced';
    if (entry.dontActivate) return null;
    if (_wbForcedByScript.has(runtimeKey)) {
      if (_wbForcedByScript.get(runtimeKey) !== null) entry.content = _wbForcedByScript.get(runtimeKey);
      return 'forced';
    }
    if (entry.vectorized === true && run.vectorHitKeys.has(runtimeKey)) return 'vector';
    if (entry.constant) return 'constant';
    if (gate.isSticky || gate.held) return gate.isSticky ? 'sticky' : 'held';
    if (!(entry.keys || []).length) return null;
    if (matchesEntry(run, entry, entryScanText(run, entry, scanState)))
      return scanState === 2 ? 'recursive' : 'keyword';
    var skipped = run.regexGuard.skipped[runtimeKey];
    if (skipped) run.details.push(runtimeDetail(entry, 'regex-skipped', { reason: skipped }));
    return null;
  }

  // ---- One scan ----
  // The entries this scan activates, sticky ones first, then in sorted order.
  function activateRound(run, scanState) {
    var activatedNow = [];
    run.sortedEntries.forEach(function (entry) {
      var runtimeKey = wbEntryRuntimeKey(entry),
        reason = activationReason(run, entry, runtimeKey, scanState);
      if (!reason) return;
      entry.__wbReason = reason;
      activatedNow.push(entry);
      run.matchedKeys.add(runtimeKey);
    });
    return activatedNow.sort(function (a, b) {
      var stickyA = run.timed.isActive('sticky', a) ? 1 : 0,
        stickyB = run.timed.isActive('sticky', b) ? 1 : 0;
      return stickyB - stickyA || run.entryIndex.get(a) - run.entryIndex.get(b);
    });
  }
  // SillyTavern filterByInclusionGroups: sticky members win their group, timed-out members leave it,
  // group scoring keeps the best scores, and otherwise one member survives by override or weighted roll.
  function filterInclusionGroups(run, newEntries, scanState) {
    var grouped = Object.create(null);
    newEntries
      .filter(function (e) {
        return e.group;
      })
      .forEach(function (e) {
        wbEntryGroupNames(e).forEach(function (name) {
          (grouped[name] || (grouped[name] = [])).push(e);
        });
      });
    var names = Object.keys(grouped);
    if (!names.length) return;
    var removeEntry = function (e) {
        var at = newEntries.indexOf(e);
        if (at >= 0) newEntries.splice(at, 1);
        run.details.push(runtimeDetail(e, 'group-dropped'));
      },
      hasSticky = Object.create(null);
    names.forEach(function (name) {
      var group = grouped[name],
        stickyRows = group.filter(function (e) {
          return run.timed.isActive('sticky', e);
        });
      hasSticky[name] = stickyRows.length > 0;
      if (stickyRows.length)
        group.forEach(function (e) {
          if (stickyRows.indexOf(e) < 0) removeEntry(e);
        });
      group.forEach(function (e) {
        if (run.timed.isActive('cooldown', e) || run.timed.isActive('delay', e)) removeEntry(e);
      });
    });
    names.forEach(function (name) {
      var group = grouped[name];
      if (hasSticky[name]) return;
      if (
        !run.settings.useGroupScoring &&
        !group.some(function (e) {
          return e.useGroupScoring === true;
        })
      )
        return;
      var scores = group.map(function (e) {
          return entryScore(run, e, entryScanText(run, e, scanState));
        }),
        maxScore = Math.max.apply(null, scores);
      for (var index = 0; index < group.length; index++) {
        var scored =
          group[index].useGroupScoring == null ? run.settings.useGroupScoring : group[index].useGroupScoring === true;
        if (!scored) continue;
        if (scores[index] < maxScore) {
          removeEntry(group[index]);
          group.splice(index, 1);
          scores.splice(index, 1);
          index--;
        }
      }
    });
    names.forEach(function (name) {
      var group = grouped[name];
      if (hasSticky[name]) return;
      if (
        Array.from(run.activatedMap.values()).some(function (e) {
          return wbEntryGroupNames(e).includes(name);
        })
      ) {
        group.forEach(removeEntry);
        return;
      }
      if (group.length <= 1) return;
      var prios = group
          .filter(function (e) {
            return e.groupOverride;
          })
          .sort(sortByOrder),
        winner = prios[0];
      if (!winner) {
        var total = group.reduce(function (sum, e) {
            return sum + Math.max(1, wbNumber(e.groupWeight, 100));
          }, 0),
          roll = run.random() * total,
          acc = 0;
        for (var index = 0; index < group.length; index++) {
          acc += Math.max(1, wbNumber(group[index].groupWeight, 100));
          if (roll <= acc) {
            winner = group[index];
            break;
          }
        }
      }
      if (!winner) return;
      group.forEach(function (e) {
        if (e !== winner) removeEntry(e);
      });
    });
  }
  // Rolls probability and spends the scan budget over this scan's entries; whatever survives is
  // activated for good.
  function admitActivated(run, newEntries, loopCount) {
    var baseTokens = estTokens(run.activatedText),
      newContent = '',
      ignoresBudget = newEntries.filter(function (e) {
        return e.ignoreBudget;
      }).length;
    for (var index = 0; index < newEntries.length; index++) {
      var candidate = newEntries[index],
        roll = null;
      if (candidate.ignoreBudget) ignoresBudget--;
      if (run.budgetOverflowed && !candidate.ignoreBudget) {
        if (ignoresBudget > 0) continue;
        break;
      }
      if (
        candidate.useProbability &&
        wbNumber(candidate.probability, 100) < 100 &&
        !run.timed.isActive('sticky', candidate) &&
        candidate.__wbReason !== 'held'
      ) {
        roll = run.random() * 100;
        if (roll > wbNumber(candidate.probability, 100)) {
          run.failedProbability.add(candidate);
          run.details.push(runtimeDetail(candidate, 'probability', { roll: roll }));
          continue;
        }
      }
      newContent += run.content.rendered(candidate) + '\n';
      if (!candidate.ignoreBudget && run.budget > 0 && baseTokens + estTokens(newContent) >= run.budget) {
        run.budgetOverflowed = true;
        run.budgetDroppedCount++;
        run.details.push(runtimeDetail(candidate, 'budget-dropped'));
        continue;
      }
      run.activatedMap.set(wbEntryRuntimeKey(candidate), candidate);
      run.newlyActivated.add(wbEntryRuntimeKey(candidate));
      run.details.push(runtimeDetail(candidate, wbActivationStatus(candidate), { roll: roll, loop: loopCount }));
    }
  }
  // 0 ends the scan; 2 recurses on what just activated (or the next delay level); 3 widens the window
  // for min activations.
  function nextScanState(run, scanState, forRecursion) {
    var settings = run.settings,
      scanBuffer = run.scanBuffer,
      recursionOpen = run.recursionEnabled && !run.budgetOverflowed;
    if (recursionOpen && forRecursion.length) return 2;
    if (recursionOpen && scanState === 3 && scanBuffer.hasRecurse()) return 2;
    if (!run.budgetOverflowed && settings.minActivations > 0 && run.activatedMap.size < settings.minActivations) {
      var overMax =
        (settings.minActivationsDepthMax > 0 && scanBuffer.getDepth() > settings.minActivationsDepthMax) ||
        scanBuffer.getDepth() > scanBuffer.messageCount;
      if (!overMax) {
        scanBuffer.advanceScan();
        return 3;
      }
    }
    if (run.delayLevels.length) {
      run.currentDelayLevel = run.delayLevels.shift();
      return 2;
    }
    return 0;
  }
  // With listeners to the scan, what it asks the regex Worker for is answered before it goes on.
  function* activateAnswered(run, scanState) {
    if (!run.events) return activateRound(run, scanState);
    worldBookRegexKeyMisses();
    while (true) {
      var details = run.details.length,
        skipped = Object.assign(Object.create(null), run.regexGuard.skipped),
        activated = activateRound(run, scanState),
        misses = worldBookRegexKeyMisses();
      if (!misses.length) return activated;
      run.details.length = details;
      run.regexGuard.skipped = skipped;
      yield run.events.answerKeys(misses);
    }
  }
  function* renderAnswered(run, entries) {
    if (!run.events) return;
    regexScriptDrainSendMisses();
    while (true) {
      entries.forEach(run.content.rendered);
      var misses = regexScriptDrainSendMisses();
      if (!misses.length) return;
      entries.forEach(run.content.forget);
      yield run.events.answerTexts(misses);
    }
  }
  function* scan(run) {
    var scanState = 1,
      loopCount = 0;
    while (scanState) {
      if (run.settings.maxRecursionSteps && run.settings.maxRecursionSteps <= loopCount) break;
      loopCount++;
      var currentState = scanState,
        newEntries = yield* activateAnswered(run, scanState);
      filterInclusionGroups(run, newEntries, scanState);
      yield* renderAnswered(run, newEntries);
      admitActivated(run, newEntries, loopCount);
      var forRecursion = newEntries.filter(function (e) {
        return (
          !run.failedProbability.has(e) &&
          !e.preventRecursion &&
          !(e._catSettings && e._catSettings.recursive === false)
        );
      });
      scanState = nextScanState(run, scanState, forRecursion);
      var recursionText = !scanState
        ? ''
        : forRecursion
            .map(function (e) {
              return recursiveScanText(run.content.scan(e));
            })
            .join('\n');
      if (recursionText) {
        run.scanBuffer.addRecurse(recursionText);
        run.activatedText = recursionText + '\n' + run.activatedText;
      }
      if (run.events)
        scanState = yield run.events.scanDone(run, {
          current: currentState,
          next: scanState,
          loopCount: loopCount,
          newEntries: newEntries,
          successful: newEntries.filter(function (e) {
            return !run.failedProbability.has(e);
          }),
        });
    }
    yield* renderAnswered(run, Array.from(run.activatedMap.values()));
  }

  // ---- Selection and placement ----
  // Activated entries by descending order, minus empty ones; and whether the max-context threshold
  // is reached, which drops @@ignore_on_max_context entries and their UI-prompt switches.
  function selectActivated(run) {
    var options = run.options,
      activated = Array.from(run.activatedMap.values()).sort(sortByOrder),
      emptySelected = [],
      selected = activated.filter(function (e) {
        if (String(run.content.rendered(e)).trim()) return true;
        emptySelected.push(e);
        run.details.push(runtimeDetail(e, 'empty-content'));
        return false;
      }),
      maxThreshold = Math.max(0, Number(options.maxContextThreshold) || 0),
      baseContextTokens = Math.max(0, Number(options.contextBaseTokens) || 0),
      selectedTokens = selected.reduce(function (total, e) {
        return total + estTokens(run.content.rendered(e));
      }, 0),
      maxContextReached =
        options.maxContextReached === true || (maxThreshold > 0 && baseContextTokens + selectedTokens >= maxThreshold),
      disabledUiPrompts = Array.from(
        new Set(
          activated
            .filter(function (e) {
              return !(maxContextReached && e.ignoreOnMaxContext);
            })
            .map(function (e) {
              return e.disableUiPrompt;
            })
            .filter(Boolean)
        )
      );
    emptySelected.forEach(function (e) {
      if (!(maxContextReached && e.ignoreOnMaxContext)) run.timed.commitMatched(e);
    });
    return { selected: selected, maxContextReached: maxContextReached, disabledUiPrompts: disabledUiPrompts };
  }
  // Per-book token budgets over the selection.
  function applyCategoryBudgets(run, selection) {
    var injected = [],
      catTokens = {},
      tokens = 0,
      dropped = 0;
    selection.selected.forEach(function (e) {
      var content = run.content.rendered(e),
        entryTokens = estTokens(content),
        hasCatBudget = e._catSettings && e._catSettings.token_budget != null,
        catBudget = hasCatBudget ? Number(e._catSettings.token_budget) || 0 : 0,
        catKey = e._catId || '__global__',
        usedCat = catTokens[catKey] || 0;
      if (selection.maxContextReached && e.ignoreOnMaxContext) {
        dropped++;
        run.details.push(runtimeDetail(e, 'max-context-dropped'));
        return;
      }
      if (!e.ignoreBudget && catBudget > 0 && usedCat + entryTokens > catBudget) {
        dropped++;
        run.details.push(runtimeDetail(e, 'budget-dropped', { tokens: entryTokens }));
        return;
      }
      catTokens[catKey] = usedCat + entryTokens;
      tokens += entryTokens;
      injected.push(e);
    });
    return { entries: injected, tokens: tokens, dropped: dropped };
  }
  function entryDepth(run, e) {
    if (e.decoratorDepth != null) return Math.max(0, Number(e.decoratorDepth) || 0);
    if (e.instructDepth != null) return messageDepthForTokenDepth(run.scanMessages || [], e.instructDepth);
    if (e.reverseDepth != null) return Math.max(0, run.messageCount - e.reverseDepth);
    if (e.reverseInstructDepth != null) {
      var totalTokens = (run.scanMessages || []).reduce(function (sum, text) {
        return sum + estTokens(text);
      }, 0);
      return messageDepthForTokenDepth(run.scanMessages || [], Math.max(0, totalTokens - e.reverseInstructDepth));
    }
    return wbDepth(e.depth);
  }
  function depthItem(e, item) {
    return {
      content: item.content,
      role: e.role || 'system',
      entryId: String(e.id || ''),
      entryKey: item.entryKey,
      groupKey: item.groupKey,
      groupKeys: item.groupKeys.slice(),
      groupOverride: item.groupOverride,
      order: item.order,
      sequence: item.sequence,
      ignoreOnMaxContext: item.ignoreOnMaxContext,
    };
  }
  // Entries arrive sorted by descending order and are unshifted into their slot, so the final prompt
  // reads in ascending order — the same arrangement SillyTavern builds.
  function distributeToSlots(run, injected) {
    var slots = {
      beforeCharItems: [],
      afterCharItems: [],
      inChat: new Map(),
      beforeUserItems: [],
      anTopItems: [],
      anBottomItems: [],
      emTopItems: [],
      emBottomItems: [],
      outletItems: [],
      dropped: 0,
    };
    injected.forEach(function (e, sequence) {
      var runtimeKey = wbEntryRuntimeKey(e),
        resolvedPosition = resolvedEntryPosition(e),
        position = resolvedPosition.position,
        content = run.content.rendered(e),
        item = {
          content: content,
          entryId: String(e.id || ''),
          entryKey: runtimeKey,
          groupKey: wbEntryGroupNames(e)[0] || '',
          groupKeys: wbEntryGroupNames(e),
          groupOverride: e.groupOverride === true,
          order: wbNumber(e.order, 100),
          sequence: sequence,
          characterPosition: resolvedPosition.characterPosition,
          ignoreOnMaxContext: e.ignoreOnMaxContext === true,
        };
      run.timed.commitMatched(e);
      if (position === 'at_depth') {
        var depth = entryDepth(run, e);
        if (!slots.inChat.has(depth)) slots.inChat.set(depth, []);
        slots.inChat.get(depth).unshift(depthItem(e, item));
      } else if (position === 'outlet') {
        if (e.outletName) slots.outletItems.unshift(Object.assign({}, item, { outletName: e.outletName }));
        else {
          slots.dropped++;
          run.details.push(runtimeDetail(e, 'outlet-unnamed'));
        }
      } else {
        slots[SLOT_LISTS.get(position) || 'afterCharItems'].unshift(item);
      }
    });
    // Slots were filled by unshift, so the stored sequence has to be renumbered to the final
    // official order; downstream consumers order depth rows by sequence.
    var renumberSlot = function (items) {
      items.forEach(function (item, index) {
        item.sequence = index;
      });
    };
    [
      slots.beforeCharItems,
      slots.afterCharItems,
      slots.beforeUserItems,
      slots.anTopItems,
      slots.anBottomItems,
      slots.emTopItems,
      slots.emBottomItems,
      slots.outletItems,
    ].forEach(renumberSlot);
    slots.inChat.forEach(renumberSlot);
    return slots;
  }
  // Runtime state is grouped per effect type, so pruning walks each group instead of the top level;
  // anything that is not one of the known groups is stale and dropped outright.
  function pruneRuntime(run) {
    var sourceRuntime = run.sourceRuntime;
    if (!run.commitRuntime || !sourceRuntime) return;
    var validIds = new Set(run.knownEntries.concat(run.allEntries).map(wbEntryRuntimeKey));
    Object.keys(sourceRuntime).forEach(function (name) {
      if (RUNTIME_GROUPS.indexOf(name) < 0) {
        delete sourceRuntime[name];
        return;
      }
      var bucket = sourceRuntime[name];
      if (!bucket || typeof bucket !== 'object') {
        delete sourceRuntime[name];
        return;
      }
      Object.keys(bucket).forEach(function (id) {
        if (!validIds.has(String(id))) delete bucket[id];
      });
    });
  }
  function buildResult(run, selection, budgets, slots) {
    return {
      beforeCharItems: slots.beforeCharItems,
      afterCharItems: slots.afterCharItems,
      inChat: slots.inChat,
      beforeUserItems: slots.beforeUserItems,
      anTopItems: slots.anTopItems,
      anBottomItems: slots.anBottomItems,
      emTopItems: slots.emTopItems,
      emBottomItems: slots.emBottomItems,
      outletItems: slots.outletItems,
      disabledUiPrompts: selection.disabledUiPrompts,
      count: budgets.entries.length,
      matchedCount: run.matchedKeys.size,
      activatedCount: selection.selected.length + run.budgetDroppedCount,
      droppedCount: budgets.dropped + slots.dropped + run.budgetDroppedCount,
      injectedTokens: budgets.tokens,
      maxContextReached: selection.maxContextReached,
      budget: run.budget,
      budgetCap: run.settings.budgetCap,
      statusCounts: run.details.reduce(function (all, row) {
        var status = String((row && row.status) || '');
        all[status] = (all[status] || 0) + 1;
        return all;
      }, {}),
      details: run.details.slice(0, 200),
    };
  }
  // Scan limits fixed for the whole resolve, and the activation state the scans accumulate.
  function prepareScan(run) {
    run.entryIndex = new Map(
      run.sortedEntries.map(function (e, index) {
        return [e, index];
      })
    );
    run.timed = timedEffects(run, run.sortedEntries);
    run.recursionEnabled =
      run.settings.recursive ||
      run.sortedEntries.some(function (e) {
        return e._catSettings && e._catSettings.recursive === true;
      });
    run.budget = tokenBudget(run.settings, run.options.maxContext);
    run.delayLevels = Array.from(
      new Set(
        run.sortedEntries
          .filter(function (e) {
            return e.delayUntilRecursion;
          })
          .map(delayLevel)
      )
    ).sort(function (a, b) {
      return a - b;
    });
    run.currentDelayLevel = run.delayLevels.shift() || 0;
    run.matchedKeys = new Set();
    run.newlyActivated = new Set();
    run.activatedMap = new Map();
    run.failedProbability = new Set();
    run.budgetDroppedCount = 0;
    run.budgetOverflowed = false;
    run.activatedText = '';
  }

  function* resolve(recentText, charId, session, options) {
    var rawEntries = getAllWBEntries(charId),
      forcedPromptEntries =
        typeof promptTemplateForcedWorldInfoEntries === 'function'
          ? promptTemplateForcedWorldInfoEntries(options.promptTemplateRun)
          : [],
      run = {
        options: options,
        events: worldBookScanEvents(options.events, characterById(charId)),
        charId: charId,
        commitRuntime: options.commitRuntime === true,
        vectorHitKeys:
          options.vectorHitKeys && typeof options.vectorHitKeys.has === 'function' ? options.vectorHitKeys : new Set(),
      };
    if (!run.events && !rawEntries.length && !forcedPromptEntries.length) return emptyResult();
    startRun(run, recentText, session);
    run.allEntries = environmentEntries(run, rawEntries.concat(forcedPromptEntries));
    // An entry a listener leaves out of this scan is still in the library and keeps its timers.
    run.knownEntries = run.allEntries;
    if (run.events) run.allEntries = yield run.events.entriesLoaded(run.allEntries);
    run.sortedEntries = sortedLore(run.allEntries, run.settings.insertionStrategy);
    prepareScan(run);
    yield* scan(run);
    run.timed.commitActivated(Array.from(run.activatedMap.values()));
    var selection = selectActivated(run),
      budgets = applyCategoryBudgets(run, selection),
      slots = distributeToSlots(run, budgets.entries);
    pruneRuntime(run);
    if (run.commitRuntime) worldBookForgetForced();
    if (run.commitRuntime && budgets.entries.length && typeof qrQueueWorldInfo === 'function')
      qrQueueWorldInfo(budgets.entries);
    if (
      run.commitRuntime &&
      D.worldBook.overflow_alert === true &&
      run.details.some(function (row) {
        return row.status === 'budget-dropped';
      })
    )
      toast('世界书已达到预算上限，部分条目没有带入本轮。可在「管理世界书 → 设置」调高预算', 'info');
    if (run.events) yield run.events.activated(run);
    return buildResult(run, selection, budgets, slots);
  }
  // Answers at once unless a card script listens to the scan (`options.events`); then it answers with a promise.
  return function resolveWorldBook(recentText, charId, session, options) {
    return runStages(resolve(recentText, charId, session, options || {}));
  };
})();
