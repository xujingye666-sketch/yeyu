// ===== Chat page chrome =====
// The conversation runs the full height of the page and the header, composer and navigation float over it as
// capsules. Scrolling back through the conversation sends them out of the way; scrolling on, reaching the end or
// using any of them brings them back. This only moves them: the list keeps its geometry.
var CHAT_CHROME_TRAVEL = 10,
  CHAT_CHROME_GESTURE_MS = 1400,
  _chatChrome = { lastTop: 0, gestureAt: -Infinity, held: null, heldAt: 0 };
// The height of the list the reader can see between the capsules.
function chatReadableHeight(ct) {
  var style = getComputedStyle(ct);
  return Math.max(
    0,
    ct.clientHeight - (parseFloat(style.scrollPaddingTop) || 0) - (parseFloat(style.scrollPaddingBottom) || 0)
  );
}
// How far below the top of the list the text comes clear of the header; nothing covers it once the header has left.
function chatClearTop(ct) {
  return document.body.classList.contains('chat-chrome-away')
    ? 0
    : parseFloat(getComputedStyle(ct).scrollPaddingTop) || 0;
}
// Where the eye rests, in window coordinates. Near either end of the conversation, where the text cannot be moved
// to it, the line goes to meet the text. The top of the list is no end while earlier messages wait above it.
function chatReadingLine(ct) {
  var top = ct.getBoundingClientRect().top + (parseFloat(getComputedStyle(ct).scrollPaddingTop) || 0),
    height = chatReadableHeight(ct),
    above = ct.scrollTop / Math.max(1, height * 0.48),
    below = (ct.scrollHeight - ct.clientHeight - ct.scrollTop) / Math.max(1, height * 0.52),
    share = 0.48;
  // A message the reader was taken to is the one being read until they scroll, wherever on the page it came to rest.
  var held = _chatChrome.held && _chatChrome.gestureAt < _chatChrome.heldAt && _chatChrome.held.getBoundingClientRect();
  if (held && held.bottom > top && held.top < top + height)
    return Math.max(held.top, Math.min(held.bottom, top + height * share));
  if (above < 1 && !ct.querySelector('[data-earlier]')) share = Math.min(share, 0.48 * above);
  if (below < 1) share = Math.max(share, 1 - 0.52 * below);
  return top + height * share;
}
function holdReadingLine(row) {
  _chatChrome.held = row;
  _chatChrome.heldAt = performance.now();
  scheduleReadingLight();
}
// The text on the reading line: a character, or the element there when it is none.
function readingMark(ct) {
  var range = document.caretRangeFromPoint(ct.getBoundingClientRect().left + ct.clientWidth / 3, chatReadingLine(ct)),
    node = range && range.startContainer;
  if (!node || !ct.contains(node)) return null;
  if (node.nodeType !== 3 || !node.length) return node.nodeType === 1 ? node : node.parentElement;
  var at = Math.min(range.startOffset, node.length - 1);
  range.setStart(node, at);
  range.setEnd(node, at + 1);
  return range;
}
// Runs a change of style that lays the messages out anew, and keeps the text on the reading line where it stands. At
// either end of the conversation the page stays at that end by itself.
function holdReadingPlace(change) {
  var ct = $('chat'),
    end = ct.scrollHeight - ct.clientHeight - ct.scrollTop,
    mark = ct.scrollTop > 1 && end > 1 ? readingMark(ct) : null,
    middle = function () {
      var box = mark.getBoundingClientRect();
      return (box.top + box.bottom) / 2;
    },
    before = mark && middle();
  change();
  if (mark) writeOwnedChatScrollTop(ct, ct.scrollTop + middle() - before);
}
function setChatChromeAway(away) {
  document.body.classList.toggle('chat-chrome-away', away);
}
function chatChromeHeld() {
  return (
    document.body.classList.contains('keyboard-open') ||
    CHAT_HEADER_POPOVERS.some(function (popover) {
      return popover.isOpen();
    })
  );
}
function followChatChrome() {
  var ct = $('chat'),
    top = ct.scrollTop,
    moved = top - _chatChrome.lastTop;
  if (ct.scrollHeight - ct.clientHeight - top < 48 || chatChromeHeld()) {
    _chatChrome.lastTop = top;
    return setChatChromeAway(false);
  }
  if (Math.abs(moved) < CHAT_CHROME_TRAVEL) return;
  _chatChrome.lastTop = top;
  if (moved > 0) setChatChromeAway(false);
  // Only the reader's own scroll counts: loading earlier messages and jumps move the list too.
  else if (performance.now() - _chatChrome.gestureAt < CHAT_CHROME_GESTURE_MS) setChatChromeAway(true);
}
function syncContextRing(percent) {
  var ring = $('context-ring');
  ring.classList.toggle('is-on', percent > 0);
  ring.dataset.level = percent > 90 ? 'danger' : percent > 80 ? 'warn' : '';
  ring.style.setProperty('--used', String(Math.min(100, percent)));
}
const COMPOSER_MENU_SEEN_KEY = 'yeyu_composer_menu_seen';
function composerMenuSeen() {
  try {
    return localStorage.getItem(COMPOSER_MENU_SEEN_KEY) === '1';
  } catch {
    // Storage unavailable in restricted views; skip the one-time hint rather than failing.
    return true;
  }
}
function markComposerMenuSeen() {
  var toggle = $('composer-menu-toggle');
  if (toggle) toggle.classList.remove('is-hint');
  try {
    localStorage.setItem(COMPOSER_MENU_SEEN_KEY, '1');
  } catch {
    // Best-effort UI hint flag; failure does not block opening the menu.
  }
}
function syncComposerSelf() {
  $('composer-self-avatar').innerHTML = getUserAvatarHtml() || uiIcon('user');
  var toggle = $('composer-menu-toggle');
  if (toggle) toggle.classList.toggle('is-hint', !composerMenuSeen());
}
function closeComposerMenu() {
  var menu = $('composer-menu'),
    toggle = $('composer-menu-toggle');
  if (menu.hidden) return;
  var restoreFocus = menu.contains(document.activeElement);
  transitionUiVisibility(menu, false, function () {
    menu.hidden = true;
  });
  toggle.setAttribute('aria-expanded', 'false');
  if (restoreFocus) toggle.focus({ preventScroll: true });
}
function toggleComposerMenu() {
  var menu = $('composer-menu');
  if (!menu.hidden) return closeComposerMenu();
  markComposerMenuSeen();
  refreshSpeechUi();
  closeChatTools();
  closeSessionManager();
  closeChatNavigation();
  transitionUiVisibility(menu, true, function () {
    menu.hidden = false;
  });
  $('composer-menu-toggle').setAttribute('aria-expanded', 'true');
  setChatChromeAway(false);
  menu.focus({ preventScroll: true });
}
function setupChatChrome() {
  var ct = $('chat');
  ['touchmove', 'wheel'].forEach(function (name) {
    ct.addEventListener(
      name,
      function () {
        _chatChrome.gestureAt = performance.now();
      },
      { passive: true }
    );
  });
  ct.addEventListener('scroll', followChatChrome, { passive: true });
  // Writing needs the composer in its place at once, not at the next scroll.
  $('chat-input-wrap').addEventListener('focusin', function () {
    setChatChromeAway(false);
  });
  setupReadingLight(ct);
  setupChatRail();
}
// What can be done at the end of the conversation: another go at the newest reply or more of it, the reply itself
// where the reader's message still waits for one, and a picture for the newest reply wherever it stands.
function syncReplyActions() {
  var sess = chatNavigationConversation().sess,
    msgs = (sess && sess.msgs) || [],
    tail = msgs[replyTailIndex(msgs)],
    role = tail ? tail.role : '',
    picture = latestManualImageMessageIndex(sess) >= 0;
  $('reply-regenerate').hidden = role !== 'assistant' && role !== 'user';
  $('reply-regenerate').querySelector('span').textContent = role === 'user' ? '生成回复' : '重新生成';
  $('reply-continue').hidden = role !== 'assistant';
  $('composer-image-btn').hidden = !picture;
  $('reply-actions').hidden = !picture && $('reply-regenerate').hidden;
}

