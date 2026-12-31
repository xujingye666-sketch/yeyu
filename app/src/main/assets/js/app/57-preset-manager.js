// ===== SillyTavern Chat Completion preset model / Prompt Manager =====
// SillyTavern's built-in prompt slots (its system prompts): the text is editable and the slot movable, but the
// slot itself is never parked or deleted. The card's system_prompt / post_history_instructions override main /
// jailbreak; the other two are the preset's own.
var PRESET_BUILTIN_SLOT_IDS = ['main', 'nsfw', 'jailbreak', 'enhanceDefinitions'];
var PRESET_CARD_OVERRIDE_SLOT_IDS = ['main', 'jailbreak'];
var PRESET_PLACEHOLDER_IDS = [
  'worldInfoBefore',
  'personaDescription',
  'charDescription',
  'charPersonality',
  'scenario',
  'worldInfoAfter',
  'dialogueExamples',
  'chatHistory',
];
// Like ST, every other prompt, markers included, may move into the chat at a depth; these two keep their slot.
var PRESET_SLOT_ONLY_MARKER_IDS = ['dialogueExamples', 'chatHistory'];
// Placeholders are stored under SillyTavern's standard names and always shown under these, whatever a preset names them.
var PRESET_PLACEHOLDER_ST_NAMES = {
  worldInfoBefore: 'World Info (before)',
  personaDescription: 'Persona Description',
  charDescription: 'Char Description',
  charPersonality: 'Char Personality',
  scenario: 'Scenario',
  worldInfoAfter: 'World Info (after)',
  dialogueExamples: 'Chat Examples',
  chatHistory: 'Chat History',
};
var PRESET_PLACEHOLDER_LABELS = {
  worldInfoBefore: '世界书（角色定义之前）',
  personaDescription: '用户人格',
  charDescription: '角色描述',
  charPersonality: '角色性格',
  scenario: '场景',
  worldInfoAfter: '世界书（角色定义之后）',
  dialogueExamples: '对话示例',
  chatHistory: '聊天记录',
};
var PRESET_PLACEHOLDER_SOURCES = {
  worldInfoBefore: '世界书（角色定义之前）',
  personaDescription: '当前人格描述',
  charDescription: '角色卡描述',
  charPersonality: '角色卡性格',
  scenario: '角色卡场景',
  worldInfoAfter: '世界书（角色定义之后）',
  dialogueExamples: '角色卡对话示例',
  chatHistory: '当前聊天记录',
};
var COMPLETION_PRESET_EVENT_SETTINGS_TO_UPDATE = {
  names_behavior: ['#NULL_SELECTOR', 'names_behavior', false, false],
  send_if_empty: ['#pm-send-if-empty', 'send_if_empty', false, false],
  impersonation_prompt: ['#pm-impersonation-prompt', 'impersonation_prompt', false, false],
  new_chat_prompt: ['#pm-new-chat-prompt', 'new_chat_prompt', false, false],
  new_example_chat_prompt: ['#pm-new-example-chat-prompt', 'new_example_chat_prompt', false, false],
  continue_nudge_prompt: ['#pm-continue-nudge-prompt', 'continue_nudge_prompt', false, false],
  wi_format: ['#pm-wi-format', 'wi_format', false, false],
  scenario_format: ['#pm-scenario-format', 'scenario_format', false, false],
  personality_format: ['#pm-personality-format', 'personality_format', false, false],
  prompts: ['#pm-prompt-list', 'prompts', false, false],
  prompt_order: ['#pm-prompt-list', 'prompt_order', false, false],
  assistant_prefill: ['#pm-assistant-prefill', 'assistant_prefill', false, false],
  squash_system_messages: ['#NULL_SELECTOR', 'squash_system_messages', true, false],
  continue_prefill: ['#NULL_SELECTOR', 'continue_prefill', true, false],
  extensions: ['#NULL_SELECTOR', 'extensions', false, false],
  function_calling: ['#pm-function-calling', 'function_calling', true, false],
  tool_call_recurse_limit: ['#NULL_SELECTOR', 'tool_call_recurse_limit', false, false],
  tool_reasoning_mode: ['#NULL_SELECTOR', 'tool_reasoning_mode', false, false],
};
Object.keys(PRESET_SAMPLING_FIELDS).forEach(function (key) {
  var field = PRESET_SAMPLING_FIELDS[key];
  COMPLETION_PRESET_EVENT_SETTINGS_TO_UPDATE[key] = ['#' + field.id, field.live, false, false];
});
var _completionPresetRuntimeBarrier = Promise.resolve(true),
  _completionPresetRuntimeTransaction = null;
function isPresetSystemPrompt(prompt) {
  return PRESET_BUILTIN_SLOT_IDS.includes(String((prompt && prompt.id) || ''));
}
function isPresetPlaceholderPrompt(prompt) {
  return PRESET_PLACEHOLDER_IDS.includes(String((prompt && prompt.id) || ''));
}
// The editor offers in-chat placement except for the built-in slots and the two slot-only markers. Assembly still
// injects an imported system prompt at its depth when its injection_position says in-chat (presetPromptInChat).
function presetPromptPositionEditable(identifier) {
  identifier = String(identifier || '');
  return !PRESET_BUILTIN_SLOT_IDS.includes(identifier) && !PRESET_SLOT_ONLY_MARKER_IDS.includes(identifier);
}
function presetPromptInChat(prompt) {
  return (
    !!prompt &&
    Number(prompt.injection_position) === 1 &&
    !PRESET_SLOT_ONLY_MARKER_IDS.includes(String(prompt.identifier || ''))
  );
}
function isPresetNormalPrompt(prompt) {
  return !isPresetSystemPrompt(prompt) && !isPresetPlaceholderPrompt(prompt);
}
var default_preset = {
  settings: {
    max_context: 2000000,
    max_completion_tokens: 300,
    reply_count: 1,
    should_stream: false,
    temperature: 1,
    frequency_penalty: 0,
    presence_penalty: 0,
    repetition_penalty: 1,
    top_p: 1,
    min_p: 0,
    top_k: 0,
    top_a: 0,
    seed: -1,
    squash_system_messages: false,
    reasoning_effort: 'auto',
    request_thoughts: false,
    request_images: false,
    enable_web_search: false,
    allow_sending_images: 'disabled',
    allow_sending_videos: false,
    character_name_prefix: 'none',
    wrap_user_messages_in_quotes: false,
  },
  prompts: [
    {
      id: 'worldInfoBefore',
      name: '世界书（角色定义之前）',
      enabled: true,
      position: { type: 'relative' },
      role: 'system',
    },
    { id: 'personaDescription', name: '用户人格', enabled: true, position: { type: 'relative' }, role: 'system' },
    { id: 'charDescription', name: '角色描述', enabled: true, position: { type: 'relative' }, role: 'system' },
    { id: 'charPersonality', name: '角色性格', enabled: true, position: { type: 'relative' }, role: 'system' },
    { id: 'scenario', name: '场景', enabled: true, position: { type: 'relative' }, role: 'system' },
    {
      id: 'worldInfoAfter',
      name: '世界书（角色定义之后）',
      enabled: true,
      position: { type: 'relative' },
      role: 'system',
    },
    { id: 'dialogueExamples', name: '对话示例', enabled: true, position: { type: 'relative' }, role: 'system' },
    { id: 'chatHistory', name: '聊天记录', enabled: true, position: { type: 'relative' }, role: 'system' },
  ],
  prompts_unused: [],
  extensions: { tavern_helper: { scripts: [], variables: {} } },
};

