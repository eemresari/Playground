// core/signals: bağlama motoru (ADR-0019 §1). Saf: three/DOM/platform yok. Köprü (core/render/bridge.js) kullanır.
export { curves, curveOf, normalize, smoothAlpha, smoothStep, createSmoothState, resetSmooth, shapeValue, mapValue } from './map.js';
export { signalOrder, changedKeys, createEvaluator } from './evaluate.js';
export { hexToOklab, oklabToHex, lerpHex, samplePalette } from './color.js';
