// registry.js — efekt kütüphanesi. effects/<id>/index.js dosyaları derlemede otomatik toplanır;
// yeni efekt eklemek için klasör açmak yeterli (bkz. effects/README.md). "_" ile başlayan klasörler (şablon) atlanır.

const modules = import.meta.glob('./*/index.js', { eager: true });

/** @type {Map<string, import('./types.js').EffectManifest>} */
export const effects = new Map();

const list = [];
for (const [path, mod] of Object.entries(modules)) {
  const folder = path.split('/')[1];
  if (folder.startsWith('_')) continue;
  const m = mod.default;
  if (!m || typeof m.create !== 'function') {
    console.warn(`[efekt] ${path}: default export bir efekt tanımı değil (create yok), atlandı`);
    continue;
  }
  list.push({ order: 100, tags: [], basic: [], advanced: [], ranges: {}, ...m, id: m.id ?? folder });
}
list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'tr'));
for (const m of list) effects.set(m.id, m);
