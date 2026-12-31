// Risu execution owns its transactions; ST script hosts are not involved.
var _risuExecutions = new Set(),
  _risuDisplayCache = new WeakMap(),
  _risuDisplayErrors = new WeakMap(),
  _risuDisplayRandomChoices = new WeakMap(),
  _risuCBSDisplayCache = new WeakMap(),
  _risuDisplaySources = new WeakMap(),
  _risuDisplayClockReads = new WeakSet(),
  _risuDisplayClockEpoch = 0,
  _risuCBSDisplayBatches = new WeakMap(),
  _risuLooseDisplayMessages = new WeakMap(),
  _risuDisplayRenderEnvironment = null,
  _risuDisplayBatches = new WeakMap(),
  _risuDisplayWork = new WeakMap(),
  _risuDisplayWrites = new WeakMap(),
  _risuDisplayPreviews = new WeakMap(),
  _risuStreamDisplay = null,
  _risuStreamPreviews = new WeakMap(),
  _risuExecutionQueues = new Map(),
  _risuLuaSessions = new Map(),
  _risuSessionEpochs = new WeakMap(),
  _risuCancelEpoch = 0;

function risuMessageText(message) {
  var raw = String((message && message.content) || ''),
    saved = message && message.risu;
  return saved && saved.source === raw && typeof saved.text === 'string' ? saved.text : raw;
}
function risuMessageTemplate(message) {
  var saved = message && message.risu;
  return saved && saved.source === String(message.content || '') && typeof saved.template === 'string'
    ? saved.template
    : risuMessageText(message);
}
function risuWriteMessageText(message, text, template, mutation) {
  text = String(text == null ? '' : text);
  var raw = String(message.content || '');
  template = template == null ? text : String(template);
  if (text === raw && template === raw) {
    if (message.risu) {
      if (mutation) mutation.capture(message.risu, ['source', 'text', 'template'], true);
      delete message.risu.source;
      delete message.risu.text;
      delete message.risu.template;
    }
  } else {
    message.risu = message.risu || {};
    if (mutation) mutation.capture(message.risu, ['source', 'text', 'template'], true);
    Object.assign(message.risu, { source: raw, text: text, template: template });
  }
}
function risuAbortError() {
  var error = new Error('已取消');
  error.name = 'AbortError';
  return error;
}
// Aborts `controller` as soon as any of the given signals aborts, at once for one that already has; empty entries
// are skipped. Returns the function that stops following them.
function risuFollowSignals(controller, signals) {
  var sources = signals.filter(Boolean),
    stop = function () {
      controller.abort();
    };
  sources.forEach(function (source) {
    if (source.aborted) stop();
    else source.addEventListener('abort', stop, { once: true });
  });
  return function () {
    sources.forEach(function (source) {
      source.removeEventListener('abort', stop);
    });
  };
}
function cancelRisuExecutions(session) {
  if (session) _risuSessionEpochs.set(session, (_risuSessionEpochs.get(session) || 0) + 1);
  else _risuCancelEpoch++;
  _risuExecutions.forEach(function (controller) {
    if (!session || controller.risuSession === session) controller.abort();
  });
}
function releaseRisuExecutionSession(session) {
  cancelRisuExecutions(session);
  _risuTriggerIds.delete(session);
  var owner = _risuLuaSessions.get(session);
  _risuLuaSessions.delete(session);
  if (owner) {
    owner.context = null;
    owner.runtime.dispose();
  }
}
function syncRisuExecutionSessions() {
  var char = getChar(),
    current = char && getActiveSession(char.id),
    generating = generationTarget ? generationSessionForTarget(generationTarget) : null,
    sessions = new Set(Array.from(_risuLuaSessions.keys()).concat(Array.from(_risuExecutionQueues.keys())));
  sessions.forEach(function (session) {
    var live = D.characters.some(function (entry) {
      var box = D.chats[entry.id];
      return box && box.sessions.includes(session);
    });
    if (!live || (session !== current && session !== generating)) releaseRisuExecutionSession(session);
  });
}
// Whether the chat on screen is this session of this card.
function risuChatShown(char, session) {
  return getChar() === char && getActiveSession(char.id) === session;
}
function risuScriptError(error) {
  if (error && error.name === 'AbortError') return;
  if (error && error.code === 'RISU_COMMAND_UNSUPPORTED_VOICE') return;
  if (error && error.code === 'RISU_TRIGGER_EFFECT_SKIPPED_MODE') return;
  if (error && ['WRITE_DISABLED', 'CBS_WRITE_DISABLED'].includes(error.code)) return;
  toast('Risu 脚本：' + String(error.message || error), 'err');
}
// Reports each error once: a script that fails on every message, or an effect tried more than once, says the
// same thing each time. `told` collects what was said.
function risuScriptErrors(errors, told) {
  errors.forEach(function (error) {
    var text = String((error && error.message) || error);
    if (told.has(text)) return;
    told.add(text);
    risuScriptError(error);
  });
}
// A display runs again on every change of the chat, so what it reported stays reported until its cached
// displays are dropped.
function risuDisplayErrorsTold(session) {
  var told = _risuDisplayErrors.get(session);
  if (!told) _risuDisplayErrors.set(session, (told = new Set()));
  return told;
}
function risuOfficialMessages(session) {
  return (session.msgs || []).filter(function (message) {
    return !message.opening;
  });
}
function risuChatIndex(session, message) {
  var messages = risuOfficialMessages(session),
    index = messages.indexOf(message);
  if (index < 0 && message && Number(message.seq) > 0)
    index = messages.findIndex(function (row) {
      return row.seq === message.seq;
    });
  return index;
}
function risuSnapshotCBS(char, session, state, options) {
  var context = createRisuCBSContext(char, session, Object.assign({}, options, { state: state })),
    snapshot = {};
  Object.keys(context).forEach(function (key) {
    if (typeof context[key] !== 'function') snapshot[key] = context[key];
  });
  // Functions cannot cross the Worker boundary. Each snapshot starts an independent deterministic
  // stream from the owning round, shared by CBS, regex replacement and lorebook probability.
  snapshot.randomSeed =
    Math.floor((typeof state.random === 'function' ? state.random() : Math.random()) * 4294967296) >>> 0;
  snapshot.chatVariables = Object.assign({}, risuDefaultVariables(char));
  Object.keys(state.vars).forEach(function (key) {
    snapshot.chatVariables[key.slice(1)] = state.vars[key];
  });
  snapshot.globalVariables = Object.assign({}, state.globalVars);
  return snapshot;
}
function risuRefreshMacroMessages(context) {
  context.state.messages = context.messages.map(function (message) {
    return { role: message.role === 'char' ? 'assistant' : message.role, content: message.data, time: message.time };
  });
}
async function risuComputeInWorker(kind, input, char, session, options) {
  options = options || {};
  var state =
      options.state && options.state.ecosystem === 'risu'
        ? options.state
        : createRisuMacroState(char, session, { commit: false }),
    controller = new AbortController();
  controller.risuSession = session;
  _risuExecutions.add(controller);
  var unfollow = risuFollowSignals(controller, [options.signal]);
  try {
    var snapshot =
      kind === 'protect-translation' ? {} : risuSnapshotCBS(char, options.contextSession || session, state, options);
    snapshot.commandPlaceholders = !!(options.effect && /^(?:command|v2Command)$/.test(options.effect.type));
    if (Array.isArray(options.branchTrace)) snapshot.branchTrace = [];
    // Any other kind evaluates one CBS text.
    var method = new Map([
        ['lore', 'resolveLorebook'],
        ['protect-translation', 'protectTranslation'],
        ['visible-spans', 'visibleSpans'],
        ['cbs-batch', 'evaluateCBSBatch'],
      ]).get(kind),
      result = await (method
        ? YeyuRisuRegexRuntime[method](input, snapshot, { signal: controller.signal })
        : YeyuRisuRegexRuntime.evaluateCBS(String(input || ''), snapshot, { signal: controller.signal }));
    if (controller.signal.aborted) throw risuAbortError();
    for (var effect of result.effects) {
      if (effect.type !== 'setChatVariable') continue;
      state.vars['$' + effect.name] = effect.value;
      state.changedVars.add('$' + effect.name);
    }
    result.diagnostics.forEach(function (diagnostic) {
      state.diagnostics.push(diagnostic);
    });
    if (Array.isArray(options.branchTrace))
      (result.branchTrace || []).forEach(function (branch) {
        options.branchTrace.push(branch);
      });
    if (!options.state) result.diagnostics.forEach(risuScriptError);
    return result;
  } finally {
    _risuExecutions.delete(controller);
    unfollow();
  }
}
async function risuRenderCBSInWorker(text, char, session, options) {
  return (await risuComputeInWorker('cbs', text, char, session, options)).text;
}
async function risuRenderCBSBatchInWorker(texts, char, session, options) {
  return (await risuComputeInWorker('cbs-batch', texts, char, session, options)).text;
}
// Display work shares the session queue with every other transaction. A write goes ahead of display
// work that is still waiting there: a send must not wait behind a display pass that its own renders will
// ask for again. Display work already running finishes first, as its place in the queue says, and the
// messages of a pass the write overtook are evaluated again as soon as the write ends.
function risuQueueDisplayWork(session, work) {
  var queued = _risuDisplayWork.get(session);
  if (!queued) _risuDisplayWork.set(session, (queued = new Set()));
  queued.add(work);
}
function risuStartDisplayWork(session, work) {
  var queued = _risuDisplayWork.get(session);
  if (queued) queued.delete(work);
}
function risuYieldDisplayWork(session) {
  var queued = _risuDisplayWork.get(session),
    yielded = [];
  _risuDisplayBatches.delete(session);
  _risuDisplayWork.delete(session);
  if (queued)
    queued.forEach(function (work) {
      work.yielded = true;
      work.controller.abort();
      if (work.entries) yielded.push(work);
    });
  return yielded;
}
// The write may have rewritten or removed a message of the overtaken pass. Such a message is not
// evaluated with the input it had before: its entry is dropped from the queue, and the render that follows
// the write asks for it again with what it now holds.
function risuRequeueDisplayWork(session, yielded) {
  yielded.forEach(function (batch) {
    var state = risuDisplayScriptState(batch.char, session);
    batch.entries.forEach(function (entry) {
      if (!risuDisplayEntryCurrent(entry)) return;
      var message = entry.message;
      if (session.msgs.indexOf(message) < 0 || risuDisplaySourceKey(entry.raw, message) !== entry.source) {
        entry.state = null;
        return;
      }
      entry.state = state;
      entry.options.chatIndex = risuChatIndex(session, message);
      risuQueueDisplayEntry(batch.char, session, entry);
    });
  });
}
// A stop or a session release ended the write instead: nothing restarts on its behalf, so the overtaken
// entries are dropped and the next render asks for them again.
function risuDropDisplayWork(yielded) {
  yielded.forEach(function (batch) {
    batch.entries.forEach(function (entry) {
      if (risuDisplayEntryCurrent(entry)) entry.state = null;
    });
  });
}
async function risuWithExecution(char, session, options, action) {
  options = options || {};
  if (options.preview && options.promptPreview) return risuExecuteTransaction(char, session, options, action);
  var work = options.displayWork,
    yielded = options.readOnly ? [] : risuYieldDisplayWork(session),
    epoch = _risuSessionEpochs.get(session) || 0,
    cancelEpoch = _risuCancelEpoch,
    previous = _risuExecutionQueues.get(session) || Promise.resolve(),
    task = previous
      .catch(function () {})
      .then(function () {
        if (work) risuStartDisplayWork(session, work);
        if (epoch !== (_risuSessionEpochs.get(session) || 0) || cancelEpoch !== _risuCancelEpoch)
          throw risuAbortError();
        return risuExecuteTransaction(char, session, options, action);
      }),
    tail = task.catch(function () {});
  if (work) risuQueueDisplayWork(session, work);
  _risuExecutionQueues.set(session, tail);
  try {
    return await task;
  } finally {
    if (_risuExecutionQueues.get(session) === tail) _risuExecutionQueues.delete(session);
    syncRisuExecutionSessions();
    if (yielded.length) {
      if (epoch === (_risuSessionEpochs.get(session) || 0) && cancelEpoch === _risuCancelEpoch)
        risuRequeueDisplayWork(session, yielded);
      else risuDropDisplayWork(yielded);
    }
  }
}
// A Risu transaction: scripts run against copies of the conversation, the card and the persona, and only a writing
// transaction that ends normally lays what they changed onto the live data, under one journal and one save. The
// record `tx` holds the copies and everything the scripts stage until then.
var risuExecuteTransaction = (function () {
  // What a transaction works on. Everything else on the session belongs to others, who may change it meanwhile.
  function captureOwnedState(session) {
    return window.YeyuRepository.createValueSnapshot([session.msgs, session.risu || null]);
  }
  function ownedStateMatches(session, snapshot) {
    return window.YeyuRepository.matchesValueSnapshot([session.msgs, session.risu || null], snapshot);
  }
  function openTransaction(char, session, options, controller) {
    var previewState = options.previewState,
      sourceSession = previewState ? previewState.session : session,
      sourceCharacter = previewState ? previewState.character : char,
      sourceMessages = risuOfficialMessages(sourceSession),
      tx = {
        char: char,
        session: session,
        options: options,
        controller: controller,
        sourceSession: sourceSession,
        sourceMessages: sourceMessages,
        state: createRisuMacroState(sourceCharacter, sourceSession, { random: options.random }),
        messages: sourceMessages.map(function (message) {
          return {
            role: message.role === 'assistant' ? 'char' : message.role,
            data: options.readOnly ? risuMessageText(message) : risuMessageTemplate(message),
            _pendingEffectsFrom: message.pendingMacroEffects ? Number(message.pendingMacroEffects.from) || 0 : null,
            time: message.time,
            _seq: message.seq,
          };
        }),
        // Only a writing transaction replaces messages, so only it compares them. A
        // display that may write its own variables compares just the variables it would overwrite.
        sourceRevision: options.readOnly ? null : captureOwnedState(session),
        variableRevision:
          options.readOnly && options.displayVars && !options.preview
            ? window.YeyuRepository.createValueSnapshot(session.risu || null)
            : null,
        dirtyCharacter: new Set(),
        dirtyPersona: false,
        dirtyAuthorNote: false,
        authorNote: String((sourceSession.risu && sourceSession.risu.authorNote) || ''),
        refreshRequest: '',
        pendingInput: null,
        characterCopy: options.preview ? structuredClone(sourceCharacter) : Object.assign({}, sourceCharacter),
        persona: getActivePersona(char.id) || {},
        // 本事务里出的图：随提交写入 session.risu.inlays，撤销或预览时一并丢弃。
        stagedInlays: {},
        stagedViewScreenImage: null,
        onboardingDone: false,
      };
    tx.personaCopy = options.preview
      ? structuredClone((previewState && previewState.persona) || tx.persona)
      : Object.assign({}, tx.persona);
    tx.ownership = options.target || bindGenerationTargetOwnership({ charId: char.id, sessionId: session.id }, session);
    tx.state.personaOverride = tx.personaCopy;
    return tx;
  }
  function replaceFields(target, source) {
    Object.keys(target).forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(source, key)) delete target[key];
    });
    Object.assign(target, source);
  }
  function copyFields(source) {
    return Object.assign(Object.create(null), source);
  }
  // Everything scripts have staged so far; the function returned puts it back. Scripts replace the card's values
  // rather than edit them, so shallow copies hold them. They do edit messages in place, but only a writing
  // transaction keeps those.
  function checkpoint(tx, context) {
    var state = tx.state,
      records = [state.vars, state.globalVars, tx.characterCopy, tx.personaCopy, tx.stagedInlays].map(
        function (record) {
          return [record, copyFields(record)];
        }
      ),
      sets = [state.changedVars, state.changedGlobals, tx.dirtyCharacter].map(function (set) {
        return [set, Array.from(set)];
      }),
      fields = {
        dirtyPersona: tx.dirtyPersona,
        authorNote: tx.authorNote,
        dirtyAuthorNote: tx.dirtyAuthorNote,
        refreshRequest: tx.refreshRequest,
        pendingInput: tx.pendingInput,
        stagedViewScreenImage: tx.stagedViewScreenImage,
      },
      messages = context.messages,
      rows = tx.options.readOnly
        ? null
        : messages.map(function (row) {
            return [row, Object.assign(copyFields(row), row._history && { _history: Object.assign({}, row._history) })];
          }),
      diagnostics = state.diagnostics.length,
      emotions = (context.emotionEffects || []).length,
      restoreLore = context.lore.checkpoint();
    return function () {
      records.forEach(function (entry) {
        replaceFields(entry[0], entry[1]);
      });
      sets.forEach(function (entry) {
        entry[0].clear();
        entry[1].forEach(function (key) {
          entry[0].add(key);
        });
      });
      Object.assign(tx, fields);
      context.messages = messages;
      if (rows) {
        messages.length = 0;
        rows.forEach(function (entry) {
          replaceFields(entry[0], entry[1]);
          messages.push(entry[0]);
        });
      }
      state.diagnostics.length = diagnostics;
      if (context.emotionEffects) context.emotionEffects.length = emotions;
      restoreLore();
    };
  }
  // The host the scripts call. Its capability families follow, in the order they join it.
  function transactionContext(tx) {
    var char = tx.char,
      session = tx.session,
      options = tx.options,
      state = tx.state,
      controller = tx.controller,
      characterCopy = tx.characterCopy;
    function assertLive() {
      if (controller.signal.aborted) throw risuAbortError();
      var box = D.chats && D.chats[char.id];
      if (D.characters.indexOf(char) < 0 || !box || box.sessions.indexOf(session) < 0) throw risuAbortError();
      assertGenerationTargetOwnership(tx.ownership, session);
      if (!options.target && (D.currentCharId !== char.id || getActiveSession(char.id) !== session))
        throw risuAbortError();
    }
    function getVar(key) {
      key = String(key);
      var value = state.vars['$' + key],
        defaults = risuDefaultVariables(char);
      // Trigger resolves temporary variables before applying its final "null" sentinel.
      return value == null
        ? Object.prototype.hasOwnProperty.call(defaults, key)
          ? defaults[key]
          : undefined
        : String(value);
    }
    function setVar(key, value) {
      assertLive();
      if (options.readOnly && !options.displayVars) throw new Error('此脚本不能写入聊天变量');
      state.vars['$' + key] = String(value);
      state.changedVars.add('$' + key);
    }
    var context = {
      preview: options.preview === true,
      previewOptions: options,
      random: state.random,
      previewSkipped: function (label) {
        var marker = '[预览未执行：Risu ' + label + ']';
        if (options.previewNotes && !options.previewNotes.includes(marker)) options.previewNotes.push(marker);
        return marker;
      },
      signal: controller.signal,
      controller: controller,
      assertLive: assertLive,
      state: state,
      char: char,
      characterSnapshot: characterCopy,
      session: session,
      sessionSnapshot: tx.sourceSession,
      lowLevelAccess: risuCardSources(char).card.lowLevelAccess === true,
      messages: tx.messages,
      getMessages: function () {
        return context.messages;
      },
      setMessages: function (rows) {
        assertLive();
        context.messages = rows;
      },
      getVar: getVar,
      getGlobalVar: function (key) {
        return Object.prototype.hasOwnProperty.call(state.globalVars, key) ? String(state.globalVars[key]) : 'null';
      },
      setVar: setVar,
      checkpoint: function () {
        return checkpoint(tx, context);
      },
      // An error of a script's own is noted, and what called the script goes on without it. A stop, a displaced
      // conversation and a run ended for taking too long still end the transaction.
      scriptFailed: function (error) {
        assertLive();
        if (error && (error.name === 'AbortError' || /^RISU_(?:LUA|REGEX)_TIMEOUT$/.test(error.code))) throw error;
        context.diagnostic(error);
      },
      regexTest: function (input, pattern, flags) {
        return YeyuRisuRegexRuntime.test(input, pattern, flags, { signal: controller.signal });
      },
      regexMatch: function (input, pattern, flags) {
        return YeyuRisuRegexRuntime.match(input, pattern, flags, { signal: controller.signal });
      },
      regexSplit: function (input, pattern, flags) {
        return YeyuRisuRegexRuntime.primitive({
          operation: 'split',
          input: input,
          pattern: pattern,
          flags: flags,
          signal: controller.signal,
        });
      },
      regexReplace: function (input, pattern, flags, specification) {
        return YeyuRisuRegexRuntime.replace(input, pattern, flags, specification, { signal: controller.signal });
      },
      render: function (value, extra) {
        assertLive();
        risuRefreshMacroMessages(context);
        return risuRenderCBSInWorker(
          value,
          characterCopy,
          risuExecutionSessionView(context),
          Object.assign({ state: state, signal: controller.signal }, extra || {})
        );
      },
      firstMessage: char.first_mes || '',
      alternateGreetings: char.alternate_greetings || [],
      // The greeting this conversation opened with, which upstream takes for the message before the first.
      openingText: function () {
        return String(
          (context.greetingIndex < 0 ? context.firstMessage : context.alternateGreetings[context.greetingIndex]) || ''
        );
      },
      greetingIndex: sessionAlternateGreetingIndex(char, session),
    };
    return Object.assign(
      context,
      editorMethods(tx),
      dialogMethods(tx, context),
      requestMethods(tx, context),
      scriptMethods(tx, context)
    );
  }
  // The card, persona and note fields scripts edit, on the transaction's copies.
  function editorMethods(tx) {
    var characterCopy = tx.characterCopy;
    return {
      getCharacterDescription: function () {
        return characterCopy.description || '';
      },
      setCharacterDescription: function (value) {
        characterCopy.description = String(value);
        tx.dirtyCharacter.add('description');
      },
      getPersonaDescription: function () {
        return tx.personaCopy.desc || '';
      },
      setPersonaDescription: function (value) {
        tx.personaCopy.desc = String(value);
        tx.dirtyPersona = true;
      },
      getReplaceGlobalNote: function () {
        return characterCopy.post_history_instructions || '';
      },
      setReplaceGlobalNote: function (value) {
        characterCopy.post_history_instructions = String(value);
        tx.dirtyCharacter.add('post_history_instructions');
      },
      getAuthorNote: function () {
        return tx.authorNote;
      },
      setAuthorNote: function (value) {
        tx.authorNote = String(value);
        tx.dirtyAuthorNote = true;
      },
      patchCharacter: function (values) {
        Object.keys(values).forEach(function (key) {
          characterCopy[key] = values[key];
          tx.dirtyCharacter.add(key);
        });
      },
      completeOnboarding: function () {
        tx.onboardingDone = true;
      },
      requestRefresh: function (reloadDisplay) {
        tx.refreshRequest = reloadDisplay ? 'reload' : tx.refreshRequest || 'render';
      },
      diagnostic: function (error) {
        tx.state.diagnostics.push(error);
      },
    };
  }
  // Dialogs and requests to the chat around the conversation.
  function dialogMethods(tx, context) {
    var options = tx.options,
      assertLive = context.assertLive;
    return {
      alert: async function (value) {
        assertLive();
        if (options.preview) return context.previewSkipped('脚本弹窗');
        window.alert(String(value));
        assertLive();
      },
      alertInput: async function (value, defaultValue) {
        assertLive();
        if (options.preview) return context.previewSkipped('脚本输入弹窗');
        var answer = window.prompt(String(value), String(defaultValue ?? ''));
        assertLive();
        return answer == null ? '' : answer;
      },
      // Resolves to the option's index as text, as every upstream caller receives it; '' when dismissed.
      alertSelect: async function (values, title) {
        assertLive();
        if (options.preview) return context.previewSkipped('脚本选择弹窗');
        var answer = window.prompt(
          String(title || '') +
            '\n' +
            values
              .map(function (value, index) {
                return index + ': ' + value;
              })
              .join('\n')
        );
        assertLive();
        if (answer == null || answer === '') return '';
        if (/^\d+$/.test(answer) && Number(answer) < values.length) return String(Number(answer));
        if (values.includes(answer)) return String(values.indexOf(answer));
        throw new Error('请选择列表中的选项');
      },
      updateGUI: function () {
        assertLive();
        context.requestRefresh(true);
      },
      updateChatAt: function () {
        assertLive();
        context.requestRefresh(false);
      },
      setInput: function (value) {
        assertLive();
        tx.pendingInput = String(value);
      },
    };
  }
  // Model, speech and image requests. A preview sends none of them.
  function requestMethods(tx, context) {
    var char = tx.char,
      session = tx.session,
      options = tx.options,
      controller = tx.controller,
      assertLive = context.assertLive;
    async function runLLM(prompt, settings, signal) {
      assertLive();
      if (options.preview) return context.previewSkipped('脚本模型调用');
      settings = settings || {};
      var rows = Array.isArray(prompt) ? prompt : await risuParseChatML(prompt, context.render);
      var requestController = new AbortController(),
        unfollow = risuFollowSignals(requestController, [controller.signal, signal]);
      try {
        var result = await callDeepSeek(rows, null, {
          route: settings.model && settings.model !== 'model' ? 'risuAux' : 'chat',
          transient: true,
          controller: requestController,
          nonStream: !settings.streaming,
        });
        assertLive();
        if (requestController.signal.aborted) throw risuAbortError();
        return result.content;
      } finally {
        unfollow();
      }
    }
    return {
      runLLM: runLLM,
      runAxLLM: runLLM,
      speak: async function (text) {
        assertLive();
        if (options.preview) return context.previewSkipped('语音朗读');
        if (options.readOnly) return '';
        return speechCommand(text, char);
      },
      stagedInlays: tx.stagedInlays,
      setViewScreenImage: function (entry) {
        assertLive();
        tx.stagedViewScreenImage = entry;
      },
      // trigger runImgGen/v2ImgGen 与 Lua generateImage：成功返回 {{inlay::id}}；失败提示后返回空串，由调用方按上游写入
      // 失败值；取消照常抛出（meta.signal 为 Lua 调用的取消信号）。预览不发请求；只读的显示事务每次重绘都会执行，不出图。
      runImage: async function (prompt, _negative, meta) {
        assertLive();
        if (options.preview) return context.previewSkipped('脚本出图');
        if (options.readOnly) return '';
        var requestController = new AbortController(),
          unfollow = risuFollowSignals(requestController, [controller.signal, meta && meta.signal]),
          entry;
        try {
          entry = await generateRisuInlayImage(char, session, prompt, requestController.signal);
        } catch (error) {
          if (requestController.signal.aborted || (error && error.name === 'AbortError')) throw risuAbortError();
          risuReportImageError(error);
          return '';
        } finally {
          unfollow();
        }
        assertLive();
        tx.stagedInlays[entry.id] = entry;
        return '{{inlay::' + entry.id + '}}';
      },
    };
  }
  // The lorebook, nested commands and Lua.
  function scriptMethods(tx, context) {
    var options = tx.options,
      characterCopy = tx.characterCopy;
    return {
      lore: risuLorebookCreateTransaction(characterCopy, tx.sourceSession),
      getLorebooks: function () {
        return context.lore.getGlobalLorebooks();
      },
      setLorebooks: function (rows) {
        if (options.readOnly) throw new Error('此脚本不能写入世界书');
        context.lore.setGlobalLorebooks(rows);
        var extensions = Object.assign({}, characterCopy.extensions || {});
        extensions.yeyu = Object.assign({}, extensions.yeyu || {}, {
          risuLorebookState: context.lore.getGlobalLorebooks(),
        });
        context.patchCharacter({ extensions: extensions });
      },
      testLorebook: function () {
        return context.lore.test({ messages: context.messages, macroState: tx.state, signal: tx.controller.signal });
      },
      command: function (text, extra) {
        return YeyuRisuCommand.run(
          text,
          Object.assign({}, context, extra || {}, {
            sendAIprompt: async function (_value, meta) {
              context.messages = meta.messages;
              if (options.preview) {
                context.previewSkipped('脚本嵌套生成');
                return { messages: context.messages, sendAIprompt: false };
              }
              return risuSendWithinExecution(context);
            },
          })
        );
      },
      runLua: function (code, mode, extra) {
        return risuExecuteLua(context, code, mode, extra);
      },
    };
  }
  function writeVariables(risu, key, changed, values, mutation) {
    if (!changed.size) return;
    risu[key] = risu[key] || {};
    mutation.capture(risu[key], Array.from(changed), true);
    changed.forEach(function (name) {
      risu[key][name] = values[name];
    });
  }
  function captureSessionRisu(session, mutation) {
    session.risu = session.risu || {};
    mutation.capture(
      session.risu,
      ['scriptstate', 'globalVariables', 'authorNote', 'localLore', 'inlays', 'viewScreenImage', 'onboardingDone'],
      true
    );
    return session.risu;
  }
  // The next stage of a prompt preview starts from the conversation this one would have committed, templates
  // included, so it renders the history exactly as the send's next transaction does.
  function promptPreviewState(tx, context) {
    var previewSession = risuExecutionSessionView(context);
    previewSession.msgs = previewSession.msgs
      .filter(function (message) {
        return message.opening;
      })
      .concat(risuTransactionMessages(context, structuredClone(tx.sourceMessages), previewSession, null));
    return {
      session: previewSession,
      character: tx.characterCopy,
      persona: tx.personaCopy,
    };
  }
  // Lays a writing transaction onto the live conversation, card and persona under one sealed journal.
  function applyWrites(tx, context) {
    var char = tx.char,
      session = tx.session,
      sourceMessages = tx.sourceMessages;
    if (!ownedStateMatches(session, tx.sourceRevision)) throw new Error('卡片脚本运行期间对话已变化，请重新操作');
    var changedIndex = sourceMessages.findIndex(function (message, index) {
      var row = context.messages[index];
      return (
        !row ||
        row._seq !== message.seq ||
        (row.role === 'char' ? 'assistant' : row.role) !== message.role ||
        (row._history ? row._history.source : row.data) !== risuMessageTemplate(message)
      );
    });
    var mutation = changedIndex < 0 ? createMutationJournal() : beginMessageMutation(char, session, null, ['risu']);
    mutation.capture(session, ['risu'], true);
    if (session.risu) captureSessionRisu(session, mutation);
    mutation.capture(char, Array.from(tx.dirtyCharacter), true);
    if (tx.dirtyPersona) mutation.capture(tx.persona, ['desc'], true);
    var opening = (session.msgs || []).filter(function (message) {
      return message.opening;
    });
    var rewriteMessages = function () {
      var nextMessages = opening.concat(risuTransactionMessages(context, sourceMessages, session, mutation));
      for (var messageIndex = 0; messageIndex < nextMessages.length; messageIndex++) {
        if (session.msgs[messageIndex] === nextMessages[messageIndex]) continue;
        var oldIndex = session.msgs.indexOf(nextMessages[messageIndex], messageIndex);
        if (oldIndex >= 0) mutation.splice(session.msgs, oldIndex, 1);
        mutation.splice(session.msgs, messageIndex, 0, [nextMessages[messageIndex]]);
      }
      if (session.msgs.length > nextMessages.length)
        mutation.splice(session.msgs, nextMessages.length, session.msgs.length - nextMessages.length);
    };
    if (changedIndex >= 0)
      rollbackMemoryAroundRewrite(char.id, session, sourceMessages.slice(changedIndex), rewriteMessages);
    else rewriteMessages();
    writeSessionRisu(tx, context, mutation);
    tx.dirtyCharacter.forEach(function (key) {
      char[key] = tx.characterCopy[key];
    });
    if (tx.dirtyPersona) tx.persona.desc = tx.personaCopy.desc;
    mutation.seal();
    if (typeof tx.options.onCommit === 'function') tx.options.onCommit(mutation.rollback);
    return mutation;
  }
  // What the transaction keeps in session.risu: variables, author's note, local lorebook, staged images and whether the
  // card's onboarding is settled.
  function writeSessionRisu(tx, context, mutation) {
    var session = tx.session,
      state = tx.state;
    if (state.changedVars.size || state.changedGlobals.size) {
      var writableRisu = captureSessionRisu(session, mutation);
      writeVariables(writableRisu, 'scriptstate', state.changedVars, state.vars, mutation);
      writeVariables(writableRisu, 'globalVariables', state.changedGlobals, state.globalVars, mutation);
    }
    if (tx.dirtyAuthorNote) {
      captureSessionRisu(session, mutation).authorNote = tx.authorNote;
    }
    var loreSnapshot = context.lore.snapshot();
    if (loreSnapshot.localChanged) {
      var loreRisu = captureSessionRisu(session, mutation);
      if (!Array.isArray(loreRisu.localLore)) loreRisu.localLore = [];
      mutation.splice(loreRisu.localLore, 0, loreRisu.localLore.length, loreSnapshot.localLore);
    }
    if (Object.keys(tx.stagedInlays).length) {
      var inlayRisu = captureSessionRisu(session, mutation);
      inlayRisu.inlays = Object.assign({}, inlayRisu.inlays, tx.stagedInlays);
    }
    if (tx.stagedViewScreenImage) captureSessionRisu(session, mutation).viewScreenImage = tx.stagedViewScreenImage;
    if (tx.onboardingDone) captureSessionRisu(session, mutation).onboardingDone = true;
  }
  // A display writes only its chat variables, saved on their own.
  async function commitDisplayVariables(tx) {
    var session = tx.session,
      state = tx.state,
      options = tx.options;
    if (!window.YeyuRepository.matchesValueSnapshot(session.risu || null, tx.variableRevision))
      throw new Error('卡片界面加载期间对话已变化，请重新操作');
    var displayMutation = createMutationJournal();
    displayMutation.capture(session, ['risu'], true);
    session.risu = session.risu || {};
    displayMutation.capture(session.risu, ['scriptstate'], true);
    writeVariables(session.risu, 'scriptstate', state.changedVars, state.vars, displayMutation);
    displayMutation.seal();
    if (options.onDisplayResultReady) options.onDisplayResultReady();
    try {
      await saveData('sessions');
    } catch (error) {
      displayMutation.rollback();
      throw error;
    }
  }
  // What scripts asked of the chat besides the conversation: diagnostics, the input box and a repaint.
  function deliverRequests(tx, context) {
    var char = tx.char,
      session = tx.session,
      refreshRequest = tx.refreshRequest;
    risuScriptErrors(tx.state.diagnostics, tx.options.readOnly ? risuDisplayErrorsTold(session) : new Set());
    if (tx.pendingInput !== null && risuChatShown(char, session)) {
      $('send_textarea').value = tx.pendingInput;
      $('send_textarea').dispatchEvent(new Event('input'));
    }
    // A reload asked for during the transaction drops cached displays and repaints only once its writes are
    // saved; a transaction that failed, stopped or was only previewed leaves the chat as it is. A transaction
    // with save:false leaves the reload, repaint included, pending for its caller to apply after saving.
    var reloadPending = refreshRequest === 'reload' && tx.options.save === false;
    if (reloadPending) context.displayReloadPending = true;
    else if (refreshRequest === 'reload') risuDropDisplayCache();
    if (refreshRequest && !reloadPending && risuChatShown(char, session)) renderChat();
  }
  async function runTransaction(tx, context, action) {
    var char = tx.char,
      options = tx.options;
    context.assertLive();
    var assetContext = await risuDisplayAssetContext(options.preview ? tx.characterCopy : char);
    tx.state.assetContext = options.deferAssetUrls ? risuDeferredCBSAssetContext(assetContext) : assetContext;
    context.assertLive();
    if (!options.readOnly) await risuHistoryRenderRows(context, false);
    if (options.assertDisplayCurrent) options.assertDisplayCurrent();
    var result = await action(context);
    context.assertLive();
    if (options.assertDisplayCurrent) options.assertDisplayCurrent();
    if (options.preview && options.promptPreview) {
      await risuHistoryProject(context);
      context.assertLive();
      options.previewState = promptPreviewState(tx, context);
      return result;
    }
    if (!options.readOnly) {
      await risuHistoryProject(context);
      context.assertLive();
      var mutation = applyWrites(tx, context);
      try {
        if (options.save !== false)
          await saveData(
            tx.dirtyCharacter.size || tx.dirtyPersona ? ['sessions', 'characters', 'personas'] : 'sessions',
            {
              urgent: true,
            }
          );
      } catch (error) {
        mutation.rollback();
        throw error;
      }
    }
    // A preview is evaluated exactly like a display and then forgotten: its variable writes, messages,
    // notices and emotion never leave the transaction.
    if (options.preview) return result;
    if (options.readOnly && options.displayVars && tx.state.changedVars.size) await commitDisplayVariables(tx);
    else if (options.onDisplayResultReady) options.onDisplayResultReady();
    deliverRequests(tx, context);
    if (context.emotionEffects)
      context.appliedEmotion = await risuApplyEmotionEffects(char, tx.session, context.emotionEffects);
    return result;
  }
  async function risuExecuteTransaction(char, session, options, action) {
    options = options || {};
    var controller = new AbortController(),
      tx = openTransaction(char, session, options, controller),
      unfollow = risuFollowSignals(controller, [options.signal]);
    controller.risuSession = session;
    _risuExecutions.add(controller);
    var context = transactionContext(tx);
    try {
      return await runTransaction(tx, context, action);
    } finally {
      controller.abort();
      _risuExecutions.delete(controller);
      if (options.preview && !options.promptPreview) risuReleasePromptPreview(options);
      unfollow();
    }
  }
  return risuExecuteTransaction;
})();

