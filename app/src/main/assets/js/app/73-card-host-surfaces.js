// The surfaces card scripts put on the host page: their frames stop drawing while nobody can see them, and one that
// fills the screen gives way at the edges as real fullscreen does. Whose a node is, 73-card-host-nodes decides; here
// no card and no element is known by name.

// ---- frames nobody sees ----
// A browser goes on calling the animation frames of a same-origin frame inside a closed dialog, so a game left behind
// there keeps drawing at full rate. While a frame cannot be seen its callbacks are held, and handed on in order, each
// once, when it shows again.
var _cardHostFrames = new WeakMap(),
  // Being out of sight by `visibility` alone is announced by nothing: a frame that draws is looked at again after
  // so many callbacks, a held one after so long.
  CARD_HOST_SIGHT_CALLBACKS = 30,
  CARD_HOST_SIGHT_MS = 300,
  // The numbers of held callbacks, far above any the browser gives out.
  _cardHostHeldSeq = 0x40000000,
  _cardHostFrameSight =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            var state = _cardHostFrames.get(entry.target);
            state.inView = entry.isIntersecting;
            cardHostSyncFrame(state);
          });
        })
      : null;
function cardHostHoldCallbacks(state, win) {
  var request = win.requestAnimationFrame,
    cancel = win.cancelAnimationFrame,
    // Held callbacks handed on already: the number the frame knows, and the browser's.
    handed = new Map(),
    held = new Map();
  win.requestAnimationFrame = function requestAnimationFrame(callback) {
    if (!state.hidden && ++state.calls % CARD_HOST_SIGHT_CALLBACKS === 0) cardHostSyncFrame(state);
    if (!state.hidden || typeof callback !== 'function') return request.call(win, callback);
    held.set(++_cardHostHeldSeq, callback);
    return _cardHostHeldSeq;
  };
  win.cancelAnimationFrame = function cancelAnimationFrame(id) {
    if (held.delete(id)) return;
    cancel.call(win, handed.has(id) ? handed.get(id) : id);
    handed.delete(id);
  };
  state.win = win;
  state.installed = win.requestAnimationFrame;
  state.release = function () {
    var waiting = Array.from(held);
    held.clear();
    waiting.forEach(function (row) {
      handed.set(
        row[0],
        request.call(win, function (time) {
          handed.delete(row[0]);
          row[1].call(win, time);
        })
      );
    });
  };
}
function cardHostSyncFrame(state) {
  var frame = state.frame,
    hidden =
      !state.inView ||
      (typeof frame.checkVisibility === 'function' && !frame.checkVisibility({ visibilityProperty: true }));
  clearTimeout(state.timer);
  if (hidden && state.inView && frame.isConnected)
    state.timer = setTimeout(function () {
      cardHostSyncFrame(state);
    }, CARD_HOST_SIGHT_MS);
  if (state.hidden === hidden) return;
  state.hidden = hidden;
  if (!hidden && state.release) state.release();
}
// A frame that loads another document may get a new window; a foreign one the browser stops by itself.
function cardHostWatchFrameWindow(frame, state) {
  try {
    var win = frame.contentWindow;
    if (!win || !win.document || (state.win === win && win.requestAnimationFrame === state.installed)) return;
    cardHostHoldCallbacks(state, win);
  } catch {
    // Another origin: out of reach, and not drawn while hidden anyway.
  }
}
function cardHostWatchFrame(frame) {
  var state = _cardHostFrames.get(frame);
  if (!_cardHostFrameSight || state || !cardHostHolder(frame)) return;
  state = { frame: frame, hidden: false, inView: true, calls: 0, timer: 0, win: null, installed: null, release: null };
  _cardHostFrames.set(frame, state);
  cardHostWatchFrameWindow(frame, state);
  frame.addEventListener('load', function () {
    cardHostWatchFrameWindow(frame, state);
    // Only now is it known whether its page hides what is below.
    cardHostScheduleScreen();
  });
  _cardHostFrameSight.observe(frame);
}

// ---- surfaces that fill the screen ----
// A card's own fullscreen, most often a dialog over everything and in portrait turned by 90 degrees, reaches under the
// cutout and into the gesture area, where its buttons are hard to press. It is given the size and place real fullscreen
// has; what it leaves free is black. One whose content keeps clear of an edge by itself keeps that edge.
var _cardHostScreen = null,
  _cardHostScreenFrame = 0,
  CARD_HOST_SCREEN_MEDIA = 'iframe,canvas,video,img,svg',
  CARD_HOST_SCREEN_CONTENT =
    CARD_HOST_SCREEN_MEDIA + ',button,input,select,textarea,a[href],[role="button"],[onclick],[tabindex]';
