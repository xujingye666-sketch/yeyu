'use strict';

// A card's opening page is a menu whose buttons turn the message to another opening. Such pages look for
// SillyTavern's page number and arrows on message 0 and press or read them; scripts do the same on a reply.
const assert = require('assert');
const {openAppSession} = require('./helpers/app-session');

const menu = `<html><body>
<button data-page="2" data-by="helper">森林</button><button data-page="3" data-by="arrows">海边</button>
<script>
const host = window.parent, row = () => host.document.querySelector('.mes[mesid="0"]');
const at = () => {
  const counter = row().querySelector('.swipes-counter'), parts = counter ? counter.textContent.split('/').map(part => parseInt(part, 10)) : [];
  return parts.length === 2 ? {now: parts[0], total: parts[1]} : null;
};
document.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
  const page = Number(button.dataset.page), place = at();
  if (!place || page > place.total) return triggerSlash('/sw ' + (page - 1));
  if (button.dataset.by === 'helper') return setChatMessages([{message_id: 0, swipe_id: page - 1}], {refresh: 'affected'});
  // This page goes with the opening it stands in, so the presses run on the host's clock.
  host.eval('(' + function (page) {
    let presses = 0;
    const step = () => {
      const row = document.querySelector('.mes[mesid="0"]'), now = parseInt(row.querySelector('.swipes-counter').textContent, 10);
      if (now === page || presses++ > 20) {
        window.turned = page;
        return;
      }
      row.querySelector(now < page ? '.swipe_right' : '.swipe_left').click();
      setTimeout(step, 100);
    };
    step();
  } + ')(' + page + ')');
}));
</script></body></html>`;
const card = {spec: 'chara_card_v2', spec_version: '2.0', data: {
  name: '领路人', description: '带路。', first_mes: '<menu_page/>', alternate_greetings: ['你走进森林。', '你来到海边。'],
  extensions: {regex_scripts: [{id: 'menu', scriptName: '开局页', findRegex: '/<menu_page\\/>/g', replaceString: '```html\n' + menu + '\n```', placement: [2], markdownOnly: true, disabled: false}]},
}};

(async () => {
  const app = await openAppSession({timeout: 15000}), {page} = app;
  const shown = () => page.evaluate(() => {
    const row = document.querySelector('#chat > .mes.last_mes'), message = getActiveSession(getChar().id).msgs.at(-1);
    const counter = row.querySelector('.swipes-counter');
    return {text: message.content, counter: counter.textContent.replace(/\s/g, ''), seen: !counter.hidden,
      left: !row.querySelector('.swipe_left').disabled, right: !row.querySelector('.swipe_right').disabled};
  });
  const became = text => page.waitForFunction(text => getActiveSession(getChar().id).msgs.at(-1).content === text &&
    document.querySelector('#chat .last_mes .mes_text').textContent.trim() === text, text, {timeout: 8000});
  try {
    const {id} = await app.importCard({name: '领路人.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(card))});
    await app.enterCharacter(id);
    for (const [label, text, place] of [['森林', '你走进森林。', '2/3'], ['海边', '你来到海边。', '3/3']]) {
      await page.frameLocator('#chat iframe.yeyu-card-frontend-frame').getByRole('button', {name: label}).click();
      await became(text);
      assert.deepStrictEqual(await shown(), {text, counter: place, seen: true, left: true, right: place !== '3/3'}, label + '：开局切到了所选的一条');
      // The page's own presses are over before the message goes back to the menu.
      if (label === '海边') await page.waitForFunction(() => window.turned === 3);
      await page.evaluate(async () => { while (getActiveSession(getChar().id).msgs[0].swipeId > 0) await switchOpeningGreeting(0, -1); });
    }

    // A reply: one candidate is counted but not shown to the reader; a new one is reached and left by the same arrows.
    await app.sendMessage('走吧', {mockReply: '第一种走法。'});
    assert.deepStrictEqual(await shown(), {text: '第一种走法。', counter: '1/1', seen: false, left: false, right: true}, '只有一条的回复');
    await page.evaluate(async () => {
      const message = getActiveSession(getChar().id).msgs.at(-1);
      await addMessageSwipeCandidate('第二种走法。');
      if (message.swipes.length !== 2) throw new Error('没有加上候选');
      document.querySelector('.last_mes .swipe_right').click();
    });
    await became('第二种走法。');
    assert.deepStrictEqual(await shown(), {text: '第二种走法。', counter: '2/2', seen: true, left: true, right: true}, '向右切到新候选');
    await page.evaluate(() => document.querySelector('.last_mes .swipe_left').click());
    await became('第一种走法。');
    assert.deepStrictEqual(app.pageErrors, []);
  } finally {
    await app.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
