// evaluate.js: sinyal değerlendirme sırası ve bağlama çözümü (ADR-0019 §1). Saf: three/DOM/platform yok.
//
//   const ev = createEvaluator({ entryOf, config })   entryOf: graph kaydı `entry(type)` → { specs, outputs }
//   ev.sync(state)                 kare başı / store değişince; sıra ve gelen bağlantılar yalnız nodes ya da
//                                  connections referansı değişince yeniden kurulur
//   ev.signals                     sinyal düğümleri, topolojik sıra (Kahn; eşitlikte state.order)
//   ev.resolve(node, outputsOf, dt, prev) → { params, changed }
//
// Taban değer `node.params`'tır (store); çözüm hiçbir yere yazılmaz. Yumuşatma durumu bağlantı başınadır: aynı bağlantı
// kimliği ve aynı kaynak (düğüm + çıkış) kaldıkça korunur (setMap sıfırlamaz: düzenlerken çıktı sıçramaz, ADR-0040);
// bağlantı silinince, kaynağı değişince, yeni kimlikle eklenince ya da load'da sıfırlanır.
// Renk (ADR-0037): `kind: 'signal'` + renk hedef → sahnede etkin palet varsa palet boyunca, yoksa `map.colors` A→B (OKLab);
// `kind: 'palette'` → palet düğümünün cN rengi (yuva > count → c<count>). Palet yok/`enabled: false`/operatör eksik → taban.
import { createSmoothState, mapValue, resetSmooth } from './map.js';
import { hexToOklab, lerpOklab, oklabToHex } from './color.js';

const own = (obj, key) => (obj != null && Object.hasOwn(obj, key) ? obj[key] : undefined);

/** İki bağlantı aynı kaynaktan mı (düğüm + çıkış); yumuşatma durumu bu eşitlik sürdükçe korunur. */
const sameSource = (a, b) => a.from.node === b.from.node && a.from.output === b.from.output;

/**
 * Sinyal düğümlerinin topolojik sırası (Kahn). Kenar: bağlantı kaynağı → hedef, yalnız hedef sinyalse.
 * Bağımsız düğümler `state.order` sırasını korur. Döngü (kurallar engeller; savunma) kalan düğümleri sona ekler.
 * @param {{ nodes: object, order: string[], connections: object }} state
 * @returns {string[]}
 */
export function signalOrder(state) {
  const signals = state.order.filter((id) => own(state.nodes, id)?.kind === 'signal');
  const rank = new Map(signals.map((id, i) => [id, i]));
  const indeg = new Map(signals.map((id) => [id, 0]));
  const adj = new Map();
  for (const c of Object.values(state.connections)) {
    const from = c.from.node;
    const to = c.to.node;
    if (!rank.has(from) || !rank.has(to)) continue;
    const list = adj.get(from);
    if (list) list.push(to);
    else adj.set(from, [to]);
    indeg.set(to, indeg.get(to) + 1);
  }
  // Hazır kuyruğu sıra indeksine göre küçük önce (küçük graph; ikili yığın yerine sıralı ekleme yeterli)
  const ready = signals.filter((id) => indeg.get(id) === 0);
  const out = [];
  const done = new Set();
  while (ready.length) {
    const id = ready.shift();
    out.push(id);
    done.add(id);
    for (const to of adj.get(id) ?? []) {
      const d = indeg.get(to) - 1;
      indeg.set(to, d);
      if (d === 0) {
        const r = rank.get(to);
        let i = ready.length;
        while (i > 0 && rank.get(ready[i - 1]) > r) i--;
        ready.splice(i, 0, to);
      }
    }
  }
  if (out.length < signals.length) for (const id of signals) if (!done.has(id)) out.push(id);
  return out;
}

/** İki parametre nesnesi arasında değişen anahtarlar (Object.is). */
export function changedKeys(a, b) {
  const out = [];
  for (const k of Object.keys(b)) if (!Object.hasOwn(a, k) || !Object.is(a[k], b[k])) out.push(k);
  for (const k of Object.keys(a)) if (!Object.hasOwn(b, k)) out.push(k);
  return out;
}

const NO_CHANGE = Object.freeze([]);

/** Bağlanabilir hedef: `type: 'number'` ve sonlu min/max (kırpma aralığı). */
const isNumberTarget = (spec) =>
  spec != null && spec.type === 'number' && Number.isFinite(spec.min) && Number.isFinite(spec.max);

