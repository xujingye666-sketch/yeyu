// What card scripts put on the host page: whose each node is, and taking all of it back when its script exits.
//
// A script reaches the page's real nodes and may add to them in any way, so ownership is settled where every way
// ends up: the DOM insertion calls themselves. An insertion called from the app's own files is the app's; any other
// one is a script's, and what it adds is marked data-yeyu-frontend-owner (bare text is remembered instead).

// The instance whose callback is running, or else the one that last reached for the host page. Changes seen on the
// message rows so far are settled before either of the two moves on.
var _cardFrontendHostAccess = '',
  _cardFrontendRunning = '',
  // Instances whose successor is starting: still on the page, no longer live, not retiring yet.
  _cardFrontendReplaced = new Set(),
  // The scripts only one instance can have loaded, by blob address.
  _cardHostScriptFiles = new Map();
function cardFrontendNoteHostAccess(token) {
  if (_cardFrontendHostAccess === token) return;
  claimChatRowChanges();
  _cardFrontendHostAccess = token;
}
function cardFrontendNoteScriptFile(token, address) {
  if (/^blob:/.test(address)) _cardHostScriptFiles.set(address, token);
}
// Marks an instance's callback as running, '' for none; returns the one it takes over from, to be put back after.
function cardFrontendNoteRunning(token) {
  var previous = _cardFrontendRunning;
  if (previous !== token) claimChatRowChanges();
  _cardFrontendRunning = token;
  return previous;
}
function cardFrontendRunFor(live, run) {
  var previous = cardFrontendNoteRunning(live ? live.token : ''),
    frame = live && live.frame && live.frame.contentWindow;
  if (frame && frame.__yeyuLeaveTimerChain) frame.__yeyuLeaveTimerChain();
  try {
    return run();
  } finally {
    cardFrontendNoteRunning(previous);
  }
}
// Every instance whose frame still runs code, on its way out or not.
function cardHostInstances() {
  return Array.from(_cardFrontendLive.values()).concat(
    _cardScriptLibraryLive || [],
    Array.from(_cardFrontendReplaced),
    Array.from(_cardFrontendRetiring.values(), function (row) {
      return row.live;
    })
  );
}
// The instance a script's change belongs to. When the one that ran or reached is gone altogether: a frontend of the
// changed row, or else the script library.
function cardFrontendHostNodeOwner(row) {
  var token = _cardFrontendRunning || _cardFrontendHostAccess,
    lives = cardHostInstances(),
    live =
      lives.find(function (item) {
        return item.token === token;
      }) ||
      lives.find(function (item) {
        return !!row && row.contains(item.frame);
      }) ||
      _cardScriptLibraryLive;
  return live ? live.token : '';
}

var CARD_HOST_NODE_OWNER = 'data-yeyu-frontend-owner',
  // Nodes of the app that were taken from their place while frames ran, with that place. A script may put one inside
  // a node of its own; it stays the app's.
  _cardHostTaken = new WeakMap(),
  // Whose a bare text is; it cannot carry a mark.
  _cardHostTextOwner = new WeakMap(),
  // Whose $ made an element: made in this document, it does not tell by itself.
  _cardHostMade = new WeakMap(),
  // By instance: those texts, the app elements whose own content was written over, the rules put into the app's
  // stylesheets and the stylesheets made for the page.
  _cardHostTexts = new Map(),
  _cardHostOverwritten = new Map(),
  _cardHostRules = new Map(),
  _cardHostSheets = new Map();
