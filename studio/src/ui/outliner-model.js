// outliner-model.js: sol panel (Outliner + Kütüphane) ve sinyal şeridi için saf mantık. DOM/GPU yok, Vitest ile sınanır.
// Kullanan: panels/scene.js, panels/library.js, panels/signals.js. Karar: ADR-0011 (tasarım A), ADR-0017 (graph komutları),
// ADR-0019 (sinyal çıkışları). Sayılar config'ten (config.ui.*, config.project.nameMaxLength); burada yalnız mantık ve
// Türkçe etiketler var.

import { CATEGORIES } from '../operators/validate.js';
import { isBindable } from './bind/model.js';
import { targetLabel } from './fx-target-model.js';

const has = Object.hasOwn;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// ---- Outliner ------------------------------------------------------------------------------------------------------

/** Görünen sıra: `object` düğümleri, üstteki (son çizilen) önce. Sinyal düğümleri listelenmez (tasarım A). */
export function displayIds(state) {
  const out = [];
  for (let i = state.order.length - 1; i >= 0; i--) {
    const id = state.order[i];
    if (state.nodes[id]?.kind === 'object') out.push(id);
  }
  return out;
}

/**
 * Çıktı efekti sırası (ADR-0030, F10a1): `fx` düğümleri uygulanma sırasıyla, yukarıdan aşağı (= `state.order` artan; ilk uygulanan
 * en üstte). `object` listesine karışmaz (`displayIds` yalnız object kalır).
 */
export function fxIds(state) {
  return state.order.filter((id) => state.nodes[id]?.kind === 'fx');
}

/**
 * Aktif fx sayısı (graph'tan; render'dan bilgi beklenmez). Render ile aynı kural (fx.js `fxEligible`): `enabled` ve manifestte
 * `fx.gate` varsa o bool parametre `true` (kapalı gate sayılmaz; F15c3). `mix` derlemeyi ve `maxActive` sınırını etkilemez.
 * @param {object} state
 * @param {{ get(type: string): object | undefined }} [registry] manifest erişimi (gate için; yoksa gate yok sayılır)
 */
export function activeFxCount(state, registry) {
  return fxIds(state).filter((id) => {
    const n = state.nodes[id];
    if (!n.enabled) return false;
    const gate = registry?.get?.(n.type)?.fx?.gate;
    return gate == null || n.params?.[gate] === true;
  }).length;
}

/**
 * `config.fx.maxActive` aşıldıysa tek satır ipucu, değilse null. Zincirde ilk `maxActive` etkin halka uygulanır, sonrakiler atlanır
 * (ADR-0030 §3).
 */
export function fxLimitHint(state, maxActive, registry) {
  if (!(maxActive > 0)) return null;
  const n = activeFxCount(state, registry);
  if (n <= maxActive) return null;
  return `${n} aktif çıktı efekti var; en çok ${maxActive} uygulanır, sıradaki fazlası atlanır.`;
}

/**
 * Artan sıralı liste (fx) için bırakma aralığı → `node.move` dizini. `display` = `fxIds`; aralık g: g. satırın üstü
 * (g = N: son satırın altı). `order` tam sıradır (nesne/sinyal düğümleri araya karışmış olabilir; yalnız göreli sıra korunur).
 * @returns {number | null} yer değişmiyorsa null
 */
export function moveIndexForAsc({ order, display, id, gap }) {
  const from = display.indexOf(id);
  if (from < 0 || !Number.isInteger(gap) || gap < 0 || gap > display.length) return null;
  const rest = display.filter((x) => x !== id);
  const p = gap - (from < gap ? 1 : 0);
  if (p === from || rest.length === 0) return null;
  const without = order.filter((x) => x !== id);
  const index = p < rest.length ? without.indexOf(rest[p]) : without.indexOf(rest[rest.length - 1]) + 1;
  if (index < 0) return null;
  return index === order.indexOf(id) ? null : index;
}

/**
 * Bırakma aralığı (gap) → `node.move` dizini. Aralık g: görünen listede g. satırın üstü (g = N: son satırın altı).
 * `order` tam sıradır (sinyal düğümleri araya karışmış olabilir); nesnelerin göreli sırası görünenin tersidir.
 * @returns {number | null} `node.move` indeksi (id çıkarıldıktan sonraki sıradaki konum); yer değişmiyorsa null
 */
