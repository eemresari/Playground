// crop.js: segmentasyon girdisi için "kişiye kırpma" (legacy/app/src/input/segmenter.js #cropRect/#emitCropped kopyası).
// Önceki maskenin sınır kutusu etrafında kare bölge kesilip modele verilir → ince uzuvlar korunur. Saf: DOM/three yok;
// sayılar `config.inputs.vision.segmentation.crop` (enabled, margin, minSize, smooth, edgePx). Davranış legacy ile aynı.

/**
 * Kırpma durumu ve işlemleri.
 * @param {{ enabled: boolean, margin: number, minSize: number, smooth: number, edgePx: number }} cfg
 */
export function createCropper(cfg) {
  let smoothed = null; // yumuşatılmış kutu {cx, cy, s} (piksel, float)
  let fullNext = true; // sonraki kare tam kare (ilk kare / kırpma kenarına değen kişi)

  return {
    /**
     * Önceki maskenin sınır kutusundan kare kırpma bölgesi (piksel). Kişi yoksa / kenara değdiyse / kapalıysa null (tam kare).
     * @param {{empty:boolean,x0:number,y0:number,x1:number,y1:number}|null} bbox normalize, v aşağı
     * @returns {{x:number,y:number,w:number,h:number}|null}
     */
    rect(bbox, W, H) {
      if (!cfg.enabled || !bbox || bbox.empty || fullNext) {
        smoothed = null;
        return null;
      }
      const bx0 = bbox.x0 * W, bx1 = bbox.x1 * W, by0 = bbox.y0 * H, by1 = bbox.y1 * H;
      let side = Math.max(bx1 - bx0, by1 - by0) * (1 + 2 * cfg.margin);
      // Kişi (paylı kutu) kare kırpmaya sığmıyorsa tam kare: sığmayan kırpma kenara değer → sonraki kare tam → yine kırpma...
      // döngüsünde maske her karede kırpık/tam arasında gidip gelir (kırpma kenarında dikey çizgi + titreme; 2026-12-17 ölçümü,
      // kameraya yakın kişi 16:9 karede). Legacy'den fark.
      if (side > Math.min(H, W)) {
        smoothed = null;
        return null;
      }
      side = Math.min(Math.max(side, cfg.minSize * H), H, W);
      const target = { cx: (bx0 + bx1) / 2, cy: (by0 + by1) / 2, s: side };
      const f = smoothed;
      if (f) {
        f.cx += (target.cx - f.cx) * cfg.smooth;
        f.cy += (target.cy - f.cy) * cfg.smooth;
        // Büyüme anında (uzuv kaçmasın), küçülme yumuşak.
        f.s = target.s > f.s ? target.s : f.s + (target.s - f.s) * cfg.smooth;
      } else smoothed = target;
      const g = smoothed;
      const s = Math.round(Math.min(g.s, H, W));
      const x = Math.round(Math.min(Math.max(g.cx - s / 2, 0), W - s));
      const y = Math.round(Math.min(Math.max(g.cy - s / 2, 0), H - s));
      return { x, y, w: s, h: s };
    },

    /** Bu karenin sonucu işlendi: `touch` true ise sonraki kare tam kare (kişi kırpma kenarına değiyor). */
    done(touch) {
      fullNext = touch;
    },

    /** Kişi kayboldu / maske yok: sonraki kare tam kare. */
    lost() {
      fullNext = true;
    },

    reset() {
      smoothed = null;
      fullNext = true;
    },
  };
}

/**
 * Kırpma kenarı kare kenarı değilse ve kırpma maskesinin o kenarında kişi varsa kaçan parça olabilir → true
 * (sonraki kare tam kareden yapılır). `edgePx` kuralı: kenardan edgePx piksel içeride, 2 piksel adımlı tarama.
 * @param {Float32Array} data kırpılmış maske (mw × mh)
 * @param {{x:number,y:number}} rect kırpma bölgesi (W × H içinde)
 */
export function cropTouchesEdge(data, mw, mh, rect, W, H, isBackground, edgePx) {
  const cw = Math.min(mw, W - rect.x), ch = Math.min(mh, H - rect.y);
  const person = (v) => (isBackground ? 1 - v : v) > 0.5;
  const hit = (x, y) => person(data[y * mw + x]);
  for (let k = 0; k < edgePx; k++) {
    for (let x = 0; x < cw; x += 2) {
      if ((rect.y > 0 && hit(x, k)) || (rect.y + mh < H && hit(x, mh - 1 - k))) return true;
    }
    for (let y = 0; y < ch; y += 2) {
      if ((rect.x > 0 && hit(k, y)) || (rect.x + mw < W && hit(mw - 1 - k, y))) return true;
    }
  }
  return false;
}

/**
 * Kırpılmış maskeyi tam kare tampona yerleştirir; dışı "kişi yok" (arka plan modelinde 1, kişi modelinde 0).
 * Kenar kontrolü `cropTouchesEdge`. (F21c: segmenter sabit boyuta geçince gömme `maskResample.embedCropResampled`a gider.)
 * @param {Float32Array} data kırpılmış maske (mw × mh)
 * @param {Float32Array} full W × H hedef (üzerine yazılır)
 * @param {{x:number,y:number}} rect kırpma bölgesi
 * @returns {boolean} touch
 */
export function embedCropped(data, mw, mh, rect, W, H, isBackground, full, edgePx) {
  full.fill(isBackground ? 1 : 0);
  const cw = Math.min(mw, W - rect.x), ch = Math.min(mh, H - rect.y);
  for (let y = 0; y < ch; y++) full.set(data.subarray(y * mw, y * mw + cw), (rect.y + y) * W + rect.x);
  return cropTouchesEdge(data, mw, mh, rect, W, H, isBackground, edgePx);
}

/**
 * Maskedeki kişi sınır kutusu (normalize, v aşağı). Hız için 2 piksel adımlı tarama. Kişi yoksa `empty: true`.
 * @param {Float32Array} data w × h
 * @param {boolean} isBackground
 * @param {number} threshold
 */
export function maskBBox(data, w, h, isBackground, threshold) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y += 2) {
    const row = y * w;
    for (let x = 0; x < w; x += 2) {
      const v = isBackground ? 1 - data[row + x] : data[row + x];
      if (v > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { empty: true, x0: 0, y0: 0, x1: 1, y1: 1 };
  return { empty: false, x0: x0 / w, y0: y0 / h, x1: Math.min(1, (x1 + 2) / w), y1: Math.min(1, (y1 + 2) / h) };
}
