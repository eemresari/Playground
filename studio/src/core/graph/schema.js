// schema.js: varlık şemaları (düğüm, eksik operatörlü düğüm, bağlantı) ve proje dosyası şeması (ADR-0017 §4).
// Komutlar dokundukları varlığı BU şemalarla doğrular; dosya yüklemesi aynı şemaları dizi içinde kullanır.
// Bütünlük (yinelenen kimlik, uçlar, kural 4–6) `rawCheck` içinde rules.js ile. Saf: three/DOM/platform yok.
import * as v from 'valibot';
import { KINDS, COLOR_PATTERN } from './spec.js';
import { checkGraph } from './rules.js';

/** Kod noktası sayısı: ad uzunluğu `core/assets` `sanitizeName` ile aynı ölçüyle (vekil çift tek karakter). */
const codePointLength = (x) => Array.from(x).length;

/** Düz nesne: prototipi Object.prototype ya da null (Map, Date, sınıf örneği, dizi değil). */
export function isPlainObject(x) {
  if (x === null || typeof x !== 'object') return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}

const TYPE_NAMES = {
  string: 'metin',
  number: 'sayı',
  boolean: 'true/false',
  object: 'nesne',
  strict_object: 'nesne',
  array: 'dizi',
  tuple: 'dizi',
};
const RECEIVED = { Object: 'nesne', Array: 'dizi', undefined: 'boş', null: 'null' };
const received = (issue) => RECEIVED[issue.received] ?? issue.received;

/**
 * Açık mesajı olmayan valibot sorunları için Türkçe mesaj (safeParse `message` yapılandırması; genel durum
 * değiştirilmez). Kullanıcıya giden hiçbir mesaj İngilizce kalmaz.
 */
export function turkishMessage(issue) {
  switch (issue.type) {
    case 'strict_object':
    case 'object':
      if (issue.expected === 'never') return `bilinmeyen alan: "${issue.input}"`;
      if (issue.input === undefined && typeof issue.expected === 'string' && issue.expected.startsWith('"')) {
        return `eksik alan: ${issue.expected}`;
      }
      return `nesne bekleniyordu, ${received(issue)} geldi`;
    case 'string':
    case 'number':
    case 'boolean':
    case 'array':
    case 'tuple':
      return `${TYPE_NAMES[issue.type]} bekleniyordu, ${received(issue)} geldi`;
    case 'literal':
      return `${issue.expected} olmalı, ${received(issue)} geldi`;
    case 'picklist':
      return `şunlardan biri olmalı: ${issue.expected}`;
    case 'variant':
      return `geçersiz tür: ${received(issue)}`;
    case 'min_value':
      return `en az ${issue.requirement} olmalı`;
    case 'max_value':
      return `en çok ${issue.requirement} olmalı`;
    case 'min_length':
      return issue.requirement === 1 ? 'boş olamaz' : `en az ${issue.requirement} karakter olmalı`;
    case 'max_length':
      return `en çok ${issue.requirement} karakter olmalı`;
    case 'regex':
      return `biçim geçersiz: ${received(issue)}`;
    case 'finite':
      return 'sonlu bir sayı olmalı';
    case 'integer':
      return 'tamsayı olmalı';
    case 'iso_timestamp':
      return 'ISO tarih-saat olmalı';
    default:
      return `geçersiz değer: ${received(issue)}`;
  }
}

/** Tüm safeParse çağrılarının yapılandırması: varlık başına tek hata (boru ilk sorunda durur), Türkçe mesaj. */
export const PARSE_CONFIG = Object.freeze({ abortPipeEarly: true, message: turkishMessage });

/**
 * Graph boyutu sınırı (config.project.maxNodes / maxConnections). Şema da denetler; bu hızlı ön denetim büyük
 * dizileri öğe öğe doğrulamadan reddeder (dosya yüklemesi, store.load, ekleme komutları).
 * @returns {{ code: 'too-many', message: string, path: string } | null}
 */
export function graphSizeError(nodeCount, connectionCount, project) {
  if (nodeCount > project.maxNodes) return { code: 'too-many', message: `en çok ${project.maxNodes} düğüm olabilir`, path: 'nodes' };
  if (connectionCount > project.maxConnections) {
    return { code: 'too-many', message: `en çok ${project.maxConnections} bağlantı olabilir`, path: 'connections' };
  }
  return null;
}

