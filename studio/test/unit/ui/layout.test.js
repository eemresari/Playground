// layout.test.js: dock düzeni v2 (ui/layout.js, saf; F12b T1). U-LAYOUT-1..4 çekirdeği.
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
  sceneGroupWidth,
} from '../../../src/ui/layout.js';

const CFG = Object.freeze({
  storageKey: 'playground.layout',
  version: 2,
  rightWidth: 320,
  minLeft: 200,
  minRight: 280,
  sections: { scene: 244, library: 292, vision: 244 },
  stripClosed: 32,
  stripOpen: 96,
  saveDelayMs: 300,
  gap: 6,
});

const leaf = (id, views, size) => ({ type: 'leaf', data: { id, views, activeView: views[0] }, size });
const panelState = (id) => ({ id, contentComponent: id, tabComponent: 'pg-tab', title: PANEL_TITLES[id] });

/** dockview toJSON() biçiminde varsayılana benzer düzen (sol · orta[önizleme/sinyaller] · sağ[inspector]). */
function sampleDock() {
  return {
    grid: {
      root: {
        type: 'branch',
        data: [
          leaf('1', ['sahne'], 244),
          { type: 'branch', data: [leaf('2', ['onizleme'], 700), leaf('3', ['sinyaller'], 96)], size: 800 },
          leaf('5', ['inspector'], 320),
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
  it('U-LAYOUT-1 dört çekirdek panel (projektör yok), her biri bir kez; başvurulan panel önce eklenir; sahne genişliği bölümlerden', () => {
    const plan = defaultLayoutPlan(CFG);
    expect(PANEL_IDS).toEqual(['sahne', 'onizleme', 'sinyaller', 'inspector']);
    expect(sceneGroupWidth(['scene'], CFG)).toBe(244);
    expect(sceneGroupWidth(['library', 'scene', 'scene', 'bilinmeyen'], CFG)).toBe(244 + 292);
    expect(sceneGroupWidth([], CFG)).toBe(0);
    expect(plan.sizes.find((z) => z.panel === 'sahne').width).toBe(244);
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

});

describe('validateLayout', () => {

  it('kayan gruptaki panel geçerli (tek grup ve iç içe ızgara biçimi)', () => {
    const dock = sampleDock();
    dock.grid.root.data[1].data = [leaf('3', ['sinyaller'], 796)];
    dock.floatingGroups = [{ data: { id: '9', views: ['onizleme'] }, position: { left: 80, top: 80, width: 520, height: 340 } }];
    expect(validateLayout(wrapLayout(dock, CFG), CFG).ok).toBe(true);
    dock.floatingGroups = [{ grid: { root: { type: 'branch', data: [leaf('9', ['onizleme'], 300)] } }, position: { left: 0, top: 0, width: 1, height: 1 } }];
    expect(validateLayout(wrapLayout(dock, CFG), CFG).ok).toBe(true);
  });

  it('U-LAYOUT-3 eksik çekirdek panel → geçersiz (kayıtta ya da ızgarada yok)', () => {
    for (const id of CORE_PANELS) {
      const d = sampleDock();
      delete d.panels[id];
      for (const node of [d.grid.root.data[0], ...d.grid.root.data[1].data, d.grid.root.data[2]]) {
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

});

describe('loadLayout / saveLayout (platform.settings)', () => {
  const fakeSettings = (initial) => {
    const m = new Map(initial === undefined ? [] : [[CFG.storageKey, initial]]);
    return { get: vi.fn((k) => (m.has(k) ? m.get(k) : null)), set: vi.fn((k, v) => (m.set(k, v), true)), m };
  };

  it('sürüm farkı (v1) → sessiz varsayılan (warning null); bozuk kayıt → layout null + uyarı metni', () => {
    for (const v of [1, 99]) expect(loadLayout(fakeSettings({ version: v, dock: sampleDock() }), CFG)).toEqual({ layout: null, warning: null });
    for (const bad of [{ version: 'x', dock: sampleDock() }, { version: 2, dock: {} }, '{bozuk']) {
      const r = loadLayout(fakeSettings(bad), CFG);
      expect(r.layout).toBeNull();
      expect(r.warning).toMatch(/panel düzeni yok sayıldı/);
    }
  });

  it('kaydet → oku gidiş-dönüş, anahtar config\'ten', () => {
    const s = fakeSettings();
    expect(saveLayout(s, CFG, sampleDock())).toBe(true);
    expect(s.set).toHaveBeenCalledWith('playground.layout', { version: 2, dock: sampleDock() });
    expect(loadLayout(s, CFG)).toEqual({ layout: { version: 2, dock: sampleDock() }, warning: null });
  });

});

describe('sabit boyutlar (pins): PIN_KEYS / sanitizePins / defaultPins (K10, U-LAYOUT-4)', () => {

  it('sanitizePins: yalnız bilinen anahtar ve sonlu pozitif sayı kalır; defaultPins config\'ten', () => {
    expect(PIN_KEYS).toEqual(['sahne.width', 'inspector.width', 'sinyaller.height']);
    expect(sanitizePins({ 'sahne.width': 300, 'inspector.width': 400, 'sinyaller.height': 80 })).toEqual({
      'sahne.width': 300,
      'inspector.width': 400,
      'sinyaller.height': 80,
    });
    expect(sanitizePins({ 'sahne.width': 300, bilinmeyen: 5, 'projektor.width': 360, 'inspector.width': -1, 'sinyaller.height': '96' })).toEqual({ 'sahne.width': 300 });
    expect(sanitizePins({ 'sahne.width': NaN, 'inspector.width': Infinity })).toBeNull();
    expect(defaultPins(CFG)).toEqual({ 'sahne.width': 244, 'inspector.width': 320, 'sinyaller.height': 96 });
  });

  it('defaultLayoutPlan.sizes pin anahtarlarıyla aynı kümeyi (panel × eksen) kapsar', () => {
    const plan = defaultLayoutPlan(CFG);
    const keys = plan.sizes.flatMap((s) => ['width', 'height'].filter((a) => a in s).map((a) => `${s.panel}.${a}`)).sort();
    expect(keys).toEqual([...PIN_KEYS].sort());
  });
});
