// surface-layer.js: Yüzeyler görünümünün SVG katmanı + etkileşimi (F20b2 Y18, ADR-0046). Canvas'ın üstüne biner; GPU canvas'ına/çıktıya dokunmaz.
// Çizilen: her yüzeyin çerçevesi (rengi `--surface-N`), seçili yüzeyde 4 köşe tutamacı (sürükle) ve maske noktaları (sürükle; kenara çift tık = ekle;
// Alt+tık = sil). Karar mantığı ui/surface-handles.js (saf); burada yalnız DOM, işaretçi ve klavye. Renk yok: stil ui/styles/surfaces.css (`var(--token)`).
// Sözleşme:
//  - Bir sürükleme = tek geri al adımı: `surfaceCoalesceKey(id, 'corners:<oturum>')` / `'mask:<oturum>'`. Ok tuşu basışları `nudgeSessionMs` duraksamaya
//    kadar aynı oturum (basılı tutma tek adım).
//  - Reddedilen hareket (alan, içbükey, aralık, kendini kesme): komut gönderilmez, nokta son geçerli yerinde kalır; katman `data-reject="true"` taşır.
//  - Canlı modda (`isLive()`) tutamaçlar salt okunur: seçim çalışır, düzenleme çalışmaz.
//  - Çerçeve: ui/edit/edit-geometry.js `frameRect` (çıktının canvas içindeki dikdörtgeni); çıktı uv'si → piksel `uvToScreen`.
// Y18b: aynı katmana üç yardımcı bağlanır (hepsi sahneye `mount` ile eklenir): küçük resim şeridi (ui/surface-strip.js), 4× büyüteç (ui/surface-loupe.js),
// sayısal itme pad'i (ui/surface-pad.js) ve görünür klavye ipucu satırı. Pad, ok tuşuyla aynı `nudgeCorner` yolunu ve aynı geri al oturumunu kullanır.
// e2e testid: surface-layer, surface-handle-<0..3>, surface-mask-point-<i>, surface-frame-<id>, surface-mask-toggle, surface-keys (+ strip/loupe/pad testid'leri).
import { frameRect } from './edit/edit-geometry.js';
import { surfaceCoalesceKey } from '../core/graph/index.js';
import { surfaceColorVar, surfaceErrorMessage } from './surface-model.js';
import {
  dragCorner, nudgeCorner, startMask, insertMaskPoint, removeMaskPoint, moveMaskPoint, hitHandle, nearestEdge, maskToOutput, outputToMask, uvToScreen, NUDGE_DIRS,
  cornerOutputPx, uvToOutputPx,
} from './surface-handles.js';
import { createSurfaceStrip } from './surface-strip.js';
import { createSurfaceLoupe } from './surface-loupe.js';
import { createSurfacePad } from './surface-pad.js';

let layerSeq = 0;
/** Klavye ipucu satırı (tasarım HizalamaB): [tuş, anlam] — tuş `.st-kbd` içinde gösterilir. */
const KEY_HINTS = Object.freeze([['←↑↓→', '1 px'], ['Shift+ok', '10 px'], ['Tab', 'yüzey değiştir'], ['T', 'test deseni'], ['Çift tık', 'nokta ekle'], ['Alt+tık', 'sil']]);

