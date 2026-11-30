// faceTracker.js — yüz elipsi (maske uzayı, u sağa, v aşağı). Yapraklar yüzden doğmasın ve projektör ışığı
// gözlere gitmesin diye (faceDim). Kaynak: PoseLandmarker lite yüz noktaları (0 burun, 1–6 gözler, 7–8 kulaklar,
// 9–10 ağız). Ana segmentasyon modeli pose ise onun noktaları kullanılır, ayrı model çalışmaz.

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { config } from '../config.js';

const FACE_IDX = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export class FaceTracker {
  task = null;
  /** Yumuşatılmış elips: merkez (maske uv), yarıçaplar en-boy düzeltilmiş birimde (kare yüksekliği). */
  face = { valid: false, cx: 0.5, cy: 0.3, rx: 0, ry: 0, strength: 0 };
  lastMs = 0;
  #lastTs = -1;
  #lostAt = -1;

  async load(delegate) {
    const fileset = await FilesetResolver.forVisionTasks(config.mediapipe.wasmPath);
    this.task = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: config.mediapipe.models[config.face.model].path, delegate },
      runningMode: 'VIDEO',
      outputSegmentationMasks: false,
      ...config.mediapipe.pose,
    });
  }

  /** Kendi modeliyle kareyi işler. */
  process(video, aspect) {
    if (!this.task) return;
    let ts = performance.now();
    if (ts <= this.#lastTs) ts = this.#lastTs + 1;
    this.#lastTs = ts;
    const t0 = performance.now();
    const res = this.task.detectForVideo(video, ts);
    this.lastMs = performance.now() - t0;
    this.update(res.landmarks?.[0] ?? null, aspect);
  }

  /** Dışarıdan gelen pose noktalarıyla (ana model pose ise) ya da kendi sonucuyla günceller. */
  update(landmarks, aspect) {
    const F = config.face;
    const f = this.face;
    const pts = landmarks ? FACE_IDX.map((i) => landmarks[i]).filter((p) => p && (p.visibility ?? 1) >= F.minVisibility) : [];
    const now = performance.now();
    if (pts.length < F.minPoints) {
      if (this.#lostAt < 0) this.#lostAt = now;
      if (now - this.#lostAt > F.holdMs) f.valid = false;
      f.strength = f.valid ? f.strength : Math.max(0, f.strength - F.fadeStep);
      return;
    }
    this.#lostAt = -1;
    // En-boy düzeltilmiş uzayda (x * aspect) kutu → elips.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) {
      const x = p.x * aspect;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    const nose = landmarks[0] && (landmarks[0].visibility ?? 1) >= F.minVisibility ? landmarks[0] : null;
    const cx = nose ? nose.x : (x0 + x1) / 2 / aspect;
    const cy = (nose ? nose.y : (y0 + y1) / 2) + F.centerShiftY * (x1 - x0);
    // Noktalar kulaktan kulağa yaklaşık kafa genişliğini verir (profilde daralır → alt sınır yükseklikten).
    const rx = Math.max(((x1 - x0) / 2) * F.scaleX, (y1 - y0) * F.minFromHeight);
    const ry = rx * F.aspectY;
    const a = f.valid ? F.smooth : 1;
    f.cx += (cx - f.cx) * a;
    f.cy += (cy - f.cy) * a;
    f.rx += (rx - f.rx) * a;
    f.ry += (ry - f.ry) * a;
    f.valid = true;
    f.strength = 1;
  }

  /** Yalnız ?testmask=1: sentetik silüetin başına uygun sabit elips (segmentasyon yok). Kısma platformda yapılır. */
  setTest(shape) {
    const rx = shape.headR * config.face.scaleX;
    Object.assign(this.face, { valid: true, cx: 0.5, cy: shape.headY, rx, ry: rx * config.face.aspectY, strength: 1 });
  }

  /** (u, v) maske uv'si elipsin (1 + margin) katı içinde mi? */
  contains(u, v, aspect, margin = 0) {
    const f = this.face;
    if (!f.valid || f.rx <= 0) return false;
    const dx = ((u - f.cx) * aspect) / f.rx, dy = (v - f.cy) / f.ry;
    const k = 1 + margin;
    return dx * dx + dy * dy < k * k;
  }
}
