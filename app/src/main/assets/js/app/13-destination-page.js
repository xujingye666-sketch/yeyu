// ===== Destination pages =====
// What the settings, presets and memory pages share, the sidebar's lists among them: categories turned sideways, rows that show their
// field's value, and a save bar that is up only while something is unsaved. The pages own every value.

// ----- Categories -----
// One strip holds a page's categories side by side. A tap on a tab and a finger's swipe both end in the same
// turn the bottom navigation makes, on the same step and curve.
var PAGE_DECK_SLOP_PX = 8,
  PAGE_DECK_FLICK_PX_PER_MS = 0.25,
  _pageDecks = new Map();
function pageDeck(id) {
  return _pageDecks.get(id);
}
function createPageDeck(id, turned) {
  var page = $(id),
    strip = page.querySelector('.page-strip'),
    line = page.querySelector('.page-category-line'),
    tabs = Array.from(page.querySelectorAll('.page-categories > [role=tab]')),
    leaves = Array.from(strip.children),
    index = 0,
    hold = null;
  // Positions are counted in categories and written in percent, so a page of any width stays in place.
  function place(at) {
    strip.style.translate = -at * 100 + '%';
    line.style.translate = at * 100 + '%';
  }
  function drawnAt() {
    return -(parseFloat(getComputedStyle(strip).translate) || 0) / 100;
  }
  function mark() {
    tabs.forEach(function (tab, position) {
      tab.setAttribute('aria-selected', String(position === index));
      tab.tabIndex = position === index ? 0 : -1;
      leaves[position].inert = position !== index;
    });
  }
  function show(next, instant) {
    var from = drawnAt(),
      changed = next !== index;
    finishUiMotion(strip);
    index = next;
    place(index);
    mark();
    if (!instant && from !== index)
      runUiMotion(
        strip,
        [
          { node: strip, frames: [{ translate: -from * 100 + '%' }, { translate: -index * 100 + '%' }] },
          { node: line, frames: [{ translate: from * 100 + '%' }, { translate: index * 100 + '%' }] },
        ],
        '--motion-panel',
        null,
        '--motion-panel-ease'
      );
    if (changed && turned) turned(index);
  }
  function release(event) {
    if (!hold || event.pointerId !== hold.pointerId) return;
    var held = hold;
    hold = null;
    if (!held.moved) return;
    var at = drawnAt(),
      last = leaves.length - 1,
      // Speed over the last moments only: a finger that stopped before lifting is placing, not flicking.
      first = held.trail.find(function (point) {
        return event.timeStamp - point.time < 80;
      }),
      speed = first && event.timeStamp > first.time ? (first.x - event.clientX) / (event.timeStamp - first.time) : 0,
      flicked = event.type === 'pointerup' && Math.abs(speed) > PAGE_DECK_FLICK_PX_PER_MS,
      next = flicked ? (speed > 0 ? Math.ceil(at) : Math.floor(at)) : Math.round(at);
    show(Math.max(0, Math.min(last, next)));
  }
  strip.addEventListener('pointerdown', function (event) {
    // Controls that are dragged sideways themselves keep the gesture.
    if (event.pointerType === 'mouse' || !event.isPrimary || event.target.closest('.segment, .slider, .tag-chips'))
      return;
    hold = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      trail: [{ x: event.clientX, time: event.timeStamp }],
    };
  });
  strip.addEventListener('pointermove', function (event) {
    if (!hold || event.pointerId !== hold.pointerId) return;
    var across = event.clientX - hold.x;
    if (!hold.moved) {
      var down = Math.abs(event.clientY - hold.y);
      if (Math.max(Math.abs(across), down) < PAGE_DECK_SLOP_PX) return;
      // A row lifted for reordering, or a scroll, owns the finger from here on.
      if (down >= Math.abs(across) || strip.querySelector('.is-reordering')) {
        hold = null;
        return;
      }
      hold.from = drawnAt();
      // The strip starts from under the finger, a hair off so that the shortest flick still has a side.
      hold.x += Math.sign(across) * (PAGE_DECK_SLOP_PX - 1);
      hold.moved = true;
      across = event.clientX - hold.x;
      closeAppSelect(false);
      finishUiMotion(strip);
      strip.setPointerCapture(event.pointerId);
    }
    var at = hold.from - across / strip.offsetWidth,
      edge = Math.max(0, Math.min(leaves.length - 1, at));
    place(edge + (at - edge) * 0.3);
    hold.trail.push({ x: event.clientX, time: event.timeStamp });
    if (hold.trail.length > 12) hold.trail.shift();
  });
  strip.addEventListener('pointerup', release);
  strip.addEventListener('pointercancel', release);
  tabs.forEach(function (tab, position) {
    tab.addEventListener('click', function () {
      show(position);
    });
    tab.addEventListener('keydown', function (event) {
      var next = tabs[position + ({ ArrowRight: 1, ArrowLeft: -1 }[event.key] || 0)];
      if (!next || next === tab) return;
      event.preventDefault();
      show(tabs.indexOf(next));
      next.focus({ preventScroll: true });
    });
  });
  page.style.setProperty('--category-count', tabs.length);
  mark();
  var deck = {
    show: show,
    index: function () {
      return index;
    },
  };
  _pageDecks.set(id, deck);
  return deck;
}