export function moveIndexFor({ order, display, id, gap }) {
  const from = display.indexOf(id);
  if (from < 0 || !Number.isInteger(gap) || gap < 0 || gap > display.length) return null;
  const rest = display.filter((x) => x !== id); // d'
  const p = gap - (from < gap ? 1 : 0); // id'nin d' içindeki yeni görünen konumu
  if (p === from) return null;
  const m = rest.length;
  const q = m - p; // artan sırada id'nin önünde kalacak nesne sayısı
  const asc = [...rest].reverse();
  const without = order.filter((x) => x !== id);
  let index;
  if (m === 0) return null;
  if (q < m) index = without.indexOf(asc[q]);
  else index = without.indexOf(asc[m - 1]) + 1;
  if (index < 0) return null;
  return index === order.indexOf(id) ? null : index;
}

/**
 * İşaretçi y'si ve satır orta noktaları (yukarıdan aşağı) → bırakma aralığı. Orta noktaya `tie` px'ten yakın işaretçi
 * (satırın tam ortasına bırakma) sürükleme yönüne göre çözülür: aşağı sürüklerken satırın altı, yukarı sürüklerken
 * üstü; böylece bir satırın üstüne bırakmak yer değiştirir. `from`: sürüklenen satırın görünen dizini.
 */
export function gapFromPointer(mids, y, { from = -1, tie = 0 } = {}) {
  let g = 0;
  for (let i = 0; i < mids.length; i++) {
    const d = y - mids[i];
    if (Math.abs(d) <= tie) {
      if (i > from) g++; // aşağı sürükleme: satırın altı; yukarı: üstü
    } else if (d > 0) g++;
  }
  return g;
}

/** Aralık → { row, edge } göstergesi (satırın üstü ya da son satırın altı); boş liste → null. */
export function dropIndicator(gap, count) {
  if (count <= 0) return null;
  return gap >= count ? { row: count - 1, edge: 'below' } : { row: gap, edge: 'above' };
}

/** Yeniden adlandırma girdisi → temiz ad ya da null (boş). Ad `maxLength` kod noktasına kırpılır. */
export function sanitizeName(raw, maxLength) {
  const s = [...String(raw ?? '').trim().replace(/\s+/g, ' ')].slice(0, maxLength).join('').trim();
  return s === '' ? null : s;
}

/**
 * Benzersiz ad: `base` kullanımda değilse aynen; değilse sondaki sayı atılıp `Ad 2`, `Ad 3`…
 * @param {string} base
 * @param {Iterable<string>} used
 */
export function uniqueName(base, used) {
  const set = new Set(used);
  if (!set.has(base)) return base;
  const stem = base.replace(/\s+\d+$/, '') || base;
  for (let n = 2; ; n++) {
    const candidate = `${stem} ${n}`;
    if (!set.has(candidate)) return candidate;
  }
}

/** Başlık satırı: "Sahne adı · N nesne". */
export function sceneTitle(state) {
  return `${state.meta.name} · ${displayIds(state).length} nesne`;
}

/**
 * Outliner satır modelleri (üstteki önce).
 * @param {object} state
 * @param {{ hasOperator: (type: string) => boolean,
 *   signalColors: Record<string, string>, maxDots: number }} o
 * @returns {{ id: string, name: string, type: string, enabled: boolean, missing: boolean, dots: string[] }[]}
 *   dots: bağlı sinyallerin renk token adları (tekrarsız, bağlantı kimliği sırasıyla, en çok maxDots)
 */
export function outlinerRows(state, o) {
  return buildRows(state, displayIds(state), o);
}

/** Çıktı efekti satırları (uygulanma sırasıyla, yukarıdan aşağı); `outlinerRows` biçimi + `target`, `targetWarn`. */
export function fxRows(state, o) {
  // fx satırına hedef alt metni (ADR-0042): `target` etiket, `targetWarn` "Hedef yok" uyarısı.
  return buildRows(state, fxIds(state), o).map((r) => {
    const t = targetLabel(state, state.nodes[r.id]);
    return { ...r, target: t.text, targetWarn: t.warn };
  });
}

function buildRows(state, ids, { hasOperator, signalColors, maxDots }) {
  const byTarget = new Map();
  for (const cid of Object.keys(state.connections).sort()) {
    const c = state.connections[cid];
    const list = byTarget.get(c.to.node) ?? [];
    list.push(c);
    byTarget.set(c.to.node, list);
  }
  return ids.map((id) => {
    const n = state.nodes[id];
    const dots = [];
    for (const c of byTarget.get(id) ?? []) {
      const src = state.nodes[c.from.node];
      const token = src && has(signalColors, src.type) ? signalColors[src.type] : null;
      if (token && !dots.includes(token)) dots.push(token);
      if (dots.length >= maxDots) break;
    }
    return { id, name: n.name, type: n.type, enabled: n.enabled, missing: !hasOperator(n.type), dots };
  });
}

