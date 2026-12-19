// vision-model.js: Vision katman modeli, TEK KAYNAK (F8b1; plan kararı 5). Saf: DOM/three/GPU yok, Vitest ile sınanır.
// Önizleme (core/render/preview.js'e giden durum), 2B overlay, Vision paneli ve Inspector aynı modeli okur/yazar.
//
// Durum: katman başına { visible, opacity }; `scope` (hepsi|secili|cikti), `selected` (katman kimliği | null), `view`
// (simulation|mask|align|output; OTURUM durumu, kalıcı değil), `mirror`, `layout`, maske parametreleri (emaAlpha, invert).
// Kalıcı (settings `config.ui.vision.settingsKey`; proje dosyası ve geri al geçmişi DIŞI):
//   { version, layout, mirror, scope, layers: { [id]: { visible, opacity } }, mask: { emaAlpha, invert }, editCamera? }
// `editCamera` (F9b-3, ADR-0029): Düzenle görünümünde kamera katmanı açık mı; görünüm-yerel, `layers.kamera`dan bağımsız. Düzenle'de
// `layer('kamera').visible`, `setVisible('kamera')`, `toggleIndex(0)` ve `visibility()` bunu okur/yazar; diğer görünümlerde `layers.kamera`.
// Kayıtta yoksa (eski kayıt) varsayılan `config.ui.edit.cameraDefault`, uyarı yok; sürüm artmaz.
// `yuzKoruma` (göz güvenliği, ADR-0006/0022) KİLİTLİDİR: her zaman görünür, kapatılamaz, ne yazılır ne serileştirilir.
// Seçim karşılıklı dışlaması (katman ↔ düğüm) modelde DEĞİL, çağıranda (Vision paneli: `selected` değişince node seçimi
// boşaltılır, node seçilince `select(null)`).

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);

/**
 * Bir katmanın bu karede çizilip çizilmeyeceği (saf). Görünüm ve kapsam kuralları:
 *  - `yuzKoruma`: her görünümde ve kapsamda `true` (kilitli).
 *  - `kamera`: kamera tabanlı görünümlerde (simulation, mask, align); `output`'ta `false` (Çıktı kamerasızdır).
 *  - `maske`: yalnız `mask` görünümü (maske tonu GPU'da; diğer görünümlerde çizilmez).
 *  - `kirpma, kenar, iskelet, el`: 2B overlay; her görünümde (kullanıcı görünürlüğü ve kapsama bağlı).
 *  - `sahne`: program çıktısı; `view` ve `scope` etkilemez (yalnız kullanıcı görünürlüğü; Çıktı görünümünde zaten tek çizilen).
 *  - kapsam `hepsi`: kullanıcı görünürlüğü; `secili`: yalnız seçili katman (seçim yoksa yalnız yuzKoruma);
 *    `cikti`: yalnız çıktıya giren katman = yalnız yuzKoruma (kamera/maske/iskelet gibi yardımcılar gizlenir).
 * @param {string} view @param {string} scope @param {string|null} selected
 * @param {Record<string, { visible: boolean }>} state  katman kimliği → durum
 * @param {readonly { id: string, locked?: boolean }[]} layerDefs
 * @returns {Record<string, boolean>}
 */
export function layerVisibility(view, scope, selected, state, layerDefs) {
  const out = {};
  for (const def of layerDefs) {
    const id = def.id;
    if (def.locked) {
      out[id] = true;
      continue;
    }
    let on = Boolean(state[id]?.visible);
    if (id === 'sahne') {
      out[id] = on; // program çıktısı: görünüm ve kapsamdan bağımsız, yalnız kullanıcı görünürlüğü (F9b-1)
      continue;
    }
    if (id === 'kamera' && (view === 'output' || view === 'surfaces')) on = false;
    if (id === 'maske' && view !== 'mask') on = false;
    if (scope === 'secili' && id !== selected) on = false;
    if (scope === 'cikti') on = false;
    out[id] = on;
  }
  return out;
}

/**
 * Kayıt değerini doğrular ve temizler (saf). Sürüm/biçim bozuksa `null` (çağıran varsayılan + tek uyarı verir).
 * Bilinmeyen/kilitli katman ve geçersiz değerler atılır; her alan ayrı onarılır.
 * @param {any} raw @param {object} cfg  `config.ui.vision`
 * @returns {null | { layout: string|null, mirror: boolean|null, scope: string|null, layers: Record<string, {visible?: boolean, opacity?: number}>,
 *   mask: { emaAlpha?: number, invert?: boolean } }}
 */
