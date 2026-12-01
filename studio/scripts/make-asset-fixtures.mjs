// F6b varlık fikstürleri (T15a). İki küme (sayılar ve adlar test/e2e/e2e.config.js `assets`):
//  1) ÜRETİLENLER  (test/fixtures/generated/assets/, gitignore): PNG, düz GLB, sahte/bozuk dosyalar, proje dosyaları.
//     Bağımsız Node (yalnız pngjs, zaten dev bağımlılığı), deterministik: iki üretimde aynı sha256. global-setup yoksa üretir.
//  2) DEPODAKİLER  (test/fixtures/assets/, git'te): WebM, MP4, JPEG, WebP, Draco/Meshopt GLB. Kodlayıcı gerektirir; yalnız
//     `--regen` ile ffmpeg + @gltf-transform/cli + Playwright Chromium (WebP) çağrılır (child_process, dev aracı).
//     Normal koşuda okunur, üretilmez. KAYNAK.md komutları, araç sürümlerini ve sha256'ları taşır.
// Kullanım:
//   node scripts/make-asset-fixtures.mjs            üretilenleri üretir (varsa üzerine yazar)
//   node scripts/make-asset-fixtures.mjs --check    depodakilerin varlığı + sha256'sı KAYNAK.md ile aynı mı
//   node scripts/make-asset-fixtures.mjs --regen    depodakileri yeniden üretir + KAYNAK.md yazar (ffmpeg, ağ ilk npx'te)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { e2e } from '../test/e2e/e2e.config.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const A = e2e.assets;
const F = A.fixtures;
export const generatedDir = resolve(root, A.dirs.generated);
export const storedDir = resolve(root, A.dirs.stored);
export const kaynakPath = resolve(root, A.dirs.kaynak);

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Deterministik sözde rastgele (mulberry32). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randomBytes(n, seed) {
  const r = mulberry32(seed);
  const b = Buffer.alloc(n);
  for (let i = 0; i < n; i++) b[i] = Math.floor(r() * 256);
  return b;
}

// --- PNG -----------------------------------------------------------------------------------------------------------
function pngOf(width, height, pixelAt) {
  const png = new PNG({ width, height, colorType: 6 });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = pixelAt(x, y);
      const i = (y * width + x) * 4;
      png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = a;
    }
  }
  return PNG.sync.write(png, { deflateLevel: 9 });
}

/** Çeyrek: yarım genişlik/yükseklik sınırında bölünür (xn < 0.5 sol, yn < 0.5 üst). */
function dortRenkPng() {
  const { width, height, quadrants } = F.dortRenk;
  return pngOf(width, height, (x, y) => {
    const q = quadrants.find((c) => (c.at[0] < 0.5) === (x < width / 2) && (c.at[1] < 0.5) === (y < height / 2));
    return q.rgb;
  });
}

// --- GLB -----------------------------------------------------------------------------------------------------------
/** Kutu: 24 köşe (yüz başına 4, normal ayrı), 36 indeks. Döner { json, bin }. */
function boxGeometry([sx, sy, sz]) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  // her yüz: normal + 4 köşe (saat yönü tersi, dışa bakar)
  const faces = [
    { n: [1, 0, 0], v: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { n: [-1, 0, 0], v: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    { n: [0, 1, 0], v: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { n: [0, -1, 0], v: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
  ];
  const pos = new Float32Array(24 * 3), nor = new Float32Array(24 * 3), idx = new Uint16Array(36);
  faces.forEach((f, fi) => {
    f.v.forEach((v, vi) => {
      pos.set(v, (fi * 4 + vi) * 3);
      nor.set(f.n, (fi * 4 + vi) * 3);
    });
    idx.set([0, 1, 2, 0, 2, 3].map((k) => fi * 4 + k), fi * 6);
  });
  const bin = Buffer.concat([Buffer.from(idx.buffer), Buffer.from(pos.buffer), Buffer.from(nor.buffer)]); // 72 + 288 + 288 bayt (4'e hizalı)
  return { bin, idxLen: idx.byteLength, posLen: pos.byteLength, norLen: nor.byteLength, half: [hx, hy, hz] };
}

function gltfJson(buffer) {
  const K = F.kutu;
  const g = boxGeometry(K.size);
  const json = {
    asset: { version: '2.0', generator: 'playground-asset-fixtures' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'kutu' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 1, NORMAL: 2 }, indices: 0, material: 0 }] }],
    materials: [{
      name: 'kutu',
      pbrMetallicRoughness: { baseColorFactor: K.baseColor, metallicFactor: K.metallic, roughnessFactor: K.roughness },
      emissiveFactor: K.emissive,
    }],
    accessors: [
      { bufferView: 0, componentType: 5123, count: 36, type: 'SCALAR', max: [23], min: [0] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3', max: g.half, min: g.half.map((v) => -v) },
      { bufferView: 2, componentType: 5126, count: 24, type: 'VEC3' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: g.idxLen, target: 34963 },
      { buffer: 0, byteOffset: g.idxLen, byteLength: g.posLen, target: 34962 },
      { buffer: 0, byteOffset: g.idxLen + g.posLen, byteLength: g.norLen, target: 34962 },
    ],
    buffers: [{ byteLength: g.bin.length, ...buffer }],
  };
  return { json, bin: g.bin };
}

