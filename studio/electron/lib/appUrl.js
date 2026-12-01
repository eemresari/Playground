// appUrl.js — kabuğun URL kuralları (saf; Electron'u içe aktarmaz → Vitest ile test edilir).
// legacy/app/electron/lib/appUrl.js'ten kopyalandı (ADR-0016 §2: içe aktarma yok), davranış aynı.
// Başlangıç URL'si:
//   üretim: studio://app/index.html (dist/ özel protokolle; origin sabit → localStorage kalıcı)
//   dev:    STUDIO_URL (run.mjs Vite dev server adresini verir); yalnız loopback host ya da about:blank,
//           paketli sürümde (app.isPackaged) STUDIO_* değişkenlerinin hepsi yok sayılır
//   e2e:    STUDIO_URL=about:blank (fixture init script'lerini kurup kendisi gezinir)
import { extname, resolve, sep } from 'node:path';

/** Özel protokolün origin'i: `studio://app`. */
export function protocolOrigin(protocol) {
  return `${protocol.scheme}://${protocol.host}`;
}

/**
 * Geliştirme/test ortam değişkenlerini paketli sürümde yok sayar: paketliyse `devKeys` silinmiş kopya döner, değilse
 * olduğu gibi. Paketlide tek geçerli başlangıç origin'i studio://app'tir.
 * @param {Record<string, string|undefined>} env
 * @param {boolean} packaged app.isPackaged
 * @param {string[]} devKeys config.devEnv
 */
export function effectiveEnv(env, packaged, devKeys) {
  if (!packaged) return env;
  const out = { ...env };
  for (const k of devKeys) delete out[k];
  return out;
}

/**
 * STUDIO_URL doğrulaması: yalnız about:blank (e2e) ya da loopback http(s) host'u (Vite dev server). Dış host, başka
 * şema (file:, javascript:, studio:) ve bozuk URL → null.
 */
export function validStartUrl(raw, loopbackHosts) {
  const value = raw?.trim();
  if (!value) return null;
  if (value === 'about:blank') return value;
  let u;
  try {
    u = new URL(value);
  } catch {
    return null;
  }
  if ((u.protocol === 'http:' || u.protocol === 'https:') && loopbackHosts.includes(u.hostname)) return value;
  return null;
}

/**
 * Başlangıç URL'si: geçerli (loopback) STUDIO_URL varsa o, yoksa özel protokoldeki index. `env` önceden
 * `effectiveEnv`'den geçirilmiş olmalı (paketlide STUDIO_URL zaten silinir).
 */
export function startUrl(env, protocol, loopbackHosts = ['localhost', '127.0.0.1', '[::1]']) {
  return validStartUrl(env?.STUDIO_URL, loopbackHosts) || `${protocolOrigin(protocol)}/${protocol.index}`;
}

/**
 * Özel protokol isteğini dist/ içindeki dosya yoluna çevirir. Kaçış (`..`, kodlanmış `%2e%2e`, `%5c`), yanlış host
 * ya da bozuk kodlama → null (404).
 * @param {string} distDir mutlak yol
 * @param {string} url ör. studio://app/assets/index.js?v=1
 */
export function resolveAppFile(distDir, url, protocol) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== `${protocol.scheme}:` || u.host !== protocol.host) return null;
  let pathname;
  try {
    pathname = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;
  // Kodlanmış ters bölü ve '..' bölümleri (URL ayrıştırıcısı normalize etse de ikinci kez denetlenir)
  const parts = pathname.split(/[\\/]+/).filter(Boolean);
  if (parts.some((p) => p === '..')) return null;
  if (parts.length === 0) parts.push(protocol.index);
  const root = resolve(distDir);
  const file = resolve(root, ...parts);
  if (file !== root && !file.startsWith(root + sep)) return null;
  return file;
}

/** Dosya uzantısından MIME (tablo config'te). */
export function mimeFor(file, table) {
  return table[extname(file).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * URL'nin origin'i; about:/data: gibi host'suz URL'ler için null. Özel şemada (studio://app) WHATWG `URL.origin`
 * 'null' döndürür (özel olmayan şema), Chromium ise standard şema olarak `studio://app` sayar → elle kurulur.
 * Kabul eder: tam URL ya da yalnız origin (izin işleyicisinin requestingOrigin'i).
 */
export function originOf(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.origin !== 'null') return u.origin;
  return u.host ? `${u.protocol}//${u.host}` : null;
}

/**
 * Gezinme/izin/IPC için uygulama origin'i mi: özel protokol origin'i, başlangıç URL'sinin origin'i ya da yerel geri
 * döngü (localhost / 127.0.0.1 / [::1]) http(s) origin'i. Dış ağ adresi her zaman hayır.
 * Paketli sürümde (`packaged`, app.isPackaged) yalnız özel protokol origin'i: yerelde çalışan başka bir sunucu
 * (loopback) uygulama sayılmaz, IPC/izin alamaz.
 */
export function isAppOrigin(url, { protocol, start, loopbackHosts, packaged = false }) {
  const o = originOf(url);
  if (!o) return false;
  if (o === protocolOrigin(protocol)) return true;
  if (packaged) return false;
  if (start && o === originOf(start)) return true;
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && loopbackHosts.includes(u.hostname);
  } catch {
    return false;
  }
}

/**
 * window.open izin listesi: yalnız projektör sayfası, projektör pencere adıyla, açan sayfayla aynı origin'den.
 * @param {{ url: string, frameName: string }} details setWindowOpenHandler ayrıntıları
 * @param {string} openerUrl açan sayfanın URL'si
 * @param {{ windowName: string, page: string }} projector
 */
export function isProjectorOpen(details, openerUrl, projector) {
  if (details.frameName !== projector.windowName) return false;
  const o = originOf(details.url);
  if (!o || o !== originOf(openerUrl)) return false;
  const { pathname } = new URL(details.url);
  return pathname === `/${projector.page}` || pathname.endsWith(`/${projector.page}`);
}

/**
 * İzin isteği mediaTypes (ADR-0019 §4, ADR-0021): ['audio'] (mikrofon), ['video'] (kamera) ve ['audio', 'video'] → evet;
 * boş/tanımsız ve başka tür ('screen' vb.) içeren → hayır. Electron 45'te yalnız-video isteği `['video']` olarak gelir (F8 T1 c).
 */
export const mediaTypesOk = (types) => Array.isArray(types) && types.length > 0 && types.every((t) => t === 'audio' || t === 'video');

/**
 * İzin denetimi mediaType: 'audio' ve 'video' → evet; 'unknown'/tanımsız → hayır. Not: Electron 45 check işleyicisini kamera
 * için `mediaType: null` ile çağırıyor ve kararı istek işleyicisi veriyor (F8 T1 c); null burada da hayır kalır.
 */
export const mediaCheckOk = (type) => type === 'audio' || type === 'video';
