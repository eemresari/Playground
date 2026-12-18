// structure.test.js: yapı kuralları tek tabloda (ADR-0016, ADR-0031). Kaynak metin taramasıyla (support/scan.js).
// Faz kimliği yok: her satır bir katman/paket/güvenlik kuralıdır. Yeni kural = yeni satır.
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { strip, importSpecifiers, violations, walk, read, relStudio, studioRoot, repoRoot } from './support/scan.js';
import { config } from '../../src/config.js';

const abs = (p) => join(studioRoot, p);
const inDir = (d) => walk(abs(d));
const all = (...dirs) => dirs.flatMap(inDir);
const isUnder = (r, dir) => r === dir || r.startsWith(`${dir}/`);
// Palet (ADR-0037 §4): çıktı eşleme LUT'u renk bağıyla aynı OKLab gradyanını kullanmalı, sayılar platform config.palette'ten gelmeli.
// Yalnız bu iki içe aktarma katman kurallarından muaf (saf modüller: DOM/three yok).
const PALET_SHARED = { 'src/operators/palet/lut.js': 'src/core/signals/color.js', 'src/operators/palet/config.js': 'src/config.js' };
const isThree = (s) => s === 'three' || s.startsWith('three/');
const DOM = /\b(window|document|localStorage|sessionStorage|location|HTMLElement|HTMLCanvasElement|OffscreenCanvas|ImageData|requestAnimationFrame|cancelAnimationFrame|indexedDB|navigator)\b/;
const AUDIO_GLOBALS = /\b(navigator|AudioContext|performance)\b/;
const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\s*\(/;
const own = (file) => file.split('/').slice(0, 3).join('/'); // src/operators/<id>
const nonEmpty = (files, min = 1) => { expect(files.length, 'taranan küme boş').toBeGreaterThanOrEqual(min); return files; };
const noDom = (files, re = DOM) => files.filter((f) => re.test(strip(read(f)).bare)).map(relStudio);

// [ad, dosyalar, izin kuralı(içe aktarma) -> ihlal metni | null]. Her satır: değişken belirteç yasak, tarama boş olamaz.
const IMPORT_RULES = [
  ['core/graph + core/project saf: yalnız immer/valibot, kendi klasörleri, config; three/node/electron/DOM yok', () => all('src/core/graph', 'src/core/project'), ({ spec, resolved }) => {
    if (isThree(spec) || spec === 'electron' || spec.startsWith('node:')) return `${spec} yasak`;
    if (resolved === null) return ['immer', 'valibot'].includes(spec) ? null : 'izinli olmayan paket';
    return resolved === 'src/config.js' || isUnder(resolved, 'src/core/graph') || isUnder(resolved, 'src/core/project') ? null : `izinsiz: ${resolved}`;
  }, { dom: true }],
  ['core/signals saf: yalnız kendi klasörü; DOM/Web Audio yok', () => all('src/core/signals'), ({ resolved, spec }) => (resolved === null ? `paket yasak: ${spec}` : isUnder(resolved, 'src/core/signals') ? null : `izinsiz: ${resolved}`), { dom: true, extra: AUDIO_GLOBALS }],
  ['core/assets saf: yalnız kendi klasörü ve config; three/node/DOM/ağ yok', () => all('src/core/assets'), ({ resolved, spec }) => {
    if (spec.startsWith('node:') || isThree(spec) || spec === 'electron') return `${spec} yasak`;
    if (resolved === null) return `paket yasak: ${spec}`;
    return resolved === 'src/config.js' || isUnder(resolved, 'src/core/assets') ? null : `izinsiz: ${resolved}`;
  }, { dom: true, extra: /\b(Image|createImageBitmap|crypto|fetch|XMLHttpRequest|Blob|File|URL|process|Buffer)\b/ }],
  ['core/lyrics saf: kendi klasörü ve config; paket/three/node/DOM/platform yok', () => all('src/core/lyrics'), ({ resolved, spec }) => {
    if (spec.startsWith('node:') || isThree(spec) || spec === 'electron') return `${spec} yasak`;
    if (resolved === null) return `paket yasak: ${spec}`;
    return resolved === 'src/config.js' || isUnder(resolved, 'src/core/lyrics') ? null : `izinsiz: ${resolved}`;
  }, { dom: true, extra: /\b(fetch|XMLHttpRequest|process|Buffer|performance)\b/ }],
  ['core/calib saf: kendi klasörü, config, graph/schema, valibot', () => all('src/core/calib'), ({ resolved, spec }) => {
    if (resolved === null) return spec === 'valibot' ? null : `paket yasak: ${spec}`;
    return isUnder(resolved, 'src/core/calib') || resolved === 'src/config.js' || resolved === 'src/core/graph/schema.js' ? null : `izinsiz: ${resolved}`;
  }, { dom: true, strip: /\b(createCanvas|raf) = \([^)]*\) => (document\.createElement|requestAnimationFrame)\([^)]*\)/g }],
  ['core/inputs: kendi klasörü; bpm-analyzer yalnız audio.js, MediaPipe yalnız vision.worker.js; three yok', () => all('src/core/inputs'), ({ file, resolved, spec }) => {
    if (resolved === null) {
      if (file === 'src/core/inputs/audio.js' && /^realtime-bpm-analyzer(\/|$)/.test(spec)) return null;
      return file === 'src/core/inputs/vision.worker.js' && spec === '@mediapipe/tasks-vision' ? null : `paket yasak: ${spec}`;
    }
    if (file === 'src/core/inputs/camera.js' && resolved === 'src/core/calib/setup.js') return null;
    if (file === 'src/core/inputs/lyrics.js' && isUnder(resolved, 'src/core/lyrics')) return null;
    return isUnder(resolved, 'src/core/inputs') ? null : `izinsiz: ${resolved}`;
  }],
  ['core/render/preview.js ve fx.js: yalnız three (+tsl/webgpu/addons/tsl) ve core/render içi', () => ['preview', 'fx'].map((n) => abs(`src/core/render/${n}.js`)), ({ resolved, spec }) => {
    if (resolved === null) return spec === 'three' || spec === 'three/tsl' || spec === 'three/webgpu' || /^three\/addons\/tsl(\/|$)/.test(spec) ? null : `izinsiz paket: ${spec}`;
    return isUnder(resolved, 'src/core/render') ? null : `izinsiz: ${resolved}`;
  }],
  ['operators/<id>: three/tsl/webgpu, msdf src/, addons/tsl/display, kendi klasörü, types.js, _shared/; _legacy/bridge yalnız effect.js taşıyan klasörlerde', () => all('src/operators').filter((f) => /^src\/operators\/[^/]+\/.+/.test(relStudio(f))), ({ file, resolved, spec }) => {
    if (resolved === null) {
      if (/^three-msdf-text-utils\/src\/[\w/.-]+\.js$/.test(spec) || /^three\/addons\/tsl\/display\/\w+\.js$/.test(spec)) return null;
      return ['three', 'three/tsl', 'three/webgpu'].includes(spec) ? null : `izinsiz paket: ${spec}`;
    }
    if (isUnder(resolved, own(file)) || resolved === 'src/operators/types.js' || PALET_SHARED[file] === resolved) return null;
    if (resolved === 'src/operators/_legacy/bridge.js' && existsSync(abs(`${own(file)}/effect.js`))) return null;
    if (isUnder(resolved, 'src/operators/_shared')) return null; // operatörler arası ortak kod (yerel fontlar, glif şekli); _shared'in kendisi de bu kurala tabi
    return `kendi klasörü dışına çıkıyor: ${resolved}`;
  }],
  ['operators kökü (registry, validate, types): yalnız ./, config, core/graph, valibot', () => all('src/operators').filter((f) => /^src\/operators\/[^/]+\.js$/.test(relStudio(f))), ({ resolved, spec }) => {
    if (resolved === null) return spec === 'valibot' ? null : `paket yasak: ${spec}`;
    return resolved === 'src/config.js' || isUnder(resolved, 'src/core/graph') || isUnder(resolved, 'src/operators') ? null : `izinsiz: ${resolved}`;
  }],
  ['electron/**: src\'den yalnız config; paket olarak yalnız electron, node:* (run.mjs: vite)', () => [...inDir('electron'), abs('electron-builder.config.mjs')], ({ file, resolved, spec }) => {
    if (resolved === null) return spec === 'electron' || spec.startsWith('node:') || (spec === 'vite' && file === 'electron/run.mjs') ? null : `paket yasak: ${spec}`;
    return isUnder(resolved, 'electron') || resolved === 'src/config.js' || resolved === 'package.json' ? null : `izinsiz çıkış: ${resolved}`;
  }],
  ['electron/lib/assets*.js: yalnız node:* ve config (ikinci sniff kopyası, DOM/Electron yok)', () => ['assets.js', 'assetProtocol.js'].map((n) => abs(`electron/lib/${n}`)), ({ resolved, spec }) => (resolved === null ? (spec.startsWith('node:') ? null : `paket yasak: ${spec}`) : resolved === 'src/config.js' ? null : `izinsiz: ${resolved}`), { dom: true, extra: /\b(BrowserWindow|ipcMain)\b/ }],
  ['ui/overlay: three/mediapipe/platform yok; yalnız overlay, previewGeometry, overlayMath, calib/homography, landmarkTopology', () => inDir('src/ui/overlay'), ({ resolved, spec }) => {
    if (resolved === null) return `paket yasak: ${spec}`;
    return /^src\/ui\/overlay\//.test(resolved) || /^src\/core\/(render\/(previewGeometry|overlayMath)|calib\/homography|inputs\/landmarkTopology)\.js$/.test(resolved) ? null : `izinsiz: ${resolved}`;
  }],
  ['ui/setup: paket/three/platform yok; yalnız setup, dom.js, dialog-dismiss.js, calib/setup.js', () => inDir('src/ui/setup'), ({ resolved, spec }) => {
    if (resolved === null) return `paket yasak: ${spec}`;
    return /^src\/ui\/(setup\/|dom\.js$|dialog-dismiss\.js$)/.test(resolved) || resolved === 'src/core/calib/setup.js' ? null : `izinsiz: ${resolved}`;
  }],
  ['ui/edit + dnd: three ve core/render içe aktarmaz; edit-model yalnız config', () => [...inDir('src/ui/edit'), abs('src/ui/dnd.js'), abs('src/ui/dnd-model.js')], ({ file, resolved, spec }) => {
    if (isThree(spec)) return `three yasak: ${spec}`;
    if (resolved === null) return `paket yasak: ${spec}`;
    if (file === 'src/ui/edit/edit-model.js' && resolved !== 'src/config.js') return `edit-model yalnız config: ${resolved}`;
    return isUnder(resolved, 'src/core/render') ? `core/render yasak: ${resolved}` : null;
  }],
  ['studio/** (src, electron, scripts, test): legacy/ ve studio dışı yok; birim testleri yalnız studio içi', () => [...all('src', 'electron', 'scripts', 'test/unit')].filter((f) => !relStudio(f).startsWith('test/unit/support/')), ({ spec, resolved }) => {
    if (/(^|\/)legacy(\/|$)/.test(spec) && !/(^|\/)_legacy(\/|$)/.test(spec)) return 'legacy/ içe aktarılıyor';
    return resolved !== null && resolved.startsWith('..') ? 'studio dışına çıkıyor' : null;
  }],
];

