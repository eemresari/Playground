// palet: Sahnenin renk paleti (kind: 'fx', tek örnek; ADR-0037 §1, §6). c1..c8 yuvaları nesne renklerine `palette` bağıyla çekilir
// (graph tarafı); `eslestir` açıkken çıktı parlaklığı paletin gradyanına eşlenir (F15c3). Bu kapıda `build` kimliktir: girdiyi
// aynen geçirir (siyah → siyah, siyah sınıfı 'lifts' gradyan eşleme gelince siyahı kaldırabileceği için baştan beyan edilir).
// `fx.gate: 'eslestir'` (eslestir kapalıyken halkayı atla) sözleşmeye F15c3'te girer; şimdilik eklenmedi.
// Sözleşme: operators/README.md "fx".

import { uv } from 'three/tsl';
import { paletConfig as C } from './config.js';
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
  fx: { black: 'lifts' },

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
    return {
      build(input) {
        return input.sample(uv());
      },
      setParams() {},
      dispose() {},
    };
  },
};
