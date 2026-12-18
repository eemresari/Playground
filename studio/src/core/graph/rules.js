// rules.js: graph kuralları (ADR-0017 §2). Dosya yüklemesi (schema.js rawCheck) ve komutlar (commands.js) AYNI
// işlevleri kullanır. Saf: three/DOM/platform yok.
//
// Prototip güvenliği (kural 2): tüm sözlük aramaları `Object.hasOwn` ile; `in` ve çıplak `obj[id]` doğruluk
// sınaması yok. `constructor`, `toString`, `hasOwnProperty` geçerli kimliklerdir.

import { checkFxTargets } from './fxTargets.js';
import { checkSurface } from './surfaces.js';

/** Sözlükte kendi anahtarı varsa değeri, yoksa undefined. */
export const own = (obj, key) => (obj != null && typeof key === 'string' && Object.hasOwn(obj, key) ? obj[key] : undefined);

export const getNode = (state, id) => own(state.nodes, id);
export const getConnection = (state, id) => own(state.connections, id);

/** Kural hatası: code (makine), message (Türkçe), field (bağlantı içi yol: 'from.node', 'to.param', ...). */
const ruleError = (code, message, field) => ({ code, message, field });

/**
 * Bağlantı kuralları 4, 5 ve "kendine bağlantı" + eşleme aralığı. Döngü ayrıca (`createsCycle`).
 * `kind: 'palette'` (ADR-0037 §3): kaynak `ctx.palette.type` türünde düğüm, çıkış `c1..c<maxColors>`, hedef `color`, `map` yok.
 * @param {object} conn  { id, kind?: 'signal'|'palette', from: { node, output }, to: { node, param }, map? }
 * @param {{ nodeOf(id: string): object|undefined, entryOf(type: string): object|undefined,
 *           isBound(node: string, param: string, exceptId: string): boolean,
 *           palette?: { type: string, slotPattern: string, maxColors: number } }} ctx  `palette`: yalnız `palette` bağlarında gerekir
 * @returns {{ code, message, field } | null}
 */
export function checkConnection(conn, ctx) {
  if (conn.kind === 'palette') return checkPaletteConnection(conn, ctx);
  const from = ctx.nodeOf(conn.from.node);
  if (!from) return ruleError('missing-node', `var olmayan düğüm: ${conn.from.node}`, 'from.node');
  const to = ctx.nodeOf(conn.to.node);
  if (!to) return ruleError('missing-node', `var olmayan düğüm: ${conn.to.node}`, 'to.node');
  if (conn.from.node === conn.to.node) return ruleError('self-connection', 'düğüm kendine bağlanamaz', 'to.node');
  if (from.kind !== 'signal') return ruleError('not-signal', `${conn.from.node} bir sinyal düğümü değil`, 'from.node');

  const fromEntry = ctx.entryOf(from.type);
  if (fromEntry && !Object.hasOwn(fromEntry.outputs, conn.from.output)) {
    return ruleError('unknown-output', `${from.type} sinyalinde "${conn.from.output}" çıkışı yok`, 'from.output');
  }
  const toEntry = ctx.entryOf(to.type);
  if (toEntry) {
    const spec = own(toEntry.specs, conn.to.param);
    if (!spec) return ruleError('unknown-param', `${to.type} türünde "${conn.to.param}" parametresi yok`, 'to.param');
    // ADR-0037 §2: yalnız `number` ve `color` bağlanır (bool/enum/text/node/asset hâlâ değil).
    const isColor = spec.type === 'color';
    if ((spec.type !== 'number' && !isColor) || spec.bindable === false) {
      return ruleError('not-bindable', `"${conn.to.param}" parametresi bağlanamaz`, 'to.param');
    }
    if (conn.map) {
      const [a, b] = conn.map.range;
      // Renk hedefte aralık paletin dilimidir: [0,1] içinde; uçlar `map.colors` zorunlu.
      const [lo, hi] = isColor ? [0, 1] : [spec.min, spec.max];
      if (a < lo || a > hi || b < lo || b > hi) {
        return ruleError('out-of-range', `aralık [${lo}, ${hi}] içinde olmalı`, 'map.range');
      }
      if (isColor && !conn.map.colors) {
        return ruleError('colors-required', 'renk hedefte map.colors [hexA, hexB] zorunlu', 'map.colors');
      }
      if (!isColor && conn.map.colors) {
        return ruleError('colors-unexpected', 'map.colors yalnız renk hedefte olabilir', 'map.colors');
      }
    }
  }
  if (ctx.isBound(conn.to.node, conn.to.param, conn.id)) {
    return ruleError('double-binding', `"${conn.to.node}.${conn.to.param}" zaten bir sinyale bağlı`, 'to');
  }
  return null;
}

