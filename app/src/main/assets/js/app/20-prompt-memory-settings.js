// ===== Prompt / Memory Managers =====
// ----- Assistant prompt settings -----
const ASSISTANT_PROMPT_DEFINITIONS = [
  {
    key: 'styleAudit',
    surface: 'prompt-presets',
    label: '回复文风检查',
    description: '识别回复里的重复、套话和生硬表达，保存后从下一次检查起生效。',
    // The switch belongs to the global settings draft the group is rendered from.
    toggle: {
      id: 'pm-style-audit-enabled',
      setting: 'styleAuditEnabled',
      label: '后台检查回复文风',
      description: '每次回复后检查最近 3 条，有问题时在下次回复前给出简短提醒，不改已有消息。',
      statusId: 'style-audit-status',
    },
    prompts: [
      {
        key: 'review',
        label: '文风检查提示词',
        rows: 17,
        description: '检查最近几条角色回复，只返回「无问题」或一句简短建议。',
        protectedName: 'DEFAULT_STYLE_AUDIT_PROMPT',
        defaultPrompt: DEFAULT_STYLE_AUDIT_PROMPT,
      },
    ],
  },
  {
    key: 'expressions',
    surface: 'prompt-presets',
    label: '立绘表情分类',
    description: '开启自动表情后，每条回复多调用一次聊天模型来判断情绪。',
    prompts: [
      {
        key: 'classify',
        label: '表情分类提示词',
        rows: 6,
        description: '输入包含当前素材组的标签和消息正文；让模型只返回一个原始标签。',
        protectedName: 'DEFAULT_EXPRESSION_CLASSIFY_PROMPT',
        defaultPrompt: DEFAULT_EXPRESSION_CLASSIFY_PROMPT,
      },
    ],
  },
  {
    // 侧边栏转盘设置入口；surface id 由受保护 Prompt 清单钉住。
    key: 'wheelScheme',
    surface: 'wheel-manager',
    label: '转盘方案',
    description: '控制新方案导入时的配色与终局人物志。',
    prompts: [
      {
        key: 'palette',
        label: '导入配色提示词',
        rows: 5,
        description: '根据新方案的名称和代表性内容选择配色；旧方案不会重新分析。',
        protectedName: 'DEFAULT_WHEEL_SCHEME_PALETTE_PROMPT',
        defaultPrompt: DEFAULT_WHEEL_SCHEME_PALETTE_PROMPT,
      },
      {
        key: 'biography',
        label: '终局人物志提示词',
        rows: 12,
        description: '根据整局结果记录与最终数值生成人物志，不会改变本机抽取结果。',
        protectedName: 'DEFAULT_WHEEL_SCHEME_BIOGRAPHY_PROMPT',
        defaultPrompt: DEFAULT_WHEEL_SCHEME_BIOGRAPHY_PROMPT,
      },
    ],
  },
  {
    // 设置页「生图」分区；三份提示词由 86-image-generation.js 按图片来源的处理方式选用。
    key: 'imageGeneration',
    surface: 'image-generation',
    label: '出图提示词',
    description: '出图前结合上下文写提示词，通常每次多调用一次模型。',
    prompts: [
      {
        key: 'summary',
        label: '直接总结',
        rows: 10,
        description: '追加在要配图消息之后的任务提示词，直接写成一段英文描述。',
        protectedName: 'DEFAULT_IMAGE_PROMPT_SUMMARY',
        defaultPrompt: DEFAULT_IMAGE_PROMPT_SUMMARY,
      },
      {
        key: 'desensitize',
        label: '去敏感化',
        rows: 4,
        description: '追加在「直接总结」后的说明，把露骨内容改写为含蓄画面，适合审核严格的来源。',
        // Cleared, the picture is asked for without this extra note.
        clearable: true,
        protectedName: 'DEFAULT_IMAGE_PROMPT_DESENSITIZE',
        defaultPrompt: DEFAULT_IMAGE_PROMPT_DESENSITIZE,
      },
      {
        key: 'cardRewrite',
        label: '卡片提示词改写',
        rows: 3,
        description: '角色卡自带出图提示词且选「去敏感化」时，先按此改写再叠加上方说明。',
        protectedName: 'DEFAULT_IMAGE_CARD_PROMPT_REWRITE',
        defaultPrompt: DEFAULT_IMAGE_CARD_PROMPT_REWRITE,
      },
    ],
  },
];

