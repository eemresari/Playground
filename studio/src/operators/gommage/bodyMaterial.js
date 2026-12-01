// bodyMaterial.js — TSL gövde efekti: grade + pitting + dissolve + edge flakes.
// Tüm hesap maske uzayında yapılır (u sağa, v aşağı, [0,1]); gürültü uzayı p = maskUV * (aspect, 1).
// EdgeSampler aynı formülü CPU'da kullanır: noise(), seed ofsetleri ve grad tanımı birebir aynı kalmalı
// (doğrulama: geliştirmede konsolda gommage.verifyNoise()).
// Maske eşiği ve yüz koruma platformda (engine/compose): burada maske ile çarpılır, yüz kısması platformda uygulanır.

import * as THREE from 'three/webgpu';
import { texture, uniform, vec2, float, clamp, step, smoothstep, mix, abs, dot, time } from 'three/tsl';

const COLOR_KEYS = ['idleColor', 'coldColor', 'flakeColor'];
const DERIVED = ['dirAngle', 'octAngle']; // vektöre/cos-sin'e çevrilir

export class BodyEffect {
  /**
   * @param {object} params Panelin bağlandığı düz parametreler (gommageConfig.fx yapısı; referans olarak paylaşılır).
   */
  constructor(params) {
    this.params = params;
    this.U = {
      // sequencer'dan
      grade: uniform(0),
      pitting: uniform(0),
      progress: uniform(-1),
      // seed ofsetleri (her tetiklemede yenilenir)
      seedPit: uniform(new THREE.Vector2()),
      seedDis: uniform(new THREE.Vector2()),
      seedFlake: uniform(new THREE.Vector2()),
      // gövde geometrisi (CPU'dan)
      camAspect: uniform(16 / 9),
      dir: uniform(new THREE.Vector2(0, 1)),
      gradMin: uniform(0),
      gradRange: uniform(1),
      // ikinci oktav (octAngle/octScale'den)
      octCos: uniform(1),
      octSin: uniform(0),
    };
    for (const [k, v] of Object.entries(params)) {
      if (DERIVED.includes(k)) continue;
      this.U[k] = uniform(COLOR_KEYS.includes(k) ? new THREE.Color(v) : v);
    }
    this.applyParams();
    this.reseed();
  }

  applyParams() {
    const p = this.params;
    for (const k of Object.keys(p)) {
      if (DERIVED.includes(k)) continue;
      if (COLOR_KEYS.includes(k)) this.U[k].value.set(p[k]);
      else this.U[k].value = p[k];
    }
    const a = THREE.MathUtils.degToRad(p.dirAngle);
    this.U.dir.value.set(Math.cos(a), Math.sin(a));
    const o = THREE.MathUtils.degToRad(p.octAngle);
    this.U.octCos.value = Math.cos(o);
    this.U.octSin.value = Math.sin(o);
  }

  reseed() {
    for (const k of ['seedPit', 'seedDis', 'seedFlake']) this.U[k].value.set(Math.random(), Math.random());
  }

  /**
   * Yön gradyanını gövde sınır kutusuna göre normalize eder (cephe 0→1'de tüm gövdeyi süpürsün).
   * @param {{empty:boolean,x0:number,y0:number,x1:number,y1:number}} bbox maske uzayında
   */
  updateBody(bbox, camAspect) {
    const U = this.U;
    U.camAspect.value = camAspect;
    const b = bbox.empty ? { x0: 0, y0: 0, x1: 1, y1: 1 } : bbox;
    const d = U.dir.value;
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of [b.x0, b.x1]) {
      for (const y of [b.y0, b.y1]) {
        const v = x * camAspect * d.x + y * d.y;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
    U.gradMin.value = lo;
    U.gradRange.value = Math.max(hi - lo, 1e-4);
  }

  /**
   * @param {object} o
   * @param {import('three/tsl').Node} o.maskUV       maske uzayında UV (v aşağı)
   * @param {import('three/tsl').Node} o.maskTexNode  platformun paylaşılan maske texture düğümü (.sample ile)
   * @param {import('three/tsl').Node} o.distTexNode  platformun paylaşılan uzaklık alanı düğümü
   * @param {import('three/tsl').Node} o.maskLo @param {import('three/tsl').Node} o.maskHi  platform eşiği
   * @param {THREE.Texture} o.perlinTexture
   * @returns {{ light: Node, dN: Node }}
   */
  build({ maskUV, maskTexNode, distTexNode, maskLo, maskHi, perlinTexture }) {
    const U = this.U;
    const one = float(1);
    const p = maskUV.mul(vec2(U.camAspect, 1));
    const noise = (q) => clamp(texture(perlinTexture, q).x.sub(U.noiseMin).div(U.noiseMax.sub(U.noiseMin)), 0, 1);
    // Yüksek frekans için: döndürülmüş + ölçeklenmiş ikinci örnekle ortalama → texture tekrarı görünmez.
    const noise2 = (q) => {
      const r = vec2(q.x.mul(U.octCos).sub(q.y.mul(U.octSin)), q.x.mul(U.octSin).add(q.y.mul(U.octCos)));
      return noise(q).add(noise(r.mul(U.octScale))).mul(0.5);
    };

    const m = smoothstep(maskLo, maskHi, maskTexNode.sample(maskUV).r);

    // Işık: ılık → soğuk; IDLE'da hafif nefes alan gürültü (grade arttıkça söner).
    const drift = vec2(time.mul(U.breathSpeed), 0);
    const breath = one.add(noise(p.mul(U.breathScale).add(drift)).sub(0.5).mul(U.breathAmp).mul(one.sub(U.grade)));
    const light = mix(U.idleColor, U.coldColor, U.grade).mul(U.intensity).mul(breath);

    // Pitting: yüksek frekanslı koyu benekler.
    const pits = step(one.sub(U.pitting.mul(U.pitAmount)), noise2(p.mul(U.pitScale).add(U.seedPit)));

    // Dissolve: kenardan içe. dist = kenara uzaklık (0 kenar, 1 en iç), gürültüyle düzensizleşir;
    // isteğe bağlı yön gradyanı (dirWeight) ile bir taraf öne alınabilir.
    const grad = clamp(dot(p, U.dir).sub(U.gradMin).div(U.gradRange), 0, 1);
    const base = mix(noise(p.mul(U.disScale).add(U.seedDis)), distTexNode.sample(maskUV).r, U.edgeWeight);
    const dN = mix(base, grad, U.dirWeight);
    const alive = step(U.progress, dN);

    // Edge flakes: cephe bandında açık renkli pullar.
    const edge = one.sub(smoothstep(0, U.edgeWidth, abs(dN.sub(U.progress))));
    const flakes = edge.mul(step(U.flakeThresh, noise2(p.mul(U.flakeScale).add(U.seedFlake))));

    const body = light.mul(alive).mul(one.sub(pits));
    const lightOut = mix(body, U.flakeColor.mul(U.intensity), flakes).mul(m);
    return { light: lightOut, dN };
  }
}
