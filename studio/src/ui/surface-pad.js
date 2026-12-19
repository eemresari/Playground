// surface-pad.js: Yüzeyler görünümünün sayısal itme pad'i (F20b2 Y18b, ADR-0046; tasarım HizalamaB "İnce ayar"). DOM yalnız burada; komutu çağıran verir.
// Alt çubukta yatay kompakt şerit (sahneyi örtmez): köşe seçici (1..4) + ←↑↓→ düğmeleri + adım seçici (config.ui.surface.nudgePx / nudgeBigPx) + seçili köşenin çıktı px okuması.
// Düğmeler `onNudge(dir, big)` çağırır; surface-layer bunu klavye oku ile aynı `nudgeCorner` yoluna ve aynı geri al birleştirmesine bağlar.
// Gövde bir kez kurulur, `update()` yalnız öznitelik/metin değiştirir (odak kaybolmaz). e2e testid: surface-pad, surface-pad-up|down|left|right,
// surface-pad-step (+ surface-pad-step-<px>), surface-pad-corner-<0..3>, surface-pad-read.
import { CORNER_NAMES } from './surface-model.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ARROWS = Object.freeze({
  up: 'M7 11.5V3M3.5 6.5 7 3l3.5 3.5',
  left: 'M11.5 7H3M6.5 3.5 3 7l3.5 3.5',
  right: 'M2.5 7H11M7.5 3.5 11 7l-3.5 3.5',
  down: 'M7 2.5V11M3.5 7.5 7 11l3.5-3.5',
});
const ARROW_LABEL = Object.freeze({ up: 'Köşeyi yukarı taşı', down: 'Köşeyi aşağı taşı', left: 'Köşeyi sola taşı', right: 'Köşeyi sağa taşı' });

/**
 * @param {object} o
 * @param {Document} o.doc
 * @param {number[]} o.steps adım seçenekleri (px), ör. [1, 10]
 * @param {boolean} [o.startOpen]
 * @param {(dir: 'up'|'down'|'left'|'right', big: boolean) => void} o.onNudge
 * @param {(index: number) => void} o.onCorner
 */