const pad4 = (buf, byte) => (buf.length % 4 === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4), byte)]));

/** GLB kapsayıcısı. version/length/chunks ezilebilir (v1.glb, bozuk.glb için). */
function glb({ json, bin = null, version = 2, jsonBytes = null }) {
  const jsonBuf = pad4(jsonBytes ?? Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const chunks = [];
  const head = (len, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.write(type, 4, 'ascii'); return h; };
  chunks.push(head(jsonBuf.length, 'JSON'), jsonBuf);
  if (bin) { const b = pad4(bin, 0); chunks.push(head(b.length, 'BIN\0'), b); }
  const body = Buffer.concat(chunks);
  const h = Buffer.alloc(12);
  h.write('glTF', 0, 'ascii');
  h.writeUInt32LE(version, 4);
  h.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([h, body]);
}

// --- Diğer sahte/bozuk dosyalar ---------------------------------------------------------------------------------------
const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  const h = Buffer.alloc(8);
  h.writeUInt32BE(8 + body.length, 0);
  h.write(type, 4, 'ascii');
  return Buffer.concat([h, body]);
};
const ftyp = (major, minor, compat) => box('ftyp', Buffer.from(major, 'ascii'), Buffer.from(Uint32Array.of(minor).buffer).reverse(), ...compat.map((c) => Buffer.from(c, 'ascii')));

const PNG_SIG = Buffer.from('89504e470d0a1a0a', 'hex');
// 1×1 geçerli GIF89a (sahte.gif: imza geçerli ama desteklenmeyen tür)
const GIF = Buffer.from('47494638396101000100800000000000ffffff21f90401000000002c00000000010001000002024401003b', 'hex');

// --- Proje dosyaları -------------------------------------------------------------------------------------------------
const json = (o) => `${JSON.stringify(o, null, 2)}\n`;

/** F6a biçimi (sürüm 1, `assets` alanı yok): Şekil + Metin + LFO, LFO → Şekil x bağlantısı. */
function eskiV1Studyo() {
  return json({
    format: 'playground',
    version: 1,
    meta: { name: 'Eski proje', created: F.v1Created },
    nodes: [
      { id: 'n_shape001', type: 'shape', kind: 'object', name: 'Şekil 1', enabled: true,
        params: { form: 'rect', x: 0, y: 0, width: 0.5, height: 0.5, rotation: 0, color: '#ffffff', opacity: 1 } },
      { id: 'n_text0001', type: 'text', kind: 'object', name: 'Metin 1', enabled: true,
        params: { text: 'Merhaba', font: 'manrope', size: 0.3, x: 0, y: -0.6, rotation: 0, color: '#ffffff', align: 'center', opacity: 1 } },
      { id: 'n_lfo00001', type: 'lfo', kind: 'signal', name: 'LFO 1', enabled: true,
        params: { shape: 'sin', rate: 1, phase: 0 } },
    ],
    connections: [
      { id: 'c_conn0001', kind: 'signal', from: { node: 'n_lfo00001', output: 'value' }, to: { node: 'n_shape001', param: 'x' },
        map: { range: [-0.5, 0.5], smooth: 0, curve: 'linear', invert: false } },
    ],
  });
}

