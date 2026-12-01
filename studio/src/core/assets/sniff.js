// sniff.js: içerik imzasından varlık türü (ADR-0020 §1). Saf: three/DOM/platform/node:* yok.
//
// İmza tablosu VERİDİR (`config.assets.signatures`); bu eşleştirici yalnız tabloyu okur. Electron ana süreci aynı
// tabloyu okuyan ikinci bir kopya kullanır (`electron/lib/assets.js`, ADR-0016 §2); birim testi ikisini karşılaştırır.
// Uzantıya bakılmaz: karar yalnız ilk baytlardan verilir (`config.assets.sniffBytes`).
//
// Eşleştirici öğeleri (hepsi aynı imzada VE ile bağlanır):
//   { offset, hex }    offset'ten başlayan baytlar bu onaltılık diziye eşit
//   { offset, u32le }  offset'teki 4 bayt küçük-endian işaretsiz tamsayı olarak bu değere eşit
// `excludeBrands: { offset, list }`: offset'teki 4 ASCII bayt listedeyse imza eşleşmez (ISO BMFF görsel markaları:
// AVIF/HEIC `ftyp` taşır ama video değildir).

/** ArrayBuffer / TypedArray / DataView → Uint8Array (kopyasız görünüm). Diğerleri → null. */
export function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return null;
}

const hexCache = new Map();

/** '89504e47' → [0x89, 0x50, 0x4e, 0x47] (önbellekli). Geçersiz onaltılık → null. */
function hexBytes(hex) {
  let out = hexCache.get(hex);
  if (out !== undefined) return out;
  out = null;
  if (typeof hex === 'string' && hex.length > 0 && hex.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(hex)) {
    out = [];
    for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  }
  hexCache.set(hex, out);
  return out;
}

function matchOne(bytes, m) {
  const offset = m?.offset;
  if (!Number.isInteger(offset) || offset < 0) return false;
  if (typeof m.hex === 'string') {
    const want = hexBytes(m.hex);
    if (!want || bytes.length < offset + want.length) return false;
    for (let i = 0; i < want.length; i++) if (bytes[offset + i] !== want[i]) return false;
    return true;
  }
  if (typeof m.u32le === 'number') {
    if (bytes.length < offset + 4) return false;
    const value = (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
    return value === m.u32le;
  }
  return false; // bilinmeyen eşleştirici: güvenli tarafta kal
}

/** offset'teki 4 baytı ASCII metin olarak okur (yetmezse null). */
function brandAt(bytes, offset) {
  if (!Number.isInteger(offset) || offset < 0 || bytes.length < offset + 4) return null;
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

/**
 * İlk baytlardan türü bulur. Tablo sırasıyla ilk eşleşen imza kazanır.
 * @param {Uint8Array | ArrayBuffer | ArrayBufferView} input  dosyanın ilk baytları (en az `sniffBytes` önerilir)
 * @param {ReadonlyArray<{ kind: string, mime: string, ext: string, match: object[], excludeBrands?: { offset: number, list: string[] } }>} signatures
 *   `config.assets.signatures`
 * @returns {{ kind: string, mime: string, ext: string } | null}
 */
export function sniff(input, signatures) {
  const bytes = toBytes(input);
  if (!bytes || bytes.length === 0 || !Array.isArray(signatures)) return null;
  for (const sig of signatures) {
    if (!sig || !Array.isArray(sig.match) || sig.match.length === 0) continue;
    if (!sig.match.every((m) => matchOne(bytes, m))) continue;
    const ex = sig.excludeBrands;
    if (ex) {
      const brand = brandAt(bytes, ex.offset);
      // Marka okunamıyorsa (kısa girdi) imza kabul edilmez: AVIF/HEIC ayrımı yapılamaz
      if (brand === null || ex.list.includes(brand)) continue;
    }
    return { kind: sig.kind, mime: sig.mime, ext: sig.ext };
  }
  return null;
}

/**
 * Ayrı dosyalı glTF (JSON) sezgisi: ilk boşluk olmayan bayt `{`. Yalnız `accept === 'model'` iken ret mesajını
 * seçmek için ("GLB olarak dışa aktarın"); kabul kararı değildir.
 * @param {Uint8Array | ArrayBuffer | ArrayBufferView} input
 */
export function looksLikeJson(input) {
  const bytes = toBytes(input);
  if (!bytes) return false;
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3; // UTF-8 BOM
  for (; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d) continue;
    return b === 0x7b; // '{'
  }
  return false;
}
