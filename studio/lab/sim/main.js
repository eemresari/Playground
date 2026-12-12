// lab/sim/main.js: F13d G0b. Simülasyon operatörleri (akışkan, Gray-Scott, boids, curl parçacık) için WebGPU compute ölçümü.
// Uygulamaya girmez (build girdisi değil). Sonuç `window.lab.ready` (JSON). Sürücü: lab/sim/run.mjs. Rapor: lab/sim/OLCUM.md.
// ms: her kare sonunda `device.queue.onSubmittedWorkDone()` beklenir → vsync'ten bağımsız gerçek GPU kare süresi (medyan, 4 s).
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, instancedArray, instanceIndex, uniform, float, vec2, vec3, vec4, uvec2, ivec2, uv, length, dot, max, min, mix, clamp,
  floor, exp, sin, cos, hash, texture, textureStore, textureLoad, mx_noise_float, smoothstep,
} from 'three/tsl';

const W_CV = 640;
const H_CV = 360;
const SECS = 4;
const only = new URLSearchParams(location.search).get('only');
const onlyRe = only ? new RegExp(only) : null;

// --- konsol hatası yakalama (senaryo başına) ---
let errs = [];
for (const k of ['error', 'warn']) {
  const orig = console[k].bind(console);
  console[k] = (...a) => { errs.push(`${k}: ${a.map(String).join(' ')}`.slice(0, 260)); orig(...a); };
}
addEventListener('error', (e) => errs.push(`error: ${e.message}`.slice(0, 260)));
addEventListener('unhandledrejection', (e) => errs.push(`rejection: ${e.reason}`.slice(0, 260)));

const canvas = document.getElementById('c');
canvas.width = W_CV;
canvas.height = H_CV;
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
await renderer.init();
renderer.setPixelRatio(1);
renderer.setSize(W_CV, H_CV, false);
renderer.setClearColor(0x000000, 1);
const device = renderer.backend.device;
const features = [...device.features].filter((f) => /float|filter/.test(f));
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const sync = () => device.queue.onSubmittedWorkDone();
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const r2 = (v) => Math.round(v * 100) / 100;

const probeRT = new THREE.RenderTarget(64, 36, { type: THREE.UnsignedByteType });

/** Sahneyi küçük RT'ye çizip ortalama ve maksimum parlaklığı okur (siyah mı, bir şey çiziliyor mu). */
async function probe(scene) {
  renderer.setRenderTarget(probeRT);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  const px = await renderer.readRenderTargetPixelsAsync(probeRT, 0, 0, 64, 36);
  let sum = 0;
  let mx = 0;
  for (let i = 0; i < px.length; i += 4) { const l = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += l; mx = Math.max(mx, l); }
  return { mean: r2(sum / (px.length / 4)), max: mx };
}

/** 4 s GPU-senkron ölçüm: kare başı süre medyanı. */
async function measure(scene, frameFn, secs = SECS) {
  const draw = (i) => { frameFn(i); renderer.render(scene, camera); };
  for (let i = 0; i < 12; i++) { draw(i); await sync(); }
  const dts = [];
  const end = performance.now() + secs * 1000;
  let i = 12;
  while (performance.now() < end) {
    const t0 = performance.now();
    draw(i++);
    await sync();
    dts.push(performance.now() - t0);
  }
  const ms = median(dts);
  const sorted = [...dts].sort((a, b) => a - b);
  return { ms: r2(ms), fps: r2(1000 / ms), p95: r2(sorted[Math.floor(sorted.length * 0.95)]), n: dts.length };
}

/** rAF tabanlı (vsync'li) fps: tavan 60 mu görmek için. */
function rafFps(scene, frameFn, secs = SECS) {
  return new Promise((resolve) => {
    const ts = [];
    let i = 0;
    const tick = (t) => {
      frameFn(i++);
      renderer.render(scene, camera);
      ts.push(t);
      if (t - ts[0] < secs * 1000) requestAnimationFrame(tick);
      else { const d = ts.slice(1).map((v, k) => v - ts[k]); resolve({ rafMs: r2(median(d)), rafFps: r2(1000 / median(d)) }); }
    };
    requestAnimationFrame(tick);
  });
}

