// legacy-config.test.js: K21 config birebir (F8 T11). studio/** legacy'yi içe aktarmaz (U-STR-F8-3); bu yüzden karşılaştırma
// `test/fixtures/legacy-defaults.json` anlık görüntüsüne karşı yapılır. Anlık görüntü legacy/app/src/config.js ve
// effects/*/config.js'ten tek seferlik betikle üretildi (içe aktararak, değerleri JSON'a döküp). Legacy kaynak dosyası yerinde
// ise ayrıca metin düzeyinde güncellik denetimi yapılır (anlık görüntü legacy ile ayrışmasın).
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../../src/config.js';
import { gommageConfig, ranges as gommageRanges, palettes } from '../../src/operators/gommage/config.js';
import { scanConfig, ranges as scanRanges } from '../../src/operators/cyberScan/config.js';
import { hologramConfig, ranges as holoRanges } from '../../src/operators/hologram/config.js';
import { neonConfig, ranges as neonRanges } from '../../src/operators/neonGlitch/config.js';
import { glowConfig, ranges as glowRanges } from '../../src/operators/silhouetteGlow/config.js';
import { studioRoot, repoRoot } from './support/scan.js';

const snap = JSON.parse(readFileSync(join(studioRoot, 'test/fixtures/legacy-defaults.json'), 'utf8'));
const plain = (o) => JSON.parse(JSON.stringify(o)); // dondurulmuş/dizi dönüşümleri olmadan değer karşılaştırması
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

describe('K21 efekt config birebir (U-LEG-4)', () => {
  const cases = {
    gommage: [gommageConfig, gommageRanges],
    cyberScan: [scanConfig, scanRanges],
    hologram: [hologramConfig, holoRanges],
    neonGlitch: [neonConfig, neonRanges],
    silhouetteGlow: [glowConfig, glowRanges],
  };
  for (const [id, [cfg, ranges]] of Object.entries(cases)) {
    it(`K21 U-LEG-4 ${id}: config sayıları ve aralıklar legacy ile aynı`, () => {
      expect(snap.effects[id], 'anlık görüntü bu efekti içeriyor').toBeDefined();
      expect(plain(cfg)).toEqual(snap.effects[id].config);
      expect(plain(ranges)).toEqual(snap.effects[id].ranges);
    });
  }

  it('K21 gommage paletleri legacy ile aynı', () => {
    expect(plain(palettes)).toEqual(snap.effects.gommage.palettes);
  });
});

describe('K21 platform config birebir (T3a)', () => {
  it('K21 postfx, distanceField, latency legacy ile aynı', () => {
    expect(plain(config.postfx)).toEqual(snap.platform.postfx);
    expect(plain(config.distanceField)).toEqual(snap.platform.distanceField);
    expect(plain(config.latency)).toEqual(snap.platform.latency);
  });

  it('K21 calibration: legacy alanları aynı; farklar yalnız storageKey (taşınmadı) ve YENİ minPairs', () => {
    const { minPairs, acceptPx, ...rest } = plain(config.calibration);
    expect(rest).toEqual(snap.platform.calibration);
    expect(minPairs).toBe(4);
    expect(acceptPx).toBe(3); // F8b2: sihirbaz manuel kabul sınırı (yeni alan; legacy'de yok)
    expect(config.calibration.storageKey).toBeUndefined();
  });

  it('K21 mask: legacy alanları aynı; testShape aynı; YENİ yalnız testSize', () => {
    const { testShape, testSize, ...rest } = plain(config.mask);
    expect(rest).toEqual(snap.platform.mask);
    expect(testShape).toEqual(snap.platform.maskTestShape);
    expect(testSize).toBeDefined();
  });

  it('K21 face: dim/dimMin/soft safety.face\'te; yumuşatma/tutma sayıları safety.vision\'da; everyN poseEvery', () => {
    const f = snap.platform.face;
    expect(plain(config.safety.face)).toEqual(pick(f, ['dim', 'dimMin', 'soft']));
    const visionKeys = ['minVisibility', 'minPoints', 'scaleX', 'aspectY', 'centerShiftY', 'minFromHeight', 'smooth', 'holdMs', 'fadeStep', 'spawnMargin'];
    expect(pick(config.safety.vision, visionKeys)).toEqual(pick(f, visionKeys));
    expect(config.inputs.vision.poseEvery).toBe(f.everyN);
  });

  it('K21 anlık görüntü legacy kaynağıyla ayrışmamış: legacy dosyası yerindeyse sayı-sözcük metinleri anlık görüntüdeki değerleri içerir', () => {
    const f = join(repoRoot, 'legacy/app/src/config.js');
    if (!existsSync(f)) return; // legacy silinirse anlık görüntü tek kaynaktır
    const txt = readFileSync(f, 'utf8');
    const s = snap.platform;
    for (const re of [
      new RegExp(`dim: ${s.face.dim}\\b`),
      new RegExp(`dimMin: ${s.face.dimMin}\\b`),
      new RegExp(`blackFloor: ${s.postfx.blackFloor}\\b`),
      new RegExp(`haloRadius: ${s.postfx.haloRadius}\\b`),
      new RegExp(`haloFade: ${s.postfx.haloFade}\\b`),
      new RegExp(`emaAlpha: ${s.mask.emaAlpha}\\b`),
      new RegExp(`holdMs: ${s.mask.holdMs}\\b`),
      new RegExp(`outsideRange: ${s.distanceField.outsideRange}\\b`),
    ]) expect(txt, String(re)).toMatch(re);
  });
});
