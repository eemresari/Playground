// fxLayers.js: nesneye özel (hedefli) efekt katmanları (ADR-0042 §3-§4; F19b1 E3). Saf platform modülü: renderer, program ve TSL'ye
// bağlıdır; graph/bridge/safety'yi bilmez. Köprü katman kümesini (`setLayers`) ve grupların hangi sahnede olacağını (`sceneOf`) yönetir.
//
// Her katman (hedef kümesi): kendi sahnesi + program hedefiyle aynı seçenekte (HalfFloat + depthBuffer) render hedefi + o hedefe bağlı
// `createFx` zinciri (fx.js; halkalar katman hedefinde biter) + toplamsal bileşim quad'ı. Ara hedef çifti (pingpong) TÜM katmanlar ve
// tüm-çıktı zinciri arasında paylaşılır (sıralı kullanım; bellek ADR-0042 §5): `createFxPingpong`.
//
// Çizim (`render`): katman sahnesi → katman hedefi → katman fx → bileşim (screen) → program hedefi. Bileşim `src + dst·(1−src)`
// (blendSrc One, blendDst OneMinusSrcColor): dst'yi silmez ve [0,1] dışına taşan toplamı yapmaz. `autoClear` YALNIZ quad çizimi süresince
// kapanır, `finally` ile geri yüklenir (kapalı kalırsa sonraki kare/geçişler silinmez). Hedefli fx yokken hiçbir hedef/geçiş kurulmaz.
// Yüz koruma ve zemin bu modülden SONRA (safety.js) gelir; burada dokunulmaz.

import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { createFx, fxTargetType } from './fx.js';

/**
 * Paylaşımlı fx ara hedef çifti (program boyutu). Tembel: `pair` ilk erişimde yaratılır.
 * @param {{ config: object, program: { width: number, height: number } }} o
 */
export function createFxPingpong({ config, program }) {
  let pair = null;
  return {
    get pair() {
      pair ??= [0, 1].map(
        () => new THREE.RenderTarget(program.width, program.height, { type: fxTargetType(config.fx.targetType), depthBuffer: false }),
      );
      return pair;
    },
    /** Kurulu ara hedef sayısı (teşhis; çift hiç yaratılmadı ya da bırakıldıysa 0). */
    get count() {
      return pair ? pair.length : 0;
    },
    setSize(w, h) {
      pair?.forEach((rt) => rt.setSize(w, h));
    },
    /** Çifti bırakır; sonraki `pair` erişimi yenisini yaratır (sahibi: kimse kullanmıyorken çağırır). */
    dispose() {
      pair?.forEach((rt) => rt.dispose());
      pair = null;
    },
  };
}

/** Katman bileşim materyali: screen (`src + dst·(1−src)`), dst alfası korunur. */
function compositeOf(layerRT) {
  const material = new THREE.NodeMaterial();
  material.name = 'FXLayerComposite';
  material.fragmentNode = texture(layerRT.texture);
  material.depthTest = false;
  material.depthWrite = false;
  material.transparent = true;
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.OneMinusSrcColorFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneFactor;
  return { material, quad: new THREE.QuadMesh(material) };
}

/**
 * @param {object} o
 * @param {object} o.config platform config (`fx`)
 * @param {{ target: THREE.RenderTarget, width: number, height: number, camera?: object }} o.program program hedefi (bileşim hedefi, boyut kaynağı)
 * @param {{ pair: THREE.RenderTarget[], setSize(w: number, h: number): void }} o.pingpong paylaşımlı ara hedef çifti
 * @param {() => number} [o.now] saniye saati (fx `env.time`)
 */
