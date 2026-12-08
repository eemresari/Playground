# Plan: Test diyeti → Çalışma alanı v2 → Efekt kütüphanesi (F11–F13)

## Bağlam
Emre üç şey istiyor: (1) çalışma alanı daha modern, sade ve rahat olsun, (2) kütüphane GitHub'daki açık kaynak
efektlerle (ASCII, TouchDesigner tarzı, visualizer) büyüsün, (3) test yükü küçülsün (şu an ~1877 birim + ~340 e2e,
her e2e iki projede koşuyor). Kararları bana bıraktı. Mevcut F10 planı (`docs/phases/F10-plan.md`) F10a1'de kaldı;
F10a2/F10b'nin fx kısmı bu plana katılır, F10d (fizik) ve F10e (varlık paketleri) "Sonra"ya iner.

Sıra bilerek: **önce test diyeti** (sonraki her faz ucuzlar), sonra arayüz, sonra efektler. Her faz `/faz` döngüsüyle,
sonunda faz raporu + `npm run paketle` + DUR (ADR-0010). Planın onayı aşağıdaki üç ADR taslağının yönünü onaylar;
ADR metinleri ilgili fazın ilk adımında yazılıp raporda "teyit et" olarak gösterilir.

---

## F11 · Test diyeti (≈ 2 saat) · ADR-0031 "Test bütçesi"
**Hedef:** birim ≤ ~450 vaka, e2e ≤ ~45 test (yalnız Chromium), Electron e2e ≤ 5 duman testi. Süre ve token yarıdan az.

Kural (ADR-0031):
- Korunur (dokunulmaz): yüz koruma, saf siyah zemin, karartma, graph modeli/kalıcılık, sinyal bağlama, operatör
  sözleşmesi, fx siyah-girdi kanıtı, paket içeriği.
- Tekilleştirilir: 9 `structure-f*.test.js` → tek `structure.test.js` (kural tablosu, faz kimliği yok).
  `operators-*.test.js` (11 dosya) + `fx-contract.test.js` → tek parametrik `operators-contract.test.js`
  (her manifest için: doğrulama, params aralığı, create/setParams/dispose, fx ise siyah sınıfı) + yalnız davranışı
  özgün olan operatörlere birer küçük dosya (gommage, audioViz, asset).
- Silinir: `e2e-ui-helpers.test.js`, test yardımcılarını test eden ve aynı şeyi ikinci kez kanıtlayan vakalar.
- e2e: spec'ler konuya göre birleşir (ui+dnd+edit, vision×4 → 1, black+blackout+face → güvenlik). Chromium varsayılan;
  `playwright.config.js`'te Electron projesi yalnız `test/e2e/electron/` dizinini koşar.
- **Yeni operatör kuralı:** yeni operatör/fx kendi test dosyası açmaz; parametrik sözleşme testi ve tek bir "tüm fx'ler
  sırayla" e2e'si kapsar. `operators-fx.test.js`'teki elle güncellenen `IDS`/`BLACK` listeleri kalkar, manifestten okunur.

