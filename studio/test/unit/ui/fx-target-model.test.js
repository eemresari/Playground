// fx-target-model.test.js: F19b2 D1 (ADR-0042 §8; K23-K25). Saf mantık, DOM/GPU yok.
import { describe, it, expect } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { targetableNodes, resolveFxDrop, targetLabel, targetListState } from '../../../src/ui/fx-target-model.js';
import { fxRegistry, config, rng, fixedNow } from '../core/fixtures.js';

function scene() {
  const store = createStore({ registry: fxRegistry, config, random: rng(5), now: fixedNow });
  const add = (operator, extra = {}) => {
    const r = store.dispatch({ type: 'node.add', operator, ...extra });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    return r.id;
  };
  const rename = (id, name) => expect(store.dispatch({ type: 'node.rename', id, name }).ok).toBe(true);
  return { store, add, rename, reg: store.registry, get state() { return store.state; } };
}

describe('K23 targetableNodes / resolveFxDrop', () => {
  it('graph sırasıyla hedeflenebilirler; sinyal, fx ve beden ışığı hariç', () => {
    const s = scene();
    const a = s.add('box');
    s.add('lfo');
    s.add('bodyfx');
    s.add('blur');
    const b = s.add('box');
    expect(targetableNodes(s.state, s.reg).map((n) => n.id)).toEqual([a, b]);
    expect(targetableNodes(s.state, s.reg)[0]).toEqual({ id: a, name: s.state.nodes[a].name });
  });

  it('boş alan → tüm çıktı; nesne → [id]; sonuç komutla geçerli', () => {
    const s = scene();
    const a = s.add('box');
    expect(resolveFxDrop(s.state, s.reg, null)).toEqual({ targets: null, joined: false, rejected: false });
    expect(resolveFxDrop(s.state, s.reg, '')).toEqual({ targets: null, joined: false, rejected: false });
    const r = resolveFxDrop(s.state, s.reg, a);
    expect(r).toEqual({ targets: [a], joined: false, rejected: false });
    expect(s.store.dispatch({ type: 'node.add', operator: 'blur', targets: r.targets }).ok).toBe(true);
  });

  it('katmandaki nesneye bırakma → katmanın tüm kümesi, joined', () => {
    const s = scene();
    const a = s.add('box');
    const b = s.add('box');
    s.add('blur', { targets: [a, b] });
    const r = resolveFxDrop(s.state, s.reg, b);
    expect(r).toEqual({ targets: [a, b], joined: true, rejected: false });
    expect(s.store.dispatch({ type: 'node.add', operator: 'blur', targets: r.targets }).ok).toBe(true);
  });

  it('tüm-çıktı ve atıl fx katman sayılmaz', () => {
    const s = scene();
    const a = s.add('box');
    s.add('blur');
    s.add('blur', { targets: [] });
    expect(resolveFxDrop(s.state, s.reg, a)).toEqual({ targets: [a], joined: false, rejected: false });
  });

  it('beden ışığı / sinyal / fx / bilinmeyen → rejected + neden', () => {
    const s = scene();
    const body = s.add('bodyfx');
    const lfo = s.add('lfo');
    const fx = s.add('blur');
    for (const id of [body, lfo, fx, 'n_yok']) {
      const r = resolveFxDrop(s.state, s.reg, id);
      expect(r.rejected, id).toBe(true);
      expect(r.targets).toBeNull();
      expect(r.reason).toMatch(/\S/);
    }
  });
});

describe('K24 targetLabel', () => {
  it('Tüm çıktı | A | A, B | A +N | Hedef yok', () => {
    const label = (pick) => {
      const s = scene();
      const ids = ['Kare', 'Daire', 'Çizgi', 'Nokta'].map((n) => {
        const id = s.add('box');
        s.rename(id, n);
        return id;
      });
      const targets = pick(ids);
      const id = s.add('blur', targets ? { targets } : {});
      return targetLabel(s.state, s.state.nodes[id]);
    };
    expect(label(() => null)).toEqual({ text: 'Tüm çıktı', warn: false });
    expect(label((i) => [i[0]])).toEqual({ text: 'Kare', warn: false });
    expect(label((i) => [i[0], i[1]])).toEqual({ text: 'Kare, Daire', warn: false });
    expect(label((i) => i)).toEqual({ text: 'Kare +3', warn: false });
    expect(label(() => [])).toEqual({ text: 'Hedef yok', warn: true });
  });

  it('kimlik de verilebilir; silinen hedef boşalınca Hedef yok', () => {
    const s = scene();
    const a = s.add('box');
    const fx = s.add('blur', { targets: [a] });
    expect(targetLabel(s.state, fx).text).toBe(s.state.nodes[a].name);
    s.store.dispatch({ type: 'node.remove', id: a });
    expect(targetLabel(s.state, fx)).toEqual({ text: 'Hedef yok', warn: true });
  });
});

