// overlay.js: önizleme canvas'ının üstündeki 2B overlay (F8b1; plan kararı 4). DOM canvas, WebGPU'ya dokunmaz, three içe aktarmaz.
// Çizilenler: kenar alanı (dist.bytes → ton), iskelet (pose), el noktaları (hands), kırpma dikdörtgeni (vision.cropRect),
// yüz elipsi (HER görünümde ve her katman kapalıyken çizilir: kapatılamaz), Hizalama görünümünde kalibrasyon noktaları ve çıktı çerçevesi.
// Geometri ve ton hesabı saf: ./geometry.js (Vitest). Renkler CSS token'ından (`--<token>`), katman görünürlüğü/opaklığı vision-model'den.
//
// createOverlay({ model, data, config }) → { element, setView, tick, stats, dispose }
//   model   vision-model (katman görünürlüğü/opaklık, ayna)
//   data    { dist, vision, faceEllipse: () => { cx, cy, rx, ry } | null, frame?: () => {width, height} | null,
//             calibration?: { valid, cam, Heff, version } }   salt okunur kaynaklar; hepsi isteğe bağlıdır (yoksa o katman 0)
//   config  tam config (ui.vision.overlay, ui.preview, ui.statsWindow, safety.vision.minVisibility, inputs.camera)
//   element canvas (pointer-events: none; viewport paneli önizleme canvas'ının üstüne ekler)
//   setView(v)  önizleme görünümü değişti (ayna ve Hizalama kuralı; katman görünürlüğü model.visibility())
//   tick()      UI saatinde her karede çağrılır; girdi değişmediyse yeniden çizmez
//   stats()     { view, frames, drawn, draws: { [katman]: çizilen öğe/piksel sayısı, kalibrasyon }, drawMs: { p95, n },
//               ellipse: {x,y,rx,ry}|null (son çizilen, overlay kutusu CSS px), rect: {x,y,w,h}, mirror, size: {w,h} }  (test.overlay.stats)
//     draws: kamera/maske çizmez (GPU); kirpma 0|1 (dikdörtgen); kenar alanı = tonlu piksel sayısı; iskelet/el = nokta sayısı;
//            yuzKoruma 0|1; kalibrasyon = nokta sayısı. Katman kapalıyken o katmanın sayacı 0.
//   dispose()
import { PROJECTOR_CORNERS } from '../../core/render/overlayMath.js';
import { calibrationShapes, cameraRect, cropToPx, createSampler, edgeToRgba, effectiveMirror, ellipseToPx, handShapes, poseShapes } from './geometry.js';

/**
 * @param {{ model: ReturnType<import('../vision-model.js').createVisionModel>, data?: object, config: object }} o
 */
