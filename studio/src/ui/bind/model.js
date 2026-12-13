// bind/model.js: "+ Bağla" menüsünün saf modeli (DOM yok, Vitest ile sınanır). ADR-0017 §1-2, ADR-0019 §1.
//
// Aday kaynaklar graph kural modülüyle (core/graph/rules.js) AYNI denetimden geçer: checkConnection (kendine
// bağlantı, sinyal olmayan kaynak, bilinmeyen çıkış, bağlanamaz parametre, çift bağlama) + hedef sinyal düğümüyse
// döngü (signalEdges + createsCycle). Böylece menüde görünen her seçenek `connection.add` ile kabul edilir.
import { own, checkConnection, signalEdges, createsCycle } from '../../core/graph/rules.js';
import { parseRangeInput, formatValue } from '../params.js';
import { lerpHex } from '../../core/signals/color.js';

/** Eğri adları (config.connection.curves) → Türkçe etiket. Küme config ile aynı olmalı (birim testi zorlar). */
export const CURVE_LABELS = Object.freeze({
  linear: 'Doğrusal',
  'ease-in': 'Yavaş başla',
  'ease-out': 'Yavaş bit',
  'ease-in-out': 'Yumuşak',
});

/** Menüde aday sayılırken kullanılan geçici bağlantı kimliği (durumda olamaz: kimlik deseni harfle başlar). */
const CANDIDATE_ID = '-aday';

/** Parametre sinyale bağlanabilir mi (kural 4 ile aynı: sayı ya da renk ve bindable false değil; ADR-0037 §2). */
export const isBindable = (spec) => (spec?.type === 'number' || spec?.type === 'color') && spec.bindable !== false;

/**
 * Eşleme aralığının dayandığı sayı belirtimi: sayıda parametrenin kendisi, renkte paletin [0, 1] dilimi (ADR-0037 §2).
 * Aralık formu, özeti ve çizgisi hep bunun üzerinden çalışır (sayıyla aynı kod yolu).
 */
export const mapSpec = (spec) => (spec?.type === 'color' ? { type: 'number', min: 0, max: 1 } : spec);

/**
 * Renk bağının önizleme şeridi: A→B OKLab gradyanının aralık dilimi (range uçları; ters ise ters sırada) `stops` durakla
 * `linear-gradient(...)` metni. `stops` < 2 → 2'ye yükseltilir.
 * @param {{ colors: [string, string], range: [number, number], invert?: boolean }} map
 * @param {number} stops
 */
export function colorStripCss(map, stops) {
  const n = Math.max(2, Math.round(stops));
  const [a, b] = map.colors;
  const [lo, hi] = map.range;
  const parts = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const t = lo + (map.invert ? 1 - u : u) * (hi - lo);
    parts.push(`${lerpHex(a, b, t)} ${(u * 100).toFixed(1)}%`);
  }
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}

/** Düğümün `param` parametresine bağlı bağlantı ya da null. */
export function connectionFor(state, nodeId, param) {
  for (const id of Object.keys(state.connections)) {
    const c = state.connections[id];
    if (c.to.node === nodeId && c.to.param === param) return c;
  }
  return null;
}

/**
 * Sinyal düğümünün kullanıcıya görünen adı: sahnede o türden tek düğüm varsa operatör adı ("LFO", "Ses"), birden
 * çoksa düğüm adı ("LFO 2"). Çip metni `<kaynak> · <çıkış>` (SignalChip).
 */
export function sourceLabel(state, registry, nodeId) {
  const node = own(state.nodes, nodeId);
  if (!node) return nodeId;
  const entry = registry.entry(node.type);
  if (!entry) return node.name;
  let same = 0;
  for (const id of state.order) if (state.nodes[id].type === node.type) same++;
  return same > 1 ? node.name : entry.name;
}

/** Çip metni: "LFO · Değer". */
export const chipLabel = (source, output) => `${source} · ${output}`;

/** Bağlı kutu etiketi: "Ses, bas" (`<kaynak>, <çıkış küçük harf>`; Türkçe küçültme). */
export const signalLabel = (source, output) => `${source}, ${String(output).toLocaleLowerCase('tr')}`;

