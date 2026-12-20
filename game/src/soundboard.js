// All sound is synthesised with WebAudio (no audio files): wind that rises with speed,
// chimes for rings, a bell for a delivery, crumples for gulls and crashes, and a gentle
// music-box tune. Audio starts on the first key press or click, as browsers require.

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];

export function createSoundboard() {
  let ctx = null;
  let master = null;
  let windGain = null;
  let windFilter = null;
  let musicTimer = 0;
  let musicStep = 0;
  let muted = false;

  function noiseBuffer(seconds) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    return buf;
  }

  function tone(freq, start, dur, type = 'sine', gain = 0.2) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(master);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  function noiseBurst(start, dur, freq, gain) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(dur + 0.1);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f).connect(g).connect(master);
    src.start(start);
  }

  return {
    /** Creates the audio graph on the first user gesture. */
    unlock() {
      if (ctx) {
        if (ctx.state === 'suspended') ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.7;
      master.connect(ctx.destination);
      const wind = ctx.createBufferSource();
      wind.buffer = noiseBuffer(3);
      wind.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 400;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      wind.connect(windFilter).connect(windGain).connect(master);
      wind.start();
    },

    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.7;
      return muted;
    },

    /** Called every frame with the plane's speed: the wind's loudness and brightness follow it. */
    update(dt, speed, flying) {
      if (!ctx) return;
      const target = flying ? Math.min(0.28, 0.04 + speed * 0.007) : 0.02;
      windGain.gain.value += (target - windGain.gain.value) * Math.min(1, dt * 3);
      windFilter.frequency.value = 250 + speed * 45;
      // Music box: one soft note every half second on a pentatonic scale.
      musicTimer -= dt;
      if (musicTimer <= 0) {
        musicTimer = 0.5;
        const phrase = [0, 2, 4, 3, 5, 4, 2, 1, 0, 3, 5, 7, 6, 4, 2, 0];
        const note = SCALE[phrase[musicStep % phrase.length] % SCALE.length];
        if (musicStep % 4 !== 3) tone(392 * 2 ** (note / 12), ctx.currentTime, 0.9, 'triangle', 0.035);
        if (musicStep % 8 === 0) tone(196 * 2 ** (SCALE[phrase[(musicStep / 8) % 4]] / 12), ctx.currentTime, 1.8, 'sine', 0.04);
        musicStep++;
      }
    },

    play(event) {
      if (!ctx) return;
      const t = ctx.currentTime;
      switch (event) {
        case 'ring':
          [0, 4, 7, 12].forEach((n, i) => tone(660 * 2 ** (n / 12), t + i * 0.06, 0.5, 'sine', 0.16));
          break;
        case 'miss':
          tone(220, t, 0.3, 'triangle', 0.12);
          break;
        case 'launch':
          noiseBurst(t, 0.6, 900, 0.3);
          break;
        case 'gull':
          tone(1300, t, 0.12, 'square', 0.06);
          tone(1100, t + 0.1, 0.15, 'square', 0.05);
          noiseBurst(t, 0.25, 2500, 0.3);
          break;
        case 'touchdown':
          noiseBurst(t, 0.35, 500, 0.35);
          break;
        case 'delivered':
          [0, 7, 12, 16, 19].forEach((n, i) => tone(523 * 2 ** (n / 12), t + i * 0.09, 1.2, 'sine', 0.14));
          tone(1046, t + 0.5, 2, 'triangle', 0.08);
          break;
        case 'crash':
          noiseBurst(t, 0.8, 700, 0.5);
          noiseBurst(t + 0.1, 0.6, 2000, 0.25);
          break;
        case 'click':
          tone(880, t, 0.08, 'triangle', 0.08);
          break;
        default:
          break;
      }
    },
  };
}