function assistantPromptDefinitions() {
  return ASSISTANT_PROMPT_DEFINITIONS;
}
function assistantPromptDefaultText(prompt) {
  return prompt && typeof prompt.defaultPrompt === 'string'
    ? prompt.defaultPrompt
    : (prompt && prompt.defaultText) || '';
}
function assistantPromptDefinition(assistantKey, promptKey) {
  var assistant = assistantPromptDefinitions().find(function (row) {
    return row.key === assistantKey;
  });
  if (!promptKey) return assistant || null;
  var prompt =
    assistant &&
    assistant.prompts.find(function (row) {
      return row.key === promptKey;
    });
  if (prompt && typeof prompt.defaultPrompt === 'string') {
    var exposed = Object.assign({}, prompt);
    exposed.defaultText = prompt.defaultPrompt;
    return exposed;
  }
  return prompt || null;
}
// The one place that decides what a blank stored prompt means: a clearable one stays empty, any other reads as
// its current default.
function assistantPromptText(assistantKey, promptKey, settings) {
  var definition = assistantPromptDefinition(assistantKey, promptKey),
    source = settings || (D && D.settings) || {},
    groups =
      source.assistantPromptOverrides &&
      typeof source.assistantPromptOverrides === 'object' &&
      !Array.isArray(source.assistantPromptOverrides)
        ? source.assistantPromptOverrides
        : {},
    group =
      groups[assistantKey] && typeof groups[assistantKey] === 'object' && !Array.isArray(groups[assistantKey])
        ? groups[assistantKey]
        : {},
    value = group[promptKey];
  return typeof value === 'string' && (value.trim() || (definition && definition.clearable))
    ? value
    : assistantPromptDefaultText(definition);
}
// Translation, localization and memory prompts edited on the settings and memory pages are plain
// settings fields that hold only user edits; a missing key means the current default. A clearable
// field keeps an empty string as a deliberate clear, the others fall back to the default when empty.
function settingsPromptField(key) {
  switch (key) {
    case 'translationPrompt':
      return { defaultText: DEFAULT_TRANSLATION_PROMPT, clearable: false };
    case 'greetingOverviewPrompt':
      return { defaultText: DEFAULT_GREETING_OVERVIEW_PROMPT, clearable: false };
    case 'creatorNotesTranslationPrompt':
      return { defaultText: DEFAULT_CREATOR_NOTES_TRANSLATION_PROMPT, clearable: false };
    case 'cardLocalizationPrompt':
      return { defaultText: DEFAULT_CARD_LOCALIZATION_PROMPT, clearable: true };
    case 'worldBookLocalizationPrompt':
      return { defaultText: DEFAULT_WORLDBOOK_LOCALIZATION_PROMPT, clearable: true };
    case 'memorySummaryPrompt':
      return { defaultText: DEFAULT_MEMORY_SUMMARY_PROMPT, clearable: true };
    case 'memoryInjectPrompt':
      return { defaultText: DEFAULT_MEMORY_INJECT_PROMPT, clearable: false };
  }
  throw new Error('未知的设置提示词字段：' + key);
}
function settingsPromptText(key, settings) {
  var field = settingsPromptField(key),
    value = (settings || (D && D.settings) || {})[key];
  return typeof value === 'string' && (value || field.clearable) ? value : field.defaultText;
}
function storeSettingsPrompt(settings, key, text) {
  var field = settingsPromptField(key),
    value = String(text == null ? '' : text).trim();
  if (value === field.defaultText.trim() || (!value && !field.clearable)) delete settings[key];
  else settings[key] = value;
}
var promptConstraintWarningUi = {
  specs: {
    memorySummary: {
      inputId: 'mm-summary-prompt',
      anchorGroups: [['history_outline'], ['recent_history_summary'], ['long_term_entries']],
    },
    cardLocalization: {
      inputId: 's-card-localization-prompt',
      anchorGroups: [['[夜欲批量术语 JSON 协议]'], ['labels']],
    },
    worldBookLocalization: {
      inputId: 's-worldbook-localization-prompt',
      anchorGroups: [['[夜欲批量术语 JSON 协议]'], ['terms']],
    },
  },
  hasAnchors: function (spec, value) {
    value = String(value || '');
    if (spec.caseInsensitive) value = value.toLowerCase();
    return spec.anchorGroups.every(function (group) {
      return group.some(function (anchor) {
        return value.includes(spec.caseInsensitive ? anchor.toLowerCase() : anchor);
      });
    });
  },
  render: function () {
    var ui = this;
    Object.keys(ui.specs).forEach(function (key) {
      var spec = ui.specs[key],
        input = $(spec.inputId),
        warning = document.querySelector('[data-prompt-constraint-warning="' + key + '"]');
      if (input && warning) warning.hidden = ui.hasAnchors(spec, input.value);
    });
  },
  bind: function () {
    var ui = this;
    Object.keys(ui.specs).forEach(function (key) {
      var input = $(ui.specs[key].inputId);
      if (input && !input.dataset.promptConstraintWarningBound) {
        input.dataset.promptConstraintWarningBound = '1';
        input.addEventListener('change', function () {
          ui.render();
        });
      }
    });
    ui.render();
  },
};
function assistantPromptSurfaceDefinitions(surface) {
  return assistantPromptDefinitions().filter(function (assistant) {
    return assistant.surface === surface;
  });
}
function assistantPromptSurfacePrefix(surface) {
  return { 'wheel-manager': 'wheel', 'image-generation': 'image' }[surface] || 'pm';
}
function assistantPromptInputId(surface, assistantKey, promptKey) {
  return assistantPromptSurfacePrefix(surface) + '-assistant-prompt-' + assistantKey + '-' + promptKey;
}
// The wheel manager's sheet shows its one prompt open; the pages fold each to a row.
function assistantPromptFieldsHtml(surface, assistant, source, open) {
  return assistant.prompts
    .map(function (prompt) {
      var id = assistantPromptInputId(surface, assistant.key, prompt.key),
        field =
          '<textarea id="' +
          escAttr(id) +
          '" aria-label="' +
          escAttr(prompt.label) +
          '" rows="' +
          Number(prompt.rows || 8) +
          '">' +
          esc(assistantPromptText(assistant.key, prompt.key, source)) +
          '</textarea><div class="hint">' +
          esc(prompt.description) +
          '</div>';
      return fieldRowHtml(prompt.label, id, field, open.includes(id));
    })
    .join('');
}
function renderAssistantPromptSettings(targetId, surface, settings) {
  var box = $(targetId),
    source = settings || (D && D.settings);
  if (!box || !source) return;
  // Drawing again keeps the rows being edited unfolded.
  var open = Array.from(box.querySelectorAll('details[open] textarea'), function (input) {
    return input.id;
  });
  box.innerHTML = assistantPromptSurfaceDefinitions(surface)
    .map(function (assistant) {
      var toggle = assistant.toggle;
      return (
        '<section class="ui-section assistant-prompt-group" data-assistant-prompt-group="' +
        escAttr(assistant.key) +
        '"><div class="ui-group-hd"><h3 class="ui-group-title">' +
        esc(assistant.label) +
        '</h3><button class="btn text sm accent" type="button" onclick="resetAssistantPromptDefaults(' +
        jsArg(assistant.key) +
        ',' +
        jsArg(surface) +
        ')">恢复默认</button></div><p class="hint ui-group-hint">' +
        esc(assistant.description) +
        '</p><div class="ui-group field-group">' +
        (toggle
          ? '<div class="fg switch-field"><label class="switch-row" for="' +
            escAttr(toggle.id) +
            '"><span class="switch-copy"><strong>' +
            esc(toggle.label) +
            '</strong><small>' +
            esc(toggle.description) +
            '</small></span><input type="checkbox" id="' +
            escAttr(toggle.id) +
            '"' +
            (source[toggle.setting] === true ? ' checked' : '') +
            '><span class="switch-control" aria-hidden="true"></span></label>' +
            (toggle.statusId
              ? '<div id="' +
                escAttr(toggle.statusId) +
                '" class="style-audit-status" role="status" aria-live="polite" hidden></div>'
              : '') +
            '</div>'
          : '') +
        assistantPromptFieldsHtml(surface, assistant, source, open) +
        '</div></section>'
      );
    })
    .join('');
}
function captureAssistantPromptSettings(settings, surface) {
  if (!settings || typeof settings !== 'object') return;
  var stored =
    settings.assistantPromptOverrides &&
    typeof settings.assistantPromptOverrides === 'object' &&
    !Array.isArray(settings.assistantPromptOverrides)
      ? copyJsonData(settings.assistantPromptOverrides)
      : {};
  assistantPromptSurfaceDefinitions(surface).forEach(function (assistant) {
    var existing =
      stored[assistant.key] && typeof stored[assistant.key] === 'object' && !Array.isArray(stored[assistant.key])
        ? copyJsonData(stored[assistant.key])
        : {};
    assistant.prompts.forEach(function (prompt) {
      var input = $(assistantPromptInputId(surface, assistant.key, prompt.key));
      if (!input) return;
      var fallback = assistantPromptDefaultText(prompt),
        value = String(input.value || '').trim();
      if (value === fallback || (!value && !prompt.clearable)) delete existing[prompt.key];
      else existing[prompt.key] = value;
    });
    if (Object.keys(existing).length) stored[assistant.key] = existing;
    else delete stored[assistant.key];
  });
  settings.assistantPromptOverrides = stored;
}
function resetAssistantPromptDefaults(assistantKey, surface) {
  var assistant = assistantPromptDefinition(assistantKey);
  if (!assistant || assistant.surface !== surface) return;
  assistant.prompts.forEach(function (prompt) {
    var input = $(assistantPromptInputId(surface, assistant.key, prompt.key));
    if (input) input.value = assistantPromptDefaultText(prompt);
  });
  promptConstraintWarningUi.render();
  scheduleAutoGrowTextareas(document);
  if (surface === 'prompt-presets' && typeof completionPresetNotifyDraftChanged === 'function')
    completionPresetNotifyDraftChanged();
  toast('已恢复「' + assistant.label + '」的默认提示词，点底部「保存」后生效', 'info');
}

