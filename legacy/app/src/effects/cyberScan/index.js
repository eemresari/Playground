// Lazer Tarama — bedeni tarayan parlak bir bant; bant geçerken nokta/artı deseni yanar, arkasında neon ızgara
// kalır ve söner. Yalnızca ışık (nesne yok).
//
// Kaynaklar (bkz. app/THIRD_PARTY.md):
//  - Codrops "WebGPU Scanning Effect with Depth Maps" (d3adrabbit/ScanningEffectWithDepthMap, README: MIT):
//    app/effect1 (nokta deseni + mx_cell_noise parlaklık), app/effect3 (sdCross), flow = 1 - smoothstep(0, 0.02,
//    |depth - uProgress|), gsap 3 sn power1.out. Derinlik haritası yerine "tarama koordinatı" (gövde kutusunda
//    dikey konum ya da kenara uzaklık) kullanılır.
//  - Bandın arkasındaki ızgara: 21st.dev "Cybernetic Grid" görünümünden esinlenildi (lisanssız → kod alınmadı;
//    standart fract() ızgara tekniğiyle yazıldı).

import * as THREE from 'three/webgpu';
import { uniform, vec2, float, abs, mod, max, exp, sqrt, smoothstep, oneMinus, select, fract, floor, mx_cell_noise_float, Fn, time } from 'three/tsl';
import { scanConfig, scanModes, scanDirections, scanPatterns, scanColors, ranges } from './config.js';
import { bodyKit } from '../_cyber/body.js';
import thumbnail from './thumb.svg?raw';

const DIRS = { down: 0, up: 1, edge: 2 };

// Codrops effect3 — sdCross (Inigo Quilez'in 2B çapraz SDF'i), TSL
const sdCross = Fn(([pIn, b, r]) => {
  const p = abs(vec2(pIn)).toVar();
  p.assign(select(p.y.greaterThan(p.x), p.yx, p.xy));
  const q = p.sub(b).toVar();
  const k = max(q.y, q.x).toVar();
  const w = select(k.greaterThan(0.0), q, vec2(b.y.sub(p.x), k.negate())).toVar();
  const d = max(w, 0.0).length().toVar();
  return select(k.greaterThan(0.0), d, d.negate()).add(r);
});

