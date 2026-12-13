// file-autosave.test.js: dosyaya otomatik yazma zamanlayıcısı (F15a T4, K2-K4, K6). Sahte store + sahte zamanlayıcı.
import { describe, it, expect, vi } from 'vitest';
import { createFileAutosave } from '../../../src/core/project/file-autosave.js';

function setup(over = {}) {
  let state = { v: 0 };
  const subs = new Set();
  const store = {
    get state() {
      return state;
    },
    subscribe: (fn) => (subs.add(fn), () => subs.delete(fn)),
  };
  const change = () => {
    state = { v: state.v + 1 };
    subs.forEach((f) => f());
  };
  const jobs = [];
  const timers = {
    setTimeout: (fn, ms) => (jobs.push({ fn, ms }), jobs.length),
    clearTimeout: (t) => {
      if (t) jobs[t - 1] = null;
    },
  };
  const fire = () => jobs.splice(0).forEach((j) => j?.fn());
  const calls = [];
  const gates = [];
  const write = vi.fn((text) => {
    calls.push(text);
    if (over.gated) return new Promise((res) => gates.push(res));
    return Promise.resolve(over.result ?? { ok: true });
  });
  const flags = { enabled: true, paused: false, needed: true };
  const onWritten = vi.fn();
  const onLost = vi.fn();
  const onError = vi.fn();
  const fa = createFileAutosave({
    store,
    serialize: (s) => `v${s.v}`,
    write,
    delayMs: 2000,
    enabled: () => flags.enabled,
    paused: () => flags.paused,
    needed: () => flags.needed,
    onWritten,
    onLost,
    onError,
    timers,
  });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  return { fa, change, fire, jobs, write, calls, gates, flags, onWritten, onLost, onError, tick, store };
}

