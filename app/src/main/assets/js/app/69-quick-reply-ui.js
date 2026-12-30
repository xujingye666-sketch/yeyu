// ===== Quick Reply bar and settings manager =====
function qrHasActiveRun() {
  return !!(typeof qrStoppableRun === 'function' ? qrStoppableRun() : _qrAbort);
}
function renderStscriptRunStatus() {
  var bar = $('stscript-run-status'),
    label = $('stscript-run-label'),
    running = qrHasActiveRun();
  if (!bar) return;
  if (running) {
    bar.hidden = false;
    if (label)
      label.textContent =
        '正在运行 ' + (_qrRun ? (_qrRun.set ? _qrRun.set + ' / ' : '') + (_qrRun.label || '脚本') : '脚本');
  } else bar.hidden = true;
  var runRow = $('qr-run-row');
  if (runRow) runRow.hidden = !running;
  var btn = $('send_but');
  if (btn && typeof _generationState !== 'undefined' && _generationState === 'idle') {
    btn.classList.remove('has-label');
    if (running) {
      btn.classList.add('stop-mode', 'danger');
      btn.classList.remove('primary');
      btn.innerHTML = typeof uiIcon === 'function' ? uiIcon('stop') : '停止';
      btn.setAttribute('aria-label', '停止当前脚本');
    } else {
      btn.classList.remove('stop-mode', 'danger');
      btn.classList.add('primary');
      btn.innerHTML = typeof uiIcon === 'function' ? uiIcon('arrow-up') : '发送';
      btn.setAttribute('aria-label', '发送消息');
    }
  }
  if (typeof syncComposerMetrics === 'function') requestAnimationFrame(syncComposerMetrics);
}
function qrChipHtml(row) {
  var item = row.item,
    iconOnly = !!item.icon && item.showLabel !== true;
  var icon = iconOnly ? '<span class="quick-reply-chip-icon" aria-hidden="true"></span>' : '';
  var text = iconOnly ? '' : esc(item.label || '');
  var title = item.title || item.label || '快捷脚本';
  var style = typeof qrChipStyle === 'function' ? qrChipStyle(row.set) : '';
  var cls = 'quick-reply-chip' + (iconOnly ? ' is-icon-only' : '');
  return (
    '<button type="button" class="' +
    cls +
    '" style="' +
    escAttr(style) +
    '" title="' +
    escAttr(title) +
    '" aria-label="' +
    escAttr(title) +
    '" onclick="runQuickReplyButton(' +
    jsArg(row.set.name) +
    ',' +
    jsArg(String(item.id)) +
    ')">' +
    (icon + text || esc(title)) +
    '</button>'
  );
}
function renderQuickReplyBar() {
  var bar = $('qr--bar');
  if (!bar) return;
  var buttons = typeof qrVisibleButtons === 'function' ? qrVisibleButtons() : [];
  if (!buttons.length) {
    bar.hidden = true;
    bar.innerHTML = '';
    if (typeof syncComposerMetrics === 'function') requestAnimationFrame(syncComposerMetrics);
    return;
  }
  bar.hidden = false;
  bar.innerHTML = buttons.map(qrChipHtml).join('');
  if (typeof syncComposerMetrics === 'function') requestAnimationFrame(syncComposerMetrics);
}
async function runQuickReplyButton(setName, id) {
  try {
    var set = qrFindSet(setName),
      item = qrEntryById(set, id);
    if (!set || !item) throw new Error('找不到快捷栏脚本');
    await qrExecuteWithOptions(set, item, {});
  } catch (error) {
    if (typeof toast === 'function') toast(stscriptFormatError(error), 'err');
  }
}
// Shows /buttons: the question over its choices. Resolves to the chosen label, '' when dismissed; with
// options.multiple, to the JSON list of the ticked labels, empty when dismissed.
function stscriptPromptButtons(labels, options) {
  return new Promise(function (resolve) {
    var id = 'stscript-choice-modal',
      list = $('stscript-choice-list'),
      confirm = $('stscript-choice-cancel'),
      question = document.createElement('div'),
      controller = options.controller,
      result = options.multiple ? '[]' : '';
    function close() {
      closeModal(id);
    }
    function finish(value) {
      result = value;
      close();
    }
    question.className = 'app-prompt-message app-prompt-rich';
    question.style.marginBottom = 'var(--space-3)';
    question.innerHTML = DOMPurify.sanitize(options.text || '');
    if (options.text) list.before(question);
    list.innerHTML = labels
      .map(function (label, index) {
        return options.multiple
          ? '<label class="prompt-choice"><input type="checkbox" data-choice="' +
              index +
              '"><span>' +
              esc(label) +
              '</span></label>'
          : '<button type="button" class="prompt-choice" data-choice="' + index + '">' + esc(label) + '</button>';
      })
      .join('');
    list.onclick = function (event) {
      var button = event.target.closest('button[data-choice]');
      if (button) finish(labels[Number(button.dataset.choice)] || '');
    };
    confirm.textContent = options.multiple ? '确定' : '取消';
    confirm.className = 'btn ' + (options.multiple ? 'primary' : 'text');
    confirm.onclick = function () {
      if (!options.multiple) return close();
      var ticked = Array.from(list.querySelectorAll('input:checked')).map(function (input) {
        return labels[Number(input.dataset.choice)];
      });
      finish(JSON.stringify(ticked));
    };
    registerModalClose(id, {
      onClose: function () {
        unregisterModalClose(id);
        if (controller) controller.offAbort(close);
        question.remove();
        resolve(result);
      },
    });
    if (controller) controller.onAbort(close);
    openModal(id);
  });
}
function qrManagerSelectedName() {
  var root = $('qr-manager');
  return root ? String(root.getAttribute('data-set') || '') : '';
}
function qrCheck(id, on) {
  return '<input type="checkbox" id="' + id + '" ' + (on ? 'checked' : '') + '>';
}
// Collapsed origin groups are kept on the manager root, next to the selected set and open editor.
function qrCollapsedSetGroups(root) {
  return String((root && root.getAttribute('data-collapsed')) || '')
    .split(' ')
    .filter(Boolean);
}
function toggleQuickReplySetGroup(origin, open) {
  var root = $('qr-manager');
  if (!root) return;
  var collapsed = qrCollapsedSetGroups(root).filter(function (name) {
    return name !== origin;
  });
  if (!open) collapsed.push(origin);
  root.setAttribute('data-collapsed', collapsed.join(' '));
}
function qrSetRowHtml(set, selected) {
  var origin = qrSetOrigin(set),
    details = [set.qrList.length + ' 个条目'];
  if (origin === 'file') details.unshift('来自 ' + (set.yeyuSource.fileName || '文件'));
  return (
    '<button type="button" class="qr-set-row' +
    (set.name === selected ? ' is-selected" aria-current="true' : '') +
    '" onclick="qrManagerSelect(' +
    jsArg(set.name) +
    ')"><span class="qr-set-copy"><strong>' +
    esc(set.name) +
    '</strong><small>' +
    esc(details.join(' · ')) +
    '</small></span></button>'
  );
}
// Sets are grouped by origin; each group keeps the library order. Empty groups are omitted.
function qrSetGroupsHtml(sets, selected, collapsed) {
  return [
    { origin: 'created', title: '自建' },
    { origin: 'file', title: '文件导入' },
    { origin: 'unrecorded', title: '导入（来源未记录）' },
  ]
    .map(function (group) {
      var rows = sets.filter(function (set) {
        return qrSetOrigin(set) === group.origin;
      });
      if (!rows.length) return '';
      return (
        '<details class="ui-fold" data-qr-set-group="' +
        group.origin +
        '"' +
        (collapsed.indexOf(group.origin) >= 0 ? '' : ' open') +
        ' ontoggle="toggleQuickReplySetGroup(' +
        jsArg(group.origin) +
        ',this.open)"><summary><span class="ui-fold-title">' +
        group.title +
        '</span><small class="ui-meta">' +
        rows.length +
        ' 个</small></summary><div class="ui-group">' +
        rows
          .map(function (set) {
            return qrSetRowHtml(set, selected);
          })
          .join('') +
        '</div></details>'
      );
    })
    .join('');
}
function qrEntryRowHtml(set, item) {
  var args = jsArg(set.name) + ',' + jsArg(String(item.id)),
    meta = item.automationId
      ? '自动化 ID ' + esc(item.automationId)
      : item.icon && !item.showLabel
        ? '只显示图标'
        : '手动';
  return (
    '<div class="qr-entry-row' +
    (item.isHidden ? ' is-hidden' : '') +
    '" data-qr-entry="' +
    escAttr(String(item.id)) +
    '"><div class="qr-entry-copy"><strong>' +
    esc(item.label || '（未命名）') +
    '</strong><small>' +
    meta +
    (item.isHidden ? ' · 横栏隐藏' : '') +
    '</small></div><div class="ui-actions"><button type="button" class="btn text sm accent" onclick="qrManagerRun(' +
    args +
    ')">试运行</button><button type="button" class="btn text sm accent" data-qr-action="edit" onclick="qrManagerEdit(' +
    args +
    ')">编辑</button><button type="button" class="btn text sm danger" onclick="qrManagerDeleteEntry(' +
    args +
    ')">删除</button></div></div>'
  );
}
function qrSwitchRowHtml(id, on, text, handler, disabled) {
  return (
    '<div class="fg switch-field"><label class="switch-row" for="' +
    id +
    '"><span class="switch-copy"><strong>' +
    text +
    '</strong></span><input type="checkbox" id="' +
    id +
    '" ' +
    (on ? 'checked' : '') +
    (disabled ? ' disabled' : '') +
    (handler ? ' onchange="' + handler + '"' : '') +
    '><span class="switch-control" aria-hidden="true"></span></label></div>'
  );
}
function qrCheckRowHtml(id, on, text) {
  return (
    '<label class="check-row" for="' +
    id +
    '">' +
    qrCheck(id, on) +
    '<span class="check-row-copy"><strong>' +
    text +
    '</strong></span></label>'
  );
}
function renderQuickReplyManager() {
  var root = $('qr-manager');
  if (!root) return;
  var state = qrState(),
    selected = root.getAttribute('data-set') || (state.sets[0] && state.sets[0].name) || '';
  if (selected && !qrFindSet(selected)) selected = (state.sets[0] && state.sets[0].name) || '';
  root.setAttribute('data-set', selected);
  var set = qrFindSet(selected),
    bindGlobal = state.globalSetNames.indexOf(selected) >= 0,
    bindChat = (qrChatConfig().setNames || []).indexOf(selected) >= 0,
    bindChar = qrCharLinks().indexOf(selected) >= 0,
    canBindChar = !!stscriptChar(),
    colorOpen = !!root.querySelector('details[open] #qr-set-color');
  var entryRows = set
    ? set.qrList
        .map(function (item) {
          return qrEntryRowHtml(set, item);
        })
        .join('') ||
      '<div class="ui-empty"><strong>这个集合还没有条目</strong><p>点「新建条目」添加一个按钮或脚本。</p></div>'
    : '';
  root.innerHTML =
    '<section class="ui-section"><h3 class="ui-group-title">运行</h3>' +
    '<div class="ui-group field-group"><div class="fg switch-field"><label class="switch-row" for="qr-enabled"><span class="switch-copy"><strong>启用自动事件</strong><small>关闭后仍可手动点按，或在输入框用 / 命令运行。</small></span><input type="checkbox" id="qr-enabled" ' +
    (state.enabled !== false ? 'checked' : '') +
    ' onchange="qrManagerToggleEnabled(this.checked)"><span class="switch-control" aria-hidden="true"></span></label></div>' +
    '<div id="qr-run-row" class="fg action-row"' +
    (qrHasActiveRun() ? '' : ' hidden') +
    '><span>正在运行的脚本</span><button type="button" class="btn sm danger" aria-label="停止脚本" onclick="stopStscriptRun()">停止</button></div></div></section>' +
    '<section class="ui-section"><div class="ui-group-hd"><h3 class="ui-group-title">集合</h3><div class="ui-actions"><button type="button" class="btn text sm accent" onclick="qrManagerImport()">导入</button><button type="button" class="btn text sm accent" onclick="qrManagerCreate()">新建</button></div></div>' +
    (state.sets.length
      ? '<p class="hint ui-group-hint">导入后只进库，勾选生效范围后才会自动运行。</p><div class="qr-set-groups">' +
        qrSetGroupsHtml(state.sets, selected, qrCollapsedSetGroups(root)) +
        '</div></section>'
      : '<div class="ui-group"><div class="ui-empty"><strong>还没有快捷栏集合</strong><p>导入 SillyTavern 快速回复集合（JSON），或新建一个。</p></div></div></section>') +
    (set
      ? '<section class="ui-section"><div class="ui-group-hd"><h3 class="ui-group-title qr-current-set">' +
        esc(set.name) +
        '</h3><div class="ui-actions"><button type="button" class="btn text sm accent" onclick="qrManagerRename()">重命名</button><button type="button" class="btn text sm danger" onclick="qrManagerDeleteSet()">删除</button></div></div>' +
        '<fieldset class="fg"><legend>生效范围</legend><div class="ui-group field-group">' +
        qrSwitchRowHtml('qr-bind-global', bindGlobal, '全局', "qrManagerBind('global',this.checked)") +
        qrSwitchRowHtml('qr-bind-chat', bindChat, '当前对话', "qrManagerBind('chat',this.checked)") +
        qrSwitchRowHtml('qr-bind-char', bindChar, '当前角色', "qrManagerBind('character',this.checked)", !canBindChar) +
        '</div></fieldset>' +
        '<fieldset class="fg"><legend>点按按钮时</legend><div class="ui-group field-group">' +
        qrSwitchRowHtml('qr-set-nosend', set.disableSend, '只写入输入框，不发送', 'qrManagerSaveSet()') +
        qrSwitchRowHtml('qr-set-inject', set.injectInput, '带上输入框里已有的内容', 'qrManagerSaveSet()') +
        qrSwitchRowHtml('qr-set-before', set.placeBeforeInput, '脚本放在已有内容前面', 'qrManagerSaveSet()') +
        qrSwitchRowHtml('qr-set-border', set.onlyBorderColor, '按钮颜色只用于边框', 'qrManagerSaveSet()') +
        fieldRowHtml(
          '按钮颜色',
          'qr-set-color',
          '<input id="qr-set-color" type="text" aria-label="按钮颜色" spellcheck="false" value="' +
            escAttr(set.color || '') +
            '" onchange="qrManagerSaveSet()"><div class="hint">例如 rgba(80,40,120,0.9)。留空或透明时使用默认样式。</div>',
          colorOpen
        ) +
        '</div></fieldset></section>' +
        '<section class="ui-section"><div class="ui-group-hd"><h3 class="ui-group-title">条目 <small class="ui-meta">' +
        set.qrList.length +
        ' 个</small></h3><button type="button" class="btn sm" onclick="qrManagerAddEntry()">新建条目</button></div>' +
        '<div class="ui-group qr-entry-list">' +
        entryRows +
        '</div></section>'
      : '');
}
function qrManagerSelect(name) {
  var root = $('qr-manager');
  if (root) root.setAttribute('data-set', name);
  renderQuickReplyManager();
}
async function qrManagerToggleEnabled(on) {
  try {
    await qrCommit(['meta'], function () {
      qrState().enabled = !!on;
    });
  } catch (error) {
    toast('快捷栏开关保存失败：' + error.message, 'err');
    renderQuickReplyManager();
  }
}
async function qrManagerBind(scope, on) {
  var name = qrManagerSelectedName();
  if (!name) return;
  try {
    await qrBind(scope, name, !!on);
  } catch (error) {
    toast('快捷栏绑定保存失败：' + error.message, 'err');
    renderQuickReplyManager();
  }
}
function qrConfirmReplace(set) {
  return appConfirm(
    '已有名为「' + set.name + '」的集合，覆盖后它原来的 ' + qrFindSet(set.name).qrList.length + ' 个条目会被删除。',
    '覆盖集合',
    '覆盖'
  );
}
async function qrManagerCreate() {
  var name = await appInput('', '', '新建快捷栏集合', '集合名称', { okText: '新建集合' });
  if (name == null || !String(name).trim()) return;
  try {
    var set = qrNormalizeSet({ name: String(name).trim(), yeyuSource: qrCreatedSource() });
    if (qrFindSet(set.name) && !(await qrConfirmReplace(set))) return;
    await qrUpsertSet(set, false);
    qrManagerSelect(set.name);
  } catch (error) {
    toast('新建集合失败：' + error.message, 'err');
  }
}
async function qrManagerRename() {
  var name = qrManagerSelectedName();
  if (!name) {
    toast('请先选择集合', 'info');
    return;
  }
  var next = await appInput('', name, '重命名集合', '集合名称', { okText: '保存名称' });
  if (next == null || !String(next).trim() || String(next).trim() === name) return;
  try {
    await qrRenameSet(name, String(next).trim());
    qrManagerSelect(String(next).trim());
    toast('集合已改名', 'ok');
  } catch (error) {
    toast('集合改名失败：' + error.message, 'err');
  }
}
async function qrManagerDeleteSet() {
  var name = qrManagerSelectedName();
  if (!name) {
    toast('请先选择集合', 'info');
    return;
  }
  if (
    typeof appConfirm === 'function' &&
    !(await appConfirm('删除集合「' + name + '」？绑定也会一并清掉。', '删除集合', '删除'))
  )
    return;
  try {
    await qrDeleteSet(name);
    renderQuickReplyManager();
    toast('集合已删除', 'ok');
  } catch (error) {
    toast('删除集合失败：' + error.message, 'err');
  }
}
async function qrManagerSaveSet() {
  var name = qrManagerSelectedName(),
    set = qrFindSet(name);
  if (!set) return;
  try {
    await qrCommit(['meta'], function () {
      set.disableSend = !!$('qr-set-nosend') && $('qr-set-nosend').checked;
      set.injectInput = !!$('qr-set-inject') && $('qr-set-inject').checked;
      set.placeBeforeInput = !!$('qr-set-before') && $('qr-set-before').checked;
      set.onlyBorderColor = !!$('qr-set-border') && $('qr-set-border').checked;
      set.color = String(($('qr-set-color') && $('qr-set-color').value) || 'rgba(0, 0, 0, 0)');
    });
  } catch (error) {
    toast('集合设置保存失败：' + error.message, 'err');
    renderQuickReplyManager();
  }
}
async function qrManagerImport() {
  var input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.onchange = async function () {
    var file = input.files && input.files[0];
    if (!file) return;
    try {
      var replaced = false;
      var set = await qrImportJson(await file.text(), false, file.name, async function (incoming) {
        replaced = await qrConfirmReplace(incoming);
        return replaced;
      });
      if (!set) return;
      qrManagerSelect(set.name);
      toast('已导入 ' + set.name + (replaced ? '，原来的生效范围不变' : '，默认不绑定自动执行'), 'ok');
    } catch (error) {
      toast('导入失败：' + error.message, 'err');
    }
  };
  input.click();
}
async function qrManagerRun(setName, id) {
  try {
    var set = qrFindSet(setName),
      item = qrEntryById(set, id);
    if (!item) throw new Error('找不到条目');
    await qrExecuteEntry(set, item, {}, { isEditor: true });
    toast('已运行 ' + (item.label || id), 'ok');
  } catch (error) {
    toast(stscriptFormatError(error), 'err');
  }
}
async function qrManagerAddEntry() {
  var name = qrManagerSelectedName(),
    set = qrFindSet(name);
  if (!set) {
    toast('请先选择集合', 'info');
    return;
  }
  var label = await appInput('', '', '新建快捷栏条目', '条目名称', { okText: '新建条目' });
  if (label == null || !String(label).trim()) return;
  try {
    var item = null;
    await qrCommit(['meta'], function () {
      item = qrNormalizeEntry({ id: ++set.idIndex, label: String(label).trim(), showLabel: true });
      set.qrList.push(item);
    });
    qrManagerEdit(set.name, String(item.id));
  } catch (error) {
    toast('新建条目失败：' + error.message, 'err');
  }
}
async function qrManagerDeleteEntry(setName, id) {
  var set = qrFindSet(setName),
    item = qrEntryById(set, id);
  if (!item) return;
  if (
    typeof appConfirm === 'function' &&
    !(await appConfirm('删除条目「' + (item.label || id) + '」？', '删除条目', '删除'))
  )
    return;
  try {
    await qrCommit(['meta'], function () {
      set.qrList = set.qrList.filter(function (row) {
        return row !== item;
      });
    });
    toast('条目已删除', 'ok');
  } catch (error) {
    toast('删除条目失败：' + error.message, 'err');
  }
}
var _qrEntrySaving = false,
  _qrEntryTarget = null;
