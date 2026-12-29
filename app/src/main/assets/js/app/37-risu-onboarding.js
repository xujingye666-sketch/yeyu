// What a Risu card asks before its story begins: a short form, or a page of the card's own. The answers become chat
// variables of the current conversation. Follows upstream's onboarding.ts, OnboardingModal.svelte and
// OnboardingFloatingButton.svelte; docs/RISU_REFERENCE.md lists what differs from upstream.
var RISU_ONBOARDING_MODAL = 'risu-onboarding-modal',
  RISU_ONBOARDING_PAGE_STYLE =
    'html{height:100%;overflow:hidden auto;overscroll-behavior:contain;scrollbar-width:none}' +
    'html::-webkit-scrollbar{display:none}body{overflow:visible}#risu-root{display:flow-root}' +
    'html[data-yeyu-bare] #risu-root{min-height:100vh}html[data-yeyu-bare][data-yeyu-bar] #risu-root{padding-bottom:88px}' +
    'html:not([data-yeyu-bare]) #risu-root{padding:4px 18px 18px}:where(input,select,textarea){scroll-margin:24px}',
  RISU_ONBOARDING_BUTTON_STYLE =
    'body{overflow:hidden}#risu-root{display:flow-root;width:max-content;max-width:260px;max-height:160px;overflow:hidden}',
  // What the open dialog shows; null while it is closed.
  _risuOnboardingView = null,
  // Answers the conversation does not hold yet, by session: those of a form closed halfway, and what could not be saved.
  _risuOnboardingDrafts = new WeakMap();

