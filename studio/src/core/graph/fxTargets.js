// fxTargets.js: nesneye özel efekt hedefleri (ADR-0042). Saf: three/DOM/platform yok; graph/render'a bağımlı değil.
//   · `targetable`: bir düğüm fx hedefi olabilir mi.
//   · `checkFxTargets`: bir fx düğümünün `targets` listesi kuralları (komut + dosya yüklemesi aynı işlevi kullanır).
//   · `layerKey`: hedef kümesinin sıra-bağımsız kimliği.
//   · `planFxLayers`: hedefli fx'leri katmanlara böler (render köprüsü E3 bu planı uygular).
// Hata kodları: fx-target-unknown | fx-target-kind | fx-target-body | fx-target-overlap | surface-targets (yüzeye atanmış nesne hedef olamaz, ADR-0046 §2).

const has = (obj, key) => obj != null && typeof key === 'string' && Object.hasOwn(obj, key);

/** Kayıt (`{ entry(type) }`) ya da `entryOf(type)` işlevi → işlev. */
const asEntryOf = (r) => (typeof r === 'function' ? r : (type) => r?.entry?.(type));

/** Küme kimliği: tekrarsız, sıralı kimlikler. Sıra önemsiz; aynı küme aynı anahtar. */
export function layerKey(targets) {
  return [...new Set(targets)].sort().join(',');
}

/**
 * Düğüm fx hedefi olabilir mi: `kind: 'object'`, beden ışığı vermeyen (manifest `bodyLight` değil) ve yüzeye atanmamış (`surface` yok). Eksik operatörlü
 * `object` düğümü hedeflenebilir (türü bilinmiyor; çizilmez, dosya kaybolmaz).
 * @param {{ kind?: string, type?: string }|undefined} node
 * @param {{ entry(type: string): object|undefined }|((type: string) => object|undefined)} registry
 */
export function targetable(node, registry) {
  return targetProblem(node, asEntryOf(registry)) === null;
}

/** @returns {'fx-target-unknown'|'fx-target-kind'|'fx-target-body'|'surface-targets'|null} */
function targetProblem(node, entryOf) {
  if (!node) return 'fx-target-unknown';
  if (node.kind !== 'object') return 'fx-target-kind';
  if (entryOf(node.type)?.bodyLight === true) return 'fx-target-body';
  if (node.surface !== undefined) return 'surface-targets';
  return null;
}

const MESSAGES = {
  'fx-target-unknown': (id) => `hedef nesne yok: ${id}`,
  'fx-target-kind': (id) => `hedef bir nesne olmalı: ${id}`,
  'fx-target-body': (id) => `beden efektine efekt uygulanamaz: ${id}`,
  'surface-targets': (id) => `yüzeye atanmış nesne efekt hedefi olamaz: ${id}`,
  'fx-target-overlap': (id) => `nesne başka bir efekt katmanında: ${id}`,
};

/**
 * Bir fx düğümünün hedef listesini denetler (ilk hata). Biçim (dizi, tekrarsız, ≤ maxTargets) şemanın işidir.
 * @param {{ id: string, targets?: string[] }} node  denetlenen fx (`targets` yoksa hata yok)
 * @param {{ nodeOf(id: string): object|undefined,
 *           entryOf: (type: string) => object|undefined,
 *           others: Iterable<{ id: string, targets?: string[] }> }} ctx
 *   `others`: karşılaştırılacak DİĞER fx düğümleri (kendisi atlanır; `targets` yoksa atlanır)
 * @returns {{ code: string, message: string, index: number } | null}
 */
export function checkFxTargets(node, ctx) {
  const targets = node.targets;
  if (!Array.isArray(targets)) return null;
  const fail = (code, index) => ({ code, message: MESSAGES[code](targets[index]), index });
  for (let i = 0; i < targets.length; i++) {
    const id = targets[i];
    if (id === node.id) return fail('fx-target-kind', i);
    const problem = targetProblem(ctx.nodeOf(id), ctx.entryOf);
    if (problem) return fail(problem, i);
  }
  if (targets.length === 0) return null;
  const key = layerKey(targets);
  for (const other of ctx.others) {
    if (other.id === node.id || !Array.isArray(other.targets) || other.targets.length === 0) continue;
    if (layerKey(other.targets) === key) continue; // eşit küme aynı katmanı paylaşır
    const theirs = new Set(other.targets);
    const i = targets.findIndex((t) => theirs.has(t));
    if (i >= 0) return fail('fx-target-overlap', i);
  }
  return null;
}

