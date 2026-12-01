// _template — yeni efekt iskeleti. Kopyala: effects/<yeniId>/ (klasör adı "_" ile başlamasın), id'yi değiştir.
// "_" ile başlayan klasörler kütüphanede görünmez. Kurallar ve bağlam: effects/README.md.

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

// Sayılar burada (ya da ayrı config.js'te) — koda gömme.
const defaults = {
  brightness: 0.5,
  color: '#ffffff',
};

export default {
  id: 'template',
  name: 'Şablon',
  description: 'Beden maskesini düz renkle aydınlatır.',
  tags: ['örnek'],
  thumbnail: '', // satır içi SVG: import thumbnail from './thumb.svg?raw'
  order: 100,
  ranges: { brightness: [0, 1, 0.01] },
  defaults: () => structuredClone(defaults),

  basic: [
    { key: 'brightness', label: 'Parlaklık', hint: 'Işığın gücü.', min: 0, max: 1, step: 0.01, format: 'pct' },
    { key: 'color', label: 'Renk' },
  ],
  advanced: [],

  /** @param {import('../types.js').EffectContext} ctx */
  create(ctx) {
    const params = structuredClone(defaults);
    const uBrightness = uniform(params.brightness);
    const uColor = uniform(new THREE.Color(params.color));
    // Işık projektör uzayında: ctx.nodes.mask = eşiklenmiş gövde (0..1). Yüz koruma platformda uygulanır.
    const light = uColor.mul(ctx.nodes.mask).mul(uBrightness);

    return {
      params,
      light,
      objects: [], // parçacık/mesh varsa: materyal opaklığını ctx.layerOpacity ile, yüz bölgesini ctx.faceU ile kıs
      applyParams() {
        uBrightness.value = params.brightness;
        uColor.value.set(params.color);
      },
      update(/* { dt, now, camAspect, outAspect } */) {},
      phase: () => '',
      stats: () => [],
      dispose() {},
    };
  },
};
