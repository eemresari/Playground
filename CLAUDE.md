# CLAUDE.md

Emre'nin TouchDesigner ruhunda **yaratıcı teknoloji stüdyosu**: projeksiyon, kamera, ses ve hareketle çalışan görsel
işler (beden projeksiyonu, ses reaktif visualizer, el/beden etkileşimli simülasyon, projection mapping). Boş sahneye
nesne ekle, özellik ver, parametreleri sinyallere bağla, projektöre yansıt, kaydet. Ayrıntı: `docs/VISION.md`.

Yeni uygulama `studio/` (F5: graph modeli, render + yüz koruma, operatör sözleşmesi, Electron kabuğu). Eski prototip
`legacy/app/` (gommage + 4 efekt) salt okunurdur, F8 taşımasının ve regresyon baseline'larının kaynağıdır (ADR-0016).

## Önce oku
1. `docs/decisions/README.md`: karar logu indeksi. Bir işe dokunmadan önce ilgili ADR'leri oku.
2. `docs/ARCHITECTURE.md`: güncel ve hedef mimari, değişmez kurallar tablosu.
3. `docs/ROADMAP.md`: fazlar. Sıradaki işaretlenmemiş fazdan devam et.
4. Gerekirse: `studio/src/operators/README.md` (operatör sözleşmesi, ADR-0018), `legacy/app/src/effects/README.md` (eski efekt sözleşmesi), `reference/EFFECT_REFERENCE.md` (gommage görünümü;
   görsellere yalnız gerekirse bak), `docs/archive/PLAN-v1.md` (eski plan, ölçümler, teknik notlar).

## Çalışma biçimi
- **Önce karar, sonra kod.** Mimari, araç, kütüphane ya da çalışma biçimi kararı `/adr` ile kaydedilir. Dayandığı ADR
  `Kabul` olmadan mimariyi etkileyen kod yazılmaz. ADR'yi kullanıcı kabul eder.
- **Faz kapısı (ADR-0010).** Fazlar `/faz` skill'iyle yürür: plan → kod → test → en fazla 3 tur otomatik düzeltme →
  faz raporu → **DUR**, kullanıcı onayı. Onaysız sonraki faza geçme, main'e birleştirme.
- Ana oturum yöneticidir: planlar, delege eder, doğrular. Küçük işi (tek dosya, ~50 satırdan az) kendin yap.
- **Token disiplini (ADR-0025).** Bir agent = bir görev, kısa koşar (`maxTurns`). Test çıktısı sessiz (`test:q`,
  `test:e2e:q`, `| tail`). Electron e2e yalnız Electron'a dokunan fazda. Büyük faz alt kapılara bölünür, arada `/clear`.
- **Çekirdek önce (ADR-0026).** Ölçüt: "Bu olmadan canlı gösteri baştan sona güvenle yapılamaz mı?" Yalnız ROADMAP'teki
  "Çekirdek" listesi yapılır; "Sonra" listesi çekirdek bitince yeniden önceliklendirilir. Yeni istek bu ölçütle sınıflanır.
- **Tasarımı kullanıcı seçer (ADR-0011).** UI, `/tasarim` ile Claude Design'da üretilen varyasyonlardan kullanıcının
  seçtiği tasarıma göre yazılır (`docs/design/README.md`). Seçilmiş tasarımı olmayan ekran kodlanmaz.
- **Açık kaynak öncelikli (ADR-0012).** Sıfırdan yazmadan önce yaygın bir kütüphane/repo ara (`lib-scout`), `lab/`
  altında uygulama içinde dene, geçerse `/add-library` ile kataloğa ve gerekirse efekt kütüphanesine ekle.

## Değişmez kurallar
- three.js **0.181.x**, yükseltme yok (ADR-0005). Emin olmadığın API'yi `node_modules` içindeki `.d.ts`'den doğrula.
- **Yüz koruma** (göz güvenliği) platformdadır, hiçbir operatör kapatamaz. Çıktı zemini **saf siyah** `0x000000` (ADR-0006).
- Sayılar config'te: platform → `studio/src/config.js`, operatör → `studio/src/operators/<id>/config.js`.
- `legacy/` salt okunur (`.claude/settings.json`). Oradan kod içe aktarılmaz, kopyalanıp uyarlanır (ADR-0016).
- Çevrimdışı: varlıklar yerelde, çalışma anında CDN yok (ADR-0006).
- macOS ve Windows ikisi de çalışmalı. Script'ler Node ile, platforma özel kabuk komutu yok (ADR-0009).
- `WebGPU-clair-obscur-gommage-codrops/` salt okunur (`.claude/settings.json` ile korunuyor).
- Test düştüyse "düzelttim" deme: düşen testin adı ve hata satırını göster.

## Agent'lar (`.claude/agents/`)
| Rol | Agent | Ne zaman |
|---|---|---|
| Düşünen | `architect` (sonnet) | Faz planı, kabul kriterleri, test planı, ADR taslağı |
| Düşünen | `reviewer` (global) | Faz sonu diff incelemesi |
| Kodlayan | `studio-dev` | Motor, graph, UI mantığı, girdi, Electron. Bu projede global `coder` yerine |
| Kodlayan | `operator-author` | Operatör, efekt, shader, parçacık, simülasyon, efekt taşıma |
| Kodlayan | `designer` (global) | Arayüz düzeni, CSS |
| Test | `test-engineer` | Birim/entegrasyon testleri (Vitest) |
| Test | `e2e-verifier` | Build, headless Chromium/Electron, piksel kontrolleri, FPS, regresyon |
| Araştırma | `lib-scout` | Açık kaynak kütüphane doğrulaması, CATALOG.md |

## Skill'ler (`.claude/skills/`)
`/faz` faz döngüsü · `/adr` karar kaydı · `/tasarim` Claude Design varyasyonları · `/new-operator` yeni operatör · `/port-effect` eski efekt taşıma ·
`/add-library` kütüphane ekleme · `/test-studio` test tarifi.

## Komutlar (`cd studio`)
- `npm install` (postinstall Electron ikilisini indirir)
- `npm run studio`: masaüstü uygulaması (Electron, `dist/` eskiyse derler) · `npm run studio:dev`: Electron + Vite dev
- `npm run paketle`: çift tıkla açılan klasör (`release/`; ADR-0014) · `npm run dev`: tarayıcıda Vite · `npm run build`
- `npm test`: birim (Vitest) · `npm run test:q` / `test:e2e:q`: sessiz çıktı (agent'lar) · `npm run test:e2e`: e2e Chromium · `npm run test:e2e:electron`: e2e Electron ·
  `npm run test:e2e:all`: ikisi (Electron pencereleri ekranda açılır)
- İlk kurulumda bir kez: `npx playwright install chromium`
- Eski uygulama ve kütüphane denemeleri: `cd legacy/app` → aynı komutlar + `npm run fetch-models`, `npm run lab`,
  `npm run test:lab`, `npm run fetch-lab-fixtures`. F2 baseline'ları orada (`npm run test:e2e:update` yalnız onayla).

## Ortam
macOS (geliştirme) ve Windows + NVIDIA RTX 5070 (sahne). Electron 45 (Chromium 156) içinde WebGPU; tarayıcı geliştirme ve test için.

Kullanıcıyla Türkçe konuş, kısa ve net.
