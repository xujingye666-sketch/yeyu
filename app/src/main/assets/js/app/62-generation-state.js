// ===== Generation state and controls =====
/** @typedef {'idle' | 'preparing' | 'streaming' | 'stopping' | 'committing'} GenerationState */
/** @typedef {'new' | 'swipe' | 'appendSwipe' | 'continue' | 'regenerate' | 'impersonate' | 'quiet'} GenerationTargetMode */
/**
 * What a generation writes to. Entries and later stages add fields of their own; these are the ones read here.
 * @typedef {object} GenerationTarget
 * @property {string} charId
 * @property {string} sessionId
 * @property {GenerationTargetMode} [mode]
 * @property {number} [messageSeq] Seq of the assistant message a revision aims at.
 * @property {number} [messageIndex] Where that message currently sits, refreshed on every lookup.
 * @property {number} [epoch]
 * @property {boolean} [quickReplyPreventAuto]
 * @property {boolean} [presetAfterAiQueued]
 * @property {boolean} [variablesPending] The saved reply still waits for card scripts to work out its variables.
 * @property {boolean} [postCommitWarningShown]
 * @property {Promise<unknown>} [postCommitTask]
 * @property {AbortController} [commitWaitController]
 * @property {'saved' | 'none'} [replyOutcome] See settleReplyStatus (63-reply-notice.js).
 */
/** @typedef {{ session: AppChatSession }} GenerationTargetOwner */
/**
 * The chat viewport a generation holds; 68-generation-commit.js fills and releases it.
 * @typedef {object} GenerationViewportState
 * @property {HTMLElement} [ct]
 * @property {boolean} [followBottom]
 * @property {number} [scrollTop]
 * @property {number} [epoch]
 * @property {string} [charId]
 * @property {string} [sessionId]
 * @property {boolean} [released]
 */
/** @typedef {{ charId: string, sessionId: string }} GenerationStreamTarget */

let /** @type {AbortController | null} */ abortController = null,
  /** @type {GenerationState} */ _generationState = 'idle',
  /** @type {GenerationViewportState | null} */ _activeViewportState = null,
  _generationStatusLabel = '正在生成',
  _streamPaintEpoch = 0,
  /** @type {(() => boolean) | null} */ _activeStreamRepaint = null,
  /** @type {GenerationStreamTarget | null} */ _activeStreamTarget = null,
  _generationActiveSince = 0,
  _generationWaitLabel = '',
  _generationStallSeconds = 0;
// 流式回复这么久没收到新数据就在状态条提示可以停止；只提示不中断：可能是连接半开，也可能是模型还在思考。
const GENERATION_STALL_NOTICE_MS = 60000;
/** @type {GenerationTarget | null} */
let generationTarget = null;
/** @type {WeakMap<GenerationTarget, GenerationTargetOwner>} */
let _generationTargetOwnership = new WeakMap();
var _generationEpochCounter = 0,
  /** @type {WeakMap<AppChatSession, number>} */ _generationSessionEpochs = new WeakMap(),
  /** @type {WeakMap<AppChatSession, number>} */ _generationFinishedEpochs = new WeakMap();
// Allocate only after the preceding writeback queue drained. While preparing waits,
// that older queue still owns its epoch and may finish its legitimate writes.
/**
 * @param {GenerationTarget} target
 * @param {AppChatSession} session
 * @returns {number}
 */
function activateGenerationEpoch(target, session) {
  if (!target.epoch || _generationFinishedEpochs.get(session) === target.epoch) {
    // One started by a script still dealing with the last reply does not wait for it.
    showUnshownReply(session);
    speechGenerationStarted(target);
    target.epoch = ++_generationEpochCounter;
    target.quickReplyPreventAuto = !!_qrPreventAuto[_qrPreventAuto.length - 1];
    delete target.presetAfterAiQueued;
    delete target.postCommitWarningShown;
    delete target.postCommitTask;
    cardFrontendRoundForgetReply(target);
  }
  _generationSessionEpochs.set(session, target.epoch);
  return target.epoch;
}
/**
 * @param {GenerationTarget | null} target
 * @param {AppChatSession | null | undefined} session
 * @param {AbortSignal | null} [signal]
 * @returns {boolean}
 */
