---
name: add-library
description: Stüdyoya açık kaynak bir kütüphane ekler - lib-scout ile sürüm/lisans/WebGPU-Electron uyumu doğrulaması, CATALOG.md kaydı, gerekirse ADR, sürüm sabitleme, varlıkların çevrimdışı paketlenmesi ve THIRD_PARTY kaydı. "Şu kütüphaneyi ekleyelim", "GitHub'da şunu bulduk kullanalım" isteklerinde kullan.
---

# /add-library

## 1. Doğrula
- `docs/libraries/CATALOG.md`'de var mı? `ret` ise gerekçeyi kullanıcıya göster.
- Yoksa ya da `aday` ise `lib-scout` agent'ını çağır: sürüm, lisans, tarayıcı/Electron, WebGL/WebGPU, three 0.181
  çakışması, çevrimdışı gereksinimler, bakım, alternatifler.

## 1b. Uygulama içinde dene (ADR-0012)
- `lab/<kutuphane>/` altında küçük bir deneme sayfası (ürün koduna girmez). `studio-dev` ya da `operator-author` yazar.
- `e2e-verifier` duman testi: çevrimdışı yükleniyor mu, konsol hatası yok, three 0.181 tek sürüm, WebGPU hattına giriyor
  mu (ya da HTML Kaynak yolu), kare maliyeti (ms). Sonuç CATALOG satırına yazılır.
- Deneme geçmezse durum `ret` + gerekçe.

## 2. Karar
- Mimariyi etkiliyorsa (yeni çalışma zamanı, native eklenti, render hattına giren WebGL kütüphanesi, büyük bağımlılık)
  → `/adr` ile `Önerildi` ADR, kullanıcı onayı.
- Küçük yardımcı kütüphane (ör. bir matematik paketi) → ADR gerekmez, CATALOG kaydı yeter. Yine de kullanıcıya bildir.
- Onaylanınca CATALOG durumu `seçildi`.

## 3. Ekle
- Sürümü **sabitle** (tam sürüm ya da dar aralık). three'nin kendi sürümünü getiren paketlere dikkat: `npm ls three`
  tek 0.181.x göstermeli.
- **Çevrimdışı:** wasm/model/font/shader dosyaları `public/` altına bir script ile kopyalansın (örnek:
  `studio/scripts/`; eski uygulamada `legacy/app/scripts/copy-wasm.mjs`, `fetch-models.mjs`). Çalışma anında CDN yok.
- Lisans ve kaynak: `THIRD_PARTY.md` (app ya da yeni yapıdaki karşılığı).
- CATALOG durumu `kullanılıyor`, sürüm ve kullanım yeri yazılır.
- Kütüphane hazır efekt/shader/preset içeriyorsa (ISF, butterchurn presetleri, lygia vb.) bunlar uygulamanın efekt
  kütüphanesine operatör olarak eklenir: `/new-operator`. Hangilerinin ekleneceğini kullanıcıyla seç.

## 4. Doğrula
- `npm run build` geçiyor, `npm ls three` tek sürüm.
- İnternet kapalıyken (ya da e2e'de ağ engelli) özellik çalışıyor.
- macOS'ta denendi. Windows'a özgü risk varsa (native eklenti) faz raporunda kullanıcı kontrolüne yaz.
