// lab/sim/rd.js: reaksiyonDifuzyon operatörü WebGPU doğrulaması (F13d S2). Sürücü: lab/sim/rd-run.mjs. Uygulamaya girmez.
// Her ön ayar için: otonom tohumla ~600 adım → B'li hücre oranı, NaN; tohum kesilince (otonom kapalı) 12 s sonra maks B.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import op from '../../src/operators/reaksiyonDifuzyon/index.js';

const canvas = document.getElementById('c');
canvas.width = 640;
canvas.height = 360;
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
await renderer.init();
const device = renderer.backend.device;
const sync = () => device.queue.onSubmittedWorkDone();
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-16 / 9, 16 / 9, 1, -1, -1, 1);
const only = new URLSearchParams(location.search).get('only');
// body=1: e2e test kancası gibi bağlı olmayan ama bayat olmayan beden (boş maske)
const fakeBody = new URLSearchParams(location.search).get('body') === '1' ? { stale: false, attached: false, store: { width: 16, height: 16, cpu: new Float32Array(256) }, maskToWorld: (u, v, o) => Object.assign(o, { x: u * 2 - 1, y: v * 2 - 1 }) && true } : null;

async function stats(inst) {
  const st = inst._state();
  const data = new Float32Array(await renderer.getArrayBufferAsync(st.buf.value));
  let nan = 0, cnt = 0, maxB = 0, sumB = 0;
  const n = st.W * st.H;
  for (let i = 0; i < n; i++) {
    const a = data[i * 4], b = data[i * 4 + 1];
    if (!Number.isFinite(a) || !Number.isFinite(b)) { nan++; continue; }
    if (b > 0.05) cnt++;
    if (b > maxB) maxB = b;
    sumB += b;
  }
  return { W: st.W, H: st.H, frac: +(cnt / n).toFixed(4), maxB: +maxB.toExponential(3), meanB: +(sumB / n).toExponential(3), nan };
}

const rows = [];
const presets = only ? only.split(',') : ['mercan', 'mitoz', 'benek', 'labirent'];
for (const desen of presets) {
  const ctx = { renderer, opacity: uniform(1), space: { outAspect: () => 16 / 9 }, face: null, body: fakeBody, inputs: {} };
  const inst = op.create(ctx);
  const params = Object.fromEntries(Object.entries(op.params).map(([k, v]) => [k, v.default]));
  inst.setParams({ ...params, desen, otonom: true });
  scene.add(...inst.objects);
  const row = { desen };
  const frame = async (n) => { for (let i = 0; i < n; i++) { inst.update({ dt: 1 / 60, outAspect: 16 / 9 }); if (i % 20 === 19) { renderer.render(scene, camera); await sync(); } } };
  const t0 = performance.now();
  await frame(75); // 75 kare × 8 adım = 600 adım
  row.t600 = await stats(inst);
  const snap = new Float32Array(await renderer.getArrayBufferAsync(inst._state().buf.value));
  await frame(38); // ~904. adım
  const snap2 = new Float32Array(await renderer.getArrayBufferAsync(inst._state().buf.value));
  let dsum = 0;
  for (let i = 1; i < snap.length; i += 4) dsum += Math.abs(snap2[i] - snap[i]);
  row.dB600_900 = +(dsum / (snap.length / 4)).toExponential(3);
  await frame(225); // 2400 adım
  row.t2400 = await stats(inst);
  // tohumu kes
  inst.setParams({ ...params, desen, otonom: false }, new Set(['otonom']));
  const series = [];
  for (let s = 1; s <= 12; s++) {
    await frame(60);
    if ([1, 2, 3, 4, 6, 9, 12].includes(s)) series.push({ s, ...(await stats(inst)) });
  }
  row.sonum = series;
  row.ms = Math.round(performance.now() - t0);
  rows.push(row);
  scene.remove(...inst.objects);
  inst.dispose();
}
window.lab = { ready: Promise.resolve({ rows }) };
document.title = 'rd bitti';