function generationTargetStillLive(target, session, signal) {
  return !!(
    target &&
    session &&
    generationSessionForTarget(target) === session &&
    // A session was found, so the data is loaded.
    /** @type {AppData} */ (D).currentCharId === target.charId &&
    getActiveSession(target.charId) === session &&
    _generationSessionEpochs.get(session) === target.epoch &&
    !(signal && signal.aborted)
  );
}
// 生成目标（或带 charId 的草稿）所属的角色；已被删除时为 null。
/**
 * @param {{ charId: string } | null} target
 * @returns {AppCharacter | null}
 */
function generationTargetCharacter(target) {
  return (
    (target &&
      // Targets and drafts exist only after bootstrap loaded the data.
      /** @type {AppData} */ (D).characters.find(function (c) {
        return c.id === target.charId;
      })) ||
    null
  );
}
/**
 * @param {{ charId: string, sessionId: string } | null} target
 * @returns {AppChatSession | null | undefined}
 */
function generationSessionForTarget(target) {
  var box = target && typeof D === 'object' && D && D.chats && D.chats[target.charId];
  return box && Array.isArray(box.sessions)
    ? box.sessions.find(function (sess) {
        // A box is only found for a target.
        return sess && sess.id === /** @type {{ sessionId: string }} */ (target).sessionId;
      })
    : null;
}
// 重新生成、新候选与续写瞄准的是一条助手消息，身份是它的 seq。生成期间卡片脚本和 Risu 触发器可以插入、
// 删除消息，入口时的下标随时会指向别的消息，所以每一步都按 seq 重新定位，并把当前下标写回 messageIndex。
/**
 * @param {GenerationTarget} target
 * @param {AppChatSession | null | undefined} session
 * @returns {number}
 */
function generationTargetMessageIndex(target, session) {
  var seq = Number(target && target.messageSeq) || 0,
    msgs = session && Array.isArray(session.msgs) ? session.msgs : [],
    index = seq
      ? msgs.findIndex(function (message) {
          return Number(message && message.seq) === seq;
        })
      : -1;
  if (index < 0 || msgs[index].role !== 'assistant') return -1;
  target.messageIndex = index;
  return index;
}
/**
 * @param {GenerationTarget} target
 * @param {AppChatSession} session
 * @returns {AppChatMessage}
 */
function resolveGenerationTargetMessage(target, session) {
  var index = generationTargetMessageIndex(target, session);
  if (index < 0)
    throw new Error(target && target.mode === 'continue' ? '要续写的回复已不存在' : '要重新生成的回复已不存在');
  return session.msgs[index];
}
// 数据库读取失败时界面只是只读展示本地快照，任何写入都会在排空时被拒绝；生成必须在开始前挡住，
// 否则回复要等到保存阶段才回滚。
/** @returns {boolean} */
function blockGenerationDuringStorageReadOnly() {
  if (!_storageHealth.readOnlyFallback) return false;
  toast('本地数据没能读取，现在只能查看恢复快照，不能写入。请先点顶部的「重新尝试保存」', 'err');
  return true;
}
/**
 * @param {GenerationTarget} target
 * @param {AppChatSession | null} [sess]
 * @returns {GenerationTarget}
 */
function bindGenerationTargetOwnership(target, sess) {
  if (!target || typeof target !== 'object') return target;
  var existing = _generationTargetOwnership.get(target);
  if (existing) return target;
  sess = sess || generationSessionForTarget(target);
  if (!sess) return target;
  _generationTargetOwnership.set(target, { session: sess });
  return target;
}
/**
 * @param {GenerationTarget} target
 * @param {GenerationTarget} parent
 * @returns {GenerationTarget}
 */
