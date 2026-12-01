// glitch.js — dijital glitch: pmndrs/postprocessing GlitchEffect'in TSL/JS portu.
//
// Kaynak: https://github.com/pmndrs/postprocessing  src/effects/GlitchEffect.js + src/effects/glsl/glitch.frag
// Lisans: zlib — Copyright © 2015 Raoul van Rüschen (bkz. app/THIRD_PARTY.md). Kendisi staffantan/unityglitch'ten esinli.
//
// Uyarlama: ekran uv'si yerine MASKE uv'si bozulur (gövde bloklar hâlinde kayar / katlanır). perturbationMap (64×64
// nearest gürültü texture'ı) yerine aynı işi gören hücre gürültüsü (mx_cell_noise_float, 64 hücre) kullanılır.
// Kromatik ofset (pmndrs ChromaticAberrationEffect'e verilen offset) aynı formülle üretilir: (cos a, sin a) × r.

import * as THREE from 'three/webgpu';
import { uniform, vec2, float, clamp, ceil, select, mix, mx_cell_noise_float } from 'three/tsl';

const randomFloat = (lo, hi) => lo + Math.random() * (hi - lo);

/** GlitchMode karşılıkları: 'sporadic' (pmndrs SPORADIC), 'mild' (CONSTANT_MILD), 'wild' (CONSTANT_WILD), 'off' */
export class GlitchDriver {
  U = {
    active: uniform(0),
    random: uniform(1),
    seeds: uniform(new THREE.Vector2()),
    distortion: uniform(new THREE.Vector2()),
    columns: uniform(0.05),
    caOffset: uniform(new THREE.Vector2()), // kromatik ofset (uv birimi)
  };

  /**
   * @param {{mode:string, delay:number[], duration:number[], strength:number[], ratio:number, columns:number, amount:number}} p
   *   amount: genel çarpan (panel "Glitch gücü"), strength [zayıf, güçlü] buna çarpılır.
   */
  constructor(p) {
    this.p = p;
    this.time = 0;
    this.breakPoint = new THREE.Vector2(randomFloat(p.delay[0], p.delay[1]), randomFloat(p.duration[0], p.duration[1]));
    this.burst = 0; // tetiklenen güçlü glitch'in kalan süresi (s)
  }

  /** Space: güçlü glitch patlaması. */
  trigger(seconds) {
    this.burst = seconds;
  }

  get isActive() {
    return this.U.active.value > 0;
  }

  /** pmndrs GlitchEffect.update() — aynı durum makinesi, deltaTime saniye. */
  update(dt) {
    const p = this.p;
    const U = this.U;
    const sx = p.strength[0] * p.amount, sy = p.strength[1] * p.amount;
    U.columns.value = p.columns;
    let mode = p.mode;
    if (this.burst > 0) {
      this.burst -= dt;
      mode = 'wild';
    }

    let time = this.time;
    let active = false;
    let r = 0, a = 0, trigger = false;

    if (mode !== 'off') {
      if (mode === 'sporadic') {
        time += dt;
        trigger = time > this.breakPoint.x;
        if (time >= this.breakPoint.x + this.breakPoint.y) {
          this.breakPoint.set(randomFloat(p.delay[0], p.delay[1]), randomFloat(p.duration[0], p.duration[1]));
          time = 0;
        }
      }
      r = Math.random();
      U.random.value = r;
      if ((trigger && r > p.ratio) || mode === 'wild') {
        active = true;
        r *= sy * 0.03;
        a = randomFloat(-Math.PI, Math.PI);
        U.seeds.value.set(randomFloat(-sy, sy), randomFloat(-sy, sy));
        U.distortion.value.set(randomFloat(0, 1), randomFloat(0, 1));
      } else if (trigger || mode === 'mild') {
        active = true;
        r *= sx * 0.03;
        a = randomFloat(-Math.PI, Math.PI);
        U.seeds.value.set(randomFloat(-sx, sx), randomFloat(-sx, sx));
        U.distortion.value.set(randomFloat(0, 1), randomFloat(0, 1));
      }
      this.time = time;
    }
    if (active) U.caOffset.value.set(Math.cos(a), Math.sin(a)).multiplyScalar(r);
    else U.caOffset.value.set(0, 0);
    U.active.value = active ? 1 : 0;
  }

