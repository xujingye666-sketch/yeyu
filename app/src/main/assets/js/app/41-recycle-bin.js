// ===== Recycle bin =====
// What the user deletes by hand is kept for a while: characters, conversations, world books, presets and Risu modules. The delete
// functions work out what goes in with the collectors here and hand it to saveData, which stores it in the same
// transaction that takes it out of the library. Nothing in the bin is in D, so chats, retrieval and card scripts do not
// see it. An item says what the list shows; its content is read only to restore it (DATA_MODEL §3.1).
var RECYCLE_BIN_DAYS = 30,
  RECYCLE_BIN_NOTE = '会移到回收站，保留 ' + RECYCLE_BIN_DAYS + ' 天。',
  _recycleBinRestoring = false;
function recycleBinPut(type, name, shown, content) {
  return {
    item: Object.assign({ id: uid(), type: type, name: String(name || ''), deletedAt: Date.now() }, shown),
    content: content,
  };
}

// ----- What goes in -----
function recycledBoxSessions(box) {
  return box && Array.isArray(box.sessions) ? box.sessions : [];
}
// A character with its conversations and the books deleted with it. What stays in the library loses its tie to it, so
// the ties are noted. `version` marks a card that an update replaced: its conversations stay with the character.
function recycleCharacter(char, box, books, version) {
  var id = char.id,
    voices = objectRecord(D.settings.speech && D.settings.speech.characters) || {};
  function ids(rows, bound) {
    return (rows || [])
      .filter(function (row) {
        return bound(row).includes(id);
      })
      .map(function (row) {
        return row.id;
      });
  }
  return recycleBinPut(
    'character',
    canonicalCharacterName(char),
    { charId: id, version: !!version, chats: recycledBoxSessions(box).length },
    {
      characters: [char],
      chats: box ? { [id]: box } : {},
      books: books,
      globalBookIds: (D.worldBook.globalCategoryIds || []).slice(),
      boundBookIds: ids(D.worldBook.categories, worldBookCategoryBoundCharIds),
      personaIds: ids(D.personas, personaBoundCharIds),
      voice: voices[id] || null,
      regexScripts: (D.settings.regexScripts || []).filter(function (script) {
        return regexScriptGlobalOwnerId(script) === id;
      }),
    }
  );
}
// A conversation nobody has written in holds nothing to miss, unless a branch that is kept hangs on it.
function recycledSessionRows(rows) {
  var kept = new Set();
  rows.forEach(function (session) {
    if (
      !(session.msgs || []).some(function (message) {
        return message && message.opening !== true;
      })
    )
      return;
    for (var row = session; row && !kept.has(row); ) {
      kept.add(row);
      var parentId = row.parentSessionId;
      row = rows.find(function (candidate) {
        return candidate.id === parentId;
      });
    }
  });
  return rows.filter(function (row) {
    return kept.has(row);
  });
}
// `rows` are the conversations that go, the one the user chose first. Messages that stay and name one of them as their
// checkpoint lose that link, so it is kept here. Null when there is nothing worth keeping.
function recycleSessions(char, box, rows) {
  var kept = recycledSessionRows(rows);
  if (!kept.length) return null;
  var ids = new Set(
      kept.map(function (row) {
        return row.id;
      })
    ),
    links = [];
  box.sessions.forEach(function (session) {
    if (ids.has(session.id)) return;
    (session.msgs || []).forEach(function (message) {
      if (message && ids.has(message.checkpointSessionId))
        links.push({
          sessionId: session.id,
          seq: message.seq,
          checkpointSessionId: message.checkpointSessionId,
          checkpointName: message.checkpointName,
        });
    });
  });
  return recycleBinPut(
    'chat',
    kept[0].name,
    {
      charId: char.id,
      charName: canonicalCharacterName(char),
      messages: (kept[0].msgs || []).length,
      branches: kept.length - 1,
    },
    { chats: { [char.id]: { sessions: kept } }, links: links }
  );
}
// Everything that names the book as its own loses that name with it.
function recycleWorldBook(category) {
  var name = String(category.name || ''),
    sessions = [];
  Object.keys(D.chats || {}).forEach(function (charId) {
    recycledBoxSessions(D.chats[charId]).forEach(function (session) {
      if (String(session.tavernHelperChatLorebook || '') === name) sessions.push([charId, session.id]);
    });
  });
  return recycleBinPut(
    'worldbook',
    wbCategoryDisplayName(category),
    { entries: (category.entries || []).length },
    {
      book: category,
      global: (D.worldBook.globalCategoryIds || []).includes(category.id),
      personaIds: (D.personas || [])
        .filter(function (persona) {
          return String(persona.lorebook || '') === name;
        })
        .map(function (persona) {
          return persona.id;
        }),
      charIds: (D.characters || [])
        .filter(function (char) {
          return characterPrimaryBookName(char) === name;
        })
        .map(function (char) {
          return char.id;
        }),
      sessions: sessions,
    }
  );
}
function recyclePreset(row) {
  return recycleBinPut('preset', row.name, {}, { preset: row });
}

