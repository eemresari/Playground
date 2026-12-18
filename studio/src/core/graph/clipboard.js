// clipboard.js: kopyala / yapıştır / çoğalt için pano yükü ve yapıştırma planı (ADR-0043). Saf: three/DOM/platform yok.
//
//   copyNodes(state, ids, registry, { projectName? })  → Pano | null     düz JSON, canlı nesne ve kaynak düğüm kimliği yok
//   planPaste(state, registry, payload, opts)           → Plan | { ok: false, error }   komutun (`nodes.paste`) girdisi
//   pasteOffset(config, n)                              → { dx, dy }      aynı panodan n. yapıştırmada n katı (arayüz çağırır)
//
// Pano: { v, nodes: [{ ref, type, kind, name, enabled, params, nodeParams?, targets?, surface? }],
//         connections: [{ kind, from: { ref } | { node, type }, output, to: { ref, param }, map? }],
//         assets: { [id]: künye }, source: { projectName, pasteCount } }
//   · `ref` yerel kısa ad (`n0`, `n1`...); kopya kümesindeki düğümler yalnız `ref` ile anılır (kaynak kimliği taşınmaz).
//   · Kümenin DIŞINDAKİ düğümlere başvurular (`node` parametresi, fx hedefi, bağın kaynağı) `{ node: <kimlik> }` taşır: hedef durumda
//     aynı kimlik varsa (bağ için aynı kimlik + aynı tür) çözülür, yoksa atlanır. Bu yüzden başka projeye yapıştırmada da güvenlidir.
//   · `node` türü parametrelerin değeri panoda '' dur; asıl değer `nodeParams[anahtar]` ({ ref } | { node }) içindedir.
//   · `surface` (ADR-0046 §3) yüzey kimliğidir: hedef durumda o yüzey varsa korunur, yoksa (başka proje, silinmiş) alan düşer ve kopya ana katmana yapıştırılır;
//     beden ışığı veren nesne ve nesne hedefli fx'te de düşer.
//   · Yalnız GELEN bağlar taşınır (hedefi kümede olanlar). Giden bağlar kopyalanmaz (ADR-0043 §3).
//
// Plan (`ok: true`): düğümler yeni kimlikli ve sıralıdır; `params`'ta node-türü başvurular '' (komut, düğümler eklendikten sonra `links`
// ile yazar); `targets` son kimliklerle; bağlar `{ kind, from: { node, output }, to: { node, param }, map? }`. `skipped`: atlanan düğüm
// (single/eksik operatör) ve bağ sayısı (kaynağı hedefte yok, döngü, çift bağlama).
import { config as defaultConfig } from '../../config.js';
import { createIdFactory } from './ids.js';
import { own, signalEdges, createsCycle, addEdge } from './rules.js';
import { targetable } from './fxTargets.js';
import { isPlainObject } from './schema.js';

const fail = (code, message, path = 'items') => ({ ok: false, error: { code, message, path } });
const SUFFIX = ' kopya';
const strip = (name) => name.replace(/ kopya( \d+)?$/, '');
/** Ondalık gürültüsü kalmasın (0.1 + 0.06). */
const round = (x, scale) => Math.round(x * scale) / scale;

/** Bağ haritası biçimi (ayrıntılı kural `connection.add`'de): nesne + [sayı, sayı] aralık; aksi atlanır, yapıştırma reddedilmez. */
const mapShapeOk = (m) => isPlainObject(m) && Array.isArray(m.range) && m.range.length === 2 && m.range.every((x) => typeof x === 'number');

const refOf = (refs, id) => (refs.has(id) ? { ref: refs.get(id) } : { node: id });

/**
 * Seçili düğümlerden pano yükü kurar (state.order sırasıyla). Eksik operatörlü düğümler ve bilinmeyen kimlikler atlanır;
 * hiç düğüm kalmazsa ya da sayı `clipboard.maxNodes`'u aşarsa `null`.
 * @param {object} state  donmuş ya da düz graph durumu
 * @param {string[]} ids
 * @param {{ entry(type: string): object|undefined }} registry
 * @param {{ projectName?: string, config?: object }} [opts]
 */
