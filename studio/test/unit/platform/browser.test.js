// browser.test.js: tarayıcı adaptörü (ADR-0016 §3), sahte localStorage/document/URL ile; platform seçimi.
// Tüm ortam nesneleri parametreyle verilir: Node'da gerçek DOM yok. Gerçek <input type=file> ve indirme e2e'dedir.
import { describe, it, expect, vi } from 'vitest';
import { selectPlatform } from '../../../src/platform/index.js';
import { config } from '../../../src/config.js';

function fakeStorage({ failWrites = false } = {}) {
  const m = new Map();
  const s = {
    m,
    failWrites,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      if (s.failWrites) throw new Error('QuotaExceededError');
      m.set(k, String(v));
    },
  };
  return s;
}

/** Olay dinleyicili sahte hedef (window/document). */
function fakeTarget(extra = {}) {
  const l = new Map();
  return {
    l,
    addEventListener: (t, fn) => l.set(t, [...(l.get(t) ?? []), fn]),
    removeEventListener: (t, fn) => l.set(t, (l.get(t) ?? []).filter((f) => f !== fn)),
    // gerçek EventTarget gibi: atan dinleyici diğerlerini durdurmaz
    emit: (t) => (l.get(t) ?? []).forEach((f) => { try { f(); } catch { /* DOM raporlar, dağıtım sürer */ } }),
    count: (t) => (l.get(t) ?? []).length,
    ...extra,
  };
}

describe('platform seçimi (ADR-0016 §3)', () => {
  const hostOf = (extra = {}) => ({
    autosaveRead: async () => ({ ok: true, value: null }),
    autosaveWrite: async () => ({ ok: true, value: null }),
    autosaveFlush: () => ({ ok: true, value: null }),
    autosaveKeepCorrupt: async () => ({ ok: true, value: null }),
    projectOpen: async () => ({ ok: true, value: null }),
    projectSave: async () => ({ ok: true, value: null }),
    projectReset: async () => ({ ok: true, value: null }),
    notify: async () => ({ ok: true, value: null }),
    onCommand: () => {},
    ...extra,
  });
  // selectPlatform tarayıcı dalında globalThis.localStorage'a dokunur (Node'da deneysel uyarı verir): saplanır.
  const withStubs = (fn) => {
    vi.stubGlobal('localStorage', fakeStorage());
    try {
      return fn();
    } finally {
      vi.unstubAllGlobals();
    }
  };



  it('arayüz: iki adaptör de aynı yüzü sunar (kind, assets{import,has,url,release,releaseAll}, autosave{read,write,flush,keepCorrupt}, project{open,save,reset,opened}, notify, onBeforeClose, settings{get,set}, confirmUnsaved, setDirty)', () => {
    const e = selectPlatform({ studioHost: hostOf() });
    const b = withStubs(() => selectPlatform({}));
    for (const p of [e, b]) {
      expect(Object.keys(p).sort()).toEqual(['assets', 'autosave', 'confirmUnsaved', 'displays', 'kind', 'lyrics', 'notify', 'onBeforeClose', 'project', 'setDirty', 'settings'].sort());
      // F18 (ADR-0041): lyrics iki adaptörde de aynı cephe
      expect(Object.keys(p.lyrics).sort()).toEqual(['cacheClear', 'cacheInfo', 'get', 'nowPlaying']);
      // F8b2 T25b: displays yalnız Electron'da nesne, tarayıcıda null
      if (p.kind === 'electron') expect(Object.keys(p.displays).sort()).toEqual(['list', 'onChange', 'select']);
      else expect(p.displays).toBeNull();
      // F6b (ADR-0020 §2): varlık yüzü
      expect(Object.keys(p.assets).sort()).toEqual(['has', 'import', 'release', 'releaseAll', 'url']);
      for (const f of Object.values(p.assets)) expect(typeof f).toBe('function');
      expect(Object.keys(p.settings).sort()).toEqual(['get', 'set']);
      for (const f of [p.confirmUnsaved, p.setDirty, p.settings.get, p.settings.set]) expect(typeof f).toBe('function');
      expect(Object.keys(p.autosave).sort()).toEqual(['flush', 'keepCorrupt', 'read', 'write']);
      // F15a (ADR-0036): link/autoWrite yalnız Electron'da (tarayıcıda yok → dosyaya otomatik yazma kurulmaz)
      // F16 (ADR-0039): nextName/create/rename iki adaptörde de var (tarayıcıda no-op)
      const common = ['create', 'nextName', 'open', 'openRecent', 'opened', 'recent', 'rename', 'reset', 'save'];
      expect(Object.keys(p.project).sort()).toEqual(p.kind === 'electron' ? [...common, 'autoWrite', 'link'].sort() : common);
      for (const f of [p.notify, p.onBeforeClose, ...Object.values(p.autosave), ...Object.values(p.project)]) expect(typeof f).toBe('function');
    }
  });
});