export default {
  id: 'cyberScan',
  name: 'Lazer Tarama',
  description: 'Bedeni tarayan lazer bandı; geçtiği yerde dijital desen ve sönen neon ızgara.',
  tags: ['cyberpunk', 'tarama', 'tetiklenir'],
  thumbnail,
  order: 32,
  ranges,
  defaults: () => structuredClone(scanConfig),

  basic: [
    { type: 'segmented', key: 'mode', label: 'Mod', options: scanModes },
    { type: 'segmented', key: 'direction', label: 'Yön', options: scanDirections },
    { type: 'segmented', key: 'pattern', label: 'Desen', options: scanPatterns },
    { key: 'duration', label: 'Tarama süresi', min: 0.3, max: 10, step: 0.1, format: 's' },
    { key: 'bandGain', label: 'Bant parlaklığı', min: 0, max: 10, step: 0.01, format: 'x' },
    { type: 'swatch', key: 'color', label: 'Lazer rengi', options: scanColors },
    { key: 'trail', label: 'Izgara izi', hint: 'Bandın arkasında kalan ızgaranın sönme süresi. 0 = iz yok.', min: 0, max: 5, step: 0.05, format: 's' },
  ],

  advanced: [
    { title: 'Bant', items: ['bandWidth', 'lineGain', 'pause', 'dotTiling', 'crossTiling'] },
    { title: 'Izgara', items: ['gridColor', 'gridGain', 'gridDensity', 'gridLine', 'pulseSpeed', 'pulseGain'] },
    { title: 'Renk', items: ['color', 'bboxSmooth'] },
  ],

  create(ctx) {
    const params = structuredClone(scanConfig);
    const N = ctx.nodes;
    const kit = bodyKit(ctx);
    const U = {
      phaseT: uniform(-1e3), // taramanın başlangıcından beri geçen süre (s); negatif büyük = tarama yok
      cycle: uniform(1e4), // döngü uzunluğu (s); tek modda çok büyük (önceki tarama yok)
      duration: uniform(3),
      dir: uniform(0),
      pattern: uniform(0),
      bandWidth: uniform(0.02),
      dotTiling: uniform(120),
      crossTiling: uniform(50),
      bandGain: uniform(3),
      lineGain: uniform(0.8),
      color: uniform(new THREE.Color()),
      gridColor: uniform(new THREE.Color()),
      gridGain: uniform(0.6),
      gridDensity: uniform(24),
      gridLine: uniform(0.06),
      trail: uniform(1.2),
      pulseSpeed: uniform(0.6),
      pulseGain: uniform(1),
      y0: uniform(0),
      y1: uniform(1),
    };
    const one = float(1);
    const q = N.maskUV;
    const body = kit.bodyAt(q);

    // --- Tarama koordinatı s ∈ [0,1] (Codrops'taki depth) ---
    const span = max(U.y1.sub(U.y0), 1e-3);
    const sDown = q.y.sub(U.y0).div(span).clamp(0, 1);
    const sEdge = N.distTex.sample(q).r; // 0 kenar → 1 en iç (normalize)
    const s = select(U.dir.lessThan(0.5), sDown, select(U.dir.lessThan(1.5), oneMinus(sDown), sEdge));

    // --- İlerleme: power1.out (gsap) = 1 - (1-x)^2 ---
    const x = U.phaseT.div(U.duration).clamp(0, 1);
    const progress = oneMinus(oneMinus(x).mul(oneMinus(x)));
    const running = U.phaseT.greaterThanEqual(0).and(U.phaseT.lessThanEqual(U.duration));

    // Codrops: flow = 1 - smoothstep(0, 0.02, |depth - uProgress|)
    const flow = oneMinus(smoothstep(0, U.bandWidth, abs(s.sub(progress)))).mul(select(running, float(1), float(0)));

    // --- Desen (en-boy düzeltilmiş uv; Codrops tUv = (uv.x * aspect, uv.y)) ---
    const tUv = vec2(q.x.mul(N.camAspect), q.y);
    // effect1: nokta + hücre gürültüsü parlaklığı
    const tiledD = mod(tUv.mul(U.dotTiling), 2.0).sub(1.0);
    const bright = mx_cell_noise_float(tUv.mul(U.dotTiling).div(2));
    const dots = smoothstep(0.5, 0.49, tiledD.length()).mul(bright);
    // effect3: sdCross
    const tiledC = mod(tUv.mul(U.crossTiling), 2.0).sub(1.0);
    const cross = oneMinus(smoothstep(0.0, 0.02, sdCross(tiledC, vec2(0.3, 0.02), float(0))));
    const patternV = select(U.pattern.lessThan(0.5), dots, cross);

    const band = U.color.mul(patternV.mul(flow).mul(U.bandGain).add(flow.pow(6).mul(U.lineGain)));

    // --- Bandın arkasında sönen ızgara ---
    // s noktasından bandın geçtiği an: power1.out tersi x = 1 - sqrt(1 - s)
    const tPass = oneMinus(sqrt(oneMinus(s).max(0))).mul(U.duration);
    // Döngüde önceki taramanın izi de sürsün (yeni tarama başlayınca iz kesilmesin): age2 = bir döngü öncesi
    const fade = (age) => select(age.greaterThan(0).and(U.trail.greaterThan(1e-3)), exp(age.negate().div(max(U.trail, 1e-3))), float(0));
    const trailK = max(fade(U.phaseT.sub(tPass)), fade(U.phaseT.add(U.cycle).sub(tPass)));
    const g = tUv.mul(U.gridDensity);
    const gf = abs(fract(g).sub(0.5));
    const grid = smoothstep(oneMinus(U.gridLine.mul(2)).mul(0.5), 0.5, max(gf.x, gf.y));
    // çizgiler boyunca akan darbeler (hücre başına rastgele faz)
    const cell = floor(g);
    const pulse = smoothstep(0.85, 1.0, fract(g.y.mul(0.25).add(time.mul(U.pulseSpeed)).add(mx_cell_noise_float(vec2(cell.x, 3.7)))));
    const gridL = grid.mul(one.add(pulse.mul(U.pulseGain)));
    const trailLight = U.gridColor.mul(gridL.mul(trailK).mul(U.gridGain));

    const light = band.add(trailLight).mul(body);

    let phaseT = -1e3;
    const bb = { y0: 0, y1: 1, init: false };

    return {
      params,
      light,
      objects: [],
      applyParams() {
        for (const key of Object.keys(U)) {
          const v = params[key];
          if (v === undefined) continue;
          if (U[key].value instanceof THREE.Color) U[key].value.set(v);
          else U[key].value = v;
        }
        U.dir.value = DIRS[params.direction] ?? 0;
        U.pattern.value = params.pattern === 'cross' ? 1 : 0;
      },
      update({ dt }) {
        kit.update();
        // Gövde kutusu (EMA): tarama gövdenin tepesinden ayağına
        const b = ctx.store.bbox;
        if (!b.empty) {
          const a = bb.init ? params.bboxSmooth : 1;
          bb.y0 += (b.y0 - bb.y0) * a;
          bb.y1 += (b.y1 - bb.y1) * a;
          bb.init = true;
        }
        U.y0.value = bb.y0;
        U.y1.value = bb.y1;
        // Zaman: döngüde süre + bekleme, tekte yalnızca tetiklenince
        if (params.mode === 'loop') {
          if (phaseT < 0) phaseT = 0;
          phaseT += dt;
          if (phaseT > params.duration + params.pause) phaseT = 0;
        } else if (phaseT > -1e2) {
          phaseT += dt;
          if (phaseT > params.duration + params.trail * 6) phaseT = -1e3;
        }
        U.phaseT.value = phaseT;
        U.cycle.value = params.mode === 'loop' ? params.duration + params.pause : 1e4;
      },
      trigger() {
        phaseT = 0;
      },
      reset() {
        phaseT = -1e3;
      },
      phase: () => (phaseT >= 0 && phaseT <= params.duration ? 'TARAMA' : params.mode === 'loop' ? 'BEKLEME' : 'HAZIR'),
      stats: () => [{ label: 'Tarama', value: `${params.duration.toFixed(1)} s`, sub: scanDirections.find((d) => d.value === params.direction)?.label ?? '' }],
      dispose() {},
    };
  },
};
