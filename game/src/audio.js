// audio.js — fully synthesised WebAudio sound: engine hum, drift hiss,
// item jingles, hits, countdown beeps, finish fanfare and a light
// festival music loop. Starts on first user interaction; M mutes.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.driftNode = null;
    this.musicTimer = null;
    this.musicStep = 0;
  }

  // Must be called from a user gesture at least once.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    this.startMusic();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  tone(freq, dur, { type = 'sine', vol = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, { vol = 0.2, freq = 1200, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  startEngine() {
    if (!this.ctx || this.engineOsc) return;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
  }

  // speedRatio 0..1.35, racing gates the hum on/off.
  updateEngine(speedRatio, racing, drifting) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const target = racing ? 0.028 + speedRatio * 0.03 : 0;
    this.engineGain.gain.setTargetAtTime(this.muted ? 0 : target, t, 0.08);
    this.engineOsc.frequency.setTargetAtTime(52 + speedRatio * 165, t, 0.06);
    if (drifting && racing && !this.muted && Math.random() < 0.35) {
      this.noise(0.09, { vol: 0.05, freq: 2400 + Math.random() * 900 });
    }
  }

  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    // Gentle pentatonic festival loop: plucked melody over a soft bass.
    const melody = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 440,
      523.25, 587.33, 659.25, 880, 783.99, 659.25, 587.33, 523.25];
    const bass = [130.81, 196, 146.83, 196];
    const tick = () => {
      if (!this.muted) {
        const i = this.musicStep;
        this.tone(melody[i % melody.length], 0.34, { type: 'triangle', vol: 0.045 });
        if (i % 4 === 0) this.tone(bass[(i / 4) % bass.length], 0.9, { type: 'sine', vol: 0.06 });
        if (i % 2 === 1) this.noise(0.04, { vol: 0.012, freq: 6000 });
      }
      this.musicStep++;
      this.musicTimer = setTimeout(tick, 300);
    };
    tick();
  }

  countdownBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.55 : 0.22, { type: 'square', vol: 0.12 });
  }
  itemPickup() {
    this.tone(659.25, 0.12, { type: 'triangle', vol: 0.16 });
    this.tone(987.77, 0.2, { type: 'triangle', vol: 0.16, delay: 0.09 });
  }
  rouletteTick() { this.tone(1200, 0.04, { type: 'square', vol: 0.05 }); }
  boost() { this.noise(0.5, { vol: 0.16, freq: 900 }); this.tone(220, 0.5, { type: 'sawtooth', vol: 0.07, slideTo: 660 }); }
  shieldUp() { this.tone(523.25, 0.35, { type: 'sine', vol: 0.14, slideTo: 1046.5 }); }
  dropSlick() { this.tone(400, 0.25, { type: 'sine', vol: 0.12, slideTo: 140 }); }
  seekerLaunch() { this.tone(700, 0.45, { type: 'square', vol: 0.08, slideTo: 1500 }); }
  hit() { this.noise(0.3, { vol: 0.22, freq: 500 }); this.tone(160, 0.35, { type: 'sawtooth', vol: 0.14, slideTo: 60 }); }
  shieldBlock() { this.tone(1046.5, 0.3, { type: 'triangle', vol: 0.16, slideTo: 1568 }); }
  bump() { this.noise(0.12, { vol: 0.12, freq: 700 }); }
  driftCharge(level) { this.tone(level >= 2 ? 1318.5 : 987.77, 0.14, { type: 'square', vol: 0.07 }); }
  lapBell() {
    this.tone(1318.5, 0.4, { type: 'sine', vol: 0.14 });
    this.tone(1760, 0.5, { type: 'sine', vol: 0.1, delay: 0.12 });
  }
  finishFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone(f, 0.42, { type: 'triangle', vol: 0.18, delay: i * 0.16 }));
  }
  uiClick() { this.tone(740, 0.07, { type: 'triangle', vol: 0.1 }); }
}