  /**
   * glitch.frag mainUv() — TSL. Glitch aktif değilse uv aynen döner.
   * @param {any} uvIn vec2 (0..1)
   * @param {number} cells gürültü hücre sayısı (pmndrs dtSize = 64)
   */
  uv(uvIn, cells = 64) {
    const { active, random, seeds, distortion, columns } = this.U;
    const one = float(1);
    // Yatay bant: v ekseninde dilim katlanır
    const inY = uvIn.y.lessThan(distortion.x.add(columns)).and(uvIn.y.greaterThan(distortion.x.sub(columns.mul(random))));
    const sx = clamp(ceil(seeds.x), 0, 1);
    const y1 = select(inY, sx.mul(one.sub(uvIn.y.add(distortion.y))).add(one.sub(sx).mul(distortion.y)), uvIn.y);
    // Dikey bant: u ekseninde dilim katlanır
    const inX = uvIn.x.lessThan(distortion.y.add(columns)).and(uvIn.x.greaterThan(distortion.y.sub(columns.mul(random))));
    const sy = clamp(ceil(seeds.y), 0, 1);
    const x1 = select(inX, sy.mul(distortion.x).add(one.sub(sy).mul(one.sub(uvIn.x.add(distortion.x)))), uvIn.x);
    const q = vec2(x1, y1);
    // perturbationMap.rg (nearest 64×64 gürültü) ≈ hücre gürültüsü
    const cell = q.mul(random).mul(random).mul(cells).floor();
    const normal = vec2(mx_cell_noise_float(cell), mx_cell_noise_float(cell.add(vec2(17.31, 43.7))));
    const g = q.add(normal.mul(seeds).mul(random.mul(0.2)));
    return mix(uvIn, g, active);
  }
}

/** Panel: Gelişmiş › Glitch satırları (dizi elemanları için aralık açıkça verilir). p = parametre yolu öneki. */
export const glitchAdvancedItems = (p = 'glitch') => [
  { key: `${p}.amount`, label: 'Güç', min: 0, max: 3, step: 0.01, format: 'x' },
  { key: `${p}.caBoost`, label: 'Renk kayması', min: 0, max: 5, step: 0.01, format: 'x' },
  { key: `${p}.delay.0`, label: 'Bekleme min', min: 0.1, max: 10, step: 0.1, format: 's' },
  { key: `${p}.delay.1`, label: 'Bekleme max', min: 0.1, max: 10, step: 0.1, format: 's' },
  { key: `${p}.duration.0`, label: 'Süre min', min: 0.05, max: 3, step: 0.05, format: 's' },
  { key: `${p}.duration.1`, label: 'Süre max', min: 0.05, max: 3, step: 0.05, format: 's' },
  { key: `${p}.strength.0`, label: 'Zayıf güç', min: 0, max: 2, step: 0.01 },
  { key: `${p}.strength.1`, label: 'Güçlü güç', min: 0, max: 2, step: 0.01 },
  { key: `${p}.ratio`, label: 'Güçlü eşiği', min: 0, max: 1, step: 0.01, format: 'pct' },
  { key: `${p}.columns`, label: 'Bant kalınlığı', min: 0.005, max: 0.3, step: 0.005 },
];

/**
 * Köprü (fromLegacyEffect) varsayılanları: diziler yaprak sayılır, oysa panel anahtarları `glitch.delay.0` biçiminde.
 * Dizi alanları {0: .., 1: ..} nesnesine açılır; böylece köprü `glitch.delay.0` / `glitch.delay.1` parametrelerini üretir.
 * Canlı params (create içinde) dizi olarak kalır; setPath('glitch.delay.0') dizinin elemanına yazar. (Yeni sözleşme uyarlaması.)
 */
export function bridgeDefaults(config) {
  const walk = (v) => {
    if (Array.isArray(v)) return Object.fromEntries(v.map((x, i) => [String(i), x]));
    if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(structuredClone(config));
}
