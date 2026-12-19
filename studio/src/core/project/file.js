// file.js: proje dosyası (.studyo) okuma/yazma (ADR-0017 §4). Saf: three/DOM/platform yok.
//
// Yazım kanoniktir: anahtar sırası sabit, parametreler belirtim sırasıyla, 2 boşluk girinti, sonda "\n";
// aynı durum her kayıtta aynı baytları verir. Değişiklik zamanı yazılmaz.
// Yükleme hattı: boyut → JSON.parse → format → sürüm (taşıma) → normalleştirme (eksik parametre = varsayılan,
// bilinmeyen parametre atılır + uyarı) → şema (graph/schema.js, store ile aynı) → çalışma durumu.
// Eksik operatörlü düğüm reddedilmez: olduğu gibi tutulur, uyarı olarak listelenir, kaydedince değişmeden yazılır.
// `node` parametreleri (F9b-4): geçersiz başvuru ('' olmayan, olmayan/uygunsuz/kendisi) '' yapılır + `dangling-ref` uyarısı
// (kural 10 yine güvenlik ağı); eksik parametre '' olur, sürüm artmaz.
// Varlık tablosu (sürüm 2, ADR-0020 §8): tüm girdiler şemayla doğrulanır; başvurulmayan girdi sonra sessizce atılır.
import { config as defaultConfig } from '../../config.js';
import { getModel, toFileObject, fromFileObject, referencedAssetIds } from '../graph/model.js';
import { specDefault } from '../graph/spec.js';
import { checkNodeParams, checkNodeSurface } from '../graph/rules.js';
import { checkFxTargets } from '../graph/fxTargets.js';
import { graphSizeError, isPlainObject, runSchema } from '../graph/schema.js';
import { migrate, migrations as defaultMigrations } from './migrate.js';

const zero = (x) => (x === 0 ? 0 : x); // -0 → 0

/**
 * @typedef {{ registry?: any, config?: object, migrations?: Record<number, Function> }} FileOptions
 *   registry: operators/registry.js `operators` (store'unkiyle aynı kaynak); config: platform config.
 */
const modelOf = (opts = {}) => getModel(opts.registry, opts.config ?? defaultConfig);

/** Çalışma durumu → kanonik dosya nesnesi. */
export function toFile(state, opts) {
  return toFileObject(state, modelOf(opts));
}

/** Doğrulanmış dosya nesnesi → çalışma durumu. */
export const fromFile = fromFileObject;

/** Çalışma durumu → kanonik metin (UTF-8 JSON, 2 boşluk, sonda \n). */
export function serialize(state, opts) {
  return `${JSON.stringify(toFile(state, opts), null, 2)}\n`;
}

/** Dosya nesnesini (güncel sürüm) şemayla doğrular → { ok: true } | { ok: false, errors }. */
export function validateFile(file, opts) {
  const r = runSchema(modelOf(opts).fileSchema, file);
  return r.ok ? { ok: true } : { ok: false, errors: r.errors };
}

function utf8Length(text) {
  return new TextEncoder().encode(text).length;
}

/**
 * `single` türünün (ADR-0037 §1) dosyadaki ikinci ve sonraki örnekleri atılır, bağlantıları ile birlikte; uyarı verilir
 * (dosyanın tümü reddedilmez: `dropped-param` emsali). Şema/`checkGraph` aynı kuralı yine denetler (savunma).
 */
function dropExtraSingles(file, model, warnings) {
  const seen = new Set();
  const dropped = new Set();
  file.nodes = file.nodes.filter((node, i) => {
    if (!isPlainObject(node) || typeof node.id !== 'string' || !model.registry.entry(node.type)?.single) return true;
    if (!seen.has(node.type)) {
      seen.add(node.type);
      return true;
    }
    dropped.add(node.id);
    warnings.push({ code: 'single-instance', message: `"${node.type}" sahnede en çok bir kez olabilir: "${node.name}" düğümü atıldı`, path: `nodes.${i}` });
    return false;
  });
  if (dropped.size && Array.isArray(file.connections)) {
    file.connections = file.connections.filter((c) => !(isPlainObject(c) && isPlainObject(c.from) && isPlainObject(c.to) && (dropped.has(c.from.node) || dropped.has(c.to.node))));
  }
}

