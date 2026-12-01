// shader.js — "Grid glow tracer" (Mårten Rånge, CC0) GLSL → TSL doğrudan çevirisi. Kaynak: original.glsl.
// Saf TSL: platforma/ctx'e bağlı değil. gridGlow(fragCoord, iResolution, iTime) → vec3 (Shadertoy O.xyz).
//
// Çeviri notları (GLSL'den sapmalar, hepsi sayısal olarak eşdeğer):
//  - Orijin: GLSL fragCoord sol-alt, WebGPU sol-üst. gridGlow girdisi WebGPU/TSL `screenCoordinate` gibi sol-üst
//    piksel merkezidir (x+.5, y+.5); içeride C.y = iResolution.y - fragCoord.y ile GLSL'in sol-alt koordinatına çevrilir.
//  - `Z[j]` dinamik bileşen indeksi ve `j ^= 2`: döngü 120 adım, j sırayla 2,0,2,0... (j^=2 önce uygulanır, ilk adım j=2).
//    Bu yüzden 60 turluk döngü, içinde iki sabit adım (z ekseni sonra x ekseni) olarak açıldı; dinamik indeks yok.
//  - `fbm_noise` 3 oktav (++k<4, k=1..3): sabit döngü, JS'te açıldı. `P.yz *= 2.*mat2(.6,.8,-.8,.6)` satır-vektör çarpımı:
//    y' = 1.2y + 1.6z, z' = -1.6y + 1.2z.
//  - `smoothstep(60.,40.,x)` (edge0 > edge1) GLSL/WGSL'de tanımsız; Hermite formülü açıkça yazıldı (uygulamaların hepsinde
//    aynı sonucu veren t = clamp((x-e0)/(e1-e0), 0, 1); t²(3-2t)).
//  - TSL'de tanh yok: tanh(x) = (e^2x - 1)/(e^2x + 1), x [-15, 15]'e kıstırılarak (exp taşmasına karşı).

import { Fn, vec2, vec3, vec4, float, fract, sin, cos, abs, clamp, dot, exp, normalize, Loop } from 'three/tsl';

// GLSL smoothstep(e0, e1, x), e0 > e1 de olabilir (yukarıdaki not).
const hermite = (e0, e1, x) => {
  const t = clamp(x.sub(e0).div(e1 - e0), 0, 1);
  return t.mul(t).mul(float(3).sub(t.mul(2)));
};

const tanh = (x) => {
  const e = exp(clamp(x, -15, 15).mul(2));
  return e.sub(1).div(e.add(1));
};

// float fbm_noise(vec3 P): 3 oktav, açık.
const fbmNoise = (P0) => {
  let P = P0.mul(0.2).toVar();
  let d = float(0);
  let a = 0.6;
  for (let k = 1; k < 4; k++) {
    d = d.add(dot(sin(P), cos(P.mul(1.618)).yzx).add(1).mul(a));
    a *= 0.5;
    const y = P.y;
    const z = P.z;
    // P.yz *= 2.*mat2(.6,.8,-.8,.6); ardından P = P.yzx
    P = vec3(P.x, y.mul(1.2).add(z.mul(1.6)), y.mul(-1.6).add(z.mul(1.2))).yzx.toVar();
  }
  return d;
};

/**
 * @param {Node} fragCoord    vec2: piksel merkezi, sol-üst orijin (TSL screenCoordinate ile aynı)
 * @param {Node} iResolution  vec2: piksel cinsinden boyut
 * @param {Node} iTime        float: saniye
 * @returns {Node} vec3 (0..1, ekran değeri; renk dönüşümü yok)
 */
export const gridGlow = Fn(([fragCoord, iResolution, iTime]) => {
  const r = iResolution;
  const C = vec2(fragCoord.x, r.y.sub(fragCoord.y)); // sol-alt orijin
  const I = normalize(vec3(C.sub(r.mul(0.5)), r.y)); // ray yönü
  const R = vec3(0, 0, iTime); // ray orijini
  const Z = fract(R.negate()).div(I).toVar(); // düzlem başına katedilen mesafe
  const o = vec3(0).toVar(); // biriken renk

  // 120 adım = 60 tur × 2 eksen (j=2: Z düzlemi, j=0: X düzlemi)
  const step = (axis) => {
    const Zj = Z[axis].toVar();
    const Ij = I[axis];
    const fo = hermite(60, 40, Zj); // uzakta sön
    const ff = hermite(10, 60, Zj); // sis (çizgi aliasing'ini azaltır)
    const p = Zj.mul(I).add(R).toVar();
    const d0 = fbmNoise(p).add(p.y.mul(0.2)); // tepe/kanyon
    const arg = p.x.mul(0.1).add(p.y.mul(0.3)).add(p.z.mul(0.2));
    const O = vec4(2, 7, 0, 2).add(arg).sin().add(1).toVar();
    const d = abs(d0).add(float(5e-4).div(Ij.mul(Ij))).add(ff.mul(1e-2));
    o.addAssign(O.w.div(d).mul(O.xyz).mul(fo));
    Z.addAssign(vec3(0.5).div(abs(I)));
  };

  Loop(60, () => {
    step('z');
    step('x');
  });

  return tanh(o.div(5e2));
});
