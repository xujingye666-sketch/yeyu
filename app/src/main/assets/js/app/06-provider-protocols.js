// The protocol facts every consumer derives from. Native protocols translate only at fetchCompatibleCompletion;
// callers keep OpenAI bodies/responses. A `fixedApiUrl` protocol accepts no address but its default one;
// `toolAntiFilter` protocols offer the tool-description and tool-output anti-filter fields.
const PROVIDER_PROTOCOLS = [
  { key: 'openai', label: 'OpenAI 兼容', defaultApiUrl: '', toolAntiFilter: true },
  { key: 'grok-subscription', label: 'Grok 订阅', defaultApiUrl: 'https://api.x.ai/v1', fixedApiUrl: true },
  {
    key: 'anthropic',
    label: 'Anthropic Messages',
    defaultApiUrl: 'https://api.anthropic.com/v1',
    versionSegment: 'v1',
    native: true,
  },
  {
    key: 'gemini',
    label: 'Google Gemini',
    defaultApiUrl: 'https://generativelanguage.googleapis.com/v1beta',
    versionSegment: 'v1beta',
    native: true,
    toolAntiFilter: true,
  },
];
/** @typedef {OpenRecord | string | number | boolean | null | undefined} NativeJsonValue  A value in a provider's JSON. */
/** @typedef {'off' | 'auto' | 'low' | 'medium' | 'high' | 'max'} NativeThinkingEffort */
/**
 * A thinking preset or minimum: Anthropic presets carry a budget and an effort, Gemini ones a budget and/or a level,
 * and Anthropic's explicit off is { type: 'disabled' }.
 * @typedef {{ type?: 'disabled', budget?: number, effort?: string, level?: string }} NativeThinkingPreset
 */
/**
 * One converted content part: Gemini's { text } or { inlineData }, Anthropic's { type: 'text', text } or
 * { type: 'image', source }. A tool the model called and its result are parts too: Gemini's { functionCall } and
 * { functionResponse }, Anthropic's { type: 'tool_use' } after the thinking that led to it and { type: 'tool_result' }.
 * @typedef {object} NativeMessagePart
 * @property {'text' | 'image' | 'thinking' | 'redacted_thinking' | 'tool_use' | 'tool_result'} [type]
 * @property {string} [text]
 * @property {string} [thoughtSignature]
 * @property {{ name: string, args: OpenRecord }} [functionCall]
 * @property {{ name: string, response: { name: string, content: string } }} [functionResponse]
 * @property {string} [id]
 * @property {string} [name]
 * @property {OpenRecord} [input]
 * @property {string} [tool_use_id]
 * @property {string} [content]
 * @property {{ mimeType: string, data: string }} [inlineData]
 * @property {{ type: 'base64', media_type: string, data: string }} [source]
 * @property {{ type: 'ephemeral', ttl: '1h' }} [cache_control] Set by 08-prompt-cache.js.
 */
/** @typedef {{ role: string, parts: NativeMessagePart[] }} GeminiTurn */
/** @typedef {{ role: string, content: NativeMessagePart[] }} AnthropicTurn */
/** @typedef {GeminiTurn | AnthropicTurn} NativeTurn */
/**
 * A Gemini function-declaration schema node converted from JSON Schema.
 * @typedef {object} GeminiToolSchema
 * @property {string} [type]
 * @property {boolean} [nullable]
 * @property {GeminiToolSchema[]} [anyOf]
 * @property {string} [description]
 * @property {unknown[]} [enum]
 * @property {string[]} [required]
 * @property {GeminiToolSchema} [items]
 * @property {{ [key: string]: GeminiToolSchema }} [properties]
 */
/** @typedef {{ name: string, description?: string, parameters?: GeminiToolSchema }} GeminiFunctionDeclaration */
/**
 * @typedef {object} GeminiToolsConfig
 * @property {{ functionDeclarations: GeminiFunctionDeclaration[] }[]} tools
 * @property {{ functionCallingConfig: { mode: 'NONE' | 'ANY', allowedFunctionNames?: string[] } }} [toolConfig]
 */
/**
 * @typedef {object} AnthropicWire
 * @property {string} model
 * @property {AnthropicTurn[]} messages
 * @property {boolean} stream
 * @property {NativeMessagePart[]} [system]
 * @property {string[]} [stop_sequences]
 * @property {{ name: string, description?: string, input_schema: OpenRecord }[]} [tools]
 * @property {{ type: 'auto' | 'any' | 'none' } | { type: 'tool', name: string }} [tool_choice]
 * @property {{ type: 'disabled' | 'adaptive' | 'enabled', display?: 'summarized', budget_tokens?: number }} [thinking]
 * @property {{ effort?: string, format?: { type: 'json_schema', schema: unknown } }} [output_config]
 * @property {number} [max_tokens]
 * @property {number} [temperature]
 * @property {number} [top_p]
 * @property {number} [top_k]
 */
/**
 * @typedef {object} GeminiGenerationConfig
 * @property {string[]} [stopSequences]
 * @property {number} [maxOutputTokens]
 * @property {number} [temperature]
 * @property {number} [topP]
 * @property {number} [topK]
 * @property {number} [frequencyPenalty]
 * @property {number} [presencePenalty]
 * @property {{ includeThoughts: boolean, thinkingLevel?: string, thinkingBudget?: number }} [thinkingConfig]
 * @property {string} [responseMimeType]
 * @property {unknown} [responseJsonSchema]
 */
/**
 * @typedef {object} GeminiWire
 * @property {GeminiTurn[]} contents
 * @property {GeminiGenerationConfig} generationConfig
 * @property {{ category: string, threshold: string }[]} safetySettings
 * @property {{ parts: NativeMessagePart[] }} [systemInstruction]
 * @property {GeminiToolsConfig['tools']} [tools]
 * @property {GeminiToolsConfig['toolConfig']} [toolConfig]
 */
/**
 * An OpenAI tool call as a native reply carries it: whole calls have an id, type and name; stream deltas carry their
 * index and announce the id, type and name only in their first chunk.
 * @typedef {object} NativeToolCall
 * @property {number} [index]
 * @property {string} [id]
 * @property {'function'} [type]
 * @property {{ name?: string, arguments: string }} function
 * @property {string} [signature] What Gemini signed the call with; it goes back with the call.
 */
/**
 * The Gemini function call a stream is assembling into OpenAI tool-call deltas.
 * @typedef {object} GeminiActiveToolCall
 * @property {number} index
 * @property {string} id
 * @property {string} name
 * @property {boolean} announced
 * @property {string} openedField The string argument being streamed, once one is open.
 * @property {string} emitted That argument's text sent so far.
 * @property {boolean} closed
 */
/**
 * A call whose arguments arrive one JSON path at a time.
 * @typedef {{ index: number, id: string, name: string, args: OpenRecord, signature: string }} GeminiPartialCall
 */
/**
 * @typedef {object} GeminiToolState
 * @property {number} nextIndex
 * @property {GeminiActiveToolCall | null} active
 * @property {GeminiPartialCall | null} [partial]
 * @property {boolean} sawToolCalls
 */
/**
 * @typedef {object} NativeCompletionMessage
 * @property {'assistant'} role
 * @property {string} content
 * @property {string} reasoning_content
 * @property {string} [reasoning_signature]
 * @property {NativeToolCall[]} [tool_calls]
 * @property {NativeMessagePart[]} [thinking_blocks] Claude's thinking as sent, when it led to a tool call: the request
 *   that brings the results has to repeat it unchanged.
 */
/**
 * @typedef {object} NativeUsage
 * @property {number} prompt_tokens
 * @property {number} completion_tokens
 * @property {number} total_tokens
 * @property {{ cached_tokens: number }} [prompt_tokens_details] Present when the provider reports cache reads.
 */
/**
 * A native reply or stream frame as an OpenAI chat completion.
 * @typedef {object} NativeCompletion
 * @property {undefined} [error]
 * @property {string} id
 * @property {'chat.completion'} object
 * @property {string} model
 * @property {{ index: 0, message: NativeCompletionMessage, finish_reason: string }[]} choices
 * @property {NativeUsage | null} usage
 */
/** @typedef {{ error: unknown } | NativeCompletion} NativeCompletionResult  A failure carries the provider's error. */
/** @param {unknown} protocol */
function providerProtocolRow(protocol) {
  return (
    PROVIDER_PROTOCOLS.find(function (row) {
      return row.key === protocol;
    }) || null
  );
}
// A stored protocol the table does not know is read as OpenAI compatible.
/** @param {unknown} protocol */
function normalizeProviderProtocol(protocol) {
  return providerProtocolRow(protocol) ? protocol : 'openai';
}
/** @param {unknown} protocol */
function providerProtocolIsNative(protocol) {
  var row = providerProtocolRow(protocol);
  return !!(row && row.native);
}
/** @param {unknown} protocol */
function providerProtocolFixedApiUrl(protocol) {
  var row = providerProtocolRow(protocol);
  return row && row.fixedApiUrl ? row.defaultApiUrl : '';
}
/** @param {unknown} protocol */
function providerProtocolDefaultApiUrl(protocol) {
  var row = providerProtocolRow(protocol);
  return (row && row.defaultApiUrl) || '';
}
/** @param {unknown} protocol */
function providerProtocolVersionSegment(protocol) {
  var row = providerProtocolRow(protocol);
  return (row && row.versionSegment) || '';
}
/** @param {unknown} protocol */
function providerSupportsToolAntiFilter(protocol) {
  var row = providerProtocolRow(protocol);
  return !!(row && row.toolAntiFilter);
}
// The base every native request, model listing and connectivity test is built on. Relay consoles show only
// the bare origin, so a native address whose last path segment is not an API version gets the official one
// appended (RisuAI does the same for custom Anthropic URLs); an existing version segment is kept as typed.
/**
 * @param {unknown} protocol
 * @param {unknown} apiUrl
 */
