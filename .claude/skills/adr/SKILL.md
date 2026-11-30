---
name: adr
description: Stüdyo projesinin karar loguna (docs/decisions/) yeni ADR ekler ya da mevcut ADR'nin durumunu değiştirir (Önerildi → Kabul / Reddedildi / Yerini aldı). Mimari, araç, kütüphane ya da çalışma biçimi kararı verildiğinde veya kullanıcı bir öneriyi onayladığında kullan.
---

# /adr: karar kaydı

Süreç kuralları: `docs/decisions/README.md`. Şablon: `docs/decisions/0000-sablon.md`.

## Yeni ADR
1. Sıradaki numarayı bul: `ls docs/decisions/ | grep -E '^[0-9]{4}-' | sort | tail -1` → +1.
2. Dosya: `docs/decisions/NNNN-kisa-baslik.md` (küçük harf, Türkçe karakter yok, tire).
3. Şablonu doldur. Zorunlu: Durum, Tarih (bugün, YYYY-AA-GG), Bağlam, en az 2 seçenek (artı/eksi), Karar, Sonuçlar.
   Doğrulanmamış varsayımları "Doğrulanacaklar" ya da Sonuçlar altında açıkça yaz.
4. Durum: Claude yazıyorsa **`Önerildi`**. Kullanıcı konuşmada açıkça onayladıysa `Kabul`.
5. `docs/decisions/README.md` indeks tablosuna satır ekle (numara sırasıyla).

## Durum değişikliği
- `Önerildi` → `Kabul` / `Reddedildi`: yalnız kullanıcı onayıyla. Durum satırını ve indeks tablosunu güncelle.
- Kabul edilmiş kararı değiştirmek: **yeni ADR aç**. Yeni ADR'de "İlgili: yerini aldığı ADR-XXXX". Eskisinin durumunu
  `Yerini aldı: NNNN` yap. Eski ADR'nin geri kalanına dokunma.

## Etki kontrolü (her seferinde)
- `docs/ARCHITECTURE.md`: Kabul edilen karar mimariyi ya da değişmez kurallar tablosunu etkiliyor mu? Güncelle.
- `docs/ROADMAP.md`: Bir fazın kapsamını, sırasını ya da bloklu görevlerini değiştiriyor mu? Güncelle.
- `CLAUDE.md`: Değişmez kural ya da komut değişti mi? Güncelle.

## Rapor
Tek satır: `ADR-NNNN <başlık> → <durum>` + etkilenen belgeler.
