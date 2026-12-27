'use strict';

// Served in place of MagVarUpdate. It keeps what decides whether a chat ends up with variables:
// - it starts some time after its file has loaded (`parent.mvuTimes.boot` ms; with 0 its first chat is dealt with
//   while the file is still being evaluated);
// - only while the greeting is the sole message are the <initvar> blocks of all candidates read; otherwise the
//   card's empty defaults go to the newest message, and later messages count on from there;
// - the variables of a message are read first and written back `parent.mvuTimes.gap` ms later, to the candidate shown
//   by then; with `parent.mvuTimes.loose` its listeners do not say when they are done, and with `polls` they wait in
//   that many short steps;
// - with `parent.mvuTimes.throttle` it takes no notice of a MESSAGE_RECEIVED within that many ms of the last it took;
// - each chat is dealt with once per chat id, and its listeners are registered only after that.
// `parent.mvuLog` notes each step.
const address = 'https://scripts.example.test/gh/MagicalAstrogy/MagVarUpdate/artifact/bundle.js';
const source = `
  const log = parent.mvuLog, times = parent.mvuTimes, pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const defaults = {灯油: '', 天气: ''};
  const newest = before => {
    for (let at = before - 1; at >= 0; at--) {
      const message = SillyTavern.chat[at], data = message.variables[message.swipe_id ?? 0];
      if (data && data.stat_data) return structuredClone(data);
    }
  };
  const initvar = text => JSON.parse(/<initvar>([^]*?)<\\/initvar>/.exec(text)?.[1] || '{}');
  const initialize = async () => {
    const last = getLastMessageId(), data = newest(last + 1) || {stat_data: {...defaults}, schema: '结构'};
    await pause(10);
    if (last === 0) {
      const [greeting] = getChatMessages(0, {include_swipes: true});
      log.push('initialize');
      await setChatMessages([{message_id: 0, swipes_data: greeting.swipes.map((text, index) => greeting.swipes_data[index]?.stat_data
        ? greeting.swipes_data[index] : {stat_data: {...defaults, ...initvar(text)}, schema: '结构'})}]);
    } else replaceVariables(data, {type: 'message'});
  };
  const wait = () => !times.polls ? pause(times.gap) : new Promise(resolve => {
    let count = 0;
    const timer = setInterval(() => { if (++count === times.polls) { clearInterval(timer); resolve(); } }, times.gap / times.polls);
  });
  const update = async id => {
    const data = newest(id || 1);
    if (!data) return;
    log.push('read');
    await wait();
    const steps = /<JSONPatch>([^]*?)<\\/JSONPatch>/.exec(getChatMessages(id)[0].message);
    for (const step of steps ? JSON.parse(steps[1]) : []) data.stat_data.灯油 += step.value;
    await updateVariablesWith(() => data, {type: 'message', message_id: id});
    log.push('written');
    await setChatMessages([{message_id: id}], {refresh: 'affected'});
  };
  let opened, listening = [];
  const open = async id => {
    if (id === opened) return;
    opened = id;
    listening.splice(0).forEach(listener => listener.stop());
    await initialize();
    const listener = id => { const done = update(id); if (!times.loose) return done; };
    let taken = -Infinity;
    const received = id => {
      if (performance.now() - taken < (times.throttle || 0)) { log.push('dropped'); return; }
      taken = performance.now();
      return listener(id);
    };
    listening = [eventOn(tavern_events.MESSAGE_SENT, listener), eventOn(tavern_events.MESSAGE_RECEIVED, received)];
  };
  const start = async () => {
    await pause(times.boot);
    initializeGlobal('Mvu', {});
    eventOn(tavern_events.CHAT_CHANGED, open);
    await open(SillyTavern.getCurrentChatId());
  };
  if (times.boot) start();
  else await start();
  log.push('evaluated');
`;

module.exports = {address, source};
