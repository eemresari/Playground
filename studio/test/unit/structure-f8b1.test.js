// structure-f8b1.test.js: F8b1 katman sınırları (K43; U-STR-F8B1-1..4) ve U-SAFE-6 donuk config.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { strip, violations, walk, read, relStudio, studioRoot } from './support/scan.js';
import { config } from '../../src/config.js';

const abs = (p) => join(studioRoot, p);
const DOM = /\b(window|document|localStorage|sessionStorage|HTMLElement|HTMLCanvasElement|OffscreenCanvas|requestAnimationFrame|navigator)\b/;
const THREE = /^(three(\/.*)?|@mediapipe\/.*)$/;

describe('U-STR-F8B1 K43 katman sınırları', () => {
  it('U-STR-F8B1-1 K31/K43 core/render/preview.js: yalnız three, three/tsl ve ./previewGeometry.js; ui/platform/projektör hedefi yok', () => {
    const v = violations([abs('src/core/render/preview.js')], ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return spec === 'three/webgpu' || spec === 'three/tsl' ? null : `paket yasak: ${spec}`;
      return resolved === 'src/core/render/previewGeometry.js' ? null : `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
    expect(strip(read(abs('src/core/render/preview.js'))).bare).not.toMatch(/\boutTarget\b|\bprojector\b/);
  });

  it('U-STR-F8B1-2 K43 ui/overlay/**: three/WebGPU içe aktarmaz; ui→core dışında platform/electron yok', () => {
    const files = walk(abs('src/ui/overlay'));
    expect(files.length).toBeGreaterThanOrEqual(2);
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return THREE.test(spec) ? `three/mediapipe yasak: ${spec}` : `paket yasak: ${spec}`;
      if (/^src\/ui\/overlay\//.test(resolved) || /^src\/core\/(render\/(previewGeometry|overlayMath)|calib\/homography|inputs\/landmarkTopology)\.js$/.test(resolved)) return null;
      return `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
  });

  it('U-STR-F8B1-3 K43 ui/vision-model.js ve core/render/previewGeometry.js: içe aktarma yok (three/DOM yok), DOM globali yok', () => {
    for (const p of ['src/ui/vision-model.js', 'src/core/render/previewGeometry.js']) {
      const f = abs(p);
      expect(violations([f], ({ spec }) => `içe aktarma: ${spec}`), p).toEqual([]);
      expect(strip(read(f)).bare, p).not.toMatch(DOM);
    }
  });

  it('U-STR-F8B1-3 K43 core/render/overlayMath.js ve ui/overlay/geometry.js DOM globali kullanmaz', () => {
    for (const p of ['src/core/render/overlayMath.js', 'src/ui/overlay/geometry.js', 'src/core/inputs/landmarkTopology.js']) {
      expect(strip(read(abs(p))).bare, p).not.toMatch(DOM);
    }
  });

  it('U-STR-F8B1-4 K43 `window.studio.test` ataması yalnız main.js; ui/overlay ve vision modelleri kancaya dokunmaz', () => {
    const files = [...walk(abs('src/ui')), ...walk(abs('src/core'))];
    const bad = files.filter((f) => /studio\.test\s*=/.test(strip(read(f)).bare));
    expect(bad.map(relStudio)).toEqual([]);
  });
});

describe('U-SAFE-6 yüz koruma yazılamaz (config)', () => {
  it('U-SAFE-6 config.safety ve config.ui.vision donuk; yuzKoruma katmanı locked, diğerleri değil', () => {
    expect(Object.isFrozen(config.safety)).toBe(true);
    expect(Object.isFrozen(config.safety.face)).toBe(true);
    expect(Object.isFrozen(config.ui.vision)).toBe(true);
    const locked = config.ui.vision.layers.filter((l) => l.locked).map((l) => l.id);
    expect(locked).toEqual(['yuzKoruma']);
    expect(() => { 'use strict'; config.safety.face.dim = 1; }).toThrow();
  });
});