Dosyalar: `studio/test/unit/**`, `studio/test/e2e/**`, `studio/playwright.config.js`, `studio/package.json`
(script'ler aynı adla kalır), `.claude/skills/test-studio/SKILL.md` ve `faz` skill'indeki test adımı (bütçe güncellenir).
Agent: `test-engineer` (birim), `e2e-verifier` (e2e). Doğrulama: tam paket bir kez, sayı ve süre rapora.

---

## F12 · Çalışma alanı v2 (≈ 3 alt kapı × 2,5 saat) · ADR-0032 "Çalışma alanı v2"
Mevcut yığın korunur: vanilla ESM + dockview-core + `tokens.css` (ADR-0015). Yeniden yazım değil, yeniden düzen.

**Tasarım yönü (benim kararım):** sakin, koyu, tek vurgu renkli "araç" görünümü (Linear/Figma sadeliği, TD işlevi).
- **Sol ikon şeridi** (48 px): Sahne · Kütüphane · Vision · Kurulum. Tıklanan panel açılır, tekrar tıklayınca katlanır.
  Sahne listesi ile Kütüphane yan yana açılabilir (bugün aynı sekme şeridinde çakışıyor).
- **Ortada büyük önizleme**, başlık satırı boşaltılır: görünüm/ayna/kaynak seçici önizlemenin altında yüzen ince bir
  araç çubuğuna taşınır.
- **Sağda tam boy Inspector**: projektör kartı üst çubukta kompakt durum çipine (bağlı/çözünürlük/karartma) iner,
  tıklayınca açılır. Inspector'da katlanabilir grup başlıkları (manifestteki `group` alanından; "Sonra" listesindeki iş).
- **Alt sinyal şeridi** katlanabilir (varsayılan ince, 32 px; açıkta 96 px).
- **Sahne modu** (`Tab`): tüm paneller gizlenir, yalnız önizleme + üst çip kalır (canlı gösteri için).
- **Komut paleti** (`⌘K`): operatör ekle, panel aç, ayar, kısayollar; **kısayol kartı** (`?`).
- **Yoğunluk:** kontrol 40 → 32 px, taban yazı 13 px, panel kart köşesi 16 → 10 px, panel arası 12 → 6 px.
  Renkler `tokens.css`'te hafif nötrlenir (tek vurgu `--accent`); hex yalnız tokens'ta kuralı (K11) sürer.
- Ayarlar ve Kurulum modal `<dialog>` yerine sağdan kayan çekmece.

**Kütüphane v2** (F13'ün vitrini): ızgara görünüm + küçük önizleme görseli, kategori çipleri (Stilize, Retro/Glitch,
Geometri, Geri besleme, Renk, Işık, Visualizer, Simülasyon, Beden, Sinyal), arama, hover'da açıklama, sürükle-bırak
korunur. Manifeste isteğe bağlı `category` alanı eklenir (`validate.js` + `operators/README.md`); `LIBRARY_GROUPS`
kategoriye göre kurulur. Önizleme görselleri elle çizilmez: `scripts/thumbs.mjs` her fx'i örnek bir görselde headless
render edip `operators/<id>/thumb.webp` üretir (yalnız elle çalıştırılır, testte koşmaz).

Alt kapılar:
- **F12a** tasarım: `docs/design/kaynak/ekranlar/calisma-alani-v2.html` statik maket (gerçek token'larla) +
  ADR-0032. **DUR, Emre maketi görür** (ADR-0011'in yerine bu tek onay geçer).
- **F12b** iskelet: ikon şeridi, katlanır paneller, sahne modu, önizleme araç çubuğu, projektör çipi, yoğunluk/token.
  Dosyalar: `ui/app.js`, `ui/layout.js`, `ui/styles/{tokens,app,dock,panels,preview}.css`, `ui/panels/{scene,viewport,projector,signals}.js`.
- **F12c** Inspector grupları, Kütüphane v2, komut paleti, kısayol kartı, çekmeceler.
  Dosyalar: `ui/panels/{inspector,library}.js`, `ui/outliner-model.js`, yeni `ui/palette.js`, `ui/shortcuts.js`,
  `ui/settings-dialog.js`, `ui/setup/wizard.js`, `operators/validate.js`.
Agent: `designer` (CSS/düzen), `studio-dev` (mantık). `dockview-core` kayıtlı düzen sürümü artırılır, eski düzen sessizce sıfırlanır.

---

## F13 · Efekt kütüphanesi (4 alt kapı) · ADR-0033 "Efekt kaynakları ve lisans"
**Kaynak kuralı (ADR-0033):** kod yalnız MIT/BSD/zlib/Apache/Unlicense/CC0 kaynaktan kopyalanıp uyarlanır, dosya başına
kaynak + lisans satırı, `studio/THIRD_PARTY.md`'ye bir satır. Shadertoy (CC BY-NC-SA), LYGIA (Prosperity),
audioMotion (AGPL), projectM (LGPL) yalnız ilham. ISF dosyaları tek tek başlık kontrolü (CREDIT/shadertoy satırı varsa kesilir).
Kaynaklar (araştırmada lisansları doğrulandı): three r181 `tsl/display` + `tsl/math/Bayer.js` (MIT, hazır TSL),
Vidvox/ISF-Files (MIT, dosya başı kontrol), pmndrs/postprocessing (zlib), GarrettGunnell/Post-Processing (MIT, ASCII/
Kuwahara), PavelDoGreat/WebGL-Fluid-Simulation (MIT), keijiro/Kino (Unlicense), butterchurn (MIT).

**Ucuzlatma:** önce `operators/_fx/defineFx.js` yardımcısı (uniform'lu tek geçişli fx'ler için ~20 satır: params →
uniform, `setParams` derlemesiz, `dispose`). Mevcut 4 fx'e dokunulmaz. Her yeni fx: `index.js` + `config.js` (+ thumb).

- **F13a Stilize + renk (13 fx):** asciiFx (glyph atlas + Sobel yön karakterleri, mono/renkli; Acerola MIT. Ana kaynak aniso MIT: incelik/hücre boyu,
  karakter sınırı, kullanıcı karakter dizisi → çalışma anında canvas ile atlas (yerel DM Mono), renk ezme, gri ton, ters,
  piksel doldurma, "matrix" akışı; F13a'nın ilk fx'i, Emre isteği 2026-12-08),
  ditherFx (Bayer 2/4/8, 1-bit veya 2–8 renk paleti), halftoneFx (CMYK/nokta), pikselFx, posterizeFx, kenarFx (Sobel),
  kuwaharaFx (yağlı boya), taramaFx (crosshatch), renkAyarFx (parlaklık/kontrast/doygunluk/ton), gradyanHaritaFx
  (TD "Lookup": parlaklık → 2–4 renk), lutFx (sıcak/soğuk/teal-turuncu), termalFx, vinyetFx.
  Ek: tekCizgi nesnesi (pintr BSD-3 çekirdeği uyarlanır, worker'da; "anı yakala, çizgiyi canlı çiz"), ditherFx'e
  didder fikirleri (ek matrisler, lineer RGB, palet), ışık arka planları (Paper Shaders Apache-2.0'dan GLSL → TSL:
  mesh-gradient, warp, god-rays, waves; Wayglim görünümleri kopyalanmaz).
- **F13b Retro/glitch + geometri (11 fx):** crtFx (tarama çizgisi + maske + eğrilik), vhsFx, glitchFx (blok + analog
  titreme; Kino), kotuTvFx (ISF Bad TV, MIT), kromatikFx, kaleydoskopFx, aynaFx (yatay/dikey/dörtlü), dalgaFx (ripple), dilimFx (görüntüyü N şeride böl, şerit başına kaydırma → girişim/sözde 3B; sift MIT, sinyale bağlanır),
  sokDalgasiFx, lensBozulmaFx, bulaniklikFx/yonBulaniklikFx (r181 hazır).
- **F13c Geri besleme + visualizer:** fx: zoomGeriBeslemeFx, kuyrukluYildizFx (Comet Tails), rgbIzFx (RGB Trails),
  slitScanFx (`env.previous` geçmişi). Nesne (ses sinyaline bağlı, `audio` sinyalinin FFT çıkışı): spektrumHalka
  (dairesel çubuklar), dalgaFormu (osiloskop çizgisi), spektrogram (kayan ısı haritası), lissajous. **Milkdrop**:
  `lab/butterchurn`'de denenir (WebGL2 ekran dışı canvas → `CanvasTexture`); geçerse `/add-library` ile `milkdrop`
  nesnesi, yalnız lisansı açık preset'lerle. Geçmezse kesilir, rapora yazılır.
- **F13d Simülasyon (el/beden etkileşimli):** sivi (Pavel fluid, el/beden = itme kaynağı), reaksiyonDifuzyon
  (Gray-Scott ping-pong; TD tarzı: beden maskesi tohum, desen silüetten büyür),
  suru (boids, three compute örneği), parcacikAlani (curl noise). F10-plan §7–8'deki kabul kriterleri uyarlanır.

Her fx'in siyah sınıfı (`zero/halo/lifts`) ADR-0030'a göre bildirilir; yüz koruma ve saf siyah zemin platformda kalır.
Agent: `operator-author` (paralel, kategori başına bir agent), `lib-scout` (F13a başında ISF başlık taraması ve
butterchurn lisans notu, tek koşu). Test: yalnız F11'deki parametrik sözleşme + "tüm fx" e2e'si; yeni test dosyası yok.

## Sonraya kalan
F10d fizik (matter-js), F10e varlık paketleri, gl-transitions (sahne geçişleri, MIT, ~480 adet), ISF içe aktarma aracı,
Windows paket testi. ROADMAP'e F11–F13 eklenir, F10a2/F10b/F10c bu plana katıldı diye işaretlenir.

## Doğrulama (her faz sonu)
1. `cd studio && npm run test:q` ve `npm run test:e2e:q` (tam paket bir kez, sonra yalnız düşen). Sayı ve süre rapora.
2. F12: `npm run studio` ile gerçek pencerede ekran görüntüsü (sahne modu, kütüphane ızgarası, ⌘K), dar pencere kontrolü.
3. F13: "tüm fx" e2e'si her fx'i siyah girdide (0,0,0) ve yüz maskesinde kanıtlar; FPS ölçümü rapora (6 fx zincirinde ≥ 60).
4. `npm run paketle`, sürüm etiketi raporda; Emre `.app`'ten açar.