// The card's onboarding as upstream reads it, or null when it is off or has nothing to show.
function risuOnboarding(char) {
  var raw = isRisuCharacter(char) && risuCardSources(char).card.onboarding;
  if (!raw || typeof raw !== 'object' || raw.enabled !== true) return null;
  function text(value) {
    return typeof value === 'string' ? value : '';
  }
  function rows(value) {
    return (Array.isArray(value) ? value : []).filter(function (row) {
      return row && typeof row === 'object';
    });
  }
  var page = raw.mode === 'html',
    result = {
      title: text(raw.title).trim() || '开场引导',
      description: text(raw.description),
      html: page ? text(raw.html) : '',
      bare: page && raw.fullCustomHTML === true,
      button: raw.floatingButton === true,
      buttonHtml: text(raw.floatingButtonHTML).trim(),
      // A question without a variable has nowhere to put its answer and is not shown.
      questions: rows(page ? [] : raw.questions)
        .filter(function (question) {
          return text(question.varName);
        })
        .map(function (question) {
          return {
            name: question.varName,
            type: question.type === 'multiple' || question.type === 'text' ? question.type : 'single',
            title: text(question.title) || question.varName,
            description: text(question.description),
            placeholder: text(question.placeholder),
            required: question.required === true,
            options: rows(question.options).map(function (option) {
              return {
                label: text(option.label) || text(option.value),
                value: text(option.value) || text(option.label),
              };
            }),
          };
        }),
    };
  return (page ? result.html.trim() : result.questions.length) ? result : null;
}
function risuOnboardingPending(char, session) {
  return !!session && !(session.risu && session.risu.onboardingDone) && !!risuOnboarding(char);
}
// Several choices are stored as a JSON array, the form CBS array macros read.
function risuOnboardingChoices(value) {
  if (!value) return [];
  try {
    var parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // Not a list: one plain value.
  }
  return [value];
}
function risuToggleOnboardingChoice(current, value) {
  var values = risuOnboardingChoices(current),
    index = values.indexOf(value);
  if (index < 0) values.push(value);
  else values.splice(index, 1);
  return JSON.stringify(values);
}
// The value a variable has in the open dialog, else in the conversation, else by the card's default.
function risuOnboardingValue(view, name) {
  if (name in view.values) return view.values[name];
  var saved = ((view.session.risu && view.session.risu.scriptstate) || {})['$' + name],
    value = saved == null ? risuDefaultVariables(view.char)[name] : String(saved);
  return value === 'null' ? undefined : value;
}
// Writes the unsaved values, one transaction after another; `done` also settles the onboarding.
function risuSaveOnboarding(view, done) {
  view.saving = view.saving
    .catch(function () {})
    .then(async function () {
      var names = Array.from(view.unsaved);
      if (!names.length && !done) return;
      view.unsaved.clear();
      try {
        await risuWithExecution(view.char, view.session, {}, function (context) {
          names.forEach(function (name) {
            context.setVar(name, view.values[name]);
          });
          if (done) context.completeOnboarding();
        });
      } catch (error) {
        names.forEach(function (name) {
          view.unsaved.add(name);
        });
        throw error;
      }
      if (done) syncRisuOnboarding();
      risuShowConversationChange(view.char, view.session);
    });
  return view.saving;
}
// Keeps the unsaved values for the next opening, unless a later one has left its own.
function risuKeepOnboardingDraft(view) {
  if (!view.unsaved.size || _risuOnboardingDrafts.has(view.session)) return;
  var draft = Object.create(null);
  view.unsaved.forEach(function (name) {
    draft[name] = view.values[name];
  });
  _risuOnboardingDrafts.set(view.session, draft);
}
// Saves what a closed dialog leaves behind.
function risuSettleOnboarding(view, done) {
  risuSaveOnboarding(view, done).catch(function (error) {
    risuKeepOnboardingDraft(view);
    risuScriptError(error);
  });
}
function risuFinishOnboarding(view) {
  view.settled = true;
  closeModal(RISU_ONBOARDING_MODAL);
  risuSettleOnboarding(view, true);
}
function skipRisuOnboarding() {
  var view = _risuOnboardingView;
  if (view) risuFinishOnboarding(view);
}
function finishRisuOnboarding() {
  var view = _risuOnboardingView;
  if (!view || (view.form && !view.form.complete())) return;
  if (view.form) view.unsaved = new Set(Object.keys(view.values));
  risuFinishOnboarding(view);
}
registerModalClose(RISU_ONBOARDING_MODAL, {
  onClose: function () {
    var view = _risuOnboardingView;
    _risuOnboardingView = null;
    if (!view) return;
    _risuOnboardingDrafts.delete(view.session);
    if (view.settled) return;
    if (view.form) _risuOnboardingDrafts.set(view.session, view.values);
    else if (view.abandoned) risuKeepOnboardingDraft(view);
    // A page writes as it is used; this is text still being typed.
    else if (view.unsaved.size) risuSettleOnboarding(view, false);
  },
  afterHide: function () {
    var modal = $(RISU_ONBOARDING_MODAL);
    // The page goes with the dialog, and with it whatever it plays or holds.
    Promise.allSettled(
      modal.getAnimations({ subtree: true }).map(function (animation) {
        return animation.finished;
      })
    ).then(function () {
      if (!_risuOnboardingView) $('risu-onboarding-body').replaceChildren();
    });
  },
});
function openRisuOnboarding() {
  var char = getChar(),
    session = char && getActiveSession(char.id),
    onboarding = session && risuOnboarding(char);
  if (!onboarding) return;
  closeChatTools();
  // A reply on its way was asked for with the answers as they are.
  if (blockDuringGenerationOrPostCommit('填写开场引导', session)) return;
  var modal = $(RISU_ONBOARDING_MODAL),
    draft = Object.assign(Object.create(null), _risuOnboardingDrafts.get(session)),
    view = {
      char: char,
      session: session,
      onboarding: onboarding,
      values: draft,
      unsaved: new Set(onboarding.html ? Object.keys(draft) : []),
      saving: Promise.resolve(),
      form: null,
    };
  _risuOnboardingView = view;
  $('risu-onboarding-title').textContent = onboarding.title;
  modal.classList.toggle('is-page', !!onboarding.html);
  modal.classList.toggle('is-bare', onboarding.bare);
  modal.classList.remove('is-shown', 'is-self-contained');
  $('risu-onboarding-body').replaceChildren();
  openModal(RISU_ONBOARDING_MODAL);
  if (onboarding.html) risuShowOnboardingPage(view);
  else view.form = risuOnboardingForm(view);
}
// A conversation that has just begun asks at once; closed unanswered, it asks from the bar above the composer.
function offerRisuOnboarding(char, session) {
  // A cleared conversation is the same session with a new story.
  _risuOnboardingDrafts.delete(session);
  if (getChar() !== char || getActiveSession(char.id) !== session || !session.greetingChosen) return;
  if (risuOnboardingPending(char, session)) openRisuOnboarding();
}

