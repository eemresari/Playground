// library-flow.js: proje kütüphanesi (ADR-0039) akışının saf karar fonksiyonları. DOM/platform/three yok; main.js çağırır.

/**
 * Tembel yaratma (boş proje): ilk değişiklikte dosya yaratılsın mı? Yalnız `lazy` bayrağı kuruluyken, mevcut dosya bağı
 * yokken ve proje kirliyken. (`lost` sonrası bayrak kurulmaz: silinen dosya sessizce yeniden yaratılmaz, ADR-0036.)
 * @param {{ lazy: boolean, linked: boolean, dirty: boolean }} o
 */
export function needsLazyCreate({ lazy, linked, dirty }) {
  return lazy === true && linked !== true && dirty === true;
}

/**
 * Açılış geçişi (v0.27 dosyasız iş): kurtarma yuvası geri yüklendi, bağlı dosya yok ve içerik var → kütüphanede dosya
 * yaratılır. Boş yuva (order boş) için dosya yaratılmaz (tembel). `lost`: bağ vardı ama dosya silinmiş → yeniden
 * yaratılmaz (ADR-0036).
 * @param {{ restored: boolean, linked: boolean, lost?: boolean, orderLength: number }} o
 */
export function shouldAdopt({ restored, linked, lost = false, orderLength }) {
  return restored === true && linked !== true && lost !== true && orderLength > 0;
}

/**
 * Yeni proje adı tabanı: tür başlığı; 'bos' (ya da bilinmeyen) tür için `blankName` ('Boş / karma' dosya adına uygun değil).
 * @param {string} tur
 * @param {ReadonlyArray<{ id: string, title: string }>} types
 * @param {string} blankName
 */
export function newProjectName(tur, types, blankName) {
  if (tur === 'bos') return blankName;
  const t = types.find((x) => x.id === tur);
  return t?.title || blankName;
}

/**
 * Ad değişimi izleyicisi için: yeniden adlandırma gerekir mi? `synced` son bilinen (dosyayla uyumlu) ad.
 * Boş ad atlanır; aynı ad atlanır.
 * @param {{ name: unknown, synced: unknown }} o
 */
export function needsRename({ name, synced }) {
  return typeof name === 'string' && name.trim() !== '' && name !== synced;
}
