// This document has no application scripts, external requests or Android bridge.
(() => {
  const request = (r) => new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const stores = ['app_meta', 'characters', 'personas', 'worldbook', 'sessions', 'wheel_schemes', 'media', 'vector_cache', 'recycle_bin'];

  async function copy(send) {
    const databases = await indexedDB.databases();
    if (!databases.some(d => d.name === 'TavernAI')) return nothing(send);
    const db = await request(indexedDB.open('TavernAI'));
    const state = db.objectStoreNames.contains('app_meta') &&
      await request(db.transaction('app_meta').objectStore('app_meta').get('state'));
    if (!state) {
      for (const store of ['characters', 'personas', 'worldbook', 'sessions', 'wheel_schemes', 'media', 'recycle_bin'])
        if (db.objectStoreNames.contains(store) && await request(db.transaction(store).objectStore(store).count())) throw new Error('旧数据的索引缺失');
      return nothing(send);
    }
    if (![4,5].includes(state.schemaVersion)) return send({type:'tooOld'});
    // The recycle bin came with 1.2.5.
    const groups = stores.filter(s => s !== 'recycle_bin' || db.objectStoreNames.contains(s));
    await send({type:'start', stores:groups});
    for (const store of groups) {
      if (state.schemaVersion===4 && store==='sessions') await wholeBoxes(db,send);
      else await records(db, store, send, state.schemaVersion===4);
    }
    db.close();
    await settings(send);
    for (const {name} of databases) {
      if (name === 'TavernAI') continue;
      try { await copyPlugin(name,send); }
      catch { await send({type:'skip'}); }
    }
    await send({type:'finish'});
  }

  const settings = send => send({type:'settings',entries:Object.keys(localStorage).map(key => [key,localStorage.getItem(key)])});
  // Where even the first save failed, all there is lies in the recovery snapshot among the settings.
  async function nothing(send) {
    await settings(send);
    await send({type:'empty'});
  }

  async function copyPlugin(name,send) {
    const other = await request(indexedDB.open(name));
    try {
      const definitions = Array.from(other.objectStoreNames, store => {
        const s = other.transaction(store).objectStore(store);
        const indexes = Array.from(s.indexNames, key => {
          const {keyPath, unique, multiEntry} = s.index(key);
          return {name:key,keyPath,unique,multiEntry};
        });
        return {store,keyPath:s.keyPath,autoIncrement:s.autoIncrement,indexes};
      });
      await send({type:'database',name,version:other.version,definitions});
      for (const store of other.objectStoreNames) await records(other, store, send);
      await send({type:'close'});
    } finally { other.close(); }
  }

  async function wholeBoxes(db,send) {
    const store='sessions';
    const table=db.transaction(store).objectStore(store);
    const [keys,all]=await Promise.all([request(table.getAllKeys()),request(table.get('all'))]);
    if (keys.length!==1 || keys[0]!=='all' || !all || Object.getPrototypeOf(all)!==Object.prototype)
      throw new Error('旧对话索引不完整');
    const boxes=Object.create(null), converted=['index'];
    for (const [id,box] of Object.entries(all)) {
      // Keep images and attachments alive even for conversations that have not yet been opened.
      const media=Object.create(null), seen=new WeakSet();
      function remember(entry) {
        if (!entry || typeof entry!=='object' || seen.has(entry)) return;
        seen.add(entry);
        if (entry.mediaKey) media[String(entry.mediaKey)]=String(entry.mediaHash || '');
        if (Array.isArray(entry) || Object.getPrototypeOf(entry)===Object.prototype)
          Object.values(entry).forEach(remember);
      }
      remember(box?.sessions);
      boxes[id]={whole:true,media};
      const key=['box',id];
      converted.push(key);
      await send({type:'rows',store,rows:[[key,box]]});
    }
    await send({type:'rows',store,rows:[['index',{version:1,boxes}]]});
    await send({type:'keys',store,keys:converted});
  }

  async function records(db, store, send,upgrade=false) {
    const open = () => db.transaction(store).objectStore(store);
    const keys = await request(open().getAllKeys());
    for (let i=0; i<keys.length; i+=32) {
      const source = open();
      const rows = await Promise.all(keys.slice(i,i+32).map(async key => [key,await request(source.get(key))]));
      if (upgrade && store==='app_meta')
        for (const [key,value] of rows) if (key==='state') value.schemaVersion=5;
      await send({type:'rows',store,rows});
    }
    await send({type:'keys',store,keys});
  }

  window.addEventListener('message', async ({data,ports:[port]}) => {
    try {
      if (data !== 'send') {
        const {databases,settings}=JSON.parse(data);
        for (const name of databases) await request(indexedDB.deleteDatabase(name));
        for (const key of settings) localStorage.removeItem(key);
        port.postMessage('cleared');
      } else {
        port.onmessage = () => {
          const send = message => new Promise((resolve,reject) => {
            port.onmessage = e => {
              if (e.data==='skip') reject(new Error('无法接收插件库'));
              else resolve();
            };
            port.postMessage(message);
          });
          copy(send).catch(error => port.postMessage({type:'failed',message:String(error?.message || '')}));
        };
      }
    } catch { port.postMessage('failed'); }
  }, {once:true});
})();
