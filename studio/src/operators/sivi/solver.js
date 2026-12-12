// sivi/solver.js: GPU akışkan çözücüsü (kararlı akışkan, Jacobi basınç çözümü).
//
// Algoritma portu: Pavel Dobryakov, WebGL-Fluid-Simulation (GitHub: PavelDoGreat/WebGL-Fluid-Simulation), MIT.
// Copyright (c) 2017 Pavel Dobryakov
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
// files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
// modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
// Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice
// shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY
// OF ANY KIND, EXPRESS OR IMPLIED (tam metin: studio/THIRD_PARTY.md).
// Not: algoritma portu; shader'lar kopyalanmadı, TSL compute'a (instancedArray + fragment `.element(i)` okuma, lab/sim/OLCUM.md
// karar A) yeniden yazıldı. Sınır koşulu Pavel'den farklı: kenar hücrelerinde hız 0 (kapalı kutu).
//
// Adım: splat(+beden) → curl → vorticity → divergence(+basınç çarpanı) → Jacobi×J → gradyan çıkarma → advect(hız, boya).
// Tamponlar: vel/dye A (çalışma), B (advect çıktısı = sonuç). Splat geçişi B'den okuyup A'ya yazar (kopya geçişi gerekmez).
// Basınç: p0/p1 ping-pong, J çift → sonuç p0'da. Birimler: hız hücre/sn, konum 0..1 ızgara (y yukarı).

import * as THREE from 'three/webgpu';
import {
  Fn, instancedArray, instanceIndex, uniform, float, vec2, vec3, vec4, select, length, dot, max, min, mix, clamp, floor, exp, abs,
} from 'three/tsl';

const fin = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/**
 * @param {{ gridW: number, gridH: number, aspect?: number }} opts aspect: operatör dikdörtgeninin en-boy oranı (splat daireselliği)
 * @param {typeof import('./config.js').siviConfig} C
 */
