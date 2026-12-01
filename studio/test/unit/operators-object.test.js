// operators-object.test.js: line ve text operatörleri (K17, U-OBJ-1..6; F6a T4). Node'da WebGPU olmadan çalışır:
// materyaller ve geometri kurulur, GPU'ya çizilmez. Atlas yükleyici sahte: gerçek JSON, boş doku.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { validateManifest, paramDefaults } from '../../src/operators/validate.js';
import { reservedParamKeys, operators } from '../../src/operators/registry.js';
import { config } from '../../src/config.js';
import line from '../../src/operators/line/index.js';
import text from '../../src/operators/text/index.js';
import { lineConfig as LC } from '../../src/operators/line/config.js';
import { textConfig as TC } from '../../src/operators/text/config.js';
import { ribbonVertexCount, ribbonIndexCount, ribbonPoint, waveGate, advancePhase, createRibbonGeometry } from '../../src/operators/line/ribbon.js';
import { sanitizeText, atlasCodes, anchorOf } from '../../src/operators/text/layout.js';

const vopts = (folder) => ({ folder, reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern });
const frozen = (m, over = {}) => Object.freeze({ ...paramDefaults(m), ...over });

const fontJson = (atlas) => JSON.parse(readFileSync(new URL(`../../public/fonts/msdf/${atlas}.json`, import.meta.url), 'utf8'));
function fakeAssets() {
  const textures = [];
  return {
    textures,
    font: vi.fn(async (id) => {
      const texture = new THREE.Texture();
      textures.push(texture);
      return { id, font: fontJson(id), texture };
    }),
  };
}
// three `a.mul(b)` sonucunu VarNode içinde döndürebilir: işlem düğümüne iner
const unwrap = (n) => (n.isVarNode ? n.node : n);
const makeCtx = () => ({ opacity: uniform(1), space: { outAspect: () => 16 / 9 }, assets: fakeAssets() });

describe('U-OBJ-1 manifest', () => {
  for (const [name, m] of [['line', line], ['text', text]]) {
    it(`${name}: validateManifest geçer, object, opacity tanımlamaz, thumbnail var, kayıtta`, () => {
      expect(validateManifest(m, vopts(name))).toEqual([]);
      expect(m.kind).toBe('object');
      expect(m.params.opacity).toBeUndefined();
      expect(m.thumbnail).toMatch(/<svg/);
      expect(operators.has(name)).toBe(true);
      const temel = Object.values(m.params).filter((p) => p.group === 'temel');
      expect(temel.length).toBeGreaterThanOrEqual(5);
      expect(temel.length).toBeLessThanOrEqual(8);
    });
  }
  it('line anahtarları ve varsayılanları config\'ten', () => {
    expect(Object.keys(line.params).sort()).toEqual(['amplitude', 'color', 'length', 'rotation', 'speed', 'thickness', 'waves', 'x', 'y']);
    expect(paramDefaults(line)).toEqual({ ...LC.defaults });
  });
  it('text anahtarları, enum seçenekleri, maxLength config\'ten', () => {
    expect(Object.keys(text.params).sort()).toEqual(['align', 'color', 'font', 'rotation', 'size', 'text', 'x', 'y']);
    expect(text.params.font.options.map((o) => o.value)).toEqual(['manrope', 'dmmono']);
    expect(text.params.font.default).toBe('manrope');
    expect(text.params.align.options.map((o) => o.value)).toEqual(['left', 'center', 'right']);
    expect(text.params.text.maxLength).toBe(TC.maxLength);
  });
  it('bindable: color/text/font/align bağlanamaz değil, yalnız sayılar bindable', () => {
    for (const m of [line, text]) {
      for (const p of Object.values(m.params)) if (p.type !== 'number') expect(p.bindable).toBeUndefined();
    }
  });
});

