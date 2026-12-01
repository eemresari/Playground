# F7 planı (çekirdek tur): Sinyaller ve bağlama, arayüzsüz

- **Dal:** `faz/07-sinyal-cekirdegi` (açık). F6 tasarım erişimi beklediği için öne alındı (ROADMAP F6 notu).
- **Dayandığı kararlar:** ADR-0005, 0006, 0009, 0012, 0013, 0016, 0017, 0018 (Kabul). **Yeni:** ADR-0019 Girdi
  sağlayıcıları ve sinyal değerlendirme (**Önerildi, kullanıcı onayı gerekli**). T1–T4 ADR-0019'a bloklu; gece özerk
  çalışmada ana oturum F5 emsaliyle kabul edip sabah teyide bırakır.
- **Kapsam:** (1) bağlama motoru (aralık, yumuşatma, eğri, ters; topolojik sıra; köprü çözülmüş değer verir),
  (2) `lfo` sinyal operatörü, (3) ses sağlayıcısı + `audio` sinyal operatörü (mikrofon + dosya, kendi öznitelikler,
  realtime-bpm-analyzer), (4) `window.studio` ile arayüzsüz deneme + teknik kabukta en küçük düğmeler.
- **Kapsam dışı:** el/poz → **F7b** (kamera hattı F8 ile ortak; 1€ filtresi onunla gelir) · "+ Bağla" tasarımlı menüsü
  ve kaynak seçici arayüzü (F6) · telefon sinyali · butterchurn vitrini · web-audio-beat-detector (dosyanın tamamından
  BPM gerekmiyor).
- **Tasarım (ADR-0011):** yeni ekran yok. Kontrol penceresindeki ek düğmeler F5 emsaliyle **tasarımsız teknik
  kabuktur** ("LFO ekle", "Ses ekle", "Bağla", "Ses: Mikrofon", "Ses: Dosya…"); F6 Sahne görünümü A ile kalkar.
- **Süre:** ~2 saat (dalga 1 ~50 dk, entegrasyon ~15 dk, dalga 2 ~30 dk, kapı + düzeltme ~20 dk, belgeler ~5 dk).

## 1. Görevler

```
T0 ADR-0019 kabulü (ana oturum, 2 dk)
T0 → dalga 1 (3 paralel, ayrı klasörler):
     T1 bağlama motoru + köprü (studio-dev, opus)          core/signals/, core/render/bridge.js, core/render/index.js
     T2 lfo + audio operatörleri + saf öznitelikler (operator-author)   operators/lfo/, operators/audio/, core/inputs/features.js
     T3 ses sağlayıcısı + Electron izni + fikstür (studio-dev)  core/inputs/audio.js, electron/, package.json, scripts/
T1, T2, T3 → T4 entegrasyon: main.js, config, window.studio, teknik kabuk (studio-dev, T1 sahibi devam)
T4 → dalga 2 (2 paralel): T5 birim (test-engineer) ∥ T6 e2e (e2e-verifier)
T5, T6 → faz kapısı koşusu (ana oturum) → T7 inceleme (reviewer, yalnız diff) → ≤3 düzeltme turu → T8 belgeler (ana oturum)
```
Dosya sahipliği çakışmaz; `package.json` yalnız T3, `main.js` + `src/config.js` + `ui/shell.js` yalnız T4. T2 ve T3
config sayılarını kendi modüllerinin başında `config.inputs.audio` / `lfoConfig` adıyla bekler; T4 `src/config.js`'e
taşır. Düşme sırası (süre yetmezse): teknik kabuk düğmeleri → E46 (piksel 2 Hz) → Electron mikrofon e2e (E54).
Düşmeyecek: K1, K4–K10, K12.

### T1 · Bağlama motoru · `studio-dev` (opus) · ~45 dk
- `core/signals/map.js` (saf): `normalize`, `curves` (config adları), `smoothStep(state, t, dt, tau)`, `mapValue`
  (ADR-0019 §1 sırası), hedef `[min, max]` kırpma.
