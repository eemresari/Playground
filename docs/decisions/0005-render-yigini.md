# 0005: Render yığını: three.js 0.181 WebGPU + TSL

- **Durum:** Kabul (eski projeden devralındı)
- **Tarih:** 2026-11-30
- **İlgili:** ADR-0002, ADR-0004

## Bağlam

Mevcut efektler three.js `three/webgpu` + TSL ile yazıldı ve 0.181.x'te çalışıyor. Sonraki sürümlerde API
değişiklikleri var; `three-msdf-text-utils` 1.5.0'da yol değiştiği için 1.2.1'e sabitlendi (bkz. PLAN-v1 Faz 0).

## Karar

- three.js **0.181.x**'te kalınır, yükseltilmez. Yükseltme ancak yeni bir ADR ile yapılır.
- Renderer: `WebGPURenderer`, shader dili TSL. Ham WGSL gerekirse TSL içinden.
- Emin olunmayan API `node_modules` içindeki `.d.ts`'den doğrulanır, tahmin edilmez.

## Sonuçlar

- WebGL tabanlı dış kütüphaneler doğrudan aynı bağlamda kullanılamaz. HTML Kaynak yolu ya da TSL'e port (ADR-0002).
- WebGPU kısıtı: instanced nesnelerde 8 vertex buffer sınırı (veri mevcut vec4'lere paketlenir).