// The form. Its answers stay in the dialog until it is finished.
var risuOnboardingForm = (function () {
  var MISSING = { single: '请选一个', multiple: '至少选一个', text: '请填写' };
  function answered(view, question) {
    var value = view.values[question.name];
    return question.type === 'multiple' ? risuOnboardingChoices(value).length > 0 : !!value && !!value.trim();
  }
  function choices(view, question, changed) {
    var multiple = question.type === 'multiple',
      list = risuElement('div', 'choice-list');
    list.setAttribute('role', multiple ? 'group' : 'radiogroup');
    question.options.forEach(function (option) {
      var button = risuElement('button', 'choice-option', option.label);
      button.type = 'button';
      button.value = option.value;
      button.setAttribute('role', multiple ? 'checkbox' : 'radio');
      button.addEventListener('click', function () {
        view.values[question.name] = multiple
          ? risuToggleOnboardingChoice(view.values[question.name], option.value)
          : option.value;
        changed();
      });
      list.append(button);
    });
    return list;
  }
  function field(view, question, changed) {
    var input = risuElement('input');
    input.type = 'text';
    input.placeholder = question.placeholder;
    input.addEventListener('input', function () {
      view.values[question.name] = input.value;
      changed();
    });
    return input;
  }
  return function risuOnboardingForm(view) {
    var body = $('risu-onboarding-body'),
      asked = false,
      rows;
    function sync() {
      rows.forEach(function (row) {
        var value = view.values[row.question.name];
        if (row.question.type === 'text') {
          if (row.control.value !== (value || '')) row.control.value = value || '';
        } else
          Array.from(row.control.children).forEach(function (button) {
            var on =
              row.question.type === 'multiple'
                ? risuOnboardingChoices(value).includes(button.value)
                : value === button.value;
            button.setAttribute('aria-checked', String(on));
          });
        row.missing.hidden = !asked || !row.question.required || answered(view, row.question);
      });
    }
    if (view.onboarding.description) body.append(risuElement('p', 'hint ui-intro', view.onboarding.description));
    rows = view.onboarding.questions.map(function (question, index) {
      var section = risuElement('section', 'onboarding-question'),
        title = risuElement('h3', 'ui-group-title', question.title),
        control = (question.type === 'text' ? field : choices)(view, question, sync),
        missing = risuElement('p', 'onboarding-missing', MISSING[question.type]),
        notes = [question.required && '必答', question.type === 'multiple' && '可多选'].filter(Boolean).join('，'),
        current = risuOnboardingValue(view, question.name);
      if (current !== undefined) view.values[question.name] = current;
      title.id = 'risu-onboarding-question-' + index;
      if (notes) title.append(risuElement('small', '', notes));
      control.setAttribute('aria-labelledby', title.id);
      missing.setAttribute('role', 'alert');
      section.append(title);
      if (question.description) section.append(risuElement('p', 'hint', question.description));
      section.append(control, missing);
      body.append(section);
      return { question: question, section: section, control: control, missing: missing };
    });
    sync();
    body.scrollTop = 0;
    return {
      // Whether every required question has its answer; the first that lacks one comes into view.
      complete: function () {
        asked = true;
        sync();
        var first = rows.find(function (row) {
          return !row.missing.hidden;
        });
        if (first) first.section.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return !first;
      },
    };
  };
})();

