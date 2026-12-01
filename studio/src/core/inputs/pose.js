// pose.js: poz-lite sarmalayıcısı (worker içinde; ADR-0024). Yüz elipsi (yüz koruma, ADR-0022) ve poz sinyali (ADR-0021 §4) aynı
// sonuçtan beslenir. MediaPipe görevi enjekte edilir (`task.detectForVideo(src, ts)`); bu dosya paket içe aktarmaz.

const nowMs = () => performance.now();

/**
 * Poz çıktısını düz nesnelere çevirir (structuredClone ile aktarılabilir). Kişi yoksa null.
 * `score`: bölütleme modelinin poz skoru yoktur; tüm noktaların ortalama `visibility`'si.
 * @param {{ landmarks?: Array<Array<{x:number,y:number,z:number,visibility?:number}>> }} result
 * @returns {{ score: number, landmarks: Array<{x:number,y:number,z:number,visibility:number}> } | null}
 */
export function poseFromResult(result) {
  const lm = result?.landmarks?.[0];
  if (!lm || lm.length === 0) return null;
  const landmarks = lm.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0, visibility: p.visibility ?? 1 }));
  const score = landmarks.reduce((s, p) => s + p.visibility, 0) / landmarks.length;
  return { score, landmarks };
}

/** @param {{ task: { detectForVideo: Function }, now?: () => number }} o */
export function createPose({ task, now = nowMs }) {
  return {
    /** @returns {{ pose: ReturnType<typeof poseFromResult>, ms: number }} */
    run(src, ts) {
      const t0 = now();
      const r = task.detectForVideo(src, ts);
      const ms = now() - t0;
      return { pose: poseFromResult(r), ms };
    },
  };
}
