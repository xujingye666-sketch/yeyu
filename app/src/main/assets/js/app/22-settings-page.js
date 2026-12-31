// ===== Settings page =====
// The page's own navigation and read-outs: sections that open over the categories, what each directory row
// says, how much is unsaved. Every value stays on its native control or in the drafts of 05 (connections),
// 20 (page fields) and 84 (speech); this file only shows them and stores nothing.
var _settingsSpeechBaseline = null,
  _settingsThemeFading = false;
function settingsPagePart(selector) {
  return $('settings-modal').querySelector(selector);
}
function openSettingsSectionNode() {
  return settingsPagePart('.settings-sub:not([hidden])');
}

function showSettingsLeafOf(node) {
  var leaf = node.closest('.page-leaf');
  pageDeck('settings-modal').show(Array.from(leaf.parentElement.children).indexOf(leaf), true);
}

// ----- Sections -----
function openSettingsSection(key, instant) {
  var section = $('st-' + key),
    home = settingsPagePart('.settings-home'),
    entry = home.querySelector('[data-section="' + key + '"]'),
    shown = openSettingsSectionNode();
  if (!section || !entry || section === shown) return;
  if (shown) turnSettingsSection(shown, false, true);
  if (instant) showSettingsLeafOf(entry);
  if (key === 'regex') renderRegexScriptManager();
  if (key === 'qr') renderQuickReplyManager();
  if (key === 'modules') renderRisuModuleManager();
  if (key === 'bin') renderRecycleBin();
  turnSettingsSection(section, true, instant);
  section.querySelector('.modal-body').scrollTop = 0;
  syncAppSelects(section);
  scheduleAutoGrowTextareas(section);
  section.querySelector('.modal-hd').focus({ preventScroll: true });
}
// Returns whether a section was open to close, so the back key can fall through to leaving the page.
function closeSettingsSection() {
  var section = openSettingsSectionNode();
  if (!section) return false;
  closeAppSelect(false);
  turnSettingsSection(section, false);
  var entry = settingsPagePart('[data-section="' + section.id.slice(3) + '"]');
  if (entry) entry.focus({ preventScroll: true });
  return true;
}
function turnSettingsSection(section, show, instant) {
  var home = settingsPagePart('.settings-home');
  function change() {
    section.hidden = !show;
    home.classList.toggle('is-under', show);
    home.inert = show;
  }
  if (instant) {
    finishUiMotion(section);
    change();
  } else turnUiSubpage(section, home, show, change);
}
// Brings a field on screen wherever it sits: its category or section, and its row unfolded.
function revealSettingsField(id) {
  var field = $(id),
    section = field && field.closest('.settings-sub'),
    leaf = field && field.closest('.page-leaf');
  if (section) openSettingsSection(section.id.slice(3), true);
  else if (leaf) {
    var shown = openSettingsSectionNode();
    if (shown) turnSettingsSection(shown, false, true);
    showSettingsLeafOf(field);
  } else return;
  var row = field.closest('details');
  if (row) row.open = true;
  (field.closest('.fg') || field).scrollIntoView({ block: 'nearest' });
}

