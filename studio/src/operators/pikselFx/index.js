// pikselFx: Piksel (kind: 'fx', siyah sınıfı 'zero'). Görüntüyü hücre ızgarasına böler, her hücreyi merkezinden örneklenen tek renkle doldurur
// (klasik pikselleştirme) ve hücre içinde şekil maskesi (kare / daire / elmas) ve hücreler arası boşluk uygular. Standart yöntem, TSL'de yazıldı.
// Siyah: girdi 0 ise hücre rengi 0, çıktı = renk * maske = 0 (zero). Maske yalnız çarpan olduğundan ışık eklemez.
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { abs, clamp, float, floor, fract, length, max, min, select, uniform, uv, vec4 } from 'three/tsl';
import { pikselFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const SHAPE_INDEX = Object.fromEntries(C.shapes.map((s, i) => [s.value, i]));

export default {
  id: 'pikselFx',
  kind: 'fx',
  name: 'Piksel',
  description: 'Görüntüyü büyük piksellere böler; hücre şekli (kare, daire, elmas) ve aralarındaki boşluk ayarlanır.',
  tags: ['efekt', 'piksel', 'mozaik', 'retro', 'pixelate'],
  category: 'Stilize',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    cell: { type: 'number', ...C.ranges.cell, default: C.defaults.cell, unit: 'px', label: 'Hücre boyu', group: 'temel', bindable: true },
    lock: { type: 'bool', default: C.defaults.lock, label: 'Kare kilidi', group: 'temel' },
    cellY: { type: 'number', ...C.ranges.cellY, default: C.defaults.cellY, unit: 'px', label: 'Hücre yüksekliği', group: 'temel', bindable: true },
    shape: { type: 'enum', options: C.shapes, default: C.defaults.shape, label: 'Hücre şekli', group: 'temel' },
    gap: { type: 'number', ...C.ranges.gap, default: C.defaults.gap, label: 'Hücre arası boşluk', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };

    const U = {
      cell: uniform(new Vector2(C.defaults.cell, C.defaults.cell)),
      shape: uniform(SHAPE_INDEX[C.defaults.shape]),
      gap: uniform(C.defaults.gap),
    };

    const apply = () => {
      const x = Math.max(1, Math.round(cur.cell));
      U.cell.value.set(x, cur.lock ? x : Math.max(1, Math.round(cur.cellY)));
      U.shape.value = SHAPE_INDEX[cur.shape];
      U.gap.value = cur.gap;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const p = uv().mul(size).div(U.cell);
        const idx = floor(p);
        const pixel = input.sample(idx.add(0.5).mul(U.cell).div(size)); // hücre merkezi
        const local = fract(p).sub(0.5); // hücre içi, hücre birimi, -0.5..0.5
        const a = abs(local);
        const half = U.gap.oneMinus().mul(0.5); // yarı kenar: boşlukla küçülür

        // Şekil uzaklığı (maske içi = half'ten küçük): kare L∞, daire L2, elmas L1.
        const dSquare = max(a.x, a.y);
        const dCircle = length(local);
        const dDiamond = a.x.add(a.y);
        let dist = select(U.shape.equal(SHAPE_INDEX.daire), dCircle, dSquare);
        dist = select(U.shape.equal(SHAPE_INDEX.elmas), dDiamond, dist);
        const aa = float(C.edgeSoft).div(min(U.cell.x, U.cell.y)); // kenar bandı, hücre biriminde
        const mask = clamp(half.sub(dist).div(aa).add(0.5), 0, 1);
        return vec4(pixel.rgb.mul(mask), pixel.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['cell', 'cellY', 'gap']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('lock') && typeof params.lock === 'boolean') cur.lock = params.lock;
        if (has('shape') && C.shapes.some((s) => s.value === params.shape)) cur.shape = params.shape;
        apply();
      },
      dispose() {},
    };
  },
};