export function createSolver({ gridW, gridH, aspect }, C) {
  const W = Math.max(8, Math.min(C.grid.maxW, Math.round(gridW)));
  const H = Math.max(8, Math.min(C.grid.maxH, Math.round(gridH)));
  const N = W * H;
  const WG = [C.workgroupSize];
  const gridScale = W / C.grid.refW; // hücre/sn cinsinden hızlar çözünürlükle büyür
  const jac = Math.max(C.jacobiMin, Math.min(C.jacobiMax, Math.round(C.jacobi / 2) * 2));

  // --- tamponlar ---
  const velA = instancedArray(N, 'vec4');
  const velB = instancedArray(N, 'vec4');
  const dyeA = instancedArray(N, 'vec4');
  const dyeB = instancedArray(N, 'vec4');
  const pr = [instancedArray(N, 'float'), instancedArray(N, 'float')];
  const curlB = instancedArray(N, 'float');
  const divB = instancedArray(N, 'float');
  const bodyBuf = instancedArray(N, 'vec2');
  const buffers = [velA, velB, dyeA, dyeB, pr[0], pr[1], curlB, divB, bodyBuf];

  // --- uniform'lar ---
  const uDt = uniform(1 / 60);
  const uDyeDt = uniform(1 / 60); // boya sönümü gerçek süreyle (akış zaman ölçeğinden bağımsız): göz güvenliği
  const uAspect = uniform(fin(aspect, W / H) > 0 ? fin(aspect, W / H) : W / H);
  const uCurl = uniform(C.curl);
  const uPressure = uniform(C.pressure);
  const uVelDiss = uniform(C.velDiss);
  const uDyeDiss = uniform(C.dyeDiss);
  const uBodyForce = uniform(0);
  const uBodyDye = uniform(C.bodyDye);
  const uBodyColor = uniform(new THREE.Vector3(1, 1, 1));
  const uDyeCap = uniform(C.dyeCap);
  const bodyGain = { value: 1 }; // beden kuvveti çarpanı (operatör `bedenGucu`)
  const sp0 = [];
  const sp1 = [];
  for (let i = 0; i < C.maxSplats; i++) {
    sp0.push(uniform(new THREE.Vector4(0, 0, 0, 0))); // x, y, dx·kuvvet, dy·kuvvet
    sp1.push(uniform(new THREE.Vector4(0, 0, 0, 1))); // r, g, b, yarıçap
  }
  const u = {
    curl: uCurl, pressure: uPressure, velDiss: uVelDiss, dyeDiss: uDyeDiss, bodyDye: uBodyDye, bodyColor: uBodyColor, dyeCap: uDyeCap,
    bodyForce: uBodyForce,
    bodyGain,
  };

  // --- ızgara yardımcıları (kenara kıstırılmış tamsayı okuma, elle bilineer) ---
  const idxOf = () => {
    const idx = instanceIndex.toInt();
    const y = idx.div(W);
    const x = idx.sub(y.mul(W));
    return { idx, x, y };
  };
  const at = (x, y) => clamp(y, 0, H - 1).mul(W).add(clamp(x, 0, W - 1));
  const cellAt = (buf, x, y) => buf.element(at(x, y));
  /** p: hücre birimi, hücre merkezi (i + 0.5). */
  const bil = (buf, p) => {
    const q = p.sub(0.5);
    const i0 = floor(q);
    const f = q.sub(i0);
    const ix = i0.x.toInt();
    const iy = i0.y.toInt();
    return mix(mix(cellAt(buf, ix, iy), cellAt(buf, ix.add(1), iy), f.x), mix(cellAt(buf, ix, iy.add(1)), cellAt(buf, ix.add(1), iy.add(1)), f.x), f.y);
  };
  const toCells = (uvNode) => uvNode.mul(vec2(W, H));

  // 1) splat + beden: A = B + enjeksiyon
  const splatPass = Fn(() => {
    const { idx, x, y } = idxOf();
    const p = vec2(x.toFloat().add(0.5).div(W), y.toFloat().add(0.5).div(H));
    const v = velB.element(idx).xy.toVar();
    const add = vec3(0, 0, 0).toVar();
    for (let s = 0; s < C.maxSplats; s++) {
      const d = p.sub(sp0[s].xy);
      const dd = vec2(d.x.mul(uAspect), d.y);
      const gau = exp(dot(dd, dd).negate().div(max(sp1[s].w, 1e-6)));
      v.addAssign(sp0[s].zw.mul(gau));
      add.addAssign(sp1[s].xyz.mul(gau));
    }
    const f = bodyBuf.element(idx);
    v.addAssign(f.mul(uBodyForce));
    add.addAssign(uBodyColor.mul(min(length(f).mul(uBodyDye), 1)));
    const lim = float(C.maxInjectPerSec).mul(uDt); // hücre başına enjeksiyon hızı sınırı
    const dye = min(dyeB.element(idx).xyz.add(clamp(add, 0, lim)), uDyeCap);
    velA.element(idx).assign(vec4(v, 0, 0));
    dyeA.element(idx).assign(vec4(dye, 0));
  })().compute(N, WG);

  // 2) curl = 0.5 (R.y − L.y − T.x + B.x)
  const curlPass = Fn(() => {
    const { idx, x, y } = idxOf();
    const L = cellAt(velA, x.sub(1), y).y;
    const R = cellAt(velA, x.add(1), y).y;
    const T = cellAt(velA, x, y.add(1)).x;
    const B = cellAt(velA, x, y.sub(1)).x;
    curlB.element(idx).assign(R.sub(L).sub(T).add(B).mul(0.5));
  })().compute(N, WG);

  // 3) vorticity: f = 0.5 (|T| − |B|, |R| − |L|) normalize × curl × C × (1, −1); vel += f dt; ±vortClamp
  const vortClamp = C.vortClamp * gridScale;
  const vortPass = Fn(() => {
    const { idx, x, y } = idxOf();
    const L = cellAt(curlB, x.sub(1), y);
    const R = cellAt(curlB, x.add(1), y);
    const T = cellAt(curlB, x, y.add(1));
    const B = cellAt(curlB, x, y.sub(1));
    const c = curlB.element(idx);
    const f = vec2(abs(T).sub(abs(B)), abs(R).sub(abs(L))).mul(0.5).toVar();
    f.assign(f.div(length(f).add(1e-4)).mul(uCurl).mul(c));
    f.y.assign(f.y.negate());
    const v = clamp(velA.element(idx).xy.add(f.mul(uDt)), -vortClamp, vortClamp);
    velA.element(idx).assign(vec4(v, 0, 0));
  })().compute(N, WG);

  // 4) divergence = 0.5 (R.x − L.x + T.y − B.y); basınç ×= pressure (aynı hücre: yarış yok)
  const divPass = Fn(() => {
    const { idx, x, y } = idxOf();
    const dv = cellAt(velA, x.add(1), y).x.sub(cellAt(velA, x.sub(1), y).x).add(cellAt(velA, x, y.add(1)).y).sub(cellAt(velA, x, y.sub(1)).y);
    divB.element(idx).assign(dv.mul(0.5));
    pr[0].element(idx).assign(pr[0].element(idx).mul(uPressure));
  })().compute(N, WG);

  // 5) Jacobi: p = (L + R + B + T − div) × 0.25
  const jacobiPass = (src, dst) => Fn(() => {
    const { idx, x, y } = idxOf();
    const s = cellAt(src, x.sub(1), y).add(cellAt(src, x.add(1), y)).add(cellAt(src, x, y.sub(1))).add(cellAt(src, x, y.add(1)));
    dst.element(idx).assign(s.sub(divB.element(idx)).mul(0.25));
  })().compute(N, WG);
  const jacNodes = [jacobiPass(pr[0], pr[1]), jacobiPass(pr[1], pr[0])];

  // 6) gradyan çıkarma: vel −= 0.5 (R − L, T − B); kenar hücrelerinde hız 0
  const gradPass = Fn(() => {
    const { idx, x, y } = idxOf();
    const gp = vec2(cellAt(pr[0], x.add(1), y).sub(cellAt(pr[0], x.sub(1), y)), cellAt(pr[0], x, y.add(1)).sub(cellAt(pr[0], x, y.sub(1)))).mul(0.5);
    const edge = x.equal(0).or(x.equal(W - 1)).or(y.equal(0)).or(y.equal(H - 1));
    const v = velA.element(idx).xy.sub(gp);
    velA.element(idx).assign(vec4(select(edge, vec2(0, 0), v), 0, 0));
  })().compute(N, WG);

  // 7) advect hız + boya (A → B). Geri izleme A hızıyla (basınç düzeltmeli, diverjanssız). Sönüm exp(−k dt).
  const maxSpeed = C.maxSpeed * gridScale;
  const advectPass = Fn(() => {
    const { idx, x, y } = idxOf();
    const c = vec2(x.toFloat().add(0.5), y.toFloat().add(0.5));
    const back = c.sub(velA.element(idx).xy.mul(uDt));
    const edge = x.equal(0).or(x.equal(W - 1)).or(y.equal(0)).or(y.equal(H - 1));
    const nv0 = bil(velA, back).xy.mul(exp(uVelDiss.mul(uDt).negate()));
    const sp = length(nv0);
    const nv1 = nv0.mul(min(1, float(maxSpeed).div(max(sp, 1e-6))));
    const nv = select(edge.or(sp.lessThan(1e7).not()), vec2(0, 0), nv1); // kenar ve NaN/sonsuz → 0
    velB.element(idx).assign(vec4(nv, 0, 0));
    const k = max(uDyeDiss, C.dyeFloor); // sönüm tabanı: göz güvenliği (config.js yorumu)
    const nd0 = min(bil(dyeA, back).xyz.mul(exp(k.mul(uDyeDt).negate())), uDyeCap);
    const nd = select(nd0.x.add(nd0.y).add(nd0.z).lessThan(1e7), max(nd0, 0), vec3(0, 0, 0));
    dyeB.element(idx).assign(vec4(nd, 0));
  })().compute(N, WG);

  // sıfırlama (tüm tamponlar)
  const clearPass = Fn(() => {
    const idx = instanceIndex.toInt();
    velA.element(idx).assign(vec4(0, 0, 0, 0));
    velB.element(idx).assign(vec4(0, 0, 0, 0));
    dyeA.element(idx).assign(vec4(0, 0, 0, 0));
    dyeB.element(idx).assign(vec4(0, 0, 0, 0));
    pr[0].element(idx).assign(0);
    pr[1].element(idx).assign(0);
    curlB.element(idx).assign(0);
    divB.element(idx).assign(0);
  })().compute(N, WG);

  let pendingReset = false;
  let bodyDirty = false;

  function setBodyField(field) {
    const arr = bodyBuf.value.array;
    if (field && field.length >= N * 2) arr.set(field.length === N * 2 ? field : field.subarray(0, N * 2));
    else if (!field || bodyDirty) arr.fill(0);
    else return;
    bodyDirty = !!field;
    bodyBuf.value.needsUpdate = true;
  }

  function writeSplats(splats) {
    const n = Array.isArray(splats) ? Math.min(splats.length, C.maxSplats) : 0;
    const rScale = uAspect.value > 1 ? uAspect.value : 1; // Pavel correctRadius
    const fs = C.splatForce * gridScale;
    for (let i = 0; i < C.maxSplats; i++) {
      const s = i < n ? splats[i] : null;
      if (!s) {
        sp0[i].value.set(0, 0, 0, 0);
        sp1[i].value.set(0, 0, 0, 1);
        continue;
      }
      sp0[i].value.set(fin(s.x), fin(s.y), fin(s.dx) * fs, fin(s.dy) * fs);
      sp1[i].value.set(Math.max(0, fin(s.r)), Math.max(0, fin(s.g)), Math.max(0, fin(s.b)), Math.max(1e-6, fin(s.radius, C.splatRadius) * rScale));
    }
  }

  /** dt: simülasyon adımı (akış); dyeDt: gerçek kare süresi (boya sönümü), verilmezse dt. bodyGain: u.bodyGain.value ile sürülür. */
  function step(renderer, dt, splats, dyeDt) {
    if (pendingReset) {
      renderer.compute(clearPass);
      pendingReset = false;
    }
    const d = fin(dt) > 0 ? Math.min(dt, C.maxDt) : 0;
    uDt.value = d;
    const dd = fin(dyeDt, d);
    uDyeDt.value = dd > 0 ? Math.min(dd, C.maxDt) : d;
    writeSplats(splats);
    uBodyForce.value = bodyDirty ? C.bodyForce * gridScale * Math.max(0, fin(bodyGain.value, 1)) : 0;
    renderer.compute(splatPass);
    renderer.compute(curlPass);
    renderer.compute(vortPass);
    renderer.compute(divPass);
    for (let j = 0; j < jac; j += 2) {
      renderer.compute(jacNodes[0]);
      renderer.compute(jacNodes[1]);
    }
    renderer.compute(gradPass);
    renderer.compute(advectPass);
  }

  return {
    step,
    /** Sonuç tamponları (advect çıktısı): velocity vec4 (xy, hücre/sn), dye vec4 (rgb). */
    velocity: velB,
    dye: dyeB,
    /** Fragment'ta bilinear boya okuma: uvNode (0..1, y yukarı) → vec3 */
    dyeNode: (uvNode) => bil(dyeB, toCells(uvNode)).xyz,
    /** Fragment'ta bilinear hız okuma → vec2 (hücre/sn) */
    velocityNode: (uvNode) => bil(velB, toCells(uvNode)).xy,
    /** field: Float32Array vec2 W×H (inject.force) ya da null (temizler). Her çağrıda yüklenir. */
    setBodyField,
    /** Canlı parametreler: u.curl.value, u.velDiss.value, u.dyeDiss.value, u.bodyColor.value (Vector3), u.bodyDye.value ... */
    u,
    setAspect(a) { if (fin(a) > 0) uAspect.value = a; },
    gridW: W,
    gridH: H,
    jacobi: jac,
    reset() { pendingReset = true; },
    dispose(renderer) {
      for (const n of [splatPass, curlPass, vortPass, divPass, gradPass, advectPass, clearPass, ...jacNodes]) { try { n.dispose?.(); } catch { /* yok say */ } }
      // Düğümler GC'ye bırakılır; GPU tamponlarını (varsa) dahili öznitelik tablosundan düşür.
      const attrs = renderer?._attributes;
      if (attrs?.delete) for (const b of buffers) { try { attrs.delete(b.value); } catch { /* yok say */ } }
    },
  };
}
