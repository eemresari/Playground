// fx-target-model.js: nesneye özel efekt hedeflerinin arayüz mantığı (ADR-0042 §8). Saf: DOM/GPU yok, Vitest ile sınanır.
// Kullanan: panels/scene.js (nesne satırına bırakma), edit görünümü (bırakma), Inspector "Hedef" bölümü, outliner-model.js.
// Kural kaynağı `core/graph/fxTargets.js` (`targetable`, `layerKey`); komut `node.setTargets` / `node.add { targets }`.

import { targetable, layerKey } from '../core/graph/fxTargets.js';

const has = (obj, key) => obj != null && typeof key === 'string' && Object.hasOwn(obj, key);
const nodeOf = (state, id) => (has(state.nodes, id) ? state.nodes[id] : undefined);
const nameOf = (state, id) => nodeOf(state, id)?.name || id;

/** Boş olmayan hedefli fx kimlikleri (graph sırasıyla). */
function targetedFx(state) {
  return state.order.filter((id) => {
    const n = nodeOf(state, id);
    return n?.kind === 'fx' && Array.isArray(n.targets) && n.targets.length > 0;
  });
}

/**
 * Hedeflenebilir nesneler, graph sırasıyla (`state.order`); beden ışığı ve nesne olmayanlar hariç.
 * @param {{ nodes: object, order: string[] }} state
 * @param {{ entry(type: string): object|undefined }|((type: string) => object|undefined)} registry
 * @returns {{ id: string, name: string }[]}
 */
export function targetableNodes(state, registry) {
  const out = [];
  for (const id of state.order) {
    const n = nodeOf(state, id);
    if (n && targetable(n, registry)) out.push({ id, name: n.name || id });
  }
  return out;
}

/**
 * fx'i bir yere bırakma → hedef kararı (nesne satırı / sahnedeki nesne / boş alan).
 *  - `hitId` boş/null → `targets: null` (tüm çıktı).
 *  - nesne üstü → `targets: [id]`.
 *  - nesne zaten bir fx katmanında → o katmanın tüm kümesi, `joined: true` (ADR-0042 §2: örtüşme yok, katmana katılır).
 *  - bodyLight / nesne olmayan / bilinmeyen → `rejected: true` + `reason` (Türkçe); `targets: null`.
 * @returns {{ targets: string[]|null, joined: boolean, rejected: boolean, reason?: string }}
 */
export function resolveFxDrop(state, registry, hitId) {
  if (hitId == null || hitId === '') return { targets: null, joined: false, rejected: false };
  const n = nodeOf(state, hitId);
  if (!n) return { targets: null, joined: false, rejected: true, reason: 'Nesne bulunamadı' };
  if (!targetable(n, registry)) {
    const reason = n.kind !== 'object' ? 'Yalnız nesneler hedeflenebilir' : 'Beden efektine efekt uygulanamaz';
    return { targets: null, joined: false, rejected: true, reason };
  }
  for (const fxId of targetedFx(state)) {
    const set = state.nodes[fxId].targets;
    if (set.includes(hitId)) return { targets: [...new Set(set)], joined: true, rejected: false };
  }
  return { targets: [hitId], joined: false, rejected: false };
}

/**
 * Hedef etiketi (Sahne satırı alt metni, Inspector başlığı). `fx`: düğüm ya da kimlik.
 *  - `targets` yok → "Tüm çıktı"; `[]` → "Hedef yok" (`warn: true`); 1-2 hedef → "A" / "A, B"; daha çok → "A +N".
 * @returns {{ text: string, warn: boolean }}
 */
export function targetLabel(state, fx) {
  const node = typeof fx === 'string' ? nodeOf(state, fx) : fx;
  const targets = node?.targets;
  if (node?.surface !== undefined) { // yüzeyli fx (ADR-0046): hedefi o yüzeyin içeriği
    const sf = (state.surfaces ?? []).find((x) => x.id === node.surface);
    return { text: `Yüzey: ${sf?.name ?? node.surface}`, warn: false };
  }
  if (!Array.isArray(targets)) return { text: 'Tüm çıktı', warn: false };
  if (targets.length === 0) return { text: 'Hedef yok', warn: true };
  const names = targets.map((id) => nameOf(state, id));
  if (names.length <= 2) return { text: names.join(', '), warn: false };
  return { text: `${names[0]} +${names.length - 1}`, warn: false };
}

/**
 * Inspector "Hedef" onay listesi: hedeflenebilir her nesne için bir satır. Bir işaret değişimi başka bir fx'in kümesiyle
 * KISMİ örtüşme yaratacaksa (ekleme ya da çıkarma; eşit küme katmanı paylaşır) satır pasif + ipucu olur.
 * `maxTargets` (config fx.maxTargets): sınırdayken işaretsiz satırlar pasif + "En çok N nesne" ipucu.
 * @returns {{ id: string, label: string, checked: boolean, disabled: boolean, hint: string }[]}  fx yoksa `[]`
 */
export function targetListState(state, registry, fxId, maxTargets = Infinity) {
  const fx = nodeOf(state, fxId);
  if (!fx || fx.kind !== 'fx') return [];
  const current = Array.isArray(fx.targets) ? [...new Set(fx.targets)] : [];
  const others = targetedFx(state).filter((id) => id !== fxId).map((id) => state.nodes[id]);
  return targetableNodes(state, registry).map(({ id, name }) => {
    const checked = current.includes(id);
    const next = checked ? current.filter((t) => t !== id) : [...current, id];
    let blocker = null;
    if (next.length > 0) {
      const key = layerKey(next);
      for (const o of others) {
        if (layerKey(o.targets) === key) continue;
        const theirs = new Set(o.targets);
        if (next.some((t) => theirs.has(t))) { blocker = o; break; }
      }
    }
    if (!blocker && !checked && current.length >= maxTargets) return { id, label: name, checked, disabled: true, hint: `En çok ${maxTargets} nesne` };
    return { id, label: name, checked, disabled: blocker !== null, hint: blocker ? `Başka efekt katmanında: ${blocker.name || blocker.id}` : '' };
  });
}
