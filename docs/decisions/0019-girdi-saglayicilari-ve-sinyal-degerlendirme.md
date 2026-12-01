# 0019: Girdi sağlayıcıları ve sinyal değerlendirme

- **Durum:** Kabul (2026-12-01; kullanıcının gece verdiği özerk karar yetkisiyle, sabah teyit edilecek)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0006, ADR-0012, ADR-0016, ADR-0017, ADR-0018, ROADMAP F7, `docs/phases/F7-plan.md`,
  `docs/phases/F4-rapor.md` (D1 ses), `docs/libraries/CATALOG.md` "F4 sonuçları"

## Bağlam

ADR-0017 bağlantıyı tanımladı (`map: { range, smooth, curve, invert }`, döngü ve çift bağlama yasağı, "değerlendirme
sırası topolojik") ama değerlendirmenin nerede çalıştığını, sonucun nerede tutulduğunu ve sinyal yokken ne olacağını
bırakmadı. ADR-0018 `needs: ['audio']` alanını ve `setParams(params)`'ın "F7'den sonra bağlama uygulanmış" değer
alacağını söyledi, ama ses girdisinin operatöre hangi API ile geldiğini bırakmadı. F4 D1: `AnalyserNode` + kendi
öznitelikler (meyda ret), vuruş realtime-bpm-analyzer 6.3.1 (AudioWorklet; 2 Hz bas → 120 BPM, `kick` olayı var).
Kısıtlar: değerlendirme her kare (60/120 Hz) çalışır, undo geçmişini ve otomatik kaydı kirletmemeli; mikrofon izni
reddedilebilir; üretim CSP'si `script-src 'self'` (blob: worklet yasak); Electron izin işleyicisi şu an mikrofonu
reddediyor (F3/F5 tabanı); çekirdek platformu içe aktarmaz (ADR-0016).

## Seçenekler

### A. Çözülmüş değerler yalnız köprüde (render tarafı), girdiler paylaşılan sağlayıcıdan `ctx.inputs` ile
Store yalnız taban değeri tutar; köprü her kare sinyalleri topolojik sırada değerlendirir, bağlantıları eşler,
`setParams`'a çözülmüş kopyayı verir. Ses tek bir sağlayıcıda (tek `AudioContext`, tek analiz), operatörler okur.
- Artı: Geçmiş/otomatik kayıt etkilenmez; kare başı komut yok; taban değer Inspector'da kalır (TD davranışı).
- Eksi: "Şu anki değer" store'da görünmez; arayüz (F6) köprüden okumak zorunda.

### B. Çözülmüş değerleri store'a kare başı yazmak (geçmiş dışı komut)
- Artı: Tek doğruluk kaynağı.
- Eksi: 60–120 Hz immer yaması ve abone tetiklemesi; otomatik kayıt ve undo dışlama kuralları karmaşıklaşır.

### C. Her ses operatörü kendi `AudioContext`'ini ve mikrofonunu açar
- Artı: Sağlayıcı katmanı yok.
- Eksi: N düğüm = N izin isteği, N worklet, N kat CPU; kaynak seçimi (mikrofon/dosya) düğüm başına dağılır.

## Karar

**A.**

### 1. Değerlendirme (`src/core/signals/`, SAF: three/DOM/platform yok)
- **Taban değer:** `node.params` (store) her zaman tabandır. Çözülmüş değer yalnız köprüde yaşar; değerlendirme
  hiçbir komut göndermez, geçmişe ve otomatik kayda girmez.
- **Sıra:** sinyal düğümleri ADR-0017 kenarlarıyla (kaynak → sinyal hedef) Kahn topolojik sırasında; sıra yalnız
  `state.nodes` ya da `state.connections` referansı değişince yeniden kurulur. Kare: ses sağlayıcısı `update` →
  sinyaller (topolojik: girdi bağlantılarını çöz → `setParams(çözülmüş, changed)` → `update` → `read`) → nesneler
  (bağlantıları çöz → `setParams` → `update`) → render → güvenlik bileşimi. Zincir aynı karede yayılır (bir kare
  gecikme yok).
- **Eşleme** (bağlantı başına, sırayla): `t = clamp((v − out.min) / (out.max − out.min), 0, 1)` (çıkış aralığı
  manifestin `outputs`'undan) → **yumuşatma** `s += (t − s)·(1 − e^(−dt/τ))`, `τ = smooth × config.signals.smoothMaxSec`,
  `smooth = 0` → geçiş yok (üstel tek kutuplu, kare hızından bağımsız) → **eğri** (`config.connection.curves`:
  `linear`, `ease-in` t², `ease-out` 1−(1−t)², `ease-in-out` smoothstep) → **ters** `1 − c` → **aralık**
  `a + (b − a)·c` (`range` hedef parametre biriminde; `a > b` geçerli) → hedef belirtimin `[min, max]`'ına kırpma.
  1€ filtresi bu turda yok; el/poz (F7b) ile gelir.
- **Sinyal yok → taban değer:** kaynak düğüm `enabled: false`, eksik operatör, hatalı (`error`), henüz hazır değil ya
  da `read()` `null` / ilgili çıkış sonlu değil → hedef parametre taban değerini alır ve o bağlantının yumuşatma
  durumu sıfırlanır (sinyal geri gelince sıçrayarak değil, ilk örnekten başlar).
- **Yumuşatma durumu** bağlantı başınadır; `connection.add`, `connection.setMap`, `load` ile sıfırlanır.
- **`setParams` sözleşmesi korunur:** çözülmüş değer değişmediyse çağrılmaz; `changed` yalnız değişen anahtarlar;
  nesne donmuştur. Bağlı parametre Inspector'da (taban) değiştirilirse sinyal canlıyken çıktı değişmez, bağlantı
  kalkınca yeni taban görünür.

### 2. ADR-0018 sözleşmesine ekler (karar değişmez, boşluk doldurulur)
- `signal` örneğinin `read()` dönüşü `null` olabilir ("şu an sinyal yok"); tek tek çıkışlar da sonlu olmayabilir.
- `frame.now` **saniyedir** (types.js ile aynı; F5 kodunda ms gidiyordu, F7'de düzeltilir). Faz biriktiren
  operatörler `dt` kullanır.
- `needs` içinde `'audio'` olan operatörün `ctx`'ine `inputs.audio` girer; istemeyene girmez.

### 3. Ses sağlayıcısı (`src/core/inputs/audio.js` + saf `features.js`)
```
ctx.inputs.audio = {
  status,                 // 'off' | 'starting' | 'running' | 'denied' | 'error'
  source,                 // 'none' | 'mic' | 'file'
  frame(),                // → null (running değilse) | donmuş { level, bass, mid, treble, flux, onset, beat, bpm }
}                         //   hepsi 0..1, bpm BPM (0 = henüz yok); kare başına bir kez hesaplanır, tüm düğümler paylaşır
studio.inputs.audio = {   // kullanıcı/kabuk/test denetimi (window.studio; test kancası değil)
  useMic(), useFile(arrayBuffer | File), stop(), status, source, bpm,
}
```
- Tek `AudioContext` (cihaz örnek hızı), tek `AnalyserNode` (`smoothingTimeConstant` 0; yumuşatma bağlamada), tek
  realtime-bpm-analyzer. Öznitelikler kendi kodumuz (F4 `lab/ses/analiz.js`'ten kopyalanıp uyarlanır, legacy içe
  aktarılmaz): RMS seviye, bant enerjileri (`config.inputs.audio.bands` Hz), spektral flux, onset (flux + uyarlanır
  eşik, zarf), `beat` = kütüphanenin `kick` olayı → üstel sönen zarf, `bpm` = `reading`/`locked` değeri. Sayılar
  `config.inputs.audio`'da.
- **Kaynak seçimi proje durumunda değildir** (ADR-0017 §1: kurulum ayarı). Açılışta ve proje yüklemede ses kendiliğinden
  açılmaz; kullanıcı eylemi (`useMic`/`useFile`) gerekir. Bu yüzden ses düğümlü proje açılınca bağlı parametreler
  taban değerdedir.
- Dosya: `<input type=file>` ya da bayt → `decodeAudioData` → döngüde `AudioBufferSourceNode`; hoparlöre gider
  (`config.inputs.audio.monitorFile`). Mikrofon hoparlöre hiç gitmez (geri besleme). Dosya yolu renderer'a gelmez
  (ADR-0016).
- **İzin reddi / cihaz yok:** `status: 'denied'` ya da `'error'`, bir kez `notify('warn')`, `frame()` `null` →
  bağlı parametreler taban değer; uygulama ve kare döngüsü sürer, yakalanmamış hata yok.
- **Worklet yükleme:** `processorUrl` her zaman Vite `realtime-bpm-analyzer/processor?url` ile yerel dosya ('self');
  `blob:` kullanılmaz (üretim CSP'si `script-src 'self'`). Çevrimdışı, ağ çağrısı yok.
- `realtime-bpm-analyzer` `dependencies`'e tam sürüm (6.3.1) taşınır. web-audio-beat-detector bu turda girmez
  (dosyanın tamamından BPM gerekmiyor; canlı çalan dosyada aynı analiz yeter).

### 4. Platform ve Electron
- Ses web API'siyle (getUserMedia, Web Audio) renderer'da çalışır; platform adaptörü yüzü değişmez. `main.js`
  sağlayıcıyı `navigator.mediaDevices` ve `notify` enjekte ederek kurar (Vitest'te sahteleri verilir).
- Electron izin işleyicisi: `media` yalnız `mediaTypes` tamamen `['audio']` ise ve uygulama origin'indense evet;
  video (kamera) F8'e kadar hayır. `setPermissionCheckHandler`'da `mediaType === 'audio'` evet.
- macOS paketi: `extendInfo.NSMicrophoneUsageDescription` (Türkçe metin) eklenir.

### 5. Katmanlar
`core/signals/` SAF (graph gibi; yapı testi zorlar). `core/inputs/` Web Audio kullanır, `platform/` ve `ui/`'ı içe
aktarmaz. Operatörler ses kütüphanesini içe aktarmaz; yalnız `ctx.inputs.audio` okur.

## Sonuçlar

- Kolaylaşan: Bağlama geçmişi ve otomatik kaydı kirletmez; bir ses kaynağı tüm düğümleri besler; izin reddi tek yerde
  ele alınır; el/poz (F7b) aynı `ctx.inputs` kalıbına `hand`/`pose` olarak eklenir.
- Zorlaşan: F6 Inspector "canlı değer" göstermek için köprüden okuma API'si ister (`bridge.resolved(id)`); kaynak
  seçimi arayüzü (F6 tasarımı) gelene kadar teknik kabukta.
- Etkilenen: `core/render/bridge.js`, `core/render/index.js` (`now` saniye), `main.js`, `config.js`, `operators/`
  (`lfo`, `audio`), `electron/main.js` + `lib/appUrl.js` (izin), `electron-builder.config.mjs`, `package.json`.
- Doğrulanacaklar: realtime-bpm-analyzer worklet'inin `?url` ile üretim derlemesinde ve `studio://` (standard + secure)
  altında CSP'ye takılmadan yüklenmesi; Electron 45'te `getUserMedia({audio})` için izin isteğinin `mediaTypes:
  ['audio']` ile geldiği; macOS'ta paketli uygulamanın mikrofon TCC istemini göstermesi (Info.plist metniyle);
  Windows mikrofon gizlilik ayarı kapalıyken `NotAllowedError`/`NotReadableError` ayrımı; headless Chromium'da
  `--autoplay-policy=no-user-gesture-required` olmadan `AudioContext`'in askıda kalması (test anahtarı gerekir).
