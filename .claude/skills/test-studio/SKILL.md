---
name: test-studio
description: Stüdyo projesinin test tarifi - birim (Vitest) ve e2e (Playwright, headless Chromium/Electron, WebGPU, sahte kamera/ses) komutları, her fazda koşan zorunlu kontroller (siyah zemin, yüz koruma, konsol), piksel yardımcıları ve baseline kuralları. test-engineer ve e2e-verifier bunu kullanır; testleri çalıştırmak ya da yeni test yazmak gerektiğinde kullan.
---

# /test-studio

> **Durum:** Test altyapısı F2'de kurulacak. F2 bitince bu dosyadaki komutlar ve yollar gerçek değerlerle
> güncellenir. Şu an "(F2)" işaretli her şey **plandır, henüz yok**.

## Komutlar
| Ne | Komut | Durum |
|---|---|---|
| Build | `cd app && npm run build` | var |
| Birim testleri | `npm test` (Vitest) | (F2) |
| E2E | `npm run test:e2e` (Playwright) | (F2) |
| E2E Electron | `npm run test:e2e:electron` | (F3) |

## Zorunlu kontroller (her faz, her e2e koşusu)
1. **Konsol:** `console.error` ve yakalanmamış hata yok.
2. **Siyah zemin:** Projektör çıktısında efekt dışı bölge piksel düzeyinde `(0,0,0)`.
3. **Yüz koruma:** Test yüzünün elipsindeki parlaklık, aynı efektin yüz dışındaki parlaklığının eşik oranının altında.
4. **Regresyon:** Baseline varsa piksel imzaları tolerans içinde.

## Headless Chromium (doğrulanacak, F2)
- WebGPU: headless'ta WebGPU'nun açılması için gereken bayraklar macOS'ta denenecek. Eski projede headless Edge +
  sahte kamera ile doğrulama yapılmıştı (`docs/archive/PLAN-v1.md` §11 notları).
- Sahte kamera: `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`,
  `--use-file-for-fake-video-capture=<dosya.y4m|mjpeg>`. Test videoları `app/test/fixtures/` (F2).
- Sentetik maske: `?testmask=1` (mevcut app'te var). Model seçimi: `?model=selfie|poseLite|poseFull`.

## Piksel okuma
- Mevcut app'te render hedefi okunurken satır 0 = üst (PLAN-v1 Faz 3 notu). Yeni yardımcıda bunu testle sabitle.
- Toleranslar: renk ±2/255 (HalfFloat → 8 bit), konum ±1 px. Farklı tolerans gerekiyorsa test içinde gerekçeyle yaz.

## Baseline kuralları
- Baseline'lar `app/test/baselines/` (F2) altında, hangi commit'te ve hangi girdiyle üretildiği yazılı.
- Güncelleme yalnız bilinçli davranış değişikliğinde, gerekçe ve kullanıcı onayıyla.

## Kullanıcı kontrolüne kalanlar
Gerçek webcam + kişi, gerçek projektör hizası, Windows/RTX 5070 performansı, ikinci ekran seçimi, görsel beğeni.
Faz raporunda bunlar için tek komutluk deneme talimatı ver.
