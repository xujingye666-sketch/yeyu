// The members of SillyTavern.getContext() that stand on something Yeyu already has. A frame's runtime hands its own
// SillyTavern object over once; everything here runs in the page and answers for that frame.

// ---- slash commands a card registers ----
var CARD_HOST_ARGUMENT_TYPE = Object.freeze({
    STRING: 'string',
    NUMBER: 'number',
    RANGE: 'range',
    BOOLEAN: 'bool',
    VARIABLE_NAME: 'varname',
    CLOSURE: 'closure',
    SUBCOMMAND: 'subcommand',
    LIST: 'list',
    DICTIONARY: 'dictionary',
  }),
  CARD_HOST_RESERVED_COMMANDS = ['/', '#', ':', 'parser-flag', 'breakpoint'],
  _cardHostCommands = new Map();
class CardHostSlashCommand {
  constructor() {
    Object.assign(this, {
      splitUnnamedArgument: false,
      rawQuotes: false,
      aliases: [],
      namedArgumentList: [],
      unnamedArgumentList: [],
    });
  }
  static fromProps(props) {
    return Object.assign(new this(), props);
  }
}
class CardHostEnumValue {
  constructor(value, description, type, typeIcon) {
    Object.assign(this, { value, description: description ?? null, type: type ?? 'enum', typeIcon: typeIcon ?? '◊' });
  }
  toString() {
    return this.value;
  }
}
function cardHostArgumentFields(props) {
  return {
    description: props.description,
    typeList: [].concat(props.typeList || []),
    isRequired: !!props.isRequired,
    acceptsMultiple: !!props.acceptsMultiple,
    defaultValue: props.defaultValue ?? null,
    enumList: []
      .concat(props.enumList || [])
      .map((row) => (row instanceof CardHostEnumValue ? row : new CardHostEnumValue(row))),
    enumProvider: props.enumProvider ?? null,
    forceEnum: !!props.forceEnum,
  };
}
// Constructors take their values in SillyTavern's order; fromProps takes them by name, a text being the usual type.
function cardHostArgumentProps(names, values) {
  return Object.fromEntries(names.map((name, index) => [name, values[index]]));
}
class CardHostSlashArgument {
  constructor(...values) {
    var names = ['description', 'typeList', 'isRequired', 'acceptsMultiple', 'defaultValue', 'enumList', 'enumProvider'];
    Object.assign(this, cardHostArgumentFields(cardHostArgumentProps(names.concat('forceEnum'), values)));
  }
  static fromProps(props) {
    var typed = Object.assign({}, props, { typeList: props.typeList ?? [CARD_HOST_ARGUMENT_TYPE.STRING] });
    return Object.assign(new this(), cardHostArgumentFields(typed));
  }
}
class CardHostSlashNamedArgument extends CardHostSlashArgument {
  constructor(name, ...values) {
    super();
    var names = ['description', 'typeList', 'isRequired', 'acceptsMultiple', 'defaultValue', 'enumList', 'aliasList'],
      props = cardHostArgumentProps(names.concat('enumProvider', 'forceEnum'), values);
    Object.assign(this, cardHostArgumentFields(props), { name: name, aliasList: [].concat(props.aliasList || []) });
  }
  static fromProps(props) {
    return Object.assign(super.fromProps(props), { name: props.name, aliasList: [].concat(props.aliasList || []) });
  }
}
// A command belongs to the card that added it: what stood under its names comes back when the card goes.
function cardHostCommandAdd(live, command) {
  if (!command || typeof command.name !== 'string' || !command.name || typeof command.callback !== 'function')
    throw new Error('命令需要名称和回调');
  var names = [command.name].concat(command.aliases || []);
  names.forEach(function (name) {
    var start = CARD_HOST_RESERVED_COMMANDS.find((reserved) => String(name).toLowerCase().startsWith(reserved));
    if (start) throw new Error('命令名称不能以“' + start + '”开头');
  });
  if (!_cardHostCommands.has(live)) _cardHostCommands.set(live, []);
  var added = _cardHostCommands.get(live),
    before = names.map(function (name) {
      return {
        name: name,
        command: hostWriteOwn(STSCRIPT_COMMANDS, name) ? STSCRIPT_COMMANDS[name] : null,
        unavailable: hostWriteOwn(STSCRIPT_UNAVAILABLE, name) ? STSCRIPT_UNAVAILABLE[name] : null,
      };
    }),
    made = stscriptAddCommand(
      Object.assign({}, command, {
        aliases: names.slice(1),
        help: command.helpString,
        source: 'card',
        dryRun: null,
        // A command line already under way holds on to the command.
        callback: function () {
          if (!_cardHostCommands.has(live)) throw new Error('登记命令 /' + names[0] + ' 的卡片脚本已经退出');
          return command.callback.apply(this, arguments);
        },
      })
    );
  before.forEach(function (row) {
    added.push(Object.assign(row, { made: made }));
  });
}
function cardHostCommandDropFor(live) {
  var added = _cardHostCommands.get(live);
  _cardHostCommands.delete(live);
  (added || []).reverse().forEach(function (row) {
    if (STSCRIPT_COMMANDS[row.name] !== row.made) {
      // Another card's command covers this one: it would bring the gone one back.
      _cardHostCommands.forEach(function (rows) {
        rows.forEach(function (other) {
          if (other.name !== row.name || other.command !== row.made) return;
          other.command = row.command;
          other.unavailable = row.unavailable;
        });
      });
      return;
    }
    if (row.command) STSCRIPT_COMMANDS[row.name] = row.command;
    else delete STSCRIPT_COMMANDS[row.name];
    if (row.unavailable) STSCRIPT_UNAVAILABLE[row.name] = row.unavailable;
  });
}
function cardHostSlashMembers(context, currentLive, execute) {
  class SlashCommandParser {
    static get commands() {
      return STSCRIPT_COMMANDS;
    }
    static addCommandObject(command) {
      cardHostCommandAdd(currentLive(), command);
    }
    static addCommandObjectUnsafe(command) {
      cardHostCommandAdd(currentLive(), command);
    }
    static addCommand(name, callback, aliases, helpString) {
      cardHostCommandAdd(currentLive(), CardHostSlashCommand.fromProps({ name, callback, aliases, helpString }));
    }
    get commands() {
      return STSCRIPT_COMMANDS;
    }
  }
  async function run(text, options) {
    return text ? execute(String(text), options || {}) : null;
  }
  return {
    SlashCommandParser: SlashCommandParser,
    SlashCommand: CardHostSlashCommand,
    SlashCommandArgument: CardHostSlashArgument,
    SlashCommandNamedArgument: CardHostSlashNamedArgument,
    SlashCommandEnumValue: CardHostEnumValue,
    ARGUMENT_TYPE: CARD_HOST_ARGUMENT_TYPE,
    executeSlashCommandsWithOptions: run,
    executeSlashCommands: function (text) {
      var names = [
        'handleParserErrors',
        'scope',
        'handleExecutionErrors',
        'parserFlags',
        'abortController',
        'onProgress',
      ];
      return run(text, Object.fromEntries(names.map((name, index) => [name, arguments[index + 1]])));
    },
    registerSlashCommand: function (name, callback, aliases, helpString) {
      SlashCommandParser.addCommand(name, callback, aliases, helpString);
    },
  };
}

