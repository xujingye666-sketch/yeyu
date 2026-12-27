/* global module */
// The guarded CommonJS export is used by Node tests.
/**
 * Fields of a stored regex script (upstream customscript) this file reads; the others are kept.
 * @typedef {Object} RisuRegexScriptFields
 * @property {string} [comment]
 * @property {string} [in]
 * @property {string} [out]
 * @property {string} [type]  The mode the script runs in.
 * @property {boolean} [ableFlag]  Whether `flag` applies.
 * @property {string} [flag]  RegExp flags, possibly with `<…>` meta actions.
 */
/**
 * A regex script as a card or module stores it.
 * @typedef {OpenRecord & RisuRegexScriptFields} RisuRegexScript
 */
/**
 * @typedef {Object} RisuRegexParsedScript
 * @property {RisuRegexScript | null | undefined} script  Without its meta actions.
 * @property {number} order
 * @property {string[]} actions  Meta actions such as `cbs`, `inject` or `move_top`.
 * @property {number} sourceIndex  Position in the scripts given to run.
 */
/** @typedef {'input' | 'pattern' | 'replacement'} RisuRegexRenderPhase */
/**
 * @typedef {Object} RisuRegexRenderInfo
 * @property {string} mode
 * @property {RisuRegexRenderPhase} phase
 * @property {number} scriptIndex  -1 for the initial input.
 */
/**
 * @typedef {Object} RisuRegexPreviousRequest
 * @property {number} chatIndex
 * @property {string} mode
 * @property {number} scriptIndex
 */
/**
 * @typedef {Object} RisuRegexContext
 * @property {number} [maxScripts]
 * @property {(text: string, info: RisuRegexRenderInfo) => unknown} [render]  CBS renderer.
 * @property {(row: RisuRegexDiagnostic) => void} [onDiagnostic]
 * @property {(effect: RisuRegexEffect) => void} [onEffect]
 * @property {() => boolean} [shouldStop]
 * @property {Array<[string, string]>} [emotions]  Name and asset of each emotion image.
 * @property {number} [chatIndex]  Of the message being processed; -1 or absent when it has none.
 * @property {(request: RisuRegexPreviousRequest) => unknown} [getPreviousSameRole]
 * @property {unknown} [previousSameRole]  Used when getPreviousSameRole is absent.
 */
/**
 * @typedef {Object} RisuRegexDiagnostic
 * @property {'error' | 'warning'} level
 * @property {string} code
 * @property {string} message
 * @property {number} [scriptIndex]
 * @property {string} [comment]
 * @property {Record<string, string | number>} [detail]
 */
/**
 * @typedef {Object} RisuRegexEmotionEffect
 * @property {'emotion'} type
 * @property {string} name
 * @property {string} [asset]  Only when the context lists emotions.
 * @property {number} scriptIndex
 */
/**
 * @typedef {Object} RisuRegexInjectEffect
 * @property {'inject'} type
 * @property {number} chatIndex
 * @property {string} data
 * @property {number} scriptIndex
 */
/** @typedef {RisuRegexEmotionEffect | RisuRegexInjectEffect} RisuRegexEffect */
/**
 * @typedef {Object} RisuRegexResult
 * @property {string} data
 * @property {RisuRegexEffect[]} effects
 * @property {RisuRegexDiagnostic[]} diagnostics
 * @property {boolean} stopped
 */
/**
 * @typedef {Object} RisuRegexApi
 * @property {(data: unknown, scripts: Array<RisuRegexScript | null | undefined>, mode: string, context?: RisuRegexContext) => RisuRegexResult} run
 * @property {string[]} modes
 * @property {(script: RisuRegexScript | null | undefined, output?: string | null, actions?: string[]) => string} normalizeFlags
 */
/**
 * One run call in progress: its context and mode, the text so far and what it reported. The reporters
 * re-read the context's callbacks at every use and call them as methods of the context.
 * @typedef {Object} RisuRegexPass
 * @property {RisuRegexContext} context
 * @property {string} mode
 * @property {string} value
 * @property {RisuRegexEffect[]} effects
 * @property {RisuRegexDiagnostic[]} diagnostics
 * @property {(code: string, text: string, parsed?: RisuRegexParsedScript | null,
 *   level?: RisuRegexDiagnostic['level'], detail?: RisuRegexDiagnostic['detail']) => RisuRegexDiagnostic} diagnostic
 * @property {(effect: RisuRegexEffect, parsed: RisuRegexParsedScript) => void} emit
 * @property {(text: string, parsed: RisuRegexParsedScript | null, phase: RisuRegexRenderPhase) => string} render
 */
