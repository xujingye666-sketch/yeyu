/* global __char, __session -- Browser fixtures assigned on window/globalThis in this file. */
'use strict';
const assert=require('assert'),fs=require('fs'),http=require('http'),path=require('path');
const {loadPlaywright,listenOnBrowserSafePort}=require('./source');
const {waitForAppReady}=require('./helpers/app-ready');
const assets=require('./source').testAssetsRoot();
let probeHits=0;

function serve(req,res){
  const relative=decodeURIComponent(String(req.url||'/').split('?')[0]).replace(/^\/+/, '');
  if(relative==='mvu-probe.js'){probeHits++;res.writeHead(200,{'content-type':'application/javascript','cache-control':'no-store'});res.end('self.__mvuNetworkEscaped=true; export default true;');return;}
  if(relative==='favicon.ico'){res.writeHead(204);res.end();return;}
  const file=path.join(assets,relative);if(!file.startsWith(assets)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}
  const ext=path.extname(file),type=ext==='.js'?'application/javascript; charset=utf-8':ext==='.html'?'text/html; charset=utf-8':'application/octet-stream';res.writeHead(200,{'content-type':type,'cache-control':'no-store'});res.end(fs.readFileSync(file));
}

(async()=>{
  const server=http.createServer(serve),port=await listenOnBrowserSafePort(server),browser=await loadPlaywright().chromium.launch(),page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
  page.on('pageerror',error=>errors.push(String(error&&error.stack||error)));
  try{
    await page.goto(`http://127.0.0.1:${port}/index.html`,{waitUntil:'load'});
    await waitForAppReady(page);
    const result=await page.evaluate(async()=>{
      D=defaults();
      let contextRefreshes=0;
      const originalRefresh=refreshCardScriptLibraryContext;
      refreshCardScriptLibraryContext=function(...args){contextRefreshes++;return originalRefresh(...args);};
      function useSession(session){
        const active=Object.assign(createBlankSession(session.id,session.id),session);
        const box=D.chats[__char.id]||(D.chats[__char.id]={sessions:[]});
        box.sessions.push(active);box.activeSid=active.id;
        window.__session=active;
        return active;
      }
      function useEntries(entries){
        D.worldBook.categories=[{id:'mvu-init',name:'MVU initial state',boundCharIds:['synthetic'],entries:entries.map((entry,index)=>normalizeWBEntry(Object.assign({id:'init-'+index},entry)))}];
      }
      const url='https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js';
      const legalIdentifiers="const a='a',b='b',c='c';return foo({x: a, y: b, z2: c});",legalBooleans='return cfg({a: 1, strict: true, b: 2});';
      const erasedIdentifiers=mvuEraseSupportedTypescript(legalIdentifiers),erasedBooleans=mvuEraseSupportedTypescript(legalBooleans);
      const legalIdentifiersValue=Function('foo',erasedIdentifiers)(value=>value),legalBooleansValue=Function('cfg',erasedBooleans)(value=>value);
      const typedSource='const clamp=(lo: number, hi: number)=>Math.min(hi,Math.max(lo,5));const value=({answer:clamp(0,10)} as Record<string, unknown>);return value;',typedErased=mvuEraseSupportedTypescript(typedSource),typedValue=Function(typedErased)();
      const protectedSource='import type { Shape } from "./types.js";\nconst label="hello as Record)";/* keep as Record) */const pattern=/hello as Record\\)/;const normalize=(value: unknown)=>value as Record<string, unknown>;return {label,comment:true,regex:pattern.test(label),value:normalize({ok:true})};',protectedErased=mvuEraseSupportedTypescript(protectedSource),protectedValue=Function(protectedErased)();
      const schema=`import { registerMvuSchema } from '${url}';\nconst label='import'; /* import another module */ const pattern=/import/; const note=\`import text\`;\nexport const Schema = z.object({score:z.coerce.number().transform(v=>_.clamp(v,0,10)).prefault(1),name:z.string().prefault('old'),items:z.array(z.string()).prefault([]),nested:z.record(z.string(),z.number()).prefault({}),'$hidden':z.number().prefault(9),_locked:z.number().prefault(4)});\n$(()=>registerMvuSchema(Schema));`;
      useEntries([{comment:'[initvar]',enabled:false,content:'stat_data:\n  score: "1"\n  name: old\n  items: [a, b]\n  nested:\n    a/b: 1\n  $hidden: 9\n  _locked: 4'}]);
      window.__char={id:'synthetic',extensions:{tavern_helper:{scripts:[{type:'folder',id:'folder',name:'Folder',scripts:[{type:'folder',id:'nested',name:'Nested',scripts:[{id:'schema',enabled:true,content:schema}]}]}]}}};
      D.characters=[__char];D.currentCharId=__char.id;
      setPreparedComponentMode(__char,'basic');
      if(mvuEnabled(__char))throw new Error('basic import must start disabled');
      useSession({id:'switch',msgs:[]});
      await toggleCardScripts(true);
      if(!mvuEnabled(__char)||!cardFrontendReady(__char))throw new Error('basic import must honor the current script switch');
      if(__char.regexEnabled!==false)throw new Error('script switch must preserve regex switch');
      for(const unsupported of ['import("./other.js");','import thing from "./other.js";','const dynamic=`value ${import("./other.js")}`;']){
        const script=__char.extensions.tavern_helper.scripts[0].scripts[0].scripts[0],before=script.content;
        script.content=before+'\n'+unsupported;
        try{mvuPrepareSchemaSource(__char);throw new Error('unsupported import accepted');}catch(error){if(!/依赖其他远程模块/.test(error.message))throw error;}finally{script.content=before;}
      }
      const nestedScript=__char.extensions.tavern_helper.scripts[0].scripts[0].scripts[0],fakeImport=`\nimport { registerMvuSchema } from '${url}';\n`;
      nestedScript.content=schema+'\nconst quotedImport=`'+fakeImport+'`;\n/*'+fakeImport+'*/';
      const prepared=mvuPrepareSchemaSource(__char);
      if(!prepared.source.includes('`'+fakeImport+'`')||!prepared.source.includes('/*'+fakeImport+'*/'))throw new Error('quoted imports must remain unchanged');
      nestedScript.content=schema;
      if(mvuRemoteImportAddresses('const fake="import(\'https://cdn.jsdelivr.net/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js\')";').length)throw new Error('quoted imports must not claim MVU bundle ownership');
      const valid='<UpdateVariable><Analysis>ok</Analysis><JSONPatch>[{"op":"delta","path":"/score","value":2},{"op":"replace","path":"/name","value":"new"},{"op":"insert","path":"/items/1","value":"x"},{"op":"move","from":"/items/0","path":"/items/2"},{"op":"remove","path":"/nested/a~1b"}]</JSONPatch></UpdateVariable>';
      const protectedUpdate='<UpdateVariable><JSONPatch>[{"op":"replace","path":"/$hidden","value":0}]</JSONPatch></UpdateVariable>';
      useSession({id:'s1',msgs:[{role:'assistant',seq:1,content:valid},{role:'assistant',seq:2,content:protectedUpdate}]});
      const first=await rebuildMvuSession(__char,__session,__session.msgs),state=first.status.state,raw=__session.msgs[0].content,hiddenMacro=replaceMvuVariableMacros('{{format_message_variable::stat_data}}',__char,{session:__session}),pathMacro=replaceMvuVariableMacros('{{format_message_variable::stat_data.name}}',__char,{session:__session});
      // Thinking is no update, whatever it quotes, and loosely written patches still count.
      const patch=value=>'<JSONPatch>[{"op":"delta","path":"/score","value":'+value+'}]</JSONPatch>',wrap=body=>'<UpdateVariable>'+body+'</UpdateVariable>',
        blocks=text=>mvuUpdateBlocks(text).map(block=>block.error?'error':block.operations.map(row=>row.value).join());
      const scanned={
        draft:blocks('<think>'+wrap(patch(-5))+'</think>正文'+wrap(patch(-1))),
        nested:blocks('<thinking>a<think>'+patch(2)+'</think>'+patch(3)+'</thinking>'+patch(4)),
        quoted:blocks('<thinking>先写 `</thinking>` 再写'+patch(2)+'</thinking>'+patch(3)),
        mixed:blocks('<thinking>想</think>'+wrap(patch(1))),
        misclosed:blocks('<think>草稿</analysis>'+patch(1)),
        singleQuoted:blocks("<JSONPatch>[{'op':'replace','path':'/name','value':'a</JSONPatch>b'}]</JSONPatch>"),
        restarted:blocks('<JSONPatch>[ '+patch(6)),
        unclosed:blocks('<think>没写完'+wrap('<Analysis>x</Analysis>'+patch(1))),
        loose:blocks('<json_patch>```json5\n[{"op":"delta","path":"/score","value":1,}, // 说明 </json_patch>\n]\n```</json_patch>'),
        string:blocks(wrap('<JSONPatch>[{"op":"replace","path":"/name","value":"</JSONPatch>"}]</JSONPatch>')),
        both:blocks(wrap(patch(1)+patch(2))),
        empty:blocks(wrap('没有补丁'))
      };
      const split=['<think>结尾要写 <UpdateVariable> 块</think>正文'+wrap(patch(1)),'<think>想</think>正文','<UpdateVariable><Analysis>协议</Analysis>x</UpdateVariable>正文','<thinking>想</think>正文','开头<think>没写完'].map(text=>{const row=YeyuPure.splitReasoningContent(text);return [row.content,row.reasoning];});
      useSession({id:'aliases',msgs:[{role:'assistant',seq:1,content:'<JSONPatch>[{"op":"add","path":"/items/0","value":"added"},{"op":"replace","to":"/name","value":"by-to"}]</JSONPatch>'}]});
      const aliases=(await rebuildMvuSession(__char,__session,__session.msgs)).status.state;
      const looseUpdates={scanned,split,aliases:[aliases.items[0],aliases.name]};
      useSession({id:'s1',msgs:[{role:'assistant',seq:1,content:valid},{role:'assistant',seq:2,content:protectedUpdate}]});
      await rebuildMvuSession(__char,__session,__session.msgs);
      const beforeInvalid=__session.msgs[0].yeyuMvu.candidates[0].state,afterInvalid=__session.msgs[1].yeyuMvu.candidates[0];
      const hiddenPathMacro=replaceMvuVariableMacros('{{format_message_variable::stat_data.$hidden}}',__char,{session:__session});
      const swipeA='<UpdateVariable><JSONPatch>[{"op":"replace","path":"/score","value":5}]</JSONPatch></UpdateVariable>',swipeB='<UpdateVariable><JSONPatch>[{"op":"replace","path":"/score","value":7}]</JSONPatch></UpdateVariable>',downstream='<UpdateVariable><JSONPatch>[{"op":"delta","path":"/score","value":1}]</JSONPatch></UpdateVariable>';
      useSession({id:'s2',msgs:[{role:'assistant',seq:1,content:swipeA,swipes:[swipeA,swipeB],swipeId:0},{role:'assistant',seq:2,content:downstream}]});
      await rebuildMvuSession(__char,__session,__session.msgs);const firstSwipe=__session.msgs[1].yeyuMvu.candidates[0].state.score,candidateStates=__session.msgs[0].yeyuMvu.candidates.map(row=>row.state.score);
      __session.msgs[0].swipeId=1;__session.msgs[0].content=swipeB;const switched=await rebuildMvuSession(__char,__session,__session.msgs);
      __session.msgs[0].content='<UpdateVariable><JSONPatch>[{"op":"replace","path":"/score","value":2}]</JSONPatch></UpdateVariable>';__session.msgs[0].swipes[1]=__session.msgs[0].content;const edited=await rebuildMvuSession(__char,__session,__session.msgs);
      __session.msgs.splice(0,1);const deleted=await rebuildMvuSession(__char,__session,__session.msgs),remaining=__session;
      // A card button writes a message's variables: replays keep that and build on it, until the state it was
      // written over changes. Variables given to a message before its first replay count the same way.
      const kept=useSession({id:'written',msgs:[{role:'assistant',seq:1,content:swipeA},{role:'assistant',seq:2,content:downstream}]}),scores=async()=>{await rebuildMvuSession(__char,kept,kept.msgs);return kept.msgs.map(row=>row.yeyuMvu.candidates[0].state.score);},write=(index,score)=>{const data=cardFrontendHostMessageData(kept.msgs[index],0,__char);data.stat_data={...(data.stat_data||kept.msgs[0].yeyuMvu.candidates[0].state),score};hostWriteSetMessageData(kept.msgs[index],0,data,__char);};
      const written={start:await scores()};write(1,7);kept.msgs.push({role:'assistant',seq:3,content:downstream});written.next=await scores();
      kept.msgs.push({role:'assistant',seq:4,content:'给定变量'});write(3,3);kept.msgs.push({role:'assistant',seq:5,content:downstream});written.given=await scores();
      kept.msgs=JSON.parse(JSON.stringify(kept.msgs));written.reloaded=await scores();kept.msgs[0].content=swipeB;written.edited=await scores();
      // A 1.2.0 save signs a candidate with its text alone, whoever wrote the state: the first replay recomputes it
      // and keeps the card's other variables. Writing only those does not vouch for the old state either.
      const old=useSession({id:'saved-by-1.2.0',msgs:[{role:'assistant',seq:1,content:swipeB},{role:'assistant',seq:2,content:downstream},{role:'assistant',seq:3,content:downstream}]});
      old.msgs.forEach((row,index)=>{row.yeyuMvu={version:1,activeIndex:0,candidates:[{sourceHash:mvuHash(row.content),state:{...kept.msgs[0].yeyuMvu.candidates[0].state,score:index+1},variables:{ui:index},error:'',updates:1}]};});
      hostWriteSetMessageData(old.msgs[2],0,{...cardFrontendHostMessageData(old.msgs[2],0,__char),ui:9},__char);
      await rebuildMvuSession(__char,old,old.msgs);const upgraded=old.msgs.map(row=>[row.yeyuMvu.candidates[0].state.score,row.yeyuMvu.candidates[0].variables.ui]);
      const branch=useSession(Object.assign(JSON.parse(JSON.stringify(remaining)),{id:'branch'}));const branched=await rebuildMvuSession(__char,branch,branch.msgs);
      await saveData(['meta','characters','worldbook','sessions'],{urgent:true});
      terminateMvuWorker(__char);delete window._mvuRuntime['synthetic|branch'];
      D=await loadDataAsync();window.__char=getChar();window.__session=getActiveSession(__char.id);
      const restoredFromStorage=__session!==branch&&__session.id==='branch';
      if(!mvuEnabled(__char)||!cardFrontendReady(__char)||__char.regexEnabled!==false||__char.extensions.yeyu.componentImportMode!=='basic')throw new Error('script switch must survive saving and reloading');
      const reloaded=await rebuildMvuSession(__char,__session,__session.msgs);
      __char.extensions.tavern_helper.scripts=[{id:'schema',enabled:true,content:schema}];
      const probeUrl=location.origin+'/mvu-probe.js',networkSchema=`import { registerMvuSchema } from '${url}';\nconst restore=z.constructor.constructor;restore('return '+('im'+'port')+'(${JSON.stringify(probeUrl)})')().catch(()=>{});\nexport const Schema=z.object({network:z.boolean().transform(()=>typeof fetch==='undefined'&&typeof XMLHttpRequest==='undefined'&&typeof WebSocket==='undefined'&&typeof WebTransport==='undefined'&&typeof navigator==='undefined').prefault(false)});\n$(()=>registerMvuSchema(Schema));`;
      window.__char.extensions.tavern_helper.scripts[0].content=networkSchema;useEntries([{comment:'[initvar]',enabled:false,content:'stat_data:\n  network: false'}]);useSession({id:'network',msgs:[]});const sandboxed=(await rebuildMvuSession(__char,__session,[])).status.state.network;
      await new Promise(resolve=>setTimeout(resolve,100));
      const pointerSchema=`import { registerMvuSchema } from '${url}';\n$(()=>registerMvuSchema(z.object({'':z.number(),'a~b':z.number()})));`;
      window.__char.extensions.tavern_helper.scripts[0].content=pointerSchema;terminateMvuWorker(__char);await mvuEnsureSchema(__char);
      const emptyKey=await mvuCall(__char,{type:'apply',base:{'':1,'a~b':1},operations:[{op:'replace',path:'/',value:2},{op:'replace',path:'/a~0b',value:3}]});
      const atomicSchema=`import { registerMvuSchema } from '${url}';\n$(()=>registerMvuSchema(z.object({value:z.string().transform(v=>{if(v==='hang'){while(true){}}return v;})})));`;
      window.__char.extensions.tavern_helper.scripts[0].content=atomicSchema;useEntries([{comment:'[initvar]',enabled:false,content:'stat_data:\n  value: init'}]);useSession({id:'atomic',msgs:[{role:'assistant',content:'<UpdateVariable><JSONPatch>[{"op":"replace","path":"/value","value":"first"}]</JSONPatch></UpdateVariable>'},{role:'assistant',content:'<UpdateVariable><JSONPatch>[{"op":"replace","path":"/value","value":"hang"}]</JSONPatch></UpdateVariable>'}]});
      terminateMvuWorker(__char);const atomicPending=rebuildMvuSession(__char,__session,__session.msgs).then(()=>'',error=>String(error&&error.message||error));setTimeout(()=>stopMvuRuntime(__char,__session),25);const atomicStopped=await atomicPending,atomicRecords=__session.msgs.map(message=>Object.prototype.hasOwnProperty.call(message,'yeyuMvu')),atomicStatus=mvuRuntimeStatus(__char,__session).kind;
      const swipeMessage={role:'assistant',content:'edited',swipes:['old','other'],swipeId:0};syncMvuMessageActiveSwipe(swipeMessage);
      return{looseUpdates,legalTypescriptGate:{identicalIdentifiers:erasedIdentifiers===legalIdentifiers,identicalBooleans:erasedBooleans===legalBooleans,identifiers:legalIdentifiersValue,booleans:legalBooleansValue,typedChanged:typedErased!==typedSource,typedValue,protectedChanged:protectedErased!==protectedSource,typeImportErased:!protectedErased.includes('import type'),protectedLiteral:protectedValue.label,protectedComment:protectedErased.includes('/* keep as Record) */'),protectedRegex:protectedValue.regex,protectedValue:protectedValue.value},state,rawKept:raw===valid,display:cleanDisplayText(valid+'\n正文','assistant'),macroLeaksHidden:hiddenMacro.includes('$hidden'),hiddenPathMacro,pathMacro,beforeInvalid,afterInvalid,written,upgraded,candidateStates,firstSwipe,switchedScore:switched.status.state.score,editedScore:edited.status.state.score,deletedScore:deleted.status.state.score,branchedScore:branched.status.state.score,reloadedScore:reloaded.status.state.score,sandboxed,emptyKey,atomicStopped,atomicRecords,atomicStatus,swipeMessage,contextRefreshes,restoredFromStorage};
    });
    assert.deepStrictEqual(result.legalTypescriptGate,{identicalIdentifiers:true,identicalBooleans:true,identifiers:{x:'a',y:'b',z2:'c'},booleans:{a:1,strict:true,b:2},typedChanged:true,typedValue:{answer:5},protectedChanged:true,typeImportErased:true,protectedLiteral:'hello as Record)',protectedComment:true,protectedRegex:true,protectedValue:{ok:true}},'合法 JS 必须逐字保留；仅擦除类型 import 与词法代码中的受支持 TS，字符串、注释、对象属性与正则必须原样保留');
    assert.strictEqual(result.state.score,3);assert.strictEqual(result.state.name,'new');assert.deepStrictEqual(result.state.items,['x','b','a']);assert.deepStrictEqual(result.state.nested,{});
    assert.strictEqual(result.rawKept,true,'MVU 只能改显示副本，不能改消息原文');assert.ok(result.display.includes('<UpdateVariable>')&&result.display.includes('正文'),'无隐藏正则时变量块不由应用直接隐藏');assert.strictEqual(result.macroLeaksHidden,false,'$ 私有字段不得进入 Prompt 宏');assert.strictEqual(result.hiddenPathMacro,'','$ 私有字段不得通过路径宏直读');assert.strictEqual(result.pathMacro,'new','变量路径宏必须读取指定字段');
    assert.deepStrictEqual(result.afterInvalid.state,result.beforeInvalid,'受保护路径失败后必须保留上一有效状态');assert.match(result.afterInvalid.error,/受保护变量/);
    assert.deepStrictEqual(result.candidateStates,[5,7]);assert.strictEqual(result.firstSwipe,6);assert.strictEqual(result.switchedScore,8,'切换早期候选后必须重放下游变量');assert.strictEqual(result.editedScore,3,'编辑早期候选后必须重放下游变量');assert.strictEqual(result.deletedScore,2,'删除早期消息后必须重放剩余消息');assert.strictEqual(result.branchedScore,2,'分支副本必须重建同一状态');assert.strictEqual(result.restoredFromStorage,true,'重放必须使用真实保存后重新读取的分支会话');assert.strictEqual(result.reloadedScore,2,'重新载入后必须从持久消息重建状态');assert.strictEqual(result.sandboxed,true,'Schema Worker 不得访问网络或存储能力');assert.strictEqual(probeHits,0,'恢复 Function 后的动态 import 仍必须被 CSP 拦截');
    assert.deepStrictEqual(result.written,{start:[5,6],next:[5,7,8],given:[5,7,8,3,4],reloaded:[5,7,8,3,4],edited:[7,8,9,9,10]},'卡片写入的变量必须成为后续回放的基准，改动更早的消息仍须重放下游');
    assert.deepStrictEqual(result.upgraded,[[7,0],[8,1],[9,9]],'1.2.0 旧档首次回放必须按正文重算，并保留卡片的其他变量');
    assert.deepStrictEqual(result.emptyKey, {'': 2, 'a~b': 3}, 'JSON Pointer 的合法空键与转义键必须可写');
    const patchError=text=>'<UpdateVariable><JSONPatch>[{"op":"delta","path":"/score","value":'+text+'}]</JSONPatch></UpdateVariable>';
    assert.deepStrictEqual(result.looseUpdates.scanned,{draft:['-1'],nested:['4'],quoted:['3'],mixed:['1'],misclosed:[],singleQuoted:['a</JSONPatch>b'],restarted:['6'],unclosed:[],loose:['1'],string:['</JSONPatch>'],both:['1','2'],empty:['error']},'思考区里的补丁不得执行，写法不严的补丁必须照常执行');
    assert.deepStrictEqual(result.looseUpdates.split,[['正文'+patchError(1),'结尾要写 <UpdateVariable> 块'],['正文','想'],['<UpdateVariable><Analysis>协议</Analysis>x</UpdateVariable>正文',''],['<thinking>想</think>正文',''],['开头','没写完']],'只按当前思考模板拆分，模板外写法原样留给正文');
    assert.deepStrictEqual(result.looseUpdates.aliases,['added','by-to']);
    assert.match(result.atomicStopped, /手动停止/);
    assert.deepStrictEqual(result.atomicRecords, [false, false], '停止重建不得留下部分消息记录');
    assert.strictEqual(result.atomicStatus, 'stopped');
    assert.deepStrictEqual(result.swipeMessage.swipes,['edited','other']);assert.ok(result.contextRefreshes>=8,'每次成功 MVU 重放都应刷新常驻脚本库上下文');
    assert.deepStrictEqual(errors,[],errors.join('\n'));
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