const AUDIO_SOURCE = { none: 'Kaynak yok', mic: 'Mikrofon', file: 'Dosya' };
const AUDIO_STATUS = { off: '', starting: 'başlıyor…', running: '', denied: 'izin verilmedi', error: 'hata' };

/** Alt bilgi "Ses · …" satırı. audio: { source, status } (studio.inputs.audio) ya da yok. */
export function audioFooterText(audio) {
  if (!audio) return 'Ses · yok';
  const src = AUDIO_SOURCE[audio.source] ?? String(audio.source);
  const st = AUDIO_STATUS[audio.status] ?? String(audio.status ?? '');
  return st ? `Ses · ${src} (${st})` : `Ses · ${src}`;
}

/** Alt bilgi "Çıktı · Projektör W×H" satırı. */
export function outputFooterText(size) {
  return `Çıktı · Projektör ${size.width}×${size.height}`;
}

// ---- Kütüphane -----------------------------------------------------------------------------------------------------

/** Arama için katlama: Türkçe küçük harf, ı→i, aksan işaretleri atılır ("sekil" "Şekil"i bulur). */
export function foldText(s) {
  return String(s ?? '')
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** Kategorisiz öğelerin kümesi (`kind: 'signal'` hariç; o Sinyal'e düşer). */
export const OTHER_CATEGORY = 'Diğer';

/** `category` yokken `kind` → kategori (açık tablo; object, fx ve operator "Diğer"e düşer). */
const KIND_FALLBACK = Object.freeze([
  { kind: 'signal', category: 'Sinyal' },
  { kind: 'object', category: OTHER_CATEGORY },
  { kind: 'fx', category: OTHER_CATEGORY },
]);

/** Kütüphane grupları: kategori (`CATEGORIES` sırası) + sonda "Diğer". `id` = kategori adı. */
export const LIBRARY_GROUPS = Object.freeze([
  ...CATEGORIES.map((c) => Object.freeze({ id: c, label: c })),
  Object.freeze({ id: OTHER_CATEGORY, label: OTHER_CATEGORY }),
]);

/**
 * Kategori sırası: `order`'daki bilinen kategoriler önde (verilen sırada), kalanlar varsayılan sırada, "Diğer" sonda.
 * Filtre değil: hiçbir grup elenmez (ADR-0034). `order` boş/yok → varsayılan `LIBRARY_GROUPS`.
 */
export function orderedGroups(order = null) {
  if (!Array.isArray(order) || order.length === 0) return LIBRARY_GROUPS;
  const first = order.map((id) => LIBRARY_GROUPS.find((g) => g.id === id)).filter(Boolean);
  const rest = LIBRARY_GROUPS.filter((g) => !first.includes(g));
  return [...new Set([...first, ...rest])];
}

/** Manifestin kütüphane kategorisi: `category` → yoksa `signal` ise Sinyal, değilse Diğer. */
export function categoryOf(m) {
  if (m.category && CATEGORIES.includes(m.category)) return m.category;
  return KIND_FALLBACK.find((f) => f.kind === m.kind)?.category ?? OTHER_CATEGORY;
}

/**
 * Manifest listesi + arama (+ isteğe bağlı kategori süzgeci) → gruplu liste. Arama ad, açıklama, etiket ve kimlikte
 * (katlanmış, alt dize). Kaynak sırası (registry `order`) korunur; boş grup atılır. `category` boş/'all' → hepsi.
 * @param {{ id: string, kind: string, name: string, category?: string, description?: string, tags?: string[] }[]} manifests
 * @param {string} [query]
 * @param {string} [category]  kategori adı ya da 'all'
 * @param {string[]|null} [order]  kategori sırası (`orderedGroups`; proje türüne göre, ADR-0034)
 * @returns {{ id: string, label: string, items: object[] }[]}
 */
export function libraryGroups(manifests, query = '', category = 'all', order = null) {
  const q = foldText(query).trim();
  const match = (m) => {
    if (!q) return true;
    const hay = foldText([m.name, m.id, m.description, ...(m.tags ?? [])].join(' '));
    return q.split(/\s+/).every((term) => hay.includes(term));
  };
  const all = !category || category === 'all';
  return orderedGroups(order).filter((g) => all || g.id === category)
    .map((g) => ({ id: g.id, label: g.label, items: manifests.filter((m) => categoryOf(m) === g.id && match(m)) }))
    .filter((g) => g.items.length > 0);
}

/**
 * Kategori çipleri: Tümü + yalnız ≥1 öğeli kategoriler (CATEGORIES sırası, sonda gerekiyorsa Diğer). Sayılar arama dışı.
 * @returns {{ id: string, label: string, count: number }[]}
 */
export function categoryChips(manifests, order = null) {
  const counts = new Map();
  for (const m of manifests) counts.set(categoryOf(m), (counts.get(categoryOf(m)) ?? 0) + 1);
  return [
    { id: 'all', label: 'Tümü', count: manifests.length },
    ...orderedGroups(order).filter((g) => counts.has(g.id)).map((g) => ({ id: g.id, label: g.label, count: counts.get(g.id) })),
  ];
}

/** Gruplu listenin düz sırası (klavye gezinmesi için). */
export function flattenGroups(groups) {
  return groups.flatMap((g) => g.items);
}

/** Ayrıntı kartı sayıları: { params, bindable } (belirtimden; sayı + `bindable !== false`, kural modülüyle aynı). */
export function operatorStats(specs) {
  const list = Object.values(specs ?? {});
  return { params: list.length, bindable: list.filter(isBindable).length };
}

export function statsText({ params, bindable }) {
  return `${params} parametre · ${bindable} bağlanabilir`;
}

/** Klavye gezinmesi: mevcut öğe kimliği + yön → yeni kimlik (uçlarda durur; mevcut yoksa ilk/son). */
export function stepSelection(ids, current, dir) {
  if (ids.length === 0) return null;
  const i = ids.indexOf(current);
  if (i < 0) return dir > 0 ? ids[0] : ids[ids.length - 1];
  return ids[Math.min(ids.length - 1, Math.max(0, i + dir))];
}

// ---- Sinyal şeridi -------------------------------------------------------------------------------------------------

/**
 * Şerit çipleri: her sinyal düğümünün birincil çıkışı + bağlı çıkışları (düğüm sırası, çıkış sırası).
 * @param {object} state
 * @param {{ entryOf: (type: string) => (object|undefined), strip: { primary: Record<string,string>,
 *   beat?: { type: string, output: string, bpm?: string } }, signalColors: Record<string,string> }} o
 * @returns {{ key: string, nodeId: string, output: string, label: string, color: string|null, kind: 'bar'|'beat',
 *   min: number, max: number, bpmOutput: string|null }[]}
 */
export function stripChips(state, { entryOf, strip, signalColors }) {
  const bound = new Map(); // nodeId → Set(output)
  for (const c of Object.values(state.connections)) {
    const set = bound.get(c.from.node) ?? new Set();
    set.add(c.from.output);
    bound.set(c.from.node, set);
  }
  const signalNodes = state.order.map((id) => state.nodes[id]).filter((n) => n?.kind === 'signal' && entryOf(n.type));
  const perType = new Map();
  for (const n of signalNodes) perType.set(n.type, (perType.get(n.type) ?? 0) + 1);

  const chips = [];
  for (const n of signalNodes) {
    const entry = entryOf(n.type);
    const primary = has(strip.primary, n.type) ? strip.primary[n.type] : null;
    const wanted = new Set(bound.get(n.id) ?? []);
    if (primary) wanted.add(primary);
    const base = perType.get(n.type) > 1 ? n.name : entry.name;
    for (const output of Object.keys(entry.outputs)) {
      if (!wanted.has(output)) continue;
      const o = entry.outputs[output];
      const isBeat = strip.beat && strip.beat.type === n.type && strip.beat.output === output;
      chips.push({
        key: `${n.id}:${output}`,
        nodeId: n.id,
        output,
        label: `${base} · ${o.label ?? output}`,
        color: has(signalColors, n.type) ? signalColors[n.type] : null,
        kind: isBeat ? 'beat' : 'bar',
        min: o.min,
        max: o.max,
        bpmOutput: isBeat && strip.beat.bpm && has(entry.outputs, strip.beat.bpm) ? strip.beat.bpm : null,
      });
    }
  }
  return chips;
}

/**
 * Çipin bu kareki değeri. outputs: köprünün `signals.outputs(id)` sonucu (null → sinyal yok).
 * @returns {{ active: boolean, value: number, frac: number, bpm: number }}
 */
export function chipValue(chip, outputs) {
  const raw = outputs ? outputs[chip.output] : undefined;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return { active: false, value: chip.min, frac: 0, bpm: 0 };
  const span = chip.max - chip.min;
  const bpmRaw = chip.bpmOutput && outputs ? outputs[chip.bpmOutput] : 0;
  return {
    active: true,
    value: raw,
    frac: span > 0 ? clamp01((raw - chip.min) / span) : 0,
    bpm: Number.isFinite(bpmRaw) && bpmRaw > 0 ? bpmRaw : 0,
  };
}

/** Şerit yapısının imzası: yalnız çip kümesi değişince DOM yeniden kurulur. */
export function chipsSignature(chips) {
  return chips.map((c) => `${c.key}|${c.label}|${c.color}|${c.kind}`).join(';');
}
