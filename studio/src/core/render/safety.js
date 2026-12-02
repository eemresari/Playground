// safety.js: güvenlik bileşimi (ADR-0006, ADR-0018 §4). Program hedefini projektör ve önizleme canvas'larına yazan
// SON geçiştir; yüz elipsinde ışığı kısar. Operatör bu geçişe, çıktı canvas'larına ya da clearColor'a erişemez.
//
// - Açma/kapama anahtarı YOKTUR. Yüz bulunmadığında kısma 0'dır (ışık olduğu gibi geçer).
// - Kısma config `safety.face.dim`'dir ve hiçbir yolla `dimMin` altına inemez (clampFaceDim).
// - Yüz kaynağı: `noFace` (yüz yok), test kancasının sentetik elips GİRDİSİ (createTestFaceSource) ve F8'de kamera
//   tabanlı kaynak (faceSource.js, ADR-0022). Hepsi aynı arayüzle: `current(outAspect)` → elips | null. Kaynak elipsle
//   birlikte isteğe bağlı `strength` (0..1, kaybolan yüzün sönmesi) verebilir; kısma = clampFaceDim(dim) × strength.
//   Kaynak dim/dimMin'e yazamaz (yalnız elips + strength döner); `strength` yalnız AZALTIR, config dim'i artıramaz.
// - Elips projektör uzayındadır (dünya birimi): dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı.
//   { cx, cy, rx, ry } — merkez ve yarıçaplar. ctx.face.world aynı değeri (x, y, rx, ry) taşır.
//
// - Karartma (F9 T35, F9-plan §1): projektör geçişinde SON çarpan `rgb × faceK × (1 − blackout)` → saf siyah. Durum tek boolean
//   (createBlackout); oturum durumudur: projeye/undo'ya/ayara yazılmaz, açılışta kapalı. Yalnız projektör hedefi karartılır
//   (`render(..., true)`); önizleme etkilenmez. Operatör ctx'ine (faceUniforms dahil) ve operatör dizinlerine açılmaz.
//
// Saf işlevler (clampFaceDim, faceDimFor, faceFactorAt, isEllipse) DOM/GPU'suz test edilir (U-SAFETY).

import * as THREE from 'three/webgpu';
import { texture, uv, vec2, vec4, float, uniform, length, smoothstep } from 'three/tsl';

// --- Saf mantık ------------------------------------------------------------------------------------

/** Kısma oranı: [dimMin, 1] aralığına kıstırılır. dimMin geçersizse (NaN) kısma tam (1) olur: güvenli taraf. */
export function clampFaceDim(dim, dimMin) {
  if (!Number.isFinite(dimMin)) return 1;
  const lo = Math.min(1, Math.max(0, dimMin));
  if (!Number.isFinite(dim)) return 1;
  return Math.min(1, Math.max(lo, dim));
}

/** Elips geçerli mi: sonlu merkez, pozitif sonlu yarıçaplar. */
export function isEllipse(e) {
  return (
    e != null &&
    typeof e === 'object' &&
    Number.isFinite(e.cx) &&
    Number.isFinite(e.cy) &&
    Number.isFinite(e.rx) &&
    Number.isFinite(e.ry) &&
    e.rx > 0 &&
    e.ry > 0
  );
}

/** Elipsin sönme çarpanı: yok ya da geçersizse 1 (güvenli taraf: tam kısma), aksi halde [0, 1]. */
export function strengthOf(ellipse) {
  const s = ellipse?.strength;
  return Number.isFinite(s) ? Math.min(1, Math.max(0, s)) : 1;
}

/**
 * O karede uygulanacak kısma: yüz yoksa 0, varsa config'teki dim (dimMin kıskacıyla) × elips `strength`'i.
 * Yalnız kaybolmuş yüzün sönmesi (ADR-0022: holdMs sonrası fadeStep) strength < 1 verir; canlı yüzde 1'dir.
 */
export function faceDimFor(ellipse, faceConfig) {
  return isEllipse(ellipse) ? clampFaceDim(faceConfig.dim, faceConfig.dimMin) * strengthOf(ellipse) : 0;
}

