// rgbKaydirFx: RGB kaydır (kind: 'fx', siyah sınıfı 'zero'). Kırmızı ve mavi kanalı zıt yönlere kaydırır (kromatik ayrışma).
// Piksel başı örnekleme: siyah girdide çıktı siyah kalır (platform dokunmaz). `amount`/`angle` RGBShiftNode uniform'ları
// (derleme yok). Sözleşme: ADR-0030, operators/README.md "fx".

import { MathUtils } from 'three/webgpu';
import { rgbShift } from 'three/addons/tsl/display/RGBShiftNode.js';
import { rgbKaydirFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'rgbKaydirFx',
  kind: 'fx',
  name: 'RGB kaydır',
  description: 'Kırmızı ve mavi kanalı zıt yöne kaydırarak renkli kenar ayrışması verir.',
  tags: ['efekt', 'glitch', 'kromatik'],
  category: 'Retro/Glitch',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    amount: { type: 'number', ...C.ranges.amount, default: C.defaults.amount, label: 'Miktar', group: 'temel', bindable: true },
    angle: { type: 'number', ...C.ranges.angle, default: C.defaults.angle, unit: '°', label: 'Açı', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { amount: C.defaults.amount, angle: C.defaults.angle };
    let node = null;
    const apply = () => {
      if (!node) return;
      node.amount.value = cur.amount;
      node.angle.value = cur.angle * MathUtils.DEG2RAD;
    };

    return {
      build(input) {
        node?.dispose?.();
        node = rgbShift(input, cur.amount, cur.angle * MathUtils.DEG2RAD);
        return node;
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['amount', 'angle']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {
        node?.dispose?.();
        node = null;
      },
    };
  },
};
