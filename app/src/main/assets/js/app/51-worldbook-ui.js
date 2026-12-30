// ===== World book management UI =====
// ===== WB Category Management =====
var WB_RENDER_BATCH_SIZE = 50;
var wbViewState = {
  expanded: new Set(),
  scrollTop: 0,
  focusCatId: '',
  focusEntryId: '',
  focusOffset: null,
  pendingRestore: false,
  query: '',
  renderLimits: new Map(),
};
var _wbRenderCache = { revision: -1, categories: new Map() };
var _wbPrewarmRenderFrame = null;
function cancelWBPrewarmRender() {
  if (_wbPrewarmRenderFrame === null) return;
  cancelAnimationFrame(_wbPrewarmRenderFrame);
  _wbPrewarmRenderFrame = null;
}
function scheduleWBPrewarmRender() {
  if (_wbPrewarmRenderFrame !== null) return;
  var render = function () {
    _wbPrewarmRenderFrame = null;
    var modal = $('wb-modal');
    if (modal && modal.classList.contains('open')) renderWBAll();
  };
  _wbPrewarmRenderFrame = requestAnimationFrame(render);
}
function persistWorldBookChange(options, changedWithIt) {
  var sections = ['worldbook'].concat(changedWithIt || []);
  var result = saveData(sections, options),
    refresh = function () {
      // The library also runs what the books in use carry.
      if (typeof syncCardScriptLibrary === 'function') syncCardScriptLibrary();
    };
  if (result && typeof result.then === 'function')
    return result.then(function (value) {
      refresh();
      return value;
    });
  refresh();
  return result;
}
function resetWBViewState(clearSearch) {
  wbViewState.expanded = new Set();
  wbViewState.scrollTop = 0;
  wbViewState.focusCatId = '';
  wbViewState.focusEntryId = '';
  wbViewState.focusOffset = null;
  wbViewState.pendingRestore = false;
  wbViewState.query = '';
  wbViewState.renderLimits = new Map();
  var search = clearSearch && typeof $ === 'function' && $('wb-cat-search');
  if (search) search.value = '';
}
function wbRenderRevision() {
  return typeof _worldBookRevision === 'number' ? _worldBookRevision : 0;
}
function wbSyncRenderCache() {
  var revision = wbRenderRevision();
  if (_wbRenderCache.revision !== revision) {
    _wbRenderCache.revision = revision;
    _wbRenderCache.categories.clear();
  }
}
function wbIdle(callback) {
  if (typeof requestIdleCallback === 'function') return requestIdleCallback(callback, { timeout: 120 });
  return setTimeout(function () {
    callback({
      didTimeout: true,
      timeRemaining: function () {
        return 8;
      },
    });
  }, 0);
}
function wbCategoryDerived(cat) {
  wbSyncRenderCache();
  var id = String((cat && cat.id) || ''),
    entries = cat && Array.isArray(cat.entries) ? cat.entries : [],
    cached = _wbRenderCache.categories.get(id);
  if (
    cached &&
    cached.cat === cat &&
    cached.entries === entries &&
    cached.length === entries.length &&
    cached.name === cat.name &&
    cached.localizedName === cat.localizedName
  )
    return cached;
  cached = {
    cat: cat,
    entries: entries,
    length: entries.length,
    name: cat && cat.name,
    localizedName: cat && cat.localizedName,
    rows: [],
    localizationPending: 0,
    cleanableBlank: 0,
    searches: new Map(),
    ready: false,
    building: false,
  };
  _wbRenderCache.categories.set(id, cached);
  return cached;
}
function scheduleWBCategoryPrewarm(cat) {
  var cached = wbCategoryDerived(cat);
  if (cached.ready || cached.building) return cached;
  cached.building = true;
  cached.localizationPending = wbCategoryNeedsLocalizationRetry(cat) ? 1 : 0;
  cached.cleanableBlank = 0;
  cached.rows = [];
  var revision = _wbRenderCache.revision,
    index = 0,
    entries = cached.entries,
    namesOnly = wbCategoryLocalizesNamesOnly(cat);
  // Search matches the entry's texts first, then every keyword and alias list.
  function searchText(entry) {
    var values = ['name', 'localizedName', 'comment', 'content'].map(function (field) {
      return entry && entry[field];
    });
    ['keys', 'keyAliases', 'secondary_keys', 'secondaryKeyAliases'].forEach(function (field) {
      values = values.concat((entry && entry[field]) || []);
    });
    return values
      .map(function (value) {
        return String(value || '').toLowerCase();
      })
      .join('\n');
  }
  function pump() {
    if (
      _wbRenderCache.revision !== revision ||
      _wbRenderCache.categories.get(String((cat && cat.id) || '')) !== cached
    ) {
      cached.building = false;
      return;
    }
    var end = Math.min(entries.length, index + 64);
    for (var i = index; i < end; i++)
      cached.rows.push({ entry: entries[i], index: i, searchText: searchText(entries[i]) });
    for (var j = index; j < end; j++) {
      var row = entries[j];
      if (entryLocalizationNeedsWork(row, namesOnly)) cached.localizationPending++;
      if (typeof isCleanableCharacterCardBlankEntry === 'function' && isCleanableCharacterCardBlankEntry(cat, row))
        cached.cleanableBlank++;
    }
    index = end;
    if (index < entries.length) {
      wbIdle(pump);
      return;
    }
    cached.ready = true;
    cached.building = false;
    var modal = $('wb-modal');
    if (modal && modal.classList.contains('open')) scheduleWBPrewarmRender();
  }
  wbIdle(pump);
  return cached;
}
function scheduleWBRenderPrewarm(categories) {
  wbSyncRenderCache();
  (Array.isArray(categories) ? categories : (D.worldBook && D.worldBook.categories) || []).forEach(
    scheduleWBCategoryPrewarm
  );
}
function wbFilteredRows(derived, query) {
  if (!derived.ready) return null;
  if (!query) return derived.rows;
  var cached = derived.searches.get(query);
  if (cached) return cached;
  cached = derived.rows.filter(function (row) {
    return row.searchText.indexOf(query) >= 0;
  });
  if (derived.searches.size >= 8) derived.searches.delete(derived.searches.keys().next().value);
  derived.searches.set(query, cached);
  return cached;
}
function wbRenderLimitKey(catId, query) {
  return String(catId) + '|' + String(query || '');
}
function wbRowsForRange(cat, entries, start, end) {
  if (entries) return entries.slice(start, end);
  return ((cat && cat.entries) || []).slice(start, end).map(function (entry, index) {
    return { entry: entry, index: start + index };
  });
}
// The badges after an entry's position, in display order; `silent` marks an entry that no keyword can trigger.
var WB_ENTRY_BADGES = [
  function (e) {
    return e.constant ? '<span class="is-info">常驻</span>' : '';
  },
  function (e) {
    return e.vectorized ? '<span class="is-info">按含义</span>' : '';
  },
  function (e) {
    return e.ignoreBudget ? '<span class="is-warning">忽略预算</span>' : '';
  },
  function (_e, silent) {
    return silent ? '<span class="is-danger">不会触发：没有有效关键词</span>' : '';
  },
  function (e) {
    return e.selective ? '<span class="is-warning">使用次级筛选</span>' : '';
  },
  function (e) {
    return e.probability < 100 ? '<span>概率 ' + Number(e.probability || 0) + '%</span>' : '';
  },
  function (e) {
    return !e.enabled ? '<span class="is-danger">已停用</span>' : '';
  },
  function (e) {
    return e._fromChar ? '<span>来自角色：' + esc(e._fromChar) + '</span>' : '';
  },
];
function wbEntryRenderHtml(cat, row) {
  var e = row.entry || {},
    i = row.index,
    keys = (e.keys || [])
      .map(function (k) {
        return String(k || '').trim();
      })
      .filter(Boolean),
    aliasKeys = (e.keyAliases || [])
      .map(function (k) {
        return String(k || '').trim();
      })
      .filter(Boolean),
    willNotTrigger = !e.constant && !e.vectorized && !keys.length,
    content = String(e.content || ''),
    name = wbEntryDisplayName(e),
    positionLabels = {
      before_char: '角色设定前',
      after_char: '角色设定后',
      before_user: '当前用户消息前',
      em_top: '示例对话前',
      em_bottom: '示例对话后',
      an_top: '作者注记前',
      an_bottom: '作者注记后',
      outlet: '出口 ' + String(e.outletName || '（未命名）'),
    },
    resolvedPosition = wbPosition(e.position),
    positionText =
      resolvedPosition === 'at_depth'
        ? '聊天记录中 · 距最新 ' + wbDepth(e.depth) + ' 条'
        : positionLabels[resolvedPosition] || '角色设定后',
    target = '" data-cat-id="' + escAttr(cat.id) + '" data-entry-index="' + i + '"';
  return (
    '<article class="wb-entry' +
    (e.enabled ? '' : ' is-disabled') +
    '" data-entry-id="' +
    escAttr(e.id || '') +
    '" data-entry-index="' +
    i +
    '"><button type="button" class="wb-entry-main" data-wb-action="edit' +
    target +
    '><span class="wb-entry-name">' +
    esc(name) +
    '</span><span class="wb-keywords">' +
    (keys.length ? esc(keys.join('、')) : '') +
    (aliasKeys.length
      ? '<span class="wb-kw-aliases">' +
        (keys.length ? ' · ' : '') +
        '中文别名 ' +
        esc(aliasKeys.join('、')) +
        '</span>'
      : '') +
    '</span>' +
    (content
      ? '<span class="wb-content">' + esc(content.slice(0, 120)) + (content.length > 120 ? '…' : '') + '</span>'
      : '') +
    '<span class="wb-meta"><span>' +
    esc(positionText) +
    '</span>' +
    WB_ENTRY_BADGES.map(function (badge) {
      return badge(e, willNotTrigger);
    }).join('') +
    '</span></button><button type="button" class="btn text sm danger wb-entry-delete" data-wb-action="delete-entry' +
    target +
    ' aria-label="删除条目 ' +
    escAttr(name) +
    '">删除</button></article>'
  );
}
function ensureWBListEvents() {
  var ct = $('wb-cat-list');
  if (!ct || ct.dataset.wbEvents === '1') return;
  ct.dataset.wbEvents = '1';
  ct.addEventListener('click', function (event) {
    var el = event.target.closest('[data-wb-action]');
    if (!el || !ct.contains(el)) return;
    var action = el.dataset.wbAction,
      catId = el.dataset.catId,
      index = Number(el.dataset.entryIndex);
    if (action !== 'toggle') event.stopPropagation();
    if (action === 'toggle') toggleWBCategory(catId);
    else if (action === 'load-more') loadMoreWBEntries(catId);
    else if (action === 'add-entry') openWBEditor(catId);
    else if (action === 'edit') editWBEntry(catId, index);
    else if (action === 'delete-entry') deleteWBEntry(catId, index);
    else if (action === 'localize') retryWorldBookLocalization(catId);
    else if (action === 'clean') cleanCharacterCardBlankEntries(catId);
    else if (action === 'bind') bindCategory(catId);
    else if (action === 'category-settings') editWBCategorySettings(catId);
    else if (action === 'rename') renameWBCategory(catId);
    else if (action === 'delete-category') deleteWBCategory(catId);
  });
  // The category header is a div so its row can hold the name and summary; keys behave like a button.
  ct.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    var header = event.target.closest('.wb-cat-hd[data-wb-action="toggle"]');
    if (!header || event.target !== header) return;
    event.preventDefault();
    header.click();
  });
}
function wbScrollContainer() {
  var list = $('wb-cat-list');
  return list && list.closest('.modal-body');
}
function captureWBViewState(entryId) {
  var sc = wbScrollContainer();
  if (sc) wbViewState.scrollTop = sc.scrollTop;
  if (!wbViewState.query)
    document.querySelectorAll('.wb-category[data-cat-id]').forEach(function (el) {
      var open = el.querySelector('.wb-cat-body')?.classList.contains('open');
      if (open) wbViewState.expanded.add(el.dataset.catId);
      else wbViewState.expanded.delete(el.dataset.catId);
    });
  var target = entryId
    ? Array.from(document.querySelectorAll('.wb-entry[data-entry-id]')).find(function (el) {
        return el.dataset.entryId === String(entryId);
      })
    : null;
  wbViewState.focusOffset = target && sc ? target.getBoundingClientRect().top - sc.getBoundingClientRect().top : null;
  wbViewState.pendingRestore = true;
}
function returnToWBBrowse() {
  openWBSection('browse');
}
function restoreWBViewState() {
  if (!wbViewState.pendingRestore) return;
  wbViewState.pendingRestore = false;
  requestAnimationFrame(function () {
    var sc = wbScrollContainer(),
      savedOffset = wbViewState.focusOffset,
      target = wbViewState.focusEntryId
        ? Array.from(document.querySelectorAll('.wb-entry[data-entry-id]')).find(function (el) {
            return el.dataset.entryId === String(wbViewState.focusEntryId);
          })
        : null;
    if (sc) sc.scrollTop = wbViewState.scrollTop;
    if (target && sc) {
      requestAnimationFrame(function () {
        var saved = Number(savedOffset);
        if (Number.isFinite(saved)) {
          var delta = target.getBoundingClientRect().top - sc.getBoundingClientRect().top - saved;
          if (Math.abs(delta) > 0.5) sc.scrollTop += delta;
        }
        target.classList.add('return-focus');
        setTimeout(function () {
          target.classList.remove('return-focus');
        }, 900);
        wbViewState.scrollTop = sc.scrollTop;
      });
    }
    wbViewState.focusEntryId = '';
    wbViewState.focusCatId = '';
    wbViewState.focusOffset = null;
  });
}
async function addWBCategory(charId) {
  if (blockDuringGeneration('新建世界书分类')) return;
  var name = await appInput('', '', '新建分类', '分类名称', { okText: '新建分类' });
  if (!name || !name.trim()) return;
  var colors = ['#6366f1', '#8b5cf6', '#3b82f6', '#06b6d4', '#10b981', '#ec4899', '#f59e0b', '#ef4444'];
  // Category names are the host-write key (hostWriteWorldbookCategory rejects duplicates), so a
  // manual create dedupes with the same ' #N' rule the import paths use.
  var base = name.trim(),
    unique = base,
    suffix = 2;
  while (
    (D.worldBook.categories || []).some(function (x) {
      return x && String(x.name || '').trim() === unique;
    })
  )
    unique = base + ' #' + suffix++;
  var cat = {
    id: 'cat_' + uid(),
    name: unique,
    color: colors[Math.floor(Math.random() * colors.length)],
    entries: [],
    boundCharIds: charId ? [String(charId)] : [],
  };
  if (!D.worldBook.categories) D.worldBook.categories = [];
  var oldActive = D.worldBook.activeCategoryId;
  D.worldBook.categories.push(cat);
  D.worldBook.activeCategoryId = cat.id;
  try {
    await persistWorldBookChange();
  } catch (error) {
    D.worldBook.categories = D.worldBook.categories.filter(function (x) {
      return x !== cat;
    });
    D.worldBook.activeCategoryId = oldActive || '';
    toast('分类保存失败：' + error.message, 'err');
    return;
  }
  renderWBAll();
  renderWBSidebar();
  updateChatUI();
  if (charId) toast('分类「' + cat.name + '」已创建并绑定到 ' + getCharName(charId), 'ok');
  else toast('分类「' + cat.name + '」已创建', 'ok');
  return cat;
}