function inheritGenerationTargetOwnership(target, parent) {
  if (!target || !parent) return target;
  var owner = _generationTargetOwnership.get(parent);
  if (owner) _generationTargetOwnership.set(target, owner);
  target.epoch = parent.epoch;
  return target;
}
/** @returns {Error & { code?: string }} */
function generationTargetOwnershipError() {
  var error = /** @type {Error & { code?: string }} */ (new Error('对话已切换，旧生成结果未保存'));
  error.name = 'AbortError';
  error.code = 'generation_session_replaced';
  return error;
}
// Script writeback may rebuild or edit chat messages within the same generation.
// Only a different live session retires that run.
/**
 * @param {GenerationTarget} target
 * @param {AppChatSession | null} [sess]
 * @returns {AppChatSession}
 */
function assertGenerationTargetOwnership(target, sess) {
  bindGenerationTargetOwnership(target, sess);
  var owner = _generationTargetOwnership.get(target),
    currentSession = generationSessionForTarget(target);
  if (!owner || !currentSession || owner.session !== currentSession || (sess && sess !== currentSession))
    throw generationTargetOwnershipError();
  return currentSession;
}
/**
 * @param {GenerationTarget} target
 * @param {AppChatSession | null} [sess]
 * @returns {() => void}
 */
function beginGenerationSessionOperation(target, sess) {
  assertGenerationTargetOwnership(target, sess);
  return function () {};
}
/**
 * @param {GenerationTarget} target
 * @param {AppChatSession} sess
 * @returns {() => void}
 */
function beginGenerationSessionCommit(target, sess) {
  assertGenerationTargetOwnership(target, sess);
  if (!target.epoch) activateGenerationEpoch(target, sess);
  var controller = new AbortController(),
    // Registration refuses only a controller without a signal.
    release = /** @type {() => void} */ (registerTransientRequestController(controller));
  target.commitWaitController = controller;
  return function () {
    release();
    if (target.commitWaitController === controller) delete target.commitWaitController;
  };
}
/** @param {string} [text] */
function setGenerationStatusLabel(text) {
  _generationStatusLabel = text || '正在生成';
  var el = $('generation-status-text');
  if (el) el.textContent = _generationState === 'idle' ? '' : _generationStatusLabel;
}
/** @returns {string} */
function generationStatusText() {
  if (_generationState === 'idle') return _unshownReply ? '正在处理回复' : '';
  if (_generationState === 'stopping') return '正在停止';
  if (_generationState === 'committing') return '正在保存回复';
  return _generationStallSeconds
    ? '已 ' + _generationStallSeconds + ' 秒没收到数据，可点停止'
    : _generationWaitLabel || _generationStatusLabel;
}
// 开始生成前要先等别的事时，说明在等什么；聊天里的指示行看不出来，状态条照样显示。传空文字表示等完了。
/** @param {string} label */
function noteGenerationWait(label) {
  if (label === _generationWaitLabel) return;
  _generationWaitLabel = label;
  var el = $('generation-status-text');
  if (el) el.textContent = generationStatusText();
  syncGenerationStatusBar();
}
// 流式读取记下的空闲时长；只在 streaming 状态下显示，状态一变就收起。
/** @param {number} idleMs */
function noteGenerationStall(idleMs) {
  var seconds =
    _generationState === 'streaming' && idleMs >= GENERATION_STALL_NOTICE_MS ? Math.floor(idleMs / 1000) : 0;
  if (seconds === _generationStallSeconds) return;
  _generationStallSeconds = seconds;
  var el = $('generation-status-text');
  if (el) el.textContent = generationStatusText();
  syncGenerationStatusBar();
}
// 保存阶段只有登记在册的临时请求可以释放，所以按钮在有可释放项时保持可用，其余时候禁用，
// 避免给出点了没有任何效果的停止入口。
function renderComposerActionButton() {
  var btn = /** @type {HTMLButtonElement | null} */ ($('send_but'));
  if (!btn) return;
  var active = _generationState !== 'idle' || transientRequestsReleasable(),
    stopping = _generationState === 'stopping',
    committing = _generationState === 'committing',
    releasable = committing && transientRequestsReleasable();
  btn.classList.toggle('stop-mode', active && (!committing || releasable));
  btn.classList.toggle('primary', !active);
  btn.classList.toggle('danger', active && (!committing || releasable));
  // 发送与停止是同一个圆钮换图标；少见的过渡态才展开成带字的胶囊，免得只剩一个看不懂的图标。
  var label = committing ? (releasable ? '停止整理' : '正在保存') : stopping ? '正在停止' : '';
  btn.classList.toggle('has-label', !!label);
  btn.innerHTML =
    uiIcon(committing && !releasable ? 'check' : active ? 'stop' : 'arrow-up') +
    (label ? '<span>' + label + '</span>' : '');
  btn.disabled = stopping || (committing && !releasable);
  btn.setAttribute(
    'aria-label',
    committing ? (releasable ? '停止正在整理的后台请求' : '正在保存回复') : active ? '停止当前处理' : '发送消息'
  );
}
// Generations that dispatch card events or let the host write for card scripts: the interactive one (unless it
// entered as a helper request such as translation), card-frontend generate calls including silent ones, and the
// active chat's post-commit tails that report the reply and GENERATION_ENDED. The round preview's dry run intercepts
// card writes per instance, so it must never overlap them: it waits while this holds and catches up when the last one
// settles.
var _generationDispatchesCardEvents = false;
/** @returns {boolean} */
function cardEventGenerationActive() {
  if (_generationState !== 'idle' && _generationDispatchesCardEvents) return true;
  if (_cardFrontendGenerations.size) return true;
  var char = getChar(),
    session = char ? getActiveSession(char.id) : null;
  return !!(session && generationCardEventTailPending(session));
}
// A generation announces itself to card scripts only after the preview's dry run has let go of them.
function noteCardEventGenerationStarted() {
  cancelPresetRoundPreviewBuild();
}
function noteCardEventGenerationSettled() {
  if (cardEventGenerationActive()) return;
  resumePresetRoundPreview();
  resumeCardScriptRestart();
}
// `options.helper` marks a request that never reaches card scripts (translation), so it holds nothing off.
/**
 * @param {GenerationState} state
 * @param {{ helper?: boolean }} [options]
 */
