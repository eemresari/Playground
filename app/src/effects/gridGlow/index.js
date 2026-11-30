// Grid Glow (Shadertoy) — Mårten Rånge'nin CC0 "Grid glow tracer" shader'ının TSL çevirisi (shader.js, kaynak: original.glsl).
// Işık = shader × gövde maskesi × yoğunluk. Zemin siyah kalır (maske dışı 0); yüz koruma platformda uygulanır.
// Çevirinin doğruluğu: test/e2e/pages/shader-compare.html (GLSL ↔ TSL ham piksel farkı).

import * as THREE from 'three/webgpu';
import { uniform, uv, vec2, float, sRGBTransferEOTF } from 'three/tsl';
import { gridGlowConfig, ranges, render } from './config.js';
import { gridGlow } from './shader.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'gridGlow',
  name: 'Grid Glow (Shadertoy)',
  description: 'Shadertoy "Grid glow tracer" (Mårten Rånge, CC0): bedenin üzerinde akan neon ızgara. GLSL → TSL çevirisi.',
  tags: ['shadertoy', 'ızgara', 'sürekli'],
  thumbnail,
  order: 95,
  ranges,
  defaults: () => structuredClone(gridGlowConfig),

  basic: [
    { key: 'speed', label: 'Hız', hint: 'Akış hızı. 0 = durur.', min: 0, max: 4, step: 0.01, format: 'x' },
    { key: 'intensity', label: 'Yoğunluk', hint: 'Işığın gücü.', min: 0, max: 2, step: 0.01, format: 'pct' },
    { key: 'scale', label: 'Ölçek', hint: 'Izgara boyu. Büyüdükçe ızgara yakınlaşır.', min: 0.25, max: 4, step: 0.01, format: 'x' },
  ],
  advanced: [],

  /** @param {import('../types.js').EffectContext} ctx */
  create(ctx) {
    const params = structuredClone(gridGlowConfig);
    const uTime = uniform(0); // birikmiş zaman (saniye × hız): hız değişince sıçrama olmaz
    const uIntensity = uniform(params.intensity);
    const uScale = uniform(params.scale);
    const uRes = uniform(new THREE.Vector2(render.referenceHeight * ctx.outAspect(), render.referenceHeight));
    let t = 0;

    // Quad uv'si v yukarı; shader girdisi sol-üst orijin piksel merkezi (screenCoordinate gibi), bu yüzden v çevrilir.
    // Ölçek: fragCoord ekran ortasından uzaklığı 1/scale ile çarpılır.
    const half = uRes.mul(0.5);
    const frag = vec2(uv().x, float(1).sub(uv().y)).mul(uRes);
    const scaled = frag.sub(half).div(uScale).add(half).add(render.fragEpsilon);
    let rgb = gridGlow(scaled, uRes, uTime);
    if (render.decodeSRGB) rgb = sRGBTransferEOTF(rgb);
    const light = rgb.mul(ctx.nodes.mask).mul(uIntensity);

    return {
      params,
      light,
      objects: [],
      applyParams() {
        uIntensity.value = params.intensity;
        uScale.value = params.scale;
      },
      update({ dt, outAspect }) {
        t += dt * params.speed;
        uTime.value = t;
        uRes.value.set(render.referenceHeight * outAspect, render.referenceHeight);
      },
      reset() {
        t = 0;
        uTime.value = 0;
      },
      phase: () => 'SÜREKLİ',
      stats: () => [],
      dispose() {},
    };
  },
};