// ===== Reading light =====
// On a picture, immersive prose is lit where the eye rests: about half a screen of messages stands in full ink, a
// message longer than that all through, the others step back, and a pool of shade lies under the lit part, so the
// picture itself need not be turned down. The passages in the light stand nearer than the rest: they have the size they
// are laid out at, and those outside it are drawn smaller in their own place (chat.css), so nothing that comes nearer
// pushes into its neighbours. What a card draws is always lit and keeps its size, and a message whose actions are open is
// lit; neither touches the light around them. Everything here changes only when what is being read changes, as
// animations on the elements themselves: scrolling restyles nothing, and rows keep the markup their scripts and redraws
// compare.
var READING_LIGHT_DIM = 0.44,
  // The size of a passage outside the light.
  READING_LIGHT_FAR = 0.935,
  READING_LIGHT_LONG = 0.6,
  // The shares of the page around the reading line in which messages are lit, and passages of these stand nearer.
  READING_LIGHT_SPAN = 0.5,
  READING_LIGHT_REACH = 0.75,
  // Faster than this (pixels a millisecond) nothing is being read, and passages keep their size until the page slows.
  READING_LIGHT_SPEED = 1.5,
  READING_LIGHT_CARDS = '.yeyu-card-frontend, .risu-display-host, iframe, [data-yeyu-card-block]',
  _readingLight = { frame: 0, wait: 0, lit: new Set(), near: new Set(), top: 0, at: 0, state: '' };
