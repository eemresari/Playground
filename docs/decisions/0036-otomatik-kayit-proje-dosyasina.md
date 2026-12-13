# 0036: Otomatik kayıt proje dosyasına + dosya bağı

- **Durum:** Kabul (Emre seçti, 2026-12-13)
- **Tarih:** 2026-12-13
- **İlgili:** ADR-0017 §5'in son cümlesinin yerini alır; ADR-0016 §3 (renderer'a yol gitmez), ADR-0034 §6 (son projeler), ROADMAP F15a

## Bağlam

Emre'nin şikâyeti: "Kaydetsem de tekrar kaydetmemi istiyor, farklı yerlere kaydetmemi istiyor, otomatik kayıt yok."
Kodda bulunan neden:

- Açılışta `autosave.restore()` son çalışmayı kurtarma yuvasından (`userData/projeler/otomatik-kayit.studyo`) yükler,
  ama hangi dosyaya ait olduğu bilinmez. Electron'da mevcut dosya yolu yalnız bellekte tutulur (`lastPath`,
  webContents başına). Yeniden açılışta bu yol boştur, bu yüzden ⌘S yeniden "Kaydet" diyaloğu açar.
- Kirli takipçisinin temeli `store.emptyState()`. Geri yüklenen her proje, diskteki dosyayla aynı olsa bile kirli
  sayılır, kapanışta "kaydet?" sorulur.
- ADR-0017 §5 bilerek "otomatik kayıt kullanıcının dosyasının üstüne yazmaz" der. Kullanıcı için bu, otomatik kaydın
  hiç olmaması demek.

## Seçenekler

### A. Yalnız kurtarma + dosya bağı
- Artı: Kullanıcının dosyasına kendiliğinden hiçbir şey yazılmaz, ADR-0017 §5 aynen kalır.
- Eksi: Kaydetmek hâlâ elle yapılır. Emre'nin "otomatik kayıt yok" şikâyeti çözülmez.

### B. Dosyası olan projede dosyanın üstüne otomatik yazma + dosya bağı
- Artı: Bir kez kaydedilen proje hep güncel kalır, "kaydet?" sorusu neredeyse hiç çıkmaz. Kurtarma yuvası,
  dosyası olmayan iş için sürer.
- Eksi: Deneme amaçlı bir değişiklik de dosyaya yazılır (geri alma oturum içinde var, oturumlar arası yok). Diske
  daha sık yazılır.

## Karar

**B.** Emre seçti.

1. **Dosya bağı kalıcı.** Ana süreç kurtarma yuvasıyla birlikte, ait olduğu dosya yolunu `userData` içinde saklar
   (renderer'a yol gitmez, ADR-0016 §3). Açılışta yol hâlâ varsa bağ geri kurulur, ⌘S diyalogsuz oraya yazar. Yol
   yoksa (silinmiş ya da taşınmış) bağ düşer, proje dosyasız sayılır.
2. **Doğru temel.** Bağ geri kurulunca kirli takipçisinin temeli diskteki dosyanın parmak izidir. Yuva dosyayla
   aynıysa proje temizdir. Farklıysa (son değişiklik dosyaya yazılamadan kapanmışsa) proje kirlidir ve ilk otomatik
   yazımda temizlenir.
3. **Dosyaya otomatik yazma.** Dosyası olan projede son değişiklikten `config.autosave.fileDelayMs` sonra kanonik
   metin dosyaya atomik yazılır, ardından `markClean`. Ayar `playground.autosave.toFile` (varsayılan açık) Ayarlar'dan
   kapatılabilir. Kapalıysa A gibi davranır (yalnız bağ + kurtarma).
4. **Kurtarma yuvası sürer.** Her değişiklikte `delayMs` ile yazılır, kapanışta `flush` yapılır. Dosyası olmayan
   projenin tek güvencesidir.
5. **Canlı modda dosyaya yazma ertelenir.** Gösteri sırasında diske kullanıcı dosyası yazılmaz, kurtarma yuvası sürer.
   Canlı'dan çıkınca bekleyen yazım yapılır.
6. **Yalnız Electron.** Tarayıcı platformunda dosya yolu yoktur (indirme), davranış değişmez.

## Sonuçlar

- Etkilenen: `core/project/autosave.js`, `core/project/dirty.js` (temel), `main.js` (save/restore akışı),
  `platform/electron.js`, `electron/lib/ipc.js` + `electron/config.js` (bağ dosyası, otomatik yazma kanalı),
  Ayarlar penceresi (bir anahtar).
- Kolaylaşan: Kaydedilmiş proje hep güncel. "Kaydedilmemiş değişiklik" onayı yalnız gerçekten dosyasız ya da yazılamamış
  işte çıkar.
- Zorlaşan: "Kaydetmeden çık, dosya eski haliyle kalsın" artık varsayılan değil. Bunun yolu Farklı kaydet ya da ayarı
  kapatmak.
- Doğrulanacaklar: Otomatik yazmanın arka arkaya düzenlemede (sürükleme, kaydırıcı) dosyayı sık yazmaması
  (`fileDelayMs` debounce); dosya dışarıdan silinince yazımın sessizce yeni dosya yaratmaması (hata → bağ düşer,
  bildirim).