function presetSettingsStore(settingsOverride) {
  var settings = settingsOverride || (D && D.settings) || {};
  if (!Array.isArray(settings.chatCompletionPresets)) settings.chatCompletionPresets = [];
  if (typeof settings.activeChatCompletionPresetName !== 'string') settings.activeChatCompletionPresetName = '';
  if (
    settings.chatCompletionPresetInUse !== null &&
    (!settings.chatCompletionPresetInUse ||
      typeof settings.chatCompletionPresetInUse !== 'object' ||
      Array.isArray(settings.chatCompletionPresetInUse))
  )
    settings.chatCompletionPresetInUse = null;
  if (
    Object.prototype.hasOwnProperty.call(settings, 'chatCompletionPresetDefaultExtensions') &&
    !isObjectRecord(settings.chatCompletionPresetDefaultExtensions)
  )
    delete settings.chatCompletionPresetDefaultExtensions;
  return settings;
}
function presetRows() {
  return presetSettingsStore().chatCompletionPresets;
}
// Stored and imported Prompt bodies belong to the user; updating built-in defaults never rewrites them.
function upgradeStoredCompletionPresets(settings) {
  if (!settings || typeof settings !== 'object') return false;
  var changed = false;
  (Array.isArray(settings.chatCompletionPresets) ? settings.chatCompletionPresets : []).forEach(function (row) {
    if (completionPresetEnsureRegexIds(row && row.preset)) changed = true;
  });
  if (completionPresetEnsureRegexIds(settings.chatCompletionPresetInUse)) changed = true;
  if (completionPresetEnsureRegexIds({ extensions: settings.chatCompletionPresetDefaultExtensions })) changed = true;
  return changed;
}
// Hand-written and third-party presets may hold regex rows without an id; ST gives such a script one
// when it first lists it. Here the row takes an id derived from its slot and content when the preset is
// loaded or imported, so the named row, the active copy and any draft agree on it before a save
// writes it down, and the regex page's switch, edit and delete act on that very row.
function completionPresetEnsureRegexIds(raw) {
  var extensions = raw && raw.extensions,
    rows = isObjectRecord(extensions) && Array.isArray(extensions.regex_scripts) ? extensions.regex_scripts : [],
    changed = false;
  rows.forEach(function (row, index) {
    if (!isObjectRecord(row) || String(row.id == null ? '' : row.id).trim()) return;
    var text = index + ':' + JSON.stringify(row),
      hash = 2166136261;
    for (var i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    row.id = 'regex_' + index + '_' + (hash >>> 0).toString(36);
    changed = true;
  });
  return changed;
}
function presetNamedRow(name) {
  return (
    presetRows().find(function (row) {
      return row && String(row.name || '') === String(name || '');
    }) || null
  );
}
function completionPresetImportRaw(name, raw, rows) {
  if (
    Array.isArray(raw) &&
    raw.length &&
    raw.every(function (item) {
      return item && typeof item === 'object' && ('findRegex' in item || 'scriptName' in item);
    })
  )
    throw new Error('这是正则脚本文件，不是预设，不能在这里导入；可以在「设置 → 正则脚本」里新建对应的脚本');
  if (!raw || Array.isArray(raw) || !Array.isArray(raw.prompts) || !Array.isArray(raw.prompt_order))
    throw new Error('这不是受支持的预设文件，请导入 SillyTavern 聊天预设 JSON');
  rows = Array.isArray(rows) ? rows : presetRows();
  if (
    rows.some(function (row) {
      return String((row && row.name) || '') === String(name || '');
    })
  )
    throw new Error('已有同名预设');
  var stored = { name: String(name || ''), preset: cloneData(raw) },
    notices = [];
  completionPresetEnsureRegexIds(stored.preset);
  if (presetEnsureGlobalOrderRow(stored.preset))
    notices.push('该预设缺少全局提示词顺序，已按默认顺序补全，原有内容保留不变');
  rows.push(stored);
  return { row: stored, notices: notices };
}
function completionPresetExportRaw(name, rows) {
  rows = Array.isArray(rows) ? rows : presetRows();
  var row = rows.find(function (item) {
    return String((item && item.name) || '') === String(name || '');
  });
  if (!row) throw new Error("预设 '" + name + "' 不存在");
  return cloneData(row.preset);
}
function completionPresetToggleRawOrder(raw, index, enabled) {
  var order = presetOrderRow(raw);
  if (!order || !order.order[index]) return false;
  order.order[index].enabled = enabled !== false;
  return true;
}
function completionPresetVisibleOrderIndexes(raw) {
  var order = presetOrderItems(raw),
    definitions = presetDefinitionsById(raw);
  return order
    .map(function (item, index) {
      var prompt = definitions.get(String((item && item.identifier) || ''));
      return prompt && !(prompt.marker === true && !PRESET_PLACEHOLDER_IDS.includes(String(prompt.identifier || '')))
        ? index
        : -1;
    })
    .filter(function (index) {
      return index >= 0;
    });
}
function completionPresetMoveVisibleRawOrder(raw, index, delta) {
  var order = presetOrderRow(raw),
    prompts = Array.isArray(raw && raw.prompts) ? raw.prompts : [],
    current = order && order.order[index],
    definition = prompts.find(function (prompt) {
      return String((prompt && prompt.identifier) || '') === String((current && current.identifier) || '');
    }),
    visible = completionPresetVisibleOrderIndexes(raw),
    position = visible.indexOf(index),
    targetPosition = position + delta;
  if (
    !order ||
    !definition ||
    definition.marker === true ||
    position < 0 ||
    targetPosition < 0 ||
    targetPosition >= visible.length
  )
    return false;
  var target = visible[targetPosition],
    item = order.order.splice(index, 1)[0];
  if (index < target) target--;
  order.order.splice(delta < 0 ? target : target + 1, 0, item);
  return true;
}
// A preset's own entry, as opposed to a placeholder or a built-in slot: only these may be parked or deleted.
function completionPresetCustomDefinition(raw, index) {
  var prompt = Array.isArray(raw && raw.prompts) ? raw.prompts[index] : null,
    identifier = String((prompt && prompt.identifier) || '');
  return prompt && prompt.marker !== true && !PRESET_BUILTIN_SLOT_IDS.includes(identifier) ? prompt : null;
}
function completionPresetRemoveActivePromptReferences(raw, identifier) {
  var order = presetOrderRow(raw);
  if (!order || !Array.isArray(order.order)) return false;
  var before = order.order.length;
  order.order = order.order.filter(function (item) {
    return String((item && item.identifier) || '') !== String(identifier || '');
  });
  return order.order.length !== before;
}
function completionPresetUnusedOrderStash(raw, create) {
  var extensions = raw && raw.extensions,
    yeyu = extensions && extensions.yeyu,
    stash = yeyu && yeyu.promptOrderStash;
  if (Array.isArray(stash) || !create) return Array.isArray(stash) ? stash : null;
  if (
    !raw ||
    (extensions != null && (typeof extensions !== 'object' || Array.isArray(extensions))) ||
    (yeyu != null && (typeof yeyu !== 'object' || Array.isArray(yeyu))) ||
    stash != null
  )
    return null;
  if (!extensions) extensions = raw.extensions = {};
  if (!yeyu) yeyu = extensions.yeyu = {};
  return (yeyu.promptOrderStash = []);
}
function completionPresetClearUnusedOrderStash(raw, identifier) {
  var stash = completionPresetUnusedOrderStash(raw, false);
  if (!stash) return [];
  identifier = String(identifier || '');
  var index = stash.findIndex(function (row) {
      return String((row && row.identifier) || '') === identifier;
    }),
    entries = index >= 0 && Array.isArray(stash[index].entries) ? stash[index].entries.map(cloneData) : [];
  if (index >= 0) stash.splice(index, 1);
  if (!stash.length) {
    var extensions = raw.extensions,
      yeyu = extensions && extensions.yeyu;
    if (yeyu && typeof yeyu === 'object' && !Array.isArray(yeyu)) {
      delete yeyu.promptOrderStash;
      if (!Object.keys(yeyu).length) delete extensions.yeyu;
    }
    if (extensions && typeof extensions === 'object' && !Array.isArray(extensions) && !Object.keys(extensions).length)
      delete raw.extensions;
  }
  return entries;
}
function completionPresetMoveRawPromptToUnused(raw, index) {
  var prompt = completionPresetCustomDefinition(raw, index),
    order = prompt && presetOrderRow(raw),
    identifier = String((prompt && prompt.identifier) || ''),
    removed =
      order && Array.isArray(order.order)
        ? order.order.filter(function (item) {
            return String((item && item.identifier) || '') === identifier;
          })
        : [];
  if (!removed.length) return false;
  completionPresetClearUnusedOrderStash(raw, identifier);
  var stash = completionPresetUnusedOrderStash(raw, true);
  if (!stash) return false;
  stash.push({ identifier: identifier, entries: removed.map(cloneData) });
  completionPresetRemoveActivePromptReferences(raw, identifier);
  return true;
}
function completionPresetAddUnusedRawPrompt(raw, index) {
  var prompt = Array.isArray(raw && raw.prompts) ? raw.prompts[index] : null,
    order = presetOrderRow(raw);
  if (!prompt) return false;
  if (!order) {
    order = { character_id: 100001, order: [] };
    raw.prompt_order.push(order);
  }
  var entries = completionPresetClearUnusedOrderStash(raw, prompt.identifier);
  if (!entries.length) entries = [{ identifier: String(prompt.identifier || ''), enabled: prompt.enabled !== false }];
  Array.prototype.push.apply(order.order, entries);
  return true;
}
function completionPresetToggleRawImpersonate(raw, prompt, impersonate) {
  var triggers = Array.isArray(prompt.injection_trigger) ? prompt.injection_trigger : [];
  if (impersonate === presetPromptTriggered(prompt, 'impersonate')) return;
  // Missing/empty means all ST generation types. Materialize ordinary modes only when opting out.
  var ordinary = ['normal', 'continue', 'swipe', 'regenerate', 'quiet'],
    next = impersonate
      ? triggers.concat('impersonate')
      : (triggers.length ? triggers : ordinary).filter(function (type) {
          return type !== 'impersonate';
        });
  if (!next.length) {
    // ST treats an empty trigger list as all types. Turning off an impersonate-only entry therefore
    // disables its active order references; every other type was already inactive.
    next = ordinary;
    presetOrderItems(raw).forEach(function (item) {
      if (item && item.identifier === prompt.identifier) item.enabled = false;
    });
  }
  prompt.injection_trigger = next;
}
function completionPresetDeleteRawCustomPrompt(raw, index) {
  var prompt = completionPresetCustomDefinition(raw, index);
  if (!prompt) return false;
  Array.prototype.splice.call(raw.prompts, index, 1);
  completionPresetRemoveActivePromptReferences(raw, prompt.identifier);
  completionPresetClearUnusedOrderStash(raw, prompt.identifier);
  return true;
}
function completionPresetInUseRaw(settingsOverride) {
  var s = presetSettingsStore(settingsOverride);
  return s.chatCompletionPresetInUse && typeof s.chatCompletionPresetInUse === 'object'
    ? s.chatCompletionPresetInUse
    : null;
}
// Only the four sampling fields, the tool switch and helper extensions overlay the versioned default. Never spread a
// stored object wholesale over the shipped prompts, even if an older library has extra fields in it.
function presetSamplingLayer(raw) {
  var layer = {};
  if (isObjectRecord(raw))
    Object.keys(PRESET_SAMPLING_FIELDS).forEach(function (key) {
      var live = PRESET_SAMPLING_FIELDS[key].live;
      if (Object.hasOwn(raw, key)) layer[key] = raw[key];
      if (Object.hasOwn(raw, live)) layer[live] = raw[live];
    });
  if (isObjectRecord(raw) && Object.hasOwn(raw, 'function_calling')) layer.function_calling = raw.function_calling;
  return layer;
}
function replacePresetSamplingLayer(raw, layer) {
  Object.keys(presetSamplingLayer(raw)).forEach(function (key) {
    if (!Object.hasOwn(layer, key)) delete raw[key];
  });
  Object.assign(raw, layer);
}
function completionPresetDefaultRaw(settings) {
  settings = settings || presetSettingsStore();
  var raw = presetRawDefault(),
    extensions = settings.chatCompletionPresetDefaultExtensions;
  if (isObjectRecord(extensions)) raw.extensions = extensions;
  return Object.assign(raw, presetSamplingLayer(settings.chatCompletionPresetDefaultSampling));
}
function presetContentWithoutExtensions(raw) {
  var content = Object.assign({}, raw);
  delete content.extensions;
  return content;
}
// Run after the preset-change event too: scripts can edit the incoming raw. A real prompt edit (or
// any unknown field) still requires a full copy. Named presets always keep their original raw.
function storeActivePresetRaw(settings, raw, isDefault) {
  if (isDefault) {
    var layer = presetSamplingLayer(raw),
      content = presetContentWithoutExtensions(raw);
    Object.keys(layer).forEach(function (key) {
      delete content[key];
    });
    if (completionPresetDraftValueEqual(content, presetRawDefault())) {
      settings.chatCompletionPresetDefaultSampling = layer;
      settings.chatCompletionPresetDefaultExtensions = raw.extensions || null;
      settings.chatCompletionPresetInUse = null;
      return;
    }
  }
  settings.chatCompletionPresetInUse = raw;
}
function activeCompletionPresetRaw(settingsOverride) {
  return completionPresetInUseRaw(settingsOverride) || completionPresetDefaultRaw(settingsOverride);
}
var _completionPresetHostSaveTimer = 0,
  _completionPresetHostSavePending = false;
// TavernHelper preset-scope writes. 'in_use' is the preset in use, like JS-Slash-Runner: the active raw when there is
// one, otherwise the default, whose writes land in its extensions layer so the rest keeps following version updates.
function completionPresetHostWritableRaw(name) {
  name = String(name || 'in_use');
  var settings = presetSettingsStore(),
    row;
  if (name === 'in_use') {
    if (completionPresetInUseRaw()) return settings.chatCompletionPresetInUse;
    if (!isObjectRecord(settings.chatCompletionPresetDefaultExtensions))
      settings.chatCompletionPresetDefaultExtensions = {};
    return completionPresetDefaultRaw(settings);
  }
  row = presetNamedRow(name);
  if (!row) throw new Error("预设 '" + name + "' 不存在");
  return row.preset;
}
function completionPresetSyncHostWrite(name) {
  name = String(name || 'in_use');
  var settings = presetSettingsStore(),
    active = String(settings.activeChatCompletionPresetName || ''),
    row;
  if (name === 'in_use') {
    if (!active || !completionPresetInUseRaw()) return completionPresetSyncDefaultDraft();
    row = presetNamedRow(active);
    if (!row) throw new Error('当前预设缺少完整数据，请重新选择一个预设');
    row.preset = cloneData(settings.chatCompletionPresetInUse);
    name = active;
  } else {
    row = presetNamedRow(name);
    if (!row) throw new Error("预设 '" + name + "' 不存在");
    if (active === name) settings.chatCompletionPresetInUse = cloneData(row.preset);
  }
  return completionPresetSyncDraftRows(name);
}
// Brings an open manager's draft in step with presets written, added or deleted elsewhere since it last saw them:
// their content for `name`, or for every preset when omitted. Unsaved edits stay, so a deleted preset that was edited
// here is kept. Returns the undo for a write that then fails to save.
function completionPresetSyncDraftRows(name) {
  if (!Array.isArray(_completionPresetDraftRows)) return null;
  var drafts = _completionPresetDraftRows,
    known = _completionPresetDraftBase.rows,
    active = _completionPresetDraftActive,
    undo = [],
    listed = false;
  function named(rows, wanted) {
    return rows.find(function (row) {
      return row && String(row.name || '') === String(wanted || '');
    });
  }
  function add(rows, row) {
    rows.push(row);
    undo.push(function () {
      if (rows.includes(row)) rows.splice(rows.indexOf(row), 1);
    });
  }
  function remove(rows, row) {
    var at = rows.indexOf(row);
    rows.splice(at, 1);
    undo.push(function () {
      rows.splice(at, 0, row);
    });
  }
  // Whether the shown preset is about to take in a write: its form is then stale, and what was typed there has to
  // reach the draft before the merge, or the next capture would write the old text over the new.
  function takesWrite() {
    var base = _completionPresetDraftOrigins.get(named(drafts, active)),
      row = base && presetNamedRow(base.name);
    if (!active || !row || (name != null && base.name !== name)) return false;
    return !completionPresetDraftValueEqual(base.preset, row.preset);
  }
  // The page keeps its draft while another one is shown, so it is brought up to date either way.
  function show(name) {
    if (_completionPresetDraftActive === name) {
      if (stale) return completionPresetRenderFields();
      return listed && completionPresetRenderSelect();
    }
    _completionPresetDraftActive = name;
    if ($('prompt-entry-modal').classList.contains('open')) closeModal('prompt-entry-modal');
    completionPresetRenderFields();
  }
  var stale = takesWrite();
  if (stale || (active && named(known, active) && !presetNamedRow(active))) completionPresetCaptureFields();
  presetRows().forEach(function (row) {
    var base = named(known, row.name),
      draft = base
        ? drafts.find(function (item) { return _completionPresetDraftOrigins.get(item) === base; })
        : named(drafts, row.name);
    if (!base) {
      base = cloneData(row);
      add(known, base);
      if (!draft) {
        draft = cloneData(row);
        add(drafts, draft);
        _completionPresetDraftOrigins.set(draft, base);
      }
      listed = true;
    } else if (draft && (name == null || String(row.name) === name))
      undo.push(completionPresetMergeIntoDraft(draft, 'preset', base, 'preset', row.preset));
  });
  known.slice().forEach(function (base) {
    if (presetNamedRow(base.name)) return;
    var draft = named(drafts, base.name);
    remove(known, base);
    if (!draft || !completionPresetDraftValueEqual(draft.preset, base.preset)) return;
    remove(drafts, draft);
    listed = true;
  });
  show(active && !named(drafts, active) ? '' : active);
  var shown = _completionPresetDraftActive;
  return function () {
    // What was typed since goes to the draft first; undoing takes back only the write.
    if (stale && _completionPresetDraftActive === shown) completionPresetCaptureFields();
    undo.reverse().forEach(function (restore) {
      restore();
    });
    show(_completionPresetDraftActive === shown ? active : _completionPresetDraftActive);
  };
}
// The draft takes only what the write changed since the draft last saw the saved preset, so unsaved edits stay.
function completionPresetMergeIntoDraft(draft, draftKey, base, baseKey, saved) {
  var beforeDraft = draft[draftKey],
    beforeBase = base[baseKey],
    submitted = _completionPresetRuntimeTransaction?.samplingDrafts?.get(base);
  draft[draftKey] = presetMergeChanges(beforeBase, beforeDraft, saved);
  if (submitted && draft[draftKey] !== beforeDraft) {
    // A helper can write after the user has already begun the next edit during a pending save.
    var layer = presetMergeChanges(submitted(beforeBase), presetSamplingLayer(draft[draftKey]), presetSamplingLayer(beforeDraft));
    replacePresetSamplingLayer(draft[draftKey], layer);
  }
  base[baseKey] = cloneData(saved);
  var merged = draft[draftKey] === beforeDraft ? null : cloneData(draft[draftKey]);
  return function () {
    if (merged) draft[draftKey] = presetMergeChanges(merged, draft[draftKey], beforeDraft);
    base[baseKey] = beforeBase;
  };
}
// A preset renamed elsewhere keeps its draft, unless the draft already has that name for another one.
function completionPresetRenameDraft(oldName, newName) {
  if (!Array.isArray(_completionPresetDraftRows)) return;
  if (
    _completionPresetDraftRows.some(function (row) {
      return row.name === newName;
    })
  )
    return;
  [_completionPresetDraftRows, _completionPresetDraftBase.rows].forEach(function (rows) {
    rows.forEach(function (row) {
      if (row.name === oldName) row.name = newName;
    });
  });
  if (_completionPresetDraftActive === oldName) _completionPresetDraftActive = newName;
  completionPresetRenderSelect();
}
// `mine` with the changes that lead from `base` to `theirs`. Records merge by key and lists of identified rows
// (prompts, prompt orders, scripts) by row; where both sides changed the same value, `theirs` wins.
function presetMergeChanges(base, mine, theirs) {
  if (completionPresetDraftValueEqual(base, theirs)) return mine;
  if (completionPresetDraftValueEqual(base, mine)) return cloneData(theirs);
  if ([base, mine, theirs].every(isObjectRecord)) return presetMergeRecord(base, mine, theirs);
  var ids = [base, mine, theirs].map(presetRowIds);
  return ids.every(Boolean) ? presetMergeRows(base, mine, theirs, ids) : cloneData(theirs);
}
function presetMergeRecord(base, mine, theirs) {
  var out = Object.assign({}, mine);
  new Set(Object.keys(base).concat(Object.keys(theirs))).forEach(function (key) {
    var value = presetMergeChanges(base[key], mine[key], theirs[key]);
    if (value === undefined) delete out[key];
    else out[key] = value;
  });
  return out;
}
function presetRowIds(rows) {
  if (!Array.isArray(rows)) return null;
  var ids = rows.map(function (row) {
    return row && (row.identifier ?? row.character_id ?? row.id);
  });
  return ids.every(function (id, index) {
    return id != null && ids.indexOf(id) === index;
  })
    ? ids
    : null;
}
function presetMergeRows(base, mine, theirs, ids) {
  var [baseIds, mineIds, theirIds] = ids,
    kept = baseIds.filter(function (id) {
      return theirIds.includes(id);
    }),
    reordered = !completionPresetDraftValueEqual(
      kept,
      theirIds.filter(function (id) {
        return baseIds.includes(id);
      })
    ),
    // A row one side removed stays removed; the side that reordered the list leads its order.
    alive = function (id) {
      return !baseIds.includes(id) || (mineIds.includes(id) && theirIds.includes(id));
    },
    order = (reordered ? theirIds : mineIds).filter(alive),
    other = reordered ? mineIds : theirIds;
  other.forEach(function (id, index) {
    if (!alive(id) || order.includes(id)) return;
    var before = other.slice(0, index).findLast(function (row) {
      return order.includes(row);
    });
    order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, id);
  });
  return order.map(function (id) {
    var row = [base[baseIds.indexOf(id)], mine[mineIds.indexOf(id)], theirs[theirIds.indexOf(id)]];
    if (!row[1]) return cloneData(row[2]);
    return row[2] ? presetMergeChanges(row[0], row[1], row[2]) : row[1];
  });
}
// Writes that roll back on failure record the default's extensions layer before the first write may create it.
function completionPresetCaptureDefaultExtensions(journal) {
  journal.capture(presetSettingsStore(), ['chatCompletionPresetDefaultExtensions'], true);
}
// An open prompt manager keeps its draft of the unnamed default in step with helper writes.
function completionPresetSyncDefaultDraft() {
  if (!Array.isArray(_completionPresetDraftRows) || !_completionPresetDefaultRaw) return null;
  // A variable write only touches extensions; don't rebuild the open editor and interrupt typing.
  var saved = activeCompletionPresetRaw(),
    fieldsChanged = !completionPresetDraftValueEqual(
      presetContentWithoutExtensions(_completionPresetDraftBase.unnamed),
      presetContentWithoutExtensions(saved)
    );
  if (fieldsChanged && completionPresetIsDefault()) completionPresetCaptureFields();
  var draft = { preset: _completionPresetDefaultRaw },
    rollback = completionPresetMergeIntoDraft(
      draft,
      'preset',
      _completionPresetDraftBase,
      'unnamed',
      saved
    );
  _completionPresetDefaultRaw = draft.preset;
  if (fieldsChanged && completionPresetIsDefault()) completionPresetRenderFields();
  return function () {
    if (fieldsChanged && completionPresetIsDefault()) completionPresetCaptureFields();
    rollback();
    _completionPresetDefaultRaw = draft.preset;
    if (fieldsChanged && completionPresetIsDefault()) completionPresetRenderFields();
  };
}
function completionPresetSaveHostWriteDebounced(name) {
  completionPresetSyncHostWrite(name);
  _completionPresetHostSavePending = true;
  clearTimeout(_completionPresetHostSaveTimer);
  _completionPresetHostSaveTimer = setTimeout(completionPresetFlushHostWrite, 1000);
}
function completionPresetFlushHostWrite() {
  if (_completionPresetHostSaveTimer) {
    clearTimeout(_completionPresetHostSaveTimer);
    _completionPresetHostSaveTimer = 0;
  }
  if (!_completionPresetHostSavePending) return null;
  _completionPresetHostSavePending = false;
  var pending = Promise.resolve(saveData('meta'));
  pending.catch(function (error) {
    if (typeof toast === 'function') toast('预设脚本数据保存失败：' + String((error && error.message) || error), 'err');
  });
  return pending;
}
function presetUuid() {
  try {
    if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // randomUUID unavailable: fall back below.
  }
  return (
    'preset_prompt_' +
    (typeof uid === 'function' ? uid() : Date.now().toString(36) + Math.random().toString(36).slice(2))
  );
}
function presetOrderRow(raw) {
  return (
    (Array.isArray(raw && raw.prompt_order) ? raw.prompt_order : []).find(function (row) {
      return Number(row && row.character_id) === 100001;
    }) || null
  );
}
function presetOrderItems(raw) {
  var orderRow = presetOrderRow(raw);
  return Array.isArray(orderRow && orderRow.order) ? orderRow.order : [];
}
// Prompt definitions by identifier: the first of duplicates wins and definitions without one are left out.
function presetDefinitionsById(raw) {
  var byId = new Map();
  (Array.isArray(raw && raw.prompts) ? raw.prompts : []).forEach(function (prompt) {
    var id = String((prompt && prompt.identifier) || '');
    if (id && !byId.has(id)) byId.set(id, prompt);
  });
  return byId;
}
function presetPromptRole(role) {
  return role === 'user' || role === 'assistant' ? role : 'system';
}
// SillyTavern PromptManager.sanitizeServiceSettings gives a Chat Completion preset without the global
// (character_id 100001) order row promptManagerDefaultPromptOrder; other rows such as 100000 are never read.
var PRESET_ST_DEFAULT_PROMPT_ORDER = [
  { identifier: 'main', enabled: true },
  { identifier: 'worldInfoBefore', enabled: true },
  { identifier: 'personaDescription', enabled: true },
  { identifier: 'charDescription', enabled: true },
  { identifier: 'charPersonality', enabled: true },
  { identifier: 'scenario', enabled: true },
  { identifier: 'enhanceDefinitions', enabled: false },
  { identifier: 'nsfw', enabled: true },
  { identifier: 'worldInfoAfter', enabled: true },
  { identifier: 'dialogueExamples', enabled: true },
  { identifier: 'chatHistory', enabled: true },
  { identifier: 'jailbreak', enabled: true },
];
function presetEnsureGlobalOrderRow(raw) {
  if (presetOrderRow(raw)) return false;
  raw.prompt_order.push({ character_id: 100001, order: cloneData(PRESET_ST_DEFAULT_PROMPT_ORDER) });
  return true;
}
// SillyTavern PromptManager.getPromptCollection/shouldTrigger: a non-empty injection_trigger limits a prompt
// to the listed generation types. Yeyu's new message is ST's unset (normal) type, and a card-frontend
// generate() is normal too because TavernHelper always assembles it with type 'normal'.
function presetGenerationType(mode) {
  var type = String(mode || 'normal')
    .toLowerCase()
    .trim();
  return type === 'new' || type === 'card-frontend' ? 'normal' : type;
}
function presetPromptTriggered(prompt, mode) {
  var triggers = prompt && prompt.injection_trigger;
  return !Array.isArray(triggers) || !triggers.length || triggers.includes(presetGenerationType(mode));
}
function presetPromptEnabled(prompt, order) {
  var row = (order || []).find(function (item) {
    return String((item && item.identifier) || '') === String((prompt && prompt.identifier) || '');
  });
  return row && row.enabled !== undefined ? row.enabled !== false : prompt && prompt.enabled !== false;
}
function presetPromptPosition(raw) {
  return Number(raw && raw.injection_position) === 1
    ? { type: 'in_chat', depth: Number(raw.injection_depth ?? 4), order: Number(raw.injection_order ?? 100) }
    : { type: 'relative' };
}
function presetSetRawPosition(raw, position) {
  raw.injection_position = position && position.type === 'in_chat' ? 1 : 0;
  raw.injection_depth = Number((position && position.depth) ?? 4);
  raw.injection_order = Number((position && position.order) ?? 100);
}
function presetRawNumber(raw, liveKey, storedKey, inUse) {
  var key = inUse && Object.prototype.hasOwnProperty.call(raw || {}, liveKey) ? liveKey : storedKey;
  return Number(raw && raw[key]);
}
// A stored preset's canonical field wins over a stale live alias. Preserve strings, aliases and
// out-of-range imports in the raw until this particular value is edited.
function presetSamplingNumber(raw, key) {
  if (!raw) return null;
  var value = raw[Object.hasOwn(raw, key) ? key : PRESET_SAMPLING_FIELDS[key].live];
  if (typeof value === 'string' && value.trim()) value = Number(value);
  return Number.isFinite(value) ? value : null;
}
function setPresetSamplingNumber(raw, key, value) {
  var live = PRESET_SAMPLING_FIELDS[key].live;
  if (value == null) {
    delete raw[key];
    delete raw[live];
  } else {
    raw[key] = value;
    if (Object.hasOwn(raw, live)) raw[live] = value;
  }
}
function applyPresetSampling(body, raw) {
  if (!raw || anthropicModelFeatures(body.model).noSampling) return;
  Object.keys(PRESET_SAMPLING_FIELDS).forEach(function (key) {
    var field = PRESET_SAMPLING_FIELDS[key],
      value = presetSamplingNumber(raw, key);
    if (value !== null && value >= field.min && value <= field.max && value !== default_preset.settings[key])
      body[key] = value;
  });
}
// A legacy definition without an id still needs a stable helper identity between get and replace.
// Keep that identity off the stored object and out of exports.
var presetTemporaryPromptIds = new WeakMap();
function presetHelperPromptId(raw) {
  if (raw && raw.identifier) return String(raw.identifier);
  if (!isObjectRecord(raw)) return presetUuid();
  if (!presetTemporaryPromptIds.has(raw)) presetTemporaryPromptIds.set(raw, presetUuid());
  return presetTemporaryPromptIds.get(raw);
}
function presetRawPromptToHelper(raw, order) {
  var id = presetHelperPromptId(raw),
    system = raw && raw.system_prompt === true && raw.marker !== true,
    placeholder = raw && raw.marker === true,
    normal = !system && !placeholder,
    prompt = {
      id: id,
      name: String((raw && raw.name) || 'unnamed'),
      enabled: presetPromptEnabled(raw, order),
      role: presetPromptRole(raw && raw.role),
    };
  if (normal || placeholder) prompt.position = presetPromptPosition(raw);
  if (normal || system) prompt.content = String((raw && raw.content) || '');
  if (raw && raw.extra) prompt.extra = cloneData(raw.extra);
  return prompt;
}
function presetRegexToHelper(script) {
  script = script || {};
  var placements = Array.isArray(script.placement) ? script.placement : [];
  return {
    id: String(script.id || ''),
    script_name: String(script.scriptName || ''),
    enabled: script.disabled !== true,
    find_regex: String(script.findRegex || ''),
    trim_strings: Array.isArray(script.trimStrings) ? cloneData(script.trimStrings) : [],
    replace_string: String(script.replaceString || ''),
    source: {
      user_input: placements.includes(1),
      ai_output: placements.includes(2),
      slash_command: placements.includes(3),
      world_info: placements.includes(5),
      reasoning: placements.includes(6),
    },
    destination: { display: script.markdownOnly === true, prompt: script.promptOnly === true },
    run_on_edit: script.runOnEdit === true,
    min_depth: Number.isFinite(script.minDepth) ? script.minDepth : null,
    max_depth: Number.isFinite(script.maxDepth) ? script.maxDepth : null,
  };
}
function presetRegexToRaw(script) {
  script = script || {};
  var source = script.source || {},
    placements = [];
  if (source.user_input) placements.push(1);
  if (source.ai_output) placements.push(2);
  if (source.slash_command) placements.push(3);
  if (source.world_info) placements.push(5);
  if (source.reasoning) placements.push(6);
  return {
    id: String(script.id || presetUuid()),
    scriptName: String(script.script_name || ''),
    disabled: script.enabled === false,
    findRegex: String(script.find_regex || ''),
    replaceString: String(script.replace_string || ''),
    trimStrings: Array.isArray(script.trim_strings) ? cloneData(script.trim_strings) : [],
    placement: placements,
    markdownOnly: Boolean(script.destination && script.destination.display),
    promptOnly: Boolean(script.destination && script.destination.prompt),
    runOnEdit: Boolean(script.run_on_edit),
    substituteRegex: 0,
    minDepth: Number.isFinite(script.min_depth) ? script.min_depth : null,
    maxDepth: Number.isFinite(script.max_depth) ? script.max_depth : null,
  };
}
function presetRawToHelper(raw, options) {
  raw = raw && typeof raw === 'object' ? raw : {};
  options = options || {};
  var inUse = options.inUse === true,
    order = presetOrderItems(raw),
    all = (Array.isArray(raw.prompts) ? raw.prompts : []).map(function (prompt) {
      return presetRawPromptToHelper(prompt, order);
    }),
    usedIds = order.map(function (row) {
      return String((row && row.identifier) || '');
    }),
    seenUsed = new Set(),
    used = usedIds
      .map(function (id) {
        if (seenUsed.has(id)) return null;
        seenUsed.add(id);
        return all.find(function (prompt) {
          return prompt.id === id;
        });
      })
      .filter(Boolean),
    unused = all.filter(function (prompt) {
      return !seenUsed.has(prompt.id);
    }),
    extensions = cloneData(raw.extensions || {});
  if (Array.isArray(extensions.regex_scripts))
    extensions.regex_scripts = extensions.regex_scripts.map(presetRegexToHelper);
  var imageEnabled =
    raw.image_inlining === true ||
    raw.media_inlining === 'auto' ||
    raw.media_inlining === 'images' ||
    raw.media_inlining === 'all';
  return {
    settings: {
      max_context: Number(raw.openai_max_context),
      max_completion_tokens: Number(raw.openai_max_tokens),
      reply_count: Number(raw.n),
      should_stream: Boolean(raw.stream_openai),
      temperature: presetSamplingNumber(raw, 'temperature') ?? default_preset.settings.temperature,
      frequency_penalty: presetSamplingNumber(raw, 'frequency_penalty') ?? default_preset.settings.frequency_penalty,
      presence_penalty: presetSamplingNumber(raw, 'presence_penalty') ?? default_preset.settings.presence_penalty,
      repetition_penalty: presetRawNumber(raw, 'repetition_penalty_openai', 'repetition_penalty', inUse),
      top_p: presetSamplingNumber(raw, 'top_p') ?? default_preset.settings.top_p,
      min_p: presetRawNumber(raw, 'min_p_openai', 'min_p', inUse),
      top_k: presetRawNumber(raw, 'top_k_openai', 'top_k', inUse),
      top_a: presetRawNumber(raw, 'top_a_openai', 'top_a', inUse),
      seed: Number(raw.seed),
      squash_system_messages: Boolean(raw.squash_system_messages),
      reasoning_effort: String(raw.reasoning_effort || 'auto'),
      request_thoughts: Boolean(raw.show_thoughts),
      request_images: Boolean(raw.request_images),
      enable_web_search: Boolean(raw.enable_web_search),
      allow_sending_images: imageEnabled ? String(raw.inline_image_quality || 'auto') : 'disabled',
      allow_sending_videos:
        Boolean(raw.video_inlining) || raw.media_inlining === 'videos' || raw.media_inlining === 'all',
      character_name_prefix:
        { '-1': 'none', '0': 'default', '1': 'completion', '2': 'content' }[String(raw.names_behavior)] || 'none',
      wrap_user_messages_in_quotes: Boolean(raw.wrap_in_quotes),
    },
    prompts: used,
    prompts_unused: unused,
    extensions: extensions,
  };
}
function presetEnsureUniquePrompts(preset) {
  var seen = new Set();
  function rows(source) {
    return (Array.isArray(source) ? source : []).map(function (value) {
      var prompt = Object.assign({}, value || {}),
        id = String(prompt.id || presetUuid());
      if (seen.has(id)) {
        if (!isPresetNormalPrompt({ id: id })) throw new Error("修改的预设中存在重复的系统/占位提示词 '" + id + "'");
        id = presetUuid();
      }
      seen.add(id);
      prompt.id = id;
      return prompt;
    });
  }
  preset.prompts = rows(preset.prompts);
  preset.prompts_unused = rows(preset.prompts_unused);
  return preset;
}
function presetHelperPromptToRaw(prompt) {
  var normal = isPresetNormalPrompt(prompt),
    system = isPresetSystemPrompt(prompt),
    placeholder = isPresetPlaceholderPrompt(prompt),
    raw = {
      identifier: String(prompt.id),
      name: String(prompt.name || 'unnamed'),
      enabled: prompt.enabled !== false,
      role: presetPromptRole(prompt.role),
    };
  if ((normal || placeholder) && !['dialogueExamples', 'chatHistory'].includes(String(prompt.id)))
    presetSetRawPosition(raw, prompt.position);
  if (normal || system) raw.content = String(prompt.content || '');
  raw.system_prompt = system || placeholder;
  raw.marker = placeholder;
  if (prompt.extra) raw.extra = cloneData(prompt.extra);
  raw.forbid_overrides = false;
  return raw;
}
// Writes into a copy of the raw definition only the fields whose helper form differs from the source's.
function presetPatchRawPrompt(source, prompt) {
  if (!source) return presetHelperPromptToRaw(prompt);
  var next = cloneData(source),
    before = presetRawPromptToHelper(source, []);
  if (String(prompt.id) !== before.id) next.identifier = String(prompt.id);
  if (String(prompt.name || 'unnamed') !== before.name) next.name = String(prompt.name || 'unnamed');
  if (String(prompt.role || 'system') !== before.role) next.role = presetPromptRole(prompt.role);
  if (
    Object.prototype.hasOwnProperty.call(prompt, 'content') &&
    String(prompt.content || '') !== String(before.content || '')
  )
    next.content = String(prompt.content || '');
  if (JSON.stringify(prompt.extra) !== JSON.stringify(before.extra)) {
    if (prompt.extra === undefined) delete next.extra;
    else next.extra = cloneData(prompt.extra);
  }
  var position = prompt.position || { type: 'relative' };
  if (JSON.stringify(position) !== JSON.stringify(before.position || { type: 'relative' }))
    presetSetRawPosition(next, position);
  return next;
}
// Rows grouped by String(row[key]) into queues in source order, so a patch pairs the n-th row of an id on one side
// with the n-th row of that id on the other.
function presetQueuesById(rows, key) {
  var queues = new Map();
  (Array.isArray(rows) ? rows : []).forEach(function (row) {
    var id = String((row && row[key]) || ''),
      queue = queues.get(id);
    if (queue) queue.push(row);
    else queues.set(id, [row]);
  });
  return queues;
}
function presetPatchRegexRows(sourceRows, helperRows) {
  var queues = presetQueuesById(sourceRows, 'id');
  return (Array.isArray(helperRows) ? helperRows : []).map(function (helper) {
    var source = queues.get(String((helper && helper.id) || ''))?.shift();
    if (!source) return presetRegexToRaw(helper);
    var next = cloneData(source),
      before = presetRegexToHelper(source),
      desired = presetRegexToRaw(helper);
    Object.keys(desired).forEach(function (key) {
      var helperKey = {
        scriptName: 'script_name',
        disabled: 'enabled',
        findRegex: 'find_regex',
        replaceString: 'replace_string',
        trimStrings: 'trim_strings',
        runOnEdit: 'run_on_edit',
        minDepth: 'min_depth',
        maxDepth: 'max_depth',
      }[key];
      if (helperKey && JSON.stringify(helper[helperKey]) === JSON.stringify(before[helperKey])) return;
      if (key === 'placement' && JSON.stringify(helper.source) === JSON.stringify(before.source)) return;
      if (
        (key === 'markdownOnly' || key === 'promptOnly') &&
        JSON.stringify(helper.destination) === JSON.stringify(before.destination)
      )
        return;
      next[key] = cloneData(desired[key]);
    });
    return next;
  });
}
function presetHelperFreshRaw(preset) {
  var settings = preset.settings || {},
    used = preset.prompts || [],
    unused = preset.prompts_unused || [],
    extensions = cloneData(preset.extensions || {});
  if (Array.isArray(extensions.regex_scripts))
    extensions.regex_scripts = extensions.regex_scripts.map(presetRegexToRaw);
  return {
    max_context_unlocked: true,
    openai_max_context: settings.max_context,
    openai_max_tokens: settings.max_completion_tokens,
    n: settings.reply_count,
    stream_openai: settings.should_stream,
    temp_openai: settings.temperature,
    freq_pen_openai: settings.frequency_penalty,
    pres_pen_openai: settings.presence_penalty,
    top_p_openai: settings.top_p,
    repetition_penalty_openai: settings.repetition_penalty,
    min_p_openai: settings.min_p,
    top_k_openai: settings.top_k,
    top_a_openai: settings.top_a,
    temperature: settings.temperature,
    frequency_penalty: settings.frequency_penalty,
    presence_penalty: settings.presence_penalty,
    top_p: settings.top_p,
    repetition_penalty: settings.repetition_penalty,
    min_p: settings.min_p,
    top_k: settings.top_k,
    top_a: settings.top_a,
    seed: settings.seed,
    squash_system_messages: settings.squash_system_messages,
    reasoning_effort: settings.reasoning_effort,
    show_thoughts: settings.request_thoughts,
    request_images: settings.request_images,
    enable_web_search: settings.enable_web_search,
    image_inlining: settings.allow_sending_images !== 'disabled',
    inline_image_quality: settings.allow_sending_images === 'disabled' ? 'auto' : settings.allow_sending_images,
    video_inlining: settings.allow_sending_videos,
    names_behavior: { none: -1, default: 0, completion: 1, content: 2 }[settings.character_name_prefix],
    wrap_in_quotes: settings.wrap_user_messages_in_quotes,
    prompts: used.concat(unused).map(presetHelperPromptToRaw),
    prompt_order: [
      {
        character_id: 100001,
        order: used.map(function (prompt) {
          return { identifier: String(prompt.id), enabled: prompt.enabled !== false };
        }),
      },
    ],
    extensions: extensions,
  };
}
// Patches a base raw with a helper preset so that everything the helper did not change keeps the base's raw form:
// unknown fields, key order, duplicate order rows and rows of ids the preset does not define.
var presetHelperToRaw = (function () {
  // Helper settings and the raw key a changed one writes; the base keeps every other raw setting key.
  var SETTING_RAW_KEYS = {
    max_context: 'openai_max_context',
    max_completion_tokens: 'openai_max_tokens',
    reply_count: 'n',
    should_stream: 'stream_openai',
    temperature: 'temperature',
    frequency_penalty: 'frequency_penalty',
    presence_penalty: 'presence_penalty',
    repetition_penalty: 'repetition_penalty',
    top_p: 'top_p',
    min_p: 'min_p',
    top_k: 'top_k',
    top_a: 'top_a',
    seed: 'seed',
    squash_system_messages: 'squash_system_messages',
    reasoning_effort: 'reasoning_effort',
    request_thoughts: 'show_thoughts',
    request_images: 'request_images',
    enable_web_search: 'enable_web_search',
    character_name_prefix: 'names_behavior',
    wrap_user_messages_in_quotes: 'wrap_in_quotes',
  };
  // Each base definition is patched by the next helper prompt with its identifier; helper prompts left over are new.
  function patchDefinitions(base, prompts) {
    var queues = presetQueuesById(prompts, 'id'),
      consumed = new Set(),
      patched = (Array.isArray(base.prompts) ? base.prompts : [])
        .map(function (source) {
          var prompt = queues.get(String((source && source.identifier) || ''))?.shift();
          if (!prompt) return null;
          consumed.add(prompt);
          return presetPatchRawPrompt(source, prompt);
        })
        .filter(Boolean);
    prompts.forEach(function (prompt) {
      if (!consumed.has(prompt)) patched.push(presetPatchRawPrompt(null, prompt));
    });
    return patched;
  }
  // The active order in the helper's order: an id takes over all of its base rows (or one new row) with the helper's
  // enabled state. The rows refill, in turn, the base slots of defined or used ids, so rows of ids the preset never
  // defines stay where they were; rows beyond those slots are appended.
  function rebuildOrder(base, used) {
    var baseOrder = presetOrderItems(base),
      definedIds = new Set(
        (base.prompts || []).map(function (row) {
          return String((row && row.identifier) || '');
        })
      ),
      usedIds = used.map(function (prompt) {
        return String((prompt && prompt.id) || '');
      }),
      usedSet = new Set(usedIds),
      helperById = new Map(),
      orderQueues = presetQueuesById(baseOrder, 'identifier'),
      ordered = [],
      cursor = 0,
      rebuilt = [];
    used.forEach(function (prompt) {
      if (!helperById.has(String(prompt.id))) helperById.set(String(prompt.id), prompt);
    });
    usedIds.forEach(function (id) {
      var rows = orderQueues.get(id) || [{ identifier: id, enabled: true }],
        prompt = helperById.get(id);
      orderQueues.delete(id);
      rows.forEach(function (row) {
        var copy = cloneData(row);
        copy.enabled = prompt && prompt.enabled !== false;
        ordered.push(copy);
      });
    });
    baseOrder.forEach(function (row) {
      var id = String((row && row.identifier) || '');
      if (!definedIds.has(id) && !usedSet.has(id)) rebuilt.push(cloneData(row));
      else if (cursor < ordered.length) rebuilt.push(ordered[cursor++]);
    });
    while (cursor < ordered.length) rebuilt.push(ordered[cursor++]);
    return rebuilt;
  }
  // The helper's extensions replace the base's, except regex rows, which are patched row by row.
  function patchExtensions(next, base, extensions) {
    if (!next.extensions || typeof next.extensions !== 'object' || Array.isArray(next.extensions)) next.extensions = {};
    Object.keys(extensions).forEach(function (key) {
      if (key === 'regex_scripts')
        next.extensions.regex_scripts = presetPatchRegexRows(
          base.extensions && base.extensions.regex_scripts,
          extensions.regex_scripts
        );
      else next.extensions[key] = cloneData(extensions[key]);
    });
    Object.keys(next.extensions).forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(extensions, key)) delete next.extensions[key];
    });
  }
  function patchSettings(next, settings, baseSettings, generated) {
    Object.keys(SETTING_RAW_KEYS).forEach(function (key) {
      if (JSON.stringify(settings[key]) === JSON.stringify(baseSettings[key])) return;
      var rawKey = SETTING_RAW_KEYS[key],
        value = generated[rawKey];
      if (Object.hasOwn(PRESET_SAMPLING_FIELDS, key)) return setPresetSamplingNumber(next, key, value);
      if (value === undefined) delete next[rawKey];
      else next[rawKey] = cloneData(value);
    });
  }
  return function presetHelperToRaw(preset, base, baseHelper) {
    if (!base) return presetHelperFreshRaw(presetEnsureUniquePrompts(preset));
    var next = cloneData(base),
      extensions = preset.extensions || {};
    // Compare against the exact view the updater read: legacy prompts can have temporary ids and
    // in-use settings can come from different aliases. A sampler edit must not bake either into raw.
    if (
      !completionPresetDraftValueEqual(preset.prompts || [], baseHelper.prompts) ||
      !completionPresetDraftValueEqual(preset.prompts_unused || [], baseHelper.prompts_unused)
    ) {
      preset = presetEnsureUniquePrompts(preset);
      next.prompts = patchDefinitions(base, preset.prompts.concat(preset.prompts_unused));
      var active = presetOrderRow(next),
        order = rebuildOrder(base, preset.prompts);
      if (active) active.order = order;
      else {
        if (!Array.isArray(next.prompt_order)) next.prompt_order = [];
        next.prompt_order.push({ character_id: 100001, order: order });
      }
    }
    if (!completionPresetDraftValueEqual(extensions, baseHelper.extensions)) patchExtensions(next, base, extensions);
    patchSettings(next, preset.settings || {}, baseHelper.settings, presetHelperFreshRaw(preset));
    return next;
  };
})();
var PRESET_CARD_OVERRIDE_SLOT_NAMES = { main: '主提示词', jailbreak: '发送后指令' };
// main / jailbreak ship empty so a card's system_prompt / post_history_instructions fill them.
function presetRawCardOverrideSlot(identifier) {
  return {
    identifier: identifier,
    name: PRESET_CARD_OVERRIDE_SLOT_NAMES[identifier],
    system_prompt: true,
    role: 'system',
    content: '',
    marker: false,
  };
}
function presetRawPlaceholder(identifier) {
  return { identifier: identifier, name: PRESET_PLACEHOLDER_ST_NAMES[identifier], system_prompt: true, marker: true };
}
function presetRawWithOrder(prompts, order, disabled) {
  disabled = disabled || [];
  return {
    prompts: prompts,
    prompt_order: [
      {
        character_id: 100001,
        order: order.map(function (identifier) {
          return { identifier: identifier, enabled: !disabled.includes(identifier) };
        }),
      },
    ],
    wi_format: DEFAULT_WI_FORMAT,
    personality_format: DEFAULT_PERSONALITY_FORMAT,
    scenario_format: DEFAULT_SCENARIO_FORMAT,
    continue_nudge_prompt: DEFAULT_CONTINUATION_POST_HISTORY_TPL,
    impersonation_prompt: DEFAULT_IMPERSONATION_PROMPT,
    assistant_prefill: '',
  };
}
// A new preset starts from SillyTavern's bare structure: its default order without the preset-owned slots, that is
// the placeholders plus the card-overridable slots, with no prompt text. Formats and utility prompts keep Yeyu's defaults.
function presetRawSkeleton() {
  return presetRawWithOrder(
    PRESET_CARD_OVERRIDE_SLOT_IDS.map(presetRawCardOverrideSlot).concat(
      PRESET_PLACEHOLDER_IDS.map(presetRawPlaceholder)
    ),
    PRESET_ST_DEFAULT_PROMPT_ORDER.map(function (item) {
      return item.identifier;
    }).filter(function (identifier) {
      return PRESET_CARD_OVERRIDE_SLOT_IDS.includes(identifier) || PRESET_PLACEHOLDER_IDS.includes(identifier);
    })
  );
}
var PRESET_RAW_ALL_TRIGGERS = ['normal', 'continue', 'swipe', 'regenerate', 'quiet', 'impersonate'];
// The two prompts that carry the card's main and post-history text; the same fields as a placeholder plus text and triggers.
function presetRawSlot(identifier, name, content) {
  return {
    identifier: identifier,
    name: name,
    system_prompt: true,
    role: 'system',
    content: content,
    marker: false,
    injection_trigger: PRESET_RAW_ALL_TRIGGERS.slice(),
  };
}
function presetRawInjection(identifier, name, role, content, triggers) {
  return {
    identifier: identifier,
    name: name,
    role: role,
    content: content,
    system_prompt: false,
    marker: false,
    injection_position: 0,
    injection_depth: 4,
    injection_order: 100,
    forbid_overrides: false,
    injection_trigger: (triggers || PRESET_RAW_ALL_TRIGGERS).slice(),
  };
}
function presetRawDefault() {
  return {
    prompts: [
      presetRawSlot('main', '📌 主提示词', ''),
      presetRawSlot('jailbreak', '📌 发送后指令', DEFAULT_POST_HISTORY_PROMPT),
      presetRawPlaceholder('worldInfoBefore'),
      presetRawPlaceholder('personaDescription'),
      presetRawPlaceholder('charDescription'),
      presetRawPlaceholder('charPersonality'),
      presetRawPlaceholder('scenario'),
      presetRawPlaceholder('worldInfoAfter'),
      presetRawPlaceholder('dialogueExamples'),
      presetRawPlaceholder('chatHistory'),
      presetRawInjection('d9666911-9f85-4e95-bf7c-cf22f4b7b3ae', '📌 前置', 'system', DEFAULT_CARD_OPEN_TAG),
      presetRawInjection('41f64106-2525-4ad2-879e-6857dd9ef0ec', '📌 过度', 'system', DEFAULT_CARD_TRANSITION_PROMPT),
      presetRawInjection('646238cc-dabb-43e5-a238-7c59b6c5a29b', '🎯 执行参数', 'system', DEFAULT_TURN_PARAMS_PROMPT),
      presetRawInjection(
        'a934a37a-ae35-4423-8fbb-abcb682b1b49',
        '📚 语言与格式规范',
        'system',
        DEFAULT_LANGUAGE_FORMAT_PROMPT
      ),
      presetRawInjection(
        '7b418fd2-852b-491c-9ea2-1dc7af43a383',
        '🔒 执行原则',
        'system',
        DEFAULT_CARD_EXECUTION_PROMPT
      ),
      presetRawInjection(
        'f953be97-c411-43db-a744-1fe66511489e',
        '❌ 防抢话（二选一）',
        'system',
        DEFAULT_USER_STRICT_PROMPT,
        ['normal', 'continue', 'swipe', 'regenerate', 'quiet']
      ),
      presetRawInjection(
        '8944a336-d6d9-48c7-8918-f909fbcbea96',
        '✔️ 抢话（二选一）',
        'system',
        DEFAULT_USER_TAKEOVER_PROMPT,
        ['normal', 'continue', 'swipe', 'regenerate', 'quiet']
      ),
      presetRawInjection('f29a122d-02f4-4871-85f1-059a9d8304a8', '🧠 回复前构思', 'system', DEFAULT_PRE_REPLY_PROMPT),
      presetRawInjection('76258373-0ab3-419d-ae9e-365bd721ea80', '🪪 二次强化', 'user', DEFAULT_AUX_PROMPT),
      presetRawInjection('cd553846-565c-440a-85f8-5ad3adf26d41', '🪪 确认身份', 'assistant', DEFAULT_ENHANCE_PROMPT),
      presetRawInjection('785b0a28-36f7-4b16-9ef7-64db5e1304e6', '📜 创作框架', 'system', DEFAULT_FRAMEWORK_PROMPT),
      presetRawInjection(
        '53286048-c07b-45c5-8a39-7f6e3566a18c',
        '🖋️ 通用：写作原则',
        'system',
        DEFAULT_WRITING_PRINCIPLES_PROMPT
      ),
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: '785b0a28-36f7-4b16-9ef7-64db5e1304e6', enabled: true },
          { identifier: '646238cc-dabb-43e5-a238-7c59b6c5a29b', enabled: true },
          { identifier: 'a934a37a-ae35-4423-8fbb-abcb682b1b49', enabled: true },
          { identifier: 'd9666911-9f85-4e95-bf7c-cf22f4b7b3ae', enabled: true },
          { identifier: 'main', enabled: true },
          { identifier: 'worldInfoBefore', enabled: true },
          { identifier: 'personaDescription', enabled: true },
          { identifier: 'charDescription', enabled: true },
          { identifier: 'charPersonality', enabled: true },
          { identifier: 'scenario', enabled: true },
          { identifier: 'worldInfoAfter', enabled: true },
          { identifier: 'dialogueExamples', enabled: true },
          { identifier: 'jailbreak', enabled: true },
          { identifier: '41f64106-2525-4ad2-879e-6857dd9ef0ec', enabled: true },
          { identifier: '76258373-0ab3-419d-ae9e-365bd721ea80', enabled: true },
          { identifier: 'cd553846-565c-440a-85f8-5ad3adf26d41', enabled: true },
          { identifier: 'chatHistory', enabled: true },
          { identifier: '53286048-c07b-45c5-8a39-7f6e3566a18c', enabled: true },
          { identifier: 'f953be97-c411-43db-a744-1fe66511489e', enabled: false },
          { identifier: '8944a336-d6d9-48c7-8918-f909fbcbea96', enabled: true },
          { identifier: 'f29a122d-02f4-4871-85f1-059a9d8304a8', enabled: true },
          { identifier: '7b418fd2-852b-491c-9ea2-1dc7af43a383', enabled: true },
        ],
      },
    ],
    wi_format: DEFAULT_WI_FORMAT,
    personality_format: DEFAULT_PERSONALITY_FORMAT,
    scenario_format: DEFAULT_SCENARIO_FORMAT,
    continue_nudge_prompt: DEFAULT_CONTINUATION_POST_HISTORY_TPL,
    impersonation_prompt: DEFAULT_IMPERSONATION_PROMPT,
    assistant_prefill: '',
    new_chat_prompt: DEFAULT_NEW_CHAT_PROMPT,
    new_example_chat_prompt: DEFAULT_NEW_EXAMPLE_CHAT_PROMPT,
    send_if_empty: '',
  };
}
function getPresetNames() {
  return cloneData(
    ['in_use'].concat(
      presetRows().map(function (row) {
        return String(row.name || '');
      })
    )
  );
}
function getLoadedPresetName() {
  return presetSettingsStore().activeChatCompletionPresetName;
}
function completionPresetAwaitRuntime(live) {
  if (live && _completionPresetRuntimeTransaction && _completionPresetRuntimeTransaction.internalLives.has(live))
    return Promise.reject(
      new Error('预设正在切换，当前预设脚本不能在载入或切换事件内发起生成；请等预设切换完成后重试')
    );
  return _completionPresetRuntimeBarrier;
}
function completionPresetQueueRuntime(callback) {
  var task = _completionPresetRuntimeBarrier.then(callback);
  _completionPresetRuntimeBarrier = task.then(
    function () {
      return true;
    },
    function () {
      return false;
    }
  );
  return task;
}
function completionPresetEventSettingsToUpdate() {
  return cloneData(COMPLETION_PRESET_EVENT_SETTINGS_TO_UPDATE);
}
function completionPresetEventRuntimeSettings(raw) {
  var out = {};
  raw = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  Object.keys(COMPLETION_PRESET_EVENT_SETTINGS_TO_UPDATE).forEach(function (presetKey) {
    var settingKey = COMPLETION_PRESET_EVENT_SETTINGS_TO_UPDATE[presetKey][1];
    if (Object.prototype.hasOwnProperty.call(raw, presetKey)) out[settingKey] = cloneData(raw[presetKey]);
    else if (Object.hasOwn(PRESET_SAMPLING_FIELDS, presetKey) && Object.hasOwn(raw, settingKey))
      out[settingKey] = cloneData(raw[settingKey]);
  });
  return out;
}
function completionPresetEventRawFromSettings(settings, base) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings))
    throw new Error('保存聊天补全预设失败：settings 必须是对象');
  var raw = base && typeof base === 'object' && !Array.isArray(base) ? cloneData(base) : {};
  Object.keys(COMPLETION_PRESET_EVENT_SETTINGS_TO_UPDATE).forEach(function (presetKey) {
    var settingKey = COMPLETION_PRESET_EVENT_SETTINGS_TO_UPDATE[presetKey][1];
    if (!Object.hasOwn(settings, settingKey)) return;
    if (Object.hasOwn(PRESET_SAMPLING_FIELDS, presetKey))
      setPresetSamplingNumber(raw, presetKey, settings[settingKey]);
    else raw[presetKey] = cloneData(settings[settingKey]);
  });
  if (!Array.isArray(raw.prompts) || !Array.isArray(raw.prompt_order))
    throw new Error('保存聊天补全预设失败：settings 缺少 prompts 或 prompt_order');
  return raw;
}
function completionPresetName(settings) {
  return String((settings && settings.activeChatCompletionPresetName) || YEYU_DEFAULT_PRESET_NAME);
}
async function completionPresetStageEventSave(liveSettings, nextSettings, name, eventSettings, onPersist) {
  name = String(name || '').trim();
  if (!name) throw new Error('保存聊天补全预设失败：预设名称不能为空');
  var mutation = createMutationJournal();
  mutation.capture(liveSettings, ['chatCompletionPresets'], true);
  mutation.capture(nextSettings, ['chatCompletionPresets'], true);
  var liveRows = liveSettings.chatCompletionPresets || (liveSettings.chatCompletionPresets = []),
    nextRows = Array.isArray(nextSettings.chatCompletionPresets) ? nextSettings.chatCompletionPresets : null,
    baseRow = (nextRows || liveRows).find(function (item) {
      return String((item && item.name) || '') === name;
    }),
    raw = completionPresetEventRawFromSettings(eventSettings, baseRow && baseRow.preset);
  function write(rows) {
    var row = rows.find(function (item) {
      return String((item && item.name) || '') === name;
    });
    if (row) {
      mutation.capture(row, ['preset'], true);
      row.preset = cloneData(raw);
    } else mutation.splice(rows, rows.length, 0, [{ name: name, preset: cloneData(raw) }]);
  }
  write(liveRows);
  if (nextRows) write(nextRows);
  mutation.seal();
  try {
    if (typeof saveData === 'function') await saveData('meta', { urgent: true });
    if (typeof onPersist === 'function') onPersist(mutation.rollback);
  } catch (error) {
    mutation.rollback();
    throw error;
  }
}
// buildPatch runs inside the queue and returns only the preset-owned settings keys this transaction writes.
// `options.onSaveError` takes a failed save instead of the caller; `options.recycle` returns the presets this one deletes.
function completionPresetApplySettings(buildPatch, name, options) {
  return completionPresetQueueRuntime(function () {
    return completionPresetApplySettingsInQueue(buildPatch, name, options);
  });
}
// The transaction body for callers that already hold a completionPresetQueueRuntime slot and must decide
// what to write from the settings they see there; queueing it again from inside the slot would deadlock.
var completionPresetApplySettingsInQueue = (function () {
  // Publishes the runtime transaction, with the outgoing live internal to it, and builds the oai_preset_changed_before
  // payload, whose savePreset stages event saves that the transaction keeps the rollbacks of.
  function openTransaction(settingsRef, patch, name) {
    var oldName = completionPresetName(settingsRef),
      oldRaw = settingsRef.chatCompletionPresetInUse || completionPresetDefaultRaw(settingsRef),
      pending = cloneData(patch.chatCompletionPresetInUse || completionPresetDefaultRaw(settingsRef)),
      oldLive = typeof _cardScriptLibraryLive !== 'undefined' ? _cardScriptLibraryLive : null,
      run = {
        transaction: { internalLives: new Set() },
        oldLive: oldLive,
        eventRollbacks: [],
        eventPersisted: false,
        applied: false,
      };
    if (oldLive) run.transaction.internalLives.add(oldLive);
    _completionPresetRuntimeTransaction = run.transaction;
    run.eventData = {
      preset: pending,
      presetName: String(name || YEYU_DEFAULT_PRESET_NAME),
      settingsToUpdate: completionPresetEventSettingsToUpdate(),
      settings: completionPresetEventRuntimeSettings(oldRaw),
      savePreset: function (saveName, settings) {
        return completionPresetStageEventSave(settingsRef, patch, saveName, settings, function (rollback) {
          run.eventPersisted = true;
          run.eventRollbacks.push(rollback);
        });
      },
      presetNameBefore: oldName,
    };
    return run;
  }
  // The manager, loadPreset and active imports all announce the incoming raw. Fold the event's
  // sampler edits over any helper write to that row, without persisting unrelated temporary prompts.
  function mergeIncomingSampling(patch, pending, name) {
    var rows = patch.chatCompletionPresets || presetRows(),
      row = name && rows.find(function (item) { return item.name === name; }),
      raw = row ? row.preset : patch.chatCompletionPresetDefaultSampling;
    if (!raw) return;
    var saved = presetSamplingLayer(raw),
      incoming = presetSamplingLayer(pending),
      layer = presetMergeChanges(presetSamplingLayer(patch.chatCompletionPresetInUse), saved, incoming);
    replacePresetSamplingLayer(pending, layer);
    if (!row || completionPresetDraftValueEqual(layer, saved)) return;
    if (!patch.chatCompletionPresets) {
      patch.chatCompletionPresets = rows.slice();
      var copy = Object.assign({}, row, { preset: Object.assign({}, row.preset) });
      patch.chatCompletionPresets[rows.indexOf(row)] = copy;
      row = copy;
    }
    replacePresetSamplingLayer(row.preset, layer);
  }
  // Writes the patch's changed keys into the live settings under the journal.
  function applyPatch(run, settingsRef, patch, mutation) {
    var active = patch.activeChatCompletionPresetName ?? settingsRef.activeChatCompletionPresetName,
      pending = cloneData(run.eventData.preset);
    mergeIncomingSampling(patch, pending, active);
    storeActivePresetRaw(patch, pending, !active);
    var keys = Object.keys(patch);
    mutation.capture(settingsRef, keys, true);
    keys.forEach(function (key) {
      if (JSON.stringify(settingsRef[key]) !== JSON.stringify(patch[key])) settingsRef[key] = cloneData(patch[key]);
    });
    mutation.seal();
    run.applied = true;
  }
  // Lets the outgoing library adjust the preset, then applies and saves it; a failure undoes all of it. Returns false
  // when the save failed and onSaveError took the error.
  async function commitPatch(run, settingsRef, patch, options) {
    var mutation = createMutationJournal(),
      saveError;
    try {
      if (typeof cardScriptLibrarySillyTavernEmitAsync === 'function')
        await cardScriptLibrarySillyTavernEmitAsync('oai_preset_changed_before', [run.eventData], run.oldLive);
      else if (typeof cardScriptLibrarySillyTavernEmit === 'function')
        cardScriptLibrarySillyTavernEmit('oai_preset_changed_before', [run.eventData]);
      if (options.beforeApply) options.beforeApply();
      var recycled = options.recycle ? options.recycle() : [];
      applyPatch(run, settingsRef, patch, mutation);
      if (typeof saveData === 'function') {
        try {
          await saveData('meta', { urgent: true, recycle: { put: recycled } });
        } catch (error) {
          saveError = error;
          throw error;
        }
      }
      return true;
    } catch (error) {
      if (run.applied || run.eventPersisted) {
        mutation.rollback();
        run.eventRollbacks.reverse().forEach(function (rollback) {
          rollback();
        });
        if (run.eventPersisted && typeof saveData === 'function')
          await saveData(['meta', 'sessions'], { urgent: true });
      }
      if (!options.onSaveError || error !== saveError) throw error;
      options.onSaveError(error);
      return false;
    }
  }
  return async function completionPresetApplySettingsInQueue(buildPatch, name, options) {
    var settingsRef = D.settings,
      patch = buildPatch(settingsRef),
      run = openTransaction(settingsRef, patch, name);
    try {
      run.transaction.samplingDrafts = options?.samplingDrafts;
      if (!(await commitPatch(run, settingsRef, patch, options || {}))) return false;
      // The preset is saved and in use from here on, whatever its scripts do while they restart.
      try {
        await completionPresetRefreshRuntime(run.eventData.presetName, run.transaction);
      } catch (error) {
        if (typeof toast === 'function') toast('预设已经生效，但它的脚本没能重新载入：' + error.message, 'err');
      }
      return true;
    } finally {
      if (_completionPresetRuntimeTransaction === run.transaction) _completionPresetRuntimeTransaction = null;
    }
  };
})();
// Starts char's card script library and returns its live; a live started inside a preset transaction is internal to it.
function completionPresetStartCardScripts(char, transaction) {
  var live = char && typeof syncCardScriptLibrary === 'function' ? syncCardScriptLibrary(char) : null;
  if (live && transaction) transaction.internalLives.add(live);
  return live;
}
async function loadPreset(name) {
  var row = presetNamedRow(name);
  if (!row) return false;
  try {
    await completionPresetApplySettings(function () {
      return { activeChatCompletionPresetName: String(row.name), chatCompletionPresetInUse: cloneData(row.preset) };
    }, row.name);
    completionPresetSyncDraftRows(row.name);
    return true;
  } catch (error) {
    if (typeof toast === 'function') toast('预设切换保存失败，原预设已恢复：' + error.message, 'err');
    return false;
  }
}
function getPreset(name) {
  var inUse = name === 'in_use',
    raw = inUse ? activeCompletionPresetRaw() : (presetNamedRow(name) || {}).preset;
  if (!raw) throw new Error("预设 '" + name + "' 不存在");
  return cloneData(presetRawToHelper(raw, { inUse: inUse }));
}
function completionPresetRawForGeneration(name) {
  name = String(name || 'in_use');
  var raw = name === 'in_use' ? activeCompletionPresetRaw() : (presetNamedRow(name) || {}).preset;
  if (!raw) throw new Error("预设 '" + name + "' 不存在");
  return cloneData(raw);
}
async function createPreset(name, preset) {
  if (getPresetNames().includes(String(name))) return false;
  await createOrReplacePreset(name, preset === undefined ? default_preset : preset);
  return true;
}
// Like TavernHelper, a write announces no preset change. It waits for a switch queued but not yet running, so it lands
// on the preset in use once that switch is done and the switch never overwrites it; any write made while a switch is
// running (not only from its events or the preset scripts it starts) writes the preset in use at that moment, as in
// SillyTavern. The named copy of the preset in use and an open manager's draft follow the write (DATA_MODEL §2.1.4).
async function createOrReplacePreset(name, preset) {
  return writeHelperPreset(name, preset);
}
async function writeHelperPreset(name, preset, previous) {
  name = String(name);
  preset = preset === undefined ? default_preset : preset;
  var write = async function () {
    var settings = presetSettingsStore(),
      inUse = name === 'in_use',
      row = inUse ? null : presetNamedRow(name),
      activeRow = presetNamedRow(String(settings.activeChatCompletionPresetName || '')),
      existing = getPresetNames().includes(name),
      base = inUse ? activeCompletionPresetRaw() : row && row.preset,
      raw = presetHelperToRaw(preset, base, previous || (base && presetRawToHelper(base, { inUse: inUse }))),
      journal = createMutationJournal(),
      rollbackDraft = null;
    journal.capture(settings, [
      'chatCompletionPresetInUse', 'chatCompletionPresetDefaultExtensions', 'chatCompletionPresetDefaultSampling',
    ], true);
    if (activeRow) journal.capture(activeRow, ['preset'], true);
    if (row) journal.capture(row, ['preset'], true);
    if (inUse) storeActivePresetRaw(settings, raw, !settings.activeChatCompletionPresetName);
    else if (row) row.preset = raw;
    else journal.splice(presetRows(), presetRows().length, 0, [{ name: name, preset: raw }]);
    // The sync writes the named copy and the in-use raw inside the journal, so a failed save undoes it as well.
    var syncError = null;
    try {
      rollbackDraft = completionPresetSyncHostWrite(name);
    } catch (error) {
      syncError = error;
    }
    journal.seal();
    try {
      if (syncError) throw syncError;
      await saveData('meta');
    } catch (error) {
      journal.rollback();
      if (rollbackDraft) rollbackDraft();
      throw error;
    }
    return !existing;
  };
  return _completionPresetRuntimeTransaction ? write() : completionPresetQueueRuntime(write);
}
async function deletePreset(name) {
  name = String(name);
  var rows = presetRows(),
    index = rows.findIndex(function (row) {
      return String((row && row.name) || '') === name;
    });
  if (index < 0) return false;
  var s = presetSettingsStore(),
    journal = createMutationJournal();
  journal.capture(s, ['activeChatCompletionPresetName', 'chatCompletionPresetInUse'], true);
  journal.splice(rows, index, 1);
  if (s.activeChatCompletionPresetName === name) {
    s.activeChatCompletionPresetName = '';
    s.chatCompletionPresetInUse = null;
  }
  journal.seal();
  var rollbackDraft = completionPresetSyncDraftRows(name);
  try {
    await saveData('meta');
  } catch (error) {
    journal.rollback();
    if (rollbackDraft) rollbackDraft();
    throw error;
  }
  return true;
}
async function renamePreset(oldName, newName) {
  oldName = String(oldName);
  newName = String(newName);
  var names = getPresetNames(),
    row = presetNamedRow(oldName);
  if (!names.includes(oldName)) return false;
  if (!row || names.includes(newName)) {
    // Official rename semantics for in_use or an existing target: copy without overwriting, then delete the source.
    await createPreset(newName, getPreset(oldName));
    await deletePreset(oldName);
    return true;
  }
  var settings = presetSettingsStore(),
    active = settings.activeChatCompletionPresetName === oldName;
  row.name = newName;
  if (active) settings.activeChatCompletionPresetName = newName;
  completionPresetRenameDraft(oldName, newName);
  try {
    await saveData('meta');
  } catch (error) {
    completionPresetRenameDraft(newName, oldName);
    row.name = oldName;
    if (active) settings.activeChatCompletionPresetName = oldName;
    throw error;
  }
  return true;
}
async function replacePreset(name, preset, options) {
  if (!getPresetNames().includes(String(name))) throw new Error("预设 '" + name + "' 不存在");
  await createOrReplacePreset(name, preset, options);
}
async function updatePresetWith(name, updater) {
  var previous = getPreset(name),
    updated = await updater(cloneData(previous));
  if (!getPresetNames().includes(String(name))) throw new Error("预设 '" + name + "' 不存在");
  await writeHelperPreset(name, updated, previous);
  return updated;
}
function presetDefaultsDeep(target, source) {
  if (!target || typeof target !== 'object' || Array.isArray(target)) return target;
  Object.keys(source || {}).forEach(function (key) {
    var value = target[key],
      fallback = source[key];
    if (value === undefined) target[key] = cloneData(fallback);
    else if (
      value &&
      fallback &&
      typeof value === 'object' &&
      typeof fallback === 'object' &&
      !Array.isArray(value) &&
      !Array.isArray(fallback)
    )
      presetDefaultsDeep(value, fallback);
  });
  return target;
}
async function setPreset(name, partial, options) {
  partial = partial || {};
  return updatePresetWith(
    name,
    function (old) {
      var settings =
          partial.settings === undefined ? cloneData(old.settings) : presetDefaultsDeep(partial.settings, old.settings),
        extensions =
          partial.extensions === undefined
            ? cloneData(old.extensions)
            : presetDefaultsDeep(partial.extensions, old.extensions);
      return {
        settings: settings,
        prompts: partial.prompts === undefined ? old.prompts : partial.prompts,
        prompts_unused: partial.prompts_unused === undefined ? old.prompts_unused : partial.prompts_unused,
        extensions: extensions,
      };
    },
    options
  );
}

