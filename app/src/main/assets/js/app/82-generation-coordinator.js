// ===== Generation coordinator =====
function generationAfterDataPayload(messages, extra) {
  var data = Object.assign({ prompt: messages, dryRun: false }, extra);
  // Existing Yeyu scripts may replace chat; both names must remain the same mutable prompt.
  Object.defineProperty(data, 'chat', {
    enumerable: true,
    get: function () {
      return this.prompt;
    },
    set: function (value) {
      this.prompt = value;
    },
  });
  return data;
}
function generationTypeForTarget(target) {
  var mode = String((target && target.mode) || '');
  return ['continue', 'regenerate', 'swipe', 'impersonate', 'quiet'].includes(mode) ? mode : 'normal';
}
// ===== Interface entries and Send Message =====
// The commands that start a chat generation from the interface, the send path and the shell they share.
var {
  runGenerationEntry,
  generateMessageSwipe,
  impersonateUser,
  regenerateLast,
  continueGeneration,
  sendMessage,
  acceptIncompleteAssistantBeforeUserSend,
  doSendMessage,
} = (function () {
  // Every entry that can start a generation takes the post-commit run its caller belongs to, so a
  // script running inside a tail can start the next generation without waiting for itself.
  // Interface entries pass nothing.
  function generationEntryDrainOptions(options) {
    return { postCommitRun: (options && options.postCommitRun) || null };
  }
  // The shell of a generation an entry starts once nothing else is generating: it aims the generation at
  // `target`, shows it as preparing, runs `run` and finishes the generation exactly once however `run` ends.
  // The entries differ only in these options:
  // - bind: false leaves binding the target to its session to doAPICall (the /trigger command);
  // - failed(error): handles a failed run and gives the entry's result; without it the error propagates.
  // The status line reads 「正在生成」 from here on, which is also what doAPICall shows.
  async function runGenerationEntry(target, session, run, options) {
    options = options || {};
    generationTarget = options.bind === false ? target : bindGenerationTargetOwnership(target, session);
    setGenerationState('preparing');
    try {
      return await run();
    } catch (error) {
      if (!options.failed) throw error;
      return options.failed(error);
    } finally {
      finishGeneration(target);
    }
  }
  // A failed interface generation tells the user why, unless the user stopped it.
  function reportGenerationEntryFailure(prefix, error) {
    if (!isGenerationCancelled(error)) {
      toast(prefix + error.message, 'err');
      console.error(error);
    }
    return false;
  }
  function refuseWhileGenerating() {
    if (refuseWhileChatClears()) return true;
    if (_generationState === 'idle') return false;
    toast('当前回复仍在生成', 'info');
    return true;
  }
  // The selected character and its active chat, or null after telling the user which one is missing.
  function activeGenerationChat() {
    const char = getChar();
    if (!char) {
      toast('请选择角色', 'err');
      return null;
    }
    const sess = getActiveSession(char.id);
    if (!sess) {
      toast('当前对话不可用', 'err');
      return null;
    }
    return { char: char, sess: sess };
  }
  async function generateMessageSwipe(messageIndex, options) {
    if (refuseWhileGenerating()) return false;
    const char = getChar();
    if (!char) return false;
    const sess = getActiveSession(char.id),
      msgs = sess && sess.msgs,
      index = Math.floor(Number(messageIndex));
    if (!msgs || index < 0 || !msgs[index] || msgs[index].role !== 'assistant' || msgs[index].opening === true) {
      toast('只能为当前最后一条普通回复生成新候选', 'info');
      return false;
    }
    const target = {
      charId: char.id,
      sessionId: sess.id,
      mode: 'swipe',
      messageIndex: index,
      messageSeq: msgs[index].seq,
    };
    return generateChatReply(
      sess,
      { target: target, history: msgs.slice(0, index), interactive: true },
      options,
      '新候选生成失败：'
    );
  }
  // Runs an interface entry's chat reply `request` for doAPICall. A failure puts back the reply bubble the
  // generation set out to rewrite (any mode but a new reply) and tells the user under `failurePrefix`.
  function generateChatReply(sess, request, options, failurePrefix) {
    // Read now: a Risu sendAIprompt resend turns the target into a new reply midway.
    const target = request.target,
      rewritesReply = target.mode !== 'new';
    return runGenerationEntry(
      target,
      sess,
      async function () {
        await doAPICall(Object.assign(request, generationEntryDrainOptions(options)));
        startStyleAuditForSession(target.charId, target.sessionId);
        return true;
      },
      {
        failed: function (error) {
          if (rewritesReply) restoreTargetBubble(target);
          return reportGenerationEntryFailure(failurePrefix, error);
        },
      }
    );
  }
  async function impersonateUser(additionalPrompt, options) {
    if (refuseWhileGenerating()) return false;
    const chat = activeGenerationChat();
    if (!chat) return false;
    const target = {
      charId: chat.char.id,
      sessionId: chat.sess.id,
      mode: 'impersonate',
      impersonationPromptOverride: String(additionalPrompt || '').trim(),
    };
    return runGenerationEntry(
      target,
      chat.sess,
      async function () {
        await doAPICall(Object.assign({ target: target, interactive: true }, generationEntryDrainOptions(options)));
        return true;
      },
      {
        failed: function (error) {
          return reportGenerationEntryFailure('扮演用户失败：', error);
        },
      }
    );
  }
  // 重新生成与继续生成都落在当前末尾的回复上；末尾是用户消息、还没有回复时，两者都改为补一条新回复。
  const REPLY_TAIL_GENERATION = {
    regenerate: { blocked: '当前末尾消息无法生成回复', failure: '重新生成失败：' },
    continue: { blocked: '当前末尾消息无法继续', failure: '续写失败：' },
  };
  async function generateOnReplyTail(mode, options) {
    if (refuseWhileGenerating()) return false;
    const char = getChar();
    if (!char) return false;
    const sess = getActiveSession(char.id),
      msgs = sess && sess.msgs;
    if (!msgs || !msgs.length) {
      toast('当前对话没有可生成的内容', 'info');
      return false;
    }
    const words = REPLY_TAIL_GENERATION[mode],
      tail = replyTailIndex(msgs),
      last = msgs[tail],
      replyMissing = last.role === 'user';
    if (!replyMissing && last.role !== 'assistant') {
      toast(words.blocked, 'info');
      return false;
    }
    // The request leaves hidden messages out, so the model would continue a text it cannot see.
    if (mode === 'continue' && last.hidden === true) {
      toast('要续写的这条消息已隐藏，请先取消隐藏', 'info');
      return false;
    }
    const target = replyMissing
        ? { charId: char.id, sessionId: sess.id, mode: 'new' }
        : { charId: char.id, sessionId: sess.id, mode: mode, messageIndex: tail, messageSeq: last.seq },
      request = { target: target, interactive: true };
    if (mode === 'regenerate') request.history = replyMissing ? msgs : msgs.slice(0, tail);
    return generateChatReply(sess, request, options, words.failure);
  }
  function regenerateLast(options) {
    return generateOnReplyTail('regenerate', options);
  }
  function continueGeneration(options) {
    return generateOnReplyTail('continue', options);
  }
  async function sendMessage(options) {
    if (refuseWhileGenerating()) return false;
    const content = $('send_textarea').value.trim();
    if (!content) return;
    if (!activeGenerationChat()) return false;
    if (content.charAt(0) === '/') return await executeStscriptFromChat(content);
    return await doSendMessage(content, options);
  }

  function acceptIncompleteAssistantBeforeUserSend(char, sess) {
    var messages = sess && Array.isArray(sess.msgs) ? sess.msgs : [],
      tail = replyTailIndex(messages),
      target = messages[tail];
    if (!target || target.role !== 'assistant' || !messageIsIncomplete(target)) return { changed: false };
    var beforeIncomplete = target.incomplete,
      hadIncomplete = Object.prototype.hasOwnProperty.call(target, 'incomplete'),
      beforeMeta = target.generationMeta;
    delete target.incomplete;
    var meta = beforeMeta;
    if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
      meta = Object.assign({}, meta);
      target.generationMeta = meta;
      ['incomplete', 'interruptionReason', 'interruptionStatus', 'interruptionDetail', 'sourceDraftId'].forEach(
        function (key) {
          delete meta[key];
        }
      );
      if (!Object.keys(meta).length) delete target.generationMeta;
    }
    var afterMeta = target.generationMeta;
    return {
      changed: true,
      messageIndex: tail,
      rollback: function () {
        if (target.incomplete !== undefined || target.generationMeta !== afterMeta) return;
        if (hadIncomplete) target.incomplete = beforeIncomplete;
        if (beforeMeta === undefined) delete target.generationMeta;
        else target.generationMeta = beforeMeta;
      },
    };
  }
  // A send that failed before its reply was requested. An incomplete reply it accepted is restored while
  // nothing was saved yet, and the composer gets its text back unless the message was saved.
  function abandonUserTurn(chat, turn, error) {
    var char = chat.char,
      sess = chat.sess;
    if (!turn.submittedMessage && turn.acceptedIncomplete.rollback) {
      turn.acceptedIncomplete.rollback();
      StoryDirection.reconcile(sess, sess.msgs);
    }
    turn.releaseOperation();
    let input = $('send_textarea');
    if (input && D.currentCharId === char.id && getActiveSession(char.id) === sess) {
      if (!turn.submittedMessage) input.value = turn.sourceContent;
      else if (String(input.value || '').trim() === turn.sourceContent) input.value = '';
      input.dispatchEvent(new Event('input'));
    }
    renderChat();
    finishGeneration(turn.target);
    if (!isGenerationCancelled(error))
      toast(
        (turn.submittedMessage ? '消息已保存，但后续脚本失败：' : '卡片输入脚本或消息保存失败，尚未发送：') +
          String((error && error.message) || error),
        'err'
      );
    return false;
  }
  function clearSentComposerText(sourceContent) {
    let input = $('send_textarea');
    if (input && String(input.value || '').trim() === sourceContent) {
      input.value = '';
      input.style.height = 'auto';
      requestAnimationFrame(syncComposerMetrics);
    }
  }
  async function doSendMessage(content, options) {
    if (_generationState !== 'idle') return false;
    if (blockGenerationDuringStorageReadOnly()) return false;
    const chat = activeGenerationChat();
    if (!chat) return false;
    const char = chat.char,
      sess = chat.sess;
    content = String(content || '').trim();
    // sourceContent is what the composer held; content becomes what card send intercepts made of it.
    var target = { charId: char.id, sessionId: sess.id, mode: 'new' },
      turn = {
        target: target,
        sourceContent: content,
        acceptedIncomplete: { changed: false },
        submittedMessage: null,
        releaseOperation: null,
      };
    playSound('send');
    askForReplyNotice();
    generationTarget = bindGenerationTargetOwnership(target, sess);
    followChatBottomForSend();
    turn.releaseOperation = beginGenerationSessionOperation(target, sess);
    setGenerationStatusLabel('正在生成回复');
    setGenerationState('preparing');
    try {
      await awaitGenerationPostCommit(sess, abortController?.signal, generationEntryDrainOptions(options));
      assertGenerationTargetOwnership(target, sess);
      activateGenerationEpoch(target, sess);
      turn.acceptedIncomplete = acceptIncompleteAssistantBeforeUserSend(char, sess);
      if (turn.acceptedIncomplete.changed) StoryDirection.reconcile(sess, sess.msgs);
      await completionPresetAwaitRuntime();
      assertGenerationTargetOwnership(target, sess);
      var interceptResult = await cardFrontendRoundBeforePrompt(target, {
        type: 'normal',
        interactive: true,
        pendingContent: content,
        signal: function () {
          return abortController?.signal;
        },
        check: function () {
          assertGenerationTargetOwnership(target, sess);
        },
      });
      if (interceptResult && typeof interceptResult === 'object') {
        content = String(interceptResult.content == null ? content : interceptResult.content);
        if (interceptResult.deleted === true) {
          target.replyOutcome = 'none';
          turn.releaseOperation();
          finishGeneration(target);
          return true;
        }
      }
      assertGenerationTargetOwnership(target, sess);
      // As in SillyTavern, scripts hear of the message before it is on the page.
      var owner = {
        char: char,
        session: sess,
        saved: function (message) {
          turn.submittedMessage = message;
          assertGenerationTargetOwnership(target, sess);
          refreshCardScriptLibraryContext(char, sess);
          return broadcastSentMessageEvent('MESSAGE_SENT', sess, message);
        },
      };
      if (isRisuCharacter(char)) {
        var risuInput = await risuPrepareInput(char, sess, content, target);
        assertGenerationTargetOwnership(target, sess);
        await saveMsg(
          'user',
          content,
          { risu: { source: content, text: risuInput, template: target.risuInputTemplate } },
          owner
        );
      } else await saveMsg('user', content, null, owner);
      assertGenerationTargetOwnership(target, sess);
      await presetTaskCall('onUserMessage', {
        characterId: char.id,
        sessionId: sess.id,
        message: turn.submittedMessage,
      });
      assertGenerationTargetOwnership(target, sess);
      clearSentComposerText(turn.sourceContent);
      await qrPerformAuto('executeOnUser', { current: () => !cardFrontendEventElsewhere({ session: sess }) });
      assertGenerationTargetOwnership(target, sess);
      // Quick replies in ST are the first USER_MESSAGE_RENDERED listener, so executeOnUser runs before it.
      await broadcastSentMessageEvent('USER_MESSAGE_RENDERED', sess, turn.submittedMessage);
      assertGenerationTargetOwnership(target, sess);
    } catch (error) {
      return abandonUserTurn(chat, turn, error);
    }
    try {
      if (turn.acceptedIncomplete.changed) renderChat();
      await markStreamDraftsStaleForSession(char.id, sess.id, 'base_changed');
      assertGenerationTargetOwnership(target, sess);
    } catch (error) {
      turn.releaseOperation();
      finishGeneration(target);
      if (!isGenerationCancelled(error)) toast('发送准备失败：' + String((error && error.message) || error), 'err');
      return false;
    }
    turn.releaseOperation();
    try {
      await doAPICall({ target: target, interactive: true, submittedMessage: turn.submittedMessage });
      startStyleAuditForSession(target.charId, target.sessionId);
      return true;
    } catch (e) {
      return reportGenerationEntryFailure('发送失败：', e);
    } finally {
      finishGeneration(target);
    }
  }
  async function broadcastSentMessageEvent(eventKey, sess, message) {
    var index = sess.msgs.indexOf(message);
    if (index < 0) return;
    await cardFrontendAwaitBroadcastEvent(CARD_FRONTEND_TAVERN_EVENT_VALUES[eventKey], [index], {
      signal: abortController?.signal,
      session: sess,
    });
  }
  return {
    runGenerationEntry,
    generateMessageSwipe,
    impersonateUser,
    regenerateLast,
    continueGeneration,
    sendMessage,
    acceptIncompleteAssistantBeforeUserSend,
    doSendMessage,
  };
})();
function isGenerationCancelled(error) {
  if (_generationState === 'stopping') return true;
  return (
    !!(error && (error.name === 'AbortError' || error.message === '已取消')) ||
    !!(abortController && abortController.signal && abortController.signal.aborted)
  );
}
var finishGeneration = (function () {
  // A finish that must do nothing: its epoch already finished or was replaced, or another target owns
  // the generation.
  function generationFinishSuperseded(target, epoch, epochSession) {
    if (
      epoch &&
      (_generationFinishedEpochs.get(epochSession) === epoch || _generationSessionEpochs.get(epochSession) !== epoch)
    )
      return true;
    return !!(generationTarget && generationTarget !== target);
  }
  // The release of the session operation that carries the GENERATION_ENDED broadcast, or null when the
  // session is gone or was replaced (then nothing is broadcast).
  function beginGenerationFinishEvent(target, session) {
    try {
      if (session) return beginGenerationSessionOperation(target, session);
    } catch (error) {
      // A replaced session skips the finish broadcast; anything else is a real fault worth seeing.
      if (!error || error.code !== 'generation_session_replaced')
        console.error('[generation] finish ownership check failed', error);
    }
    return null;
  }
  // The end tail joins the post-commit run of the same epoch, or runs on its own.
  function generationEndRun(target, session, epoch) {
    var postRun = session && _generationPostCommitRuns.get(session);
    return postRun && postRun.epoch === epoch
      ? postRun
      : { target: target, epoch: epoch, controller: new AbortController() };
  }
  // Queues the tail that tells card scripts the generation ended, behind the reply's post-commit work when
  // there is any: preset after-AI if the reply still owes it, then GENERATION_ENDED unless they have been told, and
  // the script library's commit notice, then a card rerender.
  function queueGenerationEndedTail(target, session, endRun, finishEvent) {
    var pendingCommitTask = session ? _generationPostCommitTasks.get(session) : target && target.postCommitTask,
      hadPostCommitTask = !!pendingCommitTask;
    return queueGenerationPostCommitTask(
      target,
      session,
      async function (waitOptions) {
        if (hadPostCommitTask && !target.presetAfterAiQueued && cardFrontendRoundHasReply(target)) {
          target.presetAfterAiQueued = true;
          await generationTailBoundedWork(
            function () {
              return notifyPresetTaskAfterAi(target, waitOptions);
            },
            endRun,
            '预设 after-AI'
          );
        }
        var endController = endRun.controller;
        if (!waitOptions.current()) return;
        await generationBoundedWork(
          async function () {
            if (finishEvent) await announceGenerationEnded(target, session, endController.signal);
            if (waitOptions.current()) cardScriptLibraryGenerationCommitted(target);
          },
          endController,
          undefined,
          '生成结束事件'
        );
      },
      {
        run: endRun,
        owner: target && { charId: target.charId, sessionId: target.sessionId, epoch: endRun.epoch },
        after: pendingCommitTask,
        queue: hadPostCommitTask,
        reportSkip: hadPostCommitTask,
        settled: function (waitOptions) {
          if (hadPostCommitTask && waitOptions.current()) {
            requestCardScriptRerender(rrKey(target));
          }
        },
      }
    );
  }
  function finishGeneration(target) {
    var finishSession = generationSessionForTarget(target),
      epoch = target && target.epoch,
      epochSession = (target && _generationTargetOwnership.get(target)?.session) || finishSession;
    if (generationFinishSuperseded(target, epoch, epochSession)) return;
    if (epoch && epochSession) _generationFinishedEpochs.set(epochSession, epoch);
    settleReplyStatus(target);
    closePendingSwipe();
    var endRun = generationEndRun(target, finishSession, epoch);
    hostPromptFinish(finishSession);
    var releaseFinishEvent = beginGenerationFinishEvent(target, finishSession),
      live = chatViewportTargetVisible(target),
      refreshDraftRecovery = streamDraftHolds(_activeStreamDraft);
    if (generationTarget === target) generationTarget = null;
    ++_streamPaintEpoch;
    var o = _activeStreamTarget || target;
    _activeStreamRepaint = null;
    closeStreamReply();
    _activeStreamTarget = null;
    abortController = null;
    if (live) {
      clearStreamCursors();
      removeStreamRow();
    }
    releaseViewportState(_activeViewportState);
    _activeViewportState = null;
    // The GENERATION_ENDED tail is registered before the state goes idle, so the round preview only catches up once
    // card scripts have heard the end (62 cardEventGenerationActive).
    var generationEndedTask = queueGenerationEndedTail(target, finishSession, endRun, releaseFinishEvent);
    setGenerationState('idle');
    refreshComposerImageButton();
    syncRisuExecutionSessions();
    var flushed = false;
    if (live) flushed = flushDeferredCardScriptRerender(o);
    else clearDeferredCardScriptRerender(o);
    if (live && !flushed && refreshDraftRecovery) renderChat();
    requestAnimationFrame(syncComposerMetrics);
    if (releaseFinishEvent) generationEndedTask.catch(function () {}).finally(releaseFinishEvent);
  }
  return finishGeneration;
})();
async function notifyPresetTaskAfterAi(target, options) {
  await presetTaskCall(
    'onAfterAi',
    {
      characterId: (target && target.charId) || '',
      sessionId: (target && target.sessionId) || '',
      messageIndex: target && target.messageIndex,
    },
    options
  );
}
// Decided by status and interruption kind, never by wording: gateways and CDNs (502/504/520/524) fail
// transiently as often as origin servers do, and rewording a message must not change retry policy.
var GENERATION_RETRY_DELAYS_MS = [1500, 3000, 6000];
var requestGenerationWithRetry = (function () {
  function isInitialRetryableError(error) {
    var status = Math.floor(Number(error && error.status) || 0);
    if (status) return status === 429 || status === 408 || status >= 500;
    var interruption = generationInterruptionKind(error && error.interruptionReason);
    return !!(interruption && interruption.retry);
  }
  function waitForGenerationRetry(delayMs, signal) {
    function cancelled() {
      return isGenerationCancelled() || (signal && signal.aborted);
    }
    if (cancelled()) return Promise.reject(cardFrontendGenerationAbortError('已取消'));
    if (!delayMs || delayMs <= 0) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      function settle(error) {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
        if (error) reject(error);
        else resolve();
      }
      function onAbort() {
        settle(cardFrontendGenerationAbortError('已取消'));
      }
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      var timer = setTimeout(function () {
        settle(cancelled() ? cardFrontendGenerationAbortError('已取消') : null);
      }, delayMs);
    });
  }
  async function requestGenerationWithRetry(requestMessages, requestTarget, segmentOptions) {
    var retrySignal =
        (segmentOptions && segmentOptions.controller && segmentOptions.controller.signal) ||
        (abortController && abortController.signal) ||
        null,
      retries = 0,
      maxRetries = GENERATION_RETRY_DELAYS_MS.length;
    while (true) {
      try {
        return await callDeepSeek(requestMessages, requestTarget, segmentOptions);
      } catch (error) {
        var retryable =
          !error?.noRetry && !isGenerationCancelled(error) && retries < maxRetries && isInitialRetryableError(error);
        if (!retryable) throw error;
        var delayMs = Number(GENERATION_RETRY_DELAYS_MS[retries]) || 0;
        retries++;
        toast('连接未成功，正在第 ' + retries + '/' + maxRetries + ' 次重试…', 'info');
        await waitForGenerationRetry(delayMs, retrySignal);
        if (isGenerationCancelled()) throw cardFrontendGenerationAbortError('已取消');
      }
    }
  }
  return requestGenerationWithRetry;
})();
function mergeContinuationContent(base, addition) {
  return joinContinuationText(base, addition);
}
// ===== doAPICall =====
// One chat generation from target to committed reply, with the one-shot auto-continuation of a cut-off reply.
var doAPICall = (function () {
  function isTruncatedFinishReason(finishReason) {
    var reason = String(finishReason || '').toLowerCase();
    return reason === 'length' || !!providerInterceptedFinishReason(reason);
  }
  function canAutoContinueTruncation(target) {
    return !!(
      D &&
      D.settings &&
      D.settings.autoContinueOnTruncation === true &&
      target &&
      !target.autoContinuationUsed &&
      ['new', 'regenerate', 'swipe', 'continue'].includes(String(target.mode || 'new'))
    );
  }
  function resolveAutoContinueNudgeText(partialContent) {
    var raw = activeCompletionPresetRaw(D.settings),
      template = String((raw && raw.continue_nudge_prompt) || DEFAULT_CONTINUATION_POST_HISTORY_TPL || '').trim();
    return presetContinuationNudge(template, partialContent);
  }
  function buildAutoContinueMessages(prompt, partialContent) {
    var next = prompt.messages.slice(),
      controls = prompt.built.continuationControls,
      assistant = controls && controls.find((row) => row.identifier === 'continueTarget'),
      index = assistant
        ? next.findLastIndex((row) => row.role === 'assistant' && row.content === assistant.content)
        : -1;
    if (index >= 0) {
      var combined = mergeContinuationContent(assistant.content, partialContent);
      next[index] = Object.assign({}, next[index], { content: combined });
      var nudgeRow = controls.find((row) => row.identifier === 'continueNudge'),
        template = prompt.built.continuationNudgeTemplate;
      if (
        nudgeRow &&
        template?.includes('{{lastChatMessage}}') &&
        nudgeRow.content === presetContinuationNudge(template, assistant.content)
      ) {
        var nudgeIndex = next.findIndex(
          (row, i) => i > index && row.role === 'user' && row.content === nudgeRow.content
        );
        if (nudgeIndex >= 0)
          next[nudgeIndex] = Object.assign({}, next[nudgeIndex], {
            content: presetContinuationNudge(template, combined),
          });
      }
      return next;
    }
    // A preset can omit the history slot. A script may instead have replaced the assembled turn.
    if (controls && !assistant) partialContent = mergeContinuationContent(prompt.baseText, partialContent);
    next.push({ role: 'assistant', content: partialContent });
    var nudge = resolveAutoContinueNudgeText(partialContent);
    if (nudge) next.push({ role: 'user', content: nudge });
    return next;
  }
  // The continued segment's result carries every field forward; only the fields both segments
  // contribute to are combined.
  function mergeAutoContinuationResult(first, second) {
    var added = String(second.content || ''),
      mergedContent = String(first.content || '');
    if (added.trim()) mergedContent = mergeContinuationContent(mergedContent, added);
    return Object.assign({}, first, second, {
      content: mergedContent,
      display: cleanDisplayText(mergedContent, 'assistant'),
      reasoning: joinReasoningText(first.reasoning, second.reasoning),
      reasoningMs: (Number(first.reasoningMs) || 0) + (Number(second.reasoningMs) || 0),
      providerContent: mergeContinuationContent(
        String(first.providerContent || ''),
        String(second.providerContent || '')
      ),
      reasoningCollapsed:
        second.reasoningCollapsed !== undefined ? second.reasoningCollapsed : first.reasoningCollapsed,
      usage: mergeUsageTotals(first.usage || null, second.usage || null),
      finishReason: second.finishReason || '',
      streamed: !!(first.streamed || second.streamed),
      streamDraftId: second.streamDraftId || first.streamDraftId || '',
    });
  }

  // What one doAPICall shares with the steps it hands work to: its target and chat, the controller that
  // cancels it, the token relay to card frames and how a failure is kept as an interrupted draft.
  function apiGenerationCall(target) {
    var call = {
      target: target,
      externalController: null,
      tokenRelay: null,
      // What the reply had said when it last called tools; the part being requested now follows it.
      said: null,
      // A part of the reply together with what came before its latest calls.
      whole: function (part) {
        return call.said && part ? mergeAutoContinuationResult(call.said, part) : part;
      },
      controller: function () {
        return call.externalController || (abortController && abortController.signal ? abortController : null);
      },
      checkCancelled: function () {
        var controller = call.controller();
        if (controller && controller.signal.aborted) throw cardFrontendGenerationAbortError('已取消');
      },
      finishTokens: function () {
        if (!call.tokenRelay) return null;
        var delivered = call.tokenRelay.finish();
        call.tokenRelay = null;
        return delivered;
      },
      // Always throws: first keeps what arrived, `reply` or the partial result the error carries. A streamed
      // draft this generation owns is saved as an interrupted reply; an impersonation goes to the composer.
      saveInterruption: async function (error, reply) {
        if (!error || typeof error !== 'object') error = new Error(String(error || '生成中断'));
        reply = call.whole(reply || error.partialResult) || call.said;
        if (target.mode === 'impersonate' && reply && reply.display) offerImpersonation(target, reply.display);
        if (_activeStreamDraft && streamDraftOwnedByGeneration(_activeStreamDraft, target)) {
          var saved = await autoSaveInterruptedStreamDraft(target, error, reply, call.finishTokens());
          if (saved.saved) error.autoSavedIncomplete = true;
        }
        throw error;
      },
    };
    return call;
  }
  // The composer is shared by every conversation, so the text only goes in while its own one is on screen.
  // False when the reader has moved on and it was dropped.
  function offerImpersonation(target, text) {
    if (!chatViewportTargetVisible(target)) {
      if (text) toast('你已离开那个对话，代拟的文字没有填入输入框', 'info');
      return false;
    }
    var input = $('send_textarea');
    if (input) {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return true;
  }
  // A failed first request whose partial reply auto-continuation may finish instead of failing the turn.
  function autoContinuablePartialReply(error, target) {
    return (
      !isGenerationCancelled(error) &&
      canAutoContinueTruncation(target) &&
      error &&
      !error.status &&
      (generationInterruptionKind(error.interruptionReason) || {}).autoContinue &&
      error.partialResult &&
      String(error.partialResult.content || '').trim()
    );
  }
  // The provider's reply, with the tools it calls run in between (71) until it has nothing more to call.
  async function requestApiGenerationReply(call, options) {
    var target = call.target,
      raw = activeCompletionPresetRaw(),
      part = await requestReplyPart(call);
    while (part.toolCalls && target.toolCallRounds < functionToolsRecurseLimit(raw) && !isGenerationCancelled()) {
      target.toolCallRounds++;
      if (await runReplyToolCalls(call, part)) {
        part = null;
        break;
      }
      call.promptBuild = await buildApiGenerationPrompt(call, options);
      call.checkCancelled();
      await prepareReplyPart(call, raw);
      part = await requestReplyPart(call);
    }
    var result = part ? call.whole(part) : call.said;
    // Calls that were not followed up do not cut the reply short.
    if (/^(?:tool_calls|function_call)$/.test(result.finishReason)) result.finishReason = 'stop';
    if (target.toolCalls.length) result.streamed = true;
    return result;
  }
  // The tools and earlier calls the next request of this reply takes along.
  async function prepareReplyPart(call, raw) {
    var target = call.target,
      rounds = target.toolCalls.length ? target.toolCalls : null;
    call.requestOptions.functionTools = await functionToolsForRequest(
      target.mode,
      raw,
      functionToolsRoute(),
      call.controller()?.signal
    );
    call.checkCancelled();
    if (!rounds) return;
    Object.assign(call.requestOptions, {
      toolRounds: rounds,
      skipPrefill: true,
      autoContinueBase: call.said.content,
      autoContinueReasoning: call.said.reasoning || '',
    });
    call.tokenRelay.continueFrom(call.said.providerContent, mergeContinuationContent);
    setGenerationStatusLabel('正在生成回复');
    noteGenerationWait('');
  }
  // Runs what the model called and keeps the record with the reply, on the page and in its draft, before going on.
  // True when a stealth tool ended the reply there, as in SillyTavern.
  async function runReplyToolCalls(call, part) {
    var target = call.target,
      signal = call.controller().signal,
      route = functionToolsRoute();
    setGenerationState('preparing');
    var outcome = await functionToolsRun(part.toolCalls, {
      signal: signal,
      reasoning: part.reasoning,
      onStart: noteGenerationWait,
    });
    noteGenerationWait('');
    if (outcome.invocations.length)
      target.toolCalls.push(functionToolRecord(part.content, outcome.invocations, route, part.thinkingBlocks));
    call.said = Object.assign({}, call.whole(part));
    delete call.said.toolCalls;
    delete call.said.thinkingBlocks;
    var draft = checkpointStreamDraft(target, call.sess, call.said.content, {
      state: outcome.stopped ? 'cancelled' : 'streaming',
      stopReason: outcome.stopped ? 'user_cancelled' : '',
      force: true,
    });
    // A reply that said nothing yet has its first draft here; the commit takes it along.
    if (draft) call.said.streamDraftId = draft.draftId;
    if (outcome.stopped) await call.saveInterruption(cardFrontendGenerationAbortError('已取消'), null);
    if (outcome.invocations.length) await announceReplyToolCalls(call, outcome.invocations, signal);
    call.checkCancelled();
    if (!outcome.stealthCalls.length) return false;
    if (outcome.errors.length)
      toast(
        '工具执行失败：' + functionToolDisplayName(outcome.errors[0].cause) + '，' + outcome.errors[0].message,
        'err'
      );
    return true;
  }
  async function announceReplyToolCalls(call, invocations, signal) {
    var options = { signal: signal, session: call.sess };
    await cardFrontendAwaitBroadcastEvent(
      CARD_FRONTEND_TAVERN_EVENT_VALUES.TOOL_CALLS_PERFORMED,
      [invocations],
      options
    );
    paintToolRound(call.target, call.said.content, call.said.reasoning);
    await cardFrontendAwaitBroadcastEvent(
      CARD_FRONTEND_TAVERN_EVENT_VALUES.TOOL_CALLS_RENDERED,
      [invocations],
      options
    );
  }
  // One request of the reply. One cut off by length, or by an interruption auto-continuation covers, is
  // continued once and merged.
  async function requestReplyPart(call) {
    var target = call.target,
      result,
      interruptedError = null;
    try {
      result = await requestGenerationWithRetry(call.promptBuild.messages, target, call.requestOptions);
    } catch (error) {
      if (!autoContinuablePartialReply(error, target)) await call.saveInterruption(error);
      result = error.partialResult;
      interruptedError = error;
    }
    if (
      result &&
      !isGenerationCancelled() &&
      !result.toolCalls &&
      canAutoContinueTruncation(target) &&
      String(result.content || '').trim() &&
      (interruptedError || isTruncatedFinishReason(result.finishReason))
    )
      result = await autoContinueApiGenerationReply(call, result, interruptedError);
    return result;
  }
  async function autoContinueApiGenerationReply(call, result, interruptedError) {
    var target = call.target;
    target.autoContinuationUsed = true;
    toast('回复异常中断，正在自动补写一次…', 'info');
    var whole = call.whole(result);
    call.tokenRelay.continueFrom(whole.providerContent, mergeContinuationContent);
    var continuationMessages = buildAutoContinueMessages(call.promptBuild, result.content),
      continuationOptions = Object.assign({}, call.requestOptions, {
        skipPrefill: true,
        functionTools: null,
        autoContinueBase: whole.content,
        autoContinueReasoning: whole.reasoning || '',
      });
    try {
      var continuedResult = await requestGenerationWithRetry(continuationMessages, target, continuationOptions);
      if (String(continuedResult.finishReason).toLowerCase() === 'refusal')
        throw Object.assign(new Error('模型拒绝了自动补写'), { finishReason: 'refusal' });
      if (!String(continuedResult.content || '').trim()) throw new Error('补写未返回正文');
      return mergeAutoContinuationResult(result, continuedResult);
    } catch (continueError) {
      return keepReplyAfterFailedAutoContinue(call, result, interruptedError, autoContinueFailure(continueError));
    }
  }
  function autoContinueFailure(error) {
    var refused = String(error?.finishReason || '').toLowerCase() === 'refusal',
      cancelled = isGenerationCancelled(error);
    return {
      error: error,
      refused: refused,
      cancelled: cancelled,
      partial: error?.partialResult,
      interruption:
        !refused && !cancelled && error && (error.interruptionReason || error.status)
          ? generationInterruption(error, 'error')
          : null,
      notice: refused
        ? '自动补写被模型拒绝，已保留已生成内容'
        : '自动补写未成功，已保留已生成内容：' + String(error?.message || error || '未知错误'),
    };
  }
  // A failed auto-continuation keeps the reply generated so far, merged with any partial continuation
  // unless the model refused. A cancellation or interruption still saves the draft and fails the turn,
  // and so does the interruption that started the continuation.
  async function keepReplyAfterFailedAutoContinue(call, result, interruptedError, failure) {
    var target = call.target,
      draft = streamDraftOwnedByGeneration(_activeStreamDraft, target) ? _activeStreamDraft : null;
    if (failure.refused) {
      call.tokenRelay.discardSegment();
      if (draft) checkpointStreamDraft(target, call.sess, call.whole(result).content, { draft: draft, force: true });
    } else if (failure.partial) {
      result = mergeAutoContinuationResult(
        result,
        Object.assign({}, failure.partial, { finishReason: result.finishReason })
      );
    }
    if (failure.cancelled || failure.interruption) {
      var stopReason = failure.cancelled ? 'user_cancelled' : failure.interruption.kind;
      if (!draft || !failure.cancelled)
        draft = checkpointStreamDraft(target, call.sess, call.whole(result).content, {
          draft: draft,
          state: streamDraftStateForReason(stopReason),
          stopReason: stopReason,
          force: true,
        });
      await call.saveInterruption(failure.error, result);
    }
    if (draft) result.streamDraftId = draft.draftId;
    toast(failure.notice, 'info');
    if (interruptedError) await call.saveInterruption(interruptedError, result);
    return result;
  }
  // Settles the character, chat and reply the generation aims at, once earlier post-commit work and the
  // card round-start events are through.
  async function aimApiGeneration(call, options) {
    var target = call.target;
    call.externalController = options.controller && options.controller.signal ? options.controller : null;
    call.char = generationTargetCharacter(target);
    call.checkCancelled();
    if (!call.char) throw new Error('未选择角色');
    var sess = generationSessionForTarget(target);
    call.sess = sess;
    if (!sess) throw new Error('当前对话不可用');
    await awaitGenerationPostCommit(sess, call.controller()?.signal, options);
    assertGenerationTargetOwnership(target, sess);
    activateGenerationEpoch(target, sess);
    var targetsExistingReply = ['continue', 'regenerate', 'swipe'].includes(target.mode);
    if (targetsExistingReply) resolveGenerationTargetMessage(target, sess);
    if (
      target.mode === 'swipe' &&
      (target.messageIndex !== replyTailIndex(sess.msgs) || sess.msgs[target.messageIndex].opening === true)
    )
      throw new Error('只能为当前最后一条普通回复生成新候选');
    await cardFrontendRoundBeforePrompt(target, {
      type: generationTypeForTarget(target),
      interactive: options.interactive === true,
      submittedMessage: options.submittedMessage,
      signal: function () {
        return call.controller()?.signal;
      },
      check: call.checkCancelled,
    });
  }
  // The prompt over the conversation as it is now: scripts and tools may have changed it since the last one, and moved
  // the reply this generation is aimed at.
  function buildApiGenerationPrompt(call, options) {
    var target = call.target,
      sess = call.sess,
      signal = (call.controller() || new AbortController()).signal,
      history = options.history || sess.msgs;
    if (['continue', 'regenerate', 'swipe'].includes(target.mode)) resolveGenerationTargetMessage(target, sess);
    if (target.mode === 'regenerate' || target.mode === 'swipe') history = sess.msgs.slice(0, target.messageIndex);
    return assembleGenerationPrompt(call.char, sess, history, target, {
      signal: signal,
      interactive: options.interactive === true,
      history: options.history,
    });
  }
  function apiGenerationRequestOptions(call, interactive, promptSignal) {
    var requestOptions = {
      tokenRelay: call.tokenRelay,
      deferCommit: true,
      route: call.target.mode === 'impersonate' ? 'impersonate' : 'chat',
      controller: call.externalController,
    };
    if (interactive)
      requestOptions.beforeRequest = function (body) {
        return cardFrontendAwaitBroadcastEvent(
          CARD_FRONTEND_TAVERN_EVENT_VALUES.CHAT_COMPLETION_SETTINGS_READY,
          [body],
          {
            signal: promptSignal,
            session: call.sess,
          }
        );
      };
    return requestOptions;
  }
  async function finishImpersonation(call, result, signal) {
    var target = call.target,
      text = String(result.display || '');
    target.replyOutcome = 'none';
    if (offerImpersonation(target, text)) {
      target.replyOutcome = 'saved';
      if (result.streamed) announceGenerationEnded(target, call.sess);
      await cardFrontendAwaitBroadcastEvent(CARD_FRONTEND_TAVERN_EVENT_VALUES.IMPERSONATE_READY, [text], {
        signal: signal,
      });
    }
    publishUsage(result.usage || null, target);
    scheduleTokensBar(call.char);
    return text;
  }
  // A stealth tool was all there was: nothing is said, and a reply that was to be rewritten stays as it is.
  function endWithoutReply(target, result) {
    target.replyOutcome = 'none';
    if (target.mode !== 'new') restoreTargetBubble(target);
    publishUsage(result.usage || null, target);
    return '';
  }
  async function doAPICall(options) {
    setGenerationStatusLabel('正在生成');
    options = options || {};
    var target = options.target || generationTarget,
      ownedSession = generationSessionForTarget(target);
    if (!ownedSession) throw new Error('当前对话不可用');
    bindGenerationTargetOwnership(target, ownedSession);
    // A card may send again within the same generation; the last request decides how it ended.
    delete target.replyOutcome;
    target.toolCalls = [];
    target.toolCallRounds = 0;
    var releaseApiOperation = beginGenerationSessionOperation(target, ownedSession),
      call = apiGenerationCall(target);
    try {
      await completionPresetAwaitRuntime();
      _qrWiQueue = [];
      await aimApiGeneration(call, options);
      var promptController = call.controller() || { signal: new AbortController().signal };
      call.promptBuild = await buildApiGenerationPrompt(call, options);
      call.checkCancelled();
      target.wbMetrics = call.promptBuild.built.worldBookMetrics;
      var baseText = call.promptBuild.baseText,
        manualContinuation = target.mode === 'continue';
      call.tokenRelay = cardFrontendStreamTokenRelay(100);
      call.requestOptions = apiGenerationRequestOptions(call, options.interactive === true, promptController.signal);
      await prepareReplyPart(call, activeCompletionPresetRaw());
      var result = await requestApiGenerationReply(call, options);
      if (isGenerationCancelled() || call.controller()?.signal.aborted) {
        if (target.mode !== 'impersonate' && result.content)
          checkpointStreamDraft(target, call.sess, result.content, {
            state: 'cancelled',
            stopReason: 'user_cancelled',
            force: true,
          });
        await call.saveInterruption(cardFrontendGenerationAbortError('已取消'), result);
      }
      if (target.mode === 'impersonate') {
        call.finishTokens();
        return await finishImpersonation(call, result, promptController.signal);
      }
      if (!String(result.content || '').trim() && !target.toolCalls.length) return endWithoutReply(target, result);
      // 手动续写的回复接在原文后面，对外交回的是合并后的整段正文。
      var committed = await commitGeneratedResponse(
        target,
        result.content,
        Object.assign({}, result, {
          continuedBase: manualContinuation ? baseText : undefined,
          toolCalls: target.toolCalls,
          streamTokensDelivered: call.finishTokens(),
        })
      );
      call.checkCancelled();
      assertGenerationTargetOwnership(target, call.sess);
      if (options.interactive === true) Promise.resolve(target.replyShown).then(() => playSound('done'));
      if (!target.postCommitTask && !target.presetAfterAiQueued) await notifyPresetTaskAfterAi(target);
      return risuAfterGeneration(target, options, manualContinuation ? committed : result.display);
    } finally {
      if (call.tokenRelay) call.tokenRelay.close();
      releaseApiOperation();
    }
  }
  return doAPICall;
})();

function handleKey(e) {
  // 输入法的 Enter 是换行，不再因为键盘动作误发消息；桌面端可用 Ctrl/Cmd+Enter 明确发送。
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
    e.preventDefault();
    sendMessage();
  }
  // Ctrl+Up: edit last user message
  if (e.ctrlKey && e.key === 'ArrowUp') {
    e.preventDefault();
    var char = getChar();
    if (!char) return;
    var msgs = getMsgs(char.id);
    for (var i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') {
        editMessage(i);
        return;
      }
    }
  }
}

