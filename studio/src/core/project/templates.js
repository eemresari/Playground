// templates.js: proje türleri ve başlangıç şablonları (ADR-0034). Saf: three/DOM/platform yok.
// Sayılar ve etiketler `config.project.templates` içinde. Giriş ekranı bu modülün çıktısını gösterir; yeni proje
// `buildStarterState` ile kurulur (normal yükleme denetiminden geçer: store.load → validateState).
import { config as defaultConfig } from '../../config.js';
import { createStore } from '../graph/store.js';

const T = defaultConfig.project.templates;

/** Proje türleri (sıralı): { id, title, desc, key, signal, defaults, libraryOrder }. */
export const PROJECT_TYPES = Object.freeze(T.types.map((t) => Object.freeze({ ...t })));
/** Başlangıç öğeleri: { id, label, operatorId, signal }. */
export const STARTER_ITEMS = Object.freeze(T.starterItems.map((i) => Object.freeze({ ...i })));

const typeOf = (tur) => PROJECT_TYPES.find((t) => t.id === tur) ?? PROJECT_TYPES.find((t) => t.id === 'bos');
const itemOf = (id) => STARTER_ITEMS.find((i) => i.id === id);

/** Türün varsayılan öğe kimlikleri (kopya). */
export const defaultItemsFor = (tur) => [...typeOf(tur).defaults];

/** Kütüphane paneli kategori sırası (ilgili olanlar önde; tam liste). Bilinmeyen/boş tür → 'bos'. */
export const libraryOrderFor = (tur) => [...typeOf(tur).libraryOrder];

/**
 * Öğelerin operatör `needs`'inden platform girdileri: { camera, segmentation, hand, audio } (boolean).
 * @param {string[]} itemIds  STARTER_ITEMS kimlikleri (bilinmeyen atlanır)
 * @param {{ get(id: string): any }} registry  operatör Map'i ya da createRegistry sonucu
 */
export function derivedInputs(itemIds, registry) {
  const out = Object.fromEntries(T.inputOrder.map((k) => [k, false]));
  for (const id of itemIds) {
    const item = itemOf(id);
    const needs = (item && registry.get(item.operatorId)?.needs) ?? [];
    for (const n of needs) for (const input of T.needsToInputs[n] ?? []) out[input] = true;
  }
  return out;
}

/** Seçili öğeler türün varsayılanından farklı mı (sıra önemsiz). Giriş ekranında "karma" etiketi için. */
export function isMixed(tur, itemIds) {
  const def = typeOf(tur).defaults;
  const set = new Set(itemIds);
  return set.size !== def.length || def.some((id) => !set.has(id));
}

/**
 * Şablonlu başlangıç durumu. Canlı store'a dokunmaz (geçici store: geçmiş/dinleyici etkilenmez); sonuç donmuş durumdur,
 * çağıran `store.load(state)` ile yükler.
 * @param {{ store: { registry, config }, tur: string, items?: string[], name?: string, now?: () => Date }} o
 *   name verilirse proje adı (meta.name) olur; yoksa config.project.defaultName (F16, ADR-0039: dosya adı = meta.name).
 *   items verilmezse türün varsayılanları. Bilinmeyen öğe kimliği ya da kayıtta olmayan operatör atlanır.
 * @returns {{ ok: true, state: object } | { ok: false, error: object }}
 */
export function buildStarterState({ store, tur, items, name, now }) {
  const kind = typeOf(tur).id;
  const scratch = createStore({ registry: store.registry, config: store.config, now });
  const loaded = scratch.load(scratch.emptyState({ tur: kind, ...(typeof name === 'string' && name ? { name } : {}) }));
  if (!loaded.ok) return loaded;
  for (const id of items ?? defaultItemsFor(kind)) {
    const item = itemOf(id);
    if (!item || !scratch.registry.get(item.operatorId)) continue;
    const r = scratch.dispatch({ type: 'node.add', operator: item.operatorId });
    if (!r.ok) return r;
  }
  return { ok: true, state: scratch.state };
}
