// particles.js — instanced parçacık sistemi (upstream petalParticles/dustParticles'tan uyarlandı).
// Ortografik dünya (ekran yüksekliği = 2 birim). Hareket: kenar normali boyunca "soyulma" (hız 0'dan yavaşça artar,
// peel) + sönüm (drag) + rüzgâr (parçacık başına, doğumda sabitlenir: ayar değişince uçanlar sıçramaz) + yükselme + perlin türbülans,
// 3D dönüş/bükülme upstream'deki gibi. kind: 'mesh' (petal.glb) | 'sprite' (dustParticle.png) | 'quad' (düz pul).
// Dünya = projektör uzayı (engine: dikeyde [-1,1]). Yüz koruma ve katman opaklığı platformun paylaşılan uniform'larından.

import * as THREE from 'three/webgpu';
import {
  attribute,
  uniform,
  positionLocal,
  normalLocal,
  texture,
  uv,
  vec2,
  vec3,
  float,
  clamp,
  smoothstep,
  step,
  exp,
  max,
  abs,
  pow,
  sin,
  cos,
  mat3,
  normalize,
  length,
  TWO_PI,
} from 'three/tsl';

const UNIFORM_KEYS = [
  'size', 'drag', 'peel', 'rise', 'turbScale', 'turbSpeed', 'turbAmp',
  'spinSpeed', 'spinAmp', 'bendAmount', 'bendSpeed', 'facingMin', 'popIn', 'fadeStart',
];
const DEAD_BIRTH = -1e6;

function rotX(a) {
  const c = cos(a), s = sin(a);
  return mat3(1, 0, 0, 0, c, s.negate(), 0, s, c);
}
function rotY(a) {
  const c = cos(a), s = sin(a);
  return mat3(c, 0, s, 0, 1, 0, s.negate(), 0, c);
}
function rotZ(a) {
  const c = cos(a), s = sin(a);
  return mat3(c, s.negate(), 0, s, c, 0, 0, 0, 1);
}

export class ParticleSystem {
  /**
   * @param {string} name sistem adı (petals | dust | flakes)
   * @param {object} params gommageConfig.particles[name] yapısı (referans olarak paylaşılır, panel buna bağlı)
   * @param {object} o
   * @param {THREE.Texture} o.perlinTexture
   * @param {THREE.BufferGeometry} [o.petalGeometry]  kind='mesh' için
   * @param {THREE.Texture} [o.spriteTexture]         kind='sprite' için
   * @param {import('three/tsl').UniformNode} o.uTime simülasyon saati (s)
   * @param {{noiseMin: Node, noiseMax: Node}} o.noise perlin remap uniform'ları (gövde efektiyle ortak)
   * @param {{world: Node, dim: Node, soft: Node}} o.face platformun yüz uniform'ları (dünya elipsi cx,cy,rx,ry)
   * @param {Node} o.layerOpacity katman opaklığı × açık/kapalı (platform)
   */
  constructor(name, params, { perlinTexture, petalGeometry, spriteTexture, uTime, noise, face, layerOpacity }) {
    this.name = name;
    this.params = params;
    const p = this.params;
    this.capacity = p.capacity;
    this.uTime = uTime;
    this.#accum = 0;
    this.#next = 0;

    const geo = p.kind === 'mesh' ? petalGeometry.clone() : new THREE.PlaneGeometry(1, 1);
    const n = this.capacity;
    this.spawn = new Float32Array(n * 2);
    this.bls = new Float32Array(n * 4).fill(0); // birth, life, seed, scale
    // vel.xy = kopma hızı, vel.zw = rüzgâr (WebGPU en fazla 8 vertex buffer → tek attribute'ta paketli)
    this.vel = new Float32Array(n * 4);
    this.col = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      this.bls[i * 4] = DEAD_BIRTH;
      this.bls[i * 4 + 1] = 1;
    }
    this.attrs = {
      aSpawn: new THREE.InstancedBufferAttribute(this.spawn, 2),
      aBLS: new THREE.InstancedBufferAttribute(this.bls, 4),
      aVel: new THREE.InstancedBufferAttribute(this.vel, 4),
      aColor: new THREE.InstancedBufferAttribute(this.col, 4),
    };
    for (const [k, a] of Object.entries(this.attrs)) {
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(k, a);
    }

    this.U = {
      noiseMin: noise.noiseMin,
      noiseMax: noise.noiseMax,
      // yüz elipsi dünya biriminde (cx, cy, rx, ry) + kısma (göz güvenliği) — platformdan, her karede güncel
      face: face.world,
      faceAmount: face.dim, // T7b: yerel ad değişti (K18 kaynak taraması); değer aynı
      faceSoft: face.soft,
    };
    this.layerOpacity = layerOpacity;
    for (const k of UNIFORM_KEYS) this.U[k] = uniform(p[k]);