// ---- popups as objects ----
function cardHostPopupClass(currentLive) {
  function withHeader(header, text) {
    return header ? '<h3>' + header + '</h3>' + (text ?? '') : text;
  }
  function ask(type) {
    return function (header, text, value, options) {
      return new Popup(withHeader(header, text), type, value, options).show();
    };
  }
  // One list for everything scripts have open, callGenericPopup's included.
  var util = {
    get lastResult() {
      return _cardHostPopupLast;
    },
    get popups() {
      return Array.from(_cardHostPopups);
    },
    isPopupOpen: function () {
      return _cardHostPopups.size > 0;
    },
    getTopmostModalLayer: function () {
      return getTopOpenModal() || document.body;
    },
  };
  var shown = new WeakSet(),
    settings = new WeakMap();
  class Popup {
    constructor(content, type, inputValue, options) {
      settings.set(this, options);
      cardHostPopupCreate(currentLive(), content, type, inputValue, Object.assign({ popup: this }, options));
    }
    show() {
      // Kept by a script that has gone since, it stays shut.
      if (cardFrontendInDryRun(currentLive())) return Promise.resolve(null);
      if (!shown.has(this)) {
        shown.add(this);
        cardHostPopupReveal(this, settings.get(this));
      }
      return this.promise;
    }
  }
  Popup.util = util;
  Popup.show = {
    text: (header, text, options) => ask(CARD_HOST_POPUP_TYPE.TEXT)(header, text, null, options),
    confirm: (header, text, options) => ask(CARD_HOST_POPUP_TYPE.CONFIRM)(header, text, null, options),
    input: async function (header, text, value, options) {
      var answer = await ask(CARD_HOST_POPUP_TYPE.INPUT)(header, text, value ?? '', options);
      return answer === '' ? '' : answer ? String(answer) : null;
    },
  };
  return Popup;
}
// SillyTavern's older popup: named types, answers true, false or the typed text.
async function cardHostCallPopup(context, text, type, inputValue, options) {
  var kinds = CARD_HOST_POPUP_TYPE,
    named = { text: kinds.TEXT, char_not_selected: kinds.TEXT, input: kinds.INPUT },
    answer = await context.callGenericPopup(text, named[type || 'text'] || kinds.CONFIRM, inputValue, options);
  if (named[type] === kinds.INPUT) return typeof answer === 'string' ? answer : false;
  return answer === CARD_HOST_POPUP_RESULT.AFFIRMATIVE;
}

