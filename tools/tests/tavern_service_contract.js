'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
const {openTavernService} = require('./tavern_server');

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  return {
    port:server.address().port,
    close:()=>{server.closeAllConnections(); server.close();}
  };
}

async function fixture() {
  let cancelled = false, active = 0, peak = 0;
  const other = await listen((req,res)=>res.end(['authorization','x-api-key','x-goog-api-key'].filter(name=>req.headers[name]).join() || 'clean'));
  const server = await listen(async (req,res)=>{
    const chunks=[];
    for await (const part of req) chunks.push(part);
    const body=Buffer.concat(chunks);
    if (req.url==='/iframe') {
      res.writeHead(200,{'content-type':'text/html'});
      res.end(`<script>
        const denied = typeof AndroidBridge==='undefined' &&
          window.YeyuPlatform?.saveFile('wrong','test','denied.txt','text/plain','probe')==='ERR';
        parent.postMessage({denied},'*');
      </script>`);
    } else if (req.url==='/latin') res.end(req.headers['x-label'] ? 'present':'missing');
    else if (req.url==='/stream') {
      res.writeHead(200,{'Content-Type':'text/event-stream'});
      res.write('one');
      const timer=setTimeout(()=>res.end('two'),1800);
      res.on('close',()=>{clearTimeout(timer);cancelled=!res.writableEnded;});
    } else if (req.url==='/short') {
      res.writeHead(200,{'Content-Length':'80'});
      res.write('truncated');
      setTimeout(()=>res.destroy(),80);
    } else if (req.url==='/silent') {
      cancelled=false;
      res.on('close',()=>{cancelled=true;});
    } else if (req.url==='/cancelled') res.end(String(cancelled));
    else if (req.url==='/hold') {
      peak=Math.max(peak,++active);
      setTimeout(()=>{active--;res.end(String(peak));},1200);
    } else if (req.url==='/gzip') {
      res.writeHead(200,{'Content-Encoding':'gzip','Set-Cookie':'test=test'});
      res.end(zlib.gzipSync('解压'));
    } else if (req.url==='/cross') {
      res.writeHead(302,{Location:'http://'+req.headers.host.split(':')[0]+':'+other.port+'/'});res.end();
    } else if (req.url==='/elsewhere') {
      res.writeHead(302,{Location:'data:text/plain,test'});res.end();
    } else if (/^\/30[12378]$/.test(req.url)) {
      res.writeHead(Number(req.url.slice(1)),{Location:'/echo'});res.end();
    } else res.end(req.method+':'+body.toString());
  });
  return {port:server.port,other:other.port,close(){server.close();other.close();}};
}

