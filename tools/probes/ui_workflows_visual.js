'use strict';

// Read-only optional artwork; all conversations and settings are isolated visual fixtures.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const {createAssetServer, listenOnBrowserSafePort, loadPlaywright} = require('../tests/source');
const {visualDevice, installNativeSafeArea} = require('../qa/visual_device');
const root = path.resolve(__dirname,'../..'), assets = path.join(root,'app/src/main/assets');
const device = visualDevice(), label = process.argv[3] || 'generated';
const pageTabsOnly = process.argv.includes('--page-tabs');
const motionPreviewOnly = process.argv.includes('--motion-preview');
const wheelManagerOnly = process.argv.includes('--wheel-manager-only');
const wheelGameOnly = process.argv.includes('--wheel-game-only');
const partArg = process.argv.find(arg => arg.startsWith('--part='));
const partFilter = partArg ? partArg.slice('--part='.length) : '';
const output = path.join(root,motionPreviewOnly ? '.tmp/ui-motion-preview' : pageTabsOnly ? '.tmp/ui-page-tabs' : wheelGameOnly ? '.tmp/ui-wheel-game' : '.tmp/ui-workflows-visual',device.id,label);
const picture = process.argv[2] && process.argv[2] !== '-' ? 'data:image/png;base64,' + fs.readFileSync(process.argv[2]).toString('base64') : '';
const wheelDocument = JSON.parse(fs.readFileSync(path.join(root,'tools/fixtures/wheel_scheme.json'),'utf8'));
const extensionPanel = fs.readFileSync(path.join(root,'tools/fixtures/extension_panel.html'),'utf8');
const metrics = [], errors = [], nativeDialogs = [], layoutWarnings = [];
let browser, server, page;

function runPart(id) {
  if (!partFilter) return true;
  if (partFilter === String(id)) return true;
  if (id === '2a' || id === '2b') return partFilter === '2';
  if (id === '3a' || id === '3b') return partFilter === '3';
  return false;
}

function writeResults() {
  assert.deepStrictEqual(errors,[]); assert.deepStrictEqual(nativeDialogs,[]);
  const metricsFile = partFilter ? `metrics-part${partFilter}.json` : 'metrics.json';
  fs.writeFileSync(path.join(output,metricsFile),JSON.stringify({device:device.id,part:partFilter || 'all',artwork:picture ? 'read-only supplied image' : 'generated gradient',fixtureData:true,errors,nativeDialogs,layoutWarnings,metrics},null,2));
  console.log(JSON.stringify({output,part:partFilter || 'all',screenshots:metrics.length,pageErrors:errors.length,nativeDialogs:nativeDialogs.length,layoutWarnings:layoutWarnings.length}));
}

async function capture(name) {
  await page.waitForFunction(() => !_uiMotions.size && !document.getAnimations().some(animation => animation.playState === 'running' && Number.isFinite(animation.effect.getComputedTiming().endTime)));
  const state = await page.evaluate(() => {
    const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden' && Number(getComputedStyle(node).opacity) > 0;
    const surface = document.querySelector('.storage-recovery-screen') || document.querySelector('dialog.modal-overlay[open]') || getTopOpenModal() || document.querySelector('.app-page.open') || document.querySelector('.wheel-game-view.open') || document.querySelector('.card-bgm-panel.open') || document.getElementById('app');
    const controls = Array.from(surface.querySelectorAll('button,input,textarea,select,summary,h2,h3,.hint,.app-select-trigger,.preset-prompt-main strong'))
      .filter(visible).filter(node => !node.matches('.app-select-native,input[type=hidden],input[type=checkbox]'))
      .map(node => {
        const box = node.getBoundingClientRect(), css = getComputedStyle(node), canvas = document.createElement('canvas'), context = canvas.getContext('2d');
        context.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
        const glyph = context.measureText('国');
        return {tag:node.tagName,id:node.id,classes:node.className,label:node.getAttribute('aria-label') || node.textContent.trim().slice(0,36),x:box.x,y:box.y,width:box.width,height:box.height,fontSize:css.fontSize,lineHeight:css.lineHeight,fontWeight:css.fontWeight,glyphHeight:glyph.actualBoundingBoxAscent + glyph.actualBoundingBoxDescent,background:css.backgroundColor,color:css.color,disabled:node.disabled === true};
      });
    const nav = document.getElementById('bottom-nav').getBoundingClientRect();
    return {page:currentAppPage(),surface:surface.id || surface.className,theme:document.documentElement.dataset.theme,
      bounds:surface.getBoundingClientRect().toJSON(),nav:nav.toJSON(),
      contentBottom:surface.matches('.app-page') ? surface.getBoundingClientRect().bottom - parseFloat(getComputedStyle(surface.querySelector('.modal')).paddingBottom) : null,
      horizontalOverflow:document.documentElement.scrollWidth > innerWidth,
      scrollWidth:document.documentElement.scrollWidth,
      controls,viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio}};
  });
  if (state.horizontalOverflow) layoutWarnings.push({name,issue:'horizontalOverflow',scrollWidth:state.scrollWidth,viewportWidth:state.viewport.width});
  if (['settings-modal','prompt-manager-modal','memory-manager-modal'].includes(state.surface) && state.contentBottom > state.nav.top + 1) {
    layoutWarnings.push({name,issue:'contentUnderNav',contentBottom:state.contentBottom,navTop:state.nav.top});
  }
  metrics.push({name,...state});
  await page.screenshot({path:path.join(output,name + '.png'),fullPage:false});
}

async function clearSurfaces() {
  await page.evaluate(() => {
    closeAppSelect(false);
    closeCardBgmPanel();
    closeComposerMenu();
    closeChatTools();
    closeChatNavigation();
    if (typeof closeMessageMore === 'function') closeMessageMore();
    if (typeof setSidebarOpen === 'function') setSidebarOpen(false);
    if (typeof toggleSessionManager === 'function' && document.getElementById('session-manager-panel')?.classList.contains('open')) toggleSessionManager();
    document.querySelectorAll('dialog.modal-overlay').forEach(d => { try { d.close(); } catch {} d.remove(); });
    document.querySelectorAll('.modal-overlay[id^="script-dialog-"]').forEach(node => {
      try { closeModal(node.id); } catch {}
      node.remove();
    });
    if (typeof _dataBankDialog !== 'undefined') _dataBankDialog = null;
    document.getElementById('toasts').replaceChildren();
    document.querySelectorAll('.storage-recovery-screen').forEach(node => node.remove());
    const health = document.getElementById('storage-health-banner');
    if (health) health.hidden = true;
    if (typeof _streamDrafts !== 'undefined') _streamDrafts = [];
    if (typeof renderStreamDraftRecovery === 'function' && getChar()) renderStreamDraftRecovery(getChar(), getActiveSession(getChar().id));
    else {
      const draftSlot = document.getElementById('stream-draft-recovery-slot');
      if (draftSlot) { draftSlot.hidden = true; draftSlot.replaceChildren(); }
    }
    if (_memoryJobActive) hideMemoryJob();
    if (_importProgressActive) hideImportProgress();
    if (typeof discardMemoryReviewState === 'function') discardMemoryReviewState();
    if (creatorNotesResolver) { var resolve = creatorNotesResolver; creatorNotesResolver = null; resolve(false); }
    if (typeof appPromptResolver === 'function') { var r = appPromptResolver; appPromptResolver = null; r(false); }
    var top;
    while ((top = getTopOpenModal())) {
      if (top.id === 'persona-crop-modal') cancelPersonaCrop();
      else closeModal(top.id);
    }
    if (typeof closeSettingsSection === 'function' && document.querySelector('.settings-sub:not([hidden])')) closeSettingsSection(true);
    closeWheelSchemeGame();
    switchAppPage('chat');
  });
}

async function modal(name, open, ready) {
  await clearSurfaces();
  await page.evaluate(open);
  if (ready) await page.locator(ready).waitFor({state:'visible'});
  await capture(name);
}

async function destination(name, key, setup) {
  await clearSurfaces();
  await page.locator('#bottom-nav [data-page="' + key + '"]').click();
  if (setup) await page.evaluate(setup);
  await page.locator('.app-page.open .modal-body').evaluateAll(nodes => nodes.forEach(node => { node.scrollTop = 0; }));
  await capture(name);
}

async function recordMotionPreview() {
  const {spawn} = require('child_process');
  const {once} = require('events');
  const cdp = await page.context().newCDPSession(page), frames = [], timeline = [];
  cdp.on('Page.screencastFrame',event => {
    frames.push({time:event.metadata.timestamp,bytes:Buffer.from(event.data,'base64')});
    void cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(() => {});
  });
  await clearSurfaces();
  await page.waitForTimeout(500);
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,maxWidth:411,maxHeight:905,everyNthFrame:1});
  const started = Date.now();
  async function step(name, action, hold = 850) {
    timeline.push({name,atMs:Date.now()-started});
    if (action) await action();
    await page.waitForTimeout(hold);
  }
  await step('chat');
  await step('reading-navigation',() => page.evaluate(() => toggleChatNavigation()));
  await step('drawer-open',() => page.evaluate(() => {closeChatNavigation();setSidebarOpen(true);}));
  await step('drawer-close',() => page.evaluate(() => setSidebarOpen(false)));
  await step('chat-tools',() => page.locator('#extensionsMenuButton').click());
  await step('dialog-open',() => page.evaluate(() => {closeChatTools();openCardSettings();}));
  await step('dialog-interrupted',async () => {
    await page.evaluate(() => closeModal('card-settings-modal'));
    await page.waitForTimeout(75);
    await page.evaluate(() => openModal('card-settings-modal'));
  });
  await step('dialog-close',() => page.evaluate(() => closeModal('card-settings-modal')));
  await step('settings-page',() => page.locator('#bottom-nav [data-page=settings]').click());
  await step('settings-parameters',() => page.evaluate(() => openSettingsSection('params')));
  await step('settings-back',() => page.evaluate(() => closeSettingsSection()));
  await step('model-picker-open',() => page.evaluate(() => openModelPicker()));
  await step('selector-close',() => page.keyboard.press('Escape'),500);
  await step('chat-return',() => page.locator('#bottom-nav [data-page=chat]').click());
  await step('message-actions',() => page.evaluate(() => toggleMessageActions(2)));
  await step('composer-grow',() => page.locator('#send_textarea').fill('沿着山路慢慢走。\n听她说灯塔的故事。\n等一阵晚风。\n再去镇上看看。'));
  await step('composer-shrink',() => page.locator('#send_textarea').fill('走慢一点吧。'));
  await step('light-theme',() => page.evaluate(() => {document.activeElement.blur();applyTheme('light');}),1200);
  await step('dark-theme',() => page.evaluate(() => applyTheme('dark')),1200);
  await cdp.send('Page.stopScreencast');
  await cdp.detach();
  assert(frames.length > 10,'motion preview must contain captured browser frames');
  const duration = (Date.now()-started)/1000, fps = 30;
  const encoder = spawn(process.env.FFMPEG_PATH || 'ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-i','pipe:0','-an','-c:v','libx264','-preset','fast','-crf',20,'-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-pix_fmt','yuv420p','-movflags','+faststart',path.join(output,'motion-preview.mp4')],{windowsHide:true});
  let encodingError = '';
  encoder.stderr.on('data',data => {encodingError += data;});
  const completed = once(encoder,'close');
  let frameIndex = 0;
  for (let index = 0; index < Math.ceil(duration*fps); index++) {
    while (frameIndex+1 < frames.length && frames[frameIndex+1].time-frames[0].time <= index/fps) frameIndex++;
    if (!encoder.stdin.write(frames[frameIndex].bytes)) await once(encoder.stdin,'drain');
  }
  encoder.stdin.end();
  const [code] = await completed;
  assert.strictEqual(code,0,encodingError);
  assert.deepStrictEqual(errors,[]);assert.deepStrictEqual(nativeDialogs,[]);
  fs.writeFileSync(path.join(output,'timeline.json'),JSON.stringify({device:device.id,fixtureData:true,environment:'Local Chromium screencast; encoded at 30 fps, not a device performance measurement',duration,capturedFrames:frames.length,timeline,errors,nativeDialogs},null,2));
  console.log(JSON.stringify({output,video:'motion-preview.mp4',duration,capturedFrames:frames.length,pageErrors:errors.length,nativeDialogs:nativeDialogs.length}));
}

