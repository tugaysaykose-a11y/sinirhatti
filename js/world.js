// Prosedürel dünya: yol, bariyerler, arazi, tüneller, Osmangazi Köprüsü,
// tabelalar, dinlenme tesisleri ve manzara. Yol boyunca parça parça üretilir.
import * as THREE from 'three';
import { PLACES, SERVICE_AREAS, TOTAL_KM } from './config.js';
import { mulberry32, noise1 } from './road.js';
import { ribbon, mergeColored, mat } from './geom.js';
import {
  roadTexture, ROAD_TEX, concreteTexture, tunnelTexture, windowsTexture,
  signTexture, speedSignTexture, groundTexture,
} from './textures.js';

const CHUNK = 240;
const SEA_Y = -58;

// amp: tepe yüksekliği, trees: 240 m başına ağaç, houses: bina sayısı
const BIOMES = {
  izmir:  { amp: 14, color: 0x8d8a5a, trees: 30, tree: ['olive', 'pine'], houses: 20, apts: 14, turbines: 0 },
  ege:    { amp: 26, color: 0x8a8450, trees: 110, tree: ['olive', 'olive', 'pine', 'bush'], houses: 2, apts: 0, turbines: 0.25 },
  bag:    { amp: 6,  color: 0x7d8f42, trees: 26, tree: ['poplar', 'olive'], houses: 2, apts: 0, vines: true },
  zeytin: { amp: 12, color: 0x9a8a55, trees: 210, tree: ['olive'], houses: 2, apts: 0 },
  ova:    { amp: 10, color: 0x6f8c3c, trees: 60, tree: ['poplar', 'pine', 'bush'], houses: 3, apts: 0, turbines: 0.4, fields: true },
  gol:    { amp: 8,  color: 0x64893e, trees: 80, tree: ['poplar', 'olive', 'bush'], houses: 3, apts: 0 },
  bursa:  { amp: 18, color: 0x557a38, trees: 70, tree: ['pine', 'poplar'], houses: 18, apts: 12 },
  orman:  { amp: 40, color: 0x3f6a30, trees: 320, tree: ['pine', 'pine', 'bush'], houses: 1, apts: 0 },
  korfez: { amp: 16, color: 0x617a42, trees: 70, tree: ['pine', 'olive'], houses: 8, apts: 2 },
  kopru:  { amp: 0,  color: 0x617a42, trees: 0, tree: [], houses: 0, apts: 0 },
  sehir:  { amp: 16, color: 0x6e7456, trees: 45, tree: ['pine', 'bush'], houses: 16, apts: 26 },
};

