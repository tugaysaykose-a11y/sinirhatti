// Tüm dokular kodla çizilir; dışarıdan görsel yüklenmez.
import * as THREE from 'three';
import { mulberry32 } from './road.js';

export function canvasTexture(w, h, draw, { repeat = false, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.userData.canvas = c;
  t.userData.ctx = g;
  return t;
}

function speckle(g, w, h, n, colors, size, seed = 5) {
  const r = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(r() * colors.length) | 0];
    const s = size * (0.5 + r());
    g.fillRect(r() * w, r() * h, s, s);
  }
}

// Yol yüzeyi: genişlik 15.9 m (d = -6.85 .. 9.05), boy 18 m
export const ROAD_TEX = { d0: -6.85, width: 15.9, period: 18 };

export function roadTexture() {
  return canvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = '#4a4c4f';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 26000, ['#3d3f42', '#575a5e', '#44464a', '#63666a', '#35373a'], 2.4, 11);
    const px = (d) => ((d - ROAD_TEX.d0) / ROAD_TEX.width) * w;
    // tekerlek izleri
    for (const lane of [-3.75, 0, 3.75]) {
      for (const off of [-0.8, 0.8]) {
        const x = px(lane + off);
        const gr = g.createLinearGradient(x - 24, 0, x + 24, 0);
        gr.addColorStop(0, 'rgba(20,20,22,0)');
        gr.addColorStop(0.5, 'rgba(20,20,22,0.28)');
        gr.addColorStop(1, 'rgba(20,20,22,0)');
        g.fillStyle = gr;
        g.fillRect(x - 24, 0, 48, h);
      }
    }
    // emniyet şeridi
    g.fillStyle = 'rgba(255,255,255,0.035)';
    g.fillRect(px(5.75), 0, w - px(5.75), h);
    g.fillStyle = '#e9e9e4';
    const line = (d, width, y0 = 0, y1 = h) => g.fillRect(px(d) - width / 2, y0, width, y1 - y0);
    line(-5.625, 12);
    line(5.625, 14);
    for (const d of [-1.875, 1.875]) line(d, 10, 0, h * (6 / 18));
    // titreşim bandı
    g.fillStyle = 'rgba(230,230,225,0.55)';
    for (let y = 0; y < h; y += 28) g.fillRect(px(5.85), y, 12, 12);
    speckle(g, w, h, 5000, ['rgba(40,40,40,0.5)'], 2, 12);
  }, { repeat: true, aniso: 16 });
}

export function concreteTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#b9b6ae';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 3500, ['#a8a59d', '#c6c3bb', '#9d9a93'], 2.5, 3);
    g.fillStyle = 'rgba(60,55,50,0.35)';
    g.fillRect(0, 0, 3, h);
  }, { repeat: true });
}

export function tunnelTexture() {
  return canvasTexture(1024, 256, (g, w, h) => {
    // u: kesit boyunca (0 sol taban → 1 sağ taban), v: ileri
    g.fillStyle = '#8b8880';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 6000, ['#807d75', '#97948c', '#6f6c66'], 3, 21);
    for (const [a, b] of [[0, 0.15], [0.85, 1]]) {
      g.fillStyle = '#d8d8d2';
      g.fillRect(a * w, 0, (b - a) * w, h);
      g.fillStyle = '#2f6fbe';
      g.fillRect((a === 0 ? 0.135 : 0.85) * w, 0, 0.015 * w, h);
    }
    g.fillStyle = 'rgba(30,30,30,0.35)';
    g.fillRect(0, 0, w, 3);
  }, { repeat: true });
}

export function windowsTexture(lit) {
  return canvasTexture(128, 256, (g, w, h) => {
    const r = mulberry32(lit ? 9 : 8);
    g.fillStyle = lit ? '#000000' : '#d9d2c4';
    g.fillRect(0, 0, w, h);
    for (let y = 8; y < h - 8; y += 24) {
      for (let x = 8; x < w - 8; x += 24) {
        const on = r() > 0.55;
        g.fillStyle = lit ? (on ? '#ffd58a' : '#000') : '#4a5d72';
        g.fillRect(x, y, 13, 15);
      }
    }
  }, { repeat: true });
}

// Otoyol tabelası (yeşil zemin, beyaz yazı)
export function signTexture(lines, { w = 768, h = 384, bg = '#0b6b3a', fg = '#ffffff' } = {}) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 10;
    g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = fg;
    g.textBaseline = 'middle';
    const rowH = (h - 50) / lines.length;
    lines.forEach((ln, i) => {
      const [left, right] = Array.isArray(ln) ? ln : [ln, null];
      let size = Math.min(rowH * 0.68, 92);
      g.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`;
      const rightW = right ? g.measureText(right).width + 40 : 0;
      const tw = g.measureText(left).width;
      if (tw > w - 70 - rightW) {
        size *= (w - 70 - rightW) / tw;
        g.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`;
      }
      const y = 28 + rowH * i + rowH / 2;
      g.textAlign = right ? 'left' : 'center';
      g.fillText(left, right ? 36 : w / 2, y);
      if (right) {
        g.textAlign = 'right';
        g.fillText(right, w - 36, y);
      }
    });
  });
}

export function speedSignTexture(limit) {
  return canvasTexture(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.beginPath();
    g.arc(128, 128, 124, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.lineWidth = 28;
    g.strokeStyle = '#d0141c';
    g.beginPath();
    g.arc(128, 128, 108, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#111';
    g.font = '700 104px Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(limit), 128, 134);
  });
}

export function carbonTexture() {
  const t = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#15161a';
    g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const v = (x + y) % 4 < 2;
        const gr = g.createLinearGradient(x * 8, y * 8, x * 8 + (v ? 8 : 0), y * 8 + (v ? 0 : 8));
        gr.addColorStop(0, '#101114');
        gr.addColorStop(0.5, v ? '#3b3e45' : '#26282e');
        gr.addColorStop(1, '#101114');
        g.fillStyle = gr;
        g.fillRect(x * 8, y * 8, 8, 8);
      }
    }
  }, { repeat: true });
  t.repeat.set(10, 2);
  return t;
}

export function leatherNormalTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 5200, ['#6a6a6a', '#979797', '#777', '#8c8c8c'], 3, 44);
  }, { repeat: true, srgb: false });
}

// Arazi için ince çim/toprak dokusu (köşe rengiyle çarpılır)
export function groundTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#e4e4e4';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 2600, ['#c4c4c4', '#f6f6f6', '#b2b2b2', '#d2d2d2'], 4, 71);
    speckle(g, w, h, 60, ['rgba(120,120,120,0.35)'], 16, 72);
  }, { repeat: true });
}
