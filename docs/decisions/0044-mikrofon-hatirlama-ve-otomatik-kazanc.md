# 0044: Mikrofon hatırlama ve otomatik giriş kazancı

- **Durum:** Kabul (2026-12-16; Emre denedi, teyit etti)
- **Tarih:** 2026-12-16
- **İlgili:** ADR-0019 §3 ("açılışta ses kendiliğinden açılmaz" cümlesini mikrofon için değiştirir), ADR-0028, ADR-0036

## Bağlam

Emre sesi BlackHole 2ch sanal girişinden veriyor. Üç sorun bildirdi: uygulama açılınca mikrofon kapalı, cihaz menüsünden
seçim mikrofonu açmıyor, "Seviye" hep çok düşük. Ölçüm: BlackHole'un CoreAudio ses kontrolü 0,656 (−22 dB) idi; aynı test
tonu −28 dBFS yerine 0 dB ayarında −6 dBFS geliyor. `level` ham RMS olduğu için kısık girişten doğrudan etkileniyor;
bantlar dB eşlemeli olduğundan daha az etkileniyor.

## Seçenekler

### A. Yalnız sistem ayarını düzeltmek
- Artı: Kod yok.
- Eksi: Ayar yeniden kısılırsa sorun döner; mikrofon yine her açılışta elle açılır.

### B. Son mikrofon durumunu hatırlamak + sağlayıcıda otomatik kazanç
- Artı: Cihaz seviyesinden bağımsız; gösteri öncesi elle adım kalmaz.
- Eksi: Mutlak ses düzeyi kaybolur (kısık çalan müzik de dolu görünür); ses düğümü kazancı yükseltilmiş projeler doyabilir.

### C. getUserMedia `autoGainControl: true`
- Artı: Tek satır.
- Eksi: Konuşma için ayarlı, müzikte pompalar, davranışı platforma bağlı.

## Karar

**B.** (BlackHole ayrıca 0 dB'ye alındı.)

- `playground.audio.devices` kaydına isteğe bağlı `micOn`: mikrofon çalışınca `true`, kullanıcı kapatınca ya da dosyaya
  geçince `false`. Açılışta `true` ise mikrofon başlar. Alan yoksa, giriş cihazı seçilmiş kayıt açık sayılır. Sürüm 1 kalır.
- Menüden giriş seçmek mikrofonu açar (dosya çalıyorsa yalnız kaydeder).
- Çalışırken kopan mikrofon `retryMs` sonra bir kez, ayrıca her `devicechange`'de yeniden denenir. Seçili cihaz geri gelince ona geçilir.
- Otomatik kazanç yalnız mikrofonda: kaynak → GainNode → analizör + BPM; ölçüm kazançtan önce. Tepe `target`'a getirilir,
  yükselişte hızlı, düşüşte yavaş; `gate` altında kazanç durur. `raw()` (ADR-0028) kazançlı veriyi verir.
- `levelScale` 1 → 2,5 (dosya dahil).
- 3 s sinyal gelmezse üst çubuk "<cihaz> · sinyal yok" yazar.
- Dosya kaynağı ve kamera kendiliğinden açılmaz; değişmedi.

## Sonuçlar

- Tarayıcıda (geliştirme) autoplay politikası açılışta başlatmayı engelleyebilir; hata görünür, tıklayınca açılır.
- Ölçüm (Electron, gerçek BlackHole, sentetik 120 BPM ritim): −22 dB'de level p50/p95 0,32/0,69; 0 dB'de 0,41/0,90; yeniden açılışta
  mikrofon kendiliğinden `running`.
- Doğrulanacak: gerçek müzikle sahnede his; Windows.
