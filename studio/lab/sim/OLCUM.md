# F13d G0b: simülasyon operatörleri GPU ölçümü

Koşu: `node lab/sim/run.mjs [--only=regex]` (Vite + headless Chromium, e2e ile aynı WebGPU bayrakları; ham sonuç `lab/sim/.tmp/sonuc.json`).
Makine: macOS geliştirme Mac'i (adaptör adı headless'ta okunamadı, `float32-filterable` var). Windows + RTX 5070 ÖLÇÜLMEDİ (Mac öncelik).
Yöntem: her kare sonunda `device.queue.onSubmittedWorkDone()` beklenir, 4 s boyunca kare süresinin medyanı = `ms`, `fps = 1000/ms` (vsync'ten bağımsız GPU süresi).
Boş sahne tabanı 0.4 ms (senkron bekleme tabanı): bu değerin altı "ölçülemeyecek kadar ucuz". rAF ile ölçülen fps headless'ta 60'ta tavanlanır (59.9), bu yüzden fps için ms esas alındı.
Her senaryoda kare, 64×36 hedefe çizilip okundu (siyah değil, simülasyon canlı); konsol hatası/uyarısı: yok (son koşuda).

## Tablo (ms = GPU-senkron kare, kare başına tüm compute + çizim)

| Senaryo | Boyut / sayı | ms | fps (1000/ms) |
|---|---|---|---|
| (d) A tampon, nearest | 256×144 / 1024×576 | 0.4 / 0.6 | 2500 / 1667 |
| (d) A tampon, manuel bilineer | 256×144 / 1024×576 | 0.4 / 0.7 | 2500 / 1429 |
| (d) B StorageTexture half | 256×144 / 1024×576 | 0.8 / 1.0 | 1250 / 1000 |
| (d) B StorageTexture float32 | 256×144 / 1024×576 | 0.8 / 1.1 | 1250 / 909 |
| (d) H melez (tampon sim + textureStore sunum, half) | 256×144 / 1024×576 | 0.8 / 1.1 | 1250 / 909 |
| Akışkan J=20 | 128×72 | 1.3 | 769 |
| Akışkan J=20 | 256×144 | 1.4 | 714 |
| Akışkan J=20 | 384×216 | 1.5 | 667 |
| Akışkan J=20 | 512×288 | 1.6 | 625 |
| Akışkan J=20 | 768×432 | 1.9 | 526 |
| Akışkan J=20 | 1024×576 | 2.4 | 417 |
| Akışkan J=10 / J=40 | 256×144 | 1.0 / 2.0 | 1000 / 500 |
| Gray-Scott 8 / 16 / 32 adım | 256×256 | 0.7 / 1.2 / 1.9 | 1429 / 833 / 526 |
| Boids O(N²) | 1024 / 2048 / 4096 | 0.4 / 0.4 / 0.7 | 2500 / 2500 / 1429 |
| Boids O(N²) | 8192 / 16384 / 32768 | 1.5 / 4.2 / 15.4 | 667 / 238 / 65 |
| Curl parçacık 100k / 200k / 400k | sprite, toplamsal | 1.2 / 2.0 / 3.6 | 833 / 500 / 278 |
| Curl parçacık 800k / 1.6M | | 7.4 / 14.7 | 135 / 68 |
| KOMBO-ÖNERİ: akışkan 256×144 J20 + GS 8 adım + boids 2048 + curl 100k (aynı karede) | | 2.6 | 385 |
| KOMBO-AĞIR: akışkan 384×216 + GS 16 + boids 4096 + curl 200k | | 4.2 | 238 |

Akışkan adımı = 1 advect (hız + boya) + 1 diverjans + J Jacobi + 1 gradyan = J+3 ayrı `renderer.compute` (J=20 → 23 dağıtım). Maliyet ızgaradan çok dağıtım sayısına bağlı: ~0.03 ms/dağıtım. 1024×576'ya kadar bile 2.4 ms.
Boids maliyeti N² (4096→8192→16384→32768: 0.7→1.5→4.2→15.4 ms). Curl neredeyse doğrusal (~0.9 ms / 100k, çizim dahil).

## (d) Kararı: A (tampon) varsayılan

İkisi de çalışıyor: konsol hatası yok, piksel doğru (desen `(x/W, y/H, 0.5)` yazıldı, ekranda R/G/B ±1/255 içinde geri okundu; her ikisi de bilineer örnekliyor). A her boyutta ~0.3-0.4 ms daha hızlı ve tek bağımlılığı `instancedArray` (sesBulutu'yla aynı kalıp). B (StorageTexture) ancak sonucun başka bir TSL düğümüne `texture()` olarak girmesi ya da donanım filtresi/mipmap gerekirse seçilir. B-float da çalıştı (bu GPU'da `float32-filterable` var; olmayan aygıtta half kullan).
Ping-pong: iki ayrı compute düğümü (`[A→B, B→A]`) önceden kurulur, kare paritesine göre `renderer.compute(node[par])`; düğüm/uniform değiştirilmez, yeniden derleme yok. Ekranda iki ayrı mesh (her biri bir tamponu okur), pariteye göre `visible` değişir. Adım sayısı çift ise (Gray-Scott, Jacobi) sonuç hep A'da kalır, tek mesh yeter.

```js
const buf = [instancedArray(W * H, 'vec4'), instancedArray(W * H, 'vec4')];
const at = (x, y) => clamp(y, 0, H - 1).mul(W).add(clamp(x, 0, W - 1)); // int düğümler
const step = (src, dst) => Fn(() => {
  const idx = instanceIndex.toInt(), y = idx.div(W), x = idx.sub(y.mul(W));
  const avg = src.element(at(x.sub(1), y)).add(src.element(at(x.add(1), y))).mul(0.5);
  dst.element(idx).assign(mix(src.element(idx), avg, 0.5));
})().compute(W * H, [64]);
const nodes = [step(buf[0], buf[1]), step(buf[1], buf[0])];       // ping-pong: iki düğüm, değiştirme yok
// kare: renderer.compute(nodes[i & 1]); mesh[0].visible = (i & 1) === 1; mesh[1].visible = (i & 1) === 0;
// ekran (bilineer): p = uv().mul(vec2(W, H)).sub(0.5); f = fract(p); i0 = floor(p).toInt()  → 4 `.element(at(..))` + mix
// mesh[k].material.colorNode = vec4(sample(buf[k], uv()).xyz, 1)   (fragment'ta buf.element okuması ek ayar istemedi)
```
Sunum yaparken `textureStore(tex, uvec2(x, y), v).toWriteOnly()` (compute) ve `texture(tex, uv())` (fragment) çalışır; `textureLoad(tex, ivec2(..))` compute'ta okur.

## Önerilen config üst sınırları (hedef: tek operatör ≥ 55 fps, dördü birlikte ≥ 40 fps; ölçülen değerlere ≥4x pay)

| Operatör | Varsayılan | Üst sınır | Ölçüm (üst sınırda) |
|---|---|---|---|
| Akışkan ızgara | 256×144 | 512×288 | 1.6 ms (J20) |
| Akışkan Jacobi | 20 | 40 | 2.0 ms (256×144) |
| Gray-Scott | 256×256, 8 adım/kare | 256×256 (daha büyüğü ölçülmedi), 32 adım | 1.9 ms |
| Boids N | 2048 | 8192 (O(N²), 16384'te 4.2 ms) | 1.5 ms |
| Curl parçacık | 100k | 400k (200k+ ses/sprite dolgusu görsel maliyet) | 3.6 ms |

Hepsi üst sınırda birden (akışkan 512×288 J40 + GS 32 + boids 8192 + curl 400k) ölçülmedi; toplama tahmini ~9-10 ms (~100 fps), yani 40 fps hedefinin altına düşmez. Varsayılanlarla ölçülen kombo 2.6 ms.
Not: ölçüm yalnızca simülasyon + toplamsal tam ekran çizimdir; yüz koruma, fx zinciri ve arayüz payı ayrı (Electron + Windows RTX 5070'te e2e-verifier ölçmeli).

## Sürprizler ve tuzaklar

- Sprite geometrisi three'de paylaşımlı: senaryo temizliğinde `geometry.dispose()` çağırmak sonraki sprite'ları bozdu ("Buffer used in submit while destroyed" uyarısı, boids/curl siyah/yanlış). Yalnız materyali dispose et (sesBulutu zaten öyle).
- `readRenderTargetPixelsAsync` satır 0'ı üstten verir (uv.y=1); doğrulama bunu hesaba katar. Hücre y=0 ekranda altta.
- Boids ping-pong'unda iki Sprite (her biri bir tamponun `toAttribute()`'u) paritede `visible` ile değişir; tek tamponda yerinde güncelleme yarış durumu yaratır, kullanma.
- Varsayımlar: ölçüm yalnız bu Mac'in GPU'sunda; Windows RTX 5070 ve zayıf iGPU için sayılar değişir (üst sınırlardaki pay bu yüzden).