/** `palette` bağı (ADR-0037 §3). Operatör kayıtlı değilse (eksik) tür denetimleri atlanır: başvuru korunur. */
function checkPaletteConnection(conn, ctx) {
  const P = ctx.palette;
  const from = ctx.nodeOf(conn.from.node);
  if (!from) return ruleError('missing-node', `var olmayan düğüm: ${conn.from.node}`, 'from.node');
  const to = ctx.nodeOf(conn.to.node);
  if (!to) return ruleError('missing-node', `var olmayan düğüm: ${conn.to.node}`, 'to.node');
  if (conn.from.node === conn.to.node) return ruleError('self-connection', 'düğüm kendine bağlanamaz', 'to.node');
  if (!P || from.type !== P.type) return ruleError('not-palette', `${conn.from.node} bir palet düğümü değil`, 'from.node');
  if (conn.map !== undefined) return ruleError('map-unexpected', 'palet bağında map olamaz', 'map');
  const slot = new RegExp(P.slotPattern).exec(conn.from.output);
  if (!slot || Number(slot[1]) > P.maxColors) {
    return ruleError('unknown-output', `palet çıkışı c1..c${P.maxColors} olmalı: "${conn.from.output}"`, 'from.output');
  }
  const fromEntry = ctx.entryOf(from.type);
  if (fromEntry && own(fromEntry.specs, conn.from.output)?.type !== 'color') {
    return ruleError('unknown-output', `${from.type} türünde "${conn.from.output}" renk yuvası yok`, 'from.output');
  }
  const toEntry = ctx.entryOf(to.type);
  if (toEntry) {
    const spec = own(toEntry.specs, conn.to.param);
    if (!spec) return ruleError('unknown-param', `${to.type} türünde "${conn.to.param}" parametresi yok`, 'to.param');
    if (spec.type !== 'color' || spec.bindable === false) {
      return ruleError('not-bindable', `"${conn.to.param}" palete bağlanamaz (yalnız renk parametresi)`, 'to.param');
    }
  }
  if (ctx.isBound(conn.to.node, conn.to.param, conn.id)) {
    return ruleError('double-binding', `"${conn.to.node}.${conn.to.param}" zaten bağlı`, 'to');
  }
  return null;
}

/**
 * Kural `single-instance` (ADR-0037 §1): manifest `single: true` olan türden sahnede en çok bir düğüm.
 * @param {object|undefined} entry  eklenen türün kayıt girdisi
 * @param {number} existing  sahnedeki aynı türden düğüm sayısı
 * @returns {{ code, message } | null}
 */
export function checkSingleInstance(entry, existing) {
  if (entry?.single && existing > 0) return { code: 'single-instance', message: `Sahnede zaten bir ${entry.name.toLowerCase()} var.` };
  return null;
}

/**
 * Kural 9 (ADR-0020 §7): `asset` parametresinin değeri '' ya da varlık tablosunda bulunan ve türü `accept` olan bir
 * kimliktir. Komutlar (node.add, node.setParam(s)) ve dosya yüklemesi (checkGraph) bu işlevi kullanır.
 * @param {object} params  düğüm parametreleri
 * @param {Readonly<Record<string, string>>} assetParams  kayıt girdisinin `assetParams`'ı (anahtar → accept)
 * @param {(id: string) => { kind: string } | undefined} assetOf  tablo araması
 * @returns {{ code: 'asset-unknown' | 'asset-kind', message: string, key: string }[]}
 */
export function checkAssetParams(params, assetParams, assetOf) {
  const errors = [];
  for (const key of Object.keys(assetParams)) {
    const value = own(params, key);
    if (typeof value !== 'string' || value === '') continue; // tür/biçim hatası şemanın işi
    const asset = assetOf(value);
    if (!asset) {
      errors.push({ code: 'asset-unknown', message: `varlık tabloda yok: ${value}`, key });
    } else if (asset.kind !== assetParams[key]) {
      errors.push({ code: 'asset-kind', message: `"${key}" ${assetParams[key]} türünde varlık bekliyor, bu varlık ${asset.kind}`, key });
    }
  }
  return errors;
}

/**
 * `accept` değerine göre hedef düğüm kaynak olabilir mi (`maskSource` = manifest beyanı taşır). Hedefin operatörü kayıtlı
 * değilse (eksik operatörlü düğüm) tür yargılanamaz: başvuru korunur (eksik operatör değişmeden yazılır ilkesi).
 */