/**
 * Eşleme aralığının parametre aralığındaki yeri, yüzde (0-100, kırpılı): aralık çizgisinin `from%`/`to%`'si.
 * Ters (alt > üst) aralık sıralanır; sonlu olmayan değer ya da dejenere parametre aralığı → tam çizgi (0-100).
 * @param {{ range: [number, number] }} map
 * @param {{ min: number, max: number }} spec
 * @returns {{ from: number, to: number }}
 */
export function rangeSpan(map, spec) {
  spec = mapSpec(spec);
  const [a, b] = map?.range ?? [];
  const span = spec.max - spec.min;
  if (!Number.isFinite(a) || !Number.isFinite(b) || !(span > 0)) return { from: 0, to: 100 };
  const pct = (v) => Math.min(100, Math.max(0, ((v - spec.min) / span) * 100));
  const [pa, pb] = [pct(a), pct(b)];
  return pa <= pb ? { from: pa, to: pb } : { from: pb, to: pa };
}

/** Operatör türünün sinyal renk tokenı (config ui.signalColors: `audio → sig-audio`) ya da null. */
export const signalColorOf = (type, settings) =>
  settings?.signalColors && Object.hasOwn(settings.signalColors, type) ? settings.signalColors[type] : null;

/** `checkConnection` bağlamı (graph durumundan); `palette`: `palette` bağları için config.palette (ADR-0037 §3). */
function ruleCtx(state, registry, palette) {
  return {
    nodeOf: (id) => own(state.nodes, id),
    entryOf: (type) => registry.entry(type),
    palette,
    isBound: (node, p, exceptId) => {
      for (const cid of Object.keys(state.connections)) {
        const c = state.connections[cid];
        if (cid !== exceptId && c.to.node === node && c.to.param === p) return true;
      }
      return false;
    },
  };
}

/** Bağlantı palet bağı mı (`kind: 'palette'`; eşleme yok, ADR-0037 §3). */
export const isPaletteConn = (c) => c?.kind === 'palette';

/** Palet çıkış adı → etiket: `c3` → "Palet 3" (desen `config.palette.slotPattern`); desen tutmazsa ad olduğu gibi. */
export function paletteSlotLabel(output, paletteCfg) {
  const m = new RegExp(paletteCfg.slotPattern).exec(String(output));
  return m ? `Palet ${Number(m[1])}` : String(output);
}

/** Sahnedeki palet düğümünün kimliği (tek örnek; `state.order` sırası) ya da null. */
export function paletteNodeId(state, paletteCfg) {
  for (const id of state.order) if (state.nodes[id]?.type === paletteCfg.type) return id;
  return null;
}

/** Paletin etkin renk sayısı: `count` parametresi [minColors, maxColors]'a kırpılır; bozuksa maxColors. */
export function paletteCount(node, paletteCfg) {
  const n = node?.params?.count;
  if (!Number.isInteger(n)) return paletteCfg.maxColors;
  return Math.min(paletteCfg.maxColors, Math.max(paletteCfg.minColors, n));
}

/**
 * "Palete bağla" adayları: sahnedeki palet düğümünün `c1..c<count>` yuvaları (count dışı yuva yok), `checkConnection` ile aynı
 * denetimden geçenler (renk olmayan / bağlanamaz hedef, zaten bağlı → boş). Palet yoksa boş.
 * @returns {{ node: string, output: string, label: string, color: string }[]}
 */
export function paletteCandidates(state, registry, nodeId, param, config) {
  const P = config.palette;
  const target = own(state.nodes, nodeId);
  const spec = target ? own(registry.entry(target.type)?.specs, param) : undefined;
  if (!spec || spec.type !== 'color' || spec.bindable === false) return [];
  const palId = paletteNodeId(state, P);
  if (!palId || palId === nodeId) return [];
  const pal = state.nodes[palId];
  const ctx = ruleCtx(state, registry, P);
  const slots = [];
  for (let i = 1; i <= paletteCount(pal, P); i++) {
    const output = `c${i}`;
    if (checkConnection({ id: CANDIDATE_ID, kind: 'palette', from: { node: palId, output }, to: { node: nodeId, param } }, ctx)) continue;
    slots.push({ node: palId, output, label: paletteSlotLabel(output, P), color: pal.params[output] });
  }
  return slots;
}

