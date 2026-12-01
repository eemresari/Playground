// vision-panel-model.js: Vision paneli ve katman Inspector'ının saf metin/veri eşlemesi (F8b1 T22). DOM/three yok, Vitest ile sınanır.
// Sayılar ve model adları config'ten gelir; burada yalnız biçimleme. Vision durumu `vision.stats()` çıktısıdır (salt okunur).

export const SCOPE_LABELS = Object.freeze({ hepsi: 'Hepsi', secili: 'Seçili', cikti: 'Çıktı üstünde' });
/** Ayarlar diyaloğu düzen kartları: etiket + tek satır açıklama (tasarım VisionAyar). */
export const LAYOUT_CARDS = Object.freeze({
  katman: { letter: 'A', label: 'Katman listesi', hint: 'Sol panelde Vision sekmesi, ayarlar Inspector\'da.' },
  hat: { letter: 'B', label: 'İşlem hattı', hint: 'Adım kartları ve kare bütçesi, teşhis için.' },
  mozaik: { letter: 'C', label: 'Katman mozaiği', hint: 'Altı katman yan yana, karşılaştırma için.' },
  karisik: { letter: 'D', label: 'Karışık', hint: 'Katman listesi ve kare bütçesi birlikte.' },
});

const ms = (s) => (s && s.n > 0 && Number.isFinite(s.p50) ? `${s.p50.toFixed(1)} ms` : null);
const pct = (v) => `%${Math.round(v * 100)}`;
export const opacityText = pct;

/**
 * Katman satırının alt metni. Veri yoksa (vision çalışmıyor / henüz ölçüm yok) `empty: true` ve "veri yok".
 * @param {string} id katman kimliği
 * @param {object|null} stats `vision.stats()` ({ segMs, poseMs, handMs: {n,p50,p95}, ... })
 * @param {object} config tam config (`inputs.vision`, `distanceField`)
 * @returns {{ text: string, empty: boolean }}
 */
export function layerSubtext(id, stats, config) {
  const v = config.inputs.vision;
  const none = { text: 'veri yok', empty: true };
  const join = (...p) => ({ text: p.filter(Boolean).join(' · '), empty: false });
  switch (id) {
    case 'kamera': {
      const t = ms(stats?.copyMs);
      return t ? join('kare kopya', t) : none;
    }
    case 'kirpma':
      return v.segmentation.crop.enabled ? join('açık', `en az ${v.segmentation.crop.minSize}`) : join('kapalı');
    case 'maske': {
      const t = ms(stats?.segMs);
      return t ? join(v.segmentation.model, t) : none;
    }
    case 'kenar':
      return join(`${config.distanceField.width} px`);
    case 'iskelet': {
      const t = ms(stats?.poseMs);
      return t ? join('poseLite', t) : none;
    }
    case 'el': {
      const t = ms(stats?.handMs);
      return t ? join(`${v.hand.numHands} el`, t) : none;
    }
    case 'yuzKoruma':
      return join('kapatılamaz');
    default:
      return none;
  }
}

/**
 * Katman Inspector'ındaki salt-okunur satırlar (config donuk; "yeniden başlatma gerektirir", yazılabilir hâli F8c).
 * @returns {{ label: string, value: string }[]}
 */
export function readonlyRows(id, config) {
  const v = config.inputs.vision;
  const m = config.mask;
  switch (id) {
    case 'maske':
      return [
        { label: 'Model', value: v.segmentation.model },
        { label: 'İşlemci', value: v.delegate },
        { label: 'Eşik', value: `${m.lo} – ${m.hi}` },
        { label: 'Kayıpta tutma', value: `${m.holdMs} ms` },
      ];
    case 'kirpma': {
      const c = v.segmentation.crop;
      return [
        { label: 'Kırpma', value: c.enabled ? 'açık' : 'kapalı' },
        { label: 'Pay', value: String(c.margin) },
        { label: 'En küçük kırpma', value: String(c.minSize) },
      ];
    }
    case 'kenar':
      return [{ label: 'Çözünürlük', value: `${config.distanceField.width} px` }];
    case 'iskelet':
      return [
        { label: 'Model', value: 'poseLite' },
        { label: 'Her N karede', value: String(v.poseEvery) },
      ];
    case 'el':
      return [
        { label: 'En çok el', value: String(v.hand.numHands) },
        { label: 'Her N karede', value: String(v.handEvery) },
      ];
    case 'kamera':
      return [{ label: 'İstek', value: `${config.inputs.camera.width}×${config.inputs.camera.height}` }];
    default:
      return [];
  }
}

/** Katman Inspector'ında yazılabilir denetimler: opaklık (kilitli değilse), Maske'de yumuşatma + ters çevir. */
export function writableControls(id, locked) {
  if (locked) return [];
  return id === 'maske' ? ['opacity', 'emaAlpha', 'invert'] : ['opacity'];
}
