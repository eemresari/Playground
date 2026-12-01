// ipcRules.js — IPC işleyicilerinin denetimleri (saf; Electron'suz → Vitest ile test edilir). ADR-0016 §3:
// gönderen kontrol penceresinin ana çerçevesi ve uygulama origin'i olmalı; metin boyutu config'te sınırlı; renderer
// dosya yolu göndermez (yalnız önerilen ad, burada dosya adına indirgenir).
import { basename, extname } from 'node:path';
import { isAppOrigin } from './appUrl.js';

/** UTF-8 bayt uzunluğu. */
export const byteLength = (text) => Buffer.byteLength(text, 'utf8');

/** Metin denetimi: null (geçerli) ya da Türkçe hata. */
export function checkText(text, maxBytes) {
  if (typeof text !== 'string') return 'Metin bekleniyordu.';
  // Hızlı yol: her UTF-16 birimi en çok 3 UTF-8 baytı
  if (text.length * 3 <= maxBytes) return null;
  if (byteLength(text) > maxBytes) return `Proje çok büyük (sınır ${maxBytes} bayt).`;
  return null;
}

/**
 * IPC göndereni izinli mi: kontrol penceresinin webContents'i, ana çerçeve (alt çerçeve/iframe değil) ve uygulama
 * origin'i (studio://app ya da başlangıç URL'si / loopback dev server).
 * @param {{ isControl: boolean, isMainFrame: boolean, frameUrl: string|null|undefined }} sender
 * @param {{ protocol: object, start: string, loopbackHosts: string[] }} originRules
 */
export function senderAllowed({ isControl, isMainFrame, frameUrl }, originRules) {
  return Boolean(isControl && isMainFrame && frameUrl && isAppOrigin(frameUrl, originRules));
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * Önerilen proje adını güvenli bir dosya adı gövdesine indirger (uzantısız). Yol ayırıcıları ve Windows'ta yasak
 * karakterler boşluğa döner; baştaki ve sondaki nokta/boşluk atılır; ayrılmış adlar '_' önekli; boşsa varsayılan.
 * Bu bir yol değildir: kaydetme diyaloğunun önerdiği ad olarak kullanılır, kullanıcı değiştirebilir.
 */
export function sanitizeFileName(name, { defaultName, maxLength }) {
  let s = typeof name === 'string' ? name.normalize('NFC') : '';
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^[. ]+/, '').replace(/[. ]+$/, '');
  if (WINDOWS_RESERVED.test(s.split('.')[0])) s = `_${s}`;
  s = [...s].slice(0, maxLength).join('').trim();
  return s || defaultName;
}

/** Yolun uzantısı yoksa `.ext` ekler (diyalog bazı platformlarda eklemez). */
export function withExtension(path, ext) {
  return extname(path) ? path : `${path}.${ext}`;
}

/**
 * Kaydetme diyaloğunun verdiği yol → yazılacak yol. Diyalog uzantıyı eklemediyse eklenir; ama uzantılı ad zaten
 * varsa diyaloğun üstüne yazma onayı o dosya için alınmamıştır → yazılmaz, hata döner (kullanıcı yeniden seçer).
 * @param {string} chosen diyalogdan gelen yol
 * @param {(path: string) => boolean} exists
 * @returns {{ file: string } | { error: string }}
 */
export function savePath(chosen, ext, exists) {
  const file = withExtension(chosen, ext);
  if (file !== chosen && exists(file)) {
    return { error: `"${basename(file)}" zaten var; üstüne yazmak için dosyayı uzantısıyla seçin.` };
  }
  return { file };
}

/**
 * projectOpened onayı: bekleyen açılışın belirteci eşleşirse yolu döner, yoksa null (tek kullanımlık).
 * @param {{ token: string, file: string } | undefined} pending
 * @param {unknown} token
 */
export function openedToken(pending, token) {
  return pending && typeof token === 'string' && token.length > 0 && pending.token === token ? pending.file : null;
}

/** Kullanıcıya gösterilen ad: dosya adı, `.ext` uzantısı atılmış. Renderer'a yol değil yalnız bu gider. */
export function displayName(path, ext) {
  const base = basename(path);
  const suffix = `.${ext}`;
  return base.toLowerCase().endsWith(suffix) ? base.slice(0, -suffix.length) : base;
}

/** Kaydetme seçenekleri: yalnız `as` (boolean) ve `suggestedName` (metin) alınır; diğer her şey yok sayılır. */
export function saveOptions(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  return { as: o.as === true, suggestedName: typeof o.suggestedName === 'string' ? o.suggestedName : '' };
}