export function copyNodes(state, ids, registry, { projectName, config = defaultConfig } = {}) {
  const want = new Set(ids);
  const picked = state.order.filter((id) => want.has(id) && registry.entry(state.nodes[id].type));
  if (picked.length === 0 || picked.length > config.clipboard.maxNodes) return null;
  const refs = new Map(picked.map((id, i) => [id, `n${i}`]));
  const payloadAssets = {};
  const nodes = picked.map((id) => {
    const n = state.nodes[id];
    const entry = registry.entry(n.type);
    const params = structuredClone(n.params);
    const out = { ref: refs.get(id), type: n.type, kind: n.kind, name: n.name, enabled: n.enabled, params };
    const links = {};
    for (const key of Object.keys(entry.nodeParams)) {
      const value = own(params, key);
      if (typeof value === 'string' && value !== '') {
        links[key] = refOf(refs, value);
        params[key] = '';
      }
    }
    if (Object.keys(links).length) out.nodeParams = links;
    for (const key of Object.keys(entry.assetParams)) {
      const value = own(params, key);
      const asset = typeof value === 'string' ? own(state.assets, value) : undefined;
      if (asset) payloadAssets[value] = structuredClone(asset);
    }
    if (n.targets !== undefined) out.targets = n.targets.map((t) => refOf(refs, t));
    if (n.surface !== undefined) out.surface = n.surface;
    return out;
  });
  const connections = [];
  for (const cid of Object.keys(state.connections)) {
    const c = state.connections[cid];
    if (!refs.has(c.to.node)) continue;
    const from = refs.has(c.from.node) ? { ref: refs.get(c.from.node) } : { node: c.from.node, type: own(state.nodes, c.from.node)?.type ?? '' };
    const out = { kind: c.kind ?? 'signal', from, output: c.from.output, to: { ref: refs.get(c.to.node), param: c.to.param } };
    if (c.map !== undefined) out.map = structuredClone(c.map);
    connections.push(out);
  }
  return { v: config.clipboard.version, nodes, connections, assets: payloadAssets, source: { projectName: projectName ?? state.meta?.name ?? '', pasteCount: 0 } };
}

/** Aynı panodan `n`. yapıştırmada konum ofseti (n ≥ 1). */
export function pasteOffset(config, n = 1) {
  const o = config.ui.edit.pasteOffset;
  return { dx: o.dx * n, dy: o.dy * n };
}

function checkPayload(payload, config) {
  if (!isPlainObject(payload)) return fail('invalid-payload', 'pano nesne olmalı');
  if (payload.v !== config.clipboard.version) return fail('invalid-payload', `pano sürümü desteklenmiyor: ${payload.v}`, 'items.v');
  if (!Array.isArray(payload.nodes) || payload.nodes.length === 0) return fail('invalid-payload', 'panoda düğüm yok', 'items.nodes');
  if (!Array.isArray(payload.connections)) return fail('invalid-payload', 'pano bağları dizi olmalı', 'items.connections');
  if (!isPlainObject(payload.assets)) return fail('invalid-payload', 'pano künyeleri nesne olmalı', 'items.assets');
  if (payload.nodes.length > config.clipboard.maxNodes) {
    return fail('too-many', `en çok ${config.clipboard.maxNodes} düğüm yapıştırılabilir`, 'items.nodes');
  }
  const seen = new Set();
  for (const [i, n] of payload.nodes.entries()) {
    const ok = isPlainObject(n) && typeof n.ref === 'string' && typeof n.type === 'string' && typeof n.kind === 'string' && typeof n.name === 'string' && isPlainObject(n.params);
    if (!ok || seen.has(n.ref)) return fail('invalid-payload', 'pano düğümü geçersiz', `items.nodes.${i}`);
    seen.add(n.ref);
  }
  for (const [i, c] of payload.connections.entries()) {
    const ok = isPlainObject(c) && isPlainObject(c.from) && isPlainObject(c.to) && typeof c.output === 'string' && typeof c.to.ref === 'string' && typeof c.to.param === 'string';
    if (!ok) return fail('invalid-payload', 'pano bağı geçersiz', `items.connections.${i}`);
  }
  return null;
}

