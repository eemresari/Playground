// faceSource.js: kamera tabanlı yüz koruma kaynağı (ADR-0022, ADR-0006; legacy faceTracker.update + engine #updateFace).
//
// Vision sağlayıcısının (poz-lite yüz noktaları) KAMERA uzayı elipsini kalibrasyonun etkin homografisiyle PROJEKTÖR uzayına
// çevirir ve safety.setFaceSource arayüzünü verir: `current(outAspect)` → { cx, cy, rx, ry, strength } | null (dünya birimi).
// Kaynak yalnız elips + strength döner; kısma sayılarına (dim/dimMin/soft) ve kapatma yoluna erişimi yoktur.
//
// Fail-safe (seçenek B): (1) yüz holdMs sonra da yoksa ve gövde maskesi varsa YEDEK ELİPS gövde sınır kutusundan türetilir;
// (2) vision karesi staleMs boyunca yenilenmezse `stale` true olur (gövde ışığı sıfır, T6a body.js okur), son elips tutulur
// (sönmez) ve tek notify('warn') verilir. Kalibrasyon yoksa HinvEff birim matristir (eski davranış).
//
// Katman: three/DOM/platform içe aktarmaz; her bağımlılık enjekte edilir. Durum makinesi saf (stepFaceState, ellipseToWorld,
// fallbackEllipse) ve Node'da test edilir. Zaman: now() saatiyle ölçülür (varsayılan performance.now, ms).
//
// Enjekte arayüzler (T4/T5 ile sözleşme; faceSource yalnız bunları okur):
//   vision.frame() → null | { id|t|version, width, height }   kare kimliği her yeni kamera karesinde değişir
//   vision.face()  → null | landmarks[]                       poz-lite noktaları (kamera uzayı [0,1]; FACE_IDX 0–10 içerir)
//   calibration.HinvEff → 9'lu dizi (kamera/maske uv → projektör uv; kalibrasyon yoksa birim)
//   faces.ellipseFromLandmarks(landmarks, camAspect, cfg) → null | { cx, cy, rx, ry }  (T5 face.js; maske uv, rx/ry en-boy düzeltilmiş)
//   bbox() → { empty, x0, y0, x1, y1 } (gövde maskesi sınır kutusu, maske uv)

// --- Saf mantık ------------------------------------------------------------------------------------

const ellipseOk = (e) =>
  e != null &&
  Number.isFinite(e.cx) &&
  Number.isFinite(e.cy) &&
  Number.isFinite(e.rx) &&
  Number.isFinite(e.ry) &&
  e.rx > 0 &&
  e.ry > 0;

/** Başlangıç durumu: yüz yok. */
export function initialFaceState() {
  return Object.freeze({ valid: false, cx: 0.5, cy: 0.5, rx: 0, ry: 0, strength: 0, lostAt: -1, kind: 'none' });
}

/**
 * Yedek elips: gövde sınır kutusunun üst bölgesinden (ADR-0022 B1). Merkez x = kutu ortası, y = kutu üstünden
 * `topFrac` × kutu yüksekliği aşağıda; yatay yarıçap = `widthFrac` × kutu genişliği (en-boy düzeltilmiş: × camAspect),
 * dikey yarıçap = yatay × `aspectY`. Kutu boş/geçersizse null.
 * @param {{empty?:boolean,x0:number,y0:number,x1:number,y1:number}|null} bbox maske uv, y aşağı
 * @param {number} camAspect
 * @param {{aspectY:number, fallback:{topFrac:number, widthFrac:number}}} cfg config.safety.vision
 */
export function fallbackEllipse(bbox, camAspect, cfg) {
  if (!bbox || bbox.empty) return null;
  const w = bbox.x1 - bbox.x0;
  const h = bbox.y1 - bbox.y0;
  if (!(w > 0) || !(h > 0) || !(camAspect > 0)) return null;
  const rx = cfg.fallback.widthFrac * w * camAspect;
  const e = {
    cx: (bbox.x0 + bbox.x1) / 2,
    cy: bbox.y0 + cfg.fallback.topFrac * h,
    rx,
    ry: rx * cfg.aspectY,
  };
  return ellipseOk(e) ? e : null;
}

/**
 * Bir adım (kamera uzayı): yumuşatma, tutma, yedek, sönme. Saf: yeni donmuş durum döner.
 * @param {object} prev önceki durum (initialFaceState)
 * @param {{raw:object|null, fallback:object|null, now:number}} input raw: bulunan yüz elipsi; fallback: yedek elips
 * @param {object} cfg config.safety.vision (smooth, holdMs, fadeStep)
 */
