// vhsFx: VHS (kind: 'fx', siyah sınıfı 'zero'). Video bandı bozulması: satır kayması (iz), chroma taşması (renk yatayda bulanır, luma keskin
// kalır), kayan takip (tracking) bandı ve çarpan gürültü. Kendi TSL, sinyal bozulması fikri; kod alınmadı.
// Gürültü ve titreme toplanmaz: çarpan/ofset olarak uygulanır (≤ 1), siyah girdi tam (0,0,0). UV dışı örnek siyah (kenar yinelenmez).
// Zaman env.time'dan; parametreler uniform, build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { abs, clamp, dot, float, floor, fract, max, mod, sin, smoothstep, step, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { vhsFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const hash = (x) => fract(sin(x.mul(127.1)).mul(43758.5453)); // 0..1; x küçük tutulur (mod ile)

export default {
  id: 'vhsFx',
  kind: 'fx',
  name: 'VHS',
  description: 'Kaset (VHS) bandı bozulması: satır kayması, renk taşması, kayan takip bandı ve gürültü. Yalnız karartır, ışık eklemez.',
  tags: ['efekt', 'vhs', 'retro', 'analog', 'bozulma', 'tracking'],
  category: 'Retro/Glitch',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    izKayma: { type: 'number', ...C.ranges.izKayma, default: C.defaults.izKayma, label: 'İz kayması', group: 'temel', bindable: true },
    renkTasma: { type: 'number', ...C.ranges.renkTasma, default: C.defaults.renkTasma, label: 'Renk taşması', group: 'temel', bindable: true },
    takip: { type: 'number', ...C.ranges.takip, default: C.defaults.takip, label: 'Takip bandı', group: 'temel', bindable: true },
    takipHiz: { type: 'number', ...C.ranges.takipHiz, default: C.defaults.takipHiz, label: 'Takip hızı', group: 'gelismis', bindable: true },
    gurultu: { type: 'number', ...C.ranges.gurultu, default: C.defaults.gurultu, label: 'Gürültü', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      jitter: uniform(C.defaults.izKayma),
      bleed: uniform(C.defaults.renkTasma),
      track: uniform(C.defaults.takip),
      trackSpeed: uniform(C.defaults.takipHiz),
      noise: uniform(C.defaults.gurultu),
    };
    const apply = () => {
      U.jitter.value = cur.izKayma;
      U.bleed.value = cur.renkTasma;
      U.track.value = cur.takip;
      U.trackSpeed.value = cur.takipHiz;
      U.noise.value = cur.gurultu;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const t = env?.time ?? float(0);
        const u = uv();
        const py = u.y.mul(size.y);

        // Satır kayması: satır × zaman dilimi başına rastgele, yalnız çarpan ofseti (UV).
        const line = mod(floor(py.div(C.lineHeight)), 1024);
        const tick = mod(floor(t.mul(C.jitterFps)), 512);
        const jit = hash(line.add(tick.mul(17.3))).sub(0.5).mul(2).mul(U.jitter).mul(C.maxJitter);

        // Takip bandı: ekranda kayar, içinde kayma + karartma.
        const bandY = fract(t.mul(U.trackSpeed));
        const dy = abs(fract(u.y.sub(bandY).add(0.5)).sub(0.5)); // dairesel uzaklık
        const w = float(1).sub(smoothstep(0, C.band.width, dy)).mul(U.track);
        const wob = sin(u.y.mul(C.band.wobble).add(t.mul(7))).mul(0.5).add(hash(line.add(tick)).sub(0.5));
        const shift = jit.add(w.mul(wob).mul(C.band.maxShift));

        const x0 = u.x.add(shift);
        const spread = U.bleed.mul(C.maxBleed);
        // 5 yatay örnek: ortadaki luma, hepsinin ortalaması chroma kaynağı. UV dışı = siyah.
        const tap = (off) => {
          const q = vec2(x0.add(off), u.y);
          const inside = step(0, q.x).mul(step(q.x, 1));
          return input.sample(clamp(q, 0, 1)).rgb.mul(inside);
        };
        const c0 = tap(float(0));
        const cb = c0.add(tap(spread.mul(-1))).add(tap(spread.mul(-0.5))).add(tap(spread.mul(0.5))).add(tap(spread)).div(5);
        const lw = vec3(...C.luma);
        const chroma = cb.sub(dot(cb, lw)).mul(smoothstep(0, C.chromaGate, dot(c0, lw))); // siyah piksele renk taşmaz (zero)
        const rgb = clamp(vec3(dot(c0, lw)).add(chroma), 0, 1); // luma keskin, chroma yumuşak

        // Çarpan gürültü + bant karartması (≤ 1).
        const nTick = mod(floor(t.mul(C.noise.fps)), 256);
        const px = floor(u.mul(size));
        const grain = hash(mod(px.x.add(px.y.mul(1.7)), 997).add(nTick.mul(13.1)));
        const streak = hash(line.add(nTick.mul(5.3)));
        const n = grain.mul(float(1).sub(C.noise.streak)).add(streak.mul(C.noise.streak));
        const mult = float(1).sub(U.noise.mul(C.noise.depth).mul(n)).mul(float(1).sub(w.mul(C.band.dim)));
        return vec4(rgb.mul(max(mult, 0)), input.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['izKayma', 'renkTasma', 'takip', 'takipHiz', 'gurultu']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
