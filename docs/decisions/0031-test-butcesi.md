# 0031: Test bütçesi (test diyeti)

- **Durum:** Kabul (Emre plan onayıyla, 2026-12-07; özerk yetki, faz raporunda teyit)
- **Tarih:** 2026-12-07
- **İlgili:** ADR-0013 (test altyapısı), ADR-0025 (token bütçesi), ADR-0030 (fx siyah kanıtı)

## Bağlam

F10a1 sonunda 125 birim dosyasında 2070 vaka, 35 spec'te ~330 e2e testi var. Electron projesi `test/e2e` altındaki
tüm spec'leri de koştuğu için `test:e2e:all` aynı ~300 testi iki kez çalıştırıyor (~5 dk). Her faz kendi
`structure-fNN` dosyasını, her operatör türü kendi `operators-*` dosyasını açtı; aynı kurallar faz faz tekrar ediyor.
Uygulama tek kişilik bir stüdyo. Test sayısı onu korumak için gerekenin çok üstünde ve her yeni özellikte test kodu
yazmak token bütçesinin büyük kalemi.

## Karar

1. **Bütçe:** birim ≈ 500 vaka (çalışma anı sayısı), e2e Chromium ≤ 45 test, Electron ≤ 12 test (yalnız
   `test/e2e/electron/`). Bütçe aşılırsa yeni test eklemeden önce eskisi birleştirilir.
2. **Dokunulmaz (korunur):** yüz koruma, saf siyah zemin, karartma (kapanışta dahil), graph modeli ve kalıcılık,
   sinyal bağlama, operatör sözleşmesi, fx siyah-girdi kanıtı, paket içeriği, Electron sertleştirme.
3. **Tek dosya, tablo:** yapı kuralları tek `structure.test.js`'te (faz kimliği yok). Operatör sözleşmesi tek
   parametrik testte, manifestlerden okunur; elle tutulan id listesi yok.
4. **Yeni operatör kuralı:** yeni operatör/fx kendi test dosyasını açmaz. Parametrik sözleşme testi ve tek "tüm fx"
   e2e'si kapsar. Özgün davranış (algoritma, saf modül) varsa en fazla birkaç vaka.
5. **Test edilmez:** test yardımcıları, CSS değerleri, metin içerikleri, aynı şeyi ikinci katmanda kanıtlayan
   vakalar (birim + e2e ikilisinde birim kalır, e2e yalnız gerçekten tarayıcı gerektiriyorsa).
6. **Electron projesi** yalnız `test/e2e/electron/**` koşar.

## Sonuçlar

- Artı: e2e süresi ~5 dk → ~1,5 dk hedef; agent'lar test yazmaya çok daha az token harcar.
- Eksi: Kenar durumlarda regresyon daha geç yakalanır. Güvenlik testleri bu yüzden dokunulmaz listede.
