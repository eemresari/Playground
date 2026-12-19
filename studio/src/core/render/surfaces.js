// surfaces.js: yüzey projection mapping render modülü (ADR-0046 §2-§7; F20a2 Y7). Platform modülü: renderer, program ve TSL'ye bağlıdır;
// graph/bridge/safety'yi bilmez. Köprü (Y8) yüzey durumunu `sync` ile verir, grupları `sceneOf(id)` sahnesine taşır.
//
// Her etkin yüzey (`enabled`, ilk `maxSurfaces`): kendi sahnesi + ortografik kamera (dikey [-1,1], yatay [-a,a]) + HalfFloat içerik hedefi
// (`contentSize`: yükseklik ≤ maxContentHeight) + (yalnız fx varsa) `createFx` zinciri ve kendi ara hedef çifti + bükme ağı.
// Bükme (lab/surface/SONUC-F20.md): sınır kutusu iki üçgen, `vertexNode = vec4(2X−W, W−2Y, 0, W)` (H·(u,v,1) = (X,Y,W); perspektif-doğru
// uv, `DoubleSide`), parça gölgelendirici maske SDF'si (≤ maxMaskPoints kenar, çift-tek) + `fwidth` kenar yumuşatma. Köşe/maske/opaklık
// değişince yalnız uniform ve 4 köşenin konumu güncellenir; ağ/materyal yeniden kurulmaz.
// Bileşim `program.target`'a screen (`src + dst·(1−src)`, `CustomBlending One / OneMinusSrcColor`): üst üste binen yüzeylerde ışık toplanır,
// program hedefi silinmez (`autoClear` YALNIZ bileşim süresince kapalı, `finally` ile geri yüklenir). Yüz koruma ve zemin bu modülden
// SONRA (safety.js) gelir; burada dokunulmaz. Yüzey yokken (ya da hepsi devre dışı) hiçbir hedef/ağ/materyal kurulmaz.
// Yüzey sahnesindeki gruplara bu modül dokunmaz: yüzey bırakılınca sahne `clear` edilmez; grupları geri taşımak köprünün işidir.

import * as THREE from 'three/webgpu';
import { Fn, texture, uniform, uniformArray, positionLocal, vec2, vec3, vec4, float, int, Loop, If, min, max, abs, clamp, fwidth, dot, length, select, fract } from 'three/tsl';
import { createFx } from './fx.js';
import { createFxPingpong } from './fxLayers.js';
import { cornersToH, contentSize } from './surfaceMath.js';
import { planSurfaces, maskPolygon, polyBounds, patternApplies, surfaceAspect } from './surfacePlan.js';

const MAX_POLY = 16; // uniformArray boyutu (config.surface.maxMaskPoints'in üst sınırı; ADR-0046 ≤16 nokta)
const EDGE_MARGIN = 0.03; // sınır kutusu marjı (içerik uv'si): kenar yumuşatma bu şeritte biter

