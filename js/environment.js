// Gökyüzü, güneş, sis, gece/gündüz, yağmur ve tünel aydınlatması.
import * as THREE from 'three';

export const TIMES = {
  gunduz: {
    label: 'Gündüz', top: 0x2f6fd0, horizon: 0xbcd6ee, sun: 0xfff2dd, sunI: 2.6,
    hemiSky: 0xbfd8ff, hemiGround: 0x75684f, hemiI: 1.25, elev: 0.62, azim: 0.9, night: 0, exposure: 1.0,
  },
  aksam: {
    label: 'Gün batımı', top: 0x2b3d78, horizon: 0xff9a52, sun: 0xff9b45, sunI: 2.2,
    hemiSky: 0xffc49a, hemiGround: 0x4d3b38, hemiI: 0.85, elev: 0.09, azim: -0.45, night: 0.35, exposure: 1.05,
  },
  gece: {
    label: 'Gece', top: 0x030611, horizon: 0x131c33, sun: 0x9db4ff, sunI: 0.22,
    hemiSky: 0x4a62a0, hemiGround: 0x1c1a1e, hemiI: 0.75, elev: 0.5, azim: -0.6, night: 1, exposure: 1.15,
  },
};

export const WEATHERS = {
  acik: { label: 'Açık', fogNear: 250, fogFar: 2600, cloud: 0.35, rain: 0, grip: 1 },
  yagmur: { label: 'Yağmurlu', fogNear: 60, fogFar: 1000, cloud: 1, rain: 1, grip: 0.68 },
  sis: { label: 'Sisli', fogNear: 15, fogFar: 320, cloud: 0.8, rain: 0, grip: 0.9 },
};

