// Keep the unwrapped fetch for verifying large bodies without response.blob()'s temporary quota.
(() => {
  const access = window.__tavern, raw = window.fetch.bind(window);
  const core = document.createElement('script');
  const ready = new Promise((resolve,reject) => {
    core.onload = resolve;
    core.onerror = () => reject(new Error('无法打开本机馆藏'));
  });
  core.src = 'js/core/tavern.js';
  document.head.append(core);
  const panel = document.querySelector('main'), label = document.querySelector('p'),
    progress = document.querySelector('progress'), retry = document.querySelector('button');
  retry.onclick = () => location.reload();
  const marker = {store:'app_meta',key:'home-transfer-v1'};
  const keyText = key => Array.isArray(key) ? JSON.stringify(key) : String(key);
  // What JSON would bend without a word: binary data, dates, maps and the like inside a record.
  function representable(value) {
    if (value === null || typeof value !== 'object') return true;
    return (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype) &&
      Object.values(value).every(representable);
  }
  const check = ok => { if (!ok) throw new Error('新旧数据核对不一致'); };
  const request = r => new Promise((resolve,reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const equalKeys = (a,b) => {
    check(a.length === b.length);
    a.sort(); b.sort();
    check(a.every((key,i) => key === b[i]));
  };

  async function verify(changes) {
    const response = await raw(access.library+'/library/read',{
      method:'POST',headers:{'X-Yeyu-Key':access.key},
      body:JSON.stringify(changes.map(({store,key}) => ({store,key})))
    });
    check(response.ok);
    const reader = response.body.getReader();
    let rest = new Uint8Array();
    async function take(n, keep=true) {
      const bytes = keep ? new Uint8Array(n) : null;
      for (let pos=0;pos<n;) {
        if (!rest.length) {
          const {value,done} = await reader.read();
          check(!done);
          rest = value;
        }
        const size = Math.min(n-pos,rest.length);
        if (keep) bytes.set(rest.subarray(0,size),pos);
        rest = rest.subarray(size);
        pos += size;
      }
      return bytes;
    }
    try {
      const length = new DataView((await take(4)).buffer).getUint32(0);
      const heads = JSON.parse(new TextDecoder().decode(await take(length)));
      check(heads.length === changes.length);
      for (const [i,change] of changes.entries()) {
        const {kind,size,mime} = heads[i];
        if ('json' in change) {
          check(kind === 'json' && new TextDecoder().decode(await take(size)) === change.json);
        } else {
          check(kind === 'blob' && size === change.blob.size && mime === change.blob.type);
          let at=0;
          for (const pos of [0,Math.floor(size/2),Math.max(0,size-128)].filter((one,n,all) => !n || one>=all[n-1]+128)) {
            await take(pos-at,false);
            const sample = new Uint8Array(await change.blob.slice(pos,pos+128).arrayBuffer());
            const bytes = await take(sample.length);
            check(bytes.every((v,j) => v === sample[j]));
            at = pos+bytes.length;
          }
          await take(size-at,false);
        }
      }
      check(!rest.length && (await reader.read()).done);
    } finally { await reader.cancel(); }
  }

  function failure(error) {
    panel.hidden = retry.hidden = false;
    progress.hidden = true;
    label.textContent = (error.name === 'QuotaExceededError' ? '存储空间不足，请先腾出空间。' :
      '整理失败：'+error.message+'。')+'原数据已保留。';
  }

  // One handler a message of old-home.js. What a handler answers with ends the move.
  function receiver(library, resumed, leave) {
    const moved = {databases:['TavernAI'],settings:[]}, skipped = new Set();
    let state, plugin = null;
    async function pluginRows({store,rows}) {
      const tx = plugin.db.transaction(store,'readwrite',{durability:'strict'}), target = tx.objectStore(store);
      await new Promise((resolve,reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        for (const [key,value] of rows)
          if (target.keyPath === null) target.put(value,key); else target.put(value);
      });
    }
    async function pluginKeys({store,keys}) {
      const kept = await request(plugin.db.transaction(store).objectStore(store).getAllKeys());
      check(kept.length === keys.length && kept.every((key,i) => indexedDB.cmp(key,keys[i])===0));
    }
    function change(store, [oldKey,value]) {
      const key = keyText(oldKey);
      if (value instanceof Blob) return [{op:'put',store,key,blob:value}];
      if (!representable(value)) {
        // Vectors are made again. Anything else goes on as what JSON keeps of it, and the old library stays.
        if (store === 'vector_cache') {
          skipped.add(key);
          return [];
        }
        moved.databases = moved.databases.filter(name => name !== 'TavernAI');
      }
      return [{op:'put',store,key,json:JSON.stringify(value)}];
    }
    function endPlugin() {
      plugin?.db?.close();
      plugin = null;
    }
    return {
      inPlugin: () => !!plugin,
      handlers: {
        empty() {
          check(!resumed);
          return 'empty';
        },
        tooOld() {
          panel.hidden = false;
          progress.hidden = true;
          label.textContent = '这份数据来自太早的版本，这一版读不了，原数据没有动。';
          retry.textContent = '不带旧数据，直接进入';
          retry.onclick = () => leave('empty');
          retry.hidden = false;
          return 'tooOld';
        },
        failed({message}) {
          throw new Error(message || '无法读取旧数据');
        },
        async start({stores}) {
          if (!resumed && (await library.read(stores.map(store => ({store,count:true})))).some(Boolean)) return 'empty';
          panel.hidden = false;
          label.textContent = '正在整理本机数据';
          progress.max = stores.length+1;
          progress.value = 0;
          await library.commit([{...marker,op:'put',json:'"copying"'}]);
        },
        settings({entries}) {
          for (const [key,value] of entries) {
            try {
              localStorage.setItem(key,value);
              moved.settings.push(key);
            } catch (error) {
              // Anything but the app's own recovery snapshot can stay behind.
              if (key === 'tavern_v3_failed_save') throw error;
            }
          }
        },
        async database({name,version,definitions}) {
          plugin = {name};
          const open = indexedDB.open(name,version);
          open.onupgradeneeded = () => {
            for (const def of definitions) {
              const store = open.result.createObjectStore(def.store,def);
              for (const index of def.indexes) store.createIndex(index.name,index.keyPath,index);
            }
          };
          plugin.db = await request(open);
        },
        close() {
          moved.databases.push(plugin.name);
          endPlugin();
        },
        skip: endPlugin,
        async rows(m) {
          if (plugin) return pluginRows(m);
          const batch = m.rows.flatMap(row => change(m.store,row));
          if (!batch.length) return;
          await library.commit(batch);
          await verify(batch);
          if (m.store === marker.store) state = batch.find(item => item.key === 'state') || state;
        },
        async keys({store,keys}) {
          if (plugin) return pluginKeys({store,keys});
          const [kept] = await library.read([{store,keys:true}]);
          equalKeys(kept.filter(key => store !== marker.store || key !== marker.key),
            keys.map(keyText).filter(key => store !== 'vector_cache' || !skipped.has(key)));
          progress.value++;
        },
        async finish() {
          check(state);
          const done = JSON.stringify(moved);
          await library.commit([state,{...marker,op:'put',json:done}]);
          return done;
        },
      },
    };
  }

  window.addEventListener('message', async ({ports:[port,signal]}) => {
    try {
      await ready;
      const library = window.YeyuTavern.library;
      const [status,state] = await library.read([marker,{store:'app_meta',key:'state'}]);
      if (status?.databases) return signal.postMessage(JSON.stringify(status));
      if (state && status !== 'copying') return signal.postMessage('empty');
      const {inPlugin,handlers} = receiver(library,status === 'copying',end => signal.postMessage(end));
      // A card's own database that cannot come along must not keep anyone out of the app.
      const failed = error => inPlugin() ? port.postMessage('skip') : failure(error);
      port.onmessageerror = () => failed(new Error('无法接收旧数据'));
      port.onmessage = async ({data}) => {
        try {
          if (!Object.hasOwn(handlers,data.type)) throw new Error('无法读取旧数据');
          const end = await handlers[data.type](data);
          if (end) signal.postMessage(end); else port.postMessage('next');
        } catch (error) { failed(error); }
      };
      port.postMessage('start');
    } catch (error) { failure(error); }
  },{once:true});
})();
