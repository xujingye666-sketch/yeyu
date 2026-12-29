// ===== Card popups on the host page =====
// SillyTavern's callGenericPopup for card scripts: Yeyu's own dialog, shown in the browser's top layer so
// a fullscreen card or a dialog the card opened never covers the question. Results follow the reference:
// a text or confirm popup answers its button's result, an input popup its text (false when declined), and
// every popup answers null when dismissed.
var CARD_HOST_POPUP_TYPE = Object.freeze({ TEXT: 1, CONFIRM: 2, INPUT: 3, DISPLAY: 4, CROP: 5 }),
  CARD_HOST_POPUP_RESULT = Object.freeze({
    AFFIRMATIVE: 1,
    NEGATIVE: 0,
    CANCELLED: null,
    CUSTOM1: 1001,
    CUSTOM2: 1002,
    CUSTOM3: 1003,
    CUSTOM4: 1004,
    CUSTOM5: 1005,
    CUSTOM6: 1006,
    CUSTOM7: 1007,
    CUSTOM8: 1008,
    CUSTOM9: 1009,
  }),
  // A blocking popup (allowEscapeClose: false) offers to be left when the back key comes twice this fast.
  CARD_HOST_POPUP_FORCE_MS = 500,
  _cardHostPopups = new Set(),
  // Whose a popup is. The popup itself goes to scripts, which have no business with the instance.
  _cardHostPopupOwners = new WeakMap(),
  // What the last popup closed was answered.
  _cardHostPopupLast = null;
