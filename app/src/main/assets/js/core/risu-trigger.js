/* global module, process */
// Guarded CommonJS export and Node runtime detection are used by tests.

// Card data: a trigger, its conditions and effects are card JSON whose fields depend on their type.
/** @typedef {OpenRecord} RisuTriggerData  A trigger: comment, type, conditions, effect list, lowLevelAccess. */
/** @typedef {OpenRecord} RisuTriggerCondition */
/** @typedef {OpenRecord} RisuTriggerEffect */
/** @typedef {OpenRecord} RisuTriggerMessage  A host chat row: role plus data, content or text. */
/** @typedef {OpenRecord} RisuTriggerLorebook  A current-format entry, or a legacy [name, content, activation] row. */
/** @typedef {OpenRecord & {code: string, message: string}} RisuTriggerDiagnostic */
/** @typedef {Error & {code: string, details: OpenRecord}} RisuTriggerFailure */
/** @typedef {OpenRecord | null | undefined} RisuTriggerHostResult  What command and Lua hand back. */

/**
 * @typedef {Object} RisuTriggerRenderMeta
 * @property {RisuTriggerEffect} [effect]
 * @property {string} [field]
 * @property {string} [mode]
 * @property {RisuTriggerCondition} [condition]
 * @property {RisuTriggerData} [trigger]
 */
/** @typedef {{kind: 'risu-v2', resultFormat: string, replacement: string}} RisuTriggerReplaceSpec */
/** @typedef {'regexMatch' | 'regexTest' | 'regexSplit' | 'regexReplace'} RisuTriggerRegexName */
/** @typedef {(input: string, pattern: string, flags: string, meta: RisuTriggerRenderMeta) => unknown} RisuTriggerRegexCallback */
/**
 * @typedef {(input: string, pattern: string, flags: string, specification: RisuTriggerReplaceSpec | undefined,
 *   meta: RisuTriggerRenderMeta) => unknown} RisuTriggerRegexReplaceCallback
 */
/**
 * @typedef {Object} RisuTriggerRegexCall
 * @property {unknown} [input]
 * @property {unknown} pattern
 * @property {unknown} [flags]
 * @property {RisuTriggerRenderMeta} [meta]
 * @property {RisuTriggerReplaceSpec} [specification]  regexReplace only.
 */
/**
 * @typedef {Object} RisuTriggerRegexKind
 * @property {(call: RisuTriggerRegexCall) => unknown} native  Converts the call's fields in upstream's order.
 * @property {(result: unknown) => unknown} read  How the host callback's result reads.
 */

/**
 * The host API a command effect receives.
 * @typedef {Object} RisuTriggerCommandApi
 * @property {string} mode
 * @property {RisuTriggerEffect} effect
 * @property {() => RisuTriggerMessage[]} getMessages
 * @property {(rows: RisuTriggerMessage[]) => void} setMessages
 * @property {(key: string) => Promise<string>} getVar
 * @property {(key: string, value: unknown, effect: RisuTriggerEffect) => Promise<void>} setVar
 * @property {(text: unknown, meta?: RisuTriggerRenderMeta) => Promise<string>} render
 * @property {(name: unknown) => Promise<{messages: RisuTriggerMessage[], sendAIprompt: boolean, stopSending: boolean}>} runTrigger
 */
/**
 * What runLua receives besides the code and mode.
 * @typedef {Object} RisuTriggerLuaExtra
 * @property {unknown} mode  The manual trigger name in manual runs.
 * @property {(key: string) => Promise<string>} getVar
 * @property {(key: string, value: unknown) => Promise<void>} setVar
 * @property {RisuTriggerMessage[]} messages
 * @property {boolean} lowLevelAccess
 * @property {Record<string, string>} localVariables
 */

/**
 * The host context of a run. Callbacks may answer synchronously or with a promise.
 * @typedef {Object} RisuTriggerHost
 * @property {(text: string, meta: RisuTriggerRenderMeta) => unknown} [render]  Required.
 * @property {(row: RisuTriggerDiagnostic) => unknown} [diagnostic]
 * @property {unknown} [manualName]
 * @property {unknown} [recursiveCount]
 * @property {unknown} [maxDepth]
 * @property {OpenRecord} [limits]
 * @property {unknown} [transientVariables]
 * @property {OpenRecord} [tempVars]
 * @property {OpenRecord} [defaultVariables]  A Map, [key, value] rows or a plain object.
 * @property {OpenRecord} [additionalSystemPrompt]
 * @property {OpenRecord} [additonalSysPrompt]  Upstream's misspelt alias.
 * @property {unknown} [sendAIprompt]
 * @property {unknown} [stopSending]
 * @property {unknown} [displayState]
 * @property {unknown} [displayData]
 * @property {unknown} [requestState]
 * @property {(key: string) => unknown} [getVar]
 * @property {(key: string, value: string) => unknown} [setVar]
 * @property {OpenRecord} [variables]
 * @property {(trigger: RisuTriggerData) => unknown} [hasLowLevelAccess]
 * @property {unknown} [lowLevelAccess]
 * @property {unknown} [allowNativeRegex]
 * @property {RisuTriggerRegexCallback} [regexMatch]
 * @property {RisuTriggerRegexCallback} [regexTest]
 * @property {RisuTriggerRegexCallback} [regexSplit]
 * @property {RisuTriggerRegexReplaceCallback} [regexReplace]
 * @property {() => unknown} [yieldControl]
 * @property {AbortSignal} [signal]
 * @property {() => unknown} [getMessages]
 * @property {(rows: RisuTriggerMessage[]) => unknown} [setMessages]
 * @property {OpenRecord} [messages]  A message array, or a store with get and set.
 * @property {OpenRecord} [chat]  Holds the message array as `message`.
 * @property {() => unknown} [getLorebooks]
 * @property {(books: RisuTriggerLorebook[] | null) => unknown} [setLorebooks]
 * @property {OpenRecord} [lorebooks]  A mutable lorebook array.
 * @property {(text: string, api: RisuTriggerCommandApi) => RisuTriggerHostResult | Promise<RisuTriggerHostResult>} [command]
 * @property {(text: string, kind: string) => unknown} [alert]
 * @property {(text: string) => unknown} [alertInput]
 * @property {(options: string[], display?: string) => unknown} [alertSelect]
 * @property {(prompt: string, options: {model: unknown, streaming: boolean, mode: string}) => unknown} [runLLM]
 * @property {(source: string, values: string[]) => unknown} [checkSimilarity]
 * @property {(prompt: string, negative: string, options: {mode: string}) => unknown} [runImage]
 * @property {(code: string, mode: unknown, extra: RisuTriggerLuaExtra) => RisuTriggerHostResult | Promise<RisuTriggerHostResult>} [runLua]
 * @property {(role: string, text: string) => RisuTriggerMessage | Promise<RisuTriggerMessage>} [createMessage]
 * @property {(value: string) => unknown} [consoleLog]
 * @property {() => unknown} [random]
 * @property {() => unknown} [updateGUI]
 * @property {(index: unknown) => unknown} [updateChatAt]
 * @property {(text: string) => unknown} [tokenize]
 * @property {unknown} [greetingIndex]
 * @property {unknown} [firstMessage]
 * @property {unknown[]} [alternateGreetings]
 * @property {(key: string) => unknown} [getGlobalVar]
 * @property {OpenRecord} [globalVariables]
 */
/**
 * Text properties such as characterDescription and their getters and setters are read by name.
 * @typedef {RisuTriggerHost & {[key: string]: unknown}} RisuTriggerContext
 */
/** @typedef {'command' | 'alert' | 'alertInput' | 'alertSelect' | 'runLLM' | 'checkSimilarity' | 'runImage' | 'runLua' | 'updateGUI' | 'updateChatAt' | 'tokenize'} RisuTriggerHostName */

/**
 * @typedef {Object} RisuTriggerState
 * @property {RisuTriggerMessage[]} messages
 * @property {boolean} messagesChanged
 * @property {Record<string, string>} additionalSystemPrompt  By location: start, historyend, promptend.
 * @property {boolean} sendAIprompt
 * @property {boolean} stopSending
 * @property {unknown} displayState
 * @property {unknown} requestState  An array of {role, content} rows in request runs.
 * @property {boolean} variablesChanged
 * @property {RisuTriggerLorebook[] | null} lorebooks  The run's copy, read on first use.
 * @property {boolean} lorebooksChanged
 * @property {number} executedTriggers
 */
/**
 * One run() call: its host context, the state effects change, and what nested runs share.
 * @typedef {Object} RisuTriggerSession
 * @property {RisuTriggerData[]} triggers
 * @property {string} mode
 * @property {RisuTriggerContext} context
 * @property {RisuTriggerDiagnostic[]} diagnostics
 * @property {number} maxDepth
 * @property {number} effectCount
 * @property {boolean} transient  Variable writes stay in transientVars.
 * @property {Record<string, unknown>} transientVars
 * @property {OpenRecord} defaults
 * @property {RisuTriggerState} state
 */
/**
 * @typedef {Object} RisuTriggerLocals
 * @property {number} indent  The current effect's.
 * @property {(key: string) => string | null} get
 * @property {(key: string, value: unknown, indent: unknown) => void} set  Ignores an indent that is not a level.
 * @property {() => Record<string, string>} snapshot
 * @property {(indent: number) => void} clear
 */
/**
 * One pass over the triggers.
 * @typedef {Object} RisuTriggerFrame
 * @property {RisuTriggerSession} s
 * @property {string} runMode
 * @property {unknown} manualName
 * @property {number} depth
 * @property {{count: number}} recursion
 * @property {RisuTriggerLocals} locals
 */
/**
 * One effect of one trigger, with the run it belongs to.
 * @typedef {Object} RisuTriggerScope
 * @property {RisuTriggerFrame} f
 * @property {RisuTriggerSession} s
 * @property {RisuTriggerState} state
 * @property {RisuTriggerContext} context
 * @property {RisuTriggerEffect} effect
 * @property {RisuTriggerData} trigger
 * @property {number} triggerIndex
 * @property {number} index
 * @property {RisuTriggerEffect[]} effects
 * @property {Record<string, number>} loopCounters
 */
/**
 * What an effect asks of the effect loop: jump to `index`, stop this trigger, or stop the whole run.
 * @typedef {{index?: number, stopTrigger?: boolean, stopRun?: boolean}} RisuTriggerAction
 */
/** @typedef {(x: RisuTriggerScope, e: RisuTriggerEffect) => Promise<RisuTriggerAction | void>} RisuTriggerHandler */
/** @typedef {(x: RisuTriggerScope, array: unknown[], name: string) => Promise<void>} RisuTriggerArrayOp */
/** @typedef {(x: RisuTriggerScope, dict: OpenRecord, key: string, name: string) => Promise<void>} RisuTriggerDictOp */
/** @typedef {(x: RisuTriggerScope, books: RisuTriggerLorebook[]) => Promise<void>} RisuTriggerLorebookOp */

/**
 * @typedef {Object} RisuTriggerResult
 * @property {RisuTriggerMessage[]} messages
 * @property {{message: RisuTriggerMessage[]}} chat
 * @property {Record<string, string>} additionalSystemPrompt
 * @property {Record<string, string>} additonalSysPrompt
 * @property {boolean} sendAIprompt
 * @property {boolean} stopSending
 * @property {unknown} displayState
 * @property {unknown} displayData  The request state as JSON in request runs, else the display state.
 * @property {unknown} requestState
 * @property {Record<string, unknown>} tempVars
 * @property {RisuTriggerDiagnostic[]} diagnostics
 * @property {number} executedTriggers
 * @property {boolean} variablesChanged
 * @property {number} effectCount
 */
/**
 * @typedef {Object} RisuTriggerCapabilities
 * @property {readonly string[]} modes
 * @property {readonly string[]} implementedEffects
 * @property {Readonly<Record<string, string>>} hostEffects
 * @property {Readonly<Record<string, string | boolean>>} regexCallbacks
 * @property {Readonly<Record<string, string | readonly string[]>>} contextContract
 * @property {readonly string[]} displayAllowList
 * @property {readonly string[]} requestAllowList
 * @property {readonly string[]} upstreamDeclaredWithoutExecution
 * @property {number} recursionLimit
 * @property {string} lua
 * @property {string} source
 */
/**
 * @typedef {Object} RisuTriggerApi
 * @property {(triggers: unknown, mode: string, context?: RisuTriggerContext) => Promise<RisuTriggerResult>} run
 * @property {new (code: string, message: string, details?: OpenRecord) => RisuTriggerFailure} TriggerError
 * @property {RisuTriggerCapabilities} capabilities
 */