function focusQuickReplyEntryEdit(setName, id) {
  var root = $('qr-manager');
  if (!root || root.getAttribute('data-set') !== setName) return;
  var row = Array.from(root.querySelectorAll('.qr-entry-row')).find(function (node) {
    return node.dataset.qrEntry === String(id);
  });
  var button = row && row.querySelector('[data-qr-action="edit"]');
  if (button && button.getClientRects().length) button.focus({ preventScroll: true });
}
function setQrEntrySaveState(saving) {
  _qrEntrySaving = !!saving;
  var modal = $('qr-entry-modal');
  if (!modal) return;
  modal.querySelector('.modal-body').inert = _qrEntrySaving;
  modal.querySelectorAll('.modal-close, .modal-ft button').forEach(function (button) {
    button.disabled = _qrEntrySaving;
  });
}
registerModalClose('qr-entry-modal', {
  canClose: function () {
    return !_qrEntrySaving;
  },
  afterHide: function () {
    var target = _qrEntryTarget;
    _qrEntryTarget = null;
    // qrCommit redraws the list, detaching the button showModalSurface saved for focus return.
    if (target && (!document.activeElement || document.activeElement === document.body))
      focusQuickReplyEntryEdit(target.setName, target.id);
  },
});
function qrManagerEdit(setName, id) {
  if (modalSaveInFlight('qr-entry-modal')) return;
  var set = qrFindSet(setName),
    item = qrEntryById(set, id),
    body = $('qr-entry-modal-body'),
    save = $('qr-entry-save-btn');
  if (!item || !body) return;
  _qrEntryTarget = { setName: setName, id: String(item.id) };
  setQrEntrySaveState(false);
  $('qr-entry-modal-title').textContent = '编辑条目 · ' + (item.label || '未命名');
  body.innerHTML =
    '<div class="fg"><label for="qr-edit-label">名称</label><input id="qr-edit-label" value="' +
    escAttr(item.label) +
    '"></div>' +
    '<div class="fg"><label for="qr-edit-message">脚本</label><textarea id="qr-edit-message" class="code-input" rows="8" spellcheck="false">' +
    esc(item.message) +
    '</textarea></div>' +
    '<div class="fg"><label for="qr-edit-title">提示文字</label><input id="qr-edit-title" value="' +
    escAttr(item.title) +
    '" placeholder="长按或悬停时显示"></div>' +
    '<div class="fg"><label for="qr-edit-automation">自动化 ID</label><input id="qr-edit-automation" spellcheck="false" value="' +
    escAttr(item.automationId) +
    '"><div class="hint">与世界书条目的自动化 ID 相同时，该条目真正注入后会运行这条脚本。</div></div>' +
    '<fieldset class="fg"><legend>显示</legend><div class="ui-group field-group">' +
    qrSwitchRowHtml('qr-edit-icon-only', !!item.icon && item.showLabel !== true, '只显示图标') +
    qrSwitchRowHtml('qr-edit-hidden', item.isHidden, '从横栏隐藏') +
    '</div></fieldset>' +
    '<fieldset class="fg"><legend>自动运行时机</legend><div class="ui-group">' +
    qrCheckRowHtml('qr-edit-auto-user', item.executeOnUser, '用户消息后') +
    qrCheckRowHtml('qr-edit-auto-ai', item.executeOnAi, 'AI 消息后') +
    qrCheckRowHtml('qr-edit-auto-before', item.executeBeforeGeneration, '生成前') +
    qrCheckRowHtml('qr-edit-auto-chat', item.executeOnChatChange, '切换对话') +
    qrCheckRowHtml('qr-edit-auto-new', item.executeOnNewChat, '新建对话') +
    qrCheckRowHtml('qr-edit-auto-start', item.executeOnStartup, '启动时') +
    qrCheckRowHtml('qr-edit-prevent', item.preventAutoExecute, '阻止嵌套自动执行') +
    '</div></fieldset>';
  if (save) {
    save.onclick = function () {
      qrManagerSaveEdit(setName, String(item.id));
    };
  }
  openModal('qr-entry-modal');
}
function qrReadEntryForm() {
  return {
    label: String($('qr-edit-label').value || '').trim(),
    message: $('qr-edit-message').value,
    title: String($('qr-edit-title').value || ''),
    iconOnly: $('qr-edit-icon-only').checked,
    automationId: String($('qr-edit-automation').value || '').trim(),
    isHidden: $('qr-edit-hidden').checked,
    executeOnUser: $('qr-edit-auto-user').checked,
    executeOnAi: $('qr-edit-auto-ai').checked,
    executeBeforeGeneration: $('qr-edit-auto-before').checked,
    executeOnChatChange: $('qr-edit-auto-chat').checked,
    executeOnNewChat: $('qr-edit-auto-new').checked,
    executeOnStartup: $('qr-edit-auto-start').checked,
    preventAutoExecute: $('qr-edit-prevent').checked,
  };
}
function qrManagerSaveEdit(setName, id) {
  return runModalSave('qr-entry-modal', async function () {
    var set = qrFindSet(setName),
      item = qrEntryById(set, id);
    if (!item) return false;
    // Capture form inputs before queueing the commit so later DOM changes cannot leak into this save.
    var draft = qrReadEntryForm();
    setQrEntrySaveState(true);
    try {
      await qrCommit(['meta'], function () {
        item.label = draft.label || item.label;
        item.message = draft.message;
        item.title = draft.title;
        if (draft.iconOnly && !item.icon) item.icon = 'generic';
        item.automationId = draft.automationId;
        item.showLabel = !draft.iconOnly;
        item.isHidden = draft.isHidden;
        item.executeOnUser = draft.executeOnUser;
        item.executeOnAi = draft.executeOnAi;
        item.executeBeforeGeneration = draft.executeBeforeGeneration;
        item.executeOnChatChange = draft.executeOnChatChange;
        item.executeOnNewChat = draft.executeOnNewChat;
        item.executeOnStartup = draft.executeOnStartup;
        item.preventAutoExecute = draft.preventAutoExecute;
      });
    } catch (error) {
      toast('条目保存失败：' + error.message, 'err');
      return false;
    } finally {
      setQrEntrySaveState(false);
    }
    closeModal('qr-entry-modal');
    toast('条目已保存', 'ok');
    return true;
  });
}
