# 0043: Kopyala / yapıştır / çoğalt: pano biçimi ve toplu ekleme komutu

- **Durum:** Kabul (Emre, 2026-12-13)
- **Tarih:** 2026-12-13
- **İlgili:** ADR-0017 (komutlar, geri al; bu ADR komut kümesine bir komut ekler, mevcut komutlara dokunmaz), ADR-0019/0040 (sinyal bağı), ADR-0020 (varlık künyesi),
  ADR-0029 (`edit.pos`), ADR-0037 (`single`, palet bağı), ADR-0042 (fx hedefi), ADR-0039 (proje klasörü), ADR-0026 (Emre isteği), ROADMAP F19c, `docs/phases/F19-plan.md`

## Bağlam

Bugün düğüm kopyalama yok. Emre (2026-12-13): ⌘C / ⌘V / ⌘D, sağ tık "Çoğalt", yapıştırınca küçük ofset, tek geri al adımı, projeler arası pano,
**sinyal bağları da kopyalanır** (kopya aynı sinyal kaynağına bağlı gelir). Dizi çoğaltma (N kopya ızgara/daire) bu fazda yok.
Koddaki durum: store'da toplu komut/işlem yok (`dispatch` tek komut = tek geri al girdisi, ADR-0017 §3); `node.add` tek düğüm, bağlar ve varlık künyesi ayrı komutlar;
proje açma/yeni proje aynı renderer'da `store.load` yapar (sayfa yenilenmez); varlık baytları `userData/varliklar` altında kullanıcı düzeyinde (proje dosyası yalnız künye tablosu taşır);
Electron menüsünde `Kopyala`/`Yapıştır` yerel roller var (metin alanı içindir; graph'a ulaşmaz), geri al/yinele özel öğe + `editableFocusScript` kalıbıyla çözülmüş (R7).

## Seçenekler

### Toplu ekleme: A. genel `batch` komutu · B. özel `nodes.paste` komutu · C. istemci tarafı art arda `dispatch` + geri al birleştirme (`coalesceKey`)
- A artı: başka yerde de kullanılır. Eksi: genel toplu işlem kural denetimini (bağ ekleme düğümler yeni eklenmişken) belirsiz kılar, çok geniş yüzey.
- B artı: tek atomik tarif; yeni kimlikler, eşleme ve `maxNodes`/`single`/döngü kuralları tek yerde; hata olursa hiçbir şey eklenmez; tek geri al girdisi garantili.
  Eksi: bir komut türü daha, tarif içinde mevcut tariflerin mantığı (`writeParams`, `checkConnection`, `checkNodeRefs`) yeniden kullanılmalı.
- C artı: komut yüzeyi değişmez. Eksi: araya girilebilir, yarım ekleme olabilir (bağ reddi), `coalesceKey` yalnız art arda aynı anahtarı birleştirir, kısmi hata geri alınamaz. **Reddedildi.**

### Pano: P1 yalnız bellek (oturum) · P2 sistem panosuna JSON metin · P3 dosya
- P1 artı: proje değiştirmeden sağ kalır (aynı renderer), metin alanlarındaki ⌘C/⌘V'ye karışmaz, metin panosunu kirletmez. Eksi: uygulama yeniden başlayınca yok.
- P2 artı: yeniden başlatmada kalır. Eksi: başka uygulamaya yapıştırınca JSON çöp, kullanıcı panosunu ezer. P3: gerek yok.

## Karar

**B + P1.**

1. **Pano biçimi** (`core/graph/clipboard.js`, saf; `config.clipboard`): düz JSON, bellekte tutulur, `structuredClone` ile kopyalanır.
   ```
   { v: 1, nodes: [{ ref, type, kind, name, enabled, params, targets? }], connections: [{ kind, from: { ref | node, output }, to: { ref, param }, map? }],
     assets: { [id]: künye }, source: { projectName, pasteCount: 0 } }
   ```
   `ref` yerel kısa ad (`n0`, `n1`); kaynak kimlikleri taşınmaz. Sürüm artınca eski pano yok sayılır. Üst sınır `config.clipboard.maxNodes` = 64.
   Arayüz seçimi bu fazda tek düğümdür (çoklu seçim yok; ADR-0029 "Sonra"); biçim N düğüm taşır (ileride çoklu seçim değişikliksiz çalışır).
2. **Komut `nodes.paste { items: Pano, offset?: { dx, dy }, index?: number }`** (ADR-0017 komut kümesine ek; atomik, tek geri al girdisi):
   - Yeni düğüm kimlikleri üretilir; ad `uniqueName` ile ("Daire kopya", "Daire kopya 2"); `enabled` korunur.
   - `single` türler (palet) hedef sahnede zaten varsa **o düğüm atlanır** ve sayaç artar (diğerleri eklenir); `maxNodes` aşılırsa **tüm komut reddedilir** (`too-many`).
   - Eksik operatörlü düğüm kopyalanamaz (menü pasif); tarif yine de yok sayar.
   - Varlık künyeleri: hedef durumun tablosunda yoksa `asset.register` mantığıyla eklenir (aynı tarif); baytlar kullanıcı düzeyindeki depoda olduğundan projeler arası taşınır
     (doğrulanacak: depo silindiyse düğüm "eksik varlık" yer tutucusuyla gelir, ADR-0020 mevcut davranışı).
   - `node` parametreleri: işaret edilen düğüm kopya kümesindeyse yeni kimliğe, değilse hedef durumda aynı kimlikle varsa aynen, yoksa `''`.
   - fx `targets` (ADR-0042 §9): kümedekiler yeniden eşlenir, kümede olmayanlar hedef durumda varsa aynen kalır, yoksa çıkar; boş kalırsa `[]` (atıl; sessiz "tüm çıktı" olmaz).
     `fx-target-overlap` olursa kopya `[]` ile gelir ve iletide belirtilir.
   - Konum: `edit.pos` anahtarlarına `offset` eklenir (`config.ui.edit.pasteOffset` dünya birimi, aynı panodan n. yapıştırmada n katı), param aralığına kırpılır;
     sinyale bağlı (kopyayla birlikte gelen bağ) parametreye ofset yazılmaz (bağ değeri zaten kontrol eder). `edit`'i olmayanlar ofsetsiz.
   - Sıra: `index` yoksa kaynağın hemen üstüne (state.order'da kaynak + 1; kaynak yoksa sona).
3. **Sinyal bağları kopyalanır.** Kopya düğümün **gelen** bağları yeni düğüme yeniden kurulur (`connection.add` kuralları: döngü, tek bağ/parametre):
   kaynak kopya kümesindeyse yeni kaynağa, değilse **aynı kaynağa** (kopya aynı sinyale bağlı gelir); `map` (aralık, yumuşatma, eğri, ters, kazanç, renk) aynen, bağ kimliği yeni.
   Palet bağları (`kind: 'palette'`, ADR-0037) aynı kuralla. **Giden** bağlar (kopya bir sinyal düğümüyse onu kullananlar) kopyalanmaz: kopyayı kimse kullanmaz (kaynağı çoğaltmak
   hedefleri ikiye bölmez). Hedef durumda bulunmayan dış kaynak (başka projeye yapıştırma: aynı kimlik + aynı tür yoksa) atlanır, sayaç artar ve ileti "N bağ atlandı".
4. **Çoğalt (⌘D / sağ tık)** = kopyala + yapıştır, tek adımda; **panoya yazmaz** (kopyala ile bellekteki pano bozulmaz). Seçim kopyaya geçer.
5. **Kısayol ve kapsam.** ⌘C ⌘V ⌘D (Ctrl, Mac dışı) yalnız odak düzenlenebilir alan değilken (`isEditable`, açık diyalog/menü yok); metin alanında yerel davranış kalır.
   Electron: `Kopyala`/`Yapıştır` yerel rolleri ve yeni `Çoğalt` öğesi özel öğeye çevrilir (undo/redo kalıbı: odak düzenlenebilirse `webContents.copy()/paste()`,
   değilse sayfa komutu `commands.copySelection/pasteClipboard/duplicateSelection`); `MENU_SHORTCUTS` genişler (çift tetiklenme olmasın). Sağ tık menüsü Sahne listesi satırında ve Düzenle önizlemesinde (Kopyala, Yapıştır, Çoğalt).
6. **Geri al.** Tek `nodes.paste` = tek geri al girdisi (düğümler + bağlar + künyeler); yinele geri getirir. Kimlikler yinelemede aynıdır (yama tabanlı).
7. **Dizi çoğaltma ve çoklu seçim kapsam dışı** (Sonra).

## Sonuçlar

- Kolaylaşan: sahneyi kurarken nesne/efekt/sinyal bağıyla birlikte hızlı çoğaltma; başka projeden parça taşıma; tek ⌘Z.
- Zorlaşan: `core/graph` yüzeyi bir komut + saf modül kadar büyür; tarif içinde yeni eklenen düğümlere karşı bağ denetimi; Electron menüsü bir özel öğe kalıbı daha taşır.
- Etkilenen: `core/graph/{commands,rules,schema,model}.js` + yeni `core/graph/clipboard.js`, `config.js` (`clipboard`, `ui.edit.pasteOffset`), `ui/shortcuts.js`
  (+`MENU_SHORTCUTS`), `ui/app.js`/`main.js` (komutlar), yeni `ui/context-menu.js`, `ui/panels/scene.js`, `ui/edit/edit-controller.js` (sağ tık), `electron/{main,config}.js` (menü + `studioApi`).
- **Doğrulanacaklar:** (a) `nodes.paste` tarifinin mevcut tarif yardımcılarını (writeParams/checkConnection) yeni eklenen düğümlerle çağırabilmesi (art arda `produce` ya da tek taslak üstünde);
  (b) Electron özel menü öğesinde `webContents.copy()/paste()` odak denetimi (R7 emsali); (c) boş/eksik künye ile varlık yer tutucusu.
