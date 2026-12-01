// operators-signal.test.js: lfo ve audio sinyal operatörleri (U-LFO-1..5, U-AUD-5, K4/K12). Node'da WebGPU olmadan.
import { describe, it, expect } from 'vitest';
import { validateManifest, paramDefaults, operators, registryErrors, reservedParamKeys } from '../../src/operators/registry.js';
import lfo from '../../src/operators/lfo/index.js';
import audio from '../../src/operators/audio/index.js';
import { config } from '../../src/config.js';
import { dominantFrequency } from './support/audio-sim.js';
import { audioConfig } from '../../src/operators/audio/config.js';

const opts = (folder) => ({ folder, reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern });

/** LFO örneği: paramlar varsayılan + override; dt adımıyla n kare, her update sonrası read. */
function makeLfo(over = {}) {
  const inst = lfo.create({});
  inst.setParams(Object.freeze({ ...paramDefaults(lfo), ...over }));
  return inst;
}
function run(inst, dt, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    inst.update({ dt, now: (i + 1) * dt, outAspect: 1.78 });
    out.push(inst.read().value);
  }
  return out;
}

describe('kayıt', () => {
  it('lfo ve audio keşfedilir, validateManifest geçer, registryErrors boş', () => {
    expect(validateManifest(lfo, opts('lfo'))).toEqual([]);
    expect(validateManifest(audio, opts('audio'))).toEqual([]);
    expect(registryErrors).toEqual([]);
    expect(operators.get('lfo')?.kind).toBe('signal');
    expect(operators.get('audio')?.kind).toBe('signal');
    expect(audio.needs).toEqual(['audio']);
    expect(lfo.needs).toBeUndefined();
  });
  it('çıkış listesi ve aralıkları', () => {
    expect(Object.keys(lfo.outputs)).toEqual(['value']);
    expect(Object.keys(audio.outputs)).toEqual(['level', 'bass', 'mid', 'treble', 'flux', 'onset', 'beat', 'bpm']);
    for (const k of ['level', 'bass', 'mid', 'treble', 'flux', 'onset', 'beat']) {
      expect([audio.outputs[k].min, audio.outputs[k].max]).toEqual([0, 1]);
    }
    expect(audio.outputs.bpm.max).toBeGreaterThan(180);
    expect(lfo.params.rate.bindable).toBe(true);
    expect(lfo.params.phase.bindable).toBe(true);
    expect(audio.params.gain.bindable).toBe(true);
  });
});

