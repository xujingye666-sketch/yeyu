// Card-owned Risu controls. Values belong only to the current Risu conversation.
function risuToggleItems(template) {
  var items = [],
    group = null;
  String(template || '')
    .split('\n')
    .forEach(function (line) {
      var parts = line.split('='),
        key = parts[0],
        value = parts[1],
        type = parts[2],
        item;
      if (type === 'groupEnd') {
        group = null;
        return;
      }
      if (type === 'group') {
        group = { key: key, value: value || '', type: type, children: [] };
        items.push(group);
        return;
      }
      if (type !== 'divider' && !(value && (key || type === 'caption'))) return;
      item = {
        key: key,
        value: value || '',
        type: ['select', 'text', 'textarea', 'caption', 'divider'].includes(type) ? type : 'check',
        options: (parts[3] || '').split(','),
      };
      (group ? group.children : items).push(item);
    });
  return items;
}
function risuCardToggleItems(char) {
  var card = risuCardSources(char).card;
  return risuToggleItems(
    risuModuleText(char, 'customModuleToggle') + '\n' + (card.toggles || card.customModuleToggle || '')
  );
}
// chatVar.svelte.ts getToggleDefaults: an option the reader never touched reads as off, the first choice or empty
// text. Names the card does not declare still read 'null'.
function risuToggleDefaults(char) {
  var values = {};
  (function collect(rows) {
    rows.forEach(function (item) {
      if (item.type === 'group') collect(item.children);
      else if (item.type === 'check' || item.type === 'select') values['toggle_' + item.key] = '0';
      else if (item.type === 'text' || item.type === 'textarea') values['toggle_' + item.key] = '';
    });
  })(risuCardToggleItems(char));
  return values;
}
function syncRisuOptionsUI() {
  var char = getChar(),
    button = $('risu-options-btn'),
    modal = $('risu-options-modal');
  if (button) button.hidden = !isRisuCharacter(char);
  var expressionButton = $('expression-manager-btn');
  if (expressionButton) expressionButton.hidden = isRisuCharacter(char);
  if (
    modal &&
    modal.classList.contains('open') &&
    (!char || modal.dataset.owner !== char.id + ':' + getActiveSession(char.id).id)
  )
    closeModal('risu-options-modal');
}
async function risuSetToggle(char, session, key, value) {
  await risuWithExecution(char, session, {}, function (context) {
    context.state.globalVars['toggle_' + key] = String(value);
    context.state.changedGlobals.add('toggle_' + key);
  });
  risuShowConversationChange(char, session);
}
// Repaints the conversation on screen after its variables changed.
function risuShowConversationChange(char, session) {
  if (getChar() !== char || getActiveSession(char.id) !== session) return;
  renderChat();
  scheduleTokensBar(char);
}
function risuElement(tag, className, text) {
  var el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}
function openRisuOptions() {
  var char = getChar(),
    session = char && getActiveSession(char.id);
  if (!isRisuCharacter(char) || !session) return;
  closeChatTools();
  var host = $('risu-options-body'),
    modal = $('risu-options-modal'),
    sources = risuCardSources(char),
    values = Object.assign(risuToggleDefaults(char), session.risu && session.risu.globalVariables),
    items = risuCardToggleItems(char);
  host.replaceChildren();
  modal.dataset.owner = char.id + ':' + session.id;
  function appendItems(parent, rows) {
    var card = null;
    rows.forEach(function (item) {
      if (['group', 'caption', 'divider'].includes(item.type)) card = null;
      if (item.type === 'group') {
        if (!item.children.length) return;
        var group = risuElement('details', 'ui-fold risu-option-group'),
          summary = risuElement('summary');
        summary.append(risuElement('span', 'ui-fold-title', item.value));
        group.append(summary);
        appendItems(group, item.children);
        parent.append(group);
        return;
      }
      if (item.type === 'caption' || item.type === 'divider') {
        parent.append(
          risuElement(
            item.type === 'caption' ? 'p' : 'h3',
            item.type === 'caption' ? 'hint' : 'ui-group-title',
            item.value
          )
        );
        return;
      }
      var row = risuElement('div', 'fg risu-option-row'),
        label = risuElement('label', '', item.type === 'check' ? '' : item.value),
        input;
      if (item.type === 'select') {
        input = risuElement('select');
        item.options.forEach(function (option, index) {
          var entry = risuElement('option', '', option);
          entry.value = String(index);
          input.append(entry);
        });
      } else {
        input = risuElement(item.type === 'textarea' ? 'textarea' : 'input');
        if (item.type !== 'textarea') input.type = item.type === 'check' ? 'checkbox' : 'text';
      }
      input.dataset.risuToggle = item.key;
      input.setAttribute('aria-label', item.value);
      if (item.type === 'check') input.checked = values['toggle_' + item.key] === '1';
      else input.value = values['toggle_' + item.key];
      input.addEventListener('change', async function () {
        var previous = values['toggle_' + item.key],
          value = item.type === 'check' ? (input.checked ? '1' : '0') : input.value;
        input.disabled = true;
        try {
          await risuSetToggle(char, session, item.key, value);
          values['toggle_' + item.key] = value;
        } catch (error) {
          if (item.type === 'check') input.checked = previous === '1';
          else input.value = previous;
          risuScriptError(error);
        } finally {
          input.disabled = false;
        }
      });
      input.id = 'risu-option-' + item.key;
      label.htmlFor = input.id;
      row.append(label);
      if (item.type === 'check') {
        var copy = risuElement('span', 'switch-copy'),
          control = risuElement('span', 'switch-control');
        copy.append(risuElement('strong', '', item.value));
        control.setAttribute('aria-hidden', 'true');
        row.classList.add('switch-field');
        label.className = 'switch-row';
        label.append(copy, input, control);
      } else row.append(input);
      if (!card) {
        card = risuElement('div', 'ui-group field-group');
        parent.append(card);
      }
      card.append(row);
    });
  }
  appendItems(host, items);
  var triggers = sources.triggers.filter(function (trigger) {
    return trigger.type === 'manual' && trigger.comment;
  });
  if (triggers.length) {
    host.append(risuElement('h3', 'ui-group-title', '卡片操作'));
    var actions = risuElement('div', 'risu-option-actions');
    host.append(actions);
    triggers.forEach(function (trigger) {
      var button = risuElement('button', 'btn', trigger.comment);
      button.type = 'button';
      button.dataset.risuManual = trigger.comment;
      button.addEventListener('click', async function () {
        if (getChar() !== char || getActiveSession(char.id) !== session) return;
        button.disabled = true;
        try {
          await runRisuManualTrigger(trigger.comment);
        } finally {
          button.disabled = false;
        }
      });
      actions.append(button);
    });
  }
  if (D.risuModules.length) host.append(risuElement('h3', 'ui-group-title', '模块'), risuCardModuleOptions(char));
  else if (!items.length && !triggers.length) host.append(risuElement('p', 'hint', '这张卡片没有额外选项。'));
  openModal('risu-options-modal');
}
