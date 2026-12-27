// Rota: İzmir → İstanbul merkez çizgisi, kilometre eşlemesi ve yapılar (tünel/köprü).
import { TOTAL_KM, STRUCTURES, REGIONS } from './config.js';

export const STEP = 4; // örnekleme aralığı (m)

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export { mulberry32 };

// Deterministik 1B gürültü
export function noise1(x, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  const h = (n) => {
    const s = Math.sin((n + seed * 57.31) * 127.1) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}

export class Road {
  // scale: açık yol kaç kat sıkıştırılsın. Tünel ve köprüler gerçek uzunlukta kalır.
  constructor(scale = 10) {
    this.scale = scale;
    this._buildMapping();
    this._buildPath();
  }

  _buildMapping() {
    // [km, s] düğümleri: parçalı doğrusal eşleme
    const nodes = [[0, 0]];
    let km = 0;
    let s = 0;
    this.structures = [];
    for (const st of STRUCTURES) {
      s += ((st.km - km) * 1000) / this.scale;
      nodes.push([st.km, s]);
      this.structures.push({ ...st, s0: s, s1: s + st.length });
      s += st.length;
      km = st.km + st.length / 1000;
      nodes.push([km, s]);
    }
    s += ((TOTAL_KM - km) * 1000) / this.scale;
    nodes.push([TOTAL_KM, s]);
    this.nodes = nodes;
    this.length = s;
  }

  kmToS(km) {
    return this._interp(km, 0, 1);
  }

  sToKm(s) {
    return this._interp(s, 1, 0);
  }

  _interp(v, from, to) {
    const n = this.nodes;
    if (v <= n[0][from]) return n[0][to];
    for (let i = 1; i < n.length; i++) {
      if (v <= n[i][from]) {
        const a = n[i - 1];
        const b = n[i];
        const t = (v - a[from]) / (b[from] - a[from] || 1);
        return a[to] + (b[to] - a[to]) * t;
      }
    }
    return n[n.length - 1][to];
  }

  structureAt(s, margin = 0) {
    for (const st of this.structures) {
      if (s >= st.s0 - margin && s <= st.s1 + margin) return st;
    }
    return null;
  }

  regionAt(s) {
    const km = this.sToKm(s);
    for (const r of REGIONS) if (km < r.to) return r.id;
    return 'sehir';
  }

  speedLimitAt(s) {
    const st = this.structureAt(s);
    if (st) return 110;
    const km = this.sToKm(s);
    if (km < 12 || km > 401) return 120;
    return 140;
  }

  _rawCurvature(s) {
    // En küçük yarıçap ~900 m: otoyol geometrisi
    const a = noise1(s / 620, 1) * 0.0007;
    const b = noise1(s / 1900, 2) * 0.0004;
    return a + b;
  }

  _buildPath() {
    const n = Math.ceil((this.length + 3000) / STEP) + 2;
    this.n = n;
    this.x = new Float64Array(n);
    this.z = new Float64Array(n);
    this.h = new Float64Array(n);
    this.th = new Float64Array(n);
    this.k = new Float64Array(n);
    let x = 0;
    let z = 0;
    let th = 0;
    for (let i = 0; i < n; i++) {
      const s = i * STEP;
      let k = this._rawCurvature(s);
      // Yönü genel olarak kuzeye tut
      k -= th * 0.00035;
      let h = noise1(s / 900, 3) * 11 + noise1(s / 340, 4) * 2.2;
      for (const st of this.structures) {
        const d = s < st.s0 ? st.s0 - s : s > st.s1 ? s - st.s1 : 0;
        const blend = Math.min(1, d / 500);
        const w = blend * blend * (3 - 2 * blend);
        if (st.type === 'bridge') {
          k *= w;
          h = h * w + 6 * (1 - w);
        } else {
          k *= 0.35 + 0.65 * w;
          h = h * w + noise1(st.s0 / 900, 3) * 8 * (1 - w);
        }
      }
      this.k[i] = k;
      this.th[i] = th;
      this.x[i] = x;
      this.z[i] = z;
      this.h[i] = h;
      th += k * STEP;
      x += Math.sin(th) * STEP;
      z -= Math.cos(th) * STEP;
    }
  }

  // s konumundaki merkez çizgisi bilgisi (out nesnesi yeniden kullanılabilir)
  sample(s, out = {}) {
    const f = Math.max(0, Math.min(this.n - 2.001, s / STEP));
    const i = Math.floor(f);
    const t = f - i;
    const L = (a) => a[i] + (a[i + 1] - a[i]) * t;
    out.x = L(this.x);
    out.z = L(this.z);
    out.h = L(this.h);
    out.th = L(this.th);
    out.k = L(this.k);
    out.grade = (this.h[i + 1] - this.h[i]) / STEP;
    return out;
  }

  // (s, d) → dünya koordinatı. d sağa pozitif.
  point(s, d, y = 0, out = [0, 0, 0]) {
    const f = Math.max(0, Math.min(this.n - 2.001, s / STEP));
    const i = Math.floor(f);
    const t = f - i;
    const th = this.th[i] + (this.th[i + 1] - this.th[i]) * t;
    out[0] = this.x[i] + (this.x[i + 1] - this.x[i]) * t + Math.cos(th) * d;
    out[1] = this.h[i] + (this.h[i + 1] - this.h[i]) * t + y;
    out[2] = this.z[i] + (this.z[i + 1] - this.z[i]) * t + Math.sin(th) * d;
    return out;
  }
}
