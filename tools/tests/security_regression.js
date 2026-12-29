'use strict';
const {createAssetServer,listenOnBrowserSafePort,loadPlaywright}=require('./source');
const {waitForAppReady}=require('./helpers/app-ready');
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const root=path.resolve(__dirname,'../..');
const java=fs.readFileSync(path.join(root,'app/src/main/java/com/yeyu/app/MainActivity.java'),'utf8');
const pureCtx={};vm.createContext(pureCtx);vm.runInContext(fs.readFileSync(path.join(root,'app/src/main/assets/js/core/pure.js'),'utf8'),pureCtx);const pure=pureCtx.YeyuPure;

const hostile="x');alert(1)//";
const inlined=pure.inlineJsArg(hostile);
assert.ok(!inlined.includes('"')&&!inlined.includes("'")&&!inlined.includes('<'),'内联 JS 参数不得包含未转义引号或标签');
assert.strictEqual(pure.escapeHtmlAttr('a"b\'c<d>'),'a&quot;b&#39;c&lt;d&gt;');
assert.strictEqual(pure.safeImageSource('https://evil.example/x.png',false),'','远程图片地址必须被白名单拒绝');
assert.strictEqual(pure.safeImageSource('javascript:alert(1)',false),'');
assert.strictEqual(pure.safeImageSource('data:image/png;base64,QQ==',false),'data:image/png;base64,QQ==');
assert.strictEqual(pure.safeImageSource('blob:https://x/y',false),'','未授权时 blob 图片必须被拒绝');
assert.strictEqual(pure.safeImageSource('blob:https://x/y',true),'blob:https://x/y');

assert.deepStrictEqual(JSON.parse(JSON.stringify(pure.parseSSEBuffer('data: notjson\n\n').events)),[{invalid:'notjson'}],'非法 JSON 不得中断流解析');

assert.match(java,/MediaStore\.MediaColumns\.IS_PENDING\s*,\s*1/,'MediaStore 写入必须先标记 pending');
assert.match(java,/getContentResolver\(\)\s*\.delete\(\s*uri\s*,\s*null\s*,\s*null\s*\)/,'MediaStore 失败必须删除空记录');
assert.ok(java.includes('value.matches("[a-zA-Z0-9_\\\\-\\\\u4e00-\\\\u9fff]+")'),'目录必须使用严格白名单，字符类不得扩宽');
assert.match(java,/"\."\.equals\(\s*value\s*\)\s*\|\|\s*"\.\."\.equals\(\s*value\s*\)/,'目录必须拒绝点路径');

