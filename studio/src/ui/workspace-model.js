// workspace-model.js: çalışma alanı durumu v3 (F14b, ADR-0035). Saf, DOM'suz, dockview'suz (Vitest ile sınanır).
// Sütundaki açık bölüm (tek: Sahne / Kütüphane / Vision), sinyal şeridi açık/kapalı, panel düzeni durumu
// (ui/panel-layout-model.js: taraf, genişlik, gizli, hazır düzen, şerit görünürlüğü) ve sahne modu burada tutulur;
// app.js (B3b) bunu dock boyutlarına ve düğmelerin `aria-pressed` durumuna çevirir.
//
// Kalıcılık: kullanıcı ayarı `config.ui.layout.workspaceKey` (`playground.workspace`),
// `{ version: 2, section, stripOpen, panel, inspectorOpen? }` (panel: serializePanelState; inspectorOpen: açık Inspector
// grupları, eksik = ['temel']); dockview JSON'una girmez. v1 kayıt (açık bölüm kümesi) SESSİZ varsayılandır.
// Sahne modu KALICI DEĞİLDİR: açılışta her zaman kapalı, modda iken kayıt askıdadır.
// Sahne modunda durum donar: giriş bölümü, şeridi ve panel durumunu saklar, çıkış aynen geri verir (mod içi değişiklikler yok sayılır).
//
// Config (`config.ui.layout`): stripClosed, stripOpen, workspaceKey (+ panel: panel-layout-model.js).

import { defaultPanelState, parsePanelState, serializePanelState } from './panel-layout-model.js';

/** Kayıt biçimi sürümü (yalnız bu modülün kaydı; dock düzeni sürümünden bağımsız). */
export const WORKSPACE_VERSION = 2;

/** Sütun bölümleri (Sahne panelinin başlığındaki segment sırası). Aynı anda tek bölüm açık. */
export const SECTION_IDS = Object.freeze(['scene', 'library', 'vision']);

/** Varsayılan durum: Sahne bölümü, şerit açık, Dengeli panel. */
export function defaultWorkspace() {
  return { section: 'scene', stripOpen: true, panel: defaultPanelState() };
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
 * Kayıtlı değeri (nesne ya da JSON metni) durum nesnesine çevirir. Bozuk/eksik/bilinmeyen sürüm (v1 dahil) → varsayılan.
 * `panel` alanı alan alan düzeltilir (parsePanelState); eksikse varsayılan panel.
 * @param {unknown} raw
 * @returns {{ section: string, stripOpen: boolean, panel: object, inspectorOpen?: string[] }}
 */
export function parseWorkspace(raw) {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return defaultWorkspace();
    }
  }
  if (!isObj(v) || v.version !== WORKSPACE_VERSION || !SECTION_IDS.includes(v.section) || typeof v.stripOpen !== 'boolean') return defaultWorkspace();
  const out = { section: v.section, stripOpen: v.stripOpen, panel: parsePanelState(v.panel) };
  // Inspector katlama (F12c): isteğe bağlı alan; eksik/bozuksa yazılmaz (= varsayılan).
  if (Array.isArray(v.inspectorOpen) && v.inspectorOpen.every((g) => INSPECTOR_GROUPS.includes(g))) out.inspectorOpen = [...new Set(v.inspectorOpen)];
  return out;
}

/**
 * Çalışma alanı modeli.
 * @param {{ stripClosed: number, stripOpen: number, workspaceKey: string }} cfg config.ui.layout
 * @param {{ get(key: string): unknown, set(key: string, value: unknown): unknown, remove?(key: string): unknown } | null} [storage]
 *   platform.settings (enjekte edilir; yoksa kalıcılık kapalı)
 * @param {string[] | null} [available] oturumda bulunan bölüm kimlikleri (null = hepsi)
 */
export function createWorkspaceModel(cfg, storage = null, available = null) {
  // `available`: bu oturumda gerçekten bulunan bölümler (ör. Vision modeli yoksa 'vision' yok); kayıttaki olmayan bölüm 'scene'e düşer.
  const ids = SECTION_IDS.filter((id) => !available || available.includes(id));
  let state = parseWorkspace(storage?.get(cfg.workspaceKey) ?? null);
  let before = null; // sahne moduna girerken saklanan durum (null = mod kapalı)
  const subs = new Set();

  const emit = () => {
    for (const fn of subs) fn(api);
  };
  const persist = () => {
    if (before || !storage) return false; // sahne modu kalıcı değil
    const rec = { version: WORKSPACE_VERSION, section: state.section, stripOpen: state.stripOpen, panel: serializePanelState(state.panel) };
    if (state.inspectorOpen) rec.inspectorOpen = [...state.inspectorOpen];
    return storage.set(cfg.workspaceKey, rec) !== false;
  };
  const samePanel = (a, b) => a.side === b.side && a.width === b.width && a.hidden === b.hidden && a.strip === b.strip;
  const change = (next) => {
    if (before) return false; // mod içinde durum donar
    const same = next.stripOpen === state.stripOpen && next.section === state.section && samePanel(next.panel, state.panel);
    if (same) return false;
    state = next;
    persist();
    emit();
    return true;
  };

  const api = {
    /** Kayıtlı bölümler (segment sırası). */
    sectionIds: () => [...ids],
    /** Açık bölüm (tek). Sahne modunda da son kullanıcı durumunu verir; oturumda olmayan bölüm 'scene' görünür. */
    section: () => (ids.includes(state.section) ? state.section : 'scene'),
    /** Bölümü açar (öncekini kapatır). Bilinmeyen/oturumda olmayan bölüm ya da zaten açıksa false. */
    setSection: (id) => ids.includes(id) && change({ ...state, section: id }),

    /** Panel düzeni durumu (taraf, genişlik, gizli, hazır düzen, şerit görünürlüğü; panel-layout-model.js). Sahne modunda da son durum. */
    panel: () => state.panel,
    /** Panel durumunu yazar (çağıran panel-layout-model fonksiyonlarıyla üretir) ve kaydeder. Sahne modunda ya da değişmediyse false. */
    setPanel: (next) => change({ ...state, panel: next }),

    /** Inspector grubu açık mı (`temel|gelismis`; kayıt yoksa yalnız Temel). Operatörden bağımsız, grup adına göre. */
    isFoldOpen: (group) => foldOpen(state, group),
    /** Inspector grubunu aç/kapat ve kaydet. `emit` yok: yalnız Inspector'ı ilgilendirir (dock yeniden hesaplanmaz). */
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
    /** Şerit yüksekliği (px): kapalı `stripClosed`, açık `stripOpen`; sahne modunda 0 (gizli). Panel `strip` (görünürlük) uygulayan koda aittir. */
    stripHeight: () => (before ? 0 : state.stripOpen ? cfg.stripOpen : cfg.stripClosed),

    get sceneMode() {
      return before !== null;
    },
    /** Sahne moduna gir: bölüm, şerit ve panel durumu saklanır. Zaten modda ise false. */
    enterSceneMode() {
      if (before) return false;
      before = { section: state.section, stripOpen: state.stripOpen, panel: state.panel };
      emit();
      return true;
    },
    /** Sahne modundan çık: girişteki durum aynen geri gelir. Modda değilse false. */
    exitSceneMode() {
      if (!before) return false;
      state = { ...state, ...before };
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