// ----- What rows and the save bar say -----
var SETTINGS_SUMMARIES = {
  api: function (draft) {
    return activeProviderForSettings(draft).name;
  },
  params: function () {
    var limit = Number($('s-max-context').value);
    if (!limit) return '上下文不限';
    return '上下文 ' + (limit >= 10000 ? Number((limit / 10000).toFixed(1)) + ' 万' : limit);
  },
  routes: function (draft) {
    var count = Object.keys(activeModelPresetForSettings(draft).routes || {}).length;
    return count ? count + ' 项单独指定' : '跟随主对话';
  },
  retrieval: function () {
    return $('s-embedding-enabled').checked ? '已启用' : '未启用';
  },
  speech: function () {
    var protocol = $('speech-global-protocol');
    return protocol ? fieldControlText(protocol) : '';
  },
  translation: function () {
    var edited = Array.from($('st-translation').querySelectorAll('textarea')).filter(function (input) {
      return fieldControlText(input) === '已修改';
    }).length;
    return edited ? edited + ' 段提示词已修改' : '';
  },
  image: function (draft) {
    var source = imageSourceById(draft.activeImageSourceId, draft);
    return source ? source.name : '未添加';
  },
  regex: function () {
    var count = regexScriptManagerGroups().reduce(function (sum, group) {
      return sum + group.rows.length;
    }, 0);
    return count ? count + ' 个脚本' : '没有脚本';
  },
  qr: function () {
    var count = qrState().sets.length;
    return count ? count + ' 个集合' : '没有集合';
  },
  modules: function () {
    var count = D.risuModules.length;
    return count ? count + ' 个模块' : '没有模块';
  },
  bin: function () {
    return '';
  },
};
// Blank, off and absent read the same: capturing a form writes the ones a record never stored.
function settingsSameValue(left, right) {
  function plain(value) {
    return value && JSON.stringify(value) !== '{}' && JSON.stringify(value) !== '[]' ? JSON.stringify(value) : '';
  }
  return plain(left) === plain(right);
}
function countChangedKeys(value, baseline, joined) {
  var seen = new Set();
  Object.keys(Object.assign({}, value, baseline)).forEach(function (key) {
    if (key === 'routes') return;
    if (!settingsSameValue((value || {})[key], (baseline || {})[key])) seen.add((joined && joined[key]) || key);
  });
  return seen.size;
}
// One key edit touches all three; it is one change to the reader.
var PROVIDER_KEY_FIELDS = { apiKey: 'key', apiKeys: 'key', activeApiKeyId: 'key' };
function countConnectionChanges(draft, baseline) {
  if (!draft || !baseline) return 0;
  return PROVIDER_DRAFT_KEYS.reduce(function (total, key) {
    if (!Array.isArray(draft[key])) return total + (settingsSameValue(draft[key], baseline[key]) ? 0 : 1);
    var rows = draft[key],
      before = baseline[key] || [],
      removed = before.filter(function (row) {
        return providerDraftRecordIndex(rows, row.id) < 0;
      }).length;
    return rows.reduce(function (sum, row) {
      var old = before[providerDraftRecordIndex(before, row.id)];
      if (!old) return sum + 1;
      return sum + countChangedKeys(row, old, PROVIDER_KEY_FIELDS) + countChangedKeys(row.routes, old.routes);
    }, total + removed);
  }, 0);
}
function countSettingsChanges(draft) {
  var fields = settingsPageFieldValues(),
    speech = globalSpeechFormState();
  return (
    countChangedKeys(fields, _settingsPageFieldBaseline) +
    countConnectionChanges(draft, _providerDraftBaseline) +
    (speech && _settingsSpeechBaseline ? countChangedKeys(speech, _settingsSpeechBaseline) : 0)
  );
}
function syncSettingsPage() {
  var page = $('settings-modal'),
    draft = capturedProviderDraft();
  if (!page.dataset.loaded || !draft) return;
  syncFieldRows(page);
  page.querySelectorAll('[data-section]').forEach(function (row) {
    setTextIfChanged(row.querySelector('.nav-row-value'), SETTINGS_SUMMARIES[row.dataset.section](draft));
  });
  var routes = activeModelPresetForSettings(draft).routes || {};
  $('s-model-routes')
    .querySelectorAll('[data-route]')
    .forEach(function (row) {
      setTextIfChanged(
        row.querySelector('.field-row-value'),
        modelRouteSummary(draft, routes[row.dataset.route] || {})
      );
    });
  if ($('model-picker-modal').classList.contains('open')) renderModelPicker();
  var provider = activeProviderForSettings(draft);
  setTextIfChanged($('settings-model-name'), provider.model || '还没有选择模型');
  setTextIfChanged($('settings-provider-name'), provider.name);
  $('settings-lead').dataset.thinking = $('s-reasoning-effort').value;
  $('s-reasoning-off-hint').hidden = $('s-reasoning-effort').value !== 'off';
  $('speech-read-sample').classList.toggle('is-full', $('speech-read-full').value === 'full');
  syncMessageStyleTiles();
  if (!_settingsThemeFading) syncThemePreview();
  syncSoundPreview();
  var count = countSettingsChanges(draft);
  syncSaveBar('settings-modal', count ? count + ' 项未保存' : '');
}
function discardSettingsChanges() {
  discardProviderDraft();
  stopSpeech();
  loadSettingsForm();
  syncSettingsPage();
}

