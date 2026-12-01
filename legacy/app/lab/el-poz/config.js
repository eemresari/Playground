// lab/el-poz/config.js: D3 el/poz denemesine özel sayılar (ADR-0006 madde 5). Ortak sayılar lab/config.js'te.
// Eşik kararı testte verilir; sayfa kendini onaylamaz.
import { lab } from '../config.js';

const fx = `/${lab.fixtures.dir}`; // Vite dev: /test/fixtures/generated/lab

export const elPoz = {
  wasmPath: '/mediapipe/wasm', // public/mediapipe/wasm (postinstall kopyalar); yerel, ağ yok
  delegate: 'GPU', // 'GPU' | 'CPU'; ?delegate= ile ezilir. GPU kurulamazsa CPU'ya düşülür ve values.delegate bunu gösterir
  models: {
    hand: '/models/hand_landmarker.task',
    gesture: '/models/gesture_recognizer.task',
    poseLite: '/models/pose_landmarker_lite.task',
    poseFull: '/models/pose_landmarker_full.task',
    selfie: '/models/selfie_segmenter.tflite',
  },
  images: {
    victory: `${fx}/images/victory.jpg`, // el yakın plan (342×362)
    male: `${fx}/images/male_full_height_hands.jpg`, // tüm boy, eller küçük (638×1000)
  },
  numHands: 2,
  numPoses: 1,
  expectedLandmarks: { hand: 21, pose: 33 },
  // IMAGE modu: ilk çağrı (soğuk) ayrı, sonra bu kadar ısınmış çağrının özeti
  image: { warmCalls: 8 },
  // VIDEO modu (fikstür her kare canvas'a çizilir, detectForVideo): etiket → { görüntü, çalışan görevler }
  video: {
    readMaskData: true, // seg: maske her karede Float32Array'e kopyalanır (üründeki gibi); false = yalnız çıkarım
    frames: 40, // ölçülen kare (tüm etiketler toplam ready süresini 30 s'nin altında tutmak için kısa)
    warmup: 8,
    tickMs: 33, // detectForVideo zaman damgası artışı (30 fps kamera varsayımı)
    labels: {
      el: { image: 'victory', tasks: ['hand'] },
      el_tum_boy: { image: 'male', tasks: ['hand'] },
      jest: { image: 'victory', tasks: ['gesture'] },
      poz_lite: { image: 'male', tasks: ['poseLite'] },
      poz_full: { image: 'male', tasks: ['poseFull'] },
      seg: { image: 'male', tasks: ['seg'] },
      seg_el_poz: { image: 'male', tasks: ['seg', 'hand', 'poseLite'] }, // kamera hattı (30 fps bütçesi): selection.handPoseTotalMsP50
    },
  },
  gestureExpected: { victory: 'Victory' }, // victory.jpg için beklenen jest (rapora; eşik testte)
  // Elle deneme (?kaynak=kamera): canlı döngü, landmark çizimi
  camera: { width: 640, height: 360, frameTask: ['hand', 'poseLite'] },
  overlay: { pointRadius: 3, lineWidth: 2, handColor: '#00ff88', poseColor: '#ff8800' },
};
