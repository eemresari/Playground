// fake-host.js: platform/electron.js için sahte `window.studioHost` varlık yüzü (ana süreç taklidi, bellekte).
// Yanıtlar gerçek preload gibi { ok, value } | { ok: false, code, error }. Çağrı günlüğü `calls`; hata enjekte edilebilir.
import { createHash } from 'node:crypto';
import { sniff } from '../../../src/core/assets/sniff.js';
import { config } from '../../../src/config.js';

/**
 * @param {{ failChunkAt?: number, failBegin?: { code: string }, store?: Set<string> }} [opts]
 *   failChunkAt: bu sıradaki (0 tabanlı) parçada { ok: false, code: 'io' } döner
 */
export function createFakeHost(opts = {}) {
  const calls = [];
  const sessions = new Map();
  const stored = opts.store ?? new Set();
  let n = 0;
  const host = {
    calls,
    sessions,
    stored,
    assetImportBegin: async (decl) => {
      calls.push(['begin', decl]);
      if (opts.failBegin) return { ok: false, code: opts.failBegin.code, error: 'sahte ana süreç hatası' };
      const session = `s${(n += 1)}`;
      sessions.set(session, { decl, chunks: [], hash: createHash('sha256'), head: [] });
      return { ok: true, value: { session } };
    },
    assetImportChunk: async (session, data) => {
      const s = sessions.get(session);
      calls.push(['chunk', session, data.byteLength]);
      if (opts.failChunkAt !== undefined && s.chunks.length === opts.failChunkAt) return { ok: false, code: 'io', error: 'yazılamadı' };
      s.chunks.push(data.byteLength);
      s.hash.update(data);
      if (s.head.length < config.assets.sniffBytes) s.head.push(...data.subarray(0, config.assets.sniffBytes - s.head.length));
      return { ok: true, value: { received: s.chunks.reduce((a, b) => a + b, 0) } };
    },
    assetImportEnd: async (session) => {
      calls.push(['end', session]);
      const s = sessions.get(session);
      sessions.delete(session);
      const found = sniff(Uint8Array.from(s.head), config.assets.signatures);
      const id = s.hash.digest('hex');
      stored.add(id);
      return { ok: true, value: { id, kind: found.kind, name: s.decl.name, mime: found.mime, bytes: s.chunks.reduce((a, b) => a + b, 0) } };
    },
    assetImportAbort: async (session) => {
      calls.push(['abort', session]);
      sessions.delete(session);
      return { ok: true, value: true };
    },
    assetHas: async (ids) => {
      calls.push(['has', ids]);
      return { ok: true, value: ids.filter((id) => stored.has(id)) };
    },
  };
  return host;
}
