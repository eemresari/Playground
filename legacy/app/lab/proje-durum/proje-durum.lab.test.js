// D8 proje-durum: Immer (durum + geri al/yinele) ve valibot (proje şeması) denemesi. Tarayıcısız (Vitest).
// U-LAB-DURUM = K17, U-LAB-SEMA = K18 (docs/phases/F4-plan.md). Ölçümler konsola `[lab:proje-durum]` önekiyle basılır.
import { describe, it, expect } from 'vitest';
import { performance } from 'node:perf_hooks';
import { produce, produceWithPatches } from 'immer';
import { projeDurum as cfg } from './config.js';
import { summarize } from '../_shared/stats.js';
import { emptyState, makeNode, makeConnection, fromFile, toFile, ops, createHistory, applyPatches } from './durum.js';
import { validateProject, createProjectSchema } from './sema.js';

// ---- Yardımcılar: tohumlu rastgele, örnek graph, rastgele işlem ----

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TYPE_NAMES = Object.keys(cfg.types);
const typesOfKind = (kind) => TYPE_NAMES.filter((t) => cfg.types[t].kind === kind);
const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const randomValue = (rng, p) => p.min + rng() * (p.max - p.min);

function randomNode(rng, id, signalShare) {
  const type = rng() < signalShare ? pick(rng, typesOfKind('signal')) : pick(rng, [...typesOfKind('object'), ...typesOfKind('operator')]);
  const params = {};
  for (const [k, p] of Object.entries(cfg.types[type].params)) if (rng() < 0.5) params[k] = randomValue(rng, p);
  return makeNode(id, type, `${type} ${id}`, params);
}

function randomConnection(rng, state, id) {
  const signals = Object.values(state.nodes).filter((n) => n.kind === 'signal');
  const targets = Object.values(state.nodes);
  if (!signals.length || !targets.length) return null;
  const from = pick(rng, signals);
  const to = pick(rng, targets.filter((n) => n.id !== from.id));
  if (!to) return null;
  const param = pick(rng, Object.keys(cfg.types[to.type].params));
  return makeConnection(id, from.id, to.id, param, { smooth: rng(), invert: rng() < 0.5, curve: pick(rng, cfg.connection.curves), range: [rng(), 1 + rng()] });
}

/** Tohumlu örnek graph: `nodeCount` düğüm, `connectionCount` bağlantı (dosya biçimi değil, çalışma durumu). */
function buildGraph({ seed, nodeCount, connectionCount, signalShare }) {
  const rng = mulberry32(seed);
  const nodes = {};
  for (let i = 0; i < nodeCount; i++) nodes[`n${i}`] = randomNode(rng, `n${i}`, signalShare);
  const state = { ...emptyState(), nodes };
  const connections = {};
  for (let i = 0; i < connectionCount; i++) {
    const c = randomConnection(rng, state, `c${i}`);
    if (c) connections[c.id] = c;
  }
  return { state: { ...state, connections }, rng };
}

/** Güncel duruma göre rastgele geçerli bir işlem tarifi (ağırlıklar config.opMix). */
function randomOp(rng, state, counters) {
  const nodeIds = Object.keys(state.nodes);
  const connIds = Object.keys(state.connections);
  let r = rng();
  for (const [name, w] of Object.entries(cfg.opMix)) {
    if ((r -= w) > 0) continue;
    switch (name) {
      case 'setParam': {
        const n = state.nodes[pick(rng, nodeIds)];
        const key = pick(rng, Object.keys(cfg.types[n.type].params));
        return ops.setParam(n.id, key, randomValue(rng, cfg.types[n.type].params[key]));
      }
      case 'addNode': return ops.addNode(randomNode(rng, `a${counters.node++}`, cfg.undoTest.signalShare));
      case 'removeNode': if (nodeIds.length > 2) return ops.removeNode(pick(rng, nodeIds)); break;
      case 'connect': { const c = randomConnection(rng, state, `k${counters.conn++}`); if (c) return ops.connect(c); break; }
      case 'disconnect': if (connIds.length) return ops.disconnect(pick(rng, connIds)); break;
      case 'rename': return ops.renameNode(pick(rng, nodeIds), `ad ${Math.floor(rng() * 1e6)}`);
      case 'setConnection': if (connIds.length) return ops.setConnection(pick(rng, connIds), { smooth: rng(), invert: rng() < 0.5 }); break;
    }
    break;
  }
  return ops.renameNode(nodeIds[0], `ad ${counters.node++}`); // seçilen işlem uygulanamadıysa (ör. bağlantı yok)
}

