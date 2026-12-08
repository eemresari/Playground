// filmGrenFx: Film gren (kind: 'fx', siyah sınıfı 'zero'). Gürültü çarpımsaldır (taban + taban × gürültü): siyah piksel siyah kalır
// (K188). `intensity` uniform'dur (derleme yok). Sözleşme: ADR-0030, operators/README.md "fx".

import { uniform } from 'three/tsl';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { filmGrenFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'filmGrenFx',
  kind: 'fx',
  name: 'Film gren',
  description: 'Görüntüye hareketli film tanesi ekler; siyah alanlar siyah kalır.',
  tags: ['efekt', 'gren', 'film'],
  category: 'Retro/Glitch',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    intensity: { type: 'number', ...C.ranges.intensity, default: C.defaults.intensity, label: 'Gren şiddeti', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const intensity = uniform(C.defaults.intensity);

    return {
      build(input) {
        return film(input, intensity);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('intensity') && Number.isFinite(params.intensity)) intensity.value = params.intensity;
      },
      dispose() {},
    };
  },
};
