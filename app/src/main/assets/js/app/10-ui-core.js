// ===== Helpers =====
function isObjectRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function objectRecord(value) {
  return isObjectRecord(value) ? value : null;
}
function cloneData(value) {
  return value === undefined
    ? undefined
    : typeof structuredClone === 'function'
      ? structuredClone(value)
      : JSON.parse(JSON.stringify(value));
}
function cloneJsonValue(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}
// A deep copy of JSON-shaped data. It shares the strings, so a card's long texts cost nothing; anything that is
// not a plain record or list goes to structuredClone.
function copyRecordTree(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(copyRecordTree);
  if (Object.prototype.toString.call(value) !== '[object Object]') return cloneData(value);
  return Object.fromEntries(
    Object.keys(value).map(function (key) {
      return [key, copyRecordTree(value[key])];
    })
  );
}
// Adds a property that is worked out when first read and belongs to the reader from then on.
function deferProperty(target, key, read) {
  var value;
  Object.defineProperty(target, key, {
    enumerable: true,
    configurable: true,
    get: function () {
      if (read) {
        value = read();
        read = null;
      }
      return value;
    },
    set: function (next) {
      value = next;
      read = null;
    },
  });
}
function escapeRegexText(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function browserLanguagePrefix() {
  return (
    String(navigator.language || '')
      .trim()
      .toLowerCase()
      .split(/[-_]/)[0] || 'en'
  );
}
function trimmedUniqueStrings(values) {
  var seen = new Set();
  return values
    .map(function (value) {
      return String(value || '').trim();
    })
    .filter(function (value) {
      if (!value || seen.has(value)) return false;
      seen.add(value);
      return true;
    });
}
// Every way a generation can end early, and what each one means downstream:
// - retry: the first request is sent again (an error with an HTTP status is decided by its status instead);
// - autoContinue: a partial reply may be finished by the one automatic continuation;
// - draftState: the state the stream draft takes when it stops for this reason (none: the draft keeps
//   its lifecycle state);
// - persisted: the kind is written into the message and read back from saved messages; connection_timeout
//   only comes from the connectivity test now, but old messages may carry it;
// - label: what the message shows (provider_error words its own from the status and detail).
// user_cancelled, app_suspended and context_changed are only ever derived from a draft's stop reason.
const GENERATION_INTERRUPTIONS = {
  user_cancelled: { persisted: true, draftState: 'cancelled', label: '已由你停止，回复可能没写完' },
  connection_timeout: {
    persisted: true,
    autoContinue: true,
    draftState: 'network_error',
    label: '连接模型超时，回复可能没写完',
  },
  network_offline: {
    persisted: true,
    retry: true,
    autoContinue: true,
    draftState: 'network_error',
    label: '网络连接中断，回复可能没写完',
  },
  network_interrupted: {
    persisted: true,
    retry: true,
    autoContinue: true,
    draftState: 'network_error',
    label: '网络连接中断，回复可能没写完',
  },
  provider_error: { persisted: true, draftState: 'network_error', label: '供应商在回复途中报错，回复可能没写完' },
  app_suspended: { persisted: true, label: '应用离开前台时生成中断，回复可能没写完' },
  context_changed: { persisted: true, label: '对话内容变化后生成中断，回复可能没写完' },
  empty_tool_call: { retry: true },
};
function generationInterruptionKind(kind) {
  kind = String(kind || '');
  return Object.prototype.hasOwnProperty.call(GENERATION_INTERRUPTIONS, kind) ? GENERATION_INTERRUPTIONS[kind] : null;
}
function generationInterruptionPersisted(kind) {
  var row = generationInterruptionKind(kind);
  return !!(row && row.persisted);
}
// The one way an error is marked as an interruption; a kind relayed from a stream frame is kept as sent.
function markGenerationInterruption(error, kind) {
  error.interruptionReason = kind;
  return error;
}
const $ = (id) => document.getElementById(id);
// A tap on a message toggles its toolbar unless it lands on one of these controls, which keep their own
// meaning; the message bubble (80-messages-generation.js) and the Risu message frame (35-risu-display.js)
// both use it.
const MESSAGE_TAP_CONTROL_SELECTOR =
  'a,area,button,input,textarea,select,label,summary,details,dialog,[popover],audio,video,iframe,[contenteditable="true"],[data-yeyu-interactive]';
function esc(s) {
  if (s === undefined || s === null) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function escAttr(s) {
  return window.YeyuPure.escapeHtmlAttr(s);
}
function jsArg(s) {
  return window.YeyuPure.inlineJsArg(s);
}
function safeImage(s, allowBlob) {
  return window.YeyuPure.safeImageSource(s, !!allowBlob);
}
function safeColor(s) {
  return window.YeyuPure.safeColor(s);
}
function pureApi() {
  return window.YeyuPure;
}
function characterBindingOptions(chars, bound) {
  return chars
    .map(function (char) {
      var id = String(char.id || '');
      return (
        '<label class="wb-bind-character"><input type="checkbox" value="' +
        escAttr(id) +
        '"' +
        (bound.includes(id) ? ' checked' : '') +
        '><span>' +
        esc(canonicalCharacterName(char)) +
        '</span></label>'
      );
    })
    .join('');
}
function uiIcon(name) {
  return (
    '<svg class="ui-icon" aria-hidden="true"><use href="#i-' + name + '" xlink:href="#i-' + name + '"></use></svg>'
  );
}
function remoteImageUrl(s) {
  return window.YeyuPure.remoteImageUrl(s);
}
function normalizeRemoteCardUrl(value) {
  return remoteImageUrl(
    String(value || '')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/\s+/g, '')
  );
}
function ensureImportMeta(char) {
  if (!char.importMeta || typeof char.importMeta !== 'object') char.importMeta = {};
  return char.importMeta;
}
function canonicalCharacterName(char) {
  return String((char && char.localizedName) || (char && char.name) || '角色').trim() || '角色';
}
function characterPromptName(char) {
  return (
    String((char && char.nickname) || '').trim() ||
    String((char && char.name) || '').trim() ||
    canonicalCharacterName(char)
  );
}
function normalizedNameAliases(char) {
  var values = [char && char.name, char && char.localizedName].concat((char && char.nameAliases) || []);
  return window.YeyuPure.uniqueTextList(values, 40);
}
function ensureCharacterIntelligence(char) {
  if (!char) return char;
  if (!Array.isArray(char.nameAliases)) char.nameAliases = normalizedNameAliases(char);
  if (!Array.isArray(char.participantRegistry) || char.participantRegistryVersion !== 4) {
    char.participantRegistry = window.YeyuPure.extractParticipantRegistry(char);
    char.participantRegistryVersion = 4;
  }
  [char.localizedName, char.name].forEach(function (name) {
    if (name && char.nameAliases.indexOf(name) < 0) char.nameAliases.push(name);
  });
  return char;
}
function characterNameGlossary(char) {
  if (!char) return '';
  ensureCharacterIntelligence(char);
  var rows = [],
    main = canonicalCharacterName(char),
    mainAliases = normalizedNameAliases(char).filter(function (x) {
      return x !== main;
    });
  rows.push(main + (mainAliases.length ? '（别名：' + mainAliases.join('、') + '）' : ''));
  (char.participantRegistry || []).forEach(function (p) {
    if (!p || p.canonicalName === main) return;
    var aliases = (p.aliases || []).filter(function (x) {
      return x && x !== p.canonicalName;
    });
    rows.push(p.canonicalName + (aliases.length ? '（别名：' + aliases.join('、') + '）' : ''));
  });
  return Array.from(new Set(rows)).join('\n');
}
function preserveRemoteImageField(char, field, sourceField) {
  if (!char || typeof char !== 'object') return false;
  var raw = typeof char[field] === 'string' ? char[field].trim() : '';
  var local = safeImage(raw, false);
  if (local) {
    char[field] = local;
    return false;
  }
  if (remoteImageUrl(raw)) {
    ensureImportMeta(char)[sourceField] = raw;
    char[field] = '';
    return true;
  }
  if (!raw) {
    var changed = !!char[field];
    char[field] = '';
    return changed;
  }
  return false;
}
function cardAssetNameKey(value) {
  return String(value || '')
    .trim()
    .replace(/\.(?:png|jpe?g|webp|gif|avif|apng)$/i, '')
    .replace(/[\s_]+/g, '_');
}
function findCardMediaAsset(assets, wanted) {
  wanted = String(wanted || '').trim();
  if (!wanted) return null;
  var remote = normalizeRemoteCardUrl(wanted),
    folded = cardAssetNameKey(wanted).toLowerCase();
  return (
    (assets || []).find(function (asset) {
      if (!asset) return false;
      var source = normalizeRemoteCardUrl(asset.sourceUrl) || String(asset.sourceUrl || '').trim();
      if (remote && source === remote) return true;
      if (source && source === wanted) return true;
      var name = String(asset.name || '').trim();
      return !!name && cardAssetNameKey(name).toLowerCase() === folded;
    }) || null
  );
}
function safeCardMediaSource(value, kind, allowBlob) {
  var source = String(value || '').trim(),
    // An inline data: payload is often megabytes. Stripping its whitespace to try it as a remote
    // address copies the whole thing, and no amount of whitespace removal turns "data:" into http.
    remote = /^data:/i.test(source) ? '' : remoteImageUrl(source.replace(/\s+/g, ''));
  if (remote) return remote;
  var type = String(kind || '').toLowerCase(),
    dataMatch = source.match(/^data:(image|audio|video)\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+$/i);
  if (dataMatch && (!type || dataMatch[1].toLowerCase() === type)) return source;
  if (allowBlob && /^blob:[^\s]+$/i.test(source)) return source;
  return '';
}
var _cardAssetObjectUrls = new Map(),
  _retiredCardAssetObjectUrls = new Set(),
  _cardAssetDataUrlBlobs = new WeakMap(),
  _cardAssetLocalSources = new WeakMap(),
  _cardAssetObjectUrlOwnerId = '';
// Validating an inline data: payload reads the whole base64 body. Every rendered message that shows
// the same card image asked again, so one repaint of a long chat re-scanned the same megabytes once
// per message. The answer is kept per asset and thrown away as soon as the stored value is replaced.
function cardAssetLocalMediaSource(asset) {
  var value = asset && (asset.data_url || asset.dataUrl);
  if (!value) return '';
  var cached = _cardAssetLocalSources.get(asset);
  if (cached && cached.value === value) return cached.source;
  var source = safeCardMediaSource(value, '', false);
  _cardAssetLocalSources.set(asset, { value: value, source: source });
  return source;
}
function cardAssetOwnerId(asset, owner) {
  if (owner && typeof owner === 'object' && owner.id) return String(owner.id);
  if (typeof owner === 'string' && owner) return owner;
  var row =
    D && Array.isArray(D.characters)
      ? D.characters.find(function (char) {
          return char && Array.isArray(char.media_assets) && char.media_assets.indexOf(asset) >= 0;
        })
      : null;
  return row ? String(row.id || '') : '';
}
// Forgets an asset's object URL and returns it. A retired URL may still be on screen, so it is only
// revoked by the next flush; revokeCardAssetObjectUrl releases it at once.
function retireCardAssetObjectUrl(asset) {
  var url = asset.objectUrl;
  if (url) _retiredCardAssetObjectUrls.add(url);
  _cardAssetObjectUrls.delete(asset);
  delete asset.objectUrl;
  delete asset.objectUrlSource;
  delete asset.objectUrlOwnerId;
  return url;
}
function revokeCardAssetObjectUrl(asset) {
  if (!asset) return;
  var url = retireCardAssetObjectUrl(asset);
  if (!url) return;
  URL.revokeObjectURL(url);
  _retiredCardAssetObjectUrls.delete(url);
}
function flushRetiredCardAssetObjectUrls() {
  _retiredCardAssetObjectUrls.forEach(function (url) {
    URL.revokeObjectURL(url);
  });
  _retiredCardAssetObjectUrls.clear();
}
function cardAssetObjectUrlsInUse() {
  var expressions = $('expression-stage'),
    roots = [$('chat'), expressions && !expressions.hidden && expressions]
      .concat(Array.from(document.querySelectorAll('.modal-overlay.open')))
      .filter(Boolean),
    values = [],
    live = new Set();
  (roots.length ? roots : [document]).forEach(function (root) {
    root.querySelectorAll('[src^="blob:"],[style*="blob:"],style').forEach(function (node) {
      var style = String(node.tagName || '').toUpperCase() === 'STYLE' ? node.textContent : '';
      [node.getAttribute('src'), node.getAttribute('style'), style].forEach(function (value) {
        if (String(value || '').indexOf('blob:') >= 0) values.push(String(value));
      });
    });
  });
  ['bgm', 'ambient'].forEach(function (type) {
    var source = String(tavernAudioRuntime(type).src || '');
    if (/^blob:/i.test(source)) values.push(source);
  });
  _cardAssetObjectUrls.forEach(function (record) {
    if (
      values.some(function (value) {
        return value.indexOf(record.url) >= 0;
      })
    )
      live.add(record.url);
  });
  return live;
}
function collectStoredMediaDisplayAssets() {
  var assets = [];
  ((D && D.characters) || []).concat((D && D.personas) || []).forEach(function (item) {
    Object.values((item && item._mediaDisplay) || {}).forEach(function (asset) {
      if (asset) assets.push(asset);
    });
  });
  return assets;
}
// A stored portrait is shown through one persistent display asset per field, fed from the stored
// Blob when it has one and from the data: URL otherwise.
function displayImageSrc(item, field) {
  if (!item) return '';
  var blob = item._mediaBlobs && item._mediaBlobs[field],
    readable = !!blob && typeof blob.arrayBuffer === 'function',
    sized = readable && typeof blob.size === 'number',
    data = typeof item[field] === 'string' && /^data:image\//i.test(item[field]) ? item[field] : '';
  if (sized || data) {
    item._mediaDisplay = item._mediaDisplay || {};
    var asset = (item._mediaDisplay[field] = item._mediaDisplay[field] || {
      id: 'stored_' + String(item.id || '') + '_' + field,
      kind: 'stored-media',
      field: field,
      persistDisplay: true,
    });
    if (sized && asset.blob !== blob) {
      asset.blob = blob;
      delete asset.data_url;
    } else if (!readable && asset.data_url !== data) asset.data_url = data;
    var src = cardAssetDisplaySrc(asset, 'portrait');
    if (src) return src;
  }
  return safeImage(item[field], true);
}
function syncCardAssetObjectUrlLifecycle(char) {
  var nextId = char ? String(char.id || '') : '',
    currentAssets = new Set(
      ((char && Array.isArray(char.media_assets) && char.media_assets) || []).concat(risuModuleAssets(char))
    ),
    portraitAssets = collectStoredMediaDisplayAssets(),
    liveUrls = cardAssetObjectUrlsInUse(),
    backgroundUrls = new Set(backgroundObjectUrlsInUse(char));
  risuDisplayObjectUrlsInUse(char).forEach(function (url) {
    liveUrls.add(url);
  });
  // 消息图片按所属角色记 owner，仍显示在对话里的 URL 由下面的 liveUrls 判断保留。
  portraitAssets.concat(storedImageDisplayAssets()).forEach(function (asset) {
    currentAssets.add(asset);
  });
  _cardAssetObjectUrls.forEach(function (record, asset) {
    var url = String(record.url || asset.objectUrl || ''),
      keep = asset.persistDisplay
        ? currentAssets.has(asset)
        : (asset.kind === 'stored-image' && asset.displayReaders) ||
          backgroundUrls.has(url) ||
          (String(record.ownerId || asset.objectUrlOwnerId || '') === nextId &&
            currentAssets.has(asset) &&
            liveUrls.has(url));
    if (!keep) revokeCardAssetObjectUrl(asset);
  });
  _cardAssetObjectUrlOwnerId = nextId;
  flushRetiredCardAssetObjectUrls();
}
function releaseAllCardAssetObjectUrls() {
  _cardAssetObjectUrls.forEach(function (record, asset) {
    revokeCardAssetObjectUrl(asset);
  });
  flushRetiredCardAssetObjectUrls();
  _cardAssetObjectUrlOwnerId = '';
}
window.addEventListener('pagehide', releaseAllCardAssetObjectUrls);
// The Blob decoded from an asset's inline data: payload, kept until the stored payload changes.
function cardAssetDataUrlBlob(asset) {
  var local = cardAssetLocalMediaSource(asset),
    cached = _cardAssetDataUrlBlobs.get(asset);
  if (cached && cached.data === local) return cached.blob;
  var match = local.match(/^data:([^,]*);base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return null;
  try {
    var binary = atob(match[2].replace(/\s+/g, '')),
      bytes = new Uint8Array(binary.length);
    for (var index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    rememberCardAssetByteDimensions(asset, bytes);
    var blob = new Blob([bytes], { type: match[1] || 'application/octet-stream' });
    _cardAssetDataUrlBlobs.set(asset, { data: local, blob: blob });
    return blob;
  } catch {
    return null;
  }
}
function cardAssetDisplaySrc(asset, owner) {
  if (!asset) return '';
  rememberCardAssetByteDimensions(asset);
  var source =
    asset.blob instanceof Blob
      ? asset.blob
      : asset.bytes instanceof Uint8Array
        ? asset.bytes
        : cardAssetDataUrlBlob(asset);
  if (!source) return '';
  if (asset.objectUrl && asset.objectUrlSource !== source) retireCardAssetObjectUrl(asset);
  var ownerId = cardAssetOwnerId(asset, owner),
    fresh = !asset.objectUrl;
  if (fresh) {
    asset.objectUrl = URL.createObjectURL(
      source instanceof Blob ? source : new Blob([source], { type: asset.mime || cardAssetMime(asset, asset.name) })
    );
    asset.objectUrlSource = source;
  }
  if (fresh || (ownerId && asset.objectUrlOwnerId !== ownerId)) {
    asset.objectUrlOwnerId = ownerId;
    _cardAssetObjectUrls.set(asset, { url: asset.objectUrl, ownerId: ownerId });
  }
  return safeCardMediaSource(asset.objectUrl, '', true);
}
function cardAssetLayoutBlob(asset) {
  var cached = asset && _cardAssetDataUrlBlobs.get(asset);
  return asset && asset.blob instanceof Blob
    ? asset.blob
    : asset && asset.bytes instanceof Uint8Array
      ? new Blob([asset.bytes], { type: asset.mime || 'application/octet-stream' })
      : (cached && cached.blob) || null;
}
function normalizeCardMediaAssets(char) {
  if (!char) return;
  char.media_assets = (Array.isArray(char.media_assets) ? char.media_assets : [])
    .map(function (asset) {
      var a = asset && typeof asset === 'object' ? asset : {},
        local = cardAssetLocalMediaSource(a),
        source = normalizeRemoteCardUrl(a.sourceUrl) || String(a.sourceUrl || '').trim();
      delete a.dataUrl;
      if (local) a.data_url = local;
      else delete a.data_url;
      if (source) a.sourceUrl = source;
      if (!a.id) a.id = 'asset_' + uid();
      if (!a.status)
        a.status =
          a.bytes instanceof Uint8Array || a.blob instanceof Blob || a.mediaKey || local
            ? 'ready'
            : remoteImageUrl(a.sourceUrl)
              ? 'pending'
              : 'unavailable';
      rememberCardAssetByteDimensions(a);
      return a;
    })
    .filter(function (a) {
      return a && (a.sourceUrl || a.data_url || a.mediaKey || a.bytes instanceof Uint8Array || a.blob instanceof Blob);
    });
}
// Normalizes one stored session as it is read; idempotent, so a session saved by the app reads back unchanged.
function sanitizeLoadedSession(sess) {
  ensureMessageSequences(sess);
  sanitizeLoadedAssistantMessages(sess);
  ensureSessionMemoryStore(sess);
  mergeStoredMacroVariables(sess);
  (sess && Array.isArray(sess.msgs) ? sess.msgs : []).forEach(function (m) {
    if (m && m.role === 'user') {
      delete m.cacheContext;
      delete m.cacheContextVersion;
      delete m.memoryRetrievalFingerprint;
      delete m.vectorRetrievalFingerprint;
      delete m.worldBookSnapshot;
      delete m.worldBookMetrics;
      delete m.worldBookInChat;
      delete m.authorNoteContext;
    }
  });
}
// Text macros once kept a chat's variables apart from its scripts. Where both hold a name the script's value stays:
// a preset writes its macro variables again on every build.
function mergeStoredMacroVariables(sess) {
  if (!sess || !Object.prototype.hasOwnProperty.call(sess, 'macroVars')) return;
  var macroVars = objectRecord(sess.macroVars);
  if (macroVars && Object.keys(macroVars).length) sess.stscriptVars = Object.assign({}, macroVars, sess.stscriptVars);
  delete sess.macroVars;
}
function sanitizeLoadedData(data) {
  if (!Array.isArray(data.wheelSchemes)) data.wheelSchemes = [];
  sanitizeRisuModules(data);
  (Array.isArray(data.characters) ? data.characters : []).forEach(function (c) {
    preserveRemoteImageField(c, 'avatar_image', 'sourceAvatar');
    preserveRemoteImageField(c, 'background_image', 'sourceBackground');
    var notes = String(c.creator_notes || '');
    if (c.creator_notes_clean == null && notes)
      c.creator_notes_clean = window.YeyuPure.cleanCreatorNotes(notes).cleaned;
    c.creator_notes_display = String(c.creator_notes_display || '');
    c.creator_notes_zh = String(c.creator_notes_zh || '');
    normalizeCardMediaAssets(c);
    c.tags = Array.isArray(c.tags) ? c.tags.map(String) : [];
    ensureCharacterIntelligence(c);
  });
  (data.personas || []).forEach(function (p) {
    p.avatar_image = safeImage(p.avatar_image, false);
  });
  normalizePersonaBindings(data);
  ((data.worldBook && data.worldBook.categories) || []).forEach(function (c) {
    c.color = safeColor(c.color);
  });
  Object.values(data.chats || {}).forEach(function (box) {
    if (box && Array.isArray(box.sessions)) box.sessions.forEach(sanitizeLoadedSession);
  });
  if (!data.settings) data.settings = {};
  ensureProviderSettings(data.settings);
  if (['auto', 'dark', 'light'].indexOf(data.settings.themeMode) < 0) data.settings.themeMode = 'auto';
  if (['bubble', 'immersive'].indexOf(data.settings.messageStyle) < 0) data.settings.messageStyle = 'bubble';
  normalizeRegexScriptCollections(data);
  upgradeStoredCompletionPresets(data.settings);
  return data;
}
// A notice may offer one action ({label, run}); it then takes taps and stays long enough to reach.
function toast(msg, type = 'info', action) {
  const c = $('toasts'),
    e = document.createElement('div');
  e.className = 'toast ' + type;
  e.textContent = msg;
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn text accent sm toast-action';
    button.textContent = action.label;
    button.onclick = () => {
      e.remove();
      action.run();
    };
    e.classList.add('has-action');
    e.appendChild(button);
    if (action.signal) action.signal.addEventListener('abort', () => e.remove(), { once: true });
  }
  c.appendChild(e);
  // Long enough to read: a notice that says what to do next runs to two or three lines.
  const lifetime = Math.max(action ? 8000 : 2800, Math.min(12000, 1600 + String(msg).length * 100));
  setTimeout(() => {
    e.style.transition = 'opacity var(--motion-fast) var(--motion-ease)';
    e.style.opacity = '0';
    setTimeout(() => e.remove(), uiMotionDuration('--motion-fast'));
  }, lifetime);
}
// Card scripts can raise a dozen notices at once. The latest few show, fewer when they are long; the rest wait behind a
// count that a tap opens, and come forward as the others leave. A warning or an error always shows.
(function () {
  var SHOWN = 3,
    box = $('toasts'),
    raised = [],
    more = document.createElement('button');
  more.type = 'button';
  more.className = 'toast-more';
  more.onclick = function () {
    box.classList.add('is-open');
    fold();
  };
  function crowded() {
    return box.offsetHeight > innerHeight * 0.6;
  }
  function fold() {
    var folding = raised.filter(function (notice) {
        return !notice.matches('.err, .warning, .level-error, .level-warning');
      }),
      behind = box.classList.contains('is-open') ? 0 : Math.max(0, folding.length - SHOWN);
    folding.forEach(function (notice, index) {
      notice.hidden = index < behind;
    });
    if (!raised.length) box.classList.remove('is-open');
    else if (!box.classList.contains('is-open')) {
      while (behind < folding.length - 1 && crowded()) folding[behind++].hidden = true;
      // Nothing left to put away: what stays has to scroll.
      if (crowded()) box.classList.add('is-open');
    }
    more.textContent = '还有 ' + behind + ' 条';
    if (behind) {
      if (box.lastChild !== more) box.append(more);
    } else more.remove();
  }
  new MutationObserver(function (records) {
    records.forEach(function (record) {
      record.addedNodes.forEach(function (node) {
        if (node !== more && node.nodeType === 1) raised.push(node);
      });
    });
    raised = raised.filter(function (node) {
      return node.parentNode === box;
    });
    fold();
  }).observe(box, { childList: true });
})();
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function getGreetings(char) {
  if (!char) return [];
  var all = [];
  // Like filledGreetingSlots, a non-string first_mes from an old or patched card is no greeting.
  if (typeof char.first_mes === 'string' && char.first_mes.trim()) all.push(char.first_mes.trim());
  if (Array.isArray(char.alternate_greetings))
    char.alternate_greetings.forEach(function (x) {
      if (x && String(x).trim()) all.push(String(x).trim());
    });
  return all;
}
// The non-blank greetings of a first_mes and alternate list, each with its slot: first_mes is 0 and
// alternates[i] is i + 1. A getGreetings choice index is a position in this list.
function filledGreetingSlots(first, alternates) {
  var rows = [];
  [first].concat(Array.isArray(alternates) ? alternates : []).forEach(function (text, slot) {
    text = typeof text === 'string' ? text.trim() : '';
    if (text) rows.push({ slot: slot, text: text });
  });
  return rows;
}
// The stored-card slot of a getGreetings choice. Risu only looks up greetings in the stored list.
function storedGreetingSlot(char, choiceIndex) {
  var row = filledGreetingSlots(char && char.first_mes, char && char.alternate_greetings)[choiceIndex];
  return row ? row.slot : choiceIndex;
}
// The card slot of a getGreetings choice, which is what CCv3 @@is_greeting counts. Cards imported before
// blank greetings kept their slot store a compacted list; while it still matches the raw card, the raw
// card's slots count.
function greetingCardIndex(char, choiceIndex) {
  var stored = filledGreetingSlots(char && char.first_mes, char && char.alternate_greetings),
    raw = char && char.importMeta && char.importMeta.rawCard,
    data = raw && typeof raw === 'object' && raw.data && typeof raw.data === 'object' ? raw.data : raw,
    original =
      data && typeof data === 'object'
        ? filledGreetingSlots(
            data.first_mes || data.char_greeting,
            [].concat(data.alternate_greetings || [], data.additional_greetings || [])
          )
        : [],
    sameText =
      original.length === stored.length &&
      original.every(function (row, index) {
        return row.text === stored[index].text;
      }),
    row = (sameText ? original : stored)[choiceIndex];
  return row ? row.slot : choiceIndex;
}
// The stored alternate_greetings position of an opening message (-1 for first_mes or no opening): the
// greeting index Risu scripts read.
function openingAlternateGreetingIndex(char, message) {
  return message && message.opening ? storedGreetingSlot(char, Number(message.openingIndex) || 0) - 1 : -1;
}
// The same of the greeting a conversation opened with.
function sessionAlternateGreetingIndex(char, session) {
  return openingAlternateGreetingIndex(
    char,
    ((session && session.msgs) || []).find(function (message) {
      return message.opening;
    })
  );
}
let greetingResolver = null,
  greetingSelected = 0,
  greetingOverviewCache = {},
  greetingOverviewRequests = new Map(),
  greetingDisplayCache = {},
  creatorNotesResolver = null,
  creatorNotesCharacterId = '',
  creatorNotesTranslationController = null,
  creatorNotesShowingTranslation = false;
function decodeMarkupEntities(value) {
  var named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00a0',
    ndash: '–',
    mdash: '—',
    hellip: '…',
    ldquo: '“',
    rdquo: '”',
    lsquo: '‘',
    rsquo: '’',
    bull: '•',
    rarr: '→',
    larr: '←',
    harr: '↔',
  };
  return String(value || '').replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|ndash|mdash|hellip|ldquo|rdquo|lsquo|rsquo|bull|rarr|larr|harr);/gi,
    function (match, entity) {
      var key = entity.toLowerCase(),
        code = key[0] !== '#' ? 0 : key[1] === 'x' ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      if (named[key]) return named[key];
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
  );
}
function creatorNoteSource(char) {
  if (!char) return '';
  var multilingual = objectRecord(char.creator_notes_multilingual) || {},
    language = browserLanguagePrefix(),
    matched = Object.keys(multilingual).find(function (key) {
      return String(key).toLowerCase().split(/[-_]/)[0] === language;
    }),
    source = matched ? multilingual[matched] : multilingual.en != null ? multilingual.en : char.creator_notes;
  return decodeMarkupEntities(String(source || char.creator_notes_display || char.creator_notes_clean || ''));
}
function translationMacroSlot(slot) {
  return /^\{\{[\s\S]*\}\}$/.test(String((slot && slot.value) || ''));
}
function translationRequiredSlot(slot) {
  return translationMacroSlot(slot) || (slot && (slot.kind === 'hidden-trigger' || slot.kind === 'natural-fence'));
}
function splitAuxiliaryTranslationChunks(text, limit) {
  var source = String(text || ''),
    max = Math.max(1800, Number(limit) || 7000),
    out = [];
  while (source.length > max) {
    var cut = Math.max(source.lastIndexOf('\n\n', max), source.lastIndexOf('\n', max));
    if (cut < Math.floor(max * 0.45)) cut = max;
    out.push(source.slice(0, cut).replace(/\s+$/, ''));
    source = source.slice(cut).replace(/^\s+/, '');
  }
  if (source.trim()) out.push(source);
  return out;
}
// A route can send once it has an address, a model and a key; Grok subscriptions sign in instead of a key.
function apiRouteConfigured(route) {
  return (!!route.apiKey || route.protocol === 'grok-subscription') && !!route.apiUrl && !!route.model;
}
// Translates the protected note one chunk per request; a chunk cut short or left empty fails the whole note.
async function translateCreatorNoteChunks(route, chunks, signal) {
  var system = settingsPromptText('creatorNotesTranslationPrompt', (D && D.settings) || {}),
    parts = [];
  for (var i = 0; i < chunks.length; i++) {
    if (signal.aborted) throw new Error('已取消');
    setCreatorNotesStatus('正在翻译作者注记（' + (i + 1) + ' / ' + chunks.length + '）…');
    var body = {
      model: route.model,
      stream: false,
      messages: [
        { role: 'system', content: system + '\n这是第 ' + (i + 1) + ' / ' + chunks.length + ' 个片段。' },
        { role: 'user', content: chunks[i] },
      ],
      max_tokens: Math.min(65536, Math.max(2048, Math.ceil(chunks[i].length * 1.8))),
    };
    applyThinkingForRoute(body, route, { route: 'translation' });
    var resp = await fetchCompatibleCompletion(route, body, signal),
      json = await resp.json(),
      choice = (json && json.choices && json.choices[0]) || {},
      raw = cleanTranslationResult(getChatCompletionContent(json));
    if (choice.finish_reason === 'length') throw new Error('第 ' + (i + 1) + ' 段没写完就到了长度上限。可以再试一次，或在「设置 → 任务模型」给「消息与作者注记翻译」换个模型。');
    if (!raw.trim()) throw new Error('第 ' + (i + 1) + ' 段没有返回译文');
    parts.push(raw.trim());
  }
  return parts;
}
async function translateCreatorNotesForUser(char, note) {
  var route = resolveApiRoute('translation');
  if (!apiRouteConfigured(route)) return '';
  var controller = new AbortController();
  creatorNotesTranslationController = controller;
  var releaseController = registerTransientRequestController(controller);
  try {
    var protectedInput = YeyuPure.protectTranslationMarkup(decodeMarkupEntities(note)),
      chunks = splitAuxiliaryTranslationChunks(protectedInput.source, 7000),
      parts = await translateCreatorNoteChunks(route, chunks, controller.signal),
      out = YeyuPure.restoreTranslationMarkup(parts.join('\n\n'), protectedInput.slots).text,
      sourceComparable = YeyuPure.translationComparableText(protectedInput.source),
      outComparable = YeyuPure.translationComparableText(out);
    if (
      !out ||
      (!/[\u3400-\u9fff]/.test(out) && sourceComparable.length > 20) ||
      (sourceComparable.length > 300 && outComparable.length < sourceComparable.length * 0.12)
    )
      throw new Error('没有得到完整中文译文');
    if (controller.signal.aborted) throw new DOMException('已取消', 'AbortError');
    if (Array.isArray(D.characters) && !D.characters.includes(char)) throw new DOMException('角色已移除', 'AbortError');
    char.creator_notes_zh = out;
    try {
      await saveData('characters', { urgent: true });
    } catch (error) {
      // 本次仍展示译文；未保存要说明，免得重启后译文消失又重复付费翻译。
      toast('译文未保存：' + String((error && error.message) || error || '保存失败'), 'err');
    }
    return out;
  } finally {
    releaseController();
    if (creatorNotesTranslationController === controller) creatorNotesTranslationController = null;
  }
}
// The creator notes dialog is static markup in index.html, so its elements are always there.
function renderCreatorNotesText(text) {
  $('creator-notes-content').innerHTML = md(decodeMarkupEntities(text), {
    role: 'assistant',
    safeMarkup: true,
    place: 'notes',
  });
}
function setCreatorNotesStatus(text) {
  $('creator-notes-status').textContent = String(text || '');
}
function updateCreatorNotesTranslationButton() {
  $('creator-notes-translate-btn').textContent = creatorNotesShowingTranslation ? '显示原文' : '翻译为中文';
}
async function translateCreatorNotesForDisplay() {
  var char =
      D &&
      D.characters &&
      D.characters.find(function (c) {
        return c.id === creatorNotesCharacterId;
      }),
    note = creatorNoteSource(char).trim();
  if (!char || !note) return;
  // The button toggles between the original and a saved translation without asking the model again.
  if (creatorNotesShowingTranslation || char.creator_notes_zh) {
    creatorNotesShowingTranslation = !creatorNotesShowingTranslation;
    renderCreatorNotesText(creatorNotesShowingTranslation ? char.creator_notes_zh : note);
    setCreatorNotesStatus(creatorNotesShowingTranslation ? '已显示保存的中文译文。' : '当前显示原文。');
    updateCreatorNotesTranslationButton();
    return;
  }
  if (!apiRouteConfigured(resolveApiRoute('translation'))) {
    setCreatorNotesStatus('尚未配置翻译模型，仍显示原文；请到「设置 → 供应商与连接」或「设置 → 任务模型」配置。');
    return;
  }
  $('creator-notes-translate-btn').disabled = true;
  var owner = creatorNotesResolver;
  function active() {
    return creatorNotesResolver === owner && creatorNotesCharacterId === char.id;
  }
  setCreatorNotesStatus('正在翻译…');
  try {
    var translated = await translateCreatorNotesForUser(char, note);
    if (!active()) return;
    if (translated) {
      creatorNotesShowingTranslation = true;
      renderCreatorNotesText(translated);
      setCreatorNotesStatus('中文译文已生成并保存。');
    }
  } catch (error) {
    if (!active()) return;
    if (error && error.name === 'AbortError') {
      setCreatorNotesStatus('已停止翻译，当前显示原文。');
    } else {
      renderCreatorNotesText(note);
      setCreatorNotesStatus('翻译失败，仍显示原文：' + String((error && error.message) || error));
    }
  } finally {
    if (active()) {
      $('creator-notes-translate-btn').disabled = false;
      $('creator-notes-confirm').disabled = false;
      updateCreatorNotesTranslationButton();
    }
  }
}
// The notes must be acknowledged before the chat starts, so no dismissal closes them meanwhile.
var CREATOR_NOTES_MODAL_CLOSE = {
  busy: function () {
    return !!creatorNotesResolver;
  },
};
async function showCreatorNotesBeforeChat(char) {
  var note = creatorNoteSource(char).trim();
  if (!char || !note || char.creatorNotesShownAt) return true;
  if (creatorNotesTranslationController) creatorNotesTranslationController.abort();
  if (creatorNotesResolver) {
    var old = creatorNotesResolver;
    creatorNotesResolver = null;
    old(false);
  }
  var wait = new Promise(function (resolve) {
    creatorNotesResolver = resolve;
    creatorNotesCharacterId = char.id;
  });
  creatorNotesShowingTranslation = false;
  $('creator-notes-title').textContent = canonicalCharacterName(char) + ' · 作者注记';
  $('creator-notes-translate-btn').disabled = false;
  $('creator-notes-confirm').disabled = false;
  renderCreatorNotesText(note);
  setCreatorNotesStatus('只给你看，不发给角色；点「翻译为中文」后才会调用模型翻译。');
  updateCreatorNotesTranslationButton();
  registerModalClose('creator-notes-modal', CREATOR_NOTES_MODAL_CLOSE);
  openModal('creator-notes-modal');
  return wait;
}
async function confirmCreatorNotes() {
  var char = D.characters.find(function (c) {
      return c.id === creatorNotesCharacterId;
    }),
    resolver = creatorNotesResolver;
  if (creatorNotesTranslationController) creatorNotesTranslationController.abort();
  creatorNotesResolver = null;
  creatorNotesCharacterId = '';
  if (char) {
    char.creatorNotesShownAt = Date.now();
    try {
      await saveData('characters', { urgent: true });
    } catch {
      toast('作者注记状态保存失败，下次仍会显示', 'info');
    }
  }
  closeModal('creator-notes-modal');
  if (resolver) resolver(true);
}
var _cardAssetHydrations = new WeakMap(),
  _cardAssetDimensions = new WeakMap(),
  _cardAssetDimensionTasks = new WeakMap(),
  _cardAssetDimensionFailures = new WeakSet();
