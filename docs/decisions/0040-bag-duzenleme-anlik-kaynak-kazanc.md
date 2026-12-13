# 0040: Bağ düzenleme: anında kalıcı, kaynak değiştirme, kazanç

- **Durum:** Kabul (Emre, 2026-12-13)
- **Tarih:** 2026-12-13
- **İlgili:** ADR-0019 §1 (eşleme sırasını genişletir), ADR-0017 (komutlar, geri al, bağlantı şeması), ADR-0037 (renk bağı),
  ADR-0011 (Sahne A "menüden seç"), ADR-0035 (Grafit), ROADMAP F17

## Bağlam

Emre (2026-12-13): "Ses sinyalini bir parametreye bağlıyorum, bası seçiyorum. Etkisini hemen sahnede göreyim, sonra tize
geçeyim, onun etkisini göreyim. Bağı düzenlerken silmek zorunda kalmayayım, üzerine tıklayıp kazancını ya da bağlandığı
kaynağı değiştireyim."

Koddaki durum (v0.29.0):
- `ui/bind/menu.js`: çip seçimi ve eşleme alanları yalnız "Bağla"/"Uygula" ile store'a yazılıyor, öncesinde sahnede etkisi yok.
- Düzenleme kipi var (bağlı kutudaki çip menüyü açar), ama **kaynak çipi sabit**. Kaynak değiştirmek için bağı kaldırıp
  yeniden kurmak gerekiyor.
- Eşlemede kazanç yok (`map = { range, smooth, curve, invert, colors? }`). Ses bantları çoğu zaman 0,2–0,4 arasında kaldığı
  için etki zayıf görünüyor, Aralık'ı büyütmek de hedef parametrenin sınırına takılıyor.

Emre'nin kararları (2026-12-13, soru-cevapla): **anında kalıcı** (taslak önizleme değil), **kazanç eklenir**, **mevcut menü
genişletilir** (yeni /tasarim turu yok), "bağlama şekli" = **kaynak değiştirme**.

## Seçenekler

### A. Taslak önizleme (store dışı geçici bağ, Uygula ile kalıcı)
- Artı: Vazgeç tam geri döner, geri al geçmişi ve dosya yalnız sonuçla kirlenir.
- Eksi: Değerlendiriciye store dışı bir girdi gerekir (render döngüsünde birleştirilmiş durum), daha çok yüzey. Emre seçmedi.

### B. Anında kalıcı (her değişiklik store komutu)
- Artı: Yeni mimari yok. Önizleme zaten sahnenin kendisi. Mevcut komutlar (`connection.add/remove/setMap`) ve `coalesceKey`
  yeterli. Otomatik kayıt ile geri al aynı yoldan çalışır.
- Eksi: Denemeler geri al geçmişine girer (birleştirmeyle sınırlanır). "Vazgeç" yok, eski hale dönmek ⌘Z ile olur.

### Kaynak değiştirme: B1 yeni `connection.setFrom` komutu · B2 `remove` + `add` tek `coalesceKey`
- B1 artı: bağlantı kimliği korunur. Eksi: yeni komut, şema ve kural (döngü, çift bağ) kopyası.
- B2 artı: komut yüzeyi değişmez, kurallar `connection.add`'de zaten var. Eksi: bağlantı kimliği değişir, menü yeni kimliği izlemeli.

### Kazanç: K1 Aralık yeterli · K2 `map.gain` giriş çarpanı
- K1 artı: şema değişmez. Eksi: zayıf sinyal hedef aralığın tamamını süpüremez.
- K2 artı: zayıf sinyal duyarlı hale gelir, Aralık hedef birimde kalır. Eksi: şemaya isteğe bağlı bir alan eklenir.

## Karar

**B + B2 + K2.**

1. **Anında kalıcı.** Bağ menüsünde (`ui/bind/menu.js`):
   - Bağsız parametrede bir kaynak çipine tıklamak hemen `connection.add` gönderir (formdaki eşlemeyle). Menü açık kalır ve
     düzenleme kipine geçer.
   - Eşleme alanları (Aralık, Yumuşatma, Eğri, Ters, Kazanç) geçerli her değişiklikte `connection.setMap` gönderir. Aynı
     alanın art arda düzenlemesi tek geri al adımıdır (`coalesceKey` = menü oturumu + alan). Geçersiz girdi yazılmaz, hata
     satırı gösterilir.
   - Düğmeler: **Kapat** ve **Bağı kaldır**. "Bağla", "Uygula" ve "Vazgeç" kalkar. Esc ve Enter menüyü kapatır, değişiklikler
     kalır.
