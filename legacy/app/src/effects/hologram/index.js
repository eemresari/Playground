// Hologram — bedenin üstünde yukarı akan tarama çizgileri, parlayan kenar (fresnel) ve yanıp sönme; ara sıra glitch.
// Yalnızca ışık (nesne yok).
//
// Kaynak: ektogamat/threejs-vanilla-holographic-material — src/HolographicMaterialVanilla.js fragmentShader
//   "Holographic material by Anderson Mancini - Dec 2023", MIT (bkz. app/THIRD_PARTY.md). Aşağıdaki hesaplar
//   orijinal GLSL'in satır satır TSL karşılığıdır. Uyarlamalar:
//   - Ekran/mesh uv'si yerine maske uv'si (kişinin üstünde sabit kalsın); çizgiler yukarı aksın diye y = 1 - v.
//   - Fresnel: projeksiyonda yüzey normali yok → dot(view, normal) yerine "kenardan içe uzaklık" (0 kenar, 1 iç).
//   - Fresnel skaler (beyaz) yerine rimColor ile renklenir; maske dışı ışık yok.
//   - Blink alt sınırı sabit (blinkMin), bkz. config.
//   - Glitch: pmndrs GlitchEffect (_cyber/glitch.js) — orijinalde yok.

import * as THREE from 'three/webgpu';
import { uniform, vec2, vec3, float, sin, cos, fract, dot, clamp, max, mix, smoothstep, select, time } from 'three/tsl';
import { hologramConfig, glitchModes, ranges } from './config.js';
import { neonColors } from '../_cyber/palettes.js';
import { bodyKit } from '../_cyber/body.js';
import { GlitchDriver, glitchAdvancedItems } from '../_cyber/glitch.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'hologram',
  name: 'Hologram',
  description: 'Beden hologram gibi: akan tarama çizgileri, parlayan kenar, titreşim.',
  tags: ['cyberpunk', 'gövde', 'sürekli'],
  thumbnail,
  order: 31,
  ranges,
  defaults: () => structuredClone(hologramConfig),

  basic: [
    { key: 'gain', label: 'Parlaklık', min: 0, max: 3, step: 0.01, format: 'pct' },
    { type: 'swatch', key: 'color', label: 'Hologram rengi', options: neonColors },
    { key: 'fill', label: 'Dolgu', hint: 'Gövdenin düz renk seviyesi. Düşük = çizgiler öne çıkar.', min: 0, max: 1, step: 0.01, format: 'pct' },
    { key: 'scanlineSize', label: 'Çizgi sıklığı', min: 0.5, max: 30, step: 0.1 },
    { key: 'signalSpeed', label: 'Sinyal hızı', min: 0, max: 3, step: 0.01, format: 'x' },
    { key: 'fresnelAmount', label: 'Kenar parlaması', hint: 'Bedenin kenarındaki fresnel ışığı.', min: 0, max: 1.5, step: 0.01 },
    { key: 'enableBlinking', label: 'Yanıp sönme', type: 'toggle' },
    { type: 'segmented', key: 'glitch.mode', label: 'Glitch', options: glitchModes },
  ],

  advanced: [
    { title: 'Renk', items: ['color', 'rimColor', 'fill', 'lineGain', 'hologramBrightness', 'hologramOpacity'] },
    { title: 'Fresnel', items: ['fresnelAmount', 'fresnelOpacity', 'fresnelWidth'] },
    { title: 'Yanıp sönme', items: ['enableBlinking', 'blinkFresnelOnly', 'blinkMin'] },
    { title: 'Glitch', items: glitchAdvancedItems('glitch') },
  ],

  create(ctx) {
    const params = structuredClone(hologramConfig);
    const N = ctx.nodes;
    const kit = bodyKit(ctx);
    const glitch = new GlitchDriver(params.glitch);
    const U = {
      gain: uniform(1),
      fill: uniform(0.22),
      lineGain: uniform(2.5),
      color: uniform(new THREE.Color()),
      rimColor: uniform(new THREE.Color()),
      hologramBrightness: uniform(1),
      hologramOpacity: uniform(1),
      scanlineSize: uniform(8),
      signalSpeed: uniform(1),
      fresnelAmount: uniform(0.45),
      fresnelOpacity: uniform(1),
      fresnelWidth: uniform(0.06),
      enableBlinking: uniform(1),
      blinkFresnelOnly: uniform(1),
      blinkMin: uniform(0.45),
    };

    // GLSL yardımcıları (orijinal)
    // float flicker(float amt, float time) { return clamp(fract(cos(time) * 43758.5453123), amt, 1.0); }
    const flicker = (amt, t) => clamp(fract(cos(t).mul(43758.5453123)), amt, 1.0);
    // float random(in float a, in float b) { return fract((cos(dot(vec2(a,b), vec2(12.9898,78.233))) * 43758.5453)); }
    const random = (a, b) => fract(cos(dot(vec2(a, b), vec2(12.9898, 78.233))).mul(43758.5453));

    const q = glitch.uv(N.maskUV);
    const vUv = vec2(q.x, float(1).sub(q.y)); // mesh uv karşılığı (y yukarı)
    const myUV = vUv; // ekran koordinatı karşılığı: kişiye sabit
    const t = time;
    const sp = U.signalSpeed;

    // vec4 hologramColor = vec4(hologramColor, mix(hologramBrightness, vUv.y, 0.5));
    const alpha0 = mix(U.hologramBrightness, vUv.y, 0.5);

    // Scanlines
    let scan = float(10).add(float(20).mul(sin(t.mul(sp).mul(20.8).sub(myUV.y.mul(60).mul(U.scanlineSize)))));
    scan = scan.mul(smoothstep(cos(t.mul(sp).add(myUV.y.mul(U.scanlineSize))).mul(1.3), 0.78, 0.9));
    scan = scan.mul(max(0.25, sin(t.mul(sp))));

    // Scanline offsets
    const r = random(vUv.x, vUv.y);
    const b = random(vUv.y.mul(0.9), vUv.y.mul(0.2));

    // hologramColor += vec4(r*scanlines, b*scanlines, r, 1.0) / 84.;  →  scanlineMix = rgb * a
    // (uyarlama: dolgu ve çizgi katkısı ayrı ölçekli; fill = lineGain = 1 → orijinal)
    const rgb = U.color.mul(U.fill).add(vec3(r.mul(scan), b.mul(scan), r).div(84).mul(U.lineGain));
    const alpha = alpha0.add(1 / 84);
    const scanlineMix = rgb.mul(alpha);

    // Fresnel: dot(viewDir, normal) ≈ kenardan içe uzaklık (0 kenar → 1 iç)
    const facing = smoothstep(0, U.fresnelWidth, kit.distAt(q));
    const fresnel = clamp(U.fresnelAmount.sub(facing.mul(float(1.6).sub(U.fresnelOpacity.div(2)))), 0, U.fresnelOpacity);

    // Blink
    const blinkValue = select(U.enableBlinking.greaterThan(0.5), U.blinkMin, float(1));
    const blink = flicker(blinkValue, t.mul(sp).mul(0.02));

    const rim = U.rimColor.mul(fresnel);
    const final = select(U.blinkFresnelOnly.greaterThan(0.5), scanlineMix.add(rim.mul(blink)), scanlineMix.mul(blink).add(rim));

    const light = final.mul(U.hologramOpacity).mul(kit.bodyAt(q)).mul(U.gain);

    return {
      params,
      light,
      objects: [],
      applyParams() {
        for (const key of Object.keys(U)) {
          const v = params[key];
          if (v === undefined) continue;
          if (U[key].value instanceof THREE.Color) U[key].value.set(v);
          else U[key].value = typeof v === 'boolean' ? (v ? 1 : 0) : v;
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
      phase: () => (glitch.isActive ? 'GLITCH' : 'HOLOGRAM'),
      stats: () => [{ label: 'Hologram', value: `${params.scanlineSize.toFixed(1)}`, sub: 'çizgi sıklığı' }],
      dispose() {},
    };
  },
};
