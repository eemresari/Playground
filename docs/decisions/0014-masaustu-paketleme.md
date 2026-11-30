# 0014: Masaüstü paketleme: çift tıkla açılan uygulama

- **Durum:** Kabul (2026-12-01, kullanıcı onayı; araç teyidi F3 T0 karşılaştırmasıyla)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0002, ADR-0006, ADR-0009, ADR-0012, ADR-0013, ROADMAP F3, `docs/phases/F3-plan.md` (T8)

## Bağlam

Kullanıcı stüdyonun "normal bir masaüstü uygulaması" gibi açılmasını bekliyor: tarayıcı yok, pencere, çift tıkla
açılış, projektör ikinci ekranda. F3 (ADR-0002'nin kanıt fazı) Electron kabuğunu `npm run studio` tek komutuyla
açar; bu, Node ve `npm install` gerektirir, çift tıkla açılmaz. Çift tıkla açılış bir **paketleme aracı** ister. Bu
bir araç kararıdır (CLAUDE.md: araç kararları ADR ile).

Kısıtlar:
- macOS ve Windows birinci sınıf (ADR-0009). Script'ler Node ile, platforma özel kabuk komutu yok.
- Çevrimdışı (ADR-0006): MediaPipe wasm, modeller (`public/models`, ~60 MB), fontlar paketin içinde olmalı.
- İmzasız uygulama: macOS Gatekeeper ("tanımlanamayan geliştirici") ve Windows SmartScreen uyarı verir. Kod imzalama
  sertifikası yok.
- Playwright'ın Electron sürücüsü `EnableNodeCliInspectArguments` fuse'u kapalı olan Electron'u başlatamaz
  (Playwright 1.65 `types.d.ts`, "Known issues"). e2e testleri paketlenmiş uygulamaya değil, paketlenmemiş Electron'a
  karşı koşar; paket ayrıca duman testiyle denenir.
- macOS'ta paketli uygulama kamera için `NSCameraUsageDescription` ister.
- Çapraz paketleme (macOS'ta Windows paketi) belirsiz; her platform kendi makinesinde paketlenirse sorun yok.

## Seçenekler

### A. Paketleme yok (yalnız `npm run studio`)
- Artı: Ek araç yok, F3 kapsamı küçük.
- Eksi: Çift tıkla açılış yok, Node + npm kurulumu şart. Kullanıcının görünür beklentisini karşılamaz.

### B. electron-builder
- Artı: Tek bildirimsel yapılandırma (`package.json` `build` alanı ya da ayrı dosya), proje yapısını değiştirmez;
  paketlenmemiş klasör (`dir`), taşınabilir exe, NSIS, DMG, zip hedefleri; `asarUnpack`, `extraResources`,
  `extendInfo` (macOS Info.plist) desteği. Yaygın.
- Eksi: Büyük bağımlılık ağacı; imza/notarizasyon ayrıca yapılandırılır.

### C. Electron Forge
- Artı: Electron ekibinin resmi aracı; `@electron/packager` + "maker"lar (zip, squirrel, dmg); Vite eklentisi var.
- Eksi: Kendi proje düzenini ve `forge.config` dosyasını bekler; Vite eklentisi mevcut Vite yapılandırmasıyla birlikte
  yeniden düzenleme isteyebilir (doğrulanacak). F5 klasör yapısından önce düzen dayatmak istemiyoruz.

### D. Yalnız `@electron/packager`
- Artı: En küçük araç: Electron + uygulama klasörü → çalıştırılabilir klasör.
- Eksi: Yükleyici, imza, otomatik güncelleme yok; ileride B ya da C'ye geçiş gerekir.

## Karar (öneri)

**B. electron-builder**, ilk adımda yalnız **paketlenmemiş klasör** hedefiyle (Windows: `Projeksiyon Stüdyosu.exe`
içeren klasör; macOS: `.app`, zip'lenmiş). Her platform kendi makinesinde `npm run paketle` ile paketlenir (çapraz
paketleme yok). Yükleyici (NSIS/DMG), kod imzalama ve otomatik güncelleme ayrı ADR'yle sonraki fazlara kalır.
Gerekçe: mevcut `app/` yapısına ve F5'in klasör kararına dokunmadan çift tıkla açılışı en kısa yoldan verir; tek
yapılandırma dosyası iki platformu kapsar. Kesin seçim `lib-scout` yaygınlık/bakım karşılaştırmasından ve T8
denemesinden sonra (B ile C arasında) kullanıcı onayıyla.

## Sonuçlar

- Kolaylaşan: Kullanıcı Windows'ta klasördeki exe'ye çift tıklayarak açar; Node gerekmez.
- Zorlaşan: Paket boyutu büyük (Electron + Chromium + modeller); imzasız uygulama uyarıları kullanıcıya anlatılır.
- Etkilenen: `app/package.json` (`paketle` script'i, devDependency), `app/electron/` (paketli modda `dist/` ve modellerin
  yolu), `app/THIRD_PARTY.md` (Electron/Chromium lisans dosyaları pakette).
- F3 kabulü bu ADR'ye **bağlı değil**: F3'ün "tek komut" kabulü `npm run studio` ile karşılanır. T8 yalnız bu ADR Kabul
  olursa F3'te yapılır, yoksa sonraki faza kalır.

### Doğrulanacaklar
- electron-builder ve Electron Forge'un güncel kararlı sürümü, lisansı, seçilen Electron sürümüyle uyumu
  (npm'de 2026-12-01'de görülen: electron-builder 26.18.0 MIT, @electron-forge/cli 8.0.1 MIT; `lib-scout` teyit eder).
- `asar` içinden MediaPipe `.wasm` ve `.tflite/.task` dosyalarının özel protokolle servis edilmesi; gerekirse
  `asarUnpack`.
- macOS paketli uygulamada kamera izni (`NSCameraUsageDescription`) ve ilk açılış uyarısı.
- Paketli uygulamanın `npm run studio` ile aynı davranışı verdiği (duman testi: açılış, WebGPU, projektör penceresi).
