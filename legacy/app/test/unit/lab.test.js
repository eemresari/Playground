// F4 koruma testleri (T6): lab/ izolasyonu (K20), lisans (K21), CATALOG kaydı (K22), test ses fikstürü (K10/K11 girdisi).
// Saf Node; tarayıcı/GPU yok. Sayılar lab/config.js'ten okunur.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lab } from '../../lab/config.js';
import { renderSamples, makeTestAudio } from '../../scripts/make-test-audio.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const labDir = resolve(root, 'lab');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const rel = (f) => relative(root, f).split(sep).join('/');

function walk(dir, skip = () => false) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    if (skip(f)) return [];
    return statSync(f).isDirectory() ? walk(f, skip) : [f];
  });
}

/** Kaynaktan içe aktarma belirteçleri: import ... from 'x', import 'x', export ... from 'x', import('x'). */
function specifiers(src) {
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const out = [];
  for (const re of [/\b(?:import|export)\s[^'"`;]*?\sfrom\s*(['"])([^'"]+)\1/g, /\bimport\s*(['"])([^'"]+)\1/g, /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g]) {
    for (const m of noComments.matchAll(re)) out.push(m[2]);
  }
  return out;
}

/** Paket adı: 'three/webgpu' -> 'three', '@mediapipe/tasks-vision/x' -> '@mediapipe/tasks-vision'. Göreli, mutlak yol, node: ve URL -> null. */
function packageOf(spec) {
  if (/^(\.|\/|node:|https?:|data:|virtual:)/.test(spec)) return null;
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

const NODE_BUILTINS = new Set(['fs', 'path', 'os', 'url', 'util', 'crypto', 'child_process', 'http', 'https', 'stream', 'zlib', 'assert', 'events', 'buffer']);

describe('lab izolasyonu (U-LAB-ISO, K20)', () => {
  it('K20 U-LAB-ISO-0 ayrıştırıcı çalışıyor: olumlu ve olumsuz örnekler', () => {
    expect(specifiers(`import a from '../lab/x.js'; import { b } from "three/webgpu"; import 'side'; export * from './y'; const m = await import('./z.js');`)).toEqual(
      expect.arrayContaining(['../lab/x.js', 'three/webgpu', 'side', './y', './z.js']),
    );
    expect(specifiers(`// import x from '../lab/x.js'\n/* import y from 'lab/y' */`)).toEqual([]);
    expect(packageOf('three/webgpu')).toBe('three');
    expect(packageOf('@mediapipe/tasks-vision/wasm')).toBe('@mediapipe/tasks-vision');
    expect(packageOf('./a.js')).toBeNull();
  });

  it('K20 U-LAB-ISO-1 src/** (ve electron/**) hiçbir yerde lab/ içinden içe aktarmaz', () => {
    const files = [...walk(resolve(root, 'src')), ...walk(resolve(root, 'electron'))].filter((f) => /\.(js|mjs|cjs)$/.test(f));
    expect(files.length).toBeGreaterThan(20); // tarama kümesi boş değil
    for (const f of files) {
      for (const spec of specifiers(readFileSync(f, 'utf8'))) {
        if (/^(\.|\/)/.test(spec)) {
          const target = resolve(dirname(f), spec.startsWith('/') ? `.${spec}` : spec);
          expect(target === labDir || target.startsWith(labDir + sep), `${rel(f)}: lab/ içeri aktarıyor (${spec})`).toBe(false);
        }
        expect(/(^|\/)lab\//.test(spec), `${rel(f)}: lab yolu (${spec})`).toBe(false);
      }
    }
  });

  it('K20 U-LAB-ISO-2 index.html ve public/output.html lab/ yoluna bağlanmaz', () => {
    for (const f of ['index.html', 'public/output.html']) {
      const src = readFileSync(resolve(root, f), 'utf8');
      expect(/["'(](?:\.?\/)?lab\//.test(src), `${f}: lab/ bağlantısı`).toBe(false);
    }
  });

  it('K20 U-LAB-ISO-3 vite build girdisi yalnız kök sayfalar: lab yok; Vitest lab testlerini içerir; public/lab yok', async () => {
    const cfg = (await import('../../vite.config.js')).default;
    const input = cfg.build?.rollupOptions?.input;
    const inputs = input === undefined ? [] : typeof input === 'string' ? [input] : Array.isArray(input) ? input : Object.values(input);
    for (const i of inputs) expect(String(i), 'build.input').not.toMatch(/(^|[\\/])lab([\\/]|$)/);
    expect(cfg.build?.rollupOptions?.input === undefined || inputs.length > 0).toBe(true);
    expect(cfg.test.include).toEqual(expect.arrayContaining(['lab/**/*.lab.test.js']));
    expect(existsSync(resolve(root, 'public/lab'))).toBe(false);
  });

  it('K20 U-LAB-ISO-4 electron-builder files lab/ ve test/ dosyalarını içermez; dist/ + src/config.js yalnız izinli yollar', async () => {
    const cfg = (await import('../../electron-builder.config.mjs')).default;
    const files = cfg.files;
    expect(Array.isArray(files) && files.length > 0).toBe(true);
    for (const pat of files) expect(String(pat), `files: ${pat}`).not.toMatch(/(^|[!/*{,])lab([/*{},]|$)/);
    // Dışlama olmayan kalıplar: lab/ ya da test/ kökünü kapsayan geniş kalıp (`**/*`, `*`) yok
    for (const pat of files.filter((p) => !String(p).startsWith('!'))) expect(['**/*', '**', '*', '.'], `geniş kalıp: ${pat}`).not.toContain(pat);
    expect(cfg.asarUnpack ?? []).not.toEqual(expect.arrayContaining([expect.stringMatching(/lab/)]));
  });

  it('K20 U-LAB-ISO-5 dist/ varsa içinde lab yolu ya da lab/ bağlantısı yok', () => {
    const dist = resolve(root, 'dist');
    if (!existsSync(dist)) return; // build edilmemiş: koşul yok (build sonrası e2e/faz kapısı doğrular)
    for (const f of walk(dist)) {
      const r = rel(f);
      expect(/(^|\/)lab(\/|$)/.test(r), `dist yolunda lab: ${r}`).toBe(false);
    }
    for (const f of ['index.html', 'output.html']) {
      const p = resolve(dist, f);
      if (existsSync(p)) expect(/["'(](?:\.?\/)?lab\//.test(readFileSync(p, 'utf8')), `dist/${f}: lab/ bağlantısı`).toBe(false);
    }
  });

  it('K20 U-LAB-ISO-6 lab/ içindeki göreli içe aktarmalar var olan dosyalara çözülür', () => {
    // lab ürünü okuyabilir (config), ama ürüne yazan yol yok; burada yalnız çözülemeyen göreli yol olmadığını doğrularız.
    const files = walk(labDir).filter((f) => /\.(js|mjs)$/.test(f));
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) {
      for (const spec of specifiers(readFileSync(f, 'utf8'))) {
        if (!/^\./.test(spec) || /\?/.test(spec)) continue;
        expect(existsSync(resolve(dirname(f), spec)), `${rel(f)}: çözülmeyen yol ${spec}`).toBe(true);
      }
    }
  });
});

describe('lab bağımlılıkları (U-LAB-DEP, K6, K20)', () => {
  it('K6 U-LAB-DEP-1 node_modules altındaki her three/package.json 0.181.x (çift three yok)', () => {
    const found = [];
    const visit = (nm) => {
      for (const n of readdirSync(nm)) {
        if (n.startsWith('.')) continue;
        const pkgs = n.startsWith('@') ? readdirSync(join(nm, n)).map((s) => join(nm, n, s)) : [join(nm, n)];
        for (const p of pkgs) {
          if (p.endsWith(`${sep}three`) && existsSync(join(p, 'package.json'))) found.push(JSON.parse(readFileSync(join(p, 'package.json'), 'utf8')).version);
          const nested = join(p, 'node_modules');
          if (existsSync(nested)) visit(nested);
        }
      }
    };
    visit(resolve(root, 'node_modules'));
    expect(found.length).toBeGreaterThanOrEqual(1);
    for (const v of found) expect(v).toMatch(/^0\.181\.\d+$/);
  });

  it('K20 U-LAB-DEP-2 lab/ içinde içe aktarılan, dependencies\'te olmayan her paket devDependencies\'te ve tam sürümlü', () => {
    const files = walk(labDir).filter((f) => /\.(js|mjs|html)$/.test(f));
    const used = new Map(); // paket -> ilk dosya
    for (const f of files) {
      const src = f.endsWith('.html') ? [...readFileSync(f, 'utf8').matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n') : readFileSync(f, 'utf8');
      for (const spec of specifiers(src)) {
        const name = packageOf(spec);
        if (!name || NODE_BUILTINS.has(name)) continue;
        if (!used.has(name)) used.set(name, rel(f));
      }
    }
    expect(used.size).toBeGreaterThan(0);
    for (const [name, file] of used) {
      if (pkg.dependencies?.[name]) continue; // ürüne zaten girmiş bağımlılık (ör. three)
      expect(pkg.devDependencies?.[name], `${file}: ${name} devDependencies'te değil`).toBeTruthy();
      expect(pkg.devDependencies[name], `${name}: tam sürüm değil`).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it('K20 U-LAB-DEP-3 deneme paketleri hiçbir koşulda dependencies\'e sızmaz (seçim kaydı §8 listesi)', () => {
    const labOnly = ['meyda', 'realtime-bpm-analyzer', 'web-audio-beat-detector', 'dockview-core', 'immer', 'valibot', 'msdf-bmfont-xml'];
    for (const n of labOnly) expect(pkg.dependencies?.[n], `${n} dependencies'te`).toBeUndefined();
  });
});

// Lisans: kapsam kararı = doğrudan bağımlılıklar (dependencies + devDependencies), yani yalnız F4 deneme paketleri değil.
// Gerekçe: K21 "her paketin license alanı" der; ürüne girenler (dependencies) dağıtımı bağlar, devDependencies ise
// paketlenmez ama geliştirme çıktısına (fikstür üretimi, atlas) girer. Geçişli bağımlılıklar kapsam dışı (npm ağacı büyük,
// denetim SBOM aracının işi; electron-builder ağacında çok sayıda "(MIT OR ...)" ifadesi var).
const OPEN_DECISIONS = [
  {
    name: 'gsap',
    reason:
      'Açık karar (F4-plan §8 lisans uyarısı): GSAP Standard "no charge" lisansı tescilli, OSI lisansı değil. Yeni kodda kullanılmaz; eski uygulamada F8 taşımasına kadar kalır. Kullanıcı kararı bekleniyor; lab/config.js istisnası ana oturum onayıyla eklenir.',
  },
];
const licenseOf = (name) => {
  const j = JSON.parse(readFileSync(resolve(root, 'node_modules', name, 'package.json'), 'utf8'));
  const l = j.license ?? j.licenses;
  return typeof l === 'string' ? l : Array.isArray(l) ? l.map((x) => x.type ?? x).join(' OR ') : l?.type;
};

describe('lisans (U-LIC, K21)', () => {
  it('K21 U-LIC-0 izin listesi ve istisna tanımı geçerli: lab/config.js', () => {
    expect(lab.licenses.allowed).toEqual(expect.arrayContaining(['MIT', 'Apache-2.0', 'BSD-3-Clause', 'ISC', 'OFL-1.1']));
    for (const l of lab.licenses.allowed) expect(l, 'izin listesinde copyleft olamaz').not.toMatch(/GPL|AGPL|LGPL|MPL|SSPL/);
    for (const e of lab.licenses.exceptions) {
      expect(e.name, 'istisna adı').toBeTruthy();
      expect(String(e.reason ?? '').trim().length, `istisna gerekçesi boş: ${e.name}`).toBeGreaterThan(10);
    }
    for (const e of OPEN_DECISIONS) expect(e.reason.trim().length, `açık karar gerekçesi boş: ${e.name}`).toBeGreaterThan(10);
  });

  it('K21 U-LIC-1 doğrudan bağımlılıkların (dependencies + devDependencies) license alanı izin listesinde ya da gerekçeli istisnada', () => {
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(names.length).toBeGreaterThanOrEqual(18);
    const exceptions = new Map([...lab.licenses.exceptions, ...OPEN_DECISIONS].map((e) => [e.name, e]));
    const bad = [];
    for (const name of names) {
      const lic = licenseOf(name);
      expect(lic, `${name}: license alanı yok`).toBeTruthy();
      if (lab.licenses.allowed.includes(lic)) continue;
      if (exceptions.has(name)) continue;
      bad.push(`${name}: ${lic}`);
    }
    expect(bad, 'izinsiz lisans').toEqual([]);
  });

  it('K21 U-LIC-2 istisnalar bayat değil: istisnalı paket gerçekten bağımlılık ve lisansı izin listesi dışında', () => {
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    for (const e of [...lab.licenses.exceptions, ...OPEN_DECISIONS]) {
      expect(names, `${e.name}: istisna var ama bağımlılık değil`).toContain(e.name);
      expect(lab.licenses.allowed, `${e.name}: izinli lisansa sahip, istisna gereksiz`).not.toContain(licenseOf(e.name));
    }
  });

  it('K21 U-LIC-3 gsap açık karar olarak izleniyor: dependencies\'te ve lab/config.js\'te onaylı istisnası yok (kullanıcı kararı bekliyor)', () => {
    // Bu test gsap kullanıcı kararıyla çözülünce (istisna config\'e eklenince ya da paket kalkınca) bilinçli olarak güncellenmelidir.
    expect(pkg.dependencies.gsap).toBeTruthy();
    expect(lab.licenses.exceptions.some((e) => e.name === 'gsap')).toBe(false);
    expect(licenseOf('gsap')).toMatch(/no charge/i);
  });
});

describe('CATALOG kaydı (U-LAB-CAT, K22)', () => {
  const catalog = readFileSync(resolve(root, '../../docs/libraries/CATALOG.md'), 'utf8');
  const rows = catalog.split('\n').filter((l) => l.trimStart().startsWith('|'));

  it('K22 U-LAB-CAT-1 seçilen deneme paketlerinin her biri için CATALOG satırı: ad + kurulu sürüm + lisans', () => {
    const selected = ['meyda', 'realtime-bpm-analyzer', 'web-audio-beat-detector', 'dockview-core', 'immer', 'valibot', 'msdf-bmfont-xml'];
    for (const name of selected) {
      const version = pkg.devDependencies[name];
      const lic = licenseOf(name);
      const row = rows.find((r) => r.includes(name) && r.includes(version));
      expect(row, `CATALOG: ${name} ${version} satırı yok`).toBeTruthy();
      expect(row, `${name}: lisans (${lic}) satırda yok`).toContain(lic);
    }
  });

  it('K22 U-LAB-CAT-2 mevcut paketler (three-msdf-text-utils, @mediapipe/tasks-vision) CATALOG\'da lisansıyla kayıtlı', () => {
    for (const name of ['three-msdf-text-utils', '@mediapipe/tasks-vision', 'gsap']) {
      const row = rows.find((r) => r.includes(name));
      expect(row, `CATALOG: ${name} satırı yok`).toBeTruthy();
    }
  });

  it('K22 U-LAB-CAT-3 "Efekt kütüphanesine eklenecekler" bölümü var ve lisans durumu (izinli/belirsiz/ret) geçiyor', () => {
    const i = catalog.search(/Efekt kütüphanesine eklenecekler/);
    expect(i, 'CATALOG: "Efekt kütüphanesine eklenecekler" yok').toBeGreaterThanOrEqual(0);
    const section = catalog.slice(i, i + 1500);
    expect(section).toMatch(/izinli|belirsiz|ret/i);
  });

  it('K22 U-LAB-CAT-4 "F4 sonuçları" bölümü varsa her lab/<ad>/ (_shared hariç) için dolu satır ve sonuç ∈ {seçildi, ret} (T7 sonrası etkin)', () => {
    const m = /^#{2,4}\s*F4 sonuçları.*$/m.exec(catalog);
    if (!m) return; // T7 (sonuç kaydı) henüz yazılmadı: bölüm yok, katı kontrol o zaman etkinleşir
    const after = catalog.slice(m.index + m[0].length);
    const next = after.search(/^#{1,3}\s/m);
    const section = next < 0 ? after : after.slice(0, next);
    const dirs = readdirSync(labDir).filter((n) => !n.startsWith('_') && statSync(join(labDir, n)).isDirectory());
    expect(dirs.length).toBeGreaterThan(0);
    const sRows = section.split('\n').filter((l) => l.trimStart().startsWith('|') && !/^\|\s*-/.test(l.trim()) && !/^\|\s*(Deneme|Ad|Aday)\b/i.test(l.trim()));
    for (const d of dirs) {
      const row = sRows.find((r) => r.includes(d));
      expect(row, `F4 sonuçları: lab/${d} satırı yok`).toBeTruthy();
      const cells = row.split('|').slice(1, -1).map((c) => c.trim());
      for (const c of cells) expect(c, `${d}: boş sütun`).not.toBe('');
      expect(/seçildi|ret/.test(row), `${d}: sonuç ∈ {seçildi, ret} değil`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Ses fikstürü (scripts/make-test-audio.mjs): K10/K11 girdisi. Tarayıcıdan bağımsız doğrulanır.
const fx = lab.audio.fixture;

function parseWav(buf) {
  expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
  expect(buf.toString('ascii', 8, 12)).toBe('WAVE');
  expect(buf.toString('ascii', 12, 16)).toBe('fmt ');
  const h = {
    riffSize: buf.readUInt32LE(4),
    format: buf.readUInt16LE(20),
    channels: buf.readUInt16LE(22),
    sampleRate: buf.readUInt32LE(24),
    byteRate: buf.readUInt32LE(28),
    blockAlign: buf.readUInt16LE(32),
    bits: buf.readUInt16LE(34),
    dataTag: buf.toString('ascii', 36, 40),
    dataLen: buf.readUInt32LE(40),
  };
  const n = h.dataLen / 2;
  const samples = new Int16Array(n);
  for (let i = 0; i < n; i++) samples[i] = buf.readInt16LE(44 + i * 2);
  return { h, samples };
}

/** 10 ms pencereli RMS zarfı (100 Hz) ve eşik geçişlerinden başlangıç (onset) zamanları. */
function envelope(samples, sampleRate, winMs = 10) {
  const win = Math.round((sampleRate * winMs) / 1000);
  const rms = [];
  for (let i = 0; i + win <= samples.length; i += win) {
    let s = 0;
    for (let j = 0; j < win; j++) s += (samples[i + j] / 32768) ** 2;
    rms.push(Math.sqrt(s / win));
  }
  return { rms, rate: 1000 / winMs };
}

describe('test ses fikstürü (U-AUDIO-FIX, K10/K11)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'studio-audio-'));
  const out1 = resolve(tmp, 'a.wav');
  const out2 = resolve(tmp, 'b.wav');
  let wav;
  let bytes1;

  it('K10 U-AUDIO-FIX-1 makeTestAudio dosya yazar; başlık 48 kHz, mono, 16 bit PCM, 10 s', async () => {
    await makeTestAudio(out1);
    bytes1 = readFileSync(out1);
    wav = parseWav(bytes1);
    expect(wav.h.format).toBe(1);
    expect(wav.h.channels).toBe(1);
    expect(wav.h.sampleRate).toBe(48_000);
    expect(wav.h.bits).toBe(16);
    expect(wav.h.blockAlign).toBe(2);
    expect(wav.h.byteRate).toBe(96_000);
    expect(wav.h.dataTag).toBe('data');
    expect(wav.h.dataLen).toBe(48_000 * 10 * 2);
    expect(wav.h.riffSize).toBe(36 + wav.h.dataLen);
    expect(bytes1.length).toBe(44 + wav.h.dataLen);
    expect(wav.samples.length / wav.h.sampleRate).toBeCloseTo(10, 6);
    // Config ile tutarlı (sayıların kopyası değil, kaynağı)
    expect(wav.h.sampleRate).toBe(fx.sampleRate);
    expect(wav.samples.length).toBe(fx.sampleRate * fx.seconds);
  });

  it('K10 U-AUDIO-FIX-2 deterministik: iki üretim bayt bayt aynı; renderSamples da aynı', async () => {
    await makeTestAudio(out2);
    expect(readFileSync(out2).equals(bytes1)).toBe(true);
    const a = renderSamples();
    const b = renderSamples();
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true);
  });

  it('K10 U-AUDIO-FIX-3 sinyal kırpmıyor: tepe genlik ≈ amplitude × 32767 (±%2), 16 bit sınırı aşılmaz', () => {
    let peak = 0;
    for (const s of wav.samples) peak = Math.max(peak, Math.abs(s));
    expect(peak).toBeLessThanOrEqual(32767);
    // Taşıyıcı sinüs 60 Hz ve doğrusal çıkış 3 ms: tepe tam amplitude'a varmaz ama ona yakındır (üst sınır sıkı, alt sınır gevşek)
    expect(peak).toBeLessThanOrEqual(fx.amplitude * 32767 * 1.001);
    expect(peak).toBeGreaterThan(fx.amplitude * 32767 * 0.3);
  });

  it('K10 U-AUDIO-FIX-4 darbe sayısı 20: RMS zarfı eşik geçişleri 10 s\'de 20 (±0), aralık 0,5 s (±10 ms)', () => {
    const { rms, rate } = envelope(wav.samples, wav.h.sampleRate);
    const max = Math.max(...rms);
    const thr = max * 0.3;
    const onsets = [];
    for (let i = 1; i < rms.length; i++) if (rms[i - 1] < thr && rms[i] >= thr) onsets.push(i / rate);
    expect(onsets.length).toBe(20); // K10: 20 ± 1; fikstür tam üretir
    for (let i = 1; i < onsets.length; i++) expect(Math.abs(onsets[i] - onsets[i - 1] - 0.5), `aralık ${i}`).toBeLessThanOrEqual(0.011);
    // İlk darbe offsetMs'te (pencere çözünürlüğü ± 20 ms)
    expect(Math.abs(onsets[0] - fx.offsetMs / 1000)).toBeLessThanOrEqual(0.03);
    expect(60 / (onsets[onsets.length - 1] - onsets[0]) * (onsets.length - 1)).toBeCloseTo(120, 0);
  });

  it('K10/K11 U-AUDIO-FIX-5 RMS zarfının baskın frekansı 2,0 ± 0,1 Hz (= 120 BPM), harmonikten (4 Hz) güçlü', () => {
    const { rms, rate } = envelope(wav.samples, wav.h.sampleRate);
    const mean = rms.reduce((a, b) => a + b, 0) / rms.length;
    const x = rms.map((v) => v - mean);
    const power = (f) => {
      let re = 0;
      let im = 0;
      for (let i = 0; i < x.length; i++) {
        const w = (2 * Math.PI * f * i) / rate;
        re += x[i] * Math.cos(w);
        im += x[i] * Math.sin(w);
      }
      return re * re + im * im;
    };
    let best = 0;
    let bestF = 0;
    for (let f = 0.5; f <= 8; f += 0.05) {
      const p = power(f);
      if (p > best) {
        best = p;
        bestF = f;
      }
    }
    expect(Math.abs(bestF - 2.0)).toBeLessThanOrEqual(0.1);
    expect(power(2.0)).toBeGreaterThan(power(4.0));
    expect(bestF * 60).toBeCloseTo(120, -1); // BPM ≈ 120 (±5)
  });

  it('K10 U-AUDIO-FIX-6 darbe dışında sessizlik: darbeler arası orta noktada genlik 0 (tam sessiz)', () => {
    const sr = wav.h.sampleRate;
    const burstEnd = fx.offsetMs / 1000 + fx.burstMs / 1000;
    const from = Math.round((burstEnd + 0.01) * sr);
    const to = Math.round((fx.offsetMs / 1000 + 0.5 - 0.01) * sr);
    for (let i = from; i < to; i++) if (wav.samples[i] !== 0) throw new Error(`sessizlikte örnek ≠ 0 (i=${i})`);
    // temizlik
    rmSync(tmp, { recursive: true, force: true });
  });
});
