// controls/noderef.js: `node` parametre kontrolü (F9b-4b; ADR-0027). Dinamik seçenekli açılır liste (`.st-select`):
// "Kamera bedeni" (değer '') + sahnedeki aday düğümler. Adaylar ve eksik durumu saf işlevlerdedir (DOM'suz sınanır);
// Inspector satırı yalnız bunları kontrole iletir. Graph'a yazmaz: seçim `onCommit(değer)` ile Inspector'a gider.
import { el } from '../dom.js';
import { acceptsNode } from '../../core/graph/rules.js';

/** Boş değerin ('') etiketi: kaynak seçilmezse kamera bedeni kullanılır. */
export const CAMERA_LABEL = 'Kamera bedeni';
/** Aday yokken satırın altındaki ipucu. */
export const NO_CANDIDATE_HINT = 'Sahnede görsel yok';
/** Kaynak dosyası bulunamadığında satırın altındaki ipucu (K169). */
export const MISSING_HINT = 'Görsel dosyası bulunamadı';

/**
 * Aday düğümler: graph sırasıyla (`state.order`) `accept`'e uyan, `selfId` olmayanlar. Uygunluk kural 10 ile aynı
 * (`rules.js acceptsNode`).
 * @param {{ nodes: object, order: string[] }} state
 * @param {(type: string) => object|undefined} entryOf registry.entry
 * @param {string} selfId
 * @param {string} accept
 * @returns {{ id: string, name: string }[]}
 */
export function nodeCandidates(state, entryOf, selfId, accept) {
  const list = [];
  for (const id of state.order) {
    const n = Object.hasOwn(state.nodes, id) ? state.nodes[id] : undefined;
    if (!n || id === selfId) continue;
    // Eksik operatörlü düğümde acceptsNode "kabul" der (başvuru korunur) ama listede önerilmez
    if (!entryOf(n.type) || !acceptsNode(accept, n, entryOf)) continue;
    list.push({ id, name: n.name });
  }
  return list;
}

/**
 * Satırın görünüm modeli: aday listesi, ipucu metni ve durum.
 * Geçerli değer adaylarda yoksa (ör. eksik operatörlü hedef) listeye kendi adıyla eklenir ki seçim yanlış gösterilmesin.
 * @returns {{ candidates: { id: string, name: string }[], hint: string, status: string|null }}
 */
export function nodeRefModel({ state, entryOf, selfId, accept, value, status }) {
  const candidates = nodeCandidates(state, entryOf, selfId, accept);
  if (typeof value === 'string' && value !== '' && !candidates.some((c) => c.id === value)) {
    const n = Object.hasOwn(state.nodes, value) ? state.nodes[value] : undefined;
    candidates.push({ id: value, name: n?.name ?? value });
  }
  const st = typeof status === 'string' ? status : null;
  let hint = '';
  if (st === 'missing') hint = MISSING_HINT;
  else if (candidates.length === 0) hint = NO_CANDIDATE_HINT;
  return { candidates, hint, status: st };
}

/** Aday listesinin imzası: değişmedikçe DOM yenilenmez. */
const signatureOf = (list) => JSON.stringify(list.map((c) => [c.id, c.name]));

/**
 * @param {object} o
 * @param {string} o.label aria-label
 * @param {string} o.value '' ya da düğüm kimliği
 * @param {{ id: string, name: string }[]} [o.candidates]
 * @param {(value: string) => void} [o.onCommit]
 * @returns {{ element: HTMLSelectElement, readonly value: string, set(v: string): void,
 *   setOptions(list: { id: string, name: string }[]): boolean, dispose(): void }}
 */
export function createNodeRef({ label, value, candidates = [], onCommit }) {
  const element = el('select', { className: 'st-select', 'aria-label': label });
  let options = [];
  let sig = null;
  let current = typeof value === 'string' ? value : '';
  const pick = (v = current) => {
    const i = options.findIndex((o) => o.value === v);
    element.selectedIndex = i >= 0 ? i : 0;
  };
  /** @returns {boolean} DOM yenilendi mi */
  const setOptions = (list) => {
    const s = signatureOf(list);
    if (s === sig) return false;
    sig = s;
    // Odaktayken (açık listede klavye gezintisi) vurgulu seçenek korunur; odak dışında kayıtlı değer uygulanır
    const focused = document.activeElement === element;
    const keep = focused ? options[element.selectedIndex]?.value : undefined;
    options = [{ value: '', label: CAMERA_LABEL }, ...list.map((c) => ({ value: c.id, label: c.name }))];
    element.replaceChildren(...options.map((o) => el('option', { value: o.value, textContent: o.label })));
    pick(keep ?? current);
    return true;
  };
  setOptions(candidates);
  element.addEventListener('change', () => {
    const v = options[element.selectedIndex]?.value ?? '';
    current = v;
    onCommit?.(v);
  });
  return {
    element,
    get value() {
      return options[element.selectedIndex]?.value ?? '';
    },
    set(v) {
      current = typeof v === 'string' ? v : '';
      if (document.activeElement !== element) pick();
    },
    setOptions,
    dispose() {},
  };
}

/**
 * Parametre anahtarlarını Temel / Gelişmiş gruplara ayırır (Inspector). Temel grupta önce `node` türü (Kaynak, K168),
 * sonra opacity (fx: `mix`), sonra manifest sırası; `node` parametresi yoksa sıra eskisi gibi (opacity önce).
 * @param {string[]} keys manifest sırası
 * @param {Record<string, { type: string, group?: string }>} specs
 */
export function groupParamKeys(keys, specs) {
  const list = [...keys];
  const i = list.indexOf('opacity');
  if (i > 0) list.unshift(...list.splice(i, 1));
  // fx (ADR-0030): platform parametresi `mix` temel grubun ilk satırı (K196); `mix` yalnız fx'te ayrılmıştır
  const m = list.indexOf('mix');
  if (m > 0 && specs.mix.group === 'temel') list.unshift(...list.splice(m, 1));
  const nodes = list.filter((k) => specs[k].type === 'node');
  if (nodes.length) list.splice(0, list.length, ...nodes, ...list.filter((k) => specs[k].type !== 'node'));
  const basic = [];
  const advanced = [];
  for (const k of list) (specs[k].group === 'gelismis' ? advanced : basic).push(k);
  return { basic, advanced };
}
