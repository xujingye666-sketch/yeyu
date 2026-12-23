// ===== What cards colour themselves, on a picture =====
// Immersive prose is pale ink with a dark halo, matched to the dimmed picture as a whole (92-theme-ui.js). A folded
// log, a status box or a coloured word inside a message brings colours chosen for another page. Every such block
// goes without the prose's shadow. Where its text stands on next to nothing, it gets a dark translucent backing and
// its ink is lifted, hue kept, to 4.5:1; a block with a ground of its own keeps its colours.
//
// The card's markup, classes and styles stay as they are. The outcome is three attributes, read by chat.css and by
// one generated stylesheet and gone outside immersive mode on a picture. The sanitiser makes a card's own
// colours !important, inline ones included, so the sheet uses properties beside them: an inset shadow over the
// block's fill and the text's fill colour.
//   data-yeyu-card-block  on the outermost element of a block; holds the backing's colour when it needs one, and
//                         the number of the block's own shadow, which stays above the backing
//   data-yeyu-ink         on an element with text of its own; the fill colour that text gets
//   data-yeyu-mono        on an element the card sets in a monospaced face, set without a picture as well
// A Risu message is a document of its own: its frame gets the same marks and its own copy of the sheet.
const CARD_INK_ATTRIBUTES = ['data-yeyu-card-block', 'data-yeyu-ink', 'data-yeyu-mono'];
// Parts the app draws inside a message, coloured by its own styles.
const CARD_INK_APP_PARTS =
  '.yeyu-card-frontend, .think-block, .yeyu-card-media-missing, .message-image-slot, svg, style';
const CARD_INK_TEXT_RATIO = 4.5;
// The least alpha of a backing, and how much ground of its own counts as next to nothing and as solid.
const CARD_BACKING_ALPHA = 0.6;
const CARD_GROUND_THIN = 0.5;
const CARD_GROUND_SOLID = 0.9;
// A card that keeps changing colours leaves a rule for each; past this many the sheet starts anew.
const CARD_INK_RULE_LIMIT = 400;
var _cardInkObserver = null,
  _cardInkSheets = new WeakMap(),
  _cardInkSelectors = new Map();

