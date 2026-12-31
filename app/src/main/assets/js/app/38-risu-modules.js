// Risu modules the user imports by themselves, apart from any card. D.risuModules holds them; a module counts for every
// Risu card while it is on, and for one card while that card names it in `risuModules`. What a module adds to a card is
// read through the helpers beside risuCardSources (32).
function sanitizeRisuModules(data) {
  data.risuModules = (Array.isArray(data.risuModules) ? data.risuModules : []).filter(function (row) {
    return objectRecord(row) && row.id && objectRecord(row.module);
  });
  data.risuModules.forEach(function (row) {
    if (!Array.isArray(row.media_assets)) row.media_assets = [];
  });
}
function risuModuleById(id) {
  return (D.risuModules || []).find(function (row) {
    return row.id === id;
  });
}
function risuModuleName(row) {
  return String(row.module.name || '').trim() || '未命名模块';
}

// ----- Reading a module file -----
function risuModuleEmbeddedAsset(asset) {
  var bytes = asset.bytes,
    mime =
      (bytes && cardAssetContentType(bytes)) ||
      cardAssetMime({ ext: asset.declaredType }, asset.name) ||
      'application/octet-stream';
  return {
    id: 'risu_module_' + asset.index,
    kind: 'ccv3_asset',
    assetType: 'x-risu-asset',
    name: asset.name,
    originalUri: asset.declaredRef,
    sourceUrl: asset.declaredRef,
    status: bytes ? 'ready' : 'unavailable',
    blob: bytes ? new Blob([bytes], { type: mime }) : undefined,
    mime: mime,
    mediaHash: bytes ? 'risum-crc32:' + YeyuCharx.crc32(bytes).toString(16) + ':' + bytes.length : undefined,
  };
}
// A JSON module only names its assets; what is not written into the name itself stayed in the app it came from.
function risuModuleNamedAsset(row, index) {
  var name = String((row && row[0]) || ''),
    source = String((row && row[1]) || ''),
    local = safeCardMediaSource(source, '', false),
    remote = !!remoteImageUrl(source);
  return {
    id: 'risu_module_' + index,
    kind: 'ccv3_asset',
    assetType: 'x-risu-asset',
    name: name,
    originalUri: remote || !local ? source : name,
    sourceUrl: remote ? source : '',
    status: remote ? 'remote' : local ? 'ready' : 'unavailable',
    data_url: local && !remote ? local : undefined,
    mime: (local.match(/^data:([^;,]+)/i) || [])[1] || cardAssetMime({ ext: row && row[2] }, name),
  };
}
function risuModuleFromJson(text) {
  var data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('文件不是有效的 JSON');
  }
  var module = data && data.type === 'risuModule' ? objectRecord(data.module) || data : null;
  if (!module || !module.name) throw new Error('这个 JSON 不是 Risu 模块');
  return {
    module: module,
    assets: (Array.isArray(module.assets) ? module.assets : []).map(risuModuleNamedAsset),
  };
}
// interchangeability.ts convertCharacterToModule: the card's text becomes marked lorebook entries.
function risuModuleFromCard(char) {
  var own = risuOwnCardSources(char),
    card = own.card,
    lorebook = cloneData(risuLorebookInitialGlobal(char).entries),
    assets = (char.media_assets || []).filter(function (asset) {
      return asset.assetType === 'x-risu-asset';
    }),
    greetings = (char.alternate_greetings || []).map(function (greeting) {
      return '\n<FM_alt>\n' + greeting + '\n</FM_alt>';
    });
  function addText(comment, marker, text, alwaysActive) {
    lorebook.push({
      key: '',
      secondkey: '',
      insertorder: 0,
      comment: comment,
      content: '@@indicator ' + marker + '\n\n' + text,
      mode: 'constant',
      alwaysActive: alwaysActive,
      selective: false,
    });
  }
  if (char.description) addText('From Character Description', 'character_desc', char.description, true);
  if (char.first_mes || greetings.length)
    addText(
      'From First Messages',
      'character_first_message',
      '<FM>\n' + (char.first_mes || '') + '\n</FM>' + greetings.join(''),
      false
    );
  if (char.post_history_instructions)
    addText('From Global Note Replacement', 'replace_global_note', char.post_history_instructions, true);
  return {
    module: Object.assign({}, own.module, {
      name: char.name,
      description: char.creator_notes || '',
      lorebook: lorebook,
      regex: own.regex,
      trigger: own.triggers,
      lowLevelAccess: card.lowLevelAccess === true,
      hideIcon: card.hideChatIcon === true,
      backgroundEmbedding: String(card.backgroundHTML || ''),
      assets: assets.map(function (asset) {
        return [asset.name, '', String(asset.ext || '')];
      }),
      namespace: card.moduleNamespace,
      customModuleToggle: String(card.toggles || card.customModuleToggle || ''),
    }),
    assets: assets,
  };
}
async function readRisuModule(file) {
  var name = String(file.name || '').toLowerCase();
  if (name.endsWith('.charx')) return risuModuleFromCard(await readCHARX(file));
  if (name.endsWith('.risum')) {
    var decoded = await YeyuRisuModule.decodeRisum(await file.arrayBuffer());
    return { module: decoded.module, assets: decoded.assets.map(risuModuleEmbeddedAsset) };
  }
  if (name.endsWith('.json')) return risuModuleFromJson(await file.text());
  throw new Error('请选择 .risum、.charx 或 JSON 的 Risu 模块');
}