function cardAssetDimensions(asset) {
  return (asset && _cardAssetDimensions.get(asset)) || null;
}
// Width and height from a PNG, GIF, WebP (VP8X) or baseline/progressive JPEG header, without decoding
// the image; null for anything else.
function imageHeaderDimensions(bytes) {
  function startsWith(offset, signature) {
    return signature.every(function (value, index) {
      return bytes[offset + index] === value;
    });
  }
  function jpegFrameDimensions() {
    for (var offset = 2; offset + 8 < bytes.length;) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      var marker = bytes[offset + 1],
        length = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (length < 2) return null;
      // Start-of-frame markers: C0-CF except DHT (C4), JPG (C8) and DAC (CC).
      if (marker >= 0xc0 && marker <= 0xcf && [0xc4, 0xc8, 0xcc].indexOf(marker) < 0)
        return {
          width: (bytes[offset + 7] << 8) | bytes[offset + 8],
          height: (bytes[offset + 5] << 8) | bytes[offset + 6],
        };
      offset += 2 + length;
    }
    return null;
  }
  if (bytes.length >= 24 && startsWith(0, [0x89, 0x50, 0x4e, 0x47]))
    return {
      width: ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0,
      height: ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0,
    };
  if (bytes.length >= 10 && startsWith(0, [0x47, 0x49, 0x46]))
    return { width: bytes[6] | (bytes[7] << 8), height: bytes[8] | (bytes[9] << 8) };
  if (bytes.length >= 12 && startsWith(0, [0x52, 0x49, 0x46]) && startsWith(8, [0x57, 0x45, 0x42, 0x50]))
    return bytes.length >= 30 && startsWith(12, [0x56, 0x50, 0x38, 0x58])
      ? {
          width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
          height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
        }
      : null;
  return bytes.length >= 4 && startsWith(0, [0xff, 0xd8]) ? jpegFrameDimensions() : null;
}
function rememberCardAssetByteDimensions(asset, sourceBytes) {
  var bytes = sourceBytes instanceof Uint8Array ? sourceBytes : asset && asset.bytes;
  if (!asset || _cardAssetDimensions.has(asset) || !(bytes instanceof Uint8Array)) return cardAssetDimensions(asset);
  var dimensions = imageHeaderDimensions(bytes);
  if (dimensions && dimensions.width > 0 && dimensions.height > 0) _cardAssetDimensions.set(asset, dimensions);
  return cardAssetDimensions(asset);
}
async function measureCardAssetBlob(asset, blob) {
  if (!asset || !blob || _cardAssetDimensions.has(asset)) return cardAssetDimensions(asset);
  var dimensions = null;
  try {
    var bitmap = await createImageBitmap(blob);
    dimensions = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
  } catch {
    // Undecodable image: dimensions stay unknown.
  }
  if (dimensions && dimensions.width > 0 && dimensions.height > 0) {
    _cardAssetDimensions.set(asset, dimensions);
    _cardAssetDimensionFailures.delete(asset);
  } else _cardAssetDimensionFailures.add(asset);
  return cardAssetDimensions(asset);
}
// One in-flight task per asset: callers asking meanwhile share it, and it is forgotten once it settles.
function sharedCardAssetTask(tasks, asset, start) {
  var task = tasks.get(asset);
  if (task) return task;
  task = start();
  tasks.set(asset, task);
  task.finally(function () {
    if (tasks.get(asset) === task) tasks.delete(asset);
  });
  return task;
}
function prepareCardAssetDimensions(asset) {
  if (!asset || cardAssetDimensions(asset) || _cardAssetDimensionFailures.has(asset))
    return Promise.resolve(cardAssetDimensions(asset));
  var blob = cardAssetLayoutBlob(asset);
  if (!blob && !_cardAssetDimensionTasks.has(asset)) return Promise.resolve(null);
  return sharedCardAssetTask(_cardAssetDimensionTasks, asset, function () {
    return measureCardAssetBlob(asset, blob);
  });
}
function mediaAssetsNeededForText(char, texts) {
  var assets = char && Array.isArray(char.media_assets) ? char.media_assets : [],
    needed = [];
  (Array.isArray(texts) ? texts : [texts]).forEach(function (entry) {
    var row = objectRecord(entry),
      text = String(row ? row.text : entry || ''),
      options;
    if (row && row.streamPreview) options = { depth: row.depth, streamPreview: true };
    else if (row && (typeof row.depth === 'number' || Number.isInteger(row.index))) {
      options = { depth: row.depth };
      if (Number.isInteger(row.index)) options.index = row.index;
    }
    var display =
      row && row.displayTextReady === true
        ? text
        : regexScriptDisplayText(
            text,
            String((row && row.role) || 'assistant'),
            char,
            (row && row.message) || null,
            options
          );
    window.YeyuPure.extractImageRefs(display).forEach(function (ref) {
      var asset = findCardMediaAsset(assets, ref && ref.url);
      if (asset && needed.indexOf(asset) < 0) needed.push(asset);
    });
  });
  return needed;
}
async function hydrateReferencedCardAssets(char, texts) {
  if (!char || !Array.isArray(char.media_assets)) return false;
  // An asset in memory only lacks its dimensions; a stored one is read from the repository first.
  async function hydrate(asset) {
    if (cardAssetLayoutBlob(asset)) {
      var known = cardAssetDimensions(asset);
      await prepareCardAssetDimensions(asset);
      return !known && !!cardAssetDimensions(asset);
    }
    if (!window.YeyuRepository || typeof YeyuRepository.loadMediaBlob !== 'function') return false;
    try {
      var blob = await YeyuRepository.loadMediaBlob(asset.mediaKey);
      if (blob) {
        await measureCardAssetBlob(asset, blob);
        asset.blob = blob;
        delete asset.data_url;
        delete asset.dataUrl;
        delete asset.bytes;
        asset.status = 'ready';
        return true;
      }
      _cardAssetDimensionFailures.add(asset);
    } catch (error) {
      _cardAssetDimensionFailures.add(asset);
      console.warn('素材读取失败', error);
    }
    return false;
  }
  var candidates = mediaAssetsNeededForText(char, texts).filter(function (asset) {
    var src = cardAssetDisplaySrc(asset, char);
    return (
      !_cardAssetDimensionFailures.has(asset) &&
      (src ? !cardAssetDimensions(asset) && !!cardAssetLayoutBlob(asset) : !!asset.mediaKey)
    );
  });
  if (!candidates.length) return false;
  var results = await mapWithConcurrency(candidates, 4, function (asset) {
    return sharedCardAssetTask(_cardAssetHydrations, asset, function () {
      return hydrate(asset);
    });
  });
  return results.some(Boolean);
}
async function ensureGreetingMediaReady(char) {
  if (!char || !Array.isArray(char.media_assets)) return;
  normalizeCardMediaAssets(char);
  var texts = getGreetings(char);
  await hydrateReferencedCardAssets(char, texts);
  var failed = mediaAssetsNeededForText(char, texts).filter(function (asset) {
    return asset.status === 'failed';
  }).length;
  if (failed) toast('部分开场白图片无法下载，已保留原始图片地址', 'info');
}
function prefetchGreetingMedia(char, all) {
  if (!char || !Array.isArray(all) || !all.length) return;
  // Leaving and returning to the same character mid-prefetch starts another selection run, so only
  // the resolver that started this prefetch may repaint; otherwise the stale greeting list would
  // land on top of the newer selection.
  var resolver = greetingResolver;
  Promise.resolve()
    .then(function () {
      return ensureGreetingMediaReady(char);
    })
    .then(function () {
      if (resolver && greetingResolver === resolver) renderGreetingChoices(all);
    })
    .catch(function (error) {
      console.warn('开场白图片预取失败', error);
    });
}
var greetingPreviewVars = null,
  greetingPreviewSession = null;
