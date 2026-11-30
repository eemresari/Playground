// controls.js — framework'süz arayüz bileşenleri. Kontroller bir nesnedeki "a.b.c" yoluna bağlanır;
// değer değişince onChange çağrılır, refresh() modeldeki değeri (ör. klavyeyle değiştiyse) yeniden gösterir.

import { getPath, setPath } from '../engine/params.js';

/** Küçük DOM yardımcısı: h('div', { class: 'x', onclick }, 'metin', çocuk...) */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v; // yalnızca kendi kaynaklarımız (ikon/SVG), kullanıcı girdisi değil
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

let uid = 0;
const nextId = (p = 'c') => `${p}-${++uid}`;

function decimals(step) {
  if (!step || step >= 1) return 0;
  return Math.min(3, Math.ceil(-Math.log10(step) - 1e-9));
}

/** Sayıyı kontrolün biçimine göre yazar. */
export function formatValue(v, c) {
  if (typeof v !== 'number') return String(v);
  const d = decimals(c.step);
  switch (c.format) {
    case 'x':
      return `${v.toFixed(Math.max(d, 2))}×`;
    case 'pct':
      return `${(v * 100).toFixed(Math.max(0, d - 2))}%`;
    case 'signed':
      return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
    case 'px':
      return `${v.toFixed(d)} px`;
    case 'deg':
      return `${v.toFixed(d)}°`;
    case 's':
      return `${v.toFixed(d)} s`;
    default:
      return v.toFixed(d);
  }
}

/** Gelişmiş satırı için kontrol tanımını değerden ve aralık tablosundan çıkarır. */
export function inferControl(item, obj, ranges = {}) {
  const c = typeof item === 'string' ? { key: item } : { ...item };
  const v = getPath(obj, c.key);
  const parts = c.key.split('.');
  const last = parts[parts.length - 1];
  c.label ??= last;
  if (!c.type) {
    if (typeof v === 'boolean') c.type = 'toggle';
    else if (typeof v === 'string' && v.startsWith('#')) c.type = 'color';
    else c.type = 'range';
  }
  if (c.type === 'range' && c.min == null) {
    const r = ranges[last] ?? ranges[`${parts[0]}.*`];
    if (r) [c.min, c.max, c.step] = r;
    else {
      const a = Math.abs(v) || 1;
      [c.min, c.max, c.step] = [Math.min(0, v * 2), Math.max(1, a * 4), a < 1 ? 0.01 : 0.1];
    }
  }
  return c;
}

/**
 * @param {object} c       kontrol tanımı (types.js Control)
 * @param {object} obj     bağlı nesne
 * @param {(c:object, v:any) => void} onChange
 * @param {{compact?: boolean}} [opt]  compact: Gelişmiş satırı (etiket | kontrol | değer)
 * @returns {{el: HTMLElement, refresh: () => void}}
 */
