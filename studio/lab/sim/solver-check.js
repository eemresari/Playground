// lab/sim/solver-check.js: sivi/solver.js doğrulaması (S1a). Sürücü: solver-check.mjs. Sonuç window.check.
import * as THREE from 'three/webgpu';
import { vec4, uv } from 'three/tsl';
import { createSolver } from '../../src/operators/sivi/solver.js';
import { siviConfig as C } from '../../src/operators/sivi/config.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
await renderer.init();
renderer.setSize(640, 360, false);
const device = renderer.backend.device;
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);

async function stats(sol) {
  const buf = new Float32Array(await renderer.getArrayBufferAsync(sol.dye.value));
  const vel = new Float32Array(await renderer.getArrayBufferAsync(sol.velocity.value));
  let sum = 0, mx = 0, nan = 0, vmax = 0;
  for (let i = 0; i < buf.length; i++) { const v = buf[i]; if (!Number.isFinite(v)) nan++; else { if (i % 4 !== 3) { sum += v; mx = Math.max(mx, v); } } }
  for (let i = 0; i < vel.length; i++) { const v = vel[i]; if (!Number.isFinite(v)) nan++; else vmax = Math.max(vmax, Math.abs(v)); }
  return { sum: +sum.toFixed(2), max: +mx.toFixed(5), vmax: +vmax.toFixed(1), nan };
}

async function run(W, H, J) {
  const cfg = { ...C, jacobi: J };
  const sol = createSolver({ gridW: W, gridH: H, aspect: 16 / 9 }, cfg);
  // sunum: dyeNode fragment'ta derlensin
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = vec4(sol.dyeNode(uv()), 1);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  const out = { W, H, J };
  const body = new Float32Array(W * H * 2);
  for (let y = H * 0.3; y < H * 0.7; y++) for (let x = W * 0.6; x < W * 0.65; x++) { const i = (Math.floor(y) * W + Math.floor(x)) * 2; body[i] = 0.5; body[i + 1] = 0.2; }
  // 60 kare splat
  for (let i = 0; i < 60; i++) {
    const t = i / 60;
    sol.step(renderer, 1 / 60, [{ x: 0.5 + 0.25 * Math.cos(t * 6), y: 0.5 + 0.25 * Math.sin(t * 6), dx: -Math.sin(t * 6) * 0.02, dy: Math.cos(t * 6) * 0.02, r: 1, g: 0.4, b: 0.1, radius: C.splatRadius }]);
    renderer.render(scene, camera);
  }
  out.afterSplat = await stats(sol);
  // beden alanı: renk ve kuvvet
  sol.u.bodyColor.value.set(0.2, 0.6, 1);
  sol.setBodyField(body);
  for (let i = 0; i < 10; i++) sol.step(renderer, 1 / 60, []);
  out.withBody = await stats(sol);
  sol.setBodyField(null);
  // splat kes: 5 s (300 adım) en kötü durum parlaklık yok, ham dye
  for (let i = 0; i < 300; i++) sol.step(renderer, 1 / 60, []);
  out.after5s = await stats(sol);
  out.ok = out.afterSplat.sum > 0 && out.afterSplat.nan === 0 && out.withBody.nan === 0 && out.after5s.nan === 0 && out.after5s.max < 1 / 255;
  // süre: 120 kare GPU-senkron
  const ts = [];
  for (let i = 0; i < 120; i++) {
    const t0 = performance.now();
    sol.step(renderer, 1 / 60, [{ x: 0.5, y: 0.5, dx: 0.01, dy: 0.01, r: 1, g: 1, b: 1, radius: C.splatRadius }]);
    renderer.render(scene, camera);
    await device.queue.onSubmittedWorkDone();
    ts.push(performance.now() - t0);
  }
  ts.sort((a, b) => a - b);
  out.ms = +ts[60].toFixed(2);
  // reset
  sol.reset(); sol.step(renderer, 1 / 60, []);
  out.afterReset = await stats(sol);
  // 20 dt'lik büyük adım (maxDt kırpma) → NaN yok
  sol.step(renderer, 5, [{ x: 0.5, y: 0.5, dx: 1, dy: 1, r: 1, g: 1, b: 1, radius: C.splatRadius }]);
  out.hugeDt = await stats(sol);
  m.dispose();
  return out;
}

const errs = [];
for (const k of ['error', 'warn']) { const o = console[k].bind(console); console[k] = (...a) => { errs.push(`${k}: ${a.map(String).join(' ')}`.slice(0, 240)); o(...a); }; }
window.check = (async () => {
  const runs = [];
  for (const [W, H, J] of [[256, 144, 20], [512, 288, 40], [128, 72, 20]]) runs.push(await run(W, H, J));
  return { runs, errs: [...new Set(errs)].slice(0, 8) };
})().catch((e) => ({ fatal: String(e?.stack ?? e).slice(0, 800), errs }));
