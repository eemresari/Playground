// Neon Glitch Kontur — bedenin kenarında neon tüp konturu; ara sıra dijital glitch (bloklar kayar, bant katlanır)
// ve RGB kanal ayrışması (magenta/mavi saçaklar). Yalnızca ışık (nesne yok).
//
// Kaynaklar (bkz. app/THIRD_PARTY.md):
//  - Glitch: pmndrs/postprocessing GlitchEffect + glitch.frag (zlib) → _cyber/glitch.js
//  - RGB ayrışması: three.js ChromaticAberrationNode (MIT) radyal kanal ölçek formülü + pmndrs kromatik ofset
//  - Kontur/hâle: bu projenin silhouetteGlow kalıbı → _cyber/body.js

import * as THREE from 'three/webgpu';
import { uniform, vec2, float, max, clamp, hash, floor, select, time } from 'three/tsl';
import { neonConfig, glitchModes, ranges } from './config.js';
import { neonColors } from '../_cyber/palettes.js';
import { bodyKit } from '../_cyber/body.js';
import { GlitchDriver, glitchAdvancedItems } from '../_cyber/glitch.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'neonGlitch',
  name: 'Neon Glitch',
  description: 'Bedenin kenarında neon kontur; ara sıra dijital glitch ve RGB kayması.',
  tags: ['cyberpunk', 'kontur', 'glitch'],
  thumbnail,
  order: 30,
  ranges,
  defaults: () => structuredClone(neonConfig),

  basic: [
    { key: 'brightness', label: 'Parlaklık', min: 0, max: 3, step: 0.01, format: 'pct' },
    { type: 'swatch', key: 'color', label: 'Neon rengi', options: neonColors },
    { key: 'width', label: 'Kalınlık', hint: 'Kenardan içeri kontur (kare yüksekliğinin oranı).', min: 0.001, max: 0.05, step: 0.001, format: 'pct' },
    { key: 'halo', label: 'Hâle', hint: 'Kenardan dışa yayılan neon parıltı.', min: 0, max: 3, step: 0.01, format: 'pct' },
    { key: 'rgbSplit', label: 'RGB ayrışması', hint: 'Renk kanallarının sabit kayması (saçaklar).', min: 0, max: 5, step: 0.01, format: 'x' },
    { type: 'segmented', key: 'glitch.mode', label: 'Glitch', hint: 'Ara sıra: pmndrs varsayılanı. Space: güçlü patlama.', options: glitchModes },
    { key: 'glitch.amount', label: 'Glitch gücü', min: 0, max: 3, step: 0.01, format: 'x' },
  ],

  advanced: [
    { title: 'Renkler', items: ['color', 'fringeA', 'fringeB'] },
    { title: 'Kontur', items: ['haloWidth', 'rgbScale', 'flicker', 'flickerRate'] },
    { title: 'Glitch', items: ['burst', ...glitchAdvancedItems('glitch')] },
  ],

  create(ctx) {
    const params = structuredClone(neonConfig);
    const N = ctx.nodes;
    const kit = bodyKit(ctx);
    const glitch = new GlitchDriver(params.glitch);
    const U = {
      brightness: uniform(0),
      color: uniform(new THREE.Color()),
      fringeA: uniform(new THREE.Color()),
      fringeB: uniform(new THREE.Color()),
      width: uniform(0),
      halo: uniform(0),
      haloWidth: uniform(0),
      rgbSplit: uniform(0),
      rgbScale: uniform(1),
      flicker: uniform(0),
      flickerRate: uniform(1),
      caBoost: uniform(1),
    };
    const ring = params.haloRing; // derleme zamanı
    const one = float(1);

    // Glitch: maske uv'si bloklar hâlinde bozulur (pmndrs mainUv)
    const q = glitch.uv(N.maskUV);

    // ChromaticAberrationNode: kanal başına merkezden radyal ölçek + uzaklıkla artan ofset (center = kare ortası)
    const center = vec2(0.5, 0.5);
    const off = q.sub(center);
    const d = off.length();
    const k = U.rgbScale.mul(0.02).mul(U.rgbSplit);
    const ab = off.mul(U.rgbSplit.mul(d)).mul(0.01);
    // pmndrs: glitch anında kromatik ofset (cos a, sin a) × r; R +, B −
    const ca = glitch.U.caOffset.mul(U.caBoost);
    const qR = center.add(off.mul(one.add(k))).add(ab).add(ca);
    const qG = q;
    const qB = center.add(off.mul(one.sub(k))).sub(ab).sub(ca);

    const contour = (p) => kit.rimAt(p, U.width).add(kit.haloAt(p, U.haloWidth, ring, [0.5, 1]).mul(U.halo));
    const cR = contour(qR), cG = contour(qG), cB = contour(qB);

    // Neon tüp titremesi: saniyede flickerRate deneme, bazıları kısa kararma
    const tick = floor(time.mul(U.flickerRate));
    const flick = one.sub(U.flicker.mul(select(hash(tick).greaterThan(0.85), hash(tick.add(7.1)), float(0))));

    // Ana renk yeşil kanal konturunda; kayan kanallar saçak renklerinde
    const fringe = U.fringeA.mul(max(cR.sub(cG), 0)).add(U.fringeB.mul(max(cB.sub(cG), 0)));
    const light = U.color.mul(cG).add(fringe).mul(U.brightness).mul(clamp(flick, 0, 1));

    return {
      params,
      light,
      objects: [],
      applyParams() {
        for (const key of Object.keys(U)) {
          const v = params[key] ?? params.glitch[key];
          if (v === undefined) continue;
          if (U[key].value instanceof THREE.Color) U[key].value.set(v);
          else U[key].value = v;
        }
        glitch.p = params.glitch;
      },
      update({ dt }) {
        kit.update();
        glitch.update(dt);
      },
      trigger() {
        glitch.trigger(params.burst);
      },
      reset() {
        glitch.burst = 0;
      },
      phase: () => (glitch.isActive ? 'GLITCH' : 'NEON'),
      stats: () => [{ label: 'Glitch', value: glitchModes.find((m) => m.value === params.glitch.mode)?.label ?? '', sub: glitch.isActive ? 'aktif' : 'beklemede' }],
      dispose() {},
    };
  },
};
