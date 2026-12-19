// dnd-router.test.js: F9b-1 T48 router + attachDropTarget (K88, K90, K92). Ortam node: sahte element/olay kullanılır.
import { describe, it, expect, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { libraryDockAccepts, isFxDragTypes } from '../../../src/ui/dnd-model.js';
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
  it('surface (F20b2): operatör node.add { surface } tek komut; dosya sonrası node.setSurface (tek anahtar); aspect placeParams\'a iner', async () => {
    const store = {
      state: { surfaces: [{ id: 's1' }], nodes: {}, order: [] },
      registry: { entry: (id) => (id === 'shape' ? { id, manifest: { kind: 'object' } } : id === 'body' ? { id, bodyLight: true, manifest: { kind: 'object' } } : undefined) },
      dispatch: vi.fn(() => ({ ok: true, id: 'n1' })),
    };
    const importer = { importDrop: vi.fn(async () => ({ added: ['a', 'b'], ids: [], rejected: [], skipped: 0 })) };
    const placeParams = vi.fn(() => ({ x: 0.1 }));
    const notify = vi.fn();
    const router = createDropRouter({ store, importer, notify, placeParams });
    await router.handle(dtOperator('shape'), { at: { x: 0, y: 0 }, surface: 's1', aspect: 1 });
    expect(placeParams).toHaveBeenCalledWith('shape', { x: 0, y: 0 }, 1);
    expect(store.dispatch).toHaveBeenLastCalledWith({ type: 'node.add', operator: 'shape', params: { x: 0.1 }, surface: 's1' });
    await router.handle(dtOperator('body'), { surface: 's1' }); // beden ışığı: yüzey yok + bilgi
    expect(store.dispatch).toHaveBeenLastCalledWith({ type: 'node.add', operator: 'body' });
    expect(notify).toHaveBeenCalledWith('info', expect.stringContaining('Beden'));
    await router.handle(dtOperator('shape'), { surface: 'yok' }); // bilinmeyen yüzey: yüzeysiz
    expect(store.dispatch).toHaveBeenLastCalledWith({ type: 'node.add', operator: 'shape' });
    store.dispatch.mockClear();
    await router.handle(dtFiles([{ name: 'x.png' }]), { surface: 's1' });
    const calls = store.dispatch.mock.calls;
    expect(calls.map((c) => c[0])).toEqual([{ type: 'node.setSurface', id: 'a', surface: 's1' }, { type: 'node.setSurface', id: 'b', surface: 's1' }]);
    expect(calls[0][1].coalesceKey).toBe(calls[1][1].coalesceKey);
  });
  it('surface dosya bırakma: setSurface başarısızsa uyarı; fx hedefi kaybı bilgi iletisi', async () => {
    const store = {
      state: { surfaces: [{ id: 's1' }], nodes: { a: { kind: 'object' }, b: { kind: 'object' }, f: { kind: 'fx', targets: ['a'] } }, order: ['a', 'b', 'f'] },
      registry: { entry: () => undefined },
      dispatch: vi.fn((cmd) => (cmd.id === 'b' ? { ok: false, error: { message: 'kötü' } } : { ok: true })),
    };
    const importer = { importDrop: vi.fn(async () => ({ added: ['a', 'b'], ids: [], rejected: [], skipped: 0 })) };
    const notify = vi.fn();
    const router = createDropRouter({ store, importer, notify });
    await router.handle(dtFiles([{ name: 'x.png' }]), { surface: 's1' });
    expect(notify).toHaveBeenCalledWith('warn', expect.stringContaining('1 nesne yüzeye taşınamadı'));
    expect(notify).toHaveBeenCalledWith('info', expect.stringContaining('1 efektin hedefinden'));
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
      const ev = e?.preventDefault ? e : { preventDefault: vi.fn(), ...e }; // aynı olay nesnesi kabarcıkla dış hedefe geçebilsin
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
    expect(spy).toHaveBeenCalledWith(d, { at: { x: 0.1, y: 0.2 }, hitId: null });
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

// --- fx kartı: ek MIME + hedefli bırakma (F19b2, ADR-0042) -------------------------------------------------------------
const FX_MIME = config.ui.dnd.fxMime;
const dtFx = (id) => ({ types: [MIME, FX_MIME], getData: (t) => (t === MIME || t === FX_MIME ? id : '') });
function fxSetup(extraNodes = {}) {
  const nodes = {
    a: { id: 'a', kind: 'object', type: 'shape', name: 'A' },
    b: { id: 'b', kind: 'object', type: 'shape', name: 'B' },
    body: { id: 'body', kind: 'object', type: 'bodyfx', name: 'Beden' },
    ...extraNodes,
  };
  const entries = { shape: { manifest: { kind: 'object' } }, bodyfx: { manifest: { kind: 'object' }, bodyLight: true }, glow: { manifest: { kind: 'fx' } } };
  const store = {
    state: { nodes, order: Object.keys(nodes) },
    registry: { entry: (id) => entries[id] },
    dispatch: vi.fn(() => ({ ok: true, id: 'fx1' })),
  };
  const notify = vi.fn();
  return { store, notify, router: createDropRouter({ store, notify, selection: { set: vi.fn() } }) };
}

describe('isFxDragTypes', () => {
  it('yalnız fx MIME varken true', () => {
    expect(isFxDragTypes([MIME, FX_MIME])).toBe(true);
    expect(isFxDragTypes([MIME])).toBe(false);
    expect(isFxDragTypes(null)).toBe(false);
  });
});

describe('createDropRouter: fx hedefli bırakma', () => {
  it('hitId yok: bugünkü gibi tek node.add, targets alanı yok', async () => {
    const { router, store } = fxSetup();
    await router.handle(dtFx('glow'));
    expect(store.dispatch).toHaveBeenCalledWith({ type: 'node.add', operator: 'glow' });
  });
  it('nesne üstü: node.add targets: [id]', async () => {
    const { router, store, notify } = fxSetup();
    const res = await router.handle(dtFx('glow'), { hitId: 'a' });
    expect(res.added).toEqual(['fx1']);
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenCalledWith({ type: 'node.add', operator: 'glow', targets: ['a'] });
    expect(notify).not.toHaveBeenCalled();
  });
  it('nesne zaten bir katmandaysa kümenin tümü + "Katmana eklendi: N nesne"', async () => {
    const { router, store, notify } = fxSetup({ f0: { id: 'f0', kind: 'fx', type: 'glow', name: 'F', targets: ['a', 'b'] } });
    store.state.order = ['a', 'b', 'body', 'f0'];
    await router.handle(dtFx('glow'), { hitId: 'a' });
    expect(store.dispatch).toHaveBeenCalledWith({ type: 'node.add', operator: 'glow', targets: ['a', 'b'] });
    expect(notify).toHaveBeenCalledWith('info', 'Katmana eklendi: 2 nesne');
  });
  it('beden efekti reddedilir: düğüm yok + neden iletisi', async () => {
    const { router, store, notify } = fxSetup();
    const res = await router.handle(dtFx('glow'), { hitId: 'body' });
    expect(res).toMatchObject({ added: [], rejected: true });
    expect(store.dispatch).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('warn', expect.stringContaining('Beden efektine efekt uygulanamaz'));
  });
  it('fx olmayan operatör hitId almaz (targets eklenmez)', async () => {
    const { router, store } = fxSetup();
    await router.handle(dtOperator('shape'), { hitId: 'a' });
    expect(store.dispatch).toHaveBeenCalledWith({ type: 'node.add', operator: 'shape' });
  });
  it('Canlı modda fx bırakma yok sayılır', async () => {
    const base = fxSetup();
    const router = createDropRouter({ store: base.store, notify: base.notify, isLive: () => true });
    const res = await router.handle(dtFx('glow'), { hitId: 'a' });
    expect(res.ignored).toBe(true);
    expect(base.store.dispatch).not.toHaveBeenCalled();
  });
});

describe('attachDropTarget: fx hit / onMove / accept(kind, e)', () => {
  it('drop: hit(clientX, clientY) → { hitId } iletilir', () => {
    const { router } = fxSetup();
    const spy = vi.spyOn(router, 'handle');
    const el = fakeEl();
    attachDropTarget(el, { router, hit: (x, y) => (x === 10 && y === 20 ? 'a' : null) });
    const d = dtFx('glow');
    el.fire('dragenter', { dataTransfer: d });
    el.fire('drop', { dataTransfer: d, clientX: 10, clientY: 20 });
    expect(spy).toHaveBeenCalledWith(d, { at: null, hitId: 'a' });
  });
  it('accept ikinci argüman olay: yalnız fx sürüklemesi kabul (nesne satırı hedefi)', () => {
    const { router } = fxSetup();
    const el = fakeEl();
    attachDropTarget(el, { router, accept: (kind, e) => kind === 'operator' && isFxDragTypes(e?.dataTransfer?.types) });
    el.fire('dragenter', { dataTransfer: dt([MIME]) });
    expect(lit(el)).toBe(false);
    el.fire('dragenter', { dataTransfer: dt([MIME, FX_MIME]) });
    expect(lit(el)).toBe(true);
  });
  it('onMove her dragover\'da; onOver(false) bırakma/Esc/dragend ile (vurgu takılmaz)', () => {
    const { router } = fxSetup();
    const el = fakeEl();
    const onMove = vi.fn();
    const onOver = vi.fn();
    attachDropTarget(el, { router, onMove, onOver });
    const d = dtFx('glow');
    el.fire('dragenter', { dataTransfer: d });
    el.fire('dragover', { dataTransfer: d, clientX: 1, clientY: 2 });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onOver).toHaveBeenLastCalledWith(true, 'operator');
    el.win.fire('keydown', { key: 'Escape' });
    expect(onOver).toHaveBeenLastCalledWith(false, 'none');
    el.fire('dragover', { dataTransfer: d });
    el.win.fire('dragend');
    expect(onOver).toHaveBeenLastCalledWith(false, 'none');
    el.fire('dragover', { dataTransfer: d });
    el.fire('drop', { dataTransfer: d });
    expect(onOver).toHaveBeenLastCalledWith(false, 'none');
  });
});

describe('attachDropTarget: iç hedef üstlendiyse dış vurgu yok (F19b2)', () => {
  it('iç hedef kabul ettiği olay dış hedefi söndürür; yalnız defaultPrevented (dockview) söndürmez', () => {
    const { router } = fxSetup();
    const outer = fakeEl();
    const inner = fakeEl();
    attachDropTarget(outer, { router });
    attachDropTarget(inner, { router });
    const d = dtFx('glow');
    outer.fire('dragenter', { dataTransfer: d });
    expect(lit(outer)).toBe(true);
    // dockview stage dragover'ını önceden preventDefault eder: dış hedef vurgusu sürmeli (F19b2 K26 regresyonu)
    outer.fire('dragover', { dataTransfer: d, defaultPrevented: true });
    expect(lit(outer)).toBe(true);
    // çocuk hedef üstlenir, aynı olay dışa kabarır: dış vurgu söner
    const ev = inner.fire('dragover', { dataTransfer: d });
    expect(lit(inner)).toBe(true);
    outer.fire('dragover', ev);
    expect(lit(outer)).toBe(false);
    const en = inner.fire('dragenter', { dataTransfer: d });
    outer.fire('dragenter', en);
    expect(lit(outer)).toBe(false);
    // satırdan boşluğa dönünce dış vurgu geri gelir
    outer.fire('dragover', { dataTransfer: d });
    expect(lit(outer)).toBe(true);
  });
});
