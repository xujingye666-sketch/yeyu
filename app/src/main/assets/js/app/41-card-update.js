// ===== Updating a character with a newer copy of its card =====
// The import preview offers to update the character of the same name instead of adding another one. The character keeps
// its id, and with it its conversations, bindings and voice; the card's own content is the new card's. What the user
// did to the character locally is carried over here, for that and for a card script's importRawCharacter; the books are
// paired by commitPreparedCharacterCards. The card an update replaces goes to the recycle bin.
var CARD_UPDATE_LOCAL_FIELDS = ['favorite', 'fav', 'scriptsEnabled', 'regexEnabled', 'selectedBackground', 'risuModules'];
var CARD_UPDATE_LOCAL_YEYU_KEYS = ['componentImportMode', 'expressions', 'risuLorebookState'];
// A stored image the new card does not supply stays, with the import notes describing where it came from.
var CARD_UPDATE_MEDIA_META = {
  avatar_image: ['sourceAvatar', 'avatarUserReplaced'],
  background_image: [
    'sourceBackground',
    'sourceBackgroundStatus',
    'backgroundExplicit',
    'backgroundUserReplaced',
    'derivedBackgroundDisabled',
    'backgroundPresentation',
    'backgroundPresentationVersion',
  ],
};
// Stored assets are named by id (by name for older id-less rows), as background references resolve them.
function cardUpdateAssetId(asset) {
  return String((asset && (asset.id || asset.name)) || '');
}
// The replaced character's assets that local state still points at: its expression bindings, and every
// background selection or session lock naming this character. So are the pictures the user added to its gallery (kind
// 'image'). These are user uploads the new card cannot supply, so they stay with the character unless the new card
// brings an asset of the same id. The carried row keeps its media key, which keeps its stored bytes referenced.
function characterAssetsInUse(original, card) {
  var referenced = new Set(),
    provided = new Set((Array.isArray(card.media_assets) ? card.media_assets : []).map(cardUpdateAssetId)),
    expressions = objectRecord(objectRecord(original.extensions) && original.extensions.yeyu),
    reference = function (ref) {
      if (ref && ref.charId === original.id && ref.assetId) referenced.add(String(ref.assetId));
    };
  expressions = expressions && objectRecord(expressions.expressions);
  (expressions && Array.isArray(expressions.bindings) ? expressions.bindings : []).forEach(function (row) {
    if (row && row.assetId) referenced.add(String(row.assetId).trim());
  });
  (D.characters || []).forEach(function (row) {
    reference(row && row.selectedBackground);
  });
  Object.values(D.chats || {}).forEach(function (box) {
    ((box && box.sessions) || []).forEach(function (session) {
      reference(session && session.lockedBackground);
    });
  });
  return (Array.isArray(original.media_assets) ? original.media_assets : []).filter(function (asset) {
    var id = cardUpdateAssetId(asset);
    return id && (referenced.has(id) || asset.kind === 'image') && !provided.has(id);
  });
}
// Whether the user gave the character this picture, or took it away, whatever its card brings. A character made in the
// app has none but the user's.
function characterPictureByUser(char, field) {
  var meta = char.importMeta;
  if (!meta) return characterImageFieldExists(char, field);
  return field === 'avatar_image'
    ? !!meta.avatarUserReplaced
    : !!(meta.backgroundUserReplaced || meta.derivedBackgroundDisabled);
}
function carryCharacterPicture(original, card, field) {
  card[field] = original[field] || '';
  ['_media', '_mediaHash'].forEach(function (key) {
    card[key] = Object.assign({}, card[key] || {});
    if (original[key] && original[key][field]) card[key][field] = cloneData(original[key][field]);
    else delete card[key][field];
  });
  copyStoredMediaBlobs(original, card, field === 'avatar_image', field === 'background_image');
  var meta = original.importMeta || {};
  card.importMeta = card.importMeta || {};
  if (!original.importMeta)
    Object.assign(
      card.importMeta,
      field === 'avatar_image'
        ? { avatarUserReplaced: true }
        : { backgroundUserReplaced: true, backgroundExplicit: true, sourceBackgroundStatus: 'user-replaced' }
    );
  CARD_UPDATE_MEDIA_META[field].forEach(function (key) {
    if (hostWriteOwn(meta, key)) card.importMeta[key] = cloneData(meta[key]);
  });
}
// Variables that scripts keep in the character itself: what they changed since the card came in stays, over the values
// the new card starts with.
function carryCharacterVariables(original, card) {
  function variables(extensions, create) {
    return hostWriteContainerVariables(hostWriteExtensionContainer(extensions, create), create);
  }
  var raw = objectRecord(original.importMeta && original.importMeta.rawCard),
    root = raw ? objectRecord(raw.data) || raw : null,
    before = variables(root && root.extensions, false) || {},
    now = variables(original.extensions, false) || {},
    changed = Object.keys(now).filter(function (key) {
      return JSON.stringify(now[key]) !== JSON.stringify(before[key]);
    });
  if (!changed.length) return;
  // The new card's own copy of them is part of its raw card.
  card.extensions = cloneData(objectRecord(card.extensions) || {});
  var next = variables(card.extensions, true);
  changed.forEach(function (key) {
    next[key] = cloneData(now[key]);
  });
}
// A creator note the new card did not change is not shown again once seen, and keeps its translation unless the new
// card brings its own.
function carryCreatorNotes(original, card) {
  if (String(original.creator_notes || '') !== String(card.creator_notes || '')) return;
  if (original.creatorNotesShownAt) card.creatorNotesShownAt = original.creatorNotesShownAt;
  if (original.creator_notes_zh && !card.creator_notes_zh) card.creator_notes_zh = original.creator_notes_zh;
}
// `byUser` is an update from the import preview. It keeps the pictures the user replaced even when the new card has its
// own, and takes the script choice made in the preview (`modeChosen`).
function carryCharacterState(original, card, byUser) {
  var modeChosen =
      byUser && (byUser.modeChosen || savedComponentMode(card) !== (savedComponentMode(original) || 'full')),
    skipped = modeChosen ? ['scriptsEnabled', 'regexEnabled', 'componentImportMode'] : [],
    sameName = original.name === card.name;
  CARD_UPDATE_LOCAL_FIELDS.forEach(function (key) {
    if (hostWriteOwn(original, key) && !skipped.includes(key)) card[key] = cloneData(original[key]);
  });
  if (original.localizedName && !card.localizedName && (sameName || !byUser))
    card.localizedName = original.localizedName;
  // The conversations so far call the character by its old name.
  if (byUser)
    card.nameAliases = window.YeyuPure.uniqueTextList(
      (card.nameAliases || []).concat(
        sameName ? [] : [original.name, original.localizedName],
        original.nameAliases || []
      ),
      40
    );
  carryCreatorNotes(original, card);
  var yeyu = objectRecord(objectRecord(original.extensions) && original.extensions.yeyu),
    carried = {};
  CARD_UPDATE_LOCAL_YEYU_KEYS.forEach(function (key) {
    if (yeyu && hostWriteOwn(yeyu, key) && !skipped.includes(key)) carried[key] = cloneData(yeyu[key]);
  });
  if (Object.keys(carried).length) {
    var extensions = objectRecord(card.extensions) || {};
    card.extensions = Object.assign({}, extensions, {
      yeyu: Object.assign({}, objectRecord(extensions.yeyu) || {}, carried),
    });
  }
  if (byUser) carryCharacterVariables(original, card);
  var assets = characterAssetsInUse(original, card);
  if (assets.length) card.media_assets = (Array.isArray(card.media_assets) ? card.media_assets : []).concat(assets);
  Object.keys(CARD_UPDATE_MEDIA_META).forEach(function (field) {
    var given = !card[field] && characterImageFieldExists(original, field);
    if (given || (byUser && characterPictureByUser(original, field))) carryCharacterPicture(original, card, field);
  });
}