// Which conversation's state the candidates are evaluated against. Clearing a conversation other
// than the open one must preview that conversation's card options, because those are the options it
// keeps afterwards.
function greetingPreviewSessionFor(char) {
  if (greetingPreviewSession) return greetingPreviewSession;
  return char ? getActiveSession(char.id) : null;
}
function chooseGreeting(char, previewVars, previewSession) {
  cancelGreetingOverviewRequests();
  var all = getGreetings(char);
  if (!all.length) return '';
  if (greetingResolver) {
    var previous = greetingResolver;
    greetingResolver = null;
    previous(null);
  }
  greetingPreviewSession = previewSession || null;
  greetingPreviewVars = isObjectRecord(previewVars) ? Object.assign({}, previewVars) : null;
  return new Promise(function (resolve) {
    greetingResolver = resolve;
    greetingSelected = 0;
    greetingOverviewCache = {};
    greetingDisplayCache = {};
    renderGreetingChoices(all);
    registerModalClose('greeting-modal', GREETING_MODAL_CLOSE);
    openModal('greeting-modal');
    prefetchGreetingMedia(char, all);
    prefetchGreetingDisplayTexts(char, all);
  });
}
// How many display regexes an ordinary card would run over a greeting. Cards that run none keep the
// immediate preview, so the dialog never shows a placeholder it does not need.
function greetingDisplayRegexCount(char) {
  if (isRisuCharacter(char)) return 0;
  try {
    return regexTransformOps(char, 'assistant', 'display', 0).length;
  } catch {
    return 0;
  }
}
// The candidate as the chat would hold it: the opening message of a conversation that has no other
// message, which is the depth the display transform is keyed by.
function greetingPreviewDisplayRow(text, index) {
  var value = String(text || '');
  return {
    role: 'assistant',
    phase: 'display',
    depth: 0,
    index: 0,
    text: value,
    message: { role: 'assistant', content: value, opening: true, openingIndex: index },
  };
}
// Greeting candidates are templates: what the reader will see depends on the conversation's option
// values (Risu) and on the card's display regexes (everyone else). Each candidate is evaluated once
// per opened dialog and reused by every redraw, because that evaluation walks the whole template
// and, for display regexes, goes through the script worker.
function prefetchGreetingDisplayTexts(char, all) {
  var resolver = greetingResolver,
    session = greetingPreviewSessionFor(char);
  function publish(rows) {
    if (!resolver || greetingResolver !== resolver) return;
    rows.forEach(function (value, index) {
      greetingDisplayCache[index] = value;
    });
    renderGreetingChoices(all);
  }
  if (isRisuCharacter(char)) {
    Promise.all(
      all.map(function (text, index) {
        return Promise.resolve()
          .then(function () {
            return risuGreetingDisplayText(char, session, text, index);
          })
          .then(function (value) {
            return String(value == null ? '' : value);
          })
          .catch(function () {
            return String(text || '');
          });
      })
    ).then(publish);
    return;
  }
  if (!greetingDisplayRegexCount(char)) return;
  var rows = all.map(function (text, index) {
    var row = greetingPreviewDisplayRow(text, index);
    row.text = messageDisplayParts(char, row.message, { macroState: greetingMacroPreviewState(char) }).content;
    return row;
  });
  Promise.resolve()
    .then(function () {
      return prepareRegexScriptTexts(char, rows);
    })
    .then(function () {
      return rows.map(function (row) {
        var value = regexScriptDisplayText(row.text, 'assistant', char, row.message, { depth: 0, index: 0 });
        return String(value == null ? '' : value);
      });
    })
    .catch(function () {
      return rows.map(function (row) {
        return row.text;
      });
    })
    .then(publish);
}
function greetingMacroPreviewState(char) {
  var session = greetingPreviewSessionFor(char),
    vars = greetingPreviewVars || objectRecord(session && session.stscriptVars) || {};
  return createCharacterMacroState(undefined, Object.assign({}, vars));
}
// Null while the candidate still waits for its evaluated text. Cached rows have already expanded
// macros before display regexes, just like chat.
function greetingPreviewSource(char, text, index) {
  var cached = Object.prototype.hasOwnProperty.call(greetingDisplayCache, index) ? greetingDisplayCache[index] : null;
  if (cached != null || isRisuCharacter(char)) return cached;
  if (greetingDisplayRegexCount(char)) return null;
  return messageDisplayParts(char, greetingPreviewDisplayRow(text, index).message, {
    macroState: greetingMacroPreviewState(char),
  }).content;
}
// The picker previews what the reader will read, not how the card lays it out: the card's markup,
// styles and scripts never reach the dialog, only the card's own greeting images as thumbnails and
// the text as one run. Images a card interface draws for itself are layout, not greeting content.
// Display scripts commonly wrap a whole scene in an html fence, so fence lines are dropped while
// their bodies stay.
function greetingPreviewHtml(char, displayText) {
  var assets = (char && char.media_assets) || [],
    visible = cleanDisplayText(displayText, 'assistant', { char: char }).replace(
      /<\s*(script|style|template|noscript|title)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      ' '
    ),
    images = window.YeyuPure.extractImageRefs(visible)
      .filter(function (ref) {
        var url = String(ref.url || '').trim();
        return findCardMediaAsset(assets, normalizeRemoteCardUrl(url) || url);
      })
      .map(function (ref) {
        return cardImageHtml(ref, { mediaAssets: assets, mediaOwnerId: char && char.id, place: 'preview' });
      })
      .join(''),
    text = window.YeyuPure.readableMessageText(visible.replace(/<[^>]+>/g, ' '), { keepCodeBodies: true });
  text = window.YeyuPure.decodeAttrText(text)
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return images + esc(text);
}
function renderGreetingChoices(all) {
  var char = getChar(),
    risu = isRisuCharacter(char),
    waiting = risu ? '正在按当前演出选项生成预览…' : '正在生成预览…',
    empty = risu
      ? '按当前演出选项，这条开场白没有可显示的内容；可先到「对话工具 → 演出选项」选好场景。'
      : '这条开场白经卡片的显示脚本处理后没有可显示的内容。';
  $('greeting-list').innerHTML = all
    .map(function (text, i) {
      var ov = greetingOverviewCache[i],
        displayText = greetingPreviewSource(char, text, i),
        preview =
          displayText == null
            ? '<p class="hint">' + waiting + '</p>'
            : (displayText.trim() && greetingPreviewHtml(char, displayText)) || '<p class="hint">' + empty + '</p>';
      return (
        '<div class="greeting-option' +
        (i === greetingSelected ? ' selected' : '') +
        '" role="radio" tabindex="0" aria-checked="' +
        (i === greetingSelected) +
        '" onclick="selectGreetingChoice(' +
        i +
        ')" onkeydown="greetingChoiceKey(event,' +
        i +
        ')"><div class="greeting-preview">' +
        preview +
        '</div><div class="greeting-tools"><span>开场白 ' +
        (i + 1) +
        '</span><button type="button" class="btn text accent sm" onclick="event.stopPropagation();translateGreetingOverview(' +
        i +
        ')">中文概览</button></div>' +
        (ov ? '<div class="greeting-overview">' + esc(ov).replace(/\n/g, '<br>') + '</div>' : '') +
        '</div>'
      );
    })
    .join('');
}
function cancelGreetingOverviewRequests() {
  greetingOverviewRequests.forEach(function (request) {
    request.controller.abort();
  });
  greetingOverviewRequests.clear();
}
async function translateGreetingOverview(i) {
  var char = getChar(),
    all = getGreetings(char);
  if (!all[i]) return;
  var evaluated = greetingPreviewSource(char, all[i], i);
  if (evaluated == null) {
    toast('预览还在生成，请稍后再试', 'info');
    return;
  }
  var src = evaluated.trim();
  if (!src) {
    toast('这条开场白没有可概览的内容', 'info');
    return;
  }
  if (greetingOverviewCache[i]) {
    renderGreetingChoices(all);
    return;
  }
  var route = resolveApiRoute('greetingOverview');
  if (!apiRouteConfigured(route)) {
    toast('请先到「设置 → 供应商与连接」配置模型，或在「设置 → 任务模型」给「开场白中文概览」选一个模型', 'err');
    return;
  }
  var previous = greetingOverviewRequests.get(i),
    cache = greetingOverviewCache;
  if (previous && previous.char === char && previous.source === src && previous.cache === cache)
    return previous.promise;
  if (previous) previous.controller.abort();
  var request = { char: char, source: src, cache: cache, controller: new AbortController(), promise: null };
  greetingOverviewRequests.set(i, request);
  var releaseController = registerTransientRequestController(request.controller);
  function active() {
    return (
      !request.controller.signal.aborted &&
      greetingOverviewRequests.get(i) === request &&
      greetingOverviewCache === cache &&
      getChar() === char &&
      getGreetings(char)[i] === all[i] &&
      greetingPreviewSource(char, all[i], i) === evaluated
    );
  }
  toast('正在生成中文概览…', 'info');
  request.promise = (async function () {
    try {
      var glossary = characterNameGlossary(char),
        body = {
          model: route.model,
          stream: false,
          messages: [
            {
              role: 'system',
              content:
                settingsPromptText('greetingOverviewPrompt', D.settings) +
                (glossary ? '\n\n[名称表]\n' + glossary + '\n概览中的人物名称必须使用规范中文名。' : ''),
            },
            { role: 'user', content: src },
          ],
        };
      applyThinkingForRoute(body, route, { route: 'greetingOverview' });
      var resp = await fetchCompatibleCompletion(route, body, request.controller.signal),
        out = cleanGreetingOverviewResult(getChatCompletionContent(await resp.json()));
      if (!active()) return;
      if (!out) throw new Error('模型没有返回内容');
      greetingOverviewCache[i] = out;
      renderGreetingChoices(all);
    } catch (e) {
      if (active()) toast('中文概览失败：' + e.message, 'err');
    } finally {
      if (greetingOverviewRequests.get(i) === request) greetingOverviewRequests.delete(i);
      releaseController();
    }
  })();
  return request.promise;
}
function selectGreetingChoice(i) {
  greetingSelected = i;
  renderGreetingChoices(getGreetings(getChar()));
}
function greetingChoiceKey(event, i) {
  if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  selectGreetingChoice(i);
  var row = $('greeting-list').children[i];
  if (row) row.focus();
}
// The one way the greeting choice ends, whichever exit closes the dialog. The preview URLs are reclaimed
// once the dialog is hidden, because an open dialog's images still count as in use.
function settleGreetingChoice(value) {
  cancelGreetingOverviewRequests();
  var resolver = greetingResolver;
  greetingResolver = null;
  greetingPreviewVars = null;
  greetingPreviewSession = null;
  greetingDisplayCache = {};
  if (resolver) resolver(value);
}
var GREETING_MODAL_CLOSE = {
  onClose: function () {
    settleGreetingChoice(null);
  },
  afterHide: function () {
    syncCardAssetObjectUrlLifecycle(getChar());
  },
};
function resolveGreetingChoice(value) {
  settleGreetingChoice(value);
  closeModal('greeting-modal');
}
function renderCardSettingsFields(char) {
  var dependencyReport = analyzeCardDependencies(char),
    risu = isRisuCharacter(char);
  document.querySelector('#card-settings-modal .hint').textContent = risu
    ? '查看这张 Risu 卡片的能力；尚未接入的能力会单独标明。'
    : '这里的开关只作用于这张卡片。';
  renderCardDependencyStatus(char, dependencyReport);
  // Filling the dialog before it is marked open is the one case that must ignore the visibility gate.
  renderCardScriptStatus(char, true);
  renderMvuRuntimeStatus(char);
  var variableHost = $('host-variable-editor');
  if (risu && variableHost) {
    variableHost.hidden = true;
    variableHost.replaceChildren();
  }
}
function cancelCardSettings() {
  closeModal('card-settings-modal');
}
function openCardSettings() {
  var char = getChar();
  if (!char || !characterCanOpenCardSettings(char)) return;
  renderCardSettingsFields(char);
  if (!isRisuCharacter(char)) renderHostVariableEditor();
  openModal('card-settings-modal');
}
async function confirmGreetingChoice() {
  var char = getChar(),
    all = getGreetings(char),
    index = greetingSelected;
  await queueOpeningMediaHydration(char, index);
  resolveGreetingChoice({ text: all[index] || '', index: index });
}
function appendOpeningGreeting(char, sess, greet, openingIndex, mutation) {
  if (!char || !sess || !greet) return null;
  var msg = {
    role: 'assistant',
    content: String(greet),
    time: Date.now(),
    opening: true,
    seq: allocateMessageSeq(sess),
  };
  setOpeningMessageCandidate(char, sess, msg, openingIndex, greet);
  if (mutation) mutation.splice(sess.msgs, sess.msgs.length, 0, [msg]);
  else sess.msgs.push(msg);
  markMessageMacroEffects(char, msg);
  return msg;
}
// Read-only preview of the candidate set an opening message would receive. Entries that must run a
// guard before touching anything (switchOpeningGreeting) compute the model first and apply it only
// after the guard lets them through, so a refused call leaves the message exactly as it was.
function openingMessageCandidateModel(char, msg, index, fallback) {
  if (!msg) return null;
  var candidates = getGreetings(char).slice(),
    wanted = Number(index),
    fallbackText = String(fallback == null ? msg.content || '' : fallback);
  if (!candidates.length && fallbackText) candidates = [fallbackText];
  if (!Number.isInteger(wanted) || wanted < 0 || wanted >= candidates.length) {
    var matched = candidates.indexOf(fallbackText);
    wanted = matched >= 0 ? matched : 0;
  }
  return { candidates: candidates, index: wanted, content: String(candidates[wanted] || fallbackText) };
}
function setOpeningMessageCandidate(char, sess, msg, index, fallback) {
  var model = openingMessageCandidateModel(char, msg, index, fallback);
  if (!model) return null;
  msg.swipes = model.candidates;
  msg.swipeId = model.index;
  msg.openingIndex = model.index;
  msg.content = model.content;
  if (sess) sess.openingIndex = model.index;
  return { candidates: msg.swipes, index: model.index };
}
// Character and persona avatars remain blank when no image is configured.
const sanitizeText = window.YeyuPure.sanitizeText;
function promptClean(text) {
  return sanitizeText(text || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(function (line) {
      return line.replace(/[ \t]+$/, '');
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function displayName(role) {
  const ch = getChar();
  const p = getActivePersona();
  if (role === 'char') return ch ? canonicalCharacterName(ch) : '角色';
  return p?.name || '用户';
}
function cleanGreetingOverviewResult(text) {
  return cleanAuxiliaryResponseText(text || '')
    .replace(/^```(?:\w+)?\s*/, '')
    .replace(/```\s*$/, '')
    .replace(/^\s*(中文概览|概览|输出)[:：]\s*/i, '')
    .replace(/<\/?(?:assistant|response|output)>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
// Fields a completion part or response may carry its reasoning in, in the order they are read.
var COMPLETION_REASONING_FIELDS = ['reasoning_content', 'reasoning', 'thinking', 'analysis', 'thought'];
var COMPLETION_REASONING_TYPE = /(?:reasoning|analysis|thinking|thought)/i;
// 有些 OpenAI 兼容接口不填写 type，而是把思考放在 reasoning/thinking
// 字段里，同时重复提供一个 text 字段。关闭思考时不能把这份 text 当成正文。
function completionReasoningOnlyPart(value) {
  return (
    COMPLETION_REASONING_TYPE.test(String(value.type || '').toLowerCase()) ||
    (value.content == null &&
      value.output_text == null &&
      COMPLETION_REASONING_FIELDS.some(function (field) {
        return value[field] != null;
      }))
  );
}
function completionContentPart(value, includeReasoning) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value))
    return value
      .map(function (part) {
        return completionContentPart(part, includeReasoning);
      })
      .join('');
  if (typeof value !== 'object') return '';
  if (!includeReasoning && completionReasoningOnlyPart(value)) return '';
  if (typeof value.text === 'string') return value.text;
  if (typeof value.content === 'string' || Array.isArray(value.content))
    return completionContentPart(value.content, includeReasoning);
  if (typeof value.output_text === 'string' || Array.isArray(value.output_text))
    return completionContentPart(value.output_text, includeReasoning);
  if (Array.isArray(value.parts)) return completionContentPart(value.parts, includeReasoning);
  if (value.message && typeof value.message === 'object') return completionContentPart(value.message, includeReasoning);
  if (Array.isArray(value.summary)) return completionContentPart(value.summary, includeReasoning);
  if (!includeReasoning) return '';
  for (var field of COMPLETION_REASONING_FIELDS) {
    var reasoning = completionContentPart(value[field], true);
    if (reasoning) return reasoning;
  }
  return '';
}
// The distinct non-empty texts of `values`, in order.
function distinctCompletionTexts(values, includeReasoning) {
  var texts = [];
  values.forEach(function (value) {
    var text = completionContentPart(value, includeReasoning);
    if (text && texts.indexOf(text) < 0) texts.push(text);
  });
  return texts;
}
// The members of a part list whose type marks them as reasoning (or, with reasoning false, as answer).
function completionTypedParts(list, reasoning) {
  return Array.isArray(list)
    ? list.filter(function (part) {
        return !!part && COMPLETION_REASONING_TYPE.test(String(part.type || '')) === reasoning;
      })
    : [];
}
// Responses API style output fields, read when a response has no choices.
function completionResponseFields(json) {
  var data = (json && json.data) || {};
  json = json || {};
  return [json.output_text, json.output, json.content, json.message, data.output_text, data.output];
}
// Reasoning fields beside the answer: only the message carries `thought`.
function completionReasoningFieldValues(json) {
  var choice = json && json.choices && json.choices[0],
    message = (choice && choice.message) || {};
  return [message, choice, json].flatMap(function (owner, level) {
    return COMPLETION_REASONING_FIELDS.slice(0, level ? 4 : 5).map(function (field) {
      return owner && owner[field];
    });
  });
}
function getChatCompletionContent(json) {
  var choice = json && json.choices && json.choices[0],
    // 只取最终输出；reasoning_content、analysis 和 thinking 不属于翻译或结构化正文。
    answers = choice ? [(choice.message || {}).content, choice.text, choice.delta && choice.delta.content] : [];
  // 部分兼容接口使用 Responses API 风格的 output_text，不提供 choices。
  return distinctCompletionTexts(answers.concat(completionResponseFields(json)), false)[0] || '';
}
function getCompletionReasoningContent(json) {
  var choice = json && json.choices && json.choices[0],
    message = (choice && choice.message) || {},
    // 某些接口把思考块作为 content 数组的一部分，而不是单独字段。
    parts = distinctCompletionTexts(
      completionReasoningFieldValues(json).concat([
        completionTypedParts(message.content, true),
        completionTypedParts(json && json.output, true),
      ]),
      true
    );
  // 保留旧接口的兼容回退：当服务商把唯一输出放在 content 中时，结构化解析仍可尝试读取它。
  if (!parts.length) parts = distinctCompletionTexts([message.content], true);
  return parts.join('\n');
}
function getCompletionVisibleCandidateTexts(json) {
  var choice = json && json.choices && json.choices[0],
    message = (choice && choice.message) || {};
  return distinctCompletionTexts(
    [
      getChatCompletionContent(json),
      message.content,
      choice && choice.text,
      choice && choice.delta && choice.delta.content,
    ]
      .concat(completionTypedParts(message.content, false), completionResponseFields(json))
      .concat(completionTypedParts(json && json.output, false)),
    false
  );
}
function getCompletionAuxiliaryCandidateTexts(json) {
  var choice = json && json.choices && json.choices[0],
    message = (choice && choice.message) || {};
  return distinctCompletionTexts(
    completionReasoningFieldValues(json).concat(
      completionTypedParts(message.content, true),
      completionTypedParts(json && json.output, true)
    ),
    true
  );
}
function stripAuxiliaryReasoningBlocks(text) {
  var value = String(text || '');
  value = value.replace(
    /<\s*(?:think|thinking|analysis|reasoning|thought)\b[^>]*>[\s\S]*?<\s*\/\s*(?:think|thinking|analysis|reasoning|thought)\s*>/gi,
    ''
  );
  value = value.replace(
    /<\|(?:thinking|analysis|reasoning|thought)\|>[\s\S]*?<\|end_(?:thinking|analysis|reasoning|thought)\|>/gi,
    ''
  );
  value = value.replace(
    /\[(?:think|thinking|analysis|reasoning|thought)\][\s\S]*?\[\/(?:think|thinking|analysis|reasoning|thought)\]/gi,
    ''
  );
  // 第三方服务偶尔在 stop 时漏掉闭合标签。不要把后面的最终答案一并吞掉；
  // 有明确“最终答案”分隔时只保留分隔符后的正文，只有思考没有答案时返回空。
  var opening = /^\s*<\s*(?:think|thinking|analysis|reasoning|thought)\b[^>]*>/i.exec(value);
  if (opening) {
    var rest = value.slice(opening[0].length),
      marker =
        /(?:^|\n)\s*(?:最终答案|最终结果|最终回复|最终输出|答案|译文|翻译结果|final\s*(?:answer|response)|answer|translation|output|response)\s*[:：]\s*/i.exec(
          rest
        );
    value = marker ? rest.slice(marker.index + marker[0].length) : '';
  }
  value = value.replace(/^\s*<\|(?:assistant|final)\|>\s*/i, '');
  return value;
}
function cleanAuxiliaryResponseText(text) {
  var value = stripAuxiliaryReasoningBlocks(sanitizeText(text || ''));
  value = value.replace(
    /^\s*(?:最终答案|最终结果|最终回复|最终输出|中文译文|翻译结果|译文|final\s*(?:answer|response)|translation)\s*[:：]\s*/i,
    ''
  );
  return value.replace(/^\s*<\/?(?:assistant|response|output|final)\s*>\s*/gi, '').trim();
}
function importLocalizationStructuredPayload(value) {
  if (!isObjectRecord(value)) return null;
  function normalizeRow(row, id, field) {
    if (!isObjectRecord(row))
      return field === 'entries' ? { id: id, localized_name: row } : { id: id, zh: row, aliases: [] };
    var next = Object.assign({}, row);
    if (next.id == null) next.id = next.term_id ?? next.key ?? id;
    if (field === 'terms' || field === 'labels') {
      next.zh =
        next.zh || next.translation || next.translated_text || next.localized_name || next.value || next.text || '';
      next.aliases = next.aliases || next.synonyms || [];
    } else if (field === 'entries')
      next.localized_name = next.localized_name || next.localizedName || next.translation || '';
    return next;
  }
  function rows(input, field) {
    if (Array.isArray(input))
      return input.map(function (row, index) {
        return normalizeRow(row, String(index), field);
      });
    if (input && typeof input === 'object')
      return Object.keys(input).map(function (id) {
        return normalizeRow(input[id], id, field);
      });
    return null;
  }
  var copy = Object.assign({}, value),
    found = {
      labels: rows(value.labels, 'labels'),
      entries: rows(value.entries, 'entries'),
      terms: rows(value.terms, 'terms') || rows(value.translations, 'terms'),
    };
  Object.keys(found).forEach(function (field) {
    if (found[field]) copy[field] = found[field];
  });
  return found.labels || found.entries || found.terms ? copy : null;
}
function directStructuredPayloadForRoute(value, route) {
  if (!isObjectRecord(value)) return false;
  if (route === 'memorySummary') return Array.isArray(value.facts) && Array.isArray(value.scenes);
  if (route === 'importLocalization') return !!importLocalizationStructuredPayload(value);
  return true;
}
function structuredPayloadSchemaValid(value, schema) {
  function filled(text) {
    return typeof text === 'string' && !!text.trim();
  }
  if (!isObjectRecord(value)) return false;
  if (typeof schema === 'function') return schema(value) === true;
  if (schema === 'historySummary') return filled(value.summary);
  if (schema === 'memoryStage')
    return (
      filled(value.stage_summary) &&
      Array.isArray(value.long_term_entries) &&
      value.long_term_entries.every(function (row) {
        return isObjectRecord(row) && filled(row.type || row.category) && filled(row.content || row.text);
      })
    );
  if (schema === 'branchReturn')
    return filled(value.branch_summary || value.stage_summary || value.returnBrief || value.return_brief);
  if (schema === 'importLocalization') return !!importLocalizationStructuredPayload(value);
  return directStructuredPayloadForRoute(value, schema || '');
}
function coerceStructuredPayloadForRoute(value, route, depth) {
  depth = Number(depth) || 0;
  if (!isObjectRecord(value) || depth > 2) return null;
  if (route === 'importLocalization') {
    var localized = importLocalizationStructuredPayload(value);
    if (localized) return localized;
  }
  if (directStructuredPayloadForRoute(value, route)) return value;
  // 兼容第三方接口常见的 result/data/output/response 包装。
  for (var key of ['result', 'data', 'output', 'response', 'json', 'parsed']) {
    var nested = coerceStructuredPayloadForRoute(value[key], route, depth + 1);
    if (nested) return nested;
  }
  // 兼容旧版总结提示词仍返回 events 的情况，不让一次供应商切换导致总结直接失败。
  if (route === 'memorySummary' && Array.isArray(value.facts) && Array.isArray(value.events)) {
    var copy = Object.assign({}, value);
    copy.scenes = value.events.map(function (item, index) {
      item = item && typeof item === 'object' ? item : {};
      return {
        op: item.op || 'create',
        id: item.id || 'legacy_scene_' + index,
        title: item.title || item.name || '连续场景',
        source_start: item.source_start ?? item.startSeq ?? 0,
        source_end: item.source_end ?? item.endSeq ?? 0,
        summary: item.summary || item.content || item.event || '',
        outcome: item.outcome || '',
        open_threads: item.open_threads || item.openThreads || [],
      };
    });
    return directStructuredPayloadForRoute(copy, route) ? copy : null;
  }
  return null;
}
function getCompletionDebug(json) {
  const choice = json && json.choices && json.choices[0];
  const fr = choice && choice.finish_reason ? 'finish_reason=' + choice.finish_reason : '';
  const hasReasoning = getCompletionReasoningContent(json) ? '含辅助思考字段' : '';
  const err =
    json && json.error && (json.error.message || json.error.code)
      ? 'error=' + (json.error.message || json.error.code)
      : '';
  return [fr, hasReasoning, err].filter(Boolean).join(', ');
}
// 生成元数据只持久化状态标记，读回时按同一规则清洗；空结果返回 null。
function sanitizeLoadedGenerationMeta(meta) {
  if (!meta || typeof meta !== 'object') return null;
  var next = {};
  if (meta.incomplete === true) next.incomplete = true;
  if (meta.outputLimitReached === true) next.outputLimitReached = true;
  var providerStopReason = providerInterceptedFinishReason(meta.providerStopReason);
  if (providerStopReason) next.providerStopReason = providerStopReason;
  if (meta.sourceDraftId) next.sourceDraftId = String(meta.sourceDraftId);
  if (meta.receiptPending) next.receiptPending = String(meta.receiptPending);
  if (meta.untold) next.untold = String(meta.untold);
  var interruptionReason = String(meta.interruptionReason || '');
  if (next.incomplete && generationInterruptionPersisted(interruptionReason)) {
    next.interruptionReason = interruptionReason;
    var interruptionStatus = Math.floor(Number(meta.interruptionStatus) || 0),
      interruptionDetail = String(meta.interruptionDetail || '')
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 600);
    if (interruptionStatus >= 100 && interruptionStatus <= 599) next.interruptionStatus = interruptionStatus;
    if (interruptionDetail) next.interruptionDetail = interruptionDetail;
  }
  return Object.keys(next).length ? next : null;
}
function sanitizeLoadedAssistantMessages(sess) {
  if (!sess || !Array.isArray(sess.msgs)) return false;
  var changed = false;
  // A field whose sanitized value is null is dropped; one that sanitizes differently is replaced.
  function settle(msg, field, next) {
    if (!next) delete msg[field];
    else if (JSON.stringify(next) !== JSON.stringify(msg[field])) msg[field] = next;
    else return;
    changed = true;
  }
  sess.msgs.forEach(function (msg) {
    if (!msg || msg.role !== 'assistant') return;
    if (msg.generationMeta && typeof msg.generationMeta === 'object')
      settle(msg, 'generationMeta', sanitizeLoadedGenerationMeta(msg.generationMeta));
    // 候选级元数据（见 messageSwipeStashGenerationMeta）逐格按同一规则清洗，超出候选数的格子去掉。
    if (Object.prototype.hasOwnProperty.call(msg, 'swipeGenerationMeta')) {
      var count = Array.isArray(msg.swipes) ? msg.swipes.length : 0;
      settle(
        msg,
        'swipeGenerationMeta',
        Array.isArray(msg.swipeGenerationMeta)
          ? Array.from(msg.swipeGenerationMeta.slice(0, count), sanitizeLoadedGenerationMeta)
          : null
      );
    }
  });
  return changed;
}
// Markdown 折叠的思考块必须和 splitAssistantResponseText 认的是同一对标记，
// 否则换成自定义模板后，正文里会留下一段既没被拆走、也没被折叠的思考内容。
function reasoningDisplayMarkers() {
  var template = stscriptActiveReasoningTemplate();
  if (!template) return { prefix: '<think>', suffix: '</think>' };
  var prefix = String(template.prefix || ''),
    suffix = String(template.suffix || '');
  return prefix && suffix ? { prefix: prefix, suffix: suffix } : null;
}
function reasoningDisplayPattern() {
  var markers = reasoningDisplayMarkers();
  if (!markers) return null;
  return new RegExp(escapeRegexText(markers.prefix) + '([\\s\\S]*?)' + escapeRegexText(markers.suffix), 'gi');
}
function splitAssistantResponseText(text) {
  var markers = reasoningDisplayMarkers(),
    parts = window.YeyuPure.splitReasoningContent(text, markers || { prefix: '', suffix: '' });
  return { content: String(parts.content || '').trim(), reasoning: String(parts.reasoning || '').trim() };
}
// The same split for a reply the reader is about to see: a thinking tag spelled inside card frontend
// code or a hidden note is not thinking. `unfinished` says the text may break off inside a frontend.
function splitAssistantDisplayText(text, unfinished) {
  var held = cardFrontendHold(text, unfinished, true),
    parts = splitAssistantResponseText(held.text);
  return { content: held.restore(parts.content), reasoning: held.restore(parts.reasoning) };
}
// The thinking in a text that goes on from `base`: when the base broke off inside a frontend, the text
// starts as that frontend's code.
function continuationReasoning(base, text, unfinished) {
  var at = base ? cardFrontendOpenTailStart(base) : -1;
  return splitAssistantDisplayText((at < 0 ? '' : base.slice(at)) + text, unfinished).reasoning;
}
function normalizeReasoningText(text) {
  var parts = splitAssistantResponseText(text);
  return (parts.reasoning || parts.content).trim();
}
function joinReasoningText(first, second) {
  first = normalizeReasoningText(first);
  second = normalizeReasoningText(second);
  if (!first) return second;
  if (!second || second === first) return first;
  if (first.indexOf(second) >= 0) return first;
  if (second.indexOf(first) >= 0) return second;
  return first + '\n\n' + second;
}
// 思考是当前候选自己的：消息级思考不属于当前候选的旧数据（见 messageLegacySwipeOwner）只显示正文里的思考标签。
function messageOwnReasoningFields(message) {
  return message && messageOwnsSwipeField(message, 'swipeReasoning') ? message : null;
}
function assistantMessageParts(message) {
  var split = splitAssistantDisplayText((message && message.content) || '', messageIsIncomplete(message)),
    own = messageOwnReasoningFields(message),
    reasoning = joinReasoningText((own && own.reasoning) || '', split.reasoning);
  return { content: split.content, reasoning: reasoning };
}
// `live` is the streaming view of the block: it carries the elapsed thinking time and the expansion
// the reader chose during this reply, which the repaint has to hand back so the title can change
// without reopening or closing the block.
// 保存下来的思考用时让提交前后是同一个块：有它就沿用流式末尾的「已思考 N 秒」并默认折叠，没有它
// 的旧消息保持原来的「思考过程」和默认展开。
function reasoningDurationSeconds(message) {
  var ms = Number(message && message.reasoningMs);
  return ms > 0 ? Math.max(0, Math.round(ms / 1000)) : -1;
}
function reasoningTimerText(live) {
  return Math.max(0, Math.round(Number(live && live.seconds) || 0)) + ' 秒';
}
// The head reads 思考中 with three dots and a running timer while the model thinks (the stream ticker
// rewrites only .think-timer), then 已思考 N 秒; old messages without a duration keep 思考过程.
function reasoningBlockHeadHtml(live, message) {
  var thinking = !!(live && live.thinking),
    seconds = live ? -1 : reasoningDurationSeconds(message),
    title = thinking
      ? '思考中<span class="think-dots" aria-hidden="true"><i></i><i></i><i></i></span>'
      : live
        ? '已思考 ' + reasoningTimerText(live)
        : seconds >= 0
          ? '已思考 ' + seconds + ' 秒'
          : '思考过程';
  return (
    '<span class="think-head mes_reasoning_header"><svg class="ui-icon think-icon" aria-hidden="true"><use href="#i-bulb" xlink:href="#i-bulb"></use></svg>' +
    '<span class="think-title mes_reasoning_header_title">' +
    title +
    '</span>' +
    (thinking ? '<span class="think-timer">' + reasoningTimerText(live) + '</span>' : '') +
    '</span>'
  );
}
// The collapsed card previews one line: the newest while the model is still thinking, the opening
// line once it is done. CSS clips it to one line; the cap only keeps the summary small.
function reasoningPreviewLine(reasoning, latest) {
  var lines = reasoning
      .split(/\r\n?|\n/)
      .map(function (line) {
        // One line of plain text: Markdown marks would show as they are written.
        return line
          .trim()
          .replace(/^(?:#{1,6}\s+|>\s*|[-*+]\s+|[-*_]{3,}$)/, '')
          .replace(/\*{2,}|~~|`+/g, '')
          .replace(/(^|[^\w*])\*(?=\S)([^*]*[^\s*])\*(?!\w)/g, '$1$2')
          .trim();
      })
      .filter(Boolean),
    line = (latest ? lines[lines.length - 1] : lines[0]) || '';
  return line.length > 160 ? line.slice(0, 160) : line;
}
function reasoningBlockHtml(reasoning, message, live) {
  reasoning = normalizeReasoningText(reasoning);
  if (!D.settings.showThinking || !reasoning) return '';
  message = messageOwnReasoningFields(message);
  var thinking = !!(live && live.thinking),
    open = live
      ? live.open === true
      : reasoningDurationSeconds(message) >= 0
        ? message.reasoningCollapsed === false
        : !(message && message.reasoningCollapsed === true);
  return (
    '<details class="think-block mes_reasoning_details" data-reasoning-details="true"' +
    (thinking ? ' data-thinking="true"' : '') +
    (open ? ' open' : '') +
    '><summary class="mes_reasoning_summary">' +
    reasoningBlockHeadHtml(live, message) +
    '<span class="think-preview">' +
    esc(reasoningPreviewLine(reasoning, thinking)) +
    '</span></summary><div class="think-body mes_reasoning">' +
    esc(reasoning).replace(/\r\n?|\n/g, '<br>') +
    '</div></details>'
  );
}
// The live timer of one thinking card while a reply streams. The stream says when the model starts
// thinking (start) and when its first body text arrives (freeze); in between the timer rewrites only the
// card's .think-timer once a second, so a title being pressed is never replaced, and it stops by itself
// once alive() says the stream no longer paints. The reader's open-or-closed choice is read back from the
// card before each repaint (readOpen), so a new title never flips the card. state() is the live argument
// of reasoningBlockHtml; elapsedMs() is the time spent thinking: frozen at the first body text, or up to
// now while the model is still thinking.
function createLiveReasoningTimer(timerSelector, alive) {
  var startedAt = 0,
    frozenMs = 0,
    ticker = 0,
    open = false;
  function stop() {
    if (ticker) clearInterval(ticker);
    ticker = 0;
  }
  function state() {
    if (!startedAt) return null;
    return { seconds: Math.round((frozenMs || performance.now() - startedAt) / 1000), thinking: !frozenMs, open: open };
  }
  return {
    start: function () {
      if (!startedAt) startedAt = performance.now();
      if (ticker || frozenMs) return;
      ticker = setInterval(function () {
        if (frozenMs || (alive && !alive())) {
          stop();
          return;
        }
        var timer = document.querySelector(timerSelector);
        if (timer) timer.textContent = reasoningTimerText(state());
      }, 1000);
    },
    freeze: function () {
      if (!startedAt || frozenMs) return;
      frozenMs = Math.max(1, performance.now() - startedAt);
      stop();
    },
    stop: stop,
    started: function () {
      return startedAt > 0;
    },
    frozen: function () {
      return frozenMs > 0;
    },
    state: state,
    readOpen: function (card) {
      if (card) open = card.open === true;
    },
    open: function () {
      return open;
    },
    elapsedMs: function () {
      return frozenMs || (startedAt ? performance.now() - startedAt : 0);
    },
  };
}
// Remove HTML comments that do not appear in chat UI. A comment may contain '>', so it goes
// before anything that treats '<...>' as a tag. Message search reads the same function.
function stripHtmlComments(text) {
  return String(text == null ? '' : text).replace(/<!--[\s\S]*?-->/g, '');
}
function cleanDisplayText(text, role) {
  let t = sanitizeText(text || '');
  if (role === 'assistant') {
    // Whole hidden blocks first: a tag or code sign mentioned in one must not take the body behind it along.
    t = cardFrontendDropHidden(t);
    t = splitAssistantResponseText(t).content;
  }
  t = stripHtmlComments(t);
  return t.replace(/\n{3,}/g, '\n\n').trim();
}
function relativeTime(ts) {
  if (!ts) return '';
  var diff = Date.now() - ts;
  var sec = Math.floor(diff / 1000);
  if (sec < 60) return '刚刚';
  var min = Math.floor(sec / 60);
  if (min < 60) return min + '分钟前';
  var hr = Math.floor(min / 60);
  if (hr < 24) return hr + '小时前';
  var day = Math.floor(hr / 24);
  if (day < 30) return day + '天前';
  return new Date(ts).toLocaleDateString('zh-CN');
}
// A 24-hour clock time ("21:05"); the day is carried by the chat's day dividers.
function clockTime(ts) {
  if (!ts) return '';
  var date = new Date(ts);
  return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
}
// A message's time: bubbles show the clock time, immersive text the relative time (chat.css picks one).
// Empty when the message has no time; the renderer then marks the bubble meta-empty (messageMetaLayoutClass) to hide the row.
function messageTimeHtml(ts) {
  return ts
    ? '<span class="msg-time timestamp"><span class="msg-clock">' +
        clockTime(ts) +
        '</span><span class="msg-ago">' +
        relativeTime(ts) +
        '</span></span>'
    : '<span class="msg-time"></span>';
}
var estTokens = window.YeyuPure.estTokens;
function trimToTokenBudget(text, maxTokens) {
  text = text || '';
  maxTokens = parseInt(maxTokens) || 0;
  if (maxTokens <= 0) return text;
  if (estTokens(text) <= maxTokens) return text;
  var chars = Array.from(text),
    suffix = '\n[已按 Token 预算截断]',
    low = 0,
    high = chars.length,
    best = '';
  if (estTokens(suffix) > maxTokens) return window.YeyuPure.trimToTokenBudget(text, maxTokens);
  while (low <= high) {
    var mid = Math.floor((low + high) / 2),
      candidate = chars.slice(0, mid).join('').replace(/\s+$/, '') + suffix;
    if (estTokens(candidate) <= maxTokens) {
      best = candidate;
      low = mid + 1;
    } else high = mid - 1;
  }
  return best || suffix;
}
function estimateReplyTokens() {
  return 8192;
}
function providerCacheHitTokens(usage) {
  if (!usage || typeof usage !== 'object') return null;
  var fields = [
    usage.prompt_cache_hit_tokens,
    usage.cache_read_input_tokens,
    usage.cached_content_token_count,
    usage.cachedContentTokenCount,
  ];
  [usage.prompt_tokens_details, usage.input_tokens_details].forEach(function (details) {
    if (details && typeof details === 'object') fields.push(details.cached_tokens);
  });
  var found = fields.find(function (value) {
    return value != null && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
  });
  return found === undefined ? null : Number(found);
}
// Adds one request's usage to a running total. A usage that already went through this merge carries
// prompt/completion/totalTokens; a provider usage carries prompt_tokens/completion_tokens/total_tokens.
function mergeUsageTotals(total, usage) {
  total = total || { prompt: 0, maxPrompt: 0, completion: 0, totalTokens: 0, requestCount: 0 };
  if (!usage) return total;
  var cacheHit =
      usage.providerCacheHitTokens != null ? Number(usage.providerCacheHitTokens) : providerCacheHitTokens(usage),
    merged = usage.prompt_tokens == null && usage.prompt != null,
    prompt = Number(merged ? usage.prompt : usage.prompt_tokens) || 0;
  total.requestCount = (Number(total.requestCount) || 0) + Math.max(1, Number(usage.requestCount) || 1);
  if (Number.isFinite(cacheHit) && cacheHit >= 0)
    total.providerCacheHitTokens = (Number(total.providerCacheHitTokens) || 0) + cacheHit;
  total.prompt += prompt;
  total.maxPrompt = Math.max(Number(total.maxPrompt) || 0, merged ? Number(usage.maxPrompt) || prompt : prompt);
  total.completion += Number(merged ? usage.completion : usage.completion_tokens) || 0;
  total.totalTokens += Number(merged ? usage.totalTokens : usage.total_tokens) || 0;
  return total;
}
function publishUsage(usage, target) {
  var sessionId = (target && target.sessionId) || '';
  if (sessionId) {
    delete _providerCacheUsageBySession[sessionId];
    var cacheHit = usage && Number(usage.providerCacheHitTokens);
    if (usage && usage.providerCacheHitTokens != null && Number.isFinite(cacheHit) && cacheHit >= 0)
      _providerCacheUsageBySession[sessionId] = {
        providerCacheHitTokens: cacheHit,
        requestCount: Math.max(1, Number(usage.requestCount) || 1),
      };
  }
  if (!usage) return;
  D.settings.lastRequestUsage = {
    prompt: Number(usage.prompt) || 0,
    contextPrompt: Number(usage.maxPrompt) || Number(usage.prompt) || 0,
    completion: Number(usage.completion) || 0,
    totalTokens: Number(usage.totalTokens) || 0,
    requestCount: Math.max(1, Number(usage.requestCount) || 1),
    charId: (target && target.charId) || '',
    sessionId: sessionId,
    time: Date.now(),
  };
  delete D.settings.lastCacheUsage;
  saveData('meta');
}

// Markdown and semantic text render. One scanner is shared by the final and streaming paths.
function semanticSegmentBody(raw, type) {
  raw = String(raw || '');
  if (type === 'narration') {
    if (raw[0] === '*') raw = raw.slice(1);
    if (raw.endsWith('*')) raw = raw.slice(0, -1);
  } else if (type === 'bold') {
    if (raw.indexOf('**') === 0) raw = raw.slice(2);
    if (raw.endsWith('**')) raw = raw.slice(0, -2);
  } else if (type === 'code') {
    if (raw.indexOf('```') === 0) {
      raw = raw.replace(/^```[^\r\n]*\r?\n?/, '').replace(/```$/, '');
    } else if (raw[0] === '`') raw = raw.slice(1).replace(/`$/, '');
  }
  var body = esc(raw);
  // Struck line by line: a line break may end the passage it stands in.
  if (type === 'plain')
    body = body.replace(/~~([^~]+)~~/g, function (_, struck) {
      return '<del>' + struck.replace(/[\r\n]+/g, '</del>$&<del>') + '</del>';
    });
  return body.replace(/\r\n?|\n/g, '<br>');
}
// The text in pieces, each a paragraph with the blank lines after it. A line break inside a marked stretch closes the
// mark and opens it again in the next piece.
function markdownInlinePieces(text, role, closeOpenMarkers) {
  var linked = window.YeyuPure.markdownLinks(text, closeOpenMarkers === true),
    segments = window.YeyuPure.semanticSegments(linked.text, closeOpenMarkers === true),
    pieces = [''],
    isAssistant = role === 'assistant';
  function write(html) {
    pieces[pieces.length - 1] += html;
  }
  segments.forEach(function (seg) {
    var type = seg.type || 'plain',
      cls = 'tone-' + type;
    if (type === 'bracket' && isAssistant) cls = 'tone-paren';
    if (type === 'code') {
      var code = semanticSegmentBody(seg.text, type);
      write(
        seg.marker === '`'
          ? '<code class="semantic-inline-code">' + code + '</code>'
          : '<pre><code>' + code + '</code></pre>'
      );
      return;
    }
    var html = semanticSegmentBody(seg.text, type);
    html.split(/(?<=<br>)(?!\s*<br>)/).forEach(function (body, index) {
      if (index) pieces.push('');
      if (body) write('<span class="' + cls + '">' + body + '</span>');
    });
    // Splitting finds nothing after a break that ends the stretch.
    if (/<br>\s*$/.test(html)) pieces.push('');
  });
  return pieces.filter(Boolean).map(function (html) {
    return html.replace(/(\d+)/g, function (slot, index) {
      var link = linked.links[Number(index)];
      if (!link) return slot;
      return /^https?:\/\//i.test(link.url)
        ? '<a href="' + escAttr(link.url) + '" target="_blank" rel="noopener noreferrer">' + esc(link.label) + '</a>'
        : esc(link.raw);
    });
  });
}
function markdownInlineHtml(text, role, closeOpenMarkers) {
  return markdownInlinePieces(text, role, closeOpenMarkers).join('');
}
// A message body in passages: each paragraph, with what card markup stands in its line and the blank lines after it, is
// one element. That changes nothing by itself; reading light brings the passages it falls on nearer (93, chat.css).
// What a card lays out itself is no passage, and a long one keeps the near size throughout.
var PASSAGE_LONG = 320,
  PASSAGE_LINE_TAGS =
    /^(?:A|ABBR|B|BDI|BDO|BIG|BR|CITE|CODE|DEL|DFN|EM|FONT|I|INS|KBD|MARK|Q|RP|RT|RUBY|S|SAMP|SMALL|SPAN|STRIKE|STRONG|SUB|SUP|TIME|TT|U|VAR|WBR)$/,
  PASSAGE_BLOCK_TAGS = /^(?:ARTICLE|BLOCKQUOTE|CENTER|DIV|H[1-6]|LI|P|SECTION)$/,
  TEXT_STYLE_PROPERTY =
    /^(?:color|direction|font|hyphens|letter-spacing|line-height|margin|opacity|overflow-wrap|text|vertical-align|-webkit-text|white-space|word)/;
// What a card's declarations make of an element: `out` of the line it stands in, `drawn` as more than text, or text that
// is `centred`.
function cardStyleNature(style) {
  var nature = { out: false, drawn: false, centred: /center$/.test(style.getPropertyValue('text-align')) };
  Array.from(style).forEach(function (property) {
    var value = style.getPropertyValue(property);
    if (
      (property === 'display' && value !== 'inline') ||
      (property === 'float' && value !== 'none') ||
      (property === 'position' && !/^(?:static|relative)$/.test(value))
    )
      nature.out = true;
    if (!TEXT_STYLE_PROPERTY.test(property)) nature.drawn = true;
  });
  return nature;
}
// The class of the passage holding this markup, or nothing when there is no text of the message in it.
function passageClass(html) {
  var text = html.replace(/<[^>]*>/g, '').trim();
  // Images, card frontends and thinking blocks stand where their slots are, and keep their size and their node.
  if (!text || /[\uE000\uE100\uE200]/.test(text)) return '';
  // Two narrow characters take the room of a wide one.
  return text.replace(/[\0-\u02ff]{2}/g, '-').length > PASSAGE_LONG ? 'passage is-long' : 'passage';
}
function passageAttribute(html) {
  var name = passageClass(html);
  return name && ' class="' + name + '"';
}
// Text for a frame of its own (safeMarkup off), where cards reckon with the markup as it is, gets no passages.
function createPassageWriter(passages) {
  var out = [],
    line = '',
    whole = true,
    broken = false;
  function end() {
    var attribute = passages && whole && passageAttribute(line);
    out.push(attribute ? '<span' + attribute + '>' + line + '</span>' : line);
    line = '';
    whole = true;
    broken = false;
  }
  return {
    passages: passages,
    // More of the line being written: `apart` keeps the line from being a passage, `breaks` tells a line break. After a
    // line break only blank lines still belong to it.
    line: function (html, apart, breaks) {
      if (broken && !breaks && !/^(?:<[^>]*>|\s)*?<br>/.test(html)) end();
      line += html;
      whole = whole && !apart;
      broken = breaks || /<br>(?:<\/[^>]*>|\s)*$/.test(html);
    },
    block: function (html) {
      end();
      out.push(html);
    },
    html: function () {
      end();
      return out.join('');
    },
  };
}
// Writes one element of card markup: into the line it stands in, or as a block, which is a passage of its own when it
// holds nothing but text the card has not styled as more than text. `rules` are RichDisplay's passage rules.
function writeCardElement(writer, node, rules) {
  function matches(element, selectors) {
    return !!selectors && element.matches(selectors);
  }
  function standsInLine(element) {
    return (
      PASSAGE_LINE_TAGS.test(element.nodeName) && !cardStyleNature(element.style).out && !matches(element, rules.out)
    );
  }
  function holdsText(element) {
    return Array.from(element.querySelectorAll('*')).every(standsInLine);
  }
  var name = node.nodeName;
  if (name === 'BR' || !MARKDOWN_LINE_BREAKING_TAGS.test(name))
    return writer.line(
      node.outerHTML,
      !standsInLine(node) || matches(node, rules.place) || !holdsText(node),
      name === 'BR'
    );
  (/^[OU]L$/.test(name) && !matches(node, rules.drawn) ? Array.from(node.children) : [node]).forEach(function (block) {
    var passage = PASSAGE_BLOCK_TAGS.test(block.nodeName) && passageClass(block.innerHTML),
      nature = cardStyleNature(block.style);
    if (!passage || nature.drawn || matches(block, rules.drawn) || !holdsText(block)) return;
    block.classList.add.apply(block.classList, passage.split(' '));
    if (nature.centred || matches(block, 'center,[align="center" i]') || matches(block, rules.centred))
      block.classList.add('is-centred');
  });
  writer.block(node.outerHTML);
}
// Block Markdown around the semantic scanner (YeyuPure.markdownBlocks). Only fixed tags with escaped text
// and http(s) links are generated here; card HTML never reaches this path, it stays in the sanitised fragment.
function markdownBlocksHtml(blocks, role, closeOpenMarkers) {
  return blocks
    .map(function (block, index) {
      // A streaming prefix only closes markers in its last piece of text, as the plain renderer does.
      var open = closeOpenMarkers && index === blocks.length - 1;
      return block.type === 'text'
        ? markdownInlineHtml(block.text, role, open)
        : markdownBlockHtml(block, role, open, false);
    })
    .join('');
}
// `passages` marks the blocks of the message itself, not those inside another block.
function markdownBlockHtml(block, role, closeOpenMarkers, passages) {
  function element(tag, html, passage) {
    return '<' + tag + (passage ? passageAttribute(html) : '') + '>' + html + '</' + tag + '>';
  }
  // `open` reaches only the last text of the block, where a streaming prefix is still being written.
  function listHtml(list, open, nested) {
    var tag = list.ordered ? 'ol' : 'ul',
      start = list.ordered ? Number(list.start) : 1;
    return (
      '<' +
      tag +
      (isFinite(start) && start !== 1 ? ' start="' + start + '"' : '') +
      '>' +
      list.items
        .map(function (item, index) {
          var last = open && index === list.items.length - 1;
          return element(
            'li',
            markdownInlineHtml(item.text, role, last && !item.lists.length) +
              item.lists
                .map(function (inner, innerIndex) {
                  return listHtml(inner, last && innerIndex === item.lists.length - 1, true);
                })
                .join(''),
            passages && !nested
          );
        })
        .join('') +
      '</' +
      tag +
      '>'
    );
  }
  function cellHtml(tag, text, align, open) {
    return (
      '<' +
      tag +
      (align ? ' style="text-align:' + align + '"' : '') +
      '>' +
      markdownInlineHtml(text, role, open) +
      '</' +
      tag +
      '>'
    );
  }
  if (block.type === 'heading')
    return element('h' + block.level, markdownInlineHtml(block.text, role, closeOpenMarkers), passages);
  if (block.type === 'rule') return '<hr>';
  if (block.type === 'quote')
    return element('blockquote', markdownBlocksHtml(block.blocks, role, closeOpenMarkers), passages);
  if (block.type === 'list') return listHtml(block, closeOpenMarkers, false);
  return (
    '<table class="msg-md-table"><thead><tr>' +
    block.head
      .map(function (text, column) {
        return cellHtml(
          'th',
          text,
          block.align[column],
          closeOpenMarkers && !block.rows.length && column === block.head.length - 1
        );
      })
      .join('') +
    '</tr></thead><tbody>' +
    block.rows
      .map(function (row, rowIndex) {
        var lastRow = closeOpenMarkers && rowIndex === block.rows.length - 1;
        return (
          '<tr>' +
          block.head
            .map(function (_, column) {
              return cellHtml('td', row[column] || '', block.align[column], lastRow && column === row.length - 1);
            })
            .join('') +
          '</tr>'
        );
      })
      .join('') +
    '</tbody></table>'
  );
}
// edges.leadInline / trailInline: the text shares its first or last source line with an inline element.
function writeSemanticBlocks(writer, text, role, closeOpenMarkers, edges) {
  var blocks = window.YeyuPure.markdownBlocks(text, {
    includeOpen: closeOpenMarkers === true,
    leadInline: !!(edges && edges.leadInline),
    trailInline: !!(edges && edges.trailInline),
  });
  blocks.forEach(function (block, index) {
    var open = closeOpenMarkers && index === blocks.length - 1;
    if (block.type !== 'text') return writer.block(markdownBlockHtml(block, role, open, writer.passages));
    markdownInlinePieces(block.text, role, open).forEach(function (html) {
      writer.line(html);
    });
  });
}
// Elements after which a text node starts on its own line (and before which it ends one).
var MARKDOWN_LINE_BREAKING_TAGS =
  /^(?:ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|BR|CENTER|DETAILS|DIALOG|DD|DIV|DL|DT|FIELDSET|FIGCAPTION|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|STYLE|SUMMARY|TABLE|UL)$/;
function markdownSharesLine(node) {
  return !!node && !(node.nodeType === 1 && MARKDOWN_LINE_BREAKING_TAGS.test(node.nodeName));
}
// A card image reference as chat shows it: the card's own asset when it has one (a placeholder while it
// downloads or after it failed), otherwise the safe local or remote address the reference names.
function cardImageHtml(ref, options) {
  var url = String(ref.url || ''),
    wanted = normalizeRemoteCardUrl(url) || url.trim(),
    asset = findCardMediaAsset(Array.isArray(options.mediaAssets) ? options.mediaAssets : [], wanted),
    assetSrc = cardAssetDisplaySrc(asset, options.mediaOwnerId),
    waiting = asset && !assetSrc ? asset.status : '';
  if (waiting === 'pending') return '<span class="card-inline-image-loading">[图片加载中]</span>';
  if (waiting === 'failed')
    return (
      '<span class="card-inline-image-missing card-inline-image-retry"><span>' +
      (ref.alt ? '“' + esc(ref.alt) + '”图片加载失败' : '图片加载失败') +
      '</span><button type="button" class="btn sm" onclick="retryOpeningMediaAsset(' +
      jsArg(wanted) +
      ')">重新加载</button></span>'
    );
  var src = assetSrc || safeImage(ref.url, true) || remoteImageUrl(url.replace(/\s+/g, ''));
  if (!src)
    return '<span class="card-inline-image-missing">[' + (ref.alt ? '图片：' + esc(ref.alt) : '图片') + ']</span>';
  var dimensions = cardAssetDimensions(asset);
  // An image whose size is still unknown waits for it, so the page never jumps when it decodes.
  if (asset && !dimensions && !_cardAssetDimensionFailures.has(asset) && cardAssetLayoutBlob(asset)) {
    prepareCardAssetDimensions(asset).then(function () {
      if (typeof _activeStreamRepaint === 'function' && _activeStreamRepaint()) return;
      requestCardScriptRerender();
    });
    return '';
  }
  return cardInlineImageTag(ref, src, dimensions, options.place);
}
// Known dimensions are always positive (cardAssetDimensions only keeps those).
function cardInlineImageTag(ref, src, dimensions, place) {
  var remote = remoteImageUrl(src);
  return (
    '<img class="card-inline-image yeyu-card-media yeyu-card-image" src="' +
    escAttr(src) +
    '" alt="' +
    escAttr(ref.alt || '图片') +
    '"' +
    (ref.map ? ' usemap="' + escAttr(RichDisplay.mapReference(ref.map, place)) + '"' : '') +
    (remote ? ' data-yeyu-src="' + escAttr(remote) + '"' : '') +
    ' loading="eager" decoding="async"' +
    (dimensions ? ' width="' + dimensions.width + '" height="' + dimensions.height + '"' : '') +
    ' style="max-width:100%;height:auto;display:block;margin:.55em auto' +
    (ref.width ? ';width:' + ref.width : ref.height ? ';width:auto' : '') +
    (ref.height && !ref.width ? ';max-height:' + ref.height : '') +
    (ref.radius ? ';border-radius:' + ref.radius : '') +
    '">'
  );
}
function richDisplayUrl(value) {
  var url = window.YeyuPure.decodeAttrText(value).replace(/\s+/g, '').trim();
  return remoteImageUrl(url);
}
var RichDisplay = (function () {
  var MEDIA_TIMEOUT_MS = 15000,
    mediaTimers = new WeakMap(),
    mediaWatched = new WeakSet(),
    remoteImageAttempts = new WeakMap(),
    failedImages = new WeakMap();
  function hashText(value) {
    var hash = 2166136261,
      text = String(value || '');
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }
  // Class and id tokens of a selector: identifier characters, non-ASCII and CSS escapes.
  var SELECTOR_NAME = /([.#])((?:[A-Za-z0-9_\u00A0-\uFFFF-]|\\[0-9A-Fa-f]{1,6}[ \t\n\r\f]?|\\[^\r\n\f0-9A-Fa-f])+)/g,
    SELECTOR_STATE =
      /:not\(:(?:active|checked|disabled|focus|hover|open|target)\)|::[\w-]+(?:\([^()]*\))?|:(?:active|any-link|before|after|checked|default|disabled|enabled|first-letter|first-line|focus(?:-visible|-within)?|hover|link|open|placeholder-shown|target|visited)(?![\w-])/g,
    SELECTOR_ORDER = /:(?:empty|(?:first|last|only)-(?:child|of-type)|nth-[\w-]+\([^()]*\))/g;
  function unescapeCssName(value) {
    return String(value || '').replace(
      /\\([0-9A-Fa-f]{1,6})[ \t\n\r\f]?|\\([^\r\n\f0-9A-Fa-f])/g,
      function (_, hex, char) {
        if (!hex) return char;
        var code = parseInt(hex, 16);
        return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : '\uFFFD';
      }
    );
  }
  // A class name depends only on the scope and the card's own name, so one card stylesheet maps to
  // the same names in every message that carries it.
  function scopedClassName(namespace, name) {
    return 'yeyu-card-' + namespace + '-c' + hashText(name);
  }
  function scopeSelectors(value, context) {
    var source = String(value || ''),
      scope = context.scope,
      parts = [],
      start = 0,
      depth = 0,
      quote = '';
    for (var i = 0; i <= source.length; i++) {
      var char = source[i] || ',';
      if (quote) {
        if (char === quote && source[i - 1] !== '\\') quote = '';
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        continue;
      }
      if (char === '(' || char === '[') depth++;
      else if (char === ')' || char === ']') depth = Math.max(0, depth - 1);
      else if (char === ',' && depth === 0) {
        parts.push(source.slice(start, i));
        start = i + 1;
      }
    }
    return parts
      .map(function (part) {
        var selector = part.trim().replace(SELECTOR_NAME, function (_, marker, raw) {
          var name = unescapeCssName(raw);
          if (marker === '.') return '.' + scopedClassName(context.namespace, name);
          return '#' + CSS.escape(context.place + name);
        });
        selector = selector
          .replace(/:root\b/gi, '.' + scope)
          .replace(/(^|[\s>+~,(])(html|body)(?=$|[^A-Za-z0-9_-])/gi, '$1.' + scope)
          .replace(context.repeatedScope, '.' + scope);
        if (!selector) return '';
        if (selector.indexOf('.' + scope) !== 0) selector = '.' + scope + ' ' + selector;
        return selector;
      })
      .filter(Boolean);
  }
  // The elements a stylesheet makes part of a card's drawing, as selectors to test the elements of a message with:
  // those `out` of their line, those `drawn` as more than text, those `centred`, and those it finds by their `place` beside other elements
  // of the message itself, which a passage around them would change. A state such as :checked counts as given.
  function notePassageRules(rules, selectors, style, scope) {
    var nature = cardStyleNature(style);
    selectors.forEach(function (selector) {
      var plain = selector.replace(SELECTOR_STATE, ''),
        steps = plain.split(/( [>+~] | )(?![^(]*\))/),
        path = steps[0];
      function note(kind, value) {
        var target = value.replace(SELECTOR_ORDER, '');
        if (CSS.supports('selector(' + target + ')')) rules[kind].add(target);
      }
      if (nature.out) note('out', plain);
      if (nature.drawn) note('drawn', plain);
      if (nature.centred) note('centred', plain);
      if (path.search(SELECTOR_ORDER) >= 0) note('place', path);
      for (var i = 1; i < steps.length; i += 2) {
        var beside = /[+~]/.test(steps[i]),
          child = path === '.' + scope && /[> ]/.test(steps[i]);
        if (beside) note('place', path);
        path += steps[i] + steps[i + 1];
        if (beside || (child && (steps[i] === ' > ' || steps[i + 1].search(SELECTOR_ORDER) >= 0))) note('place', path);
      }
    });
  }
  function replaceNames(value, map) {
    var output = String(value || '');
    Object.keys(map)
      .sort(function (a, b) {
        return b.length - a.length;
      })
      .forEach(function (name) {
        var replacement = map[name],
          quoted = new RegExp('(["\\\'])' + escapeRegexText(String(name || '')) + '\\1', 'g');
        output = output
          .replace(quoted, '"' + replacement + '"')
          .replace(
            new RegExp('(^|[^A-Za-z0-9_-])' + escapeRegexText(String(name || '')) + '(?=$|[^A-Za-z0-9_-])', 'g'),
            '$1' + replacement
          );
      });
    return output;
  }
  function declarationText(style, names, important) {
    var rows = [];
    if (!style) return '';
    for (var i = 0; i < style.length; i++) {
      var property = style.item(i),
        value = style.getPropertyValue(property);
      if (!property || !value) continue;
      if (
        property === 'behavior' ||
        /expression\s*\(|javascript\s*:/i.test(value) ||
        (property === 'position' && /\bfixed\b/i.test(value))
      )
        continue;
      if (/^animation(?:-name)?$/i.test(property)) value = replaceNames(value, names.keyframes);
      if (/^font(?:-family)?$/i.test(property)) value = replaceNames(value, names.fonts);
      rows.push(property + ':' + value + (important || style.getPropertyPriority(property) ? ' !important' : '') + ';');
    }
    return rows.join('');
  }
  function escapeCssHtmlBoundary(value) {
    // CSSOM can decode \3c back to '<'; keep serialized HTML from closing a <style> tag.
    return String(value || '').replace(/</g, '\\3c ');
  }
  function keyframeRule(rule) {
    return rule && rule.name && rule.cssRules && /^@(?:-webkit-)?keyframes\b/i.test(String(rule.cssText || ''));
  }
  function collectCssNames(rules, names, namespace) {
    Array.from(rules || []).forEach(function (rule) {
      if (keyframeRule(rule)) {
        if (!names.keyframes[rule.name])
          names.keyframes[rule.name] = 'yeyu-kf-' + namespace + '-' + Object.keys(names.keyframes).length;
        return;
      }
      if (rule.type === 5 && rule.style) {
        var family = String(rule.style.getPropertyValue('font-family') || '')
          .trim()
          .replace(/^['"]|['"]$/g, '');
        if (family && !names.fonts[family])
          names.fonts[family] = 'yeyu-font-' + namespace + '-' + Object.keys(names.fonts).length;
      } else if (rule.cssRules) collectCssNames(rule.cssRules, names, namespace);
    });
  }
  function serializeCssRules(rules, context, names) {
    var output = '';
    Array.from(rules || []).forEach(function (rule) {
      if (keyframeRule(rule)) {
        var frames = Array.from(rule.cssRules || [])
          .map(function (frame) {
            return frame.keyText + '{' + declarationText(frame.style, names, false) + '}';
          })
          .join('');
        output += '@keyframes ' + names.keyframes[rule.name] + '{' + frames + '}';
        return;
      }
      if (rule.type === 1 && rule.style) {
        var selectors = scopeSelectors(rule.selectorText, context);
        if (!selectors.length) return;
        output += selectors.join(',') + '{' + declarationText(rule.style, names, true) + '}';
        notePassageRules(context.passageRules, selectors, rule.style, context.scope);
        return;
      }
      if (rule.type === 5 && rule.style) {
        output += '@font-face{' + declarationText(rule.style, names, false) + '}';
        return;
      }
      if (rule.cssRules) {
        var header = String(rule.cssText || '')
          .split('{')[0]
          .trim();
        if (/^@(media|supports|container)\b/i.test(header))
          output += header + '{' + serializeCssRules(rule.cssRules, context, names) + '}';
      }
    });
    return output;
  }
  // Rules are read right after parsing, so one detached document serves every stylesheet.
  var cssParser = null,
    sharedCss = new Map(),
    SHARED_CSS_LIMIT = 64;
  function parsedCssRules(css) {
    if (!cssParser) {
      var cssDocument = document.implementation.createHTMLDocument('');
      cssParser = cssDocument.head.appendChild(cssDocument.createElement('style'));
    }
    cssParser.textContent = css;
    return cssParser.sheet ? cssParser.sheet.cssRules : null;
  }
  // The scope of rich content follows its stylesheet: the same card CSS gets the same scope, class
  // names and rewritten text in every message of a place.
  function cssScopePlan(css, place) {
    var key = place + '\u0000' + css,
      shared = sharedCss.get(key);
    if (shared) {
      sharedCss.delete(key);
      sharedCss.set(key, shared);
      return { namespace: shared.namespace, rewritten: shared };
    }
    return { key: key, namespace: hashText(place === CHAT_PLACE ? css : key), rules: parsedCssRules(css) };
  }
  function rewriteCss(plan, scope, place) {
    if (plan.rewritten) return plan.rewritten;
    var names = { keyframes: Object.create(null), fonts: Object.create(null) },
      scopePattern = escapeRegexText(scope),
      context = {
        scope: scope,
        namespace: plan.namespace,
        place: place,
        passageRules: { out: new Set(), drawn: new Set(), centred: new Set(), place: new Set() },
        repeatedScope: new RegExp('\\.' + scopePattern + '(?:\\s+\\.' + scopePattern + ')+', 'g'),
      },
      result = { namespace: plan.namespace, css: '', names: names, passageRules: {} };
    if (plan.rules) {
      collectCssNames(plan.rules, names, plan.namespace);
      result.css = escapeCssHtmlBoundary(serializeCssRules(plan.rules, context, names));
      Object.keys(context.passageRules).forEach(function (kind) {
        result.passageRules[kind] = Array.from(context.passageRules[kind]).join(',');
      });
    }
    sharedCss.set(plan.key, result);
    if (sharedCss.size > SHARED_CSS_LIMIT) sharedCss.delete(sharedCss.keys().next().value);
    return result;
  }
  function missingMedia(label) {
    var failed = document.createElement('span');
    failed.className = 'yeyu-card-media-missing';
    failed.textContent = label;
    return failed;
  }
  function missingImage(alt) {
    return missingMedia(alt ? '“' + alt + '”图片链接不可用' : '图片链接不可用');
  }
  function missingMediaStyle() {
    // Scriptless card frames use the same rule as ordinary rich content.
    for (var sheet of Array.from(document.styleSheets)) {
      var rule;
      try {
        rule = Array.from(sheet.cssRules).find(function (item) {
          return item.selectorText === '.yeyu-card-media-missing';
        });
      } catch {
        // Cross-origin stylesheet: its rules cannot be read.
      }
      if (rule) return rule.cssText;
    }
    return '';
  }
  // Ids of card markup share one prefix per place it is shown in. In the chat, as in SillyTavern, a label, a link or a
  // button thus finds the first element of that id in any message, and never one of the app's own.
  var CHAT_PLACE = 'yeyu-card-id-';
  function placePrefix(place) {
    return place ? 'yeyu-card-' + place + '-' : CHAT_PLACE;
  }
  // An image map is found by name, in the same places as an id.
  function mapReference(value, place) {
    return '#' + placePrefix(place) + String(value || '').replace(/^#/, '');
  }
  // Radio buttons of one name are one group throughout the page unless a form owns them. Those of a place share one, so
  // they switch each other off as in SillyTavern and leave the app's own alone.
  function radioFormId(place) {
    var id = 'yeyu-radios-' + place;
    if (!document.getElementById(id)) {
      var form = document.createElement('form');
      form.id = id;
      form.method = 'dialog';
      form.hidden = true;
      document.body.appendChild(form);
    }
    return id;
  }
  // Holds what a card's markup sends, loads, opens or names to what it may reach: forms stay on the page, addresses are
  // those the app opens, and ids are those of card markup.
  function guardReferences(fragment, place) {
    Array.from(fragment.querySelectorAll('form')).forEach(function (form) {
      // submit() skips the submit event; dialog submission also has no navigation default action.
      form.setAttribute('method', 'dialog');
    });
    Array.from(fragment.querySelectorAll('[formmethod]')).forEach(function (control) {
      control.removeAttribute('formmethod');
    });
    ['for', 'list', 'popovertarget', 'commandfor'].forEach(function (name) {
      Array.from(fragment.querySelectorAll('[' + name + ']')).forEach(function (element) {
        element.setAttribute(name, place + element.getAttribute(name));
      });
    });
    Array.from(fragment.querySelectorAll('map[name]')).forEach(function (map) {
      map.setAttribute('name', place + map.getAttribute('name'));
    });
    Array.from(fragment.querySelectorAll('[usemap]')).forEach(function (image) {
      image.setAttribute('usemap', '#' + place + image.getAttribute('usemap').replace(/^#/, ''));
    });
    Array.from(fragment.querySelectorAll('input[type="radio" i]')).forEach(function (radio) {
      if (!radio.closest('form')) radio.setAttribute('form', radioFormId(place));
    });
    if (place !== CHAT_PLACE)
      Array.from(fragment.querySelectorAll('details[name]')).forEach(function (details) {
        details.setAttribute('name', place + details.getAttribute('name'));
      });
    Array.from(fragment.querySelectorAll('a,area')).forEach(function (link) {
      var href = String(link.getAttribute('href') || '');
      if (/^#./.test(href)) {
        link.setAttribute('href', '#' + place + href.slice(1));
        link.removeAttribute('target');
        return;
      }
      if (!richDisplayUrl(href)) {
        link.removeAttribute('href');
        return;
      }
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    });
    [
      ['[background]', 'background'],
      ['[poster]', 'poster'],
      ['input[src]', 'src'],
    ].forEach(function (image) {
      Array.from(fragment.querySelectorAll(image[0])).forEach(function (element) {
        var source = safeCardMediaSource(element.getAttribute(image[1]), 'image', true);
        if (source) element.setAttribute(image[1], source);
        else element.removeAttribute(image[1]);
      });
    });
    Array.from(fragment.querySelectorAll('track[src]')).forEach(function (track) {
      if (!richDisplayUrl(track.getAttribute('src'))) track.removeAttribute('src');
    });
    Array.from(fragment.querySelectorAll('source[srcset]')).forEach(function (source) {
      var remote = source
        .getAttribute('srcset')
        .split(/,\s+/)
        .every(function (candidate) {
          return remoteImageUrl(candidate.trim().split(/\s+/)[0]);
        });
      if (!remote) source.removeAttribute('srcset');
    });
  }
  function namespaceFragment(fragment, place) {
    var styleNodes = Array.from(fragment.querySelectorAll('style')),
      plan = cssScopePlan(
        styleNodes
          .map(function (node) {
            return node.textContent || '';
          })
          .join('\n'),
        place
      ),
      namespace = plan.namespace,
      scope = 'yeyu-rich-scope-' + namespace;
    Array.from(fragment.querySelectorAll('*')).forEach(function (element) {
      if (element.tagName === 'STYLE') return;
      var classes = String(element.getAttribute('class') || '')
        .split(/\s+/)
        .filter(Boolean);
      if (classes.length) {
        element.setAttribute(
          'class',
          classes
            .map(function (name) {
              return scopedClassName(namespace, name);
            })
            .join(' ')
        );
      }
      var id = element.getAttribute('id');
      if (id) element.setAttribute('id', place + id);
    });
    var rewritten = rewriteCss(plan, scope, place);
    styleNodes.forEach(function (node) {
      node.remove();
    });
    if (rewritten.css) {
      var style = document.createElement('style');
      style.setAttribute('data-yeyu-rich-style', '');
      style.textContent = rewritten.css;
      fragment.insertBefore(style, fragment.firstChild);
    }
    Array.from(fragment.querySelectorAll('[style]')).forEach(function (element) {
      var value = escapeCssHtmlBoundary(declarationText(element.style, rewritten.names, true));
      if (value) element.setAttribute('style', value);
      else element.removeAttribute('style');
    });
    guardReferences(fragment, place);
    Array.from(fragment.querySelectorAll('img')).forEach(function (image) {
      image.removeAttribute('srcset');
      var src = safeCardMediaSource(image.getAttribute('src'), 'image', true);
      if (!src) {
        image.replaceWith(missingImage(image.alt));
        return;
      }
      image.src = src;
      image.setAttribute('data-yeyu-src', src);
      image.loading = 'eager';
      image.decoding = 'async';
      image.classList.add('yeyu-card-media', 'yeyu-card-image');
      bindMedia(image);
    });
    Array.from(fragment.querySelectorAll('audio,video')).forEach(function (media) {
      var kind = media.tagName === 'AUDIO' ? 'audio' : 'video',
        valid = safeCardMediaSource(media.getAttribute('src'), kind, true);
      if (valid) media.src = valid;
      else media.removeAttribute('src');
      Array.from(media.querySelectorAll('source')).forEach(function (sourceNode) {
        var sourceValue = safeCardMediaSource(sourceNode.getAttribute('src'), kind, true);
        if (sourceValue) sourceNode.src = sourceValue;
        else sourceNode.remove();
      });
      if (!media.getAttribute('src') && !media.querySelector('source')) {
        media.replaceWith(missingMedia(kind === 'audio' ? '音频链接不可用' : '视频链接不可用'));
        return;
      }
      if (kind === 'audio') media.controls = true;
      media.preload = 'metadata';
      media.classList.add('yeyu-card-media', kind === 'audio' ? 'yeyu-card-audio' : 'yeyu-card-video');
    });
    return {
      scopeClass: scope,
      passageRules: rewritten.passageRules,
      hasMarkup: Array.from(fragment.childNodes).some(function (node) {
        return node.nodeType === 1;
      }),
      fragment: fragment,
    };
  }
  // `place` names where the markup is shown when that is not the chat.
  function prepare(value, place) {
    var source = String(value || ''),
      fragment = DOMPurify.sanitize(source, {
        RETURN_DOM_FRAGMENT: true,
        FORCE_BODY: true,
        USE_PROFILES: { html: true },
        ADD_TAGS: ['style'],
        ADD_ATTR: ['style'],
        // Every attribute is held to this, so what is no address at all passes too: colours, sizes, types. Relative
        // addresses pass with them, and namespaceFragment checks those that load or lead somewhere.
        ALLOWED_URI_REGEXP:
          /^(?:(?:https?|blob):|data:(?:image|audio|video)\/|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
        // `content`, an element without a meaning of its own, is only the wrapper presets put around a reply. Its text
        // is the message's, like that of any other tag the browser does not know.
        FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'template', 'base', 'meta', 'link', 'content'],
        ADD_FORBID_CONTENTS: ['script', 'iframe', 'object', 'embed', 'template'],
        FORBID_ATTR: ['srcdoc', 'action'],
      });
    // A wrapper that is dropped leaves its text in pieces.
    fragment.normalize();
    var result = namespaceFragment(fragment, placePrefix(place));
    result.text = result.hasMarkup ? '' : String(fragment.textContent || '');
    return result;
  }
  function clearMedia(media) {
    var timer = mediaTimers.get(media);
    if (timer) clearTimeout(timer);
    mediaTimers.delete(media);
  }
  function richImageSource(media) {
    for (var raw of [media.getAttribute('data-yeyu-src'), media.getAttribute('src')]) {
      var remote = remoteImageUrl(String(raw || '').replace(/\s+/g, ''));
      if (remote) return remote;
    }
    return '';
  }
  // `image` is the one that failed; another try shows it with the size and style it had.
  function failedImagePlaceholder(src, alt, image) {
    var url = remoteImageUrl(src);
    if (!url) return missingImage(alt);
    var node = document.createElement('span'),
      text = document.createElement('span'),
      button = document.createElement('button');
    node.className = 'yeyu-card-media-missing card-inline-image-retry';
    node.setAttribute('data-yeyu-src', url);
    if (alt) node.setAttribute('data-yeyu-alt', alt);
    text.textContent = (alt ? '“' + alt + '”' : '') + '图片加载失败，请检查网络或原链接：' + url;
    button.type = 'button';
    button.className = 'btn sm yeyu-remote-image-retry';
    button.textContent = '重新加载';
    node.appendChild(text);
    node.appendChild(button);
    failedImages.set(node, image);
    return node;
  }
  function retryRemoteRichImage(node) {
    if (!node || !node.isConnected) return;
    var src = remoteImageUrl(node.getAttribute('data-yeyu-src') || '') || richImageSource(node),
      alt = node.getAttribute('data-yeyu-alt') || '',
      requestSrc = src;
    if (!src) {
      node.replaceWith(missingImage(alt));
      return;
    }
    try {
      var retryUrl = new URL(src);
      retryUrl.searchParams.set('_yeyu_retry', Date.now().toString(36));
      requestSrc = retryUrl.href;
    } catch {
      // Not an absolute URL: retry with the original source.
    }
    var hold = document.createElement('span'),
      failed = failedImages.get(node),
      img = failed ? failed.cloneNode(false) : document.createElement('img'),
      attempt = {};
    hold.className = 'card-inline-image-loading';
    hold.textContent = '[图片加载中]';
    node.replaceWith(hold);
    if (!failed) img.className = 'card-inline-image yeyu-card-media yeyu-card-image';
    img.alt = alt || '图片';
    img.setAttribute('data-yeyu-src', src);
    remoteImageAttempts.set(hold, attempt);
    function live() {
      return hold.isConnected && remoteImageAttempts.get(hold) === attempt;
    }
    function ok() {
      if (live() && img.complete && img.naturalWidth > 0) hold.replaceWith(img);
    }
    function bad() {
      if (live()) hold.replaceWith(failedImagePlaceholder(src, alt, img));
    }
    img.addEventListener('load', ok);
    img.addEventListener('error', bad);
    img.src = requestSrc;
    if (img.complete) {
      if (img.naturalWidth > 0) ok();
      else bad();
    }
  }
  function failMedia(media) {
    if (!media || !media.parentNode) return;
    clearMedia(media);
    var remote = media.tagName === 'IMG' ? richImageSource(media) : '';
    if (remote) {
      media.replaceWith(failedImagePlaceholder(remote, media.getAttribute('alt') || '', media));
      return;
    }
    var kind = media.tagName === 'AUDIO' ? '音频' : media.tagName === 'VIDEO' ? '视频' : '图片';
    media.replaceWith(missingMedia(kind + '加载失败，请检查网络或原链接'));
  }
  function bindMedia(media) {
    if (!media || mediaWatched.has(media)) return false;
    mediaWatched.add(media);
    media.addEventListener(
      media.tagName === 'IMG' ? 'load' : 'loadedmetadata',
      function () {
        clearMedia(media);
      },
      { once: true }
    );
    media.addEventListener(
      'error',
      function () {
        failMedia(media);
      },
      { once: true }
    );
    return true;
  }
  function watchMedia(root) {
    if (!root || !root.querySelectorAll) return;
    var rows = Array.from(root.querySelectorAll('.yeyu-card-media'));
    if (root.nodeType === 1 && root.matches('.yeyu-card-media')) rows.unshift(root);
    rows.forEach(function (media) {
      if (media.tagName === 'IMG' && media.complete) {
        if (media.naturalWidth > 0) clearMedia(media);
        else failMedia(media);
        return;
      }
      if ((media.tagName === 'AUDIO' || media.tagName === 'VIDEO') && media.readyState >= 1) {
        clearMedia(media);
        return;
      }
      bindMedia(media);
      if (media.tagName === 'IMG' || mediaTimers.has(media)) return;
      mediaTimers.set(
        media,
        setTimeout(function () {
          if (media.isConnected) failMedia(media);
        }, MEDIA_TIMEOUT_MS)
      );
    });
  }
  // Rich content keeps its own <style>, so its markup stays self-contained wherever it is shown. In the
  // page one enabled sheet per distinct stylesheet is enough: a copy lives in <head> while any message
  // still carries that text, and the copies inside messages are disabled.
  var RICH_STYLE = 'style[data-yeyu-rich-style]',
    sharedStyleNodes = new Map();
  function holdsRichStyle(node) {
    return !!node && node.nodeType === 1 && (node.matches(RICH_STYLE) || !!node.querySelector(RICH_STYLE));
  }
  function syncSharedStyles() {
    if (!document.head) return;
    var used = new Set();
    Array.prototype.forEach.call(document.querySelectorAll(RICH_STYLE), function (node) {
      var text = node.textContent || '',
        shared = sharedStyleNodes.get(text);
      if (!shared) {
        shared = document.createElement('style');
        shared.setAttribute('data-yeyu-rich-shared-style', '');
        shared.textContent = text;
        document.head.appendChild(shared);
        sharedStyleNodes.set(text, shared);
      }
      used.add(text);
      if (node.sheet && !node.sheet.disabled) node.sheet.disabled = true;
    });
    sharedStyleNodes.forEach(function (node, text) {
      if (used.has(text)) return;
      node.remove();
      sharedStyleNodes.delete(text);
    });
  }
  document.addEventListener(
    'submit',
    function (event) {
      var form = event.target;
      if (form && form.closest && form.closest('.yeyu-rich-content')) event.preventDefault();
    },
    true
  );
  document.addEventListener(
    'error',
    function (event) {
      var media = event.target;
      if (media && media.classList && media.classList.contains('yeyu-card-media')) failMedia(media);
    },
    true
  );
  document.addEventListener('click', function (e) {
    var button = e.target && e.target.closest && e.target.closest('button.yeyu-remote-image-retry');
    if (!button) return;
    e.preventDefault();
    e.stopPropagation();
    retryRemoteRichImage(button.closest('.yeyu-card-media-missing'));
  });
  new MutationObserver(function (records) {
    var stylesChanged = false;
    records.forEach(function (record) {
      Array.from(record.addedNodes).forEach(function (node) {
        watchMedia(node);
        stylesChanged = stylesChanged || holdsRichStyle(node);
      });
      stylesChanged =
        stylesChanged ||
        (record.target.nodeName === 'STYLE' && holdsRichStyle(record.target)) ||
        Array.prototype.some.call(record.removedNodes, holdsRichStyle);
    });
    if (stylesChanged) syncSharedStyles();
  }).observe(document.documentElement, { childList: true, subtree: true });
  watchMedia(document.documentElement);
  return {
    prepare: prepare,
    mapReference: mapReference,
    missingImage: missingImage,
    missingMediaStyle: missingMediaStyle,
  };
})();
// `_words_` as italics, by SillyTavern's rule (showdown-underscore.js): read on the finished markup, within one line and
// across the inline elements in it, not in code or styles, and not inside an English word. `open` also slants what
// follows an underscore whose partner has yet to arrive.
var UNDERSCORE_EMPHASIS = /\b(?<![_\\])_(?!_)(.+?)(?<![_\\])_(?!_)\b/g,
  UNDERSCORE_EMPHASIS_OPEN = /\b(?<![_\\])_(?![_\s])[^_]+$/,
  UNDERSCORE_OPAQUE_TAGS = /^(?:CODE|KBD|PRE|SAMP|SCRIPT|STYLE|TEXTAREA)$/;
function underscoreEmphasisHtml(html, open) {
  if (html.indexOf('_') < 0) return html;
  var tokens = html.split(/(<!--[\s\S]*?-->|<\/?[a-z](?:"[^"]*"|'[^']*'|[^'">])*>)/i),
    opaque = '',
    line = [];
  function endLine(last) {
    var text = line.map(function (index) { return tokens[index]; }).join('\0'),
      ranges = text.indexOf('_') < 0 ? [] : Array.from(text.matchAll(UNDERSCORE_EMPHASIS), function (match) {
        return [match.index, match.index + match[0].length - 1];
      }),
      after = ranges.length ? ranges[ranges.length - 1][1] + 1 : 0,
      tail = open && last && UNDERSCORE_EMPHASIS_OPEN.exec(text.slice(after)),
      from = 0;
    if (tail) ranges.push([after + tail.index, text.length]);
    // A match that spans elements is written as one <em> inside each of them.
    if (ranges.length)
      line.forEach(function (index) {
        var part = tokens[index],
          at = 0,
          out = '';
        ranges.forEach(function (range) {
          var start = Math.max(range[0] - from, 0),
            end = Math.min(range[1] - from, part.length);
          if (range[0] - from >= part.length || range[1] < from) return;
          var body = part.slice(range[0] >= from ? start + 1 : 0, end);
          out += part.slice(at, start) + (body && '<em class="tone-slant">' + body + '</em>');
          at = range[1] - from < part.length ? end + 1 : part.length;
        });
        tokens[index] = out + part.slice(at);
        from += part.length + 1;
      });
    line = [];
  }
  for (var i = 0; i < tokens.length; i++) {
    if (i % 2) {
      var tag = /^<\/?([a-z][\w:-]*)/i.exec(tokens[i]),
        name = tag ? tag[1].toUpperCase() : '';
      if (opaque) opaque = tokens[i][1] === '/' && name === opaque ? '' : opaque;
      else if (UNDERSCORE_OPAQUE_TAGS.test(name) && tokens[i][1] !== '/') opaque = name;
      if (MARKDOWN_LINE_BREAKING_TAGS.test(name)) endLine();
    } else if (!opaque && tokens[i]) {
      var rows = tokens[i].split(/(\r?\n)/);
      if (rows.length > 1) {
        // Splitting the token keeps the tags at odd places: each line break becomes one of them.
        tokens.splice.apply(tokens, [i, 1].concat(rows));
        line.push(i);
        endLine();
      } else line.push(i);
    }
  }
  endLine(true);
  return tokens.join('');
}
// Every redraw renders the same message texts again. Sanitising, CSS scoping and semantic markup
// depend only on the text (slot markers included), the role and the two flags in the key, so their
// result is kept; image, frontend and thinking slots are still filled on every call.
var _markdownBodyCache = new Map(),
  _markdownBodyCacheChars = 0,
  MARKDOWN_BODY_CACHE_CHARS = 8 * 1024 * 1024;
function markdownBodyHtml(text, options) {
  var role = options.role || 'assistant',
    safeMarkup = options.safeMarkup !== false,
    // options.inline: the text sits inside an inline run (a semantic container), so no block syntax applies.
    inline = options.inline === true,
    key =
      role +
      '\u0000' +
      (options.closeOpenMarkers ? '1' : '0') +
      (safeMarkup ? '1' : '0') +
      (inline ? '1' : '0') +
      (options.place || '') +
      '\u0000' +
      text,
    cached = _markdownBodyCache.get(key);
  if (cached != null) {
    _markdownBodyCache.delete(key);
    _markdownBodyCache.set(key, cached);
    return cached;
  }
  var prepared = safeMarkup ? RichDisplay.prepare(text, options.place) : null,
    source = prepared ? prepared.text : text,
    writer = createPassageWriter(safeMarkup),
    html;
  if (prepared && prepared.hasMarkup) {
    // The card's rules are read against the message as it will stand on the page.
    var root = document.createElement('div');
    root.className = 'yeyu-rich-content ' + prepared.scopeClass;
    root.appendChild(prepared.fragment);
    root.childNodes.forEach(function (node) {
      if (node.nodeType === 1) writeCardElement(writer, node, prepared.passageRules);
      else if (node.nodeType === 3)
        writeSemanticBlocks(writer, node.data, role, options.closeOpenMarkers, {
          leadInline: inline || markdownSharesLine(node.previousSibling),
          trailInline: inline || markdownSharesLine(node.nextSibling),
        });
    });
    html = '<div class="' + root.className + '">' + writer.html() + '</div>';
  } else if (inline) html = markdownInlineHtml(source, role, options.closeOpenMarkers);
  else {
    writeSemanticBlocks(writer, source, role, options.closeOpenMarkers);
    html = writer.html();
  }
  html = underscoreEmphasisHtml(html, options.closeOpenMarkers);
  // A streaming prefix never comes back, so keeping it would only push finished messages out.
  var size = key.length + html.length;
  if (options.closeOpenMarkers || size > MARKDOWN_BODY_CACHE_CHARS / 8) return html;
  _markdownBodyCache.set(key, html);
  _markdownBodyCacheChars += size;
  while (_markdownBodyCacheChars > MARKDOWN_BODY_CACHE_CHARS) {
    var oldest = _markdownBodyCache.keys().next().value;
    _markdownBodyCacheChars -= oldest.length + _markdownBodyCache.get(oldest).length;
    _markdownBodyCache.delete(oldest);
  }
  return html;
}
// options.place: where card markup is shown when that is not the chat, so its ids and groups stay out of the messages.
function md(text, options) {
  options = options || {};
  if (!text) return '';
  // Executable card frontends leave the sanitiser path here and come back as sandbox placeholders.
  // Without options.frontendOwner nothing is extracted, so every other md() caller is unchanged.
  var frontendFrames = [];
  if (options.frontendOwner) {
    var extracted = cardFrontendExtract(text, options);
    text = extracted.text;
    frontendFrames = extracted.frames;
  }
  var imageSlots = [];
  if (options.preserveImages) {
    var refs = window.YeyuPure.extractImageRefs(text);
    for (var ri = refs.length - 1; ri >= 0; ri--) {
      var ref = refs[ri],
        marker = '\uE000IMG' + ri + '\uE001';
      imageSlots[ri] = ref;
      text = text.slice(0, ref.start) + marker + text.slice(ref.end);
    }
  }
  var thinkSlots = [],
    thinkPattern = reasoningDisplayPattern();
  if (thinkPattern) {
    text = String(text).replace(thinkPattern, function (_, body) {
      if (!D.settings.showThinking) return '';
      var marker = '\uE200THINK' + thinkSlots.length + '\uE201';
      thinkSlots.push(body);
      return marker;
    });
  }
  var h = markdownBodyHtml(text, options);
  thinkSlots.forEach(function (body, i) {
    var marker = '\uE200THINK' + i + '\uE201',
      think = '<div class="think-block">' + esc(body).replace(/\r\n?|\n/g, '<br>') + '</div>';
    h = h.split(marker).join(think);
  });
  if (imageSlots.length)
    h = h.replace(/\uE000IMG(\d+)\uE001/g, function (_, i) {
      return imageSlots[Number(i)] ? cardImageHtml(imageSlots[Number(i)], options) : _;
    });
  if (frontendFrames.length)
    h = h.replace(/\uE100FRONT(\d+)\uE101/g, function (_, i) {
      return frontendFrames[Number(i)] ? cardFrontendPlaceholderHtml(frontendFrames[Number(i)]) : _;
    });
  return h;
}