export function createFxLayers({ config, program, pingpong, now }) {
  /** @type {{ key: string, rt: THREE.RenderTarget, scene: THREE.Scene, fx: ReturnType<typeof createFx>, comp: { material: object, quad: object } }[]} */
  let layers = [];
  let disposed = false;
  const warned = new Set();

  function make(key) {
    const rt = new THREE.RenderTarget(program.width, program.height, { type: THREE.HalfFloatType, depthBuffer: true });
    // fx.js'e verilen program: katman hedefi (girdi/çıktı), boyut her kare program'dan okunur
    const layerProgram = {
      get target() {
        return rt;
      },
      get width() {
        return program.width;
      },
      get height() {
        return program.height;
      },
    };
    const fx = createFx({ config, program: layerProgram, pingpong: () => pingpong.pair, ...(now ? { now } : {}) });
    return { key, rt, scene: new THREE.Scene(), fx, comp: compositeOf(rt) };
  }

  function release(layer) {
    layer.fx.dispose();
    layer.comp.material.dispose();
    layer.rt.dispose();
    layer.scene.clear();
  }

  return {
    /**
     * Katman kümesini ayarlar (sıra = bileşim sırası). Aynı anahtar korunur (hedef/fx yeniden kurulmaz); yeni anahtar kurulur,
     * listede olmayan bırakılır. `items`: fx.js `setChain` öğeleri. Boş liste tüm katmanları bırakır (null durumuna döner).
     * @param {{ key: string, items: object[] }[]} specs
     */
    setLayers(specs) {
      if (disposed) return;
      const old = new Map(layers.map((l) => [l.key, l]));
      layers = specs.map((s) => {
        const layer = old.get(s.key) ?? make(s.key);
        old.delete(s.key);
        layer.fx.setChain(s.items);
        return layer;
      });
      for (const l of old.values()) release(l);
    },

    /** Katman sahnesi: gruplar buraya taşınır. Katmanda halka kurulamadıysa (hepsi hatalı) null: nesneler tabanda kalır. */
    sceneOf(key) {
      const l = layers.find((x) => x.key === key);
      return l && l.fx.stats().active > 0 ? l.scene : null;
    },

    get length() {
      return layers.length;
    },

    /** Katman fx örneklerini besler (atan örnek kendi zincirinden düşer; fx.js). */
    update(frame) {
      for (const l of layers) l.fx.update(frame);
    },

    /** Katman hedefleri ve paylaşımlı çift program boyutuna (idempotent). */
    setSize(w, h) {
      for (const l of layers) l.rt.setSize(w, h);
      pingpong.setSize(w, h);
    },

    /**
     * Her katman için: sahne → hedef, fx halkaları, program hedefine screen bileşimi. Bittiğinde render hedefi null.
     * Halkaları etkin olmayan katman (mix 0 / hatalı) da çizilir ve bileşilir: nesneleri o katman sahnesinde olabilir, kaybolmamalı.
     * @param {object} renderer
     * @param {object} camera program kamerası
     */
    render(renderer, camera) {
      if (disposed || layers.length === 0) return;
      this.setSize(program.width, program.height);
      for (const l of layers) {
        if (l.fx.stats().active === 0) continue; // halkası kurulamadı: nesneleri tabana döner; boş temizleme/bileşim harcama
        try {
          renderer.setRenderTarget(l.rt);
          renderer.render(l.scene, camera);
          renderer.setRenderTarget(null);
          l.fx.render(renderer);
          const prev = renderer.autoClear;
          renderer.autoClear = false; // program hedefi silinmez (taban korunur)
          try {
            renderer.setRenderTarget(program.target);
            l.comp.quad.render(renderer);
          } finally {
            renderer.autoClear = prev;
          }
        } catch (e) {
          // Katman başına yalıtım (fx.js halka hatası kalıbı): kalan katmanlar sürer, bir kez uyarılır
          if (!warned.has(l.key)) {
            warned.add(l.key);
            console.warn(`[fx] katman '${l.key}' çizim hatası:`, e?.message ?? e);
          }
        } finally {
          renderer.setRenderTarget(null);
        }
      }
    },

    /** Teşhis: kurulu katman sayısı ve kurulu halka toplamı. */
    stats() {
      let rings = 0;
      let active = 0;
      for (const l of layers) {
        const n = l.fx.stats().active;
        rings += n;
        if (n > 0) active++;
      }
      return { active, rings };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      for (const l of layers) release(l);
      layers = [];
    },
  };
}
