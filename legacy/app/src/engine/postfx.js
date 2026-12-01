// postfx.js — son işlem hattı: rt (tüm katmanların ışığı) → zincir → rtPost. Blit ve önizleme rtPost'u okur.
// Hiçbir son işlem açık değilse geçiş tamamen atlanır (maliyet 0, çıktı birebir eski hâli).
//
// Zincir: afterImage (iz) → + bloom → + anamorfik → film greni.
// Hepsi three.js 0.181'in hazır TSL node'ları (examples/jsm/tsl/display). Bloom yaklaşımı (scene + bloom(scene))
// Codrops "WebGPU Scanning Effect with Depth Maps" demosundaki post-processing.tsx ile aynı.
//
// Göz güvenliği: rt'deki gövde ışığı zaten yüzde kısılmış. Son işlemin EKLEDİĞİ ışık (bloom/anamorfik/iz/gren)
// yüze taşabileceği için yalnızca bu fark yeniden faceK ile çarpılır: final = base + max(out - base, 0) × faceK.
// Siyah zemin: bloom/anamorfik ışığı gövde çevresine yayar (projeksiyonda doğal hâle); gren çarpımsal → siyah siyah kalır.
// Bloom'un uzak kuyruğu (ekran köşesine kadar ~0.002) eklenen ışıktan blackFloor çıkarılarak kesilir. Ayrıca eklenen ışık
// silüet kenarından config.postfx.haloRadius'tan uzakta sıfıra iner (smoothstep, haloFade genişliğinde): gövde parlakken
// bloom'un geniş mip kuyruğu blackFloor'u aşıp uzak zemini (ekran köşelerini) aydınlatmasın. Base (b0) ışığına dokunulmaz.

import * as THREE from 'three/webgpu';
import { texture, uv, uniform, vec4, max, smoothstep, float } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { anamorphic } from 'three/addons/tsl/display/AnamorphicNode.js';
import { afterImage } from 'three/addons/tsl/display/AfterImageNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { config } from '../config.js';
import { clone } from './params.js';

/** Panel şeması (Stüdyo › Son İşlem). key = postfx.params içindeki yol. */
export const POSTFX_CONTROLS = [
  {
    title: 'Bloom',
    hint: 'Işığın etrafına neon parıltı.',
    items: [
      { key: 'bloom.enabled', type: 'toggle', label: 'Bloom' },
      { key: 'bloom.strength', label: 'Güç', min: 0, max: 3, step: 0.01, format: 'x' },
      { key: 'bloom.radius', label: 'Yayılma', min: 0, max: 1, step: 0.01, format: 'pct' },
      { key: 'bloom.threshold', label: 'Eşik', min: 0, max: 1, step: 0.01, format: 'pct' },
    ],
  },
  {
    title: 'Anamorfik',
    hint: 'Parlak yerlerden yatay ışık çizgileri.',
    items: [
      { key: 'anamorphic.enabled', type: 'toggle', label: 'Anamorfik' },
      { key: 'anamorphic.intensity', label: 'Güç', min: 0, max: 4, step: 0.01, format: 'x' },
      { key: 'anamorphic.scale', label: 'Uzunluk', min: 0.5, max: 10, step: 0.1 },
      { key: 'anamorphic.threshold', label: 'Eşik', min: 0, max: 1, step: 0.01, format: 'pct' },
      { key: 'anamorphic.color', type: 'color', label: 'Renk' },
    ],
  },
  {
    title: 'İz',
    hint: 'Hareket eden ışığın arkasında solan neon iz.',
    items: [
      { key: 'afterImage.enabled', type: 'toggle', label: 'İz bırakma' },
      { key: 'afterImage.damp', label: 'İz uzunluğu', min: 0.5, max: 0.98, step: 0.01, format: 'pct' },
    ],
  },
  {
    title: 'Gren',
    hint: 'Işıklı yerlere film/CRT greni (siyaha düşmez).',
    items: [
      { key: 'film.enabled', type: 'toggle', label: 'Film greni' },
      { key: 'film.intensity', label: 'Güç', min: 0, max: 1, step: 0.01, format: 'pct' },
    ],
  },
];

export class PostFX {
  /** Canlı ayar nesnesi (panel buna bağlı, sahne kaydına girer). */
  params = clone(config.postfx);
  rtPost = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

  #key = '';
  #owned = []; // dispose edilecek pass node'ları