// The conversation a transaction leaves behind: each row goes back onto its original message with the rendered
// text and the retained template, and a row a script added becomes a new message of `session`. A commit writes onto
// the live messages under its journal; a prompt preview passes copies and no journal.
function risuTransactionMessages(context, sourceMessages, session, mutation) {
  var claimedSeqs = new Set();
  return context.messages.map(function (row) {
    // A script may copy a getFullChat row; only its first occurrence keeps the original message.
    if (claimedSeqs.has(row._seq)) row = { role: row.role, data: row.data };
    var original = sourceMessages.find(function (message) {
      return message.seq === row._seq;
    });
    if (original) claimedSeqs.add(row._seq);
    var message = original || {
      role: row.role === 'char' ? 'assistant' : row.role,
      content: String(row._raw == null ? row.data || '' : row._raw),
      time: Date.now(),
      seq: allocateMessageSeq(session),
    };
    if (original && mutation) mutation.capture(message, ['role', 'risu', 'pendingMacroEffects'], true);
    message.role = row.role === 'char' ? 'assistant' : row.role;
    risuWriteMessageText(message, row.data, row._history && row._history.source, original && mutation);
    if (row._historyConsumed) delete message.pendingMacroEffects;
    else if (!original) markMessageMacroEffects(context.char, message);
    return message;
  });
}
async function risuHistoryProject(context) {
  var changed = context.messages.filter(function (row) {
    return row._history && row.data !== row._history.text;
  });
  if (!changed.length) return;
  var result = await YeyuRisuRegexRuntime.retainHistory(
    changed.map(function (row) {
      return {
        before: row._history.text,
        after: row.data,
        trace: row._history.trace,
        source: row._history.source,
        from: row._pendingEffectsFrom,
      };
    }),
    { signal: context.signal }
  );
  context.assertLive();
  changed.forEach(function (row, index) {
    row._history.source = result.templates[index].template;
    row._pendingEffectsFrom = result.templates[index].from;
  });
}
async function risuHistoryRenderRows(context, consume) {
  await risuHistoryProject(context);
  var rows = context.messages;
  rows.forEach(function (row) {
    if (!row._history) {
      row._history = { source: String(row.data || ''), text: String(row.data || ''), trace: [] };
      if (!row._seq && row._pendingEffectsFrom == null) row._pendingEffectsFrom = 0;
    }
  });
  var selected = rows.filter(function (row) {
    return YeyuRisuCBS.hasMacros(row._history.source);
  });
  if (selected.length) {
    risuRefreshMacroMessages(context);
    var snapshot = risuSnapshotCBS(context.characterSnapshot, risuExecutionSessionView(context), context.state, {
      trackHistory: true,
    });
    snapshot.historyRowOptions = selected.map(function (row) {
      var pending = row._pendingEffectsFrom != null;
      return {
        runVar: consume && pending,
        rmVar: !pending,
        historyEffectStart: pending ? row._pendingEffectsFrom : undefined,
        chatIndex: rows.indexOf(row),
      };
    });
    var result = await YeyuRisuRegexRuntime.evaluateCBSBatch(
      selected.map(function (row) {
        return row._history.source;
      }),
      snapshot,
      { signal: context.signal }
    );
    context.assertLive();
    result.effects.forEach(function (effect) {
      if (effect.type === 'setChatVariable') context.setVar(effect.name, effect.value);
    });
    result.diagnostics.forEach(function (diagnostic) {
      context.state.diagnostics.push(diagnostic);
    });
    selected.forEach(function (row, index) {
      row.data = result.text[index];
      row._history.text = row.data;
      row._history.trace = result.traces[index];
    });
  }
  if (consume)
    rows.forEach(function (row) {
      if (row._pendingEffectsFrom != null) {
        row._pendingEffectsFrom = null;
        row._historyConsumed = true;
      }
    });
}
async function risuRunTriggerContext(context, mode, extra) {
  context.assertLive();
  var triggers = risuTriggersWithAccess(context.char),
    // A trigger run by hand is the whole transaction, so its error fails that; the others run beside a send, a
    // reply or a display that must go on without them.
    result = await YeyuRisuTrigger.run(
      triggers,
      mode,
      Object.assign({}, context, mode === 'manual' ? { scriptFailed: null } : {}, extra || {})
    );
  context.assertLive();
  if (result.messages) context.messages = result.messages;
  return result;
}
// Runs one card script on its own terms: an error of its own takes back what it wrote and yields undefined.
async function risuRunCardScript(context, run) {
  var undo = context.checkpoint();
  try {
    return await run();
  } catch (error) {
    undo();
    context.scriptFailed(error);
    return undefined;
  }
}
async function risuProcessScriptContext(context, text, mode, options) {
  options = options || {};
  context.assertLive();
  text = await risuRunLuaHooks(context, mode, String(text), options);
  if (mode === 'editdisplay') {
    var display = await risuRunTriggerContext(context, 'display', { displayState: text });
    text = display.displayState == null ? text : display.displayState;
  }
  // The dedicated regex Worker evaluates CBS against a serializable Risu snapshot.
  var result = await risuRunRegex(context, text, mode, options);
  context.assertLive();
  risuRecordRegexResult(context, result, options.history);
  return result.data;
}
// Lua edit hooks and display triggers run between rows and may read what an earlier row wrote, so a
// mode that has them processes its rows one by one. Without them the rows' regex passes are one
// Worker request. Request history never runs either (see risuRunLuaHooks).
function risuModeRunsHooks(char, mode) {
  if (mode === 'editprocess') return false;
  return risuCardSources(char).triggers.some(function (trigger) {
    var effects = trigger && trigger.effect,
      first = Array.isArray(effects) && effects[0];
    return (
      !Array.isArray(effects) ||
      !!(first && (first.type === 'triggerlua' || first.type === 'triggercode')) ||
      (mode === 'editdisplay' && trigger.type === 'display')
    );
  });
}
var risuProcessScriptRows = (function () {
  // rows: [{ text, options: { role, chatIndex, message } }] in the order they take effect. A failing row
  // fails the whole pass, as a single row's pass does, unless `onRowError` is given: then the failure
  // stays with that row, as if the row had run in its own transaction. Its writes are undone, its text
  // comes back undefined, `onRowError(index, error)` receives the error and later rows carry on.
  async function risuProcessScriptRows(context, rows, mode, onRowError) {
    context.assertLive();
    if (!risuModeRunsHooks(context.char, mode)) return risuRunRegexRows(context, rows, mode, onRowError);
    var texts = [];
    for (var index = 0; index < rows.length; index++) {
      var row = rows[index],
        undo = onRowError ? context.checkpoint() : null;
      try {
        texts.push(await risuProcessScriptContext(context, row.text, mode, row.options));
      } catch (error) {
        if (!undo) throw error;
        // A cancelled or displaced transaction ends the whole pass; anything else belongs to this row.
        context.assertLive();
        undo();
        texts.push(undefined);
        onRowError(index, error);
      }
    }
    return texts;
  }
  return risuProcessScriptRows;
})();
async function risuPrepareInput(char, session, text, target) {
  if (!isRisuCharacter(char)) return String(text);
  return risuWithExecution(char, session, { target: target }, async function (context) {
    await risuRunTriggerContext(context, 'input');
    var history = {};
    var result = await risuProcessScriptContext(context, text, 'editinput', {
      role: 'user',
      chatIndex: -1,
      history: history,
    });
    if (target) target.risuInputTemplate = history.template;
    return result;
  });
}
async function risuPrepareStart(char, session, target, signal, options) {
  if (!isRisuCharacter(char)) return null;
  options = Object.assign(options || {}, { target: target, signal: signal, promptPreview: true });
  var result = await risuWithExecution(char, session, options, async function (context) {
    await risuHistoryRenderRows(context, true);
    return risuRunTriggerContext(context, 'start');
  });
  if (result.stopSending) throw risuAbortError();
  return result;
}
async function risuPreparePrompt(char, session, rows, target, signal, options) {
  if (!isRisuCharacter(char)) return rows;
  options = Object.assign(options || {}, { target: target, signal: signal, promptPreview: true });
  return risuWithExecution(char, session, options, async function (context) {
    var texts = await risuProcessScriptRows(
      context,
      rows.map(function (row) {
        return {
          text: risuMessageTemplate(row),
          options: { role: row.role, chatIndex: risuChatIndex(session, row), message: row },
        };
      }),
      'editprocess'
    );
    // 固定 Risu index.svelte.ts：用户与助手消息里的 inlay token 都不以文本发给模型（上游把用户消息与 inlayeddata 转成
    // 多模态 part，这里未接，见 RISU_REFERENCE）。
    return rows.map(function (row, index) {
      var content = texts[index];
      if (row.role !== 'system') content = risuStripPromptInlays(content);
      return Object.assign({}, row, { content: content });
    });
  });
}
const RISU_INLAY_TOKEN_PATTERN = new RegExp(YeyuRisuCBS.inlayTokenSource, 'g');
function risuStripPromptInlays(content) {
  return String(content).replace(RISU_INLAY_TOKEN_PATTERN, '');
}
async function risuPrepareRequest(char, session, messages, target, signal, options) {
  if (!isRisuCharacter(char)) return messages;
  options = Object.assign(options || {}, { target: target, signal: signal, promptPreview: true });
  return risuWithExecution(char, session, options, async function (context) {
    var edited = await risuRunLuaHooks(context, 'editRequest', messages, {});
    var result = await risuRunTriggerContext(context, 'request', { requestState: edited });
    if (result.stopSending) throw risuAbortError();
    return result.requestState || messages;
  });
}
function risuDropDisplayCache() {
  _risuDisplayCache = new WeakMap();
  _risuDisplayErrors = new WeakMap();
}
// The output transaction is saved with the reply by the generation commit, which also applies a display
// reload the output asked for (target.risuDisplayReloadPending) once that save succeeds.
async function risuCommitOutput(char, session, message, target, options) {
  if (!isRisuCharacter(char)) return;
  var undo, outputContext;
  await risuWithExecution(
    char,
    session,
    {
      target: target,
      save: false,
      onCommit: function (rollback) {
        undo = rollback;
      },
    },
    async function (context) {
      outputContext = context;
      var index = risuChatIndex(session, message),
        row = context.messages[index];
      if (!row) return;
      row.data = await risuProcessScriptContext(context, row.data, 'editoutput', {
        role: 'assistant',
        chatIndex: index,
        message: message,
      });
      target.risuNonStreamInlayHandled = false;
      if (options && options.complete && !options.streamed && risuInlayImageGeneration(char)) {
        await risuResolveImgGenTags(context, row);
        target.risuNonStreamInlayHandled = true;
      }
      await risuHistoryRenderRows(context, true);
      var result = await risuRunTriggerContext(context, 'output');
      target.risuSendAIprompt = result.sendAIprompt === true;
    }
  ).catch(function (error) {
    if (undo) undo();
    throw error;
  });
  if (target && outputContext && outputContext.appliedEmotion) target.risuOutputEmotionHandled = true;
  if (target && outputContext && outputContext.displayReloadPending) target.risuDisplayReloadPending = true;
  return undo;
}
function risuMessageDisplaySource(text, message) {
  return message && text === message.content ? risuMessageTemplate(message) : String(text || '');
}
// What a display script result was computed from: the text shown and the message it stands for.
function risuDisplaySourceKey(raw, message) {
  return JSON.stringify([raw, message.content, risuMessageTemplate(message)]);
}
// Without display regexes or triggers a card's display is its text's CBS alone.
function risuCardHasDisplayScripts(char) {
  var sources = risuCardSources(char);
  return !!(sources.regex.length || sources.triggers.length);
}
function risuPersonaDisplayState(char) {
  var persona = getActivePersona(char.id);
  if (!persona) return persona;
  var state = Object.assign({}, persona);
  // Loading an avatar adds this derived URL cache without changing the persona.
  delete state._mediaDisplay;
  return state;
}
function risuDisplayRandomKey(raw, char, session, message) {
  return JSON.stringify([
    raw,
    char.id,
    session && session.id,
    session && session.risu,
    characterPromptName(char),
    risuPersonaDisplayState(char),
    risuDefaultVariables(char),
    session && session.msgs.length,
    message && message.opening,
    message && message.openingIndex,
  ]);
}
async function risuEvaluateDisplayMessages(char, session, messages, isCurrent, signal, texts) {
  var controller = new AbortController(),
    revision = _risuDisplayCache,
    displayEntries = messages.map(function (message) {
      return _risuCBSDisplayCache.get(message);
    });
  controller.risuSession = session;
  _risuExecutions.add(controller);
  var unfollow = risuFollowSignals(controller, [signal]);
  try {
    var state = createRisuMacroState(char, session, { commit: false });
    // Asset macros stay for the message frame to resolve, as they do for display scripts, so the text is
    // the same whether or not an asset was loaded yet.
    state.assetContext = risuDeferredCBSAssetContext(await risuDisplayAssetContext(char));
    var snapshot = risuSnapshotCBS(char, session, state, { lazyLoreSnapshot: true });
    var official = risuOfficialMessages(session),
      positions = new Map();
    official.forEach(function (message, index) {
      positions.set(message, index);
    });
    var rows = messages.map(function (message, index) {
      var raw = texts ? texts[index] : risuMessageDisplaySource(messageDisplayParts(char, message).content, message);
      var cached = _risuDisplayRandomChoices.get(message);
      if (cached && (cached.revision !== revision || cached.key !== risuDisplayRandomKey(raw, char, session, message)))
        cached = null;
      return {
        text: raw,
        randomValues: cached ? cached.values : [],
        context: {
          role: message.role === 'assistant' ? 'char' : message.role,
          chatIndex: message.opening
            ? -1
            : positions.has(message)
              ? positions.get(message)
              : official.findIndex(function (row) {
                  return Number(message.seq) > 0 && row.seq === message.seq;
                }),
          firstMessage: !!message.opening,
          firstMessageIndex: sessionAlternateGreetingIndex(char, session),
        },
      };
    });
    var results = await YeyuRisuRegexRuntime.evaluateDisplayCBS(rows, snapshot, { signal: controller.signal });
    if (controller.signal.aborted || revision !== _risuDisplayCache || (isCurrent && !isCurrent()))
      throw risuAbortError();
    results.forEach(function (result, index) {
      var displayEntry = displayEntries[index];
      if (
        !result.error &&
        displayEntry &&
        _risuCBSDisplayCache.get(messages[index]) === displayEntry &&
        displayEntry.raw === rows[index].text &&
        displayEntry.revision === revision
      ) {
        displayEntry.inputHistory = result.inputHistory;
        risuCaptureDisplayHistory(messages[index], result.text, result.inputHistory, displayEntry);
      }
      if (result.clockDependent) _risuDisplayClockReads.add(messages[index]);
      else _risuDisplayClockReads.delete(messages[index]);
      if (result.randomValues && result.randomValues.length)
        _risuDisplayRandomChoices.set(messages[index], {
          key: risuDisplayRandomKey(rows[index].text, char, session, messages[index]),
          revision: revision,
          values: result.randomValues,
        });
      if (result.error) risuScriptError(result.error);
    });
    return results.map(function (result, index) {
      return result.error ? rows[index].text : result.text;
    });
  } finally {
    _risuExecutions.delete(controller);
    unfollow();
  }
}
function risuDisplayEnvironment(char, session) {
  var env = _risuDisplayRenderEnvironment;
  return env && env.char === char && env.session === session ? env : chatSearchEnvironment(char, session);
}
// A text's CBS display, cached per message. A text a render finds stale joins the session's open batch, which one
// Worker request evaluates after the render; until then the text keeps showing what it showed before.
var risuDisplayCBS = (function () {
  // A text shown without a message keeps one stand-in message per session, so its display is cached like a
  // message's.
  function looseMessage(session, raw, role) {
    var loose = _risuLooseDisplayMessages.get(session);
    if (!loose || loose.content !== raw || loose.role !== role) {
      loose = { content: raw, role: role };
      _risuLooseDisplayMessages.set(session, loose);
    }
    return loose;
  }
  function openBatch(char, session, env, revision) {
    var batch = _risuCBSDisplayBatches.get(session);
    if (batch && batch.env === env && batch.revision === revision) return batch;
    batch = {
      env: env,
      revision: revision,
      entries: [],
      epoch: _risuSessionEpochs.get(session) || 0,
      cancelEpoch: _risuCancelEpoch,
    };
    _risuCBSDisplayBatches.set(session, batch);
    batch.promise = Promise.resolve().then(function () {
      return runBatch(char, session, batch);
    });
    return batch;
  }
  // Settles to false when the batch was overtaken before it could run or while it ran: its entries are dropped
  // and the next render asks for them again.
  async function runBatch(char, session, batch) {
    var env = batch.env,
      revision = batch.revision;
    if (_risuCBSDisplayBatches.get(session) === batch) _risuCBSDisplayBatches.delete(session);
    var entries = batch.entries.filter(function (entry) {
      return _risuCBSDisplayCache.get(entry.message) === entry;
    });
    function current() {
      return (
        revision === _risuDisplayCache &&
        batch.epoch === (_risuSessionEpochs.get(session) || 0) &&
        batch.cancelEpoch === _risuCancelEpoch &&
        chatSearchEnvironment(char, session) === env
      );
    }
    function dropEntries() {
      entries.forEach(function (entry) {
        if (_risuCBSDisplayCache.get(entry.message) === entry) _risuCBSDisplayCache.delete(entry.message);
      });
      return false;
    }
    if (!entries.length) return;
    if (!current()) return dropEntries();
    try {
      var values = await risuEvaluateDisplayMessages(
        char,
        session,
        entries.map(function (entry) {
          return entry.message;
        }),
        current,
        undefined,
        entries.map(function (entry) {
          return entry.raw;
        })
      );
      entries.forEach(function (entry, index) {
        if (_risuCBSDisplayCache.get(entry.message) === entry) entry.text = values[index];
        entry.batch = null;
        entry.promise = null;
      });
    } catch (error) {
      if (error.name === 'AbortError') return dropEntries();
      entries.forEach(function (entry) {
        entry.text = entry.raw;
        entry.batch = null;
        entry.promise = null;
      });
      risuScriptError(error);
    }
    if (batch.rerender && current() && risuChatShown(char, session)) renderChat(true);
  }
  function risuDisplayCBS(text, char, session, message, options) {
    options = options || {};
    var raw = risuMessageDisplaySource(text, message);
    if (!YeyuRisuCBS.hasMacros(raw)) return raw;
    if (!message) message = looseMessage(session, raw, options.role);
    var env = risuDisplayEnvironment(char, session),
      revision = _risuDisplayCache,
      existing = _risuCBSDisplayCache.get(message);
    if (
      existing &&
      existing.raw === raw &&
      existing.env === env &&
      existing.revision === revision &&
      (!_risuDisplayClockReads.has(message) || existing.clockEpoch === _risuDisplayClockEpoch)
    ) {
      if (!options.prewarm && existing.batch) existing.batch.rerender = true;
      return risuRememberDisplaySource(message, existing.text, existing.inputHistory, existing);
    }
    var entry = {
      raw: raw,
      env: env,
      revision: revision,
      message: message,
      clockEpoch: _risuDisplayClockEpoch,
      text: existing ? existing.text : '',
      inputHistory: existing && existing.inputHistory,
    };
    _risuCBSDisplayCache.set(message, entry);
    var batch = openBatch(char, session, env, revision);
    batch.entries.push(entry);
    entry.batch = batch;
    if (!options.prewarm) batch.rerender = true;
    entry.promise = batch.promise;
    return risuRememberDisplaySource(message, entry.text, entry.inputHistory, entry);
  }
  return risuDisplayCBS;
})();
function risuRememberDisplaySource(message, text, history, owner) {
  if (message) {
    var existing = _risuDisplaySources.get(message),
      template = risuMessageTemplate(message);
    if (
      existing &&
      existing.owner === owner &&
      existing.text === text &&
      existing.content === message.content &&
      existing.template === template
    ) {
      if (history) existing.input = history;
    } else
      _risuDisplaySources.set(message, {
        text: text,
        input: history,
        content: message.content,
        template: template,
        owner: owner,
      });
  }
  return text;
}
function risuCaptureDisplayHistory(message, text, history, owner) {
  var record = _risuDisplaySources.get(message);
  if (
    record &&
    record.owner === owner &&
    record.text === text &&
    record.content === message.content &&
    record.template === risuMessageTemplate(message)
  )
    record.input = history;
}
async function prepareRisuDisplayTexts(char, session, messages) {
  risuAdoptDisplayContextOwner(char);
  risuSyncCharacterDisplayOptions(char);
  var previous = _risuDisplayRenderEnvironment;
  _risuDisplayRenderEnvironment = chatSearchEnvironment(char, session);
  var pending = new Set();
  try {
    messages.forEach(function (message) {
      if (!message || message.role === 'system') return;
      risuDisplayCBS(messageDisplayParts(char, message).content, char, session, message, {
        role: message.role,
        prewarm: true,
      });
      var entry = _risuCBSDisplayCache.get(message);
      if (entry && entry.promise) pending.add(entry.promise);
    });
  } finally {
    _risuDisplayRenderEnvironment = previous;
  }
  var results = await Promise.all(Array.from(pending));
  if (results.includes(false)) throw risuAbortError();
  return pending.size;
}

