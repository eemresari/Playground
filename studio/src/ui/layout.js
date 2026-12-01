// layout.js: dock düzeni (F6 T2), saf ve DOM'suz (Vitest ile sınanır). dockview-core'u içe aktarmaz; uygulamayı app.js
// yapar. Tasarım: Sahne görünümü A · Üç panel + Önizleme 1 · projektör kartı (docs/design/README.md):
//
//   ┌ sahne ┐┌──── onizleme ────┐┌ projektor ┐
//   │ 280px ││                  ││   360px   │
//   │       │├──── sinyaller ───┤├ inspector ┤
//   └───────┘└──────────────────┘└───────────┘
//
// Kalıcılık: kullanıcı ayarı (platform.settings; proje dosyası değil, ADR-0017 §1) `{ version, dock }`; `dock`
// dockview `toJSON()` çıktısıdır. Bozuk/eski/eksik kayıt → varsayılan düzen (çağıran tek uyarı yazar).
//
// Config (`config.ui.layout`, T6 src/config.js'e taşır):
//   storageKey, version, leftWidth, rightWidth, minLeft, minRight, signalsHeight, projectorHeight, saveDelayMs, gap

/** Dockview panel kimlikleri (seçici sözleşmesi, F6-plan §1). Bileşen adı kimlikle aynıdır. */
export const PANEL_IDS = Object.freeze(['sahne', 'onizleme', 'sinyaller', 'projektor', 'inspector']);

/** Çekirdek paneller: kapatılamaz, düzende her biri tam bir kez bulunmalı. F6a'da tüm paneller çekirdek. */
export const CORE_PANELS = PANEL_IDS;

/** Dock sekme başlıkları. */
export const PANEL_TITLES = Object.freeze({
  sahne: 'Sahne',
  onizleme: 'Önizleme',
  sinyaller: 'Sinyaller',
  projektor: 'Projektör',
  inspector: 'Inspector',
});

/** WebGPU canvas'ını taşıyan panel: gizlenince DOM'dan çıkmaz (ADR-0015, T0 spike B). */
const ALWAYS_RENDERED = new Set(['onizleme']);

/** İç içe düzen yürüyüşünün derinlik ve yaprak sınırı (bozuk/kötü niyetli kayıtta doğrusal kalsın). */
const MAX_DEPTH = 32;
const MAX_LEAVES = 64;

/**
 * Varsayılan düzenin kurulum planı: `addPanel` seçenekleri sırayla, ardından grup boyutları. Sıra önemlidir:
 * her `position.referencePanel` önceden eklenmiş olmalı.
 * @param {{ leftWidth: number, rightWidth: number, minLeft: number, minRight: number, signalsHeight: number,
 *   projectorHeight: number }} cfg config.ui.layout
 * @returns {{ panels: object[], sizes: { panel: string, width?: number, height?: number }[] }}
 */
export function defaultLayoutPlan(cfg) {
  const panel = (id, extra = {}) => ({
    id,
    component: id,
    title: PANEL_TITLES[id],
    ...(ALWAYS_RENDERED.has(id) ? { renderer: 'always' } : {}),
    ...extra,
  });
  return {
    panels: [
      panel('onizleme'),
      panel('sahne', { position: { referencePanel: 'onizleme', direction: 'left' }, initialWidth: cfg.leftWidth, minimumWidth: cfg.minLeft }),
      panel('projektor', { position: { referencePanel: 'onizleme', direction: 'right' }, initialWidth: cfg.rightWidth, minimumWidth: cfg.minRight }),
      panel('inspector', { position: { referencePanel: 'projektor', direction: 'below' }, minimumWidth: cfg.minRight }),
      panel('sinyaller', { position: { referencePanel: 'onizleme', direction: 'below' }, initialHeight: cfg.signalsHeight }),
    ],
    // addPanel'in initial* değerleri sonraki bölünmelerde kayabilir; kurulumdan sonra grup boyutları kesinleştirilir.
    sizes: [
      { panel: 'sahne', width: cfg.leftWidth },
      { panel: 'projektor', width: cfg.rightWidth },
      { panel: 'projektor', height: cfg.projectorHeight },
      { panel: 'sinyaller', height: cfg.signalsHeight },
    ],
  };
}

/**
 * Kalıcı kayıt zarfı. `pins`: sabitlenen grup kutularının boyutu (px; pinTargets anahtarları). dockview'un kendi
 * boyutları kapsayıcı boyutuna göre oranlandığından yenilemede birkaç px kayabilir; açılışta bunlar yeniden uygulanır.
 */
export function wrapLayout(dock, cfg, pins) {
  const pinned = sanitizePins(pins);
  return pinned ? { version: cfg.version, dock, pins: pinned } : { version: cfg.version, dock };
}

/** Sabitlenen boyutlar: sol sütun genişliği, sağ sütun genişliği, projektör kartı yüksekliği, şerit yüksekliği. */
export const PIN_KEYS = Object.freeze(['sahne.width', 'projektor.width', 'projektor.height', 'sinyaller.height']);

/** Kayıttaki `pins`: yalnız bilinen anahtar ve sonlu pozitif sayı; hiçbiri yoksa null. */
export function sanitizePins(raw) {
  if (!isObj(raw)) return null;
  const out = {};
  for (const k of PIN_KEYS) if (typeof raw[k] === 'number' && Number.isFinite(raw[k]) && raw[k] > 0) out[k] = raw[k];
  return Object.keys(out).length ? out : null;
}

