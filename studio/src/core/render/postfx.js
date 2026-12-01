// postfx.js: son işlem (bloom, anamorfik, iz, gren, blackFloor, hale sınırı). Eski PostFX'in portu (legacy/app/src/engine/postfx.js;
// kopya + uyarlama). ADR-0021 §5 A: platform katmanı, YALNIZ `needs: ['body']` düğümü açıkken devrede (çağıran index.js bunu
// `body.active && postfx.active` ile denetler; yoksa bu modül hiç oluşturulmaz, çıktı bayt bayt aynı). Sayılar `config.postfx`
// (eski değerler birebir); F8a'da arayüz ve proje kaydı yok.
//
// Sıra: program hedefi → postfx → güvenlik bileşimi. Güvenlik bileşimi (safety.js) son geçiştir ve tüm görüntüyü (son işlemin
// eklediği ışık dahil) yüz elipsinde kısar; kapatılamaz ve bu modülden bağımsızdır. Son işlem sonucu program hedefine geri
// yazılır, bileşim hedefi değişmez.
// Eski davranış (yüz/gövde oranı baseline'ı için): bloom/iz/anamorfik KAYNAĞI yüz elipsinde `faceK` ile kısılır (eski motorda gövde
// quad'ı zaten kısılmış rt'yi okurdu) ve son işlemin eklediği ışık ayrıca `faceK` ile çarpılır. `faceK` platformun yüz uniform'larından
// (safety.faceUniforms: world, dim, soft) SALT OKUNUR hesaplanır: yalnız azaltır, safety'ye yazılmaz, güvenlik bileşimi aynen sonra gelir.
//
// Zincir: afterImage (iz) → + bloom → + anamorfik → film greni. Hepsi three.js 0.181 TSL display node'ları.
// Siyah zemin: bloom/anamorfik ışığı gövde çevresine yayar; gren çarpımsal (siyah siyah kalır). Bloom'un uzak kuyruğu
// (köşeye kadar ~0.002) eklenen ışıktan `blackFloor` çıkarılarak kesilir. Ayrıca eklenen ışık silüet kenarından `haloRadius`'tan
// uzakta sıfıra iner (smoothstep, `haloFade` genişliğinde). Base ışığına dokunulmaz.

import * as THREE from 'three/webgpu';
import { texture, uv, uniform, vec2, vec4, max, smoothstep, float, length } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { anamorphic } from 'three/addons/tsl/display/AnamorphicNode.js';
import { afterImage } from 'three/addons/tsl/display/AfterImageNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';

/** En az bir son işlem açık mı. Saf. */
export function postfxActive(p) {
  return Boolean(p.bloom.enabled || p.anamorphic.enabled || p.afterImage.enabled || p.film.enabled);
}

/** Zincir derleme anahtarı: açma/kapama (ve örnek sayısı) değişince yeniden kurulur; şiddetler uniform. Saf. */
export function postfxKey(p) {
  return [p.bloom.enabled, p.anamorphic.enabled, p.afterImage.enabled, p.film.enabled, p.anamorphic.samples].join();
}

/**
 * @param {object} o
 * @param {object} o.config platform config (`postfx`)
 * @param {{ target: THREE.RenderTarget, width: number, height: number }} o.program program hedefi (giriş ve çıkış)
 * @param {{ projParts: (projUV: any) => { maskUV: any, inside: any }, outsideDist: (maskUV: any) => any }} o.body
 * @param {{ world: any, dim: any, soft: any }} [o.face] platform yüz uniform'ları (safety.faceUniforms; projektör uzayı elipsi);
 *   yoksa faceK = 1. Yalnız okunur.
 */
