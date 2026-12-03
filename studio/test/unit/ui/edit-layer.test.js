// edit-layer.test.js: F9b-3a T64 Düzenle SVG katmanı (sahte DOM; jsdom yok): mount/unmount, sınıflar, çerçeve konumu, seçim, idempotent update.
import { describe, it, expect } from 'vitest';
import { createEditLayer } from '../../../src/ui/edit/edit-layer.js';
import { config } from '../../../src/config.js';

function fakeNode(tag) {
  return {
    tag, attrs: new Map(), children: [], parentNode: null, writes: 0,
    setAttribute(k, v) { this.writes++; this.attrs.set(k, String(v)); },
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
    removeAttribute(k) { this.writes++; this.attrs.delete(k); },
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; },
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; return c; },
  };
}
const fakeDoc = () => ({ createElementNS: (_ns, tag) => fakeNode(tag) });
const find = (n, cls) => {
  if ((n.getAttribute('class') || '') === cls) return n;
  for (const c of n.children) { const r = find(c, cls); if (r) return r; }
  return null;
};
const total = (n) => n.writes + n.children.reduce((s, c) => s + total(c), 0);
const A = 16 / 9;
const GRID = { step: 0.25, majorEvery: 4 };
const make = () => createEditLayer({ doc: fakeDoc(), grid: GRID });
const num = (n, k) => Number(n.getAttribute(k));
const quad = (a, b) => [{ x: -a, y: b }, { x: a, y: b }, { x: a, y: -b }, { x: -a, y: -b }];