function visualWheelDocument(title,statCount,wheelCount,ending) {
  const names = ['天赋','努力','经验值','成长消耗','装备倍率','战斗经验倍率','情报相性倍率','敌方战斗力','伤势','精神压力','高专信任','咒力总量'];
  const stats = Array.from({length:statCount},(_,index) => ({id:'s' + index,name:names[index] || '属性' + (index + 1),initial:index === 7 ? 260000 : index === 9 ? -7 : index === 2 ? 75 : (index % 5) * 3}));
  if (statCount > 4) stats.splice(4,0,{id:'score',name:'综合评价',initial:0,derived_formula:'s0 * 1200 + s1 * 800'});
  const effect = (index,step) => statCount ? [{stat_id:'s0',delta:1 + (index % 2)},{stat_id:'s' + Math.min(statCount - 1,1),delta:2.5},...(statCount > 9 ? [{stat_id:'s7',delta:12345 * (step + 1)},{stat_id:'s9',delta:-3}] : [])] : [];
  const wheels = Array.from({length:wheelCount},(_,step) => ({id:'w' + step,name:['入场时期','出身','术式','战斗','结局'][step % 5],description:'这一轮决定角色在这个阶段的走向。',default_next_wheel_id:step + 1 < wheelCount ? 'w' + (step + 1) : ending ? '' : 'w0',
    options:['死灭回游时期','涩谷事变之后','京都姐妹校交流会','百鬼夜行前夜'].map((label,index) => ({id:'o' + index,label,weight:[3,2,1,0.05][index],note:index % 2 ? '' : '角色以此为起点展开这一段经历，结果会写进人物志。',stat_effects:effect(index,step)}))}));
  return {type:'meme-auto-wheel-config',version:1,title,description:'转动每一轮，由结果共同写成这一次人生。',start_wheel_id:'w0',stats,wheels};
}

async function openVisualWheelGame(document,spins,patch) {
  await clearSurfaces();
  await page.evaluate(({document,spins,patch}) => {
    const scheme = YeyuWheelScheme.normalizeScheme(document);
    let progress = YeyuWheelScheme.createProgress(scheme,() => .3);
    for (let index = 0; index < spins && progress.currentWheelId; index++) {
      const wheel = YeyuWheelScheme.wheelById(scheme,progress.currentWheelId);
      progress = YeyuWheelScheme.commitSpin(scheme,progress,wheel.options[index % wheel.options.length].id,() => .3).progress;
    }
    Object.assign(progress,patch || {});
    const item = {id:'visual-' + document.title,document,progress};
    D.wheelSchemes = [item];
    openWheelSchemeGame(item);
  },{document,spins,patch});
}

async function captureWheelGameStates() {
  const many = visualWheelDocument('咒术转盘2威力加强版',35,3,false), huge = visualWheelDocument('百项数值压力方案',120,3,false);
  const few = visualWheelDocument('单轮盘小方案',2,1,false), none = visualWheelDocument('无数值方案',0,2,false), ending = visualWheelDocument('会结束的方案',12,2,true);
  const reasoning = ['这是一个转盘结果生成任务。我需要根据详细的转盘记录，生成一个完整的角色故事。','','让我先梳理关键信息：','- 入场时期：死灭回游时期','- 出身：羂索实验地点','- 身份：普通人→强制觉醒'].join('\n');
  const opening = '《涩谷的余烬》\n\n他在死灭回游开始的那个夜里醒来';
  for (const theme of ['dark','light']) {
    await page.evaluate(theme => applyTheme(theme),theme);
    await openVisualWheelGame(many,7); await capture(theme + '-wheel-active');
    await page.evaluate(() => toggleWheelSchemeStats()); await capture(theme + '-wheel-active-expanded');
    await openVisualWheelGame(huge,3); await page.evaluate(() => toggleWheelSchemeStats());
    await page.evaluate(() => { const ledger = document.querySelector('#wheel-game-stats .wheel-game-ledger'); ledger.scrollTop = ledger.scrollHeight / 2; }); await capture(theme + '-wheel-120-expanded');
    await openVisualWheelGame(few,2); await capture(theme + '-wheel-few');
    await openVisualWheelGame(none,1); await capture(theme + '-wheel-no-stats');
    await openVisualWheelGame(ending,2,{pendingBiography:true});
    await page.evaluate(reasoning => { _wheelSchemeBusy = true; renderWheelSchemeGame(); paintWheelSchemeBiographyProgress({content:'',reasoning}); },reasoning);
    await capture(theme + '-wheel-biography-thinking');
    await page.locator('#wheel-game-biography-live-reasoning summary').click(); await capture(theme + '-wheel-biography-thinking-open');
    await page.locator('#wheel-game-biography-live-reasoning summary').click();
    await page.evaluate(({reasoning,opening}) => paintWheelSchemeBiographyProgress({content:opening + '。',reasoning}),{reasoning,opening});
    await capture(theme + '-wheel-biography-writing');
    await page.evaluate(() => { _wheelSchemeBusy = false; resetWheelSchemeBiographyDraft(); });
    await openVisualWheelGame(ending,2,{biography:opening + '，手里只剩一枚写着陌生名字的护符。\n\n此后的每一转，都把他推向更深的夜。',status:'finished'});
    await capture(theme + '-wheel-finished');
    await openVisualWheelGame(ending,2,{pendingBiography:true,biographyError:'到了长度上限，人物志还没开始写。到侧栏「转盘 → 转盘设置」调大「人物志长度上限」再重新生成；还不行，就在「设置 → 任务模型」给「转盘方案人物志」换个模型。'}); await capture(theme + '-wheel-failed');
    await openVisualWheelGame(many,3,{currentWheelId:'',automaticError:'loop'}); await capture(theme + '-wheel-automatic-error');
    await openVisualWheelGame(many,7); await page.evaluate(() => { WHEEL_SCHEME_REST_MS = 6000; spinWheelScheme(); }); await page.locator('.wheel-game-stage-card.is-settled').waitFor(); await capture(theme + '-wheel-spin-result');
  }
}

