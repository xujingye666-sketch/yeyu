var _composerResizeObserver = null;
function syncComposerMetrics() {
  var wrap = $('form_sheld');
  if (!wrap) return;
  var height = Math.round(wrap.getBoundingClientRect().height);
  var root = document.documentElement;
  if (height <= 0 || root.style.getPropertyValue('--composer-current-h') === height + 'px') return;
  var anchor = typeof captureChatReadingAnchor === 'function' ? captureChatReadingAnchor() : null;
  root.style.setProperty('--composer-current-h', height + 'px');
  if (anchor) applyChatReadingAnchor(anchor);
}
function setupComposerMetrics() {
  var wrap = $('form_sheld');
  if (!wrap) return;
  if (window.ResizeObserver) {
    _composerResizeObserver = new ResizeObserver(function () {
      requestAnimationFrame(syncComposerMetrics);
    });
    _composerResizeObserver.observe(wrap);
  }
  requestAnimationFrame(syncComposerMetrics);
}
// The chat page's popovers share one dismissal contract: a press outside, Escape and the native back
// key close them alike. `inside` is the surface plus the controls that toggle it, whose own handlers
// decide a press there; focus inside returns to `trigger` when a key closes the popover.
var CHAT_HEADER_POPOVERS = [
  {
    inside: '#session-manager-panel, #chat-session-switch',
    trigger: 'chat-session-switch',
    isOpen: function () {
      return _sessionManagerOpen;
    },
    close: closeSessionManager,
  },
  {
    inside: '#chat-tools-panel, #extensionsMenuButton',
    trigger: 'extensionsMenuButton',
    isOpen: function () {
      return !$('chat-tools-panel').hidden;
    },
    close: closeChatTools,
  },
  {
    inside: '#chat-anchor-panel, #chat-navigation-reveal',
    trigger: 'chat-navigation-reveal',
    isOpen: function () {
      return _chatNavigation.open;
    },
    close: closeChatNavigation,
  },
  {
    inside: '#options, #options_button',
    trigger: 'options_button',
    isOpen: function () {
      return !$('options').hidden;
    },
    close: closeComposerMenu,
  },
  {
    inside: '#card-bgm-panel, #ch-avatar-shell',
    trigger: 'ch-avatar-shell',
    isOpen: function () {
      return _cardBgmPanelOpen;
    },
    close: closeCardBgmPanel,
  },
];
function closeTopChatHeaderPopover() {
  var popover = CHAT_HEADER_POPOVERS.find(function (row) {
    return row.isOpen();
  });
  if (!popover) return false;
  var active = document.activeElement,
    restoreFocus = !!(active && active.closest && active.closest(popover.inside));
  popover.close();
  if (restoreFocus) $(popover.trigger)?.focus({ preventScroll: true });
  return true;
}
function dismissOutsidePress(target) {
  // The option list of an in-popover select lives on <body> but belongs to the popover that opened it.
  if (target.closest('#app-select-list')) return;
  CHAT_HEADER_POPOVERS.forEach(function (popover) {
    if (popover.isOpen() && !target.closest(popover.inside)) popover.close();
  });
}
document.addEventListener('pointerdown', function (event) {
  dismissOutsidePress(event.target);
});
// Key and pointer events inside an iframe never reach this document. Each same-origin frame document
// (card frontends, the script library, Risu displays) is bridged once: a press in it counts as a press
// on the frame element and an Escape it leaves unhandled dismisses like a host Escape. A cross-origin
// frame's document is unreachable, so only the native back key closes layers while focus is there.
var _dismissalBridgedFrames = new WeakSet();
function bridgeFrameDismissal(frame) {
  var doc = frame.contentDocument,
    view = doc && doc.defaultView;
  if (!view || _dismissalBridgedFrames.has(doc)) return;
  _dismissalBridgedFrames.add(doc);
  doc.addEventListener(
    'pointerdown',
    function () {
      if (frame.isConnected) dismissOutsidePress(frame);
    },
    true
  );
  view.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !event.defaultPrevented && frame.isConnected && dismissTopLayerOnEscape())
      event.preventDefault();
  });
}
document.addEventListener(
  'load',
  function (event) {
    if (event.target.tagName === 'IFRAME') bridgeFrameDismissal(event.target);
  },
  true
);
// Focus can enter a frame before its load event, e.g. a library opened while its scripts still load.
window.addEventListener('blur', function () {
  setTimeout(function () {
    var frame = document.activeElement;
    if (frame && frame.tagName === 'IFRAME') bridgeFrameDismissal(frame);
  });
});
var _nativeImeState = { visible: false, imeBottomPx: 0, currentViewHeightPx: 0, baselineViewHeightPx: 0 },
  _imeSyncFrame = 0,
  _imeFocusFrame = 0;
