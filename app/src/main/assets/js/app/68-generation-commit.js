// ===== Streaming viewport and formal message commit =====
var WORLD_BOOK_MESSAGE_DETAIL_LIMIT = 120;
function compactWorldBookMetrics(metrics) {
  if (!metrics || typeof metrics !== 'object') return null;
  function metricCount(value) {
    var number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.round(number)) : 0;
  }
  function metricText(value, limit) {
    return String(value == null ? '' : value).slice(0, limit);
  }
  var latest = {},
    order = [];
  (Array.isArray(metrics.details) ? metrics.details : []).forEach(function (detail, index) {
    if (!detail || typeof detail !== 'object') return;
    var key = metricText(detail.runtimeKey || detail.id || detail.name || 'row_' + index, 160);
    if (!Object.prototype.hasOwnProperty.call(latest, key)) order.push(key);
    latest[key] = {
      runtimeKey: metricText(detail.runtimeKey, 160),
      id: metricText(detail.id, 160),
      name: metricText(detail.name, 160),
      status: metricText(detail.status, 64),
      reason: metricText(detail.reason, 240),
    };
  });
  return {
    matched: metricCount(metrics.matched),
    activated: metricCount(metrics.activated),
    injected: metricCount(metrics.injected),
    dropped: metricCount(metrics.dropped),
    tokens: metricCount(metrics.tokens),
    details: order.slice(0, WORLD_BOOK_MESSAGE_DETAIL_LIMIT).map(function (key) {
      return latest[key];
    }),
  };
}
function isNearChatBottom(ct) {
  return !!ct && ct.scrollHeight - ct.scrollTop - ct.clientHeight < 36;
}
var VIEWPORT_INTENT_EVENTS = ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'mousedown', 'keydown'];
var _chatViewportOwner = {
  epoch: 1,
  mode: 'reading',
  reason: 'init',
  charId: null,
  sessionId: null,
  contextId: 1,
  renderId: 0,
  anchor: null,
};
var currentChatViewportIdentity = function () {
  var char = getChar(),
    sess = char ? getActiveSession(char.id) : null;
  return { charId: (char && char.id) || null, sessionId: (sess && sess.id) || null };
};
function isChatViewportScrollIntent(event) {
  return (
    !!event &&
    (event.type === 'wheel' ||
      event.type === 'touchmove' ||
      (event.type === 'keydown' && /^(Arrow|Page|Home|End| )/.test(event.key || '')))
  );
}
function chatTargetSelected(target) {
  var id = currentChatViewportIdentity();
  return !!target && target.charId === id.charId && target.sessionId === id.sessionId;
}
// Asked anew at every use: a reader who leaves the conversation and comes back sees the same reply go on.
// A switch selects its conversation before the list is redrawn, and until then the rows on the page, which
// may carry the same seq, still belong to the other one.
var chatViewportTargetVisible = function (target) {
  var ct = document.getElementById('chat');
  return (
    chatTargetSelected(target) &&
    !!ct &&
    ct.getAttribute('data-chat-reconcile') === chatPageKey(target.charId, target.sessionId)
  );
};
// Whether a reply is being written for the selected conversation, drawn or about to be.
function chatReplyBeingWritten() {
  return (_generationState === 'preparing' || _generationState === 'streaming') && chatTargetSelected(generationTarget);
}
// Whether a generation is at work in the selected conversation; one left running in another does not count.
function chatGenerationHere() {
  return _generationState !== 'idle' && chatTargetSelected(generationTarget);
}
var syncChatViewportOwnerIdentity = function () {
  var id = currentChatViewportIdentity();
  if (_chatViewportOwner.charId !== id.charId || _chatViewportOwner.sessionId !== id.sessionId) {
    _chatViewportOwner.contextId++;
    _chatReaderScroll.upAt = -Infinity;
    // Unread content belongs to the conversation it arrived in.
    clearChatNewContentMark();
  }
  _chatViewportOwner.charId = id.charId;
  _chatViewportOwner.sessionId = id.sessionId;
  return id;
};
var captureChatViewportTask = function (ct) {
  var id = currentChatViewportIdentity();
  return {
    epoch: _chatViewportOwner.epoch,
    renderId: _chatViewportOwner.renderId,
    charId: id.charId,
    sessionId: id.sessionId,
    ct: ct || null,
  };
};
var chatViewportTaskMatches = function (task) {
  var id = currentChatViewportIdentity();
  return (
    !!task &&
    task.epoch === _chatViewportOwner.epoch &&
    task.renderId === _chatViewportOwner.renderId &&
    task.charId === id.charId &&
    task.sessionId === id.sessionId &&
    (!task.ct || task.ct === document.getElementById('chat'))
  );
};
var _chatViewportWrittenTop = null,
  // Where the list last stood, which tells the direction of the next scroll, and where its end was then.
  _chatViewportLastTop = 0,
  _chatViewportLastMax = 0;
// The chat is following its bottom for as long as this holds a session; see the bottom-follow block
// below `settleViewportAfterMedia`.
var _chatBottomFollow = null;
var writeChatViewportTop = function (ct, top) {
  if (!ct) return;
  ct.scrollTop = top;
  _chatViewportWrittenTop = _chatViewportLastTop = ct.scrollTop;
  // Every scroll this application performs on the chat goes through here, which is what lets the
  // bottom follow tell its own corrections apart from the reader moving the list.
  chatBottomFollowNotePosition(_chatBottomFollow, ct);
};
var syncActiveViewportOwner = function () {
  if (!_activeViewportState || _activeViewportState.released) return;
  if (
    _activeViewportState.charId !== _chatViewportOwner.charId ||
    _activeViewportState.sessionId !== _chatViewportOwner.sessionId
  ) {
    releaseViewportState(_activeViewportState);
    _activeViewportState = null;
    return;
  }
  _activeViewportState.followBottom = _chatViewportOwner.mode === 'follow';
  _activeViewportState.epoch = _chatViewportOwner.epoch;
};
function getChatViewportState() {
  return {
    mode: _chatViewportOwner.mode,
    reason: _chatViewportOwner.reason,
    epoch: _chatViewportOwner.epoch,
    renderId: _chatViewportOwner.renderId,
    contextId: _chatViewportOwner.contextId,
    charId: _chatViewportOwner.charId,
    sessionId: _chatViewportOwner.sessionId,
    follow: _chatViewportOwner.mode === 'follow',
    anchor: _chatViewportOwner.anchor,
  };
}
var retainChatViewportRender = function () {
  _chatViewportOwner.epoch += 1;
  _chatViewportOwner.renderId += 1;
  syncChatViewportOwnerIdentity();
  syncActiveViewportOwner();
  // A redraw rebuilds the list and puts back the position it sampled before rebuilding; while the
  // chat is following its bottom that sample must not become the new reading position.
  chatBottomFollowRepin();
  return _chatViewportOwner.epoch;
};
var rememberChatViewportAnchor = function (anchor) {
  if (_chatViewportOwner.mode === 'reading') _chatViewportOwner.anchor = anchor || null;
  return _chatViewportOwner.anchor;
};
function adoptChatViewportFollow(reason) {
  // Following the bottom means nothing below can stay unread.
  clearChatNewContentMark();
  endChatReaderScroll();
  _chatViewportOwner.epoch += 1;
  _chatViewportOwner.renderId += 1;
  if (_chatViewportOwner.mode !== 'follow') {
    _chatViewportOwner.mode = 'follow';
    _chatViewportOwner.reason = reason || 'follow';
  } else if (reason) _chatViewportOwner.reason = reason;
  _chatViewportOwner.anchor = null;
  syncChatViewportOwnerIdentity();
  syncActiveViewportOwner();
  startChatBottomFollow(document.getElementById('chat'));
  return _chatViewportOwner.epoch;
}
function adoptChatViewportReading(reason, anchor) {
  // Taking a reading position is the reader (or a navigation they asked for) claiming the viewport,
  // which ends any bottom follow. The one exception is the generation handing the viewport back when
  // it finishes: the reply is committed but the card frontends under it are still being started one
  // by one, and staying on the newest message through that is the whole point of the follow.
  if (CHAT_BOTTOM_FOLLOW_KEEP_REASONS.indexOf(reason) < 0) stopChatBottomFollow();
  endChatReaderScroll();
  _chatViewportOwner.epoch += 1;
  _chatViewportOwner.renderId += 1;
  if (_chatViewportOwner.mode !== 'reading') {
    _chatViewportOwner.mode = 'reading';
    _chatViewportOwner.reason = reason || 'reading';
  } else if (reason) _chatViewportOwner.reason = reason;
  _chatViewportOwner.anchor = anchor || null;
  syncChatViewportOwnerIdentity();
  syncActiveViewportOwner();
  // "The newest message" is itself a reading position — it is what opening a chat with no saved
  // position adopts. Holding it is the same job as following the bottom after a reply, so the same
  // state takes it: otherwise entering a long chat from the session or character list would be left
  // to each card frontend's own compensation, which is what drifted 5294px in the first place.
  if (anchor && anchor.bottom === true) startChatBottomFollow(document.getElementById('chat'));
  return _chatViewportOwner.epoch;
}
// A drag fires scroll and touchmove many times between two paints, and every anchor sample measures the
// rows above the viewport. The reader takes the viewport on the event itself — the epoch moves at once,
// so no older task can put a position back under the finger — while where they stand is sampled once,
// in the next frame. While the list moves the sample stops at card frames' boxes; anything that later
// restores a position samples it again itself.
var _chatGestureSample = { frame: 0, epoch: 0, moving: false };
function sampleChatViewportAnchorLater(moving) {
  _chatGestureSample.epoch = _chatViewportOwner.epoch;
  if (moving) _chatGestureSample.moving = true;
  if (_chatGestureSample.frame) return;
  var sample = function () {
    var outsideFrames = _chatGestureSample.moving;
    _chatGestureSample.frame = 0;
    _chatGestureSample.moving = false;
    // Anything that claimed the viewport since then (a navigation, a redraw) brought its own anchor.
    if (_chatGestureSample.epoch === _chatViewportOwner.epoch)
      rememberChatViewportAnchor(captureChatReadingAnchor(true, outsideFrames));
  };
  if (typeof requestAnimationFrame === 'function') _chatGestureSample.frame = requestAnimationFrame(sample);
  else sample();
}
function adoptChatViewportGesture(reason, moving) {
  // Any other claim ends the reader's scroll; this one is made by it.
  var scrolledAt = _chatReaderScroll.at,
    wavers = _chatReaderScroll.wavers;
  adoptChatViewportReading(reason, null);
  _chatReaderScroll.at = scrolledAt;
  _chatReaderScroll.wavers = wavers;
  sampleChatViewportAnchorLater(moving);
}
function adoptChatViewportScroll() {
  forgetLostChatReading();
  adoptChatViewportGesture('user-scroll', true);
}
// Back at the bottom by the reader's own scroll: the newest message is held again, whether a reply is being
// written, has just been, or nothing is going on.
function resumeChatBottomFollow() {
  if (chatGenerationHere()) adoptChatViewportFollow('user-scroll-bottom');
  else adoptChatViewportReading('user-scroll-bottom', { bottom: true });
}
function ensureViewportState(target, ct) {
  var state = {};
  if (!ct) return state;
  var id = currentChatViewportIdentity();
  state.ct = ct;
  state.followBottom = _chatViewportOwner.mode === 'follow';
  state.scrollTop = ct.scrollTop;
  state.epoch = _chatViewportOwner.epoch;
  state.charId = (target && target.charId) || id.charId;
  state.sessionId = (target && target.sessionId) || id.sessionId;
  _activeViewportState = state;
  return state;
}
var _boundChatViewportHost = null,
  // Counts gestures that actually move this list: a wheel, a finger drag or a navigation key. The
  // programmatic entries that call noteChatViewportUserIntent() with no event are not gestures, so
  // features that must wait for the reader (loading earlier history) can tell the two apart.
  _chatViewportUserScrolls = 0,
  // The reader's own scrolling: when it was last seen, when it last pulled towards earlier messages, where the
  // finger is, and whether it has left the bottom by no more than a waver. A scroll that follows within the time
  // below is the reader's, a fling's later steps included.
  _chatReaderScroll = { at: -Infinity, upAt: -Infinity, y: null, wavers: false };
