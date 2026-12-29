'use strict';
const {connect} = require('./android_cdp');
const {contract,fixture} = require('../tests/tavern_service_contract');
const assert = require('node:assert/strict');
const port = Number(process.argv[2]);
const action = process.argv[3];
const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
async function run() {
  let target;
  for (let i=0;i<100 && !target;i++) {
    const pages = await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json()).catch(()=>[]);
    target = pages.find(p=>p.type==='page'&&/^(http:\/\/127\.0\.0\.1:8000\/|file:\/\/\/android_asset\/index\.html)\?version=/.test(p.url));
    if(!target) await delay(200);
  }
  if (!target) throw Error('No page');
  const c = await connect(target.webSocketDebuggerUrl);
  const evaluate = async expression => {
    const result = await c.call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  try {
    const ready = "typeof _streamDraftsLoaded!=='undefined'&&_streamDraftsLoaded&&!_persistenceBlocked";
    console.log(target.url, await evaluate("typeof _streamDraftsLoaded==='undefined' ? document.querySelector('main p')?.textContent : _streamDraftsLoaded"));
    if(action==='crash'){ c.call('Page.crash').catch(()=>{});await delay(300);return; }
    if(action==='contract'){
      const upstream=await fixture();
      try {
        await c.call('Page.enable');
        await c.call('Page.addScriptToEvaluateOnNewDocument',{source:
          "Object.defineProperty(window,'__tavern',{configurable:true,set(access){window.contractProbe={raw:fetch.bind(window),access};Object.defineProperty(window,'__tavern',{configurable:true,value:access})}})"});
        await c.call('Page.reload');
        for(let i=0;i<80;i++){
          await delay(150);
          if(await evaluate('!!window.contractProbe&&'+ready).catch(()=>false))break;
        }
        console.log(await evaluate('('+contract+')("http://10.0.2.2:'+upstream.port+'",24)'));
        const destination='http://10.0.2.2:'+upstream.port+'/navigation';
        await evaluate(`window.stillHere=true;const form=document.createElement('form');
          form.action='${destination}';form.method='POST';document.body.append(form);form.submit()`);
        await delay(800);
        assert(await evaluate('window.stillHere===true'),'external form replaced document');
        await evaluate(`location.href='${destination}'`);
        await delay(800);
        assert(await evaluate('window.stillHere===true'),'external GET replaced document');
        console.log('external POST and location.href preserved the document');
      } finally {upstream.close();}
    }
    if(action==='kill'||action==='full'){
      const body=await evaluate(`(async()=>{
        const store='vector_cache',key='interrupt',op='put';
        const lib=YeyuTavern.library;
        await lib.commit([{store,key,op,json:'1'}]);
        const chunk=new Blob([new Uint8Array(1048576)]);
        const write=lib.commit([{store,key,op,json:'2'},{store,key:'partial',op,blob:chunk},
          {store,key:'remaining',op,blob:new Blob(Array(${action==='full'?16:400}).fill(chunk))}]);
        if(${action==='kill'})return true;
        try{await write;return 'accepted';}catch(e){return e.name;}
      })()`);
      if(action==='full')assert.equal(body,'QuotaExceededError');
    }
    if(action==='rollback'||action==='full'){
      assert(await evaluate(`(async()=>{const [old,missing]=await YeyuTavern.library.read(['interrupt','partial'].map(key=>({store:'vector_cache',key})));return old===1&&missing===undefined})()`));
      console.log('atomic rollback OK');
    }
    if(action==='seedPayload')await evaluate("YeyuTavern.library.commit([{store:'media',key:'keep',op:'put',blob:new Blob(['preserve'])}])");
    if(action==='corrupt'){
      assert.equal(await evaluate(`(async()=>{
        try { await YeyuTavern.library.read([{store:'media',keys:true}]); return 'unexpected success'; }
        catch(e) { return e.message; }
      })()`),'无法读写本机数据');
      console.log('corrupt index rejected');
    }
    if(action==='cleared'){
      assert(await evaluate(`(async()=>!(await indexedDB.databases()).some(d=>d.name==='probe-plugin')&&!localStorage.getItem('probe-manifest')&&!(await new Promise(y=>{const r=indexedDB.open('TavernAI');r.onsuccess=()=>{const t=r.result.transaction('media').objectStore('media').get('probe-media');t.onsuccess=()=>y(t.result)}})))()`));
    }
    if(action==='ready'){
      for(let i=0;i<100 && !await evaluate(ready);i++)await delay(200);
      assert(await evaluate(ready));
    }
    if(action==='seeded')assert(await evaluate("!!localStorage.getItem('probe-manifest')"));
    if(action==='seed') console.log(await evaluate('('+seed+')()'));
    if(action==='verify') console.log(await evaluate('('+verify+')()'));
  } finally { c.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
async function seed() {
  const req = r=>new Promise((y,n)=>{r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error);});
  await saveData();
  await flushPendingSave();
  const db=await req(indexedDB.open('TavernAI'));
  const group=Array.from(db.objectStoreNames);
  const tx=db.transaction(['media','vector_cache'],'readwrite');
  tx.objectStore('media').put(new Blob([new Uint8Array(4194304),'tail'],{type:'audio/wav'}),'probe-media');
  tx.objectStore('vector_cache').put({text:'测试'.repeat(400000)},['probe','array']);
  tx.objectStore('vector_cache').put({key:'plain',vector:[1,0.25],updatedAt:1},'plain');
  tx.objectStore('vector_cache').put({vector:new Float32Array([0.5])},'rebuild');
  await new Promise((y,n)=>{tx.oncomplete=y;tx.onabort=()=>n(tx.error);});
  const manifest=[];
  for(const store of group){
    const table=()=>db.transaction(store).objectStore(store);
    for(const k of await req(table().getAllKeys())){
      if(store==='vector_cache'&&k==='rebuild')continue;
      const value=await req(table().get(k));
      const bytes=value instanceof Blob ? await value.arrayBuffer():new TextEncoder().encode(JSON.stringify(value));
      manifest.push({store,key:Array.isArray(k)?JSON.stringify(k):String(k),digest:String(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))});
    }
  }
  localStorage.setItem('probe-manifest',JSON.stringify(manifest));
  const open=indexedDB.open('probe-plugin',7);
  open.onupgradeneeded=()=>open.result.createObjectStore('items',{keyPath:'id',autoIncrement:true}).createIndex('label','label',{unique:true});
  const plugin=await req(open);
  await req(plugin.transaction('items','readwrite').objectStore('items').put({label:'插件'}));
  return {group,count:manifest.length,version:db.version};
}
async function verify(){
  for(let i=0;i<50;i++){
    if((await YeyuTavern.library.read([{store:'app_meta',key:'home-transfer-v1'}]))[0]===undefined)break;
    if(i===49)throw Error('cleanup marker left in library');
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  if((await YeyuTavern.library.read([{store:'vector_cache',key:'rebuild'}]))[0]!==undefined)throw Error('lossy cache row');
  const manifest=JSON.parse(localStorage.getItem('probe-manifest'));
  const failed=[];
  for(const entry of manifest){
    const [value]=await YeyuTavern.library.read([{store:entry.store,key:entry.key}]);
    const bytes=value instanceof Blob ? await value.arrayBuffer():new TextEncoder().encode(JSON.stringify(value));
    if(entry.digest!==String(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))))failed.push(entry.store);
  }
  const req = r=>new Promise((y,n)=>{r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error);});
  const db=await req(indexedDB.open('probe-plugin'));
  const store=db.transaction('items').objectStore('items');
  if(db.version!==7||!store.autoIncrement||store.keyPath!=='id'||!store.index('label').unique||
    (await req(store.index('label').get('插件'))).id!==1)throw Error('plugin');
  if(failed.length)throw Error('changed records '+failed.join(','));
  return {matched:manifest.length,plugin:true};
}
