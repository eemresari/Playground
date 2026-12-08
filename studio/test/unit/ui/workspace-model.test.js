// workspace-model.test.js: çalışma alanı modeli (ui/workspace-model.js, saf; F12b T1, ADR-0032).
import { describe, it, expect } from 'vitest';
import { createWorkspaceModel, defaultWorkspace, foldOpen, parseWorkspace, setFold } from '../../../src/ui/workspace-model.js';

const CFG = Object.freeze({
  sections: { scene: 244, library: 292, vision: 244 },
  stripClosed: 32,
  stripOpen: 96,
  workspaceKey: 'playground.workspace',
});

const fakeStorage = (initial) => {
  const m = new Map(initial === undefined ? [] : [[CFG.workspaceKey, initial]]);
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => (m.set(k, v), true), m };
};

describe('workspace-model', () => {
  it('bölüm aç/kapat: varsayılan yalnız Sahne; sol grup genişliği açık bölümlerin toplamı, hepsi kapalıysa 0', () => {
    const w = createWorkspaceModel(CFG, fakeStorage());
    expect(w.openSections()).toEqual(['scene']);
    expect(w.leftWidth()).toBe(244);
    expect(w.open('library')).toBe(true);
    expect(w.open('library')).toBe(false); // zaten açık
    expect(w.openSections()).toEqual(['scene', 'library']); // rail (config) sırası
    expect(w.leftWidth()).toBe(244 + 292);
    expect(w.toggle('vision')).toBe(true);
    expect(w.leftWidth()).toBe(244 + 292 + 244);
    w.close('scene');
    w.toggle('library');
    w.toggle('vision');
    expect(w.openSections()).toEqual([]);
    expect(w.leftWidth()).toBe(0);
    expect(w.open('bilinmeyen')).toBe(false);
    // Oturumda olmayan bölüm (Vision modeli yok): kayıttaki 'vision' yok sayılır, boş genişlik ayrılmaz
    const st = fakeStorage();
    st.set(CFG.workspaceKey, { version: 1, open: ['scene', 'vision'], stripOpen: true });
    const v = createWorkspaceModel(CFG, st, ['scene', 'library']);
    expect(v.openSections()).toEqual(['scene']);
    expect(v.isOpen('vision')).toBe(false);
    expect(v.leftWidth()).toBe(244);
    expect(v.open('vision')).toBe(false);
  });

  it('şerit: kapalı 32, açık 96; değişiklik kalıcı ve yeni örnekte geri okunur', () => {
    const st = fakeStorage();
    const w = createWorkspaceModel(CFG, st);
    expect(w.stripHeight()).toBe(96);
    w.setStrip(false);
    expect(w.isStripOpen()).toBe(false);
    expect(w.stripHeight()).toBe(32);
    w.toggle('vision');
    const w2 = createWorkspaceModel(CFG, st);
    expect(w2.stripHeight()).toBe(32);
    expect(w2.openSections()).toEqual(['scene', 'vision']);
    expect(w2.toggleStrip()).toBe(true);
    expect(w2.stripHeight()).toBe(96);
  });

  it('sahne modu: giriş sol grubu ve şeridi gizler, çıkış önceki durumu aynen geri verir; kalıcı değil', () => {
    const st = fakeStorage();
    const w = createWorkspaceModel(CFG, st);
    w.open('library');
    w.setStrip(false);
    const saved = JSON.stringify([...st.m]);
    expect(w.enterSceneMode()).toBe(true);
    expect(w.enterSceneMode()).toBe(false);
    expect(w.sceneMode).toBe(true);
    expect(w.leftWidth()).toBe(0);
    expect(w.stripHeight()).toBe(0);
    expect(w.open('vision')).toBe(false); // mod içinde durum donar
    expect(JSON.stringify([...st.m])).toBe(saved); // kayıt askıda
    expect(w.exitSceneMode()).toBe(true);
    expect(w.sceneMode).toBe(false);
    expect(w.openSections()).toEqual(['scene', 'library']);
    expect(w.leftWidth()).toBe(244 + 292);
    expect(w.stripHeight()).toBe(32);
    expect(createWorkspaceModel(CFG, st).sceneMode).toBe(false); // açılışta her zaman kapalı
    expect(w.toggleSceneMode()).toBe(true);
    expect(w.toggleSceneMode()).toBe(true);
    expect(w.sceneMode).toBe(false);
  });

  it('bozuk/eksik kayıt → varsayılan (sürüm, tür, bilinmeyen bölüm, JSON); geçerli kayıt okunur', () => {
    for (const bad of ['{bozuk', 42, [], { version: 9, open: ['scene'], stripOpen: true }, { version: 1, open: 'scene', stripOpen: true }, { version: 1, open: ['x'], stripOpen: true }, { version: 1, open: ['scene'], stripOpen: 'evet' }]) {
      expect(parseWorkspace(bad, CFG), JSON.stringify(bad)).toEqual(defaultWorkspace());
      expect(createWorkspaceModel(CFG, fakeStorage(bad)).openSections()).toEqual(['scene']);
    }
    expect(parseWorkspace(JSON.stringify({ version: 1, open: ['vision', 'vision'], stripOpen: false }), CFG)).toEqual({ open: ['vision'], stripOpen: false });
    const w = createWorkspaceModel(CFG, null); // depolama yok: kalıcılık kapalı, hata yok
    expect(w.open('library')).toBe(true);
  });

  it('inspectorOpen: eksik alan = yalnız Temel açık; yaz/oku kalıcı, sürüm 1 kalır, saf yardımcılar girdiyi değiştirmez', () => {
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
    expect(st.m.get(CFG.workspaceKey)).toMatchObject({ version: 1, inspectorOpen: ['temel', 'gelismis'] });
    expect(createWorkspaceModel(CFG, st).isFoldOpen('gelismis')).toBe(true);
    expect(parseWorkspace({ version: 1, open: ['scene'], stripOpen: true, inspectorOpen: ['x'] }, CFG).inspectorOpen).toBeUndefined(); // bozuk → varsayılan
  });
});
