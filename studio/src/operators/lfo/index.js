// lfo: düşük frekanslı osilatör (kind: 'signal'). Çıkış `value` 0..1. Faz kare adımı `dt` ile birikir; hız
// değişince sıçrama olmaz ve sonuç kare hızından bağımsızdır (aynı toplam süre → aynı faz). Sözleşme: ADR-0018/0019.

import { lfoConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const TAU = Math.PI * 2;

/** p ∈ [0, 1) → dalga biçimine göre 0..1. */
function wave(shape, p) {
  switch (shape) {
    case 'triangle':
      return 1 - Math.abs(2 * p - 1);
    case 'square':
      return p < C.squareDuty ? 1 : 0;
    case 'saw':
      return p;
    default: // 'sin'
      return 0.5 + 0.5 * Math.sin(TAU * p);
  }
}

export default {
  id: 'lfo',
  kind: 'signal',
  name: 'LFO',
  description: 'Sinüs, üçgen, kare ya da testere dalgasıyla 0 ile 1 arasında salınan sinyal.',
  tags: ['sinyal', 'osilatör'],
  category: 'Sinyal',
  thumbnail,
  order: C.order,

  params: {
    shape: { type: 'enum', options: C.shapes, default: C.defaults.shape, label: 'Dalga', group: 'temel' },
    rate: { type: 'number', ...C.ranges.rate, default: C.defaults.rate, unit: 'Hz', label: 'Hız', group: 'temel', bindable: true },
    phase: { type: 'number', ...C.ranges.phase, default: C.defaults.phase, label: 'Faz', group: 'temel', bindable: true },
  },

  outputs: {
    value: { label: 'Değer', min: C.output.min, max: C.output.max },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    let shape = C.defaults.shape;
    let rate = C.defaults.rate;
    let offset = C.defaults.phase;
    let acc = 0; // biriken faz, [0, 1)

    return {
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('shape') && typeof params.shape === 'string') shape = params.shape;
        if (has('rate') && Number.isFinite(params.rate)) rate = params.rate;
        if (has('phase') && Number.isFinite(params.phase)) offset = params.phase;
      },

      update({ dt }) {
        if (!(dt > 0) || !Number.isFinite(dt)) return;
        acc = (acc + rate * dt) % 1;
      },

      read() {
        let p = (acc + offset) % 1;
        if (p < 0) p += 1;
        return Object.freeze({ value: wave(shape, p) }); // donmuş: köprü kopyalamadan kullanır
      },

      dispose() {},
    };
  },
};
