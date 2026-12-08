// pose: beden poz sinyali (kind: 'signal', needs: ['pose']). Platform poz sağlayıcısının (ctx.inputs.pose,
// ADR-0021 §4) filtrelenmiş landmark'larını sinyal çıkışlarına çevirir. Sağlayıcı frame() null → read() null: bağlı
// parametreler taban değerini alır (ADR-0019 §1). Kare var ama eklem görünmüyorsa present 0 ve ilgili çıkışlar NaN.
// Operatör filtrelemez ve çekirdeği içe aktarmaz.

import { poseConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const isPoint = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const visible = (p) => isPoint(p) && (p.visibility ?? 0) >= C.minVisibility;

const LABELS = { present: 'Var', x: 'X', y: 'Y', spread: 'Kol açıklığı', lean: 'Eğim' };
const outputs = {};
for (const [key, label] of Object.entries(LABELS)) outputs[key] = { label, min: key === 'lean' ? -1 : 0, max: 1 };

const jointIndex = Object.fromEntries(C.joints.map((j) => [j.value, j.index]));
const dist = (a, b) => Math.hypot((a.x - b.x) * C.aspect, a.y - b.y);

export default {
  id: 'pose',
  kind: 'signal',
  name: 'Poz',
  description: 'Kameradaki bedenin seçilen eklemi, kol açıklığı ve gövde eğimi.',
  tags: ['sinyal', 'kamera', 'beden'],
  category: 'Sinyal',
  thumbnail,
  order: C.order,
  needs: ['pose'],

  params: {
    joint: { type: 'enum', options: C.joints.map(({ value, label }) => ({ value, label })), default: C.defaults.joint, label: 'Eklem', group: 'temel' },
    mirror: { type: 'bool', default: C.defaults.mirror, label: 'Aynala (X)', group: 'temel' },
  },

  outputs,

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const source = ctx?.inputs?.pose ?? null;
    let joint = C.defaults.joint;
    let mirror = C.defaults.mirror;

    return {
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('joint') && typeof params.joint === 'string' && params.joint in jointIndex) joint = params.joint;
        if (has('mirror') && typeof params.mirror === 'boolean') mirror = params.mirror;
      },

      /** @returns {Readonly<Record<string, number>> | null} sağlayıcı null → null */
      read() {
        const f = source?.frame?.();
        if (!f) return null;
        const lm = Array.isArray(f.landmarks) && f.landmarks.length >= C.landmarks ? f.landmarks : null;
        if (!lm) return Object.freeze({ present: 0, x: NaN, y: NaN, spread: NaN, lean: NaN });

        const I = C.index;
        const p = lm[jointIndex[joint]];
        const present = visible(p);
        const x = present ? clamp(mirror ? 1 - p.x : p.x, 0, 1) : NaN;
        const y = present ? clamp(p.y, 0, 1) : NaN;

        let spread = NaN;
        const ls = lm[I.leftShoulder];
        const rs = lm[I.rightShoulder];
        if (visible(ls) && visible(rs) && visible(lm[I.leftWrist]) && visible(lm[I.rightWrist])) {
          const shoulder = dist(ls, rs);
          if (shoulder >= C.minLength) spread = clamp(dist(lm[I.leftWrist], lm[I.rightWrist]) / shoulder / C.spread.maxRatio, 0, 1);
        }

        let lean = NaN;
        const lh = lm[I.leftHip];
        const rh = lm[I.rightHip];
        if (visible(ls) && visible(rs) && visible(lh) && visible(rh)) {
          // Omuz ortası → kalça ortası ekseni; piksel oranında. Dikey (omuz kalçanın üstünde) 0°.
          const dx = ((ls.x + rs.x) / 2 - (lh.x + rh.x) / 2) * C.aspect;
          const dy = (lh.y + rh.y) / 2 - (ls.y + rs.y) / 2; // görüntüde aşağı pozitif: omuz üstteyse dy > 0
          if (Math.hypot(dx, dy) >= C.minLength) {
            const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
            lean = clamp((mirror ? -deg : deg) / C.lean.maxDeg, -1, 1);
          }
        }

        return Object.freeze({ present: present ? 1 : 0, x, y, spread, lean });
      },

      dispose() {},
    };
  },
};
