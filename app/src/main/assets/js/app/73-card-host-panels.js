// The interfaces card scripts draw straight into a message. They run in no frame of their own, so nothing of the app
// stands around them; one the reader operates gets the bar a card frontend has, with fullscreen and close. Whose a
// node is, 73-card-host-nodes decides; here no card and no element is known by name.
//
// Scripts fill, move, hide and replace their nodes at any time, so nothing follows single changes: whenever something
// of theirs in a message changed, all of it is looked at once more.

// Interface to its bar and the box closing takes off the page.
var _cardHostPanels = new Map(),
  // What the reader closed: scripts draw their interfaces anew at every turn.
  _cardHostPanelsClosed = new Set(),
  _cardHostPanelsDue = 0,
  // The interface filling the screen, or the place the chat has to be brought back to after one.
  _cardHostPanelFullscreen = null,
  // A badge or a row of buttons is no interface.
  CARD_HOST_PANEL_HEIGHT = 120,
  // What makes it one. Links and folds stand in prose as well.
  CARD_HOST_PANEL_CONTROLS =
    'button,input,select,textarea,canvas,iframe,audio,video,[contenteditable="true"],[data-yeyu-interactive],' +
    '[role="button"],[role="tab"],[onclick],[tabindex]',
  _cardHostPanelSizes = typeof ResizeObserver === 'function' ? new ResizeObserver(cardHostSyncPanelsLater) : null,
  // The chat's own observer does not see into a shadow tree.
  _cardHostPanelShadows =
    typeof MutationObserver === 'function' ? new MutationObserver(cardHostSyncPanelsLater) : null;
