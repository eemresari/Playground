// workspace-model.js: çalışma alanı durumu v2 (F12b T1, ADR-0032). Saf, DOM'suz, dockview'suz (Vitest ile sınanır).
// Rail'in açık bölüm kümesi (Sahne / Kütüphane / Vision), sinyal şeridi açık/kapalı ve sahne modu burada tutulur;
// app.js (T3+) bunu dock boyutlarına ve düğmelerin `aria-pressed`/`aria-expanded` durumuna çevirir.
//
// Kalıcılık: kullanıcı ayarı `config.ui.layout.workspaceKey` (`playground.workspace`), `{ version, open, stripOpen, inspectorOpen? }` (inspectorOpen: açık Inspector grupları, eksik = ['temel']);
// dockview JSON'una girmez. Sahne modu KALICI DEĞİLDİR: açılışta her zaman kapalı, modda iken kayıt askıdadır.
// Sahne modunda durum donar: giriş açık bölümleri ve şeridi saklar, çıkış aynen geri verir (mod içi değişiklikler yok sayılır).
//
// Config (`config.ui.layout`): sections (bölüm kimlikleri + genişlikler), stripClosed, stripOpen, workspaceKey.

import { sceneGroupWidth } from './layout.js';

/** Kayıt biçimi sürümü (yalnız bu modülün kaydı; dock düzeni sürümünden bağımsız). */
export const WORKSPACE_VERSION = 1;

/** Varsayılan durum: yalnız Sahne bölümü açık, şerit açık. */
export function defaultWorkspace() {
  return { open: ['scene'], stripOpen: true };
}

/** Inspector parametre grupları (validate.js `group` alanı) ve varsayılan açık küme (F12c T4). */
export const INSPECTOR_GROUPS = ['temel', 'gelismis'];
export const DEFAULT_INSPECTOR_OPEN = ['temel'];

/** Grup açık mı? `inspectorOpen` eksikse varsayılan (yalnız Temel). Saf. */
export function foldOpen(ws, group) {
  return (Array.isArray(ws?.inspectorOpen) ? ws.inspectorOpen : DEFAULT_INSPECTOR_OPEN).includes(group);
}

/** Grubun açıklığını ayarlanmış yeni durumu döndürür (girdiyi değiştirmez). Saf. */
export function setFold(ws, group, open) {
  const cur = Array.isArray(ws?.inspectorOpen) ? ws.inspectorOpen : DEFAULT_INSPECTOR_OPEN;
  const next = INSPECTOR_GROUPS.filter((g) => (g === group ? !!open : cur.includes(g)));
  return { ...ws, inspectorOpen: next };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Kayıtlı değeri (nesne ya da JSON metni) durum nesnesine çevirir. Bozuk/eksik/bilinmeyen sürüm → varsayılan.
 * @param {unknown} raw
 * @param {{ sections: Record<string, number> }} cfg config.ui.layout
 * @returns {{ open: string[], stripOpen: boolean }}
 */
export function parseWorkspace(raw, cfg) {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return defaultWorkspace();
    }
  }
  if (!isObj(v) || v.version !== WORKSPACE_VERSION || !Array.isArray(v.open) || typeof v.stripOpen !== 'boolean') return defaultWorkspace();
  if (!v.open.every((id) => typeof id === 'string' && Object.hasOwn(cfg.sections, id))) return defaultWorkspace();
  const out = { open: [...new Set(v.open)], stripOpen: v.stripOpen };
  // Inspector katlama (F12c): isteğe bağlı alan; eksik/bozuksa yazılmaz (= varsayılan), WORKSPACE_VERSION değişmez.
  if (Array.isArray(v.inspectorOpen) && v.inspectorOpen.every((g) => INSPECTOR_GROUPS.includes(g))) out.inspectorOpen = [...new Set(v.inspectorOpen)];
  return out;
}

/**
 * Çalışma alanı modeli.
 * @param {{ sections: Record<string, number>, stripClosed: number, stripOpen: number, workspaceKey: string }} cfg config.ui.layout
 * @param {{ get(key: string): unknown, set(key: string, value: unknown): unknown, remove?(key: string): unknown } | null} [storage]
 *   platform.settings (enjekte edilir; yoksa kalıcılık kapalı)
 * @param {string[] | null} [available] oturumda bulunan bölüm kimlikleri (null = config'teki hepsi)
 */
