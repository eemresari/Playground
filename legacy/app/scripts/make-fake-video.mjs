// Sahte kamera videosu üretir (e2e testleri için): deterministik Y4M (I420), bağımlılıksız.
// Chromium'a `--use-file-for-fake-video-capture=<dosya>` ile verilir. Çıktı repoya girmez (gitignore).
// Kullanım: node scripts/make-fake-video.mjs [çıktı.y4m]   ya da   import { makeFakeVideo } from './make-fake-video.mjs'
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const defaultOut = resolve(root, 'test/fixtures/generated/fake-camera.y4m');

// Sayılar burada tek yerde; silüet biçimi config.mask.testShape ile aynı (maske uzayı, v aşağı, u en-boy ile ölçekli).
export const videoSpec = { width: 640, height: 360, frames: 30, fps: 30, bgY: 64, fgY: 200, chroma: 128 };

export async function makeFakeVideo(out = defaultOut, spec = videoSpec) {
  const { config } = await import(pathToFileURL(resolve(root, 'src/config.js')).href);
  const T = config.mask.testShape;
  const { width: w, height: h, frames, fps, bgY, fgY, chroma } = spec;
  const aspect = w / h;

  const luma = Buffer.alloc(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const u = (x / w - 0.5) * aspect;
      const v = y / h;
      const head = Math.hypot(u / T.headR, (v - T.headY) / T.headR);
      const torso = Math.hypot(u / T.torsoRx, (v - T.torsoY) / T.torsoRy);
      luma[i] = Math.min(head, torso) < 1 ? fgY : bgY;
    }
  }
  const cw = w >> 1, ch = h >> 1;
  const frame = Buffer.concat([
    Buffer.from('FRAME\n'),
    luma,
    Buffer.alloc(cw * ch, chroma),
    Buffer.alloc(cw * ch, chroma),
  ]);

  const header = Buffer.from(`YUV4MPEG2 W${w} H${h} F${fps}:1 Ip A1:1 C420jpeg\n`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.concat([header, ...Array.from({ length: frames }, () => frame)]));
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = await makeFakeVideo(process.argv[2] ? resolve(process.argv[2]) : defaultOut);
  console.log(`[make-fake-video] ${out}`);
}
