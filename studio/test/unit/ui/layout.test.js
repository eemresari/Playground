// layout.test.js: F6 T2 dock düzeni (ui/layout.js, saf). U-LAYOUT-1..4 çekirdeği.
import { describe, it, expect, vi } from 'vitest';
import {
  PANEL_IDS,
  CORE_PANELS,
  PANEL_TITLES,
  defaultLayoutPlan,
  validateLayout,
  loadLayout,
  saveLayout,
  wrapLayout,
  PIN_KEYS,
  sanitizePins,
  defaultPins,
} from '../../../src/ui/layout.js';

const CFG = Object.freeze({
  storageKey: 'playground.layout',
  version: 1,
  leftWidth: 280,
  rightWidth: 360,
  minLeft: 240,
  minRight: 320,
  signalsHeight: 96,
  projectorHeight: 260,
  saveDelayMs: 300,
  gap: 12,
});

const leaf = (id, views, size) => ({ type: 'leaf', data: { id, views, activeView: views[0] }, size });
const panelState = (id) => ({ id, contentComponent: id, tabComponent: 'pg-tab', title: PANEL_TITLES[id] });

/** dockview toJSON() biçiminde varsayılana benzer düzen (sol · orta[önizleme/sinyaller] · sağ[projektör/inspector]). */
function sampleDock() {
  return {
    grid: {
      root: {
        type: 'branch',
        data: [
          leaf('1', ['sahne'], 280),
          { type: 'branch', data: [leaf('2', ['onizleme'], 700), leaf('3', ['sinyaller'], 96)], size: 800 },
          { type: 'branch', data: [leaf('4', ['projektor'], 260), leaf('5', ['inspector'], 536)], size: 360 },
        ],
        size: 796,
      },
      width: 1440,
      height: 796,
      orientation: 'HORIZONTAL',
    },
    panels: Object.fromEntries(PANEL_IDS.map((id) => [id, panelState(id)])),
    activeGroup: '2',
  };
}

describe('defaultLayoutPlan', () => {
  it('U-LAYOUT-1 beş çekirdek panel, her biri bir kez; başvurulan panel önce eklenir', () => {
    const plan = defaultLayoutPlan(CFG);
    const ids = plan.panels.map((p) => p.id);
    expect([...ids].sort()).toEqual([...CORE_PANELS].sort());
    expect(new Set(ids).size).toBe(ids.length);
    const added = new Set();
    for (const p of plan.panels) {
      if (p.position) expect(added.has(p.position.referencePanel), `${p.id} → ${p.position.referencePanel}`).toBe(true);
      expect(p.component).toBe(p.id);
      expect(p.title).toBe(PANEL_TITLES[p.id]);
      added.add(p.id);
    }
  });

  it('tasarım A + Önizleme 1: sahne solda, projektör sağda üstte, inspector altında, sinyaller önizlemenin altında', () => {
    const byId = Object.fromEntries(defaultLayoutPlan(CFG).panels.map((p) => [p.id, p]));
    expect(byId.sahne.position).toEqual({ referencePanel: 'onizleme', direction: 'left' });
    expect(byId.projektor.position).toEqual({ referencePanel: 'onizleme', direction: 'right' });
    expect(byId.inspector.position).toEqual({ referencePanel: 'projektor', direction: 'below' });
    expect(byId.sinyaller.position).toEqual({ referencePanel: 'onizleme', direction: 'below' });
    expect(byId.onizleme.renderer).toBe('always'); // WebGPU canvas gizlenince DOM'dan çıkmaz
    for (const id of ['sahne', 'sinyaller', 'projektor', 'inspector']) expect(byId[id].renderer).toBeUndefined();
  });

  it('genişlik ve en küçük değerler config\'ten', () => {
    const cfg = { ...CFG, leftWidth: 300, rightWidth: 400, minLeft: 200, minRight: 330, signalsHeight: 80, projectorHeight: 250 };
    const plan = defaultLayoutPlan(cfg);
    const byId = Object.fromEntries(plan.panels.map((p) => [p.id, p]));
    expect(byId.sahne).toMatchObject({ initialWidth: 300, minimumWidth: 200 });
    expect(byId.projektor).toMatchObject({ initialWidth: 400, minimumWidth: 330 });
    expect(byId.sinyaller).toMatchObject({ initialHeight: 80 });
    expect(plan.sizes).toEqual([
      { panel: 'sahne', width: 300 },
      { panel: 'projektor', width: 400 },
      { panel: 'projektor', height: 250 },
      { panel: 'sinyaller', height: 80 },
    ]);
  });
});

