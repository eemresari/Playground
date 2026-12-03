// structure-f9b2.test.js: F9b-2 yapı kuralları (kare başı ayırma yok; audioViz katman sınırı; audio sinyal anahtarları sabit).
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { strip, violations, read, studioRoot } from './support/scan.js';
import audioOp from '../../src/operators/audio/index.js';

const abs = (p) => join(studioRoot, p);
const ALLOC = /new\s+(Float32Array|Uint8Array|Array)\b/g;
const vizFiles = ['src/operators/audioViz/index.js', 'src/operators/audioViz/layout.js'].map(abs);

describe('U-STR-F9B2 audioViz', () => {
  it('U-STR-F9B2-1 kare başı ayırma yok: index.js draw()/update() yolunda, layout.js yalnız `out ??` yedeğinde ve indeks kurucularında', () => {
    const idx = strip(read(vizFiles[0])).bare;
    const drawAt = idx.indexOf('function draw(');
    expect(drawAt).toBeGreaterThan(0);
    expect(idx.slice(drawAt).match(ALLOC)).toBeNull();

    const lay = strip(read(vizFiles[1])).bare;
    const bad = [];
    for (const m of lay.matchAll(ALLOC)) {
      const before = lay.slice(Math.max(0, m.index - 12), m.index);
      if (/\?\?\s*$/.test(before)) continue; // `out ?? new ...`: çağıran out verirse ayırma yok
      const fnStart = lay.lastIndexOf('export function ', m.index);
      const name = /export function (\w+)/.exec(lay.slice(fnStart, fnStart + 60))?.[1];
      if (name !== 'ribbonIndices' && name !== 'barIndices') bad.push(`${name}@${m.index}`); // kurulum zamanı indeks üretimi
    }
    expect(bad).toEqual([]);
  });

  it('U-STR-F9B2-2 audioViz yalnız three/webgpu ve kendi klasörünü içe aktarır (core/inputs, başka paket yok)', () => {
    const v = violations(vizFiles, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (spec === 'three/webgpu') return null;
      if (resolved === null) return `paket yasak: ${spec}`;
      return /^src\/operators\/audioViz\//.test(resolved) ? null : `yasak yol: ${resolved}`;
    });
    expect(v).toEqual([]);
  });
});

describe('U-STR-F9B2 audio operatörü', () => {
  it('U-STR-F9B2-3 read() anahtarları değişmedi: level, bass, mid, treble, flux, onset, beat, bpm', () => {
    const f = { level: 0.1, bass: 0.2, mid: 0.3, treble: 0.4, flux: 0.5, onset: 0, beat: 0, bpm: 120, extra: 9 };
    const op = audioOp.create({ inputs: { audio: { frame: () => f } } });
    expect(Object.keys(op.read())).toEqual(['level', 'bass', 'mid', 'treble', 'flux', 'onset', 'beat', 'bpm']);
    expect(Object.keys(audioOp.outputs)).toEqual(['level', 'bass', 'mid', 'treble', 'flux', 'onset', 'beat', 'bpm']);
  });
});
