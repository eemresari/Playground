// suru: 2B boids sürüsü, GPU compute (kind: 'object', needs: ['body', 'hand']).
// Boids tarifi: three.js r181 examples/webgpu_compute_birds (MIT); kod kopyalanmadı.
// İki compute çekirdeği: (1) hız: O(N²) komşu döngüsü, zoneRadius = ayırma + hizalama + bağlılık, percent = d²/zone² eşikleriyle
// ayırma / hizalama / bağlılık; (2) konum: hız × dt, [-1, 1] dikdörtgende sarma. Beden maskesi `inject.js` ile 64×36 ızgaraya taşınır,
// CPU'da eşiklenip bulanıklaştırılır, −∇occ alanı küçük bir storage dizisine yüklenir; boid hücresinden alanın yönünde itilir.
// Eller (≤2) uniform olarak konum + yarıçap ile iter. Kamera yok/bayat → alan sıfır, serbest akış.
// Boid yalnız sarar, yeniden doğmaz; yüz koruması için alfa yüz elipsiyle kısılır (ctx.face), asıl koruma platformdadır.
// Toplamsal karışım, siyah zemine ışık eklemez; opaklık × ctx.opacity. Sözleşme: operators/README.md.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, instancedArray, instanceIndex, uniform, float, vec2, vec3, vec4, uv, length, max, min, clamp, floor, abs, int,
  dot, normalize, cos, atan, round, smoothstep, mix, hash, vertexStage,
} from 'three/tsl';
import { suruConfig as C } from './config.js';
import { createInjector } from './inject.js';
import { createGlyphShape, glyphShapeOptions, hasGlyphShapes, glyphShapeConfig } from '../_shared/glyphShape.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;

const TAU = Math.PI * 2;

/** Tohumlu sözde rastgele (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Başlangıç durumu: pos (x, y) [-1, 1]², vel (vx, vy) rastgele yönde orta hızda. Saf, test edilebilir. */
export function seedBoids(posArr, velArr, n, speed, seed = C.seed) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const s = speed * (0.5 + 0.5 * r());
    posArr[i * 4] = r() * 2 - 1;
    posArr[i * 4 + 1] = r() * 2 - 1;
    velArr[i * 4] = Math.cos(a) * s;
    velArr[i * 4 + 1] = Math.sin(a) * s;
  }
}

/** Kutu bulanıklığı (ayrık, kenarda sıkıştırılmış). `a` yerinde değişir, `tmp` aynı boyutta çalışma dizisi. Saf. */
export function boxBlur(a, tmp, w, h, radius, passes) {
  const r = Math.max(0, radius | 0);
  if (!r || !passes) return a;
  const k = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let d = -r; d <= r; d++) s += a[y * w + Math.min(w - 1, Math.max(0, x + d))];
        tmp[y * w + x] = s * k;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let d = -r; d <= r; d++) s += tmp[Math.min(h - 1, Math.max(0, y + d)) * w + x];
        a[y * w + x] = s * k;
      }
    }
  }
  return a;
}

/**
 * occ → kaçınma alanı: eşikle ikilenir, bulanıklaştırılır, −∇ alınır (eş yönlü birimde, x en/boy ile).
 * field: vec4 dizisi (fx, fy, 0, 0); iş yoksa false döner (alan zaten sıfırsa yazmaz).
 * Saf, test edilebilir.
 */
export function buildField(occ, work, tmp, field, w, h, aspect, G = C.grid, gain = C.sim.fieldGain) {
  let any = false;
  for (let i = 0; i < occ.length; i++) {
    const b = occ[i] > G.occThreshold ? 1 : 0;
    work[i] = b;
    if (b) any = true;
  }
  if (!any) {
    let dirty = false;
    for (let i = 0; i < field.length; i += 4) {
      if (field[i] !== 0 || field[i + 1] !== 0) dirty = true;
      field[i] = 0;
      field[i + 1] = 0;
    }
    return dirty;
  }
  boxBlur(work, tmp, w, h, G.blurRadius, G.blurPasses);
  const kx = w / (2 * Math.max(aspect, 1e-3)); // hücre/birim (x)
  const ky = h / 2;
  for (let y = 0; y < h; y++) {
    const yd = Math.max(0, y - 1);
    const yu = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const xl = Math.max(0, x - 1);
      const xr = Math.min(w - 1, x + 1);
      const gx = ((work[y * w + xr] - work[y * w + xl]) / Math.max(1, xr - xl)) * kx;
      const gy = ((work[yu * w + x] - work[yd * w + x]) / Math.max(1, yu - yd)) * ky;
      const o = (y * w + x) * 4;
      field[o] = -gx * gain;
      field[o + 1] = -gy * gain;
    }
  }
  return true;
}

