# 0033: Efekt kaynakları ve lisans

- **Durum:** Kabul (Emre F11–F13 kararlarını Claude'a bıraktı, 2026-12-07; kayıt 2026-12-09)
- **Tarih:** 2026-12-09
- **İlgili:** ADR-0012 (açık kaynak öncelikli), ADR-0030 (fx türü), ADR-0031 (test bütçesi)

## Bağlam

F13'te ~40 efekt eklenecek. Kaynakların bir kısmı kopyalanabilir lisanslı (MIT, BSD), bir kısmı yalnız ilham olabilir
(Shadertoy CC BY-NC-SA, AGPL, LGPL, tescilli). Her efektte lisansı yeniden tartışmamak için tek kural gerekiyor.

## Karar

1. **Kod kopyalanıp uyarlanabilir:** MIT, BSD-2/3, zlib, Apache-2.0, Unlicense, CC0. Dosya başında kaynak bağlantısı ve
   lisans satırı, `studio/THIRD_PARTY.md`'de bir satır (Apache-2.0'da NOTICE metni).
2. **Yalnız ilham (kod ve görünüm kopyalanmaz):** Shadertoy (varsayılan CC BY-NC-SA), LYGIA (Prosperity), GPL/AGPL/LGPL
   kaynaklar (didder, audioMotion, projectM), tescilli uygulamalar (Wayglim). Algoritma yayımlanmış bilgiden kendi kodumuzla
   yazılır.
3. **ISF dosyaları** tek tek: başlıkta CREDIT/Shadertoy satırı varsa kesilir.
4. **Sayısal tablolar** (Bayer, kümelenmiş nokta matrisleri, renk dönüşüm katsayıları) matematiksel gerçektir, lisans
   gerektirmez; kaynak yine dosya başında anılır.
5. Kaynak ve sonuç `docs/libraries/CATALOG.md` "F13 efekt referansları" tablosuna yazılır.
6. Yeni fx için test dosyası açılmaz: parametrik sözleşme testi ve "tüm fx" e2e'si kapsar (ADR-0031). Uç parametre test
   nesnesini yutuyorsa `e2e.config.js` `fx.extremeOverride` kullanılır.

## Sonuçlar

- Artı: her efektte lisans kararı mekanik; paket dağıtımı (ADR-0014) temiz kalır.
- Eksi: popüler Shadertoy efektleri birebir alınamaz, yeniden yazılır.