// What every message's display shares within one render: chat variables, persona and the card's
// display scripts. A render serializes it once; display results are keyed on it.
function risuDisplayScriptState(char, session, shareRenderState) {
  var env = shareRenderState && _risuDisplayRenderEnvironment,
    shared = env && env.char === char && env.session === session;
  if (shared && env.scriptDisplayKey) return env.scriptDisplayKey;
  var sources = risuCardSources(char),
    state = JSON.stringify([
      session && session.risu,
      characterPromptName(char),
      risuPersonaDisplayState(char),
      sources.regex,
      sources.triggers,
    ]);
  if (shared) env.scriptDisplayKey = state;
  return state;
}
// A display pass writes its chat variables once, together with the texts it produced. Texts computed
// in the state just before that write remain the display of the state just after it, so the write
// alone never sends messages back through their scripts.
function risuDisplayStateMatches(session, computed, current) {
  if (computed === current) return true;
  var written = _risuDisplayWrites.get(session);
  return !!(written && written.to === current && written.from.has(computed));
}
function risuNoteDisplayWrites(session, before, after) {
  if (before === after) return;
  var written = _risuDisplayWrites.get(session);
  if (!written || written.to !== before) written = { from: new Set(), to: before };
  written.from.add(before);
  written.to = after;
  _risuDisplayWrites.set(session, written);
}
function risuDisplayEntryCurrent(entry) {
  return _risuDisplayCache.get(entry.message) === entry;
}
var risuDisplayText = (function () {
  function rememberEntry(message, entry) {
    return risuRememberDisplaySource(
      message,
      entry.text,
      entry.history || (entry.placeholder === 'cbs' && (_risuCBSDisplayCache.get(message) || {}).inputHistory),
      entry
    );
  }
  // While the scripts recompute, a message whose text did not change keeps its last display instead of
  // collapsing to the unprocessed text and back; a reply just committed starts from its preview. Returns
  // false when neither applies and the entry shows its CBS text.
  function seedPlaceholder(entry, previous, preview) {
    if (preview && preview.source === entry.source && preview.state === entry.state) {
      entry.placeholder = 'preview';
      entry.text = preview.text;
      return true;
    }
    if (previous && previous.source === entry.source && !(previous.pending && previous.placeholder === 'cbs')) {
      entry.placeholder = 'stale';
      entry.text = previous.text;
      entry.history = previous.history;
      return true;
    }
    return false;
  }
  function risuDisplayText(text, char, session, message, options) {
    options = options || {};
    var stream = _risuStreamDisplay;
    if (stream && stream.char === char && stream.session === session && stream.message === (message || null))
      return risuStreamDisplayText(text, char, session, message, stream);
    var scripted = risuCardHasDisplayScripts(char);
    if (!message || !scripted) return risuDisplayCBS(text, char, session, message, options);
    var raw = risuMessageDisplaySource(text, message),
      state = risuDisplayScriptState(char, session, true),
      source = risuDisplaySourceKey(raw, message),
      previous = _risuDisplayCache.get(message);
    if (previous && previous.source === source && risuDisplayStateMatches(session, previous.state, state)) {
      previous.state = state;
      // Until the card's display scripts answer, a CBS placeholder follows the latest CBS text, which may
      // itself have been pending when the entry was created.
      if (previous.pending && previous.placeholder === 'cbs')
        previous.text = risuDisplayCBS(text, char, session, message, options);
      return rememberEntry(message, previous);
    }
    var preview = _risuDisplayPreviews.get(message),
      entry = {
        state: state,
        source: source,
        message: message,
        raw: raw,
        options: Object.assign({}, options, {
          message: message,
          chatIndex: risuChatIndex(session, message),
          history: {},
        }),
        pending: true,
        placeholder: 'cbs',
      };
    _risuDisplayPreviews.delete(message);
    if (!seedPlaceholder(entry, previous, preview)) entry.text = risuDisplayCBS(text, char, session, message, options);
    _risuDisplayCache.set(message, entry);
    risuQueueDisplayEntry(char, session, entry);
    return rememberEntry(message, entry);
  }
  return risuDisplayText;
})();
// Every message a render finds stale joins the session's open display pass; the pass closes when it
// starts running.
function risuQueueDisplayEntry(char, session, entry) {
  var batch = _risuDisplayBatches.get(session);
  if (!batch || batch.char !== char || batch.state !== entry.state) {
    if (batch) batch.controller.abort();
    batch = { char: char, session: session, state: entry.state, entries: [], controller: new AbortController() };
    _risuDisplayBatches.set(session, batch);
    risuRunDisplayBatch(batch);
  }
  batch.entries.push(entry);
}
// One read-only transaction recomputes the pass's messages one after another in render order, so
// display-time variable writes land in the same order and are saved once; the chat repaints once
// afterwards.
function risuRunDisplayBatch(batch) {
  var char = batch.char,
    session = batch.session,
    written = null,
    failures = new Map();
  risuWithExecution(
    char,
    session,
    {
      readOnly: true,
      displayVars: true,
      displayWork: batch,
      // The message frame resolves asset macros itself and keys its preserved controls on this text,
      // so the text must not change with whether an asset URL was already hydrated.
      deferAssetUrls: true,
      signal: batch.controller.signal,
      assertDisplayCurrent: function () {
        if (risuDisplayScriptState(char, session) !== batch.state) throw risuAbortError();
      },
      onDisplayResultReady: function () {
        // Capture our own variable writes before saving can yield to unrelated changes.
        written = risuDisplayScriptState(char, session);
      },
    },
    function (context) {
      if (_risuDisplayBatches.get(session) === batch) _risuDisplayBatches.delete(session);
      batch.entries = batch.entries.filter(risuDisplayEntryCurrent);
      return risuProcessScriptRows(
        context,
        batch.entries.map(function (entry) {
          return { text: entry.raw, options: entry.options };
        }),
        'editdisplay',
        // Each message fails on its own, as its own display pass would: the others still show.
        function (index, error) {
          failures.set(index, error);
        }
      );
    }
  )
    .then(function (texts) {
      var changed = [];
      risuNoteDisplayWrites(session, batch.state, written);
      batch.entries.forEach(function (entry, index) {
        if (!risuDisplayEntryCurrent(entry)) return;
        // A failed message keeps what is on screen and is asked for again by the next render.
        if (failures.has(index)) {
          entry.state = null;
          return;
        }
        if (entry.text !== texts[index]) changed.push(entry.message);
        risuCaptureDisplayHistory(entry.message, texts[index], entry.options.history.input, entry);
        entry.text = texts[index];
        entry.history = entry.options.history.input;
        entry.state = written;
        entry.pending = false;
      });
      risuScriptErrors(failures, risuDisplayErrorsTold(session));
      if (changed.length && risuChatShown(char, session)) risuRepaintDisplays(char, session, changed);
    })
    .catch(function (error) {
      // The write that overtook this pass evaluates its messages again when it ends, or drops them if a
      // stop or release ended it.
      if (batch.yielded) return;
      // What is on screen stays; the next render asks for these messages again.
      risuDropDisplayWork([batch]);
      risuScriptError(error);
    });
}
// A generation owns the chat until it commits, so the list is not rebuilt under it: only the rows whose
// display changed are patched, and the committed render repaints the rest. Otherwise, like other script
// repaints, the whole chat is rendered again.
function risuRepaintDisplays(char, session, messages) {
  if (messages && typeof _generationState !== 'undefined' && _generationState !== 'idle') {
    // A continuation, regeneration or swipe streams onto its own existing row, which the stream paints:
    // that row is left to it and to the committed render.
    var streaming =
        typeof generationTarget === 'object' &&
        generationTarget &&
        String(generationTarget.sessionId) === String(session.id)
          ? session.msgs[generationTargetMessageIndex(generationTarget, session)] || null
          : null,
      targets = messages
        .map(function (message) {
          return {
            charId: String(char.id),
            sessionId: String(session.id),
            index: session.msgs.indexOf(message),
            message: message,
          };
        })
        .filter(function (target) {
          return target.index >= 0 && target.message !== streaming;
        });
    if (!targets.length) return;
    if (patchRegexDisplayMessages(targets)) {
      // The patch rewrites the rows' display sources; their card frames follow. A new reply streams at
      // the index after the chat, so it stays listed there: its frame keeps its place and its stylesheet.
      Promise.resolve(
        syncRisuDisplays(char, session, session.msgs.concat([{ role: 'assistant', content: '' }]), 0)
      ).catch(function (error) {
        console.warn('Risu 演出挂载失败', error);
      });
      return;
    }
  }
  requestCardScriptRerender();
}
// A message's display evaluated as the committed chat will evaluate it, without writing anything: the
// text `request.raw` stands where `request.message` is, or will be appended, so history macros read it in place.
// `cbsOnly` evaluates just the text's CBS, as for a card without display scripts.
async function risuPreviewDisplay(request, signal, cbsOnly) {
  var char = request.char,
    session = request.session,
    message = request.message,
    raw = request.raw,
    scripted = risuCardHasDisplayScripts(char),
    placed = Object.assign({}, message || { role: 'assistant', time: Date.now() }, { content: raw }),
    msgs = (session.msgs || []).slice(),
    at = message ? msgs.indexOf(message) : -1;
  delete placed.risu;
  if (at >= 0) msgs[at] = placed;
  else msgs.push(placed);
  if (cbsOnly || !scripted)
    return (
      await risuEvaluateDisplayMessages(char, Object.assign({}, session, { msgs: msgs }), [placed], null, signal, [raw])
    )[0];
  var controller = new AbortController(),
    unfollow = risuFollowSignals(controller, [signal]);
  try {
    return await risuWithExecution(
      char,
      session,
      {
        readOnly: true,
        displayVars: true,
        preview: true,
        deferAssetUrls: true,
        signal: controller.signal,
        displayWork: { controller: controller },
      },
      function (context) {
        var index = message ? risuChatIndex(session, message) : -1;
        if (index >= 0) context.messages[index].data = raw;
        else if (!placed.opening) {
          context.messages.push({ role: 'char', data: raw, time: placed.time });
          index = context.messages.length - 1;
        }
        return risuProcessScriptContext(context, raw, 'editdisplay', {
          role: 'assistant',
          chatIndex: index,
          message: placed,
        });
      }
    );
  } finally {
    unfollow();
  }
}
// A streaming reply is displayed through the same chain as the committed reply, so images and card
// markup appear while it is written. `stream` is the paint asking: its slot, revision and snapshot
// callbacks follow the streaming preview protocol of 72-stream-response.js.
function risuWithStreamDisplay(stream, paint) {
  if (!stream || !isRisuCharacter(stream.char)) return paint();
  var previous = _risuStreamDisplay;
  _risuStreamDisplay = Object.assign({}, stream, { message: stream.message || null });
  try {
    return paint();
  } finally {
    _risuStreamDisplay = previous;
  }
}
// Only the newest text of each slot is evaluated: one preview runs at a time and a newer paint replaces
// whatever was still waiting, so a fast stream never builds a backlog. Results reach the stream through
// its completion callback, never through a chat render.
function risuStreamDisplayText(text, char, session, message, stream) {
  var options = stream.options || {},
    slot = String(options.streamDisplaySlot || 'body'),
    revision = Number(options.streamDisplayRevision) || 0,
    raw = risuMessageDisplaySource(text, message),
    previews = _risuStreamPreviews.get(stream.owner);
  if (!previews) {
    previews = { running: null, waiting: new Map(), asked: Object.create(null), dropped: false };
    _risuStreamPreviews.set(stream.owner, previews);
  }
  if (!previews.dropped && previews.asked[slot] !== raw) {
    previews.asked[slot] = raw;
    previews.waiting.set(slot, {
      char: char,
      session: session,
      message: message,
      raw: raw,
      slot: slot,
      revision: revision,
      complete: options.onStreamDisplayComplete,
    });
    risuRunStreamPreview(previews);
  }
  var snapshot =
    typeof options.streamDisplaySnapshot === 'function'
      ? options.streamDisplaySnapshot({ slot: slot, revision: revision, ready: false })
      : null;
  return snapshot && snapshot.ready ? String(snapshot.text == null ? '' : snapshot.text) : '';
}
function risuRunStreamPreview(previews) {
  if (previews.running || !previews.waiting.size) return;
  var slot = previews.waiting.keys().next().value,
    request = previews.waiting.get(slot);
  previews.waiting.delete(slot);
  previews.running = new AbortController();
  var signal = previews.running.signal;
  risuPreviewDisplay(request, signal)
    .catch(function (error) {
      if (error && error.name === 'AbortError') throw error;
      console.warn('Risu 流式显示求值失败', error);
      // A failed preview leaves the stream its text instead of an empty bubble: the text's CBS alone, or the
      // text as written when that fails too. The next text is previewed as usual.
      return risuPreviewDisplay(request, signal, true).catch(function (fallbackError) {
        if (fallbackError && fallbackError.name === 'AbortError') throw fallbackError;
        return request.raw;
      });
    })
    .then(
      function (text) {
        if (typeof request.complete === 'function')
          request.complete({ slot: request.slot, revision: request.revision, text: text, key: '', async: true });
      },
      function () {}
    )
    .then(function () {
      previews.running = null;
      risuRunStreamPreview(previews);
    });
}
// No further text is coming for this stream: its waiting preview is dropped and the running one stopped,
// so they do not delay the reply's committed display on the same queue.
function dropRisuStreamPreviews(owner) {
  var previews = _risuStreamPreviews.get(owner);
  if (!previews) return;
  previews.dropped = true;
  previews.waiting.clear();
  if (previews.running) previews.running.abort();
}
// Before a reply is shown as committed, its display is evaluated once without writing anything, so the
// committed render starts from the text the stream ended on instead of the unprocessed reply. The
// committed display pass still runs, writes its variables and repaints only if its text differs.
async function risuPrimeDisplay(char, session, message, text, signal) {
  if (!risuCardHasDisplayScripts(char)) {
    await prepareRisuDisplayTexts(char, session, [message]);
    return;
  }
  var raw = risuMessageDisplaySource(text, message),
    state = risuDisplayScriptState(char, session),
    source = risuDisplaySourceKey(raw, message),
    display = await risuPreviewDisplay({ char: char, session: session, message: message, raw: raw }, signal);
  _risuDisplayPreviews.set(message, { state: state, source: source, text: display });
}
// The greeting picker must show what the conversation will show: the same CBS evaluation under the
// conversation's current options, followed by the card's display regexes. Like upstream, only the greeting
// actually shown in the chat writes its display variables, so the picker evaluates each candidate as a preview
// and leaves every conversation as it was.
async function risuGreetingDisplayText(char, session, text, openingIndex) {
  var raw = String(text == null ? '' : text);
  if (!isRisuCharacter(char) || !session) return Promise.resolve(raw);
  var options = {
    role: 'assistant',
    chatIndex: -1,
    message: { role: 'assistant', content: raw, opening: true, openingIndex: Number(openingIndex) || 0 },
  };
  if (!risuCardHasDisplayScripts(char)) return risuRenderCBSInWorker(raw, char, session, options);
  return risuWithExecution(char, session, { readOnly: true, displayVars: true, preview: true }, function (context) {
    return risuProcessScriptContext(context, raw, 'editdisplay', options);
  })
    .then(function (result) {
      return result == null ? risuRenderCBSInWorker(raw, char, session, options) : String(result);
    })
    .catch(function (error) {
      if (error.name === 'AbortError') throw error;
      console.warn('开场白显示求值失败', error);
      return risuRenderCBSInWorker(raw, char, session, options);
    });
}
function runRisuManualTrigger(name, triggerId) {
  return runRisuCardAction(function (context) {
    return risuRunTriggerContext(context, 'manual', { manualName: name, triggerId: triggerId });
  }, triggerId);
}
function runRisuButtonTrigger(value) {
  return runRisuInteractionTrigger('onButtonClick', value);
}
function runRisuFormTrigger(value, data) {
  return runRisuInteractionTrigger('onFormSubmit', value, { data: data });
}
function runRisuInteractionTrigger(mode, value, meta) {
  return runRisuCardAction(async function (context) {
    var result = {},
      sources = risuOwnCardSources(context.char),
      triggers = risuTriggersWithAccess(
        context.char,
        mode === 'onFormSubmit' &&
          (sources.card.triggerscript || []).concat((sources.module && sources.module.trigger) || [])
      );
    for (let entry of risuLuaEntries(context.char, triggers)) {
      result =
        (await risuRunCardScript(context, function () {
          return risuExecuteLua(context, entry.code, mode, {
            scriptId: entry.id,
            data: value,
            meta: meta,
            lowLevelAccess: entry.lowLevelAccess,
          });
        })) || result;
    }
    return result;
  });
}
async function runRisuCardAction(action, triggerId) {
  var char = getChar(),
    session = char && getActiveSession(char.id);
  if (!char || !session || !isRisuCharacter(char) || _generationState !== 'idle') return false;
  var target = { charId: char.id, sessionId: session.id, mode: 'new' },
    triggerEntry = triggerId == null ? null : { value: triggerId };
  if (triggerEntry) _risuTriggerIds.set(session, triggerEntry);
  try {
    return await runGenerationEntry(
      target,
      session,
      async function () {
        var result = await risuWithExecution(char, session, { target: target, signal: abortController.signal }, action);
        renderChat();
        if (result.sendAIprompt) {
          await doAPICall({ target: target });
        }
        return true;
      },
      {
        failed: function (error) {
          risuScriptError(error);
          return false;
        },
      }
    );
  } finally {
    if (triggerEntry)
      setTimeout(function () {
        if (_risuTriggerIds.get(session) === triggerEntry) _risuTriggerIds.delete(session);
      }, 100);
  }
}
function risuExecutionSessionView(context) {
  var session = context.preview
    ? structuredClone(context.sessionSnapshot || context.session)
    : Object.assign({}, context.session);
  session.msgs = (context.session.msgs || [])
    .filter(function (row) {
      return row.opening;
    })
    .concat(
      context.messages.map(function (row) {
        return { role: row.role === 'char' ? 'assistant' : row.role, content: row.data, time: row.time, seq: row._seq };
      })
    );
  session.risu = Object.assign({}, context.session.risu || {}, {
    scriptstate: Object.assign({}, context.state.vars),
    globalVariables: Object.assign({}, context.state.globalVars),
    authorNote: context.getAuthorNote(),
    localLore: context.lore
      ? context.lore.getLocalLorebooks()
      : (context.session.risu && context.session.risu.localLore) || [],
  });
  return session;
}
// Nested command generations stay inside the owning transaction. Reentering the
// session queue would deadlock; this uses the same Risu lifecycle and Prompt builder.
async function risuSendWithinExecution(context) {
  context.assertLive();
  await risuHistoryRenderRows(context, true);
  var start = await risuRunTriggerContext(context, 'start');
  if (start.stopSending) throw risuAbortError();
  var session = risuExecutionSessionView(context),
    openings = session.msgs.filter(function (row) {
      return row.opening;
    }).length,
    texts = await risuProcessScriptRows(
      context,
      session.msgs.map(function (message, index) {
        return {
          text: message.content,
          options: { role: message.role, message: message, chatIndex: message.opening ? -1 : index - openings },
        };
      }),
      'editprocess'
    ),
    rows = session.msgs.map(function (message, index) {
      return Object.assign({}, message, {
        content: message.role === 'system' ? texts[index] : risuStripPromptInlays(texts[index]),
      });
    });
  session = risuExecutionSessionView(context);
  // The other side effects of a top-level send stay off. The prompt's variable writes, such as the lorebook's
  // keep/don't-activate flags, land in this transaction: the next nested send reads them, and they are saved or
  // undone with it.
  var built = await buildMessages(context.characterSnapshot, rows, session, {
    commit: false,
    risuTransactionState: context.state,
    risuSystemPrompts: start.additionalSystemPrompt,
    signal: context.controller.signal,
  });
  var request = await risuRunLuaHooks(context, 'editRequest', built.messages, {});
  var prepared = await risuRunTriggerContext(context, 'request', { requestState: request });
  if (prepared.stopSending) throw risuAbortError();
  var response = await callDeepSeek(prepared.requestState || request, null, {
    transient: true,
    controller: context.controller,
    route: 'chat',
  });
  context.assertLive();
  var row = {
      role: 'char',
      data: response.content,
      _raw: response.content,
      time: Date.now(),
      _nestedOutputId: ++_risuNestedOutputNonce,
    },
    nestedOutputId = row._nestedOutputId;
  context.messages.push(row);
  row.data = await risuProcessScriptContext(context, row.data, 'editoutput', {
    role: 'assistant',
    chatIndex: context.messages.length - 1,
  });
  if (!response.streamed && risuInlayImageGeneration(context.char)) await risuResolveImgGenTags(context, row);
  await risuHistoryRenderRows(context, true);
  var output = await risuRunTriggerContext(context, 'output');
  if (output.stopSending) throw risuAbortError();
  if (response.streamed && risuInlayImageGeneration(context.char)) {
    var outputRow = context.messages.find(function (entry) {
      return entry._nestedOutputId === nestedOutputId;
    });
    if (outputRow) await risuResolveImgGenTags(context, outputRow);
  }
  if (output.sendAIprompt) return risuSendWithinExecution(context);
  var viewGeneration = risuViewScreenImageGeneration(context.char);
  if (viewGeneration) {
    var viewSession = risuExecutionSessionView(context),
      viewMessage = risuOfficialMessages(viewSession).slice(-1)[0];
    try {
      context.setViewScreenImage(
        await risuCreateViewScreenImage(context.char, viewSession, viewMessage, viewGeneration, context.controller)
      );
    } catch (error) {
      context.assertLive();
      if (error && error.name === 'AbortError') throw error;
      risuReportImageError(error);
    }
  }
  return { messages: context.messages, sendAIprompt: false };
}
function risuEmotionClassificationEnabled(char) {
  var card = char && isRisuCharacter(char) ? risuCardSources(char).card : null;
  return !!(card && card.viewScreen === 'emotion' && card.inlayViewScreen !== true);
}
function risuEmotionClassificationAnswer(value, names) {
  var answer = String(value == null ? '' : value)
      .replace(/\s/g, '')
      .toLocaleLowerCase(),
    normalized = names.map(function (name) {
      return String(name).replace(/\s/g, '').toLocaleLowerCase();
    }),
    index = normalized.indexOf(answer);
  if (index < 0)
    index = normalized.findIndex(function (name) {
      return name && answer.includes(name);
    });
  if (index < 0) index = normalized.indexOf('neutral');
  return index < 0 ? '' : names[index];
}
function risuShuffleEmotionNames(names) {
  names = names.slice();
  for (var index = names.length - 1; index > 0; index--) {
    var swap = Math.floor(Math.random() * (index + 1)),
      value = names[index];
    names[index] = names[swap];
    names[swap] = value;
  }
  return names;
}
function risuAssertEmotionClassificationOwner(char, session, target, message, source) {
  assertGenerationTargetOwnership(target, session);
  if (
    !risuChatShown(char, session) ||
    !Number.isInteger(target.messageIndex) ||
    session.msgs[target.messageIndex] !== message ||
    risuMessageText(message) !== source
  )
    throw risuAbortError();
}
async function risuClassifyOutputEmotion(char, session, message, target, signal) {
  if (!risuEmotionClassificationEnabled(char) || !message || !target || target.risuOutputEmotionHandled === true)
    return null;
  var source = risuMessageText(message);
  if (!source.trim()) return null;
  risuAssertEmotionClassificationOwner(char, session, target, message, source);
  return risuWithExecution(char, session, { readOnly: true, signal: signal }, async function (context) {
    risuAssertEmotionClassificationOwner(char, session, target, message, source);
    var assets = await risuDisplayAssetContext(char),
      entries = (assets.emotionEntries || []).filter(function (entry) {
        var status = String((entry.sourceAsset && entry.sourceAsset.status) || '');
        return entry.name && !['unavailable', 'failed', 'save_failed'].includes(status);
      }),
      names = entries
        .map(function (entry) {
          return entry.name;
        })
        .filter(function (name, index, all) {
          var key = String(name).toLocaleLowerCase();
          return (
            all.findIndex(function (candidate) {
              return String(candidate).toLocaleLowerCase() === key;
            }) === index
          );
        });
    if (!names.length) return null;
    var prompt =
        "From the list below, choose a word that best represents a character's outfit description, action, or emotion in their dialogue. Prioritize selecting words related to outfit first, then action, and lastly emotion. Print out the chosen word.\n\n list: " +
        risuShuffleEmotionNames(names).join(', ') +
        ' \noutput only one word.',
      result = await callDeepSeek(
        [
          { role: 'system', content: prompt },
          { role: 'user', content: '"Good morning, Master! Is there anything I can do for you today?"' },
          { role: 'assistant', content: 'happy' },
          { role: 'user', content: source },
        ],
        null,
        {
          route: 'risuAux',
          transient: true,
          nonStream: true,
          disableThinking: true,
          controller: context.controller,
          maxTokens: 30,
          ignoreUserMaxTokens: true,
          silent: true,
        }
      );
    context.assertLive();
    risuAssertEmotionClassificationOwner(char, session, target, message, source);
    var selected = risuEmotionClassificationAnswer(result && result.content, names),
      entry = entries.find(function (candidate) {
        return candidate.name === selected;
      });
    if (!entry) return null;
    await risuEnsureDisplayAsset(entry, assets);
    context.assertLive();
    risuAssertEmotionClassificationOwner(char, session, target, message, source);
    if (!entry.url) return null;
    var applied = await risuApplyEmotionEffects(char, session, {
      type: 'emotion',
      name: entry.name,
      asset: entry.url,
    });
    context.assertLive();
    risuAssertEmotionClassificationOwner(char, session, target, message, source);
    if (applied) target.risuOutputEmotionHandled = true;
    return applied;
  });
}
function risuReportEmotionClassificationError(error) {
  if (error && (error.name === 'AbortError' || error.message === '已取消')) return;
  if (typeof console !== 'undefined' && console.warn) console.warn('Risu 情绪判定失败', error);
  toast('Risu 情绪判定失败，保留当前立绘：' + String((error && error.message) || error), 'err');
}
function risuReportImageError(error) {
  toast('Risu 卡片出图失败：' + String((error && error.message) || error), 'err');
}
// 固定 Risu inlayScreen.ts runInlayScreen：回复（editoutput 与 output trigger 之后）里的 <ImgGen="…">、{{ImgGen="…"}}
// 以 newGenData.prompt 的 {{slot}} 为卡片提示词逐个出图（上游并发，这里串行，免得一次回复成倍计费），再在一次 Risu 事务里
// 把标签依次换成 {{inlay::id}}、失败的换成空串，图片随事务写入 session.risu.inlays。停止后已出的图照常写入，其余标签清空；
// 等待期间消息被改写则丢弃结果。content 原文不变，运行文本按 DATA_MODEL 的 Risu 消息文本约定保存。
var RISU_IMGGEN_TAGS = [/<ImgGen="(.+?)">/gi, /\{\{ImgGen="(.+?)"\}\}/gi];
var _risuNestedOutputNonce = 0;
async function risuResolveImgGenTags(context, row) {
  var generation = risuInlayImageGeneration(context.char),
    text = String(row.data);
  if (!generation) return;
  for (var pattern of RISU_IMGGEN_TAGS) {
    var slots = [];
    text.replace(pattern, function (_match, slot) {
      slots.push(slot);
      return _match;
    });
    if (!slots.length) continue;
    var replacements = [];
    for (var slot of slots) {
      context.assertLive();
      replacements.push(await context.runImage(generation.prompt.split('{{slot}}').join(slot), ''));
    }
    var index = 0;
    text = text.replace(pattern, function () {
      return replacements[index++] || '';
    });
  }
  row.data = text;
}
// 出图进行中的回复（会话 id + 消息 seq，只存在运行时）：35 号显示层只对它们把 ImgGen 标签显示为占位。
var _risuInlayScreenRuns = new Set();
function risuInlayScreenKey(session, message) {
  return String(session.id) + '|' + String(message.seq);
}
function risuInlayScreenPending(session, message) {
  return !!(session && message) && _risuInlayScreenRuns.has(risuInlayScreenKey(session, message));
}
function risuRefreshInlayScreen(char, session) {
  if (risuChatShown(char, session)) renderChat();
}
async function risuGenerateInlayScreen(char, session, message, target, outerSignal) {
  var generation = risuInlayImageGeneration(char),
    source = risuMessageText(message),
    seq = message.seq,
    slots = [];
  RISU_IMGGEN_TAGS.forEach(function (pattern) {
    source.replace(pattern, function (match, slot) {
      slots.push(slot);
      return match;
    });
  });
  if (!slots.length) return;
  var runKey = risuInlayScreenKey(session, message),
    // 出图在回复提交之后（保存阶段）进行，登记为临时请求，输入区的停止键才能取消它。
    controller = new AbortController(),
    signal = controller.signal,
    releaseController = registerTransientRequestController(controller),
    unfollow = risuFollowSignals(controller, [outerSignal]),
    // 同一原因（如没有图片来源）只提示一次。
    failures = new Map();
  async function generateSlot(slot) {
    try {
      return await generateRisuInlayImage(char, session, generation.prompt.split('{{slot}}').join(slot), signal);
    } catch (error) {
      if (!(error && error.name === 'AbortError')) failures.set(String((error && error.message) || error), error);
      return null;
    }
  }
  _risuInlayScreenRuns.add(runKey);
  risuRefreshInlayScreen(char, session);
  setGenerationStatusLabel('正在生成图片');
  try {
    var results = [];
    try {
      // 停止后剩下的标签不再出图，结果为空。
      for (var slot of slots) results.push(signal.aborted ? null : await generateSlot(slot));
    } finally {
      releaseController();
      unfollow();
    }
    failures.forEach(risuReportImageError);
    await risuWithExecution(char, session, { target: target }, async function (context) {
      var row = context.messages[risuChatIndex(session, message)];
      if (!row || row._seq !== seq || risuMessageText(message) !== source)
        throw new Error('消息已变化，这次生成的图片没有保存');
      var queue = results.slice();
      RISU_IMGGEN_TAGS.forEach(function (pattern) {
        row.data = String(row.data).replace(pattern, function () {
          var entry = queue.shift();
          if (!entry) return '';
          context.stagedInlays[entry.id] = entry;
          return '{{inlay::' + entry.id + '}}';
        });
      });
      // 占位随这次提交的重绘撤下。
      _risuInlayScreenRuns.delete(runKey);
      context.updateChatAt();
    });
  } catch (error) {
    if (!(error && error.name === 'AbortError')) risuReportImageError(error);
  } finally {
    // 没走到提交（消息已变化、写入失败）时在这里撤下占位。
    if (_risuInlayScreenRuns.delete(runKey)) risuRefreshInlayScreen(char, session);
  }
}
function risuViewScreenChatPrompt(session, message) {
  var rows = risuOfficialMessages(session),
    end = rows.indexOf(message),
    lines = [];
  if (end < 0) throw risuAbortError();
  for (var index = end; index >= 0; index--) {
    var row = rows[index];
    lines.unshift(
      (row.role === 'assistant' ? 'character' : 'user') + ': ' + risuMessageText(row).replace(/\n/g, ' ') + ' \n'
    );
    if (row.role === 'user') break;
  }
  return 'Chat:\n' + lines.join('');
}
async function risuCreateViewScreenImage(char, session, message, generation, controller) {
  var result = await callDeepSeek(
    [
      { role: 'system', content: generation.instructions },
      { role: 'user', content: risuViewScreenChatPrompt(session, message) },
    ],
    null,
    {
      transient: true,
      nonStream: true,
      // The task model for image prompts keeps writing these until an auxiliary one is chosen.
      route: resolveApiRoute('risuAux').followsChat ? 'imagePrompt' : 'risuAux',
      controller: controller,
      ignoreUserMaxTokens: true,
      maxTokens: 300,
    }
  );
  if (controller.signal.aborted) throw risuAbortError();
  var slot = risuStripThoughts(String((result && result.content) || '')).trim();
  if (!slot) throw new Error('卡片未生成有效的出图提示词');
  var entry = await generateRisuInlayImage(
    char,
    session,
    generation.prompt.split('{{slot}}').join(slot),
    controller.signal
  );
  if (controller.signal.aborted) throw risuAbortError();
  return entry;
}
async function risuGenerateViewScreenImage(char, session, message, target, outerSignal) {
  var generation = risuViewScreenImageGeneration(char);
  if (!generation) return;
  var source = risuMessageText(message),
    seq = message.seq,
    controller = new AbortController(),
    releaseController = registerTransientRequestController(controller),
    unfollow = risuFollowSignals(controller, [outerSignal]);
  setGenerationStatusLabel('正在生成图片');
  try {
    var entry = await risuCreateViewScreenImage(char, session, message, generation, controller);
    await risuWithExecution(char, session, { target: target, signal: controller.signal }, async function (context) {
      var row = context.messages[risuChatIndex(session, message)];
      if (!row || row._seq !== seq || risuMessageText(message) !== source) throw risuAbortError();
      context.setViewScreenImage(entry);
      context.updateChatAt();
    });
  } catch (error) {
    if (!(error && error.name === 'AbortError')) risuReportImageError(error);
  } finally {
    releaseController();
    unfollow();
  }
}
async function risuAfterGeneration(target, options, value) {
  if (!target) return value;
  var char = (D.characters || []).find(function (entry) {
      return entry.id === target.charId;
    }),
    session = generationSessionForTarget(target),
    message = session && Number.isInteger(target.messageIndex) ? session.msgs[target.messageIndex] : null,
    controller = options && options.controller,
    signal = controller && controller.signal,
    complete = !!(char && session && message && !(messageActiveGenerationMeta(message) || {}).incomplete);
  // The card asked to send again: the target starts over as a new reply.
  function sendAgain() {
    if (isGenerationCancelled()) throw risuAbortError();
    target.risuSendAIprompt = false;
    target.mode = 'new';
    ['messageIndex', 'messageSeq', 'risuStarted', 'risuStartResult', 'risuOutputEmotionHandled'].forEach(
      function (key) {
        delete target[key];
      }
    );
    setGenerationState('preparing');
    return doAPICall({ target: target, controller: controller });
  }
  // 上游先换 inlay，再处理 sendAIprompt 的重发。
  if (complete && risuInlayImageGeneration(char) && !target.risuNonStreamInlayHandled)
    await risuGenerateInlayScreen(char, session, message, target, signal);
  if (target.risuSendAIprompt) return sendAgain();
  if (complete && risuViewScreenImageGeneration(char))
    await risuGenerateViewScreenImage(char, session, message, target, signal);
  if (!complete || !risuEmotionClassificationEnabled(char)) return value;
  try {
    await risuClassifyOutputEmotion(char, session, message, target, signal);
  } catch (error) {
    risuReportEmotionClassificationError(error);
  }
  return value;
}