describe('katman sınırları (içe aktarma izin tablosu)', () => {
  it.each(IMPORT_RULES.map((r) => [r[0], r]))('%s', (_n, [, files, check, opts = {}]) => {
    const list = nonEmpty(files());
    const v = violations(list, (imp) => (imp.spec === null ? 'değişken belirteç' : check(imp)));
    expect(v).toEqual([]);
    if (opts.dom) {
      const re = opts.strip;
      const bad = list.filter((f) => {
        let bare = strip(read(f)).bare;
        if (re) bare = bare.replace(re, '');
        return DOM.test(bare) || (opts.extra && opts.extra.test(bare));
      });
      expect(bad.map(relStudio), 'yasak global').toEqual([]);
    }
  });

  it('yasak katman kenarları: core/** platform/ui/electron yok; operators/** ui/platform/render/inputs/calib/signals/legacy yok', () => {
    const core = violations(nonEmpty(inDir('src/core')), ({ spec, resolved }) => (spec === 'electron' || (resolved && ['src/platform', 'src/ui', 'electron'].some((d) => isUnder(resolved, d))) ? 'yasak katman' : null));
    const ops = violations(nonEmpty(inDir('src/operators')), ({ file, resolved }) => (resolved && PALET_SHARED[file] !== resolved && /^src\/(core\/(render|inputs|calib|signals)|platform|ui)(\/|$)/.test(resolved) ? `yasak katman: ${resolved}` : null));
    expect([...core, ...ops]).toEqual([]);
  });

  it('saf modüller (mask, distance, face, oneeuro, features, vision-model, setup-model, previewGeometry) içe aktarmasız ve DOM globalsiz', () => {
    const noImports = ['core/inputs/mask', 'core/inputs/distance', 'core/inputs/face', 'core/inputs/oneeuro', 'core/inputs/features', 'ui/vision-model', 'ui/setup-model', 'core/render/previewGeometry'].map((n) => abs(`src/${n}.js`));
    expect(violations(noImports, () => 'içe aktarma var')).toEqual([]);
    expect(noDom(noImports)).toEqual([]);
  });

  it('geometri/topoloji modülleri (overlayMath, overlay/geometry, landmarkTopology, edit-geometry, edit-model) DOM globalsiz', () => {
    const geometry = ['core/render/overlayMath', 'ui/overlay/geometry', 'core/inputs/landmarkTopology', 'ui/edit/edit-geometry', 'ui/edit/edit-model'].map((n) => abs(`src/${n}.js`));
    expect(noDom(geometry)).toEqual([]);
  });
});

