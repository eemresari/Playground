# 0024: Vision worker'da çalışır

- **Durum:** Kabul (2026-12-01, kullanıcı onayladı)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0021 §1'in yerini alır (ADR-0021'in geri kalanı geçerli), ADR-0019, ADR-0022, ROADMAP F8,
  `studio/lab/vision/OLCUM.md` (F8a T1 ölçümü)

## Bağlam

ADR-0021 §1 vision'ı (selfie segmentasyon + pose-lite + el) ana iş parçacığında çalıştırmayı seçmiş, render FPS oranı
(vision açık / kapalı) < 0,85 çıkarsa karma yola (C: seg ana iş parçacığında, poz/el worker'da) geçmeyi öngörmüştü.
F8a T1 ölçümü (Apple Silicon, GPU delegate; seg her kare, poz/el 2 karede bir):

| Ortam | Hat | Render FPS oranı | Düzgünlük | Kare maliyeti p50/p95 |
|---|---|---|---|---|
| Chromium 60 Hz | ana | 1,00 | 0,69 | 18,2 / 20,9 ms |
| Chromium 60 Hz | worker | 1,00 | 1,00 | (worker içi) 21,6 / 30,5 ms |
| Electron 120 Hz | ana | **0,61** | 0,50 | 18,3 / 20,5 ms |
| Electron 120 Hz | worker | 1,00 | 1,00 | (worker içi) 18,9 / 20,9 ms |

Segmentasyon süresinin neredeyse tamamı `getAsFloat32Array()` içinde (7–10 ms, GPU sonucunu senkron beklemek; maske
boyutundan bağımsız). Bu yüzden C de çözmez: seg ana iş parçacığında kalır.

## Seçenekler

### A. Ana iş parçacığı (ADR-0021 §1)
- Artı: Basit, eski kod yolu.
- Eksi: Ölçütü geçmiyor (120 Hz'de 0,61); projektörde kare atlama.

### B. Üç görev de tek module worker'da
- Artı: Render etkilenmiyor (oran 1,00); `studio://` + üretim CSP + GPU delegate worker'da doğrulandı (ihlal 0).
- Eksi: +1 kamera karesi gecikme (~33 ms); kare `ImageBitmap` aktarımı ve maske geri aktarımı (0,3–0,4 ms);
  worker meşgulken gelen kare atlanır (Chromium'da %26, Electron'da 0); hata ayıklama zorlaşır.

## Karar

**B.** Vision tek module worker'da: kamera karesi `createImageBitmap(video)` ile aktarılır (transfer), worker seg + poz + el
çalıştırır (zamanlayıcı ve `everyN` sayıları config'te), sonuç (maske `Float32Array` transfer, landmark dizileri, kare
kimliği ve zaman damgası) ana iş parçacığına döner. Worker meşgulken yeni kare **atlanır** (kuyruk yok, en yeni kare
kazanır). Ana iş parçacığı tarafı ADR-0021 §2–4'teki arayüzü aynen sunar (`vision.update/frame/face/hands/pose/maskSink`,
`stats`); maske/uzaklık alanı, 1€ filtre ve yüz kaynağı ana iş parçacığında kalır. Bilinen tuzak: tasks-vision yükleyiciyi
`import()` ile aldığı için aynı worker'da ikinci görev `ModuleFactory not set.` verir; her görev için `wasmLoaderPath`'e
benzersiz sorgu (`?k=n`) eklenir. Worker kurulamazsa ya da GPU delegate başarısızsa CPU delegate denenir, o da olmazsa
`status 'error'` + tek uyarı; ana iş parçacığına geri düşülmez (bütçeyi bozar).

## Sonuçlar

- T4 (`src/core/inputs/vision*.js` + worker dosyası) bu çerçevede yazılır; diğer görevler etkilenmez.
- Yüz koruma (ADR-0022) worker gecikmesini bayatlık kuralıyla karşılar: `staleMs` kare kimliğine bakar.
- Doğrulanacaklar: Windows + RTX 5070'te worker GPU delegate; gerçek uçtan uca gecikme (kullanıcı kontrolü);
  Chromium'da atlanan kare oranının maskenin akıcılığına etkisi.