/** Kopya adı: `Ad kopya`, doluysa `Ad kopya 2`...; en çok `nameMaxLength` kod noktası (kök kırpılır). */
function copyName(name, used, max) {
  const stem = strip(name) || name;
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? SUFFIX : `${SUFFIX} ${n}`;
    const candidate = [...stem].slice(0, Math.max(1, max - suffix.length)).join('') + suffix;
    if (!used.has(candidate)) return candidate;
  }
}

/**
 * Pano yükünden yapıştırma planı (durumu değiştirmez). Düğüm sayısı `clipboard.maxNodes`'u aşarsa ya da yük geçersizse `{ ok: false }`.
 * @param {object} state
 * @param {{ entry(type: string): object|undefined }} registry
 * @param {object} payload  `copyNodes` çıktısı (bellekteki pano; değiştirilmez)
 * @param {{ offset?: { dx: number, dy: number }, index?: number, config?: object, ids?: { next(prefix: string, taken: (id: string) => boolean): string } }} [opts]
 *   `index` yoksa düğümler sona eklenir (kaynağın üstüne koymak çağıranın işi: ⌘D kaynak + 1).
 */
export function planPaste(state, registry, payload, { offset, index, config = defaultConfig, ids } = {}) {
  const bad = checkPayload(payload, config);
  if (bad) return bad;
  const idFactory = ids ?? createIdFactory({ length: config.ids.length, maxAttempts: config.ids.maxAttempts });
  const nameMax = config.project.nameMaxLength;
  const skipped = { nodes: 0, connections: 0 };

  // 1) Yeni kimlikler; single türleri hedefte varsa atlanır (başvurular var olan düğüme eşlenir); eksik operatör atlanır
  const created = new Map(); // ref → yeni kimlik
  const mapped = new Map(); // ref → hedefte kullanılacak kimlik (yeni ya da mevcut single)
  const singles = new Map(); // tür → mevcut ya da bu pakette planlanan kimlik
  for (const id of state.order) {
    const entry = registry.entry(state.nodes[id].type);
    if (entry?.single && !singles.has(entry.type)) singles.set(entry.type, id);
  }
  const taken = new Set();
  const kept = [];
  for (const n of payload.nodes) {
    const entry = registry.entry(n.type);
    if (!entry || entry.kind !== n.kind) {
      skipped.nodes++;
      continue;
    }
    if (entry.single && singles.has(entry.type)) {
      mapped.set(n.ref, singles.get(entry.type));
      skipped.nodes++;
      continue;
    }
    const id = idFactory.next(config.ids.nodePrefix, (x) => Object.hasOwn(state.nodes, x) || taken.has(x));
    taken.add(id);
    created.set(n.ref, id);
    mapped.set(n.ref, id);
    if (entry.single) singles.set(entry.type, id);
    kept.push({ n, entry, id });
  }

  // 2) Düğümler
  const usedNames = new Set(state.order.map((id) => state.nodes[id].name));
  const resolve = (link) => {
    if (!isPlainObject(link)) return '';
    if (typeof link.ref === 'string') return mapped.get(link.ref) ?? '';
    return typeof link.node === 'string' && own(state.nodes, link.node) ? link.node : '';
  };
  const surfaceIds = new Set((state.surfaces ?? []).map((s) => s.id));
  const nodes = kept.map(({ n, entry, id }) => {
    const name = copyName(n.name, usedNames, nameMax);
    usedNames.add(name);
    const params = structuredClone(n.params);
    const links = {};
    for (const key of Object.keys(entry.nodeParams)) {
      params[key] = '';
      const to = isPlainObject(n.nodeParams) ? resolve(n.nodeParams[key]) : '';
      if (to !== '') links[key] = to;
    }
    for (const key of Object.keys(entry.assetParams)) {
      const value = own(params, key);
      if (typeof value !== 'string' || value === '' || own(state.assets, value) || own(payload.assets, value)) continue;
      params[key] = ''; // künye ne hedefte ne panoda: boş
    }
    const out = { ref: n.ref, id, type: entry.type, kind: entry.kind, name, enabled: n.enabled !== false, params, links };
    if (Array.isArray(n.targets)) {
      const targets = [];
      for (const t of n.targets) {
        const to = resolve(t);
        const node = to === '' ? undefined : own(state.nodes, to) ?? undefined;
        // yeni kümedekiler sonradan eklenir (varlıkları komutta doğrulanır); mevcut dış hedef yalnız hedeflenebilirse kalır
        const ok = to !== '' && (created.has(t.ref) || (node && targetable(node, registry)));
        if (ok && !targets.includes(to)) targets.push(to);
      }
      out.targets = targets;
    }
    // Yüzey (ADR-0046 §3): aynı projede korunur; hedefte yoksa düşer. Beden ışığı nesnesi ve nesne hedefli fx yüzeye girmez (kurallar)
    if (typeof n.surface === 'string' && surfaceIds.has(n.surface) && (entry.kind === 'object' || entry.kind === 'fx') && !entry.bodyLight && !Array.isArray(n.targets)) out.surface = n.surface;
    return out;
  });
  const plannedNodes = new Map(nodes.map((x) => [x.id, x]));
  // Yüzeye giren (korunan `surface`) kopya nesne fx hedefi olamaz (ADR-0046 §2): kümedeki fx'lerin hedefinden düşer
  for (const node of nodes) if (node.targets) node.targets = node.targets.filter((t) => plannedNodes.get(t)?.surface === undefined);
  const nodeOf = (id) => plannedNodes.get(id) ?? own(state.nodes, id);

  // 3) Gelen bağlar: kaynak kümede (yeni kimlik), ya da hedefte aynı kimlik + aynı tür; çift bağlama ve döngü atlanır
  const adj = signalEdges(Object.values(state.connections), (x) => own(state.nodes, x));
  const bound = new Set(Object.values(state.connections).map((c) => `${c.to.node}\u0000${c.to.param}`));
  const connections = [];
  for (const c of payload.connections) {
    const to = created.get(c.to.ref);
    if (to === undefined) continue; // hedef düğüm atlanmış (single/eksik): bağ da yok
    if (c.kind !== 'palette' && c.map !== undefined && !mapShapeOk(c.map)) {
      skipped.connections++;
      continue;
    }
    let from;
    if (typeof c.from.ref === 'string') from = mapped.get(c.from.ref);
    else if (typeof c.from.node === 'string' && own(state.nodes, c.from.node)?.type === c.from.type) from = c.from.node;
    const key = `${to}\u0000${c.to.param}`;
    if (from === undefined || bound.has(key)) {
      skipped.connections++;
      continue;
    }
    const toKind = nodeOf(to).kind;
    if (toKind === 'signal' && c.kind !== 'palette') {
      if (createsCycle(adj, from, to)) {
        skipped.connections++;
        continue;
      }
      addEdge(adj, from, to);
    }
    bound.add(key);
    const out = { kind: c.kind === 'palette' ? 'palette' : 'signal', from: { node: from, output: c.output }, to: { node: to, param: c.to.param } };
    if (c.map !== undefined && out.kind !== 'palette') out.map = structuredClone(c.map);
    connections.push(out);
  }

  // 4) Konum ofseti: manifest edit.pos anahtarlarına; kopyayla gelen bağla bağlı parametreye yazılmaz; aralığa kırpılır
  if (offset && (offset.dx || offset.dy)) {
    const boundParams = new Set(connections.map((c) => `${c.to.node}\u0000${c.to.param}`));
    for (const node of nodes) {
      const specs = registry.entry(node.type).specs;
      const pos = registry.entry(node.type).manifest?.edit?.pos;
      if (!Array.isArray(pos)) continue;
      [offset.dx, offset.dy].forEach((d, i) => {
        const key = pos[i];
        const spec = own(specs, key);
        const value = own(node.params, key);
        if (!d || spec?.type !== 'number' || typeof value !== 'number' || boundParams.has(`${node.id}\u0000${key}`)) return;
        node.params[key] = round(Math.min(spec.max, Math.max(spec.min, value + d)), config.clipboard.roundScale);
      });
    }
  }

  const assets = {};
  for (const n of nodes) {
    for (const key of Object.keys(registry.entry(n.type).assetParams)) {
      const value = own(n.params, key);
      if (typeof value === 'string' && value !== '' && !own(state.assets, value)) assets[value] = structuredClone(payload.assets[value]);
    }
  }
  return { ok: true, nodes, connections, assets, index, skipped };
}
