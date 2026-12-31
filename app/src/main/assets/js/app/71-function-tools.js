// ===== Tools the model can call =====
// Card scripts (SillyTavern.registerFunctionTool, 74) and /tools-register put their tools here. While the preset's
// function_calling is on, a chat reply offers them, 82 runs what the model called, and the records stay with the reply.
//
// message.toolCalls, and swipeToolCalls for the other candidates (81), hold one entry for each time the model stopped
// to call: { text, tool_invocations, api, model, thinking }, SillyTavern's extra.swipe_tool_calls. `text` is what the
// reply said before the call; the message keeps it in its content too, so that it can be read, edited and searched.
var PROMPT_TOOL_CALLS = Symbol('tool calls');
var FUNCTION_TOOL_RECURSE_LIMIT = 5;
var FUNCTION_TOOL_REASONING_MODES = ['since_last_user', 'active_chain'];
var _functionTools = new Map();
// What ends the calls of a script's tools when the script goes, also of those it has unregistered or replaced since.
var _functionToolOwners = new WeakMap();

// ---- the registry ----
// `live` is the running script the tool belongs to; its tools go when it does. A tool from /tools-register has none.
function functionToolRegister(tool, live) {
  if (!tool || typeof tool.name !== 'string' || !tool.name) throw new Error('登记工具需要名称');
  if (typeof tool.action !== 'function') throw new Error('登记工具「' + tool.name + '」需要 action 函数');
  if (live && !_functionToolOwners.has(live)) _functionToolOwners.set(live, new AbortController());
  _functionTools.set(tool.name, {
    name: tool.name,
    displayName: tool.displayName ? String(tool.displayName) : '',
    description: tool.description == null ? '' : String(tool.description),
    parameters: tool.parameters,
    action: tool.action,
    formatMessage: tool.formatMessage,
    shouldRegister: tool.shouldRegister,
    stealth: !!tool.stealth,
    live: live || null,
    gone: live ? _functionToolOwners.get(live).signal : null,
  });
}
function functionToolUnregister(name) {
  _functionTools.delete(String(name));
}
function functionToolsDropFor(live) {
  _functionTools.forEach(function (tool, name) {
    if (tool.live === live) _functionTools.delete(name);
  });
  var owner = _functionToolOwners.get(live);
  if (owner) owner.abort();
  _functionToolOwners.delete(live);
}
function functionToolOpenAI(tool) {
  return {
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: copyJsonData(tool.parameters || {}) },
  };
}
function functionToolDisplayName(name) {
  var tool = _functionTools.get(String(name));
  return (tool && tool.displayName) || String(name);
}
function functionToolIsStealth(name) {
  var tool = _functionTools.get(String(name));
  return !!tool && tool.stealth;
}
function functionToolParameters(value) {
  return value === '' || value == null ? {} : typeof value === 'string' ? JSON.parse(value) : value;
}
// What a script threw, whichever frame it comes from, as an Error of this page with the tool's name as its cause.
function functionToolError(error, name) {
  var known = error && typeof error === 'object' && typeof error.message === 'string',
    made = new Error(known ? error.message : String(error || '工具执行失败'));
  if (known && error.name) made.name = String(error.name);
  made.cause = name;
  return made;
}
// What `work` comes to, or an Error once `signal` stops it or the script behind `tool` goes: a script's promise may
// never settle by itself.
function functionToolOutcome(work, tool, signal) {
  var listening = new AbortController(),
    ended = new Promise(function (resolve) {
      function watch(source, text) {
        if (!source) return;
        function end() {
          resolve(new Error(text));
        }
        if (source.aborted) end();
        else source.addEventListener('abort', end, { signal: listening.signal });
      }
      watch(signal, '你停止了这次回复，工具没有跑完，但可能已经生效。');
      watch(tool && tool.gone, '登记这个工具的脚本已经退出，工具没有跑完。');
    });
  return Promise.race([work, ended]).finally(function () {
    listening.abort();
  });
}
// `signal` reaches the commands of a /tools-register tool, so that a stop ends them as well; a card script's tool gets
// its parameters only, as in SillyTavern.
function functionToolCallback(tool, name, values, signal) {
  return tool.live ? tool[name](values) : tool[name](values, signal);
}
// The result as text, or an Error: a tool that fails is an answer to the model as well.
async function functionToolInvoke(name, parameters, signal) {
  name = String(name);
  try {
    var tool = _functionTools.get(name);
    if (!tool) throw new Error('没有登记名为「' + name + '」的工具');
    var result = await functionToolCallback(tool, 'action', functionToolParameters(parameters), signal);
    return typeof result === 'string' ? result : (JSON.stringify(result) ?? '');
  } catch (error) {
    console.error('[工具] ' + name + ' 执行失败', error);
    return functionToolError(error, name);
  }
}
async function functionToolMessage(name, parameters, signal) {
  var tool = _functionTools.get(String(name));
  try {
    if (tool && typeof tool.formatMessage === 'function')
      return String(
        (await functionToolCallback(tool, 'formatMessage', functionToolParameters(parameters), signal)) || ''
      );
  } catch (error) {
    console.warn('[工具] ' + name + ' 的提示文字生成失败', error);
  }
  return '正在调用工具：' + functionToolDisplayName(name);
}

