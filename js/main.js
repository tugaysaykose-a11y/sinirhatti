// Oyun döngüsü: girdiler → fizik → yol üzerindeki konum → dünya, kabin, ses, ekranlar.
import * as THREE from 'three';
import { CAR, LANES, ROAD_LEFT, ROAD_RIGHT, PLACES, SERVICE_AREAS, START_POINTS, TRIP_SCALES, PAINTS, UPHOLSTERY, AMBIENT_COLORS, TOTAL_KM } from './config.js';
import { Road } from './road.js';
import { Vehicle } from './physics.js';
import { World } from './world.js';
import { Environment, TIMES, WEATHERS } from './environment.js';
import { Cockpit, EYE } from './cockpit.js';
import { Screens } from './screens.js';
import { Traffic } from './traffic.js';
import { createVehicle, setBrakeLight } from './vehicles.js';
import { Audio, STATIONS } from './audio.js';
import { Input } from './input.js';

const $ = (id) => document.getElementById(id);
const coarse = matchMedia('(pointer: coarse)').matches;
const CAMERAS = ['Sürücü', 'Kaput', 'Dış'];
const DENSITY = { yok: [0, 0], az: [12, 6], normal: [24, 12], yogun: [40, 20] };

const DEFAULTS = {
  start: 'izmir', trip: 'hizli', time: 'gunduz', weather: 'acik', paint: 'mavi', upholstery: 'siyah',
  traffic: 'normal', steering: 'wheel', assist: true, voice: true, ambient: 0,
};

function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('surus-ayarlar') || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