function providerApiBase(protocol, apiUrl) {
  var base = normalizeApiBase(apiUrl),
    segment = providerProtocolVersionSegment(protocol);
  if (!segment || /[/]v[0-9]+[a-z]*$/i.test(base)) return base;
  return base + '/' + segment;
}
// Checked 2026-09-25: https://platform.claude.com/docs/en/api/messages/create
// max_tokens is required and, while thinking, caps thinking plus answer together. Application defaults for an
// unset limit: 8192 without thinking; with thinking 16384, or the manual budget plus the full 8192 answer
// allowance when that is larger, for streaming and non-streaming alike. The 21333 non-stream ceiling in
// https://platform.claude.com/docs/en/api/errors#long-requests is only the official SDKs' client-side check;
// the API accepts larger direct fetches. A user-set limit is kept, raised only to budget + 1024.
const ANTHROPIC_DEFAULT_MAX_TOKENS = 8192;
const ANTHROPIC_THINKING_MAX_TOKENS = 16384;
const ANTHROPIC_API_VERSION = '2023-06-01';
// Checked 2026-09-25: https://platform.claude.com/docs/en/build-with-claude/extended-thinking
// Manual budget >= 1024 and < max_tokens. These four budgets are application presets, not API enums.
// 4.6+ uses adaptive thinking and effort: https://platform.claude.com/docs/en/build-with-claude/effort
// auto omits configuration; off explicitly disables it (always-on models may reject it).
/** @type {{ [effort in NativeThinkingEffort]: NativeThinkingPreset | null }} */
const ANTHROPIC_THINKING_PRESETS = {
  off: { type: 'disabled' },
  auto: null,
  low: { budget: 1024, effort: 'low' },
  medium: { budget: 4096, effort: 'medium' },
  high: { budget: 8192, effort: 'high' },
  max: { budget: 16384, effort: 'max' },
};
// Checked 2026-09-25: https://ai.google.dev/gemini-api/docs/generate-content/thinking
// 2.5: 0 disables, -1 is dynamic; Pro cannot disable (send 0 and retain its refusal).
// Preset budgets fit Flash/Flash-Lite <=24576 and Pro <=32768; low also meets Lite's 512 minimum.
// 3.x prefers levels; medium is unavailable on 3 Pro, so map it to low. max maps to high.
// off still sends budget 0: never silently replace an explicit off with MINIMAL (which may think).
/** @type {{ [effort in NativeThinkingEffort]: NativeThinkingPreset }} */
const GEMINI_THINKING_PRESETS = {
  off: { budget: 0 },
  auto: { budget: -1 },
  low: { budget: 1024, level: 'LOW' },
  medium: { budget: 4096, level: 'MEDIUM' },
  high: { budget: 8192, level: 'HIGH' },
  max: { budget: 24576, level: 'HIGH' },
};
// Checked 2026-09-25: https://ai.google.dev/api/generate-content#v1beta.HarmCategory and
// https://ai.google.dev/gemini-api/docs/safety-settings. Six configurable categories in GenerateContent;
// OFF (not BLOCK_NONE) is the "never block" threshold for the 2.5 and 3 series (SillyTavern sends the same).
const GEMINI_SAFETY_CATEGORIES = [
  'HARM_CATEGORY_HARASSMENT',
  'HARM_CATEGORY_HATE_SPEECH',
  'HARM_CATEGORY_SEXUALLY_EXPLICIT',
  'HARM_CATEGORY_DANGEROUS_CONTENT',
  'HARM_CATEGORY_CIVIC_INTEGRITY',
  'HARM_CATEGORY_JAILBREAK',
];
const GEMINI_SAFETY_THRESHOLD = 'OFF';
// https://ai.google.dev/api/generate-content#v1beta.GenerationConfig (checked 2026-09-25).
const GEMINI_MAX_STOP_SEQUENCES = 5;
// SillyTavern src/prompt-converters.js default promptPlaceholder.
const NATIVE_PROMPT_PLACEHOLDER = '[Start a new chat]';

// The type of a schema node: Gemini takes one, so several become alternatives and null a flag.
/**
 * @param {OpenRecord} schema
 * @returns {GeminiToolSchema}
 */
function geminiSchemaType(schema) {
  var /** @type {GeminiToolSchema} */ out = {},
    /** @type {unknown[]} */ types = Array.isArray(schema.type) ? schema.type : [schema.type],
    named = types.filter(function (type) {
      return typeof type === 'string' && type && type !== 'null';
    }),
    alternatives = schema.anyOf || schema.oneOf;
  if (named.length === 1) out.type = String(named[0]).toUpperCase();
  else if (named.length)
    out.anyOf = named.map(function (type) {
      return { type: String(type).toUpperCase() };
    });
  if (types.includes('null')) out.nullable = true;
  if (Array.isArray(alternatives)) {
    var /** @type {GeminiToolSchema[]} */ options = [];
    alternatives.forEach(function (/** @type {NativeJsonValue} */ option) {
      var converted = geminiToolSchema(option);
      if (converted && Object.keys(converted).length) options.push(converted);
    });
    if (options.length) out.anyOf = options;
  }
  return out;
}
/**
 * @param {NativeJsonValue} schema
 * @returns {GeminiToolSchema | undefined}
 */
function geminiToolSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return undefined;
  var out = geminiSchemaType(schema);
  if (typeof schema.description === 'string' && schema.description) out.description = schema.description;
  if (Array.isArray(schema.enum) && schema.enum.length) out.enum = schema.enum.slice();
  if (Array.isArray(schema.required) && schema.required.length) out.required = schema.required.map(String);
  if (schema.items && typeof schema.items === 'object') {
    var items = geminiToolSchema(schema.items);
    if (items) out.items = items;
  }
  if (schema.properties && typeof schema.properties === 'object' && !Array.isArray(schema.properties)) {
    /** @type {{ [key: string]: GeminiToolSchema }} */
    var props = {};
    Object.keys(schema.properties).forEach(function (key) {
      var prop = geminiToolSchema(schema.properties[key]);
      if (prop) props[key] = prop;
    });
    if (Object.keys(props).length) out.properties = props;
  }
  // Gemini v1beta rejects an OBJECT schema with empty properties; omit parameters when nothing is declared.
  if (out.type === 'OBJECT' && (!out.properties || !Object.keys(out.properties).length)) return undefined;
  return out;
}
// Checked 2026-11-20: https://ai.google.dev/api/caching (FunctionDeclaration, FunctionCallingConfig)
/**
 * @param {unknown} tools
 * @param {OpenRecord | string | null | undefined} toolChoice
 * @returns {GeminiToolsConfig | null}
 */
function geminiToolsFromOpenAI(tools, toolChoice) {
  var declarations = /** @type {GeminiFunctionDeclaration[]} */ (
    (Array.isArray(tools) ? tools : [])
      .map(function (tool) {
        var fn =
          tool && tool.type === 'function' && tool.function && typeof tool.function === 'object' ? tool.function : null;
        if (!fn || !fn.name) return null;
        /** @type {GeminiFunctionDeclaration} */
        var decl = { name: String(fn.name) };
        if (typeof fn.description === 'string' && fn.description) decl.description = fn.description;
        var params = geminiToolSchema(fn.parameters);
        if (params) decl.parameters = params;
        return decl;
      })
      .filter(Boolean)
  );
  if (!declarations.length) return null;
  /** @type {GeminiToolsConfig} */
  var out = { tools: [{ functionDeclarations: declarations }] };
  if (toolChoice === 'none') out.toolConfig = { functionCallingConfig: { mode: 'NONE' } };
  else if (toolChoice === 'required') out.toolConfig = { functionCallingConfig: { mode: 'ANY' } };
  else if (
    toolChoice &&
    typeof toolChoice === 'object' &&
    toolChoice.type === 'function' &&
    toolChoice.function &&
    toolChoice.function.name
  ) {
    out.toolConfig = {
      functionCallingConfig:
        declarations.length > 1
          ? { mode: 'ANY' }
          : {
              mode: 'ANY',
              allowedFunctionNames: [String(toolChoice.function.name)],
            },
    };
  }
  return out;
}

// Checked 2026-12-31: https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools#forcing-tool-use
// Manual thinking (type "enabled") rejects a forced tool, adaptive thinking takes it. Opus and Sonnet from 5.5 and
// Fable / Mythos reject it whatever the thinking. Where it cannot be forced, the tool is offered with auto.
/**
 * @param {AnthropicWire} wire
 * @param {OpenRecord} body
 * @param {boolean} forcible
 */