// Seed richer realistic multi-item state used by extended dark & light captures.
async function seedRichExtendedFixture() {
  await page.evaluate(async () => {
    const image = window.visualImage;
    const mainChar = D.characters[0];
    mainChar.alternate_greetings = [
      '风吹过书页，她抬起头向你微笑。窗外的海雾正慢慢散开，远处灯塔的白墙在日光下格外清晰。',
      '晚归的船只正在驶向港口，码头的铃声响了三下，她提着一盏防风煤油灯站在石阶尽头。',
      '“你比约定晚了一刻钟，不过茶刚好泡开。”她把两只瓷杯推到木桌中央，顺手合上了潮湿的航海日志。'
    ];
    mainChar.system_prompt = '保持克制细腻的叙事节奏，对话自然贴近人物身份，不要替用户做决定。';
    mainChar.post_history_instructions = '回复结尾留出自然的互动空间，优先描写环境细节与人物微表情。';
    mainChar.importMeta = {container:'png',spec:'chara_card_v3',sourceName:'linjian_laixin_v3.png',importedAt:Date.now() - 86400000 * 3,creator:'山海手记',characterVersion:'2.4.1'};
    const char2 = {
      id:'workflow-char-2',
      name:'维斯佩拉学院·星象观测塔值夜生艾琳娜（长名溢出测试）',
      description:'学院高塔里的星象记录员，掌握着古老星图与禁书目录。',
      personality:'冷静、敏锐，带一点书卷气的讽刺。',
      scenario:'冬夜的观测塔顶层，天文钟刚刚敲响十一点。',
      first_mes:'“观测记录不允许涂改——如果你只是来借火炉，请坐到铜仪那边。”',
      avatar_image:image,
      background_image:image,
      tags:['奇幻','学院','长线剧情','悬疑'],
      scriptsEnabled:false
    };
    const risuChar = {
      id:'workflow-risu-char',
      name:'白银之城 · 晨雾纪事',
      description:'Risu 格式角色卡，含演出选项与开场引导问卷。',
      personality:'沉静而谨慎的城市向导。',
      scenario:'晨雾笼罩的白银城南门。',
      first_mes:'城门刚刚开启，石板路上还带着夜雨的水汽。',
      avatar_image:image,
      background_image:image,
      tags:['Risu','奇幻','群像'],
      importMeta:{container:'charx',sourceName:'silver_city.charx'},
      extensions:{
        risuai:{
          toggles:[
            'section_story=剧情与叙事=divider',
            'cap_story=这些选项仅作用于当前对话，切换后从下一轮生效。=caption',
            'strict_world=严格遵循城邦律法与货币换算=check',
            'narration_style=叙述视角与语调=select=第三人称克制,第二人称沉浸,史诗编年体',
            'scene_tag=当前常驻天气标签（留空随剧情变化）=text',
            'extra_notes=额外演出备注=textarea',
            'grp_combat=战斗与检定细节=group',
            'dice_show=在回复末尾展示暗骰与检定结果=check',
            'injury_track=开启伤势与体力长期追踪=check',
            'grp_combat=grp_combat=groupEnd'
          ].join('\n'),
          onboarding:{
            enabled:true,
            mode:'questionnaire',
            title:'抵达白银之城前的准备',
            description:'回答以下问题会写入本段对话的初始变量，决定你在城邦中的身份、随身物件与第一夜的落脚处。',
            questions:[
              {varName:'origin',type:'single',required:true,title:'你的来历',description:'将影响城门守卫与酒馆老板对你的第一印象。',options:[{label:'南境商队护卫',value:'guard'},{label:'游学星象学者',value:'scholar'},{label:'失落的旧贵族后裔',value:'noble'}]},
              {varName:'supplies',type:'multiple',required:false,title:'行囊里随身携带的物件',description:'可同时勾选多项。',options:[{label:'褪色的银质徽章',value:'badge'},{label:'半本密码手记',value:'notebook'},{label:'防风火折与干粮',value:'rations'},{label:'一封未拆封的推荐信',value:'letter'}]},
              {varName:'alias',type:'text',required:true,title:'你在入城名册上登记的化名',placeholder:'例如：灰鸦、林栖'}
            ]
          }
        }
      }
    };
    D.characters = [mainChar, char2, risuChar];
    D.currentCharId = mainChar.id;

    D.personas = [
      {id:'workflow-persona',name:'远行者',desc:'喜欢旅行与记录沿途的故事，随身带着一只磨旧的皮面笔记本与便携指南针。',avatar_image:image,boundCharIds:[]},
      {id:'workflow-persona-2',name:'星象学会外派调查员（长名称人格展示测试）',desc:'受学院委托前往边境调查古塔异象的年轻调查员，熟悉星图与基础炼金术。',avatar_image:image,boundCharIds:['workflow-char-2']},
      {id:'workflow-persona-3',name:'无名旅人',desc:'沉默寡言的过客。',avatar_image:'',boundCharIds:[]}
    ];
    D.activePersonaId = 'workflow-persona';

    // Multiple sessions including a branch session and rich messages (thinking, swipes, turn stats, branch return card)
    const now = Date.now();
    const mainSession = D.chats[mainChar.id].sessions[0];
    mainSession.msgs = [
      {role:'assistant',seq:1,ts:now - 86400000 - 3600000,content:mainChar.first_mes,swipes:[mainChar.first_mes,'风吹过书页，她抬起头向你微笑。','晚归的船只正在驶向港口。'],swipe_id:0},
      {role:'user',seq:2,ts:now - 86400000 - 3000000,content:'我们走慢一点吧。想听你说说，那座灯塔的故事。【语气温和，顺便观察她手里提着的旧书包】'},
      {role:'assistant',seq:3,ts:now - 3600000,reasoning:'先回应用户放慢脚步的提议，再自然引出灯塔守夜人与书包里海图的细节，保持安静温润的氛围。',reasoningDurationMs:4200,
        content:'“好呀。”她把步子放慢，与你并肩，肩上的帆布包随着步伐轻轻晃了一下，露出一截卷边的旧海图。\n\n（雨后的松针味道混着海风扑面而来）\n\n灯塔已经亮了很多年，每当有人晚归，就会循着那束光找到回家的路。**守塔的老先生去年冬天搬去了南岸**，现在由镇上的年轻人轮流照看。',
        swipes:[
          '“好呀。”她把步子放慢，与你并肩，肩上的帆布包随着步伐轻轻晃了一下，露出一截卷边的旧海图。\n\n（雨后的松针味道混着海风扑面而来）\n\n灯塔已经亮了很多年，每当有人晚归，就会循着那束光找到回家的路。**守塔的老先生去年冬天搬去了南岸**，现在由镇上的年轻人轮流照看。',
          '“嗯，山路湿滑，确实该慢些。”她顺手扶了扶肩带，指向雾气尽头若隐若现的白塔。',
          '“那座灯塔比镇上大多数房子都要老。”她轻声说着，鞋尖避开积水。'
        ],
        swipe_id:0,
        worldBookMetrics:{
          details:[
            {id:'wb-1',name:'旧灯塔',status:'activated',reason:'命中关键词「灯塔」'},
            {id:'wb-2',name:'灯塔镇潮汐表与航道守则',status:'recursive',reason:'由「旧灯塔」递归激活'},
            {id:'wb-3',name:'海雾季风俗',status:'sticky',reason:'持续保持中（剩余 2 轮）'},
            {id:'wb-4',name:'港口旧货市场',status:'cooldown',reason:'冷却剩余 3 轮'},
            {id:'wb-5',name:'南岸造船厂设定集',status:'budget-dropped',reason:'超出 2048 Token 预算'}
          ]
        }
      },
      {role:'system',seq:4,ts:now - 1800000,kind:'branch_return',branchReturn:{branchName:'支线 · 旧书店避雨',sourceCount:6,mode:'summary_only'},content:'在支线「旧书店避雨」中，你们躲进码头旁的旧书店，翻出了三十年前灯塔修缮时的手绘草图，并发现扉页留有神秘的缩写签名。'},
      {role:'user',seq:5,ts:now - 600000,content:'书包里那张卷边的海图，是不是就标着旧航道的位置？'},
      {role:'assistant',seq:6,ts:now - 300000,content:'她微微一怔，低头看了一眼半露出来的羊皮纸角，忍不住笑起来。\n\n“被你发现了。这是镇志馆借出来的复印本，上面记着三处已经废弃的暗礁浮标。等走到灯塔下面的避风亭，我摊开给你看。”',
        swipes:[
          '她微微一怔，低头看了一眼半露出来的羊皮纸角，忍不住笑起来。\n\n“被你发现了。这是镇志馆借出来的复印本，上面记着三处已经废弃的暗礁浮标。等走到灯塔下面的避风亭，我摊开给你看。”',
          '“眼力真好。”她拍了拍帆布包，“等雨彻底停了，我们在石阶上摊开看吧。”'
        ],
        swipe_id:1,
        worldBookMetrics:{
          details:[
            {id:'wb-1',name:'旧灯塔',status:'activated',reason:'命中关键词「灯塔」'},
            {id:'wb-2',name:'灯塔镇潮汐表与航道守则',status:'recursive',reason:'由「旧灯塔」递归激活'},
            {id:'wb-3',name:'海雾季风俗',status:'sticky',reason:'持续保持中（剩余 2 轮）'},
            {id:'wb-4',name:'港口旧货市场',status:'cooldown',reason:'冷却剩余 3 轮'},
            {id:'wb-5',name:'南岸造船厂设定集',status:'budget-dropped',reason:'超出 2048 Token 预算'}
          ]
        }
      }
    ];
    mainSession.nextMessageSeq = 7;
    mainSession.storyDirection = {
      longTerm:'两人沿着山径前往灯塔镇，逐步揭开旧海图背后三十年前失踪商船的真相，关系在旅途中缓慢升温。',
      queue:[
        {id:'sd-1',text:'在避风亭展开旧海图，核对暗礁浮标与老守塔人留下的笔记。',budget:2},
        {id:'sd-2',text:'傍晚抵达灯塔镇旅馆，偶遇知道当年往事的退休引水员。',budget:3},
        {id:'sd-3',text:'夜里海雾骤起，两人决定先去码头确认钟楼信号灯。',budget:2}
      ]
    };
    const branchSession = createBlankSession('支线 · 旧书店避雨与海图草图调查（长会话名测试）','workflow-branch-session');
    branchSession.parentSessionId = mainSession.id;
    branchSession.branchFromSeq = 3;
    branchSession.msgs = [{role:'assistant',seq:1,ts:now - 7200000,content:'雨又大了些，你们推开了旧书店挂着铜铃的木门。'}];
    const session3 = createBlankSession('冬夜港口重逢','workflow-session-3');
    session3.msgs = [{role:'assistant',seq:1,ts:now - 86400000 * 5,content:'码头的铁链在寒风里轻轻碰撞。'}];
    D.chats[mainChar.id].sessions = [mainSession, branchSession, session3];

    // Rich memory entries
    const store = ensureSessionMemoryStore(mainSession);
    store.historySummary = {
      text:'你们在雨后的山路相遇，决定放慢脚步一同前往灯塔镇。途中她提到旧灯塔由镇上年轻人轮流照看，并在旧书店避雨时找到了三十年前的修缮手绘图与神秘缩写签名。',
      active:true,startSeq:1,endSeq:4,updatedAt:now - 1200000
    };
    store.longTermEntries = [
      memoryV5NormalizeLongTerm({id:'visual-memory-1',type:'relationship_change',content:'你们约定放慢脚步，一起听完灯塔的故事，彼此间的戒备明显消散。',importance:4,confidence:.92,subject:'远行者',object:'林间来信',sourceStartSeq:1,sourceEndSeq:3,origin:'manual'},mainSession.id),
      memoryV5NormalizeLongTerm({id:'visual-memory-2',type:'character_fact',content:'她随身携带的帆布包里装着从镇志馆借出的旧海图复印本，标注着三处已废弃的暗礁浮标。',importance:5,confidence:.95,subject:'林间来信',object:'旧海图复印本',sourceStartSeq:3,sourceEndSeq:6,origin:'auto'},mainSession.id),
      memoryV5NormalizeLongTerm({id:'visual-memory-3',type:'key_event',content:'旧书店避雨时在三十年前灯塔修缮草图扉页发现了神秘的缩写签名「E.V.」。',importance:4,confidence:.85,subject:'旧书店',object:'灯塔修缮草图',sourceStartSeq:4,sourceEndSeq:4,origin:'auto'},mainSession.id),
      memoryV5NormalizeLongTerm({id:'visual-memory-4',type:'character_fact',content:'老守塔人去年冬天已搬到南岸居住，目前由镇上年轻人轮班值守。',importance:3,confidence:.78,subject:'老守塔人',object:'旧灯塔',sourceStartSeq:3,sourceEndSeq:3,origin:'auto',disabled:true},mainSession.id)
    ];

    // Rich worldbook categories & entries
    D.worldBook.categories = [
      {
        id:'visual-worldbook',name:'灯塔镇风物志',global:true,
        entries:[
          {id:'wb-e1',name:'旧灯塔',keys:['灯塔','白塔','守塔人'],content:'灯塔坐落在镇北的山崖上，入夜后会为归航的船只点灯。塔身由白色条石砌成，底层保存着历任守塔人的航海日志。',enabled:true,position:'after_char',order:100,probability:100,useProbability:true},
          {id:'wb-e2',name:'潮汐与雾季航道守则（常驻设定）',keys:[],constant:true,content:'每年秋末至初春海雾频繁，所有入港船只须听从钟楼三长一短的雾笛信号。',enabled:true,position:'before_char',order:120,probability:100},
          {id:'wb-e3',name:'南岸废弃暗礁浮标档案',keys:['暗礁','浮标','海图','旧航道'],secondary_keys:['沉船','商船'],selective:true,content:'三十年前「海燕号」商船在三号暗礁附近失联后，旧航道被正式封闭。',enabled:true,vectorized:true,position:'at_depth',depth:4,order:90,sticky:3,cooldown:2},
          {id:'wb-e4',name:'未启用的港口旧货摊草稿',keys:['旧货','古董'],content:'仅用于支线探索时启用。',enabled:false,position:'after_char',order:50}
        ]
      },
      {
        id:'visual-worldbook-2',name:'维斯佩拉学院与星象学派设定集（长分类名测试）',global:false,charIds:['workflow-char-2'],
        entries:[
          {id:'wb-e5',name:'观测塔夜巡制度',keys:['观测塔','星象','夜巡'],content:'每晚十点后非值夜生不得进入顶层铜仪大厅。',enabled:true,position:'after_char',order:100}
        ]
      },
      {
        id:'visual-worldbook-3',name:'暂未启用的通用奇幻货币与历法',global:false,charIds:[],
        entries:[
          {id:'wb-e6',name:'银币与铜徽换算',keys:['银币','铜徽'],content:'一枚白银铸币可兑换十二枚铜徽。',enabled:true,position:'after_char',order:80}
        ]
      }
    ];
    D.worldBook.globalCategoryIds = ['visual-worldbook'];

    // Multiple providers + detected models + image source + speech + regex + QR
    D.settings.providers = [
      {id:'prov-main',name:'主力中转（DeepSeek / Claude）',protocol:'openai',apiUrl:'https://api.example.com/v1',apiKey:'sk-demo',model:'deepseek-chat',models:['deepseek-chat','deepseek-reasoner','claude-sonnet-4-6','gemini-2.5-pro']},
      {id:'prov-claude',name:'Anthropic 直连',protocol:'anthropic',apiUrl:'https://api.anthropic.com/v1',apiKey:'sk-ant-demo-key',model:'claude-sonnet-4-6',models:['claude-sonnet-4-6','claude-opus-4-6']},
      {id:'prov-grok',name:'Grok 订阅',protocol:'grok-subscription',apiUrl:'',apiKey:'',model:'grok-4',models:['grok-4','grok-3']}
    ];
    D.settings.activeProviderId = 'prov-main';
    D.settings.imageSources = [{id:'img-src-1',name:'主力生图接口',type:'openai',format:'openai',apiUrl:'https://api.example.com/v1',apiKey:'sk-img-demo',model:'gpt-image-1',aspectRatio:'3:4',size:'1024x1536',count:2,promptMode:'desensitize'}];
    D.settings.activeImageSourceId = 'img-src-1';
    if (typeof loadSettings === 'function') loadSettings();
    D.settings.regexScripts = [
      {id:'visual-global-regex-1',name:'整理多余空行与首尾空格',findRegex:'/\\n{3,}/g',replaceString:'\\n\\n',enabled:true,targetAssistant:true,applyDisplay:true},
      {id:'visual-global-regex-2',name:'隐藏临时状态标签（长脚本名称排版检查）',findRegex:'/<status>[\\s\\S]*?<\\/status>/g',replaceString:'',enabled:true,targetAssistant:true,applyDisplay:true,applySend:true},
      {id:'visual-global-regex-3',name:'无效正则错误示例',findRegex:'[unclosed',replaceString:'',enabled:true,targetAssistant:true,applyDisplay:true},
      {id:'visual-global-regex-4',name:'已关闭的英文引号替换',findRegex:'/"([^"]+)"/g',replaceString:'“$1”',enabled:false,targetAssistant:true,applyDisplay:true}
    ];
    qrImportJson({name:'旅途快捷栏',qrList:[
      {id:1,label:'打个招呼',message:'/echo 你好',title:'显示问候',isHidden:false},
      {id:2,label:'查看背包与海图状态',message:'/echo 检查行囊',title:'查看随身物品',automationId:'check_bag',isHidden:false},
      {id:3,label:'隐藏自动化触发项',message:'/echo 自动触发',automationId:'auto_intro',isHidden:true}
    ]});
    qrImportJson({name:'战斗与探索常用指令',qrList:[
      {id:10,label:'观察四周环境',message:'我环顾四周，留意细微动静。',isHidden:false},
      {id:11,label:'推进时间到傍晚',message:'【将时间推进至傍晚】',isHidden:false}
    ]});
    D.settings.quickReply = D.settings.quickReply || {};
    D.settings.quickReply.enabled = true;
    D.settings.quickReply.globalSetNames = ['旅途快捷栏'];

    // Wheel schemes (multiple)
    const wheelDoc2 = JSON.parse(JSON.stringify(D.wheelSchemes[0].document));
    wheelDoc2.title = '边境异闻录 · 多结局人生转盘（长方案名测试）';
    D.wheelSchemes = [
      D.wheelSchemes[0],
      {id:'visual-wheel-2',document:wheelDoc2,progress:YeyuWheelScheme.createProgress(YeyuWheelScheme.normalizeScheme(wheelDoc2),() => .6)}
    ];

    // Expression assets on main character
    if (typeof YeyuExpressionAssets !== 'undefined') {
      mainChar.extensions = mainChar.extensions || {};
      mainChar.extensions.yeyu = mainChar.extensions.yeyu || {};
      mainChar.extensions.yeyu.expressions = {
        visible:true,vnMode:false,height:28,position:'right',group:'',fallback:'neutral',autoClassify:false,
        bindings:[
          {label:'neutral',group:'',source:image,name:'默认神情'},
          {label:'happy',group:'',source:image,name:'微笑'},
          {label:'surprised',group:'',source:image,name:'微怔'}
        ]
      };
      mainChar.extensions.yeyu.assets = [
        {name:'lighthouse_dusk.png',source:image,kind:'image'},
        {name:'harbor_map.png',source:image,kind:'image'}
      ];
    }

    // Character gallery images
    mainChar.media_assets = [
      {id:'gal-1',name:'灯塔黄昏.png',kind:'image',mime:'image/png',dataUrl:image},
      {id:'gal-2',name:'山径海雾.png',kind:'image',mime:'image/png',dataUrl:image},
      {id:'gal-3',name:'港口夜景（长文件名测试）.png',kind:'image',mime:'image/png',dataUrl:image}
    ];

    // Data bank attachments
    if (typeof dataBankAdd === 'function') {
      try {
        await dataBankAdd(dataBankCurrent(), 'chat', '灯塔镇三十年前修缮日志.txt', '1996年冬，灯塔外墙加固记录。守塔人 E.V. 曾记录南岸三号浮标偏移。');
        await dataBankAdd(dataBankCurrent(), 'chat', '白银城南门关税条例与商队通行细则（长文件名测试）.md', '# 通行细则\n入城商队须在钟楼鸣响前完成登记。');
      } catch {}
    }

    // Recycle bin items
    if (window.YeyuRepository && typeof window.YeyuRepository.save === 'function') {
      try {
        const nowTs = Date.now();
        await window.YeyuRepository.save(D, {
          recycle:{
            put:[
              recycleBinPut('character','旧版 · 雾港守夜人（更新前备份）',{chats:3,version:true,deletedAt:nowTs - 86400000 * 2},{characters:[{id:'rec-c1',name:'雾港守夜人'}]}),
              recycleBinPut('chat','雨夜码头对话存档',{charName:'林间来信',messages:24,deletedAt:nowTs - 86400000 * 5},{chats:{}}),
              recycleBinPut('worldbook','旧版世界书草稿（已合并）',{entries:12,deletedAt:nowTs - 86400000 * 11},{category:{id:'rec-w1',name:'旧版世界书草稿'}}),
              recycleBinPut('preset','测试用短回复提示词预设',{deletedAt:nowTs - 86400000 * 18},{preset:{name:'测试用短回复提示词预设'}})
            ]
          }
        });
      } catch {}
    }

    // Add a second completion preset & an embedded task on current preset for testing preset picker + task panel
    if (Array.isArray(D.settings.completionPresets) && D.settings.completionPresets.length < 2) {
      const base = JSON.parse(JSON.stringify(D.settings.completionPresets[0]));
      base.id = 'preset-literary-demo';
      base.name = '细腻文学慢热预设（含长名称截断测试）';
      D.settings.completionPresets.push(base);
    }

    updateChatUI(); renderChat(); renderCharList(); renderPersonaList(); renderWBSidebar(); renderWheelSchemeLibrary();
    applyCharBackground(mainChar); await updateTokensBar(mainChar); scrollChatToBottomAfterRender();
  });
  await page.waitForTimeout(300);
}

