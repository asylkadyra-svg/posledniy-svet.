// Процедурные звуки на Web Audio API, без файлов.
let ctx, master, noiseBuf;
export let muted = false;
export function initAudio() {
  if (ctx) return ctx.resume();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.35; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.35; }
function tone(type, f1, f2, dur, vol) {
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur);
}
function noise(dur, vol, freq) {
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur);
}
export function sfx(name, vol = 1) {
  if (!ctx || muted || vol <= 0.02) return;
  if (name === 'shot0') tone('square', 700, 180, 0.09, 0.18 * vol);
  if (name === 'shot1') noise(0.18, 0.5 * vol, 2500);
  if (name === 'shot2') tone('sawtooth', 1600, 80, 0.4, 0.4 * vol);
  if (name === 'hit') tone('triangle', 260, 90, 0.1, 0.35 * vol);
  if (name === 'dash') noise(0.22, 0.35 * vol, 1200);
  if (name === 'boom') { noise(0.6, 0.8 * vol, 700); tone('sine', 120, 35, 0.5, 0.6 * vol); }
  if (name === 'pick') tone('sine', 440, 1320, 0.22, 0.35 * vol);
}