// The card's own page, in a scriptless frame like its messages. What is chosen there is written at once and the page
// is rendered again with it.
var risuShowOnboardingPage = (function () {
  var NAME = 'risu-change-var-name',
    VALUE = 'risu-change-var-value',
    MODE = 'risu-change-var-mode',
    ACTION = 'risu-onboarding-action',
    ACTIONS = ['done', 'skip', 'close'];
  function isControl(element) {
    return /^(?:INPUT|SELECT|TEXTAREA)$/.test(element.tagName);
  }
  function isMark(element) {
    return element.tagName === 'INPUT' && (element.type === 'checkbox' || element.type === 'radio');
  }
  // What a marked checkbox or radio button stands for.
  function markValue(element) {
    return element.getAttribute(VALUE) ?? (element.type === 'checkbox' ? '1' : element.value);
  }
  function write(view, name, value) {
    view.values[name] = value;
    view.unsaved.add(name);
  }
  // Marks the chosen elements with the class `selected`; `fill` also brings form controls to their variables.
  function syncPage(view, fill) {
    view.root.querySelectorAll('[' + NAME + ']').forEach(function (element) {
      var name = element.getAttribute(NAME),
        value = name ? risuOnboardingValue(view, name) : undefined,
        own = element.getAttribute(VALUE) || '';
      if (!name) return;
      if (!isControl(element))
        element.classList.toggle(
          'selected',
          value !== undefined &&
            (element.getAttribute(MODE) === 'toggle' ? risuOnboardingChoices(value).includes(own) : value === own)
        );
      else if (!fill || value === undefined) return;
      else if (isMark(element)) element.checked = value === markValue(element);
      else if (element.value !== value) element.value = value;
    });
  }
  // A dialog is as tall as its page as far as the screen allows; a bare page always has the whole screen.
  function measure(view) {
    if (!view.onboarding.bare) view.frame.style.flexBasis = Math.ceil(view.root.getBoundingClientRect().height) + 'px';
  }
  // Brings what depends on the page up to date after it was rendered.
  function settlePage(view) {
    syncPage(view, true);
    // A page with a way out of its own needs none from the app.
    var contained = !!view.root.querySelector(
      ACTIONS.map(function (action) {
        return '[' + ACTION + '="' + action + '" i]';
      }).join()
    );
    $(RISU_ONBOARDING_MODAL).classList.toggle('is-self-contained', contained);
    view.frame.contentDocument.documentElement.toggleAttribute('data-yeyu-bar', !contained);
    measure(view);
  }
  function show(view, html) {
    view.html = html;
    if (!view.frame) return mount(view);
    if (!view.root) return;
    var scroller = view.frame.contentDocument.scrollingElement,
      top = scroller.scrollTop;
    if (!risuFillCardFrame(view.frame, html)) return;
    settlePage(view);
    scroller.scrollTop = top;
  }
  function render(view) {
    var turn = (view.turn = (view.turn || 0) + 1),
      images = new Set();
    function current() {
      return _risuOnboardingView === view && view.turn === turn;
    }
    return risuCardPageSource(view.onboarding.html, view.char, view.session, {
      isCurrent: current,
      imageAssets: images,
    })
      .then(function (resolved) {
        if (current()) show(view, risuPrepareFrameHtml(resolved.text, 'assistant', true));
      })
      .finally(function () {
        releaseStoredImageDisplayReads(images);
      });
  }
  function change(view) {
    syncPage(view, false);
    risuSaveOnboarding(view, false)
      .then(function () {
        if (_risuOnboardingView === view) return render(view);
      })
      .catch(risuScriptError);
  }
  function onClick(view, event) {
    var target = event.target,
      bound = target.closest('[' + NAME + ']'),
      actor = target.closest('[' + ACTION + ']'),
      action = actor && actor.getAttribute(ACTION).toLowerCase(),
      name = bound && !isControl(bound) && bound.getAttribute(NAME),
      link = target.closest('a');
    if (name) {
      var value = bound.getAttribute(VALUE) || '';
      write(
        view,
        name,
        bound.getAttribute(MODE) === 'toggle'
          ? risuToggleOnboardingChoice(risuOnboardingValue(view, name), value)
          : value
      );
    }
    if (name || link || ACTIONS.includes(action)) event.preventDefault();
    if (action === 'done' || action === 'skip') risuFinishOnboarding(view);
    else if (action === 'close') closeModal(RISU_ONBOARDING_MODAL);
    else if (name) change(view);
    else if (link) risuOpenFrameLink(link);
  }
  // Takes over what a form control holds; false when it is not bound to a variable.
  function takeControl(view, element) {
    var name = isControl(element) && element.getAttribute(NAME);
    if (!name) return false;
    if (!isMark(element)) write(view, name, element.value);
    else if (element.checked) write(view, name, markValue(element));
    else if (element.type === 'checkbox') write(view, name, '0');
    return true;
  }
  function bind(view) {
    var doc = view.frame.contentDocument;
    doc.documentElement.toggleAttribute('data-yeyu-bare', view.onboarding.bare);
    view.root = doc.getElementById('risu-root');
    doc.addEventListener('click', onClick.bind(null, view));
    doc.addEventListener('input', function (event) {
      if (takeControl(view, event.target)) syncPage(view, false);
    });
    doc.addEventListener('change', function (event) {
      if (takeControl(view, event.target)) change(view);
    });
    doc.addEventListener('submit', function (event) {
      event.preventDefault();
    });
    doc.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeModal(RISU_ONBOARDING_MODAL);
    });
    // The keyboard leaves the page less room; what is being typed stays in sight.
    doc.defaultView.addEventListener('resize', function () {
      if (keyboardEditableElement(doc.activeElement)) doc.activeElement.scrollIntoView({ block: 'nearest' });
    });
    new ResizeObserver(function () {
      if (_risuOnboardingView === view) measure(view);
    }).observe(view.root);
    risuFillCardFrame(view.frame, view.html);
    settlePage(view);
    $(RISU_ONBOARDING_MODAL).classList.add('is-shown');
  }
  function mount(view) {
    var theme = getComputedStyle(document.documentElement);
    view.frame = risuCardFrame({
      className: 'risu-onboarding-page',
      title: view.onboarding.title,
      host: $('risu-onboarding-body'),
      style:
        RISU_ONBOARDING_PAGE_STYLE +
        (':where(a){color:' + theme.getPropertyValue('--accent-ink') + '}') +
        (':where(input){accent-color:' + theme.getPropertyValue('--accent') + '}'),
      html: view.html,
      ready: function () {
        if (_risuOnboardingView === view) bind(view);
      },
    });
  }
  return function risuShowOnboardingPage(view) {
    render(view).catch(function (error) {
      if (_risuOnboardingView === view) closeModal(RISU_ONBOARDING_MODAL);
      risuScriptError(error);
    });
  };
})();
// A scriptless frame holding `html` in the look of `host`. It is connected before it navigates (see risuMountFrame),
// and its first document carries the page, so the pictures in it count as used from the start.
function risuCardFrame(options) {
  var frame = document.createElement('iframe'),
    own = '<style data-yeyu-own>' + options.style + '</style>';
  frame.className = 'risu-onboarding-frame ' + options.className;
  frame.setAttribute('sandbox', 'allow-same-origin allow-forms');
  frame.setAttribute('allowtransparency', 'true');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.setAttribute('title', options.title);
  frame._risuHtml = options.html;
  frame.addEventListener('load', function () {
    var doc = frame.contentDocument;
    if (!frame.isConnected || !doc || doc.URL === 'about:blank' || frame._risuReady) return;
    // The theme may have changed while it loaded.
    risuApplyFrameAppearance(frame, risuFrameAppearance(options.host), false);
    doc.head.append(doc.querySelector('style[data-yeyu-own]'));
    risuBindFrameImages(frame);
    options.ready();
    frame._risuReady = true;
  });
  options.host.append(frame);
  frame.srcdoc = risuFrameDocument(own + options.html, false, risuFrameAppearance(options.host));
  return frame;
}
// Renders `html` in a loaded frame; false when it already shows it.
function risuFillCardFrame(frame, html) {
  if (frame._risuHtml === html) return false;
  frame._risuHtml = html;
  frame.contentDocument.getElementById('risu-root').innerHTML = html;
  risuBindFrameImages(frame);
  return true;
}

