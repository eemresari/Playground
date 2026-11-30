// audio.js: ses kaynağı yardımcıları. Saf WAV çözümü (Node'da da çalışır) + tarayıcı Web Audio yardımcıları.
//   ?kaynak=dosya (varsayılan): test fikstürü (bas-2hz.wav), hoparlöre gitmez (monitor: true ile gider)
//   ?kaynak=mikrofon: getUserMedia (kullanıcı kontrolü; otomatik testte kullanılmaz)
import { lab } from '../config.js';

const cfg = lab.audio;

/**
 * 16 bit PCM WAV → { sampleRate, channels, bits, frames, seconds, samples: Float32Array (ilk kanal, -1..1) }.
 * Saf (Web Audio yok): analiz mantığı Vitest'te bununla beslenir.
 */
export function decodeWav16(buffer) {
  const dv = new DataView(buffer instanceof ArrayBuffer ? buffer : buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
  const tag = (o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('WAV değil (RIFF/WAVE başlığı yok)');
  let fmt = null;
  let dataOff = -1;
  let dataLen = 0;
  for (let o = 12; o + 8 <= dv.byteLength; ) {
    const id = tag(o);
    const len = dv.getUint32(o + 4, true);
    if (id === 'fmt ') {
      fmt = { format: dv.getUint16(o + 8, true), channels: dv.getUint16(o + 10, true), sampleRate: dv.getUint32(o + 12, true), bits: dv.getUint16(o + 22, true) };
    } else if (id === 'data') {
      dataOff = o + 8;
      dataLen = Math.min(len, dv.byteLength - dataOff);
      break;
    }
    o += 8 + len + (len & 1);
  }
  if (!fmt || dataOff < 0) throw new Error('WAV: fmt/data parçası yok');
  if (fmt.format !== 1 || fmt.bits !== 16) throw new Error(`WAV: yalnız 16 bit PCM destekli (format ${fmt.format}, ${fmt.bits} bit)`);
  const frames = Math.floor(dataLen / (2 * fmt.channels));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) samples[i] = dv.getInt16(dataOff + i * 2 * fmt.channels, true) / 32768;
  return { sampleRate: fmt.sampleRate, channels: fmt.channels, bits: fmt.bits, frames, seconds: frames / fmt.sampleRate, samples };
}

/** Sorgu parametresinden kaynak türü: 'dosya' | 'mikrofon'. */
export function sourceKind(params) {
  const v = params.get(cfg.params.kaynak) ?? cfg.params.dosya;
  return v === cfg.params.mikrofon ? 'mikrofon' : 'dosya';
}

/** WAV dosyasını getirir (ham bayt). */
export async function fetchWav(url = cfg.fixture.url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`ses dosyası alınamadı: ${url} (${res.status}); önce: node scripts/make-test-audio.mjs`);
  return res.arrayBuffer();
}

/** Dosyayı OfflineAudioContext ile AudioBuffer'a çözer (autoplay'den etkilenmez). */
export async function decodeToAudioBuffer(url = cfg.fixture.url) {
  const bytes = await fetchWav(url);
  const off = new OfflineAudioContext(1, 1, cfg.fixture.sampleRate);
  return off.decodeAudioData(bytes);
}

/** AudioContext'i çalıştırır; askıda kalırsa (autoplay) zaman aşımında hata verir. */
export async function resumeContext(ctx) {
  if (ctx.state === 'running') return;
  await Promise.race([
    ctx.resume(),
    new Promise((_, rej) => setTimeout(() => rej(new Error(`AudioContext çalışmadı (durum: ${ctx.state}); autoplay politikası`)), cfg.resumeTimeoutMs)),
  ]);
}

/**
 * Canlı ses kaynağı. dosya: döngüde AudioBufferSourceNode; mikrofon: MediaStreamAudioSourceNode.
 * @returns {Promise<{kind:string, ctx:AudioContext, node:AudioNode, buffer:AudioBuffer|null, start():void, stop():void}>}
 *   `node` çıkışına analiz düğümlerini bağla. monitor = hoparlöre de ver (varsayılan: hayır).
 */
export async function createSource({ kind = 'dosya', url = cfg.fixture.url, monitor = false, loop = true } = {}) {
  const ctx = new AudioContext({ sampleRate: cfg.fixture.sampleRate });
  await resumeContext(ctx);
  if (kind === 'mikrofon') {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: cfg.mic });
    const node = ctx.createMediaStreamSource(stream);
    if (monitor) node.connect(ctx.destination);
    return {
      kind, ctx, node, buffer: null,
      start() {},
      stop() { for (const t of stream.getTracks()) t.stop(); ctx.close(); },
    };
  }
  const buffer = await ctx.decodeAudioData(await fetchWav(url));
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.loop = loop;
  if (monitor) node.connect(ctx.destination);
  let started = false;
  return {
    kind, ctx, node, buffer,
    start() { if (!started) { started = true; node.start(); } },
    stop() { try { node.stop(); } catch { /* başlamamış olabilir */ } ctx.close(); },
  };
}
