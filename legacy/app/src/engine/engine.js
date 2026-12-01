// engine.js — platform motoru: kamera → segmentasyon → maske → katmanlar → projektör + önizleme.
//
// Çizim düzeni (tek WebGPURenderer, iki CanvasTarget):
//   1) Projektör sahnesi (efektler, PROJEKTÖR uzayında) → render hedefi `rt` (projektör çözünürlüğü).
//      Gövde quad'ı tüm çıktıyı kaplar; maskUV = H · projUV (homografi), katman ışıkları toplanır, yüz kısması uygulanır.
//   2) rt → projektör penceresinin canvas'ı (birebir kopya). Pencere yoksa atlanır.
//   3) Önizleme sahnesi → kontrol penceresinin canvas'ı: çıktı / simülasyon (kamera × H⁻¹ ile geri bindirilen ışık) /
//      maske teşhisi / hizalama.
// Efektler yalnızca 1)'i bilir. Render hedefi örneklenirken v aşağıdır (satır 0 = üst; deneme ile doğrulandı).
// Döngü projektör penceresi açıkken onun requestAnimationFrame'iyle döner (kontrol penceresi örtülse de çıktı donmasın).

import * as THREE from 'three/webgpu';
import { texture, uv, vec2, vec3, float, mix, uniform, dot, step, smoothstep, length, time } from 'three/tsl';
import { config } from '../config.js';
import { CameraInput } from '../input/camera.js';
import { Segmenter } from '../input/segmenter.js';
import { MaskStore } from '../input/maskStore.js';
import { FaceTracker } from '../input/faceTracker.js';
import { Calibration } from '../calib/calibration.js';
import { CalibrationUI } from '../calib/calibrationUI.js';
import { applyH } from '../calib/homography.js';
import { DistanceField } from './distanceField.js';
import { LayerStack } from './layers.js';
import { OutputWindow } from './outputWindow.js';
import { PERLIN_URL, loadTexture, loadGLTF, loadPerlinCPU } from './assets.js';
import { PostFX } from './postfx.js';

const LUMA = vec3(0.2126, 0.7152, 0.0722);
const DIR_EPS = 1e-3; // yön dönüşümü için sonlu fark adımı (maske uzayı)
export const VIEWS = ['out', 'sim', 'mask', 'align'];

export class Engine {
  /** Platform ayarları (Kurulum sekmesi + önizleme). Sahne kaydına girer (yüz koruma açık/kapalı hariç). */
  params = {
    view: config.preview.view,
    model: new URLSearchParams(location.search).get('model') || safeGet(config.mediapipe.storageKey) || config.mediapipe.defaultModel,
    cameraId: '',
    emaAlpha: config.mask.emaAlpha,
    invert: config.mask.invert,
    frozen: false,
    mirror: config.preview.mirror,
    desaturate: config.preview.desaturate,
    gain: config.preview.gain,
    ambient: config.preview.ambient,
    checkVideo: config.calibration.checkVideo,
    brightness: config.input.brightness,
    contrast: config.input.contrast,
    maskLo: config.mask.lo,
    maskHi: config.mask.hi,
  };

  /** UI'nın okuduğu anlık durum (statsIntervalMs'de bir güncellenir). */
  stats = {};
  cameras = [];
  #listeners = new Map();