// The model routes whose requests take the active preset's samplers.
function presetTaskRoute(task) {
  return task === 'chat' || task === 'impersonate' || task === 'risuAux';
}
function presetRequestSettings(route, rawOverride) {
  var source = (D && D.settings) || {},
    task = typeof route === 'string' ? route : String((route && route.task) || 'chat'),
    // 代拟、Risu 辅助模型与主对话挂载同一份活动预设，只在模型路由上分开。
    raw =
      presetTaskRoute(task)
        ? arguments.length > 1
          ? rawOverride
          : activeCompletionPresetRaw()
        : null;
  if (!raw) return source;
  var next = Object.assign({}, source);
  next._completionPresetActive = true;
  next._completionPresetRaw = raw;
  return next;
}
// Copies of one prompt section's messages, so this round's assembly never shares a message between two slots.
function presetSectionRows(sections, id) {
  return ((sections && sections[id]) || []).map(function (row) {
    return Object.assign({}, row);
  });
}
function presetApplyRole(messages, role) {
  return (messages || [])
    .map(function (message) {
      var copy = {
        role: ['system', 'user', 'assistant'].includes(role) ? role : message.role,
        content: String(message.content || ''),
      };
      if (message.name) copy.name = message.name;
      if (message.identifier) copy.identifier = message.identifier;
      return copy;
    })
    .filter(function (message) {
      return !!message.content;
    });
}
// The only in-chat depth injection, after SillyTavern populationInjectionPrompts: every source counts its depth in
// chat messages, never in other injections, and rows sharing a depth, order and role become one message. Deeper rows
// come first, then lower orders, then assistant, user, system. Within a message the preset's prompts lead and the
// extension prompts follow by their SillyTavern extension key. A `separate` row (Risu) stays its own message.
var PRESET_IN_CHAT_ROLE_RANK = { assistant: 0, user: 1, system: 2 };
function presetInsertInChat(messages, rows) {
  // What goes in front of each chat message, and after the last one.
  var before = Array.from({ length: messages.length + 1 }, function () {
      return [];
    }),
    groups = new Map();
  (rows || [])
    .filter(function (row) {
      return row && String(row.content || '').trim();
    })
    .map(function (row) {
      return { row: row, key: String(row.key || '') };
    })
    .sort(function (a, b) {
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    })
    .forEach(function (item, index) {
      var row = item.row,
        depth = Math.max(0, Math.floor(Number(row.depth) || 0)),
        order = Number(row.order ?? 100) || 0,
        role = presetPromptRole(row.role),
        id = row.separate ? index : depth + '|' + order + '|' + role,
        group = groups.get(id);
      if (!group) {
        group = { depth: depth, order: order, role: role, contents: [] };
        group.rank = row.separate ? -1 : PRESET_IN_CHAT_ROLE_RANK[role];
        groups.set(id, group);
      }
      group.contents.push(row.separate ? String(row.content) : String(row.content).trim());
    });
  Array.from(groups.values())
    .sort(function (a, b) {
      return b.depth - a.depth || a.order - b.order || a.rank - b.rank;
    })
    .forEach(function (group) {
      before[Math.max(0, messages.length - group.depth)].push({
        role: group.role,
        content: group.contents.join('\n'),
      });
    });
  return before.flatMap(function (injected, index) {
    return index < messages.length ? injected.concat(messages[index]) : injected;
  });
}
function presetEstimateText(value) {
  value = String(value || '').replace(/\{\{\s*(?:setvar|setglobalvar)\s*(?:::|\s)[\s\S]*?\}\}/gi, '');
  return value ? (typeof estTokens === 'function' ? estTokens(value) : Math.ceil(value.length / 3)) + 4 : 0;
}
function presetFormattedMarkerText(id, value, raw, context) {
  value = String(value || '');
  if (!value) return '';
  raw = raw || {};
  context = context || {};
  var format =
    id === 'worldInfoBefore' || id === 'worldInfoAfter'
      ? raw.wi_format
      : id === 'charPersonality'
        ? raw.personality_format
        : id === 'scenario'
          ? raw.scenario_format
          : '';
  if (!String(format || '').trim()) return value;
  var output = String(format);
  if (id === 'worldInfoBefore' || id === 'worldInfoAfter')
    output = output.replace(/\{0\}/g, function () {
      return value;
    });
  else
    output = output.replace(id === 'charPersonality' ? /\{\{personality\}\}/gi : /\{\{scenario\}\}/gi, function () {
      return value;
    });
  return output
    .replace(/\{\{char\}\}/gi, function () {
      return String(context.charName || 'Assistant');
    })
    .replace(/\{\{user\}\}/gi, function () {
      return String(context.userName || 'User');
    });
}
// SillyTavern openai.js preparePromptsForChatCompletion: the card's system_prompt and post_history_instructions
// replace an enabled main / jailbreak unless that prompt sets forbid_overrides. The preset text, together with the
// selected Yeyu system prompt profile, is the {{original}} the card may reuse.
function presetSlotContent(prompt, content, context) {
  // Do not let card or named system prompts refill a text slot excluded from impersonation.
  if (presetGenerationType(context.mode) === 'impersonate' && !presetPromptTriggered(prompt, context.mode)) return '';
  var id = String((prompt && prompt.identifier) || ''),
    original,
    override;
  if (id === 'main') {
    original = [context.disableSystemPrompt ? '' : content, context.namedSystemPrompt];
    override = context.cardSystemPrompt;
  } else if (id === 'jailbreak') {
    original = [
      context.mode === 'continue' || context.disablePostHistoryPrompt ? '' : content,
      context.namedPostHistory,
    ];
    override = context.cardPostHistory;
  } else return content;
  original = original.filter(Boolean).join('\n\n');
  var resolved = prompt.forbid_overrides === true ? original : resolveCardPromptTemplate(original, override);
  return typeof context.transformPromptSlot === 'function' ? context.transformPromptSlot(id, resolved) : resolved;
}
function presetFixedContextEstimate(raw, context) {
  if (!raw) return 0;
  context = context || {};
  var order = presetOrderItems(raw),
    byId = presetDefinitionsById(raw),
    markerText = {
      personaDescription: context.personaDescription,
      charDescription: context.charDescription,
      charPersonality: presetFormattedMarkerText('charPersonality', context.charPersonality, raw, context),
      scenario: presetFormattedMarkerText('scenario', context.scenario, raw, context),
      dialogueExamples: context.dialogueExamples,
    };
  var total = 0;
  order.forEach(function (item) {
    if (!item || item.enabled === false) return;
    var prompt = byId.get(String(item.identifier || ''));
    if (!prompt) return;
    var id = String(prompt.identifier || ''),
      triggered = presetPromptTriggered(prompt, context.mode),
      content = '';
    if (!triggered && id !== 'main') return;
    if (prompt.marker === true) {
      if (['worldInfoBefore', 'worldInfoAfter', 'chatHistory'].includes(id)) return;
      content = markerText[id] || '';
    } else content = presetSlotContent(prompt, triggered ? String(prompt.content || '') : '', context);
    total += presetEstimateText(content);
  });
  ['new_chat_prompt', 'new_example_chat_prompt', 'send_if_empty'].forEach(function (key) {
    total += presetEstimateText(raw[key]);
  });
  if (context.mode === 'continue' && !raw.continue_prefill) total += presetEstimateText(raw.continue_nudge_prompt);
  if (context.mode === 'impersonate') total += presetEstimateText(raw.impersonation_prompt);
  return total;
}
function presetCompletionName(value) {
  return String(value || '')
    .replace(/[^A-Za-z0-9_]/g, '_')
    .slice(0, 64);
}
function presetHistoryNames(messages, raw, context) {
  var behavior = Number(raw && raw.names_behavior),
    userName = String((context && context.userName) || 'User'),
    charName = String((context && context.charName) || 'Assistant');
  return (messages || []).map(function (message) {
    var row = Object.assign({}, message);
    if (!['user', 'assistant'].includes(row.role)) return row;
    var speaker = String(row.name || (row.role === 'user' ? userName : charName));
    if (behavior === 1) {
      var completionName = presetCompletionName(speaker);
      if (completionName) row.name = completionName;
    } else if (behavior === 2) {
      if (speaker && !String(row.content || '').startsWith(speaker + ': '))
        row.content = speaker + ': ' + String(row.content || '');
    }
    return row;
  });
}
function presetExampleMessages(messages, separator, blocks) {
  var source = Array.isArray(blocks) && blocks.length ? blocks : messages && messages.length ? [messages] : [],
    out = [];
  source.forEach(function (block) {
    if (String(separator || '')) out.push({ role: 'system', content: String(separator), identifier: 'newChat' });
    out.push.apply(
      out,
      (Array.isArray(block) ? block : []).map(function (row) {
        return Object.assign({}, row);
      })
    );
  });
  return out;
}
function presetDialogueExampleBlocks(value, userName, charName) {
  var text = String(value || '').trim(),
    user = String(userName || 'User'),
    character = String(charName || 'Assistant');
  if (!text || text === '<START>') return [];
  if (!/^<START>/i.test(text)) text = '<START>\n' + text;
  return text
    .split(/<START>/gi)
    .slice(1)
    .map(function (part) {
      var lines = ('{Example Dialogue:}\n' + String(part || '').trim() + '\n').replace(/\r/g, '').split('\n'),
        result = [],
        current = [],
        inUser = false,
        inAssistant = false;
      function add(name, systemName) {
        var content = current
          .join('\n')
          .replace(name + ':', '')
          .trim();
        result.push({ role: 'system', content: content, name: systemName });
        current = [];
      }
      for (var index = 1; index < lines.length; index++) {
        var line = lines[index];
        if (line.startsWith(user + ':')) {
          if (inAssistant) add(character, 'example_assistant');
          inUser = true;
          inAssistant = false;
        } else if (line.startsWith(character + ':')) {
          if (inUser) add(user, 'example_user');
          inAssistant = true;
          inUser = false;
        }
        current.push(line);
      }
      if (inUser) add(user, 'example_user');
      else if (inAssistant) add(character, 'example_assistant');
      return result;
    })
    .filter(function (block) {
      return block.length > 0;
    });
}
function presetSquashSystemMessages(messages) {
  var result = [];
  (messages || []).forEach(function (message) {
    if (!message) return;
    var row = Object.assign({}, message),
      content = String(row.content || '');
    if (row.role === 'system' && !content) return;
    var previous = result[result.length - 1],
      boundary = ['newMainChat', 'newChat'];
    if (
      row.role === 'system' &&
      !row.name &&
      !boundary.includes(row.identifier) &&
      previous &&
      previous.role === 'system' &&
      !previous.name &&
      !boundary.includes(previous.identifier)
    ) {
      previous.content = String(previous.content || '') + '\n' + content;
      copyConversationNumber(previous, row);
    } else result.push(row);
  });
  return result;
}
function presetOutboundMessages(messages) {
  return (messages || [])
    .filter(function (message) {
      return message && (String(message.content || '').length > 0 || !!message._yeyuGenerationImageKey);
    })
    .map(function (message) {
      var row = { role: message.role, content: message.content };
      if (message.name) row.name = message.name;
      if (message._yeyuGenerationImageKey) row._yeyuGenerationImageKey = String(message._yeyuGenerationImageKey);
      return copyConversationNumber(row, message);
    });
}
function presetContinuationNudge(template, content) {
  return String(template || '').replace(/{{lastChatMessage}}/g, () => String(content || '').trim());
}
function presetFinalizeMessages(messages, raw) {
  var rows = (messages || []).map(function (message) {
    return Object.assign({}, message);
  });
  if (raw && raw.squash_system_messages === true) rows = presetSquashSystemMessages(rows);
  return presetOutboundMessages(rows);
}
function presetUnsupportedFeatures(raw) {
  if (!raw) return [];
  var known = new Set(PRESET_PLACEHOLDER_IDS);
  return Array.from(
    new Set(
      (Array.isArray(raw.prompts) ? raw.prompts : [])
        .filter(function (prompt) {
          return prompt && prompt.marker === true && !known.has(String(prompt.identifier || ''));
        })
        .map(function (prompt) {
          return String(prompt.name || prompt.identifier || '').trim();
        })
        .filter(Boolean)
    )
  );
}
var presetAssembleMessages = (function () {
  function contextRows(text) {
    return text ? [{ role: 'system', content: text }] : [];
  }
  // Each placeholder's messages this round; world info, personality and scenario become one formatted message each.
  function placeholderSources(sections, raw, context) {
    var sources = {
      worldInfoBefore: presetSectionRows(sections, 'worldInfoBefore'),
      personaDescription: contextRows(context.personaDescription),
      charDescription: contextRows(context.charDescription),
      charPersonality: contextRows(context.charPersonality),
      scenario: contextRows(context.scenario),
      worldInfoAfter: presetSectionRows(sections, 'worldInfoAfter'),
      dialogueExamples: presetSectionRows(sections, 'dialogueExamples'),
      chatHistory: presetSectionRows(sections, 'chatHistory'),
    };
    ['worldInfoBefore', 'worldInfoAfter', 'charPersonality', 'scenario'].forEach(function (id) {
      var text = (sources[id] || [])
        .map(function (row) {
          return String((row && row.content) || '');
        })
        .filter(Boolean)
        .join('\n');
      sources[id] = text ? [{ role: 'system', content: presetFormattedMarkerText(id, text, raw, context) }] : [];
    });
    return sources;
  }
  // The assistant reply a continue extends, named like the history around it; null when there is none to extend.
  function continuationTarget(sections, raw, context) {
    if (context.mode !== 'continue') return null;
    var target = presetSectionRows(sections, 'continuation')[0];
    return target && target.role === 'assistant' && String(target.content || '').trim()
      ? presetHistoryNames([target], raw, context)[0]
      : null;
  }
  // Like SillyTavern, a main that is enabled but not triggered keeps an empty slot the card may still override,
  // while a disabled main sends none of its own text and takes no card override. Impersonation also
  // excludes overrides from untriggered text slots; extension prompts still keep their own placement.
  function textSlotRows(prompt, orderItem, context) {
    var content =
        orderItem.enabled === false
          ? ''
          : presetSlotContent(
              prompt,
              presetPromptTriggered(prompt, context.mode) ? String(prompt.content || '') : '',
              context
            ),
      imageKey =
        (presetGenerationType(context.mode) !== 'impersonate' || presetPromptTriggered(prompt, context.mode)) &&
        prompt &&
        prompt.extra &&
        prompt.extra.yeyu_generation_image_key;
    if (!content && !imageKey) return [];
    var row = { role: presetPromptRole(prompt && prompt.role), content: content };
    if (imageKey) row._yeyuGenerationImageKey = String(imageKey);
    return [row];
  }
  // Extension prompts placed before or in the main prompt surround its own message.
  function withExtensionPrompts(rows, prompt, extensionPrompts) {
    var before = [],
      after = [];
    extensionPrompts.forEach(function (item) {
      if (!['before_prompt', 'in_prompt'].includes(item.position) || !item.content) return;
      var target = item.position === 'before_prompt' ? before : after;
      target.push({
        role:
          Number(prompt.injection_position) === 1 ? (rows[0] && rows[0].role) || prompt.role || 'system' : item.role,
        content: item.content,
      });
    });
    return before.concat(rows, after);
  }
  // The messages one ordered prompt contributes, read from the sources as they stand at the call.
  function slotRows(prompt, orderItem, sources, context) {
    var id = String((prompt && prompt.identifier) || '');
    if (prompt && prompt.marker === true) {
      if (!Object.prototype.hasOwnProperty.call(sources, id)) return [];
      return ['dialogueExamples', 'chatHistory'].includes(id)
        ? sources[id].slice()
        : presetApplyRole(sources[id], prompt.role);
    }
    var rows = textSlotRows(prompt, orderItem, context);
    return id === 'main' && Array.isArray(context.extensionPrompts)
      ? withExtensionPrompts(rows, prompt, context.extensionPrompts)
      : rows;
  }
  // The utility prompts that close the request: the continued reply with its nudge, and the impersonation prompt.
  function utilityControls(raw, context, chatMarkerActive, continuation) {
    var controls = [];
    if (chatMarkerActive && context.mode === 'continue' && continuation) {
      controls.push(continuation);
      if (!context.disablePostHistoryPrompt && !raw.continue_prefill && String(raw.continue_nudge_prompt || ''))
        controls.push({
          role: 'user',
          content: presetContinuationNudge(raw.continue_nudge_prompt, continuation.content),
          identifier: 'continueNudge',
        });
    }
    if (context.mode === 'impersonate' && String(raw.impersonation_prompt || ''))
      controls.push({ role: 'system', content: String(raw.impersonation_prompt), identifier: 'impersonate' });
    return controls;
  }
  function injectedHistory(chat, rows, continued, beforeUserText) {
    chat = presetInsertInChat(continued ? chat.concat(continued) : chat, rows);
    // The continued reply closes the request instead of the history.
    if (continued) chat.splice(chat.indexOf(continued), 1);
    // Entries placed before the user's message stay next to it whatever else is injected there.
    var userAt = beforeUserText
      ? chat.findLastIndex(function (row) {
          return row.role === 'user' && row._yeyuConversation === true;
        })
      : -1;
    if (userAt >= 0) chat.splice(userAt, 0, { role: 'system', content: beforeUserText });
    return chat;
  }
  return function presetAssembleMessages(sections, context) {
    context = context || {};
    var raw = Object.prototype.hasOwnProperty.call(context, 'completionPresetRaw')
      ? context.completionPresetRaw
      : activeCompletionPresetRaw();
    if (!raw) return null;
    var order = presetOrderItems(raw),
      byId = presetDefinitionsById(raw),
      sources = placeholderSources(sections, raw, context),
      relative = [],
      inChat = [],
      layers = [],
      chatMarkerActive = order.some(function (item) {
        var prompt = item && byId.get(String(item.identifier || ''));
        return (
          item &&
          item.enabled !== false &&
          String(item.identifier || '') === 'chatHistory' &&
          prompt &&
          prompt.marker === true &&
          presetPromptTriggered(prompt, context.mode)
        );
      }),
      // Memory, story direction and style audit go just before the post-history slot, or last when it sends nothing.
      historyTail = presetSectionRows(sections, 'historyTail'),
      postEverything = presetSectionRows(sections, 'postEverything'),
      continuation = continuationTarget(sections, raw, context);
    order.forEach(function (orderItem) {
      if (!orderItem || orderItem.enabled === false) return;
      var prompt = byId.get(String(orderItem.identifier || ''));
      if (!presetPromptInChat(prompt) || !presetPromptTriggered(prompt, context.mode)) return;
      slotRows(prompt, orderItem, sources, context).forEach(function (row) {
        inChat.push({
          depth: Number(prompt.injection_depth ?? 4),
          order: Number(prompt.injection_order ?? 100),
          role: row.role,
          content: row.content,
        });
      });
    });
    var chat = injectedHistory(
      presetHistoryNames(sources.chatHistory, raw, context),
      inChat.concat(context.depthPrompts || []),
      // A prefilled continuation has already left the chat; a nudged one still counts toward in-chat depths.
      chatMarkerActive && !raw.continue_prefill ? continuation : null,
      context.beforeUserText
    );
    var newChat = String(raw.new_chat_prompt || '');
    if (newChat) chat.unshift({ role: 'system', content: newChat, identifier: 'newMainChat' });
    if (chat.length && chat[chat.length - 1].role === 'assistant' && String(raw.send_if_empty || ''))
      chat.push({ role: 'user', content: String(raw.send_if_empty) });
    sources.chatHistory = chat;
    sources.dialogueExamples = presetExampleMessages(
      sources.dialogueExamples,
      raw.new_example_chat_prompt,
      context.dialogueExampleBlocks
    );
    order.forEach(function (orderItem, index) {
      if (!orderItem) return;
      var prompt = byId.get(String(orderItem.identifier || ''));
      if (!prompt) return;
      var id = String(prompt.identifier || ''),
        active = orderItem.enabled !== false && presetPromptTriggered(prompt, context.mode);
      if (!active && id !== 'main') return;
      var rows = slotRows(prompt, orderItem, sources, context);
      if (!rows.length) return;
      if (id === 'jailbreak' && historyTail.length) {
        relative.push.apply(relative, historyTail);
        historyTail = [];
      }
      layers.push({ id: id, name: String(prompt.name || id), count: rows.length, order: index });
      if (!presetPromptInChat(prompt)) relative.push.apply(relative, rows);
    });
    relative.push.apply(relative, historyTail);
    // Risu tail lore follows every ordered preset slot, retaining its own roles and prefill order.
    relative.push.apply(relative, postEverything);
    relative.push.apply(relative, utilityControls(raw, context, chatMarkerActive, continuation));
    if (context.deferFinalize !== true) relative = presetFinalizeMessages(relative, raw);
    return { messages: relative, layers: layers, unsupported: presetUnsupportedFeatures(raw) };
  };
})();

