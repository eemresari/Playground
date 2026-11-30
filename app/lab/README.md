# lab/: kütüphane denemeleri (F4, ADR-0012)

Aday kütüphaneler uygulama içinde denenir: çevrimdışı çalışıyor mu, three 0.181 ile çakışıyor mu, WebGPU hattına
giriyor mu, kare maliyeti ne. **Ürün ekranı değildir** (ADR-0011): biçimsiz, sistem fontu, siyah zemin. Build'e ve
pakete girmez (`vite.config.js` `build.input` yalnız `index.html`; electron-builder `files` listesinde `lab` yok);
`src/` `lab/`'dan içe aktarmaz. Sonuçlar `docs/libraries/CATALOG.md` "F4 sonuçları"nda.

## Açma
- `npm run lab` → Vite dev sunucusu, tarayıcıda `/lab/` (deneme listesi, dizinden türetilir). Doğrudan: `/lab/<ad>/`.
- Elle deneme (kullanıcı kontrolü): `?kaynak=mikrofon` (ses), `?kaynak=kamera` (el/poz); varsayılan `dosya`.
- `npm run test:lab` → `vitest run lab` (`lab/**/*.lab.test.js`) + `playwright test test/e2e/lab` (iki proje).

## Yapı
```
lab/config.js          ortak sayılar: ölçüm, çözünürlük, köşe yaması, maske, ses fikstürü, izinli lisanslar, seçim eşikleri
lab/_shared/harness.js defineLab, createRenderer, measureFrames, adapterInfo (window.lab sözleşmesi)
lab/_shared/mask.js    sentetik elips maske + piksel çözümleme (saf)
lab/_shared/audio.js   WAV çözümü (saf) + Web Audio kaynak (dosya/mikrofon)
lab/_shared/stats.js   yüzdelik, ortalama, std, özet (saf)
lab/<ad>/index.html    deneme sayfası (+ config.js: denemeye özel sayılar)
lab/<ad>/<ad>.lab.test.js   tarayıcısız mantık testi (Vitest)
```
Sayılar `config.js`'te (ADR-0006). Yeni deneme klasörü ekleyince `/lab/` listesi kendiliğinden güncellenir.

## Sözleşme: `window.lab`
Sayfa `defineLab({ id, run })` çağırır; `window.lab` hemen tanımlıdır.
```
window.lab = { id, api, ready }
ready: Promise<{ ok, error?, id, threeRevision, backend, adapter, metrics, values }>   // asla reddedilmez
```
- `ok=false` → `error` (yığın); ayrıca `console.error` basılır (konsol toplayıcı testi düşürür).
- `threeRevision`: `'181'` beklenir. `backend`: `'webgpu'` | `'webgl'` | `null` (renderer yok). `adapter`: `{vendor, architecture, description, isFallbackAdapter}`.
- `metrics[etiket]`: `{ frames, cpuMs, intervalMs, fps, gpuMs|null, gpuRejected }`; `cpuMs`/`intervalMs`/`gpuMs` = `{n,min,max,mean,p50,p95,p99}`.
  `gpuMs` yalnız `createRenderer({ timestamps: true })` + `timestamp-query` varsa ve örnek geçerliyse (Apple Metal'de boş sahnede
  geçersiz çıktı, `gpuMs = null`).
- `values`: denemeye özgü **ham** ölçümler. **Eşik kararı testte verilir; sayfa kendini onaylamaz.**
- `api`: test için açılan işlevler (ör. `bos`: `render()`, `analyze()`).
- Bekleme: `await page.waitForFunction(() => window.lab)` sonra `await page.evaluate(() => window.lab.ready)`. `ready` süresi sınırı `lab.readyTimeoutMs`.

## Render denemeleri
`createRenderer()` → `WebGPURenderer` (1280×720, DPR 1, `clearColor 0x000000`), `render`, `readPixels` (8 bit RenderTarget, satır 0 = üst),
`analyze` (köşe yamaları maks. kanal = 0, maske içi ortalama luma ≥ `insideMinLuma`), `measureFrames`. Işık × `maskTexture()` ile
maske dışı siyah kalmalı. `readPixels` RenderTarget'tan okur (renk dönüşümsüz ham 8 bit); canvas görüntüsü için ekran görüntüsü ayrı alınır.

## Test sesi
`node scripts/make-test-audio.mjs` → `test/fixtures/generated/bas-2hz.wav` (48 kHz mono 16 bit, 10 s, 2 Hz'de 60 Hz bas darbesi = 120 BPM).
Playwright `globalSetup` yoksa üretir. Vite dev'de `/test/fixtures/generated/bas-2hz.wav`.

## Kurallar
- Deneme bağımlılıkları yalnız `devDependencies`, tam sürüm (`^`/`~` yok); `src/` bunları içe aktarmaz.
- three tek sürüm 0.181.x; kendi `three`'sini getiren paket ret.
- Çevrimdışı: çalışma anında CDN yok; wasm/model/font yerelde.
- F5'te `app/` → `legacy/app/` taşınırken `lab/`'ın yeni yeri klasör ADR'sinin konusudur.
