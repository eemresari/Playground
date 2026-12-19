// edit-model.js: Düzenle görünümünün saf nesne modeli (ADR-0029; DOM, three ve core/render içe aktarma yok).
// Yalnız dünya koordinatı: merkez (0,0), y yukarı, y ∈ [-1, 1] (toplam yükseklik 2), x ∈ [-outAspect, outAspect]. Dönüş radyan (çağıran operatör
// parametresini çevirir: shape `rotation` derece, `deg → rad` çağıranda).
// Operatör sözleşmesi (manifest `edit`): { pos: ['x','y'], rotation: key|null, size: {w?,h?}|{h}|{s}|{w} };
// örnek `bounds()` → { w, h } (dünya birimi, döndürmeden önce, (x,y) merkezli).

import { config } from '../../config.js';

/** `{w}` yalnız-uzunluk boyutlarında (line, audioViz) çizgi kalınlığı kutusu için yedek (`config.ui.edit.thicknessFallback`). */
export const DEFAULT_THICKNESS = config.ui.edit.thicknessFallback;

const posNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Nesnenin dünya kutusu ya da null (tutamaç/isabet yok).
 * null: `edit` yok; node.enabled === false; node.status tanımlı ve 'ready' değil (köprü girdisi: bridge entry.status);
 * kutu türetilemiyor. Önce `instanceBounds` (sonlu pozitif {w,h}), yoksa `edit.size`'tan:
 *  {w,h} → params[w] × params[h]; {s} → s × s; {w} → w × thickness; {h} yalnız → null (en-boy bilinmez, tahmin yok).
 * @param {{ manifest?: { edit?: object } }} entry graph kaydı girdisi
 * @param {Record<string, any>} params
 * @param {{ w: number, h: number }|null|undefined} instanceBounds örnek `bounds()` sonucu
 * @param {{ enabled?: boolean, status?: string }} [node]
 * @param {{ thickness?: number }} [opts]
 * @returns {{ w: number, h: number }|null}
 */
export function nodeBounds(entry, params, instanceBounds, node, opts) {
  const edit = entry?.manifest?.edit;
  if (!edit || typeof edit !== 'object') return null;
  if (node && node.enabled === false) return null;
  if (node && node.status !== undefined && node.status !== 'ready') return null;
  if (instanceBounds && posNum(instanceBounds.w) && posNum(instanceBounds.h)) {
    return { w: instanceBounds.w, h: instanceBounds.h };
  }
  const size = edit.size;
  const p = params ?? {};
  if (!size || typeof size !== 'object') return null;
  if (typeof size.s === 'string') return posNum(p[size.s]) ? { w: p[size.s], h: p[size.s] } : null;
  if (typeof size.w === 'string' && typeof size.h === 'string') {
    return posNum(p[size.w]) && posNum(p[size.h]) ? { w: p[size.w], h: p[size.h] } : null;
  }
  if (typeof size.w === 'string') {
    const t = opts?.thickness ?? DEFAULT_THICKNESS;
    return posNum(p[size.w]) && posNum(t) ? { w: p[size.w], h: t } : null;
  }
  return null; // yalnız {h}: genişlik yalnız bounds()'tan gelir
}

/**
 * Kutunun 4 köşesi: nw, ne, se, sw (dünya, y yukarı), merkez etrafında rotRad (saat yönünün tersi) döndürülmüş.
 * @returns {{ x: number, y: number }[]}
 */
export function nodeCorners(center, bounds, rotRad = 0) {
  const hw = bounds.w / 2;
  const hh = bounds.h / 2;
  const c = Math.cos(rotRad);
  const s = Math.sin(rotRad);
  return [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]].map(([lx, ly]) => ({
    x: center.x + lx * c - ly * s,
    y: center.y + lx * s + ly * c,
  }));
}