function cardHostScreenParent(node) {
  if (node.parentElement) return node.parentElement;
  var root = node.getRootNode();
  return root && root.host ? root.host : null;
}
function cardHostScreenArea() {
  var style = getComputedStyle(document.documentElement);
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    top: parseFloat(style.getPropertyValue('--safe-top')) || 0,
    bottom: parseFloat(style.getPropertyValue('--safe-bottom')) || 0,
  };
}
function cardHostCoversScreen(node, area) {
  var rect = node.getBoundingClientRect();
  return rect.left <= 1 && rect.top <= 1 && rect.right >= area.width - 1 && rect.bottom >= area.height - 1;
}
// The quarter turns a node is drawn at by itself.
function cardHostQuarterTurns(style) {
  var matrix = style.transform === 'none' ? null : new DOMMatrix(style.transform),
    turned = matrix ? (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI : 0;
  return (Math.round((turned + (parseFloat(style.rotate) || 0)) / 90) + 4) % 4;
}
function cardHostColorAlpha(color) {
  var parts = /^rgba?\(([^)]*)\)$/.exec(color),
    values = parts ? parts[1].split(/[\s,/]+/) : [];
  if (!parts) return color === 'transparent' ? 0 : 1;
  return values.length > 3 ? parseFloat(values[3]) : 1;
}
// Whether nothing of the chat shows through a node that covers it.
function cardHostHidesBelow(node, style) {
  if (cardHostColorAlpha(style.backgroundColor) > 0.98) return true;
  if (style.backgroundImage !== 'none')
    return (style.backgroundImage.match(/rgba?\([^)]*\)|transparent/g) || []).every(function (color) {
      return cardHostColorAlpha(color) > 0.98;
    });
  if (node.tagName !== 'IFRAME') return /^(?:VIDEO|IMG)$/.test(node.tagName);
  try {
    var page = node.contentDocument;
    return [page.documentElement, page.body].some(function (part) {
      return cardHostColorAlpha(node.contentWindow.getComputedStyle(part).backgroundColor) > 0.98;
    });
  } catch {
    // Another origin's page.
    return true;
  }
}
// What stands in the middle of a page, shadow roots looked into.
function cardHostMiddle(page, area) {
  var node = page.elementFromPoint(area.width / 2, area.height / 2);
  while (node && node.shadowRoot) {
    var inner = node.shadowRoot.elementFromPoint(area.width / 2, area.height / 2);
    if (!inner || inner === node) break;
    node = inner;
  }
  return node;
}
// How a surface in the middle of a page is turned: by its own node, what that stands in, and the page in its frame.
// Something small in the middle, such as a spinner, says nothing about it.
function cardHostMiddleTurns(page, area) {
  var turns = 0,
    large = false;
  for (var at = cardHostMiddle(page, area); at; at = cardHostScreenParent(at)) {
    var rect = at.getBoundingClientRect();
    if (!large && rect.width * rect.height < (area.width * area.height) / 2) continue;
    if (!large && at.tagName === 'IFRAME') turns += cardHostFrameTurns(at);
    large = true;
    turns += cardHostQuarterTurns(at.ownerDocument.defaultView.getComputedStyle(at));
  }
  return turns % 4;
}
function cardHostFrameTurns(frame) {
  try {
    return cardHostMiddleTurns(frame.contentDocument, { width: frame.clientWidth, height: frame.clientHeight });
  } catch {
    // Another origin's page.
    return 0;
  }
}
// The script's nodes around the middle of the screen that cover all of it, outermost first, when they hide what is
// below them; null for a small window, a floating button, a veil that lets the chat through or the app's own dialogs.
function cardHostFindScreen(area) {
  var covering = [],
    hides = false,
    seen = 1;
  for (var at = cardHostMiddle(document, area); at && at !== document.body; at = cardHostScreenParent(at)) {
    var root = at.getRootNode(),
      style = getComputedStyle(at);
    if (!cardHostHolder(root === document ? at : root.host)) break;
    seen *= Number(style.opacity);
    if (!cardHostCoversScreen(at, area)) continue;
    covering.unshift(at);
    hides = hides || cardHostHidesBelow(at, style);
  }
  return covering.length && hides && seen > 0.98 ? covering : null;
}
// Whether a press anywhere on the screen would land on something a script laid over the page, in however many pieces.
// What it wrote into the chat scrolls with the messages and is not in the way.
function cardHostHoldsScreen() {
  var area = cardHostScreenArea(),
    height = area.height - area.top - area.bottom,
    steps = [0.1, 0.5, 0.9];
  return steps.every(function (y) {
    return steps.every(function (x) {
      var node = document.elementFromPoint(area.width * x, area.top + height * y);
      return !!node && !!cardHostHolder(node) && !node.closest('#chat');
    });
  });
}
// Which edges a screen has to give way at. Seen in landscape both sides give way alike, by the wider of the cutout and
// the navigation area, and the lower edge by the gesture bar; upright it is the top and the bottom.
function cardHostScreenEdges(area, turns) {
  var side = Math.max(area.top, area.bottom);
  if (turns === 1) return [{ top: side, bottom: side }, { left: area.bottom }];
  if (turns === 3) return [{ top: side, bottom: side }, { right: area.bottom }];
  return [{ top: area.top }, { bottom: area.bottom }];
}
// Whether anything one looks at or presses lies in the strips along these edges.
function cardHostEdgesTaken(screen, area, edges) {
  var walker = document.createTreeWalker(screen, NodeFilter.SHOW_ELEMENT);
  for (var node = screen; node; node = walker.nextNode()) {
    var shows =
      node.matches(node === screen ? CARD_HOST_SCREEN_MEDIA : CARD_HOST_SCREEN_CONTENT) ||
      !!node.shadowRoot ||
      Array.from(node.childNodes).some(function (child) {
        return child.nodeType === 3 && child.data.trim();
      });
    if (!shows) continue;
    var rect = node.getBoundingClientRect(),
      taken =
        rect.width > 0 &&
        rect.height > 0 &&
        ((edges.top && rect.top < edges.top - 1) ||
          (edges.bottom && rect.bottom > area.height - edges.bottom + 1) ||
          (edges.left && rect.left < edges.left - 1) ||
          (edges.right && rect.right > area.width - edges.right + 1));
    if (taken && (typeof node.checkVisibility !== 'function' || node.checkVisibility({ visibilityProperty: true })))
      return true;
  }
  return false;
}
function cardHostSetScreenStyle(fit, name, value) {
  if (!fit.before.has(name))
    fit.before.set(name, [fit.node.style.getPropertyValue(name), fit.node.style.getPropertyPriority(name)]);
  fit.node.style.setProperty(name, value, 'important');
  fit.set.set(name, fit.node.style.getPropertyValue(name));
}
// Lays a node out in `box`, given in screen coordinates, whatever turns or scales it.
function cardHostFitNode(node, box) {
  var fit = { node: node, styled: node.hasAttribute('style'), before: new Map(), set: new Map() },
    rect = node.getBoundingClientRect(),
    style = getComputedStyle(node),
    // Lengths or percentages, kept as they are.
    moved = style.translate === 'none' ? [] : style.translate.split(' '),
    turned = 0;
  for (var at = node; at; at = cardHostScreenParent(at)) turned += cardHostQuarterTurns(getComputedStyle(at));
  var aside = turned % 2 === 1,
    outer = turned - cardHostQuarterTurns(style),
    scaleX = (aside ? rect.height : rect.width) / node.offsetWidth || 1,
    scaleY = (aside ? rect.width : rect.height) / node.offsetHeight || 1,
    set = function (name, value) {
      cardHostSetScreenStyle(fit, name, value);
    };
  set('transition', 'none');
  set('box-sizing', 'border-box');
  ['min-width', 'min-height'].forEach(function (name) {
    set(name, '0');
  });
  ['max-width', 'max-height'].forEach(function (name) {
    set(name, 'none');
  });
  set('width', (aside ? box.height : box.width) / scaleX + 'px');
  set('height', (aside ? box.width : box.height) / scaleY + 'px');
  // `translate` moves along the axes of what the node stands in.
  rect = node.getBoundingClientRect();
  var x = box.left - rect.left,
    y = box.top - rect.top,
    along = [
      [x, y],
      [y, -x],
      [-x, -y],
      [-y, x],
    ][outer % 4];
  set(
    'translate',
    'calc(' + (moved[0] || '0px') + ' + ' + along[0] + 'px) calc(' + (moved[1] || '0px') + ' + ' + along[1] + 'px)'
  );
  return fit;
}
function cardHostReleaseFit(fit) {
  fit.set.forEach(function (value, name) {
    // What the card has set since is its own.
    if (fit.node.style.getPropertyValue(name) !== value) return;
    var before = fit.before.get(name);
    fit.node.style.removeProperty(name);
    if (before[0]) fit.node.style.setProperty(name, before[0], before[1]);
  });
  if (!fit.styled && !fit.node.style.length) fit.node.removeAttribute('style');
}
function cardHostReleaseScreen() {
  var held = _cardHostScreen;
  if (!held) return;
  _cardHostScreen = null;
  held.fits.forEach(cardHostReleaseFit);
  held.layer.removeAttribute('data-yeyu-card-screen');
  if (held.ground) held.ground.remove();
}
function cardHostHoldScreen(nodes, area, edges) {
  var box = { left: 0, top: 0, right: area.width, bottom: area.height };
  edges.forEach(function (edge) {
    box.left += edge.left || 0;
    box.top += edge.top || 0;
    box.right -= edge.right || 0;
    box.bottom -= edge.bottom || 0;
  });
  box.width = box.right - box.left;
  box.height = box.bottom - box.top;
  var outermost = nodes[0],
    inTopLayer = outermost.closest(':modal,:popover-open'),
    held = { fits: [], nodes: nodes, area: area, top: box.top, layer: inTopLayer || outermost, ground: null };
  held.layer.setAttribute('data-yeyu-card-screen', '');
  if (!inTopLayer) {
    // Black under the whole screen, which also takes what is pressed beside the surface.
    held.ground = document.createElement('div');
    held.ground.className = 'yeyu-card-screen-ground';
    held.ground.style.zIndex = getComputedStyle(outermost).zIndex;
    outermost.before(held.ground);
  }
  // Most of what lies inside follows the outermost node; a stage sized by the viewport itself does not.
  nodes.forEach(function (node) {
    var rect = node.getBoundingClientRect();
    if (
      rect.left < box.left - 1 ||
      rect.top < box.top - 1 ||
      rect.right > box.right + 1 ||
      rect.bottom > box.bottom + 1
    )
      held.fits.push(cardHostFitNode(node, box));
  });
  _cardHostScreen = held;
  return held;
}
// A small window or a dialog of the app's over a screen in place leaves it as it is.
function cardHostScreenStays(area) {
  var held = _cardHostScreen,
    middle = held && cardHostMiddle(document, area);
  return (
    !!middle &&
    !held.layer.contains(middle) &&
    JSON.stringify(held.area) === JSON.stringify(area) &&
    held.nodes[0].isConnected &&
    (typeof held.nodes[0].checkVisibility !== 'function' ||
      held.nodes[0].checkVisibility({ visibilityProperty: true })) &&
    !cardHostFindScreen(area)
  );
}
function cardHostCheckScreen() {
  // Real fullscreen gives way on the native side.
  var area = cardHostScreenArea(),
    real = !!cardFrontendFullscreenElement();
  if (!real && cardHostScreenStays(area)) return;
  cardHostReleaseScreen();
  var nodes = !real && (area.top || area.bottom) ? cardHostFindScreen(area) : null;
  if (nodes) cardHostPlaceScreen(nodes, area);
  setSystemBarsGround(nodes ? cardHostTopGround(nodes) : '');
}
// What stands under the status bar with this screen up: black where it gives way, else the colour it is painted in.
function cardHostTopGround(nodes) {
  if (_cardHostScreen && _cardHostScreen.top > 0) return 'dark';
  for (var i = nodes.length - 1; i >= 0; i--) {
    var color = cardHostPageColor(nodes[i]);
    if (color)
      return pureApi().contrastRatio(color, '#ffffff') >= pureApi().contrastRatio(color, '#000000') ? 'dark' : 'light';
  }
  return '';
}
// The opaque colour of a node or of the page in its frame; '' when it has none or cannot be read.
function cardHostPageColor(node) {
  var parts = [node];
  try {
    if (node.contentDocument) parts = [node.contentDocument.body, node.contentDocument.documentElement, node];
  } catch {
    // Another origin's page.
  }
  for (var part of parts) {
    var color = part && parseCssColor(part.ownerDocument.defaultView.getComputedStyle(part).backgroundColor);
    if (color && color.alpha > 0.98) return color.hex;
  }
  return '';
}
function cardHostPlaceScreen(nodes, area) {
  var edges = cardHostScreenEdges(area, cardHostMiddleTurns(document, area)),
    taken = edges.filter(function (edge) {
      return cardHostEdgesTaken(nodes[0], area, edge);
    });
  // An edge left alone for now is looked at again when the content changes.
  if (taken.length) cardHostHoldScreen(nodes, area, taken).settled = taken.length === edges.length;
}
// Before the next paint, so a surface never shows at its full size first.
function cardHostScheduleScreen() {
  if (_cardHostScreenFrame) return;
  _cardHostScreenFrame = requestAnimationFrame(function () {
    _cardHostScreenFrame = 0;
    cardHostCheckScreen();
    if (_cardHostSurfaceObserver) _cardHostSurfaceObserver.takeRecords();
  });
}
// A screen in place stays until one of its own nodes changes or goes; what a game writes inside it is no reason to
// measure again.
function cardHostScreenTouched(records) {
  var held = _cardHostScreen;
  // The page's own style changes for many reasons; only the safe area among them matters here, and it may settle
  // after the resize that comes with it.
  records = records.filter(function (record) {
    return record.target !== document.documentElement || record.attributeName !== 'style';
  });
  if (!records.length) return !!held && JSON.stringify(held.area) !== JSON.stringify(cardHostScreenArea());
  return (
    !held ||
    !held.settled ||
    !held.nodes[0].isConnected ||
    records.some(function (record) {
      return (
        held.nodes.includes(record.target) || (record.type === 'attributes' && record.target.contains(held.nodes[0]))
      );
    })
  );
}

