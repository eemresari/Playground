# Yol haritası

Faz döngüsü: ADR-0010 ve `/faz` skill'i. Her faz kendi dalında (`faz/NN-kisa-ad`) yürür. Testler yeşil olunca durulur,
kullanıcı onayıyla checkbox işaretlenir, ölçümler "Notlar" altına yazılır.

**Her fazda geçerli (ADR-0012):** Bir şeyi sıfırdan yazmadan önce yaygın, bakımlı bir açık kaynak kütüphane ya da repo
var mı bakılır. Uygun olan uygulama içinde denenir, geçerse kütüphane kataloğuna ve (efekt/operatör içeriyorsa)
uygulamanın efekt kütüphanesine eklenir. `architect` her faz planında "kütüphane adayları" bölümü yazar.

> **Devam noktası (2026-12-13):** F16 bitti (v0.29.0, main). **F17** (v0.30.0) ve **F18a/b** (v0.32.0, Spotify lirik) bitti, Emre teyit etti, main'de. Yerel `release/` her kapı raporundan önce yeniden paketlenir.

---

## F0: Altyapı · dal `faz/00-altyapi`

- [x] `docs/`: VISION, ARCHITECTURE, ROADMAP, decisions (README + şablon + ADR 0001–0012), libraries/CATALOG, archive/PLAN-v1
- [x] Yeni CLAUDE.md
- [x] `.claude/agents/`: architect, studio-dev, operator-author, test-engineer, e2e-verifier, lib-scout
- [x] `.claude/skills/`: faz, adr, tasarim, new-operator, port-effect, add-library, test-studio
- [x] `.claude/settings.json`: salt okunur klasör kuralı
- **Kabul:** ADR indeksi dosyalarla eşleşiyor. Agent/skill frontmatter'ı geçerli. CLAUDE.md'deki yollar var.
  `app` build hâlâ geçiyor.

## F1: Arayüz tasarımı (Claude Design) · ADR-0011

Kod yazılmaz. Tasarımı kullanıcı seçer. Süreç: `/tasarim` skill'i.
- [x] Tasarım dili (design system): renk (koyu, düşük parlaklık, projektör odası için), tipografi, boşluk, bileşenler.
      2–3 varyasyon → kullanıcı seçer.
- [x] Ana ekranlar, her biri için 2–3 varyasyon → kullanıcı seçer:
  - Sahne görünümü: Outliner + Viewport + Inspector + "bağla" akışı (parametreyi sinyale bağlama)
  - Önizleme/çıktı düzeni: Program · Preview · Simülasyon · projektör penceresi durumu
  - Vision paneli: maske, kenar alanı, iskelet, el noktaları, yüz koruma katmanları
  - Kurulum: kamera/projektör seçimi, kalibrasyon
  - Kütüphane: efekt/operatör/varlık tarayıcısı, içe aktarma
  - Telefon kumandası (mobil)
- [x] Seçilenler `docs/design/README.md`'ye bağlantılarıyla yazılır, ADR-0011'e "seçilen tasarım" eklenir.
- **Kabul:** Her ekran için kullanıcının seçtiği tasarım kayıtlı. F6 ve sonrası UI işi bu tasarımlara göre yapılır.

## F2: Test altyapısı + mevcut uygulamanın güvenlik ağı

- [x] Vitest: homography, params, maskStore gibi saf modüller
- [x] Playwright: headless Chromium'da WebGPU (macOS/Metal, doğrulandı), sahte kamera
      (`--use-fake-device-for-media-stream`, `--use-file-for-fake-video-capture`), `?testmask=1`
- [x] Baseline: konsol hatasız açılış, projektör çıktısı saf siyah zemin, gommage ve Silüet Işığı piksel imzaları,
      yüz elipsinde ışık kısık. F8 regresyonunun referansı.
- **Kabul:** `npm test` ve `npm run test:e2e` yeşil.
- **Plan:** `docs/phases/F2-plan.md` (görevler T1–T7, kabul kriterleri K1–K15, test kimlikleri U-*/E-*).
  Karar: ADR-0013 (Kabul).
  - T1 iskelet + bağımlılıklar (`studio-dev`) ∥ T2 testmask'te sentetik yüz elipsi kancası (`studio-dev`)
  - T3 birim testleri (`test-engineer`) ∥ T4 headless WebGPU spike (`e2e-verifier`)
  - T5 e2e yardımcıları → T6 senaryolar + baseline (`e2e-verifier`) → T7 belgeler (ana oturum)
  - Ek ölçütler: gerçek WebGPU backend (`isWebGPUBackend`), yüz çekirdeği/gövde luma oranı ≤ 0.20,
    boş sahnede tüm pikseller 0, efektli sahnede köşeler 0.

## F3: Çalışma ortamı kanıtı → ADR-0002 kararı

- [x] Electron kabuğu mevcut app'i açar: WebGPU, kamera, MediaPipe, ikinci ekranda projektör penceresi
- [x] Yerel WebSocket sunucusu + telefonda "merhaba" kumanda sayfası (QR)
- [x] HTML Kaynak denemesi: WebGL efekti → WebGPU texture, kare başı kopyalama maliyeti ölçülür
- [x] Bir Shadertoy shader'ı shader operatörüne çevrilir
- [x] Aynı e2e testleri Electron'da da koşar
- **Kabul:** Ölçümler raporda, kullanıcı Windows'ta tek komutla dener, ADR-0002 Kabul.
- **Plan:** `docs/phases/F3-plan.md`, rapor `docs/phases/F3-rapor.md` (görevler T0–T9, kabul kriterleri K1–K21, test kimlikleri U-EL-*/E13–E27).
  Kullanıcının göreceği: `cd app` → `npm run studio` ile tarayıcısız masaüstü penceresi, ikinci ekran varsa
  projektör penceresi orada çerçevesiz/siyah açılır, menüden telefon QR'ı. Kabuk kodu `app/electron/`.
  - T0 kütüphane + Shadertoy lisans doğrulaması (`lib-scout`) ∥ T1 Electron iskeleti + spike (`studio-dev`, opus)
    ∥ T4 HTML Kaynak efekti + kopyalama ölçümü (`operator-author`)
  - T0 → T5 Shadertoy → TSL efekt + karşılaştırma sayfası (`operator-author`)
  - T1 → T2 projektör penceresi ikinci ekranda (`studio-dev`) ∥ T3 WebSocket + QR + telefon "merhaba" (`studio-dev`);
    T1 → T7a Playwright `electron` projesi (`e2e-verifier`)
  - T6 birim testleri (`test-engineer`) ∥ T7b e2e senaryoları + ölçümler (`e2e-verifier`) → T9 belgeler (ana oturum)
  - T8 paketleme (çift tıkla exe/.app, `npm run paketle`): ADR-0014 Kabul (2026-12-01), F3 kapsamında.
  - Ölçümler: HTML Kaynak kopya ms (960×540, 1080p), Electron FPS / tazeleme, açılış süresi, MediaPipe segFps,
    Shadertoy çeviri hatası, WebSocket RTT. Telefon sayfası ve QR penceresi kanıt sayfası, tasarım dışı (ADR-0011).

## F4: Kütüphane keşfi + uygulama içi deneme · ADR-0012

- [x] `lib-scout`: her alanda **en yaygın** (GitHub yıldızı, npm haftalık indirme, bakım) ve projeye uygun
      kütüphane/repoları bulur: ses analizi, visualizer, görüntü işleme, görsel efekt/shader, fizik, animasyon,
      arayüz (panel, node editörü), kayıt, OSC/NDI/Syphon/Spout. Paralel, alan başına bir çağrı.
- [x] Kullanıcıyla aday listesi gözden geçirilir, denenecekler seçilir.
- [x] Her seçilen aday **uygulama içinde denenir** (`lab/` altında küçük deneme sayfası + e2e duman testi):
      çevrimdışı yükleniyor mu, three 0.181 ile çakışıyor mu, WebGPU hattına giriyor mu (ya da HTML Kaynak), kare maliyeti.
- [x] Geçenler: CATALOG'a `seçildi`, mimariyi etkileyenler ADR'ye. Hazır efekt/shader/preset içerenler
      (ör. ISF arşivi, butterchurn presetleri, lygia) uygulamanın **efekt kütüphanesine** eklenecekler listesine.
- **Kabul:** Her denenen aday için sürüm, lisans, uyum, ölçüm ve sonuç (seçildi/ret) kayıtlı. Duman testleri yeşil.
- **Plan:** `docs/phases/F4-plan.md`, rapor `docs/phases/F4-rapor.md` (görevler T0–T7, denemeler D1–D9, kabul kriterleri K1–K23, test kimlikleri
  U-LAB-*/E28–E35). Yeni ADR yok; F4 sonunda ADR-0015 Arayüz yığını taslağı beklenir (F6 ona bağlı).
  Kapsam MVP'ye göre: F7 (ses, el/poz, yumuşatma/eğri), F6 (paneller, Inspector, nesneler), F5 (durum/undo, şema)
  denenir; node editörü, kayıt, OSC/NDI/Syphon/Spout, fizik, timeline, lygia/ISF/Hydra yalnız masa başı.
  Gece özerk: aday gözden geçirme ana oturumun ölçütlü seçimi (plan §3, kayıt §8), sabah kullanıcı teyit eder.
  - T0 `lib-scout` ×4 paralel (LS1 sinyaller · LS2 arayüz · LS3 görsel+nesneler · LS4 çekirdek+bağlantı)
    ∥ T1 `app/lab/` altyapısı (`studio-dev`) → T1b lab e2e yardımcısı + E28 (`e2e-verifier`)
  - T2 seçim (ana oturum) → T3 tek seferde kurulum (`studio-dev`, devDependencies, tam sürüm)
  - T4 dört şerit paralel: `operator-author` D1 ses → D4 visualizer · `operator-author` D3 el-poz → D5 nesneler ·
    `studio-dev` D6 paneller → D7 inspector · `studio-dev` D8 proje-durum → D9 sinyal-işleme
  - T5 duman testleri iki projede, Chromium + Electron (`e2e-verifier`) ∥ T6 koruma birim testleri (`test-engineer`)
    → T7 CATALOG "F4 sonuçları" + "Efekt kütüphanesine eklenecekler", THIRD_PARTY, belgeler (ana oturum)
  - `lab/` Vite dev sayfası (`/lab/<ad>/`), build'e ve pakete girmez; mantık denemeleri `*.lab.test.js` (Vitest).

## F5: Yeni iskelet + graph veri modeli