const fsQuad = (material) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material); m.frustumCulled = false; return m; };
const placed = (place) => { const g = new THREE.Group(); g.position.set(place.x, place.y, 0); g.scale.set(place.s, place.s, 1); return g; };
const WG = [64];

/** Kenara kıstırılmış tamsayı koordinatlı okuma + bilineer örnekleme yardımcıları (W×H düz tampon). */
function grid(W, H) {
  const idxOf = () => { const idx = instanceIndex.toInt(); const y = idx.div(W); const x = idx.sub(y.mul(W)); return { idx, x, y }; };
  const at = (x, y) => clamp(y, 0, H - 1).mul(W).add(clamp(x, 0, W - 1));
  const fetch = (buf, x, y) => buf.element(at(x, y));
  /** p: hücre birimi, merkez (i+0.5). */
  const bil = (buf, p) => {
    const q = p.sub(0.5);
    const i0 = floor(q);
    const f = q.sub(i0);
    const ix = i0.x.toInt();
    const iy = i0.y.toInt();
    return mix(mix(fetch(buf, ix, iy), fetch(buf, ix.add(1), iy), f.x), mix(fetch(buf, ix, iy.add(1)), fetch(buf, ix.add(1), iy.add(1)), f.x), f.y);
  };
  return { idxOf, at, fetch, bil };
}

// =====================================================================================================================
// (d) ızgara sonucunu ekrana çizme: A tampon, B StorageTexture, H melez (tampon sim + doku sunum)
// =====================================================================================================================
function makeD(kind, W, H) {
  const N = W * H;
  const g = grid(W, H);
  const mkTex = (type) => { const t = new THREE.StorageTexture(W, H); t.type = type; t.format = THREE.RGBAFormat; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; return t; };
  let side; // iki "yan" (ping-pong): {read(x,y), write(x,y,v), sample(uv)}
  let present = null;
  if (kind === 'A-near' || kind === 'A-bil' || kind === 'H-half') {
    const b = [instancedArray(N, 'vec4'), instancedArray(N, 'vec4')];
    const texD = kind === 'H-half' ? mkTex(THREE.HalfFloatType) : null;
    side = b.map((buf) => ({
      read: (x, y) => g.fetch(buf, x, y),
      write: (x, y, v) => { buf.element(y.mul(W).add(x)).assign(v); },
      sample: (u) => {
        if (kind === 'H-half') return texture(texD, u);
        if (kind === 'A-near') return buf.element(floor(u.y.mul(H)).toInt().mul(W).add(floor(u.x.mul(W)).toInt()));
        return g.bil(buf, u.mul(vec2(W, H)));
      },
    }));
    if (texD) {
      present = b.map((buf) => Fn(() => {
        const { idx, x, y } = g.idxOf();
        textureStore(texD, uvec2(x, y), buf.element(idx)).toWriteOnly();
      })().compute(N, WG));
    }
  } else {
    const t = [0, 1].map(() => mkTex(kind === 'B-float' ? THREE.FloatType : THREE.HalfFloatType));
    side = t.map((tex) => ({
      read: (x, y) => textureLoad(tex, ivec2(clamp(x, 0, W - 1), clamp(y, 0, H - 1))),
      write: (x, y, v) => { textureStore(tex, uvec2(x, y), v).toWriteOnly(); },
      sample: (u) => texture(tex, u),
    }));
  }
  const step = [0, 1].map((s) => Fn(() => {
    const { x, y } = g.idxOf();
    const src = side[s];
    const dst = side[1 - s];
    const c = src.read(x, y);
    const avg = src.read(x.sub(1), y).add(src.read(x.add(1), y)).add(src.read(x, y.sub(1))).add(src.read(x, y.add(1))).mul(0.25);
    dst.write(x, y, mix(c, avg, 0.5).add(vec4(0.001, 0.001, 0.001, 0)));
  })().compute(N, WG));
  const pattern = Fn(() => { // yan 0'a bilinen desen: (x/W, y/H, 0.5, 1) hücre merkezleri
    const { x, y } = g.idxOf();
    side[0].write(x, y, vec4(x.toFloat().add(0.5).div(W), y.toFloat().add(0.5).div(H), 0.5, 1));
  })().compute(N, WG);
  const meshes = side.map((s) => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec4(s.sample(uv()).xyz, 1); return fsQuad(m); });
  const root = new THREE.Group();
  meshes.forEach((m) => root.add(m));
  const frame = (i) => {
    const par = i & 1;
    renderer.compute(step[par]);
    if (present) renderer.compute(present[1 - par]);
    meshes[0].visible = par === 1;
    meshes[1].visible = par === 0;
  };
  return { root, frame, pattern, meshes, present, kindInfo: { N } };
}

