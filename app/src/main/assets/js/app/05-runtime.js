// A route with followsChat is the chat route, connection profile included, until something is set for it.
// A route with thinkingConfigurable false stores no effort: its thinking-relevant request options
// (structured JSON, or thinking off) are fixed here as requestOptions, the single source that both its
// real requests and the settings page's connectivity test read through modelRouteRequestOptions.
const MODEL_ROUTE_DEFINITIONS = [
  {
    key: 'translation',
    label: '消息与作者注记翻译',
    translation: true,
    thinkingConfigurable: true,
  },
  {
    key: 'greetingOverview',
    label: '开场白中文概览',
    translation: true,
    thinkingConfigurable: true,
  },
  {
    key: 'importLocalization',
    label: '角色卡与世界书名称汉化',
    translation: true,
    thinkingConfigurable: false,
    requestOptions: { structured: true },
  },
  {
    key: 'wheelScheme',
    label: '转盘方案人物志',
    translation: false,
    thinkingConfigurable: true,
  },
  {
    key: 'memorySummary',
    label: '长记忆整理',
    translation: false,
    thinkingConfigurable: false,
    requestOptions: { structured: true },
  },
  {
    key: 'styleAudit',
    label: '回复文风检查',
    translation: false,
    thinkingConfigurable: false,
    requestOptions: { disableThinking: true },
  },
  { key: 'impersonate', label: '代替用户回复', translation: false, thinkingConfigurable: true, followsChat: true },
  { key: 'imagePrompt', label: '出图提示词', translation: false, thinkingConfigurable: true },
  { key: 'risuAux', label: 'Risu 辅助模型', translation: false, thinkingConfigurable: true, followsChat: true },
];
// The fixed request options a route's definition records, as a fresh copy callers may extend.
function modelRouteRequestOptions(key) {
  var def = MODEL_ROUTE_DEFINITIONS.find(function (x) {
    return x.key === key;
  });
  return Object.assign({}, (def && def.requestOptions) || {});
}
const TASK_MAX_TOKENS_MAX = 393216;
// 0 表示不限：请求不发送 max_tokens，由供应商决定，与 settings.maxTokens 同义。
const TASK_MAX_TOKEN_DEFAULTS = { styleAuditMaxTokens: 0, wheelSchemeMaxTokens: 0 };
function normalizeTaskMaxTokens(value, defaultValue) {
  var number = Number(value),
    minimum = defaultValue === 0 ? 0 : 1;
  return Number.isFinite(number) && Number.isInteger(number) && number >= minimum && number <= TASK_MAX_TOKENS_MAX
    ? number
    : defaultValue;
}
// settings.maxTokens 与请求的 max_tokens：0 为不限。按数值解析（手填的 1e5 是十万，不是 1），
// 小数取整，越界夹到 [0, TASK_MAX_TOKENS_MAX]。
function clampReplyMaxTokens(value) {
  var number = Math.floor(Number(value));
  return Number.isFinite(number) ? Math.max(0, Math.min(TASK_MAX_TOKENS_MAX, number)) : 0;
}
function ensureTaskMaxTokens(settings) {
  if (!settings || typeof settings !== 'object') return false;
  var changed = false;
  Object.keys(TASK_MAX_TOKEN_DEFAULTS).forEach(function (key) {
    var normalized = normalizeTaskMaxTokens(settings[key], TASK_MAX_TOKEN_DEFAULTS[key]);
    if (settings[key] !== normalized) {
      settings[key] = normalized;
      changed = true;
    }
  });
  return changed;
}
// 世界书汉化每批条数：10–120，缺省或无效为 80。
const WORLD_BOOK_LOCALIZATION_BATCH_SIZE = { min: 10, max: 120, fallback: 80 };
function normalizeWorldBookLocalizationBatchSize(value) {
  var range = WORLD_BOOK_LOCALIZATION_BATCH_SIZE;
  return Math.max(range.min, Math.min(range.max, parseInt(value) || range.fallback));
}
function taskMaxTokens(key) {
  var defaultValue = Object.prototype.hasOwnProperty.call(TASK_MAX_TOKEN_DEFAULTS, key)
    ? TASK_MAX_TOKEN_DEFAULTS[key]
    : 0;
  return normalizeTaskMaxTokens(D && D.settings && D.settings[key], defaultValue);
}
// Every stored API address: trimmed, without trailing slashes.
function normalizeApiBase(url) {
  return String(url || '')
    .trim()
    .replace(/[/]+$/, '');
}
function normalizePromptPostProcessing(value) {
  var mode = String(value || 'none')
    .trim()
    .toLowerCase();
  return ['none', 'merge', 'semi', 'strict', 'single'].includes(mode) ? mode : 'none';
}
function makeDefaultProvider() {
  return {
    id: 'provider_default',
    name: '默认供应商',
    protocol: 'openai',
    apiUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    apiKeys: [],
    activeApiKeyId: '',
    model: '',
    models: [],
    promptPostProcessing: 'none',
    enabled: true,
  };
}
function normalizeProviderApiKeys(provider) {
  provider = provider || {};
  var seen = new Set(),
    rows = (Array.isArray(provider.apiKeys) ? provider.apiKeys : [])
      .map(function (value, index) {
        var row = value && typeof value === 'object' && !Array.isArray(value) ? Object.assign({}, value) : {},
          id = String(row.id || 'key_' + index + '_' + uid()).trim();
        if (!id || seen.has(id)) id = 'key_' + index + '_' + uid();
        seen.add(id);
        return Object.assign(row, {
          id: id,
          label: String(row.label || '密钥 ' + (index + 1)).trim() || '密钥 ' + (index + 1),
          value: String(row.value || ''),
        });
      })
      .filter(function (row) {
        return !!row.id;
      });
  var legacy = String(provider.apiKey || ''),
    activeId = String(provider.activeApiKeyId || '');
  if (!rows.length && legacy) {
    activeId = 'key_' + uid();
    rows.push({ id: activeId, label: '默认密钥', value: legacy });
  }
  if (
    !activeId ||
    !rows.some(function (row) {
      return row.id === activeId;
    })
  )
    activeId = rows.length ? rows[0].id : '';
  provider.apiKeys = rows;
  provider.activeApiKeyId = activeId;
  provider.apiKey = activeId
    ? String(
        (
          rows.find(function (row) {
            return row.id === activeId;
          }) || {}
        ).value || ''
      )
    : legacy;
  return provider;
}
function providerActiveApiKey(provider) {
  normalizeProviderApiKeys(provider);
  var row = (provider.apiKeys || []).find(function (item) {
    return item.id === provider.activeApiKeyId;
  });
  return row ? String(row.value || '') : String(provider.apiKey || '');
}
function setProviderActiveApiKeyValue(provider, value) {
  normalizeProviderApiKeys(provider);
  value = String(value || '');
  var row = (provider.apiKeys || []).find(function (item) {
    return item.id === provider.activeApiKeyId;
  });
  if (!row && value) {
    row = { id: 'key_' + uid(), label: '默认密钥', value: '' };
    provider.apiKeys.push(row);
    provider.activeApiKeyId = row.id;
  }
  if (row) row.value = value;
  provider.apiKey = value;
  return value;
}
function normalizeProviderRecord(value, index) {
  var p = Object.assign({}, value || {}),
    id = String(p.id || 'provider_' + index + '_' + uid()).trim();
  p.id = id || 'provider_' + index + '_' + uid();
  p.name = String(p.name || '供应商 ' + (index + 1)).trim() || '供应商 ' + (index + 1);
  var protocol = normalizeProviderProtocol(p.protocol);
  p.apiUrl = providerProtocolFixedApiUrl(protocol) || normalizeApiBase(p.apiUrl);
  p.protocol = protocol;
  p.apiKey = String(p.apiKey || '');
  normalizeProviderApiKeys(p);
  p.model = String(p.model || '').trim();
  p.models = Array.from(
    new Set(
      (Array.isArray(p.models) ? p.models : [])
        .map(function (x) {
          return String(typeof x === 'string' ? x : (x && x.id) || (x && x.name) || '').trim();
        })
        .filter(Boolean)
    )
  ).slice(0, 500);
  p.promptPostProcessing = normalizePromptPostProcessing(p.promptPostProcessing);
  if (Object.prototype.hasOwnProperty.call(p, 'contextInToolDescription'))
    p.contextInToolDescription = providerSupportsToolAntiFilter(p.protocol) && p.contextInToolDescription === true;
  if (Object.prototype.hasOwnProperty.call(p, 'toolOutputChannel'))
    p.toolOutputChannel = providerSupportsToolAntiFilter(p.protocol) && p.toolOutputChannel === true;
  delete p.capabilities;
  delete p.capabilityCache;
  p.enabled = p.enabled !== false;
  return p;
}
// 图片来源：Grok 订阅复用本机 Grok 登录；自定义来源按 format 选择 OpenAI Images 或 Gemini generateContent。
// promptMode 决定写出图提示词的方式，缺省或非法一律 summary（直接总结）；未知字段保留。
const IMAGE_SOURCE_TYPES = ['grok-subscription', 'openai'];
const IMAGE_PROMPT_MODES = ['summary', 'desensitize'];
function normalizeImageSourceRecord(source, index) {
  function text(value) {
    return String(value || '').trim();
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  var row = Object.assign({}, source),
    count = Math.floor(Number(row.n));
  row.id = text(row.id) || 'image_source_' + uid();
  row.type = IMAGE_SOURCE_TYPES.includes(row.type) ? row.type : 'openai';
  if (row.type === 'openai' && row.format != null) row.format = row.format === 'gemini' ? 'gemini' : 'openai';
  row.name = text(row.name) || (row.type === 'grok-subscription' ? 'Grok 订阅' : '图片来源 ' + (index + 1));
  if (row.type === 'grok-subscription') {
    row.apiUrl = providerProtocolFixedApiUrl('grok-subscription');
    delete row.apiKey;
  } else {
    row.apiUrl = normalizeApiBase(row.apiUrl);
    row.apiKey = text(row.apiKey);
  }
  row.model = text(row.model);
  row.models = Array.from(new Set((Array.isArray(row.models) ? row.models : []).map(text).filter(Boolean)));
  row.aspectRatio = text(row.aspectRatio);
  row.size = text(row.size);
  row.n = count >= 1 && count <= 4 ? count : 1;
  row.promptMode = IMAGE_PROMPT_MODES.includes(row.promptMode) ? row.promptMode : 'summary';
  return row;
}
function ensureImageSourceSettings(settings) {
  if (!settings || typeof settings !== 'object') return false;
  var before = JSON.stringify([settings.imageSources, settings.activeImageSourceId]);
  settings.imageSources = (Array.isArray(settings.imageSources) ? settings.imageSources : [])
    .map(normalizeImageSourceRecord)
    .filter(Boolean);
  if (
    !settings.imageSources.some(function (row) {
      return row.id === settings.activeImageSourceId;
    })
  )
    settings.activeImageSourceId = settings.imageSources.length ? settings.imageSources[0].id : '';
  return JSON.stringify([settings.imageSources, settings.activeImageSourceId]) !== before;
}
// Settings fields older versions wrote; loading drops them.
const RETIRED_SETTINGS_KEYS = [
  'apiUrl',
  'apiKey',
  'model',
  'providerSchemaVersion',
  'taskOutputTokenLimits',
  'dataMigrationVersion',
  'vc99AuthorNoteCleared',
  'vc102PromptDefaultsMigrated',
  'vc102SessionMemoryMigrated',
  'vc104MainPromptMigrated',
  'vc111TranslationPromptMigrated',
  'vc114EnsemblePromptMigrated',
  'vc115PromptDefaultsMigrated',
  'vc116ChubPromptThemeMigrated',
  'vc118ChatMediaBoundaryMigrated',
  'vc119ProviderRoutingMigrated',
  'vc120AuxiliaryResponseMigrated',
  'vc122MemoryMediaRoutingMigrated',
  'vc125PromptPresetsMigrated',
  'vc126ImeSelectImportMigrated',
  'vc200BranchSummaryPromoted',
  'vc200MemoryFrequencyMigrated',
  'vc200RollingHistoryMigrated',
  'vc211DefaultPromptsSwapMigrated',
  'vc211PerRouteThinkingMigrated',
  'vc244DefaultPromptsMigrated',
  'tavilyApiKey',
  'firecrawlApiKey',
  'assistantResearchQueryMaxTokens',
  'assistantTaskMaxTokens',
];
// Settings that must hold a value of their type; anything else takes the default.
const TYPED_SETTINGS_DEFAULTS = [
  { key: 'styleAuditEnabled', type: 'boolean', value: false },
  { key: 'embeddingEnabled', type: 'boolean', value: false },
  { key: 'vectorChatsEnabled', type: 'boolean', value: true },
  { key: 'regexPresets', type: 'array' },
  { key: 'activeRegexPresetId', type: 'string', value: '' },
];
// Resets each typed setting that has the wrong type to its default.
function repairTypedSettingFields(settings) {
  var changed = false;
  TYPED_SETTINGS_DEFAULTS.forEach(function (field) {
    var value = settings[field.key];
    if (field.type === 'array' ? Array.isArray(value) : typeof value === field.type) return;
    settings[field.key] = field.type === 'array' ? [] : field.value;
    changed = true;
  });
  return changed;
}
// Every embedding field is normalized before any is written back.
function repairEmbeddingSettingFields(settings) {
  var normalized = {
      embeddingApiUrl: normalizeApiBase(settings.embeddingApiUrl),
      embeddingApiKey: String(settings.embeddingApiKey || ''),
      embeddingModel: String(settings.embeddingModel || '').trim(),
      embeddingDimensions: Number(settings.embeddingDimensions),
    },
    changed = false;
  if (!Number.isInteger(normalized.embeddingDimensions) || normalized.embeddingDimensions <= 0)
    normalized.embeddingDimensions = 0;
  Object.keys(normalized).forEach(function (key) {
    if (settings[key] === normalized[key]) return;
    settings[key] = normalized[key];
    changed = true;
  });
  return changed;
}
function ensureProviderSettings(settings) {
  // Providers: at least one, each normalized, and an enabled one active.
  function ensureProviders() {
    var changed = false;
    if (!Array.isArray(settings.providers) || !settings.providers.length) {
      settings.providers = [makeDefaultProvider()];
      changed = true;
    }
    var providersBeforeNormalization = JSON.stringify(settings.providers);
    if (
      settings.providers.some(function (provider) {
        return (
          provider &&
          typeof provider === 'object' &&
          (Object.prototype.hasOwnProperty.call(provider, 'capabilities') ||
            Object.prototype.hasOwnProperty.call(provider, 'capabilityCache'))
        );
      })
    )
      changed = true;
    if (
      settings.providers.some(function (provider) {
        return (
          !provider || normalizePromptPostProcessing(provider.promptPostProcessing) !== provider.promptPostProcessing
        );
      })
    )
      changed = true;
    settings.providers = settings.providers.map(normalizeProviderRecord).filter(function (p) {
      return p && p.id;
    });
    if (JSON.stringify(settings.providers) !== providersBeforeNormalization) changed = true;
    if (!settings.providers.length) {
      settings.providers = [makeDefaultProvider()];
      changed = true;
    }
    if (
      !settings.activeProviderId ||
      !settings.providers.some(function (p) {
        return p.id === settings.activeProviderId && p.enabled !== false;
      })
    ) {
      settings.activeProviderId =
        settings.providers.find(function (p) {
          return p.enabled !== false;
        })?.id || settings.providers[0].id;
      changed = true;
    }
    return changed;
  }
  // Route presets: at least one, an active one, and a connection profile only while it names a chat route.
  function ensureModelPresets() {
    var changed = false;
    if (!Array.isArray(settings.modelPresets) || !settings.modelPresets.length) {
      settings.modelPresets = [{ id: 'preset_default', name: '默认方案', routes: {} }];
      changed = true;
    }
    settings.modelPresets = settings.modelPresets.map(function (p, index) {
      var row = Object.assign({}, p || {});
      row.id = String(row.id || 'preset_' + index + '_' + uid());
      row.name = String(row.name || '方案 ' + (index + 1)).trim() || '方案 ' + (index + 1);
      row.routes = row.routes && typeof row.routes === 'object' && !Array.isArray(row.routes) ? row.routes : {};
      delete row.routes.cardScriptAux;
      return row;
    });
    if (
      !settings.activeModelPresetId ||
      !settings.modelPresets.some(function (p) {
        return p.id === settings.activeModelPresetId;
      })
    ) {
      settings.activeModelPresetId = settings.modelPresets[0].id;
      changed = true;
    }
    if (typeof settings.activeConnectionProfileId !== 'string') {
      var initialConnectionProfile = settings.modelPresets.find(function (preset) {
        return preset.id === settings.activeModelPresetId && preset.routes && preset.routes.chat;
      });
      settings.activeConnectionProfileId = initialConnectionProfile ? initialConnectionProfile.id : '';
      changed = true;
    } else if (
      settings.activeConnectionProfileId &&
      !settings.modelPresets.some(function (preset) {
        return preset.id === settings.activeConnectionProfileId && preset.routes && preset.routes.chat;
      })
    ) {
      settings.activeConnectionProfileId = '';
      changed = true;
    }
    return changed;
  }
  if (!settings || typeof settings !== 'object') return false;
  var settingsKeyCount = Object.keys(settings).length;
  RETIRED_SETTINGS_KEYS.forEach(function (key) {
    delete settings[key];
  });
  var changed = Object.keys(settings).length !== settingsKeyCount;
  if (ensureProviders()) changed = true;
  if (ensureModelPresets()) changed = true;
  if (repairTypedSettingFields(settings)) changed = true;
  if (repairEmbeddingSettingFields(settings)) changed = true;
  if (typeof ensureTaskMaxTokens === 'function' && ensureTaskMaxTokens(settings)) changed = true;
  if (typeof ensureImageSourceSettings === 'function' && ensureImageSourceSettings(settings)) changed = true;
  var localizationBatchSize = normalizeWorldBookLocalizationBatchSize(settings.worldBookLocalizationBatchSize);
  if (settings.worldBookLocalizationBatchSize !== localizationBatchSize) {
    settings.worldBookLocalizationBatchSize = localizationBatchSize;
    changed = true;
  }
  return changed;
}
function activeProviderForSettings(settings) {
  ensureProviderSettings(settings);
  return (
    (settings.providers || []).find(function (p) {
      return p.id === settings.activeProviderId;
    }) ||
    settings.providers[0] ||
    makeDefaultProvider()
  );
}
function activeModelPresetForSettings(settings) {
  ensureProviderSettings(settings);
  return (
    (settings.modelPresets || []).find(function (p) {
      return p.id === settings.activeModelPresetId;
    }) ||
    settings.modelPresets[0] || { id: 'preset_default', name: '默认方案', routes: {} }
  );
}
function normalizeRouteReasoningEffort(value) {
  var effort = String(value || 'inherit');
  if (effort === 'xhigh') effort = 'max';
  return ['inherit', 'off', 'auto', 'low', 'medium', 'high', 'max'].includes(effort) ? effort : 'inherit';
}
function resolveApiRoute(task, options) {
  // Chat routes through the active connection profile, if any; every other task through the active preset.
  function presetRoute(settings, routeTask) {
    var preset =
      routeTask === 'chat' && settings.activeConnectionProfileId
        ? settings.modelPresets.find(function (row) {
            return row.id === settings.activeConnectionProfileId;
          }) || { routes: {} }
        : routeTask === 'chat'
          ? { routes: {} }
          : activeModelPresetForSettings(settings);
    return (preset.routes && preset.routes[routeTask]) || {};
  }
  function followsChat(routeTask, route, routeProvider) {
    return (
      MODEL_ROUTE_DEFINITIONS.some(function (def) {
        return def.key === routeTask && def.followsChat;
      }) &&
      !routeProvider &&
      !String(route.model || '').trim() &&
      normalizeRouteReasoningEffort(route.reasoningEffort) === 'inherit'
    );
  }
  options = options || {};
  var routeTask = task || 'chat',
    settings = options.settings || (D && D.settings) || {};
  ensureProviderSettings(settings);
  var current = activeProviderForSettings(settings),
    route = presetRoute(settings, routeTask),
    routeProvider = ((route.providerId && settings.providers) || []).find(function (p) {
      return p.id === route.providerId && p.enabled !== false;
    });
  if (followsChat(routeTask, route, routeProvider))
    return Object.assign(resolveApiRoute('chat', options), { task: routeTask, routeTask: routeTask, followsChat: true });
  var provider = routeProvider || current,
    model = String(route.model || '').trim() || String(provider.model || '').trim();
  var apiUrl = normalizeApiBase(provider.apiUrl);
  return {
    task: routeTask,
    routeTask: routeTask,
    providerId: provider.id,
    protocol: provider.protocol,
    name: provider.name,
    apiUrl: apiUrl,
    apiKey: provider.protocol === 'grok-subscription' ? '' : providerActiveApiKey(provider),
    model: model,
    promptPostProcessing: normalizePromptPostProcessing(provider.promptPostProcessing),
    contextInToolDescription:
      providerSupportsToolAntiFilter(provider.protocol) && provider.contextInToolDescription === true,
    toolOutputChannel: providerSupportsToolAntiFilter(provider.protocol) && provider.toolOutputChannel === true,
    capabilities: {},
    translation: MODEL_ROUTE_DEFINITIONS.some(function (x) {
      return x.key === routeTask && x.translation;
    }),
    reasoningEffort: routeTask === 'chat' ? 'inherit' : normalizeRouteReasoningEffort(route.reasoningEffort),
  };
}
function overrideApiRouteUrl(route, value) {
  var url = normalizeApiBase(value),
    sameOrigin = false;
  try {
    var current = new URL(route.apiUrl),
      replacement = new URL(url);
    sameOrigin = current.origin !== 'null' && current.origin === replacement.origin;
  } catch {
    // Not a parsable URL: keep the original value.
  }
  if (!sameOrigin) {
    route.apiKey = '';
    route.headers = {};
  }
  route.apiUrl = url;
}
function setProviderThinkingMode(body, mode) {
  Object.defineProperty(body, '__yeyuThinkingMode', {
    value: String(mode || ''),
    writable: true,
    configurable: true,
    enumerable: false,
  });
  return body;
}
function clearProviderThinkingParameters(body) {
  delete body.thinking;
  delete body.reasoning_effort;
  delete body.enable_thinking;
  delete body.reasoning;
  return body;
}
// ST stores the short keys in a preset and exposes their aliases on the live OpenAI settings.
var PRESET_SAMPLING_FIELDS = {
  temperature: { id: 'pm-temperature', live: 'temp_openai', min: 0, max: 2 },
  top_p: { id: 'pm-top-p', live: 'top_p_openai', min: 0, max: 1 },
  frequency_penalty: { id: 'pm-frequency-penalty', live: 'freq_pen_openai', min: -2, max: 2 },
  presence_penalty: { id: 'pm-presence-penalty', live: 'pres_pen_openai', min: -2, max: 2 },
};
// A card's explicit request overrides can name more keys; those never come from a preset.
var SAMPLING_PARAMETER_KEYS = Object.keys(PRESET_SAMPLING_FIELDS).concat([
  'repetition_penalty', 'min_p', 'top_k', 'top_a', 'seed',
]);
function retireSettingsSampling(settings) {
  var changed = false;
  Object.keys(PRESET_SAMPLING_FIELDS).forEach(function (key) {
    if (!Object.hasOwn(settings, key)) return;
    delete settings[key];
    changed = true;
  });
  return changed;
}
function clearOptionalSamplingParameters(body) {
  SAMPLING_PARAMETER_KEYS.forEach(function (key) {
    delete body[key];
  });
}
// The ways an OpenAI-compatible body turns thinking off, in the order they are tried: the capability a
// refusal marks, the body field it writes, the value written, and whether a body already sends it.
const THINKING_DISABLE_DIALECTS = [
  {
    capability: 'thinkingDisable.thinking',
    key: 'thinking',
    value: function () {
      return { type: 'disabled' };
    },
    sent: function (body) {
      return !!body.thinking && body.thinking.type === 'disabled';
    },
  },
  {
    capability: 'thinkingDisable.reasoningEffort',
    key: 'reasoning_effort',
    value: function () {
      return 'none';
    },
    sent: function (body) {
      return body.reasoning_effort === 'none';
    },
  },
  {
    capability: 'thinkingDisable.enableThinking',
    key: 'enable_thinking',
    value: function () {
      return false;
    },
    sent: function (body) {
      return Object.prototype.hasOwnProperty.call(body, 'enable_thinking') && body.enable_thinking === false;
    },
  },
  {
    capability: 'thinkingDisable.reasoning',
    key: 'reasoning',
    value: function () {
      return { enabled: false };
    },
    sent: function (body) {
      return !!body.reasoning && body.reasoning.enabled === false;
    },
  },
];
function providerThinkingDisableDialect(body) {
  var dialect =
    body &&
    THINKING_DISABLE_DIALECTS.find(function (row) {
      return row.sent(body);
    });
  return dialect ? dialect.capability : '';
}
function thinkingLockedError(route) {
  var task = MODEL_ROUTE_DEFINITIONS.find(function (def) {
      return def.key === (route && route.task);
    }),
    error = new Error(
      task
        ? '当前模型关不掉思考。到「设置 → 任务模型」给「' + task.label + '」换一个能关闭思考的模型再试。'
        : '当前模型关不掉思考。在「设置」里把「思考强度」改成「自动」，或换一个能关闭思考的模型再试。'
    );
  error.thinkingLocked = true;
  return error;
}
function applyDisabledThinkingDialect(body, route) {
  var caps = (route && route.capabilities) || {},
    dialect = THINKING_DISABLE_DIALECTS.find(function (row) {
      return caps[row.capability] !== false;
    });
  clearProviderThinkingParameters(body);
  if (!dialect)
    throw thinkingLockedError(route);
  body[dialect.key] = dialect.value();
  return body;
}
function applyStructuredResponseFormat(body, route, output) {
  var caps = (route && route.capabilities) || {},
    schema =
      output && output.schema && typeof output.schema === 'object' && !Array.isArray(output.schema)
        ? output.schema
        : null,
    name =
      String((output && output.name) || 'yeyu_structured_output')
        .replace(/[^A-Za-z0-9_-]/g, '_')
        .slice(0, 64) || 'yeyu_structured_output';
  delete body.response_format;
  if (schema && caps.native_json_schema !== false)
    body.response_format = { type: 'json_schema', json_schema: { name: name, strict: true, schema: schema } };
  else if (caps.jsonObject !== false && caps.json_object !== false) body.response_format = { type: 'json_object' };
  return body;
}
function applyProviderCapabilities(body, route) {
  var caps = (route && route.capabilities) || {};
  if (caps.streamOptions === false || caps.stream_options === false) delete body.stream_options;
  if (caps.native_json_schema === false && body.response_format && body.response_format.type === 'json_schema') {
    if (caps.jsonObject !== false && caps.json_object !== false) body.response_format = { type: 'json_object' };
    else delete body.response_format;
  }
  if (
    (caps.jsonObject === false || caps.json_object === false) &&
    body.response_format &&
    body.response_format.type === 'json_object'
  )
    delete body.response_format;
  if (caps.max_tokens === false && Object.prototype.hasOwnProperty.call(body, 'max_tokens')) {
    body.max_completion_tokens = body.max_tokens;
    delete body.max_tokens;
  }
  if (caps.thinking === false) {
    delete body.thinking;
    delete body.reasoning_effort;
  }
  THINKING_DISABLE_DIALECTS.forEach(function (dialect) {
    if (caps[dialect.capability] === false && dialect.sent(body)) delete body[dialect.key];
  });
  if (body && body.__yeyuThinkingMode === 'disabled') applyDisabledThinkingDialect(body, route);
  return body;
}
// A relay may attach the request to an unrelated error, or put the upstream diagnosis under
// error.body. Keep field errors (including errors.body.top_p), never negotiate against echoed input.
function providerRequestEcho(value) {
  if (value.error || value.errors || value.detail || value.param || value.message) return false;
  return (
    typeof value.stream === 'boolean' ||
    isObjectRecord(value.generationConfig) ||
    [value.messages, value.contents].some(function (rows) {
      return Array.isArray(rows) && rows.some(isObjectRecord);
    }) ||
    SAMPLING_PARAMETER_KEYS.some(function (key) { return Number.isFinite(value[key]); })
  );
}
function providerRefusalText(text) {
  // Keep each field separate: a "supported parameters" sentence must not hide a sibling param or loc.
  var lines = [],
    pending = [text];
  while (pending.length) {
    const value = pending.pop();
    if (typeof value === 'string') {
      if (/^\s*[{[]/.test(value)) {
        try {
          pending.push(JSON.parse(value));
          continue;
        } catch {
          // Plain text can start with a bracket too.
        }
      }
      lines.push(value.replace(/\b(?:request(?:[_ -]?(?:body|payload))?|input|payload)\s*[:=]\s*\{[\s\S]*/i, ''));
    } else if (Array.isArray(value)) {
      for (const item of value) pending.push(item);
    } else if (isObjectRecord(value) && !providerRequestEcho(value)) {
      for (const key of Object.keys(value)) {
        if (/^(?:input|request(?:_?body)?|messages|contents|prompt|schema|tools|headers)$/i.test(key)) continue;
        if (/^(?:supported|allowed|available)[_ -]?(?:parameters|keys|fields)$/i.test(key)) continue;
        lines.push(key);
        pending.push(value[key]);
      }
    }
  }
  return lines.join('\n');
}
// Even a strict schema request can lose optional samplers without weakening its format, and a tool the model
// cannot be made to call is still offered to it. A list of accepted fields or a suggested alternative does not
// name the rejected parameter.
function dropRefusedParameters(status, text, body, wire) {
  if (![400, 404, 422].includes(status) || !text) return false;
  var message = text
      .replace(/(?<!not )\b(?:supported|allowed|available|accepted)[ \t]+(?:fields|parameters|keys|options)[ \t]*(?:are\b|includes?\b|:)[^;\n]*/gi, '')
      .replace(/(?:^|[,.!;:])[ \t]*(?:please )?(?:use|try|send)[ \t]+[^\n;]+?[ \t]+instead\b/gim, ''),
    sent = (wire && wire.generationConfig) || wire || body,
    choice = (wire || body).tool_choice;
  // Also accepts Gemini's topP / frequencyPenalty and the space- and hyphen-separated spellings.
  function named(key) {
    return new RegExp('(?:^|[^a-z0-9_])' + key.replace(/_/g, '[_ -]?') + '(?![a-z0-9_])', 'i').test(message);
  }
  var removed = false;
  SAMPLING_PARAMETER_KEYS.forEach(function (key) {
    if (!Object.hasOwn(body, key)) return;
    if (!Object.hasOwn(sent, key) && !Object.hasOwn(sent, key.replace(/_(.)/g, (_, c) => c.toUpperCase()))) return;
    if (!named(key)) return;
    delete body[key];
    removed = true;
  });
  // Anthropic's own form says auto and none in a type.
  if (!choice || ['auto', 'none'].includes(choice.type || choice) || !named('tool_choice')) return removed;
  body.tool_choice = 'auto';
  return true;
}
function rejectedProviderCapability(status, text, body) {
  var code = Number(status),
    message = String(text || '').toLowerCase(),
    responseFormatRejected =
      code >= 400 &&
      code < 500 &&
      body &&
      body.response_format &&
      /(response[_\s-]*format|json[_\s-]*(?:object|schema)|json mode|structured (?:output|response))/i.test(message);
  if (responseFormatRejected) return body.response_format.type === 'json_schema' ? 'native_json_schema' : 'json_object';
  if ([400, 404, 422].indexOf(code) < 0) return '';
  // Only a key the provider names is blamed. Wording such as "invalid parameter" also covers message
  // and content errors, and guessing would strip unrelated parameters one resend at a time — each with
  // the whole prompt — and still bury the provider's real reason. A key counts as named when it stands
  // on its own with underscores, spaces or hyphens: "reasoning" inside "reasoning_effort" names nothing.
  function named(key) {
    return (
      !!key &&
      !!body &&
      Object.prototype.hasOwnProperty.call(body, key) &&
      [key, key.replace(/_/g, ' '), key.replace(/_/g, '-')].some(function (form) {
        return new RegExp('(?:^|[^a-z0-9_])' + form + '(?![a-z0-9_])').test(message);
      })
    );
  }
  function responseFormatBlame() {
    if (!body || !body.response_format) return '';
    if (
      body.response_format.type === 'json_schema' &&
      /response[_ ]?format|json[_ ]?schema|structured output/i.test(message)
    )
      return 'native_json_schema';
    return /response[_ ]?format|json[_ ]?object|json mode/i.test(message) ? 'json_object' : '';
  }
  // A body that turns thinking off is blamed for that dialect's own field; otherwise for thinking itself.
  function thinkingBlame(disableDialect) {
    if (!disableDialect) return named('thinking') || named('reasoning_effort') ? 'thinking' : '';
    var dialect = THINKING_DISABLE_DIALECTS.find(function (row) {
      return row.capability === disableDialect;
    });
    return named(dialect.key) ? disableDialect : '';
  }
  var disableDialect = providerThinkingDisableDialect(body),
    blamed = [];
  if (body && body.stream_options && /stream[_ ]?options|include[_ ]?usage/i.test(message))
    blamed.push('streamOptions');
  // Naming max_tokens alone may only mean its value is out of range; the refusal also names its successor.
  if (
    named('max_tokens') &&
    /max_completion_tokens/.test(message) &&
    !Object.prototype.hasOwnProperty.call(body, 'max_completion_tokens')
  )
    blamed.push('max_tokens');
  blamed = blamed.concat([responseFormatBlame(), thinkingBlame(disableDialect)].filter(Boolean));
  // A text naming several of them (a validation error echoing the request, a list of everything the
  // model refuses) cannot say which one to drop, so it reaches the user as written.
  return blamed.length === 1 ? blamed[0] : '';
}
function rejectProviderCapability(route, key) {
  if (!route || !key) return false;
  route.capabilities = route.capabilities && typeof route.capabilities === 'object' ? route.capabilities : {};
  if (route.capabilities[key] === false) return false;
  route.capabilities[key] = false;
  return true;
}
// 面向用户的 HTTP 错误分类；供应商原文保留在 error.responseText 供中断详情排障。
function providerHttpErrorText(status, raw) {
  var code = Number(status) || 0,
    map = {
      400: '供应商不接受这次请求，请到「设置 → 供应商与连接」核对模型，或到「预设 → 管理」核对采样参数',
      401: 'API Key 无效，请到「设置 → 供应商与连接」核对已存密钥',
      402: '账户余额不足，请前往供应商充值',
      403: '当前 API Key 无权使用该模型，请到「设置 → 供应商与连接」更换密钥或模型',
      404: 'API 地址或模型不存在，请到「设置 → 供应商与连接」核对地址，或点「检测模型」重选',
      408: '供应商响应超时，请稍后重试',
      413: '发送内容超过供应商限制，请到「设置 → 参数」调小「上下文上限」，或在「记忆」整理较早对话',
      422: '供应商不接受这次请求，请到「设置 → 供应商与连接」核对模型，或到「预设 → 管理」核对采样参数',
      429: '请求过于频繁，请稍后再试',
      500: '供应商服务器出错，请稍后重试',
      502: '供应商网关错误，请稍后重试',
      503: '服务暂时不可用，请稍后重试',
      504: '供应商网关超时，请稍后重试',
    };
  if ((code === 400 || code === 422 || code === 429) && raw) return String(raw);
  if (map[code]) return map[code];
  if (code >= 500) return '供应商服务异常（HTTP ' + code + '），请稍后重试';
  if (code >= 400) return '供应商拒绝了请求（HTTP ' + code + '）';
  return String(raw || 'API 错误 ' + code);
}
// 供应商错误体格式各异：{error:{message}}、{error:"…"}、顶层 message、FastAPI 的 {detail:"…"} 与 422 常见的
// {detail:[{loc,msg}]}。只取供应商写给人看的文字；数组逐项取 msg 并带上 loc，说明是哪个参数出错。
function providerErrorMessage(value, depth) {
  depth = depth || 0;
  if (value == null || depth > 4) return '';
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value))
    return value
      .map(function (item) {
        return providerErrorMessage(item, depth + 1);
      })
      .filter(Boolean)
      .join('；');
  if (typeof value !== 'object') return '';
  var text = ['error', 'message', 'msg', 'detail', 'code'].reduce(function (found, key) {
      return found || providerErrorMessage(value[key], depth + 1);
    }, ''),
    loc = Array.isArray(value.loc) ? value.loc.join('.') : '';
  return text && loc ? loc + '：' + text : text;
}
// 取不到可读字段时退回截断的原始响应文本，不让供应商原文只剩状态码。
function providerErrorText(raw) {
  var text = typeof raw === 'string' ? raw.trim() : '',
    parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  } else {
    try {
      text = JSON.stringify(raw) || '';
    } catch {
      text = '';
    }
  }
  var message = providerErrorMessage(parsed);
  if (message) return message;
  // 网关或代理返回的 HTML 错误页只留可读文字，不把标签、样式和脚本当作错误说明。
  if (text.charAt(0) === '<')
    text = text.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]*>/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  return text.length > 500 ? text.slice(0, 500) + '…' : text;
}
// Race an async operation against an AbortSignal without leaving unhandled rejections behind.
// With preferSettled: true, an already-aborted signal still allows an already-buffered microtask result
// (such as a queued ReadableStream chunk) to settle before aborting a genuinely stalled read.
function racePromiseWithSignal(promise, signal, options) {
  options = options || {};
  if (!signal) return promise;
  var makeError =
    typeof options.makeError === 'function'
      ? options.makeError
      : function () {
          var err = new Error('已取消');
          err.name = 'AbortError';
          return err;
        };
  var onAbortCleanup = typeof options.onAbort === 'function' ? options.onAbort : null;
  if (signal.aborted && !options.preferSettled) {
    Promise.resolve(promise).catch(function () {});
    if (onAbortCleanup) onAbortCleanup();
    return Promise.reject(makeError());
  }
  return new Promise(function (resolve, reject) {
    var settled = false,
      abortTimer = 0;
    function finish(error, value) {
      if (settled) return;
      settled = true;
      if (abortTimer) {
        clearTimeout(abortTimer);
        abortTimer = 0;
      }
      signal.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve(value);
    }
    function onAbort() {
      if (settled) return;
      if (onAbortCleanup) onAbortCleanup();
      finish(makeError());
    }
    Promise.resolve(promise).then(function (value) {
      finish(null, value);
    }, finish);
    if (signal.aborted) abortTimer = setTimeout(onAbort, 0);
    else signal.addEventListener('abort', onAbort, { once: true });
  });
}
async function fetchCompatibleCompletion(route, body, signal, options) {
  // The JSON headers of an OpenAI-compatible request; the route's key becomes a bearer token unless the
  // route's own headers already authorize.
  function compatibleRequestHeaders(route) {
    var headers = Object.assign({ 'Content-Type': 'application/json' }, (route && route.headers) || {});
    if (
      route &&
      route.apiKey &&
      !Object.keys(headers).some(function (key) {
        return key.toLowerCase() === 'authorization';
      })
    )
      headers.Authorization = 'Bearer ' + route.apiKey;
    return headers;
  }
  // Gemini refuses a request that ends with a model turn on newer models; only that refusal is adapted.
  // The provider's text is read only once the status and model qualify.
  function geminiRefusedModelEnding(route, body, status, describe) {
    return (
      status === 400 &&
      (route.protocol === 'gemini' || /gemini/i.test(body.model || route.model || '')) &&
      /Requests ending with a model turn are not supported\.?/i.test(describe()) &&
      Array.isArray(body.messages) &&
      body.messages.length &&
      body.messages[body.messages.length - 1].role === 'assistant'
    );
  }
  // The provider's own words travel with the error, for the interruption details.
  function providerFailure(message) {
    var failure = new Error(message);
    failure.status = lastStatus;
    failure.responseText = lastText;
    return failure;
  }
  options = options || {};
  if (route.protocol === 'grok-subscription') return fetchGrokCompletion(body, signal, options.conversationId);
  var lastText = '',
    lastStatus = 0,
    promptCache = promptCacheAttempts(route, options.promptCache);
  function providerMessage() {
    return providerErrorText(lastText) || 'API 错误 ' + lastStatus;
  }
  // The capability the provider's refusal blames, if retries may drop one.
  function rejectedCapability(resp, diagnostic) {
    if (options.retryCapabilities === false) return '';
    return nativeProtocol
      ? rejectedNativeProviderCapability(resp.status, diagnostic, body, route)
      : rejectedProviderCapability(resp.status, diagnostic, body);
  }
  function acceptedResponse(resp, wire) {
    promptCache.accepted();
    if (options.onAccepted) options.onAccepted(body, wire);
    return nativeProtocol ? nativeProviderResponse(route, resp, !!body.stream, signal, promptCache.served) : resp;
  }
  for (var attempt = 0; attempt < 16; attempt++) {
    try {
      applyProviderCapabilities(body, route);
    } catch (error) {
      // Every way of turning thinking off was refused; the provider's answer to the last one is the evidence.
      if (lastStatus) {
        error.message += '（供应商返回：' + providerMessage() + '）';
        error.status = lastStatus;
        error.responseText = lastText;
      }
      throw error;
    }
    var nativeProtocol = providerProtocolIsNative(route.protocol),
      request = (nativeProtocol ? nativeProviderRequest(route, body) : null) || {
        url: route.apiUrl + '/chat/completions',
        headers: compatibleRequestHeaders(route),
        body: body,
      };
    promptCache.mark(request.body);
    var resp = await racePromiseWithSignal(
      fetch(request.url, {
        method: 'POST',
        headers: request.headers,
        body: JSON.stringify(request.body),
        signal: signal,
      }),
      signal
    );
    if (resp.ok) return acceptedResponse(resp, request.body);
    lastStatus = resp.status;
    try {
      lastText = await racePromiseWithSignal(resp.text(), signal);
    } catch (textError) {
      if (signal && signal.aborted) throw textError;
      lastText = '';
    }
    // Adapt only after Gemini explicitly refuses a model-ending request. Old models keep their
    // original prefill/continuation, and every caller-supplied turn survives the retry unchanged.
    if (geminiRefusedModelEnding(route, body, resp.status, providerMessage) && attempt < 15) {
      // The thinking mode is a hidden property, so the copy carries it over explicitly; without it a
      // later capability refusal would drop an explicit off instead of negotiating the next dialect.
      body = setProviderThinkingMode(
        Object.assign({}, body, {
          messages: body.messages.concat([{ role: 'user', content: '请继续上一条回复。' }]),
        }),
        body.__yeyuThinkingMode
      );
      continue;
    }
    if (attempt < 15) {
      var diagnostic = providerRefusalText(lastText);
      if (dropRefusedParameters(resp.status, diagnostic, body, request.body)) continue;
      var rejected = rejectedCapability(resp, diagnostic);
      if (promptCache.dropAfterRefusal(resp.status, diagnostic, rejected)) continue;
      if (rejected && rejectProviderCapability(route, rejected)) continue;
    }
    throw providerFailure(providerMessage());
  }
  throw providerFailure('API 错误 ' + lastStatus);
}
// 设置页的供应商与路由表单只编辑这份草稿：保存前不碰 D.settings，
// 所以在设置页停留期间由别处触发的保存、以及请求取路由，看到的都是已保存的连接配置。
var PROVIDER_DRAFT_KEYS = [
  'providers',
  'activeProviderId',
  'modelPresets',
  'activeModelPresetId',
  'activeConnectionProfileId',
  'reasoningTemplates',
  'activeReasoningTemplateId',
  'imageSources',
  'activeImageSourceId',
];
let _providerDraft = null,
  _providerDraftBaseline = null;