describe('validateLayout', () => {
  it('U-LAYOUT-4 geçerli düzen gidiş-dönüş eşit (nesne ve JSON metni)', () => {
    const saved = wrapLayout(sampleDock(), CFG);
    const a = validateLayout(saved, CFG);
    expect(a.ok).toBe(true);
    expect(a.layout).toEqual(saved);
    const b = validateLayout(JSON.stringify(saved), CFG);
    expect(b.ok).toBe(true);
    expect(b.layout).toEqual(saved);
  });

  it('kayan gruptaki panel geçerli (tek grup ve iç içe ızgara biçimi)', () => {
    const dock = sampleDock();
    dock.grid.root.data[1].data = [leaf('3', ['sinyaller'], 796)];
    dock.floatingGroups = [{ data: { id: '9', views: ['onizleme'] }, position: { left: 80, top: 80, width: 520, height: 340 } }];
    expect(validateLayout(wrapLayout(dock, CFG), CFG).ok).toBe(true);
    dock.floatingGroups = [{ grid: { root: { type: 'branch', data: [leaf('9', ['onizleme'], 300)] } }, position: { left: 0, top: 0, width: 1, height: 1 } }];
    expect(validateLayout(wrapLayout(dock, CFG), CFG).ok).toBe(true);
  });

  it('U-LAYOUT-2 bozuk JSON / biçim dışı değer → geçersiz', () => {
    for (const raw of ['{bozuk', '"metin"', 'null', 42, [], null, undefined, true]) {
      const r = validateLayout(raw, CFG);
      expect(r.ok, String(raw)).toBe(false);
      expect(typeof r.reason).toBe('string');
    }
    expect(validateLayout({ version: 1 }, CFG).ok).toBe(false);
    expect(validateLayout({ version: 1, dock: { grid: {}, panels: {} } }, CFG).ok).toBe(false);
    const d = sampleDock();
    d.grid.root.data[0] = { type: 'leaf', data: { id: '1' } }; // views yok
    expect(validateLayout(wrapLayout(d, CFG), CFG).ok).toBe(false);
    const e = sampleDock();
    e.grid.root.type = 'tuhaf';
    expect(validateLayout(wrapLayout(e, CFG), CFG).ok).toBe(false);
  });

  it('U-LAYOUT-3 eski/yeni sürüm → geçersiz', () => {
    for (const version of [0, 2, '1', undefined]) {
      const r = validateLayout({ version, dock: sampleDock() }, CFG);
      expect(r.ok, String(version)).toBe(false);
      expect(r.reason).toMatch(/sürüm/);
    }
  });

  it('U-LAYOUT-3 bilinmeyen panel → geçersiz', () => {
    const d = sampleDock();
    d.panels.tuhaf = panelState('tuhaf');
    d.grid.root.data[0].data.views.push('tuhaf');
    const r = validateLayout(wrapLayout(d, CFG), CFG);
    expect(r).toMatchObject({ ok: false });
    expect(r.reason).toMatch(/bilinmeyen panel: tuhaf/);
  });

  it('U-LAYOUT-3 eksik çekirdek panel → geçersiz (kayıtta ya da ızgarada yok)', () => {
    for (const id of CORE_PANELS) {
      const d = sampleDock();
      delete d.panels[id];
      for (const node of [d.grid.root.data[0], ...d.grid.root.data[1].data, ...d.grid.root.data[2].data]) {
        node.data.views = node.data.views.filter((v) => v !== id);
      }
      const r = validateLayout(wrapLayout(d, CFG), CFG);
      expect(r.ok, id).toBe(false);
      expect(r.reason).toContain(id);
    }
    const d = sampleDock();
    d.grid.root.data[0].data.views = []; // panel kaydı var, hiçbir grupta yok
    expect(validateLayout(wrapLayout(d, CFG), CFG).reason).toMatch(/eksik çekirdek panel: sahne/);
  });

  it('aynı panel iki grupta, kayıtsız görünüm, uyuşmayan bileşen, popout ve kenar grubu → geçersiz', () => {
    const dup = sampleDock();
    dup.grid.root.data[0].data.views.push('inspector');
    expect(validateLayout(wrapLayout(dup, CFG), CFG).reason).toMatch(/birden çok/);
    const unk = sampleDock();
    unk.grid.root.data[0].data.views.push('yok');
    expect(validateLayout(wrapLayout(unk, CFG), CFG).ok).toBe(false);
    const comp = sampleDock();
    comp.panels.sahne.contentComponent = 'inspector';
    expect(validateLayout(wrapLayout(comp, CFG), CFG).ok).toBe(false);
    const pop = sampleDock();
    pop.popoutGroups = [{ data: { id: '7', views: [] }, position: null }];
    expect(validateLayout(wrapLayout(pop, CFG), CFG).ok).toBe(false);
    const edge = sampleDock();
    edge.edgeGroups = { left: { id: 'x' } };
    expect(validateLayout(wrapLayout(edge, CFG), CFG).ok).toBe(false);
    const edgeEmpty = sampleDock();
    edgeEmpty.edgeGroups = {};
    expect(validateLayout(wrapLayout(edgeEmpty, CFG), CFG).ok).toBe(true);
  });

  it('aşırı derin ızgara reddedilir (yığın taşmaz)', () => {
    let node = leaf('1', ['sahne'], 1);
    for (let i = 0; i < 1000; i++) node = { type: 'branch', data: [node] };
    const d = sampleDock();
    d.grid.root = { type: 'branch', data: [node, ...sampleDock().grid.root.data.slice(1)] };
    expect(validateLayout(wrapLayout(d, CFG), CFG).ok).toBe(false);
  });
});

