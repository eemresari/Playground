// MediaPipe modellerini public/models/ altına indirir. Var olanları atlar (--force ile yeniden indirir).
// Birincil: storage.googleapis.com/mediapipe-models. Birincil başarısız olursa (HTTP hatası, ağ hatası, boş dosya)
// Hugging Face litert-community aynasına düşer (F4 T3; aynı dosya boyutları doğrulandı).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dst = resolve(root, 'public/models');
const force = process.argv.includes('--force');
const BASE = 'https://storage.googleapis.com/mediapipe-models';
const HF = 'https://huggingface.co/litert-community';

/** [dosya adı, birincil URL, yedek URL] */
export const models = [
  ['selfie_segmenter.tflite', `${BASE}/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`, `${HF}/MediaPipe-ImageSegmenter-Selfie-Square/resolve/main/selfie_segmenter.tflite`],
  ['pose_landmarker_lite.task', `${BASE}/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`, `${HF}/MediaPipe-PoseLandmarker-Lite/resolve/main/pose_landmarker_lite.task`],
  ['pose_landmarker_full.task', `${BASE}/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`, `${HF}/MediaPipe-PoseLandmarker-Full/resolve/main/pose_landmarker_full.task`],
  ['pose_landmarker_heavy.task', `${BASE}/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task`, `${HF}/MediaPipe-PoseLandmarker-Heavy/resolve/main/pose_landmarker_heavy.task`],
  ['selfie_multiclass_256x256.tflite', `${BASE}/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite`, `${HF}/MediaPipe-ImageSegmenter-Selfie-Multiclass/resolve/main/selfie_multiclass_256x256.tflite`],
  ['hand_landmarker.task', `${BASE}/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task`, `${HF}/MediaPipe-HandLandmarker-Full/resolve/main/hand_landmarker.task`],
  ['gesture_recognizer.task', `${BASE}/gesture_recognizer/gesture_recognizer/float16/latest/gesture_recognizer.task`, `${HF}/MediaPipe-GestureRecognizer/resolve/main/gesture_recognizer.task`],
];

/** URL'leri sırayla dener; ilk başarılı gövdeyi döner. */
export async function fetchWithFallback(name, urls, fetchImpl = fetch) {
  const errors = [];
  for (const url of urls.filter(Boolean)) {
    try {
      const res = await fetchImpl(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length) throw new Error('boş dosya');
      return { buf, url, errors };
    } catch (e) {
      errors.push(`${url}: ${e.message}`);
      console.warn(`[fetch-models] ${name}: ${e.message} (${url})`);
    }
  }
  throw new Error(`[fetch-models] ${name}: tüm kaynaklar başarısız\n  ${errors.join('\n  ')}`);
}

async function main() {
  mkdirSync(dst, { recursive: true });
  for (const [name, primary, backup] of models) {
    const out = resolve(dst, name);
    if (existsSync(out) && !force) {
      console.log(`[fetch-models] var, atlandı: ${name}`);
      continue;
    }
    const { buf, url } = await fetchWithFallback(name, [primary, backup]);
    writeFileSync(out, buf);
    console.log(`[fetch-models] ${name}: ${(buf.length / 1024).toFixed(0)} KB${url === primary ? '' : ' (yedek kaynak)'}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
