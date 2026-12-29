// ===== Chat UI =====
var _themeState = 'dark',
  _currentBackgroundMetrics = null,
  // Palette taken from the current background (null: no picture). A named theme only covers it, so
  // leaving the named theme shows this palette again.
  _backgroundPalette = null,
  _backgroundFront = 'a',
  _backgroundAnalysisToken = 0,
  _systemBarTimer = null,
  // What a card's surface puts under the status bar, 'dark' or 'light'; '' leaves it to the theme.
  _systemBarsGround = '',
  _currentPaletteSeeds = ['#5b5b5b', '#5b5b5b', '#5b5b5b'],
  _currentPaletteClusters = [],
  _currentSemanticSourceColors = [],
  _currentPaletteNeutral = true;
const PALETTE_ALGORITHM_VERSION = 1501;
var _paletteCache = new Map();
function applyTheme(theme) {
  theme = theme === 'light' ? 'light' : 'dark';
  var changed = _themeState !== theme;
  _themeState = theme;
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme;
  syncThemeColorMeta();
  applyReadingTones(theme);
  if (typeof risuRefreshFrameAppearance === 'function') risuRefreshFrameAppearance();
  if (changed) hostChangeEmit('THEME_UPDATED');
  clearTimeout(_systemBarTimer);
  _systemBarTimer = setTimeout(applySystemBars, changed ? 180 : 0);
}
function applySystemBars() {
  if (!window.AndroidBridge || typeof AndroidBridge.setSystemBars !== 'function') return;
  try {
    AndroidBridge.setSystemBars((_systemBarsGround || _themeState) === 'light');
  } catch {
    // Native bridge missing on this build: the call is optional.
  }
}
function setSystemBarsGround(ground) {
  if (_systemBarsGround === ground) return;
  _systemBarsGround = ground;
  clearTimeout(_systemBarTimer);
  _systemBarTimer = setTimeout(applySystemBars, 0);
}

// The settings page shows a theme before it is saved; '' returns to the saved one.
var _themePreviewMode = '';
function previewThemeMode(mode) {
  if (mode === ((D && D.settings && D.settings.themeMode) || 'auto')) mode = '';
  if (mode === _themePreviewMode) return;
  _themePreviewMode = mode;
  applyConfiguredTheme();
}
function applyConfiguredTheme() {
  var mode = _themePreviewMode || (D && D.settings && D.settings.themeMode) || 'auto';
  applyTheme(window.YeyuPure.resolveThemeMode(mode, _currentBackgroundMetrics));
  var named = ((D && D.settings && D.settings.backgroundThemes) || []).find(function (row) {
    return row.name === D.settings.activeBackgroundTheme;
  });
  if (named) applyAccentPalette(named.colors);
  else if (_backgroundPalette) applyAccentPalette(_backgroundPalette.colors, _backgroundPalette);
  else resetAccentColor();
  if (typeof risuRefreshFrameAppearance === 'function') risuRefreshFrameAppearance();
}
// 背景模糊档位 0–100 线性映射到 0–10px；默认档 50 等于沉浸模式原本的 blur(5px)。
const IMMERSIVE_BACKGROUND_BLUR_DEFAULT = 50;
function normalizeImmersiveBackgroundBlur(level) {
  var value = Math.round(Number(level));
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : IMMERSIVE_BACKGROUND_BLUR_DEFAULT;
}
function immersiveBackgroundBlurCss(settings) {
  return normalizeImmersiveBackgroundBlur(settings && settings.immersiveBackgroundBlur) / 10 + 'px';
}
function applyMessageStyle() {
  var immersive = !!(D && D.settings && D.settings.messageStyle === 'immersive');
  document.body.classList.toggle('message-style-immersive', immersive);
  document.documentElement.style.setProperty('--immersive-bg-blur', immersiveBackgroundBlurCss(D && D.settings));
  document.body.classList.toggle(
    'immersive-bg-clear',
    immersive && normalizeImmersiveBackgroundBlur(D.settings.immersiveBackgroundBlur) === 0
  );
  applyReadingTones(_themeState);
  scheduleReadingLight();
  if (typeof risuRefreshFrameAppearance === 'function') risuRefreshFrameAppearance();
  if (typeof cardFrontendResizeFullscreen === 'function') requestAnimationFrame(cardFrontendResizeFullscreen);
}
function characterImageFieldExists(char, field) {
  return !!(
    char &&
    (char[field] || (char._media && char._media[field]) || (char._mediaBlobs && char._mediaBlobs[field]))
  );
}
function characterBackgroundField(char) {
  if (!char) return '';
  if (characterImageFieldExists(char, 'background_image')) return 'background_image';
  var meta = char.importMeta || {},
    avatarDerived = meta.embeddedCardImage || meta.backgroundPresentation === 'avatar-derived';
  return avatarDerived &&
    meta.backgroundExplicit === false &&
    !meta.derivedBackgroundDisabled &&
    characterImageFieldExists(char, 'avatar_image')
    ? 'avatar_image'
    : '';
}
function derivedCharacterBackground(char) {
  var field = characterBackgroundField(char);
  return field
    ? typeof displayImageSrc === 'function'
      ? displayImageSrc(char, field)
      : String(char[field] || '')
    : '';
}
function setThemeProgress(show, text) {
  var el = $('theme-transition');
  if (el) {
    var label = el.querySelector('span');
    if (label && text) label.textContent = text;
    el.classList.toggle('show', !!show);
  }
}
function invalidateBackgroundThemeRequest() {
  _backgroundAnalysisToken++;
}
function isBackgroundThemeRequestCurrent(token, charId) {
  var current = typeof getChar === 'function' ? getChar() : null;
  return token === _backgroundAnalysisToken && String((current && current.id) || '') === String(charId || '');
}
function commitBackgroundTheme(imgSrc, result, token, charId, done) {
  if (!isBackgroundThemeRequestCurrent(token, charId)) {
    if (done) done();
    return;
  }
  var next = _backgroundFront === 'a' ? 'b' : 'a',
    front = $('bg-layer-' + _backgroundFront),
    back = $('bg-layer-' + next);
  if (!front || !back) {
    setThemeProgress(false);
    if (done) done();
    return;
  }
  back.style.backgroundImage = imgSrc ? 'url("' + imgSrc + '")' : '';
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      if (!isBackgroundThemeRequestCurrent(token, charId)) {
        if (done) done();
        return;
      }
      markBackgroundPresence(!!imgSrc);
      hostChangeEmit('BACKGROUND_CHANGED', [back.style.backgroundImage || 'none']);
      _currentBackgroundMetrics = result ? result.metrics : null;
      _backgroundPalette = result
        ? {
            colors: result.colors,
            semanticColors: result.semanticColors,
            clusters: result.clusters,
            field: result.field,
            neutral: !!result.neutral,
          }
        : null;
      applyConfiguredTheme();
      back.classList.add('active');
      front.classList.remove('active');
      _backgroundFront = next;
      setTimeout(function () {
        if (isBackgroundThemeRequestCurrent(token, charId)) {
          if (!front.classList.contains('active')) front.style.backgroundImage = '';
          setThemeProgress(false);
        }
        if (done) done();
      }, 480);
    });
  });
}
// Immersive text keys on whether a picture is on screen (tokens.css / chat.css `[data-background="image"]`);
// a grey picture still counts, which is why data-palette cannot serve.
function markBackgroundPresence(present) {
  // Immersive prose is laid out larger on a picture.
  holdReadingPlace(function () {
    if (present) document.documentElement.setAttribute('data-background', 'image');
    else document.documentElement.removeAttribute('data-background');
  });
  scheduleReadingLight();
}
function clearBackgroundThemeImmediately(token, charId) {
  if (!isBackgroundThemeRequestCurrent(token, charId)) return false;
  setThemeProgress(false);
  _currentBackgroundMetrics = null;
  _backgroundPalette = null;
  markBackgroundPresence(false);
  applyConfiguredTheme();
  ['a', 'b'].forEach(function (name) {
    var layer = $('bg-layer-' + name);
    if (layer) layer.style.backgroundImage = '';
  });
  return true;
}
// Crossfades to the character's background and theme. Callers paint the chat without waiting for it.
async function applyCharBackground(char) {
  var charId = (char && char.id) || '',
    token = ++_backgroundAnalysisToken;
  await cleanScriptBackgroundReferences();
  if (char) {
    await Promise.all([
      hydrateStoredMediaField(char, 'background_image'),
      hydrateStoredMediaField(char, 'avatar_image'),
    ]);
  }
  if (!isBackgroundThemeRequestCurrent(token, charId)) return;
  if (char) syncPortraitCovers(char);
  var selectedSource = await resolveScriptBackground(currentScriptBackgroundReference(char));
  return new Promise(function (resolve) {
    var imgSrc = safeImage(selectedSource, true),
      aspect =
        Math.round(
          ((document.documentElement.clientWidth || window.innerWidth || 1) /
            (document.documentElement.clientHeight || window.innerHeight || 1)) *
            20
        ) / 20,
      cacheKey = (charId || 'none') + '|' + PALETTE_ALGORITHM_VERSION + '|' + aspect;
    if (!imgSrc) {
      commitBackgroundTheme('', null, token, charId, resolve);
      return;
    }
    var cached = _paletteCache.get(cacheKey);
    if (cached && cached.src === imgSrc && cached.algorithmVersion === PALETTE_ALGORITHM_VERSION) {
      commitBackgroundTheme(
        imgSrc,
        {
          colors: cached.colors,
          semanticColors: cached.semanticColors,
          clusters: cached.clusters,
          field: cached.field,
          metrics: cached.metrics,
          neutral: cached.neutral,
          algorithmVersion: cached.algorithmVersion,
        },
        token,
        charId,
        resolve
      );
      return;
    }
    var settled = false,
      analysisTimer = setTimeout(function () {
        if (settled) return;
        settled = true;
        console.warn('角色背景分析超时，使用中性配色');
        commitBackgroundTheme(imgSrc, null, token, charId, resolve);
      }, 4000);
    analyzeImagePalette(imgSrc, function (result) {
      if (settled) return;
      settled = true;
      clearTimeout(analysisTimer);
      if (!isBackgroundThemeRequestCurrent(token, charId)) {
        resolve();
        return;
      }
      if (!result) {
        commitBackgroundTheme(imgSrc, null, token, charId, resolve);
        return;
      }
      _paletteCache.set(cacheKey, {
        src: imgSrc,
        colors: result.colors,
        semanticColors: result.semanticColors,
        clusters: result.clusters,
        field: result.field,
        metrics: result.metrics,
        neutral: !!result.neutral,
        algorithmVersion: result.algorithmVersion || PALETTE_ALGORITHM_VERSION,
      });
      if (_paletteCache.size > 40) _paletteCache.delete(_paletteCache.keys().next().value);
      commitBackgroundTheme(imgSrc, result, token, charId, resolve);
    });
  });
}

