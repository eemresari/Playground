// reaksiyonDifuzyon: Gray-Scott reaksiyon-difüzyon, GPU compute (kind: 'object', needs: ['body', 'hand']).
// Gray-Scott: Pearson 1993, Karl Sims (karlsims.com/rd.html) parametreleri; kendi kod.
// Durum: iki vec4 tampon (A = x, B = y), ping-pong için iki önceden kurulmuş compute düğümü (A→B, B→A); adım sayısı hep çift, sonuç
// ilk tamponda kalır (lab/sim/OLCUM.md karar A). Fragment B'yi tampondan elle çift doğrusal okur; B = 0 → saf siyah.
// Tohum: beden maskesi (inject.js, düşük çözünürlüklü enjektör → RD ızgarasına yükseltilir), el uçları (disk), kamera yokken `otonom`
// sabit noktalar. Tohum, ayrı bir `seed` tamponundan adım başına B'ye eklenir (A ile sınırlı); CPU 30 Hz yazar, tampon durumu ezmez.
// Başlangıç A=1, B=0: tohumsuz desen oluşmaz. Tohum kesilince `unutma` + `bosSonum` ile siyaha iner (config.js sönüm hesabı).
// Yüz koruması platformdadır; alfa ek olarak yüz elipsiyle kısılır (ctx.face). Toplamsal karışım × ctx.opacity. Sözleşme: operators/README.md.

import * as THREE from 'three/webgpu';
import { Fn, instancedArray, instanceIndex, uniform, float, vec2, vec3, vec4, uv, length, clamp, floor, mix, smoothstep, positionWorld } from 'three/tsl';
import { reaksiyonDifuzyonConfig as C } from './config.js';
import { createInjector, stepsFor } from './inject.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;

const TAU = Math.PI * 2;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Izgara boyutu: yükseklik çözünürlükten, genişlik en/boy ile (kare hücre). Saf. */
export function gridSize(aspect, h) {
  const a = finite(aspect) && aspect > 0 ? aspect : 1;
  return { w: Math.max(C.minW, Math.min(C.maxW, Math.round(h * a))), h };
}

/** Kare başı adımı çifte yuvarlar; tek kalan adım birikime geri döner. Saf. @returns {{ steps: number, acc: number }} */
export function evenSteps(dt, adim, acc, cfg = C.sim) {
  const r = stepsFor(dt, adim * cfg.refFps, cfg.maxStepsPerFrame, acc);
  const odd = r.steps & 1;
  return { steps: r.steps - odd, acc: r.acc + odd };
}

/** Çözünürlük anahtarı → ızgara yüksekliği. */
export function resolutionH(key) {
  return (C.resolutions.find((r) => r.value === key) ?? C.resolutions.find((r) => r.value === C.defaults.cozunurluk)).h;
}

/**
 * Tohum tamponunu doldurur (W×H, [0,1]). occ: iw×ih ızgara (null → beden yok); hands: RD hücre koordinatında {cx, cy};
 * handR: hücre; spots: otonom noktalar ({x, y, r} normalize) ya da null. Saf. @returns {boolean} herhangi bir hücre > 0
 */