/**
 * fx hedefleri (ADR-0042) dosya yüklemesinde onarılır (proje reddedilmez; `dangling-ref` emsali): olmayan / hedeflenemez
 * (nesne olmayan, bodyLight, kendisi) hedef kimlikleri düşer, boşalan liste `[]` kalır (atıl; tüm çıktıya DÖNMEZ); önceki bir fx
 * ile kısmen örtüşen küme `[]`'a çekilir. Komutta (dispatch) red davranışı aynıdır (rules.js).
 */
function repairFxTargets(file, model, warnings) {
  const byId = new Map();
  for (const n of file.nodes) if (isPlainObject(n) && typeof n.id === 'string' && !byId.has(n.id)) byId.set(n.id, n);
  const nodeOf = (id) => byId.get(id);
  const entryOf = model.registry.entry;
  const seen = [];
  file.nodes = file.nodes.map((node, i) => {
    if (!isPlainObject(node) || node.kind !== 'fx' || !Array.isArray(node.targets)) return node;
    const ok = (t) => typeof t === 'string' && checkFxTargets({ id: node.id, targets: [t] }, { nodeOf, entryOf, others: [] }) === null;
    let targets = node.targets;
    const kept = targets.filter(ok);
    if (kept.length !== targets.length) {
      warnings.push({
        code: 'dangling-ref',
        message: `"${node.name}" efektinin ${targets.length - kept.length} hedefi geçersiz (yok / nesne değil / beden efekti / yüzeye atanmış); hedef listesinden atıldı`,
        path: `nodes.${i}.targets`,
      });
      targets = kept;
    }
    if (targets.length && checkFxTargets({ id: node.id, targets }, { nodeOf, entryOf, others: seen })) {
      warnings.push({
        code: 'dangling-ref',
        message: `"${node.name}" efektinin hedefleri başka bir efekt katmanıyla örtüşüyor; hedef listesi boşaltıldı (atıl)`,
        path: `nodes.${i}.targets`,
      });
      targets = [];
    }
    const next = targets === node.targets ? node : { ...node, targets };
    byId.set(next.id, next);
    seen.push(next);
    return next;
  });
}

/**
 * Düğümün yüzey ataması (ADR-0046 §2) dosya yüklemesinde onarılır (proje reddedilmez; `dangling-ref` emsali): olmayan yüzeye,
 * beden efektine ya da `targets` taşıyan fx'e atama düşer (düğüm ana katmana döner). Komutta (dispatch) red davranışı aynıdır (rules.js).
 * Yüzey listesinin kendisi (geometri, sayı sınırı) onarılmaz: şema reddeder.
 */
function repairSurfaceRefs(file, model, warnings) {
  const ids = new Set(Array.isArray(file.surfaces) ? file.surfaces.filter(isPlainObject).map((s) => s.id) : []);
  file.nodes = file.nodes.map((node, i) => {
    if (!isPlainObject(node) || node.surface === undefined) return node;
    const e = checkNodeSurface(node, ids, model.registry.entry);
    if (!e || e.code === 'invalid') return node; // geçerli ya da tür hatası (şema reddeder)
    warnings.push({ code: 'dangling-ref', message: `"${node.name}" düğümünün yüzeyi geçersiz (${e.message}); ana katmana alındı`, path: `nodes.${i}.surface` });
    const { surface: _drop, ...rest } = node;
    return rest;
  });
}