var YEYU_DEFAULT_PRESET_NAME = '夜欲默认';
// A new prompt entry waits outside the list until saved, and never outlives its editor.
registerModalClose('prompt-entry-modal', {
  onClose: function () {
    _completionPresetPromptPending = null;
  },
});
// Drafts refer to the saved base rows they came from, even across renames. Only those rows can be deleted.
var _completionPresetDraftDeleted = new Set(),
  _completionPresetDraftOrigins = new WeakMap();
var _completionPresetDraftRows = null,
  _completionPresetDraftActive = '',
  _completionPresetPromptIndex = -1,
  _completionPresetPromptPending = null,
  _completionPresetDefaultRaw = null,
  // The saved presets as the draft last saw them; helper writes merge into the draft against it.
  _completionPresetDraftBase = null,
  _completionPresetNoteDraft = null,
  _completionPresetGlobalSettingsDraft = null,
  // 回复开头也可由 /start-reply-with 在页面打开期间改写；只有用户改过编辑框时保存才回写它。
  _completionPresetStartReplyEdited = false,
  _completionPresetTasksEnabledDraft = false,
  _completionPresetDraftChangeQueued = false,
  _completionPresetDraftChangeBound = false,
  _completionPresetReorderBound = false;
function completionPresetAuthorNoteFrequency(value, fallback) {
  var number = Number(value);
  if (Number.isFinite(number)) return Math.max(0, Math.floor(number));
  number = Number(fallback);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 2;
}
function completionPresetSyncAuthorNoteDraft(key, value) {
  if (!_completionPresetNoteDraft) return;
  if (key === 'authorsNote') _completionPresetNoteDraft.authorsNote = String(value == null ? '' : value);
  else if (key === 'anDepth') _completionPresetNoteDraft.anDepth = Math.max(0, Number(value) || 0);
  else if (key === 'authorNotePosition' || key === 'authorNoteRole') _completionPresetNoteDraft[key] = value;
  else if (key === 'anFreq')
    _completionPresetNoteDraft.anFreq = completionPresetAuthorNoteFrequency(value, _completionPresetNoteDraft.anFreq);
}
// 预设页「辅助」栏编辑的全局设置：预设管理器开着时改草稿，没开时（脚本、启动流程）直接改运行中的设置。
function completionPresetGlobalSettingsDraft() {
  return _completionPresetGlobalSettingsDraft || (typeof D !== 'undefined' && D ? D.settings : null);
}
function completionPresetSyncSystemPromptDraft() {
  if (!_completionPresetGlobalSettingsDraft || typeof D === 'undefined' || !D || !D.settings) return;
  _completionPresetGlobalSettingsDraft.systemPromptProfiles = cloneData(D.settings.systemPromptProfiles || []);
  _completionPresetGlobalSettingsDraft.activeSystemPromptProfileId = D.settings.activeSystemPromptProfileId || '';
  _completionPresetGlobalSettingsDraft.systemPromptEnabled = D.settings.systemPromptEnabled === true;
}
function completionPresetDraftProjection(settings) {
  var source = settings && typeof settings === 'object' ? settings : {},
    active = String(source.activeChatCompletionPresetName || ''),
    inUse = objectRecord(source.chatCompletionPresetInUse);
  return {
    chatCompletionPresets: cloneData(Array.isArray(source.chatCompletionPresets) ? source.chatCompletionPresets : []),
    activeChatCompletionPresetName: active,
    chatCompletionPresetInUse: cloneData(!active && !inUse ? completionPresetDefaultRaw(source) : inUse),
    // The default may have been edited before switching back to a named preset in this same draft.
    chatCompletionPresetDefaultSampling: active ? presetSamplingLayer(source.chatCompletionPresetDefaultSampling) : null,
    presetEmbeddedTasksEnabled: source.presetEmbeddedTasksEnabled === true,
    authorsNote: String(source.authorsNote ?? DEFAULT_AUTHORS_NOTE),
    anDepth: Math.max(0, Math.floor(Number(source.anDepth) || 0)),
    anFreq: completionPresetAuthorNoteFrequency(source.anFreq, 2),
    authorNotePosition: source.authorNotePosition || 'chat',
    authorNoteRole: source.authorNoteRole || 'system',
    styleAuditEnabled: source.styleAuditEnabled === true,
    startReplyWith: String(source.startReplyWith || ''),
    systemPromptProfiles: cloneData(Array.isArray(source.systemPromptProfiles) ? source.systemPromptProfiles : []),
    activeSystemPromptProfileId: String(source.activeSystemPromptProfileId || ''),
    systemPromptEnabled: source.systemPromptEnabled === true,
    assistantPromptOverrides: cloneData(
      source.assistantPromptOverrides &&
        typeof source.assistantPromptOverrides === 'object' &&
        !Array.isArray(source.assistantPromptOverrides)
        ? source.assistantPromptOverrides
        : {}
    ),
  };
}
function completionPresetDraftValueEqual(left, right) {
  if (left === right) return true;
  if (
    left == null ||
    right == null ||
    typeof left !== 'object' ||
    typeof right !== 'object' ||
    Array.isArray(left) !== Array.isArray(right)
  )
    return false;
  if (Array.isArray(left)) {
    if (left.length !== right.length) return false;
    for (var index = 0; index < left.length; index++)
      if (!completionPresetDraftValueEqual(left[index], right[index])) return false;
    return true;
  }
  var leftKeys = Object.keys(left).sort(),
    rightKeys = Object.keys(right).sort();
  if (leftKeys.length !== rightKeys.length) return false;
  for (var at = 0; at < leftKeys.length; at++)
    if (leftKeys[at] !== rightKeys[at] || !completionPresetDraftValueEqual(left[leftKeys[at]], right[rightKeys[at]]))
      return false;
  return true;
}
function completionPresetDraftChanged() {
  if (!Array.isArray(_completionPresetDraftRows)) return false;
  var saved = presetSettingsStore(),
    candidate = applyPromptManagerForm(cloneData(saved));
  return !completionPresetDraftValueEqual(
    completionPresetDraftProjection(saved),
    completionPresetDraftProjection(candidate)
  );
}
function syncPromptManager() {
  syncFieldRows($('prompt-manager-modal'));
  $('pm-author-note-chat-fields').classList.toggle('is-open', $('pm-author-note-position').value === 'chat');
  $('pm-author-note-chat-fields').inert = $('pm-author-note-position').value !== 'chat';
  syncSaveBar('prompt-manager-modal', completionPresetDraftChanged() ? '改动未保存' : '');
}
// The single signal that the manager's draft (or the saved state it is compared with) changed. Coalesced per task,
// it refreshes everything derived from the draft: row values, the save bar and the expanded round preview.
function completionPresetNotifyDraftChanged() {
  if (_completionPresetDraftChangeQueued) return;
  _completionPresetDraftChangeQueued = true;
  Promise.resolve().then(function () {
    _completionPresetDraftChangeQueued = false;
    syncPromptManager();
    if (typeof schedulePresetRoundPreview === 'function') schedulePresetRoundPreview();
  });
}
function completionPresetBindDraftChanges() {
  var modal = $('prompt-manager-modal');
  if (!modal || _completionPresetDraftChangeBound) return;
  _completionPresetDraftChangeBound = true;
  Object.values(PRESET_SAMPLING_FIELDS).forEach(function (field) {
    var input = $(field.id);
    input.min = String(field.min);
    input.max = String(field.max);
    input.addEventListener('change', function () {
      input.value = numberFieldValue(input) ?? '';
    });
  });
  var inputTimer = 0,
    changed = function () {
      clearTimeout(inputTimer);
      completionPresetNotifyDraftChanged();
    };
  modal.addEventListener('input', function () {
    clearTimeout(inputTimer);
    inputTimer = setTimeout(changed, 180);
  });
  modal.addEventListener('change', changed);
}
function completionPresetIsDefault() {
  return _completionPresetDraftActive === '';
}
function completionPresetDraftRow() {
  if (completionPresetIsDefault()) return { name: '', preset: _completionPresetDefaultRaw || presetRawDefault() };
  return (
    (_completionPresetDraftRows || []).find(function (row) {
      return String(row.name || '') === _completionPresetDraftActive;
    }) || null
  );
}
function completionPresetNameFromFile(file) {
  var base =
      String((file && file.name) || '')
        .replace(/\.json$/i, '')
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
        .trim()
        .slice(0, 80) || '导入预设',
    name = base,
    n = 2;
  while (
    (_completionPresetDraftRows || []).some(function (row) {
      return row.name === name;
    })
  )
    name = base + ' #' + n++;
  return name;
}
// Textareas report CRLF and lone CR as LF, so a form value that differs from the stored text only in line endings is
// the untouched original and must not be written back.
function completionPresetFormValueChanged(stored, value) {
  var lf = /\r\n?/g;
  return String(stored ?? '').replace(lf, '\n') !== String(value ?? '').replace(lf, '\n');
}
// The preset's text settings and the manager inputs that edit them.
var COMPLETION_PRESET_TEXT_FIELDS = {
  send_if_empty: 'pm-send-if-empty',
  impersonation_prompt: 'pm-impersonation-prompt',
  new_chat_prompt: 'pm-new-chat-prompt',
  new_example_chat_prompt: 'pm-new-example-chat-prompt',
  continue_nudge_prompt: 'pm-continue-nudge-prompt',
  assistant_prefill: 'pm-assistant-prefill',
  wi_format: 'pm-wi-format',
  personality_format: 'pm-personality-format',
  scenario_format: 'pm-scenario-format',
};
function completionPresetCaptureFields() {
  if (_completionPresetNoteDraft) {
    var note = $('pm-authors-note'),
      depth = $('pm-an-depth'),
      freq = $('pm-an-freq');
    if ($('pm-author-note-position'))
      _completionPresetNoteDraft.authorNotePosition = $('pm-author-note-position').value;
    if ($('pm-author-note-role')) _completionPresetNoteDraft.authorNoteRole = $('pm-author-note-role').value;
    if (note) _completionPresetNoteDraft.authorsNote = note.value;
    if (depth && depth.value !== '')
      _completionPresetNoteDraft.anDepth = Math.max(0, Math.floor(Number(depth.value) || 0));
    if (freq && freq.value !== '')
      _completionPresetNoteDraft.anFreq = completionPresetAuthorNoteFrequency(freq.value, 2);
  }
  if (_completionPresetGlobalSettingsDraft) {
    var startReply = $('pm-start-reply-with');
    if (
      startReply &&
      completionPresetFormValueChanged(_completionPresetGlobalSettingsDraft.startReplyWith, startReply.value)
    ) {
      _completionPresetGlobalSettingsDraft.startReplyWith = startReply.value;
      _completionPresetStartReplyEdited = true;
    }
    var style = $('pm-style-audit-enabled');
    if (style) _completionPresetGlobalSettingsDraft.styleAuditEnabled = style.checked;
    var systemPrompt = $('pm-system-prompt-select');
    if (systemPrompt) {
      _completionPresetGlobalSettingsDraft.systemPromptEnabled = !!systemPrompt.value;
      if (systemPrompt.value) _completionPresetGlobalSettingsDraft.activeSystemPromptProfileId = systemPrompt.value;
    }
    if (typeof captureAssistantPromptSettings === 'function')
      captureAssistantPromptSettings(_completionPresetGlobalSettingsDraft, 'prompt-presets');
  }
  var row = completionPresetDraftRow(),
    raw = row && row.preset;
  if (!raw) return;
  Object.keys(PRESET_SAMPLING_FIELDS).forEach(function (key) {
    var input = $(PRESET_SAMPLING_FIELDS[key].id),
      value = input.value === '' ? null : input.valueAsNumber;
    if (!input.validity.badInput && value !== presetSamplingNumber(raw, key))
      setPresetSamplingNumber(raw, key, numberFieldValue(input));
  });
  Object.keys(COMPLETION_PRESET_TEXT_FIELDS).forEach(function (key) {
    var node = $(COMPLETION_PRESET_TEXT_FIELDS[key]),
      value = node && node.value;
    if (node && completionPresetFormValueChanged(raw[key], value)) raw[key] = value;
  });
  var tools = $('pm-function-calling').checked;
  if (tools !== (raw.function_calling === true)) raw.function_calling = tools;
}
// What keeps the connection in use from offering tools, said under the switch while it is on.
function completionPresetRenderFunctionCalling() {
  var note = $('pm-function-calling-obstacle'),
    obstacle = $('pm-function-calling').checked ? functionToolsObstacle(functionToolsRoute()) : '';
  note.textContent = obstacle;
  note.hidden = !obstacle;
}
function completionPresetRenderSelect() {
  var select = $('pm-preset-select');
  if (!select) return;
  select.innerHTML =
    '<option value="">' +
    YEYU_DEFAULT_PRESET_NAME +
    '</option>' +
    (_completionPresetDraftRows || [])
      .map(function (row) {
        return (
          '<option value="' +
          escAttr(row.name) +
          '"' +
          (row.name === _completionPresetDraftActive ? ' selected' : '') +
          '>' +
          esc(row.name) +
          '</option>'
        );
      })
      .join('');
  select.value = _completionPresetDraftActive;
  $('pm-preset-name').textContent = _completionPresetDraftActive || YEYU_DEFAULT_PRESET_NAME;
  // An import's note speaks of the draft as it was loaded; any other selection or a discard ends it.
  $('prompt-import-status').textContent = '';
  if ($('preset-picker-modal').classList.contains('open')) renderPresetPicker();
  var external = !completionPresetIsDefault();
  ['pm-rename-preset', 'pm-delete-preset'].forEach(function (id) {
    var node = $(id);
    if (node) node.disabled = !external;
  });
  completionPresetNotifyDraftChanged();
}
function completionPresetRenderCompatibility(raw) {
  var box = $('pm-compatibility-status');
  if (!box) return;
  var unsupported = presetUnsupportedFeatures(raw),
    items = ['不支持群聊。', '思考强度、上下文上限、回复长度和流式输出以「设置」为准。'];
  if (unsupported.length)
    items.push('以下占位暂时无法填充，会保留在预设和导出文件里，但不参与生成：' + unsupported.join('、') + '。');
  box.innerHTML = items
    .map(function (item) {
      return '<li>' + esc(item) + '</li>';
    })
    .join('');
}
function completionPresetEmbeddedTasks(raw) {
  if (window.YeyuPresetTaskRuntime && typeof window.YeyuPresetTaskRuntime.readEmbeddedTasks === 'function')
    return window.YeyuPresetTaskRuntime.readEmbeddedTasks(raw);
  var rows = Array.isArray(raw && raw.prompt_order) ? raw.prompt_order : [],
    owner = rows.find(function (row) {
      return Number(row && row.character_id) === 100000;
    }),
    extension = owner && owner.xiaobai_ext;
  return extension && Array.isArray(extension.scheduledTasks) ? extension.scheduledTasks : [];
}
function completionPresetTaskTimingLabel(task) {
  if (task && task.buttonActivated === true) return '手动任务';
  var timing =
      {
        after_ai: '角色回复后',
        before_user: '用户发送前',
        any_message: '每条消息',
        initialization: '新对话时',
        character_init: '角色载入时',
        plugin_init: '页面载入时',
        only_this_floor: '指定楼层',
        chat_changed: '切换对话时',
      }[String((task && task.triggerTiming) || '')] || '自动任务',
    interval = Math.max(0, Math.floor(Number(task && task.interval) || 0));
  return interval ? timing + ' · 每 ' + interval + ' 层' : timing;
}
function completionPresetTasksSaved() {
  var s = presetSettingsStore();
  return (
    s.presetEmbeddedTasksEnabled === _completionPresetTasksEnabledDraft &&
    String(s.activeChatCompletionPresetName || '') === String(_completionPresetDraftActive || '') &&
    JSON.stringify(s.chatCompletionPresetInUse || null) ===
      JSON.stringify((completionPresetDraftRow() || {}).preset || null)
  );
}
function completionPresetRenderTasks() {
  var panel = $('pm-task-panel'),
    list = $('pm-task-list'),
    enabled = $('pm-task-enabled'),
    hint = $('pm-task-save-hint'),
    raw = (completionPresetDraftRow() || {}).preset,
    tasks = completionPresetEmbeddedTasks(raw);
  if (!panel || !list) return;
  panel.hidden = !tasks.length;
  if (!tasks.length) return;
  if (enabled) enabled.checked = _completionPresetTasksEnabledDraft === true;
  var manual = tasks.filter(function (task) {
      return task && task.buttonActivated === true;
    }),
    saved = completionPresetTasksSaved(),
    canRun = _completionPresetTasksEnabledDraft === true && saved;
  var count = $('pm-task-count');
  if (count) count.textContent = tasks.length + ' 个 · ' + manual.length + ' 个可手动运行';
  if (hint) hint.hidden = !(_completionPresetTasksEnabledDraft && !saved);
  list.innerHTML = manual.length
    ? manual
        .map(function (task) {
          var index = tasks.indexOf(task),
            disabled = task.disabled === true || !canRun;
          return (
            '<div class="preset-task-row"><div class="preset-task-copy"><strong>' +
            esc(String(task.name || task.id || '未命名任务')) +
            '</strong><small>' +
            esc(completionPresetTaskTimingLabel(task)) +
            '</small></div><button type="button" class="btn sm" data-preset-task-index="' +
            index +
            '" ' +
            (disabled ? 'disabled' : '') +
            ' onclick="runCompletionPresetTask(' +
            index +
            ',this)">运行</button></div>'
          );
        })
        .join('')
    : '<p class="ui-empty">这个预设的任务都是自动运行的，没有可手动运行的任务。</p>';
}
function changeCompletionPresetTasksEnabled(enabled) {
  _completionPresetTasksEnabledDraft = enabled === true;
  completionPresetRenderTasks();
}
async function runCompletionPresetTask(index, button) {
  var tasks = completionPresetEmbeddedTasks((completionPresetDraftRow() || {}).preset),
    task = tasks[index];
  if (!task || task.buttonActivated !== true) return;
  if (!completionPresetTasksSaved() || D.settings.presetEmbeddedTasksEnabled !== true) {
    toast('请先保存当前预设和任务开关', 'info');
    return;
  }
  var runtime = typeof initPresetTaskRuntime === 'function' ? initPresetTaskRuntime() : null;
  if (!runtime) {
    toast('预设任务尚未准备好，请稍后再试', 'err');
    return;
  }
  if (button) {
    button.disabled = true;
    button.textContent = '运行中';
  }
  try {
    await runtime.run(String(task.id || task.name || ''), {
      source: 'prompt-manager',
      scriptModule: typeof presetTaskScriptModule === 'function' ? presetTaskScriptModule() : {},
    });
    toast('任务「' + String(task.name || task.id || '') + '」已完成', 'ok');
  } catch (error) {
    toast('任务执行失败：' + String((error && error.message) || error), 'err');
  } finally {
    if (button) {
      button.textContent = '运行';
      completionPresetRenderTasks();
    }
  }
}
function completionPresetRenderFields() {
  function renderAuthorNoteFields() {
    var noteDraft = _completionPresetNoteDraft || { authorsNote: '', anDepth: 2, anFreq: 2 },
      note = $('pm-authors-note'),
      depth = $('pm-an-depth'),
      freq = $('pm-an-freq');
    if ($('pm-author-note-position')) $('pm-author-note-position').value = noteDraft.authorNotePosition || 'chat';
    if ($('pm-author-note-role')) $('pm-author-note-role').value = noteDraft.authorNoteRole || 'system';
    if (note) note.value = String(noteDraft.authorsNote || '');
    if (depth) depth.value = String(Math.max(0, Number(noteDraft.anDepth) || 0));
    if (freq) freq.value = String(completionPresetAuthorNoteFrequency(noteDraft.anFreq, 2));
  }
  var row = completionPresetDraftRow(),
    raw = row && row.preset,
    editor = $('pm-preset-editor');
  if (editor) editor.hidden = false;
  completionPresetRenderSelect();
  completionPresetRenderCompatibility(raw);
  renderAuthorNoteFields();
  Object.keys(PRESET_SAMPLING_FIELDS).forEach(function (key) {
    $(PRESET_SAMPLING_FIELDS[key].id).value = presetSamplingNumber(raw, key) ?? '';
  });
  $('pm-function-calling').checked = !!raw && raw.function_calling === true;
  completionPresetRenderFunctionCalling();
  syncVisualControls(editor);
  Object.keys(COMPLETION_PRESET_TEXT_FIELDS).forEach(function (key) {
    var node = $(COMPLETION_PRESET_TEXT_FIELDS[key]);
    if (node) node.value = String((raw && raw[key]) ?? '');
  });
  if (_completionPresetGlobalSettingsDraft) {
    var startReply = $('pm-start-reply-with');
    if (startReply) startReply.value = String(_completionPresetGlobalSettingsDraft.startReplyWith || '');
    if (typeof stscriptRenderSystemPromptField === 'function') stscriptRenderSystemPromptField();
    if (typeof renderAssistantPromptSettings === 'function')
      renderAssistantPromptSettings(
        'pm-global-assistant-prompts',
        'prompt-presets',
        _completionPresetGlobalSettingsDraft
      );
  }
  completionPresetRenderPrompts();
  completionPresetRenderTasks();
  renderPromptLayerList();
  if (typeof renderStyleAuditStatus === 'function') renderStyleAuditStatus();
  if (typeof promptConstraintWarningUi === 'object' && promptConstraintWarningUi) promptConstraintWarningUi.bind();
}
// How the order list tags a built-in slot; empty for placeholders and the preset's own entries.
function completionPresetBuiltinSlotLabel(identifier) {
  if (PRESET_CARD_OVERRIDE_SLOT_IDS.includes(identifier)) return '内置 · 角色卡可覆盖';
  return PRESET_BUILTIN_SLOT_IDS.includes(identifier) ? '内置' : '';
}
// Long-press drag is the arrows' move with a longer step: the same rows can be lifted (placeholders stay put) and a
// drop to visible position `to` is moveCompletionPresetPrompt(index, to - from).
function completionPresetBindPromptReorder() {
  var box = $('pm-prompt-list');
  if (!box || _completionPresetReorderBound) return;
  _completionPresetReorderBound = true;
  bindListReorder(box, {
    rowSelector: '.preset-prompt-row',
    ignoreSelector: '.preset-prompt-toggle, .preset-prompt-actions',
    canGrab: function (row) {
      return !row.classList.contains('is-marker');
    },
    onDrop: function (row, from, to) {
      moveCompletionPresetPrompt(Number(row.dataset.orderIndex), to - from);
    },
  });
}
// The order tab's list: the active order's rows (unsupported placeholders left out), then the parked definitions.
var completionPresetRenderPrompts = (function () {
  var ROLE_NAMES = { system: '系统', user: '用户', assistant: '助手' };
  function orderRowActions(name, index, promptIndex, custom) {
    return (
      '<div class="ui-actions preset-prompt-actions"><button type="button" class="btn icon sm" aria-label="上移' +
      escAttr(name) +
      '" onclick="moveCompletionPresetPrompt(' +
      index +
      ',-1)">' +
      uiIcon('arrow-up') +
      '</button><button type="button" class="btn icon sm" aria-label="下移' +
      escAttr(name) +
      '" onclick="moveCompletionPresetPrompt(' +
      index +
      ',1)">' +
      uiIcon('arrow-down') +
      '</button>' +
      (custom
        ? '<button type="button" class="btn text sm" aria-label="移到备用：' +
          escAttr(name) +
          '" onclick="moveCompletionPresetPromptToUnused(' +
          promptIndex +
          ')">备用</button>'
        : '') +
      '</div>'
    );
  }
  function orderRowHtml(raw, prompts, item, index) {
    var prompt = prompts.find(function (value) {
      return String((value && value.identifier) || '') === String(item.identifier || '');
    });
    if (!prompt) return '';
    var promptIndex = prompts.indexOf(prompt),
      identifier = String(prompt.identifier || ''),
      marker = prompt.marker === true,
      custom = !!completionPresetCustomDefinition(raw, promptIndex);
    if (marker && !PRESET_PLACEHOLDER_IDS.includes(identifier)) return '';
    var name = marker ? '📌 ' + PRESET_PLACEHOLDER_LABELS[identifier] : String(prompt.name || identifier || '未命名'),
      role = ROLE_NAMES[String(prompt.role || 'system')] || String(prompt.role),
      depthLabel = presetPromptInChat(prompt) ? '聊天记录内 · 深度 ' + Number(prompt.injection_depth ?? 4) : '',
      kind = [marker ? '占位' : completionPresetBuiltinSlotLabel(identifier), depthLabel, marker ? '' : role]
        .filter(Boolean)
        .join(' · '),
      main = '<strong>' + esc(name) + '</strong><small>' + esc(kind) + '</small>';
    main = marker
      ? '<div class="preset-prompt-main" aria-label="' + escAttr(name + '，' + kind) + '">' + main + '</div>'
      : '<button type="button" class="preset-prompt-main" onclick="editCompletionPresetPrompt(' +
        promptIndex +
        ')">' +
        main +
        '</button>';
    return (
      '<div class="preset-prompt-row' +
      (item.enabled === false ? ' is-disabled' : '') +
      (marker ? ' is-marker' : '') +
      '" data-order-index="' +
      index +
      '"><label class="switch-row preset-prompt-toggle" aria-label="' +
      (item.enabled === false ? '启用' : '停用') +
      escAttr(name) +
      '"><input type="checkbox" ' +
      (item.enabled === false ? '' : 'checked') +
      ' onchange="toggleCompletionPresetPrompt(' +
      index +
      ',this.checked)"><span class="switch-control" aria-hidden="true"></span></label>' +
      main +
      (marker ? '' : orderRowActions(name, index, promptIndex, custom)) +
      '</div>'
    );
  }
  // Definitions outside the active order; a name shared by several also shows each one's identifier.
  function unusedListHtml(raw, prompts, used) {
    var unused = prompts.filter(function (prompt) {
        return prompt && prompt.marker !== true && !used.has(String(prompt.identifier || ''));
      }),
      nameCounts = new Map();
    unused.forEach(function (prompt) {
      var name = String(prompt.name || prompt.identifier || '未命名');
      nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
    });
    if (!unused.length) return '';
    return (
      '<details class="preset-unused"><summary>备用提示词 <small class="ui-meta">' +
      unused.length +
      ' 条</small></summary><p class="hint ui-group-hint">备用条目不会发给模型，点「加入」放回顺序。</p><div class="ui-group">' +
      unused
        .map(function (prompt) {
          var promptIndex = prompts.indexOf(prompt),
            name = String(prompt.name || prompt.identifier || '未命名'),
            duplicate = nameCounts.get(name) > 1,
            custom = !!completionPresetCustomDefinition(raw, promptIndex);
          return (
            '<div class="preset-unused-row"><div class="preset-unused-copy"><strong>' +
            esc(name) +
            '</strong>' +
            (duplicate ? '<small>' + esc(String(prompt.identifier || '')) + '</small>' : '') +
            '</div><div class="ui-actions">' +
            (custom
              ? '<button type="button" class="btn text sm danger" aria-label="删除提示词：' +
                escAttr(name) +
                '" onclick="deleteCompletionPresetPrompt(' +
                promptIndex +
                ')">删除</button>'
              : '') +
            '<button type="button" class="btn text sm accent" aria-label="加入提示词：' +
            escAttr(name) +
            '" onclick="addUnusedCompletionPresetPrompt(' +
            promptIndex +
            ')">加入</button></div></div>'
          );
        })
        .join('') +
      '</div></details>'
    );
  }
  // The order as a strip of bars, one a prompt: longer text stands taller, what is off lies flat, and the
  // conversation is the wide block it is sent as.
  function renderPromptSpine(prompts, rows) {
    var spine = $('pm-spine');
    while (spine.children.length > rows.length) spine.lastChild.remove();
    while (spine.children.length < rows.length) spine.appendChild(document.createElement('i'));
    spine.classList.toggle('is-dense', rows.length > 60);
    rows.forEach(function (item, position) {
      var prompt =
          prompts.find(function (value) {
            return String((value && value.identifier) || '') === String(item.identifier || '');
          }) || {},
        bar = spine.children[position],
        chat = item.identifier === 'chatHistory',
        // Text runs from a line to thousands of characters, so height follows its order of magnitude.
        height = prompt.marker ? 0.3 : Math.log10(10 + String(prompt.content || '').length) / 4;
      bar.className = item.enabled === false ? 'is-off' : chat ? 'is-chat' : prompt.marker ? 'is-slot' : '';
      bar.dataset.role = String(prompt.role || 'system');
      bar.style.setProperty('--bar', String(chat ? 1 : Math.max(0.16, Math.min(1, height))));
    });
  }
  return function completionPresetRenderPrompts() {
    var row = completionPresetDraftRow(),
      raw = row && row.preset,
      box = $('pm-prompt-list');
    if (!box || !raw) return;
    var order = presetOrderItems(raw),
      prompts = Array.isArray(raw.prompts) ? raw.prompts : [],
      used = new Set(
        order.map(function (item) {
          return String((item && item.identifier) || '');
        })
      ),
      visibleIndexes = completionPresetVisibleOrderIndexes(raw),
      count = $('pm-order-count');
    if (count) count.textContent = visibleIndexes.length + ' 条';
    $('pm-preset-meta').textContent =
      '启用 ' +
      visibleIndexes.filter(function (index) {
        return order[index].enabled !== false;
      }).length +
      ' 条提示词';
    renderPromptSpine(
      prompts,
      visibleIndexes.map(function (index) {
        return order[index];
      })
    );
    box.innerHTML =
      '<div class="ui-group preset-prompt-group">' +
      order
        .map(function (item, index) {
          // An imported order may hold a null or non-object row; it renders nothing but keeps its index.
          return item && typeof item === 'object' ? orderRowHtml(raw, prompts, item, index) : '';
        })
        .join('') +
      '</div>' +
      unusedListHtml(raw, prompts, used);
    completionPresetNotifyDraftChanged();
  };
})();
var COMPLETION_PRESET_TABS = ['manage', 'order', 'note', 'utility'];
function switchCompletionPresetTab(tab) {
  completionPresetCaptureFields();
  pageDeck('prompt-manager-modal').show(COMPLETION_PRESET_TABS.indexOf(tab), currentAppPage() !== 'presets');
}
function setupPromptManager() {
  createPageDeck('prompt-manager-modal', completionPresetCaptureFields);
}
function switchPromptPreset(name) {
  completionPresetCaptureFields();
  _completionPresetDraftActive = String(name || '');
  completionPresetRenderFields();
}
function renderPresetPicker() {
  $('preset-picker-list').innerHTML = [YEYU_DEFAULT_PRESET_NAME]
    .concat(
      (_completionPresetDraftRows || []).map(function (row) {
        return row.name;
      })
    )
    .map(function (name, index) {
      var value = index ? name : '';
      return (
        '<button type="button" class="choice-option" role="radio" aria-checked="' +
        (value === _completionPresetDraftActive) +
        '" onclick="pickPromptPreset(' +
        jsArg(value) +
        ')">' +
        esc(name) +
        '</button>'
      );
    })
    .join('');
}
function openPresetPicker() {
  completionPresetCaptureFields();
  renderPresetPicker();
  openModal('preset-picker-modal');
}
function pickPromptPreset(name) {
  closeModal('preset-picker-modal');
  if (name !== _completionPresetDraftActive) switchPromptPreset(name);
}
function discardPromptManager() {
  loadPromptManager();
  scheduleAutoGrowTextareas($('prompt-manager-modal'));
}
// Asks for the name of a preset about to be added to the draft; null when cancelled, empty or already taken.
async function completionPresetAskNewName(suggestion, title, okText) {
  var name = await appInput('', suggestion, title, '预设名称', { okText: okText });
  if (name === null) return null;
  name = String(name).trim();
  if (!name) return null;
  if (
    (_completionPresetDraftRows || []).some(function (row) {
      return row.name === name;
    })
  ) {
    toast('已有同名预设', 'err');
    return null;
  }
  return name;
}
function completionPresetAddDraftRow(name, raw) {
  _completionPresetDraftRows.push({ name: name, preset: raw });
  _completionPresetDraftActive = name;
  completionPresetRenderFields();
}
async function createPromptPreset() {
  closeModal('preset-picker-modal');
  completionPresetCaptureFields();
  var name = await completionPresetAskNewName('新预设', '新建预设', '新建预设');
  if (name) completionPresetAddDraftRow(name, presetRawSkeleton());
}
async function duplicatePromptPreset() {
  completionPresetCaptureFields();
  var source = completionPresetDraftRow();
  if (!source) return;
  var name = await completionPresetAskNewName(
    (source.name || YEYU_DEFAULT_PRESET_NAME) + ' 副本',
    '复制预设',
    '复制预设'
  );
  if (name) completionPresetAddDraftRow(name, cloneData(source.preset));
}
async function renamePromptPreset() {
  var row = completionPresetDraftRow();
  if (!row) return;
  var name = await appInput('', row.name, '重命名预设', '预设名称', { okText: '保存名称' });
  if (name === null) return;
  name = String(name).trim();
  if (!name || name === row.name) return;
  if (
    (_completionPresetDraftRows || []).some(function (item) {
      return item.name === name;
    })
  ) {
    toast('已有同名预设', 'err');
    return;
  }
  row.name = name;
  _completionPresetDraftActive = name;
  completionPresetRenderSelect();
}
async function deletePromptPreset() {
  var row = completionPresetDraftRow();
  if (!row) return;
  var origin = _completionPresetDraftOrigins.get(row),
    note = origin ? '保存后' + RECYCLE_BIN_NOTE : '';
  if (!(await appConfirm('删除「' + row.name + '」？' + note, '删除预设', '删除'))) return;
  // A script may have removed or replaced it while the question was up.
  var index = _completionPresetDraftRows.indexOf(row);
  if (index < 0) return;
  _completionPresetDraftRows.splice(index, 1);
  if (origin) _completionPresetDraftDeleted.add(origin);
  _completionPresetDraftActive = '';
  completionPresetRenderFields();
}
async function resetPromptPresetDefault() {
  var row = completionPresetDraftRow();
  if (!row || !(await appConfirm('确定把当前预设恢复为夜欲默认内容？', '恢复默认', '恢复'))) return;
  row.preset = presetRawDefault();
  if (completionPresetIsDefault()) _completionPresetDefaultRaw = row.preset;
  completionPresetRenderFields();
}
async function importPromptPresetFile(event) {
  var input = event && event.target,
    file = input && input.files && input.files[0],
    status = $('prompt-import-status');
  if (!file) return;
  try {
    completionPresetCaptureFields();
    var rawText = (await file.text()).replace(/^\uFEFF/, ''),
      raw;
    try {
      raw = JSON.parse(rawText);
    } catch {
      throw new Error(
        '\u6587\u4EF6\u4E0D\u662F\u6709\u6548\u7684 JSON\uFF0C\u53EF\u80FD\u4E0D\u662F\u9884\u8BBE\u6587\u4EF6'
      );
    }
    var name = completionPresetNameFromFile(file),
      notices = completionPresetImportRaw(name, raw, _completionPresetDraftRows).notices;
    _completionPresetDraftActive = name;
    completionPresetRenderFields();
    closeModal('preset-picker-modal');
    if (status) status.textContent = ['已载入 ' + name + '，保存后生效'].concat(notices).join('；');
    toast(notices.length ? '预设已载入：' + notices.join('；') : '预设已完整载入', 'ok');
  } catch (error) {
    if (status) status.textContent = '导入失败';
    toast('预设导入失败：' + error.message, 'err');
  } finally {
    input.value = '';
  }
}
function promptPresetExportFilename(name) {
  return (
    (String(name || '预设')
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 60) || '预设') + '.json'
  );
}
function exportPromptPreset() {
  completionPresetCaptureFields();
  var row = completionPresetDraftRow();
  if (!row) return;
  var exported = YeyuPure.redactExportCredentials(completionPresetExportRaw(row.name, [row])),
    json = JSON.stringify(exported, null, 2),
    filename = promptPresetExportFilename(row.name || YEYU_DEFAULT_PRESET_NAME);
  saveTextFileExport(json, filename, 'application/json', '夜欲提示词预设', '已导出完整预设');
}
function toggleCompletionPresetPrompt(index, enabled) {
  var row = completionPresetDraftRow();
  completionPresetToggleRawOrder(row && row.preset, index, enabled);
  completionPresetRenderPrompts();
}
function moveCompletionPresetPrompt(index, delta) {
  var row = completionPresetDraftRow();
  if (!completionPresetMoveVisibleRawOrder(row && row.preset, index, delta)) return;
  completionPresetRenderPrompts();
}
function moveCompletionPresetPromptToUnused(index) {
  var row = completionPresetDraftRow();
  if (!completionPresetMoveRawPromptToUnused(row && row.preset, index)) return false;
  completionPresetRenderPrompts();
  return true;
}
async function deleteCompletionPresetPrompt(index) {
  var row = completionPresetDraftRow(),
    raw = row && row.preset,
    prompt = completionPresetCustomDefinition(raw, index);
  if (!prompt) return false;
  var name = String(prompt.name || prompt.identifier || '未命名提示词');
  if (!(await appConfirm('确定删除「' + name + '」？这会从当前预设移除这条提示词。', '删除提示词', '删除')))
    return false;
  if (!completionPresetDeleteRawCustomPrompt(raw, index)) return false;
  completionPresetRenderPrompts();
  return true;
}
function addUnusedCompletionPresetPrompt(promptIndex) {
  var row = completionPresetDraftRow();
  if (!completionPresetAddUnusedRawPrompt(row && row.preset, promptIndex)) return false;
  completionPresetRenderPrompts();
  return true;
}
// A new prompt is staged, not written: it only joins raw.prompts when 完成 commits it, so 取消 and
// the header ✕ leave the draft exactly as it was. Like SillyTavern's PromptManager.addPrompt, the
// committed prompt lands in the definition list only — prompt_order stays untouched, so it shows up
// under 备用提示词 until the user places it. Ticking 直接启用 instead appends it, enabled, to the
// end of the active order.
function addCompletionPresetPrompt() {
  var row = completionPresetDraftRow(),
    raw = row && row.preset;
  if (!raw || !Array.isArray(raw.prompts)) return;
  _completionPresetPromptPending = {
    identifier: presetUuid(),
    name: '新提示词',
    role: 'system',
    content: '',
    system_prompt: false,
    marker: false,
    injection_position: 0,
    injection_depth: 4,
    injection_order: 100,
    forbid_overrides: false,
  };
  openCompletionPresetPromptEditor(_completionPresetPromptPending, raw.prompts.length);
  $('pm-entry-enable').checked = false;
  $('pm-entry-enable-field').hidden = false;
}
function cancelCompletionPresetPrompt() {
  _completionPresetPromptPending = null;
  closeModal('prompt-entry-modal');
}
function editCompletionPresetPrompt(index) {
  var row = completionPresetDraftRow(),
    prompt = row && row.preset && row.preset.prompts && row.preset.prompts[index];
  if (!prompt) return;
  _completionPresetPromptPending = null;
  openCompletionPresetPromptEditor(prompt, index);
  $('pm-entry-enable-field').hidden = true;
}
// What the entry editor shows for a stored prompt, including the SillyTavern defaults of absent fields; 完成 writes
// back only the fields whose form value moved away from this.
function completionPresetEntryFormValues(prompt) {
  return {
    'pm-entry-name': String(prompt.name || ''),
    'pm-entry-role': presetPromptRole(prompt.role),
    'pm-entry-content': String(prompt.content || ''),
    'pm-entry-position': Number(prompt.injection_position) === 1 ? 'in_chat' : 'relative',
    'pm-entry-depth': String(Number(prompt.injection_depth ?? 4)),
    'pm-entry-order': String(Number(prompt.injection_order ?? 100)),
  };
}
function completionPresetEntryNumber(value, fallback) {
  var number = String(value).trim() === '' ? NaN : Number(value);
  return Number.isFinite(number) ? number : fallback;
}
function openCompletionPresetPromptEditor(prompt, index) {
  _completionPresetPromptIndex = index;
  var shown = completionPresetEntryFormValues(prompt);
  Object.keys(shown).forEach(function (id) {
    $(id).value = shown[id];
  });
  $('pm-entry-id').value = String(prompt.identifier || '');
  if ($('pm-entry-id-field')) $('pm-entry-id-field').hidden = !!_completionPresetPromptPending;
  var marker = prompt.marker === true,
    identifier = String(prompt.identifier || ''),
    source = PRESET_PLACEHOLDER_SOURCES[identifier] || '预设提供的占位';
  $('pm-entry-content-field').hidden = marker;
  $('pm-entry-impersonate-field').hidden = marker;
  $('pm-entry-impersonate').checked = presetPromptTriggered(prompt, 'impersonate');
  $('pm-entry-marker').hidden = !marker;
  $('pm-entry-marker-source').textContent = source;
  $('pm-entry-position').disabled = !presetPromptPositionEditable(identifier);
  $('pm-entry-position-fields').hidden = $('pm-entry-position').value !== 'in_chat';
  openModal('prompt-entry-modal');
}
function syncCompletionPresetEntryPosition() {
  if ($('pm-entry-position-fields')) $('pm-entry-position-fields').hidden = $('pm-entry-position').value !== 'in_chat';
}
// The prompt the editor was opened on. A script may have moved or removed rows since, so its place alone is not proof.
function completionPresetEditedPrompt(raw) {
  var prompts = (raw && raw.prompts) || [],
    identifier = $('pm-entry-id').value;
  function matches(prompt) {
    return !!prompt && String(prompt.identifier || '') === identifier;
  }
  if (!matches(prompts[_completionPresetPromptIndex]))
    _completionPresetPromptIndex = identifier ? prompts.findIndex(matches) : -1;
  return prompts[_completionPresetPromptIndex];
}
function saveCompletionPresetPrompt() {
  var row = completionPresetDraftRow(),
    raw = row && row.preset,
    pending = _completionPresetPromptPending,
    // A new entry can only be saved into a definition list.
    prompt = pending ? Array.isArray(raw && raw.prompts) && pending : completionPresetEditedPrompt(raw);
  if (!prompt) {
    toast('这条提示词已不在预设里，内容还留在这里，可复制后另存', 'err');
    return;
  }
  var shown = completionPresetEntryFormValues(prompt),
    changed = function (id) {
      return completionPresetFormValueChanged(shown[id], $(id).value);
    };
  if (changed('pm-entry-name')) prompt.name = $('pm-entry-name').value.trim() || prompt.name;
  if (changed('pm-entry-role')) prompt.role = $('pm-entry-role').value;
  if (prompt.marker !== true) {
    if (changed('pm-entry-content')) prompt.content = $('pm-entry-content').value;
    completionPresetToggleRawImpersonate(raw, prompt, $('pm-entry-impersonate').checked);
  }
  if (presetPromptPositionEditable(prompt.identifier)) {
    if (changed('pm-entry-position')) prompt.injection_position = $('pm-entry-position').value === 'in_chat' ? 1 : 0;
    if (changed('pm-entry-depth')) prompt.injection_depth = completionPresetEntryNumber($('pm-entry-depth').value, 4);
    if (changed('pm-entry-order')) prompt.injection_order = completionPresetEntryNumber($('pm-entry-order').value, 100);
  }
  if (pending) {
    raw.prompts.push(pending);
    _completionPresetPromptIndex = raw.prompts.length - 1;
    if ($('pm-entry-enable').checked) completionPresetAddUnusedRawPrompt(raw, _completionPresetPromptIndex);
    _completionPresetPromptPending = null;
    completionPresetNotifyDraftChanged();
  }
  closeModal('prompt-entry-modal');
  completionPresetRenderPrompts();
}
function completionPresetMarkDraftBase() {
  var s = presetSettingsStore();
  _completionPresetDraftBase = {
    rows: cloneData(s.chatCompletionPresets || []),
    unnamed: cloneData(
      !_completionPresetDraftActive && s.chatCompletionPresetInUse
        ? s.chatCompletionPresetInUse
        : completionPresetDefaultRaw()
    ),
  };
  // A saved row follows its draft through renames. A new draft reusing its name has no origin.
  _completionPresetDraftDeleted.clear();
  _completionPresetDraftOrigins = new WeakMap();
  _completionPresetDraftRows.forEach(function (draft) {
    var origin = _completionPresetDraftBase.rows.find(function (row) {
      return row.name === draft.name;
    });
    if (origin) _completionPresetDraftOrigins.set(draft, origin);
  });
}
function loadPromptManager() {
  var s = presetSettingsStore();
  _completionPresetDraftRows = cloneData(s.chatCompletionPresets);
  _completionPresetDraftActive =
    s.activeChatCompletionPresetName &&
    _completionPresetDraftRows.some(function (row) {
      return row.name === s.activeChatCompletionPresetName;
    })
      ? s.activeChatCompletionPresetName
      : '';
  completionPresetMarkDraftBase();
  _completionPresetDefaultRaw = cloneData(_completionPresetDraftBase.unnamed);
  _completionPresetNoteDraft = {
    authorsNote: String(s.authorsNote ?? DEFAULT_AUTHORS_NOTE),
    anDepth: Math.max(0, Number(s.anDepth) || 0),
    anFreq: completionPresetAuthorNoteFrequency(s.anFreq, 2),
    authorNotePosition: s.authorNotePosition || 'chat',
    authorNoteRole: s.authorNoteRole || 'system',
  };
  _completionPresetGlobalSettingsDraft = cloneData(s);
  _completionPresetStartReplyEdited = false;
  _completionPresetTasksEnabledDraft = s.presetEmbeddedTasksEnabled === true;
  completionPresetBindDraftChanges();
  completionPresetBindPromptReorder();
  completionPresetRenderFields();
  if (typeof resetPresetRoundPreview === 'function') resetPresetRoundPreview();
  completionPresetNotifyDraftChanged();
  if (typeof stscriptPromptFeatureRenderUi === 'function') stscriptPromptFeatureRenderUi();
}
function applyPromptManagerForm(targetSettings) {
  completionPresetCaptureFields();
  var s = targetSettings || presetSettingsStore();
  s.chatCompletionPresets = cloneData(_completionPresetDraftRows || []);
  s.activeChatCompletionPresetName = _completionPresetDraftActive;
  s.chatCompletionPresetDefaultSampling = presetSamplingLayer(_completionPresetDefaultRaw);
  var row = s.chatCompletionPresets.find(function (item) {
    return item.name === _completionPresetDraftActive;
  });
  s.chatCompletionPresetInUse = cloneData(
    row ? row.preset : _completionPresetDefaultRaw || completionPresetDefaultRaw()
  );
  s.presetEmbeddedTasksEnabled = _completionPresetTasksEnabledDraft === true;
  if (_completionPresetNoteDraft) {
    s.authorsNote = String(_completionPresetNoteDraft.authorsNote || '');
    s.anDepth = Math.max(0, Math.floor(Number(_completionPresetNoteDraft.anDepth) || 0));
    s.anFreq = completionPresetAuthorNoteFrequency(_completionPresetNoteDraft.anFreq, 2);
    s.authorNotePosition = _completionPresetNoteDraft.authorNotePosition || 'chat';
    s.authorNoteRole = _completionPresetNoteDraft.authorNoteRole || 'system';
  }
  if (_completionPresetGlobalSettingsDraft) {
    if (_completionPresetStartReplyEdited)
      s.startReplyWith = String(_completionPresetGlobalSettingsDraft.startReplyWith || '');
    s.styleAuditEnabled = _completionPresetGlobalSettingsDraft.styleAuditEnabled === true;
    s.systemPromptProfiles = cloneData(_completionPresetGlobalSettingsDraft.systemPromptProfiles || []);
    s.activeSystemPromptProfileId = _completionPresetGlobalSettingsDraft.activeSystemPromptProfileId || '';
    s.systemPromptEnabled = _completionPresetGlobalSettingsDraft.systemPromptEnabled === true;
    var overrides = cloneData(presetSettingsStore().assistantPromptOverrides || {}),
      draftOverrides = _completionPresetGlobalSettingsDraft.assistantPromptOverrides || {};
    assistantPromptSurfaceDefinitions('prompt-presets').forEach(function (assistant) {
      if (draftOverrides[assistant.key]) overrides[assistant.key] = cloneData(draftOverrides[assistant.key]);
      else delete overrides[assistant.key];
    });
    s.assistantPromptOverrides = overrides;
  }
  return s;
}
async function completionPresetRestartScripts(name, char, transaction) {
  if (typeof presetTaskCall === 'function') await presetTaskCall('onPresetChanged', name);
  if (typeof cardScriptLibraryDispose === 'function') cardScriptLibraryDispose();
  var live = completionPresetStartCardScripts(char, transaction);
  if (live && typeof cardScriptLibraryAwaitReady === 'function') await cardScriptLibraryAwaitReady(live);
  if (typeof cardScriptLibrarySillyTavernEmitAsync === 'function') {
    await cardScriptLibrarySillyTavernEmitAsync('oai_preset_changed_after', [], live);
    await cardScriptLibrarySillyTavernEmitAsync('preset_changed', [{ apiId: 'openai', name: name }], live);
  } else if (typeof cardScriptLibrarySillyTavernEmit === 'function') {
    cardScriptLibrarySillyTavernEmit('oai_preset_changed_after', []);
    cardScriptLibrarySillyTavernEmit('preset_changed', [{ apiId: 'openai', name: name }]);
  }
}
async function completionPresetRefreshRuntime(name, transaction) {
  var char = typeof getChar === 'function' ? getChar() : null,
    scriptError = null;
  if (typeof invalidateRegexScriptRuntimeCache === 'function') invalidateRegexScriptRuntimeCache();
  if (typeof invalidateCardScriptDisplayCache === 'function') invalidateCardScriptDisplayCache();
  try {
    await completionPresetRestartScripts(name, char, transaction);
  } catch (error) {
    scriptError = error;
  }
  var current = typeof getChar === 'function' ? getChar() : null,
    sess = current && typeof getActiveSession === 'function' ? getActiveSession(current.id) : null;
  if (current && sess && typeof prepareRegexScriptDisplayTexts === 'function')
    await prepareRegexScriptDisplayTexts(current, sess.msgs || []);
  if (typeof renderChat === 'function') renderChat();
  if (current && typeof updateTokensBar === 'function') updateTokensBar(current);
  // Another character opened meanwhile replaces the library that was starting, with this preset already in use.
  if (scriptError && current === char) throw scriptError;
}
// A script may have saved a preset while another draft occupied its name. Never drop it on a whole-list save.
function preserveUnrepresentedPresets() {
  var origins = new Set(_completionPresetDraftRows.map(function (row) {
    return _completionPresetDraftOrigins.get(row);
  }));
  _completionPresetDraftBase.rows.forEach(function (base) {
    if (origins.has(base) || _completionPresetDraftDeleted.has(base)) return;
    if (_completionPresetDraftRows.some(function (row) { return row.name === base.name; }))
      throw new Error('已有同名预设「' + base.name + '」，请先给草稿改名');
    var draft = cloneData(base);
    _completionPresetDraftRows.push(draft);
    _completionPresetDraftOrigins.set(draft, base);
  });
}
// The manager submits the entire list before the outgoing scripts run. A helper write during that
// event advances the saved draft base. Carry only those sampler changes into the submission, not
// unrelated edits made on screen while waiting. Follow the draft's origin even across a rename.
function completionPresetManagerSampling(patch, samplingDrafts) {
  var expected = presetSamplingLayer(patch.chatCompletionPresetInUse),
    updates = [];
  function watch(base, key, destination, field, active) {
    if (!base) return;
    var before = presetSamplingLayer(base[key]),
      submitted = presetSamplingLayer(destination[field]);
    function expectedDraft(saved) {
      return presetMergeChanges(before, submitted, presetSamplingLayer(saved));
    }
    samplingDrafts.set(base, expectedDraft);
    updates.push(function () {
      var saved = presetSamplingLayer(base[key]),
        raw = destination[field];
      if (completionPresetDraftValueEqual(before, saved)) return;
      replacePresetSamplingLayer(raw, presetMergeChanges(before, presetSamplingLayer(raw), saved));
      if (active) expected = expectedDraft(base[key]);
    });
  }
  watch(_completionPresetDraftBase, 'unnamed', patch, 'chatCompletionPresetDefaultSampling', !patch.activeChatCompletionPresetName);
  patch.chatCompletionPresets.forEach(function (row, index) {
    var base = _completionPresetDraftOrigins.get(_completionPresetDraftRows[index]);
    watch(base, 'preset', row, 'preset', row.name === patch.activeChatCompletionPresetName);
  });
  return function mergeSampling() {
    updates.forEach(function (update) {
      update();
    });
    return expected;
  };
}
// The saved value may have been adjusted by the event. Keep only later edits on top of it.
function completionPresetFinishManagerSave(name, expected) {
  completionPresetCaptureFields();
  var draft = name ? _completionPresetDraftRows.find(function (row) { return row.name === name; }) : null,
    raw = name ? draft && draft.preset : _completionPresetDefaultRaw,
    edited = presetSamplingLayer(raw);
  completionPresetSyncDraftRows();
  if (raw) {
    var current = name ? draft.preset : _completionPresetDefaultRaw,
      layer = presetMergeChanges(expected, presetSamplingLayer(activeCompletionPresetRaw()), edited);
    if (!completionPresetDraftValueEqual(presetSamplingLayer(current), layer)) {
      replacePresetSamplingLayer(current, layer);
      if (_completionPresetDraftActive === name) completionPresetRenderFields();
    }
  }
  completionPresetMarkDraftBase();
}
async function savePromptManager() {
  if (blockDuringGeneration('保存提示词预设')) return;
  var name = _completionPresetDraftActive || YEYU_DEFAULT_PRESET_NAME,
    samplingDrafts = new Map(),
    patch, mergeSampling, expected;
  lockSaveBar('prompt-manager-modal', true);
  try {
    await completionPresetApplySettings(
      function () {
        completionPresetSyncDraftRows();
        preserveUnrepresentedPresets();
        patch = applyPromptManagerForm({});
        mergeSampling = completionPresetManagerSampling(patch, samplingDrafts);
        return patch;
      },
      name,
      {
        samplingDrafts: samplingDrafts,
        beforeApply: function () {
          expected = mergeSampling();
        },
        recycle: function () {
          return _completionPresetDraftBase.rows
            .filter(function (row) {
              return _completionPresetDraftDeleted.has(row);
            })
            .map(function (row) {
              return presetNamedRow(row.name);
            })
            .filter(Boolean)
            .map(recyclePreset);
        },
      }
    );
  } catch (error) {
    completionPresetNotifyDraftChanged();
    toast('没保存成功，刚才的改动还在，可以再试一次：' + error.message, 'err');
    return;
  } finally {
    lockSaveBar('prompt-manager-modal', false);
  }
  // A script may have saved presets of its own while this save announced the change.
  completionPresetFinishManagerSave(patch.activeChatCompletionPresetName, expected);
  if (patch.styleAuditEnabled !== true && typeof clearStyleAuditStates === 'function') clearStyleAuditStates();
  completionPresetRenderTasks();
  completionPresetNotifyDraftChanged();
  if (typeof renderStyleAuditStatus === 'function') renderStyleAuditStatus();
  $('prompt-import-status').textContent = '';
  confirmSaveBar('prompt-manager-modal', completionPresetNotifyDraftChanged);
}
Object.assign(window, {
  isPresetNormalPrompt: isPresetNormalPrompt,
  isPresetSystemPrompt: isPresetSystemPrompt,
  isPresetPlaceholderPrompt: isPresetPlaceholderPrompt,
  default_preset: default_preset,
  getPresetNames: getPresetNames,
  getLoadedPresetName: getLoadedPresetName,
  loadPreset: loadPreset,
  createPreset: createPreset,
  createOrReplacePreset: createOrReplacePreset,
  deletePreset: deletePreset,
  renamePreset: renamePreset,
  getPreset: getPreset,
  replacePreset: replacePreset,
  updatePresetWith: updatePresetWith,
  setPreset: setPreset,
});
