// 4 silindir turbo motor + klapeli (varex) egzoz ses sentezi.
// Her ateşleme ayrı bir basınç darbesi olarak üretilir, egzoz borusu
// gecikme hatlarıyla modellenir. AudioWorklet veya ScriptProcessor içinde çalışır.

class Delay {
  constructor(n) {
    this.buf = new Float32Array(n);
    this.i = 0;
    this.lp = 0;
  }

  tick(input, feedback, damp) {
    const out = this.buf[this.i];
    this.lp += damp * (out - this.lp);
    this.buf[this.i] = input + this.lp * feedback;
    this.i = (this.i + 1) % this.buf.length;
    return out;
  }
}

class Biquad {
  constructor() {
    this.z1 = 0;
    this.z2 = 0;
    this.set('lp', 1000, 0.7, 48000);
  }

  set(type, f, q, sr) {
    const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr;
    const c = Math.cos(w);
    const al = Math.sin(w) / (2 * q);
    let b0;
    let b1;
    let b2;
    if (type === 'lp') {
      b0 = (1 - c) / 2;
      b1 = 1 - c;
      b2 = b0;
    } else if (type === 'hp') {
      b0 = (1 + c) / 2;
      b1 = -(1 + c);
      b2 = b0;
    } else {
      b0 = al;
      b1 = 0;
      b2 = -al;
    }
    const a0 = 1 + al;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * c) / a0;
    this.a2 = (1 - al) / a0;
  }

  tick(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

export class EngineDSP {
  constructor(sampleRate) {
    this.sr = sampleRate;
    this.p = { rpm: 0, load: 0, valve: 0, boost: 0, running: 0, cranking: 0, inside: 1 };
    this.rpm = 0;
    this.load = 0;
    this.valve = 0;
    this.phase = 0;      // ateşleme fazı
    this.cyl = 0;
    this.env = 0;
    this.envN = 0;
    this.amp = 1;
    this.cylAmp = [1, 0.78, 0.93, 0.7];
    this.pipeA = new Delay(Math.round(sampleRate / 92));
    this.pipeB = new Delay(Math.round(sampleRate / 151));
    this.pipeC = new Delay(Math.round(sampleRate / 233));
    this.muffler = new Biquad();
    this.muffler2 = new Biquad();
    this.body = new Biquad();
    this.popBand = new Biquad();
    this.intake = new Biquad();
    this.bov = new Biquad();
    this.dc = new Biquad();
    this.dc.set('hp', 28, 0.7, sampleRate);
    this.pops = 0;       // kalan patlama süresi
    this.popEnv = 0;
    this.popGain = 0;
    this.thump = 0;
    this.bovEnv = 0;
    this.whistlePhase = 0;
    this.crankPhase = 0;
    this.sub = 0;
    this.seed = 1234567;
    this.tail = new Float32Array(Math.round(sampleRate * 0.009));
    this.tailI = 0;
    this.block = 0;
  }

  rand() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 1073741824 - 1;
  }

  setParams(p) {
    Object.assign(this.p, p);
  }

  event(name) {
    const open = this.p.valve;
    if (name === 'lift') {
      // gaz kesme: klape açıkken patlamalar, turboda boşaltma
      if (this.p.rpm > 2600) this.pops = open ? 0.5 + Math.abs(this.rand()) * 1.1 : 0.12;
      if (this.p.boost > 0.55) this.bovEnv = 0.6 * this.p.boost;
    } else if (name === 'upshift') {
      if (this.p.load > 0.35) this.thump = open ? 1 : 0.3;
    } else if (name === 'downshift') {
      if (open && this.p.rpm > 2200) this.pops = Math.max(this.pops, 0.35);
    } else if (name === 'limiter') {
      if (open) this.thump = 0.7;
    } else if (name === 'bang') {
      this.thump = 1.2;
    }
  }

  process(left, right) {
    const sr = this.sr;
    const p = this.p;
    const n = left.length;
    this.load += (p.load - this.load) * 0.12;
    this.valve += (p.valve - this.valve) * 0.05;
    const v = this.valve;
    const load = this.load;
    const rpmNorm = Math.min(1, this.rpm / 6800);

    // klape kapalı: boğuk, açık: parlak ve gür
    const cut = (260 + rpmNorm * 620 + load * 260) * (1 - v) + (900 + rpmNorm * 2600 + load * 1200) * v;
    this.muffler.set('lp', cut, 0.8, sr);
    this.muffler2.set('lp', cut * 1.6, 0.6, sr);
    this.body.set('bp', 95 + rpmNorm * 90, 1.4, sr);
    this.intake.set('bp', 500 + rpmNorm * 1700, 1.1, sr);
    this.bov.set('bp', 3400, 0.9, sr);
    if (this.block++ % 3 === 0) this.popBand.set('bp', 420 + Math.abs(this.rand()) * 900, 1.3, sr);

    const running = p.running;
    const drive = 1.1 + v * 2.6 + load * 0.9;
    const loud = (0.36 + load * 0.42 + rpmNorm * 0.3) * (0.62 + v * 0.75);

    for (let i = 0; i < n; i++) {
      this.rpm += (p.rpm - this.rpm) * 0.0012;
      let exh = 0;
      let intake = 0;
      let extra = 0;

      if (running > 0 && this.rpm > 200) {
        const fire = this.rpm / 30; // 4 silindir dört zamanlı
        this.phase += fire / sr;
        if (this.phase >= 1) {
          this.phase -= 1;
          this.cyl = (this.cyl + 1) & 3;
          // boxer'a benzer düzensizlik: açık egzozda daha belirgin "gurultu"
          const uneven = 1 - (1 - this.cylAmp[this.cyl]) * (1.2 - rpmNorm * 0.8);
          this.amp = uneven * (1 + this.rand() * 0.09);
          this.env = 1;
          this.envN = 1;
        }
        const ph = this.phase;
        // basınç darbesi: hızlı yükselen, sönümlü
        const pulse = Math.sin(Math.min(1, ph * 2.6) * Math.PI) * (1 - ph * 0.4) - 0.34;
        this.env *= 1 - (fire * 4.2) / sr;
        this.envN *= 1 - (fire * 6) / sr;
        const noise = this.rand();
        const combustion = pulse * this.amp + noise * this.envN * (0.18 + load * 0.42 + v * 0.2);
        this.sub += (fire * 0.5) / sr;
        if (this.sub >= 1) this.sub -= 1;
        const harm = Math.sin(this.sub * 2 * Math.PI) * 0.22 * (1 - rpmNorm * 0.6)
          + Math.sin(ph * 2 * Math.PI) * 0.35
          + Math.sin(ph * 4 * Math.PI) * 0.16 * load;
        exh = combustion * 0.85 + harm * (0.55 + this.env * 0.3);
        intake = this.intake.tick(noise) * load * (0.1 + rpmNorm * 0.3);
      }

      if (this.pops > 0) {
        this.pops -= 1 / sr;
        if (this.rand() > 1 - (38 / sr) * 2) {
          this.popEnv = 1;
          this.popGain = 1.3 + Math.abs(this.rand()) * 2.4 * (0.25 + v);
        }
      }
      if (this.popEnv > 0.001) {
        const crack = this.rand() * this.popEnv * this.popGain;
        exh += this.popBand.tick(crack) * 2.2 + crack * 0.25;
        this.popEnv *= 1 - 190 / sr;
      }
      if (this.thump > 0.001) {
        extra += (this.rand() * 0.6 + Math.sin(this.thump * 40)) * this.thump * 0.32;
        this.thump *= 1 - 45 / sr;
      }

      const a = this.pipeA.tick(exh, 0.48 + v * 0.18, 0.45);
      const b = this.pipeB.tick(exh, -0.38, 0.55);
      const c = this.pipeC.tick(exh, 0.22 + v * 0.2, 0.7);
      let x = exh * 0.55 + a * 0.6 + b * 0.45 + c * 0.35 * (0.3 + v);
      x = Math.tanh(x * drive) / Math.tanh(drive * 0.75);
      let y = this.muffler2.tick(this.muffler.tick(x + extra));
      y += this.body.tick(x) * (0.55 + v * 0.35);
      // açık klapede boru ucundan gelen ham sert ses
      y += x * v * 0.12;
      y = y * loud + intake;

      // turbo ıslığı ve blow-off
      if (p.boost > 0.05 && running > 0) {
        this.whistlePhase += (1800 + p.boost * 5200 + rpmNorm * 900) / sr;
        if (this.whistlePhase >= 1) this.whistlePhase -= 1;
        y += Math.sin(this.whistlePhase * 2 * Math.PI) * p.boost * p.boost * 0.012;
      }
      if (this.bovEnv > 0.001) {
        y += this.bov.tick(this.rand()) * this.bovEnv * (0.6 + 0.4 * Math.sin(this.bovEnv * 90));
        this.bovEnv *= 1 - 9 / sr;
      }
      // marş motoru
      if (p.cranking > 0) {
        this.crankPhase += 9 / sr;
        if (this.crankPhase >= 1) this.crankPhase -= 1;
        const comp = 0.45 + 0.55 * Math.max(0, Math.sin(this.crankPhase * 2 * Math.PI));
        const whine = Math.sin(this.crankPhase * 2 * Math.PI * 62) * 0.09 + this.rand() * 0.05;
        y += whine * comp + comp * this.rand() * 0.07;
      }

      y = this.dc.tick(y);
      y = Math.tanh(y * 0.9) * 0.82;
      const d = this.tail[this.tailI];
      this.tail[this.tailI] = y;
      this.tailI = (this.tailI + 1) % this.tail.length;
      left[i] = y * 0.9 + d * 0.1;
      right[i] = y * 0.72 + d * 0.28;
    }
  }
}
