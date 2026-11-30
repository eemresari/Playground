// params.js — parametre nesneleri için yardımcılar. Efekt parametreleri iç içe düz nesnelerdir;
// panel ve sahne kaydı onlara "a.b.c" yollarıyla erişir. Nesneler referansla paylaşıldığı için
// (shader uniform'ları, sequencer vb. aynı nesneye bağlı) değerler hep YERİNDE güncellenir.

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const parent = keys.reduce((o, k) => o[k], obj);
  parent[last] = value;
}

/**
 * src'deki değerleri target'a yerinde yazar. Sadece target'ta var olan ve aynı türdeki anahtarlar yazılır
 * (eski bir sahne dosyası yeni parametreleri bozmasın, yeni varsayılanlar korunsun).
 */
export function assignDeep(target, src) {
  if (!src || typeof src !== 'object') return target;
  for (const k of Object.keys(target)) {
    if (!(k in src)) continue;
    const t = target[k], s = src[k];
    if (Array.isArray(t)) {
      if (!Array.isArray(s)) continue;
      for (let i = 0; i < Math.min(t.length, s.length); i++) {
        if (t[i] && typeof t[i] === 'object') assignDeep(t[i], s[i]);
        else if (typeof s[i] === typeof t[i]) t[i] = s[i];
      }
    } else if (t && typeof t === 'object') {
      assignDeep(t, s);
    } else if (typeof s === typeof t) {
      target[k] = s;
    }
  }
  return target;
}

export const clone = (o) => structuredClone(o);
