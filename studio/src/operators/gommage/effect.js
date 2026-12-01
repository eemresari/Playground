// KOPYA: legacy/app/src/effects/gommage/index.js (F8 T7b, ADR-0016/0018 §7). Davranış birebir; yalnız şu farklar var:
//  (1) uygulama içi varlıklar ctx.builtin sözleşmesiyle çıplak adla istenir ('petal.glb', 'dustParticle.png'; yol yok),
//  (2) builtin gltf her çağrıda yeni olduğundan dispose'da kaynak geometri/materyal bırakılır,
//  (3) particles.js'de yerel yeniden adlandırma: yüz kısma uniform'unun yerel adı faceAmount (K18 kaynak taraması),
//  (4) verifyNoise render hedefini kendisi kurmaz, platformdan `renderToFloat` alır (K18).
// Gommage — Clair Obscur: Expedition 33'teki "gommage" efekti: beden kenarlarından ufalanır, yapraklar ve toz
// rüzgârla savrulur. Sürekli mod (varsayılan) + Tetikle ile tam dizi (IDLE→GRADE→PITTING→DISSOLVE→CLOUD→GONE).

import * as THREE from 'three/webgpu';
import { uniform, uv, vec2, vec3, float, smoothstep } from 'three/tsl';
import { gommageConfig, palettes, outlineColors, ranges } from './config.js';
import { BodyEffect } from './bodyMaterial.js';
import { ParticleSystem } from './particles.js';
import { EdgeSampler } from './edgeSampler.js';
import { Sequencer } from './sequencer.js';
import thumbnail from './thumb.svg?raw';

const SYSTEMS = ['petals', 'dust', 'flakes'];
const HALO_RING = 12; // kontur hâlesi: çevre örnek sayısı (× 2 yarıçap); shader derleme sabiti
const PART_KEYS = [
  'rate', 'perBody', 'size', 'scaleMin', 'scaleMax', 'lifeMin', 'lifeMax', 'speedMin', 'speedMax',
  'randomness', 'peel', 'drag', 'windX', 'windY', 'windResponse', 'windJitter', 'rise', 'turbAmp', 'spinSpeed', 'spinAmp', 'fadeStart',
];

const particleGroup = (title, name) => ({
  title,
  items: [
    ...gommageConfig.particles[name].colors.flatMap((_, i) => [
      { key: `particles.${name}.colors.${i}.color`, label: `renk ${i + 1}` },
      { key: `particles.${name}.colors.${i}.weight`, label: '  oran', min: 0, max: 1, step: 0.01 },
      { key: `particles.${name}.colors.${i}.opacity`, label: '  opaklık', min: 0, max: 1, step: 0.01 },
    ]),
    ...PART_KEYS.map((k) => `particles.${name}.${k}`),
  ],
});

