// ===== Deterministic wheel scheme game =====
var WHEEL_SCHEME_SPIN_MS = 2400,
  // How long the wheel rests on its result before the road goes on.
  WHEEL_SCHEME_REST_MS = 900,
  WHEEL_SCHEME_LABEL_MIN_SWEEP = 18,
  WHEEL_SCHEME_LABEL_RADIUS = 106,
  WHEEL_SCHEME_SOUND_WAIT_MS = 400,
  _wheelSchemeGameId = '',
  _wheelSchemeBusy = false,
  _wheelSchemeSpin = null,
  _wheelSchemeRequestController = null,
  _wheelSchemeRequestItem = null,
  _wheelSchemeBiographyLive = wheelSchemeBiographyLiveState(),
  _wheelSchemeStatsExpanded = false,
  // The feed markup last written and how many turns it showed (-1 right after opening the game).
  _wheelSchemeFeedHtml = '',
  _wheelSchemeStageHtml = '',
  _wheelSchemeShownLive = false,
  _wheelSchemeStatsMarkup = '',
  _wheelSchemeShownTurns = -1,
  _wheelSchemeFeedView = {
    following: true,
    writtenTop: -1,
    lastTop: 0,
    dragTop: -1,
    dragFollowing: false,
    bound: false,
  },
  _wheelSchemeFormulaNotices = new Set();