const SVG_NS = 'http://www.w3.org/2000/svg';
const KEY_DIRS = Object.freeze({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' });
const fmt = (n) => (Math.round(n * 1000) / 1000).toString();

/** Köşeler / maske çizimi için piksel dizisi (`[{x,y}]`) → SVG `points` dizgisi. */
const pointsAttr = (pts) => pts.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');

/**
 * @param {object} o
 * @param {object} o.config tam config (`surface`, `ui.surface`)
 * @param {() => { surfaces?: object[] }} o.getState
 * @param {(cmd: object, opts?: { coalesceKey?: string }) => { ok: boolean, error?: object }} o.dispatch
 * @param {{ getSurface(): string|null, setSurface(id: string|null): boolean }} o.selection
 * @param {() => { w: number, h: number }} o.getOutSize çıktı piksel boyutu (ok tuşu adımı için)
 * @param {() => boolean} [o.isLive] Canlı mod: tutamaçlar salt okunur
 * @param {(level: string, msg: string) => void} [o.notify]
 * @param {Document} [o.doc] yalnız test için
 * @param {() => number} [o.now]
 */
export function createSurfaceLayer({ config, getState, dispatch, selection, getOutSize, isLive = () => false, notify = null, doc = globalThis.document, now = () => Date.now() }) {
  const S = config.surface;
  const U = config.ui.surface;
  const win = doc.defaultView ?? globalThis.window;
  const raf = win?.requestAnimationFrame?.bind(win);
  const caf = win?.cancelAnimationFrame?.bind(win);

  const mk = (tag, cls, parent) => {
    const n = doc.createElementNS(SVG_NS, tag);
    if (cls) n.setAttribute('class', cls);
    parent?.appendChild(n);
    return n;
  };
  const setIf = (node, name, value) => {
    const v = String(value);
    if (node.getAttribute(name) !== v) node.setAttribute(name, v);
  };

  const el = mk('svg', 'vp-surfaces');
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('data-testid', 'surface-layer');
  // Çerçeve/tutamaçlar `scene` grubunda (büyüteç `<use>` ile bunu yeniden çizer); yazılar (ad, köşe numarası) büyütülmesin diye `labels` grubunda.
  const sceneId = `surface-scene-${++layerSeq}`;
  const scene = mk('g', 'surface-scene', el);
  scene.setAttribute('id', sceneId);
  const labels = mk('g', 'surface-labels', el);

  // Maske ekle / kaldır düğmesi (HTML; sahnenin sağ altı). Maske yokken "Maske ekle" birim kareyi 4 nokta olarak başlatır.
  const maskBtn = doc.createElement('button');
  maskBtn.type = 'button';
  maskBtn.className = 'st-btn sm';
  maskBtn.setAttribute('data-testid', 'surface-mask-toggle');
  const tools = doc.createElement('div');
  tools.className = 'surface-tools';
  tools.hidden = true;
  tools.appendChild(maskBtn);

  // Y18b yardımcıları: küçük resim şeridi, 4× büyüteç, itme pad'i, klavye ipucu satırı (HTML; sahneye mount ile eklenir)
  const strip = createSurfaceStrip({ doc, max: S.maxSurfaces, onSelect: (id) => selection.setSurface(id) });
  const loupe = createSurfaceLoupe({ doc, size: U.loupePx, zoom: U.loupeZoom, gap: U.loupeGapPx, arm: U.loupeArmPx, hole: U.loupeHolePx, handle: U.handlePx });
  const pad = createSurfacePad({
    doc,
    steps: [U.nudgePx, U.nudgeBigPx],
    onNudge: (dir, big) => {
      nudgeDir(dir, big);
      render();
    },
    onCorner: (i) => selectCorner(i),
  });
  const keys = doc.createElement('div');
  keys.className = 'surface-keys';
  keys.hidden = true;
  keys.setAttribute('data-testid', 'surface-keys');
  keys.setAttribute('role', 'list');
  keys.setAttribute('aria-label', 'Klavye kısayolları');
  for (const [k, text] of KEY_HINTS) {
    const item = doc.createElement('span');
    item.className = 'surface-key';
    item.setAttribute('role', 'listitem');
    const kbd = doc.createElement('kbd');
    kbd.className = 'st-kbd';
    kbd.textContent = k;
    item.append(kbd, doc.createTextNode(text));
    keys.appendChild(item);
  }
  let padInit = false;

  let box = null;
  let aspect = NaN;
  let frame = null;
  let structSig = '';
  let selCorner = null; // klavye hedefi (tutamağa tıklayarak seçilir)
  let selCornerFor = null; // selCorner hangi yüzeye ait
  let rejected = false;
  let seq = 0;
  let nudgeSession = 0;
  let lastNudgeAt = -Infinity;
  /** @type {null | object} */
  let drag = null;
  let parts = null; // build() ürünü: yerleşimi güncellenen öğeler

  const live = () => Boolean(isLive());
  const surfacesOf = () => getState().surfaces ?? [];
  const findSurface = (id) => surfacesOf().find((s) => s.id === id) ?? null;
  const selectedId = () => {
    const id = selection.getSurface?.() ?? null;
    return id && findSurface(id) ? id : null;
  };

  function report(r, what) {
    if (r?.ok) return true;
    notify?.('warn', `${what}: ${surfaceErrorMessage(r?.error)}`);
    return false;
  }

  function setReject(v) {
    if (rejected === v) return;
    rejected = v;
    if (v) el.setAttribute('data-reject', 'true');
    else el.removeAttribute('data-reject');
  }

  // --- yazma (tek komut) -------------------------------------------------------------------------------------------------

  function writeCorners(id, corners, session) {
    return report(dispatch({ type: 'surface.update', id, patch: { corners } }, { coalesceKey: surfaceCoalesceKey(id, `${U.coalesceCornersKey}:${session}`) }), 'Köşe değiştirilemedi');
  }
  function writeMask(id, mask, session, what = 'Maske değiştirilemedi') {
    const opts = session === null ? undefined : { coalesceKey: surfaceCoalesceKey(id, `${U.coalesceMaskKey}:${session}`) };
    return report(dispatch({ type: 'surface.update', id, patch: { mask } }, opts), what);
  }

  // --- yerleşim ---------------------------------------------------------------------------------------------------------

  const cornerPx = (s) => [0, 1, 2, 3].map((i) => uvToScreen(frame, s.corners[i * 2], s.corners[i * 2 + 1]));
  const maskPx = (s) => {
    const out = s.mask ? maskToOutput(s.corners, s.mask) : null;
    return out ? out.map((p) => uvToScreen(frame, p.x, p.y)) : null;
  };

  function place() {
    if (!parts || !frame) return;
    const sel = selectedId();
    for (const it of parts.items) {
      const s = findSurface(it.id);
      if (!s) continue;
      const pts = cornerPx(s);
      setIf(it.poly, 'points', pointsAttr(pts));
      setIf(it.label, 'x', fmt(pts[0].x + 6));
      setIf(it.label, 'y', fmt(pts[0].y - 8));
      if (it.id !== sel) continue;
      for (let i = 0; i < 4; i++) {
        const h = parts.corners[i];
        const hit = U.handleHitPx;
        const bx = U.handlePx;
        setIf(h.hit, 'x', fmt(pts[i].x - hit / 2));
        setIf(h.hit, 'y', fmt(pts[i].y - hit / 2));
        setIf(h.hit, 'width', hit);
        setIf(h.hit, 'height', hit);
        setIf(h.box, 'x', fmt(pts[i].x - bx / 2));
        setIf(h.box, 'y', fmt(pts[i].y - bx / 2));
        setIf(h.box, 'width', bx);
        setIf(h.box, 'height', bx);
        // Numara tutamağın dışına (dörtgenin merkezinden uzağa) konur
        const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
        const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;
        const dx = pts[i].x - cx;
        const dy = pts[i].y - cy;
        const len = Math.hypot(dx, dy) || 1;
        setIf(h.num, 'x', fmt(pts[i].x + (dx / len) * (U.handleHitPx + U.handleNumGapPx)));
        setIf(h.num, 'y', fmt(pts[i].y + (dy / len) * (U.handleHitPx + U.handleNumGapPx) + U.handleNumDropPx));
      }
      if (parts.maskPoly) {
        const m = maskPx(s);
        if (m) {
          setIf(parts.maskPoly, 'points', pointsAttr(m));
          setIf(parts.maskHit, 'points', pointsAttr(m));
          parts.maskPts.forEach((p, i) => {
            if (!m[i]) return;
            setIf(p.hit, 'cx', fmt(m[i].x));
            setIf(p.hit, 'cy', fmt(m[i].y));
            setIf(p.hit, 'r', U.handleHitPx / 2);
            setIf(p.dot, 'cx', fmt(m[i].x));
            setIf(p.dot, 'cy', fmt(m[i].y));
            setIf(p.dot, 'r', U.handlePx / 2 - U.maskDotInsetPx);
          });
        }
      }
    }
  }

  function build() {
    scene.replaceChildren();
    labels.replaceChildren();
    parts = null;
    const list = surfacesOf();
    const sel = selectedId();
    const isLiveNow = live();
    if (sel !== selCornerFor) {
      selCorner = null;
      selCornerFor = sel;
      lastNudgeAt = -Infinity; // yüzey değişti: ince ayar geri al oturumu sıfırlanır
    }
    if (isLiveNow) el.setAttribute('data-live', 'true');
    else el.removeAttribute('data-live');
    const order = list.map((s, i) => ({ s, i })).sort((a, b) => (a.s.id === sel) - (b.s.id === sel)); // seçili üstte
    const next = { items: [], corners: [], maskPoly: null, maskHit: null, maskPts: [] };
    for (const { s, i } of order) {
      const g = mk('g', 'surface-item', scene);
      g.setAttribute('style', `--surface-color: var(${surfaceColorVar(i)})`);
      g.setAttribute('data-surface', s.id);
      g.setAttribute('data-selected', String(s.id === sel));
      g.setAttribute('data-enabled', String(s.enabled !== false));
      const poly = mk('polygon', 'surface-frame', g);
      poly.setAttribute('data-testid', `surface-frame-${s.id}`);
      if (s.id !== sel) poly.addEventListener('pointerdown', (e) => onFramePointerDown(e, s.id));
      const label = mk('text', 'surface-label', labels);
      label.setAttribute('style', `--surface-color: var(${surfaceColorVar(i)})`);
      label.setAttribute('data-selected', String(s.id === sel));
      label.textContent = s.name;
      next.items.push({ id: s.id, poly, label });
      if (s.id !== sel) continue;
      if (s.mask) {
        next.maskPoly = mk('polygon', 'surface-mask', g);
        next.maskHit = mk('polygon', 'surface-mask-hit', g);
        next.maskHit.setAttribute('data-mask-edge', 'true');
        next.maskHit.setAttribute('style', `stroke-width: ${U.edgeHitPx * 2}px`);
        const n = s.mask.length / 2;
        for (let k = 0; k < n; k++) {
          const pg = mk('g', 'surface-handle surface-mask-point', g);
          pg.setAttribute('data-mask-point', String(k));
          pg.setAttribute('data-testid', `surface-mask-point-${k}`);
          const hit = mk('circle', 'surface-handle-hit', pg);
          const dot = mk('circle', 'surface-mask-dot', pg);
          pg.addEventListener('pointerdown', (e) => onMaskPointerDown(e, s.id, k));
          next.maskPts.push({ g: pg, hit, dot });
        }
      }
      for (let k = 0; k < 4; k++) {
        const hg = mk('g', 'surface-handle surface-corner', g);
        hg.setAttribute('data-corner', String(k));
        hg.setAttribute('data-testid', `surface-handle-${k}`);
        if (k === selCorner) hg.setAttribute('data-active', 'true');
        const hit = mk('rect', 'surface-handle-hit', hg);
        const hbox = mk('rect', 'surface-handle-box', hg);
        const num = mk('text', 'surface-handle-num', labels);
        num.textContent = String(k + 1);
        hg.addEventListener('pointerdown', (e) => onCornerPointerDown(e, s.id, k));
        next.corners.push({ g: hg, hit, box: hbox, num });
      }
    }
    parts = next;
  }

  // --- Y18b: şerit, pad, büyüteç ----------------------------------------------------------------------------------------------

  const stageSize = () => ({ w: el.clientWidth || (box ? box.x * 2 + box.w : 0), h: el.clientHeight || (box ? box.y * 2 + box.h : 0) });

  /** Büyüteç hedefi: sürüklenen köşe/maske noktası, yoksa seçili köşe. */
  function loupeTarget(s) {
    if (!s || live() || !frame) return null;
    if (drag && drag.id === s.id) return { kind: drag.kind, index: drag.index };
    if (selCorner !== null && selCornerFor === s.id) return { kind: 'corner', index: selCorner };
    return null;
  }

  function syncLoupe(s) {
    const t = loupeTarget(s);
    const { w, h } = getOutSize();
    let pt = null;
    let out = null;
    if (t?.kind === 'corner') {
      pt = cornerPx(s)[t.index];
      out = cornerOutputPx(s.corners, t.index, w, h);
    } else if (t?.kind === 'mask') {
      const uv = maskToOutput(s.corners, s.mask)?.[t.index];
      if (uv) {
        pt = uvToScreen(frame, uv.x, uv.y);
        out = uvToOutputPx(uv.x, uv.y, w, h);
      }
    }
    if (!pt || !out) return loupe.update({ show: false });
    const stage = el.parentNode;
    const src = stage?.children ? Array.from(stage.children).find((n) => n.tagName === 'CANVAS') ?? null : null;
    const list = surfacesOf();
    const sid = s.id;
    const shapes = list.map((x, i) => ({
      pts: cornerPx(x),
      colorVar: surfaceColorVar(i),
      selected: x.id === sid,
      enabled: x.enabled !== false,
      active: x.id === sid && t.kind === 'corner' ? t.index : null,
      mask: x.id === sid && x.mask ? maskPx(x) : null,
    }));
    loupe.update({
      show: true,
      shapes,
      pt,
      bounds: stageSize(),
      coordText: `x ${out.x} · y ${out.y} px`,
      labelText: `${U.loupeZoom}× · ${t.kind === 'corner' ? 'köşe' : 'nokta'} ${t.index + 1}`,
      sourceCanvas: src,
      box,
    });
  }

  function syncSide() {
    const list = surfacesOf();
    const id = selectedId();
    const s = id ? findSurface(id) : null;
    const isLive = live();
    strip.update({ surfaces: list, selectedId: id });
    keys.hidden = !frame || isLive || list.length === 0;
    if (!padInit && box && box.w > 0) {
      padInit = true;
      pad.setOpen(stageSize().w >= U.padCollapseBelowPx);
    }
    const { w, h } = getOutSize();
    const corner = s && selCornerFor === id ? selCorner : null;
    pad.update({
      visible: Boolean(s) && Boolean(frame),
      readOnly: isLive,
      surfaceName: s?.name ?? '',
      corner,
      readout: s && corner !== null ? cornerOutputPx(s.corners, corner, w, h) : null,
    });
    syncLoupe(frame ? s : null);
  }

  function syncTools() {
    const s = selectedId() ? findSurface(selectedId()) : null;
    tools.hidden = !s || live();
    if (!s) return;
    const text = s.mask ? 'Maskeyi kaldır' : 'Maske ekle';
    if (maskBtn.textContent !== text) maskBtn.textContent = text;
    maskBtn.setAttribute('aria-label', s.mask ? 'Maskeyi kaldır' : 'Maske ekle (içerik tuvalinin 4 köşesi)');
  }

  function render() {
    if (!frame) {
      structSig = '';
      scene.replaceChildren();
      labels.replaceChildren();
      parts = null;
      tools.hidden = true;
      syncSide();
      return;
    }
    const list = surfacesOf();
    const sel = selectedId();
    const sig = `${live() ? 1 : 0}|${sel}|${selCorner}|${list.map((s) => `${s.id}:${s.enabled === false ? 0 : 1}:${s.mask ? s.mask.length / 2 : 0}:${s.name}`).join(',')}`;
    if (sig !== structSig) {
      structSig = sig;
      build();
    }
    place();
    syncTools();
    syncSide();
  }

  // --- işaretçi ---------------------------------------------------------------------------------------------------------

  function onFramePointerDown(e, id) {
    if (e.button !== 0) return;
    e.preventDefault();
    selection.setSurface(id);
  }

  function onCornerPointerDown(e, id, index) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (selCorner !== index || selCornerFor !== id) lastNudgeAt = -Infinity; // köşe değişti: ince ayar geri al oturumu sıfırlanır
    selCorner = index;
    selCornerFor = id;
    render();
    const s = findSurface(id);
    if (!s || live() || !frame) return;
    startDrag({ kind: 'corner', id, index, startCorners: s.corners.slice(), startX: e.clientX, startY: e.clientY });
    syncSide();
  }

  function onMaskPointerDown(e, id, index) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const s = findSurface(id);
    if (!s?.mask || live() || !frame) return;
    if (e.altKey) {
      const next = removeMaskPoint(s.mask, index, S);
      if (next) writeMask(id, next, null, 'Nokta silinemedi');
      else notify?.('warn', `Nokta silinemedi: en az ${S.minMaskPoints} nokta kalmalı ve maske kendini kesmemeli`);
      return;
    }
    const startUv = maskToOutput(s.corners, s.mask)?.[index];
    if (!startUv) return;
    startDrag({ kind: 'mask', id, index, startMask: s.mask.slice(), corners: s.corners.slice(), startUv, startX: e.clientX, startY: e.clientY });
    syncSide(); // büyüteç sürükleme başlar başlamaz açılır
  }

  function onDblClick(e) {
    if (live() || !frame || !e.target?.closest?.('[data-mask-edge]')) return;
    const id = selectedId();
    const s = id ? findSurface(id) : null;
    const m = s?.mask ? maskPx(s) : null;
    if (!m) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (hitHandle(m, x, y, U.handleHitPx / 2) >= 0) return; // nokta üstünde değil, kenarda
    const edge = nearestEdge(m, x, y, U.edgeHitPx);
    if (!edge) return;
    const uv = outputToMask(s.corners, (edge.x - frame.x) / frame.w, (edge.y - frame.y) / frame.h);
    const next = uv ? insertMaskPoint(s.mask, edge.index, uv, S) : null;
    if (next) writeMask(id, next, null, 'Nokta eklenemedi');
    else notify?.('warn', `Nokta eklenemedi: en çok ${S.maxMaskPoints} nokta olabilir ve maske kendini kesmemeli`);
  }

  function startDrag(d) {
    endDrag();
    drag = { ...d, session: ++seq, raf: null, cx: d.startX, cy: d.startY, last: null };
    win.addEventListener('pointermove', onMove);
    win.addEventListener('pointerup', onUp);
    win.addEventListener('pointercancel', onUp);
  }
  function endDrag() {
    if (!drag) return;
    if (drag.raf !== null) caf?.(drag.raf);
    win.removeEventListener('pointermove', onMove);
    win.removeEventListener('pointerup', onUp);
    win.removeEventListener('pointercancel', onUp);
    drag = null;
    setReject(false);
  }
  function onMove(e) {
    if (!drag) return;
    drag.cx = e.clientX;
    drag.cy = e.clientY;
    if (!raf) return applyDrag();
    if (drag.raf === null) {
      drag.raf = raf(() => {
        if (drag) drag.raf = null;
        applyDrag();
      });
    }
  }
  function onUp() {
    if (drag) {
      if (drag.raf !== null) caf?.(drag.raf);
      drag.raf = null;
      applyDrag();
    }
    endDrag();
    render();
  }
  function applyDrag() {
    if (!drag || !frame) return;
    const d = drag;
    if (!findSurface(d.id) || live()) return;
    const dx = d.cx - d.startX;
    const dy = d.cy - d.startY;
    if (d.kind === 'corner') {
      const next = dragCorner(d.startCorners, d.index, dx / frame.w, dy / frame.h, S);
      setReject(next === null);
      if (!next || (d.last && next.every((v, i) => v === d.last[i]))) return;
      if (writeCorners(d.id, next, d.session)) d.last = next;
    } else {
      const startPx = uvToScreen(frame, d.startUv.x, d.startUv.y);
      const p = outputToMask(d.corners, (startPx.x + dx - frame.x) / frame.w, (startPx.y + dy - frame.y) / frame.h);
      const next = p ? moveMaskPoint(d.startMask, d.index, p.x, p.y, S) : null;
      setReject(next === null);
      if (!next || (d.last && next.every((v, i) => v === d.last[i]))) return;
      if (writeMask(d.id, next, d.session)) d.last = next;
    }
  }
  maskBtn.addEventListener('click', () => {
    const id = selectedId();
    const s = id ? findSurface(id) : null;
    if (!s || live()) return;
    writeMask(id, s.mask ? null : startMask(), null, s.mask ? 'Maske kaldırılamadı' : 'Maske eklenemedi');
  });
  el.addEventListener('dblclick', onDblClick);

  // --- klavye ------------------------------------------------------------------------------------------------------------

  /**
   * Ok tuşları: seçili köşeyi 1 çıktı px (Shift: 10) oynatır. İşlenirse true (çağıran preventDefault yapar). Köşe seçili değilse / Canlı'da false.
   * @param {{ key: string, shiftKey?: boolean }} e
   */
  function nudge(e) {
    const dir = KEY_DIRS[e.key];
    if (!dir) return false;
    return nudgeDir(dir, Boolean(e.shiftKey));
  }

  /** Ok tuşu ile pad düğmeleri aynı yol: `dir` 'left'|'right'|'up'|'down', `big` = büyük adım. */
  function nudgeDir(dir, big) {
    if (!NUDGE_DIRS.includes(dir)) return false;
    const id = selectedId();
    const s = id ? findSurface(id) : null;
    if (!s || selCorner === null || selCornerFor !== id || live()) return false;
    const t = now();
    if (t - lastNudgeAt > U.nudgeSessionMs) nudgeSession = ++seq;
    lastNudgeAt = t;
    const { w, h } = getOutSize();
    const next = nudgeCorner(s.corners, selCorner, dir, big, w, h, S, U);
    if (next) {
      setReject(false);
      writeCorners(id, next, nudgeSession);
    } else setReject(true);
    return true;
  }

  function selectCorner(i) {
    if (selCorner !== i) lastNudgeAt = -Infinity; // köşe değişti: iki köşenin ok adımları tek geri al adımına birleşmesin
    selCorner = i;
    selCornerFor = selectedId();
    render();
  }

  return {
    el,
    tools,
    mount(stage) {
      if (el.parentNode !== stage) stage.appendChild(el);
      for (const n of [tools, strip.el, keys, pad.el, loupe.el]) if (n.parentNode !== stage) stage.appendChild(n);
    },
    unmount() {
      endDrag();
      el.remove();
      tools.remove();
      strip.dispose();
      keys.remove();
      pad.dispose();
      loupe.dispose();
    },
    /** Kutu (canvas'ın stage içindeki dikdörtgeni) ya da yüzeyler/seçim/Canlı durumu değişince çağrılır; idempotent. */
    update({ box: b, outAspect } = {}) {
      box = b ?? box;
      aspect = outAspect ?? aspect;
      frame = frameRect(box, aspect);
      render();
    },
    nudge,
    /** Seçili köşe (0..3) ya da null. */
    selectedCorner: () => selCorner,
    selectCorner,
    /** Pad düğmesiyle aynı yol (testler için): köşeyi bir adım oynatır. */
    nudgeDir,
    frame: () => frame,
    dispose() {
      endDrag();
      el.removeEventListener('dblclick', onDblClick);
      el.remove();
      tools.remove();
      strip.dispose();
      keys.remove();
      pad.dispose();
      loupe.dispose();
    },
  };
}