/** Varsayılan düzenin sabit boyutları (config.ui.layout). */
export function defaultPins(cfg) {
  return {
    'sahne.width': cfg.leftWidth,
    'projektor.width': cfg.rightWidth,
    'projektor.height': cfg.projectorHeight,
    'sinyaller.height': cfg.signalsHeight,
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Izgara ağacındaki grupların panel listelerini toplar (`views`). Biçim bozuksa null.
 * @returns {string[][] | null}
 */
function collectGridViews(node, out, depth = 0) {
  if (!isObj(node) || depth > MAX_DEPTH || out.length > MAX_LEAVES) return null;
  if (node.type === 'leaf') {
    if (!isObj(node.data) || !Array.isArray(node.data.views)) return null;
    out.push(node.data.views);
    return out;
  }
  if (node.type === 'branch') {
    if (!Array.isArray(node.data)) return null;
    for (const child of node.data) if (!collectGridViews(child, out, depth + 1)) return null;
    return out;
  }
  return null;
}

/**
 * Kayıtlı düzeni doğrular: sürüm, dockview biçiminin iskeleti, yalnız bilinen panel kimlikleri, her çekirdek panel
 * ızgarada ya da kayan grupta tam bir kez. Açılır (popout) ve kenar (edge) grupları F6a'da yok → geçersiz.
 * @param {unknown} raw platform.settings'ten gelen değer (nesne) ya da JSON metni
 * @param {{ version: number }} cfg config.ui.layout
 * @returns {{ ok: true, layout: { version: number, dock: object } } | { ok: false, reason: string }}
 */
export function validateLayout(raw, cfg) {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return { ok: false, reason: 'JSON değil' };
    }
  }
  if (!isObj(value)) return { ok: false, reason: 'biçim geçersiz' };
  if (value.version !== cfg.version) return { ok: false, reason: `sürüm ${String(value.version)} (beklenen ${cfg.version})` };
  const dock = value.dock;
  if (!isObj(dock) || !isObj(dock.grid) || !isObj(dock.grid.root) || !isObj(dock.panels)) {
    return { ok: false, reason: 'dock biçimi geçersiz' };
  }
  if (Array.isArray(dock.popoutGroups) && dock.popoutGroups.length) return { ok: false, reason: 'açılır pencere grubu desteklenmiyor' };
  if (dock.edgeGroups !== undefined && !(isObj(dock.edgeGroups) && Object.keys(dock.edgeGroups).length === 0)) {
    return { ok: false, reason: 'kenar grubu desteklenmiyor' };
  }

  for (const [id, p] of Object.entries(dock.panels)) {
    if (!PANEL_IDS.includes(id)) return { ok: false, reason: `bilinmeyen panel: ${id}` };
    if (!isObj(p) || p.id !== id) return { ok: false, reason: `panel kaydı geçersiz: ${id}` };
    if (p.contentComponent !== undefined && p.contentComponent !== id) return { ok: false, reason: `panel bileşeni geçersiz: ${id}` };
  }

  const groups = collectGridViews(dock.grid.root, []);
  if (!groups) return { ok: false, reason: 'ızgara biçimi geçersiz' };
  if (dock.floatingGroups !== undefined) {
    if (!Array.isArray(dock.floatingGroups)) return { ok: false, reason: 'kayan grup biçimi geçersiz' };
    for (const f of dock.floatingGroups) {
      if (!isObj(f)) return { ok: false, reason: 'kayan grup biçimi geçersiz' };
      if (isObj(f.data)) {
        if (!Array.isArray(f.data.views)) return { ok: false, reason: 'kayan grup biçimi geçersiz' };
        groups.push(f.data.views);
      } else if (isObj(f.grid)) {
        if (!collectGridViews(f.grid.root, groups)) return { ok: false, reason: 'kayan grup biçimi geçersiz' };
      } else return { ok: false, reason: 'kayan grup biçimi geçersiz' };
    }
  }

  const seen = new Map();
  for (const views of groups) {
    for (const v of views) {
      if (!Object.hasOwn(dock.panels, v)) return { ok: false, reason: `grupta kayıtsız panel: ${String(v)}` };
      seen.set(v, (seen.get(v) ?? 0) + 1);
    }
  }
  for (const id of CORE_PANELS) {
    const n = seen.get(id) ?? 0;
    if (n === 0) return { ok: false, reason: `eksik çekirdek panel: ${id}` };
    if (n > 1) return { ok: false, reason: `panel birden çok kez: ${id}` };
  }
  return { ok: true, layout: value };
}

/**
 * Kayıtlı düzeni okur. Kayıt yoksa `{ layout: null, warning: null }`; geçersizse `{ layout: null, warning }`.
 * @param {{ get(key: string): unknown }} settings platform.settings
 * @param {{ storageKey: string, version: number }} cfg config.ui.layout
 */
export function loadLayout(settings, cfg) {
  const raw = settings?.get(cfg.storageKey) ?? null;
  if (raw === null) return { layout: null, warning: null };
  const v = validateLayout(raw, cfg);
  return v.ok ? { layout: v.layout, warning: null } : { layout: null, warning: `kayıtlı panel düzeni yok sayıldı (${v.reason})` };
}

/**
 * Düzeni kullanıcı ayarına yazar.
 * @param {{ set(key: string, value: unknown): boolean }} settings platform.settings
 * @param {{ storageKey: string, version: number }} cfg config.ui.layout
 * @param {object} dock dockview toJSON()
 * @param {Record<string, number>} [pins] sabit grup kutusu boyutları (wrapLayout)
 * @returns {boolean}
 */
export function saveLayout(settings, cfg, dock, pins) {
  return settings ? settings.set(cfg.storageKey, wrapLayout(dock, cfg, pins)) !== false : false;
}