function setGenerationState(state, options) {
  if (state === 'preparing') cancelExpressionClassification();
  var previous = _generationState,
    settledCardEvents = false;
  _generationState = state || 'idle';
  _generationStallSeconds = 0;
  var active = _generationState !== 'idle';
  if (active && !_generationStatusLabel) _generationStatusLabel = '正在生成';
  if (!active) _generationStatusLabel = '';
  if (previous === 'idle' && active) _generationActiveSince = Date.now();
  if (previous === 'idle' && active && isNearChatBottom($('chat'))) adoptChatViewportFollow('generation-start');
  // A reply not shown yet is still followed to its place, which then hands the viewport back itself.
  if (!active && previous !== 'idle' && !_unshownReply && getChatViewportState().mode === 'follow')
    adoptChatViewportReading('generation-end', captureChatReadingAnchor(true));
  if (previous === 'idle' && _generationState === 'preparing') abortController = new AbortController();
  if (previous === 'idle' && active) {
    _generationDispatchesCardEvents = !(options && options.helper);
    if (_generationDispatchesCardEvents) noteCardEventGenerationStarted();
  } else if (!active && previous !== 'idle') {
    settledCardEvents = _generationDispatchesCardEvents;
    _generationDispatchesCardEvents = false;
  }
  document.body.classList.toggle('generation-active', active);
  // Scripts see by this place whether a reply is being written, and press it to stop.
  /** @type {HTMLElement} */ ($('mes_stop')).style.display = active ? 'flex' : 'none';
  renderComposerActionButton();
  var status = $('generation-status-text');
  if (status) status.textContent = generationStatusText();
  syncGenerationStatusBar();
  noteGenerationStateForStreamIndicator(_generationState);
  // A static element of index.html.
  /** @type {HTMLTextAreaElement} */ ($('send_textarea')).disabled = active;
  syncBranchReturnUndoButtons();
  syncChatHeaderTyping();
  if (settledCardEvents) noteCardEventGenerationSettled();
  syncReplyStatus();
}
// 输入区上方的状态条只在聊天里看不出正在生成时才出现：主对话回复已经有底部指示行或正在吐字的
// 气泡，再挂一句「正在生成」是同一件事说两遍；翻译、摘要这类后台任务在聊天里没有落点，仍要它。
// 流式长时间没有新数据时聊天里看不出来，提示也走它。
function syncGenerationStatusBar() {
  var bar = $('typing');
  if (!bar) return;
  // A continuation being dealt with by scripts leaves no trace in the chat either.
  var active =
      _generationState === 'idle'
        ? !!_unshownReply
        : _generationState !== 'stopping' && _generationState !== 'committing',
    shownInChat = chatShowsGenerationInline();
  bar.classList.toggle('show', active && (!shownInChat || !!_generationWaitLabel || _generationStallSeconds > 0));
}
// Transient and structured requests (memory summary, auxiliary tasks) own their own controllers,
// so the single global one cannot release them; keep them here so a stop can reach them.
/** @type {Map<AbortController, number>} */
var _transientRequestControllers = new Map();
/** @returns {boolean} */
function generationWorkPending() {
  return (
    _generationState !== 'idle' ||
    transientRequestsReleasable() ||
    _messageImageRuns.size > 0 ||
    !!_qrRun ||
    _risuExecutions.size > 0
  );
}
/** @returns {boolean} */
function transientRequestsReleasable() {
  return !!(_transientRequestControllers && _transientRequestControllers.size);
}
/**
 * @param {AbortController} controller
 * @returns {(() => void) | null} Releases this registration; null when nothing was registered.
 */
