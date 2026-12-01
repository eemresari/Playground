// Test ses fikstürü üretir (birim ve e2e için; legacy/app/scripts/make-test-audio.mjs'ten uyarlandı): 48 kHz mono 16 bit WAV, 10 s, 2 Hz'de 60 Hz bas darbesi (= 120 BPM).
// Deterministik, bağımlılıksız, kabuk yok. Sayılar test/e2e/e2e.config.js `audio.fixture` içinde. Çıktı repoya girmez (gitignore).
// Kullanım: node scripts/make-test-audio.mjs [çıktı.wav]   ya da   import { makeTestAudio } from './make-test-audio.mjs'
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { e2e } from '../test/e2e/e2e.config.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const defaultOut = resolve(root, e2e.audio.fixture.file);

/** Örnek dizisi (Int16Array): her 1/beatHz saniyede bir, taşıyıcı sinüs × (doğrusal çıkış × üstel sönüm), burstMs'de kesilir. */
export function renderSamples(spec = e2e.audio.fixture) {
  const { sampleRate, seconds, carrierHz, beatHz, offsetMs, attackMs, decayTauMs, burstMs, amplitude } = spec;
  const n = Math.round(sampleRate * seconds);
  const out = new Int16Array(n);
  const period = sampleRate / beatHz;
  const offset = (offsetMs / 1000) * sampleRate;
  const burst = Math.round((burstMs / 1000) * sampleRate);
  const attack = (attackMs / 1000) * sampleRate;
  const tau = (decayTauMs / 1000) * sampleRate;
  for (let k = 0; ; k++) {
    const start = Math.round(offset + k * period);
    if (start >= n) break;
    for (let j = 0; j < burst && start + j < n; j++) {
      const env = Math.min(1, j / attack) * Math.exp(-j / tau);
      out[start + j] = Math.round(Math.sin((2 * Math.PI * carrierHz * j) / sampleRate) * env * amplitude * 32767);
    }
  }
  return out;
}

/** 16 bit PCM mono WAV baytları. */
export function encodeWav(samples, sampleRate) {
  const dataLen = samples.length * 2;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // fmt parça boyu
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // bayt/s
  buf.writeUInt16LE(2, 32); // blok hizası
  buf.writeUInt16LE(16, 34); // bit
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(samples[i], 44 + i * 2);
  return buf;
}

export async function makeTestAudio(out = defaultOut, spec = e2e.audio.fixture) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodeWav(renderSamples(spec), spec.sampleRate));
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = await makeTestAudio(process.argv[2] ? resolve(process.argv[2]) : defaultOut);
  console.log(`[make-test-audio] ${out}`);
}
