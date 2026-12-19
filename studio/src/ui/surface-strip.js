// surface-strip.js: Yüzeyler görünümünün küçük resim şeridi (F20b2 Y18b, ADR-0046; tasarım HizalamaB alt şerit). DOM yalnız burada.
// Her yüzey: renk noktası + köşe şeklinin mini SVG'si (maske varsa kesikli iç sınır) + ad + "4 köşe" / "maskeli". Tıklayınca `onSelect(id)` (surface-layer
// bunu `selection.setSurface` yoluna bağlar). Düğmeler yerinde güncellenir (yapı yalnız yüzey kümesi/ad/maske sayısı değişince yeniden kurulur), odak kaybolmaz.
// e2e testid: surface-strip, surface-strip-<id>.
import { maskToOutput, thumbPoints } from './surface-handles.js';
import { surfaceColorVar } from './surface-model.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const THUMB_W = 40;
const THUMB_H = 22;

const mk = (doc, tag, cls, parent) => {
  const n = doc.createElementNS(SVG_NS, tag);
  if (cls) n.setAttribute('class', cls);
  parent?.appendChild(n);
  return n;
};
const setIf = (node, name, value) => {
  const v = String(value);
  if (node.getAttribute(name) !== v) node.setAttribute(name, v);
};

/** Yüzeyin köşe sayısı etiketi: maskeli yüzeyde "maskeli · N", yoksa "4 köşe". */
export const stripMeta = (s) => (s.mask ? `maskeli · ${s.mask.length / 2}` : '4 köşe');

/**
 * @param {object} o
 * @param {Document} o.doc
 * @param {number} o.max en çok yüzey sayısı (sayaç "3/8")
 * @param {(id: string) => void} o.onSelect
 */
export function createSurfaceStrip({ doc, max, onSelect }) {
  const root = doc.createElement('div');
  root.className = 'surface-strip';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Yüzeyler');
  root.setAttribute('data-testid', 'surface-strip');
  root.hidden = true;
  const count = doc.createElement('span');
  count.className = 'surface-strip-count';
  root.appendChild(count);

  let sig = '';
  /** @type {{ id: string, btn: HTMLButtonElement, poly: SVGElement, maskPoly: SVGElement|null, meta: HTMLElement }[]} */
  let items = [];
  let active = null;
  let lastSelected = null;
  /** Seçili kart şeridin görünen aralığına girsin (yatay kaydırma; sayfayı kaydırmaz). */
  const reveal = () => {
    if (!active || root.hidden || !root.clientWidth) return;
    const l = active.offsetLeft;
    const r = l + active.offsetWidth;
    if (l < root.scrollLeft) root.scrollLeft = Math.max(0, l - 4);
    else if (r > root.scrollLeft + root.clientWidth) root.scrollLeft = r - root.clientWidth + 4;
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(reveal) : null;
  ro?.observe(root);

  const quad = (s) => [0, 1, 2, 3].map((i) => ({ x: s.corners[i * 2], y: s.corners[i * 2 + 1] }));

  function rebuild(list) {
    for (const it of items) it.btn.remove();
    items = list.map((s, i) => {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'surface-chip';
      btn.setAttribute('data-testid', `surface-strip-${s.id}`);
      btn.setAttribute('data-surface', s.id);
      btn.setAttribute('style', `--surface-color: var(${surfaceColorVar(i)})`);
      const svg = mk(doc, 'svg', 'surface-chip-thumb', null);
      svg.setAttribute('viewBox', `0 0 ${THUMB_W} ${THUMB_H}`);
      svg.setAttribute('width', String(THUMB_W));
      svg.setAttribute('height', String(THUMB_H));
      svg.setAttribute('aria-hidden', 'true');
      const poly = mk(doc, 'polygon', 'surface-chip-shape', svg);
      const maskPoly = s.mask ? mk(doc, 'polygon', 'surface-chip-mask', svg) : null;
      const name = doc.createElement('span');
      name.className = 'surface-chip-name';
      name.textContent = s.name;
      const meta = doc.createElement('span');
      meta.className = 'surface-chip-meta';
      btn.append(svg, name, meta);
      btn.addEventListener('click', () => onSelect(s.id));
      root.appendChild(btn);
      return { id: s.id, btn, poly, maskPoly, meta };
    });
  }

  return {
    el: root,
    /**
     * @param {{ surfaces: object[], selectedId: string|null }} s
     */
    update({ surfaces, selectedId }) {
      root.hidden = surfaces.length === 0;
      if (root.hidden) return;
      const next = surfaces.map((x) => `${x.id}:${x.name}:${x.mask ? 1 : 0}`).join('|');
      if (next !== sig) {
        sig = next;
        rebuild(surfaces);
      }
      const total = `${surfaces.length}/${max}`;
      if (count.textContent !== total) count.textContent = total;
      active = null;
      surfaces.forEach((s, i) => {
        const it = items[i];
        if (!it) return;
        const on = s.id === selectedId;
        if (on) active = it.btn;
        setIf(it.btn, 'aria-pressed', on);
        setIf(it.btn, 'data-enabled', s.enabled !== false);
        const text = stripMeta(s);
        if (it.meta.textContent !== text) it.meta.textContent = text;
        setIf(it.btn, 'aria-label', `${s.name}, ${text}${on ? ', seçili' : ''}`);
        setIf(it.poly, 'points', thumbPoints(quad(s), THUMB_W, THUMB_H));
        if (it.maskPoly) {
          const m = maskToOutput(s.corners, s.mask);
          if (m) setIf(it.maskPoly, 'points', thumbPoints(m, THUMB_W, THUMB_H));
        }
      });
      if (selectedId !== lastSelected) {
        lastSelected = selectedId;
        reveal();
      }
    },
    dispose() {
      ro?.disconnect();
      root.remove();
    },
  };
}
