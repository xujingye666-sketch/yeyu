// What card scripts hear of a world book scan and may change in it: SillyTavern's WORLDINFO_ENTRIES_LOADED (the four lore
// lists before they are sorted), WORLDINFO_SCAN_DONE (after every scan loop) and WORLD_INFO_ACTIVATED. The scan (50)
// waits for the listeners and goes on with what they leave behind. Without a listener nothing here runs.

// A field of a runtime entry takes the value a script gave the SillyTavern field it stands for.
var WORLD_BOOK_SCRIPT_FIELD_READERS = {
  array: (value) => (Array.isArray(value) ? value : []).map(String),
  boolean: (value) => value === true,
  disabled: (value) => value !== true,
  number: (value, fallback) => (value === true ? 1 : wbNumber(value, fallback)),
  'nullable-number': (value) => (value == null ? null : wbNumber(value, 0)),
  'nullable-boolean': (value) => (value == null ? null : value === true),
  position: (value) => value,
  role: (value) => ['system', 'user', 'assistant'][Number(value)] || 'system',
  string: (value) => String(value == null ? '' : value),
  filter: (value) => wbCharacterFilter(value),
};
// `beforeScan`: decorators written into the content still count, as SillyTavern reads them after its listeners.
function worldBookApplyScriptChange(entry, before, official, beforeScan) {
  function differs(field) {
    return JSON.stringify(before[field]) !== JSON.stringify(official[field]);
  }
  Object.keys(HOST_WRITE_STSCRIPT_WORLD_FIELDS).forEach(function (field) {
    var definition = HOST_WRITE_STSCRIPT_WORLD_FIELDS[field];
    // The filter's three retired fields have no store of their own.
    if (!(definition.stored || field === 'characterFilter') || !differs(field)) return;
    entry[definition.stored || field] = WORLD_BOOK_SCRIPT_FIELD_READERS[definition.type](
      official[field],
      definition.default
    );
    if (field !== 'position') return;
    entry.position = wbPosition(official.position);
    entry.characterPosition = '';
  });
  if (beforeScan && differs('content')) {
    var decorators = parseWorldBookDecorators(entry.content);
    entry.content = decorators.content;
    applyWorldBookDecorators(entry, decorators);
  }
  if (differs('decorators')) {
    var lines = WORLD_BOOK_SCRIPT_FIELD_READERS.array(official.decorators);
    entry.forceActivate = lines.includes('@@activate');
    entry.dontActivate = lines.includes('@@dont_activate');
  }
  if (wbEntryHasTimedEffect(entry)) entry.__wbHash = wbEntryHash(entry);
}
function worldBookEntryFromScript(official, scope) {
  var world = String(official.world || ''),
    category = hostWriteWorldbookCategories().find(function (row) {
      return row.name === world;
    }),
    entry = normalizeWBEntry(cloneData(official));
  entry.id = 'script_' + (official.uid == null ? uid() : official.uid);
  return wbRuntimeEntry(entry, category || { id: 'script:' + world, name: world }, scope);
}
// SillyTavern-shaped copies of runtime entries, and the way back: `read` takes a copy a listener had in hand and returns
// its entry, with the listener's changes in it, or a new entry for one the listener made up.
function worldBookOfficialCopies(beforeScan) {
  var records = new Map(),
    byUid = new Map(),
    rows = new Map(),
    changed = [];
  function rowOf(entry) {
    var category = hostWriteWorldbookCategories().find(function (row) {
      return row.id === entry._catId;
    });
    if (category && !rows.has(category))
      rows.set(
        category,
        new Map(
          cardFrontendWorldbookRows(category).map(function (row) {
            return [String(row.entry.id), row];
          })
        )
      );
    var row = category && rows.get(category).get(String(entry.id));
    return {
      category: category || { name: entry._catName },
      row: { entry: entry, index: row ? row.index : 0, uid: row ? row.uid : promptTemplateOfficialUid(entry) },
    };
  }
  function uidKey(official) {
    return String(official.world) + '.' + String(official.uid);
  }
  function add(entry) {
    var source = rowOf(entry),
      template = promptTemplateWorldInfoOfficial(entry),
      // A copy to the last level: what a listener writes into it stays out of the library.
      official = cloneData(cardFrontendSillyTavernWorldInfoEntry(source.row, source.category));
    Object.keys(template).forEach(function (field) {
      if (/^(?:match|ignoreBudget$|decorators$)/.test(field)) official[field] = template[field];
    });
    official.outletName = String(entry.outletName || '');
    official.hash = wbHash32(JSON.stringify(official));
    records.set(official, { entry: entry, before: JSON.stringify(official) });
    byUid.set(uidKey(official), official);
    return official;
  }
  function read(official, scope) {
    var record = records.get(official) || records.get(byUid.get(uidKey(official))),
      now = JSON.stringify(official);
    if (!record) record = { entry: worldBookEntryFromScript(official, scope), before: now };
    records.set(official, record);
    if (now !== record.before) {
      worldBookApplyScriptChange(record.entry, JSON.parse(record.before), official, beforeScan);
      record.before = now;
      changed.push(record.entry);
    }
    return record.entry;
  }
  return {
    add: add,
    read: read,
    key: uidKey,
    // The entries whose copies came back different since the last call.
    takeChanged: function () {
      return changed.splice(0);
    },
    // A scan replaces the macros of what it activates.
    setContent: function (official, content) {
      official.content = content;
      records.get(official).before = JSON.stringify(official);
    },
  };
}
// What a listener set in the arguments of WORLDINFO_SCAN_DONE besides the entries. Resolves to the next scan state.
async function worldBookTakeScanArguments(run, args, step) {
  var budget = Number(args.budget.current),
    next = Number(args.state.next) || 0;
  run.activatedText = String(args.activated.text || '');
  run.currentDelayLevel = wbNumber(args.recursionDelay.currentLevel, 0);
  // Zero stands for no limit in a run, while a script that says zero means nothing more fits.
  run.budget = Number.isFinite(budget) ? Math.max(budget, 0.5) : 0;
  run.budgetOverflowed = args.budget.overflowed === true;
  // A script can keep a scan going without end, as in SillyTavern; the stop button has to get through.
  if (next !== step.next || step.loopCount > 20)
    await new Promise(function (resolve) {
      setTimeout(resolve);
    });
  return next;
}
// The events of one scan, or null when no script listens to any. `source` is `{signal, session, dryRun, previewNotes}`
// for the dispatch, and `char` the card whose regexes answer what the scan asks for.
function worldBookScanEvents(source, char) {
  var names = CARD_FRONTEND_TAVERN_EVENT_VALUES,
    copies = null,
    sorted = null,
    officials = new Map();
  if (
    !source ||
    ![names.WORLDINFO_ENTRIES_LOADED, names.WORLDINFO_SCAN_DONE, names.WORLD_INFO_ACTIVATED].some(
      cardFrontendEventListened
    )
  )
    return null;
  function emit(name, argument) {
    function dispatch() {
      return cardFrontendAwaitBroadcastEvent(name, [argument], source);
    }
    // A listener may ask for a generation of its own, whose prompt is built while this one waits.
    return source.dryRun ? dispatch() : cardFrontendGenerationOutsidePromptBuild(dispatch);
  }
  async function entriesLoaded(entries) {
    if (!cardFrontendEventListened(names.WORLDINFO_ENTRIES_LOADED)) return entries;
    var loaded = worldBookOfficialCopies(true),
      lore = { global: [], character: [], chat: [], persona: [] };
    entries.forEach(function (entry) {
      // The prompt template keeps the entries it prepared, so changes go into copies.
      (lore[entry._catScope] || lore.global).push(loaded.add(Object.assign({}, entry)));
    });
    await emit(names.WORLDINFO_ENTRIES_LOADED, {
      globalLore: lore.global,
      characterLore: lore.character,
      chatLore: lore.chat,
      personaLore: lore.persona,
    });
    return Object.keys(lore).flatMap(function (scope) {
      return lore[scope].filter(objectRecord).map(function (official) {
        return Object.assign(loaded.read(official, scope), { _catScope: scope });
      });
    });
  }
  function official(entry) {
    var key = wbEntryRuntimeKey(entry);
    copies = copies || worldBookOfficialCopies(false);
    if (!officials.has(key)) officials.set(key, copies.add(entry));
    return officials.get(key);
  }
  function activatedCopy(run, entry) {
    var copy = official(entry),
      content = run.content.scan(entry);
    if (copy.content !== content) copies.setContent(copy, content);
    return copy;
  }
  function readBack(value) {
    var entry = copies.read(value, 'global');
    officials.set(wbEntryRuntimeKey(entry), value);
    return entry;
  }
  // `step` is `{current, next, loopCount, newEntries, successful}`. Resolves to the scan state to go on with.
  async function scanDone(run, step) {
    if (!cardFrontendEventListened(names.WORLDINFO_SCAN_DONE)) return step.next;
    copies = copies || worldBookOfficialCopies(false);
    var copyOf = function (entry) {
        return run.failedProbability.has(entry) ? official(entry) : activatedCopy(run, entry);
      },
      active = new Map(
        Array.from(run.activatedMap.values()).map(function (entry) {
          var copy = activatedCopy(run, entry);
          return [copies.key(copy), copy];
        })
      );
    sorted = sorted || run.sortedEntries.map(official);
    var args = {
      state: { current: step.current, next: step.next, loopCount: step.loopCount },
      new: { all: step.newEntries.map(copyOf), successful: step.successful.map(copyOf) },
      activated: { entries: active, text: run.activatedText },
      sortedEntries: sorted,
      recursionDelay: { availableLevels: run.delayLevels, currentLevel: run.currentDelayLevel },
      budget: { current: run.budget || Infinity, overflowed: run.budgetOverflowed },
      timedEffects: {
        isEffectActive: function (type, value) {
          return run.timed.isActive(type, copies.read(value, 'global'));
        },
      },
    };
    await emit(names.WORLDINFO_SCAN_DONE, args);
    run.sortedEntries = sorted.filter(objectRecord).map(readBack);
    run.entryIndex = new Map(
      run.sortedEntries.map(function (entry, index) {
        return [entry, index];
      })
    );
    run.activatedMap = new Map(
      Array.from(active.values())
        .map(readBack)
        .map(function (entry) {
          return [wbEntryRuntimeKey(entry), entry];
        })
    );
    copies.takeChanged().forEach(run.content.forget);
    return worldBookTakeScanArguments(run, args, step);
  }
  function activated(run) {
    if (source.dryRun || !run.activatedMap.size || !cardFrontendEventListened(names.WORLD_INFO_ACTIVATED)) return null;
    return emit(
      names.WORLD_INFO_ACTIVATED,
      Array.from(run.activatedMap.values()).map(function (entry) {
        return activatedCopy(run, entry);
      })
    );
  }
  return {
    entriesLoaded: entriesLoaded,
    scanDone: scanDone,
    activated: activated,
    // What a scan without listeners finds prepared, because dry builds asked for it first. Listeners may bring in
    // entries those builds never saw, so here the scan asks as it goes.
    answerKeys: function (misses) {
      return prepareWorldBookRegexKeys(char, misses, { signal: source.signal });
    },
    answerTexts: function (misses) {
      return prepareRegexScriptTexts(char, misses, { signal: source.signal });
    },
  };
}
