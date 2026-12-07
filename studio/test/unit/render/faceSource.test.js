// faceSource.test.js: kamera tabanlı yüz koruma kaynağı (ADR-0022 B, ADR-0006; U-SAFE-1..5, U-FACE-5..7). DOM/GPU yok:
// sahte vision, sahte saat, sahte kalibrasyon. Yüz noktası → elips (T5 face.js) enjekte edilir.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createVisionFaceSource,
  withTestPriority,
  stepFaceState,
  initialFaceState,
  fallbackEllipse,
  ellipseToWorld,
} from '../../../src/core/render/faceSource.js';
import { createTestFaceSource, faceDimFor, faceFactorAt, strengthOf } from '../../../src/core/render/safety.js';
import { config } from '../../../src/config.js';
import { strip } from '../support/scan.js';

const cfg = config.safety.vision;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const BEHIND = [1, 0, 0, 0, 1, 0, 0, 0, -1];
const ASPECT = 1280 / 720;
const OUT = 16 / 9;
const EL = { cx: 0.5, cy: 0.3, rx: 0.1, ry: 0.13 };
const BODY = { empty: false, x0: 0.3, y0: 0.1, x1: 0.7, y1: 0.95 };

/** Sahte ortam: saat, kare akışı, yüz, kutu. */
function rig(over = {}) {
  const env = { t: 1000, frameId: 0, running: true, live: true, face: null, bbox: null, warns: [], hinv: ID, ...over };
  const vision = {
    frame: () => (env.frameId > 0 ? { id: env.frameId, ...CAM } : null),
    face: () => (env.face ? { ellipse: env.face } : null),
  };
  const faces = { ellipseFromLandmarks: (lm) => lm.ellipse ?? null };
  env.src = createVisionFaceSource({
    vision,
    calibration: {
      get HinvEff() {
        return env.hinv;
      },
    },
    config,
    faces,
    bbox: () => env.bbox,
    now: () => env.t,
    notify: (level, msg) => env.warns.push([level, msg]),
    live: () => env.live,
  });
  /** ms ilerlet; kare akışı açıksa her tikte yeni kare. */
  env.tick = (ms = 33) => {
    env.t += ms;
    if (env.running) env.frameId++;
    return env.src.current(OUT);
  };
  return env;
}

const CAM = { width: 1280, height: 720 };