// Serialized into either a WebView or a Playwright page; the production fetch wrapper stays installed.
async function contract(base,parallel) {
  const {raw,access}=window.contractProbe;
  const {library}=window.YeyuTavern;
  const ok=(v,message)=>{if(!v) throw Error(message);};
  if (location.port==='8000') await checkAndroid();
  async function checkAndroid() {
    ok(typeof AndroidBridge.saveFile==='function' && Object.keys(AndroidBridge).length===6,'main bridge');
    const external=document.createElement('iframe');
    external.src=base+'/iframe';
    const denial=new Promise(resolve=>{
      window.addEventListener('message',function check(e){
        if (e.source===external.contentWindow){window.removeEventListener('message',check);resolve(e.data.denied);}
      });
    });
    document.body.append(external);
    ok(await Promise.race([denial,new Promise(resolve=>setTimeout(()=>resolve(false),5000))]),'external bridge');
    external.remove();
    const asset='/audio/done.wav';
    const all=new Uint8Array(await (await raw(asset)).arrayBuffer());
    for(const [range,start,end] of [['1-3',1,4],['100-102',100,103],['-4',all.length-4,all.length],['100-',100,all.length]]){
      const part=await raw(asset,{headers:{Range:'bytes='+range}});
      const bytes=new Uint8Array(await part.arrayBuffer());
      ok(part.status===206 && bytes.length===end-start && bytes.every((b,i)=>b===all[start+i]),'asset range '+range);
    }
    ok((await raw(asset,{headers:{Range:'bytes=999999999-'}})).status===416,'invalid range');
    ok((await raw(asset,{method:'HEAD'})).headers.get('cache-control')==='no-store','asset head');
    ok((await raw('/not-an-asset')).status===404,'asset miss');
    let refused=false;
    try { await fetch(access.relay[0]+'/relay'); } catch {refused=true;}
    ok(refused,'self loop');
  }
  const store='vector_cache', key='contract:中文';
  const post=(body,headers={})=>raw(access.library+'/library/commit',{
    method:'POST',body,headers:{'X-Yeyu-Key':access.key,'X-Yeyu-Seat':access.seat,...headers}
  });
  ok((await post('bad',{'X-Yeyu-Key':'wrong'})).status===403,'key');
  const rejected=await post(new Blob([new Uint8Array([0,0,0,2,91,93]),new Uint8Array(12*1024*1024)]));
  ok(rejected.status===400 && (await rejected.json()).error==='bad','large invalid pack');
  ok((await post(new Uint8Array([0,0,0,2,91,93]),{'X-Yeyu-Seat':'stale'})).status===409,'seat');
  const frame=document.createElement('iframe');
  frame.sandbox='allow-scripts';
  frame.srcdoc='<script>onmessage=async e=>{try{await fetch(e.data,{method:"POST",headers:{"X-Yeyu-Key":"wrong"}});parent.postMessage(false,"*")}catch{parent.postMessage(true,"*")}}<\/script>';
  const blocked=new Promise(resolve=>{
    window.addEventListener('message',function receive(e){
      if(e.source===frame.contentWindow){window.removeEventListener('message',receive);resolve(e.data);}
    });
    frame.onload=()=>frame.contentWindow.postMessage(access.library+'/library/read','*');
  });
  document.body.append(frame);
  ok(await blocked,'origin');frame.remove();
  const large='夜'.repeat(900000), blob=new Blob(['abc',new Uint8Array(3000000)],{type:'image/png'});
  await library.commit([{op:'put',store,key,json:JSON.stringify(large)},
    {op:'put',store,key:'contract:b',blob},{op:'put',store,key:'contract:d',json:'1'},
    {op:'delete',store,key:'contract:d'}]);
  const [rows,none,count,keys]=await library.read([{store,prefix:'contract:'},{store,key:'contract:d'},
    {store,count:true},{store,keys:true}]);
  ok(rows.length===2&&rows[1][1]===large&&rows[0][1].size===blob.size&&rows[0][1].type===blob.type&&
    await rows[0][1].slice(0,3).text()==='abc'&&none===undefined&&keys.length===count,'roundtrip');
  for(const changes of [[{op:'delete',store,key},{op:'delete',store:'bogus',key}],
    [{op:'put',store,key,kind:'json',size:99}],[{op:'put',store,key,kind:'json',size:-1}],
    [{op:'put',store,key,size:0}],[{op:'put',store,key,kind:'blob',mime:42,size:0}],[{op:'move',store,key}]]) {
    const bytes=new TextEncoder().encode(JSON.stringify(changes)), length=new DataView(new ArrayBuffer(4));
    length.setUint32(0,bytes.length);
    ok((await post(new Blob([length.buffer,bytes]))).status===400,'bad pack');
    ok((await library.read([{store,key}]))[0]===large,'rollback');
  }
  const begin=Date.now(),ctrl=new AbortController();
  const stream=await fetch(base+'/stream',{signal:ctrl.signal});
  const first=await stream.body.getReader().read(), latency=Date.now()-begin;
  ok(new TextDecoder().decode(first.value)==='one'&&latency<1400,'buffered');
  ctrl.abort();
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const cancelled=async()=>{
    for(let i=0;i<10;i++){
      await wait(75);
      if(await (await fetch(base+'/cancelled')).text()==='true')return;
    }
    throw Error('cancel');
  };
  await cancelled();
  const silent=new AbortController(), pending=fetch(base+'/silent',{signal:silent.signal}).catch(e=>e.name);
  await wait(300);silent.abort();ok(await pending==='AbortError','silent abort');await cancelled();
  const zipped=await fetch(base+'/gzip');
  ok(await (await fetch(base+'/latin',{headers:{'X-Label':'café'}})).text()==='present','Latin-1 header');
  ok(await zipped.text()==='解压'&&!zipped.headers.has('content-encoding')&&!zipped.headers.has('set-cookie'),'gzip');
  for(const code of [301,302,303,307,308]){
    const value=await (await fetch(base+'/'+code,{method:'POST',body:'中文'})).text();
    ok(value===(code<307?'GET:':'POST:中文'),'redirect '+code);
  }
  ok(await (await fetch(base+'/cross',{headers:{Authorization:'secret','X-Api-Key':'secret','X-Goog-Api-Key':'secret'}})).text()==='clean','credentials');
  let failed=false;
  try {await (await fetch(base+'/short')).text();} catch {failed=true;}
  ok(failed,'truncated');
  ok(await fetch(base+'/elsewhere').then(()=>false,()=>true),'only http');
  const peaks=await Promise.all(Array.from({length:parallel},async()=>Number(await (await fetch(base+'/hold')).text())));
  ok(Math.max(...peaks)===parallel,'concurrent '+Math.max(...peaks));
  await library.commit(rows.map(([k])=>({op:'delete',store,key:k})));
  return {latency,parallel};
}

async function test() {
  const {loadPlaywright}=require('./source');
  const client=fs.readFileSync(path.resolve(__dirname,'../../app/src/main/assets/js/core/tavern.js'),'utf8');
  const upstream=await fixture();
  let service,browser;
  const pageServer=await listen((_req,res)=>{
    res.setHeader('Content-Type','text/html');
    res.end('<script>window.__tavern='+JSON.stringify(service.admit())+
      ';window.contractProbe={access:window.__tavern,raw:fetch.bind(window)};<\/script><script>'+client+'<\/script>');
  });
  try {
    const origin='http://127.0.0.1:'+pageServer.port;
    service=await openTavernService({page:origin,relays:4});
    browser=await loadPlaywright().chromium.launch();
    const page=await browser.newPage();
    await page.goto(origin);
    const result=await page.evaluate('('+contract+')("http://127.0.0.1:'+upstream.port+'",24)');
    assert.equal(result.parallel,24);
    console.log(result);
  } finally {
    await browser?.close(); await service?.close(); upstream.close(); pageServer.close();
  }
}
module.exports={fixture,contract};
if(require.main===module) test().catch(e=>{console.error(e);process.exitCode=1;});
