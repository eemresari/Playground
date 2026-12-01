// operators-hand-pose.test.js: hand ve pose sinyal operatörleri (T8). Sahte frame dizileriyle; Node'da, kamera/model yok.
import { describe, it, expect } from 'vitest';
import { validateManifest, paramDefaults, operators, registryErrors, reservedParamKeys } from '../../src/operators/registry.js';
import hand from '../../src/operators/hand/index.js';
import pose from '../../src/operators/pose/index.js';
import { handConfig as HC } from '../../src/operators/hand/config.js';
import { poseConfig as PC } from '../../src/operators/pose/config.js';
import { config } from '../../src/config.js';

const opts = (folder) => ({ folder, reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern });

/** Sağlayıcı taklidi: her frame() çağrısı sıradaki değeri verir (sonuncuda kalır). */
const provider = (frames) => {
  let i = 0;
  return { frame: () => frames[Math.min(i++, frames.length - 1)] };
};

function make(op, key, frames, over = {}) {
  const inst = op.create({ inputs: { [key]: provider(frames) } });
  inst.setParams(Object.freeze({ ...paramDefaults(op), ...over }));
  return inst;
}

/** 21 noktalı el: bilek (wx, wy), parmaklar yukarı. size = el boyu (y birimi); reach = parmak ucu/ el boyu; gap = baş–işaret ucu / el boyu. */
function makeHand({ wx = 0.5, wy = 0.8, size = 0.1, reach = 1.9, gap = 1.2, handedness = 'Right', score = 0.9 } = {}) {
  const lm = Array.from({ length: 21 }, () => ({ x: wx, y: wy, z: 0 }));
  const px = (size * 0.4) / HC.aspect; // avuç yarı genişliği (x normalize)
  const set = (i, dx, dy) => (lm[i] = { x: wx + dx, y: wy - dy, z: 0 });
  set(0, 0, 0);
  set(5, -px, size * 0.9);
  set(9, 0, size);
  set(13, px * 0.5, size * 0.95);
  set(17, px, size * 0.85);
  const tipX = [-px * 0.5, 0, px * 0.5, px];
  [8, 12, 16, 20].forEach((tip, k) => set(tip, tipX[k], size * reach));
  // baş parmak ucu işaret ucundan gap·size uzakta (yatay)
  set(4, lm[8].x - wx - (size * gap) / HC.aspect, size * reach);
  return { handedness, score, landmarks: lm };
}

/** 33 noktalı poz: omuz genişliği sw (y birimi cinsinden piksel oranı), bilekler wristHalf (piksel oranı) kadar yanda. */
function makePose({ cx = 0.5, sw = 0.2, wristHalf = 0.2, lean = 0, vis = 0.9, hidden = [] } = {}) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: vis }));
  const A = PC.aspect;
  const put = (i, x, y) => (lm[i] = { x, y, z: 0, visibility: hidden.includes(i) ? 0.1 : vis });
  const sh = { x: cx + Math.tan((lean * Math.PI) / 180) * 0.3 / A, y: 0.3 }; // omuz ortası, kalçaya göre eğik
  const hip = { x: cx, y: 0.6 };
  put(0, sh.x, 0.15);
  put(11, sh.x - sw / 2 / A, sh.y);
  put(12, sh.x + sw / 2 / A, sh.y);
  put(15, sh.x - wristHalf / A, 0.35);
  put(16, sh.x + wristHalf / A, 0.35);
  put(23, hip.x - 0.05, hip.y);
  put(24, hip.x + 0.05, hip.y);
  return { score: 0.9, landmarks: lm };
}

describe('kayıt ve şema', () => {
  it('hand ve pose keşfedilir, manifest geçerli, registryErrors boş', () => {
    expect(validateManifest(hand, opts('hand'))).toEqual([]);
    expect(validateManifest(pose, opts('pose'))).toEqual([]);
    expect(registryErrors).toEqual([]);
    expect(operators.get('hand')?.kind).toBe('signal');
    expect(operators.get('pose')?.kind).toBe('signal');
    expect(hand.needs).toEqual(['hand']);
    expect(pose.needs).toEqual(['pose']);
  });
  it('çıkış anahtarları ve aralıkları', () => {
    expect(Object.keys(hand.outputs)).toEqual(['present', 'x', 'y', 'pinch', 'open', 'count']);
    expect(hand.outputs.count.max).toBe(HC.maxHands);
    expect(Object.keys(pose.outputs)).toEqual(['present', 'x', 'y', 'spread', 'lean']);
    expect([pose.outputs.lean.min, pose.outputs.lean.max]).toEqual([-1, 1]);
  });
  it('parametre şeması: hand any|left|right + mirror; pose eklem listesi + mirror', () => {
    expect(hand.params.hand.options.map((o) => o.value)).toEqual(['any', 'left', 'right']);
    expect(hand.params.mirror.type).toBe('bool');
    expect(pose.params.joint.options.map((o) => o.value)).toEqual(PC.joints.map((j) => j.value));
    expect(pose.params.joint.options.every((o) => Object.keys(o).sort().join() === 'label,value')).toBe(true);
    expect(paramDefaults(hand)).toEqual({ hand: 'any', mirror: false });
    expect(paramDefaults(pose)).toEqual({ joint: 'nose', mirror: false });
  });
});

