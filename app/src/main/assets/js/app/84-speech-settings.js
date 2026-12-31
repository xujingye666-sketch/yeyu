// Global speech shares the settings save transaction; character overrides use their own modal.
var _speechEditor = null,
  _speechGlobalEditor = null;
function activeSpeechEditor() {
  return _speechEditor || _speechGlobalEditor;
}
function speechEditorRoot(editor) {
  return $(editor.charId ? 'speech-settings-fields' : 'speech-global-fields');
}
function loadGlobalSpeechEditor() {
  _speechGlobalEditor = { config: copyJsonData(speechConfiguration(null)), readFull: !!speechSettings().readFull };
  $('speech-read-full').value = _speechGlobalEditor.readFull ? 'full' : 'dialogue';
  renderSpeechEditor(_speechGlobalEditor);
}
// What the open form says, both protocols side by side, for telling edits from the saved state.
function globalSpeechFormState() {
  if (!_speechGlobalEditor) return null;
  var editor = copyJsonData(_speechGlobalEditor);
  captureSpeechEditor(editor);
  var state = { protocol: speechResolvedVoice(editor.config).protocol, readFull: editor.readFull };
  ['minimax', 'openai'].forEach(function (protocol) {
    var voice = speechResolvedVoice(Object.assign({}, editor.config, { protocol: protocol })).voice;
    Object.keys(voice).forEach(function (key) {
      state[protocol + '.' + key] = voice[key];
    });
  });
  return state;
}
function globalSpeechSettingsDraft() {
  if (!_speechGlobalEditor) return D.settings.speech;
  captureSpeechEditor(_speechGlobalEditor);
  // Like the page's other optional services, a blank address only leaves speech unconfigured.
  if (String(speechResolvedVoice(_speechGlobalEditor.config).voice.apiUrl || '').trim())
    speechRequest(_speechGlobalEditor.config, '语音测试');
  return Object.assign({}, speechSettings(), {
    voice: copyJsonData(_speechGlobalEditor.config),
    readFull: _speechGlobalEditor.readFull,
  });
}
registerModalClose('speech-settings-modal', {
  onClose: function () {
    stopSpeech();
    _speechEditor = null;
  },
});
function openSpeechSettings() {
  var char = getChar();
  if (!char) return;
  var settings = speechSettings();
  _speechEditor = {
    charId: char.id,
    override: !!(settings.characters && settings.characters[char.id]),
    config: copyJsonData(speechConfiguration(char)),
  };
  $('speech-settings-title').textContent = '角色声音 · ' + char.name;
  renderSpeechEditor();
  openModal('speech-settings-modal');
}
function speechSwitchField(id, label, checked, hint, onChange) {
  return (
    '<div class="fg switch-field"><label class="switch-row" for="' +
    id +
    '"><span class="switch-copy"><strong>' +
    esc(label) +
    '</strong>' +
    (hint ? '<small>' + esc(hint) + '</small>' : '') +
    '</span><input id="' +
    id +
    '" type="checkbox"' +
    (checked ? ' checked' : '') +
    (onChange ? ' onchange="' + onChange + '"' : '') +
    '><span class="switch-control" aria-hidden="true"></span></label></div>'
  );
}
function speechSliderField(id, label, value, options) {
  var step = options.sliderStep || options.step || 1,
    inputStep = options.step || step,
    ends = options.ends
      ? '<div class="slider-ends" aria-hidden="true"><span>' +
        esc(options.ends[0]) +
        '</span><span>' +
        esc(options.ends[1]) +
        '</span></div>'
      : '';
  return (
    '<div class="fg slider-field"><div class="slider-hd"><span>' +
    esc(label) +
    '</span><input class="slider-number" aria-label="' +
    escAttr(label) +
    '" type="number" id="' +
    id +
    '" min="' +
    options.min +
    '" max="' +
    options.max +
    '" step="' +
    inputStep +
    '" value="' +
    escAttr(String(value)) +
    '"></div><div class="slider" data-slider-for="' +
    id +
    '" data-step="' +
    step +
    '"' +
    (options.sliderMin != null ? ' data-min="' + options.sliderMin + '"' : '') +
    (options.rest != null ? ' data-rest="' + options.rest + '"' : '') +
    (options.center ? ' data-center' : '') +
    '></div>' +
    ends +
    '</div>'
  );
}
function speechEditorField(editor, voice, key, label, options) {
  options = options || {};
  var id = (editor.charId ? 'speech-field-' : 'speech-global-field-') + key,
    value = voice[key] == null ? '' : voice[key],
    input;
  if (options.type === 'slider') return speechSliderField(id, label, value, options);
  if (options.type === 'checkbox') return speechSwitchField(id, label, value, options.hint);
  if (key === 'language' && String(value).trim().toLowerCase() === 'auto') value = '';
  if (options.choices) {
    input =
      '<select id="' +
      id +
      '">' +
      options.choices
        .map(function (entry) {
          return (
            '<option value="' +
            escAttr(entry[0]) +
            '"' +
            (String(value) === entry[0] ? ' selected' : '') +
            '>' +
            esc(entry[1]) +
            '</option>'
          );
        })
        .join('') +
      '</select>';
  } else if (options.type === 'textarea') {
    input =
      '<textarea id="' +
      id +
      '" rows="3" placeholder="' +
      escAttr(options.placeholder || '') +
      '">' +
      esc(String(value)) +
      '</textarea>';
  } else {
    input =
      '<input id="' +
      id +
      '" type="' +
      (options.type || 'text') +
      '" value="' +
      escAttr(String(value)) +
      '"' +
      (options.placeholder ? ' placeholder="' + escAttr(options.placeholder) + '"' : '') +
      (options.emptyLabel ? ' data-empty="' + escAttr(options.emptyLabel) + '"' : '') +
      (options.min != null
        ? ' min="' + options.min + '" max="' + options.max + '" step="' + (options.step || 1) + '"'
        : '') +
      (options.type === 'password' ? ' data-control="secret" autocomplete="off"' : '') +
      '>';
  }
  return fieldRowHtml(
    label,
    id,
    input.replace(
      /^<(\w+)/,
      '<$1 aria-label="' + escAttr(label) + '"' + (options.choices ? ' data-control="options"' : '')
    ) + (options.hint ? '<div class="hint">' + esc(options.hint) + '</div>' : '')
  );
}
function captureSpeechEditor(editor) {
  editor = editor || activeSpeechEditor();
  if (!editor) return;
  var resolved = speechResolvedVoice(editor.config),
    protocol = resolved.protocol,
    voice = resolved.voice;
  var inputs = Array.from(speechEditorRoot(editor).querySelectorAll('[id*="field-"]'));
  // The speed everyone hears by default sits on the page's content category, outside the section.
  if (!editor.charId) inputs.push($('speech-global-field-speed'));
  inputs.forEach(function (input) {
    var key = input.id.split('field-')[1];
    if (key === 'language') {
      // Blank or "自动" in the UI maps back to the provider's "auto" language boost.
      var lang = String(input.value || '').trim();
      voice.language = !lang || lang === '自动' ? 'auto' : lang;
      return;
    }
    voice[key] =
      input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value;
  });
  editor.config[protocol] = voice;
  if (!editor.charId) editor.readFull = $('speech-read-full').value === 'full';
}
function changeSpeechProtocol(value) {
  captureSpeechEditor();
  activeSpeechEditor().config.protocol = value;
  renderSpeechEditor();
}
function changeSpeechOverride(value) {
  captureSpeechEditor();
  _speechEditor.override = value;
  renderSpeechEditor();
}
function speechAdvancedFields(protocol, field) {
  var advanced = '';
  if (protocol === 'openai') {
    advanced += field('customVoice', '使用自定义声音 ID', { type: 'checkbox' });
    advanced += field('instructions', '风格指令', {
      type: 'textarea',
      hint: '填写语气、情绪或口音要求；需模型支持，tts-1 系列不支持。',
    });
  } else {
    advanced += field('vol', '音量', {
      type: 'slider',
      min: 0.01,
      sliderMin: 0.05,
      max: 10,
      step: 0.01,
      sliderStep: 0.05,
      rest: 1,
      ends: ['轻', '响'],
    });
    advanced += field('pitch', '音调', {
      type: 'slider',
      min: -12,
      max: 12,
      step: 1,
      center: true,
      rest: 0,
      ends: ['低', '高'],
    });
    advanced += field('emotion', '情绪', {
      choices: [
        ['', '自动'],
        ['happy', '高兴'],
        ['sad', '悲伤'],
        ['angry', '生气'],
        ['fearful', '害怕'],
        ['disgusted', '厌恶'],
        ['surprised', '惊讶'],
        ['calm', '平静'],
        ['fluent', '流畅'],
        ['whisper', '低语'],
      ],
      hint: '自动根据文本判断；流畅与低语等可用项取决于模型。',
    });
    advanced += field('language', '语言增强', {
      placeholder: '自动',
      emptyLabel: '自动',
      hint: '留空自动识别；例如 Chinese（普通话）、Chinese,Yue（粤语）。',
    });
    advanced += field('normalization', '数字与文本读法', {
      choices: [
        ['', '默认'],
        ['basic', '基础规范化'],
        ['quality', '高质量规范化'],
      ],
      hint: '高质量可能增加等待时间，需模型支持。',
    });
    advanced += field('latex', '朗读 LaTeX 公式（中文）', { type: 'checkbox' });
    advanced += field('modifyPitch', '声音明暗', {
      type: 'slider',
      min: -100,
      max: 100,
      step: 1,
      center: true,
      rest: 0,
      ends: ['深沉', '明亮'],
    });
    advanced += field('intensity', '声音强弱', {
      type: 'slider',
      min: -100,
      max: 100,
      step: 1,
      center: true,
      rest: 0,
      ends: ['强劲', '柔和'],
    });
    advanced += field('timbre', '声音质感', {
      type: 'slider',
      min: -100,
      max: 100,
      step: 1,
      center: true,
      rest: 0,
      ends: ['浑厚', '清脆'],
    });
    advanced += field('effect', '声音效果', {
      choices: [
        ['', '无'],
        ['spacious_echo', '空旷回声'],
        ['auditorium_echo', '礼堂回声'],
        ['lofi_telephone', '电话音效'],
        ['robotic', '机器人'],
      ],
    });
    advanced += field('pronunciation', '读音词典', {
      type: 'textarea',
      placeholder: '处理/(chu3)(li3)',
      hint: '每行一条：原文/读法。',
    });
    advanced += field('mix', '混合音色', {
      type: 'textarea',
      placeholder: 'female-shaonv/70\nfemale-chengshu/30',
      hint: '最多 4 行：音色 ID/权重（1～100），填写后替代上方单一音色。',
    });
  }
  return advanced;
}
function renderSpeechEditor(editor) {
  editor = editor || activeSpeechEditor();
  var resolved = speechResolvedVoice(editor.config),
    protocol = resolved.protocol,
    field = speechEditorField.bind(null, editor, resolved.voice),
    common =
      field('apiUrl', '接口地址', { hint: '可填基础地址或完整接口地址。' }) +
      field('apiKey', 'API Key', { type: 'password' }) +
      field('model', '模型') +
      field('voice', '音色 ID'),
    speed = {
      min: protocol === 'openai' ? 0.25 : 0.5,
      max: protocol === 'openai' ? 4 : 2,
      step: 0.01,
    },
    advanced = '';
  if (editor.charId)
    advanced = field(
      'speed',
      '语速',
      Object.assign({ type: 'slider', sliderStep: 0.05, rest: 1, ends: ['慢', '快'] }, speed)
    );
  else {
    $('speech-global-field-speed').min = String(speed.min);
    $('speech-global-field-speed').max = String(speed.max);
    $('speech-global-field-speed').value = String(resolved.voice.speed);
  }
  advanced += speechAdvancedFields(protocol, field);
  var protocolId = editor.charId ? 'speech-protocol' : 'speech-global-protocol',
    fields =
      '<section class="ui-section"><h3 class="ui-group-title">接口</h3><div class="ui-group field-group">' +
      fieldRowHtml(
        '协议',
        protocolId,
        '<select id="' +
          protocolId +
          '" data-control="options" aria-label="协议" onchange="changeSpeechProtocol(this.value)"><option value="minimax"' +
          (protocol === 'minimax' ? ' selected' : '') +
          '>MiniMax</option><option value="openai"' +
          (protocol === 'openai' ? ' selected' : '') +
          '>OpenAI 兼容</option></select>'
      ) +
      common +
      '</div></section><section class="ui-section"><h3 class="ui-group-title">高级</h3><div class="ui-group field-group">' +
      advanced +
      '</div></section>',
    root = speechEditorRoot(editor);
  root.innerHTML = !editor.charId
    ? fields
    : '<section class="ui-section"><div class="ui-group field-group">' +
      speechSwitchField(
        'speech-override',
        '使用单独的声音',
        editor.override,
        '关闭时使用「设置 → 语音朗读」的默认声音。',
        'changeSpeechOverride(this.checked)'
      ) +
      '</div></section><div class="speech-fields"' +
      (editor.override ? '' : ' hidden') +
      '>' +
      fields +
      '</div>';
  syncFieldRows(root);
}
async function saveSpeechSettings() {
  if (!_speechEditor) return;
  captureSpeechEditor();
  var editor = _speechEditor,
    before = D.settings.speech,
    next = copyJsonData(speechSettings());
  try {
    if (editor.override) speechRequest(editor.config, '语音测试');
    if (
      !D.characters.some(function (char) {
        return char.id === editor.charId;
      })
    )
      throw new Error('角色已不存在');
    next.characters = Object.assign({}, next.characters);
    if (editor.override) next.characters[editor.charId] = copyJsonData(editor.config);
    else delete next.characters[editor.charId];
    D.settings.speech = next;
    await saveData('meta');
    stopSpeech();
    closeModal('speech-settings-modal');
    toast('语音设置已保存', 'ok');
  } catch (error) {
    if (D.settings.speech === next) D.settings.speech = before;
    toast(error.message, 'err');
  }
}
async function previewSpeechVoice() {
  if (_speechRun && _speechRun.preview) {
    stopSpeech();
    return;
  }
  captureSpeechEditor();
  var editor = activeSpeechEditor(),
    config = editor.charId && !editor.override ? speechSettings().voice || { protocol: 'minimax' } : editor.config;
  var playing = speechPlay('你好，很高兴与你见面。', getChar(), null, config);
  // speechPlay creates _speechRun before its first await; tag it so the preview button flips to Stop immediately.
  if (_speechRun) {
    _speechRun.preview = true;
    refreshSpeechUi();
  }
  await playing;
}
