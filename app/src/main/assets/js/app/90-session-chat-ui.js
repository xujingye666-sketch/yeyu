// ===== Session management =====
var _sessionManagerOpen = false,
  _sessionManagerTimer = null;
var _pendingBranchMerge = null,
  _pendingBranchMergeChoice = null;
function copyJsonData(value) {
  return JSON.parse(JSON.stringify(value));
}
function syncEmptyHomeCopy() {
  const title = $('empty-home-title');
  const copy = document.querySelector('#empty-home .empty-home-copy');
  if (!title || !copy) return;
  const hasCharacters = !!(D && D.characters && D.characters.some(Boolean));
  title.textContent = hasCharacters ? '选择一个角色' : '还没有角色';
  copy.textContent = hasCharacters
    ? '从侧栏选择一个角色开始对话，或导入、创建新角色。'
    : '导入一张角色卡（PNG、JSON 或 CHARX），或从空白创建一个角色，就可以开始对话。';
}
function findSession(charId, sessionId) {
  var box = D.chats && D.chats[charId];
  return box && Array.isArray(box.sessions)
    ? box.sessions.find(function (sess) {
        return sess.id === sessionId;
      })
    : null;
}
function nextBranchName(box, parent) {
  var prefix = (parent.name || '对话') + ' · 支线 ',
    n = 1,
    names = new Set(
      (box.sessions || []).map(function (sess) {
        return sess.name;
      })
    );
  while (names.has(prefix + n)) n++;
  return prefix + n;
}
function nextSessionName(box, prefix) {
  prefix = String(prefix || '对话 ');
  var n = 1,
    names = new Set(
      (box.sessions || [])
        .filter(function (sess) {
          return !sess.parentSessionId;
        })
        .map(function (sess) {
          return sess.name;
        })
    );
  while (names.has(prefix + n)) n++;
  return prefix + n;
}
function sessionManagerRowsForQuery(sessions, query) {
  var all = Array.isArray(sessions) ? sessions : [],
    matched = window.YeyuPure.filterSessions(all, query),
    visible = new Set(
      matched.map(function (sess) {
        return String(sess.id);
      })
    ),
    children = Object.create(null),
    added = new Set(),
    rows = [];
  all.forEach(function (sess) {
    var parentId = String((sess && sess.parentSessionId) || '');
    if (parentId) (children[parentId] || (children[parentId] = [])).push(sess);
  });
  function add(sess) {
    var id = String((sess && sess.id) || '');
    if (!visible.has(id) || added.has(id)) return;
    added.add(id);
    rows.push(sess);
    (children[id] || []).forEach(add);
  }
  matched.forEach(function (sess) {
    var parentId = String((sess && sess.parentSessionId) || '');
    if (!parentId || !visible.has(parentId)) add(sess);
  });
  matched.forEach(add);
  return rows;
}
function returnToParentSession(sessionId) {
  var char = getChar();
  if (!char) return;
  var box = getSessions(char.id),
    branch = box.sessions.find(function (sess) {
      return sess.id === sessionId;
    }),
    parent =
      branch &&
      box.sessions.find(function (sess) {
        return sess.id === branch.parentSessionId;
      });
  if (!branch || !branch.parentSessionId) {
    toast('这不是分支对话', 'info');
    return;
  }
  if (!parent) {
    toast('父对话已被删除，无法返回', 'err');
    return;
  }
  switchSession(parent.id);
}
function isBranchReturnRevertMessage(msg) {
  return !!(msg && msg.role === 'system' && msg.kind === 'branch-return-revert');
}
function branchReturnText(value, limit) {
  return String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(0, Number(limit) || 1200));
}
function branchReturnLastMessageText(last) {
  last = last && typeof last === 'object' ? last : {};
  return (
    '角色：' +
    String(last.role || '') +
    '\n说话者：' +
    String(last.speaker || '') +
    '\n消息序号：' +
    Number(last.seq || 0) +
    '\n原文：' +
    String(last.content || '')
  );
}
registerModalClose('branch-merge-modal', {
  dismiss: function () {
    cancelBranchMergePreview();
    return true;
  },
});
function cancelBranchMergePreview() {
  _pendingBranchMerge = null;
  _pendingBranchMergeChoice = null;
  closeModal('branch-merge-modal');
}
function renderSessions() {
  const label = $('session-current'),
    char = getChar();
  if (!char) {
    if (label) label.textContent = '';
    closeSessionManager();
    return;
  }
  const c = getSessions(char.id),
    active =
      c.sessions.find(function (x) {
        return x.id === c.activeSid;
      }) || c.sessions[0];
  if (!active) return;
  // Generated branch names already end with "支线 N"; only renamed branches need the kind prefix.
  var kind = !active.parentSessionId
    ? ''
    : active.checkpoint
      ? '检查点 · '
      : branchSessionUsesGeneratedName(active)
        ? ''
        : '支线 · ';
  if (label) label.textContent = kind + active.name;
  syncLeadSessionName(char, active.name);
  var switcher = $('chat-session-switch');
  if (switcher) switcher.title = canonicalCharacterName(char) + ' · ' + active.name + ' · 切换对话';
  var count = $('session-count');
  if (count) count.textContent = c.sessions.length + ' 个对话';
  syncChatHeaderTyping();
  renderSessionManager();
}
// While a reply for the conversation on screen is being written, 「正在输入…」 takes the place of its name.
// Background work such as translation has no generation target, so it never reads as typing.
function syncChatHeaderTyping() {
  var heading = $('chat-session-switch');
  if (!heading) return;
  heading.classList.toggle('typing', typeof chatReplyBeingWritten === 'function' && chatReplyBeingWritten());
}
function renderSessionManager() {
  var panel = $('session-manager-panel'),
    list = $('session-manager-list'),
    char = getChar();
  if (!panel || !list || !char) return;
  transitionUiVisibility(panel, _sessionManagerOpen, function () {
    panel.classList.toggle('open', _sessionManagerOpen);
  });
  document.querySelectorAll('[aria-controls="session-manager-panel"]').forEach(function (button) {
    button.setAttribute('aria-expanded', String(_sessionManagerOpen));
  });
  if (!_sessionManagerOpen) return;
  var c = getSessions(char.id),
    q = String($('session-manager-search')?.value || '')
      .trim()
      .toLowerCase(),
    rows = sessionManagerRowsForQuery(c.sessions, q);
  list.innerHTML = rows.length
    ? rows
        .map(function (sess) {
          var active = sess.id === c.activeSid,
            parent =
              sess.parentSessionId &&
              c.sessions.find(function (x) {
                return x.id === sess.parentSessionId;
              }),
            children = c.sessions.filter(function (x) {
              return x.parentSessionId === sess.id;
            }).length,
            meta =
              sess.msgs.length +
              ' 条消息' +
              (active ? ' · 当前对话' : '') +
              (sess.parentSessionId
                ? ' · ' +
                  (sess.checkpoint ? '检查点' : '分支') +
                  (parent ? '，父对话：' + parent.name : '，父对话已删除')
                : '') +
              (children ? ' · ' + children + ' 条支线' : '');
          var returnBlocked =
              sess.parentSessionId && parent && typeof branchReturnReturnBlockedReason === 'function'
                ? branchReturnReturnBlockedReason(sess, parent)
                : '',
            branchActions = sess.parentSessionId
              ? parent
                ? '<button class="btn text sm" onclick="returnToParentSession(' +
                  jsArg(sess.id) +
                  ')">返回父对话</button>' +
                  (!sess.checkpoint && branchReturnHasNewMessages(sess)
                    ? returnBlocked
                      ? '<button class="btn text sm" disabled title="' +
                        escAttr(returnBlocked) +
                        '">分叉位置已整理，无法带回</button><small class="session-return-unavailable">可进入支线后手动复制需要的内容。</small>'
                      : '<button class="btn text sm" onclick="prepareBranchMerge(' +
                        jsArg(sess.id) +
                        ')">将支线带回父对话</button>'
                    : '')
                : '<button class="btn text sm" disabled>父对话已删除</button>'
              : '';
          return (
            '<div class="session-manager-row' +
            (active ? ' active' : '') +
            (sess.parentSessionId ? ' branch' + (parent ? '' : ' orphan') : '') +
            '"><button class="session-manager-main" onclick="switchSession(' +
            jsArg(sess.id) +
            ')"><strong>' +
            (sess.parentSessionId ? uiIcon('branch') : '') +
            esc(sess.name) +
            '</strong><small>' +
            esc(meta) +
            '</small></button><div class="session-manager-actions">' +
            branchActions +
            '<button class="btn text sm" onclick="renameSession(' +
            jsArg(sess.id) +
            ')">重命名</button><button class="btn text sm danger" onclick="deleteSession(' +
            jsArg(sess.id) +
            ')">' +
            (c.sessions.length > 1 ? '删除' : '清空') +
            '</button></div></div>'
          );
        })
        .join('')
    : '<div class="ui-empty">没有名称包含这个词的对话</div>';
}
function scheduleSessionManagerRender() {
  clearTimeout(_sessionManagerTimer);
  _sessionManagerTimer = setTimeout(renderSessionManager, 100);
}
function toggleSessionManager() {
  closeChatTools();
  _sessionManagerOpen = !_sessionManagerOpen;
  renderSessionManager();
  if (_sessionManagerOpen) $('session-manager-panel')?.focus({ preventScroll: true });
}