const CHAT_READER_SCROLL_MS = 600;
const CHAT_READER_PULL_MS = 250;
// How close to the end counts as being there for a reader who scrolls.
const CHAT_BOTTOM_REACH_PX = 8;
// A claim on the viewport ends the reader's scroll; a redraw of the same rows does not, a fling goes on through it.
function endChatReaderScroll() {
  _chatReaderScroll.at = -Infinity;
  _chatReaderScroll.wavers = false;
}
function chatReaderPulls() {
  return performance.now() - _chatReaderScroll.upAt <= CHAT_READER_PULL_MS;
}
function chatViewportUserScrollCount() {
  return _chatViewportUserScrolls;
}
// Which way a gesture pulls the list: -1 towards earlier messages, 1 towards the end, 0 neither. A finger is read on
// the screen, as a frame it is on moves along; a card frontend reports its own as `pull`.
function chatGesturePull(event) {
  if (event.type === 'wheel') return Math.sign(event.deltaY);
  if (event.type === 'keydown') {
    if (/^(ArrowUp|PageUp|Home)$/.test(event.key || '')) return -1;
    if (/^(ArrowDown|PageDown|End)$/.test(event.key || '')) return 1;
    return event.key === ' ' ? (event.shiftKey ? -1 : 1) : 0;
  }
  if (Number.isFinite(event.pull)) return event.pull;
  if (event.type !== 'touchstart' && event.type !== 'touchmove') return 0;
  var touch = event.touches && event.touches[0],
    y = touch ? touch.screenY : null,
    before = _chatReaderScroll.y;
  _chatReaderScroll.y = y;
  return event.type === 'touchmove' && y !== null && before !== null ? Math.sign(before - y) : 0;
}
// A gesture says who moves the list next, not that it has moved. While the newest message is held, only the list
// really leaving the bottom ends that (chatBottomFollowHandleScroll): a tap, a long press or a finger rubbing along
// the end changes nothing. Elsewhere the reader takes the viewport at once, so nothing older puts a position back
// under the finger. Without an event it is a navigation the reader asked for, which claims the viewport outright.
var onBoundChatViewportIntent = function (event) {
  if (!event) {
    forgetLostChatReading();
    adoptChatViewportReading('user-intent', captureChatReadingAnchor(true));
    return;
  }
  // What is done in an interface of a message that fills the screen moves nothing here.
  if (event.target && event.target.closest && event.target.closest('[data-yeyu-panel="fullscreen"]')) return;
  var now = performance.now(),
    scrolls = isChatViewportScrollIntent(event),
    pull = chatGesturePull(event),
    ct = _boundChatViewportHost;
  if (pull < 0) _chatReaderScroll.upAt = now;
  if (scrolls) {
    _chatViewportUserScrolls++;
    _chatReaderScroll.at = now;
    _chatTouch = null;
  }
  // A list that is at its end already, as when it has just become shorter, does not move under the pull.
  if (
    !chatBottomFollowing() &&
    pull > 0 &&
    ct &&
    ct.scrollHeight - ct.clientHeight - ct.scrollTop <= CHAT_BOTTOM_REACH_PX
  )
    resumeChatBottomFollow();
  if (ct) _chatViewportLastMax = ct.scrollHeight - ct.clientHeight;
  if (!chatBottomFollowing()) adoptChatViewportGesture('user-intent', scrolls);
  else if (!scrolls) noteChatTouchEvent(event);
};
var onBoundChatViewportScroll = function () {
  var ct = _boundChatViewportHost;
  if (!ct) return;
  var top = ct.scrollTop,
    max = ct.scrollHeight - ct.clientHeight,
    gap = max - top,
    // The end as it was a moment ago counts too: a reply grows while the reader arrives there.
    reached = top >= Math.min(max, _chatViewportLastMax) - CHAT_BOTTOM_REACH_PX,
    moved = top - _chatViewportLastTop,
    written = _chatViewportWrittenTop !== null && Math.abs(top - _chatViewportWrittenTop) < 1,
    now = performance.now();
  _chatViewportLastTop = top;
  _chatViewportLastMax = max;
  _chatViewportWrittenTop = null;
  if (chatBottomFollowing()) {
    chatBottomFollowHandleScroll(_chatBottomFollow);
    return;
  }
  // Moved up and still at the very end: the list became shorter or its box taller, as when the keyboard closes.
  if (written || (moved < 0 && gap <= 1)) {
    sampleChatViewportAnchorLater(true);
    return;
  }
  if (now - _chatReaderScroll.at > CHAT_READER_SCROLL_MS) return;
  _chatReaderScroll.at = now;
  if (gap > CHAT_BOTTOM_REACH_PX) _chatReaderScroll.wavers = false;
  if (moved > 0 && reached) resumeChatBottomFollow();
  else adoptChatViewportScroll();
};
// A finger that wavered by a few pixels along the bottom and lets go there never meant to leave it.
var onBoundChatViewportScrollEnd = function () {
  var ct = _boundChatViewportHost;
  if (!ct || !_chatReaderScroll.wavers || chatBottomFollowing()) return;
  if (ct.scrollHeight - ct.clientHeight - ct.scrollTop <= CHAT_BOTTOM_REACH_PX) resumeChatBottomFollow();
};
// However the bottom is reached again, nothing below is unread any more.
var onChatNewContentScroll = function () {
  var ct = _boundChatViewportHost;
  if (!ct) return;
  if (isNearChatBottom(ct)) clearChatNewContentMark();
  else renderChatNewContentBadge();
};
var bindChatViewportHost = function (ct) {
  if (!ct || _boundChatViewportHost === ct) return;
  if (_boundChatViewportHost) {
    _boundChatViewportHost.removeEventListener('scroll', onBoundChatViewportScroll);
    _boundChatViewportHost.removeEventListener('scrollend', onBoundChatViewportScrollEnd);
    _boundChatViewportHost.removeEventListener('scroll', onChatNewContentScroll);
    VIEWPORT_INTENT_EVENTS.forEach(function (name) {
      _boundChatViewportHost.removeEventListener(name, onBoundChatViewportIntent);
    });
  }
  _boundChatViewportHost = ct;
  _chatViewportLastTop = ct.scrollTop;
  _chatViewportLastMax = ct.scrollHeight - ct.clientHeight;
  ct.addEventListener('scroll', onChatNewContentScroll, { passive: true });
  ct.addEventListener('scroll', onBoundChatViewportScroll, { passive: true });
  ct.addEventListener('scrollend', onBoundChatViewportScrollEnd, { passive: true });
  VIEWPORT_INTENT_EVENTS.forEach(function (name) {
    ct.addEventListener(name, onBoundChatViewportIntent, { passive: true });
  });
};
function noteChatViewportUserIntent(event) {
  onBoundChatViewportIntent(event);
}
// Sitting on the newest message is a reading position of its own: a row anchor would hold the row at
// the top of the screen instead and let a card that grows underneath push the newest message out of
// sight, which is what "opened the chat and it is not at the bottom" looks like.
function captureChatViewportLayout() {
  var ct = document.getElementById('chat');
  if (!ct) return null;
  return {
    task: captureChatViewportTask(ct),
    ct: ct,
    follow: _chatViewportOwner.mode === 'follow',
    atBottom: isNearChatBottom(ct),
    anchor: captureChatReadingAnchor(true),
  };
}
// Where a block stands in the list, sampled before it changes height. `top`, measured from where the text comes
// clear of the header, says whether the reader can see where the block begins; `bottom` is what everything under
// the block sits on.
function captureChatViewportBlock(node) {
  var ct = document.getElementById('chat');
  if (!ct || !node || !node.isConnected || !node.getBoundingClientRect) return null;
  var host = ct.getBoundingClientRect(),
    box = node.getBoundingClientRect();
  return {
    task: captureChatViewportTask(ct),
    node: node,
    top: box.top - host.top - chatClearTop(ct),
    bottom: box.bottom - host.top,
  };
}
// A block that finishes rendering while it begins above the visible area must not push what the
// reader is looking at. A row anchor cannot say that: the row the viewport starts in is usually the
// growing block itself, and holding its top in place is exactly what moves every line below it. What
// the rows below sit on is the block's bottom edge, so the scroll position is moved by however far
// that edge travelled — nothing when the browser's own scroll anchoring already absorbed the change,
// the full height difference when it did not. A block whose start is on screen is left to grow
// downwards: the reader can see that one arriving.
// A live bottom follow outranks either snapshot below: a snapshot only knows where the chat stood
// before one block changed, so once anything has pushed the newest message away it would faithfully
// restore the drifted position instead of the bottom. Placeholder swaps, fullscreen exits and Risu
// display transitions all come through here; a card frame's height report repins before it gets here.
function compensateChatViewportGrowth(before) {
  if (chatBottomFollowRepin()) return true;
  if (!before || !Number.isFinite(before.top) || before.top >= 0) return false;
  if (!chatViewportTaskMatches(before.task)) return false;
  // The text being read is waited for: its own place says more than the edge of the block it went missing from.
  if (lostChatReading()) return false;
  var after = captureChatViewportBlock(before.node);
  if (!after) return false;
  var moved = Math.round(after.bottom - before.bottom);
  if (moved) writeChatViewportTop(after.task.ct, Math.max(0, after.task.ct.scrollTop + moved));
  return true;
}
function restoreChatViewportLayout(layout) {
  if (chatBottomFollowRepin()) return;
  if (!layout || !chatViewportTaskMatches(layout.task)) return;
  if (layout.follow || layout.atBottom)
    writeChatViewportTop(layout.ct, Math.max(0, layout.ct.scrollHeight - layout.ct.clientHeight));
  else applyChatReadingAnchor(layout.anchor);
}
function settleViewport(state) {
  if (!state || !state.ct || state.released) return;
  if (_activeViewportState && _activeViewportState !== state) return;
  if (state.epoch != null && state.epoch !== _chatViewportOwner.epoch) return;
  var id = currentChatViewportIdentity();
  if (state.charId != null && state.charId !== id.charId) return;
  if (state.sessionId != null && state.sessionId !== id.sessionId) return;
  var ct = state.ct;
  if (!state.followBottom) {
    // Every repaint of a running generation lands here; when the reader has moved away from the
    // bottom, that repaint is content they have not seen.
    noteChatContentBelowReader();
    state.scrollTop = ct.scrollTop;
    return;
  }
  var bottom = Math.max(0, ct.scrollHeight - ct.clientHeight);
  if (Math.abs(ct.scrollTop - bottom) > 1) writeChatViewportTop(ct, bottom);
  state.scrollTop = ct.scrollTop;
}
function settleViewportAfterMedia(root, state) {
  if (!root || !state || !state.ct || !root.querySelectorAll) return;
  var epoch = _chatViewportOwner.epoch,
    charId = state.charId,
    sessionId = state.sessionId;
  // Token batches call this on nearly every paint, so without this guard one slow image would end
  // up carrying dozens of stacked load/error listeners.
  if (!state.mediaWatched || state.mediaWatchedEpoch !== epoch) {
    state.mediaWatched = new WeakSet();
    state.mediaWatchedEpoch = epoch;
  }
  var watched = state.mediaWatched;
  root.querySelectorAll('img').forEach(function (image) {
    if (image.complete || watched.has(image)) return;
    watched.add(image);
    var settle = function () {
      watched.delete(image);
      if (_chatViewportOwner.epoch !== epoch) return;
      if (state.charId != null && state.charId !== charId) return;
      if (state.sessionId != null && state.sessionId !== sessionId) return;
      settleViewport(state);
    };
    image.addEventListener('load', settle, { once: true });
    image.addEventListener('error', settle, { once: true });
  });
}
function settleChatThroughMedia(root, ct, apply) {
  if (!ct || typeof apply !== 'function') return;
  var task = Object.assign(captureChatViewportTask(ct), { pending: 0, stopped: false }),
    blocks = 0;
  var live = function () {
      if (!chatViewportTaskMatches(task)) detach();
      return !task.stopped;
    },
    detach = function () {
      task.stopped = true;
      if (task.observer) task.observer.disconnect();
    },
    run = function () {
      if (live()) apply();
    },
    settled = function () {
      run();
      if (--task.pending <= 0) detach();
    };
  if (root && root.querySelectorAll) {
    var risuPending = new Set(Array.from(root.querySelectorAll('.risu-display-host:not([data-risu-ready])')));
    if (risuPending.size) {
      blocks += risuPending.size;
      task.pending += risuPending.size;
      task.observer = new MutationObserver(function () {
        if (!live()) return;
        risuPending.forEach(function (host) {
          if (host.isConnected && !host.hasAttribute('data-risu-ready')) return;
          risuPending.delete(host);
          blocks--;
          settled();
        });
      });
      task.observer.observe(root, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-risu-ready'],
      });
    }
  }
  if (root) {
    _cardFrontendLive.forEach(function (item) {
      if (!item || item.heightReady) return;
      if (
        !(item.node && (root === item.node || root.contains(item.node))) &&
        !(item.frame && root.contains(item.frame))
      )
        return;
      blocks++;
      task.pending++;
      if (!item.heightWaiters) item.heightWaiters = [];
      item.heightWaiters.push(function () {
        blocks--;
        settled();
      });
    });
  }
  if (!blocks) run();
  if (typeof requestAnimationFrame === 'function')
    requestAnimationFrame(function () {
      if (!blocks) run();
    });
  if (root && root.querySelectorAll)
    root.querySelectorAll('img').forEach(function (image) {
      if (image.complete) return;
      task.pending++;
      image.addEventListener('load', settled, { once: true });
      image.addEventListener('error', settled, { once: true });
    });
  if (!task.pending && typeof requestAnimationFrame === 'function') requestAnimationFrame(detach);
}
// ---- Staying on the newest message while lazily mounted content is still growing ----
// `settleChatThroughMedia` waits only for the frames and images that exist the moment it is called.
// The mount scheduler in `73-card-frontend.js` starts the card frontends near the reading position
// one at a time long after that, and each one swaps its placeholder estimate for a real height, so a
// single settle lets go while the chat is still growing. Following the bottom is therefore a state
// that outlives one settle: it holds the newest message in place until the reader takes over.
// There is no clock on it: a deadline long enough for the mount queue on a busy main thread is also
// long enough to be wrong, and the queue is not the only late content — display transforms keep
// rebuilding the list for as long as they run. Reasons that hand the viewport to a reading position
// without the reader having asked for one are the only ones that do not end it.
var CHAT_BOTTOM_FOLLOW_KEEP_REASONS = ['generation-end'];
function stopChatBottomFollow() {
  var session = _chatBottomFollow;
  _chatBottomFollow = null;
  if (!session) return false;
  if (session.observer) session.observer.disconnect();
  session.observer = null;
  session.pinFrame = 0;
  return true;
}
// Where the list stands as far as the follow is concerned: the position it or anyone else in the
// application last wrote, and how far the content could be scrolled at that moment.
function chatBottomFollowNotePosition(session, ct) {
  if (!session || _chatBottomFollow !== session || !ct || ct !== session.ct) return;
  if (!ct.clientHeight || !ct.scrollHeight) return;
  session.expectedTop = ct.scrollTop;
  session.expectedMax = Math.max(0, ct.scrollHeight - ct.clientHeight);
}
// Whether the reader has pulled the list away from its bottom. Content that shrinks and grows again moves it as well,
// so the list has to be off its end, back from where the application left it, and by a pull the page has just seen.
// A finger on a card frontend is heard of a message later, or not at all from one that reports nothing: there a move
// back through content that has not changed its height is the reader's.
function chatBottomFollowHandleScroll(session) {
  if (!chatBottomFollowLive(session)) return;
  var ct = session.ct,
    top = ct.scrollTop,
    max = Math.max(0, ct.scrollHeight - ct.clientHeight),
    back = session.expectedTop == null ? 0 : session.expectedTop - top,
    pulled = chatReaderPulls();
  if (max - top <= 1 || back <= 1 || !(pulled || (max === session.expectedMax && back > 2))) {
    // A slow pull comes a pixel at a time and is added up from where the application left the list.
    if (!pulled || back <= 0) chatBottomFollowNotePosition(session, ct);
    return;
  }
  _chatReaderScroll.at = performance.now();
  _chatReaderScroll.wavers = max - top <= CHAT_BOTTOM_REACH_PX;
  adoptChatViewportScroll();
}
function chatBottomFollowLive(session) {
  if (!session || _chatBottomFollow !== session) return false;
  var ct = session.ct,
    id = currentChatViewportIdentity();
  if (
    !ct ||
    !ct.isConnected ||
    ct !== document.getElementById('chat') ||
    session.charId !== id.charId ||
    session.sessionId !== id.sessionId ||
    session.contextId !== _chatViewportOwner.contextId
  ) {
    stopChatBottomFollow();
    return false;
  }
  return true;
}
function chatBottomFollowPin(session) {
  if (!chatBottomFollowLive(session)) return false;
  var ct = session.ct,
    bottom = Math.max(0, ct.scrollHeight - ct.clientHeight);
  // A chat page switched away reports an empty box, and "the bottom" of an empty box is the top.
  // The reading position is restored when the page comes back, so nothing is written meanwhile.
  if (!ct.clientHeight || !ct.scrollHeight) return false;
  if (holdChatTouch()) return true;
  // Writing an unchanged value fires no scroll event, but a changed one restarts the scheduler's own
  // quiet window, so only a gap the reader would actually see is corrected.
  var moves = Math.abs(ct.scrollTop - bottom) > 1;
  if (moves) writeChatViewportTop(ct, bottom);
  // A pull that has only just begun is not taken for the place the list was left at.
  else if (!chatReaderPulls()) chatBottomFollowNotePosition(session, ct);
  if (_chatTouch) _chatTouch.top = _chatTouch.at();
  return moves;
}
// ---- What the reader opens at the bottom ----
// With nothing being written, a tap that unfolds something is a wish to read it there: what was tapped keeps its
// place and the end moves out of sight, which ends the follow. Only a change in the tapped block itself counts;
// anything else that grows meanwhile, a frontend still starting above all, goes on being followed.
var _chatTouch = null;
const CHAT_TOUCH_MS = 1200;
// `at` tells where the tapped place is on the screen, `extent` changes with the size of its block.
function noteChatTouch(node, at, extent) {
  if (chatGenerationHere() || !chatBottomFollowing()) return;
  var until = performance.now() + CHAT_TOUCH_MS;
  // One tap is several events, and what it opens may come between two of them.
  if (_chatTouch && _chatTouch.node === node && performance.now() <= _chatTouch.until) _chatTouch.until = until;
  else _chatTouch = { node: node, at: at, extent: extent, top: at(), was: extent(), until: until, task: null };
}
function noteChatTouchEvent(event) {
  var node = event.target,
    ct = document.getElementById('chat');
  if (!ct || !node || node.nodeType !== 1) return;
  var frame = node.ownerDocument === document ? null : node.ownerDocument.defaultView.frameElement,
    inFrame = function () {
      return node.getBoundingClientRect().top;
    };
  if (frame) {
    noteChatTouch(
      node,
      function () {
        return frame.getBoundingClientRect().top + inFrame();
      },
      function () {
        return frame.clientHeight + ':' + Math.round(inFrame());
      }
    );
    return;
  }
  var row = Array.from(ct.children).find(function (child) {
    return child.contains(node);
  });
  // A tap on the prose of the newest message opens nothing but its toolbar.
  if (!row || (row.classList.contains('last_mes') && !messageTapIsControl(node))) return;
  noteChatTouch(node, inFrame, function () {
    // Card frames change by themselves, and the toolbar of the newest message opens at the very end, where the
    // follow brings it into view.
    var others = Array.from(row.querySelectorAll('.yeyu-card-frontend, .risu-display-host'));
    if (row.classList.contains('last_mes')) others = others.concat(messageRowButtons(row) || []);
    return Math.round(
      others.reduce(function (height, other) {
        return height - other.getBoundingClientRect().height;
      }, row.getBoundingClientRect().height)
    );
  });
}
// Keeps the tapped place where it is once its block has changed; returns whether it did.
function holdChatTouch() {
  var touch = _chatTouch;
  if (!touch) return false;
  if (
    performance.now() > touch.until ||
    chatGenerationHere() ||
    !touch.node.isConnected ||
    !(touch.task ? chatViewportTaskMatches(touch.task) : chatBottomFollowing())
  ) {
    _chatTouch = null;
    return false;
  }
  var extent = touch.extent(),
    ct = document.getElementById('chat');
  if (extent === touch.was && !touch.task) return false;
  touch.was = extent;
  var moved = touch.at() - touch.top;
  if (Math.abs(moved) > 0.5) writeChatViewportTop(ct, Math.max(0, ct.scrollTop + moved));
  if (touch.task) return true;
  if (ct.scrollHeight - ct.clientHeight - ct.scrollTop <= 1) {
    chatBottomFollowNotePosition(_chatBottomFollow, ct);
    touch.top = touch.at();
    return true;
  }
  adoptChatViewportReading('reader-opened', captureChatReadingAnchor(true));
  touch.task = captureChatViewportTask(ct);
  return true;
}
// Content height changes are what the follow reacts to: a card frontend started after the settle, an image that
// arrives late, a block a script adds to a message. Every row is watched, whatever changes in it. The chat host's
// own box is deliberately not watched — the composer and the keyboard resize it, and those keep the reading
// position instead.
function chatBottomFollowObserve(session) {
  if (!session.observer || !session.ct) return;
  Array.from(session.ct.children).forEach(function (node) {
    // Re-observing an already observed target delivers another initial observation, which inside the
    // callback would be a loop; the set is what keeps each target registered exactly once.
    if (!node || session.observed.has(node)) return;
    session.observed.add(node);
    try {
      session.observer.observe(node);
    } catch {
      // Detached or unsupported node: it simply is not observed.
    }
  });
}
// A redraw and a frame reporting its height both end with somebody else restoring the position they
// sampled for themselves, which is a row anchor even when that row was the newest message. One
// coalesced correction two frames later gives the follow the last word without fighting them.
function chatBottomFollowSchedulePin(session) {
  if (!session || session.pinFrame || typeof requestAnimationFrame !== 'function') return;
  session.pinFrame = requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      session.pinFrame = 0;
      chatBottomFollowPin(session);
    });
  });
}
function chatBottomFollowRepin() {
  var session = _chatBottomFollow;
  if (!chatBottomFollowLive(session)) return false;
  // A redraw replaces the card frontend blocks, and the follow may have been taken before that
  // redraw even ran (opening a chat adopts "the newest message" first), so the watch list is
  // resynced here rather than only when an already watched block changes.
  chatBottomFollowObserve(session);
  chatBottomFollowPin(session);
  chatBottomFollowSchedulePin(session);
  return true;
}
function chatBottomFollowing() {
  return chatBottomFollowLive(_chatBottomFollow);
}
function startChatBottomFollow(ct) {
  if (!ct || typeof document === 'undefined' || typeof ResizeObserver !== 'function') return null;
  var session = _chatBottomFollow;
  if (chatBottomFollowLive(session)) {
    chatBottomFollowObserve(session);
    chatBottomFollowNotePosition(session, ct);
    return session;
  }
  stopChatBottomFollow();
  forgetLostChatReading();
  var id = currentChatViewportIdentity();
  session = {
    ct: ct,
    charId: id.charId,
    sessionId: id.sessionId,
    contextId: _chatViewportOwner.contextId,
    observed: new WeakSet(),
    observer: null,
    pinFrame: 0,
    expectedTop: null,
    expectedMax: null,
  };
  session.observer = new ResizeObserver(function () {
    if (!chatBottomFollowLive(session)) return;
    chatBottomFollowObserve(session);
    chatBottomFollowPin(session);
    chatBottomFollowSchedulePin(session);
  });
  _chatBottomFollow = session;
  chatBottomFollowObserve(session);
  chatBottomFollowNotePosition(session, ct);
  return session;
}
function followChatBottomThroughMedia(root, ct) {
  settleChatThroughMedia(root, ct, function () {
    writeChatViewportTop(ct, Math.max(0, ct.scrollHeight - ct.clientHeight));
  });
  startChatBottomFollow(ct);
}
// Pressing send is a request to watch the reply arrive. Whatever the reader was looking at, the list
// goes to its bottom and stays there, so the message just sent and the waiting indicator under it are
// both on screen before the first token; scrolling up afterwards hands the viewport back as usual.
function followChatBottomForSend() {
  var ct = document.getElementById('chat');
  clearChatNewContentMark();
  adoptChatViewportFollow('send');
  collapseExpandedHistory();
  if (ct) followChatBottomThroughMedia(ct, ct);
}
// ---- "New content" badge ----
// While the reader is away from the bottom, content that arrives below them is unread. The badge is
// the only way back that also re-arms the follow, and it says nothing when nothing has arrived: it is
// armed by content actually landing, not merely by the list being scrolled up.
var _chatNewContentPending = false;
function chatNewContentBadgeElement() {
  return typeof document === 'undefined' ? null : document.getElementById('chat-new-content');
}
function renderChatNewContentBadge() {
  var badge = chatNewContentBadgeElement();
  if (!badge) return;
  var ct = document.getElementById('chat'),
    hidden = !(_chatNewContentPending && ct && _chatViewportOwner.mode !== 'follow' && !isNearChatBottom(ct));
  // Asked on every scrolled frame, which must leave the page as it is.
  if (badge.hidden !== hidden) badge.hidden = hidden;
}
function clearChatNewContentMark() {
  if (!_chatNewContentPending) return;
  _chatNewContentPending = false;
  renderChatNewContentBadge();
}
function noteChatContentBelowReader() {
  var ct = document.getElementById('chat');
  if (!ct || _chatViewportOwner.mode === 'follow' || isNearChatBottom(ct)) {
    clearChatNewContentMark();
    return;
  }
  _chatNewContentPending = true;
  renderChatNewContentBadge();
}
function jumpChatToNewContent() {
  var ct = document.getElementById('chat');
  clearChatNewContentMark();
  adoptChatViewportFollow('new-content');
  if (ct) followChatBottomThroughMedia(ct, ct);
}
function releaseViewportState(state) {
  if (!state) return;
  state.released = true;
}
function clearStreamCursors(root) {
  var host = root || document;
  host.querySelectorAll('.stream-cursor').forEach(function (el) {
    el.classList.remove('stream-cursor');
    if (el.tagName === 'SPAN' && !el.textContent) el.remove();
  });
  host.querySelectorAll('.stream-active-bubble').forEach(function (el) {
    el.classList.remove('stream-active-bubble');
  });
}
// 重新生成、新候选或续写没有提交时，把流式改动过的那一行还原成它当前的正式显示。
function restoreTargetBubble(target) {
  if (!chatViewportTargetVisible(target)) return;
  var session = generationSessionForTarget(target),
    message = session && generationTargetMessageIndex(target, session) >= 0 ? session.msgs[target.messageIndex] : null,
    row = message && document.querySelector('[data-msg-seq="' + Number(message.seq) + '"]'),
    char = generationTargetCharacter(target);
  if (row && message && char) {
    var depth = regexScriptMessageDepths(session.msgs)[target.messageIndex];
    reconcileMessageRow(row, messageHtml(char, message, target.messageIndex, depth));
    syncCardFrontends(char);
    // The row keeps its Risu frames through the stream; they go back to the committed display here.
    Promise.resolve(syncRisuDisplays(char, session, session.msgs, 0)).catch(function (error) {
      console.warn('Risu 演出恢复失败', error);
    });
  }
}
// One notice per run: a real failure and a skipped tail never both reach the user, so stopping
// during the save shows a single message.
function generationPostCommitNoticeOnce(target) {
  if (!target) return true;
  if (target.postCommitWarningShown) return false;
  target.postCommitWarningShown = true;
  return true;
}
function reportGenerationPostCommitError(target, error) {
  if (error && error.name === 'AbortError') return;
  if (!generationPostCommitNoticeOnce(target)) return;
  toast('回复已保存，卡片后续处理未完成：' + String((error && error.message) || error), 'err');
}
// Switching away right after sending and stopping during the save are everyday actions, so the
// skipped tail is an ordinary notice with its own wording, separate from a real failure.
function reportGenerationSkippedTail(target) {
  // A generation the tail started itself retires that tail by taking a new epoch. That handover is
  // the intended behaviour of the reentrant path, not a round the user lost, so it stays silent.
  if (target && target.postCommitSelfSuperseded) return;
  if (!generationPostCommitNoticeOnce(target)) return;
  toast(
    target && target.variablesPending
      ? '回复已保存，变量稍后补算；本轮摘要和表情处理已跳过'
      : '回复已保存，本轮卡片脚本、摘要和表情处理已跳过',
    'info'
  );
}
var _generationPostCommitTasks = new WeakMap(),
  _generationPostCommitRuns = new WeakMap(),
  // Every tail of a session still reporting to card scripts, including the GENERATION_ENDED tail of a generation
  // without a reply, which stays out of _generationPostCommitTasks so it holds off neither edits nor the next send.
  _generationCardEventTails = new WeakMap();
