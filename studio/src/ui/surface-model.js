// surface-model.js: Sahne listesinde "Yüzeyler" grubunun saf mantığı (F20b1 Y14, ADR-0046, tasarım Liste A). DOM/GPU yok, Vitest ile sınanır.
// Kullanan: panels/scene.js (liste), context-menu.js ("Yüzeye taşı"). Kural kaynağı core/graph/rules.js `checkNodeSurface`
// (komut `node.setSurface` ile aynı işlev); burada yalnız Türkçe iletilere ve liste biçimine çevrilir.
//   surfaceColorIndex(i) / surfaceColorVar(i)  yüzey sırasından renk (tokens.css --surface-1..8; sıra döngüsel)
//   surfaceGroups(state, registry) → { main, surfaces }    Ana katman nesneleri + yüzey başına nesneler (üstteki önce)
//   canAssign(node, surface, registry) → { ok: true } | { ok: false, code, message }
//   moveOptions(state, registry, nodeId) → "Yüzeye taşı" seçenekleri (bağlam menüsü)
//   addSurfaceState(state, max) → { count, max, disabled, hint }
//   navItems(state) → yüzey kutusunun klavye sırası ({ kind: 'surface'|'node', id })
import { checkNodeSurface } from '../core/graph/rules.js';
import { config } from '../config.js';

const UI = config.surface.ui;

/** Beden ışığı reddi (tasarım Liste A metni). */
export const BODY_REJECT_MESSAGE = 'Beden ışığı kameraya hizalı; yüzeye atanamaz';

const MESSAGES = Object.freeze({
  'surface-body': BODY_REJECT_MESSAGE,
  'surface-unknown': 'Yüzey bulunamadı',
  invalid: 'Yalnız nesneler yüzeye atanır',
});

/** `registry`: `{ entry(type) }` ya da `entryOf(type)` işlevi (core/graph/fxTargets.js ile aynı kabul). */
const asEntryOf = (r) => (typeof r === 'function' ? r : (type) => r?.entry?.(type));

/** Yüzey sırası (0 tabanlı) → renk dizini 0..colors-1 (sıra döngüsel). */
export function surfaceColorIndex(index, colors = UI.colors) {
  const n = Number.isInteger(index) && index >= 0 ? index : 0;
  return n % colors;
}

/** Renk değişkeni adı (`--surface-1`..`--surface-8`; tokens.css). */
export const surfaceColorVar = (index, colors = UI.colors) => `--surface-${surfaceColorIndex(index, colors) + 1}`;

/**
 * Düğüm bu yüzeye (ya da `null` = ana katman) atanabilir mi? Beden ışığı ve nesne/fx dışı türler reddedilir.
 * fx yüzeye girerken kendi `targets`'ı komutça silinir (reddedilmez), bu yüzden kontrolde `targets` yok sayılır.
 * @param {{ id?: string, kind?: string, type?: string, name?: string }|null|undefined} node
 * @param {{ id: string }|null|undefined} surface `null` → ana katman (her zaman uygun, düğüm nesne/fx ise)
 * @param {{ entry(type: string): object|undefined }|((type: string) => object|undefined)} registry
 * @returns {{ ok: true } | { ok: false, code: string, message: string }}
 */
export function canAssign(node, surface, registry) {
  if (!node || (node.kind !== 'object' && node.kind !== 'fx')) return { ok: false, code: 'invalid', message: MESSAGES.invalid };
  if (surface === null) return { ok: true };
  if (!surface || typeof surface.id !== 'string') return { ok: false, code: 'surface-unknown', message: MESSAGES['surface-unknown'] };
  const { targets: _t, ...rest } = node;
  const e = checkNodeSurface({ ...rest, surface: surface.id }, new Set([surface.id]), asEntryOf(registry));
  return e ? { ok: false, code: e.code, message: MESSAGES[e.code] ?? e.message } : { ok: true };
}

