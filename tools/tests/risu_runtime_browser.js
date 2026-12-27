'use strict';
const assert = require('assert');
const path = require('path');
const { createAssetServer, listenOnBrowserSafePort, loadPlaywright } = require('./source');
const { archive, risum, image } = require('../fixtures/charx_fixture');
const { waitForAppReady } = require('./helpers/app-ready');
const { stageImportCard } = require('./helpers/app-session');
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
  const payload = {spec:'chara_card_v3',spec_version:'3.0',data:{name:'核心测试',description:'身份={{char}};状态={{getvar::score}};{{#when::keep::route::tis::2}}BRANCH_TWO{{:else}}BRANCH_OTHER{{/}}',first_mes:'你好 {{user}}。{{#when::keep::route::tis::2}}BRANCH_TWO{{:else}}BRANCH_OTHER{{/}}',extensions:{risuai:{defaultVariables:'score=7',vits:{}},regex_scripts:[{findRegex:'BRANCH_TWO',replaceString:'ST_SHOULD_NOT_RUN',placement:[1,2],disabled:false}]}}};
  const repairedCBS = " | {{upper::don't}} / {{char}} | {{#when::1}}a{{// note}}b{{/}} | PICK={{pick}} | CHOICE={{pick::A::B}}";
  payload.data.description += repairedCBS;
  payload.data.first_mes += repairedCBS;
  const moduleData = { name: '独立核心', regex: [{type:'editdisplay',in:'LIFECYCLE_PANEL',out:'{{#when::{{chat_index}}::is::{{lastmessageid}}}}<style>.lifecycle-panel{border-top:7px solid rgb(1,2,3)}</style><div class="lifecycle-panel" data-branch="active">活动面板</div>{{:else}}<div class="lifecycle-panel" data-branch="static">静态历史</div>{{/}}'}], trigger: [{type:'manual',comment:'reload-lifecycle',conditions:[],effect:[{type:'v2UpdateGUI'}]}], assets:[['module-image','asset/source.png','png'],['missing','asset/absent.png','png']], unknown: { exact: 13 } };
  await stageImportCard(page, {name:'核心.charx',mimeType:'application/octet-stream',buffer:archive({'card.json':JSON.stringify(payload),'module.risum':risum(moduleData,[image])},{prefix:'JPEG preview'})});
  const dependencyPreview = await page.evaluate(() => {
    const pendingText = document.getElementById('import-preview').textContent;
    const card = {
      importMeta: { container: 'charx' },
      extensions: { risuai: { vits: { voice: '__asset:1' } } },
    };
    const report = risuDependencyReport(card);
    const voice = report.items.find(item => item.id === 'risu-voice');
    return { pendingText, voice };
  });
  assert(!dependencyPreview.pendingText.includes('语音：不支持'), '空 vits 导出默认值不得误报语音依赖');
  assert(dependencyPreview.voice && dependencyPreview.voice.group === 'preserved', '含实际 VITS 资源的卡必须报告语音不支持');
  await page.evaluate(() => setPendingImportMode(0, 'direct'));
  await page.locator('#import-preview button.primary').click();
  await page.waitForFunction(() => D.characters.some(char => char.name === '核心测试'));
  const initial = await page.evaluate(async () => {
    const char = D.characters.find(char => char.name === '核心测试');
    D.currentCharId = char.id;
    const session = getActiveSession(char.id);
    session.risu = {scriptstate:{'$score':'9'},globalVariables:{toggle_route:'2'}};
    session.stscriptVars = {score:'ST_VALUE'};
    session.greetingChosen = true;
    session.creatorNotesSeen = true;
    appendOpeningGreeting(char,session,char.first_mes,0);
    ensureProviderSettings(D.settings);
    Object.assign(activeProviderForSettings(D.settings),{apiUrl:location.origin+'/risu-test/v1',apiKey:'synthetic-local',model:'synthetic-model',reasoningEffort:'off'});
    Object.assign(D.settings,{useMemory:false,embeddingEnabled:false,styleAuditEnabled:false,maxContextTokens:0});
    await saveData(['characters','sessions','meta'],{urgent:true});
    const asset = char.media_assets.find(asset=>asset.name==='module-image');
    if (!asset.mediaKey || !(await YeyuRepository.loadMediaValue(asset.mediaKey)).startsWith('data:image/png;base64,')) throw new Error('module asset bytes did not persist');
    if (char.media_assets.find(asset=>asset.name==='missing').status!=='unavailable') throw new Error('missing module payload became a fake image');
    switchAppPage('chat'); updateChatUI(); renderChat();
    const before = JSON.stringify(session);
    const display = await risuRenderCBSInWorker('{{getvar::score}}/{{#when::keep::route::tis::2}}yes{{:else}}no{{/}}',char,session);
    const after = JSON.stringify(session);
    const state = createRisuMacroState(char,session,{commit:true});
    await risuRenderCBSInWorker('{{addvar::score::1}}',char,session,{state,runVar:true});
    await finalizeRisuMacroState(state);
    return {display,readOnly:before===after,isolated:session.stscriptVars.score==='ST_VALUE',written:session.risu.scriptstate.$score,report:analyzeCardDependencies(char).ecosystem};
  });
  assert.deepStrictEqual(initial,{display:'9/yes',readOnly:true,isolated:true,written:'10',report:'risu'});
  const stableEntry = await page.evaluate(async () => {
    const char=getChar(), session=getActiveSession(char.id);
    const text='{{pick}}/{{pick::A::B}}/{{random::A::B}}';
    {
      const snapshot=risuSnapshotCBS(char,session,createRisuMacroState(char,session),{});
      const first=(await YeyuRisuRegexRuntime.evaluateCBS(text,Object.assign({},snapshot,{randomValues:[0]}))).text;
      const second=(await YeyuRisuRegexRuntime.evaluateCBS(text,Object.assign({},snapshot,{randomValues:[0.99]}))).text;
      await prepareRisuDisplayTexts(char,session,session.msgs);
      renderChat();
      const bodyA=document.querySelector('#chat').textContent;
      renderChat();
      const bodyB=document.querySelector('#chat').textContent;
      const core=YeyuRisuCBS.evaluate('{{pick}}',{characterId:char.id,chatId:session.id,messageCount:0});
      const state=createRisuMacroState(char,session);
      state.messages=[]; // Prompt history windows must not replace the real chat count.
      const promptA=await replaceCharacterMacros('{{pick}}',char,'用户',state);
      const promptB=await replaceCharacterMacros('{{pick}}',char,'用户',createRisuMacroState(char,session));
      return {first,second,core,promptA,promptB,bodyA,bodyB};
    }
  });
  assert.equal(stableEntry.first.split('/').slice(0,2).join('/'),stableEntry.second.split('/').slice(0,2).join('/'),'pick ignores random source');
  assert(stableEntry.first.endsWith('/A')&&stableEntry.second.endsWith('/B'),'random remains random');
  assert.equal(stableEntry.first.split('/')[0],stableEntry.core,'opening is not an official chat message');
  assert.equal(stableEntry.promptA,stableEntry.core);
  assert.equal(stableEntry.promptB,stableEntry.core);
  assert.equal(stableEntry.bodyA,stableEntry.bodyB,'redraw is stable');
  assert(stableEntry.bodyA.includes("DON'T / 核心测试")&&stableEntry.bodyA.includes('a{{// note}}b')&&stableEntry.bodyA.includes('PICK='+stableEntry.core),'opening uses repaired CBS');
  const requests = [];
  let requestPick;
  await page.route('**/risu-test/**', async route => {
    requests.push(route.request().postDataJSON());
    requestPick=await page.evaluate(async()=>{
      const char=getChar(),session=getActiveSession(char.id);
      return {value:YeyuRisuCBS.evaluate('{{pick}}',{characterId:char.id,chatId:session.id,messageCount:1}),actual:await risuRenderCBSInWorker('{{pick}}',char,session)};
    });
    await route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({choices:[{delta:{content:'回复 {{getvar::score}} {{#when::keep::route::tis::2}}BRANCH_TWO{{:else}}BRANCH_OTHER{{/}}'+repairedCBS},finish_reason:null}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
  });
  await page.locator('#send_textarea').fill('继续测试');
  await page.locator('#send_but').click();
  await page.waitForFunction(() => _generationState === 'idle' && getMsgs(getChar().id).some(message=>message.role==='assistant'&&!message.opening));
  assert(requests.length > 0,'send entry reached provider');
  const outbound = requests[0].messages.map(message=>message.content).join('\n');
  assert(outbound.includes('状态=10') && outbound.includes('BRANCH_TWO') && !outbound.includes('BRANCH_OTHER') && !outbound.includes('ST_SHOULD_NOT_RUN'), 'request uses only Risu values and selected branch');
  assert.equal(requestPick.actual,requestPick.value,'request sees one user message');
  assert(outbound.includes("DON'T / 核心测试")&&outbound.includes('a{{// note}}b')&&outbound.includes('PICK='+requestPick.value),'actual outbound contains repaired CBS');
  const snapshot = await page.evaluate(async () => {
    const char=getChar(),session=getActiveSession(char.id);
    await prepareRisuDisplayTexts(char,session,session.msgs);
    renderChat();
    await saveData(['sessions','meta'],{urgent:true});
    const state=createRisuMacroState(char,session);state.messages=[];
    return {state:JSON.stringify(session.risu),module:JSON.stringify(char.extensions.yeyu.risuModule),body:document.querySelector('#chat').textContent,raw:getMsgs(char.id).at(-1).content,pick:await risuRenderCBSInWorker('{{pick}}',char,session),promptPick:await replaceCharacterMacros('{{pick}}',char,'用户',state),core:YeyuRisuCBS.evaluate('{{pick}}',{characterId:char.id,chatId:session.id,messageCount:2})};
  });
  assert(snapshot.body.includes('回复 10 BRANCH_TWO'),'reply uses CBS display');
  assert.equal(snapshot.pick,snapshot.core,'completed reply advances official count');
  assert.equal(snapshot.promptPick,snapshot.core,'trimmed Prompt history keeps real session count');
  assert(snapshot.body.includes('PICK='+snapshot.pick)&&snapshot.body.includes("DON'T / 核心测试")&&snapshot.body.includes('a{{// note}}b'),'reply uses repaired CBS');
  assert(snapshot.raw.includes('{{getvar::score}}'),'display preserves stored message');
  await page.reload();
  await waitForAppReady(page);
  await page.evaluate(() => {switchAppPage('chat');updateChatUI();renderChat();});
  await page.waitForFunction(pick => document.querySelector('#chat').textContent.includes('PICK='+pick),snapshot.pick);
  const restored = await page.evaluate(async () => {
    const char=getChar(),session=getActiveSession(char.id);
    return {state:JSON.stringify(session.risu),module:JSON.stringify(char.extensions.yeyu.risuModule),pick:await risuRenderCBSInWorker('{{pick}}',char,session),promptPick:await replaceCharacterMacros('{{pick}}',char,'用户',createRisuMacroState(char,session)),body:document.querySelector('#chat').textContent};
  });
  assert.equal(restored.state,snapshot.state);assert.equal(restored.module,snapshot.module);
  assert.equal(restored.pick,snapshot.pick);assert.equal(restored.promptPick,snapshot.promptPick);
  assert(restored.body.includes('PICK='+snapshot.pick)&&restored.body.includes('a{{// note}}b'),'reloaded display stays stable');
  const lifecycle = await page.evaluate(() => {
    const char=getChar(),session=getActiveSession(char.id);
    adoptClearedSession(session, clearedSessionDraft(session, 'fresh'), createMutationJournal());
    return {clear:!Object.prototype.hasOwnProperty.call(session,'risu')};
  });
  assert.deepStrictEqual(lifecycle,{clear:true});
  const displayLifecycle = await page.evaluate(async () => {
    const char=getChar(),session=createBlankSession('显示生命周期','risu-display-lifecycle');
    session.greetingChosen=true;session.creatorNotesSeen=true;
    session.msgs=[
      {role:'assistant',content:'OPENING',opening:true,openingIndex:0,seq:1,time:Date.now()},
      {role:'user',content:'one',seq:2,time:Date.now()},
      {role:'assistant',content:'two',seq:3,time:Date.now()},
      {role:'user',content:'three',seq:4,time:Date.now()},
      {role:'assistant',content:'four',seq:5,time:Date.now()},
      {role:'user',content:'five',seq:6,time:Date.now()},
      {role:'assistant',content:'LIFECYCLE_PANEL',seq:7,time:Date.now()}
    ];
    session.nextMessageSeq=8;
    D.chats[char.id]={sessions:[session],activeSid:session.id};
    renderChat();
    await saveData(['sessions','meta'],{urgent:true});
    return {
      opening:await risuRenderCBSInWorker('{{chat_index}}/{{lastmessageid}}',char,session,{message:session.msgs[0]}),
      latest:await risuRenderCBSInWorker('{{chat_index}}/{{lastmessageid}}',char,session,{message:session.msgs[6]})
    };
  });
  assert.deepStrictEqual(displayLifecycle,{opening:'-1/5',latest:'5/5'},'opening and official chat indices diverged');
  await page.waitForFunction(() => {
    const frame=document.querySelector('.msg[mesid="6"] .risu-display-frame'),doc=frame&&frame.contentDocument;
    const panel=doc&&doc.querySelector('.lifecycle-panel[data-branch="active"]');
    return panel&&getComputedStyle(panel).borderTopWidth==='7px';
  });
  const appendedLifecycle = await page.evaluate(async () => {
    const char=getChar(),session=getActiveSession(char.id),message={role:'user',content:'seven',seq:allocateMessageSeq(session),time:Date.now()};
    session.msgs.push(message);renderChat();await saveData(['sessions','meta'],{urgent:true});
    return risuRenderCBSInWorker('{{chat_index}}/{{lastmessageid}}',char,session,{message});
  });
  assert.equal(appendedLifecycle,'6/6','seven official messages must end at index 6');
  await page.waitForFunction(() => {
    const frame=document.querySelector('.msg[mesid="6"] .risu-display-frame'),doc=frame&&frame.contentDocument;
    const panel=doc&&doc.querySelector('.lifecycle-panel[data-branch="active"]');
    return panel&&getComputedStyle(panel).borderTopWidth==='7px';
  });
  // A GUI reload drops cached displays only once its transaction is saved: one that fails after asking, or whose
  // save fails, leaves every cached display, and so the chat, as it was.
  const unsavedReloads = await page.evaluate(async () => {
    const char=getChar(),session=getActiveSession(char.id),message=session.msgs[6],triggers=risuCardSources(char).triggers;
    const failing={type:'manual',comment:'reload-then-fail',conditions:[],effect:[{type:'v2UpdateGUI'},{type:'v2NoSuchEffect'}]};
    // The card's triggers key every display, so the failing one is in place only while it runs.
    const cache=_risuDisplayCache,cached=cache.get(message);
    triggers.push(failing);
    let failed;
    try{failed=await runRisuManualTrigger('reload-then-fail');}finally{triggers.splice(triggers.indexOf(failing),1);}
    const afterFailure=_risuDisplayCache===cache;
    const save=saveData;
    saveData=async()=>{throw new Error('SAVE_FAIL');};
    let unsaved;
    try{unsaved=await runRisuManualTrigger('reload-lifecycle');}finally{saveData=save;}
    renderChat();
    return {failed,afterFailure,unsaved,afterSaveFailure:_risuDisplayCache===cache&&_risuDisplayCache.get(message)===cached,cached:!!cached};
  });
  assert.deepStrictEqual(unsavedReloads,{failed:false,afterFailure:true,unsaved:false,afterSaveFailure:true,cached:true},'事务失败或保存失败时不清显示缓存');
  await page.waitForFunction(() => {
    const frame=document.querySelector('.msg[mesid="6"] .risu-display-frame'),doc=frame&&frame.contentDocument;
    const panel=doc&&doc.querySelector('.lifecycle-panel[data-branch="active"]');
    return panel&&getComputedStyle(panel).borderTopWidth==='7px';
  });
  assert.equal(await page.evaluate(() => runRisuManualTrigger('reload-lifecycle')),true,'Risu GUI reload trigger did not run');
  await page.waitForFunction(() => {
    const frame=document.querySelector('.msg[mesid="6"] .risu-display-frame'),doc=frame&&frame.contentDocument;
    const panel=doc&&doc.querySelector('.lifecycle-panel[data-branch="static"]');
    return panel&&getComputedStyle(panel).borderTopWidth!=='7px';
  });
  await page.evaluate(() => {
    const session=getActiveSession(getChar().id);
    session.msgs.push({role:'assistant',content:'LIFECYCLE_PANEL',seq:allocateMessageSeq(session),time:Date.now()});
    renderChat();
  });
  await page.waitForFunction(() => {
    const frame=document.querySelector('.msg[mesid="8"] .risu-display-frame'),doc=frame&&frame.contentDocument;
    const panel=doc&&doc.querySelector('.lifecycle-panel[data-branch="active"]');
    return panel&&getComputedStyle(panel).borderTopWidth==='7px';
  });
  await page.evaluate(async () => {
    const session=getActiveSession(getChar().id);
    session.msgs.push({role:'user',content:'after reload candidate',seq:allocateMessageSeq(session),time:Date.now()});
    renderChat();await saveData(['sessions','meta'],{urgent:true});
  });
  await page.waitForFunction(() => {
    const frame=document.querySelector('.msg[mesid="8"] .risu-display-frame'),doc=frame&&frame.contentDocument;
    const panel=doc&&doc.querySelector('.lifecycle-panel[data-branch="active"]');
    return panel&&getComputedStyle(panel).borderTopWidth==='7px';
  });
  await page.reload();
  await waitForAppReady(page);
  await page.evaluate(() => {switchAppPage('chat');updateChatUI();renderChat();});
  await page.waitForFunction(() => {
    const frame=document.querySelector('.msg[mesid="8"] .risu-display-frame'),doc=frame&&frame.contentDocument;
    const panel=doc&&doc.querySelector('.lifecycle-panel[data-branch="static"]');
    return panel&&getComputedStyle(panel).borderTopWidth!=='7px';
  });
  // An output trigger's reload waits for the reply's own save: a failed reply save keeps every cached display.
  const unsavedOutputReload = await page.evaluate(async () => {
    const char=getChar(),session=getActiveSession(char.id),triggers=risuCardSources(char).triggers,before=session.msgs.length;
    const output={type:'output',comment:'reload-on-output',conditions:[],effect:[{type:'v2UpdateGUI'}]};
    const cache=_risuDisplayCache,save=saveData,render=renderChat;
    let renders=0;
    triggers.push(output);
    saveData=async()=>{throw new Error('SAVE_FAIL');};
    renderChat=function(){renders++;return render.apply(this,arguments);};
    let error=null;
    try{
      setGenerationState('streaming');
      await commitGeneratedResponse({charId:char.id,sessionId:session.id,mode:'new'},'输出触发器回复',{finishReason:'stop',deferMemorySummary:true});
    }catch(caught){error=caught.message;}finally{saveData=save;renderChat=render;triggers.splice(triggers.indexOf(output),1);setGenerationState('idle');}
    renderChat();
    return {error:/SAVE_FAIL/.test(String(error)),rolledBack:session.msgs.length===before,kept:_risuDisplayCache===cache,renders};
  });
  assert.deepStrictEqual(unsavedOutputReload,{error:true,rolledBack:true,kept:true,renders:0},'回复保存失败时输出触发器的刷新不清显示缓存也不重绘');
  // What cards write in loops, branches and functions, as RisuAI's own engine renders it
  // (tools/probes/risu_cbs_reference.js compares the two at large).
  const rendered=await page.evaluate(cases=>cases.map(([template])=>{
    const variables={};
    const text=YeyuRisuCBS.evaluate(template,{runVar:true,getChatVar:name=>variables[name],setChatVar:(name,value)=>{variables[name]=value;},
      character:{firstMessage:'欢迎{{user}}。'},firstMessageIndex:-1,userName:'旅人',messages:[{role:'user',data:'你好'}]});
    return [template,text,variables];
  }),[
    ['{{#each ["甲","乙"] as x}}{{slot::x}}{{br}}{{/each}}完'],
    ['{{#each ["甲","乙"] as x}}\n  - {{slot::x}}\n{{/each}}完'],
    ['{{#each [] as x}}{{slot::x}}{{/each}}完'],
    ['{{#when::1}}{{setvar::走::甲}}{{:else}}{{setvar::走::乙}}{{setvar::多余::1}}{{/when}}{{getvar::走}}'],
    ['{{#when::1}} 甲 {{/when}}完'],
    ['{{#when::keep::1}}\n甲\n  {{:else}}\n乙\n{{/when}}完'],
    ['{{#func 标签}}[{{arg::1}}]{{/func}}{{#each {{range::[30]}} as i}}{{call::标签::{{slot::i}}}}{{/each}}'],
    ['{{#func 倒数}}{{#when::{{arg::1}}::>::0}}{{arg::1}} {{call::倒数::{{calc::{{arg::1}}-1}}}}{{/when}}{{/func}}{{call::倒数::30}}'],
    ['{{#func 无底}}{{call::无底}}{{/func}}前{{call::无底}}后'],
    ['{{date::YYYY-MM-DD::1700000000000}}'],
    ['{{history}}'],
    ['{{history::role}}'],
  ]);
  const count=(from,to,mark)=>Array.from({length:Math.abs(to-from)+1},(_,i)=>mark(from+(to<from?-i:i))).join('');
  assert.deepStrictEqual(rendered.map(row=>row.slice(1)),[
    ['甲\n乙\n完',{}],
    ['- 甲- 乙完',{}],
    ['完',{}],
    ['甲',{走:'甲'}],
    [' 甲 完',{}],
    ['\n甲完',{}],
    [count(0,29,i=>'['+i+']'),{}],
    [count(30,1,i=>i+' '),{}],
    ['ERROR: Call stack limit reached',{}],
    [await page.evaluate(()=>new Date(1700000000000).toLocaleDateString('sv-SE')),{}],
    ['["{\\"role\\":\\"char\\",\\"data\\":\\"欢迎旅人。\\"}","{\\"role\\":\\"user\\",\\"data\\":\\"你好\\"}"]',{}],
    ['["user: 你好"]',{}],
  ]);
  const engine=await page.evaluate(()=>{
    const run=(template,extra)=>{
      const variables={n:'1'},trace=[],errors=[];
      const text=YeyuRisuCBS.evaluate(template,Object.assign({runVar:true,getChatVar:name=>variables[name],
        setChatVar:(name,value)=>{variables[name]=value;},outputTrace:trace,onError:error=>errors.push(error.code),
        character:{firstMessage:'默认'},firstMessageIndex:-1,messages:[]},extra));
      return {text,variables,trace,errors};
    };
    const deep=(depth,body)=>depth?'{{#when::1}}'+deep(depth-1,body)+'{{/when}}':body;
    const runaway=[
      '{{#func f}}{{? {{call::f}}}}{{? {{call::f}}}}{{/func}}前{{call::f}}',
      '{{#func f}}'+deep(8,'{{call::f}}{{call::f}}')+'{{/func}}{{#when::1}}前{{/when}}{{call::f}}',
    ].map(template=>{
      const result=run(template);
      return [result.text,result.errors,result.trace.map(row=>row.text),YeyuRisuCBS.visibleSpans(template,{messages:[]})];
    });
    const returned=run('{{#func f}}{{setvar::n::9}}{{/func}}{{call::f::{{return::好}}}}');
    const opening=run('{{history}}{{call::g}}',{character:{firstMessage:'{{addvar::n::1}}{{#func g}}漏{{/func}}开场'}});
    const loop='{{#each [1,0] as i}}{{#when::{{slot::i}}}}甲{{:else}}乙{{/when}}{{/each}}';
    const edited='头{{#each [1] as x}}\n    甲乙丙\n      丁{{slot::x}}\n{{/each}}尾',original=run(edited);
    return {
      runaway,returned:[returned.text,returned.variables.n],opening:[opening.text,opening.variables.n],
      spans:YeyuRisuCBS.visibleSpans(loop,{messages:[]}).map(span=>loop.slice(span.start,span.end)),
      edits:[text=>text.replace('乙','改'),text=>text.replace('丁','戊丁'),text=>text.replace('丙\n','')].map(change=>{
        const after=change(original.text);
        const template=window.YeyuRisuHistory.retainTemplate(original.text,after,original.trace);
        return [run(template).text===after,template.includes('{{slot::x}}')];
      }),
    };
  });
  const stopped='ERROR: Call stack limit reached';
  assert.deepStrictEqual(engine.runaway,[[stopped,['CALL_DEPTH'],[stopped],[]],[stopped,['CALL_DEPTH'],[stopped],[]]],
    '函数停不下来时整段换成官方错误，不留下半截来源记录，也不重试另一支');
  assert.deepStrictEqual(engine.returned,['好','1'],'参数里 {{return}} 之后外层函数不再执行');
  assert.deepStrictEqual(engine.opening,['["{\\"role\\":\\"char\\",\\"data\\":\\"开场\\"}"]{{call::g}}','1'],
    '{{history}} 不重放开场白写过的变量，也不带出它定义的函数');
  assert.deepStrictEqual(engine.spans,['甲','乙'],'循环里两支都显示过，两支都算可见');
  assert.deepStrictEqual(engine.edits,[[true,true],[true,true],[true,true]],'改动带缩进的循环内容后仍能还原模板');
  // What a message is stored as keeps the macros it was sent with, also where one gave another.
  assert.deepStrictEqual(await page.evaluate(async()=>{
    const send=async(data,scripts=[])=>{
      const result=await YeyuRisuRegexRuntime.run({data,scripts:scripts.map(row=>({type:'editinput',...row})),mode:'editinput',context:{chatIndex:-1},
        cbsContext:{trackHistory:true,runVar:true,messages:[],chatVariables:{outer:'{{getvar::inner}}',inner:'Alice',part:'{{getvar::',n:'1'}}});
      return [result.data,result.template,result.effects.map(row=>row.value)];
    };
    return [
      await send('X={{getvar::outer}} Y={{getvar::inner}}'),
      await send('X={{getvar::outer}} hey',[{in:'hey',out:'你好 {{getvar::outer}}'}]),
      await send('甲{{#when::1}}乙{{getvar::outer}}丙{{/when}}丁',[{in:'乙',out:'改'}]),
      await send('甲{{getvar::part}}inner}}丁'),
      await send('{{addvar::n::1}}X={{getvar::outer}} {{getvar::n}}'),
      await send('{{getvar::outer}}'),
      await send('{{#when::1}}\nAlice {{getvar::outer}}\n{{/when}}',[{in:'^Alice',out:'Z'}]),
      await send('{{#when::1}}{{getvar::part}}inner}} {{getvar::inner}}{{/when}}',[{in:'^Alice',out:'Z'}]),
      await send('{{setvar::n::5}}{{getvar::inner}}{{setvar::n::6}}'),
    ];
  }),[
    ['X=Alice Y=Alice','X={{getvar::outer}} Y={{getvar::inner}}',[]],
    ['X=Alice 你好 Alice','X={{getvar::outer}} 你好 Alice',[]],
    ['甲改Alice丙丁','甲{{#when::1}}改{{getvar::outer}}丙{{/when}}丁',[]],
    ['甲Alice丁','甲{{getvar::part}}inner}}丁',[]],
    ['X=Alice 2','{{addvar::n::1}}X={{getvar::outer}} {{getvar::n}}',['2']],
    ['Alice','{{getvar::outer}}',[]],
    ['Z Alice','Z Alice',[]],
    ['Z Alice','Z Alice',[]],
    ['Alice','{{setvar::n::5}}{{getvar::inner}}{{setvar::n::6}}',['5','6']],
  ],'存盘的消息要么保留原来的宏，要么就是显示的样子，不能改错位置');
  const greeting=await page.evaluate(async()=>{
    const char={id:'risu-greeting-index',name:'Greeting',first_mes:'默认',alternate_greetings:['','第三个'],extensions:{risuai:{}}};
    const reply={role:'assistant',content:'{{firstmsgindex}} {{lastcharmessage}}',seq:2};
    const session={id:'greeting-session',msgs:[{role:'assistant',opening:true,openingIndex:1,content:'第三个',seq:1},reply]};
    return risuRenderCBSInWorker('{{firstmsgindex}} {{lastcharmessage}}',char,session,{message:reply,role:'assistant'});
  });
  assert.strictEqual(greeting,'1 第三个','普通消息读到的是这段对话实际选用的开场白');
  assert.deepStrictEqual(errors,[]);
  const filePage=await browser.newPage();
  await filePage.goto(require('url').pathToFileURL(path.resolve(__dirname,'../../app/src/main/assets/index.html')).href);
  await filePage.waitForFunction(()=>typeof YeyuRisuModule==='object');
  const localModule=await filePage.evaluate(async bytes=>{
    const decoded=await YeyuRisuModule.decodeRisum(new Uint8Array(bytes));
    const bare=YeyuRisuModule.analyzeModule(decoded.module).counts;
    const shell=YeyuRisuModule.analyzeModule(decoded).counts;
    const nullAsset=YeyuRisuModule.analyzeModule({...decoded,assets:[null,...decoded.assets]}).counts;
    const formatField=YeyuRisuModule.analyzeModule({...decoded.module,format:'risum'}).counts;
    return {name:decoded.module.name,counts:[bare.assets,bare.decodedAssets,shell.decodedAssets,nullAsset.decodedAssets,formatField.assets]};
  },[...risum(moduleData,[image])]);
  assert.equal(localModule.name,moduleData.name,'classic script mapping decodes at an actual file URL');
  assert.deepStrictEqual(localModule.counts,[2,0,1,1,2],'a bare module, even one with a format field, has no decoded assets and a null asset entry is skipped');
  await filePage.close();
  console.log(JSON.stringify({importClick:true,sendClick:true,cbsRequest:true,cbsDisplay:true,quotesAndComments:true,pickRedrawPromptReload:true,randomIndependent:true,rawPreserved:true,variableIsolation:true,officialOpeningIndex:true,displayAppendCache:true,displayReloadReparse:true,reload:true,fileUrlDecode:true,provider:'local synthetic SSE',viewport:'450x974'}));
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));});