// ---- whether and what a request offers ----
// Why this preset and connection cannot offer tools, in words for the user; empty when they can.
function functionToolsObstacle(route, model) {
  if (!route) return '';
  if (normalizePromptPostProcessing(route.promptPostProcessing) === 'single')
    return '供应商的「提示后处理」选了「单条用户消息」时，模型用不了工具。';
  model = String(model || route.model || '');
  // As in SillyTavern: with these models OpenAI takes tools only through another interface, or only without thinking.
  var blocked =
    /^https?:\/\/api\.openai\.com\b/i.test(String(route.apiUrl || '')) &&
    (/^gpt-(?:6-astra|6\.1-(?:sol|terra))/.test(model) ||
      (/^gpt-6-(?:sol|luna)/.test(model) && D.settings.reasoningEffort !== 'off'));
  return blocked ? '当前模型在这个接口里用不了工具，请换一个模型。' : '';
}
function functionToolsRoute() {
  try {
    return resolveApiRoute('chat');
  } catch {
    // Nothing is configured yet, so nothing stands in the way either.
    return null;
  }
}
function functionToolsSupported(raw, route, model) {
  raw = raw === undefined ? activeCompletionPresetRaw() : raw;
  return !!raw && raw.function_calling === true && !functionToolsObstacle(route || functionToolsRoute(), model);
}
function functionToolsTypeAllowed(type) {
  return !['impersonate', 'quiet', 'continue'].includes(String(type || ''));
}
function functionToolsRecurseLimit(raw) {
  var limit = raw && raw.tool_call_recurse_limit;
  return Number.isFinite(limit) && limit >= 0 ? Math.floor(limit) : FUNCTION_TOOL_RECURSE_LIMIT;
}
async function functionToolWanted(tool, signal) {
  if (typeof tool.shouldRegister !== 'function') return true;
  var answer = await functionToolOutcome(functionToolCallback(tool, 'shouldRegister', undefined, signal), tool, signal);
  return !!answer && !(answer instanceof Error);
}
// The tools that want to be offered now, asked before every request as SillyTavern does.
async function functionToolDefinitions(signal) {
  var rows = [];
  for (var tool of Array.from(_functionTools.values())) {
    if (signal && signal.aborted) break;
    try {
      if (await functionToolWanted(tool, signal)) rows.push(functionToolOpenAI(tool));
    } catch (error) {
      console.warn('[工具] ' + tool.name + ' 没能加入这次请求', error);
    }
  }
  return rows;
}
// Null when the request offers none.
async function functionToolsForRequest(type, raw, route, signal) {
  if (!functionToolsTypeAllowed(type) || !functionToolsSupported(raw, route)) return null;
  var tools = await functionToolDefinitions(signal);
  return tools.length ? { tools: tools, choice: 'auto' } : null;
}
function functionToolsTokens(raw, type) {
  if (!_functionTools.size || !functionToolsTypeAllowed(type) || !functionToolsSupported(raw)) return 0;
  return estTokens(JSON.stringify(Array.from(_functionTools.values(), functionToolOpenAI)));
}

