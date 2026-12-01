// _legacy/bridge.js: eski efekt köprüsü iskeleti (ADR-0018 §7). F8'de doldurulur. "_" önekli klasör: kütüphaneye girmez.
// Efekt dosyaları legacy/app/src/effects/<id>/'den operators/<id>/'ye KOPYALANIR (içe aktarma yok, ADR-0016 §2).

/**
 * Eski efekt tanımını (`defaults/basic/advanced/ranges/create`) yeni operatör manifestine çevirir.
 * Plan (F8):
 *  - kind: 'object', needs: ['body'].
 *  - params: defaults() iç içe nesnesi düz anahtarlara açılır ('cont.erosion'); aralık/adım basic/advanced kontrollerinden
 *    ve ranges'ten, bulunamayanın aralığı portConfig'ten (eksik aralık = taşıma hatası). Renk dizgesi -> color, seçenekli -> enum.
 *  - create(ctx): ctx.body + ctx.face + ctx.opacity'den eski EffectContext kurulur (layerOpacity = ctx.opacity, faceU = ctx.face);
 *    setParams düz değerleri eski canlı params nesnesine yazar ve applyParams()'ı çağırır; light/objects/update/trigger/reset/
 *    stats/dispose aynen geçer.
 * @param {object} effectManifest  eski EffectManifest
 * @param {object} portConfig      açık aralıklar, ad/açıklama ezmeleri
 * @returns {import('../types.js').OperatorManifest}
 */
export function fromLegacyEffect(effectManifest, portConfig) {
  // TODO(F8): ADR-0018 §7
  void effectManifest;
  void portConfig;
  throw new Error('fromLegacyEffect: F8\'de uygulanacak (ADR-0018 §7)');
}