export default {
  id: 'gommage',
  name: 'Gommage',
  description: 'Beden kenarlarından ufalanır; yapraklar ve toz rüzgârla savrulur.',
  tags: ['parçacık', 'dizi', 'sürekli'],
  thumbnail,
  order: 10,
  ranges,
  defaults: () => structuredClone(gommageConfig),

  basic: [
    {
      type: 'segmented', key: 'cont.enabled', label: 'Mod',
      options: [{ label: 'Sürekli', value: true }, { label: 'Tek sefer', value: false }],
    },
    { key: 'density', label: 'Yaprak yoğunluğu', hint: 'Kenardan saniyede kopan yaprak, toz ve pul miktarı.', min: 0, max: 3, step: 0.05, format: 'x' },
    { key: 'cont.erosion', label: 'Ufalanma', hint: 'Kenardan içeri doğru ne kadar aşınsın.', min: -0.05, max: 0.4, step: 0.005 },
    { key: 'fling', label: 'Savrulma', hint: 'Yaprakların kopma hızı ve dağılması.', min: 0.2, max: 3, step: 0.05, format: 'x' },
    { key: 'wind', label: 'Rüzgâr ← →', hint: 'Eksi sola, artı sağa.', min: -0.4, max: 0.4, step: 0.005, format: 'signed' },
    { key: 'bodyLight', label: 'Gövde ışığı', hint: 'Bedenin kendisine düşen ışık. 0 = yalnızca parçacıklar.', min: 0, max: 1, step: 0.01, format: 'pct' },
    { key: 'tl.timeScale', label: 'Dizi hızı', hint: 'Tetiklenen gommage dizisinin ve parçacıkların zaman hızı.', min: 0.1, max: 4, step: 0.05, format: 'x' },
    {
      type: 'palette', key: 'palette', label: 'Renk paleti',
      options: Object.entries(palettes).map(([value, p]) => ({ value, label: p.label, colors: p.colors })),
    },
    {
      type: 'group', title: 'Kontur', meta: 'beden sınırı',
      items: [
        { type: 'toggle', key: 'outline.enabled', label: 'Konturu aç', hint: 'Beden sınırını ışıkla belirginleştirir; beden zeminden ayrışır.' },
        { key: 'outline.strength', label: 'Parlaklık', min: 0, max: 2, step: 0.01, format: 'pct' },
        { key: 'outline.width', label: 'Çizgi kalınlığı', hint: 'Kenardan içeri keskin çizgi.', min: 0.001, max: 0.06, step: 0.001, format: 'pct' },
        { key: 'outline.halo', label: 'Dış hâle', hint: 'Kenardan dışa yumuşak ışık; "ekrandan çıkma" hissini verir. 0 = sadece çizgi.', min: 0, max: 2, step: 0.01, format: 'pct' },
        { key: 'outline.haloWidth', label: 'Hâle genişliği', min: 0.002, max: 0.12, step: 0.001, format: 'pct' },
        { type: 'swatch', key: 'outline.color', label: 'Kontur rengi', options: outlineColors },
      ],
    },
  ],

  advanced: [
    { title: 'Sürekli mod', items: ['cont.grade', 'cont.pitting', 'cont.driftX', 'cont.driftY'] },
    { title: 'Işık', items: ['fx.intensity', 'fx.idleColor', 'fx.coldColor', 'fx.breathAmp', 'fx.breathScale', 'fx.breathSpeed'] },
    { title: 'Gürültü', items: ['fx.noiseMin', 'fx.noiseMax', 'fx.octAngle', 'fx.octScale'] },
    { title: 'Pitting', items: ['fx.pitScale', 'fx.pitAmount'] },
    { title: 'Çözünme', items: ['fx.edgeWeight', 'fx.disScale', 'fx.dirWeight', 'fx.dirAngle', 'fx.edgeWidth'] },
    { title: 'Kenar pulları', items: ['fx.flakeColor', 'fx.flakeScale', 'fx.flakeThresh'] },
    { title: 'Spawn', items: ['edge.edgeBand', 'edge.outsetPx', 'edge.patchiness', 'edge.spawnBand', 'edge.tries'] },
    particleGroup('Yapraklar', 'petals'),
    particleGroup('Toz', 'dust'),
    particleGroup('Pullar', 'flakes'),
    {
      title: 'Zaman çizelgesi (s)',
      items: Object.keys(gommageConfig.tl).filter((k) => k !== 'timeScale').map((k) => `tl.${k}`),
    },
  ],

  async create(ctx) {
    const params = structuredClone(gommageConfig);
    const [gltf, dustTexture] = await Promise.all([ctx.loadGLTF('petal.glb'), ctx.loadTexture('dustParticle.png')]);
    const petalGeometry = gltf.scene.getObjectByName('PetalV2').geometry;

    const body = new BodyEffect(params.fx);
    const uBodyLight = uniform(params.bodyLight);
    const N = ctx.nodes;
    const built = body.build({
      maskUV: N.maskUV, maskTexNode: N.maskTex, distTexNode: N.distTex, maskLo: N.maskLo, maskHi: N.maskHi,
      perlinTexture: ctx.perlinTexture,
    });

    // Kontur: içte keskin çizgi (kenara uzaklık < width) + dışta hâle (çevredeki gövde oranı, gövdenin dışında).
    const O = {
      strength: uniform(0), // kapalıyken 0
      width: uniform(0.01),
      halo: uniform(0),
      haloWidth: uniform(0.03),
      color: uniform(new THREE.Color()),
      distScale: uniform(1), // normalize uzaklık → kare yüksekliği birimi (CPU'dan)
    };
    const one = float(1);
    const bodyAt = (q) => smoothstep(N.maskLo, N.maskHi, N.maskTex.sample(q).r);
    let acc = float(0);
    for (let i = 0; i < HALO_RING; i++) {
      const a = (i / HALO_RING) * Math.PI * 2;
      for (const f of [0.5, 1]) {
        const off = vec2(Math.cos(a) * f, Math.sin(a) * f).mul(vec2(O.haloWidth.div(N.camAspect), O.haloWidth));
        acc = acc.add(bodyAt(N.maskUV.add(off)));
      }
    }
    const halo = acc.div(HALO_RING * 2).mul(one.sub(N.mask)).mul(O.halo);
    const rim = N.mask.mul(one.sub(smoothstep(0, O.width, N.distTex.sample(N.maskUV).r.mul(O.distScale))));
    const outlineLight = O.color.mul(rim.add(halo)).mul(O.strength);

    // Simülasyon saati: timeScale ile yavaşlatılabilir, parçacık doğum zamanları buna göre.
    let simTime = 0;
    const uTime = uniform(0);
    const systems = SYSTEMS.map(
      (name) =>
        new ParticleSystem(name, params.particles[name], {
          perlinTexture: ctx.perlinTexture, petalGeometry, spriteTexture: dustTexture, uTime,
          noise: { noiseMin: body.U.noiseMin, noiseMax: body.U.noiseMax },
          face: ctx.faceU,
          layerOpacity: ctx.layerOpacity,
        })
    );
    const sampler = new EdgeSampler(params.edge, ctx.perlinCPU, ctx.store, body, ctx.dist, ctx.maskThreshold);

    let prevProgress = -1;
    let emitted = 0;
    const seq = new Sequencer(params.tl, params.cont, {
      onTrigger: () => {
        // Sürekli moddaki yapraklar uçmaya devam etsin. Zaten ufalanmış bant "yeni çözülmüş" sayılmasın.
        prevProgress = seq.cont.enabled ? seq.cont.erosion : -1;
        emitted = 0;
      },
      onReset: () => {
        body.reseed();
        systems.forEach((s) => s.clear());
        prevProgress = -1;
        emitted = 0;
      },
    });

    // --- Spawn: çözünme cephesinden / silüet sınırından ------------------------------------------
    const wp = { x: 0, y: 0 };
    const nrm = { x: 0, y: 0 };
    const snapped = { u: 0, v: 0 };
    let spawnMs = 0, spawnFrames = 0;

    /**
     * Sürekli mod: ufalanmış kenar bandından saniyede rate kadar (sınıra yapışık).
     * Dizi: bu karede çözülen alan kadar (perBody × kesir).
     */
    function spawnFromFront(progress, continuous, simDt, camAspect) {
      const t0 = performance.now();
      let frac = 0;
      if (continuous) sampler.sampleBand(progress);
      else frac = sampler.sample(prevProgress, progress);
      prevProgress = progress;
      const n = sampler.hitCount;
      if (n > 0) {
        const E = params.edge;
        for (const s of systems) {
          const k = continuous ? s.quotaRate(simDt) : s.quota(frac);
          const speedMul = continuous ? 1 : params.tl.speedBoost;
          for (let j = 0; j < k; j++) {
            const h = (Math.random() * n) | 0;
            let u = sampler.hits[h * 2], v = sampler.hits[h * 2 + 1];
            ctx.dist.outward(u, v, camAspect, nrm);
            if (continuous) {
              // Sürekli mod: yaprak tam silüet çizgisinden kopsun.
              if (!(nrm.x || nrm.y) || !ctx.snapToEdge(u, v, nrm, camAspect, E.outsetPx, E.snapMaxPx, snapped)) continue;
              u = snapped.u;
              v = snapped.v;
            }
            if (ctx.faceContains(u, v)) continue; // yüzden doğmasın (göz güvenliği)
            if (!ctx.maskToWorld(u, v, wp)) continue;
            ctx.maskDirToWorld(u, v, nrm, camAspect, wp, nrm);
            s.emit(wp.x, wp.y, nrm.x, nrm.y, simTime, speedMul);
            emitted++;
          }
        }
      }
      for (const s of systems) s.flush();
      spawnMs += performance.now() - t0;
      spawnFrames++;
    }

    let lastPalette = null;
    let lastV = seq.values;
    const self = {
      params,
      light: built.light.mul(uBodyLight).add(outlineLight),
      objects: systems.map((s) => s.mesh),

      applyParams() {
        if (params.palette !== lastPalette && palettes[params.palette]) {
          // Palet değişince yaprak renkleri yazılır; Gelişmiş'te tek tek düzenlenen renkler sonraki palet seçimine kadar kalır.
          if (lastPalette !== null) palettes[params.palette].colors.forEach((c, i) => (params.particles.petals.colors[i].color = c));
          lastPalette = params.palette;
        }
        body.applyParams();
        uBodyLight.value = params.bodyLight;
        const o = params.outline;
        O.strength.value = o.enabled ? o.strength : 0;
        O.width.value = o.width;
        O.halo.value = o.halo;
        O.haloWidth.value = o.haloWidth;
        O.color.value.set(o.color);
        for (const s of systems) {
          s.wind = params.wind;
          s.rateMul = params.density;
          s.speedMul = params.fling;
          s.applyParams();
        }
      },

      update({ dt, camAspect }) {
        const sdt = dt * params.tl.timeScale;
        simTime += sdt;
        uTime.value = simTime;
        O.distScale.value = ctx.dist.scale || 1;
        const v = (lastV = seq.update(dt, params.fx.edgeWidth));
        body.U.grade.value = v.grade;
        body.U.pitting.value = v.pitting;
        body.U.progress.value = v.progress;
        body.updateBody(ctx.store.bbox, camAspect);
        if (v.continuous) {
          // Ufalanma deseni kaysın → kenar sürekli başka yerden kopar (CPU örnekleyici aynı uniform'u okur).
          body.U.seedDis.value.x += params.cont.driftX * sdt;
          body.U.seedDis.value.y += params.cont.driftY * sdt;
        }
        spawnFromFront(v.progress, v.continuous, sdt, camAspect);
      },

      trigger: () => seq.trigger(),
      reset: () => seq.reset(),

      phase() {
        if (!seq.running) return seq.state;
        return `${seq.state}  t=${seq.t.toFixed(1)}s  ilerleme ${(lastV.dissolve * 100).toFixed(0)}%`;
      },

      stats() {
        const ms = spawnFrames ? spawnMs / spawnFrames : 0;
        spawnMs = spawnFrames = 0;
        return [
          { label: 'Spawn', value: `${ms.toFixed(2)} ms`, sub: `cephe ${sampler.hitCount} nokta` },
          { label: 'Doğan', value: String(emitted), sub: seq.state },
        ];
      },

      dispose() {
        systems.forEach((s) => s.dispose());
        dustTexture.dispose();
        gltf.scene.traverse((o) => {
          o.geometry?.dispose?.();
          o.material?.dispose?.();
        });
      },

      /**
       * Geliştirme (K6, plan T9a test.operators.verify): GPU dN'sini CPU (EdgeSampler.dN) ile karşılaştırır.
       * Render hedefi operatörde değil platformdadır (K18: operatör kaynakları render hedefine dokunmaz); bu yüzden
       * platform `renderToFloat(colorNode, width, height) => Promise<Float32Array>` verir (RGBA float, satır sırası
       * belirsiz: iki yönelim de denenir). Küçük hata (~1e-4) = eşleşme; `maxErr` iki yönelimin küçüğüdür.
       */
      async verifyNoise(renderToFloat) {
        const W = 160, H = 90;
        const maskUV = vec2(uv().x, float(1).sub(uv().y));
        const nodes = body.build({
          maskUV, maskTexNode: N.maskTex, distTexNode: N.distTex, maskLo: N.maskLo, maskHi: N.maskHi, perlinTexture: ctx.perlinTexture,
        });
        // CPU değerleri render ile AYNI anda: okuma async; beklerken sürekli modda seedDis kayar (drift).
        const read = renderToFloat(vec3(nodes.dN), W, H);
        const top = new Float32Array(W * H), bottom = new Float32Array(W * H);
        for (let j = 0; j < H; j++) {
          for (let i = 0; i < W; i++) {
            const u = (i + 0.5) / W;
            top[j * W + i] = sampler.dN(u, (j + 0.5) / H); // satır 0 = üst
            bottom[j * W + i] = sampler.dN(u, 1 - (j + 0.5) / H); // satır 0 = alt
          }
        }
        const px = await read;
        let errA = 0, errB = 0;
        for (let k = 0; k < W * H; k++) {
          errA = Math.max(errA, Math.abs(px[k * 4] - top[k]));
          errB = Math.max(errB, Math.abs(px[k * 4] - bottom[k]));
        }
        return { maxErrRow0Top: errA, maxErrRow0Bottom: errB, maxErr: Math.min(errA, errB) };
      },
    };
    return self;
  },
};
