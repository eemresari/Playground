// shape: düz renkli dikdörtgen / elips (kind: 'object'). F5'in ilk operatörü; F6 anahtar ekleyerek genişletir,
// adını değiştirmez. Kurallar ve sözleşme: operators/README.md.
// Yüz koruma ve siyah zemin platformdadır (güvenlik bileşimi); bu dosya yalnız kendi nesnesini çizer ve
// materyal opaklığını ctx.opacity ile çarpar.

import * as THREE from 'three/webgpu';
import { shapeConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;

export default {
  id: 'shape',
  kind: 'object',
  name: 'Şekil',
  description: 'Düz renkli dikdörtgen ya da elips.',
  tags: ['temel', 'şekil'],
  category: 'Geometri',
  thumbnail,
  order: C.order,

  params: {
    form: { type: 'enum', options: C.forms, default: C.defaults.form, label: 'Biçim', group: 'temel' },
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    width: { type: 'number', ...C.ranges.width, default: C.defaults.width, label: 'Genişlik', group: 'temel', bindable: true },
    height: { type: 'number', ...C.ranges.height, default: C.defaults.height, label: 'Yükseklik', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'temel', bindable: true },
    color: { type: 'color', default: C.defaults.color, label: 'Renk', group: 'temel' },
  },

  // Düzenle görünümü (ADR-0029): sürükle, döndür, genişlik/yükseklik tutamaçları
  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'width', h: 'height' } },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const geometries = {
      rect: new THREE.PlaneGeometry(1, 1),
      ellipse: new THREE.CircleGeometry(0.5, C.ellipseSegments),
    };
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // Katman opaklığı (düğüm opacity × enabled) materyal opaklığıyla çarpılır (ADR-0018 §3)
    if (ctx.opacity) material.opacityNode = ctx.opacity;

    const mesh = new THREE.Mesh(geometries.rect, material);
    mesh.frustumCulled = false;
    const size = { w: C.defaults.width, h: C.defaults.height }; // bounds() için (dispose sonrası da okunur)

    return {
      objects: [mesh],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('form') && Object.hasOwn(geometries, params.form)) mesh.geometry = geometries[params.form];
        if (has('x') || has('y')) mesh.position.set(params.x, params.y, 0);
        if (has('width') || has('height')) {
          mesh.scale.set(params.width, params.height, 1);
          size.w = params.width;
          size.h = params.height;
        }
        if (has('rotation')) mesh.rotation.z = params.rotation * DEG;
        if (has('color')) material.color.set(params.color);
      },

      /** Düzenle sınırı (ADR-0029): dünya birimi, döndürmeden önce, (x, y) merkezli. */
      bounds: () => ({ w: size.w, h: size.h }),

      dispose() {
        geometries.rect.dispose();
        geometries.ellipse.dispose();
        material.dispose();
      },
    };
  },
};
