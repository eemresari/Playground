// assets-model.js: varlık arayüzünün saf mantığı (DOM/GPU yok, Vitest ile sınanır). F6b T13a, ADR-0020 §7 ve §10.
// Kullanan: ui/import.js (içe aktarma akışı), controls/asset.js + panels/inspector.js (satır), panels/library.js
// (bırakma alanı), panels/scene.js (Outliner uyarısı). Sayılar ve Türkçe iletiler config.assets / config.ui.assets'ten.
import { sniff } from '../core/assets/sniff.js';
import { formatBytes } from '../core/assets/validate.js';

/** Varlık türü → bırakmada eklenen operatör (Kütüphane "Nesneler"deki Görsel, Video, 3D model). */
export const ASSET_OPERATORS = Object.freeze({ image: 'image', video: 'video', model: 'model' });

/** Tür → operatör kimliği; bilinmeyen tür → null. */
export function operatorForKind(kind) {
  return Object.hasOwn(ASSET_OPERATORS, kind) ? ASSET_OPERATORS[kind] : null;
}

/** Operatör belirtiminde `accept === kind` olan ilk `asset` parametresinin anahtarı (yoksa null). */
export function assetParamKey(specs, kind) {
  for (const [key, spec] of Object.entries(specs ?? {})) {
    if (spec?.type === 'asset' && spec.accept === kind) return key;
  }
  return null;
}

/** `{ad}` yer tutucularını doldurur; bilinmeyen yer tutucu olduğu gibi kalır. */
export function formatMessage(template, vars = {}) {
  return String(template).replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : m));
}

/** config.assets.messages[key] doldurulmuş; anahtar yoksa `fallback`. */
export function messageFor(config, key, vars = {}, fallback = '') {
  const t = config.assets.messages?.[key];
  return typeof t === 'string' ? formatMessage(t, vars) : fallback;
}

/** Bir geri al adımını paylaşan komutların birleştirme anahtarı: `asset:<düğüm|drop>:<oturum>`. */
export const assetCoalesceKey = (target, session) => `asset:${target}:${session}`;

/**
 * Dosya baytları (ilk `sniffBytes`) → tür ya da null (ADR-0020 §1: uzantıya değil içeriğe bakılır).
 * @returns {'image'|'video'|'model'|null}
 */
export function kindFromBytes(bytes, config) {
  const hit = sniff(bytes, config.assets.signatures);
  return hit && Object.hasOwn(ASSET_OPERATORS, hit.kind) ? hit.kind : null;
}

/**
 * Bırakılan bir dosyanın sınıflandırması. `kind` null → atlanır ve ileti verilir (ayrı dosyalı `.gltf` için türe özgü).
 * @returns {{ ok: true, kind: string } | { ok: false, message: string }}
 */
export function classifyDrop(name, kind, config) {
  if (kind) return { ok: true, kind };
  if (/\.gltf$/i.test(name)) return { ok: false, message: messageFor(config, 'gltf-separate', { name }, 'Ayrı dosyalı .gltf desteklenmiyor') };
  return { ok: false, message: `Desteklenmeyen dosya: ${name}` };
}

/**
 * Bırakma listesini `maxDropFiles`'a kırpar (ilk N korunur).
 * @returns {{ accepted: any[], skipped: number, message: string|null }}
 */
export function limitDropFiles(files, max) {
  const list = Array.from(files ?? []);
  if (!(max > 0) || list.length <= max) return { accepted: list, skipped: 0, message: null };
  const skipped = list.length - max;
  return { accepted: list.slice(0, max), skipped, message: `En çok ${max} dosya bırakılabilir; ${skipped} dosya atlandı` };
}

/** İlerleme çubuğu yalnız bu boyutun üstündeki dosyada gösterilir (config.ui.assets.progressMinBytes). */
export const showsProgress = (bytes, config) => Number(bytes) >= config.ui.assets.progressMinBytes;

/** 0..1 → tamsayı yüzde 0..100 (kıstırılmış). */
export const percent = (fraction) => Math.round(Math.min(1, Math.max(0, Number(fraction) || 0)) * 100);

/**
 * Inspector varlık satırı modeli.
 * @param {object} o
 * @param {string} o.value parametre değeri ('' ya da kimlik)
 * @param {Record<string, {kind: string, name: string, mime: string, bytes: number}>} [o.table] state.assets
 * @param {{ state: string, code?: string, message?: string } | null} [o.status] assetsView.status(nodeId)
 * @param {{ name: string, bytes: number, progress: number|null } | null} [o.pending] sürmekte olan içe aktarma
 * @param {object} o.config
 * @returns {{ state: 'empty'|'loading'|'ok'|'missing'|'error', name: string, meta: string, status: string,
 *   progress: number|null }}
 */
export function assetRowModel({ value, table, status = null, pending = null, config }) {
  const entry = value && table && Object.hasOwn(table, value) ? table[value] : null;
  if (pending) {
    const progress = showsProgress(pending.bytes, config) ? percent(pending.progress ?? 0) : null;
    return {
      state: 'loading',
      name: pending.name,
      meta: formatBytes(pending.bytes),
      status: progress === null ? 'İçe aktarılıyor…' : `İçe aktarılıyor… %${progress}`,
      progress,
    };
  }
  if (!value) return { state: 'empty', name: 'Dosya yok', meta: '', status: '', progress: null };
  const name = entry?.name ?? 'bilinmeyen varlık';
  const meta = entry ? formatBytes(entry.bytes) : '';
  // Görünüm yoksa (test) tabloda olması yeter; görünüm var ama durum henüz yoksa yükleme sürüyor sayılır
  const state = status ? status.state : entry ? 'ok' : 'missing';
  switch (state) {
    case 'missing':
      return { state, name, meta, status: messageFor(config, 'missing', { name }, `Eksik: ${name}`), progress: null };
    case 'error': {
      const kind = config.assets.kindLabels?.[entry?.kind] ?? '';
      const text = status?.message || messageFor(config, 'decode', { kind, name }, `Açılamadı: ${name}`);
      return { state, name, meta, status: text, progress: null };
    }
    case 'loading':
      return { state, name, meta, status: 'Yükleniyor…', progress: null };
    default:
      return { state: 'ok', name, meta, status: '', progress: null };
  }
}

/**
 * Outliner uyarısı: eksik → warn, hata → danger, aksi hâlde null.
 * @returns {{ level: 'warn'|'danger', state: 'missing'|'error', message: string } | null}
 */
export function outlinerWarning(status, config) {
  if (!status) return null;
  if (status.state === 'missing') {
    return { level: 'warn', state: 'missing', message: status.message || messageFor(config, 'missing', { name: '' }, 'Eksik varlık').replace(/:\s*$/, '') };
  }
  if (status.state === 'error') {
    return { level: 'danger', state: 'error', message: status.message || 'Varlık açılamadı' };
  }
  return null;
}

/** Bırakma alanı biçim satırı: imza tablosundan, tür sırasıyla ".png .jpg .webp · .mp4 .webm · .glb". */
export function formatsLine(config) {
  return config.assets.kinds
    .map((kind) => [...new Set(config.assets.signatures.filter((s) => s.kind === kind).map((s) => `.${s.ext}`))].join(' '))
    .filter(Boolean)
    .join(' · ');
}

/** Bırakma alanı `<input accept>` ipucu: tüm türlerin uzantıları (kabul kararı içerik imzasıyla verilir). */
export function dropAccept(config) {
  return config.assets.kinds.map((k) => config.assets.accept[k]).filter(Boolean).join(',');
}
