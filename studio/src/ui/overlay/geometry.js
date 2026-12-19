// geometry.js: 2B overlay'ın SAF geometrisi ve çizim hazırlığı (F8b1 T24; DOM/canvas/three yok, Vitest ile sınanır).
// Kamera uzayı uv (u sağa, v aşağı, [0,1]) → overlay kutusu pikseli. Oturtma ve ayna kuralı önizleme ile aynıdır
// (core/render/previewGeometry.js: fitRect, uvToRect, mapU). Ayna yalnız kamera tabanlı görünümlerde (Çıktı hiç aynalanmaz).
import { fitRect, uvToRect } from '../../core/render/previewGeometry.js';
import { applyH } from '../../core/calib/homography.js';
import { HAND_CONNECTIONS, POSE_BODY_POINTS, POSE_CONNECTIONS } from '../../core/inputs/landmarkTopology.js';
import { PROJECTOR_CORNERS } from '../../core/render/overlayMath.js';

export { createSampler, edgeToRgba } from '../../core/render/overlayMath.js';

/** Overlay yönünde etkin ayna: kullanıcı ayarı ve görünüm Çıktı/Düzenle değil (Düzenle'de önizleme de aynasız, ADR-0029). */
export function effectiveMirror(view, mirror) {
  return Boolean(mirror) && view !== 'output' && view !== 'edit' && view !== 'surfaces';
}

/**
 * Kamera karesinin overlay kutusundaki dikdörtgeni (contain). Kare boyutu yoksa yedek en-boy oranı.
 * @param {{w:number,h:number}} box @param {{width:number,height:number}|null} frame @param {number} fallbackAspect
 */
export function cameraRect(box, frame, fallbackAspect) {
  const fw = frame && frame.width > 0 && frame.height > 0 ? frame.width : fallbackAspect;
  const fh = frame && frame.width > 0 && frame.height > 0 ? frame.height : 1;
  return fitRect(fw, fh, box.w, box.h, 'contain');
}

const finite = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);

/**
 * Yüz elipsi (kamera uzayı; rx en-boy düzeltilmiş: yükseklik birimi) → piksel. Merkez ayna kuralıyla; yarıçaplar `rect.h` ile.
 * @returns {{x:number,y:number,rx:number,ry:number}|null}
 */
export function ellipseToPx(e, rect, mirror) {
  if (!e || ![e.cx, e.cy, e.rx, e.ry].every(Number.isFinite) || !(e.rx > 0) || !(e.ry > 0)) return null;
  const c = uvToRect(e.cx, e.cy, rect, mirror);
  return { x: c.x, y: c.y, rx: e.rx * rect.h, ry: e.ry * rect.h };
}

/**
 * Landmark listesi → nokta ve çizgi parçaları (px). Görünürlüğü `minVisibility` altı olan nokta ve ona bağlı çizgi atlanır.
 * @param {Array<{x:number,y:number,visibility?:number}>|null} landmarks
 * @param {ReadonlyArray<readonly [number, number]>} connections
 * @param {ReadonlyArray<number>|null} pointIdx  null: hepsi
 * @returns {{ points: Array<{x:number,y:number}>, segments: Array<[number,number,number,number]> }}
 */
export function landmarkShapes(landmarks, connections, pointIdx, rect, mirror, minVisibility) {
  const out = { points: [], segments: [] };
  if (!landmarks) return out;
  const px = new Map();
  const at = (i) => {
    if (px.has(i)) return px.get(i);
    const p = landmarks[i];
    const ok = finite(p) && (p.visibility ?? 1) >= minVisibility;
    const v = ok ? uvToRect(p.x, p.y, rect, mirror) : null;
    px.set(i, v);
    return v;
  };
  const idx = pointIdx ?? landmarks.map((_, i) => i);
  for (const i of idx) {
    const v = at(i);
    if (v) out.points.push(v);
  }
  for (const [a, b] of connections) {
    const A = at(a), B = at(b);
    if (A && B) out.segments.push([A.x, A.y, B.x, B.y]);
  }
  return out;
}

export const poseShapes = (landmarks, rect, mirror, minVisibility) => landmarkShapes(landmarks, POSE_CONNECTIONS, POSE_BODY_POINTS, rect, mirror, minVisibility);

/** `hands()` çıktısı ({hands:[{landmarks}]}) → tüm elleri tek şekil listesinde birleştirir. */
export function handShapes(hands, rect, mirror) {
  const out = { points: [], segments: [] };
  for (const h of hands?.hands ?? []) {
    const s = landmarkShapes(h.landmarks, HAND_CONNECTIONS, null, rect, mirror, 0);
    out.points.push(...s.points);
    out.segments.push(...s.segments);
  }
  return out;
}

/** Kırpma dikdörtgeni (kamera uzayı uv {x,y,w,h}) → piksel dikdörtgeni; ayna x'i çevirir. Geçersizse null. */
export function cropToPx(crop, rect, mirror) {
  if (!crop || ![crop.x, crop.y, crop.w, crop.h].every(Number.isFinite) || !(crop.w > 0) || !(crop.h > 0)) return null;
  const a = uvToRect(crop.x, crop.y, rect, mirror);
  const b = uvToRect(crop.x + crop.w, crop.y + crop.h, rect, mirror);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

/**
 * Kalibrasyon: kamera noktaları (cam, uv) ve çıktı çerçevesi (projektör köşeleri H ile kamera uzayına) → px.
 * H: proj → cam (Calibration.Heff). Kalibrasyon geçersizse null.
 * @param {{valid:boolean, cam:number[][], Heff:number[]}|null} calib
 * @returns {{ points: Array<{x:number,y:number}>, frame: Array<{x:number,y:number}> }|null}
 */
export function calibrationShapes(calib, rect, mirror) {
  if (!calib || !calib.valid) return null;
  const points = (calib.cam ?? []).filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => uvToRect(p[0], p[1], rect, mirror));
  const frame = [];
  for (const [u, v] of PROJECTOR_CORNERS) {
    const q = applyH(calib.Heff, u, v);
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return { points, frame: [] };
    frame.push(uvToRect(q.x, q.y, rect, mirror));
  }
  return { points, frame };
}