async function resetMemoryPromptsDefault() {
  if (
    !(await appConfirm(
      '确定恢复默认记忆提示词？当前两段提示词会被覆盖，点底部「保存」后生效。',
      '恢复默认记忆提示词',
      '恢复'
    ))
  )
    return;
  if ($('mm-summary-prompt')) $('mm-summary-prompt').value = settingsPromptField('memorySummaryPrompt').defaultText;
  if ($('mm-inject-prompt')) $('mm-inject-prompt').value = settingsPromptField('memoryInjectPrompt').defaultText;
  promptConstraintWarningUi.render();
  scheduleAutoGrowTextareas($('memory-manager-modal'));
  syncMemoryManager();
  toast('已恢复默认记忆提示词，点底部「保存」后生效', 'info');
}
async function saveMemoryManager() {
  if (blockDuringGeneration('保存对话记忆设置')) return;
  var before = copyJsonData(D.settings),
    submitted = memoryManagerFieldValues();
  applyMemoryManagerSettings(D.settings);
  lockSaveBar('memory-manager-modal', true);
  try {
    await saveData('meta');
  } catch (error) {
    D.settings = before;
    toast('对话记忆设置保存失败，原设置已恢复：' + error.message, 'err');
    return;
  } finally {
    lockSaveBar('memory-manager-modal', false);
  }
  // Shows what was stored, unless the form moved on while the write ran: that stays unsaved.
  if (JSON.stringify(memoryManagerFieldValues()) === JSON.stringify(submitted)) fillMemoryManagerForm();
  else _memoryManagerBaseline = submitted;
  var char = getChar();
  renderMemorySession(char, char ? getActiveSession(char.id) : null);
  confirmSaveBar('memory-manager-modal', syncMemoryManager);
  syncMemoryManager();
}

function memoryOutputText(value, limit) {
  return String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(0, Number(limit) || 4000));
}
function messageIsIncomplete(msg) {
  var meta = messageActiveGenerationMeta(msg);
  return !!(msg && (msg.incomplete === true || (meta && meta.incomplete === true)));
}
function memorySourceContent(msg, options) {
  options = options || {};
  if (!msg || typeof msg !== 'object' || (msg.role !== 'user' && msg.role !== 'assistant')) return '';
  if (
    msg.excludeFromMemory === true ||
    msg.kind === 'branch-return-revert' ||
    msg.kind === 'stream-draft' ||
    msg.streamDraft === true ||
    msg.isStreamDraft === true
  )
    return '';
  if (
    msg.role === 'assistant' &&
    (options.excludeIncomplete === true || options.automatic === true) &&
    messageIsIncomplete(msg)
  )
    return '';
  if (msg.role === 'user') return typeof msg.content === 'string' ? msg.content : String(msg.content || '');
  var parts =
    typeof splitAssistantResponseText === 'function'
      ? splitAssistantResponseText(String(msg.content || ''))
      : { content: String(msg.content || '') };
  return memoryOutputText(parts.content, Infinity);
}
function memoryPromptSourceText(value, limit) {
  var text = String(value == null ? '' : value),
    cap = Math.max(256, Number(limit) || 2400);
  if (text.length <= cap) return text;
  var head = Math.max(128, Math.floor(cap * 0.7)),
    tail = Math.max(96, cap - head - 48);
  return text.slice(0, head) + '\n[内容过长，已保留开头与结尾]\n' + text.slice(-tail);
}

function currentMemorySession() {
  var char = getChar();
  return char ? getActiveSession(char.id) : null;
}
var _memorySummaryLocks = {},
  _memoryJobController = null,
  _memoryJobActive = false;
registerModalClose('memory-progress-modal', {
  busy: function () {
    return _memoryJobActive;
  },
});
function showMemoryJob(title, textValue) {
  _memoryJobActive = true;
  var modal = $('memory-progress-modal'),
    titleEl = $('memory-progress-title'),
    textEl = $('memory-progress-text'),
    cancel = $('memory-progress-cancel'),
    input = $('send_textarea');
  if (input) input.disabled = true;
  if (typeof syncBranchReturnUndoButtons === 'function') syncBranchReturnUndoButtons();
  if (titleEl) titleEl.textContent = title || '正在整理较早对话';
  if (textEl) textEl.textContent = textValue || '正在整理较早对话与摘要…';
  if (cancel) {
    cancel.disabled = false;
    cancel.textContent = '取消处理';
  }
  if (modal) openModal('memory-progress-modal');
}
function hideMemoryJob() {
  _memoryJobActive = false;
  var modal = $('memory-progress-modal'),
    input = $('send_textarea');
  if (modal) closeModal('memory-progress-modal');
  if (input) input.disabled = _generationState !== 'idle';
  if (typeof syncBranchReturnUndoButtons === 'function') syncBranchReturnUndoButtons();
}
function cancelMemoryJob() {
  if (!_memoryJobActive) return;
  var textEl = $('memory-progress-text'),
    cancel = $('memory-progress-cancel');
  if (textEl) textEl.textContent = '正在取消，已生成但尚未保存的结果会被丢弃…';
  if (cancel) {
    cancel.disabled = true;
    cancel.textContent = '正在取消';
  }
  if (_memoryJobController) _memoryJobController.abort();
}
// ===== Settings =====
function isValidApiBase(url) {
  try {
    var parsed = new URL(normalizeApiBase(url));
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !!parsed.hostname;
  } catch {
    return false;
  }
}
function setApiTestStatus(text, type) {
  var el = $('api-test-status');
  if (!el) return;
  el.textContent = text;
  el.className = 'api-test-status ' + (type || '');
}
// Status plus the provider's own wording, shared by model detection and connectivity tests.
function providerFailureText(status, message) {
  message = String(message || '').trim();
  if (!status) return message || '未知错误';
  return message && message !== 'API 错误 ' + status ? 'HTTP ' + status + ' · ' + message : 'HTTP ' + status;
}
function parseApiErrorStatus(resp, text) {
  return providerFailureText(resp.status, providerErrorText(text));
}
// Model detection and connectivity tests of one form slot ("provider" or a route key) share its
// status line, so while one runs the other's button is disabled.
var _providerModelDetections = new Map(),
  _providerConnectivityTests = new Map();
