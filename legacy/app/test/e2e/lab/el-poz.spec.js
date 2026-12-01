// E31 (K12): lab/el-poz: MediaPipe el/poz/jest, IMAGE ve VIDEO modu. El ≥ 1 (21 nokta, skor ≥ 0,5), poz = 1 (33 nokta);
// ms/kare (el, poz, seg+el+poz) rapora. Eşikler burada; sayfa ham ölçüm verir. İki projede (chromium + electron).
import { test, expect } from '../helpers/studio.js';
import { openLab } from '../helpers/lab.js';
import { lab as labCfg } from '../../../lab/config.js';
import { elPoz as cfg } from '../../../lab/el-poz/config.js';

const SCORE_MIN = 0.5; // K12: el skoru (handedness) en az
const HAND_POINTS = cfg.expectedLandmarks.hand;
const POSE_POINTS = cfg.expectedLandmarks.pose;

test('E31 el/poz: IMAGE + VIDEO modu, nokta sayıları, skor, ms/kare (K12)', async ({ studio }) => {
  const lab = await openLab(studio, 'el-poz');
  const v = lab.result.values;
  const img = v.image;

  // --- IMAGE: victory.jpg (el yakın plan) ---
  const vh = img.victory.hand;
  expect(vh.count, 'victory.jpg: el sayısı >= 1').toBeGreaterThanOrEqual(1);
  expect(vh.landmarks[0], 'el: nokta sayısı').toBe(HAND_POINTS);
  expect(Math.max(...vh.scores), 'el skoru >= 0,5').toBeGreaterThanOrEqual(SCORE_MIN);
  const vg = img.victory.gesture;
  expect(vg.count, 'jest: el sayısı').toBeGreaterThanOrEqual(1);
  expect(vg.landmarks[0]).toBe(HAND_POINTS);

  // --- IMAGE: male_full_height_hands.jpg (tüm boy) ---
  for (const k of ['poseLite', 'poseFull']) {
    const p = img.male[k];
    expect(p.count, `male: ${k} poz sayısı = 1`).toBe(1);
    expect(p.landmarks[0], `${k}: nokta sayısı`).toBe(POSE_POINTS);
    expect(p.scores[0], `${k}: ortalama görünürlük`).toBeGreaterThan(0);
  }
  expect(img.male.seg.mask, 'selfie segmenter maskesi').toBeTruthy();

  // --- VIDEO: her etiketin son karesinde sonuç sürüyor mu ---
  const vid = v.video;
  expect(vid.el.last.hand.count, 'VIDEO el: sayı >= 1').toBeGreaterThanOrEqual(1);
  expect(vid.el.last.hand.landmarks[0]).toBe(HAND_POINTS);
  expect(vid.poz_lite.last.poseLite.count, 'VIDEO poz lite = 1').toBe(1);
  expect(vid.poz_lite.last.poseLite.landmarks[0]).toBe(POSE_POINTS);
  expect(vid.poz_full.last.poseFull.count, 'VIDEO poz full = 1').toBe(1);
  expect(vid.seg_el_poz.last.poseLite.count, 'VIDEO seg+el+poz: poz = 1').toBe(1);
  expect(vid.seg_el_poz.last.seg, 'VIDEO seg+el+poz: maske var').toBeTruthy();
  expect(lab.result.metrics.video_seg_el_poz.frames, 'ölçülen kare').toBe(cfg.video.frames);

  // --- Rapor: ms/kare (düşürmez; eşik karşılaştırması rapora) ---
  const ms = {};
  for (const label of Object.keys(cfg.video.labels)) {
    const m = lab.result.metrics[`video_${label}`];
    ms[label] = { cpuP50: +m.cpuMs.p50.toFixed(2), cpuP95: +m.cpuMs.p95.toFixed(2), fpsRaf: +m.fps.toFixed(1), drawP50: +vid[label].drawMs.p50.toFixed(3) };
  }
  const total = ms.seg_el_poz.cpuP50;
  lab.record('E31_elpoz', {
    delegate: v.delegate,
    delegateFallback: v.delegateFallback,
    load: v.load,
    image: {
      victory: { hand: { count: vh.count, scores: vh.scores, warmMs: vh.warmMs.p50, coldMs: vh.coldMs }, gesture: { gestures: vg.gestures, scores: vg.scores, warmMs: vg.warmMs.p50 } },
      male: {
        hand: { count: img.male.hand.count, scores: img.male.hand.scores, warmMs: img.male.hand.warmMs.p50 },
        poseLite: { count: img.male.poseLite.count, score: img.male.poseLite.scores[0], warmMs: img.male.poseLite.warmMs.p50 },
        poseFull: { count: img.male.poseFull.count, score: img.male.poseFull.scores[0], warmMs: img.male.poseFull.warmMs.p50 },
        seg: { mask: img.male.seg.mask, warmMs: img.male.seg.warmMs.p50 },
      },
    },
    videoLast: { elTumBoyHandCount: vid.el_tum_boy.last.hand.count, jest: vid.jest.last.gesture, segElPozHand: vid.seg_el_poz.last.hand.count },
    videoMs: ms,
    selection: { handPoseTotalMsP50: labCfg.selection.handPoseTotalMsP50, segElPozCpuP50: total, withinBudget: total <= labCfg.selection.handPoseTotalMsP50 },
    loadMs: lab.loadMs,
  });
  await lab.finish();
});
