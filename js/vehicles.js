// Araç modelleri (trafik + dış kamera için kendi aracımız). Hepsi kodla üretilir.
import * as THREE from 'three';
import { mergeColored, mat } from './geom.js';

const GLASS = 0x1a2530;
const TRIM = 0x17181a;
const TYRE = 0x101012;
const RIM = 0xb9c0c8;
const WHITE = 0xe8eaec;

// yan profil (x: ileri, y: yukarı) → genişlik boyunca kalınlaştır, ileri = -Z
function profileGeo(points, width, bevel = 0.07) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) shape.lineTo(x, y);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4,
  });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

// üstte içeri yatan yanlar ve yuvarlanan burun/kuyruk
function sculpt(geo, belt) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = (1 - Math.max(0, y - belt) * 0.34) * (1 - Math.max(0, Math.abs(z) - 1.6) * 0.13);
    p.setX(i, p.getX(i) * k);
  }
  geo.computeVertexNormals();
  return geo;
}

function wheels(parts, halfW, zs, r = 0.34, w = 0.24) {
  for (const z of zs) {
    for (const x of [-halfW, halfW]) {
      parts.push({ geo: new THREE.CylinderGeometry(r, r, w, 18), color: TYRE, matrix: mat(x, r, z, 0, 0, Math.PI / 2) });
      parts.push({ geo: new THREE.CylinderGeometry(r * 0.64, r * 0.64, 0.03, 14), color: RIM, matrix: mat(x + Math.sign(x) * (w / 2), r, z, 0, 0, Math.PI / 2) });
      parts.push({ geo: new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.05, 8), color: TRIM, matrix: mat(x + Math.sign(x) * (w / 2), r, z, 0, 0, Math.PI / 2) });
    }
  }
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

const SHAPES = {
  sedan: {
    len: 4.7, wid: 1.84,
    body: [[-2.35, 0.36], [2.28, 0.34], [2.36, 0.66], [2.1, 0.82], [0.95, 0.98], [-1.55, 1.04], [-2.3, 0.98], [-2.38, 0.6]],
    cabin: [[-1.55, 1.0], [-0.95, 1.4], [-0.55, 1.46], [0.2, 1.43], [1.05, 0.96]],
    roof: [[-0.98, 1.37], [-0.55, 1.47], [0.2, 1.445], [0.32, 1.39]],
    wheelZ: [-1.45, 1.4], lampY: 0.82, frontZ: -2.36, rearZ: 2.38,
  },
  hatch: {
    len: 4.2, wid: 1.8,
    body: [[-2.08, 0.36], [2.05, 0.34], [2.12, 0.68], [1.85, 0.86], [0.85, 1.0], [-2.0, 1.06], [-2.1, 0.62]],
    cabin: [[-2.02, 1.02], [-1.75, 1.46], [0.1, 1.48], [0.95, 0.98]],
    roof: [[-1.76, 1.44], [-1.65, 1.5], [0.08, 1.5], [0.22, 1.43]],
    wheelZ: [-1.3, 1.3], lampY: 0.86, frontZ: -2.12, rearZ: 2.11,
  },
  suv: {
    len: 4.6, wid: 1.9,
    body: [[-2.3, 0.45], [2.2, 0.43], [2.3, 0.9], [2.05, 1.08], [0.95, 1.2], [-2.25, 1.25], [-2.32, 0.75]],
    cabin: [[-2.25, 1.2], [-2.05, 1.76], [0.2, 1.78], [1.0, 1.18]],
    roof: [[-2.06, 1.74], [-1.95, 1.82], [0.18, 1.82], [0.34, 1.73]],
    wheelZ: [-1.45, 1.45], lampY: 1.02, frontZ: -2.3, rearZ: 2.32,
  },
  van: {
    len: 5.2, wid: 2.0,
    body: [[-2.6, 0.45], [2.5, 0.43], [2.6, 1.0], [2.2, 1.25], [1.6, 1.35], [-2.6, 1.35]],
    cabin: [[-2.6, 1.3], [-2.55, 2.3], [1.0, 2.3], [1.7, 1.3]],
    roof: [[-2.55, 2.27], [-2.5, 2.36], [0.95, 2.36], [1.1, 2.25]],
    wheelZ: [-1.7, 1.7], lampY: 1.0, frontZ: -2.6, rearZ: 2.62, panel: true,
  },
};

const cache = {};