// The characters a category belongs to: those it is bound to and those whose card names it as their own book.
function wbCategoryCharacterIds(cat) {
  var ids = worldBookCategoryBoundCharIds(cat);
  wbCharactersNaming(cat).forEach(function (char) {
    if (!ids.includes(String(char.id))) ids.push(String(char.id));
  });
  return ids;
}
function wbCharactersNaming(cat) {
  return (D.characters || []).filter(function (char) {
    return cat.name && characterPrimaryBookName(char) === cat.name;
  });
}
// Both links decide who uses the book, so choosing characters writes both; the imported original keeps its own
// name for the book. Returns whether a character changed.
function wbSetCategoryCharacters(cat, ids, journal) {
  var changed = false;
  function setWorld(char, name) {
    journal.capture(char.extensions, ['world'], true);
    if (name) char.extensions.world = name;
    else delete char.extensions.world;
    changed = true;
  }
  journal.capture(cat, ['boundCharIds'], true);
  setWorldBookCategoryBoundCharIds(cat, ids);
  wbCharactersNaming(cat).forEach(function (char) {
    if (!ids.includes(String(char.id))) setWorld(char, '');
  });
  // The card a book came with gets it back as its own book.
  var owner = (D.characters || []).find(function (char) {
    return char && cat.ownerCharId && char.id === cat.ownerCharId;
  });
  if (owner && ids.includes(String(owner.id)) && objectRecord(owner.extensions) && !owner.extensions.world)
    setWorld(owner, cat.name);
  return changed;
}
// A category's scope choices: [mode, title, explanation].
var WB_BIND_MODES = [
  ['none', '暂不生效', '保留分类和条目，但聊天时不会使用。'],
  ['global', '全局生效', '所有角色都能使用，包括以后新建的角色。'],
  ['selected', '绑定指定角色', '只有下面勾选的角色能够使用。'],
];
async function bindCategory(catId) {
  if (blockDuringGeneration('修改世界书范围')) return;
  var cat = D.worldBook.categories.find(function (c) {
    return c.id === catId;
  });
  if (!cat) return;
  var chars = (D.characters || []).filter(Boolean),
    bound = wbCategoryCharacterIds(cat),
    isGlobal = (D.worldBook.globalCategoryIds || []).includes(cat.id),
    mode = isGlobal ? 'global' : bound.length ? 'selected' : 'none';
  var charOptions = chars.length
    ? characterBindingOptions(chars, bound)
    : '<div class="hint">还没有可绑定的角色。可以先设为「暂不生效」，创建角色后再回来设置。</div>';
  appPromptMode = 'confirm';
  $('app-prompt-title').textContent = '设置世界书作用范围';
  $('app-prompt-message').classList.add('app-prompt-rich');
  $('app-prompt-message').innerHTML =
    '<div class="wb-bind-heading">分类：<b>' +
    esc(wbCategoryDisplayName(cat)) +
    '</b></div><div class="import-mode-options wb-bind-modes">' +
    WB_BIND_MODES.map(function (row) {
      return (
        '<label class="import-mode-option"><input type="radio" name="wb-bind-mode" value="' +
        row[0] +
        '"' +
        (mode === row[0] ? ' checked' : '') +
        '><span><strong>' +
        row[1] +
        '</strong><small>' +
        row[2] +
        '</small></span></label>'
      );
    }).join('') +
    '</div><div id="wb-bind-character-list" class="wb-bind-character-list">' +
    charOptions +
    '</div>';
  $('app-prompt-field').style.display = 'none';
  $('app-prompt-ok').textContent = '保存';
  openModal('app-prompt-modal');
  var sync = function () {
    var selected = document.querySelector('.modal-overlay input[name="wb-bind-mode"]:checked'),
      list = $('wb-bind-character-list'),
      enabled = selected && selected.value === 'selected';
    if (list) list.hidden = !enabled;
  };
  document.querySelectorAll('.modal-overlay input[name="wb-bind-mode"]').forEach(function (input) {
    input.addEventListener('change', sync);
  });
  sync();
  var ok = await new Promise(function (resolve) {
    appPromptResolver = resolve;
  });
  if (!ok) return;
  function chosenScope() {
    var selectedMode = document.querySelector('.modal-overlay input[name="wb-bind-mode"]:checked'),
      chosenMode = selectedMode ? selectedMode.value : 'none';
    return {
      mode: chosenMode,
      ids:
        chosenMode === 'selected'
          ? Array.from(document.querySelectorAll('#wb-bind-character-list input:checked')).map(function (input) {
              return input.value;
            })
          : [],
    };
  }
  var scope = chosenScope(),
    nextMode = scope.mode,
    selectedIds = scope.ids;
  if (nextMode === 'selected' && !selectedIds.length) {
    toast('请至少选择一个角色，或改为「暂不生效」', 'info');
    return bindCategory(catId);
  }
  var journal = createMutationJournal(),
    charactersChanged = false;
  journal.capture(D.worldBook, ['globalCategoryIds'], true);
  D.worldBook.globalCategoryIds = (D.worldBook.globalCategoryIds || []).filter(function (id) {
    return id !== cat.id;
  });
  if (nextMode === 'global') {
    journal.capture(cat, ['boundCharIds'], true);
    setWorldBookCategoryBoundCharIds(cat, []);
    D.worldBook.globalCategoryIds.push(cat.id);
  } else charactersChanged = wbSetCategoryCharacters(cat, selectedIds, journal);
  journal.seal();
  try {
    await persistWorldBookChange(undefined, charactersChanged ? ['characters'] : []);
  } catch (error) {
    journal.rollback();
    toast('作用范围保存失败，原设置已恢复：' + error.message, 'err');
    return;
  }
  renderWBAll();
  renderWBSidebar();
  updateChatUI();
  toast(
    nextMode === 'global'
      ? '已设为全局生效'
      : nextMode === 'selected'
        ? '已绑定 ' + selectedIds.length + ' 个角色'
        : '已设为暂不生效',
    'ok'
  );
}