const ms = (fn) => { const t = performance.now(); fn(); return performance.now() - t; };
const report = (label, values) => console.log(`[lab:proje-durum] ${label} ${JSON.stringify(values)}`);
const round = (s) => Object.fromEntries(Object.entries(s).map(([k, x]) => [k, k === 'n' ? x : Math.round(x * 1000) / 1000]));

// ---- K17: durum + geri al/yinele ----

describe('durum (immer produceWithPatches) – U-LAB-DURUM / K17', () => {
  const t = cfg.undoTest;
  const { state: initial, rng } = buildGraph({ seed: t.seed, nodeCount: t.nodeCount, connectionCount: t.nodeCount, signalShare: t.signalShare });
  const history = createHistory(initial);
  const snapshots = [initial];
  const counters = { node: 0, conn: 0 };

  it(`${t.opCount} rastgele işlem uygulanır; her sonuç şemaya uygun graph'tır`, () => {
    let applied = 0;
    while (applied < t.opCount) {
      if (history.apply(randomOp(rng, history.state, counters))) { snapshots.push(history.state); applied++; }
    }
    expect(history.size).toBe(t.opCount);
    // bütünlük: bağlantılar var olan düğümlere işaret eder (removeNode art arda temizler)
    const check = validateProject(toFile(history.state));
    expect(check.errors ?? []).toEqual([]);
  });

  it('tümü geri al: her adım önceki anlık görüntüye derin eşit, sonunda başlangıç', () => {
    for (let k = t.opCount; k >= 1; k--) {
      expect(history.undo()).toBe(true);
      expect(history.state).toStrictEqual(snapshots[k - 1]);
    }
    expect(history.canUndo).toBe(false);
    expect(history.state).toStrictEqual(initial);
  });

  it('tümü yinele: her adım sonraki anlık görüntüye derin eşit, sonunda son durum', () => {
    for (let k = 1; k <= t.opCount; k++) {
      expect(history.redo()).toBe(true);
      expect(history.state).toStrictEqual(snapshots[k]);
    }
    expect(history.canRedo).toBe(false);
    expect(history.state).toStrictEqual(snapshots[t.opCount]);
  });

  it('yama listesi JSON.stringify/parse sonrası aynı sonucu verir (ileri ve geri)', () => {
    const entries = history.entries();
    expect(entries.length).toBe(t.opCount);
    const viaJson = JSON.parse(JSON.stringify(entries));
    let s = initial;
    for (const e of viaJson) s = applyPatches(s, e.patches);
    expect(s).toStrictEqual(snapshots[t.opCount]);
    for (let i = viaJson.length - 1; i >= 0; i--) s = applyPatches(s, viaJson[i].inverse);
    expect(s).toStrictEqual(initial);
    const bytes = JSON.stringify(entries).length;
    report('yama boyutu', { entries: entries.length, toplamKB: Math.round(bytes / 102.4) / 10, girdiBasinaBayt: Math.round(bytes / entries.length) });
  });

  it('durum dondurulmuştur (autoFreeze): doğrudan değiştirme atar', () => {
    expect(() => { history.state.nodes[Object.keys(history.state.nodes)[0]].name = 'x'; }).toThrow(TypeError);
  });

  it('atan tarif durumu ve geçmişi değiştirmez', () => {
    const h = createHistory(initial);
    expect(() => h.apply(ops.setParam('yok', 'x', 0))).toThrow(/düğüm yok/);
    expect(() => h.apply(ops.setParam('n0', 'olmayan', 0))).toThrow(RangeError);
    const [id, n] = Object.entries(initial.nodes)[0];
    expect(() => h.apply(ops.setParam(id, Object.keys(n.params)[0], 1e9))).toThrow(/aralık dışı/);
    expect(h.size).toBe(0);
    expect(h.state).toBe(initial);
  });

  it('boş işlem (aynı değer) geçmişe girmez; yeni işlem yinele yığınını temizler', () => {
    const h = createHistory(initial);
    const [id, n] = Object.entries(initial.nodes)[0];
    const key = Object.keys(n.params)[0];
    expect(h.apply(ops.setParam(id, key, n.params[key]))).toBe(false);
    expect(h.size).toBe(0);
    h.apply(ops.renameNode(id, 'a'));
    h.undo();
    expect(h.canRedo).toBe(true);
    h.apply(ops.renameNode(id, 'b'));
    expect(h.canRedo).toBe(false);
  });

  it('removeNode düğümü ve bağlantılarını tek adımda siler, tek geri al ile döner', () => {
    const h = createHistory(initial);
    const victim = Object.values(initial.connections)[0].signal;
    h.apply(ops.removeNode(victim));
    expect(h.state.nodes[victim]).toBeUndefined();
    expect(Object.values(h.state.connections).some((c) => c.signal === victim || c.node === victim)).toBe(false);
    expect(h.size).toBe(1);
    h.undo();
    expect(h.state).toStrictEqual(initial);
  });

  it('coalesceKey: art arda aynı anahtar tek geri al adımı; geri al/yinele doğru', () => {
    const h = createHistory(initial);
    const [id, n] = Object.entries(initial.nodes).find(([, x]) => 'opacity' in x.params);
    for (let i = 1; i <= 20; i++) h.apply(ops.setParam(id, 'opacity', i / 20), { coalesceKey: `p:${id}:opacity` });
    h.apply(ops.renameNode(id, 'sonra')); // anahtarsız: yeni adım
    expect(h.size).toBe(2);
    h.undo();
    expect(h.state.nodes[id].params.opacity).toBe(1);
    h.undo();
    expect(h.state.nodes[id].params.opacity).toBe(n.params.opacity);
    expect(h.state).toStrictEqual(initial);
    h.redo();
    expect(h.state.nodes[id].params.opacity).toBe(1);
  });

  it('geçmiş sınırı: en eski adımlar düşer', () => {
    const h = createHistory(initial, { limit: 5 });
    const id = Object.keys(initial.nodes)[0];
    for (let i = 0; i < 12; i++) h.apply(ops.renameNode(id, `ad${i}`));
    expect(h.size).toBe(5);
    for (let i = 0; i < 5; i++) h.undo();
    expect(h.canUndo).toBe(false);
    expect(h.state.nodes[id].name).toBe('ad6');
  });
});