// =====================================================================================================================
// (e) akışkan: advect(+boya) + diverjans + J×Jacobi + gradyan çıkarma
// =====================================================================================================================
function makeFluid(W, H, J, place) {
  const N = W * H;
  const g = grid(W, H);
  const velA = instancedArray(N, 'vec4');
  const velB = instancedArray(N, 'vec4');
  const dye = [instancedArray(N, 'vec4'), instancedArray(N, 'vec4')];
  const pr = [instancedArray(N, 'float'), instancedArray(N, 'float')];
  const divB = instancedArray(N, 'float');
  const uDt = uniform(1 / 60);
  const uPos = uniform(new THREE.Vector2(W / 2, H / 2));
  const uForce = uniform(new THREE.Vector2(0, 0));
  const uCol = uniform(new THREE.Vector3(1, 0.4, 0.1));
  const R2 = (W * 0.04) ** 2;

  const advect = [0, 1].map((par) => Fn(() => {
    const { idx, x, y } = g.idxOf();
    const c = vec2(x.toFloat().add(0.5), y.toFloat().add(0.5));
    const v = velA.element(idx).xy;
    const back = c.sub(v.mul(uDt));
    const d = c.sub(uPos);
    const gau = exp(dot(d, d).div(-R2));
    const nv = g.bil(velA, back).xy.mul(0.999).add(uForce.mul(gau));
    velB.element(idx).assign(vec4(nv, 0, 0));
    const nd = g.bil(dye[par], back).mul(0.996).add(vec4(uCol.mul(gau), gau));
    dye[1 - par].element(idx).assign(nd);
  })().compute(N, WG));
  const diverge = Fn(() => {
    const { idx, x, y } = g.idxOf();
    const dv = g.fetch(velB, x.add(1), y).x.sub(g.fetch(velB, x.sub(1), y).x).add(g.fetch(velB, x, y.add(1)).y).sub(g.fetch(velB, x, y.sub(1)).y);
    divB.element(idx).assign(dv.mul(0.5));
  })().compute(N, WG);
  const jacobi = (src, dst) => Fn(() => {
    const { idx, x, y } = g.idxOf();
    const s = g.fetch(src, x.sub(1), y).add(g.fetch(src, x.add(1), y)).add(g.fetch(src, x, y.sub(1))).add(g.fetch(src, x, y.add(1)));
    dst.element(idx).assign(s.sub(divB.element(idx)).mul(0.25));
  })().compute(N, WG);
  const jac = [jacobi(pr[0], pr[1]), jacobi(pr[1], pr[0])];
  const gradient = Fn(() => {
    const { idx, x, y } = g.idxOf();
    const gp = vec2(g.fetch(pr[0], x.add(1), y).sub(g.fetch(pr[0], x.sub(1), y)), g.fetch(pr[0], x, y.add(1)).sub(g.fetch(pr[0], x, y.sub(1)))).mul(0.5);
    velA.element(idx).assign(vec4(velB.element(idx).xy.sub(gp), 0, 0));
  })().compute(N, WG);

  const root = placed(place);
  const meshes = dye.map((d) => {
    const m = new THREE.MeshBasicNodeMaterial();
    const p = uv().mul(vec2(W, H));
    const col = g.bil(d, p);
    const sp = length(g.bil(velA, p).xy).mul(0.02);
    m.colorNode = vec4(col.xyz.add(vec3(0, sp.mul(0.3), sp)), 1);
    const q = fsQuad(m);
    root.add(q);
    return q;
  });
  const frame = (i) => {
    const par = i & 1;
    const t = i / 60;
    uPos.value.set(W * (0.5 + 0.3 * Math.cos(t * 2)), H * (0.5 + 0.3 * Math.sin(t * 3)));
    uForce.value.set(-Math.sin(t * 2) * 400, Math.cos(t * 3) * 400);
    renderer.compute(advect[par]);
    renderer.compute(diverge);
    for (let j = 0; j < J; j += 2) { renderer.compute(jac[0]); renderer.compute(jac[1]); }
    renderer.compute(gradient);
    meshes[0].visible = par === 1; // par=0 → boya dye[1]'e yazıldı
    meshes[1].visible = par === 0;
  };
  // meshes[k] dye[k]'yı gösterir; par=0 advect dye[0]→dye[1] yazar → dye[1] (mesh 1) görünür
  return { root, frame, passes: 2 + J + 1 };
}

