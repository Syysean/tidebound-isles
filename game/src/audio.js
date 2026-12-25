// Tidebound Isles — tiny procedural soundscape. No files: surf noise, a warm
// three-note pad and little glass chimes, all made with the Web Audio API.
(function () {
  'use strict';
  const TIDE = window.TIDE;

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.started = false;
      this.muted = false;
    }
    start() {
      if (this.started) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.32;
        this.master.connect(this.ctx.destination);
        this.started = true;
        this._surf();
        this._pad();
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } catch (e) { this.started = false; }
    }
    _surf() {
      const ctx = this.ctx;
      const len = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const wht = Math.random() * 2 - 1;
        last = (last + 0.02 * wht) / 1.02;
        d[i] = last * 3.2 + wht * 0.12;
      }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 520; filt.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.value = 0.12;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12;
      const lg = ctx.createGain(); lg.gain.value = 0.055;
      lfo.connect(lg); lg.connect(g.gain); lfo.start();
      src.connect(filt); filt.connect(g); g.connect(this.master); src.start();
      const high = ctx.createBiquadFilter(); high.type = 'bandpass'; high.frequency.value = 1700; high.Q.value = 0.7;
      const hg = ctx.createGain(); hg.gain.value = 0.018;
      const src2 = ctx.createBufferSource(); src2.buffer = buf; src2.loop = true; src2.connect(high); high.connect(hg); hg.connect(this.master); src2.start();
    }
    _pad() {
      const ctx = this.ctx;
      const freqs = [110.0, 164.81, 246.94, 329.63];
      freqs.forEach((f, i) => {
        const o = ctx.createOscillator(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = f;
        o.detune.value = (i - 1.5) * 3.3;
        const g = ctx.createGain(); g.gain.value = 0.022 / (1 + i * 0.25);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.045 + i * 0.013;
        const lg = ctx.createGain(); lg.gain.value = 0.012;
        lfo.connect(lg); lg.connect(g.gain); lfo.start();
        o.connect(g); g.connect(this.master); o.start();
      });
    }
    chime(kind = 'soft') {
      if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
      const ctx = this.ctx;
      const notes = kind === 'big' ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : kind === 'quest' ? [659.25, 830.61, 987.77] : [880, 1108.73];
      notes.forEach((f, i) => {
        const t = ctx.currentTime + i * 0.09;
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.055, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'big' ? 1.8 : 1.1));
        o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 2.0);
      });
    }
    thud() {
      if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.25);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.35);
    }
    bell() {
      if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
      const ctx = this.ctx, t = ctx.currentTime;
      [196, 392, 587.33, 784].forEach((f, i) => {
        const o = ctx.createOscillator(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = f;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07 / (1 + i * 0.4), t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2 - i * 0.3);
        o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 3.3);
      });
    }
    shutter() {
      if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
      const ctx = this.ctx, t = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * 0.06), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) * 0.5;
      const src = ctx.createBufferSource(); src.buffer = buf;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
      const g = ctx.createGain(); g.gain.value = 0.12;
      src.connect(hp); hp.connect(g); g.connect(this.master); src.start(t);
    }
    horn() {
      if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
      const ctx = this.ctx, t = ctx.currentTime;
      [146.83, 185].forEach((f, i) => {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.03, t + 0.45);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        o.connect(lp); lp.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.6);
      });
    }
  }

  TIDE.AudioEngine = AudioEngine;
})();