async function renameWBCategory(catId) {
  if (blockDuringGeneration('重命名世界书分类')) return;
  const cat = D.worldBook.categories.find((c) => c.id === catId);
  if (!cat) return;
  const name = await appInput('', cat.name, '重命名分类', '分类名称', { okText: '保存名称' });
  if (!name || !name.trim()) return;
  var nextName = name.trim();
  try {
    await hostWriteRenameWorldbook(cat.name, nextName);
  } catch (error) {
    toast('重命名保存失败：' + error.message, 'err');
    return;
  }
  renderWBAll();
  renderWBSidebar();
}

function wbOptionalCategoryNumber(value, min, max, badInput) {
  if (badInput) return undefined;
  var text = String(value == null ? '' : value).trim();
  if (!text) return null;
  var number = Number(text);
  if (!Number.isFinite(number) || Math.floor(number) !== number || number < min || number > max) return undefined;
  return number;
}
// A category's own overrides, in the order they are stored. A blank number or the first choice of a
// switch removes the override, so the category follows the world book settings again.
var WB_CATEGORY_NUMBER_SETTINGS = [
  {
    key: 'scan_depth',
    id: 'wb-category-scan-depth',
    label: '回看消息',
    min: 1,
    max: 100,
    step: 1,
    placeholder: '跟随设置',
    low: '1 条',
    stops: '1,2,3,5,8,10,15,20,30,40,50,75,100,0',
  },
  {
    key: 'token_budget',
    id: 'wb-category-token-budget',
    label: 'Token 上限',
    min: 0,
    max: 262144,
    step: 256,
    placeholder: '不另设',
    low: '512',
    stops: '512,1024,2048,4096,8192,16384,32768,65536,131072,262144,0',
  },
];
var WB_CATEGORY_SWITCH_SETTINGS = [
  {
    key: 'recursive',
    id: 'wb-category-recursive',
    label: '递归扫描',
    choices: [
      ['', '跟随设置'],
      ['true', '开启'],
      ['false', '关闭'],
    ],
    hint: '本分类已激活条目的正文能否继续触发其他条目。',
  },
  {
    key: 'caseSensitive',
    id: 'wb-category-case-sensitive',
    label: '关键词大小写',
    choices: [
      ['', '跟随设置'],
      ['true', '区分'],
      ['false', '不区分'],
    ],
    hint: '主要影响英文；条目自己指定时以条目为准。',
  },
];
function wbCategorySettingsHtml(cat, settings, scriptNames) {
  function choiceHtml(id, label, choices, current, hint) {
    return (
      '<div class="fg segment-field"><div class="segment-field-label">' +
      label +
      '</div><select data-control="segment" aria-label="' +
      label +
      '" id="' +
      id +
      '">' +
      choices
        .map(function (choice) {
          return (
            '<option value="' +
            choice[0] +
            '"' +
            (current === choice[0] ? ' selected' : '') +
            '>' +
            choice[1] +
            '</option>'
          );
        })
        .join('') +
      '</select><div class="hint">' +
      hint +
      '</div></div>'
    );
  }
  function scriptsHtml() {
    if (!scriptNames.length) return '';
    return choiceHtml(
      'wb-category-scripts',
      '书里的脚本',
      [
        ['', '不运行'],
        ['true', '运行'],
      ],
      worldBookScriptsAllowed(cat) ? 'true' : '',
      esc(scriptNames.join('、')) + '。运行后可以读写页面、对话、变量与世界书，也能联网，请只运行你信任的。'
    );
  }
  return (
    '<div class="ui-group field-group">' +
    WB_CATEGORY_NUMBER_SETTINGS.map(function (field) {
      return (
        '<div class="fg slider-field"><div class="slider-hd"><span>' +
        field.label +
        '</span><input class="slider-number" type="number" inputmode="numeric" aria-label="' +
        field.label +
        '" id="' +
        field.id +
        '" min="' +
        field.min +
        '" max="' +
        field.max +
        '" step="' +
        field.step +
        '" value="' +
        (settings[field.key] == null ? '' : escAttr(settings[field.key])) +
        '" placeholder="' +
        field.placeholder +
        '"></div><div class="slider" data-slider-for="' +
        field.id +
        '" data-stops="' +
        field.stops +
        '"></div><div class="slider-ends" aria-hidden="true"><span>' +
        field.low +
        '</span><span>' +
        field.placeholder +
        '</span></div></div>'
      );
    }).join('') +
    WB_CATEGORY_SWITCH_SETTINGS.map(function (field) {
      return choiceHtml(
        field.id,
        field.label,
        field.choices,
        settings[field.key] == null ? '' : String(!!settings[field.key]),
        field.hint
      );
    }).join('') +
    scriptsHtml() +
    '</div>'
  );
}
var _wbCategorySettingsTarget = null,
  _wbCategorySettingsSaving = false;
function clearWBCategoryFieldErrors() {
  document.querySelectorAll('#wb-category-settings-body [aria-invalid]').forEach(function (node) {
    node.removeAttribute('aria-invalid');
  });
  document.querySelectorAll('#wb-category-settings-body .field-error').forEach(function (node) {
    node.remove();
  });
}
function showWBCategoryFieldError(id, message) {
  var input = $(id),
    field = input && input.closest('.fg');
  if (!field) return;
  var note = document.createElement('p');
  note.className = 'hint field-error';
  note.setAttribute('role', 'alert');
  note.textContent = message;
  input.setAttribute('aria-invalid', 'true');
  field.appendChild(note);
  input.addEventListener('input', clearWBCategoryFieldErrors, { once: true });
}
function setWBCategorySettingsSaveState(saving) {
  _wbCategorySettingsSaving = !!saving;
  var modal = $('wb-category-settings-modal');
  if (!modal) return;
  modal.querySelector('.modal-body').inert = _wbCategorySettingsSaving;
  modal.querySelectorAll('.modal-close, .modal-ft button').forEach(function (button) {
    button.disabled = _wbCategorySettingsSaving;
  });
}
registerModalClose('wb-category-settings-modal', {
  canClose: function () {
    return !_wbCategorySettingsSaving;
  },
  onClose: function () {
    _wbCategorySettingsTarget = null;
    clearWBCategoryFieldErrors();
  },
});
function editWBCategorySettings(catId) {
  if (modalSaveInFlight('wb-category-settings-modal')) return;
  if (blockDuringGeneration('修改世界书分类设置')) return;
  var cat = (D.worldBook.categories || []).find(function (row) {
    return row && row.id === catId;
  });
  if (!cat) return;
  var settings = cat.settings && typeof cat.settings === 'object' && !Array.isArray(cat.settings) ? cat.settings : {};
  var scriptNames = worldBookScriptNames(cat),
    body = $('wb-category-settings-body'),
    save = $('wb-category-settings-save');
  _wbCategorySettingsTarget = {
    catId: cat.id,
    scriptNames: scriptNames,
    scriptSignature: worldBookScriptSignature(cat),
  };
  setWBCategorySettingsSaveState(false);
  $('wb-category-settings-title').textContent = '分类设置 · ' + wbCategoryDisplayName(cat);
  body.innerHTML = wbCategorySettingsHtml(cat, settings, scriptNames);
  save.onclick = saveWBCategorySettings;
  openModal('wb-category-settings-modal');
}
function readWBCategorySettingsForm(target) {
  clearWBCategoryFieldErrors();
  var firstInvalid = null,
    numbers = WB_CATEGORY_NUMBER_SETTINGS.map(function (field) {
      var input = $(field.id),
        parsed = wbOptionalCategoryNumber(
          input && input.value,
          field.min,
          field.max,
          !!(input && input.validity && input.validity.badInput)
        );
      if (parsed === undefined) {
        showWBCategoryFieldError(field.id, '请输入允许范围内的整数：' + field.min + '–' + field.max + '。');
        if (!firstInvalid) firstInvalid = input;
      }
      return parsed;
    });
  if (firstInvalid) {
    firstInvalid.scrollIntoView({ block: 'center' });
    firstInvalid.focus({ preventScroll: true });
    return null;
  }
  return {
    values: numbers.concat(
      WB_CATEGORY_SWITCH_SETTINGS.map(function (field) {
        var value = $(field.id) ? $(field.id).value : '';
        return value ? value === 'true' : null;
      })
    ),
    runScripts: target.scriptNames.length ? $('wb-category-scripts').value === 'true' : null,
  };
}
function saveWBCategorySettings() {
  return runModalSave('wb-category-settings-modal', async function () {
    var target = _wbCategorySettingsTarget,
      cat =
        target &&
        (D.worldBook.categories || []).find(function (row) {
          return row && row.id === target.catId;
        });
    if (!cat) return false;
    var form = readWBCategorySettingsForm(target);
    if (!form) return false;
    var settings = cat.settings && typeof cat.settings === 'object' && !Array.isArray(cat.settings) ? cat.settings : {},
      oldHadSettings = Object.prototype.hasOwnProperty.call(cat, 'settings'),
      oldSettings = oldHadSettings ? copyJsonData(cat.settings) : undefined,
      oldAnswer = cat.scriptAnswer,
      next = Object.assign({}, settings);
    WB_CATEGORY_NUMBER_SETTINGS.concat(WB_CATEGORY_SWITCH_SETTINGS).forEach(function (field, index) {
      if (form.values[index] == null) delete next[field.key];
      else next[field.key] = form.values[index];
    });
    cat.settings = Object.keys(next).length ? next : null;
    if (target.scriptNames.length) cat.scriptAnswer = { run: form.runScripts, scripts: target.scriptSignature };
    setWBCategorySettingsSaveState(true);
    try {
      await persistWorldBookChange({ urgent: true });
    } catch (error) {
      if (oldHadSettings) cat.settings = oldSettings;
      else delete cat.settings;
      if (oldAnswer === undefined) delete cat.scriptAnswer;
      else cat.scriptAnswer = oldAnswer;
      toast('分类设置保存失败，原设置已恢复：' + error.message, 'err');
      return false;
    } finally {
      setWBCategorySettingsSaveState(false);
    }
    closeModal('wb-category-settings-modal');
    renderWBAll();
    updateChatUI();
    toast('分类设置已保存', 'ok');
    return true;
  });
}

