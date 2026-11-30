# 0001: Karar logu süreci

- **Durum:** Kabul
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0010

## Bağlam

Proje tek efektli bir prototipten çok alanlı bir stüdyoya dönüşüyor. Kararlar konuşmalarda dağılıp kayboluyor.
Eski `PLAN.md` hem plan hem not defteri hem mimari belgesiydi; zamanla "§11 itibarıyla geçersiz" gibi yamalar birikti.
Kullanıcı, uygulamanın kararlar üzerinden güncellenerek gelişmesini istiyor.

## Seçenekler

### A. Tek büyük plan dosyası (eski yöntem)
- Artı: Tek yer.
- Eksi: Geçersiz bölümler birikir, hangi kararın neden alındığı kaybolur.

### B. ADR (numaralı karar kayıtları) + türetilmiş belgeler
- Artı: Her kararın bağlamı ve alternatifleri kalır. Değişen kararlar izlenebilir.
- Eksi: Biraz daha yazı.

## Karar

B. `docs/decisions/` altında numaralı ADR'ler. `ARCHITECTURE.md` yalnız kabul edilmiş ADR'lerden türetilir,
`ROADMAP.md` fazları ADR'lere atıf yapar. Süreç kuralları `docs/decisions/README.md`'de, araç `/adr` skill'i.

## Sonuçlar

- Eski `PLAN.md` → `docs/archive/PLAN-v1.md` (değiştirilmeden). Ölçümler ve teknik notlar oradan okunabilir.
- Mimariyi etkileyen her iş önce ADR ister.
