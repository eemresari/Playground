# F20a1 Y1: yüzey bükme lab sonucu (ADR-0046 "Doğrulanacaklar" a-e)

Kaynak: `lab/surface/main.js` + `index.html` + `run.mjs` (`node lab/surface/run.mjs [--only=abce]`, ham sonuç `lab/surface/.tmp/surface.json`).
Ortam: headless Chromium WebGPU, **Apple Metal (macOS)**; RTX 5070 ölçülmedi. `src/` ve testlere dokunulmadı. Kare süresi çok hafif sahnede ölçüldü, p95 ≈ 7-10 ms
gürültüsü headless zamanlayıcıdan (taban satırında da var); medyanlara güvenin, iki koşu arası ±1 ms.

## (a) vertexNode w hilesi: OLUMLU, seçilen yöntem
- `NodeMaterial.vertexNode = vec4(2hx − hw, hw − 2hy, 0, hw)` (`h = H · (u, v, 1)`, `hw` = payda) ile `positionLocal.xy` fragment'ta **perspektif-doğru** (donanım enterpolasyonu).
  Ölçüm (480x270, piksel merkezleri, `H⁻¹` analitik referansı): güçlü yamuk / eğik / hafif dörtgende max hata **0.0005** (HalfFloat çözünürlüğü), iç/dış sınıflama hatası 0.
  Negatif kontrol (w = 1, köşe başına afin): max hata **0.36** (yamuk), 0.03 (eğik), 0.013 (hafif): w hilesi şart.
- Yedek (tam ekran dörtgen + parça başına `H⁻¹`): aynı doğruluk (0.0005) ama parça işi tüm ekranı kapsar; 4K'da 4 yüzey 5.5 ms (w hilesi 2.6 ms). **Seçilmedi** (yalnız yedek).
- Uyarılar: (1) y çevirmesi (`hw − 2hy`) üçgen sarımını tersler: materyal **`side = DoubleSide`** olmalı (FrontSide hiçbir şey çizmez; ilk koşuda yakalandı).
  (2) `hw > 0` şart: dışbükey dörtgen (Y2 `checkSurface`) sağlar; içbükey/çapraz köşede w ≤ 0 olur.
  (3) `positionLocal.xy` içerik uv'si olarak kullanılır: ayrı `uv` niteliği gerekmez (tek vertex buffer; sınır 8). (4) `Loop`/`If` yalnız `Fn(() => ...)()` içinde çalışır (modül düzeyinde sessizce hiçbir şey çizmez).
  (5) Okuma yönü: `readRenderTargetPixelsAsync` satırları üstten başlar, `uv` y-aşağı ile uyumlu (çevirme yok); içerik hedefi örneklenirken `v → 1 − v`.
- Yedek yöntemde `QuadMesh` `uv().y` RT'ye çizilirken zaten üstten-aşağı çıktı (lab'da `1 − uv.y` ters kaldı, okuma çevrilince eşleşti): kullanılırsa yön yeniden doğrulanmalı.
- H, `uniform(new Matrix3().set(...H))` (satır-öncelikli) ile verilir: köşe değişince yalnız uniform güncellenir, ağ yeniden kurulmaz.

