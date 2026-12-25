/* Small square-wave notes, made in the browser. Off until someone turns it on. */
'use strict';

const Sound = (() => {
  const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319]; // C major pentatonic
  let audio = null, on = false;

  function note(frequency, delay = 0, length = 0.12, volume = 0.05) {
    if (!on || !audio) return;
    const start = audio.currentTime + delay;
    const tone = audio.createOscillator(), level = audio.createGain();
    tone.type = 'square';
    tone.frequency.value = frequency;
    level.gain.setValueAtTime(volume, start);
    level.gain.exponentialRampToValueAtTime(0.0001, start + length);
    tone.connect(level).connect(audio.destination);
    tone.start(start);
    tone.stop(start + length);
  }

  return {
    toggle() {
      on = !on;
      if (on) {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        audio.resume();
        note(784); note(1047, 0.09);
      }
      return on;
    },
    step: (k) => note(SCALE[k % SCALE.length], 0, 0.1, 0.035),
    gift: (k) => { note(SCALE[(k * 3) % SCALE.length]); note(SCALE[(k * 3) % SCALE.length] * 2, 0.07, 0.16, 0.03); },
    finish: () => [523, 659, 784, 1047].forEach((f, k) => note(f, k * 0.11, 0.22)),
    undo: () => note(330, 0, 0.09),
  };
})();
