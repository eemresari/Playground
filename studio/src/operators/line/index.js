// line: dalgalı çizgi (kind: 'object'). Kendi şerit (ribbon) geometrisi + MeshBasicNodeMaterial; dalga ve kalınlık
// GPU'da (positionNode), CPU yalnız faz biriktirir ve uniform yazar. Line2 seçilmedi: NoBlending, opaklık karışmaz.
// Kurallar ve sözleşme: operators/README.md. Yüz koruma ve siyah zemin platformdadır; bu dosya yalnız kendi
// nesnesini çizer ve materyal opaklığını ctx.opacity ile çarpar.

import * as THREE from 'three/webgpu';
import { uniform, positionGeometry, vec2, vec3, sin, cos, smoothstep, mul, add, sub, div, max } from 'three/tsl';
import { lineConfig as C } from './config.js';
import { createRibbonGeometry, advancePhase } from './ribbon.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export default {
  id: 'line',
  kind: 'object',
  name: 'Çizgi',
  description: 'Dalgalı, kalınlığı ayarlanan çizgi.',
  tags: ['temel', 'çizgi'],
  category: 'Geometri',
  thumbnail,
  order: C.order,

  params: {
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    length: { type: 'number', ...C.ranges.length, default: C.defaults.length, label: 'Uzunluk', group: 'temel', bindable: true },
    thickness: { type: 'number', ...C.ranges.thickness, default: C.defaults.thickness, label: 'Kalınlık', group: 'temel', bindable: true },
    color: { type: 'color', default: C.defaults.color, label: 'Renk', group: 'temel' },
    amplitude: { type: 'number', ...C.ranges.amplitude, default: C.defaults.amplitude, label: 'Dalga yüksekliği', group: 'temel', bindable: true },
    waves: { type: 'number', ...C.ranges.waves, default: C.defaults.waves, label: 'Dalga sayısı', group: 'temel', bindable: true },
    speed: { type: 'number', ...C.ranges.speed, default: C.defaults.speed, unit: 'Hz', label: 'Hız', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'gelismis', bindable: true },
  },

  // Düzenle görünümü (ADR-0029): sürükle, döndür, uzunluk tutamacı
  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'length' } },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const geometry = createRibbonGeometry(C.segments);

    // GPU: yerel konum = (u - 0,5) x uzunluk, yanlara kalınlık / 2 (dalga eğiminin normali boyunca)
    const uLength = uniform(C.defaults.length);
    const uThickness = uniform(C.defaults.thickness);
    const uAmplitude = uniform(C.defaults.amplitude);
    const uWaves = uniform(C.defaults.waves);
    const uPhase = uniform(0); // tur (0..1)
    const u = positionGeometry.x;
    const side = positionGeometry.y;
    const amp = mul(uAmplitude, smoothstep(0, C.flatBelowWaves, uWaves)); // waves 0 → düz, süreksizlik yok
    const ang = mul(add(mul(uWaves, u), uPhase), TAU);
    const slope = div(mul(mul(amp, uWaves), mul(cos(ang), TAU)), max(uLength, 1e-6));
    const normal = vec2(slope.negate(), 1).normalize();
    const centre = vec2(mul(sub(u, 0.5), uLength), mul(amp, sin(ang)));
    const local = centre.add(normal.mul(mul(side, uThickness).mul(0.5)));

    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    material.positionNode = vec3(local, 0);
    // Katman opaklığı (düğüm opacity × enabled) materyal opaklığıyla çarpılır (ADR-0018 §3)
    if (ctx.opacity) material.opacityNode = ctx.opacity;

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; // köşeler GPU'da kayar; sınır küresi geçersiz

    let phase = 0;
    let speed = C.defaults.speed;
    const size = { w: C.defaults.length, h: C.defaults.thickness }; // bounds() için

    return {
      objects: [mesh],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('x') || has('y')) mesh.position.set(params.x, params.y, 0);
        if (has('rotation')) mesh.rotation.z = params.rotation * DEG;
        if (has('color')) material.color.set(params.color);
        if (has('length')) uLength.value = size.w = params.length;
        if (has('thickness')) uThickness.value = size.h = params.thickness;
        if (has('amplitude')) uAmplitude.value = params.amplitude;
        if (has('waves')) uWaves.value = params.waves;
        if (has('speed')) speed = params.speed;
      },

      update({ dt }) {
        if (speed === 0) return;
        phase = advancePhase(phase, speed, dt);
        uPhase.value = phase;
      },

      /** Test/stats: biriken faz (tur). */
      stats: () => [{ label: 'Faz', value: phase.toFixed(3) }],

      /** Düzenle sınırı (ADR-0029): w = uzunluk, h = görünür kalınlık (dalga genliği hariç). */
      bounds: () => ({ w: size.w, h: size.h }),

      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
  },
};
