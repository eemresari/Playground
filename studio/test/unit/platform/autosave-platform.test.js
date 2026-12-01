// autosave-platform.test.js: otomatik kayıt çekirdeği (core/project/autosave) + gerçek adaptör entegrasyonu (K16, K23'ün birim
// karşılığı). Tarayıcı adaptörü sahte localStorage ile, Electron adaptörü sahte studioHost ile. Sahte zamanlayıcı enjekte edilir.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { createAutosave } from '../../../src/core/project/autosave.js';
import { serialize } from '../../../src/core/project/file.js';
import { createBrowserPlatform } from '../../../src/platform/browser.js';
import { createElectronPlatform, FLUSH_COMMAND } from '../../../src/platform/electron.js';
import { registry, config, rng, fixedNow } from '../core/fixtures.js';

afterEach(() => vi.restoreAllMocks());

const KEY = config.autosave.storageKey;
const quiet = () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() });

function fakeStorage() {
  const m = new Map();
  const s = {
    m,
    failWrites: false,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      if (s.failWrites) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
  };
  return s;
}

/** El ile ilerletilen zamanlayıcı (vi.useFakeTimers'a gerek kalmadan). */
function fakeTimers() {
  let now = 0;
  let seq = 0;
  const q = new Map();
  return {
    setTimeout(fn, ms) {
      q.set(++seq, { at: now + ms, fn });
      return seq;
    },
    clearTimeout(id) {
      q.delete(id);
    },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...q]) if (t.at <= now) { q.delete(id); t.fn(); }
    },
    get size() {
      return q.size;
    },
  };
}

function boot({ storage = fakeStorage(), seed = 1 } = {}) {
  const out = quiet();
  const platform = createBrowserPlatform({ storage, console: out, target: null, document: null });
  const store = createStore({ registry, config, random: rng(seed), now: fixedNow });
  const timers = fakeTimers();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const auto = createAutosave({ store, platform, config, timers });
  return { storage, out, platform, store, timers, auto, warn };
}

