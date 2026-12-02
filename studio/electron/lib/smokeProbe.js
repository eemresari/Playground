// smokeProbe.js — `--smoke` genişletilmiş raporu (F9 T41; K75–K79). Saf parça (Electron'suz → Vitest ile test edilir):
// kontrol penceresinde webContents.executeJavaScript ile koşan sonda betiğini üretir ve sonucu ana süreç ölçümleriyle
// (startUrl, netRequests, elapsedMs) birleştirip `ok` kararını verir. Test kancası DEĞİLDİR: yalnız standart web API'leri
// (navigator.gpu, canPlayType, fetch, requestAnimationFrame) kullanır; sayfadaki uygulama durumuna dokunmaz (K18).

/**
 * Sondanın yoklayacağı yollar (origin'e göreli, '/' önekiz). Sabit değil: platform config'ten türer.
 * @param {{ models: { wasmPath: string, [k: string]: any }, assets: { decoders: { dracoDir: string }, protocol: { scheme: string, host: string } } }} appConfig
 * @param {{ probe: { wasmFile: string, dracoFile: string, modelKey: string, invalidAssetId: string } }} smoke shell.smoke
 */
export function probePaths(appConfig, smoke) {
  const p = smoke.probe;
  const model = appConfig.models[p.modelKey]?.path;
  if (!model) throw new Error(`smoke: models.${p.modelKey}.path yok`);
  const assets = appConfig.assets.protocol;
  return {
    wasm: `${appConfig.models.wasmPath}/${p.wasmFile}`,
    model,
    draco: `${appConfig.assets.decoders.dracoDir}/${p.dracoFile}`,
    varlik: `${assets.scheme}://${assets.host}/${p.invalidAssetId}`,
  };
}

/**
 * Sonda betiği. Sonuç (JSON'lanabilir): { href, webgpu, h264, fps, frames, fetches: { wasm, model, draco, varlik } }
 * Her fetch: { url, status (ağ hatasında 0), type, error? }. Betik dışarıdan veri almaz; spec JSON olarak gömülür.
 * @param {{ paths: ReturnType<typeof probePaths>, h264Type: string, fpsWindowMs: number }} spec
 */
export function probeScript({ paths, h264Type, fpsWindowMs }) {
  return `(async () => {
  const spec = ${JSON.stringify({ paths, h264Type, fpsWindowMs })};
  const out = { href: location.href, webgpu: false, h264: '', fps: 0, frames: 0, fetches: {} };
  try {
    out.webgpu = Boolean(navigator.gpu && (await navigator.gpu.requestAdapter()));
  } catch (e) {
    out.webgpuError = String(e && e.message || e);
  }
  try {
    out.h264 = document.createElement('video').canPlayType(spec.h264Type);
  } catch (e) {
    out.h264 = '';
  }
  const get = async (key, url) => {
    const r = { url, status: 0, type: '' };
    try {
      const res = await fetch(url);
      r.status = res.status;
      r.type = res.headers.get('content-type') || '';
      if (res.body) await res.body.cancel();
    } catch (e) {
      r.error = String(e && e.message || e);
    }
    out.fetches[key] = r;
  };
  const base = location.origin + '/';
  await get('wasm', base + spec.paths.wasm);
  await get('model', base + spec.paths.model);
  await get('draco', base + spec.paths.draco);
  await get('varlik', spec.paths.varlik);
  await new Promise((done) => {
    let t0 = 0;
    const tick = (now) => {
      if (!t0) t0 = now;
      else out.frames += 1;
      if (now - t0 >= spec.fpsWindowMs) {
        out.fps = (out.frames * 1000) / (now - t0);
        return done();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  return out;
})()`;
}

const round = (n, d = 1) => (Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : 0);