// ===== Continuation formatting =====
function joinContinuationText(base, addition) {
  // A continuation joins directly (no paragraph break) when the text so far leaves a Chinese quote, a
  // full-width parenthesis, emphasis or a code fence open, or stops mid-sentence.
  function continuationJoinsDirectly(text) {
    var clean = String(text || '').replace(/\\[\s\S]/g, ''),
      quoteDepth = 0,
      parenDepth = 0;
    for (var i = 0; i < clean.length; i++) {
      var ch = clean[i];
      if (ch === '“') quoteDepth++;
      else if (ch === '”' && quoteDepth > 0) quoteDepth--;
      else if (ch === '（') parenDepth++;
      else if (ch === '）' && parenDepth > 0) parenDepth--;
    }
    var fenceParts = clean.split(String.fromCharCode(96, 96, 96)),
      withoutFences = fenceParts.join(''),
      odd = (source, pattern) => (source.match(pattern) || []).length % 2 === 1,
      last = clean.trimEnd(),
      endsWithTerminal = /[。！？!?…](?:[。！？!?…])?$/.test(last.replace(/[”’」』）》】*_]+$/g, ''));
    return (
      quoteDepth > 0 ||
      parenDepth > 0 ||
      odd(withoutFences.replace(/\*\*/g, ''), /\*/g) ||
      odd(withoutFences, /\*\*/g) ||
      odd(withoutFences, /__/g) ||
      (fenceParts.length - 1) % 2 === 1 ||
      (!!last && !endsWithTerminal)
    );
  }
  base = String(base || '').replace(/\s+$/, '');
  addition = String(addition || '').replace(/^[ \t]+/, '');
  if (!base) return addition.replace(/^\s+/, '');
  if (!addition) return base;
  if (continuationJoinsDirectly(base)) return base + addition.replace(/^\n{2,}/, '\n');
  return base + '\n\n' + addition.replace(/^\s+/, '');
}

