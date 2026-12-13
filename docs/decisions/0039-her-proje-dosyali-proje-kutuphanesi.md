# 0039: Her proje dosyalı (proje klasörü) + giriş ekranında Projeler önde

- **Durum:** Kabul (Emre seçti, 2026-12-13; proje klasörü Belgeler/Stüdyo Projeleri)
- **Tarih:** 2026-12-13
- **İlgili:** ADR-0036 (dosyaya otomatik yazma; bu ADR onu dosyasız projeye genişletir), ADR-0034 §6 (son projeler),
  ADR-0034 giriş ekranı düzeni ("Kaldığın yerden devam" düğmesi kalkar), ADR-0016 §3 (renderer'a yol gitmez)

## Bağlam

Emre'nin şikâyeti (2026-12-13, v0.27.0): "Önceki projeleri gösteren kısım yok. Sürekli kaydet istiyor, otomatik kayıt
yok gibi. Yeni proje açmaya çalışınca öncekini kaydet diyor. 'Kaldığın yerden devam' yerine önceki projeler ve yeni
proje açma yeri olmalı."

Kodda bulunan neden:

- ADR-0036'daki otomatik dosya yazımı yalnız **bir kez Kaydet ile dosyası olmuş** projede çalışır. Yeni proje dosyasızdır,
  tek güvencesi tek bir kurtarma yuvasıdır (`userData/projeler/otomatik-kayit.studyo`).
- Kirli takipçisi dosyasız projeyi kirli sayar. Bu yüzden Yeni/Aç/kapanışta "Kaydet?" sorulur.
- Son projeler listesi yalnız Kaydet/Aç ile yazılan dosyaları tutar. Dosyasız proje listeye hiç girmez, liste boş kalır.
- Kurtarma yuvası tek: yeni proje açılınca önceki dosyasız iş ya kaydedilir ya da kaybolur.

## Seçenekler

### A. Her proje açıldığı anda dosyalı (proje klasörü)
Yeni proje oluşturulunca ana süreç `Belgeler/Stüdyo Projeleri/<ad>.studyo` dosyasını hemen yaratır, bağı kurar, son
projelere ekler. ADR-0036 yazımı bundan sonra her projede çalışır.
- Artı: "Kaydet?" sorusu kalkar. Her proje listede görünür. Kullanıcı dosyaları Finder'da görür, yedekleyip taşıyabilir.
  Mevcut altyapı (bağ, otomatik yazma, son projeler) aynen kullanılır, yeni saklama biçimi yok.
- Eksi: Denemelik projeler de diske dosya olarak düşer (listeden/Finder'dan silinmesi gerekir).

### B. Gizli uygulama içi proje deposu (userData, çok yuvalı kurtarma)
- Artı: Belgeler klasörü kirlenmez.
- Eksi: Kullanıcı dosyaları göremez, yedekleyemez. İkinci bir saklama biçimi ve dosyaya dışa aktarma akışı gerekir.

### C. Yalnız soruyu kaldır, dosyasız işi tek yuvada tut
- Eksi: Önceki projeler yine listelenmez. Yeni proje açınca önceki dosyasız iş kaybolur. Şikâyet çözülmez.

## Karar

**A.**

1. **Yeni proje = yeni dosya (Electron).** Giriş ekranından ya da menüden yeni proje kurulunca ana süreç proje klasöründe
   (`Belgeler/Stüdyo Projeleri/`, `electron/config.js`) benzersiz adlı bir `.studyo` yaratır (ad: tür adı + sıra, ör.
   "Beden projesi 3"). Bağ kurulur, son projelere eklenir. Yol renderer'a gitmez.
2. **Kaydet sorusu yok.** Her projenin dosyası olduğundan Yeni/Aç/kapanış öncesi bekleyen yazım `flush` ile biter, onay
   diyaloğu çıkmaz. Diyalog yalnız dosyaya yazılamadığında (izin, disk dolu, dosya silinmiş) çıkar.
3. **Geçiş.** Açılışta kurtarma yuvasında dosyası olmayan iş varsa (v0.27 ve öncesi) proje klasörüne dosya olarak
   kurtarılır ve listeye eklenir. Hiçbir eski iş kaybolmaz.
4. **Ad değiştirme.** Proje adı değişince (üst çubuk) dosya adı da değişir (aynı klasörde yeniden adlandırma; çakışmada
   sıra eki). Farklı kaydet sürer: başka yere kopyalar ve bağı oraya taşır.
5. **Giriş ekranı.** "Kaldığın yerden devam" düğmesi kalkar. Ekran iki bölüm olur: **Projeler** (önceki projeler, açık
   olan en üstte "açık" etiketiyle; tıklayınca açılır) ve **Yeni proje** (mevcut tür seçimi + kutular + Başlat).
   Esc açık projeye döner. Emre'nin F15 kararıyla giriş ekranı için `/tasarim` turu yok, Grafit diliyle düzenlenir.
6. **Tarayıcı.** Dosya yolu yok. Davranış değişmez (kurtarma yuvası + indirme); yalnız giriş ekranı düzeni ortaktır.
7. **Sonra listesi:** listeden proje silme/yeniden adlandırma, proje klasörünü Ayarlar'dan seçme.

## Sonuçlar

- Etkilenen: `electron/lib/ipc.js` + `electron/config.js` (proje yaratma, yeniden adlandırma kanalı, geçiş),
  `platform/electron.js`, `main.js` (`newProject`, `confirmDiscard`, açılış geçişi), `ui/giris/*` + `giris.css`.
- Kolaylaşan: Kullanıcı kaydetmeyi düşünmez, her şey listede.
- Zorlaşan: Proje klasörü zamanla şişer (silme "Sonra"da). E2E'lerde proje klasörü geçici dizine yönlendirilmeli.
- Doğrulanacaklar: Yeni proje → dosya diskte ve listede; düzenleme → dosya güncel; Yeni/Aç'ta diyalog yok; v0.27
  kurtarma yuvası açılışta dosyaya dönüşüyor; ad değişince dosya adı değişiyor.