function closeChatTools() {
  var panel = $('chat-tools-panel'),
    button = $('chat-tools-toggle');
  if (!panel || !button) return;
  var restoreFocus = panel.contains(document.activeElement);
  transitionUiVisibility(panel, false, function () {
    panel.hidden = true;
  });
  button.setAttribute('aria-expanded', 'false');
  if (restoreFocus) button.focus({ preventScroll: true });
}
function toggleChatTools() {
  var panel = $('chat-tools-panel'),
    button = $('chat-tools-toggle');
  if (!panel || !button || !getChar()) return;
  if (!panel.hidden) return closeChatTools();
  closeSessionManager();
  transitionUiVisibility(panel, true, function () {
    panel.hidden = false;
  });
  button.setAttribute('aria-expanded', 'true');
  panel.focus({ preventScroll: true });
}
function closeSessionManager() {
  _sessionManagerOpen = false;
  var panel = $('session-manager-panel');
  if (panel) {
    var restoreFocus = panel.contains(document.activeElement);
    transitionUiVisibility(panel, false, function () {
      panel.classList.remove('open');
    });
    if (restoreFocus) $('chat-session-switch')?.focus({ preventScroll: true });
  }
  document.querySelectorAll('[aria-controls="session-manager-panel"]').forEach(function (button) {
    button.setAttribute('aria-expanded', 'false');
  });
}

function renameSession(sid) {
  var char = getChar();
  if (!char) return;
  var c = getSessions(char.id);
  var s = c.sessions.find(function (x) {
    return x.id === sid;
  });
  if (!s) return;
  $('rename-session-id').value = sid;
  $('rename-session-name').value = s.name || '';
  openModal('rename-session-modal');
  setTimeout(function () {
    var input = $('rename-session-name');
    if (input) {
      input.select();
    }
  }, 80);
}
function handleRenameSessionKey(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveRenameSession();
  }
}

