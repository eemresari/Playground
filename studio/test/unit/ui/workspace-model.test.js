// workspace-model.test.js: çalışma alanı modeli v2 (ui/workspace-model.js, saf; F14b B3a, ADR-0035).
import { describe, it, expect } from 'vitest';
import { createWorkspaceModel, defaultWorkspace, foldOpen, parseWorkspace, setFold, WORKSPACE_VERSION } from '../../../src/ui/workspace-model.js';
import { defaultPanelState, setSide, setWidth, serializePanelState } from '../../../src/ui/panel-layout-model.js';

const CFG = Object.freeze({
  stripClosed: 34,
  stripOpen: 96,
  workspaceKey: 'playground.workspace',
});

const fakeStorage = (initial) => {
  const m = new Map(initial === undefined ? [] : [[CFG.workspaceKey, initial]]);
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => (m.set(k, v), true), m };
};

describe('workspace-model', () => {
  it('tek bölüm: varsayılan Sahne; setSection öncekini kapatır, aynı/bilinmeyen false; oturumda olmayan bölüm Sahne\'ye düşer', () => {
    const w = createWorkspaceModel(CFG, fakeStorage());
    expect(w.section()).toBe('scene');
    expect(w.setSection('library')).toBe(true);
    expect(w.setSection('library')).toBe(false); // zaten açık
    expect(w.section()).toBe('library');
    expect(w.setSection('bilinmeyen')).toBe(false);
    const st = fakeStorage({ version: WORKSPACE_VERSION, section: 'vision', stripOpen: true });
    const v = createWorkspaceModel(CFG, st, ['scene', 'library']); // Vision modeli yok
    expect(v.section()).toBe('scene');
    expect(v.setSection('vision')).toBe(false);
    expect(v.sectionIds()).toEqual(['scene', 'library']);
  });

  it('şerit: kapalı 34, açık 96; bölüm + panel durumu kalıcı ve yeni örnekte geri okunur', () => {
    const st = fakeStorage();
    const w = createWorkspaceModel(CFG, st);
    expect(w.stripHeight()).toBe(96);
    w.setStrip(false);
    expect(w.stripHeight()).toBe(34);
    w.setSection('vision');
    expect(w.setPanel(setSide(setWidth(w.panel(), 420), 'left'))).toBe(true);
    expect(w.setPanel(w.panel())).toBe(false); // değişmedi
    expect(st.m.get(CFG.workspaceKey)).toMatchObject({ version: 2, section: 'vision', stripOpen: false, panel: { side: 'left', width: 420, hidden: false, strip: true } });
    const w2 = createWorkspaceModel(CFG, st);
    expect(w2.stripHeight()).toBe(34);
    expect(w2.section()).toBe('vision');
    expect(w2.panel()).toMatchObject({ side: 'left', width: 420 });
    expect(w2.toggleStrip()).toBe(true);
    expect(w2.stripHeight()).toBe(96);
  });

  it('sahne modu: giriş şeridi gizler, çıkış bölüm/şerit/panel durumunu aynen geri verir; mod içinde durum donar, kalıcı değil', () => {
    const st = fakeStorage();
    const w = createWorkspaceModel(CFG, st);
    w.setSection('library');
    w.setStrip(false);
    const panel = w.panel();
    const saved = JSON.stringify([...st.m]);
    expect(w.enterSceneMode()).toBe(true);
    expect(w.enterSceneMode()).toBe(false);
    expect(w.sceneMode).toBe(true);
    expect(w.stripHeight()).toBe(0);
    expect(w.setSection('vision')).toBe(false); // mod içinde durum donar
    expect(w.setPanel(setWidth(panel, 300))).toBe(false);
    expect(JSON.stringify([...st.m])).toBe(saved); // kayıt askıda
    expect(w.exitSceneMode()).toBe(true);
    expect(w.sceneMode).toBe(false);
    expect(w.section()).toBe('library');
    expect(w.panel()).toEqual(panel);
    expect(w.stripHeight()).toBe(34);
    expect(createWorkspaceModel(CFG, st).sceneMode).toBe(false); // açılışta her zaman kapalı
    expect(w.toggleSceneMode()).toBe(true);
    expect(w.toggleSceneMode()).toBe(true);
    expect(w.sceneMode).toBe(false);
  });

  it('v1 kayıt (open kümesi) ve bozuk/eksik kayıt → varsayılan; panel alanı alan alan düzeltilir; geçerli kayıt okunur', () => {
    const ok = { version: 2, section: 'scene', stripOpen: true };
    for (const bad of ['{bozuk', 42, [], { version: 1, open: ['scene'], stripOpen: true }, { ...ok, version: 9 }, { ...ok, section: 'x' }, { ...ok, section: ['scene'] }, { ...ok, stripOpen: 'evet' }]) {
      expect(parseWorkspace(bad), JSON.stringify(bad)).toEqual(defaultWorkspace());
      expect(createWorkspaceModel(CFG, fakeStorage(bad)).section()).toBe('scene');
    }
    expect(parseWorkspace(ok).panel).toEqual(defaultPanelState()); // panel eksik → varsayılan
    expect(parseWorkspace({ ...ok, panel: { side: 'orta', width: 9999, hidden: true } }).panel).toMatchObject({ side: 'right', width: 480, hidden: true });
    const panel = serializePanelState(setWidth(defaultPanelState(), 300));
    expect(parseWorkspace(JSON.stringify({ ...ok, section: 'vision', stripOpen: false, panel }))).toMatchObject({ section: 'vision', stripOpen: false, panel: { width: 300 } });
    const w = createWorkspaceModel(CFG, null); // depolama yok: kalıcılık kapalı, hata yok
    expect(w.setSection('library')).toBe(true);
  });

  it('inspectorOpen: eksik alan = yalnız Temel açık; yaz/oku kalıcı, sürüm değişmez, saf yardımcılar girdiyi değiştirmez', () => {
    const base = defaultWorkspace();
    expect([foldOpen(base, 'temel'), foldOpen(base, 'gelismis')]).toEqual([true, false]);
    const next = setFold(base, 'gelismis', true);
    expect(next.inspectorOpen).toEqual(['temel', 'gelismis']);
    expect(base.inspectorOpen).toBeUndefined();
    expect(setFold(next, 'temel', false).inspectorOpen).toEqual(['gelismis']);
    const st = fakeStorage();
    const w = createWorkspaceModel(CFG, st);
    expect(w.isFoldOpen('gelismis')).toBe(false);
    expect(w.setFold('gelismis', true)).toBe(true);
    expect(w.setFold('gelismis', true)).toBe(false); // değişmedi
    expect(st.m.get(CFG.workspaceKey)).toMatchObject({ version: 2, inspectorOpen: ['temel', 'gelismis'] });
    expect(createWorkspaceModel(CFG, st).isFoldOpen('gelismis')).toBe(true);
    expect(parseWorkspace({ version: 2, section: 'scene', stripOpen: true, inspectorOpen: ['x'] }).inspectorOpen).toBeUndefined(); // bozuk → varsayılan
  });
});