function providerDraftSlice(settings) {
  var slice = {};
  PROVIDER_DRAFT_KEYS.forEach(function (key) {
    slice[key] = settings[key];
  });
  return copyJsonData(slice);
}
function beginProviderDraft() {
  if (typeof cancelProviderProbes === 'function') cancelProviderProbes();
  if (!D || !D.settings) return null;
  ensureProviderSettings(D.settings);
  if (typeof stscriptPromptSettings === 'function') stscriptPromptSettings();
  _providerDraftBaseline = providerDraftSlice(D.settings);
  _providerDraft = providerDraftSlice(D.settings);
  return _providerDraft;
}
function discardProviderDraft() {
  if (typeof cancelGrokSubscriptionLogin === 'function') cancelGrokSubscriptionLogin();
  if (typeof cancelProviderProbes === 'function') cancelProviderProbes();
  _providerDraft = null;
  _providerDraftBaseline = null;
  // What a probe found belonged to the draft; the next form starts without it.
  _editedProviderKey = '';
}
// A finished save starts a fresh draft, unless the form moved on while the write ran: then only the
// baseline follows, and what came after stays unsaved.
function settleProviderDraft(submitted) {
  if (!_providerDraft || providerDraftSameValue(capturedProviderDraft(), submitted)) beginProviderDraft();
  else rebaseProviderDraft();
}
function rebaseProviderDraft() {
  if (_providerDraft) _providerDraftBaseline = providerDraftSlice(D.settings);
}
// 表单的读写目标：设置页打开时是草稿，页面没打开时（脚本、启动流程）就是运行中的设置。
function providerFormSettings() {
  return _providerDraft || (D && D.settings) || null;
}
function editingProviderRecord() {
  var settings = providerFormSettings();
  if (!settings) return null;
  return activeProviderForSettings(settings);
}
function providerDraftRecordIndex(rows, id) {
  return (rows || []).findIndex(function (row) {
    return row.id === id;
  });
}
function providerDraftSameValue(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}
function providerDraftKeyedRows(value) {
  return (
    Array.isArray(value) &&
    value.every(function (row) {
      return isObjectRecord(row) && row.id != null;
    })
  );
}
// Merge baseline -> live changes by leaf so unrelated draft fields survive immediate actions.
function mergeExternalProviderValue(draftValue, baselineValue, liveValue) {
  if (providerDraftSameValue(liveValue, baselineValue)) return draftValue;
  if (isObjectRecord(draftValue) && isObjectRecord(baselineValue) && isObjectRecord(liveValue)) {
    mergeExternalProviderFields(draftValue, baselineValue, liveValue);
    return draftValue;
  }
  if (
    providerDraftKeyedRows(draftValue) &&
    providerDraftKeyedRows(baselineValue) &&
    providerDraftKeyedRows(liveValue)
  ) {
    var baselineById = {};
    baselineValue.forEach(function (row) {
      baselineById[row.id] = row;
    });
    liveValue.forEach(function (row) {
      var baselineRow = baselineById[row.id],
        draftIndex = providerDraftRecordIndex(draftValue, row.id);
      if (!baselineRow) {
        if (draftIndex < 0) draftValue.push(copyJsonData(row));
      } else if (draftIndex >= 0) {
        draftValue[draftIndex] = mergeExternalProviderValue(draftValue[draftIndex], baselineRow, row);
      }
    });
    baselineValue.forEach(function (row) {
      if (providerDraftRecordIndex(liveValue, row.id) >= 0) return;
      var draftIndex = providerDraftRecordIndex(draftValue, row.id);
      if (draftIndex >= 0) draftValue.splice(draftIndex, 1);
    });
    return draftValue;
  }
  return copyJsonData(liveValue);
}
function mergeExternalProviderFields(draftRow, baselineRow, liveRow) {
  var baseline = baselineRow || {};
  Object.keys(liveRow).forEach(function (field) {
    draftRow[field] = mergeExternalProviderValue(draftRow[field], baseline[field], liveRow[field]);
  });
  Object.keys(baseline).forEach(function (field) {
    if (!(field in liveRow) && providerDraftSameValue(draftRow[field], baseline[field])) delete draftRow[field];
  });
}
// Merge saved script changes into the open form without committing unrelated edits.
function refreshProviderDraft() {
  if (!_providerDraft || !_providerDraftBaseline || !D || !D.settings) return false;
  // 先收集表单里还没写进草稿的输入，随后的重绘才不会把它们清掉。
  if ($('s-provider-select')) {
    captureProviderForm();
    captureModelPresetForm();
    if (typeof captureImageSourceForm === 'function') captureImageSourceForm();
  }
  syncProviderDraftWithSettings();
  var live = providerDraftSlice(D.settings);
  PROVIDER_DRAFT_KEYS.forEach(function (key) {
    if (!Array.isArray(live[key])) {
      if (!providerDraftSameValue(live[key], _providerDraftBaseline[key])) _providerDraft[key] = live[key];
      return;
    }
    live[key].forEach(function (row) {
      var index = providerDraftRecordIndex(_providerDraft[key], row.id);
      if (index < 0) return;
      mergeExternalProviderFields(
        _providerDraft[key][index],
        _providerDraftBaseline[key][providerDraftRecordIndex(_providerDraftBaseline[key], row.id)],
        row
      );
    });
  });
  _providerDraftBaseline = live;
  return true;
}
// Reconcile externally added/deleted rows; leaf updates are merged by refreshProviderDraft.
function syncProviderDraftWithSettings() {
  if (!_providerDraft || !_providerDraftBaseline || !D || !D.settings) return;
  ['providers', 'modelPresets', 'reasoningTemplates', 'imageSources'].forEach(function (key) {
    var live = D.settings[key] || [],
      baseline = _providerDraftBaseline[key] || [],
      draft = _providerDraft[key] || [];
    _providerDraft[key] = draft.filter(function (row) {
      return providerDraftRecordIndex(baseline, row.id) < 0 || providerDraftRecordIndex(live, row.id) >= 0;
    });
    _providerDraftBaseline[key] = baseline.filter(function (row) {
      return providerDraftRecordIndex(live, row.id) >= 0;
    });
    live.forEach(function (row) {
      if (providerDraftRecordIndex(baseline, row.id) >= 0) return;
      if (providerDraftRecordIndex(draft, row.id) < 0) _providerDraft[key].push(copyJsonData(row));
      _providerDraftBaseline[key].push(copyJsonData(row));
    });
  });
}
function commitProviderDraft(settings) {
  if (!_providerDraft || !settings) return false;
  Object.assign(settings, providerDraftSlice(_providerDraft));
  return true;
}
function captureProviderForm(providerId) {
  // Tool anti-filter switches only exist for protocols that support them; others store them off.
  function captureToolSwitches(provider) {
    if (providerSupportsToolAntiFilter(provider.protocol)) {
      if ($('s-context-in-tool')) provider.contextInToolDescription = $('s-context-in-tool').checked === true;
      if ($('s-tool-output-channel')) provider.toolOutputChannel = $('s-tool-output-channel').checked === true;
      return;
    }
    if (Object.prototype.hasOwnProperty.call(provider, 'contextInToolDescription'))
      provider.contextInToolDescription = false;
    if (Object.prototype.hasOwnProperty.call(provider, 'toolOutputChannel')) provider.toolOutputChannel = false;
  }
  var settings = providerFormSettings();
  if (!settings) return null;
  ensureProviderSettings(settings);
  var id = providerId || ($('s-provider-select') && $('s-provider-select').value) || settings.activeProviderId,
    provider =
      (settings.providers || []).find(function (p) {
        return p.id === id;
      }) || activeProviderForSettings(settings);
  if ($('s-provider-name')) provider.name = $('s-provider-name').value.trim() || provider.name;
  if ($('s-provider-protocol') && $('s-provider-protocol').value) provider.protocol = $('s-provider-protocol').value;
  var fixedApiUrl = providerProtocolFixedApiUrl(provider.protocol);
  if (fixedApiUrl) provider.apiUrl = fixedApiUrl;
  else {
    if ($('s-api-url')) provider.apiUrl = normalizeApiBase($('s-api-url').value);
    if ($('s-api-key')) setProviderActiveApiKeyValue(provider, $('s-api-key').value.trim());
  }
  if ($('s-model')) provider.model = $('s-model').value.trim();
  if ($('s-prompt-post-processing'))
    provider.promptPostProcessing = normalizePromptPostProcessing($('s-prompt-post-processing').value);
  captureToolSwitches(provider);
  settings.activeProviderId = provider.id;
  return provider;
}
// The draft as the open form would leave it, without writing anything back into it.
function capturedProviderDraft() {
  var draft = _providerDraft;
  if (!draft) return null;
  _providerDraft = copyJsonData(draft);
  try {
    captureProviderForm();
    captureModelPresetForm();
    captureImageSourceForm();
    return _providerDraft;
  } finally {
    _providerDraft = draft;
  }
}
function routeProviderOptions(selected) {
  var options = '<option value="">跟随主对话供应商</option>',
    settings = providerFormSettings();
  ensureProviderSettings(settings);
  return (
    options +
    (settings.providers || [])
      .filter(function (p) {
        return p.enabled !== false;
      })
      .map(function (p) {
        return (
          '<option value="' +
          escAttr(p.id) +
          '"' +
          (p.id === selected ? ' selected' : '') +
          '>' +
          esc(p.name) +
          '</option>'
        );
      })
      .join('')
  );
}
function routeModelOptions(providerId, selected) {
  var settings = providerFormSettings();
  ensureProviderSettings(settings);
  var provider =
      (settings.providers || []).find(function (p) {
        return p.id === providerId;
      }) || activeProviderForSettings(settings),
    ids = Array.isArray(provider.models) ? provider.models.slice() : [],
    value = String(selected || '').trim(),
    options = '<option value="">跟随该供应商默认模型</option>';
  if (value && ids.indexOf(value) < 0)
    options += '<option value="' + escAttr(value) + '" selected>当前已保存：' + esc(value) + '</option>';
  return (
    options +
    ids
      .map(function (id) {
        return '<option value="' + escAttr(id) + '"' + (id === value ? ' selected' : '') + '>' + esc(id) + '</option>';
      })
      .join('')
  );
}
function routeReasoningEffortOptions(selected) {
  selected = normalizeRouteReasoningEffort(selected);
  return [
    ['inherit', '思考：跟随全局'],
    ['off', '思考：关闭'],
    ['auto', '思考：自动'],
    ['low', '思考：低'],
    ['medium', '思考：中'],
    ['high', '思考：高'],
    ['max', '思考：最大'],
  ]
    .map(function (row) {
      return '<option value="' + row[0] + '"' + (row[0] === selected ? ' selected' : '') + '>' + row[1] + '</option>';
    })
    .join('');
}
function changeRouteProvider(key) {
  captureModelPresetForm();
  var preset = activeModelPresetForSettings(providerFormSettings()),
    provider = $('s-route-' + key + '-provider'),
    providerId = provider ? provider.value : '',
    route = Object.assign({}, (preset.routes && preset.routes[key]) || {});
  if (providerId) {
    route.providerId = providerId;
    delete route.model;
  } else {
    delete route.providerId;
    delete route.model;
  }
  if (Object.keys(route).length) preset.routes[key] = route;
  else delete preset.routes[key];
  renderModelPresetForm();
}
function routeModelProviderId(key) {
  var el = $('s-route-' + key + '-provider'),
    id = el && el.value;
  return id || activeProviderForSettings(providerFormSettings()).id;
}
function captureModelPresetForm() {
  var settings = providerFormSettings();
  if (!settings) return;
  ensureProviderSettings(settings);
  var preset = activeModelPresetForSettings(settings);
  if ($('s-model-preset-name')) preset.name = $('s-model-preset-name').value.trim() || preset.name;
  preset.routes = preset.routes && typeof preset.routes === 'object' ? preset.routes : {};
  // 路由行是渲染出来的；容器 s-model-routes 空着时下面每一条都会读成“留空”，把已保存的路由全删掉。
  if (!$('s-route-' + MODEL_ROUTE_DEFINITIONS[0].key + '-provider')) return;
  MODEL_ROUTE_DEFINITIONS.forEach(function (def) {
    var provider = $('s-route-' + def.key + '-provider'),
      model = $('s-route-' + def.key + '-model'),
      thinking = $('s-route-' + def.key + '-thinking'),
      providerId = provider ? provider.value : '',
      modelId = model ? model.value.trim() : '',
      effort = def.thinkingConfigurable ? normalizeRouteReasoningEffort(thinking && thinking.value) : 'inherit',
      route = Object.assign({}, preset.routes[def.key] || {});
    if (providerId) route.providerId = providerId;
    else delete route.providerId;
    if (modelId) route.model = modelId;
    else delete route.model;
    if (effort !== 'inherit') route.reasoningEffort = effort;
    else delete route.reasoningEffort;
    if (Object.keys(route).length) preset.routes[def.key] = route;
    else delete preset.routes[def.key];
  });
}
function modelRouteSummary(settings, route) {
  var provider = (settings.providers || []).find(function (row) {
    return row.id === route.providerId;
  });
  return route.model || (provider ? provider.name : route.reasoningEffort ? '单独设置思考' : '跟随主对话');
}
function renderModelPresetForm() {
  if (!D || !D.settings || !$('s-model-preset-select')) return;
  syncProviderDraftWithSettings();
  var settings = providerFormSettings();
  ensureProviderSettings(settings);
  var preset = activeModelPresetForSettings(settings),
    select = $('s-model-preset-select');
  select.innerHTML = (settings.modelPresets || [])
    .map(function (p) {
      return (
        '<option value="' +
        escAttr(p.id) +
        '"' +
        (p.id === preset.id ? ' selected' : '') +
        '>' +
        esc(p.name) +
        '</option>'
      );
    })
    .join('');
  if ($('s-model-preset-name')) $('s-model-preset-name').value = preset.name;
  var box = $('s-model-routes');
  if (!box) return;
  // Changing a route draws the list again; the rows being edited stay unfolded.
  var open = Array.from(box.querySelectorAll('details[open]'), function (row) {
    return row.dataset.route;
  });
  box.innerHTML = MODEL_ROUTE_DEFINITIONS.map(function (def) {
    var route = (preset.routes && preset.routes[def.key]) || {},
      providerId = String(route.providerId || ''),
      thinking = def.thinkingConfigurable
        ? '<select id="s-route-' +
          def.key +
          '-thinking" class="model-route-thinking" onchange="captureModelPresetForm()" aria-label="' +
          escAttr(def.label) +
          '思考强度">' +
          routeReasoningEffortOptions(route.reasoningEffort) +
          '</select>'
        : '<span class="model-route-thinking-fixed">思考固定关闭</span>';
    return (
      '<details class="fg field-row" data-route="' +
      escAttr(def.key) +
      '"' +
      (open.includes(def.key) ? ' open' : '') +
      '><summary><span class="field-row-name">' +
      esc(def.label) +
      '</span><span class="field-row-value">' +
      esc(modelRouteSummary(settings, route)) +
      '</span></summary><div class="field-row-body"><div class="model-route-controls"><select id="s-route-' +
      def.key +
      '-provider" class="model-route-provider" onchange="changeRouteProvider(' +
      jsArg(def.key) +
      ')" aria-label="' +
      escAttr(def.label) +
      '供应商">' +
      routeProviderOptions(providerId) +
      '</select><select id="s-route-' +
      def.key +
      '-model" class="model-route-model" onchange="captureModelPresetForm()" aria-label="' +
      escAttr(def.label) +
      '模型">' +
      routeModelOptions(providerId, route.model) +
      '</select>' +
      thinking +
      '</div><div class="ui-actions"><button type="button" id="s-route-' +
      def.key +
      '-detect" class="btn text sm accent" data-probe-slot="' +
      escAttr(def.key) +
      '" onclick="detectRouteModels(' +
      jsArg(def.key) +
      ')">检测模型</button><button type="button" id="s-route-' +
      def.key +
      '-test" class="btn text sm accent" data-probe-slot="' +
      escAttr(def.key) +
      '" onclick="testRouteConnectivity(' +
      jsArg(def.key) +
      ')">测试</button></div><small class="model-route-status" id="s-route-' +
      def.key +
      '-status" aria-live="polite"></small></div></details>'
    );
  }).join('');
  if (typeof syncProviderProbeButtons === 'function') syncProviderProbeButtons();
}
function selectProviderForEditing() {
  if (typeof cancelGrokSubscriptionLogin === 'function') cancelGrokSubscriptionLogin();
  var settings = providerFormSettings(),
    previous = settings && settings.activeProviderId;
  captureProviderForm(previous);
  captureModelPresetForm();
  settings.activeProviderId = $('s-provider-select').value;
  renderProviderEditor();
  renderModelPresetForm();
}
// The pick list under the model field shows what one detection found for the provider being edited.
function showDetectedModels(ids) {
  var box = $('api-model-results');
  if (!box) return;
  box.innerHTML = ids
    .map(function (id) {
      return (
        '<button type="button" class="api-model-option" onclick="chooseDetectedModel(this)" data-model="' +
        escAttr(id) +
        '">' +
        esc(id) +
        '</button>'
      );
    })
    .join('');
  box.style.display = 'grid';
}
// Whichever way the form comes to edit another provider or another type, running probes, the pick list and
// the status line all belong to the one it left: none of them may report into, or be picked for, the new one.
let _editedProviderKey = '';
function noteEditedProvider(provider) {
  var key = JSON.stringify([provider.id, provider.protocol]);
  if (key === _editedProviderKey) return;
  _editedProviderKey = key;
  if (typeof cancelProviderProbes === 'function') cancelProviderProbes();
  var box = $('api-model-results');
  if (!box) return;
  box.innerHTML = '';
  box.style.display = 'none';
  setApiTestStatus('', '');
}
function renderProviderEditor() {
  if (!D || !D.settings || !$('s-provider-select')) return;
  syncProviderDraftWithSettings();
  var settings = providerFormSettings();
  ensureProviderSettings(settings);
  var provider = activeProviderForSettings(settings),
    select = $('s-provider-select');
  select.innerHTML = settings.providers
    .filter(function (p) {
      return p.enabled !== false;
    })
    .map(function (p) {
      return (
        '<option value="' +
        escAttr(p.id) +
        '"' +
        (p.id === provider.id ? ' selected' : '') +
        '>' +
        esc(p.name) +
        '</option>'
      );
    })
    .join('');
  noteEditedProvider(provider);
  if ($('s-provider-name')) $('s-provider-name').value = provider.name;
  var protocolSelect = $('s-provider-protocol');
  if (protocolSelect) {
    if (!protocolSelect.options.length)
      protocolSelect.innerHTML = PROVIDER_PROTOCOLS.map(function (row) {
        return '<option value="' + escAttr(row.key) + '">' + esc(row.label) + '</option>';
      }).join('');
    protocolSelect.value = provider.protocol;
  }
  renderProviderApiUrlHint(provider.protocol);
  if ($('s-api-url')) $('s-api-url').value = provider.apiUrl;
  if ($('s-api-key')) $('s-api-key').value = providerActiveApiKey(provider);
  if ($('s-model')) $('s-model').value = provider.model;
  if ($('s-prompt-post-processing'))
    $('s-prompt-post-processing').value = normalizePromptPostProcessing(provider.promptPostProcessing);
  renderProviderAntiFilterFields(provider);
  if (typeof stscriptPromptFeatureRenderUi === 'function') stscriptPromptFeatureRenderUi();
  renderGrokSubscription();
}
function renderProviderAntiFilterFields(provider) {
  var panel = $('s-provider-antifilter-panel'),
    supported = !!(provider && providerSupportsToolAntiFilter(provider.protocol));
  if (panel) panel.hidden = !supported;
  if ($('s-context-in-tool')) $('s-context-in-tool').checked = supported && provider.contextInToolDescription === true;
  if ($('s-tool-output-channel')) $('s-tool-output-channel').checked = supported && provider.toolOutputChannel === true;
}
function renderProviderApiUrlHint(protocol) {
  var input = $('s-api-url'),
    hint = $('s-api-url-hint'),
    official = providerProtocolDefaultApiUrl(protocol),
    endpoint = protocol === 'anthropic' ? '/messages' : protocol === 'gemini' ? '/models/…' : '/chat/completions';
  if (input) input.placeholder = official || 'https://api.example.com/v1';
  if (hint)
    hint.textContent =
      (official
        ? '官方地址为 ' +
          official +
          '；中转站可只填域名，缺少版本段时自动补 /' +
          providerProtocolVersionSegment(protocol)
        : '填到版本路径为止，例如 …/v1') +
      '；对话请求发往其下的 ' +
      endpoint +
      '。';
}
// Switching type swaps in the new official address unless the user has typed their own.
function changeProviderProtocol() {
  cancelGrokSubscriptionLogin();
  var provider = editingProviderRecord(),
    select = $('s-provider-protocol'),
    input = $('s-api-url');
  if (!provider || !select) return;
  var current = normalizeApiBase(input ? input.value : provider.apiUrl);
  if (input && (!current || current === providerProtocolDefaultApiUrl(provider.protocol)))
    input.value = providerProtocolDefaultApiUrl(select.value);
  provider = captureProviderForm(provider.id);
  noteEditedProvider(provider);
  renderProviderApiUrlHint(provider.protocol);
  renderProviderAntiFilterFields(provider);
  if (select.value === 'grok-subscription') {
    if (input) input.value = provider.apiUrl;
    provider.model = '';
    provider.models = [];
    if ($('s-model')) $('s-model').value = '';
  }
  renderGrokSubscription();
}
async function addApiProvider() {
  if (blockDuringGeneration('新增供应商')) return;
  captureProviderForm();
  var name = await appInput('', '新供应商', '新增供应商', '供应商名称', {
    okText: '添加供应商',
  });
  if (!name) return;
  var settings = providerFormSettings(),
    provider = normalizeProviderRecord(
      {
        id: 'provider_' + uid(),
        name: name,
        protocol: 'openai',
        apiUrl: '',
        apiKey: '',
        apiKeys: [],
        activeApiKeyId: '',
        model: '',
        models: [],
        promptPostProcessing: 'none',
      },
      settings.providers.length
    );
  settings.providers.push(provider);
  settings.activeProviderId = provider.id;
  renderProviderEditor();
  renderModelPresetForm();
}
// A route's model belongs to the provider it names, so both go together; left behind, the model would be
// asked of whichever provider the route falls back to.
function dropProviderRoutes(settings, providerId) {
  (settings.modelPresets || []).forEach(function (preset) {
    var routes = (preset && preset.routes) || {};
    Object.keys(routes).forEach(function (key) {
      if (!routes[key] || routes[key].providerId !== providerId) return;
      delete routes[key].providerId;
      delete routes[key].model;
      if (!Object.keys(routes[key]).length) delete routes[key];
    });
  });
}
async function deleteApiProvider() {
  if (blockDuringGeneration('删除供应商')) return;
  captureProviderForm();
  var settings = providerFormSettings();
  if (settings.providers.length <= 1) {
    toast('至少保留一个供应商', 'info');
    return;
  }
  var provider = activeProviderForSettings(settings);
  if (
    !(await appConfirm(
      '删除供应商“' + provider.name + '”？已保存的地址、模型和本机密钥都会从本地设置中移除。',
      '删除供应商',
      '删除'
    ))
  )
    return;
  settings = providerFormSettings();
  cancelGrokSubscriptionLogin();
  settings.providers = settings.providers.filter(function (p) {
    return p.id !== provider.id;
  });
  dropProviderRoutes(settings, provider.id);
  settings.activeProviderId = settings.providers[0].id;
  renderProviderEditor();
  renderModelPresetForm();
}
async function addModelPreset() {
  if (blockDuringGeneration('新增任务模型方案')) return;
  captureProviderForm();
  captureModelPresetForm();
  var name = await appInput('', '新方案', '新增任务模型方案', '方案名称', { okText: '添加方案' });
  if (!name) return;
  var settings = providerFormSettings(),
    preset = { id: 'preset_' + uid(), name: name, routes: {} };
  settings.modelPresets.push(preset);
  settings.activeModelPresetId = preset.id;
  renderModelPresetForm();
}
async function deleteModelPreset() {
  if (blockDuringGeneration('删除任务模型方案')) return;
  captureModelPresetForm();
  var settings = providerFormSettings();
  if (settings.modelPresets.length <= 1) {
    toast('至少保留一个任务模型方案', 'info');
    return;
  }
  var preset = activeModelPresetForSettings(settings);
  if (!(await appConfirm('删除方案“' + preset.name + '”？', '删除任务模型方案', '删除'))) return;
  settings = providerFormSettings();
  settings.modelPresets = settings.modelPresets.filter(function (p) {
    return p.id !== preset.id;
  });
  settings.activeModelPresetId = settings.modelPresets[0].id;
  renderModelPresetForm();
}
function selectModelPresetForEditing() {
  captureModelPresetForm();
  providerFormSettings().activeModelPresetId = $('s-model-preset-select').value;
  renderModelPresetForm();
}