async function deleteWBCategory(catId) {
  if (blockDuringGeneration('删除世界书分类')) return;
  const cat = D.worldBook.categories.find((c) => c.id === catId);
  if (!cat) return;
  if (
    !(await appConfirm(
      `删除分类「${cat.name}」及其全部 ${cat.entries.length} 个条目？${RECYCLE_BIN_NOTE}`,
      '删除分类',
      '删除'
    ))
  )
    return;
  try {
    await hostWriteDeleteWorldbook(cat.name, { recycle: true });
  } catch (error) {
    toast('删除保存失败，分类已恢复：' + error.message, 'err');
    return;
  }
  renderWBAll();
  renderWBSidebar();
  updateChatUI();
  toast(`分类「${cat.name}」已删除`, 'info');
}
async function cleanCharacterCardBlankEntries(catId) {
  if (blockDuringGeneration('清理空白导入条目')) return;
  var cat = (D.worldBook.categories || []).find(function (row) {
    return row && row.id === catId;
  });
  if (!cat) return;
  var blank = (cat.entries || []).filter(function (entry) {
    return isCleanableCharacterCardBlankEntry(cat, entry);
  });
  if (!blank.length) {
    toast('这个角色卡世界书没有可清理的空白导入条目', 'info');
    return;
  }
  if (
    !(await appConfirm(
      '确认清理「' +
        wbCategoryDisplayName(cat) +
        '」中的 ' +
        blank.length +
        ' 个空白导入条目？\n\n只会清理随角色卡导入、且名称、关键词、正文和备注全部为空的旧记录；不会影响手动创建的占位或其他世界书。',
      '清理空白导入条目',
      '确认清理'
    ))
  )
    return;
  var before = cat.entries.slice(),
    blankSet = new Set(blank);
  cat.entries = cat.entries.filter(function (entry) {
    return !blankSet.has(entry);
  });
  try {
    await persistWorldBookChange({ urgent: true });
  } catch (error) {
    cat.entries = before;
    toast('清理保存失败，原条目已恢复：' + error.message, 'err');
    return;
  }
  renderWBAll();
  renderWBSidebar();
  updateChatUI();
  toast('已清理 ' + blank.length + ' 个空白导入条目', 'ok');
}

function toggleWBCategory(catId) {
  var id = String(catId),
    opening = !wbViewState.expanded.has(id),
    sc = wbScrollContainer();
  if (sc) wbViewState.scrollTop = sc.scrollTop;
  if (opening) wbViewState.expanded.add(id);
  else wbViewState.expanded.delete(id);
  wbViewState.pendingRestore = true;
  renderWBAll();
}
// The rows a category lists for a query: the matching rows, or once indexed all of them; null while the
// index is still being built (a search then waits, the plain list reads the entries directly).
function wbListedRows(derived, query) {
  return query ? wbFilteredRows(derived, query) : derived.ready ? derived.rows : null;
}
function wbListedRowCount(cat, rows) {
  return rows ? rows.length : (cat.entries || []).length;
}
function appendWBEntryBatch(catId, query, start, end) {
  var cat = (D.worldBook.categories || []).find(function (row) {
      return row && String(row.id) === String(catId);
    }),
    ct = $('wb-cat-list');
  if (!cat || !ct || wbViewState.query !== query) return false;
  var derived = scheduleWBCategoryPrewarm(cat),
    entries = wbListedRows(derived, query);
  if (query && !entries) return false;
  // The category's load-more row, which only ever closes its body.
  function loadMoreRow() {
    var category = Array.from(ct.querySelectorAll('.wb-category[data-cat-id]')).find(function (node) {
        return node.dataset.catId === String(catId);
      }),
      body =
        category &&
        Array.from(category.children).find(function (node) {
          return node.classList.contains('wb-cat-body');
        }),
      last = body && body.lastElementChild;
    return last && last.classList.contains('wb-load-more') ? last : null;
  }
  var totalRows = wbListedRowCount(cat, entries),
    more = loadMoreRow(),
    rendered = Number(more && more.dataset.wbRenderedCount),
    from = Math.min(start, totalRows),
    to = Math.min(end, totalRows);
  if (!more || rendered !== from || to <= from) return false;
  more.insertAdjacentHTML(
    'beforebegin',
    wbRowsForRange(cat, entries, from, to)
      .map(function (row) {
        return wbEntryRenderHtml(cat, row);
      })
      .join('')
  );
  if (to >= totalRows) more.remove();
  else {
    more.dataset.wbRenderedCount = String(to);
    var button = more.querySelector('[data-wb-action="load-more"]');
    if (button) button.textContent = '加载更多（已显示 ' + to + ' / ' + totalRows + '）';
  }
  return true;
}
function loadMoreWBEntries(catId) {
  var query = wbViewState.query || '',
    key = wbRenderLimitKey(catId, query),
    current = wbViewState.renderLimits.get(key) || WB_RENDER_BATCH_SIZE,
    next = current + WB_RENDER_BATCH_SIZE,
    sc = wbScrollContainer();
  if (sc) wbViewState.scrollTop = sc.scrollTop;
  wbViewState.renderLimits.set(key, next);
  if (appendWBEntryBatch(catId, query, current, next)) {
    if (sc) sc.scrollTop = wbViewState.scrollTop;
    wbViewState.pendingRestore = false;
    return true;
  }
  wbViewState.pendingRestore = true;
  renderWBAll();
  return false;
}

// ===== WB Entry CRUD =====
function openWBSection(section) {
  var target = $('wb-' + section),
    previous = document.querySelector('#wb-modal [data-wb-tab].active'),
    next = document.querySelector('#wb-modal [data-wb-tab="' + section + '"]');
  var returning = previous === next && target && getComputedStyle(target).display === 'none';
  ['browse', 'import', 'settings'].forEach(function (x) {
    var p = $('wb-' + x);
    if (p) p.style.display = x === section ? '' : 'none';
  });
  $('wb-add').style.display = 'none';
  setWBView(section, '世界书管理');
  document.querySelectorAll('#wb-modal [data-wb-tab]').forEach(function (b) {
    b.classList.toggle('active', b.dataset.wbTab === section);
  });
  if (section === 'browse') renderWBAll();
  if (section === 'settings') loadWBSettings();
  if (returning) revealUiContent(target, 0);
  else revealUiTab(previous, next, target);
}
async function openWBEditor(preselectedCatId) {
  if (!(D.worldBook.categories || []).length) {
    var created = await addWBCategory();
    if (!created) return;
    preselectedCatId = created.id;
  }
  captureWBViewState();
  clearWBForm();
  refreshWBCatSelect();
  var selected = (D.worldBook.categories || []).find(function (cat) {
    return cat && cat.id === preselectedCatId;
  });
  if (selected) $('wb-cat-select').value = selected.id;
  showWBEditor('新建条目');
}
// The editor takes the dialog over: its own title, no tabs, its own actions.
function showWBEditor(title) {
  ['browse', 'import', 'settings'].forEach(function (section) {
    $('wb-' + section).style.display = 'none';
  });
  $('wb-add').style.display = '';
  $('wb-add').parentElement.scrollTop = 0;
  document.querySelectorAll('#wb-modal [data-wb-tab]').forEach(function (button) {
    button.classList.remove('active');
  });
  setWBView('add', title);
  scheduleAutoGrowTextareas($('wb-modal'));
  rememberUnsavedEditorBaseline('wb-modal');
}
function setWBView(view, title) {
  var footer = $('wb-modal').querySelector('.modal-ft'),
    buttons = Array.from(footer.children);
  buttons.forEach(function (button) {
    button.hidden = button.dataset.wbFooter !== view;
  });
  footer.hidden = buttons.every(function (button) {
    return button.hidden;
  });
  $('wb-modal-title').textContent = title;
  $('wb-modal').querySelector('.wb-primary-tabs').hidden = view === 'add';
  syncWBManager();
}
// Fields that only mean something beside another choice are shown with it; their values stay either way.
var WB_FIELD_CONDITIONS = {
  // Secondary keywords left in place still count when a group compares by matches, so they stay in sight.
  selective: function () {
    return $('wb-selective').checked || !!$('wb-secondary').value.trim();
  },
  depth: function () {
    return $('wb-position').value === 'at_depth';
  },
  outlet: function () {
    return $('wb-position').value === 'outlet';
  },
  probability: function () {
    return $('wb-use-probability').checked;
  },
  group: function () {
    return !!$('wb-group').value.trim();
  },
  'min-activations': function () {
    return Number($('wb-min-activations').value) > 0;
  },
};
function syncWBManager() {
  var modal = $('wb-modal');
  modal.querySelectorAll('[data-wb-when]').forEach(function (field) {
    // A field that was just refused stays in sight whatever hides it otherwise.
    field.hidden = !WB_FIELD_CONDITIONS[field.dataset.wbWhen]() && !field.querySelector('[aria-invalid]');
  });
  modal.querySelectorAll('[data-checked-in]').forEach(function (node) {
    var box = $(node.dataset.checkedIn),
      names = Array.from(box.querySelectorAll('input:checked'), function (input) {
        return input.nextElementSibling.textContent;
      });
    setTextIfChanged(node, names.join('、') || box.dataset.empty);
  });
  syncFieldRows(modal);
}
function setupWBManager() {
  setWBView('browse', '世界书管理');
  watchPage($('wb-modal'), syncWBManager);
}
function cancelWBEditor() {
  clearWBForm();
  returnToWBBrowse();
}
function wbEditorIsOpen() {
  var modal = $('wb-modal'),
    editor = $('wb-add');
  return !!(modal && modal.classList.contains('open') && editor && editor.style.display !== 'none');
}
// Leaving the entry editor for the list or another section asks first when the entry has unsaved changes.
function handleWBBack() {
  if (!wbEditorIsOpen()) return false;
  discardEditorAfterConfirm('wb-modal', cancelWBEditor);
  return true;
}
function selectWBSection(section) {
  if (!wbEditorIsOpen()) return openWBSection(section);
  discardEditorAfterConfirm('wb-modal', function () {
    openWBSection(section);
  });
}
// Dismissing the dialog from the entry editor steps back to the list; closing it resets the view.
registerModalClose('wb-modal', {
  dismiss: function () {
    return handleWBBack();
  },
  afterHide: function () {
    resetWBModalView();
  },
});
function resetWBModalView() {
  cancelWBPrewarmRender();
  clearWBForm();
  resetWBViewState(true);
  openWBSection('browse');
}
// Keys are stored joined by ', ', but a regex key may contain commas (/\d{1,3}人/). Peel off
// whole /pattern/flags tokens - the grammar wbParseRegexPattern accepts, escaped slashes included -
// before splitting the rest on commas, typed as , or ，, so a regex key survives an edit round trip. Keys the
// form did not change stay as they are: an imported key may itself contain ，.
var WB_REGEX_KEY_TOKEN = /^\/(?:\\[\s\S]|[^\\/])+\/[gimsuy]*(?=\s*(?:[,，]|$))/;
function wbEditorKeyList(value, stored) {
  var rest = String(value || '').trim(),
    keys = [];
  if (stored && rest === stored.join(', ').trim()) return stored.slice();
  while (rest) {
    rest = rest.replace(/^[\s,，]+/, '');
    if (!rest) break;
    var token = rest.charAt(0) === '/' ? rest.match(WB_REGEX_KEY_TOKEN) : null;
    if (token) {
      keys.push(token[0]);
      rest = rest.slice(token[0].length);
      continue;
    }
    var comma = rest.search(/[,，]/),
      plain = (comma < 0 ? rest : rest.slice(0, comma)).trim();
    if (plain) keys.push(plain);
    rest = comma < 0 ? '' : rest.slice(comma + 1);
  }
  return keys;
}
// One field per kind of filter item. A name stands for "any one of these"; a leading + means it must match and a leading
// ! that it must not. When every item is excluded the switch says so and the names stay plain.
var WB_FILTER_FIELDS = [
    ['wb-character-filter', 'character'],
    ['wb-character-filter-tags', 'tag'],
    ['wb-character-filter-personas', 'persona'],
  ],
  WB_FILTER_MARKS = { '+': 'required', '＋': 'required', '!': 'excluded', '！': 'excluded' };