describe('U-FA createFileAutosave', () => {
  it('U-FA-1 debounce: art arda 5 değişim tek yazım, son durum; onWritten yazılan durumla', async () => {
    const t = setup();
    for (let i = 0; i < 5; i++) t.change();
    expect(t.jobs.filter(Boolean)).toHaveLength(1);
    expect(t.jobs.filter(Boolean)[0].ms).toBe(2000);
    t.fire();
    await t.fa.flush();
    expect(t.calls).toEqual(['v5']);
    expect(t.onWritten).toHaveBeenCalledWith({ v: 5 });
    expect(t.fa.pending).toBe(false);
  });

  it('U-FA-2 paused: yazmaz ama bekler; kick() bekleyeni hemen yazar', async () => {
    const t = setup();
    t.flags.paused = true;
    t.change();
    t.fire();
    await t.tick();
    expect(t.write).not.toHaveBeenCalled();
    expect(t.fa.pending).toBe(true);
    t.flags.paused = false;
    t.fa.kick();
    await t.tick();
    expect(t.calls).toEqual(['v1']);
    expect(t.fa.pending).toBe(false);
  });

  it('U-FA-3 kick() paused iken yazmaz (bekleyen korunur)', async () => {
    const t = setup();
    t.flags.paused = true;
    t.change();
    t.fa.kick();
    await t.tick();
    expect(t.write).not.toHaveBeenCalled();
    expect(t.fa.pending).toBe(true);
  });

  it('U-FA-4 enabled false: yazmaz, bekler; açılınca kick() yazar', async () => {
    const t = setup();
    t.flags.enabled = false;
    t.change();
    t.fire();
    await t.fa.flush();
    expect(t.write).not.toHaveBeenCalled();
    expect(t.fa.pending).toBe(true);
    t.flags.enabled = true;
    t.fa.kick();
    await t.tick();
    expect(t.calls).toEqual(['v1']);
  });

  it('U-FA-5 sıralama: yazım sürerken gelen değişiklik bitince yazılır, eşzamanlı iki yazım yok', async () => {
    const t = setup({ gated: true });
    t.change();
    t.fire();
    expect(t.calls).toEqual(['v1']);
    expect(t.fa.busy).toBe(true);
    t.change();
    t.fire(); // zamanlayıcı doldu ama yazım uçuşta
    expect(t.calls).toEqual(['v1']);
    t.fa.kick();
    expect(t.calls).toEqual(['v1']);
    t.gates[0]({ ok: true });
    await t.tick();
    expect(t.calls).toEqual(['v1', 'v2']);
    expect(t.onWritten.mock.calls.map((c) => c[0].v)).toEqual([1]); // ikincisi henüz bitmedi
    t.gates[1]({ ok: true });
    await t.tick();
    expect(t.onWritten.mock.calls.map((c) => c[0].v)).toEqual([1, 2]);
  });

  it('U-FA-6 flush(): uçuştakini bekler, bekleyeni yazar, hepsi bitince döner', async () => {
    const t = setup({ gated: true });
    t.change();
    t.fire();
    t.change();
    const p = t.fa.flush();
    await t.tick();
    expect(t.calls).toEqual(['v1']);
    t.gates[0]({ ok: true });
    await t.tick();
    expect(t.calls).toEqual(['v1', 'v2']);
    t.gates[1]({ ok: true });
    await p;
    expect(t.fa.pending).toBe(false);
    expect(t.fa.busy).toBe(false);
  });

  it('U-FA-7 lost: onLost bir kez, bekleyen bırakılır, onWritten yok', async () => {
    const t = setup({ result: { lost: true } });
    t.change();
    t.fire();
    await t.tick();
    expect(t.onLost).toHaveBeenCalledTimes(1);
    expect(t.onWritten).not.toHaveBeenCalled();
    expect(t.fa.pending).toBe(false);
    t.fa.kick();
    await t.tick();
    expect(t.write).toHaveBeenCalledTimes(1);
  });

  it('U-FA-8 skipped: sessiz, onWritten/onLost yok; hata: warn, yeniden denemez, sonraki değişiklikte yazar', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = setup({ result: { skipped: true } });
    t.change();
    t.fire();
    await t.tick();
    expect(t.onWritten).not.toHaveBeenCalled();
    expect(t.onLost).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    t.write.mockImplementationOnce(() => Promise.reject(new Error('disk')));
    t.change();
    t.fire();
    await t.tick();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(t.fa.pending).toBe(false);
    t.fire();
    await t.fa.flush();
    expect(t.write).toHaveBeenCalledTimes(2); // otomatik yeniden deneme yok
    t.change();
    t.fire();
    await t.tick();
    expect(t.write).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it('U-FA-9 needed false (temiz): yazılmaz; dispose sonrası değişiklik yazmaz', async () => {
    const t = setup();
    t.flags.needed = false;
    t.change();
    t.fire();
    await t.tick();
    expect(t.write).not.toHaveBeenCalled();
    expect(t.fa.pending).toBe(false);
    t.flags.needed = true;
    t.fa.dispose();
    t.change();
    expect(t.jobs.filter(Boolean)).toHaveLength(0);
  });
  it('U-FA-10 touch: store değişmeden (açılış, yuva ≠ dosya) delayMs sonra şimdiki durumu yazar', async () => {
    const t = setup();
    t.fa.touch();
    expect(t.fa.pending).toBe(true);
    expect(t.jobs.filter(Boolean)[0].ms).toBe(2000);
    t.fire();
    await t.fa.flush();
    expect(t.calls).toEqual(['v0']);
    expect(t.onWritten).toHaveBeenCalledWith(t.store.state);
  });

  it('U-FA-11 cancel: bekleyen/zamanlayıcı bırakılır; uçuştaki yazımın onWritten/onLost sonucu yok sayılır; sonra yeni değişiklik yazar', async () => {
    const t = setup({ gated: true });
    t.change();
    t.fire();
    await t.tick();
    expect(t.calls).toEqual(['v1']); // uçuşta
    t.change(); // bekleyen + zamanlayıcı
    t.fa.cancel();
    expect(t.fa.pending).toBe(false);
    expect(t.jobs.filter(Boolean)).toHaveLength(0);
    t.gates[0]({ ok: true }); // eski projenin yazımı biter
    await t.tick();
    expect(t.onWritten).not.toHaveBeenCalled();
    t.change(); // yeni proje
    t.fire();
    await t.tick();
    expect(t.calls).toEqual(['v1', 'v3']);
    t.gates[1]({ ok: true });
    await t.fa.flush();
    expect(t.onWritten).toHaveBeenCalledWith({ v: 3 });
  });

  it('U-FA-12 onError: ardışık hata/ret tek kez bildirilir', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = setup({ result: { ok: false } });
    t.change();
    t.fire();
    await t.fa.flush();
    t.change();
    t.fire();
    await t.fa.flush();
    expect(t.onError).toHaveBeenCalledTimes(1);
    expect(t.write).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