// ----- Read-outs -----
function setTextIfChanged(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}
function fieldControlText(control) {
  var value = control.value;
  if (control.tagName === 'SELECT') {
    var option = control.selectedOptions[0];
    return option ? option.textContent.replace('（默认）', '') : '请选择';
  }
  if (control.dataset.control === 'secret') return value ? '已填写' : '未填写';
  var shipped = control.tagName === 'TEXTAREA' ? promptFieldDefault(control.id) : null;
  if (shipped != null) return value.trim() === shipped.trim() ? '默认' : value.trim() ? '已修改' : '已清空';
  return value.trim() || control.dataset.empty || '未填写';
}
function syncFieldRows(root) {
  syncVisualControls(root);
  root.querySelectorAll('[data-value-of]').forEach(function (node) {
    var control = $(node.dataset.valueOf);
    if (control) setTextIfChanged(node, fieldControlText(control));
  });
}
// Runs sync once per frame after anything on the page may have changed. Buttons that add, remove or detect
// redraw their part of the form, some after a dialog or a request, which only the observer sees.
function watchPage(page, sync) {
  var frame = 0;
  function schedule() {
    if (frame || !page.classList.contains('open')) return;
    frame = requestAnimationFrame(function () {
      frame = 0;
      sync();
    });
  }
  page.addEventListener('input', schedule);
  page.addEventListener('change', schedule);
  page.addEventListener('click', schedule);
  new MutationObserver(schedule).observe(page, { childList: true, subtree: true });
}
// Dialogs whose fields fold to rows as well; opening one fills them in (14).
function setupFieldRowDialogs() {
  ['create-modal', 'wheel-manager-modal', 'expressions-modal', 'speech-settings-modal', 'wb-category-settings-modal'].forEach(function (id) {
    watchPage($(id), function () {
      syncFieldRows($(id));
    });
  });
}

// ----- Save bar -----
var _saveBarTimers = new WeakMap();
function pageSaveBar(id) {
  return $(id).querySelector('.save-bar');
}
// note says what is unsaved; '' when nothing is.
function syncSaveBar(id, note) {
  var bar = pageSaveBar(id);
  if (note) {
    clearTimeout(_saveBarTimers.get(bar));
    _saveBarTimers.delete(bar);
    setTextIfChanged(bar.querySelector('.primary'), '保存');
    setTextIfChanged(bar.querySelector('.save-bar-note'), note);
  }
  bar.classList.toggle('is-saved', _saveBarTimers.has(bar));
  bar.classList.toggle('is-open', !!note || _saveBarTimers.has(bar));
}
// While a write runs the page holds what is being saved, so it can be neither sent again nor taken back.
function lockSaveBar(id, locked) {
  pageSaveBar(id)
    .querySelectorAll('.btn')
    .forEach(function (button) {
      button.disabled = locked;
    });
}
// The bar confirms on its own button, then folds away; sync brings it back when more is unsaved by then.
function confirmSaveBar(id, sync) {
  var bar = pageSaveBar(id);
  if (!bar.classList.contains('is-open')) return;
  clearTimeout(_saveBarTimers.get(bar));
  _saveBarTimers.set(
    bar,
    setTimeout(function () {
      _saveBarTimers.delete(bar);
      bar.classList.remove('is-saved', 'is-open');
      sync();
    }, 900)
  );
  bar.querySelector('.save-bar-note').textContent = '';
  bar.querySelector('.primary').innerHTML = uiIcon('i-check') + '已保存';
}
