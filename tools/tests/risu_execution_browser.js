'use strict';
const assert = require('assert');
const path = require('path');
const { createAssetServer, listenOnBrowserSafePort, loadPlaywright } = require('./source');
const { waitForAppReady } = require('./helpers/app-ready');
const { importCardFile } = require('./helpers/app-session');
let browser, server;
(async () => {
  server = createAssetServer(path.resolve(__dirname, '../../app/src/main/assets'));
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  const page = await browser.newPage({ viewport: { width: 450, height: 974 } });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  await waitForAppReady(page);
  const card = {spec:'chara_card_v3',spec_version:'3.0',data:{name:'Risu 执行夹具',description:'count={{getvar::count}}',first_mes:'OPEN',extensions:{risuai:{defaultVariables:'count=0',customScripts:[
    {type:'editinput',in:'INPUT',out:'INPUT_SAVED'},
    {type:'editprocess',in:'INPUT_SAVED',out:'INPUT_REQUEST'},
    {type:'editoutput',in:'RAW_REPLY',out:'OUTPUT_SAVED'},
    {type:'editdisplay',in:'OUTPUT_SAVED',out:'DISPLAY_ONLY'},
  ],triggerscript:[
    {type:'start',comment:'start',conditions:[],effect:[{type:'setvar',var:'count',operator:'+=',value:'1'},{type:'systemprompt',location:'start',value:'RISU_START'},{type:'systemprompt',location:'historyend',value:'RISU_HISTORY_END'},{type:'systemprompt',location:'promptend',value:'RISU_PROMPT_END'}]},
    {type:'output',comment:'output',conditions:[],effect:[{type:'setvar',var:'count',operator:'+=',value:'10'}]},
    {type:'manual',comment:'increment',conditions:[],effect:[{type:'setvar',var:'count',operator:'+=',value:'100'}]},
  ]},regex_scripts:[{findRegex:'INPUT|RAW_REPLY|OUTPUT_SAVED',replaceString:'ST_LEAK',placement:[1,2],disabled:false}]}}};
  await importCardFile(page, {name:'Risu execution.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(card))}, {viaButton:true});
  await page.evaluate(async () => {
    const char=D.characters[0];D.currentCharId=char.id;
    const session=getActiveSession(char.id);session.greetingChosen=true;session.creatorNotesSeen=true;
    session.stscriptVars={count:'ST_UNCHANGED'};
    ensureProviderSettings(D.settings);
    Object.assign(activeProviderForSettings(D.settings),{apiUrl:location.origin+'/risu-execution/v1',apiKey:'synthetic-local',model:'synthetic-model',reasoningEffort:'off'});
    Object.assign(D.settings,{useMemory:false,embeddingEnabled:false,styleAuditEnabled:false,maxContextTokens:0});
    await saveData(['sessions','meta'],{urgent:true});switchAppPage('chat');updateChatUI();renderChat();
  });
  const requests=[];
  let modelReply='RAW_REPLY {{addvar::count::2}}';
  await page.route('**/risu-execution/**', async route => {
    const body=route.request().postDataJSON();
    requests.push(body);
    if(body.messages.at(-1).content==='SIMPLE_FAIL')return route.fulfill({status:500,contentType:'application/json',body:'{"error":{"message":"SIMPLE_DOWN"}}'});
    if(body.stream===false)return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({choices:[{message:{role:'assistant',content:'MODEL_OK'},finish_reason:'stop'}]})});
    await route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({choices:[{delta:{content:modelReply},finish_reason:null}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
  });
  const previewIsolation = await page.evaluate(async () => {
    const char = getChar(), session = getActiveSession(char.id);
    const before = JSON.stringify([char, session, getActivePersona(char.id)]);
    const target = bindGenerationTargetOwnership({charId: char.id, sessionId: session.id, mode: 'new'}, session);
    const options = {preview: true, random: () => 0.25, previewNotes: []};
    try {
      await risuPrepareStart(char, session, target, undefined, options);
      const count = options.previewState.session.risu.scriptstate.$count;
      await risuWithExecution(char, session, options, async context => {
        context.setVar('previewOnly', 'yes');
        context.setCharacterDescription('PREVIEW_DESCRIPTION');
        context.setPersonaDescription('PREVIEW_PERSONA');
        context.setAuthorNote('PREVIEW_NOTE');
        context.setLorebooks([{comment: 'PREVIEW_GLOBAL', content: 'GLOBAL', alwaysActive: true}]);
        context.lore.setLocalLorebooks([{comment: 'PREVIEW_LOCAL', content: 'LOCAL', alwaysActive: true}]);
        await context.alert('must not show');
        const marker = await context.runLLM('must not send');
        const network = await risuLuaRpc(context, {method: 'request', args: ['https://example.invalid'],
          scope: {roleId: char.id, sessionId: session.id}});
        context.setVar('previewMarker', marker);
        context.setVar('previewNetwork', network);
      });
      const stages = await risuWithExecution(char, session, options, async context => ({
        note: context.getAuthorNote(), persona: context.getPersonaDescription(),
        globalLore: context.getLorebooks()[0].comment, localLore: context.lore.getLocalLorebooks()[0].comment,
      }));
      const view = options.previewState;
      return {stages, unchanged: before === JSON.stringify([char, session, getActivePersona(char.id)]), count,
        vars: view.session.risu.scriptstate, description: view.character.description, notes: options.previewNotes};
    } finally {risuReleasePromptPreview(options);}
  });
  assert(previewIsolation.unchanged, 'Risu 预览不能写聊天、变量、角色或人格');
  assert.equal(previewIsolation.count, '1', 'start 写入应仅供后续预览阶段读取');
  assert.equal(previewIsolation.vars.$previewOnly, 'yes');
  assert.equal(previewIsolation.description, 'PREVIEW_DESCRIPTION');
  assert.deepStrictEqual(previewIsolation.stages, {note: 'PREVIEW_NOTE', persona: 'PREVIEW_PERSONA', globalLore: 'PREVIEW_GLOBAL', localLore: 'PREVIEW_LOCAL'});
  assert(previewIsolation.vars.$previewMarker.includes('预览未执行'));
  assert(previewIsolation.vars.$previewNetwork.includes('预览未执行'));
  assert.equal(previewIsolation.notes.length, 3);
  assert.equal(requests.length, 0, 'Risu 预览模型与联网宿主不得发送请求');
  const randomRound = await page.evaluate(async () => {
    const sourceChar = getChar();
    const char = {id: 'risu-preview-random', name: '随机预览夹具', first_mes: '', personality: '', scenario: '',
      description: 'DESC {{random::A::B::C}}/{{roll::1d1000000000}}/{{getvar::count}}',
      extensions: {risuai: {defaultVariables: 'count=0', customScripts: [
        {type: 'editprocess', in: 'PREPROCESS', out: 'REGEX {{randint::1::1000000000}}'},
      ], triggerscript: [
        {type: 'start', conditions: [], effect: [
          {type: 'setvar', var: 'count', operator: '+=', value: '1'},
          {type: 'systemprompt', location: 'start', value: 'START {{random::A::B}}/{{roll::1000000000}}'},
        ]},
        {type: 'manual', effect: [{type: 'triggerlua', code:
          "listenEdit('editRequest', function(id, rows) rows[#rows+1]={role='system',content='REQUEST '..cbs('{{getvar::count}}')} return rows end)"}]},
      ]}, yeyu: {risuLorebookState: Array.from({length: 6}, (_, index) => ({
        key: '', secondkey: '', insertorder: 100 + index, comment: 'probability-' + index, mode: 'normal',
        alwaysActive: true, selective: false,
        content: '@@probability 50\nLORE_' + index + '={{roll::1000000000}}',
      }))}}};
    const session = createBlankSession('随机预览', 'risu-preview-random-session');
    // History CBS renders once per request from its template, in the preview as in the send.
    session.msgs = [{role: 'user', seq: 1, content: 'HISTORY {{roll::1000000000}}'}, {role: 'assistant', seq: 2, content: 'HISTORY_REPLY'},
      {role: 'user', seq: 3, content: 'PREPROCESS'}];
    session.nextMessageSeq = 4; session.greetingChosen = true;
    session.memoryStore.migratedFromVersion = 4; session.memoryStore.vectorIndex = {legacy: true};
    D.characters.push(char); D.chats[char.id] = {sessions: [session], activeSid: session.id};
    const before = JSON.stringify([char, session]);
    const target = () => bindGenerationTargetOwnership({charId: char.id, sessionId: session.id, mode: 'new'}, session);
    try {
      const preview = await assembleGenerationPrompt(char, session, session.msgs, target(), {preview: true});
      const noWrites = before === JSON.stringify([char, session]);
      const savedFetch = window.fetch; let actual; const generation = target();
      window.fetch = async (url, init) => {
        if (!String(url).includes('/risu-execution/')) return savedFetch(url, init);
        actual = JSON.parse(init.body);
        return new Response(JSON.stringify({choices: [{message: {content: 'ROUND_REPLY'}, finish_reason: 'stop'}]}),
          {headers: {'content-type': 'application/json'}});
      };
      setGenerationState('preparing');
      try {await doAPICall({target: generation});}
      finally {window.fetch = savedFetch; finishGeneration(generation);}
      const canonical = messages => messages.map(row => [row.role, row.content, row.name || null]);
      return {equal: JSON.stringify(canonical(preview.messages)) === JSON.stringify(canonical(actual.messages)), noWrites,
        preview: preview.messages, actual: actual.messages, count: session.risu.scriptstate.$count,
        luaOwners: _risuLuaSessions.has(session)};
    } finally {
      releaseRisuExecutionSession(session);
      D.characters = D.characters.filter(row => row !== char); delete D.chats[char.id];
      D.currentCharId = sourceChar.id;
    }
  });
  assert(randomRound.noWrites, '预览 start/预处理/request 不得写源聊天和变量');
  assert(randomRound.equal, 'Risu CBS、概率世界书和正则预览与实发必须逐字一致：' + JSON.stringify({preview: randomRound.preview.filter(row => /DESC |LORE_|REGEX |START |REQUEST |HISTORY /.test(row.content)), actual: randomRound.actual.filter(row => /DESC |LORE_|REGEX |START |REQUEST |HISTORY /.test(row.content))}));
  assert.equal(randomRound.count, '1');
  assert(randomRound.actual.some(row => row.content.includes('REGEX ')));
  assert(randomRound.actual.some(row => row.content.includes('REQUEST 1')));
  assert(randomRound.actual.some(row => row.content.includes('START ')));
  assert(randomRound.actual.some(row => /^HISTORY \d+$/.test(row.content)), '历史 CBS 应在请求中渲染');
  // The greeting picker evaluates every candidate as a preview: like upstream, only the greeting the chat then shows
  // writes its display variables, into the conversation it opens.
  await page.evaluate(() => {
    const char = {id: 'risu-greeting-preview', name: '开场预览夹具', first_mes: 'GREETA', alternate_greetings: ['GREETB'],
      extensions: {risuai: {customScripts: [{type: 'editdisplay', in: 'GREET', out: 'SHOWN'}], triggerscript: [
        {type: 'manual', comment: 'display lua', conditions: [], effect: [{type: 'triggerlua', code:
          "listenEdit('editDisplay', function(id, text, meta) setChatVar(id, 'shown', text) return text .. ' LUA' end)"}]},
      ]}}};
    const session = createBlankSession('原对话', 'risu-greeting-preview-old');
    session.greetingChosen = true; session.creatorNotesSeen = true;
    session.risu = {scriptstate: {$kept: 'OLD'}};
    window.__greetingFixture = {source: getChar(), saves: 0, save: saveData};
    D.characters.push(char); D.chats[char.id] = {sessions: [session], activeSid: session.id}; D.currentCharId = char.id;
    updateChatUI(); renderChat();
    appInput = async () => '新对话';
    saveData = function () { window.__greetingFixture.saves++; return window.__greetingFixture.save.apply(this, arguments); };
    window.__greetingFixture.before = JSON.stringify(D.chats[char.id]);
    window.__greetingFixture.flow = addSession();
  });
  await page.waitForFunction(() => document.getElementById('greeting-list').textContent.includes('SHOWNB LUA'));
  const pickerOpen = await page.evaluate(() => ({
    unchanged: JSON.stringify(D.chats['risu-greeting-preview']) === window.__greetingFixture.before,
    saves: window.__greetingFixture.saves,
    preview: document.getElementById('greeting-list').textContent.includes('SHOWNA LUA'),
  }));
  assert.deepStrictEqual(pickerOpen, {unchanged: true, saves: 0, preview: true}, '开场白选择器预览不得写入或保存任何对话');
  await page.evaluate(() => selectGreetingChoice(1));
  await page.locator('#greeting-modal .modal-ft button.primary').click();
  await page.evaluate(() => window.__greetingFixture.flow);
  await page.waitForFunction(() => document.querySelector('#chat').textContent.includes('SHOWNB LUA'));
  await page.waitForFunction(() => getActiveSession('risu-greeting-preview').risu?.scriptstate?.$shown === 'GREETB');
  const greetingShown = await page.evaluate(async () => {
    const box = D.chats['risu-greeting-preview'], [old, opened] = box.sessions;
    const stored = (await YeyuRepository.readAll()).data.chats['risu-greeting-preview'].sessions;
    const result = {old: old.risu, opened: opened.risu.scriptstate, storedOld: stored[0].risu, storedOpened: stored[1].risu.scriptstate};
    saveData = window.__greetingFixture.save;
    releaseRisuExecutionSession(opened);
    D.characters = D.characters.filter(row => row.id !== 'risu-greeting-preview'); delete D.chats['risu-greeting-preview'];
    D.currentCharId = window.__greetingFixture.source.id;
    await saveData(['sessions', 'characters', 'meta'], {urgent: true});
    updateChatUI(); renderChat();
    return result;
  });
  assert.deepStrictEqual(greetingShown, {old: {scriptstate: {$kept: 'OLD'}}, opened: {$shown: 'GREETB'},
    storedOld: {scriptstate: {$kept: 'OLD'}}, storedOpened: {$shown: 'GREETB'}}, '选定的开场白正式显示时写入照常落盘，原对话不变');
  await page.locator('#send_textarea').fill('INPUT');
  await page.locator('#send_but').click();
  await page.waitForFunction(() => _generationState === 'idle' && getMsgs(getChar().id).some(message=>message.role==='assistant'));
  await page.waitForFunction(() => document.querySelector('#chat').textContent.includes('DISPLAY_ONLY'));
  const outbound=requests[0].messages.map(message=>message.content).join('\n');
  assert(outbound.includes('INPUT_REQUEST')&&!outbound.includes('ST_LEAK'));
  const requestRows=requests[0].messages.map(message=>message.content), inputAt=requestRows.indexOf('INPUT_REQUEST');
  assert.equal(requestRows[inputAt-1],'RISU_START\n\n');assert.equal(requestRows[inputAt+1],'RISU_HISTORY_END\n\n');assert.equal(requestRows.at(-1),'RISU_PROMPT_END\n\n');
  const snap=await page.evaluate(async()=>{
    const char=getChar(),session=getActiveSession(char.id),state=JSON.stringify(session.risu);
    renderChat();renderChat();
    await saveData('sessions',{urgent:true});
    return {vars:session.risu.scriptstate,raw:session.msgs.map(row=>row.content),effective:session.msgs.map(risuMessageText),st:session.stscriptVars.count,state};
  });
  assert.equal(snap.vars.$count,'13');
  assert.deepStrictEqual(snap.raw,['INPUT','RAW_REPLY {{addvar::count::2}}']);
  assert.deepStrictEqual(snap.effective,['INPUT_SAVED','OUTPUT_SAVED ']);
  assert.equal(snap.st,'ST_UNCHANGED');
  await page.reload();await waitForAppReady(page);
  const restored=await page.evaluate(()=>{switchAppPage('chat');updateChatUI();renderChat();return JSON.stringify(getActiveSession(getChar().id).risu);});
  assert.equal(restored,snap.state,'display/reload never reruns variable writes');
  assert.equal(await page.evaluate(()=>runRisuManualTrigger('increment')),true);
  assert.equal(await page.evaluate(()=>getActiveSession(getChar().id).risu.scriptstate.$count),'113');
  // A start stop effect must stop the actual send path before any provider request.
  await page.evaluate(()=>{risuCardSources(getChar()).triggers.unshift({type:'start',comment:'stop',conditions:[],effect:[{type:'stop'}]});});
  const before=requests.length;
  await page.locator('#send_textarea').fill('STOP');await page.locator('#send_but').click();
  await page.waitForFunction(()=>_generationState==='idle');
  assert.equal(requests.length,before);
  await page.evaluate(()=>{
    const triggers=risuCardSources(getChar()).triggers;triggers.shift();
    triggers[0].effect.push({type:'v2SetAuthorNote',value:'RISU_AUTHOR_NOTE'}, {type:'v2SetReplaceGlobalNote',value:'RISU_POST_NOTE'});
    triggers.push({type:'manual',comment:'lua',conditions:[],effect:[{type:'triggerlua',code:`
      function onInput(id) setChatVar(id, 'luaInput', '1') end
      function onStart(id) setChatVar(id, 'luaCBS', cbs('{{upper::lua}}')); setChatVar(id, 'luaNote', getAuthorsNote(id)) end
      function onOutput(id) setState(id, 'luaState', {ready=true}) end
      function manualLua(id) setChatVar(id, 'luaManual', tostring(getChatLength(id))) end
      function constructor(id) setChatVar(id, 'luaConstructor', 'called') end
      listenEdit('editInput', function(id, text, meta) return text .. ' LUA_INPUT' end)
      listenEdit('editRequest', function(id, rows, meta) for _,row in ipairs(rows) do if row.role == 'user' then row.content = row.content .. ' LUA_REQUEST' end end return rows end)
      listenEdit('editOutput', function(id, text, meta) return text .. ' LUA_OUTPUT' end)
      listenEdit('editDisplay', function(id, text, meta) setChatVar(id, 'luaDisplay', '1') return text .. ' LUA_DISPLAY' end)
    `}]});
  });
  await page.locator('#send_textarea').fill('LUA_SEND');await page.locator('#send_but').click();
  await page.waitForFunction(()=>_generationState==='idle'&&getActiveSession(getChar().id).risu.scriptstate.$luaCBS==='LUA');
  await page.waitForFunction(()=>document.querySelector('#chat').textContent.includes('LUA_OUTPUT LUA_DISPLAY'));
  const luaResult=await page.evaluate(async()=>{
    await runRisuManualTrigger('manualLua');
    await runRisuManualTrigger('constructor');
    const session=getActiveSession(getChar().id);
    return {vars:session.risu.scriptstate,effective:risuMessageText(session.msgs.at(-1)),count:risuOfficialMessages(session).length};
  });
  assert.equal(luaResult.vars.$luaInput,'1');assert.equal(luaResult.vars.$luaDisplay,'1');
  assert.equal(luaResult.vars.$luaNote,'RISU_AUTHOR_NOTE');
  assert.equal(JSON.parse(luaResult.vars.$__luaState).ready,true);
  assert.equal(luaResult.vars.$luaManual,String(luaResult.count));
  assert.equal(luaResult.vars.$luaConstructor,'called','a manual trigger named constructor runs its own Lua function');
  assert(luaResult.effective.includes('LUA_OUTPUT'));
  assert(requests.at(-1).messages.some(row=>String(row.content).includes('LUA_SEND LUA_INPUT_REQUEST LUA_REQUEST')),'Lua edit hooks precede each mode’s regex pass');
  assert(requests.at(-1).messages.some(row=>String(row.content).includes('RISU_AUTHOR_NOTE')));
  assert(requests.at(-1).messages.some(row=>String(row.content).includes('RISU_POST_NOTE')));
  await page.evaluate(()=>risuCardSources(getChar()).triggers.push({type:'manual',comment:'choose',conditions:[],effect:[{type:'v2GetAlertSelect',value:'first|second',display:'选择',outputVar:'selected'}]}));
  page.once('dialog', dialog=>dialog.accept('1'));
  assert.equal(await page.evaluate(()=>runRisuManualTrigger('choose')),true);
  assert.equal(await page.evaluate(()=>getActiveSession(getChar().id).risu.scriptstate.$selected),'1','固定 Risu 的选择弹窗返回选项序号');
  await page.evaluate(()=>risuCardSources(getChar()).triggers.push(
    {type:'manual',comment:'commandNested',conditions:[],effect:[{type:'setvar',var:'commandNested',operator:'=',value:'{{getvar::commandValue}}'}]},
    {type:'manual',comment:'commands',conditions:[],effect:[{type:'v2Command',value:'/setvar key=commandValue 2 | /addvar key=commandValue 3 | /sendas COMMAND_ROW | /trigger commandNested | /setinput COMMAND_INPUT'}]}
  ));
  assert.equal(await page.evaluate(()=>runRisuManualTrigger('commands')),true);
  const commandResult=await page.evaluate(async()=>{
    const session=getActiveSession(getChar().id), stored=(await YeyuRepository.readAll()).data.chats[getChar().id].sessions.find(row=>row.id===session.id);
    return {value:session.risu.scriptstate.$commandValue,nested:session.risu.scriptstate.$commandNested,last:session.msgs.at(-1).content,stored:stored.msgs.at(-1).content,input:$('send_textarea').value};
  });
  assert.deepStrictEqual(commandResult,{value:'5',nested:'5',last:'COMMAND_ROW',stored:'COMMAND_ROW',input:'COMMAND_INPUT'});
  await page.evaluate(()=>{risuCardSources(getChar()).card.lowLevelAccess=true;risuCardSources(getChar()).triggers.push({type:'output',comment:'one resend',conditions:[{type:'var',var:'resend',operator:'null',value:''}],effect:[{type:'setvar',var:'resend',operator:'=',value:'1'},{type:'sendAIprompt'}]});});
  const beforeResend=requests.length;
  await page.locator('#send_textarea').fill('RESEND_ONCE');await page.locator('#send_but').click();
  await page.waitForFunction(()=>_generationState==='idle'&&getActiveSession(getChar().id).risu.scriptstate.$resend==='1');
  assert.equal(requests.length,beforeResend+2,'sendAIprompt starts exactly one additional generation');
  // simpleLLM follows upstream: one raw user row, a {success,result} table, and failures returned instead of thrown.
  await page.evaluate(()=>risuCardSources(getChar()).triggers.push({type:'manual',comment:'simple llm',conditions:[],effect:[{type:'triggerlua',code:`
    askModel = async(function(id)
      local ok = simpleLLM(id, '<|im_start|>system\\nYou are {{char}}.<|im_end|>'):await()
      setChatVar(id, 'simpleOk', tostring(ok.success) .. ':' .. ok.result)
      local bad = simpleLLM(id, 'SIMPLE_FAIL'):await()
      setChatVar(id, 'simpleBad', tostring(bad.success) .. ':' .. string.sub(bad.result, 1, 6))
    end)
  `}]}));
  const beforeSimple=requests.length;
  assert.equal(await page.evaluate(()=>runRisuManualTrigger('askModel')),true);
  assert.deepStrictEqual(requests[beforeSimple].messages,[{role:'user',content:'<|im_start|>system\nYou are {{char}}.<|im_end|>'}]);
  const simpleVars=await page.evaluate(()=>getActiveSession(getChar().id).risu.scriptstate);
  assert.equal(simpleVars.$simpleOk,'true:MODEL_OK');
  assert.equal(simpleVars.$simpleBad,'false:Error:');
  // The auxiliary model: the chat model while nothing is set, then its own provider and samplers for every upstream use.
  await page.evaluate(()=>{
    risuCardSources(getChar()).triggers.push({type:'manual',comment:'aux',conditions:[],effect:[{type:'triggerlua',code:`
      askAux = async(function(id)
        setChatVar(id, 'auxText', axLLM(id, {{role='system',content='AUX_SYS'},{role='user',content='AUX_LUA'}}).result)
        setChatVar(id, 'auxMode', axLLM(id, {{role='user',content='AUX_MODE'}}, false, {mode='translate'}).result)
        setChatVar(id, 'auxBad', axLLM(id, {{role='user',content='AUX_BAD'}}, false, {mode='nope'}).result)
        setChatVar(id, 'auxFail', axLLM(id, {{role='user',content='SIMPLE_FAIL'}}).result)
        setChatVar(id, 'mainText', LLM(id, {{role='user',content='MAIN_LUA'}}).result)
      end)
    `}]},{type:'manual',comment:'auxTrigger',conditions:[],effect:[
      {type:'v2RunLLM',value:'AUX_TRIGGER',valueType:'value',model:'submodel',outputVar:'auxTrigger',indent:0},
      {type:'v2SetVar',var:'auxName',value:'{{axmodel}}',valueType:'value',operator:'=',indent:0},
    ]});
  });
  const askAux=async()=>{
    const from=requests.length;
    assert.equal(await page.evaluate(()=>runRisuManualTrigger('askAux')),true);
    assert.equal(await page.evaluate(()=>runRisuManualTrigger('auxTrigger')),true);
    const asked=requests.slice(from).map(body=>[body.messages.at(-1).content,body.model,body.temperature]);
    const vars=await page.evaluate(()=>getActiveSession(getChar().id).risu.scriptstate);
    assert.equal(vars.$auxBad,'Error: Invalid axLLM mode: nope');
    assert(vars.$auxFail.startsWith('Error: ')&&vars.$auxFail.length>7,vars.$auxFail);
    assert.deepStrictEqual([vars.$auxText,vars.$auxMode,vars.$mainText,vars.$auxTrigger],['MODEL_OK','MODEL_OK','MODEL_OK','MODEL_OK']);
    return {asked,name:vars.$auxName};
  };
  const calls=(aux,main)=>[['AUX_LUA',...aux],['AUX_MODE',...aux],['SIMPLE_FAIL',...aux],['MAIN_LUA',...main],['AUX_TRIGGER',...aux]];
  await page.evaluate(()=>{window.keptPreset=D.settings.chatCompletionPresetInUse;D.settings.chatCompletionPresetInUse={...activeCompletionPresetRaw(),temperature:0.6};});
  assert.deepStrictEqual(await askAux(),{asked:calls(['synthetic-model',0.6],['synthetic-model',0.6]),name:'synthetic-model'});
  await page.evaluate(()=>{
    D.settings.providers.push(normalizeProviderRecord({id:'aux',name:'Aux',apiUrl:location.origin+'/risu-execution/aux',apiKey:'aux-key',model:'aux-default'},9));
    activeModelPresetForSettings(D.settings).routes.risuAux={providerId:'aux',model:'aux-model'};
  });
  assert.deepStrictEqual(await askAux(),{asked:calls(['aux-model',0.6],['synthetic-model',0.6]),name:'aux-model'});
  assert(!(await page.evaluate(()=>JSON.stringify(risuDependencyReport(getChar())))).includes('axLLM'));
  // Stopping while the auxiliary model answers undoes the whole trigger.
  const auxHeld=page.waitForRequest(request=>request.url().includes('/hold/'));
  await page.route('**/risu-hold/hold/**',()=>{});
  await page.evaluate(()=>{
    D.settings.providers.at(-1).apiUrl=location.origin+'/risu-hold/hold';
    getActiveSession(getChar().id).risu.scriptstate.$auxText='BEFORE';
    window.auxRun=runRisuManualTrigger('askAux').catch(error=>error.name);
  });
  await auxHeld;
  await page.evaluate(()=>stopGeneration());
  await page.evaluate(()=>window.auxRun);
  assert.equal(await page.evaluate(()=>getActiveSession(getChar().id).risu.scriptstate.$auxText),'BEFORE');
  await page.evaluate(()=>{D.settings.providers.pop();delete activeModelPresetForSettings(D.settings).routes.risuAux;D.settings.chatCompletionPresetInUse=window.keptPreset;});
  // setFullChat with a copied getFullChat row keeps the original once and adds the copy as a new message.
  const beforeDuplicate=await page.evaluate(()=>{
    const session=getActiveSession(getChar().id),last=session.msgs.at(-1);
    last.swipes=[last.content,'SWIPE_KEPT'];last.swipeId=0;
    risuCardSources(getChar()).triggers.push({type:'manual',comment:'duplicate',conditions:[],effect:[{type:'triggerlua',code:"function duplicateLast(id) local c = getFullChat(id) c[#c+1] = c[#c] c[#c].data = 'EDITED' setFullChat(id, c) end"}]});
    return {count:session.msgs.length,seq:last.seq};
  });
  assert.equal(await page.evaluate(()=>runRisuManualTrigger('duplicateLast')),true);
  const duplicated=await page.evaluate(()=>{
    const msgs=getActiveSession(getChar().id).msgs,[copied,added]=msgs.slice(-2);
    return {count:msgs.length,distinct:copied!==added,seqs:[copied.seq,added.seq],uniqueSeqs:new Set(msgs.map(row=>row.seq)).size===msgs.length,swipes:copied.swipes,addedSwipes:added.swipes,text:[risuMessageText(copied),risuMessageText(added)]};
  });
  assert.equal(duplicated.count,beforeDuplicate.count+1);
  assert(duplicated.distinct&&duplicated.uniqueSeqs);
  assert.equal(duplicated.seqs[0],beforeDuplicate.seq);
  assert.equal(duplicated.swipes[1],'SWIPE_KEPT');
  assert.equal(duplicated.addedSwipes,undefined);
  assert.deepStrictEqual(duplicated.text,['EDITED','EDITED']);
  // A row a script rebuilds from chatId alone keeps the message it names; alertInput offers its default.
  await page.evaluate(()=>{
    const last=getActiveSession(getChar().id).msgs.at(-1);last.swipes=[last.content,'REBUILT_SWIPE'];last.swipeId=0;
    risuCardSources(getChar()).triggers.push({type:'manual',comment:'rebuild',conditions:[],effect:[{type:'triggerlua',code:`
      rebuild = async(function(id)
        addChat(id, 'char', 'ADDED')
        local rows = {}
        for i, row in ipairs(getFullChat(id)) do rows[i] = { role = row.role, data = row.data .. '!', chatId = row.chatId } end
        setFullChat(id, rows)
        setChatVar(id, 'sameId', tostring(getChat(id, 0).chatId == rows[1].chatId))
        setChatVar(id, 'typed', alertInput(id, 'ASK', 'DEFAULT_TEXT'):await())
      end)
    `}]});
  });
  const beforeRebuild=await page.evaluate(()=>getActiveSession(getChar().id).msgs.map(row=>row.seq));
  let offered='';
  page.once('dialog', dialog=>{offered=dialog.defaultValue();dialog.accept(offered);});
  assert.equal(await page.evaluate(()=>runRisuManualTrigger('rebuild')),true);
  const rebuilt=await page.evaluate(()=>{const session=getActiveSession(getChar().id),vars=session.risu.scriptstate;return {seqs:session.msgs.slice(0,-1).map(row=>row.seq),swipes:session.msgs.at(-2).swipes,texts:session.msgs.slice(-2).map(row=>risuMessageText(row).slice(-1)),sameId:vars.$sameId,typed:vars.$typed};});
  assert.deepStrictEqual(rebuilt.seqs,beforeRebuild,'chatId 必须认回原消息');
  assert.equal(rebuilt.swipes[1],'REBUILT_SWIPE');
  assert.deepStrictEqual([rebuilt.texts,rebuilt.sameId,rebuilt.typed,offered],[['!','!'],'true','DEFAULT_TEXT','DEFAULT_TEXT']);
  // Before the first reply, the last character message is the greeting this conversation opened with.
  assert.deepStrictEqual(await page.evaluate(async()=>{
    const char=getChar(),session=getActiveSession(char.id),kept=session.msgs,greetings=char.alternate_greetings;
    char.alternate_greetings=['ALT_ZERO','ALT_ONE'];
    session.msgs=[Object.assign({},kept[0],{role:'assistant',opening:true,openingIndex:2,content:'ALT_ONE',swipes:[char.first_mes,'ALT_ZERO','ALT_ONE'],swipeId:2})];
    risuCardSources(char).triggers.push({type:'manual',comment:'greet',conditions:[],effect:[{type:'triggerlua',code:"function greet(id) setChatVar(id, 'greet', getCharacterLastMessage(id) .. '|' .. getCharacterFirstMessage(id, 0) .. '|' .. getCharacterFirstMessage(id, 9)) end"}]});
    await runRisuManualTrigger('greet');
    const value=session.risu.scriptstate.$greet;
    session.msgs=kept;char.alternate_greetings=greetings;
    return value;
  }),'ALT_ONE|ALT_ZERO|');
  assert.deepStrictEqual(await page.evaluate(()=>['<Thoughts>a</Thoughts>正文<Thoughts>b</Thoughts>尾','<Thoughts>a<Thoughts>b</Thoughts>c</Thoughts>尾','前<Thoughts>a<Thoughts>b</Thoughts>尾','前<Thoughts>未闭合'].map(risuStripThoughts)),['正文尾','尾','前尾','前<Thoughts>未闭合']);
  // A script that changes nothing must not evaluate the macros again.
  assert.equal(await page.evaluate(()=>YeyuRisuRegex.run('A',[{type:'editdisplay',in:'zzz',out:'x'},{type:'editdisplay',in:'A',out:'B'}],'editdisplay',{render:text=>text+'+'}).data),'B++');
  // As upstream: a macro that gives another is followed up, whichever way a script brought it in, and never endlessly.
  assert.deepStrictEqual(await page.evaluate(()=>{
    const once=text=>text.includes('{{outer}}')?text.replaceAll('{{outer}}','{{marker}}'):text.replaceAll('{{marker}}','PARSED');
    const run=(text,rows,extra)=>YeyuRisuRegex.run(text,rows.map(row=>({type:'editdisplay',...row})),'editdisplay',{render:once,...extra}).data;
    let count=0;
    return [
      run('foo bar',[{in:'foo',out:'{{outer}}'}]),run('{{outer}} bar',[]),
      run('foo bar',[{in:'foo',out:'@@move_top {{marker}} $&'},{in:'bar',out:'{{marker}} $&',flag:'g<move_bottom>',ableFlag:true}]),
      run('foo',[{in:'zzz',out:'@@repeat_back end'}],{chatIndex:1,previousSameRole:'zzz'}),run('foo',[{in:'\\{\\{outer\\}\\}',out:'@@repeat_back end'}],{chatIndex:1,previousSameRole:'{{outer}}'}),
      YeyuRisuRegex.run('foo',[{type:'editdisplay',in:'foo',out:'{{loop}}'}],'editdisplay',{render:text=>text.includes('{{loop}}')?'{{loop}}-'+ ++count:text}).data,
    ];
  }),['PARSED bar','PARSED bar','PARSED foo\n \nPARSED bar','foozzz','fooPARSED','{{loop}}-5']);
  await page.evaluate(()=>{
    const char=getChar(),session=getActiveSession(char.id),card=risuCardSources(char).card;
    session.msgs=[];session.risu.scriptstate.$historyCount='0';session.risu.scriptstate.$historyValue='BEFORE';char.nickname='BEFORE';
    card.triggerscript=[{type:'manual',comment:'history lua',conditions:[],effect:[{type:'triggerlua',code:"function tweakHistory(id) setChat(id, 0, getChatData(id, 0) .. ' LUA_HISTORY') end"}]}];card.customScripts=[{type:'editinput',in:'^',out:'PREFIX '},{type:'editinput',in:'literal',out:'SCRIPT'},{type:'editoutput',in:'^BASE ',out:''}];
  });
  modelReply='BASE {{addvar::historyCount::100}}{{char}}';
  const historyRaw='{{addvar::historyCount::1}}Name={{char}} value={{getvar::historyValue}} literal';
  await page.locator('#send_textarea').fill(historyRaw);await page.locator('#send_but').click();
  await page.waitForFunction(()=>_generationState==='idle'&&getActiveSession(getChar().id).risu.scriptstate.$historyCount==='101');
  assert.equal(await page.evaluate(()=>runRisuManualTrigger('tweakHistory')),true);
  await page.evaluate(()=>{const char=getChar(),session=getActiveSession(char.id);char.nickname='AFTER';session.risu.scriptstate.$historyValue='AFTER';renderChat();});
  await page.waitForFunction(()=>document.querySelector('#chat').textContent.includes('PREFIX Name=AFTER value=AFTER SCRIPT'));
  modelReply=' TAIL {{addvar::historyCount::10}}{{getvar::historyCount}}';
  await page.evaluate(()=>continueGeneration());
  await page.waitForFunction(()=>_generationState==='idle');
  const continuedHistory=await page.evaluate(()=>{
    const session=getActiveSession(getChar().id),message=session.msgs.find(row=>row.role==='assistant');
    return{count:session.risu.scriptstate.$historyCount,raw:message.content,template:risuMessageTemplate(message)};
  });
  assert.equal(continuedHistory.count,'111');
  assert.equal(continuedHistory.raw,'BASE {{addvar::historyCount::100}}{{char}} TAIL {{addvar::historyCount::10}}{{getvar::historyCount}}');
  assert(!continuedHistory.template.includes('BASE '));assert(continuedHistory.template.includes('{{char}}'));
  modelReply='FOLLOWUP';
  await page.locator('#send_textarea').fill('HISTORY_NEXT');await page.locator('#send_but').click();
  await page.waitForFunction(()=>_generationState==='idle');
  assert(requests.at(-1).messages.some(row=>String(row.content).includes('PREFIX Name=AFTER value=AFTER SCRIPT')));
  const historyState=await page.evaluate(async()=>{
    const session=getActiveSession(getChar().id);await saveData(undefined,{urgent:true});
    return {count:session.risu.scriptstate.$historyCount,raw:session.msgs[0].content,template:risuMessageTemplate(session.msgs[0])};
  });
  assert.equal(historyState.count,'111');assert.equal(historyState.raw,historyRaw);assert(historyState.template.includes('{{char}}'));assert(historyState.template.endsWith('SCRIPT LUA_HISTORY'));
  await page.reload();await waitForAppReady(page);
  await page.evaluate(()=>{switchAppPage('chat');updateChatUI();renderChat();});
  await page.waitForFunction(()=>document.querySelector('#chat').textContent.includes('PREFIX Name=AFTER value=AFTER SCRIPT'));
  assert.equal(await page.evaluate(()=>getActiveSession(getChar().id).risu.scriptstate.$historyCount),'111');
  // A card whose scripts fail in every stage still sends and keeps the reply: each failure takes back only its own
  // script's writes. A status block becoming a page of HTML is a rewrite too long to align, and the session's other
  // fields may change meanwhile.
  const restoreCard=await page.evaluateHandle(()=>{
    const char=getChar(),session=getActiveSession(char.id),card=risuCardSources(char).card,kept=[card.triggerscript,card.customScripts];
    session.msgs=[];session.risu.scriptstate={$hp:'100'};
    const set=(key,value)=>({type:'setvar',var:key,operator:'=',value}),broken={type:'v2NoSuchEffect'};
    card.triggerscript=[
      {type:'manual',comment:'broken lua',conditions:[],effect:[{type:'triggerlua',code:`
        function onInput(id) setChatVar(id, 'luaBad', '1') error('INPUT_BROKEN') end
        function onOutput(id)
          setState(id, 'bag', {}) local bag = getState(id, 'bag') table.insert(bag, 'sword') setState(id, 'bag', bag)
          setChatVar(id, 'unset', tostring(getState(id, 'missing') == nil))
        end
        listenEdit('editRequest', function(id, rows) return rows[999].content end)
        listenEdit('editOutput', function(id, text) return nil .. text end)
      `}]},
      {type:'start',comment:'broken start',conditions:[],effect:[set('startBad','1'),broken]},
      {type:'output',comment:'before',conditions:[],effect:[set('kept','1')]},
      {type:'output',comment:'broken output',conditions:[],effect:[set('kept','2'),{type:'v2SetAuthorNote',value:'BAD_NOTE'},{type:'v2Impersonate',role:'user',value:'BAD_ROW'},{type:'v2DeclareLocalVar',var:'seen',value:'BAD_LOCAL',valueType:'value',indent:0},broken]},
      {type:'output',comment:'after',conditions:[],effect:[set('seen','{{getvar::kept}}')]},
    ];
    card.customScripts=[
      {type:'editoutput',in:'\\[HIT:(\\d+)\\]',out:'{{settempvar::left::{{? {{getvar::hp}} - $1}}}}{{setvar::hp::{{tempvar::left}}}}'},
      {type:'editoutput',in:'<Status>[\\s\\S]*</Status>',out:'<div>'+Array.from({length:400},(_,row)=>'<p class="r'+row+'">'+(row*7919)+'</p>').join('')+'PANEL_END</div>'},
    ];
    const commit=risuCommitOutput;
    risuCommitOutput=function(){risuCommitOutput=commit;const result=commit.apply(this,arguments);session.name='RENAMED_MEANWHILE';return result;};
    return kept;
  });
  modelReply='{{char}} strikes [HIT:30]\n<Status>'+Array.from({length:60},(_,row)=>'角色'+row+'|位置:客厅|心情:平静').join('\n')+'</Status>{{getvar::hp}}';
  await page.locator('#send_textarea').fill('BROKEN_CARD');await page.locator('#send_but').click();
  await page.waitForFunction(()=>_generationState==='idle'&&getActiveSession(getChar().id).msgs.length===2);
  const survived=await page.evaluate(()=>{
    const session=getActiveSession(getChar().id),template=risuMessageTemplate(session.msgs[1]);
    return {vars:session.risu.scriptstate,badNote:session.risu.authorNote==='BAD_NOTE',name:session.name,user:session.msgs[0].content,
      dynamic:template.startsWith('{{char}}')&&template.endsWith('PANEL_END</div>\n{{getvar::hp}}')};
  });
  assert.deepStrictEqual(survived,{vars:{$hp:'70',$kept:'1',$seen:'1',$__bag:'["sword"]',$unset:'true'},badNote:false,name:'RENAMED_MEANWHILE',user:'BROKEN_CARD',dynamic:true},
    '卡片脚本出错只撤销它自己的写入，回复与并发改动照常保留');
  await page.evaluate(kept=>{const card=risuCardSources(getChar()).card;[card.triggerscript,card.customScripts]=kept;},restoreCard);
  await page.evaluate(()=>{
    risuCardSources(getChar()).triggers.push({type:'manual',comment:'cancel loop',conditions:[],effect:[{type:'triggerlua',code:"function onInput(id) setChatVar(id, 'cancelledWrite', 'bad') while true do end end"}]});
  });
  const beforeCancel=requests.length;
  await page.locator('#send_textarea').fill('CANCEL_INPUT');await page.locator('#send_but').click();
  await page.waitForFunction(()=>_generationState==='preparing'&&_risuExecutions.size>0);
  await page.waitForFunction(()=>Date.now()-_generationActiveSince>=generationStopTapGuardMs());
  await page.locator('#send_but').click();
  await page.waitForFunction(()=>_generationState==='idle',null,{timeout:2000});
  assert.equal(requests.length,beforeCancel);
  assert.equal(await page.evaluate(()=>getActiveSession(getChar().id).risu.scriptstate.$cancelledWrite),undefined);
  assert.equal(await page.evaluate(()=>getMsgs(getChar().id).some(row=>row.content==='CANCEL_INPUT')),false);
  assert.deepStrictEqual(errors,[]);
  console.log(JSON.stringify({importClick:true,sendClick:true,fourScriptStages:true,previewDryRunIsolation:true,previewSeededCbsOutboundIdentity:true,startOutputManual:true,systemPromptPositions:true,sendAIprompt:true,luaAllHooks:true,luaCBS:true,luaDisplayVariables:true,luaStopButton:true,rawPreserved:true,reload:true,variablesOnce:true,dynamicHistory:true,continuationWritesOnce:true,historyLuaEdits:true,stIsolation:true,stopBeforeProvider:true,provider:'local synthetic SSE',viewport:'450x974'}));
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));});