function nativeImeResidualCss(state, devicePixelRatio, layoutHeightCss) {
  state = state || {};
  if (!state.visible) return 0;
  var ime = Math.max(0, Number(state.imeBottomPx) || 0),
    baseline = Math.max(0, Number(state.baselineViewHeightPx) || 0),
    current = Math.max(0, Number(state.currentViewHeightPx) || 0),
    ratio = Math.max(1, Number(devicePixelRatio) || 1),
    layout = Math.max(0, Number(layoutHeightCss) || 0),
    viewResidual = null,
    layoutResidual = null,
    css;
  if (baseline && current) {
    var resized = Math.max(0, baseline - current);
    viewResidual = Math.max(0, ime - resized) / ratio;
  }
  if (baseline && layout) {
    var keyboardTopCss = (baseline - ime) / ratio;
    layoutResidual = Math.max(0, layout - keyboardTopCss);
  }
  css =
    viewResidual === null
      ? layoutResidual
      : layoutResidual === null
        ? viewResidual
        : Math.min(viewResidual, layoutResidual);
  css = Math.max(0, css || 0);
  return css < 48 ? 0 : Math.round(css);
}
window.__yeyuImeInsets = function (visible, imeBottomPx, currentViewHeightPx, baselineViewHeightPx) {
  _nativeImeState = {
    visible: visible === true,
    imeBottomPx: Math.max(0, Number(imeBottomPx) || 0),
    currentViewHeightPx: Math.max(0, Number(currentViewHeightPx) || 0),
    baselineViewHeightPx: Math.max(0, Number(baselineViewHeightPx) || 0),
  };
  if (_imeSyncFrame) cancelAnimationFrame(_imeSyncFrame);
  _imeSyncFrame = requestAnimationFrame(function () {
    _imeSyncFrame = 0;
    syncKeyboardViewport();
    syncComposerMetrics();
  });
};
// What the keyboard types into. A card's page sits in a frame, and the document only names the frame.
function focusedElement() {
  var element = document.activeElement;
  while (element && element.tagName === 'IFRAME') {
    var page = null;
    try {
      page = element.contentDocument;
    } catch {
      // Another origin's page keeps its focus to itself.
    }
    if (!page || !page.activeElement || page.activeElement === page.body) break;
    element = page.activeElement;
  }
  return element;
}
function keyboardEditableElement(element) {
  if (!element) return false;
  var tag = String(element.tagName || '').toUpperCase(),
    type = String(element.type || '').toLowerCase();
  return (
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (tag === 'INPUT' &&
      !['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(
        type
      )) ||
    element.isContentEditable === true
  );
}
// The chat page makes room for the keyboard only when the chat itself is typing: its composer, or a
// card frontend inside a message. The sidebar, panels, dialogs and destination pages are laid over the
// chat and keep their own inputs in view, so their keyboard must not lift the chat underneath.
function keyboardBelongsToChat(element) {
  return !!(element && element.closest && element.closest('#form_sheld, #chat'));
}
function keepFocusedInputVisible(open, viewportTop, viewportHeight) {
  if (!open) return;
  var active = document.activeElement;
  if (!keyboardEditableElement(active) || !active.closest || !active.closest('.modal-overlay.open')) return;
  var body = active.closest('.modal-body'),
    rect = active.getBoundingClientRect(),
    upper = viewportTop + 12,
    lower = viewportTop + viewportHeight - 12;
  if (body) {
    var bodyRect = body.getBoundingClientRect();
    upper = Math.max(upper, bodyRect.top + 12);
    lower = Math.min(lower, bodyRect.bottom - 12);
  }
  if (
    active.tagName === 'TEXTAREA' &&
    typeof textareaCaretRect === 'function' &&
    rect.bottom - rect.top > 3 * (parseFloat(getComputedStyle(active).lineHeight) || 20)
  )
    rect = textareaCaretRect(active);
  // 高于可视带的编辑框覆盖可视带时无需移动；不能在上下边缘之间反复对齐。
  if (rect.bottom - rect.top > lower - upper && rect.top <= upper && rect.bottom >= lower) return;
  if (rect.bottom > lower) {
    if (body) body.scrollTop += rect.bottom - lower;
    else active.scrollIntoView({ block: 'center' });
  } else if (rect.top < upper) {
    if (body) body.scrollTop -= upper - rect.top;
    else active.scrollIntoView({ block: 'center' });
  }
}
function refreshFocusedInputVisibility() {
  var style = document.documentElement.style;
  keepFocusedInputVisible(
    document.body.classList.contains('keyboard-open'),
    parseFloat(style.getPropertyValue('--app-visual-viewport-top')) || 0,
    parseFloat(style.getPropertyValue('--app-keyboard-viewport-height')) || window.innerHeight
  );
}
var _narrowLayout = null;
function syncLayoutBreakpoint() {
  var narrow = window.innerWidth <= 768;
  if (narrow === _narrowLayout) return false;
  _narrowLayout = narrow;
  document.body.classList.toggle('has-bottom-nav', narrow);
  setSidebarOpen(!narrow);
  return true;
}
function syncKeyboardViewport() {
  var vv = window.visualViewport,
    offset = 0,
    viewportHeight = window.innerHeight,
    viewportTop = 0;
  if (vv && window.innerWidth <= 768) {
    viewportHeight = Math.max(1, Math.round(vv.height));
    viewportTop = Math.max(0, Math.round(vv.offsetTop));
    offset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
  }
  document.documentElement.style.setProperty('--app-visual-viewport-height', viewportHeight + 'px');
  document.documentElement.style.setProperty('--app-visual-viewport-top', viewportTop + 'px');
  var editableFocused = keyboardEditableElement(focusedElement()),
    nativeOpen = editableFocused && _nativeImeState.visible;
  if (nativeOpen) {
    var nativeOffset = nativeImeResidualCss(_nativeImeState, window.devicePixelRatio, window.innerHeight),
      nativeCap = Math.max(0, Math.round(window.innerHeight - 180));
    offset = Math.max(offset, Math.min(nativeOffset, nativeCap));
  }
  var usableViewportHeight = Math.max(
    1,
    Math.min(viewportHeight, Math.max(1, window.innerHeight - viewportTop - offset))
  );
  document.documentElement.style.setProperty('--keyboard-offset', offset + 'px');
  document.documentElement.style.setProperty('--app-keyboard-viewport-height', usableViewportHeight + 'px');
  var open = offset > 80 || nativeOpen,
    chatOpen = open && keyboardBelongsToChat(document.activeElement);
  if (
    document.body.classList.contains('keyboard-open') !== open ||
    document.body.classList.contains('chat-keyboard-open') !== chatOpen
  )
    finishUiMotions();
  document.body.classList.toggle('keyboard-open', open);
  document.body.classList.toggle('chat-keyboard-open', chatOpen);
  if (open) setChatChromeAway(false);
  if (typeof positionAppSelect === 'function') positionAppSelect();
  if (_imeFocusFrame) cancelAnimationFrame(_imeFocusFrame);
  _imeFocusFrame = requestAnimationFrame(function () {
    _imeFocusFrame = 0;
    if (typeof syncAutoGrowTextareas === 'function') syncAutoGrowTextareas(document);
    keepFocusedInputVisible(open, viewportTop, usableViewportHeight);
  });
  if (open && getChar()) scheduleTokensBar(getChar());
}
// 'card-screen' leaves the answer to the native side, whose dialog no card script can cover or block.
window.handleNativeBack = function () {
  if (closeCardMessageLayer()) return true;
  if (cardHostHoldsScreen()) return 'card-screen';
  if (typeof closeAppSelect === 'function' && closeAppSelect()) return true;
  if (document.querySelector('.msg-more.open')) {
    closeMessageMore();
    return true;
  }
  if (modalTaskRunning()) return true;
  const wheelGame = $('wheel-game-view');
  if (wheelGame && wheelGame.classList.contains('open')) {
    closeWheelSchemeGame();
    return true;
  }
  const modal =
    typeof getTopOpenModal === 'function' ? getTopOpenModal() : document.querySelector('.modal-overlay.open');
  if (modal) {
    dismissModalLayer(modal.id);
    return true;
  }
  if (leaveAppPage()) return true;
  if (closeTopChatHeaderPopover()) return true;
  const sidebar = $('sidebar');
  if (window.innerWidth <= 768 && sidebar && !sidebar.classList.contains('hidden')) {
    setSidebarOpen(false);
    return true;
  }
  if (closeOpenMessageActions()) return true;
  return false;
};
// Popovers and modal dialogs in card markup, in a message or elsewhere, are drawn above the whole app, so they go first, the last opened
// before the others. A popover tells before it opens; a dialog does so only in newer WebViews, its attribute in all.
var _cardMessageLayerOrder = new WeakMap(),
  _cardMessageLayerCount = 0;