/** Bileşim materyali: bükme + SDF maske + opaklık + screen bileşim. */
function warpMaterial(contentRT) {
  const uH = uniform(new THREE.Matrix3());
  const uP = uniformArray(Array.from({ length: MAX_POLY }, () => new THREE.Vector4()), 'vec4');
  const uN = uniform(4, 'int');
  const uOpacity = uniform(1);
  const m = new THREE.NodeMaterial();
  m.name = 'SurfaceWarp';
  const h = uH.mul(vec3(positionLocal.x, positionLocal.y, 1));
  m.vertexNode = vec4(h.x.mul(2).sub(h.z), h.z.sub(h.y.mul(2)), 0, h.z); // w hilesi: perspektif-doğru
  const cuv = positionLocal.xy; // içerik uv'si (y aşağı), varying
  m.fragmentNode = Fn(() => {
    const dmin = float(1e9).toVar();
    const crossing = float(0).toVar();
    Loop({ start: int(0), end: uN, type: 'int' }, ({ i }) => {
      const a = uP.element(i).xy;
      const b = uP.element(i.add(1).mod(uN)).xy;
      const ab = b.sub(a);
      const t = clamp(dot(cuv.sub(a), ab).div(max(dot(ab, ab), 1e-12)), 0, 1);
      dmin.assign(min(dmin, length(cuv.sub(a).sub(ab.mul(t)))));
      const s1 = select(a.y.greaterThan(cuv.y), float(1), float(0));
      const s2 = select(b.y.greaterThan(cuv.y), float(1), float(0));
      const xc = ab.x.mul(cuv.y.sub(a.y)).div(select(abs(ab.y).greaterThan(1e-12), ab.y, float(1e-12))).add(a.x);
      If(abs(s1.sub(s2)).greaterThan(0.5).and(cuv.x.lessThan(xc)), () => {
        crossing.assign(float(1).sub(crossing));
      });
    });
    const signed = select(crossing.greaterThan(0.5), dmin, dmin.negate()).toVar();
    const cov = clamp(signed.div(max(fwidth(signed), 1e-7)).add(0.5), 0, 1);
    const c = clamp(cuv, 0, 1); // src [0,1] kıskacı
    const rgb = texture(contentRT.texture, vec2(c.x, c.y)).rgb;
    return vec4(clamp(rgb.mul(cov).mul(uOpacity), 0, 1), cov); // src ∈ [0,1] (HalfFloat içerik > 1 screen'i bozmasın)
  })();
  m.side = THREE.DoubleSide; // y çevirmesi sarımı tersler (FrontSide hiçbir şey çizmez)
  m.depthTest = false;
  m.depthWrite = false;
  m.transparent = true;
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcColorFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  return { material: m, uH, uP, uN, uOpacity };
}

/** Test deseni: ızgara + çerçeve + 4 renkli köşe işareti (sol-üst kırmızı, sağ-üst yeşil, sağ-alt mavi, sol-alt sarı). */
function patternMaterial() {
  const uCells = uniform(new THREE.Vector2(16, 9));
  const uMark = uniform(new THREE.Vector2(0.07, 0.12)); // işaret boyu (içerik uv'si u, v)
  const m = new THREE.NodeMaterial();
  m.name = 'SurfaceTestPattern';
  const u = positionLocal.x.mul(0.5).add(0.5);
  const v = float(0.5).sub(positionLocal.y.mul(0.5)); // y aşağı
  m.fragmentNode = Fn(() => {
    const g = vec2(u.mul(uCells.x), v.mul(uCells.y));
    const f = abs(fract(g.add(0.5)).sub(0.5));
    const d = min(f.x.div(max(fwidth(g.x), 1e-6)), f.y.div(max(fwidth(g.y), 1e-6)));
    const line = float(1).sub(clamp(d, 0, 1));
    const col = vec3(0.08).add(vec3(0.55).mul(line)).toVar();
    const edge = min(min(u, float(1).sub(u)).div(max(fwidth(u), 1e-6)), min(v, float(1).sub(v)).div(max(fwidth(v), 1e-6)));
    col.assign(col.add(vec3(1).mul(float(1).sub(clamp(edge.sub(1.5), 0, 1)))));
    const left = u.lessThan(uMark.x), right = u.greaterThan(float(1).sub(uMark.x));
    const top = v.lessThan(uMark.y), bottom = v.greaterThan(float(1).sub(uMark.y));
    If(left.and(top), () => { col.assign(vec3(1, 0, 0)); });
    If(right.and(top), () => { col.assign(vec3(0, 1, 0)); });
    If(right.and(bottom), () => { col.assign(vec3(0, 0.3, 1)); });
    If(left.and(bottom), () => { col.assign(vec3(1, 1, 0)); });
    return vec4(clamp(col, 0, 1), 1);
  })();
  m.depthTest = false;
  m.depthWrite = false;
  return { material: m, uCells, uMark };
}

/**
 * @param {object} o
 * @param {object} o.renderer WebGPURenderer (yalnız `render` çağrısında kullanılır; kurulum GPU'suz)
 * @param {object} o.config platform config (`surface`, `fx`)
 * @param {{ target: THREE.RenderTarget, width: number, height: number }} o.program program hedefi (bileşim hedefi, boyut kaynağı)
 * @param {() => number} [o.now] saniye saati (yüzey fx `env.time`)
 */
