// ===== Sound =====
// Short recorded sounds that answer a hand or mark something arriving. One AudioContext serves the session: it opens
// after the first touch, sleeps once nothing has sounded for a while, and drops a sound that could only come late.
// Nothing in the app waits for a sound or depends on it. How loud it is comes from the settings; 0 is off.
var SOUND_VOLUME_DEFAULT = 50,
  SOUND_IDLE_MS = 4000,
  SOUND_LATE_MS = 300,
  // files: takes of the same sound, never the same one twice running. vary: how far the pitch wanders from take to take,
  // slightly where a tone is heard, since they are all tuned to one another.
  // every: the least time between two, for what follows a moving finger or wheel. hush: the sound this one cuts off.
  SOUND_CLIPS = {
    tick: { files: ['wheel-tick-1', 'wheel-tick-2', 'wheel-tick-3'], vary: 0.02, every: 24 },
    settle: { files: ['wheel-settle'], hush: 'tick' },
    road: { files: ['wheel-road'], vary: 0.01 },
    book: { files: ['wheel-book'] },
    send: { files: ['send'], vary: 0.01 },
    done: { files: ['done'], vary: 0.005 },
    flip: { files: ['flip'], vary: 0.03 },
    notch: { files: ['notch'], vary: 0.03, every: 45 },
    lamp: { files: ['lamp'] },
    drop: { files: ['drop'], vary: 0.015 },
  },
  _sound = {
    context: null,
    opening: null,
    buffers: new Map(),
    voices: new Set(),
    last: new Map(),
    waiting: null,
    idle: 0,
    preview: null,
  };
function normalizeSoundVolume(level) {
  var value = Math.round(Number(level));
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : SOUND_VOLUME_DEFAULT;
}
// The settings page lets a volume be heard before it is saved; null returns to the saved one.
function previewSoundVolume(level) {
  _sound.preview = level;
}
function soundVolume() {
  return normalizeSoundVolume(_sound.preview == null ? D && D.settings && D.settings.soundVolume : _sound.preview);
}
function soundAsset(name) {
  return new Promise(function (resolve, reject) {
    var request = new XMLHttpRequest(),
      fail = function () {
        reject(new Error('Sound unavailable: ' + name));
      };
    request.open('GET', 'audio/' + name + '.wav');
    request.responseType = 'arraybuffer';
    request.onload = function () {
      // Android serves file:///android_asset with status 0.
      var ok = (request.status === 0 || request.status === 200) && request.response && request.response.byteLength;
      if (ok) resolve(request.response);
      else fail();
    };
    request.onerror = fail;
    request.send();
  });
}
// Opens the output and decodes the recordings once. A recording that cannot be read stays silent.
function openSound() {
  if (_sound.opening) return _sound.opening;
  try {
    _sound.context = new AudioContext({ latencyHint: 'interactive' });
  } catch {
    return (_sound.opening = Promise.resolve());
  }
  restSoundLater(0);
  return (_sound.opening = Promise.all(
    Object.values(SOUND_CLIPS)
      .flatMap((clip) => clip.files)
      .map(function (name) {
        return soundAsset(name)
          .then((data) => _sound.context.decodeAudioData(data))
          .then(
            function (buffer) {
              _sound.buffers.set(name, buffer);
            },
            function () {}
          );
      })
  ));
}
// Resolves once sounds can start at once, for a moment that is worth waiting for one.
function wakeSound() {
  if (!soundVolume() || document.hidden) return Promise.resolve();
  return openSound().then(function () {
    // The page may have gone away while the recordings were read.
    if (!_sound.context || document.hidden) return;
    restSoundLater(0);
    return _sound.context.resume().catch(function () {});
  });
}
function restSoundLater(seconds) {
  clearTimeout(_sound.idle);
  _sound.idle = setTimeout(restSound, seconds * 1000 + SOUND_IDLE_MS);
}
function restSound() {
  if (_sound.context && _sound.context.state === 'running') _sound.context.suspend().catch(function () {});
}
// options: gain and rate shape this one take, delay (seconds) lets it meet a motion that starts later.
function playSound(name, options) {
  try {
    askForSound(name, options);
  } catch (error) {
    // Whatever the sound went with goes on without it.
    console.warn('音效播放失败', error);
  }
}
function askForSound(name, options) {
  var clip = SOUND_CLIPS[name],
    now = performance.now(),
    sound = { name: name, options: options || {}, at: now };
  if (!soundVolume() || document.hidden || now - (_sound.last.get(name) || -Infinity) < (clip.every || 0)) return;
  _sound.last.set(name, now);
  if (_sound.context && _sound.context.state === 'running' && _sound.buffers.size) return startSound(sound);
  // Of what comes while the output wakes, only the latest is still worth hearing.
  _sound.waiting = sound;
  wakeSound()
    .then(function () {
      if (_sound.waiting !== sound) return;
      _sound.waiting = null;
      if (performance.now() - now < SOUND_LATE_MS) startSound(sound);
    })
    .catch(function (error) {
      console.warn('音效播放失败', error);
    });
}
function startSound(sound) {
  var clip = SOUND_CLIPS[sound.name],
    context = _sound.context,
    takes = clip.files.filter((file) => _sound.buffers.has(file) && (clip.files.length < 2 || file !== clip.last)),
    file = takes[Math.floor(Math.random() * takes.length)],
    delay = sound.options.delay || 0;
  if (!file || context.state !== 'running' || document.hidden) return;
  clip.last = file;
  _sound.voices.forEach(function (voice) {
    if (voice.name === clip.hush) voice.source.stop();
  });
  var source = context.createBufferSource(),
    volume = context.createGain(),
    voice = { name: sound.name, source: source };
  source.buffer = _sound.buffers.get(file);
  source.playbackRate.value = (sound.options.rate || 1) * (1 + (Math.random() * 2 - 1) * (clip.vary || 0));
  volume.gain.value = (soundVolume() / 100) * (sound.options.gain == null ? 1 : sound.options.gain);
  source.connect(volume).connect(context.destination);
  source.onended = function () {
    _sound.voices.delete(voice);
    volume.disconnect();
  };
  _sound.voices.add(voice);
  source.start(context.currentTime + delay);
  restSoundLater(delay + source.buffer.duration);
}
document.addEventListener('visibilitychange', function () {
  if (!document.hidden) return;
  _sound.waiting = null;
  _sound.voices.forEach((voice) => voice.source.stop());
  restSound();
});
// Ready before it is first wanted, and out of the way of what the first touch sets off.
document.addEventListener(
  'pointerup',
  function () {
    setTimeout(function () {
      if (soundVolume()) openSound();
    }, 700);
  },
  { once: true, capture: true, passive: true }
);