export function acceptsNode(accept, target, entryOf) {
  const entry = entryOf(target.type);
  if (!entry) return true;
  if (accept === 'maskSource') return Boolean(entry.manifest?.maskSource);
  return false;
}

/**
 * Kural 10 (F9b-4): `node` parametresinin değeri '' ya da var olan, `accept`'e uyan (`maskSource` taşıyan), kendisi
 * olmayan bir düğümün kimliğidir. Komutlar (node.add, node.setParam(s)) ve dosya yüklemesi (checkGraph) kullanır.
 * @param {object} params  düğüm parametreleri
 * @param {Readonly<Record<string, string>>} nodeParams  kayıt girdisinin `nodeParams`'ı (anahtar → accept)
 * @param {string} selfId  parametresi denetlenen düğümün kimliği
 * @param {(id: string) => object|undefined} nodeOf
 * @param {(type: string) => object|undefined} entryOf
 * @returns {{ code: 'node-unknown' | 'node-kind' | 'node-self', message: string, key: string }[]}
 */
export function checkNodeParams(params, nodeParams, selfId, nodeOf, entryOf) {
  const errors = [];
  for (const key of Object.keys(nodeParams)) {
    const value = own(params, key);
    if (typeof value !== 'string' || value === '') continue; // tür/biçim hatası şemanın işi
    if (value === selfId) {
      errors.push({ code: 'node-self', message: `"${key}" düğümün kendisine başvuramaz`, key });
      continue;
    }
    const target = nodeOf(value);
    if (!target) {
      errors.push({ code: 'node-unknown', message: `düğüm yok: ${value}`, key });
    } else if (!acceptsNode(nodeParams[key], target, entryOf)) {
      errors.push({ code: 'node-kind', message: `"${key}" ${nodeParams[key]} olabilen bir düğüm bekliyor, ${value} değil`, key });
    }
  }
  return errors;
}

/**
 * Yüzey listesi kuralları (ADR-0046 §1): yinelenen kimlik, en çok `cfg.maxSurfaces` yüzey, her yüzeyin geometrisi (`checkSurface`).
 * Komutlar (surface.add/update) ve dosya yüklemesi (checkGraph) aynı işlevi kullanır. Sayı sınırı aşılırsa yalnız o hata döner.
 * @param {object[]} surfaces
 * @param {object} [cfg]  config.surface
 * @returns {{ code: string, message: string, index: number, field?: string }[]}
 */
export function checkSurfaces(surfaces, cfg) {
  const errors = [];
  if (surfaces.length > cfg.maxSurfaces) {
    return [{ code: 'surface-limit', message: `en çok ${cfg.maxSurfaces} yüzey olabilir`, index: cfg.maxSurfaces }];
  }
  const ids = new Set();
  surfaces.forEach((s, index) => {
    if (ids.has(s.id)) errors.push({ code: 'duplicate-id', message: `yinelenen yüzey kimliği: ${s.id}`, index, field: 'id' });
    else ids.add(s.id);
    const r = checkSurface(s, cfg);
    if (!r.ok) errors.push({ code: r.code, message: `yüzey geçersiz: ${r.code}`, index });
  });
  return errors;
}

/**
 * Düğümün yüzey atamasını denetler (ADR-0046 §2): yalnız nesne ve fx; yüzey var olmalı (`surface-unknown`); beden ışığı veren
 * (`bodyLight`) nesne yüzeye atanamaz (`surface-body`); yüzeyli fx `targets` taşıyamaz (`surface-targets`). `surface` yoksa hata yok.
 * Eksik operatörlü düğümde tür bilinmediğinden `surface-body` atlanır (başvuru korunur).
 * @param {{ kind: string, type: string, surface?: string, targets?: string[] }} node
 * @param {{ has(id: string): boolean }} surfaceIds  var olan yüzey kimlikleri
 * @param {(type: string) => object|undefined} entryOf
 * @returns {{ code: string, message: string } | null}
 */
export function checkNodeSurface(node, surfaceIds, entryOf) {
  if (node.surface === undefined) return null;
  if (node.kind !== 'object' && node.kind !== 'fx') return { code: 'invalid', message: 'surface yalnız nesne ve fx düğümünde olabilir' };
  if (!surfaceIds.has(node.surface)) return { code: 'surface-unknown', message: `yüzey yok: ${node.surface}` };
  if (node.kind === 'object' && entryOf(node.type)?.bodyLight === true) {
    return { code: 'surface-body', message: `beden efekti yüzeye atanamaz: ${node.name ?? node.id}` };
  }
  if (node.kind === 'fx' && node.targets !== undefined) {
    return { code: 'surface-targets', message: `yüzeyli efekt nesne hedefi taşıyamaz: ${node.name ?? node.id}` };
  }
  return null;
}

