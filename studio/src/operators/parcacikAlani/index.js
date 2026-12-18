// parcacikAlani: curl-gürültü akım alanında GPU parçacıkları (kind: 'object', needs: ['body', 'hand']).
// Yüz bin parçacık operatör dikdörtgeninde WebGPU compute'ta (TSL) 2B ıraksamasız bir akımla süzülür. Ömrü biten ya da dikdörtgenden çıkan
// parçacık yüz elipsi ve beden dışında yeniden doğar (ctx.face; yüz korumayı kapatmaz, yalnız spawn'ı uzak tutar). Kamera varsa beden
// maskesi küçük bir ızgaraya taşınır (inject.js, sivi ile bayt-eş), parçacıklar −∇doluluk yönünde itilir (beden çevresinden akar), beden
// içinde hızla ölür; `bedenKaynak` açıkken beden dış kenar bandından doğar. El uçları (≤2) parçacıkları hız yönünde sürükler.
// Kamera yok/bayat → serbest akış. CPU yalnız ızgara örnekler (inputHz); parçacık durumu GPU tamponundadır.
// Toplamsal karışım (parçacık yoksa siyah, zemine ışık yok); doğuşta 0'dan yükselir, ölümde 0'a iner; opaklık × ctx.opacity.
// Kaynak: curl noise Bridson 2007 fikri; parçacık kalıbı three.js r181 webgpu_compute_particles (MIT) tarifi, kod kopyalanmadı.
// Sözleşme: operators/README.md.

import * as THREE from 'three/webgpu';
import {
  Fn, If, instancedArray, instanceIndex, uniform, float, vec2, vec3, vec4, uint, uv, positionWorld, length, max, min, mix, clamp, exp,
  floor, abs, int, hash, step, smoothstep, mx_noise_float,
} from 'three/tsl';
import { parcacikAlaniConfig as C } from './config.js';
import { createInjector } from './inject.js';
import thumbnail from './thumb.svg?raw';
import { createGlyphShape, glyphShapeOptions, hasGlyphShapes, glyphShapeConfig } from '../_shared/glyphShape.js';

const DEG = Math.PI / 180;

/** tohumlu sözde rastgele (mulberry32): her açılışta aynı başlangıç */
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

/** Başlangıç durumu. pos = (x, y, vx, vy) dikdörtgen merkezine göre; data = (yaş, ömür çarpanı, rastgele, boş). Saf, test edilebilir. */
export function seedParticles(posArr, dataArr, n, rectW, rectH, life, S = C.sim) {
  const r = rng(0x0a1e1d05);
  for (let i = 0; i < n; i++) {
    posArr[i * 4] = (r() - 0.5) * rectW;
    posArr[i * 4 + 1] = (r() - 0.5) * rectH;
    posArr[i * 4 + 2] = 0;
    posArr[i * 4 + 3] = 0;
    const lf = S.lifeMin + (S.lifeMax - S.lifeMin) * r();
    dataArr[i * 4] = r() * life * lf; // yaş dağılımı: doğumlar eşzamanlı olmasın
    dataArr[i * 4 + 1] = lf;
    dataArr[i * 4 + 2] = r();
    dataArr[i * 4 + 3] = 0;
  }
}

/** Doluluk ızgarasını 3x3 kutu ile bulanıklaştırır (src → dst, ara tampon tmp). Saf. */
export function blurGrid(src, dst, tmp, w, h, passes) {
  dst.set(src);
  for (let p = 0; p < passes; p++) {
    tmp.set(dst);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        let c = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            s += tmp[yy * w + xx];
            c++;
          }
        }
        dst[y * w + x] = s / c;
      }
    }
  }
  return dst;
}