/**
 * A script of the run's mode ready to apply: its replacement and flags as normalized, and its one RegExp.
 * @typedef {Object} RisuRegexCompiledScript
 * @property {RisuRegexParsedScript} parsed
 * @property {RisuRegexScript} script
 * @property {string} output
 * @property {string} flags
 * @property {RegExp} regex
 */
/** @param {typeof globalThis} g */
function installYeyuRisuRegex(g) {
  'use strict';

  // RisuAI process/scripts.ts semantics. The caller owns CBS,
  // message persistence, emotion state and worker lifecycle.
  var MODES = Object.freeze(['editinput', 'editoutput', 'editprocess', 'editdisplay']);
  var META_RE = /<(.+?)>/g;
  var DATA_RE = /{{data}}/g;
  var CBS_PASSES = 5;

  /**
   * @param {unknown} value
   * @param {string} key
   */
  function own(value, key) {
    return !!value && Object.prototype.hasOwnProperty.call(value, key);
  }

  /** @param {unknown} error */
  function messageOf(error) {
    return error && /** @type {Partial<Error>} */ (error).message
      ? String(/** @type {Partial<Error>} */ (error).message)
      : String(error);
  }

  /**
   * @param {RisuRegexScript} script
   * @returns {RisuRegexScript}
   */
  function copyScript(script) {
    /** @type {RisuRegexScript} */
    var clone = {};
    if (!script || typeof script !== 'object') return clone;
    Object.keys(script).forEach(function (key) {
      clone[key] = script[key];
    });
    return clone;
  }

  /**
   * @param {Array<RisuRegexScript | null | undefined>} scripts
   * @returns {RisuRegexParsedScript[]}
   */
  function parseScripts(scripts) {
    /** @type {RisuRegexParsedScript[]} */
    var parsed = [];
    var orderChanged = false;
    for (var i = 0; i < scripts.length; i++) {
      var original = scripts[i];
      var script = original;
      var order = 0;
      /** @type {string[]} */
      var actions = [];
      if (original && original.ableFlag && typeof original.flag === 'string' && original.flag.indexOf('<') !== -1) {
        script = copyScript(original);
        script.flag = original.flag.replace(
          META_RE,
          /** @param {string} _ @param {string} body */ function (_, body) {
            body
              .split(',')
              .map(function (value) {
                return value.trim();
              })
              .forEach(function (action) {
                if (action.indexOf('order ') === 0) {
                  order = parseInt(action.substring(6), 10);
                  orderChanged = true;
                } else {
                  actions.push(action);
                }
              });
            return '';
          }
        );
      }
      parsed.push({ script: script, order: order, actions: actions, sourceIndex: i });
    }
    if (orderChanged) {
      parsed.sort(function (a, b) {
        return b.order - a.order;
      });
    }
    return parsed;
  }

  // Exported: a host deciding which hits this pass will replace has to build its regex with exactly
  // these flags, or it reads a different set of matches than the display actually rewrites.
  /** @type {RisuRegexApi['normalizeFlags']} */
  function normalizeFlags(script, output, actions) {
    script = script || {};
    output = String(output == null ? '' : output);
    actions = Array.isArray(actions) ? actions : [];
    var flag = script.ableFlag ? script.flag || 'g' : 'g';
    if (
      output.indexOf('@@move_top') === 0 ||
      output.indexOf('@@move_bottom') === 0 ||
      actions.indexOf('move_top') !== -1 ||
      actions.indexOf('move_bottom') !== -1
    ) {
      flag = flag.replace('g', '');
    }
    flag = String(flag)
      .trim()
      .replace(/[^dgimsuvy]/g, '')
      .split('')
      .filter(function (value, index, all) {
        return all.indexOf(value) === index;
      })
      .join('');
    return flag || 'u';
  }

  /**
   * @param {string} output
   * @param {RegExpMatchArray} match
   */
  function moveReplacement(output, match) {
    var matchedText = match[0];
    return output
      .replace('@@move_top ', '')
      .replace('@@move_bottom ', '')
      .replace(/(?<!\$)\$[0-9]+/g, function (value) {
        var index = parseInt(value.substring(1), 10);
        return index < match.length ? match[index] : value;
      })
      .replace(/\$&/g, matchedText)
      .replace(/(?<!\$)\$<([^>]+)>/g, function (value) {
        // This numeric lookup intentionally follows the fixed upstream source.
        var groupName = parseInt(value.substring(2, value.length - 1), 10);
        return match.groups && match.groups[groupName] ? match.groups[groupName] : value;
      });
  }

  // A run keeps its context, the text so far and what it reported in one pass record; each script of the
  // run's mode is compiled once and its single RegExp serves every step, since test() moves lastIndex.
  /** @type {RisuRegexApi['run']} */
  var run = (function () {
    /**
     * @param {RisuRegexContext} context
     * @param {string} mode
     * @param {string} value
     * @returns {RisuRegexPass}
     */
    function openPass(context, mode, value) {
      /** @type {RisuRegexPass} */
      var pass = {
        context: context,
        mode: mode,
        value: value,
        effects: [],
        diagnostics: [],
        diagnostic: diagnostic,
        emit: emit,
        render: render,
      };

      /** @type {RisuRegexPass['diagnostic']} */
      function diagnostic(code, text, parsed, level, detail) {
        /** @type {RisuRegexDiagnostic} */
        var row = {
          level: level || 'error',
          code: code,
          message: String(text),
        };
        if (parsed) {
          row.scriptIndex = parsed.sourceIndex;
          if (parsed.script && parsed.script.comment !== undefined) row.comment = String(parsed.script.comment);
        }
        if (detail !== undefined) row.detail = detail;
        pass.diagnostics.push(row);
        if (typeof context.onDiagnostic === 'function') {
          try {
            context.onDiagnostic(row);
          } catch {
            // A listener failure must not interrupt the caller.
          }
        }
        return row;
      }

      // Callers build the effect without `scriptIndex`; this sets it before anyone sees the effect.
      /** @type {RisuRegexPass['emit']} */
      function emit(effect, parsed) {
        effect.scriptIndex = parsed.sourceIndex;
        pass.effects.push(effect);
        if (typeof context.onEffect === 'function') context.onEffect(effect);
      }

      /** @type {RisuRegexPass['render']} */
      function render(text, parsed, phase) {
        if (typeof context.render === 'function') {
          return String(
            context.render(String(text), {
              mode: mode,
              phase: phase,
              scriptIndex: parsed ? parsed.sourceIndex : -1,
            })
          );
        }
        // Same CBS syntax test as YeyuRisuCBS.hasMacros: "{{" or an upstream <user>/<char>/<bot> tag.
        if (/{{|<(?:user|char|bot)>/i.test(String(text))) {
          diagnostic('RENDER_UNAVAILABLE', 'Risu CBS renderer is required for this text', parsed, 'warning', {
            phase: phase,
          });
        }
        return String(text);
      }

      return pass;
    }

    /**
     * @param {RisuRegexPass} pass
     * @param {boolean} stopped
     * @returns {RisuRegexResult}
     */
    function finish(pass, stopped) {
      return { data: pass.value, effects: pass.effects, diagnostics: pass.diagnostics, stopped: stopped };
    }

    /**
     * @param {RisuRegexPass} pass
     * @param {RisuRegexParsedScript} parsed
     * @param {RisuRegexScript} script  parsed.script, which the caller checked is set.
     * @returns {RisuRegexCompiledScript}
     */
    function compile(pass, parsed, script) {
      var output = String(script.out).replaceAll('$n', '\n').replace(DATA_RE, '$&');
      if (output.endsWith('>') && parsed.actions.indexOf('no_end_nl') === -1) output += '\n';
      var flags = normalizeFlags(script, output, parsed.actions);
      var input = String(script.in);
      if (parsed.actions.indexOf('cbs') !== -1) input = pass.render(input, parsed, 'pattern');
      return { parsed: parsed, script: script, output: output, flags: flags, regex: new RegExp(input, flags) };
    }

    /**
     * Whether the script asks for `name` by its replacement's `@@name` prefix or a `<name>` flag action.
     * @param {RisuRegexCompiledScript} compiled
     * @param {string} name
     */
    function asks(compiled, name) {
      return compiled.output.indexOf('@@' + name) === 0 || compiled.parsed.actions.indexOf(name) !== -1;
    }

    /**
     * Upstream checks both prefixes before either flag action.
     * @param {RisuRegexCompiledScript} compiled
     */
    function asksToMove(compiled) {
      return (
        compiled.output.indexOf('@@move_top') === 0 ||
        compiled.output.indexOf('@@move_bottom') === 0 ||
        compiled.parsed.actions.indexOf('move_top') !== -1 ||
        compiled.parsed.actions.indexOf('move_bottom') !== -1
      );
    }

    /** @param {RisuRegexContext} context */
    function hasChatIndex(context) {
      return Number.isInteger(context.chatIndex) && context.chatIndex !== -1;
    }

    /**
     * Evaluates `text` into the pass. A macro may give another one, so it goes on until nothing changes or, as
     * upstream, for five passes.
     * @param {RisuRegexPass} pass
     * @param {string} text
     * @param {RisuRegexParsedScript | null} parsed  The script that left the text; null for the text a pass starts from.
     */
    function settle(pass, text, parsed) {
      for (var left = CBS_PASSES; left > 0; left--) {
        var before = text;
        text = pass.render(text, parsed, parsed ? 'replacement' : 'input');
        if (text === before || !/[{<]/.test(text)) break;
      }
      pass.value = text;
    }

    /**
     * A script that changed nothing leaves the text as it is, macros it holds included.
     * @param {RisuRegexPass} pass
     * @param {RisuRegexCompiledScript} compiled
     * @param {string} text
     */
    function change(pass, compiled, text) {
      if (text !== pass.value) settle(pass, text, compiled.parsed);
    }

    /**
     * @param {RisuRegexPass} pass
     * @param {RisuRegexCompiledScript} compiled
     */
    function emitEmotion(pass, compiled) {
      var context = pass.context;
      var emotionName = String(compiled.script.out).substring(6).trim();
      var effect = /** @type {RisuRegexEmotionEffect} */ ({ type: 'emotion', name: emotionName }); // emit adds scriptIndex.
      if (Array.isArray(context.emotions)) {
        var emotion = context.emotions.find(function (row) {
          return Array.isArray(row) && row[0] === emotionName;
        });
        if (!emotion) return;
        effect.asset = emotion[1];
      }
      pass.emit(effect, compiled.parsed);
    }

    /**
     * Hands the text to the host for its message, then removes the matches.
     * @param {RisuRegexPass} pass
     * @param {RisuRegexCompiledScript} compiled
     */
    function inject(pass, compiled) {
      // emit adds scriptIndex; the caller checked hasChatIndex.
      pass.emit(
        /** @type {RisuRegexInjectEffect} */ ({
          type: 'inject',
          chatIndex: /** @type {number} */ (pass.context.chatIndex),
          data: pass.value,
        }),
        compiled.parsed
      );
      change(pass, compiled, pass.value.replace(compiled.regex, ''));
    }

    /**
     * @param {RisuRegexPass} pass
     * @param {RisuRegexCompiledScript} compiled
     */
    function move(pass, compiled) {
      var regex = compiled.regex;
      var matches =
        compiled.flags.indexOf('g') !== -1 ? Array.from(pass.value.matchAll(regex)) : [pass.value.match(regex)];
      var value = pass.value.replace(regex, '');
      for (var m = 0; m < matches.length; m++) {
        var match = matches[m];
        if (!match) continue;
        var moved = moveReplacement(compiled.output, match);
        value = asks(compiled, 'move_top') ? moved + '\n' + value : value + '\n' + moved;
      }
      change(pass, compiled, value);
    }

    /**
     * Copies the match in the previous message of the same role to where the replacement says.
     * @param {RisuRegexPass} pass
     * @param {RisuRegexCompiledScript} compiled
     */
    function repeatBack(pass, compiled) {
      var context = pass.context;
      var previous;
      if (typeof context.getPreviousSameRole === 'function') {
        previous = context.getPreviousSameRole({
          chatIndex: /** @type {number} */ (context.chatIndex), // The caller checked hasChatIndex.
          mode: pass.mode,
          scriptIndex: compiled.parsed.sourceIndex,
        });
      } else if (own(context, 'previousSameRole')) {
        previous = context.previousSameRole;
      } else {
        pass.diagnostic(
          'PREVIOUS_MESSAGE_UNAVAILABLE',
          'repeat_back requires the previous message from the host',
          compiled.parsed,
          'warning'
        );
        return;
      }
      var repeated = String(previous === undefined || previous === null ? '' : previous).match(compiled.regex);
      if (!repeated) throw new Error('repeat_back pattern did not match the previous message');
      var placement = compiled.output.split(' ', 2)[1];
      var value = pass.value;
      if (placement && !repeated[0]) return;
      if (!placement || placement === 'end') value += repeated[0];
      else if (placement === 'start') value = repeated[0] + value;
      else if (placement === 'end_nl') value += '\n' + repeated[0];
      else if (placement === 'start_nl') value = repeated[0] + '\n' + value;
      change(pass, compiled, value);
    }

    /**
     * A plain script replaces and renders. A special one (an `@@` replacement or any flag action) acts
     * only when its pattern matches, except repeat_back, which acts only when it does not.
     * @param {RisuRegexPass} pass
     * @param {RisuRegexCompiledScript} compiled
     */
    function applyScript(pass, compiled) {
      if (!(compiled.output.indexOf('@@') === 0 || compiled.parsed.actions.length > 0)) {
        change(pass, compiled, pass.value.replace(compiled.regex, compiled.output));
      } else if (!compiled.regex.test(pass.value)) {
        if (asks(compiled, 'repeat_back') && hasChatIndex(pass.context)) repeatBack(pass, compiled);
      } else if (compiled.output.indexOf('@@emo ') === 0) {
        emitEmotion(pass, compiled);
      } else if (asks(compiled, 'inject') && hasChatIndex(pass.context)) {
        inject(pass, compiled);
      } else if (asksToMove(compiled)) {
        move(pass, compiled);
      } else {
        change(pass, compiled, pass.value.replace(compiled.regex, compiled.output));
      }
    }

    /**
     * Runs the scripts of the pass's mode in order until one asks to stop or the limit is reached.
     * @param {RisuRegexPass} pass
     * @param {RisuRegexParsedScript[]} parsedScripts
     * @param {number} maxScripts
     * @returns {boolean}  Whether the run stopped early.
     */
    function runScripts(pass, parsedScripts, maxScripts) {
      var context = pass.context;
      var executed = 0;
      for (var p = 0; p < parsedScripts.length; p++) {
        var parsed = parsedScripts[p];
        var script = parsed.script;
        if (!script || script.type !== pass.mode || script.in === '') continue;
        if (typeof context.shouldStop === 'function' && context.shouldStop()) {
          pass.diagnostic('STOP_REQUESTED', 'Risu regex execution was stopped', parsed, 'warning');
          return true;
        }
        executed++;
        if (executed > maxScripts) {
          pass.diagnostic('SCRIPT_LIMIT', 'Risu regex script limit reached', parsed, 'error', {
            maxScripts: maxScripts,
          });
          return true;
        }
        try {
          applyScript(pass, compile(pass, parsed, script));
        } catch (error) {
          pass.diagnostic('SCRIPT_ERROR', messageOf(error), parsed, 'error', {
            name:
              error && /** @type {Partial<Error>} */ (error).name
                ? String(/** @type {Partial<Error>} */ (error).name)
                : 'Error',
          });
        }
      }
      return false;
    }

    return function run(data, scripts, mode, context) {
      context = context || {};
      var pass = openPass(context, mode, String(data === undefined || data === null ? '' : data));
      var maxScripts = Math.max(1, Number(context.maxScripts) || 10000);
      if (MODES.indexOf(mode) === -1) {
        pass.diagnostic('INVALID_MODE', 'Unsupported Risu regex mode: ' + String(mode));
        return finish(pass, true);
      }
      if (!Array.isArray(scripts)) {
        pass.diagnostic('INVALID_SCRIPTS', 'Risu regex scripts must be an array');
        return finish(pass, true);
      }
      try {
        settle(pass, pass.value, null);
      } catch (error) {
        pass.diagnostic('INITIAL_RENDER_ERROR', messageOf(error), null, 'error');
        return finish(pass, true);
      }
      return finish(pass, runScripts(pass, parseScripts(scripts), maxScripts));
    };
  })();

  var api = Object.freeze({
    run: run,
    modes: MODES.slice(),
    normalizeFlags: normalizeFlags,
  });
  g.YeyuRisuRegex = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}

installYeyuRisuRegex(typeof window !== 'undefined' ? window : globalThis);
(typeof window !== 'undefined' ? window : globalThis).YeyuRisuRegexInstaller = installYeyuRisuRegex;
