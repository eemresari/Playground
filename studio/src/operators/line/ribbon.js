// ribbon.js: Çizgi şeridinin saf yardımcıları (Node'da çalışır, GPU gerekmez).
// Şerit geometrisi yalnız (u, yan) taşır: position = (u ∈ [0,1], yan ∈ {-1,+1}, 0). Dalga ve kalınlık GPU'da
// (TSL positionNode, index.js); aşağıdaki `ribbonPoint` aynı formülün CPU aynasıdır (test ve doğrulama için).

import * as THREE from 'three/webgpu';

const TAU = Math.PI * 2;

/** Şerit köşe sayısı: dilim başına iki köşe, uçlar dahil (segments + 1) kesit. */
export const ribbonVertexCount = (segments) => 2 * (segments + 1);

/** Şerit üçgen indeksi sayısı. */
export const ribbonIndexCount = (segments) => 6 * segments;

/** Dilim sayısı geçerli mi (≥ 1 tamsayı)? Üç kesit uint16 sınırının çok altında. */
export function assertSegments(segments) {
  if (!Number.isInteger(segments) || segments < 1) throw new RangeError(`segments ≥ 1 tamsayı olmalı: ${segments}`);
}

/** @param {number} segments @returns {import('three/webgpu').BufferGeometry} */
export function createRibbonGeometry(segments) {
  assertSegments(segments);
  const n = segments + 1;
  const pos = new Float32Array(ribbonVertexCount(segments) * 3);
  for (let i = 0; i < n; i++) {
    const u = i / segments;
    pos.set([u, -1, 0], i * 6);
    pos.set([u, 1, 0], i * 6 + 3);
  }
  const idx = new Uint16Array(ribbonIndexCount(segments));
  for (let i = 0; i < segments; i++) {
    const a = 2 * i; // alt, üst; sonraki kesit c, d
    idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** Dalga genliğinin `waves` ile sönümü: waves 0 → 0 (düz), `flatBelow` ve üstü → 1; sürekli. */
export function waveGate(waves, flatBelow) {
  const t = Math.min(Math.max(waves / flatBelow, 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * Şerit köşesinin yerel konumu (GPU formülünün aynası). Çizgi yerelde x ekseninde, merkez orijinde.
 * @param {{ u: number, side: -1|1, length: number, thickness: number, amplitude: number, waves: number,
 *   phase: number, flatBelow: number }} p  phase: tur (0..1)
 * @returns {[number, number]}
 */
export function ribbonPoint({ u, side, length, thickness, amplitude, waves, phase, flatBelow }) {
  const a = amplitude * waveGate(waves, flatBelow);
  const ang = TAU * (waves * u + phase);
  const y = a * Math.sin(ang);
  const slope = (a * TAU * waves * Math.cos(ang)) / length; // dy/dx (dünya birimi)
  const inv = 1 / Math.hypot(slope, 1);
  const h = (side * thickness) / 2;
  return [(u - 0.5) * length - slope * inv * h, y + inv * h];
}

/** Faz ilerletme: tur cinsinden, [0,1) içinde. Ardışık fark = |speed|·dt (mod 1). */
export function advancePhase(phase, speed, dt) {
  const p = (phase + speed * dt) % 1;
  return p < 0 ? p + 1 : p;
}