// ---- reading calls from a reply ----
// Gathers the calls of one reply, whole or in stream pieces, except those of `reserved`, the tools the app itself puts
// into a request (70).
function functionToolCallReader(reserved) {
  var calls = [],
    open = {},
    signatures = {},
    thinking = [];
  function piece(delta) {
    var fn = (delta && delta.function) || {},
      index = Number(delta.index) || 0,
      call = open[index];
    // Some relays send every call under index 0: a new id with a name begins another one.
    if (!call || (delta.id && call.id && delta.id !== call.id && fn.name)) {
      call = open[index] = { id: '', name: '', args: '', signature: '' };
      calls.push(call);
    }
    if (delta.id && !call.id) call.id = String(delta.id);
    if (fn.name && !call.name) call.name = String(fn.name);
    if (delta.signature) call.signature = String(delta.signature);
    if (typeof fn.arguments === 'string') call.args += fn.arguments;
    else if (fn.arguments && typeof fn.arguments === 'object') call.args = JSON.stringify(fn.arguments);
  }
  return {
    push: function (message) {
      if (!message) return;
      (Array.isArray(message.tool_calls) ? message.tool_calls : []).forEach(function (delta, index) {
        if (delta) piece(delta.index == null ? Object.assign({ index: index }, delta) : delta);
      });
      if (Array.isArray(message.thinking_blocks)) thinking = message.thinking_blocks;
      (Array.isArray(message.reasoning_details) ? message.reasoning_details : []).forEach(function (detail) {
        if (detail && detail.type === 'reasoning.encrypted' && detail.id && detail.data)
          signatures[detail.id] = String(detail.data);
      });
    },
    calls: function () {
      return calls
        .filter(function (call) {
          return call.name && !reserved.has(call.name);
        })
        .map(function (call) {
          var row = {
              // An id made up here counts from one in every reply, and a conversation must not repeat them.
              id: call.id && !/^call_(?:gemini|claude)_\d+$/.test(call.id) ? call.id : 'call_' + uid(),
              type: 'function',
              function: { name: call.name, arguments: call.args || '{}' },
            },
            signature = call.signature || signatures[call.id];
          if (signature) row.signature = signature;
          return row;
        });
    },
    thinking: function () {
      return thinking;
    },
  };
}

// ---- running them ----
// Runs the calls one after another until they are done or `signal` stops them. Every call gets an answer, also one that
// failed or never ran, because the model needs a result for each. Stealth tools leave none, as in SillyTavern.
async function functionToolsRun(calls, options) {
  var result = { invocations: [], errors: [], stealthCalls: [], stopped: false },
    signal = options.signal;
  for (var call of calls) {
    var name = call.function.name,
      tool = _functionTools.get(name),
      value = await functionToolAnswer(call.function, tool, options);
    var failed = value instanceof Error;
    if (failed && !signal.aborted) result.errors.push(Object.assign(value, { cause: name }));
    if (tool && tool.stealth) {
      result.stealthCalls.push(name);
      continue;
    }
    result.invocations.push({
      id: call.id,
      displayName: (tool && tool.displayName) || name,
      name: name,
      parameters: call.function.arguments,
      result: failed ? value.toString() : value,
      error: failed,
      signature: call.signature || null,
      reasoning: options.reasoning || null,
    });
  }
  result.stopped = signal.aborted;
  return result;
}
async function functionToolAnswer(called, tool, options) {
  var signal = options.signal;
  if (!signal.aborted) {
    var message = await functionToolOutcome(functionToolMessage(called.name, called.arguments, signal), tool, signal);
    if (typeof message === 'string' && message) options.onStart(message);
    // The script may have registered the tool anew meanwhile: what runs and what is watched are the same one.
    tool = _functionTools.get(called.name);
  }
  return signal.aborted
    ? new Error('你停止了这次回复，这个工具没有执行。')
    : functionToolOutcome(functionToolInvoke(called.name, called.arguments, signal), tool, signal);
}
function functionToolRecord(text, invocations, route, thinking) {
  var record = {
    text: String(text || '').trimEnd(),
    tool_invocations: invocations,
    api: String(route.protocol || 'openai'),
    model: String(route.model || ''),
  };
  if (thinking && thinking.length) record.thinking = thinking;
  return record;
}

