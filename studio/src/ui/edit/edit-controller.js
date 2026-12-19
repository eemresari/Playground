// edit-controller.js: Düzenle görünümünde seçme + sürükleyip taşıma (F9b-3a T65, ADR-0029).
// DOM olayları + graph komutu; three ve core/render içe aktarılmaz, renk yok (imleç/vurgu CSS'te: data-edit-hover/lock).
// Sözleşme: pointerdown → isabet → seçim; sürükleme → kare başına en çok 1 `node.setParams`, hepsi aynı coalesceKey
// (`<önek>:<düğüm>:<oturumNo>`) → tek geri al adımı. Ağır hesap (isabet, yama, dispatch) rAF'ta; olay işleyicisi yalnız konum saklar.

import { screenToWorld, activeAspect } from './edit-geometry.js';
import { detectMac } from '../shortcuts.js';
import { nodeBounds, nodeCorners, inSurfaceView, hitTest, movePatch, resizePatch, rotatePatch, rotateHandlePoint, lockedKeys, HANDLE_SIGN } from './edit-model.js';

const DEG = Math.PI / 180;
// Stage içindeki etkileşimli/bilgi öğeleri (rozet, HUD, düğme, bağlantı, girdi): tıklama seçimi değiştirmez.
const CHROME_SELECTOR = 'button, a, input, select, textarea, [role="button"], .vp-hud, .vp-badge, .vp-legend, .vp-chip';
const isChromeTarget = (t) => typeof t?.closest === 'function' && t.closest(CHROME_SELECTOR) !== null;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

const HANDLE_ORDER = ['nw', 'ne', 'se', 'sw']; // nodeCorners sırası
let sessionSeq = 0; // modül genelinde artar: denetleyici yeniden kurulsa da anahtarlar çakışmaz

/** Köprü girdisinden örnek `bounds()` (yoksa/hata → null; hata yok sayılır). */
function instanceBoundsOf(bridgeEntry) {
  const fn = bridgeEntry?.instance?.bounds;
  if (typeof fn !== 'function') return null;
  try {
    return fn.call(bridgeEntry.instance) ?? null;
  } catch {
    return null;
  }
}

/**
 * Düğümün Düzenle öğesi: { id, center (konum + döndürülmüş bounds ofseti), bounds, rot, offset {ox,oy} (bounds() yerel ofseti), entry, node } ya da null (edit yok, devre dışı, hazır değil, kutu yok).
 * `rot` radyan (manifest `edit.rotation` parametresi derece).
 */
export function editItem(id, { state, registry, bridge, surface }) {
  const node = state?.nodes?.[id];
  if (!node) return null;
  if (!inSurfaceView(node, surface)) return null; // yüzey içeriği görünümü (F20b2): yalnız o yüzeyin nesneleri; `surface` yoksa süzme yok
  const entry = registry?.entry?.(node.type);
  const edit = entry?.manifest?.edit;
  if (!edit || !Array.isArray(edit.pos) || edit.pos.length < 2) return null;
  const base = node.params ?? {};
  // Canlı konum (sinyale bağlı x/y): köprünün çözülmüş değerleri varsa onlar; yoksa taban (sürükleme yaması yine tabana yazılır)
  const live = bridge?.resolved?.(id) ?? null;
  const posOf = (k) => (live && finite(live[k]) ? live[k] : base[k]);
  const cx = posOf(edit.pos[0]);
  const cy = posOf(edit.pos[1]);
  if (!finite(cx) || !finite(cy)) return null;
  const b = bridge?.get?.(id) ?? null;
  const status = b ? b.status : bridge ? 'missing' : undefined;
  const ib = instanceBoundsOf(b);
  const bounds = nodeBounds(entry, live ? { ...base, ...live } : base, ib, { enabled: node.enabled, status });
  if (!bounds) return null;
  const rotRaw = typeof edit.rotation === 'string' ? (live && finite(live[edit.rotation]) ? live[edit.rotation] : base[edit.rotation]) : 0;
  const rot = finite(rotRaw) ? rotRaw * DEG : 0;
  // bounds() isteğe bağlı ox/oy: kutu merkezinin (x,y)'ye göre yerel (döndürmeden önce) ofseti; döndürülüp konuma eklenir (ADR-0029)
  const ox = ib && finite(ib.ox) ? ib.ox : 0;
  const oy = ib && finite(ib.oy) ? ib.oy : 0;
  const c = Math.cos(rot);
  const sn = Math.sin(rot);
  const center = { x: cx + ox * c - oy * sn, y: cy + ox * sn + oy * c };
  return { id, center, bounds, rot, offset: { ox, oy }, entry, node };
}

