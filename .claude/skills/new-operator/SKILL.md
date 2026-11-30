---
name: new-operator
description: Stüdyoya yeni bir operatör (nesne, davranış, sinyal, görüntü işlemi, beden efekti, parçacık/simülasyon, shader) ekler - iskelet, config, panel şeması, sinyale bağlanabilir parametreler ve güvenlik kontrol listesiyle. "Yeni efekt/nesne/operatör yaz", "şu shader'ı stüdyoya ekle" isteklerinde kullan.
---

# /new-operator

> **Durum:** Operatör sözleşmesi F5'te bir ADR ile kesinleşecek. O zamana kadar mevcut efekt sözleşmesi geçerli:
> `app/src/effects/README.md`, `app/src/effects/types.js`, iskelet `app/src/effects/_template/`.
> F5 sonrası bu dosya yeni sözleşmeye göre güncellenir (`/adr` etki kontrolü).

## Adımlar
1. **Tanım:** Operatör ne yapar, girdileri (maske, ses, el, başka operatör), çıktısı (ışık, nesne, sinyal, doku).
   Kullanıcının tarifini tek paragrafla yeniden yaz. Belirsizse sor.
2. **Kaynak:** Dışarıdan kod/shader kullanılıyorsa (Shadertoy, ISF, GitHub) lisansı ve kaynağı not et.
   WebGL kodu ise: TSL'e port mu, HTML Kaynak yolu mu (ADR-0002)?
3. **İskelet:** `_template/`'i `effects/<id>/` olarak kopyala, `id` = klasör adı (sonradan değiştirme, sahne kaydının anahtarı).
4. **Config:** Tüm sayılar `effects/<id>/config.js`'te. `defaults()` her çağrıda yeni kopya döner.
5. **Panel:** 5–8 anlaşılır **Temel** ayar, gerisi **Gelişmiş**. Etiketler Türkçe.
   Sinyale bağlanması anlamlı parametreleri (yoğunluk, hız, renk, boyut) `range` olarak sun.
6. **Kod:** `operator-author` agent'ına delege et (küçükse kendin yaz).
7. **Thumbnail:** `thumb.svg` (200×96 viewBox).

## Güvenlik kontrol listesi (hepsi ✓ olmadan bitmez)
- [ ] Yüz koruma: kendi nesnelerinin opaklığı yüz elipsiyle kısılıyor, spawn yüzden uzak (`ctx.faceU`, `ctx.faceContains`)
- [ ] Opaklık: tüm materyaller `ctx.layerOpacity` ile çarpılıyor
- [ ] Siyah zemin: zemine ışık yok, `clearColor`'a dokunulmuyor
- [ ] Sayılar config'te
- [ ] Varlıklar `public/` altında, CDN yok
- [ ] Instanced nesnede ≤8 vertex buffer
- [ ] Dış kaynak varsa THIRD_PARTY.md + CATALOG.md

## Doğrulama
- Build geçiyor.
- `e2e-verifier`: operatör eklenince konsol hatası yok, çıktıda görünür, siyah zemin ve yüz koruma testleri geçiyor.
- Kullanıcıya: nasıl deneneceği (hangi tuş/ayar) ve görsel beğeni kontrolü.
