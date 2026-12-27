// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vehicle } from '../js/physics.js';
import { Road } from '../js/road.js';
import { CAR, TOTAL_KM } from '../js/config.js';

const DT = 1 / 120;

function running() {
  const car = new Vehicle();
  car.start();
  for (let i = 0; i < 200; i++) car.update(DT, { throttle: 0, brake: 1, steer: 0 });
  car.select('D');
  return car;
}

function accelerateTo(car, kmh, limit = 120) {
  let t = 0;
  while (car.v * 3.6 < kmh && t < limit) {
    car.update(DT, { throttle: 1, brake: 0, steer: 0 });
    t += DT;
  }
  return t;
}

test('0-100 km/s fabrika değerine yakın', () => {
  const t = accelerateTo(running(), 100);
  console.log('0-100:', t.toFixed(2), 'sn');
  assert.ok(t > 6.7 && t < 8.1, `0-100 = ${t}`);
});

test('son hız elektronik sınırda kalır', () => {
  const car = running();
  accelerateTo(car, 400, 90);
  console.log('son hız:', (car.v * 3.6).toFixed(1), 'vites', car.gear, 'devir', car.rpm.toFixed(0));
  assert.ok(car.v * 3.6 > 228 && car.v * 3.6 < 243);
});

test('100-0 frenleme mesafesi gerçekçi', () => {
  const car = running();
  accelerateTo(car, 100);
  let dist = 0;
  while (car.v > 0.05) {
    car.update(DT, { throttle: 0, brake: 1, steer: 0 });
    dist += car.v * DT;
  }
  console.log('fren:', dist.toFixed(1), 'm');
  assert.ok(dist > 30 && dist < 45);
});

test('otomatik şanzıman 130 km/s sabit hızda 8. viteste düşük devirde', () => {
  const car = running();
  for (let i = 0; i < 120 * 90; i++) {
    const thr = Math.max(0, Math.min(1, (130 - car.v * 3.6) * 0.08 + 0.2));
    car.update(DT, { throttle: thr, brake: 0, steer: 0 });
  }
  assert.equal(car.gear, 8);
  assert.ok(car.rpm > 1700 && car.rpm < 2500, `devir ${car.rpm}`);
  const cons = car.fuelRate / (car.v * 3.6) * 100;
  console.log('130 km/s tüketim:', cons.toFixed(1), 'L/100', 'devir', car.rpm.toFixed(0));
  assert.ok(cons > 4.5 && cons < 10);
});

test('manuelde devir kesiciye vurur ve tehlikeli vites küçültme engellenir', () => {
  const car = running();
  car.select('M');
  car.gear = 1;
  for (let i = 0; i < 120 * 10; i++) car.update(DT, { throttle: 1, brake: 0, steer: 0 });
  assert.equal(car.gear, 1);
  assert.ok(car.rpm <= CAR.redline);
  car.paddle(1);
  accelerateTo(car, 58, 5);
  car.paddle(1);
  car.paddle(1);
  car.paddle(1);
  assert.equal(car.gear, 5);
});

test('hareket halindeyken P ve R reddedilir', () => {
  const car = running();
  accelerateTo(car, 50);
  assert.equal(car.select('P'), false);
  assert.equal(car.select('R'), false);
  assert.equal(car.select('N'), true);
});

test('geri vites geriye götürür', () => {
  const car = running();
  car.select('R');
  for (let i = 0; i < 360; i++) car.update(DT, { throttle: 0.3, brake: 0, steer: 0 });
  assert.ok(car.v < -1);
});

test('rota kilometre eşlemesi iki yönde tutarlı, tünel/köprü gerçek uzunlukta', () => {
  for (const scale of [1, 3, 10]) {
    const road = new Road(scale);
    for (let km = 0; km <= TOTAL_KM; km += 7.3) {
      assert.ok(Math.abs(road.sToKm(road.kmToS(km)) - km) < 1e-6);
    }
    for (const st of road.structures) assert.ok(Math.abs(st.s1 - st.s0 - st.length) < 1e-6);
    for (let i = 1; i < road.structures.length; i++) {
      assert.ok(road.structures[i].s0 > road.structures[i - 1].s1, 'yapılar çakışmamalı');
    }
    console.log('ölçek', scale, 'oyun uzunluğu', (road.length / 1000).toFixed(1), 'km');
  }
});
