# 0023: Kalibrasyon ve kurulum verisinin yeri

- **Durum:** Kabul (2026-12-01, kullanıcı önerilen seçenekleri onayladı)
- **Tarih:** 2026-12-01
- **İlgili:** ADR-0016 (§3 platform adaptörü), ADR-0017 (§1 "kurulum ayarı proje durumunda değildir"), ADR-0019 (§3 ses kaynağı
  emsali), ADR-0021, ADR-0022, ROADMAP F8, `docs/design/README.md` (Kurulum 1 sihirbaz, Vision ayarı),
  `legacy/app/src/calib/` (homography, calibration, camProbe, calibrationUI), `studio/src/platform/settings.js`

## Bağlam

Kalibrasyon kameranın projektöre göre geometrisidir: 4+ nokta çifti → homografi H (proj → cam), ince ayar (nudge x/y/ölçek),
ortalama yeniden izdüşüm hatası, yapıldığı projektör boyutu ve kamera boyutu, yöntem (manuel/otomatik), gecikme (ms). Eski
uygulama bunu `localStorage` anahtarında (sahneden ayrı) tutuyor, JSON dışa/içe aktarıyor, `fromJSON` H'yi noktalardan yeniden
hesaplıyordu (dosyadaki H'ye güvenmeden). Yeni mimaride "ayar" ile "proje" ayrımı var: proje dosyası (`.studyo`, ADR-0017)
sahnenin içeriğidir, kullanıcı ayarları (`platform/settings.js`, localStorage; Vision düzeni gibi) makineye aittir.
Kurulum sihirbazı tasarımı (Kurulum 1) kamera, projektör, ses girişi, kalibrasyon, ince ayar ve gecikmeyi tek akışta toplar,
"içe/dışa aktar" düğmesi vardır.

Bağlı kurulum verileri: seçili kamera aygıtı, segmentasyon ayarları (maske eşiği lo/hi, EMA, parlaklık/kontrast, kırpma),
kalibrasyon, gecikme, (kalıcı) projektör ekranı seçimi.

## Seçenekler

### A. Kullanıcı ayarı (`platform/settings`), tek aktif kurulum, JSON dışa/içe aktarma
Anahtar `studyo.kurulum` (sürümlü, valibot ile doğrulanır; bozuk/uyumsuz → yok sayılır + tek uyarı). Kalibrasyon yüklenirken H
noktalardan **yeniden hesaplanır** (dosyadaki H yok sayılır). Proje dosyası kalibrasyon taşımaz.
- Artı: Donanım geometrisi projeyle karışmaz: aynı proje başka makinede/projektörde yanlış bir kalibrasyonla açılmaz (yanlış
  eşleme = ışık yanlış yerde, yüz koruma elipsi yanlış yerde: ADR-0022). Proje dosyası şeması ve komutları değişmez. Eski
  uygulamayla aynı model; sihirbazın içe/dışa aktar düğmesi doğrudan karşılığı.
- Eksi: Proje başka makineye götürülünce kalibrasyon yeniden yapılır (doğru davranış, ama ek adım); tek aktif kurulum (birden
  çok mekân için profil yok).

### B. Proje dosyasında (`state.setup`, şema v3)
- Artı: "Projeyi aç, çalışsın" (aynı donanım).
- Eksi: Başka donanımda yanlış kalibrasyonla sessizce açılır; ADR-0017 şeması, sürüm taşıma, komutlar (undo geçmişine girer mi?),
  otomatik kayıt, kirli bayrağı etkilenir; her kalibrasyon düzeltmesi projeyi "değişti" yapar. F8'e sığmaz.

### C. A + adlandırılmış kurulum profilleri (mekân/projektör başına birden çok)
- Artı: Sahneyi farklı mekânlarda kullananlar için rahat.
- Eksi: Profil yönetimi (ekle, adlandır, sil, seç) arayüz ve şema ister; MVP gereksinimi değil (dışa/içe aktarma ihtiyacı karşılar).

**Öneri: A.** C kullanıcı ihtiyaç duyarsa ayrı iş (şema A'dan C'ye geriye uyumlu genişler: `profiles` + `active`).

## Karar

1. Kalibrasyon ve kurulum ayarları **kullanıcı ayarıdır** (`platform/settings`, anahtar `studyo.kurulum`, `version: 1`); proje
   dosyasına girmez. İçerik: `camera { deviceId }`, `segmentation { model, maskLo, maskHi, emaAlpha, brightness, contrast, crop }`,
   `calibration { version, proj[], cam[], nudge, errorPx, screen, camSize, method, date }`, `latencyMs`.
2. Saf çekirdek `core/calib/` (homography, calibration durumu, otomatik çözücü; three/DOM/platform yok, Node'da test edilir);
   saklama `main.js`'te enjekte edilen `settings` ile (çekirdek platformu içe aktarmaz, ADR-0016 §2).
3. Doğrulama: noktalar sonlu ve [0,1] içinde, ≥ 4 çift, `solveHomography` tekil değil, `errorPx` kabul eşiği (config
   `calibration.auto.maxErrorPx` = 3) otomatikte aşılırsa **kaydedilmez** (önceki H korunur). Dosya içe aktarmada H yeniden hesaplanır.
4. Projektör boyutu kalibrasyondakinden farklıysa (`screenMismatch`) durum satırında uyarı; kalibrasyon silinmez.
5. Kalibrasyon **yoksa** birim matris + "Kalibrasyon yok" durumu (ADR-0022 §4).
6. Kalibrasyon desen modu (otomatik kalibrasyonda projektöre nokta çizilmesi) güvenlik bileşiminin **önünde** çizilir (yüz
   kısması uygulanır; nokta küçük ve kısa süreli), `clearColor` ve çıktı canvas'ına operatör erişimi yine yok.

## Sonuçlar

- Kolaylaşan: Proje dosyası ve geçmiş etkilenmez; donanım ayarı projeden bağımsız; sihirbaz içe/dışa aktarması tek JSON.
- Zorlaşan: Başka makinede kalibrasyon yeniden; tarayıcıda (localStorage) ve Electron'da (aynı origin) aynı yol, temizlenirse
  kurulum kaybolur (dışa aktarma bunun yedeği).
- Etkilenen: `src/config.js` (`calibration`, `latency`, `mask`, `inputs.vision`), `platform/settings.js` (yeni anahtar),
  `core/calib/` (yeni), `main.js`, F8b sihirbaz/Vision ekranları.
- **Doğrulanacaklar:** Electron `studio://app` origin'inde `localStorage`'ın açılışlar arası kalıcılığı (settings.js bu varsayıma
  dayanıyor, F6a'da doğrulandı); gerçek kamera + projektörle otomatik kalibrasyonun ≤ 3 px hatası (otomatik test edilemez,
  kullanıcı kontrolü); Windows'ta projektör ekranının DPR'ı ile `screen` boyutu eşlemesi.
