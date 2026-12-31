// Select values and change handlers stay on the original form control.
var _appSelectSource = null,
  _appSelectSequence = 0,
  _appSelectReady = false;
function appSelectIsOpen() {
  return !!_appSelectSource;
}
function appSelectLabel(source) {
  var named = source.getAttribute('aria-label');
  if (named) return named;
  // Finding a field's labels walks the whole document.
  var label = (source.labels && source.labels[0]) || source.closest('.fg')?.querySelector('label');
  return (label && label.textContent.trim()) || '选择';
}
function syncAppSelects(root) {
  root = root || document;
  var rows = Array.from(
    root.querySelectorAll(root === document ? '.modal-overlay select, .card-bgm-panel select' : 'select')
  );
  syncVisualControls(root);
  rows.forEach(function (source) {
    if (source.dataset.control) return;
    var wrapper = source.closest('.app-select');
    if (!wrapper) {
      wrapper = document.createElement('div');
      wrapper.className = 'app-select';
      source.before(wrapper);
      wrapper.appendChild(source);
      source.classList.add('app-select-native');
      source.tabIndex = -1;
      source.setAttribute('aria-hidden', 'true');
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'app-select-trigger';
      button.id = (source.id || 'app-select-' + ++_appSelectSequence) + '-control';
      button.setAttribute('role', 'combobox');
      button.setAttribute('aria-haspopup', 'listbox');
      button.setAttribute('aria-controls', 'app-select-list');
      button.setAttribute('aria-expanded', 'false');
      button.innerHTML =
        '<span></span><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
      button.addEventListener('click', function () {
        if (_appSelectSource === source) closeAppSelect();
        else openAppSelect(source);
      });
      button.addEventListener('keydown', function (event) {
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          openAppSelect(source, event.key === 'End' ? 'last' : event.key === 'Home' ? 'first' : 'selected');
        }
      });
      wrapper.appendChild(button);
      source.addEventListener('focus', function () {
        button.focus({ preventScroll: true });
      });
    }
    var trigger = wrapper.querySelector('.app-select-trigger');
    var text = source.selectedOptions[0]?.textContent || '请选择';
    if (trigger.firstElementChild.textContent !== text) trigger.firstElementChild.textContent = text;
    var labelText = appSelectLabel(source) + '：' + text;
    if (trigger.getAttribute('aria-label') !== labelText) trigger.setAttribute('aria-label', labelText);
    trigger.disabled = source.disabled;
    wrapper.hidden = source.hidden || source.style.display === 'none';
    if (_appSelectSource === source && (trigger.disabled || wrapper.hidden || !source.isConnected))
      closeAppSelect(false);
  });
}
function closeAppSelect(restoreFocus) {
  if (!_appSelectSource) return false;
  var trigger = _appSelectSource.closest('.app-select')?.querySelector('.app-select-trigger');
  _appSelectSource = null;
  var panel = $('app-select-list');
  transitionUiVisibility(panel, false, function () {
    panel.hidden = true;
  });
  if (trigger) {
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus !== false && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
  }
  return true;
}
function positionAppSelect() {
  if (!_appSelectSource) return;
  var trigger = _appSelectSource.closest('.app-select')?.querySelector('.app-select-trigger');
  if (!trigger || !trigger.getClientRects().length) {
    closeAppSelect(false);
    return;
  }
  var rect = trigger.getBoundingClientRect(),
    panel = $('app-select-list'),
    viewport = window.visualViewport;
  var top = viewport ? viewport.offsetTop : 0,
    bottom = top + (viewport ? viewport.height : innerHeight);
  if (document.body.classList.contains('keyboard-open')) {
    var usable = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--app-keyboard-viewport-height')
    );
    if (usable > 0) bottom = Math.min(bottom, top + usable);
  }
  var scrollBody = trigger.closest('.modal-body');
  if (scrollBody) {
    var bodyRect = scrollBody.getBoundingClientRect();
    if (rect.bottom <= bodyRect.top || rect.top >= bodyRect.bottom) {
      closeAppSelect(false);
      return;
    }
  }
  var width = Math.min(Math.max(rect.width, 200), innerWidth - 24);
  var below = bottom - rect.bottom - 12,
    above = rect.top - top - 12;
  var upward = below < Math.min(panel.scrollHeight, 220) && above > below;
  panel.style.width = width + 'px';
  panel.style.left = Math.max(12, Math.min(rect.left, innerWidth - width - 12)) + 'px';
  panel.style.maxHeight = Math.max(80, Math.min(300, (upward ? above : below) - 6)) + 'px';
  panel.style.top = (upward ? Math.max(top + 12, rect.top - panel.offsetHeight - 6) : rect.bottom + 6) + 'px';
}
function openAppSelect(source, edge) {
  if (source.disabled) return;
  closeAppSelect(false);
  var panel = $('app-select-list'),
    trigger = source.closest('.app-select').querySelector('.app-select-trigger');
  _appSelectSource = source;
  panel.replaceChildren();
  panel.setAttribute('aria-label', appSelectLabel(source));
  Array.from(source.children).forEach(function (child) {
    var options = child.tagName === 'OPTGROUP' ? Array.from(child.children) : [child];
    if (child.tagName === 'OPTGROUP') {
      var heading = document.createElement('div');
      heading.className = 'app-select-group';
      heading.textContent = child.label;
      panel.appendChild(heading);
    }
    options.forEach(function (option) {
      if (option.hidden) return;
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'app-select-option';
      row.dataset.optionIndex = String(option.index);
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      row.disabled = option.disabled || (child.tagName === 'OPTGROUP' && child.disabled);
      row.textContent = option.textContent;
      row.tabIndex = -1;
      row.addEventListener('click', function () {
        var changed = source.selectedIndex !== option.index;
        source.selectedIndex = option.index;
        closeAppSelect();
        if (changed) {
          source.dispatchEvent(new Event('input', { bubbles: true }));
          source.dispatchEvent(new Event('change', { bubbles: true }));
        }
        syncAppSelects(source.closest('.modal-overlay, .card-bgm-panel') || document);
      });
      panel.appendChild(row);
    });
  });
  if (!panel.children.length) {
    var empty = document.createElement('p');
    empty.className = 'app-select-empty';
    empty.textContent = '暂无可选项';
    panel.appendChild(empty);
  }
  transitionUiVisibility(panel, true, function () {
    panel.hidden = false;
  });
  trigger.setAttribute('aria-expanded', 'true');
  positionAppSelect();
  var rows = Array.from(panel.querySelectorAll('button:not(:disabled)'));
  var focus =
    edge === 'last'
      ? rows[rows.length - 1]
      : edge === 'first'
        ? rows[0]
        : rows.find(function (row) {
            return row.getAttribute('aria-selected') === 'true';
          }) || rows[0];
  if (focus) {
    focus.tabIndex = 0;
    focus.focus({ preventScroll: true });
    focus.scrollIntoView({ block: 'nearest' });
  }
}
function setupAppSelects() {
  if (_appSelectReady) return;
  _appSelectReady = true;
  document.querySelectorAll('.card-bgm-progress').forEach(function (input) {
    bindRangeGesture(input.parentElement, input);
  });
  document.querySelectorAll('.script-settings').forEach(function (panel) {
    bindRangeGesture(panel);
  });
  var panel = document.createElement('div');
  panel.id = 'app-select-list';
  panel.className = 'app-select-list';
  panel.setAttribute('role', 'listbox');
  panel.hidden = true;
  document.body.appendChild(panel);
  panel.addEventListener('keydown', function (event) {
    if (event.key === 'Tab') {
      closeAppSelect();
      return;
    }
    var rows = Array.from(panel.querySelectorAll('button:not(:disabled)'));
    var index = rows.indexOf(document.activeElement),
      next = index;
    if (event.key === 'ArrowDown') next = Math.min(rows.length - 1, index + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, index - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = rows.length - 1;
    else if (event.key.length === 1 && event.key !== ' ') {
      var found = rows.findIndex(function (row, i) {
        return i > index && row.textContent.toLowerCase().startsWith(event.key.toLowerCase());
      });
      if (found >= 0) next = found;
      else return;
    } else return;
    event.preventDefault();
    if (rows[next]) {
      rows.forEach(function (row) {
        row.tabIndex = -1;
      });
      rows[next].tabIndex = 0;
      rows[next].focus();
    }
  });
  document.addEventListener(
    'pointerdown',
    function (event) {
      if (!event.target.closest('.app-select, .app-select-list')) closeAppSelect(false);
    },
    true
  );
  ['change', 'click'].forEach(function (name) {
    document.addEventListener(
      name,
      function (event) {
        var scope =
          (event.target && event.target.closest && event.target.closest('.modal-overlay, .card-bgm-panel')) || document;
        queueMicrotask(function () {
          syncAppSelects(scope);
        });
      },
      true
    );
  });
  document.addEventListener(
    'scroll',
    function (event) {
      if (_appSelectSource && event.target !== panel) positionAppSelect();
    },
    true
  );
  window.addEventListener('resize', function () {
    closeAppSelect(false);
  });
  if (window.visualViewport)
    window.visualViewport.addEventListener('resize', function () {
      closeAppSelect(false);
    });
  var observer = new MutationObserver(function (records) {
    var openSource = _appSelectSource;
    var optionsChanged =
      openSource &&
      records.some(function (record) {
        return record.target === openSource || openSource.contains(record.target);
      });
    // A closed surface is enhanced when it opens (openModal / switchAppPage), so only shown ones follow mutations.
    var roots = new Set();
    records.forEach(function (record) {
      if (
        record.target.closest('select') ||
        Array.from(record.addedNodes).some(function (node) {
          return node.nodeType === 1 && (node.matches('select') || node.querySelector('select'));
        })
      ) {
        var root = record.target.closest('.modal-overlay, .card-bgm-panel');
        if (root && (root.classList.contains('open') || (root.classList.contains('card-bgm-panel') && !root.hidden)))
          roots.add(root);
      }
    });
    roots.forEach(function (root) {
      syncAppSelects(root);
    });
    if (roots.size && optionsChanged && _appSelectSource === openSource) openAppSelect(openSource);
  });
  document.querySelectorAll('.modal-overlay, .card-bgm-panel').forEach(function (modal) {
    observer.observe(modal, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['disabled', 'hidden', 'selected', 'label', 'style'],
    });
  });
  document.querySelectorAll('.modal-overlay.open').forEach(function (root) {
    syncAppSelects(root);
  });
}