  /**
   * @param {THREE.RenderTarget} rt projektör sahnesinin çizildiği hedef
   * @param {(projUV:any) => {maskUV:any, faceK:any, inside:any}} projParts projektör uv'si (v aşağı) → maske uv'si / yüz kısması / kamera kapsamı
   * @param {(maskUV:any) => any} outsideDist maske uv'si → silüet kenarına dış uzaklık (kare yüksekliği; gövdede ya da maskesizken 0)
   */
  constructor(rt, projParts, outsideDist) {
    this.input = texture(rt.texture); // uv() varsayılanı: rt'nin örnekleme koordinatı = projektör uv'si (v aşağı)
    this.parts = projParts(uv());
    this.outsideDist = outsideDist;
    this.U = {
      damp: uniform(0),
      anaIntensity: uniform(0),
      anaThreshold: uniform(0),
      anaScale: uniform(0),
      anaColor: uniform(new THREE.Color()),
      filmIntensity: uniform(0),
      blackFloor: uniform(config.postfx.blackFloor),
      haloRadius: uniform(config.postfx.haloRadius),
      haloFade: uniform(config.postfx.haloFade),
    };
    this.material = new THREE.NodeMaterial();
    this.material.name = 'PostFX';
    this.quad = new THREE.QuadMesh(this.material);
    this.apply();
  }

  /** En az bir son işlem açık mı (değilse geçiş atlanır). */
  get active() {
    const p = this.params;
    return p.bloom.enabled || p.anamorphic.enabled || p.afterImage.enabled || p.film.enabled;
  }

  /** Ayarlar değişince: şiddetler uniform (derleme yok); açma/kapama zinciri yeniden kurar. */
  apply() {
    const p = this.params;
    const U = this.U;
    U.damp.value = p.afterImage.damp;
    U.anaIntensity.value = p.anamorphic.intensity;
    U.anaThreshold.value = p.anamorphic.threshold;
    U.anaScale.value = p.anamorphic.scale;
    U.anaColor.value.set(p.anamorphic.color);
    U.filmIntensity.value = p.film.intensity;
    const key = [p.bloom.enabled, p.anamorphic.enabled, p.afterImage.enabled, p.film.enabled, p.anamorphic.samples].join();
    if (key !== this.#key) {
      this.#key = key;
      this.#rebuild();
    }
    if (this.bloomNode) {
      this.bloomNode.strength.value = p.bloom.strength;
      this.bloomNode.radius.value = p.bloom.radius;
      this.bloomNode.threshold.value = p.bloom.threshold;
    }
  }

  #rebuild() {
    const p = this.params;
    const U = this.U;
    const old = this.#owned;
    this.#owned = [];
    this.bloomNode = null;

    const base = this.input;
    let src = base;
    if (p.afterImage.enabled) {
      src = afterImage(base, U.damp);
      this.#owned.push(src);
    }
    let out = src;
    if (p.bloom.enabled) {
      const b = bloom(src, p.bloom.strength, p.bloom.radius, p.bloom.threshold);
      this.bloomNode = b;
      this.#owned.push(b);
      out = out.add(b);
    }
    if (p.anamorphic.enabled) {
      const a = anamorphic(src, U.anaThreshold, U.anaScale, p.anamorphic.samples);
      a.colorNode = U.anaColor;
      this.#owned.push(a);
      out = out.add(vec4(a.rgb.mul(U.anaIntensity), 0));
    }
    if (p.film.enabled) out = film(out, U.filmIntensity);

    const { maskUV, faceK, inside } = this.parts;
    const b0 = base.rgb;
    // Hale sınırı: dış uzaklık haloRadius - haloFade'e kadar 1, haloRadius'ta 0. Dokuda 0 = gövde / sınırlama kapalı → 1.
    const haloK = float(1).sub(smoothstep(U.haloRadius.sub(U.haloFade), U.haloRadius, this.outsideDist(maskUV)));
    const added = max(out.rgb.sub(b0).sub(U.blackFloor), 0).mul(faceK).mul(inside).mul(haloK);
    this.material.fragmentNode = vec4(b0.add(added), 1);
    this.material.needsUpdate = true;

    for (const n of old) n.dispose?.();
  }

  setSize(w, h) {
    this.rtPost.setSize(w, h);
  }

  /** rt → rtPost. Çağıran: aktif canvas hedefi projektör penceresi olsun (pass'ler çizim tamponu boyutunu kullanır). */
  render(renderer) {
    renderer.setRenderTarget(this.rtPost);
    this.quad.render(renderer);
    renderer.setRenderTarget(null);
  }

  get texture() {
    return this.rtPost.texture;
  }
}