/**
 * Palet bağının görünümü: etkin yuva etiketi, güncel renk (palet düğümünden), palet düğümü varlığı. Palet bağı değilse null.
 * Yuva `count`'u aşıyorsa evaluator gibi `c<count>`'a kırpılır: etiket ve renk sahnede çizileni gösterir (ADR-0037 §3).
 */
export function paletteBinding(state, conn, config) {
  if (!isPaletteConn(conn)) return null;
  const P = config.palette;
  const pal = own(state.nodes, conn.from.node);
  const m = /^c(\d+)$/.exec(conn.from.output);
  const output = pal && m ? `c${Math.min(Number(m[1]), paletteCount(pal, P))}` : conn.from.output;
  const color = pal && typeof pal.params?.[output] === 'string' ? pal.params[output] : null;
  return { node: conn.from.node, output, label: paletteSlotLabel(output, P), color, missing: !pal };
}

/**
 * Aday kaynaklar: sahnedeki sinyal düğümleri (state.order sırası) ve bağlanabilir çıkışları. Kendisi, döngü
 * yaratacak kaynak, bağlanamaz parametre ve (zaten bağlıysa) çift bağlama hariç.
 * @param {object} state graph durumu
 * @param {{ entry(type: string): object|undefined }} registry graph kaydı (store.registry)
 * @param {string} nodeId hedef düğüm
 * @param {string} param hedef parametre
 * @param {object} [settings] uiSettings(config) (renk tokenı için)
 * @param {string} [exceptConnId] bu bağ yok sayılır: düzenleme kipinde mevcut kaynak da aday olur (kaynak değiştirme)
 * @returns {{ node: string, type: string, label: string, color: string|null,
 *   outputs: { key: string, label: string, min: number, max: number }[] }[]}
 */
export function candidateSources(state, registry, nodeId, param, settings, exceptConnId) {
  if (exceptConnId && Object.hasOwn(state.connections, exceptConnId)) {
    const { [exceptConnId]: _omit, ...connections } = state.connections;
    state = { ...state, connections };
  }
  const target = own(state.nodes, nodeId);
  if (!target) return [];
  const targetEntry = registry.entry(target.type);
  if (!targetEntry || !isBindable(own(targetEntry.specs, param))) return [];
  const ctx = ruleCtx(state, registry);
  const adj = target.kind === 'signal' ? signalEdges(Object.values(state.connections), ctx.nodeOf) : null;
  const groups = [];
  for (const id of state.order) {
    const n = state.nodes[id];
    if (n.kind !== 'signal' || id === nodeId) continue;
    const entry = registry.entry(n.type);
    if (!entry) continue; // eksik operatör: çıkışları bilinmez
    if (adj && createsCycle(adj, id, nodeId)) continue;
    const outputs = [];
    for (const [key, o] of Object.entries(entry.outputs)) {
      const conn = { id: CANDIDATE_ID, from: { node: id, output: key }, to: { node: nodeId, param } };
      if (checkConnection(conn, ctx)) continue;
      outputs.push({ key, label: o.label ?? key, min: o.min, max: o.max });
    }
    if (outputs.length) {
      groups.push({ node: id, type: n.type, label: sourceLabel(state, registry, id), color: signalColorOf(n.type, settings), outputs });
    }
  }
  return groups;
}

/** Manifest ses girdisi istiyor mu (`needs` içinde 'audio'): Inspector'da ses Kaynak seçicisi (ADR-0028, F9b-2). */
export const needsAudio = (manifest) => Array.isArray(manifest?.needs) && manifest.needs.includes('audio');

/** Sahneye eklenebilecek sinyal operatörleri (sinyal yokken "Ses ekle" / "LFO ekle"), `order` sırasıyla. */
export function signalOperators(registry) {
  return registry
    .list()
    .filter((m) => m.kind === 'signal')
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
    .map((m) => ({ type: m.id, label: `${m.name} ekle` }));
}

