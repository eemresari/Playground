# F18 · Spotify lirik girdisi

**Dal:** `faz/18-lirik` (F17 main'e birleşince açılır) · **Dayanak:** ADR-0041 (Kabul, özerk yetkiyle; Emre teyit edecek), ADR-0006 (çevrimdışı: ağ yalnız
yeni şarkıda, ana süreçte, önbellekli), ADR-0009, ADR-0016 (ana süreç/renderer), ADR-0017 (proje sürümü), ADR-0018 (operatör sözleşmesi),
ADR-0019 (sağlayıcı + sinyal), ADR-0033 (eklentiden kod kopyalanmaz), ADR-0031 (test bütçesi), ADR-0026 (Emre'nin açık isteği, öne alındı), ADR-0011 (yeni ekran yok).
**İki alt kapı** (toplam ≈ 4 saat; her biri ≈ 2 saat): **F18a** veri hattı + `lirik` sinyali (Electron'a dokunur → Electron e2e hedefli, v0.31.0) ·
**F18b** `text` operatörü: metin kaynağı, kelime belirme, düzenleme parametreleri (Electron'a dokunmaz, v0.32.0). Arada `/clear`. Her kapı sonunda `npm run paketle` + sürüm etiketi.
Not: istenen sürüm v0.31.0 tek etiket idi; iki kapı iki etiket üretir (F16 gibi), bkz. "Açık sorular".

## Doğrulanan kod gerçekleri
- `text` (`operators/text/index.js`, `layout.js`, `config.js`): parametreler `text` (≤ 200), `font`, `size`, `x`, `y`, `rotation`, `color`, `align`; yerleşim `MSDFTextGeometry({text,font,align})`; `sanitizeText`, `anchorOf` saf (layout.js). Satır aralığı, harf aralığı, sarma, satır başına sınır **yok**. `GROUPS = ['temel','gelismis']` (validate.js:39): yeni parametreler `gelismis`; koşullu görünürlük (`visibleWhen`) desteği **yok** (doğrulanacak: params.js), hepsi görünür.
- `three-msdf-text-utils` `createLayout` seçenekleri: `width` (sarma/min genişlik, doğrulanacak), `lineHeight`, `letterSpacing`, `align`, `tabSize`. Geometri glif başına 6 indeksli quad (`quad-indices`, `count: glyphs.length`) → kelime belirmesi `geometry.setDrawRange(0, 6·n)` adayı (glif sırası = yerleşim sırası: doğrulanacak, L1).
- Sağlayıcı kalıbı: `core/inputs/audio.js` → `main.js` (`inputs: {audio,...}`) → `bridge.js:251-253` yalnız manifest `needs` isteyene `ctx.inputs[need]` verir. `validate.js:15` `NEEDS` ve `types.js:70` listesi `'lyrics'` almalı.
- Sinyal sözleşmesi: `audio` operatörü kalıp (outputs min/max, `read()` null/NaN → taban). Yeni sinyal operatörü ek koddan yalnız `registry.js` kaydı ister.
- Electron: kanallar `electron/config.js` `ipc`, `preload.cjs` `CH` (birim testi ikisini karşılaştırır), işleyici `electron/lib/ipc.js` `handle()` (gönderen denetimi dahil). `userData` yolları `config.js`. `electron-builder.config.mjs:37` `NSMicrophoneUsageDescription` var, `hardenedRuntime: false` → `NSAppleEventsUsageDescription` eklenir (entitlement varsayımı doğrulanacak).
- CSP `connect-src 'self' blob: data: varlik:` **değişmez** (renderer ağ kullanmaz).
- Ayarlar: `ui/settings-dialog.js` yerel `<dialog>`; "Kayıt" bölümünde onay kutusu örneği (F15a) → "Lirik" kutusu aynı biçimde; değer `platform.settings` (kurulum ayarı, proje dosyasına girmez).
- Proje sürümü: yeni parametreler varsayılanla gelir, `version` artmaz (`project-core.test.js` bayt aynı testiyle sabitlenir).

## Kararlar (mimar; ADR değişmez, ayrıntı)
1. **Katmanlar:** `core/lyrics/` SAF (LRC ayrıştırma `parseLrc`, `lineAt(lines, t)`, `wordSpans(line, startT, endT)`, `reveal` sayımı; three/DOM/platform yok, yapı testi zorlar) · `core/inputs/lyrics.js` sağlayıcı (`host` enjekte: `{ nowPlaying(), lyrics(track), settings }`, saat enjekte) · `electron/lib/lyrics.js` ana süreç (enjekte `exec`, `fetch`, `fs`, `clock`).
2. **IPC:** `lyricsNowPlaying` → `{ state: 'playing'|'paused'|'stopped'|'notRunning'|'denied'|'unsupported'|'error', track?: {name, artist, album, durationMs}, positionMs? }` · `lyricsGet(track)` → `{ status: 'ready'|'none'|'instrumental'|'offline', lines?: [{t, text}], plain?: string }` (LRC ayrıştırması ana süreçte değil renderer'da: saf çekirdek, birim testli; ana süreç ham `syncedLyrics`/`plainLyrics` verir) · `lyricsCache` → `{ files, bytes }` ve `lyricsCacheClear`. Yol yok (ADR-0016). Tarayıcı/Windows'ta adaptör `unsupported`.
3. **Yoklama:** renderer `config.inputs.lyrics.pollMs` (≈ 1000) ile `lyricsNowPlaying`; çağrılar üst üste binmez (önceki dönmeden yeni yok). Konum tahmini `pos = lastPos + (now − lastAt)` (yalnız `playing`); osascript süresi orta noktayla dengelenir; |tahmin − gerçek| > `resyncMs` ise sıçra, değilse `blend` ile yaklaş. Şarkı kimliği = `(artist|name|album|durationMs)`; değişince `lyricsGet`.
4. **Tüketici sayacı:** `use(id, bool)`; yoklama yalnız ≥ 1 tüketici ve Ayarlar "Lirik" açıkken. `text` yalnız `source !== 'sabit'` iken, `lirik` düğümü her zaman tüketicidir. Böylece Otomasyon izni ilk lirik kullanımında sorulur, açılışta değil.
5. **Spotify'ı açma:** ana süreç önce `pgrep -x Spotify` (`execFile`); yoksa durum `notRunning`, `osascript` **çağrılmaz**. Çıktı ayırıcı kontrol karakteri (`U+001F`); ad/sanatçıda ayırıcı olsa bile bozulmaz; konum ms tamsayı (yedek: virgül → nokta). `-1743` → `denied` (tek `notify('warn')`).
6. **Önbellek:** `userData/lirik/<sha1>.json` `{ v:1, fetchedAt, status, synced, plain }`; TTL `ready` süresiz, `none`/`instrumental` 7 gün, ağ hatası (`offline`) 60 sn (config). Boyut sınırı (config `maxFiles` ≈ 500, en eski silinir). LRCLIB: `/api/get` (tam eşleşme; 404 → `none`), User-Agent `Playground-Studio/<sürüm> (yerel)`, zaman aşımı, saatlik istek tavanı, 429 `Retry-After`'a uy. Ağ yoksa sessiz `offline` (kare döngüsü ve diğer düğümler etkilenmez).
7. **Kelime zamanı:** satır `[t_i, t_{i+1})`; `end = min(t_{i+1} − pad, t_i + maxLineSec)`; son satırda `end = min(trackEnd, t_i + maxLineSec)`; kelime ağırlığı = ünlü grubu sayısı (Türkçe'de hece sayısı; en az 1) × `syllableWeight` + karakter × `charWeight`; sayılar `operators/lirik/config.js` değil `config.inputs.lyrics` (platform çekirdeği kullanır).
8. **`lirik` operatörü:** `needs:['lyrics']`; parametreler `sonum` (sn, tetik zarfı süresi, bağlanabilir değil); çıkışlar `satir`, `kelime` (tetik zarfları, 0-1), `satirIlerleme`, `sarkiIlerleme`, `caliyor`. Zarf = `exp(−sinceLine/τ)`; `sinceLine` sağlayıcıdan. `frame()` null (kapalı/çalmıyor/şarkı yok) → `read()` null.
9. **`text` kaynağı:** `source ∈ {sabit, satir, sarki, sanatci, sarkiSanatci}`; `sabit` dışında `text` parametresi yok sayılır (Inspector'da kalır, ipucu etiketi). Boş/çalmıyor → boş metin (çizilmez). `reveal ∈ {tum, kelime}`; `kelime` yalnız `source:'satir'` iken etkili. Yerleşim tam satıra göre kurulur, gizli kelimeler `drawRange` ile (yoksa alternatif: kelime başına geometri) kesilir, metin kayarak değişmez. Satır değişiminde geometri yalnız metin değişince yeniden kurulur (kare başı yeniden kurma yok).
10. **Düzenleme parametreleri** (hepsi `gelismis`, varsayılan = eski davranış): `maxChars` (0=kapalı, 8-80), `maxWords` (0=kapalı, 1-12), `wrapWidth` (dünya birimi, 0=kapalı), `lineHeight` (çarpan 0,6-2, varsayılan 1), `letterSpacing` (em, −0,1-0,5, varsayılan 0), `case` (`asis`|`upper`|`lower`; Türkçe `tr` yerel ayarı: `i→İ`, `ı→I`). Sıra: kaynak → `case` → `maxWords`/`maxChars` ile bölme (kelime hiç bölünmez; açgözlü, son satırda tek kelime kalacaksa dengelenir) → atlasa uygunluk temizliği → yerleşim. Sınırlar `text/config.js`'te. `maxChars` ile uzun tek kelime kendi satırında taşar (bölünmez).
11. **Ayarlar "Lirik" kutusu:** onay kutusu "Spotify'dan lirik oku" (varsayılan açık), "Zaman kaydırma" sayı alanı (ms, −2000..2000, adım 50), durum satırı (`sağlayıcı.status` Türkçe: çalmıyor / Spotify kapalı / izin verilmedi / lirik yok / hazır / desteklenmiyor), önbellek özeti + "Önbelleği temizle". Yalnız Electron'da; tarayıcıda "desteklenmiyor" durumu. Mevcut kutu düzeni (yeni ekran yok).
12. **Test yolu (gerçek Spotify'sız):** (i) birim: enjekte `exec`/`fetch`/saat; (ii) Chromium e2e: `?test=1` → `window.studio.test.lyrics.play({ track, lrc, startAtMs })` sahte `host` kurar ve sanal saatle ilerletir; (iii) Electron e2e: `STUDIO_FAKE_SPOTIFY=<fikstür.json>` (yalnız e2e/paketsiz derleme; `electron/lib/lyrics.js` sahte `exec` ve sahte `fetch` kullanır, gerçek `osascript`/ağ yok). Fikstür `test/fixtures/lyrics/ornek.lrc` (uydurma sözler, telifsiz).

## Görevler (her biri ≤ 40 araç çağrısı)
### F18a: veri hattı + `lirik` sinyali (v0.31.0)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| T1 | Saf çekirdek `core/lyrics/` (`parseLrc` çok-zaman etiketi/ofset etiketi/boş satır, `lineAt`, `wordSpans`, hece sayımı, `plain` yedeği: zamansız ise `ready` değil `plain`) + `config.inputs.lyrics` sayıları | studio-dev | `src/core/lyrics/{lrc,words}.js`, `src/config.js` | ilk |
| T2 | T1 birim testleri (K1-K3) | test-engineer | `test/unit/lyrics/lrc.test.js` (yeni; ADR-0031: tek dosya, yeni e2e dosyası yok) | T1'den sonra, T3 ile paralel |
| T3 | Ana süreç `electron/lib/lyrics.js`: `nowPlaying` (pgrep + osascript, hata sınıflama), LRCLIB `get`, önbellek, hız sınırı, `STUDIO_FAKE_SPOTIFY`; kanallar `electron/config.js` + `preload.cjs` + `ipc.js` (`lyricsNowPlaying/Get/Cache/CacheClear`); `electron-builder.config.mjs` `NSAppleEventsUsageDescription` (Türkçe); `platform/electron.js` + `browser.js` adaptör (`lyrics` cephesi, tarayıcıda `unsupported`) | studio-dev | `electron/lib/lyrics.js`, `electron/lib/ipc.js`, `electron/config.js`, `electron/preload.cjs`, `electron-builder.config.mjs`, `src/platform/{electron,browser,index}.js` | T1'den sonra |
| T4 | T3 birim testleri: enjekte exec/fetch/fs (K4-K8), kanal-preload eşitliği (mevcut test genişler) | test-engineer | `test/unit/electron/lyrics.test.js` (yeni), mevcut preload/ipc eşitlik testi | T3'ten sonra |
| T5 | Renderer sağlayıcısı `core/inputs/lyrics.js` (`use`, `frame()`, durum, konum tahmini, `host` enjekte) + `main.js` kablolama + `bridge.js` ve `validate.js`/`types.js` `needs:'lyrics'` + `testHooks.js` `test.lyrics` | studio-dev | `src/core/inputs/lyrics.js`, `src/main.js`, `src/core/render/bridge.js`, `src/operators/{validate,types}.js`, `src/testHooks.js` | T1'den sonra, T3 ile paralel |
| T6 | `lirik` operatörü (manifest, config, thumb, kayıt) | operator-author | `src/operators/lirik/{index,config}.js`, `thumb.svg`, `src/operators/registry.js` | T5'ten sonra |
| T7 | Sağlayıcı + operatör birim testleri (K9-K12) | test-engineer | `test/unit/inputs/lyrics.test.js` (yeni), `test/unit/operators/*` (mevcut kayıt/sözleşme testi `lirik`'i yakalar) | T5-T6'dan sonra |
| T8 | Ayarlar "Lirik" kutusu: saf model `ui/lyrics-settings-model.js` (durum metni, doğrulama) + diyalog satırları; CSS Grafit belirteçleri | studio-dev (model + diyalog), designer (CSS) | `src/ui/settings-dialog.js`, `src/ui/lyrics-settings-model.js`, `src/ui/styles/components.css`, `test/unit/ui/*` | T5'ten sonra |
| T9 | e2e: Chromium `signals.spec` (K13: sahte lirik → `lirik` düğümü + bağ → çözülmüş değer) · Electron `ui.spec` (K14: `STUDIO_FAKE_SPOTIFY`, Ayarlar kutusu, önbellek dosyası) · `helpers/ui.js` gerekirse | e2e-verifier | `test/e2e/signals.spec.js`, `test/e2e/electron/ui.spec.js`, `test/e2e/helpers/ui.js`, `test/fixtures/lyrics/` | T6-T8'den sonra |
| T10 | Belgeler: `docs/ARCHITECTURE.md` girdi listesi + ağ istisnası, `operators/README.md` `needs` satırı, `docs/design/README.md` Ayarlar notu, `docs/libraries/CATALOG.md` "lirik: sıfırdan, gerekçe" | ana oturum (küçük) | ilgili belgeler | son |

### F18b: `text` operatörü (v0.32.0)
| # | Görev | Agent | Dosyalar | Sıra |
|---|---|---|---|---|
| L1 | `lab/` doğrulaması (kod değil keşif): `MSDFTextGeometry` quad sırası + `setDrawRange(0, 6n)` ile kelime belirmesi, `width`'in sarma etkisi; sonucu `docs/libraries/notes/` kısa nota | operator-author | `studio/lab/` ya da geçici vitest betiği, `docs/libraries/notes/` | F18b ilk |
| T11 | Saf yerleşim yardımcıları `layout.js`: `applyCase` (tr), `wrapWords({maxChars, maxWords})` (kelime bölmez, dengeler), `wordGlyphCounts(text)` (kelime sonuna kadar görünür glif sayısı) | operator-author | `src/operators/text/layout.js`, `config.js` | L1'den sonra |
| T12 | `text/index.js`: parametreler (karar 10), `source` + `reveal` (karar 9), `needs:['lyrics']`, `use(...)` yaşam döngüsü, `drawRange` ya da alternatif, `bounds()` tam satıra göre, `stats()` glif | operator-author | `src/operators/text/index.js`, `config.js` | T11'den sonra |
| T13 | Birim testleri (K15-K21) | test-engineer | `test/unit/operators/text-layout.test.js` (varsa genişlet), sağlayıcı sahteyle operatör testi | T11-T12 paralel/sonra |
| T14 | e2e: `objects.spec` metin adımı genişler (K22-K23: sahte lirik + `text.source=satir`, `reveal=kelime`, glif sayısı artar; eski metin projesi aynı) · piksel/glif; ekran görüntüsü | e2e-verifier | `test/e2e/objects.spec.js` (ya da `signals.spec`) | T12-T13'ten sonra |
| T15 | Belgeler + ROADMAP işaretleri | ana oturum | `docs/ROADMAP.md`, `operators/README.md` | son |

Bağımlılık: T1 → (T2 ‖ T3 ‖ T5) → T4/T7 → T6 → T8 → T9 → T10; F18b: L1 → T11 → T12 → (T13 ‖) → T14 → T15. Çakışma: T3 ve T5 farklı dizinler; T8 `settings-dialog.js`/CSS'e dokunur (F17 `menu.js`'ten bağımsız).

## Kabul kriterleri ve testler
| Kriter | Test |
|---|---|
| **K1** `parseLrc`: `[01:02.50] a` → `{t:62.5}`; çok etiket `[00:10.00][00:50.00] x` → 2 satır; `[offset:+500]` t'yi −0,5 sn kaydırır; boş satırlar atlanır, `mm:ss.xxx` ve `mm:ss` kabul; sıralı çıktı; bozuk satır atlanır (fırlatmaz); `syncedLyrics` yoksa yalnız `plain` | birim `lrc.test.js` |
| **K2** `lineAt(lines, t)`: t < ilk satır → −1; tam satır başı → o satır; son satırdan sonra son satır; ikili arama; 10 000 satırda p95 ≤ 0,05 ms | birim |
| **K3** `wordSpans`: toplam süre = satır süresi (±1e-9); her kelime süresi > 0 ve sırası artan; ağırlık "merhaba" (3 hece) > "ben" (1 hece); `end = min(nextStart − pad, start + maxLineSec)` (uzun boşlukta `maxLineSec`); tek kelime; boş satır → kelime yok | birim |
| **K4** Ana süreç `nowPlaying`: `pgrep` boş → `notRunning` ve `osascript` **0 kez** çağrılır; çıktı `playing\u001fAd\u001fSanatçı\u001fAlbüm\u001f201688\u001f...` ayrıştırılır; ad içinde `|` ve virgül sorun değil; `"201,688"` virgül yedeği → 201688 ms; `-1743` → `denied`; zaman aşımı → `error`; macOS dışı → `unsupported` | birim `lyrics.test.js` (enjekte `exec`) |
| **K5** LRCLIB: istek URL'i `track_name/artist_name/album_name/duration` (sn, tamsayı) kodlanmış; User-Agent `Playground-Studio/`; 200 → `ready`, 404 → `none`, `instrumental:true` → `instrumental`; 429 → `Retry-After` sonrasına kadar ağ çağrısı **0** | birim (enjekte `fetch`, sahte saat) |
| **K6** Önbellek: ilk çağrı 1 ağ + dosya yazar; aynı şarkı ikinci çağrı ağ **0**; `fetch` hata verirse ve önbellek varsa önbellek döner; ağ hatası `offline` 60 sn sonra yeniden dener; `none` TTL 7 gün; bozuk JSON yok sayılır ve yeniden çekilir; `maxFiles` aşılınca en eski silinir; `lyricsCacheClear` boş döner | birim (bellek içi fs) |
| **K7** IPC: yeni kanal adları `preload.cjs` `CH` ile `electron/config.js` `ipc`'te **aynı**; gönderen denetimi dışı çağrı reddedilir (mevcut kalıp); yanıtta dosya yolu yok | birim (mevcut eşitlik testi genişler) |
| **K8** `STUDIO_FAKE_SPOTIFY` yalnız e2e/paketsiz derlemede etkili; paketli (`mode paket`) derlemede yok sayılır | birim (`lyrics.test.js`) |
| **K9** Sağlayıcı konum modeli (sahte saat): `playing`, pos=10 000 ms @t0 → t0+500 ms'de 10 500 ± 1; `paused` ilerlemez; sapma > `resyncMs` → sıçrar, ≤ → `blend` ile yaklaşır (3 kare sonra fark azalır); `use(false)` → yoklama **0** (host çağrısı yok); Ayarlar kapalı → 0; ardışık çağrı üst üste binmez | birim `inputs/lyrics.test.js` |
| **K10** `frame()`: satır değişiminde `sinceLine` 0'a döner, `lineIndex` +1; `wordsShown` satır içinde 0→n monoton; şarkı değişince `lineIndex` −1 ve yeni `lyricsGet`; `none`/`notRunning`/`denied`/`unsupported` → `frame()` null ve durum doğru; zaman kaydırması (+500 ms) satırı 0,5 sn erken geçirir | birim |
| **K11** `lirik` çıkışları: `satir` satır geçişi anında 1,0 → `sonum` sonra e⁻¹ (0,368 ± 0,01) → monoton azalır; `kelime` her kelimede 1; `satirIlerleme` ∈ [0,1], satır sonunda 1; `caliyor` 1/0; kapalı → `read()` null; çıkış manifesti `outputs` min/max'ı, sinyal sözleşmesi testinden (mevcut operatör doğrulama) geçer | birim |
| **K12** Bağ: `lirik.satir` → bir sayı parametresi, `evaluate` (ADR-0019): tetik anında hedef aralığın ucu, sinyal yokken taban (mevcut `bridge-signals` kalıbı) | birim `bridge-signals.test.js` (yeni durum) |
| **K13** e2e (Chromium): `?test=1`, sahte lirik (3 satırlık LRC, 2 sn aralıklı): `lirik` düğümü + `satir`→bir parametre bağı; çözülmüş değer satır geçişlerinde ≥ 0,9'a çıkar ve ≤ 0,2'ye iner (3 geçiş), `caliyor` = 1; sağlayıcı kapatılınca çözülmüş değer tabana döner; `bridge.stats().updateMs` bütçe içinde (≤ `budgetMs`) | `signals.spec` (yeni adım, spec sayısı sabit) |
| **K14** e2e (Electron, `STUDIO_FAKE_SPOTIFY`): Ayarlar > Lirik: durum "hazır", önbellek dosyası `userData/lirik/*.json` oluştu (ağ yok: sahte fetch), ikinci açılışta aynı şarkı önbellekten (sahte fetch sayacı 0), "Önbelleği temizle" → dosya 0; Spotify kapalı fikstürü → durum "Spotify kapalı" ve `osascript` çağrı sayacı 0; Otomasyon izni reddi fikstürü → "izin verilmedi" + tek uyarı | `electron/ui.spec` (mevcut dosya) |
| **K15** `applyCase('i','upper')` → `İ`, `applyCase('I','lower')` → `ı` (tr); `asis` değiştirmez | birim `text-layout.test.js` |
| **K16** `wrapWords`: `maxChars=10`, "bir iki üç dört beş" → hiçbir satır > 10 karakter (tek kelime 10'dan uzun değilse), kelime asla bölünmez; `maxWords=2` → her satır ≤ 2 kelime; ikisi birden en kısıtlayıcı kazanır; 0 = değiştirmez; son satır tek kelimeyse dengelenir ("a b c d e" `maxWords=3` → 3+2, 4+1 değil); yalnız boşluk/boş metin güvenli; `\n` korunur | birim |
| **K17** `wordGlyphCounts`: "ab cd" → [2,4]; Türkçe ve atlasta olmayan karakter çıkarılmışsa sayım sanitize sonrası metne göre; boşluk glif saymaz | birim |
| **K18** Eski davranış: `source` yok / `sabit`, diğer yeni parametreler varsayılan → `text` parametreleri `{text, font, size, ...}` ile eski proje dosyası `parse → serialize` bayt aynı, `version` aynı; manifest doğrulaması (min/max/varsayılan, `GROUPS`) geçer | birim `project-core.test.js` + operatör sözleşme testi |
| **K19** `source:'satir'` + sahte sağlayıcı: metin satır değişince güncellenir; aynı satırda ikinci `setParams` geometri yeniden kurmaz (`stats` yeniden kurma sayacı sabit); `sarki`/`sanatci`/`sarkiSanatci` doğru metin; sağlayıcı null → boş (çizilmez, `glyphs=0`) | birim (sahte `ctx.inputs.lyrics`, `three` yok: yerleşim saf) ya da e2e `stats()` |
| **K20** `reveal:'kelime'`: satırın glif sayısı kelime sınırlarında 0 → n artar; her adımda yerleşim kutusu (`bounds()`) **değişmez** (w/h aynı); `drawRange` mümkün değilse alternatif yoldan aynı kabul | e2e `stats()` + birim (saf sayım) |
| **K21** Çıkış dışı davranış: yüz koruma ve saf siyah zemin (mevcut testler), `text` operatörü `ctx.opacity` çarpımı korunur | mevcut `black.spec`/`objects.spec` |
| **K22** e2e (Chromium): sahte lirik + `text` (`source=satir`, `reveal=kelime`, `maxWords=3`): satır başında glif 0, satır ortasında 0 < glif < toplam, satır sonunda = toplam; her adımda `bounds()` aynı; `source=sarkiSanatci` metni "Ad · Sanatçı" biçimini taşır | `objects.spec` (mevcut dosya genişler) |
| **K23** Bütçe/perf: `text` kare başı `setParams` ≤ 0,2 ms (satır değişimi dışı), satır değişiminde yeniden kurma ≤ 5 ms (50 karakter); sağlayıcı yoklaması ana iş parçacığını bloklamaz (async); 60 FPS headless etkilenmez | e2e `metrics`/mevcut FPS ölçümü + birim zaman |

**Bütçe (ADR-0031):** birim ≈ 910 → ≈ 975 (F17 sonrası 905-910 varsayımıyla; yeni dosyalar yalnız `lyrics`/`text-layout`); **yeni e2e dosyası yok** (Chromium sayı sabit, mevcut `signals`/`objects` genişler); Electron: yalnız `electron/ui.spec` genişler. Koşu: F18a bitince birim `test:q` bir kez + `signals.spec` + `test:e2e:electron` yalnız `ui.spec`; tam Chromium paketi **bir** kez (F18b sonu); tam Electron paketi **bir** kez (F18a sonu).

## Kütüphane adayları (ADR-0012)
| Yetenek | Aday | Karar |
|---|---|---|
| LRC ayrıştırma | `lrc-kit`, `@lrc-player/parse` (adaylar, doğrulanmadı) | **Sıfırdan** (≈ 40 satır, saf, test kapsamlı; çok etiket + ofset). `lib-scout` yalnız Emre isterse. |
| AppleScript çağrısı | `run-applescript` (MIT, `execFile` sarmalayıcı) | **Kullanma**: `execFile('osascript')` 3 satır, `pgrep` kontrolü ve ayırıcı kontrolü bizde. |
| Spotify yerel kontrol (`spotify-node-applescript`) | eski/bakımsız (doğrulanmadı) | Kullanma. |
| LRCLIB istemcisi `lrclib-api` (npm) | tek `fetch` yeter | Kullanma. |
| Hece sayımı `syllable` (npm, İngilizce) | Türkçe için uygun değil | Kendi ünlü grubu sayımı. |
| Metin sarma `three-msdf-text-utils` `width` | zaten bağımlılık | **L1 denemesi** (`lab/`): `width` sarma etkisi + `drawRange` kelime belirmesi. |
`lab/` deneme görevi: **L1** (yukarıda). Diğer aday için deneme yok.

## Tasarım (ADR-0011)
Yeni ekran yok. Inspector satırları (manifest `gelismis` grubu, otomatik), Kütüphane'de yeni operatör (`lirik`, Sinyal) ve mevcut Ayarlar diyaloğuna "Lirik" kutusu (F15a "Kayıt" kutusu örneği). `/tasarim` turu yok; görsel beğeni kullanıcı kontrolünde. Bloklu görev yok.

## Riskler
- **Zamanlama:** AppleScript yoklama + Spotify konum jitter'ı ±150-300 ms; crossfade ~2 sn sapma. Önlem: orta nokta + yumuşak yakınsama + Ayarlar zaman kaydırması; kullanıcı kontrolü.
- **İzin istemi:** Otomasyon izni reddedilirse sessizce `denied` kalır; kullanıcıya Ayarlar'da durum + "Sistem Ayarları'ndan izin ver" yönergesi (metin). Paketli uygulamada istem görünmezse (`NSAppleEventsUsageDescription` eksik) doğrulanacak.
- **Spotify'ı yanlışlıkla açmak:** `pgrep` ön kontrolü; K4 ile `osascript` 0 çağrı kanıtlanır.
- **Telif:** sözler yalnız yerel önbellekte; repoya/projeye girmez; fikstür uydurma.
- **LRCLIB erişilebilirlik/hız sınırı:** önbellek + üst sınır + `Retry-After`; yoksa sessiz düşüş. Sunucu kapanırsa özellik "lirik yok" olur, çekirdek etkilenmez.
- **`drawRange` varsayımı** (L1) tutmazsa kelime başına geometri (daha çok yeniden kurma) → K23 sınırı yeniden değerlendirilir.
- **`text` parametre yüzeyi büyür:** hepsi `gelismis` grubunda; sınır dışı değer kırpılır, varsayılanlar eski davranış.
- **Eski projeler:** `text` eski `text` parametresini korur; `source` yoksa ADR-0017 gereği varsayılan `sabit`.

## Kullanıcı kontrolü (otomatik test edilemeyen)
Gerçek Spotify ile: (1) Otomasyon izni istemi ilk kez görünüyor, onaylanınca çalışıyor; (2) Spotify kapalıyken uygulama onu **açmıyor**; (3) satır ve kelimeler müzikle uyumlu mu (gerçek gecikme; "Zaman kaydırma" ayarı yeterli mi); (4) farklı dilde (Türkçe/İngilizce) bir şarkıda kelime dağılımı doğal mı; (5) çevrimdışı iken daha önce çalınan şarkı önbellekten geliyor; (6) görünüş (Ayarlar kutusu, Inspector satırları, kelime belirme hissi); Windows ertelendi (Mac öncelik). Projektör çıktısı ve yüz koruma bu fazda değişmez.
