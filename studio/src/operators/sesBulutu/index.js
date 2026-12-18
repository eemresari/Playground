// sesBulutu: GPU parçacık bulutu, sesin spektrumunu kendi bedeniyle çizer (kind: 'object', needs: ['audio']).
// ~100 bin parçacık WebGPU compute'ta (TSL) bir halka çevresinde yaşar: halkanın açıya göre yarıçapı log-frekans spektrumdur
// (bas altta, tiz üstte, sol/sağ ayna). Bas halkayı şişirir, orta bant curl-gürültü akışını hızlandırır, tiz kıvılcım saçar;
// vuruşta parçacıklar dışarı fırlar, yaylar onları yeniden halkaya toplar. Ses yoksa bulut yavaşça nefes alır.
// CPU yalnız 64 bantlık analiz yapar (analysis.js, saf); parçacık durumu GPU tamponundadır, kare başı CPU→GPU parçacık kopyası yok.
// Toplamsal karışım, siyah zemine ışık eklemez (parçacık yoksa siyah); opaklık × ctx.opacity; yüz koruma platformdadır.
// ctx.renderer yalnız compute için kullanılır (README "Bağlam"). Sözleşme: operators/README.md.

import * as THREE from 'three/webgpu';
import {
  Fn, If, instancedArray, instanceIndex, uniform, float, vec2, vec3, vec4, uv, length, max, min, mix, clamp, exp, cos, sin,
  floor, fract, abs, int, hash, step, smoothstep, dot, mx_noise_float,
} from 'three/tsl';
import { sesBulutuConfig as C } from './config.js';
import { createAnalysis } from './analysis.js';
import { createGlyphShape, glyphShapeOptions, hasGlyphShapes, glyphShapeConfig } from '../_shared/glyphShape.js';
import thumbnail from './thumb.svg?raw';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/** Tohumlu sözde rastgele (mulberry32): her açılışta aynı bulut. */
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

/** Başlangıç durumu: pos = (x, y, vx, vy), data = (açı, yarıçap kayması, rastgele, ısı). Saf, test edilebilir. */
export function seedParticles(posArr, dataArr, n, radius, S = C.sim) {
  const r = rng(0x5e5b0105);
  for (let i = 0; i < n; i++) {
    const theta = r() * TAU;
    const rnd = r();
    const dust = rnd > 1 - S.dustRatio;
    // Box-Muller gauss (halka kalınlığı); toz geniş ve tek düze
    const g = Math.sqrt(-2 * Math.log(Math.max(r(), 1e-9))) * Math.cos(TAU * r());
    const roff = dust ? (r() * 2 - 1) * S.dustSpread : g * S.ringSpread;
    const rr = radius * (1 + roff);
    posArr[i * 4] = Math.cos(theta) * rr;
    posArr[i * 4 + 1] = Math.sin(theta) * rr;
    posArr[i * 4 + 2] = 0;
    posArr[i * 4 + 3] = 0;
    dataArr[i * 4] = theta;
    dataArr[i * 4 + 1] = roff;
    dataArr[i * 4 + 2] = rnd;
    dataArr[i * 4 + 3] = 0;
  }
}