/**
 * Varsayılan eşleme: aralık = parametrenin [min, max], yumuşatma config varsayılanı (0), ilk eğri (linear), ters yok.
 * @param {{ min: number, max: number }} spec
 * @param {{ connection: { curves: string[], smooth: { default: number } } }} config
 */
export function defaultMap(spec, config) {
  spec = mapSpec(spec);
  return { range: [spec.min, spec.max], smooth: config.connection.smooth.default, curve: config.connection.curves[0], invert: false, gain: config.connection.gain.default };
}

/** smooth (0..1) → ms: `smooth × smoothMaxSec × 1000` (tamsayı ms). */
export const smoothToMs = (smooth, smoothMaxSec) => Math.round(smooth * smoothMaxSec * 1000);

/**
 * ms → smooth: `ms / (smoothMaxSec × 1000)`, config.connection.smooth [min, max]'a kırpılır.
 * @returns {number}
 */
export function msToSmooth(ms, smoothMaxSec, bounds) {
  const s = smoothMaxSec > 0 ? ms / (smoothMaxSec * 1000) : 0;
  return Math.min(bounds.max, Math.max(bounds.min, s));
}

/** Eğri seçenekleri (config sırası): [{ value, label }]. Etiketi olmayan eğri adıyla gösterilir. */
export const curveOptions = (config) =>
  config.connection.curves.map((c) => ({ value: c, label: Object.hasOwn(CURVE_LABELS, c) ? CURVE_LABELS[c] : c }));

/**
 * Tek form alanını okur ve doğrular (yalnız o alan; diğer alanlardaki hata bunu engellemez). Alan → eşleme yaması.
 * `lo`/`hi` aralığın bir ucudur: diğer ucu `current.range`'ten (store'daki bağ) alınır; `current` yoksa formdaki diğer
 * uç ayrıştırılır (aralık denetimi yalnız değişen uca uygulanır). Sayı belirtimi `mapSpec` ile (renkte [0, 1]).
 * @param {'lo'|'hi'|'ms'|'curve'|'invert'|'gain'} field
 * @param {{ lo: string, hi: string, ms: string, curve: string, invert: boolean, gain: string }} values
 * @param {{ min: number, max: number }} spec hedef parametre belirtimi
 * @param {object} config platform config (connection, signals.smoothMaxSec)
 * @param {{ range?: [number, number] }} [current] store'daki bağın eşlemesi (lo/hi için diğer uç)
 * @returns {{ ok: true, patch: object } | { ok: false, field: string, message: string }}
 */
export function readMapField(field, values, spec, config, current) {
  spec = mapSpec(spec);
  switch (field) {
    case 'lo':
    case 'hi': {
      const v = parseRangeInput(values[field]);
      const name = field === 'lo' ? 'alt' : 'üst';
      if (v === null) return { ok: false, field, message: `Aralığın ${name} ucu sayı olmalı.` };
      if (v < spec.min || v > spec.max) return { ok: false, field, message: `Aralık ${spec.min} ile ${spec.max} arasında olmalı.` };
      const other = field === 'lo' ? 'hi' : 'lo';
      let o = current?.range?.[field === 'lo' ? 1 : 0];
      if (!Number.isFinite(o)) {
        o = parseRangeInput(values[other]);
        if (o === null) return { ok: false, field: other, message: `Aralığın ${other === 'lo' ? 'alt' : 'üst'} ucu sayı olmalı.` };
      }
      return { ok: true, patch: { range: field === 'lo' ? [v, o] : [o, v] } };
    }
    case 'ms': {
      const ms = parseRangeInput(values.ms);
      const maxMs = smoothToMs(config.connection.smooth.max, config.signals.smoothMaxSec);
      if (ms === null || ms < 0 || ms > maxMs) return { ok: false, field: 'ms', message: `Yumuşatma 0 ile ${maxMs} ms arasında olmalı.` };
      return { ok: true, patch: { smooth: msToSmooth(ms, config.signals.smoothMaxSec, config.connection.smooth) } };
    }
    case 'curve':
      if (!config.connection.curves.includes(values.curve)) return { ok: false, field: 'curve', message: 'Bilinmeyen eğri.' };
      return { ok: true, patch: { curve: values.curve } };
    case 'invert':
      return { ok: true, patch: { invert: Boolean(values.invert) } };
    case 'gain': {
      const G = config.connection.gain;
      const gain = parseRangeInput(values.gain);
      if (gain === null || gain < G.min || gain > G.max) {
        const fmt = (n) => n.toLocaleString('tr', { maximumFractionDigits: 2 });
        return { ok: false, field: 'gain', message: `Kazanç ${fmt(G.min)} ile ${fmt(G.max)} arasında olmalı.` };
      }
      return { ok: true, patch: { gain } };
    }
    default:
      return { ok: false, field, message: 'Bilinmeyen alan.' };
  }
}

