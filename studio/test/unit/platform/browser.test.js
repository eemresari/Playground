// browser.test.js: tarayıcı adaptörü (ADR-0016 §3), sahte localStorage/document/URL ile; platform seçimi.
// Tüm ortam nesneleri parametreyle verilir: Node'da gerçek DOM yok. Gerçek <input type=file> ve indirme e2e'dedir.
import { describe, it, expect, vi } from 'vitest';
import { createBrowserPlatform, downloadName, nameFromFile } from '../../../src/platform/browser.js';
import { createElectronPlatform, FLUSH_COMMAND, unwrap } from '../../../src/platform/electron.js';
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
const quietConsole = () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() });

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

describe('nameFromFile / downloadName', () => {
  it('nameFromFile: .studyo uzantısı (büyük/küçük harf fark etmez) atılır; başka uzantı kalır', () => {
    expect(nameFromFile('Gösteri.studyo', 'studyo')).toBe('Gösteri');
    expect(nameFromFile('Gösteri.STUDYO', 'studyo')).toBe('Gösteri');
    expect(nameFromFile('a.json', 'studyo')).toBe('a.json');
    expect(nameFromFile('.studyo', 'studyo')).toBe('');
  });

  it('downloadName: yasak karakterler boşluk, baş/son nokta-boşluk atılır, boşsa varsayılan, uzunluk sınırı, Türkçe karakter korunur', () => {
    const o = config.project;
    expect(downloadName('Gösteri ığüşöç', o)).toBe('Gösteri ığüşöç.studyo');
    expect(downloadName('a/b\\c:d*e?f"g<h>i|j', o)).toBe('a b c d e f g h i j.studyo');
    expect(downloadName('  ..gizli..  ', o)).toBe('gizli.studyo');
    expect(downloadName('\u0000\u001f', o)).toBe('Adsız.studyo');
    expect(downloadName(undefined, o)).toBe('Adsız.studyo');
    expect(downloadName(null, o)).toBe('Adsız.studyo');
    const long = downloadName('x'.repeat(500), o);
    expect(long).toBe(`${'x'.repeat(o.nameMaxLength)}.studyo`);
    // emoji (surrogate çifti) ortadan kesilmez
    const emoji = downloadName('🎛'.repeat(200), o);
    expect([...emoji.replace('.studyo', '')]).toHaveLength(o.nameMaxLength);
    expect(emoji).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });
});

describe('browser: otomatik kayıt (localStorage)', () => {
  it('okuma: yoksa null; yazınca aynı metin; anahtar config\'ten', async () => {
    const storage = fakeStorage();
    const p = createBrowserPlatform({ storage, console: quietConsole(), target: null, document: null });
    expect(p.kind).toBe('browser');
    expect(await p.autosave.read()).toBeNull();
    await p.autosave.write('{"a":1}');
    expect(storage.m.get(config.autosave.storageKey)).toBe('{"a":1}');
    expect(await p.autosave.read()).toBe('{"a":1}');
  });

  it('yazma hatası (depolama dolu) Türkçe mesajla reddedilir', async () => {
    const storage = fakeStorage({ failWrites: true });
    const p = createBrowserPlatform({ storage, console: quietConsole(), target: null, document: null });
    await expect(p.autosave.write('x')).rejects.toThrow(/Otomatik kayıt yazılamadı.*dolu/);
  });

  it('flush eşzamanlı yazar; hata fırlatmaz, console.error\'a yazar', () => {
    const out = quietConsole();
    const storage = fakeStorage();
    const p = createBrowserPlatform({ storage, console: out, target: null, document: null });
    expect(p.autosave.flush('z')).toBeUndefined();
    expect(storage.m.get(config.autosave.storageKey)).toBe('z');
    storage.failWrites = true;
    expect(() => p.autosave.flush('q')).not.toThrow();
    expect(out.error).toHaveBeenCalledTimes(1);
  });

  it('keepCorrupt: ayrı ".bozuk" anahtarına yazar (yalnız sonuncusu), asıl kayda dokunmaz, uyarı verir; hata yutulur', async () => {
    const out = quietConsole();
    const storage = fakeStorage();
    const p = createBrowserPlatform({ storage, console: out, target: null, document: null });
    await p.autosave.write('asıl');
    await p.autosave.keepCorrupt('bozuk-1');
    await p.autosave.keepCorrupt('bozuk-2');
    expect(storage.m.get(`${config.autosave.storageKey}.bozuk`)).toBe('bozuk-2');
    expect(storage.m.get(config.autosave.storageKey)).toBe('asıl');
    expect(out.warn).toHaveBeenCalledTimes(2);
    storage.failWrites = true;
    await expect(p.autosave.keepCorrupt('x')).resolves.toBeUndefined();
    expect(out.warn).toHaveBeenCalledTimes(3);
  });

  it('özel config.autosave.storageKey kullanılır', async () => {
    const storage = fakeStorage();
    const cfg = { ...config, autosave: { ...config.autosave, storageKey: 'baska.anahtar' } };
    const p = createBrowserPlatform({ storage, cfg, console: quietConsole(), target: null, document: null });
    await p.autosave.write('v');
    expect([...storage.m.keys()]).toEqual(['baska.anahtar']);
  });
});

