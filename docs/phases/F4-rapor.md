# F4 raporu: Kütüphane keşfi + uygulama içi deneme

Faz kapısı 2026-12-01 gecesi, kullanıcının verdiği özerk karar yetkisiyle onaylandı. Sabah teyit edilecekler en altta.

**Yapılanlar**
- 4 paralel araştırma (sinyaller, arayüz, görsel/nesneler, çekirdek): CATALOG'da "F4 adayları" (kaynaklı, dipnotlu).
- `app/lab/` deneme altyapısı: Vite dev sayfaları, `window.lab` sözleşmesi, ölçüm harness'i; build'e ve pakete girmez.
  `npm run lab`, `npm run test:lab`, `npm run fetch-lab-fixtures`.
- 5 deneme (D1 ses, D3 el-poz, D5 nesneler, D6 paneller, D8 proje-durum), Chromium ve Electron'da duman testli.
- Seçim kaydı: `docs/phases/F4-plan.md` §8, sonuçlar: CATALOG "F4 sonuçları". ADR-0015 Arayüz yığını.
- Lisans denetimi: THIRD_PARTY'ye dağıtıma giren eski bağımlılık/varlıklar ve geliştirme bölümü eklendi.

**Testler:** birim 268/268 (atlanan 0) · e2e 82/82 (Chromium + Electron, 8,9 dk) · inceleme: kritik yok, 2 önemli
(lab/proje-durum, F5'e kriter olarak taşındı), 4 küçük (2'si düzeltildi).

**Kütüphaneler**

| Seçildi | Faz | Not |
|---|---|---|
| immer 11.2.14, valibot 1.5.0 | F5 | 1000 düğüm: işlem p95 ≤ 0,28 ms, geri al 0,21 ms, şema 1,5 ms |
| dockview-core 8.11.0 | F6 | canvas = panel ±0 px, düzen kaydı eşit, FPS kaybı %0 |
| three dahili yükleyiciler, three-msdf-text-utils (ESM alt modülleri), msdf-bmfont-xml | F6 | 6 nesne türü WebGPU'da, kare farkı ≤ 0,4 ms |
| MediaPipe el + jest + poz | F7 | el skor 0,995, seg+el+poz p50 24,6 ms (sınırda) |
| realtime-bpm-analyzer 6.3.1, web-audio-beat-detector 8.2.39 | F7 | 2 Hz bas → 120 BPM, canlı ve dosya |

Ret: meyda (spectralFlux bozuk, ScriptProcessor), essentia.js / Hydra / @theatre/studio (AGPL), lygia (ticari kısıt),
troika-three-text (WebGPU yok), flexlayout/rc-dock (React), NDI/Syphon/Spout (Electron 45 ikilisi yok),
osc.js (bakım). Kullanıldıkları faza kalan: tweakpane (F6), butterchurn (F7), 1€ filtresi/bezier (F7, sıfırdan).

**Otomatik düzeltilenler:** Electron'da DPR emülasyonu `devicePixelContentBoxSize`'ı ölçeklemiyor → panel sayfası
`contentRect × dpr` yedeği; Electron kabuğu popout'u bilerek reddediyor → test Electron'da popout adımını atlıyor.
D1 sırasında Meyda `spectralFlux` hatası kendi hesabımızla değiştirildi. Atlas script'i U-SCR kapsamına alındı.

**F5'e taşınan zorunlu kriterler (inceleme)**
1. Kimlik ve parametre aramaları prototip anahtarlarına karşı güvenli (`Object.hasOwn` / `Object.create(null)`);
   `constructor`, `toString` kimlikli testler.
2. Her graph işlemi şemayla aynı doğrulayıcıdan geçer; değişmez alanlar (`id`, `node`, `signal`) yamalanamaz;
   sinyal döngüsü ve aynı parametreye ikinci bağlantı kuralı graph ADR'sinde.
3. `produceWithPatches` autoFreeze çağıranın nesnesini dondurur: kopyala ya da belgele.

**Senin kontrol etmen gerekenler**
1. **gsap lisansı (karar):** Webflow "Standard no-charge" lisansı, kodsuz görsel animasyon araçlarında rakip kullanımı
   yasaklıyor. Gece kararı: yeni kodda gsap yok, eski uygulamada F8'e kadar. Sürdürelim mi, kendi tween'imizle mi
   değiştirelim?
2. **MediaPipe test görselleri:** depo Apache-2.0, görsellerin kökeni belgesiz. Repoya girmiyor, testte indiriliyor.
   Uygun mu, yoksa kendi çekimini mi kullanalım?
3. Windows: `npm run fetch-lab-fixtures` ve `node scripts/make-lab-atlas.mjs` (msdfgen `.exe` yolu doğrulanmadı),
   `npm run test:lab`.
4. Gerçek Retina/ikinci ekranda `npm run lab` → paneller sayfası, canvas keskin mi.
5. Mikrofonla `npm run lab` → ses sayfası `?kaynak=mikrofon`: müzikte BPM.

**Açık kalanlar / riskler**
- El + poz + segmentasyon birlikte 25 ms bütçede sınırda (Apple GPU); F7'de maske CPU kopyası kaldırılmalı.
- MediaPipe wasm INFO satırlarını `console.error` ile basıyor; üründe konsol temizliği için süzülmeli (F7).
- Cinzel atlasında Türkçe harf yok; F6'da Türkçe atlas üretilecek.
- El ve jest modelleri ürün paketine ~16 MB ekliyor (F7'de kullanılacak).
- Fikstür URL'leri `main` dalını izliyor (commit'e sabitli değil).
- Apple'da GPU ms ölçülemiyor; Windows/RTX'te ölçülmeli.

**Gece verdiğim kararlar (teyit et)**
- Kapsam kesintisi: D4, D7, D9 kullanıldıkları faza.
- Seçimler yukarıdaki tablo; meyda reddi.
- ADR-0015 Arayüz yığını → Kabul.
- Fikstürler repoya girmiyor, indirme script'iyle.

**Sonraki faz:** F5, yeni iskelet + graph veri modeli (immer + valibot, undo/redo, proje dosyası, platform adaptörü).