function anthropicApplyTools(wire, body, forcible) {
  var /** @type {NonNullable<AnthropicWire['tools']>} */ tools = [],
    choice = body.tool_choice,
    forced = choice && typeof choice === 'object' && choice.function ? String(choice.function.name || '') : '';
  (Array.isArray(body.tools) ? body.tools : []).forEach(function (/** @type {OpenRecord} */ tool) {
    var fn = tool && tool.type === 'function' ? tool.function : null;
    if (!fn || !fn.name) return;
    var schema = fn.parameters && typeof fn.parameters === 'object' ? Object.assign({}, fn.parameters) : {};
    delete schema.$schema;
    if (!schema.type) schema.type = 'object';
    /** @type {NonNullable<AnthropicWire['tools']>[number]} */
    var row = { name: String(fn.name), input_schema: schema };
    if (fn.description) row.description = String(fn.description);
    tools.push(row);
  });
  if (!tools.length) return;
  wire.tools = tools;
  if (choice === 'none') wire.tool_choice = { type: 'none' };
  else if (forced && forcible) wire.tool_choice = { type: 'tool', name: forced };
  else wire.tool_choice = { type: choice === 'required' && forcible ? 'any' : 'auto' };
}
/** @param {unknown} model */
function anthropicModelFeatures(model) {
  var name = String(model || '').toLowerCase(),
    // Minor versions are one or two digits; a dated suffix (claude-sonnet-4-20250514) means x.0.
    version = name.match(/claude-(?:opus|sonnet|haiku)-(\d+)(?:[-.](\d{1,2})(?!\d))?/),
    major = version ? Number(version[1]) : 0,
    minor = version ? Number(version[2] || 0) : 0,
    special = /claude-(?:fable|mythos)-/.test(name),
    adaptive = special || major >= 5 || (major === 4 && minor >= 6);
  // Checked 2026-09-25: /docs/en/build-with-claude/thinking and /docs/en/api/errors on platform.claude.com.
  // 4.6+ has no prefill. Fable/Mythos, 4.7+ and 5.x return 400 for non-default sampling; Sonnet 4.6 accepts it
  // (a rejection there is stripped by request-local negotiation). Older thinking omits sampling too.
  // Only the Claude 5 generation (Opus 5 and later, Fable/Mythos) thinks when the request omits `thinking`;
  // 4.6–4.8 run without thinking unless it is configured.
  return {
    adaptive: adaptive,
    cannotDisableThinking: special || (/claude-opus-/.test(name) && (major > 5 || (major === 5 && minor >= 5))),
    refusesForcedTools: special || (!/claude-haiku-/.test(name) && (major > 5 || (major === 5 && minor >= 5))),
    defaultThinking: special || major >= 5,
    noSampling: special || major >= 5 || (major === 4 && minor >= 7),
  };
}
// Internal disableThinking requests minimize latency instead of sending an unsupported off setting.
// Checked 2026-09-25: https://platform.claude.com/docs/en/build-with-claude/thinking and
// https://ai.google.dev/gemini-api/docs/generate-content/thinking. Explicit user off stays unchanged.
/**
 * @param {string} protocol
 * @param {unknown} model
 * @returns {NativeThinkingPreset | null}
 */