// ---- the records in a prompt ----
function functionToolCallsTokens(calls) {
  return (calls || []).reduce(function (sum, call) {
    return (
      sum +
      call.tool_invocations.reduce(function (tokens, item) {
        return tokens + estTokens(String(item.name) + String(item.parameters) + String(item.result)) + 20;
      }, 0)
    );
  }, 0);
}
// Hangs a reply's records on its prompt row: 70 writes them out when the request is made, so nothing in between has to
// know about them. A reply without text has no row; its records follow the message before it.
function functionToolCallsAttach(row, calls, after) {
  if (!row || !calls || !calls.length) return;
  var held = row[PROMPT_TOOL_CALLS] || { before: [], after: [] };
  row[PROMPT_TOOL_CALLS] = after
    ? { before: held.before, after: held.after.concat(calls) }
    : { before: held.before.concat(calls), after: held.after };
}
// Cuts a reply's text at its calls. Text that no longer starts with what was written before them, as after an edit,
// follows the calls whole.
function functionToolTextParts(content, calls) {
  var at = 0,
    pieces = [];
  for (var call of calls) {
    var text = String(call.text || '');
    while (text && /\s/.test(content.charAt(at)) && !content.startsWith(text, at)) at++;
    if (!content.startsWith(text, at)) return { pieces: calls.map(() => ''), rest: content };
    pieces.push(text);
    at += text.length;
  }
  return { pieces: pieces, rest: at ? content.slice(at).trimStart() : content };
}
// The reasoning that goes back with a call, by the preset's tool_reasoning_mode: only after the user's latest message,
// and only to the model it came from. `since_last_user` lends a call without any the latest before it.
function functionToolReasoning(call, earlier, raw) {
  var own = call.tool_invocations.find(function (item) {
    return item.reasoning;
  });
  if (own) return String(own.reasoning);
  if (raw.tool_reasoning_mode !== 'since_last_user') return '';
  var lender = earlier.findLast(function (row) {
    return row.text && row.tool_invocations.some((item) => item.reasoning);
  });
  return lender ? String(lender.tool_invocations.find((item) => item.reasoning).reasoning) : '';
}
function functionToolCallRow(call, text, context) {
  var sameModel = call.api === context.route.protocol && call.model === context.route.model,
    row = {
      role: 'assistant',
      content: text,
      tool_calls: call.tool_invocations.map(function (item) {
        var made = {
          id: String(item.id),
          type: 'function',
          function: { name: String(item.name), arguments: String(item.parameters || '{}') },
        };
        if (sameModel && item.signature) made.signature = item.signature;
        return made;
      }),
    };
  if (!text) delete row.content;
  if (!sameModel || !context.current) return row;
  if (Array.isArray(call.thinking)) row.thinking_blocks = call.thinking;
  if (FUNCTION_TOOL_REASONING_MODES.includes(context.raw.tool_reasoning_mode) && context.raw.show_thoughts !== false) {
    var reasoning = functionToolReasoning(call, context.earlier, context.raw);
    if (reasoning) row.reasoning = reasoning;
  }
  return row;
}
// The request's messages with every record written out: the reply's words up to a call with the call itself, then a tool
// message per result. `rounds` are the calls of the reply being written, which follow the conversation so far.
function functionToolMessages(messages, options) {
  var rounds = options.rounds || [],
    last = rounds.length ? lastConversationIndex(messages) : -1,
    turn = contextToolTurnIndex(messages, lastConversationIndex(messages) >= 0, false),
    rows = [];
  if (
    !rounds.length &&
    !messages.some(function (row) {
      return row && row[PROMPT_TOOL_CALLS];
    })
  )
    return messages;
  if (rounds.length && last < 0) last = messages.length - 1;
  function write(source, calls, pieces, current) {
    calls.forEach(function (call, index) {
      var row = functionToolCallRow(call, pieces[index], {
        route: options.route,
        raw: options.raw || {},
        current: current,
        earlier: calls.slice(0, index),
      });
      if (source.name && row.content) row.name = source.name;
      [row]
        .concat(
          call.tool_invocations.map(function (item) {
            return { role: 'tool', tool_call_id: String(item.id), content: String(item.result || '[No content]') };
          })
        )
        .forEach(function (made) {
          if (source[PROMPT_CONVERSATION]) made[PROMPT_CONVERSATION] = source[PROMPT_CONVERSATION];
          rows.push(made);
        });
    });
  }
  messages.forEach(function (message, index) {
    var held = message[PROMPT_TOOL_CALLS] || { before: [], after: [] },
      after = held.after.concat(index === last ? rounds : []),
      row = message;
    if (held.before.length && typeof message.content === 'string') {
      var parts = functionToolTextParts(message.content, held.before);
      write(message, held.before, parts.pieces, index > turn);
      row = parts.rest ? Object.assign({}, message, { content: parts.rest }) : null;
    } else
      write(
        message,
        held.before,
        held.before.map(() => ''),
        index > turn
      );
    if (row) rows.push(row);
    write(
      message.role === 'assistant' ? message : {},
      after,
      after.map((call) => String(call.text || '')),
      index >= turn
    );
  });
  return rows;
}
// The last touches a provider's own dialect needs, on the finished OpenAI body.
function functionToolsFinishMessages(messages, route) {
  var openRouter = /openrouter\.ai/i.test(String(route.apiUrl || '')),
    deepSeek = /deepseek/i.test(String(route.apiUrl || '') + ' ' + String(route.model || ''));
  if (providerProtocolIsNative(route.protocol)) return messages;
  return messages.map(function (message) {
    if (!Array.isArray(message.tool_calls)) return message;
    var row = Object.assign({}, message),
      signed = row.tool_calls.filter((call) => call.signature);
    row.tool_calls = row.tool_calls.map(function (call) {
      return { id: call.id, type: call.type, function: call.function };
    });
    if (openRouter && signed.length)
      row.reasoning_details = signed.map(function (call, index) {
        return { index: index, id: call.id, type: 'reasoning.encrypted', data: call.signature };
      });
    // DeepSeek refuses a call that says nothing of its thinking.
    if (deepSeek) {
      row.reasoning_content = String(row.reasoning || '');
      delete row.reasoning;
    }
    return row;
  });
}

