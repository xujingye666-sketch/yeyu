/* global module */
// The guarded CommonJS export is used by Node tests.
/**
 * A chat message in RisuAI's official shape.
 * @typedef {Object} RisuCommandMessage
 * @property {string} role  'user' or 'char'.
 * @property {string} data
 * @property {string} [chatId]
 */
/** @typedef {{command: string}} RisuCommandMeta */
/**
 * What sendAIprompt and runTrigger may return; its messages replace the chat and its flags are merged.
 * @typedef {Object} RisuCommandHostResult
 * @property {unknown} [messages]
 * @property {{message?: unknown} | null} [chat]
 * @property {unknown} [sendAIprompt]
 * @property {unknown} [stopSending]
 */
/** @typedef {{actives: ({prompt?: unknown} | null)[]}} RisuCommandLoreResult */
/**
 * @template T
 * @typedef {T | Promise<T>} RisuCommandAwaitable
 */
/**
 * The host operations that commands call; a command whose operation is missing fails.
 * @typedef {Object} RisuCommandHosts
 * @property {(value: string, meta: RisuCommandMeta & {markdown?: boolean}) => unknown} [alert]
 * @property {(value: string, meta: RisuCommandMeta) => unknown} [alertInput]
 * @property {(values: unknown[], title: string, meta: RisuCommandMeta) => unknown} [alertSelect]
 * @property {(value: string, meta: RisuCommandMeta) => unknown} [setInput]
 * @property {(value: string) => unknown} [speak]
 * @property {(value: string, meta: RisuCommandMeta & {index: number, clear: boolean, messages: RisuCommandMessage[]}) => RisuCommandAwaitable<RisuCommandHostResult | null | undefined>} [sendAIprompt]
 * @property {(name: string | undefined, value: string) => unknown} [setVar]  The name is undefined without key=.
 * @property {(name: string | undefined) => unknown} [getVar]
 * @property {(meta: RisuCommandMeta & {signal: AbortSignal | undefined}) => RisuCommandAwaitable<RisuCommandLoreResult | null | undefined>} [testLorebook]
 * @property {(name: string, meta: RisuCommandMeta & {signal: AbortSignal | undefined}) => RisuCommandAwaitable<RisuCommandHostResult | null | undefined>} [runTrigger]
 */
/**
 * @typedef {Object} RisuCommandContextFields
 * @property {RisuCommandMessage[]} [messages]  Read and written when getMessages/setMessages are absent.
 * @property {() => RisuCommandMessage[]} [getMessages]
 * @property {(rows: RisuCommandMessage[]) => void} [setMessages]
 * @property {(value: string) => unknown} [render]
 * @property {() => void} [assertLive]
 * @property {() => unknown} [yieldControl]
 * @property {AbortSignal} [signal]
 * @property {unknown} [yieldEvery]  Commands between yields; 16 when not a positive number.
 */
/** @typedef {RisuCommandHosts & RisuCommandContextFields} RisuCommandContext */
/**
 * @typedef {Object} RisuCommandState
 * @property {RisuCommandContext} context
 * @property {AbortSignal | undefined} signal
 * @property {number} yieldEvery
 * @property {boolean} sendAIprompt
 * @property {boolean} stopSending
 */
/**
 * @typedef {Object} RisuCommandResult
 * @property {boolean} ok  False when a command is unknown; pipe is then false.
 * @property {string | false | undefined} pipe  Undefined after a final /trigger.
 * @property {RisuCommandMessage[]} messages
 * @property {boolean} sendAIprompt
 * @property {boolean} stopSending
 */
/** @typedef {Error & {code: string, details: Record<string, unknown>}} RisuCommandError */
/**
 * @typedef {Object} RisuCommandApi
 * @property {(text: string | null | undefined, context?: RisuCommandContext | null) => Promise<RisuCommandResult>} run
 * @property {new (code: string, message: string, details?: Record<string, unknown>) => RisuCommandError} CommandError
 * @property {{source: string, commands: readonly string[], unsupported: readonly string[], deferred: readonly string[], context: Readonly<Record<'messages' | 'variables' | 'ui' | 'actions' | 'optional', string>>, result: string, defaults: Readonly<{yieldEvery: number}>}} capabilities
 */