function readingLightOn() {
  return (
    document.body.classList.contains('message-style-immersive') &&
    document.documentElement.getAttribute('data-background') === 'image'
  );
}
// The part of the page this share of it makes up around the line, whole and up against the end near either end of it.
function readingLightSpan(line, top, height, share) {
  var span = height * share,
    from = Math.max(top, Math.min(top + height - span, line - span / 2));
  return {
    size: span,
    // How much of what stands from `start` to `end` is inside.
    holds: function (start, end) {
      return Math.min(end, from + span) - Math.max(start, from);
    },
  };
}
// The message on the reading line, and those that are lit: the ones that reach well into the lit span around the line,
// and any on screen that has its actions open or holds something a card draws.
function readingLightRows(ct, line, top, height) {
  var span = readingLightSpan(line, top, height, READING_LIGHT_SPAN),
    nearest = null,
    least = Infinity,
    lit = new Set();
  ct.querySelectorAll(':scope > .msg').forEach(function (row) {
    var start = row.offsetTop - ct.scrollTop,
      end = start + row.offsetHeight,
      away = Math.max(0, start - line, line - end);
    if (
      span.holds(start, end) > Math.min(end - start, span.size) / 3 ||
      (end > 0 &&
        start < ct.clientHeight &&
        (row.classList.contains('actions-open') || row.querySelector(READING_LIGHT_CARDS)))
    )
      lit.add(row);
    if (away >= least) return;
    least = away;
    nearest = row;
  });
  if (nearest) lit.add(nearest);
  return { row: nearest, lit: lit };
}
// The passages that stand nearer: those of lit messages in the light, or all of them where the whole page is lit. A
// reply still being written is new with every paint and waits until it is whole.
function readingPassages(ct, scene) {
  var near = new Set();
  (scene.all ? ct.querySelectorAll(':scope > .msg') : scene.lit).forEach(function (row) {
    if (row.querySelector('.stream-active-bubble')) return;
    row.querySelectorAll('.mes_text .passage:not(.is-long)').forEach(function (node) {
      var box = node.getBoundingClientRect();
      if (scene.all || scene.reach.holds(box.top, box.bottom) > Math.min(box.height, scene.reach.size) / 2)
        near.add(node);
    });
  });
  return near;
}
// The registered properties that say what stands in the light (chat.css).
var READING_LIGHT_HOLDS = { opacity: '--reading-ink', scale: '--reading-size' };
function dropReadingLight(node, ids) {
  node.getAnimations().forEach(function (motion) {
    if (ids.includes(motion.id)) motion.cancel();
  });
}
// Moves an element's property from where it is drawn to a value, and keeps it there or lets it go. The browser gives
// whatever has an animation of opacity or scale a surface of its own for as long as there is one, over or not, and what
// lies above it another. So the movement ends with its time, and what stays lit is held by a registered property, which
// takes no surface and leaves the element's markup alone.
function moveReadingLight(node, property, to, options) {
  var from = getComputedStyle(node)[property],
    ids = ['reading-' + property, 'reading-hold-' + property],
    duration = options.instant ? 0 : uiMotionDuration('--motion-theme') || 0,
    held = READING_LIGHT_HOLDS[property];
  dropReadingLight(node, ids);
  if (options.hold) node.animate({ [held]: [String(to), String(to)] }, { duration: 0, fill: 'both' }).id = ids[1];
  if (!duration) return;
  var motion = node.animate([{ [property]: from === 'none' ? '1' : from }, { [property]: String(to) }], {
    duration: duration,
    easing: getComputedStyle(document.documentElement).getPropertyValue('--motion-ease').trim(),
    fill: 'both',
  });
  motion.id = ids[0];
  motion.finished.then(
    function () {
      motion.cancel();
    },
    function () {}
  );
}
// Lights these messages and lets go of the others. One a redraw has taken off the page needs nothing, and the new row
// in its place has the light at once.
function lightReadingRows(rows, all) {
  var redrawn = Array.from(_readingLight.lit).some(function (row) {
    return !row.isConnected;
  });
  _readingLight.lit.forEach(function (row) {
    if (!rows.has(row) && row.isConnected) moveReadingLight(row, 'opacity', all ? 1 : READING_LIGHT_DIM, {});
  });
  rows.forEach(function (row) {
    if (!_readingLight.lit.has(row)) moveReadingLight(row, 'opacity', 1, { hold: true, instant: redrawn });
  });
  _readingLight.lit = rows;
}
// Brings these passages nearer and lets go of the others. Those a redraw put in the place of near ones are near at once.
function bringReadingNear(passages) {
  var redrawn = Array.from(_readingLight.near).some(function (node) {
    return !node.isConnected;
  });
  _readingLight.near.forEach(function (node) {
    if (!passages.has(node) && node.isConnected) moveReadingLight(node, 'scale', READING_LIGHT_FAR, {});
  });
  passages.forEach(function (node) {
    if (!_readingLight.near.has(node)) moveReadingLight(node, 'scale', 1, { hold: true, instant: redrawn });
  });
  _readingLight.near = passages;
}
// Gives the passages back to the page's own style, which without a light has one size for all.
function releaseReadingNear() {
  _readingLight.near.forEach(function (node) {
    dropReadingLight(node, ['reading-scale', 'reading-hold-scale']);
  });
  _readingLight.near = new Set();
}
// What there is to light: the messages in the light, how far passages stand nearer, whether the lit part is a long one,
// and at which end of the conversation the page stands, if at either. A conversation that hardly scrolls has
// no place to lead the eye to, and all of it is lit.
function readingLightScene(ct) {
  var view = ct.getBoundingClientRect(),
    height = chatReadableHeight(ct),
    top = parseFloat(getComputedStyle(ct).scrollPaddingTop) || 0,
    line = chatReadingLine(ct),
    rows = readingLightRows(ct, line - view.top, top, height),
    row = rows.row,
    all = ct.scrollHeight - ct.clientHeight < height * 0.3,
    head = ct.scrollTop < height * 0.24 && !ct.querySelector('[data-earlier]'),
    foot = ct.scrollHeight - ct.clientHeight - ct.scrollTop < height * 0.24;
  return {
    all: all,
    lit: rows.lit,
    reach: readingLightSpan(line, view.top + top, height, READING_LIGHT_REACH),
    long: !!row && row.offsetHeight > height * READING_LIGHT_LONG,
    at: head ? 'head' : foot ? 'foot' : 'mid',
    top: Math.round(view.top - $('sheld').getBoundingClientRect().top),
  };
}
function placeReadingShade(ct, scene) {
  var shade = $('reading-shade'),
    span = scene.all ? 'all' : scene.long ? 'long' : 'short',
    state = [span, scene.at, scene.top].join(' ');
  if (_readingLight.state === state) return;
  _readingLight.state = state;
  shade.dataset.span = span;
  shade.dataset.at = ct.dataset.at = scene.at;
  shade.style.top = scene.top + 'px';
}
// How fast the page has moved since the last look, in pixels a millisecond.
function readingLightSpeed(ct) {
  var now = performance.now(),
    speed = Math.abs(ct.scrollTop - _readingLight.top) / Math.max(1, now - _readingLight.at);
  _readingLight.top = ct.scrollTop;
  _readingLight.at = now;
  return speed;
}
function paintReadingLight() {
  _readingLight.frame = 0;
  clearTimeout(_readingLight.wait);
  var ct = $('chat'),
    speed = readingLightSpeed(ct);
  if (!readingLightOn()) {
    lightReadingRows(new Set(), true);
    releaseReadingNear();
    _readingLight.state = '';
    return $('sheld').classList.remove('is-all-lit');
  }
  var scene = readingLightScene(ct);
  $('sheld').classList.toggle('is-all-lit', scene.all);
  lightReadingRows(scene.lit, scene.all);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) releaseReadingNear();
  else if (speed > READING_LIGHT_SPEED) _readingLight.wait = setTimeout(scheduleReadingLight, 90);
  else bringReadingNear(readingPassages(ct, scene));
  placeReadingShade(ct, scene);
}
function scheduleReadingLight() {
  if (!_readingLight.frame) _readingLight.frame = requestAnimationFrame(paintReadingLight);
}
function setupReadingLight(ct) {
  ct.addEventListener('scroll', scheduleReadingLight, { passive: true });
  // What moves the messages without a scroll: the list or the composer changing size, a picture arriving.
  new ResizeObserver(scheduleReadingLight).observe(ct);
  ct.addEventListener('load', scheduleReadingLight, true);
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', scheduleReadingLight);
  new MutationObserver(function () {
    if (readingLightOn()) scheduleReadingLight();
  }).observe(ct, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
}

// ===== Floor rail =====
// Immersive reading has no other sign of where one is, so scrolling brings up a rail of ticks at the right edge, one
// for each message. Dragging along it names the message under the finger; letting go is what moves there.
var CHAT_RAIL_TICKS = 48,
  CHAT_RAIL_LINGER_MS = 1300,
  _chatRail = { timer: 0, frame: 0, drag: null };
function chatRailReady() {
  return (
    document.body.classList.contains('message-style-immersive') &&
    !$('sheld').classList.contains('is-all-lit') &&
    chatNavigationConversation().msgs.length > 2
  );
}
function paintChatRail() {
  _chatRail.frame = 0;
  var rail = $('chat-rail'),
    msgs = chatNavigationConversation().msgs;
  if (!chatRailReady()) return rail.classList.remove('is-on');
  var index = _chatRail.drag == null ? Math.max(0, getVisibleMessageIndex()) : _chatRail.drag;
  // The ticks are measured once each time the rail comes up; scrolling only moves the mark along them.
  if (!rail.classList.contains('is-on')) drawChatSpine(rail.firstElementChild, msgs, CHAT_RAIL_TICKS);
  markChatSpine(rail.firstElementChild, index, msgs.length);
  rail.classList.toggle('is-held', _chatRail.drag != null);
  rail.lastElementChild.textContent = '第 ' + (index + 1) + ' 条';
  rail.style.setProperty('--at', String(index / Math.max(1, msgs.length - 1)));
  rail.classList.add('is-on');
  clearTimeout(_chatRail.timer);
  if (_chatRail.drag == null)
    _chatRail.timer = setTimeout(function () {
      rail.classList.remove('is-on');
    }, CHAT_RAIL_LINGER_MS);
}
function scheduleChatRail() {
  if (!_chatRail.frame) _chatRail.frame = requestAnimationFrame(paintChatRail);
}
function setupChatRail() {
  var rail = $('chat-rail'),
    drag = function (event) {
      var box = rail.firstElementChild.getBoundingClientRect(),
        share = Math.max(0, Math.min(1, (event.clientY - box.top) / Math.max(1, box.height))),
        floor = Math.round(share * (chatNavigationConversation().msgs.length - 1));
      if (floor !== _chatRail.drag) playSound('notch');
      _chatRail.drag = floor;
      scheduleChatRail();
    },
    release = function (event) {
      var floor = _chatRail.drag;
      if (floor == null) return;
      _chatRail.drag = null;
      if (event.type === 'pointerup') jumpToMessage(floor);
      scheduleChatRail();
    };
  rail.addEventListener('pointerdown', function (event) {
    rail.setPointerCapture(event.pointerId);
    drag(event);
  });
  rail.addEventListener('pointermove', function (event) {
    if (_chatRail.drag != null) drag(event);
  });
  rail.addEventListener('pointerup', release);
  rail.addEventListener('pointercancel', release);
  // Only the reader's own scroll brings it up; a reply growing at the end does not.
  $('chat').addEventListener(
    'scroll',
    function () {
      if (performance.now() - _chatChrome.gestureAt < CHAT_CHROME_GESTURE_MS) scheduleChatRail();
    },
    { passive: true }
  );
}
