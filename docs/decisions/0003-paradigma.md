# 0003: Paradigma: tek graph, önce Sahne sonra Node görünümü

- **Durum:** Kabul
- **Tarih:** 2026-11-30
- **İlgili:** ROADMAP F5, F6, F7

## Bağlam

Kullanıcı boş sahneye serbestçe nesne ekleyip özellik ve hareket vermek istiyor. TouchDesigner'dan ilham alıyor ama
asıl önceliği esneklik, hızlı kullanım ve temiz arayüz. Seçimi Claude'a bıraktı.

## Seçenekler

### A. Yalnız node graph (TD gibi)
- Artı: En esnek.
- Eksi: Basit işler bile kablolama ister. Arayüz yükü en büyük.

### B. Yalnız katman/sahne (mevcut yapının genişletilmişi)
- Artı: Hızlı ve tanıdık.
- Eksi: Karmaşık sinyal zincirleri ve görüntü zincirleri için tavan düşük.

### C. Tek graph veri modeli + iki görünüm
- Artı: Günlük iş Sahne görünümünde hızlı, karmaşık iş Node görünümünde mümkün. Operatörler iki görünümde aynı.
- Eksi: Veri modeli baştan iyi tasarlanmalı.

## Karar

C. Proje, JSON olarak saklanan tek bir **graph**. İki görünüm:
1. **Sahne görünümü** (önce): Outliner + Viewport + Inspector. Nesne ekle, özellik ver, her parametreyi bir sinyale
   "bağla" (aralık, yumuşatma, eğri, ters çevirme).
2. **Node görünümü** (sonra): Aynı graph'ın kablolu hali, TD hissi.

Operatörleri Claude kodla yazar. Her operatör iki görünümde de kullanılır.

## Sonuçlar

- F5'te graph modeli, proje dosyası formatı ve operatör sözleşmesi için ayrı ADR'ler açılacak.
- Sahne görünümünün her işlemi graph üzerinde bir değişiklik olmalı (undo/redo ve Node görünümü buna dayanır).