describe('loadLayout / saveLayout (platform.settings)', () => {
  const fakeSettings = (initial) => {
    const m = new Map(initial === undefined ? [] : [[CFG.storageKey, initial]]);
    return { get: vi.fn((k) => (m.has(k) ? m.get(k) : null)), set: vi.fn((k, v) => (m.set(k, v), true)), m };
  };

  it('kayıt yok → layout null, uyarı yok', () => {
    expect(loadLayout(fakeSettings(), CFG)).toEqual({ layout: null, warning: null });
    expect(loadLayout(null, CFG)).toEqual({ layout: null, warning: null });
  });

  it('bozuk kayıt → layout null + uyarı metni', () => {
    const r = loadLayout(fakeSettings({ version: 99, dock: sampleDock() }), CFG);
    expect(r.layout).toBeNull();
    expect(r.warning).toMatch(/panel düzeni yok sayıldı/);
  });

  it('kaydet → oku gidiş-dönüş, anahtar config\'ten', () => {
    const s = fakeSettings();
    expect(saveLayout(s, CFG, sampleDock())).toBe(true);
    expect(s.set).toHaveBeenCalledWith('playground.layout', { version: 1, dock: sampleDock() });
    expect(loadLayout(s, CFG)).toEqual({ layout: { version: 1, dock: sampleDock() }, warning: null });
  });

  it('yazılamayan ayar → false; ayar yoksa false', () => {
    expect(saveLayout({ set: () => false }, CFG, sampleDock())).toBe(false);
    expect(saveLayout(null, CFG, sampleDock())).toBe(false);
  });
});

describe('sabit boyutlar (pins): PIN_KEYS / sanitizePins / defaultPins (K10, U-LAYOUT-4)', () => {
  it('PIN_KEYS: dört anahtar ve dondurulmuş', () => {
    expect([...PIN_KEYS]).toEqual(['sahne.width', 'projektor.width', 'projektor.height', 'sinyaller.height']);
    expect(Object.isFrozen(PIN_KEYS)).toBe(true);
  });

  it('defaultPins config boyutlarından: sol 280, sağ 360, projektör kartı 260, şerit 96 (K10 sol 280 / sağ 360)', () => {
    expect(defaultPins(CFG)).toEqual({ 'sahne.width': 280, 'projektor.width': 360, 'projektor.height': 260, 'sinyaller.height': 96 });
    expect(Object.keys(defaultPins(CFG)).sort()).toEqual([...PIN_KEYS].sort());
    expect(defaultPins({ ...CFG, leftWidth: 300 })['sahne.width']).toBe(300);
  });

  it('sanitizePins: yalnız bilinen anahtar ve sonlu pozitif sayı kalır', () => {
    expect(sanitizePins({ 'sahne.width': 300, 'projektor.width': 400, 'projektor.height': 200, 'sinyaller.height': 80 })).toEqual({
      'sahne.width': 300,
      'projektor.width': 400,
      'projektor.height': 200,
      'sinyaller.height': 80,
    });
    expect(sanitizePins({ 'sahne.width': 300, bilinmeyen: 5, 'projektor.width': -1, 'projektor.height': 0, 'sinyaller.height': '96' })).toEqual({ 'sahne.width': 300 });
    expect(sanitizePins({ 'sahne.width': NaN, 'projektor.width': Infinity })).toBeNull();
  });

  it('sanitizePins: nesne olmayan ya da boş → null', () => {
    for (const bad of [undefined, null, 5, 'x', [], [300], {}]) expect(sanitizePins(bad)).toBeNull();
  });

  it('wrapLayout: geçerli pins zarfa girer, geçersizse alan hiç yok; gidiş-dönüş (JSON) pins korunur ve doğrulama geçer', () => {
    const pins = defaultPins(CFG);
    const saved = wrapLayout(sampleDock(), CFG, pins);
    expect(saved).toEqual({ version: 1, dock: sampleDock(), pins });
    expect('pins' in wrapLayout(sampleDock(), CFG, { x: 1 })).toBe(false);
    expect('pins' in wrapLayout(sampleDock(), CFG)).toBe(false);
    const roundTrip = JSON.parse(JSON.stringify(saved));
    const v = validateLayout(roundTrip, CFG);
    expect(v.ok).toBe(true);
    expect(sanitizePins(v.layout.pins)).toEqual(pins);
  });

  it('saveLayout pins aktarır; kötü pins sessizce atılır', () => {
    const set = vi.fn(() => true);
    saveLayout({ set }, CFG, sampleDock(), { 'sahne.width': 301, junk: 1 });
    expect(set).toHaveBeenCalledWith(CFG.storageKey, { version: 1, dock: sampleDock(), pins: { 'sahne.width': 301 } });
  });

  it('defaultLayoutPlan.sizes pin anahtarlarıyla aynı kümeyi (panel × eksen) kapsar', () => {
    const plan = defaultLayoutPlan(CFG);
    const keys = plan.sizes.flatMap((s) => ['width', 'height'].filter((a) => a in s).map((a) => `${s.panel}.${a}`)).sort();
    expect(keys).toEqual([...PIN_KEYS].sort());
  });
});