// ===== Segments, option lists and sliders =====
// The same arrangement for fields shown another way: `data-control` on a select draws it as a segment bar
// or as a list in place, and a `data-slider-for` element draws a number field as a slider beside it. The
// native field keeps the value, options and events; callers that set it from code run syncVisualControls.
var _visualControls = new WeakMap();
function pickNativeOption(source, index) {
  if (source.disabled || source.options[index].disabled || source.selectedIndex === index) return;
  source.selectedIndex = index;
  source.dispatchEvent(new Event('input', { bubbles: true }));
  source.dispatchEvent(new Event('change', { bubbles: true }));
}
function moveRadioFocus(event, buttons, index, choose) {
  var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  var next = index + step;
  while (buttons[next] && buttons[next].disabled) next += step;
  if (!buttons[next]) return;
  choose(next);
  buttons[next].focus({ preventScroll: true });
}
// What a number field holds, kept within its limits; null while it is blank or half typed.
function numberFieldValue(input) {
  var value = input.valueAsNumber;
  return Number.isFinite(value) ? Math.max(Number(input.min), Math.min(Number(input.max), value)) : null;
}
function markRadioButtons(buttons, index) {
  buttons.forEach(function (button, position) {
    button.setAttribute('aria-checked', String(position === index));
    button.tabIndex = position === Math.max(0, index) ? 0 : -1;
  });
}
function createRadioGroup(source, className, optionClass) {
  var node = document.createElement('div');
  node.className = className;
  node.setAttribute('role', 'radiogroup');
  node.setAttribute('aria-label', appSelectLabel(source));
  source.classList.add('native-only');
  source.tabIndex = -1;
  source.setAttribute('aria-hidden', 'true');
  source.after(node);
  return {
    node: node,
    option: function (option) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = optionClass;
      button.setAttribute('role', 'radio');
      button.textContent = option.textContent;
      node.appendChild(button);
      return button;
    },
  };
}
// The coloured block glides to the chosen step, and can be held and dragged along the bar.
function createSegment(source) {
  var group = createRadioGroup(source, 'segment', ''),
    node = group.node,
    thumb = document.createElement('span'),
    hold = null,
    dragged = false;
  thumb.className = 'segment-thumb';
  node.appendChild(thumb);
  var buttons = Array.from(source.options).map(group.option);
  node.style.setProperty('--segment-count', buttons.length);
  function place(at) {
    thumb.style.translate = at * 100 + '% 0';
    markRadioButtons(buttons, Math.round(at));
  }
  function paint() {
    node.classList.toggle('is-disabled', source.disabled);
    buttons.forEach(function (button, index) {
      button.disabled = source.disabled || source.options[index].disabled;
    });
    if (!hold || !hold.moved) place(Math.max(0, source.selectedIndex));
  }
  function release(commit) {
    var held = hold;
    hold = null;
    node.classList.remove('is-dragging');
    if (!held || !held.moved) return;
    dragged = true;
    // The click that ends a drag lands on whatever is under the finger; it is not a choice of its own.
    setTimeout(function () {
      dragged = false;
    });
    if (commit) pickNativeOption(source, Math.round(held.at));
    paint();
  }
  node.addEventListener('pointerdown', function (event) {
    if (!source.disabled) hold = { x: event.clientX, at: source.selectedIndex, moved: false };
  });
  node.addEventListener('pointermove', function (event) {
    if (!hold) return;
    var step = thumb.offsetWidth,
      distance = event.clientX - hold.x;
    if (!hold.moved) {
      if (Math.abs(distance) < 6) return;
      // Grabbed away from the block, the block jumps under the finger first.
      var inside = hold.x - node.getBoundingClientRect().left - thumb.offsetLeft;
      hold.from = Math.max(0, Math.min(buttons.length - 1, Math.floor(inside / step)));
      hold.moved = true;
      node.setPointerCapture(event.pointerId);
      node.classList.add('is-dragging');
    }
    hold.at = Math.max(0, Math.min(buttons.length - 1, hold.from + distance / step));
    place(hold.at);
  });
  node.addEventListener('pointerup', function () {
    release(true);
  });
  node.addEventListener('pointercancel', function () {
    release(false);
  });
  buttons.forEach(function (button, index) {
    button.addEventListener('click', function () {
      if (!dragged) pickNativeOption(source, index);
      paint();
    });
    button.addEventListener('keydown', function (event) {
      moveRadioFocus(event, buttons, index, function (next) {
        pickNativeOption(source, next);
        paint();
      });
    });
  });
  return paint;
}
function createOptionList(source) {
  var group = createRadioGroup(source, 'choice-list', 'choice-option'),
    buttons = [],
    drawn = '';
  function draw() {
    group.node.replaceChildren();
    buttons = Array.from(source.options).map(function (option, index) {
      var button = group.option(option);
      button.disabled = source.disabled || option.disabled;
      button.addEventListener('click', function () {
        pickNativeOption(source, index);
        paint();
      });
      button.addEventListener('keydown', function (event) {
        moveRadioFocus(event, buttons, index, function (next) {
          pickNativeOption(source, next);
          paint();
        });
      });
      return button;
    });
  }
  function paint() {
    var options = JSON.stringify([
      source.disabled,
      Array.from(source.options, function (option) {
        return [option.textContent, option.disabled];
      }),
    ]);
    if (options !== drawn) draw();
    drawn = options;
    markRadioButtons(buttons, source.selectedIndex);
  }
  return paint;
}
// Chromium edits a range on touchstart, before pan-y can take the gesture. On touch screens the
// surrounding track handles the pointer; the native range still owns keys, accessibility and stepping.
function bindRangeGesture(track, fixedInput) {
  var hold;
  // A card may add or replace its own ranges at any time. Hit-test in the containing block instead
  // of wrapping the input: scripts depend on its siblings, labels and event listeners.
  function scriptRangeAt(event) {
    return Array.from(event.target.querySelectorAll('input[type="range"]')).find(function (range) {
      var rect = range.getBoundingClientRect();
      return event.clientX >= rect.left && event.clientX < rect.right &&
        event.clientY >= rect.top && event.clientY < rect.bottom && getComputedStyle(range).visibility === 'visible';
    });
  }
  track.addEventListener('pointerdown', function (event) {
    if (!event.isPrimary || event.button !== 0 || event.target.matches('input[type="range"]')) return;
    var input = fixedInput || scriptRangeAt(event);
    if (!input || input.disabled) return;
    if (!fixedInput) event.stopPropagation(); // The settings page must not start a swipe to another tab.
    hold = { input: input, id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false, changed: false };
    track.setPointerCapture(event.pointerId);
  });
  function move(event) {
    if (!hold || event.pointerId !== hold.id) return;
    var input = hold.input;
    if (input.disabled || !input.isConnected) return;
    if (!hold.dragging) {
      var dx = Math.abs(event.clientX - hold.x),
        dy = Math.abs(event.clientY - hold.y);
      if (Math.max(dx, dy) < PAGE_DECK_SLOP_PX) {
        if (event.type !== 'pointerup') return;
      } else if (dy >= dx) {
        hold = null;
        return;
      }
      hold.dragging = true;
      input.focus({ preventScroll: true });
    }
    var rect = input.getBoundingClientRect(),
      fraction = (event.clientX - rect.left) / rect.width,
      min = Number(input.min || 0),
      previous = input.value;
    input.valueAsNumber = min + fraction * (Number(input.max || 100) - min);
    if (input.value !== previous || track.classList.contains('is-unset')) {
      hold.changed = true;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  track.addEventListener('pointermove', move);
  track.addEventListener('pointerup', function (event) {
    move(event);
    if (!hold || event.pointerId !== hold.id) return;
    var input = hold.input;
    if (hold.changed && !input.disabled && input.isConnected) input.dispatchEvent(new Event('change', { bubbles: true }));
    hold = null;
  });
  track.addEventListener('lostpointercapture', function (event) {
    if (hold && event.pointerId === hold.id) hold = null;
  });
}
// data-stops lists fixed values, 0 last for "no limit"; otherwise data-step walks the field's own range.
// data-max caps the walk of a field without a limit of its own.
// data-rest is where the slider stands while the field is blank; data-center fills outward from the middle.
function createSlider(node, source) {
  var stops = node.dataset.stops ? node.dataset.stops.split(',').map(Number) : null,
    centered = 'center' in node.dataset,
    input = document.createElement('input'),
    track = document.createElement('div');
  track.className = 'slider-track';
  track.innerHTML = '<div class="slider-rail"><div class="slider-fill"></div></div>';
  input.type = 'range';
  input.setAttribute('aria-label', (source.getAttribute('aria-label') || '') + '滑条');
  node.append(track, input);
  bindRangeGesture(node, input);
  function position(value) {
    if (!stops) return source.value === '' ? Number(node.dataset.rest) : value;
    var index = stops.findIndex(function (stop) {
      return !stop || stop >= value;
    });
    return value ? index : stops.length - 1;
  }
  input.addEventListener('input', function () {
    source.value = String(stops ? stops[input.value] || '' : Number(input.value));
    source.dispatchEvent(new Event('input', { bubbles: true }));
    playSound('notch');
    paint();
  });
  input.addEventListener('change', function (event) {
    event.stopPropagation();
    source.dispatchEvent(new Event('change', { bubbles: true }));
  });
  function paint() {
    var min = stops ? 0 : Number(node.dataset.min || source.min),
      max = stops ? stops.length - 1 : Number(node.dataset.max || source.max),
      value = Number(source.value),
      at = Math.max(min, Math.min(max, position(value))),
      share = ((at - min) / (max - min)) * 100,
      zero = centered ? 50 : 0;
    input.min = String(min);
    input.max = String(max);
    input.disabled = source.disabled;
    input.step = stops ? '1' : node.dataset.step;
    input.value = String(at);
    input.setAttribute('aria-valuetext', source.value || source.placeholder);
    node.style.setProperty('--slider-from', Math.min(share, zero) + '%');
    node.style.setProperty('--slider-to', Math.max(share, zero) + '%');
    node.classList.toggle('is-unset', source.value === '');
    node.classList.toggle('is-negative', centered && share < 50);
  }
  source.addEventListener('input', paint);
  return paint;
}
// A key stays dots until its eye is pressed, and is dots again once the field is out of sight (its row folded, its page
// or the app left, scrolled away) or holds a key the user did not type there, such as another saved one.
function createSecretField(input) {
  var field = document.createElement('div'),
    button = document.createElement('button'),
    known = input.value;
  function hide() {
    show(false);
  }
  function show(shown) {
    input.type = shown ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(shown));
    button.innerHTML = uiIcon(shown ? 'eye-off' : 'eye');
    document[shown ? 'addEventListener' : 'removeEventListener']('visibilitychange', hide);
  }
  field.className = 'secret-field';
  button.type = 'button';
  button.className = 'btn icon text';
  button.setAttribute('aria-label', '显示 ' + input.getAttribute('aria-label'));
  input.spellcheck = false;
  input.autocapitalize = 'none';
  input.before(field);
  field.append(input, button);
  hide();
  button.addEventListener('click', function () {
    show(input.type === 'password');
  });
  input.addEventListener('input', function () {
    known = input.value;
  });
  new IntersectionObserver(function (entries) {
    if (!entries[entries.length - 1].isIntersecting) hide();
  }).observe(input);
  return function () {
    if (input.value === known) return;
    known = input.value;
    hide();
  };
}
function syncVisualControls(root) {
  root = root || document;
  root
    .querySelectorAll('select[data-control=segment],select[data-control=options],input[data-control=secret],[data-slider-for]')
    .forEach(function (node) {
      if (!_visualControls.has(node)) {
        var kind = node.dataset.control;
        _visualControls.set(
          node,
          kind === 'segment'
            ? createSegment(node)
            : kind === 'options'
              ? createOptionList(node)
              : kind === 'secret'
                ? createSecretField(node)
                : createSlider(node, $(node.dataset.sliderFor))
        );
      }
      _visualControls.get(node)();
    });
}
// A field folded to one line: its name and current value, which syncFieldRows (13) keeps up to date.
function fieldRowHtml(label, controlId, body, open) {
  return (
    '<details class="fg field-row"' +
    (open ? ' open' : '') +
    '><summary><span class="field-row-name">' +
    esc(label) +
    '</span><span class="field-row-value" data-value-of="' +
    escAttr(controlId) +
    '"></span></summary><div class="field-row-body">' +
    body +
    '</div></details>'
  );
}
