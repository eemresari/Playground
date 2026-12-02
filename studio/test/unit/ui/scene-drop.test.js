// scene-drop.test.js: F9b-1 T49 Outliner/Sahne sekmesi bırakma hedefi + spring-load (K89, K92 ret). Ortam node: sahte öğeler.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { config } from '../../../src/config.js';
import { createSpringLoad, attachSceneDropTargets } from '../../../src/ui/panels/scene.js';

const MIME = config.ui.dnd.operatorMime;
const OVER = config.ui.dnd.overClass;

function fakeEl() {
  const el = new EventTarget();
  const cls = new Set();
  const attrs = {};
  el.classList = { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) };
  el.setAttribute = (k, v) => { attrs[k] = String(v); };
  el.removeAttribute = (k) => { delete attrs[k]; };
  el.attrs = attrs;
  el.cls = cls;
  return el;
}
function fire(el, type, types, extra = {}) {
  const e = new Event(type, { cancelable: true });
  e.dataTransfer = { types, getData: () => 'shape', files: [], ...extra };
  el.dispatchEvent(e);
  return e;
}
const OP = [MIME];
const ROW = ['text/plain']; // Outliner kendi satır sürüklemesi

describe('createSpringLoad', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('ms sonra tetikler; cancel iptal eder; yeniden start öncekini yeniler', () => {
    const onFire = vi.fn();
    const s = createSpringLoad({ ms: 500, onFire });
    s.start();
    vi.advanceTimersByTime(499);
    expect(onFire).not.toHaveBeenCalled();
    s.cancel();
    vi.advanceTimersByTime(1000);
    expect(onFire).not.toHaveBeenCalled();
    s.start();
    vi.advanceTimersByTime(300);
    s.start();
    vi.advanceTimersByTime(300);
    expect(onFire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(s.pending).toBe(false);
  });
  it('ms 0: kapalı', () => {
    const onFire = vi.fn();
    createSpringLoad({ ms: 0, onFire }).start();
    vi.advanceTimersByTime(5000);
    expect(onFire).not.toHaveBeenCalled();
  });
});

describe('attachSceneDropTargets', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  function setup({ sceneOpen = false } = {}) {
    const listbox = fakeEl();
    const tabScene = fakeEl();
    const dropRouter = { handle: vi.fn(async () => ({ kind: 'operator', added: ['n1'] })) };
    const openScene = vi.fn();
    const detach = attachSceneDropTargets({
      dropRouter, listbox, tabScene, springLoadMs: config.ui.dnd.springLoadMs, isSceneOpen: () => sceneOpen, openScene,
    });
    return { listbox, tabScene, dropRouter, openScene, detach };
  }

  it('router yoksa hedef takılmaz', () => {
    const listbox = fakeEl();
    const tabScene = fakeEl();
    const detach = attachSceneDropTargets({ dropRouter: null, listbox, tabScene, springLoadMs: 500, isSceneOpen: () => false, openScene: vi.fn() });
    const e = fire(listbox, 'dragover', OP);
    expect(e.defaultPrevented).toBe(false);
    expect(typeof detach).toBe('function');
  });
  it('Outliner listesi: operatör bırakma router.handle çağırır, vurgu kalkar', () => {
    const { listbox, dropRouter } = setup();
    fire(listbox, 'dragenter', OP);
    expect(listbox.attrs['data-drop-over']).toBe('true');
    expect(listbox.cls.has(OVER)).toBe(true);
    const e = fire(listbox, 'drop', OP);
    expect(e.defaultPrevented).toBe(true);
    expect(dropRouter.handle).toHaveBeenCalledTimes(1);
    expect(listbox.attrs['data-drop-over']).toBeUndefined();
  });
  it('Outliner listesi: dosya kabul edilir', () => {
    const { listbox, dropRouter } = setup();
    fire(listbox, 'drop', ['Files']);
    expect(dropRouter.handle).toHaveBeenCalledTimes(1);
  });
  it('Outliner kendi satır sürüklemesi (text/plain) none: vurgu yok, preventDefault yok, router çağrılmaz', () => {
    const { listbox, tabScene, dropRouter, openScene } = setup();
    expect(fire(listbox, 'dragenter', ROW).defaultPrevented).toBe(false);
    expect(fire(listbox, 'dragover', ROW).defaultPrevented).toBe(false);
    expect(listbox.attrs['data-drop-over']).toBeUndefined();
    fire(listbox, 'drop', ROW);
    fire(tabScene, 'dragenter', ROW);
    vi.advanceTimersByTime(2000);
    expect(dropRouter.handle).not.toHaveBeenCalled();
    expect(openScene).not.toHaveBeenCalled();
    expect(tabScene.attrs['data-drop-over']).toBeUndefined();
  });
  it('spring-load: sekme üstünde springLoadMs kalınca Sahne açılır', () => {
    const { tabScene, openScene } = setup();
    fire(tabScene, 'dragenter', OP);
    expect(tabScene.attrs['data-drop-over']).toBe('true');
    vi.advanceTimersByTime(config.ui.dnd.springLoadMs - 1);
    expect(openScene).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(openScene).toHaveBeenCalledTimes(1);
  });
  it('spring-load: sekmeden çıkış sayacı iptal eder', () => {
    const { tabScene, openScene } = setup();
    fire(tabScene, 'dragenter', OP);
    vi.advanceTimersByTime(200);
    fire(tabScene, 'dragleave', OP);
    vi.advanceTimersByTime(2000);
    expect(openScene).not.toHaveBeenCalled();
  });
  it('spring-load: Sahne zaten açıksa sayaç kurulmaz', () => {
    const { tabScene, openScene } = setup({ sceneOpen: true });
    fire(tabScene, 'dragenter', OP);
    vi.advanceTimersByTime(2000);
    expect(openScene).not.toHaveBeenCalled();
  });
  it('sekme başlığına bırakma: router.handle + Sahne açılır; bekleyen sayaç iptal', async () => {
    const { tabScene, dropRouter, openScene } = setup();
    fire(tabScene, 'dragenter', OP);
    fire(tabScene, 'drop', OP);
    expect(dropRouter.handle).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0); // Sahne, ekleme tamamlanınca açılır
    expect(openScene).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(openScene).toHaveBeenCalledTimes(1); // spring ikinci kez tetiklemez
  });
  it('sekme başlığına bırakma: hiçbir şey eklenmezse Sahne açılmaz', async () => {
    const { tabScene, dropRouter, openScene } = setup();
    dropRouter.handle.mockImplementationOnce(async () => ({ kind: 'operator', added: [] }));
    fire(tabScene, 'dragenter', OP);
    fire(tabScene, 'drop', OP);
    await vi.advanceTimersByTimeAsync(0);
    expect(openScene).not.toHaveBeenCalled();
  });
  it('detach: sayaç iptal, dinleyiciler kalkar', () => {
    const { tabScene, listbox, dropRouter, openScene, detach } = setup();
    fire(tabScene, 'dragenter', OP);
    detach();
    vi.advanceTimersByTime(2000);
    fire(listbox, 'drop', OP);
    expect(openScene).not.toHaveBeenCalled();
    expect(dropRouter.handle).not.toHaveBeenCalled();
  });
});