// Cards keep naming the module they use, so one that comes back is theirs again.
function recycleRisuModule(row) {
  return recycleBinPut('module', risuModuleName(row), {}, { risuModules: [row] });
}

// ----- What comes back -----
function recycledFreeName(name, taken) {
  var wanted = name;
  for (var count = 1; taken(wanted); count++) wanted = name + '（恢复' + (count > 1 ? ' ' + count : '') + '）';
  return wanted;
}
// What was kept may be older than the app by now, so it is brought up to date the way a start does it.
function recycledData(content) {
  return sanitizeLoadedData(
    mergeLoadedData({
      characters: content.characters || [],
      chats: content.chats || {},
      risuModules: content.risuModules || [],
      worldBook: { categories: content.books || (content.book ? [content.book] : []) },
      settings: {
        regexScripts: content.regexScripts || [],
        chatCompletionPresets: content.preset ? [content.preset] : [],
      },
    })
  );
}
function restoreRecycledBook(category, journal) {
  var worldBook = D.worldBook,
    name = uniqueWorldBookCategoryName(worldBook, category.name);
  if (
    worldBook.categories.some(function (row) {
      return row.id === category.id;
    })
  )
    category.id = 'cat_' + uid();
  category.name = name;
  journal.splice(worldBook.categories, worldBook.categories.length, 0, [category]);
}
// A card that an update replaced shares its id with the character that lives on, or that is in the bin itself, so it
// comes back under one of its own, and its books are for it alone.
function renameRecycledCharacter(data, content, char) {
  var from = char.id,
    id = 'c_' + uid();
  function own(ref) {
    if (ref && ref.charId === from) ref.charId = id;
  }
  char.id = id;
  own(char.selectedBackground);
  data.chats = data.chats[from] ? { [id]: data.chats[from] } : {};
  recycledBoxSessions(data.chats[id]).forEach(function (session) {
    own(session.lockedBackground);
  });
  data.worldBook.categories.forEach(function (book) {
    if (book.ownerCharId === from) book.ownerCharId = id;
    book.id = 'cat_' + uid();
    setWorldBookCategoryBoundCharIds(book, [id]);
  });
  data.settings.regexScripts.forEach(function (script) {
    if (regexScriptGlobalOwnerId(script) === from) script.ownerCharacterId = id;
  });
  content.personaIds = [];
  content.boundBookIds = [];
  content.globalBookIds = [];
}
async function restoreRecycledCharacter(item, content) {
  var data = recycledData(content),
    char = data.characters[0],
    journal = createMutationJournal();
  await attachStoredAvatars([char]);
  if (item.version || characterById(char.id)) renameRecycledCharacter(data, content, char);
  var pointer = characterPrimaryBookName(char),
    settings = D.settings,
    sessions = recycledBoxSessions(data.chats[char.id]),
    chatBooks = sessions.map(function (session) {
      return session.tavernHelperChatLorebook;
    });
  data.worldBook.categories.forEach(function (book, index) {
    var name = book.name,
      global = (content.globalBookIds || []).includes((content.books[index] || {}).id);
    restoreRecycledBook(book, journal);
    if (pointer && pointer === name) char.extensions.world = book.name;
    sessions.forEach(function (session, at) {
      if (chatBooks[at] === name) session.tavernHelperChatLorebook = book.name;
    });
    if (global) {
      if (!Array.isArray(D.worldBook.globalCategoryIds)) D.worldBook.globalCategoryIds = [];
      journal.splice(D.worldBook.globalCategoryIds, D.worldBook.globalCategoryIds.length, 0, [book.id]);
    }
  });
  D.worldBook.categories.forEach(function (book) {
    if (!(content.boundBookIds || []).includes(book.id)) return;
    journal.capture(book, ['boundCharIds'], true);
    setWorldBookCategoryBoundCharIds(book, worldBookCategoryBoundCharIds(book).concat([char.id]));
  });
  var persona = (D.personas || []).find(function (row) {
    return (content.personaIds || []).includes(row.id);
  });
  if (persona) setPersonaBoundCharIds(persona, personaBoundCharIds(persona).concat([char.id]), journal);
  if (content.voice && settings.speech) {
    if (!settings.speech.characters) settings.speech.characters = {};
    journal.capture(settings.speech.characters, [char.id], true);
    settings.speech.characters[char.id] = content.voice;
  }
  if (data.settings.regexScripts.length) {
    if (!Array.isArray(settings.regexScripts)) settings.regexScripts = [];
    journal.splice(settings.regexScripts, settings.regexScripts.length, 0, data.settings.regexScripts);
  }
  journal.splice(D.characters, D.characters.length, 0, [char]);
  journal.capture(D.chats, [char.id], true);
  D.chats[char.id] = data.chats[char.id] || { sessions: [], activeSid: null };
  journal.capture(D, ['currentCharId'], true);
  if (!D.currentCharId) D.currentCharId = char.id;
  journal.seal();
  await saveRestored(['meta', 'characters', 'personas', 'sessions', 'worldbook'], item, journal);
  if (data.settings.regexScripts.length) invalidateRegexScriptRuntimeCache();
  if (D.currentCharId === char.id) {
    renderChat();
    await applyCharBackground(char);
  }
  return '「' + canonicalCharacterName(char) + '」已恢复';
}
// The character a restored conversation goes to: its own, or, once that one is gone for good, one the user picks.
async function recycledChatOwner(item, items) {
  var owner = characterById(item.charId);
  if (owner) return owner;
  var deleted = items.find(function (row) {
    return row.type === 'character' && row.charId === item.charId && !row.version;
  });
  if (deleted) {
    if (!(await appConfirm('「' + deleted.name + '」也在回收站里，一起恢复？', '恢复对话', '一起恢复'))) return null;
    await restoreRecycledCharacter(deleted, await readRecycled(deleted));
    return characterById(item.charId);
  }
  if (!D.characters.length) throw new Error('原来的角色已经不在，先添加一个角色才有地方放这段对话');
  return chooseCharacter('「' + item.charName + '」已经不在了，把对话放到哪个角色？', '恢复对话');
}
async function restoreRecycledChat(item, content, items) {
  var char = await recycledChatOwner(item, items);
  if (!char) return '';
  await ensureChatBoxes([char.id]);
  var box = getSessions(char.id),
    rows = Object.values(recycledData(content).chats)[0].sessions,
    journal = createMutationJournal(),
    // Conversations whose id is taken by now get another, and what names them follows.
    renamed = new Map();
  rows.forEach(function (session) {
    var taken = box.sessions.some(function (row) {
      return row.id === session.id;
    });
    if (taken) renamed.set(session.id, uid());
  });
  function now(id) {
    return renamed.get(id) || id;
  }
  rows.forEach(function (session) {
    session.id = now(session.id);
    if (session.parentSessionId) session.parentSessionId = now(session.parentSessionId);
    (session.msgs || []).forEach(function (message) {
      if (message && message.checkpointSessionId) message.checkpointSessionId = now(message.checkpointSessionId);
    });
  });
  // The links are those of the character the conversations came from.
  (char.id === item.charId ? content.links || [] : []).forEach(function (link) {
    var session = box.sessions.find(function (row) {
        return row.id === link.sessionId;
      }),
      message =
        session &&
        session.msgs.find(function (row) {
          return row.seq === link.seq;
        });
    if (!message || message.checkpointSessionId) return;
    journal.capture(message, ['checkpointSessionId', 'checkpointName'], true);
    message.checkpointSessionId = now(link.checkpointSessionId);
    message.checkpointName = link.checkpointName;
  });
  journal.splice(box.sessions, box.sessions.length, 0, rows);
  journal.seal();
  await saveRestored('sessions', item, journal);
  if (getChar() === char) renderChat();
  return '「' + item.name + '」已恢复到「' + canonicalCharacterName(char) + '」';
}
async function restoreRecycledWorldBook(item, content) {
  // Conversations that used the book are found again, so every one is read first.
  await ensureAllChatBoxes();
  var category = recycledData(content).worldBook.categories[0],
    previous = category.name,
    journal = createMutationJournal();
  restoreRecycledBook(category, journal);
  function take(owner, field) {
    if (!owner || owner[field]) return;
    journal.capture(owner, [field], true);
    owner[field] = category.name;
  }
  // A place that names the book still keeps its name when the book had to take another.
  (D.personas || []).forEach(function (persona) {
    if (content.personaIds.includes(persona.id)) take(persona, 'lorebook');
  });
  D.characters.forEach(function (char) {
    if (content.charIds.includes(char.id)) take(char.extensions, 'world');
  });
  content.sessions.forEach(function (pair) {
    var box = D.chats[pair[0]];
    take(
      recycledBoxSessions(box).find(function (session) {
        return session.id === pair[1];
      }),
      'tavernHelperChatLorebook'
    );
  });
  if (content.global) {
    if (!Array.isArray(D.worldBook.globalCategoryIds)) D.worldBook.globalCategoryIds = [];
    journal.splice(D.worldBook.globalCategoryIds, D.worldBook.globalCategoryIds.length, 0, [category.id]);
  }
  journal.seal();
  await saveRestored(['worldbook', 'characters', 'sessions', 'personas'], item, journal);
  scheduleCardScriptLibrarySync();
  return category.name === previous
    ? '世界书「' + item.name + '」已恢复'
    : '已有同名世界书，恢复为「' + category.name + '」';
}
function restoreRecycledPreset(item, content) {
  return completionPresetQueueRuntime(async function () {
    var row = recycledData(content).settings.chatCompletionPresets[0],
      rows = presetRows(),
      journal = createMutationJournal(),
      previous = row.name;
    row.name = recycledFreeName(previous, function (name) {
      return getPresetNames().includes(name);
    });
    journal.splice(rows, rows.length, 0, [row]);
    journal.seal();
    var rollbackDraft = completionPresetSyncDraftRows(row.name);
    try {
      await saveRestored('meta', item, journal);
    } catch (error) {
      if (rollbackDraft) rollbackDraft();
      throw error;
    }
    return row.name === previous ? '预设「' + previous + '」已恢复' : '已有同名预设，恢复为「' + row.name + '」';
  });
}
async function restoreRecycledRisuModule(item, content) {
  // Modules apply in the order they were imported, so this one takes its old place among them.
  var row = recycledData(content).risuModules[0],
    later = D.risuModules.findIndex(function (other) {
      return other.importedAt > row.importedAt;
    }),
    journal = createMutationJournal();
  journal.splice(D.risuModules, later < 0 ? D.risuModules.length : later, 0, [row]);
  journal.seal();
  await saveRestored('risuModules', item, journal);
  risuShowModuleChange();
  return '模块「' + item.name + '」已恢复';
}
async function saveRestored(sections, item, journal) {
  try {
    await saveData(sections, { urgent: true, recycle: { remove: [item.id] } });
  } catch (error) {
    journal.rollback();
    throw error;
  }
}
async function readRecycled(item) {
  var content = await window.YeyuRepository.loadRecycled(item.id);
  if (!content) throw new Error('回收站里已经没有它了');
  return content;
}

