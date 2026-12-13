// dnd-router.test.js: F9b-1 T48 router + attachDropTarget (K88, K90, K92). Ortam node: sahte element/olay kullanılır.
import { describe, it, expect, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { libraryDockAccepts } from '../../../src/ui/dnd-model.js';
import { createDropRouter, attachDropTarget, withDropHooks, LIVE_DROP_MESSAGE } from '../../../src/ui/dnd.js';

const MIME = config.ui.dnd.operatorMime;
const OVER = config.ui.dnd.overClass;

function setup({ known = ['shape'], addOk = true } = {}) {
  let n = 0;
  const store = {
    registry: { entry: (id) => (known.includes(id) ? { id } : undefined) },
    dispatch: vi.fn(() => (addOk ? { ok: true, id: `n${++n}` } : { ok: false, error: { message: 'kötü' } })),
  };
  const importer = { importDrop: vi.fn(async (files) => ({ added: files.map((f) => `i-${f.name}`), ids: [], rejected: [], skipped: 0 })) };
  const selection = { set: vi.fn() };
  const notify = vi.fn();
  return { store, importer, selection, notify, router: createDropRouter({ store, importer, selection, notify }) };
}
const dtOperator = (id) => ({ types: [MIME], getData: (t) => (t === MIME ? id : '') });
const dtFiles = (files) => ({ types: ['Files'], files, getData: () => '' });

describe('createDropRouter', () => {
  it('operator: tek node.add + yeni düğüm seçilir', async () => {
    const { router, store, selection, notify } = setup();
    const res = await router.handle(dtOperator('shape'));
    expect(res).toEqual({ kind: 'operator', added: ['n1'] });
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenCalledWith({ type: 'node.add', operator: 'shape' });
    expect(selection.set).toHaveBeenCalledWith('n1');
    expect(notify).not.toHaveBeenCalled();
  });
  it('files boş: uyarı, importDrop çağrılmaz', async () => {
    const { router, importer, notify } = setup();
    const res = await router.handle(dtFiles([]));
    expect(res.added).toEqual([]);
    expect(importer.importDrop).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('warn', expect.any(String));
  });
});

// --- sahte element ---------------------------------------------------------------------------------------------------
function fakeEl() {
  const listeners = {};
  const classes = new Set();
  const attrs = new Map();
  const winL = {};
  const win = {
    addEventListener: (t, f) => (winL[t] ??= new Set()).add(f),
    removeEventListener: (t, f) => winL[t]?.delete(f),
    fire: (t, e = {}) => [...(winL[t] ?? [])].forEach((f) => f(e)),
    count: () => Object.values(winL).reduce((s, x) => s + x.size, 0),
  };
  return {
    ownerDocument: { defaultView: win },
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
    getAttribute: (k) => attrs.get(k) ?? null,
    addEventListener: (t, f) => (listeners[t] ??= new Set()).add(f),
    removeEventListener: (t, f) => listeners[t]?.delete(f),
    fire(t, e) {
      const ev = { preventDefault: vi.fn(), ...e };
      [...(listeners[t] ?? [])].forEach((f) => f(ev));
      return ev;
    },
    listenerCount: () => Object.values(listeners).reduce((s, x) => s + x.size, 0),
    win,
  };
}
const dt = (types) => ({ types, dropEffect: 'none' });
const lit = (el) => el.classList.contains(OVER) && el.getAttribute('data-drop-over') === 'true';

describe('createDropRouter: bırakılan nokta (F9b-3b K142)', () => {
  function withPlace(placeParams) {
    const base = setup();
    return { ...base, router: createDropRouter({ store: base.store, importer: base.importer, selection: base.selection, notify: base.notify, placeParams }) };
  }
  it('at null: varsayılan konum, placeParams çağrılmaz', async () => {
    const placeParams = vi.fn(() => ({ x: 9, y: 9 }));
    const { router, store } = withPlace(placeParams);
    await router.handle(dtOperator('shape'), { at: null });
    await router.handle(dtOperator('shape'));
    expect(placeParams).not.toHaveBeenCalled();
    expect(store.dispatch).toHaveBeenNthCalledWith(1, { type: 'node.add', operator: 'shape' });
    expect(store.dispatch).toHaveBeenNthCalledWith(2, { type: 'node.add', operator: 'shape' });
  });
});

describe('attachDropTarget', () => {
  it('drop: locate clientX/Y ile çağrılır, sonuç { at } olarak iletilir', () => {
    const { router } = setup();
    const spy = vi.spyOn(router, 'handle');
    const locate = vi.fn(() => ({ x: 0.1, y: 0.2 }));
    const el = fakeEl();
    attachDropTarget(el, { router, locate });
    const d = dt([MIME]);
    el.fire('dragenter', { dataTransfer: d });
    el.fire('drop', { dataTransfer: d, clientX: 120, clientY: 45 });
    expect(locate).toHaveBeenCalledWith(120, 45);
    expect(spy).toHaveBeenCalledWith(d, { at: { x: 0.1, y: 0.2 } });
  });
  it('accept süzgeci: reddedilen sınıf vurgu almaz', () => {
    const { router } = setup();
    const el = fakeEl();
    attachDropTarget(el, { router, accept: (k) => k === 'operator' });
    el.fire('dragenter', { dataTransfer: dt(['Files']) });
    expect(lit(el)).toBe(false);
    el.fire('dragenter', { dataTransfer: dt([MIME]) });
    expect(lit(el)).toBe(true);
  });
  it('detach: dinleyiciler ve vurgu kalkar', () => {
    const { router } = setup();
    const el = fakeEl();
    const detach = attachDropTarget(el, { router });
    el.fire('dragenter', { dataTransfer: dt(['Files']) });
    detach();
    expect(el.listenerCount()).toBe(0);
    expect(lit(el)).toBe(false);
    expect(el.win.count()).toBe(0);
  });
});

describe('createDropRouter: proje dosyası (F14c C5a)', () => {
  const make = (extra = {}) => {
    const base = setup();
    const onProject = vi.fn(async () => {});
    return { ...base, onProject, router: createDropRouter({ ...base, onProject, ...extra }) };
  };
  it('.studyo varsa yalnız onProject(ilk proje); importer çağrılmaz, kalan dosya için uyarı', async () => {
    const { router, onProject, importer, notify } = make();
    const proj = { name: 'a.STUDYO' };
    const res = await router.handle(dtFiles([{ name: 'x.png' }, proj, { name: 'b.studyo' }]));
    expect(res.kind).toBe('project');
    expect(onProject).toHaveBeenCalledTimes(1);
    expect(onProject).toHaveBeenCalledWith(proj);
    expect(importer.importDrop).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('warn', expect.stringContaining('2'));
  });
  it('tek proje dosyası: uyarı yok', async () => {
    const { router, onProject, notify } = make();
    await router.handle(dtFiles([{ name: 'a.studyo' }]));
    expect(onProject).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });
  it('proje yoksa importer yolu değişmez', async () => {
    const { router, onProject, importer } = make();
    await router.handle(dtFiles([{ name: 'x.png' }]));
    expect(onProject).not.toHaveBeenCalled();
    expect(importer.importDrop).toHaveBeenCalledTimes(1);
  });
  it('onProject yoksa uyarı, importer çağrılmaz', async () => {
    const { router, importer, notify } = setup();
    await router.handle(dtFiles([{ name: 'a.studyo' }]));
    expect(importer.importDrop).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('warn', expect.any(String));
  });
});

describe('createDropRouter: Canlı modda bırakma (F15b T2)', () => {
  const make = (live = true) => {
    const base = setup();
    const onProject = vi.fn(async () => ({ ok: false, ignored: true }));
    return { ...base, onProject, router: createDropRouter({ ...base, onProject, isLive: () => live }) };
  };
  it('operatör: yok sayılır, node.add yok, tek uyarı', async () => {
    const { router, store, notify } = make();
    const res = await router.handle(dtOperator('shape'));
    expect(res).toMatchObject({ kind: 'operator', added: [], ignored: true });
    expect(store.dispatch).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('warn', LIVE_DROP_MESSAGE);
  });
  it('dosya (proje değil): importer çağrılmaz, uyarı', async () => {
    const { router, importer, notify } = make();
    const res = await router.handle(dtFiles([{ name: 'a.png' }]));
    expect(res.ignored).toBe(true);
    expect(importer.importDrop).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('warn', LIVE_DROP_MESSAGE);
  });
  it('.studyo kuralı değişmez: onProject yine çağrılır (Canlı reddini main verir)', async () => {
    const { router, onProject, notify } = make();
    const res = await router.handle(dtFiles([{ name: 'a.studyo' }]));
    expect(res.kind).toBe('project');
    expect(onProject).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalledWith('warn', LIVE_DROP_MESSAGE);
  });
  it('Canlı değilken (isLive false) operatör ve dosya normal çalışır', async () => {
    const { router, store, importer } = make(false);
    await router.handle(dtOperator('shape'));
    await router.handle(dtFiles([{ name: 'a.png' }]));
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(importer.importDrop).toHaveBeenCalledTimes(1);
  });
});

describe('Ekle katmanı bırakma hedefi (F15b T1)', () => {
  it('dosya bırakma router.handle çağırır; after sonucu alır', async () => {
    const { router, importer } = setup();
    const after = vi.fn();
    const el = fakeEl();
    attachDropTarget(el, { router: withDropHooks(router, { after }), accept: (k) => libraryDockAccepts(k, false) });
    const d = { ...dtFiles([{ name: 'a.png' }]), dropEffect: 'none' };
    el.fire('dragenter', { dataTransfer: d });
    el.fire('drop', { dataTransfer: d });
    await new Promise((r) => setTimeout(r, 0));
    expect(importer.importDrop).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledWith({ kind: 'files', added: ['i-a.png'] });
  });
  it('kendi sürüklemesi sürerken (dragging) hedef değil: vurgu yok, router çağrılmaz', () => {
    const { router, store } = setup();
    const spy = vi.spyOn(router, 'handle');
    const el = fakeEl();
    let dragging = true;
    attachDropTarget(el, { router, accept: (k) => libraryDockAccepts(k, dragging) });
    const d = dt([MIME]);
    el.fire('dragenter', { dataTransfer: d });
    expect(lit(el)).toBe(false);
    el.fire('drop', { dataTransfer: d });
    expect(spy).not.toHaveBeenCalled();
    expect(store.dispatch).not.toHaveBeenCalled();
    dragging = false;
    el.fire('dragenter', { dataTransfer: d });
    expect(lit(el)).toBe(true);
  });
  it('withDropHooks: before eşzamanlı, bırakma kendi çağrısında', async () => {
    const order = [];
    const router = { handle: vi.fn(async () => { order.push('handle'); return { kind: 'files', added: [] }; }) };
    const w = withDropHooks(router, { before: () => order.push('before'), after: () => order.push('after') });
    const p = w.handle({ types: ['Files'] });
    expect(order).toEqual(['before', 'handle']);
    await p;
    expect(order).toEqual(['before', 'handle', 'after']);
  });
  it('çocuk alan bırakmayı üstlendiyse (defaultPrevented): router çağrılmaz, vurgu ve dinleyiciler temizlenir', () => {
    const { router } = setup();
    const spy = vi.spyOn(router, 'handle');
    const el = fakeEl();
    attachDropTarget(el, { router });
    const d = dtFiles([{ name: 'a.png' }]);
    el.fire('dragenter', { dataTransfer: d });
    expect(lit(el)).toBe(true);
    el.fire('drop', { dataTransfer: d, defaultPrevented: true });
    expect(spy).not.toHaveBeenCalled();
    expect(lit(el)).toBe(false);
    expect(el.win.count()).toBe(0);
  });
});
