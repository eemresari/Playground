// operators-audioViz.test.js: audioViz operatör manifesti ve davranışı (K101, K106, K107; F9b2 T56). Node'da WebGPU yok:
// geometri ve materyal kurulur, GPU'ya çizilmez. Ses girdisi sahte (`ctx.inputs.audio.raw`).
import { describe, it, expect } from 'vitest';
import { uniform } from 'three/tsl';
import { validateManifest, paramDefaults } from '../../src/operators/validate.js';
import { reservedParamKeys, operators, registryErrors } from '../../src/operators/registry.js';
import { config } from '../../src/config.js';
import audioViz from '../../src/operators/audioViz/index.js';
import { audioVizConfig as C } from '../../src/operators/audioViz/config.js';

const vopts = { folder: 'audioViz', reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern };
const fakeRaw = () => ({
  wave: Float32Array.from({ length: 2048 }, (_, i) => Math.sin(i / 20)),
  spectrum: Uint8Array.from({ length: 1024 }, (_, i) => (i * 7) % 256),
  sampleRate: 48000,
});
const makeCtx = (raw) => ({ opacity: uniform(1), inputs: { audio: { status: 'running', frame: () => null, raw: () => raw.current } } });
const allFinite = (ops) => ops.every((m) => Array.from(m.geometry.attributes.position.array).every(Number.isFinite));

describe('audioViz manifest (K101)', () => {
  it('validateManifest geçer, object, needs audio, opacity yok, kayıtta, registryErrors boş', () => {
    expect(validateManifest(audioViz, vopts)).toEqual([]);
    expect(audioViz.kind).toBe('object');
    expect(audioViz.needs).toEqual(['audio']);
    expect(audioViz.params.opacity).toBeUndefined();
    expect(audioViz.thumbnail).toMatch(/<svg/);
    expect(operators.has('audioViz')).toBe(true);
    expect(registryErrors).toEqual([]);
  });
  it('form seçenekleri wave|bars|circle, varsayılanlar config\'ten ve aralıkta', () => {
    expect(audioViz.params.form.options.map((o) => o.value)).toEqual(['wave', 'bars', 'circle']);
    expect(paramDefaults(audioViz)).toEqual({ ...C.defaults });
    for (const [k, r] of Object.entries(C.ranges)) {
      expect(C.defaults[k]).toBeGreaterThanOrEqual(r.min);
      expect(C.defaults[k]).toBeLessThanOrEqual(r.max);
    }
  });
  it('yalnız sayılar bindable; temel grup ≤ 8', () => {
    for (const p of Object.values(audioViz.params)) {
      if (p.type === 'number') expect(p.bindable).toBe(true);
      else expect(p.bindable).toBeUndefined();
    }
    expect(Object.values(audioViz.params).filter((p) => p.group === 'temel').length).toBeLessThanOrEqual(8);
  });
});

describe('audioViz create/update (K106, K107)', () => {
  for (const form of ['wave', 'bars', 'circle']) {
    for (const data of ['auto', 'waveform', 'spectrum']) {
      it(`${form}/${data}: raw null ve dolu iken köşeler sonlu, stats Ses`, () => {
        const raw = { current: null };
        const inst = audioViz.create(makeCtx(raw));
        inst.setParams({ ...paramDefaults(audioViz), form, data }, null);
        for (let i = 0; i < 3; i++) inst.update({ dt: 1 / 60 });
        expect(allFinite(inst.objects)).toBe(true);
        expect(inst.stats()[0]).toEqual({ label: 'Ses', value: 'kapalı' });
        raw.current = fakeRaw();
        for (let i = 0; i < 3; i++) inst.update({ dt: 1 / 60 });
        expect(allFinite(inst.objects)).toBe(true);
        expect(inst.stats()[0].value).toBe('çalışıyor');
        inst.dispose();
      });
    }
  }
  it('ctx.inputs yok iken de çökmez', () => {
    const inst = audioViz.create({ opacity: uniform(1) });
    inst.setParams(paramDefaults(audioViz), null);
    inst.update({ dt: 0.016 });
    expect(allFinite(inst.objects)).toBe(true);
    inst.dispose();
  });
  it('sessizde bar thickness yüksekliğinde, sesle yükselir; form değişince görünürlük', () => {
    const raw = { current: null };
    const inst = audioViz.create(makeCtx(raw));
    const params = { ...paramDefaults(audioViz), smoothing: 0, thickness: 0.05 };
    inst.setParams(params, null);
    const [ribbon, bar] = inst.objects;
    expect(bar.visible).toBe(true);
    expect(ribbon.visible).toBe(false);
    inst.update({ dt: 1 / 60 });
    const pos = bar.geometry.attributes.position.array;
    expect(pos[7]).toBeCloseTo(0.05, 6);
    expect(bar.geometry.drawRange.count).toBe(6 * C.defaultBars);
    raw.current = fakeRaw();
    inst.update({ dt: 1 / 60 });
    expect(Math.max(...Array.from({ length: C.defaultBars }, (_, i) => pos[12 * i + 7]))).toBeGreaterThan(0.1);
    inst.setParams({ ...params, form: 'circle' }, new Set(['form']));
    expect(bar.visible).toBe(false);
    expect(ribbon.visible).toBe(true);
    inst.dispose();
  });
  it('bars config.maxBars üstünde kırpılır; bar sayısı değişince drawRange değişir, geometri yeniden kurulmaz', () => {
    const inst = audioViz.create(makeCtx({ current: fakeRaw() }));
    const bar = inst.objects[1];
    const geo = bar.geometry;
    inst.setParams({ ...paramDefaults(audioViz), bars: 1000 }, null);
    inst.update({ dt: 1 / 60 }); // çizim update'te (setParams yalnız parametreyi saklar)
    expect(bar.geometry.drawRange.count).toBe(6 * C.maxBars);
    inst.setParams({ ...paramDefaults(audioViz), bars: 10 }, new Set(['bars']));
    inst.update({ dt: 1 / 60 });
    expect(bar.geometry.drawRange.count).toBe(60);
    expect(bar.geometry).toBe(geo);
    inst.dispose();
  });
  it('setParams yalnız değişeni uygular: konum/döndürme/renk', () => {
    const inst = audioViz.create(makeCtx({ current: null }));
    const base = paramDefaults(audioViz);
    inst.setParams(base, null);
    inst.setParams({ ...base, x: 0.5, y: -0.25, rotation: 90, color: '#ff0000' }, new Set(['x']));
    expect(inst.objects[0].position.x).toBeCloseTo(0.5);
    expect(inst.objects[0].position.y).toBe(0); // y changed'da yok
    expect(inst.objects[0].rotation.z).toBe(0);
    inst.setParams({ ...base, x: 0.5, y: -0.25, rotation: 90 }, new Set(['y', 'rotation']));
    expect(inst.objects[1].position.y).toBeCloseTo(-0.25);
    expect(inst.objects[1].rotation.z).toBeCloseTo(Math.PI / 2);
    inst.dispose();
  });
  it('dispose geometri ve materyali bırakır (1/1 iki geometri, 1 materyal)', () => {
    const inst = audioViz.create(makeCtx({ current: null }));
    const counts = { geo: 0, mat: 0 };
    for (const o of inst.objects) o.geometry.addEventListener('dispose', () => counts.geo++);
    inst.objects[0].material.addEventListener('dispose', () => counts.mat++);
    inst.dispose();
    expect(counts).toEqual({ geo: 2, mat: 1 });
  });
});