function defaults() {
  return {
    characters: [],
    currentCharId: null,
    chats: {},
    worldBook: {
      categories: [],
      scan_depth: 20,
      token_budget: 0,
      recursive: false,
      case_sensitive: false,
      activeCategoryId: '',
      globalCategoryIds: [],
    },
    personas: [],
    activePersonaId: null,
    wheelSchemes: [],
    risuModules: [],
    settings: {
      embeddingEnabled: false,
      vectorChatsEnabled: true,
      embeddingApiUrl: '',
      embeddingApiKey: '',
      embeddingModel: 'embedding-3',
      embeddingDimensions: 0,
      providers: [makeDefaultProvider()],
      activeProviderId: 'provider_default',
      modelPresets: [{ id: 'preset_default', name: '默认方案', routes: {} }],
      activeModelPresetId: 'preset_default',
      activeConnectionProfileId: '',
      imageSources: [],
      activeImageSourceId: '',
      assistantPromptOverrides: {},
      maxContextTokens: 0,
      authorsNote: DEFAULT_AUTHORS_NOTE,
      anDepth: 2,
      anFreq: 2,
      chatCompletionPresets: [],
      activeChatCompletionPresetName: '',
      chatCompletionPresetInUse: null,
      presetEmbeddedTasksEnabled: false,
      regexScripts: [],
      regexPresets: [],
      activeRegexPresetId: '',
      useMemory: true,
      maxExampleTokens: 0,
      recentMsgLimit: 10,
      summaryTokenLimit: 0,
      autoSummaryEvery: 30,
      memoryQueryMessageLimit: 6,
      memoryRetrievalTokenBudget: 0,
      maxTokens: 0,
      styleAuditMaxTokens: TASK_MAX_TOKEN_DEFAULTS.styleAuditMaxTokens,
      wheelSchemeMaxTokens: TASK_MAX_TOKEN_DEFAULTS.wheelSchemeMaxTokens,
      showThinking: true,
      streamOutput: true,
      replyNotice: true,
      reasoningEffort: 'auto',
      innerOS: false,
      themeMode: 'auto',
      messageStyle: 'bubble',
      immersiveBackgroundBlur: IMMERSIVE_BACKGROUND_BLUR_DEFAULT,
      soundVolume: SOUND_VOLUME_DEFAULT,
      styleAuditEnabled: false,
      worldBookLocalizationBatchSize: WORLD_BOOK_LOCALIZATION_BATCH_SIZE.fallback,
      lastRequestUsage: null,
    },
  };
}
let D = null;
let _persistenceBlocked = false;
var _styleAuditStates = {};
var _styleAuditLastStatus = null;
function styleAuditStateKey(charId, sessionId) {
  return JSON.stringify([String(charId || ''), String(sessionId || '')]);
}
function styleAuditSessionFor(charId, sessionId) {
  var box = D && D.chats && D.chats[charId];
  return box && Array.isArray(box.sessions)
    ? box.sessions.find(function (session) {
        return session && session.id === sessionId;
      })
    : null;
}
function styleAuditVisibleReplies(session) {
  return (session && Array.isArray(session.msgs) ? session.msgs : [])
    .filter(function (message) {
      return message && message.role === 'assistant';
    })
    .map(function (message) {
      var visible =
        typeof splitAssistantResponseText === 'function'
          ? splitAssistantResponseText(message.content).content
          : String(message.content || '');
      return String(visible || '').trim();
    })
    .filter(Boolean)
    .slice(-3);
}
function buildStyleAuditMessages(session, char) {
  var replies = styleAuditVisibleReplies(session, char);
  if (!replies.length) return null;
  return [
    { role: 'system', content: assistantPromptText('styleAudit', 'review') },
    {
      role: 'user',
      content:
        '以下是助手最近3条回复的正文：\n\n' +
        replies
          .map(function (text, index) {
            return '【回复' + (index + 1) + '】\n' + text;
          })
          .join('\n\n'),
    },
  ];
}
function parseStyleAuditResult(result) {
  var content = String((result && result.content) || ''),
    visible =
      typeof splitAssistantResponseText === 'function' ? splitAssistantResponseText(content).content : content,
    text = String(visible || '')
      .trim()
      .replace(/[\r\n]+/g, ' ');
  if (text === '无问题') return { valid: true, hint: '' };
  if (!text) return { valid: false, hint: '', reason: '模型没有返回可用内容' };
  return { valid: true, hint: text };
}
function styleAuditFailureReason(error) {
  var message = String((error && error.message) || ''),
    status = Number(error && error.status) || 0;
  if (status === 429) return '请求过于频繁';
  if (status === 408 || status === 504) return '等待模型超时';
  if (status >= 500) return '供应商服务异常';
  if (status) return '供应商没有接受请求，可到「设置 → 供应商与连接」点「测试」看原因';
  if (/长度上限/.test(message)) return '写到长度上限就断了，可在「设置 → 参数」把「文风检查上限」设大一些';
  if (/没有返回/.test(message)) return '模型没有返回可用内容';
  if (/超时|太久/.test(message)) return '等待模型超时';
  if (/网络/.test(message)) return '网络连接异常';
  if (/API Key|API 地址|选择模型/.test(message)) return '接口还没有配置好，可到「设置 → 供应商与连接」补全';
  return '模型检查失败';
}
function formatStyleAuditStatusAge(savedAt) {
  var elapsed = Math.max(0, Date.now() - (Number(savedAt) || 0)),
    minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return '约 ' + minutes + ' 分钟前';
  var hours = Math.floor(minutes / 60);
  return hours < 24 ? '约 ' + hours + ' 小时前' : '较早';
}
function renderStyleAuditStatus() {
  var node = typeof $ === 'function' ? $('style-audit-status') : null;
  if (!node) return;
  var status = _styleAuditLastStatus;
  if (!status || !(D && D.settings && D.settings.styleAuditEnabled === true)) {
    node.textContent = '';
    node.hidden = true;
    node.className = 'style-audit-status';
    return;
  }
  var prefix =
    status.kind === 'ok'
      ? '无问题'
      : status.kind === 'suggestion'
        ? '已建议：' + status.text
        : '未完成（' + status.text + '）';
  node.textContent = prefix + ' · 检查了 ' + status.replyCount + ' 条 · ' + formatStyleAuditStatusAge(status.savedAt);
  node.className =
    'style-audit-status ' + (status.kind === 'failure' ? 'err' : status.kind === 'ok' ? 'ok' : 'suggestion');
  node.hidden = false;
}
function setStyleAuditLastStatus(kind, text, replyCount) {
  _styleAuditLastStatus = {
    kind: kind,
    text: String(text || ''),
    replyCount: Math.max(1, Number(replyCount) || 1),
    savedAt: Date.now(),
  };
  renderStyleAuditStatus();
}
// Without `keys`, every conversation's.
function clearStyleAuditStates(keys) {
  (keys || Object.keys(_styleAuditStates)).forEach(function (key) {
    var state = _styleAuditStates[key];
    if (state && state.controller && typeof state.controller.abort === 'function') state.controller.abort();
    delete _styleAuditStates[key];
  });
  if (keys) return;
  _styleAuditLastStatus = null;
  renderStyleAuditStatus();
}
// `settings` defaults to the saved settings; the Prompt Manager preview passes its draft candidate.
function styleAuditHintForSession(charId, sessionId, settings) {
  var source = settings || (D && D.settings);
  if (!(source && source.styleAuditEnabled === true)) return '';
  var state = _styleAuditStates[styleAuditStateKey(charId, sessionId)];
  return String((state && state.hint) || '');
}
function takeStyleAuditHintForSession(charId, sessionId) {
  var key = styleAuditStateKey(charId, sessionId),
    state = _styleAuditStates[key],
    hint = styleAuditHintForSession(charId, sessionId);
  if (hint && state) state.hint = '';
  return hint;
}
function startStyleAuditForSession(charId, sessionId) {
  if (!(D && D.settings && D.settings.styleAuditEnabled === true)) return false;
  var session = styleAuditSessionFor(charId, sessionId),
    char =
      (D && Array.isArray(D.characters) ? D.characters : []).find(function (row) {
        return row && String(row.id) === String(charId);
      }) || null;
  if (!session) return false;
  var key = styleAuditStateKey(charId, sessionId),
    state = _styleAuditStates[key] || { hint: '', inFlight: false, controller: null };
  if (state.inFlight) return false;
  var replyCount = styleAuditVisibleReplies(session, char).length;
  if (replyCount < 3) return false;
  var messages = buildStyleAuditMessages(session, char);
  if (!messages) return false;
  state.inFlight = true;
  state.controller = new AbortController();
  _styleAuditStates[key] = state;
  Promise.resolve()
    .then(function () {
      return callDeepSeek(
        messages,
        null,
        Object.assign(modelRouteRequestOptions('styleAudit'), {
          route: 'styleAudit',
          transient: true,
          nonStream: true,
          noRetry: true,
          controller: state.controller,
          maxTokens: taskMaxTokens('styleAuditMaxTokens'),
          ignoreUserMaxTokens: true,
        })
      );
    })
    .then(function (result) {
      if (!(D && D.settings && D.settings.styleAuditEnabled === true) || _styleAuditStates[key] !== state) return;
      if (!styleAuditSessionFor(charId, sessionId)) {
        delete _styleAuditStates[key];
        return;
      }
      var parsed = parseStyleAuditResult(result);
      if (parsed.valid) {
        state.hint = parsed.hint;
        setStyleAuditLastStatus(parsed.hint ? 'suggestion' : 'ok', parsed.hint, replyCount);
      } else setStyleAuditLastStatus('failure', parsed.reason, replyCount);
    })
    .catch(function (error) {
      if (
        D &&
        D.settings &&
        D.settings.styleAuditEnabled === true &&
        _styleAuditStates[key] === state &&
        !(state.controller && state.controller.signal.aborted)
      )
        setStyleAuditLastStatus('failure', styleAuditFailureReason(error), replyCount);
    })
    .finally(function () {
      if (_styleAuditStates[key] === state) {
        state.inFlight = false;
        state.controller = null;
      }
    });
  return true;
}
let _storageHealth = {
  source: '尚未读取',
  lastSaveAt: 0,
  lastSaveMode: '尚未保存',
  lastError: '',
  readOnlyFallback: false,
};
function renderStorageHealthStatus() {
  var banner = document.getElementById('storage-health-banner');
  if (!banner) return;
  banner.hidden =
    !_storageHealth.readOnlyFallback && _storageHealth.lastSaveMode !== '本地恢复快照' && !_pendingPrimarySections.size;
  var title = banner.querySelector('strong'),
    detail = banner.querySelector('span');
  if (title)
    title.textContent = _storageHealth.readOnlyFallback ? '本地数据没能读取，当前显示恢复快照' : '修改暂未保存成功';
  if (detail)
    detail.textContent = _storageHealth.readOnlyFallback
      ? '为免覆盖原有数据，现在不写入修改。点「重新尝试保存」并确认后，才会用这份快照覆盖原数据。'
      : '内容已临时保留在本机。请点「重新尝试保存」，成功前不要清除应用数据。';
}
async function retryPendingPrimarySave() {
  var button = document.querySelector('#storage-health-banner button'),
    releasedReadOnly = false;
  if (button) button.disabled = true;
  if (_storageHealth.readOnlyFallback) {
    var confirmed =
      typeof appConfirm === 'function'
        ? await appConfirm(
            '上次没能读取本地数据，现在显示的是恢复快照；确认后将用这份快照覆盖原数据。',
            '恢复写入',
            '覆盖原数据'
          )
        : true;
    if (!confirmed) {
      if (button) button.disabled = false;
      return;
    }
    releasedReadOnly = true;
    _storageHealth.readOnlyFallback = false;
    ALL_SAVE_SECTIONS.forEach(function (section) {
      _pendingPrimarySections.add(section);
    });
    renderStorageHealthStatus();
  }
  try {
    await flushPendingSave();
    if (_pendingPrimarySections.size) throw new Error('内容继续临时保留在本机');
    toast('保存已恢复正常，之前的内容已写入', 'ok');
    if (releasedReadOnly)
      showStoredAvatars();
    // 只读期间草稿只读进了内存，恢复写入后再按当前数据核对并自动保存。
    if (releasedReadOnly && typeof settleLoadedStreamDrafts === 'function')
      settleLoadedStreamDrafts().then(
        function (settled) {
          if (settled && typeof renderChat === 'function') renderChat();
        },
        function () {}
      );
  } catch (error) {
    // 覆盖没有成功，只读保护必须挂回去，否则后续自动保存会把这份快照写进数据库。
    if (releasedReadOnly) _storageHealth.readOnlyFallback = true;
    toast('仍未保存成功：' + String((error && error.message) || error), 'err');
  } finally {
    if (button) button.disabled = false;
    renderStorageHealthStatus();
  }
}