/**
 * Sahne listesi grupları. `main`: yüzeye atanmamış nesneler (ana katman); `surfaces`: her yüzey (`state.surfaces` sırası) ve ona atanmış
 * nesneler. Nesneler üstteki (son çizilen) önce, `displayIds` ile aynı yön. Bilinmeyen yüzeye bağlı nesne (olmamalı) ana katmanda görünür.
 * @param {{ nodes: object, order: string[], surfaces?: { id: string, name: string, enabled: boolean }[] }} state
 * @returns {{ main: string[], surfaces: { id: string, name: string, enabled: boolean, index: number, objects: string[] }[] }}
 */
export function surfaceGroups(state) {
  const list = state.surfaces ?? [];
  const known = new Set(list.map((s) => s.id));
  const by = new Map(list.map((s) => [s.id, []]));
  const main = [];
  for (let i = state.order.length - 1; i >= 0; i--) {
    const id = state.order[i];
    const n = state.nodes[id];
    if (n?.kind !== 'object') continue;
    if (n.surface !== undefined && known.has(n.surface)) by.get(n.surface).push(id);
    else main.push(id);
  }
  return { main, surfaces: list.map((s, index) => ({ id: s.id, name: s.name, enabled: s.enabled, index, objects: by.get(s.id) })) };
}

/** Hiç yüzey var mı? Yoksa yüzey arayüzü (Inspector "Yüzey" seçicisi, bağlam menüsü öğeleri) gizlenir. */
export const hasSurfaces = (state) => (state.surfaces ?? []).length > 0;

/**
 * Bağlam menüsü "Yüzeye taşı" seçenekleri: her yüzey (geçerli olan işaretli, reddedilen pasif + gerekçe) + "Ana katmana al".
 * @returns {{ surfaces: { id: string, label: string, current: boolean, disabled: boolean, hint: string, index: number }[],
 *   main: { disabled: boolean, current: boolean } } | null}  düğüm yok / nesne değil / hiç yüzey yok → null
 */
export function moveOptions(state, registry, nodeId) {
  const node = state.nodes[nodeId];
  if (!node || node.kind !== 'object' || !hasSurfaces(state)) return null; // yüzey yokken "Yüzeye taşı"/"Ana katmana al" gösterilmez
  const surfaces = (state.surfaces ?? []).map((s, index) => {
    const v = canAssign(node, s, registry);
    return { id: s.id, label: s.name, current: node.surface === s.id, disabled: !v.ok || node.surface === s.id, hint: v.ok ? '' : v.message, index };
  });
  return { surfaces, main: { disabled: node.surface === undefined, current: node.surface === undefined } };
}

/**
 * "+ Yüzey ekle" durumu: sınırda devre dışı.
 * @returns {{ count: number, max: number, disabled: boolean, hint: string }}
 */
export function addSurfaceState(state, max) {
  const count = (state.surfaces ?? []).length;
  const disabled = count >= max;
  return { count, max, disabled, hint: disabled ? `En çok ${max} yüzey eklenebilir` : '' };
}

/** Yüzey kutusunun düz klavye sırası: yüzey satırı, ardından ona atanmış nesneler. */
export function navItems(state) {
  return surfaceGroups(state).surfaces.flatMap((s) => [{ kind: 'surface', id: s.id }, ...s.objects.map((id) => ({ kind: 'node', id }))]);
}

/** Klavye gezinmesi: mevcut öğe + yön → yeni öğe (uçlarda durur; mevcut yoksa ilk/son). */
export function stepNav(items, current, dir) {
  if (items.length === 0) return null;
  const i = current ? items.findIndex((x) => x.kind === current.kind && x.id === current.id) : -1;
  if (i < 0) return dir > 0 ? items[0] : items[items.length - 1];
  return items[Math.min(items.length - 1, Math.max(0, i + dir))];
}

// --- Inspector "Yüzey" bölümü (F20b1 Y15, Liste A) -------------------------------------------------------------------