describe('browser: proje aç / kaydet', () => {
  /** Sahte document: createElement('input'|'a') → kayıtlı sahte öğeler. */
  function fakeDoc({ file = null, onClick } = {}) {
    const made = [];
    const doc = fakeTarget({
      visibilityState: 'visible',
      createElement(tag) {
        const el = fakeTarget({ tag, click: vi.fn(), files: file ? [file] : [] });
        el.click.mockImplementation(() => onClick?.(el));
        made.push(el);
        return el;
      },
    });
    return { doc, made };
  }

  it('open: .studyo kabul eder; seçilen dosya → { name (uzantısız), text }', async () => {
    const file = { name: 'Gösteri.studyo', size: 10, text: async () => '{"x":1}' };
    const { doc, made } = fakeDoc({ file, onClick: (el) => el.emit('change') });
    const p = createBrowserPlatform({ storage: fakeStorage(), document: doc, console: quietConsole(), target: null });
    await expect(p.project.open()).resolves.toEqual({ name: 'Gösteri', text: '{"x":1}' });
    expect(made[0].tag).toBe('input');
    expect(made[0].type).toBe('file');
    expect(made[0].accept).toBe(`.${config.project.extension}`);
    expect(made[0].click).toHaveBeenCalledTimes(1);
  });

  it('open: iptal (cancel olayı ya da dosya yok) → null', async () => {
    const a = fakeDoc({ onClick: (el) => el.emit('cancel') });
    const pa = createBrowserPlatform({ storage: fakeStorage(), document: a.doc, console: quietConsole(), target: null });
    await expect(pa.project.open()).resolves.toBeNull();
    const b = fakeDoc({ onClick: (el) => el.emit('change') }); // files boş
    const pb = createBrowserPlatform({ storage: fakeStorage(), document: b.doc, console: quietConsole(), target: null });
    await expect(pb.project.open()).resolves.toBeNull();
  });

  it('open: maxBytes üstü dosya reddedilir (okunmaz); okuma hatası Türkçe mesajla reddedilir', async () => {
    const text = vi.fn(async () => 'x');
    const big = { name: 'b.studyo', size: config.project.maxBytes + 1, text };
    const a = fakeDoc({ file: big, onClick: (el) => el.emit('change') });
    const pa = createBrowserPlatform({ storage: fakeStorage(), document: a.doc, console: quietConsole(), target: null });
    await expect(pa.project.open()).rejects.toThrow(/çok büyük/);
    expect(text).not.toHaveBeenCalled();
    const bad = { name: 'c.studyo', size: 5, text: async () => { throw new Error('io'); } };
    const b = fakeDoc({ file: bad, onClick: (el) => el.emit('change') });
    const pb = createBrowserPlatform({ storage: fakeStorage(), document: b.doc, console: quietConsole(), target: null });
    await expect(pb.project.open()).rejects.toThrow(/Dosya okunamadı: io/);
  });

  it('save: Blob indirmesi (UTF-8 metin, doğru ad), adres sonra iptal edilir; dönen ad uzantısız', async () => {
    const { doc, made } = fakeDoc();
    const revoked = [];
    const url = { createObjectURL: vi.fn(() => 'blob:sahte'), revokeObjectURL: (h) => revoked.push(h) };
    vi.useFakeTimers();
    try {
      const p = createBrowserPlatform({ storage: fakeStorage(), document: doc, url, console: quietConsole(), target: null });
      const res = await p.project.save('{"ğ":1}\n', { suggestedName: 'Yeni/Proje' });
      expect(res).toEqual({ name: 'Yeni Proje' });
      const a = made[0];
      expect(a.tag).toBe('a');
      expect(a.download).toBe('Yeni Proje.studyo');
      expect(a.href).toBe('blob:sahte');
      expect(a.click).toHaveBeenCalledTimes(1);
      const blob = url.createObjectURL.mock.calls[0][0];
      expect(await blob.text()).toBe('{"ğ":1}\n');
      expect(blob.type).toBe('application/json');
      expect(revoked).toEqual([]);
      vi.runAllTimers();
      expect(revoked).toEqual(['blob:sahte']);
      // adsız → varsayılan
      expect(await p.project.save('x')).toEqual({ name: config.project.defaultName });
    } finally {
      vi.useRealTimers();
    }
  });

  it('reset: tarayıcıda yapacak bir şey yok (söz verir)', async () => {
    const p = createBrowserPlatform({ storage: fakeStorage(), document: null, console: quietConsole(), target: null });
    await expect(p.project.reset()).resolves.toBeUndefined();
  });
});