/**
 * Sinyal bağımlılık grafiği kenarları: kaynak → hedef, yalnız hedef bir sinyal düğümüyse (nesneler çıkış vermez,
 * döngüye giremez).
 * @param {Iterable<object>} connections
 * @param {(id: string) => object|undefined} nodeOf
 * @returns {Map<string, string[]>}
 */
export function signalEdges(connections, nodeOf) {
  const adj = new Map();
  for (const c of connections) {
    if (nodeOf(c.to.node)?.kind !== 'signal') continue;
    const list = adj.get(c.from.node);
    if (list) list.push(c.to.node);
    else adj.set(c.from.node, [c.to.node]);
  }
  return adj;
}

/** `from → to` kenarı eklenirse döngü olur mu (kural 6): `to`'dan `from`'a yol var mı (DFS). */
export function createsCycle(adj, from, to) {
  if (from === to) return true;
  const seen = new Set([to]);
  const stack = [to];
  while (stack.length) {
    const next = adj.get(stack.pop());
    if (!next) continue;
    for (const n of next) {
      if (n === from) return true;
      if (!seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return false;
}

export function addEdge(adj, from, to) {
  const list = adj.get(from);
  if (list) list.push(to);
  else adj.set(from, [to]);
}

/**
 * Güçlü bağlı bileşenler (Tarjan, yinelemeli; O(V + E)). Döngüdeki her kenarın iki ucu aynı bileşendedir.
 * @param {Map<string, string[]>} adj
 * @returns {Map<string, number>} düğüm → bileşen numarası (yalnız ziyaret edilenler: adj anahtarları ve hedefleri)
 */
export function stronglyConnected(adj) {
  const index = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  const comp = new Map();
  let counter = 0;
  let comps = 0;
  const visit = (v) => {
    index.set(v, counter);
    low.set(v, counter);
    counter++;
    stack.push(v);
    onStack.add(v);
  };
  for (const root of adj.keys()) {
    if (index.has(root)) continue;
    visit(root);
    const work = [[root, 0]];
    while (work.length) {
      const top = work[work.length - 1];
      const v = top[0];
      const next = adj.get(v);
      if (next && top[1] < next.length) {
        const w = next[top[1]++];
        if (!index.has(w)) {
          visit(w);
          work.push([w, 0]);
        } else if (onStack.has(w)) {
          low.set(v, Math.min(low.get(v), index.get(w)));
        }
        continue;
      }
      work.pop();
      if (work.length) {
        const u = work[work.length - 1][0];
        low.set(u, Math.min(low.get(u), low.get(v)));
      }
      if (low.get(v) === index.get(v)) {
        const c = comps++;
        let w;
        do {
          w = stack.pop();
          onStack.delete(w);
          comp.set(w, c);
        } while (w !== v);
      }
    }
  }
  return comp;
}

/**
 * Tam graph bütünlüğü (dosya yüklemesi): yinelenen kimlikler, bağlantı kuralları, çift bağlama, döngü, varlık tablosu
 * (yinelenen kimlik), kural 9 (bilinen operatörün `asset` değeri tabloda ve türü uygun) ve kural 10 (`node` değeri
 * var olan, kaynak olabilen, kendisi olmayan düğüm).
 * Bağlantı kuralları ve çift bağlama dosya sırasıyla denetlenir (komutlarla aynı işlevler; ikinci bağlama hatalıdır).
 * Döngü tek geçişte (Tarjan, O(V + E)): her döngülü bileşen için bir hata, bileşendeki dosya sırasıyla SON bağlantıda
 * (artımlı denetimde döngüyü kapatan bağlantı). Komutlardaki artımlı denetim `createsCycle` ile kalır.
 * @param {{ nodes: object[], connections: object[], assets?: object[] }} file
 * @param {(type: string) => object|undefined} entryOf
 * @param {{ type: string, slotPattern: string, maxColors: number }} [palette]  config.palette (`palette` bağları için)
 * @param {object} [surfaceCfg]  config.surface (yüzey listesi ve düğüm atamaları; verilmezse yüzey denetimi yapılmaz)
 * @returns {{ code, message, path: (string|number)[] }[]}
 */
export function checkGraph(file, entryOf, palette, surfaceCfg) {
  const errors = [];
  const nodes = new Map();
  file.nodes.forEach((n, i) => {
    if (nodes.has(n.id)) errors.push({ code: 'duplicate-id', message: `yinelenen düğüm kimliği: ${n.id}`, path: ['nodes', i, 'id'] });
    else nodes.set(n.id, n);
  });
  const singles = new Set();
  file.nodes.forEach((n, i) => {
    if (!entryOf(n.type)?.single) return;
    if (singles.has(n.type)) errors.push({ code: 'single-instance', message: `"${n.type}" sahnede en çok bir kez olabilir`, path: ['nodes', i, 'type'] });
    else singles.add(n.type);
  });
  const assets = new Map();
  (file.assets ?? []).forEach((a, i) => {
    if (assets.has(a.id)) errors.push({ code: 'duplicate-id', message: `yinelenen varlık kimliği: ${a.id}`, path: ['assets', i, 'id'] });
    else assets.set(a.id, a);
  });
  const assetOf = (id) => assets.get(id);
  file.nodes.forEach((n, i) => {
    const entry = entryOf(n.type);
    if (!entry?.assetParams) return;
    for (const e of checkAssetParams(n.params, entry.assetParams, assetOf)) {
      errors.push({ code: e.code, message: e.message, path: ['nodes', i, 'params', e.key] });
    }
  });
  const nodeOf = (id) => nodes.get(id);
  file.nodes.forEach((n, i) => {
    const entry = entryOf(n.type);
    if (!entry?.nodeParams) return;
    for (const e of checkNodeParams(n.params, entry.nodeParams, n.id, nodeOf, entryOf)) {
      errors.push({ code: e.code, message: e.message, path: ['nodes', i, 'params', e.key] });
    }
  });
  // fx hedefleri (ADR-0042): var olan, hedeflenebilir nesne, örtüşme (kendinden ÖNCEKİ fx'lerle; hata sonraki düğümde)
  const fxSeen = [];
  file.nodes.forEach((n, i) => {
    if (n.targets === undefined) return;
    if (n.kind !== 'fx') {
      errors.push({ code: 'invalid', message: 'targets yalnız fx düğümünde olabilir', path: ['nodes', i, 'targets'] });
      return;
    }
    const e = checkFxTargets(n, { nodeOf, entryOf, others: fxSeen });
    if (e) errors.push({ code: e.code, message: e.message, path: ['nodes', i, 'targets', e.index] });
    fxSeen.push(n);
  });
  // Yüzeyler (ADR-0046): liste kuralları ve düğüm atamaları
  if (surfaceCfg && Array.isArray(file.surfaces)) {
    for (const e of checkSurfaces(file.surfaces, surfaceCfg)) {
      errors.push({ code: e.code, message: e.message, path: ['surfaces', e.index, ...(e.field ? [e.field] : [])] });
    }
  }
  const surfaceIds = new Set((file.surfaces ?? []).map((s) => s.id));
  file.nodes.forEach((n, i) => {
    const e = checkNodeSurface(n, surfaceIds, entryOf);
    if (e) errors.push({ code: e.code, message: e.message, path: ['nodes', i, 'surface'] });
  });
  const seen = new Set();
  const bound = new Set();
  const adj = new Map();
  const signalLinks = []; // [index, from, to]
  const ctx = { nodeOf, entryOf, palette, isBound: (node, param) => bound.has(`${node}\u0000${param}`) };
  file.connections.forEach((c, i) => {
    if (seen.has(c.id)) {
      errors.push({ code: 'duplicate-id', message: `yinelenen bağlantı kimliği: ${c.id}`, path: ['connections', i, 'id'] });
      return;
    }
    seen.add(c.id);
    const err = checkConnection(c, ctx);
    if (err) {
      errors.push({ code: err.code, message: err.message, path: ['connections', i, ...err.field.split('.')] });
      return;
    }
    if (nodeOf(c.to.node).kind === 'signal' && c.kind !== 'palette') {
      addEdge(adj, c.from.node, c.to.node);
      signalLinks.push([i, c.from.node, c.to.node]);
    }
    bound.add(`${c.to.node}\u0000${c.to.param}`);
  });
  if (signalLinks.length) {
    const comp = stronglyConnected(adj);
    const closing = new Map(); // bileşen → döngüdeki en son bağlantının dizini
    for (const [i, from, to] of signalLinks) {
      const c = comp.get(from);
      if (c !== undefined && c === comp.get(to)) closing.set(c, i);
    }
    for (const i of [...closing.values()].sort((a, b) => a - b)) {
      errors.push({ code: 'cycle', message: 'sinyal bağlantıları döngü oluşturuyor', path: ['connections', i, 'to'] });
    }
  }
  return errors;
}
