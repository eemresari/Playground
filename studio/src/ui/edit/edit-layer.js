// edit-layer.js: Düzenle görünümü SVG katmanı (F9b-3a T64, ADR-0029). Yalnız DOM: canvas'ın üstüne çerçeve, ızgara ve seçim çizer;
// GPU canvas'ına/çıktıya dokunmaz. three/core/render içe aktarmaz; renk yok (stil ui/styles/preview.css'te).
// Boyut izleme (ResizeObserver) çağıranındır (viewport): box değişince `update` yeniden çağrılır. `update` idempotenttir:
// girdi (kutu, oran, seçim) önceki ile aynıysa DOM'a yazmaz.
import { config } from '../../config.js';
import { frameRect, gridLines, gridPath, handlePoints } from './edit-geometry.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const fmt = (n) => (Math.round(n * 1000) / 1000).toString();

/**
 * @param {{ grid?: { step: number, majorEvery: number }, doc?: Document }} [opts]  `doc` yalnız test için (varsayılan globalThis.document)
 * @returns {{
 *   el: SVGSVGElement,
 *   mount(stageEl: Element): void,
 *   unmount(): void,
 *   update(input: { box: {x?:number,y?:number,w:number,h:number}|null, outAspect: number, selection?: { corners: {x:number,y:number}[] }|null }): void,
 *   setAttr(name: string, value: string|null): void,
 *   frame(): {x:number,y:number,w:number,h:number}|null,
 *   handlePoints(): {nw:{x:number,y:number},ne:{x:number,y:number},se:{x:number,y:number},sw:{x:number,y:number}}|null,
 *   append(node: Node): void,
 * }}
 */
export function createEditLayer(opts = {}) {
  const doc = opts.doc || globalThis.document;
  const gridCfg = opts.grid || config.ui.edit.grid;
  const mk = (tag, cls) => {
    const n = doc.createElementNS(SVG_NS, tag);
    if (cls) n.setAttribute('class', cls);
    return n;
  };

  const el = mk('svg', 'vp-edit');
  el.setAttribute('aria-hidden', 'true');
  const frameEl = mk('rect', 'vp-edit-frame');
  const gridEl = mk('g', 'vp-edit-grid');
  const minorEl = mk('path', 'vp-edit-grid-minor');
  const majorEl = mk('path', 'vp-edit-grid-major');
  gridEl.appendChild(minorEl);
  gridEl.appendChild(majorEl);
  const selEl = mk('polygon', 'vp-edit-sel'); // seçim yokken DOM'da yok
  // Köşe tutamaçları (F9b-3b T71): seçim yokken DOM'da yok; her biri <g data-handle> içinde geniş saydam vuruş alanı + görünür kutu
  const handleCfg = config.ui.edit;
  const handleEls = {};
  for (const name of ['nw', 'ne', 'se', 'sw']) {
    const g = mk('g', 'vp-edit-handle');
    g.setAttribute('data-handle', name);
    const hit = mk('rect', 'vp-edit-handle-hit');
    const box = mk('rect', 'vp-edit-handle-box');
    g.appendChild(hit);
    g.appendChild(box);
    handleEls[name] = { g, hit, box };
  }
  el.appendChild(gridEl);
  el.appendChild(frameEl);

  // Son yazılan durum (idempotentlik)
  let last = { box: '', aspect: NaN };
  let lastSel = '';
  let frame = null;
  let corners = null;
  const attrs = new Map(); // setAttr önbelleği

  const setIf = (node, name, value) => {
    const v = String(value);
    if (node.getAttribute(name) !== v) node.setAttribute(name, v);
  };

  function writeFrame(f) {
    if (!f) {
      setIf(frameEl, 'width', 0);
      setIf(frameEl, 'height', 0);
      setIf(minorEl, 'd', '');
      setIf(majorEl, 'd', '');
      return;
    }
    setIf(frameEl, 'x', fmt(f.x));
    setIf(frameEl, 'y', fmt(f.y));
    setIf(frameEl, 'width', fmt(f.w));
    setIf(frameEl, 'height', fmt(f.h));
    const lines = gridLines(last.aspect, gridCfg.step, gridCfg.majorEvery);
    setIf(minorEl, 'd', gridPath(lines, f, last.aspect, { major: false }));
    setIf(majorEl, 'd', gridPath(lines, f, last.aspect, { major: true }));
  }

  function writeSel(selection) {
    const pts = frame && selection?.corners ? handlePoints(selection.corners, frame, last.aspect) : null;
    corners = pts;
    if (!pts) {
      lastSel = '';
      if (selEl.parentNode) el.removeChild(selEl);
      for (const h of Object.values(handleEls)) if (h.g.parentNode) el.removeChild(h.g);
      return;
    }
    const str = `${fmt(pts.nw.x)},${fmt(pts.nw.y)} ${fmt(pts.ne.x)},${fmt(pts.ne.y)} ${fmt(pts.se.x)},${fmt(pts.se.y)} ${fmt(pts.sw.x)},${fmt(pts.sw.y)}`;
    if (!selEl.parentNode) el.appendChild(selEl);
    if (str !== lastSel) {
      lastSel = str;
      selEl.setAttribute('points', str);
    }
    for (const name of ['nw', 'ne', 'se', 'sw']) {
      const h = handleEls[name];
      if (!h.g.parentNode) el.appendChild(h.g);
      const hitPx = handleCfg.handleHitPx;
      const boxPx = handleCfg.handlePx;
      setIf(h.hit, 'x', fmt(pts[name].x - hitPx / 2));
      setIf(h.hit, 'y', fmt(pts[name].y - hitPx / 2));
      setIf(h.hit, 'width', hitPx);
      setIf(h.hit, 'height', hitPx);
      setIf(h.box, 'x', fmt(pts[name].x - boxPx / 2));
      setIf(h.box, 'y', fmt(pts[name].y - boxPx / 2));
      setIf(h.box, 'width', boxPx);
      setIf(h.box, 'height', boxPx);
    }
  }

  return {
    el,
    mount(stageEl) {
      if (el.parentNode !== stageEl) stageEl.appendChild(el);
    },
    unmount() {
      if (el.parentNode) el.parentNode.removeChild(el);
    },
    update({ box, outAspect, selection = null } = {}) {
      const boxKey = box ? `${box.x ?? 0}|${box.y ?? 0}|${box.w}|${box.h}` : '';
      const geomChanged = boxKey !== last.box || !Object.is(outAspect, last.aspect);
      if (geomChanged) {
        last = { box: boxKey, aspect: outAspect };
        frame = frameRect(box, outAspect);
        writeFrame(frame);
      }
      // Seçim: çerçeve değiştiyse yeniden hesapla; yoksa yazmadan önce aynılık kontrolü writeSel içinde (points dizgisi)
      writeSel(selection);
    },
    setAttr(name, value) {
      const v = value === null || value === undefined ? null : String(value);
      if (attrs.get(name) === v) return;
      attrs.set(name, v);
      if (v === null) el.removeAttribute(name);
      else el.setAttribute(name, v);
    },
    frame: () => frame,
    handlePoints: () => corners,
    append(node) {
      el.appendChild(node);
    },
  };
}
