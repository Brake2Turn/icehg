// The cannon (§7, §8.4), made with Web Audio so there's no sound file to download.
// Phones only allow sound after a tap, so the first tap anywhere in the app unlocks it.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let last = 0;

export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.8;
      master.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 1.6);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    // No audio on this device; the game works without it.
  }
}

/** Listen for the first taps and key presses (and keep resuming after the phone suspends audio). */
export function installAudioUnlock() {
  const opts = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', unlockAudio, opts);
  window.addEventListener('keydown', unlockAudio, opts);
}

/** One cannon shot. `when` is seconds from now (for a volley). Quietly does nothing if audio isn't unlocked. */
export function cannon(volume = 1, when = 0) {
  if (!ctx || !master || !noise || ctx.state !== 'running') return;
  const t = Math.max(ctx.currentTime + when, last + 0.25);
  last = t;
  // The boom: a low thump that drops in pitch
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(95, t);
  osc.frequency.exponentialRampToValueAtTime(30, t + 0.7);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.95 * volume, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + 1.6);
  // The crack and the rumble after it
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1400, t);
  lp.frequency.exponentialRampToValueAtTime(180, t + 1.2);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.55 * volume, t + 0.008);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
  src.connect(lp).connect(ng).connect(master);
  src.start(t);
  src.stop(t + 1.5);
}

/** A short buzz on phones that support it (Android). iPhones ignore this. */
export function buzz(ms = 40) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // ignore
  }
}