// ---- what scripts change ----
var _cardHostSurfaceObserver =
  typeof MutationObserver === 'function'
    ? new MutationObserver(function (records) {
        records.forEach(function (record) {
          record.addedNodes.forEach(function (node) {
            if (node.nodeType !== 1) return;
            if (node.tagName === 'IFRAME') cardHostWatchFrame(node);
            node.querySelectorAll('iframe').forEach(cardHostWatchFrame);
          });
          if (record.type === 'attributes')
            [record.target].concat(Array.from(record.target.querySelectorAll('iframe'))).forEach(function (frame) {
              var state = _cardHostFrames.get(frame);
              if (state) cardHostSyncFrame(state);
            });
        });
        if (cardHostScreenTouched(records)) cardHostScheduleScreen();
      })
    : null;
// From the moment a script's node is known as such; what is put into it later is seen from there.
function cardHostWatchSurface(node) {
  if (!_cardHostSurfaceObserver || node.nodeType !== 1) return;
  cardHostBindSurfaces();
  _cardHostSurfaceObserver.observe(node, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['open', 'hidden', 'class', 'style'],
  });
  if (node.tagName === 'IFRAME') cardHostWatchFrame(node);
  node.querySelectorAll('iframe').forEach(cardHostWatchFrame);
  cardHostScheduleScreen();
}
var cardHostBindSurfaces = (function () {
  var bound = false;
  return function () {
    if (bound) return;
    bound = true;
    // A script may also show its surface by a class on the page, take it off the page, or fade it in.
    [document.documentElement, document.body].forEach(function (root) {
      _cardHostSurfaceObserver.observe(root, {
        childList: root === document.body,
        attributes: true,
        attributeFilter: root === document.body ? ['class'] : ['class', 'style'],
      });
    });
    ['transitionend', 'animationend'].forEach(function (type) {
      document.addEventListener(
        type,
        function (event) {
          if (event.target.nodeType === 1 && cardHostHolder(event.target)) cardHostScheduleScreen();
        },
        true
      );
    });
    document.addEventListener('fullscreenchange', cardHostScheduleScreen, true);
    window.addEventListener('resize', cardHostScheduleScreen);
  };
})();

// ---- settings panels ----
// SillyTavern opens and closes any .inline-drawer whose heading is pressed; panels are written for that.
document.addEventListener('click', function (event) {
  var heading = event.target.closest && event.target.closest('.script-settings .inline-drawer-toggle'),
    drawer = heading && heading.closest('.inline-drawer'),
    content = drawer && drawer.querySelector('.inline-drawer-content'),
    icon = drawer && drawer.querySelector(':scope > .inline-drawer-header .inline-drawer-icon');
  if (!content) return;
  var open = getComputedStyle(content).display === 'none';
  content.style.display = open ? 'block' : 'none';
  if (icon) {
    icon.classList.toggle('down', !open);
    icon.classList.toggle('fa-circle-chevron-down', !open);
    icon.classList.toggle('up', open);
    icon.classList.toggle('fa-circle-chevron-up', open);
  }
  drawer.dispatchEvent(new CustomEvent('inline-drawer-toggle', { bubbles: true }));
});
