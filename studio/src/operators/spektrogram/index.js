// spektrogram: ses spektrumunun zaman içindeki ısı haritası (kind: 'object', needs: ['audio']).
// `raw().spectrum` (ADR-0028) kare başına sütun olarak R8 DataTexture halka tampona yazılır (sabit boyut; kaydırma yok,
// yalnız yazma indeksi ilerler); shader yazma indeksiyle okur. Palet 256x1 arama dokusudur (0 = siyah), AdditiveBlending:
// değer 0 -> hiçbir şey eklenmez, saf siyah zemin korunur. Opaklık ctx.opacity ile çarpılır; ışık/clearColor yok.
// Sözleşme: operators/README.md. Yüz koruma platformdadır.

import * as THREE from 'three/webgpu';
import { texture, uv, vec2, float, uniform, mix, fract, clamp } from 'three/tsl';
import { spektrogramConfig as C } from './config.js';
import { advanceColumns, writeColumn, buildPalette } from './layout.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;

export default {
  id: 'spektrogram',
  kind: 'object',
  name: 'Spektrogram',
  description: 'Sesin frekans içeriğini zaman içinde ısı haritası olarak çizer.',
  tags: ['ses', 'görselleştirici', 'spektrum'],
  category: 'Visualizer',
  thumbnail,
  order: C.order,
  needs: ['audio'],

  params: {
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    width: { type: 'number', ...C.ranges.width, default: C.defaults.width, label: 'Genişlik', group: 'temel', bindable: true },
    height: { type: 'number', ...C.ranges.height, default: C.defaults.height, label: 'Yükseklik', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'temel', bindable: true },
    sure: { type: 'number', ...C.ranges.sure, default: C.defaults.sure, unit: 'sn', label: 'Süre', group: 'temel', bindable: true },
    gain: { type: 'number', ...C.ranges.gain, default: C.defaults.gain, label: 'Kazanç', group: 'temel', bindable: true },
    palet: { type: 'enum', options: C.palette, default: C.defaults.palet, label: 'Palet', group: 'temel' },
    yon: { type: 'enum', options: C.dir, default: C.defaults.yon, label: 'Yön', group: 'gelismis' },
  },

  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'width', h: 'height' } },

  /** @param {import('../types.js').OperatorContext} ctx */
  create(ctx) {
    const { cols, rows } = C;
    // Halka tampon: R8, sabit boyut. Sütun yazma = satır başına tek bayt; her kare tüm doku yüklenir (cols x rows bayt)
    const data = new Uint8Array(cols * rows);
    const ring = new THREE.DataTexture(data, cols, rows, THREE.RedFormat, THREE.UnsignedByteType);
    ring.magFilter = THREE.LinearFilter;
    ring.minFilter = THREE.LinearFilter;
    ring.wrapS = THREE.RepeatWrapping;
    ring.wrapT = THREE.ClampToEdgeWrapping;
    ring.generateMipmaps = false;
    ring.needsUpdate = true;

    // Palet arama dokusu (RGBA8, sRGB: material.color ile aynı renk yönetimi); palet değişince yalnız veri yenilenir
    const palData = new Uint8Array(C.paletteSize * 4);
    const pal = new THREE.DataTexture(palData, C.paletteSize, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    pal.colorSpace = THREE.SRGBColorSpace;
    pal.magFilter = THREE.LinearFilter;
    pal.minFilter = THREE.LinearFilter;
    pal.wrapS = THREE.ClampToEdgeWrapping;
    pal.wrapT = THREE.ClampToEdgeWrapping;
    pal.generateMipmaps = false;
    const setPalette = (name) => {
      buildPalette(palData, C.paletteSize, C.palettes[name] ?? C.palettes[C.defaults.palet]);
      pal.needsUpdate = true;
    };
    setPalette(C.defaults.palet);

    const uHead = uniform(0); // sıradaki yazılacak (= en eski) sütun
    const uGain = uniform(C.defaults.gain);
    const uVert = uniform(0);
    const uRev = uniform(0);

    // Zaman ekseni konumu a (1 = en yeni), frekans ekseni f; texU = (head + a x (cols-1) + 0,5) / cols (halkada sarılır)
    const uvn = uv();
    const tAxis = mix(uvn.x, uvn.y, uVert);
    const fAxis = mix(uvn.y, uvn.x, uVert);
    const age = mix(tAxis, float(1).sub(tAxis), uRev);
    const u = fract(uHead.add(age.mul(cols - 1)).add(0.5).div(cols));
    const level = clamp(texture(ring, vec2(u, fAxis)).r.mul(uGain), 0, 1);
    const heat = texture(pal, vec2(level, 0.5)).rgb;

    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    material.colorNode = heat;
    // Katman opaklığı (düğüm opacity x enabled) materyal opaklığıyla çarpılır (ADR-0018 §3)
    material.opacityNode = ctx.opacity ?? float(1);

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    mesh.frustumCulled = false;

    const p = { ...C.defaults };
    const state = { acc: 0 };
    let head = 0;
    let live = false;
    let sampleRate = 0;
    let peak = 0;

    const readRaw = () => {
      const a = ctx.inputs?.audio;
      return a && typeof a.raw === 'function' ? a.raw() : null;
    };

    const inst = {
      objects: [mesh],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of Object.keys(C.defaults)) if (has(k) && params[k] !== undefined) p[k] = params[k];
        if (has('x') || has('y')) mesh.position.set(p.x, p.y, 0);
        if (has('width') || has('height')) mesh.scale.set(Math.max(p.width, 1e-6), Math.max(p.height, 1e-6), 1);
        if (has('rotation')) mesh.rotation.z = p.rotation * DEG;
        if (has('gain')) uGain.value = Number.isFinite(p.gain) ? Math.max(p.gain, 0) : C.defaults.gain;
        if (has('palet')) setPalette(p.palet);
        if (has('yon')) {
          const d = C.directions[p.yon] ?? C.directions[C.defaults.yon];
          uVert.value = d.vertical;
          uRev.value = d.rev;
        }
      },

      update({ dt }) {
        const raw = readRaw();
        live = !!raw;
        sampleRate = raw ? raw.sampleRate : 0;
        const n = advanceColumns(state, dt, p.sure, cols);
        if (n > 0) {
          // Sessizde (raw null) sessiz sütun yazılır: zaman akmaya devam eder, eski görüntü kayar
          for (let i = 0; i < n; i++) {
            peak = writeColumn(data, cols, rows, head, raw ? raw.spectrum : null, sampleRate);
            head = (head + 1) % cols;
          }
          uHead.value = head;
          ring.needsUpdate = true;
        }
      },

      stats: () => [
        { label: 'Ses', value: live ? 'çalışıyor' : 'kapalı' },
        ...(live ? [{ label: 'Tepe', value: `${Math.round((peak / 255) * 100)} %` }] : []),
      ],

      bounds() {
        return { w: Math.max(p.width, 1e-6), h: Math.max(p.height, 1e-6) };
      },

      dispose() {
        mesh.geometry.dispose();
        material.dispose();
        ring.dispose();
        pal.dispose();
      },
    };
    inst.setParams(p); // platform ilk setParams'ı çağırana dek varsayılanlar uygulanır
    return inst;
  },
};
