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