function mergeLoadedData(source) {
  source = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  var data = deepMerge(defaults(), source);
  restoreScriptWorldBookSettings(data.worldBook);
  return data;
}
// `worldBook.scriptSettings` holds what running card scripts changed: per stored setting, its value before and after and
// the script library that changed it. A library drops its records when it ends, so one that is still there at the start
// was left by an app that was closed first. A setting the user changed since stays. `token` undoes one library only.
function restoreScriptWorldBookSettings(worldBook, token) {
  var changes = objectRecord(worldBook && worldBook.scriptSettings);
  if (!changes) return;
  Object.keys(changes).forEach(function (key) {
    var change = changes[key];
    if (token !== undefined && change.token !== token) return;
    delete changes[key];
    if (worldBook[key] !== change.after) return;
    if (change.before === undefined) delete worldBook[key];
    else worldBook[key] = change.before;
  });
  if (!Object.keys(changes).length) delete worldBook.scriptSettings;
}
const SNAPSHOT_BINARY_ENCODING = 'yeyu-binary-sidecar-v1';
function snapshotBytesToBase64(value) {
  var bytes = value instanceof Uint8Array ? value : new Uint8Array(value),
    chunks = [];
  for (var offset = 0; offset < bytes.length; offset += 24576)
    chunks.push(btoa(String.fromCharCode.apply(null, bytes.subarray(offset, Math.min(bytes.length, offset + 24576)))));
  return chunks.join('');
}
function snapshotBase64ToBytes(value) {
  var raw = atob(String(value || '')),
    bytes = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
function captureRecoverySnapshot(value, active, path, binary) {
  if (value instanceof Uint8Array) {
    binary.push({ path: path, kind: 'Uint8Array', bytes: new Uint8Array(value) });
    return null;
  }
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    binary.push({ path: path, kind: 'Blob', type: String(value.type || ''), blob: value });
    return null;
  }
  if (value === null || typeof value !== 'object') return value;
  if (active.has(value)) throw new TypeError('数据包含循环对象引用，无法写入恢复快照');
  active.add(value);
  try {
    if (Array.isArray(value)) {
      var arrayOut = new Array(value.length);
      for (var index = 0; index < value.length; index++)
        if (Object.prototype.hasOwnProperty.call(value, index))
          arrayOut[index] = captureRecoverySnapshot(value[index], active, path.concat(index), binary);
      return arrayOut;
    }
    if (typeof value.toJSON === 'function') return captureRecoverySnapshot(value.toJSON(), active, path, binary);
    var out = {};
    for (var keys = Object.keys(value), i = 0; i < keys.length; i++)
      out[keys[i]] = captureRecoverySnapshot(value[keys[i]], active, path.concat(keys[i]), binary);
    return out;
  } finally {
    active.delete(value);
  }
}
async function stringifyRecoverySnapshot(value) {
  var pending = [],
    captured = captureRecoverySnapshot(value, new WeakSet(), [], pending),
    binary = [];
  for (var i = 0; i < pending.length; i++) {
    var row = pending[i],
      bytes = row.kind === 'Blob' ? new Uint8Array(await row.blob.arrayBuffer()) : row.bytes,
      encoded = { path: row.path, kind: row.kind, base64: snapshotBytesToBase64(bytes) };
    if (row.kind === 'Blob') encoded.type = row.type;
    binary.push(encoded);
  }
  return { snapshot: JSON.stringify(captured), binary: binary };
}
function restoreRecoverySnapshotBinary(value, binary) {
  // An entry is exactly {path, kind, base64} plus a Blob's type, with a non-empty path.
  function validEntry(row) {
    if (
      !row ||
      typeof row !== 'object' ||
      !Array.isArray(row.path) ||
      !row.path.length ||
      typeof row.base64 !== 'string' ||
      (row.kind !== 'Uint8Array' && row.kind !== 'Blob') ||
      (row.kind === 'Blob' && typeof row.type !== 'string')
    )
      return false;
    var expected = row.kind === 'Blob' ? ['base64', 'kind', 'path', 'type'] : ['base64', 'kind', 'path'],
      keys = Object.keys(row).sort();
    expected.sort();
    return (
      keys.length === expected.length &&
      keys.every(function (key, index) {
        return key === expected[index];
      })
    );
  }
  function arrayIndex(target, key) {
    return Array.isArray(target) && Number.isInteger(key) && key >= 0 && key < target.length;
  }
  function ownStringKey(target, key) {
    return (
      !!target &&
      typeof target === 'object' &&
      typeof key === 'string' &&
      Object.prototype.hasOwnProperty.call(target, key)
    );
  }
  if (!Array.isArray(binary)) throw new Error('恢复快照的二进制索引无效');
  var seen = new Set();
  binary.forEach(function (row) {
    if (!validEntry(row)) throw new Error('恢复快照的二进制条目无效');
    var pathKey = JSON.stringify(row.path);
    if (seen.has(pathKey)) throw new Error('恢复快照的二进制路径重复');
    seen.add(pathKey);
    var target = value;
    for (var i = 0; i < row.path.length - 1; i++) {
      var segment = row.path[i];
      if (!arrayIndex(target, segment) && !ownStringKey(target, segment)) throw new Error('恢复快照的二进制路径无效');
      target = target[segment];
    }
    var last = row.path[row.path.length - 1];
    // The placeholder is an array element or an object's own key, never an array's string key.
    var validArray = arrayIndex(target, last),
      validObject = !Array.isArray(target) && ownStringKey(target, last);
    if ((!validArray && !validObject) || target[last] !== null) throw new Error('恢复快照的二进制占位无效');
    var bytes = snapshotBase64ToBytes(row.base64);
    target[last] = row.kind === 'Blob' ? new Blob([bytes], { type: row.type }) : bytes;
  });
  return value;
}
// The recovery snapshot is shared by every page of the app, and only the page opened last may touch it: an earlier one
// would put its older library over what has been saved since, or take away the only copy the newer page could write.
var RECOVERY_OWNER_KEY = 'yeyu_page';
try {
  // Scripts of a page opened earlier may run later. An owner from the future is from before the clock was set back.
  let owner = Number(localStorage.getItem(RECOVERY_OWNER_KEY));
  if (owner <= performance.timeOrigin || owner > Date.now())
    localStorage.setItem(RECOVERY_OWNER_KEY, String(performance.timeOrigin));
} catch {
  // Without room for this there is none for a snapshot either.
}
function ownsRecoverySnapshot() {
  var owner = localStorage.getItem(RECOVERY_OWNER_KEY);
  return !owner || owner === String(performance.timeOrigin);
}
function removeFallbackSnapshot() {
  try {
    if (ownsRecoverySnapshot()) localStorage.removeItem(FALLBACK_KEY);
  } catch {
    // Storage is unavailable or full; this state is optional.
  }
}
// Reads the stored portraits that `items` name but do not hold yet, one after another so that nothing else has to
// wait behind them, and answers with the items that got theirs. A failed read leaves a portrait blank.
async function attachStoredAvatars(items) {
  var attached = [];
  for (const item of items) {
    const key = item && item._media && item._media.avatar_image,
      wanted = () => item._media.avatar_image === key && !item.avatar_image && !(item._mediaBlobs || {}).avatar_image;
    if (!key || !wanted()) continue;
    try {
      const blob = await window.YeyuRepository.loadMediaBlob(key);
      if (!blob || !item._media || !wanted()) continue;
      item._mediaBlobs = Object.assign({}, item._mediaBlobs, { avatar_image: blob });
      attached.push(item);
    } catch (error) {
      console.warn('头像读取失败', error);
    }
  }
  return attached;
}
// The library opens with the open character's portrait and the personas'; all others follow once the page stands.
async function showStoredAvatars() {
  var attached = await attachStoredAvatars(D.characters.concat(D.personas));
  if (!attached.length) return;
  renderCharList();
  renderPersonaList();
  if (attached.includes(getChar())) updateChatUI();
}
async function loadDataAsync() {
  // The save-failure snapshot in localStorage: its raw text, and the data it holds once parsed. A snapshot
  // that cannot be read is reported in `error` rather than thrown.
  function readFallbackSnapshot() {
    var fallback = { raw: undefined, candidate: null, error: null };
    try {
      fallback.raw = localStorage.getItem(FALLBACK_KEY);
      if (fallback.raw) {
        var fallbackBox = JSON.parse(fallback.raw),
          fallbackData = JSON.parse(fallbackBox.snapshot || '');
        var fallbackDataMerged = mergeLoadedData(fallbackData);
        if (fallbackBox.encoding === SNAPSHOT_BINARY_ENCODING)
          fallbackDataMerged = restoreRecoverySnapshotBinary(fallbackDataMerged, fallbackBox.binary);
        fallback.candidate = {
          data: fallbackDataMerged,
          savedAt: Math.max(0, Number(fallbackBox.savedAt) || 0),
          clearedStreamDraftIds: fallbackBox.clearedStreamDraftIds || [],
          // Which conversations the snapshot holds; snapshots written before conversations were read on demand hold all.
          chatHeld:
            fallbackBox.chatHeld && typeof fallbackBox.chatHeld === 'object' ? fallbackBox.chatHeld : 'complete',
        };
      }
    } catch (e) {
      fallback.error = e;
      console.warn('保存失败恢复快照不可用', e);
    }
    return fallback;
  }
  // Starts from the save-failure snapshot.
  // 只有主仓库读取成功、确认快照更新时才自动补写；读取异常时整体只读，避免用旧快照覆盖可能更完整的数据库。
  function adoptFallbackSnapshot(candidate, repositoryError) {
    _storageHealth.source = '本地恢复快照';
    if (window.YeyuRepository) window.YeyuRepository.adoptHeldChatState(candidate.chatHeld, candidate.data);
    (Array.isArray(candidate.clearedStreamDraftIds) ? candidate.clearedStreamDraftIds : []).forEach(function (value) {
      var id = String(value || '').trim();
      if (id && id.length <= 160) _pendingPrimaryStreamDraftClearIds.add(id);
    });
    if (repositoryError) _storageHealth.readOnlyFallback = true;
    else
      ALL_SAVE_SECTIONS.forEach(function (section) {
        _pendingPrimarySections.add(section);
      });
    return candidate.data;
  }
  _storageHealth.readOnlyFallback = false;
  var repositoryError = null,
    fallback = readFallbackSnapshot(),
    fallbackCandidate = fallback.candidate,
    loaded;
  try {
    if (!window.YeyuRepository) throw new Error('本地存储模块没有加载，无法读取数据，请重新打开应用');
    loaded = await window.YeyuRepository.load({ normalizeSession: sanitizeLoadedSession });
    if (
      loaded &&
      loaded.data &&
      (!fallbackCandidate || Math.max(0, Number(loaded.updatedAt) || 0) >= fallbackCandidate.savedAt)
    ) {
      _storageHealth.source = '本机数据';
      if (fallbackCandidate) removeFallbackSnapshot();
      return mergeLoadedData(loaded.data);
    }
  } catch (e) {
    repositoryError = e;
    console.warn('结构化仓库读取失败，尝试本地回退', e);
  }
  if (fallbackCandidate) {
    return adoptFallbackSnapshot(fallbackCandidate, repositoryError);
  }
  if (repositoryError || fallback.error) {
    var readError = new Error('本地数据读取失败，为避免覆盖原数据已停止写入');
    readError.cause = repositoryError || fallback.error;
    readError.storageReadFailed = true;
    if (!repositoryError && loaded === null && fallback.error) readError.restartRecoverySnapshot = fallback.raw;
    throw readError;
  }
  _storageHealth.source = '首次启动默认数据';
  return defaults();
}

