// fetch-models.mjs: MediaPipe modellerini public/models/ altına indirir (ADR-0021 §5; çalışma anında CDN yok, dosyalar yerel).
// legacy/app/scripts/fetch-models.mjs'ten evrildi (ADR-0016 §2: içe aktarma yok): yalnız selfie_segmenter, pose_landmarker_lite,
// hand_landmarker; dosya adları config.models'tan; SHA-256 doğrulaması eklendi (F8 T2 notu: birincil URL'ler `latest` etiketli,
// sağlama toplamı yayımlanmıyor → sabitler ilk gerçek indirmeden üretildi, 2026-12-01; birincil ve HF yedeği bayt bayt aynı çıktı).
// Birincil: storage.googleapis.com/mediapipe-models. Başarısızlıkta (HTTP/ağ hatası, boş dosya, hash uyuşmazlığı) Hugging Face
// litert-community aynası. İstek başına zaman aşımı config.models.fetchTimeoutMs. Var olan dosya hash'i tutuyorsa atlanır (--force:
// yeniden indirir); tutmuyorsa `.bad` olarak kenara alınır. Ağ yoksa UYARIYLA geçer (çıkış 0;
// postinstall'ı düşürmez, model yokken vision 'error' durumuna geçer, uygulama çalışır); --strict ile çıkış 1.
// Platformdan bağımsız Node (ADR-0009): `node scripts/fetch-models.mjs`.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config } from '../src/config.js';

const studioRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://storage.googleapis.com/mediapipe-models';
const HF = 'https://huggingface.co/litert-community';

/** config.models anahtarı → { birincil URL, yedek URL, beklenen SHA-256 (hex) }. Dosya adı config.models[key].path'in son bölümüdür. */
export const MODEL_SOURCES = {
  selfie: {
    primary: `${BASE}/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`,
    backup: `${HF}/MediaPipe-ImageSegmenter-Selfie-Square/resolve/main/selfie_segmenter.tflite`,
    sha256: '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',
  },
  poseLite: {
    primary: `${BASE}/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`,
    backup: `${HF}/MediaPipe-PoseLandmarker-Lite/resolve/main/pose_landmarker_lite.task`,
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  },
  hand: {
    primary: `${BASE}/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task`,
    backup: `${HF}/MediaPipe-HandLandmarker-Full/resolve/main/hand_landmarker.task`,
    sha256: 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  },
};

export const sha256Hex = (buf) => createHash('sha256').update(buf).digest('hex');

/** Kopyalanacak modeller: [{ key, name, path (public/ göreli), ...kaynaklar }] (config.models + MODEL_SOURCES). */
export function modelList(cfg = config) {
  return Object.entries(MODEL_SOURCES).map(([key, src]) => {
    const rel = cfg.models[key]?.path;
    if (typeof rel !== 'string') throw new Error(`config.models.${key}.path yok`);
    return { key, name: basename(rel), path: rel, ...src };
  });
}

/** URL'leri sırayla dener; ilk başarılı VE hash'i tutan gövdeyi döner, yoksa fırlatır. */
export async function fetchVerified(name, urls, sha256, fetchImpl = globalThis.fetch, warn = console.warn, timeoutMs = config.models.fetchTimeoutMs) {
  const errors = [];
  for (const url of urls.filter(Boolean)) {
    try {
      // Zaman aşımı hem başlığı hem gövdeyi kapsar (signal gövde okumasına da işler): takılan bağlantı kurulumu bekletmez
      const signal = AbortSignal.timeout(timeoutMs);
      const res = await fetchImpl(url, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length) throw new Error('boş dosya');
      const got = sha256Hex(buf);
      if (got !== sha256) throw new Error(`SHA-256 uyuşmuyor (beklenen ${sha256.slice(0, 12)}…, gelen ${got.slice(0, 12)}…)`);
      return { buf, url };
    } catch (e) {
      errors.push(`${url}: ${e.message}`);
      warn(`[fetch-models] ${name}: ${e.message} (${url})`);
    }
  }
  throw new Error(`${name}: tüm kaynaklar başarısız\n  ${errors.join('\n  ')}`);
}

/**
 * @param {object} [o]
 * @param {string} [o.root] studio/ kökü
 * @param {boolean} [o.force]
 * @returns {Promise<{ ok: string[], skipped: string[], failed: string[] }>}
 */
export async function fetchModels({ root = studioRoot, force = false, fetchImpl = globalThis.fetch, log = console.log, warn = console.warn } = {}) {
  const out = { ok: [], skipped: [], failed: [] };
  for (const m of modelList()) {
    const file = join(root, 'public', ...m.path.split('/'));
    if (existsSync(file)) {
      if (sha256Hex(readFileSync(file)) === m.sha256) {
        if (!force) {
          log(`[fetch-models] var, atlandı: ${m.name}`);
          out.skipped.push(m.name);
          continue;
        }
      } else {
        // Hash'i tutmayan mevcut dosya (yarım/bozuk/başka sürüm) yerinde bırakılmaz: vision onu yüklemeye çalışmasın.
        // İndirme başarısız olsa da dosya yok sayılır (uyarı + vision 'error'); `.bad` inceleme içindir (gitignore'lu).
        rmSync(`${file}.bad`, { force: true });
        renameSync(file, `${file}.bad`);
        warn(`[fetch-models] ${m.name}: mevcut dosya SHA-256'yı tutmuyor, ${m.name}.bad olarak kenara alındı`);
      }
    }
    try {
      const { buf, url } = await fetchVerified(m.name, [m.primary, m.backup], m.sha256, fetchImpl, warn);
      mkdirSync(dirname(file), { recursive: true });
      const part = `${file}.part`;
      try {
        writeFileSync(part, buf);
        renameSync(part, file);
      } finally {
        rmSync(part, { force: true });
      }
      log(`[fetch-models] ${m.name}: ${(buf.length / 1024).toFixed(0)} KB${url === m.primary ? '' : ' (yedek kaynak)'}`);
      out.ok.push(m.name);
    } catch (e) {
      warn(`[fetch-models] UYARI: ${e.message}\n  Model yok → vision kapalı kalır (uygulama çalışır). Ağ gelince: npm run fetch-models`);
      out.failed.push(m.name);
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const r = await fetchModels({ force: process.argv.includes('--force') });
  process.exit(r.failed.length && process.argv.includes('--strict') ? 1 : 0);
}
