// ===== Reading navigation =====
// One popover under the chat header: the whole conversation as a strip of bars, steps through it, and a list
// of its floors that turns into search results while a keyword is typed. The text comes from the conversation
// search and the scrolling from the viewport entries, both in 80.
var CHAT_NAVIGATION_BARS = 96,
  _chatNavigation = {
    open: false,
    folded: false,
    sessionId: '',
    index: -1,
    origin: -1,
    hits: null,
    drag: null,
    stale: false,
  },
  _chatNavigationRevision = 0,
  _chatNavigationSearch = null,
  _chatNavigationFill = null,
  _chatNavigationFrame = 0;
function chatNavigationConversation() {
  var char = getChar(),
    sess = char ? getActiveSession(char.id) : null;
  return { char: char, sess: sess, msgs: (sess && sess.msgs) || [] };
}
function chatSearchCurrentKeyword(char, sess) {
  var charId = String((char && char.id) || ''),
    sessionId = String((sess && sess.id) || '');
  if (_chatSearchState.charId !== charId || _chatSearchState.sessionId !== sessionId) {
    _chatSearchState.charId = charId;
    _chatSearchState.sessionId = sessionId;
    _chatSearchState.keyword = '';
    clearTimeout(_chatSearchTimer);
    $('chat-anchor-search').value = '';
  }
  return _chatSearchState.keyword;
}
function applyChatSearchKeyword() {
  var input = $('chat-anchor-search');
  if (!_chatNavigation.open || _chatSearchState.keyword === input.value) return;
  _chatSearchState.keyword = input.value;
  renderChatNavigation();
}
function clearChatSearchKeyword() {
  clearTimeout(_chatSearchTimer);
  $('chat-anchor-search').value = '';
  applyChatSearchKeyword();
  $('chat-anchor-search').focus();
}
function scheduleChatSearchKeyword() {
  clearTimeout(_chatSearchTimer);
  _chatSearchTimer = setTimeout(applyChatSearchKeyword, CHAT_SEARCH_DEBOUNCE_MS);
}
function chatFloorText(view, message, env, depth) {
  if (!chatSearchableMessage(message)) return String(message.content || '');
  if (!isRisuCharacter(view.char)) return chatSearchReadableText(view.char, view.sess, message, env, { depth: depth });
  // A Risu body is evaluated off this thread; the list shows its source without markup instead of waiting.
  var raw = risuStripAssetMacros(String(message.content || ''));
  if (message.role === 'assistant') raw = splitAssistantResponseText(raw).content;
  return window.YeyuPure.readableMessageText(stripHtmlComments(raw));
}
function chatFloorHtml(message, index, body) {
  return (
    '<button type="button" class="anchor-preview" data-floor="' +
    index +
    '"><b>' +
    esc(message.role === 'system' ? '旁白' : displayName(message.role === 'user' ? 'user' : 'char')) +
    '<small>第 ' +
    (index + 1) +
    ' 条' +
    (message.hidden ? ' · 已隐藏' : '') +
    '</small></b><span>' +
    (body || '') +
    '</span></button>'
  );
}
// A long conversation has more floors than anyone scrolls through, so a floor reads its text once it is near.
function watchChatFloors(view, list) {
  if (_chatNavigationFill) _chatNavigationFill.disconnect();
  var depths = typeof regexScriptMessageDepths === 'function' ? regexScriptMessageDepths(view.msgs) : [];
  _chatNavigationFill = new IntersectionObserver(
    function (entries, observer) {
      var env = chatSearchEnvironment(view.char, view.sess);
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        var floorIndex = Number(entry.target.dataset.floor),
          message = view.msgs[floorIndex];
        if (message)
          entry.target.lastElementChild.textContent =
            chatFloorText(view, message, env, depths[floorIndex]).replace(/\s+/g, ' ').trim().slice(0, 120) || '（空消息）';
      });
    },
    { root: list, rootMargin: '240px 0px' }
  );
  list.querySelectorAll('[data-floor]').forEach(function (row) {
    _chatNavigationFill.observe(row);
  });
}
// The results of a keyword, null without one, or undefined once a later search, a closed popover or another
// conversation has made them pointless.
async function findChatNavigationHits(view, keyword) {
  var revision = ++_chatNavigationRevision;
  if (_chatNavigationSearch) _chatNavigationSearch.abort();
  _chatNavigationSearch = new AbortController();
  if (!keyword) return null;
  try {
    var hits = await chatSearchResults(view.char, view.msgs, keyword, { signal: _chatNavigationSearch.signal });
    return revision === _chatNavigationRevision && chatNavigationConversation().sess === view.sess ? hits : undefined;
  } catch (error) {
    if (error.name !== 'AbortError') risuScriptError(error);
    if (revision === _chatNavigationRevision) $('chat-anchor-place').textContent = '搜索已停止';
    return undefined;
  }
}
function drawChatNavigationList(view, keyword) {
  var list = $('chat-anchor-list'),
    hits = _chatNavigation.hits;
  if (_chatNavigationFill) _chatNavigationFill.disconnect();
  if (!hits) {
    list.innerHTML = view.msgs
      .map(function (message, index) {
        return chatFloorHtml(message, index);
      })
      .join('');
    watchChatFloors(view, list);
    return;
  }
  list.innerHTML = hits.length
    ? hits
        .map(function (hit) {
          var snippet = window.YeyuPure.matchSnippetHtml(hit.text, keyword, CHAT_SEARCH_SNIPPET_CHARS);
          return chatFloorHtml(view.msgs[hit.index], hit.index, snippet);
        })
        .join('')
    : '<p class="ui-empty">这段对话里没有包含这个词的消息</p>';
}
// A redraw of the conversation behind it leaves the list where the reader scrolled it.
async function renderChatNavigation(redraw) {
  var view = chatNavigationConversation(),
    list = $('chat-anchor-list');
  if (!view.sess || !_chatNavigation.open) return;
  var keyword = chatSearchCurrentKeyword(view.char, view.sess).trim();
  $('chat-anchor-clear').hidden = !$('chat-anchor-search').value;
  if (keyword && !redraw) {
    // Results of the word before are gone at once: nothing may still lead to them.
    _chatNavigation.hits = [];
    list.replaceChildren();
    $('chat-anchor-place').textContent = '搜索中…';
  }
  var hits = await findChatNavigationHits(view, keyword);
  if (hits === undefined) return;
  _chatNavigation.hits = hits;
  _chatNavigation.index = Math.min(_chatNavigation.index, view.msgs.length - 1);
  _chatNavigation.origin = Math.min(_chatNavigation.origin, view.msgs.length - 1);
  var top = redraw
      ? Array.from(list.querySelectorAll('[data-floor]')).find(function (row) {
          return row.offsetTop + row.offsetHeight > list.scrollTop;
        })
      : null,
    offset = top ? list.scrollTop - top.offsetTop : 0;
  drawChatNavigationList(view, keyword);
  paintChatNavigationBars(view.msgs);
  if (_chatNavigation.drag != null) return paintChatNavigationPlace(_chatNavigation.drag);
  paintChatNavigationPlace(_chatNavigation.index);
  var kept = top && list.querySelector('[data-floor="' + top.dataset.floor + '"]');
  if (kept) list.scrollTop = kept.offsetTop + offset;
}
// One bar for each message, as long as the message is.
function drawChatSpine(bars, msgs, most) {
  var count = Math.min(most, msgs.length);
  while (bars.children.length > count) bars.lastChild.remove();
  while (bars.children.length < count) bars.appendChild(document.createElement('i'));
  Array.from(bars.children).forEach(function (bar, position) {
    // Past the bar limit a bar stands for a run of messages, as tall as the longest of them.
    var run = msgs.slice(
      Math.ceil((position * msgs.length) / count),
      Math.ceil(((position + 1) * msgs.length) / count)
    );
    var longest = run.reduce(function (most, message) {
      return String(message.content || '').length > String(most.content || '').length ? message : most;
    });
    bar.dataset.role = longest.role;
    bar.style.setProperty(
      '--bar',
      String(Math.max(0.14, Math.min(1, Math.log10(10 + String(longest.content || '').length) / 4)))
    );
  });
  return count;
}
function markChatSpine(bars, index, total) {
  Array.from(bars.children).forEach(function (bar, position) {
    bar.classList.toggle('is-current', position === Math.floor((index * bars.children.length) / total));
  });
}
function paintChatNavigationBars(msgs) {
  var bars = $('chat-anchor-bars'),
    count = drawChatSpine(bars, msgs, CHAT_NAVIGATION_BARS),
    found = new Set(
      (_chatNavigation.hits || []).map(function (hit) {
        return Math.floor((hit.index * count) / msgs.length);
      })
    );
  bars.classList.toggle('is-dense', count > 60);
  Array.from(bars.children).forEach(function (bar, position) {
    bar.classList.toggle('is-off', !!_chatNavigation.hits && !found.has(position));
  });
}
function paintChatNavigationPlace(index) {
  var total = chatNavigationConversation().msgs.length,
    rail = $('chat-anchor-rail'),
    list = $('chat-anchor-list'),
    hits = _chatNavigation.hits,
    current = list.querySelector('.is-current'),
    row = list.querySelector('[data-floor="' + index + '"]'),
    at = hits
      ? hits.findIndex(function (hit) {
          return hit.index === index;
        })
      : -1;
  markChatSpine($('chat-anchor-bars'), index, total);
  $('chat-anchor-place').textContent = !hits
    ? '第 ' + (index + 1) + ' 条，共 ' + total + ' 条'
    : at < 0
      ? '找到 ' + hits.length + ' 条'
      : '找到的第 ' + (at + 1) + ' 条，共 ' + hits.length + ' 条';
  rail.setAttribute('aria-valuemax', String(total));
  rail.setAttribute('aria-valuenow', String(index + 1));
  rail.setAttribute('aria-valuetext', '第 ' + (index + 1) + ' 条');
  if (current) current.classList.remove('is-current');
  if (row) {
    row.classList.add('is-current');
    list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
  }
  var back = $('chat-anchor-return');
  back.hidden = !_chatNavigation.folded || index === _chatNavigation.origin;
  back.textContent = '返回第 ' + (_chatNavigation.origin + 1) + ' 条';
}
// Going somewhere folds the list away, so the place shows below the strip while the steps stay at hand.
function foldChatNavigation(folded) {
  _chatNavigation.folded = folded;
  $('chat-anchor-panel').classList.toggle('is-folded', folded);
  $('chat-anchor-list').inert = folded;
  $('chat-anchor-fold').setAttribute('aria-expanded', String(!folded));
  if (!folded && _chatNavigation.stale) refreshChatNavigation();
  paintChatNavigationPlace(_chatNavigation.index);
}
function toggleChatNavigationList() {
  foldChatNavigation(!_chatNavigation.folded);
}
// Messages settle below what stays of the popover. One at the very top of the conversation cannot be moved
// clear of it, so the popover leaves instead.
function goToChatFloor(index) {
  _chatNavigation.index = index;
  foldChatNavigation(true);
  var chat = $('chat'),
    steps = $('chat-anchor-panel').querySelector('.chat-anchor-steps').getBoundingClientRect(),
    inset = Math.max(0, steps.bottom + $('chat-anchor-return').offsetHeight + 12 - chat.getBoundingClientRect().top);
  chat.style.scrollPaddingTop = inset + 'px';
  jumpToMessage(index);
  chat.style.scrollPaddingTop = '';
  var row = chat.querySelector('[mesid="' + index + '"]');
  if (row && row.getBoundingClientRect().top < chat.getBoundingClientRect().top + inset - 12) closeChatNavigation();
}
function returnToChatFloor() {
  goToChatFloor(_chatNavigation.origin);
}
// While searching, the steps go from one result to the next.
function stepChatNavigation(step) {
  var from = _chatNavigation.index,
    last = chatNavigationConversation().msgs.length - 1,
    hits = _chatNavigation.hits;
  if (!hits) return goToChatFloor(Math.max(0, Math.min(last, from + step)));
  var ahead = hits
    .map(function (hit) {
      return hit.index;
    })
    .filter(function (index) {
      return step > 0 ? index > from : index < from;
    });
  if (ahead.length) goToChatFloor(step > 0 ? ahead[0] : ahead[ahead.length - 1]);
}
function leaveChatNavigation(note) {
  var origin = _chatNavigation.origin,
    sessionId = _chatNavigation.sessionId;
  closeChatNavigation();
  toast(note, 'info', {
    label: '返回第 ' + (origin + 1) + ' 条',
    run: function () {
      var sess = chatNavigationConversation().sess;
      if (sess && sess.id === sessionId) jumpToMessage(origin);
    },
  });
}
async function goToChatStart() {
  leaveChatNavigation('已到开头');
  await jumpToConversationStart();
}
function goToChatEnd() {
  leaveChatNavigation('已到最新');
  setChatScrollBoundary(true);
}
function chatNavigationFloorAt(clientX) {
  var box = $('chat-anchor-bars').getBoundingClientRect(),
    share = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
  return Math.round(share * (chatNavigationConversation().msgs.length - 1));
}
// Holding the strip runs the list along with the finger; letting go is what moves the conversation.
function setupChatNavigation() {
  var rail = $('chat-anchor-rail'),
    input = $('chat-anchor-search');
  function drag(event) {
    var floor = chatNavigationFloorAt(event.clientX);
    if (floor !== _chatNavigation.drag) playSound('notch');
    _chatNavigation.drag = floor;
    paintChatNavigationPlace(_chatNavigation.drag);
  }
  function release(event) {
    var floor = _chatNavigation.drag;
    if (floor == null) return;
    _chatNavigation.drag = null;
    if (event.type === 'pointerup') goToChatFloor(floor);
    else paintChatNavigationPlace(_chatNavigation.index);
  }
  rail.addEventListener('pointerdown', function (event) {
    rail.setPointerCapture(event.pointerId);
    drag(event);
  });
  rail.addEventListener('pointermove', function (event) {
    if (_chatNavigation.drag != null) drag(event);
  });
  rail.addEventListener('pointerup', release);
  rail.addEventListener('pointercancel', release);
  rail.addEventListener('keydown', function (event) {
    var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    stepChatNavigation(step);
  });
  $('chat-anchor-list').addEventListener('click', function (event) {
    var row = event.target.closest('[data-floor]');
    if (!row) return;
    closeChatNavigation();
    jumpToMessage(Number(row.dataset.floor));
  });
  input.addEventListener('focus', function () {
    if (_chatNavigation.folded) foldChatNavigation(false);
  });
  input.addEventListener('input', function (event) {
    // Searching intermediate IME composition repeats work and can interrupt composition.
    if (!event.isComposing) scheduleChatSearchKeyword();
  });
  input.addEventListener('compositionend', scheduleChatSearchKeyword);
}
function setChatNavigationOpen(open) {
  var panel = $('chat-anchor-panel');
  _chatNavigation.open = open;
  $('chat-navigation-reveal').setAttribute('aria-expanded', String(open));
  transitionUiVisibility(panel, open, function () {
    panel.classList.toggle('open', open);
  });
}
function closeChatNavigation() {
  if (!_chatNavigation.open) return;
  clearTimeout(_chatSearchTimer);
  _chatSearchState.keyword = $('chat-anchor-search').value;
  _chatNavigationRevision++;
  if (_chatNavigationSearch) _chatNavigationSearch.abort();
  if (_chatNavigationFill) _chatNavigationFill.disconnect();
  setChatNavigationOpen(false);
}
function toggleChatNavigation() {
  if (_chatNavigation.open) return closeChatNavigation();
  if (!chatNavigationConversation().sess) return;
  closeChatTools();
  closeSessionManager();
  var index = Math.max(0, getVisibleMessageIndex());
  Object.assign(_chatNavigation, {
    sessionId: chatNavigationConversation().sess.id,
    index: index,
    origin: index,
    hits: null,
    drag: null,
    stale: false,
  });
  setChatNavigationOpen(true);
  foldChatNavigation(false);
  renderChatNavigation();
  $('chat-anchor-panel').focus({ preventScroll: true });
}
// Folded away, the list waits to be redrawn until it shows again.
function refreshChatNavigation() {
  if (_chatNavigationFrame) return;
  _chatNavigationFrame = requestAnimationFrame(function () {
    _chatNavigationFrame = 0;
    _chatNavigation.stale = _chatNavigation.folded;
    if (_chatNavigation.open && !_chatNavigation.folded) renderChatNavigation(true);
  });
}
// Runs after every redraw of the conversation. An open popover belongs to the conversation it was opened on.
function updateChatAnchors() {
  var view = chatNavigationConversation(),
    reveal = $('chat-navigation-reveal');
  reveal.hidden = !view.msgs.length;
  reveal.style.display = view.msgs.length ? '' : 'none';
  syncReplyActions();
  if (!_chatNavigation.open) return;
  if (view.msgs.length && view.sess.id === _chatNavigation.sessionId) refreshChatNavigation();
  else closeChatNavigation();
}
