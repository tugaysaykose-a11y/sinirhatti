// Ses: motor, rüzgâr, lastik, yağmur, korna, sinyal, çarpışma ve özgün radyo müziği.
import { EngineDSP } from './engine-dsp.js';

export const STATIONS = ['Kapalı', 'Ege FM · sakin', 'Gece Otobanı · synth', 'Yol Ritmi · tempo'];

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Audio {
  constructor() {
    this.ctx = null;
    this.station = 0;
    this.radioVol = 0.5;
    this.track = '';
  }

  async init() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    // iPhone'da sessiz tuşu açık olsa da ses gelsin
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch { /* desteklenmiyor */ }
    ctx.resume();

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp).connect(ctx.destination);

    // motor zinciri: motor → kabin filtresi → (kuru + tünel yankısı)
    this.engineIn = ctx.createGain();
    this.cabin = ctx.createBiquadFilter();
    this.cabin.type = 'lowpass';
    this.cabin.frequency.value = 3200;
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 140;
    lowShelf.gain.value = 5;
    this.engineIn.connect(this.cabin).connect(lowShelf).connect(this.master);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(2.4);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0;
    lowShelf.connect(this.reverbSend).connect(this.reverb).connect(this.master);

    try {
      await ctx.audioWorklet.addModule(new URL('./engine-worklet.js', import.meta.url));
      const node = new AudioWorkletNode(ctx, 'engine-processor', { numberOfInputs: 0, outputChannelCount: [2] });
      node.connect(this.engineIn);
      this.engine = { set: (p) => node.port.postMessage(p), event: (e) => node.port.postMessage({ event: e }) };
    } catch (err) {
      console.warn('AudioWorklet yok, yedek motor sesi:', err);
      const dsp = new EngineDSP(ctx.sampleRate);
      const node = ctx.createScriptProcessor(1024, 0, 2);
      node.onaudioprocess = (e) => dsp.process(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1));
      node.connect(this.engineIn);
      this._keep = node;
      this.engine = { set: (p) => dsp.setParams(p), event: (e) => dsp.event(e) };
    }

    this.noise = this._noiseBuffer(2);
    this.wind = this._loop('bandpass', 420, 0.5);
    this.road = this._loop('lowpass', 170, 0.7);
    this.rain = this._loop('highpass', 2200, 0.4);
    this.scrape = this._loop('bandpass', 2600, 1.5);
    this.rumble = this._rumble();
    this.radio = ctx.createGain();
    this.radio.gain.value = this.radioVol * 0.4;
    this.radio.connect(this.master);
    this._nextBeat = 0;
    this._beat = 0;
    this.horn = null;
  }

  _noiseBuffer(sec) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.06 * w) / 1.02;
      d[i] = w * 0.6 + last * 2.2;
    }
    return b;
  }

  _impulse(sec) {
    const sr = this.ctx.sampleRate;
    const b = this.ctx.createBuffer(2, sr * sec, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.6);
      // duvarlardan erken yansımalar
      for (let k = 1; k < 9; k++) d[Math.floor(sr * 0.021 * k * (c ? 1.13 : 1))] += 0.9 / k;
    }
    return b;
  }

  _loop(type, freq, q) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.master);
    src.start(0, Math.random());
    return { f, g };
  }

  _rumble() {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 60;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 280;
    const g = ctx.createGain();
    g.gain.value = 0;
    o.connect(f).connect(g).connect(this.master);
    o.start();
    return { o, g };
  }

  set(param, value, t = 0.06) {
    param.setTargetAtTime(value, this.ctx.currentTime, t);
  }

  // s: {rpm, load, boost, valve, running, cranking, speed, tunnel, windowOpen, rain, scrape, rumble, outside}
  update(s) {
    if (!this.ctx) return;
    this.engine.set({
      rpm: s.rpm, load: s.load, boost: s.boost, valve: s.valve ? 1 : 0,
      running: s.running ? 1 : 0, cranking: s.cranking ? 1 : 0,
    });
    const v = s.speed;
    const open = s.windowOpen || s.outside;
    this.set(this.cabin.frequency, open ? 9000 : 2100 + (s.valve ? 2300 : 0));
    this.set(this.engineIn.gain, open ? 1.0 : 0.78);
    this.set(this.reverbSend.gain, s.tunnel ? (open ? 1.1 : 0.5) : 0.02, 0.2);
    const w = Math.min(1, (v / 70) ** 2);
    this.set(this.wind.g.gain, w * (open ? 0.75 : 0.17));
    this.set(this.wind.f.frequency, open ? 700 + v * 9 : 320 + v * 4);
    this.set(this.road.g.gain, Math.min(0.5, v / 130) * (s.rain ? 0.8 : 1));
    this.set(this.road.f.frequency, 110 + v * 2.4);
    this.set(this.rain.g.gain, s.rain ? (s.tunnel ? 0.01 : 0.07 + v * 0.0012) : 0);
    this.set(this.scrape.g.gain, s.scrape ? 0.5 : 0, 0.02);
    this.set(this.rumble.g.gain, s.rumble && v > 3 ? 0.16 : 0, 0.02);
    this.set(this.rumble.o.frequency, 20 + v * 1.7, 0.02);
    this._radioTick();
  }

  event(name) {
    this.engine?.event(name);
  }

  _burst({ type = 'bandpass', freq = 1000, q = 1, gain = 0.5, attack = 0.005, decay = 0.2, to, dest, at }) {
    const ctx = this.ctx;
    const t = at ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(f).connect(g).connect(dest || this.master);
    src.start(t, Math.random());
    src.stop(t + attack + decay + 0.05);
  }

  _tone({ freq = 440, type = 'sine', gain = 0.2, attack = 0.005, decay = 0.2, at, dest, to }) {
    const ctx = this.ctx;
    const t = at ?? ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    o.connect(g).connect(dest || this.master);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  tick(high) {
    if (this.ctx) this._burst({ freq: high ? 2900 : 2100, q: 6, gain: 0.35, decay: 0.035 });
  }

  click() {
    if (this.ctx) this._burst({ freq: 1600, q: 3, gain: 0.3, decay: 0.05 });
  }

  chime() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone({ freq: 880, gain: 0.14, decay: 0.5, at: t });
    this._tone({ freq: 1318, gain: 0.12, decay: 0.7, at: t + 0.16 });
  }

  wiper() {
    if (this.ctx) this._burst({ freq: 900, to: 1700, q: 2, gain: 0.08, attack: 0.08, decay: 0.3 });
  }

  crash(impact) {
    if (!this.ctx) return;
    const g = Math.min(1.4, 0.25 + impact * 0.06);
    this._burst({ type: 'lowpass', freq: 900, to: 90, gain: g, decay: 0.45 });
    this._burst({ freq: 3200, q: 2, gain: g * 0.4, decay: 0.3 });
  }

  whoosh(rel, side, heavy) {
    if (!this.ctx || rel < 6) return;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, side / 4));
    pan.connect(this.master);
    this._burst({
      freq: heavy ? 260 : 700, to: heavy ? 110 : 280, q: 0.8,
      gain: Math.min(0.6, rel / 70) * (heavy ? 1.3 : 0.8), attack: 0.09, decay: heavy ? 0.8 : 0.35, dest: pan,
    });
  }

  otherHorn(heavy) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const f of heavy ? [185, 233] : [392, 494]) this._tone({ freq: f, type: 'sawtooth', gain: 0.08, attack: 0.02, decay: 0.7, at: t });
  }

  setHorn(on) {
    if (!this.ctx) return;
    if (on && !this.horn) {
      const g = this.ctx.createGain();
      g.gain.value = 0.11;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 2600;
      g.connect(f).connect(this.master);
      const os = [405, 508].map((hz) => {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz;
        o.connect(g);
        o.start();
        return o;
      });
      this.horn = { g, os };
    } else if (!on && this.horn) {
      this.horn.os.forEach((o) => o.stop(this.ctx.currentTime + 0.03));
      this.horn = null;
    }
  }

  // ---- Radyo: tarayıcıda anlık bestelenen özgün döngüler ----
  setStation(i) {
    this.station = ((i % STATIONS.length) + STATIONS.length) % STATIONS.length;
    this._beat = 0;
    if (this.ctx) this._nextBeat = this.ctx.currentTime + 0.1;
    this.track = [null, 'Körfez Sabahı', 'Far Işıkları', 'Kilometre Taşı'][this.station] || '';
  }

  setRadioVolume(v) {
    this.radioVol = Math.max(0, Math.min(1, v));
    if (this.ctx) this.set(this.radio.gain, this.radioVol * 0.4);
  }

  _radioTick() {
    if (!this.station) return;
    const ctx = this.ctx;
    const bpm = [0, 76, 98, 122][this.station];
    const step = 60 / bpm / 4; // onaltılık
    if (this._nextBeat < ctx.currentTime) this._nextBeat = ctx.currentTime + 0.05;
    const chords = [
      null,
      [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 59, 64], [55, 59, 62, 65]],
      [[50, 53, 57, 62], [46, 50, 53, 58], [41, 48, 53, 57], [48, 52, 55, 60]],
      [[52, 55, 59, 62], [48, 52, 55, 59], [55, 59, 62, 66], [50, 54, 57, 60]],
    ][this.station];
    while (this._nextBeat < ctx.currentTime + 0.25) {
      const t = this._nextBeat;
      const b = this._beat;
      const bar = Math.floor(b / 16);
      const i = b % 16;
      const chord = chords[bar % chords.length];
      const dest = this.radio;
      if (i === 0) for (const n of chord) this._tone({ freq: midi(n), type: 'triangle', gain: 0.09, attack: 0.15, decay: step * 15, at: t, dest });
      const bassOn = this.station === 1 ? i === 0 || i === 10 : i % 2 === 0;
      if (bassOn) this._tone({ freq: midi(chord[0] - 12), type: this.station === 1 ? 'sine' : 'square', gain: this.station === 1 ? 0.22 : 0.07, decay: step * 1.6, at: t, dest });
      const pattern = [0, 2, 1, 3, 2, 0, 3, 1];
      const lead = this.station === 1 ? i % 3 === 0 && (b * 7) % 5 < 3 : this.station === 2 ? true : i % 4 === 2 || i % 8 === 7;
      if (lead) {
        const note = chord[pattern[(i + bar) % pattern.length]] + 12;
        this._tone({ freq: midi(note), type: this.station === 2 ? 'sawtooth' : 'sine', gain: this.station === 2 ? 0.035 : 0.09, decay: step * 2.2, at: t, dest });
      }
      if (i % (this.station === 1 ? 8 : 4) === 0) this._tone({ freq: 130, to: 45, gain: 0.3, decay: 0.16, at: t, dest });
      if (i % 8 === 4) this._burst({ freq: 1800, q: 0.8, gain: 0.14, decay: 0.12, at: t, dest });
      if (i % 2 === 1 && this.station > 1) this._burst({ type: 'highpass', freq: 7000, gain: 0.07, decay: 0.04, at: t, dest });
      this._nextBeat += step;
      this._beat++;
    }
  }

  suspend() {
    this.setHorn(false);
    this.ctx?.suspend();
  }

  resume() {
    this.ctx?.resume();
  }
}
