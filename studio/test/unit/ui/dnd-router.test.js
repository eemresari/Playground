// dnd-router.test.js: F9b-1 T48 router + attachDropTarget (K88, K90, K92). Ortam node: sahte element/olay kullanılır.
import { describe, it, expect, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { createDropRouter, attachDropTarget } from '../../../src/ui/dnd.js';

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
  it('bilinmeyen/boş operatör id: uyarı, düğüm yok', async () => {
    for (const id of ['yok', '']) {
      const { router, store, selection, notify } = setup();
      const res = await router.handle(dtOperator(id));
      expect(res).toEqual({ kind: 'operator', added: [] });
      expect(store.dispatch).not.toHaveBeenCalled();
      expect(selection.set).not.toHaveBeenCalled();
      expect(notify).toHaveBeenCalledWith('warn', expect.any(String));
    }
  });
  it('node.add başarısız: uyarı, seçim yok', async () => {
    const { router, selection, notify } = setup({ addOk: false });
    const res = await router.handle(dtOperator('shape'));
    expect(res.added).toEqual([]);
    expect(selection.set).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('warn', expect.stringContaining('kötü'));
  });
  it('files: importDrop dosya dizisiyle çağrılır, added aktarılır', async () => {
    const { router, importer } = setup();
    const f = [{ name: 'a.png' }, { name: 'b.glb' }];
    const res = await router.handle(dtFiles(f));
    expect(importer.importDrop).toHaveBeenCalledWith(f);
    expect(res).toEqual({ kind: 'files', added: ['i-a.png', 'i-b.glb'] });
  });
  it('files boş: uyarı, importDrop çağrılmaz', async () => {
    const { router, importer, notify } = setup();
    const res = await router.handle(dtFiles([]));
    expect(res.added).toEqual([]);
    expect(importer.importDrop).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('warn', expect.any(String));
  });
  it('tanınmayan tür: none, sessiz, yan etki yok', async () => {
    const { router, store, importer, notify } = setup();
    const res = await router.handle({ types: ['text/plain'], getData: () => 'x' });
    expect(res).toEqual({ kind: 'none', added: [] });
    expect(store.dispatch).not.toHaveBeenCalled();
    expect(importer.importDrop).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
  it('importDrop fırlatırsa uyarı verir, reddedilmez', async () => {
    const { router, importer, notify } = setup();
    importer.importDrop.mockRejectedValueOnce(new Error('patladı'));
    const res = await router.handle(dtFiles([{ name: 'a.png' }]));
    expect(res.added).toEqual([]);
    expect(notify).toHaveBeenCalledWith('warn', expect.stringContaining('patladı'));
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
  const AT = { x: 0.5, y: -0.25 };
  function withPlace(placeParams) {
    const base = setup();
    return { ...base, router: createDropRouter({ store: base.store, importer: base.importer, selection: base.selection, notify: base.notify, placeParams }) };
  }
  it('at + placeParams: tek node.add, params x/y', async () => {
    const placeParams = vi.fn((op, at) => ({ x: at.x, y: at.y }));
    const { router, store, selection } = withPlace(placeParams);
    const res = await router.handle(dtOperator('shape'), { at: AT });
    expect(res).toEqual({ kind: 'operator', added: ['n1'] });
    expect(placeParams).toHaveBeenCalledWith('shape', AT);
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenCalledWith({ type: 'node.add', operator: 'shape', params: { x: 0.5, y: -0.25 } });
    expect(selection.set).toHaveBeenCalledWith('n1');
  });
  it('at null: varsayılan konum, placeParams çağrılmaz', async () => {
    const placeParams = vi.fn(() => ({ x: 9, y: 9 }));
    const { router, store } = withPlace(placeParams);
    await router.handle(dtOperator('shape'), { at: null });
    await router.handle(dtOperator('shape'));
    expect(placeParams).not.toHaveBeenCalled();
    expect(store.dispatch).toHaveBeenNthCalledWith(1, { type: 'node.add', operator: 'shape' });
    expect(store.dispatch).toHaveBeenNthCalledWith(2, { type: 'node.add', operator: 'shape' });
  });
  it('placeParams {} (edit.pos yok): varsayılan konum', async () => {
    const { router, store } = withPlace(() => ({}));
    await router.handle(dtOperator('shape'), { at: AT });
    expect(store.dispatch).toHaveBeenCalledWith({ type: 'node.add', operator: 'shape' });
  });
  it('placeParams verilmemiş: at yok sayılır', async () => {
    const { router, store } = setup();
    await router.handle(dtOperator('shape'), { at: AT });
    expect(store.dispatch).toHaveBeenCalledWith({ type: 'node.add', operator: 'shape' });
  });
  it('dosya bırakma at\'tan etkilenmez', async () => {
    const placeParams = vi.fn(() => ({ x: 1, y: 1 }));
    const { router, importer, store } = withPlace(placeParams);
    const f = [{ name: 'a.png' }];
    const res = await router.handle(dtFiles(f), { at: AT });
    expect(importer.importDrop).toHaveBeenCalledWith(f);
    expect(res).toEqual({ kind: 'files', added: ['i-a.png'] });
    expect(placeParams).not.toHaveBeenCalled();
    expect(store.dispatch).not.toHaveBeenCalled();
  });
  it('bilinmeyen id: düğüm yok + uyarı, placeParams çağrılmaz', async () => {
    const placeParams = vi.fn(() => ({ x: 1, y: 1 }));
    const { router, store, notify } = withPlace(placeParams);
    const res = await router.handle(dtOperator('yok'), { at: AT });
    expect(res).toEqual({ kind: 'operator', added: [] });
    expect(store.dispatch).not.toHaveBeenCalled();
    expect(placeParams).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith('warn', expect.any(String));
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
  it('drop: locate null/fırlatırsa at null (bırakma yine işlenir)', () => {
    for (const locate of [() => null, () => { throw new Error('x'); }]) {
      const { router } = setup();
      const spy = vi.spyOn(router, 'handle');
      const el = fakeEl();
      attachDropTarget(el, { router, locate });
      const d = dt([MIME]);
      el.fire('drop', { dataTransfer: d, clientX: 1, clientY: 2 });
      expect(spy).toHaveBeenCalledWith(d, { at: null });
    }
  });
  it('kabul edilen türde preventDefault + dropEffect=copy + vurgu', () => {
    const { router } = setup();
    const el = fakeEl();
    attachDropTarget(el, { router });
    el.fire('dragenter', { dataTransfer: dt(['Files']) });
    expect(lit(el)).toBe(true);
    const d = dt([MIME]);
    const ev = el.fire('dragover', { dataTransfer: d });
    expect(ev.preventDefault).toHaveBeenCalled();
    expect(d.dropEffect).toBe('copy');
  });
  it('kabul edilmeyen türde hiçbir şey olmaz', () => {
    const { router } = setup();
    const el = fakeEl();
    attachDropTarget(el, { router });
    for (const t of ['dragenter', 'dragover', 'drop']) {
      const d = dt(['text/plain']);
      const ev = el.fire(t, { dataTransfer: d });
      expect(ev.preventDefault).not.toHaveBeenCalled();
      expect(d.dropEffect).toBe('none');
    }
    expect(lit(el)).toBe(false);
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
  it('derinlik sayacı: çocuğa geçişte vurgu titremez, son leave kaldırır', () => {
    const { router } = setup();
    const onOver = vi.fn();
    const el = fakeEl();
    attachDropTarget(el, { router, onOver });
    const e = { dataTransfer: dt(['Files']) };
    el.fire('dragenter', e); // kök
    el.fire('dragenter', e); // çocuk
    el.fire('dragleave', e); // kök'ten ayrıldı
    expect(lit(el)).toBe(true);
    el.fire('dragleave', e); // çocuktan ayrıldı
    expect(lit(el)).toBe(false);
    expect(onOver.mock.calls.map((c) => c[0])).toEqual([true, false]);
  });
  it('drop vurguyu kaldırır ve router.handle çağırır', () => {
    const { router } = setup();
    const spy = vi.spyOn(router, 'handle');
    const el = fakeEl();
    attachDropTarget(el, { router });
    const d = dt([MIME]);
    el.fire('dragenter', { dataTransfer: d });
    const ev = el.fire('drop', { dataTransfer: d });
    expect(ev.preventDefault).toHaveBeenCalled();
    expect(lit(el)).toBe(false);
    expect(spy).toHaveBeenCalledWith(d, { at: null });
  });
  it('window dragend ve Esc vurguyu kaldırır; dinleyiciler temizlenir', () => {
    const { router } = setup();
    const el = fakeEl();
    attachDropTarget(el, { router });
    el.fire('dragenter', { dataTransfer: dt(['Files']) });
    el.win.fire('dragend');
    expect(lit(el)).toBe(false);
    el.fire('dragenter', { dataTransfer: dt(['Files']) });
    el.win.fire('keydown', { key: 'a' });
    expect(lit(el)).toBe(true);
    el.win.fire('keydown', { key: 'Escape' });
    expect(lit(el)).toBe(false);
    expect(el.win.count()).toBe(0);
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
