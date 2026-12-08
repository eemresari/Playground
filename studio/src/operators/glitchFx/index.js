// glitchFx: Glitch (kind: 'fx', siyah sınıfı 'zero'). Dijital blok kayması + kanal karışması, analog satır titremesi/dikey sıçrama/yatay
// sarsıntı ve RGB kanal ayrımı. Fikir ve formül ailesi keijiro/Kino DigitalGlitch + AnalogGlitch'ten (MIT, Copyright (C) 2015 Keijiro Takahashi;
// https://github.com/keijiro/KinoGlitch) alındı; TSL'de yeniden yazıldı, kod kopyalanmadı.
// Hiçbir şey toplanmaz: yalnız örnekleme ofseti ve kanal permütasyonu, kazanç ≤ 1, beyaz tam-kare flaş yok; siyah girdi tam (0,0,0).
// UV dışı örnek siyah (kenar yinelenmez). Desen yenileme hızı config.maxHz (12 Hz) ile sınırlı (fotosensitif risk, F13b-plan §3).
// `tetik` bindable: 0..1 sürekli ölçek (ses/LFO); olasılıklar ve genlikler onunla çarpılır.
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { clamp, float, floor, fract, mod, select, sin, step, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { glitchFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const hash = (x) => fract(sin(x.mul(127.1)).mul(43758.5453)); // 0..1; x küçük tutulur (mod ile)

export default {
  id: 'glitchFx',
  kind: 'fx',
  name: 'Glitch',
  description: 'Dijital blok kayması, analog titreme ve RGB ayrımı. Tetik sinyale bağlanıp ses ya da LFO ile sürülebilir; hız 12 Hz ile sınırlı.',
  tags: ['efekt', 'glitch', 'bozulma', 'dijital', 'analog', 'rgb'],
  category: 'Retro/Glitch',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    tetik: { type: 'number', ...C.ranges.tetik, default: C.defaults.tetik, label: 'Tetik', group: 'temel', bindable: true },
    blok: { type: 'number', ...C.ranges.blok, default: C.defaults.blok, label: 'Blok', group: 'temel', bindable: true },
    blokBoyu: { type: 'number', ...C.ranges.blokBoyu, default: C.defaults.blokBoyu, label: 'Blok boyu', group: 'temel', bindable: true },
    analog: { type: 'number', ...C.ranges.analog, default: C.defaults.analog, label: 'Analog titreme', group: 'temel', bindable: true },
    renkAyrim: { type: 'number', ...C.ranges.renkAyrim, default: C.defaults.renkAyrim, label: 'Renk ayrımı', group: 'temel', bindable: true },
    hiz: { type: 'number', ...C.ranges.hiz, default: C.defaults.hiz, unit: 'Hz', label: 'Hız', group: 'gelismis', bindable: false },
    tohum: { type: 'number', ...C.ranges.tohum, default: C.defaults.tohum, label: 'Tohum', group: 'gelismis', bindable: false },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      block: uniform(C.defaults.blok),
      blockSize: uniform(C.defaults.blokBoyu),
      analog: uniform(C.defaults.analog),
      split: uniform(C.defaults.renkAyrim),
      seed: uniform(C.defaults.tohum),
      hz: uniform(C.defaults.hiz),
      trigger: uniform(C.defaults.tetik),
    };
    const apply = () => {
      U.block.value = cur.blok;
      U.blockSize.value = Math.max(cur.blokBoyu, C.ranges.blokBoyu.min);
      U.analog.value = cur.analog;
      U.split.value = cur.renkAyrim;
      U.seed.value = Math.round(cur.tohum);
      U.hz.value = Math.min(Math.max(cur.hiz, 0), C.maxHz); // fotosensitif üst sınır
      U.trigger.value = Math.min(Math.max(cur.tetik, 0), 1);
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const t = env?.time ?? float(0);
        const u = uv();
        const g = U.trigger;
        const stepN = mod(floor(t.mul(U.hz)), 512); // desen adımı: hz ≤ 12
        const s = stepN.mul(31.7).add(U.seed.mul(7.13));

        // Dijital blok: hücre başına olasılıkla kayma; kanal sırası karışabilir.
        const cell = floor(vec2(u.x.div(U.blockSize.mul(C.blockAspect)), u.y.div(U.blockSize)));
        const cid = mod(cell.x.add(cell.y.mul(53)), 997).add(s);
        const active = step(hash(cid), U.block.mul(g).mul(C.blockActive));
        const bdx = hash(cid.add(1.3)).sub(0.5).mul(2).mul(C.blockShift).mul(U.block).mul(g);
        const bdy = hash(cid.add(2.7)).sub(0.5).mul(2).mul(C.blockShiftY).mul(U.block).mul(g);
        const swap = active.mul(step(hash(cid.add(4.1)), C.blockSwap));

        // Analog: satır kayması, dikey sıçrama, yatay sarsıntı.
        const line = mod(floor(u.y.mul(size.y).div(C.analogLine.height)), 1024);
        const lineOn = step(hash(line.add(s.mul(0.31)).add(9.1)), C.analogLine.fraction);
        const ldx = hash(line.add(s)).sub(0.5).mul(2).mul(C.analogLine.shift).mul(lineOn).mul(U.analog).mul(g);
        const jump = step(hash(s.add(5.9)), C.analogJump.chance).mul(hash(s.add(6.3)).sub(0.5)).mul(2).mul(C.analogJump.amount).mul(U.analog).mul(g);
        const shake = hash(s.add(3.3)).sub(0.5).mul(2).mul(C.analogShake).mul(U.analog).mul(g);

        const base = vec2(u.x.add(active.mul(bdx)).add(ldx).add(shake), u.y.add(active.mul(bdy)).add(jump));
        const sp = U.split.mul(C.rgbSplit).mul(g).mul(hash(s.add(8.8)).mul(0.5).add(0.5));
        const tap = (dx) => {
          const q = vec2(base.x.add(dx), base.y);
          const inside = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1));
          return input.sample(clamp(q, 0, 1)).rgb.mul(inside);
        };
        const r = tap(sp).r;
        const gC = tap(float(0)).g;
        const b = tap(sp.mul(-1)).b;
        const rgb = vec3(r, gC, b);
        const swapped = vec3(rgb.g, rgb.b, rgb.r); // kanal permütasyonu: ışık eklemez
        return vec4(select(swap.greaterThan(0.5), swapped, rgb), input.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['blok', 'blokBoyu', 'analog', 'renkAyrim', 'tohum', 'hiz', 'tetik']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
