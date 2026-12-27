// Trafik yapay zekâsı: takip, şerit değiştirme, sinyal, selektör ve çarpışma.
import { LANES, CAR } from './config.js';
import { createVehicle, setBrakeLight } from './vehicles.js';

const COLORS = [0xd9dcdf, 0x14171c, 0x8f969d, 0xb8bec5, 0x7c1420, 0x1d3f6e, 0x2f4a3a, 0xc7b59a, 0xffffff, 0x3a3f46];
const BUS_COLORS = [0xf2f2f2, 0x1f4e8c, 0xb31d2a, 0x14705a];
const RANGE_AHEAD = 900;
const RANGE_BEHIND = 300;

const pick = (a) => a[(Math.random() * a.length) | 0];

function randomType() {
  const r = Math.random();
  if (r < 0.36) return 'sedan';
  if (r < 0.54) return 'hatch';
  if (r < 0.69) return 'suv';
  if (r < 0.77) return 'van';
  if (r < 0.93) return 'truck';
  return 'bus';
}

export class Traffic {
  constructor(parent, road, count = 22, oncoming = 12) {
    this.road = road;
    this.parent = parent;
    this.cars = [];
    this.oncoming = [];
    this.setDensity(count, oncoming);
  }

  setDensity(count, oncoming) {
    this.dispose();
    this.count = count;
    this.oncomingCount = oncoming;
    this.needsSeed = true;
  }

  dispose() {
    for (const c of [...this.cars, ...this.oncoming]) {
      this.parent.remove(c.mesh);
      c.mesh.userData.brakeMat.dispose();
    }
    this.cars = [];
    this.oncoming = [];
  }

  _make(opposite) {
    const type = randomType();
    const color = type === 'bus' ? pick(BUS_COLORS) : pick(COLORS);
    const mesh = createVehicle(type, color);
    this.parent.add(mesh);
    const heavy = type === 'truck' || type === 'bus';
    const lane = heavy ? 2 : type === 'van' ? (Math.random() < 0.6 ? 2 : 1) : (Math.random() * 3) | 0;
    const base = type === 'truck' ? 82 + Math.random() * 8 : type === 'bus' ? 98 + Math.random() * 10
      : [132, 116, 100][lane] + (Math.random() - 0.5) * 22;
    return {
      type, mesh, lane, d: LANES[lane], s: 0, v: base / 3.6, desired: base / 3.6, heavy, opposite,
      len: mesh.userData.len, wid: mesh.userData.wid, signal: 0, signalTime: 0, braking: false,
      flash: 0, nextThink: Math.random() * 2, passed: false,
    };
  }

  _free(s, lane, len, ignore, player, margin) {
    for (const o of this.cars) {
      if (o === ignore) continue;
      if ((o.lane === lane || o.targetFrom === lane) && Math.abs(o.s - s) < (o.len + len) / 2 + margin) return false;
    }
    if (player && Math.abs(player.d - LANES[lane]) < 2.4 && Math.abs(player.s - s) < len / 2 + CAR.length / 2 + margin) return false;
    return true;
  }

  _spawn(c, s, player) {
    for (let tries = 0; tries < 8; tries++) {
      const at = s + (Math.random() - 0.5) * 120 * tries * 0.3;
      if (this._free(at, c.lane, c.len, c, player, 18)) {
        c.s = at;
        c.d = LANES[c.lane];
        c.v = c.desired;
        c.signal = 0;
        c.passed = at < player.s;
        return true;
      }
    }
    c.s = player.s + RANGE_AHEAD + Math.random() * 300;
    c.passed = false;
    return false;
  }

