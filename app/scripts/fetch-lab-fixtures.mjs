// F4 lab fikstürlerini test/fixtures/generated/lab/ altına indirir (gitignore'lu; repoya girmez). Var olanları atlar
// (--force ile yeniden indirir). Her alt klasöre kaynak/lisans satırı yazan SOURCES.json bırakır.
// Çevrimdışı test kuralı (ADR-0006): testler bu script'i ÇAĞIRMAZ; global-setup eksikse uyarır, indirmeyi elle çalıştırırsın.
// Node, kabuk yok (ADR-0009). Kullanım: npm run fetch-lab-fixtures
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lab } from '../lab/config.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const outDir = resolve(root, lab.fixtures.dir);
const force = process.argv.includes('--force');

const MP = 'https://storage.googleapis.com/mediapipe-assets';
const KHR = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models';
const FONTS = 'https://raw.githubusercontent.com/google/fonts/main/ofl/dmmono';

/**
 * Sabit liste: alt klasör -> { license, note, files: [{ name, url }] }.
 * Lantern'in .bin ve doku dosyaları `Lantern.gltf` içinden okunur (resolveGltfFiles), burada yalnız gltf + belgeler.
 */
export const fixtures = {
  images: {
    license: 'Apache-2.0 (mediapipe deposu düzeyinde; görüntülerin kendi kaynağı belgesiz, kullanıcı teyidi bekliyor)',
    note: 'MediaPipe test görselleri (mediapipe-assets). El/poz denemesi için.',
    files: [
      { name: 'male_full_height_hands.jpg', url: `${MP}/male_full_height_hands.jpg` },
      { name: 'victory.jpg', url: `${MP}/victory.jpg` },
    ],
  },
  lantern: {
    license: 'CC0-1.0 (model dosyaları; üst-belgeler CC-BY-4.0)',
    note: 'Khronos glTF-Sample-Assets Lantern, glTF-Draco varyantı (KHR_draco_mesh_compression zorunlu). Sanatçı: sbtron (Microsoft 2017), Draco sıkıştırma: Frank Galligan 2018.',
    gltf: { name: 'Lantern.gltf', url: `${KHR}/Lantern/glTF-Draco/Lantern.gltf`, base: `${KHR}/Lantern/glTF-Draco/` },
    files: [
      { name: 'LICENSE.md', url: `${KHR}/Lantern/LICENSE.md` },
      { name: 'metadata.json', url: `${KHR}/Lantern/metadata.json` },
    ],
  },
  font: {
    license: 'OFL-1.1 (Copyright 2020 The DM Mono Project Authors)',
    note: 'DM Mono Regular statik TTF (google/fonts ofl/dmmono). Metin (MSDF/TTF) denemesi, Türkçe glif kapsamı.',
    files: [
      { name: 'DMMono-Regular.ttf', url: `${FONTS}/DMMono-Regular.ttf` },
      { name: 'OFL.txt', url: `${FONTS}/OFL.txt` },
    ],
  },
};

/** glTF JSON'undaki buffers[].uri ve images[].uri (data: olmayanlar) -> dosya adı listesi. */
export function resolveGltfFiles(gltf) {
  const uris = [...(gltf.buffers ?? []), ...(gltf.images ?? [])].map((x) => x.uri).filter((u) => u && !u.startsWith('data:'));
  return [...new Set(uris)];
}

/** Teşhis için: indirilmiş fikstür dosyalarının (kök göreli) zorunlu listesi. global-setup eksik kontrolünde kullanır. */
export const required = ['images/male_full_height_hands.jpg', 'images/victory.jpg', 'lantern/Lantern.gltf', 'lantern/Lantern.bin', 'font/DMMono-Regular.ttf'];

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
  return Buffer.from(await res.arrayBuffer());
}

async function download(dir, file, sources, license) {
  const out = resolve(dir, file.name);
  let buf = null;
  if (existsSync(out) && !force) {
    console.log(`[fetch-lab-fixtures] var, atlandı: ${file.name}`);
  } else {
    buf = await get(file.url);
    writeFileSync(out, buf);
    console.log(`[fetch-lab-fixtures] ${file.name}: ${(buf.length / 1024).toFixed(1)} KB`);
  }
  sources.push({ file: file.name, source: file.url, license });
  return buf;
}

export async function main() {
  for (const [sub, spec] of Object.entries(fixtures)) {
    const dir = resolve(outDir, sub);
    mkdirSync(dir, { recursive: true });
    const sources = [];
    if (spec.gltf) {
      const gltfOut = resolve(dir, spec.gltf.name);
      let json;
      if (existsSync(gltfOut) && !force) json = JSON.parse(readFileSync(gltfOut, 'utf8'));
      const buf = await download(dir, spec.gltf, sources, spec.license);
      if (buf) json = JSON.parse(buf.toString('utf8'));
      for (const name of resolveGltfFiles(json)) await download(dir, { name, url: spec.gltf.base + name }, sources, spec.license);
    }
    for (const f of spec.files) await download(dir, f, sources, spec.license);
    writeFileSync(resolve(dir, 'SOURCES.json'), JSON.stringify({ note: spec.note, license: spec.license, files: sources }, null, 2) + '\n');
  }
  console.log(`[fetch-lab-fixtures] hazır: ${outDir}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
