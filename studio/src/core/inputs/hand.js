// hand.js: HandLandmarker sarmalayıcısı (worker içinde; ADR-0024). MediaPipe görevi enjekte edilir (`task.detectForVideo`);
// bu dosya paket içe aktarmaz. Çıktı ADR-0021 §4 biçimi (süzgeçsiz; 1€ ana iş parçacığında).

const nowMs = () => performance.now();

/**
 * @param {{ landmarks?: Array<Array<{x:number,y:number,z:number}>>, handedness?: Array<Array<{categoryName?:string,score?:number}>> }} result
 * @returns {Array<{ handedness: string, score: number, landmarks: Array<{x:number,y:number,z:number}> }>}
 *   `handedness` MediaPipe'ın etiketi ('Left' | 'Right'); görüntü aynalanmadan verildiği için etiket öznenin eline göredir
 *   (aynalama operatörün işi: hand.mirror)
 */
export function handsFromResult(result) {
  const lms = result?.landmarks ?? [];
  return lms.map((lm, i) => {
    const cat = result.handedness?.[i]?.[0];
    return {
      handedness: cat?.categoryName || 'Unknown',
      score: cat?.score ?? 0,
      landmarks: lm.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0 })),
    };
  });
}

/** @param {{ task: { detectForVideo: Function }, now?: () => number }} o */
export function createHand({ task, now = nowMs }) {
  return {
    /** @returns {{ hands: ReturnType<typeof handsFromResult>, ms: number }} */
    run(src, ts) {
      const t0 = now();
      const r = task.detectForVideo(src, ts);
      const ms = now() - t0;
      return { hands: handsFromResult(r), ms };
    },
  };
}
