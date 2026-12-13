// params.js: Inspector'ın saf yardımcıları (DOM yok, Vitest ile sınanır). Girdi metni → parametre değeri, değer
// biçimi, kaydırıcı konumu ↔ değer, klavye adımı, düzenleme oturumu (geri al birleştirme anahtarı).
// parseParamInput, parseRangeInput, titleFor F5 teknik kabuğundan (ui/shell.js) davranışı korunarak taşındı.
//
// Sayılar platform config'inin `ui.slider` / `ui.inspector` / `ui.signalColors` / `ui.bind` bölümünden okunur
// (src/config.js; uiSettings). Burada yedek sayı yoktur.

/**
 * Inspector ayarları: config.ui'nin ilgili bölümleri (src/config.js).
 * @param {object} config platform config
 * @returns {{ slider: object, inspector: object, signalColors: object, bind: object }}
 */
export function uiSettings(config) {
  const { slider, inspector, signalColors, bind } = config.ui;
  return { slider, inspector, signalColors, bind };
}

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

/**
 * Girdi metni → parametre değeri (belirtime göre). Sayı aralığa kıstırılır.
 * @param {{ type: string, min?: number, max?: number, maxLength?: number, options?: {value: any}[] }} spec
 * @param {string|boolean} raw input.value (bool için checked)
 * @returns {{ ok: true, value: any } | { ok: false }}
 */
export function parseParamInput(spec, raw) {
  switch (spec.type) {
    case 'number': {
      const s = String(raw).trim().replace(',', '.');
      if (s === '') return { ok: false };
      const n = Number(s);
      if (!Number.isFinite(n)) return { ok: false };
      return { ok: true, value: Math.min(spec.max, Math.max(spec.min, n)) };
    }
    case 'bool':
      return { ok: true, value: Boolean(raw) };
    case 'color':
      return /^#[0-9a-fA-F]{6}$/.test(String(raw)) ? { ok: true, value: String(raw).toLowerCase() } : { ok: false };
    case 'enum': {
      const o = (spec.options ?? []).find((x) => String(x.value) === String(raw));
      return o ? { ok: true, value: o.value } : { ok: false };
    }
    case 'text':
      return { ok: true, value: [...String(raw)].slice(0, spec.maxLength).join('') };
    default:
      return { ok: false };
  }
}

/**
 * Bağlantı aralığı kutusu metni → sayı. Boş/boşluk ya da sayı değil → null (Number('') 0 olurdu). Ondalık virgül kabul.
 * @param {string} raw
 * @returns {number | null}
 */