function generationCardEventTailPending(session) {
  var tails = session && _generationCardEventTails.get(session);
  return !!(tails && tails.size);
}
// The guard only keeps *user* actions from interleaving with the background run; the run's own
// scripts must be able to write. A call therefore states its source in its options, because a tail
// spans many macrotasks and a module-level "current run" flag would wave through the user's own
// clicks during the same window. Two script sources exist: `postCommitRun` is the tail a slash
// command runs inside (stscript hands it over as `args._abortController.postCommitRun`, which
// `qrPerformAuto` and the preset task runtime attach), and `hostFacade` marks a call a card front
// end made through the host facade. Everything else — interface entries and slash commands the
// user typed into the composer — carries nothing and stays guarded.
function generationPostCommitCallFromScript(session, source) {
  if (!source) return false;
  if (source.hostFacade === true) return true;
  var run = source.postCommitRun;
  return !!(run && session && _generationPostCommitRuns.get(session) === run);
}
// A call that named a script source the check above did not clear — a tail whose run was already
// replaced by the generation that tail started itself — is refused without a notice: no one is at
// the screen waiting for it and the caller already learns of it from the failure return. User
// sources keep the notice.
function generationPostCommitSilentReject(session, source) {
  return !!(source && source.postCommitRun) && !generationPostCommitCallFromScript(session, source);
}
function blockDuringGenerationPostCommit(session, source) {
  if (!session || !_generationPostCommitTasks.has(session)) return false;
  if (generationPostCommitCallFromScript(session, source)) return false;
  if (!generationPostCommitSilentReject(session, source)) toast('卡片脚本处理中，请稍后再操作', 'info');
  return true;
}
// Shared guard for entries that roll back a whole-session snapshot the same way
// editMessage/deleteMessage do: active generation blocks first, then an in-flight
// post-commit background task for that session blocks too. Entries that themselves
// belong to the generation/drain pipeline (send, continue, regenerate, new candidate
// via generateMessageSwipe) must not call this — they go through awaitGenerationPostCommit.
// Callers that can be reached by a script pass that call's options as `source`.
function blockDuringGenerationOrPostCommit(action, session, source) {
  if (blockDuringGeneration(action, generationPostCommitSilentReject(session, source))) return true;
  return blockDuringGenerationPostCommit(session, source);
}
function cancelGenerationPostCommit(session) {
  var run = session && _generationPostCommitRuns.get(session);
  if (run) run.controller.abort();
}
function generationPostCommitRun(target, session) {
  var run = _generationPostCommitRuns.get(session);
  if (!run || run.epoch !== target.epoch || run.controller.signal.aborted) {
    run = { target: target, epoch: target.epoch, controller: new AbortController() };
    _generationPostCommitRuns.set(session, run);
  }
  return run;
}
async function generationBoundedWork(work, controller, timeoutMs, label) {
  try {
    return await cardFrontendAwaitWithTimeout(
      Promise.resolve().then(function () {
        if (controller.signal.aborted) throw cardFrontendAbortError(label);
        return work();
      }),
      {
        signal: controller.signal,
        timeoutMs: timeoutMs == null ? undefined : timeoutMs,
        label: label,
      }
    );
  } catch (error) {
    if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) controller.abort();
    throw error;
  }
}
async function generationTailBoundedWork(work, run, label) {
  return generationBoundedWork(work, run.controller, undefined, label);
}
// A generation started from inside a tail (an executeOnAi QR running /trigger, /continue, the
// default send of a quick reply) carries the run it belongs to; waiting for that same task would
// wait for itself forever.
function generationPostCommitReentrant(session, options) {
  var run = options && options.postCommitRun;
  if (!run || !session || _generationPostCommitRuns.get(session) !== run) return false;
  // The new generation takes a new epoch and retires this tail. That is the point of the reentrant
  // path, so the tail must not announce it as a skipped round.
  if (run.target) run.target.postCommitSelfSuperseded = true;
  return true;
}
async function awaitGenerationPostCommit(session, signal, options) {
  if (generationPostCommitReentrant(session, options)) return;
  var task = _generationPostCommitTasks.get(session),
    run = _generationPostCommitRuns.get(session);
  if (!task) return;
  try {
    await cardFrontendAwaitWithTimeout(task, {
      signal: signal,
      label: '上一条回复的卡片处理',
    });
  } catch (error) {
    // Fence before returning to the next send. A late receipt can no longer emit
    // the next event, mutate the target index or launch QR/summary/after-AI work.
    if (run) {
      run.controller.abort();
      reportGenerationPostCommitError(run.target, error);
    }
    if (_generationPostCommitTasks.get(session) === task) _generationPostCommitTasks.delete(session);
    throw error;
  }
}
// Single entry for every post-commit background task: it takes the run for this target, builds
// the shared wait options, queues behind that session's previous task, reports once and removes
// itself when settled. Nothing else writes _generationPostCommitTasks, so an early return in
// finishGeneration can no longer leave edit/delete refused until the next generation.
function queueGenerationPostCommitTask(target, sess, work, options) {
  options = options || {};
  var run = options.run || generationPostCommitRun(target, sess),
    owner =
      options.owner || (target && { charId: target.charId, sessionId: target.sessionId, epoch: target.epoch }) || null;
  if (options.abortAtQueue) run.controller.abort();
  var release = registerTransientRequestController(run.controller);
  var waitOptions = {
      signal: run.controller.signal,
      current: function () {
        return generationTargetStillLive(owner, sess, run.controller.signal);
      },
      postCommitRun: run,
    },
    previous = options.after || (sess && _generationPostCommitTasks.get(sess)) || Promise.resolve();
  var task = cardFrontendAwaitWithTimeout(previous, { signal: run.controller.signal, label: '上一条回复的卡片处理' })
    .then(function () {
      if (!waitOptions.current()) {
        if (options.reportSkip !== false) reportGenerationSkippedTail(target);
        return;
      }
      return cardFrontendAwaitWithTimeout(
        Promise.resolve().then(function () {
          if (!waitOptions.current()) throw cardFrontendAbortError('回复后续处理');
          return work(waitOptions, run);
        }),
        { signal: run.controller.signal, label: '回复后续处理' }
      );
    })
    .catch(function (error) {
      reportGenerationPostCommitError(target, error);
    })
    .finally(function () {
      release();
      if (options.settled) options.settled(waitOptions);
      if (sess && _generationPostCommitTasks.get(sess) === task) _generationPostCommitTasks.delete(sess);
      if (sess) _generationCardEventTails.get(sess).delete(task);
      noteCardEventGenerationSettled();
    });
  if (target) target.postCommitTask = task;
  if (sess && options.queue !== false) _generationPostCommitTasks.set(sess, task);
  if (sess) {
    if (!_generationCardEventTails.has(sess)) _generationCardEventTails.set(sess, new Set());
    _generationCardEventTails.get(sess).add(task);
  }
  noteCardEventGenerationStarted();
  return task;
}
function queueGenerationPostCommit(target, char, sess, reply, options, afterEvents) {
  var eventTarget = {
    index: sess.msgs.indexOf(reply),
    mode: target.mode,
    charId: target.charId,
    sessionId: target.sessionId,
    epoch: target.epoch,
  };
  return queueGenerationPostCommitTask(
    target,
    sess,
    async function (waitOptions, run) {
      var controller = run.controller;
      function current() {
        return waitOptions.current();
      }
      function indexNow() {
        return current() ? sess.msgs.indexOf(reply) : -1;
      }
      try {
        await generationBoundedWork(
          async function () {
            // ST awaits every STREAM_TOKEN_RECEIVED before saveReply, so a slow listener still hears
            // the last chunk before the reply is reported and cannot repaint it as still streaming.
            if (options && options.streamTokensDelivered) await options.streamTokensDelivered;
            if (indexNow() < 0) return;
            if (options && options.streamed) announceGenerationEnded(target, sess);
            if (options && options.untold) return;
            await promptTemplateRecordReceive(char, sess, reply, waitOptions);
            if (indexNow() < 0) return;
            // Like saveReply in ST, every generation type reports the reply with MESSAGE_RECEIVED and
            // nothing else here; a new swipe was already announced before the request started.
            eventTarget.index = indexNow();
            // A library that came to rest during the save may have told its scripts of the reply and seen them through.
            if (!target.variablesPending || cardReplyPending(reply))
              await cardFrontendMessageReceived(eventTarget, waitOptions);
            if (current()) target.messageIndex = sess.msgs.indexOf(reply);
            // The scripts may have rewritten it.
            if (options && options.show && indexNow() >= 0) await options.prepareShow(controller.signal);
          },
          controller,
          undefined,
          '回复接收事件'
        );
      } catch (error) {
        reportGenerationPostCommitError(target, error);
      }
      if (options && options.show) options.show();
      // A script may delete the reply while the events run. There is no committed message left,
      // so the tail and the after-AI fallback are both retired instead of working on a stale
      // messageIndex.
      if (current() && indexNow() < 0) {
        cardFrontendRoundForgetReply(target);
        reportGenerationSkippedTail(target);
        return;
      }
      if (!afterEvents) return;
      if (!current()) {
        reportGenerationSkippedTail(target);
        return;
      }
      await generationTailBoundedWork(
        function () {
          return afterEvents(waitOptions);
        },
        run,
        '回复后续处理',
        target
      );
    },
    {
      owner: eventTarget,
      abortAtQueue: !!(options && options.signal && options.signal.aborted),
      // However it ends, stopped or never begun, the reply is shown.
      settled: options && options.show,
    }
  );
}
// appendSwipe：正文存成目标回复的一个未显示候选。显示内容和活动候选不变，所以不回滚记忆、不失效缓存，
// 也不跑只作用于显示候选的整理（宏效果、Risu 输出、MVU、正则显示、故事方向）和卡片接收事件；
// 用户切到它时由候选切换按正常流程整理。草稿基础 hash 不含候选，同对话的其他草稿也不因此失效。
// Whether the text being committed is a reply that broke off.
function generationMetaIncomplete(meta) {
  return !!(meta && meta.generationMeta && meta.generationMeta.incomplete);
}
async function commitHiddenSwipeCandidate(target, full, meta) {
  var char = generationTargetCharacter(target),
    sess = generationSessionForTarget(target);
  if (!char || !sess) throw new Error('生成目标已不存在');
  var message = resolveGenerationTargetMessage(target, sess),
    releaseGenerationCommit = beginGenerationSessionCommit(target, sess),
    mutation = beginMessageMutation(char, sess, message),
    text = String(full == null ? '' : full);
  try {
    messageSwipeAppendHidden(
      message,
      text,
      streamDraftSourceMeta(cardReplyPendingMeta(char, meta.generationMeta, 'swipe'), meta.streamDraftId),
      joinReasoningText(
        meta.reasoning || '',
        splitAssistantDisplayText(text, generationMetaIncomplete(meta)).reasoning
      ),
      meta.toolCalls && meta.toolCalls.length ? meta.toolCalls : null
    );
    mutation.seal();
    await saveStreamDraftHandoff(meta.streamDraftId, { content: text, seq: message.seq }, 'sessions');
  } catch (error) {
    mutation.rollback();
    throw new Error('生成结果保存失败，原对话已恢复：' + error.message);
  } finally {
    releaseGenerationCommit();
  }
  if (meta.streamDraftId) removeStreamDraftInMemory(meta.streamDraftId);
  if (chatViewportTargetVisible(target)) renderChat();
  return text;
}
// 供应商给出的结束原因记在回复的生成元数据上：达到输出上限与供应商中途拦截各有提示，正常结束清掉旧标记。
// 拦截只提示并保留原因，正文照常保存，不并入未完成标记。
function recordProviderFinishReason(reply, finishReason) {
  var reason = String(finishReason || '').toLowerCase(),
    intercepted = providerInterceptedFinishReason(reason),
    next = Object.assign({}, reply.generationMeta);
  delete next.outputLimitReached;
  delete next.providerStopReason;
  if (reason === 'length') next.outputLimitReached = true;
  if (intercepted) next.providerStopReason = intercepted;
  if (Object.keys(next).length) reply.generationMeta = next;
  else delete reply.generationMeta;
  return intercepted;
}
function replyCutOffByProvider(reply) {
  var meta = reply.generationMeta || {};
  return !!(meta.outputLimitReached || meta.providerStopReason);
}
// The tools the reply called (71); a continued reply keeps the ones it has.
// Where a regenerated reply goes: over a candidate that reads the same, unless either of them called tools, whose
// records tell the two apart; otherwise after the last.
function regeneratedSwipeIndex(target, message, text, meta) {
  var called = message.swipeToolCalls || [],
    same =
      target.mode === 'swipe' || (meta.toolCalls && meta.toolCalls.length)
        ? -1
        : message.swipes.findIndex((swipe, index) => swipe === text && !called[index]);
  return same < 0 ? message.swipes.length : same;
}
function recordReplyToolCalls(reply, toolCalls) {
  if (toolCalls && toolCalls.length) reply.toolCalls = toolCalls;
  else delete reply.toolCalls;
}
// The saved reply goes on the page where its chat is open, in its own row or, to `redraw`, with the whole chat.
function paintSavedReply(target, char, sess, reply, redraw) {
  var ct = chatViewportTargetVisible(target) ? $('chat') : null,
    idx = sess.msgs.indexOf(reply);
  if (!ct) return;
  if (redraw) {
    renderChat();
    return;
  }
  if (idx < 0) return;
  // By its number that stays: messages before it may have gone while scripts dealt with it.
  var follow = _chatViewportOwner.mode === 'follow',
    readingAnchor = follow ? null : captureChatReadingAnchor(true),
    el =
      target.mode === 'new'
        ? document.getElementById('stream-msg') ||
          ct.querySelector('[data-msg-seq="' + (Number(reply.seq) || '') + '"]') ||
          ct.querySelector('[mesid="' + idx + '"]')
        : ct.querySelector('[data-msg-seq="' + (Number(reply.seq) || '') + '"]') ||
          ct.querySelector('[mesid="' + idx + '"]');
  retainChatViewportRender();
  if (!follow) rememberChatViewportAnchor(readingAnchor);
  ct.classList.add('chat-anchor-lock');
  if (el) paintSavedReplyRow(el, char, sess, reply, idx);
  else if (target.mode === 'new') appendMessageDom(char, reply, idx);
  if (follow) followChatBottomThroughMedia(el || ct, ct);
  else applyChatReadingAnchor(readingAnchor);
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      ct.classList.remove('chat-anchor-lock');
    });
  });
}
function paintSavedReplyRow(el, char, sess, reply, idx) {
  clearStreamCursors(el);
  var replyParts = assistantMessageParts(reply),
    displayOptions = { preserveImages: true, depth: regexScriptMessageDepths(sess.msgs)[idx] };
  // On Risu cards this opens the reply's display entry with these options before the render reuses it.
  regexScriptDisplayText(replyParts.content, 'assistant', char, reply, displayOptions);
  var markdownOptions = {
      role: 'assistant',
      preserveImages: true,
      mediaAssets: (char && char.media_assets) || [],
      mediaOwnerId: char && char.id,
      frontendOwner: cardFrontendOwner(char, idx),
      frontendIncomplete: messageIsIncomplete(reply),
    },
    displayBody = assistantMessageDisplayHtml(replyParts.content, char, reply, displayOptions, markdownOptions, idx);
  // The same row the chat draws, so nothing but this one element changes when the reply is saved.
  reconcileMessageRow(el, assistantRowHtml(char, reply, idx, replyParts.reasoning, displayBody));
  syncLastMessageRow($('chat'));
  updateChatAnchors();
  syncTavernAudioSession();
  syncCardAssetObjectUrlLifecycle(char);
  syncCardFrontends(char);
  // The streamed Risu frame takes the committed display in place before the full display sync,
  // which then finds it current instead of remounting it.
  Promise.resolve(syncRisuStreamDisplays(char, sess, el.querySelector('.mes_text'), sess.msgs))
    .then(function (synced) {
      if (!synced) return syncRisuDisplays(char, sess, sess.msgs, 0);
    })
    .catch(function (error) {
      console.warn('Risu 原位提交演出挂载失败', error);
    });
  // Earlier messages may display the variables this reply's output wrote.
  if (isRisuCharacter(char)) risuRepaintDisplays();
}
async function commitGeneratedResponse(target, full, meta) {
  meta = meta || {};
  var expressionEpoch = _expressionEpoch;
  if (isGenerationCancelled() && !meta.allowCancelledCommit) throw new Error('已取消');
  setGenerationState('committing');
  if (target.mode === 'appendSwipe') return commitHiddenSwipeCandidate(target, full, meta);
  const char = generationTargetCharacter(target),
    sess = generationSessionForTarget(target);
  if (!char || !sess) throw new Error('生成目标已不存在');
  // As in SillyTavern, scripts are not told of a new candidate or a continuation that broke off: the variables stay as
  // they were until it is finished or generated anew. A stop, or a stream closed without its end mark, breaks nothing off.
  var untold =
      generationMetaIncomplete(meta) &&
      meta.generationMeta.interruptionReason !== 'user_cancelled' &&
      !meta.streamClosed &&
      ['swipe', 'continue'].includes(target.mode),
    toldBefore = 0,
    // As in SillyTavern a reply that came whole is shown once the scripts have received it, so that none of what they
    // change flashes by; one that was streamed is on the page already.
    streamed = !!meta.streamed;
  var releaseGenerationCommit = beginGenerationSessionCommit(target, sess),
    mutation = null,
    committed = false;
  try {
    full = String(full == null ? '' : full);
    assertGenerationTargetOwnership(target, sess);
    const directionBefore =
        target.mode === 'new' &&
        typeof StoryDirection === 'object' &&
        StoryDirection &&
        typeof StoryDirection.progress === 'function'
          ? StoryDirection.progress(sess, sess.msgs)
          : null,
      directionUserSeq =
        directionBefore && typeof StoryDirection.latestUserSeq === 'function'
          ? StoryDirection.latestUserSeq(sess.msgs)
          : 0;
    var targetMessage = target.mode === 'new' ? null : resolveGenerationTargetMessage(target, sess),
      idx = target.messageIndex,
      reasoningBase = target.mode === 'continue' ? String(meta.continuedBase || targetMessage.content || '') : '',
      incomingReasoning = joinReasoningText(
        meta.reasoning || '',
        continuationReasoning(reasoningBase, full, generationMetaIncomplete(meta))
      ),
      reply;
    mutation = beginMessageMutation(char, sess, targetMessage);
    if (target.mode === 'continue') {
      messageRevertTranslation(targetMessage);
      toldBefore = mvuToldText(String(targetMessage.content || ''), messageActiveGenerationMeta(targetMessage)).length;
      // 续写的思考接在当前候选自己的思考后面；旧数据先落成分格，不接到别的候选的思考上。
      messageSwipeAdoptReasoning(targetMessage);
      var old = targetMessage.content,
        continuedBase = String(meta.continuedBase || old || ''),
        continuedText = continuedBase + full;
      // A summary covering this reply was made without the new text, which would then never reach the prompt.
      if (continuedText !== old) rollbackMemoryDependencies(target.charId, sess, targetMessage);
      target.speechSourceOffset = continuedBase.length;
      if (continuedText !== old)
        invalidateMessageImageCandidate(targetMessage, Math.max(0, Number(targetMessage.swipeId) || 0));
      targetMessage.content = continuedText;
      if (!Array.isArray(targetMessage.swipes) || !targetMessage.swipes.length)
        targetMessage.swipes = [String(old || '')];
      var activeSwipe = Math.max(0, Math.min(targetMessage.swipes.length - 1, Number(targetMessage.swipeId) || 0));
      targetMessage.swipes[activeSwipe] = continuedText;
      targetMessage.swipeId = activeSwipe;
      if (targetMessage.content !== old) messageRememberContinueBase(targetMessage, old);
      if (incomingReasoning)
        targetMessage.reasoning = joinReasoningText(targetMessage.reasoning || '', incomingReasoning);
      targetMessage.continued = true;
      targetMessage.time = Date.now();
      if (targetMessage.generationMeta) {
        delete targetMessage.generationMeta.incomplete;
        delete targetMessage.generationMeta.interruptionReason;
        delete targetMessage.generationMeta.interruptionStatus;
        delete targetMessage.generationMeta.interruptionDetail;
        delete targetMessage.generationMeta.sourceDraftId;
        delete targetMessage.generationMeta.visibleChars;
        delete targetMessage.generationMeta.untold;
        if (!Object.keys(targetMessage.generationMeta).length) delete targetMessage.generationMeta;
      }
      reply = targetMessage;
    } else if (target.mode === 'regenerate' || target.mode === 'swipe') {
      rollbackMemoryDependencies(target.charId, sess, targetMessage);
      messageRevertTranslation(targetMessage);
      var previous = String(targetMessage.content || '');
      if (!Array.isArray(targetMessage.swipes) || !targetMessage.swipes.length) targetMessage.swipes = [previous];
      else {
        var previousActive = Math.max(0, Math.min(targetMessage.swipes.length - 1, Number(targetMessage.swipeId) || 0));
        targetMessage.swipes[previousActive] = previous;
      }
      messageSwipeStashActive(targetMessage);
      targetMessage.content = full;
      targetMessage.swipeId = regeneratedSwipeIndex(target, targetMessage, full, meta);
      if (targetMessage.swipeId === targetMessage.swipes.length) targetMessage.swipes.push(full);
      messageSwipeRestoreActive(targetMessage);
      // 旧候选的生成元数据已随它换出；这次提交的候选只带本次提交记下的元数据。
      delete targetMessage.generationMeta;
      if (Array.isArray(targetMessage.tavernHelperSwipeInfo))
        targetMessage.tavernHelperSwipeInfo[targetMessage.swipeId] = hostWriteMessageExtra(
          targetMessage,
          targetMessage.tavernHelperSwipeInfo[targetMessage.swipeId]
        );
      if (incomingReasoning) targetMessage.reasoning = incomingReasoning;
      else delete targetMessage.reasoning;
      targetMessage.time = Date.now();
      targetMessage.regenerated = true;
      messageForgetContinueBase(targetMessage);
      if (messageSwipeHeld(sess, targetMessage)) _pendingSwipe.written = true;
      reply = targetMessage;
    } else {
      reply = {
        role: 'assistant',
        content: full,
        swipes: [full],
        swipeId: 0,
        time: Date.now(),
        seq: takeHeldMessageSeq(sess),
      };
      if (incomingReasoning) reply.reasoning = incomingReasoning;
      mutation.splice(sess.msgs, sess.msgs.length, 0, [reply]);
      idx = sess.msgs.length - 1;
      target.messageIndex = idx;
      noteStreamReplySaved(reply);
    }
    if (target.mode !== 'continue') recordReplyToolCalls(reply, meta.toolCalls);
    if (!streamed && !isRisuCharacter(char)) holdReplyFromPage(target, sess, reply);
    markMessageMacroEffects(char, reply, target.mode === 'continue' ? String(old || '').length : 0);
    // 思考用时与读者当时的折叠选择随消息保存，提交和重载都不会让思考块跳回另一个样子。
    if (!reply.reasoning) {
      delete reply.reasoningMs;
      delete reply.reasoningCollapsed;
    } else {
      var committedReasoningMs = Math.round(Number(meta.reasoningMs) || 0);
      if (committedReasoningMs > 0)
        reply.reasoningMs =
          target.mode === 'continue' ? committedReasoningMs + (Number(reply.reasoningMs) || 0) : committedReasoningMs;
      if (typeof meta.reasoningCollapsed === 'boolean') reply.reasoningCollapsed = meta.reasoningCollapsed;
    }
    if (meta.generationMeta) reply.generationMeta = meta.generationMeta;
    if (untold && mvuCanRun(char))
      reply.generationMeta = Object.assign({}, reply.generationMeta, {
        untold: mvuUntoldMark(reply.content, toldBefore),
      });
    var providerStopReason = '';
    if (Object.prototype.hasOwnProperty.call(meta, 'finishReason'))
      providerStopReason = recordProviderFinishReason(reply, meta.finishReason);
    else if (reply.generationMeta)
      reply.generationMeta.visibleChars = window.YeyuPure.visibleCharacterCount(reply.content);
    if (target && Object.prototype.hasOwnProperty.call(target, 'wbMetrics')) {
      var compactMetrics = compactWorldBookMetrics(target.wbMetrics);
      if (compactMetrics) reply.worldBookMetrics = compactMetrics;
      else delete reply.worldBookMetrics;
    }
    mutation.seal();
    if (isRisuCharacter(char))
      target.risuRollback = await risuCommitOutput(char, sess, reply, target, {
        streamed: meta.streamed,
        complete: !meta.allowCancelledCommit && !(messageActiveGenerationMeta(reply) || {}).incomplete,
      });
    var outputMessageOrder = sess.msgs.map(function (message) {
        return { message: message, role: message.role, content: message.content };
      }),
      outputTargetIndex = idx;
    idx = sess.msgs.indexOf(reply);
    target.messageIndex = idx;
    var commitController = target.commitWaitController,
      replyDepth = regexScriptMessageDepths(sess.msgs)[idx],
      prepareReplyRegexes = async function (signal) {
        if (!regexScriptMessageEligible(reply)) return;
        var index = sess.msgs.indexOf(reply);
        try {
          await prepareRegexScriptTexts(
            char,
            [
              {
                role: 'assistant',
                phase: 'display',
                depth: regexScriptMessageDepths(sess.msgs)[index],
                index: index,
                message: reply,
                text: assistantMessageParts(reply).content,
              },
            ],
            { signal: signal }
          );
        } catch (error) {
          if (!error || error.name !== 'AbortError') target.commitDisplayError = error;
        }
      };
    try {
      await generationBoundedWork(
        async function () {
          if (mvuCanRun(char)) {
            try {
              await refreshMvuAfterMutation(char, sess, { signal: commitController.signal, mutation: mutation });
            } catch (error) {
              target.commitDisplayError = error;
            }
          }
          if (commitController.signal.aborted) return;

          refreshCardScriptLibraryContext(char, sess);
          var replyText = assistantMessageParts(reply).content;
          if (idx >= 0) await prepareReplyRegexes(commitController.signal);
          if (commitController.signal.aborted) return;
          // The committed Risu reply starts from the display its stream ended on, not its raw text.
          if (idx >= 0 && isRisuCharacter(char)) {
            try {
              await risuPrimeDisplay(char, sess, reply, replyText, commitController.signal);
            } catch (error) {
              if (!error || error.name !== 'AbortError') console.warn('Risu 回复显示预热失败', error);
            }
          }
          if (commitController.signal.aborted) return;
          if (idx >= 0)
            await hydrateReferencedCardAssets(char, [
              { text: replyText, message: reply, role: 'assistant', depth: replyDepth },
            ]);
        },
        commitController,
        undefined,
        '回复保存前整理'
      );
    } catch (error) {
      target.commitDisplayError = error;
    }
    if (idx >= 0 && meta.streamDraftId) {
      mutation.capture(reply, ['generationMeta'], true);
      reply.generationMeta = streamDraftSourceMeta(reply.generationMeta, meta.streamDraftId);
      mutation.seal();
    }
    if (idx >= 0 && !untold) {
      mutation.capture(reply, ['generationMeta'], true);
      var pendingMeta = cardReplyPendingMeta(char, reply.generationMeta, generationTypeForTarget(target));
      if (pendingMeta) reply.generationMeta = pendingMeta;
      target.variablesPending = !!cardReplyPending(reply);
      mutation.seal();
    }
    mutation.capture(sess, ['storyDirection']);
    if (idx >= 0 && directionBefore && typeof StoryDirection.recordReplyRound === 'function')
      StoryDirection.recordReplyRound(
        sess,
        directionUserSeq,
        directionBefore.current && directionBefore.current.id,
        directionBefore.direction
      );
    if (typeof StoryDirection === 'object' && StoryDirection && typeof StoryDirection.reconcile === 'function')
      StoryDirection.reconcile(sess, sess.msgs);
    mutation.seal();
    try {
      await saveStreamDraftHandoff(meta.streamDraftId, idx >= 0 ? reply : null, [
        'characters',
        'personas',
        'sessions',
        'worldbook',
      ]);
      committed = true;
      closePendingSwipe(reply);
      // A reply the provider cut off, at its length limit or by a filter, is kept but is not a finished one.
      if (!meta.allowCancelledCommit && !messageIsIncomplete(reply) && !replyCutOffByProvider(reply))
        target.replyOutcome = 'saved';
      // From here on the target names the saved reply; later segments and tails find it by seq.
      target.messageSeq = Number(reply.seq) || 0;
      delete target.risuRollback;
      var risuDisplayReload = !!target.risuDisplayReloadPending;
      delete target.risuDisplayReloadPending;
      if (risuDisplayReload) risuDropDisplayCache();
    } catch (error) {
      target.messageIndex = outputTargetIndex;
      clearMvuSessionRuntime(char.id, sess.id);
      throw new Error('生成结果保存失败，原对话已恢复：' + error.message);
    }
    cardFrontendRoundReplyCommitted(target, idx);
    if (providerStopReason) toast('供应商中途拦截了这次回复（' + providerStopReason + '），已保存收到的部分', 'err');
    if (target.commitDisplayError) {
      // A stop reports once: the queued background task is already fenced and stays silent.
      if (target.commitDisplayError.name === 'AbortError') {
        if (generationPostCommitNoticeOnce(target)) toast('已停止卡片整理，回复仍已保存', 'info');
      } else reportGenerationPostCommitError(target, target.commitDisplayError);
      delete target.commitDisplayError;
    }
    if (directionBefore && typeof StoryDirection.notifyAdvance === 'function')
      StoryDirection.notifyAdvance(directionBefore, StoryDirection.progress(sess, sess.msgs));
    if (meta.streamDraftId) removeStreamDraftInMemory(meta.streamDraftId);
    var staleTask = markStreamDraftsStaleForSession(
      target.charId,
      target.sessionId,
      'base_changed',
      meta.streamDraftId
    );
    staleTask.catch(function (error) {
      console.warn('流式草稿失效标记失败', error);
    });
    idx = sess.msgs.indexOf(reply);
    target.messageIndex = idx;
    var outputMessageOrderChanged =
      outputMessageOrder.length !== sess.msgs.length ||
      outputMessageOrder.some(function (row, index) {
        return (
          row.message !== sess.msgs[index] ||
          row.role !== row.message.role ||
          (row.message !== reply && row.content !== row.message.content)
        );
      });
    function showReply(redraw) {
      paintSavedReply(target, char, sess, reply, redraw);
      refreshManualImageEntrypoints(char, sess);
      if (!meta.allowCancelledCommit && !messageIsIncomplete(reply))
        speechGenerated(target, char, sess, reply).catch(function () {
          toast('自动朗读准备失败，可点消息上的「朗读」再试', 'err');
        });
    }
    var showReceived = null;
    if (idx >= 0 && replyUnshown(reply) && chatViewportTargetVisible(target)) {
      var shown = false;
      target.replyShown = new Promise(function (resolve) {
        showReceived = function () {
          if (shown) return;
          shown = true;
          if (replyUnshown(reply)) releaseUnshownReply();
          // What scripts added behind it is on the page already; what they deleted is gone from it. A page opened during
          // the save has no row of its message.
          if (sess.msgs.includes(reply))
            showReply(
              sess.msgs.at(-1) !== reply ||
                (target.mode !== 'new' && !document.querySelector('#chat > [data-msg-seq="' + Number(reply.seq) + '"]'))
            );
          if (_generationState === 'idle' && getChatViewportState().mode === 'follow')
            adoptChatViewportReading('generation-end', captureChatReadingAnchor(true));
          resolve();
        };
      });
      _unshownReply.show = showReceived;
      if (outputMessageOrderChanged) renderChat();
    } else {
      if (replyUnshown(reply)) releaseUnshownReply();
      clearStreamPendingIndicator();
      // A display reload the reply's output asked for repaints the whole chat once the reply is saved.
      showReply(outputMessageOrderChanged || risuDisplayReload);
    }
    publishUsage(meta.usage || null, target);
    scheduleTokensBar(char);
    async function afterReceived(waitOptions) {
      waitOptions = waitOptions || {};
      if (waitOptions.current && !waitOptions.current()) {
        reportGenerationSkippedTail(target);
        return;
      }
      try {
        await qrPerformAuto('executeOnAi', waitOptions);
      } catch (error) {
        reportGenerationPostCommitError(target, error);
      }
      // Quick replies in ST are the first CHARACTER_MESSAGE_RENDERED listener, so the card hears the
      // rendered reply right after executeOnAi.
      var renderedIndex = sess.msgs.indexOf(reply);
      if (renderedIndex >= 0) {
        cardFrontendReplyReceived(renderedIndex);
        try {
          await cardFrontendAwaitBroadcastEvent(
            CARD_FRONTEND_TAVERN_EVENT_VALUES.CHARACTER_MESSAGE_RENDERED,
            [renderedIndex, generationTypeForTarget(target)],
            Object.assign({}, waitOptions, { session: sess })
          );
        } catch (error) {
          reportGenerationPostCommitError(target, error);
        }
      }
      if (!generationTargetStillLive(target, sess, waitOptions.signal)) {
        reportGenerationSkippedTail(target);
        return;
      }
      if (
        !meta.deferMemorySummary &&
        !meta.allowCancelledCommit &&
        !(reply.generationMeta && reply.generationMeta.incomplete) &&
        expressionEpoch === _expressionEpoch
      )
        autoClassifyExpression(char, sess, reply, waitOptions);
      if ((target.mode === 'new' || target.mode === 'continue') && !meta.deferMemorySummary)
        await runAutoMemorySummary(char, target.sessionId, waitOptions);
    }
    if (isRisuCharacter(char)) {
      // Risu sendAIprompt may reuse this target for another generation. Keep its
      // existing foreground lifecycle and let the coordinator finish that run.
      await afterReceived();
    } else {
      queueGenerationPostCommit(
        target,
        char,
        sess,
        reply,
        {
          signal: target.commitWaitController.signal,
          streamTokensDelivered: meta.streamTokensDelivered,
          streamed: streamed,
          untold: untold,
          prepareShow: prepareReplyRegexes,
          show: showReceived,
        },
        async function (waitOptions) {
          if (!untold) await afterReceived(waitOptions);
          if (!generationTargetStillLive(target, sess, waitOptions.signal)) {
            reportGenerationSkippedTail(target);
            return;
          }
          if (!meta.deferMemorySummary) {
            target.presetAfterAiQueued = true;
            await notifyPresetTaskAfterAi(target, waitOptions);
          }
        }
      );
      releaseGenerationCommit();
      if (!meta.deferMemorySummary) finishGeneration(target);
    }
    return full;
  } catch (error) {
    if (target.risuRollback) {
      target.risuRollback();
      delete target.risuRollback;
    }
    delete target.risuDisplayReloadPending;
    if (!committed && mutation) mutation.rollback();
    if (_unshownReply && _unshownReply.target === target) releaseUnshownReply();
    throw error;
  } finally {
    releaseGenerationCommit();
  }
}