(async()=>{
  const server=createAssetServer(path.join(root,'app/src/main/assets'));
  await listenOnBrowserSafePort(server);
  const browser=await loadPlaywright().chromium.launch();
  try {
    const page=await browser.newPage(), errors=[];
    page.on('pageerror',error=>errors.push(String(error)));
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
    await waitForAppReady(page);
    const result=await page.evaluate(()=>{
      const value=`x');window.__injected=1;//"<img src=x onerror="window.__injected=2">`, calls={};
      window.__injected=0;
      const char={id:value,name:value,tags:[value],description:value,avatar_image:'javascript:window.__injected=3',extensions:{}};
      const session=createBlankSession(value,value);
      D.characters=[char];D.currentCharId=char.id;D.chats={[char.id]:{activeSid:session.id,sessions:[session]}};
      window.selectCharacter=id=>{calls.character=id;};window.switchSession=id=>{calls.session=id;};window.toggleWBCategory=id=>{calls.worldbook=id;};
      renderCharList();
      const charName=$('char-list').querySelector('.cname').textContent;
      const noInjectedImage=$('char-list').querySelectorAll('img').length===0;
      $('char-list').querySelector('.char-item').click();
      $('char-list').querySelector('.tag-chip').click();
      calls.tag=$('char-search').value;
      _sessionManagerOpen=true;renderSessionManager();
      $('session-manager-list').querySelector('.session-manager-main').click();
      D.worldBook.categories=[{id:value,name:value,entries:[],boundCharIds:[]}];
      renderWBAll();
      const toggle=$('wb-cat-list').querySelector('[data-wb-action="toggle"]');
      const attributePreserved=toggle.dataset.catId===value;
      toggle.click();
      return {forwarded:Object.values(calls).length===4&&Object.values(calls).every(x=>x===value),charName:charName===value,noInjectedImage,attributePreserved,injected:window.__injected};
    });
    assert.deepStrictEqual(result,{forwarded:true,charName:true,noInjectedImage:true,attributePreserved:true,injected:0});
    const remotePosts=[];
    await page.route('https://example.invalid/rich-form-post',route=>{
      remotePosts.push(route.request().method());
      return route.fulfill({status:200,contentType:'text/html',body:'blocked test request'});
    });
    const appUrl=page.url();
    const forms=await page.evaluate(()=>{
      const host=document.createElement('div');
      host.id='rich-form-test';
      host.style.cssText='position:fixed;top:80px;left:10px;z-index:2147483647;background:white';
      host.innerHTML=md('<form action="/index.html?richFormReload=1" method="get" target="_top"><button type="submit">reload</button></form><form action="https://example.invalid/rich-form-post" method="post" target="_top"><button type="submit" formmethod="post">post</button></form>',{role:'assistant',safeMarkup:true});
      document.body.appendChild(host);
      window.__richButtonClicks=0;
      window.__richSubmitEvents=0;
      host.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>window.__richButtonClicks++));
      host.querySelectorAll('form').forEach(form=>form.addEventListener('submit',()=>window.__richSubmitEvents++));
      return {forms:host.querySelectorAll('form').length,buttons:host.querySelectorAll('button').length,methods:Array.from(host.querySelectorAll('form'),form=>form.method),override:!!host.querySelector('[formmethod]')};
    });
    assert.deepStrictEqual(forms,{forms:2,buttons:2,methods:['dialog','dialog'],override:false},'普通消息保留表单和按钮，但提交方法必须无导航');
    await page.locator('#rich-form-test button').first().click();
    assert.strictEqual(page.url(),appUrl,'富文本表单不得重载应用顶层页面');
    await page.locator('#rich-form-test button').nth(1).click();
    assert.strictEqual(page.url(),appUrl,'富文本表单不得导航到远程页面');
    assert.deepStrictEqual(remotePosts,[],'富文本表单不得发出远程 POST');
    assert.deepStrictEqual(await page.evaluate(()=>{
      const counts=[window.__richButtonClicks,window.__richSubmitEvents];
      document.querySelector('#rich-form-test').remove();
      return counts;
    }),[2,2],'原有按钮和 submit 监听器仍应触发');
    const directMethod=await page.evaluate(()=>{
      const host=document.createElement('div');
      host.id='rich-direct-submit-test';
      host.innerHTML=md('<form action="https://example.invalid/rich-form-post"><button>direct</button></form>',{role:'assistant',safeMarkup:true});
      document.body.appendChild(host);
      setTimeout(()=>host.querySelector('form').submit(),0);
      return host.querySelector('form').method;
    });
    assert.strictEqual(directMethod,'dialog');
    await page.waitForTimeout(100);
    assert.strictEqual(page.url(),appUrl,'form.submit() 绕过 submit 事件时也不得导航');
    assert.deepStrictEqual(remotePosts,[],'form.submit() 不得发出远程请求');
    await page.evaluate(()=>document.querySelector('#rich-direct-submit-test').remove());
    const richCss=await page.evaluate(()=>{
      const source='<style>.css-probe{content:"\\3c /style\\3e \\3c img src=x onerror=window.__richStyleInjected=1\\3e"}</style><span class="css-probe" style="content:\'\\3c /style\\3e\'">probe</span>';
      const prepared=RichDisplay.prepare(source);
      const style=prepared.fragment.querySelector('style[data-yeyu-rich-style]');
      const inline=prepared.fragment.querySelector('span');
      const html=md(source,{role:'assistant',safeMarkup:true});
      const host=document.createElement('div');
      window.__richStyleInjected=0;
      host.innerHTML=html;
      document.body.appendChild(host);
      const state={styleText:style&&style.textContent,inlineStyle:inline&&inline.getAttribute('style'),inlineValue:inline&&inline.style.getPropertyValue('content'),injected:window.__richStyleInjected,escapedImage:!!host.querySelector('img')};
      host.remove();
      return state;
    });
    assert.ok(richCss.styleText&&!richCss.styleText.includes('<'),'CSSOM 重写后的 style 文本不得重新包含标签起始符');
    assert.ok(richCss.inlineStyle&&!richCss.inlineStyle.includes('<'),'CSSOM 重写后的行内 style 不得重新包含标签起始符');
    assert.ok(richCss.inlineValue.includes('</style>'),'CSS 转义后仍应保留样式原本的显示值');
    assert.strictEqual(richCss.escapedImage,false,'重新拼接的富文本不得形成可执行 HTML');
    assert.strictEqual(richCss.injected,0);
    // Card markup keeps the attributes that say how it looks and works; those that load, open or lead somewhere reach
    // only safe addresses and the message itself.
    const attributes=await page.evaluate(()=>{
      const host=document.createElement('div');
      host.innerHTML=md('<font color="#ffd54f" size="5">彩字</font><p align="center">居中</p><table><tr><td colspan="2" bgcolor="red">格</td></tr></table><ol start="3"><li>三</li></ol>'
        +'<input type="checkbox" checked><input type="file"><progress value="30" max="60"></progress>'
        +'<b id="there" popover>到</b><a href="#there">跳</a><a href="#chat">外</a><a href="page.html">相对</a><a href="intent://x">外部</a><area href="page.html">'
        +'<button popovertarget="there" commandfor="there">开</button><label for="there">内</label><label for="chat">外</label><input list="chat"><form action="https://example.test/"><button>交</button></form>'
        +'<video poster="x.png" src="https://example.test/a.mp4"><track src="x.vtt"></video><table background="x.png"></table><input type="image" src="//example.test/x.png"><picture><source srcset="x.png 1x"></picture>',{role:'assistant'});
      const get=(pick,name)=>[...host.querySelectorAll(pick)].map(node=>node.getAttribute(name)), there=host.querySelector('b').id, own=value=>value===there?'找得到':String(value).startsWith('yeyu-card-id-')?'只在卡片内':value;
      return {look:[get('font','color'),get('font','size'),get('p','align'),get('td','colspan'),get('td','bgcolor'),get('ol','start'),get('progress','max')].flat(),
        boxes:[...host.querySelectorAll('input')].slice(0,2).map(input=>input.type+(input.disabled?' 停用':'')),
        links:get('a,area','href').map(href=>href&&own(href.slice(1))),labels:get('label','for').map(own),
        rest:['popover','popovertarget','commandfor','list','action','poster','background','srcset'].filter(name=>host.querySelector('['+name+']')).concat(get('input[src],track[src]','src'))};
    });
    assert.deepStrictEqual(attributes,{look:['#ffd54f','5','center','2','red','3','60'],boxes:['checkbox','file'],links:['找得到','只在卡片内',null,null,null],labels:['找得到','只在卡片内'],rest:['popover','popovertarget','commandfor','list']},
      '卡片的颜色、对齐、合并格与控件类型保留；链接、引用与资源只到卡片内容和安全地址');
    // As a reply shows it: images keep the size the card gives and their proportions, also after another try, and the
    // same choice in two messages is one choice, as in SillyTavern.
    const shown=await page.evaluate(async()=>{
      const host=document.body.appendChild(document.createElement('div'));
      host.className='msg-bubble';host.style.cssText='width:200px;padding:0';
      const canvas=Object.assign(document.createElement('canvas'),{width:400,height:200}), picture=canvas.toDataURL();
      const size=async markup=>{host.innerHTML=md(markup.replace('SRC',picture),{role:'assistant',preserveImages:true});const image=host.querySelector('img');await image.decode();return [image.offsetWidth,image.offsetHeight];};
      const sizes=[await size('<img src="SRC" width="40">'),await size('<img src="SRC" style="width:60px">'),await size('<img src="SRC" height="50">'),await size('<img src="SRC" height="150">'),await size('<img src="SRC">')];
      host.innerHTML=md('<img src="https://example.test/none.png" width="40">',{role:'assistant',preserveImages:true});
      const failed=()=>new Promise(resolve=>{const look=()=>host.querySelector('button')?resolve():setTimeout(look,20);look();});
      await failed();
      const load=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
      Object.defineProperty(HTMLImageElement.prototype,'src',{configurable:true,get:load.get,set(){load.set.call(this,picture);}});
      host.querySelector('button').click();
      await new Promise(resolve=>{const look=()=>host.querySelector('img')?resolve():setTimeout(look,20);look();});
      Object.defineProperty(HTMLImageElement.prototype,'src',load);
      const again=host.querySelector('img').offsetWidth;
      const tab='<input type="radio" name="tab" checked>一<input type="radio" name="tab">二';
      host.innerHTML=md(tab,{role:'assistant'})+md(tab,{role:'assistant'});
      const picks=[...host.querySelectorAll('input')], before=picks.map(input=>input.checked);
      picks[1].click();
      const after=picks.map(input=>input.checked);
      host.remove();
      return {sizes,again,before,after};
    });
    assert.deepStrictEqual(shown,{sizes:[[40,20],[60,30],[100,50],[200,100],[200,100]],again:40,before:[false,false,true,false],after:[false,true,false,false]},
      '回复里的图片按卡片给的尺寸显示、不变形，重试后不变；两条消息的同名单选只能选一个');
    assert.deepStrictEqual(errors,[]);
    console.log(JSON.stringify({renderedArgumentRoundtrip:true,sseParser:true,nativeStructureChecked:true}));
  } finally {
    await browser.close();await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
