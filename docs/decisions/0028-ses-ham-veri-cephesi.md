# 0028: Ses ham veri cephesi (`raw()`): dalga formu ve spektrum operatörlere açılır

- **Durum:** Kabul (2026-12-02)
- **Tarih:** 2026-12-02
- **İlgili:** ADR-0019 §3 (ses sağlayıcısı), ADR-0018 (operatör sözleşmesi), ADR-0016 (katman sınırı), ADR-0026, ROADMAP F9b-2,
  `docs/phases/F9b2-plan.md`

## Bağlam

ADR-0019 §3 operatöre yalnız `frame()` verir: donmuş skaler öznitelikler `{ level, bass, mid, treble, flux, onset, beat, bpm }`.
Kullanıcı testi (2026-12-02): "ses görselleştirici" için gerçek dalga formu ve spektrum isteniyor (dalga, bar, daire). Sağlayıcı bu
iki diziyi zaten her karede hesaplıyor (`getFloatTimeDomainData` → `td`, `getByteFrequencyData` → `bytes`); yalnız operatöre
açık değil. Operatör `platform/`/`core/inputs`'u içe aktaramaz (ADR-0016 §2); `AudioContext` ikinci kez açılamaz (ADR-0019 C reddedildi).

## Seçenekler

### A. Ayrı salt okunur erişimci `raw()` (`frame()` değişmez)
`audioView(provider)` ve sağlayıcıya `raw()` eklenir: `null` (running değil) | `{ wave: Float32Array, spectrum: Uint8Array, sampleRate }`.
Diziler sağlayıcının mevcut tamponlarıdır (kopya/ayırma yok), o karenin `update`'inden sonra geçerli, operatör için salt okunur.
- Artı: `frame()` biçimi, sinyal değerlendirmesi, `audio` sinyal operatörü ve `testHooks.audioFrame` (JSON'a çevrilir) etkilenmez. Kare başı ek hesap yok.
- Eksi: Operatör dizileri değiştirebilir (kural ve birim testiyle yasak; çalışma anında donduramayız, tipli dizi).

### B. Dizileri `frame()` içine koymak
- Artı: tek erişimci.
- Eksi: `frame()` donmuş skaler sözleşmesi bozulur; `audioFrame` test kancası ve e2e her çağrıda 2048+1024 sayı serileştirir; `audio` operatörü ve bağlama kodu etkilenir.

### C. Operatör kendi `AnalyserNode`'unu açar
- Reddedildi: ADR-0019 C ile aynı gerekçe (N düğüm = N bağlam/analiz, izin, kaynak seçimi dağılır).

## Karar

**A.** Sağlayıcı arayüzü: `frame()` aynen; `raw()` eklenir. Operatör yalnız `needs: ['audio']` ile `ctx.inputs.audio.raw()` okur.
`wave` ham örnekler (-1..1, `fftSize` uzunluk), `spectrum` bayt (0..255, `minDb`/`maxDb` eşlemesi, `fftSize/2` kutu), `sampleRate` Hz.
Operatör bunları kendi klasöründeki saf kodla biçimlendirir (log bantlama, yumuşatma, geometri). Yüz koruma ve siyah zemin platformda, değişmez.

## Sonuçlar

- Etkilenen: `core/inputs/audio.js` (+`raw`, `audioView.raw`), `operators/types.js` (`OperatorInputs.audio.raw` tipi), operatör rehberi (`operators/README.md` ses satırı).
- Yeni bağımlılık yok. Electron'a dokunulmaz.
- Çoklu görselleştirici aynı tamponları okur; yumuşatma durumu örnek başınadır.
- **Doğrulanacak:** tamponların `analyser`'ın yeniden kurulumunda (kaynak değişimi) yeniden ayrılması; operatör `raw()`'ı her karede çağırmalı, referans saklamamalı.