async function saveRenameSession() {
  var char = getChar();
  if (!char) return;
  var sid = $('rename-session-id').value;
  var name = $('rename-session-name').value.trim();
  if (!name) {
    toast('名称不能为空', 'err');
    return;
  }
  var c = getSessions(char.id);
  var s = c.sessions.find(function (x) {
    return x.id === sid;
  });
  if (!s) return;
  var oldName = s.name;
  s.name = name;
  try {
    await saveData('sessions');
  } catch (error) {
    if (s.name === name) s.name = oldName;
    toast('重命名保存失败，原名称已恢复：' + error.message, 'err');
    return;
  }
  renderSessions();
  closeModal('rename-session-modal');
  toast('已重命名', 'ok');
}

function chatDescendantSessions(box, sessionId) {
  var sessions = box && Array.isArray(box.sessions) ? box.sessions : [],
    seen = new Set([String(sessionId || '')]),
    rows = [],
    pending = [String(sessionId || '')];
  while (pending.length) {
    var parentId = pending.shift();
    sessions.forEach(function (sess) {
      var id = String((sess && sess.id) || '');
      if (!id || seen.has(id) || String((sess && sess.parentSessionId) || '') !== parentId) return;
      seen.add(id);
      rows.push(sess);
      pending.push(id);
    });
  }
  return rows;
}
function chatSessionCascade(box, sessionId, includeRoot) {
  var target =
      box && Array.isArray(box.sessions)
        ? box.sessions.find(function (row) {
            return String((row && row.id) || '') === String(sessionId || '');
          })
        : null,
    descendants = target ? chatDescendantSessions(box, target.id) : [],
    rows = target && includeRoot ? [target].concat(descendants) : descendants;
  return {
    target: target,
    descendants: descendants,
    rows: rows,
    ids: rows.map(function (row) {
      return row.id;
    }),
  };
}
function chatSessionCascadeStillCurrent(box, cascade, includeRoot) {
  var current = chatSessionCascade(box, cascade.target.id, includeRoot);
  return (
    current.target === cascade.target &&
    current.rows.length === cascade.rows.length &&
    current.rows.every(function (row) {
      return cascade.rows.includes(row);
    })
  );
}
function removeChatSessionCascade(box, cascade, mutation) {
  var removed = new Set((cascade && cascade.ids) || []);
  for (var i = box.sessions.length - 1; i >= 0; i--) {
    if (!removed.has(box.sessions[i].id)) continue;
    if (typeof releaseRisuExecutionSession === 'function') releaseRisuExecutionSession(box.sessions[i]);
    if (typeof cancelGenerationPostCommit === 'function') cancelGenerationPostCommit(box.sessions[i]);
    if (mutation) mutation.splice(box.sessions, i, 1);
    else box.sessions.splice(i, 1);
  }
  unlinkCheckpoints(box, removed, mutation);
  return Array.from(removed);
}
// Branches copy their parent's messages, so a checkpoint may be linked from several conversations.
function unlinkCheckpoints(box, sessionIds, mutation) {
  (box.sessions || []).forEach(function (session) {
    (session.msgs || []).forEach(function (message) {
      if (!message || !sessionIds.has(message.checkpointSessionId)) return;
      if (mutation) mutation.capture(message, ['checkpointSessionId', 'checkpointName'], true);
      delete message.checkpointSessionId;
      delete message.checkpointName;
    });
  });
}

