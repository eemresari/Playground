// _template: yeni operatör iskeleti (kind: 'object'). Kopyala: operators/<yeniId>/ (klasör adı "_" ile başlamasın),
// id'yi klasör adıyla aynı yap. "_" ile başlayan klasörler kütüphaneye girmez. Kurallar: operators/README.md.

import * as THREE from 'three/webgpu';
import { templateConfig as C } from './config.js';

export default {
  id: 'template', // klasör adı = id; sonradan değiştirme
  kind: 'object',
  name: 'Şablon',
  description: 'Düz renkli bir kare çizen örnek operatör.',
  tags: ['örnek'],
  category: 'Stilize', // isteğe bağlı; validate.js CATEGORIES'ten biri (kütüphane panelinde gruplama)
  order: C.order,

  // İsteğe bağlı (ADR-0029): Düzenle görünümünde sürükle/boyutlandır. Tüm anahtarlar aşağıdaki `number` parametreler olmalı.
  // pos: konum anahtarları; rotation: derece anahtarı ya da null; size: { w?, h? } ya da tek { s } (bu şablon: tek boyut).
  // Konum parametresi yoksa `edit`'i hiç yazma. Yalnız boyut anahtarından türetilemeyen sınır için `bounds()` ekle (create dönüşü).
  // edit: { pos: ['x', 'y'], rotation: null, size: { s: 'size' } },

  // Tek kaynak: şema, varsayılan, Inspector, bağlanabilirlik. `opacity` platformdadır, tanımlama.
  params: {
    size: { type: 'number', min: C.size.min, max: C.size.max, step: C.size.step, default: C.size.default, label: 'Boyut', group: 'temel', bindable: true },
    color: { type: 'color', default: C.color, label: 'Renk', group: 'temel' },
  },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
    material.opacityNode = ctx.opacity; // KURAL: materyal opaklığı katman opaklığıyla çarpılır
    const mesh = new THREE.Mesh(geometry, material);

    return {
      objects: [mesh], // projektör uzayı: dikey [-1, 1], yatay [-outAspect, outAspect]
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('size')) mesh.scale.set(params.size, params.size, 1);
        if (has('color')) material.color.set(params.color);
      },
      update(/* { dt, now, outAspect } */) {},
      // İsteğe bağlı (ADR-0029): { w, h } dünya birimi, döndürmeden önce, (x, y) merkezli, sonlu pozitif; dispose sonrası fırlatma.
      // bounds: () => ({ w: size, h: size }),
      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
  },
};
