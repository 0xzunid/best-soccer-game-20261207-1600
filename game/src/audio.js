// Synthesised sound, no audio files: a kick thump, the referee's whistle,
// a goal cheer from the crowd, and a low crowd murmur under play. All of
// it is WebAudio oscillators and filtered noise, created on first use.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let murmur = null;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  }

  function tone(freq, dur, type, gain, when = 0, slideTo = null) {
    const c = ensure();
    if (!c || muted) return;
    const t0 = c.currentTime + when;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, gain, filterFreq, when = 0) {
    const c = ensure();
    if (!c || muted) return;
    const t0 = c.currentTime + when;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.7;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(c.destination);
    src.start(t0);
  }

  function kick() {
    tone(140, 0.09, 'sine', 0.5, 0, 55);
    noise(0.05, 0.25, 900);
  }
  function pass() {
    tone(220, 0.06, 'sine', 0.25, 0, 110);
  }
  function tackle() {
    noise(0.08, 0.3, 500);
  }
  function whistle(times = 1) {
    for (let i = 0; i < times; i += 1) {
      tone(2350, 0.16, 'square', 0.08, i * 0.22);
      tone(2480, 0.16, 'square', 0.06, i * 0.22);
    }
  }
  function goal() {
    // The crowd rises: noise swell plus a little rising chant.
    noise(1.6, 0.5, 1200);
    tone(392, 0.5, 'triangle', 0.12, 0.05, 523);
    tone(523, 0.5, 'triangle', 0.12, 0.15, 659);
    tone(659, 0.7, 'triangle', 0.12, 0.3, 784);
    whistle(1);
  }
  function startMurmur() {
    const c = ensure();
    if (!c || murmur) return;
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const g = c.createGain();
    g.gain.value = muted ? 0 : 0.035;
    src.connect(filter).connect(g).connect(c.destination);
    src.start();
    murmur = { src, gain: g };
  }
  function setMuted(m) {
    muted = m;
    if (murmur) murmur.gain.value = muted ? 0 : 0.035;
  }

  return {
    kick, pass, tackle, whistle, goal, startMurmur, setMuted,
    get muted() { return muted; },
    unlock() { ensure(); },
  };
}
