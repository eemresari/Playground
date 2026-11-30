# 0013: Test altyapısı: Vitest + Playwright, baseline'lar repoda JSON imzası

- **Durum:** Kabul (2026-12-01)
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0004, ADR-0006, ADR-0009, ADR-0010, ADR-0012, ROADMAP F2, F3, F8, `docs/phases/F2-plan.md`

## Bağlam

ADR-0010 her fazın otomatik testlerle kapanmasını, ADR-0004 F2'de mevcut `app/` için regresyon testleri yazılmasını
ve F8'deki efekt taşımasının bu baseline ile doğrulanmasını istiyor. ADR-0006 siyah zemin ve yüz koruma piksel
testlerini her fazda zorunlu kılıyor. Kısıtlar:
- Render WebGPU (three 0.181, ADR-0005); testin gerçekten WebGPU backend'inde koştuğu kanıtlanmalı (three,
  WebGPU başlatılamazsa sessizce WebGL backend'ine düşer).
- Otomatik testler macOS'ta koşar, Windows'ta kullanıcı dener (ADR-0009). Script'ler Node ile.
- F3'te aynı e2e testleri Electron'da koşacak.
- Görüntü çıktısı GPU/sürücüye göre birkaç birim değişebilir; parçacıklar zamana bağlı.

## Seçenekler

### A. Vitest + Playwright, baseline = sayısal imza (JSON)
Birim testleri Vitest; e2e Playwright (Chromium). Baseline, belirli bölgelerin ölçülmüş değerleri (ortalama RGB,
luma oranı, eşik üstü piksel sayısı, profil) ve toleransı olan küçük JSON dosyaları.
- Artı: Vitest Vite yapılandırmasını paylaşır (`import.meta.glob`, `?raw`). Playwright'ın Electron desteği F3 için
  yol açar. JSON imzaları küçük, diff'i okunur, toleransı açık; GPU farklarına dayanıklı.
- Eksi: İmza tasarımı emek ister; imzanın kapsamadığı görsel değişiklik yakalanmaz.

### B. Vitest + Playwright, baseline = tam kare ekran görüntüsü (`toHaveScreenshot`, PNG)
- Artı: Her görsel değişikliği yakalar, kurulumu kolay.
- Eksi: GPU/sürücü/platform farkında kırılgan (platform ekli dosyalar çoğalır), parçacıklarda kararsız, ikili dosyalar
  repoyu şişirir, "neden düştü" sorusuna sayı vermez.

### C. Puppeteer + node:test
- Artı: Daha az bağımlılık.
- Eksi: `node:test` Vite'a özel içe aktarmaları çözemez; Puppeteer'ın Electron desteği zayıf (F3).

## Karar

**A.** Ayrıntılar:
1. **Araçlar:** `vitest`, `@playwright/test`, `pngjs` devDependency olarak **tam sürümle** sabitlenir. Tarayıcı
   Playwright'ın kendi Chromium'u (sürüm Playwright sürümüne bağlı).
2. **Gerçek WebGPU şartı:** Her e2e koşusu `renderer.backend.isWebGPUBackend === true` doğrular. WebGL'e düşüş
   test hatasıdır. Headless'ta WebGPU alınamazsa sıra: headed Chromium (macOS geliştirme makinesi), sonra yazılımsal
   WebGPU. Seçilen yol bu ADR'nin "Doğrulananlar" bölümüne yazılır.
3. **Baseline'lar repoda:** `app/test/baselines/*.json`. Her dosyada üretildiği commit, tarih, platform, tarayıcı
   sürümü, GPU adapter bilgisi, URL, sahne, seed, değerler ve tolerans. PNG ekran görüntüleri yalnız `test-results/`
   altında (gitignore), repoya girmez.
4. **Güncelleme kuralı:** Normal koşu baseline yazmaz; eksik baseline test hatasıdır. Güncelleme yalnız
   `npm run test:e2e:update` ile, bilinçli davranış değişikliğinde, gerekçe faz raporunda ve kullanıcı onayıyla.
5. **Platform:** Toleranslar platformdan bağımsız tasarlanır. Windows'ta tutmazsa `app/test/baselines/<platform>/`
   açılır (yeni ADR gerekmez, faz raporunda belirtilir).
6. **Determinizm test tarafında:** Sahne `localStorage` ile, `Math.random` tohumlu PRNG ile (`addInitScript`)
   kurulur. Uygulamaya giren test kancası yalnız girdi üretir (ör. testmask'te sentetik yüz elipsi), hiçbir güvenlik
   kuralını (yüz koruma, siyah zemin) kapatamaz ve açılıp kapanması config'tedir.
7. **Test sayıları config'te:** eşik, tolerans, bölge, bekleme süreleri `app/test/e2e/e2e.config.js`'te.

## Sonuçlar

- F2: `npm test`, `npm run test:e2e`, `npm run test:e2e:update` komutları; `/test-studio` skill'i gerçek değerlerle
  güncellenir.
- F3: Playwright Electron sürücüsüyle aynı senaryolar (`test:e2e:electron`).
- F8: Taşınan efektler bu JSON imzalarına karşı doğrulanır; `app/` → `legacy/app/` taşınınca baseline'lar yeni
  operatör sahnesiyle aynı girdiden yeniden ölçülüp karşılaştırılır.
- Zorlaşan: İmzanın kapsamadığı görsel değişiklikler (ör. yaprak biçimi) otomatik yakalanmaz → kullanıcı kontrolü.

### Doğrulanacaklar (F2 T1/T4'te)
- Vitest ve Playwright'ın güncel kararlı sürümleri, Vite 7.3 ve Node 26 ile uyumu.
- macOS'ta headless Chromium'da WebGPU (Metal) adaptörü; Playwright'ın varsayılan headless kabuğunun GPU desteği.
- WebGPU canvas'ının headless ekran görüntüsünde görünmesi; görünmezse `readRenderTargetPixelsAsync` yedeği.
- Chrome'un `--use-file-for-fake-video-capture` ile Y4M (I420) dosyasını okuması.
- `--update-snapshots` bayrağının `testInfo.config.updateSnapshots` üzerinden JSON baseline'lara aktarılması.
- Playwright Electron sürücüsünün (F3) durumu.
