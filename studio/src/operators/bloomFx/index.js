// bloomFx: Bloom (kind: 'fx', siyah sınıfı 'halo'). Parlak bölgelerden yayılan ışık girdiye eklenir: out = girdi + bloom.
// Şiddet/yarıçap/eşik BloomNode uniform'larıdır (setParams yeniden derleme gerektirmez). Siyah girdide kuyruk ışığını platform
// `config.fx.blackFloor` ile keser (fx.js). Sözleşme: ADR-0030, operators/README.md "fx".

import { vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { bloomFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'bloomFx',
  kind: 'fx',
  name: 'Bloom',
  description: 'Parlak bölgelerin çevresine yumuşak ışık halesi ekler.',
  tags: ['efekt', 'ışık', 'parlama'],
  category: 'Işık',
  thumbnail,
  order: C.order,
  fx: { black: 'halo' },

  params: {
    strength: { type: 'number', ...C.ranges.strength, default: C.defaults.strength, label: 'Şiddet', group: 'temel', bindable: true },
    radius: { type: 'number', ...C.ranges.radius, default: C.defaults.radius, label: 'Yarıçap', group: 'temel', bindable: true },
    threshold: { type: 'number', ...C.ranges.threshold, default: C.defaults.threshold, label: 'Eşik', group: 'gelismis', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    let node = null;
    const apply = () => {
      if (!node) return;
      node.strength.value = cur.strength;
      node.radius.value = cur.radius;
      node.threshold.value = cur.threshold;
    };

    return {
      build(input) {
        node?.dispose?.();
        node = bloom(input, cur.strength, cur.radius, cur.threshold);
        return input.add(vec4(node.rgb, 0));
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['strength', 'radius', 'threshold']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {
        node?.dispose?.();
        node = null;
      },
    };
  },
};