/**
 * Sonda sonucu + ana süreç ölçümlerinden rapor ve `ok` kararı. `probe` null/eksikse (hazır olmadı, zaman aşımı) ilgili
 * denetimler düşer. `failed`: geçmeyen denetim adları (ok = failed boş).
 * @param {object} p
 * @param {object|null} p.probe probeScript sonucu
 * @param {boolean} p.ready uygulama hazır oldu mu (dataset.studioReady)
 * @param {boolean} [p.timedOut] zaman aşımı üst sınırı aşıldı
 * @param {string} p.startUrl ana sürecin başlangıç URL'si
 * @param {string} p.appOrigin 'studio://app'
 * @param {number} p.netRequests studio:// ve varlik:// dışı (yerel şemalar hariç) istek sayısı
 * @param {Record<string, number>} [p.netSchemes] şema → istek sayısı (tanı)
 * @param {number} p.elapsedMs
 * @param {boolean} [p.packaged]
 * @param {{ fpsMin: number, probe: { wasmType: string, h264Ok: string[] } }} p.smoke shell.smoke
 * @param {ReturnType<typeof probePaths>} p.paths
 */
export function buildReport({ probe, ready, timedOut = false, startUrl, appOrigin, netRequests, netSchemes = {}, elapsedMs, packaged = false, smoke, paths }) {
  const f = probe?.fetches ?? {};
  const failed = [];
  const check = (name, cond) => {
    if (!cond) failed.push(name);
  };
  const fetched = (r) => (r ? { url: r.url, status: r.status, type: r.type, ...(r.error ? { error: r.error } : {}) } : null);

  check('timeout', !timedOut);
  check('ready', ready);
  check('webgpu', probe?.webgpu === true);
  check('h264', smoke.probe.h264Ok.includes(probe?.h264));
  check('wasm', f.wasm?.status === 200 && (f.wasm?.type ?? '').toLowerCase().startsWith(smoke.probe.wasmType));
  check('model', f.model?.status === 200);
  check('draco', f.draco?.status === 200);
  check('varlik', f.varlik?.status >= 400 && f.varlik?.status < 500); // 0 = ağ hatası (protokol kayıtsız) → düşer
  check('startUrl', typeof startUrl === 'string' && startUrl.startsWith(`${appOrigin}/`));
  // fps bilgi amaçlıdır (K77): eşik altı ok'u düşürmez, `warnings: ['fps']` olarak raporlanır (sonda yoksa zaten başka kontroller düşer)
  const warnings = [];
  if (probe && (probe.fps ?? 0) < smoke.fpsMin) warnings.push('fps');
  check('netRequests', netRequests === 0);

  return {
    ok: failed.length === 0,
    failed,
    warnings,
    ready,
    timedOut,
    packaged,
    startUrl,
    href: probe?.href ?? null,
    webgpu: probe?.webgpu === true,
    h264: probe?.h264 ?? '',
    wasm: fetched(f.wasm),
    model: fetched(f.model),
    draco: fetched(f.draco),
    varlik: fetched(f.varlik),
    fps: round(probe?.fps ?? 0),
    fpsMin: smoke.fpsMin,
    netRequests,
    netSchemes,
    paths,
    elapsedMs: Math.round(elapsedMs),
  };
}

/** stdout satırı: tam bir `[smoke] {json}` (tek satır; JSON.stringify satır sonu üretmez). */
export function formatReport(report, prefix = '[smoke] ') {
  return `${prefix}${JSON.stringify(report)}`;
}

/**
 * onBeforeRequest sayacı: studio://, varlik:// ve yerel şemalar (data:, blob:, …) dışındaki her istek `netRequests`.
 * @param {string[]} ownSchemes ['studio:', 'varlik:']
 * @param {string[]} localSchemes
 */
export function createNetCounter(ownSchemes, localSchemes) {
  const schemes = {};
  let external = 0;
  return {
    add(url) {
      let proto;
      try {
        proto = new URL(url).protocol;
      } catch {
        proto = 'invalid:';
      }
      schemes[proto] = (schemes[proto] ?? 0) + 1;
      if (!ownSchemes.includes(proto) && !localSchemes.includes(proto)) external += 1;
    },
    get external() {
      return external;
    },
    get schemes() {
      return { ...schemes };
    },
  };
}
