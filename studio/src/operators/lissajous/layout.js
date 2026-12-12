// lissajous/layout.js: Lissajous şeridinin saf yardımcıları (Node'da çalışır, three.js yok). Girdi NaN/Infinity olsa bile çıktı sonludur.
// Geometri yerelde, merkez orijinde; konum mesh'te uygulanır.

import { lissajousConfig as C } from './config.js';

const fin = (x, d = 0) => (Number.isFinite(x) ? x : d);
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

/** Şerit köşe sayısı: nokta başına 2 (sol/sağ kenar). */
export const lissajousVertexCount = (points) => 2 * points;

/** Üçgen indeksleri: ardışık nokta çiftleri arasında dörtgenler (köşe düzeni 2i, 2i+1). */
export function lissajousIndices(maxPoints) {
  const idx = new Uint32Array(Math.max(0, maxPoints - 1) * 6);
  for (let i = 0; i < maxPoints - 1; i++) {
    const a = 2 * i;
    idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6);
  }
  return idx;
}

/**
 * Mono dalgadan gecikmeli XY şeridi: nokta i -> (x, y) = (w[s0 + i], w[s0 + i + gecikme]) x kazanç x boyut/2; s0 en yeni
 * örnekleri kapsayacak biçimde seçilir (s0 = uzunluk - nokta - gecikme, ≥ 0; kaynak kısaysa indeks son örneğe kırpılır).
 * Örnekler [-1,1]'e kırpılır, NaN -> 0. Şerit yerel teğetin normalinde `kalinlik` genişliğindedir; dejenere teğette önceki normal korunur.
 * `nokta` [2, positions kapasitesi] ve ≤ maxPoints'e, `gecikme` [1, ∞) kırpılır.
 * @param {Float32Array} positions xyz, en az 2 x maxPoints x 3
 * @param {ArrayLike<number>|null} wave @param {{gecikme:number,nokta:number,kalinlik:number,kazanc:number,boyut:number,maxPoints?:number}} p
 * @returns {number} yazılan köşe sayısı (2 x nokta); kullanılmayan köşeler (0,0,0)
 */
export function fillLissajous(positions, wave, { gecikme, nokta, kalinlik, kazanc, boyut, maxPoints = C.maxPoints }) {
  const cap = Math.min(maxPoints, Math.floor(positions.length / 6));
  const n = clamp(Math.floor(fin(nokta, 2)), 2, Math.max(cap, 2));
  const delay = Math.max(1, Math.floor(fin(gecikme, 1)));
  const m = wave ? wave.length : 0;
  const scale = (Math.max(fin(boyut, 0), 0) / 2) * Math.max(fin(kazanc, 0), 0);
  const half = Math.max(fin(kalinlik, 0), 0) / 2;
  positions.fill(0);
  if (n > cap || m === 0) return 0;
  const s0 = Math.max(0, m - n - delay);
  const at = (k) => clamp(fin(wave[Math.min(Math.max(k, 0), m - 1)], 0), -1, 1);
  let nx = 0;
  let ny = 1; // önceki normal (dejenere teğet için)
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(i - 1, 0);
    const i1 = Math.min(i + 1, n - 1);
    const px = at(s0 + i) * scale;
    const py = at(s0 + i + delay) * scale;
    const tx = (at(s0 + i1) - at(s0 + i0)) * scale;
    const ty = (at(s0 + i1 + delay) - at(s0 + i0 + delay)) * scale;
    const len = Math.hypot(tx, ty);
    if (len > C.epsilon) {
      nx = -ty / len;
      ny = tx / len;
    }
    const o = 6 * i;
    positions[o] = px - nx * half;
    positions[o + 1] = py - ny * half;
    positions[o + 3] = px + nx * half;
    positions[o + 4] = py + ny * half;
  }
  return 2 * n;
}