export function fillSeed(out, W, H, { occ = null, iw = 0, ih = 0, hands = [], handR = 0, spots = null, autoGain = 1 }) {
  out.fill(0);
  if (occ && iw > 0 && ih > 0) {
    for (let y = 0; y < H; y++) {
      const fy = Math.min(ih - 1, Math.max(0, ((y + 0.5) / H) * ih - 0.5));
      const y0 = Math.floor(fy);
      const y1 = Math.min(ih - 1, y0 + 1);
      const ty = fy - y0;
      for (let x = 0; x < W; x++) {
        const fx = Math.min(iw - 1, Math.max(0, ((x + 0.5) / W) * iw - 0.5));
        const x0 = Math.floor(fx);
        const x1 = Math.min(iw - 1, x0 + 1);
        const tx = fx - x0;
        const a = occ[y0 * iw + x0] * (1 - tx) + occ[y0 * iw + x1] * tx;
        const b = occ[y1 * iw + x0] * (1 - tx) + occ[y1 * iw + x1] * tx;
        out[y * W + x] = a * (1 - ty) + b * ty;
      }
    }
  }
  const disc = (cx, cy, r, gain) => {
    if (!(r > 0)) return;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(W - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(H - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
        const v = Math.min(1, Math.max(0, (1 - d) / C.seed.handSoft)) * gain;
        const i = y * W + x;
        if (v > out[i]) out[i] = v;
      }
    }
  };
  for (const h of hands) if (finite(h.cx) && finite(h.cy)) disc(h.cx, h.cy, handR, 1);
  if (spots) for (const s of spots) disc(s.x * W, s.y * H, s.r * H, autoGain * (s.g ?? 1));
  for (let i = 0; i < out.length; i++) if (out[i] > 0) return true;
  return false;
}