describe('U-FACE: saf adım (stepFaceState)', () => {
  it('ilk elips anında oturur; sonrakiler smooth (EMA) ile yaklaşır', () => {
    let s = stepFaceState(initialFaceState(), { raw: EL, fallback: null, now: 0 }, cfg);
    expect(s).toMatchObject({ valid: true, strength: 1, kind: 'face', cx: 0.5, rx: 0.1 });
    s = stepFaceState(s, { raw: { ...EL, cx: 0.7 }, fallback: null, now: 33 }, cfg);
    expect(s.cx).toBeCloseTo(0.5 + 0.2 * cfg.smooth, 12);
  });

  it('U-FACE-3 kayıp: holdMs boyunca elips aynen tutulur; sonra fadeStep ile söner, strength 0 olunca kind none', () => {
    let s = stepFaceState(initialFaceState(), { raw: EL, fallback: null, now: 0 }, cfg);
    s = stepFaceState(s, { raw: null, fallback: null, now: 100 }, cfg); // kayıp başladı (lostAt = 100)
    s = stepFaceState(s, { raw: null, fallback: null, now: 100 + cfg.holdMs }, cfg);
    expect(s).toMatchObject({ valid: true, strength: 1, cx: 0.5 });
    s = stepFaceState(s, { raw: null, fallback: null, now: 101 + cfg.holdMs }, cfg);
    expect(s.valid).toBe(false);
    expect(s.strength).toBeCloseTo(1 - cfg.fadeStep, 12);
    expect(s.kind).toBe('fading');
    for (let i = 0; i < Math.ceil(1 / cfg.fadeStep) + 1; i++) s = stepFaceState(s, { raw: null, fallback: null, now: 1000 + i }, cfg);
    expect(s).toMatchObject({ strength: 0, kind: 'none' });
  });

  it('U-FACE-5 yedek: hold dolmadan kullanılmaz; sonra yedek elipse yumuşak geçilir (anlık atlama yok)', () => {
    const fb = { cx: 0.5, cy: 0.2, rx: 0.2, ry: 0.26 };
    let s = stepFaceState(initialFaceState(), { raw: EL, fallback: fb, now: 0 }, cfg);
    s = stepFaceState(s, { raw: null, fallback: fb, now: 10 }, cfg);
    expect(s).toMatchObject({ kind: 'face', cy: 0.3 }); // hâlâ tutma
    s = stepFaceState(s, { raw: null, fallback: fb, now: 11 + cfg.holdMs }, cfg);
    expect(s.kind).toBe('fallback');
    expect(s.cy).toBeCloseTo(0.3 + (0.2 - 0.3) * cfg.smooth, 12);
    expect(s.strength).toBe(1);
  });

  it('U-FACE-5 gerçek yüz dönünce yedekten gerçeğe yumuşak geçiş; geçersiz (NaN) elips yok sayılır', () => {
    const fb = { cx: 0.5, cy: 0.2, rx: 0.2, ry: 0.26 };
    let s = stepFaceState(initialFaceState(), { raw: null, fallback: fb, now: 0 }, cfg);
    expect(s.kind).toBe('fallback'); // hiç yüz görülmediyse (valid false) tutma yok: doğrudan yedek
    s = stepFaceState(s, { raw: EL, fallback: fb, now: 50 }, cfg);
    expect(s.kind).toBe('face');
    expect(s.cy).toBeCloseTo(0.2 + 0.1 * cfg.smooth, 12);
    const bad = stepFaceState(s, { raw: { ...EL, rx: NaN }, fallback: null, now: 60 }, cfg);
    expect(bad.cx).toBe(s.cx); // NaN elips state'i bozmaz
  });

  it('yüz de gövde de yok ve hiç yüz görülmediyse: strength 0, kind none', () => {
    const s = stepFaceState(initialFaceState(), { raw: null, fallback: null, now: 0 }, cfg);
    expect(s).toMatchObject({ valid: false, strength: 0, kind: 'none' });
  });
});

describe('U-FACE-5: fallbackEllipse', () => {
  it('config sayılarıyla: merkez kutu üstünden topFrac, yarıçap widthFrac × genişlik × en-boy, ry = rx × aspectY', () => {
    const e = fallbackEllipse(BODY, ASPECT, cfg);
    expect(e.cx).toBeCloseTo(0.5, 12);
    expect(e.cy).toBeCloseTo(0.1 + cfg.fallback.topFrac * 0.85, 12);
    expect(e.rx).toBeCloseTo(cfg.fallback.widthFrac * 0.4 * ASPECT, 12);
    expect(e.ry).toBeCloseTo(e.rx * cfg.aspectY, 12);
  });
  it('boş/eksik/dejenere kutu → null', () => {
    expect(fallbackEllipse(null, ASPECT, cfg)).toBeNull();
    expect(fallbackEllipse({ ...BODY, empty: true }, ASPECT, cfg)).toBeNull();
    expect(fallbackEllipse({ empty: false, x0: 0.5, y0: 0.1, x1: 0.5, y1: 0.9 }, ASPECT, cfg)).toBeNull();
    expect(fallbackEllipse(BODY, 0, cfg)).toBeNull();
  });
});

describe('U-SAFE-1: ellipseToWorld (kamera → projektör dünyası)', () => {
  it('birim matris: merkez maske uv → dünya (x: (2u-1)·outAspect, y: 1-2v); yarıçaplar en-boy düzeltilir', () => {
    const w = ellipseToWorld(EL, ASPECT, ID, OUT);
    expect(w.cx).toBeCloseTo((2 * 0.5 - 1) * OUT, 12);
    expect(w.cy).toBeCloseTo(1 - 2 * 0.3, 12);
    expect(w.rx).toBeCloseTo(2 * (EL.rx / ASPECT) * OUT, 12);
    expect(w.ry).toBeCloseTo(2 * EL.ry, 12);
  });

  it('bilinen H⁻¹ (öteleme + ölçek): merkez ve yarıçap beklenen dünyaya taşınır', () => {
    // proj uv = 0.5·cam uv + (0.25, 0.1)
    const H = [0.5, 0, 0.25, 0, 0.5, 0.1, 0, 0, 1];
    const w = ellipseToWorld(EL, ASPECT, H, OUT);
    expect(w.cx).toBeCloseTo((2 * (0.5 * 0.5 + 0.25) - 1) * OUT, 12);
    expect(w.cy).toBeCloseTo(1 - 2 * (0.5 * 0.3 + 0.1), 12);
    expect(w.rx).toBeCloseTo(2 * 0.5 * (EL.rx / ASPECT) * OUT, 12);
    expect(w.ry).toBeCloseTo(2 * 0.5 * EL.ry, 12);
  });

  it('projektörün arkasındaki nokta (w ≤ 0) ya da tekil H → null', () => {
    expect(ellipseToWorld(EL, ASPECT, BEHIND, OUT)).toBeNull();
    expect(ellipseToWorld(EL, ASPECT, [0, 0, 0, 0, 0, 0, 0, 0, 0], OUT)).toBeNull();
  });
});

