// operators-edit-media.test.js: image, video, text, model `edit` beyanı ve `bounds()` (F9b-3a T63, K128/K129; ADR-0029 §2.6).
// Node'da WebGPU olmadan çalışır; ctx sahte (ctx.assets elle çözülür), parametreler varsayılan.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { validateManifest, paramDefaults } from '../../src/operators/validate.js';
import { reservedParamKeys } from '../../src/operators/registry.js';
import { config } from '../../src/config.js';
import image from '../../src/operators/image/index.js';
import video from '../../src/operators/video/index.js';
import text from '../../src/operators/text/index.js';
import model from '../../src/operators/model/index.js';
import { imageConfig as IC } from '../../src/operators/image/config.js';
import { modelConfig as MC } from '../../src/operators/model/config.js';
import { textConfig as TC } from '../../src/operators/text/config.js';
import { projectExtent } from '../../src/operators/model/fit.js';

const vopts = (folder) => ({ folder, reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern });
const frozen = (m, over = {}) => Object.freeze({ ...paramDefaults(m), ...over });
const fontJson = (atlas) => JSON.parse(readFileSync(new URL(`../../public/fonts/msdf/${atlas}.json`, import.meta.url), 'utf8'));
const okBounds = (b) => {
  expect(Number.isFinite(b.w) && b.w > 0).toBe(true);
  expect(Number.isFinite(b.h) && b.h > 0).toBe(true);
};
const DEG = Math.PI / 180;

function makeAssets() {
  const pending = [];
  const defer = (kind) => (id) => new Promise((resolve, reject) => pending.push({ kind, id, resolve, reject }));
  return {
    pending,
    texture: vi.fn(defer('texture')),
    video: vi.fn(defer('video')),
    gltf: vi.fn(defer('gltf')),
    release: vi.fn(),
    placeholder: vi.fn(({ width, height }) => new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial())),
    font: vi.fn(async (id) => ({ id, font: fontJson(id), texture: new THREE.Texture() })),
  };
}
const makeCtx = () => ({ opacity: uniform(1), space: { outAspect: () => 16 / 9 }, assets: makeAssets() });
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('K128 edit beyanı (image, video, text, model)', () => {
  const expected = {
    image: { m: image, size: { h: 'height' }, rotation: 'rotation' },
    video: { m: video, size: { h: 'height' }, rotation: 'rotation' },
    text: { m: text, size: { s: 'size' }, rotation: 'rotation' },
    model: { m: model, size: { s: 'size' }, rotation: null },
  };
  for (const [id, { m, size, rotation }] of Object.entries(expected)) {
    it(`${id}: edit değeri; anahtarlar var ve number; manifest geçerli`, () => {
      expect(m.edit).toEqual({ pos: ['x', 'y'], rotation, size });
      const keys = [...m.edit.pos, ...(rotation ? [rotation] : []), ...Object.values(size)];
      for (const k of keys) expect(m.params[k]?.type, `${id}.${k}`).toBe('number');
      expect(validateManifest(m, vopts(id))).toEqual([]);
    });
  }
});

describe('K129 bounds(): image ve video', () => {
  for (const [name, m, req] of [['image', image, 'texture'], ['video', video, 'video']]) {
    it(`${name}: yüklenmemişken w = height × yer tutucu oranı; yüklenince height × medya oranı`, async () => {
      const ctx = makeCtx();
      const inst = m.create(ctx);
      inst.setParams(frozen(m));
      const h = IC.defaults.height;
      expect(inst.bounds()).toEqual({ w: h * IC.placeholderAspect, h });
      okBounds(inst.bounds());
      inst.setParams(frozen(m, { src: 'a1' }), ['src']);
      ctx.assets.pending.find((p) => p.kind === req).resolve({ texture: new THREE.Texture(), video: { paused: true, pause() {}, play: () => Promise.resolve() }, width: 400, height: 100 });
      await flush();
      expect(inst.bounds().w).toBeCloseTo(h * 4);
      inst.setParams(frozen(m, { src: 'a1', height: 0.5 }), ['height']);
      expect(inst.bounds()).toEqual({ w: 2, h: 0.5 });
    });
    it(`${name}: dispose sonrası fırlatmaz, sonlu pozitif`, () => {
      const inst = m.create(makeCtx());
      inst.setParams(frozen(m));
      inst.dispose();
      expect(() => inst.bounds()).not.toThrow();
      okBounds(inst.bounds());
    });
  }
});

