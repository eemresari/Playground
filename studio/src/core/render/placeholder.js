// placeholder.js: eksik, hatalı ya da boş varlıklı düğümün yer tutucusu (ADR-0020 §10): düğüm kutusunda ince çerçeve +
// iki köşegen. Şerit geometri (6 dörtgen, dizinsiz 36 köşe) + MeshBasicNodeMaterial; opaklık × ctx.opacity.
// Her şerit kutunun İÇİNDE kalır (köşegen uçları çizgi kalınlığı kadar içeride): yer tutucu kutu dışına taşmaz (K36).
// Renk ve kalınlık config.assets.placeholder'dan (dünya birimi). Zemine ışık yok, clearColor'a dokunulmaz.

import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';

const QUADS = 6;
const VERTS = QUADS * 6;

/** Köşeleri (a, b, c, d; saat yönü tersine) iki üçgen olarak `out`'a `i` dörtgen indeksinde yazar. */
function quad(out, i, a, b, c, d) {
  const o = i * 18;
  const v = [a, b, c, a, c, d];
  for (let k = 0; k < 6; k++) {
    out[o + k * 3] = v[k][0];
    out[o + k * 3 + 1] = v[k][1];
    out[o + k * 3 + 2] = 0;
  }
}

/** Eksen hizalı dikdörtgen [x0,x1]×[y0,y1]. */
function rect(out, i, x0, y0, x1, y1) {
  quad(out, i, [x0, y0], [x1, y0], [x1, y1], [x0, y1]);
}

/** (x0,y0)→(x1,y1) doğrusu boyunca `w` genişliğinde şerit. */
function strip(out, i, x0, y0, x1, y1, w) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (w / 2);
  const ny = (dx / len) * (w / 2);
  quad(out, i, [x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]);
}

/**
 * Yer tutucu konumlarını yazar (merkez orijinde, z = 0).
 * @param {Float32Array} out VERTS*3
 */
export function writePlaceholder(out, width, height, lineWidth) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const lw = Math.max(0, Math.min(Number(lineWidth) || 0, w / 4, h / 4));
  const x0 = -w / 2;
  const x1 = w / 2;
  const y0 = -h / 2;
  const y1 = h / 2;
  rect(out, 0, x0, y1 - lw, x1, y1); // üst
  rect(out, 1, x0, y0, x1, y0 + lw); // alt
  rect(out, 2, x0, y0 + lw, x0 + lw, y1 - lw); // sol
  rect(out, 3, x1 - lw, y0 + lw, x1, y1 - lw); // sağ
  // Köşegenler: uçlar lw içeride; şerit yarı genişliği lw/2 < lw → kutu dışına taşmaz
  strip(out, 4, x0 + lw, y0 + lw, x1 - lw, y1 - lw, lw);
  strip(out, 5, x0 + lw, y1 - lw, x1 - lw, y0 + lw, lw);
  return out;
}

/**
 * @param {object} o
 * @param {number} o.width dünya birimi
 * @param {number} o.height dünya birimi
 * @param {{ color: string, lineWidth: number }} o.config config.assets.placeholder
 * @param {import('three/tsl').ShaderNodeObject<any>} [o.opacity] ctx.opacity (TSL uniform)
 * @returns {import('three').Mesh & { setSize(width: number, height: number): void, dispose(): void }}
 */
export function createPlaceholder({ width, height, config, opacity }) {
  const positions = new Float32Array(VERTS * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const material = new MeshBasicNodeMaterial({
    color: new Color(config.color),
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  if (opacity) material.opacityNode = opacity;
  const mesh = new Mesh(geometry, material);
  mesh.name = 'yer-tutucu';
  mesh.userData.placeholder = true;
  let disposed = false;

  /** Kutu boyutu değişince geometri yerinde güncellenir (yeni nesne yok). */
  mesh.setSize = (w, h) => {
    writePlaceholder(positions, w, h, config.lineWidth);
    geometry.attributes.position.needsUpdate = true;
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
  };
  /** Geometri ve materyali bırakır, sahneden çıkarır (iki kez çağrılabilir). */
  mesh.dispose = () => {
    if (disposed) return;
    disposed = true;
    mesh.removeFromParent();
    geometry.dispose();
    material.dispose();
  };
  mesh.setSize(width, height);
  return mesh;
}