    const material = this.#createMaterial(perlinTexture, spriteTexture);
    this.mesh = new THREE.InstancedMesh(geo, material, n);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.#colorTable = [];
    this.applyParams();
  }

  #accum;
  #next;
  /** Genel rüzgâr (dünya birimi/s, + sağa); efekt ayarlar, sistem windResponse ile ölçekler. */
  wind = 0;
  /** Temel ayar çarpanları: yoğunluk (rate/perBody) ve savrulma (kopma hızı). */
  rateMul = 1;
  speedMul = 1;
  #dirty = false;
  #colorTable;
  #tmpColor = new THREE.Color();

  applyParams() {
    const p = this.params;
    for (const k of UNIFORM_KEYS) this.U[k].value = p[k];
    // Ağırlıklı renk tablosu (lineer RGB).
    const total = p.colors.reduce((s, c) => s + c.weight, 0) || 1;
    let acc = 0;
    this.#colorTable = p.colors.map((c) => {
      acc += c.weight / total;
      this.#tmpColor.set(c.color);
      return { cdf: acc, r: this.#tmpColor.r, g: this.#tmpColor.g, b: this.#tmpColor.b, a: c.opacity };
    });
  }

  /** Tam çözünmenin `frac` kesri kadar parçacık hakkı biriktirir; dönen sayı kadar emit() çağrılmalı. */
  quota(frac) {
    return this.quotaCount(this.params.perBody * this.rateMul * frac);
  }

  /** Sürekli mod: dt saniyelik hak (rate/s). */
  quotaRate(dt) {
    return this.quotaCount(this.params.rate * this.rateMul * dt);
  }

  quotaCount(x) {
    this.#accum += x;
    const k = Math.floor(this.#accum);
    this.#accum -= k;
    return k;
  }

  /**
   * @param {number} x @param {number} y   dünya koordinatı
   * @param {number} nx @param {number} ny dışa bakan kenar normali (dünya, birim vektör; 0,0 = rastgele)
   * @param {number} now simülasyon saati
   * @param {number} [speedMul] hız çarpanı (gommage dizisinde daha savrulur)
   */
  emit(x, y, nx, ny, now, speedMul = 1) {
    const p = this.params;
    const i = this.#next;
    this.#next = (i + 1) % this.capacity;

    let dx = nx, dy = ny;
    const a = Math.random() * Math.PI * 2;
    dx = dx * (1 - p.randomness) + Math.cos(a) * p.randomness;
    dy = dy * (1 - p.randomness) + Math.sin(a) * p.randomness;
    const dl = Math.hypot(dx, dy) || 1;
    const speed = lerp(p.speedMin, p.speedMax, Math.random()) * speedMul * this.speedMul;

    this.spawn[i * 2] = x;
    this.spawn[i * 2 + 1] = y;
    this.bls[i * 4] = now;
    this.bls[i * 4 + 1] = lerp(p.lifeMin, p.lifeMax, Math.random());
    this.bls[i * 4 + 2] = Math.random();
    this.bls[i * 4 + 3] = lerp(p.scaleMin, p.scaleMax, Math.random());
    this.vel[i * 4] = (dx / dl) * speed;
    this.vel[i * 4 + 1] = (dy / dl) * speed;
    const gust = 1 + (Math.random() * 2 - 1) * p.windJitter;
    this.vel[i * 4 + 2] = (p.windX + this.wind * p.windResponse) * gust;
    this.vel[i * 4 + 3] = p.windY * gust;

    const r = Math.random();
    const c = this.#colorTable.find((e) => r <= e.cdf) ?? this.#colorTable[this.#colorTable.length - 1];
    this.col[i * 4] = c.r;
    this.col[i * 4 + 1] = c.g;
    this.col[i * 4 + 2] = c.b;
    this.col[i * 4 + 3] = c.a;
    this.#dirty = true;
  }

  /** Karede bir kez: değişen buffer'ları GPU'ya gönder. */
  flush() {
    if (!this.#dirty) return;
    for (const a of Object.values(this.attrs)) a.needsUpdate = true;
    this.#dirty = false;
  }

  clear() {
    for (let i = 0; i < this.capacity; i++) this.bls[i * 4] = DEAD_BIRTH;
    this.#accum = 0;
    this.#dirty = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }

  #createMaterial(perlinTexture, spriteTexture) {
    const U = this.U;
    const kind = this.params.kind;
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });

    const aSpawn = attribute('aSpawn', 'vec2');
    const aBLS = attribute('aBLS', 'vec4');
    const aVel4 = attribute('aVel', 'vec4');
    const aVel = aVel4.xy;
    const aWind = aVel4.zw;
    const aColor = attribute('aColor', 'vec4');
    const aBirth = aBLS.x;
    const aLife = aBLS.y;
    const aSeed = aBLS.z;
    const aScale = aBLS.w;

    const age = this.uTime.sub(aBirth);
    const li = clamp(age.div(aLife), 0, 1);
    const alive = step(age, aLife);

    // Türbülans (upstream): parçacığa özgü noktadan perlin, yaşla kayar. [-1,1]'e merkezlenmiş.
    const seedUv = vec2(aSeed.mul(123.4), aSeed.mul(567.8)); // tohum karması (sabit hash)
    const nUv = aSpawn.mul(U.turbScale).add(seedUv).add(vec2(age.mul(U.turbSpeed), age.mul(U.turbSpeed).mul(0.37)));
    const remap = (v) => clamp(v.sub(U.noiseMin).div(U.noiseMax.sub(U.noiseMin)), 0, 1).mul(2).sub(1);
    const tx = remap(texture(perlinTexture, nUv).x);
    const ty = remap(texture(perlinTexture, nUv.add(vec2(13.37, 7.77))).x);

    // Hareket: hız v(t) = vel·(1 - e^(-peel·t))·e^(-drag·t) → kenara yapışık başlar, yavaşça kopar, sonra süzülür.
    // Yer değiştirme = ∫v = vel·[(1-e^(-d·t))/d - (1-e^(-(d+p)·t))/(d+p)]
    const d = max(U.drag, 1e-3);
    const dp = d.add(U.peel);
    const burst = aVel.mul(
      float(1).sub(exp(d.negate().mul(age))).div(d).sub(float(1).sub(exp(dp.negate().mul(age))).div(dp))
    );
    // Rüzgâr/yükselme/dönüş de soyulmayla birlikte devreye girsin: rampalı zaman τ = t - (1-e^(-peel·t))/peel
    const pk = max(U.peel, 1e-3);
    const attach = float(1).sub(exp(pk.negate().mul(age))); // 0 → 1
    const tau = age.sub(attach.div(pk));
    const wind = aWind.mul(tau);
    const rise = vec2(0, U.rise.mul(tau));
    const swirl = vec2(tx, ty).mul(li).mul(U.turbAmp).mul(attach);
    const pos2 = aSpawn.add(burst).add(wind).add(rise).add(swirl);

    // Dönüş / bükülme
    const spin = tau.mul(U.spinSpeed).mul(U.spinAmp);
    const rx = aSeed.mul(1.13).fract().mul(TWO_PI).add(spin.mul(0.9).mul(tx.add(1.5)));
    const ry = aSeed.mul(2.17).fract().mul(TWO_PI).add(spin.mul(1.2).mul(ty.add(1.5)));
    const rz = aSeed.mul(3.31).fract().mul(TWO_PI).add(spin.mul(0.7).mul(tx.add(1.5)));
    let R = rotY(ry).mul(rotX(rx)).mul(rotZ(rz));
    let local = positionLocal;
    let nrm = normalLocal;
    if (kind === 'mesh') {
      // petal.glb XZ düzleminde; ortografik kameraya yüzünü dönsün diye XY'ye çevir + bük.
      const bend = pow(uv().y, 3).mul(U.bendAmount).mul(sin(age.mul(U.bendSpeed).mul(tx.add(1))));
      const B = rotX(bend).mul(rotX(float(Math.PI / 2)));
      local = B.mul(local);
      nrm = B.mul(nrm);
    }
    const scale = U.size.mul(aScale).mul(smoothstep(0, U.popIn, li)).mul(alive);
    const world = vec3(pos2, 0).add(R.mul(local).mul(scale));
    const facing = clamp(abs(normalize(R.mul(nrm)).z), U.facingMin, 1);
    const fade = float(1).sub(smoothstep(U.fadeStart, 1, li));

    material.positionNode = world;
    material.colorNode = aColor.rgb.mul(facing);
    const fd = length(pos2.sub(U.face.xy).div(U.face.zw));
    const faceK = float(1).sub(U.faceAmount.mul(float(1).sub(smoothstep(1, float(1).add(U.faceSoft), fd))));
    let opacity = aColor.a.mul(fade).mul(alive).mul(faceK).mul(this.layerOpacity);
    if (kind === 'sprite') opacity = opacity.mul(texture(spriteTexture, uv()).a);
    material.opacityNode = opacity;
    return material;
  }
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