// ---- the records on the page ----
function functionToolValueHtml(value) {
  var text = String(value == null ? '' : value);
  try {
    var parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') text = JSON.stringify(parsed, null, 2);
  } catch {
    // Not JSON: it is shown as it is.
  }
  return '<pre class="tool-call-value">' + esc(text) + '</pre>';
}
function functionToolCallHtml(item) {
  var name = String(item.displayName || item.name || ''),
    result = String(item.result == null ? '' : item.result),
    parameters = String(item.parameters || '');
  return (
    '<details class="think-block tool-call"' +
    (item.error ? ' data-error="true"' : '') +
    '><summary><span class="think-head"><svg class="ui-icon think-icon" aria-hidden="true"><use href="#i-' +
    (item.error ? 'alert' : 'sliders') +
    '" xlink:href="#i-' +
    (item.error ? 'alert' : 'sliders') +
    '"></use></svg><span class="think-title">' +
    (item.error ? '工具没有完成：' : '用了工具：') +
    esc(name) +
    '</span></span><span class="think-preview">' +
    esc(reasoningPreviewLine(result.replace(/^Error:\s*/, ''))) +
    '</span></summary><div class="think-body">' +
    (parameters && !/^\{\s*\}$/.test(parameters)
      ? '<div class="tool-call-label">参数</div>' + functionToolValueHtml(parameters)
      : '') +
    '<div class="tool-call-label">结果</div>' +
    (result ? functionToolValueHtml(result) : '<div>没有返回内容</div>') +
    '</div></details>'
  );
}
function functionToolCallsHtml(calls) {
  return (Array.isArray(calls) ? calls : [])
    .flatMap(function (call) {
      return Array.isArray(call.tool_invocations) ? call.tool_invocations : [];
    })
    .map(functionToolCallHtml)
    .join('');
}

// ---- what scripts see of them ----
// A message's records under SillyTavern's extra.swipe_tool_calls, read-only like its images (74): the text before a call
// is part of the message's own text here, so it is not repeated.
function functionToolExtraView(message, swipe, extra) {
  var calls =
    swipe === messageActiveSwipeIndex(message)
      ? message.toolCalls
      : Array.isArray(message.swipeToolCalls)
        ? message.swipeToolCalls[swipe]
        : null;
  if (Array.isArray(calls) && calls.length)
    extra.swipe_tool_calls = calls.map(function (call) {
      return { text: '', tool_invocations: copyJsonData(call.tool_invocations), api: call.api, model: call.model };
    });
  return extra;
}
