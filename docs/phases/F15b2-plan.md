# F15b2 · Kütüphane yan paneli

**Dal:** `faz/15b2-kutuphane-paneli` · **Dayanak:** ADR-0038 (Kabul), ADR-0035 (Grafit; §5 Kütüphane kısmı yerini alındı), ADR-0026 (Canlı'da panel yok), ADR-0031 (test bütçesi).
**Tasarım:** yeni `/tasarim` yok (Emre kararı); docs/design/README.md "Kütüphane / içe aktarma" › "1 · Panel sekmesi" + Grafit tokenları.
**Sürüm:** 0.24.0 (kapı raporundan önce `npm run paketle`). `electron/` değişir → Electron e2e koşar. Tek kapı, tahmin ~2,5 saat.

## Doğrulanan kod gerçekleri
- Katman `ui/ekle-layer.js` (252 satır): `<dialog>` + `show()`, `layerBox` (önizleme dikdörtgenine yaslı), komut bölümü, sürüklemede `data-dragging`, başarıda `returnToScene` ile kapanır. `app.js:290` kurar, `root`'a ekler; `openPalette` (`app.js:965`, Canlı'da yok) ve `openAdd` (`scene.js:139`) çağırır.
- Düzen: `app-main` (flex) içinde tek çocuk `dockHost` (`app.js:276-278`); dock `disableAutoResizing` + `ResizeObserver` ile sütunu/şeridi sabitler → kapsayıcı daralınca yalnız önizleme küçülür.
- Çalışma alanı kaydı `workspace-model.js`: `{version:2, stripOpen, panel, inspectorOpen?}`; isteğe bağlı alan emsali `inspectorOpen` (eksik = varsayılan, göç yok).
- Pencere: `electron/config.js` `window {1440×900, min 960×600}`; `main.js:224` `new BrowserWindow`. Electron e2e içerik boyutunu `sizeControlWindow` ile sabitler (pencere boyutu e2e'yi etkilemez); Chromium viewport 1280×720 / workspace 1440×900.
- Yeni DOM'a bağlı e2e: `helpers/ui.js` `openLibrary/openScene` (24 çağrı), `dnd.spec.js` (76-106, 194-243), `workspace.spec.js` (30, 475-540), `preview.spec.js:40-46`, Electron `assets.spec.js:57-84`.

## Kararlar (plan düzeyi, ADR-0038 ile uyumlu)
- Konum: Sahne sağdayken Kütüphane solda, Sahne solda iken sağda (`data-side`); `⌘\`/hazır düzenler etkilemez.
- Varsayılan **açık**; e2e tohumu kapalı (`playground.workspace` kaydı yokken `{version:2,stripOpen:true,libraryOpen:false}`; `panel` eksik → varsayılan). `ui.openLibrary` ray düğmesiyle açar.
- Esc paneli kapatmaz (arama temizle / odak dön). ⌘K: kapalı → aç+odak, açık → kapat.
- Yeni config (`ui.libraryDock`): `width` 280, `railWidth` 28 (designer son değeri koyar), `windowExtraPx` = width + rail (pencere genişlemesi; ayrı sayı yazma, türet). `ui.ekleLayer` ve `ui.library.returnToScene` silinir.

## Görevler
| # | Görev | Dosyalar | Agent | Bağımlılık |
|---|---|---|---|---|
| T1 | `workspace-model`: `libraryOpen` (varsayılan true; `isLibraryOpen/setLibraryOpen/toggleLibrary`; eksik/bozuk → true; sahne modunda donar, emit eder; kayıt sürümü 2 kalır); config `ui.libraryDock` | `ui/workspace-model.js`, `config.js` | studio-dev | yok |
| T2 | `ui/library-dock.js` (yeni; `ekle-layer.js` mantığından: komut bölümü, ⌘K/odak/Esc kuralı, `dropRouter` hedefi + `.studyo` bırakma, ray düğmesi, `data-side`) ve `app.js` entegrasyonu (`app-main` içinde dock'un yanında, tarafa göre; sahne modunda gizli; `openPalette` → toggle; `openAdd` → aç+odak; workspace aboneliği); `ekle-layer.js` silinir; `panels/library.js` `onAdded` seçim/odak (kapanma yok); `returnToScene` kalkar | `ui/library-dock.js`, `ui/app.js`, `ui/panels/library.js`, `ui/panels/scene.js`, `ui/ekle-layer.js` (sil), `config.js` | studio-dev | T1 |
| T3 | Pencere boyutu: `window.width` = 1440 + `libraryDock` toplamı (config'ten türet), `BrowserWindow` boyutu `screen.getPrimaryDisplay().workArea` ile kıstırılır (saf `fitWindowSize` yardımcısı) | `electron/config.js`, `electron/main.js` | studio-dev | yok (∥ T1) |
| T4 | Görünüm: `library-dock.css` (yeni; `palette.css`'ten `.ekle-layer` bloğu taşınır), 280 px tek sütun kompakt liste, yatay kaydırmalı çipler, ince ray düğmesi (açık/kapalı), başlık "Kütüphane", ayrıntı + bırakma alanı altta yapışık, `ekle-hint` metni, Grafit tokenları, Canlı'da gizli, odak halkası; `.sol-section` kalıntıları temizlenir | `ui/styles/library-dock.css`, `ui/styles/palette.css`, `ui/styles/panels.css`, `ui/styles/app.css`, `ui/styles/index.css` | designer | T2 |
| T5 | Birim testler (aşağıda) | `test/unit/ui/workspace-model.test.js`, `.../library-dock.test.js` (yeni; `layerBox` testleri kalkar), `.../palette.test.js`, `test/unit/electron/` | test-engineer | T1-T3 |
| T6 | e2e: var olan testlerin adımları güncellenir (yeni spec/test yok); tohum `helpers/seed.js` + `helpers/ui.js` | `test/e2e/helpers/{ui,seed}.js`, `dnd.spec.js`, `workspace.spec.js`, `preview.spec.js`, `electron/assets.spec.js` | e2e-verifier | T4, T5 |
| T7 | İnceleme (`reviewer`), düzeltme (≤3 tur), docs/design/README not, `npm run paketle`, sürüm 0.24.0, ROADMAP işaretle, faz raporu | ana oturum | ana oturum | T6 |
Paralellik: (T1 ∥ T3) → T2 → T4 → T5 → T6 → T7. Her görev ≤40 araç çağrısı. T2 en büyüğü: bölünürse T2a `library-dock.js` + birim, T2b `app.js` entegrasyonu.

## Kabul kriterleri
| K | Ölçüt | Test |
|---|---|---|
| K1 | ⌘K kapalı paneli açar ve `searchbox` odaklı, ≤150 ms (5 denemenin medyanı); açıkken ⌘K kapatır; Ekle düğmesi açar/odaklar | Chromium `workspace.spec.js` (K6/C6d adımı) |
| K2 | Panel açıkken önizleme (`.vp-stage`) hiçbir kısmı örtülmez: panel kutusu ile önizleme kutusu kesişmez; panel genişliği `ui.libraryDock.width` ±1 px; panel yüksekliği dock yüksekliği ±2 px | `workspace.spec.js` (adım) |
| K3 | Sahne sağdayken panel dock'un solunda, Sahne sola alınınca sağında (`data-side`); `⌘\` ve hazır düzen panele dokunmaz | `workspace.spec.js` (düzen adımı) + birim |
| K4 | Ray düğmesiyle aç/kapa (`aria-expanded`); kapatınca önizleme genişler (≥ panel genişliği kadar); durum yenilemede kalır; `libraryOpen` eksik kayıt → açık | `workspace.spec.js` + birim `workspace-model` |
| K5 | Canlı'da panel ve ray gizli, ⌘K etkisiz; Canlı'dan çıkışta önceki durum | `workspace.spec.js` (sahne modu adımı) + birim |
| K6 | Yazınca Komutlar bölümü çıkar, boş aramada gizli; Esc paneli kapatmaz (arama temizlenir / odak döner) | `workspace.spec.js` |
| K7 | F15b bırakmaları sürer: panel gövdesine `png`, bırakma alanına `.studyo`, sürükle → önizlemeye operatör (+1 düğüm); sürüklerken panel görünür kalır (`data-dragging` yok), bırakınca açık kalır | `dnd.spec.js` E124/E126; Electron `assets.spec.js` E80 (gerçek fare) |
| K8 | Electron açılış penceresi genişliği = 1440 + panel toplamı (çalışma alanına sığıyorsa), sığmıyorsa çalışma alanı genişliği; `minWidth` 960 | birim (`fitWindowSize`) + Electron e2e (pencere genişliği okuması, mevcut `smoke`/`ui` adımına) |
| K9 | Mevcut davranış bozulmaz: birim ≥774 (+~10), Chromium 45/45 (artmaz), Electron 13/13 (artmaz), FPS ≥55, konsol hatası 0 | tam koşu |

## Test planı
**Birim (test-engineer, ≈ +10):** `workspace-model` (`libraryOpen` varsayılan/eksik/bozuk, kayıt turu, sahne modunda donar, `toggle` emit); `library-dock` saf kısım (⌘K kararı: kapalı→aç, açık→kapat; Esc: dolu arama→temizle; taraf: sahne sağ→sol, sahne sol→sağ); `palette.test` (Komutlar süzgeci aynen); `fitWindowSize(base, extra, workArea)` (sığar/sığmaz/min). Kalkan: `layerBox`.
**e2e (e2e-verifier; yeni test yok):** `helpers/ui.openLibrary` (`.lib-dock` görünmüyorsa ray düğmesi), `openScene` (no-op); `workspace.spec` K6/C6d bloğu: Esc/odak-dönüş adımları ⌘K-kapat'a çevrilir, K2/K3/K4/K5/K6 ölçümleri adım olarak eklenir; `dnd.spec` `dialog.ekle-layer` → `.lib-dock`, `data-dragging` ve "katman kapanır" adımları panel açık kalır; `preview.spec:40-46` Esc → ⌘K; Electron `assets.spec` 73-84 seçici + kapanma adımı. Tohum: panel kapalı başlar (1440 piksel ölçümleri korunur).
**Otomatik test edilemeyen (kullanıcı kontrolü):** 280 px'te Kütüphane okunurluğu/güzelliği; panel ve ray'ın Grafit diline uyumu; gerçek ekranda pencere boyutu ve kıstırma (MacBook/projektör ekranı); Finder'dan gerçek sürükleme; Esc davranışı alışkanlığa uyuyor mu; Windows (Sonra, ADR Mac öncelik).

## Kütüphane adayları (ADR-0012)
Yok: yan panel, mevcut Kütüphane bileşeni + saf düzen kodu; yeni bağımlılık gerekmez.

## Riskler
1. Dock pin'leri panel aç/kapa'da kayabilir (sütun genişliği ±px) → K2'de ölçülür; kayarsa `pinBoxes` yeniden uygulanır (kapsayıcı `ResizeObserver` zaten var, **doğrulanacak**).
2. Küçük ekranda (≈1366 px) 1440+308 sığmaz → çalışma alanına kıstırılır; önizleme daralır, kullanıcı panel kapatır.
3. Esc'in paneli kapatmaması kararı ADR'de önerildi; Emre farklı isterse tek satırlık değişim.
4. T2 geniş (yeni bileşen + app.js + silme): bölme hazır (T2a/T2b).
