// layout.js: dock düzeni v3 (F14b, ADR-0035), saf ve DOM'suz (Vitest ile sınanır). dockview-core'u içe aktarmaz;
// uygulamayı app.js yapar. Rail yok; projektör kartı dock'ta değil, üst çubuktaki çipin kartında.
//
//   ┌──── onizleme ────┐┌ sahne (üst) ┐   side='right' (varsayılan); 'left' sütunu önizlemenin soluna alır
//   │                  ││  Sahne /    │   sütun genişliği 260-480 (config.ui.layout.panel), iki grup aynı genişliği paylaşır
//   ├──── sinyaller ───┤├ inspector ──┤   sinyaller: önizlemenin altı (kapalı 34 / açık stripOpen)
//   └──────────────────┘└─────────────┘
//
// Kalıcılık: kullanıcı ayarı (platform.settings; proje dosyası değil, ADR-0017 §1) `{ version, dock, pins }`; `dock` dockview
// `toJSON()` çıktısıdır. Sürüm farkı (v1/v2 → v3) SESSİZ varsayılan düzendir (uyarı yok); yalnız bozuk/eksik kayıt uyarı yazar.
// Çalışma alanı durumu (bölüm, şerit, panel durumu) ayrı ayardır: ui/workspace-model.js, ui/panel-layout-model.js.
//
// dockview-core 8.11.0 (T1 + F14b B1 spike): `hideHeader` yalnız GroupOptions'ta; yol: `panel.group.header.hidden = true`.
// `setSize` ve kısıtlar gap payını (gap/2) içerir: sütun kısıtı kutuya +`panel.constraintPad` ile verilir (260/480 kutu için 263/483).
// Doğrudan grup taşıma dikey oranı korumaz: taraf değişimi `dock.clear()` + `defaultLayoutPlan({side})` + boyutların yeniden yazımı.
// `fromJSON`/`clear` sonrası `dock.layout(w, h, true)` zorunlu (B1 sonucu; F14-plan.md).
//
// Config (`config.ui.layout`): storageKey, version, stripClosed, stripOpen, workspaceKey, saveDelayMs, gap, pinMaxTries,
//   pinTolerancePx, panel { minWidth, maxWidth, defaultWidth, defaultSide, sceneHeight, constraintPad, presets }

/** Dockview panel kimlikleri (seçici sözleşmesi, F6-plan §1). Bileşen adı kimlikle aynıdır. */
export const PANEL_IDS = Object.freeze(['sahne', 'onizleme', 'sinyaller', 'inspector']);

/** Çekirdek paneller: kapatılamaz, düzende her biri tam bir kez bulunmalı. Tüm paneller çekirdek. */
export const CORE_PANELS = PANEL_IDS;

/** Dock sekme başlıkları. */
export const PANEL_TITLES = Object.freeze({
  sahne: 'Sahne',
  onizleme: 'Önizleme',
  sinyaller: 'Sinyaller',
  inspector: 'Inspector',
});

/** WebGPU canvas'ını taşıyan panel: gizlenince DOM'dan çıkmaz (ADR-0015, T0 spike B). */
const ALWAYS_RENDERED = new Set(['onizleme']);

/** İç içe düzen yürüyüşünün derinlik ve yaprak sınırı (bozuk/kötü niyetli kayıtta doğrusal kalsın). */
const MAX_DEPTH = 32;
const MAX_LEAVES = 64;

/**
 * Sütun grupları için genişlik kısıtı (dockview kutu +gap/2 payı dahil). `addPanel`/`setConstraints` seçenekleri.
 * @param {{ panel: { minWidth: number, maxWidth: number, constraintPad: number } }} cfg config.ui.layout
 */
export function columnConstraints(cfg) {
  const { minWidth, maxWidth, constraintPad } = cfg.panel;
  return { minimumWidth: minWidth + constraintPad, maximumWidth: maxWidth + constraintPad };
}