// `root` is the global object, or `this` where there is none.
/** @type {(root: OpenRecord | undefined, factory: () => RisuTriggerApi) => void} */ (
  function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.YeyuRisuTrigger = api;
  }
)(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MODES = ['start', 'manual', 'output', 'input', 'display', 'request'];
  var SAFE_SUBSET = [
    'v2SetVar',
    'v2If',
    'v2IfAdvanced',
    'v2Else',
    'v2EndIndent',
    'v2LoopNTimes',
    'v2BreakLoop',
    'v2ConsoleLog',
    'v2StopTrigger',
    'v2Random',
    'v2ExtractRegex',
    'v2RegexTest',
    'v2GetCharAt',
    'v2GetCharCount',
    'v2ToLowerCase',
    'v2ToUpperCase',
    'v2SetCharAt',
    'v2SplitString',
    'v2JoinArrayVar',
    'v2ConcatString',
    'v2MakeArrayVar',
    'v2GetArrayVarLength',
    'v2GetArrayVar',
    'v2SetArrayVar',
    'v2PushArrayVar',
    'v2PopArrayVar',
    'v2ShiftArrayVar',
    'v2UnshiftArrayVar',
    'v2SpliceArrayVar',
    'v2SliceArrayVar',
    'v2GetIndexOfValueInArrayVar',
    'v2RemoveIndexFromArrayVar',
    'v2Calculate',
    'v2Comment',
    'v2DeclareLocalVar',
  ];
  var DISPLAY_ALLOW = ['v2GetDisplayState', 'v2SetDisplayState'].concat(SAFE_SUBSET);
  var REQUEST_ALLOW = [
    'v2GetRequestState',
    'v2SetRequestState',
    'v2GetRequestStateRole',
    'v2SetRequestStateRole',
    'v2GetRequestStateLength',
  ].concat(SAFE_SUBSET);
  var LOW_LEVEL = [
    'showAlert',
    'sendAIprompt',
    'runLLM',
    'checkSimilarity',
    'extractRegex',
    'runImgGen',
    'v2SendAIprompt',
    'v2ImgGen',
    'v2CheckSimilarity',
    'v2RunLLM',
  ];
  var HOST_EFFECTS = Object.freeze({
    triggerlua: 'runLua',
    command: 'command',
    v2Command: 'command',
    showAlert: 'alert/alertInput/alertSelect',
    v2ShowAlert: 'alert',
    v2GetAlertInput: 'alertInput',
    v2GetAlertSelect: 'alertSelect',
    runLLM: 'runLLM',
    v2RunLLM: 'runLLM',
    checkSimilarity: 'checkSimilarity',
    v2CheckSimilarity: 'checkSimilarity',
    runImgGen: 'runImage',
    v2ImgGen: 'runImage',
    v2Tokenize: 'tokenize',
    v2UpdateGUI: 'updateGUI',
    v2UpdateChatAt: 'updateChatAt',
    v2GetCharacterDesc: 'getCharacterDescription/characterDescription',
    v2SetCharacterDesc: 'setCharacterDescription/characterDescription',
    v2GetPersonaDesc: 'getPersonaDescription/personaDescription',
    v2SetPersonaDesc: 'setPersonaDescription/personaDescription',
    v2GetReplaceGlobalNote: 'getReplaceGlobalNote/replaceGlobalNote',
    v2SetReplaceGlobalNote: 'setReplaceGlobalNote/replaceGlobalNote',
    v2GetAuthorNote: 'getAuthorNote/authorNote',
    v2SetAuthorNote: 'setAuthorNote/authorNote',
    v2ModifyLorebook: 'getLorebooks+setLorebooks/lorebooks',
    v2GetLorebook: 'getLorebooks/lorebooks',
    v2GetLorebookCount: 'getLorebooks/lorebooks',
    v2GetLorebookEntry: 'getLorebooks/lorebooks',
    v2SetLorebookActivation: 'getLorebooks+setLorebooks/lorebooks',
    v2GetLorebookIndexViaName: 'getLorebooks/lorebooks',
    v2GetAllLorebooks: 'getLorebooks/lorebooks',
    v2GetLorebookByName: 'getLorebooks/lorebooks',
    v2GetLorebookByIndex: 'getLorebooks/lorebooks',
    v2CreateLorebook: 'getLorebooks+setLorebooks/lorebooks',
    v2ModifyLorebookByIndex: 'getLorebooks+setLorebooks/lorebooks',
    v2DeleteLorebookByIndex: 'getLorebooks+setLorebooks/lorebooks',
    v2GetLorebookCountNew: 'getLorebooks/lorebooks',
    v2SetLorebookAlwaysActive: 'getLorebooks+setLorebooks/lorebooks',
    v2GetFirstMessage: 'firstMessage+alternateGreetings+greetingIndex',
    v2GetDisplayState: 'displayState/displayData',
    v2SetDisplayState: 'displayState/displayData',
    v2GetRequestState: 'requestState/displayData',
    v2SetRequestState: 'requestState/displayData',
    v2GetRequestStateRole: 'requestState/displayData',
    v2SetRequestStateRole: 'requestState/displayData',
    v2GetRequestStateLength: 'requestState/displayData',
    v2Calculate: 'getGlobalVar/globalVariables when expression contains @name',
  });
  var UPSTREAM_DECLARED_WITHOUT_EXECUTION = Object.freeze(['triggercode', 'runAxLLM']);
  var IS_NODE = typeof process === 'object' && process && process.versions && typeof process.versions.node === 'string';
  var IMPLEMENTED_EFFECTS = Object.freeze([
    'setvar',
    'systemprompt',
    'impersonate',
    'command',
    'stop',
    'runtrigger',
    'cutchat',
    'modifychat',
    'showAlert',
    'sendAIprompt',
    'runLLM',
    'checkSimilarity',
    'extractRegex',
    'runImgGen',
    'triggerlua',
    'v2Header',
    'v2SetVar',
    'v2DeclareLocalVar',
    'v2If',
    'v2IfAdvanced',
    'v2Else',
    'v2EndIndent',
    'v2Loop',
    'v2LoopNTimes',
    'v2BreakLoop',
    'v2RunTrigger',
    'v2ConsoleLog',
    'v2StopTrigger',
    'v2CutChat',
    'v2ModifyChat',
    'v2SystemPrompt',
    'v2Impersonate',
    'v2Command',
    'v2SendAIprompt',
    'v2ImgGen',
    'v2CheckSimilarity',
    'v2RunLLM',
    'v2ShowAlert',
    'v2ExtractRegex',
    'v2GetLastMessage',
    'v2GetMessageAtIndex',
    'v2GetMessageCount',
    'v2ModifyLorebook',
    'v2GetLorebook',
    'v2GetLorebookCount',
    'v2GetLorebookEntry',
    'v2SetLorebookActivation',
    'v2GetLorebookIndexViaName',
    'v2Random',
    'v2GetCharAt',
    'v2GetCharCount',
    'v2ToLowerCase',
    'v2ToUpperCase',
    'v2SetCharAt',
    'v2SplitString',
    'v2JoinArrayVar',
    'v2GetCharacterDesc',
    'v2SetCharacterDesc',
    'v2GetPersonaDesc',
    'v2SetPersonaDesc',
    'v2MakeArrayVar',
    'v2GetArrayVarLength',
    'v2GetArrayVar',
    'v2SetArrayVar',
    'v2PushArrayVar',
    'v2PopArrayVar',
    'v2ShiftArrayVar',
    'v2UnshiftArrayVar',
    'v2SpliceArrayVar',
    'v2SliceArrayVar',
    'v2GetIndexOfValueInArrayVar',
    'v2RemoveIndexFromArrayVar',
    'v2ConcatString',
    'v2GetLastUserMessage',
    'v2GetLastCharMessage',
    'v2GetFirstMessage',
    'v2GetAlertInput',
    'v2GetAlertSelect',
    'v2GetDisplayState',
    'v2SetDisplayState',
    'v2UpdateGUI',
    'v2UpdateChatAt',
    'v2Wait',
    'v2GetRequestState',
    'v2SetRequestState',
    'v2GetRequestStateRole',
    'v2SetRequestStateRole',
    'v2GetRequestStateLength',
    'v2QuickSearchChat',
    'v2StopPromptSending',
    'v2Tokenize',
    'v2GetAllLorebooks',
    'v2GetLorebookByName',
    'v2GetLorebookByIndex',
    'v2CreateLorebook',
    'v2ModifyLorebookByIndex',
    'v2DeleteLorebookByIndex',
    'v2GetLorebookCountNew',
    'v2SetLorebookAlwaysActive',
    'v2RegexTest',
    'v2GetReplaceGlobalNote',
    'v2SetReplaceGlobalNote',
    'v2GetAuthorNote',
    'v2SetAuthorNote',
    'v2MakeDictVar',
    'v2GetDictVar',
    'v2SetDictVar',
    'v2DeleteDictKey',
    'v2HasDictKey',
    'v2ClearDict',
    'v2GetDictSize',
    'v2GetDictKeys',
    'v2GetDictValues',
    'v2Calculate',
    'v2ReplaceString',
    'v2Comment',
  ]);

  // Effects that only run in display or request mode runs.
  /** @type {Record<string, string[]>} */
  var MODE_ALLOW = { display: DISPLAY_ALLOW, request: REQUEST_ALLOW };

  /**
   * @param {string} code
   * @param {string} message
   * @param {OpenRecord} [details]
   */
  function TriggerError(code, message, details) {
    this.name = 'RisuTriggerError';
    this.code = code;
    this.message = message;
    this.details = details || {};
    if (Error.captureStackTrace) Error.captureStackTrace(this, TriggerError);
  }
  TriggerError.prototype = Object.create(Error.prototype);
  TriggerError.prototype.constructor = TriggerError;

  /**
   * @template T
   * @param {T} value
   * @returns {T}
   */
  function clone(value) {
    if (typeof structuredClone === 'function') return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  /**
   * @param {object} object
   * @param {PropertyKey} key
   */
  function own(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  /**
   * A lookup table for names that come from card data, so names such as `constructor` find nothing.
   * @template T
   * @param {Record<string, T>} entries
   * @returns {Record<string, T>}
   */
  function table(entries) {
    return Object.assign(Object.create(null), entries);
  }

  /**
   * A table whose keys may list several space-separated names for one entry.
   * @template T
   * @param {Record<string, T>} entries
   * @returns {Record<string, T>}
   */
  function aliasTable(entries) {
    var result = table({});
    Object.keys(entries).forEach(function (names) {
      names.split(' ').forEach(function (name) {
        result[name] = entries[names];
      });
    });
    return result;
  }

  /**
   * Card data may hold any JSON value where a name is expected; only a string names a table entry.
   * @template T
   * @param {Record<string, T>} entries
   * @param {unknown} name
   * @returns {T | undefined}
   */
  function lookup(entries, name) {
    return typeof name === 'string' ? entries[name] : undefined;
  }

  /** @param {unknown} value */
  function asString(value) {
    return value === null || value === undefined ? 'null' : String(value);
  }

  /** @param {string} text */
  function isTrue(text) {
    return text === 'true' || text === '1';
  }

  /** @param {RisuTriggerMessage | undefined} message */
  function messageText(message) {
    if (!message) return 'null';
    if (message.data !== undefined) return asString(message.data);
    if (message.content !== undefined) return asString(message.content);
    if (message.text !== undefined) return asString(message.text);
    return 'null';
  }

  /**
   * @param {RisuTriggerMessage} message
   * @param {string} value
   */
  function setMessageText(message, value) {
    if (message.data !== undefined || (message.content === undefined && message.text === undefined))
      message.data = value;
    else if (message.content !== undefined) message.content = value;
    else message.text = value;
  }

  /**
   * The last `depth` messages as one space-joined text, as upstream's chat searches read them.
   * @param {RisuTriggerMessage[]} messages
   * @param {number} depth
   */
  function recentText(messages, depth) {
    return messages
      .slice(0 - depth)
      .map(messageText)
      .join(' ');
  }

  /** @param {unknown} role */
  function normalRole(role) {
    return role === 'assistant' ? 'char' : role;
  }

  /**
   * @param {string} value
   * @returns {unknown[]}
   */
  function parseArray(value) {
    var parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) throw new TypeError('Expected an array');
    return parsed;
  }

  /**
   * @param {string} value
   * @returns {OpenRecord}
   */
  function parseDict(value) {
    var parsed = JSON.parse(value);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new TypeError('Expected an object');
    return parsed;
  }

  /**
   * @param {unknown} format
   * @param {unknown} match  A match array, or none.
   */
  function replaceRegexResult(format, match) {
    if (!match)
      return String(format)
        .replace(/\$[0-9]+/g, '')
        .replace(/\$&/g, '')
        .replace(/\$\$/g, '$');
    return String(format)
      .replace(/\$[0-9]+/g, function (slot) {
        return /** @type {OpenRecord} */ (match)[Number(slot.slice(1))] || '';
      })
      .replace(/\$&/g, /** @type {OpenRecord} */ (match)[0] || '')
      .replace(/\$\$/g, '$');
  }

  // Precedence and associativity; a plain object, as upstream's, so the tokenizer sees inherited names too.
  /** @type {Record<string, [number, string]>} */
  var CALC_OPERATORS = {
    '+': [2, 'L'],
    '-': [2, 'L'],
    '*': [3, 'L'],
    '/': [3, 'L'],
    '^': [4, 'L'],
    '%': [3, 'L'],
    '<': [1, 'L'],
    '>': [1, 'L'],
    '|': [1, 'L'],
    '&': [1, 'L'],
    '≤': [1, 'L'],
    '≥': [1, 'L'],
    '=': [1, 'L'],
    '≠': [1, 'L'],
    '!': [5, 'R'],
  };
  // `!` pops both operands like the others and negates the right one.
  /** @type {Record<string, (a: number, b: number) => number>} */
  var CALC_APPLY = table({
    '+': (a, b) => a + b,
    '-': (a, b) => a - b,
    '*': (a, b) => a * b,
    '/': (a, b) => a / b,
    '^': (a, b) => Math.pow(a, b),
    '%': (a, b) => a % b,
    '<': (a, b) => (a < b ? 1 : 0),
    '>': (a, b) => (a > b ? 1 : 0),
    '|': (a, b) => a || b,
    '&': (a, b) => a && b,
    '≤': (a, b) => (a <= b ? 1 : 0),
    '≥': (a, b) => (a >= b ? 1 : 0),
    '=': (a, b) => (a === b ? 1 : 0),
    '≠': (a, b) => (a !== b ? 1 : 0),
    '!': (a, b) => (b ? 0 : 1),
  });

  /** @param {unknown} expression */
  function calculate(expression) {
    /** @param {string} token */
    function isNumber(token) {
      return !Number.isNaN(parseFloat(token)) || token === '0';
    }

    /**
     * @param {string} text
     * @returns {number | undefined}
     */
    function flat(text) {
      text = String(text)
        .replace(/\s+/g, '')
        .replace(/&&/g, '&')
        .replace(/\|\|/g, '|')
        .replace(/<=/g, '≤')
        .replace(/>=/g, '≥')
        .replace(/==/g, '=')
        .replace(/!=/g, '≠')
        .replace(/null/gi, '0');
      /** @type {string[]} */
      var tokens = [];
      var current = '';
      var keys = Object.keys(CALC_OPERATORS);
      for (var i = 0; i < text.length; i++) {
        var ch = text[i];
        if (ch === '-' && (i === 0 || keys.indexOf(text[i - 1]) >= 0 || text[i - 1] === '(')) current += ch;
        else if (keys.indexOf(ch) >= 0) {
          tokens.push(current || '0', ch);
          current = '';
        } else current += ch;
      }
      tokens.push(current || '0');
      /** @type {string[]} */
      var output = [];
      /** @type {string[]} */
      var stack = [];
      tokens.forEach(function (token) {
        var operator = CALC_OPERATORS[token];
        if (isNumber(token)) output.push(token);
        else if (operator) {
          while (
            stack.length &&
            ((operator[1] === 'L' && operator[0] <= CALC_OPERATORS[stack[stack.length - 1]][0]) ||
              (operator[1] === 'R' && operator[0] < CALC_OPERATORS[stack[stack.length - 1]][0]))
          )
            output.push(/** @type {string} */ (stack.pop()));
          stack.push(token);
        }
      });
      while (stack.length) output.push(/** @type {string} */ (stack.pop()));
      /** @type {Array<number | undefined>} */
      var values = [];
      output.forEach(function (token) {
        if (isNumber(token)) {
          values.push(parseFloat(token));
          return;
        }
        var b = values.pop();
        var a = values.pop();
        // A missing operand reads as undefined, as upstream's: arithmetic yields NaN, while | and & can yield it.
        if (CALC_APPLY[token]) values.push(CALC_APPLY[token](/** @type {number} */ (a), /** @type {number} */ (b)));
      });
      return values.length ? values.pop() : 0;
    }

    var levels = [''];
    String(expression)
      .split('')
      .forEach(function (ch) {
        if (ch === '(') levels.push('');
        else if (ch === ')' && levels.length > 1)
          levels[levels.length - 2] += flat(/** @type {string} */ (levels.pop()));
        else levels[levels.length - 1] += ch;
      });
    return flat(levels.join(''));
  }

  /**
   * @param {unknown} triggers
   * @param {string} mode
   * @param {RisuTriggerContext} [context]
   * @returns {Promise<RisuTriggerResult>}
   */
  async function run(triggers, mode, context) {
    context = context || {};
    if (!Array.isArray(triggers)) throw new TriggerError('RISU_TRIGGER_INVALID_INPUT', 'triggers must be an array');
    if (MODES.indexOf(mode) < 0)
      throw new TriggerError('RISU_TRIGGER_INVALID_MODE', 'Unsupported Risu trigger mode: ' + mode, { mode: mode });
    if (typeof context.render !== 'function')
      throw new TriggerError('RISU_TRIGGER_HOST_MISSING', 'Risu trigger host callback is missing: render', {
        callback: 'render',
      });
    var s = await openSession(triggers, mode, context);
    await executeRun(s, mode, context.manualName, Number(context.recursiveCount || 0));
    await flushState(context, s.state, s.diagnostics);
    var state = s.state;
    return {
      messages: state.messages,
      chat: { message: state.messages },
      additionalSystemPrompt: state.additionalSystemPrompt,
      additonalSysPrompt: state.additionalSystemPrompt,
      sendAIprompt: state.sendAIprompt,
      stopSending: state.stopSending,
      displayState: state.displayState,
      displayData: mode === 'request' ? JSON.stringify(state.requestState) : state.displayState,
      requestState: state.requestState,
      tempVars: s.transientVars,
      diagnostics: s.diagnostics,
      executedTriggers: state.executedTriggers,
      variablesChanged: state.variablesChanged,
      effectCount: s.effectCount,
    };
  }

  /**
   * One run() call: its host context, the state effects change, and what nested runs share.
   * @param {RisuTriggerData[]} triggers
   * @param {string} mode
   * @param {RisuTriggerContext} context
   * @returns {Promise<RisuTriggerSession>}
   */
  async function openSession(triggers, mode, context) {
    // state is set below, once the messages are read.
    var s = /** @type {RisuTriggerSession} */ ({
      triggers: triggers,
      mode: mode,
      context: context,
      diagnostics: /** @type {RisuTriggerDiagnostic[]} */ ([]),
      maxDepth: Number(context.maxDepth || (context.limits && context.limits.maxDepth) || 10),
      effectCount: 0,
      transient: mode === 'display' || mode === 'request' || context.transientVariables === true,
      transientVars: Object.assign({}, context.tempVars || {}),
      defaults: context.defaultVariables || {},
    });
    var originalMessages = await readMessages(context);
    s.state = {
      messages: clone(originalMessages),
      messagesChanged: false,
      additionalSystemPrompt: Object.assign(
        { start: '', historyend: '', promptend: '' },
        context.additionalSystemPrompt || context.additonalSysPrompt || {}
      ),
      sendAIprompt: Boolean(context.sendAIprompt),
      stopSending: Boolean(context.stopSending),
      displayState:
        context.displayState === undefined
          ? mode === 'display' && context.displayData !== undefined
            ? context.displayData
            : null
          : context.displayState,
      requestState: clone(readRequestState(context, mode)),
      variablesChanged: false,
      lorebooks: null,
      lorebooksChanged: false,
      executedTriggers: 0,
    };
    return s;
  }

  /**
   * @param {RisuTriggerSession} s
   * @param {string} code
   * @param {string} message
   * @param {OpenRecord} [details]
   * @returns {Promise<RisuTriggerDiagnostic>}
   */
  async function diagnostic(s, code, message, details) {
    var row = Object.assign({ code: code, message: message, mode: s.mode }, details || {});
    s.diagnostics.push(row);
    if (typeof s.context.diagnostic === 'function') await s.context.diagnostic(row);
    return row;
  }

  /**
   * @param {RisuTriggerSession} s
   * @param {string} code
   * @param {string} message
   * @param {OpenRecord} [details]
   * @returns {Promise<never>}
   */
  async function fail(s, code, message, details) {
    var row = await diagnostic(s, code, message, details);
    throw new TriggerError(code, message, row);
  }

  /**
   * @template {RisuTriggerHostName} K
   * @param {RisuTriggerSession} s
   * @param {K} name
   * @param {RisuTriggerEffect} effect
   * @returns {Promise<NonNullable<RisuTriggerHost[K]>>}
   */
  async function host(s, name, effect) {
    if (typeof s.context[name] === 'function') return /** @type {NonNullable<RisuTriggerHost[K]>} */ (s.context[name]);
    return fail(s, 'RISU_TRIGGER_HOST_MISSING', 'Risu trigger host callback is missing: ' + name, {
      callback: name,
      effectType: effect && effect.type,
    });
  }

  /**
   * @param {RisuTriggerSession} s
   * @param {unknown} value
   * @param {RisuTriggerRenderMeta} [meta]
   */
  async function render(s, value, meta) {
    // run() refuses a context without render.
    return asString(
      await /** @type {NonNullable<RisuTriggerHost['render']>} */ (s.context.render)(asString(value), meta || {})
    );
  }

  // What each regex callback does natively and how its host result reads; replace takes a specification.
  /** @type {Record<RisuTriggerRegexName, RisuTriggerRegexKind>} */
  var REGEX = {
    regexMatch: {
      native: (call) => callRegex(call).exec(asString(call.input)),
      read: function (result) {
        if (result && !Array.isArray(result) && own(result, 'matched'))
          return /** @type {OpenRecord} */ (result).matched ? /** @type {OpenRecord} */ (result).values : null;
        return result;
      },
    },
    regexTest: { native: (call) => callRegex(call).test(asString(call.input)), read: Boolean },
    regexSplit: { native: (call) => asString(call.input).split(callRegex(call)), read: (result) => result },
    regexReplace: { native: replaceNative, read: (result) => result },
  };

  /**
   * Runs `call` through the host callback `name`, or natively where native regex is allowed (Node, or a
   * host that opts in).
   * @param {RisuTriggerSession} s
   * @param {RisuTriggerRegexName} name
   * @param {RisuTriggerRegexCall} call
   */
  async function regex(s, name, call) {
    var context = s.context,
      kind = REGEX[name];
    if (typeof context[name] === 'function') {
      var input = asString(call.input),
        pattern = asString(call.pattern),
        flags = asString(call.flags || ''),
        meta = call.meta || {};
      return kind.read(
        await (name === 'regexReplace'
          ? context[name](input, pattern, flags, call.specification, meta)
          : context[name](input, pattern, flags, meta))
      );
    }
    if (!IS_NODE && context.allowNativeRegex !== true)
      return fail(s, 'RISU_TRIGGER_HOST_MISSING', 'Risu trigger browser host callback is missing: ' + name, {
        callback: name,
        effectType: call.meta && call.meta.effect && call.meta.effect.type,
      });
    return kind.native(call);
  }

  /** @param {RisuTriggerRegexCall} call */
  function callRegex(call) {
    return new RegExp(asString(call.pattern), asString(call.flags || ''));
  }

  /** @param {RisuTriggerRegexCall} call */
  function replaceNative(call) {
    var regex = callRegex(call),
      // regexReplace calls always carry one.
      specification = /** @type {RisuTriggerReplaceSpec} */ (call.specification);
    return asString(call.input).replace(regex, function () {
      var args = Array.prototype.slice.call(arguments);
      var matchText = args[0];
      var groups = args.slice(1, -2);
      var resultFormat = asString(specification.resultFormat);
      var replacement = asString(specification.replacement);
      var targetGroup = resultFormat.match(/^\$(\d+)$/);
      if (targetGroup) {
        var targetIndex = Number(targetGroup[1]);
        if (targetIndex === 0) return replacement;
        if (groups[targetIndex - 1]) return matchText.replace(groups[targetIndex - 1], replacement);
      }
      return resultFormat
        .replace(/\$[0-9]+/g, function (slot) {
          var slotIndex = Number(slot.slice(1));
          return slotIndex === 0 ? matchText : groups[slotIndex - 1] || '';
        })
        .replace(/\$&/g, matchText)
        .replace(/\$\$/g, '$');
    });
  }

  /**
   * @param {RisuTriggerSession} s
   * @param {string} key
   */
  async function readPersistentVar(s, key) {
    var context = s.context,
      defaults = s.defaults,
      value;
    if (typeof context.getVar === 'function') value = await context.getVar(key);
    else if (context.variables && own(context.variables, key)) value = context.variables[key];
    if (value === undefined || value === null) {
      if (defaults instanceof Map && defaults.has(key)) value = defaults.get(key);
      else if (Array.isArray(defaults)) {
        var pair = defaults.find(function (row) {
          return row && row[0] === key;
        });
        if (pair) value = pair[1];
      } else if (defaults && own(defaults, key)) value = /** @type {OpenRecord} */ (defaults)[key];
    }
    if ((value === undefined || value === null) && s.transient && own(s.transientVars, key))
      value = s.transientVars[key];
    return asString(value);
  }

  /**
   * @param {RisuTriggerSession} s
   * @param {string} key
   * @param {unknown} value
   * @param {RisuTriggerEffect} effect
   */
  async function writePersistentVar(s, key, value, effect) {
    var context = s.context;
    value = asString(value);
    if (s.transient) {
      s.transientVars[key] = value;
      return;
    }
    if (typeof context.setVar === 'function') await context.setVar(key, /** @type {string} */ (value));
    else if (context.variables && typeof context.variables === 'object') context.variables[key] = value;
    else
      await fail(s, 'RISU_TRIGGER_HOST_MISSING', 'Risu trigger host cannot persist variables', {
        callback: 'setVar',
        variable: key,
        effectType: effect && effect.type,
      });
    s.state.variablesChanged = true;
  }

  /**
   * @param {RisuTriggerSession} s
   * @param {RisuTriggerData} trigger
   */
  async function lowLevelAllowed(s, trigger) {
    if (typeof s.context.hasLowLevelAccess === 'function') return Boolean(await s.context.hasLowLevelAccess(trigger));
    if (typeof trigger.lowLevelAccess === 'boolean') return trigger.lowLevelAccess;
    return Boolean(s.context.lowLevelAccess);
  }

  /**
   * A local-variable level: a non-negative integer, or its canonical text; -1 for anything else.
   * @param {unknown} indent
   */
  function localLevel(indent) {
    var level = typeof indent === 'string' && String(Number(indent)) === indent ? Number(indent) : indent;
    return typeof level === 'number' && Number.isInteger(level) && level >= 0 ? level : -1;
  }

  /**
   * Local variables of one run: each lives at the indent it was declared at and is visible from deeper
   * indents until a block end clears its level. Levels and names come from card data, so the tables have
   * no prototype and only integer levels are kept.
   * @returns {RisuTriggerLocals}
   */
  function createLocals() {
    /** @type {Record<string, Record<string, string>>} */
    var scope = Object.create(null);
    // The declared levels at or below `limit`, deepest first; walking only these keeps a huge indent cheap.
    /** @param {number} limit */
    function levelsFrom(limit) {
      return Object.keys(scope)
        .map(Number)
        .filter(function (level) {
          return level <= limit;
        })
        .sort(function (a, b) {
          return b - a;
        });
    }
    // A fractional current indent sees no level, as no integer level matched it before.
    function visibleLevels() {
      return Number.isInteger(locals.indent) ? levelsFrom(locals.indent) : [];
    }
    /** @type {RisuTriggerLocals} */
    var locals = {
      indent: 0,
      get: function (key) {
        var level = visibleLevels().find(function (candidate) {
          return scope[candidate][key] !== undefined;
        });
        return level === undefined ? null : scope[level][key];
      },
      set: function (key, value, indent) {
        var level = localLevel(indent);
        if (level < 0) return;
        var target = levelsFrom(level).find(function (candidate) {
          return scope[candidate][key] !== undefined;
        });
        if (target === undefined) target = level;
        if (!scope[target]) scope[target] = Object.create(null);
        scope[target][key] = asString(value);
      },
      snapshot: function () {
        /** @type {Record<string, string>} */
        var result = Object.create(null);
        visibleLevels()
          .reverse()
          .forEach(function (level) {
            Object.assign(result, scope[level]);
          });
        return result;
      },
      clear: function (indent) {
        Object.keys(scope).forEach(function (key) {
          if (Number(key) >= indent) delete scope[key];
        });
      },
    };
    return locals;
  }

  /**
   * One pass over the triggers (run() and every runtrigger), with its own locals and recursion count.
   * @param {RisuTriggerSession} s
   * @param {string} runMode
   * @param {unknown} manualName
   * @param {number} depth
   */
  async function executeRun(s, runMode, manualName, depth) {
    /** @type {RisuTriggerFrame} */
    var f = {
      s: s,
      runMode: runMode,
      manualName: manualName,
      depth: depth,
      recursion: { count: depth },
      locals: createLocals(),
    };
    for (var triggerIndex = 0; triggerIndex < s.triggers.length; triggerIndex++) {
      var trigger = s.triggers[triggerIndex];
      if (!trigger || !Array.isArray(trigger.effect))
        await fail(s, 'RISU_TRIGGER_INVALID_TRIGGER', 'Invalid Risu trigger at index ' + triggerIndex, {
          triggerIndex: triggerIndex,
        });
      if (!triggerSelected(trigger, runMode, manualName) || !(await conditionsPass(f, trigger))) continue;
      s.state.executedTriggers++;
      if (await runEffects(f, trigger, triggerIndex)) return;
    }
  }

  /**
   * Lua and code triggers run in every mode; the rest match the manual name, or else the run mode.
   * @param {RisuTriggerData} trigger
   * @param {string} runMode
   * @param {unknown} manualName
   */
  function triggerSelected(trigger, runMode, manualName) {
    var firstType = trigger.effect[0] && trigger.effect[0].type;
    if (firstType === 'triggerlua' || firstType === 'triggercode') return true;
    if (manualName !== undefined && manualName !== null) return trigger.comment === manualName;
    return trigger.type === runMode;
  }

  /**
   * @param {RisuTriggerFrame} f
   * @param {RisuTriggerData} trigger
   */
  async function conditionsPass(f, trigger) {
    var conditions = Array.isArray(trigger.conditions) ? trigger.conditions : [];
    for (var index = 0; index < conditions.length; index++)
      if (!(await conditionPass(f, conditions[index], trigger))) return false;
    return true;
  }

  // Upstream starts from pass and only vetoes (triggers.ts:1250-1303), so a NaN side, such as an unset
  // variable read as 'null', leaves a numeric comparison passing.
  /** @type {Record<string, (source: string, target: string) => boolean>} */
  var CONDITION_TESTS = table({
    true: (source) => isTrue(source),
    '=': (source, target) => source === target,
    '!=': (source, target) => source !== target,
    '>': (source, target) => !(Number(source) <= Number(target)),
    '<': (source, target) => !(Number(source) >= Number(target)),
    '>=': (source, target) => !(Number(source) < Number(target)),
    '<=': (source, target) => !(Number(source) > Number(target)),
    null: (source) => source === 'null',
  });

  /**
   * @param {RisuTriggerFrame} f
   * @param {RisuTriggerCondition} condition
   * @param {RisuTriggerData} trigger
   * @returns {Promise<unknown>}
   */
  async function conditionPass(f, condition, trigger) {
    var s = f.s;
    if (!condition || typeof condition !== 'object')
      return fail(s, 'RISU_TRIGGER_INVALID_CONDITION', 'Invalid Risu trigger condition', { condition: condition });
    function meta() {
      return { condition: condition, trigger: trigger, mode: f.runMode };
    }
    if (condition.type === 'var' || condition.type === 'chatindex' || condition.type === 'value') {
      var source =
        condition.type === 'var'
          ? await getVar(f, condition.var)
          : condition.type === 'chatindex'
            ? String(s.state.messages.length)
            : asString(condition.var);
      source = await render(s, source, meta());
      var target = await render(s, condition.value, meta());
      var test = lookup(CONDITION_TESTS, condition.operator);
      if (test) return test(source, target);
      // An operator no upstream case matches never vetoes either.
      await diagnostic(
        s,
        'RISU_TRIGGER_UNKNOWN_CONDITION_OPERATOR',
        'Unknown Risu condition operator: ' + condition.operator,
        {
          condition: condition,
        }
      );
      return true;
    }
    if (condition.type === 'exists') {
      var needle = await render(s, condition.value, meta());
      needle = await render(s, needle, meta());
      var found = await searchText(
        s,
        condition.type2,
        recentText(s.state.messages, Number(condition.depth)),
        needle,
        meta()
      );
      if (found !== undefined) return found;
      return fail(s, 'RISU_TRIGGER_UNKNOWN_EXISTS_MODE', 'Unknown Risu exists condition mode: ' + condition.type2, {
        condition: condition,
      });
    }
    return fail(s, 'RISU_TRIGGER_UNKNOWN_CONDITION', 'Unknown Risu trigger condition: ' + condition.type, {
      condition: condition,
    });
  }

  /**
   * Upstream's strict (whole word), loose (case-blind substring) or regex search; undefined for another mode.
   * @param {RisuTriggerSession} s
   * @param {unknown} mode
   * @param {string} haystack
   * @param {string} needle
   * @param {RisuTriggerRenderMeta} meta
   */
  async function searchText(s, mode, haystack, needle, meta) {
    if (mode === 'strict') return haystack.split(' ').indexOf(needle) >= 0;
    if (mode === 'loose') return haystack.toLowerCase().indexOf(needle.toLowerCase()) >= 0;
    if (mode === 'regex') return regex(s, 'regexTest', { input: haystack, pattern: needle, flags: '', meta: meta });
    return undefined;
  }

  /**
   * Runs one trigger's effects; true when an effect stopped the whole run.
   * @param {RisuTriggerFrame} f
   * @param {RisuTriggerData} trigger
   * @param {number} triggerIndex
   */
  async function runEffects(f, trigger, triggerIndex) {
    /** @type {Record<string, number>} */
    var loopCounters = {};
    for (var index = 0; index < trigger.effect.length; index++) {
      /** @type {RisuTriggerScope} */
      var x = {
        f: f,
        s: f.s,
        state: f.s.state,
        context: f.s.context,
        effect: trigger.effect[index],
        trigger: trigger,
        triggerIndex: triggerIndex,
        index: index,
        effects: trigger.effect,
        loopCounters: loopCounters,
      };
      if (!(await effectRuns(x))) continue;
      var action = await executeEffect(x);
      if (action && action.stopTrigger) break;
      if (action && action.stopRun) return true;
      if (action && typeof action.index === 'number') index = action.index;
    }
    return false;
  }

  /**
   * Validates the effect, yields every hundred effects and decides whether it may run here; sets the indent.
   * @param {RisuTriggerScope} x
   */
  async function effectRuns(x) {
    var s = x.s,
      e = x.effect,
      runMode = x.f.runMode;
    if (!e || typeof e.type !== 'string')
      await fail(s, 'RISU_TRIGGER_INVALID_EFFECT', 'Invalid Risu trigger effect', {
        triggerIndex: x.triggerIndex,
        effectIndex: x.index,
      });
    s.effectCount++;
    if (s.effectCount % 100 === 0) {
      if (typeof x.context.yieldControl === 'function') await x.context.yieldControl();
      else
        await new Promise(function (resolve) {
          setTimeout(resolve, 0);
        });
    }
    if (x.context.signal && x.context.signal.aborted)
      await fail(s, 'RISU_TRIGGER_ABORTED', 'Risu trigger execution was aborted', {
        triggerIndex: x.triggerIndex,
        effectIndex: x.index,
      });
    var allowed = MODE_ALLOW[runMode];
    if (allowed && allowed.indexOf(e.type) < 0) {
      await diagnostic(s, 'RISU_TRIGGER_EFFECT_SKIPPED_MODE', 'Effect is not allowed in ' + runMode + ' mode', {
        effectType: e.type,
        triggerIndex: x.triggerIndex,
        effectIndex: x.index,
      });
      return false;
    }
    if (typeof e.indent === 'number' && e.indent >= 0) x.f.locals.indent = e.indent;
    else if (!own(e, 'indent')) x.f.locals.indent = 0;
    if (LOW_LEVEL.indexOf(e.type) >= 0 && !(await lowLevelAllowed(s, x.trigger))) {
      await diagnostic(s, 'RISU_TRIGGER_EFFECT_SKIPPED_LOW_LEVEL', 'Effect requires low-level access', {
        effectType: e.type,
        triggerIndex: x.triggerIndex,
        effectIndex: x.index,
      });
      return false;
    }
    return true;
  }

  /**
   * @param {RisuTriggerContext} context
   * @returns {Promise<RisuTriggerMessage[]>}
   */
  async function readMessages(context) {
    var value;
    if (typeof context.getMessages === 'function') value = await context.getMessages();
    else if (context.messages && typeof context.messages.get === 'function') value = await context.messages.get();
    else if (Array.isArray(context.messages)) value = context.messages;
    else if (context.chat && Array.isArray(context.chat.message)) value = context.chat.message;
    else
      throw new TriggerError('RISU_TRIGGER_HOST_MISSING', 'Risu trigger host cannot read messages', {
        callback: 'getMessages',
      });
    if (!Array.isArray(value))
      throw new TriggerError('RISU_TRIGGER_INVALID_MESSAGES', 'Risu trigger messages must be an array');
    return value;
  }

  /**
   * @param {RisuTriggerContext} context
   * @param {string} mode
   * @returns {unknown}
   */
  function readRequestState(context, mode) {
    if (context.requestState !== undefined) return context.requestState;
    if (mode === 'request' && context.displayData !== undefined) {
      if (Array.isArray(context.displayData)) return context.displayData;
      try {
        return JSON.parse(/** @type {string} */ (context.displayData));
      } catch {
        throw new TriggerError('RISU_TRIGGER_INVALID_REQUEST_STATE', 'request displayData must contain a JSON array');
      }
    }
    if (mode === 'request')
      throw new TriggerError('RISU_TRIGGER_HOST_MISSING', 'Risu request trigger host did not provide requestState', {
        callback: 'requestState',
      });
    return [];
  }

  /**
   * @param {RisuTriggerContext} context
   * @param {RisuTriggerState} state
   * @param {RisuTriggerDiagnostic[]} diagnostics
   */
  async function flushState(context, state, diagnostics) {
    if (state.messagesChanged) {
      if (typeof context.setMessages === 'function') await context.setMessages(state.messages);
      else if (context.messages && typeof context.messages.set === 'function')
        await context.messages.set(state.messages);
      else if (Array.isArray(context.messages))
        /** @type {OpenRecord} */ (context.messages).splice.apply(
          context.messages,
          /** @type {unknown[]} */ ([0, context.messages.length]).concat(state.messages)
        );
      else if (context.chat && Array.isArray(context.chat.message)) context.chat.message = state.messages;
      else
        diagnostics.push({
          code: 'RISU_TRIGGER_MESSAGES_RETURN_ONLY',
          message: 'Messages changed and are returned to the caller',
        });
    }
    if (state.lorebooksChanged) {
      if (typeof context.setLorebooks === 'function') await context.setLorebooks(state.lorebooks);
      else if (Array.isArray(context.lorebooks))
        /** @type {OpenRecord} */ (context.lorebooks).splice.apply(
          context.lorebooks,
          /** @type {unknown[]} */ ([0, context.lorebooks.length]).concat(state.lorebooks)
        );
      else
        throw new TriggerError('RISU_TRIGGER_HOST_MISSING', 'Risu trigger host cannot persist lorebooks', {
          callback: 'setLorebooks',
        });
    }
  }

  // ---- Variables and effect fields, read through the run `f` ----

  /**
   * @param {RisuTriggerFrame} f
   * @param {string} key
   * @returns {Promise<string>}
   */
  async function getVar(f, key) {
    key = asString(key);
    var local = f.locals.get(key);
    return local === null ? readPersistentVar(f.s, key) : local;
  }

  /**
   * @param {RisuTriggerFrame} f
   * @param {string} key
   * @param {unknown} value
   * @param {RisuTriggerEffect} effect
   */
  async function setVar(f, key, value, effect) {
    key = asString(key);
    if (f.locals.get(key) !== null) f.locals.set(key, value, f.locals.indent);
    else await writePersistentVar(f.s, key, value, effect);
  }

  /**
   * @param {RisuTriggerFrame} f
   * @param {RisuTriggerEffect} effect
   * @param {string} field
   */
  async function fieldText(f, effect, field) {
    return render(f.s, effect[field], { effect: effect, field: field, mode: f.runMode });
  }

  /**
   * A rendered field, read as a variable name when its type field says 'var'.
   * @param {RisuTriggerFrame} f
   * @param {RisuTriggerEffect} effect
   * @param {string} field
   * @param {string} typeField
   */
  async function fieldValue(f, effect, field, typeField) {
    var raw = await fieldText(f, effect, field);
    return effect[typeField] === 'var' ? getVar(f, raw) : raw;
  }

  // ---- Effect helpers, on the effect scope `x` ----

  /**
   * @param {RisuTriggerScope} x
   * @param {string} field
   * @param {string} typeField
   */
  function value(x, field, typeField) {
    return fieldValue(x.f, x.effect, field, typeField);
  }

  /**
   * @param {RisuTriggerScope} x
   * @param {string} field
   */
  function varName(x, field) {
    return fieldText(x.f, x.effect, field);
  }

  /**
   * @param {RisuTriggerScope} x
   * @param {string} field
   * @param {string} typeField
   * @param {number} fallback
   */
  async function numeric(x, field, typeField, fallback) {
    var number = Number(await value(x, field, typeField));
    return Number.isNaN(number) ? fallback : number;
  }

  /**
   * Writes `result` to the variable the effect's `field` (outputVar by default) names.
   * @param {RisuTriggerScope} x
   * @param {unknown} result
   * @param {string} [field]
   */
  async function output(x, result, field) {
    return setVar(x.f, await varName(x, field || 'outputVar'), result, x.effect);
  }

  /** @param {RisuTriggerScope} x */
  function regexMeta(x) {
    return { effect: x.effect, mode: x.f.runMode };
  }

  /**
   * @param {RisuTriggerScope} x
   * @returns {Promise<RisuTriggerLorebook[]>}
   */
  async function lorebooks(x) {
    var state = x.state,
      context = x.context,
      books;
    if (state.lorebooks) return state.lorebooks;
    if (typeof context.getLorebooks === 'function') books = await context.getLorebooks();
    else if (Array.isArray(context.lorebooks)) books = context.lorebooks;
    else
      return fail(x.s, 'RISU_TRIGGER_HOST_MISSING', 'Risu trigger host cannot read lorebooks', {
        callback: 'getLorebooks',
      });
    if (!Array.isArray(books))
      return fail(x.s, 'RISU_TRIGGER_INVALID_LOREBOOKS', 'Risu trigger lorebooks must be an array');
    state.lorebooks = clone(books);
    return state.lorebooks;
  }

  /** @param {RisuTriggerScope} x */
  function markLorebooks(x) {
    x.state.lorebooksChanged = true;
  }

  /**
   * A context text property, read through its getter when the host provides one.
   * @param {RisuTriggerScope} x
   * @param {string} property
   * @param {string} getter
   */
  async function propertyGet(x, property, getter) {
    var context = x.context;
    if (typeof context[getter] === 'function') return asString(await /** @type {() => unknown} */ (context[getter])());
    if (own(context, property)) return asString(context[property]);
    return fail(x.s, 'RISU_TRIGGER_HOST_MISSING', 'Risu trigger host cannot read ' + property, { callback: getter });
  }

  /**
   * @param {RisuTriggerScope} x
   * @param {string} property
   * @param {string} setter
   * @param {string} text
   */
  async function propertySet(x, property, setter, text) {
    var context = x.context;
    if (typeof context[setter] === 'function') await /** @type {(text: string) => unknown} */ (context[setter])(text);
    else if (own(context, property)) context[property] = text;
    else
      return fail(x.s, 'RISU_TRIGGER_HOST_MISSING', 'Risu trigger host cannot persist ' + property, {
        callback: setter,
      });
  }

  /**
   * @param {string} property
   * @param {string} getter
   * @param {string} setter
   * @returns {[RisuTriggerHandler, RisuTriggerHandler]}
   */
  function propertyEffects(property, getter, setter) {
    return [
      async function (x) {
        await output(x, await propertyGet(x, property, getter));
      },
      async function (x) {
        await propertySet(x, property, setter, await value(x, 'value', 'valueType'));
      },
    ];
  }

  /**
   * The V1 effects keep their result in inputVar; their V2 forms write outputVar.
   * @param {RisuTriggerScope} x
   * @param {string} v1Type
   */
  function resultField(x, v1Type) {
    return x.effect.type === v1Type ? 'inputVar' : 'outputVar';
  }

  /**
   * The index past the v2EndIndent closing the block opened at `indent`, from the current effect on.
   * @param {RisuTriggerScope} x
   * @param {number} indent
   */
  function blockEnd(x, indent) {
    for (var i = x.index; i < x.effects.length; i++)
      if (x.effects[i].type === 'v2EndIndent' && x.effects[i].indent === indent) return i;
    return x.effects.length;
  }

  // ---- Effects ----

  /** @type {Record<string, (original: number, incoming: string) => string>} */

  var ASSIGNMENTS = table({
    '+=': (original, incoming) => String(original + Number(incoming)),
    '-=': (original, incoming) => String(original - Number(incoming)),
    '*=': (original, incoming) => String(original * Number(incoming)),
    '/=': (original, incoming) => String(original / Number(incoming)),
    '%=': (original, incoming) => String(original % Number(incoming)),
    '=': (original, incoming) => incoming,
  });

  /** @type {RisuTriggerHandler} */
  async function setArithmetic(x, e) {
    var key = await varName(x, 'var');
    var incoming = await value(x, 'value', 'valueType');
    var original = Number(await getVar(x.f, key));
    if (Number.isNaN(original)) original = 0;
    var assign = lookup(ASSIGNMENTS, e.operator);
    if (!assign)
      return fail(x.s, 'RISU_TRIGGER_UNKNOWN_ASSIGNMENT', 'Unknown Risu assignment operator: ' + e.operator, {
        effectType: e.type,
      });
    await setVar(x.f, key, assign(original, incoming), e);
  }

  /** @type {RisuTriggerHandler} */
  async function runCommand(x, e) {
    var f = x.f,
      state = x.state;
    var command = await host(x.s, 'command', e);
    var commandResult = await command(await value(x, 'value', 'valueType'), {
      mode: f.runMode,
      effect: e,
      getMessages: function () {
        return state.messages;
      },
      setMessages: function (rows) {
        state.messages = rows;
        state.messagesChanged = true;
      },
      getVar: function (key) {
        return getVar(f, key);
      },
      setVar: function (key, val, effect) {
        return setVar(f, key, val, effect);
      },
      render: function (text, meta) {
        return render(x.s, text, meta);
      },
      runTrigger: async function (name) {
        await executeRun(x.s, 'manual', name, f.depth + 1);
        return { messages: state.messages, sendAIprompt: state.sendAIprompt, stopSending: state.stopSending };
      },
    });
    if (commandResult && Array.isArray(commandResult.messages)) state.messages = commandResult.messages;
    if (commandResult && commandResult.sendAIprompt) state.sendAIprompt = true;
    if (commandResult && commandResult.stopSending) state.stopSending = true;
  }

  /** @type {RisuTriggerHandler} */
  async function runTriggerEffect(x, e) {
    var f = x.f;
    var recursionAllowed = await lowLevelAllowed(x.s, x.trigger);
    if (f.recursion.count >= x.s.maxDepth && !recursionAllowed) {
      await diagnostic(x.s, 'RISU_TRIGGER_RECURSION_SKIPPED', 'Risu trigger recursion limit reached', {
        depth: f.recursion.count,
        maxDepth: x.s.maxDepth,
        effectType: e.type,
      });
      return;
    }
    f.recursion.count++;
    await executeRun(x.s, 'manual', e.type === 'runtrigger' ? e.value : e.target, f.recursion.count);
  }

  /** @type {RisuTriggerHandler} */
  async function showAlert(x, e) {
    var alertText = await render(x.s, e.value, { effect: e, field: 'value', mode: x.f.runMode });
    if (e.alertType === 'input') {
      var input = await host(x.s, 'alertInput', e);
      await setVar(x.f, await varName(x, 'inputVar'), await input(alertText), e);
    } else if (e.alertType === 'select') {
      var select = await host(x.s, 'alertSelect', e);
      await setVar(x.f, await varName(x, 'inputVar'), await select(alertText.split('§')), e);
    } else {
      var alert = await host(x.s, 'alert', e);
      await alert(alertText, e.alertType === 'error' ? 'error' : 'normal');
    }
  }

  /** @type {RisuTriggerHandler} */
  async function runLLM(x, e) {
    var llm = await host(x.s, 'runLLM', e);
    try {
      var llmResult = await llm(await value(x, 'value', 'valueType'), {
        model: e.model || 'model',
        streaming: Boolean(e.streaming),
        mode: x.f.runMode,
      });
      await setVar(x.f, await varName(x, resultField(x, 'runLLM')), asString(llmResult), e);
    } catch (error) {
      if (e.type === 'runLLM')
        await setVar(x.f, await varName(x, 'inputVar'), 'Error: ' + /** @type {Error} */ (error).message, e);
      else await output(x, 'null');
    }
  }

  /** @type {RisuTriggerHandler} */
  async function checkSimilarity(x, e) {
    var similarity = await host(x.s, 'checkSimilarity', e);
    var result = await similarity(
      await value(x, 'source', 'sourceType'),
      (await value(x, 'value', 'valueType')).split('§')
    );
    await setVar(
      x.f,
      await varName(x, resultField(x, 'checkSimilarity')),
      Array.isArray(result) ? result.join('§') : asString(result),
      e
    );
  }

  /** @type {RisuTriggerHandler} */
  async function runImage(x, e) {
    var image = await host(x.s, 'runImage', e);
    var result = await image(await value(x, 'value', 'valueType'), await value(x, 'negValue', 'negValueType'), {
      mode: x.f.runMode,
    });
    var imageValue = result
      ? String(result).indexOf('{{inlay::') === 0
        ? String(result)
        : '{{inlay::' + result + '}}'
      : e.type === 'runImgGen'
        ? 'Error: Image generation failed'
        : 'null';
    await output(x, imageValue, resultField(x, 'runImgGen'));
  }

  /** @type {RisuTriggerHandler} */
  async function extractRegex(x, e) {
    var v1 = e.type === 'extractRegex';
    var regexInput = await value(x, 'value', 'valueType');
    var pattern = v1 ? e.regex : await value(x, 'regex', 'regexType');
    var flags = v1 ? e.flags : await value(x, 'flags', 'flagsType');
    var format = v1 ? e.result : await value(x, 'result', 'resultType');
    var match = await regex(x.s, 'regexMatch', {
      input: regexInput,
      pattern: pattern,
      flags: flags,
      meta: regexMeta(x),
    });
    if (v1 && !match)
      return fail(x.s, 'RISU_TRIGGER_REGEX_NO_MATCH', 'V1 extractRegex expected a match', { effect: e });
    await setVar(x.f, await varName(x, resultField(x, 'extractRegex')), replaceRegexResult(format, match), e);
  }

  /** @type {RisuTriggerHandler} */
  async function triggerLua(x, e) {
    var f = x.f,
      state = x.state;
    var runLua = await host(x.s, 'runLua', e);
    /** @type {RisuTriggerLuaExtra} */
    var luaExtra = {
      mode: f.runMode === 'manual' ? f.manualName : f.runMode,
      getVar: function (key) {
        return getVar(f, key);
      },
      setVar: function (key, val) {
        return setVar(f, key, val, e);
      },
      messages: state.messages,
      lowLevelAccess: await lowLevelAllowed(x.s, x.trigger),
      localVariables: f.locals.snapshot(),
    };
    var luaResult = await runLua(e.code || '', luaExtra.mode, luaExtra);
    if (luaResult && Array.isArray(luaResult.messages)) {
      state.messages = clone(luaResult.messages);
      state.messagesChanged = true;
    } else if (luaResult && luaResult.chat && Array.isArray(luaResult.chat.message)) {
      state.messages = clone(luaResult.chat.message);
      state.messagesChanged = true;
    }
    if (luaResult && luaResult.stopSending) state.stopSending = true;
    if (luaResult && luaResult.sendAIprompt) state.sendAIprompt = true;
  }

  /** @type {RisuTriggerHandler} */
  async function ifEffect(x, e) {
    var source =
      e.type === 'v2If' || e.sourceType === 'var'
        ? await getVar(x.f, await varName(x, 'source'))
        : await value(x, 'source', 'sourceType');
    var target = await value(x, 'target', 'targetType');
    if (compare(source, target, e.condition)) return;
    var end = blockEnd(x, e.indent + 1),
      next = x.effects[end + 1];
    if (end < x.effects.length && next && next.type === 'v2Else' && next.indent === e.indent) end++;
    return { index: end };
  }

  /** @type {RisuTriggerHandler} */
  async function endIndent(x, e) {
    var nextIndex = x.index;
    if (e.endOfLoop) {
      var loopIndent = e.indent - 1;
      for (var k = x.index; k >= 0; k--) {
        var loop = x.effects[k];
        if ((loop.type === 'v2Loop' || loop.type === 'v2LoopNTimes') && loop.indent === loopIndent) {
          nextIndex = k;
          if (loop.type === 'v2LoopNTimes' && (await loopDone(x, loop, k))) nextIndex = x.index;
          break;
        }
      }
    }
    x.f.locals.clear(e.indent);
    return nextIndex === x.index ? undefined : { index: nextIndex };
  }

  /**
   * Counts one more pass of the v2LoopNTimes at `index`; true once it ran its count.
   * @param {RisuTriggerScope} x
   * @param {RisuTriggerEffect} loop
   * @param {number} index
   */
  async function loopDone(x, loop, index) {
    var count = Number(await fieldValue(x.f, loop, 'value', 'valueType'));
    if (Number.isNaN(count)) count = 0;
    var counterKey = index + 'LoopNTimes';
    x.loopCounters[counterKey] = (x.loopCounters[counterKey] || 0) + 1;
    return x.loopCounters[counterKey] >= count;
  }

  /** @type {RisuTriggerHandler} */
  async function splitString(x, e) {
    var splitSource = await value(x, 'source', 'sourceType');
    var delimiter = await value(x, 'delimiter', 'delimiterType');
    if (e.delimiterType !== 'regex') {
      await output(x, JSON.stringify(splitSource.split(delimiter)));
      return;
    }
    try {
      var regexParts = delimiter.match(/^\/(.+)\/([gimuy]*)$/);
      var call = {
        input: splitSource,
        pattern: regexParts ? regexParts[1] : delimiter,
        flags: regexParts ? regexParts[2] : '',
        meta: regexMeta(x),
      };
      await output(x, JSON.stringify(await regex(x.s, 'regexSplit', call)));
    } catch (error) {
      if (error && /** @type {OpenRecord} */ (error).code === 'RISU_TRIGGER_HOST_MISSING') throw error;
      await output(x, JSON.stringify([splitSource]));
    }
  }

  /** @type {RisuTriggerHandler} */
  async function lastMessageOf(x, e) {
    var wanted = e.type === 'v2GetLastUserMessage' ? 'user' : 'char';
    var found = x.state.messages
      .slice()
      .reverse()
      .find(function (row) {
        return normalRole(row.role) === wanted;
      });
    await output(x, messageText(found));
  }

  /** @type {RisuTriggerHandler} */
  async function firstMessage(x) {
    var context = x.context;
    var greetingIndex = Number(context.greetingIndex === undefined ? -1 : context.greetingIndex);
    var greeting = greetingIndex === -1 ? context.firstMessage : (context.alternateGreetings || [])[greetingIndex];
    if (greeting === undefined)
      return fail(x.s, 'RISU_TRIGGER_HOST_MISSING', 'Risu trigger host cannot read the first message', {
        callback: 'firstMessage',
      });
    await output(x, greeting);
  }

  /**
   * @param {AbortSignal | undefined} signal
   * @param {number} seconds
   * @returns {Promise<void>}
   */
  function wait(signal, seconds) {
    return /** @type {Promise<void>} */ (
      new Promise(function (resolve, reject) {
        function abort() {
          clearTimeout(timer);
          if (signal) signal.removeEventListener('abort', abort);
          reject(new TriggerError('RISU_TRIGGER_ABORTED', 'Risu trigger wait was cancelled'));
        }
        var timer = setTimeout(
          function () {
            if (signal) signal.removeEventListener('abort', abort);
            resolve();
          },
          Math.max(0, seconds * 1000)
        );
        if (signal && signal.aborted) abort();
        else if (signal) signal.addEventListener('abort', abort, { once: true });
      })
    );
  }

  /** @type {RisuTriggerHandler} */
  async function quickSearchChat(x, e) {
    var search = await value(x, 'value', 'valueType');
    var searchDepth = await numeric(x, 'depth', 'depthType', NaN);
    if (Number.isNaN(searchDepth)) {
      await output(x, '0');
      return;
    }
    var found = await searchText(x.s, e.condition, recentText(x.state.messages, searchDepth), search, regexMeta(x));
    if (found === undefined)
      return fail(x.s, 'RISU_TRIGGER_UNKNOWN_SEARCH_MODE', 'Unknown quick search mode: ' + e.condition, { effect: e });
    await output(x, found ? '1' : '0');
  }

  /** @type {RisuTriggerHandler} */
  async function regexTestEffect(x) {
    try {
      /** @type {RisuTriggerRegexCall} */
      var call = { pattern: await value(x, 'regex', 'regexType'), flags: await value(x, 'flags', 'flagsType') };
      call.input = await value(x, 'value', 'valueType');
      call.meta = regexMeta(x);
      await output(x, (await regex(x.s, 'regexTest', call)) ? '1' : '0');
    } catch (error) {
      if (error && /** @type {OpenRecord} */ (error).code === 'RISU_TRIGGER_HOST_MISSING') throw error;
      await output(x, '0');
    }
  }

  // Replaces `$name` with the local or chat variable and `@name` with the global variable, as numbers.
  /** @type {RisuTriggerHandler} */
  async function calculateEffect(x) {
    try {
      var expression = await value(x, 'expression', 'expressionType');
      var matches = expression.match(/\$[a-zA-Z0-9_]+/g) || [];
      for (var mi = 0; mi < matches.length; mi++) {
        var key = matches[mi].slice(1);
        expression = substituteNumber(expression, '\\$' + key, await getVar(x.f, key));
      }
      var globalMatches = expression.match(/\@[a-zA-Z0-9_]+/g) || [];
      for (var gi = 0; gi < globalMatches.length; gi++) {
        var globalKey = globalMatches[gi].slice(1);
        expression = substituteNumber(expression, '\\@' + globalKey, await globalVar(x, globalKey));
      }
      await output(x, String(calculate(expression)));
    } catch (error) {
      if (error && /** @type {OpenRecord} */ (error).name === 'RisuTriggerError') throw error;
      await output(x, '0');
    }
  }

  /**
   * @param {string} expression
   * @param {string} reference
   * @param {string} raw
   */
  function substituteNumber(expression, reference, raw) {
    var number = parseFloat(raw);
    return expression.replace(new RegExp(reference + '\\b', 'g'), Number.isNaN(number) ? '0' : String(number));
  }

  /**
   * @param {RisuTriggerScope} x
   * @param {string} key
   */
  async function globalVar(x, key) {
    var context = x.context;
    if (typeof context.getGlobalVar === 'function') return context.getGlobalVar(key);
    if (context.globalVariables && own(context.globalVariables, key)) return context.globalVariables[key];
    return fail(x.s, 'RISU_TRIGGER_HOST_MISSING', 'Risu trigger host cannot read global variable: ' + key, {
      callback: 'getGlobalVar',
      variable: key,
      effectType: x.effect.type,
    });
  }

  /** @type {RisuTriggerHandler} */
  async function replaceString(x) {
    var replaceSource = await value(x, 'source', 'sourceType');
    try {
      /** @type {RisuTriggerRegexCall} */
      var call = {
        input: replaceSource,
        pattern: await value(x, 'regex', 'regexType'),
        flags: await value(x, 'flags', 'flagsType'),
      };
      var resultFormat = await value(x, 'result', 'resultType');
      var replacement = await value(x, 'replacement', 'replacementType');
      call.specification = { kind: 'risu-v2', resultFormat: resultFormat, replacement: replacement };
      call.meta = regexMeta(x);
      await output(x, await regex(x.s, 'regexReplace', call));
    } catch (error) {
      if (error && /** @type {OpenRecord} */ (error).code === 'RISU_TRIGGER_HOST_MISSING') throw error;
      await output(x, replaceSource);
    }
  }

  var characterDesc = propertyEffects('characterDescription', 'getCharacterDescription', 'setCharacterDescription');
  var personaDesc = propertyEffects('personaDescription', 'getPersonaDescription', 'setPersonaDescription');
  var globalNote = propertyEffects('replaceGlobalNote', 'getReplaceGlobalNote', 'setReplaceGlobalNote');
  var authorNote = propertyEffects('authorNote', 'getAuthorNote', 'setAuthorNote');

  // Effects by exact type; the array, dictionary, request-state and lorebook families follow upstream's
  // name matching in effectFamily.
  /** @type {Record<string, RisuTriggerHandler>} */
  var EFFECTS = aliasTable({
    'setvar v2SetVar': setArithmetic,
    v2DeclareLocalVar: async function (x, e) {
      x.f.locals.set(await varName(x, 'var'), await value(x, 'value', 'valueType'), e.indent);
    },
    'systemprompt v2SystemPrompt': async function (x, e) {
      var prompts = x.state.additionalSystemPrompt;
      if (!own(prompts, e.location))
        return fail(x.s, 'RISU_TRIGGER_INVALID_PROMPT_LOCATION', 'Invalid system prompt location: ' + e.location, {
          effect: e,
        });
      prompts[e.location] += (await value(x, 'value', 'valueType')) + '\n\n';
    },
    'impersonate v2Impersonate': async function (x, e) {
      var context = x.context;
      if (e.role !== 'user' && e.role !== 'char')
        return fail(x.s, 'RISU_TRIGGER_INVALID_ROLE', 'Invalid impersonate role: ' + e.role, { effect: e });
      var text = await value(x, 'value', 'valueType');
      x.state.messages.push(
        typeof context.createMessage === 'function'
          ? await context.createMessage(e.role, text)
          : { role: e.role, data: text }
      );
      x.state.messagesChanged = true;
    },
    'command v2Command': runCommand,
    'stop v2StopPromptSending': async function (x) {
      x.state.stopSending = true;
    },
    'runtrigger v2RunTrigger': runTriggerEffect,
    'cutchat v2CutChat': async function (x) {
      var start = await numeric(x, 'start', 'startType', 0);
      var end = await numeric(x, 'end', 'endType', x.state.messages.length);
      x.state.messages = x.state.messages.slice(start, end);
      x.state.messagesChanged = true;
    },
    'modifychat v2ModifyChat': async function (x) {
      var state = x.state;
      var messageIndex = await numeric(x, 'index', 'indexType', NaN);
      if (state.messages[messageIndex]) {
        setMessageText(state.messages[messageIndex], await value(x, 'value', 'valueType'));
        state.messagesChanged = true;
      }
    },
    'sendAIprompt v2SendAIprompt': async function (x) {
      x.state.sendAIprompt = true;
    },
    showAlert: showAlert,
    v2ShowAlert: async function (x, e) {
      var show = await host(x.s, 'alert', e);
      await show(await value(x, 'value', 'valueType'), 'normal');
    },
    v2GetAlertInput: async function (x, e) {
      var getInput = await host(x.s, 'alertInput', e);
      await output(x, await getInput(await value(x, 'display', 'displayType')));
    },
    v2GetAlertSelect: async function (x, e) {
      var getSelect = await host(x.s, 'alertSelect', e);
      var options = (await value(x, 'value', 'valueType')).split('|');
      await output(x, await getSelect(options, await value(x, 'display', 'displayType')));
    },
    'runLLM v2RunLLM': runLLM,
    'checkSimilarity v2CheckSimilarity': checkSimilarity,
    'runImgGen v2ImgGen': runImage,
    'extractRegex v2ExtractRegex': extractRegex,
    triggerlua: triggerLua,
    'triggercode runAxLLM': async function (x, e) {
      var type = e.type;
      return fail(
        x.s,
        'RISU_TRIGGER_UPSTREAM_UNIMPLEMENTED',
        'Effect is declared but not executed by RisuAI v2026.10.211: ' + type,
        {
          effectType: type,
        }
      );
    },
    'v2Header v2Loop v2LoopNTimes v2Comment': async function () {},
    'v2If v2IfAdvanced': ifEffect,
    v2Else: async function (x, e) {
      return { index: blockEnd(x, e.indent + 1) };
    },
    v2EndIndent: endIndent,
    v2BreakLoop: async function (x) {
      for (var breakIndex = x.index; breakIndex < x.effects.length; breakIndex++)
        if (x.effects[breakIndex].type === 'v2EndIndent' && x.effects[breakIndex].endOfLoop)
          return { index: breakIndex };
      return { index: x.effects.length };
    },
    v2StopTrigger: async function () {
      return { stopTrigger: true };
    },
    v2ConsoleLog: async function (x) {
      var logValue = await value(x, 'source', 'sourceType');
      if (typeof x.context.consoleLog === 'function') await x.context.consoleLog(logValue);
      else if (typeof console !== 'undefined' && console.log) console.log(logValue);
    },
    v2Random: async function (x) {
      var min = await numeric(x, 'min', 'minType', NaN);
      var max = await numeric(x, 'max', 'maxType', NaN);
      var random = typeof x.context.random === 'function' ? Number(await x.context.random()) : Math.random();
      await output(x, String(Math.floor(random * (max - min + 1) + min)));
    },
    v2GetCharAt: async function (x) {
      var charSource = await value(x, 'source', 'sourceType');
      await output(x, charSource[await numeric(x, 'index', 'indexType', NaN)] || 'null');
    },
    v2GetCharCount: async function (x) {
      await output(x, String((await value(x, 'source', 'sourceType')).length));
    },
    'v2ToLowerCase v2ToUpperCase': async function (x, e) {
      var caseSource = await value(x, 'source', 'sourceType');
      await output(x, e.type === 'v2ToLowerCase' ? caseSource.toLowerCase() : caseSource.toUpperCase());
    },
    v2SetCharAt: async function (x) {
      var chars = Array.from(await value(x, 'source', 'sourceType'));
      chars[await numeric(x, 'index', 'indexType', NaN)] = await value(x, 'value', 'valueType');
      await output(x, chars.join(''));
    },
    v2SplitString: splitString,
    v2JoinArrayVar: async function (x) {
      try {
        await output(
          x,
          parseArray(await value(x, 'var', 'varType')).join(await value(x, 'delimiter', 'delimiterType'))
        );
      } catch {
        await output(x, '');
      }
    },
    v2ConcatString: async function (x) {
      await output(x, (await value(x, 'source1', 'source1Type')) + (await value(x, 'source2', 'source2Type')));
    },
    v2GetLastMessage: async function (x) {
      await output(x, messageText(x.state.messages[x.state.messages.length - 1]));
    },
    v2GetMessageAtIndex: async function (x) {
      await output(x, messageText(x.state.messages[await numeric(x, 'index', 'indexType', NaN)]));
    },
    v2GetMessageCount: async function (x) {
      await output(x, String(x.state.messages.length));
    },
    'v2GetLastUserMessage v2GetLastCharMessage': lastMessageOf,
    v2GetFirstMessage: firstMessage,
    v2GetCharacterDesc: characterDesc[0],
    v2SetCharacterDesc: characterDesc[1],
    v2GetPersonaDesc: personaDesc[0],
    v2SetPersonaDesc: personaDesc[1],
    v2GetReplaceGlobalNote: globalNote[0],
    v2SetReplaceGlobalNote: globalNote[1],
    v2GetAuthorNote: authorNote[0],
    v2SetAuthorNote: authorNote[1],
    /** @type {RisuTriggerHandler} */
    v2GetDisplayState: async function (x) {
      if (x.f.runMode !== 'display') return { stopRun: true };
      await output(x, x.state.displayState);
    },
    /** @type {RisuTriggerHandler} */
    v2SetDisplayState: async function (x) {
      if (x.f.runMode !== 'display') return { stopRun: true };
      x.state.displayState = await value(x, 'value', 'valueType');
    },
    v2UpdateGUI: async function (x, e) {
      var updateGUI = await host(x.s, 'updateGUI', e);
      await updateGUI();
    },
    v2UpdateChatAt: async function (x, e) {
      var updateChatAt = await host(x.s, 'updateChatAt', e);
      await updateChatAt(e.index);
    },
    v2Wait: async function (x) {
      var seconds = await numeric(x, 'value', 'valueType', 0);
      await wait(x.context.signal, seconds);
    },
    v2QuickSearchChat: quickSearchChat,
    v2Tokenize: async function (x, e) {
      var tokenize = await host(x.s, 'tokenize', e);
      await output(x, String(await tokenize(await value(x, 'value', 'valueType'))));
    },
    v2RegexTest: regexTestEffect,
    v2Calculate: calculateEffect,
    v2ReplaceString: replaceString,
  });

  /**
   * @param {RisuTriggerScope} x
   * @returns {Promise<RisuTriggerAction | void>}
   */
  async function executeEffect(x) {
    var handler = EFFECTS[x.effect.type] || effectFamily(x.effect.type);
    if (handler) return handler(x, x.effect);
    return fail(x.s, 'RISU_TRIGGER_UNKNOWN_EFFECT', 'Unknown Risu trigger effect: ' + x.effect.type, {
      effectType: x.effect.type,
    });
  }

  /**
   * @param {string} type
   * @returns {RisuTriggerHandler | null}
   */
  function effectFamily(type) {
    if (type.indexOf('ArrayVar') >= 0) return arrayEffect;
    if (type.indexOf('Dict') >= 0) return dictEffect;
    if (type.indexOf('v2GetRequestState') === 0 || type.indexOf('v2SetRequestState') === 0) return requestEffect;
    if (type.indexOf('Lorebook') >= 0) return lorebookEffect;
    return null;
  }

  /** @type {Record<string, (source: string, target: string) => boolean>} */

  var COMPARE = table({
    '=': (source, target) => looselyEqual(source, target),
    '!=': (source, target) => !looselyEqual(source, target),
    '>': (source, target) => Number(source) > Number(target),
    '<': (source, target) => Number(source) < Number(target),
    '>=': (source, target) => Number(source) >= Number(target),
    '<=': (source, target) => Number(source) <= Number(target),
    '∈': (source, target) => jsonIncludes(target, source, true),
    '∉': (source, target) => jsonIncludes(target, source, false),
    '∋': (source, target) => jsonIncludes(source, target, true),
    '∌': (source, target) => jsonIncludes(source, target, false),
    '≒': function (source, target) {
      var a = Number(source);
      var b = Number(target);
      return Number.isNaN(a) || Number.isNaN(b)
        ? source.toLocaleLowerCase().replace(/ /g, '') === target.toLocaleLowerCase().replace(/ /g, '')
        : Math.abs(a - b) < 0.0001;
    },
    '≡': function (source, target) {
      if (target === 'true') return isTrue(source);
      if (target === 'false') return !isTrue(source);
      return source === target;
    },
  });

  /**
   * @param {string} source
   * @param {string} target
   */
  function looselyEqual(source, target) {
    var bothNumeric = !Number.isNaN(Number(source)) && !Number.isNaN(Number(target));
    return bothNumeric ? Number(source) === Number(target) : source === target;
  }

  /**
   * Whether the JSON array (or string) `container` holds `item`; `wanted` false asks the opposite, and an
   * unreadable container answers no to "holds" and yes to "does not hold".
   * @param {string} container
   * @param {string} item
   * @param {boolean} wanted
   */
  function jsonIncludes(container, item, wanted) {
    try {
      var included = JSON.parse(container).includes(item);
      return wanted ? included : !included;
    } catch {
      return !wanted;
    }
  }

  /**
   * @param {unknown} source
   * @param {unknown} target
   * @param {unknown} operator
   */
  function compare(source, target, operator) {
    var test = lookup(COMPARE, operator);
    return test ? test(asString(source), asString(target)) : false;
  }

  /** @param {unknown} item */
  function nullText(item) {
    return item === null || item === undefined ? 'null' : item;
  }

  /**
   * @param {RisuTriggerScope} x
   * @param {string} name
   * @param {unknown[]} array
   */
  async function saveArray(x, name, array) {
    await setVar(x.f, name, JSON.stringify(array), x.effect);
  }

  // Array operations on the parsed array variable `name`.
  /** @type {Record<string, RisuTriggerArrayOp>} */
  var ARRAY_OPS = table({
    v2GetArrayVarLength: async function (x, array) {
      await output(x, String(array.length));
    },
    v2GetArrayVar: async function (x, array) {
      await output(x, nullText(array[await numeric(x, 'index', 'indexType', NaN)]));
    },
    v2SetArrayVar: async function (x, array, name) {
      var index = await numeric(x, 'index', 'indexType', NaN);
      if (Number.isNaN(index)) return;
      array[index] = await value(x, 'value', 'valueType');
      await saveArray(x, name, array);
    },
    v2PushArrayVar: async function (x, array, name) {
      array.push(await value(x, 'value', 'valueType'));
      await saveArray(x, name, array);
    },
    v2PopArrayVar: async function (x, array, name) {
      await output(x, nullText(array.pop()));
      await saveArray(x, name, array);
    },
    v2ShiftArrayVar: async function (x, array, name) {
      await output(x, nullText(array.shift()));
      await saveArray(x, name, array);
    },
    v2UnshiftArrayVar: async function (x, array, name) {
      array.unshift(await value(x, 'value', 'valueType'));
      await saveArray(x, name, array);
    },
    v2SpliceArrayVar: async function (x, array, name) {
      array.splice(await numeric(x, 'start', 'startType', 0), 0, await value(x, 'item', 'itemType'));
      await saveArray(x, name, array);
    },
    v2SliceArrayVar: async function (x, array) {
      var start = await numeric(x, 'start', 'startType', 0);
      await output(x, JSON.stringify(array.slice(start, await numeric(x, 'end', 'endType', array.length))));
    },
    v2GetIndexOfValueInArrayVar: async function (x, array) {
      await output(x, String(array.indexOf(await value(x, 'value', 'valueType'))));
    },
    v2RemoveIndexFromArrayVar: async function (x, array, name) {
      array.splice(await numeric(x, 'index', 'indexType', 0), 1);
      await saveArray(x, name, array);
    },
  });

  // When the variable is not an array, or an operation failed: what the operation outputs instead. Any
  // other array effect, v2SetArrayVar aside, resets the variable to an empty array.
  /** @type {Record<string, (x: RisuTriggerScope, name: string) => Promise<void>>} */
  var ARRAY_FALLBACKS = aliasTable({
    v2GetArrayVarLength: (x) => output(x, '0'),
    v2GetArrayVar: (x) => output(x, 'null'),
    v2SliceArrayVar: (x) => output(x, '[]'),
    v2GetIndexOfValueInArrayVar: (x) => output(x, '-1'),
    'v2PopArrayVar v2ShiftArrayVar': async function (x, name) {
      await setVar(x.f, name, '[]', x.effect);
      await output(x, 'null');
    },
    v2SetArrayVar: async function () {},
  });

  /** @type {RisuTriggerHandler} */
  async function arrayEffect(x, e) {
    if (e.type === 'v2MakeArrayVar' && String(e.var).startsWith('[') && String(e.var).endsWith(']'))
      return { stopRun: true };
    var name = await varName(x, 'var');
    if (e.type === 'v2MakeArrayVar') {
      if (name.startsWith('[') && name.endsWith(']')) return;
      await setVar(x.f, name, '[]', e);
      return;
    }
    try {
      var array = parseArray(await getVar(x.f, name));
      if (ARRAY_OPS[e.type]) await ARRAY_OPS[e.type](x, array, name);
    } catch {
      if (ARRAY_FALLBACKS[e.type]) await ARRAY_FALLBACKS[e.type](x, name);
      else await setVar(x.f, name, '[]', e);
    }
  }

  // Dictionary operations on the parsed dictionary and the rendered key; a literal (`value`) dictionary is
  // read-only.
  /** @type {Record<string, RisuTriggerDictOp>} */
  var DICT_OPS = table({
    v2GetDictVar: async function (x, dict, key) {
      await output(x, dict[key] === undefined ? 'null' : dict[key]);
    },
    v2SetDictVar: async function (x, dict, key, name) {
      if (x.effect.varType === 'value') return;
      dict[key] = await value(x, 'value', 'valueType');
      await setVar(x.f, name, JSON.stringify(dict), x.effect);
    },
    v2DeleteDictKey: async function (x, dict, key, name) {
      if (x.effect.varType === 'value') return;
      delete dict[key];
      await setVar(x.f, name, JSON.stringify(dict), x.effect);
    },
    v2HasDictKey: async function (x, dict, key) {
      await output(x, own(dict, key) ? '1' : '0');
    },
    v2GetDictSize: async function (x, dict) {
      await output(x, String(Object.keys(dict).length));
    },
    v2GetDictKeys: async function (x, dict) {
      await output(x, JSON.stringify(Object.keys(dict)));
    },
    v2GetDictValues: async function (x, dict) {
      await output(x, JSON.stringify(Object.values(dict)));
    },
  });

  /** @type {Record<string, string>} */

  var DICT_FALLBACKS = table({
    v2GetDictVar: 'null',
    v2HasDictKey: '0',
    v2GetDictSize: '0',
    v2GetDictKeys: '[]',
    v2GetDictValues: '[]',
  });

  /** @type {RisuTriggerHandler} */
  async function dictEffect(x, e) {
    if (
      (e.type === 'v2MakeDictVar' || e.type === 'v2ClearDict') &&
      String(e.var).startsWith('{') &&
      String(e.var).endsWith('}')
    )
      return { stopRun: true };
    var name = await varName(x, 'var');
    if (e.type === 'v2MakeDictVar' || e.type === 'v2ClearDict') {
      if (name.startsWith('{') && name.endsWith('}')) return;
      await setVar(x.f, name, '{}', e);
      return;
    }
    try {
      var dictSource = e.varType === 'value' ? await render(x.s, e.var, { effect: e }) : await getVar(x.f, name);
      var dict = parseDict(dictSource);
      var key = e.key === undefined ? '' : await value(x, 'key', 'keyType');
      if (DICT_OPS[e.type]) await DICT_OPS[e.type](x, dict, key, name);
    } catch {
      await dictFallback(x, name);
    }
  }

  /**
   * A dictionary that cannot be read: the readers output their empty answer; writes to a variable start a
   * new dictionary (holding the set key, for v2SetDictVar).
   * @param {RisuTriggerScope} x
   * @param {string} name
   */
  async function dictFallback(x, name) {
    var e = x.effect;
    if (DICT_FALLBACKS[e.type]) await output(x, DICT_FALLBACKS[e.type]);
    else if (e.varType === 'var') {
      if (e.type === 'v2SetDictVar') {
        /** @type {Record<string, string>} */
        var replacement = {};
        replacement[await value(x, 'key', 'keyType')] = await value(x, 'value', 'valueType');
        await setVar(x.f, name, JSON.stringify(replacement), e);
      } else await setVar(x.f, name, '{}', e);
    }
  }

  /** @type {RisuTriggerHandler} */
  async function requestEffect(x, e) {
    var state = x.state;
    if (x.f.runMode !== 'request') return { stopRun: true };
    if (!Array.isArray(state.requestState))
      return fail(x.s, 'RISU_TRIGGER_INVALID_REQUEST_STATE', 'requestState must be an array', { effect: e });
    if (e.type === 'v2GetRequestStateLength') {
      await output(x, String(state.requestState.length));
      return;
    }
    var index = await numeric(x, 'index', 'indexType', NaN);
    var row = state.requestState[index];
    if (e.type === 'v2GetRequestState') await output(x, row && row.content !== undefined ? row.content : 'null');
    else if (e.type === 'v2GetRequestStateRole') await output(x, row && row.role !== undefined ? row.role : 'null');
    else if (e.type === 'v2SetRequestState' || e.type === 'v2SetRequestStateRole') {
      if (!row)
        return fail(x.s, 'RISU_TRIGGER_REQUEST_INDEX', 'Request state index does not exist: ' + index, { effect: e });
      var text = await value(x, 'value', 'valueType');
      if (e.type === 'v2SetRequestState') row.content = text;
      else if (text === 'user' || text === 'assistant' || text === 'system') row.role = text;
    }
  }

  /**
   * @param {RisuTriggerLorebook[]} books
   * @param {unknown} name
   */
  function legacyIndex(books, name) {
    return books.findIndex(function (row) {
      return Array.isArray(row) && row[0] === name;
    });
  }

  /**
   * A current-format (object) lorebook entry, as opposed to a legacy [name, content, activation] row.
   * @param {RisuTriggerLorebook | undefined} row
   * @returns {OpenRecord | null}
   */
  function modernEntry(row) {
    return row && !Array.isArray(row) ? row : null;
  }

  // Lorebook operations on the run's copy of the lorebooks; `books` changes are flushed when marked.
  /** @type {Record<string, RisuTriggerLorebookOp>} */
  var LOREBOOK_OPS = aliasTable({
    'v2GetLorebookCount v2GetLorebookCountNew': async function (x, books) {
      await output(x, String(books.length));
    },
    v2GetLorebook: async function (x, books) {
      var index = legacyIndex(books, await value(x, 'target', 'targetType'));
      await output(x, index === -1 ? 'null' : books[index][1]);
    },
    v2ModifyLorebook: async function (x, books) {
      var index = legacyIndex(books, await value(x, 'target', 'targetType'));
      if (index === -1) return;
      books[index][1] = await value(x, 'value', 'valueType');
      markLorebooks(x);
    },
    v2GetLorebookEntry: async function (x, books) {
      var entry = books[await numeric(x, 'index', 'indexType', 0)];
      await output(x, Array.isArray(entry) ? entry[1] || 'null' : 'null');
    },
    v2SetLorebookActivation: async function (x, books) {
      var index = await numeric(x, 'index', 'indexType', NaN);
      if (!Array.isArray(books[index]))
        return fail(x.s, 'RISU_TRIGGER_LOREBOOK_SHAPE', 'Legacy lorebook entry is missing at index ' + index, {
          effect: x.effect,
        });
      books[index][2] = x.effect.value;
      markLorebooks(x);
    },
    v2GetLorebookIndexViaName: async function (x, books) {
      await output(x, String(legacyIndex(books, await value(x, 'name', 'nameType'))));
    },
    v2GetAllLorebooks: async function (x, books) {
      var contents = books
        .filter(function (row) {
          return modernEntry(row) && row.content !== undefined;
        })
        .map(function (row) {
          return row.content;
        });
      await output(x, JSON.stringify(contents));
    },
    v2GetLorebookByName: async function (x, books) {
      var namePattern = await value(x, 'name', 'nameType');
      /** @type {number[]} */
      var indices = [];
      for (var index = 0; index < books.length; index++) {
        var row = modernEntry(books[index]);
        if (
          row &&
          row.comment !== undefined &&
          (await regex(x.s, 'regexTest', {
            input: row.comment,
            pattern: namePattern,
            flags: 'i',
            meta: regexMeta(x),
          }))
        )
          indices.push(index);
      }
      await output(x, JSON.stringify(indices));
    },
    v2GetLorebookByIndex: async function (x, books) {
      var row = modernEntry(books[await numeric(x, 'index', 'indexType', NaN)]);
      await output(x, row && row.content !== undefined ? row.content : 'null');
    },
    v2CreateLorebook: async function (x, books) {
      var insertOrder = await numeric(x, 'insertOrder', 'insertOrderType', 100);
      books.push({
        key: await value(x, 'key', 'keyType'),
        comment: await value(x, 'name', 'nameType'),
        content: await value(x, 'content', 'contentType'),
        mode: 'normal',
        insertorder: insertOrder,
        alwaysActive: false,
        secondkey: '',
        selective: false,
      });
      markLorebooks(x);
    },
    v2ModifyLorebookByIndex: async function (x, books) {
      var current = modernEntry(books[await numeric(x, 'index', 'indexType', NaN)]);
      if (!current) return;
      current.comment = (await value(x, 'name', 'nameType')).replace(/{{slot}}/g, current.comment || '');
      current.key = (await value(x, 'key', 'keyType')).replace(/{{slot}}/g, current.key || '');
      current.content = (await value(x, 'content', 'contentType')).replace(/{{slot}}/g, current.content || '');
      var orderText = (await value(x, 'insertOrder', 'insertOrderType')).replace(
        /{{slot}}/g,
        String(current.insertorder || 100)
      );
      if (!Number.isNaN(Number(orderText))) current.insertorder = Number(orderText);
      markLorebooks(x);
    },
    v2DeleteLorebookByIndex: async function (x, books) {
      var index = await numeric(x, 'index', 'indexType', NaN);
      if (index >= 0 && index < books.length) {
        books.splice(index, 1);
        markLorebooks(x);
      }
    },
    v2SetLorebookAlwaysActive: async function (x, books) {
      var row = modernEntry(books[await numeric(x, 'index', 'indexType', NaN)]);
      if (!row) return;
      row.alwaysActive = x.effect.value;
      markLorebooks(x);
    },
  });

  /** @type {RisuTriggerHandler} */
  async function lorebookEffect(x, e) {
    var books = await lorebooks(x);
    if (LOREBOOK_OPS[e.type]) await LOREBOOK_OPS[e.type](x, books);
  }

  return Object.freeze({
    run: run,
    TriggerError: TriggerError,
    capabilities: Object.freeze({
      modes: Object.freeze(MODES.slice()),
      implementedEffects: IMPLEMENTED_EFFECTS,
      hostEffects: HOST_EFFECTS,
      regexCallbacks: Object.freeze({
        regexMatch: '(input, pattern, flags, meta) => matchArray|null',
        regexTest: '(input, pattern, flags, meta) => boolean',
        regexSplit: '(input, pattern, flags, meta) => string[]',
        regexReplace: '(input, pattern, flags, specification, meta) => string',
        browserFallback: false,
        nodeFallback: true,
      }),
      contextContract: Object.freeze({
        required: Object.freeze(['render', 'messages|getMessages']),
        variables: 'getVar+setVar or mutable variables; display/request use returned tempVars',
        lua: 'runLua(code, mode, {mode,getVar,setVar,messages,lowLevelAccess,localVariables})',
        recursion: 'manualName selects trigger.comment exactly; nested calls share message and persistent state',
        cancellation: 'signal plus optional yieldControl for long loops',
      }),
      displayAllowList: Object.freeze(DISPLAY_ALLOW.slice()),
      requestAllowList: Object.freeze(REQUEST_ALLOW.slice()),
      upstreamDeclaredWithoutExecution: UPSTREAM_DECLARED_WITHOUT_EXECUTION,
      recursionLimit: 10,
      lua: 'delegated-to-context.runLua',
      source: 'RisuAI v2026.10.211 src/ts/process/triggers.ts',
    }),
  });
});