- `core/signals/evaluate.js` (saf): `signalOrder(state)` (Kahn, referans önbellekli), `createEvaluator({ registry,
  config })` → `resolve(node, outputsOf, dt)` → `{ params, changed }`; yumuşatma durumu bağlantı başına (`add`,
  `setMap`, `load`'da sıfır).
- `core/render/bridge.js`: `update(frame)` ADR-0019 §1 kare sırası; sinyal `read()` sonuçlarını karede önbellekler;
  `setParams`'a çözülmüş donmuş kopya, yalnız değişince; sinyal yok → taban. Yeni okuma: `bridge.resolved(id)`,
  `bridge.outputs(id)`. Store'a hiçbir şey yazmaz.
- `core/render/index.js`: `frame.now` saniye (`performance.now() / 1000`).
- Yapı testine kural: `core/signals/**` three/DOM/platform/ui içe aktarmaz.

### T2 · Sinyal operatörleri · `operator-author` · ~40 dk
- `operators/lfo/` (`kind: 'signal'`, config'li): `shape` enum (`sin` | `triangle` | `square` | `saw`), `rate` Hz
  (bindable), `phase` 0..1 (bindable); `outputs: { value: 0..1 }`; faz `dt` ile birikir (hız değişince sıçrama yok).
  `sin`: `0.5 + 0.5·sin(2π(p))`; `square`: `p < 0.5 ? 1 : 0`; `saw`: `p`; `triangle`: `1 − |2p − 1|`.
- `operators/audio/` (`kind: 'signal'`, `needs: ['audio']`): `gain` (bindable), `outputs`: `level`, `bass`, `mid`,
  `treble`, `flux`, `onset`, `beat` (0..1), `bpm` (0..`bpmMax`). `read()`: `ctx.inputs.audio.frame()` `null` ise `null`;
  değilse kazanç uygulanmış, kırpılmış çıkışlar.
- `core/inputs/features.js` (saf, `lab/ses/analiz.js`'ten kopyala-uyarla, meyda yok): `rmsOf`, `bandLevels(bytes,
  sampleRate, fftSize, bands)`, `spectralFlux`, `createOnset({ k, windowFrames, decaySec })`, `envelope(decaySec)`.
- Her iki operatör `validateManifest`'ten geçer; thumbnail SVG.

### T3 · Ses sağlayıcısı + Electron · `studio-dev` (sonnet) · ~45 dk
- İlk 10 dk spike: `npm i -E realtime-bpm-analyzer@6.3.1` (`dependencies`); `?url` processor üretim derlemesinde ve
  Electron `studio://` altında CSP'ye takılmadan yükleniyor mu (`npm run build` → `npm run studio` → konsol). Takılırsa
  ana oturuma bildir (R1).
- `core/inputs/audio.js`: `createAudioInput({ mediaDevices, AudioContextCtor, notify, config })` → ADR-0019 §3 API.
  Tek bağlam, `AnalyserNode` (fftSize, smoothing 0), BPM analizörü (`kick` → `beat` zarfı, `reading`/`statechange` →
  `bpm`), `update(frame)` öznitelikleri kare başı bir kez hesaplar (T2'nin `features.js`'i; T2 bitmeden sözleşmesine
  göre yazılır). Hata/izin reddi → `denied`/`error`, tek uyarı, `frame()` `null`. `stop()` iz ve düğümleri bırakır.
- `electron/main.js` + `lib/appUrl.js`: `media` yalnız `['audio']`; check handler `audio` evet; video hayır.
  `electron-builder.config.mjs` `NSMicrophoneUsageDescription`.
- `scripts/make-test-audio.mjs` (legacy'den kopya; sayılar `test/e2e/e2e.config.js` `audio.fixture`), çıktı
  `test/fixtures/generated/bas-2hz.wav` (gitignore'lu).

### T4 · Entegrasyon · `studio-dev` (T1 sahibi) · ~15 dk
- `src/config.js`: `signals.smoothMaxSec`, `inputs.audio` (fftSize, bands, minDb/maxDb, onset, beat zarfı, bpmMax,
  monitorFile, resumeTimeoutMs). `main.js`: sağlayıcıyı kur, bridge `context.inputs`, kare: `audio.update` →
  `bridge.update`; `window.studio.inputs.audio`; `test` altına `resolved(id)`, `outputs(id)`, `audioFrame()`.
- `ui/shell.js` teknik düğmeler: LFO ekle, Ses ekle, Bağla (son eklenen sinyalin ilk çıkışı → son eklenen nesnenin
  `opacity`'si), Ses: Mikrofon, Ses: Dosya… (`<input type=file accept="audio/*">`).

### T5 · Birim · `test-engineer` · ~30 dk
U-SIG, U-LFO, U-AUD, U-EL-MIC, U-STR (§3). Dosyalar `test/unit/signals/`, `test/unit/operators-signal.test.js`,
`test/unit/electron/` (mevcut dosyaya ek).

### T6 · E2E · `e2e-verifier` · ~30 dk
`global-setup` fikstürü yoksa üretir. Chromium arg'larına `--autoplay-policy=no-user-gesture-required`,
`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`; Electron'a aynıları `STUDIO_E2E_SWITCHES` ile.
Fikstür sayfaya **bayt olarak** verilir (`studio.inputs.audio.useFile`): dev ve `studio://` aynı yol. Yeni senaryolar
`test/e2e/signals.spec.js`; seri analizi (DFT, tepe) `helpers/series.js` (lab `dominantFrequency`/`findPeaks` kopyası).
Tam koşu bir kez; süre raporda.

## 2. Kabul kriterleri

| # | Kriter (ölçülebilir) | Test |
|---|---|---|
| K1 | **ROADMAP kabulü.** `bas-2hz.wav` dosya girdisi, `shape.opacity ← audio.bass` (range [0,1], smooth 0, linear): 1 s ısınmadan sonra 5 s boyunca her karede örneklenen çözülmüş opaklığın baskın frekansı **2,00 ± 0,10 Hz**, tepe sayısı **10 ± 1**, tepe−dip ≥ 0,5. Chromium + Electron | E45 |
| K2 | Aynı kurulumda önizleme çıktısında şekil merkezi luma'sı ≥ 8 örnek/s, 5 s: baskın frekans **2,0 ± 0,15 Hz** | E46 |
| K3 | Vuruş: dosyada `bpm` çıkışı ≤ 8 s içinde **120 ± 2**; `beat` çıkışı 5 s'de 10 ± 1 tepe. Electron **üretim modunda** (`studio://`, CSP açık) worklet yüklenir, konsol hatası 0 | E47 |
| K4 | LFO: `sin` 1 Hz, dt = 1/60, 2 s → DFT 1,00 ± 0,02 Hz; değerler [0,1]; t=0'da 0,5; `square` görev oranı 0,50 ± 0,02; `saw` döngü içinde artan; `triangle` tepesi p=0,5; hız 1→4 Hz değişince `sin`'de ardışık kare farkı ≤ π·4·dt (sıçrama yok). E2e: `shape.x ← lfo` (2 Hz) çözülmüş seride 2,00 ± 0,10 Hz | U-LFO-1..5, E48 |
| K5 | Eşleme: smooth 0 → çıkış = girdi (birebir); eğriler uçlarda 0→0, 1→1, `ease-in(0,5)`=0,25, `ease-out(0,5)`=0,75, `ease-in-out(0,5)`=0,5 ve monoton; invert; `range` [a,b] ve a>b; hedef [min,max] kırpma; normalizasyon çıkış aralığıyla | U-SIG-1..6 |
| K6 | Yumuşatma: basamak yanıtı τ = smooth·smoothMaxSec'te %63,2 ± 1; 30 ve 120 fps arasında aynı anda fark ≤ %1 | U-SIG-7 |
| K7 | Topolojik sıra: `audio → lfo.rate → shape.x` zincirinde değer aynı karede yayılır (gecikme 0 kare); sıra yalnız nodes/connections değişince yeniden kurulur (sayaç) | U-SIG-8, U-SIG-9 |
| K8 | Store dokunulmaz: bağlı sahne 120 kare koşunca `store.state` referansı aynı, `history` uzunluğu aynı, otomatik kayıt yazımı 0 | U-SIG-10, E49 |
| K9 | Taban değer: bağlı parametreye `node.setParam` → store tabanı değişir, sinyal canlıyken çözülmüş değer sinyalden; `connection.remove` → ≤ 1 karede yeni taban; undo → yeniden bağlı | U-SIG-11, E50 |
| K10 | Undo/redo: `connection.add`/`setMap`/`remove` geri al/yinele sonrası ≤ 1 karede değerlendirme durumu izler (add geri alınınca taban); setMap'te yumuşatma sıfırlanır | U-SIG-12, E50 |
| K11 | Kaydet→aç: lfo + audio + shape + 2 bağlantı (biri smooth 0,3, `ease-in`, invert) → `serialize`/`parse`/`load` → bağlantılar derin eşit, kanonik bayt aynı; açılınca bağlama çalışır (LFO'lu parametre değişiyor); ses kendiliğinden başlamaz | U-SIG-13, E51 |
| K12 | Sinyal yok / izin reddi: kaynak seçilmemiş ses düğümüne bağlı parametre **tam taban**; `getUserMedia` `NotAllowedError` → `status 'denied'`, tek `warn`, yakalanmamış hata 0, konsol hatası 0, kare sayacı artmaya devam eder; sinyal düğümü `enabled:false` / hatalı → taban; sinyal geri gelince yumuşatma ilk örnekten başlar | U-SIG-14..16, U-AUD-5, E52 |
| K13 | Güvenlik: yüz elipsini örten, opaklığı sese bağlı beyaz şekilde yüz/gövde oranı ≤ 0,20 (tüm örneklerde); yalnız sinyal düğümlü sahnede projektör + önizleme tüm pikseller 0; şekilli sahnede 4 köşe 0 | E53 |
| K14 | Kurallar korunur: çift bağlama, döngü (lfo1.rate ← lfo2, lfo2.rate ← lfo1), bağlanamaz parametre (`shape.form`) `window.studio` üzerinden reddedilir, store değişmez | U-GRAPH (mevcut) + E50 |
| K15 | Electron mikrofon: izin işleyicisi `['audio']` evet; `['video']`, `['audio','video']`, boş hayır; check `audio` evet, `video` hayır. Sahte cihazla `useMic()` → ≤ 2 s `running`, `level` > 0 | U-EL-MIC-1..2, E54 |
| K16 | Öznitelikler (saf): 60 Hz sinüs → `bass` > `mid`, `treble`; 4 kHz → `treble` en büyük; sessizlik → tümü 0, NaN yok; fikstür örnekleriyle onset tepeleri 20 ± 1 / 10 s; `rmsOf` bilinen değer | U-AUD-1..4 |
| K17 | Bütçe: 100 bağlantılı değerlendirme kare başı p95 ≤ 0,5 ms (Node); ses `update` p95 ≤ 0,5 ms (tarayıcı, `performance.now`); ses açıkken kare sayısı açık değilkine göre ≥ %90 (aynı süre) | U-SIG-17, E55 |
| K18 | Çevrimdışı + katmanlar: ses koşusunda dış ağ isteği 0; `realtime-bpm-analyzer` `dependencies`'te tam sürüm; `core/signals` saf; operatörler ses kütüphanesini ve `legacy/`'yi içe aktarmaz; `frame.now` saniye (ardışık karelerde fark < 1) | U-STR-1..3, E55 |
| K19 | Regresyon: mevcut birim (279) ve e2e (41) yeşil | tüm koşu |

**Kullanıcı kontrolü (otomatik test edilemez):** gerçek mikrofonla müzikte bağlı şeklin ritimle değişmesi ve BPM'in
makul olması; dosyadan müzik çalınca hoparlörden duyulması; macOS'ta ilk mikrofon izni istemi (paketli `.app`,
Info.plist metni); Windows'ta mikrofon gizlilik ayarı kapalıyken `denied` ve uygulamanın sürmesi; görsel his
(yumuşatma/eğri değerlerinin beğenisi).

## 3. Test planı

**Birim (`test-engineer`, Vitest, Node):**
- U-SIG-1..6 `map.js`: normalizasyon, eğriler, invert, aralık (a>b), kırpma, smooth 0 birebir.
- U-SIG-7 yumuşatma basamak yanıtı, kare hızından bağımsızlık.
- U-SIG-8..9 `signalOrder`: zincir/elmas, aynı kare yayılım; önbellek sayacı.
- U-SIG-10..16 köprü + değerlendirici (sahte registry: sahte sinyal `read()` dizisi, sahte nesne `setParams` kaydı):
  store dokunulmaz, taban, remove/undo/redo, setMap sıfırlama, kaydet→aç bağlantı eşitliği, sinyal yok/devre dışı/
  hatalı → taban, `setParams` yalnız değişince ve donmuş.
- U-SIG-17 100 bağlantı / 50 düğüm, 1000 kare p95.
- U-LFO-1..5 dalga biçimleri, faz birikimi, hız değişimi, `validateManifest`.
- U-AUD-1..5 `features.js` (sentetik spektrum/sinüs, fikstür örnekleri `make-test-audio.mjs` `renderSamples` ile
  bellekte); `audio.js` sahte `mediaDevices` (reddeden) + sahte `AudioContext` → `denied`, `frame() === null`, tek
  `notify`.
- U-EL-MIC-1..2 `appUrl.js` `mediaTypesOk`/`mediaCheckOk` + izin işleyicisi.
- U-STR-1..3 yapı: `core/signals` saflığı, operatör içe aktarma sınırı, `deps` (tam sürüm).

**E2E (`e2e-verifier`, `test/e2e/signals.spec.js`, Chromium + Electron):**
E45 ses→opaklık 2 Hz (çözülmüş) · E46 piksel 2 Hz (önizleme) · E47 BPM 120 + beat (Electron üretim modu dahil) ·
E48 LFO→x 2 Hz · E49 store/geçmiş/otomatik kayıt dokunulmaz · E50 taban + undo/redo + kurallar · E51 kaydet→aç ·
E52 izin reddi (addInitScript ile `getUserMedia` reddi) + kaynaksız taban · E53 yüz koruma + siyah zemin ·
E54 Electron sahte mikrofon · E55 bütçe + ağ isteği 0. Hepsi `window.studio` üzerinden, DOM seçicisiz.

**Otomatik test edilemeyenler:** gerçek mikrofon/müzik, hoparlör çıkışı, macOS TCC istemi (paketli), Windows mikrofon
gizlilik ayarı, RTX 5070'te bütçe.

## 4. Kütüphane kararları (ADR-0012)

| Yetenek | Karar | Gerekçe |
|---|---|---|
| Eşleme, eğriler, topolojik sıra | sıfırdan | 4 polinom + Kahn; CATALOG "1€ / bezier sıfırdan" |
| Yumuşatma | sıfırdan, üstel | tek parametre (`smooth`); 1€ F7b'de el titremesiyle |
| Ses öznitelikleri | sıfırdan (`AnalyserNode` + F4 lab kodu) | meyda F4'te ret |
| BPM / kick | realtime-bpm-analyzer 6.3.1 | F4 D1'de seçildi (120 ± 0); yalnız üretim CSP'si doğrulanacak (T3 spike) |
| LFO | sıfırdan | önemsiz |

Yeni `lib-scout` ya da `lab/` denemesi yok.

## 5. Riskler

- **R1 worklet + CSP:** `?url` processor üretim derlemesinde `studio://` altında yüklenmezse → `processorUrl`'i
  `public/` altına kopyalayan postinstall adımı; o da olmazsa BPM/`beat` düşer, `onset` (kendi) kalır, K3 rapora açık.
- **R2 autoplay:** e2e'de `AudioContext` askıda kalabilir → test anahtarı; üründe kaynak her zaman kullanıcı eylemiyle
  başlar. Electron menüsünden gelen eylemde jest olduğu doğrulanacak.
- **R3 headless kare hızı:** Chromium headless ~30 fps; 2 Hz için yeterli (15 örnek/periyot). Piksel okuma (E46) yavaşsa
  örnek hızı ≥ 8/s şartıyla düşük çözünürlüklü önizlemeden okunur.
- **R4 ses saati ↔ kare saati kayması:** frekans ölçümü 5 s pencerede DFT ile, faz değil; tolerans buna göre.
- **R5 macOS paketli mikrofon:** Info.plist metni yoksa sessiz ret; kullanıcı kontrolü listesinde.