/** Köşe sırası (`corners` düz dizisi: x0 y0 x1 y1 ...; çıktı uv'si, y aşağı). */
export const CORNER_NAMES = Object.freeze(['Sol-üst', 'Sağ-üst', 'Sağ-alt', 'Sol-alt']);
/** Köşe değeri hassasiyeti (ondalık basamak): yazılan değer buna yuvarlanır (hata ≤ 0,001). */
export const CORNER_DECIMALS = UI.cornerDecimals;

const SURFACE_ERRORS = Object.freeze({
  'surface-corners-range': 'Köşe çıktı alanının dışında kalıyor',
  'surface-corners-area': 'Yüzey çok küçük olurdu',
  'surface-corners-concave': 'Köşeler dışbükey bir dörtgen olmalı',
  'surface-aspect': 'En-boy bu aralıkta olmalı',
  'surface-quality': 'Kalite bu aralıkta olmalı',
  'surface-opacity': 'Opaklık 0 ile 1 arasında olmalı',
  'surface-targets': 'Efekt nesne hedefi taşıyorsa yüzeye atanamaz',
  ...MESSAGES,
});

/** Komut ret kodu → kısa Türkçe ileti (bilinmeyen: komutun kendi iletisi ya da genel). */
export function surfaceErrorMessage(error) {
  const code = error?.code;
  if (code && code.startsWith('surface-mask-')) return 'Maske geçersiz';
  return SURFACE_ERRORS[code] ?? error?.message ?? 'Değer kabul edilmedi';
}

/** Köşe alanı metni (3 ondalık, nokta ayraç; params.js formatValue ile aynı biçim). */
export const formatCorner = (v) => (Number.isFinite(v) ? (v.toFixed(CORNER_DECIMALS).replace(/^-0\.0+$/, '0.000')) : '—');

