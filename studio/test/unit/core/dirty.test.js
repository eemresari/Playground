// dirty.test.js: kaydedilmemiş değişiklik takibi (F6 T5, K14 U-DIRTY-1..5). Gerçek store + file.js serialize; sahte zamanlayıcı.
import { describe, it, expect, vi } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { serialize } from '../../../src/core/project/file.js';
import { createDirtyTracker, contentFingerprint } from '../../../src/core/project/dirty.js';
import { registry, config, rng } from './fixtures.js';

function setup({ baselineEmpty = false } = {}) {
  let n = 0;
  const store = createStore({ registry, config, random: rng(5), now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++n)) });
  const jobs = [];
  const timers = {
    setTimeout: (fn, ms) => (jobs.push({ fn, ms }), jobs.length),
    clearTimeout: (t) => {
      if (t) jobs[t - 1] = null;
    },
  };
  const onChange = vi.fn();
  const fingerprint = contentFingerprint((s) => serialize(s, { registry, config }));
  const tracker = createDirtyTracker({
    store,
    fingerprint,
    delayMs: config.autosave.delayMs,
    onChange,
    timers,
    ...(baselineEmpty ? { baseline: store.emptyState() } : {}),
  });
  const flush = () => jobs.splice(0).forEach((j) => j?.fn());
  return { store, tracker, onChange, jobs, flush };
}

describe('U-DIRTY createDirtyTracker', () => {
  it('U-DIRTY-1 değişiklik yokken temiz; ekleme sonrası kirli', () => {
    const { store, tracker } = setup();
    expect(tracker.check()).toBe(false);
    store.dispatch({ type: 'node.add', operator: 'box' });
    expect(tracker.check()).toBe(true);
    expect(tracker.dirty).toBe(true);
  });

  it('U-DIRTY-2 geri al ile kaydedilmiş duruma dönünce temiz (içerik karşılaştırması)', () => {
    const { store, tracker } = setup();
    store.dispatch({ type: 'node.add', operator: 'box' });
    tracker.markClean();
    const id = Object.keys(store.state.nodes)[0];
    store.dispatch({ type: 'node.rename', id, name: 'Başka' });
    expect(tracker.check()).toBe(true);
    store.undo();
    expect(tracker.check()).toBe(false);
    store.redo();
    expect(tracker.check()).toBe(true);
  });

  it('U-DIRTY-3 markClean (kaydet/aç/yeni) temeli değiştirir; otomatik kayıt temeli değiştirmez', () => {
    const { store, tracker } = setup();
    store.dispatch({ type: 'node.add', operator: 'box' });
    expect(tracker.check()).toBe(true);
    tracker.markClean();
    expect(tracker.dirty).toBe(false);
    // "Yeni": boş durum yüklenir, temel o olur (created farklı olsa da temiz)
    store.load(store.emptyState());
    expect(tracker.check()).toBe(true); // boş proje kaydedilmiş içerikten farklı
    tracker.markClean();
    expect(tracker.dirty).toBe(false);
    store.load(store.emptyState()); // created farklı yeni boş durum
    expect(tracker.check()).toBe(false);
  });

  it('U-DIRTY-4 hesap gecikmeli (kare başı değil): her değişiklik zamanlayıcıyı yeniler, tek hesap', () => {
    const { store, tracker, onChange, jobs, flush } = setup();
    store.dispatch({ type: 'node.add', operator: 'box' });
    store.dispatch({ type: 'node.add', operator: 'lfo' });
    expect(jobs.filter(Boolean)).toHaveLength(1); // ilki iptal edildi
    expect(jobs.at(-1).ms).toBe(config.autosave.delayMs);
    expect(tracker.dirty).toBe(false); // gecikme dolmadı
    flush();
    expect(tracker.dirty).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('U-DIRTY-5 check bekleyen zamanlayıcıyı iptal eder; onChange yalnız bayrak değişince; başlangıç temeli', () => {
    const { store, tracker, onChange, jobs } = setup();
    store.dispatch({ type: 'node.add', operator: 'box' });
    tracker.check();
    expect(jobs.filter(Boolean)).toHaveLength(0);
    tracker.check();
    expect(onChange).toHaveBeenCalledTimes(1);
    tracker.dispose();
    store.dispatch({ type: 'node.add', operator: 'lfo' });
    expect(jobs.filter(Boolean)).toHaveLength(0); // abonelik bırakıldı

    // otomatik kayıttan geri yüklenen kaydedilmemiş çalışma: temel boş durum → kirli
    const s2 = setup({ baselineEmpty: true });
    s2.store.dispatch({ type: 'node.add', operator: 'box' });
    expect(s2.tracker.check()).toBe(true);
    s2.store.undo();
    expect(s2.tracker.check()).toBe(false);
  });

  it('contentFingerprint meta.created farkını yok sayar, adı saymaz değil sayar', () => {
    const fp = contentFingerprint((s) => JSON.stringify(s.meta));
    const a = { meta: { name: 'A', created: '1' } };
    expect(fp(a)).toBe(fp({ meta: { name: 'A', created: '2' } }));
    expect(fp(a)).not.toBe(fp({ meta: { name: 'B', created: '1' } }));
  });
});