// =====================================================================================================================
// Gray-Scott
// =====================================================================================================================
function makeGS(S, steps, place) {
  const N = S * S;
  const g = grid(S, S);
  const bufs = [instancedArray(N, 'vec4'), instancedArray(N, 'vec4')];
  const arr = bufs[0].value.array;
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < N; i++) { arr[i * 4] = 1; arr[i * 4 + 1] = 0; }
  for (let b = 0; b < 40; b++) {
    const cx = Math.floor(rnd() * S);
    const cy = Math.floor(rnd() * S);
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = (cx + dx + S) % S;
      const y = (cy + dy + S) % S;
      arr[(y * S + x) * 4] = 0.5;
      arr[(y * S + x) * 4 + 1] = 0.25;
    }
  }
  const stepNode = (src, dst) => Fn(() => {
    const { idx, x, y } = g.idxOf();
    const c = src.element(idx);
    const lap = g.fetch(src, x.sub(1), y).add(g.fetch(src, x.add(1), y)).add(g.fetch(src, x, y.sub(1))).add(g.fetch(src, x, y.add(1))).sub(c.mul(4));
    const u = c.x;
    const v = c.y;
    const uvv = u.mul(v).mul(v);
    const nu = u.add(lap.x.mul(0.2097).sub(uvv).add(float(0.037).mul(float(1).sub(u))));
    const nv = v.add(lap.y.mul(0.105).add(uvv).sub(float(0.097).mul(v)));
    dst.element(idx).assign(vec4(clamp(nu, 0, 1), clamp(nv, 0, 1), 0, 1));
  })().compute(N, WG);
  const nodes = [stepNode(bufs[0], bufs[1]), stepNode(bufs[1], bufs[0])];
  const m = new THREE.MeshBasicNodeMaterial();
  const v = g.bil(bufs[0], uv().mul(S)).y;
  m.colorNode = vec4(v.mul(2.5), v.mul(1.5), v.mul(0.8), 1);
  const root = placed(place);
  root.add(fsQuad(m));
  const frame = () => { for (let k = 0; k < steps; k += 2) { renderer.compute(nodes[0]); renderer.compute(nodes[1]); } };
  return { root, frame };
}

