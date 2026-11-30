# CLAUDE.md

Projeksiyonla gerçek bir insanın (ve nesnelerin) üzerine görsel efektler uygulayan tarayıcı platformu. İlk efekt: gommage
(Clair Obscur: Expedition 33). Efektler kütüphaneden seçilip katmanlı uygulanır; kontrol penceresi + ayrı projektör penceresi.

## Önce oku
- `PLAN.md`: mimari, fazlar, kabul kriterleri. Sıradaki işaretlenmemiş fazdan devam et. Güncel platform mimarisi: **§11**.
- `app/src/effects/README.md`: yeni efekt yazma rehberi (sözleşme, bağlam, zorunlu kurallar).
- `reference/EFFECT_REFERENCE.md`: efektin nasıl görünmesi gerektiği. Görsellere sadece gerekirse bak (token).

## Kurallar
- Kod `app/` içinde. `WebGPU-clair-obscur-gommage-codrops/` salt okunur referanstır, değiştirme.
- three.js **0.181.x**'te kal, yükseltme.
- Sayısal parametreleri koda gömme: platform → `app/src/config.js`, efekt → `app/src/effects/<id>/config.js`.
- Efektler yalnızca projektör uzayında çizer; yüz koruma (göz güvenliği) platformdadır, hiçbir efekt kapatamaz.
- Çıktı arka planı saf siyah (`0x000000`).
- Emin olmadığın API'yi tahmin etme. `node_modules` içindeki `.d.ts` dosyasından doğrula.
- Faz bitince `PLAN.md`'de checkbox'ı işaretle, ölçümleri §10'a yaz.
- Kullanıcıyla Türkçe konuş, kısa ve net.

## Komutlar (app/)
- `npm install`
- `npm run dev`: Vite dev server
- `npm run build`

## Ortam
Windows, Chrome (WebGPU), NVIDIA RTX 5070.