export default {
  id: 'sesBulutu',
  kind: 'object',
  name: 'Ses Bulutu',
  description: 'Yüz bin parçacık sesin spektrumunu çizer: bas şişirir, vuruş patlatır, tiz ışıldatır.',
  tags: ['ses', 'görselleştirici', 'parçacık', 'gpu'],
  category: 'Visualizer',
  thumbnail,
  order: C.order,
  needs: ['audio'],

  params: {
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'temel', bindable: true },
    boyut: { type: 'number', ...C.ranges.boyut, default: C.defaults.boyut, label: 'Boyut', group: 'temel', bindable: true },
    genlik: { type: 'number', ...C.ranges.genlik, default: C.defaults.genlik, label: 'Spektrum genliği', group: 'temel', bindable: true },
    tepki: { type: 'number', ...C.ranges.tepki, default: C.defaults.tepki, label: 'Ses tepkisi', group: 'temel', bindable: true },
    patlama: { type: 'number', ...C.ranges.patlama, default: C.defaults.patlama, label: 'Vuruş patlaması', group: 'temel', bindable: true },
    renk1: { type: 'color', default: C.defaults.renk1, label: 'Bas rengi', group: 'temel' },
    renk2: { type: 'color', default: C.defaults.renk2, label: 'Tiz rengi', group: 'temel' },
    simetri: { type: 'number', ...C.ranges.simetri, default: C.defaults.simetri, label: 'Simetri', group: 'temel', bindable: true },
    turbulans: { type: 'number', ...C.ranges.turbulans, default: C.defaults.turbulans, label: 'Türbülans', group: 'gelismis', bindable: true },
    donus: { type: 'number', ...C.ranges.donus, default: C.defaults.donus, unit: 'tur/sn', label: 'Dönüş', group: 'gelismis', bindable: true },
    parcacik: { type: 'number', ...C.ranges.parcacik, default: C.defaults.parcacik, label: 'Parçacık', group: 'gelismis', bindable: false },
    noktaBoyu: { type: 'number', ...C.ranges.noktaBoyu, default: C.defaults.noktaBoyu, label: 'Nokta boyu', group: 'gelismis', bindable: true },
    parlaklik: { type: 'number', ...C.ranges.parlaklik, default: C.defaults.parlaklik, label: 'Parlaklık', group: 'gelismis', bindable: true },
    // Glif şekilleri yalnız yerel sembol fontu varsa (npm run fonts:local); yoksa parametre yok
    ...(hasGlyphShapes
      ? {
          sekil: { type: 'enum', options: glyphShapeOptions, default: glyphShapeConfig.dotValue, label: 'Şekil', group: 'temel' },
          sekilBoyu: { type: 'number', ...C.ranges.sekilBoyu, default: C.defaults.sekilBoyu, label: 'Şekil boyu', group: 'gelismis', bindable: true },
        }
      : {}),
    yumusatma: { type: 'number', ...C.ranges.yumusatma, default: C.defaults.yumusatma, label: 'Yumuşatma', group: 'gelismis', bindable: true },
  },

  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'boyut' } },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const N = C.maxParticles;
    const S = C.sim;
    const P = C.sprite;
    const p = { ...C.defaults };

    // GPU durumu: iki vec4 tampon (WebGPU instanced sınırı: 2 öznitelik)
    const posBuf = instancedArray(N, 'vec4');
    const dataBuf = instancedArray(N, 'vec4');
    seedParticles(posBuf.value.array, dataBuf.value.array, N, p.boyut);
    const specBuf = instancedArray(C.bins, 'float');
    const specArr = specBuf.value.array;

    const uDt = uniform(0);
    const uTime = uniform(0);
    const uRing = uniform(p.boyut); // nefesli taban yarıçapı
    const uBase = uniform(p.boyut); // halka kalınlığı ölçeği
    const uAmp = uniform(p.genlik);
    const uMid = uniform(0);
    const uTreble = uniform(0);
    const uKick = uniform(0); // tek kare
    const uPatlama = uniform(p.patlama);
    const uTurb = uniform(p.turbulans);
    const uSpin = uniform(p.donus);
    const uSeed = uniform(0);
    const uSym = uniform(p.simetri); // tam sayı: katlama dikişsiz
    const uSize = uniform(p.noktaBoyu);
    const uBright = uniform(p.parlaklik);
    const uC1 = uniform(new THREE.Color(p.renk1));
    const uC2 = uniform(new THREE.Color(p.renk2));
    const bins1 = C.bins - 1;

    const simulate = Fn(() => {
      const Pe = posBuf.element(instanceIndex);
      const De = dataBuf.element(instanceIndex);
      const pos = Pe.xy.toVar();
      const vel = Pe.zw.toVar();
      const theta = De.x.toVar();
      const roff = De.y;
      const rnd = De.z;
      const heat = De.w.toVar();
      const dust = step(1 - S.dustRatio, rnd);

      // Açı: yavaş dönüş + orta bantla parçacığa göre değişen girdap; [0, 2π) sarılır
      theta.addAssign(uDt.mul(uSpin.mul(TAU).add(uMid.mul(rnd.sub(0.5)).mul(1.5))));
      theta.assign(theta.sub(floor(theta.div(TAU)).mul(TAU)));

      // Spektrum: alttan açı → bant (bas altta, tiz üstte, ayna), iki bant arası doğrusal
      const u = fract(theta.add(Math.PI / 2).div(TAU).mul(uSym));
      const t = float(1).sub(abs(u.mul(2).sub(1)));
      const f = t.mul(bins1);
      const i0 = floor(f);
      const i1 = min(i0.add(1), bins1);
      const spec = mix(specBuf.element(int(i0)), specBuf.element(int(i1)), f.sub(i0));

      // Hedef: halka + spektrum çıkıntısı + parçacığın kalınlık kayması
      const ringR = uRing.add(uAmp.mul(spec)).add(roff.mul(uBase));
      const dir = vec2(cos(theta), sin(theta));
      const k = mix(float(S.stiffness), float(S.dustStiffness), dust);
      const acc = dir.mul(ringR).sub(pos).mul(k).toVar();

      // Curl-gürültü akışı (ıraksamasız): orta bant hızlandırır
      const q = vec3(pos.mul(S.noiseFreq), uTime.mul(S.noiseTime));
      const n0 = mx_noise_float(q);
      const nx = mx_noise_float(q.add(vec3(S.noiseEps, 0, 0)));
      const ny = mx_noise_float(q.add(vec3(0, S.noiseEps, 0)));
      const curl = vec2(ny.sub(n0), n0.sub(nx)).div(S.noiseEps);
      acc.addAssign(curl.mul(uTurb).mul(uMid.mul(S.midTurbulence).add(0.4)).mul(mix(float(S.ringTurbulence), float(1), dust)));

      // Vuruş: tek kare dışa itki + ısı
      const rlen = max(length(pos), 1e-4);
      const outward = pos.div(rlen);
      const wall = uBase.add(uAmp).mul(S.wallRatio);
      acc.subAssign(outward.mul(max(rlen.sub(wall), 0).mul(S.wallStiffness)));
      const tangent = vec2(outward.y.negate(), outward.x);
      const push = uKick.mul(uPatlama).mul(S.kickSpeed).mul(rnd.mul(0.8).add(0.4));
      vel.addAssign(outward.add(tangent.mul(rnd.sub(0.5).mul(2 * S.kickTwist))).mul(push));

      vel.assign(vel.mul(exp(uDt.mul(-S.damping))).add(acc.mul(uDt)));
      pos.addAssign(vel.mul(uDt));
      const r2 = max(length(pos), 1e-4);
      const lim = wall.mul(S.wallHard);
      If(r2.greaterThan(lim), () => {
        const n = pos.div(r2);
        pos.assign(n.mul(lim));
        vel.subAssign(n.mul(max(dot(vel, n), 0).mul(2))); // sek: duvarda birikip çizgi oluşturmasın
      });

      // Isı: sönümlü; vuruş, spektrum ve tiz kıvılcımı besler
      heat.assign(heat.mul(exp(uDt.mul(-S.heatDecay))).add(uKick.mul(P.kickHeat).mul(rnd.mul(0.5).add(0.5))));
      heat.assign(max(heat, spec.mul(P.specHeat)));
      const spark = hash(instanceIndex.toFloat().add(uSeed));
      If(spark.greaterThan(S.sparkle), () => {
        heat.addAssign(uTreble.mul(1.6));
      });
      heat.assign(clamp(heat, 0, 2));

      Pe.assign(vec4(pos, vel));
      De.assign(vec4(theta, roff, rnd, heat));
    })().compute(N, [C.workgroupSize]);

    // Çizim: tek Sprite, N örnek; konum ve ısı GPU tamponundan (öznitelik)
    const pA = posBuf.toAttribute();
    const dA = dataBuf.toAttribute();
    const heatA = dA.w;
    const dustA = step(1 - S.dustRatio, dA.z);
    const speed = length(pA.zw);
    // Duvar ile sert sınır arasında sön: sınıra değen toz görünmez (kenar çizgisi yok)
    const wallR = uBase.add(uAmp).mul(S.wallRatio);
    const edgeFade = float(1).sub(smoothstep(wallR, wallR.mul(S.wallHard), length(pA.xy)));

    const material = new THREE.SpriteNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    material.positionNode = vec3(pA.x, pA.y, 0);
    const glyph = createGlyphShape(ctx);
    const uShapeScale = uniform(C.defaults.sekilBoyu);
    material.scaleNode = uSize.mul(heatA.mul(P.heatSize).add(1)).mul(mix(float(1), uShapeScale, glyph.on));
    // Renk: açıya göre bas (alt) → tiz (üst) geçişi; hız biraz karşı renge iter, ısı beyaza yaklaştırır
    const tA = float(1).sub(abs(fract(dA.x.add(Math.PI / 2).div(TAU).mul(uSym)).mul(2).sub(1)));
    const hue = clamp(smoothstep(P.hueLo, P.hueHi, tA).add(speed.mul(P.speedHot).mul(float(0.5).sub(tA))), 0, 1);
    const col = mix(mix(uC1, uC2, hue), vec3(1, 1, 1), clamp(heatA.sub(P.whiteFrom).mul(P.heatWhite), 0, 1));
    material.colorNode = col;
    const disc = float(1).sub(smoothstep(0, P.softness, length(uv().sub(0.5))));
    const alpha = mix(disc.mul(disc).mul(P.baseAlpha), glyph.alpha(dA.z).mul(P.glyphAlpha), glyph.on).mul(uBright).mul(heatA.mul(P.energyGain).add(0.45)).mul(mix(float(1), float(0.55), dustA)).mul(edgeFade);
    material.opacityNode = ctx.opacity ? ctx.opacity.mul(alpha) : alpha;

    const sprite = new THREE.Sprite(material);
    sprite.count = p.parcacik;
    sprite.frustumCulled = false; // konumlar GPU'da; sınır küresi anlamsız

    const analysis = createAnalysis(C.bins);
    let time = 0;
    let kicks = 0;
    let live = false;
    let gpu = true;

    const inputs = () => {
      const a = ctx.inputs?.audio;
      return {
        raw: a && typeof a.raw === 'function' ? a.raw() : null,
        frame: a && typeof a.frame === 'function' ? a.frame() : null,
      };
    };

    const inst = {
      objects: [sprite],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const key of Object.keys(C.defaults)) if (has(key) && params[key] !== undefined) p[key] = params[key];
        if (has('x') || has('y')) sprite.position.set(p.x, p.y, 0);
        if (has('rotation')) sprite.rotation.z = p.rotation * DEG;
        if (has('boyut')) uBase.value = p.boyut;
        if (has('genlik')) uAmp.value = p.genlik;
        if (has('patlama')) uPatlama.value = p.patlama;
        if (has('turbulans')) uTurb.value = p.turbulans;
        if (has('donus')) uSpin.value = p.donus;
        if (has('noktaBoyu')) uSize.value = p.noktaBoyu;
        if (has('sekil')) glyph.set(p.sekil);
        if (has('sekilBoyu')) uShapeScale.value = Math.max(Number.isFinite(p.sekilBoyu) ? p.sekilBoyu : C.defaults.sekilBoyu, 0);
        if (has('parlaklik')) uBright.value = p.parlaklik;
        if (has('simetri')) uSym.value = Math.max(1, Math.round(Number.isFinite(p.simetri) ? p.simetri : C.defaults.simetri));
        if (has('renk1')) uC1.value.set(p.renk1);
        if (has('renk2')) uC2.value.set(p.renk2);
        if (has('parcacik')) sprite.count = Math.max(1, Math.min(N, Math.round(Number.isFinite(p.parcacik) ? p.parcacik : C.defaults.parcacik)));
      },

      update(frame) {
        const dt = Math.min(Math.max(Number.isFinite(frame?.dt) ? frame.dt : 0, 0), C.maxDt);
        time += dt;
        const { raw, frame: f } = inputs();
        const a = analysis.update(raw, f, dt, p);
        live = a.live;
        specArr.set(a.bands);
        specBuf.value.needsUpdate = true;

        const idle = live ? 0 : S.idleBreath * Math.sin(time * S.idleRate * TAU);
        uRing.value = p.boyut * (1 + a.bass * S.breath + idle);
        uMid.value = a.mid;
        uTreble.value = a.treble;
        uKick.value = a.kick;
        if (a.kick > 0) kicks++;
        uDt.value = dt;
        uTime.value = time;
        uSeed.value = Math.floor(Math.random() * 1e6);

        if (gpu && typeof ctx.renderer?.compute === 'function') {
          try {
            ctx.renderer.compute(simulate);
          } catch (err) {
            gpu = false; // bir kez uyar, kareyi düşürme
            console.warn('[sesBulutu] compute başarısız, benzetim durdu:', err);
          }
        }
      },

      stats: () => [
        { label: 'Ses', value: live ? 'çalışıyor' : 'kapalı (nefes)' },
        { label: 'Parçacık', value: String(sprite.count) },
        { label: 'Vuruş', value: String(kicks) },
      ],

      bounds() {
        const r = Math.max(Number.isFinite(p.boyut) ? p.boyut : 0, 1e-6) + Math.max(Number.isFinite(p.genlik) ? p.genlik : 0, 0);
        return { w: 2 * r, h: 2 * r };
      },

      dispose() {
        material.dispose(); // Sprite geometrisi three'de paylaşımlı: dispose edilmez
        glyph.dispose();
        simulate.dispose?.();
      },
    };
    inst.setParams(p);
    return inst;
  },
};