function noteCardMessageLayer(node) {
  if (node.closest('.yeyu-rich-content')) _cardMessageLayerOrder.set(node, ++_cardMessageLayerCount);
}
function noteOpenedCardDialogs(records) {
  records.forEach(function (record) {
    if (record.target.nodeName === 'DIALOG' && record.oldValue == null && record.target.open)
      noteCardMessageLayer(record.target);
  });
}
var _cardDialogObserver = new MutationObserver(noteOpenedCardDialogs);
_cardDialogObserver.observe(document.body, {
  attributes: true,
  attributeFilter: ['open'],
  attributeOldValue: true,
  subtree: true,
});
document.addEventListener(
  'beforetoggle',
  function (event) {
    // Dialogs opened earlier in the same script come first.
    noteOpenedCardDialogs(_cardDialogObserver.takeRecords());
    if (event.newState === 'open') noteCardMessageLayer(event.target);
  },
  true
);
function closeCardMessageLayer() {
  var opened = function (node) {
      return _cardMessageLayerOrder.get(node) || 0;
    },
    // A modal dialog blocks the page even when nothing of it is to be seen.
    layer = Array.from(document.querySelectorAll('.yeyu-rich-content :is(:popover-open, dialog:modal)'))
      .filter(function (node) {
        return node.matches('dialog:modal') || node.getClientRects().length > 0;
      })
      .sort(function (a, b) {
        return opened(a) - opened(b);
      })
      .pop();
  if (!layer) return false;
  if (layer.matches(':popover-open')) layer.hidePopover();
  else layer.close();
  return true;
}
// Steps back within the settings page first, then out of whichever page is up.
function leaveAppPage() {
  if (currentAppPage() === 'chat') return false;
  if (currentAppPage() !== 'settings' || !closeSettingsSection()) switchAppPage('chat');
  return true;
}
// A message toolbar opens inline under its message and survives presses elsewhere, so every floating
// layer opened after it sits above it: back folds it only once those are closed.
function closeOpenMessageActions() {
  var row = document.querySelector('#chat .msg.actions-open');
  if (!row) return false;
  toggleMessageActions(Number(row.getAttribute('mesid')));
  return true;
}
// The first paint drew only the open conversation. Once it is on screen, the rest of the open character's
// conversations are read, and what depends on them is drawn again: the session list, and a branch return
// card in view (it names its source branch). The sidebar lists, collapsed on a phone, are drawn then too.
function finishStartupRead() {
  var charId = D.currentCharId;
  return ensureChatBoxes(charId)
    .then(
      function () {
        var char = getChar();
        if (!char || char.id !== charId) return;
        renderSessions();
        var session = getActiveSession(char.id),
          msgs = (session && session.msgs) || [];
        if (msgs.slice(getHistoryRenderStart(session, msgs)).some(isBranchReturnMessage)) renderChat();
      },
      function (error) {
        console.warn('打开角色的其余对话读取失败', error);
      }
    )
    .then(function () {
      renderCharList();
      renderPersonaList();
      renderWBSidebar();
      renderWheelSchemeLibrary();
    });
}
function init() {
  renderAppVersion();
  applyConfiguredTheme();
  applyMessageStyle();
  setupDZ('drop-zone', 'file-input', handleFileImport);
  setupDZ('wb-drop', 'wb-file', importWBFile);

  var initialChar = getChar();
  renderChat();
  updateChatUI();
  if (initialChar) {
    applyCharBackground(initialChar);
    scrollChatToBottomAfterRender();
  }
  var startupRead = finishStartupRead();
  if (typeof initStreamDraftRecovery === 'function')
    initStreamDraftRecovery(startupRead).catch(function () {
      _streamDraftProtectionWarning = '草稿保护暂不可用';
    });
  if (!D.characters.length) {
    setTimeout(function () {
      toast('欢迎使用夜欲：先导入角色卡或创建一个角色吧', 'info');
    }, 700);
  }

  syncLayoutBreakpoint();
  syncKeyboardViewport();
  setupComposerMetrics();
  setupAutoGrowTextareas();
  setupAppSelects();
  setupSidebar();
  setupChatNavigation();
  setupChatChrome();
  setupWBManager();
  setupFieldRowDialogs();
  setupSettingsPage();
  setupMemoryManager();
  setupPromptManager();
  setupUiMotion();
  if (typeof qrPerformAuto === 'function')
    qrPerformAuto('executeOnStartup').catch(function (error) {
      if (typeof toast === 'function') toast(String((error && error.message) || error), 'err');
    });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () {
      syncKeyboardViewport();
      syncComposerMetrics();
    });
    window.visualViewport.addEventListener('scroll', function () {
      syncKeyboardViewport();
      syncComposerMetrics();
    });
  }
  document.addEventListener('focusin', function (e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) {
      setTimeout(function () {
        syncKeyboardViewport();
        syncComposerMetrics();
      }, 120);
      setTimeout(function () {
        syncKeyboardViewport();
        syncComposerMetrics();
      }, 360);
    }
  });

  window.addEventListener('resize', () => {
    syncKeyboardViewport();
    syncComposerMetrics();
    syncLayoutBreakpoint();
  });
}

