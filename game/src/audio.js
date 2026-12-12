// Procedural WebAudio: paper, wood, water, bells. No audio files, muted with M.
let audioContext = null;
let muted = false;
export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }
function ensureContext() {
  if (!audioContext) { try { audioContext = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (audioContext.state === 'suspended') audioContext.resume();
  return audioContext;
}
function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ctx = ensureContext(); if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, gain = 0.1, filterFreq = 900, delay = 0) {
  if (muted) return;
  const ctx = ensureContext(); if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = filterFreq;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(t0);
}
export const playSound = {
  card() { noiseBurst(0.12, 0.08, 2400); tone(520, 0.08, 'triangle', 0.05, 700); },
  hit() { noiseBurst(0.16, 0.16, 700); tone(120, 0.18, 'sine', 0.16, 55); },
  block() { tone(240, 0.12, 'square', 0.05, 180); noiseBurst(0.08, 0.05, 1600); },
  tide() { noiseBurst(0.7, 0.07, 500); tone(196, 0.6, 'sine', 0.05, 294); },
  bell() { tone(880, 0.7, 'sine', 0.1); tone(1318, 0.5, 'sine', 0.05, null, 0.02); },
  ballast() { noiseBurst(0.35, 0.14, 400); tone(90, 0.3, 'sine', 0.14, 45, 0.05); },
  coin() { tone(1180, 0.09, 'square', 0.05); tone(1560, 0.14, 'square', 0.05, null, 0.07); },
  hurt() { tone(220, 0.2, 'sawtooth', 0.07, 140); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'triangle', 0.1, null, i * 0.12)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.1, null, i * 0.16)); },
};
