'use strict';
// Exercise the two APK scripts as separate origins, including data that should never be consumed.
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const {loadPlaywright} = require('./source');
const {openTavernService} = require('./tavern_server');
const assets = path.resolve(__dirname,'../../app/src/main/assets');
async function test(browser,scenario) {
  let service;
  const host = http.createServer((req,res)=>{
    if (req.url==='/') {
      res.setHeader('Content-Type','text/html;charset=utf-8');
      res.end(fs.readFileSync(path.join(assets,'moving.html'),'utf8')
        .replace('<head>','<head><script>window.__tavern='+JSON.stringify(service.admit())+'</script>'));
    } else if (['/js/core/tavern.js','/js/core/new-home.js'].includes(req.url)) {
      res.setHeader('Content-Type','application/javascript');
      res.end(fs.readFileSync(path.join(assets,req.url)));
    } else res.writeHead(404).end();
  });
  await new Promise(resolve=>host.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+host.address().port;
  const oldHost=http.createServer((req,res)=>res.end('<!doctype html>'));
  await new Promise(resolve=>oldHost.listen(0,'127.0.0.1',resolve));
  const oldOrigin='http://127.0.0.1:'+oldHost.address().port;
  const page=await browser.newPage();
  try {
    service=await openTavernService({page:origin});
    await page.goto(origin);
    await page.evaluate(async ([src,full])=>{
      const f=document.createElement('iframe');
      f.src=src; document.body.append(f);
      await new Promise(resolve=>f.onload=resolve);
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){if(k==='failed'||(full&&k==='tavern_v3_failed_save'))throw Error('quota');set.call(this,k,v);};
      const r=indexedDB.open('collision',3);
      await new Promise(resolve=>r.onsuccess=()=>{r.result.close();resolve();});
    },[oldOrigin,scenario==='snapshot stays']);
    const old=page.frames()[1];
    await old.evaluate(async scenario=>{
      localStorage.setItem('failed','keep');
      localStorage.setItem('ok','ok');
      if(scenario.startsWith?.('snapshot'))return localStorage.setItem('tavern_v3_failed_save','{"savedAt":1}');
      const make=async(name,setup)=>{
        const r=indexedDB.open(name,1);
        r.onupgradeneeded=()=>setup(r.result);
        await new Promise((y,n)=>{r.onsuccess=()=>{r.result.close();y();};r.onerror=()=>n(r.error);});
      };
      await make('collision',db=>db.createObjectStore('x'));
      await make('working',db=>db.createObjectStore('x').put({v:42},'id'));
      await make('TavernAI',db=>{
        const state=db.createObjectStore('app_meta');
        if(scenario!=='no index')state.put({schemaVersion:{early:3,five:5}[scenario]||4},'state');
        for(const s of ['characters','personas','worldbook','wheel_schemes','media','vector_cache'])db.createObjectStore(s);
        // 1.2.0 to 1.2.4: a record a conversation, and no recycle bin yet.
        if(scenario==='five'){
          const boxes=db.createObjectStore('sessions');
          boxes.put({version:1,boxes:{c:{}}},'index');
          return boxes.put({sessions:[{id:'a'}]},['box','c']);
        }
        const nested=[new Date(),new Blob(),new ArrayBuffer(2),new Uint8Array(1),new Map(),new Set()];
        const shared={x:1};
        const message=typeof scenario==='string'?{mediaKey:'m',mediaHash:'h',gone:undefined,odd:NaN,twice:[shared,shared]}:{v:[nested[scenario]]};
        db.createObjectStore('sessions').put({c:{sessions:[{id:'a',msgs:[message]}]}},'all');
      });
    },scenario);
    await old.addScriptTag({path:path.join(assets,'js/core/old-home.js')});
    await page.evaluate(oldOrigin=>{
      const link=new MessageChannel(),notice=new MessageChannel();
      window.transferNotice=notice.port1;
      notice.port1.onmessage=e=>{if(e.data!=='tooOld')window.cleanup=e.data==='empty'||JSON.parse(e.data);};
      window.frames[0].postMessage('send',oldOrigin,[link.port1]);
      window.postMessage('receive',location.origin,[link.port2,notice.port2]);
    },oldOrigin);
    await page.waitForFunction(()=>window.cleanup||!document.querySelector('button').hidden||
      document.querySelector('p').textContent.includes('太早'),null,{timeout:5000});
    const said=await page.locator('p').textContent();
    if(scenario==='early')assert.match(said,/太早/);
    else if(scenario==='no index')assert.match(said,/索引缺失.*已保留/);
    else if(scenario==='snapshot stays')assert.match(said,/整理失败.*已保留/);
    else if(scenario==='snapshot')
      assert.deepEqual(await page.evaluate(()=>[window.cleanup,localStorage.tavern_v3_failed_save]),[true,'{"savedAt":1}']);
    else if(scenario==='five'){
      const [boxes,box]=await page.evaluate(()=>window.YeyuTavern.library.read([{store:'sessions',key:'index'},
        {store:'sessions',key:JSON.stringify(['box','c'])}]));
      assert.deepEqual([boxes,box,await page.evaluate(()=>window.cleanup.databases[0])],
        [{version:1,boxes:{c:{}}},{sessions:[{id:'a'}]},'TavernAI']);
    }
    else {
      const data=await page.evaluate(async()=>({
        cleanup:window.cleanup, setting:localStorage.ok,
        records:await window.YeyuTavern.library.read([{store:'app_meta',key:'state'},{store:'sessions',key:'index'},
          {store:'sessions',key:JSON.stringify(['box','c'])}])
      }));
      // What JSON cannot hold does not keep anyone out; the old library then stays as it was.
      const whole=scenario==='valid';
      assert.deepEqual(data.cleanup,{databases:whole?['TavernAI','working']:['working'],settings:['ok']});
      assert.equal(data.setting,'ok');
      assert.equal(data.records[0].schemaVersion,5);
      assert.deepEqual(data.records[1],{version:1,boxes:{c:{whole:true,media:whole?{m:'h'}:{}}}});
      assert.equal(data.records[2].sessions[0].id,'a');
      if(whole)assert.deepEqual(data.records[2].sessions[0].msgs[0].twice,[{x:1},{x:1}]);
      await old.addScriptTag({path:path.join(assets,'js/core/old-home.js')});
      const left=await old.evaluate(async cleanup=>{
        const pair=new MessageChannel();
        const done=new Promise(resolve=>{pair.port1.onmessage=e=>resolve(e.data);});
        window.postMessage(JSON.stringify(cleanup),location.origin,[pair.port2]);
        return [await done,(await indexedDB.databases()).map(db=>db.name).sort(),Object.keys(localStorage)];
      },data.cleanup);
      assert.deepEqual(left,['cleared',whole?['collision']:['TavernAI','collision'],['failed']]);
    }
  }finally{
    await page.close();await service?.close();
    for(const server of [host,oldHost]){server.closeAllConnections();server.close();}
  }
}
(async()=>{
  const browser=await loadPlaywright().chromium.launch();
  try {await Promise.all(['valid','five','early','no index','snapshot','snapshot stays',0,1,2,3,4,5].map(s=>test(browser,s)));}
  finally{await browser.close();}
  console.log('schemas 4 and 5, recovery snapshot, plugin isolation, early or damaged library and six non-JSON cases passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
