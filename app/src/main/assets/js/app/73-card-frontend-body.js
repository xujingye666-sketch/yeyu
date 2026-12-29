// Serialized into every same-origin card frontend iframe by 73-card-frontend.js and executed before
// the card's own scripts. Runtime calls bind directly to the real parent window; cards can also use
// window.parent and parent.document exactly as they do under TavernHelper.
// Behaviour reference for the injected API names and shapes: 酒馆助手
// predefine.js + src/function/index.ts. Only the contracted batches are injected; anything absent stays
// absent so a card's own `typeof xxx === 'function'` feature detection keeps working.
function cardFrontendFrameBody(token) {
  'use strict';
  var hostWindow = window.parent,
    config = hostWindow.cardFrontendDirectStartup(String(token || ''), window);
  // No config means the host cancelled this startup — the reader switched character or session while
  // this document was still loading — and is already recycling the frame. Nothing else of this
  // runtime is installed, so the card's own scripts find an inert page. These two are the exception:
  // the inline script cardFrontendDocument/cardScriptLibraryDocument put right after the dependency
  // tags calls them with no `typeof` guard, so leaving them undefined would throw from the very
  // document that is standing down. Every frame calls __yeyuCleanupDependenciesReady; only the script
  // library's document also calls __yeyuStartLibraryRows, and a library instance can be cancelled the
  // same way a message frame can. __yeyuDependencyError needs no stub — its only caller is the
  // onerror attribute on a dependency tag, which tests for it before calling.
  if (!config) {
    window.__yeyuCleanupDependenciesReady = function () {};
    window.__yeyuStartLibraryRows = window.__yeyuCleanupDependenciesReady;
    return;
  }
  token = String(token || '');
  // What every window has: looking it up on the host page tells nothing of the chat or its scripts.
  var browserWindowNames = new Set(
    [window, Object.getPrototypeOf(window), window.EventTarget.prototype].flatMap(Object.getOwnPropertyNames)
  );
  var reportedHeight = -1,
    reportedFullscreenWidth = -1,
    reportedFullscreenHeight = -1,
    heightQueued = false,
    hostFullscreenScrollStyle = null,
    hostHorizontalScrollOwners = new Set(),
    hostHorizontalScanDirty = true,
    hostHorizontalScannedAt = 0,
    hostHorizontalScanTimer = 0,
    hostHorizontalWidth = 0,
    layoutObserver = null,
    hostFullscreenTouchX = null,
    hostFullscreenTouchY = null,
    hostFullscreenTouchStartX = null,
    hostFullscreenTouchStartY = null,
    hostFullscreenTouchScreenX = null,
    hostFullscreenTouchScreenY = null,
    hostFullscreenTouchAxis = '',
    hostFullscreenOwnsRootScroll = false,
    hostFullscreenPinchDistance = 0,
    hostFullscreenPinchZoom = 1,
    hostFullscreenPanActive = false,
    hostFullscreenPanOwned = false,
    normalViewportHeight = Math.max(1, Math.floor(Number(config.viewportHeight) || 1)),
    hostFullscreen = false,
    hostFullscreenMode = '',
    hostFullscreenZoom = 1,
    hostFullscreenScale = 1,
    hostFullscreenLogicalHeight = 0,
    liveContext = config.liveContext === true,
    sillyTavernEnabled = config.sillyTavern === true,
    sillyTavernChat = Array.isArray(config.sillyTavernChat) ? config.sillyTavernChat : [],
    sillyTavernVariables = new WeakMap(),
    // The row of the reply still being written, last in the chat array; never written back.
    sillyTavernPending = null,
    sillyTavernReplaced = null,
    sillyTavernSnapshot = null,
    sillyTavernChatId = String(config.sillyTavernChatId || ''),
    extensionSettings =
      sillyTavernEnabled && config.extensionSettings && typeof config.extensionSettings === 'object'
        ? config.extensionSettings
        : {},
    scriptUrls = [],
    soleScriptOwner = null,
    activeScript = null,
    activeEventSources = new Map(),
    globalInitializationWaiters = [],
    globalWaitPoll = 0,
    libraryRetryFrame = null,
    trackedAudioContexts = [],
    mediaStopped = false,
    cleanupParentWrites = null,
    publishParentRuntime = null;
  function clone(value) {
    if (value == null) return value;
    try {
      if (typeof structuredClone === 'function') return structuredClone(value);
    } catch {
      // Not structured-cloneable: fall back to the JSON copy below.
    }
    return JSON.parse(JSON.stringify(value));
  }
  function post(type, payload) {
    try {
      return hostWindow.cardFrontendDirectNotify(token, window, type, payload, currentEventSource()) !== false;
    } catch {
      return false;
    }
  }
  // ---- unfinished work ----
  // A suspended script goes on only when something wakes it: an answer from the host, the network or the database, a
  // timer, or a global it waits for. With none of these outstanding, nothing it began earlier runs any further, which
  // is how the host tells whether this frame may be handed another chat or be started again. (A module fetched with
  // import() is the exception: the page is not told of it.) A timer that repeats, an interval or one timer after another
  // set by the last with the same delay, may be a job that will end or the script's own pulse that never does; it is
  // taken for a pulse once it has gone on long enough (cardScriptPulse).
  var WORK_CHAIN_BEATS = 3,
    nativeSetTimeout = window.setTimeout.bind(window),
    nativeClearTimeout = window.clearTimeout.bind(window),
    nativeSetInterval = window.setInterval.bind(window),
    nativeClearInterval = window.clearInterval.bind(window),
    openWork = new Set(),
    // The timer that led to the code running now, how many like it came before and since when; null for anything else.
    timerChain = null;
  // `due` is when a timer fires; what waits for an answer has none. Work ends a task later than it is answered, when
  // everything the answer woke has run up to its next wait.
  function beginWork(kind) {
    var work = Object.assign({ due: 0, began: Date.now(), repeats: false }, kind);
    openWork.add(work);
    return function () {
      nativeSetTimeout(function () {
        openWork.delete(work);
      }, 0);
    };
  }
  // The caller gets a promise of its own, so that a rejection nobody handles is still reported.
  function trackWork(promise) {
    var end = beginWork(),
      chain = timerChain,
      settled = function () {
        followTimerChain(chain);
        end();
      };
    promise.then(settled, settled);
    return new Promise(function (resolve) {
      resolve(promise);
    });
  }
  // What a callback wakes still belongs to it, so the chain is let go a task later, or as soon as something else runs.
  function followTimerChain(chain) {
    if (chain === timerChain) return;
    timerChain = chain;
    if (chain)
      nativeSetTimeout(function () {
        if (timerChain === chain) timerChain = null;
      }, 0);
  }
  window.__yeyuLeaveTimerChain = function () {
    timerChain = null;
  };
  // Pieces of unfinished work. With `withinMs` only what can be over by then: no timers that fire later, none that have
  // been repeating for that long, and with `patienceMs` nothing that has gone unanswered for as long as that.
  window.__yeyuUnfinishedWork = function (withinMs, patienceMs) {
    var now = Date.now();
    return Array.from(openWork).filter(function (work) {
      if (withinMs == null) return !work.repeats || !hostWindow.cardScriptPulse(work.began);
      if (work.repeats) return now - work.began < withinMs;
      return work.due <= now + withinMs && (work.due || !patienceMs || now - work.began < patienceMs);
    }).length;
  };
  // IndexedDB answers with events: a request once, a cursor's again after each step, a transaction when it is over.
  function trackDatabaseWork(target) {
    function answers(source, names) {
      var end = beginWork();
      names.forEach(function (name) {
        source.addEventListener(name, end, { once: true });
      });
    }
    ['IDBFactory', 'IDBDatabase', 'IDBObjectStore', 'IDBIndex', 'IDBCursor'].forEach(function (owner) {
      var methods = target[owner] ? target[owner].prototype : {};
      Object.getOwnPropertyNames(methods).forEach(function (name) {
        var original = Object.getOwnPropertyDescriptor(methods, name).value;
        if (name === 'constructor' || typeof original !== 'function') return;
        methods[name] = function () {
          var result = original.apply(this, arguments);
          if (result instanceof target.IDBRequest) answers(result, ['success', 'error']);
          else if (result instanceof target.IDBTransaction) answers(result, ['complete', 'abort']);
          else if (owner === 'IDBCursor') answers(this.request, ['success', 'error']);
          return result;
        };
      });
    });
  }
  function trackNetworkWork(target) {
    var Request = target.XMLHttpRequest,
      send = Request && Request.prototype.send,
      watch = function (owner, name) {
        var original = owner && owner[name];
        if (typeof original !== 'function') return;
        owner[name] = function () {
          return trackWork(original.apply(this === undefined ? target : this, arguments));
        };
      };
    watch(target, 'fetch');
    ['arrayBuffer', 'blob', 'formData', 'json', 'text'].forEach(function (name) {
      watch(target.Response && target.Response.prototype, name);
    });
    watch(target.ReadableStreamDefaultReader && target.ReadableStreamDefaultReader.prototype, 'read');
    if (send)
      Request.prototype.send = function () {
        var end = beginWork();
        this.addEventListener('loadend', end, { once: true });
        try {
          return send.apply(this, arguments);
        } catch (error) {
          this.removeEventListener('loadend', end);
          end();
          throw error;
        }
      };
  }
  function request(name, args) {
    try {
      return trackWork(
        Promise.resolve(
          hostWindow.cardFrontendDirectCall(
            token,
            window,
            String(name),
            args === undefined ? null : args,
            currentEventSource()
          )
        )
      );
    } catch (error) {
      return Promise.reject(error);
    }
  }
  function requestSync(name, args) {
    return hostWindow.cardFrontendDirectCall(
      token,
      window,
      String(name),
      args === undefined ? null : args,
      currentEventSource()
    );
  }
  var hostFullscreenVirtualElement = null;
  function setHostFullscreenState(active) {
    var before = !!hostFullscreenVirtualElement;
    if (active) hostFullscreenVirtualElement = hostFullscreenVirtualElement || document.documentElement;
    else hostFullscreenVirtualElement = null;
    if (before !== !!hostFullscreenVirtualElement) {
      try {
        document.dispatchEvent(new Event('fullscreenchange'));
      } catch {
        // Courtesy event: a card handler failure must not break the host.
      }
      try {
        document.dispatchEvent(new Event('webkitfullscreenchange'));
      } catch {
        // Courtesy event: a card handler failure must not break the host.
      }
    }
  }
  function installHostFullscreenFacade() {
    function enter() {
      var element = this;
      hostFullscreenVirtualElement = element;
      if (hostFullscreen) return Promise.resolve();
      return request('requestFullscreen', { mode: 'desktop' }).then(function (ok) {
        if (ok !== true) {
          setHostFullscreenState(false);
          throw new Error('无法进入卡片全屏');
        }
      });
    }
    function exit() {
      return request('exitFullscreen', null).then(function () {
        setHostFullscreenState(false);
      });
    }
    try {
      Element.prototype.requestFullscreen = enter;
      Element.prototype.webkitRequestFullscreen = enter;
    } catch {
      // Prototype locked by the card: native fullscreen stays.
    }
    try {
      document.exitFullscreen = exit;
      document.webkitExitFullscreen = exit;
    } catch {
      // Document locked by the card: native fullscreen stays.
    }
    try {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        get: function () {
          return hostFullscreenVirtualElement;
        },
      });
      Object.defineProperty(document, 'webkitFullscreenElement', {
        configurable: true,
        get: function () {
          return hostFullscreenVirtualElement;
        },
      });
    } catch {
      // Property already non-configurable: the native value stays.
    }
  }
  installHostFullscreenFacade();
  function trackAudioContext(name) {
    var Native = window[name];
    if (typeof Native !== 'function' || typeof Proxy !== 'function') return;
    try {
      var Wrapped = new Proxy(Native, {
        construct: function (target, args, newTarget) {
          var context = Reflect.construct(target, args, newTarget === Wrapped ? target : newTarget);
          trackedAudioContexts.push(context);
          return context;
        },
      });
      window[name] = Wrapped;
    } catch {
      // Constructor cannot be wrapped: its audio contexts go untracked.
    }
  }
  function stopRuntimeMedia() {
    if (mediaStopped) return { media: 0, contexts: 0 };
    mediaStopped = true;
    var mediaRows = Array.from(document.querySelectorAll('audio,video')),
      contexts = trackedAudioContexts.splice(0),
      paused = 0;
    mediaRows.forEach(function (media) {
      try {
        media.pause();
        paused++;
      } catch {
        // The media element rejects this in its current state; nothing more to do.
      }
      try {
        media.removeAttribute('autoplay');
        media.removeAttribute('src');
        Array.from(media.querySelectorAll('source')).forEach(function (source) {
          source.removeAttribute('src');
        });
        media.load();
      } catch {
        // The media element rejects this in its current state; nothing more to do.
      }
    });
    contexts.forEach(function (context) {
      try {
        var result =
          typeof context.close === 'function'
            ? context.close()
            : typeof context.suspend === 'function'
              ? context.suspend()
              : null;
        if (result && typeof result.catch === 'function') result.catch(function () {});
      } catch {
        // Context already closed.
      }
    });
    return { media: mediaRows.length, paused: paused, contexts: contexts.length };
  }
  trackAudioContext('AudioContext');
  trackAudioContext('webkitAudioContext');
  window.addEventListener('pagehide', stopRuntimeMedia);
  function reportUserAction(event) {
    if (event && event.isTrusted === false) return;
    post('userAction', { press: !!event && event.type === 'pointerdown' });
  }
  function watchUserActions() {
    document.addEventListener('pointerdown', reportUserAction, true);
    document.addEventListener('keydown', reportUserAction, true);
    document.addEventListener('click', reportUserAction, true);
  }
  watchUserActions();
  // A page that fetches itself and writes itself into the document: document.open, also when write brings it about,
  // drops every listener there was.
  function watchReplacedDocument() {
    ['open', 'write', 'writeln'].forEach(function (name) {
      var original = document[name];
      document[name] = function () {
        var root = document.documentElement,
          result = original.apply(document, arguments);
        if (root && root !== document.documentElement) {
          watchUserActions();
          document.addEventListener('DOMContentLoaded', watchLayout);
        }
        return result;
      };
    });
  }
  watchReplacedDocument();
  // ---- size: normal mode reports layout extent; fullscreen also reports its independent content range ----
  function syncViewportHeight() {
    var fullscreen = document.fullscreenElement != null || hostFullscreen,
      current = fullscreen
        ? Math.max(
            1,
            Math.floor(
              hostFullscreenLogicalHeight ||
                Number((window.visualViewport && window.visualViewport.height) || window.innerHeight) ||
                normalViewportHeight
            )
          )
        : normalViewportHeight;
    var currentWidth = Math.max(
      1,
      Math.floor(Number((document.documentElement && document.documentElement.clientWidth) || window.innerWidth) || 1)
    );
    if (!fullscreen && currentWidth !== hostHorizontalWidth) {
      clearHostHorizontalScrollOwners();
      hostHorizontalWidth = currentWidth;
    }
    if (document.documentElement) {
      document.documentElement.style.setProperty('--TH-viewport-height', current + 'px');
      document.documentElement.style.setProperty('--TH-viewport-unit', current / 100 + 'px');
    }
    scheduleMeasure();
  }
  function clearHostHorizontalScrollOwners() {
    hostHorizontalScrollOwners.forEach(function (node) {
      if (node && node.nodeType === 1) {
        node.removeAttribute('data-yeyu-host-horizontal-scroll');
        node.scrollLeft = 0;
      }
    });
    hostHorizontalScrollOwners.clear();
    hostHorizontalScanDirty = true;
    // The owners are gone right now, so the rescan must not wait out the pace below.
    hostHorizontalScannedAt = 0;
  }
  function hostHorizontalControlVisible(control, styleOf) {
    if (!control || !control.isConnected) return false;
    for (var node = control; node && node !== document.documentElement; node = node.parentElement) {
      var style = styleOf(node);
      if (
        node.hidden ||
        node.hasAttribute('inert') ||
        String(node.getAttribute('aria-hidden') || '').toLowerCase() === 'true' ||
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        Number(style.opacity) === 0 ||
        style.transform !== 'none'
      )
        return false;
    }
    var rect = control.getBoundingClientRect();
    return rect.width > 1 && rect.height > 1;
  }
  // The scan walks every control's ancestors with style and geometry reads. A running animation marks
  // it dirty every frame, so it trails changes at this pace instead; the last change is always scanned.
  var HOST_HORIZONTAL_SCAN_INTERVAL_MS = 200;
  function syncHostHorizontalScrollOwners() {
    if (hostFullscreen || !document.body || !hostHorizontalScanDirty) return false;
    var wait = hostHorizontalScannedAt + HOST_HORIZONTAL_SCAN_INTERVAL_MS - performance.now();
    if (wait > 0) {
      if (!hostHorizontalScanTimer)
        hostHorizontalScanTimer = nativeSetTimeout(function () {
          hostHorizontalScanTimer = 0;
          scheduleMeasure(false);
        }, wait);
      return false;
    }
    hostHorizontalScanDirty = false;
    hostHorizontalScannedAt = performance.now();
    var changed = false,
      selector =
        'a[href],button,input:not([type="hidden"]),select,textarea,label,summary,[role="button"],[onclick],[contenteditable="true"]',
      styleCache = new WeakMap(),
      rectCache = new WeakMap(),
      styleOf = function (node) {
        var style = styleCache.get(node);
        if (!style) {
          style = getComputedStyle(node);
          styleCache.set(node, style);
        }
        return style;
      },
      rectOf = function (node) {
        var rect = rectCache.get(node);
        if (!rect) {
          rect = node.getBoundingClientRect();
          rectCache.set(node, rect);
        }
        return rect;
      };
    hostHorizontalScrollOwners.forEach(function (owner) {
      if (!owner || !owner.isConnected || owner.scrollWidth <= owner.clientWidth + 2) {
        if (owner && owner.nodeType === 1) {
          owner.removeAttribute('data-yeyu-host-horizontal-scroll');
          owner.scrollLeft = 0;
        }
        hostHorizontalScrollOwners.delete(owner);
        changed = true;
        return;
      }
      var ownerRect = rectOf(owner),
        origin = ownerRect.left + (Number(owner.clientLeft) || 0),
        needed = Array.from(owner.querySelectorAll(selector)).some(function (control) {
          if (!hostHorizontalControlVisible(control, styleOf)) return false;
          var rect = rectOf(control),
            logicalLeft = rect.left - origin + (Number(owner.scrollLeft) || 0),
            logicalRight = rect.right - origin + (Number(owner.scrollLeft) || 0);
          return logicalLeft < -2 || logicalRight > owner.clientWidth + 2;
        });
      if (!needed) {
        owner.removeAttribute('data-yeyu-host-horizontal-scroll');
        owner.scrollLeft = 0;
        hostHorizontalScrollOwners.delete(owner);
        changed = true;
      }
    });
    Array.from(document.body.querySelectorAll(selector)).forEach(function (control) {
      if (!hostHorizontalControlVisible(control, styleOf)) return;
      var controlRect = rectOf(control);
      for (
        var ancestor = control.parentElement;
        ancestor && ancestor !== document.body && ancestor !== document.documentElement;
        ancestor = ancestor.parentElement
      ) {
        if (hostHorizontalScrollOwners.has(ancestor)) break;
        var style = styleOf(ancestor);
        if (style.overflowX !== 'hidden') continue;
        var rect = rectOf(ancestor),
          left = rect.left + (Number(ancestor.clientLeft) || 0),
          right = left + (Number(ancestor.clientWidth) || 0);
        if (controlRect.left >= left - 1 && controlRect.right <= right + 1) continue;
        if (
          controlRect.bottom <= rect.top + 2 ||
          controlRect.top >= rect.bottom - 2 ||
          ancestor.scrollWidth <= ancestor.clientWidth + 2
        )
          break;
        ancestor.setAttribute('data-yeyu-host-horizontal-scroll', '');
        hostHorizontalScrollOwners.add(ancestor);
        changed = true;
        break;
      }
    });
    return changed;
  }
  // A size field of a node that may be missing, 0 when either is absent.
  function sizeOf(node, key) {
    return (node && node[key]) || 0;
  }
  function documentLayoutExtent() {
    var doc = document.documentElement,
      body = document.body,
      bodyRect = body && body.getBoundingClientRect ? body.getBoundingClientRect() : null,
      width = Math.max(
        1,
        Math.ceil(Math.max(sizeOf(doc, 'clientWidth'), sizeOf(body, 'offsetWidth'), sizeOf(bodyRect, 'width')))
      ),
      height = Math.max(
        1,
        Math.ceil(
          Math.max(
            sizeOf(doc, 'scrollHeight'),
            sizeOf(doc, 'offsetHeight'),
            sizeOf(body, 'scrollHeight'),
            sizeOf(body, 'offsetHeight'),
            sizeOf(bodyRect, 'height')
          )
        )
      ),
      positionCache = new WeakMap(),
      styleCache = new WeakMap(),
      styleOf = function (node) {
        var cached = styleCache.get(node);
        if (!cached) {
          cached = getComputedStyle(node);
          styleCache.set(node, cached);
        }
        return cached;
      },
      positionOf = function (node) {
        var cached = positionCache.get(node);
        if (cached) return cached;
        var parent = node && node.offsetParent,
          parentPosition = parent && parent.nodeType === 1 ? positionOf(parent) : { left: 0, top: 0 },
          value = {
            left: parentPosition.left + (Number(node && node.offsetLeft) || 0),
            top: parentPosition.top + (Number(node && node.offsetTop) || 0),
          };
        if (node) positionCache.set(node, value);
        return value;
      };
    if (body && body.querySelectorAll)
      Array.from(body.querySelectorAll('*')).forEach(function (node) {
        if (!node || /^(?:SCRIPT|STYLE|LINK|META)$/.test(node.tagName)) return;
        var position = positionOf(node),
          style = styleOf(node),
          right = position.left + (Number(node.offsetWidth) || 0),
          bottom = position.top + (Number(node.offsetHeight) || 0),
          ancestor = node.parentElement;
        if (style.overflowY === 'visible') bottom = Math.max(bottom, position.top + (Number(node.scrollHeight) || 0));
        while (ancestor && ancestor !== body && ancestor !== doc) {
          var ancestorStyle = styleOf(ancestor),
            ancestorPosition = positionOf(ancestor);
          if (ancestorStyle.overflowX !== 'visible')
            right = Math.min(right, ancestorPosition.left + (Number(ancestor.clientWidth) || 0));
          if (ancestorStyle.overflowY !== 'visible')
            bottom = Math.min(bottom, ancestorPosition.top + (Number(ancestor.clientHeight) || 0));
          ancestor = ancestor.parentElement;
        }
        width = Math.max(width, Math.ceil(right));
        height = Math.max(height, Math.ceil(bottom));
      });
    return { width: width, height: height };
  }
  // Rounded as scrollHeight is: a card that sizes its own frame from that, as upstream does, gets the same number.
  // Only a document that has not laid out reports 0.
  function normalContentHeight(doc, body) {
    var tall = Math.max(
      doc && doc.getBoundingClientRect ? doc.getBoundingClientRect().height : 0,
      body && body.getBoundingClientRect ? body.getBoundingClientRect().height : 0
    );
    return tall > 0 ? Math.max(1, Math.round(tall)) : 0;
  }
  function measure() {
    heightQueued = false;
    syncHostFixedOverflow(hostFullscreen && hostFullscreenMode === 'desktop');
    if (syncHostHorizontalScrollOwners()) scheduleMeasure(false);
    var doc = document.documentElement,
      body = document.body,
      fullscreen = document.fullscreenElement || hostFullscreen,
      extent = fullscreen ? documentLayoutExtent() : null,
      height = fullscreen ? extent.height : normalContentHeight(doc, body),
      contentWidth = fullscreen
        ? extent.width
        : Math.ceil(Math.max(sizeOf(doc, 'scrollWidth'), sizeOf(body, 'scrollWidth')));
    if (doc && doc.style.getPropertyValue('--yeyu-host-content-width') !== contentWidth + 'px') {
      doc.style.setProperty('--yeyu-host-content-width', contentWidth + 'px');
      // Only this write is queued here (no card code has run since the frame began), and observing it
      // would just measure again.
      if (layoutObserver) layoutObserver.takeRecords();
    }
    if (fullscreen) {
      if (contentWidth !== reportedFullscreenWidth || height !== reportedFullscreenHeight) {
        reportedFullscreenWidth = contentWidth;
        reportedFullscreenHeight = height;
        post('fullscreenContentSize', { width: contentWidth, height: height });
      }
      return;
    }
    if (height === reportedHeight) return;
    reportedHeight = height;
    post('height', {
      height: height,
      width: contentWidth,
      scrollHeight: Math.max(sizeOf(doc, 'scrollHeight'), sizeOf(body, 'scrollHeight')),
      scrollWidth: Math.max(sizeOf(doc, 'scrollWidth'), sizeOf(body, 'scrollWidth')),
    });
  }
  function scheduleMeasure(markHorizontal) {
    if (markHorizontal !== false) hostHorizontalScanDirty = true;
    if (heightQueued) return;
    heightQueued = true;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(measure);
    else nativeSetTimeout(measure, 16);
  }
  function syncHostFixedOverflow(active) {
    if (!document.body) return;
    var marked = Array.from(document.querySelectorAll('[data-yeyu-host-scroll-fixed]'));
    if (!active) {
      marked.forEach(function (node) {
        node.removeAttribute('data-yeyu-host-scroll-fixed');
      });
      return;
    }
    Array.from(document.body.querySelectorAll('*')).forEach(function (node) {
      if (node.hasAttribute('data-yeyu-host-scroll-fixed')) return;
      var style = getComputedStyle(node);
      if (style.position === 'fixed' && style.overflowY === 'visible' && node.scrollHeight > node.clientHeight + 1)
        node.setAttribute('data-yeyu-host-scroll-fixed', '');
    });
  }
  function setHostFrameScrollMode(active) {
    var root = document.documentElement;
    if (!root) return;
    if (!hostFullscreenScrollStyle) {
      hostFullscreenScrollStyle = document.createElement('style');
      hostFullscreenScrollStyle.textContent =
        'html[data-yeyu-host-width-scroll]{overflow-x:auto!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch}html[data-yeyu-host-fullscreen]{overscroll-behavior-y:contain!important}html:not([data-yeyu-host-fullscreen]),html:not([data-yeyu-host-fullscreen])>body{overscroll-behavior-y:auto!important}html[data-yeyu-host-width-scroll] body{overflow-x:visible!important}html[data-yeyu-host-width-scroll]::after{content:"";position:absolute;top:0;left:0;width:var(--yeyu-host-content-width,100%);height:1px;pointer-events:none}html[data-yeyu-host-viewport-scroll]{overflow:auto!important}html[data-yeyu-host-viewport-scroll] body{overflow:visible!important}[data-yeyu-host-scroll-fixed]{position:absolute!important}html:not([data-yeyu-host-fullscreen]) [data-yeyu-host-horizontal-scroll]{overflow-x:auto!important;overscroll-behavior-x:contain!important;-webkit-overflow-scrolling:touch}html[data-yeyu-host-fullscreen]{--vhfix:var(--TH-viewport-unit)!important}';
      // Outside the head, as cardFrontendOwnStyle explains.
      root.appendChild(hostFullscreenScrollStyle);
    }
    root.setAttribute('data-yeyu-host-width-scroll', '');
    if (active) clearHostHorizontalScrollOwners();
    else hostHorizontalScanDirty = true;
    if (active) {
      if (!root.hasAttribute('data-yeyu-host-viewport-scroll')) {
        var rootStyle = getComputedStyle(root),
          bodyStyle = document.body ? getComputedStyle(document.body) : null;
        hostFullscreenOwnsRootScroll = [rootStyle.overflowY, bodyStyle && bodyStyle.overflowY].some(function (value) {
          return /^(?:hidden|clip)$/.test(String(value || ''));
        });
      }
      root.setAttribute('data-yeyu-host-viewport-scroll', '');
    } else {
      root.removeAttribute('data-yeyu-host-viewport-scroll');
      hostFullscreenOwnsRootScroll = false;
    }
    syncHostFixedOverflow(active && hostFullscreenMode === 'desktop');
  }
  function hostFullscreenScrollableAncestor(target, delta, axis) {
    for (
      var node = target && target.nodeType === 1 ? target : target && target.parentElement;
      node && node !== document.body && node !== document.documentElement;
      node = node.parentElement
    ) {
      var style = getComputedStyle(node),
        horizontal = axis === 'horizontal',
        overflow = horizontal ? style.overflowX : style.overflowY,
        position = horizontal ? node.scrollLeft : node.scrollTop,
        client = horizontal ? node.clientWidth : node.clientHeight,
        size = horizontal ? node.scrollWidth : node.scrollHeight,
        scrollable = /^(?:auto|scroll|overlay)$/.test(overflow) && size > client + 1;
      if (scrollable && (delta > 0 ? position + client < size - 1 : delta < 0 && position > 0)) return true;
    }
    return false;
  }
  function hostFullscreenTouchDistance(touches) {
    var first = touches && touches[0],
      second = touches && touches[1];
    return first && second
      ? Math.hypot(Number(second.clientX) - Number(first.clientX), Number(second.clientY) - Number(first.clientY))
      : 0;
  }
  function hostFullscreenPinchPayload(touches, phase) {
    var first = touches[0],
      second = touches[1];
    return {
      phase: phase,
      kind: 'pinch',
      distance: hostFullscreenTouchDistance(touches),
      centerX: (Number(first.clientX) + Number(second.clientX)) / 2,
      centerY: (Number(first.clientY) + Number(second.clientY)) / 2,
      viewportWidth: Math.max(1, window.innerWidth),
      viewportHeight: Math.max(1, window.innerHeight),
    };
  }
  function hostFullscreenScreenPoint(touch) {
    var x = Number(touch && touch.screenX),
      y = Number(touch && touch.screenY);
    return {
      x: Number.isFinite(x) ? x : Number(touch && touch.clientX) || 0,
      y: Number.isFinite(y) ? y : Number(touch && touch.clientY) || 0,
    };
  }
  function hostFullscreenTouchStart(event) {
    if (hostFullscreenMode === 'desktop' && event.touches && event.touches.length === 2) {
      hostFullscreenPinchDistance = hostFullscreenTouchDistance(event.touches);
      hostFullscreenPinchZoom = hostFullscreenZoom;
      hostFullscreenTouchX = null;
      hostFullscreenTouchY = null;
      hostFullscreenTouchScreenX = null;
      hostFullscreenTouchScreenY = null;
      post('fullscreenGesture', hostFullscreenPinchPayload(event.touches, 'start'));
      event.preventDefault();
      return;
    }
    var touch = event.touches && event.touches.length === 1 ? event.touches[0] : null,
      screen = touch ? hostFullscreenScreenPoint(touch) : null;
    hostFullscreenTouchX = hostFullscreenTouchStartX = touch ? Number(touch.clientX) : null;
    hostFullscreenTouchY = hostFullscreenTouchStartY = touch ? Number(touch.clientY) : null;
    hostFullscreenTouchScreenX = screen ? screen.x : null;
    hostFullscreenTouchScreenY = screen ? screen.y : null;
    hostFullscreenTouchAxis = '';
    hostFullscreenPanActive = !!(touch && hostFullscreenMode === 'desktop');
    hostFullscreenPanOwned = false;
    if (hostFullscreenPanActive) post('fullscreenGesture', { phase: 'start', kind: 'pan' });
  }
  // A two-finger move while a desktop-mode fullscreen pinch is running; returns whether it was one.
  function hostFullscreenPinchMove(event) {
    if (
      !(
        hostFullscreenMode === 'desktop' &&
        hostFullscreenPinchDistance > 0 &&
        event.touches &&
        event.touches.length === 2
      )
    )
      return false;
    var distance = hostFullscreenTouchDistance(event.touches);
    hostFullscreenZoom = Math.min(4, Math.max(1, (hostFullscreenPinchZoom * distance) / hostFullscreenPinchDistance));
    post('fullscreenGesture', hostFullscreenPinchPayload(event.touches, 'move'));
    event.preventDefault();
    return true;
  }
  // Advances the tracked single-finger position and settles the gesture axis. Returns the movement
  // (deltas run opposite to the finger, as scroll offsets do), or null when there is nothing to act on.
  function hostFullscreenTrackTouch(event) {
    if (hostFullscreenTouchX == null || hostFullscreenTouchY == null || !event.touches || event.touches.length !== 1)
      return null;
    var currentTouch = event.touches[0],
      currentScreen = hostFullscreenScreenPoint(currentTouch),
      currentX = Number(currentTouch.clientX),
      currentY = Number(currentTouch.clientY),
      moveX = currentX - hostFullscreenTouchStartX,
      moveY = currentY - hostFullscreenTouchStartY,
      deltaX = hostFullscreenTouchX - currentX,
      delta = hostFullscreenTouchY - currentY,
      screenDeltaX = hostFullscreenTouchScreenX - currentScreen.x,
      screenDeltaY = hostFullscreenTouchScreenY - currentScreen.y,
      root = document.scrollingElement || document.documentElement;
    hostFullscreenTouchX = currentX;
    hostFullscreenTouchY = currentY;
    hostFullscreenTouchScreenX = currentScreen.x;
    hostFullscreenTouchScreenY = currentScreen.y;
    if (!Number.isFinite(delta) || !root) return null;
    if (!hostFullscreenTouchAxis) {
      if (Math.max(Math.abs(moveX), Math.abs(moveY)) < 6) return null;
      hostFullscreenTouchAxis = Math.abs(moveX) > Math.abs(moveY) ? 'horizontal' : 'vertical';
    }
    return { deltaX: deltaX, delta: delta, screenDeltaX: screenDeltaX, screenDeltaY: screenDeltaY, root: root };
  }
  function rootCanScrollVertically(root, delta) {
    return delta > 0 ? root.scrollTop + root.clientHeight < root.scrollHeight - 1 : delta < 0 && root.scrollTop > 0;
  }
  function hostFullscreenHorizontalPan(event, move) {
    if (!hostFullscreenPanOwned && hostFullscreenScrollableAncestor(event.target, move.deltaX, 'horizontal')) return;
    if (hostFullscreenMode === 'desktop' && hostFullscreenZoom > 1.001) {
      hostFullscreenPanOwned = true;
      post('fullscreenGesture', {
        phase: 'pan',
        kind: 'pan',
        deltaX: Math.abs(move.screenDeltaX) >= 1 ? move.screenDeltaX : move.deltaX * hostFullscreenScale,
        deltaY: 0,
      });
      event.preventDefault();
    }
  }
  // Sends a vertical fullscreen movement to the host: a pan while zoomed in, else a scroll.
  function hostFullscreenVerticalPost(event, delta) {
    hostFullscreenPanOwned = true;
    if (hostFullscreenMode === 'desktop' && hostFullscreenZoom > 1.001)
      post('fullscreenGesture', { phase: 'pan', kind: 'pan', deltaX: 0, deltaY: delta });
    else post('fullscreenScroll', { delta: delta });
    event.preventDefault();
  }
  function hostFullscreenVerticalPan(event, move) {
    var delta = move.delta,
      root = move.root;
    if (!hostFullscreenPanOwned && hostFullscreenScrollableAncestor(event.target, delta)) return;
    if (hostFullscreenMode === 'desktop') {
      var desktopDelta = Math.abs(move.screenDeltaY) >= 1 ? move.screenDeltaY : delta * hostFullscreenScale;
      if (Math.abs(desktopDelta) >= 1) hostFullscreenVerticalPost(event, desktopDelta);
      return;
    }
    var rootConsumed = 0;
    if (!hostFullscreenPanOwned && hostFullscreenOwnsRootScroll && delta) {
      var before = root.scrollTop;
      root.scrollTop += delta;
      rootConsumed = root.scrollTop - before;
      delta -= rootConsumed;
      event.preventDefault();
    }
    if (!hostFullscreenPanOwned && rootCanScrollVertically(root, delta)) return;
    var hostDelta = rootConsumed ? delta * hostFullscreenScale : move.screenDeltaY;
    if (Math.abs(hostDelta) >= 1) hostFullscreenVerticalPost(event, hostDelta);
  }
  function hostFullscreenTouchMove(event) {
    if (hostFullscreenPinchMove(event)) return;
    var move = hostFullscreenTrackTouch(event);
    if (!move) return;
    if (hostFullscreenTouchAxis === 'horizontal') hostFullscreenHorizontalPan(event, move);
    else hostFullscreenVerticalPan(event, move);
  }
  function hostFullscreenTouchFinish() {
    if (hostFullscreenPinchDistance > 0 || hostFullscreenPanActive)
      post('fullscreenGesture', { phase: 'end', kind: hostFullscreenPinchDistance > 0 ? 'pinch' : 'pan' });
    hostFullscreenPinchDistance = 0;
    hostFullscreenPanActive = false;
    hostFullscreenPanOwned = false;
    hostFullscreenTouchX = null;
    hostFullscreenTouchY = null;
    hostFullscreenTouchStartX = null;
    hostFullscreenTouchStartY = null;
    hostFullscreenTouchScreenX = null;
    hostFullscreenTouchScreenY = null;
    hostFullscreenTouchAxis = '';
  }
  // A listener that may cancel a touch makes the browser ask before every step of a scroll, so these are there only in
  // fullscreen, where dragging and pinching are the host's.
  var hostFullscreenTouchListeners = {
    touchstart: hostFullscreenTouchStart,
    touchmove: hostFullscreenTouchMove,
    touchend: hostFullscreenTouchFinish,
    touchcancel: hostFullscreenTouchFinish,
  };
  function listenHostFullscreenTouch(active) {
    Object.keys(hostFullscreenTouchListeners).forEach(function (type) {
      var change = active ? document.addEventListener : document.removeEventListener;
      change.call(document, type, hostFullscreenTouchListeners[type], { capture: true, passive: false });
    });
  }
  // Outside fullscreen the browser itself scrolls the chat under a finger on the frame. The touch stays in the frame,
  // so the host is told that one is scrolling. Its place is read on the screen: the frame moves along with it.
  var hostScrollTouch = null;
  function hostScrollTouchPoint(event) {
    return event.touches.length === 1 ? hostFullscreenScreenPoint(event.touches[0]) : null;
  }
  document.addEventListener(
    'touchstart',
    function (event) {
      hostScrollTouch = hostFullscreen ? null : hostScrollTouchPoint(event);
      if (hostScrollTouch) hostScrollTouch.lastY = hostScrollTouch.y;
    },
    { capture: true, passive: true }
  );
  document.addEventListener(
    'touchmove',
    function (event) {
      var point = hostScrollTouch && hostScrollTouchPoint(event);
      if (!point) return;
      var x = Math.abs(point.x - hostScrollTouch.x),
        y = Math.abs(point.y - hostScrollTouch.y);
      if (!hostScrollTouch.vertical && Math.max(x, y) < 6) return;
      if (!hostScrollTouch.vertical && x > y) hostScrollTouch = null;
      else {
        hostScrollTouch.vertical = true;
        post('scrollGesture', { pull: Math.sign(hostScrollTouch.lastY - point.y) });
        hostScrollTouch.lastY = point.y;
      }
    },
    { capture: true, passive: true }
  );
  // ---- remote images ----
  // The card's own error handling comes first: it may switch to a fallback address, hide the image or keep a
  // reference to it. Only an image that is still broken afterwards gets a notice, placed beside it.
  var IMAGE_FAILURE_SETTLE_MS = 100,
    // image -> { src: original address, attribute: the src value the notice belongs to, box }
    failedImages = new Map(),
    failedImageBoxes = new WeakMap();
  function remoteImageSource(image) {
    var raw = String((image && image.getAttribute && image.getAttribute('src')) || '').trim();
    if (!raw) return '';
    try {
      var resolved = new URL(raw, document.baseURI);
      return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.href : '';
    } catch {
      return '';
    }
  }
  function failedImageNode(src, alt) {
    var box = document.createElement('span'),
      message = document.createElement('span'),
      address = document.createElement('span'),
      button = document.createElement('button');
    box.className = 'yeyu-frontend-image-failed';
    message.textContent = (alt ? '“' + alt + '”' : '') + '图片加载失败，请检查网络或原链接';
    address.className = 'yeyu-frontend-image-failed-address';
    address.textContent = src;
    button.type = 'button';
    button.className = 'yeyu-frontend-image-retry';
    button.textContent = '重新加载';
    box.appendChild(message);
    box.appendChild(address);
    box.appendChild(button);
    return box;
  }
  function clearImageNotice(image) {
    var state = failedImages.get(image);
    if (!state) return;
    failedImages.delete(image);
    state.box.remove();
    image.removeAttribute('data-yeyu-image-failed');
    scheduleMeasure();
  }
  function showImageNotice(image, state, box) {
    state.box.remove();
    state.box = box;
    failedImageBoxes.set(box, image);
    image.after(box);
    scheduleMeasure();
  }
  function imageHiddenByCard(image) {
    var style = getComputedStyle(image);
    return style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0;
  }
  function reportFailedImage(image) {
    if (!image.isConnected || !image.complete || image.naturalWidth > 0) return;
    var src = remoteImageSource(image),
      alt = String(image.getAttribute('alt') || ''),
      state = failedImages.get(image);
    if (state) {
      showImageNotice(image, state, failedImageNode(state.src, alt));
      return;
    }
    if (!src || imageHiddenByCard(image)) return;
    state = { src: src, attribute: image.getAttribute('src'), box: failedImageNode(src, alt) };
    failedImages.set(image, state);
    image.setAttribute('data-yeyu-image-failed', '');
    showImageNotice(image, state, state.box);
  }
  function failRemoteImage(image) {
    if (remoteImageSource(image)) nativeSetTimeout(reportFailedImage, IMAGE_FAILURE_SETTLE_MS, image);
  }
  // An image inserted after it already failed never fires its error inside this document.
  function watchRemoteImages(root) {
    var rows = [];
    if (root && root.nodeType === 1 && root.tagName === 'IMG') rows.push(root);
    if (root && root.querySelectorAll) rows = rows.concat(Array.from(root.querySelectorAll('img')));
    rows.forEach(function (image) {
      if (!failedImages.has(image) && image.complete && image.naturalWidth <= 0) failRemoteImage(image);
    });
  }
  // A notice lasts only while its image stays in the document with the address that failed.
  function syncImageNotices() {
    failedImages.forEach(function (state, image) {
      if (!image.isConnected || image.getAttribute('src') !== state.attribute) clearImageNotice(image);
    });
  }
  function retryRemoteImage(box) {
    var image = failedImageBoxes.get(box),
      state = image && failedImages.get(image),
      loading = document.createElement('span');
    if (!state || state.box !== box) return;
    try {
      var retryUrl = new URL(state.src);
      retryUrl.searchParams.set('_yeyu_retry', Date.now().toString(36));
      state.attribute = retryUrl.href;
    } catch {
      // Not an absolute URL: retry with the original source.
      state.attribute = state.src;
    }
    loading.className = 'yeyu-frontend-image-loading';
    loading.textContent = '图片加载中';
    showImageNotice(image, state, loading);
    image.removeAttribute('srcset');
    image.setAttribute('data-yeyu-src', state.src);
    image.setAttribute('src', state.attribute);
  }
  document.addEventListener(
    'error',
    function (event) {
      var image = event.target;
      if (image && image.tagName === 'IMG') failRemoteImage(image);
    },
    true
  );
  document.addEventListener(
    'load',
    function (event) {
      if (event.target && event.target.tagName === 'IMG') clearImageNotice(event.target);
    },
    true
  );
  document.addEventListener(
    'click',
    function (event) {
      var button = event.target && event.target.closest && event.target.closest('button.yeyu-frontend-image-retry');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      retryRemoteImage(button.closest('.yeyu-frontend-image-failed'));
    },
    true
  );
  // Size changes of any kind reach the ResizeObserver. The mutation observer only adds what it cannot
  // see: nodes coming and going (remote images, new controls) and the attributes that move layout or
  // decide which controls the horizontal-owner scan considers. Text edits, and the data-* attributes
  // that cards and this runtime rewrite constantly, stay out of it.
  var HOST_LAYOUT_ATTRIBUTES = [
    'class',
    'style',
    'hidden',
    'inert',
    'aria-hidden',
    'open',
    'src',
    'width',
    'height',
    'href',
    'role',
    'type',
    'onclick',
    'contenteditable',
  ];
  function watchLayout() {
    if (layoutObserver) layoutObserver.disconnect();
    if (typeof ResizeObserver === 'function') {
      var resize = new ResizeObserver(scheduleMeasure);
      if (document.documentElement) resize.observe(document.documentElement);
      if (document.body) resize.observe(document.body);
    }
    if (typeof MutationObserver === 'function' && document.documentElement) {
      layoutObserver = new MutationObserver(function (records) {
        records.forEach(function (record) {
          Array.from(record.addedNodes || []).forEach(function (node) {
            watchRemoteImages(node);
          });
        });
        syncImageNotices();
        scheduleMeasure();
      });
      layoutObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: HOST_LAYOUT_ATTRIBUTES,
      });
    }
    document.addEventListener('load', scheduleMeasure, true);
    document.addEventListener('error', scheduleMeasure, true);
    document.addEventListener('fullscreenchange', syncViewportHeight);
    window.addEventListener('resize', syncViewportHeight);
    window.addEventListener('orientationchange', syncViewportHeight);
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function')
      window.visualViewport.addEventListener('resize', syncViewportHeight);
    window.addEventListener('load', scheduleMeasure);
    setHostFrameScrollMode(false);
    watchRemoteImages(document.documentElement);
    syncViewportHeight();
  }
  // ---- seven variable scopes; every write goes through the host's canonical owner ----
  // A script owns whatever runs from the URLs its code lives in. Stack frames always name the address
  // the browser resolved, which percent-encodes every non-ASCII character, so an address the card
  // writes literally — 酒馆助手's own CDN paths carry Chinese directory names — is only recognised once
  // both spellings are registered.
  function registerScriptUrl(row, url) {
    var raw = String(url || '');
    if (!raw) return;
    var forms = [raw];
    try {
      var resolved = new URL(raw, location.href).href;
      if (forms.indexOf(resolved) < 0) forms.push(resolved);
    } catch {
      // Not a parsable URL: keep the original value.
    }
    forms.forEach(function (form) {
      scriptUrls.push({ url: form, row: row });
      hostWindow.cardFrontendNoteScriptFile(token, form);
    });
    soleScriptOwner = scriptUrls.every(function (entry) {
      return entry.row === row;
    })
      ? row
      : null;
  }
  function scriptUrlOwner(stack) {
    var text = String(stack || '');
    if (!text) return null;
    for (var i = 0; i < scriptUrls.length; i++) if (text.indexOf(scriptUrls[i].url) >= 0) return scriptUrls[i].row;
    return null;
  }
  // The browser notes 250 loads by default, fewer than a bundle's own modules may take.
  performance.setResourceTimingBufferSize(4000);
  // Which script's code ran from when on, one entry each time that changes.
  var scriptTurns = [];
  function noteScriptTurn(row) {
    if (!row || (scriptTurns.length && scriptTurns[scriptTurns.length - 1].row === row)) return;
    scriptTurns.push({ row: row, at: performance.now() });
    if (scriptTurns.length > 256) scriptTurns.shift();
  }
  // A module whose address no script spells out, as when the import itself is made up at run time. Only a script that
  // can make code up comes into question, and of several the one whose turn it was when the browser was asked for the
  // module. The browser may note that a moment after the module already runs: until then nothing is settled.
  var MADE_UP_CODE = /\b(?:eval|Function|constructor|createElement|atob|fromCharCode)\b|\bimport\s*\((?!\s*(['"])[^'"]*\1\s*\))/;
  function importedScriptOwner(stack) {
    var url = (stack.match(/https?:\/\/[^\s()]+?(?=:\d+:\d+)/g) || []).find(function (address) {
        return address.indexOf(hostWindow.location.origin + '/') !== 0;
      }),
      started = libraryRows.filter(function (row) {
        return row.run;
      }),
      able = started.filter(function (row) {
        return MADE_UP_CODE.test(row.content);
      });
    if (!url || !started.length) return null;
    if (!able.length) able = started;
    var asked = performance.getEntriesByName(url, 'resource')[0],
      turn =
        asked &&
        scriptTurns.findLast(function (entry) {
          return entry.at <= asked.startTime && able.includes(entry.row);
        }),
      owner = able.length === 1 ? able[0] : turn && turn.row;
    if (owner) registerScriptUrl(owner, url);
    return owner || able[able.length - 1];
  }
  // A default V8 stack stops at ten frames, which a framework's own dispatch can fill before the
  // card's own frame appears. The limit is raised for this one capture and restored immediately.
  function currentStack() {
    var limit = Error.stackTraceLimit;
    try {
      if (typeof limit === 'number' && limit < 64) Error.stackTraceLimit = 64;
      return String(new Error().stack || '');
    } catch {
      return '';
    } finally {
      try {
        Error.stackTraceLimit = limit;
      } catch {
        // Engine without a writable stackTraceLimit.
      }
    }
  }
  // Every timer, frame callback and listener a script hands over asks for its owner, and a script's
  // animation loop does so on every frame. While all registered addresses belong to the script already
  // running, the stack could only name that same script, so it is not captured.
  function currentScriptOwner() {
    if (!scriptUrls.length) return activeScript;
    if (activeScript && activeScript === soleScriptOwner) return activeScript;
    var stack = currentStack();
    return scriptUrlOwner(stack) || importedScriptOwner(stack) || activeScript;
  }
  function currentEventSource() {
    if (!activeEventSources.size) return '';
    var source = currentStack().match(/yeyu-event-run:([a-z0-9]+):/),
      scope = source && activeEventSources.get(source[1]);
    // A detached timer outlives its completed listener without borrowing another listener's run.
    // Cancellation remains attached to captured callbacks after the original listener ends.
    return scope && (scope.pending || scope.signal.aborted) ? source[1] : '';
  }
  // The host page tells by this whose a node found on a message row is.
  function noteHostAccess() {
    try {
      hostWindow.cardFrontendNoteHostAccess(token);
    } catch {
      // The host page is unloading: nothing is added to it any more.
    }
  }
  function noteRunning(value) {
    try {
      return hostWindow.cardFrontendNoteRunning(value);
    } catch {
      return '';
    }
  }
  // A timer or listener a script hands over keeps its owner. Stack matching already covers every
  // continuation whose code sits in the script's own file, but a bundle's chunk address is not in the
  // card source and cannot be registered, so the owner is captured where the callback is handed over.
  function bindScriptCallback(callback, inheritEvent) {
    if (typeof callback !== 'function') return callback;
    var owner = currentScriptOwner(),
      eventSource = inheritEvent ? currentEventSource() : '',
      eventScope = activeEventSources.get(eventSource),
      eventSignal = eventScope && eventScope.signal;
    return function () {
      var previous = activeScript,
        running = noteRunning(token);
      activeScript = owner || previous;
      noteScriptTurn(activeScript);
      if (!inheritEvent) timerChain = null;
      try {
        if (eventSource)
          return window.__yeyuInvokeEventListener(
            callback.bind(this),
            Array.from(arguments),
            eventSource,
            false,
            eventSignal
          );
        return callback.apply(this, arguments);
      } finally {
        noteRunning(running);
        activeScript = previous;
      }
    };
  }
  // A timer of the script library that is a pulse skips its beat, or waits for the next one, while the library is
  // between two chats: a call made then is refused and could end the pulse for good. `waiting` holds the timers not
  // cancelled yet; timeouts and intervals share it, for either may be cancelled by the other's function.
  function bindTimer(target, name, cancelName, waiting, interval) {
    var original = target[name],
      cancel = target[cancelName];
    if (typeof original !== 'function') return;
    target[name] = function (callback) {
      var args = Array.prototype.slice.call(arguments),
        run = bindScriptCallback(callback, true),
        delay = Number(args[1]) || 0,
        beat = name + ' ' + delay,
        chain =
          !interval && timerChain && timerChain.beat === beat
            ? { beat: beat, count: timerChain.count + 1, began: timerChain.began }
            : { beat: beat, count: 1, began: Date.now() },
        repeats = interval || chain.count > WORK_CHAIN_BEATS,
        end,
        id;
      if (typeof run !== 'function') return original.apply(target, args);
      function fire() {
        var given = arguments;
        if (
          repeats &&
          sillyTavernEnabled &&
          !hostWindow.cardScriptLibraryInChat() &&
          hostWindow.cardScriptPulse(chain.began)
        ) {
          if (!interval)
            waiting.get(id).held = nativeSetTimeout(function () {
              fire.apply(null, given);
            }, 50);
          return;
        }
        if (!interval) {
          waiting.delete(id);
          end();
        }
        followTimerChain(interval ? null : chain);
        run.apply(target, given);
      }
      args[0] = fire;
      end = beginWork({ due: Date.now() + delay, began: chain.began, repeats: repeats });
      id = original.apply(target, args);
      waiting.set(id, { end: end, held: 0 });
      return id;
    };
    if (typeof cancel === 'function')
      target[cancelName] = function (id) {
        // As the browser takes it, which may be handed the number as text.
        var row = waiting.get(Number(id));
        waiting.delete(Number(id));
        if (row) {
          row.end();
          nativeClearTimeout(row.held);
        }
        return cancel.call(target, id);
      };
  }
  function installAsyncCallbackBinding(target) {
    var microtask = target.queueMicrotask,
      timers = new Map();
    bindTimer(target, 'setTimeout', 'clearTimeout', timers);
    bindTimer(target, 'setInterval', 'clearInterval', timers, true);
    bindTimer(target, 'requestAnimationFrame', 'cancelAnimationFrame', new Map());
    bindTimer(target, 'requestIdleCallback', 'cancelIdleCallback', new Map());
    if (typeof microtask === 'function')
      target.queueMicrotask = function (callback) {
        return microtask.call(target, bindScriptCallback(callback, true));
      };
    trackNetworkWork(target);
    trackDatabaseWork(target);
    ['MutationObserver', 'ResizeObserver', 'IntersectionObserver'].forEach(function (name) {
      var Original = target[name];
      if (typeof Original !== 'function') return;
      target[name] = class extends Original {
        constructor(callback, options) {
          super(bindScriptCallback(callback), options);
        }
      };
    });
  }
  // The runtime takes back what scripts did to the host page after their own exit handlers have looked for it.
  var addWindowListener = window.addEventListener;
  function keepCleanupLast() {
    if (!cleanupParentWrites) return;
    window.removeEventListener('pagehide', cleanupParentWrites);
    addWindowListener.call(window, 'pagehide', cleanupParentWrites, { once: true });
  }
  function installScriptOwnerBinding(target) {
    var prototype = target.EventTarget && target.EventTarget.prototype;
    if (!prototype || typeof prototype.addEventListener !== 'function') return;
    var add = prototype.addEventListener,
      remove = prototype.removeEventListener,
      bound = new WeakMap();
    prototype.addEventListener = function (type, listener) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof listener === 'function') {
        if (!bound.has(listener)) {
          var wrapped = bindScriptCallback(listener);
          if (wrapped !== listener) bound.set(listener, wrapped);
        }
        args[1] = bound.get(listener) || listener;
      }
      var result = add.apply(this, args);
      if (type === 'pagehide' && this === window) keepCleanupLast();
      return result;
    };
    prototype.removeEventListener = function (type, listener) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof listener === 'function' && bound.has(listener)) args[1] = bound.get(listener);
      return remove.apply(this, args);
    };
  }
  function scriptContext() {
    var row = currentScriptOwner();
    if (row) return row;
    throw new Error('当前调用不属于已登记的脚本库条目');
  }
  function scriptId() {
    return String(scriptContext().id || '');
  }
  var SCOPES = { message: 1, chat: 1, global: 1, script: 1, character: 1, preset: 1, extension: 1 };
  function scopeOf(option) {
    var type = String((option && option.type) || 'chat');
    if (!SCOPES[type]) throw new Error('变量作用域无效：' + type);
    return type;
  }
  function hostVariableOption(option) {
    var type = scopeOf(option),
      value = clone(option && typeof option === 'object' ? option : {});
    value.type = type;
    if (type === 'script' && !value.script_id) {
      var row = scriptContext();
      value.script_id = String(row.id || '');
      value.script_scope = String(row.scope || '');
    }
    return value;
  }
  function getVariables(option) {
    return clone(requestSync('getVariables', { option: hostVariableOption(option) }));
  }
  function assignDeep(target, source) {
    Object.keys(source || {}).forEach(function (key) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') return;
      var next = source[key];
      // lodash merge keeps an existing value when the patch carries undefined for it.
      if (next === undefined && Object.prototype.hasOwnProperty.call(target, key)) return;
      if (
        next &&
        typeof next === 'object' &&
        !Array.isArray(next) &&
        target[key] &&
        typeof target[key] === 'object' &&
        !Array.isArray(target[key])
      )
        assignDeep(target[key], next);
      else target[key] = clone(next);
    });
    return target;
  }
  function writeVariables(merged, option) {
    replaceVariables(merged, option);
    return clone(merged);
  }
  function insertOrAssignVariables(updates, option) {
    var patch = updates && typeof updates === 'object' ? updates : {},
      current = getVariables(option);
    return writeVariables(assignDeep(current, patch), option);
  }
  function insertVariables(updates, option) {
    var incoming = clone(updates && typeof updates === 'object' ? updates : {}),
      current = getVariables(option);
    return writeVariables(assignDeep(incoming, current), option);
  }
  function updateVariablesWith(updater, option) {
    // The message stays the same one however long the updater takes and whatever is inserted meanwhile.
    var resolved = requestSync('getVariableTarget', { option: hostVariableOption(option) }),
      current = getVariables(resolved);
    if (typeof updater !== 'function') throw new Error('updateVariablesWith 需要一个函数参数');
    var next = updater(current);
    if (next && typeof next.then === 'function')
      return next.then(function (value) {
        return writeVariables(value === undefined ? current : value, resolved);
      });
    return writeVariables(next === undefined ? current : next, resolved);
  }
  function replaceVariables(next, option) {
    var value = clone(next && typeof next === 'object' ? next : {});
    requestSync('replaceVariables', { value: value, option: hostVariableOption(option) });
  }
  function deleteVariable(path, option) {
    var current = getVariables(option),
      removed = window._ && typeof window._.unset === 'function' ? window._.unset(current, String(path || '')) : false;
    replaceVariables(current, option);
    return { variables: current, delete_occurred: removed === true };
  }
  function getAllVariables() {
    var row = null;
    try {
      row = scriptContext();
    } catch {
      // Called outside a script context: continue without one.
    }
    return clone(
      requestSync('getAllVariables', {
        option: { message_id: config.messageId, script_id: row && row.id, script_scope: row && row.scope },
      })
    );
  }
  function registerVariableSchema(schema, option) {
    var type = String((option && option.type) || '');
    if (!['global', 'preset', 'character', 'chat', 'message'].includes(type))
      throw new Error('schema 作用域无效：' + type);
    requestSync('registerVariableSchema', { schema: schema, type: type });
  }
  // ---- events: constants match JS-Slash-Runner; delivery remains source-driven ----
  // The async trampoline stays in this realm: V8 retains its address through both await and returned
  // promise continuations. An unrelated DOM callback has no such ancestor, even in the same frame.
  window.__yeyuInvokeEventListener = function (handler, args, source, track, signal) {
    var invoke = new Function(
      'handler',
      'args',
      'return (async function () { return await handler.apply(null, args); })();\n//# sourceURL=yeyu-event-run:' +
        source
    );
    var scope = activeEventSources.get(source) || { signal: signal, pending: false, depth: 0 };
    if (track) scope.pending = true;
    scope.depth++;
    activeEventSources.set(source, scope);
    return invoke(handler, args).finally(function () {
      if (track) scope.pending = false;
      if (--scope.depth === 0) activeEventSources.delete(source);
    });
  };
  var tavern_events = clone(config.tavernEventValues || {}),
    iframe_events = clone(config.iframeEventValues || {}),
    eventAliases = {};
  Object.keys(tavern_events).forEach(function (key) {
    eventAliases[tavern_events[key]] = tavern_events[key];
  });
  Object.keys(iframe_events).forEach(function (key) {
    eventAliases[iframe_events[key]] = iframe_events[key];
  });
  function eventName(name) {
    var key = String(name == null ? '' : name);
    if (tavern_events[key]) return tavern_events[key];
    if (iframe_events[key]) return iframe_events[key];
    var matched = eventAliases[key];
    if (matched) return matched;
    if (key) return key;
    throw new Error('事件名不能为空');
  }
  function eventOn(name, handler) {
    var key = eventName(name);
    if (typeof handler !== 'function') throw new Error('eventOn 需要一个函数监听器');
    requestSync('eventRegister', { name: key, handler: handler, once: false });
    return {
      stop: function () {
        eventRemoveListener(key, handler);
      },
    };
  }
  function eventOnce(name, handler) {
    var key = eventName(name);
    if (typeof handler !== 'function') throw new Error('eventOnce 需要一个函数监听器');
    requestSync('eventRegister', { name: key, handler: handler, once: true });
    return {
      stop: function () {
        eventRemoveListener(key, handler);
      },
    };
  }
  function eventRemoveListener(name, handler) {
    return requestSync('eventRemove', { name: eventName(name), handler: handler }) === true;
  }
  function eventClearEvent(name) {
    requestSync('eventClearEvent', { name: eventName(name) });
  }
  function eventClearListener(handler) {
    requestSync('eventClearListener', { handler: handler });
  }
  function eventClearAll() {
    requestSync('eventClearAll', null);
  }
  window.addEventListener(
    'pagehide',
    function () {
      try {
        requestSync('clearOwnerRegistrations', null);
      } catch {
        // The host may already be gone while the page unloads.
      }
    },
    { once: true }
  );
  function eventMakeFirst(name, handler) {
    var key = eventName(name);
    if (typeof handler !== 'function') throw new Error('eventMakeFirst 需要一个函数监听器');
    requestSync('eventRegister', { name: key, handler: handler, once: false, position: 'first' });
    return {
      stop: function () {
        eventRemoveListener(key, handler);
      },
    };
  }
  function eventMakeLast(name, handler) {
    var key = eventName(name);
    if (typeof handler !== 'function') throw new Error('eventMakeLast 需要一个函数监听器');
    requestSync('eventRegister', { name: key, handler: handler, once: false, position: 'last' });
    return {
      stop: function () {
        eventRemoveListener(key, handler);
      },
    };
  }
  function eventOnButton(eventType, handler) {
    return eventOn(getButtonEvent(eventType), handler);
  }
  // Arguments travel by reference, as in SillyTavern's event source: MVU applies what its listeners changed.
  function eventDispatch(name, args) {
    var key = eventName(name),
      initialized = key.match(/^global_(.+)_initialized$/);
    if (initialized && vendor._.has(hostWindow, initialized[1])) {
      if (initialized[1] !== 'Mvu' || mvuGlobalInitialized()) exposeInitializedGlobal(initialized[1]);
      flushGlobalInitializationWaiters();
    }
    return request('eventEmit', {
      name: key,
      args: args,
      eventSource: currentEventSource(),
    });
  }
  function eventEmit(name) {
    return eventDispatch(name, Array.prototype.slice.call(arguments, 1));
  }
  function eventEmitAndWait(name) {
    var key = eventName(name),
      args = Array.prototype.slice.call(arguments, 1);
    requestSync('eventEmitAndWait', { name: key, args: args, eventSource: currentEventSource() });
  }
  function sillyTavernEventOn(name, handler) {
    var key = String(name == null ? '' : name);
    if (!key || typeof handler !== 'function') throw new Error('SillyTavern.eventSource.on 需要事件名和监听器');
    eventOn(key, handler);
  }
  function sillyTavernEventOff(name, handler) {
    return eventRemoveListener(String(name == null ? '' : name), handler);
  }
  function sillyTavernEventEmit(name) {
    return eventEmit.apply(null, [String(name == null ? '' : name)].concat(Array.prototype.slice.call(arguments, 1)));
  }
  // ---- toasts and error surfacing ----
  function toastClear(handle) {
    var id = handle && handle.__yeyuToastId ? String(handle.__yeyuToastId) : '';
    return hostWindow.cardFrontendDirectToastClear(token, window, id, currentEventSource());
  }
  function toastShow(level, message, title, override) {
    var options = {},
      base = toastr.options && typeof toastr.options === 'object' ? toastr.options : {};
    Object.keys(base).forEach(function (key) {
      options[key] = base[key];
    });
    if (override && typeof override === 'object')
      Object.keys(override).forEach(function (key) {
        options[key] = override[key];
      });
    return hostWindow.cardFrontendDirectToast(
      token,
      window,
      level,
      String(message == null ? '' : message),
      String(title == null ? '' : title),
      options,
      currentEventSource()
    );
  }
  var toastr = {
    options: {},
    info: function (message, title, options) {
      return toastShow('info', message, title, options);
    },
    success: function (message, title, options) {
      return toastShow('success', message, title, options);
    },
    warning: function (message, title, options) {
      return toastShow('warning', message, title, options);
    },
    error: function (message, title, options) {
      return toastShow('error', message, title, options);
    },
    clear: toastClear,
    remove: toastClear,
  };
  // TavernHelper's optional cleanup protector is retained for the resident script iframe. It does
  // not gate access: reads and calls still reach the real host objects, while writes to the parent
  // window are recorded so pagehide can reverse them; the host keeps track of the nodes (73-card-host-nodes).
  // Installed once per frame, so the protector's state lives in this module.
  var installCleanupProtector = (function () {
    var originalParent, writes, parentDocument, parentDocumentProxy, parentProxy, parentJQuery, customJQuery;
    function hostAccessCurrent() {
      try {
        return originalParent.cardFrontendDirectAlive(token, window) === true;
      } catch {
        return false;
      }
    }
    function createDocumentProxy() {
      try {
        parentDocumentProxy = new Proxy(parentDocument, {
          get: function (target, prop) {
            noteHostAccess();
            if (prop === 'getElementById')
              return function (value) {
                return hostAccessCurrent()
                  ? target.getElementById(value)
                  : null;
              };
            if (prop === 'querySelector')
              return function (value) {
                return hostAccessCurrent() ? target.querySelector(value) : null;
              };
            if (prop === 'querySelectorAll')
              return function (value) {
                return hostAccessCurrent() ? target.querySelectorAll(value) : [];
              };
            var value = Reflect.get(target, prop);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
      } catch {
        parentDocumentProxy = parentDocument;
      }
    }
    function rememberParentWrite(target, prop) {
      if (!writes.has(prop)) writes.set(prop, { exists: prop in target, value: target[prop] });
    }
    function createParentProxy() {
      try {
        parentProxy = new Proxy(originalParent, {
          has: function (target, prop) {
            if (typeof prop === 'string' && !browserWindowNames.has(prop)) target.cardFrontendNoteRead(token, prop);
            return Reflect.has(target, prop);
          },
          get: function (target, prop) {
            noteHostAccess();
            if (['parent', 'window', 'self', 'top', 'globalThis'].indexOf(prop) >= 0) return parentProxy;
            if (prop === '$' || prop === 'jQuery') return customJQuery || Reflect.get(target, prop);
            if (prop === 'document') return parentDocumentProxy;
            // A timer set on the host page is this frame's work like any other.
            if (/^(set|clear)(Timeout|Interval)$/.test(String(prop))) return window[prop].bind(window);
            if (typeof prop === 'string' && !browserWindowNames.has(prop)) target.cardFrontendNoteRead(token, prop);
            var value = Reflect.get(target, prop);
            // The browser also offers the page's elements by id as properties of its window.
            if (value && value.nodeType === 1 && !hostAccessCurrent()) return undefined;
            return typeof value === 'function' ? value.bind(target) : value;
          },
          set: function (target, prop, value) {
            if (!hostAccessCurrent()) return true;
            rememberParentWrite(target, prop);
            return Reflect.set(target, prop, value);
          },
          deleteProperty: function (target, prop) {
            rememberParentWrite(target, prop);
            return Reflect.deleteProperty(target, prop);
          },
        });
        Object.defineProperty(window, 'parent', {
          configurable: true,
          enumerable: true,
          get: function () {
            return parentProxy;
          },
          set: function () {},
        });
        var topDescriptor = Object.getOwnPropertyDescriptor(window, 'top');
        if (!topDescriptor || topDescriptor.configurable)
          Object.defineProperty(window, 'top', {
            configurable: true,
            enumerable: true,
            get: function () {
              return parentProxy;
            },
            set: function () {},
          });
      } catch {
        parentProxy = originalParent;
      }
    }
    // The way from a frame up to its own message row.
    function watchFrameElement() {
      var frame = window.frameElement;
      Object.defineProperty(window, 'frameElement', {
        configurable: true,
        enumerable: true,
        get: function () {
          noteHostAccess();
          return frame;
        },
      });
    }
    function installJQuery(base) {
      if (!base || !base.fn || !base.fn.jquery || customJQuery) return;
      parentJQuery = base;
      customJQuery = function (selector, context) {
        noteHostAccess();
        // Once its chat is left, a script's search of the page finds nothing.
        if (context === undefined)
          context = hostAccessCurrent() ? parentDocument : parentDocument.createDocumentFragment();
        var result = parentJQuery(selector, context);
        if (typeof selector === 'string' && /^\s*</.test(selector))
          originalParent.cardHostNoteMade(token, result.get());
        Object.setPrototypeOf(result, customJQuery.fn);
        return result;
      };
      Object.setPrototypeOf(customJQuery, parentJQuery);
      customJQuery.fn = customJQuery.prototype = Object.create(parentJQuery.fn);
      customJQuery.fn.constructor = customJQuery;
      // jQuery looks a target named by a selector up in the document it was loaded with: a panel's
      // `.appendTo('head')` would stay in the script's own frame.
      ['appendTo', 'prependTo', 'insertBefore', 'insertAfter', 'replaceAll'].forEach(function (name) {
        customJQuery.fn[name] = function (target) {
          return parentJQuery.fn[name].call(this, typeof target === 'string' ? customJQuery(target) : target);
        };
      });
    }
    function restoreParent() {
      writes.forEach(function (state, prop) {
        try {
          if (state.exists) originalParent[prop] = state.value;
          else delete originalParent[prop];
        } catch {
          // Parent property locked: nothing to restore.
        }
      });
      writes.clear();
      try {
        originalParent.cardFrontendReleaseHostNodes(token);
      } catch {
        // Best-effort teardown: the target may already be closed.
      }
    }
    return function installCleanupProtector() {
      if (typeof Proxy !== 'function') return;
      originalParent = hostWindow;
      writes = new Map();
      parentDocument = originalParent.document;
      parentDocumentProxy = null;
      parentProxy = null;
      parentJQuery = originalParent.$ && originalParent.$.fn && originalParent.$.fn.jquery ? originalParent.$ : null;
      customJQuery = null;
      originalParent.cardFrontendWatchHostNodes(window);
      createDocumentProxy();
      createParentProxy();
      watchFrameElement();
      installJQuery(parentJQuery);
      window.__yeyuCleanupDependenciesReady = function () {
        installJQuery(window.jQuery || window.$);
        // As in TavernHelper, a script's own $ works on the chat page; a message frontend's stays in its frame.
        if (sillyTavernEnabled && customJQuery) window.$ = window.jQuery = customJQuery;
      };
      cleanupParentWrites = restoreParent;
      window.__yeyuPublished = function (name) {
        return writes.has(name);
      };
      publishParentRuntime = function (name, value) {
        rememberParentWrite(originalParent, name);
        originalParent[name] = value;
      };
      keepCleanupLast();
      if (sillyTavernEnabled)
        try {
          parentProxy.__ACU_USERSCRIPT_BRIDGE__ = {
            extension_settings: extensionSettings,
            saveSettings: saveSettings,
            saveSettingsDebounced: saveSettingsDebounced,
          };
        } catch {
          // Parent object locked: the bridge is simply unavailable.
        }
    };
  })();
  // The error carries the frames where it was raised, which name the failing script even when the
  // reporting turn no longer has an owner of its own; the host needs that id to fail one script
  // instead of the whole library.
  function reportError(error) {
    var stack = '';
    try {
      stack = String((error && error.stack) || '');
    } catch {
      // Exotic error whose stack getter throws: report it without a stack.
    }
    var row = scriptUrlOwner(stack) || activeScript,
      owner = row && row.name ? '脚本库「' + row.name + '」：' : '';
    post('error', {
      message: owner + String((error && error.message) || error || '卡片前端运行出错'),
      scriptId: row ? String(row.id || '') : '',
      scriptName: row ? String(row.name || '') : '',
    });
  }
  window.__yeyuDependencyError = function (url) {
    reportError(new Error('依赖加载失败：' + String(url || '未知地址')));
  };
  // ---- direct host delivery ----
  // One handler per message type the host delivers; each receives the payload, {} when absent.
  var hostDeliveries = {
    __proto__: null,
    shutdown: function () {
      var result = stopRuntimeMedia();
      libraryStopped = true;
      if (libraryRetryFrame) libraryRetryFrame.remove();
      scriptUrls.splice(0).forEach(function (row) {
        try {
          URL.revokeObjectURL(row.url);
        } catch {
          // Already revoked; nothing left to release.
        }
      });
      try {
        window.dispatchEvent(new PageTransitionEvent('pagehide'));
      } catch {
        try {
          window.dispatchEvent(new Event('pagehide'));
        } catch {
          // Courtesy event: a card handler failure must not break the host.
        }
      }
      post('shutdownComplete', result);
    },
    normalLayout: function (payload) {
      normalViewportHeight = Math.max(1, Math.floor(Number(payload.viewportHeight) || 1));
      syncViewportHeight();
    },
    fullscreenLayout: function (payload) {
      if (hostFullscreen !== (payload.active === true)) listenHostFullscreenTouch(!hostFullscreen);
      hostFullscreen = payload.active === true;
      hostFullscreenMode = hostFullscreen ? String(payload.mode || '') : '';
      hostFullscreenZoom = hostFullscreen ? Math.min(4, Math.max(1, Number(payload.zoom) || 1)) : 1;
      hostFullscreenScale = hostFullscreen ? Math.max(0.0001, Number(payload.scale) || 1) : 1;
      hostFullscreenLogicalHeight = hostFullscreen ? Math.max(1, Number(payload.logicalViewportHeight) || 0) : 0;
      if (document.documentElement) {
        if (hostFullscreen) document.documentElement.setAttribute('data-yeyu-host-fullscreen', '');
        else document.documentElement.removeAttribute('data-yeyu-host-fullscreen');
      }
      if (!hostFullscreen) {
        reportedFullscreenWidth = -1;
        reportedFullscreenHeight = -1;
        hostFullscreenTouchFinish();
      }
      setHostFullscreenState(hostFullscreen);
      setHostFrameScrollMode(hostFullscreen);
      syncViewportHeight();
    },
    fullscreenViewport: function (payload) {
      var viewportRoot = document.scrollingElement || document.documentElement;
      if (viewportRoot) viewportRoot.scrollTop = Math.max(0, Number(payload.top) || 0);
      scheduleMeasure();
    },
    context: function (payload) {
      if (payload.preserveChat !== true) {
        config.messageId = Math.max(0, Math.floor(Number(payload.messageId) || 0));
        config.lastMessageId = Math.max(0, Math.floor(Number(payload.lastMessageId) || 0));
      }
      if (sillyTavernEnabled && payload.preserveChat !== true) {
        receiveSillyTavernChat(payload);
      }
      flushGlobalInitializationWaiters();
    },
    retryDownloads: function (payload) {
      if (sillyTavernEnabled)
        retryLibraryDownloads(payload).catch(function (error) {
          post('libraryRetried', { failures: [] });
          reportError(error);
        });
    },
    sillyTavernEvent: function (payload) {
      if (!sillyTavernEnabled) return;
      var eventArgs = Array.isArray(payload.args) ? payload.args : [],
        eventId = String(payload.eventId || '');
      Promise.resolve(eventDispatch(String(payload.name || ''), eventArgs)).then(
        function () {
          if (eventId) post('sillyTavernEventResult', { eventId: eventId, chat: storedSillyTavernChat() });
        },
        function (error) {
          reportError(error);
          if (eventId) post('sillyTavernEventResult', { eventId: eventId, chat: storedSillyTavernChat() });
        }
      );
    },
  };
  window.__yeyuHostDeliver = function (type, incoming) {
    var payload = incoming || {};
    var deliver = typeof type === 'string' && hostDeliveries[type];
    if (deliver) deliver(payload);
  };
  function runtimeError(event) {
    var detail = event && (event.error || event.message);
    if (hostWindow.cardFrontendIgnoresRuntimeError(detail)) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      return;
    }
    reportError(detail);
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
  }
  function runtimeRejection(event) {
    reportError(event && event.reason);
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
  }
  window.addEventListener('error', runtimeError);
  window.addEventListener('unhandledrejection', runtimeRejection);
  // ---- injected surface ----
  var vendor = hostWindow.YeyuMvuVendor;
  function installToolGlobals() {
    if (!vendor || !vendor.z || !vendor._ || typeof vendor.parseYaml !== 'function')
      throw new Error('卡片前端本地工具组件未加载');
    var zodNamespace = Object.assign({}, vendor.z, { z: vendor.z });
    window.z = zodNamespace;
    window._ = vendor._;
    window.YAML = {
      parse: vendor.parseYaml,
      stringify: vendor.stringifyYaml,
      parseDocument: function (value) {
        var parsed = vendor.parseYaml(String(value == null ? '' : value));
        return {
          toJS: function () {
            return parsed;
          },
        };
      },
    };
  }
  installToolGlobals();
  var EjsTemplate = hostWindow.EjsTemplate;
  if (!EjsTemplate) throw new Error('EjsTemplate 宿主运行时未加载');
  window.EjsTemplate = EjsTemplate;
  function promptTemplateSettingsSnapshot() {
    return EjsTemplate.getFeatures();
  }
  var promptTemplateSettingsView =
    typeof Proxy === 'function'
      ? new Proxy(
          {},
          {
            get: function (_, prop) {
              if (prop === 'toJSON') return promptTemplateSettingsSnapshot;
              return promptTemplateSettingsSnapshot()[prop];
            },
            set: function (_, prop, value) {
              var update = {};
              update[prop] = value;
              EjsTemplate.setFeatures(update);
              return true;
            },
            has: function (_, prop) {
              return prop in promptTemplateSettingsSnapshot();
            },
            ownKeys: function () {
              return Reflect.ownKeys(promptTemplateSettingsSnapshot());
            },
            getOwnPropertyDescriptor: function (_, prop) {
              var snapshot = promptTemplateSettingsSnapshot();
              return prop in snapshot
                ? { configurable: true, enumerable: true, value: snapshot[prop], writable: true }
                : undefined;
            },
          }
        )
      : promptTemplateSettingsSnapshot();
  if (sillyTavernEnabled)
    Object.defineProperty(extensionSettings, 'EjsTemplate', {
      configurable: true,
      enumerable: false,
      get: function () {
        return promptTemplateSettingsView;
      },
    });
  function getIframeName() {
    try {
      var row = scriptContext();
      return 'TH-script--' + String(row.name || '') + '--' + String(row.id || '');
    } catch {
      // Outside a script context: use the default name below.
    }
    var frame = window.frameElement,
      cached = window.__TH_IFRAME_ID || window.name;
    if (frame && frame.id) {
      window.__TH_IFRAME_ID = frame.id;
      if (!window.name) window.name = frame.id;
      return frame.id;
    }
    if (cached) {
      if (!window.name) window.name = cached;
      return cached;
    }
    throw new TypeError('frameElement is null while resolving iframe id');
  }
  function getMessageId(iframeName) {
    var match = String(iframeName || '').match(/^TH-message--(\d+)--\d+(_\d+)?$/);
    if (!match)
      throw new Error(
        '获取 ' + String(iframeName || '') + ' 所在楼层 id 时出错: 不要对全局脚本 iframe 调用 getMessageId!'
      );
    return parseInt(match[1], 10);
  }
  function getScriptId() {
    return scriptId();
  }
  function getCurrentMessageId() {
    if (!liveContext) return hostWindow.cardFrontendDirectConfig(token, window).messageId;
    return getMessageId(getIframeName());
  }
  function getLastMessageId() {
    return hostWindow.cardFrontendDirectConfig(token, window).lastMessageId;
  }
  function reloadIframe() {
    window.location.reload();
  }
  function errorCatched(fn) {
    if (typeof fn !== 'function') throw new Error('errorCatched 需要函数');
    return function () {
      var args = arguments;
      try {
        var result = fn.apply(this, args);
        return result && typeof result.then === 'function'
          ? result.catch(function (error) {
              toastr.error(
                '<pre style="white-space: pre-wrap">' +
                  String((error && error.stack) || (error && error.message) || error) +
                  '</pre>',
                String((error && error.name) || 'Error'),
                { escapeHtml: false }
              );
              throw error;
            })
          : result;
      } catch (error) {
        toastr.error(
          '<pre style="white-space: pre-wrap">' +
            String((error && error.stack) || (error && error.message) || error) +
            '</pre>',
          String((error && error.name) || 'Error'),
          { escapeHtml: false }
        );
        throw error;
      }
    };
  }
  function macroVariable(type, path, context) {
    var option = { type: type };
    if (type === 'message')
      option.message_id = context && context.message_id != null ? context.message_id : config.messageId;
    var value = vendor._.get(getVariables(option), vendor._.unescape(String(path || '')), null);
    return value;
  }
  function applyBuiltinMacroLikes(text, context) {
    return String(text).replace(
      /\{\{get_(message|chat|character|preset|global)_variable::(.*?)\}\}/gi,
      function (_, type, path) {
        var value = macroVariable(type, path, context);
        return typeof value === 'string' ? value : JSON.stringify(value);
      }
    );
  }
  function registerMacroLike(regex, replace) {
    var isRegex = regex instanceof RegExp || Object.prototype.toString.call(regex) === '[object RegExp]';
    if (!isRegex || typeof replace !== 'function') throw new Error('registerMacroLike 需要 RegExp 和替换函数');
    requestSync('registerMacroLike', { regex: regex, replace: replace });
    return {
      unregister: function () {
        unregisterMacroLike(regex);
      },
    };
  }
  function unregisterMacroLike(regex) {
    return requestSync('unregisterMacroLike', { regex: regex }) === true;
  }
  function substitudeMacros(value) {
    var context = { message_id: config.messageId },
      text = String(
        requestSync('substitudeMacros', { value: String(value == null ? '' : value), messageId: config.messageId })
      );
    text = applyBuiltinMacroLikes(text, context);
    return String(requestSync('applyMacroLikes', { value: text, context: context }));
  }
  function initializeGlobal(name, value) {
    name = String(name || '');
    if (!name) throw new Error('全局名称不能为空');
    // Write through the same cleanup protector as a script assigning parent.X. Otherwise the next
    // chat can satisfy a fresh waiter with the previous chat's object before its own scripts arrive.
    vendor._.set(window.parent, name, value);
    if (name !== 'Mvu' || mvuGlobalInitialized()) exposeInitializedGlobal(name);
    eventEmit('global_' + name + '_initialized');
  }
  function mvuGlobalInitialized() {
    try {
      return requestSync('isMvuDataReady', null) === true;
    } catch {
      return false;
    }
  }
  // A frontend that asked for this reads what it needs from now on.
  function hostGlobalReady(name) {
    if (!vendor._.has(hostWindow, name)) return false;
    // While the library is between two chats its objects still work for the one before.
    return name === 'Mvu' ? mvuGlobalInitialized() : hostWindow.cardScriptLibraryInChat();
  }
  function exposeInitializedGlobal(name) {
    if (!vendor._.has(hostWindow, name)) return false;
    hostWindow.cardFrontendNoteRead(token);
    Object.defineProperty(window, name, {
      get: function () {
        return vendor._.get(hostWindow, name);
      },
      set: function () {},
      configurable: true,
    });
    if (libraryRetryFrame) shareLibraryGlobal(libraryRetryFrame.contentWindow, name);
    return true;
  }
  // Some scripts assign a parent property without sending an event. A single foreground poll per
  // frame covers those too; events and context changes can still settle a wait immediately.
  function syncGlobalWaitPoll() {
    var page = hostWindow.document,
      needed = globalInitializationWaiters.length && !page.hidden && page.visibilityState !== 'hidden';
    if (globalInitializationWaiters.length) page.addEventListener('visibilitychange', syncGlobalWaitPoll);
    else page.removeEventListener('visibilitychange', syncGlobalWaitPoll);
    if (needed && !globalWaitPoll) globalWaitPoll = nativeSetInterval(flushGlobalInitializationWaiters, 50);
    if (!needed && globalWaitPoll) {
      nativeClearInterval(globalWaitPoll);
      globalWaitPoll = 0;
    }
  }
  function flushGlobalInitializationWaiters() {
    globalInitializationWaiters.slice().forEach(function (row) {
      if (hostGlobalReady(row.name)) row.finish();
    });
  }
  function waitGlobalInitialized(name, options) {
    name = String(name || '');
    options = options || {};
    var signal = options.signal,
      timeoutMs = options.timeoutMs == null ? NaN : Number(options.timeoutMs);
    if (signal && signal.aborted) {
      var aborted = new Error('等待 ' + name + ' 初始化已停止');
      aborted.name = 'AbortError';
      return Promise.reject(aborted);
    }
    if (hostGlobalReady(name)) {
      exposeInitializedGlobal(name);
      return Promise.resolve();
    }
    return new Promise(function (resolve, reject) {
      var row = {
        name: name,
        owner: currentScriptOwner(),
        done: false,
        timeoutTimer: null,
        // How long it takes cannot be told.
        ended: beginWork({ due: Infinity }),
        close: function (error) {
          if (row.done) return;
          row.done = true;
          globalInitializationWaiters = globalInitializationWaiters.filter(function (item) {
            return item !== row;
          });
          nativeClearTimeout(row.timeoutTimer);
          row.ended();
          syncGlobalWaitPoll();
          window.removeEventListener('pagehide', onPageHide);
          if (signal) signal.removeEventListener('abort', onAbort);
          if (error) reject(error);
          else {
            exposeInitializedGlobal(name);
            resolve();
          }
        },
        finish: function () {
          row.close(null);
        },
      };
      function onAbort() {
        var error = new Error('等待 ' + name + ' 初始化已停止');
        error.name = 'AbortError';
        row.close(error);
      }
      function onPageHide() {
        onAbort();
      }
      window.addEventListener('pagehide', onPageHide, { once: true });
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      if (Number.isFinite(timeoutMs) && timeoutMs >= 0)
        row.timeoutTimer = nativeSetTimeout(function () {
          var error = new Error('等待 ' + name + ' 初始化超时（' + timeoutMs + 'ms）');
          error.name = 'TimeoutError';
          row.close(error);
        }, timeoutMs);
      globalInitializationWaiters.push(row);
      syncGlobalWaitPoll();
      if (libraryRowRun) libraryRowNoteWait(libraryRowRun);
      flushGlobalInitializationWaiters();
    });
  }
  function getTavernVersion() {
    return '1.20.1';
  }
  function getTavernHelperVersion() {
    return '4.13.2';
  }
  function getFrontendVersion() {
    return '4.13.2';
  }
  function updateFrontendVersion() {
    throw new Error('酒馆助手由夜欲内置，不提供在线更新接口');
  }
  function updateTavernHelper() {
    throw new Error('酒馆助手由夜欲内置，不提供在线更新接口');
  }
  function playAudio(type, audio) {
    requestSync('playAudio', { values: [type, clone(audio)] });
  }
  function pauseAudio(type) {
    requestSync('pauseAudio', { values: [type] });
  }
  function getAudioList(type) {
    return clone(requestSync('getAudioList', { values: [type] }));
  }
  function replaceAudioList(type, list) {
    requestSync('replaceAudioList', { values: [type, clone(Array.isArray(list) ? list : [])] });
  }
  function appendAudioList(type, list) {
    requestSync('appendAudioList', { values: [type, clone(Array.isArray(list) ? list : [])] });
  }
  function getAudioSettings(type) {
    return clone(requestSync('getAudioSettings', { values: [type] }));
  }
  function setAudioSettings(type, settings) {
    requestSync('setAudioSettings', { values: [type, clone(settings || {})] });
  }
  function getCurrentAudio(type) {
    return clone(requestSync('getCurrentAudio', { values: [type] }));
  }
  function audioEnable() {
    return '';
  }
  function audioPlay(args) {
    args = args || {};
    var type = String(args.type || '').toLowerCase();
    if (type !== 'bgm' && type !== 'ambient') return '';
    requestSync('setAudioPlaying', { values: [type, Boolean(args.play == null ? 'true' : args.play)] });
    return '';
  }
  function audioMode(args) {
    args = args || {};
    var mapped = { single: 'repeat_one', repeat: 'repeat_all', random: 'shuffle', stop: 'play_one_and_stop' }[
        String(args.mode || '').toLowerCase()
      ],
      type = String(args.type || '').toLowerCase();
    if (!mapped || (type !== 'bgm' && type !== 'ambient')) return '';
    setAudioSettings(type, { mode: mapped });
    return '';
  }
  function audioSelect(args, url) {
    args = args || {};
    var type = String(args.type || '').toLowerCase(),
      source = String(url || '');
    if (!source || (type !== 'bgm' && type !== 'ambient')) return '';
    playAudio(type, { url: source });
    return '';
  }
  function audioImport(args, url) {
    args = args || {};
    var type = String(args.type || '').toLowerCase(),
      sources = Array.from(
        new Set(
          String(url || '')
            .split(',')
            .map(function (row) {
              return row.trim();
            })
            .filter(Boolean)
        )
      ),
      rows = type === 'bgm' || type === 'ambient' ? getAudioList(type) : [];
    if (!sources.length || (type !== 'bgm' && type !== 'ambient')) return '';
    var known = new Set(
        rows.map(function (row) {
          return row.url;
        })
      ),
      added = sources
        .filter(function (row) {
          return !known.has(row);
        })
        .map(function (row) {
          return { url: row };
        });
    if (!added.length) return '';
    appendAudioList(type, added);
    if (Boolean(args.play == null ? 'true' : args.play)) playAudio(type, added[0]);
    return '';
  }
  function getChatMessages(range, option) {
    return clone(
      requestSync('getChatMessages', {
        range: range === undefined ? getCurrentMessageId() : range,
        option: option || null,
      })
    );
  }
  function setChatMessage(message, messageId, option) {
    return request('setChatMessage', { message: clone(message), messageId: messageId, option: option || null });
  }
  function setChatMessages(updates, option) {
    return request('setChatMessages', {
      updates: Array.isArray(updates) ? clone(updates) : [],
      option: option || null,
    });
  }
  function createChatMessages(messages, option) {
    return request('createChatMessages', {
      messages: Array.isArray(messages) ? clone(messages) : [],
      option: option || null,
    });
  }
  function deleteChatMessages(messageIds, option) {
    return request('deleteChatMessages', {
      messageIds: Array.isArray(messageIds) ? clone(messageIds) : [],
      option: option || null,
    });
  }
  function rotateChatMessages(begin, middle, end, option) {
    return request('rotateChatMessages', { begin: begin, middle: middle, end: end, option: option || null });
  }
  function triggerSlash(command) {
    return request('triggerSlash', {
      command: String(command == null ? '' : command),
      eventSource: currentEventSource(),
    });
  }
  var triggerSlashWithResult = triggerSlash;
  function generate(config) {
    return request('generate', { config: config && typeof config === 'object' ? config : {} });
  }
  function generateRaw(config) {
    return request('generateRaw', { config: config && typeof config === 'object' ? config : {} });
  }
  function stopGenerationById(generationId) {
    return requestSync('stopGenerationById', { generationId: String(generationId || '') }) === true;
  }
  function stopAllGeneration() {
    return requestSync('stopAllGeneration', null) === true;
  }
  function getModelList(config) {
    return request('getModelList', { config: config && typeof config === 'object' ? config : {} });
  }
  function getProxyPresetNames() {
    return clone(requestSync('getProxyPresetNames', null));
  }
  var builtin_prompt_default_order = [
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
  function hostPresetCall(name, args) {
    var fn = hostWindow && hostWindow[name];
    if (typeof fn !== 'function') throw new Error('夜欲预设接口未加载：' + name);
    return fn.apply(hostWindow, args || []);
  }
  function isPresetNormalPrompt(prompt) {
    return hostPresetCall('isPresetNormalPrompt', [prompt]);
  }
  function isPresetSystemPrompt(prompt) {
    return hostPresetCall('isPresetSystemPrompt', [prompt]);
  }
  function isPresetPlaceholderPrompt(prompt) {
    return hostPresetCall('isPresetPlaceholderPrompt', [prompt]);
  }
  var default_preset = clone(hostWindow.default_preset);
  function getPresetNames() {
    return clone(hostPresetCall('getPresetNames'));
  }
  function getLoadedPresetName() {
    return hostPresetCall('getLoadedPresetName');
  }
  function loadPreset(name) {
    return hostPresetCall('loadPreset', [name]);
  }
  function createPreset(name, preset) {
    return hostPresetCall('createPreset', [name, preset]);
  }
  function createOrReplacePreset(name, preset, options) {
    return hostPresetCall('createOrReplacePreset', [name, preset, options]);
  }
  function deletePreset(name) {
    return hostPresetCall('deletePreset', [name]);
  }
  function renamePreset(oldName, newName) {
    return hostPresetCall('renamePreset', [oldName, newName]);
  }
  function getPreset(name) {
    return clone(hostPresetCall('getPreset', [name]));
  }
  function replacePreset(name, preset, options) {
    return hostPresetCall('replacePreset', [name, preset, options]);
  }
  function updatePresetWith(name, updater, options) {
    return hostPresetCall('updatePresetWith', [name, updater, options]);
  }
  function setPreset(name, preset, options) {
    return hostPresetCall('setPreset', [name, preset, options]);
  }
  function saveSettings() {
    return request('saveSettings', { extensionSettings: clone(extensionSettings) });
  }
  function saveSettingsDebounced() {
    if (!post('settings', { extensionSettings: clone(extensionSettings) }))
      throw new Error('卡片运行实例所属的角色或对话已经切换');
  }
  function getWorldbook(name) {
    return request('getWorldbook', { name: String(name == null ? '' : name) });
  }
  function loadWorldInfo(name) {
    return request('loadWorldInfo', { name: String(name == null ? '' : name) });
  }
  function getLorebooks() {
    return clone(requestSync('getLorebooks', null));
  }
  function getLorebookEntries(name, option) {
    return request('getLorebookEntries', { name: String(name == null ? '' : name), option: option || null });
  }
  function getCharLorebooks(option) {
    option = option || {};
    return clone(requestSync('getCharLorebooks', { name: option.name || 'current' }));
  }
  function getCurrentCharPrimaryLorebook() {
    return requestSync('getCurrentCharPrimaryLorebook', null);
  }
  function getLorebookSettings() {
    return clone(requestSync('getLorebookSettings', null));
  }
  function setLorebookSettings(value) {
    requestSync('setLorebookSettings', { value: clone(value || {}) });
  }
  function replaceLorebookEntries(name, entries) {
    return request('replaceLorebookEntries', {
      name: String(name || ''),
      entries: Array.isArray(entries) ? clone(entries) : [],
    });
  }
  function updateLorebookEntriesWith(name, updater) {
    if (typeof updater !== 'function') throw new Error('updateLorebookEntriesWith 需要 updater');
    return getLorebookEntries(name).then(function (rows) {
      return Promise.resolve(updater(rows)).then(function (entries) {
        return request('updateLorebookEntriesWith', {
          name: String(name || ''),
          entries: Array.isArray(entries) ? clone(entries) : [],
        });
      });
    });
  }
  function createLorebookEntries(name, entries) {
    return request('createLorebookEntries', {
      name: String(name == null ? '' : name),
      entries: Array.isArray(entries) ? clone(entries) : [],
    });
  }
  function setLorebookEntries(name, entries) {
    return request('setLorebookEntries', {
      name: String(name == null ? '' : name),
      entries: Array.isArray(entries) ? clone(entries) : [],
    });
  }
  function deleteLorebookEntries(name, uids) {
    return request('deleteLorebookEntries', {
      name: String(name == null ? '' : name),
      uids: Array.isArray(uids) ? clone(uids) : [],
    });
  }
  function createLorebookEntry(name, entry) {
    return createLorebookEntries(name, [entry || {}]).then(function (result) {
      return result.new_uids[0];
    });
  }
  function deleteLorebookEntry(name, uid) {
    return deleteLorebookEntries(name, [uid]).then(function (result) {
      return result.delete_occurred === true;
    });
  }
  function createLorebook(name) {
    return request('createLorebook', { name: String(name || '') });
  }
  function deleteLorebook(name) {
    return request('deleteLorebook', { name: String(name || '') });
  }
  function setCurrentCharLorebooks(value) {
    return request('setCurrentCharLorebooks', { value: clone(value || {}) });
  }
  function getChatLorebook() {
    return requestSync('getChatLorebook', null);
  }
  function setChatLorebook(name) {
    return request('setChatLorebook', { name: name == null ? null : String(name) });
  }
  function getOrCreateChatLorebook(name) {
    return request('getOrCreateChatLorebook', { name: name == null ? null : String(name) });
  }
  function getWorldbookNames() {
    return clone(requestSync('getWorldbookNames', null));
  }
  function getGlobalWorldbookNames() {
    return clone(requestSync('getGlobalWorldbookNames', null));
  }
  function rebindGlobalWorldbooks(names) {
    return request('rebindGlobalWorldbooks', { names: Array.isArray(names) ? clone(names) : [] });
  }
  function getCharWorldbookNames(name) {
    return clone(requestSync('getCharWorldbookNames', { name: String(name || 'current') }));
  }
  function rebindCharWorldbooks(name, value) {
    if (String(name || 'current') !== 'current') throw new Error('只允许重绑当前角色世界书');
    return request('rebindCharWorldbooks', { name: 'current', value: clone(value || {}) });
  }
  function getChatWorldbookName(name) {
    if (String(name || 'current') !== 'current') throw new Error('只允许读取当前聊天世界书');
    return requestSync('getChatWorldbookName', null);
  }
  function rebindChatWorldbook(name, worldbook) {
    if (String(name || 'current') !== 'current') throw new Error('只允许重绑当前聊天世界书');
    return request('rebindChatWorldbook', { name: worldbook == null ? null : String(worldbook) });
  }
  function getOrCreateChatWorldbook(name, worldbook) {
    if (String(name || 'current') !== 'current') throw new Error('只允许操作当前聊天世界书');
    return request('getOrCreateChatWorldbook', { name: worldbook == null ? null : String(worldbook) });
  }
  function createWorldbook(name, entries) {
    return request('createWorldbook', {
      name: String(name || ''),
      entries: Array.isArray(entries) ? clone(entries) : [],
    });
  }
  function createOrReplaceWorldbook(name, entries, option) {
    return request('createOrReplaceWorldbook', {
      name: String(name || ''),
      entries: Array.isArray(entries) ? clone(entries) : [],
      option: clone(option || {}),
    });
  }
  function deleteWorldbook(name) {
    return request('deleteWorldbook', { name: String(name || '') });
  }
  function replaceWorldbook(name, entries, option) {
    return request('replaceWorldbook', {
      name: String(name || ''),
      entries: Array.isArray(entries) ? clone(entries) : [],
      option: clone(option || {}),
    });
  }
  function updateWorldbookWith(name, updater, option) {
    if (typeof updater !== 'function') throw new Error('updateWorldbookWith 需要 updater');
    return getWorldbook(name).then(function (rows) {
      return Promise.resolve(updater(rows)).then(function (entries) {
        return request('updateWorldbookWith', {
          name: String(name || ''),
          entries: Array.isArray(entries) ? clone(entries) : [],
          option: clone(option || {}),
        });
      });
    });
  }
  function createWorldbookEntries(name, entries, option) {
    var start = 0;
    return updateWorldbookWith(
      name,
      function (rows) {
        start = rows.length;
        return rows.concat(Array.isArray(entries) ? entries : []);
      },
      option
    ).then(function (rows) {
      return { worldbook: rows, new_entries: rows.slice(start) };
    });
  }
  function deleteWorldbookEntries(name, predicate, option) {
    if (typeof predicate !== 'function') throw new Error('deleteWorldbookEntries 需要 predicate');
    var deleted = [];
    return updateWorldbookWith(
      name,
      function (rows) {
        return rows.filter(function (row) {
          if (predicate(row)) {
            deleted.push(clone(row));
            return false;
          }
          return true;
        });
      },
      option
    ).then(function (rows) {
      return { worldbook: rows, deleted_entries: deleted };
    });
  }
  var Mvu = {
    events: {
      VARIABLE_INITIALIZED: 'mag_variable_initialized',
      VARIABLE_UPDATE_STARTED: 'mag_variable_update_started',
      COMMAND_PARSED: 'mag_command_parsed',
      VARIABLE_UPDATE_ENDED: 'mag_variable_update_ended',
      BEFORE_MESSAGE_UPDATE: 'mag_before_message_update',
      SINGLE_VARIABLE_UPDATED: 'mag_variable_updated',
    },
    getMvuData: function (option) {
      return getVariables(option);
    },
    replaceMvuData: function (data, option) {
      return replaceVariables(data, option);
    },
    getMvuVariable: function (data, path, option) {
      var source = Mvu.getRecordFromMvuData(data, (option && option.category) || 'stat'),
        value = vendor._.get(source, path, option && option.default_value);
      return Array.isArray(value) && value.length === 2 && typeof value[1] === 'string' ? value[0] : value;
    },
    getRecordFromMvuData: function (data, category) {
      return data && data[{ stat: 'stat_data', display: 'display_data', delta: 'delta_data' }[category]];
    },
    getCurrentMvuData: function () {
      return getVariables({ type: 'message', message_id: getCurrentMessageId() });
    },
    replaceCurrentMvuData: async function (data) {
      return replaceVariables(data, { type: 'message', message_id: getCurrentMessageId() });
    },
  };
  ['parseMessage', 'setMvuVariable', 'reloadInitVar'].forEach(function (name) {
    Mvu[name] = function () {
      return request('mvuCall', { name: name, args: Array.from(arguments) });
    };
  });
  var TavernHelper = {
    getVariables: getVariables,
    getAllVariables: getAllVariables,
    replaceVariables: replaceVariables,
    insertOrAssignVariables: insertOrAssignVariables,
    insertVariables: insertVariables,
    deleteVariable: deleteVariable,
    updateVariablesWith: updateVariablesWith,
    registerVariableSchema: registerVariableSchema,
    getChatMessages: getChatMessages,
    setChatMessages: setChatMessages,
    setChatMessage: setChatMessage,
    createChatMessages: createChatMessages,
    deleteChatMessages: deleteChatMessages,
    rotateChatMessages: rotateChatMessages,
    getCurrentMessageId: getCurrentMessageId,
    getLastMessageId: getLastMessageId,
    eventOn: eventOn,
    eventOnce: eventOnce,
    eventMakeFirst: eventMakeFirst,
    eventMakeLast: eventMakeLast,
    eventOnButton: eventOnButton,
    eventEmit: eventEmit,
    eventEmitAndWait: eventEmitAndWait,
    eventRemoveListener: eventRemoveListener,
    eventClearEvent: eventClearEvent,
    eventClearListener: eventClearListener,
    eventClearAll: eventClearAll,
    triggerSlash: triggerSlash,
    triggerSlashWithResult: triggerSlashWithResult,
    generate: generate,
    generateRaw: generateRaw,
    stopGenerationById: stopGenerationById,
    stopAllGeneration: stopAllGeneration,
    getModelList: getModelList,
    getProxyPresetNames: getProxyPresetNames,
    builtin_prompt_default_order: builtin_prompt_default_order,
    playAudio: playAudio,
    pauseAudio: pauseAudio,
    getAudioList: getAudioList,
    replaceAudioList: replaceAudioList,
    appendAudioList: appendAudioList,
    getAudioSettings: getAudioSettings,
    setAudioSettings: setAudioSettings,
    getCurrentAudio: getCurrentAudio,
    audioEnable: audioEnable,
    audioPlay: audioPlay,
    audioSelect: audioSelect,
    audioImport: audioImport,
    audioMode: audioMode,
    initializeGlobal: initializeGlobal,
    waitGlobalInitialized: waitGlobalInitialized,
    registerMacroLike: registerMacroLike,
    unregisterMacroLike: unregisterMacroLike,
    reloadIframe: reloadIframe,
    substitudeMacros: substitudeMacros,
    errorCatched: errorCatched,
    getIframeName: getIframeName,
    getScriptId: getScriptId,
    getMessageId: getMessageId,
    getTavernVersion: getTavernVersion,
    getTavernHelperVersion: getTavernHelperVersion,
    getFrontendVersion: getFrontendVersion,
    updateFrontendVersion: updateFrontendVersion,
    updateTavernHelper: updateTavernHelper,
    getLorebookSettings: getLorebookSettings,
    setLorebookSettings: setLorebookSettings,
    getLorebooks: getLorebooks,
    createLorebook: createLorebook,
    deleteLorebook: deleteLorebook,
    getCharLorebooks: getCharLorebooks,
    setCurrentCharLorebooks: setCurrentCharLorebooks,
    getCurrentCharPrimaryLorebook: getCurrentCharPrimaryLorebook,
    getChatLorebook: getChatLorebook,
    setChatLorebook: setChatLorebook,
    getOrCreateChatLorebook: getOrCreateChatLorebook,
    getLorebookEntries: getLorebookEntries,
    replaceLorebookEntries: replaceLorebookEntries,
    updateLorebookEntriesWith: updateLorebookEntriesWith,
    createLorebookEntries: createLorebookEntries,
    createLorebookEntry: createLorebookEntry,
    setLorebookEntries: setLorebookEntries,
    deleteLorebookEntries: deleteLorebookEntries,
    deleteLorebookEntry: deleteLorebookEntry,
    getWorldbookNames: getWorldbookNames,
    getGlobalWorldbookNames: getGlobalWorldbookNames,
    rebindGlobalWorldbooks: rebindGlobalWorldbooks,
    getCharWorldbookNames: getCharWorldbookNames,
    rebindCharWorldbooks: rebindCharWorldbooks,
    getChatWorldbookName: getChatWorldbookName,
    rebindChatWorldbook: rebindChatWorldbook,
    getOrCreateChatWorldbook: getOrCreateChatWorldbook,
    createWorldbook: createWorldbook,
    createOrReplaceWorldbook: createOrReplaceWorldbook,
    deleteWorldbook: deleteWorldbook,
    getWorldbook: getWorldbook,
    replaceWorldbook: replaceWorldbook,
    updateWorldbookWith: updateWorldbookWith,
    createWorldbookEntries: createWorldbookEntries,
    deleteWorldbookEntries: deleteWorldbookEntries,
    getScriptTrees: getScriptTrees,
    replaceScriptTrees: replaceScriptTrees,
    updateScriptTreesWith: updateScriptTreesWith,
    getAllEnabledScriptButtons: getAllEnabledScriptButtons,
    formatAsTavernRegexedString: formatAsTavernRegexedString,
    isCharacterTavernRegexesEnabled: isCharacterTavernRegexesEnabled,
    getTavernRegexes: getTavernRegexes,
    replaceTavernRegexes: replaceTavernRegexes,
    updateTavernRegexesWith: updateTavernRegexesWith,
    isPresetNormalPrompt: isPresetNormalPrompt,
    isPresetSystemPrompt: isPresetSystemPrompt,
    isPresetPlaceholderPrompt: isPresetPlaceholderPrompt,
    default_preset: default_preset,
    getPresetNames: getPresetNames,
    getLoadedPresetName: getLoadedPresetName,
    loadPreset: loadPreset,
    createPreset: createPreset,
    createOrReplacePreset: createOrReplacePreset,
    deletePreset: deletePreset,
    renamePreset: renamePreset,
    getPreset: getPreset,
    replacePreset: replacePreset,
    updatePresetWith: updatePresetWith,
    setPreset: setPreset,
  };
  [
    'getCharacterNames',
    'getCharacterIds',
    'getCurrentCharacterName',
    'getCurrentCharacterId',
    'getCharData',
    'getCharAvatarPath',
    'getPersonaNames',
    'getPersonaIds',
    'getCurrentPersonaName',
    'getCurrentPersonaId',
    'getPersonaAvatarPath',
    'getPersona',
  ].forEach(function (name) {
    window[name] = TavernHelper[name] = function (target) {
      return requestSync(name, { name: target });
    };
  });
  ['getCharacter', 'getChatHistoryBrief'].forEach(function (name) {
    window[name] = TavernHelper[name] = function (target) {
      return request(name, { name: target });
    };
  });
  ['Character', 'Persona'].forEach(function (kind) {
    ['create', 'createOrReplace', 'replace'].forEach(function (op) {
      var name = op + kind;
      window[name] = TavernHelper[name] = function (target, value, option) {
        return request(name, { name: target, value: value, option: option });
      };
    });
    window['delete' + kind] = TavernHelper['delete' + kind] = function (target, option) {
      return request('delete' + kind, { name: target, option: option });
    };
    window['update' + kind + 'With'] = TavernHelper['update' + kind + 'With'] = function (target, updater, option) {
      return requestSync('update' + kind + 'With', { name: target, updater: updater, option: option });
    };
  });
  function RawCharacter(data) {
    this.character_data = data;
  }
  RawCharacter.find = function (option) {
    return TavernHelper.getCharData(option && option.name);
  };
  RawCharacter.findIndex = function (name) {
    var raw = RawCharacter.find({ name: name });
    return raw ? TavernHelper.getCharacterIds().indexOf(raw.avatar) : -1;
  };
  RawCharacter.getChatsFromFiles = function (rows, group) {
    return request('getChatHistoryDetail', { rows: rows, group: group });
  };
  RawCharacter.prototype.getCardData = function () {
    return this.character_data;
  };
  RawCharacter.prototype.getAvatarId = function () {
    return this.character_data.avatar || '';
  };
  RawCharacter.prototype.getRegexScripts = function () {
    return this.character_data.data?.extensions?.regex_scripts || [];
  };
  RawCharacter.prototype.getCharacterBook = function () {
    return this.character_data.data?.character_book || null;
  };
  RawCharacter.prototype.getWorldName = function () {
    return this.character_data.data?.extensions?.world || '';
  };
  window.RawCharacter = TavernHelper.RawCharacter = RawCharacter;
  window.getChatHistoryDetail = TavernHelper.getChatHistoryDetail = RawCharacter.getChatsFromFiles;
  window.formatAsDisplayedMessage = TavernHelper.formatAsDisplayedMessage = function (text, option) {
    return requestSync('formatAsDisplayedMessage', { text: String(text), option: option });
  };
  window.retrieveDisplayedMessage = TavernHelper.retrieveDisplayedMessage = function (id) {
    var nodes = requestSync('retrieveDisplayedMessage', { id: id });
    if (typeof window.jQuery !== 'function')
      throw new Error('retrieveDisplayedMessage 需要 jQuery；请先在当前脚本中加载 jQuery');
    return window.jQuery(nodes);
  };
  window.refreshOneMessage = TavernHelper.refreshOneMessage = function (id, element) {
    if (element && element.length === 0) return Promise.resolve();
    return request('refreshOneMessage', { id: id });
  };
  window.injectPrompts = TavernHelper.injectPrompts = function (prompts, option) {
    var ids = requestSync('injectPrompts', { prompts: prompts, option: option }),
      deleted = false;
    return {
      uninject: function () {
        if (deleted) return;
        requestSync('uninjectPrompts', { ids: ids });
        deleted = true;
      },
    };
  };
  window.uninjectPrompts = TavernHelper.uninjectPrompts = function (ids) {
    requestSync('uninjectPrompts', { ids: ids });
  };
  ['importRawCharacter', 'importRawPreset', 'importRawWorldbook', 'importRawTavernRegex'].forEach(function (name) {
    window[name] = TavernHelper[name] = function (fileName, content) {
      return (name === 'importRawTavernRegex' ? requestSync : request)(name, { name: fileName, content: content });
    };
  });
  window.getVariables = getVariables;
  window.getAllVariables = getAllVariables;
  window.replaceVariables = replaceVariables;
  window.deleteVariable = deleteVariable;
  window.insertOrAssignVariables = insertOrAssignVariables;
  window.insertVariables = insertVariables;
  window.updateVariablesWith = updateVariablesWith;
  window.registerVariableSchema = registerVariableSchema;
  window.getChatMessages = getChatMessages;
  window.setChatMessage = setChatMessage;
  window.setChatMessages = setChatMessages;
  window.createChatMessages = createChatMessages;
  window.deleteChatMessages = deleteChatMessages;
  window.rotateChatMessages = rotateChatMessages;
  window.getCurrentMessageId = getCurrentMessageId;
  window.getLastMessageId = getLastMessageId;
  window.triggerSlash = triggerSlash;
  window.triggerSlashWithResult = triggerSlashWithResult;
  window.generate = generate;
  window.generateRaw = generateRaw;
  window.stopGenerationById = stopGenerationById;
  window.stopAllGeneration = stopAllGeneration;
  window.getModelList = getModelList;
  window.getProxyPresetNames = getProxyPresetNames;
  window.builtin_prompt_default_order = builtin_prompt_default_order;
  window.getWorldbook = getWorldbook;
  window.getLorebooks = getLorebooks;
  window.getLorebookEntries = getLorebookEntries;
  window.isPresetNormalPrompt = isPresetNormalPrompt;
  window.isPresetSystemPrompt = isPresetSystemPrompt;
  window.isPresetPlaceholderPrompt = isPresetPlaceholderPrompt;
  window.default_preset = default_preset;
  window.getPresetNames = getPresetNames;
  window.getLoadedPresetName = getLoadedPresetName;
  window.loadPreset = loadPreset;
  window.createPreset = createPreset;
  window.createOrReplacePreset = createOrReplacePreset;
  window.deletePreset = deletePreset;
  window.renamePreset = renamePreset;
  window.getPreset = getPreset;
  window.replacePreset = replacePreset;
  window.updatePresetWith = updatePresetWith;
  window.setPreset = setPreset;
  window.getLorebookSettings = getLorebookSettings;
  window.setLorebookSettings = setLorebookSettings;
  window.getLorebooks = getLorebooks;
  window.createLorebook = createLorebook;
  window.deleteLorebook = deleteLorebook;
  window.getCharLorebooks = getCharLorebooks;
  window.setCurrentCharLorebooks = setCurrentCharLorebooks;
  window.getCurrentCharPrimaryLorebook = getCurrentCharPrimaryLorebook;
  window.getChatLorebook = getChatLorebook;
  window.setChatLorebook = setChatLorebook;
  window.getOrCreateChatLorebook = getOrCreateChatLorebook;
  window.getLorebookEntries = getLorebookEntries;
  window.replaceLorebookEntries = replaceLorebookEntries;
  window.updateLorebookEntriesWith = updateLorebookEntriesWith;
  window.createLorebookEntries = createLorebookEntries;
  window.createLorebookEntry = createLorebookEntry;
  window.setLorebookEntries = setLorebookEntries;
  window.deleteLorebookEntries = deleteLorebookEntries;
  window.deleteLorebookEntry = deleteLorebookEntry;
  window.getWorldbookNames = getWorldbookNames;
  window.getGlobalWorldbookNames = getGlobalWorldbookNames;
  window.rebindGlobalWorldbooks = rebindGlobalWorldbooks;
  window.getCharWorldbookNames = getCharWorldbookNames;
  window.rebindCharWorldbooks = rebindCharWorldbooks;
  window.getChatWorldbookName = getChatWorldbookName;
  window.rebindChatWorldbook = rebindChatWorldbook;
  window.getOrCreateChatWorldbook = getOrCreateChatWorldbook;
  window.createWorldbook = createWorldbook;
  window.createOrReplaceWorldbook = createOrReplaceWorldbook;
  window.deleteWorldbook = deleteWorldbook;
  window.getWorldbook = getWorldbook;
  window.replaceWorldbook = replaceWorldbook;
  window.updateWorldbookWith = updateWorldbookWith;
  window.createWorldbookEntries = createWorldbookEntries;
  window.deleteWorldbookEntries = deleteWorldbookEntries;
  window.eventOn = eventOn;
  window.eventOnce = eventOnce;
  window.eventMakeFirst = eventMakeFirst;
  window.eventMakeLast = eventMakeLast;
  window.eventOnButton = eventOnButton;
  window.eventEmit = eventEmit;
  window.eventEmitAndWait = eventEmitAndWait;
  window.eventRemoveListener = eventRemoveListener;
  window.eventClearEvent = eventClearEvent;
  window.eventClearListener = eventClearListener;
  window.eventClearAll = eventClearAll;
  window.playAudio = playAudio;
  window.pauseAudio = pauseAudio;
  window.getAudioList = getAudioList;
  window.replaceAudioList = replaceAudioList;
  window.appendAudioList = appendAudioList;
  window.getAudioSettings = getAudioSettings;
  window.setAudioSettings = setAudioSettings;
  window.getCurrentAudio = getCurrentAudio;
  window.audioEnable = audioEnable;
  window.audioPlay = audioPlay;
  window.audioSelect = audioSelect;
  window.audioImport = audioImport;
  window.audioMode = audioMode;
  window.initializeGlobal = initializeGlobal;
  window.waitGlobalInitialized = waitGlobalInitialized;
  window.registerMacroLike = registerMacroLike;
  window.unregisterMacroLike = unregisterMacroLike;
  window.reloadIframe = reloadIframe;
  window.substitudeMacros = substitudeMacros;
  window.errorCatched = errorCatched;
  window.getIframeName = getIframeName;
  window.getScriptId = getScriptId;
  window.getMessageId = getMessageId;
  window.getTavernVersion = getTavernVersion;
  window.getTavernHelperVersion = getTavernHelperVersion;
  window.getFrontendVersion = getFrontendVersion;
  window.updateFrontendVersion = updateFrontendVersion;
  window.updateTavernHelper = updateTavernHelper;
  window.tavern_events = tavern_events;
  window.iframe_events = iframe_events;
  window.toastr = toastr;
  window.Mvu = Mvu;
  // Without variables of its own a card has no Mvu until a script brings one, and its scripts may well look for it.
  if (sillyTavernEnabled)
    Object.defineProperty(window, 'Mvu', {
      configurable: true,
      enumerable: true,
      get: function () {
        return hostWindow.mvuRuntimeOwner(hostWindow.getChar()) ? Mvu : undefined;
      },
      set: function (value) {
        Object.defineProperty(window, 'Mvu', { configurable: true, enumerable: true, writable: true, value: value });
      },
    });
  window.TavernHelper = TavernHelper;
  if (sillyTavernEnabled) {
    window.extension_settings = extensionSettings;
    window.saveSettings = saveSettings;
    window.saveSettingsDebounced = saveSettingsDebounced;
  }
  function currentScriptHostArgs() {
    var row = scriptContext();
    return { scriptId: String(row.id || ''), scope: String(row.scope || '') };
  }
  function tavernStringHash(value) {
    var text = String(value),
      h1 = 0xdeadbeef,
      h2 = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 2654435761);
      h2 = Math.imul(h2 ^ code, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  function getButtonEvent(name) {
    return scriptId() + '_' + tavernStringHash(String(name == null ? '' : name));
  }
  function getScriptButtons() {
    return clone(requestSync('getScriptButtons', currentScriptHostArgs()));
  }
  function replaceScriptButtons(param1, param2) {
    var buttons = typeof param1 === 'string' ? param2 : param1,
      args = currentScriptHostArgs();
    args.buttons = Array.isArray(buttons) ? clone(buttons) : [];
    requestSync('replaceScriptButtons', args);
  }
  function updateScriptButtonsWith(updater) {
    if (typeof updater !== 'function') throw new Error('updateScriptButtonsWith 需要 updater');
    var args = currentScriptHostArgs(),
      result = updater(clone(requestSync('getScriptButtons', args))),
      commit = function (rows) {
        var payload = clone(args);
        payload.buttons = Array.isArray(rows) ? clone(rows) : [];
        requestSync('replaceScriptButtons', payload);
        return rows;
      };
    return result && typeof result.then === 'function' ? result.then(commit) : commit(result);
  }
  function appendInexistentScriptButtons(param1, param2) {
    var current = getScriptButtons(),
      incoming = Array.isArray(param1) ? param1 : param2;
    incoming = Array.isArray(incoming) ? incoming : [];
    incoming.forEach(function (row) {
      if (
        !current.some(function (item) {
          return String((item && item.name) || '') === String((row && row.name) || '');
        })
      )
        current.push(clone(row));
    });
    return replaceScriptButtons(current);
  }
  function getScriptName() {
    return String(scriptContext().name || '');
  }
  function getScriptInfo() {
    return String(requestSync('getScriptInfo', currentScriptHostArgs()) || '');
  }
  function getScriptWorldbookName() {
    return scriptContext().worldbook || null;
  }
  function replaceScriptInfo(value) {
    var args = currentScriptHostArgs();
    args.value = String(value || '');
    requestSync('replaceScriptInfo', args);
  }
  function getScriptTrees(option) {
    return clone(requestSync('getScriptTrees', { option: clone(option || {}) }));
  }
  function replaceScriptTrees(trees, option) {
    requestSync('replaceScriptTrees', { trees: Array.isArray(trees) ? clone(trees) : [], option: clone(option || {}) });
  }
  function updateScriptTreesWith(updater, option) {
    if (typeof updater !== 'function') throw new Error('updateScriptTreesWith 需要 updater');
    var current = getScriptTrees(option),
      result = updater(current);
    return result && typeof result.then === 'function'
      ? result.then(function (rows) {
          replaceScriptTrees(rows, option);
          return getScriptTrees(option);
        })
      : (replaceScriptTrees(result, option), getScriptTrees(option));
  }
  function getAllEnabledScriptButtons() {
    return clone(requestSync('getAllEnabledScriptButtons', null));
  }
  function getTavernRegexes(option) {
    return clone(requestSync('getTavernRegexes', { option: clone(option || {}) }));
  }
  function replaceTavernRegexes(regexes, option) {
    return request('replaceTavernRegexes', {
      regexes: Array.isArray(regexes) ? clone(regexes) : [],
      option: clone(option || {}),
    });
  }
  function updateTavernRegexesWith(updater, option) {
    if (typeof updater !== 'function') throw new Error('updateTavernRegexesWith 需要 updater');
    var current = getTavernRegexes(option);
    return Promise.resolve(updater(current)).then(function (rows) {
      return replaceTavernRegexes(rows, option).then(function () {
        return rows;
      });
    });
  }
  function isCharacterTavernRegexesEnabled() {
    return requestSync('isCharacterTavernRegexesEnabled', null) === true;
  }
  function formatAsTavernRegexedString(text, source, destination, option) {
    return requestSync('formatAsTavernRegexedString', {
      text: String(text || ''),
      source: source,
      destination: destination,
      option: clone(option || {}),
    });
  }
  function explicitUnsupported(name) {
    return function () {
      throw new Error('夜欲当前没有实现 ' + name);
    };
  }
  window.getScriptName = getScriptName;
  window.getScriptInfo = getScriptInfo;
  window.replaceScriptInfo = replaceScriptInfo;
  window.getScriptWorldbookName = getScriptWorldbookName;
  window.getButtonEvent = getButtonEvent;
  window.getScriptButtons = getScriptButtons;
  window.replaceScriptButtons = replaceScriptButtons;
  window.updateScriptButtonsWith = updateScriptButtonsWith;
  window.appendInexistentScriptButtons = appendInexistentScriptButtons;
  window.getScriptTrees = getScriptTrees;
  window.replaceScriptTrees = replaceScriptTrees;
  window.updateScriptTreesWith = updateScriptTreesWith;
  window.getAllEnabledScriptButtons = getAllEnabledScriptButtons;
  window.getTavernRegexes = getTavernRegexes;
  window.replaceTavernRegexes = replaceTavernRegexes;
  window.updateTavernRegexesWith = updateTavernRegexesWith;
  window.isCharacterTavernRegexesEnabled = isCharacterTavernRegexesEnabled;
  window.formatAsTavernRegexedString = formatAsTavernRegexedString;
  window.getCurrentLocale = function () {
    return String(navigator.language || 'zh-CN');
  };
  // Every script starts in this one frame, while TavernHelper gives each its own: a script held at a top level
  // await must not keep the others, which may provide what it waits for, from starting. A row yields its turn
  // when its module has settled, when it waits for a global, or once its body has run and stays pending for this
  // long. Downloading its static imports is not yielding, however slow.
  var LIBRARY_ROW_SETTLE_MS = 1500,
    libraryStopped = false,
    libraryPanelCss = sillyTavernEnabled ? (document.head.querySelector('style') || {}).textContent || '' : '',
    libraryDownloads = [],
    libraryRowRun = null;
  function libraryRowAwaitsGlobal(row) {
    return globalInitializationWaiters.some(function (waiter) {
      return waiter.owner === row;
    });
  }
  function libraryRowTurn(run) {
    return new Promise(function (resolve) {
      run.yieldTurn = resolve;
      run.finished.then(resolve);
      libraryRowNoteWait(run);
    });
  }
  // Checked a task later, so a wait that is answered at once does not count.
  function libraryRowNoteWait(run) {
    if (libraryRowAwaitsGlobal(run.row))
      nativeSetTimeout(function () {
        if (libraryRowAwaitsGlobal(run.row)) run.yieldTurn();
      }, 0);
  }
  // The first dependency executes only after the *whole* graph has linked, but before a remote
  // dependency can suspend at a top-level await. A slow network and a suspended body are different.
  var libraryRows = [];
  function libraryModule(source) {
    return URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  }
  function libraryRowLinked(index) {
    var row = libraryRows[index],
      run = row.run;
    if (row.detached) {
      // Don't wait for an un-awaited import to finish, but do wait for linking: the module
      // may itself subscribe to the opening event before its first await.
      run.timedOut = true;
      return run.yieldTurn();
    }
    nativeSetTimeout(function () {
      run.timedOut = !run.settled;
      run.yieldTurn();
    }, LIBRARY_ROW_SETTLE_MS);
  }
  function skipScriptComments(source) {
    var rest = source.trim();
    while (rest.startsWith('//') || rest.startsWith('/*')) {
      if (rest.startsWith('//')) rest = rest.replace(/^\/\/[^\r\n\u2028\u2029]*/, '').trim();
      else {
        var end = rest.indexOf('*/', 2);
        if (end < 0) break;
        rest = rest.slice(end + 2).trim();
      }
    }
    return rest;
  }
  function libraryRowImport(content, row) {
    var body = skipScriptComments(content),
      match = /^(await\s+)?import\s*\(\s*(['"`])(https?:\/\/[^'"`\r\n]+)\2\s*\)/.exec(body);
    if (!match) return content;
    var rest = skipScriptComments(body.slice(match[0].length));
    if (rest && !(rest.startsWith(';') && !skipScriptComments(rest.slice(1)))) return content;
    if (match[2] === '`' && /\\|\$\{/.test(match[3])) return content;
    row.detached = !match[1];
    return 'import ' + (match[2] === '`' ? JSON.stringify(match[3]) : match[2] + match[3] + match[2]) + ';';
  }
  // Scripts look on the chat page which of them are running; the entry goes with this frame.
  function libraryRowMarker(id) {
    var marker = hostWindow.document.createElement('div');
    marker.setAttribute('data-script-id', id);
    marker.setAttribute('data-yeyu-frontend-owner', 'yeyu-' + token);
    hostWindow.document.getElementById('tavern_helper').appendChild(marker);
  }
  function prepareLibraryRow(row, index) {
    row = clone(row || {});
    row.id = String(row.id || 'script-' + index);
    row.name = String(row.name || row.id);
    libraryRowMarker(row.id);
    // A standalone import() is also just a dependency. Link it before entering the body, so its
    // rejection belongs to this loader. Never replay a body that may have performed other work.
    var content = libraryRowImport(String(row.content || ''), row),
      marker = libraryModule('window.__yeyuLibraryRowLinked(' + index + ');');
    row.external = /\b(?:import|export)\b/.test(content);
    libraryRows.push(row);
    registerScriptUrl(row, marker);
    row.address = libraryModule('import ' + JSON.stringify(marker) + ';' + content);
    registerScriptUrl(row, row.address);
    (Array.isArray(row.modules) ? row.modules : []).forEach(function (url) {
      registerScriptUrl(row, url);
    });
    return row;
  }
  function libraryDownloadFailed(error, address) {
    return (
      error && error.name === 'TypeError' && error.message === 'Failed to fetch dynamically imported module: ' + address
    );
  }
  function startLibraryRow(row, onFailure, waiting) {
    var run = {
      row: row,
      settled: false,
      timedOut: false,
      yieldTurn: null,
      finished: null,
    };
    row.run = run;
    noteScriptTurn(row);
    libraryRowRun = run;
    activeScript = row;
    // Local rows released while still offline must outlive the disposable download document.
    run.finished = (waiting ? import(row.address) : libraryLoad(row.address))
      .then(
        function () {
          return new Promise(function (resolve) {
            nativeSetTimeout(resolve, 0);
          });
        },
        function (error) {
          onFailure({ id: row.id, name: row.name, message: String((error && error.message) || error) });
        }
      )
      .then(function () {
        run.settled = true;
        if (run.yielded) post('libraryRowSettled', {});
      });
    return run;
  }
  function libraryRowWaiting(row, retry) {
    if (row.external) return true;
    if (!libraryDownloads.length) return false;
    if (!retry || !retry.offline) return true;
    // Long offline wait: release independent local code, but not a direct reader of an
    // absent parent object. Once its body runs it cannot safely be retried on reconnect.
    var access = /\bparent\s*(?:\.\s*([\p{ID_Continue}$]+)|\[\s*['"]([^'"]+)['"]\s*\])\s*(?=[.\[(])/gu;
    for (var match of row.content.matchAll(access)) {
      if (!vendor._.has(hostWindow, match[1] || match[2])) return true;
    }
    return false;
  }
  async function loadLibraryRows(rows, retry) {
    var failures = [],
      held = [],
      waiting = await linkLibraryRows(rows, retry),
      reported = false,
      onFailure = function (failure) {
        if (!reported) failures.push(failure);
        else post('error', { message: failure.message, scriptId: failure.id, scriptName: failure.name });
      };
    for (var row of rows) {
      if (libraryStopped) break;
      if (row.failure) {
        onFailure(row.failure);
        continue;
      }
      // Keep the suffix in order, including synchronous readers of a missing global. Once the
      // budget ends only failed rows are skipped; no code will be added to that group afterwards.
      if (waiting && libraryRowWaiting(row, retry)) {
        libraryDownloads.push(row);
        continue;
      }
      var run = startLibraryRow(row, onFailure, waiting),
        started = beginWork();
      await libraryRowTurn(run);
      started();
      if (!run.settled) {
        run.yielded = true;
        held.push(run);
      }
    }
    // A later row may have answered an earlier wait; that row finishes its own turn before the report.
    for (var pending of held) {
      if (pending.timedOut) continue;
      libraryRowRun = pending;
      await libraryRowTurn(pending);
    }
    libraryRowRun = null;
    activeScript = null;
    reported = true;
    return {
      failures: failures,
      downloads: libraryDownloads.length,
      resumed: libraryDownloads.length < rows.length,
    };
  }
  function shareLibraryGlobal(target, name) {
    if (!target || (name in target && name !== 'parent')) return;
    Object.defineProperty(target, name, {
      configurable: true,
      get: function () {
        return window[name];
      },
      set: function (value) {
        window[name] = value;
      },
    });
  }
  // Scripts may add their own controls directly to document rather than to the host. Keep that
  // document in the script panel, taking up no room until it has something to show.
  function libraryDownloadFrame() {
    if (libraryRetryFrame) libraryRetryFrame.remove();
    var frame = document.createElement('iframe');
    frame.style.cssText = 'display:block;width:100%;height:0;border:0';
    frame.title = '卡片脚本';
    document.body.appendChild(frame);
    var target = frame.contentWindow,
      doc = target.document,
      style = doc.createElement('style'),
      icons = doc.createElement('link');
    style.textContent =
      libraryPanelCss + 'html,body,#extensionsMenu{height:auto!important;min-height:0!important;padding:0!important}';
    icons.rel = 'stylesheet';
    icons.href = hostWindow.CARD_FRONTEND_FONT_AWESOME_URL;
    doc.head.append(style, icons);
    doc.body.innerHTML = '<div id="extensionsMenu"></div>';
    new target.ResizeObserver(function () {
      frame.style.height = doc.body.offsetHeight + 'px';
    }).observe(doc.body);
    libraryRetryFrame = frame;
    Object.getOwnPropertyNames(window).forEach(function (name) {
      if (!/^\d+$/.test(name)) shareLibraryGlobal(target, name);
    });
    installAsyncCallbackBinding(target);
    installScriptOwnerBinding(target);
    target.addEventListener('error', runtimeError);
    target.addEventListener('unhandledrejection', runtimeRejection);
    return new target.Function('url', 'return import(url)');
  }
  // Chromium remembers a failed URL for the life of its document. Only the not-yet-started
  // group needs a fresh document. All its scripts share one module map, even indirect imports.
  var libraryLoad = function (url) {
    return import(url);
  };
  async function checkLibraryImport(row, guard) {
    var address = libraryModule('import ' + JSON.stringify(guard) + ';import ' + JSON.stringify(row.address) + ';'),
      timing = (libraryRetryFrame ? libraryRetryFrame.contentWindow : window).performance,
      before = timing.getEntriesByType('resource').length;
    try {
      await libraryLoad(address);
    } catch (error) {
      if (error === 0) return;
      if (!libraryDownloadFailed(error, address)) {
        row.failure = { id: row.id, name: row.name, message: String((error && error.message) || error) };
        return;
      }
      // A failed import exposes no HTTP status. Use only an explicit 404 observed while
      // linking this graph, including submodules. Missing timing data is not a 404.
      var notFound = timing
        .getEntriesByType('resource')
        .slice(before)
        .some(function (entry) {
          // Android WebView 124 labels module requests "other".
          return entry.responseStatus === 404 && (entry.initiatorType === 'script' || entry.initiatorType === 'other');
        });
      if (notFound) row.failure = libraryDownloadFailure(row);
      else row.missing = true;
    } finally {
      URL.revokeObjectURL(address);
    }
  }
  function libraryDownloadFailure(row) {
    return { id: row.id, name: row.name, message: '没下载下来', download: true };
  }
  async function linkLibraryRows(rows, retry) {
    var external = rows.filter(function (row) {
      return row.external;
    });
    if (!external.length) return false;
    if (retry && !retry.offline) libraryLoad = libraryDownloadFrame();
    // The first dependency stops evaluation AFTER the browser links the entire graph. A real
    // import in this same document reuses the linked modules without running a second request.
    var guard = libraryModule('throw 0;');
    try {
      // Check a known failure first. Execution below still follows the original order.
      external.sort(function (a, b) {
        return Number(!!b.missing) - Number(!!a.missing);
      });
      for (var row of external) {
        if (retry && !libraryStopped && hostWindow.document.hidden)
          await new Promise(function (resolve) {
            hostWindow.document.addEventListener('visibilitychange', resolve, { once: true });
          });
        if (libraryStopped) return true;
        row.missing = false;
        await checkLibraryImport(row, guard);
        if (row.missing && !(retry && retry.last)) return true;
      }
    } finally {
      URL.revokeObjectURL(guard);
    }
    // With no network there may be nothing to start yet. Keep the unused retries for the
    // online event, but never add another graph after a working one has started.
    if (
      retry &&
      retry.offline &&
      external.every(function (row) {
        return row.missing || row.failure;
      })
    )
      return true;
    external.forEach(function (row) {
      if (row.missing) row.failure = libraryDownloadFailure(row);
    });
    return false;
  }
  async function retryLibraryDownloads(payload) {
    if (!libraryDownloads.length) return;
    var rows = libraryDownloads.splice(0);
    post('libraryRetried', await loadLibraryRows(rows, payload));
  }
  // Read when a script looks, so a growing reply costs nothing while nobody does.
  function currentSillyTavernChat() {
    if (!sillyTavernEnabled) return sillyTavernChatSnapshot();
    var row = hostWindow.cardFrontendDirectChatRows(token, window, true)[0],
      at = sillyTavernPending ? sillyTavernChat.lastIndexOf(sillyTavernPending) : -1;
    if (row && at >= 0) Object.assign(sillyTavernPending, clone(row));
    else if (row) {
      // A new candidate takes the place of its message; a new reply comes after them all.
      at = sillyTavernChat.findIndex(function (saved) {
        return saved.__yeyu_seq === row.__yeyu_seq;
      });
      sillyTavernPending = clone(row);
      sillyTavernReplaced = at >= 0 ? sillyTavernChat[at] : null;
      sillyTavernChat.splice(at >= 0 ? at : sillyTavernChat.length, at >= 0 ? 1 : 0, sillyTavernPending);
    } else {
      if (at >= 0) sillyTavernChat.splice.apply(sillyTavernChat, [at, 1].concat(sillyTavernReplaced || []));
      sillyTavernPending = sillyTavernReplaced = null;
    }
    return sillyTavernChat;
  }
  // A message's frontend keeps no copy of the chat: it reads one, the same for as long as its code runs on.
  function sillyTavernChatSnapshot() {
    if (!sillyTavernSnapshot) {
      sillyTavernSnapshot = clone(hostWindow.cardFrontendDirectChatRows(token, window, false));
      Promise.resolve().then(function () {
        sillyTavernSnapshot = null;
      });
    }
    return sillyTavernSnapshot;
  }
  // SillyTavern keeps what a script changes in chat[].variables and saves it along with the next message.
  // Here the host sends the chat anew, so changes to those top-level keys are carried onto the new rows and
  // saved once a message has been added. What the host has changed itself since stays, and so does a candidate
  // that is another one now. A row notes its keys as they came: comparing values by identity costs nothing in a
  // long chat.
  function noteSillyTavernVariables(rows) {
    rows.forEach(function (row) {
      sillyTavernVariables.set(
        row,
        (Array.isArray(row.variables) ? row.variables : []).map(function (value) {
          return Object.assign({}, value);
        })
      );
    });
    return rows;
  }
  // Returns whether `next` lacked anything the script had changed on `previous`.
  function carrySillyTavernVariables(previous, next) {
    var changed = false;
    (sillyTavernVariables.get(previous) || []).forEach(function (noted, index) {
      var current = previous.variables && previous.variables[index],
        target = next.variables[index];
      if (!current || !target || previous.swipes[index] !== next.swipes[index]) return;
      new Set(Object.keys(noted).concat(Object.keys(current))).forEach(function (key) {
        if (current[key] === noted[key]) return;
        var now = JSON.stringify(target[key]);
        if (JSON.stringify(current[key]) === now || JSON.stringify(noted[key]) !== now) return;
        changed = true;
        if (current[key] === undefined) delete target[key];
        else target[key] = current[key];
      });
    });
    return changed;
  }
  // The message a script holds on to stays that message when the host sends it anew.
  function renewSillyTavernRow(row, next) {
    Object.keys(row).forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(next, key)) delete row[key];
    });
    sillyTavernVariables.set(row, sillyTavernVariables.get(next));
    return Object.assign(row, next);
  }
  function receiveSillyTavernChat(payload) {
    var rows = noteSillyTavernVariables(clone(Array.isArray(payload.sillyTavernChat) ? payload.sillyTavernChat : [])),
      sameChat = String(payload.sillyTavernChatId || sillyTavernChatId) === sillyTavernChatId,
      previous = new Map(
        (sameChat ? storedSillyTavernRows() : []).map(function (row) {
          return [row.__yeyu_seq, row];
        })
      ),
      unsaved = rows.filter(function (row) {
        return previous.has(row.__yeyu_seq) && carrySillyTavernVariables(previous.get(row.__yeyu_seq), row);
      }).length;
    rows = rows.map(function (row) {
      return previous.has(row.__yeyu_seq) ? renewSillyTavernRow(previous.get(row.__yeyu_seq), row) : row;
    });
    sillyTavernChat.splice.apply(sillyTavernChat, [0, sillyTavernChat.length].concat(rows));
    sillyTavernPending = sillyTavernReplaced = null;
    sillyTavernChatId = String(payload.sillyTavernChatId || sillyTavernChatId);
    if (unsaved && rows.length > previous.size) SillyTavern.saveChat().catch(reportError);
  }
  function storedSillyTavernRows() {
    return sillyTavernChat
      .map(function (row) {
        return row === sillyTavernPending ? sillyTavernReplaced : row;
      })
      .filter(Boolean);
  }
  function storedSillyTavernChat() {
    return clone(storedSillyTavernRows());
  }
  var SillyTavern = {
    eventTypes: clone(tavern_events),
    eventSource: {
      on: sillyTavernEventOn,
      off: sillyTavernEventOff,
      removeListener: sillyTavernEventOff,
      emit: sillyTavernEventEmit,
      once: eventOnce,
      makeFirst: eventMakeFirst,
      makeLast: eventMakeLast,
      emitAndWait: eventEmitAndWait,
    },
    saveChat: function () {
      return request('saveChat', { chat: storedSillyTavernChat() });
    },
    stopGeneration: function () {
      return request('stopGeneration', null).then(function (value) {
        return value === true;
      });
    },
    deleteLastMessage: function () {
      return request('deleteLastMessage', null).then(function (value) {
        return value === true;
      });
    },
    loadWorldInfo: loadWorldInfo,
    getCharacterCardFields: function (option) {
      var character =
          option && option.chid != null ? SillyTavern.characters[option.chid] : TavernHelper.getCharData('current'),
        data = character?.data || {},
        format = function (value) {
          return substitudeMacros(String(value || '').trim());
        };
      return {
        system: format(data.system_prompt),
        mesExamples: format(data.mes_example),
        description: format(data.description),
        personality: format(data.personality),
        persona: format(SillyTavern.powerUserSettings.persona_description),
        scenario: format(data.scenario),
        jailbreak: format(data.post_history_instructions),
        version: data.character_version || '',
        charDepthPrompt: format(data.extensions?.depth_prompt?.prompt),
        creatorNotes: format(data.creator_notes),
        firstMessage: format(data.first_mes),
        alternateGreetings: (data.alternate_greetings || []).map(format),
      };
    },
    getCurrentChatId: function () {
      return sillyTavernChatId;
    },
    getContext: function () {
      return Object.assign({}, SillyTavern, { characterId: SillyTavern.this_chid });
    },
    getRequestHeaders: explicitUnsupported('SillyTavern.getRequestHeaders'),
    registerMacro: function (key, value) {
      registerMacroLike(facadeMacroPattern(key), function () {
        return String(typeof value === 'function' ? value() : value);
      });
    },
    unregisterMacro: function (key) {
      unregisterMacroLike(facadeMacroPattern(key));
    },
    POPUP_TYPE: hostWindow.CARD_HOST_POPUP_TYPE,
    POPUP_RESULT: hostWindow.CARD_HOST_POPUP_RESULT,
    callGenericPopup: function (content, type, inputValue, popupOptions) {
      return Promise.resolve(
        hostWindow.cardFrontendDirectPopup(token, window, {
          content: content,
          type: type,
          value: inputValue,
          options: popupOptions,
        })
      );
    },
  };
  function facadeMacroPattern(key) {
    if (typeof key !== 'string' || !key.trim() || key.startsWith('{{') || key.endsWith('}}'))
      throw new Error('宏名称无效');
    return new RegExp('\\{\\{\\s*' + hostWindow.escapeRegexText(key.trim()) + '\\s*\\}\\}', 'gi');
  }
  Object.defineProperty(SillyTavern, 'chat', {
    enumerable: true,
    get: currentSillyTavernChat,
  });
  Object.defineProperty(SillyTavern, 'characters', {
    enumerable: true,
    get: function () {
      return requestSync('facadeValue', { key: 'characters' });
    },
  });
  Object.defineProperty(SillyTavern, 'this_chid', {
    enumerable: true,
    get: function () {
      return requestSync('facadeValue', { key: 'characterId' });
    },
  });
  Object.defineProperty(SillyTavern, 'chatId', {
    enumerable: true,
    get: function () {
      return requestSync('facadeValue', { key: 'chatId' });
    },
  });
  Object.defineProperty(SillyTavern, 'name1', {
    enumerable: true,
    get: function () {
      return requestSync('facadeValue', { key: 'name1' });
    },
  });
  Object.defineProperty(SillyTavern, 'name2', {
    enumerable: true,
    get: function () {
      return requestSync('facadeValue', { key: 'name2' });
    },
  });
  Object.defineProperty(SillyTavern, 'extensionSettings', {
    enumerable: true,
    get: function () {
      return extensionSettings;
    },
  });
  [
    'chatMetadata',
    'chatCompletionSettings',
    'powerUserSettings',
    'maxContext',
    'extensionPrompts',
    'worldNames',
  ].forEach(function (key) {
    Object.defineProperty(SillyTavern, key, {
      enumerable: true,
      get: function () {
        return requestSync('facadeValue', { key: key });
      },
    });
  });
  [
    'saveMetadata',
    'selectCharacterById',
    'openCharacterChat',
    'renameChat',
    'printMessages',
    'reloadCurrentChat',
    'deleteMessage',
    'writeExtensionField',
    'scrollChatToBottom',
    'reloadWorldInfoEditor',
    'updateWorldInfoList',
  ].forEach(function (name) {
    SillyTavern[name] = function () {
      return request('facadeAction', { name: name, args: Array.from(arguments) });
    };
  });
  SillyTavern.updateChatMetadata = function (value, reset) {
    return requestSync('facadeUpdateMetadata', { value: value, reset: reset });
  };
  SillyTavern.saveSettings = async function () {
    await saveSettings();
    await request('facadeAction', { name: 'saveContextSettings', args: [] });
  };
  SillyTavern.saveSettingsDebounced = function () {
    SillyTavern.saveSettings().catch(reportError);
  };
  SillyTavern.saveMetadataDebounced = function () {
    SillyTavern.saveMetadata().catch(reportError);
  };
  SillyTavern.mainApi = 'openai';
  SillyTavern.generate = function (type, options) {
    if (options && Object.keys(options).length) throw new Error('生成参数请使用 TavernHelper.generate');
    return request('facadeAction', { name: 'generate', args: [type] });
  };
  SillyTavern.swipe = {
    left: function (event, options) {
      return request('facadeAction', { name: 'swipe', args: ['left', options] });
    },
    right: function (event, options) {
      return request('facadeAction', { name: 'swipe', args: ['right', options] });
    },
    to: function (event, direction, options) {
      return request('facadeAction', { name: 'swipe', args: [direction, options] });
    },
    isAllowed: function () {
      return requestSync('facadeValue', { key: 'swipeAllowed' });
    },
    refresh: function () {
      return SillyTavern.printMessages();
    },
  };
  SillyTavern.getChatCompletionModel = function () {
    return requestSync('facadeValue', { key: 'model' });
  };
  SillyTavern.getWorldInfoNames = getWorldbookNames;
  SillyTavern.saveWorldInfo = async function (name, data) {
    if (!(await TavernHelper.importRawWorldbook(name, JSON.stringify(data)))) throw new Error('世界书保存失败');
  };
  SillyTavern.getCharacters = async function () {
    return SillyTavern.characters;
  };
  SillyTavern.getOneCharacter = async function (id) {
    return TavernHelper.getCharData(id);
  };
  SillyTavern.getThumbnailUrl = function (type, id) {
    return type === 'persona' ? TavernHelper.getPersonaAvatarPath(id) : TavernHelper.getCharAvatarPath(id);
  };
  SillyTavern.setExtensionPrompt = function (id, value, position, depth, scan, role, filter) {
    requestSync('facadeSetPrompt', { args: [id, value, position, depth, scan, role, filter] });
  };
  SillyTavern.messageFormatting = function (text, name, system, user, id) {
    return TavernHelper.formatAsDisplayedMessage(text, { message_id: id });
  };
  SillyTavern.updateMessageBlock = TavernHelper.refreshOneMessage;
  SillyTavern.substituteParams = substitudeMacros;
  SillyTavern.substituteParamsExtended = substitudeMacros;
  SillyTavern.getCurrentLocale = window.getCurrentLocale;
  SillyTavern.uuidv4 = function () {
    return crypto.randomUUID();
  };
  SillyTavern.variables = {};
  ['local', 'global'].forEach(function (scope) {
    var type = scope === 'local' ? 'chat' : 'global',
      api = {};
    ['get', 'set', 'del', 'has', 'add'].forEach(function (op) {
      api[op] = function (key, value, option) {
        return requestSync('facadeVariable', {
          type: type,
          op: op,
          key: key,
          value: value,
          option: op === 'get' ? value : option,
        });
      };
    });
    api.inc = function (key) {
      return api.add(key, 1);
    };
    api.dec = function (key) {
      return api.add(key, -1);
    };
    SillyTavern.variables[scope] = api;
  });
  SillyTavern.getPresetManager = function (api) {
    if (api && api !== 'openai') throw new Error('夜欲只支持聊天补全预设');
    return {
      apiId: 'openai',
      getPresetList: function () {
        return requestSync('facadeValue', { key: 'presetList' });
      },
      getSelectedPresetName: getLoadedPresetName,
      getSelectedPreset: function () {
        return this.getPresetList().preset_names[getLoadedPresetName()];
      },
      findPreset: function (name) {
        return this.getPresetList().preset_names[name];
      },
      getPresetSettings: function (name) {
        var list = this.getPresetList();
        return list.presets[list.preset_names[name]] || list.settings;
      },
      selectPreset: function (value) {
        var names = this.getPresetList().preset_names,
          name = Object.keys(names).find(function (key) {
            return String(names[key]) === String(value);
          });
        if (!name) throw new Error('预设索引不存在');
        return loadPreset(name);
      },
      savePreset: async function (name, settings, options) {
        if (!(await TavernHelper.importRawPreset(name, JSON.stringify(settings || this.getPresetSettings(name)))))
          throw new Error('预设保存失败');
        if (!options || !options.skipUpdate) await loadPreset(name);
      },
      deletePreset: function (name) {
        return deletePreset(name || getLoadedPresetName());
      },
      renamePreset: function (name) {
        return renamePreset(getLoadedPresetName(), name);
      },
    };
  };
  hostWindow.cardHostExtendContext(SillyTavern, {
    token: token,
    window: window,
    helper: TavernHelper,
    execute: function (text, how) {
      return request('executeSlash', { command: text, how: how, eventSource: currentEventSource() });
    },
  });
  window.SillyTavern = SillyTavern;
  // Takes over cleanup, publishes the runtime to the host and starts the frame: layout watching, then
  // the script library's rows or, for a message frame, the ready report.
  function startFrame() {
    installCleanupProtector();
    noteSillyTavernVariables(sillyTavernChat);
    if (sillyTavernEnabled && publishParentRuntime) publishParentRuntime('TavernHelper', TavernHelper);
    if (sillyTavernEnabled) {
      SillyTavern.Chat = { document: document };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchLayout);
    else watchLayout();
    installAsyncCallbackBinding(window);
    if (sillyTavernEnabled) {
      var libraryStarted = false;
      window.__yeyuLibraryRowLinked = libraryRowLinked;
      window.__yeyuStartLibraryRows = function () {
        if (libraryStarted) return;
        libraryStarted = true;
        installScriptOwnerBinding(window);
        loadLibraryRows((config.scripts || []).map(prepareLibraryRow)).then(
          function (result) {
            if (publishParentRuntime) {
              publishParentRuntime('SillyTavern', SillyTavern);
              publishParentRuntime('EjsTemplate', EjsTemplate);
            }
            post('libraryReady', result);
          },
          // Every row already fails on its own; reaching here means the loader itself could not run, so
          // the host is told the library never started instead of receiving one more runtime error.
          function (error) {
            post('libraryFailed', { message: String((error && error.message) || error || '脚本库启动失败') });
          }
        );
      };
    } else {
      installScriptOwnerBinding(window);
    }
  }
  startFrame();
}
