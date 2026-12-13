# 0041: Lirik girdisi (Spotify çalan şarkı + zamanlı sözler → metin ve sinyal)

- **Durum:** Kabul (özerk yetkiyle yazıldı; Emre teyit etti 2026-12-13)
- **Tarih:** 2026-12-13
- **İlgili:** ADR-0006 (çevrimdışı), ADR-0009 (platformsuz kabuk komutu yok), ADR-0016 (ana süreç / renderer sınırı),
  ADR-0017 (proje dosyası, sürüm), ADR-0018 (operatör sözleşmesi), ADR-0019 (girdi sağlayıcıları, sinyaller sayı taşır),
  ADR-0026 (çekirdek; Emre'nin açık isteğiyle öne alındı), ADR-0033 (lisans: kod kopyalanmaz), ROADMAP F18

## Bağlam

Emre (2026-12-13): Spotify'da çalan şarkının sözleri sahneye girsin. TouchDesigner eklentisi IsaacSante/spotify-td'den
esinlenme (lisanssız: **kod kopyalanmaz**, ADR-0033; yalnız fikir). İstenen: (a) o anki satır bir metin nesnesinde,
kelimeler tek tek belirir; (b) satır değişince "Satır" tetiği (her parametreye bağlanabilir); (c) şarkı/sanatçı adı bir
metin nesnesinde; (d) metin kutusu rahat düzenlensin (kelime sınırı, satır bölme, en çok karakter/kelime, kaydırma
genişliği, hizalama).

Mevcut durum: `text` operatörü (`operators/text`) yalnız sabit `text`, `font`, `size`, `x/y`, `rotation`, `color`,
`align` taşıyor; satır aralığı, harf aralığı, satır bölme yok. Sinyaller sayı taşır (ADR-0019); metin grafa girmez.
Girdi sağlayıcıları `ctx.inputs.<ad>` ile `needs` üzerinden operatöre gelir (ses: `core/inputs/audio.js`).

Doğrulanmış teknik bulgular (macOS, 2026-12-13):
- **Spotify 1.3.13 AppleScript** çalışır: `player state`, `name/artist/album/duration of current track` (ms),
  `player position` (sn; yerel ayarla ondalık virgül döndü: `"201,688995361328"`). Bilinen kusurlar: crossfade'de konum
  ~2 sn sapabilir; Spotify Connect'te başka cihazda ad boş dönebilir. `tell application "Spotify"` kapalıysa onu **açar**.
  İlk kullanımda macOS "Otomasyon" izni sorar.
- **LRCLIB** (lrclib.net, sunucu MIT, anahtarsız): `GET /api/get?track_name&artist_name&album_name&duration` →
  `syncedLyrics` (`[mm:ss.xx] metin`), `plainLyrics`, `instrumental`, `hasWordSync` (nadiren true; kelime zamanı
  `lyricsfile` YAML'ında). Hız sınırı ~45-90 istek/dk, kendini User-Agent ile tanıt, 429'da `Retry-After`.
- Kelime zamanı çoğunlukla yok: satır süresi = sonraki satırın başı − bu satırın başı; kelimeler bu aralığa ağırlıkla
  dağıtılabilir (eklenti yalnız tahmin eder; biz satır sonunu biliyoruz).

Kısıt: ADR-0006 "çalışma anında CDN yok, çevrimdışı". Lirik doğası gereği ağdan gelir.

## Seçenekler

### A. Ana süreç Spotify'ı AppleScript ile yoklar, lirik LRCLIB'den ana süreçte çekilir ve diske önbelleklenir; renderer yalnız IPC ile sonuç alır
- Artı: Ağ ve işletim sistemi erişimi tek yerde (ADR-0016); CSP `connect-src` değişmez; önbellekle canlıda ağ gerekmez;
  Spotify'a kurulum yok (çalışan istemci yeter, hesap/Premium/geliştirici kaydı yok).
- Eksi: macOS'a özgü (Windows SMTC "Sonra"); AppleScript yoklaması ~1 Hz, konum aradaki süre tahminle sürülür.

### B. Spotify Web API (`/me/player`)
- Eksi: Premium + geliştirici kaydı + OAuth, `progress_ms` ~1 sn jitter, ağ şart. **Reddedildi.**

### C. CDP (`--remote-debugging-port` ile Spotify'a bağlanıp DOM okumak; eklentinin yolu)
- Eksi: Spotify'ı kapatıp yeniden açar, DOM kırılgan, Spotify kullanım şartları riski. **Reddedildi.**

### D. Renderer'dan `fetch` ile LRCLIB
- Eksi: CSP gevşer, çevrimdışı kuralı renderer'a sızar, önbellek renderer'da (IndexedDB) dağılır. **Reddedildi.**

### Metni grafa taşıma (A seçildikten sonra alt seçenekler)
- **M1. Metin sinyal olarak** (grafa `string` taşı): ADR-0019 "sinyaller sayı taşır"ı ve şemayı/eşlemeyi yıkar. Reddedildi.
- **M2. `lirik` sinyal operatörü (yalnız sayısal çıkış) + `text` operatörüne metin kaynağı parametresi; metin sağlayıcıdan
  doğrudan okunur.** Seçildi.

## Karar

**A + M2.** (1) **Ana süreç** (`electron/lib/lyrics.js`, saf mantık + enjekte edilen `exec`/`fetch`/dosya sistemi): macOS'ta
`child_process.execFile('osascript', ['-e', betik])` ile (kabuk yok, ADR-0009) çalan şarkıyı okur; önce `pgrep -x Spotify`
ile süreç var mı bakar, **yoksa AppleScript çalıştırmaz** (Spotify'ı açmaz); konumu tamsayı ms olarak ister (yerel ayar
virgülü yedek olarak ayrıştırılır); Otomasyon izni reddi (`-1743`) ayrı durumdur. Yeni şarkı ilk görüldüğünde LRCLIB
(`/api/get`, User-Agent `Playground-Studio/<sürüm>`, zaman aşımı, 429 `Retry-After` uyumu, dakikada en çok `config` kadar
istek) çağrılır; yanıt `userData/lirik/<sha1(sanatçı|ad|albüm|süre)>.json` olarak **önbelleklenir** (bulunamayan/instrumental
de kısa/uzun TTL ile; ağ hatası kısa TTL). **ADR-0006 ile ilişki:** lirik *isteğe bağlı bir girdidir*, çekirdek akış ona
bağlı değildir; ağ yalnız **yeni bir şarkı ilk kez görüldüğünde** ve yalnız ana süreçten kullanılır; önbellekteki şarkıda ve
ağ yokken uygulama sessizce önbelleğe düşer, önbellek de yoksa durum `noLyrics` olur (metin boş, sinyal `null`,
uyarı yok, kare döngüsü etkilenmez). Çalışma anında CDN yok; renderer'a hiçbir ağ izni verilmez. (2) **Renderer sağlayıcısı**
`core/inputs/lyrics.js` (`ctx.inputs.lyrics`, `needs: ['lyrics']`): IPC ile ~1 Hz konumu alır, aradaki süreyi kendi saatiyle
sürer (osascript gecikmesini orta nokta ile dengeler, sapma eşiğinde sıçrar yoksa yumuşak yakınsar), saf `core/lyrics/`
(LRC ayrıştırma, satır bulma, kelime zamanı dağıtma: ağırlık = Türkçe/ünlü grubu sayısı, satır sonu = sonraki satırın başı
− pay, uzun boşlukta üst sınır) üzerinden `frame()` verir (çalıyor, şarkı/sanatçı/albüm, satır no/metin/kelimeler,
satır ve kelime ilerlemesi, satırdan beri geçen süre). Sağlayıcı yalnız **tüketici varken** yoklar (`use(true/false)`);
böylece ses gibi kendiliğinden değil, metin nesnesi kaynak seçince ya da `lirik` düğümü eklenince devreye girer ve
Otomasyon izni o zaman sorulur. Ayarlar'da genel açma/kapama ve zaman kaydırması (ms; Bluetooth/crossfade ayarı: kurulum
ayarıdır, proje dosyasına girmez, ADR-0017 §1) vardır. (3) **`lirik` sinyal operatörü** (ADR-0019 sinyal türü): çıkışlar
sayısal `satir` (satır değişince 1'e fırlayıp `sonum` saniyede sönen tetik zarfı), `kelime` (aynı, kelime başına),
`satirIlerleme` (0-1), `sarkiIlerleme` (0-1), `caliyor` (0/1); lirik yok/çalmıyor → `read()` `null` (bağlı parametre taban
değerde, ADR-0019 §1). (4) **`text` operatörü**: yeni parametre `source` (`sabit` varsayılan | `satir` | `sarki` |
`sanatci` | `sarkiSanatci`) + `reveal` (`tum` varsayılan | `kelime`: satırın kelimeleri zamanında tek tek açılır; yerleşim
tam satıra göre sabit kalır, gizli kelimeler yer tutar) + düzenleme parametreleri (`maxChars`, `maxWords` satır başına,
`wrapWidth` dünya birimi, `lineHeight`, `letterSpacing`, `case`; mevcut `align` korunur). Kelime sınırı hiçbir zaman
bölünmez; satır bölme açgözlüdür ve son satırda tek kelime kalmasın diye dengelenir. `source: 'sabit'` iken davranış ve
dosya bayt bayt eskisi gibidir. Yeni parametreler manifest varsayılanıyla geldiğinden **proje biçim sürümü artmaz**
(ADR-0017 §"eksik parametre → varsayılan"); uygulama sürümü artar.

## Sonuçlar

- Kolaylaşan: (a)-(d)'nin tamamı; lirik sinyali mevcut bağ menüsüyle (ADR-0040) her parametreye bağlanır; metin
  düzenleme parametreleri lirik dışı metinlerde de işe yarar; gerçek Spotify'sız test mümkün (sağlayıcıya `host`
  enjekte edilir; Chromium'da `?test=1` sahte sağlayıcı, ana süreçte `STUDIO_FAKE_SPOTIFY` + sahte `fetch`).
- Zorlaşan: platforma özgü kod (yalnız macOS; Windows/tarayıcıda durum `unsupported`, düğümler çalışır ama sessiz);
  zamanlama ±~150-300 ms kesinliktedir (AppleScript yoklama + Spotify konum jitter'ı), bu yüzden zaman kaydırması
  ayarı vardır. Kelime zamanı tahminidir (çoğu şarkıda kelime verisi yok).
- Etkilenen: `electron/lib/lyrics.js` (yeni), `electron/lib/ipc.js` + `preload.cjs` + `electron/config.js` (kanallar),
  `electron-builder.config.mjs` (`NSAppleEventsUsageDescription`), `src/core/lyrics/` (saf), `src/core/inputs/lyrics.js`,
  `src/operators/lirik/` (yeni), `src/operators/text/` (parametreler), `src/operators/validate.js` + `types.js` (`needs: 'lyrics'`),
  `src/core/render/bridge.js` (girdi geçişi), `src/ui/settings-dialog.js` (Lirik kutusu), `src/config.js`, `src/testHooks.js`.
- Yasal not: sözler telif konusudur. Yalnız kullanıcının makinesinde `userData` önbelleğinde tutulur; proje dosyasına,
  dışa aktarmaya ya da repoya yazılmaz; fikstür sözleri uydurma/telifsiz örneklerdir.
- **Doğrulanacaklar:** (1) `pgrep -x Spotify` süreç adı ve ms çıktısı `(player position * 1000) as integer` her iki
  yerel ayarda; osascript çağrı süresi (≤ ~150 ms hedef); (2) paketli uygulamada Otomasyon izin istemi görünür mü
  (`NSAppleEventsUsageDescription`; `hardenedRuntime: false` olduğundan entitlement gerekmiyor varsayımı); (3)
  `MSDFTextGeometry` quad sırası = yerleşim glif sırası ve `setDrawRange(0, 6·n)` ile kelime belirmesi (yoksa
  alternatif: kelime başına ayrı geometri); (4) `createLayout` `width` seçeneğinin sarmayı da yaptığı; (5) LRCLIB
  `lyricsfile` kelime zamanı biçimi (bu ADR'de kullanılmaz, "Sonra"); (6) Electron `net.fetch` ile özel
  User-Agent; (7) gerçek şarkılarda kelime dağıtımının doğallığı (kullanıcı kontrolü).
- Kapsam dışı (Sonra): Windows (SMTC/`GlobalSystemMediaTransportControlsSessionManager`), kelime zamanlı LRC (`hasWordSync`),
  çeviri/çok dilli, ön yükleme (sıradaki şarkı), lirik düzenleme/elle LRC, Apple Music/Tidal.
