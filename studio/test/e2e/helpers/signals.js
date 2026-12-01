// Sinyal e2e yardımcıları (F7 T6): fikstür baytları, ses başlatma, sahne kurma, sayfa içi örnekleyiciler.
// Her şey window.studio üzerinden (DOM seçicisiz). Örnekleyiciler SAYFA İÇİNDE çalışır (IPC gidiş-dönüşü örnek aralığını
// bozmasın): her çizilen karede (test.frames değişince) bir örnek [performance.now(), değer].
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { e2e } from '../e2e.config.js';

const S = e2e.signals;

let fixtureB64 = null;
/** Fikstür WAV'ı base64 (Node tarafında bir kez okunur). */
export function fixtureBase64() {
  fixtureB64 ??= readFileSync(resolve(e2e.appRoot, e2e.audio.fixture.file)).toString('base64');
  return fixtureB64;
}

/**
 * Fikstürü bayt olarak ses girdisine verir (dev ve studio:// aynı yol: useFile(ArrayBuffer)). running olana dek bekler.
 * @returns {Promise<{ result:object, ms:number }>}
 */
export async function useFixture(s) {
  return s.page.evaluate(async (b64) => {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const t0 = performance.now();
    const result = await window.studio.inputs.audio.useFile(u8.buffer);
    return { result, ms: performance.now() - t0, status: window.studio.inputs.audio.status };
  }, fixtureBase64());
}

/** shape + audio ekler; `shape.<param> ← audio.<output>` bağlar. → { shape, audio, conn } */
export async function audioToShape(s, { param = 'opacity', output = 'bass', map = { range: [0, 1], smooth: 0, curve: 'linear' }, shapeParams } = {}) {
  const api = s.api;
  const shape = await api.addNode('shape', shapeParams ?? e2e.scenes.shape.params);
  const audio = await api.addNode('audio');
  const conn = await api.dispatchOk({ type: 'connection.add', from: { node: audio, output }, to: { node: shape, param }, ...(map ? { map } : {}) });
  return { shape, audio, conn };
}

/**
 * Sayfa içi örnekleyici. `read` bir İŞLEV GÖVDESİ DİZGESİ: `(studio) => number | null`. Her çizilen karede (frames
 * sayacı artınca) örnek alır. Dönen: { times: ms[], values: number[], frames, ms }. warmupMs boyunca örnek atılır.
 */
export function recordFrames(s, readSrc, { ms = S.windowMs, warmupMs = 0 } = {}) {
  return s.page.evaluate(
    ({ readSrc, ms, warmupMs }) =>
      new Promise((resolve) => {
        // eslint-disable-next-line no-new-func
        const read = new Function('studio', `return (${readSrc})(studio);`);
        const times = [];
        const values = [];
        const t0 = performance.now();
        const f0 = window.studio.test.frames;
        let last = f0;
        const tick = () => {
          const now = performance.now();
          const f = window.studio.test.frames;
          if (f !== last) {
            last = f;
            if (now - t0 >= warmupMs) {
              const v = read(window.studio);
              if (typeof v === 'number' && Number.isFinite(v)) {
                times.push(now);
                values.push(v);
              }
            }
          }
          if (now - t0 >= warmupMs + ms) resolve({ times, values, frames: last - f0, ms: now - t0 });
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    { readSrc: String(readSrc), ms, warmupMs },
  );
}

/**
 * Önizleme çıktısının merkez piksel luma'sı serisi (readOutput('preview'), kare başına bir). Sayfa içi; yalnız merkez
 * pikselin ortalaması okunur (yüklenen tam kare sayfada kalır).
 */
export function recordCenterLuma(s, { ms = S.windowMs, warmupMs = 0, which = 'preview' } = {}) {
  return s.page.evaluate(
    async ({ ms, warmupMs, which }) => {
      const t = window.studio.test;
      const times = [];
      const values = [];
      const t0 = performance.now();
      while (performance.now() - t0 < warmupMs + ms) {
        const o = await t.readOutput(which);
        const now = performance.now();
        if (now - t0 < warmupMs) continue;
        const cx = o.width >> 1;
        const cy = o.height >> 1;
        let sum = 0;
        let n = 0;
        for (let y = cy - 2; y <= cy + 2; y++) {
          for (let x = cx - 2; x <= cx + 2; x++) {
            const k = (y * o.width + x) * 4;
            sum += 0.2126 * o.data[k] + 0.7152 * o.data[k + 1] + 0.0722 * o.data[k + 2];
            n++;
          }
        }
        times.push(now);
        values.push(sum / n);
      }
      return { times, values, ms: performance.now() - t0 };
    },
    { ms, warmupMs, which },
  );
}

/**
 * Komutu/işlevi SAYFA İÇİNDE çalıştırır ve `pred` (sayfa içi işlev dizgesi) doğru olana dek her rAF'te yoklar.
 * Dönen: { ok, frames } — frames = pred'in doğru olduğu ilk gözlemin (test.frames - komut öncesi sayaç). Köprü kare
 * başında frames++ yapıp sonra güncellediği için, sayaç f0+1'e ulaştığı ilk gözlemde yeni durum görünmelidir: ≤ 1.
 */
export function framesUntil(s, actionSrc, predSrc, { maxFrames = 6 } = {}) {
  return s.page.evaluate(
    ({ actionSrc, predSrc, maxFrames }) =>
      new Promise((resolve) => {
        // eslint-disable-next-line no-new-func
        const action = new Function('studio', `return (${actionSrc})(studio);`);
        // eslint-disable-next-line no-new-func
        const pred = new Function('studio', `return (${predSrc})(studio);`);
        const f0 = window.studio.test.frames;
        const actionResult = action(window.studio);
        const tick = () => {
          const d = window.studio.test.frames - f0;
          if (d >= 1 && pred(window.studio)) return resolve({ ok: true, frames: d, actionResult });
          if (d > maxFrames) return resolve({ ok: false, frames: d, actionResult });
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    { actionSrc: String(actionSrc), predSrc: String(predSrc), maxFrames },
  );
}

/** Aralık/özet için küçük yardımcı. */
export const stat = (values) => ({ min: Math.min(...values), max: Math.max(...values), n: values.length });
