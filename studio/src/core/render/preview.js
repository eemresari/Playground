// core/render/preview.js: önizleme görünümleri 1-3 için GPU bileşimi (F8b1; plan kararları 2-3). Yalnız ÖNİZLEME canvas'ını etkiler:
// projektör hedefini ve `outTarget`'ı içe aktarmaz, güvenlik bileşiminin (yüz kısması) çıktısını kaynak alır; yüz kısmasına erişimi
// yoktur (ADR-0006/0022). Çıktı görünümü bu modülü hiç çağırmaz (bugünkü bileşim, bayt bayt aynı).
//
// Görünümler (siyah zemin üstüne toplamsal katmanlar; kamera tabanlı katmanlar kamera en-boy oranıyla "contain"):
//   Sahne (program çıktısı, F9b-1) her üç görünümde `visible.sahne` ile açılıp kapanır; opaklık `opacity.sahne` (outFactor). Siyah zemin üstüne toplamsal.
//   simulation  kamera × taban (min(kamera opaklığı, simCameraDim)) + güvenlik bileşimi çıktısı. Kamera yoksa/kapalıysa DOĞRUDAN yol
//               (= Çıktı görünümü, ayna uygulanmaz). Kalibrasyon yok: çıktı "contain" oturur (H ile oturtma yok; viewport rozeti)
//   edit        (F9b-3) Simülasyon ile aynı bileşim (kamera tabanı + sahne; maske yok); çerçeve/ızgara DOM/SVG katmanında, canvas'a girmez
//   mask        kamera (kamera opaklığı) + maske tonu (maske opaklığı; en çok `maskTint.alpha`); program ışığı YOK
//   align       kamera (kamera opaklığı); kalibrasyon noktaları/çerçeve 2B overlay'da (T24)
// Ayna (yalnız bu görünümlerde, yalnız önizleme): u → 1 − u (previewGeometry.mirrorU kuralı; GPU'da uniform).
//
// Kamera dokusu: düz `Texture(<video>)` (VideoTexture yalnız assets.js'te, K40); video `currentTime` değişince `needsUpdate`.
// Sıfır maliyet: modül ilk kullanımda kurulur (createPreview hiçbir GPU nesnesi yaratmaz; kaynaklar ilk compose'ta).
// Saf yardımcılar (planı, tonu, kamera çarpanı) DOM/GPU'suz sınanır.
import * as THREE from 'three/webgpu';
import { texture, uv, vec2, vec3, vec4, float, uniform, mix } from 'three/tsl';
import { fitRect } from './previewGeometry.js';

/** Çıktı tabanlı görünüm: projektöre giden görüntü (kamera/maske/ayna yok). Yüzeyler (F20b2) Çıktı ile aynı çizimi kullanır; üstüne yalnız arayüz SVG katmanı biner. */
export const isOutputView = (view) => view === 'output' || view === 'surfaces';

const clamp01 = (x) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);

