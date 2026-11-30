# Yol haritası

Faz döngüsü: ADR-0010 ve `/faz` skill'i. Her faz kendi dalında (`faz/NN-kisa-ad`) yürür. Testler yeşil olunca durulur,
kullanıcı onayıyla checkbox işaretlenir, ölçümler "Notlar" altına yazılır.

**Her fazda geçerli (ADR-0012):** Bir şeyi sıfırdan yazmadan önce yaygın, bakımlı bir açık kaynak kütüphane ya da repo
var mı bakılır. Uygun olan uygulama içinde denenir, geçerse kütüphane kataloğuna ve (efekt/operatör içeriyorsa)
uygulamanın efekt kütüphanesine eklenir. `architect` her faz planında "kütüphane adayları" bölümü yazar.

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

- [ ] Vitest: homography, params, maskStore gibi saf modüller
- [ ] Playwright: headless Chromium'da WebGPU (macOS/Metal, doğrulanacak), sahte kamera
      (`--use-fake-device-for-media-stream`, `--use-file-for-fake-video-capture`), `?testmask=1`
- [ ] Baseline: konsol hatasız açılış, projektör çıktısı saf siyah zemin, gommage ve Silüet Işığı piksel imzaları,
      yüz elipsinde ışık kısık. F8 regresyonunun referansı.
- **Kabul:** `npm test` ve `npm run test:e2e` yeşil.

## F3: Çalışma ortamı kanıtı → ADR-0002 kararı

- [ ] Electron kabuğu mevcut app'i açar: WebGPU, kamera, MediaPipe, ikinci ekranda projektör penceresi
- [ ] Yerel WebSocket sunucusu + telefonda "merhaba" kumanda sayfası (QR)
- [ ] HTML Kaynak denemesi: WebGL efekti → WebGPU texture, kare başı kopyalama maliyeti ölçülür
- [ ] Bir Shadertoy shader'ı shader operatörüne çevrilir
- [ ] Aynı e2e testleri Electron'da da koşar
- **Kabul:** Ölçümler raporda, kullanıcı Windows'ta tek komutla dener, ADR-0002 Kabul.

## F4: Kütüphane keşfi + uygulama içi deneme · ADR-0012

- [ ] `lib-scout`: her alanda **en yaygın** (GitHub yıldızı, npm haftalık indirme, bakım) ve projeye uygun
      kütüphane/repoları bulur: ses analizi, visualizer, görüntü işleme, görsel efekt/shader, fizik, animasyon,
      arayüz (panel, node editörü), kayıt, OSC/NDI/Syphon/Spout. Paralel, alan başına bir çağrı.
- [ ] Kullanıcıyla aday listesi gözden geçirilir, denenecekler seçilir.
- [ ] Her seçilen aday **uygulama içinde denenir** (`lab/` altında küçük deneme sayfası + e2e duman testi):
      çevrimdışı yükleniyor mu, three 0.181 ile çakışıyor mu, WebGPU hattına giriyor mu (ya da HTML Kaynak), kare maliyeti.
- [ ] Geçenler: CATALOG'a `seçildi`, mimariyi etkileyenler ADR'ye. Hazır efekt/shader/preset içerenler
      (ör. ISF arşivi, butterchurn presetleri, lygia) uygulamanın **efekt kütüphanesine** eklenecekler listesine.
- **Kabul:** Her denenen aday için sürüm, lisans, uyum, ölçüm ve sonuç (seçildi/ret) kayıtlı. Duman testleri yeşil.

## F5: Yeni iskelet + graph veri modeli

- [ ] ADR'ler: klasör yapısı, graph modeli, proje dosyası formatı, operatör sözleşmesi
- [ ] Çekirdek / ui / platform adaptörü / electron. Undo/redo, otomatik kayıt. Projektör penceresi, saf siyah çıktı.
- [ ] `app/` → `legacy/app/` (salt okunur)
- **Kabul:** Graph birim testleri, kaydet→aç eşitliği, boş sahne çıktısı saf siyah.

## F6: Sahne görünümü (MVP)

- [ ] Yerleştirilebilir paneller, Outliner, Viewport, Inspector
- [ ] Temel nesneler: çizgi, şekil, metin, görsel, video, 3D model
- **Kabul:** e2e: nesne ekle → çıktıda piksel olarak görünür, Inspector değişikliği çıktıyı değiştirir, undo geri alır.

## F7: Sinyaller ve bağlama (MVP)

- [ ] Ses analizi (mikrofon + dosya), el/poz (MediaPipe), LFO
- [ ] Parametreyi bağlama: aralık, yumuşatma, eğri, ters çevirme
- **Kabul:** Sentetik ses (2 Hz bas darbesi) → bağlı parametre aynı ritimde değişir. Sahte kamera videosunda el → el sinyali var.

## F8: Beden efektleri + kalibrasyon taşıma (MVP)

- [ ] Segmentasyon, maske, kenar alanı, yüz koruma platform katmanında
- [ ] 5 efekt operatör olarak (gommage, silhouetteGlow, neonGlitch, hologram, cyberScan)
- [ ] Kalibrasyon arayüzü, Vision paneli (maske katmanları)
- **Kabul:** F2 baseline regresyonu, yüz koruma testi, CPU/GPU noise eşleşmesi. Kullanıcı: gerçek kamera + projektör.

## Sonraki fazlar (sıra MVP sonrası birlikte belirlenecek)

İçe aktarma (ISF / Shadertoy / GLSL / HTML Kaynak) · telefon kumandası · kayıt · Program/Preview + cue ·
yüzey mapping · Node görünümü · TD köprüsü / `.toe` · ses üretimi · blackout.

---

## Notlar ve ölçümler

Eski prototipin ölçümleri: `docs/archive/PLAN-v1.md` §10 ve faz notları.

- _F1 (2026-11-30):_ Kod yok, ölçüm yok. 7/7 ekran için seçilen tasarım `docs/design/README.md` ve ADR-0011'de.
  Açık sorular (V kısayolu, Ayarlar ekranı, tarayıcı kısayolu, telefonda sensör sekmesi) README'de.