// The ways back to the onboarding: the bar while it waits, the tool menu, and the button the card asks for.
function syncRisuOnboarding() {
  var char = getChar(),
    session = char && getActiveSession(char.id),
    onboarding = session && risuOnboarding(char),
    view = _risuOnboardingView;
  $('risu-onboarding-bar').hidden = !onboarding || !risuOnboardingPending(char, session);
  $('risu-onboarding-item').hidden = !onboarding;
  $('risu-onboarding-shortcut').hidden = !onboarding || !onboarding.button || !!onboarding.buttonHtml;
  if (onboarding) $('risu-onboarding-bar-title').textContent = onboarding.title;
  if (view && (view.char !== char || view.session !== session)) {
    view.abandoned = true;
    closeModal(RISU_ONBOARDING_MODAL);
  }
  if ($('risu-onboarding-float')._risuOwner !== risuDisplaySyncOwner(char, session)) risuClearOnboardingButton();
}
function risuClearOnboardingButton() {
  var button = $('risu-onboarding-float');
  button.hidden = true;
  button.replaceChildren();
  button._risuOwner = '';
}
// A button the card draws itself, rendered again with every display sync. Its failure is told once and leaves the
// messages alone.
async function risuSyncOnboardingButton(char, session, current, imageAssets) {
  var onboarding = risuOnboarding(char),
    html = onboarding && onboarding.button ? onboarding.buttonHtml : '';
  if (!html) return risuClearOnboardingButton();
  try {
    var resolved = await risuCardPageSource(html, char, session, { isCurrent: current, imageAssets: imageAssets });
    if (current())
      risuShowOnboardingButton(
        risuPrepareFrameHtml(resolved.text, 'assistant', true),
        onboarding.title,
        risuDisplaySyncOwner(char, session)
      );
  } catch (error) {
    if (current()) risuScriptErrors([error], risuDisplayErrorsTold(session));
  }
}
function risuShowOnboardingButton(html, title, owner) {
  var button = $('risu-onboarding-float'),
    frame = button.querySelector('iframe');
  button._risuOwner = owner;
  button._risuHtml = html;
  button.setAttribute('aria-label', title);
  button.hidden = false;
  if (frame) {
    if (frame._risuReady) risuFillCardFrame(frame, html);
    return;
  }
  frame = risuCardFrame({
    className: 'risu-onboarding-face',
    title: title,
    host: button,
    style: RISU_ONBOARDING_BUTTON_STYLE,
    html: html,
    ready: function () {
      var root = frame.contentDocument.getElementById('risu-root');
      risuFillCardFrame(frame, button._risuHtml);
      new ResizeObserver(function () {
        var box = root.getBoundingClientRect();
        Object.assign(button.style, { width: Math.ceil(box.width) + 'px', height: Math.ceil(box.height) + 'px' });
      }).observe(root);
    },
  });
  frame.tabIndex = -1;
}
