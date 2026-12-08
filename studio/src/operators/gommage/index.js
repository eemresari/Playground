// gommage: Gommage (eski efektin köprüyle taşınmış hâli, ADR-0018 §7, F8 T7b). Davranış ve config birebir eski efekttir
// (effect.js = legacy/app/src/effects/gommage/index.js kopyası + iki küçük fark, bkz. effect.js başı; config.js ve diğer
// dosyalar kopya). Gövde quad'ına ışık (kontur, isteğe bağlı gövde ışığı) + üç parçacık sistemi (yaprak, toz, pul).
// Yüz kısması ve opaklık platformdadır (ADR-0021 §3); spawn yüz elipsinden uzak tutulur (ctx.faceContains).
//
// Şema notları (köprü legacyParams):
//  - Renk listeleri (particles.*.colors) dizi olduğundan şema için indeks anahtarlı nesneye açılır (colors.0.color, ...);
//    canlı nesnede dizi kalır, setPath indeksle yazar.
//  - Eski panelde olmayan değerler (kind, capacity, turbScale, snapMaxPx, ...) paneldeki gibi gizli kalır (skip), canlı
//    nesnede varsayılanında durur.
//  - Alt grup başlığı şemada yok (group yalnız temel|gelismis): eski gelişmiş grup adı etikete önek olur ("Yapraklar · rate").
//  - verifyNoise (K6, plan T9a test.operators.verify): örnek üstüne eklenir; köprü bilinmeyen alanı geçirmediği için
//    eski örnek `ctx.opacity` anahtarlı WeakMap ile bulunur.

import { fromLegacyEffect } from '../_legacy/bridge.js';
import effect from './effect.js';

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Diziler (colors) indeks anahtarlı düz nesneye çevrilir; yalnız şema üretimi içindir. */
function expandArrays(v) {
  if (Array.isArray(v)) return Object.fromEntries(v.map((x, i) => [String(i), expandArrays(x)]));
  if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, expandArrays(x)]));
  return v;
}

function leafPaths(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (isPlain(v)) leafPaths(v, path, out);
    else out.push(path);
  }
  return out;
}

/** Eski panelde (basic + advanced) yer alan anahtarlar ve gelişmiş grup etiketleri. */
function panelInfo() {
  const shown = new Set();
  const labels = {};
  const walk = (items) => {
    for (const c of items ?? []) {
      if (c.type === 'group') walk(c.items);
      else if (c.key) shown.add(c.key);
    }
  };
  walk(effect.basic);
  for (const g of effect.advanced ?? []) {
    for (const it of g.items ?? []) {
      const key = typeof it === 'string' ? it : it.key;
      shown.add(key);
      const own = typeof it === 'string' ? null : it.label?.trim();
      labels[key] = `${g.title} · ${own || key.split('.').pop()}`;
    }
  }
  return { shown, labels };
}

const expandedDefaults = () => expandArrays(effect.defaults());
const { shown, labels } = panelInfo();
/** Panelde görünmeyen düz anahtarlar. */
export const hiddenKeys = leafPaths(expandedDefaults()).filter((k) => !shown.has(k));

// Zaman çizelgesi anahtarlarının varsayılan aralığı (eski ranges['tl.*'] joker girişi; köprü joker bilmez).
const TL_RANGE = effect.ranges['tl.*'];
const ranges = {};
for (const k of Object.keys(effect.defaults().tl)) ranges[`tl.${k}`] = TL_RANGE;

const legacy = { ...effect, defaults: expandedDefaults };
const instances = new WeakMap(); // ctx.opacity -> eski örnek
const legacyWithHook = {
  ...legacy,
  async create(lctx) {
    const inst = await effect.create(lctx);
    if (lctx.layerOpacity && typeof lctx.layerOpacity === 'object') instances.set(lctx.layerOpacity, inst);
    return inst;
  },
};

const base = fromLegacyEffect(legacyWithHook, { skip: hiddenKeys, ranges, labels, category: 'Beden' });

export default {
  ...base,
  async create(ctx) {
    const inst = await base.create(ctx);
    const old = instances.get(ctx.opacity);
    if (old && typeof old.verifyNoise === 'function') inst.verifyNoise = (...args) => old.verifyNoise(...args);
    return inst;
  },
};
