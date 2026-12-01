---
name: faz
description: Stüdyo projesinde bir ROADMAP fazını baştan sona yürütür - plan (architect), kod (studio-dev / operator-author / designer), test (test-engineer + e2e-verifier + reviewer), en fazla 3 tur otomatik düzeltme, faz raporu ve kullanıcı onayı için DUR. Kullanıcı "sıradaki faz", "F4'e geç", "/faz" dediğinde ya da onaylanmış bir fazdan sonra devam edileceğinde kullan.
---

# /faz: faz döngüsü (ADR-0010)

Argüman: faz numarası (ör. `F3`). Verilmezse `docs/ROADMAP.md`'deki ilk işaretlenmemiş faz.

Ana oturum **yöneticidir**: delege eder, sonuçları birleştirir, doğrular. Agent'lardan ≤20 satır özet ister.

## 0. Hazırlık
- `git status` temiz mi? Değilse kullanıcıya sor.
- Dal: `faz/NN-kisa-ad` (ör. `faz/03-electron-kanit`). Main'den aç. Varsa ona geç.
- Önceki faz onaylandı mı? (ROADMAP checkbox'ları.) Onaylanmadıysa **başlama**, kullanıcıya sor.

## 1. Plan
- `architect` agent'ını çağır: hedef faz, görev listesi, kabul kriterleri, test planı.
  Plan, kütüphane adaylarını (ADR-0012) ve UI görevleri için seçilen tasarım referansını (ADR-0011) içermeli.
- Tasarımı seçilmemiş bir ekran varsa önce `/tasarim` (kullanıcı seçer).
- Bloklu görev (kabul edilmemiş ADR) varsa: ADR taslağını ve soruyu kullanıcıya götür, **dur**.
- Planı kısaca kullanıcıya göster (bir paragraf + görev listesi) ve devam et. Plan onayı ayrıca istenmez,
  faz kapısı sondadır. İstisna: plan, ROADMAP'teki faz tanımından belirgin şekilde sapıyorsa önce sor.

## 2. Kod
- Görevleri agent'lara dağıt: motor/UI/girdi → `studio-dev`, görsel operatör/efekt → `operator-author`,
  düzen/CSS → `designer`. Bağımsız görevleri **tek mesajda paralel** çağır, bağımlıları sıralı.
- Kodlayıcılar **sonnet** ile çağrılır; çok dosyalı olmak tek başına opus sebebi değil. `model: "opus"` yalnız:
  iki proje arası sözleşme değişikliği, paketleme hata ayıklaması, lisans/kripto, ya da aynı görevde sonnet iki
  düzeltme turunda başaramadıysa.
- Kodlayıcıya "e2e koşma" de: yalnız build ve değişen modülün birim testleri (`npx vitest run <dosya>`). E2E,
  test adımında `e2e-verifier`'ın işi.
- Küçük işi (tek dosya, ~50 satırdan az) kendin yap.

## 3. Test
- Paralel: `test-engineer` (birim), `e2e-verifier` (build + e2e + piksel + ölçüm), `reviewer` (diff incelemesi:
  `git diff main...HEAD`, ADR ve değişmez kurallara uyum).

## 4. Otomatik düzeltme (en fazla 3 tur)
- Düşen test ya da ciddi inceleme bulgusu → ilgili kodlayıcı agent'a: test adı, hata satırı, kök neden.
- Düzeltmeyi, mümkünse aynı kodlayıcı agent'a `SendMessage` ile ver (bağlamı hazır, dosyaları yeniden okumaz).
- Sonra yalnız düşen spec dosyalarını (`npx playwright test <dosya> --project=chromium`) ve ilgili birim testlerini
  yeniden çalıştır. Tam paket ve Electron projesi yalnız son turda, bir kez.
- 3 turdan sonra hâlâ kırmızıysa **dur** ve kullanıcıya raporla: düşen testin adı, hata satırı, denenenler.
- Test geçmeden "düzelttim" deme.

## 5. Faz raporu ve DUR
Testler yeşil olunca aşağıdaki raporu ver ve **dur**. Sonraki faza geçme, commit/merge yapma.

```
## F<N> raporu: <ad>
**Yapılanlar:** 3-6 madde
**Testler:** birim X/Y geçti · e2e X/Y geçti · inceleme: <özet>
**Kütüphaneler:** denenen / eklenen / ret (varsa)
**Ölçümler:** FPS, ms, ...
**Otomatik düzeltilenler:** <tur sayısı, ne düzeldi>
**Senin kontrol etmen gerekenler:** gerçek kamera / projektör / Windows / görsel beğeni, nasıl deneneceği (komut)
**Açık kalanlar / riskler:**
**Sonraki faz:** F<N+1>, tek cümle
```

## 6. Onaydan sonra
- `docs/ROADMAP.md`: checkbox'ları işaretle, ölçümleri "Notlar ve ölçümler"e tarihle yaz.
- Kabul edilen ADR'lerin durumunu güncelle (`/adr`).
- Commit (faz dalında, açıklayıcı mesaj), sonra main'e birleştir (`git merge --no-ff`). Push yalnız kullanıcı isterse.
- Kullanıcı "devam" dediyse sıradaki faz için bu skill'i baştan çalıştır.