describe('null davranışı (ADR-0019 §1)', () => {
  it('sağlayıcı yok ya da frame() null → read() null', () => {
    expect(hand.create({}).read()).toBeNull();
    expect(pose.create({ inputs: {} }).read()).toBeNull();
    expect(make(hand, 'hand', [null]).read()).toBeNull();
    expect(make(pose, 'pose', [null]).read()).toBeNull();
  });
  it('null sonra veri sonra null; sağlayıcı geri gelince çıkış döner', () => {
    const inst = make(hand, 'hand', [null, { hands: [makeHand()] }, null]);
    expect(inst.read()).toBeNull();
    expect(inst.read().present).toBe(1);
    expect(inst.read()).toBeNull();
  });
});

describe('hand çıkışları', () => {
  it('el yok (hands: []) → present 0, count 0, geri kalanı NaN', () => {
    const r = make(hand, 'hand', [{ hands: [] }]).read();
    expect(r.present).toBe(0);
    expect(r.count).toBe(0);
    for (const k of ['x', 'y', 'pinch', 'open']) expect(r[k]).toBeNaN();
  });
  it('x,y avuç merkezi; çıkış donmuş; mirror x\'i çevirir', () => {
    const h = makeHand({ wx: 0.3, wy: 0.8 });
    const r = make(hand, 'hand', [{ hands: [h] }]).read();
    const xs = HC.index.palm.map((i) => h.landmarks[i].x);
    const ys = HC.index.palm.map((i) => h.landmarks[i].y);
    expect(r.x).toBeCloseTo(xs.reduce((a, b) => a + b) / xs.length, 10);
    expect(r.y).toBeCloseTo(ys.reduce((a, b) => a + b) / ys.length, 10);
    expect(Object.isFrozen(r)).toBe(true);
    const m = make(hand, 'hand', [{ hands: [h] }], { mirror: true }).read();
    expect(m.x).toBeCloseTo(1 - r.x, 10);
    expect(m.y).toBeCloseTo(r.y, 10);
  });
  it('open: açık el ≈ 1, yumruk ≈ 0, aradaki monoton', () => {
    const val = (reach) => make(hand, 'hand', [{ hands: [makeHand({ reach })] }]).read().open;
    expect(val(HC.openRatio.open + 0.3)).toBe(1);
    expect(val(HC.openRatio.closed - 0.2)).toBe(0);
    expect(val(1.45)).toBeGreaterThan(0.3);
    expect(val(1.45)).toBeLessThan(0.7);
    expect(val(1.3)).toBeLessThan(val(1.6));
  });
  it('pinch: parmaklar bitişik ≈ 1, açık ≈ 0; el boyundan bağımsız (uzak/yakın el aynı)', () => {
    const val = (o) => make(hand, 'hand', [{ hands: [makeHand(o)] }]).read().pinch;
    expect(val({ gap: 0.05 })).toBe(1);
    expect(val({ gap: 1.5 })).toBe(0);
    expect(val({ gap: 0.6, size: 0.05 })).toBeCloseTo(val({ gap: 0.6, size: 0.2 }), 6);
    expect(val({ gap: 0.4 })).toBeGreaterThan(val({ gap: 0.8 }));
  });
  it('count: iki el → 2; sol/sağ süzgeci seçili eli verir; any en yüksek skorlu', () => {
    const L = makeHand({ handedness: 'Left', wx: 0.25, score: 0.6 });
    const R = makeHand({ handedness: 'Right', wx: 0.75, score: 0.95 });
    const both = { hands: [L, R] };
    expect(make(hand, 'hand', [both]).read().count).toBe(2);
    expect(make(hand, 'hand', [both]).read().x).toBeGreaterThan(0.6); // en yüksek skor: sağ el
    const l = make(hand, 'hand', [both], { hand: 'left' }).read();
    expect(l.x).toBeLessThan(0.4);
    expect(l.count).toBe(2); // count süzgeçten ÖNCE görünen el sayısı (F8a düzeltme 6)
    const r = make(hand, 'hand', [{ hands: [L] }], { hand: 'right' }).read();
    expect(r.present).toBe(0);
    expect(r.count).toBe(1); // sağ el seçili ama yalnız sol görünüyor: present 0, count 1
  });
  it('handedness küçük harfle de eşleşir; bozuk landmark (kısa dizi, NaN) el sayılmaz', () => {
    const lower = makeHand({ handedness: 'left' });
    expect(make(hand, 'hand', [{ hands: [lower] }], { hand: 'left' }).read().present).toBe(1);
    const short = { handedness: 'Right', score: 1, landmarks: lower.landmarks.slice(0, 10) };
    const nan = makeHand();
    nan.landmarks[9] = { x: NaN, y: 0, z: 0 };
    const r = make(hand, 'hand', [{ hands: [short, nan] }]).read();
    expect(r.present).toBe(0);
    expect(r.count).toBe(0);
  });
  it('dejenere el (tüm noktalar aynı): present 1, pinch/open NaN, x,y sonlu', () => {
    const flat = { handedness: 'Right', score: 1, landmarks: Array.from({ length: 21 }, () => ({ x: 0.4, y: 0.4, z: 0 })) };
    const r = make(hand, 'hand', [{ hands: [flat] }]).read();
    expect(r.present).toBe(1);
    expect(r.pinch).toBeNaN();
    expect(r.open).toBeNaN();
    expect(r.x).toBeCloseTo(0.4, 10);
  });
  it('tüm sonlu çıkışlar aralıkta; frame() başına bir kez çağrılır', () => {
    let calls = 0;
    const inst = hand.create({ inputs: { hand: { frame: () => (calls++, { hands: [makeHand({ wx: 1.2, wy: -0.1 })] }) } } });
    inst.setParams(Object.freeze(paramDefaults(hand)));
    const r = inst.read();
    expect(calls).toBe(1);
    for (const k of Object.keys(hand.outputs)) {
      if (Number.isNaN(r[k])) continue;
      expect(r[k]).toBeGreaterThanOrEqual(hand.outputs[k].min);
      expect(r[k]).toBeLessThanOrEqual(hand.outputs[k].max);
    }
  });
});

