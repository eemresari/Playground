// content-model.test.js: F20b2 Y19b (ADR-0046, tasarım İçerik A). Yüzey içeriği görünümünün saf mantığı; DOM/GPU yok.
import { describe, it, expect } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { aspectLabel, contentMenuItems, reconcileContentSurface, contentBadgeText, hiddenOutsideCount, miniPoints, contentColorVar } from '../../../src/ui/content-model.js';
import { fxRegistry, config, rng, fixedNow } from '../core/fixtures.js';

function scene() {
  const store = createStore({ registry: fxRegistry, config, random: rng(3), now: fixedNow });
  const ok = (cmd) => {
    const r = store.dispatch(cmd);
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    return r.id;
  };
  return { store, ok, get state() { return store.state; } };
}

describe('F20b2 content-model', () => {
  it('aspectLabel: hazır oran, serbest oran, geçersiz', () => {
    expect(aspectLabel(1)).toBe('1:1');
    expect(aspectLabel(16 / 9)).toBe('16:9');
    expect(aspectLabel(4 / 3)).toBe('4:3');
    expect(aspectLabel(2.35)).toBe('2,35:1');
    expect(aspectLabel(0)).toBe('—');
    expect(aspectLabel(NaN)).toBe('—');
  });

  it('menü: yüzeysiz yalnız Çıktı; yüzeyli Çıktı + her yüzey (ad, oran, nesne sayısı, renk)', () => {
    const s = scene();
    expect(contentMenuItems(s.state)).toHaveLength(1);
    const a = s.ok({ type: 'surface.add', name: 'Duvar' });
    const b = s.ok({ type: 'surface.add', name: 'Zemin', aspect: 4 / 3 });
    const n1 = s.ok({ type: 'node.add', operator: 'box' });
    s.ok({ type: 'node.add', operator: 'box' });
    s.ok({ type: 'node.setSurface', id: n1, surface: a });
    const items = contentMenuItems(s.state, { aspectOf: (id) => (id === a ? 16 / 9 : null), outAspect: 16 / 9 });
    expect(items.map((i) => i.id)).toEqual([null, a, b]);
    expect(items[0]).toMatchObject({ kind: 'output', label: 'Çıktı', hint: 'tüm projektör · 16:9' });
    expect(items[1]).toMatchObject({ kind: 'surface', label: 'Duvar', hint: '16:9 · 1 nesne', colorVar: '--surface-1', disabled: false });
    expect(items[2]).toMatchObject({ label: 'Zemin', hint: '4:3 · 0 nesne', colorVar: '--surface-2' }); // motor yanıtı yok: yüzeyin kendi oranı
  });

  it('menü: sinyal düğümü nesne sayılmaz; kapalı yüzey seçilemez', () => {
    const s = scene();
    const a = s.ok({ type: 'surface.add' });
    s.ok({ type: 'node.add', operator: 'lfo' });
    s.ok({ type: 'surface.update', id: a, patch: { enabled: false } });
    const it = contentMenuItems(s.state, { outAspect: 1 })[1];
    expect(it.disabled).toBe(true);
    expect(it.hint).toContain('0 nesne');
  });

  it('reconcileContentSurface: var ve açıksa aynı; silindi/kapandı/null → null', () => {
    const s = scene();
    const a = s.ok({ type: 'surface.add' });
    expect(reconcileContentSurface(a, s.state)).toBe(a);
    expect(reconcileContentSurface(null, s.state)).toBe(null);
    expect(reconcileContentSurface('yok', s.state)).toBe(null);
    s.ok({ type: 'surface.update', id: a, patch: { enabled: false } });
    expect(reconcileContentSurface(a, s.state)).toBe(null);
    s.ok({ type: 'surface.update', id: a, patch: { enabled: true } });
    s.ok({ type: 'surface.remove', id: a });
    expect(reconcileContentSurface(a, s.state)).toBe(null);
  });

  it('rozet metni ve gizli nesne sayısı (yalnız nesneler; yüzey dışı = ana katman + diğer yüzeyler)', () => {
    const s = scene();
    const a = s.ok({ type: 'surface.add' });
    const b = s.ok({ type: 'surface.add' });
    const n1 = s.ok({ type: 'node.add', operator: 'box' });
    const n2 = s.ok({ type: 'node.add', operator: 'box' });
    s.ok({ type: 'node.add', operator: 'box' });
    s.ok({ type: 'node.add', operator: 'lfo' });
    s.ok({ type: 'node.setSurface', id: n1, surface: a });
    s.ok({ type: 'node.setSurface', id: n2, surface: b });
    expect(hiddenOutsideCount(s.state, a)).toBe(2);
    expect(contentBadgeText('Küp ön', '1:1')).toBe('Yüzey içeriği · Küp ön · 1:1');
    expect(contentColorVar(s.state, b)).toBe('--surface-2');
  });

  it('miniPoints: 4 köşe → points; eksik/NaN → boş', () => {
    expect(miniPoints([0.1, 0.2, 0.9, 0.2, 0.9, 0.8, 0.1, 0.8])).toBe('0.1,0.2 0.9,0.2 0.9,0.8 0.1,0.8');
    expect(miniPoints([0, 0, 1])).toBe('');
    expect(miniPoints([0, 0, 1, 0, 1, 1, NaN, 1])).toBe('');
    expect(miniPoints(null)).toBe('');
  });
});
