# 0006: Güvenlik ve çıktı kuralları

- **Durum:** Kabul (eski projeden devralındı, genişletildi)
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0003

## Bağlam

Projektör insan yüzüne ışık düşürür. Projektörde siyah = ışık yok demektir. Kurulumda internet olmayabilir.

## Karar

1. **Yüz koruma (göz güvenliği) platformdadır.** Yüz elipsindeki ışık platform tarafından kısılır. Hiçbir operatör
   ya da efekt kapatamaz. Sahne kaydı yüz korumayı kapalı olarak saklamaz (açılışta her zaman açık).
2. **Çıktı zemini saf siyah** (`0x000000`). Operatörler zemine ışık eklemez, `clearColor`'a dokunmaz.
3. **Blackout:** Tek tuşla tüm projektör çıktısını karartan acil düğme (performans fazında).
4. **Çevrimdışı:** Tüm varlıklar (model, wasm, font, doku) yerelde. Çalışma anında CDN yok.
5. **Sayılar config'te:** Platform sayıları platform config'inde, operatör sayıları kendi config dosyasında.
6. Nesne materyalleri katman/sahne opaklığıyla ve yüz koruma elipsiyle çarpılır.

## Sonuçlar

- `e2e-verifier` her fazda siyah zemin ve yüz koruma piksel testlerini koşar.
- Operatör sözleşmesi (F5) bu kuralları zorunlu alanlar olarak taşır.
