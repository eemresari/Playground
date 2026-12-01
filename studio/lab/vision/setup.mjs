// lab/vision/setup.mjs: T1 spike hazırlığı (uygulamaya girmez). Node + ffmpeg (spawnSync, kabuk yok; ADR-0009).
// 1) tasks-vision wasm → public/mediapipe/wasm   2) modeller → public/models (legacy/app/public/models'ten kopya)
// 3) fikstürler → .tmp/: body.mjpeg (1280x720 kompozit), hand.mjpeg, portrait.mjpeg (640x1000 ham)
// FFMPEG ortam değişkeni ya da PATH'teki `ffmpeg`. Fotoğraflar legacy/app/test/fixtures/generated/lab/images (gitignore'lu).
import { cpSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = dirname(fileURLToPath(import.meta.url));
export const tmp = join(here, '.tmp');
const repo = resolve(here, '../../..');
const imgDir = join(repo, 'legacy/app/test/fixtures/generated/lab/images');
const modelSrc = join(repo, 'legacy/app/public/models');
const MODELS = ['selfie_segmenter.tflite', 'pose_landmarker_lite.task', 'hand_landmarker.task'];

export const fixtures = {
  body: join(tmp, 'body.mjpeg'),
  hand: join(tmp, 'hand.mjpeg'),
  portrait: join(tmp, 'portrait.mjpeg'),
};

function ffmpeg(args) {
  const r = spawnSync(process.env.FFMPEG || 'ffmpeg', ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error}`);
}

export function setup() {
  cpSync(join(here, 'node_modules/@mediapipe/tasks-vision/wasm'), join(here, 'public/mediapipe/wasm'), { recursive: true });
  mkdirSync(join(here, 'public/models'), { recursive: true });
  for (const m of MODELS) cpSync(join(modelSrc, m), join(here, 'public/models', m));
  mkdirSync(tmp, { recursive: true });
  const comp = (img, out, extra = []) => {
    if (existsSync(out)) return;
    ffmpeg(['-loop', '1', '-i', join(imgDir, img), '-t', '5', '-r', '30',
      '-vf', 'scale=-2:720,pad=1280:720:(ow-iw)/2:0:black,format=yuvj420p', ...extra, out]);
  };
  comp('male_full_height_hands.jpg', fixtures.body, ['-c:v', 'mjpeg', '-q:v', '3', '-f', 'mjpeg']);
  comp('victory.jpg', fixtures.hand, ['-c:v', 'mjpeg', '-q:v', '3', '-f', 'mjpeg']);
  if (!existsSync(fixtures.portrait)) {
    ffmpeg(['-loop', '1', '-i', join(imgDir, 'male_full_height_hands.jpg'), '-t', '5', '-r', '30',
      '-vf', 'scale=640:1000,format=yuvj420p', '-c:v', 'mjpeg', '-q:v', '3', '-f', 'mjpeg', fixtures.portrait]);
  }
  return Object.fromEntries(Object.entries(fixtures).map(([k, v]) => [k, statSync(v).size]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(setup());