export function createSurfaces({ config, program, now }) {
  const C = config.surface;
  // Yüzey zinciri en çok `maxFxPerSurface` halka: fx.js `maxActive`'i bu sınırla kurulur (`skipped` stats'a yansır).
  const fxConfig = { ...config, fx: { ...config.fx, maxActive: C.maxFxPerSurface } };
  /** @type {Map<string, object>} */
  const entries = new Map();
  let order = []; // çizim/bileşim sırası (etkin yüzey kimlikleri, liste sırası)
  let testPattern = null; // id | 'all' | null (oturum durumu; dosyaya girmez)
  let pattern = null; // tembel { scene, mesh, uCells, uMark, material }
  let comp = null; // tembel bileşim sahnesi + kamera (ilk yüzeyle)
  let builds = 0;
  let disposed = false;
  const warned = new Set();

  const warnOnce = (id, what, e) => {
    const k = `${id}:${what}`;
    if (warned.has(k)) return;
    warned.add(k);
    console.warn(`[surface] '${id}' ${what} hatası:`, e?.message ?? e);
  };

  function ensureComp() {
    if (!comp) {
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10); // vertexNode klip konumunu kendisi verir; kamera yalnız zorunlu
      camera.position.z = 1;
      comp = { scene: new THREE.Scene(), camera };
    }
    return comp;
  }

  function ensurePattern() {
    if (!pattern) {
      const p = patternMaterial();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), p.material);
      mesh.frustumCulled = false;
      const scene = new THREE.Scene();
      scene.add(mesh);
      pattern = { ...p, mesh, scene };
    }
    return pattern;
  }

  function make(surface) {
    const size = contentSize({ programWidth: program.width, programHeight: program.height, aspect: surface.aspect, quality: surface.quality, maxContentHeight: C.maxContentHeight });
    const rt = new THREE.RenderTarget(size.width, size.height, { type: THREE.HalfFloatType, depthBuffer: true });
    const w = warpMaterial(rt);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const mesh = new THREE.Mesh(geometry, w.material);
    mesh.frustumCulled = false;
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10); // program kamerasıyla aynı (z=1, 0..10)
    camera.position.z = 1;
    const e = {
      id: surface.id, surface, scene: new THREE.Scene(), camera, rt, size: `${size.width}x${size.height}`, geometry, mesh, ...w,
      keys: { corners: null, mask: undefined, opacity: NaN }, H: null, aspect: 1,
      fx: null, pp: null,
    };
    // fx.js'e verilen program: yüzey içerik hedefi (girdi/çıktı), boyut içerik hedefinden okunur
    e.fxProgram = {
      get target() { return e.rt; },
      get width() { return e.rt.width; },
      get height() { return e.rt.height; },
    };
    ensureComp().scene.add(mesh);
    builds++;
    return e;
  }

  function release(e) {
    releaseFx(e);
    comp?.scene.remove(e.mesh);
    e.geometry.dispose();
    e.material.dispose();
    e.rt.dispose();
    // e.scene.clear() YOK: gruplar köprüye aittir (sceneOf null olunca köprü geri taşır; add yeniden ebeveynler)
  }

  function releaseFx(e) {
    if (!e.fx) return;
    e.fx.dispose();
    e.pp.dispose();
    e.fx = null;
    e.pp = null;
    e.fxIds = null;
  }

  function applyFx(e, items) {
    if (!items || items.length === 0) {
      releaseFx(e);
      return;
    }
    if (!e.fx) {
      e.pp = createFxPingpong({ config: fxConfig, program: e.fxProgram });
      e.fx = createFx({ config: fxConfig, program: e.fxProgram, pingpong: () => e.pp.pair, ...(now ? { now } : {}) });
    }
    e.fx.setChain(items);
    e.fxIds = new Set(items.map((it) => it.id));
    if (e.fx.stats().active === 0) e.pp.dispose(); // hiç halka uygulanmıyor: ara hedef çifti tutulmaz (fx.js paylaşımlıyı bırakmaz)
  }

  function applyGeometry(e, s) {
    const cornersKey = s.corners.join(',');
    if (cornersKey !== e.keys.corners) {
      e.keys.corners = cornersKey;
      e.H = cornersToH(s.corners);
      if (e.H) e.uH.value.set(...e.H);
    }
    const maskKey = s.mask ? s.mask.join(',') : null; // null = maske yok (birim kare); ilk karede undefined'dan farklı olur
    if (maskKey !== e.keys.mask) {
      e.keys.mask = maskKey;
      const poly = maskPolygon(s.mask, C);
      e.uN.value = poly.length;
      for (let i = 0; i < MAX_POLY; i++) {
        const q = poly[i % poly.length]; // kullanılmayan yuvalar ilk noktayla dolar (döngü uN'de biter)
        e.uP.array[i].set(q[0], q[1], 0, 0);
      }
      const b = polyBounds(poly, EDGE_MARGIN);
      const pos = e.geometry.attributes.position;
      for (let i = 0; i < 4; i++) pos.setXYZ(i, b[2 * i], b[2 * i + 1], 0);
      pos.needsUpdate = true;
    }
    if (s.opacity !== e.keys.opacity) {
      e.keys.opacity = s.opacity;
      e.uOpacity.value = s.opacity;
    }
    e.mesh.visible = e.H !== null;
  }

  /** İçerik hedefini/kamerayı güncel yüzey ve program boyutuna getirir (idempotent). */
  function fit(e) {
    const s = e.surface;
    const size = contentSize({ programWidth: program.width, programHeight: program.height, aspect: s.aspect, quality: s.quality, maxContentHeight: C.maxContentHeight });
    const k = `${size.width}x${size.height}`;
    if (k !== e.size) {
      e.size = k;
      e.rt.setSize(size.width, size.height);
      e.pp?.setSize(size.width, size.height);
    }
    const a = surfaceAspect(s, program.width, program.height);
    if (a !== e.aspect) {
      e.aspect = a;
      e.camera.left = -a;
      e.camera.right = a;
      e.camera.updateProjectionMatrix();
    }
  }

  const fxItemsOf = (fxBySurface, id) => (fxBySurface instanceof Map ? fxBySurface.get(id) : fxBySurface?.[id]) ?? [];

  return {
    /**
     * Durumu kaynaklarla uzlaştırır (idempotent, köşe/maske/opaklık değişmediyse yalnız karşılaştırma). `surfaces`: graph yüzey listesi;
     * `fxBySurface`: yüzey id → `fx.js setChain` öğeleri (Map ya da nesne). Etkin olmayan/silinen yüzeyin hedef, ağ, materyal ve fx'i
     * bırakılır; yüzey yokken hiçbir şey kurulmaz. Yüzey sahnesindeki gruplar bırakılmaz (köprü geri taşır).
     */
    sync(surfaces, fxBySurface = null) {
      if (disposed) return;
      const plan = planSurfaces(entries.keys(), surfaces, C.maxSurfaces);
      for (const id of plan.release) {
        release(entries.get(id));
        entries.delete(id);
      }
      order = plan.resident.map((s) => s.id);
      // release-before-add: bir fx örneği A'dan B'ye taşınınca iki zincirde birden bulunmasın. Bırakan zincirler önce yalnız
      // tutulanlarla uygulanır; eklemeler ikinci geçişte (aşağıda) gelir. Bırakan yoksa ek maliyet yok.
      for (const s of plan.resident) {
        const e = entries.get(s.id);
        if (!e?.fxIds) continue;
        const items = fxItemsOf(fxBySurface, s.id);
        const keep = items.filter((it) => e.fxIds.has(it.id));
        if (keep.length < e.fxIds.size) applyFx(e, keep);
      }
      plan.resident.forEach((s, i) => {
        let e = entries.get(s.id);
        if (!e) {
          e = make(s);
          entries.set(s.id, e);
        }
        e.surface = s;
        e.mesh.renderOrder = i;
        fit(e);
        applyGeometry(e, s);
        applyFx(e, fxItemsOf(fxBySurface, s.id));
      });
    },

    /** Yüzeyin içerik sahnesi (köprü grupları buraya taşır); yüzey etkin değilse null (gruplar ana katmana döner). */
    sceneOf(id) {
      return entries.get(id)?.scene ?? null;
    },

    /** İçerik en-boyu (`outAspect` kaynağı): yüzey `aspect`'i ya da program en-boyu. Bilinmeyen kimlikte null. */
    aspectOf(id) {
      const e = entries.get(id);
      return e ? surfaceAspect(e.surface, program.width, program.height) : null;
    },

    /**
     * Yüzeyin bükülmemiş içerik dokusu (HalfFloat, sütun v aşağı örnekleme; içerik + yüzey fx dahil) ya da null (yüzey yok/etkin değil/köşe dejenere,
     * yani içerik çizilmiyor). Yalnız önizleme "yüzey içeriği" kipi okur (preview.js `renderContent`); hedef sahipliği bu modülde kalır.
     */
    previewTexture(id) {
      const e = entries.get(id);
      return e && e.H ? e.rt.texture : null;
    },

    /** Test deseni: yüzey kimliği, 'all' ya da null (kapalı). Oturum durumu; dosyaya/undo'ya girmez. */
    setTestPattern(id) {
      testPattern = id ?? null;
    },

    /** Yüzey fx örneklerini besler (atan örnek kendi zincirinden düşer; fx.js). */
    update(frame) {
      for (const e of entries.values()) e.fx?.update(frame);
    },

    /** Program boyutu değişince içerik hedefleri yeniden boyutlanır (idempotent; `render` de çağırır). */
    resize() {
      for (const e of entries.values()) fit(e);
    },

    get length() {
      return order.length;
    },

    /**
     * Her çizilebilir yüzey için: içerik sahnesi (ya da test deseni) → kendi hedefi, yüzey fx zinciri; sonra hepsi `program.target`'a
     * screen bileşimle (program hedefinin içeriği silinmez). Yüzey başına hata yalıtılır (bir kez uyarı). Bittiğinde render hedefi null.
     */
    render(renderer) {
      if (disposed || order.length === 0) return;
      const drawn = [];
      const prevClear = renderer.autoClear;
      for (const id of order) {
        const e = entries.get(id);
        if (!e || !e.H) continue; // dejenere köşe: çizilmez (kaynak tutulur, sürüklerken yeniden kurulmaz)
        fit(e);
        try {
          let scene = e.scene;
          if (patternApplies(testPattern, id)) {
            const p = ensurePattern();
            const a = e.aspect;
            p.mesh.scale.x = a;
            p.uCells.value.set(Math.max(1, Math.round(a * 9)), 9);
            p.uMark.value.set(0.12 / a, 0.12);
            scene = p.scene;
          }
          renderer.autoClear = true; // içerik hedefi her karede siyaha temizlenir
          renderer.setRenderTarget(e.rt);
          renderer.render(scene, e.camera);
          renderer.setRenderTarget(null);
          e.fx?.render(renderer);
          drawn.push(e);
        } catch (err) {
          warnOnce(id, 'içerik çizimi', err);
        } finally {
          renderer.setRenderTarget(null);
          renderer.autoClear = prevClear;
        }
      }
      if (drawn.length === 0) return;
      const c = ensureComp();
      for (const e of entries.values()) e.mesh.visible = drawn.includes(e);
      try {
        renderer.autoClear = false; // program hedefi silinmez (taban korunur)
        renderer.setRenderTarget(program.target);
        renderer.render(c.scene, c.camera);
      } catch (err) {
        warnOnce('*', 'bileşim', err);
      } finally {
        renderer.autoClear = prevClear;
        renderer.setRenderTarget(null);
        for (const e of entries.values()) e.mesh.visible = e.H !== null;
      }
    },

    /**
     * Teşhis. `active`: kaynağı olan yüzey sayısı; `targets`: kurulu render hedefi (içerik + yüzey fx ara çiftleri + fx geri besleme dahil değil);
     * `skippedFx`: `maxFxPerSurface` aşımıyla atlanan halka; `builds`: kurulan yüzey kaynağı + fx zinciri derlemeleri toplamı.
     */
    stats() {
      let targets = 0;
      let skippedFx = 0;
      let fxBuilds = 0;
      for (const e of entries.values()) {
        targets += 1 + (e.pp?.count ?? 0);
        if (e.fx) {
          const st = e.fx.stats();
          skippedFx += st.skipped;
          fxBuilds += st.builds;
        }
      }
      return { active: entries.size, targets, skippedFx, builds: builds + fxBuilds };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      for (const e of entries.values()) release(e);
      entries.clear();
      order = [];
      if (pattern) {
        pattern.mesh.geometry.dispose();
        pattern.material.dispose();
        pattern = null;
      }
      comp = null;
    },
  };
}