function showStorageRecoveryScreen(error) {
  _persistenceBlocked = true;
  var overlay = document.createElement('div');
  overlay.className = 'storage-recovery-screen';
  overlay.innerHTML =
    '<div class="storage-recovery-card">' +
    '<h2>本地数据暂时无法读取</h2><p>为避免覆盖原有角色和对话，应用已停止写入。请先重新尝试读取；不要卸载或清除应用数据。</p><div class="storage-recovery-error">' +
    esc(String((error && error.message) || '未知存储错误')) +
    '</div><button type="button" class="btn primary" onclick="location.reload()">重新尝试</button></div>';
  document.body.appendChild(overlay);
  if (error && error.restartRecoverySnapshot) {
    var restart = document.createElement('button');
    restart.type = 'button';
    restart.className = 'btn danger';
    restart.textContent = '重新开始';
    var confirmed = false;
    restart.onclick = async function () {
      if (!confirmed) {
        confirmed = true;
        overlay.querySelector('p').textContent =
          '本地数据库是空的，恢复快照也已损坏、无法读取。重新开始会删除这份快照，里面的角色和对话找不回来。确定放弃快照并重新开始吗？';
        restart.textContent = '确认放弃快照并重新开始';
        return;
      }
      restart.disabled = true;
      try {
        var currentError;
        try {
          await loadDataAsync();
        } catch (checkError) {
          currentError = checkError;
        }
        if (!currentError || currentError.restartRecoverySnapshot !== error.restartRecoverySnapshot)
          throw new Error('本地数据状态已变化，请重新尝试读取');
        localStorage.removeItem(FALLBACK_KEY);
        location.reload();
      } catch (restartError) {
        overlay.querySelector('.storage-recovery-error').textContent = restartError.message;
        restart.disabled = false;
      }
    };
    overlay.querySelector('.storage-recovery-card').appendChild(restart);
  }
}

