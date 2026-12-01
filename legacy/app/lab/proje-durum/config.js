// lab/proje-durum/config.js: D8 denemesine özel sayılar (ADR-0006 madde 5).
// Bu bir deneme modelidir, F5 graph modeli değildir; tür ve parametre listesi örnektir.
// Eşik kararı testte verilir; modül kendini onaylamaz.

// Parametre belirtimi: { min, max, default }.
const unit = { min: 0, max: 1, default: 1 };
const zeroUnit = { min: 0, max: 1, default: 0 };

export const projeDurum = {
  schemaVersion: 1,

  // Düğüm türleri. kind: nesne | operatör | sinyal (VISION: graph düğümleri). Tür adları kinds arasında tekil.
  types: {
    // nesneler
    shape: { kind: 'object', params: { x: { min: -1, max: 1, default: 0 }, y: { min: -1, max: 1, default: 0 }, scale: { min: 0.01, max: 10, default: 1 }, rotation: { min: -360, max: 360, default: 0 }, opacity: unit } },
    text: { kind: 'object', params: { x: { min: -1, max: 1, default: 0 }, y: { min: -1, max: 1, default: 0 }, size: { min: 0.01, max: 2, default: 0.2 }, opacity: unit } },
    image: { kind: 'object', params: { scale: { min: 0.01, max: 10, default: 1 }, opacity: unit } },
    // operatörler
    blur: { kind: 'operator', params: { radius: { min: 0, max: 64, default: 4 } } },
    mirror: { kind: 'operator', params: { amount: zeroUnit } },
    feedback: { kind: 'operator', params: { decay: { min: 0, max: 1, default: 0.9 } } },
    // sinyaller
    lfo: { kind: 'signal', params: { rate: { min: 0.01, max: 20, default: 1 }, depth: unit } },
    audioBand: { kind: 'signal', params: { gain: { min: 0, max: 4, default: 1 }, smooth: zeroUnit } },
    hand: { kind: 'signal', params: { smooth: zeroUnit } },
  },
  kinds: ['object', 'operator', 'signal'],

  // Düğüm kimliği: boş olmayan metin, harf/rakam/_/-, en çok idMaxLength.
  // Tamsayı gibi görünen kimlikler (ör. "12") nesne anahtarı sırasını bozar; deneme kimlikleri harfle başlar.
  idPattern: '^[A-Za-z][A-Za-z0-9_-]*$',
  idMaxLength: 64,
  nameMaxLength: 120,

  // Bağlantı (parametre → sinyal): aralık, yumuşatma, eğri, ters çevirme (CLAUDE.md "bağla").
  connection: {
    curves: ['linear', 'ease-in', 'ease-out', 'ease-in-out'],
    smooth: { min: 0, max: 1, default: 0 },
    range: { min: -1000, max: 1000, default: [0, 1] },
  },

  // Geri al/yinele yığını
  history: { limit: 2000 },

  // K17: durum + undo
  undoTest: { seed: 20261201, nodeCount: 200, opCount: 1000, signalShare: 0.15 },
  // İşlem dağılımı (toplam 1): rastgele işlem üretici ağırlıkları
  opMix: { setParam: 0.6, addNode: 0.1, removeNode: 0.08, connect: 0.1, disconnect: 0.05, rename: 0.04, setConnection: 0.03 },

  // Ölçüm: 1000 düğümlü graph
  perf: {
    seed: 7,
    nodeCount: 1000,
    connectionCount: 500,
    signalShare: 0.15,
    warmup: 50, // ölçüme alınmayan ısınma işlemi (ilk işlem derin dondurmayı da içerir; ayrıca raporlanır)
    iterations: 2000, // ölçülen işlem sayısı (her tür için)
    validateRuns: 30, // şema doğrulama tekrarı
  },

  // Eşikler (testte karar): ana iş parçacığı kare bütçesi 16,7 ms; işlem bunun küçük bir kesri olmalı
  selection: {
    opP95Ms: 2, // 1000 düğümde parametre değişikliği (patch'li), p95
    undoRedoP95Ms: 2, // geri al / yinele, p95
    validateP95Ms: 50, // 1000 düğümlük proje doğrulama, p95
  },
};