/**
 * Yüzey içeriği görünümünde (F20b2) düzenlenebilirlik: `contentSurface` dolu string ise yalnız `node.surface` ona eşit nesneler;
 * boş (null/undefined) ise süzme yok (mevcut davranış).
 * @param {{ surface?: string|null }|null|undefined} node @param {string|null|undefined} contentSurface
 */
export function inSurfaceView(node, contentSurface) {
  if (typeof contentSurface !== 'string' || contentSurface === '') return true;
  return !!node && node.surface === contentSurface;
}

/**
 * Noktanın altındaki nesne: items graph sırasında, SONRAKİ (üstteki) kazanır. Kutu yerel çerçevede sınanır
 * (döndürme geri alınır), her yöne slopWorld payı eklenir.
 * @param {{ id: string, center: {x:number,y:number}, bounds: {w:number,h:number}, rot?: number }[]} items
 * @returns {string|null}
 */
export function hitTest(items, pointWorld, slopWorld = 0) {
  const slop = finite(slopWorld) && slopWorld > 0 ? slopWorld : 0;
  for (let i = (items?.length ?? 0) - 1; i >= 0; i--) {
    const it = items[i];
    if (!it?.bounds || !it.center) continue;
    const rot = it.rot ?? 0;
    const dx = pointWorld.x - it.center.x;
    const dy = pointWorld.y - it.center.y;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const lx = dx * c + dy * s;
    const ly = -dx * s + dy * c;
    if (Math.abs(lx) <= it.bounds.w / 2 + slop && Math.abs(ly) <= it.bounds.h / 2 + slop) return it.id;
  }
  return null;
}

const clampSpec = (v, spec) => {
  let r = v;
  if (finite(spec?.min) && r < spec.min) r = spec.min;
  if (finite(spec?.max) && r > spec.max) r = spec.max;
  return r;
};

/**
 * Taşıma yaması: `edit.pos` anahtarlarına startPos + delta, manifest min/max'a kıskaçlı. `locked` kümesindeki
 * anahtar yamaya girmez. startPos `{x,y}` (eksen adı değil, sırayla pos[0], pos[1]) ya da `[x, y]`.
 * @param {{ manifest?: { edit?: { pos?: string[] } } }} entry
 * @param {Record<string, any>} params başlangıç parametreleri (startPos yoksa yedek)
 * @param {{x:number,y:number}|number[]|null} startPos
 * @param {{x:number,y:number}} deltaWorld
 * @param {Record<string, { min?: number, max?: number }>} specs param belirtimleri (entry.specs)
 * @param {Set<string>} [locked]
 * @returns {Record<string, number>}
 */
export function movePatch(entry, params, startPos, deltaWorld, specs, locked) {
  const pos = entry?.manifest?.edit?.pos;
  if (!Array.isArray(pos) || pos.length < 2) return {};
  const start = Array.isArray(startPos) ? { x: startPos[0], y: startPos[1] } : startPos;
  const patch = {};
  const axes = [[pos[0], start?.x, deltaWorld?.x], [pos[1], start?.y, deltaWorld?.y]];
  for (const [key, from, d] of axes) {
    if (locked?.has(key)) continue;
    const base = finite(from) ? from : params?.[key];
    if (!finite(base) || !finite(d)) continue;
    patch[key] = clampSpec(base + d, specs?.[key]);
  }
  return patch;
}

/**
 * Düğümün sinyale bağlı parametre anahtarları (state.connections[*].to = { node, param }).
 * @returns {Set<string>}
 */
export function lockedKeys(state, nodeId) {
  const out = new Set();
  const conns = state?.connections ?? {};
  for (const id of Object.keys(conns)) {
    const to = conns[id]?.to;
    if (to && to.node === nodeId && typeof to.param === 'string') out.add(to.param);
  }
  return out;
}

// ── F19a: serbest döndürme (ADR-0029 §2) ──

