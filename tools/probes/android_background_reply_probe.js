// Replies written while the app is out of sight, on the test AVD with Android's process freezer on, against a local
// fake model: does the reply finish and get saved, and does the notification say what is true at every step?
//   node tools/probes/android_background_reply_probe.js --apk <apk> [--only stream,whole,...] [--away 190] [--shots <dir>]
// Clears the app's data on that AVD. Each scenario prints one line; any failure sets the exit code.
'use strict';
const { spawn, execFileSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const options = { away: 190, avd: 'yeyu_vc204_api35', only: '', shots: '.tmp/android-background-reply' };
for (let i = 2; i < process.argv.length; i += 2) options[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
if (!options.apk) throw new Error('用法：--apk <路径> [--only 场景,…] [--away 秒] [--shots 目录]');
const SDK = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA, 'Android/Sdk'),
  ADB = path.join(SDK, 'platform-tools/adb.exe'),
  PKG = 'com.yeyu.app',
  AWAY = Number(options.away),
  NAME = '守夜人阿澜',
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// A console port of its own names the device this run started; every command goes there and nowhere else.
const PORT = 5590;
let serial = '';
const adb = (...args) =>
  execFileSync(ADB, serial ? ['-s', serial, ...args] : args, { encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const shell = (...args) => adb('shell', ...args);
const until = async (what, check, seconds) => {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(what + '：等了 ' + seconds + ' 秒没等到；此刻通知 ' + JSON.stringify(notices()));
    await sleep(500);
  }
};
const expect = (ok, what) => {
  if (!ok) throw new Error(what);
};

// ----- Fake model: `plan` says how the next requests are answered -----
let plan = null,
  finishedAt = 0,
  requests = 0;
const model = http.createServer((request, response) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  if (request.method === 'OPTIONS') return response.writeHead(204, cors).end();
  request.resume();
  const step = plan[Math.min(requests++, plan.length - 1)];
  if (step.status) {
    finishedAt = Date.now();
    return response.writeHead(step.status, cors).end('{"error":{"message":"暂时不可用"}}');
  }
  const done = (body) => {
    finishedAt = Date.now();
    response.end(body);
  };
  if (step.whole) {
    const timer = setTimeout(() => {
      response.writeHead(200, { ...cors, 'content-type': 'application/json' });
      done(JSON.stringify({ choices: [{ message: { content: '第1段。整段回复。' }, finish_reason: 'stop' }] }));
    }, step.seconds * 1000);
    return response.on('close', () => clearTimeout(timer));
  }
  response.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
  let sent = 0;
  const timer = setInterval(() => {
    const last = ++sent >= step.seconds;
    const finish = last ? step.finish || 'stop' : null;
    response.write('data: ' + JSON.stringify({ choices: [{ delta: { content: '第' + sent + '段。' }, finish_reason: finish }] }) + '\n\n');
    if (last) {
      clearInterval(timer);
      done('data: [DONE]\n\n');
    }
  }, 1000);
  response.on('close', () => clearInterval(timer));
});

// ----- Device -----
function notices() {
  const text = shell('dumpsys', 'notification', '--noredact');
  const list = text.slice(text.indexOf('Notification List:'), text.indexOf('mArchive') > 0 ? text.indexOf('mArchive') : undefined);
  return list
    .split(/NotificationRecord\(/)
    .slice(1)
    .filter((row) => row.includes('pkg=' + PKG))
    .map((row) => ({ title: (row.match(/android\.title=String \((.*)\)/) || [])[1] || '', raw: row }))
    .map((row) => (row.raw.includes(NAME) || row.raw.includes('段。') ? { title: row.title + '【泄露内容】' } : { title: row.title }));
}
const titles = () => notices().map((row) => row.title).join('|');
const serviceUp = () => /isForeground=true/.test(shell('dumpsys', 'activity', 'services', PKG));
let page = null;
async function attach() {
  if (page) page.close();
  const pid = await until('应用进程', () => { try { return shell('pidof', PKG); } catch { return ''; } }, 20);
  const port = adb('forward', 'tcp:0', 'localabstract:webview_devtools_remote_' + pid);
  const tab = await until('页面', async () => {
    try {
      return (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((row) => row.type === 'page' && row.url.startsWith('http://127.0.0.1:8000/?version='));
    } catch { return null; }
  }, 30);
  const socket = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map();
  let id = 0;
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (waiting.has(message.id)) waiting.get(message.id)(message);
  };
  page = {
    pid,
    crash: () => socket.send(JSON.stringify({ id: ++id, method: 'Page.crash' })),
    close: () => { socket.close(); try { adb('forward', '--remove', 'tcp:' + port); } catch { /* already gone */ } },
    run: (code) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('页面没有应答')), 30000);
      waiting.set(++id, (message) => {
        clearTimeout(timer);
        const result = message.result;
        if (!result || result.exceptionDetails) reject(new Error(JSON.stringify(result ? result.exceptionDetails.exception?.description : message)));
        else resolve(result.result.value);
      });
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: '(async()=>{' + code + '})()', awaitPromise: true, returnByValue: true } }));
    }),
  };
  await until('应用就绪', () => page.run('return !!(window.nativeReplyStatus && window.nativeReplyStatus())'), 40);
}
const launch = () => shell('am', 'start', '-W', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-n', PKG + '/.MainActivity');
async function install(permission) {
  shell('pm', 'clear', PKG);
  if (permission) shell('pm', 'grant', PKG, 'android.permission.POST_NOTIFICATIONS');
  launch();
  await attach();
  await page.run(`const card = parseCard({spec:'chara_card_v2',spec_version:'2.0',data:{name:'${NAME}',description:'自制测试',first_mes:'你好。'}}); pending=[card];
    await savePendingCharacterCards([card],['direct'],[pendingComponentMode(card)],['']); const c = D.characters[0]; D.currentCharId = c.id; await ensureChatBoxes(c.id);
    const s = getActiveSession(c.id); s.greetingChosen = true; s.creatorNotesSeen = true; if (!s.msgs.length) appendOpeningGreeting(c, s, c.first_mes, 0);
    ensureProviderSettings(D.settings); Object.assign(activeProviderForSettings(D.settings), {apiUrl:'http://127.0.0.1:${model.address().port}/v1',apiKey:'synthetic-local',model:'fake',reasoningEffort:'off',promptPostProcessing:'none'});
    Object.assign(D.settings,{useMemory:false,embeddingEnabled:false,styleAuditEnabled:false,maxContextTokens:0}); switchAppPage('chat'); updateChatUI(); renderChat(); await saveData(['meta','characters','sessions']); window.__samePage = true;`);
}
async function send(steps, settings) {
  plan = steps;
  requests = 0;
  finishedAt = 0;
  await page.run(`Object.assign(D.settings, ${JSON.stringify({ streamOutput: true, autoContinueOnTruncation: false, replyNotice: true, ...settings })});
    const i = document.getElementById('send_textarea'); i.value = '继续'; i.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('send_but').click();`);
}
const away = async () => {
  shell('input', 'keyevent', 'KEYCODE_HOME');
  await sleep(1200);
  shell('am', 'start', '-a', 'android.settings.SETTINGS');
};
const reply = () => page.run(`const m = getActiveSession(D.currentCharId).msgs.at(-1); return {role: m.role, parts: (m.content.match(/第\\d+段/g)||[]).length, state: _generationState, incomplete: messageIsIncomplete(m), samePage: window.__samePage === true}`);
const shot = (name) => {
  fs.mkdirSync(options.shots, { recursive: true });
  fs.writeFileSync(path.join(options.shots, name + '.png'), execFileSync(ADB, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
};
async function tapNotice(title) {
  shell('cmd', 'statusbar', 'expand-notifications');
  const bounds = await until('通知栏里的「' + title + '」', () => {
    try {
      shell('uiautomator', 'dump', '/data/local/tmp/ui.xml');
      return shell('cat', '/data/local/tmp/ui.xml').match(new RegExp('text="' + title + '"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"'));
    } catch { return null; }
  }, 20);
  shot('通知栏-' + title);
  shell('input', 'tap', String((+bounds[1] + +bounds[3]) >> 1), String((+bounds[2] + +bounds[4]) >> 1));
}
const inFront = () => shell('dumpsys', 'activity', 'activities').split('\n').some((row) => /topResumedActivity/.test(row) && row.includes(PKG));
const settled = async (title, seconds = 8) => {
  await until('模型写完', () => finishedAt, AWAY + 60);
  await until('「' + title + '」', () => titles() === title, seconds);
  const late = ((Date.now() - finishedAt) / 1000).toFixed(1);
  await until('前台服务退出', () => !serviceUp(), 5);
  return '写完 ' + late + ' 秒后出现「' + title + '」';
};
// The reply runs `AWAY` seconds past the moment the app was left.
async function longAway(step, settings, leave) {
  await send([step], settings);
  await sleep(3000);
  expect(titles() === '', '前台不该有通知');
  leave();
  await until('「正在回复」', () => titles() === '正在回复', 6);
  expect(serviceUp(), '前台服务应在运行');
  await sleep(5000);
  if (leave === sleepScreen) await lockShot('锁屏-正在回复');
  const note = await settled('回复写好了');
  if (leave === sleepScreen) await lockShot('锁屏-回复写好了');
  return note;
}
const sleepScreen = () => shell('input', 'keyevent', 'KEYCODE_SLEEP');
const PIN = '2580';
async function lockShot(name) {
  shell('input', 'keyevent', 'KEYCODE_WAKEUP');
  await sleep(2000);
  expect(!inFront() || /mShowingLockscreen=true|isKeyguardShowing=true|mKeyguardShowing=true/.test(shell('dumpsys', 'activity', 'activities')), '应停在锁屏');
  shot(name);
  sleepScreen();
}

const scenarios = {
  // Streamed for minutes with another app on top, then opened from the notification.
  async stream() {
    await install(true);
    const note = await longAway({ seconds: AWAY + 4 }, {}, () => { away(); });
    await tapNotice('回复写好了');
    await until('回到应用', inFront, 8);
    await until('通知清除', () => titles() === '', 5);
    const got = await reply();
    expect(got.samePage && got.parts === AWAY + 4 && got.state === 'idle' && !got.incomplete, '回复应完整且页面未重建：' + JSON.stringify(got));
    return note + '，点开后 ' + got.parts + ' 段齐全、页面未重建';
  },
  async whole() {
    await install(true);
    const note = await longAway({ whole: true, seconds: AWAY + 4 }, { streamOutput: false }, () => { away(); });
    launch();
    await until('通知清除', () => titles() === '', 5);
    expect((await reply()).parts === 1, '非流式回复应已保存');
    return note;
  },
  async screen() {
    await install(true);
    // The AVD has no lock screen of its own; with a PIN it shows one, and what the notifications look like on it.
    shell('locksettings', 'set-pin', PIN);
    let note;
    try {
      note = await longAway({ seconds: AWAY + 4 }, {}, sleepScreen);
    } finally {
      shell('locksettings', 'clear', '--old', PIN);
      shell('input', 'keyevent', 'KEYCODE_WAKEUP');
      shell('wm', 'dismiss-keyguard');
    }
    await sleep(1500);
    launch();
    await until('通知清除', () => titles() === '', 5);
    expect((await reply()).parts === AWAY + 4, '熄屏期间的回复应完整');
    return note;
  },
  // Coming back halfway, leaving again, several replies in a row, and stopping by hand.
  async back() {
    await install(true);
    await send([{ seconds: 40 }]);
    await sleep(2000);
    await away();
    await until('「正在回复」', () => titles() === '正在回复', 6);
    launch();
    await until('回来后通知清除', () => titles() === '' && !serviceUp(), 5);
    expect((await reply()).state === 'streaming', '回来应接着写');
    await away();
    await until('再次「正在回复」', () => titles() === '正在回复', 6);
    await settled('回复写好了');
    await send([{ seconds: 6 }]);
    await until('第二条换成「正在回复」或不再报写好', () => requests === 1 && titles() !== '回复写好了', 6);
    await settled('回复写好了', 50);
    expect(notices().length === 1, '连续几条只留一条通知');
    launch();
    await until('通知清除', () => titles() === '', 5);
    await send([{ seconds: 60 }]);
    await sleep(2000);
    await away();
    await until('「正在回复」', () => titles() === '正在回复', 6);
    await page.run('stopGeneration()');
    await until('停止后通知消失', () => titles() === '' && !serviceUp(), 6);
    await sleep(2000);
    expect(titles() === '', '停止后不得再出现通知');
    return '中途回来、连续两条、停止都对';
  },
  // Past the first minute away Android's page timers slow down: retries and the automatic continuation must still run.
  async retry() {
    await install(true);
    await send([{ status: 503 }, { status: 503 }, { seconds: 75, finish: 'length' }, { status: 503 }, { status: 503 }, { seconds: 4 }], { autoContinueOnTruncation: true });
    await sleep(300);
    await away();
    await until('「正在回复」', () => titles() === '正在回复', 8);
    await until('六次请求', () => requests >= 6, 130);
    await until('补写写完', () => titles() === '回复写好了', 20);
    launch();
    const got = await reply();
    expect(got.parts === 79 && !got.incomplete, '重试与补写后应完整：' + JSON.stringify(got));
    return '重试 4 次、截断补写 1 次后写好';
  },
  async fail() {
    await install(true);
    await send([{ status: 503 }]);
    await sleep(300);
    await away();
    await until('重试耗尽', () => requests >= 4, 40);
    await until('「回复没有写完」', () => titles() === '回复没有写完', 8);
    expect(!serviceUp(), '失败后服务应退出');
    shell('cmd', 'statusbar', 'expand-notifications');
    await sleep(1500);
    shot('通知栏-回复没有写完');
    shell('cmd', 'statusbar', 'collapse');
    return '重试耗尽后如实提示';
  },
  // Without the permission, or with the switch off, the reply is written all the same.
  async quiet() {
    await install(false);
    await send([{ seconds: 12 }], { replyNotice: true });
    await until('系统权限弹窗', () => /GrantPermissionsActivity/.test(shell('dumpsys', 'activity', 'activities')), 6);
    await sleep(1500);
    shot('权限弹窗');
    shell('input', 'keyevent', 'KEYCODE_BACK');
    await sleep(500);
    await away();
    await until('没有权限也有前台服务', serviceUp, 6);
    await until('模型写完', () => finishedAt, 30);
    await until('服务退出', () => !serviceUp(), 8);
    expect(titles() === '', '没有权限不该有通知');
    launch();
    expect((await reply()).parts === 12, '没有权限也应写完');
    await send([{ seconds: 3 }]);
    await sleep(5500);
    expect(!/GrantPermissionsActivity/.test(shell('dumpsys', 'activity', 'activities')), '权限只问一次');
    shell('pm', 'grant', PKG, 'android.permission.POST_NOTIFICATIONS');
    await send([{ seconds: 10 }], { replyNotice: false });
    await sleep(1000);
    await away();
    await until('关掉开关仍有「正在回复」', () => titles() === '正在回复', 6);
    await until('模型写完', () => finishedAt, 30);
    await until('关掉开关后不提醒', () => titles() === '' && !serviceUp(), 8);
    launch();
    expect((await reply()).parts === 10, '关掉开关也应写完');
    return '拒绝权限、关掉开关都照样写完';
  },
  // The notification outlives the process; tapping it starts the app in the reply's conversation, not the last one used.
  async reclaimed() {
    await install(true);
    await send([{ seconds: 12 }]);
    await sleep(1000);
    const wanted = await page.run(`const c = D.characters[0], first = getActiveSession(c.id).id, other = createBlankSession('另一段'); other.greetingChosen = true; other.creatorNotesSeen = true;
      D.chats[c.id].sessions.push(other); await switchSession(other.id); return first;`);
    await away();
    await settled('回复写好了');
    const old = page.pid;
    page.close();
    page = null;
    shell('am', 'kill', PKG);
    await until('进程被回收', () => { try { return shell('pidof', PKG) !== old; } catch { return true; } }, 10);
    expect(titles() === '回复写好了', '进程回收后通知仍在');
    await tapNotice('回复写好了');
    await attach();
    await until('回到那条对话', () => page.run(`return getActiveSession(D.currentCharId).id === ${JSON.stringify(wanted)}`), 15);
    expect((await reply()).parts === 12, '那条对话的回复应在');
    // The page dies while it is writing: nothing is being written any more, and nobody says it was.
    await send([{ seconds: 60 }]);
    await sleep(2500);
    await away();
    await until('「正在回复」', () => titles() === '正在回复', 6);
    page.crash();
    await until('页面崩溃后「回复没有写完」', () => titles() === '回复没有写完' && !serviceUp(), 12);
    return '进程回收后点通知回到原对话；页面崩溃如实提示';
  },
};

(async () => {
  await new Promise((resolve) => model.listen(0, '127.0.0.1', resolve));
  if (adb('devices').includes('emulator-' + PORT)) throw new Error('emulator-' + PORT + ' 已在运行，不碰别人的模拟器');
  const emulator = spawn(path.join(SDK, 'emulator/emulator.exe'), ['-avd', options.avd, '-port', String(PORT), '-read-only', '-no-snapshot-load', '-no-snapshot-save', '-no-window', '-no-audio', '-no-boot-anim'], { stdio: 'ignore', windowsHide: true });
  let freezer = null,
    owned = false;
  try {
    for (let i = 0; !new RegExp('emulator-' + PORT + '\\s+device').test(adb('devices')); i++) {
      if (i > 90 || emulator.exitCode !== null) throw new Error('模拟器没起来（同一 AVD 可能已在运行）');
      await sleep(1000);
    }
    serial = 'emulator-' + PORT;
    if (adb('emu', 'avd', 'name').split(/\r?\n/)[0].trim() !== options.avd || emulator.exitCode !== null) throw new Error('连上的不是 ' + options.avd);
    owned = true;
    await until('开机', () => { try { return shell('getprop', 'sys.boot_completed') === '1'; } catch { return false; } }, 120);
    freezer = shell('settings', 'get', 'global', 'cached_apps_freezer');
    shell('settings', 'put', 'global', 'cached_apps_freezer', 'enabled');
    adb('install', '-r', options.apk);
    const port = 'tcp:' + model.address().port;
    adb('reverse', port, port);
    // On the first start after a boot the debugging socket can go silent while the page is fine: that start is spent here.
    launch();
    await sleep(10000);
    for (const name of options.only ? options.only.split(',') : Object.keys(scenarios)) {
      const started = Date.now();
      try {
        console.log('通过', name, await scenarios[name](), Math.round((Date.now() - started) / 1000) + 's');
      } catch (error) {
        process.exitCode = 1;
        console.log('失败', name, error.message);
        try { shot('失败-' + name); } catch { /* the device may be gone */ }
      }
    }
  } finally {
    try { if (owned && freezer !== null) shell('settings', 'put', 'global', 'cached_apps_freezer', freezer); } catch { /* the device is gone */ }
    try { if (owned) adb('emu', 'kill'); } catch { /* the device is gone */ }
    await sleep(3000);
    emulator.kill();
    model.closeAllConnections();
    model.close();
  }
})().catch((error) => {
  console.error('失败', error.message);
  process.exitCode = 1;
}).finally(() => process.exit());