/** Bağlanabilir renk hedefi (ADR-0037): `type: 'color'`; eşleme [0,1] içinde `t` üretir, `map.colors` ile karışır. */
const isColorTarget = (spec) => spec != null && spec.type === 'color';
/** Renk hedefinde eşleme bu aralıkla çalışır (t); sayı yoluyla aynı zincir. */
const COLOR_SPEC = Object.freeze({ type: 'color', min: 0, max: 1 });

/**
 * @param {object} o
 * @param {(type: string) => ({ specs: object, outputs: object } | undefined)} o.entryOf graph kaydı girdisi
 * @param {{ signals: { smoothMaxSec: number } }} o.config platform config
 */
export function createEvaluator({ entryOf, config }) {
  const smoothMaxSec = config.signals.smoothMaxSec;
  const pal = config.palette;
  const slotRe = new RegExp(pal.slotPattern);
  let nodes = null;
  let connections = null;
  let signals = [];
  /** @type {Map<string, object[]>} hedef düğüm → gelen bağlantılar */
  let inbound = new Map();
  /** @type {Map<string, { conn: object, smooth: { s: number, primed: boolean } }>} */
  const smoothing = new Map();
  let builds = 0;
  /** Palet düğümü kimliği (tek örnek; yoksa null). nodes referansı değişince yeniden bulunur. */
  let paletteId = null;
  /** Palet Lab önbelleği: palet düğümünün `params` referansı değişince yenilenir. */
  let palCache = null;

  /** Etkin palet (`enabled` ve operatörü kayıtlı) ya da null. */
  function activePalette() {
    const node = paletteId === null ? undefined : own(nodes, paletteId);
    return node && node.enabled && entryOf(node.type) ? node : null;
  }

  /** Paletin ilk `count` rengi ('#rrggbb' küçük harf); `count` 1..maxColors'a kırpılır. */
  function stopsOf(node) {
    const n = Math.min(pal.maxColors, Math.max(1, Math.trunc(Number(node.params.count)) || pal.minColors));
    const stops = [];
    for (let i = 1; i <= n; i++) {
      const c = own(node.params, `c${i}`);
      if (typeof c === 'string') stops.push(c.toLowerCase());
    }
    return stops;
  }

  /** Palet boyunca örnek ([0,1]); Lab'lar palet `params` referansına önbellekli. Boş palet → null. */
  function samplePaletteCached(node, t) {
    if (palCache?.params !== node.params) {
      const stops = stopsOf(node);
      palCache = { params: node.params, stops, labs: stops.map(hexToOklab) };
    }
    const { stops, labs } = palCache;
    if (stops.length === 0) return null;
    if (stops.length === 1) return stops[0];
    const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    const f = x - i;
    if (f === 0) return stops[i];
    if (f === 1) return stops[i + 1];
    return oklabToHex([labs[i][0] + (labs[i + 1][0] - labs[i][0]) * f, labs[i][1] + (labs[i + 1][1] - labs[i][1]) * f, labs[i][2] + (labs[i + 1][2] - labs[i][2]) * f]);
  }

  /** `palette` bağının rengi: palet düğümünün cN'i (N > count → c<count>); palet yok/devre dışı/eksik → null (taban). */
  function paletteSlotColor(c) {
    const node = own(nodes, c.from.node);
    if (!node || node.type !== pal.type || !node.enabled || !entryOf(node.type)) return null;
    const m = slotRe.exec(c.from.output);
    if (!m) return null;
    const count = Math.min(pal.maxColors, Math.max(1, Math.trunc(Number(node.params.count)) || pal.minColors));
    const color = own(node.params, `c${Math.min(Number(m[1]), count)}`);
    return typeof color === 'string' ? color.toLowerCase() : null;
  }

  function rebuild(s) {
    builds++;
    paletteId = null;
    for (const id of s.order) {
      if (own(s.nodes, id)?.type === pal.type) {
        paletteId = id;
        break;
      }
    }
    signals = signalOrder(s);
    inbound = new Map();
    for (const c of Object.values(s.connections)) {
      const list = inbound.get(c.to.node);
      if (list) list.push(c);
      else inbound.set(c.to.node, [c]);
    }
  }

  function syncSmoothing(conns) {
    for (const [id, st] of smoothing) {
      const c = own(conns, id);
      if (!c || !sameSource(c, st.conn)) smoothing.delete(id); // silindi ya da kaynağı değişti → sıfırdan
      else st.conn = c; // yalnız eşleme değişti (setMap): durum korunur
    }
  }

  /**
   * Bağlantının bu kareki çözülmüş değeri; sinyal yoksa null (taban kullanılır, yumuşatma sıfırlanır).
   */
  function valueOf(c, spec, outputsOf, dt) {
    let st = smoothing.get(c.id);
    if (!st || !sameSource(c, st.conn)) {
      st = { conn: c, smooth: createSmoothState() };
      smoothing.set(c.id, st);
    } else st.conn = c;
    const src = own(nodes, c.from.node);
    const out = src && own(entryOf(src.type)?.outputs, c.from.output);
    const values = out ? outputsOf(c.from.node) : null;
    const v = values ? own(values, c.from.output) : undefined;
    if (!out || typeof v !== 'number' || !Number.isFinite(v)) {
      resetSmooth(st.smooth);
      return null;
    }
    const mapped = mapValue(v, out, c.map, spec, st.smooth, dt, smoothMaxSec);
    if (mapped === null || !isColorTarget(spec)) return mapped;
    const palette = activePalette();
    if (palette) return samplePaletteCached(palette, mapped);
    const colors = c.map.colors;
    // Savunma: şema `colors` zorunlu kılar; yoksa taban
    if (!Array.isArray(colors) || colors.length !== 2) return null;
    // Uçlar birebir (küçük harf); aradaki t için OKLab'lar bağlantı başına önbellekte (st bağlantı değişince yenilenir)
    if (!(mapped > 0)) return colors[0].toLowerCase();
    if (mapped >= 1) return colors[1].toLowerCase();
    if (st.labs?.colors !== colors) st.labs = { colors, a: hexToOklab(colors[0]), b: hexToOklab(colors[1]) };
    return lerpOklab(st.labs.a, st.labs.b, mapped);
  }

  return {
    /** Durumu izler; sıra ve gelen bağlantılar yalnız nodes/connections referansı değişince yeniden kurulur. */
    sync(s) {
      if (s.nodes === nodes && s.connections === connections) return;
      if (s.connections !== connections) syncSmoothing(s.connections);
      nodes = s.nodes;
      connections = s.connections;
      rebuild(s);
    },

    /** Tüm yumuşatma durumunu sıfırlar (yükleme). */
    reset() {
      smoothing.clear();
    },

    /** Sinyal düğümleri, değerlendirme sırası. */
    get signals() {
      return signals;
    },

    /** Sıranın kaç kez kurulduğu (test: yalnız nodes/connections değişince). */
    get builds() {
      return builds;
    },

    /** Düğümün gelen bağlantıları var mı. */
    isBound(id) {
      return inbound.has(id);
    },

    /** Gelen bağlantılar (salt okunur kullanın). */
    inbound(id) {
      return inbound.get(id) ?? NO_CHANGE;
    },

    /**
     * Düğümün çözülmüş parametreleri. Bağlı parametre yoksa ya da hepsi tabana eşitse `node.params` (aynı referans);
     * değilse donmuş kopya. `changed`: `prev`'e göre değişen anahtarlar (`prev` yoksa tüm anahtarlar).
     * @param {{ id: string, type: string, params: object }} node
     * @param {(id: string) => (Record<string, number> | null)} outputsOf kaynak sinyalin bu kareki çıkışları
     * @param {number} dt saniye (0: yumuşatma ilerlemez)
     * @param {object | null} [prev] son uygulanan parametreler
     * @returns {{ params: Readonly<Record<string, any>>, changed: readonly string[] }}
     */
    resolve(node, outputsOf, dt, prev = null) {
      const base = node.params;
      const conns = inbound.get(node.id);
      let params = base;
      const entry = conns ? entryOf(node.type) : undefined;
      if (entry) {
        let copy = null;
        for (const c of conns) {
          const key = c.to.param;
          const spec = own(entry.specs, key);
          if (c.kind === 'palette') {
            if (!isColorTarget(spec) || !Object.hasOwn(base, key)) continue;
            const pc = paletteSlotColor(c);
            if (pc === null || pc === String(base[key]).toLowerCase()) continue;
            copy ??= { ...base };
            copy[key] = pc;
            continue;
          }
          // Savunma: yalnız sınırlı sayı ya da renk hedefi çözülür (şema zaten engeller); değilse taban
          const color = isColorTarget(spec);
          if ((!color && !isNumberTarget(spec)) || !Object.hasOwn(base, key)) continue;
          const v = valueOf(c, color ? COLOR_SPEC : spec, outputsOf, dt);
          if (v === null || (color ? v === String(base[key]).toLowerCase() : Object.is(v, base[key]))) continue;
          copy ??= { ...base };
          copy[key] = v;
        }
        if (copy) params = Object.freeze(copy);
      }
      if (prev === params) return { params, changed: NO_CHANGE };
      return { params, changed: prev ? changedKeys(prev, params) : Object.keys(params) };
    },
  };
}
