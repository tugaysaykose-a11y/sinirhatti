// Geometri yardımcıları
import * as THREE from 'three';

// Birden çok geometriyi köşe renkleriyle tek geometride birleştirir
export function mergeColored(parts) {
  const pos = [];
  const nor = [];
  const col = [];
  const c = new THREE.Color();
  for (const { geo, color, matrix } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    c.set(color);
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      pos.push(p[i], p[i + 1], p[i + 2]);
      nor.push(n[i], n[i + 1], n[i + 2]);
      col.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export function mat(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _q.setFromEuler(_e.set(rx, ry, rz));
  return _m.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz)).clone();
}

// Yol boyunca şerit yüzey. profile(s, i) → [[d, y, u], ...]
export function ribbon(road, s0, s1, step, origin, profile, { vPeriod = 10, colorFn = null } = {}) {
  const rows = Math.max(1, Math.ceil((s1 - s0) / step));
  const pos = [];
  const uv = [];
  const col = [];
  const idx = [];
  const p = [0, 0, 0];
  let cols = 0;
  for (let i = 0; i <= rows; i++) {
    const s = s0 + ((s1 - s0) * i) / rows;
    const prof = profile(s, i);
    cols = prof.length;
    for (let j = 0; j < cols; j++) {
      const [d, y, u] = prof[j];
      road.point(s, d, y, p);
      pos.push(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
      uv.push(u ?? j / (cols - 1), s / vPeriod);
      if (colorFn) {
        const c = colorFn(s, d, y);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const e = c + 1;
      idx.push(a, b, c, b, e, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colorFn) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
