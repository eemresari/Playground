// edit-geometry.js: Düzenle görünümü çerçeve/ızgara geometrisi (F9b-3 T59, ADR-0029). Saf: DOM, three, core/render yok.
// Dünya uzayı projektör uzayıdır (ADR-0018 §3, ortografik kamera (-1,1,1,-1)): çerçeve merkezi (0,0),
// dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı pozitif. Ekran: sol-üst başlangıç, y aşağı.

const EPS = 1e-9;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** core/render/previewGeometry.fitRect(…, 'contain') ile aynı formül (K137: bu modül core/render içe aktarmaz). */
function fitContain(srcW, srcH, dstW, dstH) {
  const sa = srcW / srcH;
  const da = dstW / dstH;
  const fitWidth = sa >= da;
  const w = fitWidth ? dstW : dstH * sa;
  const h = fitWidth ? dstW / sa : dstH;
  return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
}

function validFrame(frame) {
  return !!frame && isNum(frame.x) && isNum(frame.y) && isNum(frame.w) && isNum(frame.h) && frame.w > 0 && frame.h > 0;
}

/**
 * Kutuya (en-boy outAspect) oturan çerçeve; kutu `{w,h}` ya da `{x,y,w,h}` (x,y yoksa 0).
 * @returns {{ x: number, y: number, w: number, h: number } | null}  geçersiz/sıfır kutu ya da oran → null
 */
export function frameRect(box, outAspect) {
  if (!box || !isNum(box.w) || !isNum(box.h) || !(box.w > 0) || !(box.h > 0)) return null;
  if (!isNum(outAspect) || !(outAspect > 0)) return null;
  const ox = isNum(box.x) ? box.x : 0;
  const oy = isNum(box.y) ? box.y : 0;
  const fit = fitContain(outAspect, 1, box.w, box.h);
  return { x: ox + fit.x, y: oy + fit.y, w: fit.w, h: fit.h };
}

/**
 * Düzenle'nin aktif en-boyu (F20b2, ADR-0046): yüzey içeriği görünümünde (`contentSurface` dolu) yüzeyin içerik en-boyu,
 * aksi halde çıktı en-boyu. Yüzey en-boyu geçersizse (yüzey yok/boyut okunamadı) çıktıya düşer (yanlış kutu çizilmez).
 * @param {number} outAspect  @param {string|null|undefined} contentSurface  @param {number|null|undefined} surfaceAspect
 */
export function activeAspect(outAspect, contentSurface, surfaceAspect) {
  if (typeof contentSurface === 'string' && contentSurface !== '' && isNum(surfaceAspect) && surfaceAspect > 0) return surfaceAspect;
  return outAspect;
}

/** Ekran noktası (kutu koordinatı) → dünya. Geçersiz çerçeve → null. */
export function screenToWorld(pt, frame, outAspect) {
  if (!validFrame(frame) || !pt || !isNum(pt.x) || !isNum(pt.y) || !isNum(outAspect) || !(outAspect > 0)) return null;
  const s = frame.h / 2; // piksel / dünya birimi (yatay ve dikey aynı)
  return { x: (pt.x - (frame.x + frame.w / 2)) / s, y: -(pt.y - (frame.y + frame.h / 2)) / s };
}

/** Dünya noktası → ekran (kutu koordinatı). Geçersiz çerçeve → null. */
export function worldToScreen(pt, frame, outAspect) {
  if (!validFrame(frame) || !pt || !isNum(pt.x) || !isNum(pt.y) || !isNum(outAspect) || !(outAspect > 0)) return null;
  const s = frame.h / 2;
  return { x: frame.x + frame.w / 2 + pt.x * s, y: frame.y + frame.h / 2 - pt.y * s };
}

/**
 * Merkezden simetrik ızgara çizgileri (dünya birimi). Çizgi konumu k × step; |pos| ≤ yarı boyut (kenara denk gelen dahil),
 * hiçbiri çerçeve dışında değil. Majör: merkez eksenleri ve merkezden her `majorEvery`. çizgi.
 * @returns {{ axis: 'v'|'h', pos: number, major: boolean }[]}  'v' dikey çizgi (x = pos), 'h' yatay (y = pos)
 */
export function gridLines(outAspect, step, majorEvery) {
  if (!isNum(outAspect) || !(outAspect > 0) || !isNum(step) || !(step > 0)) return [];
  const every = isNum(majorEvery) && majorEvery >= 1 ? Math.round(majorEvery) : 0;
  const out = [];
  const axisLines = (axis, half) => {
    const kMax = Math.floor(half / step + EPS);
    for (let k = -kMax; k <= kMax; k++) {
      const pos = k === 0 ? 0 : k * step;
      out.push({ axis, pos, major: k === 0 || (every > 0 && k % every === 0) });
    }
  };
  axisLines('v', outAspect);
  axisLines('h', 1);
  return out;
}

const fmt = (n) => (Math.round(n * 1000) / 1000).toString();

/**
 * Çizgileri SVG path `d` dizgisine çevirir (çerçeve boyunca). `opts.major` verilirse yalnız o sınıf (true: majör, false: minör).
 * Yalnız sonlu sayı üretir; geçersiz çerçeve → ''.
 */
export function gridPath(lines, frame, outAspect, opts = {}) {
  if (!validFrame(frame) || !Array.isArray(lines) || !isNum(outAspect) || !(outAspect > 0)) return '';
  const want = typeof opts.major === 'boolean' ? opts.major : null;
  const parts = [];
  for (const l of lines) {
    if (!l || !isNum(l.pos) || (want !== null && !!l.major !== want)) continue;
    const a = l.axis === 'v' ? worldToScreen({ x: l.pos, y: 1 }, frame, outAspect) : worldToScreen({ x: -outAspect, y: l.pos }, frame, outAspect);
    const b = l.axis === 'v' ? worldToScreen({ x: l.pos, y: -1 }, frame, outAspect) : worldToScreen({ x: outAspect, y: l.pos }, frame, outAspect);
    parts.push(`M${fmt(a.x)} ${fmt(a.y)}L${fmt(b.x)} ${fmt(b.y)}`);
  }
  return parts.join('');
}

export const HANDLE_NAMES = ['nw', 'ne', 'se', 'sw'];

/**
 * Dünya köşelerini (nw, ne, se, sw sırası; dizi ya da `{nw,ne,se,sw}`) adlandırılmış ekran noktalarına çevirir.
 * @returns {{ nw: {x,y}, ne: {x,y}, se: {x,y}, sw: {x,y} } | null}  geçersiz girdi → null
 */
export function handlePoints(corners, frame, outAspect) {
  if (!corners) return null;
  const list = Array.isArray(corners) ? corners : HANDLE_NAMES.map((n) => corners[n]);
  if (list.length < 4) return null;
  const out = {};
  for (let i = 0; i < 4; i++) {
    const p = worldToScreen(list[i], frame, outAspect);
    if (!p) return null;
    out[HANDLE_NAMES[i]] = p;
  }
  return out;
}
