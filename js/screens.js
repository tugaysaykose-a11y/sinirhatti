// Kabindeki ekranlar: ön cam dibi bilgi şeridi, orta dokunmatik ekran, head-up.
// Arayüz tasarımı bu oyuna özgüdür.
import { canvasTexture } from './textures.js';
import { TOTAL_KM, AMBIENT_COLORS } from './config.js';

// Haritadaki yaklaşık konumlar: [km, boylam, enlem]
const MAP = [
  [0, 27.14, 38.45], [23, 27.42, 38.43], [50, 27.7, 38.5], [75, 27.58, 38.74], [100, 27.84, 38.92],
  [180, 27.82, 39.66], [232, 28.16, 39.91], [262, 28.36, 40.2], [285, 28.65, 40.2], [312, 29.0, 40.24],
  [335, 29.16, 40.42], [368, 29.3, 40.49], [390, 29.5, 40.69], [397, 29.51, 40.75], [405, 29.43, 40.8], [414, 29.24, 40.94],
];
const CITY_LABELS = [[0, 'İzmir'], [100, 'Akhisar'], [180, 'Balıkesir'], [312, 'Bursa'], [414, 'İstanbul']];

function geoAt(km) {
  for (let i = 1; i < MAP.length; i++) {
    if (km <= MAP[i][0]) {
      const a = MAP[i - 1];
      const b = MAP[i];
      const t = (km - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  }
  return [MAP[MAP.length - 1][1], MAP[MAP.length - 1][2]];
}

const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const F = 'Arial, "Helvetica Neue", sans-serif';

export class Screens {
  constructor() {
    this.pano = canvasTexture(2048, 96, () => {});
    this.center = canvasTexture(1024, 600, () => {});
    this.hud = canvasTexture(512, 128, () => {});
    this.tab = 'harita';
    this.buttons = [];
  }

  drawPano(s) {
    const g = this.pano.userData.ctx;
    const W = 2048;
    const gr = g.createLinearGradient(0, 0, 0, 96);
    gr.addColorStop(0, '#05070b');
    gr.addColorStop(1, '#0c111a');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, 96);
    g.textBaseline = 'alphabetic';
    const txt = (t, x, y, size, color = '#eef3fa', align = 'left', weight = 400) => {
      g.fillStyle = color;
      g.font = `${weight} ${size}px ${F}`;
      g.textAlign = align;
      g.fillText(t, x, y);
    };
    // vites
    const gearText = s.selector === 'D' ? `D${s.gear}` : s.selector === 'M' ? `M${s.gear}` : s.selector;
    txt(gearText, 230, 66, 50, s.sport ? '#ff5560' : '#7fc3ff', 'center', 700);
    txt(s.sport ? 'SPORT' : 'COMFORT', 230, 88, 18, '#8a95a5', 'center');
    // devir çubuğu
    for (let i = 0; i < 28; i++) {
      const on = s.rpm / 7000 > i / 28;
      g.fillStyle = on ? (i >= 25 ? '#ff3b3b' : i >= 21 ? '#ffb020' : '#4ea8ff') : '#1b2432';
      g.fillRect(292 + i * 7, 74 - i * 1.5, 5, 10 + i * 1.5);
    }
    txt(`${(s.rpm / 1000).toFixed(1)} ×1000`, 292, 28, 18, '#8a95a5');
    // hız
    txt(String(Math.round(s.kmh)), 600, 72, 72, '#ffffff', 'center', 700);
    txt('km/s', 600, 91, 17, '#8a95a5', 'center');
    // hız sınırı
    g.beginPath();
    g.arc(722, 48, 32, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = '#d0141c';
    g.stroke();
    txt(String(s.limit), 722, 58, 28, s.kmh > s.limit + 5 ? '#d0141c' : '#111', 'center', 700);
    // yönlendirme
    txt('↑', 800, 68, 52, '#4ea8ff');
    txt(s.nextName, 848, 44, 28, '#eef3fa', 'left', 700);
    txt(s.nextDist, 848, 76, 24, '#8a95a5');
    // hız sabitleyici
    if (s.cruise) txt(`◉ ACC ${s.cruise}`, 1130, 46, 26, '#39e58c', 'left', 700);
    else txt('◌ ACC', 1130, 46, 26, '#55606e');
    txt(s.assist ? '⛙ Şerit asistanı' : '⛙ kapalı', 1130, 76, 20, s.assist ? '#39e58c' : '#55606e');
    // uyarılar
    let x = 1370;
    const lamp = (t, color, on) => {
      if (!on) return;
      txt(t, x, 62, 36, color, 'center', 700);
      x += 52;
    };
    lamp('◀', '#39e58c', s.blinkL);
    lamp('▶', '#39e58c', s.blinkR);
    lamp('(P)', '#ff4040', s.handbrake);
    lamp('≡D', '#39e58c', s.headlights > 0);
    lamp('≡D', '#4ea8ff', s.highBeam);
    lamp('⛽', '#ffb020', s.fuel < 8);
    lamp('⚠', '#ffb020', s.abs || s.tcs);
    txt(s.clock, 1760, 46, 30, '#eef3fa', 'right');
    txt(`${s.temp}°C`, 1760, 78, 22, '#8a95a5', 'right');
    txt(`${s.tripKm.toFixed(1)} km`, 1990, 46, 28, '#eef3fa', 'right');
    txt(`menzil ${Math.round(s.range)} km`, 1990, 78, 22, '#8a95a5', 'right');
    this.pano.needsUpdate = true;
  }

  drawHud(s) {
    const g = this.hud.userData.ctx;
    g.clearRect(0, 0, 512, 128);
    g.fillStyle = '#d9f2ff';
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `700 70px ${F}`;
    g.fillText(String(Math.round(s.kmh)), 256, 80);
    g.font = `20px ${F}`;
    g.fillText('km/s', 256, 108);
    g.beginPath();
    g.arc(110, 60, 36, 0, Math.PI * 2);
    g.lineWidth = 8;
    g.strokeStyle = '#ff4650';
    g.stroke();
    g.font = `700 30px ${F}`;
    g.fillText(String(s.limit), 110, 71);
    g.font = `700 28px ${F}`;
    g.fillStyle = '#7fc3ff';
    g.fillText('↑', 390, 60);
    g.font = `20px ${F}`;
    g.fillText(s.nextDist, 400, 92);
    this.hud.needsUpdate = true;
  }

  drawCenter(s) {
    const g = this.center.userData.ctx;
    this.buttons = [];
    g.fillStyle = '#0a0f18';
    g.fillRect(0, 0, 1024, 600);
    g.textBaseline = 'middle';
    const txt = (t, x, y, size, color = '#eef3fa', align = 'left', weight = 400) => {
      g.fillStyle = color;
      g.font = `${weight} ${size}px ${F}`;
      g.textAlign = align;
      g.fillText(t, x, y);
    };
    const button = (x, y, w, h, label, action, { on = false, color = '#2f7fe0', size = 26 } = {}) => {
      g.fillStyle = on ? color : '#182232';
      g.beginPath();
      g.roundRect(x, y, w, h, 14);
      g.fill();
      txt(label, x + w / 2, y + h / 2 + 1, size, '#fff', 'center', on ? 700 : 400);
      this.buttons.push({ x, y, w, h, action });
    };
    const tabs = [['harita', 'Harita'], ['medya', 'Medya'], ['arac', 'Araç'], ['yol', 'Yolculuk']];
    tabs.forEach(([id, label], i) => button(16 + i * 176, 12, 164, 58, label, `tab:${id}`, { on: this.tab === id }));
    txt(s.clock, 1000, 42, 30, '#aab6c8', 'right');

    if (this.tab === 'harita') this._map(g, s, txt, button);
    else if (this.tab === 'medya') {
      txt('RADYO', 40, 118, 24, '#8a95a5');
      s.stations.forEach((st, i) => button(40, 140 + i * 82, 420, 70, st, `station:${i}`, { on: s.station === i, size: 30 }));
      txt(s.track || 'Radyo kapalı', 510, 220, 34, '#eef3fa', 'left', 700);
      for (let i = 0; i < 24; i++) {
        const h = s.station ? 20 + Math.abs(Math.sin(performance.now() / 180 + i * 1.7)) * (60 + (i % 5) * 18) : 6;
        g.fillStyle = '#2f7fe0';
        g.fillRect(510 + i * 20, 400 - h, 13, h);
      }
      button(510, 440, 220, 70, 'Ses −', 'vol:-1');
      button(750, 440, 220, 70, 'Ses +', 'vol:1');
    } else if (this.tab === 'arac') {
      txt('SÜRÜŞ', 40, 110, 22, '#8a95a5');
      button(40, 130, 220, 66, 'Comfort', 'sport:0', { on: !s.sport });
      button(276, 130, 220, 66, 'Sport', 'sport:1', { on: s.sport, color: '#c8202a' });
      button(528, 130, 220, 66, s.valve ? 'Varex: AÇIK' : 'Varex: kapalı', 'valve', { on: s.valve, color: '#e06a12' });
      button(764, 130, 220, 66, 'Şerit asistanı', 'assist', { on: s.assist });
      txt('AYDINLATMA ve CAM', 40, 232, 22, '#8a95a5');
      button(40, 252, 220, 66, ['Far: kapalı', 'Far: açık', 'Uzun far'][s.highBeam ? 2 : s.headlights], 'lights', { on: s.headlights > 0 });
      button(276, 252, 220, 66, ['Silecek: kapalı', 'Silecek: 1', 'Silecek: 2'][s.wiper], 'wiper', { on: s.wiper > 0 });
      button(528, 252, 220, 66, s.windowOpen ? 'Cam: açık' : 'Cam: kapalı', 'window', { on: s.windowOpen });
      button(764, 252, 220, 66, 'Dörtlü', 'hazard', { on: s.hazard, color: '#c8202a' });
      txt('AMBİYANS RENGİ', 40, 354, 22, '#8a95a5');
      AMBIENT_COLORS.forEach((c, i) => {
        g.fillStyle = hex(c);
        g.beginPath();
        g.arc(80 + i * 90, 414, 30, 0, Math.PI * 2);
        g.fill();
        if (s.ambient === i) {
          g.lineWidth = 5;
          g.strokeStyle = '#fff';
          g.stroke();
        }
        this.buttons.push({ x: 45 + i * 90, y: 379, w: 70, h: 70, action: `ambient:${i}` });
      });
      button(40, 480, 300, 70, `Kamera: ${s.cameraName}`, 'camera');
      button(356, 480, 300, 70, 'Menü', 'menu');
    } else {
      const row = (label, value, i) => {
        txt(label, 60, 130 + i * 62, 30, '#8a95a5');
        txt(value, 640, 130 + i * 62, 34, '#fff', 'right', 700);
      };
      row('Gidilen mesafe', `${s.tripKm.toFixed(1)} km`, 0);
      row('Ortalama hız', `${Math.round(s.avgKmh)} km/s`, 1);
      row('En yüksek hız', `${Math.round(s.maxKmh)} km/s`, 2);
      row('Ortalama tüketim', s.avgCons > 0 ? `${s.avgCons.toFixed(1)} L/100` : '—', 3);
      row('Depo', `${s.fuel.toFixed(0)} L`, 4);
      row('En iyi 0-100', s.best100 ? `${s.best100.toFixed(1)} sn` : '—', 5);
      row('Hız cezası / temas', `${s.fines} / ${s.crashes}`, 6);
      txt('SÜRÜŞ PUANI', 830, 180, 24, '#8a95a5', 'center');
      txt(String(s.score), 830, 270, 110, s.score > 80 ? '#39e58c' : s.score > 50 ? '#ffb020' : '#ff4650', 'center', 700);
    }
    // alt çubuk: klima
    g.fillStyle = '#101826';
    g.fillRect(0, 562, 1024, 38);
    txt('21.5°', 60, 582, 24, '#aab6c8');
    txt(`❄  AUTO   ${s.windowOpen ? 'CAM AÇIK' : 'A/C'}`, 512, 582, 22, '#aab6c8', 'center');
    txt('21.5°', 964, 582, 24, '#aab6c8', 'right');
    this.center.needsUpdate = true;
  }

  _map(g, s, txt, button) {
    const X = (lon) => 60 + ((lon - 26.3) / 3.6) * 600;
    const Y = (lat) => 540 - ((lat - 38.25) / 2.85) * 440;
    g.save();
    g.beginPath();
    g.rect(16, 84, 992, 470);
    g.clip();
    g.fillStyle = '#152033';
    g.fillRect(16, 84, 992, 470);
    // deniz (kabaca Ege ve Marmara)
    const poly = (pts) => {
      g.beginPath();
      pts.forEach(([lo, la], i) => (i ? g.lineTo(X(lo), Y(la)) : g.moveTo(X(lo), Y(la))));
      g.closePath();
      g.fill();
    };
    g.fillStyle = '#0c3553';
    poly([[26, 38], [26.6, 38.4], [27.1, 38.42], [26.75, 38.6], [26.95, 39], [26.7, 39.55], [26, 39.6]]);
    poly([[26.6, 40.4], [27.5, 40.35], [28.4, 40.38], [29.1, 40.4], [28.95, 40.55], [29.9, 40.73], [29.2, 40.85], [28.9, 41.02], [28, 41.05], [27, 40.7]]);
    g.strokeStyle = '#41506a';
    g.lineWidth = 9;
    g.lineJoin = 'round';
    g.beginPath();
    MAP.forEach(([, lo, la], i) => (i ? g.lineTo(X(lo), Y(la)) : g.moveTo(X(lo), Y(la))));
    g.stroke();
    g.strokeStyle = '#2f9bff';
    g.beginPath();
    g.moveTo(X(MAP[0][1]), Y(MAP[0][2]));
    for (const [km, lo, la] of MAP) if (km < s.km) g.lineTo(X(lo), Y(la));
    const [clo, cla] = geoAt(s.km);
    g.lineTo(X(clo), Y(cla));
    g.stroke();
    for (const [km, name] of CITY_LABELS) {
      const [lo, la] = geoAt(km);
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(X(lo), Y(la), 6, 0, Math.PI * 2);
      g.fill();
      txt(name, X(lo) + 14, Y(la), 24, '#dbe6f5');
    }
    g.fillStyle = '#ff4650';
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(X(clo), Y(cla), 13, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();
    // bilgi kartı
    g.fillStyle = 'rgba(10,15,24,0.92)';
    g.beginPath();
    g.roundRect(700, 100, 292, 436, 18);
    g.fill();
    txt('İSTANBUL', 724, 140, 34, '#fff', 'left', 700);
    txt(`${Math.round(TOTAL_KM - s.km)} km kaldı`, 724, 182, 28, '#7fc3ff');
    const eta = s.kmh > 20 ? ((TOTAL_KM - s.km) / Math.max(s.kmh, 60)) * 60 : ((TOTAL_KM - s.km) / 120) * 60;
    txt(`≈ ${Math.floor(eta / 60)} sa ${Math.round(eta % 60)} dk (gerçekte)`, 724, 222, 22, '#8a95a5');
    txt('Sıradaki', 724, 286, 22, '#8a95a5');
    txt(s.nextName, 724, 322, 28, '#fff', 'left', 700);
    txt(s.nextDist, 724, 356, 24, '#aab6c8');
    button(716, 404, 260, 54, s.voice ? '🔊 Sesli yönlendirme' : '🔇 Ses kapalı', 'voice', { on: s.voice, size: 22 });
    button(716, 468, 260, 54, 'Menü', 'menu', { size: 24 });
  }

  // uv → eylem
  hit(u, v) {
    const x = u * 1024;
    const y = (1 - v) * 600;
    const b = this.buttons.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    return b ? b.action : null;
  }
}