/** valibot sorunları → [{ code, message, path }]. rawCheck sorunlarında kural kodu `expected` alanında taşınır. */
export function issuesToErrors(issues, code = 'invalid') {
  return issues.map((issue) => ({
    code: issue.type === 'raw_check' && issue.expected ? issue.expected : code,
    message: issue.message,
    path: v.getDotPath(issue) ?? '',
  }));
}

/** valibot yol öğeleri (rawCheck'te sorunun yerini göstermek için). */
function pathItems(root, keys) {
  const items = [];
  let input = root;
  for (const key of keys) {
    const value = input?.[key];
    items.push({ type: Array.isArray(input) ? 'array' : 'object', origin: 'value', input, key, value });
    input = value;
  }
  return items;
}

/**
 * Config'e bağlı temel şemalar.
 * @param {object} config  platform config (project, objectParams) + bağlantı eşleme ayarları (`connection`)
 */
export function createBaseSchemas(config, connection) {
  const P = config.project;
  const idRe = new RegExp(P.idPattern);
  const keyRe = new RegExp(P.paramKeyPattern);

  const id = v.pipe(
    v.string('kimlik metin olmalı'),
    v.maxLength(P.idMaxLength, `kimlik en çok ${P.idMaxLength} karakter olmalı`),
    v.regex(idRe, 'kimlik harfle başlamalı; harf, rakam, _ ve - içerebilir'),
  );
  const key = v.pipe(v.string('anahtar metin olmalı'), v.regex(keyRe, 'anahtar küçük harfle başlamalı; harf, rakam, _ ve . içerebilir'));
  const name = v.pipe(
    v.string('ad metin olmalı'),
    v.minLength(1, 'ad boş olamaz'),
    v.maxLength(P.nameMaxLength, `ad en çok ${P.nameMaxLength} karakter olmalı`),
  );
  const operatorId = v.pipe(v.string('operatör kimliği metin olmalı'), v.regex(idRe, 'operatör kimliği geçersiz'));
  const kind = v.picklist(KINDS, `kind şunlardan biri olmalı: ${KINDS.join(', ')}`);

  // Eksik operatörlü düğümün parametreleri: düz nesne, anahtar deseni, değer sayı (sonlu) / bool / metin.
  // (valibot `record` `__proto__` ve `constructor` anahtarlarını sessizce atlar; o yüzden kendi denetimimiz.)
  const looseParams = v.pipe(
    v.custom(isPlainObject, 'params nesne olmalı'),
    v.rawCheck(({ dataset, addIssue }) => {
      const params = dataset.value;
      for (const k of Object.keys(params)) {
        const value = params[k];
        const at = [{ type: 'object', origin: 'value', input: params, key: k, value }];
        if (!keyRe.test(k)) addIssue({ message: `geçersiz parametre anahtarı: "${k}"`, path: at });
        else if (!(typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)))) {
          addIssue({ message: 'değer sonlu sayı, true/false ya da metin olmalı', path: at });
        }
      }
    }),
  );
  // fx hedefleri (ADR-0042 §1): tekrarsız kimlik listesi, en çok `fx.maxTargets`. Anlamsal denetim (var mı, nesne mi, beden ışığı, örtüşme)
  // fxTargets.js `checkFxTargets` ile komutta ve dosya yüklemesinde.
  const maxTargets = config.fx.maxTargets;
  const targets = v.pipe(
    v.array(id, 'targets dizi olmalı'),
    v.maxLength(maxTargets, `en çok ${maxTargets} hedef olabilir`),
    v.check((list) => new Set(list).size === list.length, 'hedefler tekrarsız olmalı'),
  );
  // Eksik operatörlü düğüm `targets` taşıyabilir (kayıp olmaz); yalnız kind 'fx' için izinli (checkGraph).
  const missingNode = v.strictObject({
    id, type: operatorId, kind, name, enabled: v.boolean('enabled true/false olmalı'), params: looseParams, targets: v.optional(targets), surface: v.optional(id),
  });

  const num = v.pipe(v.number('sayı olmalı'), v.finite('sonlu bir sayı olmalı'));
  const hexColor = v.pipe(v.string('renk metni olmalı'), v.regex(COLOR_PATTERN, 'renk #rrggbb biçiminde olmalı'));
  const s = connection.smooth;
  const g = connection.gain;
  const map = v.strictObject({
    range: v.tuple([num, num], 'aralık [a, b] olmalı'),
    smooth: v.pipe(v.number('sayı olmalı'), v.finite('sonlu bir sayı olmalı'), v.minValue(s.min, `en az ${s.min} olmalı`), v.maxValue(s.max, `en çok ${s.max} olmalı`)),
    // Kazanç (ADR-0040 §3): isteğe bağlı; yoksa 1 (eski dosyalar değişmez)
    gain: v.optional(v.pipe(v.number('sayı olmalı'), v.finite('sonlu bir sayı olmalı'), v.minValue(g.min, `en az ${g.min} olmalı`), v.maxValue(g.max, `en çok ${g.max} olmalı`))),
    curve: v.picklist(connection.curves, `eğri şunlardan biri olmalı: ${connection.curves.join(', ')}`),
    invert: v.boolean('invert true/false olmalı'),
    // Renk hedefte uçlar (ADR-0037 §2); isteğe bağlı alan, sayı hedefte yok.
    colors: v.optional(v.tuple([hexColor, hexColor], 'colors [hexA, hexB] olmalı')),
  });
  const ends = { from: v.strictObject({ node: id, output: key }), to: v.strictObject({ node: id, param: key }) };
  // İki tür (ADR-0037 §2-3): `signal` eşlemeli, `palette` eşlemesiz (palet rengine doğrudan başvuru).
  const connectionSchema = v.variant(
    'kind',
    [
      v.strictObject({ id, kind: v.literal('signal'), ...ends, map }),
      v.strictObject({ id, kind: v.literal('palette'), ...ends }),
    ],
    'bağlantı türü "signal" ya da "palette" olmalı',
  );
  const meta = v.strictObject({
    name,
    created: v.pipe(v.string('tarih metin olmalı'), v.isoTimestamp('created ISO tarih-saat olmalı')),
    // Proje türü (ADR-0034): isteğe bağlı; yoksa 'bos' sayılır. Yalnız giriş ekranı/kütüphane sırası için, çalışma davranışını etkilemez.
    tur: v.optional(v.picklist((config.project.templates?.types ?? []).map((t) => t.id), 'tür geçersiz')),
  });

  return { id, key, name, operatorId, kind, targets, missingNode, surfaceEntry: createSurfaceSchema(id, name), map, connection: connectionSchema, meta, ...createAssetSchemas(config) };
}