const skyVertex = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const skyFragment = `
uniform vec3 top, horizon, sunColor, sunDir;
uniform float cloud, night, time, overcast, inside;
uniform vec3 tunnelColor;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.1; a *= 0.5; }
  return v;
}
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(horizon, top, pow(h, 0.55));
  float s = max(dot(d, sunDir), 0.0);
  col += sunColor * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.22) * (1.0 - overcast);
  if (night > 0.5) {
    vec2 sp = d.xz / (d.y + 0.35) * 260.0;
    float star = step(0.9965, hash(floor(sp))) * smoothstep(0.05, 0.25, d.y);
    col += vec3(star) * (0.5 + 0.5 * sin(time * 2.0 + hash(floor(sp)) * 40.0)) * (1.0 - overcast);
  }
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.12) * 1.3 + vec2(time * 0.004, 0.0);
    float c = fbm(uv);
    float cover = smoothstep(0.75 - cloud * 0.5, 0.95 - cloud * 0.35, c);
    vec3 cc = mix(horizon * 1.15, vec3(0.9) * (1.0 - night * 0.85), 0.55) * (1.0 - overcast * 0.45);
    col = mix(col, cc, cover * smoothstep(0.0, 0.18, d.y));
  }
  col = mix(col, tunnelColor, inside);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Environment {
  constructor(scene, worldRoot, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.time = 'gunduz';
    this.weather = 'acik';
    this.inside = 0;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.uniforms = {
      top: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color() },
      sunDir: { value: this.sunDir },
      cloud: { value: 0.4 },
      night: { value: 0 },
      time: { value: 0 },
      overcast: { value: 0 },
      inside: { value: 0 },
      tunnelColor: { value: new THREE.Color(0x1b140c) },
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(3400, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms, vertexShader: skyVertex, fragmentShader: skyFragment,
        side: THREE.BackSide, depthWrite: false, fog: false,
      }),
    );
    this.sky.renderOrder = -10;
    worldRoot.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    worldRoot.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xbcd6ee, 200, 2400);
    this._fogColor = new THREE.Color();
    this._tmp = new THREE.Color();
    this._buildRain();
    this.apply('gunduz', 'acik');
  }

  apply(time, weather) {
    this.time = time;
    this.weather = weather;
    const t = TIMES[time];
    const w = WEATHERS[weather];
    const u = this.uniforms;
    const overcast = weather === 'yagmur' ? 1 : weather === 'sis' ? 0.75 : 0;
    u.top.value.set(t.top);
    u.horizon.value.set(t.horizon);
    if (overcast) {
      const grey = new THREE.Color(0x87929c).multiplyScalar(1 - t.night * 0.85);
      u.top.value.lerp(grey, overcast * 0.85);
      u.horizon.value.lerp(grey, overcast * 0.8);
    }
    u.sunColor.value.set(t.sun);
    u.cloud.value = w.cloud;
    u.night.value = t.night;
    u.overcast.value = overcast;
    this.sunDir.set(Math.sin(t.azim) * Math.cos(t.elev), Math.sin(t.elev), -Math.cos(t.azim) * Math.cos(t.elev));
    this.sun.position.copy(this.sunDir).multiplyScalar(100);
    this.base = { sunI: t.sunI * (1 - overcast * 0.75), hemiI: t.hemiI, exposure: t.exposure };
    this.night = t.night;
    this.rainAmount = w.rain;
    this.grip = w.grip;
    this.rain.visible = w.rain > 0;
    this._buildEnvMap();
  }

  // yansımalar için küçük bir ortam haritası
  _buildEnvMap() {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const s = new THREE.Scene();
    const m = this.sky.material.clone();
    m.uniforms = THREE.UniformsUtils.clone(this.uniforms);
    m.uniforms.inside.value = 0;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), m);
    s.add(dome);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(40, 24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0x56504a).multiplyScalar(1 - this.uniforms.night.value * 0.8) }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.5;
    s.add(ground);
    this.envRT?.dispose();
    this.envRT = pm.fromScene(s, 0.04);
    this.scene.environment = this.envRT.texture;
    pm.dispose();
    m.dispose();
  }

  _buildRain() {
    const N = 1400;
    const pos = new Float32Array(N * 6);
    this.drops = [];
    for (let i = 0; i < N; i++) this.drops.push([(Math.random() - 0.5) * 40, Math.random() * 14, -Math.random() * 45 + 8]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaebfd0, transparent: true, opacity: 0.35 }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);
  }

  update(dt, { tunnel = 0, speed = 0 }) {
    this.uniforms.time.value += dt;
    this.inside += (tunnel - this.inside) * Math.min(1, dt * 4);
    const k = this.inside;
    this.uniforms.inside.value = k;
    const w = WEATHERS[this.weather];
    this.sun.intensity = this.base.sunI * (1 - k);
    this.hemi.color.set(TIMES[this.time].hemiSky).lerp(this._tmp.set(0xffc98a), k);
    this.hemi.groundColor.set(TIMES[this.time].hemiGround).lerp(this._tmp.set(0x6a5238), k);
    this.hemi.intensity = this.base.hemiI * (1 - k) + 1.0 * k;
    this.scene.environmentIntensity = (1 - this.night * 0.6) * (1 - k * 0.75);
    this._fogColor.copy(this.uniforms.horizon.value).lerp(this._tmp.set(0x2a1f12), k);
    this.scene.fog.color.copy(this._fogColor);
    this.scene.fog.near = w.fogNear * (1 - k) + 30 * k;
    this.scene.fog.far = w.fogFar * (1 - k) + 700 * k;
    this.renderer.toneMappingExposure = this.base.exposure;

    if (this.rain.visible) {
      this.rain.material.opacity = 0.35 * (1 - k);
      const arr = this.rain.geometry.attributes.position.array;
      const vy = -11;
      const vz = speed;
      for (let i = 0; i < this.drops.length; i++) {
        const p = this.drops[i];
        p[1] += vy * dt;
        p[2] += vz * dt;
        if (p[1] < 0 || p[2] > 10) {
          p[0] = (Math.random() - 0.5) * 40;
          p[1] = 3 + Math.random() * 11;
          p[2] = -Math.random() * (30 + speed) + 6;
        }
        const inCab = Math.abs(p[0]) < 1.3 && p[1] < 1.8 && p[2] > -2.4 && p[2] < 2.6;
        const o = i * 6;
        arr[o] = p[0];
        arr[o + 1] = inCab ? -50 : p[1];
        arr[o + 2] = p[2];
        arr[o + 3] = p[0];
        arr[o + 4] = inCab ? -50 : p[1] - vy * 0.035;
        arr[o + 5] = p[2] - vz * 0.035;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
  }
}
