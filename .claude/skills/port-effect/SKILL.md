---
name: port-effect
description: Eski prototipteki bir efekti (legacy/app/src/effects/ altındaki gommage, silhouetteGlow, neonGlitch, hologram, cyberScan) yeni stüdyo operatör sözleşmesine davranışı bozmadan taşır ve F2 baseline'ıyla regresyon karşılaştırması yapar. F8'de ya da tek bir eski efekt taşınacağında kullan.
---

# /port-effect

Ön koşul: F5'te operatör sözleşmesi ADR'si **Kabul** ve F2 baseline testleri mevcut. Değilse dur ve bildir.

## Kaynaklar
- Efekt: `legacy/app/src/effects/<id>/` (F5 öncesi `app/src/effects/<id>/`). Ortak yardımcılar: `_cyber/`.
- Davranış notları ve doğrulama yöntemleri: `docs/archive/PLAN-v1.md` (Faz 2–5, §11 notları).
  Örn. gommage için `verifyNoise()` CPU/GPU dN eşleşmesi (eski max hata 9.8e-5), kenar spawn ölçümleri.
- Platform bağımlılıkları: efektin kullandığı `ctx` alanlarını listele (`maskUV`, `distTex`, `snapToEdge`, `faceU`...).
  Yeni sözleşmede her birinin karşılığını bul. Karşılığı yoksa: platforma eklenmesi `studio-dev` görevi.

## Adımlar
1. **Envanter:** Efektin dosyaları, config değerleri, panel şeması, `ctx` bağımlılıkları, tetikle/sıfırla davranışı.
2. **Eşleme tablosu:** eski alan → yeni alan. Rapora koy.
3. **Taşı:** `operator-author` agent'ına delege et. Kural: **davranış aynı kalır.** Config değerleri birebir taşınır
   (programla karşılaştır). Görsel iyileştirme bu skill'in işi değil; ayrı görev aç.
4. **Regresyon:** `e2e-verifier` aynı girdiyle (sahte kamera / `testmask`) eski ve yeni çıktıyı karşılaştırır:
   - F2'deki piksel imzaları (aynı noktada aynı renk, tolerans test-studio'da)
   - Efekte özgü sayısal doğrulama (gommage: `verifyNoise` max hata ≤ 1e-4)
   - Siyah zemin, yüz koruma
5. Fark çıkarsa: bilinçli mi (sözleşme farkı) yoksa hata mı? Bilinçliyse gerekçeyle rapora yaz, baseline'ı ancak
   kullanıcı onayıyla güncelle.

## Rapor
Eşleme tablosu (kısaltılmış) · regresyon sonucu (sayılar) · bilinçli farklar · kullanıcı kontrolü (gerçek kamerada görünüm).