describe('K129 bounds(): text', () => {
  async function make(over = {}) {
    const inst = await text.create(makeCtx());
    inst.setParams(frozen(text, over));
    return inst;
  }
  it("'Merhaba' varsayılan: w > 0, h > 0; h = size (tek satır)", async () => {
    const inst = await make();
    const b = inst.bounds();
    okBounds(b);
    expect(b.h).toBeCloseTo(TC.defaults.size);
    expect(b.w).toBeGreaterThan(b.h); // 7 karakter satır yüksekliğinden geniş
  });
  it('ölçüm gerçek yerleşimden: size iki katına → w, h iki katı; daha uzun metin daha geniş; iki satır h ikiye katlanır', async () => {
    const inst = await make();
    const b1 = { ...inst.bounds() };
    inst.setParams(frozen(text, { size: TC.defaults.size * 2 }), ['size']);
    expect(inst.bounds().w).toBeCloseTo(b1.w * 2);
    expect(inst.bounds().h).toBeCloseTo(b1.h * 2);
    inst.setParams(frozen(text, { text: 'Merhaba dünya' }), ['text']);
    expect(inst.bounds().w).toBeGreaterThan(b1.w);
    inst.setParams(frozen(text, { text: 'a\nb' }), ['text']);
    expect(inst.bounds().h).toBeCloseTo(TC.defaults.size * 2 * 2, 5); // size şu an 2 x varsayılan, 2 satır
  });
  it('hiza: left → ox > 0 (= w/2), right → ox < 0, center → 0; oy = 0', async () => {
    const left = await make({ align: 'left' });
    const bl = left.bounds();
    expect(bl.ox).toBeCloseTo(bl.w / 2, 5);
    expect(bl.oy).toBe(0);
    const right = await make({ align: 'right' });
    expect(right.bounds().ox).toBeCloseTo(-right.bounds().w / 2, 5);
    const mid = await make({ align: 'center' });
    expect(mid.bounds().ox).toBe(0);
  });
  it('boş metin ve dispose sonrası: sonlu pozitif, fırlatmaz; önbellek (aynı nesne)', async () => {
    const inst = await make({ text: '' });
    okBounds(inst.bounds());
    expect(inst.bounds()).toBe(inst.bounds());
    inst.dispose();
    expect(() => inst.bounds()).not.toThrow();
    okBounds(inst.bounds());
  });
});

describe('K129 bounds(): model', () => {
  const boxScene = (sx, sy, sz) => {
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshStandardMaterial()));
    return scene;
  };
  it('yüklenmemişken yer tutucu ölçüsü: size·placeholderAspect × size', () => {
    const inst = model.create(makeCtx());
    inst.setParams(frozen(model));
    const A = MC.placeholderAspect;
    expect(inst.bounds().w).toBeCloseTo(1 * A);
    expect(inst.bounds().h).toBeCloseTo(1);
    inst.setParams(frozen(model, { size: 0.4 }), ['size']);
    expect(inst.bounds().w).toBeCloseTo(0.4 * A);
    expect(inst.bounds().h).toBeCloseTo(0.4);
  });
  it('yüklenince h = size, w = en-boy × size; Y dönüşü 90° w\'yi derinliğe çevirir; önbellek', async () => {
    const ctx = makeCtx();
    const inst = model.create(ctx);
    inst.setParams(frozen(model, { src: 'm1' }));
    ctx.assets.pending.find((p) => p.kind === 'gltf').resolve({ scene: boxScene(2, 1, 0.5) });
    await flush();
    let b = inst.bounds();
    expect(b.h).toBeCloseTo(1);
    expect(b.w).toBeCloseTo(2);
    expect(inst.bounds()).toBe(inst.bounds());
    inst.setParams(frozen(model, { src: 'm1', rotY: 90 }), ['rotY']);
    b = inst.bounds();
    expect(b.w).toBeCloseTo(0.5);
    expect(b.h).toBeCloseTo(1);
    inst.dispose();
    expect(() => inst.bounds()).not.toThrow();
    okBounds(inst.bounds());
  });
  it('projectExtent: dönüşsüz = kutu; rotX 90° h = derinlik; köşe noktaları ile tutarlı', () => {
    expect(projectExtent([2, 1, 0.5], 0, 0)).toEqual({ w: 2, h: 1 });
    const e = projectExtent([2, 1, 0.5], 90 * DEG, 0);
    expect(e.w).toBeCloseTo(2);
    expect(e.h).toBeCloseTo(0.5);
    const rx = 30 * DEG, ry = 50 * DEG;
    const eul = new THREE.Euler(rx, ry, 0);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const v = new THREE.Vector3(sx, sy * 0.5, sz * 0.25).applyEuler(eul);
      minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
    }
    const p = projectExtent([2, 1, 0.5], rx, ry);
    expect(p.w).toBeCloseTo(maxX - minX);
    expect(p.h).toBeCloseTo(maxY - minY);
  });
});
