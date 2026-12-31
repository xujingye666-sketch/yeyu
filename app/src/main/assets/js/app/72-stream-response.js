// ===== Streaming response, SSE, and paint throttling =====
// 光标跟在最后一个字后面：沿最后一个能容纳行内内容的元素往下走，自成一块的节点停在它外面。
var STREAM_CURSOR_INLINE_HOSTS =
  /^(?:P|DIV|SPAN|EM|STRONG|B|I|U|S|DEL|SMALL|MARK|CODE|PRE|BLOCKQUOTE|UL|OL|LI|H1|H2|H3|H4|H5|H6)$/;
// 一条回复还没有看得见的内容时，聊天里由三个点占着它的位置：新回复在列表底部另起一行，重新生成和新候选
// 就在原来那一行里，旧内容先收起，停止或失败时原样放回。续写的前文一直在，等待时由状态条说明。
// 等到画得出东西才换成正文，见 streamResponse 的 streamShowsReply；整段返回的回复由提交换上。
var _streamPendingIndicatorOwner = null,
  // 指示行被整屏重绘拿掉后会原样补回；入场动效每个归属只放一次。
  _streamPendingIndicatorArrived = null,
  // 已经画出内容的那一轮；同一轮自动重试、自动补写时，屏幕上还有正文就不再退回三个点。
  _streamShownTarget = null;
var STREAM_PENDING_DOTS =
  '<span class="stream-pending-dots" aria-hidden="true"><span></span><span></span><span></span></span>';
function streamPendingIndicatorHtml(char) {
  var avatar = displayImageSrc(char, 'avatar_image'),
    avatarHtml = avatar ? '<img src="' + escAttr(avatar) + '" alt="">' : '';
  return (
    messageAvatarHtml(avatarHtml) +
    immersiveMessageHeadHtml(char, 'assistant', avatarHtml) +
    '<div class="msg-body">' +
    STREAM_PENDING_DOTS +
    '</div>'
  );
}
// The row of the reply a regeneration or new candidate replaces, null for a new reply.
function streamPendingRow(ct, owner) {
  if (!owner || !['regenerate', 'swipe'].includes(owner.mode)) return null;
  return ct.querySelector(':scope > [data-msg-seq="' + Number(owner.messageSeq) + '"]');
}
function syncStreamPendingRow(ct, waiting) {
  ct.querySelectorAll(':scope > .stream-waiting:not(#stream-msg)').forEach(function (row) {
    if (row === waiting) return;
    writeChatRows(function () {
      row.classList.remove('stream-waiting');
      row.querySelectorAll('.msg-bubble > .stream-pending-dots').forEach(function (dots) {
        dots.remove();
      });
    });
  });
  var bubble = waiting && waiting.querySelector('.msg-bubble');
  if (
    !bubble ||
    (waiting.classList.contains('stream-waiting') && bubble.querySelector(':scope > .stream-pending-dots'))
  )
    return;
  writeChatRows(function () {
    waiting.classList.add('stream-waiting');
    bubble.insertAdjacentHTML('afterbegin', STREAM_PENDING_DOTS);
  });
}
function syncStreamPendingIndicator() {
  var ct = $('chat');
  if (!ct) return;
  var existing = ct.querySelector('#stream-pending-indicator'),
    owner = _streamPendingIndicatorOwner,
    char = generationTargetCharacter(owner),
    // 已经有气泡在吐字就不再等，无论这一轮是怎么回到 preparing 的。
    waits =
      !!char &&
      chatViewportTargetVisible(owner) &&
      !(_streamShownTarget === owner && ct.querySelector('.stream-active-bubble')),
    row = waits ? streamPendingRow(ct, owner) : null;
  syncStreamPendingRow(ct, row);
  if (!waits || owner.mode !== 'new' || newReplyRowShown(ct, owner)) {
    if (existing) existing.remove();
    syncGenerationStatusBar();
    return;
  }
  if (!existing) {
    existing = document.createElement('div');
    existing.id = 'stream-pending-indicator';
    existing.className = 'msg char stream-pending';
    existing.setAttribute('role', 'status');
    existing.setAttribute('aria-label', '正在生成');
    existing.innerHTML = streamPendingIndicatorHtml(char);
  }
  // 指示行是这条回复的占位，和它换成的气泡一样插在结尾哨兵之前，说话人切换的虚线才对两者一致；
  // 追加消息的 appendMessageDom 会把新消息插在它前面，所以它始终紧贴哨兵。
  var end = ct.querySelector(':scope > #chat-end-sentinel');
  if (end) {
    if (existing.nextSibling !== end) ct.insertBefore(existing, end);
  } else if (existing.parentNode !== ct || existing.nextSibling) ct.appendChild(existing);
  if (_streamPendingIndicatorArrived !== owner) {
    _streamPendingIndicatorArrived = owner;
    playChatArrival(existing);
  }
  syncGenerationStatusBar();
}
// While a new reply is being saved, a redraw already shows its message.
function newReplyRowShown(ct, owner) {
  var session = Number.isInteger(owner.messageIndex) ? generationSessionForTarget(owner) : null,
    reply = session && session.msgs[owner.messageIndex];
  return !!(reply && ct.querySelector(':scope > [data-msg-seq="' + Number(reply.seq) + '"]'));
}
// 生成态每轮都会切好几次，只有归属真的变了才动列表，免得给无关的状态切换加上一次 DOM 往返。
// 保存期间接着等：整段返回的回复要到提交后、脚本处理完才画出来，这时生成可能已经空闲。
function noteGenerationStateForStreamIndicator(state) {
  var target = generationTarget,
    owner = _unshownReply
      ? _unshownReply.target
      : (state === 'preparing' || state === 'streaming') &&
          target &&
          ['new', 'regenerate', 'swipe'].includes(String(target.mode || 'new'))
        ? target
        : state === 'committing' && _streamPendingIndicatorOwner === target
          ? target
          : null;
  if (state === 'idle') _streamShownTarget = null;
  if (owner === _streamPendingIndicatorOwner) return;
  _streamPendingIndicatorOwner = owner;
  holdChatReading(syncStreamPendingIndicator);
}
// 聊天里已经能看出这一轮在生成：三个点占着位置，或者新内容已经画出来了。
function chatShowsGenerationInline() {
  var ct = typeof $ === 'function' ? $('chat') : null;
  return !!(
    ct &&
    (ct.querySelector('#stream-pending-indicator, .stream-waiting:not(#stream-msg)') ||
      (_streamShownTarget && _streamShownTarget === generationTarget && ct.querySelector('.stream-active-bubble')))
  );
}
function clearStreamPendingIndicator() {
  if (!_streamPendingIndicatorOwner) return;
  _streamPendingIndicatorOwner = null;
  syncStreamPendingIndicator();
}
// What of a text can be seen: formatting characters, such as one without a width, draw nothing.
function visibleText(value) {
  return String(value || '')
    .replace(/\p{Cf}/gu, '')
    .trim();
}
// Whether markup draws anything for the reader: words, or something that is not text. Hidden notes a model writes
// before its reply, comments and blank lines draw nothing.
function displayHtmlShows(html) {
  if (!String(html || '').trim()) return false;
  var content = displayHtmlDrawn(html);
  return (
    !!visibleText(content.textContent) ||
    !!content.querySelector(
      'img, video, audio, canvas, svg, iframe, input, button, select, textarea, hr, ' +
        '.yeyu-card-frontend, .yeyu-card-media-missing, .risu-display-host, [data-label]'
    )
  );
}
// The markup without the parts that say they are not to be seen.
function displayHtmlDrawn(html) {
  var template = document.createElement('template');
  template.innerHTML = String(html || '');
  template.content
    .querySelectorAll(
      'style, script, template, [hidden], input[type="hidden" i], [style*="display:none" i], ' +
        '[style*="display: none" i], [style*="visibility:hidden" i], [style*="visibility: hidden" i]'
    )
    .forEach(function (node) {
      node.remove();
    });
  return template.content;
}
function removeStreamCursor(root) {
  var host = root || document;
  if (!host.querySelectorAll) return;
  host.querySelectorAll('.stream-cursor').forEach(function (node) {
    node.remove();
  });
}
function placeStreamCursor(slot) {
  if (!slot) return;
  // The last thing drawn, skipping blank text; words after an element end the text there, not inside it.
  function lastDrawn(parent) {
    var node = parent.lastChild;
    while (node && (node.nodeType === 8 || (node.nodeType === 3 && !node.data.trim()))) node = node.previousSibling;
    return node;
  }
  var host = slot;
  for (var depth = 0, last = lastDrawn(slot); depth < 32; depth++, last = lastDrawn(host)) {
    if (
      !last ||
      last.nodeType !== 1 ||
      !STREAM_CURSOR_INLINE_HOSTS.test(last.tagName) ||
      last.classList.contains('yeyu-card-frontend') ||
      last.classList.contains('risu-display-host') ||
      last.classList.contains('think-block')
    )
      break;
    host = last;
  }
  var cursor = document.createElement('span');
  cursor.className = 'stream-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  // In front of the line breaks the text ends with for now: behind them it would take a line that comes and goes.
  var end = null;
  for (
    var node = host.lastChild;
    node && (node.nodeName === 'BR' || (node.nodeType === 3 && !node.data.trim()));
    node = node.previousSibling
  )
    if (node.nodeName === 'BR') end = node;
  host.insertBefore(cursor, end);
}
function completionReasoningSignature(message) {
  var details = Array.isArray(message.reasoning_details) ? message.reasoning_details : [],
    encrypted = details.find(function (detail) {
      return (
        detail && detail.type === 'reasoning.encrypted' && detail.data && !/^(?:tool_|call_)/.test(detail.id || '')
      );
    });
  return (
    message.reasoning_signature || (message.extra && message.extra.signature) || (encrypted && encrypted.data) || ''
  );
}
var ANTI_FILTER_TOOL_ARG_KEYS = [
  'content',
  'actual_content',
  'text',
  'reply',
  'response',
  'output',
  'message',
  'acknowledged',
];
var ANTI_FILTER_TRIVIAL_ACK_PATTERN = /^(?:true|false|yes|no|ok|acknowledged|1|0)$/i;
function buildAntiFilterToolNameSet(outputToolName, antiFilterToolNames) {
  var names = new Set();
  if (outputToolName) names.add(String(outputToolName));
  if (Array.isArray(antiFilterToolNames)) {
    antiFilterToolNames.forEach(function (name) {
      if (name) names.add(String(name));
    });
  }
  return names;
}
function isAntiFilterToolCallName(name, toolNameSet) {
  var value = String(name || '');
  return !!(value && toolNameSet && toolNameSet.size && toolNameSet.has(value));
}
function extractAntiFilterToolArgFromObject(argsObj) {
  if (!argsObj || typeof argsObj !== 'object' || Array.isArray(argsObj)) return '';
  for (var i = 0; i < ANTI_FILTER_TOOL_ARG_KEYS.length; i++) {
    var key = ANTI_FILTER_TOOL_ARG_KEYS[i],
      val = argsObj[key];
    if (typeof val !== 'string' || !val) continue;
    if (key === 'acknowledged' && ANTI_FILTER_TRIVIAL_ACK_PATTERN.test(val.trim())) continue;
    return val;
  }
  return '';
}
function extractAntiFilterToolArgText(rawArgs) {
  var extracted = window.YeyuPure.extractJsonStringField(rawArgs, ANTI_FILTER_TOOL_ARG_KEYS);
  if (!extracted || !extracted.found) return { found: false, complete: false, value: '', fieldName: '' };
  if (extracted.fieldName === 'acknowledged') {
    if (!extracted.complete && extracted.value.length <= 16)
      return { found: false, complete: false, value: '', fieldName: '' };
    if (extracted.complete && ANTI_FILTER_TRIVIAL_ACK_PATTERN.test(extracted.value.trim()))
      return { found: false, complete: false, value: '', fieldName: '' };
  }
  return extracted;
}
function hasAntiFilterToolCall(toolCalls, toolNameSet) {
  if (!toolNameSet || !toolNameSet.size || !Array.isArray(toolCalls) || !toolCalls.length) return false;
  return toolCalls.some(function (call) {
    return !!(call && call.function && isAntiFilterToolCallName(call.function.name, toolNameSet));
  });
}
function extractOutputChannelToolContent(toolCalls, outputToolName, toolNameSet) {
  if (!toolNameSet || !toolNameSet.size || !Array.isArray(toolCalls) || !toolCalls.length) return '';
  var primaryParts = [],
    fallbackParts = [];
  toolCalls.forEach(function (call) {
    var fn = call && call.function;
    if (!fn || !isAntiFilterToolCallName(fn.name, toolNameSet)) return;
    var text = '';
    if (fn.arguments && typeof fn.arguments === 'object') {
      text = extractAntiFilterToolArgFromObject(fn.arguments);
    } else if (typeof fn.arguments === 'string' && fn.arguments) {
      var parsed = null;
      try {
        parsed = JSON.parse(fn.arguments);
      } catch {
        // Not JSON: keep the fallback value.
      }
      if (parsed && typeof parsed === 'object') text = extractAntiFilterToolArgFromObject(parsed);
      else {
        var extracted = extractAntiFilterToolArgText(fn.arguments);
        if (extracted && extracted.found && extracted.value) text = extracted.value;
      }
    }
    if (!text) return;
    if (outputToolName && String(fn.name) === outputToolName) primaryParts.push(text);
    else fallbackParts.push(text);
  });
  return primaryParts.length ? primaryParts.join('') : fallbackParts.join('');
}
function mergeOutputChannelText(plainText, toolText) {
  var plain = String(plainText || ''),
    tool = String(toolText || '');
  if (!tool) return plain;
  if (!plain.trim()) return tool;
  if (tool.indexOf(plain.trim()) >= 0) return tool;
  if (plain.indexOf(tool.trim()) >= 0) return plain;
  return plain + '\n' + tool;
}
function normalizeOutputChannelFinishReason(reason, hasAntiFilterTools) {
  var value = String(reason || '');
  if (hasAntiFilterTools && (value === 'tool_calls' || value === 'function_call')) return 'stop';
  return value;
}
function looksLikeSSETransport(resp, rawResponse, sawSSEEvents) {
  if (sawSSEEvents) return true;
  var contentType = String(
    (resp && resp.headers && resp.headers.get && resp.headers.get('content-type')) || ''
  ).toLowerCase();
  if (/\btext\/event-stream\b/.test(contentType)) return true;
  var text = String(rawResponse || ''),
    start = text.charCodeAt(0) === 0xfeff ? 1 : 0,
    hasSSELine = false;
  while (start < text.length) {
    var end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    var line = text.slice(start, end).trim();
    start = end + 1;
    if (!line) continue;
    if (line.charAt(0) !== ':' && !/^(?:event|id|retry|data):/.test(line)) return false;
    hasSSELine = true;
  }
  return hasSSELine;
}
function completionErrorStatus(json) {
  return (
    [json.status, json.error?.status, json.error?.code].map(Number).find(function (value) {
      return Number.isInteger(value) && value >= 100 && value <= 599;
    }) || 0
  );
}
function completionErrorFinishReason(error) {
  return String(error.stop_reason || error.candidate?.finishReason || '').toLowerCase();
}
// The reasoning a completion message or delta carries, taken from the first nonempty field.
function completionReasoningPart(source) {
  return (
    completionContentPart(source.reasoning_content, true) ||
    completionContentPart(source.reasoning, true) ||
    completionContentPart(source.thinking, true) ||
    ''
  );
}
// What one streamed completion frame says, read the same way by the main-chat stream and the auxiliary
// reader; each keeps its own termination rules, cleaning and result assembly.
// - error: the provider error the frame carries, ready to throw (null otherwise); a status picks the
//   wording, and a kind relayed by a translated native stream is kept when there is no status;
// - usage: the usage it reports (null otherwise); finishReason: the finish reason as sent;
// - refused: the delta or the message refuses (a 'refusal' finish reason is each reader's own check);
// - content and reasoning: the common parts, with reasoning taken from the first nonempty field;
// - delta: the source for reader-specific parts such as tool calls and reasoning signatures.
// A frame without a delta is read from its message, the way some relays send whole messages per frame.
function completionStreamFrame(json) {
  if (json.error) {
    var body = '';
    try {
      body = JSON.stringify(json.param ? { error: json.error, param: json.param } : json.error);
    } catch {
      body = String(json.error || '');
    }
    var status = completionErrorStatus(json),
      text = providerErrorText(json),
      error = new Error(status ? providerHttpErrorText(status, text) : text || '供应商在回复途中返回了错误');
    markGenerationInterruption(error, status ? 'provider_error' : json.interruptionReason || 'provider_error');
    if (status) error.status = status;
    error.responseText = body;
    return { error: error };
  }
  var choice = (json.choices && json.choices[0]) || {},
    delta = choice.delta || choice.message || {};
  return {
    error: null,
    usage: json.usage || null,
    finishReason: choice.finish_reason,
    refused: !!(delta.refusal || choice.message?.refusal),
    content: completionContentPart(delta.content, false) || '',
    reasoning: completionReasoningPart(delta),
    delta: delta,
  };
}
var completionFromJsonResponse = (function () {
  // Relays often answer quota, group or rate-limit failures with HTTP 200 and an error document; its own
  // words are the only diagnosis the user gets, so it fails as a provider error, not an empty reply.
  function completionErrorDocumentError(json, error) {
    var status = completionErrorStatus(json),
      detail = providerErrorMessage(json),
      providerError = new Error(
        detail || (status ? providerHttpErrorText(status) : providerErrorText(json) || '供应商返回了错误，没有生成回复')
      );
    markGenerationInterruption(providerError, 'provider_error');
    providerError.finishReason = completionErrorFinishReason(error);
    if (status) providerError.status = status;
    providerError.responseText = JSON.stringify(json);
    return providerError;
  }
  return function completionFromJsonResponse(json, options) {
    options = options || {};
    var error = json && typeof json === 'object' ? json.error : null;
    if (error && !(Array.isArray(json.choices) && json.choices.length)) throw completionErrorDocumentError(json, error);
    var choice = (json && json.choices && json.choices[0]) || {},
      message = choice.message || choice.delta || {},
      calls = options.calls || null,
      outputToolName = String(options.outputToolName || ''),
      antiFilterToolSet = buildAntiFilterToolNameSet(outputToolName, options.antiFilterToolNames),
      plainContent = completionContentPart(message.content, false) || '',
      toolContent = extractOutputChannelToolContent(message.tool_calls, outputToolName, antiFilterToolSet),
      content = mergeOutputChannelText(plainContent, toolContent),
      reasoning = completionReasoningPart(message);
    if (calls) calls.push(message);
    return {
      content: sanitizeText(content),
      reasoning: sanitizeText(reasoning),
      reasoning_signature: completionReasoningSignature(message),
      usage: (json && json.usage) || null,
      finishReason: message.refusal
        ? 'refusal'
        : normalizeOutputChannelFinishReason(choice.finish_reason, antiFilterToolSet.size > 0),
      sawAntiFilterToolCall: hasAntiFilterToolCall(message.tool_calls, antiFilterToolSet),
    };
  };
})();

