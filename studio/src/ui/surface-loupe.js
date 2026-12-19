// surface-loupe.js: Yüzeyler görünümünün 4× büyüteci (F20b2 Y18b, ADR-0046; tasarım docs/design/kaynak/f20/HizalamaB.dc.html). DOM yalnız burada.
// Köşe/maske noktası sürüklenirken ya da köşe seçiliyken noktanın altında (sığmazsa üstünde) küçük bir kutu açar.
// Yöntem (iki katman, ikisi de en iyi çaba):
//  1. Alt katman: kaynak önizleme canvas'ının ilgili bölgesi 2B canvas'a `drawImage` ile kopyalanır. WebGPU canvas'ı sunum karesi dışında boş
//     okunabilir; bu yüzden kopya try/catch içinde, başarısızsa kutu siyah kalır (çıktı zemini zaten saf siyah). Kopya her güncellemede değil,
//     görünüm (konum) değişince ve en fazla rAF başına bir kez yapılır.
//  2. Üst katman: yüzey çokgenleri, tutamaçlar ve maske noktaları katman `<use>` ile değil, çağıranın verdiği geometriyle doğrudan çizilir
//     (noktaya ortalı, 4× ölçekli viewBox; çizgi `vector-effect: non-scaling-stroke` ile sabit). Böylece çerçeve her zaman görünür.
// Artı işareti ve konum yazısı (çıktı px) kutunun içindedir. Kutu işaretçi olayı almaz (`pointer-events: none`).
import { loupeViewBox, loupePlace, loupeSource } from './surface-handles.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * @param {object} o
 * @param {Document} o.doc
 * @param {number} o.size kutu kenarı (px)
 * @param {number} o.zoom büyütme
 * @param {number} o.gap nokta ile kutu arası (px)
 * @param {number} o.arm artı işareti kol uzunluğu (px)
 * @param {number} o.hole artı işareti ortadaki boşluk (px)
 * @param {number} o.handle köşe tutamacı çizim boyu (px, ekran)
 */