/** Sürüm 2: dort-renk.png kimliğine "kumsal.png" adıyla başvuran Görsel (depoda yok → eksik). */
function eksikVarlikStudyo(png) {
  return json({
    format: 'playground',
    version: 2,
    meta: { name: 'Eksik varlık', created: F.v1Created },
    nodes: [
      { id: 'n_image001', type: 'image', kind: 'object', name: 'Görsel 1', enabled: true,
        params: { src: sha256(png), x: 0, y: 0, opacity: 1 } },
    ],
    connections: [],
    assets: [{ id: sha256(png), kind: 'image', name: F.eksikAd, mime: 'image/png', bytes: png.length }],
  });
}

// --- Üretilenler ---------------------------------------------------------------------------------------------------
/** İçerik haritası { ad: Buffer|string }. Sıra A.generated ile aynı olmak zorunda değil, kümeler birebir eşit olmalı. */
export function buildGenerated() {
  const dort = dortRenkPng();
  const kutu = gltfJson({}); // bin gömülü (GLB BIN parçası)
  const kutuGlb = glb(kutu);
  const out = {
    'dort-renk.png': dort,
    'beyaz.png': pngOf(F.beyaz.width, F.beyaz.height, () => [255, 255, 255]),
    'genis.png': pngOf(F.genis.width, F.genis.height, (x) => [x % 256, 128, 255 - (x % 256)]),
    'kutu.glb': kutuGlb,
    // buffer uri dış adres, BIN parçası yok: yükleyici bunu istememeli (K30: dış istek 0)
    'dis-uri.glb': glb({ json: gltfJson({ uri: 'http://example.invalid/x.bin' }).json }),
    'v1.glb': glb({ ...kutu, version: 1 }),
    'sahte-svg.png': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#fff"/></svg>\n', 'utf8'),
    'sahte.gif': GIF,
    'avif.mp4': Buffer.concat([ftyp('avif', 0, ['avif', 'mif1', 'miaf']), box('free', Buffer.alloc(64))]),
    'kutu.gltf': Buffer.from(JSON.stringify(gltfJson({ uri: `data:application/octet-stream;base64,${kutu.bin.toString('base64')}` }).json, null, 2) + '\n', 'utf8'),
    'bozuk.mp4': Buffer.concat([ftyp('isom', 512, ['isom', 'iso2', 'avc1', 'mp41']), randomBytes(2048, F.bozukSeed)]),
    'bozuk.png': Buffer.concat([PNG_SIG, randomBytes(256, F.bozukSeed + 1)]),
    // glTF v2 başlığı + JSON olmayan parça (uzunluk başlıkla tutarlı)
    'bozuk.glb': glb({ jsonBytes: randomBytes(256, F.bozukSeed + 2), version: 2 }),
    'eski-v1.studyo': eskiV1Studyo(),
    'eksik-varlik.studyo': eksikVarlikStudyo(dort),
  };
  const have = Object.keys(out).sort().join();
  const want = Object.keys(A.generated).sort().join();
  if (have !== want) throw new Error(`[asset-fixtures] üretilen küme e2e.config.js assets.generated ile uyuşmuyor:\n  ${have}\n  ${want}`);
  return out;
}

/** Üretilenleri yazar → { ad: sha256 }. */
export function makeGeneratedAssets(dir = generatedDir) {
  mkdirSync(dir, { recursive: true });
  const hashes = {};
  for (const [name, content] of Object.entries(buildGenerated())) {
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    writeFileSync(join(dir, name), buf);
    hashes[name] = sha256(buf);
  }
  return hashes;
}

/** Eksik üretilen fikstürler. */
export const missingGenerated = (dir = generatedDir) => Object.keys(A.generated).filter((n) => !existsSync(join(dir, n)));
/** Eksik depodaki fikstürler. */
export const missingStored = (dir = storedDir) => Object.keys(A.stored).filter((n) => !existsSync(join(dir, n)) || statSync(join(dir, n)).size === 0);

