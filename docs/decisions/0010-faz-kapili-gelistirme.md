# 0010: Faz kapılı geliştirme

- **Durum:** Kabul
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0001, `.claude/skills/faz/SKILL.md`

## Bağlam

Kullanıcı işin fazlara bölünmesini, her fazdan sonra testlerin Claude tarafından yapılmasını, sorunların otomatik
çözülmesini ve faz geçişlerinde kendi onayını istiyor.

## Karar

Her faz `faz/NN-kisa-ad` dalında, şu döngüyle yürür (`/faz` skill'i):

1. **Plan:** `architect` görevleri, kabul kriterlerini ve test planını ROADMAP'e yazar, gerekirse ADR açar.
   Kabul edilmemiş bir ADR'ye dayanan iş varsa durulur, kullanıcıya sorulur.
2. **Kod:** `studio-dev`, `operator-author`, `designer`. Bağımsız işler paralel.
3. **Test:** `test-engineer` + `e2e-verifier` (paralel), `reviewer` diff incelemesi.
4. **Otomatik düzeltme:** Hata → ilgili kodlayıcı → yeniden test. **En fazla 3 tur.** Sonra durulur ve
   düşen testin adı ve hata satırıyla raporlanır.
5. **Faz raporu + DUR:** Yapılanlar, test sonuçları, ölçümler, otomatik düzeltilenler, kullanıcının kontrol etmesi
   gerekenler (gerçek kamera, projektör, Windows, görsel beğeni), sonraki faz özeti.
6. **Onay sonrası:** ROADMAP checkbox + ölçümler, faz dalı commit'lenir ve main'e birleştirilir, sonraki faza geçilir.

## Sonuçlar

- Kullanıcı onayı olmadan bir sonraki faza geçilmez, main'e birleştirilmez.
- "Testler geçti" demek için test çıktısı rapora sayılarla girer. Düşen test varken "düzelttim" denmez.
