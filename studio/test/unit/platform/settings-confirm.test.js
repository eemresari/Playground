// settings-confirm.test.js: platform.settings, platform.confirmUnsaved, platform.setDirty (F6 T5; K10 ayar kalıcılığı,
// K14 onay). Sahte depolama/confirm/studioHost; gerçek diyalog ve localStorage e2e'de.
import { describe, it, expect, vi } from 'vitest';
import { createSettings } from '../../../src/platform/settings.js';
import { createBrowserPlatform } from '../../../src/platform/browser.js';
import { createElectronPlatform } from '../../../src/platform/electron.js';

function fakeStorage() {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}
const quiet = () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() });

describe('platform.settings', () => {
  it('get/set JSON gidiş dönüş; yok → null; null/undefined siler', () => {
    const st = fakeStorage();
    const s = createSettings({ storage: st, console: quiet() });
    expect(s.get('a')).toBeNull();
    expect(s.set('a', { left: 280, ok: true, list: [1, 'ğ'] })).toBe(true);
    expect(s.get('a')).toEqual({ left: 280, ok: true, list: [1, 'ğ'] });
    expect(s.set('n', 0)).toBe(true);
    expect(s.get('n')).toBe(0);
    s.set('a', null);
    expect(st.m.has('a')).toBe(false);
    s.set('n', undefined);
    expect(s.get('n')).toBeNull();
  });

  it('bozuk değer → null + anahtar başına tek uyarı; set onarır', () => {
    const st = fakeStorage();
    const out = quiet();
    const s = createSettings({ storage: st, console: out });
    st.m.set('d', '{bozuk');
    expect(s.get('d')).toBeNull();
    expect(s.get('d')).toBeNull();
    expect(out.warn).toHaveBeenCalledTimes(1);
    st.m.set('e', '[1');
    s.get('e');
    expect(out.warn).toHaveBeenCalledTimes(2);
    s.set('d', 1);
    expect(s.get('d')).toBe(1);
  });

  it('yazma hatası (dolu depolama, JSON olmayan değer) false + tek uyarı; okuma hatası null', () => {
    const out = quiet();
    const st = { getItem: () => { throw new Error('izin yok'); }, setItem: () => { throw new Error('dolu'); }, removeItem() {} };
    const s = createSettings({ storage: st, console: out });
    expect(s.set('x', 1)).toBe(false);
    expect(s.set('x', 2)).toBe(false);
    expect(out.warn).toHaveBeenCalledTimes(1);
    expect(s.get('x')).toBeNull();
    const s2 = createSettings({ storage: fakeStorage(), console: out });
    expect(s2.set('f', () => 1)).toBe(false); // JSON'a çevrilemez
    expect(s2.set('b', 1n)).toBe(false);
  });

  it('depolama yoksa (null) çökmez', () => {
    const s = createSettings({ storage: null, console: quiet() });
    expect(s.get('a')).toBeNull();
    expect(s.set('a', 1)).toBe(true);
  });

  it('iki platform adaptörü de settings sunar ve depolamayı paylaşır', () => {
    const st = fakeStorage();
    const b = createBrowserPlatform({ storage: st, document: null, target: null, console: quiet() });
    const host = { onCommand() {}, notify: async () => ({ ok: true }) };
    const e = createElectronPlatform(host, { target: null, storage: st, console: quiet() });
    b.settings.set('layout', { v: 1 });
    expect(e.settings.get('layout')).toEqual({ v: 1 });
  });
});

describe('platform.confirmUnsaved', () => {
  const base = { storage: fakeStorage(), document: null, target: null, console: quiet() };

  it('tarayıcı: Tamam → discard, İptal → cancel; mesaj proje adını içerir, boş ad → varsayılan', async () => {
    const yes = vi.fn(() => true);
    const p = createBrowserPlatform({ ...base, confirm: yes });
    expect(await p.confirmUnsaved({ name: 'Gösteri' })).toBe('discard');
    expect(yes.mock.calls[0][0]).toContain('Gösteri');
    expect(await createBrowserPlatform({ ...base, confirm: () => false }).confirmUnsaved({ name: 'x' })).toBe('cancel');
    await p.confirmUnsaved({ name: '  ' });
    expect(yes.mock.calls[1][0]).toContain('Adsız');
  });

  it('tarayıcı: confirm yoksa güvenli yol cancel', async () => {
    const p = createBrowserPlatform({ ...base, confirm: undefined });
    expect(await p.confirmUnsaved({ name: 'a' })).toBe('cancel');
  });

  it('Electron: host.confirmUnsaved yanıtı save/discard/cancel; geçersiz ya da hata → cancel', async () => {
    const mk = (fn) => createElectronPlatform({ onCommand() {}, confirmUnsaved: fn, notify: async () => ({}) }, { target: null, storage: fakeStorage(), console: quiet() });
    const fn = vi.fn(async () => ({ ok: true, value: 'save' }));
    expect(await mk(fn).confirmUnsaved({ name: 'A' })).toBe('save');
    expect(fn).toHaveBeenCalledWith('A');
    expect(await mk(async () => ({ ok: true, value: 'discard' })).confirmUnsaved({ name: 'A' })).toBe('discard');
    expect(await mk(async () => ({ ok: true, value: 'x' })).confirmUnsaved({ name: 'A' })).toBe('cancel');
    expect(await mk(async () => ({ ok: false, error: 'izin yok' })).confirmUnsaved({ name: 'A' })).toBe('cancel');
    expect(await mk(async () => { throw new Error('kopuk'); }).confirmUnsaved({ name: 'A' })).toBe('cancel');
  });

  it('setDirty: Electron host.setDocumentEdited(bool); host yoksa/hatalıysa sessiz; tarayıcıda işlemsiz', async () => {
    const setDocumentEdited = vi.fn(async () => ({ ok: true }));
    const p = createElectronPlatform({ onCommand() {}, setDocumentEdited, notify: async () => ({}) }, { target: null, storage: fakeStorage(), console: quiet() });
    p.setDirty(1);
    expect(setDocumentEdited).toHaveBeenCalledWith(true);
    const q = createElectronPlatform({ onCommand() {}, setDocumentEdited: async () => { throw new Error('x'); }, notify: async () => ({}) }, { target: null, storage: fakeStorage(), console: quiet() });
    expect(() => q.setDirty(true)).not.toThrow();
    const r = createElectronPlatform({ onCommand() {}, notify: async () => ({}) }, { target: null, storage: fakeStorage(), console: quiet() });
    expect(() => r.setDirty(false)).not.toThrow();
    expect(() => createBrowserPlatform(base).setDirty(true)).not.toThrow();
  });
});