export function createSurfacePad({ doc, steps, startOpen = true, onNudge, onCorner }) {
  let open = startOpen;
  let bigStep = false;

  const root = doc.createElement('section');
  root.className = 'surface-pad';
  root.setAttribute('data-testid', 'surface-pad');
  root.setAttribute('aria-label', 'İnce ayar');

  const head = doc.createElement('div');
  head.className = 'surface-pad-head';
  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.className = 'surface-pad-toggle';
  toggle.setAttribute('data-testid', 'surface-pad-toggle');
  const title = doc.createElement('span');
  title.className = 'surface-pad-title';
  title.textContent = 'İnce ayar';
  const caret = doc.createElementNS(SVG_NS, 'svg');
  caret.setAttribute('viewBox', '0 0 10 10');
  caret.setAttribute('class', 'surface-pad-caret');
  caret.setAttribute('aria-hidden', 'true');
  const cp = doc.createElementNS(SVG_NS, 'path');
  cp.setAttribute('d', 'M2 3.5 5 6.5 8 3.5');
  cp.setAttribute('fill', 'none');
  cp.setAttribute('stroke', 'currentColor');
  cp.setAttribute('stroke-width', '1.4');
  cp.setAttribute('stroke-linecap', 'round');
  cp.setAttribute('stroke-linejoin', 'round');
  caret.appendChild(cp);
  toggle.append(title, caret);
  const sub = doc.createElement('span');
  sub.className = 'surface-pad-sub';
  head.append(toggle, sub);

  const body = doc.createElement('div');
  body.className = 'surface-pad-body';

  const cornerGroup = doc.createElement('div');
  cornerGroup.className = 'surface-pad-corners';
  cornerGroup.setAttribute('role', 'radiogroup');
  cornerGroup.setAttribute('aria-label', 'Köşe');
  const cornerBtns = CORNER_NAMES.map((name, i) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'surface-pad-corner';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', `Köşe ${i + 1}, ${name.toLowerCase()}`);
    b.setAttribute('data-testid', `surface-pad-corner-${i}`);
    const n = doc.createElement('span');
    n.className = 'surface-pad-corner-n';
    n.textContent = String(i + 1);
    const nm = doc.createElement('span');
    nm.className = 'surface-pad-corner-name';
    nm.textContent = name.replace('-', ' ').toLowerCase();
    b.append(n, nm);
    b.addEventListener('click', () => onCorner(i));
    cornerGroup.appendChild(b);
    return b;
  });

  const grid = doc.createElement('div');
  grid.className = 'surface-pad-grid';
  const mkArrow = (dir) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'surface-pad-btn';
    b.setAttribute('aria-label', ARROW_LABEL[dir]);
    b.setAttribute('data-testid', `surface-pad-${dir}`);
    b.setAttribute('data-dir', dir);
    const s = doc.createElementNS(SVG_NS, 'svg');
    s.setAttribute('viewBox', '0 0 14 14');
    s.setAttribute('aria-hidden', 'true');
    const p = doc.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', ARROWS[dir]);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '1.5');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    s.appendChild(p);
    b.appendChild(s);
    b.addEventListener('click', () => onNudge(dir, bigStep));
    return b;
  };
  // Yatay şerit düzeni (alt çubuk): ← ↑ ↓ → tek satır; adım değeri adım seçicide görünür
  const arrows = ['left', 'up', 'down', 'right'].map(mkArrow);
  grid.append(...arrows);

  const aside = doc.createElement('div');
  aside.className = 'surface-pad-aside';
  const seg = doc.createElement('div');
  seg.className = 'st-seg surface-pad-step';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Adım');
  seg.setAttribute('data-testid', 'surface-pad-step');
  const stepBtns = steps.map((px, i) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = `${px} px`;
    b.setAttribute('data-testid', `surface-pad-step-${px}`);
    b.addEventListener('click', () => {
      bigStep = i > 0;
      syncStep();
    });
    seg.appendChild(b);
    return b;
  });
  const read = doc.createElement('output');
  read.className = 'surface-pad-read';
  read.setAttribute('data-testid', 'surface-pad-read');
  read.setAttribute('aria-label', 'Seçili köşenin çıktı konumu');
  aside.append(seg, read);

  body.append(cornerGroup, grid, aside);
  root.append(head, body);

  function syncStep() {
    stepBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === (bigStep ? 1 : 0))));
  }
  function syncOpen() {
    toggle.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    root.setAttribute('data-open', String(open));
  }
  toggle.addEventListener('click', () => {
    open = !open;
    syncOpen();
  });
  syncStep();
  syncOpen();

  const setText = (n, t) => {
    if (n.textContent !== t) n.textContent = t;
  };

  return {
    el: root,
    /**
     * @param {{ visible: boolean, readOnly: boolean, surfaceName?: string, corner: number|null, readout: {x:number,y:number}|null }} s
     * `readOnly` (Canlı mod): düğmeler devre dışı. `corner` yoksa yön düğmeleri devre dışı (önce köşe seçilir).
     */
    update(s) {
      if (root.hidden === s.visible) root.hidden = !s.visible;
      if (!s.visible) return;
      setText(sub, s.surfaceName ?? '');
      toggle.title = s.surfaceName ? `İnce ayar · ${s.surfaceName}` : 'İnce ayar';
      cornerBtns.forEach((b, i) => {
        b.setAttribute('aria-checked', String(s.corner === i));
        b.disabled = s.readOnly;
      });
      const noMove = s.readOnly || s.corner === null;
      for (const b of arrows) b.disabled = noMove;
      for (const b of stepBtns) b.disabled = s.readOnly;
      setText(read, s.corner !== null && s.readout ? `x ${s.readout.x} · y ${s.readout.y} px` : s.readOnly ? 'Canlı modda salt okunur' : 'Önce bir köşe seç');
      root.setAttribute('data-readonly', String(s.readOnly));
    },
    /** Sahne dar açılırken ilk kez kapalı başlatmak için. */
    setOpen(v) {
      open = Boolean(v);
      syncOpen();
    },
    isOpen: () => open,
    dispose() {
      root.remove();
    },
  };
}