// ---- K17 ölçümü: 1000 düğümlü graph ----

describe('durum ölçümü (1000 düğüm) – K17 işlem ms p95', () => {
  const p = cfg.perf;
  const { state: big, rng } = buildGraph({ seed: p.seed, nodeCount: p.nodeCount, connectionCount: p.connectionCount, signalShare: p.signalShare });
  const nodeIds = Object.keys(big.nodes);
  const settable = nodeIds.filter((id) => Object.keys(big.nodes[id].params).length > 0);

  const paramRecipe = () => {
    const n = big.nodes[pick(rng, settable)];
    const key = pick(rng, Object.keys(n.params));
    return ops.setParam(n.id, key, randomValue(rng, cfg.types[n.type].params[key]));
  };

  it('parametre değişikliği, ekleme, silme, geri al, yinele ms ve yama olmadan taban', () => {
    expect(Object.keys(big.nodes).length).toBe(p.nodeCount);
    const h = createHistory(big);
    // ilk işlem: taban dondurulmamışsa derin dondurmayı içerir
    const first = ms(() => h.apply(paramRecipe()));
    for (let i = 0; i < p.warmup; i++) h.apply(paramRecipe());

    const setParam = [];
    for (let i = 0; i < p.iterations; i++) { const r = paramRecipe(); setParam.push(ms(() => h.apply(r))); }

    // taban: yama üretmeyen produce (yama maliyetini ayırmak için)
    const bare = [];
    let s = h.state;
    for (let i = 0; i < p.iterations; i++) { const r = paramRecipe(); bare.push(ms(() => { s = produce(s, r); })); }

    const add = [];
    const remove = [];
    for (let i = 0; i < p.iterations; i++) {
      const id = `x${i}`;
      const node = randomNode(rng, id, 0);
      add.push(ms(() => h.apply(ops.addNode(node))));
      remove.push(ms(() => h.apply(ops.removeNode(id))));
    }

    const undoMs = [];
    const redoMs = [];
    const steps = Math.min(p.iterations, h.size);
    for (let i = 0; i < steps; i++) undoMs.push(ms(() => h.undo()));
    for (let i = 0; i < steps; i++) redoMs.push(ms(() => h.redo()));

    const out = {
      ilkIslemMs: Math.round(first * 1000) / 1000,
      setParam: round(summarize(setParam)),
      setParamYamasiz: round(summarize(bare)),
      addNode: round(summarize(add)),
      removeNode: round(summarize(remove)),
      undo: round(summarize(undoMs)),
      redo: round(summarize(redoMs)),
    };
    report(`${p.nodeCount} düğüm / ${Object.keys(big.connections).length} bağlantı`, out);

    expect(summarize(setParam).p95).toBeLessThan(cfg.selection.opP95Ms);
    expect(summarize(undoMs).p95).toBeLessThan(cfg.selection.undoRedoP95Ms);
    expect(summarize(redoMs).p95).toBeLessThan(cfg.selection.undoRedoP95Ms);
  });

  it('ham produceWithPatches: 1 parametre = 1 yama, ters yama değeri geri getirir', () => {
    const id = settable[0];
    const key = Object.keys(big.nodes[id].params)[0];
    const old = big.nodes[id].params[key];
    const [next, patches, inverse] = produceWithPatches(big, ops.setParam(id, key, cfg.types[big.nodes[id].type].params[key].max));
    expect(patches).toEqual([{ op: 'replace', path: ['nodes', id, 'params', key], value: cfg.types[big.nodes[id].type].params[key].max }]);
    expect(inverse).toEqual([{ op: 'replace', path: ['nodes', id, 'params', key], value: old }]);
    expect(applyPatches(next, inverse)).toStrictEqual(big);
  });
});

