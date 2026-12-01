// structure-f8.test.js: F8 yapı kuralları (K20, K4, K14, K18; U-STR-F8-1..5). Kaynak metin taramasıyla (support/scan.js).
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { strip, violations, walk, read, relStudio, studioRoot } from './support/scan.js';

const inDir = (d) => walk(join(studioRoot, d));
const abs = (p) => join(studioRoot, p);
const isUnder = (resolved, dir) => resolved === dir || resolved.startsWith(`${dir}/`);
const DOM = /\b(window|document|localStorage|sessionStorage|location|HTMLElement|HTMLCanvasElement|ImageData|OffscreenCanvas|requestAnimationFrame|indexedDB|navigator)\b/;

describe('U-STR-F8 K20 saf katmanlar', () => {
  it('U-STR-F8-1 K20 taranan kümeler boş değil', () => {
    expect(inDir('src/core/calib').length).toBeGreaterThanOrEqual(8);
    expect(inDir('src/core/render').length).toBeGreaterThanOrEqual(10);
  });

  it('U-STR-F8-1 K20 core/calib/**: three, DOM, platform, ui, electron, operators içe aktarmaz; yalnız kendi klasörü, src/config.js, core/graph/schema.js ve valibot', () => {
    const files = inDir('src/core/calib');
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return spec === 'valibot' ? null : `paket yasak: ${spec}`;
      if (isUnder(resolved, 'src/core/calib') || resolved === 'src/config.js' || resolved === 'src/core/graph/schema.js') return null;
      return `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
    // DOM globali yok: kamera/video/canvas probe'una erişim enjekte edilir
    // tek istisna: probe.js varsayılan parametreleri `createCanvas`/`raf` (enjekte edilebilir; Node'da sahte verilir)
    const injected = /\b(createCanvas|raf) = \([^)]*\) => (document\.createElement|requestAnimationFrame)\([^)]*\)/g;
    const bad = files.filter((f) => DOM.test(strip(read(f)).bare.replace(injected, '')));
    expect(bad.map(relStudio)).toEqual([]);
  });

  it('U-STR-F8-1 K20 core/inputs/{mask,distance,face,oneeuro}.js: içe aktarma yok (three/DOM/platform/ui/paket yok), DOM globali yok', () => {
    for (const n of ['mask', 'distance', 'face', 'oneeuro']) {
      const f = abs(`src/core/inputs/${n}.js`);
      const v = violations([f], () => 'içe aktarma var');
      expect(v, n).toEqual([]);
      expect(strip(read(f)).bare, n).not.toMatch(DOM);
    }
  });

  it('U-STR-F8-1 K20 core/inputs içinde three ve DOM yüzeyi yalnız camera.js/vision.js/vision.worker.js/segmenter.js gibi kenar dosyalarda değil: three hiçbirinde yok', () => {
    const v = violations(inDir('src/core/inputs'), ({ spec }) => (spec && (spec === 'three' || spec.startsWith('three/')) ? 'three yasak' : null));
    expect(v).toEqual([]);
  });

  it('U-STR-F8-2 K20 operatörler yalnız izinli kaynakları içe aktarır: render/safety, faceSource, postfx, body, core/inputs, core/calib, platform, ui yok', () => {
    const files = inDir('src/operators');
    const v = violations(files, ({ spec, resolved }) => {
      if (resolved === null) return null; // paket denetimi U-BOUND-6'da
      if (/^src\/(core\/(render|inputs|calib|signals)|platform|ui)(\/|$)/.test(resolved)) return `yasak katman: ${resolved}`;
      return null;
    });
    expect(v).toEqual([]);
  });

  it('U-STR-F8-3 K20 studio/** legacy/ içe aktarmaz (test/unit dahil, yalnız `_legacy/` köprüsü hariç); baseline/anlık görüntü JSON dosyası okunur', () => {
    const files = ['src', 'electron', 'scripts', 'test'].flatMap(inDir);
    const v = violations(files, ({ spec }) => (spec && /(^|\/)legacy(\/|$)/.test(spec) ? 'legacy içe aktarılıyor' : null));
    expect(v).toEqual([]);
  });
});

describe('U-STR-F8 K4/K18 güvenlik ve bağımlılık sınırları', () => {
  it('U-STR-F8-4 K18 @mediapipe/tasks-vision yalnız src/core/inputs/vision.worker.js içinde içe aktarılır (src, electron, scripts, test)', () => {
    const files = ['src', 'electron', 'scripts', 'test'].flatMap(inDir);
    const hit = [];
    for (const f of files) {
      const { code } = strip(read(f));
      if (/@mediapipe\/tasks-vision/.test(code) && !/^src\/core\/inputs\/vision\.worker\.js$/.test(relStudio(f))) {
        // yalnız import/require/dinamik belirteç; dizge metni (ör. dosya yolu kopyalama betiği) için violations kullanılır
        const v = violations([f], ({ spec }) => (spec && spec.startsWith('@mediapipe/tasks-vision') ? 'mediapipe içe aktarımı' : null));
        hit.push(...v);
      }
    }
    expect(hit).toEqual([]);
    const worker = violations([abs('src/core/inputs/vision.worker.js')], ({ spec }) => (spec === '@mediapipe/tasks-vision' ? 'ok' : null));
    expect(worker.length, 'worker paketi içe aktarmalı').toBeGreaterThanOrEqual(1);
  });

  it('K4 yüz koruma kapatma anahtarı yok: config.safety altında enabled/disable/off/bypass/skip/override adlı anahtar yok; platform/ui/operators kaynağı safety.face\'e yazmaz', async () => {
    const { config } = await import('../../src/config.js');
    const keys = [];
    (function walkObj(o, path) {
      for (const [k, val] of Object.entries(o)) {
        keys.push(`${path}.${k}`);
        if (val && typeof val === 'object' && !Array.isArray(val)) walkObj(val, `${path}.${k}`);
      }
    })(config.safety, 'safety');
    expect(keys.filter((k) => /enabled|disable|\boff\b|bypass|skip|override|kapat/i.test(k.split('.').pop()))).toEqual([]);
    const files = ['src/platform', 'src/ui', 'src/operators', 'src/core/inputs', 'src/core/calib', 'electron'].flatMap(inDir);
    const bad = files.filter((f) => /safety\.face\.\w+\s*=[^=]|dimMin\s*=[^=]|setFaceDim|disableSafety|faceProtection\s*=\s*false/.test(strip(read(f)).bare));
    expect(bad.map(relStudio)).toEqual([]);
  });

  it('K4 operatörler safety.js, faceSource.js ve kısma uniform\'una (dim/dimMin) yazmaz: içe aktarma yok, `ctx.face.dim.value` ataması yok', () => {
    const files = inDir('src/operators');
    const v = violations(files, ({ resolved }) => (resolved && /core\/render\/(safety|faceSource|index)\.js$/.test(resolved) ? 'safety/faceSource içe aktarımı' : null));
    expect(v).toEqual([]);
    const bad = files.filter((f) => /face\??\.(dim|soft|world)\??\.value\s*=[^=]/.test(strip(read(f)).bare) || /face\.(dim|soft|world)\s*=[^=]/.test(strip(read(f)).bare));
    expect(bad.map(relStudio)).toEqual([]);
  });
});

describe('U-POST K14 son işlem yalnız beden düğümü varken', () => {
  const index = () => strip(read(abs('src/core/render/index.js'))).code;

  it('U-POST-1 K14 postfx.js yalnız core/render/index.js içe aktarılır (operatör, ui, platform, bridge, body değil)', () => {
    const files = ['src', 'electron', 'scripts'].flatMap(inDir);
    const users = violations(files, ({ resolved }) => (resolved === 'src/core/render/postfx.js' ? 'postfx içe aktarımı' : null)).map((s) => s.split(':')[0]);
    expect([...new Set(users)]).toEqual(['src/core/render/index.js']);
  });

  it('U-POST-1 K14 index.js: createPostfx yalnız runPostfx içinde (tembel, ??=) ve runPostfx tek çağrısı `if (body.active)` koşulunda; kurulumda postfx kurulmaz', () => {
    const src = index();
    expect(src.match(/createPostfx\(/g)).toHaveLength(1);
    expect(src).toMatch(/postfx\s*\?\?=\s*createPostfx\(/);
    expect(src).toMatch(/let postfx = null/);
    const calls = [...src.matchAll(/runPostfx\(\)/g)];
    // 1 tanım (function runPostfx()) + 1 çağrı
    expect(calls).toHaveLength(2);
    expect(src).toMatch(/if \(body\.active\)\s*runPostfx\(\)/);
  });

  it('U-POST-1 K14 body.active tanımı: açık beden düğümü sayısı > 0 (düğüm yokken false)', () => {
    const src = strip(read(abs('src/core/render/body.js'))).code;
    expect(src).toMatch(/get active\(\)\s*\{\s*return nodes\.length > 0;/);
  });
});