describe('browser: notify ve onBeforeClose', () => {
  it('notify: error → console.error, warn → console.warn, diğer → console.info; "[studio]" öneki', () => {
    const out = quietConsole();
    const p = createBrowserPlatform({ storage: fakeStorage(), console: out, target: null, document: null });
    p.notify('error', 'e');
    p.notify('warn', 'w');
    p.notify('info', 'i');
    p.notify('baska', 'b');
    expect(out.error).toHaveBeenCalledWith('[studio] e');
    expect(out.warn).toHaveBeenCalledWith('[studio] w');
    expect(out.info.mock.calls.map((c) => c[0])).toEqual(['[studio] i', '[studio] b']);
  });

  it('onBeforeClose: pagehide her zaman, visibilitychange yalnız "hidden" iken çağırır; abonelik kaldırılır', () => {
    const target = fakeTarget();
    const doc = fakeTarget({ visibilityState: 'visible' });
    const p = createBrowserPlatform({ storage: fakeStorage(), document: doc, target, console: quietConsole() });
    const fn = vi.fn();
    const off = p.onBeforeClose(fn);
    target.emit('pagehide');
    expect(fn).toHaveBeenCalledTimes(1);
    doc.emit('visibilitychange'); // görünür: çağrılmaz
    expect(fn).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'hidden';
    doc.emit('visibilitychange');
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    expect(target.count('pagehide')).toBe(0);
    expect(doc.count('visibilitychange')).toBe(0);
    target.emit('pagehide');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('onBeforeClose: hedef/document yoksa (Node) hata vermez', () => {
    const p = createBrowserPlatform({ storage: fakeStorage(), document: null, target: null, console: quietConsole() });
    const off = p.onBeforeClose(() => {});
    expect(() => off()).not.toThrow();
  });
});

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

  it('window.studioHost (autosaveRead işlevli) varsa electron', () => {
    expect(selectPlatform({ studioHost: hostOf() }).kind).toBe('electron');
  });

  it('studioHost yok / null / autosaveRead işlev değil → tarayıcı', () => {
    withStubs(() => {
      expect(selectPlatform({}).kind).toBe('browser');
      expect(selectPlatform({ studioHost: null }).kind).toBe('browser');
      expect(selectPlatform({ studioHost: { autosaveRead: 'x' } }).kind).toBe('browser');
      expect(selectPlatform(undefined).kind).toBe('browser');
    });
  });

  it('arayüz: iki adaptör de aynı yüzü sunar (kind, assets{import,has,url,release,releaseAll}, autosave{read,write,flush,keepCorrupt}, project{open,save,reset,opened}, notify, onBeforeClose, settings{get,set}, confirmUnsaved, setDirty)', () => {
    const e = selectPlatform({ studioHost: hostOf() });
    const b = withStubs(() => selectPlatform({}));
    for (const p of [e, b]) {
      expect(Object.keys(p).sort()).toEqual(['assets', 'autosave', 'confirmUnsaved', 'displays', 'kind', 'notify', 'onBeforeClose', 'project', 'setDirty', 'settings'].sort());
      // F8b2 T25b: displays yalnız Electron'da nesne, tarayıcıda null
      if (p.kind === 'electron') expect(Object.keys(p.displays).sort()).toEqual(['list', 'onChange', 'select']);
      else expect(p.displays).toBeNull();
      // F6b (ADR-0020 §2): varlık yüzü
      expect(Object.keys(p.assets).sort()).toEqual(['has', 'import', 'release', 'releaseAll', 'url']);
      for (const f of Object.values(p.assets)) expect(typeof f).toBe('function');
      expect(Object.keys(p.settings).sort()).toEqual(['get', 'set']);
      for (const f of [p.confirmUnsaved, p.setDirty, p.settings.get, p.settings.set]) expect(typeof f).toBe('function');
      expect(Object.keys(p.autosave).sort()).toEqual(['flush', 'keepCorrupt', 'read', 'write']);
      expect(Object.keys(p.project).sort()).toEqual(['open', 'opened', 'reset', 'save']);
      for (const f of [p.notify, p.onBeforeClose, ...Object.values(p.autosave), ...Object.values(p.project)]) expect(typeof f).toBe('function');
    }
  });
});