/**
 * Menü formu → eşleme (tüm alanlar; `readMapField` ile). Aralık iki sayı ve hedef [min, max] içinde; yumuşatma ms ≥ 0 sayı;
 * eğri config'te.
 * @param {{ lo: string, hi: string, ms: string, curve: string, invert: boolean, gain: string }} form
 * @param {{ min: number, max: number }} spec hedef parametre belirtimi
 * @param {object} config platform config (connection, signals.smoothMaxSec)
 * @returns {{ ok: true, map: { range: [number, number], smooth: number, curve: string, invert: boolean, gain: number } }
 *   | { ok: false, field: 'lo'|'hi'|'ms'|'curve'|'gain', message: string }}
 */
export function readMapForm(form, spec, config) {
  const map = {};
  for (const field of ['lo', 'hi', 'ms', 'curve', 'invert', 'gain']) {
    const r = readMapField(field, form, spec, config);
    if (!r.ok) return r;
    Object.assign(map, r.patch);
  }
  // `lo` yaması [lo, hi], `hi` yaması [lo, hi] verir; ikisi de aynı formdan okunduğundan eşit.
  return { ok: true, map: { range: map.range, smooth: map.smooth, curve: map.curve, invert: map.invert, gain: map.gain } };
}

/**
 * Bağ satırı özeti (tasarım: "0.10–0.90 · yumuşat 80 ms · ters"). Tam aralık, 0 ms, doğrusal ve ters olmayan
 * kısımlar yazılmaz; kazanç ≠ 1 ise başa "×2"; hepsi varsayılansa "tam aralık".
 * @param {{ range: [number, number], smooth: number, curve: string, invert: boolean }} map
 * @param {object} spec hedef parametre belirtimi
 * @param {object} config platform config
 * @param {object} settings uiSettings(config)
 */
export function describeMap(map, spec, config, settings) {
  spec = mapSpec(spec);
  const parts = [];
  const gain = map.gain ?? config.connection.gain.default;
  if (gain !== config.connection.gain.default) parts.push(`×${gain.toLocaleString('tr', { maximumFractionDigits: 2 })}`);
  const [a, b] = map.range;
  if (a !== spec.min || b !== spec.max) {
    parts.push(`${formatValue(spec, a, settings, { unit: false })}–${formatValue(spec, b, settings)}`);
  }
  const ms = smoothToMs(map.smooth, config.signals.smoothMaxSec);
  if (ms > 0) parts.push(`yumuşat ${ms} ms`);
  if (map.curve !== config.connection.curves[0]) parts.push(Object.hasOwn(CURVE_LABELS, map.curve) ? CURVE_LABELS[map.curve].toLocaleLowerCase('tr') : map.curve);
  if (map.invert) parts.push('ters');
  return parts.length ? parts.join(' · ') : 'tam aralık';
}

/** Kaynak çıkış değeri → seviye çubuğu oranı [0, 1] (çıkış aralığına göre). Sinyal yoksa 0. */
export function outputLevel(v, out) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  const span = out.max - out.min;
  if (!(span > 0)) return 0;
  const t = (v - out.min) / span;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}
