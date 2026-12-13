// palette.js: palet eklendiği anda sahnedeki nesne renklerini palete çekme (ADR-0037 §4 "Çekme"). Saf: DOM/store yok.
// Yalnız komut listesi üretir; çağıran (ui/panels/library.js addOperator, ui/dnd.js) `node.add palet` ile aynı geri al adımında uygular.
// Kapsam: yalnız `kind: 'object'` düğümlerin `type: 'color'` + `group: 'temel'` + bağlanabilir parametreleri; fx/signal ve platform rengi çekilmez.

/** Palet düğümünün çıkış yuvası adı (`c1`..). */
const slot = (n) => `c${n}`;

/**
 * @param {{ nodes: object, order: string[], connections: object }} state  palet eklendikten sonraki durum
 * @param {{ entry(type: string): object|undefined }} registry  graph kaydı (store.registry)
 * @param {string} paletId  palet düğümünün kimliği
 * @param {number} count  paletteki renk sayısı (yuvalar c1..c<count>, döngüsel)
 * @returns {object[]} `connection.add` komutları (nesne sırası × parametre sırası)
 */
export function paletteAdoptCommands(state, registry, paletId, count) {
  const n = Math.floor(count);
  if (!(n >= 1)) return [];
  const bound = new Set();
  for (const c of Object.values(state.connections ?? {})) bound.add(`${c.to.node}\u0000${c.to.param}`);
  const cmds = [];
  let i = 0;
  for (const id of state.order ?? []) {
    const node = state.nodes[id];
    if (!node || node.kind !== 'object') continue;
    const specs = registry.entry(node.type)?.specs;
    if (!specs) continue; // eksik operatör
    for (const [param, spec] of Object.entries(specs)) {
      if (spec.type !== 'color' || spec.group !== 'temel' || spec.bindable === false) continue;
      if (bound.has(`${id}\u0000${param}`)) continue;
      cmds.push({ type: 'connection.add', kind: 'palette', from: { node: paletId, output: slot((i % n) + 1) }, to: { node: id, param } });
      i += 1;
    }
  }
  return cmds;
}

/**
 * Palet türü eklendiyse çekmeyi uygular: her `connection.add` aynı `coalesceKey` ile (node.add ile birlikte tek geri al adımı).
 * Tek tek başarısızlık yok sayılır (kural reddi çekmeyi durdurmaz). Çağıran `node.add`'i aynı `coalesceKey` ile göndermiş olmalı.
 * @param {{ state: object, registry: object, dispatch: Function }} store
 * @param {string} paletId
 * @param {string} coalesceKey
 * @returns {number} eklenen bağ sayısı
 */
export function adoptIntoPalette(store, paletId, coalesceKey) {
  const count = store.state.nodes[paletId]?.params?.count;
  let added = 0;
  for (const cmd of paletteAdoptCommands(store.state, store.registry, paletId, count)) {
    if (store.dispatch(cmd, { coalesceKey }).ok) added += 1;
  }
  return added;
}

let adoptSeq = 0;

/**
 * `node.add` + (palet ise) çekme, tek geri al adımı. Kullanıcı eklemesi için; proje yüklemede çağrılmaz.
 * @param {{ state: object, registry: object, dispatch: Function }} store
 * @param {object} cmd  `node.add` komutu
 * @param {string} paletType  config.palette.type
 * @returns {{ ok: boolean, id?: string, error?: object }}
 */
export function dispatchAddWithAdopt(store, cmd, paletType) {
  if (cmd.operator !== paletType) return store.dispatch(cmd);
  // Kimlik node.add'den sonra bilinir: ekleme ve bağlar oturuma özgü tek anahtarı paylaşır (history.record birleştirir).
  adoptSeq += 1;
  const key = `palette-adopt:${adoptSeq}`;
  const r = store.dispatch(cmd, { coalesceKey: key });
  if (!r.ok) return r;
  adoptIntoPalette(store, r.id, key);
  return r;
}