const smooth = (t) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export class World {
  constructor(parent, road, { quality = 1 } = {}) {
    this.road = road;
    this.quality = quality;
    this.viewAhead = quality > 0.8 ? 1700 : 1100;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.chunks = new Map();
    this.spinners = [];
    this.night = 0;
    this._buildMaterials();
    this._buildAssets();
    this._planSigns();
    this._buildBridge();
    this._buildLandmarks();
    this._lakeLevel = this._computeLakeLevel();
  }

  _computeLakeLevel() {
    const road = this.road;
    let m = 1e9;
    for (let s = road.kmToS(270); s < road.kmToS(292); s += 40) m = Math.min(m, road.sample(s).h);
    return m - 3;
  }

  _buildMaterials() {
    const concrete = concreteTexture();
    this.mats = {
      road: new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.93, metalness: 0 }),
      concrete: new THREE.MeshLambertMaterial({ map: concrete, side: THREE.DoubleSide }),
      metal: new THREE.MeshStandardMaterial({ color: 0xaab2b8, roughness: 0.45, metalness: 0.7, side: THREE.DoubleSide }),
      terrain: new THREE.MeshLambertMaterial({ vertexColors: true, map: groundTexture() }),
      mountain: new THREE.MeshLambertMaterial({ vertexColors: true }),
      veg: new THREE.MeshLambertMaterial({ vertexColors: true }),
      tunnel: new THREE.MeshLambertMaterial({ map: tunnelTexture(), side: THREE.DoubleSide }),
      lamp: new THREE.MeshBasicMaterial({ color: 0xffe2a8, fog: false }),
      glow: new THREE.MeshBasicMaterial({ color: 0xffc36b }),
      green: new THREE.MeshBasicMaterial({ color: 0x18d060 }),
      reflector: new THREE.MeshBasicMaterial({ color: 0xffb020 }),
      water: new THREE.MeshStandardMaterial({ color: 0x1d4f73, roughness: 0.18, metalness: 0.35 }),
      apartment: new THREE.MeshLambertMaterial({
        map: windowsTexture(false), emissiveMap: windowsTexture(true), emissive: 0xffffff, emissiveIntensity: 0,
      }),
      signBack: new THREE.MeshLambertMaterial({ color: 0x6b7075 }),
      steel: new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.5, metalness: 0.45 }),
      cable: new THREE.MeshStandardMaterial({ color: 0xb8bfc6, roughness: 0.4, metalness: 0.6 }),
      bridgeLed: new THREE.MeshBasicMaterial({ color: 0x3aa0ff, fog: false }),
      dark: new THREE.MeshBasicMaterial({ color: 0x0c0a09, side: THREE.DoubleSide }),
    };
  }

  _buildAssets() {
    const cyl = (r0, r1, h, n = 5) => new THREE.CylinderGeometry(r0, r1, h, n);
    const ico = (r) => {
      const g = new THREE.IcosahedronGeometry(r, 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const k = 1 + noise1((x * 3.1 + y * 5.7 + z * 4.3) / r, 55) * 0.28;
        p.setXYZ(i, x * k, y * k, z * k);
      }
      g.computeVertexNormals();
      return g;
    };
    const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
    const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
    this.assets = {
      olive: mergeColored([
        { geo: cyl(0.14, 0.22, 1.5), color: 0x5b4a36, matrix: mat(0, 0.7, 0) },
        { geo: ico(1.3), color: 0x6f8458, matrix: mat(0, 2.2, 0, 0, 0, 0, 1.15, 0.85, 1.15) },
        { geo: ico(0.9), color: 0x82956a, matrix: mat(0.7, 2.6, 0.4) },
      ]),
      pine: mergeColored([
        { geo: cyl(0.18, 0.28, 2), color: 0x4c3a29, matrix: mat(0, 1, 0) },
        { geo: cone(2, 3.6), color: 0x2f5a2c, matrix: mat(0, 3.3, 0) },
        { geo: cone(1.45, 3), color: 0x386a33, matrix: mat(0, 5, 0) },
        { geo: cone(0.9, 2.2), color: 0x3f743a, matrix: mat(0, 6.5, 0) },
      ]),
      poplar: mergeColored([
        { geo: cyl(0.15, 0.22, 2), color: 0x6a5a42, matrix: mat(0, 1, 0) },
        { geo: ico(1.1), color: 0x4f7d34, matrix: mat(0, 5, 0, 0, 0, 0, 0.9, 3.6, 0.9) },
      ]),
      bush: mergeColored([
        { geo: ico(0.8), color: 0x567236, matrix: mat(0, 0.45, 0, 0, 0, 0, 1.3, 0.8, 1.1) },
        { geo: ico(0.55), color: 0x6a8440, matrix: mat(0.8, 0.35, 0.2) },
      ]),
      vine: mergeColored([
        { geo: box(0.55, 0.9, 9), color: 0x5f8c2e, matrix: mat(0, 0.75, 0) },
        { geo: box(0.1, 1.2, 0.1), color: 0x6d5a40, matrix: mat(0, 0.6, 4.4) },
        { geo: box(0.1, 1.2, 0.1), color: 0x6d5a40, matrix: mat(0, 0.6, -4.4) },
      ]),
      house: mergeColored([
        { geo: box(9, 5, 8), color: 0xe8ddc8, matrix: mat(0, 2.5, 0) },
        { geo: cone(7, 3, 4), color: 0xa8452c, matrix: mat(0, 6.5, 0, 0, Math.PI / 4, 0, 1, 1, 0.9) },
        { geo: box(9.05, 1.2, 1.6), color: 0x3c4b5e, matrix: mat(0, 3, -1.8) },
        { geo: box(9.05, 1.2, 1.6), color: 0x3c4b5e, matrix: mat(0, 3, 1.8) },
        { geo: box(1.6, 1.2, 8.05), color: 0x3c4b5e, matrix: mat(-2.2, 3, 0) },
        { geo: box(1.6, 1.2, 8.05), color: 0x3c4b5e, matrix: mat(2.2, 3, 0) },
      ]),
      mosque: mergeColored([
        { geo: box(14, 7, 14), color: 0xe9e2d2, matrix: mat(0, 3.5, 0) },
        { geo: new THREE.SphereGeometry(5.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), color: 0x7e8b93, matrix: mat(0, 7, 0) },
        { geo: cyl(0.9, 1.1, 24, 8), color: 0xf0eadc, matrix: mat(9, 12, 7) },
        { geo: cyl(1.6, 1.3, 0.8, 8), color: 0xd8cfbc, matrix: mat(9, 18, 7) },
        { geo: cone(1.1, 6, 8), color: 0x69757c, matrix: mat(9, 27, 7) },
      ]),
      warehouse: mergeColored([
        { geo: box(34, 8, 18), color: 0xb9c0c6, matrix: mat(0, 4, 0) },
        { geo: box(34.5, 0.8, 18.5), color: 0x2f6fae, matrix: mat(0, 8.4, 0) },
        { geo: cyl(1, 1.2, 16, 8), color: 0xcfcfcf, matrix: mat(12, 14, -5) },
      ]),
      pole: mergeColored([
        { geo: cyl(0.09, 0.16, 11), color: 0x8c949b, matrix: mat(0, 5.5, 0) },
        { geo: box(2.6, 0.14, 0.14), color: 0x8c949b, matrix: mat(-1.3, 11, 0) },
      ]),
      post: mergeColored([
        { geo: box(0.09, 0.8, 0.12), color: 0x8c949b, matrix: mat(0, 0.4, 0) },
      ]),
    };
    this.lampHead = box(0.7, 0.16, 0.35);
    this.tunnelLamp = box(0.45, 0.14, 2.6);
    this.aptGeo = box(1, 1, 1);
    this.aptGeo.translate(0, 0.5, 0);
  }

  // ---- Tabelalar ----
  _planSigns() {
    const road = this.road;
    const signs = [];
    const add = (km, o) => signs.push({ s: road.kmToS(km), ...o });
    const ahead = (km, n = 3) => PLACES.filter((p) => p.km > km + 4).slice(0, n - 1)
      .concat(km < 395 ? [PLACES[PLACES.length - 1]] : [])
      .filter((p, i, a) => a.indexOf(p) === i);
    const distLines = (km) => ahead(km).map((p) => [p.name.toLocaleUpperCase('tr'), `${Math.round(p.km - km)}`]);

    add(0.6, { kind: 'gantry', lines: ['İSTANBUL  ↑', 'O-5 OTOYOLU'] });
    add(1.4, { kind: 'board', lines: distLines(1.4) });
    for (let km = 18; km < TOTAL_KM - 6; km += 27) {
      if (road.structureAt(road.kmToS(km), 250)) continue;
      add(km, { kind: 'board', lines: distLines(km) });
    }
    for (const p of PLACES) {
      if (p.km === 0 || p.km >= TOTAL_KM) continue;
      const km = p.km - 1.2;
      if (road.structureAt(road.kmToS(km), 200)) continue;
      add(km, { kind: 'gantry', lines: [`${p.name.toLocaleUpperCase('tr')}  ↗`, 'ÇIKIŞ 1000 m'], second: ['İSTANBUL  ↑', `${TOTAL_KM - Math.round(km)} km`] });
    }
    for (const km of SERVICE_AREAS) {
      const s = road.kmToS(km);
      signs.push({ s: s - 420, kind: 'board', lines: ['DİNLENME TESİSİ', '⛽  ☕  🍴   400 m'], bg: '#1456a8' });
    }
    for (let km = 8; km < TOTAL_KM; km += 34) {
      const s = road.kmToS(km);
      if (!road.structureAt(s, 120)) signs.push({ s, kind: 'speed', limit: road.speedLimitAt(s) });
    }
    for (const st of road.structures) {
      const nm = st.name;
      signs.push({ s: st.s0 - 260, kind: 'board', lines: [nm, `${st.length} m`, st.type === 'tunnel' ? 'FARLARINIZI YAKIN' : 'RÜZGÂRA DİKKAT'] });
      signs.push({ s: st.s0 - 150, kind: 'speed', limit: 110 });
      signs.push({ s: st.s1 + 120, kind: 'speed', limit: road.speedLimitAt(st.s1 + 200) });
    }
    signs.push({ s: road.kmToS(413) - 100, kind: 'gantry', lines: ["İSTANBUL'A", 'HOŞ GELDİNİZ'] });
    signs.push({ s: road.structures[3].s1 + 280, kind: 'toll' });
    signs.push({ s: 90, kind: 'toll' });
    // ortalama hız denetim noktaları
    this.radars = [30, 90, 150, 215, 280, 345, 392].map((km) => road.kmToS(km));
    for (const s of this.radars) {
      signs.push({ s: s - 40, kind: 'board', lines: ['ORTALAMA HIZ', 'DENETİM NOKTASI'], bg: '#1456a8' });
      signs.push({ s, kind: 'radar' });
    }
    this.signs = signs;
  }

  _makeSign(sign, origin) {
    const road = this.road;
    const g = new THREE.Group();
    const s = sign.s;
    const th = road.sample(s).th;
    const place = (obj, d, y, ds = 0) => {
      const p = road.point(s + ds, d, y);
      obj.position.set(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
      obj.rotation.y = -th;
      g.add(obj);
      return obj;
    };
    const panel = (tex, w, h, transparent = false) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: tex, transparent, color: 0xdddddd }),
      );
      m.userData.ownMaterial = true;
      return m;
    };
    const pole = (d, h) => place(new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.18), this.mats.metal), d, h / 2, 0.15);

    if (sign.kind === 'board') {
      const rows = sign.lines.length;
      const tex = signTexture(sign.lines, { h: 130 * rows + 50, bg: sign.bg });
      const w = 5.4;
      const h = w * ((130 * rows + 50) / 768);
      place(panel(tex, w, h), 12.4, 2.2 + h / 2);
      pole(10.8, 2.3);
      pole(14, 2.3);
    } else if (sign.kind === 'speed') {
      place(panel(speedSignTexture(sign.limit), 1.3, 1.3, true), 9.9, 2.6);
      pole(9.9, 2);
      place(panel(speedSignTexture(sign.limit), 1.3, 1.3, true), -6.9, 2.2);
    } else if (sign.kind === 'gantry' || sign.kind === 'toll') {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(17, 0.5, 0.4), this.mats.metal);
      place(beam, 1.1, 6.9);
      pole(-6.95, 7);
      pole(9.2, 7);
      if (sign.kind === 'toll') {
        const tex = signTexture(['HGS / OGS', 'SERBEST GEÇİŞ'], { bg: '#1456a8' });
        place(panel(tex, 5.6, 2.2), 0, 6.3, -0.3);
        for (const d of [-3.75, 0, 3.75]) place(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.5), this.mats.green), d, 6.5);
      } else {
        place(panel(signTexture(sign.lines), 6, 3), sign.second ? 4.6 : 0, 6.3, -0.3);
        if (sign.second) place(panel(signTexture(sign.second), 6, 3), -2.6, 6.3, -0.3);
      }
    } else if (sign.kind === 'radar') {
      place(new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.3, 0.3), this.mats.metal), 1.1, 6.2);
      pole(-6.95, 6.2);
      pole(9.2, 6.2);
      for (const d of [-3.75, 0, 3.75]) place(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.5), this.mats.signBack), d, 5.95);
    }
    return g;
  }

  // ---- Parça üretimi ----
  _buildChunk(index) {
    const road = this.road;
    const s0 = index * CHUNK;
    const s1 = s0 + CHUNK;
    const origin = road.point(s0, 0, 0, [0, 0, 0]);
    const group = new THREE.Group();
    const rnd = mulberry32(index * 7919 + 13);
    const add = (geo, material) => {
      const m = new THREE.Mesh(geo, material);
      m.userData.ownGeometry = true;
      group.add(m);
      return m;
    };
    const strip = (a, b, prof, material, step = 8, vPeriod = 10) =>
      add(ribbon(road, a, b, step, origin, prof, { vPeriod }), material);

    // Yol yüzeyleri
    const { d0, width, period } = ROAD_TEX;
    strip(s0, s1, () => [[d0, 0, 0], [d0 + width, 0, 1]], this.mats.road, 8, period);
    strip(s0, s1, () => [[-23.2, -0.02, 1], [-6.85, -0.02, 0]], this.mats.road, 12, period);
    // Orta beton bariyer
    strip(s0, s1, () => [
      [-7.38, 0, 0], [-7.24, 0.22, 0.25], [-7.18, 0.92, 0.5], [-7.04, 0.92, 0.6], [-6.98, 0.22, 0.8], [-6.84, 0.005, 1],
    ], this.mats.concrete, 8, 4);

    const mid = (s0 + s1) / 2;
    const st = road.structures.find((t) => t.s1 > s0 && t.s0 < s1);
    const bridge = st && st.type === 'bridge' ? st : null;
    const tunnel = st && st.type === 'tunnel' ? st : null;

    // Korkuluk ve dikmeler
    strip(s0, s1, () => [[9.05, 0.42, 0], [8.98, 0.52, 0.25], [9.08, 0.6, 0.5], [8.98, 0.68, 0.75], [9.05, 0.78, 1]], this.mats.metal, 8);
    this._instances(group, this.assets.post, this.mats.veg, this._along(s0, s1, 4, 9.12, origin));
    this._instances(group, this.lampHead, this.mats.reflector,
      this._along(s0, s1, 48, -6.95, origin, 0.55, { scale: [0.12, 0.6, 0.12] }));
    this._instances(group, this.lampHead, this.mats.reflector,
      this._along(s0, s1, 48, 8.95, origin, 0.85, { scale: [0.12, 0.6, 0.12] }));

    this._terrain(group, index, s0, s1, origin, add);

    if (tunnel) this._tunnelSection(group, tunnel, s0, s1, origin, add);
    if (bridge) {
      const a = Math.max(s0, bridge.s0);
      const b = Math.min(s1, bridge.s1);
      strip(a, b, () => [[-23.6, -0.05, 0], [-23.6, -3.2, 0.3], [-18, -4.2, 0.6], [4, -4.2, 0.8], [9.6, -3.2, 0.9], [9.6, -0.05, 1]], this.mats.steel, 16);
      for (const d of [-23.5, 9.5]) {
        strip(a, b, () => [[d, 1.15, 0], [d, 1.35, 1]], this.mats.steel, 8);
        this._instances(group, this.assets.post, this.mats.veg, this._along(a, b, 3, d, origin, 0, { scale: [1, 1.6, 1] }));
      }
      this._poles(group, a, b, 40, 9.4, origin);
    }

    const region = road.regionAt(mid);
    if (!tunnel && !bridge) {
      this._scenery(group, region, s0, s1, origin, rnd);
      if (['izmir', 'bursa', 'sehir'].includes(region)) this._poles(group, s0, s1, 40, 9.7, origin);
    }

    for (const km of SERVICE_AREAS) {
      const sa = road.kmToS(km);
      if (sa >= s0 && sa < s1) this._serviceArea(group, sa, origin, add);
    }
    for (const sign of this.signs) {
      if (sign.s >= s0 && sign.s < s1) group.add(this._makeSign(sign, origin));
    }

    group.userData.origin = origin;
    this.group.add(group);
    return group;
  }

  _along(s0, s1, every, d, origin, y = 0, { scale = [1, 1, 1], yaw = 0 } = {}) {
    const out = [];
    const p = [0, 0, 0];
    const start = Math.ceil(s0 / every) * every;
    for (let s = start; s < s1; s += every) {
      this.road.point(s, d, y, p);
      out.push(mat(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2], 0, -this.road.sample(s).th + yaw, 0, ...scale));
    }
    return out;
  }

  _instances(group, geo, material, matrices) {
    if (!matrices.length) return null;
    const m = new THREE.InstancedMesh(geo, material, matrices.length);
    matrices.forEach((mx, i) => m.setMatrixAt(i, mx));
    m.computeBoundingSphere();
    group.add(m);
    return m;
  }

  _poles(group, s0, s1, every, d, origin) {
    this._instances(group, this.assets.pole, this.mats.veg, this._along(s0, s1, every, d, origin));
    this._instances(group, this.lampHead, this.mats.lamp, this._along(s0, s1, every, d - 2.6, origin, 10.9));
  }

  // Yol kenarındaki arazinin (s,d) noktasındaki yüksekliği (yol kotuna göre)
  terrainY(s, d) {
    const road = this.road;
    const region = road.regionAt(s);
    const b = BIOMES[region];
    const off = d > 0 ? d - 10 : -23.5 - d;
    const ramp = smooth(off / 70);
    let y = -0.08 + ramp * (noise1(s / 210 + d / 90, 6) * 0.6 + noise1(s / 73 - d / 41, 7) * 0.25 + 0.45) * b.amp;
    const h = road.sample(s).h;
    if (region === 'korfez' && d < 0) {
      const fall = smooth((off - 14) / 90);
      y = y * (1 - fall) + (SEA_Y - 6 - h) * fall;
    }
    if (region === 'gol' && d < 0) {
      const fall = smooth((off - 12) / 40);
      y = y * (1 - fall) + (this._lakeLevel - 4 - h) * fall;
    }
    for (const st of road.structures) {
      const dist = s < st.s0 ? st.s0 - s : s > st.s1 ? s - st.s1 : 0;
      if (st.type === 'bridge') {
        // köprü ayaklarına yaklaşırken arazi denize iner
        const f = 1 - smooth(dist / 450);
        if (f > 0) y = y * (1 - f * smooth(off / 40)) + (SEA_Y - 6 - h) * f * smooth(off / 40);
      } else if (dist < 220) {
        const f = 1 - smooth(dist / 220);
        y += f * 16 * smooth((off - 2) / 16);
      }
    }
    return y;
  }

  _terrain(group, index, s0, s1, origin, add) {
    const road = this.road;
    const color = new THREE.Color();
    const base = new THREE.Color();
    const colorFn = (s, d, y) => {
      const region = road.regionAt(s);
      const b = BIOMES[region];
      base.set(b.color);
      const n = noise1(s / 60 + d / 17, 9) * 0.09 + noise1(s / 19 - d / 7, 10) * 0.05;
      color.copy(base).offsetHSL(n * 0.12, 0, n);
      if (b.fields) {
        const f = noise1(Math.floor(s / 90) * 3.1 + Math.floor(d / 40) * 7.7, 12);
        if (f > 0.3) color.set(0xb59a46);
        else if (f < -0.45) color.set(0x8a6a44);
      }
      if (Math.abs(d > 0 ? d - 9.6 : d + 23.5) < 1.2) color.set(0x8f877a);
      if (y > 30) color.lerp(base.set(0x8a8578), Math.min(1, (y - 30) / 30));
      return color;
    };
    const skipBridge = (a, b) => road.structures.some((t) => t.type === 'bridge' && a >= t.s0 && b <= t.s1);
    const pieces = [];
    // yapıların sınırlarında parçayı böl
    const cuts = [s0, s1];
    for (const t of road.structures) for (const c of [t.s0, t.s1]) if (c > s0 && c < s1) cuts.push(c);
    cuts.sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) pieces.push([cuts[i], cuts[i + 1]]);

    for (const [a, b] of pieces) {
      if (skipBridge(a, b)) continue;
      const tunnel = road.structures.find((t) => t.type === 'tunnel' && a >= t.s0 && b <= t.s1);
      if (tunnel) {
        // tünelin üstünü örten dağ
        const ds = [-220, -90, -40, -20, -8, 1.2, 10.5, 22, 45, 90, 220];
        add(ribbon(road, a, b, 24, origin, (s) => {
          const depth = smooth(Math.min(s - tunnel.s0, tunnel.s1 - s) / 260);
          return ds.map((d) => {
            const nz = noise1(s / 130 + d / 50, 15) * 7;
            const near = 11 + depth * 30 + nz;
            const y = Math.abs(d - 1.2) > 60 ? Math.max(this.terrainY(s, d), near * 0.6) : near;
            return [d, y, d / 9];
          });
        }, { colorFn, vPeriod: 9 }), this.mats.terrain);
        continue;
      }
      for (const ds of [[9.4, 10.8, 14, 20, 32, 52, 85, 140, 230], [-230, -140, -85, -52, -36, -28, -24.8, -23.2]]) {
        add(ribbon(road, a, b, 16, origin, (s) => ds.map((d) => [d, this.terrainY(s, d), d / 9]), { colorFn, vPeriod: 9 }), this.mats.terrain);
      }
    }
  }

  _scenery(group, region, s0, s1, origin, rnd) {
    const road = this.road;
    const b = BIOMES[region];
    const q = this.quality;
    const p = [0, 0, 0];
    const nearService = SERVICE_AREAS.some((km) => Math.abs(road.kmToS(km) - (s0 + s1) / 2) < 260);
    const waterSide = region === 'gol' || region === 'korfez';
    const spot = (minOff, maxOff) => {
      const s = s0 + rnd() * CHUNK;
      let right = rnd() < 0.55;
      const off = minOff + Math.pow(rnd(), 1.4) * (maxOff - minOff);
      if (waterSide && off > 20) right = true;
      if (nearService && right && off < 80) right = false;
      const d = right ? 11 + off : -25 - off;
      const y = this.terrainY(s, d);
      road.point(s, d, y - 0.15, p);
      return [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
    };

    const buckets = {};
    const put = (type, m) => (buckets[type] ||= []).push(m);
    const count = Math.round(b.trees * q);
    for (let i = 0; i < count; i++) {
      const type = b.tree[(rnd() * b.tree.length) | 0];
      const [x, y, z] = spot(1.5, 170);
      const sc = 0.7 + rnd() * 0.75;
      put(type, mat(x, y, z, 0, rnd() * 6.28, 0, sc, sc * (0.85 + rnd() * 0.3), sc));
    }
    if (b.vines) {
      for (let s = Math.ceil(s0 / 10) * 10; s < s1; s += 10) {
        for (let k = 0; k < (q > 0.8 ? 9 : 5); k++) {
          for (const d of [15 + k * 3.2, -30 - k * 3.2]) {
            road.point(s, d, this.terrainY(s, d) - 0.1, p);
            put('vine', mat(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2], 0, -road.sample(s).th, 0));
          }
        }
      }
    }
    const village = b.houses > 8 ? 1 : noise1(s0 / 700, 31) > 0.35 ? 6 : 1;
    for (let i = 0; i < Math.round(b.houses * village * q); i++) {
      const [x, y, z] = spot(18, 190);
      const sc = 0.75 + rnd() * 0.45;
      put('house', mat(x, y, z, 0, rnd() * 6.28, 0, sc, sc, sc));
    }
    if ((village > 1 && rnd() < 0.8) || (b.houses > 8 && rnd() < 0.4)) {
      const [x, y, z] = spot(45, 150);
      put('mosque', mat(x, y, z, 0, rnd() * 6.28, 0));
    }
    if (region === 'sehir' || (region === 'izmir' && rnd() < 0.3) || (region === 'korfez' && rnd() < 0.35)) {
      const [x, y, z] = spot(30, 110);
      put('warehouse', mat(x, y, z, 0, -road.sample(s0).th + Math.PI / 2, 0));
    }
    for (const type in buckets) this._instances(group, this.assets[type], this.mats.veg, buckets[type]);

    const apts = [];
    for (let i = 0; i < Math.round(b.apts * q); i++) {
      const [x, y, z] = spot(40, 200);
      apts.push(mat(x, y - 1, z, 0, rnd() * 6.28, 0, 10 + rnd() * 8, 14 + rnd() * (region === 'sehir' ? 45 : 22), 10 + rnd() * 6));
    }
    this._instances(group, this.aptGeo, this.mats.apartment, apts);

    if (b.turbines && rnd() < b.turbines) this._turbine(group, spot(110, 200), rnd);
  }

  _turbine(group, [x, y, z], rnd) {
    const t = new THREE.Group();
    t.position.set(x, y, z);
    t.rotation.y = -this.road.sample(0).th + (rnd() - 0.5) * 0.6;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.8, 60, 8), this.mats.steel);
    tower.position.y = 30;
    const nac = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 5), this.mats.steel);
    nac.position.y = 60;
    const rotor = new THREE.Group();
    rotor.position.set(0, 60, 3);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.1, 27, 0.25), this.mats.steel);
      blade.position.y = 13.5;
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI * 2) / 3;
      arm.add(blade);
      rotor.add(arm);
    }
    rotor.rotation.z = rnd() * 6;
    t.add(tower, nac, rotor);
    group.add(t);
    group.userData.rotors = [...(group.userData.rotors || []), rotor];
  }

  _tunnelSection(group, st, s0, s1, origin, add) {
    const road = this.road;
    const a = Math.max(s0, st.s0);
    const b = Math.min(s1, st.s1);
    const profile = [[-6.86, 0], [-6.86, 3]];
    for (let i = 1; i < 14; i++) {
      const ang = (Math.PI * i) / 14;
      profile.push([1.2 - 8.06 * Math.cos(ang), 3 + 4.6 * Math.sin(ang)]);
    }
    profile.push([9.26, 3], [9.26, 0]);
    add(ribbon(road, a, b, 8, origin, () => profile.map(([d, y], j) => [d, y, j / (profile.length - 1)]), { vPeriod: 12 }), this.mats.tunnel);
    for (const d of [-3.2, 5.6]) {
      this._instances(group, this.tunnelLamp, this.mats.lamp, this._along(a, b, 9, d, origin, 6.75));
    }
    this._instances(group, this.lampHead, this.mats.green, this._along(a, b, 120, 9.15, origin, 2.4, { scale: [0.1, 2.4, 2.2] }));

    // giriş-çıkış portalları
    for (const s of [st.s0, st.s1]) {
      if (s < s0 || s >= s1) continue;
      const shape = new THREE.Shape();
      shape.moveTo(-44, -1);
      shape.lineTo(46, -1);
      shape.lineTo(46, 11);
      shape.lineTo(18, 15);
      shape.lineTo(-18, 15);
      shape.lineTo(-44, 11);
      shape.closePath();
      const hole = new THREE.Path();
      hole.moveTo(profile[0][0], -0.5);
      for (const [d, y] of profile.slice(1, -1)) hole.lineTo(d, y);
      hole.lineTo(9.26, -0.5);
      hole.closePath();
      shape.holes.push(hole);
      const geo = new THREE.ShapeGeometry(shape, 12);
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      const p = [0, 0, 0];
      for (let i = 0; i < pos.count; i++) {
        const d = pos.getX(i);
        const y = pos.getY(i);
        uv.setXY(i, d / 6, y / 6);
        road.point(s, d, y, p);
        pos.setXYZ(i, p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
      }
      geo.computeVertexNormals();
      add(geo, this.mats.concrete);
      // karşı yönün tünel ağzı
      const mouth = new THREE.Shape();
      mouth.moveTo(-22.8, -0.5);
      mouth.lineTo(-22.8, 4);
      mouth.quadraticCurveTo(-15.2, 9.5, -7.8, 4);
      mouth.lineTo(-7.8, -0.5);
      mouth.closePath();
      const mg = new THREE.ShapeGeometry(mouth, 16);
      const mp = mg.attributes.position;
      const face = s === st.s0 ? s - 0.2 : s + 0.2;
      for (let i = 0; i < mp.count; i++) {
        road.point(face, mp.getX(i), mp.getY(i), p);
        mp.setXYZ(i, p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
      }
      add(mg, this.mats.dark);
      if (s === st.s0) {
        const tex = signTexture([st.name, `${st.length} m`], { w: 1024, h: 220, bg: '#20303c' });
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.9), new THREE.MeshBasicMaterial({ map: tex }));
        plate.userData.ownMaterial = true;
        road.point(s - 0.3, 1.2, 9.6, p);
        plate.position.set(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
        plate.rotation.y = -road.sample(s).th;
        group.add(plate);
      }
    }
  }

  _serviceArea(group, sa, origin, add) {
    const road = this.road;
    const th = road.sample(sa).th;
    add(ribbon(road, sa - 150, sa + 150, 10, origin, (s) => {
      const t = smooth((s - (sa - 150)) / 70) * (1 - smooth((s - (sa + 80)) / 70));
      return [[9.3, 0.03, 0.2], [9.4 + 34 * t, 0.03, 0.8]];
    }, { vPeriod: 18 }), this.mats.concrete);
    const g = new THREE.Group();
    const p = road.point(sa, 30, 0);
    g.position.set(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
    g.rotation.y = -th;
    const boxm = (w, h, d, material, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    const red = new THREE.MeshLambertMaterial({ color: 0xc62828 });
    const white = new THREE.MeshLambertMaterial({ color: 0xf0f0ec });
    boxm(13, 0.9, 24, red, -5, 5.6, 0);
    boxm(12.6, 0.1, 23.6, this.mats.lamp, -5, 5.1, 0);
    for (const x of [-9, -1]) for (const z of [-9, 9]) boxm(0.4, 5.4, 0.4, white, x, 2.7, z);
    for (const z of [-6, 0, 6]) {
      boxm(0.7, 1.7, 0.9, white, -5, 0.85, z);
      boxm(0.72, 0.4, 0.92, red, -5, 1.5, z);
    }
    boxm(10, 5, 30, white, 9, 2.5, 0);
    boxm(0.2, 2.6, 26, this.mats.glow, 3.95, 1.6, 0);
    const tex = signTexture(['OTOYOL TESİSİ'], { w: 1024, h: 180, bg: '#a81f1f' });
    const name = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.1), new THREE.MeshBasicMaterial({ map: tex }));
    name.position.set(3.9, 4.2, 0);
    name.rotation.y = -Math.PI / 2;
    g.add(name);
    boxm(0.5, 11, 2.6, red, -14, 5.5, 34);
    group.add(g);
  }

  // ---- Osmangazi Köprüsü (uzaktan görünür, tek parça) ----
  _buildBridge() {
    const road = this.road;
    const st = road.structures.find((t) => t.type === 'bridge');
    const origin = road.point(st.s0, 0, 0, [0, 0, 0]);
    const g = new THREE.Group();
    g.userData.origin = origin;
    const at = (s, d, y) => {
      const p = road.point(s, d, y);
      return new THREE.Vector3(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]);
    };
    const towers = [st.s0 + 566, st.s0 + 2116];
    const TOP = 188;
    const legs = [-25.2, 11.2];
    for (const s of towers) {
      const th = road.sample(s).th;
      const t = new THREE.Group();
      t.position.copy(at(s, (legs[0] + legs[1]) / 2, 0));
      t.rotation.y = -th;
      const half = (legs[1] - legs[0]) / 2;
      const box = (w, h, d, x, y, material = this.mats.steel) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        m.position.set(x, y, 0);
        t.add(m);
      };
      for (const x of [-half, half]) {
        box(3.6, TOP + 66, 5, x, (TOP - 66) / 2);
        box(8, 10, 12, x, -63, this.mats.signBack);
        box(0.8, 0.8, 0.8, x, TOP + 3, this.mats.bridgeLed);
      }
      for (const y of [-7, 92, TOP - 3]) box(half * 2, 6, 3.6, 0, y);
      g.add(t);
    }
    // ana kablolar ve askılar
    const midS = (towers[0] + towers[1]) / 2;
    const cableY = (s) => {
      if (s <= towers[0]) {
        const u = (s - st.s0) / (towers[0] - st.s0);
        return 2 + (TOP - 2) * u * (0.72 + 0.28 * u);
      }
      if (s >= towers[1]) {
        const u = (st.s1 - s) / (st.s1 - towers[1]);
        return 2 + (TOP - 2) * u * (0.72 + 0.28 * u);
      }
      const u = (s - midS) / ((towers[1] - towers[0]) / 2);
      return 7 + (TOP - 7) * u * u;
    };
    const hangers = [];
    for (const d of legs) {
      const pts = [];
      for (let s = st.s0; s <= st.s1; s += 22) pts.push(at(s, d, cableY(s)));
      const curve = new THREE.CatmullRomCurve3(pts);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 2, 0.42, 6), this.mats.cable));
      for (let s = st.s0 + 30; s < st.s1 - 20; s += 25) {
        const y = cableY(s);
        if (y < 3) continue;
        const p = at(s, d, y / 2);
        hangers.push(mat(p.x, p.y, p.z, 0, 0, 0, 1, y, 1));
      }
      const led = [];
      for (let s = st.s0 + 20; s < st.s1; s += 22) {
        const p = at(s, d, cableY(s) + 0.5);
        led.push(mat(p.x, p.y, p.z));
      }
      this.bridgeLeds = this.bridgeLeds || [];
      const inst = this._instances(g, new THREE.BoxGeometry(0.55, 0.55, 0.55), this.mats.bridgeLed, led);
      this.bridgeLeds.push(inst);
    }
    this._instances(g, new THREE.BoxGeometry(0.12, 1, 0.12), this.mats.cable, hangers);
    this.bridge = g;
    this.bridgeStruct = st;
    this.group.add(g);
  }

  _buildLandmarks() {
    const road = this.road;
    this.fixed = [];
    const addFixed = (obj, s, d, y, range) => {
      const p = road.point(s, d, 0);
      obj.userData.origin = [p[0], y, p[2]];
      obj.userData.s = s;
      obj.userData.range = range;
      this.group.add(obj);
      this.fixed.push(obj);
    };
    const mountain = (radius, height, color, snow) => {
      const g = new THREE.Group();
      const geo = new THREE.ConeGeometry(radius, height, 40, 8);
      const pos = geo.attributes.position;
      const colors = [];
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const n = 1 + noise1(Math.atan2(z, x) * 6 + y / 90, 41) * 0.22;
        pos.setXYZ(i, x * n, y + noise1(x / 70 + z / 50, 42) * height * 0.05, z * n);
        const snowy = snow && y > height * 0.2 + noise1(Math.atan2(z, x) * 9, 43) * height * 0.08;
        c.set(snowy ? 0xf2f5fa : color);
        colors.push(c.r, c.g, c.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, this.mats.mountain);
      m.position.y = height / 2 - 20;
      g.add(m);
      return g;
    };
    // ufuk çizgisindeki uzak tepeler (araçla birlikte ilerler)
    const ring = new THREE.CylinderGeometry(2900, 2900, 1, 160, 1, true);
    const rp = ring.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const top = rp.getY(i) > 0;
      const a = Math.atan2(rp.getZ(i), rp.getX(i));
      rp.setY(i, top ? 90 + noise1(a * 7, 61) * 70 + noise1(a * 23, 62) * 25 : -90);
    }
    this.horizon = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0x6f8499, side: THREE.BackSide }));
    this.group.add(this.horizon);
    // Uludağ: Bursa'da sağda
    addFixed(mountain(1100, 620, 0x53705a, true), road.kmToS(316), 1900, 0, 5200);
    // İstanbul silueti
    const city = new THREE.Group();
    const rnd = mulberry32(777);
    const towers = [];
    for (let i = 0; i < 240; i++) {
      const tall = rnd() > 0.92;
      towers.push(mat((rnd() - 0.5) * 1400, -10, -rnd() * 400, 0, 0, 0, 18 + rnd() * 22, tall ? 110 + rnd() * 130 : 20 + rnd() * 45, 18 + rnd() * 20));
    }
    this._instances(city, this.aptGeo, this.mats.apartment, towers);
    for (const [x, z] of [[-260, 60], [300, 40]]) {
      const m = new THREE.Mesh(this.assets.mosque, this.mats.veg);
      m.position.set(x, 8, z);
      m.scale.setScalar(4);
      city.add(m);
    }
    city.rotation.y = -road.sample(road.length).th;
    addFixed(city, road.length + 500, 0, road.sample(road.length).h, 4200);

    // deniz ve göl
    const plane = (size) => {
      const geo = new THREE.PlaneGeometry(size, size);
      geo.rotateX(-Math.PI / 2);
      return new THREE.Mesh(geo, this.mats.water);
    };
    const br = road.structures[3];
    addFixed(plane(5200), (br.s0 + br.s1) / 2, 0, SEA_Y, 4400);
    const g0 = road.kmToS(270);
    const g1 = road.kmToS(292);
    const lake = new THREE.Mesh(ribbon(road, g0, g1, 40, road.point(g0, 0, 0, [0, 0, 0]), () => [[-1400, 0], [-700, 0], [-55, 0]], {}), this.mats.water);
    lake.geometry.translate(0, 0, 0);
    const lp = road.point(g0, 0, 0, [0, 0, 0]);
    const pos = lake.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this._computeLakeLevel() - lp[1]);
    lake.geometry.computeVertexNormals();
    lake.userData.origin = lp;
    lake.userData.s = (g0 + g1) / 2;
    lake.userData.range = (g1 - g0) / 2 + 900;
    this.group.add(lake);
    this.fixed.push(lake);
  }

  setNight(night, wet) {
    this.night = night;
    this.mats.apartment.emissiveIntensity = night * 0.9;
    this.mats.road.roughness = wet ? 0.28 : 0.93;
    this.mats.road.metalness = wet ? 0.35 : 0;
    this.horizon.material.color.set(0x6f8499).multiplyScalar(1 - night * 0.93);
    for (const l of this.bridgeLeds) l.visible = night > 0.3;
  }

  // car: [x,y,z] dünya konumu
  update(s, car, dt) {
    const first = Math.max(0, Math.floor((s - 260) / CHUNK));
    const last = Math.floor(Math.min(this.road.length + 600, s + this.viewAhead) / CHUNK);
    for (const [i, g] of this.chunks) {
      if (i < first || i > last) {
        this._dispose(g);
        this.chunks.delete(i);
      }
    }
    // kare atlamayı önlemek için karede en fazla birkaç parça üret
    let budget = this.chunks.size === 0 ? 99 : 1;
    for (let i = first; i <= last && budget > 0; i++) {
      if (!this.chunks.has(i)) {
        this.chunks.set(i, this._buildChunk(i));
        budget--;
      }
    }
    const rel = (g) => {
      const o = g.userData.origin;
      g.position.set(o[0] - car[0], o[1] - car[1], o[2] - car[2]);
    };
    for (const g of this.chunks.values()) {
      rel(g);
      if (g.userData.rotors) for (const r of g.userData.rotors) r.rotation.z += dt * 1.3;
    }
    const bs = this.bridgeStruct;
    this.horizon.visible = !(s > bs.s0 - 500 && s < bs.s1 + 300);
    this.bridge.visible = s > bs.s0 - 2600 && s < bs.s1 + 700;
    if (this.bridge.visible) rel(this.bridge);
    for (const f of this.fixed) {
      f.visible = Math.abs(f.userData.s - s) < f.userData.range;
      if (f.visible) rel(f);
    }
  }

  _dispose(group) {
    group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.userData.ownMaterial) {
        o.material.map?.dispose();
        o.material.dispose();
      }
      if (o.isMesh && !o.isInstancedMesh) {
        const shared = o.geometry === this.lampHead || o.geometry === this.tunnelLamp || o.geometry === this.aptGeo
          || Object.values(this.assets).includes(o.geometry);
        if (!shared) o.geometry.dispose();
      }
    });
    this.group.remove(group);
  }

  dispose() {
    for (const g of this.chunks.values()) this._dispose(g);
    this.chunks.clear();
    this.group.removeFromParent();
  }
}
