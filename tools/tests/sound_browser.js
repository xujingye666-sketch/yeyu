"use strict";
// Interface sounds: every recording ships and decodes, each is asked for where it belongs, and the volume rules them all.
const assert = require('assert');
const {openStreamPage} = require('./helpers/stream-page');

(async () => {
  const {page, close} = await openStreamPage({viewport: {width: 390, height: 844}, hasTouch: true});
  try {
    const missing = await page.evaluate(async () => {
      const context = new OfflineAudioContext(1, 1, 48000), files = Object.values(SOUND_CLIPS).flatMap(clip => clip.files), bad = [];
      for (const file of files) {
        const sound = await soundAsset(file).then(data => context.decodeAudioData(data)).catch(() => null);
        const peak = sound && Math.max(...sound.getChannelData(0).map(Math.abs));
        if (!sound || sound.duration > 1.6 || peak < 0.02 || peak >= 1) bad.push([file, sound && sound.duration, peak]);
      }
      return bad;
    });
    assert.deepStrictEqual(missing, [], '每条录音都在包里、能解码、有声音且不削波');
    const heard = await page.evaluate(async () => {
      const played = [], wait = ms => new Promise(resolve => setTimeout(resolve, ms)), start = window.startSound;
      window.startSound = sound => { played.push([sound.name, soundVolume()]); start(sound); };
      const take = () => played.splice(0);
      await _sound.opening;
      D.settings.soundVolume = 0;
      playSound('flip');
      await wait(100);
      const off = take();
      switchAppPage('settings');
      const slider = $('s-sound-volume').closest('.slider-field').querySelector('input[type=range]');
      slider.value = '80';
      slider.dispatchEvent(new Event('input', {bubbles: true}));
      await wait(150);
      slider.dispatchEvent(new Event('change', {bubbles: true}));
      await wait(150);
      const preview = take();
      switchAppPage('chat');
      const saved = soundVolume();
      D.settings.soundVolume = 50;
      playSound('tick');
      playSound('tick');
      playSound('settle');
      await wait(150);
      const together = take(), make = AudioContext.prototype.createBufferSource;
      AudioContext.prototype.createBufferSource = () => { throw new Error('没有声音设备'); };
      let escaped = '';
      try { playSound('flip'); await wait(100); } catch (error) { escaped = error.message; }
      AudioContext.prototype.createBufferSource = make;
      return {off, preview, saved, together, escaped, asked: take().length};
    });
    assert.deepStrictEqual(heard.off, [], '音量为 0 时不出声');
    assert.deepStrictEqual(heard.preview, [['notch', 80], ['done', 80]], '拖动音量条按拖到的音量试听');
    assert.strictEqual(heard.saved, 0, '没有保存就离开设置页，音量回到原值');
    assert.deepStrictEqual([heard.escaped, heard.asked], ['', 1], '放不出声音时不影响它陪着的动作');
    assert.deepStrictEqual(heard.together, [['tick', 50], ['settle', 50]], '同一瞬间的多次拨片只响一次');
  } finally {
    await close();
  }
  console.log('interface sounds ship, follow the volume and never pile up');
})().catch(error => {
  console.error(error.stack || error);
  process.exit(1);
});