export function parseRangeInput(raw) {
  const s = String(raw ?? '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Pencere başlığı: `<proje adı> · Playground`. */
export function titleFor(state, ui) {
  return `${state.meta.name}${ui.titleSeparator}${ui.appTitle}`;
}

// ---- sayı parametresi: adım, ondalık, konum -------------------------------------------------------------------

/** Sayının gösterimi için gereken en az ondalık (en çok `max`). 0,01 → 2; 3,6 → 1; 5 → 0. */
export function decimalsOf(x, max) {
  if (!Number.isFinite(x)) return 0;
  for (let d = 0; d < max; d++) {
    if (Math.abs(Number(x.toFixed(d)) - x) <= 1e-9 * Math.abs(x)) return d;
  }
  return max;
}

/**
 * Sayı belirtiminin adımı: `spec.step` (> 0) ya da aralık / `defaultSteps`. Boş aralıkta 1.
 * @param {{ min: number, max: number, step?: number }} spec
 * @param {{ defaultSteps: number }} slider uiSettings(config).slider
 */
export function stepOf(spec, slider) {
  if (Number.isFinite(spec.step) && spec.step > 0) return spec.step;
  const span = spec.max - spec.min;
  return span > 0 ? span / slider.defaultSteps : 1;
}

/** Gösterilen ondalık sayısı: adımın ondalığı (en çok `maxDecimals`). */
export function decimalsFor(spec, slider) {
  return decimalsOf(stepOf(spec, slider), slider.maxDecimals);
}

/**
 * Değeri adım ızgarasına (0'dan katlar) oturtur, adım ondalığına yuvarlar ve [min, max]'a kırpar. Kırpma en son:
 * ızgara dışı uçlar (ör. min 0,005, adım 0,01) korunur.
 */
export function snapValue(spec, v, slider) {
  const step = stepOf(spec, slider);
  const dec = decimalsFor(spec, slider);
  let x = Math.round(v / step) * step;
  x = Number(x.toFixed(dec));
  x = clamp(x, spec.min, spec.max);
  return x === 0 ? 0 : x; // -0 → 0
}

/** Değer → kaydırıcı konumu [0, 1]. Boş aralık ya da sonlu olmayan değer → 0. */
export function valueToPos(spec, v) {
  const span = spec.max - spec.min;
  if (!(span > 0) || !Number.isFinite(v)) return 0;
  return clamp((v - spec.min) / span, 0, 1);
}

/** Kaydırıcı konumu [0, 1] → değer (ızgaraya oturtulmuş, kırpılmış). */
export function posToValue(spec, pos, slider) {
  const p = Number.isFinite(pos) ? clamp(pos, 0, 1) : 0;
  if (p === 0) return spec.min;
  if (p === 1) return spec.max;
  return snapValue(spec, spec.min + p * (spec.max - spec.min), slider);
}

/**
 * Göreli sürükleme: değer = başlangıç + dxFrac × (max − min); ızgaraya oturtulur ve kırpılır. `dxFrac` pointerdown
 * anından beri yatay kayma / satır genişliği (negatif sola). Sonlu olmayan girdi → başlangıç değeri.
 * @param {object} spec sayı belirtimi
 * @param {number} startValue pointerdown anındaki taban değer
 * @param {number} dxFrac yatay kayma, satır genişliğinin oranı
 * @param {{ defaultSteps: number, maxDecimals: number }} slider
 */
export function dragToValue(spec, startValue, dxFrac, slider) {
  if (!Number.isFinite(startValue) || !Number.isFinite(dxFrac)) return startValue;
  return snapValue(spec, startValue + dxFrac * (spec.max - spec.min), slider);
}

/**
 * Klavye adımı: `dir` (+1/−1) × adım (Shift ile × shiftMultiplier); ızgaraya oturtulur ve kırpılır.
 * @param {object} spec sayı belirtimi
 * @param {number} value şimdiki (taban) değer
 * @param {number} dir +1 ya da −1
 * @param {{ shift?: boolean }} mods
 * @param {{ shiftMultiplier: number, defaultSteps: number, maxDecimals: number }} slider
 */
export function stepValue(spec, value, dir, { shift = false } = {}, slider) {
  const base = Number.isFinite(value) ? value : spec.min;
  const k = shift ? slider.shiftMultiplier : 1;
  return snapValue(spec, base + Math.sign(dir) * stepOf(spec, slider) * k, slider);
}

/**
 * Klavye olayı → yeni değer ya da null (kaydırıcının işi değil). Ok tuşları adım, Shift × çarpan,
 * PageUp/PageDown × çarpan, Home/End uçlar (WAI-ARIA slider deseni).
 * @param {{ key: string, shiftKey?: boolean }} e
 */
export function keyToValue(spec, value, e, slider) {
  switch (e.key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return stepValue(spec, value, 1, { shift: e.shiftKey }, slider);
    case 'ArrowLeft':
    case 'ArrowDown':
      return stepValue(spec, value, -1, { shift: e.shiftKey }, slider);
    case 'PageUp':
      return stepValue(spec, value, 1, { shift: true }, slider);
    case 'PageDown':
      return stepValue(spec, value, -1, { shift: true }, slider);
    case 'Home':
      return spec.min;
    case 'End':
      return spec.max;
    default:
      return null;
  }
}

/** Tek karakterlik harf olmayan birimler (°, %) sayıya bitişik, diğerleri ("Hz") boşlukla. */
const attachedUnit = (unit) => /^[^\p{L}\p{N}\s]$/u.test(unit);

/**
 * Parametre değerinin gösterimi (Inspector, bağlama menüsü). Sayı: adım ondalığı (tasarım: nokta, tabular), birim;
 * enum: seçenek etiketi; bool: Açık/Kapalı; renk: küçük harf #rrggbb; metin olduğu gibi.
 * @param {object} spec ParamSpec
 * @param {any} value
 * @param {{ slider: object }} settings uiSettings(config)
 * @param {{ unit?: boolean }} [opts] unit: false → birimsiz (aralık kutuları)
 */
export function formatValue(spec, value, settings, { unit = true } = {}) {
  switch (spec.type) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
      let s = value.toFixed(decimalsFor(spec, settings.slider));
      if (/^-0(\.0+)?$/.test(s)) s = s.slice(1);
      if (!unit || !spec.unit) return s;
      return attachedUnit(spec.unit) ? `${s}${spec.unit}` : `${s} ${spec.unit}`;
    }
    case 'enum': {
      const o = (spec.options ?? []).find((x) => x.value === value);
      return o ? o.label : String(value ?? '');
    }
    case 'bool':
      return value ? 'Açık' : 'Kapalı';
    case 'color':
      return String(value ?? '').toLowerCase();
    default:
      return String(value ?? '');
  }
}

// ---- düzenleme oturumu (geri al birleştirme) ------------------------------------------------------------------

let sessionSeq = 0; // modül genelinde artar: Inspector yeniden kurulsa da anahtarlar çakışmaz

/**
 * Geri al birleştirme anahtarı: `param:<düğüm>:<parametre>:<oturum>` (store.dispatch `coalesceKey`). Aynı oturumun
 * tüm yazımları tek geçmiş adımıdır (history.js; araya başka işlem ya da geri al girerse zincir kendiliğinden kesilir).
 */
export const paramCoalesceKey = (nodeId, key, session) => `param:${nodeId}:${key}:${session}`;

/**
 * Bir kontrolün düzenleme oturumları. `begin()` yeni oturum açar ve anahtarını döner; `key` açık oturumun anahtarı
 * (yoksa null); `end()` kapatır. `touch(now)` art arda gelen klavye adımları içindir: son dokunuştan bu yana
 * `gapMs`'ten az geçtiyse açık oturumu sürdürür, yoksa yenisini açar.
 * @param {string} nodeId
 * @param {string} key parametre anahtarı
 */
export function createEditSession(nodeId, key) {
  let current = null;
  let last = -Infinity;
  return {
    get key() {
      return current;
    },
    begin() {
      sessionSeq += 1;
      current = paramCoalesceKey(nodeId, key, sessionSeq);
      return current;
    },
    /** Açık oturum yoksa açar; varsa aynen döner. */
    ensure() {
      return current ?? this.begin();
    },
    touch(now, gapMs) {
      if (current === null || !(now - last < gapMs)) this.begin();
      last = now;
      return current;
    },
    end() {
      current = null;
      last = -Infinity;
    },
  };
}