function registerTransientRequestController(controller) {
  if (!controller || !controller.signal) return null;
  _transientRequestControllers.set(controller, (_transientRequestControllers.get(controller) || 0) + 1);
  var released = false;
  renderComposerActionButton();
  return function () {
    if (released) return;
    released = true;
    var count = _transientRequestControllers.get(controller) || 0;
    if (count > 1) _transientRequestControllers.set(controller, count - 1);
    else _transientRequestControllers.delete(controller);
    renderComposerActionButton();
  };
}
/** @returns {number} */
function abortTransientRequestControllers() {
  var aborted = 0;
  Array.from(_transientRequestControllers.keys()).forEach(function (controller) {
    _transientRequestControllers.delete(controller);
    if (!controller || !controller.signal || controller.signal.aborted) return;
    aborted++;
    try {
      controller.abort();
    } catch {
      // Best-effort teardown: the target may already be closed.
    }
  });
  renderComposerActionButton();
  return aborted;
}
// The state flips to preparing synchronously inside sendMessage, so the second tap of a double tap
// on 发送 already sees 停止; ignore stop taps that land right after generation started.
function generationStopTapGuardMs() {
  return 400;
}
function handleComposerAction() {
  if (qrHasActiveRun() || _generationState !== 'idle' || transientRequestsReleasable()) {
    if (_generationState !== 'idle' && Date.now() - _generationActiveSince < generationStopTapGuardMs()) return;
    if (qrHasActiveRun()) stopStscriptRun();
    stopGeneration();
    return;
  }
  sendMessage();
}
// `silent` is for a call that already identified itself as a script whose run is gone: it is refused
// like any other, but nobody is at the screen waiting for it, so only the return value reports it.
// From taking its new id until that is saved, an emptied conversation can still go back to the old one.
// Whatever starts meanwhile would hold on to an id that may not last, so it waits for the user to ask again.
// Other conversations go on, except that `anywhere` refuses for them too: one clearing or deletion at a time.
/** @type {object | null} */
var _chatClearing = null;
/**
 * @param {boolean} [silent]
 * @param {boolean} [anywhere]
 * @returns {boolean}
 */
function refuseWhileChatClears(silent, anywhere) {
  var char = _chatClearing && getChar();
  if (!char || (!anywhere && getActiveSession(char.id) !== _chatClearing)) return false;
  if (!silent) toast('正在清空对话，请稍后再操作', 'info');
  return true;
}
/**
 * @param {string} [action]
 * @param {boolean} [silent]
 * @returns {boolean}
 */