// The biography stream as it is being drawn: the text so far, when the reasoning started and how long it
// ran (frozen by the first body text, like the chat's reasoning card), and whether the reader opened it.
function wheelSchemeBiographyLiveState() {
  return {
    content: '',
    reasoning: '',
    frame: 0,
    reasoningTimer: createLiveReasoningTimer('#wheel-game-biography-live-reasoning .think-timer'),
  };
}
function activeWheelSchemeId() {
  return _wheelSchemeGameId;
}
function activeWheelSchemeItem() {
  return wheelSchemeById(_wheelSchemeGameId);
}
function wheelSchemeRandom() {
  if (window.crypto && typeof crypto.getRandomValues === 'function') {
    var values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0] / 4294967296;
  }
  return Math.random();
}
function wheelSchemePoint(angle, radius) {
  var radians = (angle * Math.PI) / 180;
  return { x: 160 + radius * Math.cos(radians), y: 160 + radius * Math.sin(radians) };
}
// Existing schemes keep their identity-hue ring. New schemes cycle their saved source colours after
// spreading near-identical hues, preserving the same colour families as the scheme surface.
// `scope` is the element that carries the scheme's palette.
function wheelSchemePalette(count, sourceColors, scope) {
  var rgb = getComputedStyle(scope)
      .getPropertyValue('--accent-rgb')
      .match(/[\d.]+/g),
    pure = pureApi(),
    source = pure.rgbToOklch(Number(rgb[0]), Number(rgb[1]), Number(rgb[2])),
    multi = paletteHexList(sourceColors).slice(0, 4),
    multiHues =
      multi.length >= 3
        ? pure.spreadHues(
            multi.map(function (hex) {
              return hexOklch(hex).H;
            }),
            32
          )
        : [],
    used = new Set(),
    palette = [];
  for (var index = 0; index < count; index++) {
    var lightness = 0.76,
      chroma = 0.085,
      hue = multi.length >= 3 ? multiHues[index % multiHues.length] : source.H + (360 * index) / count;
    if (multiHues.length > 1 && index === count - 1 && count > multiHues.length && index % multiHues.length === 0)
      hue = multiHues[1];
    if (count > 8) {
      lightness = index % 2 ? 0.62 : 0.76;
      chroma = index % 2 ? 0.1 : 0.085;
      // An odd ring cannot alternate at both ends; blend its closing sector between the two levels.
      if (count % 2 && index === count - 1) {
        lightness = 0.69;
        chroma = 0.09;
      }
    }
    var fill = pure.oklchToHex(lightness, chroma, hue);
    // Resolve 8-bit rounding collisions locally without changing the evenly spaced hue sequence.
    for (var offset = 1; used.has(fill); offset++) {
      fill = pure.oklchToHex(lightness + ((offset % 2 ? 1 : -1) * Math.ceil(offset / 2)) / 1000, chroma, hue);
    }
    used.add(fill);
    palette.push({
      fill: fill,
      ink: pure.contrastRatio('#000000', fill) >= pure.contrastRatio('#ffffff', fill) ? '#000000' : '#ffffff',
    });
  }
  return palette;
}
function wheelSchemeSvgHtml(options, weightResolver, palette) {
  var rows = Array.isArray(options) ? options : [],
    resolveWeight =
      typeof weightResolver === 'function'
        ? weightResolver
        : function (option) {
            return Number(option && option.weight);
          },
    weights = rows.map(function (option) {
      var weight = Number(resolveWeight(option));
      return Number.isFinite(weight) && weight > 0 ? weight : 1;
    }),
    total = weights.reduce(function (sum, weight) {
      return sum + weight;
    }, 0),
    colors = palette,
    style = getComputedStyle(document.documentElement),
    fontSize = parseFloat(style.getPropertyValue('--type-control')),
    measure = document.createElement('canvas').getContext('2d'),
    angle = -90,
    html = '';
  measure.font = '600 ' + fontSize + 'px ' + style.getPropertyValue('--font');
  rows.forEach(function (option, index) {
    var sweep = (weights[index] / total) * 360,
      start = wheelSchemePoint(angle, 156),
      end = wheelSchemePoint(angle + sweep, 156),
      large = sweep > 180 ? 1 : 0,
      mid = angle + sweep / 2,
      labelPoint = wheelSchemePoint(mid, WHEEL_SCHEME_LABEL_RADIUS),
      rotation = mid > 90 && mid < 270 ? mid + 180 : mid,
      // Keep the label between the center button and rim. Narrow wedges move its inner edge outward.
      innerRadius = Math.max(60, (fontSize / 2 + 4) / Math.tan((Math.min(sweep, 180) * Math.PI) / 360)),
      maxWidth = 2 * (WHEEL_SCHEME_LABEL_RADIUS - innerRadius),
      label = String(option.text || '');
    var attributes =
      ' class="wheel-scheme-sector" data-sweep="' +
      sweep.toFixed(6) +
      '" style="--wheel-sector-fill:' +
      colors[index].fill +
      '"';
    html +=
      rows.length === 1
        ? '<circle' + attributes + ' cx="160" cy="160" r="156"></circle>'
        : '<path' +
          attributes +
          ' d="M160 160 L' +
          start.x.toFixed(6) +
          ' ' +
          start.y.toFixed(6) +
          ' A156 156 0 ' +
          large +
          ' 1 ' +
          end.x.toFixed(6) +
          ' ' +
          end.y.toFixed(6) +
          ' Z"></path>';
    if (sweep >= WHEEL_SCHEME_LABEL_MIN_SWEEP) {
      if (measure.measureText(label).width > maxWidth) {
        var letters = Array.from(label);
        while (letters.length && measure.measureText(letters.join('') + '…').width > maxWidth) letters.pop();
        label = letters.join('') + '…';
      }
      html +=
        '<text style="--wheel-sector-ink:' +
        colors[index].ink +
        '" data-sector="' +
        index +
        '" x="' +
        labelPoint.x.toFixed(2) +
        '" y="' +
        labelPoint.y.toFixed(2) +
        '" transform="rotate(' +
        rotation.toFixed(2) +
        ' ' +
        labelPoint.x.toFixed(2) +
        ' ' +
        labelPoint.y.toFixed(2) +
        ')">' +
        esc(label) +
        '</text>';
    }
    angle += sweep;
  });
  return html;
}
function wheelSchemeProgressCopy(value) {
  return value == null ? null : JSON.parse(JSON.stringify(value));
}
function wheelSchemeNormalizedProgress(item, scheme) {
  var source = item && item.progress && typeof item.progress === 'object' ? item.progress : {},
    normalized = YeyuWheelScheme.normalizeProgress(scheme, source);
  Object.keys(normalized).forEach(function (key) {
    source[key] = normalized[key];
  });
  delete source.pendingNarration;
  source.turns = normalized.turns;
  if (item) item.progress = source;
  return source;
}
function wheelSchemeAvailableRows(scheme, wheel, progress) {
  return YeyuWheelScheme.availableOptions(scheme, wheel, progress).map(function (row) {
    return { option: row.option, weight: YeyuWheelScheme.optionWeight(scheme, row.option, progress.stats || {}) };
  });
}
function wheelSchemeRotationForOption(scheme, wheel, progress, option) {
  var rows = wheelSchemeAvailableRows(scheme, wheel, progress),
    total = rows.reduce(function (sum, row) {
      return sum + row.weight;
    }, 0),
    before = 0,
    target = rows.findIndex(function (row) {
      return row.option.id === option.id;
    });
  if (target < 0 || total <= 0) return 2160;
  for (var i = 0; i < target; i++) before += (rows[i].weight / total) * 360;
  var sweep = (rows[target].weight / total) * 360,
    jitter = sweep * (0.2 + wheelSchemeRandom() * 0.6);
  return 2160 - (before + jitter);
}
// Blocks and tags read big values in 万 or 亿 (one decimal at most); the expanded panel shows them in full.
// The unit is chosen on the value as it will be shown, so rounding never reads 10000 or 10000万.
function wheelSchemeCompactNumber(value) {
  var number = Number(value),
    shown = Math.abs(Number(YeyuWheelScheme.formatNumber(number)));
  if (!Number.isFinite(number) || shown < 1e4) return YeyuWheelScheme.formatNumber(value);
  var tenths = Math.round(shown / 1e3),
    unit = '万';
  if (tenths >= 1e5) {
    tenths = Math.round(shown / 1e7);
    unit = '亿';
  }
  return (number < 0 ? '-' : '') + tenths / 10 + unit;
}
function wheelSchemeDeltaText(delta, full) {
  return (delta > 0 ? '+' : '') + (full ? YeyuWheelScheme.formatNumber(delta) : wheelSchemeCompactNumber(delta));
}
function wheelSchemeTurnEndStats(turn) {
  var records = (turn && turn.records) || [];
  for (var index = records.length - 1; index >= 0; index--) {
    var stats = records[index] && records[index].stats;
    if (stats && typeof stats === 'object') return stats;
  }
  return turn && turn.afterStats && typeof turn.afterStats === 'object' ? turn.afterStats : null;
}
// What the latest turn changed, by visible stat id. It compares snapshots instead of trusting the records'
// own change lists, which older saves lack: the stats after the previous turn — for the first turn the
// scheme's initial values, so the automatic wheels folded into it count too — against the current stats.
// Derived stats are evaluated on both sides. A previous turn without any snapshot yields no changes.
function wheelSchemeLatestTurnChanges(scheme, progress) {
  var turns = (progress && progress.turns) || [],
    before = turns.length > 1 ? wheelSchemeTurnEndStats(turns[turns.length - 2]) : null,
    changes = new Map();
  if (turns.length === 1) before = YeyuWheelScheme.initialStats(scheme);
  if (!before) return changes;
  YeyuWheelScheme.visibleChanges(scheme, before, progress.stats || {}).forEach(function (stat) {
    changes.set(stat.id, stat.delta);
  });
  return changes;
}
// A figure that abbreviates to 万/亿 carries both forms; the panel's expanded state picks which one shows,
// so expanding swaps text without rebuilding the ledger.
function wheelSchemeFigureHtml(compact, full) {
  return compact === full
    ? esc(full)
    : '<span class="wheel-game-compact">' +
        esc(compact) +
        '</span><span class="wheel-game-full">' +
        esc(full) +
        '</span>';
}
// The stats are a ledger of name, value and a bar of its size. The first WHEEL_SCHEME_STATS_COLLAPSED rows show until the
// panel is expanded; the latest turn's changes carry a signed delta in accent ink.
var WHEEL_SCHEME_STATS_COLLAPSED = 6;
function wheelSchemeStatsHtml(scheme, progress) {
  var stats = YeyuWheelScheme.visibleStats(scheme, progress.stats || {});
  if (!stats.length) return '<p class="wheel-game-stats-empty">这个方案没有可见数值</p>';
  var share = wheelStatScale(
      stats.map(function (stat) {
        return Math.abs(stat.value);
      })
    ),
    changes = wheelSchemeLatestTurnChanges(scheme, progress),
    folds = stats.length > WHEEL_SCHEME_STATS_COLLAPSED,
    rows = stats
      .map(function (stat, index) {
        var compact = wheelSchemeCompactNumber(stat.value),
          full = YeyuWheelScheme.formatNumber(stat.value),
          delta = changes.has(stat.id) ? changes.get(stat.id) : null;
        if (compact !== full) folds = true;
        if (delta != null && wheelSchemeDeltaText(delta) !== wheelSchemeDeltaText(delta, true)) folds = true;
        return (
          '<li' +
          (index >= WHEEL_SCHEME_STATS_COLLAPSED ? ' class="wheel-game-stat-more"' : '') +
          '><span>' +
          esc(stat.name) +
          '</span><b>' +
          wheelSchemeFigureHtml(compact, full) +
          '</b>' +
          (delta == null
            ? ''
            : '<span class="wheel-game-delta">' +
              wheelSchemeFigureHtml(wheelSchemeDeltaText(delta), wheelSchemeDeltaText(delta, true)) +
              '</span>') +
          '<i style="--share:' +
          (share(stat.value) * 100).toFixed(1) +
          '%" aria-hidden="true"></i></li>'
        );
      })
      .join('');
  return (
    '<div class="wheel-game-stats-hd"><h2>数值</h2>' +
    (folds
      ? '<button type="button" class="wheel-game-stats-toggle" data-count="' +
        stats.length +
        '" onclick="toggleWheelSchemeStats()"></button>'
      : '<span class="wheel-game-stats-count">' + stats.length + ' 项</span>') +
    '</div><ul class="wheel-game-ledger" aria-label="数值">' +
    rows +
    '</ul>'
  );
}
// The expanded state lives on the panel, so a rebuilt ledger and the toggle's label and arrow follow it.
function showWheelSchemeStatsExpansion(panel) {
  var toggle = panel.querySelector('.wheel-game-stats-toggle');
  panel.toggleAttribute('data-expanded', _wheelSchemeStatsExpanded);
  if (!toggle) return;
  toggle.setAttribute('aria-expanded', String(_wheelSchemeStatsExpanded));
  toggle.textContent = _wheelSchemeStatsExpanded ? '收起' : '全部 ' + toggle.dataset.count + ' 项';
}
function toggleWheelSchemeStats() {
  var panel = $('wheel-game-stats'),
    ledger = panel && panel.querySelector('.wheel-game-ledger');
  if (!activeWheelSchemeItem() || !ledger) return false;
  // A reversal starts from the height on screen, measured before the running motion lets go of it.
  var before = ledger.getBoundingClientRect().height;
  finishUiMotion(ledger);
  _wheelSchemeStatsExpanded = !_wheelSchemeStatsExpanded;
  showWheelSchemeStatsExpansion(panel);
  var after = ledger.getBoundingClientRect().height;
  if (Math.abs(after - before) > 1)
    runUiMotion(
      ledger,
      [{ node: ledger, frames: [{ height: before + 'px' }, { height: after + 'px' }] }],
      '--motion-normal',
      pinWheelSchemeFeed
    );
  pinWheelSchemeFeed();
  return true;
}
// The feed follows its bottom while text streams in, the way the chat does: only a gesture that scrolls
// (a drag, the wheel or a scroll key, by the chat's own test) can let go, and only when it heads away from
// the bottom of a feed that can move; a tap, such as opening the reasoning card, never does. The feed
// follows again wherever the reader brings it back to the bottom. Programmatic repaints never pull a
// released feed back; opening the game, spinning and regenerating do follow again.
function wheelSchemeFeedAtBottom(feed, slack) {
  return feed.scrollHeight - feed.scrollTop - feed.clientHeight <= slack;
}
function writeWheelSchemeFeedTop(feed, top) {
  feed.scrollTop = top;
  _wheelSchemeFeedView.writtenTop = feed.scrollTop;
  _wheelSchemeFeedView.lastTop = feed.scrollTop;
}
function pinWheelSchemeFeed() {
  var feed = $('wheel-game-feed');
  if (feed && _wheelSchemeFeedView.following) writeWheelSchemeFeedTop(feed, feed.scrollHeight);
}
function followWheelSchemeFeed() {
  _wheelSchemeFeedView.following = true;
  pinWheelSchemeFeed();
}
// Whether a scroll gesture moves the feed up. A drag's direction is only known once the feed moves, so
// any drag of a feed taller than its box counts; the wheel and keys say their direction up front, and
// those heading down can only bring the feed back to its bottom.
function wheelSchemeFeedGestureLeavesBottom(feed, event) {
  if (!isChatViewportScrollIntent(event)) return false;
  if (event.type === 'touchmove') return feed.scrollHeight - feed.clientHeight > 1;
  if (feed.scrollTop <= 0) return false;
  if (event.type === 'wheel') return event.deltaY < 0;
  return /^(ArrowUp|PageUp|Home)$/.test(event.key) || (event.key === ' ' && event.shiftKey);
}
function bindWheelSchemeFeedFollow(feed) {
  var view = _wheelSchemeFeedView;
  if (view.bound || !feed) return;
  view.bound = true;
  var intend = function (event) {
    if (!wheelSchemeFeedGestureLeavesBottom(feed, event)) return;
    if (event.type === 'touchmove' && view.dragTop < 0) {
      view.dragTop = feed.scrollTop;
      view.dragFollowing = view.following;
    }
    view.following = false;
    view.writtenTop = -1;
  };
  // The feed takes focus so its scroll keys reach it; keyboard scrolling moves the focused scroller.
  ['touchmove', 'wheel', 'keydown'].forEach(function (name) {
    feed.addEventListener(name, intend, { passive: true });
  });
  // Only a reader who was following before this drag can keep following without reaching the end.
  // A released reader stays released after a sideways or downward drag in the middle of the feed.
  ['touchend', 'touchcancel'].forEach(function (name) {
    feed.addEventListener(
      name,
      function () {
        if (view.dragFollowing && view.dragTop >= 0 && feed.scrollTop >= view.dragTop) view.following = true;
        view.dragTop = -1;
        view.dragFollowing = false;
      },
      { passive: true }
    );
  });
  feed.addEventListener(
    'scroll',
    function () {
      var top = feed.scrollTop;
      moveWheelGameMap(top);
      if (view.writtenTop >= 0 && Math.abs(top - view.writtenTop) <= 1) {
        view.writtenTop = -1;
        view.lastTop = top;
        return;
      }
      view.writtenTop = -1;
      // At the very end (the reader got there, or shrinking content clamped the feed) it follows again;
      // any upward move lets go. A released reader must reach the end before following again.
      if (wheelSchemeFeedAtBottom(feed, 1)) view.following = true;
      else if (top < view.lastTop) view.following = false;
      view.lastTop = top;
    },
    { passive: true }
  );
  // Opening or closing the reasoning card changes the height under a feed that is following its bottom.
  feed.addEventListener('toggle', pinWheelSchemeFeed, true);
}
function resetWheelSchemeBiographyDraft() {
  var live = _wheelSchemeBiographyLive;
  if (live.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(live.frame);
  live.reasoningTimer.stop();
  _wheelSchemeBiographyLive = wheelSchemeBiographyLiveState();
}
function wheelSchemeBiographyStatusText() {
  var live = _wheelSchemeBiographyLive;
  return live.content ? '正文生成中…' : live.reasoning ? '正在构思，正文稍后开始…' : '正在连接模型…';
}
// The chat's reasoning card, collapsed unless the reader opens it. The reader's choice is read back from
// the card first, then the card is reconciled in place like the chat's stream, so a selection, a tap on
// the title and the card node itself survive every repaint; while the model thinks, the ticker rewrites
// the timer alone.
function paintWheelSchemeBiographyReasoning(slot) {
  var live = _wheelSchemeBiographyLive,
    card = slot.querySelector('details.think-block');
  live.reasoningTimer.readOpen(card);
  var html = reasoningBlockHtml(live.reasoning, null, live.reasoningTimer.state());
  // These nodes have fixed roles, independent of their text. Update them before reconciling the card,
  // so a new preview line or the completed timer cannot replace a title being pressed by the reader.
  if (card && html) {
    var template = document.createElement('template');
    template.innerHTML = html;
    var next = template.content.firstElementChild;
    ['.think-title', '.think-preview', '.think-head', 'summary'].forEach(function (selector) {
      reconcileStreamNode(card.querySelector(selector), next.querySelector(selector));
    });
    reconcileStreamNode(card, next);
  } else reconcileStreamHtml(slot, html);
}
function paintWheelSchemeBiographyLive() {
  _wheelSchemeBiographyLive.frame = 0;
  var text = $('wheel-game-biography-live-text'),
    slot = $('wheel-game-biography-live-reasoning'),
    status = $('wheel-game-biography-live-status');
  if (text) {
    var parts = wheelBookParts(_wheelSchemeBiographyLive.content, $('wheel-game-title').textContent);
    text.textContent = parts.body;
    $('wheel-book-title').textContent = parts.title;
  }
  if (slot) paintWheelSchemeBiographyReasoning(slot);
  if (status) status.textContent = wheelSchemeBiographyStatusText();
  pinWheelSchemeFeed();
}
// The reasoning time starts with the first reasoning text and stops at the first body text.
function paintWheelSchemeBiographyProgress(state) {
  var live = _wheelSchemeBiographyLive;
  live.content = String((state && state.content) || '');
  live.reasoning = String((state && state.reasoning) || '');
  if (live.reasoning.trim()) live.reasoningTimer.start();
  if (live.content.trim()) live.reasoningTimer.freeze();
  if (live.frame) return;
  if (typeof requestAnimationFrame === 'function') live.frame = requestAnimationFrame(paintWheelSchemeBiographyLive);
  else paintWheelSchemeBiographyLive();
}
// Where the road stops without a wheel: what happened and the one thing left to do.
function wheelSchemeNoticeHtml(title, text, action) {
  var write = 'id="wheel-game-regenerate-biography" onclick="regenerateWheelSchemeBiography()"';
  return (
    '<div class="wheel-game-notice">' +
    (title ? '<strong>' + title + '</strong>' : '') +
    '<p>' +
    esc(text) +
    '</p>' +
    (action
      ? '<button type="button" class="btn primary" ' + (action.attributes || write) + '>' + action.label + '</button>'
      : '') +
    '</div>'
  );
}
// Why the last biography is missing; null when nothing about one is pending.
function wheelSchemeBiographyNotice(progress) {
  if (!progress.pendingBiography) return null;
  var error = String(progress.biographyError || '');
  return wheelSchemeNoticeHtml(
    progress.automaticError ? '方案无法继续' : '对局已结束',
    error ? '上次人物志生成没有完成：' + error + (/[。！？!?]$/.test(error) ? '' : '。') : '人物志生成曾被中断。',
    { label: '重新生成人物志' }
  );
}
function wheelSchemeStageHtml(item, scheme, progress) {
  // While the biography is written, the stage is its only status line; the feed shows just the text.
  if (progress.pendingBiography && _wheelSchemeBusy)
    return (
      '<div class="wheel-game-live" role="status"><i aria-hidden="true"></i><strong>人物志生成中</strong><span id="wheel-game-biography-live-status">' +
      wheelSchemeBiographyStatusText() +
      '</span></div>'
    );
  var notice = wheelSchemeBiographyNotice(progress);
  if (notice) return notice;
  // The book carries its own actions.
  if (progress.biography) return '';
  if (progress.automaticError) {
    var walked = Number(progress.turnCount) > 0;
    return wheelSchemeNoticeHtml(
      '方案无法继续',
      wheelSchemeAutomaticErrorText(progress.automaticError) +
        '请检查方案文件。' +
        (walked ? '已经走过的这几转仍可写成人物志。' : ''),
      walked && { label: '生成人物志' }
    );
  }
  if (progress.status === 'finished' || !progress.currentWheelId)
    return wheelSchemeNoticeHtml('', '所有转盘都已走完。', { label: '生成人物志' });
  var wheel = YeyuWheelScheme.wheelById(scheme, progress.currentWheelId);
  if (!wheel) return wheelSchemeNoticeHtml('当前轮盘不存在', '方案无法继续，请重新开始这局。');
  var rows = wheelSchemeAvailableRows(scheme, wheel, progress);
  if (!rows.length)
    return wheelSchemeNoticeHtml('', '“' + (wheel.name || wheel.id) + '”没有剩余结果。', {
      label: '结束并生成人物志',
      attributes: 'onclick="finishWheelSchemeWithoutOption()"',
    });
  return wheelSchemeWheelHtml(item, wheel, rows);
}
// The wheel itself at the end of the road, its name and, since narrow sectors carry no words, every result with its
// colour and chance.
function wheelSchemeWheelHtml(item, wheel, rows) {
  var palette = wheelSchemePalette(rows.length, wheelSchemePaletteColors(item), $('wheel-game-view')),
    total = rows.reduce(function (sum, row) {
      return sum + row.weight;
    }, 0);
  return (
    '<div class="wheel-game-stage-card"><div class="wheel-scheme-stage"><span class="wheel-scheme-pointer" aria-hidden="true"></span><svg viewBox="0 0 320 320" aria-hidden="true"><g id="wheel-game-rotor">' +
    wheelSchemeSvgHtml(
      rows.map(function (row) {
        return { text: row.option.label || row.option.id, weight: row.weight };
      }),
      function (option) {
        return YeyuWheelScheme.positiveWeight(option && option.weight, 1);
      },
      palette
    ) +
    '</g></svg><button type="button" id="wheel-game-spin" onclick="spinWheelScheme()" aria-label="转动轮盘">转</button></div><h2 id="wheel-game-outcome" aria-live="polite">' +
    esc(wheel.name || wheel.id) +
    '</h2>' +
    (wheel.description ? '<p>' + esc(wheel.description) + '</p>' : '') +
    '<ul class="wheel-game-option-list edge-fade" aria-label="可能的结果与概率">' +
    rows
      .map(function (row, index) {
        return (
          '<li style="--wheel-sector-fill:' +
          palette[index].fill +
          '"><span>' +
          esc(row.option.label || row.option.id) +
          '</span><b>' +
          esc(wheelShareText(total > 0 ? row.weight / total : 0)) +
          '</b></li>'
        );
      })
      .join('') +
    '</ul></div>'
  );
}
// The engine keeps a game going on a broken formula by using the fixed weight or value;
// tell the player once per scheme and problem instead of letting results drift silently.
function noticeWheelSchemeFormulaIssues(item, scheme, progress) {
  var fresh = YeyuWheelScheme.formulaIssues(scheme, progress.stats || {}).filter(function (issue) {
    var key = JSON.stringify([item.id, issue.label, issue.formula, issue.message]);
    if (_wheelSchemeFormulaNotices.has(key)) return false;
    _wheelSchemeFormulaNotices.add(key);
    return true;
  });
  if (!fresh.length) return;
  toast(
    fresh[0].label +
      '无法计算（' +
      fresh[0].message +
      '），已按固定数值继续' +
      (fresh.length > 1 ? '；另有 ' + (fresh.length - 1) + ' 处公式同样无法计算' : ''),
    'err'
  );
}
// Rewrites the ledger only when its markup changed and keeps the reader's place in it, so a spin does not
// throw an expanded ledger back to its top.
function writeWheelSchemeStats(panel, html) {
  if (html !== _wheelSchemeStatsMarkup) {
    var ledger = panel.querySelector('.wheel-game-ledger'),
      top = ledger ? ledger.scrollTop : 0;
    finishUiMotions(panel);
    panel.innerHTML = html;
    _wheelSchemeStatsMarkup = html;
    ledger = panel.querySelector('.wheel-game-ledger');
    if (ledger) ledger.scrollTop = top;
  }
  showWheelSchemeStatsExpansion(panel);
}
// Rewrites the road only when its markup changed, so repaints that change nothing keep its nodes. A turn added to the
// open game arrives: its ring closes, its words rise and the road runs on to the next wheel (workflows.css .is-new).
function writeWheelSchemeFeed(html, stageHtml, turnCount) {
  var road = $('wheel-game-road'),
    stage = $('wheel-game-stage'),
    added = _wheelSchemeShownTurns >= 0 && turnCount > _wheelSchemeShownTurns;
  _wheelSchemeShownTurns = turnCount;
  if (html !== _wheelSchemeFeedHtml) {
    finishUiMotions(road);
    road.innerHTML = html;
    _wheelSchemeFeedHtml = html;
    var newest = added && road.querySelector(':scope > .wheel-game-turn:last-child');
    if (newest) {
      newest.classList.add('is-new');
      // With the way being drawn (workflows.css wheelWayIn).
      playSound('road', { delay: 0.3 });
    }
  }
  // A wheel that is turning or resting on its result is left alone.
  if (_wheelSchemeSpin || stageHtml === _wheelSchemeStageHtml) return;
  stage.innerHTML = stageHtml;
  stage.classList.toggle('is-new', added);
  _wheelSchemeStageHtml = stageHtml;
}
function wheelSchemeProgressText(progress) {
  var turns = Math.max(0, Number(progress.turnCount) || 0);
  if (progress.status === 'finished' || !progress.currentWheelId)
    return (progress.biography ? '人物志，共 ' : '已走完，共 ') + turns + ' 转';
  return turns ? '已走 ' + turns + ' 转' : '尚未开始';
}
function renderWheelSchemeGame() {
  var item = activeWheelSchemeItem(),
    view = $('wheel-game-view');
  if (!item || !view) return false;
  // The game takes the scheme's saved colours, never the character background.
  applyPaletteScopeSeeds(view, wheelSchemePaletteColors(item));
  drawWheelGameMap(item);
  var scheme;
  try {
    scheme = normalizedWheelScheme(item);
  } catch (error) {
    toast('转盘方案无法读取：' + String((error && error.message) || error), 'err');
    return false;
  }
  item.progress = wheelSchemeNormalizedProgress(item, scheme);
  noticeWheelSchemeFormulaIssues(item, scheme, item.progress);
  var progress = item.progress,
    liveBiography = progress.pendingBiography && _wheelSchemeBusy,
    feed = $('wheel-game-feed'),
    readingTop = feed.scrollTop,
    reasoningCard = feed.querySelector('#wheel-game-biography-live-reasoning details.think-block');
  _wheelSchemeBiographyLive.reasoningTimer.readOpen(reasoningCard);
  $('wheel-game-title').textContent = scheme.title;
  $('wheel-game-subtitle').textContent = wheelSchemeProgressText(progress);
  $('wheel-game-restart').disabled = _wheelSchemeBusy || !!_wheelSchemeSpin;
  var book = liveBiography || !!progress.biography;
  view.classList.toggle('is-book', book);
  writeWheelSchemeStats($('wheel-game-stats'), wheelSchemeStatsHtml(scheme, progress));
  // A book just finished stays open where it was being read, not at its last page.
  if (_wheelSchemeShownLive && !liveBiography && progress.biography && !progress.pendingBiography)
    _wheelSchemeFeedView.following = false;
  _wheelSchemeShownLive = liveBiography;
  writeWheelSchemeFeed(
    book
      ? wheelBookHtml(item, scheme, progress, liveBiography ? _wheelSchemeBiographyLive : null)
      : wheelJourneyHtml(item, scheme, progress),
    wheelSchemeStageHtml(item, scheme, progress),
    (progress.turns || []).length
  );
  // A released feed keeps the reader's place through the rebuild.
  if (_wheelSchemeFeedView.following) pinWheelSchemeFeed();
  else writeWheelSchemeFeedTop(feed, readingTop);
  return true;
}
async function replaceWheelSchemeProgress(item) {
  var scheme = normalizedWheelScheme(item),
    before = item.progress;
  item.progress = YeyuWheelScheme.createProgress(scheme, wheelSchemeRandom);
  try {
    await saveData('wheels', { urgent: true });
  } catch (error) {
    item.progress = before;
    throw error;
  }
  return item.progress;
}
function openWheelSchemeGame(item) {
  if (!item) return false;
  if (_wheelSchemeGameId !== item.id) _wheelSchemeStatsExpanded = false;
  _wheelSchemeGameId = item.id;
  _wheelSchemeShownTurns = -1;
  _wheelSchemeShownLive = false;
  var view = $('wheel-game-view'),
    feed = $('wheel-game-feed'),
    finished = !!(item.progress && item.progress.biography && !item.progress.pendingBiography);
  bindWheelSchemeFeedFollow(feed);
  // A road opens at its end, a finished book at its cover.
  _wheelSchemeFeedView.following = !finished;
  if (finished) writeWheelSchemeFeedTop(feed, 0);
  transitionUiVisibility(
    view,
    true,
    function () {
      view.classList.add('open');
    },
    'dialog'
  );
  if (window.innerWidth <= 768) setSidebarOpen(false);
  renderWheelSchemeGame();
  return true;
}
async function startWheelSchemeGame(id) {
  if (_wheelSchemeBusy) {
    toast('请等当前操作完成', 'info');
    return false;
  }
  var item = wheelSchemeById(id);
  if (!item) return false;
  if (item.progress) return await restartWheelSchemeGame(id);
  try {
    await replaceWheelSchemeProgress(item);
    renderWheelSchemeLibrary();
    openWheelSchemeGame(item);
    return true;
  } catch {
    toast('新对局保存失败，原进度保持不变', 'err');
    return false;
  }
}
function continueWheelSchemeGame(id) {
  if (_wheelSchemeBusy && _wheelSchemeGameId !== id) {
    toast('请等当前操作完成', 'info');
    return false;
  }
  var item = wheelSchemeById(id);
  if (!item || !item.progress) return startWheelSchemeGame(id);
  return openWheelSchemeGame(item);
}
async function restartWheelSchemeGame(id) {
  var item = wheelSchemeById(id);
  if (!item || _wheelSchemeBusy || _wheelSchemeSpin) return false;
  if (
    item.progress &&
    !(await appConfirm('重新开始会覆盖这个方案当前保存的对局和人物志。', '重新开始转盘对局', '重新开始'))
  )
    return false;
  try {
    await replaceWheelSchemeProgress(item);
    renderWheelSchemeLibrary();
    openWheelSchemeGame(item);
    return true;
  } catch {
    toast('重新开始失败，原进度已保留', 'err');
    return false;
  }
}
function restartActiveWheelSchemeGame() {
  return restartWheelSchemeGame(_wheelSchemeGameId);
}
function closeWheelSchemeGame() {
  if (_wheelSchemeRequestItem && _wheelSchemeRequestItem.id === _wheelSchemeGameId && _wheelSchemeRequestController)
    _wheelSchemeRequestController.abort();
  cancelWheelSchemeSpin();
  var view = $('wheel-game-view');
  if (view) {
    transitionUiVisibility(
      view,
      false,
      function () {
        view.classList.remove('open');
      },
      'dialog'
    );
  }
  if (!_wheelSchemeBusy) _wheelSchemeGameId = '';
  renderWheelSchemeLibrary();
  openSidebarTab('wheels');
  return true;
}
function wheelSchemeBiographyLengthMessage(specialMaxTokens, state) {
  if (String((state && state.content) || '').trim())
    return Number(specialMaxTokens) > 0
      ? '人物志达到输出上限被截断。请在侧边栏“转盘 → 人物志设置”调大输出上限后重试。'
      : '人物志达到模型自身的输出上限被截断。人物志输出上限当前为不限，请换用其他模型后重试。';
  var hasReasoning = !!String((state && state.reasoning) || '').trim();
  // 0 means no cap was sent, so the limit that was hit is the provider's own and there is nothing to raise.
  if (!(Number(specialMaxTokens) > 0))
    return hasReasoning
      ? '人物志达到模型自身的输出上限时仍在思考，正文尚未开始。人物志输出上限当前为不限，请降低此任务的思考档位或换用其他模型后重试。'
      : '人物志达到模型自身的输出上限，但没有返回正文。人物志输出上限当前为不限，请降低此任务的思考档位或换用其他模型后重试。';
  return hasReasoning
    ? '人物志达到输出上限时仍在思考，正文尚未开始。请在侧边栏“转盘 → 人物志设置”调大输出上限，或降低此任务的思考档位后重试。'
    : '人物志达到输出上限，但没有返回正文。请在侧边栏“转盘 → 人物志设置”调大输出上限或换用其他模型后重试。';
}
async function wheelSchemeBiographyRequest(input, onProgress) {
  var specialMaxTokens = taskMaxTokens('wheelSchemeMaxTokens'),
    result = await callDeepSeek(
      [
        { role: 'system', content: String((input && input.system) || '') },
        { role: 'user', content: String((input && input.user) || '') },
      ],
      null,
      {
        route: 'wheelScheme',
        transient: true,
        controller: _wheelSchemeRequestController,
        maxTokens: specialMaxTokens,
        ignoreUserMaxTokens: true,
        onProgress: onProgress,
        emptyContentLengthMessage: function (state) {
          return wheelSchemeBiographyLengthMessage(specialMaxTokens, state);
        },
      }
    );
  var text = String((result && result.content) || '').trim();
  if (structuredOutputTruncated(result)) throw new Error(wheelSchemeBiographyLengthMessage(specialMaxTokens, result));
  if (providerInterceptedFinishReason(result && result.finishReason))
    throw new Error('模型拒绝或拦截了人物志生成，请调整内容后重试。');
  if (!text) throw new Error('模型没有返回人物志');
  return text;
}
async function beginWheelSchemeBiography(item, replaceExisting) {
  var scheme = normalizedWheelScheme(item),
    progress = item.progress,
    previousBiography = String(progress.biography || ''),
    previousStatus = progress.status,
    previousUpdatedAt = progress.updatedAt;
  if (previousBiography && !replaceExisting) return true;
  var controller = new AbortController();
  _wheelSchemeRequestController = controller;
  _wheelSchemeRequestItem = item;
  function current() {
    return !controller.signal.aborted && wheelSchemeById(item.id) === item && item.progress === progress;
  }
  resetWheelSchemeBiographyDraft();
  progress.pendingBiography = true;
  delete progress.biographyError;
  try {
    await saveData('wheels', { urgent: true });
  } catch (saveError) {
    if (_wheelSchemeRequestController === controller) {
      _wheelSchemeRequestController = null;
      _wheelSchemeRequestItem = null;
    }
    progress.biographyError = '人物志准备状态保存失败：' + String((saveError && saveError.message) || saveError);
    toast('人物志尚未开始，可稍后重新生成', 'err');
    return false;
  }
  renderWheelSchemeGame();
  try {
    if (!current()) return false;
    var input = YeyuWheelScheme.buildBiographyInput(scheme, progress, assistantPromptText('wheelScheme', 'biography')),
      biography = String(await wheelSchemeBiographyRequest(input, paintWheelSchemeBiographyProgress)).trim();
    if (!current()) return false;
    if (!biography) throw new Error('模型没有返回人物志');
    progress.biography = biography;
    progress.pendingBiography = false;
    progress.status = 'finished';
    progress.updatedAt = Date.now();
    try {
      await saveData('wheels', { urgent: true });
    } catch (saveError) {
      progress.biography = previousBiography;
      progress.pendingBiography = true;
      progress.status = previousStatus;
      progress.updatedAt = previousUpdatedAt;
      throw new Error('人物志保存失败：' + String((saveError && saveError.message) || saveError));
    }
    delete progress.biographyError;
    playSound('book');
    return true;
  } catch (error) {
    if (!current()) return false;
    progress.biography = previousBiography;
    progress.pendingBiography = true;
    progress.status = previousStatus;
    progress.updatedAt = previousUpdatedAt;
    progress.biographyError = String((error && error.message) || error);
    try {
      await saveData('wheels', { urgent: true });
    } catch {
      // The error is already recorded in memory; persisting it is best-effort.
    }
    toast('人物志尚未完成，可重新生成', 'err');
    return false;
  } finally {
    if (_wheelSchemeRequestController === controller) {
      _wheelSchemeRequestController = null;
      _wheelSchemeRequestItem = null;
      resetWheelSchemeBiographyDraft();
    }
  }
}
async function regenerateWheelSchemeBiography() {
  if (_wheelSchemeBusy) return false;
  var item = activeWheelSchemeItem();
  if (!item || !item.progress) return false;
  _wheelSchemeBusy = true;
  _wheelSchemeFeedView.following = true;
  renderWheelSchemeGame();
  try {
    return await beginWheelSchemeBiography(item, true);
  } catch (error) {
    item.progress.pendingBiography = true;
    item.progress.biographyError = String((error && error.message) || error);
    toast('人物志尚未完成，可重新生成', 'err');
    return false;
  } finally {
    _wheelSchemeBusy = false;
    renderWheelSchemeGame();
    renderWheelSchemeLibrary();
  }
}
async function finishWheelSchemeWithoutOption() {
  if (_wheelSchemeBusy) return false;
  var item = activeWheelSchemeItem();
  if (!item) return false;
  var before = item.progress;
  item.progress = Object.assign({}, before, { currentWheelId: '', status: 'finished', updatedAt: Date.now() });
  _wheelSchemeBusy = true;
  try {
    await saveData('wheels', { urgent: true });
  } catch {
    item.progress = before;
    toast('结束状态保存失败，请重试', 'err');
    return false;
  } finally {
    _wheelSchemeBusy = false;
  }
  return await regenerateWheelSchemeBiography();
}
// Leaving the page while the wheel turns or rests takes the turn back: nothing has been written yet.
function cancelWheelSchemeSpin() {
  var state = _wheelSchemeSpin;
  if (!state) return;
  _wheelSchemeSpin = null;
  // What stands there no longer matches any markup, so the next render replaces it.
  _wheelSchemeStageHtml = null;
  cancelAnimationFrame(state.frame);
  clearTimeout(state.rest);
}
function spinWheelScheme() {
  var item = activeWheelSchemeItem(),
    rotor = $('wheel-game-rotor');
  if (_wheelSchemeBusy || _wheelSchemeSpin || !item || !rotor) return false;
  var scheme = normalizedWheelScheme(item),
    progress = (item.progress = wheelSchemeNormalizedProgress(item, scheme)),
    wheel = YeyuWheelScheme.wheelById(scheme, progress.currentWheelId),
    option =
      progress.pendingBiography || progress.status === 'finished' || !wheel
        ? null
        : YeyuWheelScheme.chooseOption(scheme, wheel, progress, wheelSchemeRandom);
  if (!option) return false;
  var state = (_wheelSchemeSpin = { option: option, spinning: true, frame: 0, rest: 0 }),
    rotation = wheelSchemeRotationForOption(scheme, wheel, progress, option),
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    duration = reduced ? 0 : Math.max(0, WHEEL_SCHEME_SPIN_MS),
    soundReady = wakeSound();
  $('wheel-game-spin').disabled = true;
  $('wheel-game-restart').disabled = true;
  followWheelSchemeFeed();
  // Flush the initial transform before starting the CSS transition, including immediate repeated opens.
  getComputedStyle(rotor).transform;
  rotor.style.transition = 'transform ' + duration + 'ms cubic-bezier(.12,.75,.06,1)';
  rotor.style.transform = 'rotate(' + rotation + 'deg)';
  var animation = rotor.getAnimations().find(function (entry) {
      return entry.transitionProperty === 'transform';
    }),
    boundaries = [],
    before = 0,
    nextBoundary = 0;
  rotor.querySelectorAll('.wheel-scheme-sector').forEach(function (sector) {
    var first = 360 - before;
    for (var angle = first; angle <= rotation; angle += 360) boundaries.push(angle);
    before += Number(sector.dataset.sweep);
  });
  boundaries.sort(function (a, b) {
    return a - b;
  });
  function finish() {
    if (_wheelSchemeSpin !== state || !state.spinning) return;
    cancelAnimationFrame(state.frame);
    state.spinning = false;
    playSound('settle');
    showWheelSchemeOutcome(
      option,
      wheelSchemeAvailableRows(scheme, wheel, progress).findIndex(function (row) {
        return row.option.id === option.id;
      })
    );
    state.rest = setTimeout(function () {
      commitWheelSchemeSpin(item, option.id);
    }, WHEEL_SCHEME_REST_MS);
  }
  function sample() {
    if (_wheelSchemeSpin !== state || !state.spinning) return;
    // The browser supplies eased transition progress; it remains aligned with the rendered rotor.
    var progress = animation.effect.getComputedTiming().progress,
      angle = (progress == null ? 1 : progress) * rotation,
      crossed = false;
    while (nextBoundary < boundaries.length && boundaries[nextBoundary] <= angle) {
      crossed = true;
      nextBoundary++;
    }
    // Sub-frame crossings coalesce to one click; delayed/background frames never queue a burst of tones. A fast wheel
    // purrs, and each peg it creeps over towards the end is heard on its own, a little fuller and lower.
    if (crossed && progress != null) playSound('tick', { gain: 0.45 + 0.55 * progress, rate: 1.08 - 0.14 * progress });
    state.frame = requestAnimationFrame(sample);
  }
  if (animation && duration > 0) {
    state.frame = requestAnimationFrame(sample);
    animation.finished.then(finish, finish);
  } else {
    // Let the tap's resume and the clip decode settle before the single reduced-motion landing, but never
    // hold the result behind an audio stack that does not answer.
    Promise.race([
      soundReady,
      new Promise(function (resolve) {
        setTimeout(resolve, WHEEL_SCHEME_SOUND_WAIT_MS);
      }),
    ]).then(finish);
  }
  return true;
}
// The wheel at rest: its sector and its line in the list stand out, and the name below gives way to the result.
function showWheelSchemeOutcome(option, index) {
  var stage = $('wheel-game-stage'),
    line = stage.querySelectorAll('.wheel-game-option-list > li')[index];
  stage.querySelectorAll('.wheel-scheme-sector').forEach(function (sector, at) {
    sector.classList.toggle('is-hit', at === index);
  });
  if (line) {
    line.classList.add('is-hit');
    line.parentElement.scrollTop = line.offsetTop - line.parentElement.offsetTop - 24;
  }
  stage.firstElementChild.classList.add('is-settled');
  $('wheel-game-outcome').textContent = option.label || option.id;
}
async function commitWheelSchemeSpin(item, optionId) {
  if (_wheelSchemeBusy || !item) return false;
  var scheme = normalizedWheelScheme(item),
    progress = (item.progress = wheelSchemeNormalizedProgress(item, scheme)),
    before = wheelSchemeProgressCopy(progress);
  _wheelSchemeBusy = true;
  _wheelSchemeFeedView.following = true;
  try {
    var result = YeyuWheelScheme.commitSpin(scheme, progress, optionId, wheelSchemeRandom);
    item.progress = result.progress;
    await saveData('wheels', { urgent: true });
    cancelWheelSchemeSpin();
    // The biography starts right away and covers the stage's error panel, so say it here once.
    if (result.progress.automaticError)
      toast(
        '方案无法继续：' + wheelSchemeAutomaticErrorText(result.progress.automaticError) + '请检查方案文件。',
        'err'
      );
    if (result.progress.status === 'finished' || !result.progress.currentWheelId)
      return await beginWheelSchemeBiography(item);
    return true;
  } catch {
    item.progress = before;
    toast('这一转没有保存成功，请重新转动', 'err');
    return false;
  } finally {
    cancelWheelSchemeSpin();
    _wheelSchemeBusy = false;
    renderWheelSchemeGame();
    renderWheelSchemeLibrary();
  }
}
async function copyWheelSchemeBiography() {
  var item = activeWheelSchemeItem(),
    text = String((item && item.progress && item.progress.biography) || '');
  if (!text) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
    else {
      var area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    toast('人物志已复制', 'ok');
    return true;
  } catch {
    toast('复制失败，请长按人物志正文选择复制', 'err');
    return false;
  }
}
