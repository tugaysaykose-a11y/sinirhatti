// Araç dinamiği: motor, 8 ileri otomatik/manuel şanzıman, frenler ve direksiyon.
// DOM veya three.js bağımlılığı yoktur (node ile test edilir).
import { CAR } from './config.js';

const G = 9.81;
const RPM_PER_RADS = 60 / (2 * Math.PI);

export function engineTorque(rpm) {
  // Turbo tork platosu 1500-4400, sonrasında güç sınırlı
  if (rpm < 1000) return 200;
  if (rpm < 1500) return 200 + ((rpm - 1000) / 500) * (CAR.peakTorque - 200);
  if (rpm <= 4400) return CAR.peakTorque;
  const t = Math.min(CAR.peakTorque, CAR.peakPower / (rpm / RPM_PER_RADS));
  if (rpm > 6500) return t * Math.max(0.4, 1 - (rpm - 6500) / 700);
  return t;
}

export class Vehicle {
  constructor() {
    this.reset();
  }

  reset() {
    this.v = 0;              // m/s (geri viteste negatif)
    this.rpm = 0;
    this.gear = 1;
    this.selector = 'P';     // P R N D M
    this.sport = false;
    this.engineOn = false;
    this.cranking = 0;
    this.throttle = 0;
    this.brake = 0;
    this.effThrottle = 0;
    this.boost = 0;
    this.shiftTimer = 0;
    this.shiftDir = 0;
    this.limiter = 0;
    this.abs = false;
    this.tcs = false;
    this.accel = 0;
    this.latAccel = 0;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.fuel = CAR.tank * 0.8;
    this.fuelRate = 0;       // L/saat
    this.holdTimer = 0;
    this.events = [];
  }

  start() {
    if (this.engineOn || this.cranking > 0 || this.fuel <= 0) return;
    this.cranking = 0.9;
    this.events.push('crank');
  }

  stop() {
    if (!this.engineOn) return;
    this.engineOn = false;
    this.events.push('stop');
  }

  // Vites seçici. Güvenlik kilitleri gerçek araçtaki gibi.
  select(sel) {
    if (sel === this.selector) return true;
    const speed = Math.abs(this.v);
    if ((sel === 'P' || sel === 'R') && speed > 2) return false;
    if ((sel === 'D' || sel === 'M') && this.v < -2) return false;
    if (this.selector === 'P' && this.brake < 0.1 && speed < 0.5 && sel !== 'N') {
      // oyun kolaylığı: frene basılı değilse de izin ver
    }
    if (sel === 'D' || sel === 'M') {
      if (this.selector !== 'D' && this.selector !== 'M') this.gear = this._bestGear();
    }
    if (sel === 'R') this.gear = 1;
    this.selector = sel;
    this.events.push('selector');
    return true;
  }

  _rpmFor(gear, v = this.v) {
    return (Math.abs(v) / CAR.wheelRadius) * CAR.gears[gear - 1] * CAR.finalDrive * RPM_PER_RADS;
  }

  _bestGear() {
    for (let g = 1; g <= 8; g++) if (this._rpmFor(g) < 2800) return g;
    return 8;
  }

  paddle(dir) {
    if (this.selector === 'D') {
      this.selector = 'M';
      this.events.push('selector');
    }
    if (this.selector !== 'M') return;
    const next = this.gear + dir;
    if (next < 1 || next > 8) return;
    if (dir < 0 && this._rpmFor(next) > CAR.redline - 150) {
      this.events.push('deny');
      return;
    }
    this._shift(next);
  }

  _shift(next) {
    if (next === this.gear) return;
    this.shiftDir = Math.sign(next - this.gear);
    this.gear = next;
    this.shiftTimer = this.sport || this.selector === 'M' ? 0.14 : 0.26;
    this.events.push(this.shiftDir > 0 ? 'upshift' : 'downshift');
  }