describe('electron adaptörü: ayrıntılar', () => {
  it('unwrap: ok → değer; ok:false → Error(Türkçe ileti); boş yanıt → varsayılan ileti', () => {
    expect(unwrap({ ok: true, value: 5 })).toBe(5);
    expect(() => unwrap({ ok: false, error: 'Disk dolu' })).toThrow('Disk dolu');
    expect(() => unwrap(undefined)).toThrow(/yanıt vermedi/);
    expect(() => unwrap({ ok: 1, value: 1 })).toThrow();
  });

  it('flush eşzamanlı: host.autosaveFlush çağrılır; hata fırlatmaz, console.error\'a yazılır', () => {
    const out = quietConsole();
    const host = { onCommand() {}, autosaveFlush: vi.fn(() => ({ ok: false, error: 'yazılamadı' })) };
    const p = createElectronPlatform(host, { console: out, target: null });
    expect(() => p.autosave.flush('metin')).not.toThrow();
    expect(host.autosaveFlush).toHaveBeenCalledWith('metin');
    expect(out.error).toHaveBeenCalledTimes(1);
  });

  it('save: as/suggestedName host\'a aynen geçer; reset host.projectReset çağırır; yol alanı yok', async () => {
    const host = {
      onCommand() {},
      projectSave: vi.fn(async () => ({ ok: true, value: { name: 'A' } })),
      projectReset: vi.fn(async () => ({ ok: true, value: null })),
    };
    const p = createElectronPlatform(host, { target: null });
    await p.project.save('t', { as: true, suggestedName: 'Ad' });
    expect(host.projectSave).toHaveBeenCalledWith('t', { as: true, suggestedName: 'Ad' });
    await p.project.save('t');
    expect(host.projectSave).toHaveBeenLastCalledWith('t', { as: false, suggestedName: '' });
    await p.project.reset();
    expect(host.projectReset).toHaveBeenCalledTimes(1);
  });

  it('onBeforeClose: yalnız FLUSH_COMMAND çağırır; başka komut çağırmaz; atan işleyici diğerlerini durdurmaz; pagehide da çağırır', () => {
    let cb;
    const out = quietConsole();
    const target = fakeTarget();
    const p = createElectronPlatform({ onCommand: (f) => (cb = f) }, { console: out, target });
    const bad = vi.fn(() => { throw new Error('x'); });
    const good = vi.fn();
    p.onBeforeClose(bad);
    p.onBeforeClose(good);
    cb('undo');
    expect(good).not.toHaveBeenCalled();
    cb(FLUSH_COMMAND);
    expect(good).toHaveBeenCalledTimes(1);
    expect(out.error).toHaveBeenCalledTimes(1);
    target.emit('pagehide');
    expect(good).toHaveBeenCalledTimes(2);
  });

  it('notify: konsol + host.notify; host.notify reddedilse bile fırlatmaz', async () => {
    const out = quietConsole();
    const host = { onCommand() {}, notify: vi.fn(() => Promise.reject(new Error('x'))) };
    const p = createElectronPlatform(host, { console: out, target: null });
    expect(() => p.notify('error', 'm')).not.toThrow();
    expect(host.notify).toHaveBeenCalledWith('error', 'm');
    expect(out.error).toHaveBeenCalledWith('[studio] m');
    await Promise.resolve();
  });
});
