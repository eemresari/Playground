// Bu dosya sivi, reaksiyonDifuzyon, suru, parcacikAlani klasörlerinde bayt-eş kopyadır (ADR-0016 §2); değiştirirsen dördünü birden değiştir, sim.test.js eşitliği sınar.
// inject.js: simülasyon enjeksiyonu (saf, three'siz). Beden maskesini ve el uçlarını operatörün dünya dikdörtgeni `rect`
// üzerindeki ızgaraya taşır. rect = { x, y, w, h }: (x, y) en küçük köşe, dünya y yukarı olduğundan iy, y ile artar.
// Gerekçe: bağlamda yalnız ileri eşleme (maskToWorld) var; ters eşleme yok. Bu yüzden maske ızgarası uv'de (gridW*oversample
// x gridH*oversample) örneklenir, her örnek maskToWorld ile dünyaya, oradan hücreye saçılır; hücre değeri düşen örneklerin ortalamasıdır.
// El landmark'ları ile maske aynı ham kamera karesinde (u sağa, v aşağı, aynalanmamış) olduğundan ikisi de aynı maskToWorld'den geçer.

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Dt'den bağımsız sönüm: k, refFps'te kare başı çarpandır. */
export function decayFor(k, dt, refFps = 60, maxDt = Infinity) {
  const d = finite(dt) && dt > 0 ? Math.min(dt, maxDt) : 0;
  return k ** (d * refFps);
}

/** Birikimli sabit adım sayısı. @returns {{ steps: number, acc: number }} acc: kalan birikim (adım kesri) */
export function stepsFor(dt, stepsPerSec, maxSteps, acc = 0) {
  let a = acc + (finite(dt) && dt > 0 ? dt * stepsPerSec : 0);
  let steps = Math.floor(a);
  if (steps > maxSteps) {
    steps = maxSteps;
    a = 0; // sınır aşıldı: birikmiş borcu at (ölüm sarmalı olmasın)
  } else a -= steps;
  return { steps, acc: a };
}

export function createInjector({ gridW, gridH, maxHands, oversample = 2 }) {
  const n = gridW * gridH;
  const occ = new Float32Array(n);
  const prev = new Float32Array(n);
  const sum = new Float32Array(n);
  const cnt = new Uint16Array(n);
  const hands = [];
  const last = new Map(); // el anahtarı → önceki uç konumu
  const p = { x: 0, y: 0 };

  function clearHands() {
    hands.length = 0;
    last.clear();
  }

  function sampleMask(body, rect) {
    const s = body.store;
    const cpu = s.cpu;
    const mw = s.width;
    const mh = s.height;
    if (!cpu || !(mw > 0) || !(mh > 0) || cpu.length < mw * mh) return false;
    sum.fill(0);
    cnt.fill(0);
    const sw = gridW * oversample;
    const sh = gridH * oversample;
    for (let j = 0; j < sh; j++) {
      const v = (j + 0.5) / sh;
      const row = Math.min(mh - 1, (v * mh) | 0) * mw;
      for (let i = 0; i < sw; i++) {
        const u = (i + 0.5) / sw;
        if (!body.maskToWorld(u, v, p)) continue;
        const ix = Math.floor(((p.x - rect.x) / rect.w) * gridW);
        const iy = Math.floor(((p.y - rect.y) / rect.h) * gridH);
        if (ix < 0 || iy < 0 || ix >= gridW || iy >= gridH) continue;
        const c = iy * gridW + ix;
        sum[c] += cpu[row + Math.min(mw - 1, (u * mw) | 0)];
        cnt[c]++;
      }
    }
    for (let c = 0; c < n; c++) occ[c] = cnt[c] ? Math.min(1, Math.max(0, sum[c] / cnt[c])) : 0;
    return true;
  }

  function updateHands(body, frame, dt, rect) {
    const list = Array.isArray(frame?.hands) ? frame.hands : [];
    const seen = new Set();
    hands.length = 0;
    for (let h = 0; h < list.length && hands.length < maxHands; h++) {
      const lm = list[h]?.landmarks;
      if (!lm || !lm[8] || !lm[0] || !lm[9]) continue;
      const tip = { x: 0, y: 0 };
      const palm = { x: 0, y: 0 };
      if (!body.maskToWorld(lm[8].x, lm[8].y, tip)) continue;
      if (!body.maskToWorld((lm[0].x + lm[9].x) / 2, (lm[0].y + lm[9].y) / 2, palm)) continue;
      const key = list[h].handedness || String(h);
      const o = last.get(key);
      const ok = o && finite(dt) && dt > 0;
      hands.push({
        key,
        x: tip.x,
        y: tip.y,
        vx: ok ? (tip.x - o.x) / dt : 0,
        vy: ok ? (tip.y - o.y) / dt : 0,
        palmX: palm.x,
        palmY: palm.y,
        // rect içi hücre koordinatı (ızgara birimi)
        gx: ((tip.x - rect.x) / rect.w) * gridW,
        gy: ((tip.y - rect.y) / rect.h) * gridH,
      });
      last.set(key, { x: tip.x, y: tip.y });
      seen.add(key);
    }
    for (const k of [...last.keys()]) if (!seen.has(k)) last.delete(k);
  }

  return {
    occ,
    prev,
    hands,
    /** body: ctx.body | null, handFrame: ctx.inputs.hand.frame() | null, dt: saniye, rect: {x,y,w,h} */
    update(body, handFrame, dt, rect) {
      prev.set(occ);
      const rectOk = rect && rect.w > 0 && rect.h > 0;
      const live = body && body.stale !== true && body.store && rectOk;
      if (!live || !sampleMask(body, rect)) occ.fill(0);
      // El maskeden bağımsız: beden maskesi bayat/yokken de eşleme (maskToWorld) varsa el işlenir.
      if (body && typeof body.maskToWorld === 'function' && rectOk) updateHands(body, handFrame, dt, rect);
      else clearHands();
    },
    /** −∇occ × |occ − prev| (merkezi fark, hücre başına). out {x, y} döner. */
    force(ix, iy, out) {
      out.x = 0;
      out.y = 0;
      if (ix < 0 || iy < 0 || ix >= gridW || iy >= gridH) return out;
      const c = iy * gridW + ix;
      const dOcc = Math.abs(occ[c] - prev[c]);
      if (!(dOcc > 0)) return out;
      const xl = Math.max(0, ix - 1);
      const xr = Math.min(gridW - 1, ix + 1);
      const yd = Math.max(0, iy - 1);
      const yu = Math.min(gridH - 1, iy + 1);
      const gx = (occ[iy * gridW + xr] - occ[iy * gridW + xl]) / Math.max(1, xr - xl);
      const gy = (occ[yu * gridW + ix] - occ[yd * gridW + ix]) / Math.max(1, yu - yd);
      out.x = -gx * dOcc;
      out.y = -gy * dOcc;
      return out;
    },
  };
}