/**
 * @param {object} root  The global object; TypeScript reads this file as a CommonJS module and types top-level this as
 *   its exports.
 * @param {() => RisuCommandApi} factory
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) /** @type {typeof globalThis} */ (root).YeyuRisuCommand = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * @constructor
   * @param {string} code
   * @param {string} message
   * @param {Record<string, unknown>} [details]
   */
  function CommandError(code, message, details) {
    this.name = 'CommandError';
    this.code = code;
    this.message = message;
    this.details = details || {};
    if (Error.captureStackTrace) Error.captureStackTrace(this, CommandError);
  }
  CommandError.prototype = Object.create(Error.prototype);
  CommandError.prototype.constructor = CommandError;

  /**
   * @param {string} code
   * @param {string} message
   * @param {Record<string, unknown>} [details]
   * @returns {never}
   */
  function fail(code, message, details) {
    throw new CommandError(code, message, details);
  }

  function abortError() {
    var error = new CommandError('RISU_COMMAND_ABORTED', 'Risu command execution was cancelled');
    error.name = 'AbortError';
    return error;
  }

  /** @param {RisuCommandState} state */
  function assertLive(state) {
    if (state.signal && state.signal.aborted) throw abortError();
    if (typeof state.context.assertLive === 'function') state.context.assertLive();
  }

  /** @param {RisuCommandState} state */
  async function yieldControl(state) {
    assertLive(state);
    if (typeof state.context.yieldControl === 'function') await state.context.yieldControl();
    else
      await new Promise(function (resolve) {
        setTimeout(resolve, 0);
      });
    assertLive(state);
  }

  /**
   * @template {keyof RisuCommandHosts} K
   * @param {RisuCommandState} state
   * @param {K} name
   * @param {string} command
   * @returns {NonNullable<RisuCommandHosts[K]>}
   */
  function host(state, name, command) {
    var fn = state.context[name];
    if (typeof fn !== 'function')
      fail('RISU_COMMAND_HOST_MISSING', 'Risu command host is missing context.' + name, {
        command: command,
        host: name,
      });
    // bind keeps the signature of context[name]; TypeScript loses its link to K.
    return /** @type {NonNullable<RisuCommandHosts[K]>} */ (fn.bind(state.context));
  }

  /**
   * @param {RisuCommandState} state
   * @param {unknown} value
   */
  async function render(state, value) {
    var fn = state.context.render;
    return String(typeof fn === 'function' ? await fn(String(value == null ? '' : value)) : value == null ? '' : value);
  }

  /** @param {RisuCommandState} state */
  function messages(state) {
    var rows = typeof state.context.getMessages === 'function' ? state.context.getMessages() : state.context.messages;
    if (!Array.isArray(rows))
      fail('RISU_COMMAND_HOST_MISSING', 'Risu command host cannot read messages', { host: 'messages|getMessages' });
    return rows;
  }

  /**
   * @param {RisuCommandState} state
   * @param {RisuCommandMessage[]} rows
   */
  function setMessages(state, rows) {
    if (!Array.isArray(rows)) fail('RISU_COMMAND_INVALID_MESSAGES', 'Risu command messages must be an array');
    if (typeof state.context.setMessages === 'function') state.context.setMessages(rows);
    else if (Array.isArray(state.context.messages)) state.context.messages = rows;
    else fail('RISU_COMMAND_HOST_MISSING', 'Risu command host cannot write messages', { host: 'messages|setMessages' });
  }

  /** @param {string | null | undefined} text */
  function splitCommands(text) {
    text = String(text == null ? '' : text);
    var result = [],
      lastIndex = 0,
      quoteDepth = false;
    for (var index = 0; index < text.length; index++) {
      var character = text[index];
      if (character === '"') quoteDepth = !quoteDepth;
      else if (character === '|' && quoteDepth === false) {
        result.push(text.slice(lastIndex, index));
        lastIndex = index + 1;
      }
    }
    result.push(text.slice(lastIndex));
    return result;
  }

  /**
   * @param {string} command
   * @param {string | undefined} pipe
   */
  function parseCommand(command, pipe) {
    command = String(command == null ? '' : command);
    if (command.startsWith('/')) command = command.slice(1);
    var sliced = command.split(' ').filter(function (value) {
        return value !== '';
      }),
      commandName = sliced[0],
      argArray = [],
      /** @type {Record<string, string | undefined>} */
      namedArg = {};
    for (var index = 1; index < sliced.length; index++) {
      if (sliced[index].includes('=')) {
        var pair = sliced[index].split('=');
        namedArg[pair[0]] = pair[1];
      } else argArray.push(sliced[index]);
    }
    var arg = argArray.join(' ').replace('{{pipe}}', String(pipe)).replace('{{slot}}', String(pipe));
    return { commandName: commandName, arg: arg, namedArg: namedArg };
  }

  /**
   * @param {RisuCommandState} state
   * @param {RisuCommandHostResult | null | undefined} result
   */
  function applyHostMessages(state, result) {
    if (!result || typeof result !== 'object') return;
    if (Array.isArray(result.messages)) setMessages(state, result.messages);
    else if (result.chat && Array.isArray(result.chat.message)) setMessages(state, result.chat.message);
    if (result.sendAIprompt === true) state.sendAIprompt = true;
    if (result.stopSending === true) state.stopSending = true;
  }

  /**
   * @param {string} source
   * @param {string | undefined} pipe
   * @param {RisuCommandState} state
   * @returns {Promise<string | false | undefined>}  False for an unknown command.
   */
  async function processCommand(source, pipe, state) {
    assertLive(state);
    var parsed = parseCommand(source, pipe),
      commandName = parsed.commandName,
      /** @type {string | undefined} */
      arg = parsed.arg,
      namedArg = parsed.namedArg;
    if (!arg) arg = pipe;
    arg = await render(state, arg == null ? '' : arg);
    for (var key of Object.keys(namedArg)) namedArg[key] = await render(state, namedArg[key]);

    switch (commandName) {
      case 'input':
        return String((await host(state, 'alertInput', commandName)(arg, { command: commandName })) ?? '');
      case 'echo':
      case 'popup':
        await host(state, 'alert', commandName)(arg, { command: commandName });
        return pipe;
      case 'pass':
        return arg;
      case 'buttons':
        if (namedArg.labels) {
          try {
            var labels = JSON.parse(namedArg.labels);
            if (Array.isArray(labels))
              return String(
                (await host(state, 'alertSelect', commandName)(labels, '', { command: commandName })) ?? ''
              );
          } catch {
            // Bad labels or a failed dialog leave the pipe unchanged.
          }
        }
        return pipe;
      case 'setinput':
        await host(state, 'setInput', commandName)(arg, { command: commandName });
        return pipe;
      case 'speak':
        await host(state, 'speak', commandName)(arg);
        return pipe;
      case 'send': {
        var sendRows = messages(state);
        sendRows.push({ role: 'user', data: arg });
        setMessages(state, sendRows);
        return pipe;
      }
      case 'sendas': {
        var sendAsRows = messages(state);
        sendAsRows.push({ role: 'char', data: arg });
        setMessages(state, sendAsRows);
        return pipe;
      }
      case 'comment': {
        var commentRows = messages(state);
        if (!commentRows.length)
          fail('RISU_COMMAND_INVALID_STATE', 'Risu /comment requires an existing message', { command: commandName });
        commentRows[commentRows.length - 1].data =
          String(commentRows[commentRows.length - 1].data || '') + '<Comment>\n' + arg + '\n</Comment>';
        setMessages(state, commentRows);
        return pipe;
      }
      case 'cut': {
        var cutRows = messages(state);
        if (arg.includes('-')) {
          var range = arg.split('-');
          setMessages(state, cutRows.slice(parseInt(range[0]), parseInt(range[1])));
        } else if (!isNaN(parseInt(arg))) {
          // v2026.10.211 assigns splice's removed row back to the chat.
          setMessages(state, cutRows.splice(parseInt(arg), 1));
        } else {
          setMessages(
            state,
            cutRows.filter(function (message) {
              return message.chatId !== arg;
            })
          );
        }
        return pipe;
      }
      case 'del': {
        var size = parseInt(arg);
        if (!isNaN(size)) {
          var deleteRows = messages(state);
          // v2026.10.211 keeps the last `size` rows despite the command's label.
          setMessages(state, deleteRows.slice(deleteRows.length - size));
        }
        return pipe;
      }
      case 'len':
        try {
          var value = JSON.parse(arg);
          if (Array.isArray(value)) return value.length.toString();
        } catch {
          // Not JSON: keep the fallback value.
        }
        return pipe;
      case 'multisend': {
        var values = String(arg).split('|||'),
          clearMode = false;
        if (values[0] && values[0].trim() === 'clear') {
          clearMode = true;
          values.shift();
        }
        var sendAIprompt = host(state, 'sendAIprompt', commandName);
        for (var multiIndex = 0; multiIndex < values.length; multiIndex++) {
          assertLive(state);
          if (clearMode) setMessages(state, []);
          var multiRows = messages(state);
          multiRows.push({ role: 'user', data: values[multiIndex] });
          setMessages(state, multiRows);
          var sendResult = await sendAIprompt(values[multiIndex], {
            command: commandName,
            index: multiIndex,
            clear: clearMode,
            messages: messages(state),
          });
          applyHostMessages(state, sendResult);
          if ((multiIndex + 1) % state.yieldEvery === 0) await yieldControl(state);
        }
        return '';
      }
      case 'setvar':
        await host(state, 'setVar', commandName)(namedArg.key, arg);
        return '';
      case 'addvar': {
        var getVar = host(state, 'getVar', commandName),
          setVar = host(state, 'setVar', commandName),
          current = await getVar(namedArg.key);
        await setVar(namedArg.key, (Number(current) + Number(arg)).toString());
        return '';
      }
      case 'getvar':
        return String((await host(state, 'getVar', commandName)(namedArg.key)) ?? 'null');
      case 'test_lorebook':
        var testLorebook = host(state, 'testLorebook', commandName),
          loreResult = await testLorebook({ command: commandName, signal: state.signal });
        if (!loreResult || !Array.isArray(loreResult.actives))
          fail('RISU_COMMAND_LOREBOOK_RESULT', 'Risu /test_lorebook host returned an invalid result', {
            command: commandName,
          });
        if (typeof state.context.alert === 'function')
          await state.context.alert(
            loreResult.actives
              .map(function (entry) {
                return String((entry && entry.prompt) || '');
              })
              .join('§'),
            { command: commandName }
          );
        return JSON.stringify(loreResult);
      case 'trigger': {
        var triggerResult = await host(
          state,
          'runTrigger',
          commandName
        )(arg, {
          command: commandName,
          signal: state.signal,
        });
        applyHostMessages(state, triggerResult);
        // The fixed upstream command returns no pipe value for /trigger.
        return undefined;
      }
      case '?':
        await host(state, 'alert', commandName)(HELP, { command: commandName, markdown: true });
        return 'help';
      default:
        return false;
    }
  }

  /** @type {RisuCommandApi['run']} */
  async function run(text, context) {
    context = context || {};
    var state = {
        context: context,
        signal: context.signal,
        yieldEvery: Math.max(1, Number(context.yieldEvery) || 16),
        sendAIprompt: false,
        stopSending: false,
      },
      commands = splitCommands(text),
      /** @type {string | false | undefined} */
      pipe = '',
      ok = true;
    for (var index = 0; index < commands.length; index++) {
      assertLive(state);
      var result = await processCommand(commands[index].trim(), pipe, state);
      if (result === false) {
        pipe = false;
        ok = false;
        break;
      }
      pipe = result;
      if ((index + 1) % state.yieldEvery === 0) await yieldControl(state);
    }
    return {
      ok: ok,
      pipe: pipe,
      messages: messages(state),
      sendAIprompt: state.sendAIprompt,
      stopSending: state.stopSending,
    };
  }

  var HELP = [
    '/input, /echo, /popup, /pass, /buttons labels=[JSON], /setinput',
    '/send, /sendas, /comment, /cut, /del, /len',
    '/multisend, /setvar key=NAME, /addvar key=NAME, /getvar key=NAME, /trigger, /?',
    '/speak uses the host voice; /test_lorebook reports the active Risu lorebook result.',
  ].join('\n');

  return Object.freeze({
    run: run,
    CommandError: CommandError,
    capabilities: Object.freeze({
      source: 'RisuAI v2026.10.211 src/ts/process/command.ts',
      commands: Object.freeze([
        'input',
        'echo',
        'popup',
        'pass',
        'buttons',
        'setinput',
        'speak',
        'send',
        'sendas',
        'comment',
        'cut',
        'del',
        'len',
        'multisend',
        'setvar',
        'addvar',
        'getvar',
        'test_lorebook',
        'trigger',
        '?',
      ]),
      unsupported: Object.freeze([]),
      deferred: Object.freeze([]),
      context: Object.freeze({
        messages: 'messages or getMessages()+setMessages()',
        variables: 'getVar(name), setVar(name,value)',
        ui: 'alert(value), alertInput(value), alertSelect(values,title), setInput(value)',
        actions: 'runTrigger(name,meta), sendAIprompt(value,meta); returned state flags are merged',
        optional: 'render(value), diagnostic(error), assertLive(), signal, yieldControl()',
      }),
      result: 'Promise<{ok,pipe,messages,sendAIprompt,stopSending}>',
      defaults: Object.freeze({ yieldEvery: 16 }),
    }),
  });
});
