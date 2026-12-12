// slitScanFx: Slit-scan (kind: 'fx', siyah sınıfı 'halo', feedback: true). Ekranda ince bir şerit girdiyi canlı gösterir; şerit dışı, önceki karenin
// şeritten UZAĞA her karede `hiz` TAM piksel kaymışı × sönümdür: şeridin geçmişi bir akış olarak ekrana yayılır. Halo koruması (platform)
// şerit dışında da girdiyi taban olarak bırakır; iz yalnız girdiden parlaksa görünür. 120 Hz'de `hiz` 1-2 en az 1 px/kare olduğu için 60 Hz'in
// iki katı hızda akar (tam piksel kısıtı; sönüm yine dt'den bağımsız).
// Tek geçmiş karesiyle (env.previous) çalışır; gerçek N-kare tampon (zamanda yer değiştirme) Sonra. TOPLAMA YOK: şerit dışı yalnız
// önceki × sönüm (≤ 0,98), siyah girdi + boş geçmiş = siyah. Kayma tam piksel (yuvarlanır, en az 1): bilinear örnekleme bulanıklaştırmaz.
// Önceki kare: `env.previous` (fx.js fbRT). Sönüm kare hızından bağımsız (config.js).

import { float, select, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Vector2 } from 'three/webgpu';
import { slitScanFxConfig as C, geriBeslemeAdim, slitKaymaPx } from './config.js';
import thumbnail from './thumb.svg?raw';

const P = (key, label, group = 'temel') => ({ type: 'number', ...C.ranges[key], default: C.defaults[key], label, group, bindable: true });

export default {
  id: 'slitScanFx',
  kind: 'fx',
  name: 'Slit-scan',
  description: 'Tek bir şeritte canlı görüntü, şeridin dışında o şeridin geçmişi uzağa akar: çizgisel zaman izi.',
  tags: ['efekt', 'geri besleme', 'slit scan', 'şerit', 'zaman', 'feedback'],
  category: 'Geri besleme',
  thumbnail,
  order: C.order,
  fx: { black: 'halo', feedback: true },

  params: {
    yon: { type: 'enum', options: C.yonler, default: C.defaults.yon, label: 'Yön', group: 'temel' },
    konum: P('konum', 'Şerit konumu'),
    genislik: P('genislik', 'Şerit genişliği'),
    hiz: P('hiz', 'Hız (px/kare)'),
    sonum: P('sonum', 'Sönüm'),
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    let lastDt = 1 / C.refFps;
    const U = {
      ax: uniform(new Vector2(0, 1)), // şeride dik eksen: (0,1) yatay şerit (y ekseninde akar), (1,0) dikey şerit
      konum: uniform(C.defaults.konum),
      half: uniform(C.defaults.genislik / 2),
      px: uniform(C.defaults.hiz),
      decay: uniform(C.defaults.sonum),
    };
    const apply = () => {
      U.ax.value.set(cur.yon === 'dikey' ? 1 : 0, cur.yon === 'dikey' ? 0 : 1);
      U.konum.value = cur.konum;
      U.half.value = cur.genislik / 2;
      U.px.value = slitKaymaPx(cur.hiz, lastDt);
      U.decay.value = geriBeslemeAdim(cur.sonum, lastDt).decay;
    };
    apply();

    return {
      build(input, env) {
        const prev = env.previous;
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const invSize = vec2(1, 1).div(size); // 1 piksel, uv biriminde
        const a = uv().dot(U.ax); // şeride dik eksendeki konum [0,1]
        const pixA = U.ax.dot(invSize); // bu eksende 1 piksel
        const inStrip = a.sub(U.konum).abs().lessThanEqual(U.half.max(pixA.mul(0.5))); // en az 1 piksel kalınlık
        const dir = select(a.greaterThan(U.konum), float(1), float(-1)); // iki taraf da şeritten uzağa akar
        const s = uv().sub(U.ax.mul(invSize).mul(U.px).mul(dir)); // tam piksel kayma: texel merkezine denk gelir
        const inside = s.x.greaterThanEqual(0).and(s.x.lessThanEqual(1)).and(s.y.greaterThanEqual(0)).and(s.y.lessThanEqual(1));
        const trail = select(inside, prev.sample(s).rgb, vec3(0)).mul(U.decay);
        return vec4(select(inStrip, input.rgb, trail), input.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['konum', 'genislik', 'hiz', 'sonum']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('yon') && C.yonler.some((y) => y.value === params.yon)) cur.yon = params.yon;
        apply();
      },
      update(frame) {
        lastDt = frame?.dt;
        apply();
      },
      dispose() {},
    };
  },
};