function wbCharacterFilterText(filter, type) {
  var plain = wbCharacterFilterExcludes(filter);
  return (wbCharacterFilter(filter) || [])
    .filter(function (item) {
      return item.type === type;
    })
    .map(function (item) {
      return (plain || item.state === 'oneOf' ? '' : item.state === 'required' ? '+' : '!') + item.name;
    })
    .join(', ');
}
// A field the form did not change keeps its stored items: an imported name may itself hold a comma or a mark. Flipping
// the switch restates them.
function wbCharacterFilterFromEditor(stored) {
  var exclude = $('wb-character-filter-exclude').checked,
    flipped = exclude !== wbCharacterFilterExcludes(stored);
  return wbCharacterFilter(
    WB_FILTER_FIELDS.flatMap(function (row) {
      var value = $(row[0]).value;
      if (value.trim() === wbCharacterFilterText(stored, row[1]).trim())
        return (wbCharacterFilter(stored) || [])
          .filter(function (item) {
            return item.type === row[1];
          })
          .map(function (item) {
            return flipped ? Object.assign({}, item, { state: exclude ? 'excluded' : 'oneOf' }) : item;
          });
      return value.split(/[,，]/).map(function (text) {
        text = text.trim();
        var state = WB_FILTER_MARKS[text.charAt(0)];
        return { type: row[1], name: state ? text.slice(1) : text, state: exclude ? 'excluded' : state || 'oneOf' };
      });
    })
  );
}
var WB_SCAN_SOURCE_FIELDS = [
  ['wb-match-persona-description', 'matchPersonaDescription'],
  ['wb-match-character-description', 'matchCharacterDescription'],
  ['wb-match-character-personality', 'matchCharacterPersonality'],
  ['wb-match-character-depth-prompt', 'matchCharacterDepthPrompt'],
  ['wb-match-scenario', 'matchScenario'],
  ['wb-match-creator-notes', 'matchCreatorNotes'],
];
var WB_TRIGGER_FIELDS = [
  ['wb-trigger-normal', 'normal'],
  ['wb-trigger-continue', 'continue'],
  ['wb-trigger-regenerate', 'regenerate'],
  ['wb-trigger-swipe', 'swipe'],
  ['wb-trigger-impersonate', 'impersonate'],
  ['wb-trigger-quiet', 'quiet'],
];
function setWBScanSourceEditor(entry) {
  WB_SCAN_SOURCE_FIELDS.forEach(function (row) {
    var node = $(row[0]);
    if (node) node.checked = !!(entry && entry[row[1]] === true);
  });
}
function wbScanSourcesFromEditor() {
  var out = {};
  WB_SCAN_SOURCE_FIELDS.forEach(function (row) {
    out[row[1]] = !!($(row[0]) && $(row[0]).checked);
  });
  return out;
}
function setWBTriggerEditor(list) {
  var selected = wbGenerationTriggerList(list);
  WB_TRIGGER_FIELDS.forEach(function (row) {
    var node = $(row[0]);
    if (node) node.checked = selected.indexOf(row[1]) >= 0;
  });
}
function wbTriggerListFromEditor() {
  return WB_TRIGGER_FIELDS.filter(function (row) {
    return $(row[0]) && $(row[0]).checked;
  }).map(function (row) {
    return row[1];
  });
}
// The trigger strategy is one three-way choice, so constant and vector can never both be on.
function wbTriggerModeForEntry(entry) {
  return entry && entry.constant ? 'constant' : entry && entry.vectorized ? 'vector' : 'keyword';
}
function wbEntryScanDepthFromEditor() {
  var raw = String($('wb-entry-scan-depth').value || '').trim();
  if (!raw) return null;
  var value = Math.floor(wbNumber(raw, 0));
  return value >= 0 ? Math.min(1000, value) : null;
}
function setWBDelayUntilRecursionEditor(value) {
  var input = $('wb-delay-until-recursion');
  if (!input) return;
  var display = value === true ? 1 : Math.max(0, wbNumber(value, 0));
  input.value = String(display);
  input.dataset.originalDisplay = String(display);
  input.dataset.originalValue = value === undefined ? '' : JSON.stringify(value);
}
function wbDelayUntilRecursionFromEditor() {
  var input = $('wb-delay-until-recursion');
  if (!input) return 0;
  var display = String(input.value || '').trim() || '0';
  if (input.dataset.originalValue !== '' && display === input.dataset.originalDisplay) {
    try {
      return JSON.parse(input.dataset.originalValue);
    } catch {
      // Not JSON: keep the fallback value.
    }
  }
  return Math.floor(Math.max(0, wbNumber(display, 0)));
}
function clearWBForm() {
  $('wb-edit-id').value = '';
  $('wb-edit-cat-id').value = '';
  $('wb-name').value = '';
  $('wb-keys').value = '';
  $('wb-content').value = '';
  $('wb-comment').value = '';
  $('wb-trigger-mode').value = 'keyword';
  $('wb-position').value = 'after_char';
  $('wb-depth').value = WB_DEFAULT_DEPTH;
  $('wb-order').value = 100;
  $('wb-probability').value = 100;
  $('wb-outlet-name').value = '';
  $('wb-ignore-budget').checked = false;
  $('wb-use-probability').checked = true;
  $('wb-case-sensitive').value = '';
  $('wb-match-whole-words').value = '';
  $('wb-role').value = 'system';
  setWBDelayUntilRecursionEditor(undefined);
  $('wb-selective').checked = false;
  $('wb-secondary').value = '';
  $('wb-selective-logic').value = '0';
  $('wb-entry-scan-depth').value = '';
  setWBScanSourceEditor(null);
  setWBTriggerEditor([]);
  $('wb-prevent-recursion').checked = false;
  $('wb-exclude-recursion').checked = false;
  $('wb-enabled').checked = true;
  $('wb-character-filter').value = '';
  $('wb-character-filter-tags').value = '';
  $('wb-character-filter-exclude').checked = false;
  $('wb-sticky').value = 0;
  $('wb-cooldown').value = 0;
  $('wb-delay').value = 0;
  $('wb-group').value = '';
  $('wb-group-weight').value = 100;
  $('wb-group-override').checked = false;
  $('wb-use-group-scoring').value = '';
  $('wb-automation-id').value = '';
  $('wb-add-status').innerHTML = '';
}

function refreshWBCatSelect() {
  var sel = $('wb-cat-select');
  if (!sel) return;
  var h = '';
  (D.worldBook.categories || []).forEach(function (cat) {
    h += '<option value=\"' + cat.id + '\">' + esc(cat.name) + '</option>';
  });
  sel.innerHTML = h || '<option value=\"\">无分类</option>';
}

