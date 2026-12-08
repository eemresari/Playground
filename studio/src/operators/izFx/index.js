// izFx: İz / AfterImage (kind: 'fx', siyah sınıfı 'halo'). Hareketli parlak şeylerin arkasında solan kuyruk bırakır.
// Three'nin AfterImageNode'u kendi önceki-kare tamponunu yönetir (`feedback` gerekmez); `damp` uniform'dur (derleme yok).
// Sözleşme: ADR-0030, operators/README.md "fx".

import { uniform } from 'three/tsl';
import { afterImage } from 'three/addons/tsl/display/AfterImageNode.js';
import { izFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'izFx',
  kind: 'fx',
  name: 'İz',
  description: 'Hareket eden parlak şeylerin arkasında yavaşça sönen bir kuyruk bırakır.',
  tags: ['efekt', 'iz', 'hareket'],
  category: 'Geri besleme',
  thumbnail,
  order: C.order,
  fx: { black: 'halo' },

  params: {
    damp: { type: 'number', ...C.ranges.damp, default: C.defaults.damp, label: 'Sönüm', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const damp = uniform(C.defaults.damp);
    let node = null;

    return {
      build(input) {
        node?.dispose?.();
        node = afterImage(input, damp);
        return node;
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('damp') && Number.isFinite(params.damp)) damp.value = params.damp;
      },
      dispose() {
        node?.dispose?.();
        node = null;
      },
    };
  },
};
