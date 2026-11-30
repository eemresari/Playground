// calibrationUI.js — kalibrasyon overlay'i (2D canvas, projektör penceresinde WebGPU canvas'ının üstünde).
//  Hedef pencere setTarget() ile değişir: projektör penceresi açıksa orada, değilse kontrol penceresinde çizilir.
//  • Manuel (C): projektörde 4 numaralı artı + köşede canlı kamera penceresi. Artıları duvara yay,
//    kamera penceresinde aynı numaralı noktayı artının göründüğü yere sürükle → H anında hesaplanır.
//  • Otomatik: ızgaradaki noktaları tek tek yansıtır, kamerada bulur (fark + ağırlıklı merkez), en küçük kareler H.
//  • Gecikme: tam ekran beyaz flaş → kameranın ilk parlak karesine kadar geçen süre (tur gecikmesi).

import { config } from '../config.js';
import { CamProbe, wait } from './camProbe.js';
import { applyH, residuals, solveHomography } from './homography.js';

const PIP_CORNERS = ['br', 'bl', 'tl', 'tr'];

export class CalibrationUI {
  active = false; // manuel mod açık
  busy = false; // otomatik/gecikme çalışıyor
  message = '';
  latency = null; // { median, min, max, n }

  #canvas = document.createElement('canvas');
  #ctx = this.#canvas.getContext('2d');
  /** Overlay'in çizildiği pencere (projektör penceresi ya da kontrol penceresi). */
  win = window;
  #winListeners = [];
  #drag = null; // { kind: 'proj'|'cam', i }
  #pipCorner = 0;
  #raf = 0;
  #abort = false;

