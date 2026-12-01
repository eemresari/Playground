// F8 vision fikstürleri (T15a). Çıktı test/fixtures/generated/vision/ (gitignore'lu; repoya GİRMEZ: fotoğrafların lisansı
// belgesiz, plan R5/T2). Kaynak fotoğraflar indirilir (MediaPipe test görselleri), ffmpeg ile 1280x720'ye letterbox
// edilir (portre 640x1000 sahte kamera olarak güvenilmez) ve tek JPEG x N kare = .mjpeg (Chromium/Electron
// `--use-file-for-fake-video-capture`) yazılır. Çevrimdışı kural (ADR-0006): testler indirmez; global-setup eksikse durur.
// Node, kabuk yok (ADR-0009); ffmpeg gerekir (make-asset-fixtures --regen ile aynı koşul).
// Kullanım: node scripts/make-vision-fixtures.mjs [--force]   ya da   import { makeVisionFixtures, missingVision }
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const visionDir = resolve(root, 'test/fixtures/generated/vision');

const MP = 'https://storage.googleapis.com/mediapipe-assets';
export const spec = {
  width: 1280,
  height: 720,
  frames: 90, // 3 s @30 fps; Chromium dosyayı döngüye alır
  jpegQuality: 2, // ffmpeg -q:v (1 en iyi)
  // kaynak fotoğraf -> sahte kamera dosyası. K3/K8 beden (male_full_height_hands), K7 el (victory).
  // sha256: İNDİRİLEN baytların beklenen özeti (2026-12-01 ilk indirmeden; tutmazsa fikstür yazılmaz). Elle konan fotoğraf doğrulanmaz.
  sources: [
    { photo: 'male_full_height_hands.jpg', url: `${MP}/male_full_height_hands.jpg`, out: 'body.mjpeg', sha256: '8a7fe5be8b90d6078b09913ca28f7e5d342f8d3cde856ab4e3327d2970b887f8' },
    { photo: 'victory.jpg', url: `${MP}/victory.jpg`, out: 'hand.mjpeg', sha256: '84cb8853e3df614e0cb5c93a25e3e2f38ea5e4f92fd428ee7d867ed3479d5764' },
  ],
  downloadTimeoutMs: 60_000, // tek fotoğraf indirmesi; takılan ağ e2e kurulumunu bekletmesin
};
export const required = spec.sources.flatMap((s) => [s.photo, s.out]);
export const missingVision = (dir = visionDir) => required.filter((f) => !existsSync(resolve(dir, f)));

/** İndirir, SHA-256'yı doğrular (uyuşmazsa fırlatır, dosya yazılmaz), sonra yazar. */
export async function download(url, out, sha256, fetchImpl = globalThis.fetch, timeoutMs = spec.downloadTimeoutMs) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = createHash('sha256').update(buf).digest('hex');
  if (sha256 && got !== sha256) throw new Error(`SHA-256 uyuşmuyor (beklenen ${sha256.slice(0, 12)}…, gelen ${got.slice(0, 12)}…) (${url})`);
  writeFileSync(out, buf);
}

/**
 * Bu e2e koşusu vision fikstürü ister mi? CLI argümanlarından (Playwright: `test [dosya…] [--project x] [-g desen]`):
 *  'all'      dosya süzgeci yok (tam koşu): üretmeyi dene, olmazsa uyar (ilgisiz senaryolar çalışabilsin)
 *  'targeted' vision ya da beden-efekt spec'i açıkça seçilmiş: üretilemezse (strict ise) dur
 *  'none'     yalnız ilgisiz dosyalar seçilmiş: hiç üretme (ağ/ffmpeg gerekmez)
 */
export function visionScope(argv) {
  const takesValue = new Set(['--project', '-g', '--grep', '--grep-invert', '--workers', '-j', '--reporter', '--config', '-c', '--timeout', '--retries', '--repeat-each', '--shard', '--output']);
  const files = [];
  const args = argv.slice(2);
  const at = args.indexOf('test');
  for (let i = at + 1; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('-')) {
      if (takesValue.has(a)) i++; // `--project chromium` biçimi: değer ayrı argüman
      continue;
    }
    files.push(a);
  }
  if (!files.length) return 'all';
  return files.some((f) => /vision|body-effects/i.test(f)) ? 'targeted' : 'none';
}

/** Fotoğraf -> 1280x720 siyah letterbox tek JPEG (ffmpeg), sonra N kez art arda = MJPEG akışı. */
function toMjpeg(photo, out, frames = spec.frames) {
  const tmp = `${out}.frame.jpg`;
  const { width: w, height: h } = spec;
  const vf = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,format=yuvj420p`;
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', photo, '-vf', vf, '-frames:v', '1', '-q:v', String(spec.jpegQuality), tmp], { encoding: 'utf8' });
  if (r.error || r.status !== 0) {
    throw new Error(`ffmpeg çalışmadı (${r.error?.message ?? r.stderr}). ffmpeg kur ya da PATH'e ekle.`);
  }
  const jpeg = readFileSync(tmp);
  rmSync(tmp);
  writeFileSync(out, Buffer.concat(Array.from({ length: frames }, () => jpeg)));
  return jpeg.length;
}

export async function makeVisionFixtures({ dir = visionDir, force = false } = {}) {
  mkdirSync(dir, { recursive: true });
  const made = {};
  for (const s of spec.sources) {
    const photo = resolve(dir, s.photo);
    if (force || !existsSync(photo)) {
      try {
        await download(s.url, photo, s.sha256);
      } catch (e) {
        throw new Error(
          `vision fikstürü indirilemedi: ${s.photo} (${e.message})\n  Elle koy: ${photo} (kendi fotoğrafın olabilir; lisans teyidi bekliyor)`,
        );
      }
    }
    const out = resolve(dir, s.out);
    if (force || !existsSync(out)) made[s.out] = toMjpeg(photo, out);
  }
  writeFileSync(
    resolve(dir, 'SOURCES.json'),
    JSON.stringify({ note: 'MediaPipe test görselleri; kökeni/lisansı belgesiz (kullanıcı teyidi bekliyor), repoya girmez', files: spec.sources.map((s) => ({ file: s.photo, source: s.url, derived: s.out })), size: `${spec.width}x${spec.height}`, frames: spec.frames }, null, 2) + '\n',
  );
  return made;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const made = await makeVisionFixtures({ force: process.argv.includes('--force') });
  console.log(`[make-vision-fixtures] ${visionDir} (${Object.keys(made).length} yeni dosya)`);
}