describe('createEditLayer', () => {
  it('kök svg.vp-edit ve alt sınıflar; seçim yokken poligon yok', () => {
    const l = make();
    l.update({ box: { x: 0, y: 0, w: 1920, h: 1080 }, outAspect: A, selection: null });
    expect(l.el.tag).toBe('svg');
    expect(l.el.getAttribute('class')).toBe('vp-edit');
    for (const c of ['vp-edit-frame', 'vp-edit-grid', 'vp-edit-grid-minor', 'vp-edit-grid-major']) expect(find(l.el, c)).not.toBeNull();
    expect(find(l.el, 'vp-edit-sel')).toBeNull();
  });

  it('mount/unmount stage içine ekler ve çıkarır; tekrar mount çoğaltmaz', () => {
    const l = make();
    const stage = fakeNode('div');
    l.mount(stage); l.mount(stage);
    expect(stage.children).toEqual([l.el]);
    l.unmount();
    expect(stage.children.length).toBe(0);
    l.unmount();
  });

  it('çerçeve: 1920×1080 kutu 16/9 ±1 px; ofset eklenir; dar kutuda ortalanır', () => {
    const l = make();
    l.update({ box: { x: 24, y: 24, w: 1920, h: 1080 }, outAspect: A });
    const r = find(l.el, 'vp-edit-frame');
    expect(Math.abs(num(r, 'x') - 24)).toBeLessThanOrEqual(1);
    expect(Math.abs(num(r, 'y') - 24)).toBeLessThanOrEqual(1);
    expect(Math.abs(num(r, 'width') - 1920)).toBeLessThanOrEqual(1);
    expect(Math.abs(num(r, 'height') - 1080)).toBeLessThanOrEqual(1);
    l.update({ box: { x: 0, y: 0, w: 960, h: 1080 }, outAspect: A });
    expect(Math.abs(num(r, 'width') - 960)).toBeLessThanOrEqual(1);
    expect(Math.abs(num(r, 'height') - 540)).toBeLessThanOrEqual(1);
    expect(Math.abs(num(r, 'y') - 270)).toBeLessThanOrEqual(1);
    expect(l.frame().w).toBeCloseTo(960, 6);
  });

  it('ızgara path d dolu; majör ve minör ayrı', () => {
    const l = make();
    l.update({ box: { w: 1920, h: 1080 }, outAspect: A });
    const minor = find(l.el, 'vp-edit-grid-minor').getAttribute('d');
    const major = find(l.el, 'vp-edit-grid-major').getAttribute('d');
    expect(minor).toMatch(/^M/);
    expect(major).toMatch(/^M/);
    expect(minor).not.toBe(major);
  });

  it('seçim poligonu köşeleri ekrana oturur; null olunca kaldırılır', () => {
    const l = make();
    const box = { x: 0, y: 0, w: 1920, h: 1080 };
    l.update({ box, outAspect: A, selection: { corners: quad(0.5, 0.5) } });
    const sel = find(l.el, 'vp-edit-sel');
    expect(sel).not.toBeNull();
    expect(sel.getAttribute('points')).toBe('690,270 1230,270 1230,810 690,810');
    expect(l.handlePoints().se).toEqual({ x: 1230, y: 810 });
    l.update({ box, outAspect: A, selection: null });
    expect(find(l.el, 'vp-edit-sel')).toBeNull();
    expect(l.handlePoints()).toBeNull();
  });

  it('idempotent: aynı girdide DOM yazısı yok; değişen girdide var', () => {
    const l = make();
    const input = () => ({ box: { x: 24, y: 24, w: 1920, h: 1080 }, outAspect: A, selection: { corners: quad(1, 1) } });
    l.update(input());
    const before = total(l.el);
    l.update(input()); l.update(input());
    expect(total(l.el)).toBe(before);
    l.update({ ...input(), outAspect: 21 / 9 });
    expect(total(l.el)).toBeGreaterThan(before);
  });

  it('setAttr: yazar, aynı değerde tekrar yazmaz, null kaldırır', () => {
    const l = make();
    l.setAttr('data-edit-lock', 'x');
    expect(l.el.getAttribute('data-edit-lock')).toBe('x');
    const w = l.el.writes;
    l.setAttr('data-edit-lock', 'x');
    expect(l.el.writes).toBe(w);
    l.setAttr('data-edit-lock', null);
    expect(l.el.getAttribute('data-edit-lock')).toBeNull();
  });

  it('geçersiz kutu/oran: çökmez, çerçeve null, seçim yok', () => {
    const l = make();
    l.update({ box: { w: 0, h: 0 }, outAspect: A, selection: { corners: quad(0, 0) } });
    expect(l.frame()).toBeNull();
    expect(find(l.el, 'vp-edit-sel')).toBeNull();
    l.update({ box: null, outAspect: NaN });
    expect(l.frame()).toBeNull();
  });

  it('seçimde 4 köşe tutamacı: data-handle, hit/box kenarı config\'ten; seçim kalkınca yok; idempotent', () => {
    const l = make();
    const box = { x: 0, y: 0, w: 1920, h: 1080 };
    l.update({ box, outAspect: A, selection: null });
    const handles = () => l.el.children.filter((c) => c.getAttribute('class') === 'vp-edit-handle');
    expect(handles()).toHaveLength(0);
    const sel = { corners: quad(0.3, 0.2) };
    l.update({ box, outAspect: A, selection: sel });
    expect(handles().map((g) => g.getAttribute('data-handle')).sort()).toEqual(['ne', 'nw', 'se', 'sw']);
    const pts = l.handlePoints();
    for (const g of handles()) {
      const name = g.getAttribute('data-handle');
      const hit = find(g, 'vp-edit-handle-hit');
      const bx = find(g, 'vp-edit-handle-box');
      expect(num(hit, 'width')).toBe(config.ui.edit.handleHitPx);
      expect(num(hit, 'height')).toBe(config.ui.edit.handleHitPx);
      expect(num(bx, 'width')).toBe(config.ui.edit.handlePx);
      expect(num(bx, 'x') + config.ui.edit.handlePx / 2).toBeCloseTo(pts[name].x, 2);
      expect(num(hit, 'y') + config.ui.edit.handleHitPx / 2).toBeCloseTo(pts[name].y, 2);
    }
    const w = total(l.el);
    l.update({ box, outAspect: A, selection: sel });
    expect(total(l.el)).toBe(w);
    l.update({ box, outAspect: A, selection: null });
    expect(handles()).toHaveLength(0);
  });
});
