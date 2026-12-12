# F13c · Geri besleme + visualizer (4 fx + 2 nesne + audioViz radyal) · plan

Dal `faz/13c-geri-besleme`. Dayanak: ADR-0030 §5 (geri besleme), ADR-0033 (kaynak/lisans), ADR-0031 (test bütçesi), ADR-0028 (ses `raw()`),
ADR-0012 (lab). Yeni ADR yok (gerekçe en altta). Kapsam: F11-13-plan.md §F13c, aşağıdaki 3 sadeleştirme ile. Faz ~2-2,5 saat: alt kapıya bölünmez.
Tasarım (ADR-0011): yeni ekran yok; kategoriler `Geri besleme` ve `Visualizer` `validate.js CATEGORIES`'te hazır; Kütüphane/Inspector mevcut kalıp.
Bloklu görev yok. ADR-0026: F11-13 Emre'nin açık kararıyla kapsamda; Milkdrop yine de **Sonra** (bölüm 5).

## 1. Platform doğrulaması (koddan)
- `env.previous` **bugün var**: `fx.js` `item.feedback` ise fx başına HalfFloat `fbRT` (`config.fx.feedbackType`) kurar, `env.previous = texture(fbRT.texture)`;
  kopya **koruma + mix + [0,1] kıskacından sonra** yazılır; boyut değişince ve her derlemede temizlenir. Köprü `manifest.fx.feedback === true` geçirir (bridge.js:462),
  `fx.update(frame)` her karede `{dt}` verir. **Platform değişikliği gerekmez, ADR gerekmez** (ADR-0030 §5 zaten kabul).
- **Doğrulanmamış:** hiçbir gerçek fx `feedback: true` kullanmıyor (izFx AfterImage kullanır); yol yalnız sahte örneklerle birim sınandı (`fx-chain.test.js`).
  İlk gerçek TSL kullanımı tarayıcıda deneyecek → A1 bunu kapı yapar (hata platformdaysa `studio-dev` düzeltir, A2 bekler).
- **Tek geçmiş karesi:** `env.previous` yalnız bir önceki kare. Gerçek N-kare tampon (zamanda yer değiştirme/slit-scan'in tam hali) platform değişikliği ister →
  **Sonra**. slitScanFx tek kareyle "kayan şerit" olarak yapılır (şerit konumda girdi, gerisi 1 px kayar). Plan metnindeki "geçmiş" bu anlamda.

## 2. Karar: audioViz birleştirme
`audioViz` zaten Dalga/Bar/Daire biçimleri + Veri (otomatik/dalga formu/spektrum) sunar: `dalgaFormu` = biçim Dalga + veri Dalga formu; "spektrum halka" Daire + Spektrum.
→ **`dalgaFormu` ve ayrı `spektrumHalka` operatörü açılmaz** (200 satırlık ses boru hattı kopyalanmaz). Daire halkayı yarıçapla kıvırır; "dairesel çubuk" ise yeni görünüm
→ audioViz'e **`radyal` biçimi** eklenir (ROADMAP F9b-2'de "radyal bar Sonra" idi; şimdi alınıyor). Yeni ayrı nesneler yalnız yeni ham-veri işi olanlar: `spektrogram`, `lissajous`.
Lissajous mono: `raw()` tek kanal dalga verir; gerçek L/R için platform ses sağlayıcısı değişmeli → **Sonra**; burada gecikmeli kendi-kendine XY (`gecikme` örnek, tek sinüs = daire/elips).

## 3. Göz güvenliği ve saf siyah (ADR-0030 §3-4, E161)
- 4 fx de **`halo`**. Geri besleme ışığı biriktirmez: birleşim **`max(girdi, önceki × sönüm)`** (toplama yok), tavan = geçmiş girdi tepesi, ayrıca zincir [0,1] kıskacı.
  Zincir güvenlik bileşiminden **önce**, yüz elipsi ×dim sonra uygulanır; elipse taşan iz kısılır (E161 "elips içine ışık eklemez" kanıtlar).
- Siyaha iniş: önceki kare **koruma sonrası** yazılır; halo `blackFloor` (0,006) her karede izden mutlak düşer, bu yüzden half-float alt-normal takılması olmaz.
  Hesap: `v ← 0,98·v − 0,006` (sönüm üst sınırı 0,98) 1,0'dan ≈ 73 karede 0'a iner. Sınır: `sonum` max 0,98 (izFx emsali), 1 yok.