// =====================================================================================================================
// Boids O(N²)
// =====================================================================================================================
function makeBoids(N, place) {
  const bufs = [instancedArray(N, 'vec4'), instancedArray(N, 'vec4')];
  const arr = bufs[0].value.array;
  for (let i = 0; i < N; i++) {
    arr[i * 4] = Math.random() * 2 - 1;
    arr[i * 4 + 1] = Math.random() * 2 - 1;
    const a = Math.random() * 6.283;
    arr[i * 4 + 2] = Math.cos(a) * 0.2;
    arr[i * 4 + 3] = Math.sin(a) * 0.2;
  }
  const uDt = uniform(1 / 60);
  const RAD2 = 0.12 * 0.12;
  const stepNode = (src, dst) => Fn(() => {
    const me = src.element(instanceIndex);
    const p = me.xy;
    const v = me.zw;
    const sep = vec2(0, 0).toVar();
    const ali = vec2(0, 0).toVar();
    const coh = vec2(0, 0).toVar();
    const n = float(0).toVar();
    Loop(N, ({ i }) => {
      const o = src.element(i);
      const d = o.xy.sub(p);
      const d2 = dot(d, d);
      If(d2.lessThan(RAD2).and(d2.greaterThan(1e-9)), () => {
        ali.addAssign(o.zw);
        coh.addAssign(d);
        sep.subAssign(d.div(d2.add(1e-4)));
        n.addAssign(1);
      });
    });
    const acc = vec2(0, 0).toVar();
    If(n.greaterThan(0), () => {
      acc.assign(ali.div(n).sub(v).mul(2).add(coh.div(n).mul(1.5)).add(sep.mul(0.004)));
    });
    const nv = v.add(acc.mul(uDt)).toVar();
    const sp = max(length(nv), 1e-4);
    nv.assign(nv.mul(clamp(sp, 0.1, 0.35).div(sp)));
    const np = p.add(nv.mul(uDt)).toVar();
    np.assign(np.add(1).sub(floor(np.add(1).mul(0.5)).mul(2)).sub(1)); // [-1,1) sarma
    dst.element(instanceIndex).assign(vec4(np, nv));
  })().compute(N, WG);
  const nodes = [stepNode(bufs[0], bufs[1]), stepNode(bufs[1], bufs[0])];
  const root = placed(place);
  const sprites = bufs.map((b) => {
    const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    const a = b.toAttribute();
    mat.positionNode = vec3(a.x, a.y, 0);
    mat.scaleNode = float(0.012);
    mat.colorNode = vec3(0.6, 0.9, 1);
    mat.opacityNode = float(0.7).mul(float(1).sub(smoothstep(0, 0.5, length(uv().sub(0.5)))));
    const s = new THREE.Sprite(mat);
    s.count = N;
    s.frustumCulled = false;
    root.add(s);
    return s;
  });
  const frame = (i) => {
    const par = i & 1;
    renderer.compute(nodes[par]);
    sprites[0].visible = par === 1;
    sprites[1].visible = par === 0;
  };
  return { root, frame };
}

