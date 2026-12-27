// Araç, rota ve oyun sabitleri. Buradaki sayıları değiştirerek oyunu ayarlayabilirsin.

// Yeni nesil 320 (2027, G50 kasa) için yayınlanan değerler: 2.0 turbo + 48V,
// ~211 PS / 330 Nm, 8 ileri otomatik, 0-100 km/s 7,4 sn, ~1680 kg.
export const CAR = {
  mass: 1680 + 80,            // kg (sürücü dahil)
  peakTorque: 330,            // Nm
  peakPower: 155000,          // W (~211 PS)
  idleRpm: 760,
  redline: 6800,
  gears: [5.25, 3.36, 2.172, 1.72, 1.316, 1.0, 0.822, 0.64],
  reverse: 3.71,
  finalDrive: 2.81,
  wheelRadius: 0.335,
  driveEfficiency: 0.84,
  cd: 0.25,
  frontalArea: 2.22,
  rolling: 0.011,
  wheelbase: 2.85,
  width: 1.85,
  length: 4.76,
  topSpeed: 240 / 3.6,        // elektronik sınır
  tank: 59,                   // litre
};

export const LANE_WIDTH = 3.75;
export const LANES = [-3.75, 0, 3.75];          // sol, orta, sağ (yol merkezine göre)
export const ROAD_LEFT = -6.7;                  // orta bariyerin iç yüzü
export const ROAD_RIGHT = 9.0;                  // sağ korkuluk

// İzmir'den başlayarak yaklaşık kilometreler (O-5). Değerler oyun için yuvarlanmıştır.
export const TOTAL_KM = 414;

export const STRUCTURES = [
  { type: 'tunnel', name: 'BELKAHVE TÜNELİ', km: 6.0, length: 1610 },
  { type: 'tunnel', name: 'SELÇUKGAZİ TÜNELİ', km: 340.0, length: 1250 },
  { type: 'tunnel', name: 'ORHANGAZİ (SAMANLI) TÜNELİ', km: 374.0, length: 3590 },
  { type: 'bridge', name: 'OSMANGAZİ KÖPRÜSÜ', km: 396.0, length: 2682 },
];

export const PLACES = [
  { km: 0, name: 'İzmir' },
  { km: 23, name: 'Kemalpaşa' },
  { km: 50, name: 'Turgutlu' },
  { km: 75, name: 'Saruhanlı' },
  { km: 100, name: 'Akhisar' },
  { km: 180, name: 'Balıkesir' },
  { km: 232, name: 'Susurluk' },
  { km: 262, name: 'Karacabey' },
  { km: 312, name: 'Bursa' },
  { km: 335, name: 'Gemlik' },
  { km: 368, name: 'Orhangazi' },
  { km: 390, name: 'Altınova' },
  { km: 405, name: 'Gebze' },
  { km: 414, name: 'İstanbul' },
];

export const SERVICE_AREAS = [42, 128, 205, 288, 366];

// Manzara bölgeleri (km aralığı sonu)
export const REGIONS = [
  { to: 14, id: 'izmir' },
  { to: 62, id: 'ege' },
  { to: 96, id: 'bag' },        // Manisa bağları
  { to: 160, id: 'zeytin' },    // Akhisar zeytinlikleri
  { to: 255, id: 'ova' },       // Balıkesir - Susurluk
  { to: 270, id: 'ege' },
  { to: 292, id: 'gol' },       // Uluabat
  { to: 330, id: 'bursa' },
  { to: 378, id: 'orman' },
  { to: 396, id: 'korfez' },
  { to: 398.7, id: 'kopru' },
  { to: 415, id: 'sehir' },
];

export const START_POINTS = [
  { id: 'izmir', label: 'İzmir (baştan)', km: 0 },
  { id: 'akhisar', label: 'Manisa – Akhisar', km: 88 },
  { id: 'uluabat', label: 'Uluabat Gölü', km: 268 },
  { id: 'bursa', label: 'Bursa', km: 298 },
  { id: 'samanli', label: 'Orhangazi Tüneli', km: 373 },
  { id: 'kopru', label: 'Osmangazi Köprüsü', km: 394.5 },
];

export const TRIP_SCALES = {
  hizli: { label: 'Hızlı tur (~50 km)', scale: 10 },
  uzun: { label: 'Uzun yol (~140 km)', scale: 3 },
  gercek: { label: 'Gerçek mesafe (414 km)', scale: 1 },
};

export const PAINTS = {
  mavi: { label: 'Portimao Mavisi', color: 0x1b4a8f },
  beyaz: { label: 'Alp Beyazı', color: 0xdfe3e6 },
  siyah: { label: 'Safir Siyah', color: 0x10131a },
  gri: { label: 'Brooklyn Gri', color: 0x7d868c },
  kirmizi: { label: 'Toronto Kırmızı', color: 0x9b1320 },
};

export const UPHOLSTERY = {
  siyah: { label: 'Siyah (mavi dikiş)', leather: 0x17181b, stitch: 0x2f7fe0 },
  konyak: { label: 'Konyak', leather: 0x7a3f22, stitch: 0xd9a06b },
  mocha: { label: 'Mocha', leather: 0x3b2a23, stitch: 0xb08d70 },
  krem: { label: 'Fildişi', leather: 0xb9ad9a, stitch: 0x6d6254 },
};

export const AMBIENT_COLORS = [0x2a7bff, 0xff2b4e, 0xff8a1e, 0x8b4dff, 0x1fd6b0, 0xf2f2f2];