describe('U-SAFE: createVisionFaceSource', () => {
  it('K3 yüz bulunur: elips dünyaya çevrilir, strength 1; kare akışı sürerken stale false', () => {
    const r = rig({ face: EL });
    const e = r.tick();
    expect(e).toMatchObject({ strength: 1 });
    expect(e.cx).toBeCloseTo(0, 12);
    expect(e.cy).toBeCloseTo(0.4, 12);
    expect(r.src.stale).toBe(false);
    expect(r.src.mode).toBe('face');
    expect(Object.isFrozen(e)).toBe(true);
    expect(faceDimFor(e, config.safety.face)).toBeCloseTo(config.safety.face.dim, 12); // strength 1 → config dim
  });

  it('U-FACE-6 kalibrasyon yok (birim matris) ile kalibre H aynı yüzde farklı dünya elipsi verir; H değişimi anında geçerli', () => {
    const r = rig({ face: EL });
    const a = r.tick();
    r.hinv = [0.5, 0, 0.25, 0, 0.5, 0.1, 0, 0, 1];
    const b = r.tick();
    expect(b.rx).toBeLessThan(a.rx);
    expect(b.cy).not.toBeCloseTo(a.cy, 3);
  });

  it('K5/U-FACE-5 yüz yok + gövde var: holdMs boyunca son elips, sonra yedek elips (dünyada kutu üstünde)', () => {
    const r = rig({ face: EL, bbox: BODY });
    r.tick();
    r.face = null;
    for (let i = 0; i < 10; i++) r.tick(33); // 330 ms < holdMs
    expect(r.src.mode).toBe('face');
    expect(r.src.peek().cy).toBeCloseTo(0.4, 12);
    for (let i = 0; i < 15; i++) r.tick(33); // toplam > holdMs
    expect(r.src.mode).toBe('fallback');
    for (let i = 0; i < 40; i++) r.tick(33); // yumuşak geçiş oturur
    const e = r.src.peek();
    const w = ellipseToWorld(fallbackEllipse(BODY, ASPECT, cfg), ASPECT, ID, OUT);
    expect(e.cx).toBeCloseTo(w.cx, 3);
    expect(e.cy).toBeCloseTo(w.cy, 3);
    expect(e.strength).toBe(1);
    expect(faceDimFor(e, config.safety.face)).toBeGreaterThanOrEqual(config.safety.face.dimMin);
  });

  it('K5 yüz yok + gövde YOK: holdMs sonra kısma kademeli söner (fadeStep) ve sonunda elips null', () => {
    const r = rig({ face: EL });
    r.tick();
    r.face = null;
    const dims = [];
    for (let i = 0; i < 60; i++) {
      const e = r.tick(33);
      dims.push(e ? faceDimFor(e, config.safety.face) : 0);
    }
    expect(dims[0]).toBeCloseTo(config.safety.face.dim, 12);
    expect(dims.at(-1)).toBe(0);
    for (let i = 1; i < dims.length; i++) expect(dims[i]).toBeLessThanOrEqual(dims[i - 1] + 1e-12); // tekdüze söner
    expect(r.src.peek()).toBeNull();
  });

  it('K5 bayat vision: kare akışı staleMs\'den uzun kesilirse stale true, tek warn, son elips tutulur ve SÖNMEZ', () => {
    const r = rig({ face: EL });
    r.tick();
    r.running = false;
    r.face = null; // kamera koptu: yüz de gelmez
    for (let i = 0; i < 10; i++) r.tick(33); // 330 ms < staleMs
    expect(r.src.stale).toBe(false);
    expect(r.warns).toHaveLength(0);
    r.tick(cfg.staleMs); // eşik aşıldı
    expect(r.src.stale).toBe(true);
    expect(r.warns).toEqual([['warn', expect.stringMatching(/\S/)]]);
    const held = r.src.peek();
    expect(held).toMatchObject({ strength: 1 });
    for (let i = 0; i < 200; i++) r.tick(100); // 20 s bayat
    expect(r.warns).toHaveLength(1); // tek uyarı
    expect(r.src.peek()).toMatchObject({ cx: held.cx, cy: held.cy, rx: held.rx, ry: held.ry, strength: 1 });
    expect(faceDimFor(r.src.peek(), config.safety.face)).toBeGreaterThanOrEqual(config.safety.face.dimMin);
  });

  it('K5 kare akışı dönünce stale false (≤ 2 kare) ve yeni kesinti için uyarı yeniden silahlanır', () => {
    const r = rig({ face: EL });
    r.tick();
    r.running = false;
    r.tick(cfg.staleMs + 50);
    expect(r.src.stale).toBe(true);
    r.running = true;
    r.tick(33);
    expect(r.src.stale).toBe(false);
    r.running = false;
    r.tick(cfg.staleMs + 50);
    expect(r.src.stale).toBe(true);
    expect(r.warns).toHaveLength(2);
  });

  it('bayat dönüşünde tutma süresi yeniden sayılır: kayıp süre dolmuş sayılıp ani yedek/sönme yok', () => {
    const r = rig({ face: EL });
    r.tick();
    r.face = null;
    r.tick(300); // lostAt kuruldu
    r.running = false;
    r.tick(cfg.staleMs + 50); // bayat
    r.running = true;
    r.tick(33);
    expect(r.src.mode).toBe('face'); // hâlâ tutma
  });

  it('F8a-1 kamera durdu/izin yok (live false): son elips sonsuza dek kalmaz; holdMs tutulur, sonra fadeStep ile söner, uyarı yok', () => {
    const r = rig({ face: EL });
    for (let i = 0; i < 5; i++) r.tick(33);
    expect(r.src.current(OUT)).not.toBeNull();
    r.live = false; // kamera durdu
    r.running = false; // kare akışı kesildi
    r.face = null;
    r.bbox = null; // maske boşaldı
    r.tick(cfg.staleMs + 50);
    expect(r.src.current(OUT)).not.toBeNull(); // hold sürüyor: ani kapanma yok
    for (let i = 0; i < Math.ceil(cfg.holdMs / 100) + 2; i++) r.tick(100);
    const e = r.src.current(OUT);
    expect(e === null || e.strength < 1).toBe(true); // sönmeye başladı
    for (let i = 0; i < Math.ceil(1 / cfg.fadeStep) + 5; i++) r.tick(33);
    expect(r.src.current(OUT)).toBeNull();
    expect(r.src.cameraEllipse).toBeNull();
    expect(r.warns).toEqual([]);
  });

  it('F8a-1 kamera durunca gövde kutusu hâlâ varsa yedek elips (güvenli taraf), kutu boşalınca söner', () => {
    const r = rig({ face: EL, bbox: BODY });
    r.tick(33);
    r.live = false;
    r.running = false;
    r.face = null;
    for (let i = 0; i < 30; i++) r.tick(100); // hold geçti
    expect(r.src.mode).toBe('fallback');
    r.bbox = { ...BODY, empty: true };
    for (let i = 0; i < Math.ceil(1 / cfg.fadeStep) + 5; i++) r.tick(33);
    expect(r.src.mode).toBe('none');
  });

  it('F8a-1 live true iken kare akışı kesilirse eski kural: stale, elips tutulur ve sönmez (kamera açık ama kareler durdu)', () => {
    const r = rig({ face: EL });
    for (let i = 0; i < 5; i++) r.tick(33);
    r.running = false; // kamera açık, kare yok
    r.tick(cfg.staleMs + 50);
    for (let i = 0; i < 100; i++) r.tick(100);
    expect(r.src.stale).toBe(true);
    expect(r.src.current(OUT)).not.toBeNull();
    expect(r.warns).toHaveLength(1);
  });

  it('kamera hiç çalışmadı: stale true, elips null, uyarı yok (kamera kapalı normal durum)', () => {
    const r = rig({ running: false });
    expect(r.tick(33)).toBeNull();
    r.tick(5000);
    expect(r.src.stale).toBe(true);
    expect(r.warns).toHaveLength(0);
    expect(r.src.frameAge()).toBe(Infinity);
  });

  it('dönüşüm başarısız (projektör arkası) → son iyi dünya elipsi tutulur (eski davranış), ilk elips yoksa null', () => {
    const r = rig({ face: EL, hinv: BEHIND });
    expect(r.tick()).toBeNull();
    r.hinv = ID;
    const good = r.tick();
    expect(good).not.toBeNull();
    r.hinv = BEHIND;
    expect(r.tick()).toMatchObject({ cx: good.cx, cy: good.cy });
  });

  it('kaynak arayüzü: yalnız elips + strength döner; dim/dimMin/soft yazma yolu ve kapatma anahtarı yok', () => {
    const r = rig({ face: EL });
    const e = r.tick();
    expect(Object.keys(e).sort()).toEqual(['cx', 'cy', 'rx', 'ry', 'strength']);
    for (const n of Object.keys(r.src)) expect(n).not.toMatch(/dim|disable|enable|bypass|toggle|off|set/i);
  });
});

