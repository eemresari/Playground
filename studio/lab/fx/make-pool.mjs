// lab/fx/make-pool.mjs: src/core/render/fx.js → lab/fx/fx-pool.js (paylaşımlı ara hedef çiftiyle). Kullanım: node lab/fx/make-pool.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let s = readFileSync(join(here, '../../src/core/render/fx.js'), 'utf8');
const rep = (a, b) => {
  if (!s.includes(a)) throw new Error(`fx.js değişmiş, eşleşme yok: ${a.slice(0, 50)}`);
  s = s.replace(a, b);
};
rep('export function createFx({ config, program, now = () => performance.now() / 1000 }) {', 'export function createFx({ config, program, pingpong: sharedPingpong = null, now = () => performance.now() / 1000 }) {');
rep('let pingpong = null; // [rt0, rt1]', 'let pingpong = sharedPingpong; // [rt0, rt1] (dışarıdan verildiyse paylaşımlı: bu örnek yaratmaz/bırakmaz)');
rep('    if (!pingpong) return;\n    for (const rt of pingpong)', '    if (!pingpong || sharedPingpong) return;\n    for (const rt of pingpong)');
s = `// lab/fx/fx-pool.js: src/core/render/fx.js KOPYASI + E3 için gereken tek değişiklik (F19b1 E1): createFx({ pingpong }) isteğe bağlı paylaşımlı\n// ara hedef çifti. ÜRETİLİR: node lab/fx/make-pool.mjs (elle düzenleme).\n${s}`;
writeFileSync(join(here, 'fx-pool.js'), s);
console.log('fx-pool.js yazıldı');