function cardInkPaints(style) {
  return Array.from(style).some(function (name) {
    return /^(?:color|background-(?:color|image)|border-\w+-style|box-shadow|outline-style)$/.test(name);
  });
}
function cardInkMonospaced(family) {
  return /mono|consol|courier|menlo/i.test(String(family || ''));
}
// The selectors of a card stylesheet that colour what they match, and those that set it in a monospaced face.
function cardInkSelectors(sheet, text) {
  var known = text && _cardInkSelectors.get(text);
  if (known) return known;
  var found = { paint: [], mono: [] };
  (function collect(rules) {
    Array.from(rules || []).forEach(function (rule) {
      // Only style rules select elements; the selector of an @page is of another kind.
      if (rule.type === CSSRule.STYLE_RULE) {
        if (cardInkPaints(rule.style)) found.paint.push(rule.selectorText);
        if (cardInkMonospaced(rule.style.fontFamily)) found.mono.push(rule.selectorText);
      }
      if (rule.cssRules) collect(rule.cssRules);
    });
  })(sheet && sheet.cssRules);
  if (text) {
    if (_cardInkSelectors.size >= 64) _cardInkSelectors.clear();
    _cardInkSelectors.set(text, found);
  }
  return found;
}
// The elements of a message the card may have coloured, and those it set monospaced, in document order.
function cardInkCandidates(root) {
  var paint = ['[color]', '[bgcolor]'],
    mono = [];
  root.querySelectorAll('style:not([data-risu-host-appearance], #card-ink-colors)').forEach(function (node) {
    var selectors = cardInkSelectors(node.sheet, node.textContent);
    paint = paint.concat(selectors.paint);
    mono = mono.concat(selectors.mono);
  });
  var inline = Array.from(root.querySelectorAll('[style]')),
    pick = function (selectors, own) {
      var list = selectors.join(','),
        found = new Set(inline.filter(own));
      if (list) {
        if (root.matches(list)) found.add(root);
        root.querySelectorAll(list).forEach(function (element) {
          found.add(element);
        });
      }
      return Array.from(found).filter(function (element) {
        return !element.closest(CARD_INK_APP_PARTS);
      });
    };
  return {
    paint: pick(paint, function (element) {
      return cardInkPaints(element.style);
    }).sort(function (left, right) {
      return left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    }),
    mono: pick(mono, function (element) {
      return cardInkMonospaced(element.style.fontFamily);
    }),
  };
}
function cardInkMix(over, under, alpha) {
  return over.map(function (value, index) {
    return value * alpha + under[index] * (1 - alpha);
  });
}
function cardInkHex(rgb) {
  return (
    '#' +
    rgb
      .map(function (value) {
        return Math.round(value).toString(16).padStart(2, '0');
      })
      .join('')
  );
}
function cardInkColour(text) {
  var colour = parseCssColor(text);
  return colour && { rgb: hexChannels(colour.hex), alpha: colour.alpha };
}
// What one element lays behind its text. A picture of the card's own is a ground nothing is known about.
function cardInkLayer(element) {
  var style = getComputedStyle(element),
    layer = { paints: [], opacity: Number(style.opacity), own: false },
    fill = cardInkColour(style.backgroundColor);
  if (style.backgroundClip === 'text' || style.webkitBackgroundClip === 'text')
    return Object.assign(layer, { own: true });
  if (fill && fill.alpha > 0) layer.paints.push(fill);
  if (style.backgroundImage !== 'none') {
    var stops = (style.backgroundImage.match(/\b(?:rgba?|oklch|oklab|color)\([^()]*\)/g) || [])
      .map(cardInkColour)
      .filter(Boolean);
    if (/url\(/.test(style.backgroundImage) || !stops.length) layer.own = true;
    else
      layer.paints.push({
        rgb: [0, 1, 2].map(function (channel) {
          return (
            stops.reduce(function (sum, stop) {
              return sum + stop.rgb[channel];
            }, 0) / stops.length
          );
        }),
        alpha: Math.min.apply(
          null,
          stops.map(function (stop) {
            return stop.alpha;
          })
        ),
      });
  }
  return layer;
}
// The colour on the screen where `ink` stands inside nested layers over `under`; the ground itself without ink.
function cardInkShown(layers, under, ink, from) {
  var layer = layers[from || 0];
  if (!layer) return ink ? cardInkMix(ink.rgb, under, ink.alpha) : under;
  var ground = layer.paints.reduce(function (below, paint) {
    return cardInkMix(paint.rgb, below, paint.alpha);
  }, under);
  return cardInkMix(cardInkShown(layers, ground, ink, (from || 0) + 1), under, layer.opacity);
}
function cardInkContrast(layers, under, ink) {
  return pureApi().contrastRatio(cardInkHex(cardInkShown(layers, under, ink)), cardInkHex(cardInkShown(layers, under)));
}
// The texts of a block: each element with text of its own, its ink and the layers from the block down to it.
function cardInkTexts(block, layerOf) {
  var elements = new Set(),
    walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT),
    node;
  while ((node = walker.nextNode()))
    if (node.data.trim() && !node.parentElement.closest(CARD_INK_APP_PARTS)) elements.add(node.parentElement);
  return Array.from(elements, function (element) {
    var layers = [];
    for (var at = element; ; at = at.parentElement) {
      layers.unshift(layerOf(at));
      if (at === block) break;
    }
    var ink = cardInkColour(getComputedStyle(element).webkitTextFillColor),
      open = layers.reduce(function (rest, layer) {
        return layer.paints.reduce(function (left, paint) {
          return left * (1 - paint.alpha);
        }, rest);
      }, 1);
    return {
      element: element,
      layers: layers,
      ink: ink,
      ground: 1 - open,
      known:
        !!ink &&
        ink.alpha > 0.1 &&
        !layers.some(function (layer) {
          return layer.own;
        }),
    };
  });
}
// The backing a block needs: enough of the night tint that ink of the prose's lightness reads on the brightest spot
// of the picture, whatever the card lays over it.
function cardInkBacking(texts, surroundings) {
  var ink = { rgb: hexChannels(pureApi().oklchToHex(IMMERSIVE_INK_LIGHTNESS, 0, 0)), alpha: 1 },
    alpha = CARD_BACKING_ALPHA,
    passes = function () {
      return texts.every(function (text) {
        var layers = cardInkBacked(text.layers, { rgb: surroundings.tint, alpha: alpha });
        return cardInkContrast(layers, surroundings.brightest, ink) >= CARD_INK_TEXT_RATIO;
      });
    };
  while (alpha < 0.95 && !passes()) alpha = Math.min(0.95, alpha + 0.05);
  return { rgb: surroundings.tint, alpha: alpha };
}
function cardInkBacked(layers, backing) {
  if (!backing) return layers;
  return [Object.assign({}, layers[0], { paints: layers[0].paints.concat(backing) })].concat(layers.slice(1));
}
// The ink a text needs, or null when it is fine as it is. A solid ground keeps the card's colours; only a colour the
// app gives an element there (bold, a link) falls back to the text around it when it does not read.
function cardInkCorrected(text, backing, coloured, surroundings) {
  var layers = cardInkBacked(text.layers, backing),
    reads = function (ink) {
      return surroundings.ends.every(function (under) {
        return cardInkContrast(layers, under, ink) >= CARD_INK_TEXT_RATIO;
      });
    };
  if (reads(text.ink)) return null;
  if (text.ground >= CARD_GROUND_SOLID) {
    var parent = cardInkColour(getComputedStyle(text.element.parentElement).color);
    return coloured.has(text.element) || !parent ? null : parent;
  }
  var ground = cardInkShown(layers, surroundings.brightest),
    darker = !backing && pureApi().contrastRatio(cardInkHex(ground), '#000000') > 5.5,
    start = cardInkHex(cardInkMix(text.ink.rgb, ground, text.ink.alpha));
  var hex = shiftInk(start, darker, function (candidate) {
    return reads({ rgb: hexChannels(candidate), alpha: 1 });
  });
  return { rgb: hexChannels(hex), alpha: 1 };
}
// The blocks of one message: the outermost elements that show a colour, ground or frame of the card's.
function cardInkBlocks(candidates) {
  var blocks = [];
  candidates.forEach(function (element) {
    if (blocks.length && blocks[blocks.length - 1].contains(element)) return;
    var style = getComputedStyle(element),
      around = element.parentElement,
      fill = parseCssColor(style.backgroundColor);
    if (
      (around && style.color !== getComputedStyle(around).color) ||
      (fill && fill.alpha > 0) ||
      style.backgroundImage !== 'none' ||
      style.boxShadow !== 'none' ||
      ['Top', 'Right', 'Bottom', 'Left'].some(function (side) {
        return parseFloat(style['border' + side + 'Width']) > 0;
      })
    )
      blocks.push(element);
  });
  return blocks;
}
// Reads one message, its marks taken off, and returns the ones to set. Without a picture that is the monospaced face
// alone.
function cardInkPlan(candidates, surroundings) {
  var coloured = new Set(candidates.paint),
    layers = new Map(),
    layerOf = function (element) {
      if (!layers.has(element)) layers.set(element, cardInkLayer(element));
      return layers.get(element);
    },
    marks = candidates.mono.map(function (element) {
      return [element, 'data-yeyu-mono', ''];
    });
  if (!surroundings) return marks;
  cardInkBlocks(candidates.paint).forEach(function (block) {
    var texts = cardInkTexts(block, layerOf);
    if (!texts.length) return;
    var known = texts.filter(function (text) {
        return text.known;
      }),
      thin = known.filter(function (text) {
        return text.ground < CARD_GROUND_THIN;
      }),
      // An inline shadow the sanitiser has made !important holds the place of the backing; there the ink does it alone.
      backing =
        thin.length && !layerOf(block).own && !block.style.getPropertyPriority('box-shadow')
          ? cardInkBacking(thin, surroundings)
          : null,
      inks = new Map();
    marks.push([block, 'data-yeyu-card-block', backing ? cardInkToken(backing) + cardInkBlockShape(block) : '']);
    known.forEach(function (text) {
      var ink = cardInkCorrected(text, backing, coloured, surroundings);
      if (ink) inks.set(text.element, ink);
    });
    // The fill colour is inherited, so what is fine inside a corrected element states its own.
    texts.forEach(function (text) {
      for (var at = text.element; text.ink && !inks.has(text.element) && at !== block; ) {
        at = at.parentElement;
        if (inks.has(at)) inks.set(text.element, text.ink);
      }
    });
    inks.forEach(function (ink, element) {
      marks.push([element, 'data-yeyu-ink', cardInkToken(ink)]);
    });
  });
  return marks;
}
function cardInkBlockShape(block) {
  var style = getComputedStyle(block);
  return (
    (style.display === 'inline' ? ' inline' : '') +
    (style.boxShadow === 'none' ? '' : ' ' + cardInkShadow(block.ownerDocument, style.boxShadow))
  );
}
function cardInkToken(colour) {
  return (
    cardInkHex(colour.rgb).slice(1) +
    Math.round(colour.alpha * 255)
      .toString(16)
      .padStart(2, '0')
  );
}
// What chat.css says about the marks, for a document it does not reach.
const CARD_INK_FRAME_RULES =
  '[data-yeyu-card-block],[data-yeyu-card-block] body{text-shadow:none}' +
  ':where([data-yeyu-card-block]:not([data-yeyu-card-block=""])){border-radius:5px}' +
  '[data-yeyu-card-block]:not([data-yeyu-card-block=""]){' +
  'box-shadow:var(--card-shadow,0 0 transparent),inset 0 0 0 100vmax var(--card-backing)!important}' +
  '[data-yeyu-card-block~="inline"]{-webkit-box-decoration-break:clone;box-decoration-break:clone;box-shadow:' +
  'var(--card-shadow,0 0 transparent),0 0 0 2px var(--card-backing),inset 0 0 0 100vmax var(--card-backing)!important}' +
  '[data-yeyu-ink-reading],[data-yeyu-ink-reading] *{transition:none!important}';