  _autoShift(dt) {
    this.holdTimer -= dt;
    if (this.shiftTimer > 0 || this.holdTimer > 0) return;
    const t = this.throttle;
    const sport = this.sport;
    const up = sport ? 3200 + t * 3300 : 1750 + t * t * 4500;
    const down = sport ? 2100 + t * 1800 : 1150 + t * 1100;
    const rpm = this._rpmFor(this.gear);
    const cruise = !sport && t < 0.55 && this.gear >= 4 && this.gear < 8 && this._rpmFor(this.gear + 1) > 1550;
    if (this.gear < 8 && (rpm > up || cruise) && t > 0.02) {
      this._shift(this.gear + 1);
      this.holdTimer = 0.45;
    } else if (this.gear > 1 && rpm < down) {
      this._shift(this.gear - 1);
      this.holdTimer = 0.3;
    } else if (t > 0.85 && this.gear > 1) {
      // kickdown
      let g = this.gear;
      while (g > 1 && this._rpmFor(g - 1) < CAR.redline - 900) g--;
      if (g !== this.gear) {
        this._shift(g);
        this.holdTimer = 0.9;
      }
    } else if (this.brake > 0.35 && this.gear > 2 && this._rpmFor(this.gear - 1) < (sport ? 4200 : 2600)) {
      this._shift(this.gear - 1);
      this.holdTimer = 0.3;
    }
  }

  // input: {throttle 0..1, brake 0..1, steer -1..1, handbrake bool}
  // env: {grip 0..1, grade}
  update(dt, input, env = {}) {
    const grip = env.grip ?? 1;
    const grade = env.grade ?? 0;
    this.throttle = input.throttle;
    this.brake = input.brake;

    if (this.cranking > 0) {
      this.cranking -= dt;
      if (this.cranking <= 0) {
        this.engineOn = true;
        this.rpm = 1900;
        this.events.push('started');
      }
    }

    const sel = this.selector;
    const inDrive = sel === 'D' || sel === 'M' || sel === 'R';
    const dir = sel === 'R' ? -1 : 1;
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);

    if (this.engineOn && sel === 'D') this._autoShift(dt);
    if (this.engineOn && sel === 'M') {
      // Manuelde sadece stop etmeyi önle
      if (this.gear > 1 && this._rpmFor(this.gear) < 950 && this.shiftTimer <= 0) this._shift(this.gear - 1);
    }