// 删除角色或对话留下的派生数据：所属流式草稿与主数据在同一次保存里删除，资料库附件向量在保存成功后
// 按剩余引用清理。`recycled` 是同一次保存移入回收站的内容，没有值得留的为 null。
function beginOwnedChatDataRemoval(charId, sessionIds, owners, recycled) {
  var drafts = typeof holdStreamDraftsForRemoval === 'function' ? holdStreamDraftsForRemoval(charId, sessionIds) : null,
    urls = typeof dataBankAttachmentUrls === 'function' ? dataBankAttachmentUrls(owners) : [];
  return {
    saveOptions: function (options) {
      return Object.assign({}, options, {
        clearStreamDraftIds: drafts ? drafts.ids : [],
        recycle: { put: recycled ? [recycled] : [] },
      });
    },
    release: function () {
      if (drafts) drafts.release();
    },
    commit: function () {
      if (drafts) drafts.commit().catch(function () {});
      if (Array.isArray(sessionIds)) forgetChatRuntime(charId, sessionIds);
      if (urls.length && typeof dataBankForgetAttachments === 'function')
        dataBankForgetAttachments(urls).catch(function (error) {
          console.warn('资料库向量缓存清理失败', error);
        });
    },
  };
}
// Work and view state kept in memory under conversations that are gone.
function forgetChatRuntime(charId, sessionIds) {
  forgetChatPages(charId, sessionIds);
  forgetMessageImageRuns(charId, sessionIds);
  clearStyleAuditStates(
    sessionIds.map(function (id) {
      return styleAuditStateKey(charId, id);
    })
  );
  sessionIds.forEach(function (id) {
    delete _providerCacheUsageBySession[id];
  });
}
function confirmChatSessionDeletion(cascade) {
  var lines = [
    '删除对话「' + cascade.target.name + '」？' + (recycledSessionRows(cascade.rows).length ? RECYCLE_BIN_NOTE : ''),
  ];
  if (cascade.descendants.length)
    lines.push(
      '同时删除 ' +
        cascade.descendants.length +
        ' 条后代支线：\n' +
        cascade.descendants
          .map(function (row) {
            return '• ' + row.name;
          })
          .join('\n')
    );
  return appConfirm(lines.join('\n\n'), '删除对话', cascade.descendants.length ? '删除对话及支线' : '删除');
}
async function deleteSession(sid) {
  if (refuseWhileChatClears(false, true) || blockDuringGeneration('删除对话')) return;
  var char = getChar();
  if (!char) return;
  if (!chatBoxHeld(char.id)) {
    try {
      await ensureChatBoxes([char.id]);
    } catch (error) {
      toast('对话读取失败，未删除：' + error.message, 'err');
      return;
    }
    if (getChar() !== char) return;
  }
  var c = getSessions(char.id);
  if (c.sessions.length <= 1) {
    await clearChat();
    return;
  }
  var cascade = chatSessionCascade(c, sid, true),
    s = cascade.target;
  if (!s) return;
  if (cascade.ids.length === c.sessions.length) {
    await clearChat(s.id);
    return;
  }
  if (!(await confirmChatSessionDeletion(cascade))) return;
  if (getChar() !== char || D.chats[char.id] !== c || !chatSessionCascadeStillCurrent(c, cascade, true)) return;
  if (typeof qrStopAndAwait === 'function') await qrStopAndAwait();
  else if (typeof stopStscriptRun === 'function') stopStscriptRun();
  if (getChar() !== char || D.chats[char.id] !== c || !chatSessionCascadeStillCurrent(c, cascade, true)) return;
  var mutation = createMutationJournal(),
    ownedData = beginOwnedChatDataRemoval(char.id, cascade.ids, cascade.rows, recycleSessions(char, c, cascade.rows));
  mutation.capture(c, ['activeSid'], true);
  removeChatSessionCascade(c, cascade, mutation);
  var leftActive = cascade.ids.includes(c.activeSid);
  if (leftActive) c.activeSid = c.sessions[0].id;
  mutation.seal();
  try {
    await saveData('sessions', ownedData.saveOptions());
  } catch (error) {
    mutation.rollback();
    ownedData.release();
    if (typeof syncRisuExecutionSessions === 'function') syncRisuExecutionSessions();
    toast('删除保存失败，对话和全部后代支线已恢复：' + error.message, 'err');
    return;
  }
  ownedData.commit();
  if (typeof clearMvuSessionRuntime === 'function') clearMvuSessionRuntime(char.id, cascade.ids);
  toast(
    cascade.descendants.length ? '对话和 ' + cascade.descendants.length + ' 条后代支线已删除' : '对话已删除',
    'info'
  );
  if (leftActive) {
    await finishSessionSwitch(char, null, getActiveSession(char.id));
    return;
  }
  renderChat();
  updateChatUI();
}

async function switchSession(sid) {
  const char = getChar();
  if (!char) return;
  if (!chatBoxHeld(char.id)) {
    await ensureChatBoxes([char.id]);
    if (getChar() !== char) return;
  }
  if (typeof qrStopAndAwait === 'function') await qrStopAndAwait();
  else if (typeof stopStscriptRun === 'function') stopStscriptRun();
  if (getChar() !== char) return;
  const c = getSessions(char.id),
    before = c.activeSid,
    from = c.sessions.find(function (sess) {
      return sess && sess.id === before;
    }),
    next = c.sessions.find(function (sess) {
      return sess && sess.id === sid;
    });
  if (!next) return;
  rememberCurrentChatPosition();
  if (before !== sid && typeof cancelGenerationPostCommit === 'function') cancelGenerationPostCommit(from);
  if (from && from !== next && typeof releaseRisuExecutionSession === 'function') releaseRisuExecutionSession(from);
  c.activeSid = sid;
  if (typeof adoptChatViewportReading === 'function') adoptChatViewportReading('switch-session');
  try {
    await saveData('sessions', { urgent: true });
  } catch (error) {
    if (c.activeSid === sid) c.activeSid = before;
    if (typeof adoptChatViewportReading === 'function') adoptChatViewportReading('switch-session-revert');
    // A reply being written here went on unseen while the other conversation was selected.
    renderChat();
    toast('对话切换保存失败：' + error.message, 'err');
    return;
  }
  await finishSessionSwitch(char, from, next);
}
// A new character or conversation brings its chat in under the background crossfade: the messages fade up
// as one layer, without replaying each row, and the header identity rises with them. Only opacity moves
// the message list, which may hold fixed card frontends and keyboard offsets.
function revealChatForeground() {
  var messages = $('chat'),
    tracks = [];
  if (messages && messages.getClientRects().length)
    tracks.push({ node: messages, frames: [{ opacity: 0.1 }, { opacity: 1 }] });
  [$('ch-avatar-shell'), $('chat-session-switch')].forEach(function (node) {
    if (node && node.getClientRects().length)
      tracks.push({
        node: node,
        frames: [
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'none' },
        ],
      });
  });
  if (tracks.length) runUiMotion(messages, tracks, '--motion-panel');
}
async function finishSessionSwitch(char, from, next) {
  function live() {
    return getChar() === char && getActiveSession(char.id) === next;
  }
  if (!live()) return false;
  var branchTransition = from && from !== next && (from.parentSessionId || next.parentSessionId);
  if (branchTransition && typeof markStreamDraftsStaleForSession === 'function')
    await markStreamDraftsStaleForSession(char.id, from.id, 'branch_switched');
  if (!live()) return false;
  if (typeof prepareRegexScriptDisplayTexts === 'function') await prepareRegexScriptDisplayTexts(char, next.msgs || []);
  if (!live()) return false;
  closeSessionManager();
  renderChat();
  updateChatUI();
  if (from !== next) revealChatForeground();
  if (typeof qrPerformAuto === 'function') await qrPerformAuto('executeOnChatChange', { current: live });
  if (!live()) return false;
  if (typeof presetTaskCall === 'function') {
    await presetTaskCall('onSessionChanged', next.id);
    if (!live()) return false;
    await presetTaskCall('onChatChanged', { characterId: char.id, sessionId: next.id });
  }
  return live();
}
// The quick replies and preset tasks that start with a conversation just created or emptied.
async function runNewChatScripts(char, session) {
  function live() {
    return getChar() === char && getActiveSession(char.id) === session;
  }
  if (typeof qrPerformAuto === 'function') await qrPerformAuto('executeOnNewChat', { current: live });
  if (!live() || typeof presetTaskCall !== 'function') return;
  await presetTaskCall('onSessionChanged', session.id);
  await presetTaskCall('onChatCreated', { characterId: char.id, sessionId: session.id }, { current: live });
}

