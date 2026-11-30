// MediaPipe modellerini public/models/ altına indirir. Var olanları atlar (--force ile yeniden indirir).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dst = resolve(root, 'public/models');
const force = process.argv.includes('--force');
const BASE = 'https://storage.googleapis.com/mediapipe-models';

const models = [
  ['selfie_segmenter.tflite', `${BASE}/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`],
  ['pose_landmarker_lite.task', `${BASE}/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`],
  ['pose_landmarker_full.task', `${BASE}/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`],
  ['pose_landmarker_heavy.task', `${BASE}/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task`],
  ['selfie_multiclass_256x256.tflite', `${BASE}/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite`],
];

mkdirSync(dst, { recursive: true });
for (const [name, url] of models) {
  const out = resolve(dst, name);
  if (existsSync(out) && !force) {
    console.log(`[fetch-models] var, atlandı: ${name}`);
    continue;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`[fetch-models] ${name}: HTTP ${res.status} (${url})`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(out, buf);
  console.log(`[fetch-models] ${name}: ${(buf.length / 1024).toFixed(0)} KB`);
}