function cardHostSyncPanelsLater() {
  if (!_cardHostPanelsDue) _cardHostPanelsDue = requestAnimationFrame(cardHostSyncPanels);
}
// From the moment a script's node is known as such.
function cardHostWatchPanel(node) {
  if (node.closest('#chat > .mes')) cardHostSyncPanelsLater();
  else if (_cardHostPanelFullscreen && _cardHostPanelFullscreen.lifted && cardHostIsWindow(node))
    cardHostLift(node, 'window');
}
// A change on a message row that is not the app's own (80 chatRowTouched): nothing to see to while no script's node is
// concerned.
function cardHostNotePanelChange(element, record) {
  if (_cardHostPanelsDue) return;
  var mark = '[' + CARD_HOST_NODE_OWNER + ']',
    concerns = function (node) {
      return node.nodeType === 1 && (node.matches(mark) || !!node.querySelector(mark));
    };
  if (
    (element && element.closest(mark)) ||
    Array.prototype.some.call(record.addedNodes, concerns) ||
    Array.prototype.some.call(record.removedNodes, concerns)
  )
    cardHostSyncPanelsLater();
}
function cardHostOperates(node) {
  return (
    node.matches(CARD_HOST_PANEL_CONTROLS) ||
    !!node.querySelector(CARD_HOST_PANEL_CONTROLS) ||
    (!!node.shadowRoot && !!node.shadowRoot.querySelector(CARD_HOST_PANEL_CONTROLS))
  );
}
// In the flow of the message, large enough and with something to operate. What only wraps the message is the message
// itself. Once it has its bar it may fold itself up and keep it.
function cardHostIsPanel(node, known) {
  var rect = node.getBoundingClientRect(),
    style = rect.height >= (known ? 1 : CARD_HOST_PANEL_HEIGHT) && getComputedStyle(node);
  return (
    !!style &&
    rect.width * 2 > node.closest('#chat > .mes').clientWidth &&
    style.visibility === 'visible' &&
    !/^(?:absolute|fixed)$/.test(style.position) &&
    !rowPartsWithin(node).length &&
    cardHostOperates(node)
  );
}
// The box around an interface that shows nothing else, such as the frame a card's markup draws for it: the bar stands
// above it, and it goes when the interface is closed.
function cardHostPanelBox(panel) {
  var box = panel;
  while (
    !messageRowPart(box.parentElement) &&
    Array.prototype.every.call(box.parentElement.childNodes, function (node) {
      return node.nodeType === 1
        ? node === box || node.classList.contains('yeyu-card-panel-bar') || !node.getBoundingClientRect().height
        : node.nodeType !== 3 || !node.data.trim();
    })
  )
    box = box.parentElement;
  return box;
}
// How a closed interface is known again once its script has drawn it anew: by its message, what it is, and its number
// among those of its kind, which no other has while it stands there.
function cardHostPanelKey(panel) {
  var session = getActiveSession(D.currentCharId),
    seq = panel.closest('#chat > .mes').getAttribute('data-msg-seq'),
    kind = [session && session.id, seq, panel.tagName, panel.id, panel.classList[0] || ''].join('|'),
    taken = Array.from(_cardHostPanels.values(), function (state) {
      return state.key;
    }),
    number = 0;
  while (taken.includes(kind + '|' + number)) number++;
  return kind + '|' + number;
}
function cardHostNewPanel(panel) {
  var bar = document.createElement('div');
  bar.className = 'yeyu-card-frontend-bar yeyu-card-panel-bar';
  // It lies out by the page's own width, which only turning the screen changes.
  bar.innerHTML = cardFrontendBarHtml('panel', '关闭', '重新打开', [
    ['竖屏全屏', '竖屏全屏打开'],
    ['横屏全屏', '转成横屏全屏打开'],
  ]);
  // As a node of the same script it stays through redraws of the message and goes when the script exits.
  bar.setAttribute(CARD_HOST_NODE_OWNER, panel.getAttribute(CARD_HOST_NODE_OWNER));
  return { bar: bar, box: null, closed: false, key: cardHostPanelKey(panel) };
}
function cardHostSyncPanels() {
  _cardHostPanelsDue = 0;
  var fullscreen = _cardHostPanelFullscreen;
  if (fullscreen && fullscreen.lifted) {
    // Taken away, hidden or moved by its script, it fills the screen no longer. Nothing under it needs a bar now.
    if (
      !fullscreen.panel.matches(':popover-open') ||
      !fullscreen.panel.getBoundingClientRect().height ||
      getComputedStyle(fullscreen.panel).visibility !== 'visible'
    )
      cardHostExitPanelFullscreen();
    return;
  }
  var candidates = Array.from(document.querySelectorAll('#chat > .mes [' + CARD_HOST_NODE_OWNER + ']')).filter(
      function (node) {
        return !node.classList.contains('yeyu-card-panel-bar') && !cardHostHolder(node.parentElement);
      }
    ),
    before = null,
    write = function (change) {
      before = before || captureChatViewportLayout();
      writeChatRows(change);
    };
  // The closed ones are looked at as they would stand open, and are away again before anything is drawn.
  _cardHostPanels.forEach(function (state) {
    if (state.box.hasAttribute('data-yeyu-panel'))
      write(function () {
        state.box.removeAttribute('data-yeyu-panel');
      });
  });
  _cardHostPanels.forEach(function (state, panel) {
    if (candidates.includes(panel) && cardHostIsPanel(panel, true)) return;
    _cardHostPanels.delete(panel);
    write(function () {
      state.bar.remove();
    });
  });
  candidates.forEach(function (panel) {
    if (_cardHostPanelSizes) _cardHostPanelSizes.observe(panel);
    if (_cardHostPanelShadows && panel.shadowRoot)
      _cardHostPanelShadows.observe(panel.shadowRoot, { childList: true, subtree: true });
    var state = _cardHostPanels.get(panel);
    if (!state && !cardHostIsPanel(panel)) return;
    state = state || cardHostNewPanel(panel);
    state.box = cardHostPanelBox(panel);
    if (state.bar.nextSibling !== state.box)
      write(function () {
        state.box.before(state.bar);
      });
    if (state.bar.getBoundingClientRect().bottom <= state.box.getBoundingClientRect().top + 1) {
      _cardHostPanels.set(panel, state);
      return;
    }
    // Standing beside something, it has no place above it.
    _cardHostPanels.delete(panel);
    write(function () {
      state.bar.remove();
    });
  });
  _cardHostPanels.forEach(function (state) {
    var closed = _cardHostPanelsClosed.has(state.key);
    if (closed || state.closed)
      write(function () {
        if (closed) state.box.setAttribute('data-yeyu-panel', 'closed');
        if (closed !== state.closed) cardFrontendToggleButtons(state.bar, !closed);
      });
    state.closed = closed;
  });
  if (before) restoreChatViewportLayout(before);
}

// ---- fullscreen ----
// The page goes fullscreen and the interface fills it from the layer above everything, in its place: moved elsewhere,
// its frames would load again and its script would no longer find it. Made fullscreen by itself, it would leave the
// windows its script opens at the end of the page out of reach; those are lifted along, above it.

