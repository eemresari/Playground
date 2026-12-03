// styles-config.test.js: U-UI-6 token dışı renk taraması + tokens.css ↔ tokens.json birebirliği (K11);
// config.ui anahtarlarının varlığı ve ui modüllerinde sihirli sayı taraması (CLAUDE.md: sayılar config'te).
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../../../src/config.js';
import { studioRoot, repoRoot, walk, read, relStudio, strip } from '../support/scan.js';

const stylesDir = join(studioRoot, 'src/ui/styles');
const cssFiles = readdirSync(stylesDir).filter((f) => f.endsWith('.css'));
const stripCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
const tokensCss = stripCss(readFileSync(join(stylesDir, 'tokens.css'), 'utf8'));
const tokensJson = JSON.parse(readFileSync(join(repoRoot, 'docs/design/kaynak/dil/tokens.json'), 'utf8'));

/** `--ad: değer;` bildirimleri (tokens.css). */
const cssVars = Object.fromEntries([...tokensCss.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

// Renk değişmezleri: hex, işlev gösterimleri, `color()`; adlandırılmış renkler yalnız bildirim DEĞERİNDE aranır.
const COLOR_FN = /\b(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(/i;
const HEX = /#[0-9a-fA-F]{3,8}\b/;
const NAMED = ['white', 'black', 'red', 'green', 'blue', 'gray', 'grey', 'orange', 'yellow', 'purple', 'pink', 'cyan', 'magenta', 'silver', 'gold', 'navy', 'teal', 'lime', 'maroon', 'olive', 'aqua', 'fuchsia', 'brown'];
const namedIn = (value) => NAMED.filter((n) => new RegExp(`(?<![\\w-])${n}(?![\\w-])`, 'i').test(value));

/** Bildirim değerleri: `prop: değer` (yalnız `;`/`{`/`}` sınırlı; seçici ve @import yok sayılır). */
function declarationValues(css) {
  const out = [];
  for (const m of css.matchAll(/(?:^|[;{}])\s*(-{0,2}[\w-]+)\s*:\s*([^;{}]+)/g)) out.push({ prop: m[1], value: m[2] });
  return out;
}

describe('U-UI-6 K11 token dışı renk taraması (src/ui/styles/*.css)', () => {
  it('stil dosyaları var ve tokens.css bunların arasında', () => {
    expect(cssFiles).toEqual(expect.arrayContaining(['tokens.css', 'index.css', 'app.css', 'components.css', 'dock.css', 'panels.css', 'inspector.css', 'fonts.css']));
  });

  it('tokens.css dışında hex / rgb / hsl / color() değişmezi 0', () => {
    const found = [];
    for (const f of cssFiles.filter((x) => x !== 'tokens.css')) {
      const css = stripCss(readFileSync(join(stylesDir, f), 'utf8'));
      css.split('\n').forEach((line, i) => {
        if (HEX.test(line) || COLOR_FN.test(line)) found.push(`${f}:${i + 1}: ${line.trim().slice(0, 80)}`);
      });
    }
    expect(found).toEqual([]);
  });

  it('tokens.css dışında adlandırılmış renk (white, black, ...) bildirim değerinde 0; transparent / currentColor / var() serbest', () => {
    const found = [];
    for (const f of cssFiles.filter((x) => x !== 'tokens.css')) {
      for (const { prop, value } of declarationValues(stripCss(readFileSync(join(stylesDir, f), 'utf8')))) {
        const hit = namedIn(value);
        if (hit.length) found.push(`${f}: ${prop}: ${value.trim().slice(0, 60)} (${hit.join(',')})`);
      }
    }
    expect(found).toEqual([]);
  });

  it('tarayıcının kendisi: olumlu örnekler yakalanır, var(--x), white-space ve yorum yakalanmaz', () => {
    expect(HEX.test('color: #fff;')).toBe(true);
    expect(HEX.test('color: #11141a80;')).toBe(true);
    expect(COLOR_FN.test('background: rgba(0 0 0 / .5)')).toBe(true);
    expect(COLOR_FN.test('color: HSL(10 10% 10%)')).toBe(true);
    expect(COLOR_FN.test('color: color-mix(in srgb, var(--a) 50%, transparent)')).toBe(false);
    expect(namedIn('white')).toEqual(['white']);
    expect(namedIn('1px solid var(--line)')).toEqual([]);
    expect(declarationValues('.a { white-space: nowrap; color: var(--text); }').flatMap((d) => namedIn(d.value))).toEqual([]);
    expect(declarationValues('.a { background: black; }').flatMap((d) => namedIn(d.value))).toEqual(['black']);
    expect(stripCss('/* #fff */ a { color: red }')).not.toMatch(/#fff/);
  });

  it('src/ui/**/*.js içinde satır içi renk değişmezi (hex, rgb/hsl) yok', () => {
    const found = [];
    for (const f of walk(join(studioRoot, 'src/ui'))) {
      const { code } = strip(read(f));
      if (HEX.test(code.replace(/&#\d+;/g, '')) || COLOR_FN.test(code)) found.push(relStudio(f));
    }
    expect(found).toEqual([]);
  });
});

describe('U-UI-6 tokens.css değerleri docs/design/kaynak/dil/tokens.json ile birebir (K11)', () => {
  it('renk belirteçleri: json\'daki her ad tokens.css\'te aynı değerle (küçük harf)', () => {
    expect(tokensJson.color.tokens.length).toBeGreaterThan(15);
    for (const t of tokensJson.color.tokens) expect(cssVars[t.name]?.toLowerCase(), `--${t.name}`).toBe(t.value.toLowerCase());
  });

  it('boşluk, köşe ve boyut belirteçleri birebir', () => {
    for (const group of ['spacing', 'radius', 'size']) {
      expect(tokensJson[group].tokens.length).toBeGreaterThan(0);
      for (const t of tokensJson[group].tokens) expect(cssVars[t.name], `--${t.name}`).toBe(t.value);
    }
  });

  it('K11 sayıları: kontrol 40, çip 28, tutamak 20, panel köşesi 16; panel #11141a, zemin #0b0d10', () => {
    expect(cssVars['control-h']).toBe('40px');
    expect(cssVars['control-h-sm']).toBe('28px');
    expect(cssVars.knob).toBe('20px');
    expect(cssVars['radius-md']).toBe('16px');
    expect(cssVars.panel).toBe('#11141a');
    expect(cssVars.bg).toBe('#0b0d10');
  });

  it('yazı stilleri: font kısayolu ağırlık boyut/satır-yüksekliği json ile aynı; aileler Manrope ve DM Mono', () => {
    for (const g of tokensJson.type.groups) {
      for (const s of g.styles) {
        expect(cssVars[`type-${s.name}`], `--type-${s.name}`).toMatch(new RegExp(`^${s.fontWeight} ${s.fontSize}/${s.lineHeight} var\\(--font-(ui|mono)\\)$`));
        expect(cssVars[`type-${s.name}`]).toContain(g.family === 'ui' ? 'font-ui' : 'font-mono');
      }
    }
    expect(cssVars['font-ui']).toMatch(/^'Manrope Variable', Manrope,/);
    expect(cssVars['font-mono']).toMatch(/^"DM Mono",/);
    expect(cssVars['type-display-tracking']).toBe(tokensJson.type.groups[0].styles.find((s) => s.name === 'display').letterSpacing);
  });

  it('çıktı zemini --out-black saf siyah #000000 (ADR-0006) ve tek türetilmiş renk', () => {
    expect(cssVars['out-black']).toBe('#000000');
  });

  it('config.ui.signalColors belirteçleri tokens.css\'te var ve json\'daki sig-* ile aynı', () => {
    for (const tok of Object.values(config.ui.signalColors)) {
      expect(cssVars[tok], `--${tok}`).toBeDefined();
      expect(tokensJson.color.tokens.map((t) => t.name)).toContain(tok);
    }
  });
});

describe('config.ui anahtarları ve ui modüllerinde sihirli sayı (CLAUDE.md: sayılar config\'te)', () => {
  const U = config.ui;
  const isPosNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

  it('ui.* üst düzey anahtarlar var', () => {
    for (const k of ['appTitle', 'titleSeparator', 'statusMs', 'liveHz', 'statsWindow', 'layout', 'viewport', 'outliner', 'signalColors', 'library', 'strip', 'slider', 'inspector', 'bind']) {
      expect(U, k).toHaveProperty(k);
    }
    for (const k of ['statusMs', 'liveHz', 'statsWindow']) expect(isPosNum(U[k]), k).toBe(true);
    expect(typeof U.appTitle).toBe('string');
  });

  it('ui.layout: kayıt anahtarı/sürüm, panel boyutları, en küçükler, gecikme ve boşluk pozitif; en küçükler varsayılandan büyük değil', () => {
    const L = U.layout;
    expect(typeof L.storageKey).toBe('string');
    for (const k of ['version', 'leftWidth', 'rightWidth', 'minLeft', 'minRight', 'signalsHeight', 'projectorHeight', 'saveDelayMs', 'gap']) expect(isPosNum(L[k]), k).toBe(true);
    expect(L.leftWidth).toBeGreaterThanOrEqual(L.minLeft);
    expect(L.rightWidth).toBeGreaterThanOrEqual(L.minRight);
    expect(L.leftWidth).toBe(280); // K10
    expect(L.rightWidth).toBe(360);
  });

  it('ui.slider / inspector / viewport / outliner / bind / strip / library biçimi', () => {
    for (const k of ['shiftMultiplier', 'defaultSteps', 'maxDecimals', 'keySessionMs']) expect(isPosNum(U.slider[k]), `slider.${k}`).toBe(true);
    expect(U.slider.shiftMultiplier).toBeGreaterThan(1);
    for (const k of ['segmentedMax', 'textRows']) expect(isPosNum(U.inspector[k]), `inspector.${k}`).toBe(true);
    expect(isPosNum(U.viewport.statsMs)).toBe(true);
    expect(isPosNum(U.outliner.maxDots)).toBe(true);
    expect(typeof U.outliner.dropTiePx).toBe('number');
    expect(isPosNum(U.bind.msStep)).toBe(true);
    expect(typeof U.library.returnToScene).toBe('boolean');
    expect(U.strip.primary).toMatchObject({ audio: 'level', lfo: 'value' });
    expect(U.strip.beat).toMatchObject({ type: 'audio', output: 'beat', bpm: 'bpm' });
    expect(U.strip.beat.dotMin).toBeGreaterThan(0);
    expect(U.strip.beat.dotMin).toBeLessThan(1);
  });

  it('kodda `config.ui.<a>.<b>`, takma ad (`const C = config.ui`) ve ayrıştırma (`const { a } = config.ui`) başvurularının tümü config.ui\'de tanımlı', () => {
    const missing = [];
    let refs = 0;
    const check = (rel, path) => {
      refs++;
      let cur = U;
      for (const part of path) {
        if (cur == null || typeof cur !== 'object' || !(part in cur)) return missing.push(`${rel}: config.ui.${path.join('.')}`);
        cur = cur[part];
      }
    };
    for (const f of [...walk(join(studioRoot, 'src/ui')), join(studioRoot, 'src/main.js'), join(studioRoot, 'src/testHooks.js')]) {
      const rel = relStudio(f);
      const { code } = strip(read(f));
      for (const m of code.matchAll(/\bconfig\.ui((?:\.[A-Za-z_]\w*)+)/g)) check(rel, m[1].slice(1).split('.'));
      for (const m of code.matchAll(/\bconst\s+\{([^}]*)\}\s*=\s*config\.ui\s*;/g)) {
        for (const name of m[1].split(',').map((x) => x.split(':')[0].trim()).filter(Boolean)) check(rel, [name]);
      }
      for (const m of code.matchAll(/\bconst\s+(\w+)\s*=\s*config\.ui\s*;/g)) {
        for (const r of code.matchAll(new RegExp(`(?<![\\w$.])${m[1]}((?:\\.[A-Za-z_]\\w*){1,2})`, 'g'))) {
          check(rel, r[1].slice(1).split('.'));
        }
      }
    }
    expect(refs).toBeGreaterThanOrEqual(8); // tarama boşa geçmesin
    expect(missing).toEqual([]);
  });

  // Sihirli sayı taraması: dize/yorum dışı sayısal değişmezler. İzin listesi dosya başına ve gerekçeli:
  //   0, 1, 2 ve -1: indeks, ikili bölme, sıfırlama · 1000: ms ↔ s dönüşümü · 0.95: p95 yüzdeliği
  //   layout.js 32/64: yürüyüş derinlik/yaprak güvenlik sınırı (adlandırılmış MAX_*) · params.js 6/9: hex renk uzunluğu,
  //   ondalık arama üst sınırı · assets-model.js 100: yüzde dönüşümü (ilerleme)
  const ALLOW = {
    '*': ['0', '1', '2', '1000'],
    'src/ui/app.js': ['0.95'],
    'src/ui/layout.js': ['32', '64'],
    'src/ui/params.js': ['6', '9'],
    'src/ui/assets-model.js': ['100'],
    'src/ui/edit/edit-geometry.js': ['9', '4'], // EPS = 1e-9 üssü · köşe sayısı (nw, ne, se, sw)
    'src/ui/edit/edit-controller.js': ['180'], // DEG = π/180 (operatör döndürmesi derece)
    'src/ui/edit/edit-model.js': ['6'], // MIN_EXTENT = 1e-6 üssü (sıfır boyut koruması)
  };
  it('src/ui/**/*.js: izin listesi dışı sayısal değişmez yok (sayılar config.ui\'de)', () => {
    const found = [];
    for (const f of walk(join(studioRoot, 'src/ui'))) {
      const rel = relStudio(f);
      const allowed = new Set([...ALLOW['*'], ...(ALLOW[rel] ?? [])]);
      const { bare } = strip(read(f));
      for (const m of bare.matchAll(/(?<![\w.$])(\d+(?:\.\d+)?)(?![\w.])/g)) if (!allowed.has(m[1])) found.push(`${rel}: ${m[1]}`);
    }
    expect([...new Set(found)]).toEqual([]);
  });
});