describe('U-OBJ-2 line şerit geometrisi', () => {
  it('köşe ve indeks sayısı config segment sayısıyla tutarlı', () => {
    const g = createRibbonGeometry(LC.segments);
    expect(g.attributes.position.count).toBe(ribbonVertexCount(LC.segments));
    expect(g.attributes.position.count).toBe(2 * (LC.segments + 1));
    expect(g.index.count).toBe(ribbonIndexCount(LC.segments));
    expect(Object.keys(g.attributes)).toEqual(['position']); // WebGPU 8 vertex buffer sınırı: tek buffer
    g.dispose();
  });
  it('indeksler köşe sayısı içinde, u 0..1 artan, yan ±1', () => {
    const g = createRibbonGeometry(8);
    const pos = g.attributes.position.array;
    expect(Math.max(...g.index.array)).toBe(ribbonVertexCount(8) - 1);
    for (let i = 0; i <= 8; i++) {
      expect(pos[i * 6]).toBeCloseTo(i / 8);
      expect(pos[i * 6 + 1]).toBe(-1);
      expect(pos[i * 6 + 4]).toBe(1);
    }
    expect(() => createRibbonGeometry(0)).toThrow(RangeError);
  });
  it('waves 0 düz: genlik ne olursa olsun merkez çizgi y = 0, ve her fazda', () => {
    for (const phase of [0, 0.13, 0.5, 0.9]) {
      for (const u of [0, 0.3, 1]) {
        const [, y0] = ribbonPoint({ u, side: -1, length: 1, thickness: 0.02, amplitude: 0.4, waves: 0, phase, flatBelow: LC.flatBelowWaves });
        const [, y1] = ribbonPoint({ u, side: 1, length: 1, thickness: 0.02, amplitude: 0.4, waves: 0, phase, flatBelow: LC.flatBelowWaves });
        expect(y0).toBeCloseTo(-0.01);
        expect(y1).toBeCloseTo(0.01);
      }
    }
    expect(waveGate(0, LC.flatBelowWaves)).toBe(0);
    expect(waveGate(LC.flatBelowWaves, LC.flatBelowWaves)).toBe(1);
    expect(waveGate(LC.flatBelowWaves * 3, LC.flatBelowWaves)).toBe(1);
  });
  it('dalga genliği: tepe noktası ±amplitude, kalınlık dikey ölçüde thickness', () => {
    const base = { length: 1, thickness: 0.02, amplitude: 0.3, waves: 1, phase: 0, flatBelow: LC.flatBelowWaves };
    // waves 1, faz 0: tepe u = 0,25 (sin = 1); eğim 0 → kalınlık dikey
    const [, top] = ribbonPoint({ ...base, u: 0.25, side: 1 });
    const [, bot] = ribbonPoint({ ...base, u: 0.25, side: -1 });
    expect(top - bot).toBeCloseTo(0.02, 5);
    expect((top + bot) / 2).toBeCloseTo(0.3, 5);
  });
  it('eğimli yerde kalınlık eğriye dik ölçülür (şerit incelmez)', () => {
    const base = { length: 1, thickness: 0.02, amplitude: 0.1, waves: 3, phase: 0.1, flatBelow: LC.flatBelowWaves };
    for (const u of [0, 0.1, 0.37, 0.8]) {
      const a = ribbonPoint({ ...base, u, side: -1 });
      const b = ribbonPoint({ ...base, u, side: 1 });
      expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(0.02, 6);
    }
  });
  it('faz birikimi: ardışık fark = speed·dt (tur), [0,1) içinde, ters yön sarar', () => {
    let p = 0;
    const dt = 1 / 60;
    for (const speed of [0.5, 3.7, -1.2]) {
      for (let i = 0; i < 300; i++) {
        const n = advancePhase(p, speed, dt);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThan(1);
        const d = Math.abs(((n - p + 1.5) % 1) - 0.5); // sarmal farkı
        expect(d).toBeLessThanOrEqual(Math.abs(speed) * dt + 1e-9);
        p = n;
      }
    }
  });
  it('speed değişince faz sıçramaz (örnek üzerinden)', () => {
    const inst = line.create(makeCtx());
    inst.setParams(frozen(line, { speed: 1 }));
    const read = () => Number(inst.stats()[0].value);
    for (let i = 0; i < 10; i++) inst.update({ dt: 1 / 60, now: 0, outAspect: 1.78 });
    const before = read();
    inst.setParams(frozen(line, { speed: 4 }), ['speed']);
    inst.update({ dt: 1 / 60, now: 0, outAspect: 1.78 });
    const d = read() - before;
    expect(Math.abs(d)).toBeLessThanOrEqual((4 / 60) + 1e-3);
    inst.dispose();
  });
});