let _saveDirty = false,
  _saveDrainPromise = null,
  _saveActivePromise = null,
  _saveFlushRequested = false,
  _saveTimer = 0,
  _saveIdleHandle = 0,
  _saveRunning = false,
  _saveResolve = null,
  _saveReject = null,
  _saveMutationRevision = 0;
const _saveSections = new Set(),
  _pendingPrimarySections = new Set(),
  _pendingPrimaryStreamDraftClearIds = new Set(),
  _pendingStreamDraftClearIds = new Set();
// What the next save moves into or out of the recycle bin ({put, remove} as YeyuRepository.save takes it). It is asked
// for in the same turn that changes the library, so whoever reads the library finds it here.
let _pendingRecycle = { put: [], remove: [] };
function addPendingRecycle(change) {
  _pendingRecycle.put = _pendingRecycle.put.concat((change && change.put) || []);
  _pendingRecycle.remove = _pendingRecycle.remove.concat((change && change.remove) || []);
}
function takePendingRecycle() {
  var taken = _pendingRecycle;
  _pendingRecycle = { put: [], remove: [] };
  return taken.put.length || taken.remove.length ? taken : null;
}
function saveRefusedError() {
  return new Error('没能写入本机存储，可能是手机空间不足，请清理后再试');
}
// Everything asked for so far, as one save.
function takeSaveBatch() {
  var batch = {
    promise: _saveDrainPromise,
    resolve: _saveResolve,
    reject: _saveReject,
    sections: Array.from(new Set([..._pendingPrimarySections, ..._saveSections])),
    clearStreamDraftIds: Array.from(new Set([..._pendingPrimaryStreamDraftClearIds, ..._pendingStreamDraftClearIds])),
    recycle: takePendingRecycle(),
  };
  // What is told of a save is what it wrote, whatever has changed again since.
  batch.changes = hostChangesTake(batch.sections);
  _saveDrainPromise = null;
  _saveResolve = null;
  _saveReject = null;
  _saveSections.clear();
  _pendingStreamDraftClearIds.clear();
  _saveDirty = false;
  return batch;
}
function keepSectionsPending(sections) {
  sections.forEach(function (section) {
    _pendingPrimarySections.add(section);
  });
}
// The recovery snapshot has no recycle bin, so what was to move there is refused, and its callers put it back into the
// library, before a snapshot is taken of it.
function recyclePending() {
  return _pendingRecycle.put.length > 0 || _pendingRecycle.remove.length > 0;
}
async function refusePendingRecycle() {
  var refused = takeSaveBatch();
  keepSectionsPending(refused.sections);
  if (refused.reject) refused.reject(saveRefusedError());
  await new Promise(function (resolve) {
    setTimeout(resolve, 0);
  });
}
// Saves the library: `take` gives the batch the save belongs to, once the library is read. False when only a recovery
// snapshot could be written.
async function writeSnapshot(take, onFallbackSaved) {
  if (_persistenceBlocked) throw new Error('现在只能查看恢复快照，修改没有写入。请先点顶部的「重新尝试保存」');
  try {
    if (!window.YeyuRepository || typeof window.YeyuRepository.save !== 'function')
      throw new Error('本地存储模块没有加载，未能保存，请重新打开应用');
    await window.YeyuRepository.save(D, { take: take });
    removeFallbackSnapshot();
    _storageHealth.lastSaveAt = Date.now();
    _storageHealth.lastSaveMode = '已保存';
    _storageHealth.lastError = '';
    if (typeof renderStorageHealthStatus === 'function') renderStorageHealthStatus();
    return true;
  } catch (primaryError) {
    var batch = take();
    // The snapshot has no recycle bin: what was to move there would be nowhere. The caller puts it back instead.
    if (batch.recycle) throw primaryError;
    if (primaryError && primaryError.name === 'TavernSeatError') throw primaryError;
    console.error('保存失败，使用恢复快照', primaryError);
    try {
      var fallbackSnapshot, snapshotRevision, snapshotHeld;
      do {
        // Nothing may come between the last look and the copy below.
        while (recyclePending()) await refusePendingRecycle();
        snapshotRevision = _saveMutationRevision;
        // Taken with the copy below: a box read while the snapshot encodes is not in it.
        snapshotHeld = window.YeyuRepository ? window.YeyuRepository.heldChatState() : undefined;
        var persistentData = window.YeyuRepository ? Object.assign({}, D, window.YeyuRepository.recoveryCopy(D)) : D;
        fallbackSnapshot = await stringifyRecoverySnapshot(persistentData);
      } while (snapshotRevision !== _saveMutationRevision);
      if (!ownsRecoverySnapshot()) {
        window.dispatchEvent(new Event('tavern-seat-taken'));
        throw primaryError;
      }
      localStorage.setItem(
        FALLBACK_KEY,
        JSON.stringify({
          savedAt: Date.now(),
          encoding: SNAPSHOT_BINARY_ENCODING,
          snapshot: fallbackSnapshot.snapshot,
          binary: fallbackSnapshot.binary,
          clearedStreamDraftIds: Array.from(
            new Set([
              ..._pendingPrimaryStreamDraftClearIds,
              ...batch.clearStreamDraftIds,
              ..._pendingStreamDraftClearIds,
            ])
          ),
          chatHeld: snapshotHeld,
        })
      );
      onFallbackSaved();
      _storageHealth.lastSaveAt = Date.now();
      _storageHealth.lastSaveMode = '本地恢复快照';
      _storageHealth.lastError = String((primaryError && primaryError.message) || primaryError);
      if (typeof renderStorageHealthStatus === 'function') renderStorageHealthStatus();
      return false;
    } catch (fallbackError) {
      var error = saveRefusedError();
      error.cause = fallbackError;
      throw error;
    }
  }
}
var _worldBookRevision = 0;
const ALL_SAVE_SECTIONS = ['meta', 'characters', 'personas', 'worldbook', 'sessions', 'wheels', 'risuModules'];
function normalizeSaveSections(sections) {
  if (typeof sections === 'string') sections = [sections];
  if (!Array.isArray(sections) || !sections.length) return ALL_SAVE_SECTIONS.slice();
  return sections.filter(function (k) {
    return ALL_SAVE_SECTIONS.includes(k);
  });
}
function cancelScheduledSave() {
  if (_saveTimer) {
    clearTimeout(_saveTimer);
    _saveTimer = 0;
  }
  if (_saveIdleHandle && window.cancelIdleCallback) {
    cancelIdleCallback(_saveIdleHandle);
    _saveIdleHandle = 0;
  }
}
function triggerSaveDrain() {
  if (_saveRunning || !_saveDrainPromise) return;
  cancelScheduledSave();
  if (_persistenceBlocked || _storageHealth.readOnlyFallback) {
    // 数据库读取失败后先只读展示快照，用户在降级横幅里确认前不写入任何分区。调用方收到拒绝后
    // 会回滚这次修改，所以这里不把分区标记为待补写；确认覆盖时会重新挂上全部六个分区。
    _saveSections.clear();
    _saveDirty = false;
    _pendingStreamDraftClearIds.clear();
    takePendingRecycle();
    var blockedReject = _saveReject;
    _saveDrainPromise = null;
    _saveResolve = null;
    _saveReject = null;
    _saveFlushRequested = false;
    if (typeof renderStorageHealthStatus === 'function') renderStorageHealthStatus();
    if (blockedReject) blockedReject(new Error('现在只能查看恢复快照，修改没有写入。请先点顶部的「重新尝试保存」'));
    return;
  }
  _saveRunning = true;
  (async function () {
    var batch = null;
    function take() {
      if (!batch) {
        batch = takeSaveBatch();
        _saveActivePromise = batch.promise;
      }
      return batch;
    }
    try {
      while (_saveDrainPromise) {
        batch = null;
        var primarySaved = await writeSnapshot(take, function () {
          // Freeze callers in the same synchronous turn as the successful
          // snapshot write. A later microtask belongs to the next batch.
          var joined = takeSaveBatch();
          [batch, joined].forEach(function (saved) {
            keepSectionsPending(saved.sections);
            saved.clearStreamDraftIds.forEach(function (id) {
              _pendingPrimaryStreamDraftClearIds.add(id);
            });
          });
          // The recovery snapshot was copied later than the batch was taken, and holds every section.
          batch.changes = hostChangesTake(batch.sections.concat(joined.sections));
          if (joined.resolve) joined.resolve();
        });
        var saved = take();
        if (primarySaved) {
          saved.sections.forEach(function (section) {
            _pendingPrimarySections.delete(section);
          });
          if (typeof renderStorageHealthStatus === 'function') renderStorageHealthStatus();
          saved.clearStreamDraftIds.forEach(function (id) {
            _pendingPrimaryStreamDraftClearIds.delete(id);
          });
        }
        if (saved.resolve) saved.resolve();
        hostChangesSaved(saved.changes);
      }
    } catch (e) {
      // 被拒绝的保存由调用方回滚，随它一起请求的草稿删除也作废，否则下一次保存会删掉仍受保护的草稿。
      var failed = [take(), takeSaveBatch()];
      failed.forEach(function (refused) {
        keepSectionsPending(refused.sections);
      });
      _saveDirty = true;
      if (failed[0].recycle || failed[1].recycle) retryRefusedSave();
      failed.forEach(function (refused) {
        if (refused.reject) refused.reject(e);
      });
    } finally {
      _saveActivePromise = null;
      _saveFlushRequested = false;
      _saveRunning = false;
    }
  })();
}
// A save refused for the recycle bin's sake may have carried other changes. Once its callers have taken theirs back,
// what is left is saved again, by snapshot if need be.
function retryRefusedSave() {
  setTimeout(function () {
    saveData(Array.from(_pendingPrimarySections)).catch(function () {});
  }, 0);
}
function scheduleSaveDrain() {
  cancelScheduledSave();
  _saveTimer = setTimeout(function () {
    _saveTimer = 0;
    if (_saveFlushRequested) triggerSaveDrain();
    else if (window.requestIdleCallback)
      _saveIdleHandle = requestIdleCallback(
        function () {
          _saveIdleHandle = 0;
          triggerSaveDrain();
        },
        { timeout: 1200 }
      );
    else triggerSaveDrain();
  }, 120);
}
function saveData(sections, options) {
  if (_persistenceBlocked) return Promise.reject(new Error('现在只能查看恢复快照，修改没有写入。请先点顶部的「重新尝试保存」'));
  options = options || {};
  _saveDirty = true;
  _saveMutationRevision++;
  var normalizedSections = normalizeSaveSections(sections);
  if (normalizedSections.indexOf('worldbook') >= 0) {
    var worldbookChanged =
      options.checkWorldBookChanged !== true ||
      !window.YeyuRepository ||
      typeof window.YeyuRepository.changedSections !== 'function' ||
      window.YeyuRepository.changedSections({ worldBook: D.worldBook }, ['worldbook']).includes('worldbook');
    if (worldbookChanged) _worldBookRevision++;
    else
      normalizedSections = normalizedSections.filter(function (k) {
        return k !== 'worldbook';
      });
    if (!normalizedSections.length) normalizedSections.push('meta');
  }
  normalizedSections.forEach(function (k) {
    _saveSections.add(k);
  });
  var clearIds = options.clearStreamDraftIds || options.clearStreamDraftId || [];
  (Array.isArray(clearIds) ? clearIds : [clearIds]).forEach(function (value) {
    var id = String(value || '').trim();
    if (id && id.length <= 160) _pendingStreamDraftClearIds.add(id);
  });
  addPendingRecycle(options.recycle);
  if (!_saveDrainPromise)
    _saveDrainPromise = new Promise(function (resolve, reject) {
      _saveResolve = resolve;
      _saveReject = reject;
    });
  // 排空可能同步结束并清空 _saveDrainPromise，先握住本次调用要返回的 Promise。
  var pending = _saveDrainPromise;
  if (options.urgent || _saveFlushRequested) triggerSaveDrain();
  else if (!_saveTimer && !_saveIdleHandle && !_saveRunning) scheduleSaveDrain();
  pending.catch(function () {});
  return pending;
}
function flushPendingSave() {
  if (_persistenceBlocked) {
    var blocked = Promise.reject(new Error('现在只能查看恢复快照，修改没有写入。请先点顶部的「重新尝试保存」'));
    blocked.catch(function () {});
    return blocked;
  }
  var presetPending = typeof completionPresetFlushHostWrite === 'function' ? completionPresetFlushHostWrite() : null;
  _saveFlushRequested = true;
  var appPending;
  if (
    !_saveDirty &&
    !_pendingPrimarySections.size &&
    !_pendingStreamDraftClearIds.size &&
    !_pendingPrimaryStreamDraftClearIds.size &&
    !_saveDrainPromise
  )
    appPending = _saveActivePromise || Promise.resolve();
  else {
    if (!_saveDrainPromise)
      _saveDrainPromise = new Promise(function (resolve, reject) {
        _saveResolve = resolve;
        _saveReject = reject;
      });
    _saveDirty = true;
    var drain = _saveDrainPromise,
      active = _saveActivePromise;
    triggerSaveDrain();
    drain.catch(function () {});
    appPending = active ? Promise.all([active, drain]).then(function () {}) : drain;
  }
  var pending = presetPending
    ? Promise.all([Promise.resolve(presetPending), appPending]).then(function () {})
    : appPending;
  pending.catch(function () {});
  return pending;
}
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'hidden') flushPendingSave();
});
window.addEventListener('pagehide', function () {
  flushPendingSave();
});