class Game {
  constructor() {
    this.settings = loadSettings();
    const canvas = $('view');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.pixelRatio = Math.min(devicePixelRatio || 1, coarse ? 1.6 : 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.04, 6000);
    this.camera.rotation.order = 'YXZ';
    this.pitchGroup = new THREE.Group();
    this.yawGroup = new THREE.Group();
    this.pitchGroup.add(this.yawGroup);
    this.scene.add(this.pitchGroup);

    this.env = new Environment(this.scene, this.yawGroup, this.renderer);
    this.screens = new Screens();
    this.cockpit = new Cockpit(this.screens);
    this.scene.add(this.cockpit.group);
    this.car = new Vehicle();
    this.audio = new Audio();
    this._ownCar();
    this._headlights();

    this.input = new Input({
      canvas,
      onAction: (a) => this.action(a),
      onTap: (x, y) => this.tap(x, y),
      onToast: (t) => this.toast(t),
    });
    this.raycaster = new THREE.Raycaster();
    this.raycaster.layers.set(1);

    this.running = false;
    this.started = false;
    this.camMode = 0;
    this.frame = 0;
    this.fpsTime = 0;
    this.fpsFrames = 0;
    this.shake = 0;
    this.head = new THREE.Vector3();
    this.smp = {};
    this._p = [0, 0, 0];

    this.applySettings(true);
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.running) this.openMenu();
    });
    this.resize();
    this.lastTime = performance.now();
    this.renderer.setAnimationLoop(() => this.loop());
  }

  _ownCar() {
    this.ownCar = createVehicle('sedan', PAINTS[this.settings.paint].color);
    this.ownCar.userData.paint.material = this.cockpit.m.paint;
    // egzoz alevleri
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const cone = new THREE.ConeGeometry(0.055, 0.42, 10);
    cone.rotateX(Math.PI / 2);
    cone.translate(0, 0, 0.21);
    this.flames = [-0.52, 0.52].map((x) => {
      const f = new THREE.Mesh(cone, flameMat);
      f.position.set(x, 0.4, 2.45);
      f.visible = false;
      this.ownCar.add(f);
      return f;
    });
    this.ownCar.traverse((o) => o.layers.set(2));
    this.scene.add(this.ownCar);
    this.chaseFill = new THREE.PointLight(0xc4d4ff, 0, 12, 1.2);
    this.chaseFill.position.set(1.5, 3, 4.5);
    this.scene.add(this.chaseFill);
  }

  _headlights() {
    this.beams = [-0.62, 0.62].map((x) => {
      const l = new THREE.SpotLight(0xfff1d6, 0, 120, 0.42, 0.55, 0.9);
      l.position.set(x, 0.72, -2.3);
      l.target.position.set(x * 2, -0.2, -28);
      this.scene.add(l, l.target);
      return l;
    });
  }

  // ---- Ayarlar ve sefer ----
  applySettings(rebuild = false) {
    const st = this.settings;
    const scale = (TRIP_SCALES[st.trip] || TRIP_SCALES.hizli).scale;
    const start = START_POINTS.find((p) => p.id === st.start) || START_POINTS[0];
    const key = `${scale}|${start.id}`;
    if (rebuild || key !== this.tripKey) {
      this.tripKey = key;
      if (!this.road || this.road.scale !== scale) {
        this.world?.dispose();
        this.traffic?.dispose();
        this.road = new Road(scale);
        this.world = new World(this.yawGroup, this.road, { quality: coarse ? 0.65 : 1 });
        this.traffic = new Traffic(this.yawGroup, this.road, ...DENSITY[st.traffic]);
        this.trafficKey = st.traffic;
      }
      this.newTrip(start.km);
    }
    if (this.trafficKey !== st.traffic) {
      this.trafficKey = st.traffic;
      this.traffic.setDensity(...DENSITY[st.traffic]);
    }
    this.env.apply(st.time, st.weather);
    this.world.setNight(this.env.night, st.weather === 'yagmur');
    this.cockpit.setPaint(PAINTS[st.paint].color);
    this.cockpit.setUpholstery(st.upholstery);
    this.cockpit.setAmbient(AMBIENT_COLORS[st.ambient], this.env.night);
    document.body.classList.toggle('tilt', st.steering === 'tilt');
    this.assist = st.assist;
    this.voice = st.voice;
    this.headlights = this.env.night > 0.2 || st.weather !== 'acik' ? 1 : 0;
    this.wiper = st.weather === 'yagmur' ? 1 : 0;
    this.screenDirty = true;
    try {
      localStorage.setItem('surus-ayarlar', JSON.stringify(st));
    } catch { /* saklama yok */ }
  }

  newTrip(km) {
    const s = km === 0 ? 40 : this.road.kmToS(km);
    this.s = s;
    this.d = 0;
    this.psi = 0;
    this.car.reset();
    this.traffic.needsSeed = true;
    this.traffic.setDensity(...DENSITY[this.settings.traffic]);
    this.cockpit.setSelector('P');
    this.stats = { dist: 0, time: 0, max: 0, fuelUsed: 0, crashes: 0, fines: 0, best100: 0 };
    this.cruise = 0;
    this.highBeam = false;
    this.blinker = 0;
    this.hazard = false;
    this.windowOpen = false;
    this.valve = this.valve ?? false;
    this.finished = false;
    this.zeroTimer = null;
    this.crashCooldown = 0;
    this.radarPrev = null;
    this.lastS = s;
    this.announced = new Set();
    for (const p of PLACES) if (p.km <= km + 0.5) this.announced.add(`p${p.km}`);
  }

  // ---- Menü ----
  async drive() {
    await this.audio.init().catch((e) => console.warn(e));
    this.audio.resume();
    if (this.settings.steering === 'tilt') this.input.setTilt(true);
    else this.input.setTilt(false);
    const first = !this.started;
    this.running = true;
    this.started = true;
    document.body.classList.add('driving');
    $('menu').hidden = true;
    $('report').hidden = true;
    if (!this.car.engineOn) this.car.start();
    if (first || this.car.selector === 'P') {
      if (first) {
        this.toast(coarse
          ? 'Vites D’de. Sağdaki gaza bas, soldaki direksiyonu sürükle.'
          : 'Vites D’de. W gaz · S fren · A/D direksiyon · V varex · K kamera');
      }
      this.pendingDrive = true;
    }
  }

  openMenu() {
    this.running = false;
    this.audio.suspend();
    this.input.keys.clear();
    document.body.classList.remove('driving');
    $('menu').hidden = false;
    $('go').textContent = this.started ? 'DEVAM ET' : 'MOTORU ÇALIŞTIR';
    $('restart').hidden = !this.started;
  }

  toast(text, ms = 3600) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => el.classList.remove('show'), ms);
  }

  say(text) {
    this.toast(text, 4200);
    this.audio.chime();
    if (!this.voice || !window.speechSynthesis) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'tr-TR';
      u.rate = 1.02;
      u.volume = 0.9;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch { /* ses sentezi yok */ }
  }

  // ---- Eylemler (tuş, düğme, kabin ve ekran dokunuşları) ----
  action(a) {
    if (a === 'menu') {
      if (this.running) this.openMenu();
      else if (this.started) this.drive();
      return;
    }
    if (!this.running) return;
    const car = this.car;
    const [name, arg] = a.split(':');
    switch (name) {
      case 'gear':
        this.pendingDrive = false;
        if (!car.select(arg)) this.toast('Bu vites için önce durmalısın');
        break;
      case 'gearcycle': {
        const order = ['P', 'R', 'N', 'D', 'M'];
        for (let i = 1; i < order.length; i++) {
          if (car.select(order[(order.indexOf(car.selector) + i) % order.length])) break;
        }
        break;
      }
      case 'up': car.paddle(1); this.paddleAnim = 0.18; this.paddleDir = 1; break;
      case 'down': car.paddle(-1); this.paddleAnim = 0.18; this.paddleDir = -1; break;
      case 'engine':
        if (car.engineOn) car.stop();
        else car.start();
        break;
      case 'sport':
        car.sport = arg === undefined ? !car.sport : arg === '1';
        this.toast(car.sport ? 'SPORT modu' : 'COMFORT modu', 1500);
        this.audio.click();
        break;
      case 'valve':
        this.valve = !this.valve;
        this.toast(this.valve ? 'Varex klapesi AÇIK 🔥' : 'Varex klapesi kapalı', 1800);
        this.audio.click();
        if (this.valve && car.engineOn) this.audio.event('bang');
        break;
      case 'camera': this.camMode = (this.camMode + 1) % CAMERAS.length; break;
      case 'lights':
        if (this.highBeam) { this.highBeam = false; this.headlights = 0; }
        else if (this.headlights) this.highBeam = true;
        else this.headlights = 1;
        this.audio.click();
        break;
      case 'highbeam':
        this.highBeam = !this.highBeam;
        if (this.highBeam) this.headlights = 1;
        this.audio.click();
        break;
      case 'wiper': this.wiper = (this.wiper + 1) % 3; this.audio.click(); break;
      case 'window': this.windowOpen = !this.windowOpen; this.toast(this.windowOpen ? 'Cam açık' : 'Cam kapalı', 1200); break;
      case 'left': this.blinker = this.blinker === -1 ? 0 : -1; this.hazard = false; this.signalArmed = false; break;
      case 'right': this.blinker = this.blinker === 1 ? 0 : 1; this.hazard = false; this.signalArmed = false; break;
      case 'hazard': this.hazard = !this.hazard; this.blinker = 0; break;
      case 'assist': this.assist = this.settings.assist = !this.assist; this.toast(this.assist ? 'Şerit asistanı açık' : 'Şerit asistanı kapalı', 1500); break;
      case 'voice': this.voice = this.settings.voice = !this.voice; break;
      case 'cruise':
        if (this.cruise) this.cruise = 0;
        else if (car.v * 3.6 >= 30 && (car.selector === 'D' || car.selector === 'M')) {
          this.cruise = Math.round(car.v * 3.6);
          this.toast(`Adaptif hız sabitleyici: ${this.cruise} km/s`, 1800);
        } else this.toast('Hız sabitleyici 30 km/s üzerinde açılır', 1800);
        break;
      case 'cruise+': if (this.cruise) this.cruise = Math.min(200, this.cruise + 5); break;
      case 'cruise-': if (this.cruise) this.cruise = Math.max(30, this.cruise - 5); break;
      case 'radio':
        this.audio.setStation(this.audio.station + 1);
        this.toast(`Radyo: ${STATIONS[this.audio.station]}`, 1500);
        break;
      case 'station': this.audio.setStation(Number(arg)); break;
      case 'vol': this.audio.setRadioVolume(this.audio.radioVol + 0.2 * Number(arg)); break;
      case 'tab': this.screens.tab = arg; this.audio.click(); break;
      case 'ambient':
        this.settings.ambient = Number(arg);
        this.cockpit.setAmbient(AMBIENT_COLORS[this.settings.ambient], this.env.night);
        break;
      default: break;
    }
    this.screenDirty = true;
  }

  tap(x, y) {
    if (!this.running || this.camMode !== 0) return;
    const ndc = new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.cockpit.group, true);
    for (const h of hits) {
      if (h.object === this.cockpit.rainMesh || h.object === this.cockpit.hudMesh) continue;
      const act = h.object.userData.action;
      if (!act) break;
      if (act === 'screen') {
        const a = this.screens.hit(h.uv.x, h.uv.y);
        if (a) this.action(a);
      } else if (act === 'horn') {
        this.hornPulse = 0.45;
      } else {
        this.action(act);
      }
      break;
    }
  }

  // ---- Simülasyon ----
  simulate(dt) {
    const car = this.car;
    const input = this.input;
    const road = this.road;
    const sm = road.sample(this.s, this.smp);
    const kmh = car.v * 3.6;

    let throttle = input.throttle;
    let brake = input.brake;
    // adaptif hız sabitleyici
    if (this.cruise) {
      if (brake > 0.05 || input.handbrake || (car.selector !== 'D' && car.selector !== 'M')) {
        this.cruise = 0;
        this.toast('Hız sabitleyici devre dışı', 1200);
      } else {
        let target = this.cruise / 3.6;
        const lead = this.traffic.leadFor(this.s, this.d);
        if (lead) {
          const want = 8 + car.v * 1.5;
          if (lead.gap < want * 2.2) target = Math.min(target, lead.v + (lead.gap - want) * 0.22);
        }
        const err = target - car.v;
        this.cruiseI = Math.max(0, Math.min(0.7, (this.cruiseI || 0) + err * dt * 0.06));
        throttle = Math.max(throttle, Math.max(0, Math.min(0.85, err * 0.22 + this.cruiseI * (err > -1 ? 1 : 0))));
        if (err < -2 && input.throttle < 0.05) brake = Math.min(0.7, (-err - 2) * 0.09);
        this.autoBrake = brake;
      }
    } else {
      this.cruiseI = 0;
      this.autoBrake = 0;
    }

    // direksiyon + şerit asistanı
    let steer = input.steer;
    this.assistActive = false;
    if (this.assist && !input.userSteering && car.v > 6 && Math.abs(this.psi) < 0.25 && !this.blinker) {
      const lane = LANES.reduce((a, b) => (Math.abs(b - this.d) < Math.abs(a - this.d) ? b : a));
      const curve = sm.k - 0.0042 * (this.d - lane) - 0.095 * this.psi;
      const maxAngle = Math.min(0.56, Math.atan((CAR.wheelbase * 6.5) / (car.v * car.v)) + 0.004);
      steer = Math.max(-1, Math.min(1, Math.atan(CAR.wheelbase * curve) / maxAngle));
      this.assistActive = true;
    }

    const offRoad = this.d > 5.7 || this.d < -5.7;
    car.update(dt, { throttle, brake, steer, handbrake: input.handbrake }, {
      grip: this.env.grip, grade: sm.grade, fuelScale: road.scale,
    });

    // yol koordinatlarında ilerleme
    const ds = (car.v * Math.cos(this.psi)) / Math.max(0.5, 1 - this.d * sm.k);
    this.s = Math.max(12, Math.min(road.length + 900, this.s + ds * dt));
    this.d += car.v * Math.sin(this.psi) * dt;
    this.psi += (car.yawRate - sm.k * ds) * dt;
    if (this.psi > Math.PI) this.psi -= Math.PI * 2;
    if (this.psi < -Math.PI) this.psi += Math.PI * 2;

    // bariyer ve korkuluk
    const half = CAR.width / 2 + 0.03;
    this.scraping = false;
    const left = ROAD_LEFT + half;
    const right = ROAD_RIGHT - half;
    if (this.d < left || this.d > right) {
      const side = this.d < left ? 1 : -1;
      this.d = this.d < left ? left : right;
      const into = Math.abs(car.v * Math.sin(this.psi));
      if (into > 2.5) this.crash(into * 1.6, side, true);
      this.scraping = Math.abs(car.v) > 2;
      car.v *= 1 - Math.min(0.5, dt * 0.25 + into * 0.012);
      this.psi = side * Math.max(0, side * this.psi) * 0.5 + side * 0.004;
    }
    this.onRumble = offRoad || Math.abs(Math.abs(this.d) - 5.625) < 0.25;

    // istatistik
    const step = Math.abs(car.v) * dt;
    this.stats.dist += step;
    if (car.engineOn) this.stats.time += dt;
    this.stats.max = Math.max(this.stats.max, Math.abs(kmh));
    this.stats.fuelUsed += (car.fuelRate / 3600) * dt;

    // 0-100 kronometresi
    if (Math.abs(car.v) < 0.3) this.zeroTimer = 0;
    else if (this.zeroTimer !== null) {
      this.zeroTimer += dt;
      if (car.v * 3.6 >= 100) {
        const t = this.zeroTimer;
        this.zeroTimer = null;
        if (t < 20) {
          if (!this.stats.best100 || t < this.stats.best100) this.stats.best100 = t;
          this.toast(`0-100 km/s: ${t.toFixed(1)} sn`);
        }
      }
    }
    this._events(dt);
  }

  crash(impact, side, barrier = false) {
    this.shake = Math.min(1, this.shake + impact * 0.04);
    this.input.rumble(Math.min(1, impact / 15), 250);
    if (this.crashCooldown > 0) return;
    this.crashCooldown = 1.2;
    this.audio.crash(impact);
    if (impact > 3) {
      this.stats.crashes++;
      this.toast(barrier ? 'Bariyere çarptın!' : 'Temas! Dikkatli ol.', 2000);
    }
  }

  _events(dt) {
    const road = this.road;
    const s = this.s;
    const km = road.sToKm(s);
    const once = (id, fn) => {
      if (this.announced.has(id)) return;
      this.announced.add(id);
      fn();
    };
    this.crashCooldown -= dt;

    for (const st of road.structures) {
      if (s > st.s0 - 320 && s < st.s0) {
        once(`st${st.km}`, () => this.say(st.type === 'tunnel'
          ? `${st.name.toLocaleLowerCase('tr')} yaklaşıyor. Camı açıp varexi dinlemeye ne dersin?`
          : 'Osmangazi Köprüsü’ne yaklaşıyorsunuz.'));
      }
    }
    for (const p of PLACES) {
      if (p.km > 0 && p.km < TOTAL_KM && km >= p.km) once(`p${p.km}`, () => this.say(`${p.name} geçiliyor. İstanbul’a ${Math.round(TOTAL_KM - p.km)} kilometre.`));
    }
    for (const a of SERVICE_AREAS) {
      const sa = road.kmToS(a);
      if (s > sa - 450 && s < sa - 200 && this.car.fuel < 20) once(`sa${a}`, () => this.say('Yakıt azalıyor. Sağdaki dinlenme tesisinde durabilirsiniz.'));
      if (Math.abs(s - sa) < 140 && this.d > 5.5 && Math.abs(this.car.v) < 0.5 && this.car.fuel < CAR.tank - 0.5) {
        this.car.fuel = Math.min(CAR.tank, this.car.fuel + dt * 7);
        this.toast(`Yakıt alınıyor… ${this.car.fuel.toFixed(0)} / ${CAR.tank} L`, 600);
      }
    }
    if (this.car.fuel < 8) once('lowfuel', () => this.say('Depoda az yakıt kaldı.'));

    // ortalama hız denetimi
    for (let i = 0; i < this.world.radars.length; i++) {
      const r = this.world.radars[i];
      if (this.lastS < r && s >= r) {
        if (this.radarPrev) {
          const avg = ((r - this.radarPrev.s) / Math.max(1, this.stats.time - this.radarPrev.t)) * 3.6;
          if (avg > 151 && avg < 400) {
            this.stats.fines++;
            this.say(`Ortalama hız ihlali: ${Math.round(avg)} kilometre. Ceza yazıldı.`);
          }
        }
        this.radarPrev = { s: r, t: this.stats.time };
      }
    }
    this.lastS = s;

    if (!this.finished && km >= 413.4) {
      this.finished = true;
      this.say('İstanbul’a hoş geldiniz. İyi yolculuktu!');
      setTimeout(() => this.showReport(), 2600);
    }
  }

  score() {
    return Math.max(0, Math.min(100, 100 - this.stats.crashes * 9 - this.stats.fines * 12));
  }

  avgCons() {
    const realKm = (this.stats.dist / 1000);
    return realKm > 0.3 ? (this.stats.fuelUsed / realKm) * 100 : 0;
  }

  showReport() {
    const st = this.stats;
    this.running = false;
    this.audio.suspend();
    document.body.classList.remove('driving');
    const min = Math.floor(st.time / 60);
    const rows = [
      ['Gidilen', `${(st.dist / 1000).toFixed(1)} km`],
      ['Süre', `${min} dk ${Math.round(st.time % 60)} sn`],
      ['Ortalama hız', `${Math.round((st.dist / Math.max(1, st.time)) * 3.6)} km/s`],
      ['En yüksek hız', `${Math.round(st.max)} km/s`],
      ['Ortalama tüketim', this.avgCons() ? `${this.avgCons().toFixed(1)} L/100` : '—'],
      ['Hız cezası', st.fines],
      ['Temas', st.crashes],
      ['Sürüş puanı', `${this.score()} / 100`],
    ];
    $('report-rows').replaceChildren(...rows.map(([k, v]) => {
      const d = document.createElement('div');
      const a = document.createElement('span');
      const b = document.createElement('b');
      a.textContent = k;
      b.textContent = String(v);
      d.append(a, b);
      return d;
    }));
    $('report').hidden = false;
  }

  nextInfo() {
    const km = this.road.sToKm(this.s);
    let best = PLACES.find((p) => p.km > km + 0.3) || PLACES[PLACES.length - 1];
    let name = best.name;
    let dist = best.km - km;
    for (const st of this.road.structures) {
      if (st.km > km && st.km - km < dist) {
        dist = st.km - km;
        name = st.type === 'bridge' ? 'Osmangazi Köp.' : 'Tünel';
      }
    }
    dist = Math.max(0, dist);
    return { nextName: name, nextDist: dist < 1 ? `${Math.round(dist * 1000)} m` : `${Math.round(dist)} km` };
  }

  screenState() {
    const car = this.car;
    const st = this.stats;
    const km = this.road.sToKm(this.s);
    const now = new Date();
    const blink = Math.floor(performance.now() / 380) % 2 === 0;
    const cons = this.avgCons() || 7.2;
    const clock = this.settings.time === 'gece' ? '23:' : this.settings.time === 'aksam' ? '19:' : '11:';
    return {
      selector: car.selector, gear: car.gear, sport: car.sport, rpm: car.rpm, kmh: Math.abs(car.v * 3.6),
      limit: this.road.speedLimitAt(this.s), ...this.nextInfo(), cruise: this.cruise, assist: this.assist,
      blinkL: blink && (this.blinker < 0 || this.hazard), blinkR: blink && (this.blinker > 0 || this.hazard),
      handbrake: this.input.handbrake || car.selector === 'P', headlights: this.headlights, highBeam: this.highBeam,
      fuel: car.fuel, abs: car.abs, tcs: car.tcs, clock: clock + String(now.getMinutes()).padStart(2, '0'),
      temp: this.settings.weather === 'acik' ? (this.settings.time === 'gece' ? 17 : 27) : 14,
      tripKm: st.dist / 1000, range: (car.fuel / cons) * 100, km, valve: this.valve,
      wiper: this.wiper, windowOpen: this.windowOpen, hazard: this.hazard, ambient: this.settings.ambient,
      cameraName: CAMERAS[this.camMode], voice: this.voice, station: this.audio.station, stations: STATIONS,
      track: this.audio.track, avgKmh: (st.dist / Math.max(1, st.time)) * 3.6, maxKmh: st.max, avgCons: this.avgCons(),
      best100: st.best100, fines: st.fines, crashes: st.crashes, score: this.score(),
    };
  }

  // ---- Görüntü ----
  updateView(dt) {
    const car = this.car;
    const road = this.road;
    const sm = road.sample(this.s, this.smp);
    const pos = road.point(this.s, this.d, 0, this._p);
    const heading = sm.th + this.psi;
    this.yawGroup.rotation.y = heading;
    this.pitchGroup.rotation.x = -Math.atan(sm.grade) * Math.cos(this.psi);
    this.world.update(this.s, pos, this.running ? dt : 0);

    const tunnelSt = road.structureAt(this.s);
    this.inTunnel = tunnelSt?.type === 'tunnel';
    this.env.update(dt, { tunnel: this.inTunnel ? 1 : 0, speed: Math.abs(car.v) });

    const now = performance.now() / 1000;
    const blinkOn = Math.floor(now / 0.38) % 2 === 0;
    if (this.running) {
      this.traffic.update(dt, { s: this.s, d: this.d, v: car.v }, pos, heading, this.env.night, {
        crash: (impact, side, kind, overlap, other) => {
          if (kind === 'side') {
            this.d += side * Math.min(0.2, overlap);
            this.psi += side * 0.01;
          } else if (kind === 'front') {
            this.s -= overlap;
            car.v = Math.min(car.v, other.v * 0.9);
          } else {
            other.s -= overlap;
            other.v = Math.min(other.v, Math.max(0, car.v));
          }
          this.crash(impact, side);
        },
        pass: (rel, side, heavy) => this.audio.whoosh(rel, side, heavy),
        horn: (type) => this.audio.otherHorn(type === 'truck' || type === 'bus'),
        flash: () => this.toast('Arkadaki araç selektör yapıyor: sağ şeride geç', 2500),
      });
    }

    // gece, tünel ve farlar
    const dark = Math.max(this.env.night, this.inTunnel ? 0.5 : 0);
    for (const b of this.beams) {
      b.intensity = this.headlights ? (this.highBeam ? 190 : 100) * (0.2 + dark) : 0;
      b.distance = this.highBeam ? 230 : 110;
      b.target.position.y = this.highBeam ? 0.45 : -0.2;
    }
    // tünel lambalarının kabinden akıp geçmesi
    this.cockpit.passLight.intensity = this.inTunnel ? Math.pow(Math.max(0, Math.cos((this.s / 9) * Math.PI * 2)), 6) * 1.6 : 0;
    this.cockpit.passLight.position.z = this.inTunnel ? ((this.s / 9) % 1) * 1.6 - 0.9 : -0.2;

    // kamera
    const cam = this.camera;
    const look = this.input.look;
    const k = Math.min(1, dt * 5);
    this.head.x += (-car.latAccel * 0.0042 - this.head.x) * k;
    this.head.z += (Math.max(-9, Math.min(9, car.accel)) * 0.0048 - this.head.z) * k;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const speed = Math.abs(car.v);
    const vib = (car.engineOn ? 0.00035 + (this.valve ? 0.0004 : 0) : 0) + (this.running ? speed * 0.000012 : 0)
      + (this.onRumble && speed > 3 ? 0.005 : 0) + this.shake * 0.04;
    const jx = (Math.random() - 0.5) * vib;
    const jy = (Math.random() - 0.5) * vib;
    const mode = this.camMode;
    document.body.classList.toggle('cockpit-view', mode === 0);
    this.ownCar.visible = mode === 2;
    this.chaseFill.intensity = mode === 2 ? this.env.night * 9 : 0;
    cam.layers.set(0);
    if (mode === 0) {
      cam.layers.enable(1);
      // yana bakarken baş da hafifçe uzanır
      cam.position.set(EYE.x + this.head.x + jx - Math.sin(look.yaw) * 0.07, EYE.y + jy, EYE.z + this.head.z);
      cam.rotation.set(-0.15 + look.pitch, look.yaw, -car.latAccel * 0.0016);
    } else if (mode === 1) {
      cam.position.set(jx, 1.32 + jy, -0.9);
      cam.rotation.set(-0.045 + look.pitch, look.yaw, 0);
    } else {
      cam.layers.enable(2);
      const a = look.yaw - car.yawRate * 0.18;
      cam.position.set(Math.sin(a) * 7.2, 2.35 - look.pitch * 3, Math.cos(a) * 7.2);
      cam.rotation.set(-0.19 + look.pitch * 0.3, a, 0);
    }
    setBrakeLight(this.ownCar, this.input.brake > 0.05 || this.autoBrake > 0.05, this.env.night > 0.3);
    this.ownCar.userData.left.visible = blinkOn && (this.blinker < 0 || this.hazard);
    this.ownCar.userData.right.visible = blinkOn && (this.blinker > 0 || this.hazard);

    this.flameTime = Math.max(0, (this.flameTime || 0) - dt);
    for (const f of this.flames) {
      f.visible = this.flameTime > 0 && Math.random() < 0.35;
      f.scale.set(1, 1, 0.5 + Math.random());
    }

    this.paddleAnim = Math.max(0, (this.paddleAnim || 0) - dt);
    const wheelAngle = Math.max(-2.6, Math.min(2.6, this.assistActive || this.cruise ? car.steerAngle * 13 : car.steerAngle * 13 + this.input.steer * 0.25));
    this.cockpit.update(dt, {
      wheelAngle, throttle: car.effThrottle, brake: Math.max(this.input.brake, this.autoBrake || 0),
      paddle: this.paddleAnim > 0 ? this.paddleDir : 0,
    });
    this.cockpit.swished = false;
    this.cockpit.updateRain(dt, this.running && this.settings.weather === 'yagmur' && !this.inTunnel, this.wiper, speed);
    if (this.cockpit.swished) this.audio.wiper();
  }

  updateSignals() {
    if (this.blinker) {
      // direksiyon döndürülüp toplanınca sinyal kapanır
      if (this.blinker * this.input.steer > 0.18) this.signalArmed = true;
      else if (this.signalArmed && Math.abs(this.input.steer) < 0.03) {
        this.blinker = 0;
        this.signalArmed = false;
      }
    }
    if (this.blinker || this.hazard) {
      const phase = Math.floor(performance.now() / 380) % 2;
      if (phase !== this.lastPhase) this.audio.tick(phase === 0);
      this.lastPhase = phase;
    }
  }

  renderMirrors() {
    if (this.camMode !== 0) return;
    const r = this.renderer;
    const yawed = Math.abs(this.input.look.yaw) > 0.1;
    const list = this.cockpit.mirrors;
    const every = coarse ? 2 : 1;
    if (this.frame % every) return;
    const m = list[(this.frame / every) % list.length | 0];
    if (m.name === 'right' && !yawed && this.camera.aspect < 2) return;
    r.setRenderTarget(m.rt);
    r.render(this.scene, m.cam);
    r.setRenderTarget(null);
  }

  loop() {
    const t = performance.now();
    const raw = Math.min(0.5, (t - this.lastTime) / 1000);
    this.lastTime = t;
    const dt = Math.min(raw, 1 / 20);
    this.frame++;
    this.input.update(dt);

    if (this.running) {
      if (this.pendingDrive && this.car.engineOn) {
        this.pendingDrive = false;
        this.car.select('D');
      }
      const steps = Math.max(1, Math.ceil(dt / (1 / 90)));
      for (let i = 0; i < steps; i++) this.simulate(dt / steps);
      this.updateSignals();
      for (const e of this.car.takeEvents()) {
        if (e === 'upshift' || e === 'downshift' || e === 'limiter') this.audio.event(e);
        if (e === 'selector') {
          this.cockpit.setSelector(this.car.selector);
          this.audio.click();
        }
        if (e === 'deny') this.toast('Devir çok yüksek, vites küçültülemez', 1200);
      }
      // gaz kesme anı: patlama ve turbo boşaltma
      if (this.prevThrottle > 0.45 && this.car.effThrottle < 0.15) {
        this.audio.event('lift');
        if (this.valve && this.car.rpm > 2600) this.flameTime = 0.9;
      }
      this.prevThrottle = this.car.effThrottle;

      this.hornPulse = Math.max(0, (this.hornPulse || 0) - dt);
      this.audio.setHorn(this.input.horn || this.hornPulse > 0);
      this.audio.update({
        rpm: this.car.rpm, load: this.car.effThrottle, boost: this.car.boost, valve: this.valve,
        running: this.car.engineOn, cranking: this.car.cranking > 0, speed: Math.abs(this.car.v),
        tunnel: this.inTunnel, windowOpen: this.windowOpen, outside: this.camMode === 2,
        rain: this.settings.weather === 'yagmur', scrape: this.scraping, rumble: this.onRumble,
      });
      if (this.onRumble && Math.abs(this.car.v) > 8 && this.frame % 12 === 0) this.input.rumble(0.25, 90);
    }

    this.updateView(dt);

    if (this.screenDirty || this.frame % 6 === 0) {
      const st = this.screenState();
      this.screens.drawPano(st);
      this.screens.drawHud(st);
      if (this.screenDirty || this.frame % 18 === 0) this.screens.drawCenter(st);
      this.screenDirty = false;
      $('hud-speed').textContent = Math.round(st.kmh);
      $('hud-gear').textContent = st.selector === 'D' || st.selector === 'M' ? st.selector + st.gear : st.selector;
      $('hud-next').textContent = `${st.nextName} · ${st.nextDist}`;
    }

    this.renderMirrors();
    this.renderer.render(this.scene, this.camera);
    this._adaptQuality(raw);
  }

  // Cihaz yavaşsa çözünürlüğü düşür
  _adaptQuality(raw) {
    if (!this.running) return;
    this.fpsTime += raw;
    this.fpsFrames++;
    if (this.fpsTime < 4) return;
    const fps = this.fpsFrames / this.fpsTime;
    this.fpsTime = 0;
    this.fpsFrames = 0;
    if (fps < 36 && this.pixelRatio > 0.8) {
      this.pixelRatio = Math.max(0.8, this.pixelRatio - 0.25);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.resize();
    }
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // dikey ekranda yatay görüş çok daralmasın
    this.camera.fov = aspect >= 1.6 ? 60 : aspect >= 1 ? 66 : 84;
    this.camera.updateProjectionMatrix();
  }
}

