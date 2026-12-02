// paket-content.mjs — duman-paket.mjs'in saf parçaları (F9 T42, K74): Info.plist metin ayrıştırma, asar başlığı, gerekli dosya listesi.
// Yalnız Node; kabuk komutu yok (ADR-0009). Birim testi: test/unit/paket-content.test.js.

/** XML plist'ten üst düzey <key>/<string> çiftlerini okur. İkili plist (bplist) → null. */
export function parsePlistStrings(buf) {
  const text = Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf);
  if (text.startsWith('bplist')) return null;
  const out = {};
  const re = /<key>([^<]*)<\/key>\s*<string>([^<]*)<\/string>/g;
  for (let m; (m = re.exec(text)); ) out[m[1]] = m[2].trim();
  return out;
}

/** Zorunlu izin açıklamaları (K74). Boş/yok olanların anahtar listesi. */
export function missingPlistKeys(map, keys = ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription']) {
  return keys.filter((k) => !map?.[k]);
}

/** asar dosyasının başlık JSON'unu ayrıştırır (Chromium Pickle: u32 4, u32 boyut, u32 payload, u32 jsonUzunluğu, json). */
export function readAsarHeader(buf) {
  if (buf.length < 16 || buf.readUInt32LE(0) !== 4) throw new Error('asar başlığı tanınmadı');
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(16, 16 + len).toString('utf8'));
}

/** asar başlığında yol var mı ('dist/index.html'). unpacked dosyalar da var sayılır (bayrakla ayırt edilir). */
export function asarEntry(header, path) {
  let node = header;
  for (const part of path.split('/')) {
    node = node?.files?.[part];
    if (!node) return null;
  }
  return node;
}

/** Zorunlu paket içeriği: platform config'inden (shell.protocol/projector, src config) türeyen yollar. */
export function requiredFiles({ distDir, index, projectorPage, wasmPath, wasmFile, modelPath, dracoDir, dracoFile }) {
  return [
    `${distDir}/${index}`,
    `${distDir}/${projectorPage}`,
    `${distDir}/${wasmPath}/${wasmFile}`,
    `${distDir}/${modelPath}`,
    `${distDir}/${dracoDir}/${dracoFile}`,
  ];
}

export const isAscii = (s) => /^[\x20-\x7e]+$/.test(s);