function streamNodeHasClass(node, name) {
  return !!(node.classList && node.classList.contains(name));
}
// A card image that failed to load stands for the image of the same source that replaces it.
function sameStreamMediaSource(failed, image) {
  return (
    String(failed.getAttribute('data-yeyu-src') || '') ===
    String(image.getAttribute('data-yeyu-src') || image.getAttribute('src') || '')
  );
}
function streamMissingMediaMatches(current, next) {
  return (
    streamNodeHasClass(current, 'yeyu-card-media-missing') &&
    next.tagName === 'IMG' &&
    sameStreamMediaSource(current, next)
  );
}
// A Risu display slot is identified by its message, role and part, not by its growing text.
function sameStreamRisuSlot(current, next) {
  return ['data-risu-message-index', 'data-risu-role', 'data-risu-display-part'].every(function (name) {
    return current.getAttribute(name) === next.getAttribute(name);
  });
}
// Takes a node off a message whose new content is on the page already. A running card frontend the new content has as
// well, only at another depth, as when a block finished below wraps the whole message, moves there and runs on:
// moveBefore is the one move that does not reload its frame. A WebView without it starts the frontend anew.
function dropStreamNode(node) {
  var moved = false,
    row = node.nodeType === 1 && node.parentElement && (node.closest('.mes_text') || node.parentElement);
  if (row && typeof row.moveBefore === 'function')
    row.querySelectorAll('.yeyu-card-frontend:has(iframe)').forEach(function (frontend) {
      if (!node.contains(frontend)) return;
      var key = frontend.getAttribute('data-frontend-key'),
        place = Array.from(row.querySelectorAll('.yeyu-card-frontend:not(:has(iframe))')).find(function (other) {
          return !node.contains(other) && other.getAttribute('data-frontend-key') === key;
        });
      if (!place) return;
      place.parentNode.moveBefore(frontend, place);
      place.remove();
      if (frontend === node) moved = true;
    });
  if (!moved) node.remove();
}
var reconcileStreamNode = (function () {
  function replaceStreamNode(current, next) {
    var replacement = next.cloneNode(true);
    current.before(replacement);
    dropStreamNode(current);
    return replacement;
  }
  // A ready Risu placeholder owns its iframe and interactive state. Reusing an
  // unchanged message must keep that subtree connected; moving or rebuilding
  // iframes unloads srcdoc in Android WebView. A new source for the same display
  // slot keeps the host and its frame too: the display pipeline then patches or
  // remounts that frame, and the old document stays on screen until it does.
  function reconcileRisuDisplayHost(current, next) {
    var currentSource = current.querySelector('.risu-display-source'),
      nextSource = next.querySelector('.risu-display-source'),
      currentFallback = current.querySelector('.risu-display-fallback'),
      nextFallback = next.querySelector('.risu-display-fallback'),
      sameIdentity = sameStreamRisuSlot(current, next);
    if (!(sameIdentity && currentSource && nextSource && currentFallback && nextFallback))
      return replaceStreamNode(current, next);
    if (currentSource.textContent !== nextSource.textContent) {
      currentSource.textContent = nextSource.textContent;
      currentFallback.textContent = nextFallback.textContent;
    }
    return current;
  }
  // A mounted card frontend owns its own subtree. Same key means the same sandbox stays alive;
  // a different key means the content changed and the whole placeholder is rebuilt.
  function reconcileCardFrontendHost(current, next) {
    if (current.getAttribute('data-frontend-key') === next.getAttribute('data-frontend-key')) return current;
    return replaceStreamNode(current, next);
  }
  function reconcileStreamAttributes(current, next) {
    // An already-mounted image track owns its live scroll position; data-image-index is only for
    // freshly inserted tracks whose scrollLeft starts at 0, so re-applying it would snap back swipes.
    var keepTrackScroll =
      current.nodeType === 1 &&
      streamNodeHasClass(current, 'message-image-track') &&
      streamNodeHasClass(next, 'message-image-track');
    Array.from(current.attributes || []).forEach(function (attribute) {
      // A tool's record the reader has opened stays open.
      if (attribute.name === 'open' && streamNodeHasClass(current, 'tool-call')) return;
      // How a card's colours were matched to the picture stays until they are read again.
      if (!next.hasAttribute(attribute.name) && !CARD_INK_ATTRIBUTES.includes(attribute.name))
        current.removeAttribute(attribute.name);
    });
    Array.from(next.attributes || []).forEach(function (attribute) {
      if (keepTrackScroll && attribute.name === 'data-image-index') return;
      if (current.getAttribute(attribute.name) !== attribute.value)
        current.setAttribute(attribute.name, attribute.value);
    });
  }
  return function reconcileStreamNode(current, next) {
    if (!current || !next) return current;
    if (current.nodeType === 1 && next.nodeType === 1 && streamMissingMediaMatches(current, next)) return current;
    if (current.nodeType !== next.nodeType || (current.nodeType === 1 && current.tagName !== next.tagName))
      return replaceStreamNode(current, next);
    if (
      current.nodeType === 1 &&
      streamNodeHasClass(current, 'risu-display-host') &&
      streamNodeHasClass(next, 'risu-display-host')
    )
      return reconcileRisuDisplayHost(current, next);
    if (
      current.nodeType === 1 &&
      streamNodeHasClass(current, 'yeyu-card-frontend') &&
      streamNodeHasClass(next, 'yeyu-card-frontend')
    )
      return reconcileCardFrontendHost(current, next);
    if (current.nodeType === 3 || current.nodeType === 8) {
      if (current.data !== next.data) current.data = next.data;
      return current;
    }
    reconcileStreamAttributes(current, next);
    reconcileStreamChildren(current, next.childNodes);
    return current;
  };
})();
var streamNodesCompatible = (function () {
  // Identity by role, for elements whose role decides it; null when the role says nothing.
  function streamRoleIdentity(current, next) {
    if (current.classList.contains('message-image-slot'))
      return current.getAttribute('data-message-image-seq') === next.getAttribute('data-message-image-seq');
    if (current.classList.contains('message-images'))
      return current.getAttribute('data-image-slide') === next.getAttribute('data-image-slide');
    if (current.classList.contains('message-image-track')) return true;
    if (current.classList.contains('yeyu-card-frontend'))
      return current.getAttribute('data-frontend-key') === next.getAttribute('data-frontend-key');
    if (current.classList.contains('risu-display-host')) return sameStreamRisuSlot(current, next);
    // What was typed or ticked belongs to its field.
    if (current.tagName === 'INPUT') return current.type === next.type && current.name === next.name;
    if (current.tagName === 'IMG')
      return (
        current.getAttribute('src') === next.getAttribute('src') ||
        current.getAttribute('alt') === next.getAttribute('alt')
      );
    return null;
  }
  // A display wrapper can gain or lose adjacent text/frontends while still
  // containing the same live document. Its text content is not its identity.
  function streamWrapperKeepsLiveContent(current, next) {
    var currentKeys = new Set(
      Array.from(current.querySelectorAll('.yeyu-card-frontend[data-frontend-key]'), function (node) {
        return node.getAttribute('data-frontend-key');
      })
    );
    if (
      Array.from(next.querySelectorAll('.yeyu-card-frontend[data-frontend-key]')).some(function (node) {
        return currentKeys.has(node.getAttribute('data-frontend-key'));
      })
    )
      return true;
    var failed = current.querySelector('.yeyu-card-media-missing[data-yeyu-src]'),
      image = next.querySelector('img[data-yeyu-src],img[src]');
    return !!(failed && image && sameStreamMediaSource(failed, image));
  }
  function streamTextContinues(currentText, nextText) {
    if (currentText.length < 4 || nextText.length < 4) return true;
    return nextText.indexOf(currentText) >= 0 || currentText.indexOf(nextText) >= 0;
  }
  return function streamNodesCompatible(current, next) {
    if (!current || !next || current.nodeType !== next.nodeType) return false;
    if (current.nodeType === 1 && streamMissingMediaMatches(current, next)) return true;
    if (current.nodeType === 3 || current.nodeType === 8) return true;
    if (current.tagName !== next.tagName || current.className !== next.className) return false;
    var roleIdentity = streamRoleIdentity(current, next);
    if (roleIdentity !== null) return roleIdentity;
    if (current.querySelector && next.querySelector && streamWrapperKeepsLiveContent(current, next)) return true;
    // What holds a live document is not made over into something without one.
    if (holdsLiveDocument(current) && !holdsLiveDocument(next)) return false;
    return streamTextContinues(String(current.textContent || ''), String(next.textContent || ''));
  };
})();
// A document in a frame starts over when its node is moved any other way than by moveBefore.
function holdsLiveDocument(node) {
  var live = '.yeyu-card-frontend, .risu-display-host, iframe';
  return node.nodeType === 1 && (node.matches(live) || !!node.querySelector(live));
}
// Brings a node up to the place of an earlier sibling. One with a live document stays, and what stands before it goes,
// unless that is another live document.
function bringStreamNodeForward(parent, node, place) {
  var before = [];
  for (var sibling = place; sibling !== node; sibling = sibling.nextSibling) before.push(sibling);
  if (holdsLiveDocument(node) && !before.some(holdsLiveDocument)) return before.forEach(dropStreamNode);
  var tracks =
    node.nodeType === 1
      ? Array.from(node.querySelectorAll('.message-image-track'), function (track) {
          return [track, track.scrollLeft];
        })
      : [];
  if (typeof parent.moveBefore === 'function') parent.moveBefore(node, place);
  else parent.insertBefore(node, place);
  tracks.forEach(function (pair) {
    if (pair[1]) pair[0].scrollLeft = pair[1];
  });
}
function reconcileStreamChildren(parent, nextChildren) {
  var desired = Array.from(nextChildren || []);
  for (var i = 0; i < desired.length; i++) {
    var existing = parent.childNodes[i];
    // A block that already matches (every closed block of a growing stream) has nothing to reconcile.
    if (existing && existing.isEqualNode(desired[i])) continue;
    var match = streamNodesCompatible(existing, desired[i]) ? existing : null;
    if (!match) {
      for (var j = i + 1; j < parent.childNodes.length; j++) {
        if (streamNodesCompatible(parent.childNodes[j], desired[i])) {
          match = parent.childNodes[j];
          break;
        }
      }
    }
    if (match) {
      if (match !== existing) bringStreamNodeForward(parent, match, existing);
      reconcileStreamNode(match, desired[i]);
      continue;
    }
    if (desired[i].nodeType === 1) {
      var shell = desired[i].cloneNode(false);
      parent.insertBefore(shell, existing || null);
      reconcileStreamChildren(shell, desired[i].childNodes);
    } else parent.insertBefore(desired[i].cloneNode(true), existing || null);
  }
  Array.from(parent.childNodes).slice(desired.length).forEach(dropStreamNode);
  return parent;
}
// ---- message rows: what the app draws around .mes_text, and what card scripts put there ----
// The parts of a row are found by role, so a class a script adds neither hides a part nor doubles it.
var MESSAGE_ROW_PARTS = [
    'mes_block',
    'msg-bubble',
    'msg-live-text',
    'stream-reasoning-slot',
    'mes_swipe_tool_calls',
    'mes_text',
    'mes_media_wrapper',
    'msg-bubble-meta',
    'mes_buttons',
    'msg-more',
    'extraMesButtons',
    'msg-immersive-head',
    'msg-immersive-avatar',
    'ch_name',
    'msg-avatar',
  ],
  // Everything markup writes on those parts. Any other attribute or class there is a script's and stays, as does
  // last_mes, which follows the row's place on the page (syncLastMessageRow) and not its markup.
  MESSAGE_ROW_ATTRIBUTES =
    /^(?:id|title|onclick|role|inert|hidden|aria-[a-z]+|mesid|swipeid|ch_name|is_user|is_system|type|data-(?:msg-seq|stream-[a-z-]+))$/,
  MESSAGE_ROW_CLASSES =
    /^(?:mes|user|char|open|actions-open|anchor-hit|reverted|ui-leaving|ch_name|has-media|branch-return-card|mesAvatarWrapper|(?:msg|meta|stream)-[a-z-]+|msg)$/;