  /**
   * @param {import('./calibration.js').Calibration} calib
   * @param {import('../input/camera.js').CameraInput} cam
   * @param {{onBusy?:(on:boolean)=>void, onChange?:()=>void}} hooks
   */
  constructor(calib, cam, hooks = {}) {
    this.calib = calib;
    this.cam = cam;
    this.hooks = hooks;
    this.#canvas.className = 'calib-overlay';
    // Projektör penceresinde uygulamanın CSS'i yok: stil satır içi.
    Object.assign(this.#canvas.style, {
      position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh', touchAction: 'none', zIndex: '20',
    });
    this.#canvas.hidden = true;
    this.#canvas.addEventListener('pointerdown', (e) => this.#onDown(e));
    this.#canvas.addEventListener('pointermove', (e) => this.#onMove(e));
    this.#canvas.addEventListener('pointerup', (e) => this.#onUp(e));
    this.#canvas.addEventListener('pointercancel', (e) => this.#onUp(e));
    this.setTarget(window);
  }

  /** Overlay'i başka bir pencereye taşır (aynı origin). Çalışan bir otomatik ölçüm varsa iptal edilir. */
  setTarget(win) {
    if (win === this.win && this.#canvas.isConnected) return;
    if (this.busy) this.#abort = true;
    for (const [w, type, fn] of this.#winListeners) {
      try {
        w.removeEventListener(type, fn);
      } catch {
        /* kapanmış pencere */
      }
    }
    this.#winListeners = [];
    const wasActive = this.active;
    if (wasActive) this.toggle(false);
    this.win = win;
    win.document.body.appendChild(this.#canvas);
    const on = (type, fn) => {
      win.addEventListener(type, fn);
      this.#winListeners.push([win, type, fn]);
    };
    on('resize', () => this.#resize());
    on('keydown', (e) => {
      if (this.busy && e.key === 'Escape') this.#abort = true;
    });
    this.#resize();
    if (wasActive) this.toggle(true);
  }

  /** Ana pencerede de Esc otomatik ölçümü iptal etsin (projektör penceresi odakta olmayabilir). */
  abort() {
    if (this.busy) this.#abort = true;
  }

  get camSize() {
    return { w: this.cam.width, h: this.cam.height };
  }

  // --- Manuel ----------------------------------------------------------------

  toggle(on = !this.active) {
    if (this.busy) return;
    this.active = on;
    // Otomatik kalibrasyondan kalan ızgara noktaları varsa manuel düzenleme 4 köşeye döner.
    if (on && this.calib.proj.length !== 4) this.#reduceToFour();
    this.#show(on);
    this.#canvas.style.cursor = on ? 'crosshair' : '';
    try {
      this.win.cancelAnimationFrame(this.#raf);
    } catch {
      /* kapanmış pencere */
    }
    if (on) this.#loop();
  }

  cyclePip() {
    this.#pipCorner = (this.#pipCorner + 1) % PIP_CORNERS.length;
  }

  #loop = () => {
    if (!this.active) return;
    this.#drawManual();
    this.#raf = this.win.requestAnimationFrame(this.#loop);
  };

  #resize() {
    const dpr = this.win.devicePixelRatio || 1;
    this.#canvas.width = Math.round(this.win.innerWidth * dpr);
    this.#canvas.height = Math.round(this.win.innerHeight * dpr);
    this.#ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  #show(on) {
    this.#canvas.hidden = !on;
  }

  /** Kamera penceresinin ekrandaki dikdörtgeni (CSS px). */
  #pipRect() {
    const C = config.calibration;
    const W = this.win.innerWidth, H = this.win.innerHeight;
    const w = W * C.pipWidth;
    const h = w * ((this.cam.height || 9) / (this.cam.width || 16));
    const m = C.pipMargin;
    const c = PIP_CORNERS[this.#pipCorner];
    const x = c.includes('r') ? W - w - m : m;
    const y = c.includes('b') ? H - h - m : m;
    return { x, y, w, h };
  }

  #drawManual() {
    const C = config.calibration;
    const g = this.#ctx;
    const W = this.win.innerWidth, H = this.win.innerHeight;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);

    g.font = C.font;
    g.fillStyle = C.textColor;
    const lines = [
      'KALİBRASYON',
      '1) Artıları duvarda kişinin duracağı alana yay',
      '2) Kamera penceresinde aynı numaralı halkayı artının göründüğü yere sürükle',
      'C: çık · V: kamera penceresini taşı · Kurulum sekmesi: otomatik / gecikme',
    ];
    lines.forEach((l, k) => g.fillText(l, C.pipMargin, H - C.pipMargin - (lines.length - 1 - k) * 18));

    // Projektör artıları (duvara düşenler).
    this.calib.proj.slice(0, 4).forEach(([u, v], i) => this.#cross(u * W, v * H, C.colors[i], i + 1, C.crossSize));

    // Kamera penceresi.
    const r = this.#pipRect();
    if (this.cam.ready) g.drawImage(this.cam.video, r.x, r.y, r.w, r.h);
    g.strokeStyle = C.pipBorder;
    g.lineWidth = 1;
    g.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1);
    this.calib.cam.slice(0, 4).forEach(([u, v], i) => {
      const x = r.x + u * r.w, y = r.y + v * r.h;
      g.strokeStyle = C.colors[i];
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, C.handleRadius * 0.6, 0, Math.PI * 2);
      g.stroke();
      this.#label(x + C.handleRadius * 0.7, y - C.handleRadius * 0.7, String(i + 1), C.colors[i]);
    });

  }

  #cross(x, y, color, n, size) {
    const g = this.#ctx;
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x - size, y);
    g.lineTo(x + size, y);
    g.moveTo(x, y - size);
    g.lineTo(x, y + size);
    g.stroke();
    g.beginPath();
    g.arc(x, y, size * 0.35, 0, Math.PI * 2);
    g.stroke();
    this.#label(x + size * 0.45, y - size * 0.45, String(n), color);
  }

  #label(x, y, text, color) {
    const g = this.#ctx;
    g.font = config.calibration.font;
    g.fillStyle = color;
    g.fillText(text, x, y);
  }

  #hit(e) {
    const C = config.calibration;
    const W = this.win.innerWidth, H = this.win.innerHeight;
    const r = this.#pipRect();
    const R = C.handleRadius;
    let best = null, bestD = Infinity;
    const consider = (kind, i, x, y) => {
      const d = Math.hypot(e.clientX - x, e.clientY - y);
      if (d < R && d < bestD) {
        best = { kind, i };
        bestD = d;
      }
    };
    // Kamera halkaları önce (pencere artıların üstünde çizilir).
    this.calib.cam.slice(0, 4).forEach(([u, v], i) => consider('cam', i, r.x + u * r.w, r.y + v * r.h));
    if (best) return best;
    this.calib.proj.slice(0, 4).forEach(([u, v], i) => consider('proj', i, u * W, v * H));
    return best;
  }

  #onDown(e) {
    if (!this.active) return;
    this.#drag = this.#hit(e);
    if (this.#drag) {
      try {
        this.#canvas.setPointerCapture(e.pointerId);
      } catch {
        /* sentetik olay */
      }
    }
  }

  #onMove(e) {
    const d = this.#drag;
    if (!d) return;
    if (d.kind === 'proj') {
      this.calib.proj[d.i] = [clamp01(e.clientX / this.win.innerWidth), clamp01(e.clientY / this.win.innerHeight)];
    } else {
      const r = this.#pipRect();
      this.calib.cam[d.i] = [clamp01((e.clientX - r.x) / r.w), clamp01((e.clientY - r.y) / r.h)];
    }
  }

  #onUp() {
    if (!this.#drag) return;
    this.#drag = null;
    if (!this.calib.solve(this.camSize, 'manuel')) this.message = 'kalibrasyon: noktalar dejenere (3 nokta aynı doğruda?)';
    else this.message = '';
    this.hooks.onChange?.();
  }

  /** Mevcut H'yi koruyarak 4 köşeye indirger: projektör köşeleri varsayılan, kamera = H·proj. */
  #reduceToFour() {
    const p = { x: 0, y: 0, w: 1 };
    const proj = config.calibration.defaultPoints.map((q) => [...q]);
    this.calib.proj = proj;
    this.calib.cam = proj.map(([u, v]) => {
      applyH(this.calib.H, u, v, p);
      return [p.x, p.y];
    });
  }

  // --- Otomatik ----------------------------------------------------------------

  async #runBusy(fn) {
    if (this.busy || !this.cam.ready) {
      this.message = this.cam.ready ? this.message : 'kamera hazır değil';
      return null;
    }
    const wasActive = this.active;
    if (wasActive) this.toggle(false);
    this.busy = true;
    this.#abort = false;
    this.#show(true);
    this.#canvas.style.cursor = 'none';
    this.#fill('#000');
    this.hooks.onBusy?.(true);
    try {
      return await fn();
    } catch (e) {
      this.message = `hata: ${e.message ?? e}`;
      console.error(e);
      return null;
    } finally {
      this.busy = false;
      this.#canvas.style.cursor = '';
      this.hooks.onBusy?.(false);
      this.#show(false);
      if (wasActive) this.toggle(true);
    }
  }

  #fill(color) {
    this.#ctx.fillStyle = color;
    this.#ctx.fillRect(0, 0, this.win.innerWidth, this.win.innerHeight);
  }

  #dot(u, v, radius) {
    this.#fill('#000');
    const g = this.#ctx;
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(u * this.win.innerWidth, v * this.win.innerHeight, radius, 0, Math.PI * 2);
    g.fill();
  }

  /** Projektör ızgarasını tek tek yansıtıp kamerada bulur. */
  runAuto() {
    return this.#runBusy(async () => {
      const A = config.calibration.auto;
      const probe = new CamProbe(this.cam.video, A.probeWidth);
      this.message = 'otomatik kalibrasyon… (Esc iptal)';
      await wait(A.warmupMs);

      const proj = [], camPts = [];
      for (let j = 0; j < A.rows; j++) {
        for (let i = 0; i < A.cols; i++) {
          if (this.#abort) throw new Error('iptal edildi');
          const u = lerp(A.margin, 1 - A.margin, A.cols > 1 ? i / (A.cols - 1) : 0.5);
          const v = lerp(A.margin, 1 - A.margin, A.rows > 1 ? j / (A.rows - 1) : 0.5);
          // Her nokta için hemen önceki siyah kare referans: yavaş pozlama/ortam değişimi elenir.
          const base = await probe.readAvg(A.framesAvg);
          this.#dot(u, v, A.dotRadius);
          await wait(A.settleMs);
          const cur = await probe.readAvg(A.framesAvg);
          const c = findBlob(cur, base, probe.width, probe.height, A);
          if (c) {
            proj.push([u, v]);
            camPts.push([(c.x + 0.5) / probe.width, (c.y + 0.5) / probe.height]);
          }
          this.#fill('#000');
          await wait(A.gapMs);
        }
      }
      const total = A.cols * A.rows;
      if (proj.length < 4) throw new Error(`sadece ${proj.length}/${total} nokta bulundu (oda karanlık mı, kamera duvarı görüyor mu?)`);

      // Aykırı değer eleme: kalıntısı medyanın çok üstünde olanları at, yeniden çöz.
      const camW = this.cam.width;
      let keep = proj.map((_, k) => k);
      const H0 = solveHomography(proj, camPts);
      if (!H0) throw new Error('nokta düzeni dejenere');
      const res = residuals(H0, proj, camPts).map((r) => r * camW);
      const med = [...res].sort((a, b) => a - b)[res.length >> 1];
      const lim = Math.max(A.outlierPx, A.outlierK * med);
      const filtered = keep.filter((k) => res[k] <= lim);
      if (filtered.length >= 4) keep = filtered;

      // Kalite kapısı: hata yüksekse mevcut kalibrasyona dokunma.
      const kp = keep.map((k) => proj[k]), kc = keep.map((k) => camPts[k]);
      const H1 = solveHomography(kp, kc);
      if (!H1) throw new Error('nokta düzeni dejenere');
      const r1 = residuals(H1, kp, kc);
      const err = (r1.reduce((a, b) => a + b, 0) / r1.length) * camW;
      if (err > A.maxErrorPx) {
        throw new Error(`hata çok yüksek (${err.toFixed(1)} px, ${keep.length}/${total} nokta) — kalibrasyon değiştirilmedi`);
      }

      this.calib.proj = keep.map((k) => proj[k]);
      this.calib.cam = keep.map((k) => camPts[k]);
      if (!this.calib.solve(this.camSize, 'otomatik')) throw new Error('çözüm başarısız');
      this.message = `otomatik kalibrasyon: ${keep.length}/${total} nokta, ort. hata ${this.calib.errorPx.toFixed(2)} px`;
      this.hooks.onChange?.();
      return true;
    });
  }

  // --- Gecikme -----------------------------------------------------------------

  measureLatency() {
    return this.#runBusy(async () => {
      const L = config.latency;
      const probe = new CamProbe(this.cam.video, L.probeWidth);
      this.message = 'gecikme ölçülüyor… (Esc iptal)';
      const meanOf = async (n) => {
        let s = 0;
        for (let k = 0; k < n; k++) {
          await probe.nextFrame();
          s += probe.mean();
        }
        return s / n;
      };
      await wait(L.warmupMs);
      const dark = await meanOf(L.levelFrames);
      this.#fill('#fff');
      await wait(L.settleMs);
      const white = await meanOf(L.levelFrames);
      this.#fill('#000');
      if (white - dark < L.minContrast) {
        throw new Error(`kamera flaşı görmüyor (siyah ${dark.toFixed(3)} / beyaz ${white.toFixed(3)})`);
      }
      const thr = (dark + white) / 2;

      const out = [];
      for (let k = 0; k < L.trials; k++) {
        if (this.#abort) throw new Error('iptal edildi');
        this.#fill('#000');
        await wait(L.gapMs);
        const t0 = await new Promise((res) =>
          this.win.requestAnimationFrame((t) => {
            this.#fill('#fff');
            // rAF zamanı hedef pencerenin saatinde; kamera karesi (camProbe) bu pencerenin saatinde → ortak saate çevir.
            res(t + this.win.performance.timeOrigin - performance.timeOrigin);
          })
        );
        for (;;) {
          const tf = await probe.nextFrame();
          if (probe.mean() > thr) {
            out.push(tf - t0);
            break;
          }
          if (tf - t0 > L.timeoutMs) break;
        }
      }
      this.#fill('#000');
      if (!out.length) throw new Error('hiçbir denemede flaş algılanmadı');
      out.sort((a, b) => a - b);
      this.latency = { median: out[out.length >> 1], min: out[0], max: out[out.length - 1], n: out.length };
      this.message = `gecikme: medyan ${this.latency.median.toFixed(0)} ms (${this.latency.min.toFixed(0)}–${this.latency.max.toFixed(0)}, ${out.length}/${L.trials})`;
      return this.latency;
    });
  }
}