export function makeControl(c, obj, onChange, opt = {}) {
  const get = () => getPath(obj, c.key);
  const set = (v) => {
    setPath(obj, c.key, v);
    onChange(c, v);
  };
  const type = c.type ?? (typeof get() === 'boolean' ? 'toggle' : 'range');
  const id = nextId();

  if (type === 'range') {
    const input = h('input', { type: 'range', id, min: c.min, max: c.max, step: c.step ?? 0.01 });
    const out = h('output', { for: id, class: 'ctl-value' });
    const refresh = () => {
      input.value = get();
      out.textContent = formatValue(Number(get()), c);
    };
    input.addEventListener('input', () => {
      set(Number(input.value));
      out.textContent = formatValue(Number(input.value), c);
    });
    refresh();
    if (opt.compact) {
      return { el: h('div', { class: 'ctl-row' }, h('label', { for: id, class: 'ctl-key' }, c.label), input, out), refresh };
    }
    return {
      el: h('div', { class: 'ctl' }, h('div', { class: 'ctl-head' }, h('label', { for: id }, c.label), out), input, c.hint && h('p', { class: 'ctl-hint' }, c.hint)),
      refresh,
    };
  }

  if (type === 'toggle') {
    const input = h('input', { type: 'checkbox', id, class: 'switch' });
    input.addEventListener('change', () => set(input.checked));
    const refresh = () => (input.checked = !!get());
    refresh();
    const cls = opt.compact ? 'ctl-row ctl-row--toggle' : 'ctl ctl--toggle';
    return { el: h('div', { class: cls }, h('label', { for: id, class: opt.compact ? 'ctl-key' : '' }, c.label), input, !opt.compact && c.hint && h('p', { class: 'ctl-hint' }, c.hint)), refresh };
  }

  if (type === 'color') {
    const input = h('input', { type: 'color', id });
    const out = h('output', { for: id, class: 'ctl-value' });
    input.addEventListener('input', () => {
      set(input.value);
      out.textContent = input.value;
    });
    const refresh = () => {
      input.value = get();
      out.textContent = get();
    };
    refresh();
    if (opt.compact) return { el: h('div', { class: 'ctl-row' }, h('label', { for: id, class: 'ctl-key' }, c.label), input, out), refresh };
    return { el: h('div', { class: 'ctl' }, h('div', { class: 'ctl-head' }, h('label', { for: id }, c.label), out), input), refresh };
  }

  if (type === 'select') {
    const sel = h('select', { id }, ...c.options.map((o, i) => h('option', { value: String(i) }, o.label)));
    sel.addEventListener('change', () => set(c.options[Number(sel.value)].value));
    const refresh = () => (sel.value = String(Math.max(0, c.options.findIndex((o) => o.value === get()))));
    refresh();
    return { el: h('div', { class: 'ctl' }, h('label', { for: id }, c.label), sel, c.hint && h('p', { class: 'ctl-hint' }, c.hint)), refresh };
  }

  // segmented | palette | swatch: tek seçimli düğme grubu
  const btns = c.options.map((o) => {
    let inner;
    if (type === 'palette') inner = [h('span', { class: 'dots', 'aria-hidden': 'true' }, ...o.colors.map((col) => h('span', { style: { background: col } }))), h('span', {}, o.label)];
    else if (type === 'swatch') inner = [h('span', { class: 'swatch-dot', 'aria-hidden': 'true', style: { background: o.value } })];
    else inner = [o.label];
    const b = h('button', { type: 'button', class: `seg-btn seg-btn--${type}`, 'aria-label': type === 'swatch' ? o.label : null, title: type === 'swatch' ? o.label : null }, ...inner);
    b.addEventListener('click', () => {
      set(o.value);
      refresh();
    });
    return b;
  });
  const refresh = () => {
    const v = get();
    c.options.forEach((o, i) => btns[i].setAttribute('aria-pressed', String(o.value === v)));
  };
  refresh();
  const groupLabel = nextId('g');
  return {
    el: h(
      'div',
      { class: 'ctl' },
      h('span', { id: groupLabel, class: 'ctl-label' }, c.label),
      h('div', { class: `seg seg--${type}`, role: 'group', 'aria-labelledby': groupLabel }, ...btns),
      c.hint && h('p', { class: 'ctl-hint' }, c.hint)
    ),
    refresh,
  };
}

/** Katlanır bölüm (Gelişmiş grupları). */
export function disclosure(title, meta, buildBody, { open = false, cls = '' } = {}) {
  const bodyId = nextId('d');
  const btn = h('button', { type: 'button', class: 'disc-btn', 'aria-expanded': String(open), 'aria-controls': bodyId }, h('span', { class: 'chev', 'aria-hidden': 'true' }), h('span', { class: 'disc-title' }, title), meta && h('span', { class: 'disc-meta' }, meta));
  const body = h('div', { class: 'disc-body', id: bodyId, hidden: !open });
  let built = false;
  const toggle = (on = body.hidden) => {
    body.hidden = !on;
    btn.setAttribute('aria-expanded', String(on));
    if (on && !built) {
      body.append(...[buildBody()].flat());
      built = true;
    }
  };
  btn.addEventListener('click', () => toggle());
  if (open) toggle(true);
  return h('div', { class: `disc ${cls}` }, btn, body);
}

export function button(label, onclick, { variant = '', icon = '', kbd = '', title = '' } = {}) {
  return h('button', { type: 'button', class: `btn ${variant}`, onclick, title: title || null }, icon && h('span', { class: 'ico', html: icon, 'aria-hidden': 'true' }), h('span', {}, label), kbd && h('kbd', {}, kbd));
}