describe('K25 targetListState', () => {
  it('her hedeflenebilir nesne için satır; işaret hedeflerden gelir; çakışma yoksa pasif yok', () => {
    const s = scene();
    const a = s.add('box');
    const b = s.add('box');
    s.add('bodyfx');
    const fx = s.add('blur', { targets: [a] });
    const list = targetListState(s.state, s.reg, fx);
    expect(list.map((r) => [r.id, r.checked, r.disabled, r.hint])).toEqual([[a, true, false, ''], [b, false, false, '']]);
    expect(list[0].label).toBe(s.state.nodes[a].name);
  });

  it('başka kümeyle kısmi örtüşme yaratacak nesne pasif + ipucu; eşit küme paylaşılabilir', () => {
    const s = scene();
    const a = s.add('box');
    const b = s.add('box');
    const c = s.add('box');
    const other = s.add('blur', { targets: [a, b] });
    s.rename(other, 'Bulanık');
    const fx = s.add('blur', { targets: [c] });
    const byId = (list) => Object.fromEntries(list.map((r) => [r.id, r]));
    let l = byId(targetListState(s.state, s.reg, fx));
    expect(l[a]).toMatchObject({ checked: false, disabled: true, hint: 'Başka efekt katmanında: Bulanık' });
    expect(l[b].disabled).toBe(true);
    expect(l[c]).toMatchObject({ checked: true, disabled: false });
    // paylaşan fx: kümeyle aynı → işaretli; işareti kaldırmak kısmi örtüşme olur → pasif
    const twin = s.add('blur', { targets: [b, a] });
    l = byId(targetListState(s.state, s.reg, twin));
    expect(l[a]).toMatchObject({ checked: true, disabled: true });
    expect(l[c].disabled).toBe(true); // [a, b, c] iki kümeyle kısmen örtüşür
    // tüm çıktıdaki fx: tek nesne eklemek, tek nesnelik kümeyle çakışmaz
    const all = s.add('blur');
    l = byId(targetListState(s.state, s.reg, all));
    expect(l[c].disabled).toBe(false); // [c] = `fx` katmanının kümesi (eşit küme paylaşılır)
    expect(l[a].disabled).toBe(true); // [a] ≠ {a, b}: kısmi örtüşme
  });

  it('Inspector başlangıcı: targets [] ve null iken hiçbir satır işaretli/pasif değil; işaretle → tek komutla küme', () => {
    const s = scene();
    const a = s.add('box');
    const b = s.add('box');
    const fx = s.add('blur');
    expect(targetListState(s.state, s.reg, fx).every((r) => !r.checked && !r.disabled)).toBe(true);
    expect(s.store.dispatch({ type: 'node.setTargets', id: fx, targets: [] }).ok).toBe(true);
    expect(targetListState(s.state, s.reg, fx).every((r) => !r.checked && !r.disabled)).toBe(true);
    expect(targetLabel(s.state, fx)).toEqual({ text: 'Hedef yok', warn: true });
    expect(s.store.dispatch({ type: 'node.setTargets', id: fx, targets: [a, b] }).ok).toBe(true);
    expect(targetListState(s.state, s.reg, fx).map((r) => r.checked)).toEqual([true, true]);
  });

  it('sınırdayken işaretsiz satırlar pasif + ipucu; işaretliler açık kalır', () => {
    const s = scene();
    const a = s.add('box');
    const b = s.add('box');
    const c = s.add('box');
    const fx = s.add('blur', { targets: [a, b] });
    const list = targetListState(s.state, s.reg, fx, 2);
    expect(list.map((r) => [r.id, r.checked, r.disabled, r.hint])).toEqual([[a, true, false, ''], [b, true, false, ''], [c, false, true, 'En çok 2 nesne']]);
    expect(targetListState(s.state, s.reg, fx, 3).every((r) => !r.disabled)).toBe(true);
  });

  it('fx olmayan/bilinmeyen kimlik → boş liste', () => {
    const s = scene();
    const a = s.add('box');
    expect(targetListState(s.state, s.reg, a)).toEqual([]);
    expect(targetListState(s.state, s.reg, 'n_yok')).toEqual([]);
  });
});