// ----- Which character a waiting card updates -----
// card -> character id, or '' for a new character. Settled when the preview is drawn, so that what the reader has seen is
// what happens.
var _pendingUpdateTargets = new WeakMap();
function cardNameKey(name) {
  return String(name || '')
    .normalize('NFKC')
    .trim()
    .toLowerCase();
}
// The characters this card is a copy of by name: the name they go by now, or else the one in the card they came from.
// A Risu card and a SillyTavern card of one name are different cards.
function sameNameCharacters(card) {
  var names = [card.name, card.localizedName].map(cardNameKey).filter(Boolean),
    rows = D.characters.filter(function (char) {
      return isRisuCharacter(char) === isRisuCharacter(card);
    }),
    current = rows.filter(function (char) {
      return names.includes(cardNameKey(char.name)) || names.includes(cardNameKey(char.localizedName));
    });
  if (current.length) return current;
  return rows.filter(function (char) {
    var raw = objectRecord(char.importMeta && char.importMeta.rawCard) || {};
    return names.includes(cardNameKey((objectRecord(raw.data) || raw).name));
  });
}
function characterById(id) {
  return (
    D.characters.find(function (char) {
      return char.id === id;
    }) || null
  );
}
// Several characters of the same name are left for the user to tell apart, and of several waiting cards only the first
// takes a character on its own.
function settlePendingUpdateTargets() {
  var taken = new Set(pending.map(pendingUpdateTarget));
  pending.forEach(function (card) {
    if (_pendingUpdateTargets.has(card)) return;
    var matches = sameNameCharacters(card),
      target = matches.length === 1 && !taken.has(matches[0]) ? matches[0] : null;
    if (target) taken.add(target);
    _pendingUpdateTargets.set(card, target ? target.id : '');
  });
}
// The character the card updates, or null for a new one.
function pendingUpdateTarget(card) {
  return characterById(_pendingUpdateTargets.get(card));
}
// Whether a card was to update a character that is no longer there. It is a new one from here on.
function pendingUpdateTargetGone(cards) {
  var gone = cards.filter(function (card) {
    return _pendingUpdateTargets.get(card) && !pendingUpdateTarget(card);
  });
  gone.forEach(function (card) {
    _pendingUpdateTargets.set(card, '');
  });
  return gone.length > 0;
}
async function choosePendingUpdateTarget(index) {
  var card = pending[Number(index)];
  if (!card) return;
  var target = pendingUpdateTarget(card),
    char = await chooseCharacter('更新哪个角色？', '更新已有角色', target && target.id, sameNameCharacters(card));
  if (char && pending.includes(card)) _pendingUpdateTargets.set(card, char.id);
  syncImportPreviewChoices();
}
function setPendingUpdate(index, value) {
  var card = pending[Number(index)];
  if (!card) return;
  if (value === 'new') _pendingUpdateTargets.set(card, '');
  else {
    var matches = sameNameCharacters(card);
    if (matches.length !== 1) return choosePendingUpdateTarget(index);
    _pendingUpdateTargets.set(card, matches[0].id);
  }
  syncImportPreviewChoices();
}
function cardUpdateChoiceHtml(card, index) {
  if (!D.characters.length) return '';
  var target = pendingUpdateTarget(card),
    matches = sameNameCharacters(card).length,
    group = {
      name: 'update-mode',
      index: index,
      mode: target ? 'update' : 'new',
      handler: 'setPendingUpdate',
    };
  return (
    '<div class="import-choice-group import-update-choice"><h4><span>导入为</span>' +
    (target && D.characters.length > 1
      ? '<button type="button" class="btn text sm accent" onclick="choosePendingUpdateTarget(this.closest(\'.import-mode-card\').dataset.importIndex)">换一个角色</button>'
      : '') +
    '</h4><div class="import-mode-options">' +
    importModeOptionHtml(
      group,
      'update',
      target ? '更新「' + esc(characterTellingName(target)) + '」' : '更新已有角色',
      target
        ? '聊天、记忆、绑定，你换过的头像和背景、自己加的世界书条目都留着；设定、脚本和随卡世界书换成新卡的，手改过的设定也会换掉。旧卡进回收站'
        : matches > 1
          ? '有 ' + matches + ' 个同名角色，选一个来更新'
          : '聊天留在原来的角色里，换上这张卡'
    ) +
    importModeOptionHtml(
      group,
      'new',
      '另存为新角色',
      target ? '「' + esc(canonicalCharacterName(target)) + '」不变' : ''
    ) +
    '</div></div>'
  );
}