// ----- The list -----
function recycleBinDaysLeft(item) {
  return Math.ceil((item.deletedAt - Date.now()) / 864e5) + RECYCLE_BIN_DAYS;
}
// Deletes for good what has been here its time. The rest is returned, latest first.
async function purgeExpiredRecycleBin() {
  var items = await window.YeyuRepository.loadRecycleBin(),
    expired = items.filter(function (item) {
      return recycleBinDaysLeft(item) <= 0;
    });
  if (expired.length && !_persistenceBlocked && !_storageHealth.readOnlyFallback)
    await window.YeyuRepository.purgeRecycleBin(
      expired.map(function (item) {
        return item.id;
      })
    );
  return items.filter(function (item) {
    return !expired.includes(item);
  });
}
function recycleBinItemText(item) {
  var parts = {
    character: function () {
      return [item.version ? '更新前的角色卡' : '角色'].concat(item.chats ? [item.chats + ' 段对话'] : []);
    },
    chat: function () {
      return ['对话', item.charName, item.messages + ' 条消息'].concat(
        item.branches ? [item.branches + ' 条支线'] : []
      );
    },
    worldbook: function () {
      return ['世界书', item.entries + ' 条'];
    },
    preset: function () {
      return ['预设'];
    },
    module: function () {
      return ['Risu 模块'];
    },
  }[item.type]();
  return parts.concat(['还剩 ' + recycleBinDaysLeft(item) + ' 天']).join(' · ');
}
async function renderRecycleBin() {
  var list = $('recycle-bin-list'),
    items;
  try {
    items = await purgeExpiredRecycleBin();
  } catch (error) {
    list.innerHTML = '<p class="ui-empty">' + esc(error.message) + '</p>';
    return;
  }
  $('recycle-bin-empty').hidden = !items.length;
  list.innerHTML = items.length
    ? '<div class="ui-group">' +
      items
        .map(function (item) {
          var id = jsArg(item.id);
          return (
            '<div class="recycle-bin-row"><div class="recycle-bin-copy"><strong>' +
            esc(item.name) +
            '</strong><small>' +
            esc(recycleBinItemText(item)) +
            '</small></div><div class="ui-actions"><button type="button" class="btn text sm accent" onclick="restoreRecycled(' +
            id +
            ')">恢复</button><button type="button" class="btn text sm danger" onclick="deleteRecycled(' +
            id +
            ')">彻底删除</button></div></div>'
          );
        })
        .join('') +
      '</div>'
    : '<p class="ui-empty">删除的角色、对话、世界书、预设和 Risu 模块会在这里保留 ' + RECYCLE_BIN_DAYS + ' 天。</p>';
}
async function restoreRecycled(id) {
  if (_recycleBinRestoring || blockDuringGeneration('恢复')) return;
  _recycleBinRestoring = true;
  try {
    var items = await window.YeyuRepository.loadRecycleBin(),
      item = items.find(function (row) {
        return row.id === id;
      }),
      restore = {
        character: restoreRecycledCharacter,
        chat: restoreRecycledChat,
        worldbook: restoreRecycledWorldBook,
        preset: restoreRecycledPreset,
        module: restoreRecycledRisuModule,
      };
    if (item) {
      var done = await restore[item.type](item, await readRecycled(item), items);
      if (done) {
        renderCharList();
        renderPersonaList();
        renderWBAll();
        renderWBSidebar();
        updateChatUI();
        toast(done, 'ok');
      }
    }
  } catch (error) {
    toast('没有恢复，内容还在回收站：' + error.message, 'err');
  } finally {
    _recycleBinRestoring = false;
  }
  await renderRecycleBin();
}
async function purgeRecycled(ids) {
  try {
    await window.YeyuRepository.purgeRecycleBin(ids);
  } catch (error) {
    toast(error.message, 'err');
  }
  await renderRecycleBin();
}
async function deleteRecycled(id) {
  if (_recycleBinRestoring) return;
  var item = (await window.YeyuRepository.loadRecycleBin()).find(function (row) {
    return row.id === id;
  });
  if (!item) return renderRecycleBin();
  if (await appConfirm('彻底删除「' + item.name + '」？不能再恢复。', '彻底删除', '彻底删除', { danger: true }))
    await purgeRecycled([id]);
}
async function emptyRecycleBin() {
  if (_recycleBinRestoring) return;
  var items = await window.YeyuRepository.loadRecycleBin();
  if (
    items.length &&
    (await appConfirm('彻底删除这 ' + items.length + ' 项，不能再恢复。', '清空回收站', '清空', { danger: true }))
  )
    await purgeRecycled(
      items.map(function (item) {
        return item.id;
      })
    );
}