function smoothstepJS(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Shader'daki kısma çarpanının CPU karşılığı (test ve ölçüm için): ışık × bu değer.
 * Elips içinde 1 - dim, kenardan (1 + soft) katına kadar yumuşak geçiş, dışında 1.
 */
export function faceFactorAt(x, y, ellipse, dim, soft) {
  if (!isEllipse(ellipse) || !(dim > 0)) return 1;
  const d = Math.hypot((x - ellipse.cx) / ellipse.rx, (y - ellipse.cy) / ellipse.ry);
  return 1 - dim * (1 - smoothstepJS(1, 1 + soft, d));
}

/**
 * Karartma durumu (saf, DOM/GPU'suz): tek boolean + değişim abonelikleri. Açılışta kapalı.
 * `set(on)` / `toggle()` yeni durumu döndürür; geçersiz girdi `Boolean(on)` ile boolean'a çevrilir.
 * `subscribe(fn)`: fn(on: boolean) yalnız durum DEĞİŞTİĞİNDE çağrılır (hemen çağrılmaz); dönüş abonelikten çıkar.
 */
export function createBlackout() {
  let on = false;
  const listeners = new Set();
  const blackout = {
    get: () => on,
    set(v) {
      const next = Boolean(v);
      if (next === on) return on;
      on = next;
      for (const fn of [...listeners]) {
        try {
          fn(on);
        } catch (err) {
          console.error('[blackout] abone hatası', err);
        }
      }
      return on;
    },
    toggle: () => blackout.set(!on),
    subscribe(fn) {
      if (typeof fn !== 'function') throw new TypeError('blackout.subscribe: işlev bekleniyor.');
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
  return Object.freeze(blackout);
}

/** Yüz yok kaynağı (F5 varsayılanı). */
export const noFace = Object.freeze({ kind: 'none', current: () => null });

/** Test kancası kaynağı: yalnız sentetik elips GİRDİSİ üretir; kısmayı kapatamaz. */
export function createTestFaceSource() {
  let ellipse = null;
  return {
    kind: 'test',
    current: () => ellipse,
    /** @param {{cx:number, cy:number, rx:number, ry:number} | null} e */
    set(e) {
      if (e === null || e === undefined) ellipse = null;
      else if (isEllipse(e)) ellipse = Object.freeze({ cx: e.cx, cy: e.cy, rx: e.rx, ry: e.ry });
      else throw new TypeError('Geçersiz yüz elipsi: { cx, cy, rx, ry } sonlu, rx ve ry > 0 olmalı.');
    },
  };
}

// --- GPU: bileşim geçişi ----------------------------------------------------------------------------

/**
 * @param {object} o
 * @param {THREE.Texture} o.source program render hedefinin texture'ı
 * @param {{dim:number, dimMin:number, soft:number}} o.faceConfig config.safety.face
 */
export function createSafetyComposite({ source, faceConfig: given }) {
  // Kurulumdaki değerlerin kopyası: verilen nesne sonradan değiştirilse de kısma değişmez (config zaten donmuş).
  const faceConfig = Object.freeze({ dim: given.dim, dimMin: given.dimMin, soft: given.soft });
  // Operatöre ctx.face olarak açılan uniform'lar (yalnız okunur kullanım: spawn yasağı, ek yumuşak kısma).
  const U = {
    world: uniform(new THREE.Vector4(0, 0, 1, 1)), // x, y, rx, ry (projektör uzayı)
    dim: uniform(0),
    soft: uniform(faceConfig.soft),
    aspect: uniform(16 / 9),
  };
  // Karartma: operatöre AÇILMAZ (faceUniforms'ta yok). render() her çağrıda hedefe göre ayarlar (projektör: durum, önizleme: 0).
  const blackout = createBlackout();
  const B = uniform(0);

  // Render hedefi örneklenirken v aşağıdır (satır 0 = üst; legacy engine.js'te deneyle doğrulandı).
  const q = vec2(uv().x, float(1).sub(uv().y));
  const light = texture(source, q).rgb;
  // Pikselin projektör uzayındaki konumu
  const p = vec2(q.x.mul(2).sub(1).mul(U.aspect), float(1).sub(q.y.mul(2)));
  const fd = length(p.sub(U.world.xy).div(U.world.zw));
  const faceK = float(1).sub(U.dim.mul(float(1).sub(smoothstep(1, float(1).add(U.soft), fd))));

  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = vec4(light.mul(faceK).mul(float(1).sub(B)), 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;

  let source_ = noFace;

  return {
    /** Operatör bağlamı için (ADR-0018 §3 ctx.face). */
    faceUniforms: Object.freeze({ world: U.world, dim: U.dim, soft: U.soft }),

    get faceSource() {
      return source_;
    },
    /** Yüz kaynağını değiştirir (null → yüz yok). Kısmayı kapatmanın bir yolu yoktur. */
    setFaceSource(s) {
      source_ = s ?? noFace;
    },

    /** Kare başında: yüz elipsi ve kısma uniform'ları. */
    update(outAspect) {
      U.aspect.value = outAspect;
      U.soft.value = faceConfig.soft;
      const e = source_.current(outAspect);
      U.dim.value = faceDimFor(e, faceConfig);
      if (isEllipse(e)) U.world.value.set(e.cx, e.cy, e.rx, e.ry);
    },

    /** Karartma durumu (get/set/toggle/subscribe); render çekirdeği `api.blackout` olarak açar. */
    blackout,

    /** O anki kısma (ölçüm/test). */
    get dim() {
      return U.dim.value;
    },

    /**
     * Bileşimi o an seçili canvas hedefine çizer: içerik (outAspect) hedefe "contain" sığdırılır, kalan alan
     * clearColor (siyah). `toProjector` true ise karartma uygulanır (yalnız projektör; önizleme varsayılan false).
     */
    render(renderer, targetAspect, outAspect, toProjector = false) {
      B.value = toProjector && blackout.get() ? 1 : 0;
      camera.left = -targetAspect;
      camera.right = targetAspect;
      camera.updateProjectionMatrix();
      const s = outAspect > targetAspect ? targetAspect / outAspect : 1;
      quad.scale.set(outAspect * s, s, 1);
      renderer.render(scene, camera);
    },

    dispose() {
      quad.geometry.dispose();
      material.dispose();
    },
  };
}
