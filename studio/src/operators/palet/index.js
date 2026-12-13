// palet: Sahnenin renk paleti (kind: 'fx', tek örnek; ADR-0037 §1, §4, §6). c1..c8 yuvaları nesne renklerine `palette` bağıyla çekilir
// (graph tarafı); `eslestir` açıkken çıktı parlaklığı paletin gradyanına eşlenir (F15c3): Rec.709 Y → sRGB'ye kodlu → LUT'ta arama →
// sRGB'den doğrusala. LUT içeriği `lut.js` (samplePalette, OKLab) ile üretilir, yani renk bağıyla aynı gradyan. Renk/duraksayısı değişimi
// yalnız doku baytlarını yazar (derleme yok). Siyah sınıfı 'lifts': gradyanın ilk rengi siyah değilse platform girdi ≈ 0 pikselde çıktıyı
// 0'a karıştırır (boş sahne siyah kalır). `fx.gate: 'eslestir'`: kapalıyken halka zincire girmez (çıktı bayt bayt aynı).
// Sözleşme: operators/README.md "fx".

import { DataTexture, LinearFilter, ClampToEdgeWrapping, NoColorSpace, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import { clamp, dot, max, sRGBTransferEOTF, sRGBTransferOETF, texture, vec2, vec3, vec4, uv } from 'three/tsl';
import { paletConfig as C } from './config.js';
import { buildPaletteLut } from './lut.js';
import thumbnail from './thumb.svg?raw';

const idx = Array.from({ length: C.colorCount }, (_, i) => i);
const colorKey = (i) => `c${i + 1}`;
const first = C.presets[0].colors;

export default {
  id: 'palet',
  kind: 'fx',
  name: 'Palet',
  description: 'Sahnenin renk paleti',
  tags: ['palet', 'renk', 'efekt', 'gradyan'],
  category: 'Renk',
  thumbnail,
  order: C.order,
  single: true,
  fx: { black: 'lifts', gate: 'eslestir' },

  params: {
    count: { type: 'number', ...C.ranges.count, default: C.defaults.count, label: 'Renk sayısı', group: 'temel', bindable: false },
    ...Object.fromEntries(idx.map((i) => [colorKey(i), { type: 'color', default: C.hex(first[i] ?? C.fillColors[i - first.length] ?? 0xffffff), label: `Palet ${i + 1}`, bindable: false }])),
    eslestir: { type: 'bool', default: C.defaults.eslestir, label: 'Çıktıyı palete eşle', group: 'temel' },
    onAyar: {
      type: 'enum',
      default: C.presets[0].id,
      label: 'Ön ayar',
      options: C.presets.map((p) => ({ value: p.id, label: p.name })),
    },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const size = C.lutSize;
    const data = new Uint8Array(size * 4);
    const lut = new DataTexture(data, size, 1, RGBAFormat, UnsignedByteType);
    lut.colorSpace = NoColorSpace; // ham sRGB baytları: dönüşüm shader'da
    lut.minFilter = LinearFilter;
    lut.magFilter = LinearFilter;
    lut.wrapS = ClampToEdgeWrapping;
    lut.wrapT = ClampToEdgeWrapping;
    lut.generateMipmaps = false;

    const cur = { count: C.defaults.count, colors: idx.map((i) => C.hex(first[i] ?? C.fillColors[i - first.length] ?? 0xffffff)) };
    const refill = () => {
      const n = Math.min(C.ranges.count.max, Math.max(C.ranges.count.min, Math.round(cur.count)));
      buildPaletteLut(cur.colors.slice(0, n), size, data);
      lut.needsUpdate = true;
    };
    refill();

    return {
      build(input) {
        const px = input.sample(uv());
        const y = dot(max(px.rgb, 0), vec3(...C.luma));
        const t = clamp(sRGBTransferOETF(vec3(y)).x, 0, 1);
        const c = texture(lut, vec2(t.mul((size - 1) / size).add(0.5 / size), 0.5)).rgb; // texel merkezine hizalı
        return vec4(max(sRGBTransferEOTF(c), 0), px.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        let dirty = false;
        if (has('count') && Number.isFinite(params.count) && params.count !== cur.count) {
          cur.count = params.count;
          dirty = true;
        }
        for (const i of idx) {
          const v = params[colorKey(i)];
          if (has(colorKey(i)) && typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) && v !== cur.colors[i]) {
            cur.colors[i] = v;
            dirty = true;
          }
        }
        if (dirty) refill();
      },
      dispose() {
        lut.dispose();
      },
    };
  },
};