// ---- generation ----
function cardHostGenerationSchema(schema) {
  return schema
    ? { name: schema.name, description: schema.description, value: schema.value, strict: schema.strict }
    : undefined;
}
function cardHostGenerationConfig(params) {
  var config = { should_silence: true },
    schema = cardHostGenerationSchema(params.jsonSchema);
  if (schema) config.json_schema = JSON.parse(JSON.stringify(schema));
  if (Number(params.responseLength) > 0) config.custom_api = { max_tokens: Number(params.responseLength) };
  return config;
}
// Older callers pass the parameters one by one.
function cardHostNamedParameters(args, names) {
  if (!args.length || (args[0] && typeof args[0] === 'object' && !Array.isArray(args[0]))) return args[0] || {};
  return Object.fromEntries(names.map((name, index) => [name, args[index]]));
}
function cardHostGenerationMembers(helper) {
  function quiet() {
    var params = cardHostNamedParameters(Array.from(arguments), [
        'quietPrompt',
        'quietToLoud',
        'skipWIAN',
        'quietImage',
        'quietName',
        'responseLength',
        'forceChId',
        'jsonSchema',
      ]),
      config = cardHostGenerationConfig(params);
    if (params.quietImage) throw new Error('generateQuietPrompt 不支持附带图片，请使用 TavernHelper.generate');
    if (params.quietPrompt)
      config.injects = [
        {
          role: 'system',
          content: String(params.quietPrompt),
          position: 'in_chat',
          depth: 0,
          should_scan: false,
        },
      ];
    if (params.skipWIAN)
      config.overrides = {
        world_info_before: '',
        world_info_after: '',
        chat_history: { with_depth_entries: false, author_note: '' },
      };
    return helper.generate(config).then(function (text) {
      if (typeof text !== 'string') return text;
      if (params.trimToSentence) text = YeyuPure.trimToEndSentence(text);
      var parsed = params.removeReasoning === false ? null : stscriptParseReasoningText(text, true);
      return parsed ? parsed.content : text;
    });
  }
  function raw() {
    var params = cardHostNamedParameters(Array.from(arguments), [
        'prompt',
        'api',
        'instructOverride',
        'quietToLoud',
        'systemPrompt',
        'responseLength',
        'trimNames',
        'prefill',
        'jsonSchema',
      ]),
      config = cardHostGenerationConfig(params),
      prompts = Array.isArray(params.prompt)
        ? params.prompt.map((row) => ({ role: row.role, content: row.content }))
        : [{ role: 'user', content: String(params.prompt || '').trim() }];
    if (params.systemPrompt) prompts.unshift({ role: 'system', content: String(params.systemPrompt).trim() });
    if (params.prefill) prompts.push({ role: 'assistant', content: String(params.prefill) });
    config.ordered_prompts = prompts.filter((row) => row.content);
    if (!config.ordered_prompts.length) throw new Error('No messages provided');
    return helper.generateRaw(config);
  }
  return { generateQuietPrompt: quiet, generateRaw: raw };
}