// ----- What the user does with them -----
async function importRisuModuleFile(event) {
  var input = event.target,
    file = input.files && input.files[0];
  if (!file || blockDuringGeneration('导入模块')) return;
  try {
    var read = await readRisuModule(file),
      module = read.module,
      row = { id: 'rm_' + uid(), enabled: false, importedAt: Date.now(), module: module, media_assets: read.assets };
    module.id = row.id;
    delete module.mcp;
    if (module.lowLevelAccess) {
      var choice = await appChooseAction(
        '「' + risuModuleName(row) + '」要求低层级访问：它的脚本能自己调用模型、出图和访问网络。',
        '允许低层级访问？',
        '允许',
        '不允许，照样导入'
      );
      if (!choice) return;
      module.lowLevelAccess = choice === 'primary';
    }
    D.risuModules.push(row);
    try {
      await saveData('risuModules', { urgent: true });
    } catch (error) {
      D.risuModules.splice(D.risuModules.indexOf(row), 1);
      throw error;
    }
    toast('已导入「' + risuModuleName(row) + '」，打开开关后生效', 'ok');
  } catch (error) {
    toast('导入失败：' + error.message, 'err');
  } finally {
    input.value = '';
    renderRisuModuleManager();
  }
}
// The conversation on screen shows what its modules make of it.
function risuShowModuleChange() {
  risuDropDisplayCache();
  var char = getChar();
  if (isRisuCharacter(char)) risuShowConversationChange(char, getActiveSession(char.id));
}
// Applies a change to which modules count and stores it, or takes it back.
async function risuChangeModules(sections, change, undo) {
  if (blockDuringGeneration('改动模块')) return false;
  change();
  try {
    await saveData(sections, { urgent: true });
  } catch (error) {
    undo();
    toast('没有保存：' + error.message, 'err');
    return false;
  }
  risuShowModuleChange();
  return true;
}
async function setRisuModuleEnabled(id, enabled) {
  var row = risuModuleById(id),
    before = row.enabled;
  await risuChangeModules(
    'risuModules',
    function () {
      row.enabled = enabled;
    },
    function () {
      row.enabled = before;
    }
  );
  renderRisuModuleManager();
}
function setRisuCardModule(char, id, enabled) {
  var before = char.risuModules;
  return risuChangeModules(
    'characters',
    function () {
      char.risuModules = (before || []).filter(function (row) {
        return row !== id;
      });
      if (enabled) char.risuModules.push(id);
    },
    function () {
      char.risuModules = before;
    }
  );
}
async function deleteRisuModule(id) {
  if (blockDuringGeneration('删除模块')) return;
  var row = risuModuleById(id);
  if (!row || !(await appConfirm('删除「' + risuModuleName(row) + '」？' + RECYCLE_BIN_NOTE, '删除模块', '删除'))) return;
  // A reply may have started while the question was up.
  if (blockDuringGeneration('删除模块') || !D.risuModules.includes(row)) return;
  var journal = createMutationJournal();
  journal.splice(D.risuModules, D.risuModules.indexOf(row), 1);
  journal.seal();
  try {
    await saveData('risuModules', { urgent: true, recycle: { put: [recycleRisuModule(row)] } });
  } catch (error) {
    journal.rollback();
    toast('删除保存失败，模块已恢复：' + error.message, 'err');
    return;
  }
  risuShowModuleChange();
  renderRisuModuleManager();
  toast('模块已删除', 'info');
}