export default {
  id: 'parcacikAlani',
  kind: 'object',
  name: 'Parçacık Alanı',
  description: 'Yüz binlerce parçacık curl-gürültü akımında süzülür; bedenin çevresinden akar, eller sürükler. Döndürme yalnız çizimi çevirir; etkileşim ekran eksenindedir.',
  tags: ['parçacık', 'akış', 'curl', 'gpu', 'beden', 'el'],
  category: 'Simülasyon',
  thumbnail,
  order: C.order,
  needs: ['body', 'hand'],

  params: {
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'temel', bindable: true },
    boyut: { type: 'number', ...C.ranges.boyut, default: C.defaults.boyut, label: 'Boyut', group: 'temel', bindable: true },
    hiz: { type: 'number', ...C.ranges.hiz, default: C.defaults.hiz, label: 'Akış hızı', group: 'temel', bindable: true },
    olcek: { type: 'number', ...C.ranges.olcek, default: C.defaults.olcek, label: 'Gürültü ölçeği', group: 'temel', bindable: true },
    evrim: { type: 'number', ...C.ranges.evrim, default: C.defaults.evrim, label: 'Zaman evrimi', group: 'temel', bindable: true },
    beden: { type: 'number', ...C.ranges.beden, default: C.defaults.beden, label: 'Beden itmesi', group: 'temel', bindable: true },
    el: { type: 'number', ...C.ranges.el, default: C.defaults.el, label: 'El sürüklemesi', group: 'temel', bindable: true },
    bedenKaynak: { type: 'bool', default: C.defaults.bedenKaynak, label: 'Bedenden doğsun', group: 'temel' },
    renk1: { type: 'color', default: C.defaults.renk1, label: 'Renk', group: 'temel' },
    renk2: { type: 'color', default: C.defaults.renk2, label: 'İkinci renk', group: 'temel' },
    omur: { type: 'number', ...C.ranges.omur, default: C.defaults.omur, unit: 'sn', label: 'Ömür', group: 'gelismis', bindable: true },
    sayi: { type: 'number', ...C.ranges.sayi, default: C.defaults.sayi, label: 'Parçacık', group: 'gelismis', bindable: false },
    nokta: { type: 'number', ...C.ranges.nokta, default: C.defaults.nokta, label: 'Nokta boyu', group: 'gelismis', bindable: true },
    parlaklik: { type: 'number', ...C.ranges.parlaklik, default: C.defaults.parlaklik, label: 'Parlaklık', group: 'gelismis', bindable: true },
    // Glif şekilleri yalnız yerel sembol fontu varsa (npm run fonts:local); yoksa parametre yok, nokta çizilir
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
    const N = C.maxParticles;
    const S = C.sim;
    const P = C.sprite;
    const G = C.grid;
    const cells = G.w * G.h;
    const p = { ...C.defaults };
    const aspectNow = () => {
      const a = ctx.space?.outAspect?.();
      return Number.isFinite(a) && a > 0 ? a : 16 / 9;
    };
    const rectNow = () => {
      const h = Math.max(Number.isFinite(p.boyut) ? p.boyut : C.defaults.boyut, 1e-3);
      return { x: p.x - (h * aspectNow()) / 2, y: p.y - h / 2, w: h * aspectNow(), h };
    };

    // GPU durumu: iki vec4 (WebGPU instanced sınırı: 2 öznitelik) + beden doluluğu + kenar hücre listesi
    const posBuf = instancedArray(N, 'vec4');
    const dataBuf = instancedArray(N, 'vec4');
    const r0 = rectNow();
    seedParticles(posBuf.value.array, dataBuf.value.array, N, r0.w, r0.h, p.omur);
    const occBuf = instancedArray(cells, 'float');
    const edgeBuf = instancedArray(cells, 'float');
    const occArr = occBuf.value.array;
    const edgeArr = edgeBuf.value.array;

    const uDt = uniform(0);
    const uPhase = uniform(0);
    const uRect = uniform(new THREE.Vector4(p.x, p.y, r0.w, r0.h)); // merkez x, y, genişlik, yükseklik
    const uSeed = uniform(0, 'uint');
    const uHiz = uniform(p.hiz);
    const uScale = uniform(p.olcek);
    const uLife = uniform(p.omur);
    const uBody = uniform(p.beden);
    const uHandGain = uniform(p.el);
    const uHand0 = uniform(new THREE.Vector4());
    const uHand1 = uniform(new THREE.Vector4());
    const uHandAct = uniform(new THREE.Vector2());
    const uEdgeMode = uniform(0);
    const uEdgeCount = uniform(0);
    const uRotCS = uniform(new THREE.Vector2(1, 0)); // cos, sin (çizim döndürmesi; kırpma dikdörtgeni yerel çerçevede kalır)
    const uSize = uniform(p.nokta);
    const uCountF = uniform(p.sayi); // çizilen/benzetilen parçacık sayısı
    const uResetLo = uniform(0); // sayi artınca yeni indeksler [lo, hi) bu kare yeniden doğar (alfa rampası)
    const uResetHi = uniform(0);
    const uBright = uniform(p.parlaklik);
    const uC1 = uniform(new THREE.Color(p.renk1));
    const uC2 = uniform(new THREE.Color(p.renk2));
    // Yüz elipsi (ctx.face yoksa kapalı); world = (x, y, rx, ry) projektör uzayında, dim > 0 → yüz var
    const faceW = ctx.face?.world ?? uniform(new THREE.Vector4(0, 0, 1, 1));
    const faceOn = ctx.face?.dim ? step(0.001, ctx.face.dim) : float(0);
    const gridV = vec2(G.w, G.h);

    const occAt = (cx, cy) =>
      occBuf.element(int(clamp(floor(cy), 0, G.h - 1).mul(G.w).add(clamp(floor(cx), 0, G.w - 1))));
    // yerel (dikdörtgen merkezli) konum → çizilen dünya konumu: rect.xy + R(rotation)·p (rotation 0'da birebir aynı)
    const toWorld = (lp) => vec2(lp.x.mul(uRotCS.x).sub(lp.y.mul(uRotCS.y)), lp.x.mul(uRotCS.y).add(lp.y.mul(uRotCS.x))).add(uRect.xy);
    const inFace = (worldP, scale) =>
      faceOn.mul(float(1).sub(step(1, length(worldP.sub(faceW.xy).div(faceW.zw.mul(scale))))));
    const rnd = (k) => hash(instanceIndex.mul(uint(2654435761)).add(uSeed).add(uint(k * 40503 + 17)));

    const simulate = Fn(() => {
      If(instanceIndex.toFloat().lessThan(uCountF), () => {
      const Pe = posBuf.element(instanceIndex);
      const De = dataBuf.element(instanceIndex);
      const pos = Pe.xy.toVar();
      const vel = Pe.zw.toVar();
      const age = De.x.toVar();
      const lifeF = De.y.toVar();
      const half = uRect.zw.mul(0.5);
      const halfIn = half.sub(uSize.mul(S.edgeMarginK)); // sprite yarı boyu (+pay) içeride: sprite ışığı dikdörtgen dışına taşmaz

      age.addAssign(uDt);

      // Beden: hücre doluluğu ve gradyanı (hücre başına); içeride hızlı yaşlanma
      const gp = pos.div(uRect.zw).add(0.5).mul(gridV);
      const occC = occAt(gp.x, gp.y);
      const grad = vec2(occAt(gp.x.add(1), gp.y).sub(occAt(gp.x.sub(1), gp.y)), occAt(gp.x, gp.y.add(1)).sub(occAt(gp.x, gp.y.sub(1)))).mul(0.5);
      age.addAssign(uDt.mul(S.bodyKillRate).mul(step(S.killOcc, occC)));

      // Akış: potansiyelin curl'ü (ıraksamasız), hıza doğru yumuşak yönlendirme
      const q = vec3(pos.mul(uScale), uPhase);
      const n0 = mx_noise_float(q);
      const nx = mx_noise_float(q.add(vec3(S.curlEps, 0, 0)));
      const ny = mx_noise_float(q.add(vec3(0, S.curlEps, 0)));
      const flow = vec2(ny.sub(n0), n0.sub(nx)).div(S.curlEps).mul(S.flowNorm).mul(uHiz);
      vel.addAssign(flow.sub(vel).mul(float(1).sub(exp(uDt.mul(-S.relax)))));

      // Beden itmesi: −∇doluluk (bedenin çevresinden akar)
      vel.subAssign(grad.mul(uBody.mul(S.bodyForce).mul(uDt)));

      // Eller: yarıçap içinde el hızı yönünde sürükle
      const handPush = (hv, act) => {
        const fall = act.mul(float(1).sub(smoothstep(0, S.handRadius, length(pos.sub(hv.xy)))));
        vel.addAssign(hv.zw.mul(fall.mul(uHandGain).mul(S.handDrag).mul(uDt)));
      };
      handPush(uHand0, uHandAct.x);
      handPush(uHand1, uHandAct.y);

      vel.mulAssign(min(float(1), float(S.maxSpeed).div(max(length(vel), 1e-4))));
      pos.addAssign(vel.mul(uDt));

      // Ölüm: ömür, dikdörtgen dışı ya da yüz elipsi içi → yüz ve beden dışında yeniden doğuş
      const lifeEff = uLife.mul(lifeF);
      const outside = step(0, max(abs(pos.x).sub(halfIn.x), abs(pos.y).sub(halfIn.y)));
      const idxF = instanceIndex.toFloat();
      const resetNow = step(uResetLo, idxF).mul(float(1).sub(step(uResetHi, idxF)));
      const faceNow = inFace(toWorld(pos), S.faceKillScale);
      const dead = max(max(step(lifeEff, age), resetNow), max(outside, faceNow));
      If(dead.greaterThan(0.5), () => {
        const found = float(0).toVar();
        const chosen = vec2(0, 0).toVar();
        const useEdge = uEdgeMode.mul(step(0.5, uEdgeCount));
        for (let k = 0; k < S.spawnTries; k++) {
          const r1 = rnd(k * 4);
          const r2 = rnd(k * 4 + 1);
          const r3 = rnd(k * 4 + 2);
          const candRect = vec2(r1.sub(0.5).mul(uRect.z), r2.sub(0.5).mul(uRect.w));
          const cell = edgeBuf.element(int(floor(r3.mul(uEdgeCount))));
          const ecy = floor(cell.div(G.w));
          const ecx = cell.sub(ecy.mul(G.w));
          const candEdge = vec2(ecx.add(r1), ecy.add(r2)).div(gridV).sub(0.5).mul(uRect.zw);
          const cand = mix(candRect, candEdge, useEdge);
          const gc = cand.div(uRect.zw).add(0.5).mul(gridV);
          const ok = float(1).sub(inFace(toWorld(cand), S.faceMargin)).mul(float(1).sub(step(S.killOcc, occAt(gc.x, gc.y))));
          chosen.assign(mix(chosen, cand, float(1).sub(found).mul(ok)));
          found.assign(max(found, ok));
        }
        pos.assign(chosen);
        vel.assign(vec2(0, 0));
        lifeF.assign(float(S.lifeMin).add(rnd(31).mul(S.lifeMax - S.lifeMin)));
        // bulunamadıysa ölü kalır (görünmez) ve sonraki karede yeniden dener
        age.assign(mix(uLife.mul(S.lifeMax * 2), float(0), found));
      });

      Pe.assign(vec4(pos, vel));
      De.assign(vec4(age, lifeF, De.z, 0));
      });
    })().compute(N, [C.workgroupSize]);

    // Çizim: tek Sprite, N örnek; konum/yaş/hız GPU tamponundan (öznitelik)
    const pA = posBuf.toAttribute();
    const dA = dataBuf.toAttribute();
    const t = dA.x.div(max(uLife.mul(dA.y), 1e-4));
    const fade = smoothstep(0, S.fadeIn, t).mul(float(1).sub(smoothstep(float(1 - S.fadeOut), 1, t)));
    // Kenar: iç sınırdan (dikdörtgen − sprite payı) borderFade × kısa kenar kadar içeride 0'a iner; ayrıca parça dikdörtgen dışında kırpılır (saf 0)
    const halfInA = uRect.zw.mul(0.5).sub(uSize.mul(S.edgeMarginK));
    const edgeD = min(halfInA.x.sub(abs(pA.x)), halfInA.y.sub(abs(pA.y)));
    const bx = smoothstep(0, max(min(uRect.z, uRect.w).mul(S.borderFade), 1e-4), edgeD);
    const by = float(1);
    const fragW = positionWorld.xy.sub(uRect.xy);
    const fragRel = vec2(fragW.x.mul(uRotCS.x).add(fragW.y.mul(uRotCS.y)), fragW.y.mul(uRotCS.x).sub(fragW.x.mul(uRotCS.y))); // −rotation: dünya → yerel
    const clip = step(abs(fragRel.x), uRect.z.mul(0.5)).mul(step(abs(fragRel.y), uRect.w.mul(0.5)));

    const material = new THREE.SpriteNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    material.positionNode = vec3(pA.x, pA.y, 0);
    const glyph = createGlyphShape(ctx);
    const uShapeScale = uniform(C.defaults.sekilBoyu);
    material.scaleNode = uSize.mul(mix(float(1), uShapeScale, glyph.on));
    material.colorNode = mix(uC1, uC2, clamp(length(pA.zw).mul(P.speedColor).add(dA.z.mul(P.colorRnd)), 0, 1));
    const disc = float(1).sub(smoothstep(0, P.softness, length(uv().sub(0.5))));
    const shapeA = mix(disc.mul(disc).mul(P.baseAlpha), glyph.alpha(dA.z).mul(P.glyphAlpha), glyph.on); // glif: keskin kenar, daha opak
    const alpha = shapeA.mul(uBright).mul(fade).mul(bx).mul(by).mul(clip);
    material.opacityNode = ctx.opacity ? ctx.opacity.mul(alpha) : alpha;

    const sprite = new THREE.Sprite(material);
    sprite.count = p.sayi;
    sprite.frustumCulled = false; // konumlar GPU'da; sınır küresi anlamsız

    const injector = createInjector({ gridW: G.w, gridH: G.h, maxHands: G.maxHands, oversample: G.oversample });
    const blurTmp = new Float32Array(cells);
    const rawOcc = new Float32Array(cells);
    let inputAcc = Infinity; // ilk karede hemen örnekle
    let hadOcc = false;
    let bodyOn = false;
    let phase = 0;
    let gpu = true;
    let disposed = false;
    let pendLo = 0; // bekleyen yeniden doğuş aralığı (sayi artışı)
    let pendHi = 0;

    const num = (v, d) => (Number.isFinite(v) ? v : d);

    function sampleInputs(dt) {
      const body = ctx.body ?? null;
      const handFrame = ctx.inputs?.hand?.frame?.() ?? null;
      const rect = rectNow();
      injector.update(body, handFrame, dt, rect);
      // Bulanık doluluk → GPU
      rawOcc.set(injector.occ);
      let any = false;
      for (let i = 0; i < cells; i++) if (rawOcc[i] > 0) { any = true; break; }
      bodyOn = any;
      if (any || hadOcc) {
        blurGrid(rawOcc, occArr, blurTmp, G.w, G.h, C.blurPasses);
        occBuf.value.needsUpdate = true;
        hadOcc = any;
        if (p.bedenKaynak && any) {
          let n = 0;
          for (let i = 0; i < cells; i++) if (occArr[i] >= S.spawnLo && occArr[i] <= S.spawnHi) edgeArr[n++] = i;
          edgeBuf.value.needsUpdate = true;
          uEdgeCount.value = n;
        } else uEdgeCount.value = 0;
      } else uEdgeCount.value = 0;
      // Eller: dünya → dikdörtgen merkezine göre yerel; hız kırpılır
      const cx = p.x;
      const cy = p.y;
      const hs = [uHand0, uHand1];
      uHandAct.value.set(0, 0);
      for (let i = 0; i < hs.length; i++) {
        const h = injector.hands[i];
        if (!h) continue;
        const sp = Math.hypot(h.vx, h.vy);
        const k = sp > S.handMaxSpeed ? S.handMaxSpeed / sp : 1;
        hs[i].value.set(h.x - cx, h.y - cy, h.vx * k, h.vy * k);
        if (i === 0) uHandAct.value.x = 1;
        else uHandAct.value.y = 1;
      }
    }

    const inst = {
      objects: [sprite],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const key of Object.keys(C.defaults)) if (has(key) && params[key] !== undefined) p[key] = params[key];
        if (has('x') || has('y')) sprite.position.set(p.x, p.y, 0);
        if (has('rotation')) {
          const rad = num(p.rotation, 0) * DEG;
          sprite.rotation.z = rad;
          uRotCS.value.set(Math.cos(rad), Math.sin(rad));
        }
        if (has('hiz')) uHiz.value = p.hiz;
        if (has('olcek')) uScale.value = p.olcek;
        if (has('omur')) uLife.value = Math.max(p.omur, 0.05);
        if (has('beden')) uBody.value = p.beden;
        if (has('el')) uHandGain.value = p.el;
        if (has('bedenKaynak')) uEdgeMode.value = p.bedenKaynak ? 1 : 0;
        if (has('nokta')) uSize.value = p.nokta;
        if (has('sekil')) glyph.set(p.sekil);
        if (has('sekilBoyu')) uShapeScale.value = Math.max(num(p.sekilBoyu, C.defaults.sekilBoyu), 0);
        if (has('parlaklik')) uBright.value = p.parlaklik;
        if (has('renk1')) uC1.value.set(p.renk1);
        if (has('renk2')) uC2.value.set(p.renk2);
        if (has('sayi')) {
          const n = Math.max(1, Math.min(N, Math.round(num(p.sayi, C.defaults.sayi))));
          if (n > sprite.count) {
            pendLo = pendHi > pendLo ? Math.min(pendLo, sprite.count) : sprite.count;
            pendHi = n;
          }
          sprite.count = n;
          uCountF.value = n;
        }
      },

      update(frame) {
        if (disposed) return;
        const dt = Math.min(Math.max(num(frame?.dt, 0), 0), C.maxDt);
        phase += dt * num(p.evrim, 0);
        const r = rectNow();
        uRect.value.set(p.x, p.y, r.w, r.h);
        uPhase.value = phase;
        uDt.value = dt;
        uSeed.value = Math.floor(Math.random() * 4294967295);

        inputAcc += dt;
        if (inputAcc >= 1 / C.inputHz) {
          sampleInputs(inputAcc === Infinity ? 0 : inputAcc);
          inputAcc = 0;
        }

        uResetLo.value = pendLo;
        uResetHi.value = pendHi;
        if (gpu && typeof ctx.renderer?.compute === 'function') {
          try {
            ctx.renderer.compute(simulate);
          } catch (err) {
            gpu = false; // bir kez uyar, kareyi düşürme
            console.warn('[parcacikAlani] compute başarısız, benzetim durdu:', err);
          }
        }
        uResetLo.value = 0; // tek kare
        uResetHi.value = 0;
        pendLo = 0;
        pendHi = 0;
      },

      stats: () => [
        { label: 'Parçacık', value: String(sprite.count) },
        { label: 'Beden', value: bodyOn ? 'algılandı' : 'yok (serbest akış)' },
        { label: 'El', value: String(injector.hands.length) },
      ],

      bounds() {
        const h = Math.max(num(p.boyut, C.defaults.boyut), 1e-6);
        return { w: h * aspectNow(), h };
      },

      dispose() {
        disposed = true;
        material.dispose(); // Sprite geometrisi three'de paylaşımlı: dispose edilmez
        glyph.dispose();
        simulate.dispose?.();
        for (const b of [posBuf, dataBuf, occBuf, edgeBuf]) b.dispose?.();
      },
    };
    inst.setParams(p);
    return inst;
  },
};