// ---- small helpers ----
class CardHostWorkerWrapper {
  constructor(callback) {
    this.isBusy = false;
    this.callback = callback;
  }
  async update() {
    if (this.isBusy) return;
    try {
      this.isBusy = true;
      await this.callback.apply(this, arguments);
    } finally {
      this.isBusy = false;
    }
  }
}
function cardHostDateTime(timestamp) {
  var date = new Date(timestamp === undefined ? Date.now() : timestamp),
    pad = (value, width) => String(value).padStart(width || 2, '0');
  return (
    [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-') +
    '@' +
    pad(date.getHours()) +
    'h' +
    pad(date.getMinutes()) +
    'm' +
    pad(date.getSeconds()) +
    's' +
    pad(date.getMilliseconds(), 3) +
    'ms'
  );
}
// Text values scripts keep for this device, apart from the cards and chats.
var CARD_HOST_ACCOUNT_PREFIX = 'yeyu-card-account:',
  // A preview keeps nothing.
  cardHostAccountStorage = (currentLive) =>
    Object.freeze({
      getItem: (key) => localStorage.getItem(CARD_HOST_ACCOUNT_PREFIX + key),
      setItem: (key, value) => {
        if (!cardFrontendInDryRun(currentLive())) localStorage.setItem(CARD_HOST_ACCOUNT_PREFIX + key, String(value));
      },
      removeItem: (key) => {
        if (!cardFrontendInDryRun(currentLive())) localStorage.removeItem(CARD_HOST_ACCOUNT_PREFIX + key);
      },
      getState: () =>
        Object.fromEntries(
          Object.keys(localStorage)
            .filter((key) => key.startsWith(CARD_HOST_ACCOUNT_PREFIX))
            .map((key) => [key.slice(CARD_HOST_ACCOUNT_PREFIX.length), localStorage.getItem(key)])
        ),
    });
function cardHostTextMembers(context) {
  var words = Object.create(null);
  function translate(text, key) {
    var name = key || text;
    return name == null ? '' : words[name] || text;
  }
  return {
    t: function (strings) {
      var values = Array.from(arguments).slice(1),
        text = strings.reduce((all, part, at) => all + part + (values[at] !== undefined ? '${' + at + '}' : ''), '');
      return translate(text).replace(/\$\{(\d+)\}/g, (_, at) => values[at]);
    },
    translate: translate,
    addLocaleData: function (locale, data) {
      if (locale !== context.getCurrentLocale()) return;
      Object.keys(data).forEach(function (name) {
        // What is there already stays.
        if (!(name in words)) words[name] = data[name];
      });
    },
    humanizedDateTime: cardHostDateTime,
    // With a chat API SillyTavern leaves the padding out as well.
    getTokenCount: (text) => (typeof text === 'string' && text ? estTokens(text) : 0),
    getTokenCountAsync: async (text) => (typeof text === 'string' && text ? estTokens(text) : 0),
    parseReasoningFromString: function (text, options, ownTemplate) {
      var template = ownTemplate || stscriptActiveReasoningTemplate();
      if (!template || !template.prefix || !template.suffix) return null;
      return (
        stscriptParseReasoningText(text, !(options && options.strict === false), template) || {
          reasoning: '',
          content: String(text),
        }
      );
    },
    extractMessageFromData: function (data) {
      if (typeof data === 'string') return data;
      var choice = data && data.choices && data.choices[0];
      return String((choice && ((choice.message && choice.message.content) ?? choice.text)) ?? (data && data.content) ?? '');
    },
  };
}
// Cards carry their tags as words; SillyTavern lists every tag once and notes who has which.
function cardHostTags() {
  var tags = new Map(),
    map = {};
  D.characters.forEach(function (char) {
    map[char.id] = (Array.isArray(char.tags) ? char.tags : []).map(function (name) {
      tags.set(String(name), { id: String(name), name: String(name) });
      return String(name);
    });
  });
  return { tags: Array.from(tags.values()), tagMap: map };
}
function cardHostStateValues() {
  // Read together with the rest of the context, both come from one look.
  var looked = null;
  function tagState() {
    if (!looked) {
      looked = cardHostTags();
      Promise.resolve().then(function () {
        looked = null;
      });
    }
    return looked;
  }
  return {
    groups: () => [],
    groupId: () => null,
    onlineStatus: () => resolveApiRoute('chat').model || 'no_connection',
    tags: () => tagState().tags,
    tagMap: () => tagState().tagMap,
  };
}
// ---- tools for the model (71) ----
// `Failure` is the frame's own Error, which is what its scripts test a failed call against.
function cardHostToolMembers(currentLive, Failure) {
  function definition(tool) {
    return {
      displayName: tool.displayName,
      stealth: tool.stealth,
      toFunctionOpenAI: () => functionToolOpenAI(tool),
      invoke: (parameters) => tool.action(parameters),
      formatMessage: (parameters) => functionToolMessage(tool.name, parameters),
      shouldRegister: async () => (typeof tool.shouldRegister === 'function' ? await tool.shouldRegister() : true),
    };
  }
  var manager = {
    get tools() {
      return Array.from(_functionTools.values(), definition);
    },
    get RECURSE_LIMIT() {
      return functionToolsRecurseLimit(activeCompletionPresetRaw());
    },
    // SillyTavern's first version took the parts one by one.
    registerFunctionTool: function (tool, description, parameters, action) {
      if (tool && typeof tool === 'object') functionToolRegister(tool, currentLive());
      else
        functionToolRegister(
          { name: tool, description: description, parameters: parameters, action: action },
          currentLive()
        );
    },
    unregisterFunctionTool: functionToolUnregister,
    invokeFunctionTool: async function (name, parameters) {
      var result = await functionToolInvoke(name, parameters);
      return result instanceof Error ? Object.assign(new Failure(result.message), { cause: name }) : result;
    },
    isStealthTool: functionToolIsStealth,
    getDisplayName: functionToolDisplayName,
    formatToolCallMessage: functionToolMessage,
    registerFunctionToolsOpenAI: async function (data) {
      var tools = await functionToolDefinitions();
      if (tools.length) Object.assign(data, { tools: tools, tool_choice: 'auto' });
    },
    isToolCallingSupported: (settings, model) => functionToolsSupported(settings || undefined, null, model),
    canPerformToolCalls: (type, settings, model) =>
      functionToolsTypeAllowed(type) && functionToolsSupported(settings || undefined, null, model),
  };
  return {
    ToolManager: manager,
    registerFunctionTool: manager.registerFunctionTool,
    unregisterFunctionTool: manager.unregisterFunctionTool,
    isToolCallingSupported: manager.isToolCallingSupported,
    canPerformToolCalls: manager.canPerformToolCalls,
  };
}

// Completes a frame's SillyTavern object. `frame`: its token, window, TavernHelper and `execute(text, options)`, which
// runs commands as the frame's other ones.
function cardHostExtendContext(context, frame) {
  function currentLive() {
    return cardFrontendDirectLive(frame.token, frame.window);
  }
  Object.assign(
    context,
    cardHostSlashMembers(context, currentLive, frame.execute),
    cardHostGenerationMembers(frame.helper),
    cardHostTextMembers(context),
    cardHostToolMembers(currentLive, frame.window.Error),
    {
      event_types: context.eventTypes,
      accountStorage: cardHostAccountStorage(currentLive),
      Popup: cardHostPopupClass(currentLive),
      callPopup: (text, type, value, options) => cardHostCallPopup(context, text, type, value, options),
      ModuleWorkerWrapper: CardHostWorkerWrapper,
      isGenerating: () => _generationState !== 'idle',
      // Enter starts a new line in the message box, whatever the keyboard.
      shouldSendOnEnter: () => false,
      isMobile: () => matchMedia('(pointer: coarse)').matches,
      getTokenizerModel: () => resolveApiRoute('chat').model,
      updateReasoningUI: (message) => {
        // A number, an element of the message or a jQuery object around one.
        var node = message && message.jquery ? message[0] : message,
          row = node && node.closest && node.closest('.mes'),
          index = row ? Number(row.getAttribute('mesid')) : node;
        if (typeof index === 'number') frame.helper.refreshOneMessage(index);
      },
      // Cards are always loaded whole.
      unshallowCharacter: async () => {},
      unshallowGroupMembers: async () => {},
      macros: {
        register: (name, options) => context.registerMacro(name, options && options.handler),
        registry: { unregisterMacro: context.unregisterMacro },
      },
      chatInput: {
        send: function (text) {
          if (typeof text === 'string' && !cardFrontendInDryRun(currentLive())) {
            $('send_textarea').value = text;
            $('send_textarea').dispatchEvent(new Event('input', { bubbles: true }));
          }
          return context.generate();
        },
      },
    }
  );
  var values = cardHostStateValues();
  Object.keys(values).forEach(function (key) {
    Object.defineProperty(context, key, { enumerable: true, configurable: true, get: values[key] });
  });
}