describe('U-OBJ-3 line örneği', () => {
  it('opaklık düğümü ctx.opacity, yalnız değişen uygulanır, dispose sayaçları', () => {
    const ctx = makeCtx();
    const inst = line.create(ctx);
    const mesh = inst.objects[0];
    expect(mesh.material.opacityNode).toBe(ctx.opacity);
    expect(mesh.material.transparent).toBe(true);
    inst.setParams(frozen(line));
    expect(mesh.position.x).toBe(0);
    inst.setParams(frozen(line, { x: 0.4, y: -0.2, rotation: 90, color: '#ff0000' }), new Set(['x', 'y']));
    expect(mesh.position.x).toBeCloseTo(0.4);
    expect(mesh.rotation.z).toBe(0); // rotation değişenler listesinde yok
    expect(mesh.material.color.r).toBe(1); // varsayılan beyaz; color uygulanmadı
    expect(mesh.material.color.g).toBe(1);
    inst.setParams(frozen(line, { rotation: 90, color: '#ff0000' }), ['rotation', 'color']);
    expect(mesh.rotation.z).toBeCloseTo(Math.PI / 2);
    expect(mesh.material.color.g).toBe(0);
    let n = 0;
    mesh.geometry.addEventListener('dispose', () => n++);
    mesh.material.addEventListener('dispose', () => n++);
    inst.dispose();
    expect(n).toBe(2);
  });
});

describe('U-OBJ-4 text yerleşim yardımcıları', () => {
  const codes = atlasCodes(fontJson('manrope-700'));
  it('Türkçe harfler eksik değil, çizilmeyen karakter listelenir', () => {
    expect(sanitizeText('ĞÜŞİÖÇ ğüşıöç', codes).missing).toEqual([]);
    const r = sanitizeText('a漢b漢\r\nc😀', codes);
    expect(r.text).toBe('ab\nc');
    expect(r.missing).toEqual(['漢', '😀']);
  });
  it('boş ve null metin', () => {
    expect(sanitizeText('', codes)).toEqual({ text: '', missing: [] });
    expect(sanitizeText(null, codes)).toEqual({ text: '', missing: [] });
  });
  it('çapa: hizaya göre x, blok ortası y', () => {
    const l = { width: 200, height: 70, lineHeight: 50, linesTotal: 2 };
    expect(anchorOf(l, 'left').ax).toBe(0);
    expect(anchorOf(l, 'center').ax).toBe(100);
    expect(anchorOf(l, 'right').ax).toBe(200);
    expect(anchorOf(l, 'center').cy).toBeCloseTo(-70 + 50);
  });
});