// ---- Menü bağlantıları ----
function fill(id, entries, value) {
  const el = $(id);
  el.replaceChildren(...entries.map(([v, label]) => new Option(label, v)));
  el.value = value;
}

function setupMenu(game) {
  const st = game.settings;
  fill('opt-start', START_POINTS.map((p) => [p.id, p.label]), st.start);
  fill('opt-trip', Object.entries(TRIP_SCALES).map(([k, v]) => [k, v.label]), st.trip);
  fill('opt-time', Object.entries(TIMES).map(([k, v]) => [k, v.label]), st.time);
  fill('opt-weather', Object.entries(WEATHERS).map(([k, v]) => [k, v.label]), st.weather);
  fill('opt-paint', Object.entries(PAINTS).map(([k, v]) => [k, v.label]), st.paint);
  fill('opt-upholstery', Object.entries(UPHOLSTERY).map(([k, v]) => [k, v.label]), st.upholstery);
  fill('opt-traffic', [['yok', 'Boş yol'], ['az', 'Az'], ['normal', 'Normal'], ['yogun', 'Yoğun']], st.traffic);
  fill('opt-steering', [['wheel', 'Ekranda direksiyon'], ['tilt', 'Telefonu eğerek']], st.steering);
  for (const key of ['start', 'trip', 'time', 'weather', 'paint', 'upholstery', 'traffic', 'steering']) {
    $(`opt-${key}`).addEventListener('change', (e) => {
      st[key] = e.target.value;
      game.applySettings();
    });
  }
  $('go').addEventListener('click', () => game.drive());
  $('restart').addEventListener('click', () => {
    game.started = false;
    game.applySettings(true);
    game.drive();
  });
  $('report-again').addEventListener('click', () => {
    $('report').hidden = true;
    st.start = 'izmir';
    $('opt-start').value = 'izmir';
    game.started = false;
    game.applySettings(true);
    game.openMenu();
  });
  $('fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      await screen.orientation?.lock?.('landscape');
    } catch {
      game.toast('Bu cihazda tam ekran açılamıyor');
    }
  });
  game.openMenu();
}

try {
  const game = new Game();
  setupMenu(game);
  // sayfa yeni sürüme geçerse yolculuk kaldığı kilometreden devam etsin
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => (game.started ? { km: game.road.sToKm(game.s) } : {}));
  const resume = (data) => {
    if (data?.km > 1 && !game.started) {
      game.newTrip(Math.min(data.km, TOTAL_KM - 2));
    }
  };
  if (hot?.ready) hot.ready(resume);
  else resume(hot?.data);
  window.game = game;
  document.body.classList.add('ready');
} catch (err) {
  console.error(err);
  $('error').hidden = false;
  $('error').textContent = `Oyun başlatılamadı: ${err.message}. WebGL destekleyen güncel bir tarayıcı gerekli.`;
}