/** Açıyı [-180, 180] aralığına sarar (181 → -179); aralıktaki değer (±180 dahil) olduğu gibi kalır. */
export function wrapDeg(d) {
  if (d >= -180 && d <= 180) return d;
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

/**
 * Döndürme yaması (saf): oturum başı imleç açısı ile şimdiki açı farkı (merkez etrafında, atan2) başlangıç derecesine eklenir (zıplama yok).
 * Konvansiyon: pozitif derece = saat yönünün tersi (dünya y yukarı; shape `mesh.rotation.z = rotation·DEG`). Sonuç [-180,180]'e sarılır,
 * Shift → `rotateSnapDeg` (ya da `opts.snapDeg`) katına yuvarlanır, sonra spec min/max'a kıskaçlanır. Parametre bağlıysa (`locked` Set'inde ya da `true`),
 * `edit.rotation` yoksa ya da girdi geçersizse `null` (yama yok).
 * @param {{ manifest?: { edit?: { rotation?: string|null } } }} entry
 * @param {{ center: {x:number,y:number}, startPoint: {x:number,y:number}, deg: number }} start oturum başı: kutu merkezi, imleç dünya noktası, başlangıç derecesi
 * @param {{x:number,y:number}} pointWorld
 * @param {{ shift?: boolean, locked?: Set<string>|boolean, spec?: { min?: number, max?: number }, snapDeg?: number }} [opts]
 * @returns {Record<string, number>|null}
 */
export function rotatePatch(entry, start, pointWorld, opts = {}) {
  const key = entry?.manifest?.edit?.rotation;
  if (typeof key !== 'string') return null;
  if (opts.locked === true || (opts.locked && typeof opts.locked.has === 'function' && opts.locked.has(key))) return null;
  const c = start?.center;
  const p0 = start?.startPoint;
  if (!c || !p0 || !finite(c.x) || !finite(c.y) || !finite(p0.x) || !finite(p0.y) || !finite(pointWorld?.x) || !finite(pointWorld?.y)) return null;
  const deg0 = finite(start.deg) ? start.deg : 0;
  const ax = p0.x - c.x;
  const ay = p0.y - c.y;
  const bx = pointWorld.x - c.x;
  const by = pointWorld.y - c.y;
  if (Math.hypot(ax, ay) < MIN_EXTENT || Math.hypot(bx, by) < MIN_EXTENT) return null; // merkezde açı belirsiz
  const deltaDeg = ((Math.atan2(by, bx) - Math.atan2(ay, ax)) * 180) / Math.PI;
  let d = deg0 + deltaDeg;
  if (opts.shift) {
    const step = posNum(opts.snapDeg) ? opts.snapDeg : config.ui.edit.rotateSnapDeg;
    if (posNum(step)) d = Math.round(d / step) * step;
  }
  d = wrapDeg(d);
  return { [key]: clampSpec(d === 0 ? 0 : d, opts.spec) }; // -0 → 0
}

/**
 * Döndürme tutamacının dünya noktası: döndürülmüş kutunun üst kenar ortasından, döndürülmüş "yukarı" ekseninde offsetWorld kadar dışarıda.
 * @param {{x:number,y:number}} center
 * @param {{w:number,h:number}} bounds
 * @param {number} rotRad saat yönünün tersi
 * @param {number} offsetWorld
 * @returns {{x:number,y:number}}
 */
export function rotateHandlePoint(center, bounds, rotRad = 0, offsetWorld = 0) {
  const ly = bounds.h / 2 + offsetWorld;
  return { x: center.x - ly * Math.sin(rotRad), y: center.y + ly * Math.cos(rotRad) };
}

// ── F9b-3b (T70): köşe tutamacıyla boyutlandırma ve bırakma noktası ──

/** Tutamacın yerel işareti (y yukarı): sürüklenen köşe = merkez + (sx·w/2, sy·h/2); karşı köşe sabit. */
export const HANDLE_SIGN = Object.freeze({ nw: [-1, 1], ne: [1, 1], se: [1, -1], sw: [-1, -1] });
const MIN_EXTENT = 1e-6;

/** k'yı `p0·k` spec aralığında tutan [kMin, kMax] (p0 > 0). */
const kRange = (p0, spec) => [
  finite(spec?.min) ? Math.max(spec.min, MIN_EXTENT) / p0 : MIN_EXTENT / p0,
  finite(spec?.max) ? spec.max / p0 : Infinity,
];
const clampK = (k, [lo, hi]) => Math.min(Math.max(k, lo), hi);

/**
 * Köşe tutamacı boyutlandırma yaması (saf). Karşı köşe dünya koordinatında sabit kalır (döndürmede yerel çerçevede); `{w}` (yalnız uzunluk)
 * boyutunda yalnız yerel x ekseni değişir (karşı kenar sabit). Boyut parametreleri oranla ölçeklenir: yeni = başlangıç × (yeni kutu / eski kutu),
 * böylece `bounds()` ile parametre farklı birimde olsa da (image en-boy, text düzeni) doğru çalışır.
 *  {w,h}: serbest; Shift → başlangıç en-boyu korunur (köşegene izdüşüm). {h}, {s}: her zaman orantılı (köşegene izdüşüm). {w}: yalnız uzunluk.
 * Sonuç spec min/max'a kıskaçlı, sıfır/negatif boyut üretmez (imleç karşı köşeyi geçerse min'e kıskaçlanır). Boyut anahtarı `locked` ise `{}`
 * (bağlı boyut yazılmaz); konum anahtarı kilitliyse yalnız o anahtar yamadan çıkar.
 * @param {{ manifest?: { edit?: object } }} entry
 * @param {{ center: {x:number,y:number}, bounds: {w:number,h:number}, rot?: number, offset?: {ox?:number, oy?:number}, params: Record<string, any> }} start
 *   oturum başı anlık görüntü (center = kutu merkezi, dünya; rot radyan; offset = bounds() ox/oy; params = taban parametreler)
 * @param {'nw'|'ne'|'se'|'sw'} handle
 * @param {{x:number,y:number}} pointWorld imlecin dünya noktası (sürüklenen köşenin hedefi)
 * @param {Record<string, { min?: number, max?: number }>} specs
 * @param {{ shift?: boolean, locked?: Set<string> }} [opts]
 * @returns {Record<string, number>}
 */
export function resizePatch(entry, start, handle, pointWorld, specs, opts = {}) {
  const edit = entry?.manifest?.edit;
  const sign = HANDLE_SIGN[handle];
  const size = edit?.size;
  if (!edit || !sign || !size || typeof size !== 'object') return {};
  const w0 = start?.bounds?.w;
  const h0 = start?.bounds?.h;
  const c0 = start?.center;
  if (!posNum(w0) || !posNum(h0) || !c0 || !finite(c0.x) || !finite(c0.y) || !finite(pointWorld?.x) || !finite(pointWorld?.y)) return {};
  const p0 = start.params ?? {};
  const locked = opts.locked;
  const [sx, sy] = sign;
  const rot = finite(start.rot) ? start.rot : 0;
  const c = Math.cos(rot);
  const s = Math.sin(rot);

  // İmleç, karşı köşeye göre yerel çerçevede; tutamaç yönünde pozitif
  const fx = c0.x + (-sx * w0 / 2) * c - (-sy * h0 / 2) * s;
  const fy = c0.y + (-sx * w0 / 2) * s + (-sy * h0 / 2) * c;
  const dx = pointWorld.x - fx;
  const dy = pointWorld.y - fy;
  const lx = (dx * c + dy * s) * sx;
  const ly = (-dx * s + dy * c) * sy;
  const diagK = (lx * w0 + ly * h0) / (w0 * w0 + h0 * h0); // köşegene izdüşüm ölçeği

  const patch = {};
  let W = w0;
  let H = h0;
  if (typeof size.w === 'string' && typeof size.h === 'string') {
    const pw = p0[size.w];
    const ph = p0[size.h];
    if (locked?.has(size.w) || locked?.has(size.h) || !posNum(pw) || !posNum(ph)) return {};
    const rw = kRange(pw, specs?.[size.w]);
    const rh = kRange(ph, specs?.[size.h]);
    let kw;
    let kh;
    if (opts.shift) {
      kw = kh = clampK(diagK, [Math.max(rw[0], rh[0]), Math.min(rw[1], rh[1])]);
    } else {
      kw = clampK(lx / w0, rw);
      kh = clampK(ly / h0, rh);
    }
    // Kayan nokta: p0·(sınır/p0) sınırın 1 ulp dışına düşebilir → değeri yeniden kıskaçla, kutuyu ondan türet
    patch[size.w] = clampSpec(pw * kw, specs?.[size.w]);
    patch[size.h] = clampSpec(ph * kh, specs?.[size.h]);
    W = w0 * (patch[size.w] / pw);
    H = h0 * (patch[size.h] / ph);
  } else if (typeof size.h === 'string' || typeof size.s === 'string') {
    const key = typeof size.s === 'string' ? size.s : size.h;
    const pk = p0[key];
    if (locked?.has(key) || !posNum(pk)) return {};
    patch[key] = clampSpec(pk * clampK(diagK, kRange(pk, specs?.[key])), specs?.[key]);
    const k = patch[key] / pk;
    W = w0 * k;
    H = h0 * k;
  } else if (typeof size.w === 'string') {
    const pk = p0[size.w];
    if (locked?.has(size.w) || !posNum(pk)) return {};
    patch[size.w] = clampSpec(pk * clampK(lx / w0, kRange(pk, specs?.[size.w])), specs?.[size.w]);
    W = w0 * (patch[size.w] / pk);
  } else {
    return {};
  }

  // Yeni kutu merkezi: karşı köşe (ya da {w}'de karşı kenar) sabit → merkez tutamaç yönünde (ΔW/2, ΔH/2) kayar
  const ldx = sx * (W - w0) / 2;
  const ldy = sy * (H - h0) / 2;
  const ncx = c0.x + ldx * c - ldy * s;
  const ncy = c0.y + ldx * s + ldy * c;
  // bounds() ofseti kutuyla ölçeklenir; konum = merkez − döndürülmüş ofset
  const ox = finite(start.offset?.ox) ? start.offset.ox * (W / w0) : 0;
  const oy = finite(start.offset?.oy) ? start.offset.oy * (H / h0) : 0;
  const pos = edit.pos;
  if (Array.isArray(pos) && pos.length >= 2) {
    const nx = ncx - (ox * c - oy * s);
    const ny = ncy - (ox * s + oy * c);
    if (!locked?.has(pos[0])) patch[pos[0]] = clampSpec(nx, specs?.[pos[0]]);
    if (!locked?.has(pos[1])) patch[pos[1]] = clampSpec(ny, specs?.[pos[1]]);
  }
  return patch;
}

/**
 * Bırakma noktasından `node.add` parametreleri: nokta çerçeveye ([-outAspect, outAspect] × [-1, 1]) sonra spec aralığına kıskaçlı.
 * `edit.pos` yoksa `{}` (operatör varsayılan konumda eklenir).
 * @param {{ manifest?: { edit?: { pos?: string[] } } }} entry
 * @param {{x:number,y:number}} pointWorld
 * @param {number} outAspect
 * @param {Record<string, { min?: number, max?: number }>} [specs]
 * @returns {Record<string, number>}
 */
export function dropParams(entry, pointWorld, outAspect, specs) {
  const pos = entry?.manifest?.edit?.pos;
  if (!Array.isArray(pos) || pos.length < 2) return {};
  if (!finite(pointWorld?.x) || !finite(pointWorld?.y)) return {};
  const a = posNum(outAspect) ? outAspect : 1;
  const x = Math.min(Math.max(pointWorld.x, -a), a);
  const y = Math.min(Math.max(pointWorld.y, -1), 1);
  return { [pos[0]]: clampSpec(x, specs?.[pos[0]]), [pos[1]]: clampSpec(y, specs?.[pos[1]]) };
}