function deepMerge(base, src) {
  return window.YeyuPure.deepMerge(base, src);
}

function worldBookCategoryBoundCharIds(cat) {
  return trimmedUniqueStrings(Array.isArray(cat && cat.boundCharIds) ? cat.boundCharIds : []);
}
function setWorldBookCategoryBoundCharIds(cat, ids) {
  if (!cat) return [];
  cat.boundCharIds = worldBookCategoryBoundCharIds({ boundCharIds: ids });
  return cat.boundCharIds;
}

// ===== Chat Session Management =====
function createBlankSession(name, id) {
  return {
    id: id || uid(),
    name: name || '对话 1',
    msgs: [],
    created: Date.now(),
    nextMessageSeq: 1,
    _messageSeqVersion: 1,
    _directiveParseVersion: 1,
    memoryStore: makeEmptyMemoryStore(),
  };
}
// A conversation that has not begun: no message yet and its greeting not decided. Card scripts wait
// until it begins, as in SillyTavern, where a chat always opens with its greeting in place.
function sessionAwaitsGreeting(sess) {
  return !!sess && !sess.greetingChosen && !(Array.isArray(sess.msgs) && sess.msgs.length);
}
function ensureMessageSequences(sess) {
  if (!sess || !Array.isArray(sess.msgs)) return sess;
  var reserved = Object.create(null),
    seen = Object.create(null),
    max = 0,
    next = Number(sess.nextMessageSeq);
  if (!Number.isInteger(next) || next < 1) next = 1;
  reserved[heldMessageSeq(sess)] = 1;
  sess.msgs.forEach(function (msg) {
    var seq = Number(msg && msg.seq);
    if (Number.isInteger(seq) && seq > 0) {
      reserved[seq] = 1;
      max = Math.max(max, seq);
    }
  });
  next = Math.max(next, max + 1);
  sess.msgs.forEach(function (msg) {
    var seq = Number(msg && msg.seq);
    if (Number.isInteger(seq) && seq > 0 && !seen[seq]) {
      seen[seq] = 1;
      return;
    }
    while (reserved[next]) next++;
    if (msg) msg.seq = next;
    reserved[next] = 1;
    seen[next] = 1;
    next++;
  });
  sess.nextMessageSeq = next;
  sess._messageSeqVersion = 1;
  return sess;
}
function allocateMessageSeq(sess) {
  ensureMessageSequences(sess);
  var seq = sess.nextMessageSeq;
  if (seq === heldMessageSeq(sess)) seq++;
  sess.nextMessageSeq = seq + 1;
  return seq;
}
// The number the reply now being written will be saved under. Messages added meanwhile are numbered past it, so
// its row, and the interfaces running in it, are the same ones before and after the save.
var _heldMessageSeq = { session: null, seq: 0 };
function heldMessageSeq(sess) {
  return _heldMessageSeq.session === sess ? _heldMessageSeq.seq : 0;
}
function holdMessageSeq(sess) {
  if (!heldMessageSeq(sess)) _heldMessageSeq = { session: sess, seq: ensureMessageSequences(sess).nextMessageSeq };
  return _heldMessageSeq.seq;
}
function releaseHeldMessageSeq() {
  _heldMessageSeq = { session: null, seq: 0 };
}
// The held number for the message that is saved now, or the next free one when none is held.
function takeHeldMessageSeq(sess) {
  var seq = heldMessageSeq(sess);
  releaseHeldMessageSeq();
  if (!seq) return allocateMessageSeq(sess);
  sess.nextMessageSeq = Math.max(ensureMessageSequences(sess).nextMessageSeq, seq + 1);
  return seq;
}
// Conversations are read per character on demand (ensureChatBoxes); a character whose stored
// conversations were not read yet has no container, and fabricating an empty one would hide them.
// A live character's stored box that the page counts as read but D.chats no longer has (a rolled-back
// copy) is unread again, so nothing stands an empty box in for it and saves it over the stored one.
function releaseLostChatBox(charId) {
  var live = (D.characters || []).some(function (char) {
    return char && String(char.id) === String(charId);
  });
  if (!window.YeyuRepository || D.chats[charId] || !live) return;
  if (window.YeyuRepository.chatBoxStatus(charId) !== 'stored') window.YeyuRepository.releaseChatBox(charId);
}
function chatBoxUnread(charId) {
  releaseLostChatBox(charId);
  return !D.chats[charId] && !!window.YeyuRepository && window.YeyuRepository.chatBoxStatus(charId) === 'stored';
}
function chatBoxHeld(charId) {
  releaseLostChatBox(charId);
  return !window.YeyuRepository || window.YeyuRepository.chatBoxStatus(charId) === 'held';
}
var _chatBoxReads = new Map();
// Reads the stored conversations of the given characters the page does not fully hold yet.
function ensureChatBoxes(charIds) {
  var ids = Array.from(new Set((Array.isArray(charIds) ? charIds : [charIds]).filter(Boolean).map(String)));
  return Promise.all(
    ids.map(function (charId) {
      if (chatBoxHeld(charId)) return false;
      if (_chatBoxReads.has(charId)) return _chatBoxReads.get(charId);
      var read = window.YeyuRepository.loadChatBox(charId, {
        normalizeSession: sanitizeLoadedSession,
        attach: function (result) {
          attachStoredChatBox(charId, result);
        },
      }).finally(function () {
        _chatBoxReads.delete(charId);
      });
      _chatBoxReads.set(charId, read);
      return read;
    })
  ).then(function (rows) {
    return rows.some(Boolean);
  });
}
function ensureAllChatBoxes() {
  return ensureChatBoxes(window.YeyuRepository ? window.YeyuRepository.storedChatIds() : []);
}
// Sessions read later join a partly held box in stored order; sessions the page created meanwhile stay last.
function attachStoredChatBox(charId, result) {
  var box = D.chats[charId];
  // A box memory holds for a character never read was not read from storage; the stored one replaces it.
  if (result.whole || result.firstRead || !box || !Array.isArray(box.sessions)) {
    D.chats[charId] = result.whole ? result.box : Object.assign({}, result.fields, { sessions: result.sessions });
    return;
  }
  var sessionsById = new Map(),
    ordered = [];
  result.sessions.forEach(function (session) {
    sessionsById.set(session.id, session);
  });
  box.sessions.forEach(function (session) {
    if (session) sessionsById.set(session.id, session);
  });
  result.order.forEach(function (sid) {
    if (sessionsById.has(sid)) ordered.push(sessionsById.get(sid));
  });
  box.sessions.forEach(function (session) {
    if (ordered.indexOf(session) < 0 && result.order.indexOf(session && session.id) < 0) ordered.push(session);
  });
  box.sessions.splice(0, box.sessions.length, ...ordered);
}
function getSessionContainer(charId) {
  if (chatBoxUnread(charId)) throw new Error('这个角色的对话还没有读取完成，请稍后重试');
  if (!D.chats[charId]) D.chats[charId] = { sessions: [], activeSid: null };
  if (!D.chats[charId].sessions) D.chats[charId] = { sessions: [], activeSid: null };
  const c = D.chats[charId];
  if (!c.sessions.length) {
    const sid = uid();
    c.sessions.push(createBlankSession('对话 1', sid));
    c.activeSid = sid;
  }
  if (!c.activeSid || !c.sessions.find((s) => s.id === c.activeSid)) c.activeSid = c.sessions[0].id;
  return c;
}
function getSessions(charId) {
  const c = getSessionContainer(charId);
  c.sessions.forEach(function (sess) {
    ensureMessageSequences(sess);
    ensureSessionMemoryStore(sess);
  });
  return c;
}
function getActiveSession(charId) {
  const c = getSessionContainer(charId);
  return c.sessions.find((s) => s.id === c.activeSid) || c.sessions[0];
}
function getMsgs(charId) {
  const s = getActiveSession(charId);
  return s ? s.msgs : [];
}
