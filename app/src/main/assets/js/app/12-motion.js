// Motion owns only temporary presentation; callers commit visibility and business state synchronously.
var _uiMotions = new Map();
function uiMotionDuration(token) {
  if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  var value = getComputedStyle(document.documentElement)
    .getPropertyValue(token || '--motion-normal')
    .trim();
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000) || 0;
}
function finishUiMotion(node) {
  var motion = _uiMotions.get(node);
  if (!motion) return;
  _uiMotions.delete(node);
  motion.animations.forEach(function (animation) {
    animation.cancel();
  });
  if (motion.cleanup) motion.cleanup();
}
function finishUiMotions(root, matches) {
  Array.from(_uiMotions.keys()).forEach(function (node) {
    if ((!root || root === node || root.contains(node)) && (!matches || matches(node))) finishUiMotion(node);
  });
}
function runUiMotion(node, tracks, token, cleanup, easingToken) {
  finishUiMotion(node);
  var duration = uiMotionDuration(token);
  if (!duration || !node.isConnected) {
    if (cleanup) cleanup();
    return null;
  }
  var easing = getComputedStyle(document.documentElement)
    .getPropertyValue(easingToken || '--motion-ease')
    .trim();
  var motion = { animations: [], cleanup: cleanup };
  _uiMotions.set(node, motion);
  tracks.forEach(function (track) {
    motion.animations.push(
      track.node.animate(track.frames, {
        duration: duration,
        easing: easing,
        fill: 'both',
        pseudoElement: track.pseudoElement,
      })
    );
  });
  function settle() {
    if (_uiMotions.get(node) === motion) finishUiMotion(node);
  }
  Promise.all(
    motion.animations.map(function (animation) {
      return animation.finished;
    })
  ).then(settle, settle);
  return motion;
}
// Keeps a hidden node drawn but inert while it leaves. Returns its cleanup.
function holdUiLeaving(node, display) {
  var savedDisplay = node.style.getPropertyValue('display'),
    savedPriority = node.style.getPropertyPriority('display'),
    wasInert = node.inert;
  node.style.setProperty('display', display, 'important');
  node.inert = true;
  node.classList.add('ui-leaving');
  return function () {
    node.style.setProperty('display', savedDisplay, savedPriority);
    node.inert = wasInert;
    node.classList.remove('ui-leaving');
  };
}
function transitionUiVisibility(node, show, change, kind) {
  if (!node) return;
  var ongoing = _uiMotions.get(node);
  if (ongoing && ongoing.visible === show) return;
  var dialog = kind === 'dialog';
  var surface = dialog ? node.querySelector('.modal') || node : node;
  var before = getComputedStyle(node),
    surfaceBefore = getComputedStyle(surface);
  var display = before.display,
    visible = display !== 'none' && before.visibility !== 'hidden';
  var opacity = before.opacity,
    transform = surfaceBefore.transform;
  finishUiMotion(node);
  change();
  node.setAttribute('aria-hidden', String(!show));
  if ((!show && !visible) || (show && visible && !ongoing) || !uiMotionDuration()) return;

  var release = show ? null : holdUiLeaving(node, display);
  var surfaceStyle = getComputedStyle(surface),
    base = surfaceStyle.transform;
  // Phone sheets (declared by CSS) slide up opaque while only the scrim fades; prompts scale and fade.
  var sheet = dialog && surfaceStyle.getPropertyValue('--panel-motion').trim() === 'sheet';
  var offset =
    (base === 'none' ? '' : base + ' ') +
    (sheet ? 'translateY(100%)' : dialog ? 'translateY(12px) scale(.97)' : 'translateY(-8px) scale(.97)');
  var startTransform = visible ? transform : offset;
  var endTransform = show ? base : offset;
  var tracks;
  if (sheet) {
    var scrim = getComputedStyle(node).backgroundColor;
    tracks = [
      {
        node: node,
        frames: [
          { backgroundColor: visible ? before.backgroundColor : 'transparent' },
          { backgroundColor: show ? scrim : 'transparent' },
        ],
      },
    ];
  } else tracks = [{ node: node, frames: [{ opacity: visible ? opacity : 0 }, { opacity: show ? 1 : 0 }] }];
  if (surface === node) {
    tracks[0].frames[0].transform = startTransform;
    tracks[0].frames[1].transform = endTransform;
  } else tracks.push({ node: surface, frames: [{ transform: startTransform }, { transform: endTransform }] });
  // Leaving is one step shorter than entering; dialogs and sheets settle on the damped panel curve.
  var motion = runUiMotion(
    node,
    tracks,
    show ? (dialog ? '--motion-panel' : '--motion-normal') : dialog ? '--motion-normal' : '--motion-fast',
    release,
    show ? (dialog ? '--motion-panel-ease' : '--motion-ease') : '--motion-exit'
  );
  if (motion) motion.visible = show;
}
// Fades content in from the side it comes from: 1 or -1 from the right or left, 0 in place, 'down' from
// just above (toolbars and disclosures that open beneath their control). Sideways it travels far enough to
// read as following the tab strip's underline, on the same step. A running reveal continues from where it
// stands.
function revealUiContent(node, direction) {
  if (!node || !node.getClientRects().length) return;
  var drop = direction === 'down',
    from;
  if (_uiMotions.has(node)) {
    var css = getComputedStyle(node);
    from = { opacity: css.opacity, transform: css.transform };
  } else {
    var start = drop ? 'translateY(-6px)' : direction === 0 ? 'none' : 'translateX(' + (direction || 1) * 24 + 'px)';
    from = { opacity: drop ? 0 : 0.2, transform: start };
  }
  var tracks = [{ node: node, frames: [from, { opacity: 1, transform: 'none' }] }];
  // Each sideways reveal holds its own clip so cancelling one cannot unlock a shared scroller.
  if (!drop && direction !== 0) {
    for (var parent = node.parentElement; parent; parent = parent.parentElement) {
      var overflow = getComputedStyle(parent).overflowX;
      if (overflow === 'visible') continue;
      if (overflow !== 'clip')
        tracks.push({ node: parent, frames: [{ overflowX: 'hidden' }, { overflowX: 'hidden' }] });
      break;
    }
  }
  runUiMotion(node, tracks, '--motion-normal');
}
// Commits change(), which takes node out of the layout, and folds the node away where it stands: its
// space closes and it fades over one short motion, so what follows glides up and a scroll extent ending
// in it shrinks smoothly rather than at once. The folding node is untouchable.
function collapseUiContent(node, change) {
  if (!node) return change();
  var css = getComputedStyle(node),
    display = css.display;
  var from = {
    opacity: css.opacity,
    transform: css.transform,
    height: node.offsetHeight + 'px',
    marginTop: css.marginTop,
    marginBottom: css.marginBottom,
    paddingTop: css.paddingTop,
    paddingBottom: css.paddingBottom,
    overflow: 'clip',
  };
  finishUiMotion(node);
  change();
  if (display === 'none' || !uiMotionDuration('--motion-fast')) return;
  var release = holdUiLeaving(node, display);
  var to = { opacity: 0, transform: 'none', height: '0px', marginTop: '0px', marginBottom: '0px' };
  to.paddingTop = to.paddingBottom = '0px';
  to.overflow = 'clip';
  runUiMotion(node, [{ node: node, frames: [from, to] }], '--motion-fast', release, '--motion-exit');
}
// Disclosure cards the reader toggles, and what eases with them. `open` stays native and synchronous, so
// a collapse cannot hold its content; the row height eases instead where nothing follows the layout.
// Reasoning cards sit in followed, streaming feeds, so their height settles at once and only their text
// moves: the body when opened, the one-line preview when collapsed.
var UI_DISCLOSURES = [
  { selector: 'details.char-tools', height: true },
  { selector: 'details.field-row', height: true },
  { selector: 'details.think-block', collapsed: ':scope > summary .think-preview' },
];
function trackUiDisclosure(event) {
  var summary = event.target.closest && event.target.closest('summary'),
    details = summary && summary.parentElement;
  var kind =
    details &&
    UI_DISCLOSURES.find(function (item) {
      return details.matches(item.selector);
    });
  if (!kind) return;
  var wasOpen = details.open,
    height = kind.height ? details.getBoundingClientRect().height : 0;
  // The toggle lands after this click's dispatch; the next frame sees it before anything is painted.
  requestAnimationFrame(function () {
    var open = details.open;
    if (open === wasOpen || !details.isConnected) return;
    if (kind.height) {
      finishUiMotion(details);
      var settled = details.getBoundingClientRect().height;
      runUiMotion(
        details,
        [
          {
            node: details,
            frames: [
              { height: height + 'px', overflow: 'clip' },
              { height: settled + 'px', overflow: 'clip' },
            ],
          },
        ],
        open ? '--motion-normal' : '--motion-fast',
        null,
        open ? '--motion-ease' : '--motion-exit'
      );
    }
    var selector = open ? ':scope > :not(summary)' : kind.collapsed;
    if (!selector) return;
    details.querySelectorAll(selector).forEach(function (node) {
      revealUiContent(node, 'down');
    });
  });
}
// Switches a tab strip's visible page: the underline glides from the previous tab (or from where an
// interrupted glide stands) and the panel slides in from the side of the new tab. Same-tab calls do nothing.
function revealUiTab(previous, next, panel) {
  if (!next || previous === next) return;
  var strip = next.parentElement,
    direction = 1;
  // A page shown again enters from this switch's side, not from where an earlier entrance left it; a
  // strip on a dismissed or hidden surface switches without motion.
  finishUiMotion(panel);
  if (next.closest('[inert]')) return finishUiMotion(strip);
  if (previous && previous.parentElement === strip) {
    direction = previous.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1;
    var from = { left: previous.offsetLeft, width: previous.offsetWidth },
      ongoing = _uiMotions.get(strip);
    if (ongoing && ongoing.underline === previous) {
      var drawn = new DOMMatrixReadOnly(getComputedStyle(previous, '::after').transform);
      from.left += drawn.e;
      from.width *= drawn.a;
    }
    var width = next.offsetWidth;
    if (width) {
      var offset = from.left - next.offsetLeft,
        scale = from.width / width;
      var underline = runUiMotion(
        strip,
        [
          {
            node: next,
            pseudoElement: '::after',
            frames: [{ transform: 'translateX(' + offset + 'px) scaleX(' + scale + ')' }, { transform: 'none' }],
          },
        ],
        '--motion-normal'
      );
      if (underline) underline.underline = next;
    }
  }
  revealUiContent(panel, direction);
}
// Turns between full-width pages laid out as one strip, in step with the indicator. `strip.pages` lists them in order;
// `from` and `to` are indices into it. They pass over `strip.ground`, which stays still and covers what the first page
// stands on as far as that page is away. Each page fades towards the side it leaves by. After an interrupted turn the
// strip moves on from where it is drawn: a target still on screen slides home with every page beside it, otherwise the
// target enters beside the page most in view on its side, and pages left on that side give way at once. Leaving pages
// stay drawn but inert until they are off screen.
function turnUiPages(indicator, strip, from, to, change) {
  if (!uiMotionDuration('--motion-panel')) {
    finishUiMotion(indicator);
    change();
    return;
  }
  var ongoing = _uiMotions.get(indicator),
    indicatorFrom = getComputedStyle(indicator).transform,
    covered = ongoing ? Number(getComputedStyle(strip.ground).opacity) : from ? 1 : 0;
  // Read where the strip is drawn before cancelling its tracks.
  var placed = (ongoing ? ongoing.pages : [from]).map(function (index) {
    var css = getComputedStyle(strip.pages[index]),
      width = ongoing ? strip.pages[index].offsetWidth : 0;
    return {
      index: index,
      at: width ? (parseFloat(css.translate) || 0) / width : 0,
      seen: Number(css.opacity),
      display: css.display,
    };
  });
  var target = placed.find(function (item) {
      return item.index === to;
    }),
    shown = placed.reduce(function (best, item) {
      return Math.abs(item.at) < Math.abs(best.at) ? item : best;
    }),
    direction = to > shown.index ? 1 : -1,
    start = target ? target.at : shown.at + direction;
  finishUiMotion(indicator);
  change();
  // Held before anything is measured, so a page on its way out is not taken down and put up again.
  var leaving = placed.filter(function (item) {
      return item !== target && (target || item === shown || (item.at - shown.at) * direction <= 0);
    }),
    releases = leaving.map(function (item) {
      return holdUiLeaving(strip.pages[item.index], item.display);
    }),
    tracks = [{ node: strip.ground, frames: [{ opacity: covered }, { opacity: to ? 1 : 0 }] }],
    pages = [to];
  function slide(index, a, b, seen) {
    var node = strip.pages[index],
      width = node.offsetWidth;
    tracks.push({
      node: node,
      frames: [
        { translate: a * width + 'px', opacity: seen },
        { translate: b * width + 'px', opacity: Math.max(0, 1 - Math.abs(b)) },
      ],
    });
  }
  slide(to, start, 0, target ? target.seen : 0);
  leaving.forEach(function (item) {
    slide(item.index, item.at, item.at - start, item.seen);
    pages.push(item.index);
  });
  tracks.push({
    node: indicator,
    frames: [{ transform: indicatorFrom }, { transform: getComputedStyle(indicator).transform }],
  });
  document.body.classList.add('pages-turning');
  var motion = runUiMotion(
    indicator,
    tracks,
    '--motion-panel',
    function () {
      document.body.classList.remove('pages-turning');
      releases.forEach(function (release) {
        release();
      });
    },
    '--motion-panel-ease'
  );
  if (motion) motion.pages = pages;
}
// Opens a section over the page it belongs to: it slides in from the right and covers the page, which
// steps back and dims; closing runs the other way. A turn cut short goes on from where both are drawn.
function turnUiSubpage(section, home, show, change) {
  var ongoing = _uiMotions.has(section),
    drawn = getComputedStyle(section),
    under = getComputedStyle(home),
    width = section.parentElement.offsetWidth,
    back = -0.24 * width,
    from = { section: show ? width : 0, home: show ? 0 : back, dim: show ? 'brightness(1)' : 'brightness(.7)' };
  if (ongoing)
    from = {
      section: parseFloat(drawn.translate) || 0,
      home: parseFloat(under.translate) || 0,
      dim: under.filter === 'none' ? 'brightness(1)' : under.filter,
    };
  finishUiMotion(section);
  change();
  if (!uiMotionDuration('--motion-panel')) return;
  var release = show ? null : holdUiLeaving(section, 'flex');
  home.style.visibility = 'visible';
  runUiMotion(
    section,
    [
      {
        node: section,
        frames: [{ translate: from.section + 'px' }, { translate: (show ? 0 : width) + 'px' }],
      },
      {
        node: home,
        frames: [
          { translate: from.home + 'px', filter: from.dim },
          { translate: (show ? back : 0) + 'px', filter: show ? 'brightness(.7)' : 'brightness(1)' },
        ],
      },
    ],
    show ? '--motion-panel' : '--motion-normal',
    function () {
      home.style.visibility = '';
      if (release) release();
    },
    '--motion-panel-ease'
  );
}
// Fades the whole screen from how it looked to how change() leaves it; without support it just changes.
function crossfadeUi(change) {
  if (!document.startViewTransition || !uiMotionDuration('--motion-theme')) change();
  else document.startViewTransition(change);
}
function composerInputMaxHeight() {
  var declared = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--chat-input-max-h'));
  return Number.isFinite(declared) && declared > 0 ? declared : 118;
}
function resizeComposerInput(input) {
  var before = input.getBoundingClientRect().height;
  finishUiMotion(input);
  input.style.height = 'auto';
  var height = Math.min(input.scrollHeight, composerInputMaxHeight());
  input.style.height = height + 'px';
  if (before && Math.abs(before - height) > 1 && !document.body.classList.contains('keyboard-open'))
    runUiMotion(
      input,
      [{ node: input, frames: [{ height: before + 'px' }, { height: height + 'px' }] }],
      '--motion-fast'
    );
  requestAnimationFrame(syncComposerMetrics);
}
function setupUiMotion() {
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', function () {
    finishUiMotions();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) finishUiMotions();
  });
  window.addEventListener('resize', function () {
    finishUiMotions();
  });
  document.addEventListener('click', trackUiDisclosure, true);
  document.addEventListener(
    'pointerdown',
    function (event) {
      // Input focus must measure settled geometry before the IME changes the viewport.
      if (
        event.target.closest(
          'textarea,[contenteditable=true],input:not([type=range],[type=checkbox],[type=radio],[type=color],[type=file],[type=button],[type=submit],[type=reset])'
        )
      )
        finishUiMotions();
    },
    true
  );
}
