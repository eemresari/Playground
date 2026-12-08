// image: görsel (kind: 'object'). PNG/JPEG/WebP varlığı (ADR-0020) düzlem olarak çizer; genişlik = yükseklik x en-boy.
// Varlık ctx.assets.texture ile gelir (paylaşımlı doku; operatör URL üretmez, dokuyu dispose etmez, `release` eder).
// Varlık yok / eksik / çözülemez ise ctx.assets.placeholder çizilir (ADR-0020 §10).
// Kurallar ve sözleşme: operators/README.md. Yüz koruma ve siyah zemin platformdadır; bu dosya yalnız kendi
// nesnesini çizer ve materyal opaklığını ctx.opacity ile çarpar (doku alfası colorNode'dan gelir, bir kez çarpılır).

import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { imageConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;

/** Object3D ağacının geometri ve materyalini bırakır (yer tutucu). */
function disposeTree(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose?.();
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose?.();
  });
}

export default {
  id: 'image',
  kind: 'object',
  name: 'Görsel',
  description: 'PNG, JPEG ya da WebP görsel.',
  tags: ['temel', 'görsel', 'resim', 'görüntü'],
  category: 'Geometri',
  thumbnail,
  order: C.order,

  /** Düzenle görünümü (ADR-0029 §2.6): konum x/y, boyut yalnız yükseklik (genişlik en-boydan), döndürme `rotation`. */
  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { h: 'height' } },

  /** Beden maskesi kaynağı olabilir (ADR-0027): maske bu görselin alfasından (`src` varlığı) üretilir. */
  maskSource: { asset: 'src' },

  params: {
    src: { type: 'asset', accept: C.accept, label: 'Dosya', group: 'temel' },
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    height: { type: 'number', ...C.ranges.height, default: C.defaults.height, label: 'Yükseklik', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    // Katman opaklığı materyal opaklığıyla çarpılır (ADR-0018 §3). Doku alfası colorNode'dan gelir
    // (NodeMaterial: diffuse.a = colorNode.a x opacityNode); opacityNode'a ayrıca doku alfası eklenmez (karesi olurdu).
    material.opacityNode = ctx.opacity;

    const root = new THREE.Group(); // konum + döndürme
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    root.add(mesh);

    let height = C.defaults.height;
    let aspect = C.placeholderAspect; // yüklenince görselin en-boy oranı
    let token = 0; // her src isteğinde artar: geç gelen eski söz yok sayılır
    let held = ''; // ctx.assets'ten tutulan kimlik ('' = yok); dispose/değişimde release edilir
    let loaded = false;
    let placeholder = null;
    let placeholderKey = '';
    let disposed = false;

    function clearPlaceholder() {
      if (!placeholder) return;
      root.remove(placeholder);
      disposeTree(placeholder);
      placeholder = null;
      placeholderKey = '';
    }

    function showPlaceholder() {
      const w = height * C.placeholderAspect;
      const key = `${w}x${height}`;
      if (placeholder && key === placeholderKey) return;
      clearPlaceholder();
      placeholder = ctx.assets.placeholder({ width: w, height });
      placeholderKey = key;
      root.add(placeholder);
    }

    function layout() {
      mesh.scale.set(height * aspect, height, 1);
      if (placeholder) showPlaceholder();
    }

    function fail(err) {
      console.warn(`[görsel] varlık yüklenemedi: ${err?.message ?? err}`);
      loaded = false;
      mesh.visible = false;
      showPlaceholder();
    }

    function request(id) {
      token += 1;
      const mine = token;
      // Eski isteği bırak: çözülmemişse ctx.assets sonuç gelince kendisi bırakır (sızıntı yok)
      if (held) {
        ctx.assets.release(held);
        held = '';
      }
      loaded = false;
      mesh.visible = false;
      if (!id) {
        showPlaceholder();
        return;
      }
      clearPlaceholder(); // yüklenirken ne yer tutucu ne görsel
      held = id;
      ctx.assets.texture(id).then(
        (res) => {
          if (disposed || mine !== token) return; // eski söz: değişimde zaten release edildi
          const node = texture(res.texture);
          material.colorNode = node;
          material.needsUpdate = true;
          aspect = res.width > 0 && res.height > 0 ? res.width / res.height : C.placeholderAspect;
          loaded = true;
          mesh.visible = true;
          layout();
        },
        (err) => {
          if (disposed || mine !== token) return;
          // Başarısız istek de release ile kapanır (sarmalayıcı durumu kalıcı tutar; '' olunca null)
          if (held) ctx.assets.release(held);
          held = '';
          fail(err);
        },
      );
    }

    return {
      objects: [root],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('x') || has('y')) root.position.set(params.x, params.y, 0);
        if (has('rotation')) root.rotation.z = params.rotation * DEG;
        if (has('height')) {
          height = params.height;
          layout();
        }
        if (has('src')) request(params.src); // x/y/height değişimi yeniden yükleme yapmaz
      },

      /** Düzenle sınırı (dünya birimi, döndürmeden önce, (x,y) merkezli): genişlik = yükseklik x en-boy (yüklenmemişken yer tutucu oranı). */
      bounds: () => ({ w: height * aspect, h: height }),

      stats: () => [{ label: 'Görsel', value: loaded ? 'ok' : held ? 'yükleniyor' : placeholder ? 'yer tutucu' : '-' }],

      dispose() {
        disposed = true;
        token += 1;
        if (held) {
          ctx.assets.release(held);
          held = '';
        }
        clearPlaceholder();
        geometry.dispose();
        material.dispose(); // doku paylaşımlı: ctx.assets'in
      },
    };
  },
};
