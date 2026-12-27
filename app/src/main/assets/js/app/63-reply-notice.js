// ===== Replies written in the background =====
// What the native shell may know of the main conversation's reply, so that it can keep the app alive while one is
// being written and say when it is there. The shell is only told that something changed and then reads
// nativeReplyStatus() itself: no caller hands it a state or any text. The state lives in this closure and what the
// shell reads cannot be replaced, so a card script has to start a real reply to be heard of.
var {
  syncReplyStatus,
  settleReplyStatus,
  askForReplyNotice,
  replyNoticeShown,
  replyNoticeChosen,
  chooseReplyNotice,
  setupReplyNotice,
} = (function () {
  var bridge = window.AndroidBridge,
    connected = !!bridge && typeof bridge.onReplyStatusChanged === 'function',
    ready = false,
    run = 0,
    state = 'idle',
    conversation = { charId: '', sessionId: '' },
    // Whether Android lets the app notify; without the shell nothing stands in the way.
    allowed = !connected,
    // A question only the shell can put to the user: 'first' is asked once ever, 'switch' when the switch is turned on.
    ask = '',
    switchedOn = false,
    // What the user set the switch to, saved or not, while Android's refusal hides it.
    choice = true;
  function poke() {
    try {
      if (connected) bridge.onReplyStatusChanged();
    } catch {
      // The shell is going away; there is nobody left to tell.
    }
  }
  // Called whenever the generation state moves. Only a generation with a target writes to a conversation;
  // translation and requests of card scripts have none.
  function syncReplyStatus() {
    if (!generationTarget || _generationState === 'idle' || state === 'working') return;
    run++;
    state = 'working';
    conversation = { charId: generationTarget.charId, sessionId: generationTarget.sessionId };
    poke();
  }
  // The generation of `target` is over. Its outcome is what was set along the way: 'saved' once the whole reply is
  // stored, 'none' when there was no reply to write. Anything else the user did not stop was not finished.
  function settleReplyStatus(target) {
    if (!target || generationTarget !== target || state !== 'working') return;
    if (isGenerationCancelled() && target.replyOutcome !== 'saved') state = 'idle';
    else state = { saved: 'saved', none: 'idle' }[target.replyOutcome] || 'failed';
    poke();
  }
  // Read by MainActivity; null until the app has started.
  function nativeReplyStatus() {
    if (!ready) return null;
    var question = ask;
    ask = '';
    return {
      run: run,
      state: state,
      charId: conversation.charId,
      sessionId: conversation.sessionId,
      notify: D.settings.replyNotice !== false,
      ask: question,
    };
  }
  // The first message sent asks for the permission, unless the user turned the reminder off.
  function askForReplyNotice() {
    if (allowed || D.settings.replyNotice === false) return;
    ask = 'first';
    poke();
  }
  // A tapped notification. The reader may have moved to another conversation while the reply was written.
  async function openReplyConversation(charId, sessionId) {
    if (
      !D.characters.some(function (char) {
        return char.id === charId;
      })
    )
      return;
    switchAppPage('chat');
    await selectCharacter(charId);
    if (D.currentCharId === charId && getActiveSession(charId).id !== sessionId) await switchSession(sessionId);
  }

  // ----- The switch in settings -----
  // It shows whether a reminder would really appear, so it reads off while Android refuses the app. The user's own
  // choice is kept apart from that: it is what counts as unsaved and what is saved.
  function replyNoticeShown(wanted) {
    choice = wanted !== false;
    return choice && allowed;
  }
  function replyNoticeChosen(input) {
    return allowed ? input.checked : choice;
  }
  function chooseReplyNotice(input, value) {
    choice = value;
    input.checked = value && allowed;
  }
  // The shell's answer, which also closes a question the switch had asked.
  function setReplyNoticeAllowed(value) {
    var input = $('s-reply-notice'),
      turnedOn = switchedOn && value;
    switchedOn = false;
    if (allowed === value) return;
    var chosen = turnedOn || replyNoticeChosen(input);
    allowed = value;
    chooseReplyNotice(input, chosen);
    syncSettingsPage();
  }
  function setupReplyNotice() {
    var input = $('s-reply-notice');
    input.addEventListener('change', function () {
      if (!input.checked || allowed) return;
      input.checked = false;
      switchedOn = true;
      ask = 'switch';
      poke();
    });
    ready = true;
    poke();
  }
  // What the shell calls by name.
  Object.entries({ nativeReplyStatus, setReplyNoticeAllowed, openReplyConversation }).forEach(function (entry) {
    Object.defineProperty(window, entry[0], { value: entry[1] });
  });
  return {
    syncReplyStatus,
    settleReplyStatus,
    askForReplyNotice,
    replyNoticeShown,
    replyNoticeChosen,
    chooseReplyNotice,
    setupReplyNotice,
  };
})();