/** sRGB kodlu [0,1] kanal → doğrusal. */
export function srgbToLinear(c) {
  const x = clamp01(c);
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

/**
 * Kamera katmanının parlaklık çarpanı (doğrusal ışık). Çıktı görünümünde kamera yoktur (0).
 * Simülasyonda ve Düzenle'de (F9b-3) opaklık `simCameraDim` ile sınırlanır ("taban"); Maske/Hizalama'da opaklık aynen.
 * @param {string} view @param {number} opacity [0,1] @param {number} simCameraDim
 */
export function cameraFactor(view, opacity, simCameraDim) {
  if (isOutputView(view)) return 0;
  const o = clamp01(opacity);
  return view === 'simulation' || view === 'edit' ? Math.min(o, clamp01(simCameraDim)) : o;
}

/**
 * Maske tonu (doğrusal RGB), sRGB kodlu karşılığı `rgb × alpha` olacak biçimde: gövde içinde piksel = ton × alpha (K32).
 * Etkin alpha = min(maske opaklığı, `tint.alpha`) (tint.alpha: en yüksek opaklık); opaklık 0 → siyah.
 * @param {{ rgb: readonly number[], alpha: number }} tint  sRGB 0..255
 * @param {number} opacity [0,1]
 * @returns {[number, number, number]}
 */
export function maskTintLinear(tint, opacity) {
  const a = Math.min(clamp01(opacity), clamp01(tint.alpha));
  return tint.rgb.slice(0, 3).map((c) => srgbToLinear((c / 255) * a));
}

/**
 * Bu karenin çizim planı (saf).
 * @param {{ view: string, mirror: boolean, visible: Record<string, boolean>, opacity: Record<string, number> }} s  görünüm durumu
 * @param {{ cameraReady: boolean, maskReady: boolean }} src  kaynaklar var mı (kamera <video> hazır; maske kuruldu)
 * @param {{ simCameraDim: number, maskTint: { rgb: readonly number[], alpha: number } }} cfg  config.ui.preview
 * @returns {{ path: 'direct' | 'compose', camera: number, mask: [number, number, number] | null, output: boolean, mirror: boolean, outOpacity?: number }}
 *   `direct`: yalnız güvenlik bileşimi (Çıktı yolu). `camera`: çarpan (0 → çizilmez). `mask`: doğrusal ton ya da null.
 *   `output` (F9b-1, K81): sahne (program çıktısı) çizilsin mi = `visible.sahne !== false` (Maske/Hizalama'da da); `outOpacity`: compose'ta sahne opaklığı
 */
export function previewPlan(s, src, cfg) {
  const direct = { path: 'direct', camera: 0, mask: null, output: true, mirror: false };
  if (isOutputView(s.view)) return direct;
  const sahne = s.visible?.sahne !== false;
  const outOpacity = clamp01(s.opacity?.sahne ?? 1);
  const camera = src.cameraReady && s.visible?.kamera ? cameraFactor(s.view, s.opacity?.kamera ?? 0, cfg.simCameraDim) : 0;
  const tint = s.view === 'mask' && src.maskReady && s.visible?.maske ? maskTintLinear(cfg.maskTint, s.opacity?.maske ?? 0) : null;
  const mask = tint && tint.some((c) => c > 0) ? tint : null;
  // Simülasyon: kamera katkısı yok + sahne tam opak açıksa Çıktı ile aynı (K33); aksi hâlde toplamsal bileşim
  // Düzenle (F9b-3) Simülasyon gibi: maske yok, kalibrasyon yok
  if (s.view === 'simulation' || s.view === 'edit') {
    if (camera <= 0 && sahne && outOpacity >= 1) return direct;
    // Düzenle'de ayna kapalı: seçim kutusu/isabet/sürükleme aynasız dünyada (ADR-0029)
    return { path: 'compose', camera, mask: null, output: sahne, mirror: s.view === 'edit' ? false : Boolean(s.mirror), outOpacity };
  }
  return { path: 'compose', camera, mask, output: sahne, mirror: Boolean(s.mirror), outOpacity };
}

/**
 * @param {object} o
 * @param {object} o.config platform config (`ui.preview`, `inputs.camera`)
 * @param {{ width: number, height: number, bytes: Uint8Array, version: number }} [o.mask] gövde maskesi (R8, 0..255; kamera uzayı)
 */
export function createPreview({ config, mask = null }) {
  const cfg = config.ui.preview;
  const camCfg = config.inputs?.camera ?? { width: 16, height: 9 };
  let sources = { state: null, video: null };
  const stats = { compose: 0, direct: 0, content: 0, plan: null };
  let gpu = null; // ilk compose'ta kurulur

  function build() {
    const mirror = uniform(0);
    const camFactor = uniform(0);
    const maskColor = uniform(new THREE.Color(0, 0, 0));
    const outFactor = uniform(1);
    const flipU = (u) => mix(u, float(1).sub(u), mirror);
    const q = () => vec2(flipU(uv().x), float(1).sub(uv().y)); // v aşağı (safety.js/body.js ile aynı kural)
    const additive = (colorNode) => {
      const m = new THREE.MeshBasicNodeMaterial();
      m.colorNode = vec4(colorNode, 1);
      m.blending = THREE.AdditiveBlending;
      m.transparent = true;
      m.depthTest = false;
      m.depthWrite = false;
      return m;
    };
    const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    blank.needsUpdate = true;
    const maskBlank = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
    maskBlank.needsUpdate = true;
    const camBlank = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    camBlank.colorSpace = THREE.SRGBColorSpace; // video dokusuyla aynı renk uzayı (düğümde değer değişince GPU biçimi sabit kalır)
    camBlank.needsUpdate = true;
    const camNode = texture(camBlank);
    const maskNode = texture(maskBlank);
    const outNode = texture(blank);
    const camMat = additive(camNode.sample(q()).rgb.mul(camFactor));
    const maskMat = additive(vec3(maskColor).mul(maskNode.sample(q()).r));
    const outMat = additive(outNode.sample(q()).rgb.mul(outFactor));
    const geom = new THREE.PlaneGeometry(2, 2);
    const mk = (mat, order) => {
      const m = new THREE.Mesh(geom, mat);
      m.frustumCulled = false;
      m.renderOrder = order;
      m.visible = false;
      return m;
    };
    const cam = mk(camMat, 0);
    const msk = mk(maskMat, 1);
    const out = mk(outMat, 2);
    const scene = new THREE.Scene();
    scene.add(cam, msk, out);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    return {
      mirror, camFactor, maskColor, outFactor, camNode, maskNode, outNode, cam, msk, out, scene, camera, blank, maskBlank,
      geom, camBlank, mats: [camMat, maskMat, outMat],
      video: { tex: null, el: null, w: 0, h: 0, t: -1 },
      maskTex: { tex: null, w: 0, h: 0, version: -1, data: null },
      rt: null,
    };
  }

  function videoReady(v) {
    return Boolean(v && v.videoWidth > 0 && v.videoHeight > 0 && v.readyState >= 2);
  }
  function maskReady() {
    return Boolean(mask && mask.width > 0 && mask.height > 0 && mask.bytes instanceof Uint8Array && mask.bytes.length === mask.width * mask.height);
  }

  function syncVideo(g, v) {
    const s = g.video;
    if (s.el !== v || s.w !== v.videoWidth || s.h !== v.videoHeight || !s.tex) {
      s.tex?.dispose();
      const t = new THREE.Texture(v);
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false; // satır 0 = üst (v aşağı örnekleme)
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      s.tex = t;
      s.el = v;
      s.w = v.videoWidth;
      s.h = v.videoHeight;
      s.t = v.currentTime;
      g.camNode.value = t;
    } else if (v.currentTime !== s.t) {
      s.t = v.currentTime;
      s.tex.needsUpdate = true;
    }
  }

  function syncMask(g) {
    const s = g.maskTex;
    if (!s.tex || s.w !== mask.width || s.h !== mask.height || s.data !== mask.bytes) {
      s.tex?.dispose();
      const t = new THREE.DataTexture(mask.bytes, mask.width, mask.height, THREE.RedFormat, THREE.UnsignedByteType);
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      s.tex = t;
      s.w = mask.width;
      s.h = mask.height;
      s.data = mask.bytes;
      s.version = mask.version;
      g.maskNode.value = t;
    } else if (s.version !== mask.version) {
      s.version = mask.version;
      s.tex.needsUpdate = true;
    }
  }

  function syncRt(g, w, h) {
    if (!g.rt) {
      g.rt = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
      g.rt.texture.minFilter = THREE.LinearFilter;
      g.rt.texture.magFilter = THREE.LinearFilter;
      g.outNode.value = g.rt.texture;
    } else if (g.rt.width !== w || g.rt.height !== h) {
      g.rt.setSize(w, h);
    }
  }

  /** Bileşim sahnesini önizleme canvas'ına çizer (tek çizim noktası: compose ve içerik kipi). */
  function present(renderer, g, aspect) {
    g.camera.left = -aspect;
    g.camera.right = aspect;
    g.camera.updateProjectionMatrix();
    renderer.render(g.scene, g.camera);
  }

  const api = {
    /** Durum ve kaynaklar (main.js): `state() → { view, mirror, visible, opacity }`, `video() → <video> | null`. */
    setSources(s) {
      sources = { ...sources, ...s };
    },
    /** Şu an görünüm Çıktı mı (ya da durum kaynağı yok): renderer doğrudan yolu kullanır. */
    get isOutput() {
      const st = sources.state?.();
      return !st || isOutputView(st.view);
    },
    /**
     * Önizleme canvas'ına çizer. Dönüş false: doğrudan yol (çağıran `safety.render` yapar).
     * @param {THREE.WebGPURenderer} renderer  hedef: önizleme canvas'ı (çağıran `setCanvasTarget` yapmış)
     * @param {{ safety: { render(r: any, a: number, o: number): void }, aspect: number, outAspect: number, pxW: number, pxH: number }} o
     * @returns {boolean} çizildi mi (false → çağıran çıktıyı çizer)
     */
    render(renderer, { safety, aspect, outAspect, pxW, pxH }) {
      const st = sources.state?.();
      if (!st) return false;
      const video = sources.video?.() ?? null;
      const plan = previewPlan(st, { cameraReady: videoReady(video), maskReady: maskReady() }, cfg);
      stats.plan = plan.path;
      if (plan.path === 'direct') {
        stats.direct++;
        return false;
      }
      stats.compose++;
      const g = (gpu ??= build());
      g.mirror.value = plan.mirror ? 1 : 0;

      // Kamera en-boy oranı: video, yoksa maske, yoksa config kamerası
      const ca = videoReady(video) ? video.videoWidth / video.videoHeight : maskReady() ? mask.width / mask.height : camCfg.width / camCfg.height;
      const fit = fitRect(ca, 1, aspect, 1, 'contain'); // hedef yarı boyutu (aspect × 1): ölçek = (w, h)
      for (const m of [g.cam, g.msk]) m.scale.set(fit.w, fit.h, 1);
      g.out.scale.set(aspect, 1, 1);

      g.cam.visible = plan.camera > 0 && videoReady(video);
      if (g.cam.visible) {
        syncVideo(g, video);
        g.camFactor.value = plan.camera;
      }
      g.msk.visible = Boolean(plan.mask);
      if (plan.mask) {
        syncMask(g);
        g.maskColor.value.setRGB(plan.mask[0], plan.mask[1], plan.mask[2]);
      }
      g.outFactor.value = plan.outOpacity ?? 1;
      g.out.visible = plan.output;
      if (plan.output) {
        syncRt(g, pxW, pxH);
        g.outNode.value = g.rt.texture; // renderContent başka dokuya bağlamış olabilir
        renderer.setRenderTarget(g.rt);
        safety.render(renderer, aspect, outAspect);
        renderer.setRenderTarget(null);
      }
      present(renderer, g, aspect);
      return true;
    },
    /**
     * "Yüzey içeriği" kipi (F20b2, ADR-0046): bir yüzeyin bükülmemiş içerik dokusunu önizlemeye yüzey en-boyuyla "contain" çizer
     * (letterbox zemini saf siyah). Kamera/maske/sahne yok, ayna yok, güvenlik bileşimi çağrılmaz: projektör çıktısı ve yüz koruma
     * bu yoldan etkilenmez (yalnız önizleme canvas'ı). Hedef: önizleme canvas'ı (çağıran `setCanvasTarget` yapmış).
     * @param {THREE.WebGPURenderer} renderer
     * @param {{ texture: THREE.Texture, contentAspect: number, aspect: number, dark?: boolean }} o  `aspect`: önizleme canvas en-boyu; `dark`: karartma açık, içerik saf siyah çizilir
     */
    renderContent(renderer, { texture: tex, contentAspect, aspect, dark = false }) {
      const g = (gpu ??= build());
      stats.content++;
      stats.plan = 'content';
      const ca = Number.isFinite(contentAspect) && contentAspect > 0 ? contentAspect : aspect;
      const fit = fitRect(ca, 1, aspect, 1, 'contain');
      g.mirror.value = 0;
      g.outFactor.value = dark ? 0 : 1;
      g.cam.visible = false;
      g.msk.visible = false;
      g.out.visible = true;
      g.out.scale.set(fit.w, fit.h, 1);
      g.outNode.value = tex;
      present(renderer, g, aspect);
    },
    /** Teşhis: { compose, direct, content, plan } (son kare yolu). */
    stats: () => ({ ...stats }),
    dispose() {
      if (!gpu) return;
      gpu.video.tex?.dispose();
      gpu.maskTex.tex?.dispose();
      gpu.rt?.dispose();
      gpu.blank.dispose();
      gpu.camBlank.dispose();
      gpu.maskBlank.dispose();
      gpu.geom.dispose();
      for (const m of gpu.mats) m.dispose();
      gpu = null;
    },
  };
  return api;
}