export default {
  id: 'reaksiyonDifuzyon',
  kind: 'object',
  name: 'Reaksiyon-Difüzyon',
  description: 'Gray-Scott deseni GPU\'da büyür: bedenin ve ellerin tohum olur, bırakınca siyaha söner. Döndürme yalnız çizimi çevirir; etkileşim ekran eksenindedir.',
  tags: ['simülasyon', 'gray-scott', 'gpu', 'doku'],
  category: 'Simülasyon',
  thumbnail,
  order: C.order,
  needs: ['body', 'hand'],

  params: {
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'temel', bindable: true },
    boyut: { type: 'number', ...C.ranges.boyut, default: C.defaults.boyut, label: 'Boyut', group: 'temel', bindable: true },
    desen: { type: 'enum', options: C.patterns, default: C.defaults.desen, label: 'Desen', group: 'temel' },
    besleme: { type: 'number', ...C.ranges.besleme, default: C.defaults.besleme, label: 'Besleme (f)', group: 'temel', bindable: true },
    oldurme: { type: 'number', ...C.ranges.oldurme, default: C.defaults.oldurme, label: 'Öldürme (k)', group: 'temel', bindable: true },
    renk1: { type: 'color', default: C.defaults.renk1, label: 'Renk 1', group: 'temel' },
    renk2: { type: 'color', default: C.defaults.renk2, label: 'Renk 2', group: 'temel' },
    parlaklik: { type: 'number', ...C.ranges.parlaklik, default: C.defaults.parlaklik, label: 'Parlaklık', group: 'temel', bindable: true },
    tohumGucu: { type: 'number', ...C.ranges.tohumGucu, default: C.defaults.tohumGucu, label: 'Tohum gücü', group: 'temel', bindable: true },
    otonom: { type: 'bool', default: C.defaults.otonom, label: 'Kamerasız tohum', group: 'temel' },
    cozunurluk: { type: 'enum', options: C.resolutions.map(({ value, label }) => ({ value, label })), default: C.defaults.cozunurluk, label: 'Izgara', group: 'gelismis' },
    adim: { type: 'number', ...C.ranges.adim, default: C.defaults.adim, label: 'Adım / kare (60 Hz)', group: 'gelismis', bindable: true },
    elYaricapi: { type: 'number', ...C.ranges.elYaricapi, default: C.defaults.elYaricapi, label: 'El yarıçapı', group: 'gelismis', bindable: true },
    unutma: { type: 'number', ...C.ranges.unutma, default: C.defaults.unutma, label: 'Unutma', group: 'gelismis', bindable: true },
    bosSonum: { type: 'number', ...C.ranges.bosSonum, default: C.defaults.bosSonum, label: 'Boşta sönüm', group: 'gelismis', bindable: true },
  },

  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'boyut' } },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const M = C.model;
    const S = C.sim;
    const SD = C.seed;
    const p = { ...C.defaults };
    const group = new THREE.Group();
    const geometry = new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.Mesh(geometry, null);
    mesh.frustumCulled = false;
    group.add(mesh);

    const uF = uniform(C.presets.mercan.f);
    const uK = uniform(C.presets.mercan.k);
    const uUnut = uniform(p.unutma);
    const uBos = uniform(0);
    const uSeedStep = uniform(0);
    const uBright = uniform(Math.min(p.parlaklik, C.render.lumaCap));
    const uC1 = uniform(new THREE.Color(p.renk1));
    const uC2 = uniform(new THREE.Color(p.renk2));

    let aspect = Number.isFinite(ctx.space?.outAspect?.()) && ctx.space.outAspect() > 0 ? ctx.space.outAspect() : 1;
    let G = null; // { W, H, bufs, seedBuf, seedArr, nodes, material, injector, iw, ih }
    let stepAcc = 0;
    let seedAcc = 1 / SD.hz; // ilk karede enjekte et
    let seedDt = 0;
    let autoT = 0; // otonom tohum saati (sn)
    let seeded = false;
    let seedKind = 'yok';
    let emptyT = 0;
    let stepsNow = 0;
    let gpu = true;
    let disposed = false;

    const rect = () => ({ x: p.x - p.boyut * aspect, y: p.y - p.boyut, w: 2 * p.boyut * aspect, h: 2 * p.boyut });
    const disposeGrid = () => {
      if (!G) return;
      mesh.material = null;
      G.material.dispose();
      for (const n of G.nodes) n.dispose?.();
      for (const b of [...G.bufs, G.seedBuf]) {
        b.dispose?.(); // StorageInstancedBufferAttribute: three 0.181'de ek `value.dispose` yok
      }
      G.injector.update(null, null, 0, null);
      G = null;
    };

    function buildGrid() {
      disposeGrid();
      const { w: W, h: H } = gridSize(aspect, resolutionH(p.cozunurluk));
      const N = W * H;
      const bufs = [instancedArray(N, 'vec4'), instancedArray(N, 'vec4')];
      for (const b of bufs) {
        const a = b.value.array;
        for (let i = 0; i < N; i++) a[i * 4] = 1; // A = 1, B = 0: tohumsuz desen yok
      }
      const seedBuf = instancedArray(N, 'float');
      const seedArr = seedBuf.value.array;

      const at = (x, y) => clamp(y, 0, H - 1).mul(W).add(clamp(x, 0, W - 1));
      const cellAt = (buf, x, y) => buf.element(at(x, y));
      const stepNode = (src, dst) =>
        Fn(() => {
          const idx = instanceIndex.toInt();
          const y = idx.div(W);
          const x = idx.sub(y.mul(W));
          const c = src.element(idx);
          const side = cellAt(src, x.sub(1), y).add(cellAt(src, x.add(1), y)).add(cellAt(src, x, y.sub(1))).add(cellAt(src, x, y.add(1)));
          const diag = cellAt(src, x.sub(1), y.sub(1)).add(cellAt(src, x.add(1), y.sub(1))).add(cellAt(src, x.sub(1), y.add(1))).add(cellAt(src, x.add(1), y.add(1)));
          const lap = c.mul(M.wCenter).add(side.mul(M.wSide)).add(diag.mul(M.wDiag));
          const a = c.x;
          const b = c.y;
          const abb = a.mul(b).mul(b);
          const add = clamp(seedBuf.element(idx).mul(uSeedStep).mul(a), 0, a); // tohum: A'dan B'ye, A ile sınırlı
          const nA = a.add(lap.x.mul(M.dA)).sub(abb).add(uF.mul(float(1).sub(a))).sub(add);
          const nB = b.add(lap.y.mul(M.dB)).add(abb).sub(uK.add(uF).add(uUnut).mul(b)).add(add).mul(float(1).sub(uBos));
          dst.element(idx).assign(vec4(clamp(nA, 0, 1), clamp(nB, 0, 1), 0, 1));
        })().compute(N, [C.workgroupSize]);
      const nodes = [stepNode(bufs[0], bufs[1]), stepNode(bufs[1], bufs[0])];

      // Çizim: B'yi çift doğrusal oku (hücre merkezi i + 0.5)
      const q = uv().mul(vec2(W, H)).sub(0.5);
      const i0 = floor(q);
      const f = q.sub(i0);
      const ix = i0.x.toInt();
      const iy = i0.y.toInt();
      const Bv = (xx, yy) => cellAt(bufs[0], xx, yy).y;
      const bB = mix(mix(Bv(ix, iy), Bv(ix.add(1), iy), f.x), mix(Bv(ix, iy.add(1)), Bv(ix.add(1), iy.add(1)), f.x), f.y);
      const level = clamp(bB.mul(S.gain), 0, 1);
      const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
      material.colorNode = mix(vec3(uC1), vec3(uC2), level).mul(level).mul(uBright);
      let alpha = float(1);
      if (ctx.face) {
        const fd = length(positionWorld.xy.sub(ctx.face.world.xy).div(ctx.face.world.zw));
        alpha = float(1).sub(ctx.face.dim.mul(float(1).sub(smoothstep(1, float(1).add(ctx.face.soft), fd))));
      }
      material.opacityNode = ctx.opacity ? ctx.opacity.mul(alpha) : alpha;
      mesh.material = material;

      const ih = SD.injectH;
      const iw = Math.max(8, Math.round(ih * aspect));
      const injector = createInjector({ gridW: iw, gridH: ih, maxHands: SD.maxHands, oversample: SD.oversample });
      G = { W, H, bufs, seedBuf, seedArr, nodes, material, injector, iw, ih };
      stepAcc = 0;
      seedAcc = 1 / SD.hz;
      seeded = false;
    }

    /** Otonom noktaların o anki konumu ve nabız kazancı (config.seed.auto*). */
    function autoSpots(t) {
      return SD.auto.map((s, i) => {
        const ph = i * 1.7;
        const ang = TAU * ((i % 2 ? -1 : 1) * (t / SD.autoDrift)) + ph;
        return {
          x: s.x + SD.autoRadius * Math.cos(ang),
          y: s.y + SD.autoRadius * Math.sin(ang),
          r: s.r,
          g: 1 + SD.autoPulse * Math.sin((TAU * t) / SD.autoPulsePeriod + ph * 2.3),
        };
      });
    }

    function placeQuad() {
      mesh.position.set(p.x, p.y, 0);
      mesh.rotation.z = (Number.isFinite(p.rotation) ? p.rotation : 0) * DEG;
      mesh.scale.set(2 * p.boyut * aspect, 2 * p.boyut, 1);
    }

    function inject(dt) {
      const body = ctx.body || null;
      const live = !!(body && body.stale !== true && body.store);
      const handFrame = ctx.inputs?.hand && typeof ctx.inputs.hand.frame === 'function' ? ctx.inputs.hand.frame() : null;
      const r = rect();
      G.injector.update(body, handFrame, dt, r);
      const cellW = r.w / G.W;
      const hands = G.injector.hands.map((h) => ({ cx: (h.gx / G.iw) * G.W, cy: (h.gy / G.ih) * G.H }));
      const occOn = live && G.injector.occ.some((v) => v > SD.occMin);
      autoT += dt;
      const useAuto = p.otonom && !occOn && hands.length === 0; // `live` kameranın gerçekten bağlı olduğunu kanıtlamaz: doluluğa bak
      seeded = fillSeed(G.seedArr, G.W, G.H, {
        occ: occOn ? G.injector.occ : null,
        iw: G.iw,
        ih: G.ih,
        hands,
        handR: p.elYaricapi / cellW,
        spots: useAuto ? autoSpots(autoT) : null,
        autoGain: SD.autoGain,
      });
      seedKind = !seeded ? 'yok' : occOn ? 'beden' : hands.length ? 'el' : 'otonom';
      G.seedBuf.value.needsUpdate = true;
    }

    const stepsPerSec = () => Math.max(2, Math.round(Number.isFinite(p.adim) ? p.adim : C.defaults.adim) & ~1) * S.refFps;

    const inst = {
      objects: [group],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        const prevRes = p.cozunurluk;
        for (const key of Object.keys(C.defaults)) if (has(key) && params[key] !== undefined) p[key] = params[key];
        if (has('desen') || has('besleme') || has('oldurme')) {
          const pr = C.presets[p.desen];
          uF.value = pr ? pr.f : p.besleme;
          uK.value = pr ? pr.k : p.oldurme;
        }
        if (has('unutma')) uUnut.value = Math.max(C.ranges.unutma.min, p.unutma);
        if (has('parlaklik')) uBright.value = Math.min(Math.max(p.parlaklik, 0), C.render.lumaCap);
        if (has('renk1')) uC1.value.set(p.renk1);
        if (has('renk2')) uC2.value.set(p.renk2);
        if (has('tohumGucu') || has('adim')) uSeedStep.value = Math.max(0, p.tohumGucu) / stepsPerSec();
        if (has('x') || has('y') || has('boyut') || has('rotation')) placeQuad();
        if (!G || p.cozunurluk !== prevRes) buildGrid();
      },

      update(frame) {
        if (disposed) return;
        const dt = Math.min(Math.max(finite(frame?.dt) ? frame.dt : 0, 0), C.maxDt);
        const a = finite(frame?.outAspect) && frame.outAspect > 0 ? frame.outAspect : ctx.space?.outAspect?.() || 1;
        if (a !== aspect) {
          aspect = a;
          placeQuad();
          if (!G || gridSize(aspect, G.H).w !== G.W) buildGrid();
        }
        seedAcc += dt;
        seedDt += dt;
        if (seedAcc >= 1 / SD.hz) {
          inject(seedDt);
          seedAcc = 0;
          seedDt = 0;
        }
        // Tohum kesilince siyaha iniş: beklemeden sonra boşta sönüm artarak uygulanır (config.js hesabı)
        emptyT = seeded ? 0 : emptyT + dt;
        uBos.value = seeded || emptyT < S.bosGecikme ? 0 : Math.min(S.maxBos, p.bosSonum * (1 + S.bosRamp * (emptyT - S.bosGecikme)));
        const r = evenSteps(dt, stepsPerSec() / S.refFps, stepAcc);
        stepAcc = r.acc;
        stepsNow = r.steps;
        if (gpu && typeof ctx.renderer?.compute === 'function') {
          try {
            for (let k = 0; k < r.steps; k += 2) {
              ctx.renderer.compute(G.nodes[0]);
              ctx.renderer.compute(G.nodes[1]);
            }
          } catch (err) {
            gpu = false; // bir kez uyar, kareyi düşürme
            console.warn('[reaksiyonDifuzyon] compute başarısız, benzetim durdu:', err);
          }
        }
      },

      stats: () => [
        { label: 'Izgara', value: G ? `${G.W}×${G.H}` : '-' },
        { label: 'Adım/kare', value: String(stepsNow) },
        { label: 'Tohum', value: seedKind },
      ],

      /** Lab/test kancası: sonuç tamponu (A kanalı x, B kanalı y). */
      _state: () => (G ? { buf: G.bufs[0], W: G.W, H: G.H } : null),

      bounds() {
        const h = Math.max(finite(p.boyut) ? p.boyut : 0, 1e-6);
        return { w: 2 * h * aspect, h: 2 * h };
      },

      dispose() {
        disposed = true;
        disposeGrid();
        geometry.dispose(); // quad geometrisini bu operatör oluşturdu
      },
    };
    inst.setParams(p);
    placeQuad();
    return inst;
  },
};
