// lissajous: ses dalgasından XY (vektörskop benzeri) şerit (kind: 'object', needs: ['audio']).
// Mono: `raw().wave` tek kanaldır (ADR-0028), x = s[i], y = s[i + gecikme]; tek sinüs = daire/elips. Geometri CPU'da,
// tek dinamik şerit mesh (maxPoints için bir kez ayrılır, nokta sayısı setDrawRange). Ses yoksa nesne gizlenir.
// Opaklık ctx.opacity ile çarpılır; ışık/clearColor yok; yüz koruma platformdadır. Sözleşme: operators/README.md.

import * as THREE from 'three/webgpu';
import { lissajousConfig as C } from './config.js';
import { lissajousIndices, lissajousVertexCount, fillLissajous } from './layout.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;

export default {
  id: 'lissajous',
  kind: 'object',
  name: 'Lissajous',
  description: 'Ses dalgasını gecikmeli XY şeridi olarak çizer.',
  tags: ['ses', 'görselleştirici', 'xy'],
  category: 'Visualizer',
  thumbnail,
  order: C.order,
  needs: ['audio'],

  params: {
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    boyut: { type: 'number', ...C.ranges.boyut, default: C.defaults.boyut, label: 'Boyut', group: 'temel', bindable: true },
    renk: { type: 'color', default: C.defaults.renk, label: 'Renk', group: 'temel' },
    kazanc: { type: 'number', ...C.ranges.kazanc, default: C.defaults.kazanc, label: 'Kazanç', group: 'temel', bindable: true },
    gecikme: { type: 'number', ...C.ranges.gecikme, default: C.defaults.gecikme, unit: 'örnek', label: 'Gecikme', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'temel', bindable: true },
    kalinlik: { type: 'number', ...C.ranges.kalinlik, default: C.defaults.kalinlik, label: 'Kalınlık', group: 'gelismis', bindable: true },
    nokta: { type: 'number', ...C.ranges.nokta, default: C.defaults.nokta, label: 'Nokta', group: 'gelismis', bindable: true },
  },

  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'boyut' } },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const positions = new Float32Array(lissajousVertexCount(C.maxPoints) * 3);
    const attr = new THREE.BufferAttribute(positions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', attr);
    geometry.setIndex(new THREE.BufferAttribute(lissajousIndices(C.maxPoints), 1));

    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    // Katman opaklığı (düğüm opacity x enabled) materyal opaklığıyla çarpılır (ADR-0018 §3)
    if (ctx.opacity) material.opacityNode = ctx.opacity;

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; // köşeler CPU'da kayar; sınır küresi güncel değil
    mesh.visible = false; // ses gelene dek gizli

    const p = { ...C.defaults, maxPoints: C.maxPoints }; // kalıcı argüman nesnesi (kare başı yeni nesne yok)
    let live = false;
    let sampleRate = 0;

    const readRaw = () => {
      const a = ctx.inputs?.audio;
      return a && typeof a.raw === 'function' ? a.raw() : null;
    };

    const inst = {
      objects: [mesh],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of Object.keys(C.defaults)) if (has(k) && params[k] !== undefined) p[k] = params[k];
        if (has('x') || has('y')) mesh.position.set(p.x, p.y, 0);
        if (has('rotation')) mesh.rotation.z = p.rotation * DEG;
        if (has('renk')) material.color.set(p.renk);
      },

      update() {
        const raw = readRaw();
        live = !!raw;
        sampleRate = raw ? raw.sampleRate : 0;
        mesh.visible = live;
        if (!raw) return;
        const count = fillLissajous(positions, raw.wave, p);
        geometry.setDrawRange(0, Math.max(0, count / 2 - 1) * 6);
        attr.needsUpdate = true;
      },

      stats: () => [
        { label: 'Ses', value: live ? 'çalışıyor' : 'kapalı' },
        ...(live ? [{ label: 'Örnekleme', value: `${(sampleRate / 1000).toFixed(1)} kHz` }] : []),
      ],

      bounds() {
        const s = Math.max(Number.isFinite(p.boyut) ? p.boyut : 0, 1e-6);
        return { w: s, h: s };
      },

      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
    inst.setParams(p);
    return inst;
  },
};
