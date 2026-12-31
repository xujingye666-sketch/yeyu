// ===== JS-Slash-Runner host write contract =====
// This module owns the shared persistence and lifecycle boundary for stage-3 helper APIs.
function hostWriteOwn(value, key) {
  return !!value && Object.prototype.hasOwnProperty.call(value, key);
}
function hostWriteSafeKey(key) {
  return key !== '__proto__' && key !== 'prototype' && key !== 'constructor';
}
function hostWriteStringHash(value) {
  var text = String(value),
    h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (var i = 0; i < text.length; i++) {
    var code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
// The record at path below root, or null; `create` first replaces every missing or non-record step with {}.
function hostWriteRecordAt(root, path, create) {
  var node = root;
  path.forEach(function (key) {
    if (create && !objectRecord(node[key])) node[key] = {};
    node = node && node[key];
  });
  return objectRecord(node);
}
function hostWriteArrayAt(owner, key, create) {
  if (create && !Array.isArray(owner[key])) owner[key] = [];
  return Array.isArray(owner[key]) ? owner[key] : [];
}
function hostWriteMessageRole(value, fallback) {
  return ['system', 'user', 'assistant'].includes(String(value)) ? String(value) : fallback;
}
function hostWriteCharacter(value, current) {
  if (!D || !Array.isArray(D.characters)) return null;
  if (value == null || value === '' || value === 'current') return current || null;
  var wanted = String(value);
  return (
    D.characters.find(function (row) {
      return (
        row &&
        (String(row.id || '') === wanted ||
          String(row.id || '') + '.png' === wanted ||
          String(row.name || '') === wanted ||
          String(canonicalCharacterName(row)) === wanted)
      );
    }) || null
  );
}
function hostWriteExtensionContainer(extensions, create) {
  var ext = objectRecord(extensions);
  if (!ext) return null;
  var helper = ext.tavern_helper;
  if (objectRecord(helper)) return { kind: 'object', owner: helper };
  if (Array.isArray(helper)) {
    var pairs = helper,
      variables = pairs.find(function (row) {
        return Array.isArray(row) && row[0] === 'variables';
      }),
      scripts = pairs.find(function (row) {
        return Array.isArray(row) && row[0] === 'scripts';
      });
    return { kind: 'pairs', owner: pairs, variables: variables, scripts: scripts };
  }
  if (!create) return null;
  ext.tavern_helper = { scripts: [], variables: {} };
  return { kind: 'object', owner: ext.tavern_helper };
}
function hostWriteContainerVariables(container, create) {
  if (!container) return null;
  if (container.kind === 'object') {
    if (create && !objectRecord(container.owner.variables)) container.owner.variables = {};
    return objectRecord(container.owner.variables);
  }
  if (!container.variables && create) {
    container.variables = ['variables', {}];
    container.owner.push(container.variables);
  }
  if (container.variables && create && !objectRecord(container.variables[1])) container.variables[1] = {};
  return container.variables && objectRecord(container.variables[1]);
}
function hostWritePresetExtensions(name, create) {
  var wanted = String(name || 'in_use'),
    row = wanted === 'in_use' ? null : presetNamedRow(wanted),
    raw =
      wanted === 'in_use'
        ? objectRecord(create ? completionPresetHostWritableRaw(wanted) : activeCompletionPresetRaw())
        : row && objectRecord(row.preset);
  return raw ? hostWriteRecordAt(raw, ['extensions'], create) : null;
}

// Message variables are an official view of the active MVU candidate. Arbitrary helper keys live
// on that candidate too, so stat_data and helper data never diverge into parallel message stores.
function hostWriteMessageCandidates(message, char, create) {
  if (!message) return [];
  var choices = mvuCandidateTexts(message),
    envelope = objectRecord(message.yeyuMvu);
  if (!envelope && create) {
    envelope = {
      version: MVU_STATE_VERSION,
      schemaSignature: mvuSchemaScriptSignature(char),
      activeIndex: choices.active,
      candidates: [],
    };
    message.yeyuMvu = envelope;
  }
  if (!envelope) return [];
  if (!Array.isArray(envelope.candidates)) {
    if (!create) return [];
    envelope.candidates = [];
  }
  if (create)
    for (var index = envelope.candidates.length; index < choices.texts.length; index++)
      envelope.candidates.push({ sourceHash: mvuHash(choices.texts[index]), state: {}, error: '', updates: 0 });
  return envelope.candidates;
}
// Message data key -> MVU candidate field; the rest of the data lives in candidate.variables. The state is
// always a record; the others keep whatever the script wrote, as in ST.
var HOST_WRITE_MESSAGE_DATA_FIELDS = [
  ['stat_data', 'state'],
  ['schema', 'schema'],
  ['display_data', 'display'],
  ['delta_data', 'delta'],
];
function hostWriteMessageFieldKept(field, value) {
  return field === 'state' ? !!objectRecord(value) : value !== undefined;
}
// mvu_zod.js marks its records with this text in `schema`, and MVU only builds on records holding both
// stat_data and a schema. Versions 1.2.1 to 1.2.5 r3 dropped the text on saving. Every MVU record carries
// initialized_lorebooks, and `schemaOmitted` marks what a script has written without a schema since. A user
// message copied its state from an older record in those versions, so it stays incomplete and MVU goes on to
// the reply before it.
var HOST_WRITE_ZOD_SCHEMA = '没有用别管这个';
function hostWriteLostZodSchema(message, candidate, data) {
  return (
    message.role === 'assistant' &&
    candidate.schemaOmitted !== true &&
    hostWriteOwn(data, 'stat_data') &&
    !hostWriteOwn(data, 'schema') &&
    hostWriteOwn(data, 'initialized_lorebooks')
  );
}
function cardFrontendHostMessageData(message, swipeIndex, char) {
  return cloneData(hostWriteMessageDataView(message, swipeIndex, char));
}
// The same data without the copy: a fresh object whose values are still the stored ones.
function hostWriteMessageDataView(message, swipeIndex, char) {
  var candidates = hostWriteMessageCandidates(message, char, false),
    index =
      swipeIndex == null ? messageActiveSwipeIndex(message || {}) : Math.max(0, Math.floor(Number(swipeIndex) || 0)),
    candidate = objectRecord(candidates[index]);
  if (!candidate) return {};
  var data = Object.assign({}, objectRecord(candidate.variables));
  HOST_WRITE_MESSAGE_DATA_FIELDS.forEach(function ([key]) {
    delete data[key];
  });
  HOST_WRITE_MESSAGE_DATA_FIELDS.forEach(function ([key, field]) {
    if (hostWriteMessageFieldKept(field, candidate[field])) data[key] = candidate[field];
  });
  if (hostWriteLostZodSchema(message, candidate, data)) data.schema = HOST_WRITE_ZOD_SCHEMA;
  return data;
}
function hostWriteSetMessageData(message, swipeIndex, value, char) {
  var candidates = hostWriteMessageCandidates(message, char, true),
    index = Math.max(0, Math.floor(Number(swipeIndex) || 0));
  while (candidates.length <= index) candidates.push({ sourceHash: '', state: {}, error: '', updates: 0 });
  var candidate = objectRecord(candidates[index]) || {},
    previousState = candidate.state,
    source = objectRecord(value) || {},
    data = cloneData(source);
  candidates[index] = candidate;
  HOST_WRITE_MESSAGE_DATA_FIELDS.forEach(function ([key]) {
    delete data[key];
  });
  candidate.variables = data;
  HOST_WRITE_MESSAGE_DATA_FIELDS.forEach(function ([key, field]) {
    if (hostWriteMessageFieldKept(field, source[key])) candidate[field] = cloneData(source[key]);
    else delete candidate[field];
  });
  if (source.stat_data !== undefined && source.schema === undefined) candidate.schemaOmitted = true;
  else delete candidate.schemaOmitted;
  mvuSignGivenState(candidate, previousState, mvuCandidateTexts(message).texts[index]);
  return candidate;
}
// 夜欲图片（message.images / swipeImages）在脚本视图里只读投影进该候选的 extra.media，投影项带 yeyu_image_id；
// 写回 extra 时剔除这些项，所以原样写回或写 media: [] 都不会把投影存进 extra，也删不掉夜欲图片。
function hostWriteImageExtraView(message, swipeIndex, extra) {
  var entries = messageCandidateImages(message, swipeIndex);
  if (!entries.length) return extra;
  extra.media = (Array.isArray(extra.media) ? extra.media : []).concat(storedImageMediaView(entries));
  return extra;
}
// 卡片写回的 extra.media 剔除夜欲投影项后以剩下的为准：卡片删掉 ST 自己的媒体项即真的删掉，剩空数组就写空数组。
// 只有卡片写回的全是投影项、而原 extra 本来没有 media 时（原样写回投影视图），才不新增 media 键。
function hostWriteWithoutImageMedia(extra, previousExtra) {
  if (!extra || !Array.isArray(extra.media) || !extra.media.length) return extra;
  var media = extra.media.filter(function (item) {
    return !(objectRecord(item) && hostWriteOwn(item, 'yeyu_image_id'));
  });
  if (media.length || (previousExtra && Array.isArray(previousExtra.media))) extra.media = media;
  else delete extra.media;
  return extra;
}
function hostWriteMessageInfo(message, swipeIndex) {
  var rows = message && Array.isArray(message.tavernHelperSwipeInfo) ? message.tavernHelperSwipeInfo : [],
    index = Math.max(0, Math.floor(Number(swipeIndex) || 0));
  return functionToolExtraView(
    message || {},
    index,
    hostWriteImageExtraView(
      message,
      index,
      cloneData(
        objectRecord(rows[index]) ||
          (index === messageActiveSwipeIndex(message || {}) && objectRecord(message && message.extra)) ||
          {}
      )
    )
  );
}
function hostWriteMessageRow(char, message, index, includeSwipes) {
  var role = hostWriteMessageRole(message && message.role, 'assistant'),
    swipes =
      Array.isArray(message && message.swipes) && message.swipes.length
        ? message.swipes.map(String)
        : [String((message && message.content) || '')],
    active = messageActiveSwipeIndex(message || {}),
    name =
      String((message && message.name) || '') ||
      (role === 'user' ? displayName('user') : role === 'system' ? 'system' : canonicalCharacterName(char)),
    data = swipes.map(function (_, swipe) {
      return cardFrontendHostMessageData(message, swipe, char);
    }),
    info = swipes.map(function (_, swipe) {
      return hostWriteMessageInfo(message, swipe);
    }),
    row = { message_id: index, name: name, role: role, is_hidden: message && message.hidden === true };
  if (includeSwipes)
    return Object.assign(row, { swipe_id: active, swipes: swipes, swipes_data: data, swipes_info: info });
  return Object.assign(row, {
    message: active < swipes.length ? swipes[active] : String(message.content || ''),
    data: data[active] || {},
    extra: info[active] || {},
    swipe_id: active,
    swipes: swipes,
    swipes_data: data,
  });
}
function hostWriteNormalizeIndex(value, length, allowEnd) {
  if (value === 'end') return length;
  var number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return null;
  if (number < 0) number = length + number;
  return Math.max(0, Math.min(allowEnd ? length : length - 1, number));
}
function hostWriteMessageTargetIndex(value, length) {
  var number = Number(value);
  if (!Number.isInteger(number)) return null;
  if (number < 0) number = length + number;
  return number >= 0 && number < length ? number : null;
}
// Message numbers a script passes count over the messages it reads (sessionMessagesShown), so a new reply still being
// written is the last of them, and a new candidate being written stands in for its message. This is the one place that turns such a number into a place in session.msgs: null when
// it names no message, HOST_WRITE_PENDING_MESSAGE for the reply being written, which only the readers know what to do
// with. Everything else leaves that reply alone and never falls back to a saved message.
var HOST_WRITE_PENDING_MESSAGE = -1;
function hostWriteScriptMessageIndex(session, value, writing) {
  var index = hostWriteMessageTargetIndex(value, sessionMessagesShown(session).length);
  return index != null &&
    (messageShownPending(session, index) || (writing && messageSwipeHeld(session, session.msgs[index])))
    ? HOST_WRITE_PENDING_MESSAGE
    : index;
}
// The same for a place between messages; places after the saved ones all lie before the reply being written.
function hostWriteScriptMessagePlace(session, value) {
  var place = hostWriteNormalizeIndex(value, sessionMessagesShown(session).length, true);
  return place == null ? null : Math.min(place, hostWriteMessagePlaceEnd(session));
}
function hostWriteMessagePlaceEnd(session) {
  var held = session.msgs.findIndex(function (message) {
    return messageSwipeHeld(session, message);
  });
  return held < 0 ? session.msgs.length : held;
}
// A variable option with its message number resolved; null for the reply being written, which has no variables yet.
// One held over an asynchronous update names its message by seq, 0 for the reply being written.
function hostWriteScriptVariableOption(live, option, writing) {
  if (!objectRecord(option) || option.type !== 'message') return option;
  var session = cardFrontendRequireCurrent(live).session;
  if (hostWriteOwn(option, 'message_seq')) {
    var held = session.msgs.findIndex(function (message) {
      return Number(message.seq) === option.message_seq;
    });
    if (held < 0) return null;
    // An update begun on the candidate shown before stays with that one.
    var swipe = messageSwipeHeld(session, session.msgs[held]) && option.swipe_id == null ? _pendingSwipe.from : null;
    return Object.assign({}, option, { message_id: held }, swipe == null ? null : { swipe_id: swipe });
  }
  var latest = option.message_id == null || option.message_id === 'latest',
    place = latest ? hostWriteLatestVisibleMessageIndex(session.msgs) : option.message_id;
  if (latest && !messageSwipeHeld(session, session.msgs[place])) return option;
  var index = hostWriteScriptMessageIndex(session, place, writing);
  if (index === HOST_WRITE_PENDING_MESSAGE) return null;
  return index == null ? option : Object.assign({}, option, { message_id: index });
}
function hostWriteHeldVariableOption(live, option) {
  var resolved = hostWriteScriptVariableOption(live, option, true);
  if (resolved === null) return Object.assign({}, option, { message_seq: 0 });
  if (resolved === option) return option;
  var message = cardFrontendRequireCurrent(live).session.msgs[resolved.message_id];
  return Object.assign(resolved, { message_seq: Number(message.seq) });
}
// TavernHelper string_to_range: only `n` or `a-b` (optionally negative) name messages; anything else,
// including an empty string or a decimal, selects nothing.
function hostWriteMessageIndexes(range, length) {
  if (length <= 0) return [];
  var text = String(range == null ? '' : range),
    single = /^(-?\d+)$/.exec(text),
    match = single ? [text, single[1], single[1]] : /^(-?\d+)-(-?\d+)$/.exec(text),
    values = [];
  if (!match) return [];
  var from = hostWriteNormalizeIndex(match[1], length, false),
    to = hostWriteNormalizeIndex(match[2], length, false);
  if (from > to) [from, to] = [to, from];
  for (var at = from; at <= to; at++) values.push(at);
  return values;
}
function hostWriteGetChatMessages(char, session, args) {
  var option = objectRecord(args && args.option) || {},
    role = String(option.role || 'all'),
    hide = String(option.hide_state || 'all'),
    rows = sessionMessagesShown(session);
  if (!['all', 'system', 'assistant', 'user'].includes(role) || !['all', 'hidden', 'unhidden'].includes(hide))
    return [];
  var range = args && args.range,
    state = bindCharacterMacroSession(createCharacterMacroState(), session, { commit: false });
  state.messages = rows;
  range = replaceCharacterMacros(String(range == null ? '' : range), char, displayName('user'), state);
  return hostWriteMessageIndexes(range, rows.length)
    .map(function (index) {
      return hostWriteMessageRow(char, rows[index], index, option.include_swipes === true);
    })
    .filter(function (row) {
      return (role === 'all' || row.role === role) && (hide === 'all' || (hide === 'hidden') === row.is_hidden);
    });
}
function hostWriteMessageExtra(message, value) {
  var extra = hostWriteWithoutImageMedia(cloneData(objectRecord(value) || {}), message.extra);
  // The app's own records (71 functionToolExtraView), shown to scripts and kept apart from what they write.
  delete extra.swipe_tool_calls;
  if (!hostWriteOwn(extra, 'media') && message.extra && Array.isArray(message.extra.media))
    extra.media = cloneData(message.extra.media);
  return extra;
}
// TavernHelper setChatMessages patches are compact (message/data, plus extra) or, without those, swipe
// patches that rewrite the whole candidate table.
function hostWriteApplyMessagePatch(message, patch, char) {
  if (hostWriteOwn(patch, 'name')) message.name = String(patch.name || '');
  if (hostWriteOwn(patch, 'role')) message.role = hostWriteMessageRole(patch.role, message.role);
  if (hostWriteOwn(patch, 'is_hidden')) message.hidden = patch.is_hidden === true;
  var current = messageActiveSwipeIndex(message);
  if (!hostWriteOwn(patch, 'message') && !hostWriteOwn(patch, 'data')) {
    if (
      ['swipe_id', 'swipes', 'swipes_data', 'swipes_info'].some(function (key) {
        return hostWriteOwn(patch, key);
      })
    )
      hostWriteApplySwipePatch(message, patch, char, current);
    return;
  }
  if (hostWriteOwn(patch, 'message')) {
    var text = String(patch.message == null ? '' : patch.message);
    if (text !== messageUntranslatedContent(message)) invalidateMessageImageCandidate(message, current);
    message.content = text;
    if (Array.isArray(message.swipes) && current < message.swipes.length) message.swipes[current] = message.content;
  }
  if (hostWriteOwn(patch, 'data')) hostWriteSetMessageData(message, current, patch.data, char);
  if (hostWriteOwn(patch, 'extra')) {
    message.extra = hostWriteMessageExtra(message, patch.extra);
    if (!Array.isArray(message.tavernHelperSwipeInfo)) message.tavernHelperSwipeInfo = [];
    message.tavernHelperSwipeInfo[current] = cloneData(message.extra);
  }
}
// Every column the patch carries replaces the candidates it names; the other slots keep the old candidate.
function hostWriteApplySwipePatch(message, patch, char, current) {
  var explicitSwipes = Array.isArray(patch.swipes),
    lengthOf = function (list) {
      return Array.isArray(list) ? list.length : 0;
    },
    max = Math.max(
      1,
      explicitSwipes ? patch.swipes.length : lengthOf(message.swipes),
      lengthOf(patch.swipes_data),
      lengthOf(patch.swipes_info)
    ),
    next = Math.max(
      0,
      Math.min(max - 1, Math.floor(Number(hostWriteOwn(patch, 'swipe_id') ? patch.swipe_id : current)) || 0)
    );
  // Moving the selection off a translated candidate reverts it like messageSwipeSetActive does, so the
  // candidate left behind keeps its original and restoring that text cannot overwrite the new one.
  // Openings are reverted by hostWriteSyncOpeningSelection, which knows their openingIndex fallback.
  if (next !== current && message.opening !== true) messageRevertTranslation(message);
  messageSwipeStashActive(message);
  var oldSwipes =
      Array.isArray(message.swipes) && message.swipes.length ? message.swipes.slice() : [String(message.content || '')],
    oldData = oldSwipes.map(function (_, i) {
      return cardFrontendHostMessageData(message, i, char);
    }),
    oldInfo = oldSwipes.map(function (_, i) {
      return hostWriteMessageInfo(message, i);
    }),
    column = function (key, old, fallback, i) {
      return Array.isArray(patch[key]) && patch[key][i] != null ? patch[key][i] : old[i] || fallback;
    },
    swipes = [],
    data = [],
    info = [];
  for (var i = 0; i < max; i++) {
    swipes[i] = String(column('swipes', oldSwipes, '', i));
    data[i] = cloneData(column('swipes_data', oldData, {}, i));
    info[i] = hostWriteMessageExtra(message, column('swipes_info', oldInfo, {}, i));
  }
  if (explicitSwipes) resetMessageImageCandidateIdentities(message);
  message.swipes = swipes;
  message.swipeId = next;
  message.content = swipes[next];
  message.tavernHelperSwipeInfo = info;
  message.extra = cloneData(info[next]);
  data.forEach(function (value, index) {
    hostWriteSetMessageData(message, index, value, char);
  });
  if (message.yeyuMvu) {
    message.yeyuMvu.activeIndex = next;
    if (Array.isArray(message.yeyuMvu.candidates)) message.yeyuMvu.candidates.length = max;
  }
  if (Array.isArray(message.swipeGenerationMeta)) message.swipeGenerationMeta.length = max;
  message.swipeReasoning.length = max;
  if (Array.isArray(message.swipeImages)) message.swipeImages.length = max;
  if (Array.isArray(message.swipeToolCalls)) message.swipeToolCalls.length = max;
  messageSwipeRestoreActive(message);
}
async function hostWriteMessageTransaction(live, start, refresh, mutate, lifecycle) {
  var context = cardFrontendRequireCurrent(live),
    char = context.char,
    session = context.session,
    mutation = beginMessageMutation(char, session),
    affected = Math.max(0, Math.floor(Number(start) || 0)),
    oldRows = (session.msgs || []).slice(affected);
  try {
    rollbackMemoryAroundRewrite(char.id, session, oldRows, function () {
      mutate(char, session, mutation);
    });
    await refreshMessageMutation(char, session, mutation);
    await saveData('sessions', refresh === 'all' ? { urgent: true } : undefined);
  } catch (error) {
    mutation.rollback();
    clearMvuSessionRuntime(char.id, session.id);
    throw new Error('脚本消息写入失败，原对话已恢复：' + String((error && error.message) || error));
  }
  try {
    await markStreamDraftsStaleForSession(char.id, session.id, 'base_changed');
  } catch (error) {
    console.warn('流式草稿失效标记失败', error);
  }
  var shown = function () {
    return getChar() === char && getActiveSession(char.id) === session;
  };
  if (!shown()) return;
  if (refresh !== 'none') {
    // The text must not go through a frame without its display regexes: the frontends in it would be gone for that frame.
    try {
      await prepareRegexScriptDisplayTexts(char, session.msgs);
    } catch (error) {
      console.warn('消息显示预热失败', error);
    }
    if (!shown()) return;
    renderChat();
    if (refresh === 'all') cardFrontendRebuildWritten(0, null, true);
    else cardFrontendRebuildWritten(affected, lifecycle && lifecycle.refreshMessageIndexes, false);
  } else refreshCardScriptLibraryContext(char, session);
  updateTokensBar(char);
  if (lifecycle && typeof lifecycle.afterRender === 'function') await lifecycle.afterRender();
}
function hostWriteIsOpeningCandidateHandoff(session, args) {
  var index = session && hostWriteScriptMessageIndex(session, args && args.messageId),
    message = index == null ? null : session.msgs[index];
  if (!message || message.opening !== true || typeof (args && args.message) !== 'string') return false;
  var option = objectRecord(args && args.option) || {},
    target = Number(option.swipe_id),
    swipes = Array.isArray(message.swipes) ? message.swipes : [];
  // refresh 'none' 的约定是只写候选文本、不动选择，所以它永远走通用写入，不交给开场白切换入口。
  if (String(option.refresh || 'display_and_render_current') === 'none') return false;
  if (option.swipe_id == null || !Number.isInteger(target) || target < 0 || target >= swipes.length) return false;
  return args.message === String(swipes[target] == null ? '' : swipes[target]);
}
// The opening row mirrors its active candidate into message.openingIndex and session.openingIndex;
// a swipe write that skips the mirror leaves the greeting scope on the previous candidate. The
// mirror only copies the already-selected index, so the caller says whether the active candidate
// actually moved: only then is message.extra remapped to the new candidate's swipe info and the
// display flags (显示原文、续写基底、命运轮盘草稿) dropped, exactly like messageSwipeSetActive does;
// a write that never changed the selection keeps them. A translated greeting only holds its original
// in original_content, so the candidate the write moved away from gets that original back first,
// unless the write itself replaced that candidate (translation is the pre-write snapshot).
function hostWriteOpeningTranslation(message) {
  if (!message || message.opening !== true || typeof message.original_content !== 'string') return null;
  var active =
    message.swipeId == null && Number.isInteger(message.openingIndex) ? message.openingIndex : message.swipeId;
  return {
    index: Math.max(0, Math.floor(Number(active) || 0)),
    text: String(message.content || ''),
    original: message.original_content,
  };
}
function hostWriteSyncOpeningSelection(session, message, selectionChanged, translation) {
  if (!message || message.opening !== true) return;
  if (message.swipeId == null && Number.isInteger(message.openingIndex)) message.swipeId = message.openingIndex;
  var swipes = Array.isArray(message.swipes) ? message.swipes : [],
    active = messageActiveSwipeIndex(message);
  if (swipes.length) active = Math.min(active, swipes.length - 1);
  message.swipeId = active;
  message.openingIndex = active;
  if (session) session.openingIndex = active;
  if (!selectionChanged) return;
  if (translation && swipes[translation.index] === translation.text) swipes[translation.index] = translation.original;
  if (Array.isArray(message.tavernHelperSwipeInfo) && message.tavernHelperSwipeInfo[active])
    message.extra = hostWriteMessageExtra(message, message.tavernHelperSwipeInfo[active]);
  delete message.original_content;
  delete message.translated;
  delete message.restored;
  messageForgetContinueBase(message);
}
// As TavernHelper does once a changed message is redrawn: what a script had put into its text is gone by then.
async function hostWriteAnnounceRendered(session, messages) {
  for (var message of messages) {
    var index = session.msgs.indexOf(message);
    if (index < 0 || replyUnshown(message)) continue;
    await cardFrontendAwaitBroadcastEvent(
      message.role === 'user'
        ? CARD_FRONTEND_TAVERN_EVENT_VALUES.USER_MESSAGE_RENDERED
        : CARD_FRONTEND_TAVERN_EVENT_VALUES.CHARACTER_MESSAGE_RENDERED,
      [index],
      { session: session }
    );
  }
}
// Whether an update shows another candidate of the greeting.
function hostWritePicksGreeting(rows, updates) {
  return Object.keys(updates).some(function (index) {
    var row = rows[Number(index)],
      swipe = updates[index].swipe_id;
    return row.opening === true && swipe != null && Number(swipe) !== messageActiveSwipeIndex(row);
  });
}
function hostWriteSetChatMessages(live, args, inTurn) {
  var context = cardFrontendRequireCurrent(live),
    rows = context.session.msgs || [],
    updates = Array.isArray(args && args.updates) ? args.updates : [],
    merged = Object.create(null),
    affected = rows.length;
  updates.forEach(function (value) {
    var patch = objectRecord(value);
    if (!patch) return;
    var index = hostWriteScriptMessageIndex(context.session, patch.message_id, true);
    if (index == null || !rows[index]) return;
    merged[index] = Object.assign(merged[index] || {}, cloneData(patch));
    affected = Math.min(affected, index);
  });
  if (!Object.keys(merged).length) return Promise.resolve();
  var turn =
    !inTurn &&
    hostWritePicksGreeting(rows, merged) &&
    cardScriptLibraryTurn(live, function () {
      return hostWriteSetChatMessages(live, args, true);
    });
  if (turn) return turn;
  var refresh = String((args && args.option && args.option.refresh) || 'affected'),
    changed = Object.keys(merged).map(function (index) {
      return rows[Number(index)];
    });
  return hostWriteMessageTransaction(
    live,
    affected,
    refresh,
    function (char, session, mutation) {
      Object.keys(merged).forEach(function (index) {
        var row = session.msgs[Number(index)],
          previousSwipe = row.swipeId,
          translation = hostWriteOpeningTranslation(row);
        mutation.capture(row);
        hostWriteApplyMessagePatch(row, merged[index], char);
        // A compact patch carrying message/data ignores swipe_id, so mirroring on the raw key alone
        // would rewrite the opening selection for a write that never moved it.
        if (row.swipeId !== previousSwipe) hostWriteSyncOpeningSelection(session, row, true, translation);
      });
    },
    {
      refreshMessageIndexes: Object.keys(merged).map(Number),
      afterRender: function () {
        if (refresh !== 'none') return hostWriteAnnounceRendered(context.session, changed);
      },
    }
  );
}
function hostWriteSetChatMessage(live, args, inTurn) {
  var context = cardFrontendRequireCurrent(live),
    session = context.session,
    index = hostWriteScriptMessageIndex(session, args && args.messageId, true),
    message = index == null ? null : session.msgs[index];
  if (!message) return Promise.resolve();
  var option = objectRecord(args && args.option) || {},
    swipe =
      option.swipe_id === 'current' || option.swipe_id == null
        ? messageActiveSwipeIndex(message)
        : Math.max(0, Math.floor(Number(option.swipe_id) || 0)),
    fields =
      typeof (args && args.message) === 'string' ? { message: args.message } : objectRecord(args && args.message) || {},
    refresh = String(option.refresh || 'display_and_render_current'),
    turn =
      !inTurn &&
      refresh !== 'none' &&
      hostWritePicksGreeting(session.msgs, { [index]: { swipe_id: swipe } }) &&
      cardScriptLibraryTurn(live, function () {
        return hostWriteSetChatMessage(live, args, true);
      });
  if (turn) return turn;
  return hostWriteMessageTransaction(
    live,
    index,
    refresh === 'none' ? 'none' : refresh === 'all' ? 'all' : 'affected',
    function (char, session, mutation) {
      mutation.capture(message);
      // 候选可能在下面被补长；旧数据先按补长前的候选落成思考分格。
      messageSwipeAdoptReasoning(message);
      var translation = hostWriteOpeningTranslation(message),
        active = messageActiveSwipeIndex(message),
        selectionChanged = refresh !== 'none' && swipe !== active;
      if (selectionChanged && message.opening !== true) messageRevertTranslation(message);
      var swipes = Array.isArray(message.swipes) ? message.swipes : [String(message.content || '')];
      while (swipes.length <= swipe) swipes.push('');
      message.swipes = swipes;
      if (hostWriteOwn(fields, 'message')) {
        var text = String(fields.message == null ? '' : fields.message);
        if (text !== swipes[swipe]) invalidateMessageImageCandidate(message, swipe);
        swipes[swipe] = text;
      }
      if (hostWriteOwn(fields, 'data')) hostWriteSetMessageData(message, swipe, fields.data, char);
      if (refresh !== 'none') {
        messageSwipeStashActive(message);
        message.swipeId = swipe;
        messageSwipeRestoreActive(message);
        active = swipe;
        if (message.yeyuMvu) message.yeyuMvu.activeIndex = swipe;
      }
      if (active === swipe) message.content = swipes[swipe];
      hostWriteSyncOpeningSelection(session, message, selectionChanged, translation);
    },
    {
      refreshMessageIndexes: [index],
      afterRender: function () {
        if (refresh !== 'none' && refresh !== 'display_current') return hostWriteAnnounceRendered(session, [message]);
      },
    }
  );
}
function hostWriteCreateChatMessages(live, args) {
  var context = cardFrontendRequireCurrent(live),
    option = objectRecord(args && args.option) || {},
    at = hostWriteOwn(option, 'insert_at')
      ? option.insert_at
      : hostWriteOwn(option, 'insert_before')
        ? option.insert_before
        : 'end',
    index = hostWriteScriptMessagePlace(context.session, at),
    incoming = Array.isArray(args && args.messages) ? args.messages : [],
    refresh = String(option.refresh || 'affected'),
    createdEvents = [];
  return hostWriteMessageTransaction(
    live,
    index,
    refresh,
    function (char, session, mutation) {
      var created = incoming.map(function (value, offset) {
        var row = objectRecord(value) || {},
          role = hostWriteMessageRole(row.role, 'assistant'),
          message = {
            role: role,
            content: String(row.message == null ? '' : row.message),
            time: Date.now(),
            seq: allocateMessageSeq(session),
            hidden: row.is_hidden === true,
          };
        if (hostWriteOwn(row, 'name')) message.name = String(row.name || '');
        if (objectRecord(row.extra)) message.extra = hostWriteWithoutImageMedia(cloneData(row.extra));
        if (objectRecord(row.data)) hostWriteSetMessageData(message, 0, row.data, char);
        markMessageMacroEffects(char, message);
        createdEvents.push({ role: role, index: index + offset });
        return message;
      });
      mutation.splice(session.msgs, index, 0, created);
    },
    {
      // TavernHelper announces created rows only when it redraws exactly those rows: 'none' leaves the
      // screen alone and 'all' reloads the whole chat, and neither emits message events.
      afterRender: async function () {
        if (refresh !== 'affected') return;
        for (var i = 0; i < createdEvents.length; i++) {
          var row = createdEvents[i],
            user = row.role === 'user';
          await cardFrontendAwaitBroadcastEvent(
            user ? CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_SENT : CARD_FRONTEND_TAVERN_EVENT_VALUES.MESSAGE_RECEIVED,
            [row.index, 'extension'],
            { session: context.session }
          );
          await cardFrontendAwaitBroadcastEvent(
            user
              ? CARD_FRONTEND_TAVERN_EVENT_VALUES.USER_MESSAGE_RENDERED
              : CARD_FRONTEND_TAVERN_EVENT_VALUES.CHARACTER_MESSAGE_RENDERED,
            [row.index],
            { session: context.session }
          );
        }
      },
    }
  );
}
function hostWriteDeleteChatMessages(live, args) {
  var context = cardFrontendRequireCurrent(live),
    indexes = (Array.isArray(args && args.messageIds) ? args.messageIds : [])
      .map(function (value) {
        return hostWriteScriptMessageIndex(context.session, value, true);
      })
      .filter(function (value, at, all) {
        return value != null && value !== HOST_WRITE_PENDING_MESSAGE && all.indexOf(value) === at;
      })
      .sort(function (a, b) {
        return a - b;
      });
  if (!indexes.length) return Promise.resolve();
  return hostWriteMessageTransaction(
    live,
    indexes[0],
    String((args && args.option && args.option.refresh) || 'affected'),
    function (_, session, mutation) {
      for (var at = indexes.length - 1; at >= 0; at--) mutation.splice(session.msgs, indexes[at], 1);
    }
  );
}
function hostWriteRotateChatMessages(live, args) {
  var context = cardFrontendRequireCurrent(live),
    session = context.session,
    begin = hostWriteScriptMessagePlace(session, args && args.begin),
    end = hostWriteScriptMessagePlace(session, args && args.end);
  begin = begin == null ? 0 : begin;
  end = end == null ? hostWriteMessagePlaceEnd(session) : end;
  var middle = hostWriteScriptMessagePlace(session, args && args.middle);
  middle = Math.max(begin, Math.min(end, middle == null ? begin : middle));
  return hostWriteMessageTransaction(
    live,
    begin,
    String((args && args.option && args.option.refresh) || 'affected'),
    function (_, session, mutation) {
      var right = mutation.splice(session.msgs, middle, end - middle);
      mutation.splice(session.msgs, begin, 0, right);
    }
  );
}

function hostWriteVariableContext(live) {
  if (live) return cardFrontendRequireCurrent(live);
  var char = getChar(),
    session = char && getActiveSession(char.id);
  if (!char || !session) throw new Error('当前没有可编辑的角色或聊天');
  return { char: char, session: session };
}
function hostWriteReplaceContainerVariables(target, value) {
  var vars = hostWriteContainerVariables(target.container, true);
  Object.keys(vars).forEach(function (key) {
    delete vars[key];
  });
  Object.assign(vars, value);
}
function hostWriteLatestVisibleMessageIndex(rows) {
  for (var index = rows.length - 1; index >= 0; index--) if (rows[index] && rows[index].hidden !== true) return index;
  return -1;
}
// Each scope's `target` finds the record it reads (creating it when asked) and the data section that persists
// it; `replace` installs a whole new value there.
var HOST_WRITE_VARIABLE_SCOPES = {
  global: {
    target: (option, context, create) => ({
      value: hostWriteRecordAt(D.settings, ['stscript', 'globalVars'], create),
      section: 'meta',
    }),
    replace: (target, value) => (D.settings.stscript.globalVars = value),
  },
  chat: {
    target: (option, context, create) => ({
      value: hostWriteRecordAt(context.session, ['stscriptVars'], create),
      section: 'sessions',
    }),
    replace: (target, value) => (target.session.stscriptVars = value),
  },
  character: {
    target: (option, context, create) => {
      var owner = hostWriteCharacter(option.name, context.char);
      if (!owner) throw new Error("未找到角色 '" + String(option.name || 'current') + "'");
      var container = hostWriteExtensionContainer(hostWriteRecordAt(owner, ['extensions'], create), create);
      return { value: hostWriteContainerVariables(container, create), section: 'characters', container: container };
    },
    replace: (target, value) => hostWriteReplaceContainerVariables(target, value),
  },
  preset: {
    target: (option, context, create) => {
      var presetName = String(option.name || 'in_use'),
        extensions = hostWritePresetExtensions(presetName, create);
      if (!extensions) throw new Error("预设 '" + presetName + "' 不存在");
      var container = hostWriteExtensionContainer(extensions, create);
      return {
        value: hostWriteContainerVariables(container, create),
        section: 'meta',
        presetName: presetName,
        container: container,
      };
    },
    replace: (target, value) => hostWriteReplaceContainerVariables(target, value),
  },
  extension: {
    target: (option, context, create) => {
      var id = String(option.extension_id || '');
      if (!id) throw new Error('extension 变量缺少 extension_id');
      return {
        value: hostWriteRecordAt(D.settings, ['tavernHelperExtensionSettings', id], create),
        section: 'meta',
        extensionId: id,
      };
    },
    replace: (target, value) => (D.settings.tavernHelperExtensionSettings[target.extensionId] = value),
  },
  message: {
    target: (option, context) => {
      var rows = context.session.msgs,
        index =
          option.message_id == null || option.message_id === 'latest'
            ? hostWriteLatestVisibleMessageIndex(rows)
            : hostWriteMessageTargetIndex(option.message_id, rows.length),
        message = index == null || index < 0 ? null : rows[index];
      if (!message) throw new Error('找不到消息 ' + String(option.message_id));
      var swipe = option.swipe_id == null ? messageActiveSwipeIndex(message) : Math.floor(Number(option.swipe_id) || 0);
      if (swipe < 0) swipe = (Array.isArray(message.swipes) ? message.swipes.length : 1) + swipe;
      swipe = Math.max(0, swipe);
      return {
        value: cardFrontendHostMessageData(message, swipe, context.char),
        section: 'sessions',
        message: message,
        swipe: swipe,
        index: index,
      };
    },
    replace: (target, value) => hostWriteSetMessageData(target.message, target.swipe, value, target.char),
  },
  script: {
    target: (option, context) => {
      var script = hostWriteFindScript(context.char, String(option.script_id || ''), String(option.script_scope || ''));
      if (!script) return { section: '', missing: true };
      return {
        value: objectRecord(script.node.data),
        section: script.section,
        script: script,
      };
    },
    replace: (target, value) => {
      if (target.script) target.script.node.data = value;
    },
  },
};
function hostWriteVariableTarget(live, option, create) {
  option = objectRecord(option) || { type: 'chat' };
  var context = hostWriteVariableContext(live),
    type = String(option.type || 'chat');
  if (!hostWriteOwn(HOST_WRITE_VARIABLE_SCOPES, type)) throw new Error('不支持的变量作用域：' + type);
  var target = HOST_WRITE_VARIABLE_SCOPES[type].target(option, context, create);
  target.type = type;
  target.value = target.value || {};
  return target;
}
function hostWriteGetVariables(live, option) {
  return cloneData(hostWriteVariableTarget(live, option, false).value);
}
function hostWriteIsMvuDataReady(session) {
  var rows = Array.isArray(session && session.msgs) ? session.msgs : [];
  function hasData(message) {
    var envelope = objectRecord(message && message.yeyuMvu),
      swipe = messageActiveSwipeIndex(message || {}),
      candidate = envelope && Array.isArray(envelope.candidates) && envelope.candidates[swipe];
    // cardFrontendHostMessageData exposes stat_data exactly when this candidate has an object state.
    return !!objectRecord(candidate && candidate.state);
  }
  if (hasData(rows[0])) return true;
  for (var index = Math.max(1, rows.length - 10); index < rows.length; index++) if (hasData(rows[index])) return true;
  return false;
}
function hostWriteReplaceVariables(live, value, option) {
  var context = hostWriteVariableContext(live),
    target = hostWriteVariableTarget(live, option, true);
  target.live = live;
  target.char = context.char;
  target.session = context.session;
  HOST_WRITE_VARIABLE_SCOPES[target.type].replace(target, cloneData(objectRecord(value) || {}));
  if (target.type === 'message') {
    noteCardReplyWrite(target.message);
    var runtime = _mvuRuntime[String(context.char.id || '') + '|' + String(context.session.id || '')],
      candidate = hostWriteMessageCandidates(target.message, context.char, false)[target.swipe];
    if (runtime && target.index === context.session.msgs.length - 1)
      runtime.state = cloneData(objectRecord(candidate && candidate.state) || {});
    renderMvuRuntimeStatus(context.char, context.session);
  }
  // Variables are not world book sources, so a write leaves the chats' timed world book effects running.
  var sections = target.section ? [target.section] : [];
  if (target.type === 'preset') {
    // The preset saves through its own debounced writer.
    completionPresetSaveHostWriteDebounced(target.presetName);
    sections = [];
  }
  if (sections.length)
    Promise.resolve(saveData(sections.length === 1 ? sections[0] : sections)).catch(function (error) {
      cardFrontendSettingsSaveFailed(error);
    });
  refreshCardScriptLibraryContext(context.char, context.session, target.type !== 'message');
}
// Like TavernHelper, a later scope or message replaces a whole top-level key: merging deeper would bring back
// entries a later message removed.
function hostWriteGetAllVariables(live, option) {
  var context = cardFrontendRequireCurrent(live),
    char = context.char,
    session = context.session,
    current =
      option && option.message_id == null
        ? Math.max(0, Number(live.owner && live.owner.messageIndex) || 0)
        : hostWriteNormalizeIndex(option.message_id, sessionMessagesShown(session).length, false),
    out = {};
  [
    hostWriteGetVariables(live, { type: 'global' }),
    hostWriteGetVariables(live, { type: 'character' }),
    hostWriteGetVariables(live, {
      type: 'script',
      script_id: option && option.script_id,
      script_scope: option && option.script_scope,
    }),
    hostWriteGetVariables(live, { type: 'chat' }),
  ].forEach(function (value) {
    Object.assign(out, value);
  });
  if (!(option && option.script_id))
    sessionMessagesShown(session)
      .slice(0, current + 1)
      .forEach(function (message) {
        if (message) Object.assign(out, hostWriteMessageDataView(message, null, char));
      });
  return cloneData(out);
}

function hostWriteWorldbookCategories() {
  return D && D.worldBook && Array.isArray(D.worldBook.categories) ? D.worldBook.categories : [];
}
function hostWriteWorldbookCategory(name, required) {
  var wanted = String(name == null ? '' : name),
    matches = hostWriteWorldbookCategories().filter(function (row) {
      return row && String(row.name || '') === wanted;
    });
  if (matches.length > 1) throw new Error("世界书名称 '" + wanted + "' 不唯一");
  if (required && matches.length === 0) throw new Error("未能找到世界书 '" + wanted + "'");
  return matches[0] || null;
}
function hostWriteWorldbookNames() {
  return hostWriteWorldbookCategories()
    .map(function (row) {
      return String((row && row.name) || '');
    })
    .filter(Boolean);
}
function hostWriteRequireWorldbooks(names, message) {
  var known = new Set(hostWriteWorldbookNames()),
    missing = names.filter(function (name) {
      return !known.has(name);
    });
  if (missing.length) throw new Error(message + missing.join('、'));
}
// Public lorebook setting -> [worldBookSettings() field, stored D.worldBook field]; a setting
// worldBookSettings() does not resolve is read as a stored flag.
var HOST_WRITE_LOREBOOK_SETTINGS = {
  scan_depth: ['scanDepth', 'scan_depth'],
  context_percentage: ['budgetPercent', 'budget_percent'],
  budget_cap: ['budgetCap', 'token_budget'],
  min_activations: ['minActivations', 'min_activations'],
  max_depth: ['minActivationsDepthMax', 'min_activations_depth_max'],
  max_recursion_steps: ['maxRecursionSteps', 'max_recursion_steps'],
  insertion_strategy: ['insertionStrategy', 'insertion_strategy'],
  include_names: ['includeNames', 'include_names'],
  recursive: ['recursive', 'recursive'],
  case_sensitive: ['caseSensitive', 'case_sensitive'],
  match_whole_words: ['matchWholeWords', 'match_whole_words'],
  use_group_scoring: ['useGroupScoring', 'use_group_scoring'],
  overflow_alert: [null, 'overflow_alert'],
};
function hostWriteLorebookSettings() {
  var wb = D.worldBook || {},
    resolved = worldBookSettings(),
    out = {
      selected_global_lorebooks: (wb.globalCategoryIds || [])
        .map(function (id) {
          var row = hostWriteWorldbookCategories().find(function (cat) {
            return String((cat && cat.id) || '') === String(id);
          });
          return row && String(row.name || '');
        })
        .filter(Boolean),
    };
  Object.keys(HOST_WRITE_LOREBOOK_SETTINGS).forEach(function (key) {
    var field = HOST_WRITE_LOREBOOK_SETTINGS[key];
    out[key] = field[0] ? resolved[field[0]] : wb[field[1]] === true;
  });
  return out;
}
// Records what the script library `token` changed, for restoreScriptWorldBookSettings. `previous` holds the written fields
// before this write. A setting that is back to where it was is no change.
function hostWriteRecordScriptSettings(wb, previous, token) {
  var changes = Object.assign({}, objectRecord(wb.scriptSettings));
  Object.keys(previous).forEach(function (field) {
    var known = changes[field],
      before = known && known.after === previous[field] ? known.before : previous[field];
    if (before === wb[field]) delete changes[field];
    else changes[field] = { before: before, after: wb[field], token: token };
  });
  if (Object.keys(changes).length) wb.scriptSettings = changes;
  else delete wb.scriptSettings;
}
// An instance on its way out puts back only what it changed itself: a setting the user or the next library changed since
// is no longer its own.
function hostWriteMayPutBackSetting(live, field) {
  var known = (objectRecord(D.worldBook.scriptSettings) || {})[field];
  if (!known) return live.kind !== 'library';
  return known.token === live.token && known.after === D.worldBook[field];
}
// The script library `token` ended by itself: what it did not put back, it meant to keep. One that never answered had no
// chance to, so its changes are undone for it.
function hostWriteReleaseScriptSettings(token, unanswered) {
  var wb = D.worldBook,
    changes = objectRecord(wb && wb.scriptSettings) || {},
    own = Object.keys(changes).filter(function (field) {
      return changes[field].token === token;
    });
  if (!own.length) return;
  if (unanswered) restoreScriptWorldBookSettings(wb, token);
  else {
    own.forEach(function (field) {
      delete changes[field];
    });
    if (!Object.keys(changes).length) delete wb.scriptSettings;
  }
  Promise.resolve(saveData('worldbook')).catch(cardFrontendSettingsSaveFailed);
}
function hostWriteSetLorebookSettings(live, value) {
  var patch = objectRecord(value) || {},
    wb = D.worldBook || {},
    journal = createMutationJournal(),
    retiring = !!live && _cardFrontendRetiring.has(live.token),
    written = Object.keys(HOST_WRITE_LOREBOOK_SETTINGS).filter(function (key) {
      return (
        hostWriteOwn(patch, key) &&
        (!retiring || hostWriteMayPutBackSetting(live, HOST_WRITE_LOREBOOK_SETTINGS[key][1]))
      );
    }),
    selectedIds = null;
  if (hostWriteOwn(patch, 'selected_global_lorebooks')) {
    var selected = Array.isArray(patch.selected_global_lorebooks) ? patch.selected_global_lorebooks.map(String) : [];
    hostWriteRequireWorldbooks(selected, '未找到要全局启用的世界书：');
    selectedIds = selected.map(function (name) {
      return hostWriteWorldbookCategory(name, true).id;
    });
  }
  var fields = written.map(function (key) {
    return HOST_WRITE_LOREBOOK_SETTINGS[key][1];
  });
  var previous = {};
  fields.forEach(function (field) {
    previous[field] = wb[field];
  });
  if (selectedIds) fields.push('globalCategoryIds');
  journal.capture(wb, fields.concat('scriptSettings'), true);
  if (selectedIds) {
    if (!Array.isArray(wb.globalCategoryIds)) wb.globalCategoryIds = [];
    journal.splice(wb.globalCategoryIds, 0, wb.globalCategoryIds.length, selectedIds);
  }
  written.forEach(function (key) {
    wb[HOST_WRITE_LOREBOOK_SETTINGS[key][1]] = cloneData(patch[key]);
  });
  if (live && live.kind === 'library') hostWriteRecordScriptSettings(wb, previous, live.token);
  journal.seal();
  var saveFailed = function (error) {
    journal.rollback();
    cardFrontendSettingsSaveFailed(error);
  };
  try {
    Promise.resolve(saveData('worldbook')).catch(saveFailed);
  } catch (error) {
    saveFailed(error);
  }
  if (selectedIds) scheduleCardScriptLibrarySync();
}
async function hostWriteRebindGlobalWorldbooks(names) {
  var journal = createMutationJournal(),
    wanted = (Array.isArray(names) ? names : []).map(String),
    missing = wanted.filter(function (name) {
      return !hostWriteWorldbookCategory(name, false);
    });
  if (missing.length) throw new Error('未找到要全局启用的世界书：' + missing.join('、'));
  if (!Array.isArray(D.worldBook.globalCategoryIds)) {
    journal.capture(D.worldBook, ['globalCategoryIds'], true);
    D.worldBook.globalCategoryIds = [];
  }
  journal.splice(
    D.worldBook.globalCategoryIds,
    0,
    D.worldBook.globalCategoryIds.length,
    wanted.map(function (name) {
      return hostWriteWorldbookCategory(name, true).id;
    })
  );
  journal.seal();
  try {
    await saveData('worldbook');
  } catch (error) {
    journal.rollback();
    throw error;
  }
  scheduleCardScriptLibrarySync();
}
function hostWriteCharLorebooks(char) {
  if (!char) return { primary: null, additional: [] };
  var primary = characterPrimaryBookName(char) || null,
    id = String(char.id || ''),
    additional = hostWriteWorldbookCategories()
      .filter(function (cat) {
        return (
          (Array.isArray(cat && cat.boundCharIds) ? cat.boundCharIds : []).map(String).includes(id) &&
          String(cat.name || '') !== primary
        );
      })
      .map(function (cat) {
        return String(cat.name || '');
      })
      .filter(Boolean);
  return { primary: primary, additional: additional };
}
async function hostWriteSetCharLorebooks(live, value, targetChar) {
  var context = cardFrontendRequireCurrent(live),
    char = targetChar || context.char,
    patch = objectRecord(value) || {},
    wanted = [];
  if (hostWriteOwn(patch, 'primary') && patch.primary) wanted.push(String(patch.primary));
  if (hostWriteOwn(patch, 'additional'))
    wanted = wanted.concat((Array.isArray(patch.additional) ? patch.additional : []).map(String));
  hostWriteRequireWorldbooks(wanted, '未找到要绑定的世界书：');
  var journal = createMutationJournal();
  try {
    if (!objectRecord(char.extensions)) {
      journal.capture(char, ['extensions'], true);
      char.extensions = {};
    }
    journal.capture(char.extensions, ['world'], true);
    if (hostWriteOwn(patch, 'primary')) {
      if (patch.primary) char.extensions.world = String(patch.primary);
      else delete char.extensions.world;
    }
    if (hostWriteOwn(patch, 'additional')) {
      var ids = new Set(
        (patch.additional || []).map(function (name) {
          return String(hostWriteWorldbookCategory(name, true).id);
        })
      );
      hostWriteWorldbookCategories().forEach(function (cat) {
        if (!Array.isArray(cat.boundCharIds)) {
          journal.capture(cat, ['boundCharIds'], true);
          cat.boundCharIds = [];
        }
        for (var index = cat.boundCharIds.length - 1; index >= 0; index--) {
          if (String(cat.boundCharIds[index]) === String(char.id || '')) journal.splice(cat.boundCharIds, index, 1);
        }
        if (ids.has(String(cat.id)))
          journal.splice(cat.boundCharIds, cat.boundCharIds.length, 0, [String(char.id || '')]);
      });
    }
    journal.seal();
    await saveData(['characters', 'worldbook']);
  } catch (error) {
    journal.rollback();
    throw error;
  }
  scheduleCardScriptLibrarySync();
}
function hostWriteChatLorebook(session) {
  var name = String((session && session.tavernHelperChatLorebook) || '');
  return name && hostWriteWorldbookNames().includes(name) ? name : null;
}
async function hostWriteSetChatLorebook(live, name) {
  var context = cardFrontendRequireCurrent(live),
    session = context.session,
    journal = createMutationJournal();
  journal.capture(session, ['tavernHelperChatLorebook'], true);
  if (name == null || name === '') delete session.tavernHelperChatLorebook;
  else {
    hostWriteWorldbookCategory(name, true);
    session.tavernHelperChatLorebook = String(name);
  }
  journal.seal();
  try {
    await saveData('sessions');
  } catch (error) {
    journal.rollback();
    throw error;
  }
  scheduleCardScriptLibrarySync();
}
function hostWriteReplaceRows(rows, entries, journal, key, update) {
  key =
    key ||
    function (row) {
      return String(row.id);
    };
  update =
    update ||
    function (old, entry) {
      return journal.replaceRecord(old, entry);
    };
  var next = entries.map(function (entry) {
    var old = rows.find(function (row) {
      return key(row) === key(entry);
    });
    return old ? update(old, entry) : entry;
  });
  for (var index = rows.length - 1; index >= 0; index--) {
    if (!next.includes(rows[index])) journal.splice(rows, index, 1);
  }
  next.forEach(function (entry, index) {
    if (rows[index] === entry) return;
    var current = rows.indexOf(entry);
    if (current >= 0) journal.splice(rows, current, 1);
    journal.splice(rows, index, 0, [entry]);
  });
}
function hostWriteReplaceWorldbookEntries(category, entries, journal) {
  if (!Array.isArray(category.entries)) {
    journal.capture(category, ['entries'], true);
    category.entries = [];
  }
  hostWriteReplaceRows(category.entries, entries, journal);
}
// The uid each written entry takes, as in TavernHelper: the first entry naming a uid keeps it, a repeated or
// missing one moves to a free uid. `owns` tells whether the entry is still the stored one with that uid;
// a copy is a new entry and must not be written over its source or over a later entry.
function hostWriteEntryUids(entries, fallback) {
  var used = new Set(),
    rows = entries.map(function (entry) {
      var uid = entry && entry.uid != null ? Number(entry.uid) : NaN,
        owns = Number.isSafeInteger(uid) && uid >= 0 && !used.has(uid);
      if (owns) used.add(uid);
      return { uid: uid, owns: owns };
    });
  rows.forEach(function (row) {
    if (row.owns) return;
    if (!(Number.isSafeInteger(row.uid) && row.uid >= 0)) row.uid = fallback();
    for (var step = 1; used.has(row.uid); step++) row.uid = (row.uid + step * step) % 1000000;
    used.add(row.uid);
  });
  return rows;
}
function hostWriteOwnedEntry(rows, wanted) {
  return (
    wanted.owns &&
    rows.find(function (row) {
      return row.uid === wanted.uid;
    })
  );
}
async function hostWriteCreateWorldbook(name, entries, replace, option) {
  var wanted = String(name || '').trim();
  if (!wanted) throw new Error('世界书名称不能为空');
  var existing = hostWriteWorldbookCategory(wanted, false);
  if (existing && !replace) return false;
  var journal = createMutationJournal(),
    category = existing || {
      id: 'cat_' + uid(),
      name: wanted,
      color: '#8b5cf6',
      entries: [],
      boundCharIds: [],
    },
    oldRows = cardFrontendWorldbookRows(category),
    written = Array.isArray(entries) ? entries : [],
    uids = hostWriteEntryUids(written, function () {
      return Math.floor(Math.random() * 1000000);
    });
  try {
    if (!existing) journal.splice(D.worldBook.categories, D.worldBook.categories.length, 0, [category]);
    if (replace || written.length)
      hostWriteReplaceWorldbookEntries(
        category,
        written.map(function (entry, index) {
          var official = Object.assign(cloneData(objectRecord(entry) || {}), { uid: uids[index].uid }),
            old = hostWriteOwnedEntry(oldRows, uids[index]);
          return hostWriteWorldbookStoredEntry(official, old && old.stored, index);
        }),
        journal
      );
    journal.seal();
    await saveData('worldbook');
  } catch (error) {
    journal.rollback();
    throw error;
  }
  scheduleCardScriptLibrarySync();
  hostWriteRenderWorldbook(option);
  return !existing;
}
// Follows a book's rename (`next`) or deletion (undefined) and runs while the book still has its old name, which
// tells the characters that use it from those whose card merely names a book alike.
function hostWriteWorldbookBindings(previous, next, journal) {
  function replace(owner, field) {
    if (owner && String(owner[field] || '') === previous) write(owner, field);
  }
  function write(owner, field) {
    journal.capture(owner, [field], true);
    if (next === undefined) delete owner[field];
    else owner[field] = next;
  }
  (D.personas || []).forEach(function (persona) {
    replace(persona, 'lorebook');
  });
  (D.characters || []).forEach(function (char) {
    if (previous && characterPrimaryBookName(char) === previous) write(char.extensions, 'world');
  });
  Object.keys(D.chats || {}).forEach(function (id) {
    ((D.chats[id] && D.chats[id].sessions) || []).forEach(function (session) {
      replace(session, 'tavernHelperChatLorebook');
    });
  });
}
async function hostWriteRenameWorldbook(oldName, newName) {
  var category = hostWriteWorldbookCategory(oldName, true),
    wanted = String(newName || '').trim();
  if (!wanted) throw new Error('世界书名称不能为空');
  var duplicate = hostWriteWorldbookCategory(wanted, false);
  if (duplicate && duplicate !== category) throw new Error("世界书名称 '" + wanted + "' 已存在");
  if (wanted === String(category.name || '')) return false;
  // Conversation lorebook bindings follow the name, so every conversation is read first.
  await ensureAllChatBoxes();
  var journal = createMutationJournal(),
    previous = String(category.name || '');
  try {
    hostWriteWorldbookBindings(previous, wanted, journal);
    journal.capture(category, ['name'], true);
    category.name = wanted;
    journal.seal();
    await saveData(['worldbook', 'characters', 'sessions', 'personas']);
  } catch (error) {
    journal.rollback();
    throw error;
  }
  scheduleCardScriptLibrarySync();
  hostWriteRenderWorldbook({ render: 'immediate' });
  return true;
}
async function hostWriteReplaceLorebook(name, entries) {
  var category = hostWriteWorldbookCategory(name, true),
    journal = createMutationJournal(),
    oldRows = cardFrontendWorldbookRows(category),
    written = Array.isArray(entries) ? entries : [],
    uids = hostWriteEntryUids(written, function () {
      return 0;
    });
  try {
    hostWriteReplaceWorldbookEntries(
      category,
      written.map(function (value, index) {
        var official = Object.assign(cloneData(objectRecord(value) || {}), { uid: uids[index].uid }),
          old = hostWriteOwnedEntry(oldRows, uids[index]);
        official.display_index = hostWriteOwn(official, 'display_index') ? Number(official.display_index) : index;
        return cardFrontendLorebookStoredEntry(
          cardFrontendLorebookMerge(cardFrontendLorebookDefaults(official.uid, index), official),
          old && old.stored
        );
      }),
      journal
    );
    await cardFrontendPersistLorebook(category, journal);
  } catch (error) {
    journal.rollback();
    throw error;
  }
}
// The worldbook position object as the lorebook position, depth and order fields; an at_depth entry
// carries its role in the lorebook position name.
function hostWriteLorebookPosition(value) {
  var position = objectRecord(value) || {},
    type = String(position.type || 'at_depth'),
    order = Number(position.order == null ? 100 : position.order);
  return {
    position: type === 'at_depth' ? 'at_depth_as_' + String(position.role || 'system') : type,
    depth: position.depth == null ? 4 : Math.max(0, Number(position.depth) || 0),
    order: Number.isFinite(order) ? order : 100,
  };
}
// `row` is the official worldbook entry record hostWriteWorldbookStoredEntry hands in.
function cardFrontendWorldbookToLorebook(row, index) {
  var strategy = objectRecord(row.strategy) || {},
    secondary = objectRecord(strategy.keys_secondary) || {},
    recursion = objectRecord(row.recursion) || {},
    effect = objectRecord(row.effect) || {},
    orGlobal = function (setting) {
      return setting == null ? 'same_as_global' : setting;
    };
  return Object.assign(
    {
      uid: Number(row.uid),
      display_index: index,
      comment: String(row.name || ''),
      enabled: row.enabled !== false,
      type: String(strategy.type || 'constant'),
    },
    hostWriteLorebookPosition(row.position),
    {
      probability: Number(row.probability == null ? 100 : row.probability),
      keys: (strategy.keys || []).map(String),
      logic: String(secondary.logic || 'and_any'),
      filters: (secondary.keys || []).map(String),
      scan_depth: orGlobal(strategy.scan_depth),
      case_sensitive: orGlobal(row.caseSensitive),
      match_whole_words: orGlobal(row.matchWholeWords),
      use_group_scoring: orGlobal(row.useGroupScoring),
      automation_id: row.automationId || null,
      exclude_recursion: recursion.prevent_incoming === true,
      prevent_recursion: recursion.prevent_outgoing === true,
      delay_until_recursion: recursion.delay_until || false,
      content: String(row.content || ''),
      group: String(row.group || ''),
      group_prioritized: row.groupOverride === true,
      group_weight: Number(row.groupWeight) || 100,
      sticky: effect.sticky || null,
      cooldown: effect.cooldown || null,
      delay: effect.delay || null,
    }
  );
}
function hostWriteWorldbookStoredEntry(value, existing, index) {
  var official = objectRecord(value) || {},
    row = cardFrontendLorebookStoredEntry(cardFrontendWorldbookToLorebook(official, index), existing),
    defaults = {
      addMemo: true,
      matchPersonaDescription: false,
      matchCharacterDescription: false,
      matchCharacterPersonality: false,
      matchCharacterDepthPrompt: false,
      matchScenario: false,
      matchCreatorNotes: false,
      ignoreBudget: false,
    };
  row.name = String(official.name || '');
  if (objectRecord(official.extra)) {
    if (!objectRecord(row._raw)) row._raw = {};
    row._raw.extra = cloneData(official.extra);
  }
  Object.keys(defaults).forEach(function (key) {
    row[key] = hostWriteOwn(official, key) ? official[key] === true : defaults[key];
  });
  row.outletName = hostWriteOwn(official, 'outletName') ? String(official.outletName || '') : '';
  row.triggers =
    hostWriteOwn(official, 'triggers') && Array.isArray(official.triggers) ? cloneData(official.triggers) : [];
  row.characterFilter = wbCharacterFilter(official.characterFilter) || [];
  return row;
}
function hostWriteRenderWorldbook(option) {
  var mode = String((option && option.render) || 'debounced');
  if (mode === 'none') return;
  var render = function () {
    scheduleWBRenderPrewarm();
    renderWBAll();
    renderWBSidebar();
    updateChatUI();
  };
  if (mode === 'immediate') render();
  else setTimeout(render, 0);
}
// `options.recycle` is for a book the user deletes; what scripts make and delete does not go into the bin.
async function hostWriteDeleteWorldbook(name, options) {
  if (!hostWriteWorldbookCategory(name, false)) return false;
  await ensureAllChatBoxes();
  var category = hostWriteWorldbookCategory(name, false);
  if (!category) return false;
  var journal = createMutationJournal(),
    recycled = options && options.recycle ? [recycleWorldBook(category)] : [];
  try {
    hostWriteWorldbookBindings(String(name), undefined, journal);
    journal.splice(D.worldBook.categories, D.worldBook.categories.indexOf(category), 1);
    var ids = D.worldBook.globalCategoryIds || [];
    for (var index = ids.length - 1; index >= 0; index--) {
      if (String(ids[index]) === String(category.id)) journal.splice(ids, index, 1);
    }
    journal.capture(D.worldBook, ['activeCategoryId'], true);
    if (String(D.worldBook.activeCategoryId || '') === String(category.id))
      D.worldBook.activeCategoryId = (D.worldBook.categories[0] && D.worldBook.categories[0].id) || '';
    journal.seal();
    await saveData(['worldbook', 'characters', 'sessions', 'personas'], { recycle: { put: recycled } });
  } catch (error) {
    journal.rollback();
    throw error;
  }
  hostWriteRenderWorldbook({ render: 'immediate' });
  scheduleCardScriptLibrarySync();
  return true;
}
async function hostWriteGetOrCreateChatLorebook(live, name) {
  var context = cardFrontendRequireCurrent(live),
    existing = hostWriteChatLorebook(context.session);
  if (existing) return existing;
  var wanted = hostWriteUniqueStscriptWorldbookName(name, 'Chat Book ' + String(context.session.id || ''));
  await hostWriteCreateWorldbook(wanted, [], false);
  await hostWriteSetChatLorebook(live, wanted);
  return wanted;
}

function hostWriteFilterNamesField(type) {
  return {
    type: 'filter',
    get: (filter) => wbCharacterFilterNames(filter, type),
    set: (filter, text) =>
      filter
        .filter(function (item) {
          return item.type !== type;
        })
        .concat(
          hostWriteStscriptParseArray(text).map(function (name) {
            return { type: type, name: name, state: 'oneOf' };
          })
        ),
  };
}
var HOST_WRITE_STSCRIPT_WORLD_FIELDS = {
  key: { type: 'array', stored: 'keys', default: [] },
  keysecondary: { type: 'array', stored: 'secondary_keys', default: [] },
  comment: { type: 'string', stored: 'comment', default: '' },
  content: { type: 'string', stored: 'content', default: '' },
  constant: { type: 'boolean', stored: 'constant', default: false },
  vectorized: { type: 'boolean', stored: 'vectorized', default: false },
  selective: { type: 'boolean', stored: 'selective', default: true },
  selectiveLogic: { type: 'number', stored: 'selectiveLogic', default: 0 },
  addMemo: { type: 'boolean', stored: 'addMemo', default: false },
  order: { type: 'number', stored: 'order', default: 100 },
  position: { type: 'position', stored: 'sourcePosition', default: 0 },
  disable: { type: 'disabled', stored: 'enabled', default: false },
  ignoreBudget: { type: 'boolean', stored: 'ignoreBudget', default: false },
  excludeRecursion: { type: 'boolean', stored: 'excludeRecursion', default: false },
  preventRecursion: { type: 'boolean', stored: 'preventRecursion', default: false },
  matchPersonaDescription: { type: 'boolean', stored: 'matchPersonaDescription', default: false },
  matchCharacterDescription: { type: 'boolean', stored: 'matchCharacterDescription', default: false },
  matchCharacterPersonality: { type: 'boolean', stored: 'matchCharacterPersonality', default: false },
  matchCharacterDepthPrompt: { type: 'boolean', stored: 'matchCharacterDepthPrompt', default: false },
  matchScenario: { type: 'boolean', stored: 'matchScenario', default: false },
  matchCreatorNotes: { type: 'boolean', stored: 'matchCreatorNotes', default: false },
  delayUntilRecursion: { type: 'number', stored: 'delayUntilRecursion', default: 0 },
  probability: { type: 'number', stored: 'probability', default: 100 },
  useProbability: { type: 'boolean', stored: 'useProbability', default: true },
  depth: { type: 'number', stored: 'depth', default: 4 },
  outletName: { type: 'string', stored: 'outletName', default: '' },
  group: { type: 'string', stored: 'group', default: '' },
  groupOverride: { type: 'boolean', stored: 'groupOverride', default: false },
  groupWeight: { type: 'number', stored: 'groupWeight', default: 100 },
  scanDepth: { type: 'nullable-number', stored: 'scanDepth', default: null },
  caseSensitive: { type: 'nullable-boolean', stored: 'caseSensitive', default: null },
  matchWholeWords: { type: 'nullable-boolean', stored: 'matchWholeWords', default: null },
  useGroupScoring: { type: 'nullable-boolean', stored: 'useGroupScoring', default: null },
  automationId: { type: 'string', stored: 'automationId', default: '' },
  role: { type: 'role', stored: 'role', default: 0 },
  sticky: { type: 'nullable-number', stored: 'sticky', default: null },
  cooldown: { type: 'nullable-number', stored: 'cooldown', default: null },
  delay: { type: 'nullable-number', stored: 'delay', default: null },
  characterFilter: {
    type: 'filter',
    get: (filter) => JSON.stringify(filter),
    // Undefined, so nothing is written, when the text is no JSON array.
    set: (filter, text) => {
      try {
        var items = JSON.parse(text);
        if (Array.isArray(items)) return items;
      } catch {
        // Reported below, like any other text that is not a list.
      }
      if (typeof toast === 'function') toast('characterFilter 必须是 JSON 数组', 'err');
      return undefined;
    },
  },
  // The three fields SillyTavern kept its filter in before 1.20, still answered over the new one.
  characterFilterNames: hostWriteFilterNamesField('character'),
  characterFilterTags: hostWriteFilterNamesField('tag'),
  characterFilterExclude: {
    type: 'filter',
    get: (filter) => wbCharacterFilterExcludes(filter),
    set: (filter, text) =>
      filter.map(function (item) {
        return Object.assign({}, item, { state: stscriptIsTrue(text) ? 'excluded' : 'oneOf' });
      }),
  },
  triggers: { type: 'array', stored: 'triggers', default: [] },
};
function hostWriteStscriptWorldbookEntry(file, uid) {
  var category = hostWriteWorldbookCategory(file, false);
  if (!category) return null;
  var row = cardFrontendWorldbookRows(category).find(function (item) {
    return String(item.uid) === String(uid);
  });
  if (!row) return null;
  return { category: category, row: row, official: cardFrontendSillyTavernWorldInfoEntry(row, category) };
}
function hostWriteStscriptParseArray(value) {
  var text = String(value == null ? '' : value).trim();
  if (!text) return [];
  try {
    var parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // Not JSON: keep the fallback value.
  }
  return text
    .split(',')
    .map(function (item) {
      return item.trim();
    })
    .filter(Boolean);
}
// How /setentryfield reads its text for each field type; a number field that does not parse stores 0.
var HOST_WRITE_STSCRIPT_FIELD_PARSERS = {
  array: (text) => hostWriteStscriptParseArray(text),
  boolean: (text) => stscriptIsTrue(text),
  disabled: (text) => !stscriptIsTrue(text),
  number: (text) => {
    var number = Number(text);
    return Number.isFinite(number) ? number : 0;
  },
  'nullable-number': (text) => (text.trim() === '' ? null : HOST_WRITE_STSCRIPT_FIELD_PARSERS.number(text)),
  'nullable-boolean': (text) => (text.trim() === '' ? null : stscriptIsTrue(text)),
  position: (text) => Number(text),
  role: (text) => Number(text),
  string: (text) => text,
};
function hostWriteGetStscriptWorldbookField(file, uid, field) {
  var target = hostWriteStscriptWorldbookEntry(file, uid),
    definition = HOST_WRITE_STSCRIPT_WORLD_FIELDS[String(field || 'content')];
  if (!target || !definition) return undefined;
  var official = target.official || {},
    value;
  if (definition.type === 'filter') value = definition.get(official.characterFilter || []);
  else if (hostWriteOwn(official, field)) value = official[field];
  else if (hostWriteOwn(target.row.entry, definition.stored)) value = target.row.entry[definition.stored];
  else value = definition.default;
  return cloneData(value);
}
async function hostWriteSetStscriptWorldbookField(file, uid, field, value) {
  var target = hostWriteStscriptWorldbookEntry(file, uid),
    definition = HOST_WRITE_STSCRIPT_WORLD_FIELDS[String(field || 'content')];
  if (!target || !definition) return false;
  var entry = target.row.stored,
    journal = createMutationJournal(),
    text = String(value == null ? '' : value),
    filter = definition.type === 'filter' ? definition.set(target.official.characterFilter || [], text) : null;
  if (filter === undefined) return false;
  journal.capture(entry);
  if (!objectRecord(entry._raw)) entry._raw = {};
  if (filter) {
    entry.characterFilter = wbCharacterFilter(filter);
    entry._raw.characterFilter = cloneData(entry.characterFilter || []);
    await cardFrontendPersistLorebook(target.category, journal);
    return true;
  }
  var next = (HOST_WRITE_STSCRIPT_FIELD_PARSERS[definition.type] || HOST_WRITE_STSCRIPT_FIELD_PARSERS.string)(text);
  if (definition.type === 'role') entry.role = next === 1 ? 'user' : next === 2 ? 'assistant' : 'system';
  else entry[definition.stored] = next;
  if (definition.type === 'position') entry.position = WB_POSITION_BY_INDEX[next] || 'before_char';
  entry._raw[String(field || 'content')] = cloneData(definition.type === 'disabled' ? !entry.enabled : next);
  await cardFrontendPersistLorebook(target.category, journal);
  return true;
}
async function hostWriteCreateStscriptWorldbookEntry(file, key, content) {
  var category = hostWriteWorldbookCategory(file, false);
  if (!category) return '';
  var journal = createMutationJournal(),
    used = new Set(
      cardFrontendWorldbookRows(category).map(function (row) {
        return row.uid;
      })
    ),
    newUid = 0;
  while (used.has(newUid)) newUid++;
  journal.splice(category.entries, category.entries.length, 0, [
    {
      id: String(newUid),
      keys: key ? [String(key)] : [],
      secondary_keys: [],
      comment: key ? String(key) : '',
      content: String(content == null ? '' : content),
      enabled: true,
      constant: false,
      vectorized: false,
      selective: true,
      selectiveLogic: 0,
      addMemo: !!key,
      order: 100,
      position: 'before_char',
      sourcePosition: 0,
      probability: 100,
      useProbability: true,
      depth: 4,
    },
  ]);
  await cardFrontendPersistLorebook(category, journal);
  return String(newUid);
}
// An explicit name must be free; otherwise the fallback label becomes a free slug like 'Chat Book 12'.
function hostWriteUniqueStscriptWorldbookName(proposed, fallback) {
  var explicit = proposed !== undefined && proposed !== null,
    wanted = String(
      explicit
        ? proposed
        : fallback
            .replace(/[^a-z0-9 -]/gi, '_')
            .replace(/_{2,}/g, '_')
            .slice(0, 64)
    ).trim();
  if (!wanted) wanted = 'Lorebook_' + uid();
  if (explicit && hostWriteWorldbookCategory(wanted, false)) throw new Error("世界书名称 '" + wanted + "' 已存在");
  var base = wanted,
    suffix = 2;
  while (hostWriteWorldbookCategory(wanted, false)) wanted = base + ' ' + suffix++;
  return wanted.slice(0, 64);
}
async function hostWriteGetOrCreatePersonaLorebook(live, name, create) {
  var context = cardFrontendRequireCurrent(live),
    persona = getActivePersona(context.char.id);
  if (!persona) return '';
  var existing = String(persona.lorebook || '');
  if (existing) return existing;
  if (!create) return '';
  var wanted = hostWriteUniqueStscriptWorldbookName(name, 'Persona Book ' + String(persona.name || '')),
    before = persona.lorebook;
  await hostWriteCreateWorldbook(wanted, [], false);
  persona.lorebook = wanted;
  try {
    await saveData('personas', { urgent: true });
  } catch (error) {
    if (before == null) delete persona.lorebook;
    else persona.lorebook = before;
    await hostWriteDeleteWorldbook(wanted);
    throw error;
  }
  return wanted;
}
// The character and bound books /getcharbook resolves; `create` writes only when a character has none of that type.
function hostWriteCharLorebookLookup(identifier, type, current) {
  var char = hostWriteCharacter(identifier, current);
  type = String(type || 'primary')
    .trim()
    .toLowerCase();
  if (!['primary', 'additional', 'all'].includes(type)) type = 'primary';
  if (!char) return { char: null, type: type, books: [] };
  var bindings = hostWriteCharLorebooks(char),
    books = [];
  if ((type === 'primary' || type === 'all') && bindings.primary) books.push(bindings.primary);
  if (type === 'additional' || type === 'all') books = books.concat(bindings.additional || []);
  books = books.filter(function (item, index, rows) {
    return item && rows.indexOf(item) === index;
  });
  return { char: char, type: type, books: books };
}
async function hostWriteGetOrCreateCharLorebooks(live, identifier, type, name, create) {
  var lookup = hostWriteCharLorebookLookup(identifier, type, cardFrontendRequireCurrent(live).char),
    char = lookup.char,
    books = lookup.books;
  type = lookup.type;
  if (!char) return '';
  if (create && !books.length) {
    var wanted = hostWriteUniqueStscriptWorldbookName(name, 'Character Book ' + String(char.name || ''));
    await hostWriteCreateWorldbook(wanted, [], false);
    var patch = type === 'additional' ? { additional: [wanted] } : { primary: wanted };
    await hostWriteSetCharLorebooks(live, patch, char);
    books.push(wanted);
  }
  return type === 'primary' ? String(books[0] || '') : JSON.stringify(books);
}
async function hostWriteSetStscriptGlobalWorldbooks(names, state, silent) {
  var wanted = (Array.isArray(names) ? names : []).map(function (item) {
      return String(item).trim().toLowerCase();
    }),
    current = hostWriteLorebookSettings().selected_global_lorebooks,
    next = current.slice();
  if (!wanted.length) next = [];
  else
    wanted.forEach(function (lower) {
      var category = hostWriteWorldbookCategories().find(function (row) {
        return String((row && row.name) || '').toLowerCase() === lower;
      });
      if (!category) {
        if (!silent) toast('未找到世界书：' + lower, 'err');
        return;
      }
      var name = String(category.name || ''),
        index = next.indexOf(name),
        enabled = index >= 0,
        shouldEnable = state === 'toggle' ? !enabled : state !== 'off';
      if (shouldEnable && !enabled) next.push(name);
      if (!shouldEnable && enabled) next.splice(index, 1);
    });
  await hostWriteRebindGlobalWorldbooks(next);
  hostWriteRenderWorldbook({ render: 'immediate' });
  return '';
}
function hostWriteStscriptVectorValue(name) {
  var settings = worldBookSettings();
  if (name === 'vector-chats-state') return D.settings.vectorChatsEnabled !== false;
  if (name === 'vector-worldinfo-state') return settings.vectorEnabled;
  if (name === 'vector-query') return memoryV5Number(D.settings.memoryQueryMessageLimit, 4, 8, 6);
  if (name === 'vector-max-entries') return settings.vectorMaxEntries;
  if (name === 'vector-threshold') return settings.vectorScoreThreshold;
  return undefined;
}
async function hostWriteSetStscriptVectorValue(name, value) {
  var journal = createMutationJournal(),
    sections = [];
  journal.capture(D.worldBook, ['vector_enabled', 'vector_max_entries', 'vector_score_threshold'], true);
  journal.capture(D.settings, ['vectorChatsEnabled', 'memoryQueryMessageLimit'], true);
  if (name === 'vector-chats-state') {
    D.settings.vectorChatsEnabled = value === true;
    sections.push('meta');
  } else if (name === 'vector-worldinfo-state') {
    D.worldBook.vector_enabled = value === true;
    sections.push('worldbook');
  } else if (name === 'vector-query') {
    D.settings.memoryQueryMessageLimit = memoryV5Number(value, 4, 8, 6);
    sections.push('meta');
  } else if (name === 'vector-max-entries') {
    D.worldBook.vector_max_entries = Number(value);
    sections.push('worldbook');
  } else if (name === 'vector-threshold') {
    D.worldBook.vector_score_threshold = Number(value);
    sections.push('worldbook');
  }
  journal.seal();
  try {
    await saveData(sections.length === 1 ? sections[0] : sections, { urgent: true });
  } catch (error) {
    journal.rollback();
    throw error;
  }
  return hostWriteStscriptVectorValue(name);
}
function hostWriteComparableName(value) {
  return String(value == null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
function hostWriteFindStscriptRegex(name, char) {
  var wanted = hostWriteComparableName(name);
  return effectiveRegexScriptRows(char).find(function (row) {
    var normalized = normalizeRegexScriptRecord(row.script);
    return hostWriteComparableName(normalized && normalized.name) === wanted;
  });
}
function hostWriteStscriptRegexState(name, char) {
  var row = hostWriteFindStscriptRegex(name, char);
  if (!row) return null;
  var normalized = normalizeRegexScriptRecord(row.script);
  return normalized && normalized.enabled !== false;
}
async function hostWriteToggleStscriptRegex(name, state, char) {
  var row = hostWriteFindStscriptRegex(name, char);
  if (!row) return '';
  var script = row.script,
    journal = createMutationJournal(),
    current = hostWriteStscriptRegexState(name, char),
    enabled = state === 'toggle' ? !current : state === 'on',
    section = regexScriptSection(row.scope),
    syncPreset = function () {
      if (row.scope === 'preset') completionPresetSyncHostWrite('in_use');
    };
  journal.capture(script, ['enabled', 'disabled'], true);
  if (hostWriteOwn(script, 'enabled') || !hostWriteOwn(script, 'disabled')) script.enabled = enabled;
  else script.disabled = !enabled;
  journal.seal();
  try {
    syncPreset();
    await saveData(section, { urgent: true });
  } catch (error) {
    journal.rollback();
    syncPreset();
    throw error;
  }
  hostWriteRefreshRegexDisplay(char);
  var normalized = normalizeRegexScriptRecord(script);
  return String((normalized && normalized.name) || name);
}
async function hostWriteSelectStscriptRegexPreset(name) {
  var wanted = String(name == null ? '' : name).trim();
  if (!wanted) {
    var selected = regexPresetSelected();
    return String((selected && selected.id) || '');
  }
  return regexPresetApply(wanted, getChar());
}

function hostWriteScriptTree(scope, char, create) {
  if (scope === 'global') {
    var script = hostWriteRecordAt(D.settings, ['tavernHelperExtensionSettings', 'tavern_helper', 'script'], create);
    return { rows: script ? hostWriteArrayAt(script, 'scripts', create) : [], section: 'meta' };
  }
  if (scope !== 'preset' && scope !== 'character') throw new Error('脚本树作用域无效：' + scope);
  if (scope === 'character' && create && !objectRecord(char.extensions)) char.extensions = {};
  var container = cardScriptTavernHelperContainer(
    scope === 'preset' ? hostWritePresetExtensions('in_use', create) : char.extensions,
    create
  );
  return { rows: (container && container.rows) || [], section: scope === 'preset' ? 'meta' : 'characters' };
}
// Visit scripts in global, preset, character, world book order, with the index within each flattened tree. Only the
// books whose scripts the user allowed count. A book's script is left out when one with its id runs already, and a
// disabled one when any other has its id.
function hostWriteForEachScriptRecord(char, scope, visit) {
  var ids = new Set(),
    isOn = function (record) {
      return record.node.enabled === true && !record.folderOff;
    };
  ['global', 'preset', 'character'].forEach(function (type) {
    if (scope && scope !== type) return;
    var tree = hostWriteScriptTree(type, char, false);
    hostWriteFlattenScripts(tree.rows, type, tree.section, []).forEach(function (record, index) {
      if (isOn(record)) ids.add(String(record.node.id || ''));
      visit(record, index, type);
    });
  });
  if ((scope && scope !== 'worldbook') || !char || !(D.worldBook.categories || []).some(worldBookScriptsAllowed))
    return;
  var records = getEffectiveWBCategories(char.id)
    .filter(worldBookScriptsAllowed)
    .flatMap(function (category) {
      return hostWriteFlattenScripts(worldBookScriptTrees(category), 'worldbook', 'worldbook', []).map(
        function (record, index) {
          return Object.assign(record, { index: index, worldbook: String(category.name || '') });
        }
      );
    });
  records
    .filter(isOn)
    .concat(
      records.filter(function (record) {
        return !isOn(record);
      })
    )
    .forEach(function (record) {
      var id = String(record.node.id || '');
      if (!id || ids.has(id)) return;
      ids.add(id);
      visit(record, record.index, 'worldbook');
    });
}
function hostWriteScriptButtonRows(buttons) {
  return (Array.isArray(buttons) ? buttons : []).map(function (item) {
    var copy = objectRecord(item) ? cloneData(item) : { name: String(item || '') };
    copy.name = String(copy.name || '');
    copy.visible = copy.visible !== false;
    return copy;
  });
}
function hostWriteNormalizeScriptNode(value) {
  var outer = objectRecord(value) || {},
    row = hostWriteScriptPayload(outer) || {},
    wrapped = row !== outer,
    type = String(row.type || 'script') === 'folder' ? 'folder' : 'script',
    result = copyRecordTree(row);
  result.type = type;
  result.id = String(result.id || uid());
  result.name = String(result.name || '');
  result.enabled = result.enabled === true;
  if (type === 'folder')
    result.scripts = (Array.isArray(result.scripts) ? result.scripts : []).map(hostWriteNormalizeScriptNode);
  else {
    result.content = String(result.content != null ? result.content : result.code || '');
    result.info = String(result.info || '');
    result.data = objectRecord(result.data) ? result.data : {};
    var button = objectRecord(result.button) || {};
    result.button = { enabled: button.enabled !== false, buttons: hostWriteScriptButtonRows(button.buttons) };
    result.export_with = objectRecord(result.export_with) ? result.export_with : { data: true, button: true };
  }
  if (!wrapped) return result;
  var stored = copyRecordTree(outer);
  stored.value = result;
  return stored;
}
function hostWriteFindScript(char, id, scope) {
  var matches = [];
  hostWriteForEachScriptRecord(char, scope, function (row) {
    if (String((row.node && row.node.id) || '') === String(id || '')) matches.push(row);
  });
  if (matches.length > 1) {
    // The one that runs is the one that asks.
    var running = matches.filter(function (row) {
      return row.node.enabled === true && !row.folderOff;
    });
    if (running.length) matches = running;
  }
  if (matches.length > 1) throw new Error("脚本 id '" + String(id || '') + "' 不唯一");
  return matches[0] || null;
}
function cardFrontendAllScriptRows(char) {
  var rows = [];
  hostWriteForEachScriptRecord(char, '', function (record, index, scope) {
    var normalized = hostWriteNormalizeScriptNode(record.node),
      node = hostWriteScriptPayload(normalized);
    if (!node || node.type !== 'script') return;
    rows.push({
      id: node.id,
      name: node.name,
      type: 'script',
      enabled: node.enabled === true && !record.folderOff,
      content: node.content,
      data: node.data,
      button: node.button,
      info: node.info,
      scope: scope,
      worldbook: record.worldbook || null,
      source: record.worldbook ? '世界书「' + record.worldbook + '」' : scope + '.tavern_helper.scripts',
      index: index,
    });
  });
  return rows;
}
function hostWriteReplaceScriptRows(rows, entries, journal) {
  hostWriteReplaceRows(
    rows,
    entries,
    journal,
    function (row) {
      return String((hostWriteScriptPayload(row) || {}).id);
    },
    function (old, entry) {
      var before = hostWriteScriptPayload(old),
        next = hostWriteScriptPayload(entry);
      if (before && next && Array.isArray(before.scripts) && Array.isArray(next.scripts)) {
        hostWriteReplaceScriptRows(before.scripts, next.scripts, journal);
        next.scripts = before.scripts;
      }
      return journal.replaceRecord(old, entry);
    }
  );
}
function hostWriteSaveScript(live, section, scope, journal) {
  var syncPreset = function () {
      if (scope === 'preset') completionPresetSyncHostWrite('in_use');
    },
    char;
  journal.seal();
  syncPreset();
  char = cardFrontendCharacter(live);
  if (section)
    Promise.resolve()
      .then(function () {
        return saveData(section);
      })
      .catch(function (error) {
        journal.rollback();
        syncPreset();
        if (char) {
          invalidateCardScriptStack(char);
          syncCardScriptLibrary(char);
        }
        cardFrontendSettingsSaveFailed(error);
      });
  if (char) invalidateCardScriptStack(char);
}
function hostWriteCallScript(live, args) {
  return hostWriteFindScript(
    cardFrontendRequireCurrent(live).char,
    String((args && args.scriptId) || ''),
    String((args && args.scope) || '')
  );
}
function hostWriteScriptInfo(live, args) {
  var script = hostWriteCallScript(live, args);
  if (!script) return '';
  if (hostWriteOwn(args, 'value')) {
    var journal = createMutationJournal();
    journal.capture(script.node, ['info'], true);
    script.node.info = String(args.value || '');
    hostWriteSaveScript(live, script.section, script.scope, journal);
  }
  return String(script.node.info || '');
}
function hostWriteScriptButtons(live, args) {
  var script = hostWriteCallScript(live, args);
  if (!script) return [];
  if (hostWriteOwn(args, 'buttons')) {
    var journal = createMutationJournal();
    journal.capture(script.node, ['button'], true);
    var button = objectRecord(script.node.button) || { enabled: true };
    journal.capture(button, ['buttons'], true);
    button.buttons = hostWriteScriptButtonRows(args.buttons);
    script.node.button = button;
    hostWriteSaveScript(live, script.section, script.scope, journal);
  }
  return cloneData(
    objectRecord(script.node.button) && Array.isArray(script.node.button.buttons) ? script.node.button.buttons : []
  );
}
function hostWriteAllEnabledButtons(char) {
  var out = {};
  hostWriteForEachScriptRecord(char, '', function (record) {
    var node = record.node,
      buttons = objectRecord(node.button);
    if (node.enabled !== true || record.folderOff || !buttons || buttons.enabled === false) return;
    var rows = (buttons.buttons || [])
      .filter(function (button) {
        return button && button.visible !== false;
      })
      .map(function (button) {
        return {
          button_id: String(node.id || '') + '_' + hostWriteStringHash(String(button.name || '')),
          button_name: String(button.name || ''),
        };
      });
    if (rows.length) out[String(node.id || '')] = rows;
  });
  return out;
}

function hostWriteRegexRaw(option, char, create) {
  option = objectRecord(option) || {};
  var type = String(option.type || '');
  if (!type) return null;
  if (type === 'global')
    return { rows: hostWriteArrayAt(D.settings, 'regexScripts', create), section: 'meta', type: type, viewer: char };
  if (type === 'character') {
    var owner = hostWriteCharacter(option.name, char);
    if (!owner) throw new Error("未能找到角色 '" + String(option.name || 'current') + "'");
    return { rows: hostWriteArrayAt(owner, 'regexScripts', create), section: 'characters', type: type, owner: owner };
  }
  if (type !== 'preset') throw new Error('Regex 作用域无效：' + type);
  var name = String(option.name || 'in_use'),
    extensions = hostWritePresetExtensions(name, create);
  if (!extensions) {
    if (create) throw new Error("预设 '" + name + "' 不存在");
    return { missing: true, rows: [], section: '', type: type };
  }
  return {
    rows: hostWriteArrayAt(extensions, 'regex_scripts', create),
    section: 'meta',
    type: type,
    extensions: extensions,
  };
}
// Deliberate deviation chosen by the user: a card sees the user's global rows plus the rows its
// own character's scripts wrote, and what it writes to the global table belongs to that character.
function hostWriteRegexVisibleRows(store) {
  if (store.type !== 'global') return store.rows || [];
  return store.rows.filter(function (row) {
    return regexScriptGlobalVisibleTo(row, store.viewer);
  });
}
function hostWriteRegexStoredRaw(value) {
  var row = objectRecord(value) || {},
    normalized = hostWriteOwn(row, 'raw') && hostWriteOwn(row, 'targetUser') && hostWriteOwn(row, 'applyDisplay');
  return normalized ? exportRegexScriptRecord(row) : cloneData(row);
}
function hostWriteRegexOfficial(raw) {
  var exported = hostWriteRegexStoredRaw(raw),
    official = presetRegexToHelper(exported),
    rawKnown = {
      id: 1,
      scriptName: 1,
      disabled: 1,
      runOnEdit: 1,
      findRegex: 1,
      trimStrings: 1,
      replaceString: 1,
      placement: 1,
      substituteRegex: 1,
      minDepth: 1,
      maxDepth: 1,
      markdownOnly: 1,
      promptOnly: 1,
      name: 1,
      find: 1,
      replacement: 1,
      targetUser: 1,
      targetAssistant: 1,
      targetWorldBook: 1,
      applyDisplay: 1,
      applySend: 1,
      enabled: 1,
      imported: 1,
      raw: 1,
    };
  Object.keys(objectRecord(exported) || {}).forEach(function (key) {
    if (!rawKnown[key] && hostWriteSafeKey(key)) official[key] = cloneData(exported[key]);
  });
  return official;
}
function hostWriteGetRegexes(live, option) {
  var char = cardFrontendRequireCurrent(live).char;
  if (option && option.type) {
    var store = hostWriteRegexRaw(option, char, false);
    return hostWriteRegexVisibleRows(store).map(hostWriteRegexOfficial);
  }
  var legacy = objectRecord(option) || {},
    scope = String(legacy.scope || 'all'),
    state = String(legacy.enable_state || 'all'),
    rows = [];
  ['global', 'character'].forEach(function (type) {
    if (scope === 'all' || scope === type)
      rows = rows.concat(
        hostWriteRegexVisibleRows(hostWriteRegexRaw({ type: type }, char, false)).map(function (row) {
          return Object.assign(hostWriteRegexOfficial(row), { scope: type });
        })
      );
  });
  if (!['all', 'global', 'character'].includes(scope) || !['all', 'enabled', 'disabled'].includes(state))
    throw new Error('Regex 旧式筛选参数无效');
  return state === 'all'
    ? rows
    : rows.filter(function (row) {
        return row.enabled === (state === 'enabled');
      });
}
function hostWriteRegexPlacement(source) {
  return { user_input: 1, ai_output: 2, slash_command: 3, world_info: 5, reasoning: 6 }[String(source || '')];
}
function hostWriteRegexSourceAllows(source, placement) {
  var raw = hostWriteRegexStoredRaw(source),
    values = regexScriptPlacementValues(raw && raw.placement),
    normalized = normalizeRegexScriptRecord(source);
  if (values.length) return values.includes(placement);
  if (placement === 1) return normalized.targetUser === true;
  if (placement === 2) return normalized.targetAssistant === true;
  if (placement === 5) return normalized.targetWorldBook === true;
  return false;
}
function hostWriteRegexDestinationAllows(source, destination) {
  var markdown = regexScriptOfficialPhaseFlag(source, 'markdownOnly'),
    prompt = regexScriptOfficialPhaseFlag(source, 'promptOnly');
  if (destination === 'display') return markdown;
  if (destination === 'prompt') return prompt;
  return !markdown && !prompt;
}
function hostWriteRegexMacroState(char, session, depth) {
  var state = bindCharacterMacroSession(createCharacterMacroState(), session, { commit: false });
  state.messages = session && Array.isArray(session.msgs) ? session.msgs : [];
  state.messageId =
    typeof depth === 'number' ? Math.max(0, state.messages.length - depth - 1) : Math.max(0, state.messages.length - 1);
  state.lastMessageId = state.messageId;
  state.input = $('send_textarea') ? $('send_textarea').value : '';
  return state;
}
// `macros` holds the context's character and macro state and the character_name override's pair; the
// override expands the capture-group trims, the context expands the replacement.
function hostWriteRegexReplaceSync(text, source, macros) {
  var char = macros.char,
    plan = regexScriptPlan(source),
    script = plan.script,
    find = script.substituteRegex ? regexScriptFindSource(script, char) : script.findRegex,
    safety = regexScriptSafety(find);
  if (!script.enabled || !safety.valid || !text) return text;
  var regex = new RegExp(safety.pattern, safety.flags);
  return String(text).replace(regex, function () {
    var args = Array.from(arguments),
      replacement = String(script.replaceString || '')
        .replace(/{{match}}/gi, '$0')
        .replace(/\$(\d+)|\$<([^>]+)>/g, function (_, number, name) {
          var value = number
            ? args[Number(number)]
            : args[args.length - 1] && typeof args[args.length - 1] === 'object'
              ? args[args.length - 1][name]
              : undefined;
          if (value == null || value === '') return '';
          var trims = (script.trimStrings || []).map(function (trim) {
            return replaceCharacterMacros(
              String(trim),
              macros.overrideChar,
              regexScriptUserName(char),
              macros.overrideState
            );
          });
          return regexScriptFilterGroup(value, trims);
        });
    return replaceCharacterMacros(replacement, char, regexScriptUserName(char), macros.state);
  });
}
function formatRegexedStringForContext(char, session, args) {
  var text = String((args && args.text) || ''),
    source = String((args && args.source) || ''),
    destination = String((args && args.destination) || ''),
    option = objectRecord(args && args.option) || {},
    placement = hostWriteRegexPlacement(source),
    depth = typeof option.depth === 'number' && Number.isFinite(option.depth) ? option.depth : undefined,
    macros = { char: char, state: hostWriteRegexMacroState(char, session, depth) },
    overrideName = option.character_name == null ? '' : String(option.character_name);
  macros.overrideChar = overrideName
    ? Object.assign({}, char, { name: overrideName, nickname: overrideName, localizedName: overrideName })
    : char;
  macros.overrideState = hostWriteRegexMacroState(macros.overrideChar, session, depth);
  if (placement !== undefined)
    effectiveRegexScriptRows(char).forEach(function (row) {
      if (row.scope === 'character' && !cardRegexesEnabled(char)) return;
      if (
        !hostWriteRegexSourceAllows(row.script, placement) ||
        !hostWriteRegexDestinationAllows(row.script, destination)
      )
        return;
      var script = normalizeRegexScriptRecord(row.script);
      if (!regexScriptDepthAllows(script, depth)) return;
      text = hostWriteRegexReplaceSync(text, row.script, macros);
    });
  text = replaceCharacterMacros(text, macros.overrideChar, regexScriptUserName(char), macros.overrideState);
  var role = {
      user_input: 'user',
      ai_output: 'assistant',
      slash_command: 'system',
      world_info: 'system',
      reasoning: 'system',
    }[source],
    messageId =
      args && args.messageId != null
        ? args.messageId
        : depth === undefined
          ? undefined
          : (session && Array.isArray(session.msgs) ? session.msgs.length : 0) - depth - 1;
  return String(cardFrontendApplyMacroLikes(text, { role: role, message_id: messageId }));
}
function hostWriteFormatRegexedString(live, args) {
  var context = cardFrontendRequireCurrent(live);
  return formatRegexedStringForContext(context.char, context.session, args);
}
async function hostWriteReplaceRegexes(live, regexes, option, transaction) {
  var context = cardFrontendRequireCurrent(live),
    char = context.char,
    rows = Array.isArray(regexes) ? regexes : [];
  if (!option || !option.type) {
    var scope = String((option && option.scope) || 'all');
    if (!['all', 'global', 'character'].includes(scope)) throw new Error('Regex 旧式替换作用域无效：' + scope);
    // 'all' sorts the rows by their own scope: global rows to the global table, the rest to the character.
    var scoped = function (type) {
        if (scope === type) return rows;
        return rows.filter(function (row) {
          return (String((row && row.scope) || '') === 'global') === (type === 'global');
        });
      },
      globals = scoped('global'),
      characters = scoped('character'),
      combined = { journal: createMutationJournal(), stores: [] };
    try {
      if (scope === 'all' || scope === 'global')
        await hostWriteReplaceRegexes(live, globals, { type: 'global' }, combined);
      if (scope === 'all' || scope === 'character')
        await hostWriteReplaceRegexes(live, characters, { type: 'character' }, combined);
      await hostWritePersistRegexes(char, combined);
    } catch (error) {
      combined.journal.rollback();
      throw error;
    }
    return;
  }
  var pending = transaction || { journal: createMutationJournal(), stores: [] };
  if (option.type === 'preset') completionPresetCaptureDefaultExtensions(pending.journal);
  var store = hostWriteRegexRaw(option, char, true);
  if (store.missing) return;
  var visibleRows = hostWriteRegexVisibleRows(store),
    existingById = Object.create(null);
  visibleRows.forEach(function (row) {
    existingById[String(hostWriteRegexOfficial(row).id || '')] = row;
  });
  var converted = rows.map(function (row) {
    var copy = cloneData(objectRecord(row) || {});
    if (!String(copy.script_name || '')) copy.script_name = '未命名-' + String(copy.id || '');
    var existing = existingById[String(copy.id || '')],
      base = existing ? hostWriteRegexStoredRaw(existing) : {},
      raw = presetRegexToRaw(copy),
      known = {
        id: 1,
        script_name: 1,
        enabled: 1,
        find_regex: 1,
        trim_strings: 1,
        replace_string: 1,
        source: 1,
        destination: 1,
        run_on_edit: 1,
        min_depth: 1,
        max_depth: 1,
        substitute_regex: 1,
        scope: 1,
      };
    if (existing && !hostWriteOwn(copy, 'substitute_regex')) delete raw.substituteRegex;
    else if (hostWriteOwn(copy, 'substitute_regex')) raw.substituteRegex = copy.substitute_regex;
    base = Object.assign(objectRecord(base) || {}, raw);
    Object.keys(copy).forEach(function (key) {
      if (!known[key] && hostWriteSafeKey(key)) base[key] = cloneData(copy[key]);
    });
    if (store.type === 'preset') return base;
    // The written row keeps its full raw evidence; only a row that came in with a card keeps the
    // imported mark, and a global row keeps its owner or, when new, belongs to this character. A
    // row the table write hands back unchanged stays exactly as stored.
    var record = normalizeRegexScriptRecord(Object.assign({}, base, { raw: cloneData(base) })),
      owner = store.type === 'global' ? (existing ? regexScriptGlobalOwnerId(existing) : String(char.id || '')) : '';
    record.imported = !!existing && normalizeRegexScriptRecord(existing).imported === true;
    delete record.ownerCharacterId;
    if (owner) record.ownerCharacterId = owner;
    if (existing && JSON.stringify(hostWriteRegexOfficial(record)) === JSON.stringify(hostWriteRegexOfficial(existing)))
      return existing;
    return record;
  });
  if (store.type === 'global') {
    // Rows this character cannot see keep their slots; the visible slots take the new rows in
    // order and any extra rows follow at the end.
    var queue = converted.slice(),
      merged = [];
    store.rows.forEach(function (row) {
      if (!regexScriptGlobalVisibleTo(row, char)) merged.push(row);
      else if (queue.length) merged.push(queue.shift());
    });
    converted = merged.concat(queue);
  }
  hostWriteReplaceRows(store.rows, converted, pending.journal, regexScriptGlobalSlot);
  pending.journal.seal();
  pending.stores.push({ store: store, name: String(option.name || 'in_use') });
  if (!transaction) await hostWritePersistRegexes(char, pending);
}
function hostWriteSyncRegexPresets(pending) {
  pending.stores.forEach(function (entry) {
    if (entry.store.type === 'preset') completionPresetSyncHostWrite(entry.name);
  });
}
function hostWriteRefreshRegexDisplay(char) {
  invalidateRegexScriptRuntimeCache();
  invalidateCardScriptDisplayCache(char);
  renderChat();
}
async function hostWritePersistRegexes(char, pending) {
  hostWriteSyncRegexPresets(pending);
  var sections = new Set();
  pending.stores.forEach(function (entry) {
    var store = entry.store;
    sections.add(store.section);
  });
  try {
    await saveData(sections.size === 1 ? Array.from(sections)[0] : Array.from(sections));
  } catch (error) {
    pending.journal.rollback();
    hostWriteSyncRegexPresets(pending);
    throw error;
  }
  hostWriteRefreshRegexDisplay(char);
}
function hostWriteReplaceScriptTrees(live, args, char) {
  var scope = String((args && args.option && args.option.type) || ''),
    journal = createMutationJournal();
  if (scope === 'preset') completionPresetCaptureDefaultExtensions(journal);
  var tree = hostWriteScriptTree(scope, char, true);
  hostWriteReplaceScriptRows(
    tree.rows,
    (Array.isArray(args && args.trees) ? args.trees : []).map(hostWriteNormalizeScriptNode),
    journal
  );
  hostWriteSaveScript(live, tree.section, scope, journal);
  Promise.resolve().then(function () {
    syncCardScriptLibrary(char);
  });
}
function hostWriteBookRows(name) {
  return cardFrontendWorldbookRows(hostWriteWorldbookCategory(name, true));
}

// Calls answered before the current-chat check, in the order they claim names.
var HOST_WRITE_FACADE_CALLS = {
  facadeSetPrompt: (live, args) => hostFacadeSetPrompt(live, args.args),
  facadeVariable: (live, args) => hostFacadeVariable(live, args),
  facadeUpdateMetadata: (live, args) => hostFacadeUpdateMetadata(live, args.value, args.reset),
  facadeValue: (live, args) => hostFacadeValue(live, args.key),
  facadeAction: (live, args) => hostFacadeAction(live, args.name, args.args),
  mvuCall: (live, args) => hostMvuCall(live, args.name, args.args),
};
// TavernHelper calls on the current chat; the lorebook names are TavernHelper's older aliases.
var HOST_WRITE_CALLS = {
  getChatMessages: (live, args, context) => hostWriteGetChatMessages(context.char, context.session, args),
  // The page's Mvu belongs to the script library: until that has got to the open chat, it answers for another.
  isMvuDataReady: (live, args, context) => cardScriptLibraryInChat() && hostWriteIsMvuDataReady(context.session),
  setChatMessages: (live, args) => hostWriteSetChatMessages(live, args),
  setChatMessage: (live, args) => hostWriteSetChatMessage(live, args),
  createChatMessages: (live, args, context) =>
    live.kind === 'library'
      ? hostWriteCreateChatMessages(live, args)
      : cardScriptLibraryAwaitOpening(context.session).then(() => hostWriteCreateChatMessages(live, args)),
  deleteChatMessages: (live, args) => hostWriteDeleteChatMessages(live, args),
  rotateChatMessages: (live, args) => hostWriteRotateChatMessages(live, args),
  getVariables: (live, args) => {
    var option = hostWriteScriptVariableOption(live, args && args.option);
    return option === null && args && args.option ? {} : hostWriteGetVariables(live, option);
  },
  getVariableTarget: (live, args) => hostWriteHeldVariableOption(live, args && args.option),
  getAllVariables: (live, args) => hostWriteGetAllVariables(live, (args && args.option) || {}),
  replaceVariables: (live, args) => {
    var option = hostWriteScriptVariableOption(live, args && args.option, true);
    if (option !== null || !(args && args.option)) hostWriteReplaceVariables(live, args && args.value, option);
  },
  getLorebookSettings: () => hostWriteLorebookSettings(),
  setLorebookSettings: (live, args) => hostWriteSetLorebookSettings(live, args && args.value),
  getLorebooks: () => hostWriteWorldbookNames(),
  getWorldbookNames: () => hostWriteWorldbookNames(),
  getGlobalWorldbookNames: () => hostWriteLorebookSettings().selected_global_lorebooks,
  rebindGlobalWorldbooks: (live, args) => hostWriteRebindGlobalWorldbooks(args && args.names),
  getCharLorebooks: (live, args, context) => HOST_WRITE_CALLS.getCharWorldbookNames(live, args, context),
  getCharWorldbookNames: (live, args, context) => {
    var owner = hostWriteCharacter(args && args.name, context.char);
    if (!owner && args && args.name !== 'current') throw new Error("未找到角色 '" + String(args && args.name) + "'");
    return hostWriteCharLorebooks(owner || context.char);
  },
  getCurrentCharPrimaryLorebook: (live, args, context) => hostWriteCharLorebooks(context.char).primary,
  setCurrentCharLorebooks: (live, args) => hostWriteSetCharLorebooks(live, args && args.value),
  rebindCharWorldbooks: (live, args) => hostWriteSetCharLorebooks(live, args && args.value),
  getChatLorebook: (live, args, context) => hostWriteChatLorebook(context.session),
  getChatWorldbookName: (live, args, context) => hostWriteChatLorebook(context.session),
  setChatLorebook: (live, args) => hostWriteSetChatLorebook(live, args && args.name),
  rebindChatWorldbook: (live, args) => hostWriteSetChatLorebook(live, args && args.name),
  getOrCreateChatLorebook: (live, args) => hostWriteGetOrCreateChatLorebook(live, args && args.name),
  getOrCreateChatWorldbook: (live, args) => hostWriteGetOrCreateChatLorebook(live, args && args.name),
  createLorebook: (live, args) => hostWriteCreateWorldbook(args && args.name, [], false),
  deleteLorebook: (live, args) => hostWriteDeleteWorldbook(args && args.name),
  deleteWorldbook: (live, args) => hostWriteDeleteWorldbook(args && args.name),
  createWorldbook: (live, args) =>
    hostWriteCreateWorldbook(args && args.name, args && args.entries, false, args && args.option),
  createOrReplaceWorldbook: (live, args) =>
    hostWriteCreateWorldbook(args && args.name, args && args.entries, true, args && args.option),
  getWorldbook: (live, args) => hostWriteBookRows(args && args.name).map(cardFrontendWorldbookEntry),
  getLorebookEntries: (live, args) =>
    cardFrontendLorebookFilter(
      hostWriteBookRows(args && args.name).map(cardFrontendLorebookEntry),
      args && args.option
    ),
  replaceWorldbook: (live, args) =>
    hostWriteCreateWorldbook(args && args.name, args && args.entries, true, args && args.option).then(() => undefined),
  updateWorldbookWith: (live, args) =>
    Promise.resolve(args && args.entries).then((entries) =>
      hostWriteCreateWorldbook(args && args.name, entries, true, args && args.option).then(() =>
        hostWriteBookRows(args && args.name).map(cardFrontendWorldbookEntry)
      )
    ),
  replaceLorebookEntries: (live, args) => hostWriteReplaceLorebook(args && args.name, args && args.entries),
  updateLorebookEntriesWith: (live, args) =>
    hostWriteReplaceLorebook(args && args.name, args && args.entries).then(() =>
      hostWriteBookRows(args && args.name).map(cardFrontendLorebookEntry)
    ),
  createLorebookEntries: (live, args) => cardFrontendWriteLorebook('createLorebookEntries', args),
  setLorebookEntries: (live, args) => cardFrontendWriteLorebook('setLorebookEntries', args),
  deleteLorebookEntries: (live, args) => cardFrontendWriteLorebook('deleteLorebookEntries', args),
  getScriptTrees: (live, args, context) =>
    cloneData(hostWriteScriptTree(String((args && args.option && args.option.type) || ''), context.char, false).rows),
  replaceScriptTrees: (live, args, context) => hostWriteReplaceScriptTrees(live, args, context.char),
  getScriptButtons: (live, args) => hostWriteScriptButtons(live, args),
  replaceScriptButtons: (live, args) => {
    hostWriteScriptButtons(live, args);
  },
  getScriptInfo: (live, args) => hostWriteScriptInfo(live, args),
  replaceScriptInfo: (live, args) => hostWriteScriptInfo(live, args),
  getAllEnabledScriptButtons: (live, args, context) => hostWriteAllEnabledButtons(context.char),
  getTavernRegexes: (live, args) => hostWriteGetRegexes(live, args && args.option),
  isCharacterTavernRegexesEnabled: (live, args, context) => cardRegexesEnabled(context.char),
  replaceTavernRegexes: (live, args) => hostWriteReplaceRegexes(live, args && args.regexes, args && args.option),
  // A script counts depth from the last message it reads.
  formatAsTavernRegexedString: (live, args, context) => {
    var depth = objectRecord(args && args.option) ? args.option.depth : undefined;
    return hostWriteFormatRegexedString(
      live,
      Number.isFinite(depth)
        ? Object.assign({}, args, { messageId: sessionMessagesShown(context.session).length - depth - 1 })
        : args
    );
  },
};
function cardFrontendHostWriteCall(live, name, args) {
  if (typeof name === 'string' && hostWriteOwn(HOST_WRITE_FACADE_CALLS, name))
    return { handled: true, value: HOST_WRITE_FACADE_CALLS[name](live, args) };
  var displayed = hostDisplayCall(live, name, args);
  if (displayed) return displayed;
  if (name === 'registerVariableSchema')
    return { handled: true, value: hostVariableRegisterSchema(live, args.schema, args.type) };
  var delegated =
    hostPromptCall(live, name, args) || hostImportCall(live, name, args) || hostEntityCall(live, name, args);
  if (delegated) return delegated;
  var context = cardFrontendRequireCurrent(live);
  // Only selecting an existing opening candidate needs the greeting scope; that one case is declined
  // here for cardFrontendSelectOpeningMessage in 73-card-frontend.js. Plain text edits and every other
  // opening write stay on the generic host write.
  if (name === 'setChatMessage' && hostWriteIsOpeningCandidateHandoff(context.session, args)) return null;
  if (typeof name !== 'string' || !hostWriteOwn(HOST_WRITE_CALLS, name)) return null;
  return { handled: true, value: HOST_WRITE_CALLS[name](live, args, context) };
}