// ----- Appearance -----
function syncMessageStyleTiles() {
  var style = $('s-message-style').value,
    tiles = $('message-style-tiles'),
    immersive = style === 'immersive';
  tiles.classList.toggle('is-immersive', immersive);
  tiles.style.setProperty('--tile-blur', normalizeImmersiveBackgroundBlur($('s-immersive-blur').value) / 20 + 'px');
  tiles.querySelectorAll('.style-tile').forEach(function (tile) {
    var active = tile.dataset.value === style;
    tile.setAttribute('aria-checked', String(active));
    tile.tabIndex = active ? 0 : -1;
  });
  $('s-immersive-blur-field').classList.toggle('is-open', immersive);
  $('s-immersive-blur-field').inert = !immersive;
}
// The chosen theme shows at once while the page is up; leaving it or cancelling returns to the saved one.
function syncThemePreview() {
  previewThemeMode(currentAppPage() === 'settings' ? $('s-theme-mode').value : '');
}
function syncSoundPreview() {
  previewSoundVolume(currentAppPage() === 'settings' ? $('s-sound-volume').value : null);
}

// ----- Model picker -----
function openModelPicker() {
  if (blockDuringGeneration('更换模型')) return;
  $('model-picker-search').value = '';
  renderModelPicker();
  openModal('model-picker-modal');
}
function modelPickerProviders() {
  return (providerFormSettings().providers || [])
    .filter(function (provider) {
      return provider.enabled !== false;
    })
    .map(function (provider) {
      var active = provider.id === providerFormSettings().activeProviderId,
        current = active ? $('s-model').value.trim() : provider.model,
        models = (provider.models || []).slice();
      if (current && !models.includes(current)) models.unshift(current);
      return { id: provider.id, name: provider.name, models: models, current: active ? current : '' };
    });
}
function renderModelPicker() {
  var providers = modelPickerProviders(),
    total = providers.reduce(function (sum, provider) {
      return sum + provider.models.length;
    }, 0),
    search = $('model-picker-search'),
    query = search.value.trim().toLowerCase();
  search.hidden = total <= 8;
  $('model-picker-list').innerHTML =
    providers
      .map(function (provider) {
        var models = provider.models.filter(function (model) {
          return !query || model.toLowerCase().includes(query);
        });
        if (!models.length) return '';
        return (
          (providers.length > 1 ? '<div class="model-picker-provider">' + esc(provider.name) + '</div>' : '') +
          models
            .map(function (model) {
              return (
                '<button type="button" class="choice-option" role="radio" aria-checked="' +
                (model === provider.current) +
                '" onclick="pickModel(' +
                jsArg(provider.id) +
                ',' +
                jsArg(model) +
                ')">' +
                esc(model) +
                '</button>'
              );
            })
            .join('')
        );
      })
      .join('') ||
    '<p class="ui-empty compact">' + (query ? '没有匹配的模型' : '还没有模型，请手动填写或检测。') + '</p>';
}
function pickModel(providerId, model) {
  if (providerFormSettings().activeProviderId !== providerId) {
    $('s-provider-select').value = providerId;
    selectProviderForEditing();
  }
  $('s-model').value = model;
  captureProviderForm();
  closeModal('model-picker-modal');
  syncSettingsPage();
}
function editModelByHand() {
  closeModal('model-picker-modal');
  openSettingsSection('api');
  revealSettingsField('s-model');
}

function setupSettingsPage() {
  var page = $('settings-modal'),
    tiles = $('message-style-tiles');
  createPageDeck('settings-modal');
  watchPage(page, syncSettingsPage);
  function chooseStyle(value) {
    if ($('s-message-style').value === value) return;
    playSound('lamp');
    $('s-message-style').value = value;
    $('s-message-style').dispatchEvent(new Event('change', { bubbles: true }));
  }
  tiles.addEventListener('click', function (event) {
    var tile = event.target.closest('.style-tile');
    if (tile) chooseStyle(tile.dataset.value);
  });
  tiles.addEventListener('keydown', function (event) {
    var value = { ArrowRight: 'immersive', ArrowLeft: 'bubble' }[event.key];
    if (!value) return;
    event.preventDefault();
    chooseStyle(value);
    tiles.querySelector('[data-value=' + value + ']').focus();
  });
  // The slider is heard at the volume it passes, and where it is let go the chime tells how loud that is.
  $('s-sound-volume').addEventListener('input', syncSoundPreview);
  $('s-sound-volume').addEventListener('change', function () {
    syncSoundPreview();
    playSound('done');
  });
  page.addEventListener('change', function (event) {
    if (event.target.id !== 's-theme-mode') return syncSettingsPage();
    // The fade starts from the page as it was: no other sync may show the new theme before it does.
    _settingsThemeFading = true;
    crossfadeUi(function () {
      _settingsThemeFading = false;
      syncSettingsPage();
    });
  });
}
