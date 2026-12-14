// sivi: GPU akışkan (sıvı) simülasyonu (kind: 'object', needs: ['body', 'hand']).
// Çözücü solver.js'te: Pavel Dobryakov WebGL-Fluid-Simulation (MIT) algoritma portu (kaynak ve lisans orada ve THIRD_PARTY.md'de).
// Bu dosya: dikdörtgen bir quad, çözücünün boya/hız alanını fragment'ta okuyup renklendirir. Girdi: eller (≤2) hız yönünde boya + itme
// splat'i bırakır, beden maskesi inject.js ile düşük çözünürlüklü ızgaraya örneklenir, −∇doluluk × |Δdoluluk| kuvveti çözücüye gider.
// Girdi yokken `otonom` açıksa Lissajous itici splat'ler akıtır; kapalıysa boya söner ve çıktı saf siyaha iner.
// Göz güvenliği: boya sönümü solver'da tabanlıdır (config.js yorumu); ek olarak alfa yüz elipsiyle kısılır (ctx.face), asıl koruma
// platformdadır. Toplamsal karışım, boya yoksa çıktı 0 (zemine ışık yok); opaklık × ctx.opacity. Sözleşme: operators/README.md.

import * as THREE from 'three/webgpu';
import { uniform, float, vec4, uv, length, max, mix, clamp, smoothstep, positionWorld } from 'three/tsl';
import { siviConfig as C } from './config.js';
import { createSolver } from './solver.js';
import { createInjector } from './inject.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;

const MODE_LABELS = { hiz: 'Hıza göre', sabit: 'Sabit renk', gokkusagi: 'Gökkuşağı' };
const GRID_LABELS = { '128x72': '128×72 (hafif)', '256x144': '256×144', '384x216': '384×216', '512x288': '512×288 (ağır)' };

const num = (v, d) => (Number.isFinite(v) ? v : d);

/** Izgara seçeneğinden [w, h]; bilinmeyen anahtar varsayılana düşer. Saf. */
export function gridSize(key, cfg = C) {
  const g = cfg.gridOptions[key] ?? cfg.gridOptions[cfg.defaults.grid];
  return [g[0], g[1]];
}

/** Gökkuşağı tonu (0..1) → [r, g, b] 0..1. Saf. */
export function hueRgb(h) {
  const k = (n) => (n + h * 6) % 6;
  const f = (n) => 1 - Math.max(0, Math.min(1, Math.min(k(n), 4 - k(n))));
  return [f(5), f(3), f(1)];
}

