# F9b-2 planı: Ses görselleştirici nesnesi (`audioViz`)

- **Dal:** `faz/09b2-ses-gorsellestirici`. **Kapsam:** ROADMAP F9b-2 (ADR-0026 çekirdek kesimi; yeni istek yok). Yalnız macOS (Windows Sonra).
- **Dayandığı ADR'ler:** 0006 (yüz koruma/siyah zemin), 0011 (mevcut tasarım dili; yeni ekran yok, panel şemadan otomatik üretilir, `/tasarim` atlanır),
  0012 (açık kaynak), 0016 (katman sınırı), 0018 (operatör sözleşmesi), 0019 §3 (ses sağlayıcısı), 0025, 0026 (hepsi Kabul).
  **ADR-0028 Kabul (2026-12-02).** Kullanıcı kararları: sessizde sessiz çizim, bar tabandan yukarı, radyal bar Sonra.
- **Süre:** ≈ 2,5 saat duvar saati (≈ 3,5 saat ajan emeği), tek kapı (ADR-0025). **Electron'a dokunulmaz** (`electron/**`, preload yok) → Electron e2e gerekmez.

## 1. Bugünkü durum (kod incelemesi)

- `core/inputs/audio.js`: tek `AudioContext` + `AnalyserNode` (`fftSize` 2048, `smoothingTimeConstant` 0). Her karede `compute()` zaten
  `getByteFrequencyData(bytes)` (1024 kutu, 0..255) ve `getFloatTimeDomainData(td)` (2048 örnek) çağırıyor; ama operatöre yalnız
  `frame()` skalerleri (`level, bass, mid, treble, flux, onset, beat, bpm`) çıkıyor. Ham diziler sağlayıcı içinde kalıyor.
- `main.js:417` `audio.update(frame)` her karede koşulsuz; sonra `bridge.update`. `bridge.js:200-202` `needs: ['audio']` olan **object** operatörüne de
  `ctx.inputs.audio` (= `audioView`: `{status, source, frame()}`) verir. Yani `needs: ['audio']` bir nesne operatörü bugün yazılabilir, yalnız ham veri eksik.
- Ses kaynağı (Mikrofon/Dosya/Kapalı) seçicisi Inspector'da yalnız `node.type === 'audio'` için kuruluyor (`inspector.js:328`). `audioViz` düğümünde seçici olmaz
  (kullanıcı ayrıca bir Ses düğümü eklemek zorunda kalır) → T54'te genelleştirilir.
- `line` operatörü: GPU `positionNode` şeridi, sinüs; ham veri almaz. Sinüs kalır, dokunulmaz.

## 2. Kararlar (plan)

1. **Veri yolu (A seçeneği, ADR-0028):** `AnalyserNode` tamponları → sağlayıcı `raw()` → `audioView.raw()` → `ctx.inputs.audio.raw()` → operatör.
   `raw()` = `null | { wave: Float32Array(fftSize), spectrum: Uint8Array(fftSize/2), sampleRate }`; diziler sağlayıcının mevcut tamponları (kopya yok, kare başı
   ek hesap yok), operatör için salt okunur, referans saklanmaz. `frame()`, `audio` sinyal operatörü, bağlama ve `testHooks.audioFrame` değişmez.
2. **Yeni operatör `audioViz`** (`kind: 'object'`, `needs: ['audio']`, ad "Ses görselleştirici", etiket `ses`, `görselleştirici`). Tek operatör, üç biçim:
   - `form` (enum): `wave` Dalga (kalın polyline şerit), `bars` Bar (dikdörtgen sütunlar), `circle` Daire (kapalı halka, yarıçap veriyle kayar). Varsayılan `bars`.
   - `data` (enum, gelişmiş): `auto` (wave → dalga formu, bars → spektrum, circle → spektrum), `waveform`, `spectrum`. Varsayılan `auto`.
   - Temel: `x, y` (konum), `width` (uzunluk; daire için çap), `height` (genlik / en yüksek bar), `thickness` (çizgi kalınlığı; barda en alçak bar yüksekliği),
     `color`, `gain` (kazanç). Gelişmiş: `rotation` (°), `bars` (bar sayısı), `smoothing` (spektrum yumuşatma; dalga formuna uygulanmaz), `data`. Sayısal olanlar `bindable`.