/**
 * Seçili nesnenin dünya köşeleri (nw, ne, se, sw) ya da null: `layer.update({ box, outAspect, selection })` için
 * `selection: corners ? { corners } : null`.
 * @param {{ state: object, selection: { get(): string|null }, registry: object, bridge: object }} deps
 */
export function selectionCorners({ state, selection, registry, bridge, surface }) {
  const id = selection?.get?.();
  if (id == null) return null;
  const it = editItem(id, { state, registry, bridge, surface });
  return it ? nodeCorners(it.center, it.bounds, it.rot) : null;
}

/**
 * Seçili nesnenin döndürme tutamacı girdisi ya da null: `edit.rotation` dolu ve o parametre bağlı DEĞİLken (F19a).
 * `layer.update({ selection: { corners, rotate } })` için.
 * @returns {{ center: {x:number,y:number}, bounds: {w:number,h:number}, rot: number }|null}
 */
export function selectionRotate({ state, selection, registry, bridge, surface }) {
  const id = selection?.get?.();
  if (id == null) return null;
  const it = editItem(id, { state, registry, bridge, surface });
  const key = it?.entry?.manifest?.edit?.rotation;
  if (!it || typeof key !== 'string' || lockedKeys(state, id).has(key)) return null;
  return { center: it.center, bounds: it.bounds, rot: it.rot };
}

/**
 * @param {object} o
 * @param {EventTarget & { getBoundingClientRect(): {left:number,top:number}, setPointerCapture?(id:number):void, releasePointerCapture?(id:number):void }} o.target
 *   olay dinlenen öğe (stage)
 * @param {() => ({x:number,y:number,w:number,h:number}|null)} o.getFrame çıktı çerçevesi, stage koordinatında
 * @param {() => number} o.getOutAspect
 * @param {(id: string) => (number|null)} [o.getSurfaceAspect] yüzey içerik en-boyu (motor `surfaces.aspectOf`); yüzey içeriği görünümü için (F20b2)
 * @param {() => object} o.getState store.state
 * @param {(cmd: object, opts?: { coalesceKey?: string }) => ({ ok: boolean, error?: object })} o.dispatch store.dispatch
 * @param {{ get(): string|null, set(id: string|null): boolean }} o.selection
 * @param {{ entry(type: string): object|undefined }} o.registry store.registry
 * @param {{ get(id: string): object|null }} o.bridge render köprüsü
 * @param {{ setAttr(name: string, value: string|null): void }} o.layer
 * @param {object} o.config platform config (ui.edit.*)
 * @param {(fn: Function) => any} [o.raf] test için
 * @param {(h: any) => void} [o.caf] test için
 * @param {(msg: string, err?: unknown) => void} [o.warn]
 * @param {(p: { clientX: number, clientY: number, id: string|null }) => void} [o.onContextMenu] sağ tık menüsü (F19c C4); verilmezse sistem menüsü kalır
 * @returns {{ setContentSurface(id: string|null): void, contentSurface(): (string|null), activeAspect(): number, attach(): void, detach(): void, isDragging(): boolean, hitAtClient(x: number, y: number): ({ id: string, corners: {x:number,y:number}[] }|null), selectionCorners(): ({x:number,y:number}[]|null), selectionRotate(): (object|null) }}
 */