export function parseStored(raw, cfg) {
  if (!isObj(raw) || raw.version !== cfg.version) return null;
  const layers = {};
  if (isObj(raw.layers)) {
    for (const def of cfg.layers) {
      if (def.locked) continue; // yuzKoruma kayıttan okunmaz
      const s = raw.layers[def.id];
      if (!isObj(s)) continue;
      const e = {};
      if (typeof s.visible === 'boolean') e.visible = s.visible;
      if (typeof s.opacity === 'number' && Number.isFinite(s.opacity)) e.opacity = clamp(s.opacity, 0, 1);
      layers[def.id] = e;
    }
  }
  const mask = {};
  if (isObj(raw.mask)) {
    if (typeof raw.mask.emaAlpha === 'number' && Number.isFinite(raw.mask.emaAlpha)) mask.emaAlpha = clamp(raw.mask.emaAlpha, cfg.mask.emaMin, cfg.mask.emaMax);
    if (typeof raw.mask.invert === 'boolean') mask.invert = raw.mask.invert;
  }
  const layoutOk = typeof raw.layout === 'string' && cfg.layouts.some((l) => l.id === raw.layout && l.available);
  return {
    layout: layoutOk ? raw.layout : null,
    mirror: typeof raw.mirror === 'boolean' ? raw.mirror : null,
    scope: cfg.scopes.includes(raw.scope) ? raw.scope : null,
    layers,
    mask,
    editCamera: typeof raw.editCamera === 'boolean' ? raw.editCamera : null,
  };
}

/**
 * @param {object} o
 * @param {{ get(k: string): any, set(k: string, v: any): any } | null} [o.settings]  platform.settings (yoksa kalıcılık yok)
 * @param {object} o.config  tam config (ui.vision, ui.preview, mask)
 * @param {(key: 'emaAlpha'|'invert', value: number|boolean) => void} [o.onMask]  maske parametresi değişince (main: mask.emaAlpha/invert yazar)
 * @param {Console} [o.console]
 */
