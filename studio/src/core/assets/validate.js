// validate.js: varlık kimliği, adı, tür sınırları, Türkçe ret iletileri ve boyut metni (ADR-0020 §1, §6).
// Saf: three/DOM/platform/node:* yok. Sayılar ve metinler `config.assets`'ten; testte kopya config verilir.
import { config as defaultConfig } from '../../config.js';
import { sniff, looksLikeJson } from './sniff.js';

const A0 = defaultConfig.assets;
const UNNAMED = 'adsız';

/** İçe aktarma/yükleme reddi. `code`: 'unsupported' | 'too-large' | 'dimension' | 'busy' | 'io' | 'missing' | 'decode'. */
export class AssetError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AssetError';
    this.code = code;
  }
  toJSON() {
    return { code: this.code, message: this.message };
  }
}

const idReCache = new Map();
const idRe = (pattern) => {
  let re = idReCache.get(pattern);
  if (!re) idReCache.set(pattern, (re = new RegExp(pattern)));
  return re;
};

/**
 * Varlık kimliği geçerli mi (sha256: 64 küçük onaltılık hane, `assets.idPattern`).
 * @param {unknown} id
 * @param {object} [assets]  config.assets
 */
export function checkId(id, assets = A0) {
  return typeof id === 'string' && idRe(assets.idPattern).test(id);
}

// Denetim karakterleri (C0, DEL, C1) ve yön denetimi biçim karakterleri (ad sahteciliği: "gpj.exe" gibi)
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g;

/**
 * Gösterim adı: yalnız son yol bileşeni (`/` ve `\` ayırıcı), denetim karakterleri atılır, baş/son boşluk kırpılır,
 * `nameMaxLength` KOD NOKTASIYLA kırpılır (vekil çift bölünmez); boşsa "adsız".
 * @param {unknown} fileName
 * @param {object} [assets]  config.assets
 * @returns {string}
 */
export function sanitizeName(fileName, assets = A0) {
  const raw = typeof fileName === 'string' ? fileName : '';
  const base = raw.split(/[/\\]/).pop() ?? '';
  const clean = base.replace(CONTROL_RE, '').trim();
  const points = Array.from(clean);
  const cut = points.length > assets.nameMaxLength ? points.slice(0, assets.nameMaxLength).join('').trim() : clean;
  return cut.length > 0 ? cut : UNNAMED;
}

/** Metnin kod noktası sayısı (ad uzunluğu kuralı `sanitizeName` ile aynı ölçüyle). */
export const codePointLength = (s) => Array.from(s).length;

/**
 * Tür başına en büyük bayt sayısı. Tarayıcı adaptörü tüm tamponu karıştırdığı için `maxBytesBrowser` önce gelir.
 * Bilinmeyen tür → 0 (her boyut sınırı aşar).
 * @param {string} kind
 * @param {{ browser?: boolean, assets?: object }} [opts]
 * @returns {number}
 */
export function limitFor(kind, { browser = false, assets = A0 } = {}) {
  if (!assets.kinds.includes(kind)) return 0;
  if (browser && Object.hasOwn(assets.maxBytesBrowser ?? {}, kind)) return assets.maxBytesBrowser[kind];
  return assets.maxBytes[kind];
}

const UNITS = ['KB', 'MB', 'GB', 'TB'];

/**
 * Bayt → Türkçe kısa metin, 1000 tabanlı: 512 → "512 B", 482113 → "482 KB", 1_200_000 → "1,2 MB", 2e9 → "2 GB".
 * 10'un altında bir ondalık (",0" yazılmaz), üstünde tamsayı.
 * @param {number} bytes
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '?';
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  let value = bytes;
  let unit = -1;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  let rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  if (rounded >= 1000 && unit < UNITS.length - 1) {
    // 999,6 KB → "1 MB" (yuvarlama birimi taşırdı)
    unit++;
    rounded = Math.round((rounded / 1000) * 10) / 10;
  }
  return `${String(rounded).replace('.', ',')} ${UNITS[unit]}`;
}

/**
 * Config iletisinden AssetError. İleti anahtarı: `key` verilmişse o, değilse `<code>.<kind>` varsa o, yoksa `code`.
 * Yer tutucular: {kind} tür etiketi (kindLabels), {name}, {size} (formatBytes), {limit} (too-large'da formatBytes,
 * dimension'da piksel; verilmezse config'teki sınır).
 * @param {string} code
 * @param {{ kind?: string, limit?: number, name?: string, size?: number, key?: string, browser?: boolean }} [params]
 * @param {object} [assets]  config.assets
 * @returns {AssetError}
 */
export function assetError(code, params = {}, assets = A0) {
  const { kind, name, size, key, browser } = params;
  const M = assets.messages;
  const msgKey = key ?? (kind !== undefined && Object.hasOwn(M, `${code}.${kind}`) ? `${code}.${kind}` : code);
  const template = Object.hasOwn(M, msgKey) ? M[msgKey] : M.io;
  let limit = params.limit;
  if (limit === undefined && code === 'too-large' && kind !== undefined) limit = limitFor(kind, { browser, assets });
  if (limit === undefined && code === 'dimension') limit = assets.image.maxDimension;
  const values = {
    kind: kind !== undefined && Object.hasOwn(assets.kindLabels, kind) ? assets.kindLabels[kind] : 'Dosya',
    name: name ?? '',
    size: typeof size === 'number' ? formatBytes(size) : '',
    limit: typeof limit === 'number' ? (code === 'too-large' ? formatBytes(limit) : String(limit)) : '',
  };
  const message = template.replace(/\{(kind|name|size|limit)\}/g, (_, k) => values[k]);
  return new AssetError(code, message);
}

/**
 * İlk baytlardan tür denetimi + `accept` eşleşmesi (iki adaptör ve bırakma alanı aynı kararı verir).
 * `accept` verilmezse (bırakma alanı) desteklenen her tür kabul edilir.
 * @param {Uint8Array | ArrayBuffer | ArrayBufferView} head  ilk `sniffBytes` bayt
 * @param {{ accept?: string, name?: string, assets?: object }} [opts]
 * @returns {{ ok: true, kind: string, mime: string, ext: string } | { ok: false, error: AssetError }}
 */
export function checkKind(head, { accept, name, assets = A0 } = {}) {
  const found = sniff(head, assets.signatures);
  if (found && (accept === undefined || found.kind === accept)) return { ok: true, ...found };
  if (!found && accept === 'model' && looksLikeJson(head)) {
    return { ok: false, error: assetError('unsupported', { kind: 'model', name, key: 'gltf-separate' }, assets) };
  }
  // accept yoksa (bırakma alanı) ve tanınmadıysa genel ileti (`unsupported`), varsa türe özgü ileti
  return { ok: false, error: assetError('unsupported', { kind: accept, name }, assets) };
}

/**
 * Beyan edilen boyut denetimi (içe aktarma öncesi).
 * @returns {AssetError | null}
 */
export function checkSize(kind, bytes, { browser = false, name, assets = A0 } = {}) {
  const limit = limitFor(kind, { browser, assets });
  if (!Number.isInteger(bytes) || bytes <= 0 || bytes > limit) {
    return bytes > limit ? assetError('too-large', { kind, limit, name, size: bytes }, assets) : assetError('io', { kind, name }, assets);
  }
  return null;
}