- Kare hızından bağımsızlık: `update({dt})` içinde etkin sönüm `sonum ^ (dt × refFps)` uniform'a yazılır (`dt` üst kırpılır; sayılar `config.js`). `feedbackType` half-float, 8-bit değil.
- Dışarı örnekleme (zoom/kayma/dönme): UV [0,1] dışı **siyah** (`select`; kenar uzatma yok). Boyut değişimi/derleme tarihçeyi sıfırlar (platform).
- Risk (flaş): `zoomGeriBeslemeFx` çok yüksek kazançla titreşebilir; kazanç ≤ 1 ve `sonum` ≤ 0,98 ile ışık şiddeti sıçraması girdiyi aşmaz. Ek kısıt yok.

## 4. Görevler (her biri ~40 araç çağrısı; agent yalnız kendi klasörünü yazar)
Her fx `src/operators/<id>/{index.js,config.js,thumb.svg}` (emsal vinyetFx/izFx; `fx:{black:'halo',feedback:true}`, `category:'Geri besleme'`, order 220-229, tüm sayısal param `bindable`,
sayılar `config.js`). Hepsi kendi TSL, kaynak kopyalanmaz (TouchDesigner Feedback/Trails fikri) → THIRD_PARTY satırı ve ISF başlık denetimi yok.
| # | Agent | Kapsam | Sıra |
|---|---|---|---|
| A1 | operator-author | **zoomGeriBeslemeFx** (220): zoom, donme, kaydirX/Y, sonum, kazanc. **Kapı:** ilk 15 çağrıda tarayıcıda iz bıraktığı + 73 karede siyaha indiği doğrulanır (lab/fx sürücüsü ya da `fx.spec` E160 bu fx'le). Platformda hata → ana oturum `studio-dev` açar, A2 bekler | önce |
| A2 | operator-author | **kuyrukluYildizFx** (221: yön + uzaklık kayması, eşik üstü parlaklık iz bırakır, sönüm), **rgbIzFx** (222: kanal başına ayrı sönüm R>G>B, kayma), **slitScanFx** (223: yon yatay/dikey, konum, genislik, hiz = tam piksel, sonum) | A1 geçince |
| B | operator-author | **spektrogram** (`src/operators/spektrogram/`, `kind:'object'`, `needs:['audio']`, order 36): `raw().spectrum` → R8 `DataTexture` halka tampon (sütun/sn = sütun/süre, dt'den), shader'da kaydırma; ısı paleti 0 = siyah, **AdditiveBlending** (0 = görünmez); x,y,width,height,sure,gain,palet,yon; sessizde sessiz sütun; `edit` pos/size. **lissajous** (`src/operators/lissajous/`, order 37): XY şeridi, `gecikme`, `nokta` (≤512), kalınlık, renk, kazanç; sessizde `visible=false`. Kendi `layout.js` (saf) | paralel |
| C | operator-author | **audioViz `radyal` biçimi** (`audioViz/layout.js` `fillRadial` + `index.js` seçenek; mevcut `barMesh` geometrisi, `radius`/`bars`; proje uyumu: enum'a değer eklenir) + mevcut `test/unit/audioViz-layout.test.js` içine ≤ 3 vaka | paralel |
**Çakışma kuralı (F13b gibi):** agent yalnız kendi klasörlerini yazar. `THIRD_PARTY.md`, `CATALOG.md`, `e2e.config.js` (`extremeOverride`), `ROADMAP.md`, `package.json` agent dışı; rapora "KAYIT BLOĞU"
(CATALOG satırı, `extremeOverride` önerisi). `order` aralıkları ayrık; git çakışması yok. Kapanış (ana oturum): kayıt bloğu → birim + e2e → ROADMAP → sürüm 0.15.0 → `npm run paketle`.
**e2e uyarlaması (ana oturum, mevcut testte; yeni test yok):** E160'ın halo "uzak bölge" kontrolü zoom izini 30 karede yayar → `extremeOverride`: zoom üst sınırı küçük (config aralığı ≤ ±%5/kare) ya da feedback fx için bu kontrol sönüm kontrolüyle (K4) değiştirilir.

## 5. Milkdrop / butterchurn: **Sonra** (kullanıcıya soru)
ADR-0026 ölçütü: canlı gösteri onsuz yapılır → çekirdek değil. Teknik: butterchurn MIT, WebGL2 ister (WebGPU sahnesiyle ayrı canvas, `CanvasTexture`), ses `AudioNode`/`audioLevels` ile
beslenir, bizim sağlayıcı yalnız `raw()` verir (**doğrulanacak**). Asıl engel: **preset lisansı belirsiz** (CATALOG: "efekt kütüphanesine eklenmez"); lisanslı preset yoksa nesnenin değeri yok.
Lab'ı (`studio/lab/milkdrop`, `lab/fx/run.mjs` kalıbı; legacy lab eski) şimdi çalıştırmıyoruz. Emre isterse M1 (≤15 çağrı, süre kutulu): WebGL2 headless'ta açılıyor mu, çevrimdışı mı, `CanvasTexture` 1080p ≥ 55 fps mi, ses nasıl verilir.
Geçerse yalnız kendi yazdığımız/CC0 preset ile `/add-library`. Önerim: Sonra.

## 6. Kabul kriterleri ve test planı
Yeni test dosyası yok (ADR-0031/0033). Birim şimdi 611 (≈ +3 audioViz vakası), e2e Chromium 45/45 kalır (fx'ler E160 dilimlerinde, nesneler mevcut nesne-turunda).
| K | Kriter (ölçülebilir) | Test |
|---|---|---|
| K1 | 4 fx + spektrogram + lissajous manifest geçerli; fx: `kind:'fx'`, `fx.black='halo'`, `fx.feedback===true`, `category='Geri besleme'`; nesne `category='Visualizer'`, `needs=['audio']`; id=klasör; param `min/max/default`; `sonum.max ≤ 0,98` | `operators-contract` (parametrik) |
| K2 | `create→build→setParams(uç)→dispose` atmaz; uç `setParams` derleme tetiklemez; nesne `update` sessizde (raw null) atmaz, sonlu | `operators-contract` |
| K3 | Boş sahne: her fx varsayılan ve uç parametrede her piksel (0,0,0), projektör ve önizleme | `fx.spec` E160 (otomatik dilim) |
| K4 | Sönüm: parlak nesne kaldırılınca fx izi azalır ve ≤ 90 karede tam (0,0,0) (hesap ≈ 73); iz ışığı ≤ nesne tepe değeri (toplam ışık artmaz) | `fx.spec` E160'a ek adım (mevcut test) |
| K5 | E161: elips çekirdeğinde fx açık/kapalı fark ≤ 2/255, elipse ışık eklenmez (4 yeni fx uç parametreyle); `B` karartma çıktıyı tam siyah yapar | `fx.spec` E161 (parametrik) |
| K6 | Pozitif kontrol: her yeni fx smallBright'ı değiştirir (> 1/255); uç parametre nesneyi yutarsa `extremeOverride` | `fx.spec` E160 |
| K7 | slitScan/zoom 1 piksel: hız tam piksel; sönüm `dt` bağımsız: `pow(sonum, dt·refFps)` uniform'u dt=1/30 ve 1/60'ta aynı süre-sönümü verir (±%5) | `operators-contract` + 1-2 vaka fx kendi `config` saf fonksiyonu |
| K8 | `audioViz` radyal: `fillRadial` N çubuk, köşeler sonlu, `bars` kırpılır, sessizde sıfır yükseklik; spektrogram sütun halka tamponu (boyut sabit, tek yazma/kare) ve lissajous `nokta` ≤ 512 çıktısı sonlu (NaN yok) | `audioViz-layout.test.js` (3 vaka) + `operators-contract` |
| K9 | Kare maliyeti: 6 halka zinciri (4 yeni fx dahil) headless ≥ 55 fps, `fxMsBudget` 4 ms/fx; gerçek GPU ms ölçülmedi | `fx.spec` K199 |
Elle (kullanıcı kontrolü): iz görünümü/hız hissi, kuyruklu yıldız ve RGB iz estetiği, spektrogram renk paleti, lissajous gerçek müzikle, mikrofon ile canlı ses, gerçek kamera, Windows/RTX 5070 ms.

## 7. Kütüphane adayları (ADR-0012)
fx/nesne için yaygın kütüphane **yok/kullanılmaz**: three `AfterImageNode` (izFx'te var) tek önceki kare yönetir ama yön/zoom/kanal sönümü vermez → kendi TSL + platform `env.previous`.
Isı paleti ve spektrogram kendi kodumuz (basit; kütüphane aramaya değmez). Tek aday: butterchurn (MIT; preset lisansı belirsiz) → bölüm 5, **denenmez** (Emre onayı olmadan).

## 8. Yeni ADR gerekmez
Geri besleme sözleşmesi ADR-0030 §5'te, ham ses ADR-0028'de, test bütçesi ADR-0031'de. Kullanıcıya sorulacak: yalnız Milkdrop spike'ı (varsayılan: Sonra).
