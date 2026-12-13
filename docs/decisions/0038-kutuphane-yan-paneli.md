# 0038: Kütüphane yan paneli (ADR-0035 §5'in Kütüphane kısmının yerini alır)

- **Durum:** Kabul (Emre, 2026-12-13, sözlü karar)
- **Tarih:** 2026-12-13
- **İlgili:** ADR-0035 §5 (Kütüphane kısmının yerini alır; Vision/Maske kısmı sürer), ADR-0032 §4, ADR-0011, ADR-0026, ADR-0036/F15b (bırakma davranışları), ROADMAP F15b2

## Bağlam

Emre: "⌘K ile kütüphaneyi açınca ekranda çok büyük yer kaplıyor. Eskisi gibi olsun, önceki tasarımdaki gibi. Kenarda bir
düğmeyle kolayca açıp kapatabileyim. Daha ince, uzun, kompakt; yan panel gibi. Mevcut sahne alanından (önizleme) kısma;
açılıştaki pencere boyutunu biraz arttırabilirsin ki yana bu paneli ekleyebilesin. Sol tarafa, Sahne bölümünün olmadığı kısma."

Bugün (F14c2): "Ekle ⌘K" katmanı önizlemenin sol-üstünde açılan non-modal `<dialog>` (`ui/ekle-layer.js`, genişlik ≤640 px);
önizlemeyi örter, sürüklerken kendini gizler. Seçilmiş tasarım (docs/design/README.md, "Kütüphane / içe aktarma", 2026-11-30)
"1 · Panel sekmesi": arama, girdi çipleri, gruplu liste, sürükle-bırak, altta dosya bırakma alanı.

## Seçenekler

### A. Katmanı küçült (örn. 360 px) ve olduğu gibi bırak
- Artı: en az kod. Eksi: yine önizlemeyi örter, "kenarda düğme" ve kalıcı açık kalma isteği karşılanmaz.

### B. Dockview'a beşinci panel olarak ekle
- Artı: sürüklenebilir, boyutlanabilir. Eksi: `layout.js` kimlik/çekirdek-panel doğrulaması, kayıtlı dock sürümü (v3→v4) ve hazır düzen/pin mantığı değişir; kullanıcı kazara kaybedebilir/yanlış yere koyabilir; kapsam büyük (ADR-0026'ya aykırı).

### C. Dockview dışı, sabit genişlikli kenar paneli (seçilen)
- Artı: dock kayıt şeması ve hazır düzenler dokunulmaz; önizleme yalnız kapsayıcı daralması kadar küçülür (dock zaten `ResizeObserver` ile yan sütunları sabit tutar); küçük, sınırlı kod.
- Eksi: panel genişliği şimdilik sabit (sürüklenmez); küçük pencerede önizleme daralır (kullanıcı kapatır).

## Karar

**C.** Kütüphane `app-main` içinde dock'un kardeşi, ince bir **yan panel**dir; kalıcıdır ve önizlemeyi örtmez.

1. **Yer:** Sahne/Inspector sütununun **karşı kenarında**: Sahne sağdaysa (varsayılan) Kütüphane solda; kullanıcı Sahne sütununu sola alırsa Kütüphane sağa geçer. `⌘\` (sütun gizle) ve hazır düzenler Dengeli/Geniş/Ayar/Odak Kütüphane'yi etkilemez.
2. **Aç/kapa:** panelin kenarında her zaman görünen ince bir düğme (ray; `aria-expanded`, "Kütüphane"). Durum **kullanıcı ayarı**: `playground.workspace` kaydında isteğe bağlı `libraryOpen` (eksik = açık; kayıt sürümü 2 kalır, göç yok; proje dosyasına girmez). Canlı (sahne modu) boyunca panel ve ray gizli, çıkışta önceki durum (ADR-0026; `inspectorOpen` emsali).
3. **⌘K / Ctrl+K:** kapalıysa paneli açar ve aramaya odaklar; açıksa kapatır. Ekle düğmesi (Sahne başlığı) paneli açar/aramaya odaklar. **Esc** paneli kapatmaz (kalıcı yüzey): arama doluysa temizler, değilse odağı açan öğeye döndürür. Canlı'da ⌘K etkisiz.
4. **İçerik:** `ekle-layer.js` kalkar. Kütüphane içeriği (`createLibraryPanel`: arama, girdi çipleri, gruplu liste, ayrıntı, altta dosya bırakma alanı) panele taşınır; yazınca arama kutusunun altında "Komutlar" bölümü çıkar (`paletteItems` + `filterCommands` aynen). Dar panelde liste tek sütun, kompakt satır.
5. **Boyut:** panel genişliği `config.ui.libraryDock.width` (~280 px) + ray genişliği; açılış pencere genişliği (`electron/config.js` `window.width`) bu kadar artar, böylece panel açıkken önizleme bugünkü boyutta kalır; pencere ekranın çalışma alanını aşmaz (kıstırılır). `minWidth` değişmez.
6. **Bırakma (F15b) korunur:** panel gövdesi dosya + operatör hedefi (`dropRouter`), altındaki bırakma alanı `.studyo`'yu açar, `ekle-hint` metni sürer. Panel önizlemeyi örtmediği için sürüklerken gizlenme (`data-dragging`) ve başarıda kapanma (`returnToScene`) **kalkar**.
7. **Tasarım:** yeni `/tasarim` turu yok; dayanak "1 · Panel sekmesi" + Grafit dili (ADR-0035, `docs/design/kaynak/v3` tokenları).

## Sonuçlar

- ADR-0035 §5 "Kütüphane kalıcı panel değil" cümlesi geçersiz; "Vision Maske görünümünde" sürer. ADR-0035 üstüne "kısmen yerini aldı: ADR-0038" notu.
- Kolaylaşan: ekleme sırasında önizleme görünür; sürükle-bırak tek hamle; ⌘K ve düğme aynı yüzeyi açar. Zorlaşan: 960 px'e yakın pencerede panel + sütun önizlemeyi daraltır (kapatılabilir); e2e'de Ekle katmanına bağlı adımlar (aç/Esc ile kapat, sürüklerken gizlenme, başarıda kapanma) değişir; e2e başlangıcında panel kapalı tohumlanır (1440 px'lik piksel ölçümleri bozulmasın).
- Etkilenen dosyalar: `ui/ekle-layer.js` (silinir), yeni `ui/library-dock.js`, `ui/app.js`, `ui/workspace-model.js`, `ui/panels/library.js`, `ui/panels/scene.js` (Ekle düğmesi), `ui/styles/palette.css` (katman bloğu → yeni `library-dock.css`), `config.js` (`ui.libraryDock`, `ui.ekleLayer` ve `ui.library.returnToScene` kalkar), `electron/config.js` + `electron/main.js` (pencere boyutu). Mimari değişmez kurallar etkilenmez.
- **Doğrulanacaklar:** panel aç/kapa sonrası dock pin'lerinin (sütun genişliği, şerit) kayması; açılışta pencere macOS'ta ekrandan taşmadan 1440+panel genişliğini alıyor mu (küçük ekranda kıstırma); 280 px'te ızgara kartlarının okunurluğu (Emre gözüyle); Esc davranışı (kapatmaz) kullanıcı beklentisine uyuyor mu.
