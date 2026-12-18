// Glif şekli: parçacık sprite'ını yumuşak nokta yerine bir sembol fontunun glifleriyle çizer (MSDF atlası, ctx.assets.font).
// Atlaslar yerel fontlardan gelir (localFonts.js `localShapes`; `npm run fonts:local`). Her parçacık kendi rastgele
// değeriyle (0..1) setten bir glif seçer; glif kare sprite'a en-boy oranı korunarak sığdırılır. Şekil yüklenmeden ya da
// 'nokta' seçiliyken `on` 0'dır: operatör eski noktasını çizer. _shared: registry "_" klasörlerini atlar.

import * as THREE from 'three/webgpu';
import { uniform, uniformArray, texture, uv, int, floor, clamp, abs, max, min, step, fwidth } from 'three/tsl';
import { localShapes } from './localFonts.js';

export const glyphShapeConfig = {
  maxGlyphs: 128, // uniform dizisi uzunluğu; atlas daha çoksa ilk bu kadarı kullanılır
  dotValue: 'nokta',
};

/** Panel seçenekleri: nokta + yerel glif setleri. Yerel set yoksa yalnız nokta (operatör parametreyi gizler). */
export const glyphShapeOptions = [
  { value: glyphShapeConfig.dotValue, label: 'Nokta' },
  ...Object.entries(localShapes).map(([value, s]) => ({ value, label: s.label })),
];
export const hasGlyphShapes = glyphShapeOptions.length > 1;

/**
 * BMFont JSON'undan glif kutuları: kare sprite uv'sinden atlas uv'sine eşleme.
 * Saf (birim test). Atlas dokusu flipY (TextureLoader varsayılanı): v = (H − y) / H.
 * @param {{ chars: { id: number, x: number, y: number, width: number, height: number }[], common: { scaleW: number, scaleH: number } }} font
 * @param {number} [maxGlyphs]
 * @returns {{ center: [number, number], scale: [number, number], half: [number, number] }[]}
 *   center: glif kutusunun atlas uv merkezi; scale: sprite uv birimi → atlas uv; half: kutunun atlas uv yarı boyu (dışı kırpılır)
 */
export function glyphRects(font, maxGlyphs = glyphShapeConfig.maxGlyphs) {
  const W = font?.common?.scaleW || 1;
  const H = font?.common?.scaleH || 1;
  const out = [];
  for (const c of font?.chars ?? []) {
    if (!(c.width > 0 && c.height > 0) || c.id <= 32) continue;
    const s = Math.max(c.width, c.height);
    out.push({
      center: [(c.x + c.width / 2) / W, (H - c.y - c.height / 2) / H],
      scale: [s / W, s / H],
      half: [c.width / 2 / W, c.height / 2 / H],
    });
    if (out.length >= maxGlyphs) break;
  }
  return out;
}

/**
 * @param {import('../types.js').OperatorContext} ctx
 * @returns {{ alpha: (rand: any) => any, on: any, set: (key: string) => void, dispose: () => void }}
 *   alpha(rand): glif kapsamı (0..1) TSL düğümü; rand parçacık başına 0..1. on: 1 = glif çiziliyor.
 */
export function createGlyphShape(ctx) {
  const M = glyphShapeConfig.maxGlyphs;
  const uA = uniformArray(Array.from({ length: M }, () => new THREE.Vector4()), 'vec4'); // center.xy, scale.xy
  const uB = uniformArray(Array.from({ length: M }, () => new THREE.Vector4()), 'vec4'); // half.xy
  const uCount = uniform(1);
  const on = uniform(0);
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  const tex = texture(blank);
  let want = glyphShapeConfig.dotValue;
  let disposed = false;

  function alpha(rand) {
    const idx = int(clamp(floor(rand.mul(uCount)), 0, uCount.sub(1)));
    const a = uA.element(idx);
    const b = uB.element(idx);
    const d = uv().sub(0.5).mul(a.zw); // sprite merkezinden atlas uv farkı
    const s = tex.sample(a.xy.add(d));
    const med = max(min(s.r, s.g), min(max(s.r, s.g), s.b));
    const sd = med.sub(0.5);
    const cov = clamp(sd.div(max(fwidth(sd), 1e-4)).add(0.5), 0, 1);
    const inside = step(abs(d.x), b.x).mul(step(abs(d.y), b.y));
    return cov.mul(inside);
  }

  function set(key) {
    want = key;
    const s = localShapes[key];
    if (!s) {
      on.value = 0;
      return;
    }
    ctx.assets.font(s.atlas).then(
      ({ font, texture: t }) => {
        if (disposed || want !== key) return;
        const rects = glyphRects(font, M);
        if (!rects.length) {
          on.value = 0;
          return;
        }
        rects.forEach((r, i) => {
          uA.array[i].set(r.center[0], r.center[1], r.scale[0], r.scale[1]);
          uB.array[i].set(r.half[0], r.half[1], 0, 0);
        });
        uCount.value = rects.length;
        tex.value = t; // atlas dokusu ctx.assets'in (paylaşımlı): burada dispose edilmez
        on.value = 1;
      },
      (e) => {
        if (disposed || want !== key) return;
        console.warn(`[şekil] ${s.label} atlası yüklenemedi (${e?.message ?? e}); nokta çiziliyor.`);
        on.value = 0;
      },
    );
  }

  return {
    alpha,
    on,
    set,
    dispose() {
      disposed = true;
      blank.dispose();
    },
  };
}