/** Alan metni → sayı (virgül kabul; boş/sayı değil → null). */
export function parseNumberInput(text) {
  const s = String(text ?? '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Köşe alanı → `corners` yaması. `axis` 0 = X, 1 = Y. Değer 3 ondalığa yuvarlanır; ayrışmıyorsa `changed: false`.
 * @returns {{ ok: true, corners: number[], changed: boolean } | { ok: false }}  metin sayı değilse ya da köşe dizisi bozuksa ok:false
 */
export function cornerPatch(corners, index, axis, text) {
  const n = parseNumberInput(text);
  const at = index * 2 + axis;
  if (n === null || !Array.isArray(corners) || corners.length !== 8 || !(at >= 0 && at < 8)) return { ok: false };
  const f = 10 ** CORNER_DECIMALS;
  const v = Math.round(n * f) / f;
  const next = corners.slice();
  next[at] = v === 0 ? 0 : v;
  return { ok: true, corners: next, changed: next[at] !== corners[at] };
}

/** En-boy segmenti seçenekleri: `aspect` değeri (0 = çıktı) ya da `null` (Serbest: sayı alanı açılır). */
export const ASPECT_OPTIONS = Object.freeze([
  { id: 'output', label: 'Çıktı', aspect: 0 },
  ...UI.aspectPresets.map((p) => ({ id: p.id, label: p.id, aspect: p.w / p.h })),
  { id: 'free', label: 'Serbest', aspect: null },
]);
const ASPECT_TOLERANCE = UI.aspectTolerance;

/** `aspect` → segment kimliği: çıktı / hazır oran (±0,001) / serbest. */
export function aspectMode(aspect) {
  const hit = ASPECT_OPTIONS.find((o) => o.aspect !== null && Math.abs(o.aspect - aspect) <= (o.aspect === 0 ? 0 : ASPECT_TOLERANCE));
  return hit ? hit.id : 'free';
}

/** Segment kimliği → `aspect` değeri; `free` için çağıranın verdiği geçerli değer (`current`) korunur. */
export function aspectForMode(mode, current) {
  const o = ASPECT_OPTIONS.find((x) => x.id === mode);
  return o && o.aspect !== null ? o.aspect : current;
}

/** Maske özeti: nokta sayısı ya da "Yok". */
export function maskSummary(mask) {
  const n = Array.isArray(mask) ? mask.length / 2 : 0;
  return n >= 1 ? { has: true, count: n, text: `${n} nokta` } : { has: false, count: 0, text: 'Yok' };
}

/** Yüzeye atanmış fx'ler (çizim sırasıyla): [{ id, name }]. */
export function surfaceFxList(state, surfaceId) {
  return state.order.filter((id) => state.nodes[id]?.kind === 'fx' && state.nodes[id].surface === surfaceId).map((id) => ({ id, name: state.nodes[id].name }));
}

/**
 * Nesne/fx Inspector "Yüzey" seçicisi: değer `''` (Ana katman) ya da yüzey kimliği; reddedilen seçenek pasif + gerekçe.
 * `locked`: tüm yüzey seçenekleri reddedildiyse (beden ışığı) seçici tümüyle pasif ve `hint` gösterilir.
 * @returns {{ value: string, options: { value: string, label: string, disabled: boolean, hint: string }[], locked: boolean, hint: string } | null}
 */
export function surfaceChoices(state, registry, nodeId) {
  const node = state.nodes[nodeId];
  if (!node || (node.kind !== 'object' && node.kind !== 'fx')) return null;
  const list = state.surfaces ?? [];
  const surfaces = list.map((s) => {
    const v = canAssign(node, s, registry);
    return { value: s.id, label: s.name, disabled: !v.ok, hint: v.ok ? '' : v.message };
  });
  const locked = surfaces.length > 0 && surfaces.every((o) => o.disabled) && surfaces[0].hint === BODY_REJECT_MESSAGE;
  return {
    value: node.surface !== undefined && list.some((s) => s.id === node.surface) ? node.surface : '',
    options: [{ value: '', label: 'Ana katman', disabled: false, hint: '' }, ...surfaces],
    locked,
    hint: locked ? BODY_REJECT_MESSAGE : '',
  };
}

/** Test deseninin geçerli hâli: gösterilen yüzey hâlâ varsa aynı, yoksa null ('all' korunur). */
export function reconcileTestPattern(current, state) {
  if (current == null || current === 'all') return current ?? null;
  return (state.surfaces ?? []).some((s) => s.id === current) ? current : null;
}

/**
 * Nesne yüzeye girince hedefinden çıkarılacak efektler (`node.setSurface` komutu ADR-0046 §2 uyarınca nesneyi her fx `targets`'ından çıkarır).
 * Dispatch ÖNCESİ durumdan hesaplanır. Ana katmana dönüş (`surfaceId` null) ya da fx/yok düğüm: boş dizi.
 * @returns {string[]} etkilenen fx kimlikleri
 */
export function fxLostOnAssign(state, nodeId, surfaceId) {
  const node = state.nodes[nodeId];
  if (!node || node.kind !== 'object' || surfaceId == null) return [];
  return state.order.filter((id) => state.nodes[id]?.kind === 'fx' && state.nodes[id].targets?.includes(nodeId));
}

/** `fxLostOnAssign` sayısı → kullanıcı iletisi (0 → null). */
export function fxLostMessage(count) {
  return count > 0 ? `Nesne yüzeye taşındı; ${count} efektin hedefinden çıkarıldı` : null;
}

/**
 * Test deseni tutucusu (F20b2): Inspector "Test deseni" düğmesi ile Yüzeyler görünümü `T` tuşu aynı oturum durumunu paylaşır. `apply(id|'all'|null)` renderer'a
 * yazar (`surfaces.setTestPattern`); değişince aboneler çağrılır. Dosyaya/geri al'a girmez.
 * @param {(id: string|null) => void} apply
 * @returns {{ get(): string|null, set(v: string|null): boolean, toggle(id: string): boolean, subscribe(fn: () => void): () => void }}
 */
export function createTestPatternHolder(apply) {
  let current = null;
  const subs = new Set();
  const holder = {
    get: () => current,
    set(v) {
      const next = v ?? null;
      if (next === current) return false;
      current = next;
      apply?.(next);
      for (const fn of [...subs]) fn();
      return true;
    },
    toggle: (id) => holder.set(current === id ? null : id),
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
  return holder;
}