describe('U-AUTO + tarayıcı adaptörü (K16, K23 birim karşılığı)', () => {
  it('K16 değişiklik → delayMs sonra localStorage\'a kanonik metin; yeniden başlatınca aynı durum (kaydet→aç)', async () => {
    const a = boot();
    const id = a.store.dispatch({ type: 'node.add', operator: 'box' }).id;
    a.store.dispatch({ type: 'node.setParam', id, key: 'x', value: 1.25 });
    a.store.dispatch({ type: 'project.rename', name: 'Ğüşiöç gösteri' });
    a.timers.advance(config.autosave.delayMs - 1);
    expect(a.storage.m.has(KEY)).toBe(false);
    a.timers.advance(1);
    await a.auto.idle;
    expect(a.storage.m.get(KEY)).toBe(serialize(a.store.state, { registry, config }));
    a.auto.dispose();

    // "yeniden yükleme": yeni store + yeni otomatik kayıt, aynı depolama
    const b = boot({ storage: a.storage, seed: 99 });
    const r = await b.auto.restore();
    expect(r.restored).toBe(true);
    expect(b.store.state).toStrictEqual(a.store.state);
    expect(b.store.canUndo).toBe(false);
    b.timers.advance(config.autosave.delayMs * 5);
    await b.auto.idle;
    expect(b.storage.m.get(KEY)).toBe(serialize(a.store.state, { registry, config })); // geri yükleme yazma tetiklemedi
    expect(b.timers.size).toBe(0);
  });

  it('K16 kayıt yokken restore → { restored: false }, boş proje, yazma yok', async () => {
    const a = boot();
    expect(await a.auto.restore()).toEqual({ restored: false });
    expect(a.store.state.order).toEqual([]);
    a.timers.advance(10_000);
    await a.auto.idle;
    expect(a.storage.m.size).toBe(0);
  });

  it('K16/K23 bozuk kayıt: keepCorrupt ayrı anahtara taşır, boş proje, uyarı bir kez, konsol hatası yok; sonraki değişiklik yeni kaydı yazar', async () => {
    const storage = fakeStorage();
    storage.setItem(KEY, '{ "format": bozuk');
    const a = boot({ storage });
    const r = await a.auto.restore();
    expect(r).toMatchObject({ restored: false, corrupt: true });
    expect(storage.m.get(`${KEY}.bozuk`)).toBe('{ "format": bozuk');
    expect(a.store.state.order).toEqual([]);
    expect(a.out.error).not.toHaveBeenCalled();
    // bozuk metin açılışta yazma tetiklemedi
    a.timers.advance(config.autosave.delayMs * 3);
    await a.auto.idle;
    expect(storage.m.get(KEY)).toBe('{ "format": bozuk'); // asıl yuva dokunulmadı (yalnızca kopyası saklandı)
    a.store.dispatch({ type: 'node.add', operator: 'box' });
    a.timers.advance(config.autosave.delayMs);
    await a.auto.idle;
    expect(storage.m.get(KEY)).toBe(serialize(a.store.state, { registry, config }));
    expect(storage.m.get(`${KEY}.bozuk`)).toBe('{ "format": bozuk'); // bozuk kopya korunur
  });

  it('K16 şema olarak geçersiz ama geçerli JSON olan kayıt da bozuk sayılır (format yanlış)', async () => {
    const storage = fakeStorage();
    const text = JSON.stringify({ format: 'baska', version: 1 });
    storage.setItem(KEY, text);
    const a = boot({ storage });
    const r = await a.auto.restore();
    expect(r.corrupt).toBe(true);
    expect(r.error.message).toMatch(/\S/);
    expect(storage.m.get(`${KEY}.bozuk`)).toBe(text);
  });

  it('K16 flush (sayfa gizlenirken) bekleyen yazımı eşzamanlı yapar; zamanlayıcı bir daha yazmaz', async () => {
    const a = boot();
    a.store.dispatch({ type: 'node.add', operator: 'box' });
    expect(a.auto.pending).toBe(true);
    expect(a.storage.m.has(KEY)).toBe(false);
    expect(a.auto.flush()).toBe(true);
    expect(a.storage.m.get(KEY)).toBe(serialize(a.store.state, { registry, config })); // await yok: eşzamanlı
    expect(a.auto.pending).toBe(false);
    expect(a.auto.flush()).toBe(false); // bekleyen yok
    const before = a.storage.m.get(KEY);
    a.timers.advance(10_000);
    await a.auto.idle;
    expect(a.storage.m.get(KEY)).toBe(before);
  });

  it('K16 onBeforeClose(auto.flush) bağlantısı: pagehide bekleyen değişikliği kaydeder', () => {
    const target = { l: [], addEventListener(t, f) { if (t === 'pagehide') this.l.push(f); }, removeEventListener() {} };
    const storage = fakeStorage();
    const platform = createBrowserPlatform({ storage, console: quiet(), target, document: null });
    const store = createStore({ registry, config, random: rng(4), now: fixedNow });
    const auto = createAutosave({ store, platform, config, timers: fakeTimers() });
    platform.onBeforeClose(() => auto.flush());
    store.dispatch({ type: 'node.add', operator: 'box' });
    target.l.forEach((f) => f());
    expect(storage.m.get(KEY)).toBe(serialize(store.state, { registry, config }));
  });

  it('K16 yazma hatası (depolama dolu): konsola uyarı, kullanıcıya tek bildirim; sonraki değişiklikte yeniden denenir ve başarırsa durum düzelir', async () => {
    const a = boot();
    const notes = [];
    const platform = { ...a.platform, notify: (l, m) => notes.push([l, m]) };
    a.auto.dispose();
    const auto = createAutosave({ store: a.store, platform, config, timers: a.timers });
    a.storage.failWrites = true;
    a.store.dispatch({ type: 'node.add', operator: 'box' });
    a.timers.advance(config.autosave.delayMs);
    await auto.idle;
    a.store.dispatch({ type: 'node.add', operator: 'box' });
    a.timers.advance(config.autosave.delayMs);
    await auto.idle;
    expect(notes.filter(([l]) => l === 'warn')).toHaveLength(1); // art arda başarısızlıkta tek bildirim
    expect(a.storage.m.has(KEY)).toBe(false);
    a.storage.failWrites = false;
    a.store.dispatch({ type: 'node.add', operator: 'box' });
    a.timers.advance(config.autosave.delayMs);
    await auto.idle;
    expect(a.storage.m.get(KEY)).toBe(serialize(a.store.state, { registry, config }));
  });

  it('K16 içerik değişmediyse (aynı değerli komut) yeniden yazılmaz', async () => {
    const a = boot();
    const id = a.store.dispatch({ type: 'node.add', operator: 'box' }).id;
    a.timers.advance(config.autosave.delayMs);
    await a.auto.idle;
    const setItem = vi.spyOn(a.storage, 'setItem');
    a.store.dispatch({ type: 'node.setParam', id, key: 'x', value: 0 }); // zaten 0: komut reddedilir ya da değişmez
    a.timers.advance(config.autosave.delayMs);
    await a.auto.idle;
    expect(setItem).not.toHaveBeenCalled();
  });

  it('K16 dispose: abonelik ve bekleyen zamanlayıcı bırakılır, yazım yapılmaz', async () => {
    const a = boot();
    a.store.dispatch({ type: 'node.add', operator: 'box' });
    a.auto.dispose();
    expect(a.timers.size).toBe(0);
    a.store.dispatch({ type: 'node.add', operator: 'box' });
    a.timers.advance(10_000);
    await a.auto.idle;
    expect(a.storage.m.has(KEY)).toBe(false);
  });
});

