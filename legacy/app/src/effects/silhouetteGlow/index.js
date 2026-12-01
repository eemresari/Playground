// Silüet Işığı — bedenin kenarında nefes alan ince bir ışık: içte kontur, dışta yumuşak hâle.
// Yalnızca gövde quad'ına ışık katkısı verir (nesne yok). Maske ve uzaklık alanı platformdan.

import * as THREE from 'three/webgpu';
import { uniform, vec2, float, smoothstep, sin, clamp, texture, time } from 'three/tsl';
import { glowConfig, glowColors, ranges } from './config.js';
import thumbnail from './thumb.svg?raw';

const RING = 12; // hâle için çevre örnek sayısı (× 2 yarıçap)

export default {
  id: 'silhouetteGlow',
  name: 'Silüet Işığı',
  description: 'Bedenin kenarında nefes alan ince bir ışık hâlesi.',
  tags: ['kontur', 'sürekli'],
  thumbnail,
  order: 20,
  ranges,
  defaults: () => structuredClone(glowConfig),

  basic: [
    { key: 'brightness', label: 'Parlaklık', hint: 'Kontur ışığının gücü.', min: 0, max: 2, step: 0.01, format: 'pct' },
    { key: 'width', label: 'Kalınlık', hint: 'Kenardan içeri kontur (kare yüksekliğinin oranı).', min: 0.001, max: 0.08, step: 0.001, format: 'pct' },
    { key: 'halo', label: 'Hâle', hint: 'Kenardan dışa yayılan yumuşak ışık. 0 = sadece kontur.', min: 0, max: 2, step: 0.01, format: 'pct' },
    { key: 'breath', label: 'Nefes hızı', hint: '0 = sabit ışık.', min: 0, max: 2, step: 0.01 },
    { type: 'swatch', key: 'color', label: 'Işık rengi', options: glowColors },
  ],

  advanced: [
    { title: 'Kontur', items: ['color', 'haloWidth'] },
    { title: 'Nefes', items: ['breathAmp', 'breathScale'] },
  ],

  create(ctx) {
    const params = structuredClone(glowConfig);
    const N = ctx.nodes;
    const U = {
      brightness: uniform(0),
      color: uniform(new THREE.Color()),
      width: uniform(0),
      halo: uniform(0),
      haloWidth: uniform(0),
      breath: uniform(0),
      breathAmp: uniform(0),
      breathScale: uniform(1),
      distScale: uniform(1), // normalize uzaklık → kare yüksekliği birimi (CPU'dan)
    };
    const one = float(1);
    const muv = N.maskUV;
    const bodyAt = (q) => smoothstep(N.maskLo, N.maskHi, N.maskTex.sample(q).r);

    // Dış hâle: çevredeki gövde oranı (iki halkada örnek), gövdenin dışında.
    let acc = float(0);
    for (let i = 0; i < RING; i++) {
      const a = (i / RING) * Math.PI * 2;
      for (const f of [0.5, 1]) {
        const off = vec2(Math.cos(a) * f, Math.sin(a) * f).mul(vec2(U.haloWidth.div(N.camAspect), U.haloWidth));
        acc = acc.add(bodyAt(muv.add(off)));
      }
    }
    const m = N.mask;
    const halo = acc.div(RING * 2).mul(one.sub(m)).mul(U.halo);

    // İç kontur: kenara uzaklık < width.
    const distAbs = N.distTex.sample(muv).r.mul(U.distScale);
    const rim = m.mul(one.sub(smoothstep(0, U.width, distAbs)));

    // Nefes: zamanla salınım + kenar boyunca kayan gürültü (perlin ~0.40–0.87, medyan ~0.69).
    const p = muv.mul(vec2(N.camAspect, 1));
    const t = time.mul(U.breath);
    const n = texture(ctx.perlinTexture, p.mul(U.breathScale).add(vec2(t.mul(0.2), t.mul(0.13)))).x;
    const wave = sin(t.mul(Math.PI * 2)).mul(0.5).add(n.sub(0.65).mul(2));
    const pulse = clamp(one.add(wave.mul(U.breathAmp)), 0, 2);

    const light = U.color.mul(rim.add(halo)).mul(U.brightness).mul(pulse);

    return {
      params,
      light,
      objects: [],
      applyParams() {
        for (const k of Object.keys(params)) {
          if (k === 'color') U.color.value.set(params.color);
          else if (U[k]) U[k].value = params[k];
        }
      },
      update() {
        U.distScale.value = ctx.dist.scale || 1;
      },
      phase: () => 'SÜREKLİ',
      stats: () => [{ label: 'Kontur', value: `${(params.width * 100).toFixed(1)}%`, sub: `hâle ${(params.halo * 100).toFixed(0)}%` }],
      dispose() {},
    };
  },
};