// --- KAYNAK.md ----------------------------------------------------------------------------------------------------
/** KAYNAK.md tablosu: `| ad | bayt | sha256 |` satırları → { ad: { bytes, sha256 } }. */
export function readKaynak(path = kaynakPath) {
  const map = {};
  if (!existsSync(path)) return map;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = /^\|\s*`([^`]+)`\s*\|\s*(\d+)\s*\|\s*`([0-9a-f]{64})`\s*\|/.exec(line);
    if (m) map[m[1]] = { bytes: Number(m[2]), sha256: m[3] };
  }
  return map;
}

/** Depodakiler var mı, bayt ve sha256 KAYNAK.md ile aynı mı, toplam sınır içinde mi → { ok, problems[], total }. */
export function checkStored(dir = storedDir) {
  const problems = [];
  const kaynak = readKaynak();
  let total = 0;
  for (const name of Object.keys(A.stored)) {
    const p = join(dir, name);
    if (!existsSync(p)) { problems.push(`${name}: yok`); continue; }
    const buf = readFileSync(p);
    total += buf.length;
    const k = kaynak[name];
    if (!k) problems.push(`${name}: KAYNAK.md'de satır yok`);
    else if (k.sha256 !== sha256(buf) || k.bytes !== buf.length) problems.push(`${name}: sha256/bayt KAYNAK.md ile uyuşmuyor`);
  }
  if (total > A.storedMaxBytes) problems.push(`toplam ${total} bayt > ${A.storedMaxBytes}`);
  return { ok: problems.length === 0, problems, total };
}

// --- --regen -----------------------------------------------------------------------------------------------------
const bin = {
  ffmpeg: process.env.FFMPEG || A.regen.ffmpeg,
  ffprobe: process.env.FFPROBE || A.regen.ffprobe,
};
// npx'i Node ile çalıştır (kabuk/.cmd yok, ADR-0009): node ile gelen npm'in npx-cli.js'i; bulunamazsa PATH'teki `npx`.
const npxCli = resolve(dirname(process.execPath), process.platform === 'win32' ? 'node_modules/npm/bin/npx-cli.js' : '../lib/node_modules/npm/bin/npx-cli.js');
const npx = (args) => (existsSync(npxCli) ? run(process.execPath, [npxCli, ...args]) : run('npx', args));
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, ...opts }).toString();

/** Kayan beyaz çubuk + 2 sn'de tam tur dönen zemin tonu; tek `filter_complex` kaynağı (giriş dosyası yok). */
function motionGraph({ width, height, seconds, fps, bgHex, barWidth }) {
  return [
    `color=c=0x${bgHex}:s=${width}x${height}:r=${fps}:d=${seconds},hue=h='360*t/${seconds}'[bg]`,
    `color=c=white:s=${barWidth}x${height}:r=${fps}:d=${seconds}[bar]`,
    `[bg][bar]overlay=x='mod(t*${width / 2},W)':y=0:eval=frame,format=yuv420p[v]`,
  ].join(';');
}
const BITEXACT = ['-fflags', '+bitexact', '-flags', '+bitexact', '-map_metadata', '-1', '-threads', '1'];

function ffmpegWebm(out, spec) {
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-filter_complex', motionGraph(spec), '-map', '[v]', '-t', String(spec.seconds),
    '-c:v', 'libvpx', '-b:v', `${spec.kbps}k`, '-g', String(spec.keyframeEvery), '-keyint_min', String(spec.keyframeEvery),
    '-auto-alt-ref', '0', '-lag-in-frames', '0', '-an', ...BITEXACT, out];
  run(bin.ffmpeg, args);
  return args;
}

function ffmpegMp4(out, spec) {
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-filter_complex', motionGraph(spec), '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', // girişsiz filter_complex kaynağı + tek giriş (0 = sessiz ses)
    '-map', '[v]', '-map', '0:a', '-t', String(spec.seconds),
    '-c:v', 'libx264', '-profile:v', 'baseline', '-pix_fmt', 'yuv420p', '-g', String(spec.keyframeEvery), '-keyint_min', String(spec.keyframeEvery),
    '-sc_threshold', '0', '-bf', '0', '-c:a', 'aac', '-b:a', '32k', '-ac', '1', '-movflags', '+faststart', ...BITEXACT, out];
  run(bin.ffmpeg, args);
  return args;
}

function ffmpegJpeg(inPng, out) {
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', inPng, '-frames:v', '1', '-q:v', '2', ...BITEXACT, out];
  run(bin.ffmpeg, args);
  return args;
}