function cardHostRemember(store, token, value) {
  if (!store.has(token)) store.set(token, new Set());
  store.get(token).add(value);
}
function cardHostNoteMade(token, nodes) {
  nodes.forEach(function (node) {
    _cardHostMade.set(node, token);
  });
}
function cardHostForget(store, token) {
  var values = Array.from(store.get(token) || []);
  store.delete(token);
  return values;
}
// The instance a node itself is noted for.
function cardHostNodeOwner(node) {
  return node.nodeType === 1
    ? String(node.getAttribute(CARD_HOST_NODE_OWNER) || '').replace('yeyu-', '')
    : _cardHostTextOwner.get(node) || '';
}
// The instance whose node this is or is part of, '' for the app's.
function cardHostHolder(node) {
  for (var at = node; at && !_cardHostTaken.has(at); at = at.parentElement) {
    var owner = cardHostNodeOwner(at);
    if (owner) return owner;
  }
  return '';
}
function cardHostNoteTaken(node) {
  if (!node || !node.isConnected || node.ownerDocument !== document || cardHostHolder(node)) return;
  var parent = node.parentNode;
  if (!_cardHostTaken.has(node) || !cardHostHolder(parent))
    _cardHostTaken.set(node, { parent: parent, next: node.nextSibling });
}
// Where the code that made a call stands: 'app', 'script', 'library' for what only frames load from the app's own
// files, or '' for a file that settles nothing.
var cardHostCallerKind = (function () {
  var page = document.baseURI.replace(/[?#].*$/, ''),
    js = page.replace(/[^/]*$/, '') + 'js/',
    libraries = new Set(
      CARD_FRONTEND_MESSAGE_RESOURCES.concat(CARD_FRONTEND_PREDEFINE_RESOURCES, CARD_SCRIPT_LIBRARY_RESOURCES).map(
        function (resource) {
          return resource.url.replace(/^.*\//, '');
        }
      )
    );
  return function (file) {
    if (!file) return '';
    if (file.indexOf('blob:') < 0 && (file.indexOf(js) >= 0 || file.indexOf(page) >= 0)) {
      if (file.indexOf(js + 'vendor/') < 0) return 'app';
      return libraries.has(file.replace(/[?#].*$/, '').replace(/^.*\//, '')) ? 'library' : '';
    }
    return /:\/\/|about:|blob:|data:|^yeyu-event-run:/.test(file) ? 'script' : '';
  };
})();
// The nearest caller of `call` that settles whose the call is, null when that is the app. With nothing but a frame's
// library on the stack, as when Vue draws after a change, it is that frame's script; with nothing at all, as when a
// promise calls the method itself, there is no file, and only the nodes handed over can tell.
function cardHostScriptCaller(call) {
  var limit = Error.stackTraceLimit,
    prepare = Error.prepareStackTrace,
    trace = {},
    found = { file: '' };
  Error.stackTraceLimit = 32;
  Error.prepareStackTrace = function (error, sites) {
    for (var site of sites) {
      var file = String(site.getScriptNameOrSourceURL() || site.getEvalOrigin() || ''),
        kind = cardHostCallerKind(file);
      if (kind === 'app') found = null;
      else if (kind === 'script') found = { file: file, run: site.getFunction() };
      else if (kind && !found.file) found = { file: file };
      if (kind === 'app' || kind === 'script') break;
    }
    return '';
  };
  try {
    Error.captureStackTrace(trace, call);
    // Reading the stack is what has it prepared.
    return trace.stack === '' ? found : null;
  } catch {
    return null;
  } finally {
    Error.stackTraceLimit = limit;
    Error.prepareStackTrace = prepare;
  }
}
// The instance in whose window an object was made.
function cardHostRealmOwner(value) {
  if (value == null || (typeof value !== 'object' && typeof value !== 'function')) return '';
  var root = value;
  for (var next = Object.getPrototypeOf(root); next; next = Object.getPrototypeOf(root)) root = next;
  if (root === Object.prototype) return '';
  var live = cardHostInstances().find(function (item) {
    try {
      return item.frame.contentWindow.Object.prototype === root;
    } catch {
      return false;
    }
  });
  return live ? live.token : '';
}
// Whose a script's call is: that of the function calling, of its file or of the nodes it hands over. Only when none
// of them tells is it a matter of who ran last.
function cardHostCallOwner(caller, args, parent) {
  var file = Array.from(_cardHostScriptFiles.keys()).find(function (address) {
    return caller.file.indexOf(address) >= 0;
  });
  return (
    cardHostRealmOwner(caller.run) ||
    (file && _cardHostScriptFiles.get(file)) ||
    Array.from(args)
      .map(function (value) {
        return _cardHostMade.get(value) || cardHostRealmOwner(value);
      })
      .find(Boolean) ||
    ((caller.file || _cardFrontendRunning) &&
      cardFrontendHostNodeOwner(parent && parent.nodeType === 1 && parent.closest('.mes')))
  );
}
function cardHostOwn(node, token) {
  if (node.nodeType === 1) {
    if (!node.hasAttribute(CARD_HOST_NODE_OWNER)) node.setAttribute(CARD_HOST_NODE_OWNER, 'yeyu-' + token);
    cardHostWatchSurface(node);
    cardHostWatchPanel(node);
    return;
  }
  if (node.nodeType !== 3 || !node.data.trim()) return;
  _cardHostTextOwner.set(node, token);
  // On a message row the row itself sees to text beside the message (80 claimScriptRowChange).
  var parent = node.parentElement;
  if (parent && parent.closest('.mes') && !parent.closest('.mes_text')) return;
  cardHostRemember(_cardHostTexts, token, node);
}
// Sorts what stands below a parent after a script's call from what stood there before. The app's own children made
// anew by writing HTML stay the app's: those exactly alike, and where the script changed one, the one that takes its
// place, inside which the same is asked again.
function cardHostSort(before, after, token, rewritten) {
  var stood = new Set(before),
    stands = new Set(after),
    gone = before.filter(function (node) {
      return !stands.has(node);
    }),
    fresh = after.filter(function (node) {
      return !stood.has(node) && !_cardHostTaken.has(node);
    }),
    pair = function (alike, paired) {
      fresh = fresh.filter(function (node) {
        var at = gone.findIndex(function (old) {
          return alike(old, node);
        });
        if (at < 0) return true;
        paired(gone.splice(at, 1)[0], node);
        return false;
      });
    };
  pair(
    function (old, node) {
      return old.isEqualNode(node);
    },
    function () {}
  );
  if (rewritten)
    pair(
      function (old, node) {
        return old.nodeName === node.nodeName && old.id === node.id && old.className === node.className;
      },
      function (old, node) {
        cardHostSort(Array.from(old.childNodes), Array.from(node.childNodes), token, true);
      }
    );
  fresh.forEach(function (node) {
    cardHostOwn(node, token);
  });
}
// Runs one insertion below `parent`; the children it adds are those of whoever called `call`, the watched method.
function cardHostInsert(parent, call, args, run, rewrites) {
  if (
    !parent ||
    !parent.isConnected ||
    !(_cardFrontendLive.size || _cardScriptLibraryLive || _cardFrontendRetiring.size)
  )
    return run();
  var holder = cardHostHolder(parent);
  if (holder && holder === _cardFrontendRunning) return run();
  var caller = cardHostScriptCaller(call),
    token = caller && cardHostCallOwner(caller, args, parent);
  if (!token || token === holder) return run();
  var before = Array.from(parent.childNodes).filter(function (node) {
      return holder || !cardHostHolder(node);
    }),
    stood = new Set(before),
    result = run();
  before.forEach(function (node) {
    if (node.parentNode === parent || holder) return;
    // Emptied by the script, which may still put it back.
    if (!_cardHostTaken.has(node)) _cardHostTaken.set(node, null);
    cardHostRemember(_cardHostOverwritten, token, parent);
  });
  cardHostSort(
    before,
    Array.from(parent.childNodes).filter(function (node) {
      return stood.has(node) || !cardHostNodeOwner(node);
    }),
    token,
    rewrites
  );
  return result;
}
// Every call that puts nodes on a page or takes them from it, by where it does so: below the node it is called on,
// beside it, or, for the insertAdjacent family, where its first argument says.
var CARD_HOST_NODE_CALLS = [
  [['Node'], ['appendChild', 'insertBefore', 'replaceChild'], 'below'],
  [['Element', 'Document', 'DocumentFragment'], ['append', 'prepend', 'replaceChildren', 'moveBefore'], 'below'],
  [['Element', 'CharacterData'], ['before', 'after', 'replaceWith'], 'beside'],
  [['Element'], ['insertAdjacentElement', 'insertAdjacentHTML', 'insertAdjacentText'], 'told'],
  [['Node'], ['removeChild'], 'gone'],
  [['Element', 'CharacterData'], ['remove'], 'gone'],
];
var CARD_HOST_NODE_MARKUP = [
  ['Element', 'innerHTML', 'below'],
  ['Element', 'outerHTML', 'beside'],
  ['Node', 'textContent', 'below'],
  ['HTMLElement', 'innerText', 'below'],
  ['HTMLElement', 'outerText', 'beside'],
];
function cardHostCallParent(node, place, position) {
  return place === 'below' || (place === 'told' && /^(?:afterbegin|beforeend)$/i.test(String(position)))
    ? node
    : node.parentNode;
}
function cardHostWatchCall(prototype, name, place) {
  var original = prototype[name];
  if (typeof original !== 'function') return;
  prototype[name] = function watched() {
    var node = this,
      args = arguments;
    // While the app draws message rows (80 writeChatRows) no script's code runs.
    if (_chatRowsWriting) return original.apply(node, args);
    // Also when it goes to the frame's own document: a script may build there what it puts on the page.
    for (var at = 0; at < args.length; at++) if (args[at] && args[at].nodeType) cardHostNoteTaken(args[at]);
    if (node.ownerDocument !== document) return original.apply(node, args);
    if (name === 'remove' || name === 'replaceWith') cardHostNoteTaken(node);
    if (place === 'gone') return original.apply(node, args);
    return cardHostInsert(cardHostCallParent(node, place, args[0]), watched, args, function () {
      return original.apply(node, args);
    });
  };
}
function cardHostWatchMarkup(prototype, name, place) {
  var descriptor = Object.getOwnPropertyDescriptor(prototype, name);
  if (!descriptor || !descriptor.set) return;
  Object.defineProperty(prototype, name, {
    configurable: true,
    enumerable: descriptor.enumerable,
    get: descriptor.get,
    set: function watched(value) {
      var node = this,
        write = function () {
          descriptor.set.call(node, value);
        };
      // A text's or attribute's own content adds no node.
      if (_chatRowsWriting || node.ownerDocument !== document || (node.nodeType !== 1 && node.nodeType !== 11)) write();
      else cardHostInsert(cardHostCallParent(node, place), watched, [], write, true);
    },
  });
}
function cardHostWatchRanges(prototype) {
  var insertNode = prototype.insertNode,
    surroundContents = prototype.surroundContents,
    element = function (node) {
      return node.nodeType === 1 ? node : node.parentNode;
    };
  prototype.insertNode = function watched(node) {
    var range = this;
    cardHostNoteTaken(node);
    if (range.startContainer.ownerDocument !== document) return insertNode.call(range, node);
    return cardHostInsert(element(range.startContainer), watched, arguments, function () {
      return insertNode.call(range, node);
    });
  };
  prototype.surroundContents = function watched(node) {
    var range = this,
      parent = element(range.startContainer);
    if (parent.ownerDocument !== document || cardHostHolder(parent)) return surroundContents.call(range, node);
    return cardHostInsert(parent, watched, arguments, function () {
      surroundContents.call(range, node);
      // What it now surrounds is what stood there.
      node.childNodes.forEach(function (child) {
        _cardHostTaken.set(child, null);
      });
    });
  };
}
// Rules put into a stylesheet of the app, and stylesheets made to be adopted by the page, are no nodes.
function cardHostWatchSheets(realm) {
  var prototype = realm.CSSStyleSheet.prototype,
    insertRule = prototype.insertRule;
  prototype.insertRule = function watched() {
    var at = insertRule.apply(this, arguments),
      node = this.ownerNode;
    if (!node || !node.isConnected || node.ownerDocument !== document || cardHostHolder(node)) return at;
    var caller = cardHostScriptCaller(watched),
      token = caller && cardHostCallOwner(caller, []);
    if (token) cardHostRemember(_cardHostRules, token, { sheet: this, rule: this.cssRules[at] });
    return at;
  };
  if (realm !== window) return;
  window.CSSStyleSheet = new Proxy(realm.CSSStyleSheet, {
    construct: function watched(target, args, made) {
      var sheet = Reflect.construct(target, args, made),
        caller = cardHostScriptCaller(watched),
        token = caller && cardHostCallOwner(caller, []);
      if (token) cardHostRemember(_cardHostSheets, token, sheet);
      return sheet;
    },
  });
}
// Watches the insertion calls of one window: the page's own before the first frame starts, and each frame's, whose
// calls a node made there keeps when it moves to the page.
var _cardHostWatched = new WeakSet();
function cardFrontendWatchHostNodes(realm) {
  // By prototype: a frame that reloads keeps its window object and gets new ones.
  if (_cardHostWatched.has(realm.Node.prototype) || typeof Error.captureStackTrace !== 'function') return;
  _cardHostWatched.add(realm.Node.prototype);
  if (realm !== window) cardFrontendWatchHostNodes(window);
  CARD_HOST_NODE_CALLS.forEach(function (row) {
    row[0].forEach(function (owner) {
      row[1].forEach(function (name) {
        cardHostWatchCall(realm[owner].prototype, name, row[2]);
      });
    });
  });
  CARD_HOST_NODE_MARKUP.forEach(function (row) {
    cardHostWatchMarkup(realm[row[0]].prototype, row[1], row[2]);
  });
  cardHostWatchRanges(realm.Range.prototype);
  cardHostWatchSheets(realm);
}
// What inside a node of one instance is not its own, the outermost ones: the app's, or another instance's.
function cardHostOthersWithin(node, token) {
  return Array.from(node.childNodes).flatMap(function (child) {
    var other = _cardHostTaken.has(child) || ![token, ''].includes(cardHostHolder(child));
    return other ? [child] : cardHostOthersWithin(child, token);
  });
}
// Takes one node of an instance off the page. What of others it had wrapped stays in its place; an app node it had
// carried off goes back to where that was.
function cardHostTakeBack(node, token) {
  var others = cardHostOthersWithin(node, token);
  node.replaceWith.apply(node, others);
  others.forEach(function (other) {
    var home = _cardHostTaken.get(other);
    if (!home || home.parent === other.parentNode || !home.parent.isConnected || other.contains(home.parent)) return;
    home.parent.insertBefore(other, home.next && home.next.parentNode === home.parent ? home.next : null);
  });
}
// Takes back everything one instance put on the page. A message it had written over is drawn again.
function cardFrontendReleaseHostNodes(token) {
  claimChatRowChanges();
  document.querySelectorAll('[' + CARD_HOST_NODE_OWNER + '="yeyu-' + token + '"]').forEach(function (node) {
    cardHostTakeBack(node, token);
  });
  cardHostForget(_cardHostTexts, token).forEach(function (node) {
    node.remove();
  });
  cardHostForget(_cardHostRules, token).forEach(function (row) {
    var at = Array.from(row.sheet.cssRules).indexOf(row.rule);
    if (at >= 0) row.sheet.deleteRule(at);
  });
  var sheets = cardHostForget(_cardHostSheets, token);
  if (sheets.length)
    document.adoptedStyleSheets = Array.from(document.adoptedStyleSheets).filter(function (sheet) {
      return !sheets.includes(sheet);
    });
  dropScriptRowMarks(token);
  var rows = new Set(
    cardHostForget(_cardHostOverwritten, token).map(function (node) {
      return node.closest && node.closest('#chat > .mes');
    })
  );
  // Later: this exit can be part of a redraw.
  if (rows.size)
    Promise.resolve().then(function () {
      rows.forEach(redrawMessageRow);
    });
}
// The frame is gone: nothing can come from it any more.
function cardFrontendForgetHostInstance(live) {
  cardFrontendReleaseHostNodes(live.token);
  _cardFrontendReplaced.delete(live);
  _cardHostScriptFiles.forEach(function (token, address) {
    if (token === live.token) _cardHostScriptFiles.delete(address);
  });
}