// =====================================================================================================================
// Curl-noise parçacık (sprite, toplamsal)
// =====================================================================================================================
function makeCurl(N, place) {
  const buf = instancedArray(N, 'vec4'); // xy konum, z yaş, w tohum
  const arr = buf.value.array;
  for (let i = 0; i < N; i++) {
    arr[i * 4] = Math.random() * 2 - 1;
    arr[i * 4 + 1] = Math.random() * 2 - 1;
    arr[i * 4 + 2] = Math.random();
    arr[i * 4 + 3] = Math.random();
  }
  const uDt = uniform(1 / 60);
  const uTime = uniform(0);
  const EPS = 0.01;
  const sim = Fn(() => {
    const e = buf.element(instanceIndex);
    const pos = e.xy.toVar();
    const age = e.z.add(uDt.mul(0.25)).toVar();
    const q = vec3(pos.mul(1.8), uTime.mul(0.3));
    const n0 = mx_noise_float(q);
    const nx = mx_noise_float(q.add(vec3(EPS, 0, 0)));
    const ny = mx_noise_float(q.add(vec3(0, EPS, 0)));
    const curl = vec2(ny.sub(n0), n0.sub(nx)).div(EPS);
    pos.addAssign(curl.mul(uDt).mul(0.25));
    If(age.greaterThan(1), () => {
      age.assign(0);
      const sd = e.w.add(uTime);
      pos.assign(vec2(hash(instanceIndex.toFloat().add(sd)).mul(2).sub(1), hash(instanceIndex.toFloat().add(sd).add(17.3)).mul(2).sub(1)));
    });
    buf.element(instanceIndex).assign(vec4(pos, age, e.w));
  })().compute(N, WG);
  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
  const a = buf.toAttribute();
  mat.positionNode = vec3(a.x, a.y, 0);
  mat.scaleNode = float(0.01);
  mat.colorNode = vec3(1, 0.6, 0.3);
  mat.opacityNode = float(0.25).mul(float(1).sub(smoothstep(0, 0.5, length(uv().sub(0.5))))).mul(float(1).sub(a.z));
  const s = new THREE.Sprite(mat);
  s.count = N;
  s.frustumCulled = false;
  const root = placed(place);
  root.add(s);
  const frame = (i) => { uTime.value = i / 60; renderer.compute(sim); };
  return { root, frame };
}

// =====================================================================================================================
// Koşucu
// =====================================================================================================================
const rows = [];
const pixels = {};
const FULL = { x: 0, y: 0, s: 1 };
const Q = (k) => ({ x: k & 1 ? 0.5 : -0.5, y: k & 2 ? -0.5 : 0.5, s: 0.5 });

async function runScenario(id, size, build, opts = {}) {
  if (onlyRe && !onlyRe.test(id)) return;
  errs = [];
  const scene = new THREE.Scene();
  const row = { id, size };
  try {
    const sc = build();
    scene.add(sc.root);
    Object.assign(row, await measure(scene, sc.frame));
    Object.assign(row, { lum: await probe(scene) });
    if (opts.raf) Object.assign(row, await rafFps(scene, sc.frame));
    if (sc.root.traverse) sc.root.traverse((o) => { o.material?.dispose?.(); }); // geometri dispose EDİLMEZ: Sprite geometrisi three'de paylaşımlı
  } catch (e) {
    row.exception = String(e.message ?? e).slice(0, 200);
    row.ms = 'EXC';
    row.fps = '-';
  }
  row.extra = `lum=${row.lum ? row.lum.mean + '/' + row.lum.max : '-'}${row.rafFps ? ` raf=${row.rafFps}fps(${row.rafMs}ms)` : ''}${row.p95 ? ` p95=${row.p95}` : ''}${row.exception ? ' ' + row.exception : ''}`;
  row.errs = [...new Set(errs)].slice(0, 3);
  rows.push(row);
}