/** Eksik parametreyi varsayılanla doldurur, desene uyan bilinmeyen parametreyi atar (uyarı), -0 → 0. */
function normalize(file, model, warnings) {
  const keyRe = new RegExp(model.config.project.paramKeyPattern);
  if (Array.isArray(file.nodes)) dropExtraSingles(file, model, warnings);
  if (Array.isArray(file.nodes)) {
    const byId = new Map();
    for (const n of file.nodes) if (isPlainObject(n) && typeof n.id === 'string' && !byId.has(n.id)) byId.set(n.id, n);
    file.nodes = file.nodes.map((node, i) => {
      if (!isPlainObject(node) || !isPlainObject(node.params)) return node;
      const entry = model.registry.entry(node.type);
      if (!entry) {
        warnings.push({
          code: 'missing-operator',
          message: `"${node.type}" operatörü yüklü değil: "${node.name}" düğümü korunuyor ama çizilmiyor`,
          path: `nodes.${i}.type`,
        });
        return { ...node, params: Object.fromEntries(Object.entries(node.params).map(([k, x]) => [k, zero(x)])) };
      }
      const pairs = entry.keys.map((k) => [k, Object.hasOwn(node.params, k) ? zero(node.params[k]) : specDefault(entry.specs[k])]);
      for (const k of Object.keys(node.params)) {
        if (Object.hasOwn(entry.specs, k)) continue;
        if (keyRe.test(k)) {
          warnings.push({ code: 'dropped-param', message: `${entry.type} türünde artık "${k}" parametresi yok; atıldı`, path: `nodes.${i}.params.${k}` });
        } else {
          pairs.push([k, node.params[k]]); // desene uymayan anahtar (ör. __proto__) kalır, şema reddeder
        }
      }
      const params = Object.fromEntries(pairs);
      if (Object.keys(entry.nodeParams).length > 0) {
        for (const e of checkNodeParams(params, entry.nodeParams, node.id, (id) => byId.get(id), model.registry.entry)) {
          params[e.key] = '';
          warnings.push({
            code: 'dangling-ref',
            message: `"${node.name}" düğümünün "${e.key}" başvurusu geçersiz (${e.message}); Kamera bedeni olarak sıfırlandı`,
            path: `nodes.${i}.params.${e.key}`,
          });
        }
      }
      return { ...node, params };
    });
  }
  if (Array.isArray(file.nodes)) repairSurfaceRefs(file, model, warnings);
  if (Array.isArray(file.nodes)) repairFxTargets(file, model, warnings);
  if (Array.isArray(file.connections)) {
    for (const c of file.connections) {
      const map = isPlainObject(c) ? c.map : undefined;
      if (!isPlainObject(map)) continue;
      if (Array.isArray(map.range)) map.range = map.range.map(zero);
      if (Object.hasOwn(map, 'smooth')) map.smooth = zero(map.smooth);
    }
  }
  return file;
}

/**
 * Metin → çalışma durumu.
 * @param {string} text
 * @param {FileOptions} [opts]
 * @returns {{ ok: true, state: object, warnings: { code, message, path }[], migratedFrom?: number }
 *         | { ok: false, error: { code, message, path }, errors: { code, message, path }[] }}
 */
export function parse(text, opts = {}) {
  const model = modelOf(opts);
  const P = model.config.project;
  const fail = (code, message, path = '') => {
    const error = { code, message, path };
    return { ok: false, error, errors: [error] };
  };
  if (typeof text !== 'string') return fail('invalid-input', 'dosya içeriği metin olmalı');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // UTF-8 BOM (Windows düzenleyicileri ekleyebilir)
  if (text.length > P.maxBytes || (text.length * 3 > P.maxBytes && utf8Length(text) > P.maxBytes)) {
    return fail('too-large', `dosya çok büyük (en çok ${P.maxBytes} bayt)`);
  }
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return fail('invalid-json', 'dosya okunamadı: geçerli JSON değil');
  }
  if (!isPlainObject(file)) return fail('invalid-file', 'proje dosyası bir JSON nesnesi olmalı');
  if (file.format !== P.format) return fail('wrong-format', 'bu bir Playground proje dosyası değil', 'format');

  const m = migrate(file, { current: P.version, table: opts.migrations ?? defaultMigrations });
  if (m.ok) {
    const f = m.file;
    const tooMany = graphSizeError(Array.isArray(f.nodes) ? f.nodes.length : 0, Array.isArray(f.connections) ? f.connections.length : 0, P);
    if (tooMany) return fail(tooMany.code, tooMany.message, tooMany.path);
  }
  if (!m.ok) return { ok: false, error: m.error, errors: [m.error] };
  const warnings = [...m.warnings];
  const normalized = normalize(m.file, model, warnings);

  const r = runSchema(model.fileSchema, normalized);
  if (!r.ok) return { ok: false, error: r.errors[0], errors: r.errors };
  const state = fromFileObject(normalized);
  const used = referencedAssetIds(normalized.nodes, state.assets, model);
  for (const id of Object.keys(state.assets)) if (!used.has(id)) delete state.assets[id];
  const result = { ok: true, state, warnings };
  if (m.from !== P.version) result.migratedFrom = m.from;
  return result;
}
