# 0022: Yüz koruma kaynağı ve kamera kaybında güvenlik davranışı

- **Durum:** Kabul (2026-12-01, kullanıcı önerilen seçenekleri onayladı)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0006 (madde 1, 6), ADR-0018 (§4, "doğrulanacaklar"), ADR-0021, ADR-0023, ROADMAP F8,
  `studio/src/core/render/safety.js` (F5 `current()` arayüzü), `legacy/app/src/input/faceTracker.js`

## Bağlam

F5'te güvenlik bileşimi (`createSafetyComposite`) yüz elipsini bir **kaynaktan** okur (`current()` → `{cx, cy, rx, ry}` | null,
projektör uzayı) ve yalnız sentetik test girdisi vardı. F8'de gerçek kaynak kameradır. Eski uygulamada yüz elipsi poz-lite yüz
noktalarından (burun, gözler, kulaklar, ağız) çıkıyor, maske uzayında yumuşatılıyor, kaybolunca 500 ms tutulup `fadeStep` ile
sönüyor, sonra kısma 0 oluyordu ("yüz bulunmadığında kısma 0", ADR-0018 §4). Boşluklar:

1. **Poz yüzü bulamazsa** (kişi dönük, uzak, kısmen kadraj dışı) ama **gövde maskesi varsa** yüzdeki ışık hiç kısılmıyor.
2. **Kamera kareleri durursa** (aygıt koptu, USB, sürücü) gövde maskesi ve yüz elipsi son değerde donar; kişi hareket ederse
   ışık yüze düşer ve platform bunu bilmez.
3. **Kalibrasyon yokken** maske→projektör eşlemesi birim matristir; elips doğru yere düşmez (ADR-0023).
4. Eski efektlerin kendi yüz kısması (parçacık opaklığı `faceU` ile) platform kısmasıyla üst üste binerse yüz/gövde oranı
   değişir (ADR-0018 doğrulanacak).
5. Projektöre ışık veren **tüm** operatörler (şekil, görsel, video, model dahil) yüz bilinmiyorsa korumasızdır; bu bilinen,
   ADR-0006'dan gelen sınırdır (kamera yoksa tespit edilebilecek yüz yoktur).

Değişmeyenler (ADR-0006): koruma platformdadır, kapatma/atlama yolu yoktur, `dimMin` alt sınırı, zemin saf siyah.

## Seçenekler

### A. Eski davranışın aynısı (eşitlik)
Yüz elipsi poz-lite'tan; kaybolunca 500 ms tut, sön, kısma 0. Kamera kaybı için ek önlem yok.
- Artı: En küçük iş; F2 baseline'ıyla birebir.
- Eksi: Boşluk 1 ve 2 açık kalır: güvenlik katmanı, bildiği tek durumda çalışan bir katman olur.

### B. A + iki ek güvenlik kuralı (platformda, kapatılamaz)
1. **Yedek elips:** gövde maskesi var ve yüz `holdMs` sonra hâlâ yok → elips, gövde sınır kutusunun üst bölgesinden türetilir
   (merkez: kutu üstünden `faceFallback.topFrac`, yarıçap: kutu genişliğinin `faceFallback.widthFrac`'i; sayılar config).
   Gerçek yüz tekrar bulunca yumuşak geçiş.
2. **Bayat vision:** `staleMs` (config) boyunca yeni kamera karesi/maske yoksa gövde quad'ının ışığı sıfıra iner (beden
   efektleri kararır; son yüz elipsi tutulur, sönmez) ve tek `notify('warn')`. Kare akışı dönünce yeniden açılır.
- Artı: Eski kodun boşluğunu kapatır; "kişi var ama yüz yok" ve "kamera koptu" ana risk senaryolarında davranış tanımlı;
  kuralların hepsi saf fonksiyon, birim testlenir.
- Eksi: Yedek elips gerçek yüze oturmayabilir (aşırı kısma ya da fazla geniş alan: görsel etki, güvenlik değil);
  eski baseline'dan sapma olabilir (yalnız "yüz yok + gövde var" senaryosunda); biraz daha kod ve config.

### C. B + kamera kaybında/vision hatasında tüm çıktıyı karart (blackout)
- Artı: En muhafazakâr.
- Eksi: Performans sırasında kamera takılması tüm gösteriyi öldürür; blackout ADR-0006 madde 3'te ayrı düğme olarak
  tasarlandı (performans fazı), otomatik tetikleme kullanıcıya sorulmalı.

**Öneri: B.** C'nin otomatik blackout'u performans fazındaki blackout düğmesiyle birlikte ayrı karar olarak ele alınır.

## Karar

1. **Kaynak:** `core/render/faceSource.js` (`createVisionFaceSource`): vision sağlayıcısının (ADR-0021) poz-lite yüz noktalarından
   (`FACE_IDX` 0–10) üretilen **kamera uzayı** elipsini, kalibrasyonun etkin homografisiyle (ADR-0023) **projektör uzayına**
   çevirir (merkez + iki eksen noktası, eski `#updateFace` ile aynı yöntem) ve `safety.setFaceSource` arayüzüyle verir. Kaynak
   kamera çalıştığı sürece **operatörlerden bağımsız** koşar (poz sinyalini kimse istemese de yüz koruma için poz modeli açık).
2. **Fail-safe:** seçenek B (yedek elips + bayat vision). Yumuşatma/tutma/sönme sayıları eski `config.face` değerleridir
   (`src/config.js` `safety.vision`).
3. **Kısma sayıları değişmez:** `safety.face.dim 0.85`, `dimMin 0.7`, `soft 0.35`; kaynak bunları yazamaz, açma/kapama yok.
4. **Kalibrasyon yok:** birim matris (eski davranış) + durum satırında "Kalibrasyon yok" (ADR-0023); beden efektleri çizilir.
5. **Eski efektlerin kendi kısması:** F8 ölçer (yüz/gövde oranı: köprü kısması açık / kapalı). Oran 0,20'yi aşıyorsa ya da baseline
   sapıyorsa köprüde eski kısma kapatılır, platform kısması kalır (ADR-0018 §"doğrulanacaklar" bu şekilde kapanır).

## Sonuçlar

- Kolaylaşan: Yüz koruma tek yerde (platform) ve gerçek kamerayla çalışır; hatalı/eksik vision "korumasız" yerine tanımlı
  davranışa düşer; test: sentetik elips girdisi (F5) + gerçek model fikstürü.
- Zorlaşan: Yedek elips ve bayat vision yeni config sayıları ve testler getirir; yüz modeli (poz-lite) ek maliyeti operatörlerden
  bağımsız ödenir (ADR-0021 bütçesine dahil).
- Etkilenen: `core/render/safety.js` (arayüz aynı), yeni `faceSource.js`, `core/inputs/face.js` (saf), `core/render/body.js`
  (bayat vision → ışık 0), `config.js`, `docs/ARCHITECTURE.md` (kabulde: yüz koruma kaynağı ve fail-safe satırı).
- **Doğrulanacaklar:** poz-lite'ın yüz noktalarının gerçek kamerada ve fikstür fotoğrafında (`male_full_height_hands.jpg`)
  elipsi doğru yere koyması; yedek elipsin sayılarının gerçek kişiyle ayarı (kullanıcı kontrolü); bayat eşiğinin (`staleMs`)
  yanlış alarm vermemesi (kamera 30 Hz, MediaPipe takılması); köprüde eski kısmanın kapatılması gerekip gerekmediği (ölçüm).