// ---- K18: proje şeması ----

function validFile() {
  return toFile({
    ...emptyState(),
    nodes: Object.fromEntries([
      makeNode('n1', 'shape', 'Daire', { opacity: 0.8, scale: 2 }),
      makeNode('n2', 'text', 'Başlık'),
      makeNode('n3', 'blur', 'Bulanıklık'),
      makeNode('n4', 'lfo', 'LFO', { rate: 0.5 }),
      makeNode('n5', 'audioBand', 'Bas'),
    ].map((n) => [n.id, n])),
    connections: Object.fromEntries([
      makeConnection('c1', 'n4', 'n1', 'opacity', { smooth: 0.2, curve: 'ease-in-out' }),
      makeConnection('c2', 'n5', 'n3', 'radius', { invert: true, range: [0, 32] }),
    ].map((c) => [c.id, c])),
  });
}

describe('proje şeması (valibot) – U-LAB-SEMA / K18', () => {
  it('geçerli örnek geçer ve dosya ↔ durum gidiş-dönüş eşit', () => {
    const file = validFile();
    const r = validateProject(file);
    expect(r.errors ?? []).toEqual([]);
    expect(r.ok).toBe(true);
    expect(toFile(fromFile(file))).toStrictEqual(file);
    expect(JSON.parse(JSON.stringify(file))).toStrictEqual(file); // JSON'dan sonra da geçerli
    expect(validateProject(JSON.parse(JSON.stringify(file))).ok).toBe(true);
  });

  // [ad, bozucu, beklenen tek hata yolu]
  const invalid = [
    ['eksik version', (f) => { delete f.version; }, 'version'],
    ['sayı türünde düğüm id', (f) => { f.nodes[1].id = 42; }, 'nodes.1.id'],
    ['bilinmeyen operatör türü', (f) => { f.nodes[2].type = 'wobble'; }, 'nodes.2.type'],
    ['var olmayan düğüme bağlantı', (f) => { f.connections[0].node = 'yok'; }, 'connections.0.node'],
    ['aralık dışı parametre (opaklık 1,5)', (f) => { f.nodes[0].params.opacity = 1.5; }, 'nodes.0.params.opacity'],
    ['yinelenen düğüm id', (f) => { f.nodes[3].id = 'n1'; f.connections = []; }, 'nodes.3.id'],
  ];

  it.each(invalid)('geçersiz: %s → hata yolu doğru', (_ad, bozucu, yol) => {
    const f = validFile();
    bozucu(f);
    const r = validateProject(f);
    expect(r.ok).toBe(false);
    expect(r.errors.map((e) => e.path)).toEqual([yol]);
    expect(r.errors[0].message.length).toBeGreaterThan(0);
    report(`hata: ${_ad}`, r.errors[0]);
  });

  it('birden çok hata tek geçişte kendi yoluyla gelir; bütünlük hataları (sinyal değil, kendine bağlantı, bilinmeyen parametre)', () => {
    const f = validFile();
    f.nodes[0].params.opacity = -2;
    f.nodes[4].params.gain = 9;
    f.connections[0].signal = 'n2'; // sinyal değil (metin nesnesi)
    f.connections[1].param = 'olmayan';
    f.connections.push({ ...f.connections[0], id: 'c3', signal: 'n4', node: 'n4', param: 'rate' }); // kendine
    const paths = validateProject(f).errors.map((e) => e.path).sort();
    expect(paths).toEqual(['connections.0.signal', 'connections.1.param', 'connections.2.node', 'nodes.0.params.opacity', 'nodes.4.params.gain'].sort());
  });

  it('fazladan alan ve yanlış türler reddedilir (strictObject)', () => {
    const f = validFile();
    f.ekstra = 1;
    f.nodes[0].params.bilinmeyen = 1;
    f.connections[0].invert = 'evet';
    const paths = validateProject(f).errors.map((e) => e.path).sort();
    expect(paths).toEqual(['connections.0.invert', 'ekstra', 'nodes.0.params.bilinmeyen'].sort());
  });

  it('şema config\'ten türer: yeni tür eklenince kabul edilir', () => {
    const extended = { ...cfg, types: { ...cfg.types, glow: { kind: 'operator', params: { amount: { min: 0, max: 1, default: 0 } } } } };
    const f = validFile();
    f.nodes.push({ id: 'n9', kind: 'operator', type: 'glow', name: 'Parlama', params: { amount: 0.5 } });
    expect(validateProject(f).ok).toBe(false);
    expect(validateProject(f, createProjectSchema(extended)).ok).toBe(true);
  });

  it('1000 düğümlü proje doğrulama ms', () => {
    const { state } = buildGraph({ seed: cfg.perf.seed, nodeCount: cfg.perf.nodeCount, connectionCount: cfg.perf.connectionCount, signalShare: cfg.perf.signalShare });
    const file = JSON.parse(JSON.stringify(toFile(state))); // diskten okunmuş gibi
    expect(validateProject(file).ok).toBe(true);
    const runs = [];
    for (let i = 0; i < cfg.perf.validateRuns; i++) runs.push(ms(() => validateProject(file)));
    const bytes = JSON.stringify(file).length;
    const s = round(summarize(runs.slice(1))); // ilk çalışma (JIT) ayrı
    report('şema doğrulama', { dugum: file.nodes.length, baglanti: file.connections.length, dosyaKB: Math.round(bytes / 102.4) / 10, ilkMs: Math.round(runs[0] * 1000) / 1000, ...s });
    expect(summarize(runs.slice(1)).p95).toBeLessThan(cfg.selection.validateP95Ms);
  });
});