const NEUTRAL_PALETTE_SEED = '#5b5b5b';
function paletteHexList(list) {
  return Array.isArray(list)
    ? list.filter(function (hex) {
        return /^#[0-9a-f]{6}$/i.test(String(hex || ''));
      })
    : [];
}
function hexChannels(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function hexOklch(hex) {
  var rgb = hexChannels(hex);
  return pureApi().rgbToOklch(rgb[0], rgb[1], rgb[2]);
}
// Below this chroma a colour's hue is sampling noise, so it cannot seed a tint.
const ACHROMATIC_CHROMA = 0.03;
function isChromaticHex(hex) {
  return hexOklch(hex).C >= ACHROMATIC_CHROMA;
}
// A seed keeps the background colour's hue and lifts its chroma; tokens.css pins the lightness of
// every role, so the seed's own lightness never reaches the screen.
function paletteSeedHex(hex) {
  var lch = hexOklch(hex);
  return pureApi().oklchToHex(0.62, Math.max(0.14, Math.min(0.27, lch.C * 1.2)), lch.H);
}
function hexRgb(hex) {
  return hexChannels(hex).join(',');
}
function applyPaletteVariables(style, seeds, fieldSeeds) {
  style.setProperty('--accent', seeds[0]);
  style.setProperty('--accent-2', seeds[1]);
  style.setProperty('--accent-3', seeds[2]);
  style.setProperty('--accent-rgb', hexRgb(seeds[0]));
  fieldSeeds.forEach(function (hex, index) {
    style.setProperty('--field-' + (index + 1), hex);
  });
}
function applyAccentPalette(colors, options) {
  options = options || {};
  colors = paletteHexList(colors).filter(isChromaticHex);
  var neutral = options.neutral === true || !colors.length,
    semantic = paletteHexList(options.semanticColors),
    field = paletteHexList(options.field).map(function (hex) {
      return isChromaticHex(hex) ? hex : colors[0];
    }),
    root = document.documentElement;
  if (!semantic.length && !neutral) {
    let p = pureApi();
    semantic =
      p && p.buildSemanticPalette
        ? p.buildSemanticPalette(
            colors.map(function (hex) {
              return { hex: hex };
            })
          )
        : colors.slice();
  }
  var seeds = neutral
      ? [NEUTRAL_PALETTE_SEED, NEUTRAL_PALETTE_SEED, NEUTRAL_PALETTE_SEED]
      : [
          colors[0],
          colors[1] || colors[0],
          colors[2] || semantic.filter(isChromaticHex)[2] || colors[1] || colors[0],
        ].map(function (hex) {
          return paletteSeedHex(hex);
        }),
    // Saved background themes only keep the source colours; they spread over the quadrants in order.
    fieldSeeds = neutral
      ? [NEUTRAL_PALETTE_SEED, NEUTRAL_PALETTE_SEED, NEUTRAL_PALETTE_SEED, NEUTRAL_PALETTE_SEED]
      : (field.length === 4 ? field : [colors[0], colors[1] || colors[0], colors[2] || colors[0], colors[0]]).map(
          function (hex) {
            return paletteSeedHex(hex);
          }
        );
  applyPaletteVariables(root.style, seeds, fieldSeeds);
  applyAmbientLayout(neutral ? null : ambientGlowLayout(seeds.concat(fieldSeeds).join('')));
  root.dataset.palette = neutral ? 'neutral' : 'character';
  _currentPaletteSeeds = seeds;
  _currentPaletteNeutral = neutral;
  _currentPaletteClusters = !neutral && Array.isArray(options.clusters) ? options.clusters.slice() : [];
  _currentSemanticSourceColors = semantic.slice(0, 4);
  applyReadingTones(_themeState);
  syncThemeColorMeta();
}
// A .palette-scope element carries its own seeds instead of the character background's. New wheel
// schemes supply three or four colours, which use the same seed and field derivation as the background.
// A single colour keeps the previous wheel identity theme unchanged for existing schemes.
const PALETTE_SCOPE_HUE_SHIFT = 24;
function applyPaletteScopeSeeds(element, source) {
  var colors = paletteHexList(Array.isArray(source) ? source : [source]);
  if (!element || !colors.length) return;
  element.classList.toggle('wheel-multicolor', colors.length >= 3);
  var seeds;
  if (colors.length >= 3) {
    seeds = colors.slice(0, 3).map(paletteSeedHex);
  } else {
    var seed = paletteSeedHex(colors[0]),
      lch = hexOklch(seed);
    seeds = [seed].concat(
      [PALETTE_SCOPE_HUE_SHIFT, -PALETTE_SCOPE_HUE_SHIFT].map(function (shift) {
        return pureApi().oklchToHex(lch.L, lch.C, (lch.H + shift + 360) % 360);
      })
    );
  }
  var fieldSeeds =
    colors.length >= 3
      ? [seeds[0], seeds[1], seeds[2], colors[3] ? paletteSeedHex(colors[3]) : seeds[0]]
      : [seeds[0], seeds[1], seeds[2], seeds[0]];
  applyPaletteVariables(element.style, seeds, fieldSeeds);
  applyAmbientLayout(colors.length >= 3 ? ambientGlowLayout(seeds.concat(fieldSeeds).join('')) : null, element.style);
}
function resetAccentColor() {
  applyAccentPalette([], { neutral: true });
}
// Each ambient glow stays in its own corner, because it carries the colour found there; where in that
// corner it sits, its size and how far it reaches follow the palette, so the same background always
// gets the same light and another background gets another. The ranges keep every glow near its
// corner and both glows on a side meeting, so no layout piles the light up or leaves a blank band.
const AMBIENT_GLOW_CORNERS = [
  { left: true, top: true },
  { left: false, top: true },
  { left: true, top: false },
  { left: false, top: false },
];
function ambientGlowLayout(seed) {
  var pick = function (key, min, max) {
      return min + ((max - min) * pureApi().stablePercent(seed + '|' + key)) / 100;
    },
    dominant = Math.floor(pick('dominant', 0, 4)),
    glows = AMBIENT_GLOW_CORNERS.map(function (corner, index) {
      var inset = pick(index + 'x', -15, 40),
        rise = pick(index + 'y', -12, 28),
        boost = index === dominant ? 1.3 : 1;
      return {
        x: corner.left ? inset : 100 - inset,
        y: corner.top ? rise : 100 - rise,
        width: Math.min(160, pick(index + 'w', 70, 130) * boost),
        height: Math.min(84, pick(index + 'h', 34, 62) * boost),
        reach: pick(index + 'r', 70, 100),
      };
    });
  var spread = function (first, second, axis, least) {
    var short = least - (second[axis] - first[axis]);
    if (short <= 0) return;
    first[axis] -= short / 2;
    second[axis] += short / 2;
  };
  // Glows sharing a row or a column keep apart, and the two on a side still meet in the middle.
  spread(glows[0], glows[1], 'x', 45);
  spread(glows[2], glows[3], 'x', 45);
  [
    [0, 2],
    [1, 3],
  ].forEach(function (side) {
    var top = glows[side[0]],
      bottom = glows[side[1]];
    spread(top, bottom, 'y', 55);
    var gap = bottom.y - (bottom.height * bottom.reach) / 100 - (top.y + (top.height * top.reach) / 100) + 10;
    if (gap <= 0) return;
    top.height += (gap / 2) * (100 / top.reach);
    bottom.height += (gap / 2) * (100 / bottom.reach);
  });
  return glows;
}
function applyAmbientLayout(glows, targetStyle) {
  var style = targetStyle || document.documentElement.style,
    percent = function (value) {
      return Math.round(value * 10) / 10 + '%';
    };
  AMBIENT_GLOW_CORNERS.forEach(function (_, index) {
    var name = '--ambient-' + (index + 1),
      glow = glows && glows[index];
    if (!glow) {
      style.removeProperty(name + '-geometry');
      style.removeProperty(name + '-reach');
      return;
    }
    style.setProperty(
      name + '-geometry',
      percent(glow.width) + ' ' + percent(glow.height) + ' at ' + percent(glow.x) + ' ' + percent(glow.y)
    );
    style.setProperty(name + '-reach', percent(glow.reach));
  });
}
// Custom properties keep relative colours unresolved; a hidden styled probe yields the real --bg-base.
function syncThemeColorMeta() {
  var meta = $('theme-color-meta');
  if (!meta) return;
  var probe = $('theme-color-probe');
  if (!probe) {
    probe = document.createElement('i');
    probe.id = 'theme-color-probe';
    probe.hidden = true;
    probe.style.color = 'var(--bg-base)';
    document.head.appendChild(probe);
  }
  meta.setAttribute('content', getComputedStyle(probe).color);
}
function blendHex(fg, bg, alpha) {
  var a = hexChannels(fg),
    b = hexChannels(bg);
  return (
    '#' +
    a
      .map(function (v, i) {
        return Math.round(v * alpha + b[i] * (1 - alpha))
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}
// The nearest lightness of a colour, its hue kept, at which it reads.
function shiftInk(hex, darkInk, reads) {
  var h = rgbToHsl.apply(null, hexChannels(hex)),
    target = darkInk ? 0.1 : 0.96;
  for (var i = 0; i < 28; i++) {
    var candidate = hslToHex(h);
    if (reads(candidate)) return candidate;
    h[2] += (target - h[2]) * 0.18;
  }
  return hslToHex(h);
}
function ensureToneContrast(hex, backgrounds, darkInk, minRatio) {
  var p = pureApi();
  return shiftInk(hex, darkInk, function (candidate) {
    return backgrounds.every(function (bg) {
      return (p && p.contrastRatio ? p.contrastRatio(candidate, bg) : 7) >= (minRatio || 4.5);
    });
  });
}
// Reading tones separate narration/bold, dialogue, annotations and user directives. The hues come from the picture:
// dialogue takes the most vivid colour that is really seen in it, narration the companion hue carrying the most colour,
// annotations a card hue far from both or else a warm/cool opposite the card may not have, directives a hue clear of
// all three. Each tone is then placed in that order at the first lightness, then the first hue, whose final colour
// keeps its distance from those already placed. A grey picture gets fixed hues; without a background every role is
// grey, told apart by weight and the directive tint.
const READING_TONE_ROLES = ['narration', 'bold', 'quote', 'paren', 'bracket'];
const READING_NEUTRAL_LEVELS = {
  bold: { light: 0.44, dark: 0.9 },
  quote: { light: 0.46, dark: 0.88 },
  paren: { light: 0.48, dark: 0.86 },
  bracket: { light: 0.4, dark: 0.92 },
};
// Least OKLab distance between two of narration, dialogue and annotations, and from a directive to any of them.
const READING_GAP = 0.105;
const READING_BRACKET_GAP = 0.085;
// The share of the picture a hue family has to hold to count in full as a colour of the card; a small patch counts
// for less, and below half of this it cannot colour the narration.
const READING_PRESENCE = 0.15;
function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function readingHueGap(first, second) {
  var diff = Math.abs((((Number(first) - Number(second)) % 360) + 360) % 360);
  return Math.min(diff, 360 - diff);
}
function readingToneDistance(first, second) {
  var a = hexOklch(first),
    b = hexOklch(second),
    cross = 2 * a.C * b.C * Math.cos(((a.H - b.H) * Math.PI) / 180);
  return Math.sqrt(Math.max(0, (a.L - b.L) * (a.L - b.L) + a.C * a.C + b.C * b.C - cross));
}
function readingToneContrastHex(spec, ground, darkInk) {
  var p = pureApi(),
    current = spec.L,
    step = darkInk ? -0.015 : 0.015,
    hex = p.oklchToHex(current, spec.C, spec.H);
  for (var i = 0; i < 42; i++) {
    if (p.contrastRatio(hex, ground) >= 4.5) return hex;
    current = clampNumber(current + step, 0.08, 0.98);
    hex = p.oklchToHex(current, spec.C, spec.H);
  }
  return ensureToneContrast(hex, [ground], darkInk, 4.5);
}
// The picture's colours; saved background themes keep no clusters, so each of their colours counts in full.
function readingSourceCandidates() {
  var clusters = _currentPaletteClusters.length
    ? _currentPaletteClusters
    : _currentSemanticSourceColors.map(function (hex) {
        return { hex: hex, share: 1, support: 1 };
      });
  return clusters
    .map(function (cluster) {
      var lch = hexOklch(cluster.hex);
      return { C: lch.C, H: lch.H, share: cluster.share, presence: Math.min(1, cluster.support / READING_PRESENCE) };
    })
    .filter(function (source) {
      return source.C >= ACHROMATIC_CHROMA;
    });
}
function readingBest(sources, score) {
  return sources.reduce(function (best, source) {
    return !best || score(source) > score(best) ? source : best;
  }, null);
}
// Hues at least `clear` from every used one: the card's own, most vivid and distant first, then the wheel's by
// closeness to `anchor`.
function readingFreeHues(candidates, used, clear, anchor) {
  function room(hue) {
    return Math.min.apply(
      null,
      used.map(function (other) {
        return readingHueGap(hue, other);
      })
    );
  }
  var card = candidates
      .filter(function (source) {
        return room(source.H) >= clear;
      })
      .sort(function (a, b) {
        return room(b.H) * 0.6 + b.C * 300 - room(a.H) * 0.6 - a.C * 300;
      })
      .map(function (source) {
        return { C: clampNumber(source.C, 0.115, 0.18), H: source.H };
      }),
    wheel = [];
  for (var hue = 0; hue < 360; hue += 4) if (room(hue) >= clear) wheel.push({ C: 0.12, H: hue });
  function penalty(source) {
    return readingHueGap(source.H, anchor) * 1.15 - Math.min(room(source.H), 100) * 0.85;
  }
  return card.concat(
    wheel.sort(function (a, b) {
      return penalty(a) - penalty(b);
    })
  );
}
// What each role may take, in order of preference. Null when the picture has no hue of its own.
function readingPictureHues() {
  var candidates = _currentPaletteNeutral ? [] : readingSourceCandidates(),
    quote = readingBest(candidates, function (source) {
      return source.C * source.presence;
    });
  if (!quote)
    return {
      quote: { C: 0.145, H: 352 },
      bold: { C: 0.01, H: 250 },
      paren: [{ C: 0.14, H: 68 }],
      bracket: [{ C: 0.14, H: 168 }],
    };
  var companion = readingBest(
      candidates.filter(function (source) {
        return source.presence >= 0.5 && readingHueGap(source.H, quote.H) >= 35;
      }),
      function (source) {
        return source.C * source.share;
      }
    ),
    // A card of one hue narrates in a soft neighbouring tint.
    bold = companion
      ? { C: clampNumber(companion.C, 0.1, 0.14), H: companion.H }
      : { C: Math.min(0.045, quote.C * 0.4), H: (quote.H + 35) % 360 },
    paren = readingFreeHues(candidates, [quote.H, bold.H], 55, (companion ? bold.H : quote.H) + 180);
  return {
    quote: quote,
    bold: bold,
    paren: paren,
    bracket: readingFreeHues(candidates, [quote.H, bold.H, paren[0].H], 40, paren[0].H + 180),
  };
}
// Pale blue and violet hold little chroma, so a tone may start at a lower lightness, down to `floor`, to keep its hue.
function readingVividLevel(source, level, floor) {
  while (level > floor && hexOklch(pureApi().oklchToHex(level, source.C, source.H)).C < source.C * 0.9) level -= 0.02;
  return level;
}
// The first source and lightness, stepping through `levels` from its first end, that stands `gap` clear of every placed tone; the
// clearest one when none does.
function placeReadingTone(sources, levels, placed, gap, contrast) {
  var from = levels[0],
    to = levels[1],
    best = '',
    bestGap = -1,
    steps = Math.round(Math.abs(to - from) / 0.02);
  for (var source of sources) {
    for (var i = 0; i <= steps; i++) {
      var hex = contrast({ L: from + (to > from ? 0.02 : -0.02) * i, C: source.C, H: source.H }),
        nearest = Math.min.apply(
          null,
          placed.map(function (other) {
            return readingToneDistance(hex, other);
          })
        );
      if (nearest >= gap) return hex;
      if (nearest > bestGap) {
        best = hex;
        bestGap = nearest;
      }
    }
  }
  return best;
}
function readingToneSet(darkInk, immersive, contrastSurfaces) {
  // Ink that reads on the surface nearest its own lightness reads on all of them.
  var p = pureApi(),
    ground = contrastSurfaces.reduce(function (near, surface) {
      var lighter = p.contrastRatio(surface, '#000000') > p.contrastRatio(near, '#000000');
      return lighter === darkInk ? near : surface;
    });
  function contrast(spec) {
    return readingToneContrastHex(spec, ground, darkInk);
  }
  var tones = {};
  if (document.documentElement.getAttribute('data-background') !== 'image' && _currentPaletteNeutral) {
    Object.keys(READING_NEUTRAL_LEVELS).forEach(function (role) {
      tones[role] = contrast({ L: READING_NEUTRAL_LEVELS[role][darkInk ? 'light' : 'dark'], C: 0, H: 0 });
    });
  } else {
    var hues = readingPictureHues(),
      quote = hues.quote,
      bold = hues.bold;
    tones.quote = contrast(
      darkInk
        ? { L: 0.41, C: clampNumber(quote.C * 1.25, 0.15, 0.24), H: quote.H }
        : { L: immersive ? 0.83 : 0.8, C: clampNumber(quote.C * 1.15, 0.11, 0.19), H: quote.H }
    );
    tones.bold = placeReadingTone(
      [bold],
      darkInk ? [0.4, 0.24] : [readingVividLevel(bold, 0.9, 0.8), 0.98],
      [tones.quote],
      READING_GAP,
      contrast
    );
    tones.paren = placeReadingTone(
      hues.paren,
      darkInk ? [0.41, 0.35] : [0.84, 0.9],
      [tones.quote, tones.bold],
      READING_GAP,
      contrast
    );
    tones.bracket = placeReadingTone(
      hues.bracket,
      darkInk ? [0.4, 0.32] : [0.9, 0.94],
      [tones.quote, tones.bold, tones.paren],
      READING_BRACKET_GAP,
      contrast
    );
  }
  tones.narration = tones.bold;
  return tones;
}
// The sRGB channel, 0 to 1, of the grey with this relative luminance.
function luminanceChannel(luminance) {
  var y = Math.max(0, Math.min(1, luminance));
  return y <= 0.0031308 ? 12.92 * y : 1.055 * Math.pow(y, 1 / 2.4) - 0.055;
}
// What the picture shows: its sampled clusters and quadrant colours plus its mean luminance as a grey.
// Null when no picture is on screen.
function pictureSamples() {
  var palette = _backgroundPalette,
    metrics = _currentBackgroundMetrics;
  if (document.documentElement.getAttribute('data-background') !== 'image' || (!palette && !metrics)) return null;
  var samples = palette ? paletteHexList(palette.colors).concat(paletteHexList(palette.field)) : [];
  if (metrics && Number.isFinite(metrics.luminance)) {
    var channel = Math.round(255 * luminanceChannel(metrics.luminance));
    samples.push('#' + channel.toString(16).padStart(2, '0').repeat(3));
  }
  return samples.length ? samples : null;
}
// The veils laid over the picture behind bubbles (base.css .bg-layer::after), modelled with the lightness, share of
// the primary seed's chroma and top/bottom alpha of tokens.css --overlay-image in each theme; keep the two in sync.
const IMAGE_VEILS = {
  dark: { lightness: 0.14, chromaShare: 0.12, alphas: [0.12, 0.3] },
  light: { lightness: 0.98, chromaShare: 0.035, alphas: [0.2, 0.34] },
};
function imageVeilTint(veil) {
  var accent = hexOklch(_currentPaletteSeeds[0]);
  return pureApi().oklchToHex(veil.lightness, accent.C * veil.chromaShare, accent.H);
}
function veiledPicture(samples, veil, alphas) {
  var tint = imageVeilTint(veil);
  return samples.flatMap(function (hex) {
    return alphas.map(function (alpha) {
      return blendHex(tint, hex, alpha);
    });
  });
}
// Immersive text on a picture is pale ink straight on it, in either theme, and the picture keeps its own light. What
// the text needs comes from the shade behind the passage being read (chat.css #reading-shade) and the halo along its
// strokes (tokens.css --immersive-text-shadow), which together cover at least IMMERSIVE_HALO of the ground next to a
// stroke: the reading tones are checked against that, a card's own colours, which carry no halo, against the picture
// as shown. A picture that cannot be analysed counts as white. `brightest` is that spot as shown and `surfaces` what
// the text is checked against. Null when the text sits on a bubble or the plain base.
const IMMERSIVE_INK_LIGHTNESS = 0.87;
const IMMERSIVE_HALO = 0.55;
// A message next to the one being read already stands partly in its shade, so the tones count on this much of it.
const IMMERSIVE_SHADE_COUNTED = 0.7;
function immersiveBackdrop() {
  var body = document.body;
  if (
    !body ||
    !body.classList.contains('message-style-immersive') ||
    document.documentElement.getAttribute('data-background') !== 'image'
  )
    return null;
  var peak = (_currentBackgroundMetrics && _currentBackgroundMetrics.peak) || '#ffffff',
    // As deep as the picture is bright.
    shade = Math.round(Math.max(0.1, Math.min(0.46, hexOklch(peak).L * 0.9 - 0.42)) * 100) / 100;
  return {
    brightest: peak,
    shade: shade,
    surfaces: body.classList.contains('immersive-bg-clear')
      ? clearPictureSurfaces()
      : [blendHex('#000000', blendHex('#000000', peak, shade * IMMERSIVE_SHADE_COUNTED), IMMERSIVE_HALO)],
  };
}
// Blur 0 shows the picture as it is, so there the drop shadow is all the backing the text gets: the tones are
// checked against the sampled colours under it (tokens.css --immersive-text-shadow-alpha), which keeps their hue.
function clearPictureSurfaces() {
  var shadowAlpha =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--immersive-text-shadow-alpha')) || 0;
  return Array.from(
    new Set(
      (pictureSamples() || ['#ffffff']).map(function (hex) {
        return blendHex('#000000', hex, shadowAlpha);
      })
    )
  );
}
// A token's resolved colour as sRGB hex plus alpha, read from a hidden styled probe (custom properties
// keep relative colours unresolved).
function tokenColor(name) {
  var probe = $('token-color-probe');
  if (!probe) {
    probe = document.createElement('i');
    probe.id = 'token-color-probe';
    probe.hidden = true;
    document.head.appendChild(probe);
  }
  probe.style.color = 'var(' + name + ')';
  return parseCssColor(getComputedStyle(probe).color);
}
// A computed colour as sRGB hex plus alpha; null for a colour space the page does not otherwise use.
function parseCssColor(text) {
  var match = /^(\w+)\((.*)\)$/.exec(String(text).trim()),
    space = match ? match[1] : '',
    parts = match ? match[2].split(/[\s,/]+/).filter(Boolean) : [];
  if (space === 'color') space = parts.shift();
  var n = parts.map(function (part) {
      return part === 'none' ? 0 : part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part);
    }),
    alpha = n.length > 3 ? n[3] : 1,
    channel = function (v) {
      return Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0');
    };
  if (space === 'oklch') return { hex: pureApi().oklchToHex(n[0], n[1], n[2]), alpha: alpha };
  if (space === 'oklab')
    return {
      hex: pureApi().oklchToHex(n[0], Math.hypot(n[1], n[2]), (Math.atan2(n[2], n[1]) * 180) / Math.PI),
      alpha: alpha,
    };
  if (space === 'srgb')
    return {
      hex:
        '#' +
        n
          .slice(0, 3)
          .map((v) => channel(v * 255))
          .join(''),
      alpha: alpha,
    };
  return /^rgba?$/.test(space) ? { hex: '#' + n.slice(0, 3).map(channel).join(''), alpha: alpha } : null;
}
// Bubble text is checked against both ends of the character bubble's wash (tokens.css --message-tint-1/2)
// over its translucent surface (--surface-message), laid over what is behind the bubble: the picture
// seen through both ends of the theme's veil, or the plain base with each corner glow.
function bubbleReadingUnderlays(theme) {
  var samples = pictureSamples(),
    backdrops;
  if (samples) {
    var veil = theme === 'light' ? IMAGE_VEILS.light : IMAGE_VEILS.dark;
    backdrops = veiledPicture(samples, veil, veil.alphas);
  } else {
    var base = tokenColor('--bg-base').hex;
    backdrops = [base].concat(
      [1, 2, 3, 4].map(function (index) {
        var glow = tokenColor('--ambient-' + index);
        return blendHex(glow.hex, base, glow.alpha);
      })
    );
  }
  var surface = tokenColor('--surface-message'),
    tints = [tokenColor('--message-tint-1'), tokenColor('--message-tint-2')];
  return Array.from(
    new Set(
      backdrops.flatMap(function (backdrop) {
        var under = blendHex(surface.hex, backdrop, surface.alpha);
        return tints.map(function (tint) {
          return blendHex(tint.hex, under, tint.alpha);
        });
      })
    )
  );
}
function applyReadingTones(theme) {
  var root = document.documentElement.style,
    p = pureApi(),
    immersive = immersiveBackdrop(),
    // Dark ink only where the theme is light and the text sits on its own surface; text on a picture
    // is always pale ink, whatever the theme.
    darkInk = theme === 'light' && !immersive,
    surface = darkInk ? '#ffffff' : '#26262a',
    contrastSurfaces = immersive
      ? immersive.surfaces
      : (darkInk ? [surface, '#b5b5bd'] : [surface]).concat(bubbleReadingUnderlays(theme)),
    primary = hexOklch(_currentPaletteSeeds[0]),
    tones = readingToneSet(darkInk, !!immersive, contrastSurfaces),
    plain = p.oklchToHex(
      darkInk ? 0.27 : 0.95,
      _currentPaletteNeutral ? 0 : Math.min(0.016, primary.C * 0.07),
      primary.H
    );
  var onPicture = function (hex, ratio) {
    return immersive ? ensureToneContrast(hex, contrastSurfaces, false, ratio || 4.5) : hex;
  };
  root.setProperty('--tone-plain', onPicture(plain));
  // Accents on a picture keep their hue as pale ink: links at text contrast, icons (the reasoning card) at 3:1.
  if (immersive) {
    root.setProperty('--light-shade', String(immersive.shade));
    var accent = p.oklchToHex(0.82, Math.min(0.16, primary.C), primary.H);
    root.setProperty('--tone-link', onPicture(accent));
    root.setProperty('--tone-accent', onPicture(accent, 3));
    root.setProperty('--danger-on-image', onPicture('#f5807a'));
  } else
    ['--light-shade', '--tone-link', '--tone-accent', '--danger-on-image'].forEach(function (name) {
      root.removeProperty(name);
    });
  READING_TONE_ROLES.forEach(function (role) {
    root.setProperty('--tone-' + role, tones[role]);
  });
  root.setProperty('--tone-bracket-bg', blendHex(tones.bracket, surface, darkInk ? 0.12 : 0.2));
  root.setProperty('--tone-bracket-border', hexToRgba(tones.bracket, darkInk ? 0.48 : 0.42));
  syncCardInk();
}
function hexToRgba(hex, alpha) {
  return 'rgba(' + hexRgb(hex) + ',' + alpha + ')';
}
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  var max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    h,
    s,
    l = (max + min) / 2;
  if (max === min) {
    h = s = 0;
  } else {
    var d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }
  return [h, s, l];
}
function hslToHex(hsl) {
  var h = hsl[0],
    s = hsl[1],
    l = hsl[2],
    r,
    g,
    b;
  if (s === 0) {
    r = g = b = l;
  } else {
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s,
      p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return (
    '#' +
    [r, g, b]
      .map(function (v) {
        return Math.round(v * 255)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}
function hue2rgb(p, q, t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}
function analyzeImagePalette(imgSrc, callback) {
  var img = new Image();
  img.onload = function () {
    try {
      var viewW = Math.max(1, document.documentElement.clientWidth || window.innerWidth || 1),
        viewH = Math.max(1, document.documentElement.clientHeight || window.innerHeight || 1),
        targetAspect = viewW / viewH,
        sourceAspect = img.naturalWidth / img.naturalHeight,
        sx = 0,
        sy = 0,
        sw = img.naturalWidth,
        sh = img.naturalHeight;
      if (sourceAspect > targetAspect) {
        sw = img.naturalHeight * targetAspect;
        sx = (img.naturalWidth - sw) / 2;
      } else if (sourceAspect < targetAspect) {
        sh = img.naturalWidth / targetAspect;
        sy = (img.naturalHeight - sh) / 2;
      }
      var canvas = document.createElement('canvas'),
        maxSide = 144;
      if (targetAspect >= 1) {
        canvas.width = maxSide;
        canvas.height = Math.max(48, Math.round(maxSide / targetAspect));
      } else {
        canvas.height = maxSide;
        canvas.width = Math.max(48, Math.round(maxSide * targetAspect));
      }
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      var data = ctx.getImageData(0, 0, canvas.width, canvas.height).data,
        result = window.YeyuPure.analyzePerceptualPalette(data, canvas.width);
      callback(result);
    } catch (e) {
      console.warn('Background analysis failed:', e);
      callback(null);
    }
  };
  img.onerror = function () {
    callback(null);
  };
  img.src = imgSrc;
}

function updateChatUI() {
  if (typeof syncExpressions === 'function') syncExpressions();
  if (typeof hostVariableSchemaSync === 'function') hostVariableSchemaSync();
  const char = getChar();
  document.body.classList.toggle('no-character', !char);
  syncEmptyHomeCopy();
  if (typeof syncTavernUserAvatarImage === 'function') syncTavernUserAvatarImage(char && char.id);
  if (char) {
    const ch = $('chat-header');
    const cw = $('form_sheld');
    const ce = $('chat-empty');
    if (ch) {
      ch.style.display = 'flex';
      ch.style.visibility = '';
    }
    if (cw) {
      cw.style.display = 'flex';
      cw.style.visibility = '';
      requestAnimationFrame(syncComposerMetrics);
    }
    if (ce) ce.style.display = '';
    syncComposerSelf();
    var visibleBar2 = $('tokens-bar');
    if (visibleBar2) visibleBar2.style.display = '';
    // Ensure mobile has bottom-nav spacing
    if (window.innerWidth <= 768) document.body.classList.add('has-bottom-nav');
    const cn = $('ch-name');
    if (cn) cn.textContent = canonicalCharacterName(char);
    const chAv = $('ch-avatar');
    if (chAv) {
      var headerAvatar =
        typeof displayImageSrc === 'function'
          ? displayImageSrc(char, 'avatar_image')
          : safeImage(char.avatar_image, true);
      chAv.innerHTML = headerAvatar
        ? '<img src=\"' + escAttr(headerAvatar) + '\" alt=\"\" style=\"width:100%;height:100%;object-fit:cover\">'
        : '';
    }
    scheduleTokensBar(char);
    if (typeof syncRisuOptionsUI === 'function') syncRisuOptionsUI();
    syncRisuOnboarding();
    var settingsBtn = $('card-settings-btn');
    if (settingsBtn) {
      var showSettings = typeof characterCanOpenCardSettings === 'function' && characterCanOpenCardSettings(char);
      settingsBtn.hidden = !showSettings;
      settingsBtn.style.display = showSettings ? '' : 'none';
    }
    updateWorldBookHeader(char);
    var personaBadge = $('persona-active-badge'),
      effectivePersona = typeof getActivePersona === 'function' ? getActivePersona(char.id) : null,
      isBound = !!(effectivePersona && personaBoundCharIds(effectivePersona).includes(String(char.id || '')));
    if (personaBadge) {
      personaBadge.style.display = effectivePersona ? 'inline-flex' : 'none';
      personaBadge.textContent = effectivePersona
        ? isBound
          ? '扮演：' + effectivePersona.name
          : '人格：' + effectivePersona.name
        : '';
      personaBadge.title = isBound ? '这个角色会自动使用已绑定的人格' : '这个角色正在使用全局默认人格';
      personaBadge.classList.toggle('persona-bound', isBound);
    }
    renderSessions();
    if (typeof renderQuickReplyBar === 'function') renderQuickReplyBar();
    if (typeof renderStscriptRunStatus === 'function') renderStscriptRunStatus();
  } else {
    var token = ++_backgroundAnalysisToken;
    clearBackgroundThemeImmediately(token, '');
    var ch2 = $('chat-header'),
      cw2 = $('form_sheld'),
      tb2 = $('tokens-bar');
    if (ch2) ch2.style.visibility = '';
    if (cw2) cw2.style.visibility = '';
    if (tb2) tb2.style.display = 'none';
    renderSessions();
    closeChatTools();
    var cn2 = $('ch-name'),
      avatar2 = $('ch-avatar');
    if (cn2) cn2.textContent = '';
    if (avatar2) avatar2.innerHTML = '';
    ['wb-active-badge', 'wb-hit-badge', 'mem-badge', 'persona-active-badge'].forEach(function (id) {
      var badge = $(id);
      if (!badge) return;
      badge.textContent = '';
      badge.style.display = 'none';
      badge.removeAttribute('title');
      badge.classList.remove('persona-bound');
    });
    var quick = $('qr--bar');
    if (quick) {
      quick.hidden = true;
      quick.innerHTML = '';
    }
    var scriptStatus = $('stscript-run-status');
    if (scriptStatus) {
      scriptStatus.hidden = true;
      scriptStatus.classList.remove('show');
    }
    var scriptLabel = $('stscript-run-label');
    if (scriptLabel) scriptLabel.textContent = '';
    closeChatNavigation();
    closeComposerMenu();
    setChatChromeAway(false);
    var bgmPanel = $('card-bgm-panel');
    if (bgmPanel) {
      bgmPanel.hidden = true;
      bgmPanel.classList.remove('open');
    }
    var details = tb2 && tb2.querySelector('details');
    if (details) details.removeAttribute('open');
    if (typeof closeSessionManager === 'function') closeSessionManager();
    var settingsBtn2 = $('card-settings-btn');
    if (typeof syncRisuOptionsUI === 'function') syncRisuOptionsUI();
    syncRisuOnboarding();
    if (settingsBtn2) {
      settingsBtn2.hidden = true;
      settingsBtn2.style.display = 'none';
    }
  }
}

function scriptBackgroundReferenceExists(ref) {
  var owner =
    ref &&
    D.characters.find(function (row) {
      return row.id === ref.charId;
    });
  return !!(
    owner &&
    (ref.assetId
      ? (owner.media_assets || []).some(function (asset) {
          return String(asset.id || asset.name) === ref.assetId;
        })
      : ref.field === 'background_image'
        ? characterBackgroundField(owner)
        : ref.field === 'avatar_image' && characterImageFieldExists(owner, 'avatar_image'))
  );
}
async function cleanScriptBackgroundReferences() {
  var sections = [];
  D.characters.forEach(function (char) {
    if (char.selectedBackground && !scriptBackgroundReferenceExists(char.selectedBackground)) {
      delete char.selectedBackground;
      if (!sections.includes('characters')) sections.push('characters');
    }
  });
  Object.values(D.chats || {}).forEach(function (box) {
    (box.sessions || []).forEach(function (sess) {
      if (sess.lockedBackground && !scriptBackgroundReferenceExists(sess.lockedBackground)) {
        delete sess.lockedBackground;
        if (!sections.includes('sessions')) sections.push('sessions');
      }
    });
  });
  if (sections.length) await saveData(sections);
}
function currentScriptBackgroundReference(char) {
  var sess = char && getActiveSession(char.id);
  return (
    (sess && scriptBackgroundReferenceExists(sess.lockedBackground) && sess.lockedBackground) ||
    (char && scriptBackgroundReferenceExists(char.selectedBackground) && char.selectedBackground) || {
      charId: (char && char.id) || '',
      field: 'background_image',
    }
  );
}
function scriptBackgroundAsset(char) {
  var ref = currentScriptBackgroundReference(char),
    owner =
      ref &&
      D.characters.find(function (row) {
        return row.id === ref.charId;
      });
  return owner && ref.assetId
    ? (owner.media_assets || []).find(function (row) {
        return String(row.id || row.name) === ref.assetId;
      })
    : null;
}
// Object URLs the background still needs, which the chat's lifecycle scan cannot see. The chosen picture is in
// use from the moment it is picked, because palette analysis loads it before it reaches a layer, and any
// picture stays in use while either layer still shows it, the outgoing one included.
function backgroundObjectUrlsInUse(char) {
  var selected = scriptBackgroundAsset(char),
    urls = selected && selected.objectUrl ? [selected.objectUrl] : [];
  ['a', 'b'].forEach(function (name) {
    var layer = $('bg-layer-' + name),
      shown = layer && String(layer.style.backgroundImage || '').match(/blob:[^"')\s]+/);
    if (shown) urls.push(shown[0]);
  });
  return urls;
}
async function setScriptBackgroundLock(char, locked) {
  var sess = char && getActiveSession(char.id);
  if (!sess) throw new Error('当前没有可用对话');
  await saveSessionBackgroundLock(char, sess, locked ? currentScriptBackgroundReference(char) : undefined);
  return '';
}
// 把会话锁定到 reference 指向的背景（undefined 为解锁）；保存失败还原。
async function saveSessionBackgroundLock(char, sess, reference) {
  var old = sess.lockedBackground;
  if (JSON.stringify(old) === JSON.stringify(reference)) return;
  if (reference) sess.lockedBackground = reference;
  else delete sess.lockedBackground;
  try {
    await saveData('sessions');
  } catch (error) {
    if (old === undefined) delete sess.lockedBackground;
    else sess.lockedBackground = old;
    throw error;
  }
  if (getChar() && getChar().id === char.id && getActiveSession(char.id) === sess) await applyCharBackground(char);
}
// 图库「添加图片」与生成背景共用同一种角色媒体资产。
function createCharacterGalleryImage(image) {
  return { id: stscriptUid(), name: image.name, kind: 'image', mime: image.mime, data_url: image.data };
}
async function addCharacterGalleryImage(char, image) {
  var asset = createCharacterGalleryImage(image);
  char.media_assets = char.media_assets || [];
  char.media_assets.push(asset);
  try {
    await saveData('characters');
  } catch (error) {
    char.media_assets.splice(char.media_assets.indexOf(asset), 1);
    throw error;
  }
  return asset;
}
// ST /imagine background：只预备图库资产与背景引用，由图片消息一并提交，避免取消留下部分结果。
function prepareGeneratedChatBackground(char, blob, dataUrl) {
  var asset = createCharacterGalleryImage({
    name: '生成背景 ' + new Date().toLocaleString(),
    mime: blob.type,
    data: dataUrl,
  });
  return { asset: asset, reference: { charId: char.id, assetId: String(asset.id) } };
}
async function resolveScriptBackground(ref) {
  if (!ref) return '';
  var char = D.characters.find(function (row) {
    return row.id === ref.charId;
  });
  if (!char) return '';
  if (ref.assetId) {
    var asset = (char.media_assets || []).find(function (row) {
      return String(row.id || row.name) === ref.assetId;
    });
    if (!asset) return '';
    await hydrateReferencedCardAssets(char, [
      { text: '<img src="' + escAttr(asset.name || asset.sourceUrl || '') + '">', displayTextReady: true },
    ]);
    return cardAssetDisplaySrc(asset, char);
  }
  await hydrateStoredMediaField(char, 'background_image');
  await hydrateStoredMediaField(char, 'avatar_image');
  return ref.field === 'avatar_image' ? displayImageSrc(char, 'avatar_image') : derivedCharacterBackground(char);
}
async function characterGalleryItems(char) {
  if (!char) return [];
  var assets = (char.media_assets || []).filter(function (asset) {
    return asset.kind === 'image' || String(asset.mime || '').startsWith('image/');
  });
  await hydrateReferencedCardAssets(
    char,
    assets.map(function (asset) {
      return { text: '<img src="' + escAttr(asset.name || asset.sourceUrl || '') + '">', displayTextReady: true };
    })
  );
  return assets
    .map(function (asset) {
      return {
        name: asset.name || String(asset.id),
        src: cardAssetDisplaySrc(asset, char),
        ref: { charId: char.id, assetId: String(asset.id || asset.name) },
      };
    })
    .filter(function (row) {
      return row.src;
    });
}
async function openCurrentCharacterGallery() {
  try {
    await openCharacterGallery(getChar());
  } catch (error) {
    toast(error.message);
  }
}
async function selectScriptBackground(name) {
  var char = stscriptChar(),
    current = currentScriptBackgroundReference(char);
  if (!name) {
    if (!current) return '';
    let owner = D.characters.find(function (row) {
      return row.id === current.charId;
    });
    var asset =
      owner &&
      (owner.media_assets || []).find(function (row) {
        return String(row.id || row.name) === current.assetId;
      });
    return asset ? asset.name : owner ? owner.name : '';
  }
  var choices = [];
  for (let owner of D.characters) {
    if (characterBackgroundField(owner))
      choices.push({ name: owner.name, ref: { charId: owner.id, field: 'background_image' } });
    choices = choices.concat(
      (owner.media_assets || [])
        .filter(function (asset) {
          return asset.kind === 'image' || String(asset.mime || '').startsWith('image/');
        })
        .map(function (asset) {
          return {
            name: asset.name || String(asset.id),
            ref: { charId: owner.id, assetId: String(asset.id || asset.name) },
          };
        })
    );
  }
  var exact =
    choices.find(function (row) {
      return row.name === name;
    }) ||
    choices.find(function (row) {
      return row.name.toLowerCase().includes(name.toLowerCase());
    });
  if (!exact) throw new Error('没有找到背景：' + name);
  await saveScriptBackgroundSelection(exact.ref);
  return '';
}
async function saveScriptBackgroundSelection(reference, follow) {
  var char = stscriptChar();
  if (!char) throw new Error('当前没有可用角色');
  if (reference && !scriptBackgroundReferenceExists(reference)) throw new Error('所选背景已不存在，请重新选择');
  var old = char.selectedBackground,
    oldTheme = D.settings.activeBackgroundTheme;
  if (reference) char.selectedBackground = reference;
  else delete char.selectedBackground;
  if (follow) delete D.settings.activeBackgroundTheme;
  try {
    await saveData(follow ? ['characters', 'meta'] : 'characters');
  } catch (error) {
    if (old === undefined) delete char.selectedBackground;
    else char.selectedBackground = old;
    D.settings.activeBackgroundTheme = oldTheme;
    throw error;
  }
  applyConfiguredTheme();
  await applyCharBackground(getChar());
}
async function selectScriptTheme(name) {
  if (!name) return D.settings.activeBackgroundTheme || D.settings.themeMode || 'auto';
  var builtin = ['auto', 'light', 'dark'].includes(name),
    named = (D.settings.backgroundThemes || []).find(function (row) {
      return row.name.toLowerCase() === name.toLowerCase();
    });
  if (!builtin && !named) throw new Error('没有找到主题：' + name);
  var oldMode = D.settings.themeMode,
    oldName = D.settings.activeBackgroundTheme;
  if (builtin) {
    D.settings.themeMode = name;
    delete D.settings.activeBackgroundTheme;
  } else D.settings.activeBackgroundTheme = named.name;
  try {
    await saveData('meta');
  } catch (error) {
    D.settings.themeMode = oldMode;
    D.settings.activeBackgroundTheme = oldName;
    throw error;
  }
  applyConfiguredTheme();
  return '';
}
async function createScriptBackgroundTheme(args) {
  if (args.bg) await selectScriptBackground(String(args.bg));
  await applyCharBackground(stscriptChar());
  var source = await resolveScriptBackground(currentScriptBackgroundReference(stscriptChar())),
    palette = Array.from(_paletteCache.values()).find(function (cached) {
      return cached.src === source && cached.algorithmVersion === PALETTE_ALGORITHM_VERSION;
    }),
    name = String(args.name || 'bgcol - ' + (await selectScriptBackground(''))),
    themes = D.settings.backgroundThemes || [],
    existing = themes.findIndex(function (row) {
      return row.name === name;
    });
  if (existing >= 0 && !stscriptIsTrue(args.force)) return '';
  var row = {
    name: name,
    colors: palette ? palette.colors.slice() : _currentPaletteNeutral ? [] : _currentPaletteSeeds.slice(),
  };
  var next = themes.slice();
  if (existing < 0) next.push(row);
  else next[existing] = row;
  D.settings.backgroundThemes = next;
  try {
    await saveData('meta');
  } catch (error) {
    D.settings.backgroundThemes = themes;
    throw error;
  }
  return '';
}
function galleryRefMatches(a, b) {
  if (!a || !b || a.charId !== b.charId) return false;
  return a.assetId ? a.assetId === b.assetId : !b.assetId && a.field === b.field;
}
async function openCharacterGallery(char, options) {
  if (!char) throw new Error('请先选择角色');
  var container = document.createElement('div');
  container.className = 'character-gallery';
  var actions = document.createElement('div');
  actions.className = 'script-gallery-actions';
  var upload = document.createElement('button');
  upload.className = 'btn primary';
  upload.textContent = '添加图片';
  actions.appendChild(upload);
  var follow = document.createElement('button');
  follow.className = 'btn';
  follow.textContent = '跟随角色背景';
  actions.appendChild(follow);
  var lock = document.createElement('button');
  lock.className = 'btn';
  actions.appendChild(lock);
  var grid = document.createElement('div');
  grid.className = 'script-gallery-grid';
  container.append(actions, grid);
  // Selection and lock updates only touch state markers so focus, scroll position and decoded images stay put.
  function syncSelection() {
    var sess = getActiveSession(char.id),
      activeRef = currentScriptBackgroundReference(char);
    lock.textContent = sess && sess.lockedBackground ? '解除背景锁定' : '锁定当前背景';
    grid.querySelectorAll('.script-gallery-item').forEach(function (button) {
      var active = galleryRefMatches(button._galleryRef, activeRef),
        thumb = button.querySelector('.script-gallery-thumb'),
        badge = thumb && thumb.querySelector('.script-gallery-badge');
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
      if (active && thumb && !badge) {
        badge = document.createElement('span');
        badge.className = 'script-gallery-badge';
        badge.textContent = '当前背景';
        thumb.appendChild(badge);
      } else if (!active && badge) badge.remove();
    });
  }
  async function renderItems() {
    grid.replaceChildren();
    var rows = await characterGalleryItems(char);
    if (!rows.length) {
      var empty = document.createElement('div');
      empty.className = 'ui-empty';
      empty.innerHTML = '<strong>还没有图片</strong><p>添加后可查看或设为背景。</p>';
      grid.appendChild(empty);
    }
    rows.forEach(function (row) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'script-gallery-item';
      button.title = '设为背景：' + row.name;
      button._galleryRef = row.ref;
      var thumb = document.createElement('div');
      thumb.className = 'script-gallery-thumb';
      var img = document.createElement('img');
      img.src = row.src;
      img.alt = row.name;
      thumb.appendChild(img);
      button.appendChild(thumb);
      var label = document.createElement('span');
      label.className = 'script-gallery-name';
      label.textContent = row.name;
      button.appendChild(label);
      button.onclick = async function () {
        try {
          await saveScriptBackgroundSelection(row.ref);
          syncSelection();
        } catch (error) {
          toast(error.message);
        }
      };
      grid.appendChild(button);
    });
    syncSelection();
  }
  upload.onclick = async function () {
    try {
      var image = await scriptPickImage();
      if (!image) return;
      await addCharacterGalleryImage(char, image);
      await renderItems();
    } catch (error) {
      toast(error.message);
    }
  };
  follow.onclick = async function () {
    try {
      await saveScriptBackgroundSelection(null, true);
      syncSelection();
    } catch (error) {
      toast(error.message);
    }
  };
  lock.onclick = async function () {
    try {
      var sess = getActiveSession(char.id);
      if (!sess) return;
      await setScriptBackgroundLock(char, !sess.lockedBackground);
      syncSelection();
    } catch (error) {
      toast(error.message);
    }
  };
  await renderItems();
  var dialog = scriptDialog(char.name + ' · 图库', container, [{ label: '完成', value: false }], { wide: true });
  if (!options || options.wait !== false) return dialog;
}