async function addSession() {
  if (blockDuringGeneration('新建对话')) return;
  const char = getChar();
  if (!char) return;
  if (!chatBoxHeld(char.id)) {
    await ensureChatBoxes([char.id]);
    if (getChar() !== char) return;
  }
  const c = getSessions(char.id);
  var ownerSession = getActiveSession(char.id);
  var name = await appInput('', '', '新建对话', '对话名称，可留空', { okText: '新建对话' });
  if (name === null) return;
  if (getChar() !== char || D.chats[char.id] !== c || getActiveSession(char.id) !== ownerSession) return;
  // Snapshot immediately before the picker: its preview reads this same active conversation, and
  // the new conversation must keep the exact card options under which the greeting was chosen.
  var inheritedOptions =
    typeof risuInheritedCardOptions === 'function' ? risuInheritedCardOptions(getActiveSession(char.id)) : null;
  var greet = await chooseGreeting(char);
  if (greet === null) return;
  if (getChar() !== char || D.chats[char.id] !== c || getActiveSession(char.id) !== ownerSession) return;
  if (typeof qrStopAndAwait === 'function') await qrStopAndAwait();
  else if (typeof stopStscriptRun === 'function') stopStscriptRun();
  if (getChar() !== char || D.chats[char.id] !== c || getActiveSession(char.id) !== ownerSession) return;
  const s = createBlankSession((name && name.trim()) || nextSessionName(c, '对话 '));
  if (typeof risuApplyInheritedCardOptions === 'function') risuApplyInheritedCardOptions(s, inheritedOptions);
  var mutation = createMutationJournal(),
    selectedGreeting = typeof greet === 'object' ? greet.text : greet,
    openingIndex = typeof greet === 'object' ? greet.index : null;
  rememberCurrentChatPosition();
  mutation.capture(c, ['activeSid'], true);
  mutation.splice(c.sessions, c.sessions.length, 0, [s]);
  if (typeof releaseRisuExecutionSession === 'function') releaseRisuExecutionSession(ownerSession);
  if (typeof cancelGenerationPostCommit === 'function') cancelGenerationPostCommit(ownerSession);
  c.activeSid = s.id;
  if (typeof adoptChatViewportReading === 'function') adoptChatViewportReading('new-session');
  s.greetingChosen = true;
  if (selectedGreeting) {
    appendOpeningGreeting(char, s, selectedGreeting, openingIndex);
    if (typeof markCardFrontendChatCreated === 'function') markCardFrontendChatCreated(char, s);
  }
  mutation.seal();
  try {
    await saveData('sessions', { urgent: true });
  } catch (error) {
    mutation.rollback();
    if (typeof adoptChatViewportReading === 'function') adoptChatViewportReading('new-session-revert');
    renderChat();
    toast('新建对话保存失败：' + error.message, 'err');
    return;
  }
  if (getChar() !== char || getActiveSession(char.id) !== s) return;
  closeSessionManager();
  renderChat();
  updateChatUI();
  scrollChatToBottomAfterRender();
  if (selectedGreeting) queueOpeningMediaHydration(char, Number.isInteger(openingIndex) ? openingIndex : 0);
  await runNewChatScripts(char, s);
  toast('新对话已创建', 'ok');
  offerRisuOnboarding(char, s);
}

function branchSessionUsesGeneratedName(sess) {
  return /^.+ · 支线 [1-9]\d*$/.test(String((sess && sess.name) || ''));
}
function detachSessionFromBranch(sess) {
  [
    'parentSessionId',
    'rootSessionId',
    'branchPointSeq',
    'branchPointIndex',
    'branchMemoryThroughSeq',
    'lastMergedSeq',
    'lastMergeAt',
    'lastMergeId',
    'lastMergeParentSeq',
    'lastMergeBridgeId',
    'forkAnchorVersion',
    'branchPointHash',
    'parentTailOrdinarySeqAtFork',
    'parentTailOrdinaryHashAtFork',
    'parentOrdinaryStateHashAtFork',
    'lastMergeParentStateHash',
    'checkpoint',
  ].forEach(function (key) {
    delete sess[key];
  });
}
function clearedSessionDraft(source, id) {
  var sess = Object.assign({}, source, { id: id, msgs: [] });
  sess.memoryStore = makeEmptyMemoryStore();
  [
    'worldBookRuntime',
    'stscriptVars',
    'scriptState',
    'risu',
    'startTriggerDone',
    'openingIndex',
    'quickReply',
    'storyDirection',
    'authorsNote',
    'tavernHelperMetadata',
    'tavernHelperChatLorebook',
    'tavernHelperAudio',
    'expressions',
    'promptInjections',
    'personaId',
    'temporaryUserName',
    'narratorName',
    'pickRerollSeed',
    'lockedBackground',
    'checkpoint',
  ].forEach(function (key) {
    delete sess[key];
  });
  sess.greetingChosen = true;
  return sess;
}

