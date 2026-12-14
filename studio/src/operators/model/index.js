// model: 3D model (kind: 'object'). GLB varlığı (ADR-0020; Draco/Meshopt çözücüleri ctx.assets'te) `size` yüksekliğine
// ölçeklenir, merkezi düğüm konumundadır; X/Y dönüşü + ekran düzlemi (Z, `rotation`) dönüşü + sürekli dönüş (`spin`). Operatör URL üretmez; sahne
// ctx.assets.gltf'ten gelir (ayrıştırma paylaşımlı, klonun materyalleri düğüme özel), `release` edilir.
// Işık: DirectionalLight + HemisphereLight YALNIZ bu modelin materyallerine kapsanır (material.lightsNode, ışıklar
// sahneye eklenmez): sahne geneli ışık yok, diğer nesneler etkilenmez; zemine ışık eklenmez (ADR-0006).
// Kurallar ve sözleşme: operators/README.md. Yüz koruma ve siyah zemin platformdadır; bu dosya yalnız kendi
// nesnesini çizer ve materyal opaklığını ctx.opacity ile çarpar.

import * as THREE from 'three/webgpu';
import { lights } from 'three/tsl';
import { modelConfig as C } from './config.js';
import { fitUnit, projectExtent } from './fit.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** Object3D ağacının geometri ve materyalini bırakır (yer tutucu; yalnız kendi ürettiği nesne). */
function disposeTree(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose?.();
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose?.();
  });
}