// ----- The list -----
function risuModuleSummary(row) {
  var module = row.module,
    counts = [
      ['世界书', module.lorebook],
      ['正则', module.regex],
      ['触发器', module.trigger],
      ['素材', row.media_assets],
    ]
      .filter(function (part) {
        return Array.isArray(part[1]) && part[1].length;
      })
      .map(function (part) {
        return part[0] + ' ' + part[1].length;
      });
  return counts.concat(module.lowLevelAccess ? ['低层级访问'] : []).join(' · ');
}
function risuModuleRowHtml(row) {
  var id = jsArg(row.id),
    name = risuModuleName(row),
    description = String(row.module.description || '').trim();
  return (
    '<div class="regex-script-row"><label class="switch-row regex-script-toggle" aria-label="对所有 Risu 卡片启用' +
    escAttr(name) +
    '"><input type="checkbox"' +
    (row.enabled ? ' checked' : '') +
    ' onchange="setRisuModuleEnabled(' +
    id +
    ',this.checked)"><span class="switch-control" aria-hidden="true"></span></label>' +
    '<div class="regex-script-copy"><strong>' +
    esc(name) +
    '</strong><small>' +
    esc(risuModuleSummary(row)) +
    '</small>' +
    (description ? '<small class="risu-module-description">' + esc(description) + '</small>' : '') +
    '</div><div class="ui-actions"><button type="button" class="btn text sm danger" onclick="deleteRisuModule(' +
    id +
    ')">删除</button></div></div>'
  );
}
function renderRisuModuleManager() {
  $('risu-module-list').innerHTML =
    '<div class="ui-group">' +
    (D.risuModules.map(risuModuleRowHtml).join('') ||
      '<div class="ui-empty"><strong>还没有模块</strong><p>点「导入」选择 .risum、.charx 或 JSON 的 Risu 模块。</p></div>') +
    '</div>';
  syncSettingsPage();
}
// The rows of a card's options that choose modules for that card alone.
function risuCardModuleOptions(char) {
  var group = risuElement('div', 'ui-group field-group');
  D.risuModules.forEach(function (row) {
    var field = risuElement('div', 'fg switch-field'),
      label = risuElement('label', 'switch-row'),
      copy = risuElement('span', 'switch-copy'),
      input = risuElement('input'),
      control = risuElement('span', 'switch-control');
    copy.append(risuElement('strong', '', risuModuleName(row)));
    if (row.enabled) copy.append(risuElement('small', '', '已对所有 Risu 卡片启用'));
    input.type = 'checkbox';
    input.dataset.risuModule = row.id;
    input.checked = row.enabled || (char.risuModules || []).includes(row.id);
    input.disabled = row.enabled === true;
    input.addEventListener('change', async function () {
      input.disabled = true;
      await setRisuCardModule(char, row.id, input.checked);
      // The module may bring options and actions of its own.
      openRisuOptions();
    });
    control.setAttribute('aria-hidden', 'true');
    label.append(copy, input, control);
    field.append(label);
    group.append(field);
  });
  return group;
}
