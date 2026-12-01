// E29/E30 (K10, K11): lab/ses/ (D1). bas-2hz.wav fikstürü: RMS tepe frekansı, tepe sayısı, BPM, ms/blok.
// Meyda.extract (saf) + ScriptProcessor canlı yol + AnalyserNode + realtime-bpm-analyzer (AudioWorklet; blob: ve processorUrl) +
// web-audio-beat-detector. İki projede (chromium + electron); Electron koşusu T5.
// Eşikler: lab/ses/config.js `accept` (ölçüm düşürmez; yalnız doğruluk ve çalışma kontrolü düşürür).
import { test, expect } from '../helpers/studio.js';
import { openLab } from '../helpers/lab.js';
import { ses } from '../../../lab/ses/config.js';

const A = ses.accept;
const within = (v, { value, tol }) => Math.abs(v - value) <= tol;

/** Kaynağa göre ortak kontroller; ölçümleri kaydeder. */
function recordAll(lab, tag) {
  const v = lab.result.values;
  lab.record(`${tag}_ozet`, {
    meyda: { rmsDominantHz: v.meyda.rmsDominantHz, rmsPeaks: v.meyda.rmsPeaks, msPerBlockOffline: v.meyda.msPerBlock },
    own: { rmsDominantHz: v.own.rmsDominantHz, rmsPeaks: v.own.rmsPeaks, msPerBlockOffline: v.own.msPerBlock },
    beatDetector: v.beatDetector, fullBuffer: v.fullBuffer,
    live: v.live && {
      ok: v.live.ok, error: v.live.error, sampleRate: v.live.sampleRate, state: v.live.state, seconds: v.live.seconds, hasAudioWorklet: v.live.hasAudioWorklet,
      meyda: v.live.meyda, analyser: v.live.analyser, bpm: v.live.bpm,
    },
  });
}

/** K11: BPM 120 ± 2 (yarım/çift katı ret) */
function expectBpm(bpm, what) {
  expect(Number.isFinite(bpm), `${what}: BPM sayı değil (${bpm})`).toBe(true);
  expect(within(bpm, A.bpm), `${what}: BPM ${bpm} (beklenen ${A.bpm.value} ± ${A.bpm.tol})`).toBe(true);
}

test('E29 ses öznitelik (K10): Meyda.extract + kendi yedek + canlı ScriptProcessor/AnalyserNode, ms/blok', async ({ studio }) => {
  const lab = await openLab(studio, 'ses', 'kaynak=dosya');
  const v = lab.result.values;
  recordAll(lab, 'E29');

  // fikstür
  expect(v.wav.sampleRate).toBe(ses.frame.sampleRate);

  // K10: saf Meyda.extract (Float32Array, sampleRate elle 48000)
  expect(within(v.meyda.rmsDominantHz, A.dominantHz), `Meyda RMS baskın frekansı ${v.meyda.rmsDominantHz} Hz`).toBe(true);
  expect(within(v.meyda.rmsPeaks, A.peaks), `Meyda RMS tepe sayısı ${v.meyda.rmsPeaks}`).toBe(true);
  // yedek: kendi RMS aynı sonuç
  expect(within(v.own.rmsDominantHz, A.dominantHz), `kendi RMS baskın frekansı ${v.own.rmsDominantHz} Hz`).toBe(true);
  expect(within(v.own.rmsPeaks, A.peaks), `kendi RMS tepe sayısı ${v.own.rmsPeaks}`).toBe(true);
  expect(v.meyda.msPerBlock.n).toBe(v.meyda.blocks);

  // canlı yol çalıştı mı (AudioContext, autoplay): çalışmıyorsa R2 bulgusu
  expect(v.live.ok, `canlı yol: ${v.live.error}`).toBe(true);
  expect(v.live.state, 'AudioContext durumu').toBe('running');
  expect(v.live.meyda.error, 'Meyda ScriptProcessor hatası').toBeNull();
  expect(v.live.meyda.callbacks, 'Meyda canlı geri çağrı sayısı').toBeGreaterThan(50);
  expect(v.live.meyda.dropPct, `ScriptProcessor blok kaybı % (${v.live.meyda.dropPct})`).toBeLessThanOrEqual(A.liveDropMaxPct);
  expect(within(v.live.meyda.rmsDominantHz, A.dominantHz), `canlı Meyda RMS baskın frekansı ${v.live.meyda.rmsDominantHz}`).toBe(true);
  expect(v.live.analyser.polls, 'AnalyserNode yoklama sayısı').toBeGreaterThan(30);
  expect(v.live.analyser.rmsMax, 'AnalyserNode RMS tepe (sinyal geliyor)').toBeGreaterThan(0.05);
  const pulsesPerS = v.live.analyser.pulsesPerS;
  expect(Math.abs(pulsesPerS - ses.accept.dominantHz.value), `AnalyserNode canlı nabız/s ${pulsesPerS}`).toBeLessThanOrEqual(0.3);

  // K11 (blob: worklet) aynı koşuda
  expect(v.live.bpm.ok, `realtime-bpm-analyzer (worklet ${v.live.bpm.mode}): ${v.live.bpm.error}`).toBe(true);
  expect(v.live.bpm.final, 'canlı BPM okuması yok (kilitlenmedi)').not.toBeNull();
  expectBpm(v.live.bpm.final.bpm, 'realtime-bpm-analyzer canlı');

  await lab.finish(); // K4: dış istek 0
});

test('E30 vuruş (K11): BPM 120 ± 2, ilk vuruş ≤ 3 s; worklet processorUrl yolu; dosya dedektörleri', async ({ studio }) => {
  const lab = await openLab(studio, 'ses', 'kaynak=dosya&worklet=url');
  const v = lab.result.values;
  recordAll(lab, 'E30');

  // dosya BPM: web-audio-beat-detector + realtime-bpm-analyzer analyzeFullBuffer
  expect(v.beatDetector.ok, `web-audio-beat-detector: ${v.beatDetector.error}`).toBe(true);
  expectBpm(v.beatDetector.bpm, 'web-audio-beat-detector analyze');
  expect(v.fullBuffer.ok, `analyzeFullBuffer: ${v.fullBuffer.error}`).toBe(true);
  expectBpm(v.fullBuffer.bpm, 'realtime-bpm-analyzer analyzeFullBuffer');

  // canlı: worklet processorUrl modu (blob: yolu E29'da)
  expect(v.live.ok, `canlı yol: ${v.live.error}`).toBe(true);
  expect(v.live.bpm.mode).toBe('url');
  expect(v.live.bpm.ok, `realtime-bpm-analyzer (worklet url): ${v.live.bpm.error}`).toBe(true);
  expect(v.live.bpm.errors, 'analyzer hata olayları').toEqual([]);
  expect(v.live.bpm.final, 'canlı BPM okuması yok (kilitlenmedi)').not.toBeNull();
  expectBpm(v.live.bpm.final.bpm, 'realtime-bpm-analyzer canlı (url)');
  // kick olayları: ilk vuruş süresi ve kick aralığından BPM
  expect(v.live.bpm.firstKickS, 'kick olayı yok').not.toBeNull();
  expect(v.live.bpm.firstKickS, `ilk vuruş ${v.live.bpm.firstKickS} s`).toBeLessThanOrEqual(A.firstKickMaxS);
  expectBpm(v.live.bpm.kickBpm, 'kick aralığından BPM');

  await lab.finish();
});