export function createVisionModel({ settings = null, config, onMask = () => {}, console: out = globalThis.console }) {
  const cfg = config.ui.vision;
  const pcfg = config.ui.preview;
  const defs = Object.freeze(cfg.layers.map((l) => Object.freeze({ ...l })));
  const byId = new Map(defs.map((d) => [d.id, d]));
  const toggleable = defs.filter((d) => !d.locked); // Shift+1..N sırası (Kamera…El = 0..5, Sahne = 6)
  const maskDefaults = Object.freeze({ emaAlpha: config.mask.emaAlpha, invert: config.mask.invert });

  const st = {
    view: pcfg.defaultView,
    mirror: pcfg.mirrorDefault,
    scope: cfg.scopes[0],
    selected: /** @type {string|null} */ (null),
    layout: cfg.defaultLayout,
    layers: Object.fromEntries(defs.map((d) => [d.id, { visible: true, opacity: d.opacity }])),
    mask: { ...maskDefaults },
    editCamera: Boolean(config.ui.edit?.cameraDefault), // Düzenle'ye özgü kamera görünürlüğü (F9b-3)
  };
  /** Bu katmanın bu görünümde etkin görünürlüğü: Düzenle'de kamera `editCamera`, aksi hâlde katman durumu. */
  const visibleOf = (id) => (id === 'kamera' && st.view === 'edit' ? st.editCamera : st.layers[id].visible);
  /** Katman durumu (layerVisibility girdisi); Düzenle'de kamera görünürlüğü `editCamera` ile değiştirilir. */
  const effectiveLayers = () => (st.view === 'edit' && st.layers.kamera ? { ...st.layers, kamera: { ...st.layers.kamera, visible: st.editCamera } } : st.layers);
  /** Katman görünürlüğünü yaz (Düzenle'de kamera → editCamera). */
  const writeVisible = (id, on) => {
    if (id === 'kamera' && st.view === 'edit') st.editCamera = on;
    else st.layers[id].visible = on;
  };

  // ---- yükleme ----
  let stored = null;
  try {
    stored = settings?.get(cfg.settingsKey) ?? null;
  } catch {
    stored = null;
  }
  if (stored !== null) {
    const p = parseStored(stored, cfg);
    if (!p) out?.warn?.(`[studio] Vision ayarı sürümü/biçimi geçersiz, varsayılan kullanıldı: ${cfg.settingsKey}`);
    else {
      if (p.layout) st.layout = p.layout;
      if (p.mirror !== null) st.mirror = p.mirror;
      if (p.scope) st.scope = p.scope;
      if (p.editCamera !== null) st.editCamera = p.editCamera;
      for (const [id, e] of Object.entries(p.layers)) Object.assign(st.layers[id], e);
      if (p.mask.emaAlpha !== undefined && p.mask.emaAlpha !== st.mask.emaAlpha) {
        st.mask.emaAlpha = p.mask.emaAlpha;
        onMask('emaAlpha', p.mask.emaAlpha);
      }
      if (p.mask.invert !== undefined && p.mask.invert !== st.mask.invert) {
        st.mask.invert = p.mask.invert;
        onMask('invert', p.mask.invert);
      }
    }
  }

  const subs = new Set();

  /** Kalıcı biçim (yuzKoruma YOK). */
  const serialize = () => ({
    version: cfg.version,
    layout: st.layout,
    mirror: st.mirror,
    scope: st.scope,
    layers: Object.fromEntries(toggleable.map((d) => [d.id, { visible: st.layers[d.id].visible, opacity: st.layers[d.id].opacity }])),
    mask: { emaAlpha: st.mask.emaAlpha, invert: st.mask.invert },
    editCamera: st.editCamera,
  });
  const layerView = (d) => {
    const s = st.layers[d.id];
    return Object.freeze({ id: d.id, label: d.label, token: d.token, locked: Boolean(d.locked), visible: d.locked ? true : visibleOf(d.id), opacity: d.locked ? 1 : s.opacity });
  };
  const snapshot = () =>
    Object.freeze({ ...serialize(), view: st.view, selected: st.selected, layers: Object.freeze(Object.fromEntries(toggleable.map((d) => [d.id, Object.freeze({ visible: visibleOf(d.id), opacity: st.layers[d.id].opacity })]))) });

  /** Durum değişti: (kalıcı ise) kaydet, abonelere bildir. */
  function changed(persist) {
    if (persist) {
      try {
        settings?.set(cfg.settingsKey, serialize());
      } catch {
        /* ayar yazılamazsa oturum sürer (settings kendi uyarısını verir) */
      }
    }
    const snap = snapshot();
    for (const fn of [...subs]) {
      try {
        fn(snap);
      } catch (err) {
        out?.warn?.('[studio] vision-model abonesi hata verdi:', err);
      }
    }
  }

  return {
    /** Tüm katmanlar (liste sırası): { id, label, token, locked, visible, opacity }; `yuzKoruma` visible=true, opacity=1. */
    layers: () => defs.map(layerView),
    layer: (id) => (byId.has(id) ? layerView(byId.get(id)) : null),
    /** Kilitli/bilinmeyen kimlikte hiçbir şey değişmez. @returns {boolean} durum değişti mi */
    setVisible(id, on) {
      const d = byId.get(id);
      if (!d || d.locked || typeof on !== 'boolean' || visibleOf(id) === on) return false;
      writeVisible(id, on);
      changed(true);
      return true;
    },
    /** Kısayol Shift+Digit(i+1): `i` 0 tabanlı, yalnız kilitsiz katmanlar (Kamera…El = 0..5). @returns {string|null} değişen kimlik */
    toggleIndex(i) {
      const d = toggleable[i];
      if (!d) return null;
      writeVisible(d.id, !visibleOf(d.id));
      changed(true);
      return d.id;
    },
    setOpacity(id, v) {
      const d = byId.get(id);
      if (!d || d.locked || typeof v !== 'number' || !Number.isFinite(v)) return false;
      const n = clamp(v, 0, 1);
      if (st.layers[id].opacity === n) return false;
      st.layers[id].opacity = n;
      changed(true);
      return true;
    },
    view: () => st.view,
    /** Oturum durumu (kalıcı değil). */
    setView(v) {
      if (!pcfg.views.includes(v) || st.view === v) return false;
      st.view = v;
      changed(false);
      return true;
    },
    mirror: () => st.mirror,
    setMirror(b) {
      if (typeof b !== 'boolean' || st.mirror === b) return false;
      st.mirror = b;
      changed(true);
      return true;
    },
    scope: () => st.scope,
    setScope(s) {
      if (!cfg.scopes.includes(s) || st.scope === s) return false;
      st.scope = s;
      changed(true);
      return true;
    },
    selected: () => st.selected,
    /** Katman kimliği ya da null (yuzKoruma da seçilebilir: salt-okunur gösterim). Oturum durumu. */
    select(id) {
      if (id !== null && !byId.has(id)) return false;
      if (st.selected === id) return false;
      st.selected = id;
      changed(false);
      return true;
    },
    layout: () => st.layout,
    /** Yalnız `available` düzenler kabul edilir (B/C/D reddedilir). */
    setLayout(id) {
      if (!cfg.layouts.some((l) => l.id === id && l.available) || st.layout === id) return false;
      st.layout = id;
      changed(true);
      return true;
    },
    /** 'emaAlpha' | 'invert' */
    maskParam: (k) => (k === 'emaAlpha' || k === 'invert' ? st.mask[k] : undefined),
    /** emaAlpha [emaMin, emaMax] aralığına kenetlenir; invert boolean. Değişince `onMask(k, v)` çağrılır ve kaydedilir. */
    setMaskParam(k, v) {
      let n;
      if (k === 'emaAlpha') {
        if (typeof v !== 'number' || !Number.isFinite(v)) return false;
        n = clamp(v, cfg.mask.emaMin, cfg.mask.emaMax);
      } else if (k === 'invert') {
        if (typeof v !== 'boolean') return false;
        n = v;
      } else return false;
      if (st.mask[k] === n) return false;
      st.mask[k] = n;
      onMask(k, n);
      changed(true);
      return true;
    },
    /** Bu karenin katman görünürlüğü (`layerVisibility` ile; görünüm/kapsam/seçim dahil). */
    visibility: () => layerVisibility(st.view, st.scope, st.selected, effectiveLayers(), defs),
    /** @returns {() => void} abonelikten çık */
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    /** Donmuş görüntü: kalıcı alanlar (yuzKoruma yok) + view + selected. */
    snapshot,
  };
}