2. **Kaynak değiştirme.** Düzenleme kipinde kaynak çipleri (aynı aday listesi) seçilebilir. Seçili çip `aria-pressed`
   taşır. Başka bir çipe tıklamak `connection.remove` ve ardından `connection.add` gönderir (aynı `from` dışında eşleme
   korunur), ikisi aynı `coalesceKey` ile, yani **tek geri al adımı**. Menü yeni bağlantı kimliğini izler. Yeni komut yoktur.
   `add` reddedilirse (döngü vb.) `remove` da geri alınır (aynı anahtar, `undo`), hata satırı gösterilir.
3. **Kazanç.** `map.gain` (isteğe bağlı sayı). Config: `connection.gain: { min: 0.25, max: 8, default: 1, step: 0.25 }`.
   ADR-0019 §1 sırası şöyle olur: normalize → **kazanç `t = clamp(t·gain, 0, 1)`** → yumuşatma → eğri → ters → aralık →
   kırpma. Alan yoksa 1 kabul edilir. Şema yalnız `[min, max]` içinde sonlu sayıyı kabul eder. Eski dosyalar aynen açılır,
   dosya sürümü artmaz (F15c1 `map.colors` gibi). Renk hedefinde (`t`) de geçerlidir, palet bağında (`kind: 'palette'`) eşleme
   olmadığı için kazanç da yoktur. `defaultMap` kazancı 1 olarak yazar. Bağlı kutunun özetinde kazanç ≠ 1 ise "×N" görünür.
4. **Tasarım.** Seçilmiş Sahne A "menüden seç" diyaloğu genişletilir (ADR-0011 kapsamında küçük ekleme): Kazanç satırı
   Aralık'ın üstüne gelir, kaynak çipleri düzenleme kipinde de görünür. Grafit belirteçleri kullanılır, yeni bileşen yok.

## Sonuçlar

- Kolaylaşan: Ses bandını denemek tek tık. Sahne anında değişir, bas → tiz → ritim geçişi bağı silmeden olur. Zayıf ses
  bantları kazançla duyarlı hale gelir.
- Zorlaşan: Denemeler geri al geçmişine girer (kaynak değişimi başına bir adım, alan başına bir adım). Vazgeç yoktur, ⌘Z
  kullanılır. Kaynak değişince bağlantı kimliği değişir (e2e ve Inspector imzası kimliğe değil satıra bakmalı).
- Etkilenen dosyalar: `core/signals/map.js` (kazanç), `core/graph/schema.js` (`map.gain`), `config.js`
  (`connection.gain`), `ui/bind/model.js` (`defaultMap`, `readMapForm`, `describeMap`), `ui/bind/menu.js`,
  `ui/panels/inspector.js` (özet), birim ve e2e bağ testleri (`Bağla`/`Uygula` düğme adları değişir).
- Doğrulanacaklar: (a) Alan başına `coalesceKey` mevcut `history.record` birleştirmesiyle beklendiği gibi tek adım üretiyor
  mu? (b) `remove` + `add` art arda gönderilince otomatik kayıt ve Inspector bir ara kare "bağsız" görüyor mu (titreme)?
  (c) Perf bütçesi (`signals.budgetMs` 0,5 ms, 100 bağlantı) bir çarpma ve kırpma eklenince korunuyor mu? (d) Canlı kipte
  bağ menüsünün açılıp açılmadığı mevcut kurala göre kalır, bu karar onu değiştirmez.
- Uygulamada eklenen (F17, 2026-12-13): yumuşatma durumu artık bağlantı kimliği ve `from` aynı kaldıkça korunur
  (`core/signals/evaluate.js`). Anında `setMap` her tuşta durumu sıfırlayıp çıktıyı sıçratmasın diye. ADR-0019'daki
  "bağlantı nesnesi değişince sıfırlanır" kuralı yalnız kimlik/kaynak değişimi ve yükleme için geçerli kalır. Kaynak
  değişiminde ön doğrulama (`candidateSources`) yapılır, ret olursa hiçbir komut gitmez (redo artığı oluşmaz).
