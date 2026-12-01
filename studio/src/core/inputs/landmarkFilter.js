// landmarkFilter.js: landmark dizilerini 1€ filtresinden geçirir (ADR-0021 §4). Saf: DOM/saat yok.
// Her nokta için x, y, z ayrı süzülür; `visibility`/`presence` süzülmeden geçer. Çıktı yeni ve DONMUŞ (kare başına bir kez).

import { createOneEuro } from './oneeuro.js';

const freezeAll = (list) => Object.freeze(list.map((p) => Object.freeze(p)));

/** Tek landmark dizisi için süzgeç. @param {{minCutoff:number,beta:number,dCutoff:number}} cfg */
export function createLandmarkFilter(cfg) {
  /** @type {Array<[object, object, object]>} */
  let filters = [];
  return {
    /**
     * @param {Array<{x:number,y:number,z?:number,visibility?:number,presence?:number}>} landmarks
     * @param {number} t saniye
     * @returns {ReadonlyArray<object>} donmuş, süzülmüş noktalar
     */
    apply(landmarks, t) {
      while (filters.length < landmarks.length) filters.push([createOneEuro(cfg), createOneEuro(cfg), createOneEuro(cfg)]);
      if (filters.length > landmarks.length) filters.length = landmarks.length;
      return freezeAll(
        landmarks.map((p, i) => {
          const [fx, fy, fz] = filters[i];
          const out = { x: fx.filter(p.x, t), y: fy.filter(p.y, t), z: fz.filter(p.z ?? 0, t) };
          if (p.visibility !== undefined) out.visibility = p.visibility;
          if (p.presence !== undefined) out.presence = p.presence;
          return out;
        }),
      );
    },
    reset() {
      filters = [];
    },
  };
}

/**
 * El kümesi süzgeci: her el kendi süzgecinde (anahtar = `handedness`, aynı etiketten ikincisi `#2`). Bu çağrıda görünmeyen
 * elin süzgeci düşer (yeniden göründüğünde taze başlar, eski konuma doğru "kayma" olmaz).
 * @param {{minCutoff:number,beta:number,dCutoff:number}} cfg
 */
export function createHandsFilter(cfg) {
  /** @type {Map<string, ReturnType<typeof createLandmarkFilter>>} */
  let map = new Map();
  return {
    /**
     * @param {Array<{handedness:string,score:number,landmarks:Array<object>}>} hands
     * @param {number} t saniye
     * @returns {ReadonlyArray<object>} donmuş eller
     */
    apply(hands, t) {
      const next = new Map();
      const seen = new Map();
      const out = hands.map((h) => {
        const n = (seen.get(h.handedness) ?? 0) + 1;
        seen.set(h.handedness, n);
        const key = n === 1 ? h.handedness : `${h.handedness}#${n}`;
        const f = map.get(key) ?? createLandmarkFilter(cfg);
        next.set(key, f);
        return Object.freeze({ handedness: h.handedness, score: h.score, landmarks: f.apply(h.landmarks, t) });
      });
      map = next;
      return Object.freeze(out);
    },
    reset() {
      map = new Map();
    },
  };
}
