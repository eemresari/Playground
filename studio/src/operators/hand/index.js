// hand: el sinyali (kind: 'signal', needs: ['hand']). Platform el sağlayıcısının (ctx.inputs.hand, ADR-0021 §4)
// filtrelenmiş landmark'larını sinyal çıkışlarına çevirir. Kamera/izin/model yoksa sağlayıcı frame() null döner ve
// read() null döner: bağlı parametreler taban değerini alır (ADR-0019 §1). Kare var ama seçilen el yoksa
// present 0, count (süzgeçten önceki geçerli el sayısı) ve konum/biçim çıkışları NaN (bağlama tabana düşer). Operatör filtrelemez ve çekirdeği içe aktarmaz.

import { handConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const isPoint = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);

const LABELS = { present: 'Var', x: 'X', y: 'Y', pinch: 'Kıstırma', open: 'Açıklık', count: 'El sayısı' };
const outputs = {};
for (const [key, label] of Object.entries(LABELS)) outputs[key] = { label, min: 0, max: key === 'count' ? C.maxHands : 1 };

/** Piksel oranına çevrilmiş (x · aspect) iki nokta arası mesafe. */
const dist = (a, b) => Math.hypot((a.x - b.x) * C.aspect, a.y - b.y);

const validHand = (h) => h && Array.isArray(h.landmarks) && h.landmarks.length >= C.landmarks && h.landmarks.every(isPoint);

/** Etiket eşleşmesi büyük/küçük harfe duyarsız ('Left' | 'left'). */
const matches = (want, handedness) => want === 'any' || String(handedness ?? '').toLowerCase() === want;

export default {
  id: 'hand',
  kind: 'signal',
  name: 'El',
  description: 'Kameradaki elin konumu, parmak kıstırması ve açıklığı; görünen el sayısı.',
  tags: ['sinyal', 'kamera', 'el'],
  category: 'Sinyal',
  thumbnail,
  order: C.order,
  needs: ['hand'],

  params: {
    hand: { type: 'enum', options: C.hands, default: C.defaults.hand, label: 'El', group: 'temel' },
    mirror: { type: 'bool', default: C.defaults.mirror, label: 'Aynala (X)', group: 'temel' },
  },

  outputs,

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const source = ctx?.inputs?.hand ?? null;
    let want = C.defaults.hand;
    let mirror = C.defaults.mirror;

    return {
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('hand') && typeof params.hand === 'string') want = params.hand;
        if (has('mirror') && typeof params.mirror === 'boolean') mirror = params.mirror;
      },

      /** @returns {Readonly<Record<string, number>> | null} sağlayıcı null → null */
      read() {
        const f = source?.frame?.();
        if (!f) return null;
        const valid = Array.isArray(f.hands) ? f.hands.filter(validHand) : [];
        // count: sol/sağ süzgecinden ÖNCE görünen (geçerli) el sayısı; süzgeç yalnız konum/biçim çıkışlarını seçer
        const total = Math.min(valid.length, C.maxHands);
        const list = valid.filter((h) => matches(want, h.handedness));
        // Birden çok eşleşmede en yüksek skorlu el
        let best = null;
        for (const h of list) if (!best || (h.score ?? 0) > (best.score ?? 0)) best = h;
        if (!best) {
          return Object.freeze({ present: 0, x: NaN, y: NaN, pinch: NaN, open: NaN, count: total });
        }

        const lm = best.landmarks;
        const I = C.index;
        let cx = 0;
        let cy = 0;
        for (const i of I.palm) {
          cx += lm[i].x;
          cy += lm[i].y;
        }
        cx /= I.palm.length;
        cy /= I.palm.length;

        const size = dist(lm[I.wrist], lm[I.sizeRef]);
        let pinch = NaN;
        let open = NaN;
        if (size >= C.minSize) {
          const pr = C.pinchRatio;
          pinch = clamp01(1 - (dist(lm[I.thumbTip], lm[I.indexTip]) / size - pr.closed) / (pr.open - pr.closed));
          let sum = 0;
          for (const i of I.fingerTips) sum += dist(lm[i], lm[I.wrist]);
          const or = C.openRatio;
          open = clamp01((sum / I.fingerTips.length / size - or.closed) / (or.open - or.closed));
        }

        return Object.freeze({
          present: 1,
          x: clamp01(mirror ? 1 - cx : cx),
          y: clamp01(cy),
          pinch,
          open,
          count: total,
        });
      },

      dispose() {},
    };
  },
};