/**
 * Yüzey girdisi (ADR-0046 §1): yalnız şekil/tip. Aralık, dışbükeylik, maske geçerliliği, yinelenen kimlik ve sayı sınırı anlamsal
 * denetimdir (`checkSurface` / rules.js `checkSurfaces`; komut ve dosya yüklemesi aynı işlevi kullanır).
 */
function createSurfaceSchema(id, name) {
  const num = v.pipe(v.number('sayı olmalı'), v.finite('sonlu bir sayı olmalı'));
  return v.strictObject({
    id,
    name,
    enabled: v.boolean('enabled true/false olmalı'),
    opacity: num,
    corners: v.pipe(v.array(num, 'corners dizi olmalı'), v.length(8, 'corners 8 sayı olmalı')),
    mask: v.nullable(v.array(num, 'mask dizi ya da null olmalı')),
    aspect: num,
    quality: num,
  });
}

/**
 * Varlık tablosu girdisi (ADR-0020 §8): `{ id, kind, name, mime, bytes }`. `mime` imza tablosundaki MIME'lerden
 * biri ve türüyle uyumlu; `bytes` pozitif tamsayı ve tür sınırı (`assets.maxBytes`) içinde; ad uzunluğu kod
 * noktasıyla (`sanitizeName` ile aynı ölçü). `asset.register` komutu ve dosya yüklemesi aynı şemayı kullanır.
 */
function createAssetSchemas(config) {
  const A = config.assets;
  const idRe = new RegExp(A.idPattern);
  const mimes = [...new Set(A.signatures.map((x) => x.mime))];
  const kindOfMime = new Map(A.signatures.map((x) => [x.mime, x.kind]));
  const assetId = v.pipe(v.string('varlık kimliği metin olmalı'), v.regex(idRe, 'varlık kimliği 64 haneli küçük onaltılık olmalı'));
  const assetFields = {
    kind: v.picklist(A.kinds, `varlık türü şunlardan biri olmalı: ${A.kinds.join(', ')}`),
    name: v.pipe(
      v.string('ad metin olmalı'),
      v.minLength(1, 'ad boş olamaz'),
      v.check((x) => codePointLength(x) <= A.nameMaxLength, `ad en çok ${A.nameMaxLength} karakter olmalı`),
    ),
    mime: v.picklist(mimes, `mime şunlardan biri olmalı: ${mimes.join(', ')}`),
    bytes: v.pipe(v.number('bayt sayı olmalı'), v.integer('bayt tamsayı olmalı'), v.minValue(1, 'bayt pozitif olmalı')),
  };
  const assetEntry = v.pipe(
    v.strictObject({ id: assetId, ...assetFields }),
    v.rawCheck(({ dataset, addIssue }) => {
      if (!dataset.typed) return;
      const a = dataset.value;
      if (kindOfMime.get(a.mime) !== a.kind) {
        addIssue({ message: `mime (${a.mime}) varlık türüyle (${a.kind}) uyuşmuyor`, path: pathItems(a, ['mime']) });
      } else if (a.bytes > A.maxBytes[a.kind]) {
        addIssue({ message: `${a.kind} en çok ${A.maxBytes[a.kind]} bayt olabilir`, path: pathItems(a, ['bytes']) });
      }
    }),
  );
  return { assetId, assetFields, assetEntry };
}