// The selective-logic spellings the editor's choices stand for; anything else shows as AND ANY ('0').
var WB_SELECTIVE_LOGIC_CHOICES = new Map([
  ['1', '1'],
  ['notall', '1'],
  ['2', '2'],
  ['notany', '2'],
  ['3', '3'],
  ['andall', '3'],
  ['all', '3'],
]);
function wbOptionalBooleanText(value) {
  return value == null ? '' : String(!!value);
}
// How the entry editor shows a stored entry, field by field in the order they are filled: [element id,
// property, value]. A row without an id fills a group of fields through its own setter.
var WB_ENTRY_EDITOR_VIEW = [
  ['wb-name', 'value', (e) => e.name || ''],
  ['wb-keys', 'value', (e) => (e.keys || []).join(', ')],
  ['wb-content', 'value', (e) => e.content || ''],
  ['wb-comment', 'value', (e) => e.comment || ''],
  ['wb-trigger-mode', 'value', (e) => wbTriggerModeForEntry(e)],
  ['wb-position', 'value', (e) => wbPosition(e.position)],
  ['wb-depth', 'value', (e) => wbDepth(e.depth)],
  ['wb-order', 'value', (e) => e.order ?? 100],
  ['wb-outlet-name', 'value', (e) => String(e.outletName || '')],
  ['wb-ignore-budget', 'checked', (e) => e.ignoreBudget === true],
  ['wb-probability', 'value', (e) => e.probability ?? 100],
  ['wb-use-probability', 'checked', (e) => e.useProbability !== false],
  ['wb-case-sensitive', 'value', (e) => wbOptionalBooleanText(e.caseSensitive)],
  ['wb-match-whole-words', 'value', (e) => wbOptionalBooleanText(e.matchWholeWords)],
  [
    'wb-role',
    'value',
    (e) => (['system', 'user', 'assistant'].includes(String(e.role || '')) ? String(e.role) : 'system'),
  ],
  ['', '', (e) => setWBDelayUntilRecursionEditor(e.delayUntilRecursion)],
  ['wb-selective', 'checked', (e) => !!e.selective],
  ['wb-secondary', 'value', (e) => (e.secondary_keys || []).join(', ')],
  [
    'wb-selective-logic',
    'value',
    (e) =>
      WB_SELECTIVE_LOGIC_CHOICES.get(
        String(e.selectiveLogic == null ? 0 : e.selectiveLogic)
          .toLowerCase()
          .replace(/[\s_-]+/g, '')
      ) || '0',
  ],
  ['wb-entry-scan-depth', 'value', (e) => (e.scanDepth == null ? '' : String(Math.max(0, wbNumber(e.scanDepth, 0))))],
  ['', '', (e) => setWBScanSourceEditor(e)],
  ['', '', (e) => setWBTriggerEditor(e.triggers)],
  ['wb-prevent-recursion', 'checked', (e) => !!e.preventRecursion],
  ['wb-exclude-recursion', 'checked', (e) => !!e.excludeRecursion],
  ['wb-character-filter', 'value', (e) => wbCharacterFilterText(e.characterFilter, 'character')],
  ['wb-character-filter-tags', 'value', (e) => wbCharacterFilterText(e.characterFilter, 'tag')],
  ['wb-character-filter-personas', 'value', (e) => wbCharacterFilterText(e.characterFilter, 'persona')],
  ['wb-character-filter-exclude', 'checked', (e) => wbCharacterFilterExcludes(e.characterFilter)],
  ['wb-sticky', 'value', (e) => Math.max(0, Number(e.sticky) || 0)],
  ['wb-cooldown', 'value', (e) => Math.max(0, Number(e.cooldown) || 0)],
  ['wb-delay', 'value', (e) => Math.max(0, Number(e.delay) || 0)],
  ['wb-group', 'value', (e) => String(e.group || '')],
  ['wb-group-weight', 'value', (e) => Math.max(1, Number(e.groupWeight) || 100)],
  ['wb-group-override', 'checked', (e) => !!e.groupOverride],
  ['wb-use-group-scoring', 'value', (e) => wbOptionalBooleanText(e.useGroupScoring)],
  ['wb-automation-id', 'value', (e) => String(e.automationId || '')],
  ['wb-enabled', 'checked', (e) => e.enabled !== false],
];
function fillWBEntryEditor(e) {
  WB_ENTRY_EDITOR_VIEW.forEach(function (row) {
    if (!row[0]) row[2](e);
    else $(row[0])[row[1]] = row[2](e);
  });
}
function editWBEntry(catId, entryIdx) {
  const cat = D.worldBook.categories.find((c) => c.id === catId);
  if (!cat) return;
  const e = cat.entries[entryIdx];
  if (!e) return;
  captureWBViewState(e.id);
  wbViewState.expanded.add(String(catId));
  wbViewState.focusCatId = String(catId);
  wbViewState.focusEntryId = String(e.id || '');
  $('wb-edit-id').value = entryIdx;
  $('wb-edit-cat-id').value = catId;
  fillWBEntryEditor(e);
  refreshWBCatSelect();
  $('wb-cat-select').value = catId;
  showWBEditor('编辑条目');
}

function saveWBEntry() {
  return runModalSave('wb-modal', commitWBEntryEditor);
}
// Saving the entry editor: the form is checked, the entry is built over the stored one so every field
// the editor does not own is kept, and it is committed to its category. A failed save restores the
// categories and leaves the form as it was.
var commitWBEntryEditor = (function () {
  var DEPTH_DECORATORS = ['depth', 'instruct_depth', 'reverse_depth', 'reverse_instruct_depth'],
    DEPTH_FIELDS = ['decoratorDepth', 'instructDepth', 'reverseDepth', 'reverseInstructDepth'];
  function trimmedText(id) {
    return String($(id).value || '').trim();
  }
  function optionalBoolean(id) {
    return $(id).value === '' ? null : $(id).value === 'true';
  }
  function wholeNumber(id, min, fallback) {
    return Math.floor(Math.max(min, wbNumber($(id).value, fallback)));
  }
  // The target category and the required fields, or null once the user has been told what is missing.
  function readCheckedForm() {
    const catId = $('wb-cat-select').value || $('wb-edit-cat-id').value || D.worldBook.categories[0]?.id;
    if (!catId) {
      toast('请先创建分类', 'err');
      return null;
    }
    const cat = D.worldBook.categories.find((c) => c.id === catId);
    if (!cat) {
      toast('分类不存在', 'err');
      return null;
    }
    const form = {
      catId: catId,
      cat: cat,
      keys: $('wb-keys').value.trim(),
      // Blank-only content is rejected, but saved content keeps its own leading and trailing whitespace.
      content: $('wb-content').value,
      triggerMode: $('wb-trigger-mode').value,
      position: $('wb-position').value,
      outletName: trimmedText('wb-outlet-name'),
    };
    // Content that starts with decorators is stored like an imported entry's: parsed, without those lines.
    const decorators = parseWorldBookDecorators(form.content);
    if (decorators.lines.length) form.decorators = decorators;
    if (!decorators.content.trim()) {
      toast('请填写内容', 'err');
      return null;
    }
    if (!form.keys && form.triggerMode === 'keyword') {
      toast('请填写关键词，或把触发策略改为「常驻」或「按含义」', 'err');
      return null;
    }
    if (form.position === 'outlet' && !form.outletName) {
      toast('加入位置选为「命名出口」时，必须填写出口名称', 'err');
      return null;
    }
    return form;
  }
  // Where the editor opened its entry; `entry` is null for a new entry or one no longer at that place.
  function openedEntry() {
    const catId = $('wb-edit-cat-id').value,
      index = parseInt($('wb-edit-id').value);
    const cat = catId ? D.worldBook.categories.find((c) => c.id === catId) : null;
    return {
      catId: catId,
      index: index,
      cat: cat,
      entry: cat && index >= 0 && index < cat.entries.length ? cat.entries[index] : null,
    };
  }
  // The submitted values that decide which stored decorators still apply.
  function readPlacement() {
    return {
      depth: wbDepth($('wb-depth').value),
      role: ['system', 'user', 'assistant'].includes($('wb-role').value) ? $('wb-role').value : 'system',
      scanDepth: wbEntryScanDepthFromEditor(),
      wholeWords: optionalBoolean('wb-match-whole-words'),
    };
  }
  function buildEntry(form, original, placement) {
    return Object.assign(
      original ? copyJsonData(original) : { id: uid() },
      {
        keys: wbEditorKeyList(form.keys, original && original.keys),
        content: form.content,
        name: $('wb-name').value.trim(),
        comment: $('wb-comment').value.trim(),
        position: form.position,
        depth: placement.depth,
        order: wbNumber($('wb-order').value, 100),
        outletName: form.outletName,
        ignoreBudget: $('wb-ignore-budget').checked,
        probability: wbClamp(wbNumber($('wb-probability').value, 100), 0, 100),
        useProbability: $('wb-use-probability').checked,
        caseSensitive: optionalBoolean('wb-case-sensitive'),
        matchWholeWords: placement.wholeWords,
        delayUntilRecursion: wbDelayUntilRecursionFromEditor(),
        role: placement.role,
        constant: form.triggerMode === 'constant',
        vectorized: form.triggerMode === 'vector',
        selective: $('wb-selective').checked,
        secondary_keys: wbEditorKeyList($('wb-secondary').value, original && original.secondary_keys),
        selectiveLogic: wbNumber($('wb-selective-logic').value, 0),
        scanDepth: placement.scanDepth,
        triggers: wbTriggerListFromEditor(),
        preventRecursion: $('wb-prevent-recursion').checked,
        excludeRecursion: $('wb-exclude-recursion').checked,
        characterFilter: wbCharacterFilterFromEditor(original && original.characterFilter),
        sticky: wholeNumber('wb-sticky', 0, 0),
        cooldown: wholeNumber('wb-cooldown', 0, 0),
        delay: wholeNumber('wb-delay', 0, 0),
        group: trimmedText('wb-group'),
        groupWeight: wholeNumber('wb-group-weight', 1, 100),
        groupOverride: !!trimmedText('wb-group') && $('wb-group-override').checked,
        useGroupScoring: optionalBoolean('wb-use-group-scoring'),
        enabled: $('wb-enabled').checked,
        automationId: trimmedText('wb-automation-id'),
      },
      wbScanSourcesFromEditor()
    );
  }
  // Drops each decorator group (a @@ line with its @@@ fallbacks) that names one of `names`.
  function removeDecoratorGroups(entry, names) {
    var remove = new Set(names),
      groups = [],
      current = null;
    (Array.isArray(entry.decoratorLines) ? entry.decoratorLines : []).forEach(function (line) {
      var match = String(line || '')
          .trim()
          .match(/^(@@@?)([a-z_]+)/i),
        row = {
          line: line,
          name: match ? String(match[2] || '').toLowerCase() : '',
          fallback: !!(match && match[1] === '@@@'),
        };
      if (row.fallback && current) current.push(row);
      else {
        current = [row];
        groups.push(current);
      }
    });
    entry.decoratorLines = groups
      .filter(function (group) {
        return !group.some(function (row) {
          return remove.has(row.name);
        });
      })
      .reduce(function (all, group) {
        return all.concat(
          group.map(function (row) {
            return row.line;
          })
        );
      }, []);
  }
  // When a visible value changes, the old decorator group that would otherwise keep overriding it goes.
  function dropOverriddenDecorators(entry, original, position, placement) {
    var placementChanged = position !== wbPosition(original.position),
      depthChanged = placement.depth !== wbDepth(original.depth),
      roleChanged = placement.role !== String(original.role || 'system'),
      scanChanged =
        placement.scanDepth !== (original.scanDepth == null ? null : Math.max(0, wbNumber(original.scanDepth, 0)));
    if (placementChanged) {
      removeDecoratorGroups(entry, ['position'].concat(DEPTH_DECORATORS));
      DEPTH_FIELDS.concat(['characterPosition', 'characterPositionFallbacks']).forEach(function (field) {
        delete entry[field];
      });
      entry.sourcePosition = position;
    } else if (depthChanged) {
      removeDecoratorGroups(entry, DEPTH_DECORATORS);
      DEPTH_FIELDS.forEach(function (field) {
        delete entry[field];
      });
    }
    if (roleChanged) removeDecoratorGroups(entry, ['role']);
    if (scanChanged) {
      removeDecoratorGroups(entry, ['scan_depth', 'instruct_scan_depth']);
      delete entry.instructScanDepth;
    }
  }
  // Decorators typed into the content join the stored ones, replacing those they repeat.
  function applyTypedDecorators(entry, typed, position) {
    var names = typed.lines
      .map(function (line) {
        return line
          .trim()
          .match(/^@@@?([a-z_]+)/i)[1]
          .toLowerCase();
      })
      .filter(function (name) {
        return name !== 'additional_keys';
      });
    removeDecoratorGroups(entry, names);
    if (entry.sourcePosition == null) entry.sourcePosition = position;
    entry.content = typed.content;
    applyWorldBookDecorators(entry, parseWorldBookDecorators(typed.lines.concat(entry.decoratorLines).join('\n')));
  }
  // Keeps the imported original and the localized aliases of keywords that are still there.
  function keepOriginalSources(entry, original) {
    entry._raw = original._raw || original;
    [
      ['keys', 'keyAliases', 'keyAliasMap'],
      ['secondary_keys', 'secondaryKeyAliases', 'secondaryKeyAliasMap'],
    ].forEach(function (fields) {
      if (!original[fields[2]]) return;
      var pruned = wbPruneKeyAliases(original[fields[1]], original[fields[2]], original[fields[0]], entry[fields[0]]);
      entry[fields[1]] = pruned.aliases;
      entry[fields[2]] = pruned.map;
    });
  }
  return async function commitWBEntryEditor() {
    if (blockDuringGeneration('保存世界书条目')) return;
    const form = readCheckedForm();
    if (!form) return;
    const catId = form.catId,
      cat = form.cat,
      opened = openedEntry(),
      original = opened.entry,
      placement = readPlacement(),
      entry = buildEntry(form, original, placement);
    if (original) {
      dropOverriddenDecorators(entry, original, form.position, placement);
      keepOriginalSources(entry, original);
    }
    if (form.decorators) applyTypedDecorators(entry, form.decorators, form.position);

    var beforeCategories = copyJsonData(D.worldBook.categories),
      updated = !!original;
    if (updated) {
      if (opened.catId === catId) {
        opened.cat.entries[opened.index] = entry;
      } else {
        opened.cat.entries.splice(opened.index, 1);
        cat.entries.push(entry);
      }
    } else {
      cat.entries.push(entry);
    }

    try {
      await persistWorldBookChange();
    } catch (error) {
      D.worldBook.categories = beforeCategories;
      toast('条目保存失败，编辑内容仍保留：' + error.message, 'err');
      return;
    }
    if (form.decorators) fillWBEntryEditor(entry);
    toast((updated ? '条目已更新' : '条目已添加') + (form.decorators ? '，开头的 @@ 指令已生效' : ''), 'ok');
    wbViewState.expanded.add(String(catId));
    wbViewState.focusCatId = String(catId);
    wbViewState.focusEntryId = String(entry.id || '');
    $('wb-edit-id').value = String(
      cat.entries.findIndex(function (row) {
        return row && row.id === entry.id;
      })
    );
    $('wb-edit-cat-id').value = catId;
    $('wb-add-status').innerHTML = '<p class="status-line ok">' + uiIcon('check') + ' 已保存，可继续编辑</p>';
    renderWBSidebar();
    updateChatUI();
    setWBView('add', '编辑条目');
    rememberUnsavedEditorBaseline('wb-modal');
  };
})();

