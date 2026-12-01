// scan.js: kaynak metin taraması için yardımcılar (U-BOUND). Gerçek bir ayrıştırıcı değil: dizeleri, şablonları ve
// (sezgisel) düzenli ifade değişmezlerini tanıyıp yorumları temizleyen küçük bir durum makinesi. Böylece
// `import.meta.glob('./*/index.js')` gibi dizeler yorum sanılmaz, yorumdaki "from 'x'" içe aktarma sayılmaz.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const studioRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const repoRoot = resolve(studioRoot, '..');

const REGEX_PREV = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);

/**
 * @param {string} src
 * @returns {{ code: string, bare: string }} code: yorumsuz (dizeler duruyor); bare: yorumsuz ve dizesiz
 *   (dize/şablon/regex içi boşlukla doldurulur, uzunluk korunur).
 */
export function strip(src) {
  let code = '';
  let bare = '';
  let i = 0;
  let prevSig = ''; // son anlamlı (boşluk/yorum olmayan) karakter
  const n = src.length;
  const emit = (c, b = c) => {
    code += c;
    bare += b;
  };
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && d === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') emit('\n');
        i++;
      }
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      emit(q, q);
      i++;
      while (i < n && src[i] !== q) {
        if (src[i] === '\\') {
          emit(src.slice(i, i + 2), '  ');
          i += 2;
          continue;
        }
        emit(src[i], src[i] === '\n' ? '\n' : ' ');
        i++;
      }
      emit(q, q);
      i++;
      prevSig = q;
      continue;
    }
    if (c === '/' && (prevSig === '' || REGEX_PREV.has(prevSig))) {
      // düzenli ifade değişmezi
      let j = i + 1;
      let inClass = false;
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') j += 2;
        else if (src[j] === '[') (inClass = true), j++;
        else if (src[j] === ']') (inClass = false), j++;
        else if (src[j] === '/' && !inClass) break;
        else j++;
      }
      if (src[j] === '/') {
        emit(src.slice(i, j + 1), ' '.repeat(j + 1 - i));
        i = j + 1;
        prevSig = '/';
        continue;
      }
    }
    emit(c);
    if (!/\s/.test(c)) prevSig = c;
    i++;
  }
  return { code, bare };
}

/**
 * İçe aktarma belirteçleri: { spec } listesi; değişken belirteç → spec null (denetlenemez, ihlal sayılır).
 * Anahtar sözcükler yorum ve dize DIŞINDA aranır (bare); belirteç metni code'dan alınır (ikisi aynı uzunlukta).
 */
export function importSpecifiers(src) {
  const { code, bare } = strip(src);
  const out = [];
  const re = /(?:\bfrom|\bimport|\bimport\s*\(|\brequire\s*\(|\bimport\.meta\.glob\s*\()\s*(['"`])( *)\1/g;
  for (const m of bare.matchAll(re)) {
    const end = m.index + m[0].length - 1; // kapanış tırnağının indeksi
    out.push({ spec: code.slice(end - m[2].length, end), index: m.index });
  }
  for (const m of bare.matchAll(/(?<![.\w$])(?:import|require)\s*\(\s*(?!['"`\s])/g)) out.push({ spec: null, index: m.index });
  return out;
}

/** Klasörü özyinelemeli gezer (node_modules, dist, test-results hariç). */
export function walk(dir, exts = /\.(js|mjs|cjs)$/) {
  const skip = new Set(['node_modules', 'dist', 'test-results', 'build', 'release']);
  return readdirSync(dir).flatMap((name) => {
    if (skip.has(name)) return [];
    const f = join(dir, name);
    return statSync(f).isDirectory() ? walk(f, exts) : exts.test(f) ? [f] : [];
  });
}

export const read = (f) => readFileSync(f, 'utf8');
export const relStudio = (f) => relative(studioRoot, f).split(sep).join('/');

/** Göreli belirteci, dosyanın konumuna göre studio/ köküne göreli posix yola çevirir; çıplak belirteç → null. */
export function resolveSpec(file, spec) {
  if (!spec || !(spec.startsWith('./') || spec.startsWith('../'))) return null;
  return relative(studioRoot, resolve(dirname(file), spec.replace(/[?#].*$/, ''))).split(sep).join('/');
}

/**
 * Bir dosya kümesindeki kural ihlalleri. check({ spec, resolved, bare }) → ihlal iletisi | null.
 * @returns {string[]} "dosya: ileti" listesi
 */
export function violations(files, check) {
  const out = [];
  for (const f of files) {
    for (const { spec } of importSpecifiers(read(f))) {
      const msg = check({ file: relStudio(f), spec, resolved: resolveSpec(f, spec) });
      if (msg) out.push(`${relStudio(f)}: ${msg} (${spec})`);
    }
  }
  return out;
}