export default {
  id: 'sivi',
  kind: 'object',
  name: 'Sıvı',
  description: 'GPU akışkan simülasyonu: eller boya ve akış bırakır, beden sıvıyı iter; girdi yokken kendiliğinden akar. Döndürme yalnız çizimi çevirir; etkileşim ekran eksenindedir.',
  tags: ['sıvı', 'akışkan', 'simülasyon', 'gpu', 'beden', 'el'],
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
    girdap: { type: 'number', ...C.ranges.girdap, default: C.defaults.girdap, label: 'Girdap', group: 'temel', bindable: true },
    sonum: { type: 'number', ...C.ranges.sonum, default: C.defaults.sonum, unit: '1/sn', label: 'Boya sönümü', group: 'temel', bindable: true },
    viskozite: { type: 'number', ...C.ranges.viskozite, default: C.defaults.viskozite, label: 'Viskozite', group: 'temel', bindable: true },
    elGucu: { type: 'number', ...C.ranges.elGucu, default: C.defaults.elGucu, label: 'El gücü', group: 'temel', bindable: true },
    bedenGucu: { type: 'number', ...C.ranges.bedenGucu, default: C.defaults.bedenGucu, label: 'Beden gücü', group: 'temel', bindable: true },
    renkModu: {
      type: 'enum',
      options: C.enums.renkModu.map((value) => ({ value, label: MODE_LABELS[value] ?? value })),
      default: C.defaults.renkModu,
      label: 'Renk modu',
      group: 'temel',
    },
    renk1: { type: 'color', default: C.defaults.renk1, label: 'Renk', group: 'temel' },
    renk2: { type: 'color', default: C.defaults.renk2, label: 'İkinci renk', group: 'temel' },
    otonom: { type: 'bool', default: C.defaults.otonom, label: 'Kendiliğinden aksın', group: 'temel' },
    yaricap: { type: 'number', ...C.ranges.yaricap, default: C.defaults.yaricap, label: 'Splat yarıçapı', group: 'gelismis', bindable: true },
    parlaklik: { type: 'number', ...C.ranges.parlaklik, default: C.defaults.parlaklik, label: 'Parlaklık', group: 'gelismis', bindable: true },
    grid: {
      type: 'enum',
      options: C.enums.grid.map((value) => ({ value, label: GRID_LABELS[value] ?? value })),
      default: C.defaults.grid,
      label: 'Izgara çözünürlüğü',
      group: 'gelismis',
    },
  },

  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'boyut' } },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const I = C.input;
    const p = { ...C.defaults };

    // --- GPU'suz durum: çözücü, girdi, gösterim düğümleri yeniden kurulabilir (grid değişimi) ---
    let solver = null;
    let injector = null;
    let gw = 0; // çözücü ızgarası
    let gh = 0;
    let iw = 0; // girdi (beden/el) ızgarası
    let ih = 0;
    let lowField = null; // girdi ızgarası kuvvet alanı (vec2)
    let upField = null; // çözücü ızgarası kuvvet alanı (vec2)
    let fieldPushed = false; // son karede alan gönderildi (tek kareli itki)
    let inputAcc = Infinity; // ilk karede hemen örnekle
    let inputDt = 0;
    let bodyOn = false;
    let gpu = true;
    let disposed = false;
    let phase = 0; // otonom / gökkuşağı zamanı (sn)

    const aspectNow = () => (gh > 0 ? gw / gh : 16 / 9); // dikdörtgen en-boy = ızgara oranı
    const rectNow = () => {
      const h = Math.max(num(p.boyut, C.defaults.boyut), 1e-3);
      return { x: p.x - (h * aspectNow()) / 2, y: p.y - h / 2, w: h * aspectNow(), h };
    };

    // Gösterim uniform'ları (çözücüden bağımsız; grid değişince korunur)
    const uC1 = uniform(new THREE.Color(p.renk1));
    const uC2 = uniform(new THREE.Color(p.renk2));
    const uBright = uniform(p.parlaklik);
    const uHizMode = uniform(0); // 1: hıza göre renk
    const uRainbow = uniform(0); // 1: boyanın kendi rengi
    const gridScaleNow = () => gw / C.grid.refW;

    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;

    function buildDisplay() {
      const q = uv();
      const dye = solver.dyeNode(q);
      const speed = clamp(length(solver.velocityNode(q)).div(C.display.speedRef * gridScaleNow()), 0, 1);
      const lum = max(max(dye.x, dye.y), dye.z);
      const tinted = mix(uC1, mix(uC1, uC2, speed), uHizMode).mul(lum);
      const col = mix(tinted, dye, uRainbow).mul(uBright);
      material.colorNode = vec4(col, 1);
      // Alfa: yüz elipsinde kısılır (ctx.face), × ctx.opacity; boya yoksa renk 0 → toplamsal karışımda çıktı saf siyah
      let alfa = float(1);
      if (ctx.face) {
        const fd = length(positionWorld.xy.sub(ctx.face.world.xy).div(ctx.face.world.zw));
        alfa = alfa.mul(float(1).sub(ctx.face.dim.mul(float(1).sub(smoothstep(1, float(1).add(ctx.face.soft), fd)))));
      }
      material.opacityNode = ctx.opacity ? ctx.opacity.mul(alfa) : alfa;
      material.needsUpdate = true;
    }

    function applySolverParams() {
      solver.u.curl.value = num(p.girdap, C.defaults.girdap);
      solver.u.dyeDiss.value = Math.max(num(p.sonum, C.defaults.sonum), C.dyeFloor);
      solver.u.velDiss.value = Math.max(num(p.viskozite, C.defaults.viskozite), 0);
      solver.u.bodyGain.value = Math.max(num(p.bedenGucu, C.defaults.bedenGucu), 0);
    }

    function setupGrid(key) {
      const [w, h] = gridSize(key);
      if (solver) solver.dispose(ctx.renderer);
      solver = createSolver({ gridW: w, gridH: h, aspect: w / h }, C);
      gw = solver.gridW;
      gh = solver.gridH;
      iw = Math.min(gw, I.maxW);
      ih = Math.min(gh, I.maxH);
      injector = createInjector({ gridW: iw, gridH: ih, maxHands: I.maxHands, oversample: I.oversample });
      lowField = new Float32Array(iw * ih * 2);
      upField = gw === iw && gh === ih ? lowField : new Float32Array(gw * gh * 2);
      fieldPushed = false;
      inputAcc = Infinity;
      applySolverParams();
      buildDisplay();
      mesh.scale.set(rectNow().w, rectNow().h, 1);
    }

    // --- girdi ---
    const fv = { x: 0, y: 0 };
    let handSplats = []; // son örnekten: {x, y, vx, vy} (dünya hızı) ızgara 0..1 konum

    function sampleInputs(dt) {
      const body = ctx.body ?? null;
      const handFrame = ctx.inputs?.hand && typeof ctx.inputs.hand.frame === 'function' ? ctx.inputs.hand.frame() : null;
      injector.update(body, handFrame, dt, rectNow());

      let any = false;
      for (let i = 0; i < injector.occ.length; i++) if (injector.occ[i] > 0) { any = true; break; }
      bodyOn = any;
      if (any) {
        const sc = iw / gw; // gradyan hücre başınadır: çözücü ızgarasına göre ölçekle (config: bodyForce çözücü ızgarası için ayarlı)
        for (let iy = 0; iy < ih; iy++) {
          for (let ix = 0; ix < iw; ix++) {
            injector.force(ix, iy, fv);
            const o = (iy * iw + ix) * 2;
            lowField[o] = fv.x * sc;
            lowField[o + 1] = fv.y * sc;
          }
        }
        if (upField !== lowField) {
          for (let y = 0; y < gh; y++) {
            const sy = Math.min(ih - 1, Math.floor((y * ih) / gh));
            for (let x = 0; x < gw; x++) {
              const sx = Math.min(iw - 1, Math.floor((x * iw) / gw));
              const s = (sy * iw + sx) * 2;
              const d = (y * gw + x) * 2;
              upField[d] = lowField[s];
              upField[d + 1] = lowField[s + 1];
            }
          }
        }
        solver.setBodyField(upField);
        fieldPushed = true;
      } else if (fieldPushed) {
        solver.setBodyField(null);
        fieldPushed = false;
      }

      const r = rectNow();
      handSplats = injector.hands.map((h) => ({
        x: h.gx / iw,
        y: h.gy / ih,
        dx: h.vx / r.w, // ızgara 0..1 / sn
        dy: h.vy / r.h,
        key: h.key,
      }));
    }

    const rgbFor = (hue, gain) => {
      if (p.renkModu === 'gokkusagi') {
        const c = hueRgb(((hue % 1) + 1) % 1);
        return [c[0] * gain, c[1] * gain, c[2] * gain];
      }
      return [gain, gain, gain]; // sabit/hız: boya parlaklığı taşır, renk gösterimde
    };

    function buildSplats(dt, simDt) {
      const out = [];
      const radius = C.splatRadius * Math.max(num(p.yaricap, 1), 0.05);
      // hücre başına enjeksiyon hızı maxInjectPerSec ile sınırlı (çözücü ayrıca hücrede kırpar): kare başı boya = hız × simDt
      const gain = C.maxInjectPerSec * simDt * I.handDye;
      const handGain = num(p.elGucu, 1);
      for (let i = 0; i < handSplats.length && out.length < C.maxSplats; i++) {
        const h = handSplats[i];
        let dx = h.dx * dt * handGain;
        let dy = h.dy * dt * handGain;
        const m = Math.hypot(dx, dy);
        if (m > I.handMaxStep) {
          dx *= I.handMaxStep / m;
          dy *= I.handMaxStep / m;
        }
        const [r, g, b] = rgbFor(phase * C.display.hueRate + i * 0.5, gain);
        out.push({ x: h.x, y: h.y, dx, dy, r, g, b, radius });
      }
      if (p.otonom && handSplats.length === 0 && !bodyOn) {
        const A = C.auto;
        const frameScale = dt * A.refFps; // force: refFps'te kare başı yer değiştirme
        for (let i = 0; i < A.count && out.length < C.maxSplats; i++) {
          const w = ((2 * Math.PI) / A.period) * (1 + i * A.freqStep);
          const a = phase * w + i * A.phaseX;
          const b2 = phase * w * A.yRatio + i * A.phaseY;
          const x = A.center + A.amp * Math.sin(a);
          const y = A.center + A.amp * Math.cos(b2);
          let vx = Math.cos(a) * A.amp * w;
          let vy = -Math.sin(b2) * A.amp * w * A.yRatio;
          const m = Math.hypot(vx, vy) || 1;
          vx /= m;
          vy /= m;
          const [r, g, bl] = rgbFor(phase * C.display.hueRate + i / A.count, gain * A.dyeLevel);
          out.push({ x, y, dx: vx * A.force * frameScale, dy: vy * A.force * frameScale, r, g, b: bl, radius: radius * A.radiusMul });
        }
      }
      return out;
    }

    setupGrid(p.grid);

    const inst = {
      objects: [mesh],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const key of Object.keys(C.defaults)) if (has(key) && params[key] !== undefined) p[key] = params[key];
        if (has('grid') && gridSize(p.grid).join('x') !== `${gw}x${gh}`) setupGrid(p.grid);
        if (has('x') || has('y')) mesh.position.set(p.x, p.y, 0);
        if (has('rotation')) mesh.rotation.z = num(p.rotation, 0) * DEG;
        if (has('boyut') || has('grid')) {
          const r = rectNow();
          mesh.scale.set(r.w, r.h, 1);
        }
        if (has('girdap') || has('sonum') || has('viskozite') || has('bedenGucu')) applySolverParams();
        if (has('parlaklik')) uBright.value = p.parlaklik;
        if (has('renk1')) uC1.value.set(p.renk1);
        if (has('renk2')) uC2.value.set(p.renk2);
        if (has('renkModu')) {
          uHizMode.value = p.renkModu === 'hiz' ? 1 : 0;
          uRainbow.value = p.renkModu === 'gokkusagi' ? 1 : 0;
        }
      },

      update(frame) {
        if (disposed) return;
        const dt = Math.min(Math.max(num(frame?.dt, 0), 0), C.maxDt);
        const simDt = Math.min(dt * Math.max(num(p.hiz, 1), 0), C.maxDt);
        phase += simDt;

        // beden alanı tek kareli itkidir: örnek kareden sonraki karede temizle
        inputAcc += dt;
        inputDt += dt;
        if (inputAcc >= 1 / I.hz) {
          sampleInputs(inputAcc === Infinity ? 0 : inputDt);
          inputAcc = 0;
          inputDt = 0;
        } else if (fieldPushed) {
          solver.setBodyField(null);
          fieldPushed = false;
        }

        // gökkuşağı modunda beden boyası da döner, aksi halde beyaz (renk gösterimde)
        const bc = rgbFor(phase * C.display.hueRate + 0.25, 1);
        solver.u.bodyColor.value.set(bc[0], bc[1], bc[2]);

        if (gpu && typeof ctx.renderer?.compute === 'function') {
          try {
            solver.step(ctx.renderer, simDt, buildSplats(dt, simDt), dt);
          } catch (err) {
            gpu = false; // bir kez uyar, kareyi düşürme
            console.warn('[sivi] compute başarısız, benzetim durdu:', err);
          }
        }
      },

      reset() {
        solver.reset();
      },

      stats: () => [
        { label: 'Izgara', value: `${gw}×${gh}` },
        { label: 'Beden', value: bodyOn ? 'algılandı' : 'yok' },
        { label: 'El', value: String(handSplats.length) },
      ],

      bounds() {
        const h = Math.max(num(p.boyut, C.defaults.boyut), 1e-6);
        return { w: h * aspectNow(), h };
      },

      dispose() {
        disposed = true;
        try {
          solver.dispose(ctx.renderer);
        } catch { /* renderer yok (test) */ }
        material.dispose();
        geometry.dispose();
        injector.update(null, null, 0, null);
      },
    };
    inst.setParams(p);
    return inst;
  },
};
