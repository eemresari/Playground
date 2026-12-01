# 0026: Çekirdek önce kapsam disiplini

- **Durum:** Kabul
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0010 (faz kapılı geliştirme), ADR-0025 (token bütçesi), ROADMAP "Öncelik sırası", F8b2, F9

## Bağlam

Kalan fazlar (F8b2, F9) sahnede gerekli işlerle "olsa iyi olur" işleri karışık taşıyor: kurulum sihirbazının 6 adımı,
Inspector grup başlıkları, ses kaynağını hatırlama gibi. Bütçe dar (ADR-0025) ve hedef önce ana uygulamanın sahnede
güvenle çalışması. Kullanıcı genel yapıda olması gerekenlerin önceliklendirilmesini, gerisinin sonraya bırakılmasını istedi.

## Seçenekler

### A. Mevcut P0–P3 tablosuyla devam
- Artı: ek iş yok.
- Eksi: öncelik faz düzeyinde; faz içindeki ikincil maddeler (ör. sihirbazın ses/gecikme adımları) çekirdekle birlikte yapılır.

### B. Madde düzeyinde çekirdek/sonra ayrımı, tek ölçütle
- Artı: her madde aynı soruyla süzülür; fazlar küçülür, sahneye daha erken varılır.
- Eksi: ertelenen maddeler için sonra ayrı faz gerekir; ayrım ara ara gözden geçirilmeli.

## Karar

**B.** Ölçüt: **"Bu olmadan canlı gösteri baştan sona güvenle yapılamaz mı?"** Evetse çekirdek, değilse sonra.
Çekirdek akış: aç → kamera → efekt → projektör → hizala → gerekirse karart → kaydet → Windows'ta çalıştır.

- **Çekirdek:** F8b1 (bitti) · kurulum sihirbazının Kamera, Projektör, Kalibrasyon adımları + Tetikle/Sıfırla (F8b2) ·
  karartma, kapanışta kaydedilmemiş değişiklik onayı, Windows + RTX 5070 paket testi (F9) · E96 kalibrasyon testinin
  düzeltilmesi (hizalamayla ilgili, F8a'dan kalan).
- **Sonra:** Vision düzeni B/C/D · sihirbazın Ses girişi, İnce ayar, Gecikme adımları ve kurulum içe/dışa aktarma · ses
  kaynağını hatırlama · yanıtsız kamera izninde zaman aşımı · kalibrasyon warp'lı önizleme · F8b1 küçük inceleme
  bulguları · Inspector grup başlıkları · P2–P3'teki her şey.

## Sonuçlar

- ROADMAP'e "Çekirdek / Sonra" listeleri yazılır; F8b2 ve F9 yalnız çekirdek maddelerle kesilir.
- `architect` her faz planını yalnız çekirdek listeden çıkarır; çekirdek dışı bir maddeyi plana almak kullanıcı onayı ister.
- Yeni istek geldiğinde aynı ölçütle sınıflanır ve listeye yazılır.
- Çekirdek bitince "Sonra" listesi yeniden önceliklendirilir (kullanıcı kararı).
- Doğrulanacak: E96 düzeltmesinin yalnız test eşiği mi yoksa kalibrasyon çözücüsü mi olduğu F8b2 planında belirlenir.
