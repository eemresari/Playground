// U-PAK: paket içerik denetiminin saf parçaları (F9 T42, K74). Gerçek paket yoksa ilgili kısım skip.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asarEntry, isAscii, missingPlistKeys, parsePlistStrings, readAsarHeader, requiredFiles } from '../../scripts/lib/paket-content.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const xml = `<?xml version="1.0"?><plist version="1.0"><dict>
<key>CFBundleName</key><string>Playground</string>
<key>NSCameraUsageDescription</key><string>Kamera metni</string>
<key>NSMicrophoneUsageDescription</key>
<string>  </string></dict></plist>`;

describe('paket içerik (saf)', () => {
  it('plist metin ayrıştırma + eksik anahtar (boş metin eksik sayılır)', () => {
    const map = parsePlistStrings(xml);
    expect(map.NSCameraUsageDescription).toBe('Kamera metni');
    expect(missingPlistKeys(map)).toEqual(['NSMicrophoneUsageDescription']);
    expect(missingPlistKeys({})).toHaveLength(2);
  });
  it('ikili plist null döner', () => {
    expect(parsePlistStrings(Buffer.from('bplist00....'))).toBeNull();
  });
  it('asar başlığı ayrıştırma ve yol arama', () => {
    const json = Buffer.from(JSON.stringify({ files: { dist: { files: { 'index.html': { size: 1 } } } } }));
    const buf = Buffer.alloc(16 + json.length);
    buf.writeUInt32LE(4, 0);
    buf.writeUInt32LE(json.length + 8, 4);
    buf.writeUInt32LE(json.length + 4, 8);
    buf.writeUInt32LE(json.length, 12);
    json.copy(buf, 16);
    const h = readAsarHeader(buf);
    expect(asarEntry(h, 'dist/index.html')).toBeTruthy();
    expect(asarEntry(h, 'dist/yok.html')).toBeNull();
    expect(() => readAsarHeader(Buffer.alloc(20))).toThrow();
  });
  it('gerekli dosya listesi 5 yol, ad ASCII denetimi', () => {
    const l = requiredFiles({ distDir: 'dist', index: 'index.html', projectorPage: 'projector.html', wasmPath: 'w', wasmFile: 'a.wasm', modelPath: 'models/m.task', dracoDir: 'd', dracoFile: 'x.wasm' });
    expect(l).toEqual(['dist/index.html', 'dist/projector.html', 'dist/w/a.wasm', 'dist/models/m.task', 'dist/d/x.wasm']);
    expect(isAscii('Playground.app')).toBe(true);
    expect(isAscii('Oyun alanı.app')).toBe(false);
  });
  const rel = resolve(root, 'release');
  const apps = existsSync(rel) ? readdirSync(rel).flatMap((d) => (existsSync(join(rel, d, 'Playground.app')) ? [join(rel, d, 'Playground.app')] : [])) : [];
  it.skipIf(!apps.length)('gerçek paketin Info.plist XML ise izin metinleri dolu', () => {
    const map = parsePlistStrings(readFileSync(join(apps[0], 'Contents', 'Info.plist')));
    if (map) expect(missingPlistKeys(map)).toEqual([]);
  });
});