export function createSurfaceLoupe({ doc, size, zoom, gap, arm, hole, handle }) {
  const el = doc.createElement('div');
  el.className = 'surface-loupe';
  el.hidden = true;
  el.setAttribute('data-testid', 'surface-loupe');
  el.setAttribute('role', 'img');
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;

  const dpr = Math.min(2, doc.defaultView?.devicePixelRatio ?? 1);
  const canvas = doc.createElement('canvas');
  canvas.className = 'surface-loupe-canvas';
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  canvas.setAttribute('aria-hidden', 'true');
  let ctx = null;
  let ctxTried = false;

  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'surface-loupe-svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  const shapes = doc.createElementNS(SVG_NS, 'g');
  svg.appendChild(shapes);
  const cross = doc.createElementNS(SVG_NS, 'path');
  cross.setAttribute('class', 'surface-loupe-cross');
  const c = size / 2;
  cross.setAttribute('d', `M${c} ${c - hole - arm}v${arm}M${c} ${c + hole}v${arm}M${c - hole - arm} ${c}h${arm}M${c + hole} ${c}h${arm}`);
  const crossWrap = doc.createElementNS(SVG_NS, 'svg');
  crossWrap.setAttribute('class', 'surface-loupe-cross-svg');
  crossWrap.setAttribute('viewBox', `0 0 ${size} ${size}`);
  crossWrap.setAttribute('width', String(size));
  crossWrap.setAttribute('height', String(size));
  crossWrap.setAttribute('aria-hidden', 'true');
  crossWrap.appendChild(cross);

  const coord = doc.createElement('span');
  coord.className = 'surface-loupe-tag surface-loupe-coord';
  const label = doc.createElement('span');
  label.className = 'surface-loupe-tag surface-loupe-label';
  el.append(canvas, svg, crossWrap, coord, label);

  let lastView = '';
  let lastShapes = '';
  let pendingCopy = null; // rAF başına en fazla bir canvas kopyası
  const raf = doc.defaultView?.requestAnimationFrame?.bind(doc.defaultView);
  const caf = doc.defaultView?.cancelAnimationFrame?.bind(doc.defaultView);
  const setText = (n, t) => {
    if (n.textContent !== t) n.textContent = t;
  };
  const r1 = (n) => Math.round(n * 100) / 100;
  const pointsOf = (pts) => pts.map((p) => `${r1(p.x)},${r1(p.y)}`).join(' ');

  /** Yüzey çokgenleri + seçili yüzeyin tutamaçları/maskesi (sahne pikseli; viewBox zaten noktaya ortalı). */
  function drawShapes(list) {
    const sig = JSON.stringify(list.map((sh) => [sh.colorVar, sh.selected, sh.enabled, pointsOf(sh.pts), sh.active ?? -1, sh.mask ? pointsOf(sh.mask) : '']));
    if (sig === lastShapes) return;
    lastShapes = sig;
    shapes.replaceChildren();
    const mk = (tag, parent, attrs, style) => {
      const n = doc.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      n.setAttribute('vector-effect', 'non-scaling-stroke');
      n.setAttribute('class', 'surface-loupe-shape');
      for (const [k, v] of Object.entries(style)) n.style.setProperty(k, v);
      parent.appendChild(n);
      return n;
    };
    const h = handle / zoom;
    for (const sh of list) {
      const color = `var(${sh.colorVar})`;
      mk('polygon', shapes, { points: pointsOf(sh.pts), 'stroke-linejoin': 'round' }, { fill: sh.selected ? color : 'none', 'fill-opacity': '.08', stroke: color, 'stroke-width': sh.selected ? '2px' : '1.5px', 'stroke-opacity': sh.selected ? '1' : '.65', ...(sh.enabled ? {} : { 'stroke-dasharray': '5 4' }) });
      if (!sh.selected) continue;
      if (sh.mask) mk('polygon', shapes, { points: pointsOf(sh.mask), 'stroke-linejoin': 'round' }, { fill: 'none', stroke: color, 'stroke-width': '1.5px', 'stroke-dasharray': '5 4' });
      sh.pts.forEach((p, i) => mk('rect', shapes, { x: r1(p.x - h / 2), y: r1(p.y - h / 2), width: r1(h), height: r1(h) }, { fill: i === sh.active ? color : 'none', stroke: i === sh.active ? 'var(--strong)' : color, 'stroke-width': '1.5px' }));
      if (sh.mask) for (const p of sh.mask) mk('circle', shapes, { cx: r1(p.x), cy: r1(p.y), r: r1(h / 2) }, { fill: 'none', stroke: color, 'stroke-width': '1.5px' });
    }
  }

  function copySource(pt, sourceCanvas, box) {
    if (!sourceCanvas || !box) return;
    if (!ctxTried) {
      ctxTried = true;
      try {
        ctx = canvas.getContext('2d');
      } catch {
        ctx = null;
      }
    }
    if (!ctx) return;
    const r = loupeSource(pt, size, zoom, box, { w: sourceCanvas.width, h: sourceCanvas.height });
    if (!r) return;
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height); // altta CSS `--out-black` zemini; kopya okunamazsa kutu siyah kalır
      ctx.drawImage(sourceCanvas, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height);
    } catch {
      /* WebGPU canvas'ı o anda okunamıyor: yalnız SVG katmanı gösterilir */
    }
  }

  return {
    el,
    /**
     * @param {{ show: boolean, pt?: {x:number,y:number}, bounds?: {w:number,h:number}, coordText?: string, labelText?: string, sourceCanvas?: HTMLCanvasElement|null, box?: object|null,
     *   shapes?: { pts: {x:number,y:number}[], colorVar: string, selected: boolean, enabled: boolean, active?: number|null, mask?: {x:number,y:number}[]|null }[] }} s
     */
    update(s) {
      if (!s.show || !s.pt || !s.bounds) {
        if (!el.hidden) el.hidden = true;
        lastView = '';
        return;
      }
      if (el.hidden) el.hidden = false;
      const at = loupePlace(s.pt, size, s.bounds, gap);
      el.style.transform = `translate(${Math.round(at.left)}px, ${Math.round(at.top)}px)`;
      const v = loupeViewBox(s.pt, size, zoom);
      const view = `${v.x} ${v.y} ${v.w} ${v.h}`;
      const moved = view !== lastView;
      if (moved) {
        lastView = view;
        svg.setAttribute('viewBox', view);
      }
      drawShapes(s.shapes ?? []);
      setText(coord, s.coordText ?? '');
      setText(label, s.labelText ?? '');
      el.setAttribute('aria-label', `${s.labelText ?? ''} ${s.coordText ?? ''}`.trim());
      if (moved && s.sourceCanvas) {
        const args = [s.pt, s.sourceCanvas, s.box];
        if (!raf) copySource(...args);
        else if (pendingCopy === null) {
          pendingCopy = raf(() => {
            pendingCopy = null;
            copySource(...args);
          });
        }
      }
    },
    dispose() {
      if (pendingCopy !== null) caf?.(pendingCopy);
      pendingCopy = null;
      el.remove();
    },
  };
}
