# 0004: Mevcut kodun taşınması

- **Durum:** Kabul
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0003, ROADMAP F2, F5, F8

## Bağlam

`app/` (~8.9K satır) çalışan bir projeksiyon platformu. Bazı parçalar sağlam ve test edilmiş (bkz.
`docs/archive/PLAN-v1.md` ölçümleri). Motor ve arayüz ise tek amaçlı tasarlandı. Kullanıcı sağlam parçaları ve
mevcut 5 efekti korumak istiyor.

## Karar

Sağlam modüller yeni yapıya taşınır, motor ve arayüz yeniden yazılır.

| Taşınır | Kaynak |
|---|---|
| Homografi (Hartley normalizasyonlu DLT) | `app/src/calib/homography.js` |
| Kalibrasyon (manuel + otomatik nokta, gecikme, ince ayar) | `app/src/calib/` |
| Kamera, segmentasyon (kişiye kırpma), maske deposu, yüz takibi | `app/src/input/` |
| Kenara uzaklık alanı, varlık yükleyici | `app/src/engine/distanceField.js`, `assets.js` |
| İki pencere (CanvasTarget), postfx | `app/src/engine/outputWindow.js`, `postfx.js` (uyarlanarak) |
| **5 efekt:** gommage, silhouetteGlow, neonGlitch, hologram, cyberScan + `_cyber` yardımcıları | `app/src/effects/` |

Yeniden yazılır: `engine.js`, `layers.js`, `scene.js`, `ui/`.

## Sonuçlar

- `app/` F5'e kadar çalışır halde kalır. F2'de onun için regresyon testleri yazılır (taşıma için referans).
- F5'te yeni iskelet kurulunca `app/` → `legacy/app/` taşınır ve salt okunur olur.
- Efektler F8'de yeni operatör sözleşmesine `/port-effect` skill'iyle taşınır. Davranış eşitliği F2 baseline'ıyla
  doğrulanır.
