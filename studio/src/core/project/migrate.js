// migrate.js: proje dosyası sürüm taşıması (ADR-0017 §4). Saf: three/DOM/platform yok.
//
// `migrations[v]` sürüm v dosyasını v+1'e yükseltir: (file, { warn }) → file. İşlevler saf olmalı; girdinin
// kopyasını alır. Sürüm alanını `migrate` yazar. Testte tablo ve güncel sürüm enjekte edilir.
//
// 1 → 2 (ADR-0020 §8): varlık tablosu `assets` eklenir (v1'de varlık yok, tablo boş).
// 2 → 3 (ADR-0046 §1): yüzey listesi `surfaces` eklenir (boş liste = bugünkü çıktı; düğümler değişmez).

export const migrations = Object.freeze({
  1: (file) => ({ ...file, version: 2, assets: [] }),
  2: (file) => ({ ...file, version: 3, surfaces: [] }),
});

/**
 * @param {object} file  JSON.parse çıktısı (format denetlenmiş)
 * @param {{ current: number, table?: Record<number, Function> }} opts
 * @returns {{ ok: true, file: object, from: number, warnings: object[] }
 *         | { ok: false, error: { code, message, path } }}
 */
export function migrate(file, { current, table = migrations }) {
  const from = file.version;
  const fail = (code, message) => ({ ok: false, error: { code, message, path: 'version' } });
  if (!Number.isInteger(from) || from < 1) return fail('invalid-version', `geçersiz proje sürümü: ${JSON.stringify(from)}`);
  if (from > current) {
    return fail('newer-version', `Bu proje daha yeni bir sürümle kaydedilmiş (sürüm ${from}); bu uygulama en çok sürüm ${current} açabilir.`);
  }
  const warnings = [];
  let out = file;
  for (let ver = from; ver < current; ver++) {
    const stepFn = Object.hasOwn(table, ver) ? table[ver] : undefined;
    if (typeof stepFn !== 'function') return fail('no-migration', `sürüm ${ver} → ${ver + 1} taşıması yok`);
    try {
      const warn = (message, path = '') => warnings.push({ code: 'migration', message, path });
      out = stepFn(structuredClone(out), { warn });
    } catch (err) {
      return fail('migration-failed', `sürüm ${ver} → ${ver + 1} taşıması başarısız: ${err?.message ?? err}`);
    }
    if (out === null || typeof out !== 'object' || Array.isArray(out)) {
      return fail('migration-failed', `sürüm ${ver} → ${ver + 1} taşıması nesne döndürmedi`);
    }
    out.version = ver + 1;
  }
  return { ok: true, file: out, from, warnings };
}
