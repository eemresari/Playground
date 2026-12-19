// surface-model.test.js: F20b1 Y14 (ADR-0046, tasarım Liste A). Sahne listesi yüzey grupları + atama kuralları. Saf mantık, DOM/GPU yok.
import { describe, it, expect } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { createSelection } from '../../../src/ui/selection.js';
import {
  surfaceGroups, canAssign, moveOptions, addSurfaceState, surfaceColorVar, navItems, stepNav, BODY_REJECT_MESSAGE,
  fxLostOnAssign, fxLostMessage, hasSurfaces, cornerPatch, formatCorner, aspectMode, aspectForMode, maskSummary, surfaceChoices, surfaceFxList, reconcileTestPattern, surfaceErrorMessage, createTestPatternHolder,
} from '../../../src/ui/surface-model.js';
import { targetLabel } from '../../../src/ui/fx-target-model.js';
import { fxRegistry, config, rng, fixedNow } from '../core/fixtures.js';

function scene() {
  const store = createStore({ registry: fxRegistry, config, random: rng(7), now: fixedNow });
  const ok = (cmd) => {
    const r = store.dispatch(cmd);
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    return r.id;
  };
  return { store, ok, reg: store.registry, get state() { return store.state; } };
}

describe('F20b1 surface-model', () => {
  it('gruplama: atanmamış nesneler ana katmanda, yüzey nesneleri kendi satırında; üstteki önce', () => {
    const s = scene();
    const a = s.ok({ type: 'node.add', operator: 'box' });
    const b = s.ok({ type: 'node.add', operator: 'box' });
    const c = s.ok({ type: 'node.add', operator: 'box' });
    s.ok({ type: 'node.add', operator: 'lfo' }); // sinyal listelenmez
    const s1 = s.ok({ type: 'surface.add' });
    const s2 = s.ok({ type: 'surface.add' });
    s.ok({ type: 'node.setSurface', id: a, surface: s1 });
    s.ok({ type: 'node.setSurface', id: c, surface: s1 });
    const g = surfaceGroups(s.state);
    expect(g.main).toEqual([b]);
    expect(g.surfaces.map((x) => [x.id, x.index, x.objects])).toEqual([[s1, 0, [c, a]], [s2, 1, []]]);
  });

  it('yüzeyi olmayan eski durum: hepsi ana katman, yüzey listesi boş', () => {
    const s = scene();
    const a = s.ok({ type: 'node.add', operator: 'box' });
    const g = surfaceGroups({ ...s.state, surfaces: undefined });
    expect(g).toEqual({ main: [a], surfaces: [] });
  });

  it.each([
    ['nesne → yüzey', 'box', 'ok', null],
    ['beden ışığı → yüzey', 'bodyfx', 'surface-body', BODY_REJECT_MESSAGE],
    ['sinyal → yüzey', 'lfo', 'invalid', 'Yalnız nesneler yüzeye atanır'],
    ['fx → yüzey (targets komutça silinir)', 'blur', 'ok', null],
  ])('canAssign: %s', (_ad, operator, code, message) => {
    const s = scene();
    const id = s.ok({ type: 'node.add', operator });
    const sid = s.ok({ type: 'surface.add' });
    const v = canAssign(s.state.nodes[id], s.state.surfaces[0], s.reg);
    expect(v.ok).toBe(code === 'ok');
    if (code !== 'ok') expect(v).toEqual({ ok: false, code, message });
    expect(sid).toBe(s.state.surfaces[0].id);
  });

  it('canAssign: ana katman (null) uygun; bilinmeyen yüzey reddedilir; sonuç komutla tutarlı', () => {
    const s = scene();
    const a = s.ok({ type: 'node.add', operator: 'box' });
    const body = s.ok({ type: 'node.add', operator: 'bodyfx' });
    s.ok({ type: 'surface.add' });
    expect(canAssign(s.state.nodes[a], null, s.reg)).toEqual({ ok: true });
    expect(canAssign(s.state.nodes[a], undefined, s.reg).code).toBe('surface-unknown');
    // beden ışığı: model reddeder, komut da reddeder (aynı kural)
    expect(canAssign(s.state.nodes[body], s.state.surfaces[0], s.reg).ok).toBe(false);
    expect(s.store.dispatch({ type: 'node.setSurface', id: body, surface: s.state.surfaces[0].id }).error.code).toBe('surface-body');
  });

  it('moveOptions: mevcut yüzey işaretli/pasif, beden ışığında hepsi gerekçeyle pasif, sinyalde null', () => {
    const s = scene();
    const a = s.ok({ type: 'node.add', operator: 'box' });
    const body = s.ok({ type: 'node.add', operator: 'bodyfx' });
    const lfo = s.ok({ type: 'node.add', operator: 'lfo' });
    const s1 = s.ok({ type: 'surface.add', name: 'Duvar' });
    const s2 = s.ok({ type: 'surface.add', name: 'Zemin' });
    s.ok({ type: 'node.setSurface', id: a, surface: s1 });
    const o = moveOptions(s.state, s.reg, a);
    expect(o.surfaces.map((x) => [x.label, x.current, x.disabled])).toEqual([['Duvar', true, true], ['Zemin', false, false]]);
    expect(o.main).toEqual({ disabled: false, current: false });
    const b = moveOptions(s.state, s.reg, body);
    expect(b.surfaces.every((x) => x.disabled && x.hint === BODY_REJECT_MESSAGE)).toBe(true);
    expect(b.main.disabled).toBe(true);
    expect(moveOptions(s.state, s.reg, lfo)).toBeNull();
    expect(s2).toBeTruthy();
  });

  it('addSurfaceState: sınırda devre dışı + ipucu', () => {
    const s = scene();
    const max = config.surface.maxSurfaces;
    expect(addSurfaceState(s.state, max)).toEqual({ count: 0, max, disabled: false, hint: '' });
    for (let i = 0; i < max; i++) s.ok({ type: 'surface.add' });
    expect(addSurfaceState(s.state, max)).toEqual({ count: max, max, disabled: true, hint: `En çok ${max} yüzey eklenebilir` });
    expect(s.store.dispatch({ type: 'surface.add' }).error.code).toBe('surface-limit');
  });

  it('renk: yüzey sırasından --surface-1..8, 9. yüzey başa döner', () => {
    expect([0, 1, 7, 8].map((i) => surfaceColorVar(i))).toEqual(['--surface-1', '--surface-2', '--surface-8', '--surface-1']);
  });

  it('klavye sırası: yüzey satırı + nesneleri; stepNav uçlarda durur', () => {
    const s = scene();
    const a = s.ok({ type: 'node.add', operator: 'box' });
    const s1 = s.ok({ type: 'surface.add' });
    const s2 = s.ok({ type: 'surface.add' });
    s.ok({ type: 'node.setSurface', id: a, surface: s1 });
    const items = navItems(s.state);
    expect(items).toEqual([{ kind: 'surface', id: s1 }, { kind: 'node', id: a }, { kind: 'surface', id: s2 }]);
    expect(stepNav(items, null, 1)).toEqual(items[0]);
    expect(stepNav(items, items[1], 1)).toEqual(items[2]);
    expect(stepNav(items, items[2], 1)).toEqual(items[2]);
    expect(stepNav(items, items[0], -1)).toEqual(items[0]);
  });

  it('yüzey silinince nesne ana katmana döner, fx targets [] (atıl); etiket yüzeyli fx için "Yüzey: ad"', () => {
    const s = scene();
    const a = s.ok({ type: 'node.add', operator: 'box' });
    const fx = s.ok({ type: 'node.add', operator: 'blur' });
    const s1 = s.ok({ type: 'surface.add', name: 'Duvar' });
    s.ok({ type: 'node.setSurface', id: a, surface: s1 });
    s.ok({ type: 'node.setSurface', id: fx, surface: s1 });
    expect(targetLabel(s.state, fx)).toEqual({ text: 'Yüzey: Duvar', warn: false });
    s.ok({ type: 'surface.remove', id: s1 });
    expect(surfaceGroups(s.state)).toEqual({ main: [a], surfaces: [] });
    expect(s.state.nodes[fx].targets).toEqual([]);
    expect(s.state.nodes[a].surface).toBeUndefined();
  });

  it('seçim: düğüm ve yüzey seçimi birbirini dışlar; silinen yüzey seçimi düşer; set(null) ikisini kapatır', () => {
    const s = scene();
    const a = s.ok({ type: 'node.add', operator: 'box' });
    const s1 = s.ok({ type: 'surface.add' });
    const sel = createSelection({ store: s.store });
    const seen = [];
    sel.subscribe((id) => seen.push([id, sel.getSurface()]));
    expect(sel.setSurface(s1)).toBe(true);
    expect([sel.get(), sel.getSurface()]).toEqual([null, s1]);
    expect(sel.set(a)).toBe(true);
    expect([sel.get(), sel.getSurface()]).toEqual([a, null]);
    expect(sel.setSurface('s_yok')).toBe(false); // geçersiz kimlik → null; düğüm seçimi kalkmaz, değişiklik yok
    expect([sel.get(), sel.getSurface()]).toEqual([a, null]);
    sel.setSurface(s1);
    s.ok({ type: 'surface.remove', id: s1 });
    expect(sel.getSurface()).toBeNull();
    sel.setSurface(null);
    expect(seen.length).toBeGreaterThanOrEqual(3);
    sel.dispose();
  });
  it.each([
    ['0.25', 0, 0, { ok: true, v: 0.25, changed: true }],
    ['0,3334', 1, 1, { ok: true, v: 0.333, changed: true }], // virgül kabul, 3 ondalığa yuvarlanır (hata ≤ 0,001)
    ['0.5', 2, 0, { ok: true, v: 0.5, changed: false }], // aynı değer: komut gönderilmez
    ['abc', 0, 0, { ok: false }],
    ['', 3, 1, { ok: false }],
  ])('köşe alanı %j (köşe %i eksen %i) → yama', (text, i, axis, want) => {
    const corners = [0.1, 0.1, 0.9, 0.1, 0.5, 0.9, 0.1, 0.9];
    const p = cornerPatch(corners, i, axis, text);
    expect(p.ok).toBe(want.ok);
    if (want.ok) {
      expect(p.corners[i * 2 + axis]).toBe(want.v);
      expect(p.changed).toBe(want.changed);
    }
  });

  it('en-boy segmenti ↔ aspect, maske özeti, köşe biçimi', () => {
    expect(aspectMode(0)).toBe('output');
    expect(aspectMode(4 / 3)).toBe('4:3');
    expect(aspectMode(1.5)).toBe('free');
    expect(aspectForMode('16:9', 0)).toBeCloseTo(16 / 9, 9);
    expect(aspectForMode('free', 1.5)).toBe(1.5);
    expect(maskSummary(null)).toMatchObject({ has: false, text: 'Yok' });
    expect(maskSummary([0, 0, 1, 0, 1, 1, 0, 1])).toMatchObject({ has: true, count: 4, text: '4 nokta' });
    expect(formatCorner(0.5)).toBe('0.500');
    expect(formatCorner(-0.0001)).toBe('0.000');
  });

  it('surfaceChoices: fx seçilebilir, beden ışığı kilitli; yüzey fx listesi; test deseni uzlaşması; ret iletisi', () => {
    const s = scene();
    const o = s.ok({ type: 'node.add', operator: 'box' });
    const body = s.ok({ type: 'node.add', operator: 'bodyfx' });
    const fx = s.ok({ type: 'node.add', operator: 'blur' });
    const s1 = s.ok({ type: 'surface.add' });
    const c = surfaceChoices(s.state, s.reg, o);
    expect(c.options.map((x) => x.label)).toEqual(['Ana katman', s.state.surfaces[0].name]);
    expect(c.locked).toBe(false);
    expect(surfaceChoices(s.state, s.reg, body)).toMatchObject({ locked: true, hint: BODY_REJECT_MESSAGE });
    expect(surfaceChoices(s.state, s.reg, 'yok')).toBeNull();
    s.ok({ type: 'node.setSurface', id: fx, surface: s1 });
    expect(surfaceChoices(s.state, s.reg, fx).value).toBe(s1);
    expect(surfaceFxList(s.state, s1)).toEqual([{ id: fx, name: s.state.nodes[fx].name }]);
    expect(reconcileTestPattern(s1, s.state)).toBe(s1);
    expect(reconcileTestPattern('s_yok', s.state)).toBeNull();
    expect(reconcileTestPattern('all', s.state)).toBe('all');
    const bad = s.store.dispatch({ type: 'surface.update', id: s1, patch: { corners: [0, 0, 0, 0, 0, 0, 0, 0] } });
    expect(bad.ok).toBe(false);
    expect(surfaceErrorMessage(bad.error)).not.toBe('');
  });

  it.each([
    ['yüzeye girerken hedefli fx sayılır', 'in', 1, 'Nesne yüzeye taşındı; 1 efektin hedefinden çıkarıldı'],
    ['ana katmana dönüşte etki yok', 'out', 0, null],
    ['hedefsiz nesnede etki yok', 'free', 0, null],
  ])('fxLostOnAssign + ileti: %s', (_n, mode, count, msg) => {
    const s = scene();
    const a = s.ok({ type: 'node.add', operator: 'box' });
    const b = s.ok({ type: 'node.add', operator: 'box' });
    s.ok({ type: 'node.add', operator: 'blur', targets: [a] });
    const s1 = s.ok({ type: 'surface.add' });
    const id = mode === 'free' ? b : a;
    const surface = mode === 'out' ? null : s1;
    const lost = fxLostOnAssign(s.state, id, surface);
    expect(lost).toHaveLength(count);
    expect(fxLostMessage(lost.length)).toBe(msg);
    if (mode === 'in') {
      s.ok({ type: 'node.setSurface', id: a, surface: s1 });
      expect(fxLostOnAssign(s.state, a, s1)).toEqual([]); // komut sonrası hedeften çıkmıştır
    }
  });

  it('yüzey yokken gizleme kararı: hasSurfaces false, moveOptions null; yüzey eklenince döner', () => {
    const s = scene();
    const a = s.ok({ type: 'node.add', operator: 'box' });
    expect(hasSurfaces(s.state)).toBe(false);
    expect(moveOptions(s.state, s.reg, a)).toBeNull();
    s.ok({ type: 'surface.add' });
    expect(hasSurfaces(s.state)).toBe(true);
    expect(moveOptions(s.state, s.reg, a)).not.toBeNull();
  });

  it('config\'ten gelen oranlar: segment sırası ve en-boy eşlemesi', () => {
    expect(aspectMode(16 / 9)).toBe('16:9');
    expect(aspectMode(0)).toBe('output');
    expect(aspectMode(1.5)).toBe('free');
    expect(aspectForMode('4:3', 0)).toBeCloseTo(4 / 3, 9);
  });
});

describe('F20b2 test deseni tutucusu', () => {
  it('toggle aynı yüzeyde kapatır, başkasında geçer; yalnız değişimde apply + abone çağrılır', () => {
    const applied = [];
    const h = createTestPatternHolder((v) => applied.push(v));
    let n = 0;
    const off = h.subscribe(() => n++);
    expect(h.toggle('s_a')).toBe(true);
    expect(h.toggle('s_b')).toBe(true);
    expect(h.set('s_b')).toBe(false);
    expect(h.toggle('s_b')).toBe(true);
    expect(h.get()).toBeNull();
    expect(applied).toEqual(['s_a', 's_b', null]);
    expect(n).toBe(3);
    off();
    h.set('all');
    expect(n).toBe(3);
  });
});