export default {
  id: 'suru',
  kind: 'object',
  name: 'Sürü',
  description: 'Bin boid GPU\'da sürü olur; bedeninden ve ellerinden kaçar, kamera yoksa serbest akar. Döndürme yalnız çizimi çevirir; etkileşim ekran eksenindedir.',
  tags: ['simülasyon', 'boids', 'gpu', 'parçacık'],
  category: 'Simülasyon',
  thumbnail,
  order: C.order,
  needs: ['body', 'hand'],

  params: {
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'temel', bindable: true },
    boyut: { type: 'number', ...C.ranges.boyut, default: C.defaults.boyut, label: 'Boyut', group: 'temel', bindable: true },
    renk: { type: 'color', default: C.defaults.renk, label: 'Renk', group: 'temel' },
    sayi: { type: 'number', ...C.ranges.sayi, default: C.defaults.sayi, label: 'Boid sayısı', group: 'temel', bindable: false },
    hiz: { type: 'number', ...C.ranges.hiz, default: C.defaults.hiz, label: 'Hız', group: 'temel', bindable: true },
    kacinma: { type: 'number', ...C.ranges.kacinma, default: C.defaults.kacinma, label: 'Beden kaçınması', group: 'temel', bindable: true },
    ayirma: { type: 'number', ...C.ranges.ayirma, default: C.defaults.ayirma, label: 'Ayırma', group: 'gelismis', bindable: true },
    hizalama: { type: 'number', ...C.ranges.hizalama, default: C.defaults.hizalama, label: 'Hizalama', group: 'gelismis', bindable: true },
    baglilik: { type: 'number', ...C.ranges.baglilik, default: C.defaults.baglilik, label: 'Bağlılık', group: 'gelismis', bindable: true },
    elYaricapi: { type: 'number', ...C.ranges.elYaricapi, default: C.defaults.elYaricapi, label: 'El yarıçapı', group: 'gelismis', bindable: true },
    noktaBoyu: { type: 'number', ...C.ranges.noktaBoyu, default: C.defaults.noktaBoyu, label: 'Boid boyu', group: 'gelismis', bindable: true },
    parlaklik: { type: 'number', ...C.ranges.parlaklik, default: C.defaults.parlaklik, label: 'Parlaklık', group: 'gelismis', bindable: true },
    // Glif şekilleri yalnız yerel sembol fontu varsa (npm run fonts:local); yoksa parametre yok
    ...(hasGlyphShapes
      ? {
          sekil: { type: 'enum', options: glyphShapeOptions, default: glyphShapeConfig.dotValue, label: 'Şekil', group: 'temel' },
          sekilBoyu: { type: 'number', ...C.ranges.sekilBoyu, default: C.defaults.sekilBoyu, label: 'Şekil boyu', group: 'gelismis', bindable: true },
        }
      : {}),
  },

  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'boyut' } },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const N = C.maxCount;
    const S = C.sim;
    const P = C.sprite;
    const G = C.grid;
    const p = { ...C.defaults };
    const cells = G.w * G.h;

    // GPU durumu: iki vec4 tampon (konum xy; hız xy) + küçük alan dizisi. Instanced çizimde 2 öznitelik (sınır 8)
    const posBuf = instancedArray(N, 'vec4');
    const velBuf = instancedArray(N, 'vec4');
    seedBoids(posBuf.value.array, velBuf.value.array, N, C.defaults.hiz);
    const fieldBuf = instancedArray(cells, 'vec4');
    const fieldArr = fieldBuf.value.array;

    const uDt = uniform(0);
    const uCount = uniform(p.sayi, 'int');
    const uCountF = uniform(p.sayi);
    const uA = uniform(1); // dikdörtgen en/boy (eş yönlü ölçek)
    const uCx = uniform(p.x);
    const uCy = uniform(p.y);
    const uRot = uniform(0); // çizim döndürmesi (rad, merkez (x, y) etrafında)
    const uRotCS = uniform(new THREE.Vector2(1, 0)); // cos, sin
    const uHalfH = uniform(p.boyut);
    const uHalfW = uniform(p.boyut);
    const uMaxSp = uniform(p.hiz);
    const uMinSp = uniform(p.hiz * S.minSpeedRatio);
    const uZoneSq = uniform(1);
    const uSepT = uniform(0.3);
    const uAliT = uniform(0.6);
    const uAvoid = uniform(p.kacinma);
    const uHandR = uniform(p.elYaricapi);
    const uHand0 = uniform(new THREE.Vector4(0, 0, 0, 0)); // (nx, ny, 0, etkin)
    const uHand1 = uniform(new THREE.Vector4(0, 0, 0, 0));
    const uSize = uniform(p.noktaBoyu);
    const uBright = uniform(p.parlaklik);
    const uColor = uniform(new THREE.Color(p.renk));

    // Çekirdek 1: hız. Komşu döngüsü (O(N²)), alan ve el itkisi, hız sınırı
    const velocityKernel = Fn(() => {
      If(instanceIndex.toFloat().lessThan(uCountF), () => {
        const pos = posBuf.element(instanceIndex).xy.toVar();
        const vel = velBuf.element(instanceIndex).xy.toVar();
        const acc = vec2(0, 0).toVar();
        const self = int(instanceIndex);

        Loop(uCount, ({ i }) => {
          If(i.notEqual(self), () => {
            const d = posBuf.element(i).xy.sub(pos).toVar();
            d.assign(d.sub(round(d.div(2)).mul(2))); // torus: en yakın görüntü
            const dIso = vec2(d.x.mul(uA), d.y).toVar();
            const dist2 = dot(dIso, dIso);
            If(dist2.lessThan(uZoneSq).and(dist2.greaterThan(1e-8)), () => {
              const percent = dist2.div(uZoneSq);
              const dir = normalize(dIso);
              If(percent.lessThan(uSepT), () => {
                const f = clamp(uSepT.div(percent).sub(1), 0, S.maxSeparation);
                acc.subAssign(dir.mul(f.mul(S.separationGain)));
              })
                .ElseIf(percent.lessThan(uAliT), () => {
                  const adjusted = percent.sub(uSepT).div(uAliT.sub(uSepT));
                  const c = float(0.5).sub(cos(adjusted.mul(TAU)).mul(0.5));
                  const ov = velBuf.element(i).xy;
                  acc.addAssign(normalize(ov).mul(c.mul(S.alignmentGain)));
                })
                .Else(() => {
                  const adjusted = percent.sub(uAliT).div(float(1).sub(uAliT));
                  const c = float(0.5).sub(cos(adjusted.mul(TAU)).mul(0.5));
                  acc.addAssign(dir.mul(c.mul(S.cohesionGain)));
                });
            });
          });
        });
        vel.addAssign(acc.mul(uDt));

        // Beden kaçınması: hücredeki −∇occ yönünde it
        const ix = clamp(floor(pos.x.mul(0.5).add(0.5).mul(G.w)), 0, G.w - 1);
        const iy = clamp(floor(pos.y.mul(0.5).add(0.5).mul(G.h)), 0, G.h - 1);
        const fld = fieldBuf.element(int(iy.mul(G.w).add(ix))).xy;
        vel.addAssign(fld.mul(uAvoid).mul(uDt));
        const inField = clamp(length(fld).mul(S.fieldSense), 0, 1);
        vel.mulAssign(float(1).sub(inField.mul(S.avoidDamp).mul(uDt)));

        // Eller: yarıçap içinde dışa it
        const hands = [uHand0, uHand1];
        for (const h of hands) {
          const dh = vec2(pos.x.sub(h.x).mul(uA), pos.y.sub(h.y));
          const dl = max(length(dh), 1e-4);
          const k = clamp(float(1).sub(dl.div(uHandR)), 0, 1).pow(S.handPower).mul(h.w);
          vel.addAssign(dh.div(dl).mul(k).mul(S.handGain).mul(uDt));
        }

        // Hız sınırı (alt ve üst)
        const sp = max(length(vel), 1e-5);
        vel.assign(vel.div(sp).mul(clamp(sp, uMinSp, uMaxSp)));
        velBuf.element(instanceIndex).assign(vec4(vel, 0, 0));
      });
    })().compute(N, [C.workgroupSize]);

    // Çekirdek 2: konum. x, en/boy ile ölçeklenir; [-1, 1] sarılır
    const positionKernel = Fn(() => {
      If(instanceIndex.toFloat().lessThan(uCountF), () => {
        const pos = posBuf.element(instanceIndex).xy.toVar();
        const vel = velBuf.element(instanceIndex).xy;
        pos.addAssign(vec2(vel.x.div(uA), vel.y).mul(uDt));
        pos.assign(pos.sub(floor(pos.add(1).mul(0.5)).mul(2)));
        posBuf.element(instanceIndex).assign(vec4(pos, 0, 0));
      });
    })().compute(N, [C.workgroupSize]);

    // Çizim: tek Sprite, N örnek; konum ve hız GPU tamponundan
    const pA = posBuf.toAttribute();
    const vA = velBuf.toAttribute();
    const offXY = vec2(pA.x.mul(uHalfW), pA.y.mul(uHalfH));
    const worldXY = vec2(
      uCx.add(offXY.x.mul(uRotCS.x)).sub(offXY.y.mul(uRotCS.y)),
      uCy.add(offXY.x.mul(uRotCS.y)).add(offXY.y.mul(uRotCS.x)),
    );
    const material = new THREE.SpriteNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    material.positionNode = vec3(worldXY, 0);
    const glyph = createGlyphShape(ctx);
    const uShapeScale = uniform(C.defaults.sekilBoyu);
    material.scaleNode = uSize.mul(mix(float(1), uShapeScale, glyph.on));
    material.rotationNode = mix(atan(vA.y, vA.x), float(0), glyph.on).add(uRot); // yerel +x = baş yönü; glif dik durur
    material.colorNode = vec3(uColor);
    // Üçgen: ucu +x, tabanı -x; kenar yumuşak
    const q = uv().sub(0.5);
    const halfW = float(P.tipLength).sub(q.x).mul(P.baseWidth / P.tipLength);
    const tri = float(1).sub(smoothstep(0, P.edgeSoft, abs(q.y).sub(halfW))).mul(smoothstep(-P.tipLength - P.edgeSoft, -P.tipLength, q.x));
    // Dikdörtgen kenarında sön: sarma dikişsiz, ışık dışarı taşmaz
    // Sönme sprite'ın en uzak ışığı kadar içeriden biter (extent × boyut, normalize): hiçbir piksel dikdörtgen dışına düşmez
    const edge = (c, half) => {
      const reach = uSize.mul(P.extent).div(half);
      return float(1).sub(smoothstep(float(1).sub(reach).sub(P.edgeFade), float(1).sub(reach), abs(c)));
    };
    const rnd = vertexStage(hash(instanceIndex)); // boid başı glif seçimi
    let alpha = mix(tri.mul(P.baseAlpha), glyph.alpha(rnd).mul(P.glyphAlpha), glyph.on).mul(uBright).mul(edge(pA.x, uHalfW)).mul(edge(pA.y, uHalfH));
    if (ctx.face) {
      const fd = length(worldXY.sub(ctx.face.world.xy).div(ctx.face.world.zw));
      alpha = alpha.mul(float(1).sub(ctx.face.dim.mul(float(1).sub(smoothstep(1, float(1).add(ctx.face.soft), fd)))));
    }
    material.opacityNode = ctx.opacity ? ctx.opacity.mul(alpha) : alpha;

    const sprite = new THREE.Sprite(material);
    sprite.count = p.sayi;
    sprite.frustumCulled = false; // konumlar GPU'da

    const injector = createInjector({ gridW: G.w, gridH: G.h, maxHands: G.maxHands, oversample: G.oversample });
    const work = new Float32Array(cells);
    const tmp = new Float32Array(cells);
    const handUniforms = [uHand0, uHand1];
    let aspect = 1;
    let injectAcc = 1 / G.injectHz; // ilk karede enjekte et
    let injectDt = 0;
    let avoiding = false;
    let gpu = true;
    let disposed = false;

    const rect = () => ({ x: p.x - p.boyut * aspect, y: p.y - p.boyut, w: 2 * p.boyut * aspect, h: 2 * p.boyut });

    function inject(dt) {
      const handFrame = ctx.inputs?.hand && typeof ctx.inputs.hand.frame === 'function' ? ctx.inputs.hand.frame() : null;
      injector.update(ctx.body || null, handFrame, dt, rect());
      const dirty = buildField(injector.occ, work, tmp, fieldArr, G.w, G.h, aspect, G, S.fieldGain);
      if (dirty) fieldBuf.value.needsUpdate = true;
      avoiding = dirty ? injector.occ.some((v) => v > G.occThreshold) : false;
      for (let h = 0; h < handUniforms.length; h++) {
        const hd = injector.hands[h];
        if (hd) handUniforms[h].value.set((hd.gx / G.w) * 2 - 1, (hd.gy / G.h) * 2 - 1, 0, 1);
        else handUniforms[h].value.set(0, 0, 0, 0);
      }
    }

    const inst = {
      objects: [sprite],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const key of Object.keys(C.defaults)) if (has(key) && params[key] !== undefined) p[key] = params[key];
        if (has('x')) uCx.value = p.x;
        if (has('y')) uCy.value = p.y;
        if (has('rotation')) {
          const rad = (Number.isFinite(p.rotation) ? p.rotation : 0) * DEG;
          uRot.value = rad;
          uRotCS.value.set(Math.cos(rad), Math.sin(rad));
        }
        if (has('boyut')) {
          uHalfH.value = p.boyut;
          uHalfW.value = p.boyut * aspect;
        }
        if (has('renk')) uColor.value.set(p.renk);
        if (has('sayi')) {
          const n = Math.max(1, Math.min(N, Math.round(Number.isFinite(p.sayi) ? p.sayi : C.defaults.sayi)));
          uCount.value = n;
          uCountF.value = n;
          sprite.count = n;
        }
        if (has('hiz')) {
          uMaxSp.value = p.hiz;
          uMinSp.value = p.hiz * S.minSpeedRatio;
        }
        if (has('ayirma') || has('hizalama') || has('baglilik')) {
          const zone = Math.max(p.ayirma + p.hizalama + p.baglilik, 1e-6);
          uZoneSq.value = zone * zone;
          uSepT.value = p.ayirma / zone;
          uAliT.value = (p.ayirma + p.hizalama) / zone;
        }
        if (has('kacinma')) uAvoid.value = p.kacinma;
        if (has('elYaricapi')) uHandR.value = p.elYaricapi;
        if (has('noktaBoyu')) uSize.value = p.noktaBoyu;
        if (has('sekil')) glyph.set(p.sekil);
        if (has('sekilBoyu')) uShapeScale.value = Math.max(Number.isFinite(p.sekilBoyu) ? p.sekilBoyu : C.defaults.sekilBoyu, 0);
        if (has('parlaklik')) uBright.value = p.parlaklik;
      },

      update(frame) {
        if (disposed) return;
        const dt = Math.min(Math.max(Number.isFinite(frame?.dt) ? frame.dt : 0, 0), C.maxDt);
        const a = Number.isFinite(frame?.outAspect) && frame.outAspect > 0 ? frame.outAspect : ctx.space?.outAspect?.() || 1;
        if (a !== aspect) {
          aspect = a;
          uA.value = a;
          uHalfW.value = p.boyut * a;
        }
        injectAcc += dt;
        injectDt += dt;
        if (injectAcc >= 1 / G.injectHz) {
          inject(injectDt);
          injectAcc = 0;
          injectDt = 0;
        }
        uDt.value = dt;
        if (gpu && typeof ctx.renderer?.compute === 'function') {
          try {
            ctx.renderer.compute(velocityKernel);
            ctx.renderer.compute(positionKernel);
          } catch (err) {
            gpu = false; // bir kez uyar, kareyi düşürme
            console.warn('[suru] compute başarısız, benzetim durdu:', err);
          }
        }
      },

      stats: () => [
        { label: 'Boid', value: String(sprite.count) },
        { label: 'Kaçınma', value: avoiding ? 'beden var' : 'serbest akış' },
        { label: 'El', value: String(injector.hands.length) },
      ],

      bounds() {
        const h = Math.max(Number.isFinite(p.boyut) ? p.boyut : 0, 1e-6);
        return { w: 2 * h * aspect, h: 2 * h };
      },

      dispose() {
        disposed = true;
        material.dispose(); // Sprite geometrisi three'de paylaşımlı: dispose edilmez
        glyph.dispose();
        velocityKernel.dispose?.();
        positionKernel.dispose?.();
        // Storage tamponları (BufferAttribute) three 0.181'de dispose taşımaz: referanslar bırakılır, GPU kaynağını renderer toplar
        injector.update(null, null, 0, null);
      },
    };
    inst.setParams(p);
    return inst;
  },
};