function cardHostPopupElement(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}
// Content is a string of HTML, an element or a jQuery set. An element comes from the caller's document
// and keeps its listeners when it moves here.
function cardHostPopupFill(node, content) {
  var rows = content && typeof content === 'object' ? (content.nodeType ? [content] : Array.from(content)) : null;
  if (!rows) node.innerHTML = content == null ? '' : String(content);
  else
    node.append.apply(
      node,
      rows.filter(function (row) {
        return row && row.nodeType;
      })
    );
}
// The two standard buttons: a caption always shows its button, false hides it, and the type decides the rest.
function cardHostPopupStandardButtons(type, options) {
  var confirm = type === CARD_HOST_POPUP_TYPE.CONFIRM,
    input = type === CARD_HOST_POPUP_TYPE.INPUT,
    caption = function (value, fallback) {
      return typeof value === 'string' && value ? value : fallback;
    };
  if (type === CARD_HOST_POPUP_TYPE.DISPLAY) return [{ text: '关闭', result: 0, quiet: true }];
  var rows = [];
  if (confirm || input ? options.cancelButton !== false : options.cancelButton)
    rows.push({ text: caption(options.cancelButton, confirm ? '否' : '取消'), result: 0, quiet: true });
  if (options.okButton !== false)
    rows.push({ text: caption(options.okButton, confirm ? '是' : input ? '保存' : '确定'), result: 1, main: true });
  return rows;
}
// Buttons given as plain text answer 2, 3, … in order; one given without a result runs its action and
// leaves the popup open.
function cardHostPopupButtons(type, options) {
  var custom = (Array.isArray(options.customButtons) ? options.customButtons : []).map(function (row, index) {
      return typeof row === 'string' ? { text: row, result: index + 2 } : Object.assign({}, row);
    }),
    standard = cardHostPopupStandardButtons(type, options);
  if (type === CARD_HOST_POPUP_TYPE.DISPLAY) return standard;
  // The bar reads from dismissing to completing; a button asked for at the end follows the declining one.
  return standard
    .filter((row) => row.quiet)
    .concat(
      custom.filter((row) => row.appendAtEnd),
      custom.filter((row) => !row.appendAtEnd),
      standard.filter((row) => row.main)
    );
}
function cardHostPopupButton(popup, row) {
  var kind = row.main ? (isDestructiveActionLabel(row.text) ? ' danger' : ' primary') : row.quiet ? ' text' : '',
    button = cardHostPopupElement('button', 'btn' + kind, row.text);
  button.type = 'button';
  if (row.tooltip) button.title = String(row.tooltip);
  [].concat(row.classes || []).forEach(function (name) {
    if (/^\S+$/.test(String(name))) button.classList.add(String(name));
  });
  if (typeof row.action === 'function') button.addEventListener('click', row.action);
  if (row.result !== undefined)
    button.addEventListener('click', function () {
      popup.complete(row.result === null ? null : Number(row.result));
    });
  return button;
}
function cardHostPopupInput(popup, row) {
  var type = ['text', 'textarea', 'number'].includes(row.type) ? row.type : 'checkbox',
    field = cardHostPopupElement(type === 'textarea' ? 'textarea' : 'input'),
    label = cardHostPopupElement('label', type === 'checkbox' ? 'prompt-choice' : ''),
    text = cardHostPopupElement('span', '', row.label);
  field.id = String(row.id);
  field.disabled = !!row.disabled;
  if (row.tooltip) field.title = String(row.tooltip);
  if (type !== 'textarea') field.type = type;
  if (type === 'checkbox') field.checked = !!row.defaultState;
  else {
    field.value = String(row.defaultState ?? '');
    field.placeholder = String(row.tooltip ?? '');
  }
  if (type === 'textarea') field.rows = Number(row.rows) || 1;
  if (type === 'number') {
    ['min', 'max', 'step'].forEach(function (key) {
      field[key] = String(row[key] ?? '');
    });
    field.addEventListener('change', function () {
      var value = parseFloat(field.value);
      if (Number.isNaN(value)) return;
      var low = Number.isFinite(row.min) ? row.min : -Infinity,
        high = Number.isFinite(row.max) ? row.max : Infinity;
      field.value = String(Math.min(high, Math.max(low, value)));
    });
  }
  popup.customFields.push(field);
  if (row.autoFocus) popup.focus = field;
  if (type === 'checkbox') {
    label.append(field, text);
    return label;
  }
  var group = cardHostPopupElement('div', 'fg');
  label.htmlFor = field.id;
  label.append(text);
  group.append(label, field);
  return group;
}
function cardHostPopupMainInput(popup, value, options) {
  var rows = Number(options.rows) || 1,
    text = String(value ?? ''),
    field = cardHostPopupElement(rows > 1 || text.includes('\n') ? 'textarea' : 'input');
  if (field.tagName === 'TEXTAREA') field.rows = rows;
  else field.type = 'text';
  field.value = text;
  field.placeholder = String(options.placeholder ?? '');
  if (options.tooltip) field.title = String(options.tooltip);
  field.setAttribute('aria-label', '内容');
  popup.mainInput = field;
  popup.focus = popup.focus || field;
  var group = cardHostPopupElement('div', 'fg');
  group.append(field);
  return group;
}
function cardHostPopupValue(popup, result) {
  if (popup.type !== CARD_HOST_POPUP_TYPE.INPUT) return result;
  if (result === null) return null;
  return result >= CARD_HOST_POPUP_RESULT.AFFIRMATIVE ? popup.mainInput.value : false;
}
function cardHostPopupKeys(popup, defaultResult) {
  popup.dlg.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' || event.altKey || event.shiftKey || event.isComposing) return;
    var target = event.target,
      own = target === popup.mainInput || popup.customFields.includes(target) || target.contains(popup.content);
    // What the card put into the popup handles its own keys.
    if (!own || event.defaultPrevented) return;
    if (target.tagName === 'TEXTAREA' && !event.ctrlKey) return;
    event.preventDefault();
    popup.complete(defaultResult);
  });
}
// Escape and the back key. A blocking popup stays; pressed twice in a row it asks whether to leave anyway,
// so a card can never lock the reader in.
function cardHostPopupDismiss(popup, blocking) {
  if (!blocking) {
    popup.complete(null);
    return true;
  }
  var now = Date.now(),
    again = now - popup.lastDismiss < CARD_HOST_POPUP_FORCE_MS;
  popup.lastDismiss = now;
  if (!again || popup.asking) return true;
  popup.asking = cardHostPopupOpen(
    _cardHostPopupOwners.get(popup),
    '卡片希望你先回答这个窗口。强行关闭后，它正在做的事可能停在半途。',
    CARD_HOST_POPUP_TYPE.CONFIRM,
    '',
    { okButton: '强行关闭', cancelButton: '取消' }
  );
  popup.asking.promise.then(function (answer) {
    popup.asking = null;
    if (answer === CARD_HOST_POPUP_RESULT.AFFIRMATIVE) popup.finish(null);
  });
  return true;
}
// Builds the dialog around the caller's content; the caller shows it.
function cardHostPopupBuild(popup, content, value, options) {
  var wide = !!(options.wide || options.wider || options.large),
    dialog = cardHostPopupElement('dialog', 'modal-overlay'),
    modal = cardHostPopupElement('div', 'modal ' + (wide ? 'script-dialog' : 'prompt-dialog')),
    body = cardHostPopupElement('div', 'modal-body'),
    message = cardHostPopupElement('div', 'app-prompt-message app-prompt-rich card-popup-content'),
    footer = cardHostPopupElement('div', 'modal-ft'),
    buttons = cardHostPopupButtons(popup.type, options);
  dialog.id = popup.id;
  if (wide) modal.dataset.width = options.wider ? 'wider' : 'wide';
  if (options.large) modal.dataset.height = 'large';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  message.id = popup.id + '-content';
  modal.setAttribute('aria-labelledby', message.id);
  if (options.allowHorizontalScrolling) message.style.overflowX = 'auto';
  if (options.tooltip && popup.type !== CARD_HOST_POPUP_TYPE.INPUT) message.title = String(options.tooltip);
  cardHostPopupFill(message, content);
  body.append(message);
  if (popup.type === CARD_HOST_POPUP_TYPE.INPUT) body.append(cardHostPopupMainInput(popup, value, options));
  (Array.isArray(options.customInputs) ? options.customInputs : []).forEach(function (row) {
    if (row && typeof row.id === 'string' && row.id) body.append(cardHostPopupInput(popup, row));
  });
  buttons.forEach(function (row) {
    footer.append(cardHostPopupButton(popup, row));
  });
  modal.append(body);
  if (buttons.length) modal.append(footer);
  // A row holds two short captions; anything more stacks, completing action on top.
  footer.classList.toggle(
    'is-stacked',
    !wide && (buttons.length > 2 || buttons.some((row) => String(row.text).length > 8))
  );
  dialog.append(modal);
  popup.dlg = dialog;
  popup.content = message;
}
function cardHostPopupShow(popup, options) {
  registerModalClose(popup.id, {
    close: function () {
      return cardHostPopupDismiss(popup, options.allowEscapeClose === false);
    },
  });
  // The document's own Escape handler already closes the top dialog; this covers the native close request.
  popup.dlg.addEventListener('cancel', function (event) {
    event.preventDefault();
    if (getTopOpenModal() === popup.dlg) dismissModalLayer(popup.id);
  });
  document.body.append(popup.dlg);
  popup.dlg.showModal();
  showModalSurface(popup.id);
  scheduleAutoGrowTextareas(popup.dlg);
  if (popup.focus) popup.focus.focus({ preventScroll: true });
}
// Builds a popup for `owner`, a live card instance; `open` shows it. `promise` answers what callGenericPopup answers;
// `close` takes the popup down unanswered when its card goes. `options.popup` is the object a script
// made with `new Popup`: its callbacks get that one.
function cardHostPopupCreate(owner, content, type, value, options) {
  options = options && typeof options === 'object' ? options : {};
  type = Number(type);
  if (type === CARD_HOST_POPUP_TYPE.CROP) throw new Error('夜欲不支持裁剪图片的弹窗');
  if (!Object.values(CARD_HOST_POPUP_TYPE).includes(type)) type = CARD_HOST_POPUP_TYPE.TEXT;
  var settle,
    popup = Object.assign(options.popup || {}, {
      id: 'card-popup-' + crypto.randomUUID(),
      type: type,
      customFields: [],
      lastDismiss: 0,
      asking: null,
      promise: new Promise(function (resolve) {
        settle = resolve;
      }),
    });
  _cardHostPopupOwners.set(popup, owner);
  popup.hide = function () {
    if (!_cardHostPopups.delete(popup)) return false;
    if (popup.asking) popup.asking.close();
    unregisterModalClose(popup.id);
    hideModalSurface(popup.id);
    popup.dlg.close();
    return true;
  };
  popup.close = function () {
    popup.hide();
    popup.dlg.remove();
  };
  // onClose still finds the dialog's elements in the page; the answer never hangs on it.
  popup.finish = async function (result) {
    popup.result = result;
    popup.value = cardHostPopupValue(popup, result);
    if (!popup.hide()) return;
    try {
      if (typeof options.onClose === 'function') await options.onClose(popup);
    } finally {
      popup.dlg.remove();
      _cardHostPopupLast = { value: popup.value, result: popup.result, inputResults: popup.inputResults };
      settle(popup.value);
      hostChangeEmit('POPUP_CLOSED', [popup]);
    }
  };
  // onClosing may keep the popup open by answering false; it reads the pending answer from the popup.
  popup.complete = async function (result) {
    if (!_cardHostPopups.has(popup) || popup.closing) return undefined;
    popup.result = result;
    popup.value = cardHostPopupValue(popup, result);
    popup.inputResults = new Map(
      popup.customFields.map(function (field) {
        return [field.id, field.type === 'checkbox' ? field.checked : field.value];
      })
    );
    if (typeof options.onClosing === 'function') {
      popup.closing = true;
      try {
        if (!(await options.onClosing(popup))) {
          popup.result = popup.value = popup.inputResults = undefined;
          return undefined;
        }
      } finally {
        popup.closing = false;
      }
    }
    await popup.finish(result);
    return popup.promise;
  };
  popup.completeAffirmative = () => popup.complete(CARD_HOST_POPUP_RESULT.AFFIRMATIVE);
  popup.completeNegative = () => popup.complete(CARD_HOST_POPUP_RESULT.NEGATIVE);
  popup.completeCancelled = () => popup.complete(CARD_HOST_POPUP_RESULT.CANCELLED);
  cardHostPopupBuild(popup, content, value, options);
  cardHostPopupKeys(popup, options.defaultResult === undefined ? 1 : options.defaultResult);
  return popup;
}
// Shows a popup made for `owner`.
function cardHostPopupReveal(popup, options) {
  options = options || {};
  _cardHostPopups.add(popup);
  cardHostPopupShow(popup, options);
  if (typeof options.onOpen === 'function') options.onOpen(popup);
  hostChangeEmit('POPUP_OPENED', [popup]);
}
function cardHostPopupOpen(owner, content, type, value, options) {
  var popup = cardHostPopupCreate(owner, content, type, value, options);
  cardHostPopupReveal(popup, options);
  return popup;
}
// A card that goes takes its open questions along: nobody is left to hear the answer.
function cardHostPopupDropFor(owner) {
  _cardHostPopups.forEach(function (popup) {
    if (_cardHostPopupOwners.get(popup) === owner) popup.close();
  });
}