/**
 * Varsayılan düzenin kurulum planı: `addPanel` seçenekleri sırayla, ardından grup boyutları (kutu, px). Sıra önemlidir:
 * her `position.referencePanel` önceden eklenmiş olmalı. Ağaç: önizleme | [sahne / inspector] (sütun `side` tarafında),
 * sinyaller önizlemenin altında. Gizli sütun (`hidden`) planı değiştirmez; gizleme uygulayan koda aittir.
 * @param {{ stripOpen: number, panel: { minWidth: number, maxWidth: number, defaultWidth: number, defaultSide: string,
 *   sceneHeight: number, constraintPad: number } }} cfg config.ui.layout
 * @param {{ side?: 'right'|'left', width?: number }} [panelState] ui/panel-layout-model.js durumu (yoksa config varsayılanı)
 * @returns {{ panels: object[], sizes: { panel: string, width?: number, height?: number }[] }}
 */
export function defaultLayoutPlan(cfg, panelState) {
  const side = (panelState?.side ?? cfg.panel.defaultSide) === 'left' ? 'left' : 'right';
  const width = panelState?.width ?? cfg.panel.defaultWidth;
  const column = columnConstraints(cfg);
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
      panel('sahne', { position: { referencePanel: 'onizleme', direction: side }, initialWidth: width, initialHeight: cfg.panel.sceneHeight, ...column }),
      panel('inspector', { position: { referencePanel: 'sahne', direction: 'below' }, ...column }),
      panel('sinyaller', { position: { referencePanel: 'onizleme', direction: 'below' }, initialHeight: cfg.stripOpen }),
    ],
    // addPanel'in initial* değerleri sonraki bölünmelerde kayabilir; kurulumdan sonra grup boyutları kesinleştirilir.
    // Sütun genişliği iki grupta ortak: `sahne.api.setSize({ width })` ikisini birden taşır (B1).
    sizes: [
      { panel: 'sahne', width },
      { panel: 'sahne', height: cfg.panel.sceneHeight },
      { panel: 'sinyaller', height: cfg.stripOpen },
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

/**
 * Sabitlenen boyutlar: sütun genişliği (iki grup ortak; `sahne` grubu taşır), Sahne grubunun yüksekliği (Sahne/Inspector
 * sınırı), şerit yüksekliği. Anahtar = `<panel kimliği>.<eksen>` (`pinGroup` ilk parçayı panel olarak çözer).
 */
export const PIN_KEYS = Object.freeze(['sahne.width', 'sahne.height', 'sinyaller.height']);

/** Kayıttaki `pins`: yalnız bilinen anahtar ve sonlu pozitif sayı; hiçbiri yoksa null. */
export function sanitizePins(raw) {
  if (!isObj(raw)) return null;
  const out = {};
  for (const k of PIN_KEYS) if (typeof raw[k] === 'number' && Number.isFinite(raw[k]) && raw[k] > 0) out[k] = raw[k];
  return Object.keys(out).length ? out : null;
}

/** Varsayılan düzenin sabit boyutları (config.ui.layout; genişlik panel durumundan, yoksa config varsayılanı). */
export function defaultPins(cfg, panelState) {
  return {
    'sahne.width': panelState?.width ?? cfg.panel.defaultWidth,
    'sahne.height': cfg.panel.sceneHeight,
    'sinyaller.height': cfg.stripOpen,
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
 * @returns {{ ok: true, layout: { version: number, dock: object } } | { ok: false, reason: string, silent?: boolean }}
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
  if (value.version !== cfg.version) {
    // Geçerli bir eski/yeni sürüm sayısı beklenen bir geçiştir (v1/v2 → v3): sessiz varsayılan; sayı değilse bozuk kayıttır.
    const known = Number.isInteger(value.version) && value.version > 0;
    return { ok: false, reason: `sürüm ${String(value.version)} (beklenen ${cfg.version})`, ...(known ? { silent: true } : {}) };
  }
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
 * Kayıtlı düzeni okur. Kayıt yoksa ya da sürüm farklıysa `{ layout: null, warning: null }`
 * (sessiz varsayılan); bozuk/eksik kayıtta `{ layout: null, warning }`.
 * @param {{ get(key: string): unknown }} settings platform.settings
 * @param {{ storageKey: string, version: number }} cfg config.ui.layout
 */
export function loadLayout(settings, cfg) {
  const raw = settings?.get(cfg.storageKey) ?? null;
  if (raw === null) return { layout: null, warning: null };
  const v = validateLayout(raw, cfg);
  if (v.ok) return { layout: v.layout, warning: null };
  return { layout: null, warning: v.silent ? null : `kayıtlı panel düzeni yok sayıldı (${v.reason})` };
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