describe('U-AUTO + Electron adaptörü (sahte studioHost)', () => {
  function fakeHost(initial = null) {
    const state = { text: initial, corrupt: [], flushes: [], writes: [], cmd: null };
    const host = {
      autosaveRead: async () => ({ ok: true, value: state.text }),
      autosaveWrite: async (t) => (state.writes.push(t), (state.text = t), { ok: true, value: null }),
      autosaveFlush: (t) => (state.flushes.push(t), (state.text = t), { ok: true, value: null }),
      autosaveKeepCorrupt: async (t) => (state.corrupt.push(t), (state.text = null), { ok: true, value: null }),
      projectOpen: async () => ({ ok: true, value: null }),
      projectSave: async () => ({ ok: true, value: null }),
      projectReset: async () => ({ ok: true, value: null }),
      notify: async () => ({ ok: true, value: null }),
      onCommand: (cb) => (state.cmd = cb),
    };
    return { host, state };
  }

  it('K16 yazım host.autosaveWrite\'a; geri yükleme host.autosaveRead\'den; kapanış komutu (flush) bekleyen değişikliği eşzamanlı yazar', async () => {
    const { host, state } = fakeHost();
    const platform = createElectronPlatform(host, { console: quiet(), target: null });
    const store = createStore({ registry, config, random: rng(5), now: fixedNow });
    const timers = fakeTimers();
    const auto = createAutosave({ store, platform, config, timers });
    platform.onBeforeClose(() => auto.flush());
    store.dispatch({ type: 'node.add', operator: 'box' });
    timers.advance(config.autosave.delayMs);
    await auto.idle;
    expect(state.writes).toHaveLength(1);
    store.dispatch({ type: 'node.add', operator: 'lfo' });
    state.cmd(FLUSH_COMMAND); // ana süreç pencereyi kapatmadan önce
    expect(state.flushes).toHaveLength(1);
    expect(state.text).toBe(serialize(store.state, { registry, config }));

    const store2 = createStore({ registry, config, random: rng(6), now: fixedNow });
    const auto2 = createAutosave({ store: store2, platform, config, timers: fakeTimers() });
    expect((await auto2.restore()).restored).toBe(true);
    expect(store2.state).toStrictEqual(store.state);
  });

  it('K16 bozuk metin → host.autosaveKeepCorrupt çağrılır, boş proje', async () => {
    const { host, state } = fakeHost('{ yarım');
    const platform = createElectronPlatform(host, { console: quiet(), target: null });
    const store = createStore({ registry, config, random: rng(7), now: fixedNow });
    const auto = createAutosave({ store, platform, config, timers: fakeTimers() });
    const r = await auto.restore();
    expect(r.corrupt).toBe(true);
    expect(state.corrupt).toEqual(['{ yarım']);
    expect(store.state.order).toEqual([]);
  });

  it('K16 okuma hatası (host yanıt vermedi) → boş proje, restored:false, atmaz', async () => {
    const { host } = fakeHost();
    host.autosaveRead = async () => ({ ok: false, error: 'disk' });
    const platform = createElectronPlatform(host, { console: quiet(), target: null });
    const store = createStore({ registry, config, random: rng(8), now: fixedNow });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const auto = createAutosave({ store, platform, config, timers: fakeTimers() });
    await expect(auto.restore()).resolves.toEqual({ restored: false });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