// Keep both identities so a failed save can undo just this clear, leaving concurrent appends intact.
function adoptClearedSession(sess, fresh, mutation) {
  if (typeof releaseRisuExecutionSession === 'function') releaseRisuExecutionSession(sess);
  mutation.splice(sess.msgs, 0, sess.msgs.length, fresh.msgs);
  fresh.msgs = sess.msgs;
  mutation.replaceRecord(sess, fresh);
}

function stscriptRefreshSessionUi(char, session) {
  function live() {
    return getChar() === char && (!char || getActiveSession(char.id) === session);
  }
  if (!live()) return Promise.resolve(false);
  var prepare =
    char && session && typeof prepareRegexScriptDisplayTexts === 'function'
      ? prepareRegexScriptDisplayTexts(char, session.msgs || [])
      : null;
  return Promise.resolve(prepare)
    .then(function () {
      if (!live()) return;
      if (char && session && typeof stscriptRestorePromptFilters === 'function')
        return stscriptRestorePromptFilters(char, session);
    })
    .then(function () {
      if (!live()) return false;
      closeSessionManager();
      renderCharList();
      renderChat();
      updateChatUI();
      return true;
    });
}
function stscriptReleaseCharacterRuntime(nextId) {
  if (typeof releaseCardScriptWorkersExcept === 'function') releaseCardScriptWorkersExcept(nextId);
  if (typeof invalidateBackgroundThemeRequest === 'function') invalidateBackgroundThemeRequest();
}
async function stscriptSelectCharacter(id) {
  if (typeof blockDuringGeneration === 'function' && blockDuringGeneration('切换角色')) return false;
  var target = D.characters.find(function (row) {
    return row && row.id === id;
  });
  if (!target) return false;
  var previous = D.currentCharId;
  if (D.currentCharId === target.id) return true;
  if (!chatBoxHeld(target.id)) {
    await ensureChatBoxes([target.id]);
    if (D.currentCharId !== previous) return false;
  }
  rememberCurrentChatPosition();
  stscriptReleaseCharacterRuntime(target.id);
  D.currentCharId = target.id;
  if (typeof adoptChatViewportReading === 'function') adoptChatViewportReading('stscript-select-character');
  try {
    await saveData('meta', { urgent: true });
  } catch (error) {
    if (D.currentCharId === target.id) D.currentCharId = previous;
    throw error;
  }
  if (typeof applyCharBackground === 'function')
    applyCharBackground(target).catch(function (error) {
      console.warn('角色背景适配失败', error);
    });
  await stscriptRefreshSessionUi(target, getActiveSession(target.id));
  return true;
}
async function stscriptSwitchSession(id) {
  if (typeof blockDuringGeneration === 'function' && blockDuringGeneration('切换对话')) return false;
  if (getChar() && !chatBoxHeld(getChar().id)) await ensureChatBoxes([getChar().id]);
  var char = getChar(),
    box = char && getSessions(char.id),
    next = box && findSession(char.id, id);
  if (!next) return false;
  var before = box.activeSid;
  rememberCurrentChatPosition();
  if (before !== next.id && typeof releaseRisuExecutionSession === 'function')
    releaseRisuExecutionSession(getActiveSession(char.id));
  if (before !== next.id && typeof cancelGenerationPostCommit === 'function')
    cancelGenerationPostCommit(
      box.sessions.find(function (session) {
        return session.id === before;
      })
    );
  box.activeSid = next.id;
  try {
    await saveData('sessions', { urgent: true });
  } catch (error) {
    if (box.activeSid === next.id) box.activeSid = before;
    throw error;
  }
  await stscriptRefreshSessionUi(char, next);
  return true;
}
function stscriptOpenSessionManager() {
  if (!getChar()) return false;
  closeChatTools();
  _sessionManagerOpen = true;
  renderSessionManager();
  var panel = $('session-manager-panel');
  if (panel) panel.focus({ preventScroll: true });
  return true;
}
async function stscriptCreateSession(options) {
  if (typeof blockDuringGeneration === 'function' && blockDuringGeneration('新建对话')) return false;
  options = options || {};
  var char = getChar();
  if (!char) throw new Error('当前没有可用角色');
  if (!chatBoxHeld(char.id)) {
    await ensureChatBoxes([char.id]);
    if (getChar() !== char) return false;
  }
  var box = getSessions(char.id),
    current = getActiveSession(char.id),
    cascade = options.deleteCurrent && current ? chatSessionCascade(box, current.id, true) : null;
  if (cascade) {
    if (!(await confirmChatSessionDeletion(cascade))) return false;
    if (typeof blockDuringGeneration === 'function' && blockDuringGeneration('新建对话')) return false;
    if (getChar() !== char || getActiveSession(char.id) !== current) return false;
  }
  if (cascade && !chatSessionCascadeStillCurrent(box, cascade, true)) return false;
  var mutation = createMutationJournal(),
    session = createBlankSession(String(options.name || '').trim() || nextSessionName(box, '对话 ')),
    ownedData = cascade
      ? beginOwnedChatDataRemoval(char.id, cascade.ids, cascade.rows, recycleSessions(char, box, cascade.rows))
      : null;
  mutation.capture(box, ['activeSid'], true);
  if (typeof risuApplyInheritedCardOptions === 'function')
    risuApplyInheritedCardOptions(
      session,
      typeof risuInheritedCardOptions === 'function' ? risuInheritedCardOptions(current) : null
    );
  session.greetingChosen = true;
  var greetings = typeof getGreetings === 'function' ? getGreetings(char) : [],
    greeting = greetings[0] || String(char.first_mes || '');
  if (greeting && typeof appendOpeningGreeting === 'function') {
    appendOpeningGreeting(char, session, greeting, 0);
    if (typeof markCardFrontendChatCreated === 'function') markCardFrontendChatCreated(char, session);
  }
  rememberCurrentChatPosition();
  if (cascade) removeChatSessionCascade(box, cascade, mutation);
  else {
    if (typeof releaseRisuExecutionSession === 'function') releaseRisuExecutionSession(current);
    if (typeof cancelGenerationPostCommit === 'function') cancelGenerationPostCommit(current);
  }
  mutation.splice(box.sessions, box.sessions.length, 0, [session]);
  box.activeSid = session.id;
  mutation.seal();
  try {
    await saveData('sessions', ownedData ? ownedData.saveOptions({ urgent: true }) : { urgent: true });
  } catch (error) {
    mutation.rollback();
    if (ownedData) ownedData.release();
    throw error;
  }
  if (ownedData) ownedData.commit();
  if (cascade && typeof clearMvuSessionRuntime === 'function') clearMvuSessionRuntime(char.id, cascade.ids);
  await stscriptRefreshSessionUi(char, session);
  return session;
}
async function stscriptRenameCurrentSession(name) {
  var char = getChar(),
    session = char && getActiveSession(char.id),
    text = String(name || '').trim();
  if (!session) return false;
  if (!text) throw new Error('/renamechat 需要新名称');
  var old = session.name;
  session.name = text;
  try {
    await saveData('sessions');
  } catch (error) {
    if (session.name === text) session.name = old;
    throw error;
  }
  renderSessions();
  return true;
}
async function stscriptDeleteCurrentSession() {
  if (typeof blockDuringGeneration === 'function' && blockDuringGeneration('删除对话')) return false;
  if (getChar() && !chatBoxHeld(getChar().id)) await ensureChatBoxes([getChar().id]);
  var char = getChar(),
    box = char && getSessions(char.id),
    session = char && getActiveSession(char.id);
  if (!session) return false;
  var cascade = chatSessionCascade(box, session.id, true);
  if (!(await confirmChatSessionDeletion(cascade))) return false;
  if (typeof blockDuringGeneration === 'function' && blockDuringGeneration('删除对话')) return false;
  if (getChar() !== char || getActiveSession(char.id) !== session) return false;
  if (!chatSessionCascadeStillCurrent(box, cascade, true)) return false;
  var mutation = createMutationJournal(),
    inheritedOptions = typeof risuInheritedCardOptions === 'function' ? risuInheritedCardOptions(session) : null,
    ownedData = beginOwnedChatDataRemoval(char.id, cascade.ids, cascade.rows, recycleSessions(char, box, cascade.rows));
  mutation.capture(box, ['activeSid'], true);
  removeChatSessionCascade(box, cascade, mutation);
  if (!box.sessions.length) {
    var replacement = createBlankSession('对话 1');
    if (typeof risuApplyInheritedCardOptions === 'function')
      risuApplyInheritedCardOptions(replacement, inheritedOptions);
    mutation.splice(box.sessions, 0, 0, [replacement]);
  }
  box.activeSid = box.sessions[0].id;
  mutation.seal();
  try {
    await saveData('sessions', ownedData.saveOptions({ urgent: true }));
  } catch (error) {
    mutation.rollback();
    ownedData.release();
    throw error;
  }
  ownedData.commit();
  if (typeof clearMvuSessionRuntime === 'function') clearMvuSessionRuntime(char.id, cascade.ids);
  await stscriptRefreshSessionUi(char, getActiveSession(char.id));
  return true;
}
async function stscriptCloseCurrentChat() {
  if (typeof blockDuringGeneration === 'function' && blockDuringGeneration('关闭对话')) return false;
  rememberCurrentChatPosition();
  var previous = D.currentCharId;
  if (!previous) return false;
  stscriptReleaseCharacterRuntime(null);
  D.currentCharId = null;
  try {
    await saveData('meta', { urgent: true });
  } catch (error) {
    if (D.currentCharId === null) D.currentCharId = previous;
    throw error;
  }
  if (D.currentCharId !== null) return false;
  if (typeof applyCharBackground === 'function') await applyCharBackground(null);
  await stscriptRefreshSessionUi(null, null);
  return true;
}
async function stscriptReloadCurrentChat() {
  var char = getChar(),
    session = char && getActiveSession(char.id);
  if (!session) return false;
  await stscriptRefreshSessionUi(char, session);
  return true;
}
function confirmChatClearing(char, parent, descendants) {
  var lines = [`清空与「${canonicalCharacterName(char)}」当前对话的所有记录？`];
  if (descendants.length)
    lines.push(
      '同时删除 ' +
        descendants.length +
        ' 条后代支线：\n' +
        descendants
          .map(function (row) {
            return '• ' + row.name;
          })
          .join('\n')
    );
  if (parent) lines.push('当前对话会解除与「' + parent.name + '」的支线关系，变成普通对话。');
  return appConfirm(lines.join('\n\n'), '清空对话', descendants.length ? '清空并删除支线' : '清空');
}
async function clearChat(sessionId) {
  if (refuseWhileChatClears(false, true) || blockDuringGeneration('清空对话')) return;
  const char = getChar();
  if (!char) return;
  // Its branches may sit in conversations not read yet; the confirmation has to list them all.
  if (!chatBoxHeld(char.id)) {
    try {
      await ensureChatBoxes([char.id]);
    } catch (error) {
      toast('对话读取失败，未清空：' + error.message, 'err');
      return;
    }
    if (getChar() !== char || blockDuringGeneration('清空对话')) return;
  }
  const box = getSessions(char.id),
    sess = sessionId
      ? box.sessions.find(function (row) {
          return row.id === sessionId;
        })
      : getActiveSession(char.id);
  if (!sess) return;
  const cascade = chatSessionCascade(box, sess.id, false),
    descendants = cascade.descendants,
    parent =
      sess.parentSessionId &&
      box.sessions.find(function (row) {
        return row.id === sess.parentSessionId;
      });
  if (!(await confirmChatClearing(char, parent, descendants))) return;
  function current() {
    return (
      getChar() === char &&
      box.sessions.includes(sess) &&
      (sessionId || getActiveSession(char.id) === sess) &&
      chatSessionCascadeStillCurrent(box, cascade, false)
    );
  }
  if (!current()) return;
  // The card options of the conversation being cleared drive both the preview and what it keeps,
  // so an emptied conversation opens on the same scene the picker showed.
  var inheritedOptions = typeof risuInheritedCardOptions === 'function' ? risuInheritedCardOptions(sess) : null;
  var greet = await chooseGreeting(char, {}, sess);
  if (greet === null || !current()) return;
  // Clearing a conversation other than the one being read leaves that one's scripts and expression alone.
  function open() {
    var selected = getActiveSession(char.id);
    return selected === sess || cascade.rows.includes(selected);
  }
  if (open()) {
    if (typeof qrStopAndAwait === 'function') await qrStopAndAwait();
    else if (typeof stopStscriptRun === 'function') stopStscriptRun();
    if (!current()) return;
    if (typeof cancelExpressionClassification === 'function') cancelExpressionClassification();
  }
  if (refuseWhileChatClears(false, true) || blockDuringGeneration('清空对话')) return;
  // Like switching or deleting a conversation, clearing it retires its pending post-reply work (memory
  // summary and its review), which would otherwise report on messages that are gone.
  if (typeof cancelGenerationPostCommit === 'function') cancelGenerationPostCommit(sess);
  // An emptied conversation is a new chat to card scripts, as in ST where it is a new file: it takes a new
  // id, and nothing kept under the old one can reach it.
  var mutation = createMutationJournal(),
    clearedId = sess.id,
    freshId = uid(),
    retiredIds = [clearedId].concat(cascade.ids),
    fresh = clearedSessionDraft(sess, freshId),
    clearedGreeting = typeof greet === 'object' ? greet.text : greet,
    openingIndex = typeof greet === 'object' ? greet.index : null,
    ownedData,
    wasOpen;
  _chatClearing = sess;
  try {
    // Replay off the live box: a flush while the worker runs must still see the old conversation.
    if (parent && branchSessionUsesGeneratedName(sess, parent)) fresh.name = nextSessionName(box, '对话 ');
    if (parent) detachSessionFromBranch(fresh);
    if (typeof risuApplyInheritedCardOptions === 'function') risuApplyInheritedCardOptions(fresh, inheritedOptions);
    if (clearedGreeting) appendOpeningGreeting(char, fresh, clearedGreeting, openingIndex);
    if (mvuCanRun(char)) await refreshMvuAfterMutation(char, fresh, { mutation: mutation });
    if (!current()) {
      clearMvuSessionRuntime(char.id, [freshId]);
      return;
    }
    wasOpen = open();
    var recycled = recycleSessions(char, box, [cloneData(sess)].concat(cascade.rows));
    ownedData = beginOwnedChatDataRemoval(char.id, retiredIds, cascade.rows, recycled);
    mutation.capture(box, ['activeSid'], true);
    unlinkCheckpoints(box, new Set([clearedId]), mutation);
    removeChatSessionCascade(box, cascade, mutation);
    adoptClearedSession(sess, fresh, mutation);
    if (wasOpen) {
      box.activeSid = freshId;
      if (typeof adoptChatViewportReading === 'function') adoptChatViewportReading('clear-session');
    }
    if (clearedGreeting && typeof markCardFrontendChatCreated === 'function') markCardFrontendChatCreated(char, sess);
    if (typeof clearMvuSessionRuntime === 'function') clearMvuSessionRuntime(char.id, retiredIds);
    mutation.seal();
    await saveData('sessions', ownedData.saveOptions({ urgent: true }));
  } catch (error) {
    mutation.rollback();
    if (ownedData) ownedData.release();
    if (typeof clearMvuSessionRuntime === 'function') clearMvuSessionRuntime(char.id, [clearedId, freshId]);
    if (wasOpen && typeof adoptChatViewportReading === 'function') adoptChatViewportReading('clear-session-revert');
    if (typeof invalidateCardScriptStack === 'function') invalidateCardScriptStack(getChar());
    renderCharList();
    renderPersonaList();
    renderWBAll();
    renderWBSidebar();
    renderChat();
    updateChatUI();
    toast('清空保存失败，原对话和全部支线已恢复：' + error.message, 'err');
    return;
  } finally {
    _chatClearing = null;
  }
  ownedData.commit();
  refreshCardScriptLibraryContext(char, sess);
  if (typeof hostPromptReleaseSession === 'function') hostPromptReleaseSession(sess);
  if (getChar() === char && getActiveSession(char.id) === sess) {
    tavernAudioClearRuntime('bgm');
    tavernAudioClearRuntime('ambient');
    renderChat();
    updateChatUI();
    updateTokensBar(char);
    scrollChatToBottomAfterRender();
    if (clearedGreeting) queueOpeningMediaHydration(char, Number.isInteger(openingIndex) ? openingIndex : 0);
    await runNewChatScripts(char, sess);
  }
  toast(descendants.length ? '对话已清空，' + descendants.length + ' 条后代支线已删除' : '对话已清空', 'info');
  offerRisuOnboarding(char, sess);
}