  _seed(player) {
    for (let i = 0; i < this.count; i++) {
      const c = this._make(false);
      const behind = i < this.count * 0.2;
      const s = player.s + (behind ? -60 - Math.random() * 200 : 45 + Math.random() * (RANGE_AHEAD - 45));
      this.cars.push(c);
      c.s = -1e9;
      this._spawn(c, s, player);
    }
    for (let i = 0; i < this.oncomingCount; i++) {
      const c = this._make(true);
      c.d = -10.8 - (2 - c.lane) * 3.75;
      c.s = player.s - RANGE_BEHIND + ((i + Math.random()) / this.oncomingCount) * (RANGE_AHEAD + RANGE_BEHIND);
      this.oncoming.push(c);
    }
    this.needsSeed = false;
  }

  // player: {s, d, v}; hooks: {crash(impact, side), pass(rel, dist, heavy), horn(), flash()}
  update(dt, player, car, worldYaw, night, hooks) {
    if (this.needsSeed) this._seed(player);
    const road = this.road;

    for (const c of this.cars) {
      // önündeki en yakın araç
      let gap = 1e9;
      let lead = 0;
      for (const o of this.cars) {
        if (o === c || Math.abs(o.d - c.d) > 2.3) continue;
        const g = o.s - c.s - (o.len + c.len) / 2;
        if (o.s > c.s && g < gap) {
          gap = g;
          lead = o.v;
        }
      }
      let playerBehind = false;
      if (Math.abs(player.d - c.d) < 2.2) {
        const g = player.s - c.s - (CAR.length + c.len) / 2;
        if (player.s > c.s && g < gap) {
          gap = g;
          lead = player.v;
        }
        if (player.s < c.s && c.s - player.s < 40) playerBehind = true;
      }
      // IDM benzeri takip
      const safe = 6 + c.v * 1.25 + (c.v * (c.v - lead)) / (2 * Math.sqrt(1.6 * 2.5));
      let acc = 1.6 * (1 - Math.pow(c.v / c.desired, 4) - (gap < 1e8 ? Math.pow(Math.max(safe, 4) / Math.max(gap, 0.5), 2) : 0));
      acc = Math.max(-9, acc);
      c.v = Math.max(0, c.v + acc * dt);
      c.s += c.v * dt;
      c.braking = acc < -1.2;

      // şerit kararı
      c.nextThink -= dt;
      if (c.nextThink <= 0 && !c.signal) {
        c.nextThink = 0.8 + Math.random() * 1.2;
        const slow = gap < safe * 1.3 && lead < c.desired - 3;
        const options = [];
        if (slow && c.lane > (c.heavy ? 1 : 0)) options.push(c.lane - 1);
        if (slow && c.lane < 2) options.push(c.lane + 1);
        // sağ şeride dönme alışkanlığı
        if (!slow && c.lane < 2 && Math.random() < (c.heavy ? 0.8 : 0.12)) options.push(c.lane + 1);
        for (const l of options) {
          if (this._free(c.s + c.v * 0.5, l, c.len, c, player, 14 + c.v * 0.4)) {
            c.signal = l < c.lane ? -1 : 1;
            c.signalTime = 0;
            c.nextLane = l;
            break;
          }
        }
      }
      if (c.signal) {
        c.signalTime += dt;
        if (c.signalTime > 1.1 && c.targetFrom === undefined) {
          if (this._free(c.s, c.nextLane, c.len, c, player, 9)) {
            c.targetFrom = c.lane;
            c.lane = c.nextLane;
          } else if (c.signalTime > 4) {
            c.signal = 0;
          }
        }
        if (c.targetFrom !== undefined) {
          const target = LANES[c.lane];
          const step = 1.6 * dt;
          c.d += Math.max(-step, Math.min(step, target - c.d));
          if (Math.abs(target - c.d) < 0.03) {
            c.d = target;
            c.signal = 0;
            c.targetFrom = undefined;
          }
        }
      }

      // sol şeridi işgal eden oyuncuya selektör
      c.flash = Math.max(0, c.flash - dt);
      const tail = player.s - c.s;
      if (Math.abs(player.d - c.d) < 1.5 && c.lane === 0 && tail > 0 && tail < 26 && c.desired > player.v + 5) {
        c.annoy = (c.annoy || 0) + dt;
        if (c.annoy > 2.5) {
          c.annoy = -5;
          c.flash = 0.7;
          hooks.flash?.();
        }
      }
      if (playerBehind && player.v - c.v > 25 && c.s - player.s < 9 && Math.random() < dt * 2) hooks.horn?.(c.type);

      // yanından geçiş sesi
      const rel = c.s - player.s;
      const nowPassed = rel < 0;
      if (nowPassed !== c.passed && Math.abs(c.d - player.d) < 6.5) hooks.pass?.(Math.abs(player.v - c.v), c.d - player.d, c.heavy);
      c.passed = nowPassed;

      // çarpışma
      const overlapS = (c.len + CAR.length) / 2 - Math.abs(rel);
      const overlapD = (c.wid + CAR.width) / 2 - Math.abs(c.d - player.d);
      if (overlapS > 0 && overlapD > 0) {
        const side = Math.sign(player.d - c.d) || 1;
        if (overlapD < overlapS) hooks.crash?.(2 + Math.abs(player.v - c.v) * 0.2, side, 'side', overlapD, c);
        else hooks.crash?.(Math.abs(player.v - c.v), side, rel > 0 ? 'front' : 'rear', overlapS, c);
      }

      if (rel < -RANGE_BEHIND || rel > RANGE_AHEAD + 350) {
        const ahead = rel < 0 ? player.v >= c.desired : c.desired < player.v;
        const at = ahead ? player.s + RANGE_AHEAD * (0.6 + Math.random() * 0.45) : player.s - RANGE_BEHIND * (0.5 + Math.random() * 0.4);
        c.targetFrom = undefined;
        this._spawn(c, at, player);
      }
    }

    for (const c of this.oncoming) {
      c.s -= c.v * dt;
      if (c.s < player.s - RANGE_BEHIND) c.s += RANGE_AHEAD + RANGE_BEHIND + Math.random() * 80;
      if (c.s > player.s + RANGE_AHEAD + 120) c.s -= RANGE_AHEAD + RANGE_BEHIND;
    }

    // görsel güncelleme
    const blink = Math.floor(performance.now() / 380) % 2 === 0;
    const p = [0, 0, 0];
    const place = (c) => {
      const m = c.mesh;
      const tunnelHidden = c.opposite && road.structureAt(c.s)?.type === 'tunnel';
      m.visible = c.s > 0 && !tunnelHidden && c.s - player.s < 950;
      if (!m.visible) return;
      road.point(c.s, c.d, 0, p);
      m.position.set(p[0] - car[0], p[1] - car[1], p[2] - car[2]);
      const sm = road.sample(c.s);
      let yaw = -sm.th + (c.opposite ? Math.PI : 0);
      if (c.targetFrom !== undefined) yaw -= Math.sign(LANES[c.lane] - c.d) * 0.04;
      m.rotation.set(Math.atan(sm.grade) * (c.opposite ? -1 : 1), yaw, 0, 'YXZ');
      setBrakeLight(m, c.braking, night > 0.3);
      m.userData.left.visible = c.signal < 0 && blink;
      m.userData.right.visible = c.signal > 0 && blink;
      m.userData.head.scale.setScalar(c.flash > 0 && Math.floor(c.flash * 9) % 2 ? 1.6 : 1);
      m.userData.head.position.set(0, 0, 0);
      if (c.flash > 0) m.userData.head.scale.set(1, 1, 1);
    };
    this.cars.forEach(place);
    this.oncoming.forEach(place);
  }

  // ACC ve arayüz için: oyuncunun şeridinde en yakın araç
  leadFor(s, d) {
    let best = null;
    let gap = 1e9;
    for (const c of this.cars) {
      if (c.s <= s || Math.abs(c.d - d) > 2.1) continue;
      const g = c.s - s - (c.len + CAR.length) / 2;
      if (g < gap) {
        gap = g;
        best = c;
      }
    }
    return best ? { gap, v: best.v } : null;
  }
}
