// SPANSMITH — audio.js
// All sound is synthesised with WebAudio: no audio files, no network.
// Creaks rise in pitch as a beam nears breaking; thuds, clicks, a fanfare
// arpeggio on a held bridge, and a low engine hum while the truck drives.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.lastCreak = 0;
  }

  ensure() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) this.stopEngine();
  }

  tone(freq, dur, type, vol, slideTo) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol, lowFreq) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowFreq ?? 800;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t0);
  }

  click() { this.tone(1400, 0.05, 'square', 0.08); }
  place() { this.tone(520, 0.09, 'triangle', 0.16, 340); }
  denied() { this.tone(180, 0.16, 'sawtooth', 0.12, 120); }
  erase() { this.tone(300, 0.08, 'triangle', 0.12, 520); }
  snap() { this.tone(900, 0.07, 'sine', 0.2, 500); }

  // A wooden creak: pitch climbs with the strain passed in (0..1).
  creak(strain) {
    const now = performance.now();
    if (now - this.lastCreak < 140) return;
    this.lastCreak = now;
    const f = 140 + strain * 420;
    this.tone(f, 0.22, 'sawtooth', 0.05 + strain * 0.05, f * 0.7);
  }

  thud(strength = 1) {
    this.tone(70, 0.22, 'sine', 0.35 * strength, 38);
    this.noise(0.14, 0.18 * strength, 500);
  }

  breakSnap() {
    this.noise(0.18, 0.3, 2400);
    this.tone(220, 0.12, 'square', 0.12, 90);
  }

  boom() {
    this.tone(55, 0.7, 'sine', 0.4, 28);
    this.noise(0.5, 0.25, 300);
  }

  fanfare() {
    if (this.muted) return;
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.28, 'triangle', 0.2), i * 110);
    });
  }

  startEngine() {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || this.engineOsc) return;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(filter).connect(this.engineGain).connect(ctx.destination);
    this.engineOsc.start();
  }

  setEngine(speed01) {
    if (!this.engineOsc || !this.engineGain) return;
    this.engineOsc.frequency.value = 50 + speed01 * 60;
    this.engineGain.gain.value = this.muted ? 0 : 0.03 + speed01 * 0.04;
  }

  stopEngine() {
    if (!this.engineOsc) return;
    try { this.engineOsc.stop(); } catch { /* already stopped */ }
    this.engineOsc = null;
    this.engineGain = null;
  }
}