const nodeSchemaCache = new WeakMap(); // base → Map(entry → şema)

/** Kayıtlı tür için düğüm şeması (parametre şemaları ParamSpec'ten). */
export function nodeSchema(base, entry) {
  let byEntry = nodeSchemaCache.get(base);
  if (!byEntry) nodeSchemaCache.set(base, (byEntry = new Map()));
  let schema = byEntry.get(entry);
  if (!schema) {
    schema = v.strictObject({
      id: base.id,
      type: v.literal(entry.type),
      kind: v.literal(entry.kind, `${entry.type} türünün kind'ı "${entry.kind}" olmalı`),
      name: base.name,
      enabled: v.boolean('enabled true/false olmalı'),
      params: v.strictObject(entry.paramSchemas),
      // Yalnız fx düğümünde (ADR-0042 §1); başka türde strictObject "bilinmeyen alan" der
      ...(entry.kind === 'fx' ? { targets: v.optional(base.targets) } : {}),
      // Yalnız nesne ve fx düğümünde (ADR-0046 §2); başka türde strictObject "bilinmeyen alan" der
      ...(entry.kind === 'fx' || entry.kind === 'object' ? { surface: v.optional(base.id) } : {}),
    });
    byEntry.set(entry, schema);
  }
  return schema;
}

/** Dosyadaki bir düğümün şeması: türü kayıtlıysa tür şeması, değilse eksik operatör şeması (ön sınıflandırma). */
export function nodeSchemaFor(model, node) {
  const entry = isPlainObject(node) ? model.registry.entry(node.type) : undefined;
  return entry ? nodeSchema(model.base, entry) : model.base.missingNode;
}

/**
 * Proje dosyası şeması (kök `strictObject`; bilinmeyen kök anahtarı, ör. `safety`, reddedilir). Bütünlük (rawCheck):
 * yinelenen kimlikler, bağlantı kuralları, döngü, varlık tablosu yinelenen kimliği ve kural 9.
 */
export function createFileSchema(model) {
  const { base, config } = model;
  return v.pipe(
    v.strictObject({
      format: v.literal(config.project.format, 'Playground proje dosyası değil'),
      version: v.literal(config.project.version, `sürüm ${config.project.version} olmalı`),
      meta: base.meta,
      nodes: v.pipe(
        v.array(v.lazy((node) => nodeSchemaFor(model, node)), 'nodes dizi olmalı'),
        v.maxLength(config.project.maxNodes, `en çok ${config.project.maxNodes} düğüm olabilir`),
      ),
      connections: v.pipe(
        v.array(base.connection, 'connections dizi olmalı'),
        v.maxLength(config.project.maxConnections, `en çok ${config.project.maxConnections} bağlantı olabilir`),
      ),
      assets: v.array(base.assetEntry, 'assets dizi olmalı'),
      // Yüzey listesi (sürüm 3, ADR-0046): sıra = liste sırası; sayı sınırı ve geçerlilik checkGraph'ta (`surface-limit`, `surface-*`)
      surfaces: v.array(base.surfaceEntry, 'surfaces dizi olmalı'),
    }),
    v.rawCheck(({ dataset, addIssue }) => {
      if (!dataset.typed) return;
      for (const e of checkGraph(dataset.value, model.registry.entry, config.palette, config.surface)) {
        addIssue({ message: e.message, expected: e.code, path: pathItems(dataset.value, e.path) });
      }
    }),
  );
}

/** Şemayla doğrula → { ok: true, value } | { ok: false, errors }. */
export function runSchema(schema, input, code) {
  const r = v.safeParse(schema, input, PARSE_CONFIG);
  return r.success ? { ok: true, value: r.output } : { ok: false, errors: issuesToErrors(r.issues, code) };
}