/** notify seviyesi ve mesajı: geçersiz seviye → 'info'; mesaj metne çevrilip kesilir. */
export function notifyArgs(level, message, { levels, maxMessageLength }) {
  return {
    level: levels.includes(level) ? level : 'info',
    message: String(message ?? '').slice(0, maxMessageLength),
  };
}

/**
 * Kaydedilmemiş değişiklik diyaloğunun seçenekleri (dialog.showMessageBox). Proje adı kontrol karakterlerinden arınır,
 * uzunsa kesilir; boşsa varsayılan ad.
 * @param {unknown} name
 * @param {object} cfg shell.ipc.confirmUnsaved
 * @param {string} defaultName shell.files.defaultName
 */
export function confirmOptions(name, cfg, defaultName) {
  // eslint-disable-next-line no-control-regex
  let n = (typeof name === 'string' ? name : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  n = [...n].slice(0, cfg.nameMaxLength).join('').trim() || defaultName;
  return {
    type: 'warning',
    title: cfg.title,
    message: cfg.message.replace('{name}', () => n),
    detail: cfg.detail,
    buttons: cfg.buttons.map((b) => b.label),
    defaultId: cfg.defaultId,
    cancelId: cfg.cancelId,
    noLink: true,
  };
}

/** Diyaloğun yanıt indeksi → 'save' | 'discard' | 'cancel'. Geçersiz indeks → 'cancel' (belirsizlikte çalışma kaybedilmez). */
export function confirmChoice(response, cfg) {
  const b = Number.isInteger(response) ? cfg.buttons[response] : undefined;
  return b ? b.id : 'cancel';
}

/**
 * assetHas girdisi: kimlik dizisi, her biri desene uyar, en çok `max` öğe. Geçersizse null (yanıt hatası).
 * @param {unknown} ids
 * @param {{ idPattern: string, max: number }} opts
 * @returns {string[] | null}
 */
export function assetIds(ids, { idPattern, max }) {
  if (!Array.isArray(ids) || ids.length > max) return null;
  const re = new RegExp(idPattern);
  return ids.every((id) => typeof id === 'string' && re.test(id)) ? ids : null;
}

/**
 * Varlık içe aktarma beyanı: yalnız `kind` (metin), `name` (metin), `bytes` (sayı) alınır; diğer alanlar yok sayılır.
 * Sınır ve tür denetimi depoda (electron/lib/assets.js begin).
 */
export function assetDecl(d) {
  const o = d && typeof d === 'object' ? d : {};
  return {
    kind: typeof o.kind === 'string' ? o.kind : '',
    name: typeof o.name === 'string' ? o.name : '',
    bytes: typeof o.bytes === 'number' ? o.bytes : NaN,
  };
}

/** Varlık hatası → IPC yanıtı { ok: false, code, error }. Kodu olmayan beklenmedik hata 'io' sayılır. */
export function assetErrorResponse(e, codes = ['unsupported', 'too-large', 'busy', 'io', 'dimension']) {
  const code = e && codes.includes(e.code) ? e.code : 'io';
  return { ok: false, code, error: String(e?.message || 'Dosya okunamadı ya da yazılamadı') };
}

/**
 * Projektör ekran listesi → renderer'a giden biçim (F8b2 T25b). Yol/ham nesne yok; yalnız sayı kimlik, ad ve ölçü.
 * `label` boşsa "Ekran N". `active`: projektörün şu an bulunduğu (ya da açılınca seçilecek) ekran.
 * @param {{ id: number, bounds: { width: number, height: number }, label?: string }[]} displays
 * @param {number} primaryId
 * @param {number|null|undefined} activeId
 * @returns {{ id: number, label: string, width: number, height: number, primary: boolean, active: boolean }[]}
 */
export function displayList(displays, primaryId, activeId) {
  return displays.map((d, i) => ({
    id: d.id,
    label: d.label ? String(d.label) : `Ekran ${i + 1}`,
    width: d.bounds.width,
    height: d.bounds.height,
    primary: d.id === primaryId,
    active: d.id === activeId,
  }));
}

/**
 * projectorDisplaySet girdisi: yalnız sonlu tam sayı ve listede varsa kimliği döner, aksi null.
 * @param {unknown} id
 * @param {{ id: number }[]} displays
 * @returns {number|null}
 */
export function displayChoice(id, displays) {
  if (typeof id !== 'number' || !Number.isInteger(id)) return null;
  return displays.some((d) => d.id === id) ? id : null;
}
