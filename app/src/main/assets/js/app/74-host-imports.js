function hostImportResponse(value) {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
function hostImportReportSyncedBooks(name, card) {
  var synced = (card.importMeta.worldBookImportReport || {}).synced || [];
  if (!synced.length) return;
  toast(
    '角色「' +
      name +
      '」已按新卡更新随卡世界书：' +
      synced
        .map(function (row) {
          return (
            '「' +
            row.name +
            '」的 ' +
            row.replaced +
            ' 条随卡条目替换为新卡的 ' +
            row.imported +
            ' 条' +
            (row.kept ? '，保留 ' + row.kept + ' 条自行添加的条目' : '')
          );
        })
        .join('；'),
    'info'
  );
}
// The card is stored by now: a page that fails to redraw must not report the import as failed.
async function hostImportRefreshCharacter(name, card) {
  try {
    await refreshCharacterData(card, { keepGreeting: true });
  } catch (error) {
    console.error(error);
    toast('角色「' + name + '」已导入，但界面没有刷新成功，重新打开应用后即可看到', 'info');
  }
}
// TavernHelper's importRawCharacter replaces the whole character file (preserved_name import); what stays of the old one
// is in 41-card-update.js.
async function hostImportCharacter(live, name, content) {
  if (!hostEntityBlob(content)) throw new Error('importRawCharacter 需要 PNG、JSON 或 CHARX Blob');
  var charxName = /\.charx$/i.test(String(name || ''));
  name = String(name || '').replace(/\.(?:png|json|charx)$/i, '');
  if (!name || name === 'current') throw new Error('请提供角色文件名');
  var original = hostEntityCharacter(name, cardFrontendRequireCurrent(live).char),
    bytes = new Uint8Array(await content.slice(0, 8).arrayBuffer()),
    png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71,
    charx = charxName || /charx/i.test(content.type) || (bytes[0] === 80 && bytes[1] === 75),
    parsed = charx
      ? await readCHARX(new File([content], name + '.charx'))
      : png
        ? await readPNG(new File([content], name + '.png', { type: 'image/png' }))
        : parseCard(JSON.parse(await content.text()));
  if (!parsed) throw new Error('文件中没有可读取的角色卡');
  try {
    var card = initializeCardForImport(parsed);
    card.name = name;
    await prepareCardMediaForImport(card, createCardImportImageBatch());
    cardFrontendRequireCurrent(live);
    if (original && !D.characters.includes(original)) throw new Error('待替换角色在导入期间已被修改');
    if (original) {
      // Assets any conversation's background lock names are carried over, so every conversation is read first.
      await ensureAllChatBoxes();
      cardFrontendRequireCurrent(live);
      if (!D.characters.includes(original)) throw new Error('待替换角色在导入期间已被修改');
      carryCharacterState(original, card);
    }
    await commitPreparedCharacterCards([card], { replaceIds: [original && original.id] });
    hostImportReportSyncedBooks(name, card);
    await hostImportRefreshCharacter(name, card);
    return hostImportResponse({ file_name: card.id });
  } finally {
    releasePendingImportUrls([parsed]);
  }
}
function hostImportFailed(kind, name, error) {
  toast(kind + '「' + name + '」导入失败：' + String((error && error.message) || error || '未知错误'), 'err');
  return false;
}
async function hostImportPreset(live, name, content) {
  cardFrontendRequireCurrent(live);
  var raw, imported, result;
  function withImportedRow(current) {
    var rows = cloneData(current.chatCompletionPresets || []),
      index = rows.findIndex(function (row) {
        return row.name === name;
      });
    if (index < 0) rows.push(cloneData(imported));
    else rows[index] = cloneData(imported);
    return rows;
  }
  try {
    result = completionPresetImportRaw(name, JSON.parse(String(content)), []);
    imported = result.row;
    raw = imported.preset;
    if (result.notices.length) toast('预设「' + name + '」：' + result.notices.join('；'), 'info');
  } catch (error) {
    return hostImportFailed('预设', name, error);
  }
  // The active check shares the queue slot with the write: a switch queued ahead of this import may change
  // which preset is active, and only the preset active when the write runs may replace chatCompletionPresetInUse.
  return completionPresetQueueRuntime(async function () {
    var settings = D.settings;
    if (settings.activeChatCompletionPresetName === name) {
      if (
        !(await completionPresetApplySettingsInQueue(
          function (current) {
            return { chatCompletionPresets: withImportedRow(current), chatCompletionPresetInUse: cloneData(raw) };
          },
          name,
          {
            onSaveError: function (error) {
              hostImportFailed('预设', name, error);
            },
          }
        ))
      )
        return false;
    } else {
      var before = settings.chatCompletionPresets;
      settings.chatCompletionPresets = withImportedRow(settings);
      try {
        await saveData('meta');
      } catch (error) {
        settings.chatCompletionPresets = before;
        return hostImportFailed('预设', name, error);
      }
    }
    completionPresetSyncHostWrite(name);
    return true;
  });
}
async function hostImportWorldbook(live, name, content) {
  cardFrontendRequireCurrent(live);
  var journal = createMutationJournal();
  try {
    var raw = JSON.parse(String(content));
    if (!objectRecord(raw) || (!objectRecord(raw.entries) && !Array.isArray(raw.entries)))
      throw new Error('世界书缺少有效的 entries');
    var groups = parseStandaloneWorldBookImportGroups({ name: name, entries: raw.entries }),
      group = groups[0];
    if (!group) throw new Error('没有可导入的世界书');
    var existing = hostWriteWorldbookCategory(name, false),
      built = buildStandaloneWorldBookCategory(group, 'direct', []),
      category = Object.assign({}, existing || built.category, {
        name: String(name),
        entries: group.entries.map(function (entry) {
          return normalizeWBEntry(entry);
        }),
      });
    normalizeWorldBookCategoryEntryIds(category);
    category.sourceMeta = Object.assign({}, category.sourceMeta || {}, { raw: cloneData(raw) });
    if (existing) {
      hostWriteReplaceWorldbookEntries(existing, category.entries, journal);
      journal.capture(existing, ['sourceMeta'], true);
      existing.sourceMeta = category.sourceMeta;
    } else journal.splice(D.worldBook.categories, D.worldBook.categories.length, 0, [category]);
    journal.seal();
    await saveData('worldbook');
  } catch (error) {
    journal.rollback();
    return hostImportFailed('世界书', name, error);
  }
  hostWriteRenderWorldbook({ render: 'immediate' });
  scheduleCardScriptLibrarySync();
  return true;
}
function hostImportRegex(live, name, content) {
  var writer = cardFrontendRequireCurrent(live).char,
    raw = JSON.parse(String(content));
  if (!objectRecord(raw) || !hostWriteOwn(raw, 'findRegex')) return false;
  raw.id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : uid();
  raw.scriptName = String(name);
  var before = D.settings.regexScripts || [],
    row = normalizeRegexScriptRecord(raw);
  // Like every global row a card script writes, it belongs to the writing character.
  row.ownerCharacterId = String(writer.id || '');
  D.settings.regexScripts = before.concat([row]);
  invalidateRegexScriptRuntimeCache();
  Promise.resolve(saveData('meta')).catch(function (error) {
    D.settings.regexScripts = D.settings.regexScripts.filter(function (item) {
      return item !== row;
    });
    invalidateRegexScriptRuntimeCache();
    hostImportFailed('正则', name, error);
  });
  regexScriptRefreshAfterChange();
  return true;
}
function hostImportCall(live, name, args) {
  var call = {
    importRawCharacter: hostImportCharacter,
    importRawPreset: hostImportPreset,
    importRawWorldbook: hostImportWorldbook,
    importRawTavernRegex: hostImportRegex,
  }[name];
  return call ? { handled: true, value: call(live, String((args && args.name) || ''), args && args.content) } : null;
}