/**
 * cur - base farkında en parlak lekenin ağırlıklı merkezi (probe pikseli). Bulunamazsa null.
 * @param {Float32Array} cur @param {Float32Array} base
 */
export function findBlob(cur, base, W, H, A) {
  let max = 0, mi = -1;
  for (let i = 0; i < cur.length; i++) {
    const d = cur[i] - base[i];
    if (d > max) {
      max = d;
      mi = i;
    }
  }
  if (max < A.minDiff) return null;
  const mx = mi % W, my = (mi / W) | 0;
  const R = A.searchRadius;
  const thr = max * A.centroidFrac;
  let sw = 0, sx = 0, sy = 0, inside = 0, stray = 0;
  for (let y = 0; y < H; y++) {
    const iny = Math.abs(y - my) <= R;
    for (let x = 0; x < W; x++) {
      const d = cur[y * W + x] - base[y * W + x] - thr;
      if (d <= 0) continue;
      if (!iny || Math.abs(x - mx) > R) {
        stray++; // lekenin dışında parlaklaşma: hareket/pozlama → güvenilmez
        continue;
      }
      inside++;
      sw += d;
      sx += d * x;
      sy += d * y;
    }
  }
  if (stray > inside * A.maxStray) return null;
  return sw > 0 ? { x: sx / sw, y: sy / sw } : { x: mx, y: my };
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