function blockDuringGeneration(action, silent) {
  if (refuseWhileChatClears(silent)) return true;
  if (_generationState === 'idle') return false;
  if (!silent) toast('正在生成内容，请先停止再' + (action || '操作'), 'info');
  return true;
}

// Scripts hear once that a generation has ended, at the moment SillyTavern takes its stop button away: when it is
// stopped, when a streamed reply is complete and before it is reported, or when everything else is done.
/** @type {WeakMap<AppChatSession, {target: GenerationTarget, epoch: number | undefined, heard: Promise<unknown>}>} */
var _generationEndsAnnounced = new WeakMap();
/**
 * Resolves once every script has dealt with it.
 * @param {GenerationTarget} target
 * @param {AppChatSession} session
 * @param {AbortSignal} [signal]
 * @returns {Promise<unknown>}
 */
function announceGenerationEnded(target, session, signal) {
  var told = _generationEndsAnnounced.get(session);
  if (told && (told.target === target || (target.epoch && told.epoch === target.epoch))) return told.heard;
  if (cardFrontendRoundPreparing(target)) return Promise.resolve();
  // As in SillyTavern, the length of the chat, a reply still being written included.
  var heard = cardFrontendAwaitBroadcastEvent(
    CARD_FRONTEND_TAVERN_EVENT_VALUES.GENERATION_ENDED,
    [sessionMessagesShown(session).length],
    { session: session, signal: signal }
  );
  _generationEndsAnnounced.set(session, { target: target, epoch: target.epoch, heard: heard });
  heard.catch(function () {});
  return heard;
}
// Every stop is announced, whether there was anything to stop or not; one that ends the reply says so first.
/** @param {GenerationTarget | null} [target] */
function announceGenerationStopped(target) {
  target = target || generationTarget;
  var session = target && generationSessionForTarget(target);
  if (target && session) announceGenerationEnded(target, session);
  cardFrontendBroadcastEvent(CARD_FRONTEND_TAVERN_EVENT_VALUES.GENERATION_STOPPED, []);
}

function stopGeneration() {
  cancelRisuExecutions();
  cancelExpressionClassification();
  if (_qrAbort) _qrAbort.abort('已由你停止', false);
  if (_generationState === 'idle' || _generationState === 'stopping') {
    // A repeated stop is the fallback for a main request the first stop could not reach.
    var pendingController = _generationState === 'stopping' ? abortController : null;
    // Stopping the scripts that hold a reply back shows it as it is.
    announceGenerationStopped(_unshownReply && _unshownReply.target);
    abortTransientRequestControllers();
    cancelCardFrontendGeneration();
    if (pendingController && !pendingController.signal.aborted) pendingController.abort();
    return;
  }
  // Committing awaits transient helper requests; a provider that never answers one would otherwise
  // pin the composer on 正在保存回复 with no way out, so a stop has to release them here.
  if (_generationState === 'committing') {
    announceGenerationStopped();
    abortTransientRequestControllers();
    return;
  }
  ++_streamPaintEpoch;
  setGenerationState('stopping');
  announceGenerationStopped();
  presetTaskCall('onGenerationStopped');
  flushStreamDrafts('user_cancelled');
  cardScriptSendInterceptHostStop();
  // Silent and nested card runs never take over abortController, so stopping them says nothing about
  // the main request; a card run that does own the UI clears abortController while it is cancelled,
  // hence the reference is taken first.
  var mainController = abortController;
  cancelCardFrontendGeneration();
  if (mainController && !mainController.signal.aborted) mainController.abort();
  abortTransientRequestControllers();
  var target = generationTarget,
    char = generationTargetCharacter(target) || getChar(),
    session = target && char && char.id === target.charId ? generationSessionForTarget(target) : null;
  if (!session && char) session = getActiveSession(char.id);
  if (char) stopMvuRuntime(char, session);
  // The row of a new reply stays: what arrived is saved into it, or finishGeneration takes it away.
  clearStreamCursors();
}
