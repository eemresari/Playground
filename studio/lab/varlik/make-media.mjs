// lab/varlik/make-media.mjs — T10b spike'ı için geçici medya üretir (.tmp/, git dışı). Node + ffmpeg (ADR-0009:
// kabuk komutu yok, spawnSync argüman dizisi). ffmpeg yolu: FFMPEG ortam değişkeni ya da PATH'teki `ffmpeg`.
// Üretilenler: clip.webm (VP9, 2 s, 0,5 s anahtar kare), clip.mp4 (H.264 baseline + AAC, faststart), color.png
// (64×64 düz renk 200,100,50), box-draco.glb (KHR_draco_mesh_compression; three DRACOExporter + draco_encoder.js),
// meshopt.bin (el yapımı meshopt vertex codec v0 akışı; S3 çözücü sınaması).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInThisContext } from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
export const mediaDir = join(here, '.tmp');
const threeDir = join(here, '../../node_modules/three');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';

function ff(out, args) {
  const file = join(mediaDir, out);
  if (existsSync(file)) return;
  const r = spawnSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', ...args, file], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`ffmpeg başarısız: ${out}`);
}

async function dracoGlb() {
  const file = join(mediaDir, 'box-draco.glb');
  if (existsSync(file)) return;
  // three paketi "type": "module" → require ESM sayar; UMD betiği vm'de CommonJS sarmalıyla çalıştırılır
  const mod = { exports: {} };
  const src = readFileSync(join(threeDir, 'examples/jsm/libs/draco/draco_encoder.js'), 'utf8');
  runInThisContext(`(function (module, exports) {${src}\n})`)(mod, mod.exports);
  globalThis.DracoEncoderModule = mod.exports;
  const THREE = await import('three');
  const { DRACOExporter } = await import(pathToFileURL(join(threeDir, 'examples/jsm/exporters/DRACOExporter.js')).href);
  const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  geo.deleteAttribute('uv');
  const mesh = new THREE.Mesh(geo);
  const draco = new DRACOExporter().parse(mesh, { exportUvs: false, exportNormals: true, exportColor: false });
  const vtx = geo.attributes.position.count;
  const bin = Buffer.from(draco.buffer, draco.byteOffset, draco.byteLength);
  const binPadded = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const json = {
    asset: { version: '2.0', generator: 'T10b spike' },
    extensionsUsed: ['KHR_draco_mesh_compression'],
    extensionsRequired: ['KHR_draco_mesh_compression'],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{
      attributes: { POSITION: 0, NORMAL: 1 },
      mode: 4,
      extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: 0, NORMAL: 1 } } },
    }] }],
    accessors: [
      { componentType: 5126, count: vtx, type: 'VEC3', min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] },
      { componentType: 5126, count: vtx, type: 'VEC3' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }],
    buffers: [{ byteLength: binPadded.length }],
  };
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + js.length + 8 + binPadded.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  writeFileSync(file, Buffer.concat([header, ch(js.length, 0x4e4f534a), js, ch(binPadded.length, 0x004e4942), binPadded]));
}

/** meshopt vertex codec v0: 16 köşe × 4 bayt, tüm deltalar 0 (başlık 2 bit = 0) → her köşe kuyruktaki köşeye eşit. */
function meshoptBin() {
  const tail = Buffer.alloc(32);
  Buffer.from([0x11, 0x22, 0x33, 0x44]).copy(tail, 28);
  writeFileSync(join(mediaDir, 'meshopt.bin'), Buffer.concat([Buffer.from([0xa0, 0, 0, 0, 0]), tail]));
}

export async function makeMedia() {
  mkdirSync(mediaDir, { recursive: true });
  ff('clip.webm', ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=2', '-c:v', 'libvpx-vp9', '-b:v', '400k',
    '-g', '15', '-pix_fmt', 'yuv420p']);
  ff('clip.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=2', '-f', 'lavfi', '-i',
    'sine=frequency=440:duration=2', '-c:v', 'libx264', '-profile:v', 'baseline', '-level', '3.0', '-pix_fmt', 'yuv420p',
    '-g', '15', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-shortest']);
  // Büyük video: aralık isteklerinin gerçekten parçalı geldiğini görmek için (~20 MB, 20 s 720p)
  ff('big.webm', ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=20', '-c:v', 'libvpx-vp9', '-b:v', '8M',
    '-deadline', 'realtime', '-cpu-used', '8', '-g', '15', '-pix_fmt', 'yuv420p']);
  ff('color.png', ['-f', 'lavfi', '-i', 'color=c=0xC86432:s=64x64', '-frames:v', '1']);
  await dracoGlb();
  meshoptBin();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await makeMedia();