// What the browser itself styles in that layer.
var CARD_HOST_LAYER_LOOK = ['position', 'width', 'height', 'color', 'background-color', 'overflow-x', 'overflow-y'].concat(
  ['top', 'right', 'bottom', 'left'].flatMap(function (side) {
    return [side, 'margin-' + side, 'padding-' + side, 'border-' + side + '-style', 'border-' + side + '-width'];
  })
);
// A window of the script whose interface fills the screen.
function cardHostIsWindow(node) {
  return node.parentNode === document.body && cardHostNodeOwner(node) === _cardHostPanelFullscreen.owner;
}
function cardHostLift(node, as) {
  if (node.hasAttribute('popover') || typeof node.showPopover !== 'function') return;
  if (node.matches('style,script,link,dialog')) return;
  var look = node.computedStyleMap(),
    stood = CARD_HOST_LAYER_LOOK.map(function (name) {
      return String(look.get(name));
    }),
    written = new Map();
  node.setAttribute('popover', 'manual');
  _cardHostPanelFullscreen.lifted.push({ node: node, written: written });
  try {
    node.showPopover();
  } catch {
    // It stays where it is; the attribute goes with the others.
  }
  // What the script had not styled is put back as it was: a rule for all of it would also beat what a script says in
  // the shadow tree of its own node.
  CARD_HOST_LAYER_LOOK.forEach(function (name, at) {
    if (String(look.get(name)) === stood[at]) return;
    if (as === 'fullscreen' && name === 'background-color' && !cardHostColorAlpha(stood[at])) return;
    node.style.setProperty(name, stood[at]);
    written.set(name, node.style.getPropertyValue(name));
  });
  node.setAttribute('data-yeyu-panel', as);
}
function cardHostLower(row) {
  var node = row.node;
  // It may be off the page already. Unless the hiding is settled before the attribute goes, a WebView that has just
  // been turned back shows the node with nothing laid out inside.
  if (node.matches(':popover-open')) node.hidePopover();
  void node.offsetHeight;
  node.removeAttribute('popover');
  node.removeAttribute('data-yeyu-panel');
  row.written.forEach(function (value, name) {
    // Not what the script has written over it since.
    if (node.style.getPropertyValue(name) === value) node.style.removeProperty(name);
  });
}
function cardHostOpenPanelFullscreen(panel, mode) {
  if (typeof panel.showPopover !== 'function') {
    toast('当前手机系统不支持卡片全屏显示', 'err');
    return;
  }
  var state = { panel: panel, owner: cardHostNodeOwner(panel), lifted: null };
  cardFrontendKeepFullscreenHostScroll(state);
  _cardHostPanelFullscreen = state;
  cardFrontendNativeFullscreenMode(mode);
  Promise.resolve(document.documentElement.requestFullscreen()).then(
    function () {
      if (_cardHostPanelFullscreen !== state || !state.panel || !panel.isConnected) {
        cardHostExitPanelFullscreen();
        return;
      }
      state.lifted = [];
      cardHostLift(panel, 'fullscreen');
      Array.from(document.body.children)
        .filter(cardHostIsWindow)
        .sort(function (a, b) {
          return (parseInt(getComputedStyle(a).zIndex) || 0) - (parseInt(getComputedStyle(b).zIndex) || 0);
        })
        .forEach(function (node) {
          cardHostLift(node, 'window');
        });
      cardHostSyncPanelsLater();
    },
    function (error) {
      cardHostLeavePanelFullscreen();
      toast('无法进入卡片全屏：' + String((error && error.message) || error), 'err');
    }
  );
}
function cardHostExitPanelFullscreen() {
  if (cardFrontendFullscreenElement()) document.exitFullscreen().catch(function () {});
  else cardHostLeavePanelFullscreen();
}
function cardHostLeavePanelFullscreen() {
  var state = _cardHostPanelFullscreen;
  if (!state || !state.panel || cardFrontendFullscreenElement()) return;
  if (state.lifted) state.lifted.forEach(cardHostLower);
  // Only the chat's place is still needed, until the window has turned back.
  state.panel = state.lifted = null;
  cardFrontendNativeFullscreenMode('');
  cardFrontendRestoreFullscreenHostScroll(state, true);
  cardHostSyncPanelsLater();
}
// A press on one of the bar's buttons.
function cardHostPressPanel(button) {
  var entry = Array.from(_cardHostPanels).find(function (row) {
    return row[1].bar.contains(button);
  });
  if (!entry) return;
  if (button.classList.contains('yeyu-card-frontend-fullscreen-action')) {
    cardHostOpenPanelFullscreen(entry[0], button.getAttribute('data-frontend-mode'));
    return;
  }
  if (button.classList.contains('yeyu-card-frontend-stop')) _cardHostPanelsClosed.add(entry[1].key);
  else _cardHostPanelsClosed.delete(entry[1].key);
  cardHostSyncPanels();
}
document.addEventListener('fullscreenchange', cardHostLeavePanelFullscreen);
window.addEventListener('resize', function () {
  var state = _cardHostPanelFullscreen;
  if (state && !state.panel) cardFrontendRestoreFullscreenHostScroll(state, window.innerHeight >= window.innerWidth);
});
