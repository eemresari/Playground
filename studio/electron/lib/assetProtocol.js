// assetProtocol.js — `varlik://depo/<sha256>` salt okunur protokol işleyicisi (ADR-0020 §3). Yalnız node:* +
// src/config.js (U-STR-9); Electron'u içe aktarmaz: istek nesnesinden yalnız `method`, `url`, `headers` okunur →
// Vitest'te düz nesneyle test edilir.
// Kurallar: yalnız GET/HEAD (405) · host `depo` + tam 64 küçük hex yol, değilse ya da depoda yoksa 404 · tek aralık
// `bytes=a-b | a- | -n` → 206 + Content-Range · sözdizimi bozuk ya da karşılanamaz → 416 + `bytes */N` · çok aralık →
// 200 tam · gövde akış (dosya tanıtıcısı akış bitince, hata ya da iptalde kapanır: Chromium videoda `bytes=N-` ister
// ve isteği yarıda keser, T10b) · ACAO yalnız `allowOrigin(Origin)` ise o origin (+ Vary: Origin). Origin'e göre
// reddedilmez: başlık yalnız <img crossOrigin> isteğinde gelir, fetch/<video>'da yok (T10b).
import * as nodeFsp from 'node:fs/promises';
import { extname } from 'node:path';
import { config as appConfig } from '../../src/config.js';

/**
 * Range başlığı → { start, end } (kapsayıcı) | 'multi' (çok aralık: tam yanıt) | 'invalid' (416) | null (başlık yok).
 * @param {string|null|undefined} header
 * @param {number} size dosya boyutu
 */
export function parseRange(header, size) {
  if (header === null || header === undefined || header === '') return null;
  const h = String(header).trim();
  const m = /^bytes=(.*)$/i.exec(h);
  if (!m) return 'invalid';
  if (m[1].includes(',')) return 'multi';
  const r = /^\s*(\d*)\s*-\s*(\d*)\s*$/.exec(m[1]);
  if (!r || (r[1] === '' && r[2] === '')) return 'invalid';
  let start;
  let end;
  if (r[1] === '') {
    const n = Number(r[2]);
    if (!Number.isSafeInteger(n) || n <= 0 || size <= 0) return 'invalid';
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(r[1]);
    end = r[2] === '' ? size - 1 : Math.min(Number(r[2]), size - 1);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return 'invalid';
    if (r[2] !== '' && Number(r[2]) < start) return 'invalid';
  }
  if (start >= size || start > end) return 'invalid';
  return { start, end };
}

/**
 * Dosyanın [start, end] aralığını okuyan web akışı. Tanıtıcı ilk okumada açılır; bitişte, hatada ve iptalde
 * (`cancel`) kapanır. Elle kurulur (Readable.toWeb yerine) ki kapanış birim testiyle doğrulanabilsin.
 * @param {string} file
 * @param {{ start: number, end: number, chunkBytes: number, fsp?: object, onClose?: () => void }} opts
 */
export function fileStream(file, { start, end, chunkBytes, fsp = nodeFsp, onClose }) {
  let fh = null;
  let pos = start;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    const h = fh;
    fh = null;
    if (h) await h.close().catch(() => {});
    onClose?.();
  };
  return new ReadableStream({
    async pull(controller) {
      try {
        if (closed) return;
        if (!fh) fh = await fsp.open(file, 'r');
        if (closed) {
          // iptal açılış sırasında geldi
          await fh.close().catch(() => {});
          fh = null;
          return;
        }
        const want = Math.min(chunkBytes, end - pos + 1);
        if (want <= 0) {
          await close();
          controller.close();
          return;
        }
        const buf = new Uint8Array(want);
        const { bytesRead } = await fh.read(buf, 0, want, pos);
        if (bytesRead <= 0) {
          await close();
          controller.close();
          return;
        }
        pos += bytesRead;
        controller.enqueue(bytesRead === want ? buf : buf.subarray(0, bytesRead));
        if (pos > end) {
          await close();
          controller.close();
        }
      } catch (e) {
        await close();
        controller.error(e);
      }
    },
    async cancel() {
      await close();
    },
  });
}

/**
 * @param {object} deps
 * @param {(id: string) => ({ file: string, mime?: string, bytes?: number } | null)} deps.lookup depo dizini
 * @param {(origin: string) => boolean} deps.allowOrigin uygulama origin'i mi (appUrl.isAppOrigin bağlanır)
 * @param {Record<string, string>} [deps.mime] uzantı → MIME yedeği (girdide mime yoksa)
 * @param {{ scheme: string, host: string }} [deps.protocol] config.assets.protocol
 * @param {string} [deps.idPattern]
 * @param {number} [deps.chunkBytes] akış okuma parçası
 * @param {object} [deps.fsp]
 * @returns {(request: { method: string, url: string, headers: { get(name: string): string|null } }) => Promise<Response>}
 */
export function createAssetHandler({
  lookup,
  allowOrigin = () => false,
  mime = {},
  protocol = appConfig.assets.protocol,
  idPattern = appConfig.assets.idPattern,
  chunkBytes = 262_144,
  fsp = nodeFsp,
}) {
  const idRe = new RegExp(idPattern);
  const notFound = (extra = {}) => new Response('Bulunamadı', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', ...extra } });

  return async function handle(request) {
    const method = String(request.method || 'GET').toUpperCase();
    const origin = request.headers?.get?.('origin') ?? null;
    const cors = { vary: 'Origin' };
    if (origin && allowOrigin(origin)) cors['access-control-allow-origin'] = origin;

    if (method !== 'GET' && method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { allow: 'GET, HEAD', ...cors } });
    }
    let u;
    try {
      u = new URL(request.url);
    } catch {
      return notFound(cors);
    }
    if (u.protocol !== `${protocol.scheme}:` || u.host !== protocol.host) return notFound(cors);
    const id = u.pathname.startsWith('/') ? u.pathname.slice(1) : '';
    if (!idRe.test(id)) return notFound(cors);
    const entry = lookup(id);
    if (!entry) return notFound(cors);

    let size;
    try {
      const st = await fsp.stat(entry.file);
      if (!st.isFile()) return notFound(cors);
      size = st.size;
    } catch {
      return notFound(cors);
    }
    const type = entry.mime || mime[extname(entry.file).toLowerCase()] || 'application/octet-stream';
    const common = { 'content-type': type, 'accept-ranges': 'bytes', ...cors };

    let range = parseRange(request.headers?.get?.('range'), size);
    if (range === 'invalid') {
      return new Response(null, { status: 416, headers: { ...common, 'content-range': `bytes */${size}` } });
    }
    if (range === 'multi') range = null;

    const start = range ? range.start : 0;
    const end = range ? range.end : size - 1;
    const length = size === 0 ? 0 : end - start + 1;
    const headers = { ...common, 'content-length': String(length) };
    if (range) headers['content-range'] = `bytes ${start}-${end}/${size}`;
    const body = method === 'HEAD' || length === 0 ? null : fileStream(entry.file, { start, end, chunkBytes, fsp });
    return new Response(body, { status: range ? 206 : 200, headers });
  };
}