## (b) ShapeUtils.triangulateShape: ERİŞİLEBİLİR, ama maske için GEREKSİZ
- `THREE.ShapeUtils.triangulateShape` `three/webgpu`'dan erişilir (`Vector2` konturu). L(6), yıldız(10, 16), tarak(16), kare, üçgen, ters sarım, tekrar/doğrusal nokta: üçgen alanı toplamı = çokgen alanı (hata < 1e-4), indeksler geçerli.
  **Kendini kesen** (kelebek) çokgende yanlış (1 üçgen, alan 0.5 vs 0): `checkSurface` basit-çokgen şartını aramalı (ADR'deki kural doğru).
- Maske için üçgenleme gerekmediği bulundu: yöntem (c)'deki parça SDF maskesi sınır kutusunu çizer ve içbükey/yıldız maskeyi **üçgenlemesiz** doğru keser (iç/dış sınıflama hatası 0, uv hatası 0.0005). `triangulateMask` Y2'de atlanabilir; ShapeUtils yalnız "SDF çok yavaş çıkarsa" yedeği.

## (c) Kenar kalitesi: öneri = parça mesafe alanı (SDF), yüzey yokken çıktı değişmez
Kenar piksel kapsama hatası (8x8 referans, 640x360, eğik dörtgen / 10 köşeli yıldız / L):
| Yöntem | ortalama / max hata | seviye | Not |
|---|---|---|---|
| kabul (tırtık) | 0.25 / 0.5-0.6 | 2 | tırtık |
| RT `samples: 4` | 0.07 / 0.23-0.28 | 5 | çalışır ama bileşim hedefi program hedefi; program MSAA'sı tüm çıktıyı etkiler, bellek ×4: **hayır** |
| **parça SDF** | **0.03-0.06 / 0.13-0.34** | 16 | maske + kenar tek yolda; program hedefi aynen kalır |
- SDF: sınır kutusu (+0.03 uv marj) iki üçgen, parça gölgelendiricide ≤16 kenar döngüsü (en yakın mesafe + çift-tek sayımı), `cov = clamp(0.5 + d / fwidth(d), 0, 1)`, çıktı `rgb·cov`. Yüzey yokken hiçbir mesh/hedef kurulmaz: mevcut çıktı değişmez.
- Maliyet (4K, 4 yüzey, Mac): SDF 4.5-4.8 ms, maskesiz 4 köşe ağı 2.2-2.6 ms. Maskesiz yüzeyde yine SDF (4 kenar) önerilir (tek kod yolu); gerekirse analitik kutu SDF'si (döngüsüz) ek optimizasyon (ölçülmedi).

## (d) outAspect okuyanlar (kod taraması, `src/operators`, `src/core`)
- Kurulum anında: `reaksiyonDifuzyon/index.js:137` (`aspect` ilk değeri; sonra `update`'te `frame.outAspect` ile düzelir, ızgarayı yeniden kurar). Başka kurulum-anı okuyucu yok.
- Her karede `frame.outAspect` (önce) → `ctx.space.outAspect()` (yedek): `suru:374`, `reaksiyonDifuzyon:294`. Her çağrıda yalnız `ctx.space.outAspect()`: `parcacikAlani:125` (`aspectNow()`), `_legacy/bridge.js:125` (`() => ctx.space.outAspect()`).
- Çekirdek: `bridge.update(frame)` → `runUpdate(e, frame)` (frame tüm düğümlere ortak, `index.js:236` `program.outAspect`); `body.js:156/543` kare başı `frame.outAspect`; `main.js:780` UI bırakma konumu `context.space.outAspect()`.
- Sonuç: Yüzey içeriği için **yeniden kurulum gerekmez**, ama iki şart: (1) `ctx.space` düğüm başına olmalı (`bridge` her düğüme `{ outAspect: () => yüzey.aspect ?? program.outAspect }` verir; `parcacikAlani` ve `_legacy` yalnız buradan okur); (2) `runUpdate(e, { ...frame, outAspect })` düğüm başına yüzey en-boyuyla çağrılmalı. `reaksiyonDifuzyon` ilk karede 1 kare yanlış ızgara kurabilir (kurulum değeri); kurulum ctx'i yüzey en-boyuyla verilirse sorun yok.
- Beden operatörleri (`body.js` kaynaklı) `program.outAspect` kullanır: yüzeye atanamaz kuralı ADR'de zaten var; beden-gereksinimli (needs: body) operatörler de yüzeye atanmamalı (önerilen ek kural, doğrulanmadı: kamera hizalama çıktı uzayına bağlı).

## (e) 4 yüzey × 3 basit nesne (halka + dörtgen + daire, zamanlı renk); GPU tam kare medyanı (ms), p95 ≈ 7-10 (gürültü), bellek = render edilen hedeflerin hesabı
| Senaryo | 1080p ms / MB | 4K ms / MB |
|---|---|---|
| taban (3 nesne, yüzey yok) | 1.5 / 24 | 0.6 / 95 |
| 4 yüzey, köşe ağı (w hilesi) | 1.3 / 119 | 2.6 / 475 |
| 4 yüzey, 8 nokta maske, üçgenli | 1.1 / 119 | 2.2 / 475 |
| 4 yüzey, 8 nokta maske, SDF | 1.5 / 119 | 4.8 / 475 |
| 4 yüzey, tam ekran `H⁻¹` (yedek) | 1.5 / 119 | 5.5 / 475 |
| 8 yüzey, köşe ağı | 2.0 / 214 | 5.0 / 854 |
| 4 yüzey, içerik ≤1080 yükseklik, köşe ağı / SDF | - | 1.5 / 4.6, 190 MB |
- Bileşim gerçekten piksel yazıyor (4 yüzey ekranın %34'ü sıfır dışı). Kare başı CPU kaydı ≤ 0.3 ms. Yüzey içerik hedefi: HalfFloat 8 B + derinlik 4 B/px (1080p 16:9 ≈ 25 MB, 4K ≈ 100 MB).
- **Öneri:** `maxContentHeight = 1080` (4K çıktıda bile içerik hedefi 1080p; bellek 475 → 190 MB, kare süresi yarıya iner; yüzey bükülerek küçüldüğünden görsel kayıp küçük), `maxSurfaces = 8` (4K + 1080 sınırı ≈ 300 MB), varsayılan kullanım 4. `maxFxPerSurface = 2`:
  F19 ölçümü halka başı ≈ 1.5 ms (1080p; yüzey içeriği ≤1080 olduğu için aynı), 4 yüzey × 2 halka ≈ 12 ms + bileşim; bu lab'da yüzey fx'i ÖLÇÜLMEDİ (F19 sayısından çıkarım).

## Y7 için seçilen yöntem (TSL kod parçası)
```js
// içerik uv'si: y aşağı; köşe sırası sol-üst, sağ-üst, sağ-alt, sol-alt (çıktı uv, y aşağı)
const H = solveHomography([[0,0],[1,0],[1,1],[0,1]], corners);        // saf, core/calib/homography.js
const uH = uniform(new THREE.Matrix3().set(...H));                     // köşe değişince: uH.value.set(...H)
const h = uH.mul(vec3(positionLocal.x, positionLocal.y, 1));           // geometri: position = (x0..x1, y0..y1, 0) sınır kutusu + marj
m.vertexNode = vec4(h.x.mul(2).sub(h.z), h.z.sub(h.y.mul(2)), 0, h.z); // w hilesi: perspektif-doğru
m.side = THREE.DoubleSide; m.depthTest = m.depthWrite = false;
const cuv = positionLocal.xy;                                          // varying
m.fragmentNode = Fn(() => {                                            // Loop/If yalnız Fn içinde
  const dmin = float(1e9).toVar(), cross = float(0).toVar();
  Loop({ start: int(0), end: uN, type: 'int' }, ({ i }) => {           // uP = uniformArray(16 × Vector4), uN = uniform(n, 'int')
    const a = uP.element(i).xy, b = uP.element(i.add(1).mod(uN)).xy, ab = b.sub(a);
    const t = clamp(dot(cuv.sub(a), ab).div(max(dot(ab, ab), 1e-12)), 0, 1);
    dmin.assign(min(dmin, length(cuv.sub(a).sub(ab.mul(t)))));
    const s1 = select(a.y.greaterThan(cuv.y), float(1), float(0)), s2 = select(b.y.greaterThan(cuv.y), float(1), float(0));
    const xc = ab.x.mul(cuv.y.sub(a.y)).div(select(abs(ab.y).greaterThan(1e-12), ab.y, float(1e-12))).add(a.x);
    If(abs(s1.sub(s2)).greaterThan(0.5).and(cuv.x.lessThan(xc)), () => { cross.assign(float(1).sub(cross)); });
  });
  const signed = select(cross.greaterThan(0.5), dmin, dmin.negate()).toVar();
  const cov = clamp(signed.div(max(fwidth(signed), 1e-7)).add(0.5), 0, 1);
  const rgb = texture(contentRT.texture, vec2(cuv.x, float(1).sub(cuv.y))).rgb;   // v çevirmesi
  return vec4(rgb.mul(cov).mul(uOpacity), cov);
})();
// bileşim: CustomBlending, blendSrc One, blendDst OneMinusSrcColor, blendSrcAlpha Zero, blendDstAlpha One (fxLayers emsali);
// çizim süresince renderer.autoClear = false (try/finally ile geri yükle). Tam kod: lab/surface/main.js `warpMaterial`.
```

## ADR-0046 için not
Olumsuz sonuç yok. Güncelleme önerisi (anlamı değiştirmez): "CPU üçgenlenmiş maske" yerine "sınır kutusu + parça SDF maskesi (üçgenleme yok; kenar yumuşatma dahil)"; `triangulateMask` Y2'den çıkar, `checkSurface` basit-çokgen şartı kalır (SDF çift-tek kuralı kendini kesende yine çizer ama sonuç beklenmedik). `maxSurfaces/maxFxPerSurface/maxContentHeight` yukarıda.