describe('paket yerelliği ve renk/ağ kuralları', () => {
  const holders = (re, dirs = ['src', 'electron', 'scripts']) => all(...dirs).filter((f) => importSpecifiers(read(f)).some((x) => x.spec && re.test(x.spec))).map(relStudio);

  it('dockview-core yalnız src/ui/** içinde', () => {
    expect(holders(/^dockview-core(\/|$)/).length).toBeGreaterThan(0);
    expect(holders(/^dockview-core(\/|$)/).filter((f) => !f.startsWith('src/ui/'))).toEqual([]);
  });

  it('realtime-bpm-analyzer yalnız inputs/audio.js içinde ve dinamik içe aktarılır', () => {
    expect(holders(/^realtime-bpm-analyzer(\/|$)/)).toEqual(['src/core/inputs/audio.js']);
    expect(strip(read(abs('src/core/inputs/audio.js')).replace(/^\s*import\(.*$/gm, '')).code).not.toMatch(/^\s*import[^(]*from\s*['"]realtime-bpm-analyzer/m);
  });

  it('MediaPipe yalnız vision.worker.js içinde', () => {
    expect(holders(/^@mediapipe\/tasks-vision/, ['src', 'electron', 'scripts', 'test/unit'])).toEqual(['src/core/inputs/vision.worker.js']);
  });

  it('glTF/Draco/Meshopt/VideoTexture yükleyicileri yalnız render/assets.js içinde; tweakpane ve msdf-bmfont çalışma anında yok', () => {
    const loaders = all('src', 'electron', 'scripts').filter((f) => /(?<![\w$])(GLTFLoader|DRACOLoader|MeshoptDecoder|VideoTexture)(?![\w$])/.test(strip(read(f)).bare) || importSpecifiers(read(f)).some((x) => /three\/examples\/jsm\/(loaders|libs)\//.test(x.spec ?? '')));
    expect(loaders.map(relStudio)).toEqual(['src/core/render/assets.js']);
    expect(holders(/^(msdf-bmfont-xml|tweakpane)/, ['src', 'electron'])).toEqual([]);
  });

  it('renk sabiti yalnız tokens.css, yoğunluk token\'ları (ADR-0032): src/ui/** (js+css), fx operatörleri ve core/render/{fx,bodyImage,bodySources}.js hex/rgb/hsl içermez', () => {
    const css = walk(abs('src/ui'), /\.css$/).filter((f) => !f.endsWith('/tokens.css'));
    const fxOps = [...Object.values(import.meta.glob('../../src/operators/*/index.js', { eager: true }))].map((m) => m.default).filter((m) => m.kind === 'fx').flatMap((m) => inDir(`src/operators/${m.id}`));
    const files = [...inDir('src/ui'), ...css, ...fxOps, ...['fx', 'bodyImage', 'bodySources'].map((n) => abs(`src/core/render/${n}.js`))];
    expect(fxOps.length).toBeGreaterThan(0);
    const bad = files.filter((f) => COLOR.test(f.endsWith('.css') ? read(f).replace(/\/\*[\s\S]*?\*\//g, '') : strip(read(f)).code));
    expect(bad.map(relStudio)).toEqual([]);
    // ADR-0032 §6 yoğunluk: kontrol 32, taban yazı 13, panel köşe 10, kontrol köşe 6, panel arası 6
    const tok = (n) => read(abs('src/ui/styles/tokens.css')).match(new RegExp(`--${n}:\\s*([^;]+);`))?.[1].trim();
    expect([tok('control-h'), tok('radius-panel'), tok('radius-ctl'), tok('gap')]).toEqual(['32px', '10px', '6px', '6px']);
    expect(tok('type-body')).toMatch(/^400 13px\//);
  });

  it('çevrimdışı: operatörler ağa/URL üretimine çıkmaz (fetch, XMLHttpRequest, http(s):, createObjectURL, new URL, blob:)', () => {
    const bad = inDir('src/operators').filter((f) => {
      const { code, bare } = strip(read(f));
      return /createObjectURL|\bfetch\s*\(|\bXMLHttpRequest\b|\bnew\s+URL\b/.test(bare) || /blob:|https?:\/\//.test(code.replace(/['"`]data:image\/svg[^'"`]*['"`]/g, ''));
    });
    expect(bad.map(relStudio)).toEqual([]);
  });
});

describe('güvenlik: yüz koruma, siyah zemin, fx siyah kuralı', () => {
  it('yüz koruma config\'i donuk: yuzKoruma kilitli, yazma fırlatır, kapatma anahtarı yok', () => {
    expect(Object.isFrozen(config.safety)).toBe(true);
    expect(Object.isFrozen(config.safety.face)).toBe(true);
    expect(Object.isFrozen(config.ui.vision)).toBe(true);
    expect(config.ui.vision.layers.filter((l) => l.locked).map((l) => l.id)).toEqual(['yuzKoruma']);
    expect(() => { 'use strict'; config.safety.face.dim = 1; }).toThrow();
    const keys = [];
    (function walkObj(o, path) {
      for (const [k, val] of Object.entries(o)) {
        keys.push(`${path}.${k}`);
        if (val && typeof val === 'object' && !Array.isArray(val)) walkObj(val, `${path}.${k}`);
      }
    })(config.safety, 'safety');
    expect(keys.filter((k) => /enabled|disable|\boff\b|bypass|skip|override|kapat/i.test(k.split('.').pop()))).toEqual([]);
  });

  it('platform/ui/operatör/girdi kodu safety.face\'e yazmaz; operatörler safety/faceSource içe aktarmaz', () => {
    const files = all('src/platform', 'src/ui', 'src/operators', 'src/core/inputs', 'src/core/calib', 'electron');
    const bad = files.filter((f) => /safety\.face\.\w+\s*=[^=]|dimMin\s*=[^=]|setFaceDim|disableSafety|faceProtection\s*=\s*false|face\??\.(dim|soft|world)\??(\.value)?\s*=[^=]/.test(strip(read(f)).bare));
    expect(bad.map(relStudio)).toEqual([]);
    expect(violations(inDir('src/operators'), ({ resolved }) => (resolved && /core\/render\/(safety|faceSource|index)\.js$/.test(resolved) ? 'safety/faceSource içe aktarımı' : null))).toEqual([]);
  });

  it('son işlem yalnız beden düğümü varken: postfx.js yalnız render/index.js içe aktarılır, tembel kurulur ve `if (body.active)` ile çalışır; body.active = düğüm sayısı > 0', () => {
    const users = violations(all('src', 'electron', 'scripts'), ({ resolved }) => (resolved === 'src/core/render/postfx.js' ? 'x' : null)).map((s) => s.split(':')[0]);
    expect([...new Set(users)]).toEqual(['src/core/render/index.js']);
    const src = strip(read(abs('src/core/render/index.js'))).code;
    expect(src.match(/createPostfx\(/g)).toHaveLength(1);
    expect(src).toMatch(/postfx\s*\?\?=\s*createPostfx\(/);
    expect(src).toMatch(/if \(body\.active\)\s*runPostfx\(\)/);
    expect(strip(read(abs('src/core/render/body.js'))).code).toMatch(/get active\(\)\s*\{\s*return nodes\.length > 0;/);
  });

  it('fx türü her tüketicide ele alınır; fx operatörleri renderer/setRenderTarget/clearColor kullanmaz', () => {
    for (const [file, re] of [['src/core/graph/spec.js', /['"]fx['"]/], ['src/operators/validate.js', /['"]fx['"]/], ['src/core/render/bridge.js', /\bkind\s*===\s*['"]fx['"]/], ['src/ui/outliner-model.js', /kind:\s*['"]fx['"]/]]) {
      expect(strip(read(abs(file))).code, file).toMatch(re);
    }
    const fxIds = Object.values(import.meta.glob('../../src/operators/*/index.js', { eager: true })).map((m) => m.default).filter((m) => m.kind === 'fx').map((m) => m.id);
    expect(fxIds.length).toBeGreaterThan(0);
    const bad = fxIds.flatMap((id) => inDir(`src/operators/${id}`)).filter((f) => /\b(renderer|setRenderTarget|clearColor|setClearColor)\b/.test(strip(read(f)).bare));
    expect(bad.map(relStudio)).toEqual([]);
  });
});

describe('test kancası ve ana döngü', () => {
  const blockRange = (bare, start) => {
    const open = bare.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < bare.length; i++) {
      if (bare[i] === '{') depth++;
      else if (bare[i] === '}' && --depth === 0) return [open, i];
    }
    return null;
  };
  const GUARD = /\bif\s*\(\s*__STUDIO_TEST_HOOKS__\s*&&/g;

  it('kanca sözcükleri yalnız testHooks.js, main.js ve core/render/index.js\'te; ikisinde yalnız `if (__STUDIO_TEST_HOOKS__ && ...)` bloğunda', () => {
    const outside = [];
    const seen = new Set();
    for (const f of inDir('src')) {
      const rel = relStudio(f);
      const { bare } = strip(read(f));
      for (const w of ['readOutput', 'setFace', 'audioFrame', 'installTestHooks']) {
        const hits = [...bare.matchAll(new RegExp(`(?<![\\w$])${w}(?![\\w$])`, 'g'))].map((m) => m.index);
        if (!hits.length) continue;
        seen.add(rel);
        if (rel === 'src/testHooks.js') continue;
        if (rel !== 'src/main.js' && rel !== 'src/core/render/index.js') { outside.push(`${rel}: ${w}`); continue; }
        const guard = [...bare.matchAll(GUARD)].map((m) => blockRange(bare, m.index)).filter(Boolean);
        for (const at of hits) if (!guard.some(([a, b]) => at > a && at < b)) outside.push(`${rel}: ${w} koruma dışında`);
      }
    }
    expect([...seen].sort()).toEqual(['src/core/render/index.js', 'src/main.js', 'src/testHooks.js']);
    expect(outside).toEqual([]);
  });

  it('`window.studio.test` ve `__STUDIO_TEST_HOOKS__` yalnız main.js / render/index.js; ui/ kancaya dokunmaz', () => {
    expect(inDir('src').filter((f) => /\bstudio\.test\s*=[^=]/.test(strip(read(f)).bare)).map(relStudio)).toEqual(['src/main.js']);
    expect(inDir('src').filter((f) => /\b__STUDIO_TEST_HOOKS__\b/.test(strip(read(f)).bare)).map(relStudio).sort()).toEqual(['src/core/render/index.js', 'src/main.js']);
    for (const f of inDir('src/ui')) expect(strip(read(f)).bare, relStudio(f)).not.toMatch(/\b__STUDIO_TEST_HOOKS__\b|\bstudio\.test\b/);
  });

  it('main.js: kamera çalışmıyorken maske boşaltılır', () => {
    const { code } = strip(read(abs('src/main.js')));
    expect(code).toMatch(/if \(!cameraLive\(\)\) releaseMask\(mask\)/);
    expect(code).toMatch(/live: \(\) => cameraLive\(\)/);
    const at = code.indexOf('lastFrameAt: () =>');
    expect(at).toBeGreaterThan(-1);
    expect(code.slice(at, code.indexOf('});', at))).not.toMatch(/camera\.status/);
  });

  it('main.js: kare sırası audio.update → bridge.update; ses sağlayıcısı kendiliğinden başlamaz', () => {
    const { code } = strip(read(abs('src/main.js')));
    const a = code.indexOf('audio.update(');
    expect(a).toBeGreaterThan(-1);
    expect(code.indexOf('bridge.update(')).toBeGreaterThan(a);
    for (const m of code.matchAll(/[^\n]*\.(useMic|useFile)\s*\([^\n]*/g)) expect(m[0], 'kendiliğinden başlatma').toMatch(/=>\s*audio\.(useMic|useFile)\(/);
  });

  it('taşıma: app/ yok, legacy/app/ ve studio/ var', () => {
    expect(existsSync(join(repoRoot, 'app'))).toBe(false);
    expect(existsSync(join(repoRoot, 'legacy/app/package.json'))).toBe(true);
    expect(existsSync(join(repoRoot, 'studio/package.json'))).toBe(true);
  });
});
