# Gece raporu: 2026-12-01 (01:30 → sabah)

Emre uyurken özerk çalışma yetkisiyle yürütüldü ("sabaha kadar uygulama bitsin; kararları kendin ver"). Her faz kendi
dalında yürüdü, testler yeşil olunca main'e `--no-ff` ile birleştirildi. **Push yapılmadı.** Ayrıntılar faz
raporlarında: `F3-rapor.md`, `F4-rapor.md`, `F5-rapor.md` (ve sonraki fazlar varsa onların raporları).

## Ne değişti (kısaca)

| Faz | Sonuç | Testler |
|---|---|---|
| F3 Çalışma ortamı | Electron masaüstü uygulaması, projektör ikinci ekranda, telefon QR kanıtı, HTML Kaynak, Shadertoy çevirisi, çift tıkla paket | birim 190, e2e 50 |
| F4 Kütüphane keşfi | `lab/` deneme altyapısı, 5 deneme; immer, valibot, dockview, MediaPipe el/jest, BPM kütüphaneleri seçildi | birim 268, e2e 82 |
| F5 Yeni iskelet | `studio/` (graph + undo/redo + proje dosyası + render + yüz koruma + Electron), eski kod `legacy/app/` | birim 279, e2e 41 (+ legacy 268/82) |

**Denemek için:** `cd studio` → `npm install` → `npm run studio`. Eski uygulama (efektler): `cd legacy/app` →
`npm run studio`.

## Senin kararın gereken konular

1. **gsap lisansı:** Webflow "Standard no-charge" lisansı, kodsuz görsel animasyon araçlarında rakip kullanımı
   yasaklıyor. Gece kararı: yeni kodda gsap yok; eski uygulamada F8 taşımasına kadar kalır. Sürdürelim mi, kendi
   tween'imizle mi değiştirelim?
2. **MediaPipe test görselleri:** depo Apache-2.0, görsellerin kökeni belgesiz. Repoya girmiyor, testte indiriliyor.
   Uygun mu, yoksa kendi çekimini mi kullanalım?
3. **Shadertoy "Grid glow tracer" lisansı:** gist'in 1. satırı `// CC0` (shadertoy.com otomatik erişime kapalıydı);
   bir kez gözle bak.

## Teyit etmen gereken gece kararları

- ADR'ler: **0002** (Electron), **0015** (arayüz yığını: çatısız JS + dockview), **0016** (klasör yapısı, `legacy/`),
  **0017** (graph modeli + proje dosyası), **0018** (operatör sözleşmesi) → Kabul. (0014'ü sen onayladın.)
- F4 kapsam kesintisi: visualizer, Inspector kütüphanesi ve sinyal işleme denemeleri kullanıldıkları faza kaldı.
- F4 seçimleri ve reddi (meyda ret: `spectralFlux` bozuk).
- F5'te ADR'den küçük sapmalar (F5-rapor "bilinçli sapmalar").
- `legacy/**` düzenleme yasağı (`.claude/settings.json`).
- Paket dosya adı ASCII (`Projeksiyon Studyosu`), görünen ad Türkçe.
- Kumanda sunucusu tüm ağ arayüzlerini dinliyor (kanıt fazı risk kabulü; kumanda fazında tek arayüz).

## Senin denemen gerekenler (otomatik test edilemeyenler)

1. **Windows + RTX 5070:** `cd studio` → `npm install` → `npm run studio`; `npm run paketle` → `release\win-unpacked\`
   içinde exe'ye çift tık (SmartScreen: Ek bilgi › Yine de çalıştır). FPS ve `[studio] hazır` satırı.
2. **Projektör / ikinci ekran:** projektör penceresi orada çerçevesiz, siyah açılmalı; kablo çıkar/tak → çökmemeli.
3. **Kontrol penceresini küçült:** projektör akmaya devam etmeli (macOS otomasyonu küçültmeyi uygulamadı).
4. **Eski uygulamada gerçek kamera:** `cd legacy/app` → `npm run studio`: maske ve yüzde ışık kısık.
5. **Telefon:** eski uygulamada menü › Telefon kumandası → QR; Windows Güvenlik Duvarı'nda "Özel ağ".
6. **Görsel beğeni:** Grid Glow ve HTML Kaynak efektleri (eski uygulama).

## Güvenlik notu

`studio/`'da yüz koruma mekanizması hazır ama yüz kaynağı henüz sentetik (canlı kamera yüzü F8'de). **F8'e kadar
`studio/` çıktısını insanlara yansıtma**; gösteri için eski uygulamayı kullan.

## Süreç notları

- 5 saatlik kota iki kez doldu (~01:30 ve ~04:00); iş 05:43'te kaldığı yerden sürdü.
- Bir alt ajanın tam e2e koşusu otomatik izin sınıflandırıcısınca reddedildi; faz kapısı koşusunu ana oturum yaptı.
