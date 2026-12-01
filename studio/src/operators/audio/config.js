// audio/config.js: Ses operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Çıkış sırası ve etiketleri burada; değerler ctx.inputs.audio.frame()'den gelir (ADR-0019 §3).

export const audioConfig = {
  order: 30, // kütüphanede sıra (shape 10, lfo 20)

  gain: { min: 0, max: 8, step: 0.05, default: 1 }, // genlik çıkışlarının çarpanı

  // bpm çıkışının üst sınırı (sağlayıcı BPM verir, 0 = henüz yok). Sağlayıcının config.inputs.audio.bpmMax'ına EŞİT
  // olmalı (operators-signal.test.js zorlar); operatör platform config'ini içe aktarmaz.
  bpmMax: 240,

  // Çıkış anahtarı → etiket. Hepsi 0..1, bpm hariç.
  outputs: {
    level: 'Seviye',
    bass: 'Bas',
    mid: 'Orta',
    treble: 'Tiz',
    flux: 'Akı',
    onset: 'Vuruş algısı',
    beat: 'Ritim',
    bpm: 'BPM',
  },

  // Kazançtan etkilenen çıkışlar (genlik niteliğinde). onset/beat olay zarfı, bpm tempodur: kazanç uygulanmaz.
  gained: ['level', 'bass', 'mid', 'treble', 'flux'],
};