function nativeProviderMinimumThinking(protocol, model) {
  if (protocol === 'anthropic')
    return anthropicModelFeatures(model).cannotDisableThinking ? ANTHROPIC_THINKING_PRESETS.low : null;
  if (protocol !== 'gemini') return null;
  var name = String(model || '')
    .replace(/^models\//, '')
    .toLowerCase();
  if (/^gemini-2\.5-pro(?:-|$)/.test(name)) return { budget: 128 };
  if (!/^gemini-3(?:\.\d+)?-/.test(name)) return null;
  // Flash and Flash-Lite 3 / 3.0 / 3.1 / 3.5 / 3.6 support MINIMAL; 3.7 / 3.8 and Pro require LOW.
  var minimal = /^gemini-3(?:\.(?:0|1|5|6))?-flash(?:-|$)/.test(name);
  return { level: minimal ? 'MINIMAL' : 'LOW' };
}
/**
 * @param {string} protocol
 * @param {boolean} thinkingEnabled
 * @param {unknown} model
 */
function protocolSupportsPrefill(protocol, thinkingEnabled, model) {
  return (
    protocol !== 'gemini' && (protocol !== 'anthropic' || (!thinkingEnabled && !anthropicModelFeatures(model).adaptive))
  );
}
/**
 * @param {OpenRecord} body
 * @param {AppProviderRoute} route
 * @returns {NativeThinkingEffort}
 */
function nativeProviderThinkingEffort(body, route) {
  if (body.__yeyuThinkingMode === 'minimum') return 'low';
  if (body.__yeyuThinkingMode === 'disabled' || providerThinkingDisableDialect(body)) return 'off';
  if (body.__yeyuThinkingMode === 'auto' && !body.reasoning_effort && !body.thinking) return 'auto';
  var effort = body.reasoning_effort || (route && route.reasoningEffort);
  if (!effort || effort === 'inherit') effort = (D && D.settings && D.settings.reasoningEffort) || 'auto';
  if (effort === 'xhigh') effort = 'max';
  return Object.prototype.hasOwnProperty.call(ANTHROPIC_THINKING_PRESETS, effort) ? effort : 'auto';
}
/**
 * @param {Partial<AppProviderRoute>} route A route, or a provider record with its key.
 * @param {boolean} [accept] Ask for JSON instead of sending it.
 */
function nativeProviderHeaders(route, accept) {
  var headers = new Headers((route && route.headers) || {}),
    protocol = route && route.protocol;
  if (!headers.has('Content-Type') && !accept) headers.set('Content-Type', 'application/json');
  if (accept && !headers.has('Accept')) headers.set('Accept', 'application/json');
  var auth = protocol === 'anthropic' ? 'x-api-key' : 'x-goog-api-key';
  if (route.apiKey && !headers.has(auth)) headers.set(auth, route.apiKey);
  if (protocol === 'anthropic') {
    if (!headers.has('anthropic-version')) headers.set('anthropic-version', ANTHROPIC_API_VERSION);
    // Official browser requests require this opt-in; WebView uses the same Fetch/CORS boundary.
    if (!headers.has('anthropic-dangerous-direct-browser-access'))
      headers.set('anthropic-dangerous-direct-browser-access', 'true');
  }
  return headers;
}
// How the calls and results in a conversation are written. Claude takes them, and the thinking before a call, only in
// a request that defines tools; one without gets their text.
/**
 * @param {string} protocol
 * @param {{ tools?: boolean, model?: unknown }} request
 */
function nativeToolParts(protocol, request) {
  var gemini = protocol === 'gemini',
    // Gemini from 3 on refuses a call without a signature; this value stands in for one it never gave.
    unsignedCall = /gemini-(?:[3-9]|helium)/i.test(String(request.model || '')) ? 'skip_thought_signature_validator' : '',
    /** @type {Record<string, string>} */ names = {};
  /**
   * @param {unknown} value
   * @returns {OpenRecord}
   */
  function callInput(value) {
    var parsed = value;
    try {
      if (typeof value === 'string') parsed = JSON.parse(value || '{}');
    } catch {
      // Not JSON: the text itself is kept below.
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return /** @type {OpenRecord} */ (parsed);
    return { arguments: value };
  }
  return {
    /**
     * @param {OpenRecord} call
     * @returns {NativeMessagePart}
     */
    call: function (call) {
      var fn = call.function || {},
        input = callInput(fn.arguments),
        name = (names[call.id] = String(fn.name || '')),
        signature = call.signature || unsignedCall;
      if (gemini)
        return Object.assign(
          { functionCall: { name: name, args: input } },
          signature ? { thoughtSignature: signature } : null
        );
      if (!request.tools) return { type: 'text', text: name + ' ' + JSON.stringify(input) };
      return { type: 'tool_use', id: String(call.id), name: name, input: input };
    },
    /**
     * @param {OpenRecord} message
     * @returns {NativeMessagePart}
     */
    result: function (message) {
      var text = String(message.content == null ? '' : message.content),
        name = names[message.tool_call_id] || 'unknown';
      if (gemini) return { functionResponse: { name: name, response: { name: name, content: text } } };
      if (!request.tools) return { type: 'text', text: text || '\u200b' };
      return { type: 'tool_result', tool_use_id: String(message.tool_call_id), content: text };
    },
    /**
     * @param {OpenRecord} message
     * @returns {NativeMessagePart[]}
     */
    thinking: function (message) {
      return !gemini && request.tools && Array.isArray(message.thinking_blocks) ? message.thinking_blocks : [];
    },
  };
}
/**
 * @param {unknown} messages OpenAI chat messages.
 * @param {string} protocol
 * @param {{ userName?: string, charName?: string }} [names]
 * @param {{ tools?: boolean, model?: unknown }} [request] Whether it offers tools, and the model it goes to.
 */
function nativeProviderMessages(messages, protocol, names, request) {
  names = names || {};
  var toolParts = nativeToolParts(protocol, request || {});
  var /** @type {OpenRecord[]} */ rows = JSON.parse(JSON.stringify(messages || [])),
    /** @type {NativeMessagePart[]} */ system = [],
    /** @type {NativeTurn[]} */ turns = [];
  // SillyTavern src/prompt-converters.js: example_* names become the user/character name wherever they appear.
  // Other names prefix only chat turns: Claude drops them from system messages and prefixes the rest without a
  // check; Gemini prefixes every non-leading message unless the text already starts with the name.
  /**
   * @param {OpenRecord} message
   * @param {string} text
   * @param {boolean} [leading]
   */
  function speaker(message, text, leading) {
    // names was defaulted above, before speaker is first called.
    var example =
      message.name === 'example_user'
        ? /** @type {NonNullable<typeof names>} */ (names).userName
        : message.name === 'example_assistant'
          ? /** @type {NonNullable<typeof names>} */ (names).charName
          : null;
    if (example !== null) return example && !text.startsWith(example + ': ') ? example + ': ' + text : text;
    if (!message.name || leading || (protocol !== 'gemini' && message.role === 'system')) return text;
    return protocol === 'gemini' && text.startsWith(message.name + ': ') ? text : message.name + ': ' + text;
  }
  // Media without a data URL, input_audio, and non-image media on Claude are dropped, as the converters do.
  /**
   * @param {OpenRecord} part
   * @returns {NativeMessagePart | null}
   */
  function mediaPart(part) {
    var media = part.image_url || part.video_url || part.audio_url,
      url = media && media.url,
      match = typeof url === 'string' && url.match(/^data:([^;,]+);base64,([\s\S]*)$/);
    if (!match) return null;
    if (protocol === 'gemini') return { inlineData: { mimeType: match[1], data: match[2] } };
    if (part.type !== 'image_url') return null;
    return { type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } };
  }
  /**
   * @param {OpenRecord} message
   * @returns {NativeMessagePart[]}
   */
  function messageParts(message) {
    if (message.role === 'tool') return [toolParts.result(message)];
    var calls = Array.isArray(message.tool_calls) ? message.tool_calls : [],
      /** @type {OpenRecord[]} */ source = Array.isArray(message.content)
        ? message.content
        : calls.length && !message.content
          ? []
          : [{ type: 'text', text: String(message.content || '') }],
      parts = /** @type {NativeMessagePart[]} */ (
        source
          .map(function (part) {
            if (part.type !== 'text') return mediaPart(part);
            var text = speaker(message, String(part.text || ''));
            return protocol === 'gemini' ? { text: text } : { type: 'text', text: text || '\u200b' };
          })
          .filter(Boolean)
      );
    return toolParts.thinking(message).concat(parts, calls.map(toolParts.call));
  }
  while (rows.length && rows[0].role === 'system' && (protocol !== 'gemini' || rows.length > 1)) {
    // The loop runs while rows is not empty.
    var row = /** @type {OpenRecord} */ (rows.shift()),
      text = speaker(row, String(row.content || ''), true);
    system.push(protocol === 'gemini' ? { text: text } : { type: 'text', text: text });
  }
  if (protocol !== 'gemini' && !rows.length) rows.push({ role: 'user', content: NATIVE_PROMPT_PLACEHOLDER });
  rows.forEach(function (message) {
    var parts = messageParts(message),
      role = message.role === 'assistant' ? (protocol === 'gemini' ? 'model' : 'assistant') : 'user',
      previous = turns[turns.length - 1];
    if (previous && previous.role === role) {
      if (protocol === 'gemini')
        parts.forEach(function (part) {
          // Text joins the text right before it, never one an image already follows.
          var earlier = /** @type {GeminiTurn} */ (previous).parts,
            last = earlier[earlier.length - 1];
          if (typeof part.text !== 'string') earlier.push(part);
          else if (part.text && last && typeof last.text === 'string') last.text += '\n\n' + part.text;
          else if (part.text) earlier.push(part);
        });
      else
        /** @type {AnthropicTurn} */ (previous).content.push.apply(
          /** @type {AnthropicTurn} */ (previous).content,
          parts
        );
    } else turns.push(protocol === 'gemini' ? { role: role, parts: parts } : { role: role, content: parts });
  });
  if (protocol !== 'gemini') {
    for (var index = 0; index < turns.length; index++) {
      var turn = /** @type {AnthropicTurn} */ (turns[index]),
        images = turn.content.filter(function (part) {
          return part.type === 'image';
        });
      if (turn.role !== 'assistant' || !images.length) continue;
      var next = index + 1;
      while (next < turns.length && turns[next].role !== 'user') next++;
      if (next === turns.length) turns.push({ role: 'user', content: [] });
      /** @type {AnthropicTurn} */ (turns[next]).content.push.apply(
        /** @type {AnthropicTurn} */ (turns[next]).content,
        images
      );
      turn.content = turn.content.filter(function (part) {
        return part.type !== 'image';
      });
    }
  }
  return { system: system, turns: turns };
}
/**
 * @param {AppProviderRoute} route
 * @param {OpenRecord} body The OpenAI request body.
 * @returns {{ url: string, headers: Headers, body: AnthropicWire | GeminiWire }}
 */
function nativeProviderRequest(route, body) {
  var protocol = route.protocol,
    messages = nativeProviderMessages(body.messages, protocol, body.__yeyuPromptNames, {
      tools: Array.isArray(body.tools) && body.tools.length > 0,
      model: body.model || route.model,
    }),
    effort = nativeProviderThinkingEffort(body, route),
    minimum =
      body.__yeyuThinkingMode === 'minimum' ? nativeProviderMinimumThinking(protocol, body.model || route.model) : null,
    caps = route.capabilities || {},
    thinkingAllowed = caps.thinking !== false,
    stops = typeof body.stop === 'string' ? [body.stop] : Array.isArray(body.stop) ? body.stop.slice() : [],
    base = providerApiBase(protocol, route.apiUrl),
    /** @type {AnthropicWire | GeminiWire} */ wire,
    /** @type {string} */ url;
  if (protocol === 'anthropic') {
    var features = anthropicModelFeatures(body.model),
      preset = ANTHROPIC_THINKING_PRESETS[effort];
    wire = {
      model: body.model,
      // nativeProviderMessages builds Anthropic turns for this protocol.
      messages: /** @type {AnthropicTurn[]} */ (messages.turns),
      stream: !!body.stream,
    };
    if (messages.system.length) wire.system = messages.system;
    if (stops.length) wire.stop_sequences = stops;
    if (effort === 'off') wire.thinking = { type: 'disabled' };
    else if (preset && thinkingAllowed) {
      if (features.adaptive) {
        wire.thinking = { type: 'adaptive', display: 'summarized' };
        wire.output_config = { effort: preset.effort };
      } else {
        wire.thinking = { type: 'enabled', budget_tokens: preset.budget };
      }
    }
    // Native JSON output and thinking effort share output_config. Pass the public schema unchanged:
    // unsupported constraints must produce the supplier's error instead of weaker silent constraints.
    // https://platform.claude.com/docs/en/build-with-claude/structured-outputs (checked 2026-10-08).
    if (body.response_format && body.response_format.type === 'json_schema')
      wire.output_config = Object.assign({}, wire.output_config, {
        format: { type: 'json_schema', schema: body.response_format.json_schema.schema },
      });
    // Without a thinking field only the Claude 5 generation thinks by default; 4.6–4.8 do not.
    var thinkingOn = wire.thinking ? wire.thinking.type !== 'disabled' : features.defaultThinking,
      budget = (wire.thinking && wire.thinking.budget_tokens) || 0;
    if (body.max_tokens > 0) wire.max_tokens = Math.max(body.max_tokens, budget ? budget + 1024 : 0);
    else
      // A manual budget keeps the whole no-thinking answer allowance on top of it, streaming or not, so the
      // max tier never leaves the answer less room than a request without thinking.
      wire.max_tokens = thinkingOn
        ? Math.max(ANTHROPIC_THINKING_MAX_TOKENS, budget + ANTHROPIC_DEFAULT_MAX_TOKENS)
        : ANTHROPIC_DEFAULT_MAX_TOKENS;
    // Omit all sampling when thinking: default temperature=1; no top_k, no incompatible top_p.
    // Outside thinking prefer temperature over top_p (Claude 4.5+ rejects their combination).
    if (!features.noSampling && (!wire.thinking || wire.thinking.type === 'disabled')) {
      if (body.temperature != null) wire.temperature = Math.max(0, Math.min(1, body.temperature));
      else if (body.top_p != null) wire.top_p = body.top_p;
      if (body.top_k != null) wire.top_k = body.top_k;
    }
    anthropicApplyTools(
      wire,
      body,
      !(wire.thinking && wire.thinking.type === 'enabled') && !features.refusesForcedTools
    );
    url = base + '/messages';
  } else {
    var model = String(body.model || route.model || '').replace(/^models\//, ''),
      /** @type {GeminiGenerationConfig} */ config = {},
      geminiPreset = minimum || GEMINI_THINKING_PRESETS[effort],
      levels = /^gemini-[3-9](?:[.-]|$)/i.test(model);
    wire = {
      // nativeProviderMessages builds Gemini turns for this protocol.
      contents: /** @type {GeminiTurn[]} */ (messages.turns),
      generationConfig: config,
      safetySettings: GEMINI_SAFETY_CATEGORIES.map(function (category) {
        return { category: category, threshold: GEMINI_SAFETY_THRESHOLD };
      }),
    };
    if (messages.system.length) wire.systemInstruction = { parts: messages.system };
    if (stops.length) config.stopSequences = stops.slice(0, GEMINI_MAX_STOP_SEQUENCES);
    if (body.max_tokens > 0) config.maxOutputTokens = body.max_tokens;
    /** @type {[string, 'temperature' | 'topP' | 'topK' | 'frequencyPenalty' | 'presencePenalty'][]} */ ([
      ['temperature', 'temperature'],
      ['top_p', 'topP'],
      ['top_k', 'topK'],
      ['frequency_penalty', 'frequencyPenalty'],
      ['presence_penalty', 'presencePenalty'],
    ]).forEach(function (pair) {
      if (body[pair[0]] != null) config[pair[1]] = body[pair[0]];
    });
    if (thinkingAllowed || effort === 'off') {
      config.thinkingConfig = { includeThoughts: true };
      if (levels && geminiPreset.level) {
        config.thinkingConfig.thinkingLevel =
          effort === 'medium' && /^gemini-3(?:\.0)?-pro/i.test(model) ? 'LOW' : geminiPreset.level;
      } else if (!levels || effort === 'off') config.thinkingConfig.thinkingBudget = geminiPreset.budget;
    }
    if (body.response_format && ['json_object', 'json_schema'].includes(body.response_format.type)) {
      config.responseMimeType = 'application/json';
      // responseJsonSchema accepts JSON Schema directly (responseSchema is Google's restricted dialect).
      // https://ai.google.dev/api/generate-content#v1beta.GenerationConfig, checked 2026-09-25.
      if (body.response_format.json_schema && body.response_format.json_schema.schema)
        config.responseJsonSchema = body.response_format.json_schema.schema;
    }
    var geminiTools = geminiToolsFromOpenAI(body.tools, body.tool_choice);
    if (geminiTools) {
      wire.tools = geminiTools.tools;
      if (geminiTools.toolConfig) wire.toolConfig = geminiTools.toolConfig;
    }
    url =
      base +
      '/models/' +
      encodeURIComponent(model) +
      (body.stream ? ':streamGenerateContent?alt=sse' : ':generateContent');
  }
  return { url: url, headers: nativeProviderHeaders(route), body: wire };
}
/**
 * @param {number} status
 * @param {string} text The provider's error text.
 * @param {OpenRecord} body
 * @param {AppProviderRoute} route
 */
function rejectedNativeProviderCapability(status, text, body, route) {
  // Negotiation stays request-local. Translate only named native keys to existing capability names.
  // There is one native off dialect: never cycle OpenAI dialects into the same rejected native request.
  var effort = nativeProviderThinkingEffort(body, route),
    mapped = String(text || ''),
    thinkingNamed = /thinking(?:Config|Budget|Level)?|budget_tokens|output_config|\beffort\b/i.test(mapped);
  if (effort === 'off' && thinkingNamed) return '';
  mapped = mapped
    .replace(/responseJsonSchema|responseSchema/g, 'json_schema')
    .replace(/responseMimeType/g, 'response_format')
    .replace(/thinkingConfig|thinkingBudget|thinkingLevel|budget_tokens|output_config|\beffort\b/g, 'thinking');
  var probe = Object.assign({}, body);
  if (thinkingNamed && (effort !== 'auto' || route.protocol === 'gemini')) probe.thinking = { type: 'enabled' };
  return rejectedProviderCapability(status, mapped, probe);
}
/** @param {string | null | undefined} reason */
function nativeProviderFinishReason(reason) {
  reason = String(reason || '').toLowerCase();
  if (['end_turn', 'stop_sequence', 'stop'].includes(reason)) return 'stop';
  if (reason === 'max_tokens') return 'length';
  return reason === 'tool_use' ? 'tool_calls' : reason;
}
// 供应商以内容过滤、安全拦截或拒答结束回复时的结束原因（OpenAI 兼容 content_filter、Claude refusal、
// Gemini 各类安全与策略原因，见 https://ai.google.dev/api/generate-content#FinishReason，2026-09-27 核对）。
// 返回小写原因；正常结束、输出上限与未知原因返回空串。
const PROVIDER_INTERCEPT_FINISH_REASONS = [
  'content_filter',
  'refusal',
  'safety',
  'recitation',
  'blocklist',
  'prohibited_content',
  'spii',
  'image_safety',
  'image_prohibited_content',
  'image_recitation',
];
/** @param {string | null | undefined} reason */
function providerInterceptedFinishReason(reason) {
  reason = String(reason || '').toLowerCase();
  return PROVIDER_INTERCEPT_FINISH_REASONS.includes(reason) ? reason : '';
}
// Gemini omits the cache count for a miss. Only infer zero alongside actual usage, never from
// an empty metadata object, and never apply that convention to another protocol.
/** @param {OpenRecord} usage */
function geminiCacheRead(usage) {
  if (usage.cachedContentTokenCount != null) return usage.cachedContentTokenCount;
  return ['promptTokenCount', 'candidatesTokenCount', 'thoughtsTokenCount', 'totalTokenCount'].some(function (key) {
    return Number.isFinite(usage[key]) && usage[key] >= 0;
  })
    ? 0
    : null;
}
/**
 * @param {string} protocol
 * @param {OpenRecord | null | undefined} usage The provider's usage object.
 * @returns {NativeUsage | null}
 */
function nativeProviderUsage(protocol, usage) {
  if (!usage) return null;
  var prompt =
      protocol === 'anthropic'
        ? Number(usage.input_tokens || 0) +
          Number(usage.cache_creation_input_tokens || 0) +
          Number(usage.cache_read_input_tokens || 0)
        : Number(usage.promptTokenCount || 0),
    completion =
      protocol === 'anthropic'
        ? Number(usage.output_tokens || 0)
        : Number(usage.candidatesTokenCount || 0) + Number(usage.thoughtsTokenCount || 0),
    cached = protocol === 'gemini' ? geminiCacheRead(usage) : usage.cache_read_input_tokens,
    /** @type {NativeUsage} */ mapped = {
      prompt_tokens: prompt,
      completion_tokens: completion,
      total_tokens:
        protocol === 'gemini' && usage.totalTokenCount != null ? usage.totalTokenCount : prompt + completion,
    };
  if (cached != null) mapped.prompt_tokens_details = { cached_tokens: Number(cached) || 0 };
  return mapped;
}
// Readers serialize the error object into error.responseText, so the raw feedback stays there for diagnosis.
/** @param {OpenRecord} feedback Gemini's promptFeedback. */
function geminiBlockError(feedback) {
  var message = 'Gemini 拦截（' + feedback.blockReason + '）';
  if (feedback.blockReasonMessage) message += '：' + feedback.blockReasonMessage;
  return { message: message, promptFeedback: feedback };
}
// Gemini 有时整个响应（流式时指整条流）都没有候选，也没有 promptFeedback.blockReason；原始响应留在错误里供排查。
/** @param {OpenRecord} json */
function geminiNoCandidateError(json) {
  return {
    message: 'Gemini 没有返回内容' + (json && json.modelVersion ? '（' + json.modelVersion + '）' : ''),
    response: json,
  };
}
/** @param {OpenRecord} json */
function geminiHasCandidates(json) {
  return !!(json && Array.isArray(json.candidates) && json.candidates.length);
}
/**
 * @param {string} protocol
 * @param {OpenRecord} stop Claude's message or message_delta.delta, or Gemini's candidate.
 * @param {boolean} hasContent
 */
function nativeProviderStopError(protocol, stop, hasContent) {
  if (hasContent) return null;
  if (protocol === 'anthropic') {
    if (stop.stop_reason !== 'refusal') return null;
    var details = stop.stop_details || {},
      message = 'Claude 拒绝了这次回复';
    if (details.category) message += '：' + details.category;
    if (details.explanation) message += '：' + details.explanation;
    return { message: message, stop_reason: stop.stop_reason, stop_details: stop.stop_details };
  }
  // Keep every abnormal candidate ending, including future reasons, diagnosable with its raw metadata.
  // https://ai.google.dev/api/generate-content#FinishReason (checked 2026-09-25).
  var reason = String(stop.finishReason || '').toUpperCase();
  if (!reason || ['STOP', 'MAX_TOKENS', 'FINISH_REASON_UNSPECIFIED'].includes(reason)) return null;
  return {
    message: 'Gemini 未生成正文（' + stop.finishReason + '）' + (stop.finishMessage ? '：' + stop.finishMessage : ''),
    candidate: stop,
  };
}
/** @param {unknown} value */
function geminiEncodeJsonStringFragment(value) {
  return JSON.stringify(String(value == null ? '' : value)).slice(1, -1);
}
/**
 * Puts one piece of `partialArgs` where its path points; text for the same place adds up.
 * @param {OpenRecord} args
 * @param {OpenRecord} piece
 */
function geminiSetPartialArgument(args, piece) {
  var steps = Array.from(
      String(piece.jsonPath || '').matchAll(/\[(\d+)\]|\[(?:'([^']*)'|"([^"]*)")\]|\.([^.[\]]+)/g),
      (found) => (found[1] !== undefined ? Number(found[1]) : (found[2] ?? found[3] ?? found[4]))
    ),
    last = steps.pop();
  if (last === undefined || steps.concat(last).includes('__proto__')) return;
  /** @type {OpenRecord} */
  var holder = args;
  steps.forEach(function (step, at) {
    var next = at + 1 < steps.length ? steps[at + 1] : last;
    if (!holder[step] || typeof holder[step] !== 'object') holder[step] = typeof next === 'number' ? [] : {};
    holder = holder[step];
  });
  if (typeof piece.stringValue === 'string')
    holder[last] = (typeof holder[last] === 'string' ? holder[last] : '') + piece.stringValue;
  else if (typeof piece.numberValue === 'number') holder[last] = piece.numberValue;
  else if (typeof piece.boolValue === 'boolean') holder[last] = piece.boolValue;
  else if ('nullValue' in piece) holder[last] = null;
}
/**
 * @param {GeminiToolState} toolState
 * @returns {NativeToolCall[]}
 */
function geminiClosePartialCall(toolState) {
  var call = toolState.partial;
  toolState.partial = null;
  if (!call) return [];
  /** @type {NativeToolCall} */
  var whole = {
    index: call.index,
    id: call.id,
    type: 'function',
    function: { name: call.name, arguments: JSON.stringify(call.args) },
  };
  if (call.signature) whole.signature = call.signature;
  return [whole];
}
/**
 * Gathers a call that arrives in pieces and passes it on once it is whole.
 * @param {OpenRecord} call
 * @param {string} name
 * @param {GeminiToolState} toolState
 * @returns {NativeToolCall[]}
 */
function geminiPartialCallDeltas(call, name, toolState) {
  var earlier = toolState.partial && name && name !== toolState.partial.name ? geminiClosePartialCall(toolState) : [],
    open = toolState.partial;
  if (!open) {
    open = toolState.partial = { index: toolState.nextIndex++, id: '', name: name, args: {}, signature: '' };
    open.id = String(call.id || 'call_gemini_' + toolState.nextIndex);
  }
  if (call.args && typeof call.args === 'object') Object.assign(open.args, call.args);
  for (var piece of Array.isArray(call.partialArgs) ? call.partialArgs : [])
    if (piece && typeof piece === 'object') geminiSetPartialArgument(open.args, piece);
  return call.willContinue === true ? earlier : earlier.concat(geminiClosePartialCall(toolState));
}
/**
 * @param {OpenRecord} call Gemini's functionCall part.
 * @param {GeminiToolState} toolState
 * @returns {NativeToolCall[]}
 */
function geminiStreamFunctionCallDeltas(call, toolState) {
  if (!call || typeof call !== 'object') return [];
  var /** @type {NativeToolCall[]} */ deltas = [],
    name = typeof call.name === 'string' && call.name ? call.name : '',
    active = toolState.active,
    inPieces = Array.isArray(call.partialArgs) || call.willContinue === true;
  if (name ? inPieces && !antiFilterToolName(name) : toolState.partial)
    return geminiPartialCallDeltas(call, name, toolState);
  // Only the reply written through a tool is passed on piece by piece (70); any other call comes whole in one part,
  // the same tool twice in a row included.
  if (name && !antiFilterToolName(name)) {
    var closing = geminiFlushOpenToolCallDelta(toolState);
    if (closing) deltas.push(closing);
    toolState.active = null;
    deltas.push({
      index: toolState.nextIndex++,
      id: String(call.id || 'call_gemini_' + toolState.nextIndex),
      type: 'function',
      function: { name: name, arguments: JSON.stringify(call.args && typeof call.args === 'object' ? call.args : {}) },
    });
    return deltas;
  }
  if (!active || active.closed || (name && active.name && name !== active.name)) {
    if (active && active.openedField && !active.closed) {
      deltas.push({ index: active.index, function: { arguments: '"}' } });
      active.closed = true;
    }
    active = {
      index: toolState.nextIndex++,
      id: String(call.id || 'call_gemini_' + toolState.nextIndex),
      name: name,
      announced: false,
      openedField: '',
      emitted: '',
      closed: false,
    };
    toolState.active = active;
  } else {
    if (!active.name && name) active.name = name;
    if (!active.id && call.id) active.id = String(call.id);
  }
  // Both closures below run only after active is set above.
  /** @param {string} argsChunk */
  function pushChunk(argsChunk) {
    /** @type {NativeToolCall} */
    var entry = { index: /** @type {GeminiActiveToolCall} */ (active).index, function: { arguments: argsChunk } };
    if (!(/** @type {GeminiActiveToolCall} */ (active).announced)) {
      /** @type {GeminiActiveToolCall} */ (active).announced = true;
      entry.id = /** @type {GeminiActiveToolCall} */ (active).id;
      entry.type = 'function';
      if (/** @type {GeminiActiveToolCall} */ (active).name)
        entry.function.name = /** @type {GeminiActiveToolCall} */ (active).name;
    }
    deltas.push(entry);
  }
  /** @type {NativeJsonValue[]} */
  var partials = Array.isArray(call.partialArgs) ? call.partialArgs : [];
  if (partials.length) {
    partials.forEach(function (fragment) {
      if (!fragment || typeof fragment !== 'object') return;
      var match = /^\$\.([A-Za-z0-9_]+)$/.exec(String(fragment.jsonPath || ''));
      if (!match || typeof fragment.stringValue !== 'string') return;
      var field = match[1],
        piece = fragment.stringValue;
      if (!(/** @type {GeminiActiveToolCall} */ (active).openedField)) {
        /** @type {GeminiActiveToolCall} */ (active).openedField = field;
        /** @type {GeminiActiveToolCall} */ (active).emitted = piece;
        pushChunk('{' + JSON.stringify(field) + ':"' + geminiEncodeJsonStringFragment(piece));
      } else if (/** @type {GeminiActiveToolCall} */ (active).openedField === field) {
        /** @type {GeminiActiveToolCall} */ (active).emitted += piece;
        pushChunk(geminiEncodeJsonStringFragment(piece));
      }
    });
    if (call.willContinue !== true && active.openedField && !active.closed) {
      pushChunk('"}');
      active.closed = true;
    }
    return deltas;
  }
  if (call.args && typeof call.args === 'object' && !Array.isArray(call.args)) {
    var argKeys = Object.keys(call.args);
    // An empty args:{} placeholder frame may precede partialArgs chunks; keep the call open without emitting "{}".
    if (!argKeys.length) return deltas;
    var stringKey =
      typeof call.args.content === 'string'
        ? 'content'
        : argKeys.find(function (key) {
            return typeof call.args[key] === 'string';
          }) || '';
    if (active.openedField && stringKey === active.openedField) {
      var nextText = call.args[stringKey],
        addition = nextText.startsWith(active.emitted) ? nextText.slice(active.emitted.length) : nextText;
      if (addition) {
        active.emitted += addition;
        pushChunk(geminiEncodeJsonStringFragment(addition));
      }
      if (call.willContinue !== true && !active.closed) {
        pushChunk('"}');
        active.closed = true;
      }
      return deltas;
    }
    if (stringKey && call.willContinue === true) {
      active.openedField = stringKey;
      active.emitted = call.args[stringKey];
      pushChunk('{' + JSON.stringify(stringKey) + ':"' + geminiEncodeJsonStringFragment(active.emitted));
      return deltas;
    }
    if (!active.closed) {
      if (stringKey && !active.announced) {
        // Keep the field open in case a proxy emits subsequent chunks for the same call; closed on stream end.
        active.openedField = stringKey;
        active.emitted = call.args[stringKey];
        pushChunk('{' + JSON.stringify(stringKey) + ':"' + geminiEncodeJsonStringFragment(active.emitted));
      } else {
        pushChunk(JSON.stringify(call.args));
        active.closed = true;
      }
    }
  }
  return deltas;
}
/**
 * @param {GeminiToolState} toolState
 * @returns {NativeToolCall | null}
 */
function geminiFlushOpenToolCallDelta(toolState) {
  var active = toolState && toolState.active;
  if (!active || !active.openedField || active.closed) return null;
  active.closed = true;
  return { index: active.index, function: { arguments: '"}' } };
}
// streamChunk: one frame of a stream, where a usage-only frame without candidates is normal.
/**
 * @param {string} protocol
 * @param {OpenRecord} json The native reply, or one stream frame.
 * @param {boolean} [hasContent] Earlier frames already carried content.
 * @param {boolean} [streamChunk]
 * @param {GeminiToolState} [toolState]
 * @returns {NativeCompletionResult}
 */
function nativeProviderCompletion(protocol, json, hasContent, streamChunk, toolState) {
  if (json.error) return /** @type {{ error: unknown }} */ (json);
  if (protocol === 'gemini' && json.promptFeedback && json.promptFeedback.blockReason)
    return { error: geminiBlockError(json.promptFeedback) };
  if (protocol === 'gemini' && !streamChunk && !geminiHasCandidates(json))
    return { error: geminiNoCandidateError(json) };
  var candidate = (json.candidates && json.candidates[0]) || {},
    /** @type {OpenRecord[]} */ parts =
      protocol === 'anthropic' ? json.content || [] : (candidate.content && candidate.content.parts) || [],
    /** @type {NativeCompletionMessage} */ message = { role: 'assistant', content: '', reasoning_content: '' },
    /** @type {NativeToolCall[]} */ toolCalls = [];
  var /** @type {NativeMessagePart[]} */ thinkingBlocks = [];
  parts.forEach(function (part) {
    if (part.signature || part.thoughtSignature) message.reasoning_signature = part.signature || part.thoughtSignature;
    if (protocol === 'anthropic' && /^(?:redacted_)?thinking$/.test(part.type)) thinkingBlocks.push(part);
    if (protocol === 'anthropic' && part.type === 'tool_use')
      toolCalls.push({
        id: String(part.id || 'call_claude_' + (toolCalls.length + 1)),
        type: 'function',
        function: { name: String(part.name || ''), arguments: JSON.stringify(part.input || {}) },
      });
    if (protocol === 'anthropic' && part.type === 'thinking') message.reasoning_content += part.thinking || '';
    else if (typeof part.text === 'string') message[part.thought ? 'reasoning_content' : 'content'] += part.text;
    else if (protocol === 'gemini' && part.functionCall && typeof part.functionCall === 'object') {
      if (streamChunk && toolState) {
        var deltas = geminiStreamFunctionCallDeltas(part.functionCall, toolState);
        if (part.thoughtSignature && deltas.length) deltas[deltas.length - 1].signature = part.thoughtSignature;
        else if (part.thoughtSignature && toolState.partial) toolState.partial.signature = part.thoughtSignature;
        toolCalls.push.apply(toolCalls, deltas);
      } else {
        var fc = part.functionCall,
          argsObj = fc.args && typeof fc.args === 'object' ? fc.args : {};
        toolCalls.push({
          id: String(fc.id || 'call_gemini_' + (toolCalls.length + 1)),
          type: 'function',
          function: {
            name: String(fc.name || ''),
            arguments: JSON.stringify(argsObj),
          },
        });
        if (part.thoughtSignature) toolCalls[toolCalls.length - 1].signature = part.thoughtSignature;
      }
    }
  });
  if (toolCalls.length) message.tool_calls = toolCalls;
  if (toolCalls.length && thinkingBlocks.length) message.thinking_blocks = thinkingBlocks;
  var finish = nativeProviderFinishReason(json.stop_reason || candidate.finishReason);
  if (protocol === 'gemini' && streamChunk && finish && toolState) {
    var closing = geminiFlushOpenToolCallDelta(toolState),
      rest = geminiClosePartialCall(toolState).concat(closing || []);
    if (rest.length) message.tool_calls = (message.tool_calls || []).concat(rest);
  }
  var hasToolOutput = !!(message.tool_calls && message.tool_calls.length) || !!(toolState && toolState.sawToolCalls);
  var error = nativeProviderStopError(
    protocol,
    protocol === 'anthropic' ? json : candidate,
    hasContent || !!message.content.trim() || hasToolOutput
  );
  if (error) return { error: error };
  if (protocol === 'gemini' && finish === 'stop' && hasToolOutput) finish = 'tool_calls';
  return {
    id: json.id || json.responseId || '',
    object: 'chat.completion',
    model: json.model || json.modelVersion || '',
    choices: [
      {
        index: 0,
        message: message,
        finish_reason: finish,
      },
    ],
    usage: nativeProviderUsage(protocol, protocol === 'anthropic' ? json.usage : json.usageMetadata),
  };
}
// What a Claude stream has opened so far: its tool calls by block, and the thinking that has to go back with them.
/** @typedef {{ calls: Record<string, number>, count: number, thinking: Record<string, OpenRecord> }} AnthropicStreamState */
/**
 * @param {string} at The block's index.
 * @param {OpenRecord} block
 * @param {AnthropicStreamState} state
 * @returns {Partial<NativeCompletionMessage>}
 */
function anthropicBlockStart(at, block, state) {
  var /** @type {Partial<NativeCompletionMessage>} */ delta = {};
  if (block.type === 'text') delta.content = block.text || '';
  if (block.type === 'thinking') delta.reasoning_content = block.thinking || '';
  if (block.signature) delta.reasoning_signature = block.signature;
  if (/^(?:redacted_)?thinking$/.test(block.type)) state.thinking[at] = Object.assign({}, block);
  if (block.type !== 'tool_use') return delta;
  state.calls[at] = state.count++;
  delta.tool_calls = [
    {
      index: state.calls[at],
      id: String(block.id || 'call_claude_' + state.count),
      type: 'function',
      function: { name: String(block.name || ''), arguments: '' },
    },
  ];
  return delta;
}
/**
 * @param {string} at The block's index.
 * @param {OpenRecord} piece
 * @param {AnthropicStreamState} state
 * @returns {Partial<NativeCompletionMessage>}
 */
function anthropicBlockPiece(at, piece, state) {
  var thinking = state.thinking[at] || {};
  if (piece.type === 'text_delta') return { content: piece.text || '' };
  if (piece.type === 'thinking_delta') {
    thinking.thinking = String(thinking.thinking || '') + (piece.thinking || '');
    return { reasoning_content: piece.thinking || '' };
  }
  if (piece.type === 'signature_delta') {
    thinking.signature = String(thinking.signature || '') + (piece.signature || '');
    return { reasoning_signature: piece.signature || '' };
  }
  if (piece.type === 'input_json_delta' && Object.hasOwn(state.calls, at))
    return { tool_calls: [{ index: state.calls[at], function: { arguments: String(piece.partial_json || '') } }] };
  return {};
}
/**
 * One block frame as an OpenAI delta.
 * @param {OpenRecord} json
 * @param {AnthropicStreamState} state
 * @returns {Partial<NativeCompletionMessage>}
 */
function anthropicStreamDelta(json, state) {
  var at = String(json.index);
  if (json.type === 'content_block_start') return anthropicBlockStart(at, json.content_block || {}, state);
  if (json.type === 'content_block_delta') return anthropicBlockPiece(at, json.delta || {}, state);
  var thinking = Object.values(state.thinking);
  return json.type === 'message_delta' && state.count && thinking.length ? { thinking_blocks: thinking } : {};
}
/** @typedef {ReadableStreamDefaultController<Uint8Array>} NativeStreamController */
/**
 * @param {AppProviderRoute} route
 * @param {Response} response The provider's successful response.
 * @param {boolean} streaming
 * @param {AbortSignal | null} [signal]
 * @param {(usage: OpenRecord | null | undefined) => void} [reportUsage] Told the usage an Anthropic reply starts with.
 */
function nativeProviderResponse(route, response, streaming, signal, reportUsage) {
  var headers = new Headers(response.headers),
    protocol = route.protocol;
  headers.delete('content-length');
  headers.delete('content-encoding');
  // Transform JSON incrementally too: fetchCompatibleCompletion must not wait for the whole body,
  // otherwise existing cancellation/idle readers could not interrupt a stalled non-stream response.
  // Drive the upstream reader directly instead of pipeThrough(TransformStream) so aborting the
  // request immediately breaks a stalled Gemini/Anthropic SSE connection without hanging on cancel().
  var decoder = new TextDecoder(),
    encoder = new TextEncoder(),
    buffer = '',
    /** @type {OpenRecord} */ usage = {},
    hasContent = false,
    sawStreamEvent = false,
    geminiCandidateSeen = false,
    /** @type {OpenRecord | null} */ geminiLastFrame = null,
    /** @type {GeminiToolState} */ geminiToolState = { nextIndex: 0, active: null, sawToolCalls: false },
    /** @type {AnthropicStreamState} */ anthropicState = { calls: {}, count: 0, thinking: {} },
    finished = false,
    upstream = response.body && typeof response.body.getReader === 'function' ? response.body.getReader() : null,
    upstreamCancelled = false,
    /** @type {NativeStreamController | null} */ streamController = null,
    enqueuedInPull = false;
  function cancelUpstream() {
    if (signal) signal.removeEventListener('abort', onAbort);
    if (!upstream || upstreamCancelled) return;
    upstreamCancelled = true;
    try {
      Promise.resolve(upstream.cancel()).catch(function () {});
    } catch {
      // Best-effort teardown: the target may already be closed.
    }
  }
  function onAbort() {
    if (finished) return;
    finished = true;
    cancelUpstream();
    if (streamController) {
      try {
        var abortError = new Error('已取消');
        abortError.name = 'AbortError';
        streamController.error(abortError);
      } catch {
        // The stream may already be closed or errored.
      }
    }
  }
  /**
   * @param {NativeStreamController} controller
   * @param {Uint8Array} bytes
   */
  function enqueueBytes(controller, bytes) {
    enqueuedInPull = true;
    controller.enqueue(bytes);
  }
  /**
   * @param {NativeStreamController} controller
   * @param {unknown} value
   */
  function emit(controller, value) {
    enqueueBytes(controller, encoder.encode('data: ' + JSON.stringify(value) + '\n\n'));
  }
  /** @param {NativeStreamController} controller */
  function closeStream(controller) {
    if (!finished) finished = true;
    cancelUpstream();
    try {
      controller.close();
    } catch {
      // Best-effort teardown: the target may already be closed.
    }
  }
  /**
   * @param {NativeStreamController} controller
   * @param {unknown} error
   */
  function failStream(controller, error) {
    if (finished) return;
    finished = true;
    cancelUpstream();
    controller.error(error);
  }
  /** @param {NativeStreamController} controller */
  function end(controller) {
    if (finished) return;
    finished = true;
    enqueueBytes(controller, encoder.encode('data: [DONE]\n\n'));
  }
  /**
   * @param {NativeStreamController} controller
   * @param {string} raw One SSE event.
   */
  function event(controller, raw) {
    if (finished || !raw.trim()) return;
    var data = raw
      .split(/\r?\n/)
      .filter(function (line) {
        return line.startsWith('data:');
      })
      .map(function (line) {
        return line.slice(5).trimStart();
      })
      .join('\n');
    if (!data) return;
    sawStreamEvent = true;
    if (data === '[DONE]') {
      end(controller);
      return;
    }
    var json;
    try {
      json = JSON.parse(data);
    } catch {
      // One malformed SSE frame does not invalidate the rest of a native response.
      return;
    }
    if (!json || typeof json !== 'object') return;
    var /** @type {Partial<NativeCompletionMessage>} */ delta = {},
      finish = '',
      /** @type {NativeUsage | null} */ mappedUsage = null;
    if (json.error || json.type === 'error' || (json.promptFeedback && json.promptFeedback.blockReason)) {
      emit(controller, {
        status: json.status,
        error:
          json.error ||
          (json.type === 'error' ? { message: providerErrorText(json) } : geminiBlockError(json.promptFeedback)),
      });
      end(controller);
      return;
    }
    if (protocol === 'gemini') {
      // Usage can arrive across frames. Later completion counts must not erase an earlier hit.
      if (json.usageMetadata) json.usageMetadata = Object.assign(usage, json.usageMetadata);
      geminiLastFrame = json;
      if (geminiHasCandidates(json)) geminiCandidateSeen = true;
      var completion = nativeProviderCompletion(protocol, json, hasContent, true, geminiToolState);
      if (completion.error) {
        emit(controller, completion);
        end(controller);
        return;
      }
      // A failure's error is always set, so this is the completion.
      var choice = /** @type {NativeCompletion} */ (completion).choices[0];
      delta = choice.message;
      if (delta.tool_calls && delta.tool_calls.length) geminiToolState.sawToolCalls = true;
      finish = choice.finish_reason;
      mappedUsage = /** @type {NativeCompletion} */ (completion).usage;
    } else {
      if (json.type === 'message_start') {
        Object.assign(usage, json.message && json.message.usage);
        if (reportUsage) reportUsage(usage);
      }
      delta = anthropicStreamDelta(json, anthropicState);
      if (json.type === 'message_delta') {
        Object.assign(usage, json.usage);
        var stopError = nativeProviderStopError(protocol, json.delta || {}, hasContent);
        if (stopError) {
          emit(controller, { error: stopError });
          end(controller);
          return;
        }
        finish = nativeProviderFinishReason(json.delta && json.delta.stop_reason);
      }
      if (json.type === 'message_start' || json.usage) mappedUsage = nativeProviderUsage(protocol, usage);
      if (json.type === 'message_stop') {
        end(controller);
        return;
      }
    }
    if ((delta.content && delta.content.trim()) || (delta.tool_calls && delta.tool_calls.length)) hasContent = true;
    if (Object.keys(delta).length || finish || mappedUsage)
      emit(controller, {
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta: delta, finish_reason: finish || null }],
        usage: mappedUsage,
      });
    if (finish) end(controller);
  }
  /**
   * @param {NativeStreamController} controller
   * @param {boolean} flush The body has ended.
   */
  function consume(controller, flush) {
    // A native streaming endpoint can answer with a whole JSON error before the first SSE event.
    // Preserve that diagnosis instead of converting it into a broken connection.
    if (!streaming || (!sawStreamEvent && /^\s*\{/.test(buffer))) {
      var json;
      try {
        json = JSON.parse(buffer);
      } catch (error) {
        if (flush) throw error;
        return;
      }
      if (reportUsage) reportUsage(json.usage);
      enqueueBytes(controller, encoder.encode(JSON.stringify(nativeProviderCompletion(protocol, json))));
      finished = true;
      closeStream(controller);
      return;
    }
    var match;
    while ((match = /\r?\n\r?\n/.exec(buffer))) {
      var raw = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      event(controller, raw);
      if (finished) {
        closeStream(controller);
        return;
      }
    }
    if (flush) {
      event(controller, buffer);
      if (!finished && protocol === 'gemini' && geminiToolState.active && !geminiToolState.active.closed) {
        var closing = geminiFlushOpenToolCallDelta(geminiToolState);
        if (closing)
          emit(controller, {
            object: 'chat.completion.chunk',
            choices: [{ index: 0, delta: { tool_calls: [closing] }, finish_reason: null }],
            usage: null,
          });
      }
      if (!finished && protocol === 'gemini' && geminiLastFrame && !geminiCandidateSeen) {
        emit(controller, { error: geminiNoCandidateError(geminiLastFrame) });
        end(controller);
      }
      if (!finished) {
        emit(controller, {
          error: { message: '回复传到一半断开了' },
          interruptionReason: 'network_interrupted',
        });
        end(controller);
      }
      closeStream(controller);
    }
  }
  headers.set('Content-Type', streaming ? 'text/event-stream' : 'application/json');
  var stream = new ReadableStream({
    start: function (controller) {
      streamController = controller;
      if (signal) {
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      }
    },
    pull: async function (controller) {
      if (finished) return;
      if (!upstream) {
        try {
          buffer = await response.text();
          if (!finished) consume(controller, true);
        } catch (error) {
          failStream(controller, error);
        }
        return;
      }
      enqueuedInPull = false;
      while (!finished && !enqueuedInPull) {
        var item;
        try {
          item = await upstream.read();
        } catch (error) {
          failStream(controller, error);
          return;
        }
        if (finished) return;
        try {
          if (item.done) {
            buffer += decoder.decode();
            consume(controller, true);
            return;
          }
          buffer += decoder.decode(item.value, { stream: true });
          consume(controller, false);
        } catch (error) {
          failStream(controller, error);
          return;
        }
      }
    },
    cancel: function () {
      finished = true;
      cancelUpstream();
    },
  });
  return new Response(stream, { status: response.status, statusText: response.statusText, headers: headers });
}

/**
 * @param {AppProviderRoute} route
 * @param {{ signal?: AbortSignal, timeoutMs?: number }} [options]
 */
async function testProviderConnectivity(route, options) {
  options = options || {};
  var controller = new AbortController(),
    timedOut = false,
    timeoutMs = options.timeoutMs == null ? 60000 : Math.max(0, Number(options.timeoutMs) || 0),
    abort = function () {
      controller.abort();
    },
    requestRoute = Object.assign({}, route, { task: 'connectivity', capabilities: {} }),
    body = { model: route.model, messages: [{ role: 'user', content: 'Reply OK.' }], stream: false, max_tokens: 1024 };
  if (options.signal) {
    if (options.signal.aborted) abort();
    else options.signal.addEventListener('abort', abort, { once: true });
  }
  applyThinkingForRoute(body, requestRoute, route.requestOptions);
  // Small answer allowance plus the selected manual budget. Adaptive/auto has no fixed budget;
  // allow enough output for a reasoning model to reach its answer to this short prompt.
  var effort = nativeProviderThinkingEffort(body, requestRoute),
    preset =
      route.protocol === 'anthropic'
        ? ANTHROPIC_THINKING_PRESETS[effort]
        : route.protocol === 'gemini'
          ? GEMINI_THINKING_PRESETS[effort]
          : null;
  // Every preset but Anthropic's off and auto (null) has a budget.
  if (effort !== 'off')
    body.max_tokens = Math.max(
      4096,
      (preset && /** @type {number} */ (preset.budget) > 0 ? /** @type {number} */ (preset.budget) : 0) + 1024
    );
  var started = Date.now(),
    timer = timeoutMs
      ? setTimeout(function () {
          timedOut = true;
          abort();
        }, timeoutMs)
      : 0;
  try {
    var /** @type {Response | undefined} */ resp = await fetchCompatibleCompletion(
        requestRoute,
        body,
        controller.signal
      ),
      json = await resp.json(),
      result = completionFromJsonResponse(json);
    if (controller.signal.aborted) throw new DOMException('已取消', 'AbortError');
    if (!result.content.trim()) {
      var empty = /** @type {Error & { status?: number, responseText?: string }} */ (new Error('模型没有返回内容，请重试'));
      empty.status = resp.status;
      empty.responseText = JSON.stringify(json);
      throw empty;
    }
    return {
      ok: true,
      seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
      model: route.model,
      content: result.content,
    };
  } catch (error) {
    if (timedOut) {
      var timeoutError = new Error('连接测试超时（' + timeoutMs / 1000 + ' 秒）');
      markGenerationInterruption(timeoutError, 'connection_timeout');
      throw timeoutError;
    }
    if (resp && !(/** @type {{ status?: number }} */ (error).status))
      /** @type {{ status?: number }} */ (error).status = resp.status;
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    if (options.signal) options.signal.removeEventListener('abort', abort);
  }
}