// ---- TavernHelper generate / generateRaw for card sandboxes ----
var CARD_FRONTEND_BUILTIN_PROMPT_DEFAULT_ORDER = [
  'world_info_before',
  'persona_description',
  'char_description',
  'char_personality',
  'scenario',
  'world_info_after',
  'dialogue_examples',
  'chat_history',
  'user_input',
];
var _cardFrontendGenerations = new Map();
function cardFrontendGenerationAbortError(message) {
  var error = new Error(String(message || '已由你停止'));
  error.name = 'AbortError';
  return error;
}
// TavernHelper generate / generateRaw: option checks, prompt build, request and the runs card frames can stop.
var {
  cardFrontendGenerationWithPromptBuild,
  cardFrontendGenerationOutsidePromptBuild,
  cardFrontendGenerationConfig,
  cardFrontendGenerationHistory,
  cardFrontendGenerationImages,
  cardFrontendGenerationAttachImages,
  cardFrontendGenerationAttachPromptImages,
  cardFrontendGenerationPrepareInjects,
  cardFrontendGenerationRawPreset,
  cardFrontendPresetGenerationMessages,
  cardFrontendGenerationRequestOptions,
  stopCardFrontendGenerationById,
  stopAllCardFrontendGenerations,
  stopCardFrontendGenerationsForLive,
  cancelCardFrontendGeneration,
  executeCardFrontendGeneration,
} = (function () {
  var _cardFrontendGenerationSeq = 0,
    _cardFrontendGenerationUiOwned = false,
    _cardFrontendPromptBuildTail = Promise.resolve(),
    cardFrontendGenerationWithPromptBuild = async function (controller, build) {
      var release,
        waiting = _cardFrontendPromptBuildTail.catch(function () {});
      _cardFrontendPromptBuildTail = new Promise(function (resolve) {
        release = resolve;
      });
      await waiting;
      try {
        if (controller.signal.aborted) throw cardFrontendGenerationAbortError();
        return await build();
      } finally {
        release();
      }
    },
    // Lets builds asked for while `work` runs go ahead of the build that is waiting for it, and gives that build its
    // send-scope state back.
    cardFrontendGenerationOutsidePromptBuild = async function (work) {
      var held = _cardFrontendPromptBuildTail,
        state = generationPromptPreviewState(),
        random = _regexScriptRoundRandom,
        nested = (_cardFrontendPromptBuildTail = Promise.resolve());
      try {
        return await work();
      } finally {
        while (nested !== _cardFrontendPromptBuildTail) {
          nested = _cardFrontendPromptBuildTail;
          await nested.catch(function () {});
        }
        _cardFrontendPromptBuildTail = held;
        _regexScriptRoundRandom = random;
        generationPromptRestorePreviewState(state);
      }
    },
    cardFrontendGenerationController = function (parentSignal) {
      var controller = new AbortController(),
        relay = null;
      if (parentSignal && typeof parentSignal.addEventListener === 'function') {
        relay = function () {
          if (!controller.signal.aborted) controller.abort(parentSignal.reason);
        };
        if (parentSignal.aborted) relay();
        else parentSignal.addEventListener('abort', relay, { once: true });
      }
      return {
        controller: controller,
        release: function () {
          if (relay && parentSignal && typeof parentSignal.removeEventListener === 'function')
            parentSignal.removeEventListener('abort', relay);
        },
      };
    };
  // The prompt markers a card may override or order by name, and the preset identifier each one maps to.
  var CARD_FRONTEND_GENERATION_MARKER_IDS = {
    world_info_before: 'worldInfoBefore',
    persona_description: 'personaDescription',
    char_description: 'charDescription',
    char_personality: 'charPersonality',
    scenario: 'scenario',
    world_info_after: 'worldInfoAfter',
    dialogue_examples: 'dialogueExamples',
    chat_history: 'chatHistory',
  };
  // Each type a card option may be checked against: what it accepts and what the refusal says.
  var CARD_FRONTEND_GENERATION_OPTION_TYPES = {
    string: [(value) => typeof value === 'string', '必须是字符串'],
    flag: [(value) => typeof value === 'boolean', '必须是 true 或 false'],
    boolean: [(value) => typeof value === 'boolean', '必须是布尔值'],
    object: [(value) => !!objectRecord(value), '必须是对象'],
    array: [Array.isArray, '必须是数组'],
    function: [(value) => typeof value === 'function', '必须是函数'],
    depth: [(value) => typeof value === 'number' && Number.isFinite(value) && value >= 0, '必须是非负数字'],
  };
  // The allowed names become an object map, so inherited names such as `constructor` pass as they always have.
  function cardFrontendGenerationRejectUnknownKeys(record, names, label) {
    var allowed = {};
    names.forEach(function (name) {
      allowed[name] = 1;
    });
    var extra = Object.keys(record).filter(function (key) {
      return !allowed[key];
    });
    if (extra.length) throw new Error(label + ' 不支持配置项：' + extra.join('、'));
  }
  // `types` maps option names to CARD_FRONTEND_GENERATION_OPTION_TYPES keys, checked in order; null passes.
  function cardFrontendGenerationCheckTypes(record, prefix, types) {
    Object.keys(types).forEach(function (key) {
      var type = CARD_FRONTEND_GENERATION_OPTION_TYPES[types[key]];
      if (record[key] != null && !type[0](record[key])) throw new Error(prefix + key + ' ' + type[1]);
    });
  }
  function cardFrontendGenerationCheckRole(role, label) {
    if (['system', 'assistant', 'user'].indexOf(role) < 0) throw new Error(label + ' 的 role 无效：' + role);
  }
  function cardFrontendGenerationConfig(value, raw) {
    var config = objectRecord(value) || {},
      keys = [
        'preset_name',
        'generation_id',
        'user_input',
        'image',
        'should_stream',
        'should_silence',
        'should_return_reasoning',
        'overrides',
        'injects',
        'max_chat_history',
        'custom_api',
        'json_schema',
        'tools',
        'tool_choice',
      ];
    if (raw) keys.push('ordered_prompts');
    cardFrontendGenerationRejectUnknownKeys(config, keys, raw ? 'generateRaw' : 'generate');
    if (raw && Object.prototype.hasOwnProperty.call(config, 'preset_name'))
      throw new Error(
        'generateRaw 不接受 preset_name：JS-Slash-Runner 的公开类型与运行时矛盾，夜欲选择明确拒绝而不是静默忽略'
      );
    cardFrontendGenerationCheckTypes(config, '', {
      preset_name: 'string',
      generation_id: 'string',
      user_input: 'string',
      should_stream: 'flag',
      should_silence: 'flag',
      should_return_reasoning: 'flag',
      overrides: 'object',
    });
    if (config.overrides) cardFrontendGenerationCheckOverrides(config.overrides);
    cardFrontendGenerationCheckTypes(config, '', { injects: 'array' });
    if (
      config.max_chat_history !== undefined &&
      config.max_chat_history !== 'all' &&
      !CARD_FRONTEND_GENERATION_OPTION_TYPES.depth[0](config.max_chat_history)
    )
      throw new Error("max_chat_history 只能是非负数字或 'all'");
    if (config.json_schema != null) cardFrontendGenerationCheckJsonSchema(config.json_schema);
    cardFrontendGenerationCheckTools(config);
    return config;
  }
  function cardFrontendGenerationCheckTools(config) {
    cardFrontendGenerationCheckTypes(config, '', { tools: 'array' });
    (config.tools || []).forEach(function (tool, index) {
      var fn = objectRecord(tool) && tool.type === 'function' && objectRecord(tool.function);
      if (!fn || typeof fn.name !== 'string' || !fn.name)
        throw new Error('tools[' + index + "] 必须是 { type: 'function', function: { name, … } }");
    });
    var choice = config.tool_choice;
    if (choice == null || ['auto', 'none', 'required'].includes(choice)) return;
    if (!cardFrontendGenerationForcedTool(choice))
      throw new Error("tool_choice 只能是 'auto'、'none'、'required' 或 { type: 'function', function: { name } }");
  }
  function cardFrontendGenerationForcedTool(choice) {
    var fn = objectRecord(choice) && choice.type === 'function' && objectRecord(choice.function);
    return (fn && typeof fn.name === 'string' && fn.name) || '';
  }
  // The tools a script offers in its own request; what the model calls comes back to the script, nothing is run here.
  // As in TavernHelper, Claude and Gemini get a single tool to call by being offered no other.
  function cardFrontendGenerationTools(config, route) {
    var tools = cloneData(config.tools || []),
      choice = config.tool_choice == null ? 'auto' : cloneData(config.tool_choice),
      forced = cardFrontendGenerationForcedTool(choice),
      only = tools.filter((tool) => tool.function.name === forced);
    if (!tools.length) return null;
    if (only.length && providerProtocolIsNative(route.protocol)) tools = only;
    return { tools: tools, choice: choice };
  }
  function cardFrontendGenerationCheckOverrides(overrides) {
    cardFrontendGenerationRejectUnknownKeys(overrides, Object.keys(CARD_FRONTEND_GENERATION_MARKER_IDS), 'overrides');
    cardFrontendGenerationCheckTypes(overrides, 'overrides.', { chat_history: 'object' });
    var chatHistory = overrides.chat_history;
    if (!chatHistory) return;
    cardFrontendGenerationRejectUnknownKeys(
      chatHistory,
      ['with_depth_entries', 'author_note', 'prompts'],
      'overrides.chat_history'
    );
    cardFrontendGenerationCheckTypes(chatHistory, 'overrides.chat_history.', {
      with_depth_entries: 'boolean',
      author_note: 'string',
      prompts: 'array',
    });
  }
  function cardFrontendGenerationCheckJsonSchema(value) {
    var schema = objectRecord(value);
    if (!schema) throw new Error('json_schema 必须是对象');
    cardFrontendGenerationRejectUnknownKeys(schema, ['name', 'description', 'value', 'strict'], 'json_schema');
    if (typeof schema.name !== 'string' || !schema.name.trim()) throw new Error('json_schema.name 必须是非空字符串');
    cardFrontendGenerationCheckTypes(schema, 'json_schema.', { description: 'string' });
    if (!objectRecord(schema.value)) throw new Error('json_schema.value 必须是对象');
    cardFrontendGenerationCheckTypes(schema, 'json_schema.', { strict: 'boolean' });
  }
  function cardFrontendGenerationRole(value, label) {
    var row = objectRecord(value);
    if (!row) throw new Error(label + ' 必须是对象');
    var role = String(row.role || '');
    cardFrontendGenerationCheckRole(role, label);
    return { role: role, content: String(row.content == null ? '' : row.content), image: row.image };
  }
  function cardFrontendGenerationOverrideCharacter(char, overrides) {
    var copy = cloneData(char),
      mapping = {
        char_description: 'description',
        char_personality: 'personality',
        scenario: 'scenario',
        dialogue_examples: 'mes_example',
      };
    Object.keys(mapping).forEach(function (key) {
      if (Object.prototype.hasOwnProperty.call(overrides, key)) copy[mapping[key]] = String(overrides[key] || '');
    });
    return copy;
  }
  function cardFrontendGenerationHistory(session, config) {
    var overrides = objectRecord(config.overrides) || {},
      historyOverride = objectRecord(overrides.chat_history) || {},
      rows;
    if (Object.prototype.hasOwnProperty.call(historyOverride, 'prompts')) {
      if (!Array.isArray(historyOverride.prompts)) throw new Error('overrides.chat_history.prompts 必须是数组');
      rows = historyOverride.prompts.map(function (row, index) {
        return cardFrontendGenerationRole(row, 'overrides.chat_history.prompts[' + index + ']');
      });
    } else
      rows = (session && Array.isArray(session.msgs) ? session.msgs : [])
        .filter(function (row) {
          return row && ['user', 'assistant'].includes(row.role);
        })
        .map(function (row) {
          return cloneData(row);
        });
    if (typeof config.max_chat_history === 'number') {
      // A limit of 0 keeps no history at all; slice(-0) would keep every row.
      var limit = Math.max(0, Math.floor(config.max_chat_history));
      rows = limit ? rows.slice(-limit) : [];
    } else if (config.max_chat_history !== undefined && config.max_chat_history !== 'all')
      throw new Error("max_chat_history 只能是数字或 'all'");
    return rows;
  }
  async function cardFrontendGenerationDataUrl(value) {
    if (typeof value === 'string') {
      var text = value.trim();
      return text || '';
    }
    if (!value || typeof value.arrayBuffer !== 'function')
      throw new Error('image 只接受 File、data URL、普通 URL 或它们的数组');
    var bytes = new Uint8Array(await value.arrayBuffer()),
      binary = '',
      chunk = 32768;
    for (var at = 0; at < bytes.length; at += chunk)
      binary += String.fromCharCode.apply(null, bytes.subarray(at, Math.min(bytes.length, at + chunk)));
    return 'data:' + String(value.type || 'application/octet-stream') + ';base64,' + btoa(binary);
  }
  async function cardFrontendGenerationImages(value) {
    var rows = value == null ? [] : Array.isArray(value) ? value : [value],
      out = [];
    for (var index = 0; index < rows.length; index++) {
      var url = await cardFrontendGenerationDataUrl(rows[index]);
      if (url) out.push(url);
    }
    return out;
  }
  function cardFrontendGenerationAttachImages(message, urls) {
    if (!message || !urls.length) return message;
    var content = Array.isArray(message.content)
      ? message.content.slice()
      : [{ type: 'text', text: String(message.content == null ? '' : message.content) }];
    message.content = content.concat(
      urls.map(function (url) {
        return { type: 'image_url', image_url: { url: url } };
      })
    );
    return message;
  }
  async function cardFrontendGenerationAttachPromptImages(messages, rows, label) {
    var used = new Set();
    for (var index = 0; index < rows.length; index++) {
      var row = rows[index],
        matchIndex = -1;
      for (var at = 0; at < messages.length; at++) {
        var candidate = messages[at];
        if (
          !used.has(at) &&
          candidate &&
          (row.key
            ? candidate._yeyuGenerationImageKey === row.key
            : candidate.role === row.role && candidate.content === row.content)
        ) {
          matchIndex = at;
          break;
        }
      }
      if (matchIndex < 0) throw new Error(label + '[' + row.index + '] 的 image 无法关联到出站消息');
      used.add(matchIndex);
      delete messages[matchIndex]._yeyuGenerationImageKey;
      cardFrontendGenerationAttachImages(messages[matchIndex], await cardFrontendGenerationImages(row.image));
    }
    return messages;
  }
  async function cardFrontendGenerationPrepareInjects(config) {
    var rows = Array.isArray(config.injects) ? config.injects : [],
      inChat = [],
      scan = [];
    for (var index = 0; index < rows.length; index++) {
      var row = objectRecord(rows[index]),
        label = 'injects[' + index + ']';
      if (!row) throw new Error(label + ' 必须是对象');
      cardFrontendGenerationRejectUnknownKeys(
        row,
        ['position', 'depth', 'role', 'content', 'filter', 'should_scan'],
        label
      );
      cardFrontendGenerationCheckTypes(row, label + '.', {
        filter: 'function',
        should_scan: 'boolean',
        depth: 'depth',
      });
      var content = String(row.content == null ? '' : row.content);
      if (row.filter && (await row.filter()) === false) continue;
      var position = String(row.position || 'in_chat'),
        role = String(row.role || 'system');
      cardFrontendGenerationCheckRole(role, label);
      if (row.should_scan === true && content) scan.push(content);
      if (position === 'none') continue;
      if (position !== 'in_chat') throw new Error(label + ' 的 position 无效：' + position);
      // Scanning goes by `scan`, which also takes the rows that are not sent.
      inChat.push({
        id: 'generate',
        position: 'in_chat',
        role: role,
        content: content,
        depth: Math.max(0, Math.floor(Number(row.depth) || 0)),
        should_scan: false,
      });
    }
    return { inChat: inChat, scan: scan };
  }
  function cardFrontendGenerationRawPreset(config, userInput) {
    var base = completionPresetRawForGeneration('in_use'),
      rows = Array.isArray(config.ordered_prompts)
        ? config.ordered_prompts
        : CARD_FRONTEND_BUILTIN_PROMPT_DEFAULT_ORDER,
      hasUser = false,
      hasHistory = false,
      images = [],
      definitions = [],
      order = [];
    function definition(value, index) {
      if (value === 'user_input') {
        hasUser = true;
        return {
          identifier: 'yeyuRawUserInput',
          name: 'User input',
          role: 'user',
          content: userInput,
          system_prompt: false,
          marker: false,
          injection_position: 0,
          extra: config.image != null ? { yeyu_generation_image_key: 'input' } : undefined,
        };
      }
      if (typeof value === 'string') {
        var identifier = CARD_FRONTEND_GENERATION_MARKER_IDS[value];
        if (!identifier) throw new Error('ordered_prompts[' + index + '] 的占位符无效：' + value);
        if (value === 'chat_history') hasHistory = true;
        return {
          identifier: identifier,
          name: value,
          role: 'system',
          system_prompt: true,
          marker: true,
          injection_position: 0,
        };
      }
      var prompt = cardFrontendGenerationRole(value, 'ordered_prompts[' + index + ']'),
        id = 'yeyuRawPrompt' + index,
        imageKey = prompt.image !== undefined ? 'raw:' + index : '';
      if (prompt.image !== undefined)
        images.push({ index: index, key: imageKey, role: prompt.role, content: prompt.content, image: prompt.image });
      return {
        identifier: id,
        name: id,
        role: prompt.role,
        content: prompt.content,
        system_prompt: false,
        marker: false,
        injection_position: 0,
        extra: imageKey ? { yeyu_generation_image_key: imageKey } : undefined,
      };
    }
    rows.forEach(function (value, index) {
      var row = definition(value, index);
      definitions.push(row);
      order.push({ identifier: row.identifier, enabled: true });
    });
    base.prompts = definitions;
    base.prompt_order = [{ character_id: 100001, order: order }];
    return { raw: base, hasUser: hasUser, hasHistory: hasHistory, promptImages: images };
  }
  // The history a card generation builds from and the request's own input. The input joins the history
  // unless ordered_prompts places it; a raw prompt without user_input or chat_history markers gets it
  // appended after the build (`inputAfterPrompt`). History rows with images are tagged for binding later.
  function cardFrontendGenerationInput(session, config, raw) {
    var input = {
      history: cardFrontendGenerationHistory(session, config),
      historyImages: [],
      user: String(config.user_input || ''),
      hasTopImage: config.image != null,
      rawPlan: null,
      inputAfterPrompt: false,
    };
    input.history.forEach(function (row, index) {
      if (row && row.image !== undefined) {
        var key = 'history:' + index;
        row._yeyuGenerationImageKey = key;
        input.historyImages.push({ index: index, key: key, role: row.role, content: row.content, image: row.image });
      }
    });
    var hasInput = input.user || input.hasTopImage;
    if (raw) {
      input.rawPlan = cardFrontendGenerationRawPreset(config, input.user);
      input.inputAfterPrompt = !!(hasInput && !input.rawPlan.hasUser && !input.rawPlan.hasHistory);
    }
    if (hasInput && !(input.rawPlan && input.rawPlan.hasUser))
      input.history.push({
        role: 'user',
        content: input.user,
        time: Date.now(),
        _yeyuGenerationImageKey: input.hasTopImage ? 'input' : undefined,
      });
    return input;
  }
  async function cardFrontendPresetGenerationMessages(char, session, target, config, controller, raw, requestOptions) {
    var overrides = objectRecord(config.overrides) || {},
      injects = await cardFrontendGenerationPrepareInjects(config),
      input = cardFrontendGenerationInput(session, config, raw),
      history = input.history,
      user = input.user,
      rawPlan = input.rawPlan,
      buildChar = cardFrontendGenerationOverrideCharacter(char, overrides),
      promptTemplateRun = await promptTemplatePrepareGeneration(char, session, target && target.messageIndex, {
        generationType: 'quiet',
        signal: controller.signal,
      }),
      buildOptions = {
        commit: false,
        generationTarget: target,
        signal: controller.signal,
        completionPresetRaw: rawPlan ? rawPlan.raw : completionPresetRawForGeneration(config.preset_name || 'in_use'),
        routeOverride: requestOptions && requestOptions.routeOverride,
        generationOverrides: overrides,
        worldBookScanPrompts: injects.scan,
        worldBookEvents: { signal: controller.signal },
        skipDataBank: true,
        promptTemplateRun: promptTemplateRun,
      };
    if (target) target.promptTemplateRun = promptTemplateRun;
    await stscriptRestorePromptFilters(char, session);
    buildOptions.scriptInjects = (await hostPromptPrepare(char, session, controller.signal)).concat(injects.inChat);
    if (controller.signal.aborted) throw cardFrontendGenerationAbortError();
    await prepareVectorRetrievalForPrompt(buildChar, session, history, { signal: controller.signal });
    if (controller.signal.aborted) throw cardFrontendGenerationAbortError();
    // A helper generation draws its own round, like any other read-only build.
    var previousRandom = _regexScriptRoundRandom,
      built;
    try {
      built = await generationPromptPrepareBuild(buildChar, history, session, buildOptions, {
        seed: Math.floor(Math.random() * 4294967295),
      });
    } finally {
      _regexScriptRoundRandom = previousRandom;
      // Read-only for the conversation, yet a request that is sent: it uses up what a script asked to activate.
      worldBookForgetForced();
    }
    var messages = (built.messages || []).map(function (row) {
      var copy = { role: row.role, content: row.content, name: row.name };
      if (row._yeyuGenerationImageKey) copy._yeyuGenerationImageKey = String(row._yeyuGenerationImageKey);
      if (row[PROMPT_TOOL_CALLS]) copy[PROMPT_TOOL_CALLS] = row[PROMPT_TOOL_CALLS];
      return copy;
    });
    if (input.inputAfterPrompt)
      messages.push({ role: 'user', content: user, _yeyuGenerationImageKey: input.hasTopImage ? 'input' : undefined });
    await cardFrontendGenerationAttachPromptImages(messages, input.historyImages, 'overrides.chat_history.prompts');
    if (input.hasTopImage)
      await cardFrontendGenerationAttachPromptImages(
        messages,
        [{ index: 0, key: 'input', role: 'user', content: user, image: config.image }],
        'image'
      );
    if (rawPlan) await cardFrontendGenerationAttachPromptImages(messages, rawPlan.promptImages, 'ordered_prompts');
    messages.forEach(function (row) {
      delete row._yeyuGenerationImageKey;
    });
    return messages;
  }
  var CARD_FRONTEND_GENERATION_SAMPLER_KEYS = [
    'max_tokens',
    'temperature',
    'frequency_penalty',
    'presence_penalty',
    'top_p',
    'top_k',
  ];
  function cardFrontendGenerationRequestOptions(config, presetRaw, controller, run) {
    var custom = config.custom_api == null ? null : objectRecord(config.custom_api);
    if (config.custom_api != null && !custom) throw new Error('custom_api 必须是对象');
    var api = { route: Object.assign({}, resolveApiRoute('chat')), proxyMatched: false },
      body = { patch: {}, exclude: [], headers: {} };
    if (custom) {
      cardFrontendGenerationRejectUnknownKeys(
        custom,
        ['proxy_preset', 'apiurl', 'key', 'model', 'source']
          .concat(CARD_FRONTEND_GENERATION_SAMPLER_KEYS)
          .concat(['custom_include_body', 'custom_exclude_body', 'custom_include_headers']),
        'custom_api'
      );
      cardFrontendGenerationCustomRoute(custom, api);
      body = cardFrontendGenerationCustomBody(custom);
    }
    var route = api.route;
    route.headers = Object.assign({}, route.headers || {}, body.headers);
    var schemaRequested = !!config.json_schema,
      capabilities = route.capabilities && typeof route.capabilities === 'object' ? route.capabilities : {};
    if (schemaRequested && capabilities.native_json_schema === false)
      throw new Error('当前供应商或模型已知不支持 JSON Schema；本次生成不会静默降级 response_format');
    return {
      route: 'chat',
      routeOverride: route,
      settingsOverride: presetRequestSettings('chat', presetRaw),
      transient: true,
      silent: run.silent || run.nested,
      nonStream: config.should_stream !== true,
      allowEmptyContent: config.should_return_reasoning === true,
      controller: controller,
      allowEmptyApiKey: !!(
        custom &&
        (custom.apiurl != null || Object.prototype.hasOwnProperty.call(custom, 'key') || api.proxyMatched)
      ),
      requestBodyPatch: body.patch,
      requestBodyExclude: Array.from(new Set(body.exclude)),
      jsonSchema: config.json_schema,
      functionTools: cardFrontendGenerationTools(config, route),
      noRetry: schemaRequested,
      onProgress: config.should_stream === true ? cardFrontendGenerationStreamProgress(run) : null,
    };
  }
  // Points `api.route` at the custom_api endpoint, key and model, or at the enabled proxy preset it names.
  function cardFrontendGenerationCustomRoute(custom, api) {
    var route = api.route,
      source = String(custom.source || 'openai')
        .trim()
        .toLowerCase();
    if (['openai', 'custom', 'deepseek', 'openrouter', 'xai'].indexOf(source) < 0)
      throw new Error(
        'custom_api.source="' +
          source +
          '" 需要酒馆供应商专用转换；夜欲本地 OpenAI-compatible 传输只支持 openai、custom、deepseek、openrouter、xai'
      );
    if (custom.apiurl != null || (route.protocol === 'grok-subscription' && custom.key != null))
      route.protocol = 'openai';
    if (custom.apiurl != null) overrideApiRouteUrl(route, custom.apiurl);
    if (custom.key != null) route.apiKey = String(custom.key || '');
    if (custom.model != null) route.model = String(custom.model || '').trim();
    if (custom.proxy_preset == null) return;
    var wanted = String(custom.proxy_preset).trim(),
      provider = (D.settings.providers || []).find(function (row) {
        return row && row.enabled !== false && String(row.name || '') === wanted;
      });
    if (!provider) {
      if (route.protocol !== 'openai')
        throw new Error('custom_api 的 proxy_preset 未命中启用的 OpenAI-compatible 供应商，且未指定兼容接口地址');
      return;
    }
    if (provider.protocol && provider.protocol !== 'openai')
      throw new Error('custom_api 只支持 OpenAI-compatible；proxy_preset 指向了其他传输协议');
    api.proxyMatched = true;
    api.route = Object.assign({}, route, {
      providerId: provider.id,
      protocol: 'openai',
      name: provider.name,
      apiUrl: String(provider.apiUrl || '')
        .trim()
        .replace(/\/+$/, ''),
      apiKey: provider.protocol === 'grok-subscription' ? '' : String(provider.apiKey || ''),
      promptPostProcessing: normalizePromptPostProcessing(provider.promptPostProcessing),
    });
  }
  // The sampler overrides and raw body/header additions of a custom_api request.
  function cardFrontendGenerationCustomBody(custom) {
    var body = { patch: {}, exclude: [], headers: {} },
      include = custom.custom_include_body;
    if (include != null && !objectRecord(include)) throw new Error('custom_include_body 必须是对象');
    CARD_FRONTEND_GENERATION_SAMPLER_KEYS.forEach(function (key) {
      var value = custom[key];
      if (value == null || value === 'same_as_preset') return;
      if (value === 'unset') {
        body.exclude.push(key);
        return;
      }
      var number = Number(value);
      if (!Number.isFinite(number)) throw new Error('custom_api.' + key + ' 必须是数字、same_as_preset 或 unset');
      if ((typeof value === 'string' && !value.trim()) || number === default_preset.settings[key]) {
        if (!Object.hasOwn(include || {}, key)) body.exclude.push(key);
      } else body.patch[key] = number;
    });
    Object.assign(body.patch, cloneData(include) || {});
    if (custom.custom_exclude_body != null && !Array.isArray(custom.custom_exclude_body))
      throw new Error('custom_exclude_body 必须是字符串数组');
    body.exclude.push.apply(body.exclude, (custom.custom_exclude_body || []).map(String));
    if (custom.custom_include_headers != null && !objectRecord(custom.custom_include_headers))
      throw new Error('custom_include_headers 必须是对象');
    body.headers = cloneData(custom.custom_include_headers) || {};
    return body;
  }
  // Relays streamed snapshots to card frames as the full text so far and the newly added piece.
  function cardFrontendGenerationStreamProgress(run) {
    var previous = '';
    return function (snapshot) {
      var full = String((snapshot && snapshot.content) || ''),
        increment = full.indexOf(previous) === 0 ? full.slice(previous.length) : full;
      previous = full;
      if (full)
        cardFrontendBroadcastEvent(CARD_FRONTEND_IFRAME_EVENT_VALUES.STREAM_TOKEN_RECEIVED_FULLY, [full, run.id]);
      if (increment)
        cardFrontendBroadcastEvent(CARD_FRONTEND_IFRAME_EVENT_VALUES.STREAM_TOKEN_RECEIVED_INCREMENTALLY, [
          increment,
          run.id,
        ]);
    };
  }
  function cardFrontendGenerationUiStart(run) {
    if (run.nested || run.silent) return;
    if (!_cardFrontendGenerationUiOwned) {
      if (_generationState !== 'idle') throw new Error('当前普通对话正在生成，非静默卡片生成未启动');
      _cardFrontendGenerationUiOwned = true;
      setGenerationStatusLabel('卡片脚本正在生成');
      setGenerationState('preparing');
    }
    abortController = run.controller;
  }
  function cardFrontendGenerationUiFinish() {
    if (!_cardFrontendGenerationUiOwned) return;
    var active = Array.from(_cardFrontendGenerations.values()).some(function (row) {
      return !row.nested && !row.silent;
    });
    if (active) return;
    _cardFrontendGenerationUiOwned = false;
    abortController = null;
    setGenerationState('idle');
  }
  function cardFrontendGenerationStoppedEvent(run) {
    if (run && !run.stopNotified) {
      run.stopNotified = true;
      hostPromptFinish(generationSessionForTarget(run.target));
      Promise.resolve(
        cardFrontendAwaitBroadcastEvent(CARD_FRONTEND_TAVERN_EVENT_VALUES.GENERATION_STOPPED, [run.id])
      ).catch(function () {});
    }
  }
  function stopCardFrontendGenerationRun(run) {
    if (!run || _cardFrontendGenerations.get(run.id) !== run) return false;
    _cardFrontendGenerations.delete(run.id);
    if (!run.controller.signal.aborted) run.controller.abort();
    cardFrontendGenerationStoppedEvent(run);
    cardFrontendGenerationUiFinish();
    noteCardEventGenerationSettled();
    return true;
  }
  function stopCardFrontendGenerationById(id) {
    return stopCardFrontendGenerationRun(_cardFrontendGenerations.get(String(id || '')));
  }
  function stopAllCardFrontendGenerations() {
    Array.from(_cardFrontendGenerations.values()).forEach(stopCardFrontendGenerationRun);
    return true;
  }
  function stopCardFrontendGenerationsForLive(live, onlyBound) {
    var stopped = false;
    Array.from(_cardFrontendGenerations.values()).forEach(function (run) {
      if (run.live === live && (!onlyBound || !run.silent)) stopped = stopCardFrontendGenerationRun(run) || stopped;
    });
    return stopped;
  }
  function cancelCardFrontendGeneration(live) {
    var stopped = false;
    Array.from(_cardFrontendGenerations.values()).forEach(function (run) {
      if (!live || run.live === live) {
        CardFrontendGenerationCycle.stop(run.live);
        stopped = stopCardFrontendGenerationRun(run) || stopped;
      }
    });
    return stopped;
  }
  function cardFrontendGenerationNewId() {
    return 'yeyu_' + Date.now().toString(36) + '_' + ++_cardFrontendGenerationSeq;
  }
  // Refuses a card generation the user already stopped or that would overlap STScript; returns the send
  // intercept of this frame it runs nested under, or null.
  function cardFrontendGenerationParentIntercept(live) {
    if (CardFrontendGenerationCycle.stopped(live)) throw cardFrontendGenerationAbortError('本轮脚本任务已由你停止');
    var intercept = _cardScriptSendIntercept;
    if (!intercept || intercept.closed || intercept.live !== live) intercept = null;
    else if (intercept.cancelled || !cardScriptSendInterceptCurrent(intercept))
      throw new Error('发送拦截运行实例或所属对话已变化');
    if (!intercept && _qrRun) throw new Error('当前正在执行 STScript，本次生成未启动');
    return intercept;
  }
  // The owner's character and chat, once GENERATION_REQUESTED listeners had their turn.
  function cardFrontendGenerationOwnerChat(live) {
    if (CardFrontendGenerationCycle.stopped(live)) throw cardFrontendGenerationAbortError();
    cardFrontendRequireCurrent(live);
    var char = cardFrontendCharacter(live),
      session = cardFrontendFindSession(char, String(live.owner.sessionId || ''));
    if (!char || !session) throw new Error('卡片生成 owner 对应的角色或对话已不存在');
    return { char: char, session: session };
  }
  // Builds the prompt and its request options, then lets card scripts read or replace the prompt
  // (prompt-ready, then after-data) before the prompt template processes it.
  async function cardFrontendGenerationPrompt(run, config, chat) {
    var presetRaw = run.raw
        ? cardFrontendGenerationRawPreset(config, String(config.user_input || '')).raw
        : completionPresetRawForGeneration(config.preset_name || 'in_use'),
      requestOptions = cardFrontendGenerationRequestOptions(config, presetRaw, run.controller, run),
      messages = await cardFrontendGenerationWithPromptBuild(run.controller, function () {
        return cardFrontendPresetGenerationMessages(
          chat.char,
          chat.session,
          run.target,
          config,
          run.controller,
          run.raw,
          requestOptions
        );
      });
    if (!messages.length) throw new Error((run.raw ? 'generateRaw' : 'generate') + ' 没有可发送的提示内容');
    var signal = run.controller.signal,
      promptEvent = await cardFrontendAwaitBroadcastEvent(
        CARD_FRONTEND_TAVERN_EVENT_VALUES.CHAT_COMPLETION_PROMPT_READY,
        [{ chat: messages, dryRun: false }],
        { signal: signal }
      ),
      promptPayload = promptEvent && promptEvent[0];
    if (promptPayload && Array.isArray(promptPayload.chat)) messages = promptPayload.chat;
    var data = generationAfterDataPayload(messages, { generation_id: run.id, stream: config.should_stream === true }),
      dataEvent = await cardFrontendAwaitBroadcastEvent(
        CARD_FRONTEND_TAVERN_EVENT_VALUES.GENERATE_AFTER_DATA,
        [data, false],
        { signal: signal }
      );
    if (dataEvent && dataEvent[0] && Array.isArray(dataEvent[0].prompt)) messages = dataEvent[0].prompt;
    return {
      messages: await promptTemplateProcessGenerationMessages(run.target.promptTemplateRun, messages),
      requestOptions: requestOptions,
    };
  }
  // Frames hear GENERATION_ENDED; the caller gets the text, or the text with its reasoning when it asked.
  function cardFrontendGenerationReply(run, config, session, result) {
    var response = String((result && result.content) || '');
    hostPromptFinish(session);
    cardFrontendBroadcastEvent(CARD_FRONTEND_IFRAME_EVENT_VALUES.GENERATION_ENDED, [
      response,
      run.id,
      result.reasoning || undefined,
    ]);
    if (!config.should_return_reasoning && !result.toolCalls) return response;
    var detailed = { content: response };
    if (result.reasoning) detailed.reasoning = result.reasoning;
    if (result.reasoning_signature) detailed.reasoning_signature = result.reasoning_signature;
    if (result.toolCalls)
      detailed.tool_calls = result.toolCalls.map(function (call) {
        var row = { id: call.id, type: 'function', function: call.function };
        if (call.signature) row.thought_signature = call.signature;
        return row;
      });
    return detailed;
  }
  async function executeCardFrontendGeneration(value, live, raw) {
    if (!live || !live.owner) throw new Error('卡片生成调用没有有效 owner');
    await completionPresetAwaitRuntime(live);
    var intercept = cardFrontendGenerationParentIntercept(live),
      config = objectRecord(value) || {};
    config.generation_id = config.generation_id || cardFrontendGenerationNewId();
    await cardFrontendAwaitBroadcastEvent(CARD_FRONTEND_IFRAME_EVENT_VALUES.GENERATION_REQUESTED, [
      config.generation_id,
      raw ? 'generateRaw' : 'generate',
      config,
    ]);
    cardFrontendGenerationConfig(config, raw);
    var chat = cardFrontendGenerationOwnerChat(live),
      // A GENERATION_REQUESTED listener may have cleared the id it was handed.
      id = String(config.generation_id || cardFrontendGenerationNewId());
    if (_cardFrontendGenerations.has(id))
      throw new Error("ID为 '" + id + "' 的请求正在进行中，请勿重复使用活动 generation_id");
    var link = cardFrontendGenerationController(intercept && intercept.controller && intercept.controller.signal),
      controller = link.controller,
      target = {
        charId: String(chat.char.id),
        sessionId: String(chat.session.id),
        mode: 'card-frontend',
        generationId: id,
      },
      run = {
        id: id,
        live: live,
        target: target,
        controller: controller,
        nested: !!intercept,
        silent: config.should_silence === true,
        raw: raw === true,
        stopNotified: false,
      };
    if (controller.signal.aborted) {
      link.release();
      throw cardFrontendGenerationAbortError();
    }
    _cardFrontendGenerations.set(id, run);
    noteCardEventGenerationStarted();
    try {
      cardFrontendGenerationUiStart(run);
      if (!run.nested)
        await cardFrontendAwaitBroadcastEvent(
          CARD_FRONTEND_TAVERN_EVENT_VALUES.GENERATION_AFTER_COMMANDS,
          ['normal', {}, false],
          { signal: controller.signal }
        );
      var prompt = await cardFrontendGenerationPrompt(run, config, chat);
      if (controller.signal.aborted) throw cardFrontendGenerationAbortError();
      cardFrontendBroadcastEvent(CARD_FRONTEND_IFRAME_EVENT_VALUES.GENERATION_STARTED, [id]);
      prompt.requestOptions.beforeRequest = function (body) {
        return cardFrontendAwaitBroadcastEvent(
          CARD_FRONTEND_TAVERN_EVENT_VALUES.CHAT_COMPLETION_SETTINGS_READY,
          [body],
          {
            signal: controller.signal,
          }
        );
      };
      if (!run.nested && !run.silent) setGenerationState('streaming');
      var result = await callDeepSeek(prompt.messages, target, prompt.requestOptions);
      if (controller.signal.aborted) throw cardFrontendGenerationAbortError();
      return cardFrontendGenerationReply(run, config, chat.session, result);
    } catch (error) {
      if (controller.signal.aborted) {
        cardFrontendGenerationStoppedEvent(run);
        throw cardFrontendGenerationAbortError();
      }
      throw error;
    } finally {
      if (_cardFrontendGenerations.get(id) === run) _cardFrontendGenerations.delete(id);
      link.release();
      cardFrontendGenerationUiFinish();
      noteCardEventGenerationSettled();
    }
  }
  return {
    cardFrontendGenerationWithPromptBuild,
    cardFrontendGenerationOutsidePromptBuild,
    cardFrontendGenerationConfig,
    cardFrontendGenerationHistory,
    cardFrontendGenerationImages,
    cardFrontendGenerationAttachImages,
    cardFrontendGenerationAttachPromptImages,
    cardFrontendGenerationPrepareInjects,
    cardFrontendGenerationRawPreset,
    cardFrontendPresetGenerationMessages,
    cardFrontendGenerationRequestOptions,
    stopCardFrontendGenerationById,
    stopAllCardFrontendGenerations,
    stopCardFrontendGenerationsForLive,
    cancelCardFrontendGeneration,
    executeCardFrontendGeneration,
  };
})();
async function cardFrontendGetModelList(value) {
  var config = objectRecord(value) || {},
    extra = Object.keys(config).filter(function (key) {
      return !['apiurl', 'key'].includes(key);
    });
  if (extra.length) throw new Error('getModelList 不支持配置项：' + extra.join('、'));
  return fetchProviderModelIds({ apiUrl: String(config.apiurl || ''), apiKey: String(config.key || '') });
}
function cardFrontendGetProxyPresetNames() {
  ensureProviderSettings(D.settings);
  return (D.settings.providers || [])
    .filter(function (row) {
      return row && row.enabled !== false;
    })
    .map(function (row) {
      return String(row.name || '');
    });
}
var generateQuietForCharacter = (function () {
  // The quiet generation's controller, aborted along with the STScript run that asked for it until released.
  function quietGenerationController(options) {
    var stscriptController = options.abortController,
      controller = options.controller && options.controller.signal ? options.controller : new AbortController(),
      abort = function () {
        if (!controller.signal.aborted) controller.abort();
      };
    if (stscriptController && stscriptController.signal && stscriptController.signal.aborted) abort();
    if (stscriptController && typeof stscriptController.onAbort === 'function') stscriptController.onAbort(abort);
    return {
      controller: controller,
      release: function () {
        if (stscriptController && typeof stscriptController.offAbort === 'function') stscriptController.offAbort(abort);
      },
    };
  }
  // A quiet generation is a silent card generation of `prompt` aimed past the session's last message.
  function quietGenerationRequest(char, session, prompt, options) {
    var config = {
      user_input: String(prompt || ''),
      should_stream: false,
      should_silence: true,
      max_chat_history: options.maxChatHistory === undefined ? 'all' : options.maxChatHistory,
      overrides: options.overrides || {},
      injects: options.injects || [],
    };
    if (options.presetName) config.preset_name = String(options.presetName);
    return {
      target: {
        charId: String(char.id || ''),
        sessionId: String(session.id || ''),
        mode: 'quiet',
        messageIndex: Array.isArray(session.msgs) ? session.msgs.length - 1 : -1,
      },
      config: config,
    };
  }
  function quietGenerationRequestOptions(options, controller) {
    var requestOptions = {
      transient: true,
      nonStream: true,
      route: 'chat',
      controller: controller,
      maxTokens: Math.max(0, Math.floor(Number(options.maxTokens) || 0)),
    };
    if (options.abortController?.presetTask) requestOptions.presetTask = true;
    // A length asked for this one request wins over the reply limit in settings.
    if (requestOptions.maxTokens > 0) requestOptions.ignoreUserMaxTokens = true;
    if (options.routeOverride) requestOptions.routeOverride = Object.assign({}, options.routeOverride);
    if (Array.isArray(options.stop) && options.stop.length)
      requestOptions.requestBodyPatch = { stop: options.stop.map(String) };
    return requestOptions;
  }
  async function generateQuietForCharacter(char, session, prompt, options) {
    options = options || {};
    if (!char || !session) throw new Error('静默生成需要角色和对话');
    var link = quietGenerationController(options),
      controller = link.controller,
      request = quietGenerationRequest(char, session, prompt, options),
      target = request.target,
      failed = false,
      failure,
      content;
    try {
      var messages = await cardFrontendPresetGenerationMessages(
        char,
        session,
        target,
        request.config,
        controller,
        false,
        options
      );
      if (!messages.length) throw new Error('静默生成没有可发送的提示内容');
      messages = await promptTemplateProcessGenerationMessages(target.promptTemplateRun, messages);
      if (controller.signal.aborted) throw cardFrontendGenerationAbortError();
      var result = await callDeepSeek(messages, target, quietGenerationRequestOptions(options, controller));
      if (controller.signal.aborted) throw cardFrontendGenerationAbortError();
      // As in ST's generateQuietPrompt, the caller gets the answer without the thinking of the current template.
      content = splitAssistantResponseText(result && result.content).content;
    } catch (error) {
      failed = true;
      failure = error;
    }
    // A cleanup failure replaces a successful result but never masks the generation's own error.
    try {
      var transaction = target.promptTemplateRun && target.promptTemplateRun.transaction;
      if (transaction && !transaction.closed) {
        promptTemplateDeactivateInjections(transaction);
        await promptTemplateCommit(transaction);
      }
    } catch (cleanupError) {
      if (!failed) throw cleanupError;
      console.error('静默生成提示模板清理失败', cleanupError);
    } finally {
      hostPromptFinish(session);
      link.release();
    }
    if (failed) throw failure;
    return content;
  }
  return generateQuietForCharacter;
})();