/**
 * Hedefli fx'leri katmanlara böler (ADR-0042 §2, §5, §7).
 *  - `targets` yok → tüm-çıktı fx (`global`; `maxActive` ayrı sayılır, burada sınırlanmaz).
 *  - `surface` taşıyan fx (ADR-0046) → bu plana hiç girmez (yüzey zinciri köprüde kurulur).
 *  - `targets: []` → atıl: katman ve halka üretmez.
 *  - Aynı küme tek katman; fx sırası `state.order`; katman sırası kümenin ilk fx'inin sırasına göre.
 *  - Etkin değil (`enabled: false`), `mix = 0`, geçit (`fx.gate`) kapalı ya da bilinmeyen operatör → halka kurmaz.
 *    Hedeflerden `enabled: false`/eksik olanlar katman hedefinden düşer; hiç hedef kalmazsa katman kurulmaz.
 *  - `maxLayers` aşan katmanlar atlanır; toplam halka `maxLayerRings`'i aşarsa kalan halkalar atlanır. Atlananlar `skipped`.
 * @param {{ nodes: object, order: string[] }} state
 * @param {{ entry(type: string): object|undefined }|((type: string) => object|undefined)} registry
 * @param {{ maxLayers: number, maxLayerRings: number, isMixBound?: (fxId: string) => boolean }} caps  config.fx (+ isteğe bağlı `isMixBound`:
 *   fx'in `mix` parametresi bir sinyale bağlı mı; bağlıysa statik `mix <= 0` fx'i atlatmaz)
 * @returns {{ layers: { key: string, targets: string[], fx: string[] }[],
 *             skipped: { key: string, targets: string[], fx: string[], reason: 'maxLayers'|'maxLayerRings' }[],
 *             global: string[] }}
 */
export function planFxLayers(state, registry, caps) {
  const entryOf = asEntryOf(registry);
  const groups = new Map(); // key → { key, targets, fx: [] } (ilk fx sırasıyla eklenir)
  const global = [];
  for (const id of state.order) {
    const node = has(state.nodes, id) ? state.nodes[id] : undefined;
    if (!node || node.kind !== 'fx' || node.enabled === false) continue;
    if (node.surface !== undefined) continue; // yüzeyli fx kendi yüzeyinin zincirine girer (ADR-0046): ne katman ne tüm-çıktı
    const entry = entryOf(node.type);
    if (!entry) continue;
    const gate = entry.manifest?.fx?.gate;
    if (gate != null && node.params?.[gate] !== true) continue;
    const mix = node.params?.mix;
    // Statik mix 0 → halka yok; ama mix bir sinyale BAĞLIYSA taban değeri anlamsız (sinyal 0↔1 gezer): fx etkin sayılır, katman
    // sökülüp kurulmaz (fx.js mix = 0'ı geçirir; yeniden kurulum yalnız graph/fx kümesi değişince).
    const mixBound = typeof caps.isMixBound === 'function' && caps.isMixBound(id);
    if (!mixBound && typeof mix === 'number' && mix <= 0) continue;
    if (!Array.isArray(node.targets)) {
      global.push(id);
      continue;
    }
    if (node.targets.length === 0) continue;
    const live = node.targets.filter((t) => has(state.nodes, t) && state.nodes[t].enabled !== false);
    if (live.length === 0) continue;
    const key = layerKey(node.targets);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, targets: [...new Set(live)], fx: [] }));
    g.fx.push(id);
  }
  const layers = [];
  const skipped = [];
  let rings = 0;
  for (const g of groups.values()) {
    if (layers.length >= caps.maxLayers) {
      skipped.push({ ...g, reason: 'maxLayers' });
      continue;
    }
    const room = Math.max(0, caps.maxLayerRings - rings);
    const fit = g.fx.slice(0, room);
    const over = g.fx.slice(room);
    if (over.length) skipped.push({ key: g.key, targets: g.targets, fx: over, reason: 'maxLayerRings' });
    if (fit.length === 0) continue;
    rings += fit.length;
    layers.push({ key: g.key, targets: g.targets, fx: fit });
  }
  return { layers, skipped, global };
}