  on(type, fn) {
    if (!this.#listeners.has(type)) this.#listeners.set(type, new Set());
    this.#listeners.get(type).add(fn);
    return () => this.#listeners.get(type).delete(fn);
  }

  emit(type, data) {
    for (const fn of this.#listeners.get(type) ?? []) fn(data);
  }

  /** @param {HTMLCanvasElement} previewCanvas kontrol penceresindeki önizleme canvas'ı */
  async init(previewCanvas) {
    if (!navigator.gpu) throw new Error('WebGPU yok. Chrome/Edge kullan ve chrome://gpu kontrol et.');
    this.previewCanvas = previewCanvas;

    const renderer = (this.renderer = new THREE.WebGPURenderer({ canvas: previewCanvas, antialias: false }));
    await renderer.init();
    renderer.setClearColor(config.render.clearColor, config.render.clearAlpha);
    this.previewTarget = renderer.getCanvasTarget();
    this.outTarget = null;

    // --- Girdi ----------------------------------------------------------------
    const cam = (this.cam = new CameraInput());
    const store = (this.store = new MaskStore());
    this.seg = new Segmenter((data, w, h, bg) => store.update(data, w, h, bg));
    this.dist = new DistanceField();
    this.face = new FaceTracker();
    this.calib = new Calibration();
    this.calib.screenSize = () => this.outputCssSize();

    const [perlinTexture, perlinCPU] = await Promise.all([loadTexture(PERLIN_URL, true), loadPerlinCPU(PERLIN_URL), cam.start()]);
    this.perlinTexture = perlinTexture;
    this.perlinCPU = perlinCPU;

    this.#buildUniforms();
    this.#buildProjectorScene();
    this.#buildPreviewScene();
    this.ctx = this.#buildContext();
    this.layers = new LayerStack(this);

    // --- Kalibrasyon + projektör penceresi ----------------------------------------
    this.calibUI = new CalibrationUI(this.calib, cam, { onChange: () => this.applyParams() });
    this.output = new OutputWindow({
      onConnect: (win, canvas) => this.#onOutputConnect(win, canvas),
      onDisconnect: () => this.#onOutputDisconnect(),
      onKey: (e) => this.emit('key', e),
      onResize: () => this.emit('output'),
    });

    this.applyParams();
    renderer.setAnimationLoop((t) => this.#frame(t));

    // Segmentasyon: her yeni kamera karesinde bir kez (RVFC), takılırsa render döngüsünden yedek.
    this.#hasRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
    if (this.#hasRVFC) {
      const onFrame = () => {
        this.#lastRvfc = performance.now();
        this.#segmentFrame();
        cam.video.requestVideoFrameCallback(onFrame);
      };
      cam.video.requestVideoFrameCallback(onFrame);
    }
    this.#testMask = new URLSearchParams(location.search).has('testmask');
    if (this.#testMask) {
      store.fillTestMask(cam.width, cam.height);
      if (config.mask.testShape.face) this.face.setTest(config.mask.testShape);
    }

    if (cam.source === 'webcam') {
      this.cameras = await cam.listDevices();
      this.params.cameraId = cam.deviceId ?? this.cameras[0]?.id ?? '';
    }
    await this.seg.load(this.params.model);
    this.params.model = this.seg.model;
    if (config.face.enabled) {
      try {
        await this.face.load(this.seg.delegate);
      } catch (e) {
        console.warn('[face] yüklenemedi:', e);
      }
    }
    this.emit('ready');
  }

  // =============================================================================================
  // Uniform'lar ve sahneler
  // =============================================================================================

  #buildUniforms() {
    this.U = {
      // projektör sahnesi
      H0: uniform(new THREE.Vector3(1, 0, 0)), // H: proj → cam (satır vektörleri)
      H1: uniform(new THREE.Vector3(0, 1, 0)),
      H2: uniform(new THREE.Vector3(0, 0, 1)),
      isAlign: uniform(0),
      checkColor: uniform(new THREE.Color(config.calibration.checkColor)),
      checkVideo: uniform(0),
      maskLo: uniform(config.mask.lo),
      maskHi: uniform(config.mask.hi),
      camAspect: uniform(16 / 9),
      // yüz koruma (göz güvenliği): maske uv'sinde elips (gövde) + dünya elipsi (parçacıklar), ortak kısma
      faceC: uniform(new THREE.Vector2(0.5, 0.3)),
      faceR: uniform(new THREE.Vector2(1e-3, 1e-3)),
      faceWorld: uniform(new THREE.Vector4(0, 0, 1e-3, 1e-3)),
      faceDim: uniform(0),
      faceSoft: uniform(config.face.soft),
      // önizleme
      HI0: uniform(new THREE.Vector3(1, 0, 0)), // H⁻¹: cam → proj
      HI1: uniform(new THREE.Vector3(0, 1, 0)),
      HI2: uniform(new THREE.Vector3(0, 0, 1)),
      pvSim: uniform(1),
      pvMask: uniform(0),
      mirror: uniform(0),
      desat: uniform(0),
      gain: uniform(0),
      ambient: uniform(0),
      maskTint: uniform(new THREE.Color(config.preview.maskTint)),
      maskVideo: uniform(config.preview.maskVideo),
      maskOpacity: uniform(config.preview.maskOpacity),
    };
    this.videoTex = new THREE.VideoTexture(this.cam.video);
    this.videoTex.colorSpace = THREE.SRGBColorSpace;
    // Paylaşılan texture düğümleri: efektler .sample(uv) ile örnekler; texture değişince (boyut) .value güncellenir.
    this.maskTexNode = texture(this.store.texture);
    this.distTexNode = texture(this.dist.texture);
    this.distOutTexNode = texture(this.dist.outTexture); // silüet dışı uzaklık (son işlem hale sınırı)
  }

  /** Kamera görüntüsü, maske uzayında (v aşağı). Video texture'ı v yukarı. */
  #videoAt(muv) {
    return texture(this.videoTex, vec2(muv.x, float(1).sub(muv.y))).rgb;
  }

  #buildProjectorScene() {
    const U = this.U;
    this.effectScene = new THREE.Scene();
    this.effectCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    this.effectCamera.position.z = 1;
    this.rt = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

    // Gövde quad'ı: tüm projektör çıktısı. Her projektör pikseli için maske H üzerinden okunur.
    const { maskUV, inside, faceK } = this.#projParts(vec2(uv().x, float(1).sub(uv().y))); // projektör uzayı, v aşağı
    const maskRaw = this.maskTexNode.sample(maskUV).r;
    const checkView = U.checkColor.mul(maskRaw).add(this.#videoAt(maskUV).mul(U.checkVideo));
    this.nodes = {
      maskUV,
      maskTex: this.maskTexNode,
      distTex: this.distTexNode,
      mask: smoothstep(U.maskLo, U.maskHi, maskRaw),
      maskLo: U.maskLo,
      maskHi: U.maskHi,
      camAspect: U.camAspect,
      time,
    };
    this.#composeParts = { faceK, checkView, inside };
    this.bodyMaterial = new THREE.MeshBasicNodeMaterial();
    this.bodyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bodyMaterial);
    this.effectScene.add(this.bodyQuad);
    this.rebuildCompose(false);

    // Son işlem: rt → rtPost (açıksa). Blit ve önizleme paylaşılan outTexNode'u okur (rt ya da rtPost).
    this.postfx = new PostFX(this.rt, (projUV) => this.#projParts(projUV), (maskUV) =>
      this.distOutTexNode.sample(maskUV).r.mul(config.distanceField.outsideRange),
    );
    this.outTexNode = texture(this.rt.texture);

    // rt → projektör canvas'ı
    const blitMat = new THREE.MeshBasicNodeMaterial();
    blitMat.colorNode = this.outTexNode.sample(vec2(uv().x, float(1).sub(uv().y))).rgb;
    this.blitScene = new THREE.Scene();
    this.blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat));
    this.blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    this.blitCamera.position.z = 1;
  }

  #composeParts;

  /**
   * Projektör uv'si (v aşağı) → maske uv'si (H), kamera kapsamı ve yüz kısması. Gövde quad'ı ve son işlem ortak kullanır.
   * Yüz: elips içinde ışık kısılır (kenarda yumuşak geçiş). Kameranın görmediği bölge siyah (texture kenar tekrarı taşmasın).
   */
  #projParts(projUV) {
    const U = this.U;
    const projH = vec3(projUV, 1); // homojen
    const hw = dot(U.H2, projH);
    const maskUV = vec2(dot(U.H0, projH), dot(U.H1, projH)).div(hw);
    const inside = step(0, maskUV.x).mul(step(maskUV.x, 1)).mul(step(0, maskUV.y)).mul(step(maskUV.y, 1)).mul(step(0, hw));
    const fd = length(maskUV.sub(U.faceC).div(U.faceR));
    const faceK = float(1).sub(U.faceDim.mul(float(1).sub(smoothstep(1, float(1).add(U.faceSoft), fd))));
    return { maskUV, inside, faceK };
  }

  /** Katman listesi değişince gövde shader'ını yeniden kurar. */
  rebuildCompose(needsUpdate = true) {
    const { faceK, checkView, inside } = this.#composeParts;
    const light = this.layers ? this.layers.composeNode() : vec3(0);
    this.bodyMaterial.colorNode = mix(light.mul(faceK), checkView, this.U.isAlign).mul(inside);
    if (needsUpdate) this.bodyMaterial.needsUpdate = true;
  }

  #buildPreviewScene() {
    const U = this.U;
    this.previewScene = new THREE.Scene();
    this.previewCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    this.previewCamera.position.z = 1;

    const q = vec2(uv().x, float(1).sub(uv().y)); // içerik uv'si, v aşağı
    // Çıktı / hizalama: projektör görüntüsünün kendisi.
    const rtAt = (p) => this.outTexNode.sample(p).rgb;
    const outView = rtAt(q);
    // Simülasyon: kamera pikseli → H⁻¹ → projektör pikseli; o pikseldeki projektör ışığı kişiye/duvara düşer.
    const camUV = vec2(mix(q.x, float(1).sub(q.x), U.mirror), q.y);
    const camH = vec3(camUV, 1);
    const w = dot(U.HI2, camH);
    const projUV = vec2(dot(U.HI0, camH), dot(U.HI1, camH)).div(w);
    const inProj = step(0, projUV.x).mul(step(projUV.x, 1)).mul(step(0, projUV.y)).mul(step(projUV.y, 1)).mul(step(0, w));
    const light = rtAt(projUV).mul(inProj);
    const videoRgb = this.#videoAt(camUV);
    const luma = vec3(dot(videoRgb, LUMA));
    const albedo = mix(videoRgb, luma, U.desat);
    const simView = albedo.mul(light.mul(U.gain).add(U.ambient));
    // Maske teşhisi: soluk kamera görüntüsü + efektlerin kullandığı (eşiklenmiş) maske bindirmesi.
    const m = smoothstep(U.maskLo, U.maskHi, this.maskTexNode.sample(camUV).r);
    const maskView = mix(luma.mul(U.maskVideo), U.maskTint, m.mul(U.maskOpacity));

    const mat = new THREE.MeshBasicNodeMaterial();
    mat.colorNode = mix(mix(outView, simView, U.pvSim), maskView, U.pvMask);
    this.previewQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    this.previewScene.add(this.previewQuad);
  }

  // =============================================================================================
  // Efekt bağlamı
  // =============================================================================================

  #buildContext() {
    const U = this.U;
    return Object.freeze({
      renderer: this.renderer,
      nodes: this.nodes,
      faceU: { world: U.faceWorld, dim: U.faceDim, soft: U.faceSoft },
      store: this.store,
      dist: this.dist,
      perlinTexture: this.perlinTexture,
      perlinCPU: this.perlinCPU,
      loadTexture,
      loadGLTF,
      maskThreshold: () => this.maskThreshold(),
      camAspect: () => this.camAspect,
      outAspect: () => this.outAspect,
      maskToWorld: (u, v, out) => this.maskToWorld(u, v, out),
      maskDirToWorld: (u, v, n, aspect, base, out) => this.maskDirToWorld(u, v, n, aspect, base, out),
      snapToEdge: (u, v, n, aspect, outsetPx, maxPx, out) => this.snapToEdge(u, v, n, aspect, outsetPx, maxPx, out),
      faceContains: (u, v, margin = config.face.spawnMargin) => config.face.enabled && this.face.contains(u, v, this.camAspect, margin),
    });
  }

  get camAspect() {
    return this.cam.width / this.cam.height || 16 / 9;
  }

  maskThreshold() {
    return (this.params.maskLo + this.params.maskHi) / 2;
  }

  /**
   * Maske uzayı (u sağa, v aşağı) → projektör dünyası (H⁻¹ ile).
   * @returns {boolean} nokta projektörün önünde mi (w > 0)
   */
  maskToWorld(u, v, out) {
    const hp = this.#hp;
    applyH(this.calib.HinvEff, u, v, hp);
    if (!(hp.w > 0)) return false;
    out.x = (2 * hp.x - 1) * this.outAspect;
    out.y = 1 - 2 * hp.y;
    return true;
  }
  #hp = { x: 0, y: 0, w: 1 };

  /** Maske uzayındaki yön (en-boy düzeltilmiş, bkz. DistanceField.outward) → dünya yönü; H perspektifini de taşır. */
  maskDirToWorld(u, v, n, aspect, base, out) {
    const wq = this.#wq;
    if (!(n.x || n.y) || !this.maskToWorld(u + (n.x * DIR_EPS) / aspect, v + n.y * DIR_EPS, wq)) {
      out.x = out.y = 0;
      return out;
    }
    const dx = wq.x - base.x, dy = wq.y - base.y;
    const l = Math.hypot(dx, dy) || 1;
    out.x = dx / l;
    out.y = dy / l;
    return out;
  }
  #wq = { x: 0, y: 0 };

  /**
   * Noktayı dışa normal boyunca tam çözünürlüklü maskede yürüterek silüet sınırına taşır (+ outsetPx kadar dışarı).
   * n: en-boy düzeltilmiş birim normal (DistanceField.outward). Sınır bulunamazsa false.
   */
  snapToEdge(u, v, n, aspect, outsetPx, maxPx, out) {
    const st = this.store;
    const mw = st.width, mh = st.height, cpu = st.cpu;
    const thr = this.maskThreshold();
    const du = n.x / (mh * aspect), dv = n.y / mh; // 1 maske pikseli
    for (let k = 0; k <= maxPx; k++) {
      const x = Math.floor((u + du * k) * mw), y = Math.floor((v + dv * k) * mh);
      if (x < 0 || y < 0 || x >= mw || y >= mh) return false; // kadraj kenarı: gerçek sınır değil
      if (cpu[y * mw + x] <= thr) {
        const t = Math.max(0, k - 0.5 + outsetPx); // k: ilk dış piksel → sınır ≈ k - 0.5
        out.u = u + du * t;
        out.v = v + dv * t;
        return true;
      }
    }
    return false;
  }

  // =============================================================================================
  // Projektör penceresi
  // =============================================================================================

  /** Projektör çıktısının CSS boyutu: pencere açıksa o, yoksa kalibrasyondaki ya da sanal boyut. */
  outputCssSize() {
    const s = this.output?.size();
    if (s) return { w: s.w, h: s.h };
    if (this.calib?.valid && this.calib.screen.w > 0) return { w: this.calib.screen.w, h: this.calib.screen.h };
    return { w: config.output.virtualWidth, h: config.output.virtualHeight };
  }

  #onOutputConnect(win, canvas) {
    const t = new THREE.CanvasTarget(canvas);
    this.outTarget = t;
    this.#outSizeKey = '';
    this.calibUI.setTarget(win);
    this.#setLoopContext(win);
    this.emit('output');
  }

  #onOutputDisconnect() {
    this.outTarget = null;
    this.calibUI.setTarget(window);
    this.#setLoopContext(window);
    this.emit('output');
  }

  #setLoopContext(ctx) {
    const a = this.renderer._animation; // three: Animation.setContext (resmi API, alan adı alt çizgili)
    if (!a || a.getContext() === ctx) return;
    try {
      a.stop();
    } catch {
      /* kapanmış pencere */
    }
    a.setContext(ctx);
    a.start();
  }

  // =============================================================================================
  // Ayarlar ve eylemler
  // =============================================================================================

  applyParams() {
    const p = this.params;
    const U = this.U;
    U.isAlign.value = p.view === 'align' ? 1 : 0;
    U.pvSim.value = p.view === 'sim' ? 1 : 0;
    U.pvMask.value = p.view === 'mask' ? 1 : 0;
    U.mirror.value = p.mirror ? 1 : 0;
    U.checkVideo.value = p.checkVideo;
    U.desat.value = p.desaturate;
    U.gain.value = p.gain;
    U.ambient.value = p.ambient;
    U.maskLo.value = p.maskLo;
    U.maskHi.value = p.maskHi;
    this.seg.enhance.brightness = p.brightness;
    this.seg.enhance.contrast = p.contrast;
    this.store.emaAlpha = p.emaAlpha;
    this.store.invert = p.invert;
    this.store.setFrozen(p.frozen);
    U.faceSoft.value = config.face.soft;
    this.#applyCalibration();
    this.#distThr = -1; // eşik değiştiyse uzaklık alanı yeniden
    this.#previewSizeKey = '';
  }

  #lastNudge = null;
  #applyCalibration() {
    const calib = this.calib;
    calib.updateEffective();
    const nk = `${calib.nudge.x},${calib.nudge.y},${calib.nudge.scale}`;
    if (nk !== this.#lastNudge) {
      if (this.#lastNudge !== null) calib.save();
      this.#lastNudge = nk;
    }
    const H = calib.Heff, Hi = calib.HinvEff, U = this.U;
    U.H0.value.set(H[0], H[1], H[2]);
    U.H1.value.set(H[3], H[4], H[5]);
    U.H2.value.set(H[6], H[7], H[8]);
    U.HI0.value.set(Hi[0], Hi[1], Hi[2]);
    U.HI1.value.set(Hi[3], Hi[4], Hi[5]);
    U.HI2.value.set(Hi[6], Hi[7], Hi[8]);
  }

  setView(view) {
    if (!VIEWS.includes(view)) return;
    this.params.view = view;
    this.applyParams();
    this.emit('params');
  }

  trigger() {
    this.layers.trigger();
  }

  reset() {
    this.layers.reset();
  }

  setFrozen(on) {
    this.params.frozen = on;
    this.applyParams();
    this.emit('params');
  }

  /** İnce ayar (paralaks): projektör uzayında kaydırma/ölçek. big: Shift (×bigStep). */
  nudge(dx, dy, ds, big = false) {
    const N = config.calibration.nudge;
    const k = big ? N.bigStep : 1;
    const n = this.calib.nudge;
    n.x += dx * N.step * k;
    n.y += dy * N.step * k;
    n.scale = Math.max(N.scaleMin, n.scale + ds * N.scaleStep * k);
    this.calib.save();
    this.applyParams();
    this.emit('params');
  }

  async setCamera(id) {
    await this.cam.startWebcam(id);
    this.params.cameraId = id;
    this.emit('params');
  }

  async setModel(m) {
    safeSet(config.mediapipe.storageKey, m);
    await this.seg.load(m);
    this.params.model = this.seg.model;
    this.emit('params');
  }

  // =============================================================================================
  // Döngü
  // =============================================================================================

  #hasRVFC = false;
  #lastRvfc = 0;
  #lastVideoTime = -1;
  #testMask = false;
  #faceFrame = 0;
  #distVersion = -1;
  #distThr = -1;
  #lastT = performance.now();
  #rtKey = '';
  #outSizeKey = '';
  #previewSizeKey = '';
  #st = { frames: 0, segs: 0, segMs: 0, t0: performance.now() };

  #segmentFrame() {
    const { cam, seg, store, face } = this;
    if (this.#testMask || !cam.ready || !seg.task || store.frozen) return;
    if (cam.video.currentTime === this.#lastVideoTime) return;
    this.#lastVideoTime = cam.video.currentTime;
    seg.process(cam.video, store.bbox);
    if (config.face.enabled) {
      const aspect = this.camAspect;
      if (seg.landmarks !== null || seg.model?.startsWith('pose')) face.update(seg.landmarks, aspect);
      else if (++this.#faceFrame % config.face.everyN === 0) face.process(cam.video, aspect);
    }
    this.#st.segs++;
    this.#st.segMs += seg.lastMs;
  }

  /** Yüz elipsini gövde shader'ına (maske uv) ve parçacıklara (dünya) aktarır. */
  #updateFace() {
    const f = this.face.face;
    const U = this.U;
    const aspect = this.camAspect;
    const on = config.face.enabled && f.valid;
    // ADR-0006: kısma hiçbir yolla dimMin altına inemez (panel/sahne kaydı/kod).
    U.faceDim.value = on ? Math.min(1, Math.max(config.face.dimMin, config.face.dim)) * f.strength : 0;
    if (!on) return;
    U.faceC.value.set(f.cx, f.cy);
    U.faceR.value.set(f.rx / aspect, f.ry);
    const a = this.#fw0, b = this.#fw1, c = this.#fw2;
    if (!this.maskToWorld(f.cx, f.cy, a) || !this.maskToWorld(f.cx + f.rx / aspect, f.cy, b) || !this.maskToWorld(f.cx, f.cy + f.ry, c)) return;
    const rx = Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1e-3);
    const ry = Math.max(Math.hypot(c.x - a.x, c.y - a.y), 1e-3);
    U.faceWorld.value.set(a.x, a.y, rx, ry);
  }
  #fw0 = { x: 0, y: 0 };
  #fw1 = { x: 0, y: 0 };
  #fw2 = { x: 0, y: 0 };

  /** Projektör çözünürlüğü değişince render hedefi ve projektör kamerası. */
  #syncOutputSize() {
    const css = this.outputCssSize();
    const dpr = this.output.size()?.dpr ?? 1;
    const w = Math.max(1, Math.round(css.w * dpr)), h = Math.max(1, Math.round(css.h * dpr));
    const key = `${w}x${h}`;
    if (key === this.#rtKey) return;
    this.#rtKey = key;
    this.rt.setSize(w, h);
    this.postfx.setSize(w, h);
    this.outAspect = w / h;
    this.effectCamera.left = -this.outAspect;
    this.effectCamera.right = this.outAspect;
    this.effectCamera.updateProjectionMatrix();
    this.bodyQuad.scale.set(this.outAspect, 1, 1);
    this.#previewSizeKey = '';
  }
  outAspect = 16 / 9;

  /** Önizleme canvas'ını kapsayıcısına ve içeriği (kamera ya da projektör en-boyu) "contain" sığdırır. */
  #syncPreviewSize() {
    const c = this.previewCanvas;
    const cw = Math.max(1, c.clientWidth), ch = Math.max(1, c.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, config.preview.maxPixelRatio);
    const contentAspect = this.previewContentAspect();
    const key = `${cw}x${ch}@${dpr}:${contentAspect.toFixed(4)}`;
    if (key === this.#previewSizeKey) return;
    this.#previewSizeKey = key;
    this.previewTarget.setPixelRatio(dpr);
    this.previewTarget.setSize(cw, ch, false);
    const a = cw / ch;
    const cam = this.previewCamera;
    cam.left = -a;
    cam.right = a;
    cam.updateProjectionMatrix();
    const s = contentAspect > a ? a / contentAspect : 1;
    this.previewQuad.scale.set(contentAspect * s, s, 1);
  }

  /** Önizlemede gösterilen içeriğin en-boyu: simülasyon/maske = kamera, çıktı/hizalama = projektör. */
  previewContentAspect() {
    const v = this.params.view;
    return v === 'sim' || v === 'mask' ? this.camAspect : this.outAspect;
  }

  #syncOutTarget() {
    const s = this.output.size();
    const key = `${s.w}x${s.h}@${s.dpr}`;
    if (key === this.#outSizeKey) return;
    this.#outSizeKey = key;
    this.outTarget.setPixelRatio(s.dpr);
    this.outTarget.setSize(s.w, s.h, false);
  }

  #frame() {
    const now = performance.now();
    const dt = Math.min((now - this.#lastT) / 1000, 0.1);
    this.#lastT = now;
    const { renderer, store, dist } = this;

    // Segmentasyon yedeği: RVFC yoksa ya da takıldıysa (gizli pencere vb.)
    if (!this.#hasRVFC || now - this.#lastRvfc > 250) this.#segmentFrame();

    const thr = this.maskThreshold();
    if (store.version !== this.#distVersion || thr !== this.#distThr) {
      this.#distVersion = store.version;
      this.#distThr = thr;
      dist.update(store, thr);
    }
    if (this.maskTexNode.value !== store.texture) this.maskTexNode.value = store.texture;
    if (this.distTexNode.value !== dist.texture) this.distTexNode.value = dist.texture;
    if (this.distOutTexNode.value !== dist.outTexture) this.distOutTexNode.value = dist.outTexture;

    this.#syncOutputSize();
    this.U.camAspect.value = this.camAspect;
    this.#updateFace();
    const isAlign = this.params.view === 'align';
    if (!isAlign) this.layers.update({ dt, now, camAspect: this.camAspect, outAspect: this.outAspect });
    for (const l of this.layers.list) for (const o of l.instance.objects ?? []) o.visible = l.enabled && !isAlign;

    // 1) projektör sahnesi → rt
    renderer.setRenderTarget(this.rt);
    renderer.render(this.effectScene, this.effectCamera);
    renderer.setRenderTarget(null);
    const outConnected = this.outTarget && this.output.connected;
    if (outConnected) {
      renderer.setCanvasTarget(this.outTarget); // son işlem pass'leri çizim tamponu boyutunu buradan alır
      this.#syncOutTarget();
    }
    // 1b) son işlem → rtPost (hizalamada kapalı: kontrol görüntüsü bozulmasın)
    const post = this.postfx.active && !isAlign;
    if (post) this.postfx.render(renderer);
    this.outTexNode.value = post ? this.postfx.texture : this.rt.texture;
    // 2) rt/rtPost → projektör penceresi
    if (outConnected) renderer.render(this.blitScene, this.blitCamera);
    // 3) önizleme (kontrol penceresi gizliyse ya da önizleme sekmesi görünmüyorsa atla)
    if (!document.hidden && this.previewCanvas.clientWidth > 0) {
      renderer.setCanvasTarget(this.previewTarget);
      this.#syncPreviewSize();
      renderer.render(this.previewScene, this.previewCamera);
    }
    renderer.setCanvasTarget(this.previewTarget);

    this.#updateStats(now);
  }

  #updateStats(now) {
    const st = this.#st;
    st.frames++;
    const sdt = now - st.t0;
    if (sdt < config.hud.statsIntervalMs) return;
    const { seg, cam, store, face, calib, calibUI } = this;
    const segMs = st.segs ? st.segMs / st.segs : 0;
    this.stats = {
      fps: (st.frames * 1000) / sdt,
      frameMs: sdt / st.frames,
      segFps: (st.segs * 1000) / sdt,
      segMs,
      model: seg.model ?? '…',
      delegate: seg.delegate,
      crop: seg.crop ? `kırpma ${seg.crop.w}px` : 'tam kare',
      camera: `${cam.width}×${cam.height} · ${cam.source}`,
      mask: `${store.width}×${store.height}${store.frozen ? ' · donduruldu' : ''}`,
      face: !config.face.enabled ? 'kapalı' : face.face.valid ? 'bulundu' : 'aranıyor',
      faceMs: face.lastMs ?? 0,
      calib: calib.valid
        ? { method: calib.method, points: calib.proj.length, errorPx: calib.errorPx, mismatch: calib.screenMismatch }
        : null,
      latency: calibUI.latency,
      calibMessage: calibUI.message,
      busy: calibUI.busy,
      output: this.output.connected ? this.output.size() : null,
      layers: this.layers.list.map((l) => ({
        id: l.id,
        name: l.manifest.name,
        enabled: l.enabled,
        phase: l.instance.phase?.() ?? '',
        stats: l.instance.stats?.() ?? [],
      })),
    };
    st.frames = st.segs = st.segMs = 0;
    st.t0 = now;
    this.emit('stats', this.stats);
  }
}

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* yok say */
  }
}