export function stepFaceState(prev, { raw, fallback, now }, cfg) {
  const ease = (_from, to) => {
    const a = prev.valid ? cfg.smooth : 1; // ilk elips (ya da sönmüş) anında oturur; geçişte yumuşak
    return {
      cx: prev.cx + (to.cx - prev.cx) * a,
      cy: prev.cy + (to.cy - prev.cy) * a,
      rx: prev.rx + (to.rx - prev.rx) * a,
      ry: prev.ry + (to.ry - prev.ry) * a,
    };
  };
  if (ellipseOk(raw)) {
    return Object.freeze({ ...ease(prev, raw), valid: true, strength: 1, lostAt: -1, kind: 'face' });
  }
  const lostAt = prev.lostAt < 0 ? now : prev.lostAt;
  if (prev.valid && now - lostAt <= cfg.holdMs) {
    return Object.freeze({ ...prev, lostAt }); // tut: aynı elips, aynı strength
  }
  if (ellipseOk(fallback)) {
    return Object.freeze({ ...ease(prev, fallback), valid: true, strength: 1, lostAt, kind: 'fallback' });
  }
  const strength = Math.max(0, prev.strength - cfg.fadeStep); // yüz de gövde de yok: kısma kademeli söner
  return Object.freeze({ ...prev, valid: false, strength, lostAt, kind: strength > 0 ? 'fading' : 'none' });
}

/** 3×3 homografi (satır sıralı) uygular. */
function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w, w };
}

/**
 * Kamera uzayı elips → projektör dünyası (eski #updateFace): merkez + iki eksen noktası H⁻¹ ile taşınır, yarıçaplar
 * noktaların merkeze uzaklığıdır. Dünya: dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı.
 * Nokta projektörün önünde değilse (w ≤ 0) ya da sonuç sonlu değilse null.
 * @param {{cx:number,cy:number,rx:number,ry:number}} e maske uv; rx/ry en-boy düzeltilmiş
 * @param {number} camAspect
 * @param {ArrayLike<number>} hinv HinvEff
 * @param {number} outAspect
 * @returns {{cx:number,cy:number,rx:number,ry:number}|null}
 */
export function ellipseToWorld(e, camAspect, hinv, outAspect, minR = 1e-3) {
  const toWorld = (u, v) => {
    const p = applyH(hinv, u, v);
    return p.w > 0 ? { x: (2 * p.x - 1) * outAspect, y: 1 - 2 * p.y } : null;
  };
  const a = toWorld(e.cx, e.cy);
  const b = toWorld(e.cx + e.rx / camAspect, e.cy);
  const c = toWorld(e.cx, e.cy + e.ry);
  if (!a || !b || !c) return null;
  const out = {
    cx: a.x,
    cy: a.y,
    rx: Math.max(Math.hypot(b.x - a.x, b.y - a.y), minR),
    ry: Math.max(Math.hypot(c.x - a.x, c.y - a.y), minR),
  };
  return ellipseOk(out) ? out : null;
}

// --- Kaynak ----------------------------------------------------------------------------------------

/**
 * @param {object} o
 * @param {{frame:()=>any, face:()=>any}} o.vision
 * @param {{HinvEff:ArrayLike<number>}} o.calibration
 * @param {object} o.config tam config (config.safety.vision okunur)
 * @param {{ellipseFromLandmarks:(lm:any, aspect:number, cfg:object)=>any}} o.faces T5 face.js işlevleri
 * @param {()=>({empty?:boolean,x0:number,y0:number,x1:number,y1:number}|null)} [o.bbox] gövde maskesi kutusu (yoksa yedek elips yok)
 * @param {()=>boolean} [o.live] kare kaynağı AÇIK mı (kamera çalışıyor / sentetik gövde). false (kamera kasıtlı kapalı, durdu, izin yok):
 *   bayat dondurma uygulanmaz, hold → yedek → sönme kuralı işler (elips son konumda sonsuza dek kalmaz; kısma yine kademeli söner,
 *   ani kapanmaz) ve "kareler durdu" uyarısı verilmez. true iken kare akışı kesilirse bayat kuralı (son elips tutulur) geçerli.
 * @param {()=>number} [o.now] ms saati
 * @param {(level:string, message:string)=>void} [o.notify]
 */