export function createOverlay({ model, data = {}, config }) {
  const element = document.createElement('canvas');
  element.className = 'vp-overlay';
  element.setAttribute('aria-hidden', 'true');
  // Önizleme canvas'ını örter, fare olaylarını geçirir (stil dosyasına bağlı olmasın)
  element.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  const ov = config.ui.vision.overlay;
  const camCfg = config.inputs.camera;
  const fallbackAspect = camCfg.width / camCfg.height;
  const minVis = config.safety.vision.minVisibility;
  const layerDefs = config.ui.vision.layers;
  const zero = () => ({ ...Object.fromEntries(layerDefs.map((l) => [l.id, 0])), kalibrasyon: 0 });

  const ctx = element.getContext('2d');
  const samples = createSampler(config.ui.statsWindow);
  let view = config.ui.preview.defaultView;
  let frames = 0;
  let drawn = 0;
  let draws = zero();
  let rectOut = { x: 0, y: 0, w: 0, h: 0 };
  let mirrorOut = false;
  let ellipseOut = null;
  let size = { w: 0, h: 0, dpr: 1 };
  let modelDirty = true;
  let layers = new Map();
  let vis = {};
  let lastKey = null;
  let lastRefs = [null, null, null];
  let colors = new Map(); // token → çözülmüş CSS rengi (boşsa tekrar denenir)
  let edgeCanvas = null; // kenar alanı ton dokusu (dist boyutunda)
  let edgeImage = null;
  let edgeStamp = '';
  let edgeCount = 0;

  let epoch = 0; // model değişim sayacı (yeniden çizim anahtarı)
  const unsub = model.subscribe(() => {
    modelDirty = true;
    epoch++;
  });
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => measure()) : null;
  ro?.observe(element);

  function measure() {
    const dpr = globalThis.devicePixelRatio || 1;
    const w = element.clientWidth, h = element.clientHeight;
    if (w === size.w && h === size.h && dpr === size.dpr) return;
    size = { w, h, dpr };
    element.width = Math.max(1, Math.round(w * dpr));
    element.height = Math.max(1, Math.round(h * dpr));
    lastKey = null; // yeniden çiz
  }

  function colorOf(token) {
    let c = colors.get(token);
    if (!c) {
      c = element.isConnected ? getComputedStyle(element).getPropertyValue(`--${token}`).trim() : '';
      if (c) colors.set(token, c);
    }
    return c || 'currentColor';
  }

  function refreshModel() {
    layers = new Map(model.layers().map((l) => [l.id, l]));
    vis = model.visibility();
    modelDirty = false;
  }

  function drawEdge(rect, mirror, opacity) {
    const dist = data.dist;
    if (!dist || !(dist.width > 0) || !(dist.height > 0)) return 0;
    const stamp = `${dist.version}:${dist.sizeVersion}:${opacity}`;
    if (!edgeCanvas || edgeCanvas.width !== dist.width || edgeCanvas.height !== dist.height) {
      edgeCanvas = document.createElement('canvas');
      edgeCanvas.width = dist.width;
      edgeCanvas.height = dist.height;
      edgeImage = edgeCanvas.getContext('2d').createImageData(dist.width, dist.height);
      edgeStamp = '';
    }
    if (stamp !== edgeStamp) {
      edgeCount = edgeToRgba(dist.bytes, dist.width, dist.height, ov.edgeRgb, opacity, edgeImage.data);
      edgeCanvas.getContext('2d').putImageData(edgeImage, 0, 0);
      edgeStamp = stamp;
    }
    if (!edgeCount) return 0;
    ctx.save();
    if (mirror) {
      ctx.translate(rect.x + rect.w, rect.y);
      ctx.scale(-1, 1);
      ctx.drawImage(edgeCanvas, 0, 0, rect.w, rect.h);
    } else ctx.drawImage(edgeCanvas, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
    return edgeCount;
  }

  function drawShapes(shapes, color, opacity) {
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = ov.lineWidthPx;
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of shapes.segments) {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
    for (const p of shapes.points) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, ov.pointRadiusPx, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return shapes.points.length;
  }

  function draw(rect, mirror, ellipse) {
    const t0 = performance.now();
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    const d = zero();
    const op = (id) => layers.get(id)?.opacity ?? 1;
    const tok = (id) => colorOf(layers.get(id)?.token ?? id);

    if (vis.kenar) d.kenar = drawEdge(rect, mirror, op('kenar'));
    if (vis.kirpma) {
      const px = cropToPx(data.vision?.cropRect?.() ?? null, rect, mirror);
      if (px) {
        ctx.globalAlpha = op('kirpma');
        ctx.strokeStyle = tok('kirpma');
        ctx.lineWidth = ov.lineWidthPx;
        ctx.strokeRect(px.x, px.y, px.w, px.h);
        ctx.globalAlpha = 1;
        d.kirpma = 1;
      }
    }
    if (vis.iskelet) d.iskelet = drawShapes(poseShapes(data.vision?.pose?.()?.landmarks ?? null, rect, mirror, minVis), tok('iskelet'), op('iskelet'));
    if (vis.el) d.el = drawShapes(handShapes(data.vision?.hands?.() ?? null, rect, mirror), tok('el'), op('el'));
    if (view === 'align') {
      const c = calibrationShapes(data.calibration ?? null, rect, mirror);
      if (c) {
        const color = colorOf('warn');
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = ov.lineWidthPx;
        if (c.frame.length === PROJECTOR_CORNERS.length) {
          ctx.beginPath();
          ctx.moveTo(c.frame[0].x, c.frame[0].y);
          for (let i = 1; i < c.frame.length; i++) ctx.lineTo(c.frame[i].x, c.frame[i].y);
          ctx.closePath();
          ctx.stroke();
        }
        for (const p of c.points) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, ov.pointRadiusPx, 0, Math.PI * 2);
          ctx.fill();
        }
        d.kalibrasyon = c.points.length;
      }
    }
    // Yüz elipsi: koşulsuz (görünürlük anahtarı okunmaz). Elips yoksa çizilmez.
    const ep = ellipseToPx(ellipse, rect, mirror);
    ellipseOut = ep;
    if (ep) {
      ctx.globalAlpha = ov.ellipseAlpha;
      ctx.strokeStyle = colorOf(layers.get('yuzKoruma')?.token ?? 'ok');
      ctx.lineWidth = ov.lineWidthPx;
      ctx.beginPath();
      ctx.ellipse(ep.x, ep.y, ep.rx, ep.ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      d.yuzKoruma = 1;
    }
    draws = d;
    drawn++;
    samples.add(performance.now() - t0);
  }

  function tick() {
    frames++;
    if (!ctx) return;
    if (!size.w || !size.h) measure();
    if (!size.w || !size.h) return;
    if (modelDirty) refreshModel();
    const frame = data.frame?.() ?? null;
    const ellipse = data.faceEllipse?.() ?? null;
    const pose = data.vision?.pose?.() ?? null;
    const hands = data.vision?.hands?.() ?? null;
    const crop = data.vision?.cropRect?.() ?? null;
    const calib = data.calibration ?? null;
    const dist = data.dist;
    const mirror = effectiveMirror(view, model.mirror());
    const rect = cameraRect({ w: size.w, h: size.h }, frame, fallbackAspect);
    const key = [
      size.w, size.h, size.dpr, view, mirror, frame?.id ?? 0, frame?.width ?? 0, frame?.height ?? 0, ellipse?.cx, ellipse?.cy, ellipse?.rx, ellipse?.ry,
      dist?.version ?? 0, dist?.sizeVersion ?? 0, calib?.version ?? 0, calib?.valid ?? false, epoch,
    ];
    // Girdi nesneleri (pose/hands/crop) kare başına yeni donmuş nesne: kimlik karşılaştırması
    const refs = [pose, hands, crop];
    if (lastKey && lastRefs[0] === refs[0] && lastRefs[1] === refs[1] && lastRefs[2] === refs[2] && lastKey.length === key.length && lastKey.every((v, i) => Object.is(v, key[i]))) return;
    lastKey = key;
    lastRefs = refs;
    rectOut = rect;
    mirrorOut = mirror;
    draw(rect, mirror, ellipse);
  }
  return Object.freeze({
    element,
    setView(v) {
      view = v;
    },
    tick,
    stats: () => ({
      view,
      frames,
      drawn,
      draws: { ...draws },
      drawMs: { p95: samples.p95(), n: samples.n },
      ellipse: ellipseOut ? { ...ellipseOut } : null,
      rect: { ...rectOut },
      mirror: mirrorOut,
      size: { w: size.w, h: size.h },
    }),
    dispose() {
      unsub();
      ro?.disconnect();
      element.remove();
    },
  });
}