// One page at a time writes the library, the one opened last. The others stop here until they are asked to go on.
window.addEventListener('tavern-seat-taken', function () {
  if (document.getElementById('seat-taken-screen')) return;
  _persistenceBlocked = true;
  cancelScheduledSave();
  var overlay = document.createElement('div');
  overlay.id = 'seat-taken-screen';
  overlay.className = 'storage-recovery-screen';
  overlay.innerHTML =
    '<div class="storage-recovery-card"><h2>这个页面已经停用</h2>' +
    '<p>夜欲后来又打开了一次，之后的内容由新页面保存。重新载入就能接着用。</p>' +
    '<button type="button" class="btn primary" onclick="location.reload()">重新载入</button></div>';
  document.body.appendChild(overlay);
});

// Async bootstrap: read the library, then init
loadDataAsync()
  .then(function (value) {
    D = sanitizeLoadedData(value || defaults());
    var wheelHuesAdded = ensureWheelSchemeAutoHues(),
      retiredSampling = retireSettingsSampling(D.settings);
    init();
    if (retiredSampling && !_storageHealth.readOnlyFallback) saveData('meta').catch(function () {});
    if (wheelHuesAdded) saveData('wheels').catch(function () {});
    if (typeof initPresetTaskRuntime === 'function') initPresetTaskRuntime();
    startAppUpdateChecks();
    setupReplyNotice();
    // Not worth making a start wait for.
    setTimeout(function () {
      purgeExpiredRecycleBin().catch(function (error) {
        console.warn('回收站到期清理失败', error);
      });
    }, 5000);
    if (_storageHealth.readOnlyFallback) renderStorageHealthStatus();
    else {
      showStoredAvatars();
      if (_pendingPrimarySections.size) {
        renderStorageHealthStatus();
        flushPendingSave().catch(function () {});
      }
    }
    // Installed APK uses the native shell; browser installation prompts are intentionally ignored.
  })
  .catch(function (error) {
    _persistenceBlocked = true;
    cancelScheduledSave();
    console.error('应用启动失败', error);
    D = defaults();
    try {
      init();
      showStorageRecoveryScreen(error);
    } catch (initError) {
      document.body.innerHTML =
        '<main style="padding:32px;color:#fff;background:#090910;min-height:100vh"><h2>夜欲启动失败</h2><p>本地数据未被删除。请重新启动应用；仍失败时请保留应用数据并联系支持。</p><pre style="white-space:pre-wrap;color:#f59e9e">' +
        esc(String((initError && initError.message) || (error && error.message) || '未知错误')) +
        '</pre></main>';
    }
  });
