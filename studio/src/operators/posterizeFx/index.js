// posterizeFx: Posterize (kind: 'fx', siyah sınıfı 'zero'). Renkleri `levels` basamağa nicemler. Standart posterize: eşit genişlikli dilimler,
// değer = dilim / (levels - 1), 0 → 0 ve 1 → 1 (siyah ve beyaz korunur). TSL'de yazıldı.
// Renk uzayı: fx girdisi DOĞRUSAL sRGB (bkz. ditherFx); nicemleme algısal uzayda yapılır: doğrusal → sRGB OETF → (gamma) → nicemle → EOTF.
// Gamma: nicemlemeden önce v^gamma, sonra geri v^(1/gamma). Mod 'parlaklik': yalnız luma nicemlenir, renk tonu (kodlanmış kanal oranları) korunur.
// Siyah: 0 → dilim 0 → 0, pow(0) çağrılmaz (select), bu yüzden zero.
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { clamp, dot, float, floor, max, min, mix, pow, select, sRGBTransferEOTF, sRGBTransferOETF, uniform, uv, vec3, vec4 } from 'three/tsl';
import { posterizeFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'posterizeFx',
  kind: 'fx',
  name: 'Posterize',
  description: 'Renkleri az sayıda basamağa indirir (poster görünümü); gamma ile koyu ya da açık tonlara ağırlık verilir.',
  tags: ['efekt', 'posterize', 'nicemleme', 'poster', 'grafik'],
  category: 'Stilize',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    levels: { type: 'number', ...C.ranges.levels, default: C.defaults.levels, label: 'Seviye', group: 'temel', bindable: true },
    gamma: { type: 'number', ...C.ranges.gamma, default: C.defaults.gamma, label: 'Gamma', group: 'temel', bindable: true },
    mode: { type: 'enum', options: C.modes, default: C.defaults.mode, label: 'Mod', group: 'temel' },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };

    const U = {
      levels: uniform(C.defaults.levels),
      gamma: uniform(C.defaults.gamma),
      wLuma: uniform(0),
    };

    const apply = () => {
      U.levels.value = Math.max(2, Math.round(cur.levels));
      U.gamma.value = Math.max(C.tiny, cur.gamma);
      U.wLuma.value = cur.mode === 'parlaklik' ? 1 : 0;
    };
    apply();

    // Nicemleme: v (0..1, kodlanmış) → gamma → dilim → geri gamma. 0 tam 0 kalır.
    const quant = (v) => {
      const g = pow(max(v, C.tiny), U.gamma);
      const bin = min(floor(g.mul(U.levels)), U.levels.sub(1));
      const q = bin.div(U.levels.sub(1));
      const back = pow(max(q, C.tiny), U.gamma.reciprocal());
      return select(q.greaterThan(0), back, float(0));
    };

    return {
      build(input) {
        const pixel = input.sample(uv());
        const rgb = clamp(pixel.rgb, 0, 1);
        const e = sRGBTransferOETF(rgb); // kodlanmış (algısal) renk

        // kanal modu: her kanal ayrı nicemlenir
        const perChannel = vec3(quant(e.x), quant(e.y), quant(e.z));

        // parlaklık modu: kodlanmış luma nicemlenir, renk oranı korunur (kodlanmış uzayda ölçekle, 0..1'e sıkıştır)
        const y = dot(e, vec3(...C.luma));
        const ratio = quant(y).div(max(y, C.tiny));
        const perLuma = clamp(e.mul(ratio), 0, 1);

        const out = sRGBTransferEOTF(mix(perChannel, perLuma, U.wLuma));
        return vec4(max(out, 0), pixel.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['levels', 'gamma']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('mode') && C.modes.some((m) => m.value === params.mode)) cur.mode = params.mode;
        apply();
      },
      dispose() {},
    };
  },
};