export function createVisionFaceSource({ vision, calibration, config, faces, bbox = () => null, now = () => performance.now(), notify = () => {}, live = () => true }) {
  const cfg = config.safety.vision;
  let state = initialFaceState();
  let lastKey; // son kare kimliği
  let lastFrameAt = -1; // yeni kare görülen son an (now saati)
  let lastAspect = 1;
  let stale = true; // kare hiç gelmediyse bayat sayılır (güvenli taraf)
  let warned = false;
  let lastWorld = null;
  let lastOutAspect = null;
  let latest = null;

  function readFrame(t) {
    const fr = vision.frame?.() ?? null;
    if (fr) {
      const key = fr.id ?? fr.t ?? fr.version;
      if (key !== lastKey) {
        lastKey = key;
        lastFrameAt = t;
      }
      if (fr.width > 0 && fr.height > 0) lastAspect = fr.width / fr.height;
    }
    const wasStale = stale;
    stale = !(lastFrameAt >= 0) || t - lastFrameAt > cfg.staleMs;
    if (stale && !wasStale && lastFrameAt >= 0 && !warned && live()) {
      warned = true;
      notify('warn', 'Kamera kareleri durdu: beden ışığı kapatıldı. Kare akışı dönünce yeniden açılır.');
    }
    if (!stale) warned = false;
  }

  /** Bir kare adımı: vision'ı oku, durumu ilerlet. Kare başına bir kez (safety.update → current). */
  function step() {
    const t = now();
    readFrame(t);
    if (stale && live()) {
      // Son elips tutulur, sönmez; kare dönünce tutma süresi yeniden sayılır.
      state = Object.freeze({ ...state, lostAt: -1 });
      return;
    }
    const lm = vision.face?.() ?? null;
    const raw = lm ? faces.ellipseFromLandmarks(lm, lastAspect, cfg) : null;
    state = stepFaceState(state, { raw, fallback: fallbackEllipse(bbox(), lastAspect, cfg), now: t }, cfg);
  }

  function project(outAspect) {
    if (!(state.valid || state.strength > 0)) return null;
    const hinv = calibration.HinvEff;
    const w = Number.isFinite(outAspect) && hinv ? ellipseToWorld(state, lastAspect, hinv, outAspect) : null;
    if (w) lastWorld = w; // dönüşüm başarısızsa (projektör arkası) son iyi elips (eski davranış)
    return lastWorld ? Object.freeze({ ...lastWorld, strength: state.strength }) : null;
  }

  return {
    kind: 'vision',

    /** safety.update her render karesinde BİR kez çağırır (durumu ilerletir). */
    current(outAspect) {
      if (Number.isFinite(outAspect)) lastOutAspect = outAspect;
      step();
      latest = project(lastOutAspect);
      return latest;
    },

    /** Son current() sonucu (adım ilerletmez; test kancası/ölçüm). */
    peek: () => latest,

    /** Vision karesi bayat mı (staleMs): true iken gövde ışığı 0 olmalıdır (T6a body.js). Son adımdan. */
    get stale() {
      return stale;
    },

    /**
     * Yumuşatılmış elips, KAMERA/maske uzayında (cx, cy uv; rx/ry en-boy düzeltilmiş): gövde katmanı `faceContains` için
     * (main.js `inputs.faceEllipse`). Yüz de yedek de yoksa (sönmüş) null. Salt okunur; adım ilerletmez.
     */
    get cameraEllipse() {
      return state.valid || state.strength > 0 ? Object.freeze({ cx: state.cx, cy: state.cy, rx: state.rx, ry: state.ry }) : null;
    },

    /** 'face' | 'fallback' | 'fading' | 'none' (UI göstergesi, test). */
    get mode() {
      return state.kind;
    },

    /** Son kare yaşı (ms); hiç kare yoksa Infinity. */
    frameAge: () => (lastFrameAt >= 0 ? now() - lastFrameAt : Infinity),
  };
}

/**
 * Test kaynağı önceliği (yalnız ?test=1): sentetik elips verilmişse o, yoksa gerçek kaynak. İkisi de her karede ilerler.
 * `stale` gerçek kaynaktan gelir. Kısma sayılarına dokunmaz.
 */
export function withTestPriority(testSource, realSource) {
  return {
    kind: 'test+vision',
    current(outAspect) {
      const real = realSource.current(outAspect);
      return testSource.current(outAspect) ?? real;
    },
    peek: () => realSource.peek?.() ?? null,
    get stale() {
      return realSource.stale ?? false;
    },
    get mode() {
      return realSource.mode;
    },
    get cameraEllipse() {
      return realSource.cameraEllipse ?? null;
    },
    frameAge: () => realSource.frameAge?.() ?? Infinity,
    set: (e) => testSource.set(e),
  };
}