function providerProbeDetectId(slot) {
  return slot === 'provider' ? 'api-detect-btn' : 's-route-' + slot + '-detect';
}
function setProviderProbeStatus(slot, text, type) {
  if (slot === 'provider') {
    setApiTestStatus(text, type);
    return;
  }
  var el = $('s-route-' + slot + '-status');
  if (!el) return;
  el.textContent = text;
  el.className = 'model-route-status' + (type ? ' api-test-status ' + type : '');
}
function syncProviderProbeButtons() {
  document.querySelectorAll('[data-probe-slot]').forEach(function (button) {
    var slot = button.dataset.probeSlot,
      detecting = _providerModelDetections.has(providerProbeDetectId(slot)),
      testing = _providerConnectivityTests.has(slot);
    if (button.id === providerProbeDetectId(slot)) {
      button.disabled = detecting || testing;
      return;
    }
    button.disabled = detecting;
    button.textContent = testing ? '取消' : '测试';
  });
}
// Switching provider or type, or leaving the page, drops every running probe; the probes no longer
// report back, so their status lines are cleared here instead of keeping a busy message.
function cancelProviderProbes() {
  var slots = new Set();
  _providerModelDetections.forEach(function (request) {
    request.controller.abort();
    slots.add(request.slot);
  });
  _providerModelDetections.clear();
  _providerConnectivityTests.forEach(function (request, slot) {
    request.controller.abort();
    slots.add(slot);
  });
  _providerConnectivityTests.clear();
  if (typeof cancelImageSourceDetection === 'function') cancelImageSourceDetection();
  slots.forEach(function (slot) {
    setProviderProbeStatus(slot, '', '');
  });
  syncProviderProbeButtons();
}
function beginProviderModelDetection(slot) {
  var id = providerProbeDetectId(slot),
    previous = _providerModelDetections.get(id);
  if (previous) previous.controller.abort();
  var request = { id: id, slot: slot, controller: new AbortController(), settings: providerFormSettings() };
  _providerModelDetections.set(id, request);
  syncProviderProbeButtons();
  return request;
}
function providerModelDetectionLive(request) {
  return _providerModelDetections.get(request.id) === request && providerFormSettings() === request.settings;
}
var PROVIDER_DETECTION_STALE = '检测期间供应商的地址或密钥已修改，请重新检测';
// What a model detection asks: the provider's protocol, address and key.
function providerModelSource(provider) {
  return JSON.stringify([provider.protocol, normalizeApiBase(provider.apiUrl), providerActiveApiKey(provider)]);
}
// Re-rendering the form normalizes the draft into new provider objects, so a finished detection stores its
// models on whichever draft record now carries the provider's id. A provider deleted meanwhile, or now set to
// ask somewhere else, gets none, and the detection reports false.
function storeDetectedProviderModels(providerId, source, ids) {
  // Typing into the provider form changes what the provider asks before the form is captured.
  captureProviderForm();
  var provider = (providerFormSettings().providers || []).find(function (row) {
    return row.id === providerId;
  });
  if (!provider || providerModelSource(provider) !== source) return false;
  provider.models = ids;
  return true;
}
function finishProviderModelDetection(request) {
  if (_providerModelDetections.get(request.id) !== request) return;
  _providerModelDetections.delete(request.id);
  syncProviderProbeButtons();
}
async function fetchProviderModelIds(provider, controller) {
  provider = provider || {};
  if (provider.protocol === 'grok-subscription') {
    var grokResponse = await fetchGrokSubscription('/models', { signal: controller && controller.signal });
    if (!grokResponse.ok) {
      var grokError = await grokSubscriptionFailure(grokResponse);
      throw grokError;
    }
    var grokModels = await grokResponse.json(),
      grokIds = (grokModels.data || [])
        .map(function (model) {
          return String(model.id || '');
        })
        .filter(Boolean);
    if (!grokIds.length) throw new Error('Grok 未返回可用模型，请稍后重试。');
    return Array.from(new Set(grokIds)).sort();
  }
  var url = normalizeApiBase(provider.apiUrl),
    key = String(
      typeof providerActiveApiKey === 'function' ? providerActiveApiKey(provider) : provider.apiKey || ''
    ).trim();
  if (!isValidApiBase(url)) throw new Error('API 地址格式无效，需以 http:// 或 https:// 开头');
  url = providerApiBase(provider.protocol, url);
  var nativeProtocol = providerProtocolIsNative(provider.protocol);
  controller = controller || new AbortController();
  var release =
    typeof registerTransientRequestController === 'function'
      ? registerTransientRequestController(controller)
      : function () {};
  try {
    var headers = nativeProtocol
      ? nativeProviderHeaders(Object.assign({}, provider, { apiKey: key }), true)
      : { 'Accept': 'application/json' };
    var ids = [],
      cursor = '',
      seen = new Set();
    do {
      var query =
        provider.protocol === 'gemini'
          ? '?pageSize=1000' + (cursor ? '&pageToken=' + encodeURIComponent(cursor) : '')
          : provider.protocol === 'anthropic'
            ? '?limit=1000' + (cursor ? '&after_id=' + encodeURIComponent(cursor) : '')
            : '';
      if (key && !nativeProtocol) headers.Authorization = 'Bearer ' + key;
      var resp = await fetch(url + '/models' + query, {
          method: 'GET',
          headers: headers,
          signal: controller.signal,
          cache: 'no-store',
        }),
        text = await resp.text();
      if (controller.signal.aborted) {
        var aborted = new Error('已取消');
        aborted.name = 'AbortError';
        throw aborted;
      }
      if (!resp.ok) {
        var failure = new Error(parseApiErrorStatus(resp, text));
        failure.status = resp.status;
        failure.responseText = text;
        throw failure;
      }
      var json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error('接口返回的内容无法识别，请核对 API 地址和供应商类型');
      }
      var rows = Array.isArray(json)
          ? json
          : Array.isArray(json.data)
            ? json.data
            : Array.isArray(json.models)
              ? json.models
              : [],
        pageIds = rows
          // Gemini lists embedding and image models too; keep only those that can chat. Relays that
          // omit supportedGenerationMethods are left unfiltered. Checked 2026-09-25: ai.google.dev/api/models.
          .filter(function (x) {
            var methods = provider.protocol === 'gemini' && x && x.supportedGenerationMethods;
            return !Array.isArray(methods) || methods.includes('generateContent');
          })
          .map(function (x) {
            var id = typeof x === 'string' ? x : x && String(x.id || x.name || '');
            return provider.protocol === 'gemini' && id ? id.replace(/^models\//, '') : id;
          })
          .filter(Boolean);
      ids = ids.concat(pageIds);
      // Official cursors: Anthropic has_more/last_id; Gemini nextPageToken. Never follow a returned URL.
      // Checked 2026-09-25: platform.claude.com/docs/en/api/models/list and ai.google.dev/api/models.
      cursor =
        provider.protocol === 'gemini'
          ? String(json.nextPageToken || '')
          : provider.protocol === 'anthropic' && json.has_more
            ? String(json.last_id || '')
            : '';
      if (cursor && seen.has(cursor)) throw new Error('供应商返回的模型列表异常，可稍后重试或手动填写模型名');
      if (provider.protocol === 'anthropic' && json.has_more && !cursor) throw new Error('供应商返回的模型列表不完整，可稍后重试或手动填写模型名');
      if (cursor) seen.add(cursor);
    } while (cursor);
    ids = Array.from(new Set(ids)).sort();
    if (!ids.length) throw new Error('已连上接口，但未读到模型列表，请手动填写模型名');
    return ids;
  } finally {
    release();
  }
}
async function detectApiModels() {
  captureProviderForm();
  var provider = activeProviderForSettings(providerFormSettings());
  if (!provider.apiUrl) {
    setApiTestStatus('请填写 API 地址', 'err');
    return;
  }
  var request = beginProviderModelDetection('provider'),
    source = providerModelSource(provider);
  setApiTestStatus('正在检测模型…', 'busy');
  try {
    var ids = await fetchProviderModelIds(provider, request.controller);
    if (!providerModelDetectionLive(request)) return;
    if (!storeDetectedProviderModels(provider.id, source, ids)) {
      setApiTestStatus(PROVIDER_DETECTION_STALE, 'err');
      return;
    }
    showDetectedModels(ids);
    captureModelPresetForm();
    renderModelPresetForm();
    setApiTestStatus('连接有效 · 已发现 ' + ids.length + ' 个模型，请选择', 'ok');
  } catch (e) {
    if (providerModelDetectionLive(request))
      setApiTestStatus(e.name === 'AbortError' ? '检测已取消' : '检测失败：' + e.message, 'err');
  } finally {
    finishProviderModelDetection(request);
  }
}
function chooseDetectedModel(btn) {
  var id = btn && btn.dataset.model;
  if (!id) return;
  $('s-model').value = id;
  var provider = captureProviderForm();
  if (provider) provider.model = id;
  document.querySelectorAll('.api-model-option').forEach(function (x) {
    x.classList.toggle('selected', x === btn);
  });
  setApiTestStatus('已选择 ' + id + '；点底部「保存」后生效', 'ok');
}
function resetParameterSettings() {
  var shipped = defaults().settings;
  SETTINGS_PAGE_FIELDS.forEach(function (row) {
    if (!row.parameter) return;
    var input = $(row.id);
    if (!input) return;
    var fallback = settingsFieldDefault(row, shipped);
    setSettingsFieldControl(input, SETTINGS_FIELD_KINDS[row.kind].show(fallback, fallback, row, shipped));
  });
  toast('已恢复「参数」默认值，点底部「保存」后生效', 'info');
}
async function detectRouteModels(key) {
  if (blockDuringGeneration('检测模型')) return;
  captureProviderForm();
  captureModelPresetForm();
  var providerId = routeModelProviderId(key),
    provider = (providerFormSettings().providers || []).find(function (p) {
      return p.id === providerId;
    });
  if (!provider) {
    toast('没有可检测的供应商', 'info');
    return;
  }
  var request = beginProviderModelDetection(key),
    source = providerModelSource(provider);
  setProviderProbeStatus(key, '正在连接并读取模型列表…', 'busy');
  try {
    var ids = await fetchProviderModelIds(provider, request.controller);
    if (!providerModelDetectionLive(request)) return;
    if (!storeDetectedProviderModels(provider.id, source, ids)) {
      setProviderProbeStatus(key, PROVIDER_DETECTION_STALE, 'err');
      return;
    }
    renderModelPresetForm();
    setProviderProbeStatus(key, '已发现 ' + ids.length + ' 个模型，请选择模型后点底部「保存」生效', 'ok');
    toast(
      '已更新“' +
        (
          MODEL_ROUTE_DEFINITIONS.find(function (x) {
            return x.key === key;
          }) || {}
        ).label +
        '”的模型列表',
      'ok'
    );
  } catch (e) {
    if (!providerModelDetectionLive(request)) return;
    setProviderProbeStatus(key, e.name === 'AbortError' ? '检测已取消' : '检测失败：' + e.message, 'err');
  } finally {
    finishProviderModelDetection(request);
  }
}
// Sends one short non-streaming request from the unsaved form; clicking again while it runs cancels it.
async function runProviderConnectivityTest(slot, route) {
  var running = _providerConnectivityTests.get(slot);
  if (running) {
    running.controller.abort();
    return;
  }
  if (!isValidApiBase(route.apiUrl)) {
    setProviderProbeStatus(slot, '请填写有效的 API 地址', 'err');
    return;
  }
  if (!route.model) {
    setProviderProbeStatus(slot, '请先填写模型', 'err');
    return;
  }
  var request = { controller: new AbortController(), settings: providerFormSettings() },
    live = function () {
      return _providerConnectivityTests.get(slot) === request && providerFormSettings() === request.settings;
    };
  _providerConnectivityTests.set(slot, request);
  syncProviderProbeButtons();
  setProviderProbeStatus(slot, '正在测试 ' + route.model + '…', 'busy');
  try {
    var result = await testProviderConnectivity(route, { signal: request.controller.signal });
    if (live()) setProviderProbeStatus(slot, '连通正常，' + result.seconds.toFixed(1) + ' 秒', 'ok');
  } catch (e) {
    if (!live()) return;
    if (request.controller.signal.aborted) {
      setProviderProbeStatus(slot, '测试已取消', 'err');
      return;
    }
    var text = providerFailureText(e.status, e.message);
    setProviderProbeStatus(slot, '测试失败：' + (text.length > 300 ? text.slice(0, 300) + '…' : text), 'err');
  } finally {
    if (_providerConnectivityTests.get(slot) === request) _providerConnectivityTests.delete(slot);
    syncProviderProbeButtons();
  }
}
// A route "inherit" effort follows the global thinking select as currently filled in.
function providerConnectivityRoute(provider, model, reasoningEffort, requestOptions) {
  var globalEffort = $('s-reasoning-effort');
  return {
    protocol: provider.protocol,
    apiUrl: normalizeApiBase(provider.apiUrl),
    apiKey: providerActiveApiKey(provider),
    model: String(model || provider.model || '').trim(),
    reasoningEffort: reasoningEffort === 'inherit' ? (globalEffort && globalEffort.value) || 'auto' : reasoningEffort,
    requestOptions: requestOptions || null,
  };
}
function testProviderFormConnectivity() {
  var provider = captureProviderForm();
  if (provider) runProviderConnectivityTest('provider', providerConnectivityRoute(provider, provider.model, 'inherit'));
}
// A route without a thinking select stores no effort; its requests inherit the global thinking setting
// under the fixed request options its definition records, read here through the same modelRouteRequestOptions.
function testRouteConnectivity(key) {
  captureProviderForm();
  captureModelPresetForm();
  var providerId = routeModelProviderId(key),
    provider = (providerFormSettings().providers || []).find(function (p) {
      return p.id === providerId;
    }),
    def =
      MODEL_ROUTE_DEFINITIONS.find(function (x) {
        return x.key === key;
      }) || {},
    model = $('s-route-' + key + '-model'),
    thinking = $('s-route-' + key + '-thinking');
  if (!provider) {
    setProviderProbeStatus(key, '没有可测试的供应商', 'err');
    return;
  }
  runProviderConnectivityTest(
    key,
    providerConnectivityRoute(
      provider,
      model && model.value,
      def.thinkingConfigurable ? normalizeRouteReasoningEffort(thinking && thinking.value) : 'inherit',
      modelRouteRequestOptions(key)
    )
  );
}
// 设置页中不属于连接草稿、由保存统一采集的字段。切换目的地时整页表单保留；回到本页时，
// 用户没改过的字段换成离开期间别处保存的新值，改过的字段保留用户输入。
// 行序即首次保存写入新键的顺序。每行的默认值只取 defaults().settings[key]（defaults() 没有的键用 fallback 写明），
// 渲染、保存与恢复默认都经所属 kind：show 把存储值变成控件值，read 把控件变成存储值，返回 undefined 表示输入无效。
var SETTINGS_PAGE_FIELDS = [
  { id: 's-embedding-enabled', key: 'embeddingEnabled', kind: 'switch' },
  { id: 's-vector-chats-enabled', key: 'vectorChatsEnabled', kind: 'switch' },
  { id: 's-vector-worldbook-enabled', kind: 'worldBookVector' },
  { id: 's-embedding-api-url', key: 'embeddingApiUrl', kind: 'url' },
  { id: 's-embedding-api-key', key: 'embeddingApiKey', kind: 'text' },
  // Shown as stored: a blank model leaves vector retrieval unconfigured, and the control says so.
  { id: 's-embedding-model', key: 'embeddingModel', kind: 'text' },
  { id: 's-embedding-dimensions', key: 'embeddingDimensions', kind: 'dimensions' },
  { id: 's-max-context', key: 'maxContextTokens', kind: 'contextTokens', parameter: true },
  { id: 's-max-tokens', key: 'maxTokens', kind: 'replyTokens', parameter: true },
  { id: 's-style-audit-max-tokens', key: 'styleAuditMaxTokens', kind: 'taskTokens', parameter: true },
  { id: 's-temperature', key: 'temperature', kind: 'sampling', parameter: true },
  { id: 's-top-p', key: 'top_p', kind: 'sampling', parameter: true },
  { id: 's-frequency-penalty', key: 'frequency_penalty', kind: 'sampling', parameter: true },
  { id: 's-presence-penalty', key: 'presence_penalty', kind: 'sampling', parameter: true },
  { id: 's-show-thinking', key: 'showThinking', kind: 'flag' },
  { id: 's-stream-output', key: 'streamOutput', kind: 'switch' },
  { id: 's-reply-notice', key: 'replyNotice', kind: 'replyNotice' },
  // Data that never saved this page has no key, and the runtime reads that as off.
  { id: 's-auto-continue-truncation', key: 'autoContinueOnTruncation', kind: 'switch', fallback: false },
  { id: 's-reasoning-effort', key: 'reasoningEffort', kind: 'choice' },
  { id: 's-inner-os', key: 'innerOS', kind: 'flag' },
  { id: 's-theme-mode', key: 'themeMode', kind: 'choice' },
  { id: 's-message-style', key: 'messageStyle', kind: 'choice', choices: ['bubble', 'immersive'] },
  { id: 's-immersive-blur', key: 'immersiveBackgroundBlur', kind: 'blur' },
  { id: 's-sound-volume', key: 'soundVolume', kind: 'volume' },
  { id: 's-worldbook-localization-batch-size', key: 'worldBookLocalizationBatchSize', kind: 'batchSize' },
  { id: 's-translation-prompt', key: 'translationPrompt', kind: 'prompt' },
  { id: 's-greeting-overview-prompt', key: 'greetingOverviewPrompt', kind: 'prompt' },
  { id: 's-card-localization-prompt', key: 'cardLocalizationPrompt', kind: 'prompt' },
  { id: 's-worldbook-localization-prompt', key: 'worldBookLocalizationPrompt', kind: 'prompt' },
  { id: 's-creator-notes-translation-prompt', key: 'creatorNotesTranslationPrompt', kind: 'prompt' },
];
function settingsCheckedValue(input) {
  return input.checked;
}
function settingsTextValue(value) {
  return String(value || '');
}
function settingsLimitText(value) {
  return Number(value) ? String(value) : '';
}
function settingsTaskTokenRange() {
  return [0, TASK_MAX_TOKENS_MAX];
}
// echo: the stored value is written back into the control once it is read ('read') or once the page passed
// validation ('saved'). range: the control's min and max. invalid: the message for input read rejects.
var SETTINGS_FIELD_KINDS = {
  // A stored boolean shows as stored; anything else shows the default.
  switch: {
    show: function (value, fallback) {
      return typeof value === 'boolean' ? value : fallback;
    },
    read: settingsCheckedValue,
  },
  // Shown the way the runtime reads it: any truthy value is on.
  flag: {
    show: function (value) {
      return !!value;
    },
    read: settingsCheckedValue,
  },
  // Off because Android refuses the app is not the user's choice, so it is not stored as one.
  replyNotice: {
    show: function (value) {
      return replyNoticeShown(value);
    },
    read: function (input) {
      return replyNoticeChosen(input);
    },
  },
  worldBookVector: {
    show: function () {
      return worldBookSettings().vectorEnabled;
    },
    read: settingsCheckedValue,
  },
  text: {
    show: settingsTextValue,
    read: function (input) {
      return input.value.trim();
    },
  },
  url: {
    invalid: '嵌入 API 地址需以 http:// 或 https:// 开头',
    show: settingsTextValue,
    read: function (input) {
      var url = normalizeApiBase(input.value);
      return String(input.value || '').trim() && !isValidApiBase(url) ? undefined : url;
    },
  },
  dimensions: {
    invalid: '向量维度请填写正整数，或留空使用模型默认值',
    show: function (value) {
      return Number(value) > 0 ? String(value) : '';
    },
    read: function (input, fallback) {
      var text = String(input.value || '').trim(),
        value = Number(text);
      if (!text) return fallback;
      return Number.isInteger(value) && value > 0 ? value : undefined;
    },
  },
  // Token limits show blank at 0: the field's placeholder says what no limit means there.
  contextTokens: {
    echo: 'saved',
    show: settingsLimitText,
    read: function (input, fallback) {
      return Math.max(0, Math.floor(Number(input.value)) || fallback);
    },
  },
  // Number() keeps a typed 1e5 as 100000 (parseInt read it as 1).
  replyTokens: {
    echo: 'saved',
    range: settingsTaskTokenRange,
    show: settingsLimitText,
    read: function (input) {
      return clampReplyMaxTokens(Number(input.value));
    },
  },
  // 0 或留空为不限。
  taskTokens: {
    echo: 'read',
    range: settingsTaskTokenRange,
    show: function (value) {
      return normalizeTaskMaxTokens(value) || '';
    },
    read: function (input, fallback) {
      return normalizeTaskMaxTokens(input.value, fallback);
    },
  },
  // Blank is not sent; top_p 0 is stored as typed but shows blank, since it is not sent either.
  sampling: {
    invalid: '采样参数超出允许范围，请检查后再保存',
    range: function (row) {
      return OPTIONAL_SAMPLING_PARAMETER_RANGES[row.key];
    },
    show: function (value, fallback, row) {
      var settings = {};
      settings[row.key] = value;
      var number = optionalSamplingValue(settings, row.key);
      return number === null ? '' : number;
    },
    read: function (input, fallback, row) {
      var text = String(input.value || '').trim(),
        value = Number(text),
        range = OPTIONAL_SAMPLING_PARAMETER_RANGES[row.key];
      if (!text) return fallback;
      return Number.isFinite(value) && value >= range[0] && value <= range[1] ? value : undefined;
    },
  },
  choice: {
    show: function (value, fallback, row) {
      if (row.choices) return row.choices.indexOf(value) >= 0 ? value : fallback;
      return value || fallback;
    },
    read: function (input) {
      return input.value;
    },
  },
  blur: {
    show: function (value) {
      return String(normalizeImmersiveBackgroundBlur(value));
    },
    read: function (input) {
      return normalizeImmersiveBackgroundBlur(input.value);
    },
  },
  volume: {
    show: function (value) {
      return String(normalizeSoundVolume(value));
    },
    read: function (input) {
      return normalizeSoundVolume(input.value);
    },
  },
  batchSize: {
    range: function () {
      return [WORLD_BOOK_LOCALIZATION_BATCH_SIZE.min, WORLD_BOOK_LOCALIZATION_BATCH_SIZE.max];
    },
    show: normalizeWorldBookLocalizationBatchSize,
    read: function (input) {
      return normalizeWorldBookLocalizationBatchSize(input.value);
    },
  },
  // Prompt defaults come from their protected definitions; storing one drops a value equal to the default.
  prompt: {
    show: function (value, fallback, row, settings) {
      return settingsPromptText(row.key, settings);
    },
  },
};
function settingsFieldDefault(row, shipped) {
  return Object.prototype.hasOwnProperty.call(row, 'fallback') ? row.fallback : shipped[row.key];
}
function setSettingsFieldControl(input, value) {
  if (input.type === 'checkbox') input.checked = !!value;
  else input.value = value;
}
// Shows the stored settings in every registered control.
function renderSettingsPageFields(settings) {
  var shipped = defaults().settings;
  SETTINGS_PAGE_FIELDS.forEach(function (row) {
    var input = $(row.id),
      kind = SETTINGS_FIELD_KINDS[row.kind];
    if (!input) return;
    if (kind.range) {
      var range = kind.range(row);
      input.min = String(range[0]);
      input.max = String(range[1]);
    }
    setSettingsFieldControl(
      input,
      kind.show(row.key ? settings[row.key] : undefined, settingsFieldDefault(row, shipped), row, settings)
    );
  });
}
// The stored value of every registered settings field the page shows, prompts and the world book switch aside.
// Rows whose input is invalid are listed in `invalid`; `echo()` shows the stored value in the rows that echo once saved.
function readSettingsPageFields() {
  var shipped = defaults().settings,
    values = {},
    invalid = [];
  SETTINGS_PAGE_FIELDS.forEach(function (row) {
    if (!row.key || row.kind === 'prompt') return;
    var input = $(row.id);
    if (!input) return;
    var kind = SETTINGS_FIELD_KINDS[row.kind],
      value = kind.read(input, settingsFieldDefault(row, shipped), row);
    if (value === undefined) invalid.push(row);
    else {
      values[row.key] = value;
      if (kind.echo === 'read') input.value = kind.show(value);
    }
  });
  return {
    values: values,
    invalid: invalid,
    echo: function () {
      SETTINGS_PAGE_FIELDS.forEach(function (row) {
        var kind = SETTINGS_FIELD_KINDS[row.kind];
        if (kind.echo === 'saved' && $(row.id)) $(row.id).value = kind.show(values[row.key]);
      });
    },
  };
}
// 生图分区的出图提示词输入框由分组定义渲染，按同一规则保留未保存的修改。
function settingsPageFieldIds() {
  var ids = SETTINGS_PAGE_FIELDS.map(function (row) {
    return row.id;
  });
  assistantPromptSurfaceDefinitions('image-generation').forEach(function (assistant) {
    assistant.prompts.forEach(function (prompt) {
      ids.push(assistantPromptInputId('image-generation', assistant.key, prompt.key));
    });
  });
  return ids;
}
// The shipped text of a prompt field; null for any other field.
var MEMORY_PROMPT_FIELDS = { 'mm-summary-prompt': 'memorySummaryPrompt', 'mm-inject-prompt': 'memoryInjectPrompt' };
function promptFieldDefault(id) {
  var row = SETTINGS_PAGE_FIELDS.find(function (item) {
      return item.id === id && item.kind === 'prompt';
    }),
    key = row ? row.key : MEMORY_PROMPT_FIELDS[id];
  if (key) return settingsPromptField(key).defaultText;
  var text = null;
  ['image-generation', 'prompt-presets', 'wheel-manager'].forEach(function (surface) {
    assistantPromptSurfaceDefinitions(surface).forEach(function (assistant) {
      assistant.prompts.forEach(function (prompt) {
        if (assistantPromptInputId(surface, assistant.key, prompt.key) === id)
          text = assistantPromptDefaultText(prompt);
      });
    });
  });
  return text;
}
var _settingsPageFieldBaseline = {};
function settingsPageFieldValues() {
  var values = {};
  settingsPageFieldIds().forEach(function (id) {
    var input = $(id);
    if (!input) return;
    if (id === 's-reply-notice') values[id] = replyNoticeChosen(input);
    else values[id] = input.type === 'checkbox' ? input.checked : input.value;
  });
  return values;
}
// Closing the settings page outright drops its draft; turning to another page keeps it.
registerModalClose('settings-modal', {
  onClose: function () {
    discardProviderDraft();
  },
});
function loadSettingsForm() {
  ensureProviderSettings(D.settings);
  beginProviderDraft();
  loadGlobalSpeechEditor();
  renderSettingsForm();
  _settingsPageFieldBaseline = settingsPageFieldValues();
  _settingsSpeechBaseline = globalSpeechFormState();
  promptConstraintWarningUi.bind();
}
function refreshSettingsForm() {
  var current = settingsPageFieldValues(),
    edited = {};
  Object.keys(current).forEach(function (id) {
    if (current[id] !== _settingsPageFieldBaseline[id]) edited[id] = current[id];
  });
  refreshProviderDraft();
  renderSettingsForm();
  _settingsPageFieldBaseline = settingsPageFieldValues();
  Object.keys(edited).forEach(function (id) {
    if (id === 's-reply-notice') chooseReplyNotice($(id), edited[id]);
    else if ($(id).type === 'checkbox') $(id).checked = edited[id];
    else $(id).value = edited[id];
  });
  promptConstraintWarningUi.render();
}
function renderSettingsForm() {
  const s = D.settings;
  renderProviderEditor();
  renderModelPresetForm();
  if (typeof renderImageSourceEditor === 'function') renderImageSourceEditor();
  renderAssistantPromptSettings('image-assistant-prompts', 'image-generation', s);
  renderSettingsPageFields(s);
  if (typeof renderVectorRetrievalStatus === 'function') renderVectorRetrievalStatus();
  if (typeof renderRegexScriptManager === 'function') renderRegexScriptManager();
  if (typeof renderRegexPresetManager === 'function') renderRegexPresetManager();
  if (typeof stscriptPromptFeatureRenderUi === 'function') stscriptPromptFeatureRenderUi();
}
async function saveSettings() {
  if (blockDuringGeneration('保存设置')) return;
  var speechDraft;
  try {
    speechDraft = globalSpeechSettingsDraft();
  } catch (error) {
    toast(error.message, 'err');
    var speed = $('speech-global-field-speed').validity;
    if (speed.rangeUnderflow || speed.rangeOverflow) revealSettingsField('speech-global-field-speed');
    else openSettingsSection('speech', true);
    return;
  }
  const beforeSettings = copyJsonData(D.settings);
  const beforeWorldBook = copyJsonData(D.worldBook);
  captureProviderForm();
  captureModelPresetForm();
  if (typeof captureImageSourceForm === 'function') captureImageSourceForm();
  var apiUrl = activeProviderForSettings(providerFormSettings()).apiUrl,
    replyLimitInput = Number($('s-max-tokens').value),
    fields = readSettingsPageFields(),
    invalidUrl = fields.invalid.find(function (row) {
      return row.kind === 'url';
    });
  var vectorWorldbookEnabled = $('s-vector-worldbook-enabled')
      ? $('s-vector-worldbook-enabled').checked
      : D.worldBook.vector_enabled !== false,
    vectorWorldbookChanged = D.worldBook.vector_enabled !== vectorWorldbookEnabled;
  // 模型可留空保存，先填 Key 再检测选择；未选模型时由发送入口拦下并提示。
  if (!isValidApiBase(apiUrl)) {
    toast('API 地址必须是有效的 http:// 或 https:// 地址', 'err');
    revealSettingsField('s-api-url');
    return;
  }
  if (invalidUrl) {
    toast(SETTINGS_FIELD_KINDS[invalidUrl.kind].invalid, 'err');
    revealSettingsField(invalidUrl.id);
    return;
  }
  var invalidImageSource = (providerFormSettings().imageSources || []).find(function (source) {
    return source.type === 'openai' && source.apiUrl && !isValidApiBase(source.apiUrl);
  });
  if (invalidImageSource) {
    toast('图片来源「' + invalidImageSource.name + '」的接口地址需以 http:// 或 https:// 开头', 'err');
    openSettingsSection('image', true);
    return;
  }
  var invalidField = fields.invalid[0];
  if (invalidField) {
    toast(SETTINGS_FIELD_KINDS[invalidField.kind].invalid, 'err');
    revealSettingsField(invalidField.id);
    return;
  }
  fields.echo();
  D.settings = Object.assign({}, D.settings, { speech: speechDraft }, fields.values);
  SETTINGS_PAGE_FIELDS.forEach(function (row) {
    if (row.kind !== 'prompt') return;
    var input = $(row.id);
    if (input) storeSettingsPrompt(D.settings, row.key, input.value);
  });
  captureAssistantPromptSettings(D.settings, 'image-generation');
  if ($('s-vector-worldbook-enabled')) D.worldBook.vector_enabled = vectorWorldbookEnabled;
  commitProviderDraft(D.settings);
  ensureProviderSettings(D.settings);
  // What is typed while the write runs is not part of it, so the baseline is the form as submitted.
  var submitted = settingsPageFieldValues(),
    submittedSpeech = globalSpeechFormState(),
    submittedDraft = capturedProviderDraft(),
    fieldBaseline = _settingsPageFieldBaseline;
  lockSaveBar('settings-modal', true);
  try {
    await saveData(vectorWorldbookChanged ? ['meta', 'worldbook'] : 'meta');
  } catch (error) {
    // Login/logout and token rotation are immediate account actions, outside the provider form draft.
    var currentGrokAuth = D.settings.grokSubscriptionAuth;
    D.settings = beforeSettings;
    if (currentGrokAuth) D.settings.grokSubscriptionAuth = currentGrokAuth;
    else delete D.settings.grokSubscriptionAuth;
    D.worldBook = beforeWorldBook;
    _settingsPageFieldBaseline = fieldBaseline;
    rebaseProviderDraft();
    syncSettingsPage();
    toast('设置保存失败，原设置已恢复：' + error.message, 'err');
    return;
  } finally {
    lockSaveBar('settings-modal', false);
  }
  settleProviderDraft(submittedDraft);
  _settingsPageFieldBaseline = submitted;
  _settingsSpeechBaseline = submittedSpeech;
  confirmSaveBar('settings-modal', syncSettingsPage);
  syncSettingsPage();
  if (typeof stscriptPromptFeatureRenderUi === 'function') stscriptPromptFeatureRenderUi();
  if (D.settings.styleAuditEnabled !== true && typeof clearStyleAuditStates === 'function') clearStyleAuditStates();
  if (typeof renderVectorRetrievalStatus === 'function') renderVectorRetrievalStatus();
  applyConfiguredTheme();
  if (typeof applyMessageStyle === 'function') applyMessageStyle();
  syncKeyboardViewport();
  updateTokensBar(getChar());
  if (replyLimitInput < 0 || replyLimitInput > TASK_MAX_TOKENS_MAX)
    toast('回复长度上限只能填 0—' + TASK_MAX_TOKENS_MAX + '，已按 ' + D.settings.maxTokens + ' 保存', 'info');
}
function resetTranslationPrompts() {
  SETTINGS_PAGE_FIELDS.forEach(function (row) {
    if (row.kind !== 'prompt') return;
    var input = $(row.id);
    if (input) input.value = settingsPromptField(row.key).defaultText;
  });
  promptConstraintWarningUi.render();
  toast('已恢复默认翻译提示词，点底部「保存」后生效', 'info');
}
