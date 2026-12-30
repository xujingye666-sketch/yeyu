// ===== Data Bank commands and attachment manager =====
function stscriptDataBankContext() {
  return dataBankContext(stscriptChar(), stscriptSess());
}
function stscriptDataBankSource(value, fallback) {
  return ['global', 'chat', 'character'].includes(value) ? value : fallback;
}
function stscriptDataBankCommand(action, names, callback, dryRun) {
  stscriptAddCommand({
    name: 'db' + action,
    aliases: ['databank' + action, 'data-bank' + action],
    dryRun: dryRun,
    namedArgumentList: names.map(function (name) {
      return { name: name };
    }),
    callback: callback,
  });
}
stscriptDataBankCommand('', [], function (args) {
  openDataBank(stscriptDataBankContext(), args._abortController);
  return '';
});
stscriptDataBankCommand(
  '-list',
  ['source', 'field'],
  function (args) {
    return JSON.stringify(
      dataBankRows(stscriptDataBankContext(), stscriptDataBankSource(args.source, ''), true).map(function (row) {
        return row.file[args.field === 'name' ? 'name' : 'url'];
      })
    );
  },
  'run'
);
stscriptDataBankCommand(
  '-get',
  ['source'],
  async function (args, value) {
    var row = dataBankFind(
      dataBankRows(stscriptDataBankContext(), stscriptDataBankSource(args.source, ''), true),
      value
    );
    if (row) return dataBankText(row.file);
    return stscriptDryRunning(args) ? '' : dataBankMissing(value);
  },
  'run'
);
stscriptDataBankCommand('-add', ['source', 'name'], function (args, value) {
  return dataBankAdd(stscriptDataBankContext(), stscriptDataBankSource(args.source, 'chat'), args.name, value);
});
stscriptDataBankCommand('-update', ['source', 'url', 'name'], function (args, value) {
  return dataBankUpdate(
    stscriptDataBankContext(),
    stscriptDataBankSource(args.source, 'chat'),
    [args.url, args.name].filter(Boolean),
    value
  );
});
stscriptDataBankCommand('-delete', ['source'], function (args, value) {
  return dataBankDelete(stscriptDataBankContext(), stscriptDataBankSource(args.source, 'chat'), value);
});
['disable', 'enable'].forEach(function (action) {
  stscriptDataBankCommand('-' + action, ['source'], function (args, value) {
    return dataBankSetDisabled(
      stscriptDataBankContext(),
      stscriptDataBankSource(args.source, ''),
      value,
      action === 'disable'
    );
  });
});
stscriptDataBankCommand(
  '-ingest',
  [],
  async function (args) {
    await dataBankIngest(stscriptDataBankContext(), '', { abortController: args._abortController });
    return '';
  },
  'network'
);
stscriptDataBankCommand('-purge', [], function () {
  return dataBankPurge(stscriptDataBankContext());
});
stscriptDataBankCommand(
  '-search',
  ['source', 'return', 'count', 'threshold'],
  async function (args, query) {
    var result = await dataBankSearch(stscriptDataBankContext(), String(args.source || ''), query, {
        count: args.count,
        threshold: args.threshold,
        abortController: args._abortController,
      }),
      mode = args.return || 'object',
      text = result.urls.join('\n');
    if (mode === 'chunks') return result.chunks;
    if (mode === 'object') return JSON.stringify(result.urls);
    if (mode === 'pipe') return text;
    if (mode === 'console') {
      console.info(result.urls);
      return '';
    }
    if (mode !== 'none' && !/^(chat|popup|toast)-(html|text)$/.test(mode)) throw new Error('未知返回方式：' + mode);
    return stscriptPromptReturn(mode.replace(/-text$/, '-html'), result.urls, {
      text: text,
      html: '<pre>' + esc(text) + '</pre>',
      title: '资料库检索结果',
    });
  },
  'network'
);
stscriptAddCommand({
  name: 'vector-files-state',
  dryRun: stscriptDryRunReadIfBlank,
  callback: async function (args, value) {
    if (String(value == null ? '' : value).trim()) await dataBankSaveSettings({}, stscriptIsTrue(String(value).trim()));
    return String(dataBankSettings().enabled);
  },
});
function dataBankDialogController(controller) {
  return (
    controller && {
      onAbort: function (handler) {
        if (controller.signal.aborted) queueMicrotask(handler);
        else controller.signal.addEventListener('abort', handler, { once: true });
      },
      offAbort: function (handler) {
        controller.signal.removeEventListener('abort', handler);
      },
    }
  );
}
async function dataBankEditDialog(context, source, file, controller) {
  var form = document.createElement('div');
  form.innerHTML =
    '<div class="fg"><label>附件名称<input data-bank-name></label></div><div class="fg"><label>文本内容<textarea data-bank-text rows="14"></textarea></label></div>';
  var name = form.querySelector('input'),
    text = form.querySelector('textarea');
  name.value = file ? file.name : '';
  name.disabled = !!file;
  text.value = file ? await dataBankText(file) : '';
  if (controller && controller.signal.aborted) throw vectorRetrievalAbortError();
  var result = await scriptDialog(
    file ? '编辑附件' : '新建文本附件',
    form,
    [
      { label: '取消', value: false },
      { label: '保存', value: true },
    ],
    { wide: true, abortController: dataBankDialogController(controller) }
  );
  if (controller && controller.signal.aborted) throw vectorRetrievalAbortError();
  if (!result) return;
  if (file) await dataBankUpdate(context, source, [file.url], text.value);
  else await dataBankAdd(context, source, name.value, text.value);
}
function dataBankSizeText(bytes) {
  var size = Number(bytes) || 0;
  return size < 1024
    ? size + ' B'
    : size < 1048576
      ? (size / 1024).toFixed(1) + ' KB'
      : (size / 1048576).toFixed(1) + ' MB';
}
function dataBankFieldHtml(key, label, control, hint) {
  return fieldRowHtml(label, 'data-bank-' + key, control + (hint ? '<div class="hint">' + hint + '</div>' : ''));
}
function dataBankNumberHtml(key, label, min, max) {
  return dataBankFieldHtml(
    key,
    label,
    '<input type="number" inputmode="numeric" id="data-bank-' +
      key +
      '" data-bank-setting="' +
      key +
      '" aria-label="' +
      label +
      '" min="' +
      min +
      '"' +
      (max == null ? '' : ' max="' + max + '"') +
      '>'
  );
}
function dataBankChoiceHtml(key, label, options) {
  return dataBankFieldHtml(
    key,
    label,
    '<select data-control="options" id="data-bank-' +
      key +
      '" data-bank-setting="' +
      key +
      '" aria-label="' +
      label +
      '">' +
      options
        .map(function (option) {
          return '<option value="' + option[0] + '">' + option[1] + '</option>';
        })
        .join('') +
      '</select>'
  );
}
function dataBankManagerHtml() {
  return (
    '<select data-control="segment" data-bank-source aria-label="附件归属"><option value="global">全局</option><option value="character">当前角色</option><option value="chat">当前对话</option></select>' +
    '<div class="data-bank-tools"><button type="button" class="btn primary" data-bank-upload>导入文件</button><button type="button" class="btn" data-bank-add>新建文本</button></div>' +
    '<input data-bank-files type="file" multiple hidden accept=".txt,.md,.markdown,.json,.csv,.xml,.html,.htm,.pdf,.epub">' +
    '<input data-bank-filter type="text" aria-label="搜索附件名称" placeholder="搜索附件名称">' +
    '<div data-bank-list></div><p class="hint" data-bank-status role="status"></p>' +
    '<section class="ui-section"><h3 class="ui-group-title">检索</h3><div class="ui-group field-group">' +
    speechSwitchField('data-bank-enabled', '生成时检索附件', false, '附件内容会发给语义检索接口建立索引，聊天模型只收到命中的片段。') +
    fieldRowHtml(
      '试一次检索',
      '',
      '<input data-bank-query aria-label="检索内容" placeholder="输入要找的内容"><div class="data-bank-tools"><button type="button" class="btn" data-bank-search>检索</button><button type="button" class="btn danger" data-bank-stop hidden>停止</button></div><pre class="data-bank-result" data-bank-result></pre>'
    ) +
    '</div><div class="data-bank-tools"><button type="button" class="btn" data-bank-ingest>建立索引</button><button type="button" class="btn danger" data-bank-purge>清除索引</button></div></section>' +
    '<section class="ui-section"><h3 class="ui-group-title">检索设置</h3><div class="ui-group field-group">' +
    dataBankNumberHtml('sizeThreshold', '超过多大才分块（KB）', 0) +
    dataBankNumberHtml('chunkSize', '每块字符数', 1) +
    dataBankNumberHtml('chunkCount', '最多片段数', 1) +
    dataBankNumberHtml('overlap', '重叠比例（%）', 0, 99) +
    dataBankChoiceHtml('position', '注入位置', [
      ['before_prompt', '主提示词前'],
      ['in_prompt', '主提示词后'],
      ['in_chat', '聊天中'],
      ['none', '不注入'],
    ]) +
    dataBankNumberHtml('depth', '聊天深度', 0, 100) +
    dataBankChoiceHtml('role', '消息角色', [
      ['system', '系统'],
      ['user', '用户'],
      ['assistant', '助手'],
    ]) +
    dataBankFieldHtml(
      'template',
      '片段模板',
      '<textarea id="data-bank-template" data-bank-setting="template" aria-label="片段模板" rows="3"></textarea>',
      '{{text}} 替换为命中片段；相似度门槛沿用「管理世界书 → 设置」里的数值。'
    ) +
    speechSwitchField('data-bank-shouldScan', '片段参与世界书扫描', false) +
    '</div><div class="data-bank-tools" data-bank-unsaved><button type="button" class="btn primary" data-bank-save>保存检索设置</button></div></section>'
  );
}
// One library at a time: its fields are found by id.
var _dataBankDialog = null;
function openDataBank(context, abortController) {
  if (_dataBankDialog) return _dataBankDialog;
  context = context || dataBankCurrent();
  var root = document.createElement('div'),
    running = null,
    closed = false;
  root.className = 'data-bank-manager';
  root.innerHTML = dataBankManagerHtml();
  root.querySelector('#data-bank-enabled').dataset.bankEnabled = '';
  root.querySelector('#data-bank-shouldScan').dataset.bankSetting = 'shouldScan';
  var source = root.querySelector('[data-bank-source]'),
    list = root.querySelector('[data-bank-list]'),
    status = root.querySelector('[data-bank-status]'),
    result = root.querySelector('[data-bank-result]'),
    unsaved = root.querySelector('[data-bank-unsaved]');
  ['input', 'change'].forEach(function (type) {
    root.addEventListener(type, function (event) {
      if (event.target.closest('[data-bank-setting], [data-bank-enabled]')) unsaved.hidden = false;
    });
  });
  source.value = context.session ? 'chat' : context.char ? 'character' : 'global';
  Array.from(source.options).forEach(function (option) {
    option.disabled = option.value === 'chat' ? !context.session : option.value === 'character' ? !context.char : false;
  });
  function refresh() {
    if (closed) return;
    root.querySelector('#data-bank-depth').closest('.fg').hidden =
      root.querySelector('#data-bank-position').value !== 'in_chat';
    syncFieldRows(root);
  }
  function settings() {
    var values = dataBankSettings();
    root.querySelector('[data-bank-enabled]').checked = values.enabled;
    root.querySelectorAll('[data-bank-setting]').forEach(function (input) {
      if (input.type === 'checkbox') input.checked = values[input.dataset.bankSetting];
      else input.value = values[input.dataset.bankSetting];
    });
    unsaved.hidden = true;
  }
  async function work(action) {
    if (running || closed) return;
    running = new AbortController();
    var controller = running;
    root.querySelector('[data-bank-stop]').hidden = false;
    root.querySelectorAll('button:not([data-bank-stop])').forEach(function (button) {
      button.disabled = true;
    });
    status.textContent = '处理中…';
    try {
      await action(controller);
      if (!closed) {
        status.textContent = '已完成';
        render();
      }
    } catch (error) {
      if (!closed) status.textContent = error.name === 'AbortError' ? '已停止' : String(error.message || error);
    } finally {
      if (running === controller) running = null;
      root.querySelector('[data-bank-stop]').hidden = true;
      root.querySelectorAll('button:not([data-bank-stop])').forEach(function (button) {
        button.disabled = false;
      });
      // Some of them were unavailable before the work began.
      refresh();
    }
  }
  function render() {
    var filter = root.querySelector('[data-bank-filter]').value.toLowerCase(),
      all = dataBankRows(context, source.value, true),
      rows = all.filter(function (row) {
        return row.file.name.toLowerCase().includes(filter);
      });
    root.querySelector('[data-bank-filter]').hidden = !all.length;
    list.className = rows.length ? 'ui-group' : '';
    list.innerHTML = rows.length
      ? ''
      : all.length
        ? '<div class="ui-empty"><strong>没有匹配的附件</strong><p>换一个关键词试试。</p></div>'
        : '<div class="ui-empty"><strong>这里还没有附件</strong><p>导入文件或新建文本后，可在生成时按含义检索。</p></div>';
    rows.forEach(function (row) {
      var box = document.createElement('div');
      box.className = 'data-bank-row';
      box.innerHTML =
        '<strong>' +
        esc(row.file.name) +
        '</strong><small>' +
        (row.file.disabled ? '已停用 · ' : '') +
        dataBankSizeText(row.file.size) +
        '</small><div class="session-manager-actions"></div>';
      function button(label, action) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn text sm' + (label === '删除' ? ' danger' : label === '编辑' ? ' accent' : '');
        btn.textContent = label;
        btn.onclick = function () {
          work(action);
        };
        box.lastElementChild.append(btn);
      }
      button(row.file.disabled ? '启用' : '停用', function () {
        return dataBankSetDisabled(context, row.source, row.file.url, !row.file.disabled);
      });
      button('编辑', function (controller) {
        return dataBankEditDialog(context, row.source, row.file, controller);
      });
      button('删除', async function (controller) {
        var confirmed = await scriptDialog(
          '删除附件',
          '<p>删除“' + esc(row.file.name) + '”？</p>',
          [
            { label: '取消', value: false },
            { label: '删除', value: true },
          ],
          { abortController: dataBankDialogController(controller) }
        );
        if (controller.signal.aborted) throw vectorRetrievalAbortError();
        if (confirmed) await dataBankDelete(context, row.source, row.file.url);
      });
      list.append(box);
    });
  }
  source.onchange = render;
  root.querySelector('[data-bank-filter]').oninput = render;
  root.querySelector('[data-bank-add]').onclick = function () {
    var scope = source.value;
    work(function (controller) {
      return dataBankEditDialog(context, scope, null, controller);
    });
  };
  var files = root.querySelector('[data-bank-files]');
  root.querySelector('[data-bank-upload]').onclick = function () {
    if (!running) files.click();
  };
  files.onchange = function () {
    var selected = Array.from(files.files),
      scope = source.value;
    files.value = '';
    work(async function (controller) {
      for (var file of selected) {
        var text = await dataBankExtractFile(file);
        if (controller.signal.aborted) throw vectorRetrievalAbortError();
        await dataBankAdd(context, scope, file.name, text);
      }
    });
  };
  root.querySelector('[data-bank-save]').onclick = function () {
    work(async function () {
      var patch = {};
      root.querySelectorAll('[data-bank-setting]').forEach(function (input) {
        patch[input.dataset.bankSetting] =
          input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value;
      });
      await dataBankSaveSettings(patch, root.querySelector('[data-bank-enabled]').checked);
      settings();
      refresh();
    });
  };
  root.querySelector('[data-bank-search]').onclick = function () {
    var query = root.querySelector('[data-bank-query]').value,
      scope = source.value;
    work(async function (controller) {
      var hits = await dataBankSearch(context, scope, query, { controller: controller });
      result.textContent = hits.chunks || '没有找到相关片段';
    });
  };
  root.querySelector('[data-bank-ingest]').onclick = function () {
    work(function (controller) {
      return dataBankIngest(context, '', { controller: controller });
    });
  };
  root.querySelector('[data-bank-purge]').onclick = function () {
    work(function () {
      return dataBankPurge(context);
    });
  };
  root.querySelector('[data-bank-stop]').onclick = function () {
    if (running) running.abort();
  };
  settings();
  render();
  root.addEventListener('input', refresh);
  root.addEventListener('change', refresh);
  // The controls find their fields by id, so they are drawn once the dialog holds them.
  requestAnimationFrame(refresh);
  _dataBankDialog = scriptDialog('附件资料库', root, [{ label: '关闭', value: false }], {
    wide: true,
    large: true,
    abortController: abortController,
  }).finally(function () {
    _dataBankDialog = null;
    closed = true;
    if (running) running.abort();
  });
  return _dataBankDialog;
}
