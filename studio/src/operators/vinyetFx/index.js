// vinyetFx: Vinyet (kind: 'fx', siyah sınıfı 'zero'). Merkezden uzaklığa göre görüntüyü karartır; yalnız çarpar, ışık eklemez.
// Mesafe d: merkezden (0.5 + ötelemeyle) ölçülür, köşe merkezdeyken d = 1. 'ekran': elips (en/boy normalize); 'daire': gerçek daire
// (köşe yine d = 1). Karartma = smoothstep(radius, radius + softness, d) * strength; çıktı = girdi * (1 - karartma).
// Çarpma girdi uzayında (doğrusal ışık) yapılır; renk dönüşümü yok. Siyah (zero): 0 * (1 - k) = 0, platform dokunmaz.
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { float, length, max, select, smoothstep, uniform, uv, vec2, vec4 } from 'three/tsl';
import { vinyetFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'vinyetFx',
  kind: 'fx',
  name: 'Vinyet',
  description: 'Kenarlara doğru görüntüyü karartır; merkez sinyale bağlanıp el ya da pozu takip edebilir.',
  tags: ['efekt', 'vinyet', 'karartma', 'kenar', 'odak'],
  category: 'Stilize',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    radius: { type: 'number', ...C.ranges.radius, default: C.defaults.radius, label: 'Yarıçap', group: 'temel', bindable: true },
    softness: { type: 'number', ...C.ranges.softness, default: C.defaults.softness, label: 'Yumuşaklık', group: 'temel', bindable: true },
    strength: { type: 'number', ...C.ranges.strength, default: C.defaults.strength, label: 'Güç', group: 'temel', bindable: true },
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Merkez X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Merkez Y', group: 'temel', bindable: true },
    aspect: { type: 'enum', options: C.aspects, default: C.defaults.aspect, label: 'Biçim', group: 'gelismis' },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      radius: uniform(C.defaults.radius),
      softness: uniform(C.defaults.softness),
      strength: uniform(C.defaults.strength),
      center: uniform(new Vector2(C.defaults.x, C.defaults.y)),
      round: uniform(0), // 1 = daire
    };
    const apply = () => {
      U.radius.value = cur.radius;
      U.softness.value = Math.max(cur.softness, C.softMin);
      U.strength.value = cur.strength;
      U.center.value.set(cur.x, cur.y);
      U.round.value = cur.aspect === 'daire' ? 1 : 0;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const ratio = size.x.div(max(size.y, 1)); // en / boy
        const p = uv().sub(vec2(0.5, 0.5)).sub(U.center); // ekran birimi, merkezden ötele
        const q = select(U.round.greaterThan(0.5), vec2(p.x.mul(ratio), p.y), p).mul(2); // -1..1 (daire: x en/boy ile ölçekli)
        const corner = select(U.round.greaterThan(0.5), length(vec2(ratio, 1)), float(Math.SQRT2)); // köşe uzaklığı → d = 1
        const d = length(q).div(corner);
        const dark = smoothstep(U.radius, U.radius.add(U.softness), d).mul(U.strength);
        return vec4(input.rgb.mul(float(1).sub(dark)), input.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['radius', 'softness', 'strength', 'x', 'y']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('aspect') && C.aspects.some((a) => a.value === params.aspect)) cur.aspect = params.aspect;
        apply();
      },
      dispose() {},
    };
  },
};