async function captureExtendedSuite(prefix, theme, half) {
  await page.evaluate(t => { applyTheme(t); }, theme);
  await clearSurfaces();

  if (!half || half === 'a') {

  // 1. Chat states: bubble actions + more menu, immersive + actions + more menu, banners + QR bar
  await page.evaluate(() => {
    D.settings.messageStyle = 'bubble';
    applyMessageStyle();
    renderChat();
    renderQuickReplyBar();
    scrollChatToBottomAfterRender();
  });
  await page.evaluate(() => toggleMessageActions(2));
  await capture(prefix + '-chat-bubble-actions');
  await page.evaluate(() => {
    const moreBtn = document.querySelector('.msg[mesid="2"] .msg-more-btn');
    if (moreBtn) moreBtn.click();
    else if (typeof toggleMessageMore === 'function') toggleMessageMore(2);
  });
  await capture(prefix + '-chat-bubble-more');
  await page.evaluate(() => {
    const think = document.querySelector('.msg[mesid="2"] .think-block');
    if (think) think.open = true;
    closeMessageMore();
    toggleMessageActions(2);
  });
  await capture(prefix + '-chat-think-and-branch');

  // Banners (storage health + stream draft recovery)
  await page.evaluate(() => {
    const health = document.getElementById('storage-health-banner');
    if (health) health.hidden = false;
    const char = getChar(), sess = char && getActiveSession(char.id);
    if (char && sess && typeof renderStreamDraftRecovery === 'function') {
      _streamDraftsLoaded = true;
      _streamDrafts = [{
        draftId: 'visual-draft-1',
        charId: char.id,
        sessionId: sess.id,
        text: '雨声渐歇，灯塔的光束扫过湿润的石阶。她把伞靠在避风亭柱旁，轻轻展开那张从镇志馆借来的旧海图……',
        receivedChars: 186,
        updatedAt: Date.now() - 45000,
        baseHash: typeof streamDraftBaseHash === 'function' ? streamDraftBaseHash(sess) : '',
        stopReason: 'network_error',
        state: 'interrupted'
      }];
      renderStreamDraftRecovery(char, sess);
    }
  });
  await capture(prefix + '-chat-banners');
  await clearSurfaces();

  // Immersive mode + message actions
  await page.evaluate(() => {
    D.settings.messageStyle = 'immersive';
    applyMessageStyle();
    renderChat();
    scrollChatToBottomAfterRender();
  });
  await capture(prefix + '-chat-immersive');
  await page.evaluate(() => toggleMessageActions(5));
  await capture(prefix + '-chat-immersive-actions');
  await page.evaluate(() => {
    D.settings.messageStyle = 'bubble';
    applyMessageStyle();
    renderChat();
  });

  // 2. Chat popovers: Session manager, Chat tools, Reading navigation (default + search), Audio player (populated)
  await clearSurfaces();
  await page.evaluate(() => toggleSessionManager());
  await capture(prefix + '-popover-sessions');
  await clearSurfaces();
  await page.evaluate(() => toggleChatTools());
  await capture(prefix + '-popover-tools');
  await clearSurfaces();
  await page.evaluate(() => toggleChatNavigation());
  await capture(prefix + '-popover-nav');
  await page.locator('#chat-anchor-search').fill('灯塔');
  await page.waitForTimeout(300);
  await capture(prefix + '-popover-nav-search');
  await clearSurfaces();
  await page.evaluate(() => {
    const bgm = tavernAudioRuntime('bgm'), amb = tavernAudioRuntime('ambient');
    bgm.src = 'ui-fixture:forest'; bgm.title = '林间晚风 · 钢琴与雨声变奏曲（长曲名测试）';
    amb.src = 'ui-fixture:rain'; amb.title = '山崖夜雨与海浪环境音';
    _cardBgmPanelOpen = true; refreshCardBgmUi();
  });
  await capture(prefix + '-popover-audio');

  // 3. Sidebar 4 tabs (with expanded management actions) + About modal
  await clearSurfaces();
  await page.evaluate(() => {
    openSidebarTab('chars');
    const firstMore = document.querySelector('#char-list .char-item details, #char-list details');
    if (firstMore) firstMore.open = true;
    const expandBtn = document.querySelector('#char-list .item-more-btn, #char-list [aria-expanded="false"]');
    if (expandBtn) expandBtn.click();
  });
  await capture(prefix + '-sidebar-chars');
  await page.evaluate(() => {
    openSidebarTab('personas');
    const expandBtn = document.querySelector('#persona-list [aria-expanded="false"]');
    if (expandBtn) expandBtn.click();
  });
  await capture(prefix + '-sidebar-personas');
  await page.evaluate(() => {
    openSidebarTab('worldbook');
    const expandBtn = document.querySelector('#wb-sidebar-list [aria-expanded="false"]');
    if (expandBtn) expandBtn.click();
  });
  await capture(prefix + '-sidebar-worldbook');
  await page.evaluate(() => {
    openSidebarTab('wheels');
    const expandBtn = document.querySelector('#wheel-scheme-list [aria-expanded="false"]');
    if (expandBtn) expandBtn.click();
  });
  await capture(prefix + '-sidebar-wheels');
  await modal(prefix + '-about', () => {
    openAboutDialog();
    setAboutUpdateStatus('当前已是最新版本（v0.9.12），发布时间 2026-12-28。');
  }, '#about-modal.open');

  // 4. Settings Home all 4 tabs (including MVU in 扩展)
  await destination(prefix + '-settings-home-model', 'settings', () => pageDeck('settings-modal').show(0, true));
  await destination(prefix + '-settings-home-content', 'settings', () => pageDeck('settings-modal').show(1, true));
  await destination(prefix + '-settings-home-appearance', 'settings', () => {
    pageDeck('settings-modal').show(2, true);
    document.getElementById('s-message-style').value = 'immersive';
    document.getElementById('s-message-style').dispatchEvent(new Event('change',{bubbles:true}));
  });
  await destination(prefix + '-settings-home-extensions', 'settings', () => {
    pageDeck('settings-modal').show(3, true);
    const host = document.getElementById('extensions_settings2');
    host.innerHTML = window.__extensionPanel;
    host.querySelectorAll('.inline-drawer-toggle').forEach(node => node.click());
  });
  await page.evaluate(() => {
    const leaf = document.querySelector('#rm_extensions_block');
    if (leaf) leaf.scrollTop = leaf.scrollHeight * 0.45;
  });
  await capture(prefix + '-settings-home-extensions-mid');
  await page.evaluate(() => {
    const leaf = document.querySelector('#rm_extensions_block');
    if (leaf) leaf.scrollTop = leaf.scrollHeight;
  });
  await capture(prefix + '-settings-home-extensions-mvu-end');
  await page.evaluate(() => {
    const host = document.getElementById('extensions_settings2');
    if (host) host.replaceChildren();
    const styleSel = document.getElementById('s-message-style');
    if (styleSel) { styleSel.value = 'bubble'; styleSel.dispatchEvent(new Event('change',{bubbles:true})); }
  });

  // 5. All missing & scrolled Settings subpages
  // st-api scrolled + Grok provider
  await destination(prefix + '-settings-api-bottom', 'settings', () => {
    openSettingsSection('api', true);
    revealSettingsField('s-model');
    const res = document.getElementById('api-model-results');
    if (res) {
      res.style.display = '';
      res.innerHTML = '<button type="button" class="btn sm">deepseek-chat</button><button type="button" class="btn sm">deepseek-reasoner</button><button type="button" class="btn sm">claude-sonnet-4-6</button>';
    }
    const body = document.querySelector('#st-api .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await destination(prefix + '-settings-api-grok', 'settings', () => {
    openSettingsSection('api', true);
    const sel = document.getElementById('s-provider-select');
    if (sel) { sel.value = 'prov-grok'; selectProviderForEditing(); }
  });
  await destination(prefix + '-settings-params-bottom', 'settings', () => {
    openSettingsSection('params', true);
    const body = document.querySelector('#st-params .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await destination(prefix + '-settings-routes-open', 'settings', () => {
    openSettingsSection('routes', true);
    const firstRoute = document.querySelector('#s-model-routes details.field-row');
    if (firstRoute) firstRoute.open = true;
  });
  await destination(prefix + '-settings-retrieval', 'settings', () => {
    openSettingsSection('retrieval', true);
    revealSettingsField('s-embedding-api-url');
  });
  await page.evaluate(() => {
    const body = document.querySelector('#st-retrieval .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await capture(prefix + '-settings-retrieval-bottom');

  await destination(prefix + '-settings-translation-open', 'settings', () => {
    openSettingsSection('translation', true);
    revealSettingsField('s-card-localization-prompt');
    const warn = document.querySelector('[data-prompt-constraint-warning="cardLocalization"]');
    if (warn) warn.hidden = false;
    const body = document.querySelector('#st-translation .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  });

  // st-image empty + configured
  await destination(prefix + '-settings-image-empty', 'settings', () => {
    D.settings.imageSources = [];
    D.settings.activeImageSourceId = '';
    if (typeof loadSettings === 'function') loadSettings();
    openSettingsSection('image', true);
  });
  await destination(prefix + '-settings-image-configured', 'settings', () => {
    D.settings.imageSources = [{id:'img-src-1',name:'主力生图接口',type:'openai',format:'openai',apiUrl:'https://api.example.com/v1',apiKey:'sk-img-demo',model:'gpt-image-1',aspectRatio:'3:4',size:'1024x1536',count:2,promptMode:'desensitize'}];
    D.settings.activeImageSourceId = 'img-src-1';
    if (typeof loadSettings === 'function') loadSettings();
    openSettingsSection('image', true);
    revealSettingsField('image-source-prompt-mode');
  });
  await page.evaluate(() => {
    const body = document.querySelector('#st-image .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await capture(prefix + '-settings-image-bottom');

  // st-speech
  await destination(prefix + '-settings-speech', 'settings', () => {
    openSettingsSection('speech', true);
  });
  await page.evaluate(() => {
    const body = document.querySelector('#st-speech .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await capture(prefix + '-settings-speech-bottom');

  // st-regex populated
  await destination(prefix + '-settings-regex-rich', 'settings', () => {
    openSettingsSection('regex', true);
  });

  // st-qr populated + entry editor open
  await destination(prefix + '-settings-qr-rich', 'settings', () => {
    openSettingsSection('qr', true);
  });
  await page.evaluate(() => {
    qrManagerEdit('旅途快捷栏', '2');
  });
  await page.locator('#qr-entry-modal.open').waitFor({ state: 'visible' });
  await capture(prefix + '-settings-qr-editor');
  await page.evaluate(() => closeModal('qr-entry-modal'));

  // st-bin populated
  await destination(prefix + '-settings-bin', 'settings', () => {
    openSettingsSection('bin', true);
  });
  await page.waitForTimeout(150);
  await capture(prefix + '-settings-bin-loaded');

  // 6. Pickers, Speech Modal, Data Bank, Character Gallery, Prompt Profile Manager & Entry
  await modal(prefix + '-model-picker', () => openModelPicker(), '#model-picker-modal.open');
  await modal(prefix + '-preset-picker', () => { openModal('prompt-manager-modal'); openPresetPicker(); }, '#preset-picker-modal.open');
  await modal(prefix + '-speech-char-modal', () => {
    openSpeechSettings();
    const ov = document.querySelector('#speech-settings-fields input[type="checkbox"]');
    if (ov && !ov.checked) ov.click();
  }, '#speech-settings-modal.open');
  await modal(prefix + '-data-bank', () => { openDataBank(); }, '.data-bank-manager');
  await page.evaluate(() => {
    const body = document.querySelector('.modal-overlay.open .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await capture(prefix + '-data-bank-bottom');
  await modal(prefix + '-character-gallery', () => { openCurrentCharacterGallery(); }, '.character-gallery');
  await modal(prefix + '-prompt-profile-reasoning', () => stscriptOpenPromptProfileManager('reasoning'), '#prompt-profile-manager-modal.open');
  await modal(prefix + '-prompt-profile-system', () => stscriptOpenPromptProfileManager('system'), '#prompt-profile-manager-modal.open');
  await page.evaluate(() => stscriptAddPromptProfile());
  await capture(prefix + '-prompt-profile-entry');

  // 7. Presets deep states (order scrolled + preview, note in-chat, utility scrolled, prompt-entry in-chat)
  await destination(prefix + '-presets-order-preview', 'presets', () => {
    switchCompletionPresetTab('order');
    togglePresetRoundPreview();
  });
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    const leaf = document.querySelector('#prompt-manager-modal .page-leaf:not([inert])');
    if (leaf) leaf.scrollTop = leaf.scrollHeight;
  });
  await capture(prefix + '-presets-order-bottom');
  await destination(prefix + '-presets-note-chat', 'presets', () => {
    switchCompletionPresetTab('note');
    const pos = document.getElementById('pm-author-note-position');
    if (pos) { pos.value = 'chat'; pos.dispatchEvent(new Event('change',{bubbles:true})); }
    document.getElementById('pm-authors-note').value = '当前场景在雨后通往灯塔镇的山径上，注意保持克制细腻的节奏。';
  });
  await destination(prefix + '-presets-utility-bottom', 'presets', () => {
    switchCompletionPresetTab('utility');
    const firstDetails = document.querySelector('#prompt-manager-modal .page-leaf:not([inert]) details.field-row');
    if (firstDetails) firstDetails.open = true;
    const leaf = document.querySelector('#prompt-manager-modal .page-leaf:not([inert])');
    if (leaf) leaf.scrollTop = leaf.scrollHeight;
  });
  await modal(prefix + '-prompt-entry-inchat', () => {
    openModal('prompt-manager-modal');
    addCompletionPresetPrompt();
    const pos = document.getElementById('pm-entry-position');
    if (pos) { pos.value = 'in_chat'; pos.dispatchEvent(new Event('change',{bubbles:true})); }
  }, '#prompt-entry-modal.open');

  // 8. Memory deep states (scrolled list, summary editor, review modal, settings bottom)
  await destination(prefix + '-memory-current-bottom', 'memory', () => {
    pageDeck('memory-manager-modal').show(0, true);
    const leaf = document.querySelector('#memory-manager-modal .page-leaf:not([inert])');
    if (leaf) leaf.scrollTop = leaf.scrollHeight;
  });
  await destination(prefix + '-memory-settings-bottom', 'memory', () => {
    pageDeck('memory-manager-modal').show(1, true);
    const firstDetails = document.querySelector('#memory-manager-modal .page-leaf:not([inert]) details.field-row');
    if (firstDetails) firstDetails.open = true;
    const leaf = document.querySelector('#memory-manager-modal .page-leaf:not([inert])');
    if (leaf) leaf.scrollTop = leaf.scrollHeight;
  });
  await modal(prefix + '-memory-summary-editor', () => editMemoryV5Summary(), '#memory-summary-modal.open');
  await modal(prefix + '-memory-review', () => {
    const char = getChar(), sess = getActiveSession(char.id), store = ensureSessionMemoryStore(sess);
    const review = memoryReviewFromBatch(char, sess, sess.msgs.slice(0, 4), {
      previousSummaryId: store.historySummary.id || '',
      previousSummary: store.historySummary,
      historySummary: {text:'雨后山径同行中，她拿出从镇志馆借出的旧海图复印本，指出三处已废弃的暗礁浮标；两人此前在旧书店避雨时发现了三十年前修缮草图上的神秘缩写「E.V.」。',startSeq:1,endSeq:6},
      truncatedLayers: [{layer:'较早对话',limit:8000}],
      entries: [
        memoryV5NormalizeLongTerm({id:'cand-1',type:'key_event',importance:5,confidence:.94,subject:'远行者',object:'暗礁浮标海图',content:'她约定在避风亭摊开旧海图，一同核对三十年前废弃的三处暗礁浮标位置。'},sess.id),
        memoryV5NormalizeLongTerm({id:'cand-2',type:'relationship_change',importance:5,confidence:.95,subject:'远行者',object:'林间来信',content:'她对你敞开心扉，主动分享镇志馆借出的旧海图，信任感进一步加深。'},sess.id)
      ],
      operations: [
        {candidateIndex:0,action:'create',targetId:''},
        {candidateIndex:1,action:'update',targetId:'visual-memory-1'}
      ]
    });
    openMemoryReview(review);
  }, '#memory-review-modal.open');

  // 9. Character editor scrolled, Worldbook rich states (browse + settings + editor expanded + import batch preview + bind)
  await modal(prefix + '-character-editor-bottom', () => {
    editCharacter(getChar().id);
    document.querySelectorAll('#create-modal details.field-row').forEach((d, i) => { if (i === 0) d.open = true; });
    const meta = document.getElementById('c-card-meta');
    if (meta) { meta.hidden = false; meta.open = true; }
    const body = document.querySelector('#create-modal .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  }, '#create-modal.open');

  await modal(prefix + '-wb-browse-rich', () => {
    openModal('wb-modal');
    toggleWBCategory('visual-worldbook');
  }, '#wb-modal.open');
  await modal(prefix + '-wb-category-settings', () => {
    openModal('wb-modal');
    editWBCategorySettings('visual-worldbook');
  }, '#wb-category-settings-modal.open');
  await modal(prefix + '-wb-bind-chars', () => {
    openModal('wb-modal');
    bindCategory('visual-worldbook');
    const radio = document.querySelector('#app-prompt-modal input[name="wb-bind-mode"][value="selected"]');
    if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change',{bubbles:true})); }
  }, '#app-prompt-modal.open');
  await modal(prefix + '-wb-editor-expanded', () => {
    openModal('wb-modal');
    editWBEntry('visual-worldbook', 2);
    document.querySelectorAll('#wb-add details.wb-section').forEach((d, i) => { if (i < 3) d.open = true; });
    const body = document.querySelector('#wb-modal .modal-body');
    if (body) body.scrollTop = body.scrollHeight * 0.45;
  }, '#wb-modal.open');
  await modal(prefix + '-wb-settings-bottom', () => {
    openModal('wb-modal');
    openWBSection('settings');
    const body = document.querySelector('#wb-modal .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  }, '#wb-modal.open');
  await modal(prefix + '-wb-import-preview', () => {
    openModal('wb-modal');
    openWBSection('import');
    document.getElementById('wb-paste').value = JSON.stringify({
      name:'Harbor Chronicles Lorebook',
      entries:{
        '0':{uid:0,key:['Lighthouse','Beacon'],comment:'Old Lighthouse',content:'The northern cliff lighthouse has stood for ninety years.'},
        '1':{uid:1,key:['Silver City','Harbor'],comment:'Port Regulations',content:'Ships entering after dusk must signal twice.'}
      }
    });
    importWBPaste();
  }, '#wb-import-preview .import-mode-card');

  // Card import parsed preview (with update choice + localization modes)
  }
  if (!half || half === 'b') {
  await modal(prefix + '-card-import-preview', () => {
    openModal('import-modal');
    document.querySelector('#import-modal .tabs button:nth-child(2)').click();
    document.getElementById('paste-json').value = JSON.stringify({
      spec:'chara_card_v3',
      data:{
        name:'林间来信',
        description:'Updated character card with English worldbook entries and regex scripts for import preview audit.',
        personality:'Gentle and observant lighthouse guide.',
        scenario:'Mist clearing over the harbor cliff.',
        first_mes:'The rain has finally stopped.',
        tags:['Fantasy','Slice of Life'],
        character_book:{name:'Harbor Book',entries:[{keys:['Lighthouse'],comment:'Cliff Tower',content:'Ancient stone tower.'}]},
        extensions:{regex_scripts:[{scriptName:'Clean Tags',findRegex:'<debug>.*</debug>',replaceString:'',placement:[2]}]}
      }
    });
    importPaste();
  }, '#import-preview .import-mode-card');

  // Persona bind modal
  await modal(prefix + '-persona-bind', () => {
    bindPersonaScope('workflow-persona-2');
    const radio = document.querySelector('#app-prompt-modal input[name="persona-bind-mode"][value="selected"]');
    if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change',{bubbles:true})); }
  }, '#app-prompt-modal.open');

  // Story direction populated + Turn statistics populated + Branch merge summary preview
  await modal(prefix + '-story-direction-rich', () => openLatestStoryObjective(), '#story-objective-modal.open');
  await modal(prefix + '-turn-statistics-rich', () => openLatestTurnStatistics(), '#turn-statistics-modal.open');
  await modal(prefix + '-branch-merge-summary', () => {
    openModal('branch-merge-modal');
    document.getElementById('branch-merge-summary').textContent = '检查并可修改将写回父对话的支线摘要。';
    document.getElementById('branch-merge-preview').innerHTML = branchReturnPreviewHtml({
      returnMode:'continue_story',
      package:{
        returnBrief:'在旧书店避雨的半小时里，你们在三十年前的灯塔修缮草图扉页发现了缩写签名「E.V.」，并确认老守塔人与当年的商船失联案有所关联。',
        lastMessage:{role:'assistant',content:'雨声渐渐小了，她把折好的草图复印件放进帆布包，抬头朝你微微一笑：“走吧，趁雾还没起来，我们去灯塔看看。”'}
      }
    });
    const btn = document.getElementById('branch-merge-confirm');
    if (btn) { btn.disabled = false; btn.textContent = '写入父对话'; }
  }, '#branch-merge-modal.open');

  // Expressions modal (populated + details open)
  await modal(prefix + '-expressions-modal', () => {
    openExpressionManager();
    document.querySelectorAll('#expressions-modal .expression-more details').forEach(d => { d.open = true; });
  }, '#expressions-modal.open');
  await page.evaluate(() => {
    const body = document.querySelector('#expressions-modal .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await capture(prefix + '-expressions-modal-bottom');

  // Risu Options + Risu Onboarding (switch to Risu char temporarily)
  await clearSurfaces();
  await page.evaluate(() => {
    D.currentCharId = 'workflow-risu-char';
    const risuSess = createBlankSession('白银城初访','workflow-risu-session');
    risuSess.risu = {globalVariables:{strict_world:true,narration_style:'第二人称沉浸',origin:'scholar',supplies:'badge,notebook'}};
    D.chats['workflow-risu-char'] = {activeSid:risuSess.id,sessions:[risuSess]};
    updateChatUI();
    syncRisuOptionsUI();
    syncRisuOnboarding();
  });
  await modal(prefix + '-risu-options', () => {
    openRisuOptions();
    document.querySelectorAll('#risu-options-body details').forEach(d => { d.open = true; });
  }, '#risu-options-modal.open');
  await modal(prefix + '-risu-onboarding', () => openRisuOnboarding(), '#risu-onboarding-modal.open');
  await page.evaluate(() => {
    const body = document.querySelector('#risu-onboarding-modal .modal-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await capture(prefix + '-risu-onboarding-bottom');

  // Switch back to main char
  await clearSurfaces();
  await page.evaluate(() => {
    D.currentCharId = 'workflow-char';
    updateChatUI(); renderChat();
  });

  // Card host popup + Toasts
  await clearSurfaces();
  await page.evaluate(() => {
    if (typeof cardHostPopupOpen === 'function') {
      cardHostPopupOpen('visual-test-owner', '<h3>角色卡脚本确认</h3><p>检测到当前角色卡包含新的世界书变量模板，是否立即应用到本段对话？</p>', 'confirm', '', {okButton:'立即应用',cancelButton:'暂不处理'});
    }
  });
  await capture(prefix + '-card-host-popup');
  await clearSurfaces();
  await page.evaluate(() => {
    toast('已保存当前设置', 'ok');
    toast('模型返回被截断，已保留草稿', 'warning');
    toast('请求超时（504 Gateway Timeout）', 'err');
  });
  await capture(prefix + '-toasts');
  }
}

(async () => {
  fs.mkdirSync(output,{recursive:true});
  server = createAssetServer(assets);
  await listenOnBrowserSafePort(server);
  browser = await loadPlaywright().chromium.launch();
  page = await browser.newPage(device.browserContext);
  await installNativeSafeArea(page,device);
  page.on('pageerror',error => errors.push(String(error)));
  page.on('dialog',async dialog => { nativeDialogs.push(dialog.type()); await dialog.dismiss(); });
  await page.route('https://**',route => route.abort());
  await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
  await page.waitForFunction(() => typeof _appSelectReady !== 'undefined' && _appSelectReady);
  await page.waitForFunction(() => document.querySelector('#toasts .toast'));
  await page.waitForFunction(() => !document.querySelector('#toasts .toast'));
  await page.evaluate(html => { window.__extensionPanel = html; D.settings.themeMode = 'dark'; applyConfiguredTheme(); }, extensionPanel);

  if (!motionPreviewOnly && !wheelGameOnly && runPart(1)) {
    await capture('01-empty-chat');
    await destination('02-empty-memory','memory');
    await destination('03-empty-settings','settings');
  }
  if (!motionPreviewOnly && !wheelGameOnly && runPart(3)) {
    await page.evaluate(() => applyTheme('light'));
    await capture('L00-empty-chat-light');
    await page.evaluate(() => applyTheme('dark'));
  }

  await page.evaluate(async ({picture,label,wheelDocument}) => {
    var image = picture;
    if (!image) {
      var canvas = document.createElement('canvas'); canvas.width = 411; canvas.height = 905;
      var context = canvas.getContext('2d'),gradient = context.createLinearGradient(0,0,411,905);
      (label === 'muted' ? ['#a6aaa7','#838b88','#4d5654'] : ['#10cbd4','#692fd5','#e52b83']).forEach((color,index) => gradient.addColorStop(index/2,color));
      context.fillStyle = gradient; context.fillRect(0,0,411,905); image = canvas.toDataURL();
    }
    window.visualImage = image;
    const char = {id:'workflow-char',name:'林间来信',description:'山径、晚风，以及尚未说完的故事。\n\n她住在灯塔镇，常常为旅人指路。',personality:'温和、细心，愿意倾听。',scenario:'雨后的山路通向灯塔镇。',first_mes:'雨停了。她收起伞，回头等你。\n\n“沿着山路走，就能看见灯塔。”',alternate_greetings:['风吹过书页，她抬起头向你微笑。','晚归的船只正在驶向港口。'],avatar_image:image,background_image:image,tags:['日常','探索'],creator_notes:'这是一段从山间开始的旅途。\n\n你可以从散步、书店或港口开始对话。',scriptsEnabled:false,extensions:{regex_scripts:[{id:'visual-regex',scriptName:'清理空白行',findRegex:'^never-match$',replaceString:'',placement:[2],disabled:false}],tavern_helper:{scripts:[{id:'visual-schema',name:'位置变量',enabled:true,type:'script',content:"import { registerMvuSchema } from 'https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js';\nregisterMvuSchema(z.object({location:z.string()}));"}],variables:{}}}};
    D.characters = [char]; D.currentCharId = char.id;
    D.personas = [{id:'workflow-persona',name:'远行者',description:'喜欢旅行与记录沿途的故事。',avatar_image:image,boundCharIds:[]}]; D.activePersonaId = 'workflow-persona';
    const session = createBlankSession('山径上的晚风','workflow-session'); session.greetingChosen = true;
    session.msgs = [{role:'assistant',seq:1,content:char.first_mes},{role:'user',seq:2,content:'我们走慢一点吧。想听你说说，那座灯塔的故事。'},{role:'assistant',seq:3,content:'“好呀。”她把步子放慢，与你并肩。\n\n灯塔已经亮了很多年，每当有人晚归，就会循着那束光找到回家的路。'}];session.nextMessageSeq = 4;
    D.chats = {[char.id]:{activeSid:session.id,sessions:[session]}};
    const store = ensureSessionMemoryStore(session);
    store.historySummary = {text:'你们在雨后的山路相遇，约定一起去灯塔镇。',active:true,startSeq:1,endSeq:2,updatedAt:Date.now()};
    store.longTermEntries = [memoryV5NormalizeLongTerm({id:'visual-memory',type:'relationship_change',content:'你们约定放慢脚步，一起听完灯塔的故事。',importance:4,confidence:.9,subject:'远行者',object:'林间来信',sourceStartSeq:1,sourceEndSeq:3,origin:'manual'},session.id)];
    D.worldBook.categories = [{id:'visual-worldbook',name:'灯塔镇',global:true,entries:[{id:'visual-entry',name:'旧灯塔',keys:['灯塔'],content:'灯塔坐落在镇北的山崖上，入夜后会为归航的船只点灯。',enabled:true}]}];
    D.wheelSchemes = [{id:'visual-wheel',document:wheelDocument,progress:YeyuWheelScheme.createProgress(YeyuWheelScheme.normalizeScheme(wheelDocument),() => .2)}];
    D.settings.regexScripts = [{id:'visual-global-regex',name:'整理显示空白',findRegex:'^never-match$',replaceString:'',enabled:true,targetAssistant:true,applyDisplay:true}];
    qrImportJson({name:'旅途快捷栏',qrList:[{id:1,label:'打个招呼',message:'/echo 你好',title:'显示问候',isHidden:false}]});
    updateChatUI(); renderChat(); renderCharList(); renderPersonaList(); renderWBSidebar(); renderWheelSchemeLibrary();
    applyCharBackground(char); await updateTokensBar(char); scrollChatToBottomAfterRender();
  },{picture,label,wheelDocument});
  await page.waitForTimeout(700);
  if (motionPreviewOnly) { await recordMotionPreview(); return; }
  if (wheelManagerOnly) {
    for (const theme of ['dark','light']) {
      await page.evaluate(theme => applyTheme(theme),theme);
      await modal(theme + '-wheel-manager',() => openWheelSchemeManager(), '#wheel-manager-modal.open');
      await page.evaluate(() => { const body = document.querySelector('#wheel-manager-modal .modal-body'); body.scrollTop = body.scrollHeight; }); await capture(theme + '-wheel-manager-end');
    }
    writeResults(); return;
  }
  if (wheelGameOnly) { await captureWheelGameStates(); writeResults(); return; }
  if (pageTabsOnly) {
    for (const theme of ['dark','light']) {
      await page.evaluate(theme => applyTheme(theme),theme);
      for (const key of ['presets','memory']) {
        await destination(theme + '-' + key + '-top',key);
        const scrolled = await page.evaluate(() => {
          const page = document.querySelector('.app-page.open'), tabs = page.querySelector('.page-categories');
          const body = page.querySelector('.page-leaf:not([inert])');
          body.scrollTop = body.scrollHeight;
          return {tabBottom:tabs.getBoundingClientRect().bottom,bodyTop:page.querySelector('.modal-body').getBoundingClientRect().top};
        });
        assert(scrolled.tabBottom <= scrolled.bodyTop,'section bar must stay outside the scrolling body');
        await capture(theme + '-' + key + '-scrolled');
      }
    }
    writeResults(); return;
  }

  // PART 1: Original baseline suite (01..69)
  if (runPart(1)) {
    await clearSurfaces(); await capture('04-chat');
    await destination('05-presets','presets',() => switchCompletionPresetTab('manage'));
    await destination('06-memory','memory',() => pageDeck('memory-manager-modal').show(0,true));
    await destination('07-settings','settings',() => openSettingsSection('api',true));
    await page.evaluate(() => revealSettingsField('s-provider-select')); await capture('08-select-open');

    if (label === 'daylight' || label === 'generated') {
      for (const [index,key] of ['params','translation','routes','regex','qr'].entries()) {
        await clearSurfaces(); await page.locator('#bottom-nav [data-page=settings]').click();
        await page.evaluate(key => openSettingsSection(key,true),key);
        await capture('10-' + (index + 1) + '-settings-' + key);
      }
      await destination('11-preset-order','presets',() => switchCompletionPresetTab('order'));
      await destination('12-preset-note','presets',() => switchCompletionPresetTab('note'));
      await destination('13-preset-utility','presets',() => switchCompletionPresetTab('utility'));
      await destination('14-memory-settings','memory',() => pageDeck('memory-manager-modal').show(1,true));
      await modal('15-card-settings',() => openCardSettings(), '#card-settings-modal.open');
      await page.locator('#card-settings-modal .modal-body').evaluate(node => {node.scrollTop=node.scrollHeight;}); await capture('16-card-settings-mvu');
      await modal('17-character-editor',() => { editCharacter(getChar().id); }, '#create-modal.open');
      await modal('18-persona-editor',() => { editPersona('workflow-persona'); }, '#persona-modal.open');
      await modal('19-persona-crop',() => beginPersonaCrop(window.visualImage,'persona'), '#persona-crop-modal.open');
      await modal('20-regex-editor',() => openRegexScriptEditor(), '#regex-script-editor-modal.open');
      await page.locator('#regex-script-find').fill('['); await capture('21-regex-warning');
      await modal('22-memory-editor',() => editMemoryV5Entry('visual-memory'), '#memory-entry-modal.open');
      await modal('23-prompt-editor',() => { openModal('prompt-manager-modal'); addCompletionPresetPrompt(); }, '#prompt-entry-modal.open');
      await modal('24-worldbook-list',() => openModal('wb-modal'), '#wb-modal.open');
      await page.evaluate(() => openWBEditor('visual-worldbook')); await capture('25-worldbook-editor');
      await page.evaluate(() => openWBSection('settings')); await capture('26-worldbook-settings');
      await page.evaluate(() => openWBSection('import')); await capture('27-worldbook-import');
      await modal('28-card-import',() => openModal('import-modal'), '#import-modal.open');
      await page.locator('#import-modal .tabs button').nth(1).click(); await page.locator('#paste-json').fill('{');
      await capture('29-card-import-paste');
      await page.evaluate(() => openSidebarTab('wheels')); await capture('32-wheel-library');
      await modal('47-wheel-manager',() => openWheelSchemeManager(), '#wheel-manager-modal.open');
      await page.evaluate(() => { const body = document.querySelector('#wheel-manager-modal .modal-body'); body.scrollTop = body.scrollHeight; }); await capture('47-wheel-manager-end');
      await modal('33-story-direction',() => openLatestStoryObjective(), '#story-objective-modal.open');
      await modal('34-statistics-empty',() => openLatestTurnStatistics(), '#turn-statistics-modal.open');
      await modal('35-message-editor',() => editMessage(2), '#edit-msg-modal.open');
      await modal('36-session-name',() => renameSession('workflow-session'), '#rename-session-modal.open');
      await modal('37-greetings',() => {chooseGreeting(getChar());}, '#greeting-modal.open');
      await modal('38-creator-notes',() => {showCreatorNotesBeforeChat(getChar());}, '#creator-notes-modal.open');
      await modal('39-confirmation',() => {appConfirm('确定删除这条辅助记忆？删除后不会再用于后续对话。','删除辅助记忆','删除');}, '#app-prompt-modal.open');
      await modal('40-text-input',() => {appInput('给这次旅途起一个名字。','山径上的晚风','对话名称','名称');}, '#app-prompt-modal.open');
      await modal('41-choice-input',() => {appInput('选择这条记忆的类别。','关键事件','辅助记忆类型','类型',{choices:['人物信息','关系变化','关键事件']});}, '#app-prompt-modal.open');
      await page.locator('#app-prompt-choice .prompt-choice').first().click(); await capture('42-choice-selected');
      await modal('43-script-choices',() => {stscriptPromptButtons(['去灯塔看看','在镇上休息','沿着海边散步'],{text:'接下来去哪儿？'});}, '#stscript-choice-modal.open');
      await modal('44-memory-progress',() => showMemoryJob('整理较早对话','正在更新历史摘要…'), '#memory-progress-modal.open');
      await modal('45-import-progress',() => {showImportProgress('导入角色卡','正在整理世界书',4); updateImportProgress('正在整理世界书','已完成 2 / 4 项',true);}, '#import-progress-modal.open');
      await modal('46-branch-preview',() => {openModal('branch-merge-modal');document.getElementById('branch-merge-summary').textContent='选择要带回父对话的内容。';document.getElementById('branch-merge-preview').innerHTML=branchReturnModeChoiceHtml({});}, '#branch-merge-modal.open');
      await clearSurfaces(); await page.evaluate(() => openWheelSchemeGame(D.wheelSchemes[0])); await capture('48-wheel-game');
      await clearSurfaces();
      await page.evaluate(() => {toggleComposerMenu();}); await capture('50-context-unlimited');
      await page.evaluate(async () => {D.settings.maxContextTokens=4096;await updateTokensBar(getChar());}); await capture('51-context-limited');
      await modal('61-dependency-expanded',() => {openCardSettings();document.querySelector('.card-dependency-details').open=true;}, '#card-settings-modal.open');
      await page.evaluate(() => {document.querySelector('.mvu-variable-details').open=true;document.querySelector('.mvu-variable-details').scrollIntoView({block:'center'});}); await capture('62-mvu-variables');
      await modal('63-worldbook-invalid',() => {openModal('wb-modal');openWBSection('settings');document.getElementById('wb-vector-score-threshold').value='2';saveWBSettings();}, '#wb-modal.open');
      await page.locator('#wb-settings .field-error').scrollIntoViewIfNeeded(); await capture('64-worldbook-error');
      await clearSurfaces();
      await page.evaluate(() => {tavernAudioRuntime('bgm').src='ui-fixture:forest';tavernAudioRuntime('bgm').title='林间晚风';_cardBgmPanelOpen=true;refreshCardBgmUi();});
      await capture('65-audio-player');
      await page.locator('#card-bgm-mode-control').click(); await capture('66-audio-select');
      await clearSurfaces();
      await page.evaluate(() => {
        window.uiPreviousHelper=getChar().extensions.tavern_helper;
        getChar().extensions.tavern_helper={scripts:[{id:'ui-noop',name:'界面检查',type:'script',enabled:true,content:'window.uiFixtureReady = true;'}],variables:{}};
        getChar().scriptsEnabled=true;openCardSettings();openCurrentCardScriptLibrary();
      });
      await page.waitForFunction(() => _cardScriptLibraryLive?.state === 'ready'); await capture('67-script-library');
      await page.evaluate(() => {appConfirm('关闭这个提示后继续查看脚本库。','脚本提示','继续');}); await capture('68-library-confirmation');
      await clearSurfaces();
      await page.evaluate(() => {cardScriptLibraryDispose();getChar().extensions.tavern_helper=window.uiPreviousHelper;getChar().scriptsEnabled=false;});
    }

    await clearSurfaces(); await page.evaluate(() => applyTheme('light')); await capture('52-chat-light');
    await destination('53-presets-light','presets',() => switchCompletionPresetTab('manage'));
    await destination('54-memory-light','memory',() => pageDeck('memory-manager-modal').show(0,true));
    await destination('55-settings-light','settings',() => revealSettingsField('s-theme-mode'));
    await modal('57-card-settings-light',() => openCardSettings(), '#card-settings-modal.open');
    await modal('58-confirmation-light',() => {appConfirm('确定删除这条辅助记忆？','删除辅助记忆','删除');}, '#app-prompt-modal.open');
    await clearSurfaces();
    await destination('59-settings-keyboard','settings',() => revealSettingsField('s-api-url'));
    await page.locator('#s-api-url').focus(); await page.evaluate(() => window.__yeyuImeInsets(true,1120,3168,3168)); await capture('60-keyboard-layout');
    await page.evaluate(() => {document.activeElement.blur();window.__yeyuImeInsets(false,0,3168,3168);});
    await clearSurfaces();
    await page.evaluate(() => showStorageRecoveryScreen(new Error('读取本地数据库失败，请重新尝试。'))); await capture('69-storage-recovery');
  }

  // PART 2: Extended deep dark-theme coverage
  if ((label === 'daylight' || label === 'generated') && (runPart('2a') || runPart('2b'))) {
    await seedRichExtendedFixture();
    await captureExtendedSuite('D', 'dark', runPart('2a') && runPart('2b') ? '' : runPart('2a') ? 'a' : 'b');
  }

  // PART 3: Extended deep light-theme coverage
  if ((label === 'daylight' || label === 'generated') && (runPart('3a') || runPart('3b'))) {
    await seedRichExtendedFixture();
    await captureExtendedSuite('L', 'light', runPart('3a') && runPart('3b') ? '' : runPart('3a') ? 'a' : 'b');
    if (runPart('3b')) {
      await clearSurfaces();
      await page.evaluate(() => { applyTheme('light'); showStorageRecoveryScreen(new Error('读取本地数据库失败，请重新尝试。')); });
      await capture('L-storage-recovery');
    }
  }

  // Optional targeted verify pass for refreshed rich modals
  if (partFilter === 'verify') {
    await seedRichExtendedFixture();
    for (const [prefix, theme] of [['D','dark'],['L','light']]) {
      await page.evaluate(t => applyTheme(t), theme);
      await clearSurfaces();
      await page.evaluate(() => {
        const health = document.getElementById('storage-health-banner');
        if (health) health.hidden = false;
        const char = getChar(), sess = char && getActiveSession(char.id);
        if (char && sess && typeof renderStreamDraftRecovery === 'function') {
          _streamDrafts = [{
            id: 'visual-draft-1', charId: char.id, sessionId: sess.id, mode: 'new',
            text: '山径尽头的灯塔在雾色里亮了一下，她停下脚步回头望向你。',
            reasoning: '', updatedAt: Date.now() - 45000,
          }];
          renderStreamDraftRecovery(char, sess);
        }
      });
      await capture(prefix + '-chat-banners');
      await destination(prefix + '-settings-image-configured', 'settings', () => {
        D.settings.imageSources = [{id:'img-src-1',name:'主力生图接口',type:'openai',format:'openai',apiUrl:'https://api.example.com/v1',apiKey:'sk-img-demo',model:'gpt-image-1',aspectRatio:'3:4',size:'1024x1536',count:2,promptMode:'desensitize'}];
        D.settings.activeImageSourceId = 'img-src-1';
        if (typeof loadSettings === 'function') loadSettings();
        openSettingsSection('image', true);
        revealSettingsField('image-source-prompt-mode');
      });
      await modal(prefix + '-model-picker', () => openModelPicker(), '#model-picker-modal.open');
      await modal(prefix + '-character-gallery', () => { openCurrentCharacterGallery(); }, '.character-gallery');
      await modal(prefix + '-turn-statistics-rich', () => openLatestTurnStatistics(), '#turn-statistics-modal.open');
      await modal(prefix + '-memory-review', () => {
        const char = getChar(), sess = getActiveSession(char.id), store = ensureSessionMemoryStore(sess);
        const review = memoryReviewFromBatch(char, sess, sess.msgs.slice(0, 4), {
          previousSummaryId: store.historySummary.id || '',
          previousSummary: store.historySummary,
          historySummary: {text:'雨后山径同行中，她拿出从镇志馆借出的旧海图复印本，指出三处已废弃的暗礁浮标；两人此前在旧书店避雨时发现了三十年前修缮草图上的神秘缩写「E.V.」。',startSeq:1,endSeq:6},
          truncatedLayers: [{layer:'较早对话',limit:8000}],
          entries: [
            memoryV5NormalizeLongTerm({id:'cand-1',type:'key_event',importance:5,confidence:.94,subject:'远行者',object:'暗礁浮标海图',content:'她约定在避风亭摊开旧海图，一同核对三十年前废弃的三处暗礁浮标位置。'},sess.id),
            memoryV5NormalizeLongTerm({id:'cand-2',type:'relationship_change',importance:5,confidence:.95,subject:'远行者',object:'林间来信',content:'她对你敞开心扉，主动分享镇志馆借出的旧海图，信任感进一步加深。'},sess.id)
          ],
          operations: [
            {candidateIndex:0,action:'create',targetId:''},
            {candidateIndex:1,action:'update',targetId:'visual-memory-1'}
          ]
        });
        openMemoryReview(review);
      }, '#memory-review-modal.open');
    }
  }

  writeResults();
})().catch(error => {console.error(error);process.exitCode=1;}).finally(async () => {
  if(browser) await browser.close(); if(server) await new Promise(resolve => server.close(resolve));
});