export function createPostfx({ config, program, body, face }) {
  /** Canlı ayar nesnesi (config donmuş; kopya). */
  const params = structuredClone(config.postfx);
  const post = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const pre = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }); // yüz bölgesi kısılmış kaynak
  const U = {
    aspect: uniform(16 / 9),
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
  // faceK: safety.js ile aynı elips ve geçiş (projektör uzayı; texel koordinatı uv() = v aşağı, y yukarı)
  let faceK = float(1);
  if (face) {
    const p = vec2(uv().x.mul(2).sub(1).mul(U.aspect), float(1).sub(uv().y.mul(2)));
    const fd = length(p.sub(face.world.xy).div(face.world.zw));
    faceK = float(1).sub(face.dim.mul(float(1).sub(smoothstep(1, float(1).add(face.soft), fd))));
  }
  const src0 = texture(program.target.texture); // uv() varsayılanı: RT'nin örnekleme koordinatı = projektör uv'si (v aşağı)
  const preMaterial = new THREE.NodeMaterial();
  preMaterial.name = 'PostFXPre';
  preMaterial.depthTest = false;
  preMaterial.depthWrite = false;
  preMaterial.fragmentNode = vec4(src0.rgb.mul(faceK), 1);
  const preQuad = new THREE.QuadMesh(preMaterial);
  const input = texture(pre.texture); // zincir girdisi (yüzde kısılmış)
  const parts = body.projParts(uv());
  const material = new THREE.NodeMaterial();
  material.name = 'PostFX';
  material.depthTest = false;
  material.depthWrite = false;
  const quad = new THREE.QuadMesh(material);
  // Geri yazma: post → program hedefi (güvenlik bileşimi program hedefini okur)
  const blitMaterial = new THREE.NodeMaterial();
  blitMaterial.name = 'PostFXBlit';
  blitMaterial.depthTest = false;
  blitMaterial.depthWrite = false;
  blitMaterial.fragmentNode = texture(post.texture);
  const blitQuad = new THREE.QuadMesh(blitMaterial);

  let key = '';
  let owned = []; // dispose edilecek pass node'ları
  let bloomNode = null;
  let sizeKey = '';
  let disposed = false;
  let builds = 0;

  function rebuild() {
    const p = params;
    const old = owned;
    owned = [];
    bloomNode = null;

    const base = input;
    let src = base;
    if (p.afterImage.enabled) {
      src = afterImage(base, U.damp);
      owned.push(src);
    }
    let out = src;
    if (p.bloom.enabled) {
      const b = bloom(src, p.bloom.strength, p.bloom.radius, p.bloom.threshold);
      bloomNode = b;
      owned.push(b);
      out = out.add(b);
    }
    if (p.anamorphic.enabled) {
      const a = anamorphic(src, U.anaThreshold, U.anaScale, p.anamorphic.samples);
      a.colorNode = U.anaColor;
      owned.push(a);
      out = out.add(vec4(a.rgb.mul(U.anaIntensity), 0));
    }
    if (p.film.enabled) out = film(out, U.filmIntensity);

    const { maskUV, inside } = parts;
    const b0 = base.rgb;
    // Hale sınırı: dış uzaklık haloRadius - haloFade'e kadar 1, haloRadius'ta 0. Dokuda 0 = gövde / sınırlama kapalı → 1.
    const haloK = float(1).sub(smoothstep(U.haloRadius.sub(U.haloFade), U.haloRadius, body.outsideDist(maskUV)));
    // b0: yüzde kısılmış kaynak (eski rt); eklenen = zincir çıktısı - b0. Sonuç = KISILMAMIŞ taban + eklenen (taban safety'de kısılır).
    const added = max(out.rgb.sub(b0).sub(U.blackFloor), 0).mul(faceK).mul(inside).mul(haloK);
    material.fragmentNode = vec4(src0.rgb.add(added), 1);
    material.needsUpdate = true;
    builds++;

    for (const n of old) n.dispose?.();
  }

  const api = {
    /** Canlı ayar nesnesi; değişince `apply()`. */
    params,

    /** En az bir son işlem açık mı (değilse geçiş atlanır). */
    get active() {
      return postfxActive(params);
    },

    /** Ayarlar değişince: şiddetler uniform (derleme yok); açma/kapama zinciri yeniden kurar. */
    apply() {
      const p = params;
      U.damp.value = p.afterImage.damp;
      U.anaIntensity.value = p.anamorphic.intensity;
      U.anaThreshold.value = p.anamorphic.threshold;
      U.anaScale.value = p.anamorphic.scale;
      U.anaColor.value.set(p.anamorphic.color);
      U.filmIntensity.value = p.film.intensity;
      const k = postfxKey(p);
      if (k !== key) {
        key = k;
        rebuild();
      }
      if (bloomNode) {
        bloomNode.strength.value = p.bloom.strength;
        bloomNode.radius.value = p.bloom.radius;
        bloomNode.threshold.value = p.bloom.threshold;
      }
    },

    /** Program hedefi boyutu değişince ara hedef. */
    setSize(w, h) {
      const k = `${w}x${h}`;
      if (k === sizeKey) return;
      sizeKey = k;
      post.setSize(w, h);
      pre.setSize(w, h);
      U.aspect.value = w / h;
    },

    /**
     * program hedefi → post → program hedefi. Çağıran: aktif canvas hedefi projektör penceresi olsun (pass'ler çizim tamponu
     * boyutunu kullanır; eski motorla aynı).
     */
    render(renderer) {
      renderer.setRenderTarget(pre);
      preQuad.render(renderer);
      renderer.setRenderTarget(post);
      quad.render(renderer);
      renderer.setRenderTarget(program.target);
      blitQuad.render(renderer);
      renderer.setRenderTarget(null);
    },

    /** Teşhis: zincir kurulum sayısı. */
    stats() {
      return { builds };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      for (const n of owned) n.dispose?.();
      owned = [];
      material.dispose();
      preMaterial.dispose();
      blitMaterial.dispose();
      post.dispose();
      pre.dispose();
    },
  };
  api.apply();
  return api;
}
