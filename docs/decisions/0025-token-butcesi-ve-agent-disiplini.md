# 0025: Token bütçesi ve agent disiplini

- **Durum:** Kabul
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0010 (faz kapılı geliştirme), ADR-0013 (test altyapısı), ROADMAP F8b

## Bağlam

Kullanım bütçesi dar ve faz oturumları onu hızla tüketiyor. F6b ve F8a oturumlarının transcript ölçümü:

- Subagent'lar toplamın ~%84'ü (F8a: 19 agent 139M cache okuma, ana oturum 27M).
- Maliyet agent sayısından değil **agent uzunluğundan** geliyor: 130–175 tur koşan agent'ların bağlamı 200–300K'ya
  büyüyor ve her tur yeniden okunuyor. F8a'da 4 agent (2 studio-dev, e2e-verifier, reviewer) subagent harcamasının
  yarısı. 20–35 turluk agent'lar ihmal edilebilir.
- e2e-verifier fazda 27–29 kez Playwright koştu, ham çıktı bağlamda kaldı. test-engineer tek çağrıda 530K çıktı
  üretti (bağlam 422K).
- Ana oturum boşken 60K ile başlıyor (bu projede kullanılmayan eklenti skill listeleri, bağlayıcılar), 250K'ya uzuyor.

Önceki not "az ama büyük agent" ölçümle çelişiyor: büyük agent'ın maliyeti bağlam × tur olarak büyür.

## Seçenekler

### A. Mevcut düzen, yalnız model kısıtı (sonnet varsayılan)
- Artı: Değişiklik yok.
- Eksi: Asıl kalem (uzun agent, tekrar eden e2e, ham çıktı) olduğu gibi kalır.

### B. Kısa ve dar agent'lar, tur sınırı, sessiz test çıktısı, sert e2e bütçesi
- Artı: En büyük kalemleri doğrudan hedefler. Ölçülebilir (tur sayısı, bağlam).
- Eksi: Ana oturum daha çok agent başlatır, görev bölmeyi iyi yapmak gerekir. Tur sınırına takılan agent yarım iş
  bırakabilir.

### C. Test ve inceleme adımlarını tamamen kaldırmak
- Artı: En ucuzu.
- Eksi: Faz kapısının güvencesi (ADR-0010) ve yüz koruma doğrulaması zayıflar. Kabul edilemez.

## Karar

**B.** Kurallar:

1. **Tur sınırı:** Agent frontmatter'ında `maxTurns` (studio-dev / operator-author 60, e2e-verifier 50,
   test-engineer / architect 45, lib-scout 30). Agent sınıra yaklaşınca ya da iş büyüyünce durur, yapılanı ve kalanı
   raporlar; ana oturum kalanı yeni bir agent'a verir.
2. **Dar görev:** Bir agent = bir görev (plan maddesi). Dosya okurken tüm plan/ROADMAP değil, ilgili bölüm.
   CLAUDE.md subagent'a zaten yüklenir, yeniden okunmaz.
3. **Sessiz çıktı:** `npm run test:q` (Vitest dot + silent) ve `npm run test:e2e:q` (Playwright dot), çıktı
   `| tail` ile kısaltılır. Ham log bağlama dökülmez, gerekirse dosyaya yazılır.
4. **E2E bütçesi:** Fazda tam Chromium paketi bir kez + faz kapısında bir kez. Arada yalnız düşen spec. Electron
   projesi yalnız Electron'a (kabuk, IPC, izin, protokol, paket) dokunan fazda.
5. **test-engineer** ayrı tur yalnız test boşluğu varsa; kodlayıcı kendi modülünün testini yazar.
   **reviewer** yalnız diff'e bakar (`git diff --stat` → değişen dosyalar), build/test koşmaz.
6. **Faz boyu:** ~3 saati aşan faz alt kapılara bölünür (F6a/F6b emsali), aralarda ana oturum `/clear`.
   Ana oturum ~150K'da `/compact`.
7. **Açılış yükü:** Projede kullanılmayan eklentiler `.claude/settings.local.json` ile kapalı (unity, rust-analyzer,
   pyright). claude.ai bağlayıcılarını kullanıcı gerekirse `/mcp` ile kapatır.

## Sonuçlar

- Değişen dosyalar: `.claude/agents/*.md`, `.claude/skills/faz/SKILL.md`, `.claude/skills/test-studio/SKILL.md`,
  `studio/package.json` (yeni script'ler), `.claude/settings.local.json` (git dışı), CLAUDE.md, ROADMAP (F8b → F8b1/F8b2).
- Ölçüt: F8b1 sonunda aynı ölçüm tekrarlanır (agent başına tur ve bağlam tepe değeri, toplam cache okuma).
- Doğrulanacak: `maxTurns` sınırına takılan agent'ın raporsuz dönüp dönmediği. Dönüyorsa ana oturum SendMessage ile
  özet ister.
- Global `reviewer` agent'ı proje dışında (`~/.claude/agents/`); diff sınırı faz skill'indeki çağrı metniyle verilir.
