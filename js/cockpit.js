// Sürücü koltuğundan görünen kabin. Yeni nesil 3 Serisi'nin yerleşimi esas alınarak
// sıfırdan modellendi: ön cam dibinde boydan boya bilgi şeridi, sürücüye dönük
// orta ekran, düz tabanlı spor direksiyon ve vites padılları.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';
import { UPHOLSTERY } from './config.js';
import { carbonTexture, leatherNormalTexture, canvasTexture } from './textures.js';

export const EYE = new THREE.Vector3(-0.37, 1.18, 0.16);
export const WHEEL_CENTER = new THREE.Vector3(-0.37, 0.79, -0.37);

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Cockpit {
  constructor(screens) {
    this.screens = screens;
    this.group = new THREE.Group();
    this.upholstery = 'siyah';
    this.wiperPhase = 0;
    this.wiperDir = 1;
    this._materials();
    this._dashboard();
    this._screens();
    this._steering();
    this._console();
    this._doors();
    this._structure();
    this._seats();
    this._driver();
    this._hood();
    this._mirrors();
    this._windshield();
    this.ambientLight = new THREE.PointLight(0x2a7bff, 0, 1.6, 1.6);
    this.ambientLight.position.set(0.1, 0.75, -0.45);
    this.group.add(this.ambientLight);
    this.passLight = new THREE.PointLight(0xffc27a, 0, 3, 1.2);
    this.passLight.position.set(0, 1.55, -0.2);
    this.group.add(this.passLight);
    // gece gösterge ışıklarının kabine vurması
    this.cabinLight = new THREE.PointLight(0xaac4ff, 0, 2.2, 1.4);
    this.cabinLight.position.set(-0.15, 1.22, -0.25);
    this.group.add(this.cabinLight);
    this._optimize();
    this.group.traverse((o) => o.layers.set(1));
  }

  // Hareketsiz küçük parçaları malzemeye göre birleştirir (telefonda akıcılık için)
  _optimize() {
    const keep = new Set([
      this.hudMesh, this.rainMesh, this.centerScreen, this.gasPedal, this.brakePedal, this.paddleL, this.paddleR,
      ...this.mirrors.map((m) => m.mesh),
      ...this.hands.flatMap((h) => [h.forearm, h.wrist, h.upper]),
      ...this.legs.flatMap((l) => [l.thigh, l.shin, l.shoe]),
    ]);
    const parents = [];
    this.group.traverse((o) => {
      if (o.children.length) parents.push(o);
    });
    for (const parent of parents) {
      const buckets = new Map();
      for (const c of parent.children) {
        if (!c.isMesh || c.children.length || c.userData.action || keep.has(c) || c.material.transparent) continue;
        if (!buckets.has(c.material)) buckets.set(c.material, []);
        buckets.get(c.material).push(c);
      }
      for (const [material, list] of buckets) {
        if (list.length < 2) continue;
        const pos = [];
        const nor = [];
        const uv = [];
        for (const mesh of list) {
          mesh.updateMatrix();
          const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          g.applyMatrix4(mesh.matrix);
          for (const v of g.attributes.position.array) pos.push(v);
          for (const v of g.attributes.normal.array) nor.push(v);
          if (g.attributes.uv) for (const v of g.attributes.uv.array) uv.push(v);
          else for (let i = 0; i < g.attributes.position.count * 2; i++) uv.push(0);
          g.dispose();
          parent.remove(mesh);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        parent.add(new THREE.Mesh(geo, material));
      }
    }
  }

  _materials() {
    const bump = leatherNormalTexture();
    bump.repeat.set(5, 5);
    const std = (o) => new THREE.MeshStandardMaterial(o);
    this.m = {
      leather: std({ color: UPHOLSTERY.siyah.leather, roughness: 0.62, bumpMap: bump, bumpScale: 0.6 }),
      dash: std({ color: 0x121316, roughness: 0.82, bumpMap: bump, bumpScale: 0.5 }),
      soft: std({ color: 0x1b1c20, roughness: 0.7 }),
      stitch: std({ color: UPHOLSTERY.siyah.stitch, roughness: 0.6 }),
      gloss: std({ color: 0x050608, roughness: 0.12, metalness: 0.2 }),
      alu: std({ color: 0xc4c9d0, roughness: 0.28, metalness: 0.95 }),
      darkAlu: std({ color: 0x55595f, roughness: 0.35, metalness: 0.9 }),
      carbon: std({ map: carbonTexture(), roughness: 0.25, metalness: 0.35 }),
      headliner: std({ color: 0x151518, roughness: 1 }),
      crystal: new THREE.MeshPhysicalMaterial({ color: 0xdfeaff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.72, clearcoat: 1 }),
      ambient: new THREE.MeshBasicMaterial({ color: 0x2a7bff }),
      mBlue: new THREE.MeshBasicMaterial({ color: 0x3f9fe8 }),
      mNavy: new THREE.MeshBasicMaterial({ color: 0x1b2f7a }),
      mRed: new THREE.MeshBasicMaterial({ color: 0xc8202a }),
      red: std({ color: 0xb4121b, roughness: 0.4, metalness: 0.4 }),
      skin: std({ color: 0xbd8667, roughness: 0.65 }),
      sleeve: std({ color: 0x232a36, roughness: 0.9 }),
      jeans: std({ color: 0x273247, roughness: 0.95 }),
      paint: std({ color: 0x1b4a8f, roughness: 0.22, metalness: 0.65 }),
    };
  }

  _add(geo, material, x = 0, y = 0, z = 0, parent = this.group) {
    const mesh = new THREE.Mesh(geo, typeof material === 'string' ? this.m[material] : material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  _box(w, h, d, material, x, y, z, r = 0, parent = this.group) {
    const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
    return this._add(geo, material, x, y, z, parent);
  }

  // iki nokta arasında çubuk
  _bar(a, b, w, h, material, parent = this.group) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const mesh = this._box(w, h, len, material, 0, 0, 0, Math.min(w, h) * 0.4, parent);
    mesh.position.copy(a).addScaledVector(dir, 0.5);
    mesh.lookAt(mesh.position.clone().add(dir));
    return mesh;
  }

  _tube(points, radius, material, seg = 24, parent = this.group) {
    const curve = new THREE.CatmullRomCurve3(points);
    return this._add(new THREE.TubeGeometry(curve, seg, radius, 8), material, 0, 0, 0, parent);
  }

  // yan kesiti (z,y) alıp genişlik boyunca uzatır
  _extrudeX(profile, x0, x1, material, bevel = 0.008) {
    const shape = new THREE.Shape();
    shape.moveTo(-profile[0][0], profile[0][1]);
    for (const [z, y] of profile.slice(1)) shape.lineTo(-z, y);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: x1 - x0 - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
    });
    geo.rotateY(Math.PI / 2);
    return this._add(geo, material, x0 + bevel, 0, 0);
  }

  _dashboard() {
    // üst yüzey (ön cama kadar) ve deri ön yüz
    this._extrudeX([[-1.08, 0.955], [-0.9, 0.952], [-0.66, 0.93], [-0.625, 0.9], [-0.66, 0.86], [-1.08, 0.86]], -0.8, 0.8, 'dash');
    // orta bant: karbon kaplama
    this._extrudeX([[-0.66, 0.842], [-0.622, 0.832], [-0.628, 0.782], [-0.7, 0.772], [-0.8, 0.842]], -0.8, 0.8, 'carbon');
    // alt panel
    this._extrudeX([[-0.7, 0.772], [-0.64, 0.75], [-0.66, 0.66], [-0.86, 0.58], [-1.08, 0.58], [-1.08, 0.772]], 0.16, 0.8, 'leather');
    this._extrudeX([[-0.76, 0.772], [-0.7, 0.72], [-0.9, 0.62], [-1.08, 0.62], [-1.08, 0.772]], -0.8, -0.12, 'soft');
    this._box(1.6, 0.5, 0.06, 'dash', 0, 0.42, -1.1);
    // ambiyans ışık çubuğu (kristal efektli) ve M şeritleri
    for (const [a, b] of [[-0.79, -0.6], [0.27, 0.79]]) {
      this._box(b - a, 0.011, 0.008, 'ambient', (a + b) / 2, 0.854, -0.634);
      for (let x = a + 0.02; x < b; x += 0.035) this._box(0.012, 0.009, 0.01, 'crystal', x, 0.854, -0.631).rotation.z = 0.6;
    }
    ['mBlue', 'mNavy', 'mRed'].forEach((c, i) => this._box(0.012, 0.052, 0.006, c, 0.31 + i * 0.014, 0.806, -0.62).rotation.z = -0.35);
    // dikişler
    for (const y of [0.932, 0.742]) {
      for (let x = 0.2; x < 0.78; x += 0.016) this._box(0.009, 0.002, 0.002, 'stitch', x, y, y > 0.9 ? -0.66 : -0.636);
    }
    // havalandırma ızgaraları
    const vent = (x, w) => {
      this._box(w, 0.05, 0.03, 'gloss', x, 0.893, -0.642, 0.012);
      for (const dy of [-0.012, 0, 0.012]) this._box(w - 0.02, 0.003, 0.012, 'darkAlu', x, 0.893 + dy, -0.624);
      this._box(0.022, 0.03, 0.012, 'alu', x, 0.893, -0.616, 0.004);
    };
    vent(-0.69, 0.16);
    vent(0.36, 0.16);
    vent(0.67, 0.17);
    // torpido kapağı çizgisi ve sürücü tarafı far kumandası
    this._box(0.46, 0.003, 0.004, 'gloss', 0.5, 0.69, -0.652);
    this._box(0.11, 0.05, 0.015, 'gloss', -0.69, 0.79, -0.63, 0.006);
    for (let i = 0; i < 3; i++) this._box(0.02, 0.018, 0.008, 'darkAlu', -0.72 + i * 0.03, 0.79, -0.622, 0.003);
    // start düğmesi
    const start = this._add(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 24), 'gloss', -0.13, 0.79, -0.615);
    start.rotation.x = Math.PI / 2;
    start.userData.action = 'engine';
    this._add(new THREE.TorusGeometry(0.023, 0.0028, 8, 32), 'red', -0.13, 0.79, -0.606);
    const tex = canvasTexture(128, 128, (g) => {
      g.fillStyle = '#050608';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#fff';
      g.font = '700 30px Arial';
      g.textAlign = 'center';
      g.fillText('START', 64, 56);
      g.fillText('STOP', 64, 94);
    });
    this._add(new THREE.CircleGeometry(0.019, 24), new THREE.MeshBasicMaterial({ map: tex }), -0.13, 0.79, -0.6075).userData.action = 'engine';
    // hoparlör (orta, ön cam dibi)
    this._box(0.2, 0.008, 0.09, 'darkAlu', 0, 0.956, -0.83, 0.003);
  }

  _screenQuad(corners) {
    // corners: [TL, TR, BR, BL] yerel (x,y)
    const geo = new THREE.BufferGeometry();
    const [a, b, c, d] = corners;
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, 0, ...b, 0, ...c, 0, ...d, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    geo.setIndex([0, 3, 1, 1, 3, 2]);
    geo.computeVertexNormals();
    return geo;
  }

  _screens() {
    const s = this.screens;
    const basic = (map, extra = {}) => new THREE.MeshBasicMaterial({ map, toneMapped: false, ...extra });
    // Ön cam dibindeki bilgi şeridi
    this._box(1.5, 0.085, 0.02, 'gloss', 0, 0.998, -0.978, 0.006).rotation.x = -0.12;
    const pano = this._add(new THREE.PlaneGeometry(1.46, 0.0685), basic(s.pano), 0, 0.999, -0.964);
    pano.rotation.x = -0.12;
    // Head-up gösterge
    const hud = this._add(new THREE.PlaneGeometry(0.27, 0.0675), basic(s.hud, { transparent: true, opacity: 0.92, depthWrite: false }), -0.385, 1.078, -0.93);
    hud.renderOrder = 3;
    this.hudMesh = hud;
    // Orta ekran (sürücüye dönük, asimetrik)
    const unit = new THREE.Group();
    unit.position.set(0.045, 0.845, -0.575);
    unit.rotation.set(-0.2, -0.36, 0, 'YXZ');
    this.group.add(unit);
    const frame = this._add(this._screenQuad([[-0.212, 0.127], [0.218, 0.127], [0.19, -0.127], [-0.2, -0.127]]), 'gloss', 0, 0, -0.002, unit);
    frame.material = this.m.gloss;
    this._box(0.36, 0.23, 0.025, 'gloss', 0, 0, -0.018, 0.01, unit);
    this.centerScreen = this._add(this._screenQuad([[-0.202, 0.118], [0.207, 0.118], [0.183, -0.118], [-0.192, -0.118]]), basic(s.center), 0, 0, 0.001, unit);
    this.centerScreen.userData.action = 'screen';
    this._bar(V(0.045, 0.75, -0.66), V(0.045, 0.8, -0.6), 0.09, 0.03, 'darkAlu');
  }

  _steering() {
    const root = new THREE.Group();
    root.position.copy(WHEEL_CENTER);
    root.rotation.x = -0.38;
    this.group.add(root);
    // kolon
    const col = this._add(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 16), 'soft', 0, -0.01, -0.19, root);
    col.rotation.x = Math.PI / 2;
    this._box(0.11, 0.09, 0.12, 'soft', 0, -0.015, -0.11, 0.02, root);
    // sinyal ve silecek kolları
    for (const side of [-1, 1]) {
      this._bar(V(side * 0.05, 0.015, -0.085), V(side * 0.215, 0.035, -0.07), 0.018, 0.018, 'soft', root);
      this._box(0.045, 0.024, 0.024, 'gloss', side * 0.228, 0.037, -0.069, 0.008, root);
    }
    const wheel = new THREE.Group();
    root.add(wheel);
    this.wheel = wheel;

    const R = 0.188;
    const rim = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      let x = Math.cos(a) * R;
      let y = Math.sin(a) * R;
      if (y < -R * 0.8) y = -R * 0.8 + (y + R * 0.8) * 0.12; // düz taban
      rim.push(V(x, y, 0));
    }
    const curve = new THREE.CatmullRomCurve3(rim, true);
    this._add(new THREE.TubeGeometry(curve, 144, 0.0178, 14, true), 'leather', 0, 0, 0, wheel);
    // M dikişi ve 12 hizasında renkli işaret
    for (let i = 0; i < 90; i++) {
      const u = i / 90;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u);
      const inward = V(-p.x, -p.y, 0).normalize();
      const s = this._box(0.007, 0.0028, 0.0028, i % 3 === 0 ? 'mRed' : 'stitch', 0, 0, 0, 0, wheel);
      s.position.copy(p).addScaledVector(inward, 0.013).add(V(0, 0, 0.0128));
      s.rotation.z = Math.atan2(t.y, t.x);
    }
    ['mBlue', 'mNavy', 'mRed'].forEach((c, i) => {
      const band = this._add(new THREE.TorusGeometry(0.0186, 0.0032, 8, 20), c, (i - 1) * 0.0068, R, 0, wheel);
      band.rotation.y = Math.PI / 2;
    });
    // başparmak destekleri
    for (const side of [-1, 1]) {
      this._tube([V(side * 0.184, 0.075, 0.004), V(side * 0.172, 0.045, 0.01), V(side * 0.18, 0.01, 0.006)], 0.016, 'leather', 12, wheel);
    }
    // orta göbek
    this._box(0.145, 0.105, 0.042, 'leather', 0, -0.012, 0.006, 0.03, wheel).userData.action = 'horn';
    const badge = canvasTexture(256, 256, (g) => {
      g.clearRect(0, 0, 256, 256);
      g.beginPath();
      g.arc(128, 128, 112, 0, Math.PI * 2);
      g.fillStyle = '#0d0f12';
      g.fill();
      g.lineWidth = 14;
      g.strokeStyle = '#cfd4da';
      g.stroke();
      g.fillStyle = '#eef1f4';
      g.font = 'italic 700 92px Arial';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('320', 128, 134);
    });
    this._add(new THREE.CircleGeometry(0.028, 32), new THREE.MeshBasicMaterial({ map: badge, transparent: true, color: 0xbbbbbb }), 0, -0.006, 0.0285, wheel).userData.action = 'horn';
    // kollar: yatay yüzen düğme panelleri + alt çift kol
    for (const side of [-1, 1]) {
      this._bar(V(side * 0.07, -0.005, -0.004), V(side * 0.178, 0.018, 0), 0.024, 0.014, 'darkAlu', wheel);
      this._box(0.072, 0.042, 0.016, 'gloss', side * 0.112, 0.008, 0.015, 0.01, wheel);
      const icons = canvasTexture(128, 72, (g) => {
        g.clearRect(0, 0, 128, 72);
        g.fillStyle = '#cfe2ff';
        g.font = '22px Arial';
        g.textAlign = 'center';
        const t = side < 0 ? ['ACC', 'SET', '−', '+'] : ['♫', '☎', '⏮', '⏭'];
        g.fillText(t[0], 36, 28);
        g.fillText(t[1], 92, 28);
        g.fillText(t[2], 36, 60);
        g.fillText(t[3], 92, 60);
      });
      const pad = this._add(new THREE.PlaneGeometry(0.066, 0.037), new THREE.MeshBasicMaterial({ map: icons, transparent: true }), side * 0.112, 0.008, 0.0235, wheel);
      pad.userData.action = side < 0 ? 'cruise' : 'radio';
      this._bar(V(side * 0.035, -0.055, -0.002), V(side * 0.062, -0.148, 0), 0.018, 0.012, 'darkAlu', wheel);
      // padıllar (− sol, + sağ)
      const paddle = this._box(0.032, 0.105, 0.012, 'alu', side * 0.128, 0.05, -0.04, 0.005, wheel);
      paddle.rotation.z = side * -0.18;
      paddle.userData.action = side < 0 ? 'down' : 'up';
      this[side < 0 ? 'paddleL' : 'paddleR'] = paddle;
    }
    this._box(0.02, 0.012, 0.006, 'red', 0, -0.078, 0.02, 0.003, wheel).userData.action = 'sport';
    this.wheelRoot = root;
  }

  _console() {
    // yükselen orta konsol
    this._extrudeX([[-0.86, 0.66], [-0.62, 0.69], [-0.36, 0.615], [0.02, 0.61], [0.02, 0.3], [-0.86, 0.3]], -0.12, 0.16, 'soft', 0.012);
    // telefon şarj yuvası
    const pad = this._box(0.11, 0.006, 0.16, 'gloss', -0.04, 0.662, -0.52, 0.003);
    pad.rotation.x = 0.28;
    // bardaklıklar
    for (const z of [-0.33, -0.25]) {
      this._add(new THREE.TorusGeometry(0.035, 0.005, 8, 28), 'alu', 0.085, 0.626, z).rotation.x = Math.PI / 2;
      this._add(new THREE.CircleGeometry(0.033, 24), 'gloss', 0.085, 0.627, z).rotation.x = -Math.PI / 2;
    }
    // vites kumanda adası
    this._box(0.25, 0.012, 0.19, 'gloss', 0.02, 0.622, -0.11, 0.005);
    const pivot = new THREE.Group();
    pivot.position.set(-0.035, 0.628, -0.125);
    this.group.add(pivot);
    this.selector = pivot;
    this._box(0.04, 0.012, 0.05, 'alu', 0, 0.006, 0, 0.004, pivot).userData.action = 'gearcycle';
    const knob = this._box(0.042, 0.034, 0.055, 'crystal', 0, 0.028, 0.004, 0.012, pivot);
    knob.userData.action = 'gearcycle';
    this.gearPlate = canvasTexture(256, 128, () => {});
    this._add(new THREE.PlaneGeometry(0.085, 0.042), new THREE.MeshBasicMaterial({ map: this.gearPlate }), -0.035, 0.63, -0.066).rotation.x = -Math.PI / 2;
    this._plate('P');
    const roller = this._add(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 20), 'alu', 0.06, 0.632, -0.12);
    roller.rotation.z = Math.PI / 2;
    roller.userData.action = 'radio';
    for (let i = 0; i < 4; i++) this._box(0.03, 0.006, 0.022, 'darkAlu', -0.075 + i * 0.05, 0.629, -0.036, 0.002);
    this._box(0.022, 0.007, 0.022, 'red', 0.105, 0.63, -0.13, 0.002).userData.action = 'hazard';
    // kol dayama
    this._box(0.24, 0.09, 0.42, 'leather', 0.02, 0.6, 0.26, 0.035);
    for (let z = 0.08; z < 0.45; z += 0.018) this._box(0.002, 0.002, 0.01, 'stitch', 0.02, 0.646, z);
    this._box(0.28, 0.35, 0.5, 'soft', 0.02, 0.38, 0.24, 0.02);
    this._box(0.003, 0.004, 0.7, 'ambient', -0.135, 0.56, -0.3);
  }

  _plate(sel) {
    const g = this.gearPlate.userData.ctx;
    g.fillStyle = '#050608';
    g.fillRect(0, 0, 256, 128);
    g.font = '700 44px Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ['P', 'R', 'N', 'D/M'].forEach((l, i) => {
      const on = l === sel || (l === 'D/M' && (sel === 'D' || sel === 'M'));
      g.fillStyle = on ? '#ff8a1e' : '#6c737d';
      g.fillText(l, 30 + i * 58 + (i === 3 ? 12 : 0), 66);
    });
    this.gearPlate.needsUpdate = true;
  }

  _doors() {
    for (const side of [-1, 1]) {
      const x = side * 0.835;
      this._box(0.08, 0.6, 1.75, 'soft', x, 0.6, -0.15, 0.025);
      this._box(0.05, 0.14, 1.6, 'leather', x - side * 0.035, 0.76, -0.12, 0.02);
      this._box(0.11, 0.05, 0.62, 'leather', x - side * 0.055, 0.66, 0.02, 0.022);
      this._box(0.07, 0.025, 0.95, 'dash', x, 0.915, -0.45, 0.01);
      this._box(0.008, 0.01, 1.35, 'ambient', x - side * 0.063, 0.845, -0.18);
      // kapı kolu
      this._box(0.014, 0.028, 0.11, 'alu', x - side * 0.064, 0.775, -0.42, 0.006);
      // hoparlör ızgarası
      const sp = this._add(new THREE.CylinderGeometry(0.085, 0.085, 0.012, 32), 'darkAlu', x - side * 0.045, 0.49, -0.62);
      sp.rotation.z = Math.PI / 2;
      for (let r = 0.022; r < 0.085; r += 0.018) {
        const ring = this._add(new THREE.TorusGeometry(r, 0.0022, 6, 36), 'alu', x - side * 0.053, 0.49, -0.62);
        ring.rotation.y = Math.PI / 2;
      }
      // cam düğmeleri
      if (side < 0) {
        this._box(0.05, 0.012, 0.11, 'gloss', x - side * 0.062, 0.69, -0.2, 0.004).userData.action = 'window';
        for (let i = 0; i < 3; i++) this._box(0.018, 0.01, 0.022, 'alu', x - side * 0.062, 0.699, -0.235 + i * 0.033, 0.003).userData.action = 'window';
      }
    }
  }

  _structure() {
    for (const side of [-1, 1]) {
      this._bar(V(side * 0.8, 0.93, -1.04), V(side * 0.645, 1.455, -0.26), 0.07, 0.075, 'headliner');
      this._bar(V(side * 0.66, 1.475, -0.28), V(side * 0.67, 1.48, 0.95), 0.1, 0.06, 'headliner');
      // B sütunu
      this._bar(V(side * 0.83, 0.88, 0.55), V(side * 0.67, 1.47, 0.46), 0.07, 0.13, 'headliner');
      // emniyet kemeri
      if (side < 0) this._bar(V(-0.66, 1.25, 0.46), V(-0.52, 0.75, 0.25), 0.05, 0.006, 'gloss');
    }
    this._box(1.34, 0.05, 0.12, 'headliner', 0, 1.49, -0.24, 0.02);
    this._box(1.34, 0.04, 0.09, 'headliner', 0, 1.495, 0.56, 0.012);
    this._box(1.34, 0.04, 0.5, 'headliner', 0, 1.49, 1.15, 0.012);
    this._box(0.16, 0.035, 0.07, 'gloss', 0, 1.46, -0.19, 0.01);
    // güneşlikler
    for (const x of [-0.37, 0.37]) this._box(0.34, 0.012, 0.13, 'headliner', x, 1.462, -0.19, 0.005);
    // arka bölüm
    this._box(1.66, 0.3, 0.1, 'soft', 0, 0.85, 1.55, 0.03);
    for (const side of [-1, 1]) {
      this._box(0.08, 0.6, 0.95, 'soft', side * 0.83, 0.6, 1.05, 0.02);
      this._bar(V(side * 0.78, 0.98, 1.5), V(side * 0.66, 1.47, 1.2), 0.09, 0.2, 'headliner');
    }
    this._box(1.7, 0.04, 2.8, 'headliner', 0, 0.22, 0.2);
  }

  _seats() {
    const seat = (x, z) => {
      this._box(0.46, 0.14, 0.5, 'leather', x, 0.45, z, 0.06);
      const back = new THREE.Group();
      back.position.set(x, 0.5, z + 0.27);
      back.rotation.x = 0.16;
      this.group.add(back);
      this._box(0.34, 0.62, 0.11, 'leather', 0, 0.3, 0, 0.05, back);
      for (const s of [-1, 1]) {
        this._box(0.1, 0.54, 0.16, 'leather', s * 0.21, 0.28, -0.03, 0.045, back).rotation.y = s * 0.3;
        this._box(0.09, 0.1, 0.46, 'leather', x + s * 0.23, 0.5, z - 0.01, 0.04);
        for (let y = 0.05; y < 0.54; y += 0.02) this._box(0.0025, 0.01, 0.003, 'stitch', s * 0.168, y, -0.058, 0, back);
      }
      this._box(0.28, 0.2, 0.1, 'leather', 0, 0.72, 0, 0.045, back);
      ['mBlue', 'mNavy', 'mRed'].forEach((c, i) => this._box(0.012, 0.004, 0.01, c, -0.014 + i * 0.014, 0.61, -0.056, 0, back));
    };
    seat(0.4, 0.22);
    seat(-0.4, 0.36);
    this._box(1.4, 0.16, 0.45, 'leather', 0, 0.45, 1.05, 0.06);
    this._box(1.4, 0.55, 0.14, 'leather', 0, 0.75, 1.36, 0.06).rotation.x = 0.2;
  }

  _driver() {
    // eller direksiyonla döner, kollar omuza bağlı kalır
    this.hands = [];
    for (const side of [-1, 1]) {
      const hand = new THREE.Group();
      this.group.add(hand);
      const cap = (r, len, x, y, z, rx = 0, ry = 0, rz = 0) => {
        const c = this._add(new THREE.CapsuleGeometry(r, len, 4, 10), 'skin', x, y, z, hand);
        c.rotation.set(rx, ry, rz);
      };
      cap(0.027, 0.04, -side * 0.004, -0.008, 0.02, 0, 0, side * 0.5);
      for (let i = 0; i < 4; i++) cap(0.0085, 0.038, side * 0.012, 0.028 - i * 0.019, 0.004, 0.35, 0, Math.PI / 2 - side * 0.15);
      cap(0.0105, 0.032, -side * 0.024, 0.032, 0.022, 0, 0, side * 0.45);
      const forearm = this._add(new THREE.CylinderGeometry(0.028, 0.048, 1, 14), 'sleeve');
      const wrist = this._add(new THREE.SphereGeometry(0.029, 12, 8), 'skin');
      const upper = this._add(new THREE.CylinderGeometry(0.05, 0.062, 1, 12), 'sleeve');
      this.hands.push({ side, hand, forearm, wrist, upper });
    }
    this.legs = [];
    for (const side of [-1, 1]) {
      const thigh = this._add(new THREE.CylinderGeometry(0.075, 0.09, 1, 14), 'jeans');
      const shin = this._add(new THREE.CylinderGeometry(0.052, 0.07, 1, 14), 'jeans');
      const shoe = this._box(0.1, 0.07, 0.2, 'gloss', 0, 0, 0, 0.03);
      this.legs.push({ side, thigh, shin, shoe });
    }
    // pedallar
    this.brakePedal = this._box(0.11, 0.075, 0.02, 'alu', -0.4, 0.36, -0.88, 0.006);
    this.gasPedal = this._box(0.06, 0.15, 0.02, 'alu', -0.25, 0.33, -0.87, 0.006);
    this._box(0.07, 0.18, 0.02, 'alu', -0.67, 0.34, -0.86, 0.006);
    for (const p of [this.brakePedal, this.gasPedal]) {
      for (let i = -2; i <= 2; i++) this._box(p.geometry.parameters.width * 0.8 || 0.05, 0.006, 0.004, 'gloss', 0, i * 0.013, 0.012, 0, p);
    }
    this.footR = V(-0.26, 0.33, -0.74);
    this._poseLimbs(0);
  }

  _limb(mesh, a, b) {
    const d = b.clone().sub(a);
    mesh.position.copy(a).addScaledVector(d, 0.5);
    mesh.scale.set(1, d.length(), 1);
    mesh.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  }

  _poseLimbs(angle) {
    const a = Math.max(-1.45, Math.min(1.45, angle));
    this.wheelRoot.updateMatrix();
    for (const h of this.hands) {
      const base = h.side < 0 ? Math.PI - 0.16 : 0.16;
      const t = base - a;
      const p = V(Math.cos(t) * 0.19, Math.sin(t) * 0.19, 0.012).applyMatrix4(this.wheelRoot.matrix);
      h.hand.position.copy(p);
      h.hand.rotation.set(-0.38, 0, (h.side < 0 ? -0.16 + 0 : 0.16) - a, 'XYZ');
      const wristPos = p.clone().add(V(h.side * 0.012, -0.045, 0.05));
      const elbow = V(EYE.x + h.side * 0.27, 0.69 + Math.max(0, h.side * a) * 0.03, -0.02);
      const shoulder = V(EYE.x + h.side * 0.22, 0.91, 0.27);
      h.wrist.position.copy(wristPos);
      this._limb(h.forearm, elbow, wristPos);
      this._limb(h.upper, shoulder, elbow);
    }
    for (const l of this.legs) {
      const hip = V(EYE.x + l.side * 0.11, 0.56, 0.22);
      const foot = l.side < 0 ? V(-0.64, 0.31, -0.76) : this.footR;
      const knee = V((hip.x + foot.x) / 2 + l.side * 0.04, 0.6, -0.3);
      this._limb(l.thigh, hip, knee);
      this._limb(l.shin, knee, foot);
      l.shoe.position.set(foot.x, foot.y - 0.01, foot.z - 0.06);
      l.shoe.rotation.x = -0.5;
    }
  }

  _hood() {
    const nx = 24;
    const nz = 16;
    const pos = [];
    const idx = [];
    for (let j = 0; j <= nz; j++) {
      const t = j / nz;
      const z = -1.07 - t * 1.3;
      const half = 0.86 - 0.16 * t * t;
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx) * 2 - 1;
        const bulge = Math.exp(-((Math.abs(u) - 0.45) ** 2) / 0.012) * 0.022;
        const y = 0.945 - 0.12 * t * t - 0.01 * t - 0.09 * Math.pow(Math.abs(u), 4) + bulge * (1 - t * 0.5);
        pos.push(u * half, y, z);
      }
    }
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const c = a + nx + 1;
        const e = c + 1;
        idx.push(a, b, c, b, e, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.m.paint.side = THREE.DoubleSide;
    this._add(geo, 'paint');
    this._box(1.66, 0.03, 0.08, 'gloss', 0, 0.915, -1.085, 0.01);
    for (const side of [-1, 1]) {
      this._box(0.06, 0.55, 1.6, 'paint', side * 0.9, 0.55, -0.2, 0.025);
      this._box(0.04, 0.05, 1.3, 'gloss', side * 0.87, 0.93, -0.25, 0.012);
    }
  }

  _mirrors() {
    this.mirrors = [];
    const make = (name, w, h, pos, yaw, pitch, camPos, camYaw, fov, px) => {
      const rt = new THREE.WebGLRenderTarget(px[0], px[1], { samples: 0 });
      rt.texture.wrapS = THREE.RepeatWrapping;
      rt.texture.repeat.x = -1;
      rt.texture.offset.x = 1;
      const mesh = this._add(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xc9d2da }), pos[0], pos[1], pos[2]);
      mesh.rotation.set(pitch, yaw, 0, 'YXZ');
      const cam = new THREE.PerspectiveCamera(fov, w / h, 0.3, 5000);
      cam.position.set(...camPos);
      cam.rotation.y = Math.PI + camYaw;
      this.mirrors.push({ name, rt, cam, mesh });
      return mesh;
    };
    // dikiz aynası
    make('mid', 0.215, 0.066, [0.03, 1.355, -0.455], -0.5, -0.2, [0, 1.3, 1.7], 0, 14, [512, 160]);
    this._box(0.238, 0.088, 0.03, 'gloss', 0.039, 1.355, -0.472, 0.02).rotation.set(-0.2, -0.5, 0, 'YXZ');
    this._bar(V(0.045, 1.38, -0.49), V(0.02, 1.455, -0.42), 0.022, 0.022, 'gloss');
    // yan aynalar
    for (const side of [-1, 1]) {
      const yaw = side < 0 ? 0.62 : -0.98;
      const house = this._box(0.225, 0.14, 0.09, 'paint', side * 0.962 - Math.sin(yaw) * 0.05, 1.0, -0.63 - Math.cos(yaw) * 0.05, 0.045);
      house.rotation.y = yaw;
      this._bar(V(side * 0.83, 0.93, -0.74), V(side * 0.93, 0.975, -0.72), 0.04, 0.035, 'gloss');
      make(side < 0 ? 'left' : 'right', 0.19, 0.11, [side * 0.962, 1.0, -0.63], yaw, 0, [side * 1.02, 1.0, -0.6], side * 0.16, 24, [256, 160]);
    }
  }

  _windshield() {
    // cam düzlemi: yerel y yukarı-geri
    const g = new THREE.Group();
    g.position.set(0, 0.985, -1.035);
    g.rotation.x = 1.02;
    this.group.add(g);
    this.glass = g;
    this.rainTex = canvasTexture(1024, 512, () => {});
    const geo = this._screenQuad([[-0.62, 0.88], [0.62, 0.88], [0.77, 0], [-0.77, 0]]);
    this.rainMesh = this._add(geo, new THREE.MeshBasicMaterial({
      map: this.rainTex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }), 0, 0, 0, g);
    this.rainMesh.renderOrder = 2;
    this.rainMesh.visible = false;
    this.wipers = [];
    for (const px of [-0.56, 0.1]) {
      const pivot = new THREE.Group();
      pivot.position.set(px, 0.012, -0.012);
      g.add(pivot);
      const len = 0.56;
      this._box(len, 0.008, 0.008, 'gloss', len / 2, 0, -0.012, 0, pivot);
      this._box(len * 0.82, 0.018, 0.01, 'gloss', len * 0.58, -0.004, -0.004, 0.004, pivot);
      pivot.rotation.z = 0.03;
      this.wipers.push({ pivot, px, len });
    }
  }

  // Yağmur damlaları ve silecekler
  updateRain(dt, raining, wiperMode, speed) {
    const g = this.rainTex.userData.ctx;
    this.rainMesh.visible = raining || this.wet > 0;
    let dirty = false;
    if (raining) {
      this.wet = 1;
      const n = Math.random() < 0.7 ? 5 + speed * 0.12 : 2;
      for (let i = 0; i < n; i++) {
        const x = Math.random() * 1024;
        const y = Math.random() * 512;
        const r = 1.2 + Math.random() * Math.random() * 6;
        g.fillStyle = 'rgba(200,220,240,0.26)';
        g.beginPath();
        g.ellipse(x, y, r, r * (1 + speed * 0.02), 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.fillRect(x - r * 0.3, y - r * 0.5, Math.max(1, r * 0.4), Math.max(1, r * 0.4));
      }
      dirty = true;
    } else if (this.wet > 0) {
      this.wet -= dt / 12;
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = `rgba(0,0,0,${Math.min(1, dt * 0.25)})`;
      g.fillRect(0, 0, 1024, 512);
      g.globalCompositeOperation = 'source-over';
      dirty = true;
      if (this.wet <= 0) g.clearRect(0, 0, 1024, 512);
    }
    const speedRad = wiperMode === 2 ? 5.2 : wiperMode === 1 ? 3.1 : 0;
    const before = this.wiperPhase;
    if (speedRad > 0 || this.wiperPhase > 0) {
      this.wiperPhase += this.wiperDir * (speedRad || 3.1) * dt;
      if (this.wiperPhase >= 1.95) {
        this.wiperPhase = 1.95;
        this.wiperDir = -1;
        this.swished = true;
      }
      if (this.wiperPhase <= 0) {
        this.wiperPhase = 0;
        this.wiperDir = 1;
      }
    }
    for (const w of this.wipers) {
      w.pivot.rotation.z = 0.03 + this.wiperPhase;
      if (before !== this.wiperPhase && this.rainMesh.visible) {
        // silinen dilim
        const cx = ((w.px + 0.77) / 1.54) * 1024;
        const cy = 512 - (0.012 / 0.88) * 512;
        const sx = 1024 / 1.54;
        const sy = 512 / 0.88;
        g.save();
        g.translate(cx, cy);
        g.scale(sx, -sy);
        g.globalCompositeOperation = 'destination-out';
        g.beginPath();
        const lo = Math.min(before, this.wiperPhase) - 0.04;
        const hi = Math.max(before, this.wiperPhase) + 0.06;
        g.arc(0, 0, w.len, lo, hi);
        g.arc(0, 0, w.len * 0.15, hi, lo, true);
        g.fill();
        g.restore();
        dirty = true;
      }
    }
    if (dirty) this.rainTex.needsUpdate = true;
  }

  setUpholstery(id) {
    const u = UPHOLSTERY[id] || UPHOLSTERY.siyah;
    this.m.leather.color.setHex(u.leather);
    this.m.stitch.color.setHex(u.stitch);
  }

  setPaint(color) {
    this.m.paint.color.setHex(color);
  }

  setAmbient(color, night) {
    this.m.ambient.color.setHex(color);
    this.ambientLight.color.setHex(color);
    this.ambientLight.intensity = 0.02 + night * 0.2;
    this.cabinLight.intensity = night * 0.34;
  }

  setSelector(sel) {
    this._plate(sel);
    this.selectorKick = 1;
  }

  // v: {wheelAngle, throttle, brake, paddle}
  update(dt, v) {
    this.wheel.rotation.z = -v.wheelAngle;
    this.gasPedal.rotation.x = -v.throttle * 0.45;
    this.brakePedal.rotation.x = -v.brake * 0.4;
    this.brakePedal.position.z = -0.88 - v.brake * 0.035;
    const onBrake = v.brake > 0.03;
    const target = onBrake ? V(-0.39, 0.36, -0.77 - v.brake * 0.04) : V(-0.26, 0.33, -0.74 - v.throttle * 0.05);
    this.footR.lerp(target, Math.min(1, dt * 14));
    this._poseLimbs(v.wheelAngle);
    this.selectorKick = Math.max(0, (this.selectorKick || 0) - dt * 4);
    this.selector.rotation.x = Math.sin(this.selectorKick * Math.PI) * 0.25;
    this.paddleL.position.z = -0.04 + (v.paddle < 0 ? 0.012 : 0);
    this.paddleR.position.z = -0.04 + (v.paddle > 0 ? 0.012 : 0);
  }
}
