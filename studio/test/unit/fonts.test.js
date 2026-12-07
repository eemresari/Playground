// fonts.test.js: MSDF atlasları ve ctx.assets.font (K13, U-FONT-1..2; F6a T4). Node'da çalışır, GPU/ağ yok.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import * as THREE from 'three/webgpu';
import { textConfig as TC } from '../../src/operators/text/config.js';
import { createAssets } from '../../src/core/render/assets.js';
import { config as platformConfig } from '../../src/config.js';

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
    });
  }
});

describe('ctx.assets.font (assets.js)', () => {
  const make = (extra = {}) => {
    const loadJson = vi.fn(async (url) => ({ url, chars: [] }));
    const loadTexture = vi.fn(async () => new THREE.Texture());
    return { loadJson, loadTexture, assets: createAssets({ config: { ...platformConfig.assets, baseUrl: './' }, loadJson, loadTexture, ...extra }) };
  };
  it('geçersiz kimlik (yol kaçışı) reddedilir', async () => {
    const { assets, loadJson } = make();
    for (const id of ['../x', 'a/b', 'A', '', null, 3]) await expect(assets.font(id)).rejects.toThrow(/geçersiz font kimliği/);
    expect(loadJson).not.toHaveBeenCalled();
  });
});