// Drops each <Thoughts> block up to the closing tag that balances it, or up to the first one when none does; a block
// that never closes stays.
function risuStripThoughts(text) {
  var OPEN = '<Thoughts>',
    CLOSE = '</Thoughts>',
    out = '',
    cursor = 0;
  function blockEnd(start) {
    var depth = 1,
      at = start,
      tags = /<\/?Thoughts>/g;
    for (var tag; (tags.lastIndex = at), (tag = tags.exec(text)); ) {
      at = tags.lastIndex;
      depth += tag[0] === OPEN ? 1 : -1;
      if (!depth) return at;
    }
    var first = text.indexOf(CLOSE, start);
    return first < 0 ? -1 : first + CLOSE.length;
  }
  for (var open; (open = text.indexOf(OPEN, cursor)) >= 0; ) {
    var end = blockEnd(open + OPEN.length);
    if (end < 0) break;
    out += text.slice(cursor, open);
    cursor = end;
  }
  return out + text.slice(cursor);
}
async function risuParseChatML(value, render) {
  var text = String(value || '').trim();
  if (!text.startsWith('<|im_start|>')) return [{ role: 'user', content: text }];
  var rows = [];
  for (var part of text.split('<|im_start|>').filter(Boolean)) {
    var match = /^(system|user|assistant)(?:<\|im_sep\|>| |\n)/.exec(part),
      role = match ? match[1] : 'user',
      body = (match ? part.slice(match[0].length) : part).trim();
    if (body.endsWith('<|im_end|>')) body = body.slice(0, -10);
    rows.push({ role: role, content: await render(risuStripThoughts(body)) });
  }
  return rows;
}
// Edit hooks run without low-level access whatever the card asks for; `triggers` come with their own.
function risuLuaEntries(char, triggers) {
  return (triggers || risuCardSources(char).triggers)
    .map(function (trigger, index) {
      var effect = trigger.effect && trigger.effect[0];
      return effect && effect.type === 'triggerlua' && String(effect.code || '').trim()
        ? {
            code: effect.code,
            id: String(trigger.id || index),
            lowLevelAccess: !!triggers && trigger.lowLevelAccess === true,
          }
        : null;
    })
    .filter(Boolean);
}
// The Lua host. A session runs its card's Lua in one engine that keeps its globals between runs, a prompt preview
// in engines of its own; the transaction running the code answers the engine's host calls.
var { risuLuaRpc, risuExecuteLua } = (function () {
  function luaText(value) {
    return String(value == null ? '' : value);
  }
  function tokenCount(context, args) {
    return estTokens(luaText(args[0]));
  }
  function alertNormal(context, args) {
    return context.alert(args[0]);
  }
  function alertInput(context, args) {
    return context.alertInput(args[0], args[1]);
  }
  function alertSelect(context, args) {
    return context.alertSelect(args[0]);
  }
  function alertConfirm(context, args) {
    return window.confirm(String(args[0]));
  }
  async function simpleLLM(context, args, call) {
    try {
      return {
        success: true,
        result: await context.runLLM([{ role: 'user', content: luaText(args[0]) }], null, call.signal),
      };
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      return { success: false, result: 'Error: ' + String(error.message) };
    }
  }
  async function mainLLM(context, args, call) {
    var rows = JSON.parse(args[0]).map(function (row) {
      return {
        role: row.role === 'user' ? 'user' : ['sys', 'system'].includes(row.role) ? 'system' : 'assistant',
        content: String(row.content || ''),
      };
    });
    var settings = args[2] ? JSON.parse(args[2]) : {},
      auxiliary = call.method === 'axLLMMain',
      mode = settings.mode ?? 'otherAx';
    try {
      if (auxiliary && !['emotion', 'memory', 'otherAx', 'submodel', 'translate'].includes(mode))
        throw new Error('Invalid axLLM mode: ' + mode);
      if (args[1]) rows = await multimodalRows(context, rows, call.signal);
      return JSON.stringify({
        success: true,
        result: await context.runLLM(
          rows,
          Object.assign({}, settings, { model: auxiliary ? 'submodel' : 'model' }),
          call.signal
        ),
      });
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      return JSON.stringify({ success: false, result: 'Error: ' + String(error.message) });
    }
  }
  async function generateImage(context, args, call) {
    return (await context.runImage(args[0], args[1], { signal: call.signal })) || 'Error: Image generation failed';
  }
  async function avatarImage(context, args, call) {
    var inlays = await risuImageInlayContext(context.char, undefined, null, []),
      kind = call.method === 'getCharacterImage' ? 'char' : 'user',
      item = kind === 'char' ? context.char : getActivePersona(context.char.id);
    return inlays[kind] ? risuImageInlayToken(kind, item, 'avatar_image') : '';
  }
  async function loadLoreBooksMain(context, args, call) {
    var pending = args[1] || {},
      view = risuExecutionSessionView(context),
      loreState = createRisuMacroState(context.characterSnapshot, view, { random: context.state.random });
    view.risu.localLore = pending.lore || view.risu.localLore;
    Object.keys(pending.vars || {}).forEach(function (key) {
      loreState.vars['$' + key] = String(pending.vars[key]);
    });
    loreState.messages = ((pending.chat && pending.chat.message) || context.messages).map(function (row) {
      return { role: row.role === 'char' ? 'assistant' : row.role, content: row.data, time: row.time };
    });
    return JSON.stringify(
      await risuLorebookCreateTransaction(context.characterSnapshot, view).loadActive(
        args[0],
        Number(D.settings.maxContextTokens) || Infinity,
        {
          messages: (pending.chat && pending.chat.message) || context.messages,
          macroState: loreState,
          signal: call.signal,
        }
      )
    );
  }
  async function httpsRequest(context, args, call) {
    var url = new URL(String(args[0]));
    if (url.protocol !== 'https:') throw new Error('Risu request 仅支持 HTTPS');
    var response = await fetch(url.href, { signal: call.signal });
    return JSON.stringify({ status: response.status, data: await response.text() });
  }
  async function sha256Hex(context, args) {
    var bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(args[0])));
    return Array.from(new Uint8Array(bytes), function (value) {
      return value.toString(16).padStart(2, '0');
    }).join('');
  }
  // Host calls by method name, each answered as (context, args, call).
  var hostMethods = new Map([
    ['getTokens', tokenCount],
    ['alertError', alertNormal],
    ['alertNormal', alertNormal],
    ['alertInput', alertInput],
    ['alertSelect', alertSelect],
    ['alertConfirm', alertConfirm],
    ['simpleLLM', simpleLLM],
    ['LLMMain', mainLLM],
    ['axLLMMain', mainLLM],
    ['generateImage', generateImage],
    ['getCharacterImage', avatarImage],
    ['getPersonaImage', avatarImage],
    ['loadLoreBooksMain', loadLoreBooksMain],
    ['request', httpsRequest],
    ['hash', sha256Hex],
  ]);
  async function risuLuaRpc(context, call) {
    context.assertLive();
    if (call.signal && call.signal.aborted) throw risuAbortError();
    if (call.scope.roleId !== context.char.id || call.scope.sessionId !== context.session.id) throw risuAbortError();
    if (context.preview && call.method === 'request')
      return JSON.stringify({ status: 0, data: context.previewSkipped('Lua 网络请求') });
    if (context.preview && call.method === 'alertConfirm') {
      context.previewSkipped('Lua 确认弹窗');
      return false;
    }
    var method = hostMethods.get(call.method);
    if (!method) throw new Error('这张卡片使用了夜欲暂不支持的功能：' + call.method);
    var result = await method(context, call.args, call);
    context.assertLive();
    if (call.signal && call.signal.aborted) throw risuAbortError();
    return result;
  }
  function multimodalRows(context, rows, signal) {
    var imageAssets = new Set();
    return multimodalRowsWithImages(context, rows, signal, imageAssets).finally(function () {
      releaseStoredImageDisplayReads(imageAssets);
    });
  }
  async function multimodalRowsWithImages(context, rows, signal, imageAssets) {
    // 先找出要转成多模态 part 的 inlay，只读入这些图片。
    var plans = rows.map(function (row) {
        var ids = [],
          text = row.content.replace(RISU_INLAY_TOKEN_PATTERN, function (_all, type, id) {
            if (row.role !== 'assistant' || type === 'inlayeddata') ids.push(id);
            return '';
          });
        return { row: row, ids: ids, text: text };
      }),
      inlayMap = await risuImageInlayContext(
        context.char,
        context.session,
        context.stagedInlays,
        plans.flatMap(function (plan) {
          return plan.ids;
        }),
        function () {
          context.assertLive();
          if ((signal && signal.aborted) || (context.signal && context.signal.aborted)) throw risuAbortError();
          return true;
        },
        imageAssets
      ),
      result = [];
    for (var plan of plans) {
      var row = plan.row,
        ids = plan.ids,
        text = plan.text,
        parts = [{ type: 'text', text: text }];
      for (var id of ids) {
        var inlay = inlayMap[id];
        if (!inlay) throw new Error('卡片引用的卡内图片不存在：' + id);
        var response = await fetch(inlay.url, { signal: signal || context.signal }),
          blob = await response.blob();
        var dataUrl = await new Promise(function (resolve, reject) {
          var reader = new FileReader();
          reader.onload = function () {
            resolve(reader.result);
          };
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        context.assertLive();
        parts.push({ type: 'image_url', image_url: { url: dataUrl } });
      }
      result.push(Object.assign({}, row, { content: ids.length ? parts : text }));
    }
    return result;
  }
  // The engine `context` runs in, created on first use.
  function luaOwner(context) {
    var previewOptions = context.previewOptions || {},
      owners = context.preview
        ? previewOptions.previewLuaOwners || (previewOptions.previewLuaOwners = new Map())
        : _risuLuaSessions,
      owner = owners.get(context.session);
    // Lua globals live inside the session's running engine and cannot be copied, so a preview starts from a new
    // engine. That only differs from the send once earlier real runs have left globals behind.
    if (context.preview && !owner && _risuLuaSessions.has(context.session) && previewOptions.previewNotes) {
      var luaNote =
        '卡片 Lua 脚本在预览中从全新环境运行，不带此前运行留下的 Lua 全局变量；依赖它们的内容发送时可能不同。';
      if (!previewOptions.previewNotes.includes(luaNote)) previewOptions.previewNotes.push(luaNote);
    }
    if (context.preview && typeof generationPromptNoteScriptRan === 'function')
      generationPromptNoteScriptRan(previewOptions.previewNotes);
    if (owner) return owner;
    owner = { context: null, runtime: null };
    owner.runtime = YeyuRisuLua.createRuntime({
      defaultTimeoutMs: 30000,
      rpc: function (call) {
        if (!owner.context) throw risuAbortError();
        return risuLuaRpc(owner.context, call);
      },
    });
    owners.set(context.session, owner);
    return owner;
  }
  // What the engine reads of the transaction for one run, once its macro messages are current.
  function luaState(context, extra, input) {
    return {
      chat: { message: extra.messages || context.messages, note: context.getAuthorNote() },
      loreAvailable: true,
      lore: context.lore.getLocalLorebooks(),
      globalLore: context.lore.getGlobalLorebooks().concat(context.lore.getModuleLorebooks()),
      backgroundWritable: true,
      vars: input.vars,
      globalVars: context.state.globalVars,
      defaultVariables: Object.keys(input.defaults).map(function (key) {
        return [key, input.defaults[key]];
      }),
      character: {
        name: context.characterSnapshot.name,
        desc: context.getCharacterDescription(),
        firstMessage: context.characterSnapshot.first_mes || '',
        alternateGreetings: context.alternateGreetings,
        greetingIndex: context.greetingIndex,
        backgroundHTML: input.source.card.backgroundHTML || '',
      },
      persona: { name: input.persona.name || '用户', prompt: context.getPersonaDescription() },
      cbsContext: risuSnapshotCBS(context.characterSnapshot, risuExecutionSessionView(context), context.state, {}),
    };
  }
  // Lua character field -> card field, in the order the card takes them.
  var characterFields = [
    ['name', 'name'],
    ['desc', 'description'],
    ['firstMessage', 'first_mes'],
  ];
  // Everything a run changed besides its variables goes back into the transaction.
  function applyLuaChanges(context, result) {
    if (result.changed.chat) context.messages = result.state.chat.message;
    var character = result.changed.character || {},
      values = {};
    characterFields.forEach(function (field) {
      if (Object.prototype.hasOwnProperty.call(character, field[0])) values[field[1]] = character[field[0]];
    });
    if (Object.keys(values).length) context.patchCharacter(values);
    if ((result.signals || []).length)
      context.requestRefresh(
        result.signals.some(function (signal) {
          return signal && signal.kind === 'reloadDisplay';
        })
      );
    if (result.changed.note) context.setAuthorNote(result.state.chat.note);
    if (Object.prototype.hasOwnProperty.call(character, 'backgroundHTML')) {
      var extensions = Object.assign({}, context.characterSnapshot.extensions || {});
      extensions.risuai = Object.assign({}, extensions.risuai || {}, { backgroundHTML: character.backgroundHTML });
      context.patchCharacter({ extensions: extensions });
    }
    if (result.changed.lore) context.lore.setLocalLorebooks(result.state.lore);
  }
  async function risuExecuteLua(context, code, mode, extra) {
    extra = extra || {};
    if (!String(code || '').trim()) return { messages: context.messages, stopSending: false };
    var owner = luaOwner(context);
    owner.context = context;
    var vars = {};
    Object.keys(context.state.vars).forEach(function (key) {
      vars[key.slice(1)] = context.state.vars[key];
    });
    Object.assign(vars, extra.localVariables || {});
    var input = {
        vars: vars,
        defaults: risuDefaultVariables(context.char),
        persona: (typeof getActivePersona === 'function' && getActivePersona(context.char.id)) || {},
        source: risuCardSources(context.characterSnapshot),
      },
      result;
    try {
      risuRefreshMacroMessages(context);
      result = await owner.runtime.run({
        scope: {
          roleId: context.char.id,
          sessionId: context.session.id,
          scriptId: String(extra.scriptId || 'trigger'),
        },
        mode: mode,
        code: code,
        data: extra.data,
        meta: extra.meta || {},
        signal: context.signal,
        lowLevelAccess: extra.lowLevelAccess === true,
        state: luaState(context, extra, input),
      });
      context.assertLive();
      for (var key of Object.keys(result.changed.vars || {})) {
        if (extra.setVar) await extra.setVar(key, result.state.vars[key]);
        else context.setVar(key, result.state.vars[key]);
      }
      applyLuaChanges(context, result);
      return {
        messages: result.changed.chat ? result.state.chat.message : extra.messages || context.messages,
        stopSending: result.stopSending,
        result: result.result,
      };
    } finally {
      owner.context = null;
    }
  }
  return { risuLuaRpc, risuExecuteLua };
})();
function risuReleasePromptPreview(options) {
  if (!options || !options.previewLuaOwners) return;
  options.previewLuaOwners.forEach(function (owner) {
    owner.context = null;
    owner.runtime.dispose();
  });
  options.previewLuaOwners.clear();
}
async function risuRunLuaHooks(context, mode, text, options) {
  if (mode === 'editprocess') return text;
  for (let entry of risuLuaEntries(context.char)) {
    let input = text;
    var result = await risuRunCardScript(context, async function () {
      var run = await risuExecuteLua(context, entry.code, mode, {
        scriptId: entry.id,
        lowLevelAccess: entry.lowLevelAccess,
        data: input,
        meta: { index: options.chatIndex },
      });
      if (mode === 'editRequest' && run.result != null && !Array.isArray(run.result))
        throw new Error('Risu editRequest 必须返回消息数组');
      return run;
    });
    if (!result) continue;
    if (result.result != null) text = mode === 'editRequest' ? result.result : String(result.result);
    if (result.stopSending) throw risuAbortError();
  }
  return text;
}
// Regex passes run in the regex Worker; their effects and diagnostics land in the transaction.
var { risuRunRegex, risuRunRegexRows, risuRecordRegexResult } = (function () {
  // A regex pass whose mode has no script only renders the text's CBS, and text without CBS syntax
  // (a macro, or a `<user>`-style tag the parser turns into one) renders as itself.
  function risuRegexPassNeedsWorker(scripts, mode, text) {
    return (
      YeyuRisuCBS.hasMacros(text) ||
      scripts.some(function (script) {
        return script && script.type === mode && script.in !== '';
      })
    );
  }
  function risuApplyRegexEffects(context, effects) {
    for (var effect of effects || []) {
      if (effect.type === 'setChatVariable') context.setVar(effect.name, effect.value);
      else if (effect.type === 'inject' && context.messages[effect.chatIndex])
        context.messages[effect.chatIndex].data = effect.data;
      else if (effect.type === 'emotion') (context.emotionEffects || (context.emotionEffects = [])).push(effect);
    }
  }
  // A regex pass's diagnostics join the transaction, and `history`, when given, receives the pass's retained template.
  function risuRecordRegexResult(context, result, history) {
    (result.diagnostics || []).forEach(function (error) {
      context.diagnostic(error);
    });
    if (history) {
      history.template = result.template;
      history.input = result.inputHistory;
    }
  }
  async function risuRunRegex(context, text, mode, options) {
    var scripts = risuCardSources(context.char).regex;
    if (!risuRegexPassNeedsWorker(scripts, mode, text))
      return { data: String(text), template: String(text), effects: [], diagnostics: [] };
    risuRefreshMacroMessages(context);
    var index = options.chatIndex == null ? -1 : options.chatIndex,
      role = options.role === 'assistant' ? 'char' : options.role,
      previous = context.openingText();
    for (var i = Math.min(index - 1, context.messages.length - 1); i >= 0; i--) {
      if (context.messages[i].role === role) {
        previous = context.messages[i].data;
        break;
      }
    }
    var result = await YeyuRisuRegexRuntime.run({
      data: text,
      scripts: scripts,
      mode: mode,
      context: {
        chatIndex: index,
        previousSameRole: previous,
        emotions: (context.state.assetContext && context.state.assetContext.emotions) || [],
      },
      cbsContext: risuSnapshotCBS(
        context.characterSnapshot,
        risuExecutionSessionView(context),
        context.state,
        Object.assign({}, options, {
          mode: mode,
          rmVar: mode === 'editdisplay' || mode === 'editprocess',
          trackHistory: !!options.history,
        })
      ),
      signal: context.signal,
    });
    context.assertLive();
    if (result.stopped) throw risuAbortError();
    risuApplyRegexEffects(context, result.effects);
    return result;
  }
  // A failed row of a batched regex request, as the single request for that row would have failed.
  function risuRegexRowFailure(result) {
    if (!result || !result.error) return risuAbortError();
    var detail = result.error;
    return new YeyuRisuRegexRuntime.Error(
      detail.code === 'RISU_REGEX_TIMEOUT' ? detail.code : 'RISU_REGEX_EXECUTION',
      detail.message,
      detail
    );
  }
  // Many rows of one mode in one Worker request, equivalent to risuRunRegex on each row in order: the
  // Worker applies each row's variable writes and injections before the next row, and the same
  // effects then reach this transaction in the same order. Row failures follow risuProcessScriptRows.
  async function risuRunRegexRows(context, rows, mode, onRowError) {
    var scripts = risuCardSources(context.char).regex,
      results = rows.map(function (row) {
        return risuRegexPassNeedsWorker(scripts, mode, row.text)
          ? null
          : { data: String(row.text), effects: [], diagnostics: [] };
      }),
      pending = [];
    results.forEach(function (result, index) {
      if (!result) pending.push(index);
    });
    if (pending.length) {
      risuRefreshMacroMessages(context);
      var view = risuExecutionSessionView(context),
        computed = await YeyuRisuRegexRuntime.runBatch({
          rows: pending.map(function (index) {
            var options = rows[index].options || {};
            return {
              data: String(rows[index].text),
              chatIndex: options.chatIndex == null ? -1 : options.chatIndex,
              position: risuCBSPosition(context.characterSnapshot, view, options),
            };
          }),
          scripts: scripts,
          mode: mode,
          firstMessage: context.openingText(),
          emotions: (context.state.assetContext && context.state.assetContext.emotions) || [],
          cbsContext: risuSnapshotCBS(context.characterSnapshot, view, context.state, {
            mode: mode,
            rmVar: mode === 'editdisplay' || mode === 'editprocess',
            trackHistory: rows.some(function (row) {
              return !!(row.options && row.options.history);
            }),
          }),
          // Without row isolation the first failure fails the pass, so rows after a timeout are not worth
          // running.
          stopAtTimeout: !onRowError,
          signal: context.signal,
        });
      context.assertLive();
      computed.forEach(function (result, offset) {
        results[pending[offset]] = result;
      });
    }
    return results.map(function (result, index) {
      if (!result || result.error || result.stopped) {
        var failure = risuRegexRowFailure(result);
        if (!onRowError) throw failure;
        onRowError(index, failure);
        return undefined;
      }
      risuApplyRegexEffects(context, result.effects);
      risuRecordRegexResult(context, result, rows[index].options && rows[index].options.history);
      return result.data;
    });
  }
  return { risuRunRegex, risuRunRegexRows, risuRecordRegexResult };
})();