async function deleteWBEntry(catId, entryIdx) {
  if (blockDuringGeneration('删除世界书条目')) return;
  const cat = D.worldBook.categories.find((c) => c.id === catId);
  if (!cat) return;
  if (entryIdx < 0 || entryIdx >= cat.entries.length) return;
  var removed = cat.entries.splice(entryIdx, 1)[0];
  try {
    await persistWorldBookChange();
  } catch (error) {
    cat.entries.splice(entryIdx, 0, removed);
    toast('删除保存失败，条目已恢复：' + error.message, 'err');
    return;
  }
  renderWBAll();
  renderWBSidebar();
  updateChatUI();
  toast('条目已删除', 'info');
}

// The world book list: every category with its scope and status, and for an open category (or any
// category matching a search) its actions and entries, rendered in batches.
var renderWBAll = (function () {
  function scopeText(isGlobal, boundIds) {
    if (isGlobal) return '全局';
    if (!boundIds.length) return '未生效';
    return boundIds.length === 1 ? '绑定 ' + getCharName(boundIds[0]) : '已绑定 ' + boundIds.length + ' 个角色';
  }
  // The character a character-card category came from, even after that character was deleted.
  function sourceName(cat) {
    if (cat.sourceType !== 'character_card') return '';
    if (
      (D.characters || []).find(function (char) {
        return char && char.id === cat.ownerCharId;
      })
    )
      return getCharName(cat.ownerCharId);
    return String(
      (cat.entries || []).find(function (entry) {
        return entry && entry._fromChar;
      })?._fromChar || '已删除角色'
    );
  }
  function headerHtml(cat, view, target) {
    return (
      '<section class="wb-category"' +
      target +
      '><div class="wb-cat-hd' +
      (view.showEntries ? ' open' : '') +
      '" data-wb-action="toggle"' +
      target +
      ' role="button" tabindex="0" aria-expanded="' +
      view.showEntries +
      '"><span class="cat-arrow" aria-hidden="true"></span><span class="cat-main"><span class="cat-name">' +
      esc(wbCategoryDisplayName(cat)) +
      '</span><span class="cat-meta">' +
      (cat.entries || []).length +
      ' 条 · <span class="cat-scope' +
      (view.isGlobal || view.boundIds.length ? '' : ' is-off') +
      '">' +
      esc(view.scopeText) +
      '</span>' +
      (view.sourceName ? ' · 来自角色卡：' + esc(view.sourceName) : '') +
      (view.localizationPending ? ' · <span class="cat-flag">待补全汉化 ' + view.localizationPending + '</span>' : '') +
      (view.cleanableBlank ? ' · <span class="cat-flag">空白导入记录 ' + view.cleanableBlank + '</span>' : '') +
      '</span></span></div>'
    );
  }
  function actionsHtml(view, target) {
    function button(className, action, label, title) {
      return (
        '<button type="button" class="' +
        className +
        '" data-wb-action="' +
        action +
        '"' +
        target +
        (title ? ' title="' + title + '"' : '') +
        '>' +
        label +
        '</button>'
      );
    }
    return (
      '<div class="wb-cat-actions">' +
      button('btn text accent sm', 'add-entry', '添加条目') +
      button('btn text sm', 'bind', '作用范围') +
      button('btn text sm', 'category-settings', '分类设置') +
      button('btn text sm', 'rename', '重命名') +
      (view.localizationPending
        ? button(
            'btn text sm',
            'localize',
            '补全汉化 ' + view.localizationPending,
            '只重新处理未完成的中文名称和触发词'
          )
        : '') +
      (view.cleanableBlank
        ? button(
            'btn text sm danger',
            'clean',
            '清理空白 ' + view.cleanableBlank,
            '只清理随角色卡导入且内容全空的旧条目'
          )
        : '') +
      button('btn text sm danger', 'delete-category', '删除分类') +
      '</div>'
    );
  }
  function entriesHtml(cat, view, query, target) {
    if (view.indexPending) return '<p class="wb-cat-note">正在建立搜索索引…</p>';
    if (view.derived.ready && !view.entries.length) return '<p class="wb-cat-note">这个分类还没有条目。</p>';
    var limit = wbViewState.renderLimits.get(wbRenderLimitKey(cat.id, query)) || WB_RENDER_BATCH_SIZE,
      totalRows = wbListedRowCount(cat, view.entries),
      visibleRows = wbRowsForRange(cat, view.entries, 0, Math.min(limit, totalRows)),
      h = '';
    visibleRows.forEach(function (row) {
      h += wbEntryRenderHtml(cat, row);
    });
    if (totalRows > visibleRows.length)
      h +=
        '<div class="wb-load-more" data-wb-rendered-count="' +
        visibleRows.length +
        '"><button type="button" class="btn text sm" data-wb-action="load-more"' +
        target +
        '>加载更多（已显示 ' +
        visibleRows.length +
        ' / ' +
        totalRows +
        '）</button></div>';
    return h;
  }
  // The category's markup, or '' when a search has no match in it.
  function categoryHtml(cat, query) {
    var derived = scheduleWBCategoryPrewarm(cat),
      view = {
        derived: derived,
        entries: wbListedRows(derived, query),
        indexPending: !!query && !derived.ready,
        showEntries: wbViewState.expanded.has(String(cat.id)) || !!query,
        localizationPending: derived.ready ? derived.localizationPending : 0,
        cleanableBlank: derived.ready ? derived.cleanableBlank : 0,
        boundIds: wbCategoryCharacterIds(cat),
      };
    view.isGlobal = (D.worldBook.globalCategoryIds || []).includes(cat.id);
    view.scopeText = scopeText(view.isGlobal, view.boundIds);
    view.sourceName = sourceName(cat);
    var target = ' data-cat-id="' + escAttr(cat.id) + '"';
    if (query && !view.indexPending && !view.entries.length) return '';
    var h = headerHtml(cat, view, target);
    if (!view.showEntries) return h + '</section>';
    return (
      h +
      '<div class="wb-cat-body open">' +
      actionsHtml(view, target) +
      entriesHtml(cat, view, query, target) +
      '</div></section>'
    );
  }
  return function renderWBAll() {
    var q = ($('wb-cat-search')?.value || '').toLowerCase();
    var ct = $('wb-cat-list');
    if (!ct) return;
    ensureWBListEvents();
    if (wbViewState.query !== q) {
      wbViewState.query = q;
      wbViewState.renderLimits = new Map();
    }
    var cats = D.worldBook.categories || [];
    if (!cats.length) {
      ct.innerHTML =
        '<div class="ui-empty"><strong>还没有世界书</strong><p>新建分类后添加条目，或在「导入」页导入世界书 JSON。</p></div>';
      return;
    }
    var h = '',
      renderedCategories = 0;
    cats.forEach(function (cat) {
      var html = categoryHtml(cat, q);
      if (!html) return;
      renderedCategories++;
      h += html;
    });
    if (q && !renderedCategories)
      h = '<div class="ui-empty"><strong>没有匹配的条目</strong><p>换个关键词，或清空搜索查看全部分类。</p></div>';
    ct.innerHTML = h;
    restoreWBViewState();
  };
})();

