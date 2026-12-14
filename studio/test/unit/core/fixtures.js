// fixtures.js: core/graph ve core/project testleri için sahte operatör kaydı, tohumlu rastgele, yardımcılar.
// Gerçek operatörler (operators/) kullanılmaz: graph çekirdeği registry'yi parametre olarak alır.
import { config } from '../../../src/config.js';

const noop = () => ({ setParams() {}, dispose() {} });

/** Sahte manifestler: her ParamSpec türü, bağlanamaz sayı, iki çıkışlı sinyal. */
export const manifests = [
  {
    id: 'box',
    kind: 'object',
    name: 'Kutu',
    description: 'test',
    params: {
      form: { type: 'enum', options: [{ value: 'rect', label: 'D' }, { value: 'ellipse', label: 'E' }], default: 'rect', label: 'Biçim' },
      x: { type: 'number', min: -3, max: 3, default: 0, label: 'X' },
      y: { type: 'number', min: -1.5, max: 1.5, default: 0, label: 'Y' },
      seed: { type: 'number', min: 0, max: 100, default: 1, label: 'Tohum', bindable: false },
      visible: { type: 'bool', default: true, label: 'Görünür' },
      color: { type: 'color', default: '#ffffff', label: 'Renk' },
      label: { type: 'text', default: '', maxLength: 40, label: 'Etiket' },
    },
    create: noop,
  },
  {
    id: 'lfo',
    kind: 'signal',
    name: 'LFO',
    description: 'test',
    params: {
      rate: { type: 'number', min: 0.01, max: 20, default: 1, label: 'Hız' },
      depth: { type: 'number', min: 0, max: 1, default: 1, label: 'Derinlik' },
    },
    outputs: { value: { label: 'Değer', min: 0, max: 1 }, phase: { label: 'Faz', min: 0, max: 1 } },
    create: noop,
  },
];

export const registry = new Map(manifests.map((m) => [m.id, m]));
export { config };

export const fxManifest = (id, extra = {}) => ({
  id,
  kind: 'fx',
  name: id,
  description: 't',
  fx: { black: 'zero', ...(extra.gate ? { gate: extra.gate } : {}) },
  params: { amount: { type: 'number', min: 0, max: 1, default: 0.5, label: 'M' }, ...(extra.gate ? { [extra.gate]: { type: 'bool', default: true, label: 'G' } } : {}) },
  create: () => ({ setParams() {}, dispose() {} }),
});
const bodyManifest = { id: 'bodyfx', kind: 'object', name: 'Beden', description: 't', bodyLight: true, needs: ['body'], params: {}, create: () => ({ setParams() {}, dispose() {} }) };
/** F19b1 (ADR-0042): box/lfo + fx (`blur`, geçitli `gated`) + beden ışığı veren nesne (`bodyfx`). */
export const fxRegistry = new Map([...registry, ['blur', fxManifest('blur')], ['gated', fxManifest('gated', { gate: 'on' })], ['bodyfx', bodyManifest]]);

/** Tohumlu [0, 1) üreteci (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const fixedNow = () => new Date('2026-12-01T22:00:00.000Z');

/** Yüzdelik (ms dizisi). */
export function percentile(values, p) {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

/** Test eşikleri (K12; T8 `test/unit/unit.config.js`'e taşıyabilir). */
export const perf = {
  nodeCount: 1000,
  connectionCount: 500,
  signalShare: 0.3,
  iterations: 1000,
  warmup: 50,
  fileRuns: 20,
  opP95Ms: 2,
  undoRedoP95Ms: 2,
  validateP95Ms: 50,
};

const NAMES = ['Şekil ığüşöç', 'ÇĞİÖŞÜ büyük', 'emoji 🎛️✨', 'birleşik é', '«tırnak» "çift" \\ ters', 'a'.repeat(120), 'Ünlü'];

/** Belirtimden rastgele geçerli değer (sınır değerleri dahil). */
export function randomValue(spec, rand) {
  const r = rand();
  switch (spec.type) {
    case 'number':
      if (r < 0.15) return spec.min;
      if (r < 0.3) return spec.max;
      return spec.min + rand() * (spec.max - spec.min);
    case 'bool':
      return r < 0.5;
    case 'color':
      return `#${Math.floor(rand() * 0xffffff).toString(16).padStart(6, '0')}`;
    case 'enum':
      return spec.options[Math.floor(r * spec.options.length)].value;
    case 'text':
      return NAMES[Math.floor(r * NAMES.length)].slice(0, spec.maxLength);
    default:
      throw new Error(spec.type);
  }
}

const pick = (arr, rand) => arr[Math.floor(rand() * arr.length)];

/**
 * Durumdan rastgele bir komut (geçerli olma olasılığı yüksek; döngü/çift bağlama reddedilebilir).
 * @param {object} store  createStore sonucu
 * @param {() => number} rand
 * @param {{ types?: string[], maxNodes?: number }} [opts]
 */
export function randomCommand(store, rand, { types = ['box', 'lfo'], maxNodes = 200 } = {}) {
  const s = store.state;
  const ids = s.order;
  const conns = Object.keys(s.connections);
  const editable = ids.filter((id) => store.registry.has(s.nodes[id].type));
  const r = rand();
  if (ids.length < 2 || (r < 0.12 && ids.length < maxNodes)) {
    return { type: 'node.add', operator: pick(types, rand), ...(rand() < 0.3 ? { name: pick(NAMES, rand) } : {}), ...(rand() < 0.2 && ids.length ? { index: Math.floor(rand() * ids.length) } : {}) };
  }
  if (r < 0.5 && editable.length) {
    const id = pick(editable, rand);
    const specs = store.registry.specs(s.nodes[id].type);
    const key = pick(Object.keys(specs), rand);
    return { type: 'node.setParam', id, key, value: randomValue(specs[key], rand) };
  }
  if (r < 0.55 && editable.length) {
    const id = pick(editable, rand);
    const specs = store.registry.specs(s.nodes[id].type);
    const values = {};
    for (const k of Object.keys(specs)) if (rand() < 0.4) values[k] = randomValue(specs[k], rand);
    return { type: 'node.setParams', id, values };
  }
  if (r < 0.6) return { type: 'node.rename', id: pick(ids, rand), name: pick(NAMES, rand) };
  if (r < 0.64) return { type: 'node.setEnabled', id: pick(ids, rand), enabled: rand() < 0.5 };
  if (r < 0.68) return { type: 'node.move', id: pick(ids, rand), index: Math.floor(rand() * ids.length) };
  if (r < 0.72) return { type: 'node.remove', id: pick(ids, rand) };
  const signals = editable.filter((id) => s.nodes[id].kind === 'signal');
  if (r < 0.86 && signals.length) {
    const target = pick(editable, rand);
    const param = s.nodes[target].kind === 'signal' ? 'rate' : pick(['x', 'y', 'opacity'], rand);
    return { type: 'connection.add', from: { node: pick(signals, rand), output: pick(['value', 'phase'], rand) }, to: { node: target, param } };
  }
  if (r < 0.92 && conns.length) return { type: 'connection.remove', id: pick(conns, rand) };
  if (r < 0.97 && conns.length) {
    return { type: 'connection.setMap', id: pick(conns, rand), map: { smooth: rand(), invert: rand() < 0.5, curve: pick(['linear', 'ease-in', 'ease-out', 'ease-in-out'], rand) } };
  }
  return { type: 'project.rename', name: pick(NAMES, rand) };
}
