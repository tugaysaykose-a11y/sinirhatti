# 35 → 34 · Otoban Sürüş Simülatörü

İzmir–İstanbul otoyolunda, sürücü koltuğundan oynanan Three.js oyunu. Telefonda ve bilgisayarda çalışır.
Kurulum ve derleme gerekmez; tüm modeller, dokular, sesler ve müzikler kodla üretilir.

## Çalıştırma

```bash
npm start            # ya da: python3 -m http.server 8080
```

Tarayıcıda `http://localhost:8080` adresini aç. (Dosyaya çift tıklayarak açılmaz; tarayıcılar modülleri
`file://` üzerinden yüklemez.) Telefonda oynamak için aynı Wi‑Fi'da bilgisayarın IP adresini kullan
ya da klasörü herhangi bir statik barındırmaya (GitHub Pages vb.) koy.

## Neler var

- **Kokpit:** yeni nesil 320 (G50) yerleşimi: ön cam dibinde bilgi şeridi, sürücüye dönük dokunmatik orta ekran,
  head-up, düz tabanlı direksiyon, padıllar, kristal vites kumandası, ambiyans ışıkları, çalışan üç ayna
- **Sürüş:** 211 PS / 330 Nm, 8 ileri (P R N D M), Comfort/Sport, ABS/çekiş, yakıt tüketimi, dinlenme tesisinde yakıt
- **Varex:** klape açılıp kapanır; gaz kesince patlamalar, egzoz alevi, turbo blow-off, tünelde yankı
- **Yol:** Belkahve, Selçukgazi ve Orhangazi tünelleri, Osmangazi Köprüsü, tabelalar, ortalama hız denetimi
- **Dünya:** gündüz / gün batımı / gece, yağmur (çalışan silecekler) ve sis, yapay zekâlı trafik
- **Yardımcılar:** adaptif hız sabitleyici, şerit asistanı, sesli yönlendirme, radyo, yolculuk karnesi

## Kontroller

| İş | Klavye | Oyun kolu |
| --- | --- | --- |
| Gaz / fren | W S veya ↑ ↓ (Shift: yumuşak) | RT / LT |
| Direksiyon | A D veya ← → | sol çubuk |
| Vites seçici | P R N · G (D) · M | |
| Padıl | Q / E | LB / RB |
| Varex · Sport | V · T | A · B |
| Motor · Kamera | I · K | X · Y |
| Sinyal · Dörtlü · Korna | Z X · F · H | |
| Far · Uzun · Silecek · Cam | L · U · O · J | |
| Hız sabitleyici · Şerit asistanı · Radyo | C (+/−) · Y · 0 | |

Telefonda: sol altta direksiyon (veya eğerek), sağ altta pedallar, sağda vites.

## Geliştirme

```bash
npm test             # fizik ve rota testleri
```

Ayarlanabilir değerlerin çoğu `js/config.js` içinde. Motor sesi `js/engine-dsp.js`, kabin `js/cockpit.js`.

## Notlar

- Bağımsız bir hayran projesidir; BMW ile bağlantısı yoktur. Ekran arayüzü, direksiyon arması ve müzikler özgündür.
- Güzergâh kilometreleri, tünel/köprü konumları ve hız sınırları yaklaşıktır.
- three.js (MIT) `vendor/` klasöründedir.
