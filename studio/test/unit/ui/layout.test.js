// layout.test.js: dock düzeni v3 (ui/layout.js, saf; F14b B3a, ADR-0035). U-LAYOUT-1..4 çekirdeği.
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
  columnConstraints,
} from '../../../src/ui/layout.js';

const CFG = Object.freeze({
  storageKey: 'playground.layout',
  version: 3,
  stripClosed: 34,
  stripOpen: 96,
  saveDelayMs: 300,
  gap: 6,
  panel: { minWidth: 260, maxWidth: 480, defaultWidth: 340, defaultSide: 'right', sceneHeight: 300, constraintPad: 3 },
});

const leaf = (id, views, size) => ({ type: 'leaf', data: { id, views, activeView: views[0] }, size });
const panelState = (id) => ({ id, contentComponent: id, tabComponent: 'pg-tab', title: PANEL_TITLES[id] });

/** dockview toJSON() biçiminde varsayılana benzer düzen (orta[önizleme/sinyaller] · sütun[sahne/inspector]). */
function sampleDock() {
  return {
    grid: {
      root: {
        type: 'branch',
        data: [
          { type: 'branch', data: [leaf('2', ['onizleme'], 700), leaf('3', ['sinyaller'], 96)], size: 1090 },
          { type: 'branch', data: [leaf('1', ['sahne'], 300), leaf('5', ['inspector'], 496)], size: 340 },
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

const leavesOf = (d) => d.grid.root.data.flatMap((n) => (n.type === 'branch' ? n.data : [n]));

describe('defaultLayoutPlan', () => {
  it('U-LAYOUT-1 dört çekirdek panel her biri bir kez; başvurulan panel önce eklenir; sütun: sahne üst, inspector alt; kısıt +pad', () => {
    const plan = defaultLayoutPlan(CFG);
    expect(PANEL_IDS).toEqual(['sahne', 'onizleme', 'sinyaller', 'inspector']);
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
    const by = Object.fromEntries(plan.panels.map((p) => [p.id, p]));
    expect(by.sahne.position).toEqual({ referencePanel: 'onizleme', direction: 'right' });
    expect(by.inspector.position).toEqual({ referencePanel: 'sahne', direction: 'below' });
    expect(by.sinyaller.position).toEqual({ referencePanel: 'onizleme', direction: 'below' });
    expect(columnConstraints(CFG)).toEqual({ minimumWidth: 263, maximumWidth: 483 });
    for (const id of ['sahne', 'inspector']) expect(by[id]).toMatchObject({ minimumWidth: 263, maximumWidth: 483 });
    expect(plan.sizes).toContainEqual({ panel: 'sahne', width: 340 });
  });

  it('panelState.side=left sütunu önizlemenin soluna alır, genişlik panel durumundan; sağda/solda sütun yapısı aynı', () => {
    const plan = defaultLayoutPlan(CFG, { side: 'left', width: 400 });
    const by = Object.fromEntries(plan.panels.map((p) => [p.id, p]));
    expect(by.sahne.position).toEqual({ referencePanel: 'onizleme', direction: 'left' });
    expect(by.inspector.position).toEqual({ referencePanel: 'sahne', direction: 'below' });
    expect(plan.sizes).toContainEqual({ panel: 'sahne', width: 400 });
    expect(defaultPins(CFG, { width: 400 })['sahne.width']).toBe(400);
  });
});

describe('validateLayout', () => {

  it('kayan gruptaki panel geçerli (tek grup ve iç içe ızgara biçimi)', () => {
    const dock = sampleDock();
    dock.grid.root.data[0].data = [leaf('3', ['sinyaller'], 796)];
    dock.floatingGroups = [{ data: { id: '9', views: ['onizleme'] }, position: { left: 80, top: 80, width: 520, height: 340 } }];
    expect(validateLayout(wrapLayout(dock, CFG), CFG).ok).toBe(true);
    dock.floatingGroups = [{ grid: { root: { type: 'branch', data: [leaf('9', ['onizleme'], 300)] } }, position: { left: 0, top: 0, width: 1, height: 1 } }];
    expect(validateLayout(wrapLayout(dock, CFG), CFG).ok).toBe(true);
  });

  it('U-LAYOUT-3 eksik çekirdek panel → geçersiz (kayıtta ya da ızgarada yok)', () => {
    for (const id of CORE_PANELS) {
      const d = sampleDock();
      delete d.panels[id];
      for (const node of leavesOf(d)) node.data.views = node.data.views.filter((v) => v !== id);
      const r = validateLayout(wrapLayout(d, CFG), CFG);
      expect(r.ok, id).toBe(false);
      expect(r.reason).toContain(id);
    }
    const d = sampleDock();
    d.grid.root.data[1].data[0].data.views = []; // panel kaydı var, hiçbir grupta yok
    expect(validateLayout(wrapLayout(d, CFG), CFG).reason).toMatch(/eksik çekirdek panel: sahne/);
  });

});

describe('loadLayout / saveLayout (platform.settings)', () => {
  const fakeSettings = (initial) => {
    const m = new Map(initial === undefined ? [] : [[CFG.storageKey, initial]]);
    return { get: vi.fn((k) => (m.has(k) ? m.get(k) : null)), set: vi.fn((k, v) => (m.set(k, v), true)), m };
  };

  it('sürüm farkı (v1/v2) → sessiz varsayılan (warning null); bozuk kayıt → layout null + uyarı metni', () => {
    for (const v of [1, 2, 99]) expect(loadLayout(fakeSettings({ version: v, dock: sampleDock() }), CFG)).toEqual({ layout: null, warning: null });
    for (const bad of [{ version: 'x', dock: sampleDock() }, { version: 3, dock: {} }, '{bozuk']) {
      const r = loadLayout(fakeSettings(bad), CFG);
      expect(r.layout).toBeNull();
      expect(r.warning).toMatch(/panel düzeni yok sayıldı/);
    }
  });

  it('kaydet → oku gidiş-dönüş, anahtar config\'ten', () => {
    const s = fakeSettings();
    expect(saveLayout(s, CFG, sampleDock())).toBe(true);
    expect(s.set).toHaveBeenCalledWith('playground.layout', { version: 3, dock: sampleDock() });
    expect(loadLayout(s, CFG)).toEqual({ layout: { version: 3, dock: sampleDock() }, warning: null });
  });

});

describe('sabit boyutlar (pins): PIN_KEYS / sanitizePins / defaultPins (K10, U-LAYOUT-4)', () => {

  it('sanitizePins: yalnız bilinen anahtar ve sonlu pozitif sayı kalır; defaultPins config\'ten', () => {
    expect(PIN_KEYS).toEqual(['sahne.width', 'sahne.height', 'sinyaller.height']);
    expect(sanitizePins({ 'sahne.width': 300, 'sahne.height': 400, 'sinyaller.height': 80 })).toEqual({
      'sahne.width': 300,
      'sahne.height': 400,
      'sinyaller.height': 80,
    });
    expect(sanitizePins({ 'sahne.width': 300, bilinmeyen: 5, 'inspector.width': 360, 'sahne.height': -1, 'sinyaller.height': '96' })).toEqual({ 'sahne.width': 300 });
    expect(sanitizePins({ 'sahne.width': NaN, 'sahne.height': Infinity })).toBeNull();
    expect(defaultPins(CFG)).toEqual({ 'sahne.width': 340, 'sahne.height': 300, 'sinyaller.height': 96 });
  });

  it('defaultLayoutPlan.sizes pin anahtarlarıyla aynı kümeyi (panel × eksen) kapsar', () => {
    const plan = defaultLayoutPlan(CFG);
    const keys = plan.sizes.flatMap((s) => ['width', 'height'].filter((a) => a in s).map((a) => `${s.panel}.${a}`)).sort();
    expect(keys).toEqual([...PIN_KEYS].sort());
  });
});