describe('pose çıkışları', () => {
  it('x,y seçili eklemi izler; joint değişince setParams ile geçer; mirror', () => {
    const f = makePose({ cx: 0.4 });
    const inst = make(pose, 'pose', [f]);
    const nose = inst.read();
    expect(nose.present).toBe(1);
    expect(nose.x).toBeCloseTo(f.landmarks[0].x, 10);
    expect(nose.y).toBeCloseTo(0.15, 10);
    inst.setParams(Object.freeze({ ...paramDefaults(pose), joint: 'rightWrist' }), new Set(['joint']));
    const w = inst.read();
    expect(w.x).toBeCloseTo(f.landmarks[16].x, 10);
    expect(w.y).toBeCloseTo(0.35, 10);
    expect(make(pose, 'pose', [f], { mirror: true }).read().x).toBeCloseTo(1 - f.landmarks[0].x, 10);
  });
  it('görünmeyen eklem (visibility < eşik) → present 0, x/y NaN; diğer çıkışlar sürer', () => {
    const f = makePose({ hidden: [0] });
    const r = make(pose, 'pose', [f]).read();
    expect(r.present).toBe(0);
    expect(r.x).toBeNaN();
    expect(r.y).toBeNaN();
    expect(r.spread).not.toBeNaN();
    expect(r.lean).not.toBeNaN();
  });
  it('spread: kollar bitişik ≈ 0, omuz genişliğinin 4 katı ≈ 1, ortası monoton; yakın/uzak aynı', () => {
    const val = (o) => make(pose, 'pose', [makePose(o)]).read().spread;
    expect(val({ wristHalf: 0 })).toBeCloseTo(0, 6);
    expect(val({ sw: 0.2, wristHalf: 0.4 })).toBeCloseTo(1, 6); // 0,8 / 0,2 = 4
    expect(val({ wristHalf: 0.6 })).toBe(1); // sıkıştırma
    expect(val({ sw: 0.1, wristHalf: 0.1 })).toBeCloseTo(val({ sw: 0.2, wristHalf: 0.2 }), 6);
    expect(val({ wristHalf: 0.1 })).toBeLessThan(val({ wristHalf: 0.2 }));
  });
  it('lean: dik 0, sağa/sola eğim işaretli, ±maxDeg\'de ±1, mirror işareti çevirir', () => {
    const val = (o, over) => make(pose, 'pose', [makePose(o)], over).read().lean;
    expect(val({ lean: 0 })).toBeCloseTo(0, 6);
    expect(val({ lean: PC.lean.maxDeg / 2 })).toBeCloseTo(0.5, 2);
    expect(val({ lean: -PC.lean.maxDeg / 2 })).toBeCloseTo(-0.5, 2);
    expect(val({ lean: 80 })).toBe(1);
    expect(val({ lean: -80 })).toBe(-1);
    expect(val({ lean: 15 }, { mirror: true })).toBeCloseTo(-val({ lean: 15 }), 10);
  });
  it('kalça görünmez → lean NaN; bilek görünmez → spread NaN', () => {
    expect(make(pose, 'pose', [makePose({ hidden: [23] })]).read().lean).toBeNaN();
    expect(make(pose, 'pose', [makePose({ hidden: [15] })]).read().spread).toBeNaN();
  });
  it('kısa landmark dizisi: present 0, hepsi NaN (null değil)', () => {
    const r = make(pose, 'pose', [{ score: 1, landmarks: [] }]).read();
    expect(r.present).toBe(0);
    for (const k of ['x', 'y', 'spread', 'lean']) expect(r[k]).toBeNaN();
  });
});