describe('U-SAFE-3/5: kısma kıskacı ve test kaynağı önceliği', () => {
  it('U-SAFE-3 strength yalnız azaltır; geçersiz strength tam kısma; strength 1 iken kısma dimMin altına inmez', () => {
    const f = config.safety.face;
    expect(strengthOf({ ...EL })).toBe(1);
    expect(strengthOf({ ...EL, strength: NaN })).toBe(1);
    expect(strengthOf({ ...EL, strength: 7 })).toBe(1);
    expect(strengthOf({ ...EL, strength: -1 })).toBe(0);
    expect(faceDimFor({ ...EL, strength: 0.5 }, f)).toBeCloseTo(f.dim * 0.5, 12);
    expect(faceDimFor({ ...EL, strength: 1 }, f)).toBeCloseTo(f.dim, 12);
    expect(faceFactorAt(EL.cx, EL.cy, EL, faceDimFor({ ...EL, strength: 1 }, f), f.soft)).toBeLessThanOrEqual(1 - f.dimMin);
  });

  it('U-SAFE-5 test kaynağı verildiyse önceliklidir; null iken gerçek kaynak; gerçek kaynak her karede ilerler', () => {
    const r = rig({ face: EL });
    const test = createTestFaceSource();
    const both = withTestPriority(test, r.src);
    r.t += 33;
    r.frameId++;
    const real = both.current(OUT);
    expect(real).toMatchObject({ strength: 1 });
    test.set({ cx: -0.5, cy: 0.5, rx: 0.3, ry: 0.3 });
    r.t += 33;
    r.frameId++;
    expect(both.current(OUT)).toMatchObject({ cx: -0.5, cy: 0.5, rx: 0.3, ry: 0.3 });
    expect(r.src.mode).toBe('face');
    test.set(null);
    r.t += 33;
    r.frameId++;
    expect(both.current(OUT).cx).toBeCloseTo(real.cx, 12);
    expect(both.stale).toBe(false);
  });
});

describe('U-SAFE-4: kapatma yolu yok (ADR-0006) ve katman', () => {
  const src = strip(readFileSync(join(root, 'src/core/render/faceSource.js'), 'utf8'));
  it('faceSource.js: enabled/disable/bypass alanı ve kısma sayılarına (safety.face, dimMin, .dim) erişim yok', () => {
    expect(src.bare).not.toMatch(/\b(enabled|disabled?|bypass|skipSafety|faceProtection)\b/i);
    expect(src.bare).not.toMatch(/safety\.face|dimMin|\.dim\b/);
  });
  it('faceSource.js: three/DOM/platform/ui içe aktarmaz', () => {
    expect(src.code).not.toMatch(/\bimport\b/);
  });
});
