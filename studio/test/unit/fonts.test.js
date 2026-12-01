// fonts.test.js: MSDF atlasları ve ctx.assets.font (K13, U-FONT-1..2; F6a T4). Node'da çalışır, GPU/ağ yok.
import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import * as THREE from 'three/webgpu';
import { textConfig as TC } from '../../src/operators/text/config.js';
import { atlasCharset, missingInFont, missingChars } from '../../scripts/make-font-atlas.mjs';
import { config as platformConfig } from '../../src/config.js';
import { createAssets } from '../../src/core/render/assets.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(resolve(root, p));
const atlasJson = (f) => JSON.parse(read(`${TC.atlas.outDir}/${f.atlas}.json`).toString());
const TURKISH = 'ğĞşŞıİçÇöÖüÜ';

describe('U-FONT-1 atlas JSON karakter kapsamı', () => {
  for (const [key, f] of Object.entries(TC.fonts)) {
    describe(key, () => {
      const json = atlasJson(f);
      const have = new Set(json.chars.map((c) => c.id));
      it('ASCII 32-126 ve Türkçe harflerin tümü var (eksik 0)', () => {
        const need = [];
        for (let c = TC.atlas.asciiFrom; c <= TC.atlas.asciiTo; c++) need.push(String.fromCharCode(c));
        need.push(...TURKISH);
        expect(need.filter((ch) => !have.has(ch.codePointAt(0)))).toEqual([]);
      });
      it('config.atlas.required Türkçe kümesini kapsar', () => {
        for (const ch of TURKISH) expect(TC.atlas.required).toContain(ch);
      });
      it('ek karakterler: yalnız kaynak fontta olmayanlar eksik (DM Mono ₺)', () => {
        const missing = [...TC.atlas.extra].filter((ch) => !have.has(ch.codePointAt(0)));
        expect(missing).toEqual(key === 'dmmono' ? ['₺'] : []);
      });
      it('tek sayfa, tür MSDF, PNG dosyası var ve adı JSON\'da', () => {
        expect(json.pages).toEqual([`${f.atlas}.png`]);
        expect(json.distanceField.fieldType).toBe('msdf');
        expect(json.common.pages).toBe(1);
        expect([json.common.scaleW, json.common.scaleH]).toEqual(TC.atlas.textureSize);
        const png = resolve(root, TC.atlas.outDir, `${f.atlas}.png`);
        expect(existsSync(png)).toBe(true);
        expect(read(`${TC.atlas.outDir}/${f.atlas}.png`).subarray(1, 4).toString()).toBe('PNG');
        expect(statSync(png).size).toBeGreaterThan(10_000);
      });
      it('Türkçe glifler çizilebilir (boş değil)', () => {
        for (const ch of TURKISH) {
          const g = json.chars.find((c) => c.id === ch.codePointAt(0));
          expect(g.width * g.height, ch).toBeGreaterThan(0);
        }
      });
    });
  }
});

describe('U-FONT-2 lisans ve kaynak dosyaları', () => {
  it('assets-src/fonts: OFL.txt (her iki yazı tipi) ve kaynak TTF\'ler repoda', () => {
    const ofl = read(`${TC.atlas.sourceDir}/OFL.txt`).toString();
    expect(ofl).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i);
    expect(ofl).toMatch(/Manrope/);
    expect(ofl).toMatch(/DM Mono/);
    for (const f of Object.values(TC.fonts)) expect(existsSync(resolve(root, TC.atlas.sourceDir, f.source))).toBe(true);
  });
  it('kaynak TTF Türkçe glifleri taşır (betik aynı denetimi yapar)', () => {
    for (const f of Object.values(TC.fonts)) {
      expect(missingInFont(read(`${TC.atlas.sourceDir}/${f.source}`), TURKISH)).toEqual([]);
    }
    expect(missingInFont(read(`${TC.atlas.sourceDir}/${TC.fonts.dmmono.source}`), '₺')).toEqual(['₺']);
  });
  it('charset yardımcıları', () => {
    const cs = atlasCharset();
    expect(cs.length).toBe(new Set(cs).size);
    expect(cs).toContain('ğ');
    expect(cs).toContain('~');
    expect(missingChars({ chars: [{ id: 97 }] }, 'ab')).toEqual(['b']);
  });
  it('config atlas adları public/fonts/msdf dosya adlarıyla bire bir', () => {
    for (const f of Object.values(TC.fonts)) expect(f.atlas).toMatch(/^[a-z0-9][a-z0-9-]*$/);
    expect(TC.atlas.outDir).toBe('public/fonts/msdf');
  });
});

describe('ctx.assets.font (assets.js)', () => {
  const make = (extra = {}) => {
    const loadJson = vi.fn(async (url) => ({ url, chars: [] }));
    const loadTexture = vi.fn(async () => new THREE.Texture());
    return { loadJson, loadTexture, assets: createAssets({ config: { ...platformConfig.assets, baseUrl: './' }, loadJson, loadTexture, ...extra }) };
  };
  it('göreli URL (<fontDir>/<id>.json/.png), önbellekli: aynı söz', async () => {
    const { assets, loadJson, loadTexture } = make();
    const a = assets.font('manrope-700');
    const b = assets.font('manrope-700');
    expect(a).toBe(b);
    const r = await a;
    expect(loadJson).toHaveBeenCalledTimes(1);
    expect(loadJson).toHaveBeenCalledWith('./fonts/msdf/manrope-700.json');
    expect(loadTexture).toHaveBeenCalledWith('./fonts/msdf/manrope-700.png');
    expect(r.id).toBe('manrope-700');
    expect(r.texture.colorSpace).toBe(THREE.NoColorSpace); // MSDF kanalları veri
    expect(assets.loadedFonts).toEqual(['manrope-700']);
  });
  it('geçersiz kimlik (yol kaçışı) reddedilir', async () => {
    const { assets, loadJson } = make();
    for (const id of ['../x', 'a/b', 'A', '', null, 3]) await expect(assets.font(id)).rejects.toThrow(/geçersiz font kimliği/);
    expect(loadJson).not.toHaveBeenCalled();
  });
  it('hata önbelleğe girmez: yeniden denenir', async () => {
    let n = 0;
    const { assets } = make({ loadJson: async () => { if (n++ === 0) throw new Error('404'); return { chars: [] }; } });
    await expect(assets.font('x')).rejects.toThrow('404');
    await expect(assets.font('x')).resolves.toMatchObject({ id: 'x' });
  });
  it('dispose: dokuları bırakır, sonra reddeder', async () => {
    const { assets } = make();
    const { texture } = await assets.font('a');
    const spy = vi.fn();
    texture.addEventListener('dispose', spy);
    await assets.dispose();
    expect(spy).toHaveBeenCalledTimes(1);
    await expect(assets.font('a')).rejects.toThrow(/kapatıldı/);
  });
  it('gerçek atlas JSON\'u assets yoluyla BMFont biçiminde (info/common/chars)', async () => {
    const { assets } = make({ loadJson: async (u) => JSON.parse(read(`public/${u.replace('./', '')}`).toString()) });
    const { font } = await assets.font(TC.fonts.manrope.atlas);
    expect(font.common.scaleW).toBe(1024);
    expect(font.chars.length).toBeGreaterThan(100);
  });
});