- [x] ADR'ler: klasör yapısı, graph modeli, proje dosyası formatı, operatör sözleşmesi
- [x] Çekirdek / ui / platform adaptörü / electron. Undo/redo, otomatik kayıt. Projektör penceresi, saf siyah çıktı.
- [x] `app/` → `legacy/app/` (salt okunur)
- **Kabul:** Graph birim testleri, kaydet→aç eşitliği, boş sahne çıktısı saf siyah.
- **Plan:** `docs/phases/F5-plan.md`, rapor `docs/phases/F5-rapor.md` (görevler T0–T12, kabul kriterleri K1–K27, test kimlikleri U-GRAPH-*/U-FILE-*/E36–E44).
  Kararlar (Kabul, gece özerk yetkiyle; sabah teyit): ADR-0016 klasör yapısı + platform
  adaptörü (`legacy/app/` + yeni `studio/`, iki bağımsız paket, kullanıcı `cd studio` → `npm run studio`), ADR-0017
  graph modeli + proje dosyası (komut tabanlı immer store, tek doğrulayıcı, `.studyo` JSON, sürüm taşıma, otomatik
  kayıt), ADR-0018 operatör sözleşmesi (düz parametre belirtimi tek kaynak, yüz koruma son bileşimde, eski efekt köprüsü F8).
  - T1 taşıma (`studio-dev`) → T10 legacy regresyonu bir kez (`e2e-verifier`); T1 → T2 `studio/` iskeleti (`studio-dev`)
  - T2 → paralel: T3 graph + proje (`studio-dev` opus) ∥ T4 render + güvenlik + projektör + köprü (`studio-dev` opus)
    ∥ T5 operatör sözleşmesi + `shape` (`operator-author`) ∥ T6 platform + Electron kabuğu (`studio-dev` opus)
    ∥ T8 birim (`test-engineer`) ∥ T9a e2e altyapısı (`e2e-verifier`)
  - → T7 entegrasyon (`studio-dev`) → T9b e2e senaryoları → T11 inceleme (`reviewer`) → T12 belgeler (ana oturum)
  - Ek kriterler (F4'ten): prototip anahtarı güvenliği, her komut dosya şemasının aynı doğrulayıcısından, değişmez
    alanlar, sinyal döngüsü ve çift bağlama yasağı, autoFreeze çağıranı dondurmaz. Yüz koruma son bileşimde, kapatılamaz.
  - F5'te tasarlanmış ekran yok: kontrol penceresi tasarımsız teknik kabuk, F6'da Sahne görünümü A gelir.

## F6: Sahne görünümü (MVP)

> **F6 tamam (2026-12-01).** F6a rapor `docs/phases/F6-rapor.md`, F6b rapor `docs/phases/F6b-rapor.md` (ikisi onaylandı).
> Sıradaki: F7b (el/poz) + F8 (beden efektleri, kamera hattı ortak).

- [x] Yerleştirilebilir paneller, Outliner, Viewport, Inspector (F6a)
- [x] Temel nesneler: çizgi, şekil, metin (F6a)
- [x] Temel nesneler: görsel, video, 3D model (F6b, ADR-0020)
- **Kabul:** e2e: nesne ekle → çıktıda piksel olarak görünür, Inspector değişikliği çıktıyı değiştirir, undo geri alır.
- **Plan:** `docs/phases/F6-plan.md` (görevler T0–T10 + F6b T11–T15, kabul kriterleri K1–K20, test kimlikleri
  U-UI/U-LAYOUT/U-BIND-UI/U-DIRTY/U-OBJ/U-FONT/U-HOOK, E56–E71; F6b E72–E78). Aynı faz iki kapı:
  - **F6a:** dockview paneller (Sahne/Kütüphane · Önizleme + sinyal şeridi · projektör kartı + Inspector), "+ Bağla"
    menüsü, `line` + `text` (Türkçe MSDF atlasları, yerel fontlar), kaydedilmemiş değişiklik onayı (Yeni/Aç), test
    kancaları paketten çıkar. Tasarım: Sahne A + Önizleme 1 + Kütüphane 1 (en küçük alt küme).
  - T0 kurulum + 2 spike (`studio-dev`) ∥ T0b fontlar/tweakpane (`lib-scout`) → dalga 1 paralel: T1 CSS/fontlar/dock
    teması (`designer`) → T1b tweakpane denemesi · T2 çerçeve + Viewport + düzen (`studio-dev` opus) · T3a Outliner +
    Kütüphane + şerit (`studio-dev`) · T3b Inspector + "+ Bağla" (`studio-dev` opus) · T4 line + text + atlaslar
    (`operator-author`) · T5 platform/Electron/derleme (`studio-dev`) · T8a e2e altyapısı → T6 entegrasyon →
    T7 birim ∥ T8b e2e → kapı → T9 inceleme → T10 belgeler.
  - **F6b (ADR-0020 Varlıklar Kabul; tamam):** görsel, video, 3D model, varlık
    deposu, `asset` parametre türü, proje dosyası v2.
    **Plan:** `docs/phases/F6b-plan.md` (F6-plan'daki T11–T15 / E72–E78 taslağının yerine geçer; kabul K21–K41,
    test kimlikleri U-ASSET/U-FILE-v2/U-EL-ASSET/U-ASSET-PLAT/U-ASSET-RENDER/U-OBJ-7..9/U-UI-ASSET, E72–E85).
    T10b spike (`studio-dev` opus: `varlik://` Range/CORS, CSP + Draco/Meshopt wasm, H.264, IPC hızı) ∥ T10c fikstür
    araçları (`lib-scout`) ∥ T15a e2e altyapısı + fikstürler (`e2e-verifier`) → T11a-0 config sözleşmesi → dalga 1
    paralel: T11a çekirdek + graph + proje v2 (`studio-dev` opus) · T11b platform + Electron depo/protokol/IPC + CSP
    (`studio-dev` opus) · T12a render yükleyicileri (`operator-author` opus) · T12b image/video/model
    (`operator-author`) · T13a Inspector satırı + bırakma alanı (`studio-dev`) · T13b stiller (`designer`) → T16
    entegrasyon → T14 birim ∥ T15b e2e → kapı → T17 inceleme → T18 belgeler. Açık soru: ikili fikstürlerin git'e
    konması (≤ 1,5 MB).

## F7: Sinyaller ve bağlama (MVP)

- [x] Ses analizi (mikrofon + dosya), LFO (el/poz → F7b)
- [x] Parametreyi bağlama: aralık, yumuşatma, eğri, ters çevirme (motor; tasarımlı "+ Bağla" menüsü F6)
- **Kabul:** Sentetik ses (2 Hz bas darbesi) → bağlı parametre aynı ritimde değişir. Sahte kamera videosunda el → el sinyali var.
- **Plan (çekirdek tur, arayüzsüz):** `docs/phases/F7-plan.md`, rapor `docs/phases/F7-rapor.md` (görevler T0–T8, kabul kriterleri K1–K19, test kimlikleri
  U-SIG/U-LFO/U-AUD/U-EL-MIC/U-STR, E45–E55). Karar: ADR-0019 Girdi sağlayıcıları ve sinyal değerlendirme
  (Kabul, gece özerk yetkiyle; sabah teyit). Dal `faz/07-sinyal-cekirdegi`, ~2 saat.
  - Dalga 1 (paralel): T1 bağlama motoru + köprü (`studio-dev` opus) ∥ T2 `lfo` + `audio` operatörleri + saf ses
    öznitelikleri (`operator-author`) ∥ T3 ses sağlayıcısı + realtime-bpm-analyzer + Electron mikrofon izni + fikstür
    (`studio-dev`) → T4 entegrasyon (`main.js`, config, `window.studio.inputs.audio`, teknik kabuk düğmeleri)
  - Dalga 2: T5 birim (`test-engineer`) ∥ T6 e2e (`e2e-verifier`) → kapı koşusu → T7 inceleme → T8 belgeler
  - İlkeler: store yalnız taban değer; çözülmüş değer köprüde, geçmişe/otomatik kayda girmez; sinyal yok/izin reddi →
    taban değer; ses kaynağı proje durumunda değil, kendiliğinden açılmaz; worklet `?url` ile ('self' CSP).
  - Kapsam dışı: **F7b** el/poz (MediaPipe, 1€ filtresi; kamera hattı F8 ile ortak), "+ Bağla" menüsü ve kaynak
    seçici (F6 tasarımı), telefon sinyali, butterchurn.
- [x] **F7b:** el/poz sinyalleri (sahte kamera videosunda el → el sinyali), F8 kamera hattıyla birlikte (**F8a'da**, `docs/phases/F8-plan.md`).

## F8: Beden efektleri + kalibrasyon taşıma (MVP) · F7b el/poz ile birlikte

- [x] Segmentasyon, maske, kenar alanı, yüz koruma platform katmanında (F8a)
- [x] 5 efekt operatör olarak (gommage, silhouetteGlow, neonGlitch, hologram, cyberScan) (F8a)
- [x] Önizleme görünümleri 1–4, Vision paneli A (maske katmanları), overlay'lar (F8b1)
- [x] Kalibrasyon arayüzü: kurulum sihirbazı, Tetikle/Sıfırla (F8b2; kalibrasyon çekirdeği F8a'da)
- **Kabul:** F2 baseline regresyonu, yüz koruma testi, CPU/GPU noise eşleşmesi; sahte kamera videosunda el → el sinyali (F7b).
  Kullanıcı: gerçek kamera + projektör.
- **Plan:** `docs/phases/F8-plan.md` (F8a görevleri T0–T15a, kabul K1–K24, test kimlikleri U-CAM/U-VIS/U-MASK/U-DIST/U-FACE/
  U-SAFE/U-1EURO/U-HAND/U-POSE/U-CAL/U-SET/U-BODY/U-POST/U-LEG/U-EL-CAM/U-STR-F8, E86–E102; F8b T20–T29, E103–E109).
  Yeni ADR'ler (**Kabul, 2026-12-01**): ADR-0021 Vision hattı, ADR-0022 Yüz koruma kaynağı ve fail-safe,
  ADR-0023 Kalibrasyon ve kurulum verisi. İki kapı (F6a/F6b emsali); **F8a önce yürür:**
  - **F8a (arayüzsüz çekirdek, ~7,5 saat):** kamera sağlayıcı + Electron video izni, vision (selfie + poz-lite + el, 1€), maske/kenar
    alanı/`ctx.body`/gövde quad'ı/postfx, kameradan yüz koruma (yedek elips + bayat vision), kalibrasyon çekirdeği + otomatik çözücü,
    `fromLegacyEffect` + 5 efekt, `hand`/`pose` sinyalleri. Teknik kabuk düğmeleri (F5/F7 emsali).
    T1 spike ∥ T2 lib-scout → T3a config → dalga 1 paralel: T3 kamera, T4 vision, T5 saf çekirdek, T6a gövde katmanı, T6b yüz kaynağı,
    T7a köprü + silhouetteGlow, T15a e2e altyapısı → dalga 2: T7b gommage ∥ T7c 3 efekt ∥ T8 hand/pose ∥ T10 kalibrasyon çalıştırıcı
    ∥ T9a entegrasyon → T9b → T11 birim ∥ T12 e2e → kapı → T13 inceleme → T14 belgeler.
  - **F8b (arayüz, ~4,5 saat), ADR-0025 gereği iki kapı:**
    - [x] **F8b1 (~2,5 saat, onaylandı 2026-12-01):** T20 Önizleme görünümleri 1–4 ∥ T21 stil, T22 Vision paneli A (+ düzen ayarı altyapısı; B/C/D
      sonra) ∥ T23 stil, T24 overlay'lar. E2E yalnız Chromium (Electron'a dokunmuyor).
    - [x] **F8b2 (onaylandı 2026-12-02; çekirdek, ADR-0026; ayrıntılı plan `docs/phases/F8-plan.md` §2.2, T25a–T34, K45–K59, ~3 saat):** T25 Kurulum sihirbazı (yalnız Kamera, Projektör, Kalibrasyon adımları) ∥ T26 stil,
      T27 Tetikle/Sıfırla, E96 kalibrasyon testinin düzeltilmesi. Inspector grup başlıkları ve sihirbazın diğer adımları → Sonra.
      Kamera/projektör seçimi Electron'a dokunduğu için kapıda Electron projesi bir kez.
    - E103–E109 iki kapıya plan adımında dağıtılır. Tasarımlar seçili (`docs/design/README.md`); yeni /tasarim gerekmez.

## Öncelik sırası (2026-12-01, kullanıcı kararı)

Hedef: önce ana uygulama sahnede güvenle çalışsın. Telefonla ilgili işler bekler.

**Kapsam disiplini (ADR-0026).** Ölçüt: "Bu olmadan canlı gösteri baştan sona güvenle yapılamaz mı?" Evetse çekirdek.
Çekirdek akış: aç → kamera → efekt → projektör → hizala → gerekirse karart → kaydet → Windows'ta çalıştır.

**Çekirdek (şimdi, sırayla):**
- [x] F8b1: önizleme görünümleri, Vision paneli A, overlay'lar
- [x] F8b2: kurulum sihirbazı Kamera, Projektör, Kalibrasyon adımları; Tetikle/Sıfırla; teknik kabuk düğmeleri kalkar
- [x] F8b2: E96 kalibrasyon testi (`x0` 567/564,5, sınır 2 px; F8a'dan kalan) düzeltilir
- [x] F9: karartma (tek tuş siyah)
- [x] F9: kapanışta kaydedilmemiş değişiklik onayı
- [x] F9: macOS paketli uygulama testi (Windows şimdilik Sonra, 2026-12-02 kullanıcı kararı)

**Sonra (çekirdek bitince yeniden önceliklendirilir):**
- Windows + RTX 5070 paket testi ve Windows'a özgü konular (ekran kimliği kalıcılığı, kamera gizlilik istemi). Kullanıcı kararı
  2026-12-02: şimdilik yalnız macOS düzgün çalışsın; ADR-0009 kuralı (platforma özel kabuk komutu yok) sürer.
- F8b2 küçük inceleme bulguları (ROADMAP notları) · E82 Electron `watchVideos` · E89/E98/E110 flaky
- Vision düzeni B/C/D · kalibrasyon warp'lı önizleme · F8b1 küçük inceleme bulguları (ROADMAP notları)
- Sihirbazın Ses girişi, İnce ayar, Gecikme adımları; kurulum içe/dışa aktarma (E106) · Inspector grup başlıkları
- Ses kaynağını hatırlama · yanıtsız kamera izninde zaman aşımı
- Program/Preview + cue · kayıt · ~~yüzey mapping~~ (F20'ye alındı, Emre 2026-12-19)
- Telefon kumandası · içe aktarma (ISF / Shadertoy / GLSL / HTML Kaynak) · Node görünümü · TD köprüsü / `.toe` · ses üretimi

## F9: Sağlamlaştırma ("ana uygulama düzgün çalışsın") · çekirdek kesimi (ADR-0026)

- [x] Karartma (blackout): tek tuşla çıktı siyah, sahne güvenliği
- [x] Kapanışta kaydedilmemiş değişiklik onayı
- [x] macOS paketli uygulama (`npm run paketle`): kamera/model/wasm, `varlik://` + Draco, H.264, FPS, tek-örnek kilidi
      (Windows + RTX 5070 → Sonra, 2026-12-02)
- [x] Kullanıcının fark ettiği eksikler: bu turda yok; kullanıcı testi sonrası ayrı alt kapı (F9b), ADR-0026 ölçütüyle süzülür
- **Kabul:** her madde için e2e ya da birim testi; gerçek donanım maddeleri kullanıcı kontrolü ile (Mac).
- **Plan (2026-12-02):** ayrıntı `docs/phases/F9-plan.md` (T35–T46, K60–K80, E111–E121). Karartma: güvenlik bileşiminde tek uniform, `B` tuşu +
  projektör kartı, durum proje/undo/ayara girmez. Kapanış onayı: ana süreç `close` olayı (Electron) + `beforeunload` (tarayıcı). Paket: içerik
  denetimi + paketli `--smoke` raporu + tek-örnek betiği (`npm run test:paket`); kamera/Draco/H.264/ikinci ekran kullanıcı kontrolü. ≈ 3 saat, tek kapı.

## F9b: Kullanıcı testi eksikleri (2026-12-02) · alt kapılar, her biri `/faz` ile

Kullanıcı kararı 2026-12-02: önce F9 kapanır, sonra sırayla. UI mevcut tasarım diliyle (yeni ekran yok, `/tasarim` turu atlanır).
- [x] **F9b-1 Önizleme modu + sürükle-bırak:** önizlemede görünür "Kamera / Sahne" ayrımı (Sahne modunda kamera kapalıyken
      sahne nesneleri görünür; bugün Maske/Hizalama görünümü sahneyi hiç çizmiyor, `preview.js` previewPlan). Kütüphane
      öğesini önizlemeye ve Outliner'a sürükleyip ekleme. Finder'dan dosyayı önizlemeye/Outliner'a bırakma (bugün yalnız
      Kütüphane'deki küçük kutu, başka yerde sessizce yutuluyor, `main.js`). Bırakırken vurgulu çerçeve.
      **Plan (2026-12-02):** `docs/phases/F9b1-plan.md` (T47–T53, K81–K97, E122–E128). Kamera/Sahne = iki bağımsız katman düğmesi (yeni `sahne`
      katmanı, Shift+7, `previewPlan` sahneyi Maske/Hizalama'da da çizer); yerel HTML5 DnD (yeni bağımlılık yok); Electron'a dokunulmaz.
- [x] **F9b-2 Ses görselleştirici nesnesi:** gerçek dalga formu/spektrum; biçim (dalga, bar, daire), renk, kalınlık,
      konum/boyut/döndürme. Bugün yalnız `audio` sinyali + `line` sinüsü var.
      **Plan (2026-12-02):** `docs/phases/F9b2-plan.md` (T54–T58, K98–K120, E129–E136). Yeni `audioViz` nesne operatörü (`needs: ['audio']`,
      biçim Dalga/Bar/Daire); veri yolu: mevcut `AnalyserNode` tamponları → `ctx.inputs.audio.raw()` (ADR-0028, **Kabul 2026-12-02**;
      sessizde sessiz çizim, bar tabandan yukarı, radyal bar Sonra) → operatör içi saf biçimlendirme + dinamik geometri. Yeni bağımlılık yok, Electron'a dokunulmaz.
- [x] **F9b-3 Önizleme = çalışma alanı:** önizleme kamera merkezli değil, kamerasız da çalışan açık bir sahne paleti olmalı. Yeni
      "Düzenle" görünümü (varsayılan): projektör çerçevesi (16:9 sınır) ve hafif ızgara, kamera kapalı başlar; nesneyi tıklayıp seçme,
      sürükleyip taşıma, köşe tutamaçlarıyla boyutlandırma (Inspector ile senkron, undo tek adım); Kütüphane'den bırakılan nesne
      bırakılan noktaya yerleşir. Simülasyon/Maske/Hizalama/Çıktı kamera ve projeksiyon kontrolü için kalır. Kullanıcı isteği 2026-12-02
      (bugün yalnız Inspector kaydırıcıları var, önizleme "kamera görüntüsünün üstüne yerleştirme" gibi). Mevcut tasarım diliyle,
      `/tasarim` turu yok (kullanıcı kararı). Sıra: F9b-2'den hemen sonra.
      **Plan (2026-12-03):** `docs/phases/F9b3-plan.md` (T59–T75, K121–K151, E137–E148). Yeni `edit` görünümü (5. görünüm, tuş `5`, varsayılan; kamera Düzenle'de görünüm-yerel ve kapalı), çerçeve/ızgara/seçim kutusu/tutamaç
      yalnız önizleme DOM'unda (SVG katmanı; GPU/projektör çıktısına girmez, yüz koruma ve siyah zemin değişmez). Saf modüller `ui/edit/edit-geometry.js` + `edit-model.js`; operatör sözleşmesine isteğe bağlı `edit` + `bounds()`
      (yedi nesne operatörü); taşıma/boyutlandırma `node.setParams` + aynı `coalesceKey` = tek geri al; bırakma noktası `node.add.params`. **ADR-0029 (Kabul).** İki alt kapı: **F9b-3a** (görünüm,
      çerçeve/ızgara, seçme, taşıma; T59–T69) → **F9b-3b** (köşe tutamaçlarıyla boyutlandırma, bırakılan noktaya yerleşme; T70–T75). Yeni bağımlılık yok, Electron'a dokunulmaz. Dosya bırakma konumu, Esc iptali, ızgaraya yapışma Sonra.
- [x] **F9b-4 Görsele efekt (ADR-0027):** beden efektlerinde "Kaynak" seçici: Kamera bedeni ya da sahnedeki görsel.
      **Plan (2026-12-03):** `docs/phases/F9b4-plan.md` (T76–T86, K152–K179, E149–E156). Yeni `node` parametre türü (`accept:'maskSource'`, `''` = Kamera bedeni; kural 10, `node.remove` aynı reçetede başvuruyu temizler, geri al tutarlı);
      görsel alfa (yoksa parlaklık) maskesi + uzaklık alanı mevcut `Mask`/`DistanceField` ile CPU'da bir kez (en uzun kenar 512'ye küçültülür), maske uzayı görselin `x/y/height/rotation`'ından homografi; her beden efekti düğümü kendi `ctx.body` görünümünü alır
      (kaynak değişince derleme/yeniden kurulum yok, kamera çıktısı bayt aynı); `source` parametresi yalnız `_legacy/bridge.js`'te (5 efekt); Inspector'da mevcut select deseni (yeni tasarım yok). Yeni bağımlılık ve yeni ADR yok, Electron'a dokunulmaz, video yok.
      İki alt kapı: **F9b-4a "Motor"** (T76–T81) → **F9b-4b "Seçici ve bağlama"** (T82–T86).
  - [x] **F9b-4a Motor** (T76–T81, 2026-12-03 onaylandı)
  - [x] **F9b-4b Seçici ve bağlama** (T82–T86, 2026-12-03 onaylandı)
- **Sonra → F10'a alındı (kullanıcı kararı 2026-12-03):** kütüphane genişletme aşağıdaki F10 bölümünde. ISF/GLSL **içe aktarma** (kullanıcı dosyası) hâlâ Sonra.

## F10: Kütüphane genişletme · alt kapılar, her biri `/faz` ile (dal `faz/10-kutuphane-genisletme`)

Kullanıcı kararı 2026-12-03: beş madde de kapsamda (ADR-0026 "Sonra" listesinden açıkça öne alındı). Ayrıntı: `docs/phases/F10-plan.md`
(T87–T141, K180–K294, E157–E193); araştırma `docs/libraries/notes/F10-*.md`. Yalnız macOS. Electron'a dokunulmaz (F10e2 `assets` spec'i hariç).
**Her yeni operatör için zorunlu:** yüz koruma (`safety.js`/`output.js` diff boş, elips içi ±2/255, `B`) + saf siyah zemin + konsol temiz (plan "genel kural").
- [x] **F10a1 Çıktı efekti platformu (T87–T95, K180–K203, E157–E164, ~3 saat):** yeni `fx` türü (**ADR-0030 Kabul**): Kütüphane "Çıktı efektleri" grubu, sıralı zincir (`node.move`), güvenlik bileşimi son, siyah zemin sınıfları; 4 fx (Bloom, İz, RGB kaydır, Film gren).
- [ ] **F10a2 Çıktı efektleri koleksiyonu (T96–T100, K204–K213, E165–E168, ~3 saat):** 11 fx daha (toplam 15): kromatik, Sobel, nokta ekran, Gauss/yön bulanıklığı, anamorfik, ışık halesi, sepya, bleach, piksel, LUT. (ADR-0030 Kabul)
- [ ] **F10b Üretken dokular + ISF (T101–T108, K214–K228, E169–E172, ~3 saat):** tsl-textures lab (geçerse `/add-library`) + `uretkenDoku`; ISF 6 efekt elle TSL (Worley, Hyperspace nesne; Kaleidoscope, Bad TV, Comet Tails, Circular Feedback Mask fx; lisans başlığı tek tek). ADR-0030 Kabul.
- [ ] **F10c1 Parçacık/sim A (T110–T117, K229–K242, E173–E177, ~3 saat):** r181 TSL compute örneklerinden parçacık alanı, kar/yağmur, boids; ortak el/beden etkileşim yardımcısı.
- [ ] **F10c2 Sim B (T118–T124, K243–K254, E178–E181, ~3 saat):** sıvı/duman ızgarası, physarum, reaksiyon-difüzyon (kendi TSL); ping-pong yardımcısı.
- [ ] **F10d Fizik (T125–T129, K255–K266, E182–E185, ~2,5 saat):** matter-js (lab + `/add-library`), el/beden maskesiyle itilebilir top/kutu/parçalar.
- [ ] **F10e1 Varlık paketi A (T130–T135, K267–K280, E186–E189, ~3 saat):** Node indirme betiği, ~15 CC0 model (≤ 40 MB), Kütüphane "Hazır varlıklar", tembel içe aktarma (ADR-0020), THIRD_PARTY/atıf, paket boyutu ölçümü.
- [ ] **F10e2 Varlık paketi B (T136–T141, K281–K294, E190–E193, ~3 saat):** 5–6 HDRI (`model.ortam`, arka plan siyah), SVG şekil/ikon (PNG'ye rasterize), 5 OFL font (MSDF, Türkçe glif).
- **Açık sorular:** `docs/phases/F10-plan.md` §12 (ADR-0030 onayı, outliner bölümü için `/tasarim` atlansın mı, `hdri` türü ADR gerektirir mi, sıra, kesme kuralları, matter-js yedeği, Kenney seçimi).

## F11–F13: Test diyeti, çalışma alanı v2, efekt kütüphanesi (Emre kararı 2026-12-07, özerk yetki)

Plan: `docs/phases/F11-13-plan.md`. F10a2, F10b (fx kısmı) ve F10c bu plana katıldı. F10d (fizik), F10e (varlık
paketleri) ve F10b `uretkenDoku` "Sonra"ya indi.

- [x] **F11 Test diyeti (ADR-0031):** birim ≈ 500, e2e Chromium ≤ 45, Electron yalnız kendi dizini (≤ 12); yapı ve operatör testleri tek parametrik dosyada.
- [x] **F12a Çalışma alanı v2 tasarımı (ADR-0032 Kabul):** statik maket `docs/design/kaynak/ekranlar/calisma-alani-v2.html`, Emre onayladı (2026-12-08). F12b/F12c bu maketi ve maketin `:root` token bloğunu esas alır.
- [x] **F12b İskelet:** ikon şeridi, katlanır paneller, sahne modu (`Tab`), önizleme araç çubuğu, projektör çipi, yoğunluk.
  Plan: `docs/phases/F12b-plan.md` (T1–T10; yeni ADR yok).
- [x] **F12c Inspector grupları, Kütüphane v2 (ızgara + kategori + önizleme görseli), komut paleti (`⌘K`), çekmeceler.**
  Plan: `docs/phases/F12c-plan.md` (T1–T12; yeni ADR yok). Sapmalar: `scripts/thumbs.mjs` iskelet (çalışan sürüm F13a), Inspector grupları `temel|gelismis` (serbest gruplar yok), dockview düzen sürümü artmaz, çekmece yerel `<dialog>` + CSS. Sonda Electron tam paket bir kez.
- [x] **F12d Giriş ekranı ve proje türleri (ADR-0034 Kabul):** açılışta tür seçimi (beden / el-görüntü / ses / boş-karma), son projeler, otomatik kayıttan devam. Tür kilit değil, başlangıç önayarı. Plan: `docs/phases/F12d-plan.md`. Tasarım: C · Seç, önizle, karıştır (2026-12-08). Emre isteği 2026-12-08.
- [x] **F13a Stilize + renk (ADR-0033):** _asciiFx (aniso MIT) erken birleşti, 2026-12-08, v0.12.1 paketinde._ ASCII, dither, halftone, piksel, posterize, Sobel, Kuwahara, tarama, renk ayarı, gradyan haritası, LUT, termal, vinyet.
- [x] **F13b Retro/glitch + geometri:** CRT, VHS, glitch, Bad TV, kromatik, kaleydoskop, ayna, dalga, şok dalgası, lens bozulma, bulanıklık.
  Plan: `docs/phases/F13b-plan.md` (13 fx, 3 paralel operator-author: G1 retro, G2 geometri, G3 dilim/lens/kromatik/bulanıklık; yeni ADR yok). kromatikFx radyal, rgbKaydirFx yönlü: ayrı kalır. Yeni test dosyası yok; e2e 45/45 kalır (dilimlerle). `thumb.webp` render'ı kapsam dışı (Sonra).
- [x] **F13c Geri besleme + visualizer:** zoom geri besleme, Comet Tails, RGB iz, slit-scan; spektrum halka, dalga formu, spektrogram, lissajous; Milkdrop (butterchurn, lab).
  Plan: `docs/phases/F13c-plan.md` (4 halo fx `env.previous` ile, platform değişikliği yok; A1 zoom + canlı doğrulama kapısı → A2 diğer 3 fx; B spektrogram + lissajous; C audioViz `radyal` biçimi; `dalgaFormu`/`spektrumHalka` ayrı açılmaz, audioViz karşılar; Milkdrop Sonra; yeni ADR yok).
- [x] **F13d Simülasyon:** sıvı (el/beden itmeli), reaksiyon-difüzyon, sürü, parçacık alanı.
  Plan: `docs/phases/F13d-plan.md` (4 `object` operatörü, TSL compute; ortak saf `inject.js` 4 klasörde bayt-eş kopya; ölçüm `lab/sim/OLCUM.md`; yeni ADR yok).
- [x] **F14 Arayüz v3 (ADR-0035) · F14a, F14b, F14c tamam:** 3 alt kapı, her biri sonunda dur + onay. Plan: `docs/phases/F14-plan.md` (yeni ADR yok).
  - [x] **F14a** Grafit dili (tokens + Atkinson fontu), üst çubuk, diğer ekranlar (giriş, sihirbaz, Canlı modu, ayarlar) yeni dile, ses giriş/çıkış cihazı seçimi (T1-T13).
  - [x] **F14b** (iki alt kapı: **F14b1** spike + sütun iskeleti + rail kalkar, v0.18.0 · **F14b2** önizleme araç çubuğu, `⌘\`, Dengeli/Geniş/Ayar/Odak, panel sağ/sol, katlanır şerit 34 px, Canlı'dan fareyle çıkış düğmesi, v0.19.0): tek sağ sütun, esnek düzen (sürüklenen kenarlar). Ayrıntı `docs/phases/F14-plan.md` §F14b.
    - [x] **F14b1** spike + sütun iskeleti, rail kalktı, `Sahne | Kütüphane | Vision` segmenti (v0.18.0).
    - [x] **F14b2** araç çubuğu, şerit 34, `⌘\`, hazır düzenler, taraf değişimi, Canlı'dan fareyle çıkış (v0.19.0).
  - [x] **F14c** alan-kaydırıcı, bağlı parametre gösterimi, Kütüphane "Ekle ⌘K" katmanı, Vision Maske görünümü, proje dosyası sürükle-bırak (iki alt kapı).
    - [x] **F14c1** alan-kaydırıcı (göreli sürükleme), bağlı parametre kutusu, `.studyo` sürükle-bırak (v0.20.0).
    - [x] **F14c2** "Ekle ⌘K" katmanı (palet birleşimi), Maske'de katman listesi sağ sütunda, segment kalkar (v0.21.0).
  Otomasyon başlatmaz (2026-12-12 kararı).

## F15: Kullanım düzeltmeleri (Emre istekleri, 2026-12-13)

Emre'nin günlük kullanımda takıldığı yerler. ADR-0026 sınıfı: F15a ve F15b **Çekirdek** (veri kaybı, temel ekleme akışı),
F15c Emre'nin açık isteğiyle öne alındı. Kararlar (2026-12-13, Emre seçti): otomatik kayıt dosyaya yazar (ADR-0036),
renk sinyale bağlanınca paletin renkleri boyunca gezinir (palet yoksa A→B), Palet hem nesne renklerini çeker hem
isteğe bağlı çıktıyı palete eşler, sürükle-bırak hiç denenmedi (doğrula + görünür yap). Giriş ekranı için `/tasarim`
yok, mevcut Grafit diliyle genişletilir.

- [x] **F15a Kayıt + düzen** · dal `faz/15a-kayit-duzen` · ADR-0036
  - Dosya bağı kalıcı (açılışta geri kurulur, ⌘S diyalogsuz), kirli temeli diskteki dosya, dosyaya otomatik yazma
    (`fileDelayMs`, Ayarlar anahtarı, Canlı'da ertelenir), kurtarma yuvası sürer.
  - Giriş ekranında görünür "Projeler" bölümü: son projeler (ad, tür, tarih), boşken de görünür, "Dosyadan aç…".
  - Silme: Delete/Backspace odak metin alanında değilse her yerde seçili nesneyi siler (önizlemede tıklayıp seç + sil),
    "Silindi · Geri al ⌘Z" bildirimi; ⌘Z/⇧⌘Z mevcut.
  - **Kabul:** kaydet → kapat → aç → ⌘S diyalog açmaz ve proje temiz; değişiklik → `fileDelayMs` sonra dosya güncel;
    Canlı'da dosya yazılmaz; giriş ekranı son projeyi listeler ve açar; Inspector'a tıkladıktan sonra Delete siler,
    ⌘Z geri getirir. Electron e2e bu fazda koşar (`electron/` değişir).
  - Plan: `docs/phases/F15a-plan.md` (11 görev, tek kapı; bağ dosyası `otomatik-kayit.bag.json`, yeni kanallar `projectLink`/`projectAutoWrite`, saf `core/project/file-autosave.js`, `fileDelayMs` 2000; Canlı'da silme de kapalı; yeni ADR yok).
- [x] **F15b Sürükle-bırak** · dal `faz/15b-surukle-birak`
  - Gerçek Electron'da doğrula: ⌘K katmanından önizlemeye/katmanlara operatör, Finder'dan görsel/video/model/.studyo.
    Kırık yeri düzelt. Keşfedilebilirlik: boş sahne ve ⌘K katmanında "sürükleyip bırakabilirsin" ipucu.
  - **Kabul:** Electron e2e'de sentetik bırakma geçer; Emre gerçek Finder sürüklemesini dener.
  - Plan: `docs/phases/F15b-plan.md` (T0 Electron doğrulama + T1-T4 düzeltme/ipucu, 7 görev, tek kapı; yeni ADR yok; 7 olası kırık B1-B7, Canlı'da bırakma yok sayılır önerisi).
- [x] **F15b2 Kütüphane yan paneli** · dal `faz/15b2-kutuphane-paneli` · ADR-0038 (Kabul)
  - ⌘K katmanı kalkar; Kütüphane, dock'un yanında (Sahne sütununun karşı kenarında) ince, kalıcı bir yan panel olur
    (önizlemeyi örtmez, ~280 px, kenar düğmesiyle aç/kapa, kullanıcı ayarı, Canlı'da gizli); ⌘K paneli açar ve aramaya
    odaklar (açıksa kapatır); yazınca Komutlar; açılış pencere genişliği panel kadar artar. F15b bırakmaları sürer.
  - **Kabul:** ⌘K açılış ≤150 ms ve arama odaklı; panel açıkken önizleme kutusu ile panel kutusu kesişmez; Sahne sola
    alınınca panel sağa geçer; ray düğmesi ve durum yenilemede kalır; Canlı'da panel yok; panele/önizlemeye bırakma
    (png, `.studyo`, operatör) çalışır, sürüklerken panel görünür kalır; Electron pencere genişliği 1440 + panel
    (ekrana sığdırılır). Birim ≥774, Chromium 45/45, Electron 13/13. Electron e2e koşar (`electron/` değişir).
  - Plan: `docs/phases/F15b2-plan.md` (T1-T7, tek kapı; T2 bölünebilir; Esc paneli kapatmaz önerisi).
- [x] **F15c Renk bağlama + Palet** · dal `faz/15c-renk-palet` · ADR-0037 (Kabul 2026-12-13)
  - Renk parametresi sinyale bağlanabilir: sinyal 0→1 paletin renkleri boyunca (palet yoksa bağlantının A→B renkleri).
  - Renk parametresi palet rengine bağlanabilir ("Palet 1..N").
  - Palet nesnesi (tek, sahne düzeyi): renkler + ön ayarlar; eklenince nesnelerin renkleri palete çekilir; isteğe
    bağlı "çıktıyı palete eşle" (gradyan harita gibi son işlem, yüz koruması sonrası değil öncesi, siyah siyah kalır).
  - **Kabul:** bağlı renk sesle değişir (piksel); palet değişince bağlı nesneler değişir; çıktı eşleme açıkken boş
    sahne saf siyah, yüz koruması sürer.
  - Plan: `docs/phases/F15c-plan.md` + **ADR-0037 (Kabul)**: palet = tek `fx` düğümü `palet`, renk bağı `map.colors` + `kind:'palette'` bağlantı, OKLab, palete çekme tek geri al adımında.
    - [x] F15c1 (v0.25.0) · [x] F15c2 (v0.26.0) · [x] F15c3 (v0.27.0)
    Üç alt kapı: **F15c1** renk bağlama (A→B, T0-T8) · **F15c2** Palet düğümü + palete bağ + gezinme + Inspector (T9-T16) · **F15c3** çıktıyı palete eşle (LUT fx, T17-T20). Birim ≈ 774 → 820, e2e yeni test yok (45), Electron koşmaz.

## F16: Her proje dosyalı + giriş ekranında Projeler (Emre isteği, 2026-12-13) · ADR-0039 Kabul · dal `faz/16-proje-klasoru`

Emre: "Önceki projeleri gösteren kısım yok, sürekli kaydet istiyor, yeni proje açınca öncekini kaydet diyor; 'Kaldığın
yerden devam' yerine önceki projeler ve yeni proje açma yeri olmalı." Kök neden: dosyasız proje yalnız tek kurtarma yuvasında.

- [x] Yeni proje açıldığı anda `Belgeler/Stüdyo Projeleri/<ad>.studyo` yaratılır, bağ + son projeler (Electron).
- [x] Yeni/Aç/kapanışta "Kaydet?" yok (yalnız yazım hatasında). v0.27 kurtarma yuvası açılışta dosyaya dönüşür.
- [x] Ad değişince dosya adı değişir. (F16a, v0.28.0)
- [x] Giriş ekranı: "Kaldığın yerden devam" kalkar; Projeler (açık olan üstte) + Yeni proje; Esc açık projeye döner. Üst çubukta çift tıkla ad düzenleme. (F16b, v0.29.0)
- Plan: `docs/phases/F16-plan.md` (T1-T12). İki alt kapı: **F16a** çekirdek + Electron (T1-T7, v0.28.0: proje klasörü `Belgeler/Stüdyo Projeleri/`, `projectNextName/Create/Rename` kanalları, tembel boş proje, geçiş, ad değişince dosya adı) · **F16b** giriş ekranı (T8-T12, v0.29.0).
  Kararlar: boş proje dosyası ilk değişiklikte; yalnız klasördeki dosya yeniden adlandırılır; açık proje `current` bayrağıyla. T11 (üst çubukta ad düzenleme) Emre onayladı; recentMax 24. Birim ≈ 858 → 885, Chromium 45, Electron ≤ 13.

## F17: Bağ düzenleme: anında kalıcı, kaynak değiştirme, kazanç (Emre isteği, 2026-12-13) · ADR-0040 Kabul · dal `faz/17-bag-duzenleme`

Emre: "Bası seçince etkisini hemen sahnede göreyim, sonra tize geçeyim; bağı silmeden üzerine tıklayıp kazancını ya da
kaynağını değiştireyim." Emre'nin açık isteğiyle öne alındı (F15c gibi).

- [x] Bağ menüsünde çipe tıklamak hemen bağlar; alan değişiklikleri anında `connection.setMap` (alan başına tek geri al adımı). Düğmeler Kapat + Bağı kaldır.
- [x] Düzenleme kipinde kaynak çipleri seçilebilir: `remove` + `add` tek `coalesceKey`, tek geri al adımı.
- [x] `map.gain` (×0,25–×8, varsayılan 1): eşleme sırası normalize → kazanç → yumuşatma → eğri → ters → aralık. Dosya sürümü artmaz.
- [x] Bağlı kutu özetinde kazanç (≠ 1 ise "×N").
- **Durum (2026-12-13):** kapı testleri yeşil, v0.30.0 paketlendi, dal `faz/17-bag-duzenleme`'de commit. Emre teyit etti (2026-12-13), main'e birleştirildi.

Plan: `docs/phases/F17-plan.md` (tek kapı, v0.30.0, ≈ 2,5 saat; Electron'a dokunmaz, Electron e2e yok; yeni kütüphane yok).
- [x] T1 çekirdek (studio-dev): `config.connection.gain`, `schema.js` + `commands.js` `mapPatch` + `model.js` `canonicalConnection` (üçü de `gain` taşımalı, yoksa kayıtta düşer), `map.js` kazanç sırası.
- [x] T2 çekirdek birim (test-engineer) ‖ T3 `bind/model.js` + saf `bind/actions.js` (studio-dev) → T4 `bind/menu.js` yeniden yazım (studio-dev) → T5 CSS (designer) ‖ T6 UI birim (test-engineer) → T7 e2e (`ui.spec` E62, `signals.spec` E45, `helpers/ui.js`, `e2e.config.js` `bindText`) → T8 belgeler.
- [x] Kabul: K1-K14 (kazanç sırası ve şema, tek geri al adımı, kaynak değişimi tek ⌘Z + eşleme aynen, perf ≤ 0,5 ms, eski dosya bayt aynı, Canlı değişmedi). Birim ≈ 905-910, e2e sayı 45 sabit.

## F18: Spotify lirik girdisi (Emre isteği, 2026-12-13) · ADR-0041 Kabul (özerk yetkiyle, Emre teyit edecek) · dal `faz/18-lirik`

Emre: Spotify'da çalan şarkının sözleri sahneye girsin (TouchDesigner spotify-td'den esinlenme; kod kopyalanmaz). Emre'nin açık isteğiyle öne alındı (F15c/F17 gibi, ADR-0026).

- [x] Ana süreç Spotify'ı AppleScript ile yoklar (süreç yoksa açmaz), sözleri LRCLIB'den çeker ve `userData/lirik/` önbelleğine yazar; renderer yalnız IPC (ADR-0006: ağ yalnız yeni şarkıda, çevrimdışıysa önbellek / sessiz düşüş).
- [x] `lirik` sinyal operatörü: `satir` / `kelime` tetik zarfı, `satirIlerleme`, `sarkiIlerleme`, `caliyor` (her parametreye bağlanabilir).
- [x] `text` operatörü: metin kaynağı (`sabit | satir | sarki | sanatci | sarkiSanatci`), `reveal: kelime` (kelimeler tek tek belirir), düzenleme: `maxChars`, `maxWords`, `wrapWidth`, `lineHeight`, `letterSpacing`, `case`.
- [x] Ayarlar > Lirik: aç/kapat, zaman kaydırma (ms), durum, önbellek temizle.

Plan: `docs/phases/F18-plan.md` (≈ 4 saat, iki alt kapı). **F18a** veri hattı + `lirik` sinyali + Ayarlar kutusu (T1-T10, Electron'a dokunur, v0.31.0) · **F18b** `text` operatörü (L1, T11-T15, v0.32.0).
- [x] F18a: T1/T2 saf `core/lyrics` (LRC, satır bulma, kelime zamanı) · T3/T4 `electron/lib/lyrics.js` + IPC + Info.plist · T5/T7 sağlayıcı + `needs:'lyrics'` + test kancası · T6 `lirik` operatörü · T8 Ayarlar kutusu · T9 e2e (Chromium `signals.spec`, Electron `ui.spec`, `STUDIO_FAKE_SPOTIFY`) · T10 belgeler.
- [x] F18b: L1 `drawRange`/`width` lab doğrulaması · T11 saf yerleşim (`wrapWords`, `applyCase`, `wordGlyphCounts`) · T12 `text/index.js` · T13 birim · T14 e2e (`objects.spec`) · T15 belgeler.
- [x] Kabul: K1-K23 (LRC ayrıştırma, `osascript` süreç yoksa 0 çağrı, önbellekte ağ 0, `satir` zarfı e⁻¹ ± 0,01, kelime belirmesinde kutu sabit, eski proje bayt aynı, kare başı `setParams` ≤ 0,2 ms). Birim ≈ 910 → ≈ 975, yeni e2e dosyası yok.
- Kütüphane: yeni bağımlılık yok (LRC ayrıştırma, hece sayımı, osascript sıfırdan; gerekçe plan "Kütüphane adayları"). Sonra: Windows SMTC, kelime zamanlı LRC, çeviri, sıradaki şarkıyı önden yükleme.
- **Durum (2026-12-13):** F18a (v0.31.0) ve F18b (v0.32.0) kapıları yeşil, paketlendi, dal `faz/18-lirik`'te commit; Emre teyit etti (2026-12-13), main'e birleştirildi.

## F19: Nesne düzenleme: döndürme, nesneye özel efekt, çoğaltma (Emre isteği, 2026-12-13) · bitti (v0.36.0, main 34e0581) · ADR-0042, ADR-0043 Kabul

Emre "ekleyelim, sonra bakarız" dedi; 2026-12-13'te sorular cevaplandı ve faz planlandı: `docs/phases/F19-plan.md` (≈ 8,5 saat, dört alt kapı, sıra a → b1 → b2 → c).
ADR-0026 sınıfı: Çekirdek değil (gösteri bunlarsız da yapılır), Emre'nin açık isteği olarak sırada. Yeni ADR'ler `Önerildi`: **ADR-0042** (fx hedefi + efekt katmanı, F19b),
**ADR-0043** (pano + `nodes.paste`, F19c); Emre kabul etmeden o kapılar başlamaz. Dal `faz/19-nesne-duzenleme`.

- [x] **F19a Serbest döndürme** (v0.33.0, ADR gerekmez). Emre: İKİSİ DE. Tüm nesnelerde 2B düzlem `rotation` (derece) + önizlemede (Düzenle, ADR-0029 `edit`) döndürme tutamacı, Shift ile 15° adım;
  eksik 8 nesneye `rotation` (model, parçacıkAlanı, sürü, sıvı, reaksiyonDifüzyon, sesBulutu, lissajous, spektrogram); 3B model X/Y/Z üç eksen.
  - Görevler A1-A7: saf `rotatePatch`/tutamaç noktası → tutamaç + `startRotate` (tek geri al, Shift) → 4 + 4 operatör (`operator-author`) → birim → e2e adımı (`edit.spec`).
  - Kabul K1-K9: tek geri al adımı, 15° katı, 14 nesnede `edit.rotation` dolu, varsayılan 0 iken proje dosyası ve baseline bayt aynı. Sim nesnelerinde yalnız çizim döner (plan açık soru 1).
- [x] **F19b Efekti yalnız seçili nesnelere uygulama** (ayna dahil; ADR-0042 bloklu). Emre: "efekti sahneye direkt de ekleyebilmeliyim, bir nesnenin üstüne direkt sürükleyerek de".
  fx düğümüne `targets` (yok = tüm çıktı, dolu = nesneler, `[]` = hedefsiz); hedefli nesneler ayrı katmana çizilir, fx o katmana uygulanır, toplamsal bileşilir; yüz koruma ve saf siyah en sonda.
  - **F19b1** (v0.34.0) lab E1 (bileşim/havuz/grup taşıma/bellek ölçümü) → graph `targets` + `node.setTargets` → `fxLayers.js` + bridge + render sırası → birim + e2e (K10-K22).
  - **F19b2** (v0.35.0) kütüphane fx kartını Düzenle önizlemesindeki nesneye ya da Sahne satırına bırakma, boşa bırakınca tüm çıktı; Inspector "Hedef" bölümü; "Hedef yok" uyarısı (K23-K28).
  - Kararlar (ADR-0042): tavan `maxLayers 3` / `maxLayerRings 6` (E1 ölçer); geri besleme fx'leri desteklenir (katman başına kendi önceki-kare hedefi), **beden ışığı veren nesneler hedeflenemez** (`bodyLight`);
    hedef silinince fx kalır, atıl olur, tüm çıktıya DÖNMEZ; kopyada hedef aynı kalır.
- [x] **F19c Kopyala / yapıştır / çoğalt** (v0.36.0; ADR-0043 bloklu). ⌘C / ⌘V / ⌘D, sağ tık "Çoğalt" (ilk bağlam menüsü), yapıştırınca küçük ofset, tek geri al adımı (yeni atomik `nodes.paste`),
  projeler arası bellek panosu; **sinyal bağları kopyalanır** (kopya aynı sinyal kaynağına bağlı gelir, `map` aynen); fx kopyası aynı hedeflerle. Dizi çoğaltma YOK (Sonra); çoklu seçim YOK (Sonra).
  Electron menüsü Kopyala/Yapıştır özel öğe + Çoğalt ⌘D (Electron e2e +1 adım). Görevler C1-C8, kabul K29-K41.
- Test bütçesi (ADR-0031): birim ≈ mevcut (+≈ 80 vaka, 3 yeni saf modül dosyası), Chromium e2e ≤ 45 (yeni spec yok), Electron yalnız F19c.
- Kütüphane: yeni bağımlılık yok (ADR-0012 gerekçesi plan "Kütüphane adayları"nda).
- Açık sorular (Emre): plan sonu "Açık sorular" (sim döndürme, sağ tık menüsü tasarımı, toplamsal bileşim, katmana katılma, çoklu seçim).

## F20: Yüzey projection mapping (Emre isteği, 2026-12-19) · ADR-0046 Kabul (2026-12-19) · dal `faz/20-yuzey-mapping`

Emre: "Yüzeylere kendi efektlerimizi ekleyebilelim, her biri ayrı projeksiyon çıktısıymış gibi." Kararlar: **tek projektör** (tek çıktı penceresinde çok yüzey; çok projektör/pencere Sonra),
ilk kapıda **köşe (corner pin) + çokgen maske**; mesh/ızgara warp sonraki kapı. ADR-0026 sınıfı: çekirdek değil, VISION.md:14 + "Sonra"daki "yüzey mapping" Emre'nin açık isteğiyle çekirdeğe alındı.
Plan: `docs/phases/F20-plan.md` (≈ 9 saat, dört alt kapı, sıra a1 → a2 → b1 → b2). **ADR-0046 Kabul** (Emre, 2026-12-19). Arayüz /tasarim turuyla; çakışmada ışık toplanır; "ana katmanı gizle" Sonra.

- [x] **F20a1 Lab + model** (v0.39.0, onaylandı 2026-12-19; birim 1311/1311; lab: 4 yüzey 1080p 1,3-1,5 ms, 4K 2,6-4,8 ms, maske parça SDF; e2e E161 main'de de düşüyor, sebep v0.38 `fx.maxActive` 6→10, F20 dışı). `lab/surface` (perspektif-doğru bükme ağı, üçgenleme, kenar kalitesi, 4 yüzey ölçümü) · `surfaces` durumu + dosya **sürümü 3** (`migrations[2]`) · düğümde `surface` · komutlar (`surface.add/remove/update/reorder`, `node.setSurface`). Görevler Y1-Y6.
- [x] **F20a2 Render** (v0.40.0, onaylandı 2026-12-19; birim 1348/1348, e2e 16/17 (E161 bilinen, F20 dışı); köşe < 0,2 px, perspektif ≤ 0,3 px, 4 yüzey × 3 nesne 1080p CPU p95 1,9 ms; kapalı yüzey içeriği söndürülür). Yüzey başına sahne + HalfFloat hedef + homografi bükme ağı → program hedefine screen bileşim; sıra postfx → yüzey → tüm-çıktı fx → desen → **güvenlik (yüz koruma, karartma, siyah)**; yüzey fx zinciri; yüzey en-boyu `outAspect`; test deseni; test kancası (UI yok). Görevler Y7-Y12.
- [x] **F20b1 Yüzey listesi + atama + Inspector** (v0.41.0, onaylandı 2026-12-19; tasarım: Liste A, Hizalama B, İçerik A; birim 1398/1398, e2e ui/dnd/objects/boot/graph-render/edit 14/14; 2 düzeltme turu; Chromium e2e 48 > 45 bütçe, F20b2'de birleştirilecek; renk sıraya bağlı, silince kayar). Sahne listesi "Yüzeyler", nesneyi yüzeye sürükle/ata, Inspector köşe sayısal alanlar + test deseni. Görevler Y13-Y17.
- [x] **F20b2 Köşe/maske tutamaçları + yüzey içeriği düzenleme** (v0.42.0, onaylandı 2026-12-19; tasarım: Hizalama B + İçerik A; birim 1427/1427, e2e 11/11 + önceki tur graph-render/black/preview/audio-viz; K17 40 px ±1, K18, K19 0,7 px; Chromium e2e 45/45 bütçe; büyüteç gerçek GPU'da görülmedi, RTX 5070 ölçülmedi). Önizleme "Yüzeyler" görünümü (4 köşe tutamacı, ok/Shift+ok ince ayar, maske noktası ekle/sil/sürükle), yüzey içeriği görünümü (Düzenle araçları yüzey en-boyuyla). Görevler Y18-Y21.
- Kararlar (ADR-0046): ana katman (`surface` yok) bugünkü gibi çıktıya çizilir, atanan nesne ana katmandan çıkar; beden efektleri (`bodyLight`) yüzeye atanamaz; toplamsal ışık (üst üste binince toplanır); yüz koruma + karartma tüm çıktının son katmanı.
- Test bütçesi (ADR-0031): birim +≈ 90 vaka, 4 yeni saf modül dosyası; Chromium e2e 45'te kalır (yeni spec yok); Electron'a dokunulmaz. Kütüphane: yeni bağımlılık yok (homografi `core/calib/homography.js`, üçgenleme three `ShapeUtils`).
- Sonra: mesh/ızgara warp, kenar yumuşatma/karıştırma, çok projektör, yüzeye beden efekti, yüzeyli fx'e nesne hedefi, ana katmanı gizle, projektör penceresinde doğrudan köşe sürükleme, yüzey ön ayarı dışa/içe aktar.
- Açık sorular (Emre): tasarım turu mu tasarımsız mı; opak "üstteki örter" kipi; "ana katmanı gizle" gerekli mi (plan sonu).

## F21: Kamera hattı: gecikme ve kasma (Emre isteği, 2026-12-21) · ADR-0047 Kabul (Emre, 2026-12-21) · bitti (v0.45.0) · dal `faz/21-kamera-hatti`

Emre: kamera maskesi gecikmeli ve kasıyor, ağır efektte (neonGlitch: vision 30 → 9 Hz) daha çok. Nedenler (kodda doğrulandı): kare gönderme ve sonuç uygulama render tikine bağlı, seg sonucu poz/el'i bekliyor,
maske 1280×720 tam çözünürlükte (ana iş parçacığında 921k piksel EMA), maske boyutu kırpma ↔ tam kare geçişinde değişiyor (EMA sıfırlanır, GPU dokusu yeniden kurulur), sabit EMA α=0,6. ADR-0026 sınıfı: Emre'nin açık isteğiyle çekirdeğe alındı.
Plan: `docs/phases/F21-plan.md` (≈ 6 saat, üç alt kapı, sıra a → b → c, Electron'a dokunulmaz, yeni kütüphane ve yeni spec yok). **ADR-0047** yalnız ADR-0045 §2A'yı kabul eder (§1 guided filter, §3 canlı ayarlar kapsam dışı, ADR-0045 Önerildi kalır).

- [x] **F21a Ölçüm altyapısı + baseline** (v0.43.0; davranış değişmez). `vision.stats()` genişler (`camHz`, `visionHz`, `glassToApply`, `glassToMask`, `maskApply`), `npm run olcum:vision` (ayrı Playwright config, sahte kamera, S0 boş sahne / S1 neonGlitch), baseline plana yazılır. Görevler L1-L4.
- [x] **F21b Vision'ı render'dan ayır + seg önceliği** (v0.44.0). rVFC'de kare gönderme, `onmessage`'da sonuç uygulama, `maskResult` mesajı `result`'tan önce; yüz koruma bayatlık sözleşmesi değişmez. Hedef: S1 `visionHz ≥ 25`, `glassToMask p95` baseline'dan ≥ %40 düşük. Görevler L5-L8.
- [x] **F21c Sabit maske boyutu + uyarlamalı EMA worker'da** (v0.45.0). 640×360 sabit maske (boyut hiç değişmez), yeniden örnekleme ve piksel başına uyarlamalı EMA worker'da, `Mask.adopt` (ana iş parçacığı `maskApply p95 < 0,5 ms`). Görevler L9-L14.
- Kullanıcı kontrolü (Emre): `latency.js` ile gerçek kamera → projektör gecikmesi önce/sonra, hızlı harekette kenar gecikmesi/titreme (d0/d1 ve Yumuşatma ayarı), 640×360 kenar kalitesi, neonGlitch'te kasma; Windows + RTX 5070 Sonra.
- Test bütçesi (ADR-0031): birim +≈ 40 vaka, 2 yeni saf modül dosyası; Chromium e2e 45'te kalır (yeni spec yok; ölçüm `test/perf` ayrı config); Electron e2e yok.
- Sonra: ikinci vision worker (yalnız ölçüm yetmezse, yeni karar), ADR-0045 §1 guided filter ve §3 canlı maske ayarları.
- Açık sorular (Emre): d0/d1/alphaMin canlı ayarı, 640 mı 960 mı genişlik, K4-K5 sayılarının baseline sonrası sıkılaştırılması, ikinci worker (plan sonu).

## Sonraki fazlar

P2 ve P3 satırları; sıra P0–P1 bitince yeniden gözden geçirilir.

---

## Notlar ve ölçümler

Eski prototipin ölçümleri: `docs/archive/PLAN-v1.md` §10 ve faz notları.

- _F1 (2026-11-30):_ Kod yok, ölçüm yok. 7/7 ekran için seçilen tasarım `docs/design/README.md` ve ADR-0011'de.
  Açık sorular (V kısayolu, Ayarlar ekranı, tarayıcı kısayolu, telefonda sensör sekmesi) README'de.
- _F12d (2026-12-08):_ Birim 559/559. e2e Chromium tam 42/45 (E36 test hatası düzeltildi; E91 bloom ve E124 yükte dalgalandı, tek başına yeşil), Electron 11/12 (E43 smoke: açık eski `Playground.app` tek kopya kilidi; uygulama hatası değil). Chromium tam 4,0 dk, Electron 40 s. Test modunda giriş ekranı yalnız `?giris=1` ile açılır; Electron production e2e'de yardımcı Esc ile kapatır.
- _F13a (2026-12-09):_ 13 fx (ascii, dither, halftone, piksel, posterize, kenar, kuwahara, tarama, renkAyar, gradyanHarita, LUT, termal, vinyet). Birim 585/585, e2e Chromium 45/45 (3,6 dk). 15 görselde en koyu şerit ve köşe maks 0. fx e2e `maxActive`=6 dilimleriyle; E161 yüz koruması "fx elips içine ışık eklemez" (tek yönlü; koyulaştıran fx'ler yüzü karartır). Headless rAF 60 fps (vsync; gerçek GPU ms ölçülmedi).
- _F13b (2026-12-09):_ 13 fx (crt, vhs, glitch, kotuTv, dilim, kromatik; ayna, kaleydoskop, dalga, şok dalgası, lens bozulma, bulanıklık, yön bulanıklığı). Hepsi kendi TSL; r181 hazır blur/kromatik düğümleri derleme gerektirdiği için kullanılmadı. Bulanıklıklar `halo`, diğerleri `zero`. glitch/dilim `hiz`/`tohum` bağlanamaz (≤ 12 Hz kıskacı delinmesin). crt tarama çizgisi 2–4 px/çizgide ortalamaya erir (önizleme = projektör 1,52/255). Birim 611/611; e2e Chromium tam paket 41/45 → düzeltme sonrası fx.spec + assets.spec yeşil (tam paket yeniden koşulmadı). 6 fx zinciri headless 59,9 fps. thumb.webp render'ı Sonra.
- _F13c (2026-12-12):_ 4 geri besleme fx (zoomGeriBesleme, kuyrukluYildiz, rgbIz, slitScan; `env.previous`, halo, `max(girdi, önceki×sönüm)`), spektrogram + lissajous nesneleri, audioViz `radyal` biçimi; ek: sesBulutu (GPU compute ~100k parçacık, ses spektrumu). Birim 635/635; e2e Chromium 45/46 tam paket (4,2 dk), düşen E91 cyberScan yüz kısma 0,782 < 0,8 F13c dışı ve kararsız (yeniden 2/2 geçti). sesBulutu headless 60 fps. Milkdrop Sonra. Paketleme yapılmadı (ertelendi).
- _F13d (2026-12-13):_ sivi (Pavel Dobryakov MIT portu, 256×144 Jacobi 20, 1,4 ms), reaksiyonDifuzyon (Gray-Scott, 4 ön ayar, gezen otonom tohum), suru (boids O(N²), 1024/4096), parcacikAlani (curl, 100k/200k). Hepsi `needs:['body','hand']`, kamera yokken otonom. Birim 646/646; e2e Chromium 46/46 tam paket (5,7 dk). Sim dilimi (ses-bulutu.spec, bloom kapalı): kutu dışı 0, siyaha iniş sivi 360 / RD 120 kare, yüz çekirdeği kısılıyor, WGSL uyarısı 0, tek tek ve dördü birlikte 60 fps (headless, rAF tavanı). lab ölçümü: dördü ağır ayarda ~4,2 ms/kare. El etkileşimi e2e'de koşulmadı (kullanıcı kontrolü). Paketleme yapılmadı (ertelendi).
- _F14a (2026-12-13, v0.17.0):_ Grafit tokens (`muted` #918B81, field üzerinde 4,58:1), Atkinson Hyperlegible Next/Mono (@fontsource 5.3.1, OFL; DM Mono yalnız asciiFx atlası için kaldı, Manrope çıktı), üst çubuk 44 px (Kurulum/Sahne/Canlı, cihaz metinleri, fps, Karart, Ayarlar), giriş/sihirbaz/Canlı/Ayarlar/Vision yeni dilde (düzen aynı), ses giriş/çıkış cihazı (`playground.audio.devices`, `setSinkId` Electron 45'te var; Windows denenmedi). Birim 687/687; e2e Chromium tam paket 45/46 (5,9 dk, E62 LFO rengi config'te güncellendi), düzeltme sonrası W1/signals/fx/ui/boot hedefli yeşil, sayı 45; Electron smoke 2/2. 2 otomatik düzeltme turu (asciiFx DM Mono regresyonu, `.st-led`, eksik uyarı, menü kapanışı, meta metin mono→UI fontu).
- _F14b1 (2026-12-13, v0.18.0):_ dockview-core 8.11.0 spike geçti (geri düşüş yok; kısıt kutuya +3 pad, `setVisible(true)` sonrası `setSize` yeniden, `fromJSON`/`clear` sonrası `dock.layout(w,h,true)` zorunlu, taraf değişimi `clear()`+yeniden kurma). 1440×900 Dengeli: önizleme 1080×740, sütun 340, sahne/inspector 300/538, sash 260/480 kıstırma ve yenilemede ±3. Sütun gizliyken önizleme 1428 (dock dolgusu 6+6). Dock kaydı v3, workspace v2 (eski sessiz varsayılan). Birim 700/700; e2e Chromium tam 46/46 (6,0 dk; sayı main'de de 46, ADR-0031 ≤45 F14b2'de birleştirmeyle düzeltilecek), düzeltme sonrası W1/preview/dnd/trigger 4/4; FPS 60. 1 düzeltme turu (gizli grupta pin, sash genişliği debounce kaybı, resetLayout restoring, yazım).
- _F14b2 (2026-12-13, v0.19.0):_ önizleme araç çubuğu üstte 40 px + "Düzen ▾" menüsü (`layout-menu.js`), Dengeli/Geniş/Ayar/Odak, panel sol/sağ (`dock.clear()` + yeniden kurma), `⌘\` (`toggleColumn`; TR Mac'te fiziksel `Backslash` tuşu), şerit kapalı 34, Canlı'dan fareyle çıkış `.scene-exit` (2500 ms söner, `aria-hidden`). Emre kararları: sütun gizliyken `.app-dock` yatay dolgu 0 (önizleme 1438, ≥1430), Kütüphane/Vision açıkken sahne grubu %60 (`sectionGrowRatio`, kayda yazılmaz). 1440×900: Dengeli 1080×740 / sütun 340, Odak 1438×842, Kütüphane oranı 0,600; FPS 60. Birim 709/709; e2e Chromium tam 44/45 (W1: fareyle preset seçimi sash işaretiyle eziliyordu), düzeltme sonrası workspace+preview 2/2; sayı 46→45 (face E39 birleşti). 2 düzeltme turu (preset/`widthDirty`, menü ve taraf odağı, `.scene-exit` aria).
- _F14c1 (2026-12-13, v0.20.0):_ Emre kararları: proje drop içerikten (`File.text()`, `getPathForFile` yok, ADR-0016 §3/ADR-0020 §2 korunur; ilk Kaydet "Farklı kaydet"), `⌘K` tek katman (F14c2), `/tasarim` yok, göreli sürükleme. Alan-kaydırıcı 28 px, eşik 3 px (`ui.slider.dragThresholdPx`), +60 px → Δ 1,19 (beklenen 1,192, 302 px genişlik, aralık 6); bağlı kutu `--signal-*` tek renk, etiket "LFO, değer", `Bağla` hover/odakta; drop: kirliyse onay, bozuk → onaysız ret, dialog açıkken ve Canlı modda yok sayılır, art arda bırakma koruması, pencere kalkanı `dropEffect='copy'` (dragover'da dosya adı okunamaz). Kontrast `signal-text` 7,05-8,01. Birim 728/728; e2e Chromium tam 45/45 (6,4 dk, sayı 45), Electron 13 koşu/12 test geçti (45 sn; `electron/` değişmedi). FPS 60. 1 düzeltme turu (inceleme: eşzamanlı drop, Canlı modda drop, uzantısız ad; e2e `openBind` hover). Gerçek Finder sürüklemesi kullanıcı kontrolü.
- _F14c2 (2026-12-13, v0.21.0):_ C3.0 spike: non-modal `<dialog>` `show()`, `dragstart` sonrası `opacity:0; pointer-events:none` ile Chromium'da sürükleme sürer, alttaki hedef `drop` alır, `dragend` gelir (geri düşüş gerekmedi; Electron 45 kullanıcı kontrolü). `ui/ekle-layer.js` tek katman (`⌘K`, Kütüphane v2 + yazınca Komutlar; eski palet kalktı), açılış medyanı 28 ms (≤150), 640 px, önizleme sahnesine göre konum. Segment, `workspace.section`, spring-load ve `#sol-tab-sahne` kalktı; Maske'de sağ sütun "Katmanlar" (260 px'te taşma yok); eski v2 `section` sessiz yok sayılır. `dom.js el()` dataset içindeki null'ı atlar (kilitsiz Vision satırına `data-locked="null"` düşüyordu). Canlı'da katman açılmaz. Birim 728/728 (net 0, yeni dosya yok), e2e Chromium 45/45 (6,5 dk), Electron yok (`electron/` değişmedi). FPS 60. 1 düzeltme turu (inceleme: dış Esc seçimi de temizliyordu, Canlı'da ekleme, resize konumu, takılı `data-dragging` yedeği, ölü kod).
- _F15a (2026-12-13, v0.22.0):_ ADR-0036: dosya bağı `userData/projeler/otomatik-kayit.bag.json` (yol renderer'a gitmez), `projectLink` `{name,text,newer}`, `projectAutoWrite` (diyalogsuz, dosya yoksa `lost`, yeniden yaratılmaz), dosya başına yazım kuyruğu; `core/project/file-autosave.js` (`fileDelayMs` 2000, Canlı'da ertelenir, `touch`/`kick`/`cancel`/`flush`), `checkDirty` async + flush (`dirtyCheckTimeoutMs` 800). Giriş "Projeler" bölümü, Ayarlar › Kayıt kutusu. Delete metin alanı dışında her yerde (Canlı/diyalog/menü/Maske hariç; kaydırıcıda yalnız Delete), "Silindi · Geri al ⌘Z". Ölçüm: değişiklik → dosya 3,2 s, Canlı çıkışı → dosya 26 ms, FPS 60. Birim 764/764; e2e Chromium tam 45/45 (6,6 dk), Electron 13/13 (E42 kanal listesi güncellendi); düzeltme sonrası hedefli Chromium 8/8, Electron files 2/2 + blackout/ui/projector yeşil. 1 düzeltme turu (inceleme: kaydırıcıda Backspace, Maske/menüde Delete, dışarıda değişen dosya, bırakmada bağ sırası, uçuştaki yazım, eşzamanlı yazım, yolsuz hata, sabit config'e). E41 "Kaydetme" adımı otomatik kayıt kapalı sınanır (ADR-0036 Zorlaşan).
- _F15b (2026-12-13, v0.23.0):_ T0 Electron yoklaması: gerçek fare (Playwright `page.mouse`) ile ⌘K → önizleme, sentetik png/webm/glb bırakma, giriş ekranına `.studyo` çalışıyordu. Düzeltilen: boş Outliner hedefi (`.outliner-empty` hedef), Ekle katmanı gövdesi dosya+operatör hedefi, katmandaki bırakma alanı `dropRouter` üzerinden (`.studyo` açar), hedef dışı dosyaya tek uyarı (`strayDropVerdict`), Canlı'da operatör/dosya bırakma yok sayılır + uyarı (`createDropRouter` `isLive`), iç hedef `defaultPrevented` ise dış hedef yalnız vurguyu temizler. İpuçları: `vp-empty-hint`, Outliner boş metni, `ekle-hint`, `giris-drop-hint`. Birim 774/774; e2e Chromium 45/45 (6,6 dk), Electron 13/13 (1,2 dk); sayılar artmadı (adım eklendi: dnd E124, Electron E80, E41). 1 düzeltme turu (katman vurgusu takılı kalıyordu, Canlı'da yanlış ileti, onAdded türü). Açık: içe aktarma sürerken Canlı'ya geçilirse düğüm eklenir (önceden vardı); gerçek Finder sürüklemesini Emre dener.
- _F15b2 (2026-12-13, v0.24.0):_ ADR-0038: ⌘K katmanı (`ekle-layer.js`) silindi, `ui/library-dock.js` yan paneli (280 px + 20 px ray, dockview kardeşi, Sahne'nin karşı kenarı, `libraryOpen` workspace kaydında, eksik → açık, sürüm 2). ⌘K: kapalı → aç + arama; açık + odak dışarıda → aramaya odak; odak panelde → kapat. Esc kapatmaz, ekleme/bırakma sonrası açık kalır, Canlı'da gizli. Electron pencere 1740 (`fitWindowSize`, workArea'da ortalanır); macOS Stage Manager açıkken OS 1579'a daraltıyor (workArea'ya yansımıyor; E67 istenen boyutu `studioShell.windowRequest` ile sınar). Ölçüm: ⌘K açılış medyanı 24,6 ms; 1440'ta önizleme panel açık 780 / kapalı 1060. Birim 791/791; Chromium 45/45 (6,7 dk); Electron 12/13 + E43 smoke paketli uygulama açıkken tek-örnek kilidine takıldı (ortam). 1 düzeltme turu (ad/ölü parametre/JSDoc, pencere konumu, ⌘K odak). Eşikler: Dengeli önizleme 1068→1048, ⌘\ 1430→1410 (ray 20 px).
- _F15c1 (2026-12-13, v0.25.0):_ ADR-0037 §2/§5: bağlantı `color` hedefe (`map.colors [A,B]` renk hedefte zorunlu, sayıda `colors-unexpected`, `range ⊂ [0,1]`; varsayılan `[taban, defaultBlend]`, taban beyazsa `defaultBlendAlt #00c8ff`). Evaluator: t → OKLab `lerpOklab` (bağlantı başına Lab önbelleği), sinyal yok → taban, aynı metin → setParams yok. `core/signals/color.js` el yazması (T0: culori 4.0.2 ile 5000 karışımda fark 0/255, 1,07 KB vs 16,4 KB, 100 karışım p95 0,034 ms vs 0,158 ms; three 0.181'de OKLab yok). 23 renkli operatörün hiçbiri renkte yeniden kurulum yapmıyor (T4 gereksiz; gommage parçacık rengi yalnız yeni parçacığa). UI: renk "Bağla", bağlı kutu (A/B seçici, 10 duraklı OKLab şerit, aralık; eğri şeride yansımaz). Ölçüm: sessiz piksel #ff0000, bas tepesi ≈(68,66,218) (fikstür bas ≈0,85-0,9). Birim 814/814; Chromium tam 45/45 (6,8 dk, düzeltme öncesi), düzeltme sonrası signals+ui 7/7. 1 düzeltme turu. Eski dosya bayt bayt aynı, sürüm artmadı.
- _F19a (2026-12-14, v0.33.0):_ Döndürme tutamacı (Düzenle, `ui.edit.rotateHandleOffsetPx` 24, Shift 15°, çift tık 0°, tek geri al, açı `(x,y)` pivotundan), 8 nesneye `rotation` (lissajous, spektrogram, sesBulutu, model, parcacikAlani, suru, sivi, reaksiyonDifuzyon; 14 `edit` nesnesinin hepsi), model X/Y/Z. Sim'lerde yalnız çizim döner (Emre kabul). Shape 90°: 288×108 → 108×288, spektrogram 432×86 → 86×432. Birim 1065/1065; e2e Chromium tam 47/49 (7,7 dk; K8 ölçüm yöntemi düzeltildi, E159 Bloom kararsız/F19a dışı, tek başına yeşil), sonra yeni testler E140/E144'e `test.step` olarak taşındı (sayı 45), edit.spec 2/2. 1 düzeltme turu (inceleme: hizalı metinde pivot, parcacikAlani yüz kontrolü dönmemiş konum). Electron yok.
- _F19b1 (2026-12-14, v0.34.0):_ ADR-0042 model + render (UI yok, F19b2). fx `targets` (yok = tüm çıktı, `[]` atıl), `node.setTargets`, `node.remove` hedef temizliği (tek geri al), `bodyLight` (5 eski beden efekti hedeflenemez), `fxTargets.planFxLayers` (sinyale bağlı `mix` etkin sayılır), `fxLayers.js` katman (HalfFloat, screen bileşim, paylaşımlı pingpong, postfx öncesi). Lab E1 (Mac headless 1080p): taban 2,1 ms, 3 katman × 2 halka 11,4 ms, + tüm-çıktı 6 halka 19,0 ms; screen bileşim (One,One HalfFloat'ta 1'i aşıyor; Emre teyidi). Hedefli piksel: A fark 255 / B fark 0; 4 küme → active 3, skipped 1; yüz kısması ve siyah zemin hedefli katmanda yeşil; headless 60 fps. Birim 1100/1100; Chromium tam 40/45 (3 yeni adım hatası düzeltildi, E53/E62 "Execution context destroyed" kararsız, yeniden yeşil), düzeltme sonrası fx+face+black 5/5; sayı 45. 1 düzeltme turu (dosyada geçersiz hedef projeyi reddediyordu → onarım + uyarı; pingpong bırakılmıyordu; hedefli↔global geçişte çift derleme; katman başına hata yalıtımı; boş katman atlama).
- _F19b2 (2026-12-14, v0.35.0):_ ADR-0042 UI: kütüphane fx kartı (ek MIME `application/x-studio-fx`) önizlemede nesne üstüne → `targets:[id]` (vurgu `.vp-edit-drop-target`), boşa → tüm çıktı, katmandaki nesneye → kümenin tümü + "Katmana eklendi", bodyLight → "Efekt eklenmedi" (bırakma iletileri artık durum satırında); Sahne nesne satırına bırakma, fx satırında hedef alt metni; Inspector "Hedef" (Tüm çıktı / Seçili nesneler, onay listesi, maxTargets 16 pasifleme, "Hedef yok" + "Tüm çıktıya uygula"). Birim 112 dosya (4'ü yük altında 5 s zaman aşımı, tek başına 195/195); Chromium K26-K28 yeşil (dnd.spec, E159), sayı 45. **Tam paket temiz koşulmadı:** makine 34 gün açık, swap 9,9 GB, yük ~10; E160 ve W1 rAF beklerken takılıyor, aynı takılma F19b1 koduyla da (önceden geçen) tekrarlandı → ortam. Emre onayıyla commit; yeniden başlatma sonrası tam paket borç. 2 düzeltme turu (maxTargets ayrışması, çift vurgu, odak, dispose sızıntısı, dockview `defaultPrevented` vurguyu söndürüyordu → `claimedDrag`, `.grp-count` W1'i bozuyordu).
- _F19c (2026-12-14, v0.36.0):_ ADR-0043: `core/graph/clipboard.js` (düz JSON pano, gelen sinyal bağları aynı kaynağa, olmayan kaynak atlanır + "N bağ atlandı", fx `targets` eşlemesi, maxNodes 64), atomik `nodes.paste` (tek geri al), `ui/clipboard-session.js` (proje değişiminde yaşar, art arda yapıştırmada ofset artar), ⌘C/⌘V/⌘D (metin alanı/seçili düz metin yerel; Canlı/diyalog/menü kapısı), sağ tık menüsü `ui/context-menu.js` (Sahne satırı + fx satırı + önizleme nesnesi; `.app-menu` görünümü, `/tasarim` yok, Emre onayı), Electron Düzen menüsü Kopyala/Yapıştır/Çoğalt (R7 kalıbı). Birim 1158/1158; Chromium tam 41/45 (8,1 dk; E144 test adımı hatası düzeltildi, E159 sunucu kopması, E160 ortam, W1 gerçek regresyon: F19b2 Hedef grubu ilk `details.grp` oldu → test parametre gruplarını seçecek şekilde düzeltildi), düzeltme sonrası edit+fx+workspace 7/7 (E160 dahil), sayı 45; Electron 13/13 (sayı F19 öncesi de 13). Headless 60 fps. 1 düzeltme turu (seçili düz metin kopyası, menü açıkken kısayol, boş menü, fx satırı menüsü, çoğaltma iletisi, bozuk pano, Mac Ctrl+tık). Tam paket temiz tek koşu yok (makine swap ~9,6 GB).
- _F2 (2026-12-01):_ M-serisi Mac, headless Chromium 159 (`channel: 'chromium'`), Metal WebGPU. Birim 88/88
  (~0,3 s), e2e 13/13 (~1,1 dk, 3 ardışık koşu yeşil). FPS 60 (16,67 ms), `ready` ~0,8 s. Yüz/gövde oranı (lineer)
  0,148 (bloom açık 0,090). Boş sahne tüm pikseller 0, efektli sahne 4 köşe 0. Gommage gövde RGB 204,196,200.
  Düzeltilenler: `solveHomography` tekil çözüm kontrolü; bloom halesi silüetten uzaklıkla sınırlı
  (`postfx.haloRadius 0.3`, `haloFade 0.15`); yüz kısması alt sınırı `face.dimMin 0.7` (ADR-0006, sahne kaydı ve
  panel artık yüz korumayı zayıflatamaz). Baseline'lar darwin-arm64'te; Windows'ta platforma özel üretilecek.
  Açık: Silüet Işığı iç kontur asimetrisi (sol kenarda içte ışık, sağda yok); maske yokken hale sınırsız.
- _F3 (2026-12-01, gece özerk yetkiyle onaylandı, sabah teyit):_ Electron 45.5.0 (Chromium 156, Node 24.22.3), macOS
  M-serisi, 120 Hz ekran. Birim 190/190 (~0,7 s), e2e 50/50 (Chromium 19 + Electron 31, 5,1 dk). WebGPU ek anahtarsız
  (apple/metal-3). FPS Electron 120 (displayFrequency oranı 1,0), Chromium headless 60. Açılış üretim `studioReady`
  ~1,1–1,3 s (ilk soğuk açılış ~13,6 s, shader derlemesi), projektör bağlı ~1,9–2,4 s, `--smoke` 1,3 s. MediaPipe
  segFps 29,6 / segMs 9,1. HTML Kaynak kopya CPU p50 0,1 ms (960×540 ve 1080p), GPU farkı gürültü düzeyinde.
  Shadertoy (Grid glow, CC0) çeviri farkı maks. 1/255; efekt ağır (Apple GPU 1080p ~42 ms, Electron 120 Hz'de ~65 fps).
  WS loopback RTT p50 1 ms. Paket (`npm run paketle`) macOS `.app` 365 MB, 11 s. Düzeltilenler: Electron'da sRGB renk
  profili testlerde açıkça verilir (E11/E14 kök nedeni P3 ekran); kumanda sunucusu bozuk URL'de çökme, start/stop
  yarışı, kalp atışı + hız sınırı; paketlide test ortam değişkenleri kapalı; alt çerçeve gezinme kısıtı; tek örnek
  kilidi; projektör ekranı sökülünce çerçeveli pencereye yeniden açılır; postinstall ağ yokken düşmez. macOS paket adı
  ASCII (`ü` NFD → SIGTRAP), Windows exe de ASCII. Açık: gerçek küçültmede projektör akışı (E21 `hide()` yedeğiyle),
  bindHost 0.0.0.0 (risk kabul, kumanda fazında tek arayüz), Windows/RTX 5070 ve gerçek ikinci ekran/telefon kullanıcıda.
- _F4 (2026-12-01, gece özerk yetkiyle onaylandı, sabah teyit):_ Gece kararıyla D4 visualizer, D7 Inspector, D9 sinyal
  işleme kullanıldıkları faza kaldı. Birim 268/268, e2e 82/82 (Chromium + Electron, 8,9 dk). Seçilenler: immer 11.2.14 +
  valibot 1.5.0 (F5; 1000 düğümde işlem p95 ≤ 0,28 ms, şema 1,5 ms), dockview-core 8.11.0 (F6; canvas ±0 px, FPS
  kaybı %0), three dahili yükleyiciler + three-msdf-text-utils ESM alt modülleri + msdf-bmfont-xml Türkçe atlas (F6;
  kare farkı ≤ 0,4 ms), MediaPipe el/jest/poz (F7; seg+el+poz p50 24,6 ms, bütçe sınırda), realtime-bpm-analyzer +
  web-audio-beat-detector (F7; 2 Hz bas → 120 BPM). Ret: meyda (spectralFlux bozuk), essentia.js/Hydra/@theatre/studio
  (AGPL), lygia (ticari kısıt), troika (WebGPU yok), NDI/Syphon/Spout (Electron 45 ikilisi yok). ADR-0015 Arayüz yığını
  Kabul (gece). Açık: gsap lisansı (kullanıcı kararı), MediaPipe test görsellerinin kökeni, Cinzel atlasında Türkçe yok,
  lab/proje-durum'da prototip anahtarı ve işlem doğrulaması bulguları F5'e kriter olarak taşındı.
- _F5 (2026-12-01, gece özerk yetkiyle onaylandı, sabah teyit):_ `app/` → `legacy/app/` (git mv; legacy birim 268/268,
  e2e 82/82 yeni yerinde). Yeni `studio/`: birim 279/279, e2e 41/41 (Chromium + Electron, 3 kasıtlı atlanan, 2,0 dk).
  Graph: 1200 düğümde komut p95 ≤ 0,30 ms, geri al 0,17 ms; 1000 tohumlu komutta undo/redo birebir; 50 graph'ta
  kaydet→aç eşit ve bayt aynı; 19,5 MB dosya 49 ms (tek geçişli döngü denetimi, maxNodes 5000 / maxConnections 10000).
  Boş sahne projektör + önizleme tüm pikseller 0; shape komuttan 1 kare sonra görünür; yüz/gövde oranı 0,15; güvenlik
  bileşimi 1080p ~1,2 ms/kare. Electron: `studioReady` ~330 ms, `--smoke` 0,55 s, 120 fps (120 Hz ekran), otomatik
  kayıt atomik + kapanış flush. Düzeltilenler (2 tur): açılamayan dosyanın yolu tutulmaz (belirteçli onay), O(V+E)
  döngü denetimi, siyah zemin kare içinde 3 kez + config derin donmuş, otomatik kayıt sıra numarası, BOM, kararlı
  bağlantı sırası, paketlide loopback origin kapalı, üretimde CSP, kapanış hatasında pencere kapanır; E42 anahtar
  listesi. ADR'den sapmalar F5-rapor'da. Açık: test kancası kodu üretim paketinde (çalışma anında kapalı) → F6;
  kaydedilmemiş değişiklik onayı → F6; yüz kaynağı F5'te sentetik, canlı yüz F8'de.
- _F7 çekirdeği (2026-12-01 07:30, gece özerk yetkiyle onaylandı, sabah teyit):_ Birim 381/381, e2e 63/63 (Chromium +
  Electron, 3 kasıtlı atlanan, 4,4 dk). Sentetik 2 Hz bas → bağlı opaklık 2,00 Hz (çözülmüş değer ve piksel, iki
  projede); BPM 120 (Electron üretim modu, CSP altında worklet); LFO → x 2,00 Hz; yüz oranı ses bağlıyken 0,152;
  köprü kare başı p95 0,1 ms (bütçe 0,5); ses açık/kapalı kare oranı ~1,0. Electron yalnız mikrofon iznine evet der
  (testte fake-ui bayrağı izin işleyicisini atladığı için Electron'da kaldırıldı). Düzeltilenler (1 tur): ses
  kaynakları arası yarış, dosya boyut/süre/tür sınırı, operatöre salt okunur ses cephesi, sayı olmayan hedef savunması,
  kaynak kaybı izleme, boş aralık reddi. Açık: düzeltme turunda ses e2e'leri bir kez 8 testte boş girdiyle düştü,
  tekrarında ve kapıda geçti (eşzamanlı oturum/ses aygıtı şüphesi, doğrulanmadı); F7b el/poz; tasarımlı bağlama F6.
- _F6a (2026-12-01, onaylandı):_ Birim 605/605 + perf 1/1, e2e tam koşu 97/98 (Chromium + Electron, 5 kasıtlı
  atlanan, 7,8 dk); düşen E59 Electron (test yardımcısı menü geri al IPC'sini beklemiyordu) düzeltildi, ilgili dosyalar
  Electron'da 16/16. Ekle → görünür şekil/çizgi/metin 1 kare (font ön ısıtması; önce metin 3–4 kare); Konum X +0,5 →
  projektör +270,00 px; önizleme FPS 60/60 (Chromium), 120/120 (Electron); UI saati p95 0,40/0,30 ms (20 nesne + 10
  bağ, sınır 1,5); panel yeniden boyut FPS oranı 1,00; şerit sapması 0,011/0,021, 30 Hz; LFO → x 2,00 Hz; yüz/gövde
  0,149–0,150; Playground.app 281 MB, test kancası dizgeleri 0. tweakpane ret (yerel renk girdisi). `npm test` =
  `vitest --exclude perf-core` + `test:perf` (perf testi paralel koşuda gürültülü; eşik aynı). Açık: karartma ve
  kapanışta kaydetme onayı sonraki faza; Windows DPR/klavye ve gerçek projektör okunurluğu kullanıcı kontrolünde.
- _F6b (2026-12-01, onaylandı):_ Birim 1050/1050 (+445) + perf 1/1, e2e 135/140 (5 kasıtlı atlanan, Chromium +
  Electron, 10,5 dk). Görsel ekle → `ok` ile aynı karede görünür (yer tutucu 1 kare); Konum X +0,5 → +270,00 px;
  Yükseklik 1 → 0,5: 360 → 180 px; video görünür 32–61 ms, kare farkı 81–86/255, döngü, Hız 2 → 1,995–1,998; model
  Dönüş Y farkı 133/255, ön yüz luma 0,871; yüz/gövde Görsel 0,15 / Video 0,079 / Model 0,162; Electron FPS 119,9 @
  120 Hz, UI p95 0,20 ms; 128 MB içe aktarma 213–286 ms (eşik 1000), notify p95 3–5 ms. Spike (T10b): `varlik://` 206
  aralık arama 3–6 ms, Draco wasm 20 ms (`'wasm-unsafe-eval'` ile; yoksa asılır → `decodeTimeoutMs`), H.264 Electron ve
  Chromium 159'da oynar, IPC ~600 MB/s, `maxTextureDimension2D` 8192 (adaptör 16384). `net.fetch(file://)` aralık
  yedeği ret (Range yok). Fikstürler depoda 103 KB (`--regen`: ffmpeg + gltf-transform 4.5.1; WebP Chromium canvas'tan).
  1 düzeltme turu (başarısız kira/URL bırakma, blob URL yarışı E84b, oturum iptali, Windows rename, model ışığı,
  bırakma alanı 178 → 82 px). ADR-0020 içi uygulama ayrıntıları teyitli (rapor). Açık: Windows (H.264, rename/antivirüs,
  paketli `varlik://`/Draco, Explorer bırakma, 1–2 GB), model ışığı beğenisi, E85 bir kez "Execution context was
  destroyed" (kaynak eşzamanlı değişirken; kapıda geçti), depo çöp toplaması ve "varlıklarla dışa aktar" ayrı iş.
- _F9b-4b (2026-12-03, onaylandı):_ Plan `docs/phases/F9b4-plan.md` T82–T86. 5 beden efektine ilk parametre `source` (`node`, `accept:'maskSource'`; `_legacy/bridge.js`,
  legacy params'a yazılmaz, yeniden kurulum yok), `image` manifesti `maskSource:{asset:'src'}`; köprü `sourceOf`/`syncBody` (çözülmüş `applied ?? params`, görsel kaynak varken kare başı izleme,
  bayat kamera yalnız kamera kaynaklı grubu kapatır, `bridge.bodySourceView.status`); Inspector `controls/noderef.js` (Kaynak = Görünür'den sonra ilk param satırı, canlı aday listesi,
  "Sahnede görsel yok", `data-status="missing"` + "Görsel dosyası bulunamadı"). Birim 1965/1965. e2e `image-source.spec` 7/7; tam Chromium (düzeltme öncesi) 152 geçti / 1 düştü (E89 flaky) / 2 skip.
  FPS 60 (4096² + 1 efekt; 3×3), `lastBuildMs` 11–13,5 ms (4096² için 42 ms idi: `createImageBitmap` resize ile eşzamansız ön küçültme), E154 elips dışı fark 0/255, E156 bant farkı 0/255.
  2 düzeltme turu (Kaynak satırı sırası, `stats().sources.count/lastBuildMs` + test kancaları, ölü `revision`, noderef odak, 4K ön küçültme). Açık: bağlanma anında bir kare atlama (33 ms),
  `enabled:false` görselin bağlı dönüşümü donar (risk 4, kabul), görsel kaynak varken kare başı tam `syncBody` (küçük GC), Electron'da piksel okuma ve K176–K179 kullanıcı kontrolü.
- _F9b-4a (2026-12-03, onaylandı):_ Plan `docs/phases/F9b4-plan.md` T76–T81. `node` param türü (kural 10, `node.remove` cascade, eksik operatöre başvuru korunur),
  `bodyImage.js` (alfa/parlaklık maskesi, `imageHomography` + `valid`), `bodyView.js`/`bodyFields.js` (düğüm başına `ctx.body`), `bodySources.js` (görsel kaynak kira/önbellek).
  Görünen değişiklik yok. Birim 1942/1942. e2e Chromium 145 geçti / 1 düştü / 2 skip (E89 gommage flaky: 8959,6 > 8154,3; main'de de 5'te 3 düşüyor; düzeltme sonrası
  `body-effects.spec` 10/10). FPS 60. 512² maske üretimi ~2 ms (Node, sahte tuval; tarayıcı ölçümü 4b E155). İnceleme: kritik/orta yok; 3 düşük bulgu 1 turda düzeltildi
  (bayat kamerada yeni görünüm gain 0, geçersiz dönüşümde ışık 0, eksik operatöre başvuru korunur). 4b'ye açık: gerçek görsel piksel okuma (tarayıcı/Electron protokolü),
  `assetId` değişiminde kısa boş maske, ilk yüklemede `missing` olan kaynağın yeniden denenmesi, görsel-yalnız sahnede haloK=1 piksel kontrolü.
- _F9b-3 (2026-12-03, onaylandı):_ Plan `docs/phases/F9b3-plan.md` (T59–T75, K121–K151, E137–E148), iki alt kapı (3a görünüm/seçme/taşıma,
  3b köşe tutamacı boyutlandırma + bırakma noktası), ADR-0029. 3b: birim 1859/1859; e2e Chromium tam koşu 145 geçti / 2 skip / 1 düştü
  (E89 gommage parçacık sayısı 8628,6 > izin 8154,3; tek başına geçti, flaky, 3b'den bağımsız), `edit.spec` son kodla 12/12. Boyut sürüklemesi
  FPS 60,0; yüz elipsi Düzenle ≡ Çıktı (108/108). İnceleme düzeltmeleri: kıskaç sonrası kayan nokta sınır aşımı, tutma ofseti, kilit sıfırlama.
  Electron'a dokunulmadı. Açık: genişlik ya da yükseklik sinyale bağlıysa köşe boyutlandırma tümden kilitli (tercih); E89 eşiği;
  K145–K151 kullanıcı kontrolü (tutamaç hissi, Retina, projektör, gerçek fareyle bırakma); Esc iptali/ızgaraya yapışma/ok itme Sonra.
- _F9b-2 (2026-12-03, onaylandı):_ Plan `docs/phases/F9b2-plan.md` (T54–T58, K98–K120, E129–E136). Yeni `audioViz` nesne operatörü
  (Dalga/Bar/Daire), `ctx.inputs.audio.raw()` (ADR-0028). Birim 1717/1717 (kapanışta koşuldu). E2E ve ölçüm ayrıntısı faz oturumunda kaldı,
  buraya aktarılmadı. Electron'a dokunulmadı.
- _F9b-1 (2026-12-02, onaylandı):_ Plan `docs/phases/F9b1-plan.md` (T47–T53, K81–K97, E122–E128). Birim 1662/1662; e2e Chromium 123 geçti /
  2 düştü / 2 skip (E104 ×2: 8. katman `sahne` ve Shift+7 = Sahne nedeniyle eski beklenti; güncellendi, yeniden 5/5), `dnd.spec` 12/12,
  E122/E123 geçti. Electron koşulmadı (dokunulmadı). Sürükleme sırasında FPS 60,2 (250 dragover), önizleme FPS 60, UI p95 0,3–0,4 ms.
  Düzeltilen: `dnd-model` id sınırı config'e (`ui.dnd.maxIdLength`), inceleme: dragover derinlik sayacı, drop ret yakalama, sekme yalnız
  ekleme olduysa açılır; `app.js` `panels.onizleme`. Sapma: Kamera/Sahne tek seçimli mod değil iki bağımsız düğme; sahne opaklığı < 1 iken
  Simülasyon `compose`. Açık: bırakılan noktaya yerleşme (Sonra); gerçek Finder sürüklemesi, gerçek yüzde önizleme kısması kullanıcı kontrolü.
- _F9 (2026-12-02, onaylandı):_ Plan `docs/phases/F9-plan.md` (T35–T46, K60–K80, E111–E121). Birim 1614/1614; e2e Chromium 110 geçti /
  1 düştü / 2 skip (E89 gommage bandı flaky: 8456 > 8154, tekrar 9477 geçti; F9 dışı), Electron 7/7 (E111, E117, E119). Karartma sırasında FPS
  Electron 119,9, Chromium 60. Paket (macOS arm64, ad-hoc imza): 326 MB, paketleme 11 s, `npm run test:paket` 10/10 (K74–K79), paketli
  `--smoke` webgpu=true, h264=probably, FPS 119,5 (min 50), açılış 2,4 s, ağ isteği 0, ikinci örnek 0,22 s'de çıkar. 1 düzeltme turu
  (inceleme): kirli denetimi yanıtsızsa kirli sayılır (sessiz kapanış/kayıt kaybı riski), Kaydet sonrası belirsizse açık kalır (`waitClean`
  ve `saveSettle*` kalktı), ölçüm sürerken karartma açılınca kalibrasyon iptal, `runSmoke` her koşulda çıkar, `SingletonLock` `lstat` ile.
  Açık: E89 eşiği, notarization yok (başka Mac'te Gatekeeper), Windows paketi Sonra, metin alanı odakta `B` çalışmaz (Karart düğmesi).
- _F8b2 (2026-12-02, onaylandı):_ Plan `docs/phases/F8-plan.md` §2.2 (T25a–T34, K45–K59). Birim 1550/1550; e2e Chromium 101 geçti /
  2 düştü / 2 skip (E105 düzeltildi, yeniden 9/9; E89 flaky, tek başına geçer), Electron 95 geçti / 3 düştü / 32 skip (E43: açık
  Playground.app tek-örnek kilidi, ortam; E82 `window.__videos` Electron'da init script uygulanmıyor, F8b2 dışı; E98 flaky). Sihirbaz açık
  UI p95 0,3–0,4 ms, FPS 60, abonelik sızıntısı 0; E96 sapma ≤ 0,3 px (kök neden test ölçümü: eşik 120 haleye denk geliyordu; torso kesiti
  alt-piksel kenar, `calibEdgeLevel` 180, sınır 2 px aynen); Electron ekran değişimi 208 ms (sahte iki ekran). Otomatik düzeltilen: manuel
  `setPoints` errorPx hesaplamıyordu (artık `solve`), reddedilen çözüm kayda yazılmıyor (`maxErrorPx`), main.js sarmalayıcısı seçeneği
  iletmiyordu. Not: 4 nokta çiftinde homografi tam oturur, errorPx ~0; asıl ölçü gövde ±3 px. Yeni kanallar `displaysList`,
  `projectorDisplaySet`, `displaysChanged`; `commands.canTrigger/canReset/supports`. Açık küçük bulgular: `clearDot` busy iken bayat
  durum, `import` projector kimliğini siler/başka makineninkini yazar, wizard close/open eşzamanlı yarışı, Windows kimlik aralığı.
- _F8b1 (2026-12-01, onaylandı):_ Plan `docs/phases/F8-plan.md` §2.1 (T19a–T31, K30–K44). Birim 1485/1485; e2e Chromium
  89 geçti / 2 düştü / 2 skip (yeni 13 senaryo yeşil). Düşenler F8b1 dışı: E96 kalibrasyon `x0` 567/564,5 (sınır 2 px) main'de
  de aynı sayılarla düşüyor (F8a'dan); E89 gommage bandı flaky (tek başına geçer). Overlay çizim p95 0,1–0,2 ms (bütçe 2),
  UI p95 0,3–0,4 ms, FPS Çıktı/Maske 60/60, Maske tint 90,70,127 (beklenen 90,70,127,5), iskelet 22 nokta ~0,7 s, el 21 ~0,8 s.
  Önizleme kamera tabanı `contain` (warp yok, rozet). İncelemede kritik bulgu (kapalı `<dialog>` kısayolları öldürüyordu)
  düzeltildi. Kasıtlı sözleşme değişiklikleri: K18 `safety.render` sayısı 2→3 + preview.js kontrolü, kısayol tabloları, sol
  panel 3 sekme. Açık: Çıktı görünümünde kamera uzaylı overlay'lar, Vision kapsamı (seçili/çıktı) yorumu, efektsiz kenar
  katmanı boş, küçük inceleme bulguları (kare başı ayırma, rt dispose, Esc katman seçimi, p95 kopyası, `edgeAlpha`).
- _F8a (2026-12-01, onaylandı):_ Rapor `docs/phases/F8a-rapor.md`. Birim 1405/1406 (düşen U-PERF K12 yalnız tam paralel
  koşuda, tek başına p95 0,36 / 2 ms), e2e son koşu Chromium 19/19 + Electron 6/6 (vision/el/beden/sinyal). Vision
  worker'da (ADR-0024; T1: ana iş parçacığında 120 Hz oran 0,61): FPS oranı 1,00 (60/60, 120/120), seg/poz/el p50
  9/9/7 ms, rtt ~18 ms. Yüz koruma gerçek hat oran 0,087; kamera durunca ışık 0 ≤ 655 ms; gommage F2 gövde RGB birebir;
  K6 2,59e-4 (aynı ortamda legacy 2,6e-4, eşik 3e-4); K2 hologram/cyberScan A/B kısma %84,7–87,6; el present 924 ms σ 0.
  Paket +~43 MB (wasm 29, model 14). Açık: gerçek webcam/projektör/Windows, el-poz eşikleri, fikstür fotoğraf lisansı,
  gommage Inspector alt grupları, cyber ortak kodu 3 kopya, yanıtsız izin isteminde zaman aşımı yok.
- **F10a1 (2026-12-05, onaylandı):** `fx` türü + `core/render/fx.js` (halka başına ara hedef, ping-pong) + 4 fx (Bloom, İz, RGB kaydır,
  Film gren). Birim 2070/2070; e2e Chromium 155 geçti + `dnd.spec` seçici düzeltmesi sonrası 12/12 (tam paket yeniden koşulmadı);
  Electron koşulmadı (dokunulmadı). Headless Mac: 4 fx + 1 nesne 60 FPS, beden + postfx + fx Bloom 60 FPS, LFO'lu Bloom builds 1→1;
  lab: 15 düğüm kullanılabilir, 16'lı zincir 1,44 ms (640×360). Düzeltilen: E161 yüz koruma (HDR Bloom elipsi 255'e doyuruyordu →
  halka çıktısı [0,1] kıskacı; elips 108=108), `mix` derleme anahtarından çıktı, bozuk halka maxActive'i doldurmaz, negatif kıskaç.
  Kural: operatör içe aktarma sınırına `three/addons/tsl/display/*.js` eklendi. Sürüm etiketi (`v0.10.0 · <git>`) başlıkta.
  Açık: bozuk fx için Inspector ipucu yok; bulanıklık için yeni siyah sınıfı (F10a2); film gren `env.time` değil; gerçek GPU fx ms ölçülmedi.
- **F11 (2026-12-08, onaylandı):** birim 2070 → 522 (85 dosya, 2,4 s); e2e Chromium ~300 → 45 (3,2 dk), Electron yalnız kendi dizini 12 (46 s); ~23 bin satır test silindi. İnceleme turu: yüz koruma katmanı kapatılamaz, bozuk kayıt yedeği, sinyal kesilince taban vakaları geri kondu. FPS 60, en kötü yüz oranı 0,152. Açık: e2e spec birleştirme ve ~30 kullanılmayan e2e helper.
- **F12b (2026-12-08, onaylandı):** birim 531 (87 dosya); e2e Chromium 45 (W1 eklendi, iki E40 birleşti; tam paket 3,3 dk), Electron 11 (koşulmadı, F12c sonunda). Önizleme: bölümler kapalı 1052 px, Sahne açık 802 px, sahne modu 1440 px (1440×900). Karartmada FPS 60. 1 düzeltme turu (Tab çıkışı, sahne modundan dönüş sırası, bekleyen kayıt, olmayan Vision bölümü, 1 px sızıntı). Açık: ilk Tab doğrudan sahne moduna girer; sol sütun elle genişletme kalıcı değil.
- **F12c (2026-12-08, onaylandı):** birim 537 (88 dosya); e2e Chromium 45 (P1 W1'e eklendi, net 0; tam paket 3,4 dk), Electron 12/12 (tam paket bir kez, 39 s; plandaki "11" yanlıştı). Karartmada FPS 60, Electron açılış hazır medyanı 349 ms. Kütüphane 292 px'te 2 sütun (kart min 116 px). 1 düzeltme turu (çekmece/palet dış tıklaması `dialog-dismiss.js`, sahne modunda palet, açık dialogda düzenleme kısayolları susar — `B` susmaz, ortak `addOperator`, ızgara ↑↓ geometrik, Ayarlar kart başlığı CSS'i). Açık: `thumb.webp` gerçek dosyayla paket yolu doğrulanmadı; Inspector yalnız Temel/Gelişmiş; birim 537 > ≈500 hedef.
- _F15c3 (2026-12-13):_ Palet çıktı eşleme (256×1 OKLab LUT, `fx.gate`). Birim 858/858, e2e Chromium 45/45 (6,9 dk), FPS 60, konsol 0. K14 gri girdiler LUT ile tam eşleşti (±3 içinde 0); boş sahne `c1 #102040` ile saf siyah; E161 elips çekirdeği eşleme açıkken koyulaşır. Renk değişimi `builds` sayacını değiştirmez; eşleme aç/kapa +1 derleme. Katman istisnası `PALET_SHARED` (ADR-0037 §6).
- _F16a (2026-12-13, v0.28.0):_ ADR-0039: her proje dosyalı (`Belgeler/Stüdyo Projeleri/`, e2e `STUDIO_DOCUMENTS_DIR` geçici), `projectNextName/Create/Rename` kanalları, pencere başına işlem zinciri (create/rename/autoWrite/save/reset/opened sıralı), `projectRecent` `current`, `projectLink` `{ lost }` (silinen dosya yeniden yaratılmaz), tembel boş proje, v0.27 yuva geçişi, ad değişince klasör içi dosya adı (`renameDelayMs` 700). Ölçüm: boş projede ilk düzenleme → dosya 2,9 s, ad → dosya adı 0,9 s. Birim 885/886 (perf-core K5 renk bütçesi paralel yükte düşüyor, tek başına 3/3), Electron 12/13 (E43 smoke: açık Playground.app tek örnek kilidi) + düzeltme sonrası files/ui/projector 5/5, Chromium 43/45 (E91 tam pakette kararsız, tek başına 2/2). 1 düzeltme turu (reset/opened zincire, link lost, lazy ad, rename retry, e2e documentsDir).
- _F16b (2026-12-13, v0.29.0):_ Giriş ekranı iki bölüm: sol Projeler (`orderRecent`, açık proje `current`/`aria-current` üstte, tıklayınca yalnız kapanır; tarayıcıda yolsuz sanal açık satır), sağ Yeni proje; `giris-devam` ve ⌘↵ kalktı, Esc kapatır. Üst çubukta çift tık/Enter/F2 ile ad düzenleme (`project-name-input`, IME korumalı, Canlı'da kapalı). K7: 1280×720 taşma yok, 900 px tek sütun, 480 px yatay taşma yok. Birim 888/889 (perf-core paralel yükte, tek başına 2/2), Chromium 43/45 (E36 spec sırası düzeltildi, boot.spec tek başına yeşil; E144 tek başına 1/1), Electron files/ui/projector 5/5 + düzeltme sonrası 3/3. İnceleme: IME, aria etiketi, aria-current düzeltildi.
- _F17 (2026-12-13, v0.30.0):_ ADR-0040: bağ menüsünde çip tıklaması anında `connection.add`, alanlar anında `setMap` (`bind:<oturum>:<alan>` birleştirme, yalnız değişen alan doğrulanır `readMapField`), kaynak değişimi ön doğrulama + `remove`/`add` tek `bind:<oturum>:src:<n>` adımı (saf `ui/bind/actions.js`), `map.gain` [0,25; 8] normalize→kazanç→yumuşatma, `canonicalConnection` koşullu (eski dosya bayt aynı), düğmeler Kapat + Bağı kaldır, seçili çip kehribar. Yumuşatma durumu kimlik+kaynak aynıysa korunur. Ölçüm: kazanç 0,5/1 çözülmüş oran medyanı 2,000 (n=67), kaynak değişiminde ≥30 karede bağsız kare 0, dar menü scrollWidth=clientWidth=274, E45 60,1 fps. Birim 924/925 (perf-core K5 paralel yükte, tek başına 2/2), Chromium tam 45/45 (6,7 dk), Electron koşmadı (dokunulmadı). 1 düzeltme turu (alan başına doğrulama, redo artığı, palet bağına geçiş, yumuşatma sıfırlanması, ölü dal).
- _F18a (2026-12-13, v0.31.0):_ ADR-0041: saf `core/lyrics` (LRC, `lineAt`, `wordSpans`), `electron/lib/lyrics.js` (pgrep → osascript, Spotify kapalıysa açılmaz; LRCLIB `net.fetch` `redirect:'error'`, `maxBytes` 256 KB, dakikalık 20 / saatlik 120 tavan, 429 `Retry-After`; `userData/lirik/<sha1>.json` önbellek TTL, `maxFiles` 500), 4 IPC kanalı, `NSAppleEventsUsageDescription`, `core/inputs/lyrics.js` (konum tahmini RTT/2, `resyncMs` 400, `blend`, `dropAfterPolls` 2), `lirik` sinyal operatörü (satir/kelime zarfı, ilerlemeler, caliyor), Ayarlar › Lirik kutusu (Ayarlar açıkken de tüketici). Gerçek Spotify 1.3.13'te AppleScript betiği denendi: ilk sürüm `st` adı yüzünden -2741 verdi, düzeltildi (174 ms, konum ms tamsayı). Birim 994/995 (perf-core paralel yükte, tek başına 2/2), Chromium tam 45/45 (6,9 dk; K13 sahte lirik: satır başına opaklık tepesi 4/4, maks 0,962, 60 fps), Electron ui/files/projector 5/5 + E42 kanal listesi güncellendi (lirik kanalları). 1 düzeltme turu (yanıt boyut sınırı, tek hatalı yoklamada sözün kaybolması, fetchKey yarışı, yönlendirme, dakikalık tavan, sihirli sayı, Ayarlar tüketici, tarayıcıda anında `unsupported`). Açık: devre dışı `lirik` düğümü yine tüketici (sinyal düğümüne `enabled` iletilmiyor).
- _F18b (2026-12-13, v0.32.0):_ `text` operatörü: `source` (Sabit / Lirik satırı / Şarkı / Sanatçı / Şarkı · Sanatçı), `reveal` kelime kelime (`setDrawRange(0, 6n)`, L1 notu `docs/libraries/notes/msdf-text-reveal.md`: boşluk quad üretmez, `width:0` hiçbir şey çizmez), düzenleme: `maxChars`, `maxWords` (kelime bölmez, son satır dengelenir), `wrapWidth` (atlas pikseline `quantPx` 8 adımla yuvarlanır, bağlı boyutta her karede kurulum yok), `lineHeight`, `letterSpacing`, `case` (yerel ayar otomatik: Türkçe harf varsa `tr`). Kelime sayımı token bazında (atlas dışı `♪` kaymaz). Geometri yalnız metin/yerleşim değişince kurulur. Ölçüm: satır içinde glif 4→27 artar, kutu sabit, satır değişiminde kurulum +1, 60 fps, `updateMs` 0,10 ms. Birim 1030/1030, Chromium tam 45/45 (7,1 dk), Electron koşmadı (dokunulmadı). 1 düzeltme turu (token sayımı, boyut bağında yeniden kurulum, İngilizce büyük harf, reveal kısa yolu, kaynak değişiminde eski satır). Eski metin projesi açılır; ilk kayıtta yeni anahtarlar varsayılanla eklenir (sürüm artmaz).
- _F21 (2026-12-21, v0.45.0):_ ADR-0047 Kabul. Vision render tikinden ayrıldı (rVFC'de gönderim, `maskResult` poz/elden önce, `onmessage`'da uygulama), maske worker'da 640×360 sabit + piksel başına uyarlamalı EMA (`emaAlpha` varsayılanı 0,6 → 0,4, K10), ana taraf `Mask.adopt`. Headless Chromium + sahte kamera, S1 neonGlitch p50/p95: glassToApply 37,7/39,7 → 12,7/14,0 ms, glassToMask 37,9/39,8 → 25,0/26,0 ms (K5 %40 hedefi %34 ile tam tutmadı), ana iş parçacığı maskApply 1,3 → 0,0 ms, kare atlama %7 → %2,7, visionHz 28,5, render 60 fps, maske boyutu hiç değişmedi. Model maskesi her iki yolda 1280×720 (kırpma↔tam kare boyut sıçraması tahmini çürüdü). Birim 1470/1470; e2e Chromium 43/45 tam paket (E161 bilinen; W1 seçici `.vp-layout-btn` F20b2 sonrası belirsizdi, `getByTitle('Panel düzeni')` ile düzeltildi, yeniden koşuda geçti). Ölçüm: `npm run olcum:vision`. Açık: gerçek kamera/projektörde gecikme, titreme ve hızlı baş hareketinde yüz elipsi (Emre), Windows/RTX 5070, `d0/d1` canlı ayarı.