async function patternCheck(kind, W, H) {
  if (onlyRe && !onlyRe.test(`d-${kind}`)) return;
  errs = [];
  const out = { kind, size: `${W}x${H}` };
  try {
    const sc = makeD(kind, W, H);
    const scene = new THREE.Scene();
    scene.add(sc.root);
    renderer.compute(sc.pattern);
    if (sc.present) renderer.compute(sc.present[0]);
    sc.meshes[0].visible = true;
    sc.meshes[1].visible = false;
    renderer.setRenderTarget(probeRT);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const px = await renderer.readRenderTargetPixelsAsync(probeRT, 0, 0, 64, 36);
    const at = (x, y) => { const o = (y * 64 + x) * 4; return [px[o], px[o + 1], px[o + 2]]; };
    // beklenen R = (x+.5)/64*255, G = (y+.5)/36*255 (ya da ters y), B = 127
    const probes = [[8, 4], [32, 18], [56, 30]].map(([x, y]) => ({ x, y, got: at(x, y), expR: Math.round(((x + 0.5) / 64) * 255), expG: Math.round(((y + 0.5) / 36) * 255) }));
    out.probes = probes;
    out.ok = probes.every((p) => Math.abs(p.got[0] - p.expR) < 10 && (Math.abs(p.got[1] - p.expG) < 10 || Math.abs(p.got[1] - (255 - p.expG)) < 10) && Math.abs(p.got[2] - 127) < 10);
    out.yFlipped = probes.every((p) => Math.abs(p.got[1] - (255 - p.expG)) < 10) && !probes.every((p) => Math.abs(p.got[1] - p.expG) < 10);
  } catch (e) { out.exception = String(e.message ?? e).slice(0, 200); }
  out.errs = [...new Set(errs)].slice(0, 3);
  pixels[`${kind}_${W}x${H}`] = out;
}

window.lab = {};
window.lab.ready = (async () => {
  const meta = { features, adapter: String(renderer.backend?.adapter?.info?.description ?? renderer.backend?.adapter?.info?.device ?? '?') };
  // taban: boş sahne
  await runScenario('taban-bos', '-', () => ({ root: new THREE.Group(), frame: () => {} }), { raf: true });

  // (d)
  for (const [W, H] of [[256, 144], [1024, 576]]) {
    for (const kind of ['A-near', 'A-bil', 'B-half', 'B-float', 'H-half']) {
      await patternCheck(kind, W, H);
      await runScenario(`d-${kind}`, `${W}x${H}`, () => makeD(kind, W, H));
    }
  }
  // (e) akışkan
  for (const [W, H] of [[128, 72], [256, 144], [384, 216], [512, 288], [768, 432], [1024, 576]]) await runScenario('akiskan-J20', `${W}x${H}`, () => makeFluid(W, H, 20, FULL));
  await runScenario('akiskan-J10', '256x144', () => makeFluid(256, 144, 10, FULL));
  await runScenario('akiskan-J40', '256x144', () => makeFluid(256, 144, 40, FULL));
  // Gray-Scott
  await runScenario('graySc-8adim', '256x256', () => makeGS(256, 8, FULL));
  await runScenario('graySc-16adim', '256x256', () => makeGS(256, 16, FULL));
  await runScenario('graySc-32adim', '256x256', () => makeGS(256, 32, FULL));
  // Boids
  for (const n of [1024, 2048, 4096, 8192, 16384, 32768]) await runScenario('boids', `N=${n}`, () => makeBoids(n, FULL));
  // Curl
  for (const n of [100000, 200000, 400000, 800000, 1600000]) await runScenario('curl', `N=${n}`, () => makeCurl(n, FULL));
  // Bileşik: dört operatör aynı karede
  const combo = (fl, gs, bo, cu) => () => {
    const parts = [makeFluid(fl[0], fl[1], 20, Q(0)), makeGS(256, gs, Q(1)), makeBoids(bo, Q(2)), makeCurl(cu, Q(3))];
    const root = new THREE.Group();
    parts.forEach((p) => root.add(p.root));
    return { root, frame: (i) => parts.forEach((p) => p.frame(i)) };
  };
  await runScenario('kombo-ONERI', 'ak256x144+gs8+b2048+c100k', combo([256, 144], 8, 2048, 100000), { raf: true });
  await runScenario('kombo-AGIR', 'ak384x216+gs16+b4096+c200k', combo([384, 216], 16, 4096, 200000), { raf: true });
  return { meta, rows, pixels };
})().catch((e) => ({ fatal: String(e?.stack ?? e).slice(0, 600), rows, pixels }));
document.getElementById('out').textContent = 'hazır olunca window.lab.ready';