3. **Geometri CPU'da, dinamik `BufferAttribute`:** en çok ~2×(129) şerit köşesi ya da `maxBars`×4 bar köşesi; kare başı yeniden yazım ihmal edilebilir maliyet.
   Konum/döndürme `mesh.position/rotation`'da. Materyal `MeshBasicNodeMaterial`, `opacityNode = ctx.opacity`. Bar sayısı değişince geometri yeniden kurulmaz:
   `maxBars` için ayrılır, fazlası dejenere + `setDrawRange`. (Alternatif TSL `positionNode` + `DataTexture` yalnız birincil yol çalışmazsa; bkz. risk 1.)
4. **Biçimlendirme operatörün kendi klasöründe, saf (`layout.js`):** `binSpectrum` (log-frekans bantlama `fMin..fMax`, `sampleRate`'e göre, kutu başına ≥ 1 kutu, kısmi enerji `maks`),
   `sampleWave` (eşit aralıklı alt örnekleme), `smoothBars` (saldırı/bırakma, `dt`'ye bağlı üstel), `fillRibbon` / `fillBars` / `fillRing` (konum dizisini yerinde yazar, sonlu değer garantisi).
   Operatör `core/inputs`'u içe aktarmaz (ADR-0016 §2; ADR-0028'in gerekçesi).
5. **Ses yokken** (`raw()` null: kapalı/izin yok/hata): dalga düz çizgi, barlar `thickness` yüksekliğinde, halka sabit yarıçap; yani nesne yerleştirilebilir kalır, çökmez, NaN yok.
   (Kullanıcıya soru 1: sessizde hiç çizilmesin mi?)
6. **Ses kaynağı seçicisi:** Inspector'da `needs` içinde `audio` olan her düğümde (yalnız `audio` değil) mevcut Kaynak seçici kurulur (aynı kod, tek paylaşılan sağlayıcı).
7. **Config:** `operators/audioViz/config.js`: `order`, `maxBars`, `defaultBars`, `waveSegments`, `fMinHz`, `fMaxHz`, `barGap`, `curve` (spektrum üssü), `maxSmoothSec`, `ranges`, `defaults`, `forms`, `data`.
   Platform `config.inputs.audio`'ya yeni anahtar gerekmez.
8. **Yüz koruma / siyah zemin:** operatör yalnız kendi nesnesini çizer, `clearColor`/ışık yok; güvenlik bileşimi platformda, son geçiş (ADR-0006, `core/render/safety*` diff boş).

## 3. Dosya sahipliği (aynı dosyaya tek görev)

| Dosya | Görev |
|---|---|
| `studio/src/core/inputs/audio.js` (`raw`, `audioView.raw`), `studio/src/operators/types.js` (`OperatorInputs.audio.raw`), `studio/src/operators/README.md` (ses satırı), `studio/src/ui/panels/inspector.js` (kaynak seçici koşulu) | T54 |
| `studio/src/operators/audioViz/config.js`, `layout.js` (yeni, saf) | T55 |
| `studio/src/operators/audioViz/index.js`, `thumb.svg` (yeni) | T56 |
| `studio/test/unit/**` (aşağıda), `studio/test/e2e/audio-viz.spec.js`, `helpers/audio-viz.js`, `e2e.config.js` (`audioViz` bölümü) | T57, T58 |

`registry.js` değişmez (glob otomatik). `main.js`, `bridge.js`, `electron/**`, `core/render/**` değişmez.

## 4. Görevler ve sıra (≤ ~40 araç çağrısı; ADR-0025)

```
[ADR-0028 kullanıcı onayı]  ← T54 ve T56'nın önkoşulu
T54 raw() + audioView.raw + tip + README + Inspector kaynak seçici koşulu          (studio-dev, 30 dk)      [bloklu: ADR-0028]
T55 audioViz config.js + layout.js (saf: binSpectrum, sampleWave, smoothBars,
    fillRibbon/Bars/Ring)                                                           (operator-author, 30 dk) [T54 ile paralel; bloklu değil]
T56 audioViz index.js + thumb.svg: manifest, dinamik geometri, malzeme, update,
    stats; ilk adım: dinamik BufferAttribute WebGPU'da çiziliyor mu (küçük deneme)   (operator-author, 35 dk)   ← T54 (raw sözleşmesi), T55  [bloklu: ADR-0028]
T57 birim testleri                                                                  (test-engineer, 40 dk)   ← T54–T56 (T55 saf testleri T56'dan önce yazılabilir)
T58 e2e Chromium E129–E136 + yardımcı (tek koşu, sonra yalnız düşen test)           (e2e-verifier, 45 dk)    ← T57
```
Kodlayan görev 3 (T54–T56), `designer` gerekmez (yeni ekran/CSS yok; çizim `thumb.svg` 200x96, mevcut kart stili). T54 ve T55 paralel; T56 ikisinden sonra.
**Sözleşme (T54 ile T56 arası sabit):** `ctx.inputs.audio.raw()` → `null | { wave: Float32Array, spectrum: Uint8Array, sampleRate: number }`; `ctx.inputs.audio.frame()` aynen.

## 5. Kabul kriterleri (K98–K120)

**Veri yolu (T54)**
- **K98** `raw()`: sağlayıcı `running` değilken `null`; `running` iken `wave.length === fftSize (2048)`, `spectrum.length === fftSize/2 (1024)`, `sampleRate` > 0; ardışık iki karede aynı dizi
  nesneleri (ayırma yok); sahte analizörle verilen değerler dizilere yansır. `frame()` anahtarları değişmedi: `level, bass, mid, treble, flux, onset, beat, bpm`.
- **K99** `audioView(provider)` donmuş, `raw` var; `useMic/useFile/stop/dispose/subscribe` yok (kaynağı operatör değiştiremez). Sağlayıcı `update()` p95 süresi F7 eşiğini aşmaz (ek hesap yok).
- **K100** Inspector: `needs` içinde `audio` olan her düğümde (Ses ve Ses görselleştirici) "Kaynak" segmenti (`[data-param="$source"]`) görünür ve çalışır; ses dışı nesnede (Şekil) yok.

**Operatör (T55, T56)**
- **K101** Manifest `validateManifest`'ten geçer, `registryErrors` boş, `kind: 'object'`, `needs: ['audio']`, `opacity` tanımlı değil, `form` seçenekleri `wave|bars|circle`, varsayılanlar aralıkta;
  Kütüphane kartı görünür, "Sahneye ekle" 1 düğüm ekler ve ≤ 2 karede çizilir.
- **K102** `binSpectrum`: N bar çıkarır, her biri [0,1]; 48 kHz'de yalnız 1 kHz'lik kutu dolu iken en yüksek bar, merkez frekansı 1 kHz'i içeren bar; barların merkez frekansları artan ve
  `fMinHz..fMaxHz` içinde; boş/sıfır dizi → hepsi 0; `sampleRate` ≠ 48 kHz için de sonlu.
- **K103** `sampleWave`: N noktaya eşit aralıkla indirger, değerler [-1,1] kırpılı; sıfır dizi → hepsi 0; N > kaynak uzunluğu güvenli.
- **K104** `fillRibbon/fillBars/fillRing`: köşe/indeks sayıları beklenen (şerit `2(N+1)`, bar `4·bars`, halka kapalı: ilk ve son kesit çakışık), hiçbir değer NaN/Infinity (giriş NaN'ı dahil), `bars > maxBars` kırpılır,
  `thickness`/`height`/`width` 0'da dejenere ama sonlu.
- **K105** `smoothBars`: `smoothing = 0` → çıktı = girdi; yükselen girdide saldırı, düşende bırakma; iki `dt/2` adımı ≈ bir `dt` adımı (≤ 1e-3); `dt = 0` durumu bozmaz.
- **K106** `raw() === null` iken (ses kapalı): üç biçimde de çizilir (lit piksel > 0, köşe yamaları 0), NaN yok, çökme/konsol hatası yok; `stats()` "Ses: kapalı" bildirir.
- **K107** `dispose()` geometri ve materyali bırakır (dispose sayacı 1/1); yeniden `create` sızıntısız; `setParams(changed)` yalnız değişen anahtarı uygular (`form` değişince tam yeniden doldurma, tek karede).

**Çıktı ve render (e2e)**
- **K108** Üç biçimde de dört köşe yaması (0,0,0) (`cornerMax = 0`), saf siyah zemin korunur (`blackCheck`): ses çalarken ve kapalıyken.
- **K109** Dalga, sahte ses `bas-2hz.wav` çalarken (`audioFrame().level` ≥ 0,2, vuruş karesi): lit bbox yüksekliği sessiz kareninkinin ≥ 3 katı; iki kare arası `maxDiff` > 32/255 (piksel değişiyor).
- **K110** Bar, aynı sesle: bar bölgesinin sol yarısında (düşük frekans, 60 Hz taşıyıcı) lit piksel sağ yarının ≥ 3 katı; kaynak `stop()` olunca lit piksel ≥ %70 azalır (barlar `thickness`'e iner).
- **K111** Daire: lit bbox merkezi `(x, y)` konumuna ±2 px; vuruş karesinde halkanın yarıçap sapması (lit piksellerin merkeze uzaklık standart sapması) sessizdekinin ≥ 2 katı; halka dışında lit yok (bbox + `thickness` dışı = 0).
- **K112** Parametreler çıktıya yansır: `x/y` +0,3 → lit ağırlık merkezi beklenen px kaymasına ±2 px (`centroidShiftPx`); `rotation` 90° (dalga) → lit bbox en/boy yer değiştirir (±%10); `thickness` 2× → lit piksel ≥ 1,6×;
  `color #ff0000` → lit piksellerde R > 200, G,B < 40; `width` 2× → lit bbox genişliği 2× ±%10.
- **K113** `opacity 0,5` → lit piksel parlaklığı tam opaklığın ≈ yarısı (±%12; mevcut opaklık e2e'siyle aynı yöntem).
- **K114** Yüz koruma: dalga/bar yüz elipsini kesecek biçimde konulduğunda elips çekirdeği içi parlaklık çıktı dışı bölgeye göre mevcut eşikle kısılır (`faceBodyRatio`, `e2e.thresholds.face`); `core/render/safety*` diff'i boş;
  operatör kapatma yolu yok (K ailesi 22 yeşil kalır).
- **K115** Bağlama: `audio.bass → audioViz.thickness` bağlıyken vuruşta kalınlık (lit piksel) tabanın ≥ 1,3 katına çıkar, sinyal kalkınca tabana döner (mevcut sinyal e2e kalıbı).
- **K116** Kaydet → aç: `audioViz` düğümü parametreleriyle geri gelir; ses kaynağı/dizi proje dosyasına yazılmaz (`serialize` içinde `wave/spectrum/raw` yok); undo ile ekleme/silme tek adım.
- **K117** Performans: `audioViz` × 3 (dalga 128 nokta, bar 128, daire) + ses çalarken önizleme ≥ 55 FPS (Chromium headless, `metrics` yardımcısı, ≥ 300 kare); `update` yolunda kare başı tipli dizi ayırma yok (birim yapı testi).
- **K118** Yapı: `operators/audioViz/**` `platform|ui|core/inputs|legacy` içe aktarmaz, renk sabiti yok (K11), sayı `config.js`'te; `package.json` bağımlılık diff'i boş; `electron/**`, `preload.cjs`, `core/render/**`, `core/graph/**` diff'i boş (T54 yalnız `core/inputs/audio.js`, `operators/types.js`, `operators/README.md`, `ui/panels/inspector.js`).
- **K119** Regresyon: mevcut `audio` sinyal operatörü ve `signals.spec.js` (E-sinyal ailesi), `operators-signal`, `audio.test.js`, `features.test.js` değişmeden yeşil.

**Kullanıcı kontrolü** (otomatik değil; macOS)
- **K120** Gerçek mikrofon/müzikle görünüm beğenisi: tepki gecikmesi, bar sayısı/aralığı, renk, kalınlık, daire boyutu, yumuşatma hissi; sessizde çizgi/bar görünümü (soru 1); projektörde (gerçek çıkış) okunabilirlik. Windows Sonra.

## 6. Test planı

**Birim (Vitest; T57, `test-engineer`)**
| Dosya | Kapsar |
|---|---|
| `test/unit/inputs/audio.test.js` (ek) | K98 `raw()` null/boyut/aynı referans, `frame()` anahtarları; K99 `audioView` yüzeyi |
| `test/unit/operators-audioviz-layout.test.js` (yeni, Node) | K102 `binSpectrum` (1 kHz tek kutu, sınırlar, `sampleRate` varyasyonu), K103 `sampleWave`, K104 `fill*` sayıları/NaN/kırpma, K105 `smoothBars` |
| `test/unit/operators-audioviz.test.js` (yeni; sahte `ctx.inputs.audio`, WebGPU'suz) | K101 manifest/registry, K106 `raw` null ile `update` NaN'sız, K107 `dispose`/`setParams(changed)`, `stats()` |
| `test/unit/ui/inspector-audio-source.test.js` (yeni, fake-dom) | K100 `needs audio` → seçici var, Şekil'de yok |
| `test/unit/structure-f9b2.test.js` (yeni) | K117 `update` yolunda tipli dizi ayırma yok (tarama), K118 import sınırı, renk sabiti, bağımlılık/electron/render diff koruması, K119 `audio` operatörü/`frame()` anahtarları |

**e2e (T58, Chromium; E129'dan; sahte ses `bas-2hz.wav` `useFixture`, `--autoplay-policy` bayrakları mevcut)**
| No | Kapsar |
|---|---|
| E129 | Üç biçim, ses kapalı: çizilir, köşe yaması 0, NaN/konsol hatası yok, `stats` "kapalı" (K106, K108) |
| E130 | Dalga + sahte ses: vuruş vs sessiz bbox ≥ 3×, `maxDiff` > 32 (K109, K108) |
| E131 | Bar + sahte ses: sol/sağ lit oranı ≥ 3×, `stop()` sonrası ≥ %70 düşüş (K110) |
| E132 | Daire + sahte ses: merkez ±2 px, yarıçap sapması ≥ 2×, dış bölge 0 (K111) |
| E133 | Parametreler: konum, rotasyon, kalınlık, renk, genişlik, opaklık (K112, K113) |
| E134 | Yüz koruma: elips üstünde dalga/bar kısılır (K114) |
| E135 | Kütüphane → ekle, Inspector Kaynak seçici, `audio.bass → thickness` bağlama, kaydet/aç, undo (K100, K101, K115, K116) |
| E136 | FPS ≥ 55, 3 örnek (K117) |
Dosya: `test/e2e/audio-viz.spec.js` (yeni) + `test/e2e/helpers/audio-viz.js` (yeni; `useFixture`, `sampleFrames`, `litCentroid`, `centroidShiftPx` yeniden kullanılır) + `e2e.config.js` `audioViz` eşikleri. Sahte ses WAV'ı mevcut
(60 Hz darbe, 2 Hz, 150 ms): vuruş karesi `test.audioFrame().level` ile senkronlanır (sabit bekleme yok). **Electron projesi: gerekmez.** Tam Chromium koşusu bir kez, sonra yalnız düşen test.

**Otomatik test edilemeyenler:** gerçek mikrofon ve müzikle görünüm (K120), gerçek projektör, gerçek hoparlör gecikmesi, Windows (Sonra).

## 7. Kütüphane adayları (ADR-0012)

Yok, `lab/` denemesi gerekmez. Yerleşik Web Audio `AnalyserNode` zaten kullanılıyor ve ham veri verir; görselleştirme için yeni bağımlılık eklemek bakım ve paket boyutu yükü getirir, dalga/bar/halka düz
geometridir. MilkDrop türü ön ayar kütüphaneleri (ör. butterchurn) kapsam dışı: farklı bir yetenek, shader/ön ayar kütüphanesi; F10 (Sonra) değerlendirmesine adaydır (lib-scout orada). `lib-scout` görevi yok.

## 8. Riskler ve doğrulanacaklar

1. **Dinamik `BufferAttribute` WebGPU'da** (`DynamicDrawUsage` + `needsUpdate`, three 0.181 WebGPURenderer): **doğrulanacak** (T56 ilk adımı, küçük deneme; `node_modules/three` `.d.ts`/örnekler). Yedek: sabit şerit geometri +
   TSL `positionNode` içinde `DataTexture`/`storage` örneklemesi (vertex stage texture okuması ayrıca doğrulanır). Yol seçimi plan ve K kriterlerini değiştirmez.
2. **ADR-0028 onayı:** onaylanmazsa seçenek B (`frame()` içine) ya da operatörün kendi analizörü (C, reddedilmişti) gerekir; plan T54/T56 yeniden yazılır. Bu yüzden T55 saf ve bağımsız tutuldu.
3. **Tampon ömrü:** `raw()` dizileri sağlayıcıda kaynak değişince (`useFile`/`useMic` → `bytes`/`td` yeniden ayrılır) değişir; operatör referans saklamaz, her karede `raw()` çağırır (ADR-0028 doğrulanacak maddesi, K98).
4. **Çoklu örnek:** aynı tamponu okurlar (salt okunur); yumuşatma durumu örnek başına. Bir operatör diziyi değiştirirse diğerleri bozulur: yasak ve birim testi (`Object.freeze` tipli dizide işe yaramaz; kod taraması).
5. **Spektrum görünümü:** 60 Hz bas taşıyıcı sahte sesi sol barları doldurur; gerçek müzikte `fMinHz/fMaxHz/curve` ayarı beğeniye bağlı (K120); config'ten ayarlanır, kodu değiştirmez.
6. **Çıktı pencerelerinde `raw()`:** çıktı penceresi ayrı sayfa değil, aynı renderer'dan akıyorsa sorun yok (F5 mimarisi); ayrıysa ses sağlayıcısı yalnız ana pencerede → **doğrulanacak** (T58 E129'da çıktı görünümü pikseli bakılır).
7. **Kaynak kendiliğinden başlamaz** (ADR-0019 §3): kullanıcı Kaynak'ı seçmezse nesne sessiz çizimde kalır (K106); Inspector durum metni bunu söyler.
8. **Sorular (bloklamaz):** (1) Ses yokken hiçbir şey çizilmesin mi (öneri değil; plan: yerleştirilebilirlik için sessiz çizim)? (2) Bar yönü: tabandan yukarı (plan) mi, merkezden iki yana mı?
   (3) Daire için radyal bar biçimi ister misiniz (Sonra'ya yazılır; plan: yalnız halka).