async function clearWB() {
  if (blockDuringGeneration('清空世界书')) return;
  var categories = D.worldBook.categories || [],
    entryCount = categories.reduce(function (total, cat) {
      return total + ((cat && cat.entries) || []).length;
    }, 0);
  if (
    !(await appConfirm(
      '清空全部 ' +
        categories.length +
        ' 个世界书分类和 ' +
        entryCount +
        ' 条内容？\n\n随角色卡导入的分类也会一并删除，角色卡不受影响。' +
        RECYCLE_BIN_NOTE,
      '清空世界书',
      '清空全部'
    ))
  )
    return;
  var journal = createMutationJournal();
  try {
    // What names a book anywhere loses that name with it.
    await ensureAllChatBoxes();
    var recycled = D.worldBook.categories.map(recycleWorldBook);
    D.worldBook.categories.forEach(function (category) {
      hostWriteWorldbookBindings(String(category.name || ''), undefined, journal);
    });
    journal.capture(D.worldBook, ['categories', 'globalCategoryIds', 'activeCategoryId'], true);
    Object.assign(D.worldBook, { categories: [], globalCategoryIds: [], activeCategoryId: '' });
    journal.seal();
    await persistWorldBookChange({ recycle: { put: recycled } }, ['characters', 'sessions', 'personas']);
  } catch (error) {
    journal.rollback();
    toast('清空保存失败，原世界书已恢复：' + error.message, 'err');
    return;
  }
  renderWBAll();
  renderWBSidebar();
  updateChatUI();
  toast('世界书已清空', 'info');
}

// Limits show blank at 0: the field's placeholder says what no limit means there.
function loadWBSettings() {
  var settings = worldBookSettings();
  $('wb-scan-depth').value = settings.scanDepth;
  $('wb-budget-percent').value = settings.budgetPercent || '';
  $('wb-token-budget').value = settings.budgetCap || '';
  $('wb-include-names').checked = settings.includeNames;
  $('wb-recursive').checked = settings.recursive;
  $('wb-max-recursion-steps').value = settings.maxRecursionSteps || '';
  $('wb-min-activations').value = settings.minActivations;
  $('wb-min-activations-depth-max').value = settings.minActivationsDepthMax || '';
  $('wb-insertion-strategy').value = settings.insertionStrategy;
  $('wb-case-sensitive-global').checked = settings.caseSensitive;
  $('wb-match-whole-words-global').checked = settings.matchWholeWords;
  $('wb-use-group-scoring-global').checked = settings.useGroupScoring;
  $('wb-vector-query-messages').value = settings.vectorQueryMessages;
  $('wb-vector-max-entries').value = settings.vectorMaxEntries;
  $('wb-vector-score-threshold').value = settings.vectorScoreThreshold;
  var status = $('wb-settings-status');
  if (status) status.textContent = '';
  clearWBSettingsFieldErrors();
  syncWBManager();
}
var WB_SETTINGS_INT_FIELDS = [
  ['scan_depth', 'wb-scan-depth', 0, 1000, '回看消息数量 0–1000'],
  // 末位 true：留空与 0 同义，都表示不限。
  ['budget_percent', 'wb-budget-percent', 0, 100, '预算占上下文比例 0–100', true],
  ['token_budget', 'wb-token-budget', 0, 262144, '预算上限 0–262144', true],
  ['max_recursion_steps', 'wb-max-recursion-steps', 0, null, '最多递归几轮（0 或更大的整数）', true],
  ['min_activations', 'wb-min-activations', 0, null, '最少激活条数（0 或更大的整数）'],
  ['min_activations_depth_max', 'wb-min-activations-depth-max', 0, 1000, '继续找的范围 0–1000', true],
  ['vector_query_messages', 'wb-vector-query-messages', 1, null, '参考消息（1 或更大的整数）'],
  ['vector_max_entries', 'wb-vector-max-entries', 1, null, '最多取回（1 或更大的整数）'],
];
// A rejected value is reported under its own field; the status line below the save button only reports saving.
function clearWBSettingsFieldErrors() {
  document.querySelectorAll('#wb-settings [aria-invalid]').forEach(function (node) {
    node.removeAttribute('aria-invalid');
  });
  document.querySelectorAll('#wb-settings .field-error').forEach(function (node) {
    node.remove();
  });
}
function showWBSettingsFieldError(id, message) {
  var input = $(id),
    field = input && input.closest('.fg');
  if (!field) return;
  var note = document.createElement('p');
  note.className = 'hint field-error';
  note.setAttribute('role', 'alert');
  note.textContent = message;
  input.setAttribute('aria-invalid', 'true');
  field.hidden = false;
  field.appendChild(note);
  input.addEventListener('input', clearWBSettingsFieldErrors, { once: true });
  input.scrollIntoView({ block: 'center' });
}
async function saveWBSettings() {
  if (blockDuringGeneration('保存世界书设置')) return;
  var status = $('wb-settings-status'),
    next = {},
    invalid = '',
    invalidField = '';
  clearWBSettingsFieldErrors();
  if (status) status.textContent = '';
  WB_SETTINGS_INT_FIELDS.forEach(function (row) {
    if (invalid) return;
    // Half a number ("1e", "-") reads as blank; it is not the same as leaving the field empty.
    var raw = String($(row[1]).value || '').trim(),
      blank = row[5] && !$(row[1]).validity.badInput ? 0 : NaN,
      value = raw === '' ? blank : Number(raw);
    if (!Number.isInteger(value) || value < row[2] || (row[3] != null && value > row[3])) {
      invalid = '请输入允许范围内的整数：' + row[4] + '。';
      invalidField = row[1];
      return;
    }
    next[row[0]] = value;
  });
  var thresholdRaw = String($('wb-vector-score-threshold').value || '').trim(),
    threshold = thresholdRaw === '' ? NaN : Number(thresholdRaw);
  if (!invalid && (!Number.isFinite(threshold) || threshold < 0 || threshold > 1)) {
    invalid = '请输入允许范围内的相似度门槛：0–1。';
    invalidField = 'wb-vector-score-threshold';
  }
  var strategy = String($('wb-insertion-strategy').value || '');
  if (!invalid && !WB_INSERTION_STRATEGIES.includes(strategy)) {
    invalid = '请选择有效的世界书排列方式。';
    invalidField = 'wb-insertion-strategy';
  }
  if (invalid) {
    showWBSettingsFieldError(invalidField, invalid);
    return;
  }
  next.vector_score_threshold = threshold;
  next.insertion_strategy = strategy;
  next.include_names = $('wb-include-names').checked;
  next.recursive = $('wb-recursive').checked;
  next.case_sensitive = $('wb-case-sensitive-global').checked;
  next.match_whole_words = $('wb-match-whole-words-global').checked;
  next.use_group_scoring = $('wb-use-group-scoring-global').checked;
  var before = {};
  Object.keys(next).forEach(function (key) {
    before[key] = D.worldBook[key];
  });
  Object.assign(D.worldBook, next);
  try {
    await persistWorldBookChange({ urgent: true });
  } catch (error) {
    Object.assign(D.worldBook, before);
    loadWBSettings();
    var failure = '保存失败，原设置已恢复：' + error.message;
    if (status) status.innerHTML = '<span class="status-line err">' + uiIcon('alert') + ' ' + esc(failure) + '</span>';
    toast(failure, 'err');
    return;
  }
  if (typeof updateTokensBar === 'function') updateTokensBar(getChar());
  if (status) status.innerHTML = '<span class="status-line ok">' + uiIcon('check') + ' 已保存，下一次生成生效</span>';
  toast('世界书设置已保存，下一次生成生效', 'ok');
}
var _lastImportReports = {};
var _pendingWorldBookImports = [];
var _pendingWorldBookImportModes = new WeakMap();

function renderWBSidebar() {
  const ct = $('wb-sidebar-list');
  if (!ct) return;
  const cats = D.worldBook.categories || [];
  if (!cats.length) {
    ct.innerHTML =
      '<div class="ui-empty"><strong>还没有世界书</strong><p>在「管理世界书」里新建或导入，再设为全局或绑定角色。</p></div>';
    return;
  }
  const used = getChar() ? getEffectiveWBCategories(D.currentCharId) : [];
  ct.innerHTML = sidebarGroupsHtml(
    used.map(function (cat) {
      return wbSidebarRowHtml(cat, true);
    }),
    cats
      .filter(function (cat) {
        return !used.includes(cat);
      })
      .map(function (cat) {
        return wbSidebarRowHtml(cat, false);
      })
  );
}
function wbSidebarRowHtml(cat, active) {
  const boundIds = wbCategoryCharacterIds(cat),
    state = (D.worldBook.globalCategoryIds || []).includes(cat.id)
      ? '全局'
      : boundIds.length === 1
        ? '绑定：' + getCharName(boundIds[0])
        : boundIds.length
          ? '已绑定 ' + boundIds.length + ' 个角色'
          : '未绑定';
  return (
    '<button type="button" class="char-item wb-sidebar-category' +
    (active ? ' active' : '') +
    '" onclick="openWBCategory(' +
    jsArg(cat.id) +
    ')"><span class="char-info"><span class="char-title"><span class="cname">' +
    esc(wbCategoryDisplayName(cat)) +
    '</span></span><span class="cmeta">' +
    esc((cat.entries || []).length + ' 条 · ' + state) +
    '</span></span></button>'
  );
}
// The manager opened at one book, unfolded and in sight.
function openWBCategory(catId) {
  openModal('wb-modal');
  wbViewState.expanded.add(String(catId));
  renderWBAll();
  const book = Array.from(document.querySelectorAll('.wb-category[data-cat-id]')).find(function (node) {
    return node.dataset.catId === String(catId);
  });
  if (book) book.scrollIntoView({ block: 'start' });
}