function cardInkSheet(doc) {
  var sheet = _cardInkSheets.get(doc);
  if (!sheet) {
    sheet = { node: document.createElement('style'), rules: new Set(), shadows: new Map() };
    sheet.node.id = 'card-ink-colors';
    doc.head.append(sheet.node);
    _cardInkSheets.set(doc, sheet);
  }
  return sheet;
}
function resetCardInkSheet(doc) {
  var sheet = cardInkSheet(doc);
  sheet.rules.clear();
  sheet.shadows.clear();
  sheet.node.textContent = doc === document ? '' : CARD_INK_FRAME_RULES;
}
function cardInkRule(doc, name, token, declaration) {
  var sheet = cardInkSheet(doc),
    selector = '[' + name + '~="' + token + '"]';
  if (sheet.rules.has(selector)) return;
  sheet.rules.add(selector);
  sheet.node.append(
    (doc === document ? ':root[data-background="image"] .message-style-immersive ' : '') +
      selector +
      '{' +
      declaration +
      '}'
  );
}
function cardInkShadow(doc, shadow) {
  var shadows = cardInkSheet(doc).shadows;
  if (!shadows.has(shadow)) shadows.set(shadow, 'shadow-' + shadows.size);
  cardInkRule(doc, 'data-yeyu-card-block', shadows.get(shadow), '--card-shadow:' + shadow);
  return shadows.get(shadow);
}
function setCardInkMark(element, name, value) {
  var token = value.split(' ')[0];
  if (token)
    cardInkRule(
      element.ownerDocument,
      name,
      token,
      name === 'data-yeyu-ink' ? '-webkit-text-fill-color:#' + token + '!important' : '--card-backing:#' + token
    );
  element.setAttribute(name, value);
}
// What is behind the blocks: the brightest spot of the picture as shown, its darkest possible one, and the
// night tint backings share with the dark theme's veil.
function cardInkSurroundings(backdrop) {
  var brightest = hexChannels(backdrop.brightest);
  return { brightest: brightest, ends: [brightest, [0, 0, 0]], tint: hexChannels(imageVeilTint(IMAGE_VEILS.dark)) };
}
const CARD_INK_MARKED = '[' + CARD_INK_ATTRIBUTES.join('],[') + ']';
function clearCardInk(root) {
  [root].concat(Array.from(root.querySelectorAll(CARD_INK_MARKED))).forEach(function (element) {
    CARD_INK_ATTRIBUTES.forEach(function (name) {
      element.removeAttribute(name);
    });
  });
}
function cardInkApplies() {
  return document.body.classList.contains('message-style-immersive');
}
function inkCardContent(roots) {
  if (!cardInkApplies()) return;
  var backdrop = immersiveBackdrop(),
    surroundings = backdrop && cardInkSurroundings(backdrop),
    // Plain prose is most of what is drawn, a streaming reply above all, and needs no more than this look.
    rows = roots
      .map(function (root) {
        return { root: root, candidates: cardInkCandidates(root) };
      })
      .filter(function (row) {
        return (
          row.candidates.paint.length ||
          row.candidates.mono.length ||
          row.root.matches(CARD_INK_MARKED) ||
          row.root.querySelector(CARD_INK_MARKED)
        );
      });
  if (!rows.length) return;
  // Colours are read and set with the card's transitions held, so neither a reading nor a mark runs through one.
  rows.forEach(function (row) {
    row.root.setAttribute('data-yeyu-ink-reading', '');
    clearCardInk(row.root);
  });
  try {
    rows
      .flatMap(function (row) {
        return cardInkPlan(row.candidates, surroundings);
      })
      .forEach(function (mark) {
        setCardInkMark(mark[0], mark[1], mark[2]);
      });
    rows.forEach(function (row) {
      void getComputedStyle(row.root).color;
    });
  } finally {
    rows.forEach(function (row) {
      row.root.removeAttribute('data-yeyu-ink-reading');
    });
  }
}
// Whether a change can alter colours: text growing where there already was some does not.
function cardInkChange(record) {
  return (
    record.type !== 'characterData' ||
    !String(record.oldValue).trim() ||
    (record.target.parentElement || {}).localName === 'style'
  );
}
// The messages of the page a change or an event is in or brought.
function cardInkRoots(records) {
  var roots = new Set();
  records.forEach(function (record) {
    var element = record.target.nodeType === 1 ? record.target : record.target.parentElement,
      inside = element && element.closest('.yeyu-rich-content');
    if (inside) {
      if (!element.closest('.yeyu-card-frontend')) roots.add(inside);
      return;
    }
    (record.addedNodes || []).forEach(function (node) {
      if (node.nodeType !== 1) return;
      if (node.matches('.yeyu-rich-content')) roots.add(node);
      node.querySelectorAll('.yeyu-rich-content').forEach(function (root) {
        roots.add(root);
      });
    });
  });
  return Array.from(roots).filter(function (root) {
    return root.isConnected;
  });
}
// Marks anew, before the next paint, what is drawn, unfolded, restyled or tapped below `node`. A tap can change
// :checked, :focus or :hover and with it a card's colours, which no mutation tells.
function followCardInk(node, rootsOf, restart) {
  var redo = function (records) {
      var roots = records.length ? rootsOf(records) : [];
      if (!roots.length) return;
      inkCardContent(roots);
      // The marks just set are no change to follow.
      observer.takeRecords();
      if (cardInkSheet(roots[0].ownerDocument).rules.size > CARD_INK_RULE_LIMIT) restart();
    },
    observer = new MutationObserver(function (records) {
      redo(records.filter(cardInkChange));
    });
  ['click', 'change'].forEach(function (name) {
    node.addEventListener(
      name,
      function (event) {
        requestAnimationFrame(function () {
          redo([event]);
        });
      },
      { capture: true, passive: true }
    );
  });
  return observer;
}
const CARD_INK_CHANGES = {
  childList: true,
  subtree: true,
  attributes: true,
  characterData: true,
  characterDataOldValue: true,
};
// Called with every change of picture, palette or message style: marks all messages on the page anew.
function syncCardInk() {
  var host = $('chat');
  if (!host) return;
  if (!_cardInkObserver) _cardInkObserver = followCardInk(host, cardInkRoots, syncCardInk);
  _cardInkObserver.disconnect();
  resetCardInkSheet(document);
  var roots = Array.from(host.querySelectorAll('.yeyu-rich-content'));
  if (!cardInkApplies()) {
    roots.forEach(clearCardInk);
    return;
  }
  inkCardContent(roots);
  _cardInkObserver.observe(host, CARD_INK_CHANGES);
}
// The same for the frame of a Risu message, called once it is loaded and whenever its host style is written.
function syncCardInkFrame(frame) {
  var doc = frame.contentDocument,
    page = doc.documentElement;
  if (!frame._cardInkObserver)
    frame._cardInkObserver = followCardInk(
      doc,
      function () {
        return frame.isConnected ? [page] : [];
      },
      function () {
        syncCardInkFrame(frame);
      }
    );
  frame._cardInkObserver.disconnect();
  resetCardInkSheet(doc);
  if (!cardInkApplies()) {
    clearCardInk(page);
    return;
  }
  inkCardContent([page]);
  frame._cardInkObserver.observe(doc.getElementById('risu-root'), CARD_INK_CHANGES);
}
