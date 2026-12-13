// giris-model.js: giriş ekranının saf durumu (F12d; tasarım GirisOdak.dc.html, ADR-0011/0034). DOM yok, test edilebilir.
// Durum: seçili tür + işaretli öğeler. Tür değişince öğeler türün `defaults` listesine döner (kutular kilit değil).
// `derive(itemIds)` ve `isMixed(tur, itemIds)` dışarıdan gelir (çekirdek sözleşmesi: derivedInputs / karma tespiti).

const DERIVED_PARTS = [
  ['camera', 'Kamera açılır'],
  ['segmentation', 'Segmentasyon açılır'],
  ['hand', 'El izleme açılır'],
  ['audio', 'Ses girişi açılır'],
];

/** Türetilmiş girdi durumu → "Kamera açılır · Segmentasyon açılır"; hiçbiri yoksa "Kamera kapalı" (saf). */
export function derivedLabel(derived) {
  const parts = DERIVED_PARTS.filter(([k]) => derived?.[k]).map(([, t]) => t);
  return parts.length ? parts.join(' · ') : 'Kamera kapalı';
}

/** Son proje zamanı → "bugün", "dün", "3 gün", "2 hafta", "5 ay" (saf; `at` ms ya da Date/ISO). */
export function relativeWhen(at, now = Date.now()) {
  const t = at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(t)) return '';
  const day = Math.floor((now - t) / 86_400_000);
  if (day <= 0) return 'bugün';
  if (day === 1) return 'dün';
  if (day < 7) return `${day} gün`;
  if (day < 30) return `${Math.floor(day / 7)} hafta`;
  return `${Math.floor(day / 30)} ay`;
}

/** Son proje tarihi → tam tarih ("8 Aralık 2026 14:05"; `title` ipucu için, saf). Geçersizse ''. */
export function absoluteWhen(at, locale = 'tr-TR') {
  const t = at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleString(locale, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Son proje türü → etiket metni: bilinen türün adı, yoksa/boşsa 'Proje' (saf). */
export function turLabel(types, tur) {
  return (types ?? []).find((t) => t.id === tur)?.title ?? 'Proje';
}

/** "Projeler" bölümü boş durum metni; `kind` platform türü ('browser' → tarayıcı metni, aksi halde masaüstü; saf). */
export function emptyRecentText(kind) {
  return kind === 'browser'
    ? 'Tarayıcı sürümünde son projeler tutulmaz. Dosyadan aç… ile bir proje seç.'
    : 'Henüz proje yok. Sağdan yeni bir proje başlat.';
}

/**
 * Proje listesi sırası (saf): açık proje (`current`) ilk, kalanı `at` azalan (kararlı). Adı olmayan/geçersiz girdiler elenir.
 * Yolsuz girdi yalnız `current` ise kalır (açık ama henüz dosyası olmayan proje).
 */
export function orderRecent(list) {
  const ok = (Array.isArray(list) ? list : []).filter((r) => r && typeof r.name === 'string' && r.name !== '' && (r.path || r.current));
  const at = (r) => (Number.isFinite(Number(r.at)) ? Number(r.at) : 0);
  const cur = ok.find((r) => r.current);
  const rest = ok.filter((r) => r !== cur).sort((a, b) => at(b) - at(a));
  return cur ? [cur, ...rest] : rest;
}

/**
 * @param {object} o
 * @param {{id:string,title:string,desc:string,key:string,signal:string|null,defaults:string[]}[]} o.types
 * @param {{id:string,label:string,signal:string|null}[]} o.items
 * @param {(ids:string[]) => object} o.derive
 * @param {(tur:string, ids:string[]) => boolean} o.isMixed
 */
export function createGirisModel({ types, items, derive, isMixed }) {
  let turId = types[0].id;
  let on = new Set(types[0].defaults);
  const known = new Set(items.map((i) => i.id));
  const typeOf = (id) => types.find((t) => t.id === id) ?? null;

  /** İşaretli öğeler: öğe listesi sırasında, listede olmayan varsayılanlar sonda (başlatırken kaybolmasın). */
  const ids = (set = on) => [...items.map((i) => i.id).filter((id) => set.has(id)), ...[...set].filter((id) => !known.has(id))];

  return {
    get tur() {
      return typeOf(turId);
    },
    itemIds: () => ids(),
    isOn: (id) => on.has(id),
    select(id) {
      const t = typeOf(id);
      if (!t) return false;
      turId = id;
      on = new Set(t.defaults);
      return true;
    },
    toggle(id) {
      if (!known.has(id)) return;
      if (on.has(id)) on.delete(id);
      else on.add(id);
    },
    mixed: () => !!isMixed(turId, ids()),
    derivedLabel: () => derivedLabel(derive(ids())),
    /** Ses işaretli öğe seçiliyse önizlemede çubuklar görünür. */
    hasAudio: () => items.some((i) => i.signal === 'audio' && on.has(i.id)),
    startLabel: () => `${typeOf(turId).title} başlat`,
    /** onStart yükü; `id` verilirse o türün varsayılanlarıyla (Esc → 'bos'), seçimi değiştirmez. */
    payload(id = turId) {
      if (id === turId) return { tur: turId, items: ids() };
      return { tur: id, items: ids(new Set(typeOf(id)?.defaults ?? [])) };
    },
    /**
     * Klavye olayı → eylem (saf). `nativeEnter`: odak Enter'ı kendisi işleyen bir düğmede (kutu, aç, son proje), tür başlatma yapma.
     * @returns {{type:'tur',id:string}|{type:'baslat'}|{type:'ac'}|{type:'kapat'}|null}
     */
    keyAction(e, { nativeEnter = false } = {}) {
      if (e.key === 'Escape') return { type: 'kapat' };
      if (e.altKey) return null;
      const mod = e.metaKey || e.ctrlKey;
      if (mod) {
        if (e.key === 'o' || e.key === 'O') return { type: 'ac' };
        return null;
      }
      if (e.shiftKey) return null;
      if (e.key === 'Enter') return nativeEnter ? null : { type: 'baslat' };
      const t = types.find((x) => x.key === e.key);
      return t ? { type: 'tur', id: t.id } : null;
    },
  };
}
