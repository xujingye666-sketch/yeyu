// ===== The way through a wheel game, and the book at its end =====
// How a game looks, drawn from its saved progress alone; 44-wheel-game.js owns the game. A game is a road over a map:
// every scheme has a terrain of its own, a turn is a stop on the road, and the wheel stands where the road goes on.
// Once a biography exists the page is that book instead, and the road folds away behind it.
var WHEEL_MAP_PERIOD = 720,
  WHEEL_MAP_CELL = 8,
  WHEEL_MAP_LEVELS = 13,
  WHEEL_MAP_PARALLAX = 0.28,
  _wheelMapKey = '';
// The same numbers for the same scheme, every time.
function wheelJourneyRandom(text) {
  var state = Array.from(String(text)).reduce(function (sum, letter) {
    return Math.imul(sum ^ letter.codePointAt(0), 16777619);
  }, 2166136261);
  return function () {
    state = (state + 0x6d2b79f5) | 0;
    var mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
// Heights of a terrain that repeats every WHEEL_MAP_PERIOD downwards, so the map can scroll without an end.
function wheelMapTerrain(id) {
  var random = wheelJourneyRandom(id),
    turn = 2 * Math.PI,
    waves = Array.from({ length: 11 }, function () {
      var down = Math.floor(random() * 7) - 3,
        across = (random() * 2 - 1) * 3.2;
      return {
        x: (across * turn) / 420,
        y: (down * turn) / WHEEL_MAP_PERIOD,
        phase: random() * turn,
        height: 1 / (0.7 + Math.hypot(across, down)),
      };
    }),
    bend = random() * turn;
  return function (x, y) {
    var bent = x + 34 * Math.sin((2 * turn * y) / WHEEL_MAP_PERIOD + bend) + 16 * Math.sin(x / 47 + bend);
    return waves.reduce(function (sum, wave) {
      return sum + wave.height * Math.sin(bent * wave.x + y * wave.y + wave.phase);
    }, 0);
  };
}
// The contour of one height, cell by cell (marching squares), added to `pen`'s path.
function traceWheelMapLevel(pen, heights, columns, rows, level) {
  var at = function (from, to) {
    return (level - from) / (to - from);
  };
  for (var row = 0; row < rows; row++)
    for (var column = 0; column < columns; column++) {
      var index = row * (columns + 1) + column,
        a = heights[index],
        b = heights[index + 1],
        c = heights[index + columns + 2],
        d = heights[index + columns + 1],
        cuts = [];
      if (a > level !== b > level) cuts.push([column + at(a, b), row]);
      if (b > level !== c > level) cuts.push([column + 1, row + at(b, c)]);
      if (d > level !== c > level) cuts.push([column + at(d, c), row + 1]);
      if (a > level !== d > level) cuts.push([column, row + at(a, d)]);
      for (var cut = 0; cut + 1 < cuts.length; cut += 2) {
        pen.moveTo(cuts[cut][0] * WHEEL_MAP_CELL, cuts[cut][1] * WHEEL_MAP_CELL);
        pen.lineTo(cuts[cut + 1][0] * WHEEL_MAP_CELL, cuts[cut + 1][1] * WHEEL_MAP_CELL);
      }
    }
}
// Contour lines in the scheme's own colours, from its first in the valleys to its last on the peaks; every fourth
// line is a stronger one, as on a printed map.
function drawWheelGameMap(item) {
  var view = $('wheel-game-view'),
    canvas = $('wheel-game-map'),
    width = view.clientWidth,
    height = view.clientHeight + WHEEL_MAP_PERIOD,
    colors = wheelSchemePaletteColors(item),
    key = [item.id, width, height, colors].join();
  if (!width || key === _wheelMapKey) return;
  _wheelMapKey = key;
  var scale = Math.min(2, window.devicePixelRatio || 1),
    columns = Math.ceil(width / WHEEL_MAP_CELL),
    rows = Math.ceil(height / WHEEL_MAP_CELL),
    terrain = wheelMapTerrain(item.id),
    heights = new Float32Array((columns + 1) * (rows + 1)),
    low = Infinity,
    high = -Infinity;
  for (var index = 0; index < heights.length; index++) {
    var value = terrain((index % (columns + 1)) * WHEEL_MAP_CELL, Math.floor(index / (columns + 1)) * WHEEL_MAP_CELL);
    heights[index] = value;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.style.height = height + 'px';
  var pen = canvas.getContext('2d'),
    inks = wheelSchemePalette(3, colors, view);
  pen.scale(scale, scale);
  pen.lineCap = 'round';
  for (var line = 1; line < WHEEL_MAP_LEVELS; line++) {
    var major = line % 4 === 0;
    pen.beginPath();
    traceWheelMapLevel(pen, heights, columns, rows, low + ((high - low) * line) / WHEEL_MAP_LEVELS);
    pen.strokeStyle = inks[Math.min(2, Math.floor((line * 3) / WHEEL_MAP_LEVELS))].fill;
    pen.globalAlpha = major ? 0.62 : 0.34;
    pen.lineWidth = major ? 1.1 : 0.7;
    pen.stroke();
  }
}
// The map is further away than the road, so it passes more slowly.
function moveWheelGameMap(top) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $('wheel-game-map').style.transform = 'translateY(' + -((top * WHEEL_MAP_PARALLAX) % WHEEL_MAP_PERIOD) + 'px)';
}
// A stretch of road that crosses from one side of the page to the other: a pale verge under a fine line that takes
// the colour of the stop it leads to.
function wheelWayHtml(id, from, to, ink, nextInk) {
  var path = 'M' + from + ' 0C' + from + ' 58 ' + to + ' 42 ' + to + ' 100';
  return (
    '<svg class="wheel-way" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>' +
    '<linearGradient id="' +
    id +
    '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100"><stop offset=".15" stop-color="' +
    ink +
    '"/><stop offset=".85" stop-color="' +
    nextInk +
    '"/></linearGradient></defs><path class="wheel-way-verge" stroke="url(#' +
    id +
    ')" d="' +
    path +
    '"/><path stroke="url(#' +
    id +
    ')" d="' +
    path +
    '"/></svg>'
  );
}
// What the wheel held when a turn was spun: the share its result had, how many others there were and the colour it
// stopped on. Null for saves without the snapshot this needs.
function wheelTurnOdds(scheme, turn, history, colors) {
  var wheel = YeyuWheelScheme.wheelById(scheme, turn.wheelId),
    record = (turn.records || []).find(function (entry) {
      return entry && entry.wheelId === turn.wheelId && entry.mode === 'normal';
    });
  if (!wheel || !record || !turn.beforeStats) return null;
  var rows = wheelSchemeAvailableRows(scheme, wheel, { stats: turn.beforeStats, history: history }),
    at = rows.findIndex(function (row) {
      return row.option.id === record.optionId;
    }),
    total = rows.reduce(function (sum, row) {
      return sum + row.weight;
    }, 0);
  if (at < 0 || !(total > 0)) return null;
  return {
    record: record,
    share: rows[at].weight / total,
    others: rows.length - 1,
    ink: wheelSchemePalette(rows.length, colors, $('wheel-game-view'))[at].fill,
  };
}
function wheelShareText(share) {
  return share > 0 && share < 0.01 ? '<1%' : Math.round(share * 100) + '%';
}
// The roads not taken: a twig for each other result, up to three, on the side the road turns away from.
function wheelTwigsHtml(count) {
  var twigs = [
    ['M30 0C30 14 22 20 14 26', 12, 28],
    ['M30 0C30 24 27 34 25 42', 24.5, 45],
    ['M30 0C30 8 20 9 9 10', 6, 10.5],
  ].slice(0, count);
  if (!twigs.length) return '';
  return (
    '<svg class="wheel-twigs" viewBox="0 0 32 48" aria-hidden="true">' +
    twigs
      .map(function (twig) {
        return '<path d="' + twig[0] + '"/><circle cx="' + twig[1] + '" cy="' + twig[2] + '" r="2.4"/>';
      })
      .join('') +
    '</svg>'
  );
}
// Changes read as one line of plain text: each stat's name, then its signed delta in accent ink.
function wheelSchemeRecordChangesHtml(record) {
  var changes = Array.isArray(record.changedStats)
    ? record.changedStats.filter(function (stat) {
        return stat && Number.isFinite(Number(stat.delta));
      })
    : null;
  if (!changes) return record.changedStatsText ? '<p>' + esc(String(record.changedStatsText)) + '</p>' : '';
  if (!changes.length) return '';
  return (
    '<ul class="wheel-game-record-changes">' +
    changes
      .map(function (stat) {
        return (
          '<li>' +
          esc(String(stat.name || stat.id || '')) +
          ' <b>' +
          esc(wheelSchemeDeltaText(Number(stat.delta))) +
          '</b></li>'
        );
      })
      .join('') +
    '</ul>'
  );
}
function wheelSchemeRecordHtml(record, share) {
  record = record || {};
  return (
    '<div class="wheel-game-record"><small>' +
    esc(String(record.wheelName || record.wheelId || '转盘')) +
    (share == null ? '' : '<span>' + esc(wheelShareText(share)) + '</span>') +
    '</small><h3>' +
    esc(String(record.label || record.optionId || '结果')) +
    '</h3>' +
    (record.note ? '<p>' + esc(String(record.note)) + '</p>' : '') +
    wheelSchemeRecordChangesHtml(record) +
    '</div>'
  );
}
// One stop: a ring with the turn's number, lit as far round as the result was likely, what each wheel gave beside it
// and the road on. The stops change sides, a little off the line each, the same way every time.
function wheelStopHtml(stop, next) {
  var turn = stop.turn,
    long = (turn.records || []).some(function (record) {
      return String((record && record.note) || '').length > 36;
    });
  return (
    '<article class="wheel-game-turn ' +
    (stop.x < 50 ? 'is-left' : 'is-right') +
    (long ? ' is-long' : '') +
    '" style="--x:' +
    stop.x +
    '%;--ink:' +
    stop.ink +
    '"><span class="wheel-stop" role="img" aria-label="第 ' +
    stop.number +
    ' 转"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/>' +
    (stop.odds
      ? '<circle cx="24" cy="24" r="21" pathLength="100" stroke-dasharray="' +
        Math.max(1.5, stop.odds.share * 100).toFixed(2) +
        ' 100"/>'
      : '') +
    '</svg><b aria-hidden="true">' +
    stop.number +
    '</b></span><div class="wheel-stop-text">' +
    (turn.records || [])
      .map(function (record) {
        return wheelSchemeRecordHtml(record, stop.odds && stop.odds.record === record ? stop.odds.share : null);
      })
      .join('') +
    '</div>' +
    (stop.odds ? wheelTwigsHtml(Math.min(3, stop.odds.others)) : '') +
    wheelWayHtml('wheel-way-' + stop.number, stop.x, next.x, stop.ink, next.ink) +
    '</article>'
  );
}
function wheelJourneyHtml(item, scheme, progress) {
  var random = wheelJourneyRandom(item.id),
    colors = wheelSchemePaletteColors(item),
    end = { x: 50, ink: 'var(--t-dim)' },
    history = [],
    stops = (progress.turns || []).map(function (turn, index) {
      var odds = wheelTurnOdds(scheme, turn || {}, history, colors),
        near = Math.round(14 + random() * 9);
      history = history.concat((turn && turn.records) || []);
      return {
        turn: turn || {},
        number: Math.max(1, Number(turn && turn.number) || index + 1),
        odds: odds,
        ink: odds ? odds.ink : 'var(--accent-ink)',
        x: index % 2 ? 100 - near : near,
      };
    });
  return (
    '<div class="wheel-game-opening"><p>' +
    esc(scheme.description || '转动每一轮，由结果共同写成这一次人生。') +
    '</p>' +
    wheelWayHtml('wheel-way-0', 50, (stops[0] || end).x, end.ink, (stops[0] || end).ink) +
    '</div>' +
    stops
      .map(function (stop, index) {
        return wheelStopHtml(stop, stops[index + 1] || end);
      })
      .join('')
  );
}
// ----- Stats -----
// A stat has no stated limit, so a bar needs a scale: the small stats of a scheme share one, ten or a hundred, and a
// larger stat is measured against the next power of ten above it.
function wheelStatScale(rows) {
  var power = function (value) {
      return Math.pow(10, Math.max(1, Math.ceil(Math.log10(Math.max(1, value)))));
    },
    small = rows.reduce(function (most, value) {
      return value <= 100 ? Math.max(most, value) : most;
    }, 0);
  return function (value) {
    var size = Math.abs(Number(value) || 0);
    return Math.min(1, size / Math.max(power(size), power(small)));
  };
}
// ----- Book -----
// A biography opens with its title in 《》 on a line of its own, which names the cover; the prose starts below it. Books
// written before the prompt fixed that form may have the line without the marks or with Markdown around it. While a
// book is being written, a title in its marks appears on the cover as it comes; any other waits for its line to end.
function wheelBookParts(text, fallback) {
  var source = String(text || '').replace(/^\s+/, ''),
    found =
      source.match(/^[#*\s]*《([^《》\n]{0,40})(?:》\**[ \t\r]*(?:\n\s*|$)|$)/) ||
      source.match(/^[#*\s]*([^《》#*\n。！？!?…，,；;：:“”]{1,24})\**[ \t\r]*\n\s*/);
  return {
    title: (found && found[1].trim()) || fallback,
    body: found ? source.slice(found[0].length) : source,
  };
}
function wheelBookCoverHtml(title, progress) {
  var turns = progress.turns || [],
    label = function (turn, last) {
      var records = (turn && turn.records) || [],
        record = records[last ? records.length - 1 : 0];
      return record ? String(record.label || record.optionId || '') : '';
    },
    first = label(turns[0], false),
    final = label(turns[turns.length - 1], true);
  return (
    '<header class="wheel-book-cover"><h2 id="wheel-book-title">' +
    esc(title) +
    '</h2><p>共 ' +
    turns.length +
    ' 转' +
    (first ? '<br>始于' + esc(first) : '') +
    (final && turns.length > 1 ? '<br>终于' + esc(final) : '') +
    '</p></header>'
  );
}
// Where every visible stat began and where it ended, on one line each.
function wheelBookStatsHtml(scheme, progress) {
  var before = YeyuWheelScheme.visibleStats(scheme, YeyuWheelScheme.initialStats(scheme)),
    after = YeyuWheelScheme.visibleStats(scheme, progress.stats || {});
  if (!after.length) return '';
  var share = wheelStatScale(
    before.concat(after).map(function (stat) {
      return Math.abs(stat.value);
    })
  );
  return (
    '<section class="wheel-book-stats"><h3>从开局到终局</h3><ul>' +
    after
      .map(function (stat, index) {
        var from = share(before[index].value) * 100,
          to = share(stat.value) * 100;
        return (
          '<li><span>' +
          esc(stat.name) +
          '</span><i class="' +
          (to < from ? 'is-down' : '') +
          '" style="--from:' +
          Math.min(from, to).toFixed(1) +
          '%;--to:' +
          Math.max(from, to).toFixed(1) +
          '%;--end:' +
          to.toFixed(1) +
          '%" aria-hidden="true"></i><small>' +
          esc(wheelSchemeCompactNumber(before[index].value)) +
          '</small><b>' +
          esc(wheelSchemeCompactNumber(stat.value)) +
          '</b></li>'
        );
      })
      .join('') +
    '</ul></section>'
  );
}
// The finished book, or the one being written while `live` holds its draft.
function wheelBookHtml(item, scheme, progress, live) {
  var parts = wheelBookParts(live ? live.content : progress.biography, scheme.title),
    turns = (progress.turns || []).length;
  return (
    '<article class="wheel-game-biography' +
    (live ? ' wheel-game-biography-live" aria-busy="true' : '') +
    '">' +
    wheelBookCoverHtml(parts.title, progress) +
    (live
      ? '<div class="wheel-game-biography-thinking" id="wheel-game-biography-live-reasoning">' +
        reasoningBlockHtml(live.reasoning, null, live.reasoningTimer.state()) +
        '</div>'
      : '') +
    '<div class="wheel-game-biography-text">' +
    (live
      ? '<span id="wheel-game-biography-live-text">' +
        esc(parts.body) +
        '</span><span class="stream-cursor" aria-hidden="true"></span>'
      : esc(parts.body)) +
    '</div>' +
    (live
      ? ''
      : wheelBookStatsHtml(scheme, progress) +
        (turns
          ? '<details class="wheel-book-journey"><summary>走过的路<span>' +
            turns +
            ' 转</span></summary><div>' +
            wheelJourneyHtml(item, scheme, progress) +
            '</div></details>'
          : '') +
        '<div class="wheel-game-biography-actions"><button type="button" class="btn" onclick="copyWheelSchemeBiography()">复制</button>' +
        (progress.pendingBiography
          ? ''
          : '<button type="button" class="btn" id="wheel-game-regenerate-biography" onclick="regenerateWheelSchemeBiography()">重新生成</button><button type="button" class="btn" onclick="restartActiveWheelSchemeGame()">再开一局</button>') +
        '</div>') +
    '</article>'
  );
}