function buildType(type) {
  if (cache[type]) return cache[type];
  let paint;
  let details = [];
  let brake;
  let head;
  let left;
  let right;
  let len;
  let wid;
  const lamps = (list) => mergeColored(list.map(([x, y, z, w, h]) => ({ geo: box(w, h, 0.07), color: 0xffffff, matrix: mat(x, y, z) })));

  if (type === 'truck') {
    len = 16.4;
    wid = 2.55;
    // çekici (önde, -Z)
    paint = mergeColored([
      { geo: box(2.5, 2.7, 2.3), color: 0xffffff, matrix: mat(0, 2.35, -7.0) },
      { geo: box(2.45, 0.5, 2.0), color: 0xffffff, matrix: mat(0, 3.9, -6.85) },
    ]);
    details.push(
      { geo: box(2.3, 1.0, 0.05), color: GLASS, matrix: mat(0, 2.95, -8.17) },
      { geo: box(2.52, 0.8, 1.0), color: GLASS, matrix: mat(0, 2.95, -7.5) },
      { geo: box(2.4, 0.6, 2.4), color: TRIM, matrix: mat(0, 0.8, -7.0) },
      { geo: box(2.55, 2.75, 13.4), color: WHITE, matrix: mat(0, 2.65, 1.4) },
      { geo: box(2.57, 0.25, 13.42), color: 0x2a5fa8, matrix: mat(0, 1.95, 1.4) },
      { geo: box(1.4, 0.35, 15), color: TRIM, matrix: mat(0, 1.05, 0.4) },
      { geo: box(2.5, 0.12, 0.12), color: 0xc33, matrix: mat(0, 0.75, 8.1) },
    );
    wheels(details, 1.08, [-7.3, -4.9, -3.6, 4.6, 5.9, 7.2], 0.52, 0.38);
    brake = lamps([[-1.0, 1.05, 8.12, 0.3, 0.2], [1.0, 1.05, 8.12, 0.3, 0.2]]);
    head = lamps([[-0.9, 1.15, -8.19, 0.35, 0.18], [0.9, 1.15, -8.19, 0.35, 0.18]]);
    left = lamps([[-1.22, 1.05, 8.12, 0.14, 0.2], [-1.22, 1.15, -8.19, 0.16, 0.18]]);
    right = lamps([[1.22, 1.05, 8.12, 0.14, 0.2], [1.22, 1.15, -8.19, 0.16, 0.18]]);
  } else if (type === 'bus') {
    len = 12.4;
    wid = 2.55;
    paint = mergeColored([{ geo: profileGeo([[-6.2, 0.7], [6.0, 0.7], [6.2, 1.6], [5.9, 3.45], [-6.2, 3.5]], 2.55, 0.12), color: 0xffffff }]);
    details.push(
      { geo: box(2.58, 1.0, 10.6), color: GLASS, matrix: mat(0, 2.55, 0.3) },
      { geo: box(2.3, 1.7, 0.06), color: GLASS, matrix: mat(0, 2.45, -6.14, 0.15) },
      { geo: box(1.9, 0.8, 0.05), color: GLASS, matrix: mat(0, 2.8, 6.22) },
      { geo: box(2.57, 0.4, 12.3), color: TRIM, matrix: mat(0, 0.75, 0) },
    );
    wheels(details, 1.08, [-4.2, 3.2, 4.5], 0.5, 0.36);
    brake = lamps([[-1.0, 1.2, 6.33, 0.25, 0.4], [1.0, 1.2, 6.33, 0.25, 0.4]]);
    head = lamps([[-0.9, 1.0, -6.34, 0.4, 0.2], [0.9, 1.0, -6.34, 0.4, 0.2]]);
    left = lamps([[-1.2, 1.7, 6.33, 0.14, 0.3], [-1.2, 1.0, -6.34, 0.16, 0.2]]);
    right = lamps([[1.2, 1.7, 6.33, 0.14, 0.3], [1.2, 1.0, -6.34, 0.16, 0.2]]);
  } else {
    const d = SHAPES[type];
    len = d.len;
    wid = d.wid;
    paint = mergeColored([
      { geo: sculpt(profileGeo(d.body, d.wid, 0.16), d.lampY + 0.12), color: 0xffffff },
      { geo: sculpt(profileGeo(d.roof, d.wid - 0.2, 0.06), d.lampY + 0.18), color: 0xffffff },
      ...(d.panel ? [{ geo: profileGeo(d.cabin, d.wid - 0.1), color: 0xffffff }] : []),
      { geo: box(0.22, 0.14, 0.12), color: 0xffffff, matrix: mat(-d.wid / 2 - 0.08, d.lampY + 0.24, -0.82) },
      { geo: box(0.22, 0.14, 0.12), color: 0xffffff, matrix: mat(d.wid / 2 + 0.08, d.lampY + 0.24, -0.82) },
    ]);
    if (!d.panel) details.push({ geo: sculpt(profileGeo(d.cabin, d.wid - 0.12, 0.08), d.lampY + 0.18), color: GLASS });
    else details.push({ geo: box(d.wid - 0.05, 0.6, 1.1), color: GLASS, matrix: mat(0, 1.75, -0.8) });
    details.push(
      { geo: box(d.wid - 0.3, 0.2, 0.08), color: TRIM, matrix: mat(0, 0.48, d.frontZ - 0.03) },
      { geo: box(d.wid - 0.3, 0.22, 0.08), color: TRIM, matrix: mat(0, 0.48, d.rearZ + 0.02) },
      { geo: box(0.52, 0.11, 0.02), color: WHITE, matrix: mat(0, 0.66, d.rearZ + 0.08) },
      { geo: box(0.52, 0.11, 0.02), color: WHITE, matrix: mat(0, 0.5, d.frontZ - 0.1) },
    );
    wheels(details, d.wid / 2 - 0.1, d.wheelZ);
    details.push(
      { geo: box(d.wid - 0.5, 0.02, 0.03), color: RIM, matrix: mat(0, d.lampY + 0.12, d.rearZ + 0.01) },
      { geo: box(0.04, 0.05, 2.3), color: TRIM, matrix: mat(-d.wid / 2 + 0.01, 0.5, 0) },
      { geo: box(0.04, 0.05, 2.3), color: TRIM, matrix: mat(d.wid / 2 - 0.01, 0.5, 0) },
    );
    if (type === 'sedan') {
      for (const x of [-0.52, 0.52]) {
        details.push(
          { geo: new THREE.CylinderGeometry(0.065, 0.065, 0.14, 16), color: RIM, matrix: mat(x, 0.4, d.rearZ + 0.02, Math.PI / 2) },
          { geo: new THREE.CylinderGeometry(0.048, 0.048, 0.15, 16), color: 0x050505, matrix: mat(x, 0.4, d.rearZ + 0.03, Math.PI / 2) },
        );
      }
    }
    brake = lamps([[-d.wid / 2 + 0.35, d.lampY, d.rearZ + 0.05, 0.42, 0.13], [d.wid / 2 - 0.35, d.lampY, d.rearZ + 0.05, 0.42, 0.13]]);
    head = lamps([[-d.wid / 2 + 0.38, d.lampY - 0.14, d.frontZ - 0.07, 0.4, 0.09], [d.wid / 2 - 0.38, d.lampY - 0.14, d.frontZ - 0.07, 0.4, 0.09]]);
    left = lamps([[-d.wid / 2 + 0.08, d.lampY, d.rearZ + 0.05, 0.1, 0.13], [-d.wid / 2 + 0.1, d.lampY - 0.14, d.frontZ - 0.07, 0.1, 0.09], [-d.wid / 2 - 0.15, d.lampY + 0.24, -0.82, 0.1, 0.05]]);
    right = lamps([[d.wid / 2 - 0.08, d.lampY, d.rearZ + 0.05, 0.1, 0.13], [d.wid / 2 - 0.1, d.lampY - 0.14, d.frontZ - 0.07, 0.1, 0.09], [d.wid / 2 + 0.15, d.lampY + 0.24, -0.82, 0.1, 0.05]]);
  }
  cache[type] = { paint, details: mergeColored(details), brake, head, left, right, len, wid };
  return cache[type];
}

const shared = {
  details: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 }),
  headDay: new THREE.MeshBasicMaterial({ color: 0xdfe8f0 }),
  amber: new THREE.MeshBasicMaterial({ color: 0xffa21f }),
};
const paints = new Map();

export function paintMaterial(color) {
  if (!paints.has(color)) paints.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.55 }));
  return paints.get(color);
}

export function createVehicle(type, color) {
  const t = buildType(type);
  const g = new THREE.Group();
  const paint = new THREE.Mesh(t.paint, paintMaterial(color));
  const details = new THREE.Mesh(t.details, shared.details);
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x5a0a0c });
  const brake = new THREE.Mesh(t.brake, brakeMat);
  const head = new THREE.Mesh(t.head, shared.headDay);
  const left = new THREE.Mesh(t.left, shared.amber);
  const right = new THREE.Mesh(t.right, shared.amber);
  left.visible = right.visible = false;
  g.add(paint, details, brake, head, left, right);
  g.userData = { len: t.len, wid: t.wid, brakeMat, left, right, paint, head };
  return g;
}

export function setBrakeLight(mesh, braking, night) {
  mesh.userData.brakeMat.color.setHex(braking ? 0xff2020 : night ? 0xa01014 : 0x5a0a0c);
}