export function createWorkspaceModel(cfg, storage = null, available = null) {
  // `available`: bu oturumda gerçekten bulunan bölümler (ör. Vision modeli yoksa 'vision' yok); kayıttaki olmayanlar yok sayılır.
  const ids = Object.keys(cfg.sections).filter((id) => !available || available.includes(id));
  const live = (open) => open.filter((id) => ids.includes(id));
  let state = parseWorkspace(storage?.get(cfg.workspaceKey) ?? null, cfg);
  let before = null; // sahne moduna girerken saklanan durum (null = mod kapalı)
  const subs = new Set();

  const emit = () => {
    for (const fn of subs) fn(api);
  };
  const persist = () => {
    if (before || !storage) return false; // sahne modu kalıcı değil
    const rec = { version: WORKSPACE_VERSION, open: [...state.open], stripOpen: state.stripOpen };
    if (state.inspectorOpen) rec.inspectorOpen = [...state.inspectorOpen];
    return storage.set(cfg.workspaceKey, rec) !== false;
  };
  const change = (next) => {
    if (before) return false; // mod içinde durum donar
    const same = next.stripOpen === state.stripOpen && next.open.length === state.open.length && next.open.every((id, i) => id === state.open[i]);
    if (same) return false;
    state = next;
    persist();
    emit();
    return true;
  };
  const ordered = (set) => ids.filter((id) => set.has(id)); // rail sırası = config sırası

  const api = {
    /** Kayıtlı bölümler (rail sırası). */
    sectionIds: () => [...ids],
    /** Açık bölümler (rail sırası). Sahne modunda da son kullanıcı durumunu verir. */
    openSections: () => ordered(new Set(live(state.open))),
    isOpen: (id) => ids.includes(id) && state.open.includes(id),
    open: (id) => ids.includes(id) && change({ ...state, open: ordered(new Set([...state.open, id])) }),
    close: (id) => change({ ...state, open: state.open.filter((x) => x !== id) }),
    toggle: (id) => (api.isOpen(id) ? api.close(id) : api.open(id)),
    /** Sol grubun genişliği (px): açık bölümlerin toplamı; sahne modunda ya da hepsi kapalıyken 0 (grup gizlenir). */
    leftWidth: () => (before ? 0 : sceneGroupWidth(live(state.open), cfg)),

    /** Inspector grubu açık mı (`temel|gelismis`; kayıt yoksa yalnız Temel). Operatörden bağımsız, grup adına göre. */
    isFoldOpen: (group) => foldOpen(state, group),
    /** Inspector grubunu aç/kapat ve kaydet. `emit` yok: yalnız Inspector'ı ilgilendirir (dock/rail yeniden hesaplanmaz). */
    setFold(group, open) {
      if (!INSPECTOR_GROUPS.includes(group) || foldOpen(state, group) === !!open) return false;
      state = setFold(state, group, open);
      persist();
      return true;
    },

    /** Şerit kullanıcı durumu (sahne modunda da son durum). */
    isStripOpen: () => state.stripOpen,
    setStrip: (open) => change({ ...state, stripOpen: !!open }),
    toggleStrip: () => api.setStrip(!state.stripOpen),
    /** Şerit yüksekliği (px): kapalı 32, açık 96; sahne modunda 0 (gizli). */
    stripHeight: () => (before ? 0 : state.stripOpen ? cfg.stripOpen : cfg.stripClosed),

    get sceneMode() {
      return before !== null;
    },
    /** Sahne moduna gir: açık bölümler + şerit saklanır. Zaten modda ise false. */
    enterSceneMode() {
      if (before) return false;
      before = { open: [...state.open], stripOpen: state.stripOpen };
      emit();
      return true;
    },
    /** Sahne modundan çık: girişteki durum aynen geri gelir. Modda değilse false. */
    exitSceneMode() {
      if (!before) return false;
      state = { ...state, open: before.open, stripOpen: before.stripOpen };
      before = null;
      emit();
      return true;
    },
    toggleSceneMode: () => (before ? api.exitSceneMode() : api.enterSceneMode()),

    /** Kayıtlı çalışma alanını temizler ve varsayılana döner (sahne modu kapanır). */
    reset() {
      before = null;
      state = defaultWorkspace();
      // platform.settings yalnız get/set sunar: remove yoksa null yazılır (parseWorkspace(null) → varsayılan).
      if (storage) (storage.remove ? storage.remove(cfg.workspaceKey) : storage.set(cfg.workspaceKey, null));
      emit();
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
  return api;
}
