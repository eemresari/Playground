// audioViz: ses görselleştirici (kind: 'object', needs: ['audio']). Dört biçim: dalga (şerit), bar (sütunlar), daire (halka), radyal (dairesel çubuklar; bar mesh'ini paylaşır).
// Geometri CPU'da, dinamik BufferAttribute: şerit/halka tek paylaşımlı şerit mesh'i, bar ayrı mesh (maxBars için bir kez
// ayrılır, bar sayısı değişince setDrawRange). Ham ses `ctx.inputs.audio.raw()` (ADR-0028): salt okunur, referans saklanmaz.
// Kurallar ve sözleşme: operators/README.md. Yüz koruma ve siyah zemin platformdadır; bu dosya yalnız kendi nesnesini
// çizer, ışık/clearColor yoktur ve materyal opaklığı ctx.opacity ile çarpılır.

import * as THREE from 'three/webgpu';
import { audioVizConfig as C } from './config.js';
import { binSpectrum, sampleWave, smoothBars, ribbonIndices, barIndices, ribbonVertexCount, fillRibbon, fillBars, fillRing, fillRadial } from './layout.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;

/** Konum + indeks tamponlu geometri; konum dinamik (kare başı yazılır). */
function createGeometry(vertexCount, indices) {
  const positions = new Float32Array(vertexCount * 3);
  const attr = new THREE.BufferAttribute(positions, 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', attr);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return { geometry, positions, attr };
}

/**
 * `src` (nSrc değer) -> `out` (nOut değer), doğrusal; mirror: t ve 1-t aynı değer (halka dikişsiz, düşük frekans tepede).
 */
function resample(src, nSrc, out, nOut, mirror) {
  if (nSrc <= 1) {
    out.fill(nSrc === 1 ? src[0] : 0, 0, nOut);
    return out;
  }
  const last = nOut - 1;
  for (let i = 0; i < nOut; i++) {
    let t = last > 0 ? i / last : 0;
    if (mirror) t = 1 - Math.abs(2 * t - 1);
    const f = t * (nSrc - 1);
    const i0 = Math.min(Math.floor(f), nSrc - 2);
    const k = f - i0;
    out[i] = src[i0] + (src[i0 + 1] - src[i0]) * k;
  }
  return out;
}

export default {
  id: 'audioViz',
  kind: 'object',
  name: 'Ses görselleştirici',
  description: 'Sesi dalga, bar, daire ya da radyal çubuklar olarak çizer.',
  tags: ['ses', 'görselleştirici'],
  category: 'Visualizer',
  thumbnail,
  order: C.order,
  needs: ['audio'],

  params: {
    form: { type: 'enum', options: C.forms, default: C.defaults.form, label: 'Biçim', group: 'temel' },
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    width: { type: 'number', ...C.ranges.width, default: C.defaults.width, label: 'Genişlik', group: 'temel', bindable: true },
    height: { type: 'number', ...C.ranges.height, default: C.defaults.height, label: 'Yükseklik', group: 'temel', bindable: true },
    thickness: { type: 'number', ...C.ranges.thickness, default: C.defaults.thickness, label: 'Kalınlık', group: 'temel', bindable: true },
    color: { type: 'color', default: C.defaults.color, label: 'Renk', group: 'temel' },
    gain: { type: 'number', ...C.ranges.gain, default: C.defaults.gain, label: 'Kazanç', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'gelismis', bindable: true },
    bars: { type: 'number', ...C.ranges.bars, default: C.defaults.bars, label: 'Bar sayısı', group: 'gelismis', bindable: true },
    smoothing: { type: 'number', ...C.ranges.smoothing, default: C.defaults.smoothing, label: 'Yumuşatma', group: 'gelismis', bindable: true },
    data: { type: 'enum', options: C.data, default: C.defaults.data, label: 'Veri', group: 'gelismis' },
  },

  // Düzenle görünümü (ADR-0029): sürükle, döndür, genişlik tutamacı (yükseklik genlikten türer, tutamaç yok)
  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'width' } },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const ribbon = createGeometry(ribbonVertexCount(C.waveSegments), ribbonIndices(C.waveSegments));
    const barGeo = createGeometry(4 * C.maxBars, barIndices(C.maxBars));

    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // Katman opaklığı (düğüm opacity × enabled) materyal opaklığıyla çarpılır (ADR-0018 §3)
    if (ctx.opacity) material.opacityNode = ctx.opacity;

    const ribbonMesh = new THREE.Mesh(ribbon.geometry, material);
    const barMesh = new THREE.Mesh(barGeo.geometry, material);
    for (const m of [ribbonMesh, barMesh]) m.frustumCulled = false; // köşeler CPU'da kayar; sınır küresi güncel değil
    const barLike = (f) => f === 'bars' || f === 'radyal'; // bar mesh'i kullanan biçimler
    barMesh.visible = barLike(C.defaults.form);
    ribbonMesh.visible = !barMesh.visible;

    // Kalıcı tamponlar (kare başı ayırma yok)
    const bands = new Float32Array(C.maxBars); // bantlanmış spektrum (ham)
    const smooth = new Float32Array(C.maxBars); // yumuşatılmış bar durumu
    const wavePts = new Float32Array(C.waveSegments + 1);
    const wave = new Float32Array(Math.max(C.maxBars, C.waveSegments + 1));

    const p = { ...C.defaults };
    // Kalıcı parametre nesneleri (kare başı yeni nesne yok; alanlar yerinde güncellenir)
    const ribbonArgs = { width: 0, height: 0, thickness: 0, gain: 0, count: C.waveSegments + 1 };
    const barArgs = { bars: 0, maxBars: C.maxBars, width: 0, height: 0, thickness: 0, gain: 0, gap: C.barGap };
    let live = false;
    let sampleRate = 0;

    const readRaw = () => {
      const a = ctx.inputs?.audio;
      return a && typeof a.raw === 'function' ? a.raw() : null;
    };

    /** Güncel ses ve parametrelerle geometriyi yeniden doldurur (sessizde raw null). */
    function draw(raw, dt) {
      live = !!raw;
      sampleRate = raw ? raw.sampleRate : 0;
      const nBars = Math.max(1, Math.min(Math.round(p.bars), C.maxBars));
      const useSpectrum = p.data === 'spectrum' || (p.data === 'auto' && p.form !== 'wave');

      if (useSpectrum) {
        if (raw) binSpectrum(raw.spectrum, raw.sampleRate, nBars, C.fMinHz, C.fMaxHz, C.curve, bands);
        else bands.fill(0, 0, nBars);
        smoothBars(smooth, bands, p.smoothing, dt, C.maxSmoothSec, C.attackRatio); // yalnız spektrum yumuşar
      } else if (barLike(p.form)) {
        if (raw) sampleWave(raw.wave, nBars, wave);
        else wave.fill(0, 0, nBars);
        for (let i = 0; i < nBars; i++) smooth[i] = Math.abs(wave[i]); // bar yalnız yukarı
      } else {
        if (raw) sampleWave(raw.wave, C.waveSegments + 1, wave);
        else wave.fill(0, 0, C.waveSegments + 1);
      }

      if (barLike(p.form)) {
        barArgs.bars = nBars;
        barArgs.width = p.width;
        barArgs.height = p.height;
        barArgs.thickness = p.thickness;
        barArgs.gain = p.gain;
        const { indexCount } = (p.form === 'radyal' ? fillRadial : fillBars)(barGeo.positions, smooth, barArgs);
        barGeo.geometry.setDrawRange(0, indexCount);
        barGeo.attr.needsUpdate = true;
      } else {
        ribbonArgs.width = p.width;
        ribbonArgs.height = p.height;
        ribbonArgs.thickness = p.thickness;
        ribbonArgs.gain = p.gain;
        const vals = useSpectrum ? resample(smooth, nBars, wavePts, C.waveSegments + 1, p.form === 'circle') : wave;
        (p.form === 'circle' ? fillRing : fillRibbon)(ribbon.positions, vals, ribbonArgs);
        ribbon.attr.needsUpdate = true;
      }
    }

    return {
      objects: [ribbonMesh, barMesh],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of Object.keys(C.defaults)) if (has(k) && params[k] !== undefined) p[k] = params[k];
        if (has('x') || has('y')) for (const m of [ribbonMesh, barMesh]) m.position.set(p.x, p.y, 0);
        if (has('rotation')) for (const m of [ribbonMesh, barMesh]) m.rotation.z = p.rotation * DEG;
        if (has('color')) material.color.set(p.color);
        if (has('form')) {
          barMesh.visible = barLike(p.form);
          ribbonMesh.visible = !barMesh.visible;
        }
        // Veri kaynağı/biçim/bar sayısı değişince yumuşatma durumu eski anlamını yitirir
        if (has('form') || has('data') || has('bars')) smooth.fill(0);
        // Çizim update'te (her kare, ses yokken de); burada ikinci çizim yok
      },

      update({ dt }) {
        draw(readRaw(), dt);
      },

      stats: () => [
        { label: 'Ses', value: live ? 'çalışıyor' : 'kapalı' },
        ...(live ? [{ label: 'Örnekleme', value: `${(sampleRate / 1000).toFixed(1)} kHz` }] : []),
      ],

      /**
       * Düzenle sınırı (ADR-0029): w = width; h: daire w (çap), bar thickness + height x gain, dalga thickness + 2 x height x gain.
       * Bar taban çizgisi (x, y)'de olduğundan kutu yaklaşıktır (merkezli varsayılır).
       */
      bounds() {
        const w = Math.max(p.width, C.epsilon);
        let h;
        if (p.form === 'circle') h = w;
        else if (p.form === 'radyal') return { w: Math.max(w + C.boundsSpan.radyal * p.height * p.gain, C.epsilon), h: Math.max(w + C.boundsSpan.radyal * p.height * p.gain, C.epsilon) }; // dış çap
        else h = p.thickness + C.boundsSpan[p.form === 'bars' ? 'bars' : 'wave'] * p.height * p.gain;
        return { w, h: Math.max(h, C.epsilon) };
      },

      dispose() {
        ribbon.geometry.dispose();
        barGeo.geometry.dispose();
        material.dispose();
      },
    };
  },
};