export function createEditController(o) {
  const { target, getFrame, getOutAspect, getState, dispatch, selection, registry, bridge, layer, config } = o;
  const raf = o.raf ?? ((fn) => globalThis.requestAnimationFrame(fn));
  const caf = o.caf ?? ((h) => globalThis.cancelAnimationFrame(h));
  const warn = o.warn ?? ((msg, err) => console.warn(msg, err ?? ''));
  const cfg = config.ui.edit;

  let attached = false;
  let session = null; // taşıma: { pointerId, id, startScreen, startWorld, startPos, key, moved }; boyut: { kind:'resize', handle, start, shift, ... }
  let pending = null; // son ham işaretçi konumu {clientX, clientY} (düzen okuması rAF'ta, K137)
  let rafHandle = null;
  let warned = false;
  let hover = null; // 'hover' | 'lock' | null (katmana yazılmış durum)
  let contentSurface = null; // yüzey içeriği görünümü (F20b2): yüzey kimliği ya da null (normal Düzenle)

  const deps = () => (contentSurface ? { state: getState(), registry, bridge, surface: contentSurface } : { state: getState(), registry, bridge });
  /** Aktif en-boy: içerik görünümünde yüzey en-boyu, aksi halde çıktı en-boyu (yüzey okunamazsa çıktı). */
  const aspectNow = () => activeAspect(getOutAspect(), contentSurface, contentSurface ? o.getSurfaceAspect?.(contentSurface) : null);

  function screenPoint(ev) {
    const r = target.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }

  function toWorld(pt) {
    return screenToWorld(pt, getFrame(), aspectNow());
  }

  function slopWorld() {
    const f = getFrame();
    return f && f.h > 0 ? cfg.hitSlopPx / (f.h / 2) : 0;
  }

  function items() {
    const d = deps();
    const out = [];
    for (const id of d.state?.order ?? []) {
      const it = editItem(id, d);
      if (it) out.push(it);
    }
    return out;
  }

  function hitAt(screenPt) {
    const w = toWorld(screenPt);
    if (!w) return null;
    const list = items();
    const id = hitTest(list, w, slopWorld());
    return id ? list.find((it) => it.id === id) : null;
  }

  const lockedOf = (it) => lockedKeys(getState(), it.id);
  const fullyLocked = (it, locked) => it.entry.manifest.edit.pos.every((k) => locked.has(k));

  function setHover(next) {
    if (next === hover) return;
    hover = next;
    layer?.setAttr?.('data-edit-lock', next === 'lock' ? 'true' : null);
    layer?.setAttr?.('data-edit-hover', next === 'hover' ? 'true' : null);
  }

  function updateHover(screenPt) {
    if (session || !screenPt) return setHover(null);
    const it = hitAt(screenPt);
    if (!it) return setHover(null);
    setHover(fullyLocked(it, lockedOf(it)) ? 'lock' : 'hover');
  }

  function endSession() {
    if (!session) return;
    const { pointerId } = session;
    session = null;
    try {
      if (target.hasPointerCapture?.(pointerId)) target.releasePointerCapture?.(pointerId);
    } catch {
      /* yakalama zaten bırakılmış */
    }
  }

  function fail(err) {
    if (!warned) {
      warned = true;
      warn('[studio] düzenle: taşıma işlenemedi; oturum kapatıldı.', err);
    }
    setHover(null); // kilit/hover gösterimi takılı kalmasın
    endSession();
  }

  /** Bekleyen konumu işler: en çok 1 dispatch. */
  function flush() {
    rafHandle = null;
    const raw = pending;
    pending = null;
    if (!raw) return;
    const pt = screenPoint(raw);
    try {
      if (!session) return updateHover(pt);
      const s = session;
      const it = editItem(s.id, deps());
      if (!it) return endSession(); // düğüm silindi/devre dışı kaldı
      if (!s.moved && Math.hypot(pt.x - s.startScreen.x, pt.y - s.startScreen.y) < cfg.minDragPx) return;
      const w = toWorld(pt);
      if (!w) return;
      if (s.kind === 'resize') return flushResize(s, it, w);
      if (s.kind === 'rotate') return flushRotate(s, it, w);
      const patch = movePatch(it.entry, it.node.params, s.startPos, { x: w.x - s.startWorld.x, y: w.y - s.startWorld.y }, it.entry.specs, lockedOf(it));
      const keys = Object.keys(patch);
      if (keys.length === 0) return;
      if (!s.moved) {
        s.moved = true;
        sessionSeq += 1;
        s.key = `${cfg.coalescePrefix}:${s.id}:${sessionSeq}`;
      }
      if (keys.every((k) => it.node.params[k] === patch[k])) return; // konum değişmedi
      const r = dispatch({ type: 'node.setParams', id: s.id, values: patch }, { coalesceKey: s.key });
      if (r && r.ok === false) fail(r.error);
    } catch (err) {
      fail(err);
    }
  }

  /** Boyut oturumu karesi: yama boşsa (boyut kilitli) kilit gösterimi, değilse en çok 1 dispatch. */
  function flushResize(s, it, w) {
    // Tutma ofseti: tutamaç vuruş alanının neresinden tutulduysa köşe ilk karede imlece zıplamasın
    const aim = s.grab ? { x: w.x + s.grab.x, y: w.y + s.grab.y } : w;
    const patch = resizePatch(it.entry, s.start, s.handle, aim, s.specs, { shift: s.shift, locked: lockedOf(it) });
    const keys = Object.keys(patch);
    if (keys.length === 0) return setHover('lock');
    setHover(null);
    if (!s.moved) {
      s.moved = true;
      sessionSeq += 1;
      s.key = `${cfg.coalescePrefix}:${s.id}:${sessionSeq}`;
    }
    if (keys.every((k) => it.node.params[k] === patch[k])) return;
    const r = dispatch({ type: 'node.setParams', id: s.id, values: patch }, { coalesceKey: s.key });
    if (r && r.ok === false) fail(r.error);
  }

  /** Döndürme oturumu karesi: bağlıysa kilit gösterimi, değilse en çok 1 dispatch (aynı coalesceKey). */
  function flushRotate(s, it, w) {
    const key = it.entry.manifest.edit.rotation;
    const patch = rotatePatch(it.entry, s.start, w, { shift: s.shift, locked: lockedOf(it), spec: it.entry.specs?.[key], snapDeg: cfg.rotateSnapDeg });
    if (!patch) return;
    if (!s.moved) {
      s.moved = true;
      sessionSeq += 1;
      s.key = `${cfg.coalescePrefix}:${s.id}:${sessionSeq}`;
    }
    if (it.node.params[key] === patch[key]) return;
    const r = dispatch({ type: 'node.setParams', id: s.id, values: patch }, { coalesceKey: s.key });
    if (r && r.ok === false) fail(r.error);
  }

  /** Operatör pivotu (x,y): kutu merkezi − döndürülmüş bounds() ofseti. */
  function pivotOf(it) {
    const c = Math.cos(it.rot);
    const sn = Math.sin(it.rot);
    const { ox, oy } = it.offset;
    return { x: it.center.x - (ox * c - oy * sn), y: it.center.y - (ox * sn + oy * c) };
  }

  /** Döndürme tutamacında pointerdown → döndürme oturumu; ele alındıysa true. Tutamaç yoksa (bağlı/`edit.rotation` yok) oturum açılmaz. */
  function startRotate(ev) {
    const id = selection.get();
    if (id == null) return true;
    const it = editItem(id, deps());
    const key = it?.entry?.manifest?.edit?.rotation;
    if (!it || typeof key !== 'string' || lockedOf(it).has(key)) return true;
    const pt = screenPoint(ev);
    const w0 = toWorld(pt);
    if (!w0) return true;
    session = {
      kind: 'rotate',
      pointerId: ev.pointerId,
      id,
      startScreen: pt,
      // Açı operatörün (x,y) pivotundan ölçülür (kutu merkezi bounds() ofsetiyle kayık olabilir: it.center = pivot + R(rot)·(ox,oy))
      start: { center: pivotOf(it), startPoint: w0, deg: finite(it.node.params[key]) ? it.node.params[key] : 0 },
      shift: !!ev.shiftKey,
      key: null,
      moved: false,
    };
    try {
      target.setPointerCapture?.(ev.pointerId);
    } catch {
      /* yakalama yoksa pencere dışı sürükleme kaybolur; oturum yine çalışır */
    }
    return true;
  }

  /** Tutamaca çift tık → rotation 0 (tek komut, birleştirme anahtarı yok). Tutamaç üstü: olay hedefi ya da imleç tutamaç vuruş dairesinde. */
  function onDblClick(ev) {
    try {
      if (session) return;
      const id = selection.get();
      if (id == null) return;
      const it = editItem(id, deps());
      const key = it?.entry?.manifest?.edit?.rotation;
      if (!it || typeof key !== 'string' || lockedOf(it).has(key)) return;
      let onHandle = typeof ev.target?.closest === 'function' && ev.target.closest('.vp-edit-handle[data-handle="rotate"]') !== null;
      if (!onHandle) {
        const f = getFrame();
        const w = toWorld(screenPoint(ev));
        if (f && w) {
          const hp = rotateHandlePoint(it.center, it.bounds, it.rot, cfg.rotateHandleOffsetPx / (f.h / 2));
          onHandle = Math.hypot(w.x - hp.x, w.y - hp.y) * (f.h / 2) <= cfg.handleHitPx / 2;
        }
      }
      if (!onHandle || it.node.params[key] === 0) return;
      const r = dispatch({ type: 'node.setParams', id, values: { [key]: 0 } });
      if (r && r.ok === false) fail(r.error);
    } catch (err) {
      fail(err);
    }
  }

  /** Köşe tutamacında pointerdown → boyut oturumu; ele alındıysa true (isabet testi/seçim değişmez). */
  function startResize(ev, handleEl) {
    const handle = handleEl.getAttribute?.('data-handle');
    if (!HANDLE_SIGN[handle]) return false;
    const id = selection.get();
    if (id == null) return true;
    const it = editItem(id, deps());
    if (!it) return true;
    const pt = screenPoint(ev);
    const corner = nodeCorners(it.center, it.bounds, it.rot)[HANDLE_ORDER.indexOf(handle)];
    const w0 = toWorld(pt);
    session = {
      kind: 'resize',
      grab: w0 && corner ? { x: corner.x - w0.x, y: corner.y - w0.y } : null,
      pointerId: ev.pointerId,
      id,
      handle,
      startScreen: pt,
      start: { center: { ...it.center }, bounds: { ...it.bounds }, rot: it.rot, offset: { ...it.offset }, params: { ...it.node.params } },
      specs: it.entry.specs,
      shift: !!ev.shiftKey,
      key: null,
      moved: false,
    };
    try {
      target.setPointerCapture?.(ev.pointerId);
    } catch {
      /* yakalama yoksa pencere dışı sürükleme kaybolur; oturum yine çalışır */
    }
    return true;
  }

  function schedule() {
    if (rafHandle === null) rafHandle = raf(flush);
  }

  function onDown(ev) {
    try {
      if (ev.button !== 0 || ev.isPrimary === false || session) return;
      if (ev.ctrlKey && detectMac()) return; // Mac'te Ctrl+tık = sağ tık (bağlam menüsü), taşıma başlatmaz
      const handleEl = typeof ev.target?.closest === 'function' ? ev.target.closest('.vp-edit-handle[data-handle]') : null;
      if (handleEl && handleEl.getAttribute?.('data-handle') === 'rotate' && startRotate(ev)) return;
      if (handleEl && startResize(ev, handleEl)) return;
      if (isChromeTarget(ev.target)) return; // rozet/HUD/düğme tıklaması seçimi değiştirmez
      const pt = screenPoint(ev);
      const it = hitAt(pt);
      selection.set(it ? it.id : null);
      if (!it) return;
      const w = toWorld(pt);
      const locked = lockedOf(it);
      if (!w || fullyLocked(it, locked)) return;
      const pos = it.entry.manifest.edit.pos;
      session = {
        pointerId: ev.pointerId,
        id: it.id,
        startScreen: pt,
        startWorld: w,
        startPos: { x: it.node.params[pos[0]], y: it.node.params[pos[1]] },
        key: null,
        moved: false,
      };
      try {
        target.setPointerCapture?.(ev.pointerId);
      } catch {
        /* yakalama yoksa pencere dışı sürükleme kaybolur; oturum yine çalışır */
      }
    } catch (err) {
      fail(err);
    }
  }

  function onMove(ev) {
    if (session && ev.pointerId !== session.pointerId) return;
    pending = { clientX: ev.clientX, clientY: ev.clientY };
    if (session?.kind === 'resize' || session?.kind === 'rotate') session.shift = !!ev.shiftKey;
    schedule();
  }

  function onUp(ev) {
    if (!session || ev.pointerId !== session.pointerId) return;
    if (pending) {
      // son konum kaybolmasın: bekleyen kareyi hemen işle
      if (rafHandle !== null) caf(rafHandle);
      flush();
    }
    endSession();
    updateHover(screenPoint(ev));
  }

  /** Sağ tık (F19c C4): nesne üstünde o nesneyi seçer, boş alanda seçimi kaldırır; menü `o.onContextMenu`'da. Sistem menüsü yalnız bu durumda engellenir. */
  function onContextMenu(ev) {
    if (!o.onContextMenu || session || isChromeTarget(ev.target)) return;
    const it = hitAt(screenPoint(ev));
    ev.preventDefault();
    selection.set(it ? it.id : null);
    o.onContextMenu({ clientX: ev.clientX, clientY: ev.clientY, id: it ? it.id : null });
  }

  function onCancel(ev) {
    if (!session || ev.pointerId !== session.pointerId) return;
    pending = null;
    endSession();
    setHover(null);
  }

  function onLeave() {
    if (!session) {
      pending = null;
      setHover(null);
    }
  }

  const listeners = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onUp],
    ['pointercancel', onCancel],
    ['lostpointercapture', onCancel],
    ['pointerleave', onLeave],
    ['dblclick', onDblClick],
    ['contextmenu', onContextMenu],
  ];

  return {
    attach() {
      if (attached) return;
      attached = true;
      for (const [type, fn] of listeners) target.addEventListener(type, fn);
    },
    detach() {
      if (!attached) return;
      attached = false;
      for (const [type, fn] of listeners) target.removeEventListener(type, fn);
      if (rafHandle !== null) caf(rafHandle);
      rafHandle = null;
      pending = null;
      endSession();
      setHover(null);
    },
    isDragging: () => session !== null,
    /**
     * Yüzey içeriği görünümü (F20b2): kimlik verilince seçim/isabet/taşıma/ölçek yüzey en-boyuyla (`activeAspect`) ve yalnız o yüzeyin
     * nesneleri üzerinde çalışır; `null` → normal Düzenle (çıktı en-boyu, süzme yok). Sürüyen oturum kapanır, hover sıfırlanır.
     */
    setContentSurface(id) {
      const next = typeof id === 'string' && id !== '' ? id : null;
      if (next === contentSurface) return;
      contentSurface = next;
      pending = null;
      endSession();
      setHover(null);
    },
    contentSurface: () => contentSurface,
    /** Çerçeve/ızgara/bırakma için aktif en-boy (viewport `frameRect` ve `layer.update({ outAspect })` bunu kullanır). */
    activeAspect: aspectNow,
    /** İstemci noktasındaki nesne (fx sürükle-bırak hedefi, F19b2): `{ id, corners }` (dünya köşeleri) ya da null. */
    hitAtClient(clientX, clientY) {
      if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
      const it = hitAt(screenPoint({ clientX, clientY }));
      return it ? { id: it.id, corners: nodeCorners(it.center, it.bounds, it.rot) } : null;
    },
    selectionCorners: () => selectionCorners({ ...deps(), selection }),
    selectionRotate: () => selectionRotate({ ...deps(), selection }),
  };
}