/** WebP: ffmpeg'te libwebp yok → Playwright Chromium canvas.toDataURL('image/webp', 1) (quality 1 = kayıpsız VP8L). */
async function chromiumWebp(inPng, out) {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ headless: true, channel: 'chromium' });
  try {
    const page = await browser.newPage();
    const b64 = await page.evaluate(async (dataUrl) => {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      return c.toDataURL('image/webp', 1).split(',')[1];
    }, `data:image/png;base64,${readFileSync(inPng).toString('base64')}`);
    writeFileSync(out, Buffer.from(b64, 'base64'));
    return `Chromium ${browser.version()}`;
  } finally {
    await browser.close();
  }
}

function gltfTransform(args) {
  const v = A.regen.gltfTransform;
  npx(['-y', `@gltf-transform/cli@${v}`, ...args]);
  return ['npx', '-y', `@gltf-transform/cli@${v}`, ...args];
}

/** GLB JSON parçasındaki extensionsUsed. */
export function glbExtensions(buf) {
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8')).extensionsUsed ?? [];
}

function probe(path, extra) {
  return JSON.parse(run(bin.ffprobe, ['-v', 'error', '-print_format', 'json', ...extra, path]));
}

export async function regenStored() {
  const tmp = mkdtempSync(join(tmpdir(), 'asset-fixtures-'));
  try {
    mkdirSync(storedDir, { recursive: true });
    // kaynaklar: üretilen dort-renk.png ve kutu.glb
    const gen = join(tmp, 'gen');
    makeGeneratedAssets(gen);
    const dort = join(gen, 'dort-renk.png');
    const kutu = join(gen, 'kutu.glb');
    const to = (n) => join(storedDir, n);
    const cmds = {};

    cmds['hareket.webm'] = `ffmpeg ${ffmpegWebm(to('hareket.webm'), F.hareket).join(' ')}`;
    cmds['hareket-720p.webm'] = `ffmpeg ${ffmpegWebm(to('hareket-720p.webm'), F.hareket720).join(' ')}`;
    cmds['hareket.mp4'] = `ffmpeg ${ffmpegMp4(to('hareket.mp4'), F.hareket).join(' ')}`;
    cmds['kare.jpg'] = `ffmpeg ${ffmpegJpeg(dort, to('kare.jpg')).join(' ')}`;
    const chromiumVersion = await chromiumWebp(dort, to('kare.webp'));
    cmds['kare.webp'] = `Playwright ${chromiumVersion}: canvas.toDataURL('image/webp', 1) (dort-renk.png çizilir)`;
    cmds['kutu-draco.glb'] = gltfTransform(['draco', kutu, to('kutu-draco.glb'), '--method', 'edgebreaker']).join(' ');
    cmds['kutu-meshopt.glb'] = gltfTransform(['meshopt', kutu, to('kutu-meshopt.glb'), '--level', 'high']).join(' ');

    // doğrulama: gerçekten sıkıştırılmış mı
    const dr = glbExtensions(readFileSync(to('kutu-draco.glb')));
    const me = glbExtensions(readFileSync(to('kutu-meshopt.glb')));
    if (!dr.includes('KHR_draco_mesh_compression')) throw new Error(`kutu-draco.glb Draco kullanmıyor: ${dr}`);
    if (!me.includes('EXT_meshopt_compression')) throw new Error(`kutu-meshopt.glb Meshopt kullanmıyor: ${me}`);

    const versions = {
      ffmpeg: run(bin.ffmpeg, ['-version']).split('\n')[0],
      gltfTransform: npx(['-y', `@gltf-transform/cli@${A.regen.gltfTransform}`, '--version']).trim(),
      chromium: chromiumVersion,
      node: process.version,
      pngjs: JSON.parse(readFileSync(resolve(root, 'node_modules/pngjs/package.json'), 'utf8')).version,
    };
    writeKaynak(cmds, versions, { dr, me }, gen);
    return { cmds, versions };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function writeKaynak(cmds, versions, ext, tmpGen) {
  const rows = Object.keys(A.stored).map((n) => {
    const buf = readFileSync(join(storedDir, n));
    return { n, bytes: buf.length, sha: sha256(buf) };
  });
  const total = rows.reduce((s, r) => s + r.bytes, 0);
  const keyframes = (n) => {
    const frames = probe(join(storedDir, n), ['-select_streams', 'v', '-show_entries', 'frame=key_frame', '-show_frames']).frames;
    return `${frames.length} kare, anahtar: ${frames.filter((f) => f.key_frame === 1).length}`;
  };
  // KAYNAK.md'ye makineye özgü yol girmesin: depo ve geçici dizinleri göreli adlara çevir
  const portable = (c) => c.replaceAll(storedDir, A.dirs.stored).replaceAll(join(tmpGen, '.'), A.dirs.generated).replaceAll(tmpGen, A.dirs.generated);
  for (const k of Object.keys(cmds)) cmds[k] = portable(cmds[k]);
  const text = `# Depodaki ikili varlık fikstürleri (F6b T15a)

Bu dosya \`node scripts/make-asset-fixtures.mjs --regen\` tarafından yazılır; elle düzenleme. Dosyalar git'e konur
(ikili, toplam ${total} bayt, sınır ${A.storedMaxBytes}); normal e2e koşusu bunları ÜRETMEZ, yalnız okur ve yoksa
\`--regen\` önerir. Windows'ta e2e koşusu ffmpeg gerektirmez. Doğrulama: \`node scripts/make-asset-fixtures.mjs --check\`.

## Araç sürümleri
- ${versions.ffmpeg}
- @gltf-transform/cli ${versions.gltfTransform} (MIT; \`npx -y @gltf-transform/cli@${versions.gltfTransform}\`; package.json'a girmez)
- WebP kodlayıcı: ${versions.chromium} (ffmpeg bu makinede libwebp'siz)
- Node ${versions.node}, pngjs ${versions.pngjs}

## Dosyalar
| dosya | bayt | sha256 |
|---|---|---|
${rows.map((r) => `| \`${r.n}\` | ${r.bytes} | \`${r.sha}\` |`).join('\n')}

## Üretim komutları
Kaynaklar \`scripts/make-asset-fixtures.mjs\`'in ürettiği \`dort-renk.png\` (256×128: sol-üst kırmızı, sağ-üst yeşil,
sol-alt mavi, sağ-alt beyaz) ve \`kutu.glb\` (1 × 0,6 × 0,4 kutu, beyaz taban + düşük yayılım). Video içeriği: kayan
beyaz çubuk + 360° dönen zemin tonu (\`motionGraph\`, ffmpeg \`filter_complex\`; ${F.hareket.keyframeEvery} karede anahtar kare).
Sayılar \`test/e2e/e2e.config.js\` \`assets.fixtures\`.
\`\`\`
${Object.entries(cmds).map(([n, c]) => `# ${n}\n${c}`).join('\n')}
\`\`\`

## Doğrulama notları
- \`kutu-draco.glb\` extensionsUsed: ${ext.dr.join(', ')}
- \`kutu-meshopt.glb\` extensionsUsed: ${ext.me.join(', ')}
- \`hareket.webm\`: ${keyframes('hareket.webm')} · \`hareket-720p.webm\`: ${keyframes('hareket-720p.webm')} · \`hareket.mp4\`: ${keyframes('hareket.mp4')}
- ffmpeg bayt-özdeşliği garanti değildir (\`-fflags +bitexact -threads 1\` kullanılır); dosyalar depoda olduğu için sorun
  değil, sha256 bu dosyalarındır. Yeniden üretince sha256 değişirse bu dosya yeniden yazılır ve fark commit'e girer.
`;
  writeFileSync(kaynakPath, text);
}

// --- CLI -----------------------------------------------------------------------------------------------------------
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const flag = process.argv[2];
  if (flag === '--regen') {
    const { versions } = await regenStored();
    console.log(`[asset-fixtures] depodakiler yeniden üretildi (${JSON.stringify(versions)})`);
    const c = checkStored();
    console.log(`[asset-fixtures] ${c.ok ? 'tamam' : `SORUN: ${c.problems.join('; ')}`} · toplam ${c.total} bayt`);
    if (!c.ok) process.exit(1);
  } else if (flag === '--check') {
    const c = checkStored();
    console.log(`[asset-fixtures] ${c.ok ? 'tamam' : `SORUN: ${c.problems.join('; ')}`} · toplam ${c.total} bayt`);
    if (!c.ok) process.exit(1);
  } else {
    const h = makeGeneratedAssets();
    console.log(`[asset-fixtures] ${Object.keys(h).length} dosya → ${generatedDir}`);
  }
}