describe('U-LFO LFO', () => {
  it('U-LFO-1 sin 1 Hz, dt=1/60, 2 s: DFT 1,00 ± 0,02 Hz; değerler [0,1]; t=0\'da 0,5', () => {
    const inst = makeLfo({ shape: 'sin', rate: 1 });
    expect(inst.read().value).toBeCloseTo(0.5, 12);
    const s = run(inst, 1 / 60, 120);
    expect(Math.abs(dominantFrequency(s, 60, { minHz: 0.3, maxHz: 4, stepHz: 0.005 }).hz - 1)).toBeLessThanOrEqual(0.02);
    for (const v of s) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('U-LFO-2 square görev oranı 0,50 ± 0,02; saw döngü içinde artan; triangle tepesi p=0,5', () => {
    const sq = run(makeLfo({ shape: 'square', rate: 1 }), 1 / 600, 600);
    const duty = sq.filter((v) => v === 1).length / sq.length;
    expect(Math.abs(duty - 0.5)).toBeLessThanOrEqual(0.02);
    expect(new Set(sq)).toEqual(new Set([0, 1]));

    const saw = run(makeLfo({ shape: 'saw', rate: 1 }), 1 / 100, 99); // tam döngüden önce
    for (let i = 1; i < saw.length; i++) expect(saw[i]).toBeGreaterThan(saw[i - 1]);

    const tri = run(makeLfo({ shape: 'triangle', rate: 1 }), 1 / 100, 100);
    expect(tri[49]).toBeCloseTo(1, 12); // p = 0,5
    expect(tri[99]).toBeCloseTo(0, 12); // p = 0 (döngü sonu)
    expect(Math.max(...tri)).toBeCloseTo(1, 12);
  });

  it('U-LFO-3 faz parametresi: 0,25 kaydırma sin tepesine; faz dt ile birikir', () => {
    const inst = makeLfo({ shape: 'sin', rate: 1, phase: 0.25 });
    expect(inst.read().value).toBeCloseTo(1, 12); // 0,5 + 0,5·sin(π/2)
    inst.setParams(Object.freeze({ ...paramDefaults(lfo), shape: 'saw', rate: 1, phase: 0.5 }), new Set(['shape', 'phase']));
    inst.update({ dt: 0.25, now: 0.25, outAspect: 1 });
    expect(inst.read().value).toBeCloseTo(0.75, 12); // acc 0,25 + faz 0,5
    // dt=0 / negatif / NaN fazı bozmaz
    for (const dt of [0, -1, NaN]) inst.update({ dt, now: 1, outAspect: 1 });
    expect(inst.read().value).toBeCloseTo(0.75, 12);
  });

  it('U-LFO-4 hız 1 → 4 Hz değişince sinüste ardışık fark ≤ π·4·dt (sıçrama yok); kare hızından bağımsız', () => {
    const dt = 1 / 60;
    const inst = makeLfo({ shape: 'sin', rate: 1 });
    const a = run(inst, dt, 70);
    inst.setParams(Object.freeze({ ...paramDefaults(lfo), shape: 'sin', rate: 4 }), ['rate']);
    const b = run(inst, dt, 70);
    const all = [...a, ...b];
    for (let i = 1; i < all.length; i++) expect(Math.abs(all[i] - all[i - 1])).toBeLessThanOrEqual(Math.PI * 4 * dt + 1e-9);
    // 1 s'de 30 fps ve 120 fps aynı faz
    const p30 = run(makeLfo({ shape: 'saw', rate: 0.7 }), 1 / 30, 30).at(-1);
    const p120 = run(makeLfo({ shape: 'saw', rate: 0.7 }), 1 / 120, 120).at(-1);
    expect(p30).toBeCloseTo(p120, 9);
  });

  it('U-LFO-5 setParams: changed yalnız ilgili anahtarı uygular; bozuk değer yok sayılır; dispose fırlatmaz', () => {
    const inst = makeLfo({ shape: 'saw', rate: 1 });
    inst.setParams(Object.freeze({ shape: 'square', rate: NaN, phase: 0 }), new Set(['rate'])); // rate NaN yok sayılır, shape değişmez
    inst.update({ dt: 0.25, now: 0.25, outAspect: 1 });
    expect(inst.read().value).toBeCloseTo(0.25, 12); // hâlâ saw, hız 1
    expect(() => inst.dispose()).not.toThrow();
  });
});

describe('U-AUD audio operatörü', () => {
  const frame = Object.freeze({ level: 0.4, bass: 0.5, mid: 0.2, treble: 0.1, flux: 0.3, onset: 0.9, beat: 0.8, bpm: 120 });
  const make = (audioInput, params = {}) => {
    const inst = audio.create({ inputs: audioInput === undefined ? {} : { audio: audioInput } });
    inst.setParams(Object.freeze({ ...paramDefaults(audio), ...params }));
    return inst;
  };

  it('frame() null ya da sağlayıcı yok → read() null (taban değer)', () => {
    expect(make({ frame: () => null }).read()).toBeNull();
    expect(make(undefined).read()).toBeNull();
    expect(make({}).read()).toBeNull();
  });

  it('kazanç 1: sağlayıcı değerleri aynen; bpm olduğu gibi', () => {
    expect(make({ frame: () => frame }).read()).toEqual(frame);
  });

  it('kazanç genlik çıkışlarına (level/bass/mid/treble/flux) uygulanır ve 1\'e kırpılır; onset/beat/bpm etkilenmez', () => {
    const inst = make({ frame: () => frame }, { gain: 3 });
    const r = inst.read();
    expect(r.level).toBeCloseTo(1, 12); // 1,2 → kırpıldı
    expect(r.mid).toBeCloseTo(0.6, 12);
    expect(r.treble).toBeCloseTo(0.3, 12);
    expect(r.onset).toBe(0.9);
    expect(r.beat).toBe(0.8);
    expect(r.bpm).toBe(120);
    inst.setParams(Object.freeze({ gain: 0 }), new Set(['gain']));
    expect(inst.read().bass).toBe(0);
  });

  it('sağlayıcı taşan/NaN değer verirse: kırpılır / NaN (bağlama o çıkış için tabana düşer)', () => {
    const r = make({ frame: () => ({ ...frame, bass: 5, mid: -1, bpm: 999, treble: NaN, flux: undefined }) }).read();
    expect(r.bass).toBe(1);
    expect(r.mid).toBe(0);
    expect(r.bpm).toBe(audio.outputs.bpm.max);
    expect(Number.isNaN(r.treble)).toBe(true);
    expect(Number.isNaN(r.flux)).toBe(true);
  });

  it('U-AUD-5 sağlayıcı kaynağı döngüde değişir: null → değer → null', () => {
    let f = null;
    const inst = make({ frame: () => f });
    expect(inst.read()).toBeNull();
    f = frame;
    expect(inst.read().level).toBe(0.4);
    f = null;
    expect(inst.read()).toBeNull();
    expect(() => inst.dispose()).not.toThrow();
  });
});

describe('inceleme #7: tek kaynak ve donmuş read()', () => {
  it('audio operatörünün bpmMax\'ı sağlayıcının config.inputs.audio.bpmMax\'ına eşit (bpm çıkış aralığı dahil)', () => {
    expect(audioConfig.bpmMax).toBe(config.inputs.audio.bpmMax);
    expect(audio.outputs.bpm.max).toBe(config.inputs.audio.bpmMax);
  });

  it('lfo ve audio read() donmuş nesne döndürür (köprü kopyalamaz)', () => {
    const l = lfo.create({});
    l.setParams(Object.freeze(paramDefaults(lfo)));
    expect(Object.isFrozen(l.read())).toBe(true);
    const f = Object.freeze({ level: 0.1, bass: 0.1, mid: 0.1, treble: 0.1, flux: 0.1, onset: 0, beat: 0, bpm: 0 });
    const a = audio.create({ inputs: { audio: { frame: () => f } } });
    a.setParams(Object.freeze(paramDefaults(audio)));
    expect(Object.isFrozen(a.read())).toBe(true);
  });
});