describe('U-OBJ-5 text örneği', () => {
  async function make() {
    const ctx = makeCtx();
    const inst = await text.create(ctx);
    return { ctx, inst, root: inst.objects[0], mesh: inst.objects[0].children[0] };
  }
  const glyphs = (inst) => Number(inst.stats()[0].value);

  it('iki atlası da ctx.assets.font ile yükler (config atlas adları)', async () => {
    const { ctx } = await make();
    expect(ctx.assets.font.mock.calls.map((c) => c[0])).toEqual(Object.values(TC.fonts).map((f) => f.atlas));
  });
  it('opaklık: her materyalin opacityNode\'u ctx.opacity ile çarpılır', async () => {
    const { ctx, inst, mesh } = await make();
    inst.setParams(frozen(text));
    const node = mesh.material.opacityNode;
    expect(unwrap(node).aNode).toBe(ctx.opacity); // ctx.opacity.mul(kendi opaklık x kapsama)
    inst.setParams(frozen(text, { font: 'dmmono' }));
    expect(unwrap(mesh.material.opacityNode).aNode).toBe(ctx.opacity);
  });
  it('varsayılan metin glif üretir; boş metinde 0 glif ve görünmez', async () => {
    const { inst, mesh } = await make();
    inst.setParams(frozen(text));
    expect(glyphs(inst)).toBe('Merhaba'.length);
    expect(mesh.visible).toBe(true);
    inst.setParams(frozen(text, { text: '' }), ['text']);
    expect(glyphs(inst)).toBe(0);
    expect(mesh.visible).toBe(false);
    inst.setParams(frozen(text, { text: ' \n ' }), ['text']);
    expect(glyphs(inst)).toBe(0);
  });
  it('Türkçe metin: 12 harf 12 glif (satır sonu ve boşluk glif değil)', async () => {
    const { inst } = await make();
    inst.setParams(frozen(text, { text: 'ĞÜŞİÖÇ\nğüşıöç' }));
    expect(glyphs(inst)).toBe(12);
  });
  it('atlasta olmayan karakter çizilmez, karakter başına tek warn', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { inst } = await make();
    inst.setParams(frozen(text, { text: 'a漢b' }));
    expect(glyphs(inst)).toBe(2);
    inst.setParams(frozen(text, { text: 'a漢漢b' }), ['text']);
    inst.setParams(frozen(text, { text: '漢' }), ['text']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/U\+6F22/);
    warn.mockRestore();
  });
  it('DM Mono atlasında ₺ yok: tek warn, Manrope\'ta var', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { inst } = await make();
    inst.setParams(frozen(text, { text: '₺5', font: 'manrope' }));
    expect(warn).not.toHaveBeenCalled();
    expect(glyphs(inst)).toBe(2);
    inst.setParams(frozen(text, { text: '₺5', font: 'dmmono' }), ['font']);
    expect(glyphs(inst)).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
  it('size yalnız ölçeği değiştirir (geometri aynı), satır yüksekliği = size', async () => {
    const { inst, mesh } = await make();
    inst.setParams(frozen(text));
    const geo = mesh.geometry;
    inst.setParams(frozen(text, { size: 0.6 }), ['size']);
    expect(mesh.geometry).toBe(geo);
    const lh = fontJson('manrope-700').common.lineHeight;
    expect(mesh.scale.x).toBeCloseTo(0.6 / lh);
    expect(mesh.scale.y).toBeCloseTo(-0.6 / lh); // atlas y aşağı
  });
  it('konum/döndürme çapa grubunda; metin/hizalama değişimi geometriyi yeniler ve eskiyi bırakır', async () => {
    const { inst, root, mesh } = await make();
    inst.setParams(frozen(text));
    inst.setParams(frozen(text, { x: 0.5, y: 0.25, rotation: 90 }), ['x', 'y', 'rotation']);
    expect(root.position.x).toBeCloseTo(0.5);
    expect(root.rotation.z).toBeCloseTo(Math.PI / 2);
    const old = mesh.geometry;
    let disposed = 0;
    old.addEventListener('dispose', () => disposed++);
    inst.setParams(frozen(text, { text: 'Başka' }), ['text']);
    expect(mesh.geometry).not.toBe(old);
    expect(disposed).toBe(1);
    // hizalama: sol → blok sağa, orta → merkezde (x çapası)
    inst.setParams(frozen(text, { text: 'Başka', align: 'left' }), ['align']);
    const leftX = mesh.position.x;
    inst.setParams(frozen(text, { text: 'Başka', align: 'right' }), ['align']);
    expect(mesh.position.x).toBeLessThan(leftX);
    expect(leftX).toBeCloseTo(0);
  });
  it('dispose: geometri ve her iki materyal bırakılır; ortak doku ctx.assets\'in', async () => {
    const { ctx, inst, mesh } = await make();
    inst.setParams(frozen(text));
    let n = 0;
    const mats = new Set();
    mats.add(mesh.material);
    inst.setParams(frozen(text, { font: 'dmmono' }), ['font']);
    mats.add(mesh.material);
    expect(mats.size).toBe(2);
    mesh.geometry.addEventListener('dispose', () => n++);
    for (const m of mats) m.addEventListener('dispose', () => n++);
    const texDisposed = vi.fn();
    for (const t of ctx.assets.textures) t.addEventListener('dispose', texDisposed);
    inst.dispose();
    expect(n).toBe(3);
    expect(texDisposed).not.toHaveBeenCalled();
  });
});

describe('U-OBJ-6 sayılar config\'te', () => {
  it('line ve text aralıkları geçerli, varsayılanlar aralıkta', () => {
    for (const [c, m] of [[LC, line], [TC, text]]) {
      for (const [k, r] of Object.entries(c.ranges)) {
        expect(r.min).toBeLessThan(r.max);
        expect(c.defaults[k]).toBeGreaterThanOrEqual(r.min);
        expect(c.defaults[k]).toBeLessThanOrEqual(r.max);
        expect(m.params[k].min).toBe(r.min);
      }
    }
  });
});
