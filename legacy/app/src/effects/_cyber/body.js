// body.js — maskeyi İSTENEN uv'de değerlendiren yardımcılar (silhouetteGlow / gommage kontur kalıbı, fonksiyon hâlinde).
// Glitch kayması ve RGB ayrışması gövdeyi kaydırılmış uv'lerde yeniden örneklemeyi gerektirir.
// Uzunluklar kare yüksekliği biriminde (maske uzayı, v ekseni); yatay ofsetler camAspect ile düzeltilir.

import { uniform, vec2, float, smoothstep } from 'three/tsl';

/**
 * @param {object} ctx efekt bağlamı
 * @returns {{distScale:any, bodyAt:Function, distAt:Function, rimAt:Function, haloAt:Function, update:Function}}
 */
export function bodyKit(ctx) {
  const N = ctx.nodes;
  const distScale = uniform(1); // normalize uzaklık → kare yüksekliği birimi (CPU'dan, her kare)
  const one = float(1);

  /** Eşiklenmiş gövde 0..1 */
  const bodyAt = (q) => smoothstep(N.maskLo, N.maskHi, N.maskTex.sample(q).r);
  /** Kenara mutlak uzaklık (gövde içinde; dışında 0) */
  const distAt = (q) => N.distTex.sample(q).r.mul(distScale);
  /** İç kontur: kenardan içeri `width` kalınlığında çizgi */
  const rimAt = (q, width) => bodyAt(q).mul(one.sub(smoothstep(0, width, distAt(q))));
  /** Dış hâle: q çevresindeki halkalarda gövde oranı, gövdenin dışında */
  const haloAt = (q, width, ring, radii = [0.5, 1]) => {
    let acc = float(0);
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2;
      for (const f of radii) {
        const off = vec2(Math.cos(a) * f, Math.sin(a) * f).mul(vec2(width.div(N.camAspect), width));
        acc = acc.add(bodyAt(q.add(off)));
      }
    }
    return acc.div(ring * radii.length).mul(one.sub(bodyAt(q)));
  };

  return {
    distScale,
    bodyAt,
    distAt,
    rimAt,
    haloAt,
    update() {
      distScale.value = ctx.dist.scale || 1;
    },
  };
}