    // --- Motor devri ---
    const ratio = sel === 'R' ? CAR.reverse : CAR.gears[this.gear - 1];
    const wheelRpm = (Math.abs(this.v) / CAR.wheelRadius) * ratio * CAR.finalDrive * RPM_PER_RADS;
    let thr = this.engineOn ? this.throttle : 0;
    if (this.limiter > 0) {
      this.limiter -= dt;
      thr = 0;
    }
    let targetRpm = 0;
    let coupled = false;
    if (this.engineOn) {
      if (inDrive) {
        const stall = CAR.idleRpm + thr * 1900;
        targetRpm = Math.max(wheelRpm, stall);
        coupled = wheelRpm >= stall - 50;
      } else {
        targetRpm = CAR.idleRpm + thr * (CAR.redline - CAR.idleRpm + 200);
      }
      const rate = coupled ? 18 : thr > 0.05 ? 7 : 4;
      this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * rate);
      if (this.rpm >= CAR.redline) {
        this.rpm = CAR.redline - 180;
        this.limiter = 0.06;
        this.events.push('limiter');
      }
    } else {
      this.rpm = this.cranking > 0 ? 250 : Math.max(0, this.rpm - 2500 * dt);
    }
    this.effThrottle = thr;

    // Turbo gecikmesi
    const boostTarget = thr * Math.min(1, Math.max(0, (this.rpm - 1100) / 900));
    this.boost += (boostTarget - this.boost) * Math.min(1, dt * (boostTarget > this.boost ? 3.2 : 9));

    // --- Kuvvetler ---
    let drive = 0;
    if (this.engineOn && inDrive) {
      const torque = engineTorque(this.rpm) * thr * (0.7 + 0.3 * this.boost);
      // tork konvertörü çarpanı
      const slip = wheelRpm / Math.max(this.rpm, 1);
      const converter = this.gear === 1 || sel === 'R' ? 1 + 0.45 * Math.max(0, 1 - slip) : 1;
      drive = (torque * converter * ratio * CAR.finalDrive * CAR.driveEfficiency) / CAR.wheelRadius;
      if (this.shiftTimer > 0) drive *= 0.25;
      // sürünme (creep)
      if (thr < 0.05 && Math.abs(this.v) < 2 && this.brake < 0.05) drive += 1300 * (1 - Math.abs(this.v) / 2);
      if (thr < 0.02 && Math.abs(this.v) > 4) drive -= (this.rpm / CAR.redline) * ratio * 420; // motor freni
      const maxTraction = CAR.mass * G * 0.56 * grip;
      this.tcs = drive > maxTraction;
      drive = Math.min(drive, maxTraction) * dir;
      if (this.v * dir >= CAR.topSpeed && drive * dir > 0) drive = 0;
      if (sel === 'R' && -this.v > 11) drive = 0;
    } else {
      this.tcs = false;
    }

    const speed = Math.abs(this.v);
    const drag = 0.5 * 1.2 * CAR.cd * CAR.frontalArea * speed * speed;
    const roll = speed > 0.1 ? CAR.rolling * CAR.mass * G : 0;
    let brakeF = this.brake * CAR.mass * G * 1.08 * grip;
    this.abs = this.brake > 0.75 && speed > 6 && grip * 1.08 * this.brake > grip * 0.95;
    if (input.handbrake) brakeF += CAR.mass * G * 0.45 * grip;
    if (sel === 'P') brakeF += CAR.mass * G;

    const slope = -CAR.mass * G * grade;
    const sign = this.v > 0 ? 1 : this.v < 0 ? -1 : 0;
    const resist = drag + roll + brakeF;
    let force = drive + slope - sign * resist;
    const prev = this.v;
    this.v += (force / CAR.mass) * dt;
    // Sürtünme hızı tersine çeviremez
    if ((prev > 0 && this.v < 0) || (prev < 0 && this.v > 0)) this.v = 0;
    if (prev === 0 && Math.abs(drive + slope) <= brakeF + 60) this.v = 0;
    this.accel = (this.v - prev) / Math.max(dt, 1e-4);

    // --- Direksiyon ---
    const vs = Math.max(speed, 1);
    const maxAngle = Math.min(0.56, Math.atan((CAR.wheelbase * 6.5) / (vs * vs)) + 0.004);
    const targetAngle = input.steer * maxAngle;
    this.steerAngle += (targetAngle - this.steerAngle) * Math.min(1, dt * 9);
    let yaw = (this.v * Math.tan(this.steerAngle)) / CAR.wheelbase;
    const yawLimit = (G * 0.95 * grip) / vs;
    this.understeer = Math.abs(yaw) > yawLimit;
    yaw = Math.max(-yawLimit, Math.min(yawLimit, yaw));
    this.yawRate += (yaw - this.yawRate) * Math.min(1, dt * 10);
    this.latAccel = this.yawRate * this.v;

    // --- Yakıt ---
    if (this.engineOn) {
      const power = Math.max(0, engineTorque(this.rpm) * thr * (this.rpm / RPM_PER_RADS));
      const friction = 2500 + this.rpm * 1.2;
      let rate = ((power + (thr > 0.02 ? friction : 2200)) / (0.33 * 32e6)) * 3600;
      if (thr < 0.02 && speed > 8 && this.rpm > 1100) rate = 0; // yakıt kesme
      this.fuelRate = rate;
      this.fuel = Math.max(0, this.fuel - (rate / 3600) * dt * (env.fuelScale ?? 1));
      if (this.fuel <= 0) this.stop();
    } else {
      this.fuelRate = 0;
    }
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
}
