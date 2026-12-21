# 0047: Kamera hattı: gecikme ve kasma (kare akışı render'dan ayrılır, maske sabit boyut, uyarlamalı yumuşatma worker'da)

- **Durum:** Kabul (2026-12-21, Emre sesli onayı "plan yap, sonra uygulat"; teyit edildi 2026-12-21)
- **Tarih:** 2026-12-21
- **İlgili:** ADR-0021 (vision hattı; §2 maske sözleşmesi ve sonuçların "render tikinde" işlenmesi bu ADR ile değişir), ADR-0022 (yüz koruma kaynağı, bayatlık: **değişmez**),
  ADR-0024 (vision worker; bu ADR protokolü genişletir), ADR-0045 (Önerildi; bu ADR yalnız **§2A**'yı kabul eder), ADR-0025/0031 (token ve test bütçesi), ADR-0026 (Emre'nin açık isteği), ADR-0012,
  `docs/phases/F21-plan.md`

## Bağlam

Emre'nin canlı denemesi: kamera maskesi gecikmeli ve kasıyor, ağır efektte (neonGlitch) daha da kötü. Koddan doğrulanan nedenler (satır numaraları v0.42.0):

1. **Vision render döngüsüne bağlı.** `main.js:749-752` `r.start(frame => { audio.update; ...; vision.update(frame); ... })`. Kare gönderme (`vision.js` `send`) ve sonuç uygulama
   (`applyResult`) yalnız `update()` içinde, yani render tikinde. Render ağırsa kare gönderme ve maske teslimi aynı oranda seyrelir (`config.js:20-21` notu: neonGlitch'te vision 30 → 9 Hz). `requestVideoFrameCallback` (rVFC)
   yalnız sayaç artırır (`createFrameWatcher`); kare, bir sonraki render tikine kadar bekler.
2. **Tek uçuşta kare, seg → poz → el sıralı.** `workerCore.js:74-88` üç görevi art arda koşturup tek `result` postalar; `busy` iken gelen kare `dropped` olur (`vision.js:436`). Maske, poz/el bitmeden ana iş parçacığına çıkmaz.
3. **Maske tam kare çözünürlükte.** `segmenter.js:59-66` kırpılmış maskeyi 1280×720 `Float32Array`'e gömer (`embedCropped`: 921k piksel doldurma + kopya), ana iş parçacığında `mask.js:76-90` aynı piksel sayısı üzerinde EMA + bayt + sınır kutusu
   döngüsü, ardından 0,9 MB R8 yükleme (`body.js:456`). Maske dokusu ve uzaklık alanı bunun üstüne kurulu.
4. **Maske boyutu kırpma ↔ tam kare geçişinde değişiyor.** Kırpma yokken (`crop.js:20-31` → `null`) `segmenter.js:67-71` model çözünürlüğünü verir; kırpmalıyken 1280×720. `Mask.#resize` (`mask.js:44-50`) `hasMask=false` yapar
   (EMA sıfırlanır, maske sıçrar) ve `bodyFields.js:28-38` yeni GPU dokusu kurar (eskisi `disposeDelayMs` sonra bırakılır).
5. **Sabit EMA α = 0,6** (`config.js:293`): kenardaki gürültü ile hareketi ayırmaz; hareket ~1-2 kare gecikmeyle izlenir (ADR-0045 Bağlam 3).

Kısıtlar: yüz koruma sözleşmesi (ADR-0022: `staleMs`, kare kimliği) bozulmaz; kamera yoksa ya da durmuşsa eski sonuç maskeye yazılmaz; F2 piksel imzaları (`testSize` 640×360 sentetik maske) etkilenmez; Electron'a dokunulmaz;
yeni kütüphane yok.

## Seçenekler

### 1. Kare gönderme ve sonuç uygulama anı

**A. rVFC geri çağrısında gönder, worker `onmessage`'ında uygula.** Kamera karesi geldiği anda (hat boştaysa) bitmap alınıp worker'a gider; sonuç gelince maske deposuna hemen yazılır. Render yalnız `mask.version` değişmişse
dokuyu yükler (zaten böyle: `body.js:440-456` sürüm denetli).
- Artı: Vision hızı render hızından bağımsız olur; gecikmeden "render tiki bekleme" payı çıkar (en kötü ~1 render karesi, ağır efektte 50-100 ms). Kare sırası sözleşmesi (audio → vision → body → bridge → render) korunur: ana iş parçacığı tek
  iş parçacığıdır, `onmessage` render tikinin ortasına giremez.
- Eksi: `update()` içinde yaşam döngüsü işleri (kamera durdu, bekçi, worker kurma) kalır; sonuç işleme `update()` dışına çıkar, test ve yüz kaynağı varsayımı ("kare başına bir kez") gözden geçirilir (aşağıda).

**B. Mevcut düzen, yalnız render hızını artırmak.** Kök nedeni (render'a bağlılık) bırakır. Reddedildi.

### 2. Maske önceliği (worker)

**A. Seg sonucunu pose/hand'den ÖNCE ayrı mesajla postala (`maskResult`), pose/hand bitince `result`.**
- Artı: En ucuz değişiklik (worker'da bir `post`, ana tarafta bir `case`); maske, poz/el süresi (~5-12 ms, `e2e.config.js` bütçesi poseHandP95MaxMs 12) kadar erken gelir. Tek worker, GPU delegate paylaşımı aynı.
- Eksi: İki mesaj/kare; ana taraf iki aşamayı tutarlı yönetmeli (kare kimliği `n`, `busy` yalnız `result` ile düşer).

**B. İkinci worker (seg ayrı).** Artı: gerçek paralellik. Eksi: ikinci GPU bağlamı/model belleği, iki bitmap kopyası, senkron zorluğu, ADR-0024 ölçümleri GPU yarışını gösterdi. **A yetmezse** ölçümle (F21c sonu) tekrar açılır.

**C. İki kare uçuşta (pipelining).** Tek worker ardışık çalıştığı için işlem hızı artmaz, gecikme kuyrukla kötüleşir. Reddedildi.

### 3. Maske çözünürlüğü

**A. Sabit çıktı boyutu, worker'da.** Genişlik `config.mask.out.width` (640), yükseklik kamera en-boyundan (1280×720 → 640×360; 4:3 → 640×480). Kırpmalı yolda kırpma bölgesi bu boyuta oransal yerleşir (bilineer örnekleme, yalnız
kırpma bölgesinin hedef piksel sayısı kadar iş), kırpmasız yolda model maskesi aynı boyuta yeniden örneklenir. Sınır kutusu da bu boyutta hesaplanır.
- Artı: 921k → 230k piksel (4 kat az) hem worker'da hem ana tarafta; R8 yükleme 0,9 MB → 0,23 MB; boyut kırpma/tam kare geçişinde hiç değişmez (madde 4 çözülür); uzaklık alanı genişliği (192) zaten bunun altında olduğu için görsel kayıp beklenmez
  (**doğrulanacak**: kenar kalitesi gözle, Emre). Sentetik `testSize` 640×360 ile aynı boyut, F2 baseline etkilenmez. ADR-0045 §1A'nın "rafine çözünürlük 640" varsayımıyla uyumlu (ileride guided filter bu boyutta çalışır).
- Eksi: Kenar, 1280 genişliğe göre kabadır; ince uzuvlar (parmak) 2 px kayıp yaşayabilir (kırpma yolunda model maskesi zaten kırpma boyutunda; 640'a inerken kutu ortalaması gerekirse eklenir, **doğrulanacak**).

**B. Yalnız ana tarafta sabit boyuta indirgemek.** Worker'dan yine 0,9 MB aktarım ve ana iş parçacığında iş kalır. Reddedildi.

### 4. Zaman yumuşatması (ADR-0045 §2A)

**A. Piksel başına uyarlamalı EMA, worker'da.** `d = |yeni − eski|`, `α = alphaMin + (1 − alphaMin) · smoothstep(d0, d1, d)`. Worker önceki yumuşatılmış maskeyi tutar, yeni kareyi harmanlar, **yumuşatılmış** `Float32` (CPU kopyası), R8 bayt ve sınır kutusu ile
yollar. Ana taraf yalnız bellekten belleğe kopyalar (`Mask.adopt`).
- Artı: Küçük fark (kenar titremesi) güçlü yumuşar, büyük fark (hareket) α → 1 ile gecikmesiz izlenir; ana iş parçacığında piksel döngüsü kalmaz. `emaAlpha` anlamı korunur: "en düşük α" (alphaMin); Inspector (`config.js:630`) ve kurulum
  ayarı (`setup.js:35`) aynen çalışır, değer worker'a `segConfig` mesajıyla gider.
- Eksi: d0/d1 iki yeni sayı (gerçek kamerayla ayarlanır: Emre).

**B. Sabit EMA'yı ana tarafta tutmak.** Ana iş parçacığı yükü ve gecikme kalır. Reddedildi.

## Karar

**1A + 2A + 3A + 4A.** Ayrıntılar:

1. **Sürücü:** `vision.js` kareyi rVFC geri çağrısında gönderir (hat boş ve `ready` ise; değilse `dropped++`, bitmap alınmaz). rVFC yoksa (`typeof video.requestVideoFrameCallback !== 'function'`) bugünkü `update()` yoklaması yedek kalır.
   Worker mesajları `onmessage`'da işlenir. `update()` yalnız yaşam döngüsünde kalır (kamera durdu/izin yok: bekleyen sonucu yut, çıktıları boşalt, worker kurma, bekçi). Kamera `running` değilken gelen her sonuç (`maskResult` ve `result`) yutulur.
2. **Yüz koruma sözleşmesi (ADR-0022) değişmez:** `vision.frame().id` yalnız tam `result` işlenince artar (bugünkü anlamı: "bu karenin poz/el/maske çıktıları uygulandı"); `faceSource` kimlik değişimini render tikinde okur, `staleMs` ve hold/yedek elips
   kuralları, `body.js` bayatlık denetimi (`isStale`) aynen kalır. Kare başına bir kez işleme varsayımı "sonuç başına bir kez" olur; 1€ filtreler zaten kare zaman damgasıyla (`m.ts`) çalışır, uygulama anından bağımsızdır.
3. **Worker protokolü:** worker seg bitince `{ type:'maskResult', n, ts, seg, mask (cpu), bytes, bbox, ms }` postalar (aktarılır), pose/hand sonrası `{ type:'result', ... }` (maske alanları yok; `seg` özeti ve `ms` kalır). `busy` yalnız `result` (ya da `frameError`)
   ile düşer. Çıktı **kişi olasılığıdır** (ters çevirme worker'da uygulanmış; `isBackground` ana tarafta tekrar uygulanmaz).
4. **Maske:** sabit boyut `config.mask.out.width` = 640. Kırpmalı ve kırpmasız yol aynı boyuta üretir. Boyut yalnız kamera çözünürlüğü/en-boyu değişirse değişir (aygıt değişimi). Üretim ve yumuşatma worker'da; ana tarafta `Mask.adopt` (bellekten belleğe kopya,
   `version++`, `bbox`, `hasMask`) kullanılır. `Mask.update` (ana iş parçacığı EMA'sı) sentetik gövde, test ve görsel kaynağı (`bodyImage.js`) için kalır.
5. **Uyarlamalı EMA:** `config.mask.adaptive = { d0, d1 }` (varsayılan 0,04 ve 0,30; **doğrulanacak**, gerçek kamerayla Emre ayarlar), `alphaMin = emaAlpha`. Varsayılan 0,6 → **0,4** (2026-12-21, ana oturum; Emre teyit edildi 2026-12-21): 0,6'da durağan gürültü σ oranı 0,66, K10 (≤ 0,50) tutmuyor; 0,4'te 0,50. Hareket uyarlamalı α ile 1 karede izlendiği için gecikme bedeli yok. Kurulum dosyasında kayıtlı `emaAlpha` varsa o kullanılır (yalnız varsayılan değişir). Worker `empty` kare görünce yumuşatma durumunu sıfırlar.
6. **Ölçüm:** `vision.stats()` genişler: `camHz` (rVFC), `visionHz` (işlenen kare/s), `glassToApplyMs` (rVFC → maske deposuna yazıldı), `glassToMaskMs` (rVFC → maske dokusunun yüklenmek üzere işaretlendiği render tiki), `maskApplyMs` (ana iş parçacığında
   sonuç uygulama süresi). Ölçüm script'i `npm run olcum:vision` (yeni spec yok; Chromium e2e bütçesi 45'te kalır, ADR-0031). Gerçek kamera → projektör ışık gecikmesi `core/calib/latency.js` ile Emre'nin canlı denemesidir.

**Kapsam dışı (ADR-0045 Önerildi kalır):** §1 guided filter kenar oturtma, §3 canlı maske ayarları (eşik, parlaklık, kontrast, kırpma anahtarı, kenar oturtma anahtarı), Inspector değişiklikleri. Bu ADR yalnız §2A'yı (uyarlamalı EMA) kabul eder ve onu worker'da uygular.

## Sonuçlar

- Etkilenen dosyalar: `core/inputs/{vision,workerCore,segmenter,crop,mask}.js`, yeni saf `core/inputs/{maskResample,maskSmooth}.js`, `core/render/body.js` (yükleme anı ölçümü için tek kanca), `main.js` (maske parametresini worker'a iletme,
  `bodyInputs`), `config.js` (`mask.out`, `mask.adaptive`, `inputs.vision` notları), `testHooks.js` (`maskStats` + `sizeVersion`), `scripts`/`test/perf` (ölçüm). Kurulum dosyası şeması değişmez.
- Worker protokolü genişler (geriye uyum gerekmez: worker ve ana taraf aynı pakette). `ADR-0024` başlığındaki protokol yorumu ve `workerCore.js` başlığı güncellenir.
- Mevcut testler: `U-VIS` (loopback) ve `U-MASK` korunur; yeni birimler kare/aktarım sırası, kamera durunca geç sonuç, sabit boyut, uyarlamalı EMA, `Mask.adopt` için eklenir.
- Risk: F2 piksel imzaları maske çözünürlüğüne duyarlı olabilir (`config.js:304` notu: 256×144'te kenar ~0,004 yayılır). Sentetik maske boyutu ve yolu değişmediği için beklenen etki yok; gerçek kamera yolunu kullanan e2e (E92/E97, beden efektleri) koşulur.
- Doğrulanacaklar: (a) rVFC `metadata.captureTime` Chromium'da kamera için var mı (varsa `camLagMs` ek ölçüm); (b) model maskesinin tam kare yolundaki gerçek boyutu (`getAsFloat32Array` ne döndürüyor: model çözünürlüğü mü, girdi çözünürlüğü mü);
  (c) sahte kameranın kare hızı (camHz); (d) worker'da seg + yeniden örnekleme + EMA süresi ≤ 6 ms (M-serisi); (e) d0/d1 ve 640 genişliğin canlı kenar kalitesi (Emre).
- Kütüphane: yok (ADR-0012: yaklaşık 100 satırlık saf kod, yaygın bir kütüphane gerekmez; `lab/` denemesi yok).
- Sonra: ikinci worker (seçenek 2B, yalnız ölçüm yetmezse), ADR-0045 §1 ve §3 (ayrı karar).

### Uygulama notu (2026-12-21, F21 inceleme)
- **Yüz elipsi ile maske eşzamanı:** `maskResult`, poz/el bitmeden uygulanır; yüz elipsi önceki `result`'tan gelir. Aynı karede
  maske en çok poz+el süresi (~10-20 ms, headless) kadar yüzden yenidir. Eski düzende de poz 2 karede bir çalıştığı için
  (`poseEvery: 2`) elips maskenin bir kare (~33 ms) gerisindeydi; yeni fark bundan küçüktür ve yüz sonucu da artık render tikini
  beklemeden, mutlak olarak eskisinden erken uygulanır. Elips payı değiştirilmedi. Gerçek kamerada hızlı baş hareketiyle
  Emre'nin gözle kontrolü gerekir.
- Kamera yeniden başlayınca worker'a `{ type: 'reset' }` gider (kırpma + yumuşatıcı sıfırlanır); `dispose` rVFC zincirini bırakır.
