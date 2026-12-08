// gradyanHaritaFx: Gradyan harita (kind: 'fx', siyah sınıfı 'lifts'; TouchDesigner "Lookup" karşılığı). Pikselin parlaklığını (Rec.709 Y,
// algısal için sRGB'ye kodlu) 2-4 duraklı renk gradyanında arar. Yöntem standart gradient map, TSL'de yazıldı.
// Renk uzayı: fx girdisi DOĞRUSAL sRGB (core/render/program.js). Parlaklık sRGB'ye kodlanır (algısal), durak renkleri ham sRGB değeri olarak
// (renk yönetimi dönüşümü olmadan) uniform vec3'te tutulur, gradyan sRGB'de karıştırılır, sonuç sRGBTransferEOTF ile doğrusala döner.
// Kullanılmayan duraklar son kullanılan durağın rengine/konumuna 1'e kadar kopyalanır; böylece 4'lük zincir her durak sayısını uniform ile taşır.
// Siyah: ilk durak siyahsa t=0 → çıktı 0; siyah olmayan renk1 (ya da `ters`, kontrast < 1) siyahı kaldırır, bu yüzden sınıf 'lifts'
// (platform girdi ≈ 0 pikselde çıktıyı 0'a karıştırır). Alfa korunur. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector3 } from 'three/webgpu';
import { clamp, dot, float, max, mix, sRGBTransferEOTF, sRGBTransferOETF, uniform, uv, vec3, vec4 } from 'three/tsl';
import { gradyanHaritaFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const N = C.stopCount;
const idx = Array.from({ length: N }, (_, i) => i);
const colorKey = (i) => `color${i + 1}`;
const posKey = (i) => `pos${i + 1}`;
const labels = ['Renk 1 (karanlık)', 'Renk 2', 'Renk 3', 'Renk 4 (aydınlık)'];

/** '#rrggbb' → ham sRGB [0..1] üçlüsü (renk yönetimi yok). */
function parse(hexStr) {
  const n = parseInt(hexStr.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}

export default {
  id: 'gradyanHaritaFx',
  kind: 'fx',
  name: 'Gradyan harita',
  description: 'Parlaklığı 2-4 duraklı renk gradyanına eşler (TouchDesigner Lookup). İlk durak siyahsa karanlık siyah kalır.',
  tags: ['efekt', 'renk', 'gradyan', 'lookup', 'palet', 'duotone'],
  category: 'Renk',
  thumbnail,
  order: C.order,
  fx: { black: 'lifts' },

  params: {
    count: { type: 'number', ...C.ranges.count, default: C.defaults.count, label: 'Durak sayısı', group: 'temel', bindable: true },
    ...Object.fromEntries(idx.map((i) => [colorKey(i), { type: 'color', default: C.hex(C.defaults.colors[i]), label: labels[i], group: 'temel' }])),
    ...Object.fromEntries(idx.map((i) => [posKey(i), { type: 'number', ...C.ranges.position, default: C.defaults.positions[i], label: `Konum ${i + 1}`, group: 'gelismis', bindable: true }])),
    contrast: { type: 'number', ...C.ranges.contrast, default: C.defaults.contrast, label: 'Kontrast', group: 'temel', bindable: true },
    invert: { type: 'bool', default: C.defaults.invert, label: 'Ters', group: 'temel' },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { count: C.defaults.count, contrast: C.defaults.contrast, invert: C.defaults.invert, colors: C.defaults.colors.map((n) => parse(C.hex(n))), positions: [...C.defaults.positions] };
    const U = {
      colors: idx.map(() => uniform(new Vector3())),
      positions: idx.map(() => uniform(0)),
      contrast: uniform(C.defaults.contrast),
      invert: uniform(0),
    };

    const apply = () => {
      const n = Math.min(N, Math.max(C.ranges.count.min, Math.round(cur.count)));
      // Konumlar sıralı kalır (önceki durağın altına inemez). Kullanılan duraklar son kullanılan durak 1'e oturacak biçimde
      // ölçeklenir: durak sayısı azalınca gradyan tüm parlaklık aralığına yayılır (count=2 → gerçek iki renkli duotone).
      const used = [];
      for (let i = 0, prev = 0; i < n; i++) used.push((prev = Math.max(prev, cur.positions[i])));
      const last = used[n - 1];
      const scale = last > C.positionEps ? 1 / last : 1;
      for (let i = 0; i < N; i++) {
        U.colors[i].value.set(...cur.colors[Math.min(i, n - 1)]);
        U.positions[i].value = i < n ? Math.min(1, used[i] * scale) : 1; // kullanılmayan: son renk, konum 1 (etkisiz)
      }
      U.contrast.value = cur.contrast;
      U.invert.value = cur.invert ? 1 : 0;
    };
    apply();

    return {
      build(input) {
        const px = input.sample(uv());
        const y = dot(max(px.rgb, 0), vec3(...C.luma));
        let t = clamp(sRGBTransferOETF(vec3(y)).x, 0, 1);
        t = mix(t, float(1).sub(t), U.invert);
        t = clamp(t.sub(C.pivot).mul(U.contrast).add(C.pivot), 0, 1);
        let c = vec3(U.colors[0]);
        for (let i = 1; i < N; i++) {
          const span = U.positions[i].sub(U.positions[i - 1]).max(C.positionEps);
          c = mix(c, vec3(U.colors[i]), clamp(t.sub(U.positions[i - 1]).div(span), 0, 1));
        }
        return vec4(max(sRGBTransferEOTF(c), 0), px.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('count') && Number.isFinite(params.count)) cur.count = params.count;
        if (has('contrast') && Number.isFinite(params.contrast)) cur.contrast = params.contrast;
        if (has('invert') && typeof params.invert === 'boolean') cur.invert = params.invert;
        for (const i of idx) {
          if (has(colorKey(i)) && typeof params[colorKey(i)] === 'string' && /^#[0-9a-fA-F]{6}$/.test(params[colorKey(i)])) cur.colors[i] = parse(params[colorKey(i)]);
          if (has(posKey(i)) && Number.isFinite(params[posKey(i)])) cur.positions[i] = params[posKey(i)];
        }
        apply();
      },
      dispose() {},
    };
  },
};
