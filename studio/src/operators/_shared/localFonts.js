// Yerel fontlar: lisansı dağıtıma izin vermeyen (kişisel kullanım) fontlar repoya girmez. `npm run fonts:local`
// (scripts/make-local-fonts.mjs) atlasları public/fonts/msdf/local-*.{json,png} altına, listeyi ./local-fonts.json'a yazar;
// ikisi de git dışıdır. Dosya yoksa Vite glob boş döner: liste boş kalır, uygulama yerleşik fontlarla çalışır.
// _shared: registry "_" klasörlerini atlar; text ve parçacık operatörleri paylaşır (structure.test izin verir).

const found = import.meta.glob('./local-fonts.json', { eager: true, import: 'default' });
const manifest = /** @type {{ fonts?: Record<string, any>, shapes?: Record<string, any> } | undefined} */ (Object.values(found)[0]);

/** Kimlik biçimi assets.font ile aynı (src/config.js fontIdPattern); bozuk girdi listeye girmez. */
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const ok = (e) => e && typeof e.label === 'string' && typeof e.atlas === 'string' && ID_RE.test(e.atlas);
const clean = (obj) => Object.fromEntries(Object.entries(obj ?? {}).filter(([k, e]) => /^[a-z0-9]+$/.test(k) && ok(e)));

/** Metin operatörüne eklenecek yerel fontlar: { anahtar: { label, weight, atlas } } */
export const localFonts = clean(manifest?.fonts);

/** Parçacık şekli olarak kullanılabilecek glif setleri: { anahtar: { label, atlas } } */
export const localShapes = clean(manifest?.shapes);