export default {
  id: 'model',
  kind: 'object',
  name: '3D model',
  description: 'GLB 3D model; ışıklı, döndürülebilir.',
  tags: ['temel', '3d', 'model', 'glb'],
  category: 'Geometri',
  thumbnail,
  order: C.order,

  /**
   * Düzenle görünümü (ADR-0029 §2.6): konum x/y, boyut `size` (tek ölçek `s`), döndürme = ekran düzlemi `rotation` (Z).
   * X/Y dönüşü (rotX/rotY) modelin kendi eksenindedir; Z kök grupta en dışta uygulanır (Rz·Rx·Ry), bu yüzden bounds()
   * döndürmesiz (Z öncesi) izdüşüm kutusudur ve Düzenle modeli `rotation`'ı ayrıca uygular.
   */
  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'size' } },

  params: {
    src: { type: 'asset', accept: C.accept, label: 'Dosya', group: 'temel' },
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    size: { type: 'number', ...C.ranges.size, default: C.defaults.size, label: 'Boyut', group: 'temel', bindable: true },
    rotX: { type: 'number', ...C.ranges.rotX, default: C.defaults.rotX, unit: '°', label: 'Dönüş X', group: 'temel', bindable: true },
    rotY: { type: 'number', ...C.ranges.rotY, default: C.defaults.rotY, unit: '°', label: 'Dönüş Y', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Dönüş Z (düzlem)', group: 'temel', bindable: true },
    spin: { type: 'number', ...C.ranges.spin, default: C.defaults.spin, unit: '°/sn', label: 'Dönüş hızı', group: 'temel', bindable: true },
    light: { type: 'number', ...C.ranges.light, default: C.defaults.light, label: 'Işık', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    // Işıklar sahnede değil: matrixWorld'ü bir kez elle yazılır (sabit dünya yönü; model altında döner). Düğümler
    // `material.lightsNode` üzerinden yalnız bu modelin materyallerine uygulanır.
    const L = C.lights;
    const dirLight = new THREE.DirectionalLight(L.directional.color, 0);
    dirLight.position.set(...L.directional.position);
    dirLight.updateMatrixWorld(true);
    dirLight.target.updateMatrixWorld(true);
    const hemiLight = new THREE.HemisphereLight(L.hemisphere.sky, L.hemisphere.ground, 0);
    hemiLight.position.set(0, 1, 0);
    hemiLight.updateMatrixWorld(true);
    const lightsNode = lights([dirLight, hemiLight]);

    const root = new THREE.Group(); // konum
    const rot = new THREE.Group(); // X/Y dönüşü (merkez etrafında)
    const fit = new THREE.Group(); // `size`'a ölçek
    const holder = new THREE.Group(); // merkezi orijine alan öteleme
    root.add(rot);
    rot.add(fit);
    fit.add(holder);

    let size = C.defaults.size;
    let rotY = 0; // derece (parametre)
    let spinSpeed = 0; // derece/sn
    let spinAngle = 0; // radyan, birikim
    let dims = null; // yüklü modelin 1 birim yüksekliğe ölçeklenmiş kutu boyutu [dx, dy, dz] (model uzayı)
    let rotXDeg = 0;
    let boundsKey = '';
    let boundsCache = { w: size, h: size };
    let unit = 1; // yüklü modelin 1 birim yüksekliğe ölçeği
    let token = 0; // her src isteğinde artar: geç gelen eski söz yok sayılır
    let held = '';
    let scene = null;
    let materials = [];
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
      const w = size * C.placeholderAspect;
      const key = `${w}x${size}`;
      if (placeholder && key === placeholderKey) return;
      clearPlaceholder();
      placeholder = ctx.assets.placeholder({ width: w, height: size });
      placeholderKey = key;
      root.add(placeholder);
    }

    function applyScale() {
      fit.scale.setScalar(size * unit);
      if (placeholder) showPlaceholder();
    }

    function applyRotY() {
      rot.rotation.y = rotY * DEG + spinAngle;
    }

    function clearModel() {
      if (!scene) return;
      holder.remove(scene);
      for (const m of materials) m.dispose(); // düğüme özel klon; geometri/doku ctx.assets'in (paylaşımlı)
      materials = [];
      scene = null;
      dims = null;
      rot.visible = true;
    }

    function fail(err) {
      console.warn(`[model] varlık yüklenemedi: ${err?.message ?? err}`);
      clearModel();
      rot.visible = false;
      showPlaceholder();
    }

    function adopt(res) {
      const sc = res.scene;
      sc.updateMatrixWorld(true); // henüz ebeveyni yok: matrixWorld = kendi yerel dönüşümü
      const box = new THREE.Box3().setFromObject(sc);
      const f = fitUnit(box.isEmpty() ? null : box, C.minExtent);
      if (!f.ok) throw new Error('model boş (sınırlayıcı kutu yok)');
      materials = [];
      sc.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false; // ortografik kamera, tek model: kırpma kazancı yok
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (!m || materials.includes(m)) continue;
          m.lightsNode = lightsNode; // ışık yalnız bu modele (sahne geneli değil)
          m.transparent = true; // NodeMaterial opak materyalde alfayı 1'e sabitler; opaklık çarpanı için şart
          if (m.opacityNode == null) m.opacityNode = ctx.opacity; // ctx.assets çarpmadıysa katman opaklığı
          m.needsUpdate = true;
          materials.push(m);
        }
      });
      unit = f.unit;
      dims = [(box.max.x - box.min.x) * f.unit, (box.max.y - box.min.y) * f.unit, (box.max.z - box.min.z) * f.unit];
      holder.position.set(-f.center[0], -f.center[1], -f.center[2]);
      holder.add(sc);
      scene = sc;
      rot.visible = true;
      clearPlaceholder();
      applyScale();
    }

    function request(id) {
      token += 1;
      const mine = token;
      // Eski isteği bırak: çözülmemişse ctx.assets sonuç gelince kendisi bırakır (sızıntı yok)
      if (held) {
        ctx.assets.release(held);
        held = '';
      }
      clearModel();
      if (!id) {
        rot.visible = false;
        showPlaceholder();
        return;
      }
      rot.visible = false;
      clearPlaceholder(); // yüklenirken ne yer tutucu ne model
      held = id;
      ctx.assets.gltf(id).then(
        (res) => {
          if (disposed || mine !== token) return; // eski söz: değişimde zaten release edildi
          try {
            adopt(res);
          } catch (err) {
            // Yüklendi ama kullanılamadı (örn. boş model): durum error/decode, kira bırakılır
            if (held) {
              if (typeof ctx.assets.fail === 'function') ctx.assets.fail(held, err);
              else ctx.assets.release(held);
            }
            held = '';
            fail(err);
          }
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

    rot.visible = false;

    return {
      objects: [root],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('x') || has('y')) root.position.set(params.x, params.y, 0);
        if (has('rotation')) root.rotation.z = params.rotation * DEG;
        if (has('rotX')) {
          rotXDeg = params.rotX;
          rot.rotation.x = rotXDeg * DEG;
        }
        if (has('rotY')) {
          rotY = params.rotY;
          applyRotY();
        }
        if (has('spin')) spinSpeed = params.spin;
        if (has('light')) {
          dirLight.intensity = params.light * L.directional.ratio;
          hemiLight.intensity = params.light * L.hemisphere.ratio;
        }
        if (has('size')) {
          size = params.size;
          applyScale();
        }
        if (has('src')) request(params.src); // x/y/size/dönüş değişimi yeniden yükleme yapmaz
      },

      update({ dt }) {
        if (spinSpeed === 0 || !scene) return;
        spinAngle = (spinAngle + spinSpeed * DEG * dt) % TAU;
        applyRotY();
      },

      /**
       * Düzenle sınırı (dünya birimi, merkezli): modelin sınırlayıcı kutusunun X/Y dönüşüyle ekran düzlemine izdüşümü
       * (yüklenmemişken yer tutucu ölçüsü: size·placeholderAspect x size). Anahtar (size, dönüş) değişmedikçe yeniden hesaplanmaz.
       */
      bounds() {
        const ry = rot.rotation.y;
        const key = `${scene && dims ? 1 : 0}|${size}|${rotXDeg}|${ry}`;
        if (key !== boundsKey) {
          boundsKey = key;
          const e = scene && dims ? projectExtent(dims, rot.rotation.x, ry) : null;
          const min = C.bounds.min;
          boundsCache = e ? { w: Math.max(e.w * size, min), h: Math.max(e.h * size, min) } : { w: Math.max(size * C.placeholderAspect, min), h: Math.max(size, min) };
        }
        return boundsCache;
      },

      stats: () => [{ label: 'Model', value: scene ? 'ok' : held ? 'yükleniyor' : placeholder ? 'yer tutucu' : '-' }],

      dispose() {
        disposed = true;
        token += 1;
        if (held) {
          ctx.assets.release(held);
          held = '';
        }
        clearModel();
        clearPlaceholder();
        dirLight.dispose?.();
        hemiLight.dispose?.();
      },
    };
  },
};