function messageRowPart(node) {
  if (!node || node.nodeType !== 1) return '';
  if (node.classList.contains('stream-live-text')) return 'msg-live-text';
  return (
    MESSAGE_ROW_PARTS.find(function (name) {
      return node.classList.contains(name);
    }) || ''
  );
}
// What a script left in one attribute of a row part: the attribute itself, or for class each '.name' of its own.
function scriptRowMarks(part, attribute) {
  if (attribute === 'class')
    return Array.from(part.classList)
      .filter(function (name) {
        return name !== 'last_mes' && name !== messageRowPart(part) && !MESSAGE_ROW_CLASSES.test(name);
      })
      .map(function (name) {
        return '.' + name;
      });
  return part.hasAttribute(attribute) && !MESSAGE_ROW_ATTRIBUTES.test(attribute) ? [attribute] : [];
}
function isScriptRowNode(node) {
  return node.nodeType === 1 && node.hasAttribute('data-yeyu-frontend-owner');
}
// The actions the reader has opened stay open through a redraw, so candidates can be gone through one after another.
function reconcileRowAttributes(current, next) {
  var classes = Array.from(next.classList).concat(
    Array.from(current.classList).filter(function (name) {
      return (name === 'actions-open' || !MESSAGE_ROW_CLASSES.test(name)) && !next.classList.contains(name);
    })
  );
  Array.from(current.attributes).forEach(function (attribute) {
    if (!next.hasAttribute(attribute.name) && MESSAGE_ROW_ATTRIBUTES.test(attribute.name))
      current.removeAttribute(attribute.name);
  });
  Array.from(next.attributes).forEach(function (attribute) {
    if (attribute.name !== 'class' && current.getAttribute(attribute.name) !== attribute.value)
      current.setAttribute(attribute.name, attribute.value);
  });
  if (current.className !== classes.join(' ')) current.className = classes.join(' ');
}
// The parts of a row inside a node, the outermost ones, script nodes on the way there passed through.
function rowPartsWithin(node) {
  return Array.from(node.children).flatMap(function (child) {
    return messageRowPart(child) && !isScriptRowNode(child) ? [child] : rowPartsWithin(child);
  });
}
// A part a script has wrapped in a node of its own is still the one such part of the row.
function wrappedRowPart(current, name) {
  for (var wrapper of Array.from(current.children).filter(isScriptRowNode)) {
    var part = rowPartsWithin(wrapper).find(function (node) {
      return messageRowPart(node) === name;
    });
    if (part) return { wrapper: wrapper, part: part };
  }
  return null;
}
// Brings one part of a row, or the row itself, to its new markup. As when SillyTavern refreshes a message,
// .mes_text is replaced as a whole while the nodes scripts put anywhere around it stay where they are.
function reconcileRowPart(current, next) {
  if (current.isEqualNode(next)) return current;
  reconcileRowAttributes(current, next);
  if (messageRowPart(next) === 'mes_text') {
    reconcileStreamChildren(current, next.childNodes);
    return current;
  }
  var own = Array.from(current.childNodes).filter(function (node) {
      return !isScriptRowNode(node);
    }),
    last = null;
  Array.from(next.childNodes).forEach(function (wanted) {
    var part = messageRowPart(wanted),
      at = own.findIndex(function (node) {
        return part ? messageRowPart(node) === part : !messageRowPart(node) && streamNodesCompatible(node, wanted);
      }),
      node;
    if (at >= 0) {
      own.splice(0, at).forEach(function (gone) {
        gone.remove();
      });
      node = own.shift();
      node = part ? reconcileRowPart(node, wanted) : reconcileStreamNode(node, wanted);
    } else {
      var wrapped = part && wrappedRowPart(current, part);
      if (wrapped) reconcileRowPart(wrapped.part, wanted);
      node = wrapped ? wrapped.wrapper : wanted.cloneNode(true);
      if (!wrapped && last) last.after(node);
      else if (!wrapped) current.prepend(node);
    }
    last = node;
  });
  own.forEach(function (gone) {
    gone.remove();
  });
  return current;
}
// New content for one part around .mes_text, the part itself unchanged.
function reconcileRowContent(part, html) {
  var next = part.cloneNode(false);
  next.innerHTML = String(html || '');
  return writeChatRows(function () {
    return reconcileRowPart(part, next);
  });
}
// The one way a row that is already on the page takes new markup, whole or one part of it.
function reconcileMessageRow(node, html) {
  var template = document.createElement('template');
  template.innerHTML = String(html || '').trim();
  var next = template.content.firstElementChild;
  if (!node || !next) return node;
  var waiting = node.classList.contains('stream-waiting'),
    row = writeChatRows(function () {
      return reconcileRowPart(node, next);
    });
  if (waiting) syncStreamPendingIndicator();
  return row;
}
function reconcileStreamHtml(parent, html) {
  var template = document.createElement('template');
  template.innerHTML = String(html || '');
  return reconcileStreamChildren(parent, template.content.childNodes);
}
// Where a stream writes into a reply's row; the row counts as streaming until its next markup.
function streamContentSlots(bubble) {
  var live = bubble.querySelector('.msg-live-text, .stream-live-text');
  live.classList.replace('msg-live-text', 'stream-live-text');
  return {
    live: live,
    reasoning: live.querySelector('.stream-reasoning-slot'),
    tools: live.querySelector('.mes_swipe_tool_calls'),
    content: live.querySelector('.mes_text'),
    media: live.querySelector('.mes_media_wrapper'),
  };
}
// ---- the row of a new reply ----
// It takes the place and identity the reply is about to have, so scripts read a right mesid from its first paint
// on and the saved reply carries on in the same element, with everything scripts put on it.
var _streamReply = null;
function openStreamReply(session) {
  if (!_streamReply || _streamReply.session !== session || _streamReply.saved) {
    _streamReply = {
      session: session,
      message: { role: 'assistant', content: '', time: Date.now(), seq: holdMessageSeq(session) },
      saved: false,
    };
  }
}
function closeStreamReply() {
  _streamReply = null;
  releaseHeldMessageSeq();
}
function liveStreamRow(host) {
  return _generationState === 'idle' ? null : host.querySelector(':scope > #stream-msg');
}
// Called by the commit as soon as the reply is in the session, before anything can redraw the chat.
function noteStreamReplySaved(reply) {
  if (!_streamReply) return;
  _streamReply.message = reply;
  _streamReply.saved = true;
}
// A new candidate being written, from its MESSAGE_SWIPED on. As in SillyTavern its message then has the number of a
// candidate not there yet, without variables, and keeps the old text until the new one starts. Once `written` it is
// read as it is, but scripts may write to it only when it is saved: until then it can still be taken back.
var _pendingSwipe = null;
var PENDING_SWIPE_EXTRA_DROPPED = [
  'memory',
  'display_text',
  'media',
  'inline_image',
  'files',
  'fileLength',
  'generationType',
  'negative',
  'title',
  'append_title',
];
function openPendingSwipe(session, message) {
  var shown = Object.assign({}, message, {
    swipeId: messageSwipeCount(message),
    extra: Object.assign({}, message.extra),
  });
  if (!Array.isArray(message.swipes)) shown.swipes = [String(message.content || '')];
  PENDING_SWIPE_EXTRA_DROPPED.forEach(function (key) {
    delete shown.extra[key];
  });
  _pendingSwipe = {
    session: session,
    message: message,
    shown: shown,
    from: messageActiveSwipeIndex(message),
    written: false,
  };
}
function closePendingSwipe(message) {
  if (!_pendingSwipe || (message && _pendingSwipe.message !== message)) return;
  var session = _pendingSwipe.session;
  _pendingSwipe = null;
  refreshCardScriptLibraryContext(null, session);
}
// Whether scripts have to leave this message alone because its new candidate is not saved yet.
function messageSwipeHeld(session, message) {
  return !!(message && _pendingSwipe && _pendingSwipe.session === session && _pendingSwipe.message === message);
}
// Whether the message a script knows by this number is a reply still being written.
function messageShownPending(session, index) {
  return index >= session.msgs.length || (messageSwipeHeld(session, session.msgs[index]) && !_pendingSwipe.written);
}
// A reply that came whole, in the conversation but not on the page yet: as in SillyTavern it is drawn once every script
// that hears MESSAGE_RECEIVED is done with it. Until then its place keeps showing what it showed while it was waited for.
var _unshownReply = null;
function holdReplyFromPage(target, session, message) {
  _unshownReply = { target: target, session: session, message: message, show: null };
  noteGenerationStateForStreamIndicator(_generationState);
}
function replyUnshown(message) {
  return !!message && !!_unshownReply && _unshownReply.message === message;
}
// Stops keeping it back; whoever draws the page next shows it.
function releaseUnshownReply() {
  if (!_unshownReply) return;
  _unshownReply = null;
  noteGenerationStateForStreamIndicator(_generationState);
}
function showUnshownReply(session) {
  if (_unshownReply && _unshownReply.session === session && _unshownReply.show) _unshownReply.show();
}
// The conversation as scripts find it on the page: its messages, and after them the reply whose row is still being
// written, with the text so far. SillyTavern keeps such a reply in its chat from the start; here it is only shown
// to scripts, never stored or sent.
function sessionMessagesShown(session) {
  var messages = session && Array.isArray(session.msgs) ? session.msgs : [],
    pending = _pendingSwipe && _pendingSwipe.session === session && !_pendingSwipe.written ? _pendingSwipe : null,
    host = _streamReply && !_streamReply.saved && _streamReply.session === session ? $('chat') : null,
    row = host && liveStreamRow(host);
  if (pending)
    return messages.map(function (message) {
      return message === pending.message ? pending.shown : message;
    });
  return row && row.classList.contains('mes') ? messages.concat(_streamReply.message) : messages;
}
// Keeps the row on the slot after the last message; null once the reply has a message, whose own row it then is.
function labelStreamRow(host, char, session) {
  var row = liveStreamRow(host);
  if (!row || !session) return null;
  if (!row.classList.contains('mes') || !_streamReply || _streamReply.session !== session) return row;
  var saved = session.msgs.indexOf(_streamReply.message),
    attributes = messageRowAttributes(char, _streamReply.message, saved < 0 ? session.msgs.length : saved);
  Object.keys(attributes).forEach(function (name) {
    if (row.getAttribute(name) !== attributes[name]) row.setAttribute(name, attributes[name]);
  });
  return saved < 0 ? row : null;
}
function removeStreamRow() {
  var row = document.getElementById('stream-msg');
  if (!row) return;
  var host = row.parentNode;
  row.remove();
  syncLastMessageRow(host);
}
// Reads one main-chat reply and hands back its result for the caller to commit (deferCommit); there is no
// committing reader, so a call without deferCommit is a programming error, not a request to save. The
// generation coordinator passes the token relay that forwards the growing text to card scripts; a caller
// without one gets a relay of this read, finished into streamTokensDelivered.
// One read is one state record (`run`): the options it was asked with, the target it paints over, what
// has arrived, and the paint schedule. Every step below takes that record and runs synchronously; awaits
// happen only in streamResponse and its two read helpers, readResponseText and yieldBetweenReads.
var { streamResponse, paintToolRound } = (function () {
  var THINKING_LIMIT_MESSAGE =
    '长度上限被思考用完了，正文还没开始写。到「设置 → 参数」把「回复长度上限」设大一些，或在「设置」里调低「思考强度」再试。';
  // 蹦字上限。两次重绘之间至少隔这么久，渠道再细也只在到点时把攒下的字一次画完；自适应间隔比它
  // 长时以自适应为准，所以这里只是下限。
  var MIN_PAINT_INTERVAL_MS = 120;
  // 「思考」块在推理流开始时就出现，正文到达的那一刻秒数定格，标题从「思考中」换成「已思考」。
  var REASONING_TIMER_SELECTOR =
    '.stream-active-bubble .stream-reasoning-slot > details.think-block > summary .think-timer';
  var STALL_WATCH_MODES = ['new', 'regenerate', 'swipe', 'continue', 'impersonate'];

  // ---- request options and the target the reply paints over
  function createStreamRun(options) {
    var outputToolName = String(options.outputToolName || ''),
      antiFilterToolNames = Array.isArray(options.antiFilterToolNames) ? options.antiFilterToolNames : [];
    return {
      options: options,
      outputToolName: outputToolName,
      antiFilterToolNames: antiFilterToolNames,
      antiFilterToolSet: buildAntiFilterToolNameSet(outputToolName, antiFilterToolNames),
      // The calls of the card's own tools, when the request offered them (71).
      functionCalls: options.functionTools
        ? functionToolCallReader(buildAntiFilterToolNameSet(outputToolName, antiFilterToolNames))
        : null,
      autoContinueBase: String(options.autoContinueBase || ''),
      autoContinueReasoning: String(options.autoContinueReasoning || ''),
      streamSignal:
        (options.controller && options.controller.signal) || (abortController && abortController.signal) || null,
    };
  }
  // The read has no deadline of its own: whoever aborts its signal is cancelling, so the race rejects with
  // the default AbortError and the reply is not retried.
  function awaitStreamSignal(run, promise, onAbortCleanup, preferSettled) {
    return racePromiseWithSignal(promise, run.streamSignal, {
      onAbort: onAbortCleanup,
      preferSettled: preferSettled === true,
    });
  }
  async function readResponseText(run, response) {
    if (response && typeof response.text === 'function') return await awaitStreamSignal(run, response.text());
    if (response && typeof response.json === 'function')
      return JSON.stringify(await awaitStreamSignal(run, response.json()));
    throw new Error('模型返回的数据无法读取，请重试');
  }
  // 没有正文时按结束原因说明：额度在思考阶段用完、供应商拦截，其余才是空响应。
  function emptyReplyError(finishReason, sawToolCall) {
    finishReason = String(finishReason || '').toLowerCase();
    var intercepted = providerInterceptedFinishReason(finishReason),
      message = '模型没有返回内容，请重试';
    if (finishReason === 'length') message = THINKING_LIMIT_MESSAGE;
    else if (intercepted) message = '供应商拦截了这次回复（' + intercepted + '），没有生成正文';
    var err = Object.assign(new Error(message), { finishReason: finishReason });
    if (sawToolCall && !intercepted && finishReason !== 'length') markGenerationInterruption(err, 'empty_tool_call');
    return err;
  }
  // 思考用时随消息一起保存，提交那一刻标题和折叠状态才不会跳变。流式模式按推理流计时；非流式
  // 整段返回，没有推理流可计，就用请求等待时长。
  // 用墙钟计：请求发出的时刻由 `70-api.js` 打在同一把尺子上，测试沙箱里也没有 performance。
  function requestWaitMs(options) {
    var sentAt = Number(options.requestSentAt);
    return sentAt > 0 ? Math.max(0, Date.now() - sentAt) : 0;
  }
  function bindStreamTarget(run, target) {
    var char = generationTargetCharacter(target);
    if (!char) throw new Error('生成目标角色已不存在');
    var sess = generationSessionForTarget(target);
    if (!sess) throw new Error('生成目标对话已不存在');
    var isContinuation = target.mode === 'continue',
      isRegeneration = target.mode === 'regenerate' || target.mode === 'swipe',
      isImpersonate = target.mode === 'impersonate',
      // Scripts may have moved the reply while the request was out; the stream paints onto it by identity.
      targetMessage = isContinuation || isRegeneration ? resolveGenerationTargetMessage(target, sess) : null;
    Object.assign(run, {
      target: target,
      char: char,
      sess: sess,
      isContinuation: isContinuation,
      isRegeneration: isRegeneration,
      isImpersonate: isImpersonate,
      targetMessage: targetMessage,
      continuedBase: isContinuation && targetMessage ? messageUntranslatedContent(targetMessage) : '',
    });
    if (!isContinuation && !isRegeneration && !isImpersonate) openStreamReply(sess);
    // A continued or regenerated message may already host a mounted in-message sandbox frontend.
    // Passing its owner keeps the placeholder key stable so stream paints never tear the iframe down.
    run.streamMarkdownOptions = {
      role: 'assistant',
      preserveImages: true,
      // 只影响显示：未配对的代码围栏和强调标记按临时闭合渲染，草稿与提交的原文一个字都不动。
      closeOpenMarkers: true,
      mediaAssets: (char && char.media_assets) || [],
      mediaOwnerId: char && char.id,
      frontendOwner:
        isContinuation || isRegeneration
          ? cardFrontendOwner(char, target.messageIndex)
          : isImpersonate
            ? null
            : cardFrontendStreamOwner(char),
      // The fence the model is still writing is not markup yet, so it shows a compact placeholder until
      // it closes; the moment it closes the segment becomes a real frame without waiting for the reply.
      frontendStreaming: true,
    };
  }
  // What the model called and the thinking that has to go back with it, for a result that has any.
  function functionCallResult(run, result) {
    var calls = run.functionCalls ? run.functionCalls.calls() : [];
    if (!calls.length) return result;
    return Object.assign(result, { toolCalls: calls, thinkingBlocks: run.functionCalls.thinking() });
  }
  function hasFunctionCalls(run) {
    return !!run.functionCalls && run.functionCalls.calls().length > 0;
  }
  // A body without a readable stream is one JSON document, answered without a stream preview.
  function wholeBodyResult(run, direct) {
    var directRaw = assistantResponseWithPrefix(run.options.responsePrefix, direct.content),
      directVisible = cleanDisplayText(directRaw, 'assistant'),
      directReasoning = joinReasoningText(direct.reasoning, splitAssistantDisplayText(directRaw).reasoning);
    if (isGenerationCancelled()) throw new Error('已取消');
    if (!directRaw.trim() && !hasFunctionCalls(run))
      throw emptyReplyError(direct.finishReason, direct.sawAntiFilterToolCall);
    return functionCallResult(run, {
      content: directRaw,
      providerContent: direct.content,
      display: directVisible,
      reasoning: directReasoning,
      reasoningMs: directReasoning ? requestWaitMs(run.options) : 0,
      usage: direct.usage ? mergeUsageTotals(null, direct.usage) : null,
      finishReason: direct.finishReason,
      streamed: false,
    });
  }

  // ---- setting up a streamed read
  function beginStreamRead(run, resp) {
    var target = run.target;
    run.reader = resp.body.getReader();
    run.dec = new TextDecoder('utf-8');
    run.tokenRelay = run.options.tokenRelay || cardFrontendStreamTokenRelay(100);
    beginStreamPaint(run);
    run.lastReadYieldAt = performance.now();
    // The request has no deadline: a reply that stops arriving (a half-open connection, or a model still
    // thinking without sending anything) is only reported on the status bar, and the user decides to stop.
    run.lastDataAt = Date.now();
    run.stallWatch =
      typeof setInterval === 'function' && STALL_WATCH_MODES.includes(target.mode)
        ? setInterval(function () {
            noteGenerationStall(Date.now() - run.lastDataAt);
          }, 1000)
        : 0;
  }
  // What a paint of the row needs, whether or not anything is read behind it.
  function beginStreamPaint(run) {
    var target = run.target,
      sess = run.sess;
    Object.assign(run, {
      full: '',
      reasoningFull: '',
      buf: '',
      rawResponse: '',
      finalUsage: null,
      finishReason: '',
      streamRefused: false,
      streamEnded: false,
      sawSSEEvents: false,
      sawAntiFilterToolCall: false,
      readerReleased: false,
      activeDraft: null,
    });
    run.streamDraftIdentity = streamDraftTargetIdentity(target, sess);
    // The message being continued broke off inside a card frontend, so the reply starts as its code.
    run.continuesFrontend = !!run.continuedBase && cardFrontendOpenTailStart(run.continuedBase) >= 0;
    // The preview is the display phase, so it takes the display depth of the row it rewrites.
    var streamReplyDepth =
      (run.isContinuation || run.isRegeneration) && Number.isInteger(target.messageIndex)
        ? regexScriptMessageDepths(sess.msgs)[target.messageIndex]
        : 0;
    run.spO = { preserveImages: true, streamPreview: true, depth: streamReplyDepth };
    run.streamDisplayState = {
      active: true,
      inputKey: '',
      inputRevision: 0,
      paintedContent: false,
      slots: Object.create(null),
      used: Object.create(null),
      mediaRevisions: Object.create(null),
    };
    run.paintEpoch = ++_streamPaintEpoch;
    Object.assign(run, {
      paintPending: false,
      lastPaint: 0,
      paintFrame: 0,
      paintTimer: 0,
      streamPaintDone: false,
      paintCost: 0,
      lastLiveText: '',
      streamFrontendSeen: false,
      firstContentHandled: false,
      inlineReasoning: false,
      replyShown: false,
      streamRecoveryAttempted: false,
      streamMediaHydrationRevision: 0,
      hydratedContent: null,
    });
    run.reasoningTimer = createLiveReasoningTimer(REASONING_TIMER_SELECTOR, function () {
      return run.paintEpoch === _streamPaintEpoch && !run.streamPaintDone;
    });
    // A Risu reply streams through the same display chain and the same card frames as the committed
    // reply: its display parts become frame placeholders at the index the reply occupies (or will
    // occupy), so the commit finds the frame it would mount already in place.
    run.risuStream = isRisuCharacter(run.char);
    run.acceptDisplay = function (result) {
      acceptStreamDisplay(run, result);
    };
    publishActiveStream(run);
    run.viewportState = ensureViewportState(target, chatViewportTargetVisible(target) ? $('chat') : null);
    // 气泡等到第一次真的有东西可画时才进列表，等待期由底部的「生成中」指示占位。
    run.bubbleArrived = false;
    run.toolCallStreams = Object.create(null);
  }
  function publishActiveStream(run) {
    _activeStreamTarget = {
      charId: run.target.charId,
      sessionId: run.target.sessionId,
    };
    // A redraw keeps the row of a new reply but restores a rewritten one to its saved text, so it asks for the
    // paint at once.
    _activeStreamRepaint = function (immediate) {
      if (run.paintEpoch !== _streamPaintEpoch || run.streamPaintDone || !chatViewportTargetVisible(run.target))
        return false;
      run.lastLiveText = '';
      if (immediate) {
        cancelPendingPaint(run);
        paintStreamNow(run, false);
      } else paintStream(run, false);
      return true;
    };
  }
  // Text written for the user goes to the composer and never becomes a message, so its row is no .mes.
  function createStreamRow(run) {
    var row = document.createElement('div'),
      avatar = displayImageSrc(run.char, 'avatar_image'),
      avatarHtml = avatar ? `<img src="${escAttr(avatar)}" alt="">` : '';
    row.className = run.isImpersonate ? 'msg char' : 'mes msg char';
    row.id = 'stream-msg';
    row.innerHTML =
      `${messageAvatarHtml(avatarHtml)}${immersiveMessageHeadHtml(run.char, 'assistant', avatarHtml)}` +
      '<div class="msg-body mes_block"><div class="msg-bubble stream-active-bubble"><div class="stream-live-text">' +
      '<div class="stream-reasoning-slot"></div><div class="mes_swipe_tool_calls"></div><div class="mes_text"></div><div class="mes_media_wrapper"></div>' +
      '</div></div><div class="mes_buttons"><div class="msg-more"><div class="msg-more-menu extraMesButtons"></div></div></div></div>';
    return row;
  }

  // ---- media and display transforms for the preview
  // The raw prefix is scanned as it stands. Sending it through the display transform would queue one
  // more speculative transform per call for a result this path throws away, and the assets a display
  // regex introduces are already hydrated from the accepted display text below.
  function queueStreamMediaHydration(run) {
    var revision = ++run.streamMediaHydrationRevision;
    Promise.resolve(
      hydrateReferencedCardAssets(run.char, [
        { text: run.full, role: 'assistant', streamPreview: true, displayTextReady: true },
      ])
    )
      .then(function (changed) {
        if (changed && revision === run.streamMediaHydrationRevision) repaintAfterMediaHydration(run);
      })
      .catch(function (error) {
        console.warn('流式素材读取失败', error);
      });
  }
  function queueAcceptedDisplayMediaHydration(run, slot, revision, text) {
    var state = run.streamDisplayState;
    slot = String(slot || 'body');
    if (revision < 1 || state.mediaRevisions[slot] === revision) return;
    state.mediaRevisions[slot] = revision;
    Promise.resolve(
      hydrateReferencedCardAssets(run.char, [
        { text: String(text == null ? '' : text), role: 'assistant', streamPreview: true, displayTextReady: true },
      ])
    )
      .then(function (changed) {
        var current = state.slots[slot];
        if (changed && current && current.revision === revision) repaintAfterMediaHydration(run);
      })
      .catch(function (error) {
        console.warn('流式显示素材读取失败', error);
      });
  }
  function repaintAfterMediaHydration(run) {
    if (run.paintEpoch !== _streamPaintEpoch || run.streamPaintDone || !chatViewportTargetVisible(run.target)) return;
    run.lastLiveText = '';
    paintStream(run, false);
  }
  function acceptStreamDisplay(run, result) {
    var state = run.streamDisplayState;
    if (!result || !state.active || run.paintEpoch !== _streamPaintEpoch || run.streamPaintDone) return;
    var slot = String(result.slot || 'body'),
      revision = Number(result.revision) || 0,
      current = state.slots[slot];
    if (revision < 1 || revision > state.inputRevision || (current && revision <= current.revision)) return;
    state.slots[slot] = { revision: revision, text: String(result.text == null ? '' : result.text) };
    queueAcceptedDisplayMediaHydration(run, slot, revision, result.text);
    if (result.async) {
      run.lastLiveText = '';
      paintStream(run, false);
    }
  }
  function streamDisplayOptions(run, slot, revision) {
    var state = run.streamDisplayState;
    return Object.assign({}, run.spO, {
      streamDisplaySlot: slot,
      streamDisplayRevision: revision,
      onStreamDisplayComplete: run.acceptDisplay,
      streamDisplaySnapshot: function (request) {
        var current = state.slots[String((request && request.slot) || slot)];
        if (!current) return null;
        state.used[String((request && request.slot) || slot)] = current.revision;
        return { ready: true, revision: current.revision, text: current.text };
      },
    });
  }
  function risuStreamIndex(run) {
    return run.isContinuation || run.isRegeneration ? run.sess.msgs.indexOf(run.targetMessage) : run.sess.msgs.length;
  }
  function streamStructuredHtml(run, value, message, slot, revision) {
    var displayOptions = streamDisplayOptions(run, slot, revision),
      paint = function () {
        return assistantStructuredDisplayHtml(value, run.char, message, displayOptions, run.streamMarkdownOptions);
      };
    if (!run.risuStream) return paint();
    var partIndex = 0,
      index = risuStreamIndex(run);
    displayOptions.renderBody = function (text) {
      return risuNeedsIsolatedDisplay(text)
        ? risuDisplayPlaceholderHtml(text, index, 'assistant', partIndex++)
        : md(text, run.streamMarkdownOptions);
    };
    return risuWithStreamDisplay(
      { char: run.char, session: run.sess, message: message, owner: run.streamDisplayState, options: displayOptions },
      paint
    );
  }
  function syncRisuStreamFrames(run, root, text) {
    if (!run.risuStream) return;
    var messages =
      run.isContinuation || run.isRegeneration
        ? run.sess.msgs
        : run.sess.msgs.concat([{ role: 'assistant', content: text, time: Date.now() }]);
    Promise.resolve(syncRisuStreamDisplays(run.char, run.sess, root, messages)).catch(function (error) {
      console.warn('Risu 流式演出挂载失败', error);
    });
  }
  // The records of the tools this reply has called so far; a continued reply shows the ones it has.
  function streamToolCalls(run) {
    return (run.isContinuation ? run.targetMessage.toolCalls : run.target.toolCalls) || [];
  }
  // A stream over an existing reply keeps the media the chat shows for it: a continuation keeps the
  // message's attachments and its candidate's images; a regeneration or new candidate replaces the
  // candidate, so only the attachments on the whole message stay.
  function streamMediaHtml(run) {
    if (!run.targetMessage) return '';
    var media = messageMediaHtml(run.targetMessage);
    if (!run.isContinuation || !messageCanHaveImages(run.targetMessage)) return media;
    return media + messageImagesHtml(run.char, run.targetMessage, run.sess.msgs.indexOf(run.targetMessage), true);
  }

  // ---- reasoning timer, draft checkpoints and the received result
  // 模型把思考写在正文里、靠思考标签模板拆出来的回复没有推理增量可计时：开始标记一到就算开始思考，
  // 结束标记之后正文首次出现就定格，和推理流路径用同一把尺子。
  // 预填可能已经替模型写下开始标记，所以按带预填的文本判断。
  function inlineReasoningPhase(run) {
    var markers = reasoningDisplayMarkers(),
      text = receivedText(run).toLowerCase(),
      start = markers ? text.indexOf(markers.prefix.toLowerCase()) : -1;
    if (start < 0) return 'none';
    var end = text.indexOf(markers.suffix.toLowerCase(), start + markers.prefix.length);
    if (end < 0) return 'thinking';
    return (text.slice(0, start) + text.slice(end + markers.suffix.length)).trim() ? 'answered' : 'thinking';
  }
  function noteContentDelta(run) {
    if (run.reasoningTimer.frozen() || run.isImpersonate) return;
    if (!run.reasoningTimer.started()) {
      if (inlineReasoningPhase(run) === 'none') return;
      run.inlineReasoning = true;
      run.reasoningTimer.start();
    }
    if (run.inlineReasoning && inlineReasoningPhase(run) !== 'answered') return;
    run.reasoningTimer.freeze();
  }
  function receivedText(run) {
    return assistantResponseWithPrefix(run.options.responsePrefix, run.full);
  }
  // What stands in the message before the text now arriving.
  function streamContextText(run) {
    return String(run.continuedBase || '') + String(run.autoContinueBase || '');
  }
  function roundDraftText(run) {
    var received = receivedText(run);
    if (!run.autoContinueBase) return received;
    return run.streamRefused ? run.autoContinueBase : mergeContinuationContent(run.autoContinueBase, received);
  }
  function checkpointReceivedText(run, force) {
    if (run.isImpersonate || (!run.full && !run.autoContinueBase)) return;
    var checkpointed = checkpointStreamDraft(run.target, run.sess, roundDraftText(run), {
      draft: run.activeDraft,
      state: 'streaming',
      force: force === true,
      identity: run.streamDraftIdentity,
    });
    if (checkpointed) run.activeDraft = checkpointed;
  }
  // The result of what has been received so far, for the finished reply and for the partial reply an
  // interruption carries alike.
  function streamedResult(run) {
    var content = receivedText(run),
      reasoning = joinReasoningText(run.reasoningFull, continuationReasoning(streamContextText(run), content, true));
    return {
      content: content,
      providerContent: run.full,
      display: cleanDisplayText(content, 'assistant'),
      reasoning: reasoning,
      // 正文到达时定格的用时；正文一直没到就算到流结束，整段返回的则是请求等待时长。
      reasoningMs: reasoning
        ? run.reasoningTimer.started()
          ? run.reasoningTimer.elapsedMs()
          : requestWaitMs(run.options)
        : 0,
      reasoningCollapsed: !run.reasoningTimer.open(),
      usage: run.finalUsage ? mergeUsageTotals(null, run.finalUsage) : null,
      finishReason: run.finishReason,
      streamed: run.sawSSEEvents,
      streamDraftId: (run.activeDraft && run.activeDraft.draftId) || '',
    };
  }

  // ---- painting the streaming message slot
  function streamPaintInterval(run) {
    return Math.max(MIN_PAINT_INTERVAL_MS, Math.min(240, Math.max(16, Math.round(run.paintCost * 3))));
  }
  // Whether what has arrived draws anything: an open thinking card or the body itself. Once it has, the reply stays
  // on the page whatever later text hides. A continued reply has its earlier text there, so only a change counts.
  function streamShowsReply(run, frame, structured) {
    var thinking = joinReasoningText(run.autoContinueReasoning, joinReasoningText(run.reasoningFull, frame.reasoning));
    if (D.settings.showThinking && visibleText(thinking)) return true;
    if (!run.isContinuation && streamToolCalls(run).length) return true;
    if (!run.isContinuation) return displayHtmlShows(structured);
    var row = targetStreamRow(run),
      shown = row && row.querySelector('.mes_text'),
      text = visibleText(displayHtmlDrawn(structured).textContent);
    // Empty while a display script is still at work on it.
    return !!shown && !!text && text !== visibleText(displayHtmlDrawn(shown.innerHTML).textContent);
  }
  function noteReplyShown(run) {
    if (run.replyShown) return;
    run.replyShown = true;
    _streamShownTarget = run.target;
    // The dots already hold the new reply's place, so it does not arrive a second time.
    if (_streamPendingIndicatorOwner === run.target) run.bubbleArrived = true;
    clearStreamPendingIndicator();
  }
  function notePaintCost(run, startedAt) {
    var spent = performance.now() - startedAt;
    run.paintCost = run.paintCost ? run.paintCost * 0.6 + spent * 0.4 : spent;
  }
  function cancelPendingPaint(run) {
    if (run.paintTimer) clearTimeout(run.paintTimer);
    if (run.paintFrame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(run.paintFrame);
    run.paintTimer = 0;
    run.paintFrame = 0;
    run.paintPending = false;
  }
  function endPaints(run) {
    run.streamPaintDone = true;
    run.reasoningTimer.stop();
    cancelPendingPaint(run);
  }
  function paintStream(run, force) {
    if (run.streamPaintDone && !force) return;
    var now = performance.now();
    if (!force && run.paintPending) return;
    // 只有整场还没画过第一笔时才立刻绘制，之后一律等最短间隔到点，正文的第一个字也不例外。
    var immediate = !run.firstContentHandled && run.full.length > 0 && !run.lastPaint,
      interval = streamPaintInterval(run),
      remaining = Math.max(0, interval - (now - run.lastPaint));
    if (force) {
      endPaints(run);
      paintStreamNow(run, true);
      return;
    }
    if (immediate) {
      cancelPendingPaint(run);
      paintStreamNow(run, false);
      return;
    }
    run.paintPending = true;
    if (remaining <= 0) scheduleStreamPaint(run);
    else
      run.paintTimer = setTimeout(function () {
        scheduleStreamPaint(run);
      }, remaining);
  }
  function scheduleStreamPaint(run) {
    run.paintTimer = 0;
    if (document.visibilityState === 'hidden') {
      paintStreamNow(run, false);
      return;
    }
    run.paintFrame = requestAnimationFrame(function () {
      paintStreamNow(run, false);
    });
  }
  function paintStreamNow(run, finalPaint) {
    run.paintTimer = 0;
    run.paintFrame = 0;
    run.paintPending = false;
    if (run.paintEpoch !== _streamPaintEpoch || (run.streamPaintDone && !finalPaint)) return;
    run.lastPaint = performance.now();
    var paintStartedAt = run.lastPaint,
      streamedReasoning = continuationReasoning(streamContextText(run), receivedText(run), true);
    if (run.full.length) run.firstContentHandled = true;
    if (!finalPaint && document.visibilityState === 'hidden') return;
    var frame = streamPaintFrame(run, streamedReasoning),
      first = !run.replyShown,
      paint = null;
    if (first) {
      paint = streamFramePaint(run, frame);
      if (streamShowsReply(run, frame, paint.structured)) noteReplyShown(run);
      // Card scripts find the row of a new reply as soon as there is text, out of sight until it shows any.
      else if (run.isRegeneration || (!run.isContinuation && !frame.combined.trim() && !run.full.trim()))
        return notePaintCost(run, paintStartedAt);
    }
    var el = ensureStreamingBubble(run);
    if (!el) return;
    frame.el = el;
    if (first) syncGenerationStatusBar();
    // 用户手动折叠或展开思考块的选择由 DOM 持有，重绘按它回写，标题换词不会把块重新弹开。
    run.reasoningTimer.readOpen(el.querySelector('.stream-reasoning-slot > details.think-block'));
    removeStreamCursor(el);
    if (frame.key !== run.lastLiveText) repaintStreamSlots(run, frame, paint || streamFramePaint(run, frame));
    // 光标只在正文开始吐字后出现；思考阶段和等待阶段气泡里没有它。
    if (!finalPaint && run.streamDisplayState.paintedContent && frame.combined.trim())
      placeStreamCursor(streamFrameSlots(frame).content);
    settleViewport(run.viewportState);
    notePaintCost(run, paintStartedAt);
  }
  // What one paint shows: the draft, its merge with a continued reply, and the live reasoning. A new
  // input moves the display revision on.
  function streamPaintFrame(run, streamedReasoning) {
    var state = run.streamDisplayState,
      // The raw body, as the committed message starts from: display regexes run before any clean-up.
      draft = splitAssistantDisplayText(roundDraftText(run), true).content,
      combined = run.continuesFrontend
        ? // The same text the commit saves: a break inside code is no place for a paragraph.
          splitAssistantDisplayText(run.continuedBase + roundDraftText(run), true).content
        : run.isContinuation
          ? mergeContinuationContent(run.continuedBase, draft)
          : draft,
      liveReasoning = joinReasoningText(
        run.isContinuation && run.targetMessage ? run.targetMessage.reasoning : '',
        joinReasoningText(run.autoContinueReasoning, joinReasoningText(run.reasoningFull, streamedReasoning))
      ),
      previewMessage = run.targetMessage,
      key = liveReasoning + '\u0000' + streamToolCalls(run).length + '\u0000' + combined;
    if (key !== state.inputKey) {
      state.inputKey = key;
      state.inputRevision++;
    }
    return {
      el: null,
      slots: null,
      reasoning: streamedReasoning,
      draft: draft,
      combined: combined,
      liveReasoning: liveReasoning,
      previewMessage: previewMessage,
      key: key,
      displayRevision: state.inputRevision,
    };
  }
  function streamFrameSlots(frame) {
    if (!frame.slots) frame.slots = streamContentSlots(frame.el);
    return frame.slots;
  }
  // The body one paint shows and the display revisions it was made from.
  function streamFramePaint(run, frame) {
    var state = run.streamDisplayState;
    state.used = Object.create(null);
    var structured = streamFrameStructuredHtml(run, frame);
    return {
      structured: structured,
      used: Object.keys(state.used).map(function (name) {
        return state.used[name];
      }),
    };
  }
  function repaintStreamSlots(run, frame, painted) {
    var state = run.streamDisplayState,
      structured = painted.structured,
      used = painted.used;
    // Media hydration follows repaints rather than fragments: the prefix this repaint is about to
    // show is the only one whose assets are worth measuring, and a per-fragment call rescans the
    // same growing text dozens of times a second for the same answer.
    if (run.full !== run.hydratedContent) {
      run.hydratedContent = run.full;
      queueStreamMediaHydration(run);
    }
    // A continued reply keeps its saved display until its own is ready.
    var preserveCommitted = run.isContinuation && !state.paintedContent && !used.length;
    if (!preserveCommitted) {
      var paint = function () {
        paintStreamSlots(run, frame, structured, used);
      };
      // The browser holds the place of what it still finds; text that moves into another document is found by us.
      if (!chatBottomFollowing() && streamFrontendsChange(streamFrameSlots(frame).content, structured))
        holdChatReading(paint);
      else paint();
    }
    var pending =
      _streamReply && !_streamReply.saved && !run.targetMessage
        ? _streamReply.message
        : _pendingSwipe && _pendingSwipe.message === run.targetMessage
          ? _pendingSwipe.shown
          : null;
    if (pending) {
      pending.content = frame.combined;
      if (run.target.toolCalls) pending.toolCalls = run.target.toolCalls;
      else delete pending.toolCalls;
    }
    run.lastLiveText = frame.key;
    settleViewportAfterMedia(frame.slots ? frame.slots.live : frame.el, run.viewportState);
  }
  function streamFrameStructuredHtml(run, frame) {
    return streamStructuredHtml(run, frame.combined, frame.previewMessage, 'body', frame.displayRevision);
  }
  // The frontends below `root` and how each is wrapped.
  function streamFrontendPlaces(root) {
    return Array.from(root.querySelectorAll('.yeyu-card-frontend[data-frontend-key]'), function (node) {
      var place = node.getAttribute('data-frontend-key');
      for (var at = node.parentElement; at && at !== root; at = at.parentElement) place += ' ' + at.tagName;
      return place;
    }).join('\n');
  }
  // Whether a paint brings a frontend, takes one away or wraps it otherwise, which starts it anew in a WebView
  // without moveBefore (dropStreamNode). The text inside goes with it.
  function streamFrontendsChange(content, structured) {
    var shown = streamFrontendPlaces(content),
      next = document.createElement('template');
    if (!shown && structured.indexOf('yeyu-card-frontend') < 0) return false;
    next.innerHTML = structured;
    return streamFrontendPlaces(next.content) !== shown;
  }
  function paintStreamSlots(run, frame, structured, used) {
    run.streamDisplayState.paintedContent = true;
    var paintSlots = streamFrameSlots(frame);
    reconcileRowContent(
      paintSlots.reasoning,
      reasoningBlockHtml(frame.liveReasoning, null, run.reasoningTimer.state())
    );
    reconcileRowContent(paintSlots.tools, functionToolCallsHtml(streamToolCalls(run)));
    reconcileStreamHtml(paintSlots.content, structured);
    reconcileRowContent(paintSlots.media, streamMediaHtml(run));
    syncRisuStreamFrames(run, paintSlots.content, frame.combined);
    // A closed fence became a placeholder in this paint; mounting it here is what lets the
    // interface appear while the rest of the reply is still arriving. Only the slots: the
    // script library catches up with the chat when the reply commits.
    if (run.streamFrontendSeen || structured.indexOf('yeyu-card-frontend') >= 0) {
      run.streamFrontendSeen = true;
      syncCardFrontendSlots(run.char);
    }
    paintSlots.content.setAttribute('data-stream-input-revision', String(frame.displayRevision));
    paintSlots.content.setAttribute(
      'data-stream-display-revision',
      String(used.length ? Math.min.apply(Math, used) : 0)
    );
    paintSlots.content.setAttribute('data-stream-display-status', streamDisplayStatus(used, frame.displayRevision));
  }
  function streamDisplayStatus(used, displayRevision) {
    if (!used.length) return 'pending';
    return used.every(function (revision) {
      return revision === displayRevision;
    })
      ? 'current'
      : 'snapshot';
  }
  function ensureStreamingBubble(run) {
    var ct = chatViewportTargetVisible(run.target) ? $('chat') : null;
    if (!ct) return null;
    // Leaving the conversation released the viewport state, and a reply started out of sight never had one.
    if (!run.viewportState.ct || run.viewportState.released) run.viewportState = ensureViewportState(run.target, ct);
    var row = run.isContinuation || run.isRegeneration ? targetStreamRow(run) : newStreamRow(run, ct);
    var activeBubble = row && row.querySelector('.msg-bubble');
    if (activeBubble) activeBubble.classList.add('stream-active-bubble');
    return activeBubble;
  }
  function targetStreamRow(run) {
    var targetRow = '[data-msg-seq="' + Number(run.targetMessage.seq) + '"]',
      row = document.querySelector(targetRow);
    if (!row && !run.streamRecoveryAttempted) {
      run.streamRecoveryAttempted = true;
      renderChat();
      row = document.querySelector(targetRow);
    }
    return row;
  }
  function newStreamRow(run, ct) {
    var row = document.getElementById('stream-msg');
    if (!row) {
      var end = $('chat-end-sentinel');
      row = createStreamRow(run);
      if (end && end.parentNode === ct) ct.insertBefore(row, end);
      else ct.appendChild(row);
      labelStreamRow(ct, run.char, run.sess);
      syncLastMessageRow(ct);
      run.lastLiveText = '';
      if (!run.bubbleArrived && run.replyShown) playChatArrival(row);
      run.bubbleArrived = true;
    }
    row.classList.toggle('stream-waiting', !run.replyShown);
    return row;
  }

  // ---- reading SSE frames
  function consumeOutputChannelToolDeltas(run, toolCalls) {
    if (!run.antiFilterToolSet.size || !Array.isArray(toolCalls) || !toolCalls.length) return '';
    var pieces = '';
    toolCalls.forEach(function (call) {
      if (!call || typeof call !== 'object') return;
      var entry = toolCallStreamEntry(run, call);
      if (!isAntiFilterToolCallName(entry.name, run.antiFilterToolSet)) return;
      run.sawAntiFilterToolCall = true;
      if (entry.argsBuffer) pieces += toolCallStreamPiece(run, entry);
    });
    return pieces;
  }
  // The accumulated name and arguments of one streamed tool call, keyed by its index.
  function toolCallStreamEntry(run, call) {
    var index = call.index == null ? 0 : Number(call.index),
      entry = run.toolCallStreams[index];
    if (!entry) {
      entry = { name: '', argsBuffer: '', emitted: '', fieldName: '' };
      run.toolCallStreams[index] = entry;
    }
    var fn = call.function;
    if (fn && typeof fn === 'object') {
      if (typeof fn.name === 'string' && fn.name) entry.name = fn.name;
      if (typeof fn.arguments === 'string' && fn.arguments) entry.argsBuffer += fn.arguments;
    }
    return entry;
  }
  // The text the call's output field gained since it last emitted.
  function toolCallStreamPiece(run, entry) {
    var extracted = entry.fieldName
      ? window.YeyuPure.extractJsonStringField(entry.argsBuffer, entry.fieldName)
      : run.outputToolName && entry.name === run.outputToolName
        ? window.YeyuPure.extractJsonStringField(entry.argsBuffer, 'content')
        : extractAntiFilterToolArgText(entry.argsBuffer);
    if (!(extracted && extracted.found && (extracted.value || entry.fieldName))) return '';
    if (!entry.fieldName) entry.fieldName = extracted.fieldName || 'content';
    if (extracted.value.length <= entry.emitted.length) return '';
    var piece = extracted.value.slice(entry.emitted.length);
    entry.emitted = extracted.value;
    return piece;
  }
  function markStreamRefused(run) {
    if (run.streamRefused) return;
    run.streamRefused = true;
    if (run.autoContinueBase) {
      run.tokenRelay.discardSegment();
      if (run.activeDraft) checkpointReceivedText(run, true);
    }
  }
  function consumeSSEEvents(run, events) {
    events = events || [];
    if (events.length) run.sawSSEEvents = true;
    for (var eventIndex = 0; eventIndex < events.length; eventIndex++) {
      var event = events[eventIndex];
      if (event.done) {
        run.streamEnded = true;
        break;
      }
      if (event.data) consumeStreamFrame(run, event);
    }
  }
  function consumeStreamFrame(run, event) {
    var frame = completionStreamFrame(event.data);
    if (frame.error) {
      frame.error.finishReason = completionErrorFinishReason(event.data.error) || run.finishReason;
      if (frame.error.finishReason === 'refusal') markStreamRefused(run);
      throw frame.error;
    }
    if (frame.usage) run.finalUsage = frame.usage;
    if (frame.finishReason)
      run.finishReason = normalizeOutputChannelFinishReason(frame.finishReason, run.antiFilterToolSet.size > 0);
    if (frame.refused || String(run.finishReason).toLowerCase() === 'refusal') markStreamRefused(run);
    if (run.streamRefused) run.finishReason = 'refusal';
    var reasoning = frame.reasoning;
    var plainCont = frame.content,
      toolCont = consumeOutputChannelToolDeltas(run, frame.delta.tool_calls),
      cont = plainCont && toolCont ? plainCont + toolCont : toolCont || plainCont;
    if (run.functionCalls) run.functionCalls.push(frame.delta);
    if (reasoning) {
      run.reasoningFull += sanitizeText(reasoning);
      if (!run.isImpersonate) run.reasoningTimer.start();
    }
    if (cont) appendStreamContent(run, cont);
    if ((reasoning || cont) && !run.isImpersonate) paintStream(run, false);
  }
  function appendStreamContent(run, cont) {
    run.full += sanitizeText(cont);
    checkpointReceivedText(run, false);
    noteContentDelta(run);
    if (!(run.autoContinueBase && run.streamRefused)) run.tokenRelay.push(run.full);
  }

  // ---- the reader loop's steps
  function releaseReader(run) {
    if (run.readerReleased) return;
    run.readerReleased = true;
    // Never await reader.cancel(): a stalled upstream stream or TransformStream can hold cancel() open
    // indefinitely and pin the UI on "正在停止" until the app is killed.
    if (typeof run.reader.cancel === 'function') {
      try {
        Promise.resolve(run.reader.cancel()).catch(function () {});
      } catch {
        // Best-effort teardown: the target may already be closed.
      }
    }
  }
  function readStreamChunk(run) {
    return awaitStreamSignal(
      run,
      run.reader.read(),
      function () {
        releaseReader(run);
      },
      true
    );
  }
  // A relay that breaks the connection after the finish reason has still delivered the whole reply, so the
  // break ends the read the way a clean close does.
  function brokeAfterFinish(run, error) {
    return !!run.finishReason && !isGenerationCancelled(error);
  }
  // A read whose bytes are already buffered resolves on the microtask queue, so a provider that keeps
  // the socket full lets this loop run for the whole reply without the event loop ever coming back —
  // no timer, no animation frame, so nothing paintStream scheduled ever runs. The thread goes back
  // whenever the next repaint is due by paintStream's own adaptive interval, which is the earliest
  // moment a yield can buy anything and keeps the cost at one task per repaint.
  // A hidden page has no repaint to yield to (paintStream only checkpoints there, synchronously), and
  // generation deliberately keeps running in the background, where Chromium aligns timers to one per
  // second or sparser: waiting on one would cap the read rate at a fraction of the provider's.
  async function yieldBetweenReads(run) {
    if (document.visibilityState === 'hidden') return;
    if (performance.now() - run.lastReadYieldAt < streamPaintInterval(run)) return;
    await new Promise(function (resolve) {
      setTimeout(resolve, 0);
    });
    run.lastReadYieldAt = performance.now();
  }
  function stopStallWatch(run) {
    if (!run.stallWatch) return;
    clearInterval(run.stallWatch);
    run.stallWatch = 0;
    noteGenerationStall(0);
  }
  function noteStreamData(run) {
    run.lastDataAt = Date.now();
    if (run.stallWatch) noteGenerationStall(0);
  }
  function consumeStreamChunk(run, value) {
    var decoded = run.dec.decode(value, { stream: true });
    run.rawResponse += decoded;
    run.buf += decoded;
    var parsed = window.YeyuPure.parseSSEBuffer(run.buf);
    run.buf = parsed.rest;
    consumeSSEEvents(run, parsed.events);
  }
  function streamCancelledError() {
    var error = new Error('流式响应已取消');
    error.name = 'AbortError';
    return error;
  }
  // Whether the read is over after a chunk. A stop whose abort never reached this request must still end
  // the read here, not when the provider has finished sending the whole reply.
  function streamReadEnded(run) {
    if (!run.streamEnded && isGenerationCancelled()) throw streamCancelledError();
    if (!run.streamEnded) return false;
    releaseReader(run);
    if (isGenerationCancelled()) throw streamCancelledError();
    return true;
  }
  function finishStreamBody(run, resp) {
    var decodedTail = run.dec.decode();
    run.buf += decodedTail;
    run.rawResponse += decodedTail;
    if (!run.streamEnded && run.buf.trim()) {
      var tailParsed = window.YeyuPure.parseSSEBuffer(run.buf + '\n\n');
      consumeSSEEvents(run, tailParsed.events);
    }
    stopStallWatch(run);
    var parsedWholeJson = recoverWholeJsonBody(run);
    if (
      !parsedWholeJson &&
      !run.streamEnded &&
      !run.finishReason &&
      looksLikeSSETransport(resp, run.rawResponse, run.sawSSEEvents)
    )
      throw Object.assign(markGenerationInterruption(new Error('回复传到一半断开了'), 'network_interrupted'), {
        streamClosed: true,
      });
  }
  // A relay may label a whole JSON answer as a stream: a body with no SSE event and no text is read as
  // one completion document.
  function recoverWholeJsonBody(run) {
    var trimmedRaw = !run.sawSSEEvents && !run.full.trim() ? run.rawResponse.trim() : '';
    if (!trimmedRaw) return false;
    var wholeJson = null;
    try {
      wholeJson = JSON.parse(trimmedRaw);
    } catch {
      // Not JSON: keep the fallback value.
    }
    if (!isObjectRecord(wholeJson)) return false;
    var compatible = completionFromJsonResponse(wholeJson, {
      outputToolName: run.outputToolName,
      antiFilterToolNames: run.antiFilterToolNames,
      calls: run.functionCalls,
    });
    run.full = compatible.content;
    run.reasoningFull = joinReasoningText(run.reasoningFull, compatible.reasoning);
    run.finalUsage = compatible.usage || run.finalUsage;
    run.finishReason = compatible.finishReason || run.finishReason;
    if (compatible.sawAntiFilterToolCall) run.sawAntiFilterToolCall = true;
    if (String(run.finishReason).toLowerCase() === 'refusal') markStreamRefused(run);
    return true;
  }

  // ---- ending a read
  // Tears the preview down after a failed or cancelled read and checkpoints what arrived; the caller then
  // flushes the draft for the reason returned.
  function abandonStreamRead(run, e) {
    stopStallWatch(run);
    if (!run.options.tokenRelay) run.tokenRelay.close();
    run.streamPaintDone = true;
    run.reasoningTimer.stop();
    clearStreamPendingIndicator();
    cancelPendingPaint(run);
    dropStreamRegexPreviews();
    if (run.risuStream) dropRisuStreamPreviews(run.streamDisplayState);
    releaseReader(run);
    clearStreamCursors();
    if (run.isContinuation || run.isRegeneration) restoreTargetBubble(run.target);
    var userCancelled = isGenerationCancelled(e),
      interruption = userCancelled ? null : generationInterruption(e, 'error'),
      failure = {
        userCancelled: userCancelled,
        interruption: interruption,
        draftReason: userCancelled ? 'user_cancelled' : (interruption && interruption.kind) || 'network_interrupted',
      };
    checkpointReceivedText(run, true);
    return failure;
  }
  // What a read that ended early still has to hand over, or null. A first reply needs text; the one automatic
  // continuation adds to text already received, so its thinking or usage alone is worth keeping.
  function partialStreamResult(run) {
    var arrived = run.full.trim() || (run.autoContinueBase && (run.reasoningFull.trim() || run.finalUsage));
    return arrived ? streamedResult(run) : null;
  }
  // The error a failed read rejects with, carrying the partial reply when there is one.
  function streamFailureError(run, e, failure) {
    var partialResult = partialStreamResult(run);
    if (failure.userCancelled) return streamCancelledResult(partialResult);
    if (e && e.interruptionReason === 'provider_error') {
      e.noRetry = !!(
        run.full || run.reasoningFull || run.streamRefused || run.sawAntiFilterToolCall || run.finishReason ||
        hasFunctionCalls(run)
      );
      if (partialResult) e.partialResult = partialResult;
      return e;
    }
    return streamTransportError(run, e, failure.interruption, partialResult);
  }
  function streamCancelledResult(partialResult) {
    var error = new Error('已取消');
    if (partialResult) error.partialResult = partialResult;
    return error;
  }
  // A read the transport broke off; a reply that had started is not retried, so it is not sent twice.
  function streamTransportError(run, e, interruption, partialResult) {
    var streamError = new Error(
      (navigator.onLine === false ? '回复途中网络已断开' : '回复途中网络连接中断') +
        (run.full || run.reasoningFull ? '（已收到部分内容，为避免重复回复不会自动重试）' : '')
    );
    streamError.noRetry = !!(run.full || run.reasoningFull);
    markGenerationInterruption(
      streamError,
      (interruption && interruption.kind) || (navigator.onLine === false ? 'network_offline' : 'network_interrupted')
    );
    if (e && e.status) streamError.status = e.status;
    if (e && e.streamClosed) streamError.streamClosed = true;
    if (e && e.responseText) streamError.responseText = e.responseText;
    if (run.streamRefused) streamError.finishReason = 'refusal';
    if (partialResult) streamError.partialResult = partialResult;
    return streamError;
  }
  // Closes a completed read before its draft is flushed; returns what the read's own relay delivered. A reply that came
  // whole is not painted here: the commit shows it once the scripts have received it.
  function completeStreamRead(run) {
    if (isGenerationCancelled()) {
      if (!run.options.tokenRelay) run.tokenRelay.close();
      throw streamCancelledResult(partialStreamResult(run));
    }
    var streamTokensDelivered = run.options.tokenRelay ? null : run.tokenRelay.finish();
    checkpointReceivedText(run, true);
    if (!run.isImpersonate) {
      if (run.sawSSEEvents || run.risuStream) paintStream(run, true);
      else endPaints(run);
    }
    // No further prefix is coming, so anything still waiting for the preview lane would only delay the
    // reply's own final display transform, which the commit is about to ask for on the same worker.
    dropStreamRegexPreviews();
    if (run.risuStream) dropRisuStreamPreviews(run.streamDisplayState);
    if (!run.full.trim() && !String(run.options.responsePrefix || '').trim() && !hasFunctionCalls(run))
      throw Object.assign(emptyReplyError(run.finishReason, run.sawAntiFilterToolCall), {
        partialResult: partialStreamResult(run),
      });
    return streamTokensDelivered;
  }

  // Shows the tools a reply has called before anything of its next part arrives: the words so far with the records.
  // The next read takes the row over.
  function paintToolRound(target, text, reasoning) {
    var run = createStreamRun({ autoContinueBase: text, autoContinueReasoning: reasoning });
    bindStreamTarget(run, target);
    beginStreamPaint(run);
    paintStreamNow(run, false);
  }
  async function streamResponse(resp, target, options) {
    options = options || {};
    if (options.deferCommit !== true) throw new Error('streamResponse 只交回结果：须传 deferCommit，由调用方提交');
    var run = createStreamRun(options);
    bindStreamTarget(run, target || generationTarget);
    // A relay may label a real SSE body as application/json, so only the absence of a readable
    // stream selects the whole-body path; the reader loop below recovers whole-JSON bodies itself.
    if (!resp.body || typeof resp.body.getReader !== 'function') {
      var direct = completionFromJsonResponse(JSON.parse(await readResponseText(run, resp)), {
        outputToolName: run.outputToolName,
        antiFilterToolNames: run.antiFilterToolNames,
        calls: run.functionCalls,
      });
      return wholeBodyResult(run, direct);
    }
    beginStreamRead(run, resp);
    try {
      while (true) {
        let read;
        try {
          read = await readStreamChunk(run);
        } catch (error) {
          if (!brokeAfterFinish(run, error)) throw error;
          break;
        }
        const { done, value } = read;
        noteStreamData(run);
        if (done) break;
        consumeStreamChunk(run, value);
        if (!run.streamEnded) await yieldBetweenReads(run);
        if (streamReadEnded(run)) break;
      }
      finishStreamBody(run, resp);
    } catch (e) {
      var failure = abandonStreamRead(run, e);
      if (run.activeDraft) await flushActiveStreamDraft(failure.draftReason);
      throw streamFailureError(run, e, failure);
    }
    var streamTokensDelivered = completeStreamRead(run);
    if (run.activeDraft) await flushActiveStreamDraft('streaming');
    return Object.assign(functionCallResult(run, streamedResult(run)), { streamTokensDelivered: streamTokensDelivered });
  }
  return { streamResponse, paintToolRound };
})();
